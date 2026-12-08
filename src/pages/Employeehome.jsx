// pages/EmployeeHome.jsx — Oasis Group theme
import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../context/Authcontext';
import { useIsWide } from '../hooks/useMediaQuery';
import { fetchMaps, watchEmployeeQuotations } from '../services/Quotationservice';
import { userUid } from '../lib/Quote';
import { QuotationCard, MapCard } from '../components/Cards';
import {
  Avatar, DocIcon, EmptyState, FilterChip, HomePartsStyles, MapIcon,
  NavRail, SearchBar, SignOutIcon, StatBar,CameraIcon
} from '../components/HomeParts';
import '../styles/home.css';
import banner from '../assets/banner.webp';

const SiteVisitTab = React.lazy(() => import('./SiteVisitTab'));

const TABS = [
  { key: 'maps', label: 'Layout maps', icon: <MapIcon /> },
  { key: 'quotations', label: 'Quotations', icon: <DocIcon /> },
  { key: 'visits', label: 'Site visit', icon: <CameraIcon /> },
];

/* Oasis theme CSS lives here, injected once. Every rule is scoped under
   .oasis so it wins over home.css without !important. */
const OASIS_CSS = `/* Oasis Group theme. Scoped under .oasis so it outranks home.css. */
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap');

.oasis {
  --o-forest: #0B2A1C;
  --o-forest-2: #123D28;
  --o-gold: #C9A96A;
  --o-gold-deep: #9A7B3C;
  --o-gold-soft: #E3CB92;
  --o-ivory: #F5F1E6;
  --o-ink: #16231B;
  --o-muted: #5E6B62;
  --o-hair: #E3DCC8;
  --hp-accent: var(--o-gold);
  background: var(--o-ivory);
  color: var(--o-ink);
  font-family: 'Manrope', system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.oasis h2, .oasis .phone-head-who strong, .oasis .card-title {
  font-family: 'Cormorant Garamond', Georgia, serif;
}

/* Banner */
.oasis-banner { position: relative; background: var(--o-forest); line-height: 0; }
.oasis-banner img { display: block; width: 100%; height: auto; }
.oasis-signout {
  position: absolute; top: max(10px, env(safe-area-inset-top, 0px)); right: 10px;
  background: rgba(11,42,28,.65); color: var(--o-gold-soft);
  border: 1px solid rgba(201,169,106,.45); backdrop-filter: blur(6px);
}

/* Desktop layout */
.oasis.shell--wide, .oasis .shell-main { background: var(--o-ivory); }
.oasis.shell--wide .oasis-banner { overflow: hidden; }
.oasis.shell--wide .oasis-banner img { height: clamp(230px, 26vw, 330px); object-fit: cover; object-position: 50% 50%; }
.oasis .shell-strip { max-width: 1180px; margin: -46px auto 0; padding: 0 40px; position: relative; z-index: 2; }
.oasis-stats {
  background: #fff; border: 1px solid var(--o-hair); border-top: 2px solid var(--o-gold);
  border-radius: 12px; padding: 18px 24px; box-shadow: 0 18px 36px -24px rgba(11,42,28,.55);
}
.oasis.shell--wide .shell-content { max-width: 1180px; margin: 0 auto; padding: 12px 40px 64px; }

/* Rail */
.oasis .rail, .oasis [class*="navrail"] {
  background: linear-gradient(180deg, var(--o-forest) 0%, #08201A 100%);
  color: var(--o-gold-soft); border-right: 1px solid rgba(201,169,106,.28);
}
.oasis .rail button, .oasis [class*="navrail"] button { color: var(--o-gold-soft); transition: background .2s, color .2s; }
.oasis .rail button:hover, .oasis [class*="navrail"] button:hover { background: rgba(201,169,106,.12); }
.oasis .rail button[aria-current="page"], .oasis .rail .is-on, .oasis [class*="navrail"] .is-on {
  background: rgba(201,169,106,.18); color: #fff; box-shadow: inset 3px 0 0 var(--o-gold);
}

/* Phone header */
.oasis .phone-head { background: var(--o-forest); padding: 0 0 16px; border-bottom: 2px solid var(--o-gold); box-shadow: 0 12px 24px -16px rgba(11,42,28,.65); }
.oasis .phone-head-top { display: flex; align-items: center; gap: 12px; padding: 14px 16px 2px; color: var(--o-gold-soft); }
.oasis .phone-head-who span { display: block; font-size: 12px; opacity: .8; }
.oasis .phone-head-who strong { font-size: 24px; font-weight: 600; color: #fff; line-height: 1.1; }
.oasis .phone-head > :not(.oasis-banner):not(.phone-head-top):not(.segmented) { margin: 12px 16px 0; }
.oasis .segmented { margin: 14px 16px 0; background: rgba(255,255,255,.07); border: 1px solid rgba(201,169,106,.35); border-radius: 12px; padding: 3px; display: flex; gap: 2px; }
.oasis .segmented-tab { flex: 1; display: inline-flex; justify-content: center; align-items: center; gap: 8px; padding: 10px 8px; border: 0; border-radius: 9px; background: transparent; color: var(--o-gold-soft); font: 600 13px 'Manrope', sans-serif; cursor: pointer; transition: background .2s, color .2s; }
.oasis .segmented-tab.is-on { background: var(--o-gold); color: var(--o-forest); }

/* Section head */
.oasis .tabpane-head { padding: 24px 16px 4px; }
.oasis .tabpane-head h2 { margin: 0; font-size: 34px; font-weight: 600; line-height: 1.1; color: var(--o-forest); }
.oasis .tabpane-head h2::after { content: ""; display: block; width: 44px; height: 2px; margin-top: 10px; background: var(--o-gold); }
.oasis .tabpane-head p { margin: 10px 0 0; max-width: 56ch; font-size: 14px; line-height: 1.6; color: var(--o-muted); }

/* Controls */
.oasis .tabpane-controls { display: grid; gap: 12px; padding: 16px 16px 8px; }
.oasis .tabpane-controls input {
  width: 100%; box-sizing: border-box; padding: 12px 33px; font: 500 14px 'Manrope', sans-serif;
  color: var(--o-ink); background: #fff; border: 1px solid var(--o-hair); border-radius: 10px;
  transition: border-color .2s, box-shadow .2s;
}
.oasis .tabpane-controls input:focus { outline: none; border-color: var(--o-gold); box-shadow: 0 0 0 3px rgba(201,169,106,.25); }
.oasis .tabpane-meta { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: var(--o-muted); }
.oasis .linkbtn { color: var(--o-forest-2); font-weight: 600; background: none; border: 0; text-decoration: underline; text-decoration-color: var(--o-gold); text-underline-offset: 4px; cursor: pointer; }
.oasis .chiprow { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; }
.oasis .chiprow button { border-radius: 999px; border: 1px solid var(--o-hair); background: #fff; color: var(--o-forest-2); font: 600 13px 'Manrope', sans-serif; padding: 7px 16px; cursor: pointer; transition: background .2s, color .2s, border-color .2s; }
.oasis .chiprow button:hover { border-color: var(--o-gold); }
.oasis .chiprow button[aria-pressed="true"], .oasis .chiprow .is-on { background: var(--o-forest); color: var(--o-gold-soft); border-color: var(--o-forest); }

/* Cards */
.oasis .cardgrid { display: grid; gap: 18px; padding: 8px 16px 48px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.oasis .cardgrid > * { background: #fff; border: 1px solid var(--o-hair); border-radius: 12px; overflow: hidden; transition: transform .2s, box-shadow .2s, border-color .2s; }
.oasis .cardgrid > *:hover { transform: translateY(-2px); border-color: var(--o-gold); box-shadow: 0 16px 30px -20px rgba(11,42,28,.55); }

.oasis .spinner { width: 34px; height: 34px; margin: 56px auto; border-radius: 50%; border: 3px solid var(--o-hair); border-top-color: var(--o-gold); animation: oasis-spin .8s linear infinite; }
@keyframes oasis-spin { to { transform: rotate(360deg); } }

.oasis button:focus-visible { outline: 2px solid var(--o-gold); outline-offset: 2px; }
@media (min-width: 900px) {
  .oasis .tabpane-head, .oasis .tabpane-controls, .oasis .cardgrid { padding-left: 0; padding-right: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .oasis *, .oasis *::before { animation: none !important; transition: none !important; }
}
`;

function OasisStyles() {
  return <style>{OASIS_CSS}</style>;
}

/* Theme tokens for HomePartsStyles (it reads them as CSS variables). */
const THEME = {
  '--hp-accent': '#C9A96A',
  '--hp-panel': '#FFFFFF',
  '--hp-hair': '#E6DFCB',
};

/* The banner already carries the logo and tagline, so it is shown whole
   and never overlaid with text. Greeting and actions sit beside/below it. */
function Banner({ children }) {
  return (
    <div className="oasis-banner">
      <img
        src={banner}
        alt="Oasis Group, symbol of trust"
        width="1672"
        height="941"
        fetchpriority="high"
      />
      {children}
    </div>
  );
}

export default function EmployeeHome() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const isWide = useIsWide();
  const [tab, setTab] = useState(0);
  const uid = userUid(user);

  // ── Quotations (live) ──
  const [quotations, setQuotations] = useState([]);
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [quotesError, setQuotesError] = useState(null);
  const [quoteSearch, setQuoteSearch] = useState('');

  useEffect(() => {
    if (!uid) return undefined;
    setQuotesLoading(true);
    return watchEmployeeQuotations(
      uid,
      (list) => { setQuotations(list); setQuotesLoading(false); setQuotesError(null); },
      (err) => {
        console.error('[quotations]', err);
        setQuotesError(
          err?.code === 'failed-precondition'
            ? 'This list needs a Firestore index that does not exist yet. The browser console has a link that creates it.'
            : err?.message || 'Could not load quotations.',
        );
        setQuotesLoading(false);
      },
    );
  }, [uid]);

  // ── Maps ──
  const [maps, setMaps] = useState([]);
  const [mapsLoading, setMapsLoading] = useState(true);
  const [mapSearch, setMapSearch] = useState('');
  const [mapFilter, setMapFilter] = useState('All');

  const loadMaps = async () => {
    setMapsLoading(true);
    try {
      setMaps(await fetchMaps());
    } catch (err) {
      console.error('Error loading maps:', err);
    } finally {
      setMapsLoading(false);
    }
  };
  useEffect(() => { loadMaps(); }, []);

  // ── Derived ──
  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter((x) => (
      x.customerName.toLowerCase().includes(q)
      || x.plotNumber.toLowerCase().includes(q)
      || x.projectName.toLowerCase().includes(q)
    ));
  }, [quotations, quoteSearch]);

  const filteredMaps = useMemo(() => {
    const q = mapSearch.trim().toLowerCase();
    if (!q) return maps;
    return maps.filter((m) => (m.name || '').toLowerCase().includes(q));
  }, [maps, mapSearch]);

  const totalValue = useMemo(
    () => quotations.reduce((acc, q) => acc + q.finalTotalAmount, 0),
    [quotations],
  );

  const openMap = (map) => navigate(`/maps/${map.id}`);
  const openQuotation = (q) => navigate(`/quotations/${q.id}`);

  const railTabs = useMemo(() => TABS.map((t) => (
    t.key === 'quotations' ? { ...t, count: quotations.length } : t
  )), [quotations.length]);

  const stats = (
    <StatBar quotationCount={quotations.length} totalValue={totalValue} mapCount={maps.length} />
  );

  // ── Tab bodies ──
  const mapsTab = (
    <div className="tabpane">
      <header className="tabpane-head">
        <h2>Layout maps</h2>
        <p>Browse published layouts and start a quotation from any plot.</p>
      </header>
      <div className="tabpane-controls">
        <SearchBar value={mapSearch} onChange={setMapSearch} placeholder="Search maps" />
        <div className="chiprow">
          {['All', 'Recent', 'Large', 'Small'].map((f) => (
            <FilterChip key={f} label={f} value={f} selected={mapFilter} onSelect={setMapFilter} />
          ))}
        </div>
        <div className="tabpane-meta">
          <span>{filteredMaps.length} map{filteredMaps.length === 1 ? '' : 's'}</span>
          <button type="button" className="linkbtn" onClick={loadMaps}>Refresh</button>
        </div>
      </div>

      {mapsLoading ? <Spinner /> : filteredMaps.length === 0 ? (
        <EmptyState
          searching={!!mapSearch}
          title={mapSearch ? 'No maps match that search' : 'No maps yet'}
          body={mapSearch ? 'Try a shorter or different term.' : 'Maps appear here once an admin publishes them.'}
        />
      ) : (
        <div className="cardgrid">
          {filteredMaps.map((m, i) => (
            <MapCard key={m.id} map={m} index={i} onOpen={() => openMap(m)} />
          ))}
        </div>
      )}
    </div>
  );

  const quotationsTab = (
    <div className="tabpane">
      <header className="tabpane-head">
        <h2>Quotations</h2>
        <p>Your quotations, newest first. Select one to see the full breakdown.</p>
      </header>
      <div className="tabpane-controls">
        <SearchBar
          value={quoteSearch}
          onChange={setQuoteSearch}
          placeholder="Search by customer, project or plot"
        />
        <div className="tabpane-meta">
          <span>{filteredQuotes.length} quotation{filteredQuotes.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      {quotesError ? (
        <EmptyState title="Quotations didn’t load" body={quotesError} />
      ) : quotesLoading ? <Spinner /> : filteredQuotes.length === 0 ? (
        <EmptyState
          searching={!!quoteSearch}
          title={quoteSearch ? 'No quotations match that search' : 'No quotations yet'}
          body={quoteSearch ? 'Try a shorter or different term.' : 'Build one from a plot in any layout map.'}
        />
      ) : (
        <div className="cardgrid">
          {filteredQuotes.map((q, i) => (
            <QuotationCard key={q.id} quotation={q} index={i} onOpen={() => openQuotation(q)} />
          ))}
        </div>
      )}
    </div>
  );

  const PANES = {
    maps: mapsTab,
    quotations: quotationsTab,
    visits: (
      <React.Suspense fallback={<Spinner />}>
        <SiteVisitTab user={user} />
      </React.Suspense>
    ),
  };
  const pane = PANES[TABS[tab]?.key] || mapsTab;

  // ── Shells ──
  if (isWide) {
    return (
      <>
        <HomePartsStyles />
        <OasisStyles />
        <div className="shell shell--wide oasis" style={THEME}>
          <NavRail
            tabs={railTabs}
            active={tab}
            onSelect={setTab}
            userName={user?.name || ''}
            userRole={user?.role}
            onSignOut={signOut}
          />
          <main className="shell-main">
            <Banner />
            <div className="shell-strip"><div className="oasis-stats">{stats}</div></div>
            <div className="shell-content">{pane}</div>
          </main>
        </div>
      </>
    );
  }

  return (
    <>
      <HomePartsStyles />
        <OasisStyles />
      <div className="shell oasis" style={THEME}>
        <motion.header
          className="phone-head"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          <Banner>
            <button type="button" className="iconbtn oasis-signout" onClick={signOut} aria-label="Sign out">
              <SignOutIcon />
            </button>
          </Banner>

          <div className="phone-head-top">
            <Avatar name={user?.name || ''} />
            <div className="phone-head-who">
              <span>Welcome back</span>
              <strong>{user?.name}</strong>
            </div>
          </div>

          {stats}

          <div className="segmented" role="tablist">
            {TABS.map((t, i) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === i}
                className={`segmented-tab${tab === i ? ' is-on' : ''}`}
                onClick={() => setTab(i)}
              >
                <span className="segmented-icon" aria-hidden="true">{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        </motion.header>

        <main className="shell-content">{pane}</main>
      </div>
    </>
  );
}

function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}