import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import PlanContent from "./PlanContent";
import DimensionOverlay from "./DimensionOverlay";
import FilterPanel from "./FilterPanel";
import StatusLegend from "./Statuslegend";
import MapToggles from "./Maptoggles";
import CategoryLegend from "./Categorylegend";
import { readCategory, normalizeCategory } from "../../config/plotCategories";
import { useGoogleMaps } from "../../hooks/useGoogleMaps";
import { usePlanCamera } from "../../hooks/usePlanCamera";
import { usePlanOverlay } from "../../hooks/usePlanOverlay";
import { useMapZoom, MAP_MAX_Z, ZOOM_STEP } from "../../hooks/useMapZoom";

import { GOOGLE_MAP_STYLE_ID, PAD, MAX_SHEET } from "../../config/site";
import { clamp } from "../../lib/units";
import { quadMatrix } from "../../lib/matrix";
import { pathWithHoles } from "../../lib/geometry";

import { EMPTY_FILTERS } from "../../lib/filters";
import {
  ACCENT,
  CANVAS,
  HAIR,
  LIFT_H,
  MAX_TILT,
  MONO,
  SEL_STROKE,
  SELECTED_FILL,
  WALL_EDGE,
  WALL_FILL,
} from "../../theme/tokens";

import "../../styles/home.css";
import DocumentsButton from "./DocumentsButton";
/* Files in src/assets: names without spaces so links work everywhere,
   including WhatsApp and the Android app. */
import certificatePdf from "../../assets/certificate.pdf";
import pamphletPdf from "../../assets/pamphlet.pdf";
import MapPdf from "../../assets/LONARA.pdf";

const PROJECT_DOCS = [
  {
    title: "Certificate",
    subtitle: "Approval certificate",
    fileName: "Certificate.pdf",
    url: certificatePdf,
  },
  {
    title: "Broucher",
    subtitle: "Project brochure",
    fileName: "Pamphlet.pdf",
    url: pamphletPdf,
  },
  {
    title: "architectural map",
    subtitle: "Project architectural map",
    fileName: "LONARA.pdf",
    url: MapPdf,
  },
];

export const DOWN_MS = 190; // the old plot sinking
export const UP_MS = 430; // the new one rising
export const FLY_MS = 900; // the camera closing in on a pick
export const REAIM_MS = 320; // the same pick re-aimed once a panel opens
export const REFIT_MS = 260; // the frame settling after a tilt
export const easeOut = (t) => 1 - (1 - t) ** 3;

/* Slow at both ends. Used by the opening move. */
export const easeInOut = (t) =>
  t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

/* ── THE COLOUR BEHIND THE MAP ───────────────────────────────────────
   Viewport, lens wrapper, host and the map's backgroundColor must all
   agree or a seam appears at the edge of the frame. */
const MAP_BG = "#2d2d2ddb";

const SVG_NS = "http://www.w3.org/2000/svg";

/* ── ONE PLACE FRAMES THE MAP ────────────────────────────────────────
   fitPlan for the whole layout, flyTo for a pick. ALL zooming while a
   plot is raised (pinch, wheel, trackpad, buttons, double-tap, lens)
   lives in useMapZoom. Nothing else may call fitBounds or setZoom. */

/* ── TWO CAMERAS, ONE AT A TIME ──────────────────────────────────────
   A PICKED PLOT: the map CONTAINER is CSS-transformed by camRef.
   THE UNPICKED MAP: Google's own camera turns (real heading and tilt).
   Needs a Vector Map ID with Tilt and Rotation ticked. */

const RAD = Math.PI / 180;
const NATIVE_MAX_TILT_DEG = Math.min(MAX_TILT / RAD, 67.5); // vector cap
const NATIVE_SPIN_DEG_PER_S = 10; // a lap in 36s
const NATIVE_IDLE_MS = 2500;
const NATIVE_SPIN_PER_PX = 0.4; // degrees of heading per px of drag
const NATIVE_TILT_PER_PX = 0.3;

/* ── THE OPENING ─────────────────────────────────────────────────────
   Opens flat and north-up. INTRO_LEAN / INTRO_LAPS switch the opening
   move on. Abandoned the moment anyone touches the map. */
const INTRO_LEAN = false;
const INTRO_LAPS = 0;

/* Prints the renderer and whether a test turn took. Off for customers. */
const CAMERA_DEBUG = false;
const INTRO_WAIT_MS = 700;
const INTRO_TILT_DEG = 45;
const INTRO_PULL = 0.35;
const INTRO_MS = 1600;
const SPIN_TAU_MS = 900;
const SPIN_TAPER_DEG = 60;

/* The close-up. See the notes in earlier versions: GUTTER is tied to
   DimensionOverlay's SCALE, CLOSE_BOOST is the "closer" knob. */
const GUTTER = 1.6;
const LIFT_RESERVE = 0.4;
const CLOSE_BOOST = 1.4; // desktop
const CLOSE_BOOST_TABLET = 1.65;
const CLOSE_BOOST_PHONE = 1.9;
const SLACK = 1.02;
const LIFT_BIAS = 0.5;
const FLY_MIN_Z = 17;
const FLY_MAX_Z = 24; // must not exceed MAP_MAX_Z

/* The vertical budget is squashed by cos(tilt). Floored. */
const MIN_CT = 0.35;

/* ── THE DIMENSION FIGURES (screen-space alternative) ── OFF ─────── */
const SCREEN_DIMS = false;
const DIM_FONT = 12;
const DIM_OFFSET = 24;
const DIM_MIN_EDGE = 34;
const DIM_PAD = 120;

const TURNED_EPS = 0.001;
const NATIVE_EPS_DEG = 0.5;

/* Clear ground kept around the whole layout when framing it. */
const FIT_PAD = { top: 92, right: 4, bottom: 24, left: 4 };
const FIT_PAD_TABLET = { top: 78, right: 3, bottom: 44, left: 3 };
const FIT_PAD_NARROW = { top: 62, right: 2, bottom: 58, left: 2 };
const NARROW_PX = 600;
const TABLET_PX = 1024;

const RESIZE_SETTLE_MS = 120;

const reducedMotion = () => {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (err) {
    return false;
  }
};

/* env() fallback has to be inside the calc for older WebKit. */
const safeArea = (side, base) =>
  `calc(${base}px + env(safe-area-inset-${side}, 0px))`;

/* ── IS THIS A SHARED LINK? (kept for reference) ───────────────────── */
const SHARE_PATH = /(^|[/#?&])share([/#?&=]|$)/;

// eslint-disable-next-line no-unused-vars
const isShareUrl = () => {
  if (typeof window === "undefined") return false;
  try {
    const l = window.location;
    return SHARE_PATH.test(`${l.pathname}${l.search}${l.hash}`);
  } catch (err) {
    return false;
  }
};

/* A pick opens FLAT — straight down on the plot, north up. */
const TOP_VIEW_ON_PICK = true;

const wrapDeg = (d) => ((d % 360) + 360) % 360;

/* radians, folded to the short way round */
const wrapRad = (r) => {
  const two = Math.PI * 2;
  return ((((r + Math.PI) % two) + two) % two) - Math.PI;
};

/* Drags that start on these are left alone by the native turn. */
const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="button"], [role="switch"], [data-map-ui]';

/* The plan is the most expensive subtree on the page; held still while
   the view turns or zooms. Props must stay referentially stable. */
const PlanContentMemo = React.memo(PlanContent);

/* ── THE COMPASS ─────────────────────────────────────────────────────
   Writes the needle's rotation straight to the DOM on a rAF. */
function Compass({ mapRef, camRef, selectedRef, onReset }) {
  const gRef = useRef(null);
  const lastRef = useRef(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const g = gRef.current;
      if (g) {
        const deg = selectedRef.current
          ? camRef.current.spin / RAD
          : -(mapRef.current?.getHeading?.() || 0);
        const r = Math.round(deg * 10) / 10;
        if (r !== lastRef.current) {
          lastRef.current = r;
          g.style.transform = `rotate(${r}deg)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mapRef, camRef, selectedRef]);

  return (
    <button
      type="button"
      title="Face north"
      aria-label="Face north"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onReset}
      style={{
        position: "absolute",
        zIndex: 6,
        right: safeArea("right", 12),
        top: FIT_PAD.top + 4,
        width: 44,
        height: 44,
        display: "grid",
        placeItems: "center",
        padding: 0,
        background: CANVAS,
        border: `1px solid ${HAIR}`,
        borderRadius: 22,
        cursor: "pointer",
        touchAction: "manipulation",
        WebkitTapHighlightColor: "transparent",
        WebkitAppearance: "none",
        appearance: "none",
      }}
    >
      <svg width="26" height="26" viewBox="-13 -13 26 26" style={{ display: "block" }}>
        <g ref={gRef} style={{ transformOrigin: "50% 50%", willChange: "transform" }}>
          <path d="M0 -9 L4.5 1.5 L0 -0.8 Z" fill={ACCENT} />
          <path d="M0 -9 L-4.5 1.5 L0 -0.8 Z" fill={ACCENT} fillOpacity="0.55" />
          <path d="M0 9 L4.5 -1.5 L0 0.8 Z" fill={HAIR} />
          <path d="M0 9 L-4.5 -1.5 L0 0.8 Z" fill={HAIR} fillOpacity="0.55" />
        </g>
        <text
          x="0"
          y="-9.5"
          textAnchor="middle"
          fill="#E7E1D5"
          fontFamily={MONO}
          fontSize="7"
          fontWeight="700"
        >
          N
        </text>
      </svg>
    </button>
  );
}

/**
 * Map + plan. The map owns pan and zoom; the plan is one div riding an
 * OverlayView, warped onto the ground each frame.
 *
 * ZOOM: every zoom while a plot is raised goes through useMapZoom —
 * pinch anywhere, wheel, trackpad (incl. Safari), +/− buttons and
 * double-tap — with a CSS "lens" past Google's imagery limit. None of
 * it calls setState per frame; the plan re-renders once, when the zoom
 * settles, at the new sharpness.
 */
export default function PlanMap({
  layout,
  selected,
  onSelect,
  matches,
  status,
  mapRef,
  fitRef,
  onReady,
  showNumbers,
  setShowNumbers,
  showStatus,
  setShowStatus,
  reserve,
  share = false, // eslint-disable-line no-unused-vars
  categories,
  showCategory,
  setShowCategory,
}) {
  const viewRef = useRef(null);
  const hostRef = useRef(null);
  const selRef = useRef(null);
  const shownRef = useRef(null);
  const riseRef = useRef(0);
  const drawRef = useRef(() => {});
  const dragRef = useRef(null);
  const winRef = useRef(null);

  /* camera animations — shared with useMapZoom so one cancels the other */
  const flyRef = useRef(0);
  const flyingRef = useRef(false);

  /* pointers down on the orbit surface; 2+ means the hook is pinching */
  const orbitPtrs = useRef(new Map());
  const orbitPinchRef = useRef(false);

  const wallSvgRef = useRef(null);
  const dimSvgRef = useRef(null);

  /* True while the camera is being moved by hand (turn, drag, lap,
     zoom). Freezes the drawing window and hover. */
  const turningRef = useRef(false);
  const settleWinRef = useRef(0);

  const flownRef = useRef(null);
  const framedTiltRef = useRef(0);
  const levelRef = useRef(0);
  const topLockRef = useRef(false);

  const nativeDragRef = useRef(null);
  const nativeRafRef = useRef(0);
  const nativeTouchRef = useRef(0);
  const natPtrs = useRef(new Map());
  const natGesture = useRef(null);
  const northRafRef = useRef(0);

  const spinVelRef = useRef(0);
  const spunRef = useRef(0);
  const lapBudgetRef = useRef(Infinity);

  const introDoneRef = useRef(false);
  const introTiltRef = useRef(0);

  const [pad, setPad] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState(null);
  const setHoverSafe = useCallback((v) => {
    if (turningRef.current) return;
    setHover((h) => (h === v ? h : v));
  }, []);
  const [map, setMap] = useState(null);
  const [shown, setShown] = useState(null);
  const [win, setWin] = useState(() => ({ ...layout.bounds, s: 1 }));

  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filterHits, setFilterHits] = useState(null);

  const [turned, setTurned] = useState(false);
  // eslint-disable-next-line no-unused-vars
  const [nativeTurned, setNativeTurned] = useState(false);
  const [nativeSpin, setNativeSpin] = useState(false);

  /* ── STATUS VIEW: on every route; only a deliberate false hides it. */
  const canStatus = true;

  const [ownNumbers, setOwnNumbers] = useState(showNumbers !== false);
  const [ownStatus, setOwnStatus] = useState(false);

  const numbersOn = setShowNumbers ? showNumbers : ownNumbers;
  const statusOn = canStatus && (setShowStatus ? showStatus !== false : ownStatus);
  const toggleNumbers = setShowNumbers || setOwnNumbers;
  const toggleStatus = setShowStatus || setOwnStatus;

  /* ── CATEGORY: off until switched on. */
  const [ownCategory, setOwnCategory] = useState(false);
  const categoryOn = setShowCategory ? showCategory === true : ownCategory;
  const toggleCategory = setShowCategory || setOwnCategory;

  const { maps, error } = useGoogleMaps();
  const { overlayRef, divs } = usePlanOverlay(maps, map, drawRef);
  const { camRef, touched, spin, setSpin, bump } = usePlanCamera({
    selectedRef: selRef,
    hostRef,
    overlayRef,
  });

  const { toLL, toDraw, bounds } = layout;

  const plots = useMemo(() => [...layout.byName.values()], [layout]);

  /* Category per plot: default residential → plot's own → parent's. */
  const categoryMap = useMemo(() => {
    const z = {};
    plots.forEach((p) => {
      z[p.name] = "residential";
      const own = normalizeCategory(readCategory(p));
      if (own) z[p.name] = own;
    });
    if (categories) {
      Object.entries(categories).forEach(([name, c]) => {
        const k = normalizeCategory(c);
        if (k) z[name] = k;
      });
    }
    return z;
  }, [categories, plots]);

  /* Screen edges that are spoken for, memoised by value. */
  const { left: rl = 0, right: rr = 0, top: rt = 0, bottom: rb = 0 } = reserve || {};
  const inset = useMemo(
    () => ({ left: rl, right: rr, top: rt, bottom: rb }),
    [rl, rr, rt, rb],
  );

  /* Search and filter both narrow, so they intersect. */
  const shownMatches = useMemo(() => {
    if (matches && filterHits) {
      return new Set([...matches].filter((n) => filterHits.has(n)));
    }
    return matches || filterHits;
  }, [matches, filterHits]);

  const onApplyFilters = useCallback(
    (hits, next) => {
      setFilterHits(hits);
      setDraft(next);
      setShowFilters(false);
      if (hits && selRef.current && !hits.has(selRef.current)) onSelect(null);
    },
    [onSelect],
  );

  const syncTurned = useCallback(() => {
    const c = camRef.current;
    const off = Math.abs(c.spin) > TURNED_EPS || c.tilt > TURNED_EPS;
    setTurned((v) => (v === off ? v : off));
  }, [camRef]);

  const syncNative = useCallback(() => {
    const m = mapRef.current;
    if (!m) return;
    const h = wrapDeg(m.getHeading() || 0);
    const off =
      Math.min(h, 360 - h) > NATIVE_EPS_DEG || (m.getTilt() || 0) > NATIVE_EPS_DEG;
    setNativeTurned((v) => (v === off ? v : off));
  }, [mapRef]);

  /* The raised block's walls: one SVG, paths mutated in place. */
  const paintWalls = useCallback((box, faces) => {
    const svg = wallSvgRef.current;
    if (!svg) return;
    if (!box || !faces || !faces.length) {
      if (svg.style.display !== "none") svg.style.display = "none";
      return;
    }
    svg.style.display = "block";
    svg.style.left = `${box.x}px`;
    svg.style.top = `${box.y}px`;
    svg.setAttribute("width", box.w);
    svg.setAttribute("height", box.h);
    svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);

    while (svg.childNodes.length > faces.length) svg.removeChild(svg.lastChild);
    for (let i = 0; i < faces.length; i += 1) {
      let p = svg.childNodes[i];
      if (!p) {
        p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("fill", WALL_FILL);
        p.setAttribute("stroke", WALL_EDGE);
        p.setAttribute("stroke-width", "1");
        svg.appendChild(p);
      }
      p.setAttribute("d", faces[i].d);
    }
  }, []);

  /* Screen-space figures (SCREEN_DIMS only). */
  const paintDims = useCallback((box, items) => {
    const svg = dimSvgRef.current;
    if (!svg) return;
    if (!box || !items || !items.length) {
      if (svg.style.display !== "none") svg.style.display = "none";
      return;
    }
    svg.style.display = "block";
    svg.style.left = `${box.x}px`;
    svg.style.top = `${box.y}px`;
    svg.setAttribute("width", box.w);
    svg.setAttribute("height", box.h);
    svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);

    while (svg.childNodes.length > items.length) svg.removeChild(svg.lastChild);
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      let g = svg.childNodes[i];
      if (!g) {
        g = document.createElementNS(SVG_NS, "g");
        const r = document.createElementNS(SVG_NS, "rect");
        r.setAttribute("rx", "7");
        r.setAttribute("fill", CANVAS);
        r.setAttribute("fill-opacity", "0.92");
        r.setAttribute("stroke", HAIR);
        r.setAttribute("stroke-width", "1");
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("dy", "0.35em");
        t.setAttribute("fill", "#E7E1D5");
        t.setAttribute("font-family", MONO);
        t.setAttribute("font-size", String(DIM_FONT));
        t.setAttribute("font-weight", "600");
        g.appendChild(r);
        g.appendChild(t);
        svg.appendChild(g);
      }
      const r = g.childNodes[0];
      const t = g.childNodes[1];
      g.setAttribute("transform", `translate(${it.x} ${it.y}) rotate(${it.rot}) scale(1 ${it.sy})`);
      if (t.textContent !== it.label) t.textContent = it.label;
      const w = it.label.length * DIM_FONT * 0.62 + 14;
      const h = DIM_FONT + 10;
      r.setAttribute("x", String(-w / 2));
      r.setAttribute("y", String(-h / 2));
      r.setAttribute("width", String(w));
      r.setAttribute("height", String(h));
    }
  }, []);

  /* ---------------------------------------------------------------
     Framing the layout. Fits the PLOTS; heading/tilt levelled for the
     fit, then put back unless keepCamera is false.
  --------------------------------------------------------------- */
  const fitPlan = useCallback(
    (target, keepCamera = true) => {
      const m = target || mapRef.current;
      const el = viewRef.current;
      if (!m || !el || !maps) return;

      const b = new maps.LatLngBounds();
      let n = 0;
      plots.forEach((p) => {
        (p.pts || []).forEach(([x, y]) => {
          const ll = toLL(x, y);
          b.extend(new maps.LatLng(ll.lat, ll.lng));
          n += 1;
        });
      });
      if (n === 0) {
        [
          [bounds.x0, bounds.y0],
          [bounds.x1, bounds.y0],
          [bounds.x1, bounds.y1],
          [bounds.x0, bounds.y1],
        ].forEach(([x, y]) => {
          const ll = toLL(x, y);
          b.extend(new maps.LatLng(ll.lat, ll.lng));
        });
      }

      const h0 = wrapDeg(m.getHeading() || 0);
      const t0 = m.getTilt() || 0;
      const canMove = typeof m.moveCamera === "function";
      if (canMove && (h0 || t0)) m.moveCamera({ heading: 0, tilt: 0 });
      const w = el.clientWidth;
      let padding = FIT_PAD;
      if (w < NARROW_PX) padding = FIT_PAD_NARROW;
      else if (w < TABLET_PX) padding = FIT_PAD_TABLET;
      m.fitBounds(b, padding);
      if (keepCamera && (h0 || t0) && canMove) m.moveCamera({ heading: h0, tilt: t0 });
    },
    [maps, mapRef, plots, bounds, toLL],
  );

  useEffect(() => {
    if (!fitRef) return undefined;
    fitRef.current = () => fitPlan(undefined, false);
    return () => {
      fitRef.current = null;
    };
  }, [fitRef, fitPlan]);

  /* ---------------------------------------------------------------
     Framing a pick — the close-up. Returns the zoom that fits the plot
     and the centre that puts it in the middle of what is VISIBLE at the
     camera's current tilt. useMapZoom calls this on every zoom step so
     the plot never drifts. `zForce` = "centre for this zoom".
  --------------------------------------------------------------- */
  const pickFrame = useCallback(
    (name, zForce, flat) => {
      const m = mapRef.current;
      const el = viewRef.current;
      const plot = name && layout.byName.get(name);
      if (!m || !el || !plot || !plot.pts.length) return null;

      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const [x, y] of plot.pts) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      const to = toLL((x0 + x1) / 2, (y0 + y1) / 2);
      const world = 156543.03392 * Math.cos((to.lat * Math.PI) / 180);

      const w = el.clientWidth;
      let boost = CLOSE_BOOST;
      if (w < NARROW_PX) boost = CLOSE_BOOST_PHONE;
      else if (w < TABLET_PX) boost = CLOSE_BOOST_TABLET;

      const tiltNow = flat ? 0 : camRef.current.tilt;
      const ct = Math.max(Math.cos(tiltNow), MIN_CT);
      const lift = LIFT_H * Math.sin(tiltNow);

      const needW = (x1 - x0 + GUTTER * 2) * SLACK;
      const needH = (y1 - y0 + GUTTER * 2) * SLACK + lift * LIFT_RESERVE;

      const availW = Math.max(
        el.clientWidth - Math.min(inset.left + inset.right, el.clientWidth * 0.5),
        160,
      );
      const availH = Math.max(
        (el.clientHeight - Math.min(inset.top + inset.bottom, el.clientHeight * 0.5)) * ct,
        160,
      );

      const mpp = Math.max(needW / availW, needH / availH) / boost;
      const fit = clamp(Math.log2(world / mpp), FLY_MIN_Z, FLY_MAX_Z);
      const z = zForce == null ? fit : clamp(zForce, FLY_MIN_Z, MAP_MAX_Z);

      let aim = to;
      const proj = m.getProjection();
      if (proj) {
        const scale = 2 ** z;
        const risePx = (lift * LIFT_RESERVE * scale) / world;
        const sx = (inset.right - inset.left) / 2;
        const sy = (inset.bottom - inset.top) / 2 - risePx * LIFT_BIAS;
        const s = flat ? 0 : camRef.current.spin;
        const cx = sx * Math.cos(s) + (sy / ct) * Math.sin(s);
        const cy = (sy / ct) * Math.cos(s) - sx * Math.sin(s);
        const p = proj.fromLatLngToPoint(new maps.LatLng(to.lat, to.lng));
        const q = proj.fromPointToLatLng(new maps.Point(p.x + cx / scale, p.y + cy / scale));
        if (q) aim = { lat: q.lat(), lng: q.lng() };
      }

      return { z, fit, aim, tilt: tiltNow };
    },
    [layout, toLL, mapRef, maps, camRef, inset],
  );

  /* ── THE GESTURE FLAG ───────────────────────────────────────────
     Up while the camera moves by hand; the drawing window is frozen
     and hover ignored. The end is delayed 180 ms past the last event,
     then the plan settles ONCE. */
  const beginTurn = useCallback(() => {
    clearTimeout(settleWinRef.current);
    turningRef.current = true;
  }, []);

  const endTurn = useCallback(() => {
    clearTimeout(settleWinRef.current);
    settleWinRef.current = setTimeout(() => {
      turningRef.current = false;
      if (overlayRef.current) overlayRef.current.draw();
    }, 180);
  }, [overlayRef]);

  useEffect(() => () => clearTimeout(settleWinRef.current), []);

  /* any hand zoom counts as a touch for usePlanCamera's idle orbit */
  const onUserZoom = useCallback(() => {
    touched.current = Date.now();
  }, [touched]);

  /* ── ALL ZOOM, ONE HOOK ─────────────────────────────────────────── */
  const {
    zoomRef,
    digiRef,
    manualZoomRef,
    zoomAtPlot,
    nudgeZoom,
    handleDoubleTap,
    stopFly,
    markFrame,
    resetLens,
    viewZoom,
  } = useMapZoom({
    mapRef,
    viewRef,
    selected,
    selRef,
    overlayRef,
    pickFrame,
    inset,
    flyRef,
    flyingRef,
    beginTurn,
    endTurn,
    onUserZoom,
  });

  /* ---------------------------------------------------------------
     Flying in on a pick. pickFrame says WHERE; this is the glide and
     the unwinding of the native camera.
  --------------------------------------------------------------- */
  const flyTo = useCallback(
    (name, msIn = FLY_MS, flat = false) => {
      const ms = reducedMotion() ? 1 : msIn;
      const m = mapRef.current;
      const f = pickFrame(name, undefined, flat);
      if (!m || !f) return;

      const z1 = f.z;
      const { aim } = f;
      const c0 = m.getCenter();
      if (!c0) return;
      const a = { lat: c0.lat(), lng: c0.lng() };
      const z0 = m.getZoom();

      const h0 = wrapDeg(m.getHeading() || 0);
      const hDelta = h0 > 180 ? 360 - h0 : -h0;
      const nt0 = m.getTilt() || 0;

      framedTiltRef.current = f.tilt;

      const still =
        Math.abs(a.lat - aim.lat) < 1e-7 &&
        Math.abs(a.lng - aim.lng) < 1e-7 &&
        Math.abs(z1 - z0) < 0.05 &&
        Math.abs(hDelta) < 0.5 &&
        nt0 < 0.5;
      if (still) {
        markFrame();
        return;
      }

      cancelAnimationFrame(flyRef.current);
      flyingRef.current = true;
      const canMove = typeof m.moveCamera === "function";
      const t0 = performance.now();
      const step = (now) => {
        const t = easeOut(Math.min(1, (now - t0) / ms));
        const center = {
          lat: a.lat + (aim.lat - a.lat) * t,
          lng: a.lng + (aim.lng - a.lng) * t,
        };
        const z = z0 + (z1 - z0) * t;
        if (canMove) {
          m.moveCamera({
            center,
            zoom: z,
            heading: wrapDeg(h0 + hDelta * t),
            tilt: nt0 * (1 - t),
          });
        } else {
          m.setZoom(z);
          m.setCenter(center);
        }
        if (t < 1) {
          flyRef.current = requestAnimationFrame(step);
        } else {
          flyingRef.current = false;
          markFrame(); // the lens limit is measured from this frame
          if (overlayRef.current) overlayRef.current.draw();
        }
      };
      flyRef.current = requestAnimationFrame(step);
    },
    [mapRef, pickFrame, overlayRef, markFrame],
  );

  /* ---------------------------------------------------------------
     Re-fitting after a tilt. Skipped once they have zoomed by hand.
  --------------------------------------------------------------- */
  const refitPick = useCallback(
    (msIn = REFIT_MS, force = false) => {
      const ms = reducedMotion() ? 1 : msIn;
      const m = mapRef.current;
      if (!m || !selRef.current) return;
      if (!force && manualZoomRef.current) return;

      const f = pickFrame(selRef.current);
      if (!f) return;
      if (!force && Math.abs(f.tilt - framedTiltRef.current) < 0.02) return;
      framedTiltRef.current = f.tilt;

      const c0 = m.getCenter();
      const z0 = m.getZoom();
      if (!c0) return;
      const a = { lat: c0.lat(), lng: c0.lng() };
      if (!force && Math.abs(f.z - z0) < 0.04) return;

      cancelAnimationFrame(flyRef.current);
      flyingRef.current = true;
      const canMove = typeof m.moveCamera === "function";
      const t0 = performance.now();
      const step = (now) => {
        const t = easeOut(Math.min(1, (now - t0) / ms));
        const center = {
          lat: a.lat + (f.aim.lat - a.lat) * t,
          lng: a.lng + (f.aim.lng - a.lng) * t,
        };
        const z = z0 + (f.z - z0) * t;
        if (canMove) m.moveCamera({ center, zoom: z });
        else {
          m.setZoom(z);
          m.setCenter(center);
        }
        if (t < 1) {
          flyRef.current = requestAnimationFrame(step);
        } else {
          flyingRef.current = false;
          markFrame();
          if (overlayRef.current) overlayRef.current.draw();
        }
      };
      flyRef.current = requestAnimationFrame(step);
    },
    [mapRef, pickFrame, overlayRef, manualZoomRef, markFrame],
  );

  /* ---------------------------------------------------------------
     Back to square — the CSS camera only.
  --------------------------------------------------------------- */
  const levelCam = useCallback(
    (msIn = FLY_MS) => {
      const ms = reducedMotion() ? 1 : msIn;
      const c = camRef.current;
      setSpin(false);
      cancelAnimationFrame(levelRef.current);

      const s0 = wrapRad(c.spin);
      const t0 = c.tilt;
      c.spin = s0;

      if (Math.abs(s0) < TURNED_EPS && t0 < TURNED_EPS) {
        framedTiltRef.current = 0;
        return;
      }

      const start = performance.now();
      const step = (now) => {
        const e = easeOut(Math.min(1, (now - start) / ms));
        c.spin = s0 * (1 - e);
        c.tilt = t0 * (1 - e);
        if (overlayRef.current) overlayRef.current.draw();
        if (e < 1) {
          levelRef.current = requestAnimationFrame(step);
        } else {
          c.spin = 0;
          c.tilt = 0;
          framedTiltRef.current = 0;
          if (overlayRef.current) overlayRef.current.draw();
          syncTurned();
          bump((n) => n + 1);
        }
      };
      levelRef.current = requestAnimationFrame(step);
    },
    [camRef, overlayRef, setSpin, syncTurned, bump],
  );

  useEffect(() => () => cancelAnimationFrame(levelRef.current), []);

  /* ⌂ — back to the pick's own frame. Eased THROUGH zoomAtPlot, so a
     lens past Google's limit shrinks smoothly instead of popping. */
  const fitPick = useCallback(() => {
    const sel = selRef.current;
    const f = sel && pickFrame(sel);
    if (!f) return;
    stopFly();
    manualZoomRef.current = false;
    framedTiltRef.current = f.tilt;

    const z0 = viewZoom();
    const z1 = f.z;
    const ms = reducedMotion() ? 1 : REFIT_MS * 1.5;
    flyingRef.current = true;
    const t0 = performance.now();
    const step = (now) => {
      const t = easeOut(Math.min(1, (now - t0) / ms));
      zoomAtPlot(z0 + (z1 - z0) * t);
      if (t < 1) {
        flyRef.current = requestAnimationFrame(step);
      } else {
        flyingRef.current = false;
        markFrame();
        if (overlayRef.current) overlayRef.current.draw();
      }
    };
    flyRef.current = requestAnimationFrame(step);
  }, [pickFrame, stopFly, manualZoomRef, viewZoom, zoomAtPlot, markFrame, overlayRef]);

  useEffect(() => {
    selRef.current = selected;
  }, [selected]);
  useEffect(() => {
    if (!selected) setSpin(false);
  }, [selected, setSpin]);

  /* refuse usePlanCamera's idle orbit while the top view holds */
  useEffect(() => {
    if (spin && topLockRef.current) setSpin(false);
  }, [spin, setSpin]);
  useEffect(() => () => cancelAnimationFrame(flyRef.current), []);

  /* A pick flies once; a late `reserve` only re-aims. */
  useEffect(() => {
    if (!selected) {
      flownRef.current = null;
      topLockRef.current = false;
      return;
    }
    const reaim = flownRef.current === selected;
    if (!reaim) {
      manualZoomRef.current = false;
      resetLens();
    }
    flownRef.current = selected;

    if (!reaim && TOP_VIEW_ON_PICK) {
      topLockRef.current = true;
      levelCam(FLY_MS);
    }
    flyTo(selected, reaim ? REAIM_MS : FLY_MS, !reaim && TOP_VIEW_ON_PICK);
  }, [selected, flyTo, levelCam, manualZoomRef, resetLens]);

  useEffect(() => {
    syncTurned();
    if (selected) setNativeSpin(false);
    const id = setTimeout(syncNative, FLY_MS + 60);
    return () => clearTimeout(id);
  }, [selected, syncTurned, syncNative]);

  /* ── The 360, with nothing raised ──────────────────────────────── */
  useEffect(() => {
    if (!nativeSpin || selected) {
      cancelAnimationFrame(nativeRafRef.current);
      spinVelRef.current = 0;
      return undefined;
    }
    spunRef.current = 0;
    turningRef.current = true;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = mapRef.current;
      if (m && typeof m.moveCamera === "function") {
        const idle =
          !nativeTouchRef.current || Date.now() - nativeTouchRef.current > NATIVE_IDLE_MS;
        const left =
          lapBudgetRef.current === Infinity
            ? Infinity
            : lapBudgetRef.current - spunRef.current;
        if (left <= 0.2) {
          setNativeSpin(false);
          return;
        }
        const taper = left === Infinity ? 1 : clamp(left / SPIN_TAPER_DEG, 0, 1);
        const k = 1 - Math.exp(-(dt * 1000) / SPIN_TAU_MS);
        spinVelRef.current += ((idle ? taper : 0) - spinVelRef.current) * k;
        if (spinVelRef.current > 0.001) {
          const deg = Math.min(NATIVE_SPIN_DEG_PER_S * spinVelRef.current * dt, left);
          spunRef.current += deg;
          m.moveCamera({ heading: wrapDeg((m.getHeading() || 0) + deg) });
        }
      }
      nativeRafRef.current = requestAnimationFrame(step);
    };
    nativeRafRef.current = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(nativeRafRef.current);
      endTurn();
    };
  }, [nativeSpin, selected, mapRef, endTurn]);

  useEffect(
    () => () => {
      cancelAnimationFrame(nativeRafRef.current);
      cancelAnimationFrame(northRafRef.current);
    },
    [],
  );

  /* ── The opening: lean, pull back, then lap (off by default) ───── */
  useEffect(() => {
    if (!INTRO_LEAN || !map || selected || introDoneRef.current) return undefined;
    if (typeof map.moveCamera !== "function") return undefined;
    if (reducedMotion()) {
      introDoneRef.current = true;
      return undefined;
    }

    let raf = 0;
    let timer = 0;

    const lean = () => {
      if (selRef.current) return;
      if (nativeTouchRef.current && Date.now() - nativeTouchRef.current < NATIVE_IDLE_MS) {
        timer = setTimeout(lean, 400);
        return;
      }
      introDoneRef.current = true;
      const mark = Date.now();
      const tilt = Math.min(INTRO_TILT_DEG, NATIVE_MAX_TILT_DEG);
      introTiltRef.current = tilt;
      const z0 = map.getZoom() || 18;
      const t0 = performance.now();
      const step = (now) => {
        if (selRef.current || nativeTouchRef.current > mark) return;
        const e = easeInOut(Math.min(1, (now - t0) / INTRO_MS));
        map.moveCamera({ tilt: tilt * e, zoom: z0 - INTRO_PULL * e });
        if (e < 1) {
          raf = requestAnimationFrame(step);
        } else {
          syncNative();
          if (INTRO_LAPS > 0) {
            lapBudgetRef.current = 360 * INTRO_LAPS;
            setNativeSpin(true);
          }
        }
      };
      raf = requestAnimationFrame(step);
    };

    timer = setTimeout(lean, INTRO_WAIT_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [map, selected, syncNative]);

  /* Back to north and flat, the short way round (native camera). */
  const nativeFaceNorth = useCallback(() => {
    const m = mapRef.current;
    if (!m || typeof m.moveCamera !== "function") return;
    setNativeSpin(false);
    cancelAnimationFrame(northRafRef.current);
    const h0 = wrapDeg(m.getHeading() || 0);
    const t0 = m.getTilt() || 0;
    const d = h0 > 180 ? 360 - h0 : -h0;
    const ms = reducedMotion() ? 1 : 500;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      const e = easeOut(k);
      m.moveCamera({ heading: wrapDeg(h0 + d * e), tilt: t0 * (1 - e) });
      if (k < 1) northRafRef.current = requestAnimationFrame(step);
      else syncNative();
    };
    northRafRef.current = requestAnimationFrame(step);
  }, [mapRef, syncNative]);

  const resetHeading = useCallback(() => {
    if (selRef.current) levelCam(500);
    else nativeFaceNorth();
  }, [levelCam, nativeFaceNorth]);

  /* Back out to the whole layout when a plot is dismissed. */
  useEffect(() => {
    if (selected || !map) return;
    if (shownRef.current === null) return;
    fitPlan();
    if (INTRO_LAPS === Infinity && !reducedMotion()) {
      lapBudgetRef.current = Infinity;
      setNativeSpin(true);
    }
  }, [selected, map, fitPlan]);

  /* ---------------------------------------------------------------
     Resize: ResizeObserver + visualViewport, one debounced re-fit,
     only while nothing is picked.
  --------------------------------------------------------------- */
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;

    let timer = 0;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (selRef.current) return;
        fitPlan();
      }, RESIZE_SETTLE_MS);
    };

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(settle);
      ro.observe(el);
    }
    window.addEventListener("orientationchange", settle);
    const vv = window.visualViewport;
    if (vv) vv.addEventListener("resize", settle);

    return () => {
      clearTimeout(timer);
      if (ro) ro.disconnect();
      window.removeEventListener("orientationchange", settle);
      if (vv) vv.removeEventListener("resize", settle);
    };
  }, [fitPlan]);

  /* Sink whatever is up, swap the drawn plot, raise the new one. */
  useEffect(() => {
    if (selected === shownRef.current) return undefined;
    let raf = 0;

    const ramp = (from, to, ms, then) => {
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        riseRef.current = from + (to - from) * easeOut(t);
        if (overlayRef.current) overlayRef.current.draw();
        if (t < 1) raf = requestAnimationFrame(step);
        else {
          bump((n) => n + 1);
          if (then) then();
        }
      };
      raf = requestAnimationFrame(step);
    };

    const raise = () => {
      shownRef.current = selected;
      setShown(selected);
      if (selected) ramp(0, 1, UP_MS);
      else {
        riseRef.current = 0;
        paintWalls(null);
      }
    };

    if (shownRef.current) ramp(riseRef.current, 0, DOWN_MS, raise);
    else raise();

    return () => cancelAnimationFrame(raf);
  }, [selected, overlayRef, bump, paintWalls]);

  /* Oversize the map so turning the CONTAINER never exposes a corner.
     Only written when the value really changes, so the Google map is
     not resized (and does not re-tile) for nothing. */
  useEffect(() => {
    const fit = () => {
      const el = viewRef.current;
      if (!el) return;
      let next = { x: 0, y: 0 };
      if (turned || selRef.current) {
        const W = el.clientWidth;
        const H = el.clientHeight;
        const half = Math.hypot(W / 2, H / (2 * Math.cos(MAX_TILT)));
        next = { x: Math.ceil(half - W / 2), y: Math.ceil(half - H / 2) };
      }
      setPad((p) => (p.x === next.x && p.y === next.y ? p : next));
    };
    fit();

    let ro = null;
    const el = viewRef.current;
    if (el && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(fit);
      ro.observe(el);
    }
    window.addEventListener("orientationchange", fit);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("orientationchange", fit);
    };
  }, [turned, selected]);

  /* the map itself */
  useEffect(() => {
    if (!maps || !hostRef.current) return;
    if (mapRef.current) {
      setMap(mapRef.current);
      return;
    }
    const centre = toLL((bounds.x0 + bounds.x1) / 2, (bounds.y0 + bounds.y1) / 2);
    const m = new maps.Map(hostRef.current, {
      center: centre,
      zoom: 18,
      mapTypeId: "hybrid",
      ...(GOOGLE_MAP_STYLE_ID ? { mapId: GOOGLE_MAP_STYLE_ID } : {}),
      renderingType: maps.RenderingType.VECTOR,
      tiltInteractionEnabled: true,
      headingInteractionEnabled: true,
      tilt: 0,
      heading: 0,
      streetViewControl: false,
      fullscreenControl: false,
      rotateControl: false,
      mapTypeControl: false,
      zoomControlOptions: { position: maps.ControlPosition.RIGHT_BOTTOM },
      gestureHandling: "greedy",
      /* Set ONCE here. Changing maxZoom / fractional zoom later makes
         Google rebuild its tiles, which shows as a flicker. */
      maxZoom: MAP_MAX_Z,
      isFractionalZoomEnabled: true,
      backgroundColor: MAP_BG,
    });
    mapRef.current = m;
    setMap(m);

    fitPlan(m);
    maps.event.addListenerOnce(m, "idle", () => {
      if (!selRef.current) fitPlan(m);
    });

    if (CAMERA_DEBUG) {
      maps.event.addListenerOnce(m, "tilesloaded", () => {
        // eslint-disable-next-line no-console
        console.log("rendering:", m.getRenderingType());
        m.moveCamera({ heading: 45, tilt: 45 });
        setTimeout(() => {
          // eslint-disable-next-line no-console
          console.log("after moveCamera:", m.getHeading(), m.getTilt());
          m.moveCamera({ heading: 0, tilt: 0 });
        }, 400);
      });
    }

    onReady();
  }, [maps, mapRef, toLL, bounds, onReady, fitPlan]);

  /* Google's own gestures move the native camera too. */
  useEffect(() => {
    if (!map || !maps) return undefined;
    const ls = ["heading_changed", "tilt_changed"].map((ev) =>
      maps.event.addListener(map, ev, syncNative),
    );
    syncNative();
    return () => ls.forEach((l) => maps.event.removeListener(l));
  }, [map, maps, syncNative]);

  useLayoutEffect(() => {
    winRef.current = win;
    if (overlayRef.current) overlayRef.current.draw();
  }, [win, overlayRef]);

  /* ---------------------------------------------------------------
     Only draw the part of the plan you can see, at the size it appears
     on screen. The sheet's pixel density includes the lens (digiRef),
     so once a zoom past Google's limit settles the plan is re-rendered
     ONCE at full sharpness instead of being a blurry upscale.
     Nothing re-renders mid-flight, mid-turn or mid-zoom.
  --------------------------------------------------------------- */
  useEffect(() => {
    drawRef.current = (proj, dPlan, dScrim, dWall, dLift) => {
      if (!proj || !hostRef.current || !winRef.current) return;

      const px = ([x, y]) => {
        const ll = toLL(x, y);
        const q = proj.fromLatLngToDivPixel(new maps.LatLng(ll.lat, ll.lng));
        return { x: q.x, y: q.y };
      };
      const ref = px([0, 0]);
      const refX = px([100, 0]);
      const pxPerM = Math.hypot(refX.x - ref.x, refX.y - ref.y) / 100;
      if (!(pxPerM > 0)) return;

      /* pixel density the sheet should be rendered at: map × lens */
      const sheetPxPerM = pxPerM * Math.max(1, digiRef.current || 1);

      const W = hostRef.current.clientWidth;
      const H = hostRef.current.clientHeight;
      const mid = proj.fromContainerPixelToLatLng(new maps.Point(W / 2, H / 2));
      if (!mid) return;
      const cd = toDraw(mid.lat(), mid.lng());
      const cap = Math.hypot(W, H) / pxPerM;
      let r = 0;
      [
        [0, 0],
        [W, 0],
        [0, H],
        [W, H],
      ].forEach(([cx, cy]) => {
        const ll = proj.fromContainerPixelToLatLng(new maps.Point(cx, cy));
        if (!ll) return;
        const q = toDraw(ll.lat(), ll.lng());
        r = Math.max(r, Math.hypot(q[0] - cd[0], q[1] - cd[1]));
      });
      r = Math.min(r || cap * 0.5, cap) * 1.35;
      const cur = winRef.current;

      const busy = flyingRef.current || turningRef.current;
      if (!busy) {
        const nw = {
          x0: clamp(cd[0] - r, bounds.x0 - PAD, bounds.x1 + PAD),
          y0: clamp(cd[1] - r, bounds.y0 - PAD, bounds.y1 + PAD),
          x1: clamp(cd[0] + r, bounds.x0 - PAD, bounds.x1 + PAD),
          y1: clamp(cd[1] + r, bounds.y0 - PAD, bounds.y1 + PAD),
          s: sheetPxPerM,
        };
        const outside =
          nw.x0 < cur.x0 - 0.01 ||
          nw.y0 < cur.y0 - 0.01 ||
          nw.x1 > cur.x1 + 0.01 ||
          nw.y1 > cur.y1 + 0.01;
        const ratio = sheetPxPerM / cur.s;
        const rescaled = ratio > 1.6 || ratio < 0.45;
        if (outside || rescaled) {
          setWin(nw);
          return;
        }
      }

      const spanX = cur.x1 - cur.x0;
      const spanY = cur.y1 - cur.y0;
      const s = Math.min(cur.s, MAX_SHEET / Math.max(spanX, spanY));
      const wpx = spanX * s;
      const hpx = spanY * s;

      const q1 = px([cur.x0, cur.y0]);
      const q2 = px([cur.x1, cur.y0]);
      const q3 = px([cur.x0, cur.y1]);
      const q4 = px([cur.x1, cur.y1]);
      const m = `matrix3d(${quadMatrix(wpx, hpx, q1, q2, q3, q4).join(",")})`;

      const sel = shownRef.current && layout.byName.get(shownRef.current);
      const scrim = selRef.current ? "1" : "0";
      if (dScrim.style.opacity !== scrim) dScrim.style.opacity = scrim;
      dPlan.style.transform = m;

      if (!sel) {
        dLift.style.transform = m;
        paintWalls(null);
        paintDims(null);
        return;
      }

      const cam = camRef.current;
      if (topLockRef.current) {
        cam.spin = 0;
        cam.tilt = 0;
      }

      const ct = Math.cos(cam.tilt);
      const rise = LIFT_H * pxPerM * Math.sin(cam.tilt) * riseRef.current;
      if (rise < 0.5) {
        dLift.style.transform = m;
        paintWalls(null);
        paintDims(null);
        return;
      }
      const up = {
        x: (-rise / ct) * Math.sin(cam.spin),
        y: (-rise / ct) * Math.cos(cam.spin),
      };
      dLift.style.transform = `translate(${up.x}px, ${up.y}px) ${m}`;

      const ring = sel.pts.map(px);
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      ring.forEach((q) => {
        const xs = [q.x, q.x + up.x];
        const ys = [q.y, q.y + up.y];
        bx0 = Math.min(bx0, ...xs);
        bx1 = Math.max(bx1, ...xs);
        by0 = Math.min(by0, ...ys);
        by1 = Math.max(by1, ...ys);
      });
      bx0 = Math.floor(bx0) - 2;
      by0 = Math.floor(by0) - 2;
      bx1 = Math.ceil(bx1) + 2;
      by1 = Math.ceil(by1) + 2;

      const cs = Math.cos(cam.spin);
      const ss = Math.sin(cam.spin);
      const faces = ring
        .map((_, i) => {
          const u = ring[i];
          const v = ring[(i + 1) % ring.length];
          return {
            depth: (u.y + v.y) * cs - (u.x + v.x) * ss,
            d:
              `M${u.x} ${u.y}L${v.x} ${v.y}` +
              `L${v.x + up.x} ${v.y + up.y}L${u.x + up.x} ${u.y + up.y}Z`,
          };
        })
        .sort((u, v) => u.depth - v.depth);

      paintWalls({ x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 }, faces);

      if (!SCREEN_DIMS) {
        paintDims(null);
        return;
      }

      const gx = ring.reduce((s2, p) => s2 + p.x, 0) / ring.length;
      const gy = ring.reduce((s2, p) => s2 + p.y, 0) / ring.length;
      const items = [];
      for (let i = 0; i < ring.length; i += 1) {
        const u = ring[i];
        const v = ring[(i + 1) % ring.length];
        const a = sel.pts[i];
        const b = sel.pts[(i + 1) % sel.pts.length];
        const dxc = v.x - u.x;
        const dyc = v.y - u.y;
        const ex = dxc * cs - dyc * ss;
        const ey = (dxc * ss + dyc * cs) * ct;
        if (Math.hypot(ex, ey) < DIM_MIN_EDGE) continue;
        const mx = (u.x + v.x) / 2;
        const my = (u.y + v.y) / 2;
        const ox = mx - gx;
        const oy = my - gy;
        const osx = ox * cs - oy * ss;
        const osy = (ox * ss + oy * cs) * ct;
        const n = Math.hypot(osx, osy) || 1;
        const fx = (osx / n) * DIM_OFFSET;
        const fy = (osy / n) * DIM_OFFSET;
        const kx = fx * cs + (fy / ct) * ss;
        const ky = (fy / ct) * cs - fx * ss;
        const metres = Math.hypot(b[0] - a[0], b[1] - a[1]);
        items.push({
          x: mx + up.x + kx,
          y: my + up.y + ky,
          rot: -cam.spin / RAD,
          sy: 1 / ct,
          label: `${metres >= 10 ? metres.toFixed(1) : metres.toFixed(2)} m`,
        });
      }
      paintDims(
        {
          x: bx0 - DIM_PAD,
          y: by0 - DIM_PAD,
          w: bx1 - bx0 + DIM_PAD * 2,
          h: by1 - by0 + DIM_PAD * 2,
        },
        items,
      );
    };
    if (overlayRef.current) overlayRef.current.draw();
  }, [
    maps,
    map,
    layout,
    toLL,
    toDraw,
    bounds,
    selected,
    shown,
    win,
    camRef,
    overlayRef,
    paintWalls,
    paintDims,
    digiRef,
  ]);

  /* ── Turning the view, plot raised (CSS camera) ─────────────────── */
  const applyTurn = useCallback(
    (dSpin, dTilt, from) => {
      if (Math.abs(dSpin) > 0.01 || Math.abs(dTilt) > 0.01) topLockRef.current = false;
      camRef.current.spin = from.spin + dSpin;
      camRef.current.tilt = clamp(from.tilt + dTilt, 0, MAX_TILT);
      if (overlayRef.current) overlayRef.current.draw();
      touched.current = Date.now();
    },
    [camRef, overlayRef, touched],
  );

  /* One finger / mouse on the orbit surface turns the view. A second
     finger means pinch: the turn is dropped and useMapZoom (listening
     on the document) does the zooming, so the two never fight. */
  const startOrbit = (e) => {
    stopFly();
    touched.current = Date.now();
    if (!selRef.current) return;

    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      /* pointer already gone */
    }

    orbitPtrs.current.set(e.pointerId, true);
    if (orbitPtrs.current.size >= 2) {
      orbitPinchRef.current = true;
      dragRef.current = null;
      return;
    }

    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      spin: camRef.current.spin,
      tilt: camRef.current.tilt,
      moved: false,
    };
  };

  const onOrbitMove = (e) => {
    if (orbitPinchRef.current) return;
    const g = dragRef.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.moved && Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return;
    g.moved = true;
    applyTurn(dx * 0.008, -dy * 0.006, g);
  };

  /* A tap that never became a drag is for whatever sits under it. */
  const pickThrough = (e) => {
    const surface = e.currentTarget;
    const prev = surface.style.pointerEvents;
    surface.style.pointerEvents = "none";
    const el = document.elementFromPoint(e.clientX, e.clientY);
    surface.style.pointerEvents = prev;
    const hit = el && el.closest && el.closest("[data-plot]");
    return hit ? hit.getAttribute("data-plot") : null;
  };

  const endOrbit = (e) => {
    const g = dragRef.current;
    orbitPtrs.current.delete(e.pointerId);
    touched.current = Date.now();

    /* the end of a pinch is never a tap */
    if (orbitPinchRef.current) {
      if (orbitPtrs.current.size === 0) orbitPinchRef.current = false;
      dragRef.current = null;
      return;
    }

    dragRef.current = null;

    if (g && g.moved) {
      syncTurned();
      bump((n) => n + 1);
      refitPick();
      return;
    }

    if (e.type === "pointercancel") return;

    /* second quick tap in the same place = closer */
    if (handleDoubleTap(e)) return;

    const name = pickThrough(e);
    if (name && name !== selRef.current) onSelect(name);
  };

  /* ── TURNING THE UNPICKED MAP, FROM ANYWHERE ─────────────────────
     Two fingers: twist = heading, slide = tilt, spread = zoom. Mouse:
     left-drag turns and tilts. Vector maps only. */
  useEffect(() => {
    if (selected) return undefined;

    const onDown = (e) => {
      const m = mapRef.current;
      if (!m || typeof m.moveCamera !== "function") return;

      if (e.pointerType !== "touch") {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest(INTERACTIVE)) return;
        stopFly();
        beginTurn();
        nativeTouchRef.current = Date.now();
        nativeDragRef.current = {
          x: e.clientX,
          y: e.clientY,
          heading: m.getHeading() || 0,
          tilt: m.getTilt() || 0,
        };
        m.setOptions({ draggable: false });
        return;
      }

      natPtrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      nativeTouchRef.current = Date.now();
      if (natPtrs.current.size === 2) {
        const [p, q] = [...natPtrs.current.values()];
        natGesture.current = {
          angle: Math.atan2(q.y - p.y, q.x - p.x),
          dist: Math.max(1, Math.hypot(q.x - p.x, q.y - p.y)),
          midY: (p.y + q.y) / 2,
          heading: m.getHeading() || 0,
          tilt: m.getTilt() || 0,
          zoom: m.getZoom() || 18,
        };
        stopFly();
        beginTurn();
        m.setOptions({ gestureHandling: "none", draggable: false });
      }
    };

    const onMove = (e) => {
      const d = nativeDragRef.current;
      if (d && e.pointerType !== "touch") {
        const m2 = mapRef.current;
        if (!m2) return;
        nativeTouchRef.current = Date.now();
        m2.moveCamera({
          heading: wrapDeg(d.heading + (e.clientX - d.x) * NATIVE_SPIN_PER_PX),
          tilt: clamp(d.tilt - (e.clientY - d.y) * NATIVE_TILT_PER_PX, 0, NATIVE_MAX_TILT_DEG),
        });
        return;
      }

      if (!natPtrs.current.has(e.pointerId)) return;
      natPtrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = natGesture.current;
      const m = mapRef.current;
      if (!g || !m || natPtrs.current.size < 2) return;

      const [p, q] = [...natPtrs.current.values()];
      let dA = (Math.atan2(q.y - p.y, q.x - p.x) - g.angle) / RAD;
      if (dA > 180) dA -= 360;
      if (dA < -180) dA += 360;
      const dist = Math.max(1, Math.hypot(q.x - p.x, q.y - p.y));
      const midY = (p.y + q.y) / 2;

      m.moveCamera({
        heading: wrapDeg(g.heading - dA),
        tilt: clamp(g.tilt + (g.midY - midY) * NATIVE_TILT_PER_PX, 0, NATIVE_MAX_TILT_DEG),
        zoom: clamp(g.zoom + Math.log2(dist / g.dist), 3, MAP_MAX_Z),
      });
      nativeTouchRef.current = Date.now();
    };

    const onUp = (e) => {
      const m = mapRef.current;
      if (nativeDragRef.current) {
        nativeDragRef.current = null;
        if (m && !selRef.current) m.setOptions({ draggable: true });
      }
      natPtrs.current.delete(e.pointerId);
      if (natGesture.current && natPtrs.current.size < 2) {
        natGesture.current = null;
        if (m && !selRef.current) m.setOptions({ gestureHandling: "greedy", draggable: true });
      }
      nativeTouchRef.current = Date.now();
      if (!natGesture.current && !nativeDragRef.current) endTurn();
      syncNative();
    };

    const onTouchMove = (e) => {
      if (natGesture.current && e.cancelable) e.preventDefault();
    };

    const cap = { capture: true };
    const live = { capture: true, passive: false };
    document.addEventListener("pointerdown", onDown, cap);
    document.addEventListener("pointermove", onMove, cap);
    document.addEventListener("pointerup", onUp, cap);
    document.addEventListener("pointercancel", onUp, cap);
    document.addEventListener("touchmove", onTouchMove, live);

    return () => {
      document.removeEventListener("pointerdown", onDown, cap);
      document.removeEventListener("pointermove", onMove, cap);
      document.removeEventListener("pointerup", onUp, cap);
      document.removeEventListener("pointercancel", onUp, cap);
      document.removeEventListener("touchmove", onTouchMove, live);
      natPtrs.current.clear();
      natGesture.current = null;
      nativeDragRef.current = null;
    };
  }, [selected, mapRef, stopFly, syncNative, beginTurn, endTurn]);

  const noteNativeTouch = useCallback(() => {
    nativeTouchRef.current = Date.now();
  }, []);

  /* While a plot is up, Google's own drag / wheel are off (the
     container transform breaks their coordinates); useMapZoom zooms. */
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    if (selected) {
      natPtrs.current.clear();
      natGesture.current = null;
      nativeDragRef.current = null;
      orbitPtrs.current.clear();
      orbitPinchRef.current = false;
    }
    m.setOptions({
      draggable: !selected,
      scrollwheel: !selected,
      gestureHandling: "greedy",
    });
  }, [selected, mapRef, map]);

  const shownPlot = shown ? layout.byName.get(shown) : null;

  const spanX = win.x1 - win.x0;
  const spanY = win.y1 - win.y0;
  const sheetS = Math.min(win.s, MAX_SHEET / Math.max(spanX, spanY));
  const viewBox = `${win.x0} ${win.y0} ${spanX} ${spanY}`;
  const sheetW = spanX * sheetS;
  const sheetH = spanY * sheetS;

  const onPickPlot = useCallback(
    (name) => {
      if (dragRef.current && dragRef.current.moved) return;
      onSelect(name);
    },
    [onSelect],
  );

  const onPlanLeave = useCallback(() => setHoverSafe(null), [setHoverSafe]);

  const planLayer =
    divs &&
    createPortal(
      <svg
        viewBox={viewBox}
        width={sheetW}
        height={sheetH}
        style={{
          overflow: "hidden",
          display: "block",
          cursor: selected ? "grab" : "pointer",
          touchAction: selected ? "none" : "auto",
        }}
        onPointerDown={stopFly}
        onMouseLeave={onPlanLeave}
      >
        <PlanContentMemo
          layout={layout}
          selected={shown}
          matches={shownMatches}
          status={status}
          showNumbers={numbersOn}
          showStatus={statusOn && !categoryOn}
          categories={categoryMap}
          showCategory={categoryOn}
          hover={hover}
          setHover={setHoverSafe}
          onPick={onPickPlot}
        />
      </svg>,
      divs.plan,
    );

  const wallLayer =
    divs &&
    createPortal(
      <>
        <svg
          ref={wallSvgRef}
          style={{ position: "absolute", left: 0, top: 0, display: "none", pointerEvents: "none" }}
        />
        <svg
          ref={dimSvgRef}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            display: "none",
            pointerEvents: "none",
            overflow: "visible",
          }}
        />
      </>,
      divs.wall,
    );

  const liftLayer =
    divs &&
    shownPlot &&
    createPortal(
      <svg
        viewBox={viewBox}
        width={sheetW}
        height={sheetH}
        style={{ overflow: "hidden", display: "block" }}
      >
        <path
          d={pathWithHoles(shownPlot.pts)}
          fill={SELECTED_FILL}
          stroke="#E9C6F2"
          strokeWidth={SEL_STROKE}
        />
        {!SCREEN_DIMS && <DimensionOverlay plot={shownPlot} />}
      </svg>,
      divs.lift,
    );

  return (
    <>
      {/* viewport → lens (useMapZoom scales THIS past Google's limit)
          → host (CSS camera turns THIS) → Google map.
          The lens wrapper gets no transform/will-change from React, so
          a re-render never resets what the hook wrote. The host's GPU
          layer is static and never toggled, so the tiles never blank. */}
      <div
        ref={viewRef}
        onTouchStart={noteNativeTouch}
        onPointerDown={noteNativeTouch}
        onContextMenu={(e) => e.preventDefault()}
        className="plan-map-viewport"
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          background: MAP_BG,
          overscrollBehavior: "none",
        }}
      >
        <div
          ref={zoomRef}
          style={{
            position: "absolute",
            inset: 0,
            background: MAP_BG,
          }}
        >
          <div
            ref={hostRef}
            style={{
              position: "absolute",
              left: -pad.x,
              top: -pad.y,
              right: -pad.x,
              bottom: -pad.y,
              background: MAP_BG,
              transformOrigin: "50% 50%",
              willChange: "transform",
              cursor: selected ? "grab" : "default",
            }}
          />
        </div>
      </div>

      {/* orbit surface: covers the map while a plot is up */}
      {selected && (
        <div
          onPointerDown={startOrbit}
          onPointerMove={onOrbitMove}
          onPointerUp={endOrbit}
          onPointerCancel={endOrbit}
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            touchAction: "none",
            cursor: "grab",
          }}
        />
      )}

      {planLayer}
      {wallLayer}
      {liftLayer}

      <Compass mapRef={mapRef} camRef={camRef} selectedRef={selRef} onReset={resetHeading} />

      <DocumentsButton
        docs={PROJECT_DOCS}
        right={safeArea("right", 8)}
        top={FIT_PAD.top + 4 + 44 + 14}
      />

      {/* On-screen zoom while a plot is raised — always reachable. */}
      {selected && (
        <div
          data-map-ui=""
          style={{
            position: "absolute",
            zIndex: 6,
            right: safeArea("right", 12),
            bottom: safeArea("bottom", (inset.bottom || 0) + 16),
            display: "grid",
            gap: 8,
            justifyItems: "center",
          }}
        >
          {[
            { k: "in", label: "+", title: "Zoom in", act: () => nudgeZoom(ZOOM_STEP) },
            { k: "out", label: "−", title: "Zoom out", act: () => nudgeZoom(-ZOOM_STEP) },
            { k: "fit", label: "⌂", title: "Fit plot", act: fitPick },
          ].map((b) => (
            <button
              key={b.k}
              type="button"
              title={b.title}
              aria-label={b.title}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={b.act}
              style={{
                width: 44,
                height: 44,
                font: `500 18px/1 ${MONO}`,
                WebkitTapHighlightColor: "transparent",
                WebkitAppearance: "none",
                appearance: "none",
                color: "#E7E1D5",
                background: CANVAS,
                border: `1px solid ${HAIR}`,
                borderRadius: 12,
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
                touchAction: "manipulation",
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}

      {!showFilters && (
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          className="filter-toggle-btn"
          style={{
            font: `500 13px/1 ${MONO}`,
            color: filterHits ? CANVAS : "#E7E1D5",
            background: filterHits ? ACCENT : CANVAS,
            border: `1px solid ${filterHits ? ACCENT : HAIR}`,
            borderRadius: 10,
            padding: "11px 10px",
            cursor: "pointer",
          }}
        >
          Filters{filterHits ? ` · ${filterHits.size}` : ""}
        </button>
      )}

      {showFilters && (
        <FilterPanel
          plots={plots}
          filters={draft}
          onApply={onApplyFilters}
          onClose={() => setShowFilters(false)}
        />
      )}

      <MapToggles
        showNumbers={numbersOn}
        setShowNumbers={toggleNumbers}
        showStatus={statusOn}
        setShowStatus={canStatus ? toggleStatus : null}
        showCategory={categoryOn}
        setShowCategory={toggleCategory}
      />

      {canStatus && !categoryOn && (
        <StatusLegend plots={plots} status={status} show={statusOn} />
      )}

      <CategoryLegend plots={plots} categories={categoryMap} show={categoryOn} />

      {error && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            padding: 24,
            background: CANVAS,
            color: "#E68A72",
            fontFamily: MONO,
            fontSize: 13,
            textAlign: "center",
            lineHeight: 1.6,
          }}
        >
          {error}
        </div>
      )}
    </>
  );
}