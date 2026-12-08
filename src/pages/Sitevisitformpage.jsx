import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAuth } from '../context/Authcontext';
import SiteVisitModal from '../components/sitevisit/SiteVisitModal';

/**
 * /sitevisits/new — the new-visit form.
 *
 * From the map, link to /sitevisits/new?project=Oasis%2038&plot=01 and
 * the project and plot arrive filled in. Closing goes back where you came
 * from; saving opens the saved visit.
 */
export default function SiteVisitFormPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();

  const plotNo = params.get('plot') || '';

  return (
    <SiteVisitModal
      user={user}
      projectName={params.get('project') || ''}
      plot={plotNo ? { name: plotNo } : undefined}
      onClose={() => nav('/', { replace: true, state: { tab: 'visits' } })}
      onSaved={(v) => nav(`/sitevisits/${v.id}`, { replace: true })}
    />
  );
}