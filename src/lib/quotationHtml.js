// lib/quotationHtml.js — the printed quotation, as an A4 HTML document.
//
// Layout matches the Oasis 38 quotation: blue header with logo, Customer
// and Project cards, then two columns — Plot Amount / Stamp Duty &
// Registration / Administrative Charges on the left; Payment Summary,
// Loan Breakdown and Terms & Notes on the right — then the Final Total
// banner and signatures. Built to fit one A4 page.
//
// Rendered into a separate window and handed to window.print(), so the
// browser's "Save as PDF" produces the PDF. The logo is inlined as a data
// URI because the about:blank print window cannot resolve relative paths.
//
// Fields read from the quotation object (q) for the cards:
//   customer: customerName, mobileNumber, email, address
//   project:  projectName, plotNumber, plotSize, plotDimensions,
//             plotFacing, ratePerSqFt, createdByName

import logoAsset from '../assets/logo.png';
import { hasBridge, isAndroidWebView, saveBlob, shareFile, viewBlob } from './fileShare';

const BLUE = '#1E6FC9';
const DEEP = '#0D47A1';
const LIGHT = '#E8F2FC';
const LIGHTER = '#F4F8FD';
const DIVIDER = '#BBD7F5';
const GREEN = '#2E7D32';
const GREEN_HEAD = '#388E3C';
const LIGHT_GREEN = '#E8F5E9';
const ORANGE = '#F5821F';
const LIGHT_ORANGE = '#FFF6E0';
const GOLD = '#A8844E';        // matches the Oasis logo
const GOLD_SOFT = '#E6D5B8';
const NAVY = '#0B2E5C';
/* One plain system font for everything. Web fonts (Google Fonts) load
   late, and the PDF is a picture of the page, so a web font often isn't
   ready when the picture is taken and the PDF comes out in a different
   font from the preview. A font already on the device is always ready,
   so preview, print and PDF match. */
const SANS = "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const rs = (n) => `Rs. ${Math.round(n || 0).toLocaleString('en-IN')}`;
const nfmt = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dfmt = (d) => {
  if (!d) return '—';
  const x = typeof d?.toDate === 'function' ? d.toDate() : new Date(d);
  return Number.isNaN(x.getTime())
    ? '—'
    : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const kv = (k, v) => `
  <div class="kv"><span class="kv-k">${esc(k)}:</span><span class="kv-v">${esc(v || '—')}</span></div>`;

const row = (label, value, { alt = false, total = false, sub = '' } = {}) => `
  <div class="tr${alt ? ' alt' : ''}${total ? ' total' : ''}">
    <span>${esc(label)}${sub ? `<em>${esc(sub)}</em>` : ''}</span>
    <span>${rs(value)}</span>
  </div>`;

const head = () => '<div class="tr head"><span>Description</span><span>Amount</span></div>';

const line = (label, value) => `
  <div class="ln"><span>${esc(label)}</span><span>${rs(value)}</span></div>`;

const TERMS = [
  'Quotation valid for 30 days.',
  'Prices subject to change.',
  'All charges are in INR (Rs.).',
];

export function quotationHtml(q, { company = '', subtitle = '', logo = '' } = {}) {
  const ref = q.id ? q.id.slice(0, 8).toUpperCase() : '';
  const dsc = Number(q.dsc) || 0;
  const stampReg = (Number(q.stampDutyAmount) || 0) + (Number(q.registrationAmount) || 0) + dsc;
  const pctRaw = parseFloat(String(q.downPaymentPercent ?? q.downPaymentOption ?? '').replace('%', ''));
  const downLabel = Number.isFinite(pctRaw) ? `Down Payment (${pctRaw}%)` : 'Down Payment';
  /* Header = the layout this quotation was made for (e.g. "Oasis 38"),
     taken from the quotation's own projectName. `company` is only a
     fallback for old records saved without a project name. */
  const title = (String(q.projectName || '').trim() || company || 'Oasis').toUpperCase();

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Quotation ${esc(q.customerName)} ${esc(q.plotNumber)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: ${SANS}; color: #1F2937;
    font-size: 10.5px; line-height: 1.35;
    -webkit-font-smoothing: antialiased;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .gap { height: 14px; }

  /* header — letterhead style: logo | gold rule | project name in a
     serif, document title and reference block on the right, and a
     gold-over-blue double rule underneath. */
  .head-wrap { padding: 4px 4px 0; }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 20px;
         padding: 6px 6px 12px; }
  .brand { display: flex; align-items: center; gap: 18px; min-width: 0; }
  .brand img { width: 78px; height: 78px; object-fit: contain; flex: none; }
  .vrule { width: 1px; align-self: stretch; margin: 6px 0;
           background: linear-gradient(180deg, transparent, ${GOLD} 20%, ${GOLD} 80%, transparent); }
  .eyebrow { font-family: ${SANS}; font-size: 8.5px;
             font-weight: 600; letter-spacing: 2.6px; text-transform: uppercase; color: ${GOLD}; }
  .brand h1 { margin: 3px 0 0; font-family: ${SANS};
              font-size: 30px; font-weight: 700; line-height: 1.05; color: ${NAVY};
              letter-spacing: 1.2px; }
  .brand p { margin: 4px 0 0; font-family: ${SANS};
             font-size: 10px; color: #6B7684; letter-spacing: 0.3px; }
  .brand p:empty { display: none; }

  .right { text-align: right; flex: none; }
  .doc-title { font-family: ${SANS};
               font-size: 13px; font-weight: 700; letter-spacing: 4px; color: ${NAVY};
               padding-bottom: 5px; border-bottom: 1.5px solid ${GOLD}; display: inline-block; }
  .doc-meta { margin-top: 7px; border-collapse: collapse; margin-left: auto;
              font-family: ${SANS}; }
  .doc-meta td { padding: 1.5px 0; font-size: 10px; }
  .doc-meta td:first-child { color: #8A94A2; text-transform: uppercase; letter-spacing: 1px;
                             font-size: 8.5px; padding-right: 12px; text-align: right; }
  .doc-meta td:last-child { color: #1F2937; font-weight: 600; text-align: right;
                            }
  .rule-gold { height: 2px; background: ${GOLD}; }
  .rule-blue { height: 1px; background: ${BLUE}; margin-top: 2px; opacity: 0.55; }

  /* customer / project */
  .cards { display: flex; gap: 14px; align-items: stretch; }
  .card { flex: 1; border: 1px solid ${DIVIDER}; border-radius: 8px; overflow: hidden; }
  .card h2 { margin: 0; padding: 8px 12px; font-size: 10.5px; font-weight: 600; letter-spacing: 1.1px;
             text-transform: uppercase; color: #fff; background: ${BLUE}; }
  .card.alt h2 { background: ${DEEP}; }
  .card-body { padding: 8px 12px; background: ${LIGHT}; height: 100%; }
  .card.alt .card-body { background: ${LIGHTER}; padding-top: 6px; }
  .kv { display: flex; justify-content: space-between; gap: 10px; padding: 4px 0; }
  .card.alt .kv { padding: 2px 0; }
  .kv-k { color: #555; flex: none; }
  .kv-v { font-weight: 600; color: #111827; text-align: right; word-break: break-word; overflow-wrap: anywhere; }

  /* columns */
  .cols { display: flex; gap: 16px; align-items: flex-start; }
  .left { flex: 1.05; min-width: 0; }
  .side { flex: 1; min-width: 0; }

  .sec { background: ${BLUE}; color: #fff; font-weight: 600; font-size: 10.5px;
         letter-spacing: 1px; text-transform: uppercase;
         padding: 7px 12px; border-radius: 6px; margin-bottom: 6px; }
  .table { border: 1px solid ${DIVIDER}; }
  .tr { display: flex; justify-content: space-between; align-items: center; gap: 10px;
        padding: 6px 12px; border-bottom: 1px solid ${DIVIDER}; }
  .tr:last-child { border-bottom: none; }
  .tr em { display: block; font-style: normal; font-size: 8.5px; color: #777; margin-top: 1px; }
  .tr.alt { background: ${LIGHT}; }
  .tr.head { background: ${BLUE}; color: #fff; font-weight: 600; font-size: 9.5px;
             letter-spacing: 0.8px; text-transform: uppercase; }
  .tr.total { background: ${DEEP}; color: #fff; font-weight: 600; }

  /* summary boxes */
  .box { border: 1px solid; border-radius: 8px; overflow: hidden; }
  .box h3 { margin: 0; padding: 8px 12px; font-size: 10.5px; font-weight: 600;
            letter-spacing: 1.1px; text-transform: uppercase; color: #fff; }
  .box-body { padding: 4px 0; }
  .ln { display: flex; justify-content: space-between; padding: 5px 12px; color: #555; }
  .ln span:last-child { font-weight: 600; color: #111827; }
  .grand { display: flex; justify-content: space-between; padding: 10px 12px;
           color: #fff; font-weight: 600; font-size: 11.5px; letter-spacing: 0.4px; }

  .terms { border: 1px solid #CFE0F5; background: ${LIGHTER}; border-radius: 8px; padding: 10px 12px; }
  .terms h4 { margin: 0 0 6px; font-size: 12px; font-weight: 700; color: ${NAVY}; }
  .terms div { font-size: 10px; color: #666; margin-bottom: 3px; }

  /* footer */
  .banner { background: ${DEEP}; color: #fff; border-radius: 10px; padding: 14px 24px;
            display: flex; justify-content: space-between; align-items: center; }
  .banner b { font-size: 17px; font-weight: 700; letter-spacing: 1px; }
  .banner span { font-size: 21px; font-weight: 700; }

  .sign { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 4px; }
  .sign b { font-size: 9.5px; font-weight: 600; color: #4B5563; letter-spacing: 0.8px; text-transform: uppercase; }
  .rule { width: 170px; border-top: 1px solid ${DIVIDER}; margin-top: 34px; }
  .note { font-size: 9.5px; color: #666; text-align: center; padding-top: 16px; }
</style></head>
<body>

  <div class="head-wrap">
    <div class="bar">
      <div class="brand">
        ${logo ? `<img src="${esc(logo)}" alt=""><span class="vrule"></span>` : ''}
        <div>
          <div class="eyebrow">Plot Price Quotation</div>
          <h1>${esc(title)}</h1>
          <p>${esc(subtitle)}</p>
        </div>
      </div>
      <div class="right">
        <div class="doc-title">QUOTATION</div>
        <table class="doc-meta">
          <tr><td>Date</td><td>${dfmt(q.quotationDate)}</td></tr>
          ${ref ? `<tr><td>Ref No.</td><td>${esc(ref)}</td></tr>` : ''}
          ${q.plotNumber ? `<tr><td>Plot No.</td><td>${esc(q.plotNumber)}</td></tr>` : ''}
        </table>
      </div>
    </div>
    <div class="rule-gold"></div>
    <div class="rule-blue"></div>
  </div>

  <div class="gap"></div>

  <div class="cards">
    <div class="card"><h2>Customer Details</h2><div class="card-body">
      ${kv('Name', q.customerName)}
      ${kv('Mobile', q.mobileNumber)}
      ${kv('Email', q.email)}
      ${kv('Address', q.address)}
    </div></div>
    <div class="card alt"><h2>Project Details</h2><div class="card-body">
      ${kv('Project', q.projectName)}
      ${kv('Plot No.', q.plotNumber)}
      ${kv('Plot Size', `${nfmt(q.plotSize)} sq ft`)}
      ${kv('Dimensions', q.plotDimensions)}
      ${kv('Facing', q.plotFacing)}
      ${kv('Rate', `${rs(q.ratePerSqFt)} / sq ft`)}
      ${kv('Prepared by', q.createdByName)}
    </div></div>
  </div>

  <div class="gap"></div>

  <div class="cols">
    <div class="left">
      <div class="sec">1. Plot Amount</div>
      <div class="table">
        ${head()}
        ${row('Total Plot Amount', q.totalPlotAmount, { sub: `${nfmt(q.plotSize)} sq ft x ${rs(q.ratePerSqFt)}` })}
        ${row('Booking Amount', q.bookingAmount, { alt: true })}
        ${row(downLabel, q.downPayment)}
        ${row('Loan Amount', q.loanAmount, { alt: true })}
      </div>
      <div class="gap"></div>

      <div class="sec">2. Stamp Duty &amp; Registration</div>
      <div class="table">
        ${head()}
        ${row(`Stamp Duty (${Math.round(q.stampDutyPercent || 0)}%)`, q.stampDutyAmount)}
        ${row('Registration', q.registrationAmount, { alt: true })}
        ${row('DSC', dsc)}
        ${row('Stamp + Reg + DSC Total', stampReg, { total: true })}
      </div>
      <div class="gap"></div>

      <div class="sec">3. Administrative Charges</div>
      <div class="table">
        ${head()}
        ${row('Legal Fees', q.mutation)}
        ${row('Maintenance', q.societyCharges, { alt: true })}
        ${row('Admin Total', q.adminTotal, { total: true })}
      </div>
    </div>

    <div class="side">
      <div class="box" style="border-color:#A5D6A7;background:${LIGHT_GREEN}">
        <h3 style="background:${GREEN_HEAD}">Payment Summary</h3>
        <div class="box-body">
          ${line('Plot Amount', q.totalPlotAmount)}
          ${line('Stamp + Reg + DSC', stampReg)}
          ${line('Admin Charges', q.adminTotal)}
        </div>
        <div class="grand" style="background:${GREEN}"><span>GRAND TOTAL</span><span>${rs(q.finalTotalAmount)}</span></div>
      </div>
      <div class="gap"></div>

      <div class="box" style="border-color:#F8C27A;background:${LIGHT_ORANGE}">
        <h3 style="background:${ORANGE}">Loan Breakdown</h3>
        <div class="box-body">
          ${line('Total Plot Amount', q.totalPlotAmount)}
          ${line('- Booking Amount', q.bookingAmount)}
          ${line(`- ${downLabel}`, q.downPayment)}
        </div>
        <div class="grand" style="background:${ORANGE}"><span>= Loan Amount</span><span>${rs(q.loanAmount)}</span></div>
      </div>
      <div class="gap"></div>

      <div class="terms">
        <h4>Terms &amp; Notes</h4>
        ${TERMS.map((t) => `<div>• ${esc(t)}</div>`).join('')}
      </div>
    </div>
  </div>

  <div class="gap"></div><div class="gap"></div>

  <div class="banner"><b>FINAL TOTAL AMOUNT</b><span>${rs(q.finalTotalAmount)}</span></div>

  <div class="gap"></div>

  <div class="sign">
    <div><b>Customer Signature</b><div class="rule"></div></div>
    <div class="note">This is a computer-generated quotation. All amounts are in INR.</div>
    <div style="text-align:right"><b>Authorized Signature</b><div class="rule" style="margin-left:auto"></div></div>
  </div>

</body></html>`;
}

/* Inline the logo once per session; fall back to an absolute URL. */
let cachedLogo = null;

async function logoAsDataUrl(src) {
  if (!src) return '';
  if (src.startsWith('data:')) return src;
  if (cachedLogo) return cachedLogo;
  try {
    const blob = await (await fetch(src)).blob();
    cachedLogo = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return cachedLogo;
  } catch {
    return new URL(src, window.location.href).href;
  }
}

/* The window opens synchronously (before any await) so the pop-up
   blocker ties it to the click; printing waits on the images. */
async function openQuotationWindow(q, opts = {}, print) {
  /* The Android app has no pop-up windows or print sheet: make the PDF
     and open it in the phone's PDF app, which can print it. */
  if (isAndroidWebView()) {
    if (!hasBridge()) return false;
    const blob = await quotationPdfBlob(q, opts);
    return viewBlob(blob, quotationFileName(q));
  }

  const w = window.open('', '_blank', 'width=900,height=1200');
  if (!w) return false;

  const logo = await logoAsDataUrl(opts.logo ?? logoAsset);
  w.document.write(quotationHtml(q, { ...opts, logo }));
  w.document.close();

  if (print) {
    await Promise.all([...w.document.images].map((img) => (img.complete
      ? null
      : new Promise((resolve) => { img.onload = img.onerror = resolve; }))));
    // Let the web fonts finish so the serif title prints, not the fallback.
    try {
      await Promise.race([
        w.document.fonts?.ready,
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch { /* print with fallback fonts */ }
    w.focus();
    w.print();
  }
  return true;
}

/** Open the print sheet. Returns false if the pop-up was blocked. */
export function printQuotation(q, opts) {
  return openQuotationWindow(q, opts, true);
}

/** Preview without the print sheet. */
export function previewQuotation(q, opts) {
  return openQuotationWindow(q, opts, false);
}
/* =====================================================================
   PDF — the same sheet as a real .pdf file, for Download and WhatsApp.

   The HTML is rendered into an off-screen iframe (so the app's own CSS
   can't leak in), photographed with html2canvas and placed on one A4
   page with jsPDF. Both libraries are loaded only when a PDF is asked
   for, so they add nothing to the app's first load.

     npm install html2canvas jspdf
===================================================================== */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const slug = (s) => String(s || '')
  .trim()
  .replace(/[^\p{L}\p{N}]+/gu, '-')
  .replace(/^-+|-+$/g, '');

/** e.g. Quotation-Oasis-38-Plot-51-Rohan-Deshmukh.pdf */
export function quotationFileName(q) {
  const parts = ['Quotation', slug(q.projectName), q.plotNumber ? `Plot-${slug(q.plotNumber)}` : '', slug(q.customerName)];
  return `${parts.filter(Boolean).join('-')}.pdf`;
}

async function renderCanvas(q, opts = {}) {
  const logo = await logoAsDataUrl(opts.logo ?? logoAsset);
  const html = quotationHtml(q, { ...opts, logo });

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // 794 CSS px = A4 width at 96 dpi
  frame.style.cssText = 'position:fixed;left:-12000px;top:0;width:794px;height:1123px;border:0;';
  document.body.appendChild(frame);

  try {
    await new Promise((resolve) => {
      frame.onload = resolve;
      frame.srcdoc = html;
    });
    const doc = frame.contentDocument;
    // the printer's 10 mm margin, as padding
    doc.body.style.padding = '30px 32px';
    doc.body.style.background = '#fff';

    await Promise.all([...doc.images].map((img) => (img.complete
      ? null
      : new Promise((r) => { img.onload = img.onerror = r; }))));
    try { await Promise.race([doc.fonts?.ready, wait(2500)]); } catch { /* fallback fonts */ }

    const height = Math.max(doc.documentElement.scrollHeight, 1123);
    frame.style.height = `${height}px`;

    const { default: html2canvas } = await import('html2canvas');
    return await html2canvas(doc.body, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      windowWidth: 794,
      windowHeight: height,
      logging: false,
    });
  } finally {
    frame.remove();
  }
}

/** The quotation as a PDF Blob (one A4 page). */
export async function quotationPdfBlob(q, opts) {
  const canvas = await renderCanvas(q, opts);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

  const PW = 210;
  const PH = 297;
  let w = PW;
  let h = (canvas.height * PW) / canvas.width;
  if (h > PH) { w = (PW * PH) / h; h = PH; }      // shrink a long sheet onto one page

  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (PW - w) / 2, 0, w, h);
  pdf.setProperties({
    title: `Quotation – ${q.customerName || ''} – Plot ${q.plotNumber || ''}`,
    subject: q.projectName || 'Quotation',
  });
  return pdf.output('blob');
}

/** The quotation as a File, ready for navigator.share. */
export async function quotationPdfFile(q, opts) {
  const blob = await quotationPdfBlob(q, opts);
  return new File([blob], quotationFileName(q), { type: 'application/pdf' });
}

/** Save a Blob/File to the device's Downloads (browser or Android app).
    Returns 'saved' | 'unsupported'. */
export function saveFile(blob, name) {
  return saveBlob(blob, name || blob.name || 'quotation.pdf', 'application/pdf');
}

/** Generate the PDF and download it. */
export async function downloadQuotationPdf(q, opts) {
  const file = await quotationPdfFile(q, opts);
  await saveFile(file);
  return file;
}

/** The customer's number as WhatsApp wants it: digits, with 91 for a 10-digit Indian number. */
export function whatsappNumber(raw) {
  const d = String(raw || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) return `91${d}`;
  return d;
}

/** The message that goes with the PDF. */
export function whatsappText(q) {
  const lines = [
    `Dear ${q.customerName || 'Sir/Madam'},`,
    '',
    `Please find attached the quotation for Plot ${q.plotNumber || '—'}${q.projectName ? `, ${q.projectName}` : ''}.`,
    `Final total: ${rs(q.finalTotalAmount)}`,
  ];
  if (q.createdByName) lines.push('', `Regards,`, q.createdByName);
  return lines.join('\n');
}

/** True where the browser can hand a PDF to the share sheet (phones, most tablets). */
export function canSharePdf() {
  if (hasBridge()) return true;
  try {
    return typeof navigator !== 'undefined'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [new File(['x'], 'q.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
}

/**
 * Open the share sheet with the PDF attached; WhatsApp is one of the
 * targets. Returns 'shared' | 'cancelled' | 'needs-tap' | 'failed'.
 * 'needs-tap' means generating the PDF took long enough that the browser
 * no longer counts the tap — tapping again shares the ready file at once.
 */
export async function sharePdf(file, q) {
  /* In the Android app this sends the PDF straight into the customer's
     WhatsApp chat; in a phone browser it opens the share sheet. */
  const r = await shareFile({
    blob: file,
    name: file.name,
    title: file.name,
    text: whatsappText(q),
    target: 'whatsapp',
    phone: whatsappNumber(q.mobileNumber),
  });
  return r === 'unsupported' ? 'failed' : r;
}