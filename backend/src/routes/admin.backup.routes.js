import express from 'express';
import fs from 'fs';
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js';
import {
  RETENTION_DAYS,
  cleanupOldBackups,
  listBackups,
  resolveBackupFilePath,
  runDatabaseBackup,
} from '../jobs/database-backup.job.js';

const router = express.Router();

router.use(authenticateJWT, authorizeRoles('super_admin'));

// List all available backups
router.get('/', (req, res) => {
  try {
    const deletedFiles = cleanupOldBackups();
    const backups = listBackups();
    res.json({
      retentionDays: RETENTION_DAYS,
      schedule: 'Daily at 2:00 AM',
      backups,
      deletedFiles,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to list database backups', error: error.message });
  }
});

// Trigger manual backup now
router.post('/run', async (req, res) => {
  try {
    const result = await runDatabaseBackup({ manual: true });
    res.json({
      message: 'Database backup created successfully.',
      backup: {
        filename: result.filename,
        size: result.size,
        createdAt: result.createdAt,
        expiresAt: result.expiresAt,
      },
      deletedFiles: result.deletedFiles,
    });
  } catch (error) {
    res.status(500).json({
      message: `Backup failed: ${error.message || 'Unable to execute mysqldump'}`,
    });
  }
});

// Clean up backups older than 7 days
router.post('/cleanup', (req, res) => {
  try {
    const deletedFiles = cleanupOldBackups();
    res.json({
      message:
        deletedFiles.length > 0
          ? `Deleted ${deletedFiles.length} backup file(s) older than ${RETENTION_DAYS} days.`
          : `No backup files older than ${RETENTION_DAYS} days found.`,
      deletedFiles,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to clean up old backups', error: error.message });
  }
});

// Download a backup file
router.get('/:filename/download', (req, res) => {
  try {
    const filePath = resolveBackupFilePath(req.params.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Backup file not found.' });
    }
    const stat = fs.statSync(filePath);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.filename}"`);
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');

    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      console.error('Backup download stream error:', err);
      if (!res.headersSent) {
        res.status(500).json({ message: 'Failed to stream backup file.' });
      }
    });
    stream.pipe(res);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Invalid backup file.' });
  }
});

// Delete a specific backup file
router.delete('/:filename', (req, res) => {
  try {
    const filePath = resolveBackupFilePath(req.params.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Backup file not found.' });
    }
    fs.unlinkSync(filePath);
    res.json({ message: 'Backup deleted successfully.' });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to delete backup.' });
  }
});

export default router;

