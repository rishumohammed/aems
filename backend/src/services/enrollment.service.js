import { pool } from '../db/connection.js';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import emailService from './email.service.js';
import invoiceService from './invoice.service.js';
import { createNotification } from './notification.service.js';

class EnrollmentService {
  constructor() {
    this._schemaEnsured = false;
  }

  /**
   * Ensure offline student columns exist even if manual migration hasn't been executed yet
   */
  async ensureOfflineStudentSchema() {
    if (this._schemaEnsured) return;
    try {
      const [userCols] = await pool.query("SHOW COLUMNS FROM users LIKE 'has_portal_access'");
      if (userCols.length === 0) {
        await pool.query("ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(255) NULL");
        await pool.query("ALTER TABLE users ADD COLUMN has_portal_access TINYINT(1) NOT NULL DEFAULT 1 AFTER status");
      }
      const [spCols] = await pool.query("SHOW COLUMNS FROM student_profiles LIKE 'study_mode'");
      if (spCols.length === 0) {
        await pool.query("ALTER TABLE student_profiles ADD COLUMN study_mode ENUM('online', 'offline') NOT NULL DEFAULT 'online' AFTER student_id");
      }
      this._schemaEnsured = true;
    } catch (err) {
      console.warn('EnrollmentService.ensureOfflineStudentSchema warning:', err.message);
    }
  }

  /**
   * Helper to generate a strong random password
   */
  generateTempPassword() {
    const charsLowerCase = "abcdefghijklmnopqrstuvwxyz";
    const charsUpperCase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const charsNumbers = "0123456789";
    const charsSpecial = "!@#$%^&*";
    
    let password = "";
    password += charsLowerCase.charAt(Math.floor(Math.random() * charsLowerCase.length));
    password += charsUpperCase.charAt(Math.floor(Math.random() * charsUpperCase.length));
    password += charsNumbers.charAt(Math.floor(Math.random() * charsNumbers.length));
    password += charsSpecial.charAt(Math.floor(Math.random() * charsSpecial.length));
    
    const allChars = charsLowerCase + charsUpperCase + charsNumbers + charsSpecial;
    for (let i = 0; i < 4; i++) {
      password += allChars.charAt(Math.floor(Math.random() * allChars.length));
    }
    
    // Shuffle password
    password = password.split('').sort(() => 0.5 - Math.random()).join('');
    return password;
  }

  /**
   * Helper to generate a sequential Student ID: STU-YYYY-NNN
   */
  async generateNextStudentId(connection = pool) {
    const currentYear = new Date().getFullYear();
    const prefix = `STU-${currentYear}-`;
    const [rows] = await connection.query(
      `SELECT student_id FROM student_profiles 
       WHERE student_id LIKE ? 
       ORDER BY CAST(SUBSTRING_INDEX(student_id, '-', -1) AS UNSIGNED) DESC LIMIT 1`,
      [`${prefix}%`]
    );
    let nextNum = 1;
    if (rows.length > 0 && rows[0].student_id) {
      const lastId = rows[0].student_id;
      const parts = lastId.split('-');
      if (parts.length >= 3) {
        const lastNum = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(lastNum)) {
          nextNum = lastNum + 1;
        }
      }
    }
    return `${prefix}${String(nextNum).padStart(3, '0')}`;
  }

  /**
   * Ensure student has a readable Student ID assigned (called upon successful course enrollment)
   */
  async ensureStudentId(connection = pool, studentId, studentData = {}, convertedBy = null, leadSource = null, studyMode = 'online') {
    const normalizedMode = studyMode === 'offline' ? 'offline' : 'online';
    const [profile] = await connection.query('SELECT student_id FROM student_profiles WHERE user_id = ?', [studentId]);
    if (profile.length > 0 && profile[0].student_id) {
      if (studentData.education_level || studentData.college_name || studentData.college || studentData.gender || studentData.date_of_birth || studentData.address || studyMode) {
        await connection.query(
          `UPDATE student_profiles SET 
            education_level = COALESCE(education_level, ?),
            college_name = COALESCE(college_name, ?),
            gender = COALESCE(gender, ?),
            date_of_birth = COALESCE(date_of_birth, ?),
            address = COALESCE(address, ?),
            study_mode = ?
           WHERE user_id = ?`,
          [
            studentData.education_level || null,
            studentData.college_name || studentData.college || null,
            studentData.gender || null,
            studentData.date_of_birth || null,
            studentData.address || null,
            normalizedMode,
            studentId
          ]
        );
      }
      return profile[0].student_id;
    }

    const readableStudentId = await this.generateNextStudentId(connection);
    if (profile.length > 0) {
      await connection.query(
        `UPDATE student_profiles SET 
          student_id = ?,
          study_mode = ?,
          education_level = COALESCE(education_level, ?),
          college_name = COALESCE(college_name, ?),
          gender = COALESCE(gender, ?),
          date_of_birth = COALESCE(date_of_birth, ?),
          address = COALESCE(address, ?)
         WHERE user_id = ?`,
        [
          readableStudentId,
          normalizedMode,
          studentData.education_level || null,
          studentData.college_name || studentData.college || null,
          studentData.gender || null,
          studentData.date_of_birth || null,
          studentData.address || null,
          studentId
        ]
      );
    } else {
      await connection.query(
        `INSERT INTO student_profiles (user_id, student_id, study_mode, converted_by, lead_source, education_level, college_name, gender, date_of_birth, address) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          studentId, 
          readableStudentId,
          normalizedMode,
          convertedBy || null, 
          leadSource || 'direct', 
          studentData.education_level || null, 
          studentData.college_name || studentData.college || null,
          studentData.gender || null,
          studentData.date_of_birth || null,
          studentData.address || null
        ]
      );
    }
    return readableStudentId;
  }

  /**
   * Core enrollment logic shared by CRM, Self-Enroll, and Manual Enroll
   */
  async enrollStudent({ leadId, studentData, courseId, pricing, payment, convertedBy, leadSource, studyMode = 'online' }) {
    await this.ensureOfflineStudentSchema();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const normalizedMode = studyMode === 'offline' ? 'offline' : 'online';
      let studentId = studentData?.id;
      let tempPassword = null;
      let readableStudentId = null;
      let hasPortalAccess = normalizedMode === 'online';

      // 1. Create or Identify User & Ensure Student ID on active enrollment
      if (!studentId) {
        // Check if user already exists by email
        const [existing] = await connection.query(
          'SELECT id, role, status, temp_password, last_login_at, has_portal_access FROM users WHERE email = ?',
          [studentData.email]
        );
        if (existing.length > 0) {
          studentId = existing[0].id;
          const existingUser = existing[0];
          hasPortalAccess = existingUser.has_portal_access !== 0;

          const [[{ cnt: priorEnrollments }]] = await connection.query(
            'SELECT COUNT(*) as cnt FROM enrollments WHERE student_id = ? AND status IN ("active", "completed")',
            [studentId]
          );

          // On a user's first enrollment, ensure they receive credentials only for online mode
          const isFirstEnrollment = priorEnrollments === 0;
          const shouldProvisionCredentials = normalizedMode === 'online' && isFirstEnrollment && (
            existingUser.role === 'visitor' ||
            existingUser.has_portal_access === 0 ||
            (!existingUser.last_login_at && !!existingUser.temp_password)
          );

          if (shouldProvisionCredentials) {
            hasPortalAccess = true;
            if (existingUser.temp_password && !existingUser.last_login_at) {
              tempPassword = existingUser.temp_password;
              await connection.query(
                'UPDATE users SET role = "student", status = "active", has_portal_access = 1 WHERE id = ?',
                [studentId]
              );
            } else {
              tempPassword = this.generateTempPassword();
              const hashedPassword = await bcrypt.hash(tempPassword, 10);
              await connection.query(
                'UPDATE users SET role = "student", status = "active", has_portal_access = 1, password_hash = ?, temp_password = ?, force_password_change = 1 WHERE id = ?',
                [hashedPassword, tempPassword, studentId]
              );
            }
          } else if (existingUser.role !== 'student' || existingUser.status !== 'active') {
            // Switch primary role to 'student' and reactivate as 'active' so they appear in students list
            await connection.query(
              'UPDATE users SET role = "student", status = "active" WHERE id = ?',
              [studentId]
            );
          }

          readableStudentId = await this.ensureStudentId(connection, studentId, studentData, convertedBy, leadSource, normalizedMode);
        } else {
          studentId = uuidv4();
          if (normalizedMode === 'online') {
            tempPassword = this.generateTempPassword();
            const hashedPassword = await bcrypt.hash(tempPassword, 10);
            hasPortalAccess = true;

            await connection.query(
              'INSERT INTO users (id, role, name, email, password_hash, temp_password, phone, status, has_portal_access, force_password_change) VALUES (?, "student", ?, ?, ?, ?, ?, "active", 1, 1)',
              [studentId, studentData.name || null, studentData.email || null, hashedPassword, tempPassword, studentData.phone || null]
            );
          } else {
            // Offline student: no portal login account by default
            hasPortalAccess = false;
            await connection.query(
              'INSERT INTO users (id, role, name, email, password_hash, temp_password, phone, status, has_portal_access, force_password_change) VALUES (?, "student", ?, ?, NULL, NULL, ?, "active", 0, 0)',
              [studentId, studentData.name || null, studentData.email || null, studentData.phone || null]
            );
          }

          readableStudentId = await this.generateNextStudentId(connection);

          // Create student profile
          await connection.query(
            `INSERT INTO student_profiles (user_id, student_id, study_mode, converted_by, lead_source, education_level, college_name, gender, date_of_birth, address) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              studentId, 
              readableStudentId,
              normalizedMode,
              convertedBy || null, 
              leadSource || null, 
              studentData.education_level || null, 
              studentData.college_name || studentData.college || null,
              studentData.gender || null,
              studentData.date_of_birth || null,
              studentData.address || null
            ]
          );
        }
      } else {
        // When studentId is provided directly, ensure role is 'student' and status is 'active'
        const [uRows] = await connection.query('SELECT role, status, has_portal_access FROM users WHERE id = ?', [studentId]);
        if (uRows.length > 0) {
          hasPortalAccess = uRows[0].has_portal_access !== 0;
          if (uRows[0].role !== 'student' || uRows[0].status !== 'active') {
            await connection.query(
              'UPDATE users SET role = "student", status = "active" WHERE id = ?',
              [studentId]
            );
          }
        }
        readableStudentId = await this.ensureStudentId(connection, studentId, studentData, convertedBy, leadSource || 'direct', normalizedMode);
      }

      // 2. Check for existing enrollment
      const [existingEnrollment] = await connection.query(
        'SELECT id FROM enrollments WHERE student_id = ? AND course_id = ? AND status IN ("active", "completed")',
        [studentId, courseId]
      );
      if (existingEnrollment.length > 0) {
        throw new Error('ALREADY_ENROLLED');
      }

      // 3. Create Enrollment
      const enrollmentId = uuidv4();
      await connection.query(
        'INSERT INTO enrollments (id, student_id, course_id, status) VALUES (?, ?, ?, "active")',
        [enrollmentId, studentId, courseId]
      );

      // 3. Create Invoice
      const invoiceId = uuidv4();
      const invoiceNumber = await invoiceService.generateInvoiceNumber(connection);
      const amount = pricing.amount;
      const amountPaid = payment.amountPaid || 0;
      const balanceDue = amount - amountPaid;
      const paymentStatus = balanceDue <= 0 ? 'paid' : (amountPaid > 0 ? 'partial' : 'pending');
      const invoicePaymentMode = (payment.mode === 'online' || payment.mode === 'offline') ? payment.mode : 'online';

      await connection.query(
        `INSERT INTO invoices (id, invoice_number, student_id, course_id, amount, total_fee, amount_paid, balance_due, balance_amount, payment_mode, payment_status, gateway_order_id) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [invoiceId, invoiceNumber, studentId, courseId, amount, amount, amountPaid, balanceDue, balanceDue, invoicePaymentMode, paymentStatus, payment.gatewayOrderId || null]
      );

      // 4. Record Payment Transaction
      if (amountPaid > 0) {
        const payMode = payment.mode === 'online' ? 'card' : (payment.offlineType || 'cash');
        const payRef = payment.mode === 'online' ? payment.gatewayOrderId : payment.reference;
        await connection.query(
          'INSERT INTO invoice_payments (id, invoice_id, amount, mode, reference, installment_number) VALUES (?, ?, ?, ?, ?, ?)',
          [uuidv4(), invoiceId, amountPaid, payMode, payRef || null, 1]
        );
      }

      // 5. Update Lead Status if applicable
      if (leadId) {
        await connection.query('UPDATE leads SET status = "converted" WHERE id = ?', [leadId]);
        // Log activity
        await connection.query(
          'INSERT INTO lead_activities (id, lead_id, type, content) VALUES (?, ?, "status_change", ?)',
          [uuidv4(), leadId, `Converted to student. Enrollment ID: ${enrollmentId}`]
        );
      }

      await connection.commit();

      // Auto-generate invoice PDF asynchronously (non-blocking)
      invoiceService.generatePDF(invoiceId).catch(err => {
        console.error(`Failed to auto-generate PDF for enrollment invoice ${invoiceId}:`, err.message);
      });

      // Send Enrollment & Payment Notifications
      try {
        const [courseRows] = await pool.query('SELECT title FROM courses WHERE id = ?', [courseId]);
        const [userRows] = await pool.query('SELECT name FROM users WHERE id = ?', [studentId]);
        
        if (courseRows.length > 0 && userRows.length > 0) {
          const courseTitle = courseRows[0].title;
          const studentName = userRows[0].name;
          
          let title = '';
          let body = '';
          
          if (hasPortalAccess && paymentStatus === 'paid') {
            title = 'Course Fully Paid: ' + courseTitle;
            body = `Hi ${studentName}, your payment for ${courseTitle} is now complete. Total paid: ₹${amount.toLocaleString()}.`;
          } else if (hasPortalAccess && paymentStatus === 'partial') {
            title = 'Partial Payment Received';
            body = `Hi ${studentName}, we have received your initial payment of ₹${amountPaid.toLocaleString()} for ${courseTitle}. Your remaining balance is ₹${balanceDue.toLocaleString()}.`;
            
            // Also send "Balance payment due" notification
            setTimeout(async () => {
              try {
                await createNotification({
                  userId: studentId,
                  type: 'system',
                  title: 'Balance Payment Due: ' + courseTitle,
                  message: `Hi ${studentName}, a balance payment of ₹${balanceDue.toLocaleString()} is due for ${courseTitle}. Please complete it from your Payments section.`,
                  link: '/dashboard/student/payments',
                  emailNotify: true
                });
              } catch (err) {
                console.error('Failed to send balance due notification:', err);
              }
            }, 1000);
          } else if (hasPortalAccess && amountPaid === 0) {
            title = 'Invoice Created';
            body = `Hi ${studentName}, an invoice has been generated for ${courseTitle}. Amount due: ₹${amount.toLocaleString()}.`;
          }
          
          if (title && body) {
            await createNotification({
              userId: studentId,
              type: 'system',
              title,
              message: body,
              link: '/dashboard/student/payments',
              emailNotify: true
            });
          }

          // Notify Tutor
          const [tutorRows] = await pool.query('SELECT tutor_id FROM courses WHERE id = ?', [courseId]);
          if (tutorRows.length > 0 && tutorRows[0].tutor_id) {
            await createNotification({
              userId: tutorRows[0].tutor_id,
              type: 'info',
              title: 'New Student Enrolled',
              message: `${studentName} has successfully enrolled in ${courseTitle}.`,
              link: '/dashboard/tutor/courses',
              emailNotify: false
            });
          }
        }
      } catch (notifErr) {
        console.error('Failed to send enrollment notifications:', notifErr);
      }

      // 6. Send Welcome Email (Async, don't block response)
      if (tempPassword) {
        const [course] = await pool.query('SELECT title FROM courses WHERE id = ?', [courseId]);
        const courseName = course[0]?.title || 'Selected Course';
        
        emailService.sendWelcomeEmail(
          { name: studentData.name, email: studentData.email },
          { password: tempPassword },
          courseName
        ).catch(err => console.error('Failed to send welcome email:', err));

        // Also create an in-app system notification
        await createNotification({
          userId: studentId,
          type: 'system',
          title: 'Welcome to Brixify!',
          message: `Your account has been created successfully. Your temporary password is: ${tempPassword}. Please change it upon your first login.`,
          link: '/settings',
          emailNotify: false // Email is already handled by emailService
        });
      }

      return {
        studentId,
        enrollmentId,
        invoiceId,
        tempPassword,
        readableStudentId,
        email: studentData.email,
        studyMode: normalizedMode,
        hasPortalAccess
      };

    } catch (error) {
      await connection.rollback();
      console.error('Enrollment Transaction Failed:', error);
      throw error;
    } finally {
      connection.release();
    }
  }
}

export default new EnrollmentService();
