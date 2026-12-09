import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { getFrontendUrl, buildFrontendUrl } from '../utils/url.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class EmailService {
  constructor() {
    this.ready = false;
    this.enabled = true;
    this.apiKey = null;
    this.fromEmail = null;
    this.fromName = null;
    this.init();
  }

  async init() {
    let apiKey = process.env.RESEND_API_KEY || process.env.BREVO_API_KEY;
    let fromEmail = process.env.RESEND_FROM_EMAIL || process.env.RESEND_FROM || process.env.BREVO_FROM_EMAIL || process.env.SMTP_FROM || 'noreply@brixify.online';
    let fromName = process.env.RESEND_FROM_NAME || process.env.BREVO_FROM_NAME || 'Brix Certifications';
    let enabled = true;

    // Try to load from database config (checks resend_* keys first, falls back to brevo_* and smtp_* keys)
    try {
      const { ConfigService } = await import('./config.service.js');

      const enabledCfg = await ConfigService.getByKey('email_sending_enabled');
      if (enabledCfg && (enabledCfg.value === 'false' || enabledCfg.value === '0')) {
        enabled = false;
      }
      
      const dbKey = (await ConfigService.getByKey('resend_api_key', false)) ||
                    (await ConfigService.getByKey('brevo_api_key', false)) ||
                    (await ConfigService.getByKey('smtp_pass', false));
      if (dbKey && dbKey.value && !dbKey.value.includes('...')) {
        apiKey = dbKey.value;
      }

      const dbFrom = (await ConfigService.getByKey('resend_from_email')) ||
                     (await ConfigService.getByKey('brevo_from_email')) ||
                     (await ConfigService.getByKey('smtp_from_email'));
      if (dbFrom && dbFrom.value) {
        fromEmail = dbFrom.value;
      }

      const dbFromName = (await ConfigService.getByKey('resend_from_name')) ||
                         (await ConfigService.getByKey('brevo_from_name')) ||
                         (await ConfigService.getByKey('smtp_from_name'));
      if (dbFromName && dbFromName.value) {
        fromName = dbFromName.value;
      }
    } catch (e) {
      console.warn('EmailService: Failed to load email config from database:', e.message);
    }

    this.enabled = enabled;

    if (apiKey && apiKey.trim() !== '') {
      this.ready = true;
      this.apiKey = apiKey.trim();
      this.fromEmail = fromEmail;
      this.fromName = fromName;
    } else {
      this.ready = false;
      this.apiKey = null;
      this.fromEmail = fromEmail;
      this.fromName = fromName;
    }

    return { ready: this.ready, apiKey: this.apiKey, fromEmail: this.fromEmail, fromName: this.fromName };
  }

  formatSender(sender) {
    if (typeof sender === 'string') {
      return sender;
    }
    const email = sender?.email || this.fromEmail || 'noreply@brixify.online';
    const name = sender?.name || this.fromName || 'Brix Certifications';
    if (email.includes('<') && email.includes('>')) {
      return email;
    }
    return name ? `${name} <${email}>` : email;
  }

  async sendRawEmail(to, subject, html) {
    return this.sendEmail({ to, subject, html });
  }

  async sendEmail({ to, subject, html, htmlContent, text, sender }) {
    if (!to) {
      console.warn('EmailService: Skipping email send — no recipient provided.');
      return { success: false, error: 'No recipient email provided' };
    }
    await this.init();

    const recipientList = (Array.isArray(to) ? to : [to])
      .map(r => (typeof r === 'string' ? r : r?.email))
      .filter(Boolean);

    if (recipientList.length === 0) {
      console.warn('EmailService: Skipping email send — empty recipient list.');
      return { success: false, error: 'Empty recipient list' };
    }

    if (!this.enabled) {
      console.log(`EmailService: Email sending is disabled in Admin Settings — skipping email "${subject}" to ${recipientList.join(', ')}.`);
      return { skipped: true, disabled: true, success: true };
    }

    const formattedFrom = this.formatSender(sender);
    const contentHtml = html || htmlContent || '';

    if (!this.ready) {
      console.log('\n========================================');
      console.log('📨 [RESEND REST API - SIMULATED SEND]');
      console.log('To:', recipientList.join(', '));
      console.log('Subject:', subject);
      console.log('From:', formattedFrom);
      console.log('Note: To send live emails, configure your Resend API key in Admin Settings or .env.');
      console.log('========================================\n');
      return { messageId: `mock-resend-${Date.now()}`, id: `mock-resend-${Date.now()}`, simulated: true, success: true };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: formattedFrom,
          to: recipientList,
          subject,
          html: contentHtml,
          ...(text ? { text } : {})
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        console.error('Resend REST API Error:', data);
        return { messageId: 'failed-to-send', error: data.message || 'Resend API request failed', details: data };
      }

      console.log('Email sent successfully via Resend REST API. Message ID:', data.id);
      return { messageId: data.id, id: data.id, success: true, ...data };
    } catch (error) {
      console.error('Failed to dispatch email via Resend REST API:', error.message || error);
      return { messageId: 'failed-to-send', error: error.message };
    }
  }

  /**
   * Send test email to verify Resend configuration from Admin Panel
   */
  async sendTestEmail(recipientEmail) {
    await this.init();
    const subject = 'Test Email from Resend REST API';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 28px; color: #1e293b; max-width: 580px; margin: 20px auto; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.04);">
        <div style="background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%); padding: 24px; border-radius: 12px; text-align: center; color: white; margin-bottom: 24px;">
          <h2 style="margin: 0; font-size: 22px; font-weight: 700;">🎉 Resend Email Integration Test</h2>
          <p style="margin: 8px 0 0 0; opacity: 0.9; font-size: 14px;">Your Resend REST API email service is active</p>
        </div>
        <p style="font-size: 15px; line-height: 1.6; color: #334155;">
          This test message confirms that your <strong>Resend REST API</strong> configuration is successfully delivering emails across the system.
        </p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin: 20px 0;">
          <div style="font-size: 13px; color: #64748b; margin-bottom: 6px;">
            <strong>Sender:</strong> ${this.formatSender()}
          </div>
          <div style="font-size: 13px; color: #64748b; margin-bottom: 6px;">
            <strong>Recipient:</strong> ${recipientEmail}
          </div>
          <div style="font-size: 13px; color: #64748b;">
            <strong>Delivered At:</strong> ${new Date().toUTCString()}
          </div>
        </div>
        <p style="font-size: 13px; line-height: 1.5; color: #64748b; margin-bottom: 0;">
          All platform notifications (student credentials, password resets, course certificates, placement notices, and event registrations) now run through Resend.
        </p>
      </div>
    `;

    return this.sendEmail({
      to: recipientEmail,
      subject,
      html
    });
  }

  async sendPasswordResetEmail(email, token) {
    try {
      const resetLink = buildFrontendUrl(`/reset-password?token=${token}`);
      const emailTemplateService = (await import('./email-template.service.js')).default;

      const fallbackHtml = `
        <div style="font-family: sans-serif; padding: 20px; color: #333; max-width: 600px; margin: auto; border: 1px solid #eee; border-radius: 12px;">
          <h2 style="color: #4f46e5;">Reset Your Password</h2>
          <p>You requested a password reset for your Brixify account.</p>
          <p>Please click the button below to set a new password:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{RESET_LINK}}" style="display: inline-block; padding: 14px 30px; background: #4f46e5; color: #fff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">Reset Password</a>
          </div>
          <p style="font-size: 14px; color: #666;">If you didn't request this, you can safely ignore this email.</p>
          <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
          <p style="font-size: 12px; color: #999;">This link will expire in {{EXPIRY_TIME}}.</p>
        </div>
      `;

      await emailTemplateService.sendTemplatedEmail({
        code: 'password_reset',
        to: email,
        variables: {
          '{{RESET_LINK}}': resetLink,
          '{{EXPIRY_TIME}}': '1 hour',
          '{{PLATFORM_NAME}}': this.fromName || 'Brix Certifications'
        },
        fallbackSubject: 'Reset Your Password - Brixify',
        fallbackHtml
      });
    } catch (error) {
      console.error('Failed to send password reset email via Resend:', error);
    }
  }

  async sendWelcomeEmail(student, credentials, courseName) {
    try {
      const emailTemplateService = (await import('./email-template.service.js')).default;
      const loginUrl = buildFrontendUrl('/login');

      let fallbackHtml = '';
      try {
        const templatePath = path.join(__dirname, '../templates/emails/welcome-student.html');
        fallbackHtml = await fs.readFile(templatePath, 'utf-8');
      } catch (e) {}

      await emailTemplateService.sendTemplatedEmail({
        code: 'student_welcome',
        to: student.email,
        variables: {
          '{{NAME}}': student.name || 'Student',
          '{{EMAIL}}': student.email,
          '{{PASSWORD}}': credentials.password,
          '{{COURSE_NAME}}': courseName,
          '{{LOGIN_URL}}': loginUrl,
          '{{PLATFORM_NAME}}': this.fromName || 'Brix Certifications'
        },
        fallbackSubject: 'Your Student Account Has Been Created',
        fallbackHtml
      });
    } catch (error) {
      console.error('Failed to send welcome email via Resend:', error);
    }
  }

  async sendCourseCompletionEmail(student, courseName, completionDate, certificateDetails) {
    try {
      const emailTemplateService = (await import('./email-template.service.js')).default;
      const dateStr = new Date(completionDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      
      let certText = '';
      let certButton = '';
      
      if (certificateDetails && certificateDetails.pdfUrl) {
        certText = 'Your certificate of completion has been generated and is now available for download.';
        const fullPdfUrl = buildFrontendUrl(certificateDetails.pdfUrl);
        certButton = `<a href="${fullPdfUrl}" target="_blank" class="btn">Download Certificate</a>`;
      }

      let profilePicHtml = '';
      if (student.name) {
        const parts = student.name.trim().split(' ');
        let initials = parts.length >= 2 ? (parts[0][0] + parts[1][0]) : parts[0].substring(0, 2);
        initials = initials.toUpperCase();
        
        if (student.avatar_url) {
          const fullAvatarUrl = buildFrontendUrl(student.avatar_url);
          profilePicHtml = `<img src="${fullAvatarUrl}" alt="Profile Picture" style="width: 80px; height: 80px; border-radius: 50%; border: 4px solid #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.15); margin-bottom: 20px; object-fit: cover;">`;
        } else {
          profilePicHtml = `<div style="width: 80px; height: 80px; border-radius: 50%; background: linear-gradient(135deg, #4f46e5, #ec4899); color: #ffffff; font-size: 32px; font-weight: bold; line-height: 80px; text-align: center; border: 4px solid #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.15); margin: 0 auto 20px auto;">${initials}</div>`;
        }
      }

      let fallbackHtml = '';
      try {
        const templatePath = path.join(__dirname, '../templates/emails/course-completion.html');
        fallbackHtml = await fs.readFile(templatePath, 'utf-8');
      } catch (e) {}

      await emailTemplateService.sendTemplatedEmail({
        code: 'course_completion',
        to: student.email,
        variables: {
          '{{PROFILE_PICTURE_HTML}}': profilePicHtml,
          '{{STUDENT_NAME}}': student.name || 'Student',
          '{{COURSE_NAME}}': courseName,
          '{{COMPLETION_DATE}}': dateStr,
          '{{CERTIFICATE_TEXT}}': certText,
          '{{CERTIFICATE_BUTTON}}': certButton,
          '{{FRONTEND_URL}}': getFrontendUrl()
        },
        fallbackSubject: `Congratulations on Completing ${courseName}! 🎉`,
        fallbackHtml
      });
    } catch (error) {
      console.error('Failed to send course completion email via Resend:', error);
    }
  }

  async sendPlacementEmail(student, jobTitle, companyName) {
    try {
      const emailTemplateService = (await import('./email-template.service.js')).default;
      const portalUrl = buildFrontendUrl('/dashboard/placements');

      const fallbackHtml = `
        <div style="font-family: sans-serif; padding: 20px; color: #333; max-width: 600px; margin: auto; border: 1px solid #eee; border-radius: 12px;">
          <h2 style="color: #4f46e5;">🎉 Congratulations! You Have Been Selected</h2>
          <p>Dear {{NAME}},</p>
          <p>We are thrilled to inform you that you have been selected for the position of <strong>{{JOB_TITLE}}</strong> at <strong>{{COMPANY_NAME}}</strong>.</p>
          <p>Your hard work and dedication have paid off. The employer will be reaching out to you shortly with the official offer details and your joining schedule.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{PORTAL_URL}}" style="display: inline-block; padding: 14px 30px; background: #4f46e5; color: #fff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">View Placement Details</a>
          </div>
          <p style="font-size: 14px; color: #666;">If you have any questions, feel free to contact your career counselor or the employer directly.</p>
          <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
          <p style="font-size: 12px; color: #999;">Brixify Placement Cell</p>
        </div>
      `;

      await emailTemplateService.sendTemplatedEmail({
        code: 'placement_selection',
        to: student.email,
        variables: {
          '{{NAME}}': student.name || 'Candidate',
          '{{JOB_TITLE}}': jobTitle,
          '{{COMPANY_NAME}}': companyName,
          '{{PORTAL_URL}}': portalUrl
        },
        fallbackSubject: `Congratulations! You Have Been Selected for ${jobTitle}`,
        fallbackHtml
      });
    } catch (error) {
      console.error('Failed to send placement email via Resend:', error);
    }
  }
}

export default new EmailService();
