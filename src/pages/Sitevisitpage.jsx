import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAuth } from '../context/Authcontext';
import { MONO } from '../theme/tokens';
import { getSiteVisit } from '../services/Sitevisitservice';
import SiteVisitDetail from '../components/sitevisit/SiteVisitDetail';

/** /sitevisits/:id — one saved visit, linkable like a quotation. */
export default function SiteVisitPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.isAdmin === true;

  const [visit, setVisit] = useState(undefined);   // undefined = loading, null = missing
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    setVisit(undefined);
    getSiteVisit(id)
      .then((v) => { if (alive) setVisit(v); })
      .catch((e) => { if (alive) { setErr(e.message); setVisit(null); } });
    return () => { alive = false; };
  }, [id]);

  /* Close (and delete) go straight home, with the Site visit tab open. */
  const back = () => nav('/', { replace: true, state: { tab: 'visits' } });

  if (visit === undefined || visit === null) {
    return (
      <div style={{ padding: 24, fontFamily: MONO, fontSize: 13, color: '#8B96A3' }}>
        {visit === undefined ? 'Loading…' : (err || 'This site visit does not exist.')}
        {visit === null && (
          <div style={{ marginTop: 12 }}>
            <button type="button" onClick={back} style={{ cursor: 'pointer' }}>
              Back to home
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <SiteVisitDetail
      visit={visit}
      isAdmin={isAdmin}
      onClose={back}
      onDeleted={back}
    />
  );
}