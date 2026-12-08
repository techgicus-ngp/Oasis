import React, { useState } from 'react';
import { motion } from 'framer-motion';

import { ACCENT, HAIR, MONO, PANEL, SANS } from '../../theme/tokens';
import { mapsUrl, selfieSrc, visitDateTime } from '../../lib/SiteVisit';
import { deleteSiteVisit } from '../../services/Sitevisitservice';

/**
 * One saved site visit — what a card in SiteVisitList opens.
 * Same dialog style as QuotationDetail.
 */

const GREEN = '#8CC98F';

function Section({ title, children }) {
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{
        fontFamily: SANS, fontSize: 12, color: '#8B96A3', fontWeight: 700,
        letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6,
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

export default function SiteVisitDetail({
  visit: v, isAdmin = false, onClose, onDeleted,
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const remove = async () => {
    if (!v.id) return;
    setBusy(true);
    try {
      await deleteSiteVisit(v.id);
      if (onDeleted) onDeleted(v.id);
      onClose();
    } catch (e) {
      setBusy(false);
      setErr(e?.message || 'Could not delete this visit.');
    }
  };

  const btn = {
    padding: '13px 20px', borderRadius: 8, fontFamily: SANS, fontSize: 14,
    letterSpacing: '0.08em', textTransform: 'uppercase', cursor: 'pointer',
    touchAction: 'manipulation', textAlign: 'center', textDecoration: 'none',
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
        aria-label={`Site visit for ${v.customerName}`}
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
              Site visit{v.id ? ` · Ref ${v.id.slice(0, 8).toUpperCase()}` : ''}
            </div>
            <div style={{
              fontFamily: SANS, fontSize: 24, color: ACCENT, fontWeight: 700,
              letterSpacing: '0.02em', marginTop: 2, wordBreak: 'break-word',
            }}>
              {v.customerName || 'Unnamed customer'}
            </div>
            <div style={{ fontFamily: MONO, fontSize: 12, color: '#8B96A3', marginTop: 4 }}>
              {v.projectInterest}
              {v.plotNumber ? ` · Plot ${v.plotNumber}` : ''}
              {' · '}
              {visitDateTime.format(v.visitDate)}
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

        {v.selfieBase64 && (
          <Section title="Selfie with customer">
            <img
              src={selfieSrc(v.selfieBase64)}
              alt={`Selfie with ${v.customerName}`}
              style={{
                width: '100%', maxHeight: 360, objectFit: 'cover',
                borderRadius: 10, border: `1px solid ${HAIR}`,
              }}
            />
          </Section>
        )}

        <Section title="Details">
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 12, padding: '12px 14px', background: '#0D1117',
            border: `1px solid ${HAIR}`, borderRadius: 10,
          }}>
            <Fact label="Mobile" value={v.customerPhone} />
            <Fact label="Project" value={v.projectInterest} />
            <Fact label="Plot no." value={v.plotNumber} />
            <Fact label="Visited by" value={v.employeeName} />
            <Fact label="Location" value={v.locationAddress} />
          </div>
        </Section>

        {v.remarks && (
          <Section title="Remarks">
            <div style={{
              fontFamily: MONO, fontSize: 13, color: '#D5DBE2',
              lineHeight: 1.5, whiteSpace: 'pre-wrap',
            }}>
              {v.remarks}
            </div>
          </Section>
        )}

        {err && (
          <div style={{ fontFamily: MONO, fontSize: 12, color: '#E68A72', marginTop: 12 }}>
            {err}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <a
            href={mapsUrl(v)}
            target="_blank"
            rel="noreferrer"
            style={{
              ...btn, flex: '1 1 170px', border: 'none',
              background: ACCENT, color: '#141820', fontWeight: 700, letterSpacing: '0.1em',
            }}
          >
            View location
          </a>
          {v.customerPhone && (
            <a
              href={`tel:${v.customerPhone.replace(/\s/g, '')}`}
              style={{
                ...btn, flex: '0 1 120px', background: 'transparent',
                border: `1px solid ${GREEN}`, color: GREEN,
              }}
            >
              Call
            </a>
          )}
          {isAdmin && v.id && (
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