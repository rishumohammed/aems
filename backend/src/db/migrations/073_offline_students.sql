-- Migration: 073_offline_students
-- Description: Support offline students (without portal login credentials) alongside online e-learning students

ALTER TABLE users
  MODIFY COLUMN password_hash VARCHAR(255) NULL,
  ADD COLUMN has_portal_access TINYINT(1) NOT NULL DEFAULT 1 AFTER status;

ALTER TABLE student_profiles
  ADD COLUMN study_mode ENUM('online', 'offline') NOT NULL DEFAULT 'online' AFTER student_id;

