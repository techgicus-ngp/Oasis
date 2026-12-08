import React, { useEffect, useState } from 'react';

import { ACCENT, HAIR, MONO, PANEL, SANS } from '../../theme/tokens';
import { selfieSrc, visitDateTime, visitUid } from '../../lib/SiteVisit';
import { watchAllSiteVisits, watchEmployeeSiteVisits } from '../../services/Sitevisitservice';
import SiteVisitDetail from './SiteVisitDetail';
import SiteVisitModal from './SiteVisitModal';

/**
 * Site visits from `sitevisitoasis`, newest first. An admin sees every
 * visit; anyone else sees their own. A card opens SiteVisitDetail and
 * "New visit" opens SiteVisitModal.
 */

const GREEN = '#8CC98F';
const AMBER = '#E0B15C';

function Tag({ children, colour }) {
  return (
    <span style={{
      fontFamily: MONO, fontSize: 11, padding: '3px 8px', borderRadius: 6,
      border: `1px solid ${colour}55`, color: colour, whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  );
}

/* onOpen / onNew are optional. A page passes them to navigate to
   /sitevisits/:id and /sitevisits/new; without them the list opens the
   detail and the form itself, as overlays. */
export default function SiteVisitList({
  user, isAdmin = false, projectName = '', onOpen, onNew,
}) {
  const [visits, setVisits] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);

  const uid = visitUid(user);

  useEffect(() => {
    if (!isAdmin && !uid) {
      setVisits([]);
      return undefined;
    }
    setVisits(null);
    setError('');
    const onError = (e) => {
      setError(e.message);
      setVisits([]);
    };
    return isAdmin
      ? watchAllSiteVisits(setVisits, onError)
      : watchEmployeeSiteVisits(uid, setVisits, onError);
  }, [isAdmin, uid]);

  const needle = q.trim().toLowerCase();
  const list = (visits || []).filter((v) => !needle
    || v.customerName.toLowerCase().includes(needle)
    || v.customerPhone.toLowerCase().includes(needle)
    || v.projectInterest.toLowerCase().includes(needle)
    || v.plotNumber.toLowerCase().includes(needle)
    || v.employeeName.toLowerCase().includes(needle));

  return (
    <div style={{ fontFamily: SANS }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, phone, project, plot…"
          style={{
            flex: '1 1 220px', padding: '11px 14px', borderRadius: 8,
            background: '#0D1117', border: `1px solid ${HAIR}`, color: '#EFEAE0',
            fontFamily: MONO, fontSize: 13, outline: 'none',
          }}
        />
        <button
          type="button"
          onClick={() => (onNew ? onNew() : setCreating(true))}
          style={{
            padding: '11px 18px', borderRadius: 8, border: 'none', cursor: 'pointer',
            background: ACCENT, color: '#141820', fontWeight: 700,
            fontSize: 13, letterSpacing: '0.1em', textTransform: 'uppercase',
          }}
        >
          New visit
        </button>
      </div>

      <div style={{
        display: 'flex', justifyContent: 'space-between', margin: '16px 0 8px',
        fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#8B96A3',
      }}>
        <span>Site visits</span>
        <span>{visits ? `${list.length} total` : ''}</span>
      </div>

      {error && (
        <div style={{ fontFamily: MONO, fontSize: 12, color: '#E68A72', marginBottom: 10 }}>
          Could not load visits: {error}
        </div>
      )}

      {visits === null && (
        <div style={{ fontFamily: MONO, fontSize: 13, color: '#8B96A3', padding: '24px 0' }}>
          Loading…
        </div>
      )}

      {visits !== null && list.length === 0 && !error && (
        <div style={{
          padding: '32px 16px', textAlign: 'center', border: `1px dashed ${HAIR}`,
          borderRadius: 12, color: '#8B96A3', fontSize: 14,
        }}>
          {q ? 'No visits match that search.' : 'No site visits yet. Tap “New visit” to record one.'}
        </div>
      )}

      <div style={{ display: 'grid', gap: 10 }}>
        {list.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => (onOpen ? onOpen(v) : setOpen(v))}
            style={{
              display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left',
              width: '100%', padding: 12, borderRadius: 12, cursor: 'pointer',
              background: PANEL, border: `1px solid ${HAIR}`, color: 'inherit',
            }}
          >
            {v.selfieBase64 ? (
              <img
                src={selfieSrc(v.selfieBase64)}
                alt=""
                style={{
                  width: 56, height: 56, borderRadius: 10, objectFit: 'cover', flex: 'none',
                }}
              />
            ) : (
              <div style={{
                width: 56, height: 56, borderRadius: 10, flex: 'none', background: '#0D1117',
              }} />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{
                fontSize: 16, fontWeight: 700, color: ACCENT,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {v.customerName || 'Unnamed customer'}
              </div>
              <div style={{ fontFamily: MONO, fontSize: 12, color: '#8B96A3', margin: '2px 0 6px' }}>
                {visitDateTime.format(v.visitDate)}
                {isAdmin && v.employeeName ? ` · ${v.employeeName}` : ''}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {v.customerPhone && <Tag colour="#B7C0CA">{v.customerPhone}</Tag>}
                {v.projectInterest && <Tag colour={GREEN}>{v.projectInterest}</Tag>}
                {v.plotNumber && <Tag colour={AMBER}>Plot {v.plotNumber}</Tag>}
              </div>
            </div>
          </button>
        ))}
      </div>

      {open && (
        <SiteVisitDetail
          visit={open}
          isAdmin={isAdmin}
          onClose={() => setOpen(null)}
        />
      )}

      {creating && (
        <SiteVisitModal
          user={user}
          projectName={projectName}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}