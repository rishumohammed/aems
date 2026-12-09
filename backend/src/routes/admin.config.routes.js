import express from 'express';
import { ConfigService } from '../services/config.service.js';
import { authenticateJWT, authorizeRoles } from '../middleware/auth.js';
import { pool } from '../db/connection.js';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Lazy import to avoid circular deps
const regenerateAllInvoicePDFs = async () => {
  const invoiceService = (await import('../services/invoice.service.js')).default;
  const [invoices] = await pool.query('SELECT id FROM invoices');
  for (const inv of invoices) {
    try { await invoiceService.generatePDF(inv.id); } catch (e) { console.error('PDF regen failed for', inv.id, e.message); }
  }
  console.log(`[Config] Regenerated ${invoices.length} invoice PDFs after settings change.`);
};

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = 'uploads/branding';
    if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath, { recursive: true });
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// Get all config
router.get('/', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const config = await ConfigService.getAll();
    res.json(config);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch configuration' });
  }
});

// Update multiple config keys
router.put('/', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const configMap = req.body;
    await ConfigService.updateMultiple(configMap);
    res.json({ message: 'Configuration updated successfully' });

    // Trigger async PDF regeneration if branding/contact changed
    const invoiceKeys = ['invoice_header_color', 'app_logo', 'institute_name', 'contact_address', 'contact_email', 'contact_phone'];
    const hasInvoiceChange = invoiceKeys.some(k => configMap[k] !== undefined);
    if (hasInvoiceChange) {
      regenerateAllInvoicePDFs().catch(e => console.error('[Config] PDF regen error:', e));
    }
  } catch (error) {
    res.status(500).json({ message: 'Failed to update configuration' });
  }
});

// Manually regenerate all invoice PDFs
router.post('/invoices/regenerate-pdfs', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    res.json({ message: 'PDF regeneration started in background.' });
    regenerateAllInvoicePDFs().catch(e => console.error('[Config] PDF regen error:', e));
  } catch (error) {
    res.status(500).json({ message: 'Failed to trigger PDF regeneration' });
  }
});

// Test Email Config via Resend REST API
router.post('/test-email', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const emailService = (await import('../services/email.service.js')).default;
    const recipient = req.body.recipient || req.user?.email || 'admin@aems.local';
    const result = await emailService.sendTestEmail(recipient);

    if (result && result.disabled) {
      return res.status(400).json({
        message: 'Email sending is currently disabled in settings. Enable it to send test emails.'
      });
    }

    if (result && result.simulated) {
      return res.json({
        message: `Resend is in simulation mode (no API key set). Test email logged to backend console for ${recipient}.`
      });
    }

    if (result && result.error) {
      return res.status(400).json({ message: `Resend dispatch error: ${result.error}`, details: result });
    }

    res.json({ message: `Test email successfully sent to ${recipient} via Resend REST API!` });
  } catch (error) {
    console.error('Test email failed:', error);
    res.status(500).json({ message: 'Failed to dispatch test email: ' + error.message });
  }
});

// Upload Branding Assets (logo, favicon, hero images)
router.post('/branding/upload', authenticateJWT, authorizeRoles('super_admin'), upload.fields([
  { name: 'logo', maxCount: 1 },
  { name: 'favicon', maxCount: 1 },
  { name: 'hero_image', maxCount: 1 },
  { name: 'about_image', maxCount: 1 },
  { name: 'aboutpage_who_image', maxCount: 1 },
  { name: 'jobportal_hero_image', maxCount: 1 },
  { name: 'ad_popup_image', maxCount: 1 }
]), async (req, res) => {
  try {
    const updates = {};
    if (req.files['logo']) {
      updates.app_logo = `/uploads/branding/${req.files['logo'][0].filename}`;
    }
    if (req.files['favicon']) {
      updates.app_favicon = `/uploads/branding/${req.files['favicon'][0].filename}`;
    }
    if (req.files['hero_image']) {
      updates.homepage_hero_image = `/uploads/branding/${req.files['hero_image'][0].filename}`;
    }
    if (req.files['about_image']) {
      updates.homepage_about_image = `/uploads/branding/${req.files['about_image'][0].filename}`;
    }
    if (req.files['aboutpage_who_image']) {
      updates.aboutpage_who_image = `/uploads/branding/${req.files['aboutpage_who_image'][0].filename}`;
    }
    if (req.files['jobportal_hero_image']) {
      updates.jobportal_hero_image = `/uploads/branding/${req.files['jobportal_hero_image'][0].filename}`;
    }
    if (req.files['ad_popup_image']) {
      updates.ad_popup_image = `/uploads/branding/${req.files['ad_popup_image'][0].filename}`;
    }
    
    if (Object.keys(updates).length > 0) {
      await ConfigService.updateMultiple(updates);
    }
    res.json({ message: 'Branding assets uploaded successfully', updates });
  } catch (error) {
    res.status(500).json({ message: 'Failed to upload branding assets', error: error.message });
  }
});

// --- Dynamic Social Platforms Management ---

// Get all social platforms
router.get('/social-platforms', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const [platforms] = await pool.query('SELECT * FROM social_platforms ORDER BY created_at ASC');
    res.json(platforms);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch social platforms', error: error.message });
  }
});

// Create new social platform
router.post('/social-platforms', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const { name, icon, color, url, is_active } = req.body;
    const id = uuidv4();
    
    await pool.query(
      'INSERT INTO social_platforms (id, name, icon, color, url, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [id, name, icon, color, url || '', is_active ? 1 : 0]
    );
    res.status(201).json({ id, name, icon, color, url, is_active });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create social platform', error: error.message });
  }
});

// Update social platform
router.put('/social-platforms/:id', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, icon, color, url, is_active } = req.body;
    
    await pool.query(
      'UPDATE social_platforms SET name = ?, icon = ?, color = ?, url = ?, is_active = ? WHERE id = ?',
      [name, icon, color, url || '', is_active ? 1 : 0, id]
    );
    res.json({ message: 'Social platform updated' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update social platform', error: error.message });
  }
});

// Delete social platform
router.delete('/social-platforms/:id', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const { id } = req.params;
    
    await pool.query('DELETE FROM social_platforms WHERE id = ?', [id]);
    res.json({ message: 'Social platform deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete social platform', error: error.message });
  }
});

// GET /api/admin/config/terms-privacy-acceptances
router.get('/terms-privacy-acceptances', authenticateJWT, authorizeRoles('super_admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT tpa.*, c.name as candidate_name, c.email as candidate_email, e.name as exam_name
      FROM terms_privacy_acceptances tpa
      JOIN public_exam_candidates c ON tpa.candidate_id = c.id
      JOIN public_exams e ON c.exam_id = e.id
      ORDER BY tpa.accepted_at DESC
    `);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to fetch terms/privacy acceptance history' });
  }
});

import { AdminCurrenciesController } from '../controllers/admin.config.currencies.controller.js';
import { AdminEmailTemplatesController } from '../controllers/admin.email-templates.controller.js';

// --- Currency Management ---
router.get('/currencies', authenticateJWT, authorizeRoles('super_admin'), AdminCurrenciesController.getCurrencies);
router.post('/currencies', authenticateJWT, authorizeRoles('super_admin'), AdminCurrenciesController.addCurrency);
router.put('/currencies/:id', authenticateJWT, authorizeRoles('super_admin'), AdminCurrenciesController.updateCurrency);
router.delete('/currencies/:id', authenticateJWT, authorizeRoles('super_admin'), AdminCurrenciesController.deleteCurrency);
router.patch('/currencies/:id/set-base', authenticateJWT, authorizeRoles('super_admin'), AdminCurrenciesController.setBaseCurrency);

// --- Email Templates Management ---
router.get('/email-templates', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.getTemplates);
router.get('/email-templates/:id', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.getTemplate);
router.post('/email-templates', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.createTemplate);
router.put('/email-templates/:id', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.updateTemplate);
router.delete('/email-templates/:id', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.deleteTemplate);
router.post('/email-templates/:id/reset', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.resetTemplate);
router.post('/email-templates/preview', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.previewTemplate);
router.post('/email-templates/:id/test', authenticateJWT, authorizeRoles('super_admin'), AdminEmailTemplatesController.sendTestTemplate);

export default router;

