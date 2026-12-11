import React, { useState } from 'react';
import { motion } from 'framer-motion';

import { inr, plain, shortDate } from './HomeParts';
import { ACCENT, HAIR, MONO, PANEL, SANS } from '../theme/tokens';
import { printQuotation, previewQuotation } from '../lib/quotationHtml';
import { deleteQuotation } from '../services/Quotationservice';
import useQuotationPdf from '../hooks/useQuotationPdf';

/**
 * The saved quotation, shown in the same order as the printed Oasis 38
 * sheet: details, 1. Plot Amount, 2. Stamp Duty & Registration,
 * 3. Administrative Charges, Payment Summary, Loan Breakdown, Final total.
 * Print hands the same record to quotationHtml, so screen and paper match.
 */

const GREEN = '#8CC98F';
const ORANGE = '#F5A35C';

/* Defined outside the component so they keep a stable identity. */
function Row({ label, value, strong, colour }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', gap: 12,
      padding: '9px 0', borderBottom: `1px solid ${HAIR}`,
      fontFamily: MONO, fontSize: strong ? 14 : 13,
      fontWeight: strong ? 700 : 500,
      color: colour || (strong ? ACCENT : '#D5DBE2'),
    }}>
      <span>{label}</span><span>{inr.format(value || 0)}</span>
    </div>
  );
}

function Section({ title, colour, children }) {
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{
        fontFamily: SANS, fontSize: 12, color: colour || '#8B96A3', fontWeight: 700,
        letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 4,
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{
        fontFamily: SANS, fontSize: 10, letterSpacing: '0.12em',
        textTransform: 'uppercase', color: '#6F7A87', marginBottom: 3,
      }}>
        {label}
      </div>
      <div style={{
        fontFamily: MONO, fontSize: 13, color: '#EFEAE0', wordBreak: 'break-word',
      }}>
        {value || '—'}
      </div>
    </div>
  );
}

export default function QuotationDetail({
  quotation: q, isAdmin = false, onClose, onEdit, onDeleted,
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pdf = useQuotationPdf();

  const num = (v) => Number(v) || 0;
  const dsc = num(q.dsc);
  const stampReg = num(q.stampDutyAmount) + num(q.registrationAmount) + dsc;

  /* Down payment % as the modal saves it; older records only have
     downPaymentOption ("20%"), and the oldest neither. */
  const pctRaw = parseFloat(String(q.downPaymentPercent ?? q.downPaymentOption ?? '').replace('%', ''));
  const downPct = Number.isFinite(pctRaw) ? pctRaw : null;
  const downLabel = downPct !== null ? `Down payment (${downPct}%)` : 'Down payment';

  /* Dates may come back as a Firestore Timestamp, an ISO string or a Date. */
  const asDate = (v) => {
    if (!v) return null;
    const d = typeof v?.toDate === 'function' ? v.toDate() : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const qDate = asDate(q.quotationDate);
  const printable = { ...q, quotationDate: qDate || q.quotationDate };

  const print = async () => {
    if (!(await printQuotation(printable))) {
      setErr('The print window was blocked. Allow pop-ups for this site.');
    }
  };

  const preview = async () => {
    if (!(await previewQuotation(printable))) {
      setErr('The preview window was blocked. Allow pop-ups for this site.');
    }
  };

  const remove = async () => {
    if (!q.id) return;
    setBusy(true);
    try {
      await deleteQuotation(q.id);
      if (onDeleted) onDeleted(q.id);
      onClose();
    } catch (e) {
      setBusy(false);
      setErr(e?.message || 'Could not delete this quotation.');
    }
  };

  const btn = {
    padding: '13px 20px', borderRadius: 8, fontFamily: SANS, fontSize: 14,
    letterSpacing: '0.08em', textTransform: 'uppercase', cursor: 'pointer',
    touchAction: 'manipulation',
  };

  return (
    <div
      onClick={onClose}
      role="presentation"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(8,11,15,0.78)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16, zIndex: 40,
      }}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Quotation for ${q.customerName}`}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        style={{
          width: '100%', maxWidth: 560, background: PANEL, border: `1px solid ${HAIR}`,
          borderRadius: 14, padding: 20, maxHeight: '90vh', overflowY: 'auto',
          WebkitOverflowScrolling: 'touch', boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{
              fontFamily: SANS, fontSize: 10, letterSpacing: '0.16em',
              textTransform: 'uppercase', color: '#6F7A87',
            }}>
              Quotation{q.id ? ` · Ref ${q.id.slice(0, 8).toUpperCase()}` : ''}
            </div>
            <div style={{
              fontFamily: SANS, fontSize: 24, color: ACCENT, fontWeight: 700,
              letterSpacing: '0.02em', marginTop: 2, wordBreak: 'break-word',
            }}>
              {q.customerName || 'Unnamed customer'}
            </div>
            <div style={{ fontFamily: MONO, fontSize: 12, color: '#8B96A3', marginTop: 4 }}>
              {q.projectName || '—'} · Plot {q.plotNumber || '—'}{qDate ? ` · ${shortDate.format(qDate)}` : ''}
            </div>
          </div>
          <button
            type="button" onClick={onClose} aria-label="Close"
            style={{
              background: 'none', border: 'none', color: '#8B96A3',
              fontSize: 22, lineHeight: 1, cursor: 'pointer', padding: 4,
            }}
          >
            ×
          </button>
        </div>

        <Section title="Customer & project details">
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 12, padding: '12px 14px', background: '#0D1117',
            border: `1px solid ${HAIR}`, borderRadius: 10,
          }}>
            <Fact label="Mobile" value={q.mobileNumber} />
            <Fact label="Email" value={q.email} />
            <Fact label="Address" value={q.address} />
            <Fact label="Project" value={q.projectName} />
            <Fact label="Plot no." value={q.plotNumber} />
            <Fact label="Plot size" value={`${plain.format(num(q.plotSize))} sq ft`} />
            <Fact label="Dimensions" value={q.plotDimensions} />
            <Fact label="Facing" value={q.plotFacing} />
            <Fact label="Rate" value={`${inr.format(num(q.ratePerSqFt))} / sq ft`} />
            <Fact label="Prepared by" value={q.createdByName} />
          </div>
        </Section>

        <Section title="1. Plot amount">
          <Row label="Total plot amount" value={q.totalPlotAmount} strong />
          <Row label="Booking amount" value={q.bookingAmount} />
          <Row label={downLabel} value={q.downPayment} colour={GREEN} />
          <Row label="Loan amount" value={q.loanAmount} colour={GREEN} />
        </Section>

        <Section title="2. Stamp duty & registration">
          <Row label={`Stamp duty (${Math.round(q.stampDutyPercent || 0)}%)`} value={q.stampDutyAmount} />
          <Row label="Registration" value={q.registrationAmount} />
          <Row label="DSC" value={dsc} />
          <Row label="Stamp + Reg + DSC total" value={stampReg} strong />
        </Section>

        <Section title="3. Administrative charges">
          <Row label="Legal fees" value={q.mutation} />
          <Row label="Maintenance" value={q.societyCharges} />
          <Row label="Admin total" value={q.adminTotal} strong />
        </Section>

        <Section title="Payment summary" colour={GREEN}>
          <Row label="Plot amount" value={q.totalPlotAmount} />
          <Row label="Stamp + Reg + DSC" value={stampReg} />
          <Row label="Admin charges" value={q.adminTotal} />
          <Row label="Grand total" value={q.finalTotalAmount} strong colour={GREEN} />
        </Section>

        <Section title="Loan breakdown" colour={ORANGE}>
          <Row label="Total plot amount" value={q.totalPlotAmount} />
          <Row label="− Booking amount" value={q.bookingAmount} />
          <Row label={`− ${downLabel}`} value={q.downPayment} />
          <Row label="= Loan amount" value={q.loanAmount} strong colour={ORANGE} />
        </Section>

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
          gap: 12, padding: '14px 16px', marginTop: 18,
          background: '#0D1117', border: `1px solid ${HAIR}`, borderRadius: 10,
        }}>
          <span style={{
            fontFamily: SANS, fontSize: 12, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: '#8B96A3',
          }}>
            Final total amount
          </span>
          <span style={{ fontFamily: MONO, fontSize: 22, fontWeight: 700, color: GREEN }}>
            {inr.format(q.finalTotalAmount || 0)}
          </span>
        </div>

        {err && (
          <div style={{ fontFamily: MONO, fontSize: 12, color: '#E68A72', marginTop: 12 }}>
            {err}
          </div>
        )}
        {pdf.note && (
          <div role="status" style={{ fontFamily: MONO, fontSize: 12, color: '#B7C0CA', marginTop: 12 }}>
            {pdf.note}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => pdf.whatsapp(printable)}
            disabled={!!pdf.busy}
            style={{
              ...btn, flex: '1 1 200px', border: 'none',
              background: '#25D366', color: '#08321A', fontWeight: 700,
              opacity: pdf.busy && pdf.busy !== 'whatsapp' ? 0.6 : 1,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 7 }}><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>
            {pdf.busy === 'whatsapp' ? 'Preparing PDF…' : 'Send on WhatsApp'}
          </button>
          <button
            type="button"
            onClick={() => pdf.download(printable)}
            disabled={!!pdf.busy}
            style={{
              ...btn, flex: '1 1 170px', background: 'transparent',
              border: `1px solid ${ACCENT}`, color: ACCENT, fontWeight: 700,
              opacity: pdf.busy && pdf.busy !== 'download' ? 0.6 : 1,
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 7 }}><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>
            {pdf.busy === 'download' ? 'Creating PDF…' : 'Download PDF'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
          <button
            type="button" onClick={print}
            style={{
              ...btn, flex: '1 1 170px', border: 'none',
              background: ACCENT, color: '#141820', fontWeight: 700, letterSpacing: '0.1em',
            }}
          >
            Print / PDF
          </button>
          <button
            type="button" onClick={preview}
            style={{
              ...btn, flex: '0 1 130px', background: 'transparent',
              border: `1px solid ${HAIR}`, color: '#B7C0CA',
            }}
          >
            Preview
          </button>
          {onEdit && (
            <button
              type="button" onClick={() => onEdit(q)}
              style={{
                ...btn, flex: '0 1 110px', background: 'transparent',
                border: `1px solid ${HAIR}`, color: '#B7C0CA',
              }}
            >
              Edit
            </button>
          )}
          {isAdmin && q.id && (
            <button
              type="button"
              onClick={confirmDelete ? remove : () => setConfirmDelete(true)}
              disabled={busy}
              style={{
                ...btn, flex: '0 1 130px', background: 'transparent',
                border: '1px solid rgba(230,138,114,0.5)', color: '#E68A72',
              }}
            >
              {busy ? 'Deleting…' : confirmDelete ? 'Confirm delete' : 'Delete'}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}