import { pool } from '../db/connection.js';
import { v4 as uuidv4 } from 'uuid';
import { getIO } from '../socket/index.js';
import emailService from './email.service.js';
import { buildFrontendUrl } from '../utils/url.js';
import dotenv from 'dotenv';

dotenv.config({ path: '../../.env' });

export const createNotification = async ({ userId, type, title, message, body, link, emailNotify = false }) => {
  const finalMessage = message || body;
  try {
    const id = uuidv4();
    await pool.query(
      'INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)',
      [id, userId, type, title, finalMessage, link]
    );

    // Real-time dispatch
    const io = getIO();
    io.to(`user-${userId}`).emit('notification', {
      id,
      type,
      title,
      message: finalMessage,
      link,
      created_at: new Date(),
      is_read: false
    });

    // Email notification
    if (emailNotify) {
      let notificationEmailsEnabled = true;
      try {
        const { ConfigService } = await import('./config.service.js');
        const cfg = await ConfigService.getByKey('notification_emails_enabled');
        if (cfg && (cfg.value === 'false' || cfg.value === '0')) {
          notificationEmailsEnabled = false;
        }
      } catch (cfgErr) {
        console.warn('NotificationService: Failed to check notification_emails_enabled:', cfgErr.message);
      }

      if (!notificationEmailsEnabled) {
        console.log(`NotificationService: Notification emails are disabled — skipping email "${title}" for user ${userId}.`);
      } else {
        const [[user]] = await pool.query('SELECT email FROM users WHERE id = ?', [userId]);
        if (user) {
          await emailService.sendEmail({
            to: user.email,
            subject: title,
            html: `<div style="font-family: sans-serif;">
              <h2>${title}</h2>
              <p>${finalMessage}</p>
              ${link ? `<a href="${buildFrontendUrl(link)}" style="display: inline-block; padding: 10px 20px; background: #007AFF; color: white; text-decoration: none; border-radius: 5px;">View Details</a>` : ''}
            </div>`
          });
        }
      }
    }

    return id;
  } catch (error) {
    console.error('Error creating notification:', error);
  }
};

export const broadcastToCourse = async (courseId, { title, message, link, type = 'announcement', emailNotify = true }) => {
  try {
    const [enrollments] = await pool.query('SELECT student_id FROM enrollments WHERE course_id = ?', [courseId]);
    
    for (const enrollment of enrollments) {
      await createNotification({
        userId: enrollment.student_id,
        type,
        title,
        message,
        link,
        emailNotify
      });
    }
  } catch (error) {
    console.error('Error broadcasting notification:', error);
  }
};
