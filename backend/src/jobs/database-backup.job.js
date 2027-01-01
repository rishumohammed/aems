import cron from 'node-cron';
import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import util from 'util';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../../.env') });

const execAsync = util.promisify(exec);

export const BACKUP_DIR = path.join(__dirname, '../../backups');
export const RETENTION_DAYS = 7;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const ensureBackupDir = () => {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
};

export const resolveBackupFilePath = (filename) => {
  if (!filename || typeof filename !== 'string') {
    throw new Error('Invalid backup filename.');
  }
  const base = path.basename(filename);
  if (base !== filename || !base.endsWith('.sql') || base.includes('..')) {
    throw new Error('Invalid backup filename.');
  }
  return path.join(BACKUP_DIR, base);
};

export const cleanupOldBackups = () => {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR);
  const now = Date.now();
  const deletedFiles = [];

  for (const file of files) {
    if (!file.endsWith('.sql')) continue;
    const fullPath = path.join(BACKUP_DIR, file);
    const stats = fs.statSync(fullPath);

    if (now - stats.mtimeMs > RETENTION_MS) {
      fs.unlinkSync(fullPath);
      deletedFiles.push(file);
      console.log(`Deleted old backup file (> ${RETENTION_DAYS} days): ${file}`);
    }
  }

  return deletedFiles;
};

export const listBackups = () => {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.sql'));

  return files
    .map((filename) => {
      const fullPath = path.join(BACKUP_DIR, filename);
      const stats = fs.statSync(fullPath);
      return {
        filename,
        size: stats.size,
        createdAt: stats.mtime.toISOString(),
        expiresAt: new Date(stats.mtimeMs + RETENTION_MS).toISOString(),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
};

export const runDatabaseBackup = async ({ manual = false } = {}) => {
  console.log(`Running ${manual ? 'manual' : 'daily'} database backup job...`);

  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || '3306';
  const dbUser = process.env.DB_USER || 'root';
  const dbPass = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'aems_db';

  ensureBackupDir();

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
  const timeStr = now.toISOString().split('T')[1].slice(0, 8).replace(/:/g, '-'); // HH-mm-ss
  const fileName = manual
    ? `db-backup-${dateStr}_${timeStr}.sql`
    : `db-backup-${dateStr}.sql`;
  const filePath = path.join(BACKUP_DIR, fileName);

  const dumpCmd = `mysqldump -h "${dbHost}" -P "${dbPort}" -u "${dbUser}" --single-transaction --quick --routines --triggers "${dbName}" > "${filePath}"`;

  try {
    await execAsync(dumpCmd, {
      env: {
        ...process.env,
        ...(dbPass ? { MYSQL_PWD: dbPass } : {}),
      },
      maxBuffer: 1024 * 1024 * 50,
    });

    const stats = fs.statSync(filePath);
    if (stats.size === 0) {
      throw new Error('Generated backup file is empty.');
    }

    console.log(`Database successfully backed up to ${fileName} (${stats.size} bytes)`);

    // Cleanup files older than 7 days
    const deletedFiles = cleanupOldBackups();

    return {
      filename: fileName,
      size: stats.size,
      createdAt: stats.mtime.toISOString(),
      expiresAt: new Date(stats.mtimeMs + RETENTION_MS).toISOString(),
      deletedFiles,
    };
  } catch (err) {
    // Remove empty/partial file created by shell redirection on failure
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore cleanup error
      }
    }
    console.error('Failed to backup database:', err.message || err);
    if (manual) {
      throw err;
    }
    return null;
  }
};

export const initDatabaseBackupJob = () => {
  // Schedule to run every day at 2:00 AM
  cron.schedule('0 2 * * *', () => runDatabaseBackup({ manual: false }));
};
