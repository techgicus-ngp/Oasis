import React, { useCallback, useEffect, useRef, useState } from 'react';
import { straightSides } from '../../lib/geometry';
import { STATUS } from '../../theme/status';
import { MONO, SANS } from '../../theme/tokens';

/* Plot detail panel.

   LAPTOP (> 1024px): a rail down the right, as before. Collapsed it is
   the header only.

   PHONE / TABLET (<= 1024px): a bottom sheet with two states.

     PEEK      plot number + status, a summary strip (area, price) with a
               clear "View details" button, and the two actions
               (Directions, Build quotation) always within thumb reach.
               It is short, so most of the screen stays map.

     EXPANDED  the full record in clean sections — Price, Plot size,
               Details, Location — scrolling under a fixed header and a
               fixed action bar.

   The panel measures itself and reports the band it covers through
   onReserve, so the map frames the plot in the space that is left.

   SHARED LINKS: onQuote and setStatus arrive as null on a WhatsApp link.
   No handler, no control — the customer gets the record and nothing that
   writes. */

const HAIR = 'rgba(20, 24, 32, 0.10)';
const HAIR_SOFT = 'rgba(20, 24, 32, 0.06)';
const TEXT_MAIN = '#141A23';
const TEXT_MUTED = '#5B6472';
const TEXT_FAINT = '#8A93A0';
const ACCENT = '#2C5A4F';
const ACCENT_DEEP = '#23483F';
const ACCENT_BG = 'rgba(44, 90, 79, 0.08)';
const SURFACE = '#F6F7F5';
const PAPER = '#FFFFFF';

const DOCK_BP = 1024;   // at or below this the panel is a bottom sheet

/* PRICE ON SHARED LINKS. false = the price shows everywhere, including
   the WhatsApp link a customer opens. true = shown only in your own app
   (where onQuote exists) and hidden on shared links. */
const HIDE_PRICE_ON_SHARE = false;

/* "403004" / "4,03,004" / "₹ 403004" → "₹ 4,03,004"; null when unusable. */
const formatPrice = (raw) => {
  if (raw === null || raw === undefined) return null;
  const n = Number(String(raw).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return `₹ ${n.toLocaleString('en-IN')}`;
};

/* First usable price under any spelling, wherever the plot data lives. */
const findPrice = (p) => {
  const sources = [p && p.doc, p, p && p.properties, p && p.props, p && p.data];
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const key of Object.keys(src)) {
      if (/price|amount|cost/i.test(key) && formatPrice(src[key])) {
        return src[key];
      }
    }
  }
  return null;
};

/* AREA exactly as the admin saved it on the plot doc. No conversion. */
const SQFT_KEY = /(sq_?ft|ft2|ft²|sqfeet|square_?feet|areaft)/i;
const SQM_KEY = /(sq_?m(?!i)|m2|m²|sqmeter|areasqm|aream2)/i;

const readStored = (doc, re) => {
  if (!doc || typeof doc !== 'object') return null;
  for (const key of Object.keys(doc)) {
    if (!re.test(key)) continue;
    const n = Number(String(doc[key] ?? '').replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
};

const fmtArea = (v) => v.toLocaleString('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/* Small stroke icons, one place. */
const ICONS = {
  pin: <><path d="M20 10c0 5.5-8 12-8 12s-8-6.5-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="2.6" /></>,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  chevron: <path d="M6 9l6 6 6-6" />,
  ruler: <><path d="M3 17 17 3l4 4L7 21z" /><path d="M7 13l2 2M10 10l2 2M13 7l2 2" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />,
  note: <><path d="M4 4h16v12H8l-4 4z" /><path d="M8 9h8M8 12h5" /></>,
  arrow: <path d="M7 17 17 7M9 7h8v8" />,
};

function Icon({ name, size = 15, className }) {
  return (
    <svg
      className={className}
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

export default function DetailPanel({
  plot, status, setStatus, onClose, onQuote, latLng, onReserve,
}) {
  const [collapsed, setCollapsed] = useState(true);
  const [dock, setDock] = useState(
    () => typeof window !== 'undefined'
      && window.matchMedia(`(max-width: ${DOCK_BP}px)`).matches,
  );
  const boxRef = useRef(null);
  const bodyRef = useRef(null);
  const reserveRef = useRef(onReserve);

  useEffect(() => { reserveRef.current = onReserve; }, [onReserve]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia(`(max-width: ${DOCK_BP}px)`);
    const onChange = (e) => setDock(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  /* A new plot opens in the short state, scrolled to the top. */
  useEffect(() => {
    setCollapsed(true);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [plot?.name]);

  /* Tell the map which band the panel covers. */
  useEffect(() => {
    const send = reserveRef.current;
    if (!send) return undefined;
    const el = boxRef.current;
    if (!plot || !el) { send({ right: 0, bottom: 0 }); return undefined; }

    const measure = () => {
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (dock) {
        send({ right: 0, bottom: Math.round(Math.max(vh - r.top, 0)) });
        return;
      }
      send({
        right: r.height > vh * 0.55 ? Math.round(Math.max(vw - r.left, 0)) : 0,
        bottom: 0,
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [plot, dock, collapsed]);

  useEffect(() => () => {
    if (reserveRef.current) reserveRef.current({ right: 0, bottom: 0 });
  }, []);

  const toggle = useCallback(() => setCollapsed((v) => !v), []);

  if (!plot) return null;

  const sides = straightSides(plot.sides);
  const st = status[plot.name] || 'available';
  const stMeta = STATUS[st];
  const doc = plot.doc || {};

  const sqm = readStored(doc, SQM_KEY)
    ?? (Number(plot.area) > 0 ? Number(plot.area) : null);
  const sqft = readStored(doc, SQFT_KEY);

  const priceText = (HIDE_PRICE_ON_SHARE && !onQuote)
    ? null
    : formatPrice(findPrice(plot));

  const figures = [
    sqft != null && { label: 'Area', value: fmtArea(sqft), unit: 'sq ft' },
    sqm != null && { label: 'Area', value: fmtArea(sqm), unit: 'sq m' },
    sides.length > 0 && {
      label: 'Frontage', value: sides[sides.length - 1].toFixed(2), unit: 'm',
    },
    { label: 'Perimeter', value: plot.sides.reduce((s, v) => s + v, 0).toFixed(2), unit: 'm' },
  ].filter(Boolean);

  const details = [
    ['Dimensions', doc.dimensions, 'ruler'],
    ['Facing', doc.facing, 'compass'],
    ['Owner', doc.ownerName, 'user'],
    ['Phone', doc.contactPhone, 'phone', 'tel'],
    ['Notes', doc.notes, 'note'],
  ].filter(([, v]) => v && String(v).trim());

  const pinLabel = doc.layoutName
    ? `Plot ${plot.name} · ${doc.layoutName}`
    : `Plot ${plot.name}`;

  const coordText = latLng
    ? `${latLng.lat.toFixed(6)}, ${latLng.lng.toFixed(6)}`
    : null;

  const mapUrl = latLng
    ? `https://www.google.com/maps/search/?api=1&query=${latLng.lat.toFixed(6)},${latLng.lng.toFixed(6)}`
    : null;

  const showFoot = !!(onQuote || mapUrl);

  /* Peek summary: the two figures a buyer asks first. */
  const summaryArea = sqft != null
    ? { v: fmtArea(sqft), u: 'sq ft' }
    : (sqm != null ? { v: fmtArea(sqm), u: 'sq m' } : null);

  return (
    <>
      <style>{`
        @keyframes ppRail {
          from { transform: translateX(16px); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
        @keyframes ppSheet {
          from { transform: translateY(24px); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }

        .pp {
          position: absolute;
          top: 14px; right: 14px;
          width: 330px;
          max-height: calc(100% - 28px);
          display: flex; flex-direction: column;
          background: ${PAPER};
          border: 1px solid ${HAIR};
          border-radius: 16px;
          box-shadow: 0 1px 2px rgba(20,24,32,0.08), 0 18px 44px -14px rgba(20,24,32,0.32);
          z-index: 12; box-sizing: border-box; overflow: hidden;
          font-family: ${SANS}; color: ${TEXT_MAIN};
          animation: ppRail 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .pp *, .pp *::before, .pp *::after { box-sizing: border-box; }

        /* grab handle — only on the sheet */
        .pp-grab {
          display: none; width: 100%; padding: 8px 0 2px; border: none;
          background: none; cursor: pointer; touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }
        .pp-grab span {
          display: block; width: 38px; height: 4px; margin: 0 auto;
          border-radius: 999px; background: rgba(20,24,32,0.18);
        }

        /* header */
        .pp-head {
          flex: 0 0 auto; display: flex; align-items: flex-start; gap: 10px;
          padding: 16px 12px 14px 18px;
        }
        .pp-title { min-width: 0; flex: 1 1 auto; }
        .pp-kicker {
          font-size: 11px; font-weight: 600; letter-spacing: 0.12em;
          text-transform: uppercase; color: ${TEXT_FAINT};
        }
        .pp-name-row { display: flex; align-items: center; gap: 10px; margin-top: 3px; flex-wrap: wrap; }
        .pp-name {
          font-family: ${MONO}; font-size: 28px; font-weight: 700;
          line-height: 1.05; letter-spacing: -0.02em;
          font-variant-numeric: tabular-nums;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
        }
        .pp-pill {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 4px 10px 4px 8px; border-radius: 999px;
          font-size: 12px; font-weight: 600; white-space: nowrap;
          color: ${TEXT_MAIN};
          background: color-mix(in srgb, var(--st) 14%, white);
          border: 1px solid color-mix(in srgb, var(--st) 40%, white);
        }
        .pp-pill i { width: 7px; height: 7px; border-radius: 50%; background: var(--st); }

        .pp-tools { flex: 0 0 auto; display: flex; gap: 2px; }
        .pp-icon-btn {
          width: 34px; height: 34px; border-radius: 10px; border: none;
          background: none; color: ${TEXT_FAINT}; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          touch-action: manipulation; -webkit-tap-highlight-color: transparent;
          transition: background 0.14s ease, color 0.14s ease;
        }
        .pp-icon-btn:hover { background: rgba(20,24,32,0.05); color: ${TEXT_MAIN}; }
        .pp-icon-btn:focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 1px; }
        .pp-icon-btn svg { transition: transform 0.22s ease; }
        .pp[data-collapsed="0"] .pp-expand svg { transform: rotate(180deg); }

        /* peek summary — sheet only, collapsed only */
        .pp-summary {
          display: none; margin: 0 14px 12px; padding: 4px;
          border-radius: 12px; background: ${SURFACE}; border: 1px solid ${HAIR_SOFT};
          align-items: stretch;
        }
        .pp-sum {
          flex: 1 1 0; min-width: 0; padding: 8px 10px;
        }
        .pp-sum + .pp-sum { border-left: 1px solid ${HAIR}; }
        .pp-sum-k { font-size: 11px; font-weight: 500; color: ${TEXT_FAINT}; }
        .pp-sum-v {
          margin-top: 2px; font-family: ${MONO}; font-size: 15px; font-weight: 700;
          font-variant-numeric: tabular-nums;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .pp-sum-v em { font-style: normal; font-family: ${SANS}; font-size: 11px; font-weight: 500; color: ${TEXT_FAINT}; margin-left: 3px; }
        .pp-sum-v.is-price { color: ${ACCENT}; }
        .pp-more {
          flex: 0 0 auto; display: flex; align-items: center; gap: 4px;
          padding: 0 12px; margin-left: 4px; border: none; border-radius: 9px;
          background: ${PAPER}; color: ${ACCENT};
          font-family: ${SANS}; font-size: 12.5px; font-weight: 600; cursor: pointer;
          box-shadow: 0 0 0 1px ${HAIR};
          touch-action: manipulation; -webkit-tap-highlight-color: transparent;
        }
        .pp-more:active { background: ${ACCENT_BG}; }

        /* body */
        .pp-body {
          flex: 1 1 auto; min-height: 0;
          overflow-y: auto; -webkit-overflow-scrolling: touch;
          overscroll-behavior: contain;
          padding: 0 16px 16px 18px;
          border-top: 1px solid ${HAIR_SOFT};
        }
        .pp-sec { padding-top: 16px; }
        .pp-sec-t {
          font-size: 11px; font-weight: 700; letter-spacing: 0.12em;
          text-transform: uppercase; color: ${TEXT_FAINT}; margin-bottom: 8px;
        }

        .pp-price {
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          padding: 14px 16px; border-radius: 12px;
          background: linear-gradient(135deg, ${ACCENT} 0%, ${ACCENT_DEEP} 100%);
          color: #FFFFFF;
        }
        .pp-price-k { font-size: 12px; font-weight: 500; opacity: 0.82; }
        .pp-price-v {
          font-family: ${MONO}; font-size: 22px; font-weight: 700;
          font-variant-numeric: tabular-nums; white-space: nowrap;
          overflow: hidden; text-overflow: ellipsis; min-width: 0;
        }

        .pp-figs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .pp-fig {
          padding: 11px 12px; border-radius: 11px; min-width: 0;
          background: ${SURFACE}; border: 1px solid ${HAIR_SOFT};
        }
        .pp-fig-k { font-size: 11px; font-weight: 500; color: ${TEXT_FAINT}; }
        .pp-fig-v {
          margin-top: 3px; font-family: ${MONO}; font-size: 16px; font-weight: 700;
          font-variant-numeric: tabular-nums;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .pp-fig-u { font-family: ${SANS}; font-size: 11px; font-weight: 500; color: ${TEXT_FAINT}; margin-left: 4px; }

        .pp-list {
          border-radius: 12px; border: 1px solid ${HAIR_SOFT};
          background: ${PAPER}; overflow: hidden;
        }
        .pp-row {
          display: flex; align-items: flex-start; gap: 12px; padding: 11px 12px;
        }
        .pp-row + .pp-row { border-top: 1px solid ${HAIR_SOFT}; }
        .pp-row-i {
          flex: 0 0 auto; width: 30px; height: 30px; border-radius: 9px;
          display: flex; align-items: center; justify-content: center;
          background: ${ACCENT_BG}; color: ${ACCENT};
        }
        .pp-row-t { min-width: 0; flex: 1 1 auto; }
        .pp-row-k { font-size: 11px; font-weight: 500; color: ${TEXT_FAINT}; }
        .pp-row-v {
          margin-top: 1px; font-size: 14px; font-weight: 600; color: ${TEXT_MAIN};
          word-break: break-word; line-height: 1.45;
        }
        .pp-row-v a { color: ${ACCENT}; text-decoration: none; }

        .pp-loc {
          display: flex; align-items: center; gap: 12px; padding: 12px;
          border-radius: 12px; border: 1px solid ${HAIR_SOFT}; background: ${SURFACE};
          text-decoration: none; color: inherit;
          touch-action: manipulation; -webkit-tap-highlight-color: transparent;
          transition: border-color 0.14s ease, background 0.14s ease;
        }
        .pp-loc:hover { border-color: rgba(44,90,79,0.35); background: ${ACCENT_BG}; }
        .pp-loc-t { min-width: 0; flex: 1 1 auto; }
        .pp-loc-n {
          display: block; font-size: 13.5px; font-weight: 600;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .pp-loc-v {
          display: block; margin-top: 2px; font-family: ${MONO}; font-size: 11.5px;
          color: ${TEXT_FAINT}; font-variant-numeric: tabular-nums;
        }
        .pp-loc-go { flex: 0 0 auto; color: ${TEXT_FAINT}; }

        /* action bar */
        .pp-foot {
          flex: 0 0 auto; display: flex; gap: 8px;
          padding: 12px 16px calc(14px + env(safe-area-inset-bottom, 0px)) 18px;
          border-top: 1px solid ${HAIR_SOFT}; background: ${PAPER};
        }
        .pp-btn {
          flex: 1 1 0; min-height: 46px; padding: 0 14px;
          display: flex; align-items: center; justify-content: center; gap: 8px;
          border-radius: 12px; font-family: ${SANS}; font-size: 14px; font-weight: 600;
          cursor: pointer; text-decoration: none; white-space: nowrap;
          touch-action: manipulation; -webkit-tap-highlight-color: transparent;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .pp-btn:active { transform: translateY(1px); }
        .pp-btn:focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 2px; }
        .pp-btn--ghost { background: ${PAPER}; color: ${ACCENT}; border: 1px solid rgba(44,90,79,0.35); }
        .pp-btn--ghost:hover { background: ${ACCENT_BG}; }
        .pp-btn--primary {
          background: ${ACCENT}; color: #FFFFFF; border: none; flex-grow: 1.4;
          box-shadow: 0 2px 6px -2px rgba(44,90,79,0.55);
        }
        .pp-btn--primary:hover { background: ${ACCENT_DEEP}; }

        /* ---- laptop: rail; collapsed = header only ---- */
        @media (min-width: ${DOCK_BP + 1}px) {
          .pp[data-collapsed="1"] { max-height: none; }
          .pp[data-collapsed="1"] .pp-body,
          .pp[data-collapsed="1"] .pp-foot { display: none; }
        }
        @media (min-width: ${DOCK_BP + 1}px) and (max-width: 1240px) {
          .pp { width: 306px; }
          .pp-name { font-size: 25px; }
        }

        /* ---- phone & tablet: bottom sheet ---- */
        @media (max-width: ${DOCK_BP}px) {
          .pp {
            top: auto; left: 8px; right: 8px;
            bottom: calc(8px + env(safe-area-inset-bottom, 0px));
            width: auto; max-width: 560px; margin: 0 auto;
            max-height: min(80vh, 640px);
            border-radius: 20px;
            box-shadow: 0 -2px 6px rgba(10,14,20,0.06), 0 18px 40px -12px rgba(10,14,20,0.45);
            animation: ppSheet 0.28s cubic-bezier(0.16, 1, 0.3, 1);
          }
          .pp-grab { display: block; }
          .pp-head { padding: 6px 10px 12px 18px; }
          .pp-name { font-size: 26px; }
          .pp-expand { display: none; }

          .pp[data-collapsed="1"] .pp-summary { display: flex; }
          .pp[data-collapsed="1"] .pp-body { display: none; }
          .pp[data-collapsed="1"] .pp-foot { border-top: none; padding-top: 2px; }
        }

        @media (max-width: 380px) {
          .pp-name { font-size: 23px; }
          .pp-btn { font-size: 13px; padding: 0 10px; }
          .pp-sum-v { font-size: 14px; }
          .pp-price-v { font-size: 19px; }
        }

        /* landscape phone: height is scarce */
        @media (max-height: 460px) and (max-width: ${DOCK_BP}px) {
          .pp { max-height: 88vh; max-width: 440px; left: auto; right: 8px; }
        }

        @media (prefers-reduced-motion: reduce) {
          .pp { animation: none; }
          .pp-btn, .pp-icon-btn, .pp-loc, .pp-icon-btn svg { transition: none; }
        }
      `}</style>

      <div
        className="pp"
        key={plot.name}
        ref={boxRef}
        style={{ '--st': stMeta.dot }}
        data-collapsed={collapsed ? '1' : '0'}
        role="dialog"
        aria-label={`Plot ${plot.name}`}
      >
        {/* sheet handle: tap to open or close the full record */}
        <button
          type="button"
          className="pp-grab"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show plot details' : 'Hide plot details'}
        >
          <span />
        </button>

        <div className="pp-head">
          <div className="pp-title">
            <div className="pp-kicker">{doc.layoutName || 'Plot'}</div>
            <div className="pp-name-row">
              <span className="pp-name">{doc.layoutName ? `Plot ${plot.name}` : plot.name}</span>
              <span className="pp-pill">
                <i />
                {stMeta.label}
              </span>
            </div>
          </div>

          <div className="pp-tools">
            <button
              type="button"
              className="pp-icon-btn pp-expand"
              onClick={toggle}
              aria-expanded={!collapsed}
              title={collapsed ? 'Show details' : 'Collapse'}
              aria-label={collapsed ? 'Show details' : 'Collapse'}
            >
              <Icon name="chevron" size={16} />
            </button>
            <button
              type="button"
              className="pp-icon-btn"
              onClick={onClose}
              aria-label="Close plot details"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>

        {/* PEEK summary (phone/tablet, collapsed) */}
        <div className="pp-summary">
          {summaryArea && (
            <div className="pp-sum">
              <div className="pp-sum-k">Area</div>
              <div className="pp-sum-v">
                {summaryArea.v}
                <em>{summaryArea.u}</em>
              </div>
            </div>
          )}
          {priceText && (
            <div className="pp-sum">
              <div className="pp-sum-k">Price</div>
              <div className="pp-sum-v is-price">{priceText}</div>
            </div>
          )}
          {!summaryArea && !priceText && doc.facing && (
            <div className="pp-sum">
              <div className="pp-sum-k">Facing</div>
              <div className="pp-sum-v">{doc.facing}</div>
            </div>
          )}
          <button type="button" className="pp-more" onClick={toggle}>
            View details
            <Icon name="chevron" size={14} />
          </button>
        </div>

        {/* FULL record */}
        <div className="pp-body" ref={bodyRef}>
          {priceText && (
            <div className="pp-sec">
              <div className="pp-price">
                <span className="pp-price-k">Plot price</span>
                <span className="pp-price-v">{priceText}</span>
              </div>
            </div>
          )}

          <div className="pp-sec">
            <div className="pp-sec-t">Plot size</div>
            <div className="pp-figs">
              {figures.map((f, i) => (
                <div className="pp-fig" key={i}>
                  <div className="pp-fig-k">{f.label}</div>
                  <div className="pp-fig-v">
                    {f.value}
                    <span className="pp-fig-u">{f.unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {details.length > 0 && (
            <div className="pp-sec">
              <div className="pp-sec-t">Details</div>
              <div className="pp-list">
                {details.map(([label, value, icon, kind]) => (
                  <div className="pp-row" key={label}>
                    <span className="pp-row-i"><Icon name={icon} size={15} /></span>
                    <span className="pp-row-t">
                      <span className="pp-row-k">{label}</span>
                      <div className="pp-row-v">
                        {kind === 'tel'
                          ? <a href={`tel:${String(value).replace(/\s+/g, '')}`}>{value}</a>
                          : value}
                      </div>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {latLng && (
            <div className="pp-sec">
              <div className="pp-sec-t">Location</div>
              <a
                className="pp-loc"
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open location of ${pinLabel} in Google Maps`}
              >
                <span className="pp-row-i"><Icon name="pin" size={15} /></span>
                <span className="pp-loc-t">
                  <span className="pp-loc-n">{pinLabel}</span>
                  <span className="pp-loc-v">{coordText}</span>
                </span>
                <Icon name="arrow" size={15} className="pp-loc-go" />
              </a>
            </div>
          )}
        </div>

        {/* ACTIONS — always within thumb reach on the sheet */}
        {showFoot && (
          <div className="pp-foot">
            {mapUrl && (
              <a
                className="pp-btn pp-btn--ghost"
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="pin" size={16} />
                Location
              </a>
            )}
            {onQuote && (
              <button type="button" className="pp-btn pp-btn--primary" onClick={onQuote}>
                <Icon name="doc" size={16} />
                Build quotation
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}