import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';

import { AuthProvider } from './context/Authcontext';
import { ToastProvider } from './components/Toast';

import RequireAuth from './auth/RequireAuth';

/* The share gate and its loader are small and load with the app, so a
   customer's link goes straight into one continuous plot animation
   instead of a spinner, then the loader, then a spinner again. */
import ShareGate from './components/ShareGate';
import PlotLoader from './components/PlotLoader';

/* Each page is loaded only when it is opened, so the login screen and the
   home page don't wait for the map, the PDF tools and the forms. On a
   phone this cuts the first load several times over. */
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterEmployeePage = lazy(() => import('./pages/Registeremployeepage'));
const EmployeeHome = lazy(() => import('./pages/Employeehome'));
const PlanPage = lazy(() => import('./pages/PlanPage'));
const QuotationsListPage = lazy(() => import('./pages/Quotationspage'));
const QuotationPage = lazy(() => import('./pages/Quotationpage'));
const QuotationFormPage = lazy(() => import('./pages/Quotationformpage'));
const SiteVisitsPage = lazy(() => import('./pages/Sitevisitspage'));
const SiteVisitPage = lazy(() => import('./pages/Sitevisitpage'));
const SiteVisitFormPage = lazy(() => import('./pages/Sitevisitformpage'));

/* Shown for the split second a page is loading. */
function PageLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#2d2d2d' }}
    >
      <span
        style={{
          width: 34,
          height: 34,
          border: '3px solid rgba(255,255,255,0.18)',
          borderTopColor: '#C9A876',
          borderRadius: '50%',
          animation: 'appSpin .7s linear infinite',
        }}
      />
      <style>{'@keyframes appSpin{to{transform:rotate(360deg)}}'}</style>
    </div>
  );
}

/**
 * The public share link: /share/maps/:mapId?k=<token>
 *
 * ShareGate checks the token first (valid 24 h from the first open) and
 * only then renders the map. An expired or broken link never downloads
 * the map code at all. Staff use /maps/:mapId, which is not gated, so
 * their own links never expire.
 */
function SharedMap() {
  const { mapId } = useParams();
  return (
    <ShareGate mapId={mapId}>
      <Suspense fallback={<PlotLoader title="Loading layout" text="Marking out the plots" />}>
        <PlanPage share />
      </Suspense>
    </ShareGate>
  );
}

/**
 * A quotation gets its own URL rather than living in component state.
 *
 * The reason is the job: a salesman has one open, the customer asks a
 * question, he goes to the map to check a neighbouring plot and comes
 * back. With the quotation held in state that round trip loses it. With
 * a URL the back button returns to it, the browser's history works, and
 * a colleague can be sent a link to the exact record.
 *
 * Site visits follow the same pattern.
 *
 * `new` sits before `:id` so the literal wins — otherwise
 * /quotations/new resolves as a quotation whose id is the word "new".
 */
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterEmployeePage />} />
              <Route path="/share/maps/:mapId/*" element={<SharedMap />} />

              <Route path="/" element={<RequireAuth><EmployeeHome /></RequireAuth>} />

              <Route path="/quotations" element={<RequireAuth><QuotationsListPage /></RequireAuth>} />
              <Route path="/quotations/new" element={<RequireAuth><QuotationFormPage /></RequireAuth>} />
              <Route path="/quotations/:id" element={<RequireAuth><QuotationPage /></RequireAuth>} />
              <Route path="/quotations/:id/edit" element={<RequireAuth><QuotationFormPage /></RequireAuth>} />

              <Route path="/sitevisits" element={<RequireAuth><SiteVisitsPage /></RequireAuth>} />
              <Route path="/sitevisits/new" element={<RequireAuth><SiteVisitFormPage /></RequireAuth>} />
              <Route path="/sitevisits/:id" element={<RequireAuth><SiteVisitPage /></RequireAuth>} />

              <Route path="/maps/:mapId/*" element={<RequireAuth><PlanPage /></RequireAuth>} />

              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);