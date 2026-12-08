// pages/SiteVisitTab.jsx — the "Site visit" tab on EmployeeHome (Oasis theme).
//
// Built like the Quotations tab next to it: heading, search, count, then a
// card grid. A card opens /sitevisits/:id; "New site visit" opens
// /sitevisits/new. Visits come live from the `sitevisitoasis` collection.

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { EmptyState, SearchBar } from '../components/HomeParts';
import { selfieSrc, visitDateTime, visitUid } from '../lib/SiteVisit';
import { watchEmployeeSiteVisits } from '../services/Sitevisitservice';

function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

function Tag({ children, strong }) {
  return (
    <span style={{
      fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 999,
      background: strong ? 'var(--o-forest)' : 'var(--o-ivory)',
      color: strong ? 'var(--o-gold-soft)' : 'var(--o-forest-2)',
      border: '1px solid var(--o-hair)', whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  );
}

function VisitCard({ visit: v, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{
        display: 'flex', gap: 14, alignItems: 'center', width: '100%',
        padding: 14, textAlign: 'left', cursor: 'pointer',
        background: 'transparent', border: 0, font: 'inherit', color: 'inherit',
      }}
    >
      {v.selfieBase64 ? (
        <img
          src={selfieSrc(v.selfieBase64)}
          alt=""
          style={{
            width: 64, height: 64, flex: 'none', borderRadius: 10, objectFit: 'cover',
            border: '1px solid var(--o-hair)',
          }}
        />
      ) : (
        <div style={{
          width: 64, height: 64, flex: 'none', borderRadius: 10, background: 'var(--o-ivory)',
        }} />
      )}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="card-title"
          style={{
            fontSize: 21, fontWeight: 600, color: 'var(--o-forest)', lineHeight: 1.15,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}
        >
          {v.customerName || 'Unnamed customer'}
        </div>
        <div style={{ fontSize: 12, color: 'var(--o-muted)', margin: '3px 0 8px' }}>
          {visitDateTime.format(v.visitDate)}
          {v.customerPhone ? ` · ${v.customerPhone}` : ''}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {v.projectInterest && <Tag strong>{v.projectInterest}</Tag>}
          {v.plotNumber && <Tag>Plot {v.plotNumber}</Tag>}
        </div>
      </div>
    </button>
  );
}

export default function SiteVisitTab({ user }) {
  const navigate = useNavigate();
  const uid = visitUid(user);

  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    return watchEmployeeSiteVisits(
      uid,
      (list) => { setVisits(list); setLoading(false); setError(null); },
      (err) => {
        console.error('[site visits]', err);
        setError(
          err?.code === 'failed-precondition'
            ? 'This list needs a Firestore index that does not exist yet. The browser console has a link that creates it.'
            : err?.message || 'Could not load site visits.',
        );
        setLoading(false);
      },
    );
  }, [uid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter((v) => (
      v.customerName.toLowerCase().includes(q)
      || v.customerPhone.toLowerCase().includes(q)
      || v.projectInterest.toLowerCase().includes(q)
      || v.plotNumber.toLowerCase().includes(q)
    ));
  }, [visits, search]);

  return (
    <div className="tabpane">
      <header className="tabpane-head">
        <h2>Site visits</h2>
        <p>Your site visits, newest first. Record a new one with a selfie and the site location.</p>
      </header>

      <div className="tabpane-controls">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search by customer, phone, project or plot"
        />
        <div className="tabpane-meta">
          <span>{filtered.length} visit{filtered.length === 1 ? '' : 's'}</span>
          <button
            type="button"
            onClick={() => navigate('/sitevisits/new')}
            style={{
              padding: '9px 18px', borderRadius: 10, border: 0, cursor: 'pointer',
              background: 'var(--o-forest)', color: 'var(--o-gold-soft)',
              font: "600 13px 'Manrope', sans-serif",
            }}
          >
            + New site visit
          </button>
        </div>
      </div>

      {error ? (
        <EmptyState title="Site visits didn’t load" body={error} />
      ) : loading ? <Spinner /> : filtered.length === 0 ? (
        <EmptyState
          searching={!!search}
          title={search ? 'No visits match that search' : 'No site visits yet'}
          body={search ? 'Try a shorter or different term.' : 'Tap “New site visit” when you are on site with a customer.'}
        />
      ) : (
        <div className="cardgrid">
          {filtered.map((v) => (
            <VisitCard key={v.id} visit={v} onOpen={() => navigate(`/sitevisits/${v.id}`)} />
          ))}
        </div>
      )}
    </div>
  );
}