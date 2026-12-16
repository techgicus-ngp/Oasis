import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import QuotationsList, { isAdminUser } from '../components/QuotationsList';
import QuotationDetail from '../components/QuotationDetail';
import { useAuth } from '../context/Authcontext';
import { userUid } from '../lib/Quote';
import { ACCENT, CANVAS, HAIR, MONO, SANS } from '../theme/tokens';

/**
 * /quotations — the index, and the entry point for making a new one.
 *
 * Admin sees every employee's quotations; an employee sees only their own.
 * The detail opens as a modal over the list, so the scroll position and
 * search term are kept.
 *
 * Nothing splices a deleted record out of the list: the list is a live
 * subscription, so Firestore removes it as soon as the delete lands.
 */
export default function QuotationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [selected, setSelected] = useState(null);

  /* Guests can read the layouts but must not put their name on a
     customer-facing document. */
  const canCreate = user?.role !== 'guest';

  /* Admin sees every employee's quotations; everyone else sees their own. */
  const isAdmin = isAdminUser(user);

  /* Delete: an admin can delete any quotation, an employee only their own. */
  const owns = !!selected && selected.createdByUid === userUid(user);
  const canDelete = isAdmin || owns;

  return (
    <div style={{
      minHeight: '100vh', background: CANVAS, padding: '22px 18px 60px',
      boxSizing: 'border-box',
    }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div style={{
          display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 18,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontFamily: SANS, fontSize: 10, letterSpacing: '0.16em',
              textTransform: 'uppercase', color: '#6F7A87',
            }}>
              {user?.name || 'Saraswati Infra'}
              {isAdmin ? ' · Admin' : ''}
            </div>
            <h1 style={{
              fontFamily: SANS, fontSize: 26, fontWeight: 700, color: ACCENT,
              letterSpacing: '0.02em', margin: '2px 0 0',
            }}>
              Quotations
            </h1>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => navigate(-1)}
              style={{
                padding: '10px 15px', borderRadius: 8, background: 'transparent',
                border: `1px solid ${HAIR}`, color: '#B7C0CA',
                fontFamily: MONO, fontSize: 12, cursor: 'pointer',
              }}
            >
              Back
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => navigate('/quotations/new')}
                style={{
                  padding: '10px 16px', borderRadius: 8, border: 'none',
                  background: ACCENT, color: '#141820', fontWeight: 700,
                  fontFamily: SANS, fontSize: 12, letterSpacing: '0.08em',
                  textTransform: 'uppercase', cursor: 'pointer',
                }}
              >
                New quotation
              </button>
            )}
          </div>
        </div>

        <QuotationsList user={user} isAdmin={isAdmin} onOpen={setSelected} />
      </div>

      {selected && (
        <QuotationDetail
          quotation={selected}
          isAdmin={canDelete}
          onClose={() => setSelected(null)}
          onEdit={(q) => navigate(`/quotations/${q.id}/edit`)}
          onDeleted={() => setSelected(null)}
        />
      )}
    </div>
  );
}