import React from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../context/Authcontext';
import { SANS } from '../theme/tokens';
import SiteVisitList from '../components/sitevisit/SiteVisitList';

/** /sitevisits — every visit for an admin, your own otherwise. */
export default function SiteVisitsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.isAdmin === true;

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: 16, fontFamily: SANS }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => nav('/')}
          aria-label="Back"
          style={{
            background: 'none', border: 'none', color: '#8B96A3',
            fontSize: 22, cursor: 'pointer', padding: 4,
          }}
        >
          ←
        </button>
        <h1 style={{ margin: 0, fontSize: 20, color: '#EFEAE0', letterSpacing: '0.04em' }}>
          Site visits
        </h1>
      </div>

      <SiteVisitList
        user={user}
        isAdmin={isAdmin}
        onOpen={(v) => nav(`/sitevisits/${v.id}`)}
        onNew={() => nav('/sitevisits/new')}
      />
    </div>
  );
}
