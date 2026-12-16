import React, { useEffect, useMemo, useState } from 'react';

import { userUid } from '../lib/Quote';
import { sessionUser } from '../lib/Session';
import { watchAllQuotations, watchEmployeeQuotations } from '../services/Quotationservice';
import { ACCENT, HAIR, MONO, PANEL, SANS } from '../theme/tokens';
import { inr, shortDate } from './HomeParts';

/**
 * Admins see every quotation; employees see only the ones they created.
 *
 * This is a UI rule only. Login is custom (saraswati_user + localStorage),
 * not Firebase Auth, so Firestore rules cannot tell users apart. Real
 * enforcement needs Firebase Auth.
 */

const DIM = '#8B96A3';
const RED = '#E68A72';

/* Matches whichever field your user documents use for the admin flag.
   Check one admin document in saraswati_user and keep only the line
   that applies. */
export const isAdminUser = (u) => {
  const x = u || sessionUser() || {};
  const role = String(x.role || x.userRole || x.type || '').toLowerCase();
  return x.isAdmin === true || role === 'admin' || role === 'superadmin';
};

function Empty({ children }) {
  return (
    <div style={{
      fontFamily: MONO, fontSize: 13, color: DIM, lineHeight: 1.7,
      padding: '34px 18px', textAlign: 'center',
    }}>
      {children}
    </div>
  );
}

export default function QuotationsList({ user, onOpen, isAdmin: isAdminProp }) {
  const uid = userUid(user);
  const admin = isAdminProp ?? isAdminUser(user);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [term, setTerm] = useState('');

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      setErr('Not signed in.');
      return undefined;
    }

    setLoading(true);
    setErr('');

    const onChange = (list) => {
      setRows(list);
      setLoading(false);
    };

    const onError = (e) => {
      setLoading(false);
      setErr(e?.message || 'Could not load quotations.');
      console.error('[quotations]', e);
    };

    return admin
      ? watchAllQuotations(onChange, onError)
      : watchEmployeeQuotations(uid, onChange, onError);
  }, [uid, admin]);

  const visible = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((q) => [
      q.customerName, q.mobileNumber, q.plotNumber, q.projectName,
      admin ? q.createdByName : '',
    ].some((v) => String(v || '').toLowerCase().includes(t)));
  }, [rows, term, admin]);

  const total = useMemo(
    () => visible.reduce((sum, q) => sum + (q.finalTotalAmount || 0), 0),
    [visible],
  );

  return (
    <div>
      <input
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder={admin ? 'Search customer, mobile, plot, employee' : 'Search customer, mobile, plot'}
        aria-label="Search quotations"
        style={{
          width: '100%', boxSizing: 'border-box', padding: '10px 13px',
          marginBottom: 14, background: '#0D1117',
          border: `1px solid ${HAIR}`, borderRadius: 9,
          color: '#EFEAE0', fontFamily: MONO, fontSize: 13, outline: 'none',
        }}
      />

      {!loading && !err && visible.length > 0 && (
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
          gap: 12, marginBottom: 12, fontFamily: MONO, fontSize: 12, color: DIM,
        }}>
          <span>
            {visible.length} quotation{visible.length === 1 ? '' : 's'}
            {term ? ` of ${rows.length}` : ''}
            {admin ? ' · all employees' : ''}
          </span>
          <span>{inr.format(total)}</span>
        </div>
      )}

      {loading && <Empty>Loading quotations…</Empty>}

      {!loading && err && (
        <div
          role="alert"
          style={{
            fontFamily: MONO, fontSize: 13, color: RED, lineHeight: 1.7,
            padding: '18px 16px', border: '1px solid rgba(230,138,114,0.35)',
            borderRadius: 10, background: 'rgba(230,138,114,0.06)',
          }}
        >
          {err}
        </div>
      )}

      {!loading && !err && rows.length === 0 && (
        <Empty>
          No quotations yet.
          <br />
          Open a plot on the map and save one.
        </Empty>
      )}

      {!loading && !err && rows.length > 0 && visible.length === 0 && (
        <Empty>Nothing matches “{term}”.</Empty>
      )}

      <div style={{ display: 'grid', gap: 9 }}>
        {visible.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => onOpen(q)}
            style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
              gap: 14, width: '100%', textAlign: 'left', cursor: 'pointer',
              padding: '13px 15px', background: PANEL,
              border: `1px solid ${HAIR}`, borderRadius: 10,
            }}
          >
            <span style={{ minWidth: 0 }}>
              <span style={{
                display: 'block', fontFamily: SANS, fontSize: 15, fontWeight: 700,
                color: ACCENT, wordBreak: 'break-word',
              }}>
                {q.customerName || 'Unnamed customer'}
              </span>
              <span style={{
                display: 'block', fontFamily: MONO, fontSize: 12, color: DIM, marginTop: 3,
              }}>
                Plot {q.plotNumber || '—'} · {shortDate.format(q.quotationDate)}
                {admin && q.createdByName ? ` · by ${q.createdByName}` : ''}
              </span>
            </span>
            <span style={{
              fontFamily: MONO, fontSize: 14, color: '#EFEAE0', whiteSpace: 'nowrap',
            }}>
              {inr.format(q.finalTotalAmount)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}