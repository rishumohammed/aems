import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

// Brand-aligned color palette (Brix Navy + Orange + Clean Slate)
const BRAND_NAVY    = '#1b2452';
const BRAND_ORANGE  = '#f97316';
const COLOR_ACCENT  = '#dc2626'; // red for balance due
const COLOR_LIGHT_BG = '#f8fafc'; // clean slate-50 tint
const COLOR_TEXT    = '#0f172a'; // slate-900 dark text
const COLOR_MUTED   = '#64748b'; // slate-500 muted text
const COLOR_WHITE   = '#ffffff';
const COLOR_BORDER  = '#e2e8f0'; // slate-200 subtle border

// Helper: check if hex color is dark enough for white text
const isDarkColor = (hex) => {
  if (!hex || typeof hex !== 'string') return false;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.55;
};

// Helper: draw filled rectangle
const rect = (doc, x, y, w, h, color) => {
  doc.save().rect(x, y, w, h).fill(color).restore();
};

// Helper: draw rounded rectangle
const roundRect = (doc, x, y, w, h, r, fillColor, strokeColor = null) => {
  doc.save().roundedRect(x, y, w, h, r);
  if (fillColor && strokeColor) {
    doc.fillAndStroke(fillColor, strokeColor);
  } else if (fillColor) {
    doc.fill(fillColor);
  } else if (strokeColor) {
    doc.stroke(strokeColor);
  }
  doc.restore();
};

export const generateInvoicePDF = async (invoice, student, course, institute, outputPath) => {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 0, size: 'A4' });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    const W = 595.28; // A4 width in points
    const MARGIN = 48;
    const CONTENT_W = W - MARGIN * 2;
    const primaryColor = isDarkColor(institute.header_color) ? institute.header_color : BRAND_NAVY;
    const accentColor = BRAND_ORANGE;

    // ── TOP ACCENT BAR (Navy + Orange split) ───────────────────────
    rect(doc, 0, 0, W * 0.72, 6, primaryColor);
    rect(doc, W * 0.72, 0, W * 0.28, 6, accentColor);

    // ── CLEAN WHITE HEADER (blends seamlessly with logo) ──────────
    rect(doc, 0, 6, W, 102, COLOR_WHITE);

    // Logo or Brand Name (left side of header)
    let logoLoaded = false;
    if (institute.logo_url) {
      const cleanLogo = institute.logo_url.replace(/^\/+/, '');
      const logoPath = path.join(process.cwd(), cleanLogo);
      if (fs.existsSync(logoPath)) {
        try {
          doc.image(logoPath, MARGIN, 24, { fit: [170, 64], valign: 'center' });
          logoLoaded = true;
        } catch (err) {
          console.error('Failed to load logo for PDF:', err);
        }
      }
    }

    if (!logoLoaded) {
      doc.fillColor(primaryColor)
         .font('Helvetica-Bold')
         .fontSize(22)
         .text(institute.name || 'Brix Certifications', MARGIN, 38, { width: 240 });
    }

    // "INVOICE" label (right side of header)
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(28)
       .text('INVOICE', 0, 28, { align: 'right', width: W - MARGIN });

    // Invoice number below the label
    const invNum = invoice.invoice_number || invoice.id.split('-')[0].toUpperCase();
    doc.fillColor(accentColor)
       .font('Helvetica-Bold')
       .fontSize(10.5)
       .text(`#${invNum}`, 0, 64, { align: 'right', width: W - MARGIN });

    // Subtle divider below header
    doc.save().moveTo(MARGIN, 108).lineTo(W - MARGIN, 108)
       .strokeColor(COLOR_BORDER).lineWidth(1).stroke().restore();

    // ── INFO STRIP (Status pill + Issue Date) ──────────────────────
    roundRect(doc, MARGIN, 122, CONTENT_W, 38, 6, COLOR_LIGHT_BG, COLOR_BORDER);

    // Status badge
    const isPaid = invoice.payment_status === 'paid';
    const isPartial = invoice.payment_status === 'partial';
    const statusBg = isPaid ? '#dcfce7' : isPartial ? '#ffedd5' : '#fee2e2';
    const statusTextCol = isPaid ? '#166534' : isPartial ? '#9a3412' : '#991b1b';
    const statusText = (invoice.payment_status || 'pending').toUpperCase();

    roundRect(doc, MARGIN + 12, 131, 74, 20, 4, statusBg);
    doc.fillColor(statusTextCol).font('Helvetica-Bold').fontSize(8.5)
       .text(statusText, MARGIN + 12, 136, { width: 74, align: 'center' });

    // Issue Date
    const issuedDate = invoice.created_at
      ? new Date(invoice.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'N/A';

    doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(9.5)
       .text('Issue Date: ', MARGIN + 100, 136, { continued: true })
       .fillColor(COLOR_TEXT).font('Helvetica-Bold').text(issuedDate);

    // ── TWO-COLUMN SECTION (FROM / BILL TO) ────────────────────────
    const COL_LEFT  = MARGIN;
    const COL_RIGHT = W / 2 + 16;
    let Y = 182;

    // Left: Billed From
    doc.fillColor(accentColor).font('Helvetica-Bold').fontSize(8.5)
       .text('FROM', COL_LEFT, Y);
    Y += 15;
    doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(11.5)
       .text(institute.name || 'Brix Certifications', COL_LEFT, Y);
    Y += 17;
    doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(9.5);
    if (institute.address) {
      doc.text(institute.address, COL_LEFT, Y, { width: 220 }); Y += 14;
    }
    if (institute.email) {
      doc.text(institute.email, COL_LEFT, Y); Y += 14;
    }
    if (institute.phone) {
      doc.text(institute.phone, COL_LEFT, Y); Y += 14;
    }

    // Right: Bill To
    let Y2 = 182;
    doc.fillColor(accentColor).font('Helvetica-Bold').fontSize(8.5)
       .text('BILL TO', COL_RIGHT, Y2);
    Y2 += 15;
    doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(11.5)
       .text(student.name || 'N/A', COL_RIGHT, Y2);
    Y2 += 17;
    doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(9.5);
    if (student.email) {
      doc.text(student.email, COL_RIGHT, Y2); Y2 += 14;
    }
    if (student.phone) {
      doc.text(student.phone, COL_RIGHT, Y2); Y2 += 14;
    }

    // ── TABLE ──────────────────────────────────────────────────────
    const tableY = Math.max(Y, Y2) + 28;
    const TABLE_COLS = { desc: MARGIN, qty: 335, rate: 395, amt: 465 };
    const AMT_W = W - MARGIN - TABLE_COLS.amt - 10;

    // Table header row (Navy with thin orange accent bottom border)
    rect(doc, MARGIN, tableY, CONTENT_W, 28, primaryColor);
    rect(doc, MARGIN, tableY + 28, CONTENT_W, 2, accentColor);

    doc.fillColor(COLOR_WHITE).font('Helvetica-Bold').fontSize(8.5);
    doc.text('DESCRIPTION',  TABLE_COLS.desc + 12, tableY + 10);
    doc.text('QTY',          TABLE_COLS.qty,       tableY + 10, { width: 50, align: 'center' });
    doc.text('RATE (INR)',   TABLE_COLS.rate,      tableY + 10, { width: 65, align: 'right' });
    doc.text('AMOUNT (INR)', TABLE_COLS.amt,       tableY + 10, { width: AMT_W, align: 'right' });

    // Table row
    const rowY = tableY + 30;
    rect(doc, MARGIN, rowY, CONTENT_W, 34, COLOR_LIGHT_BG);
    const courseTitle = course.title || 'Course Enrollment';
    const amount      = parseFloat(invoice.amount || 0).toFixed(2);

    doc.fillColor(COLOR_TEXT).font('Helvetica-Bold').fontSize(9.5);
    doc.text(courseTitle, TABLE_COLS.desc + 12, rowY + 12, { width: 270 });
    doc.font('Helvetica').fontSize(9.5);
    doc.text('1',         TABLE_COLS.qty,       rowY + 12, { width: 50, align: 'center' });
    doc.text(amount,      TABLE_COLS.rate,      rowY + 12, { width: 65, align: 'right' });
    doc.font('Helvetica-Bold');
    doc.text(amount,      TABLE_COLS.amt,       rowY + 12, { width: AMT_W, align: 'right' });

    // Bottom border
    const rowBottomY = rowY + 34;
    doc.save().moveTo(MARGIN, rowBottomY).lineTo(W - MARGIN, rowBottomY)
       .strokeColor(COLOR_BORDER).lineWidth(1).stroke().restore();

    // ── SUMMARY BOX ────────────────────────────────────────────────
    const summaryX = W / 2 + 20;
    const summaryW = W - MARGIN - summaryX;
    let sY = rowBottomY + 22;

    const amountPaid  = parseFloat(invoice.amount_paid || 0).toFixed(2);
    const balanceDue  = parseFloat(invoice.balance_due || 0).toFixed(2);

    const summaryRows = [
      { label: 'Subtotal',    value: `INR ${amount}` },
      { label: 'Amount Paid', value: `INR ${amountPaid}` },
    ];

    summaryRows.forEach(({ label, value }) => {
      doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(9.5)
         .text(label, summaryX, sY, { width: summaryW - 10, align: 'left' });
      doc.fillColor(COLOR_TEXT).font('Helvetica-Bold')
         .text(value, summaryX, sY, { width: summaryW - 10, align: 'right' });
      sY += 20;
    });

    // Divider before balance
    doc.save().moveTo(summaryX, sY - 4).lineTo(W - MARGIN, sY - 4)
       .strokeColor(COLOR_BORDER).lineWidth(1).stroke().restore();

    // Balance Due row (highlighted)
    const hasBalance = parseFloat(balanceDue) > 0;
    roundRect(doc, summaryX - 10, sY + 2, summaryW + 10, 30, 5, hasBalance ? '#fef2f2' : '#ecfdf5');
    doc.fillColor(COLOR_TEXT).font('Helvetica-Bold').fontSize(10)
       .text('Balance Due', summaryX, sY + 11, { width: summaryW - 10, align: 'left' });
    doc.fillColor(hasBalance ? COLOR_ACCENT : '#15803d')
       .font('Helvetica-Bold').fontSize(11)
       .text(`INR ${balanceDue}`, summaryX, sY + 10, { width: summaryW - 10, align: 'right' });
    sY += 34;

    // ── FOOTER ──────────────────────────────────────────────────────
    const footerY = 776;
    rect(doc, 0, footerY, W * 0.72, 3, primaryColor);
    rect(doc, W * 0.72, footerY, W * 0.28, 3, accentColor);
    rect(doc, 0, footerY + 3, W, 62.89, COLOR_LIGHT_BG);

    doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(10.5)
       .text(`Thank you for choosing ${institute.name || 'Brix Certifications'}!`, 0, footerY + 18, { align: 'center', width: W });
    doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(8.5)
       .text('This is a computer-generated invoice and does not require a signature.', 0, footerY + 36, { align: 'center', width: W });

    doc.end();
    stream.on('finish', () => resolve(outputPath));
    stream.on('error', reject);
  });
};
