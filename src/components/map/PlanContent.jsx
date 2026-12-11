import React from 'react';
import { createPortal } from 'react-dom';
import { pathWithHoles } from '../../lib/geometry';
import { fittedNumberSize } from '../../lib/labels';
import { STATUS, statusKeyOf } from '../../theme/status';
import {
  DIM_EDGE, DIM_FILL, DIM_INK,
  KIND, MAPFONT, MONO, SANS, PLOT_STROKE, SEL_STROKE, SOCKET_FILL,
  PLOT_TONES, PLOT_INKS,
} from '../../theme/tokens';
import { categoryFill, readCategory } from '../../config/plotCategories';
import open1 from "../../assets/open-space-1.webp";
import open2 from "../../assets/open-space-2.webp";
import open3 from "../../assets/open-space-3.webp";
import open4 from "../../assets/open-space-4.webp";
import amenity from "../../assets/amenity-1.webp";
import surroundRender from "../../assets/oasis-38-layout.webp";
/* ════════════════════════════════════════════════════════════════════
   ARTWORK — put the reference crops in  public/layout-art/  with these
   names. A missing file simply doesn't draw; nothing breaks.
   All sizes are drawing-space metres.
   ════════════════════════════════════════════════════════════════════ */

/* ── SURROUNDINGS FROM THE RENDER ─────────────────────────────────────
   The real render (assets/oasis-38-layout.webp) is used ONLY outside the
   layout: highway, trees, village, garden. It sits underneath, and is cut
   away along your layout boundary, so your drawn layout always shows in
   full on top of it.

   placement — where the picture sits (set with the align panel):
     x / y = picture centre (m), rotate / skew = degrees,
     width / height = picture size on the map (m).
   crop — trims the picture's edges, as a share of its size. `top`
     removes the "Oasis 38" logo strip; the sloped bottom cut removes
     the highway.
   kerb — a white kerb drawn along the boundary, covering any thin seam
     where the picture's own layout edge peeks out.
   adjust: true — shows the align panel, with the picture laid over your
     layout half see-through so you can line it up; "Copy values" gives
     a new `placement` line to paste here. */
const SURROUND = {
  enabled: true,
  src: surroundRender,
  placement: { x: -9.84, y: 40.66, rotate: 8.864, width: 639.71, height: 201.65, skew: 1.25 },
  /* Trim edges, as a share of the picture size. The bottom is cut along
     a sloped line (bottomLeft → bottomRight) just above the highway kerb,
     so the whole highway is removed; trees, village and garden stay. */
  crop: { top: 0.147, left: 0.1335, right: 0.05, bottomLeft: 0.6705, bottomRight: 0.715 },
  kerb: 1.2,
  adjust: false,  // ← set true to open the measuring panel again
};

/* Images inside layout features, matched by the feature's title/name
   (case, spaces and dashes ignored). Each image is turned to run along
   the feature's long side and cropped to its exact shape. */
const FEATURE_IMAGES = {
  'OPEN SPACE 1': open1,
  'OPEN SPACE 2': open2,
  'OPEN SPACE 3': open3,
  'OPEN SPACE 4': open4,
  'AMENITY SPACE 1': amenity,
};

/* ── ENTRANCE GATE ─────────────────────────────────────────────────────
   Any feature whose title/name contains "GATE" is drawn in code, in top
   view (no image): a light beam between two pillar tops, with a short
   shadow on the road. It spans the gate polygon's long side. */
const GATE = {
  height: 0.62,            // gate height, as a share of its span (span 9 m → ~5.6 m tall)
  pillar: 0.12,            // pillar width, as a share of the span
  shadow: { x: 0.12, y: 1, len: 0.7, opacity: 0.38 },   // soft bottom shadow: direction, length (× gate depth), strength
  contact: { len: 0.22, opacity: 0.5 },                 // tight dark shadow right where the gate meets the road
  base: '#F4F0E8',         // paved floor of the gate area
  baseEdge: 'rgba(0,0,0,0.30)',
  stone: '#FBF5E6',        // pillar front, lit side
  stoneShade: '#D9C9A8',   // pillar front, shaded side
  stoneSide: '#B49F7C',    // pillar thickness (side face)
  cap: '#8A6640',          // caps and plinths
  beam: '#C06C3D',         // beam
  beamDark: '#7A3F22',     // beam shading / crown
  trim: '#F3D9A8',         // gold trim
  text: '#FFF4DC',         // name lettering
  lamp: '#FFE9A8',
  label: '',               // text on the beam; '' = use the gate's own title
};
const isGate = (f) => f.kind !== 'plot'
  && normKey(f.title || f.name).includes('GATE');
/* Optional fallback by KIND key, for features with no entry above,
   e.g. { amenity: '/layout-art/amenity-1.jpg' }. */
const KIND_IMAGES = {};

/* The strip between the layout and the highway, beside plot 1, drawn in
   code to match the render. Each zone covers the plots in its number
   range; zones are stretched so together they fill the strip end to end.
     trees   — a dense belt of trees on grass
     village — houses with red / blue / grey roofs among trees
     garden  — lawn with a winding path, a pavilion and trees */
const STRIP_ZONES = [
  { kind: 'trees', fromPlot: 1, toPlot: 29, title: 'Green Belt' },
  { kind: 'village', fromPlot: 30, toPlot: 52, title: 'Village' },
  { kind: 'garden', fromPlot: 53, toPlot: 58, title: 'Garden' },
];

/* Scenery look. All sizes in metres. */
const SCENERY = {
  grass: '#6E9A45',
  grassLight: '#84AE57',
  lawn: '#8FBF5C',
  lawnStripe: '#7FB04F',
  path: '#E9E0CD',
  wall: '#E9E3D3',          // boundary wall / kerb lines
  treeSpacing: 3.4,
  treeR: [1.4, 3.0],
  roofs: [
    ['#A63E2A', '#C9573C'],
    ['#B0472F', '#DB6A48'],
    ['#4C6C96', '#6D8DB8'],
    ['#8A8F96', '#ABB0B6'],
  ],
  house: { spacingS: 12, spacingT: 11, chance: 0.62 },
  surround: 22,             // tree band around the rest of the layout
  farRow: 10,               // tree line beyond the highway
};

/* Images sit slightly raised off the map with a soft shadow (static). */
const RAISE = {
  shadow: { dx: 0.6, dy: 0.9, blur: 0.7, opacity: 0.45 },
  /* Image is drawn this much bigger than the space, then cropped to the
     exact shape, so it always covers the space edge to edge. */
  bleed: 1.08,
};

/* Plot hover: broad cream border + light effect. */
const HOVER_LIGHT = {
  border: 0.75,                          // hover border width, map units (broad)
  wash: '#FFF6DA',                       // warm light laid over the plot
  washOpacity: 0.22,
  edge: '#FFF1C9',                       // hover border colour
  glow: 0.9,                             // glow blur, map units
  glowColor: 'rgba(255,236,170,0.85)',
};

/* Roads along the plot-1 side, from the layout outward:
   [image strip] → service road → green separator → highway. */
const ROADS = {
  sidePlot: '1',      // the boundary edge beside this plot is the highway side
  strip: 38,          // depth of the scenery strip, from that edge to the highway
  span: 90,           // how far the highway runs past each end of the layout
  asphalt: '#55585D',
  shoulderFill: '#62656A',
  green: '#5E8C3A',
  kerb: '#DCD6C8',
  line: '#F4F2EA',
  service: { lanes: 0, lane: 3.5, label: 'SERVICE ROAD' },   // lanes: 2 to add a service road
  separator: 0,
  /* 2 × (2.5 shoulder + 4 × 6.25 lanes) + 5 median = 60 m */
  highway: { lanesPerSide: 4, lane: 6.25, shoulder: 2.5, median: 5,
    labels: ['60.M WIDE ROAD', 'MUMBAI-KOLKATA HIGHWAY'] },
  labelEvery: 160,
};

const SERVICE_W = ROADS.service.lanes * ROADS.service.lane;
const HW_CW = ROADS.highway.lanesPerSide * ROADS.highway.lane;
const HW_W = 2 * ROADS.highway.shoulder + 2 * HW_CW + ROADS.highway.median;

/* Pad the parent <svg> viewBox by this on every side so the strip and
   roads are not cut off. */
export const SCENE_PAD = ROADS.strip + SERVICE_W + ROADS.separator + HW_W + SCENERY.farRow + 6;

/* Label sizes. Road names (e.g. "12 M WIDE ROAD") and open space /
   amenity names are kept small. Lower a scale to shrink further. */
const ROAD_FONT_BOOST = 0.6;
const LABEL_SCALE = { road: 1, area: 0.65 };
const DASH_GAP_PAD = 0.9;   // clear space each side of a road name, as a share of font size

/* Zebra crossings on a main road, before and after each side lane.
   All in metres. */
const ZEBRA = {
  barLen: 2.6,     // length of each white bar (along the road)
  bar: 0.45,       // thickness of each bar
  gap: 0.5,        // space between bars
  margin: 0.8,     // clear space from the road edge
  offset: 1.2,     // distance from the side lane's edge to the crossing
  dashClear: 1.2,  // centre dashes stop this far from a crossing
  touchTol: 1.5,   // how close a side lane must come to count as joining
  maxDot: 0.5,     // side lane must be within ±60° of perpendicular
  color: '#F4F1E8',
  opacity: 0.92,
};

function roadLabelSize(f) {
  const base = Math.min(Math.max(f.ir * 0.55, 1.2), 2.8);
  return (base + ROAD_FONT_BOOST) * LABEL_SCALE.road;
}
function areaLabelSize(f) {
  return Math.min(Math.max(f.ir * 0.9, 1.2), 3.8) * LABEL_SCALE.area;
}
/* Rough width of a label in map units (bold caps ≈ 0.62 em per char). */
const labelWidth = (text, size, spacing = 0) => text.length * (size * 0.62 + spacing);
const SITE_KERB = { color: '#E9E3D3', width: 0.55 };
const ROAD_DASH = { color: '#F4F1E8', width: 0.28, dash: '3 2.5', opacity: 0.9 };

/* Open spaces with no image get drawn trees instead. */
const TREE_KINDS = new Set(['open', 'open_space', 'openspace', 'openSpace', 'garden', 'green', 'park']);
const TREE_GREENS = ['#2A5219', '#356421', '#41722A', '#2F5B1E', '#4C8031'];
const TREE_SHADOW = '#14210C';
const TREE_LIGHT = '#8BBD5C';

/* Area labels: exact value, two decimals, Indian grouping. Not rounded. */
const fmtArea = (a) => Number(a).toLocaleString('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const normKey = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const FEATURE_IMAGES_N = Object.fromEntries(
  Object.entries(FEATURE_IMAGES).map(([k, v]) => [normKey(k), v]),
);
const imageFor = (f) => FEATURE_IMAGES_N[normKey(f.title)]
  || FEATURE_IMAGES_N[normKey(f.name)]
  || KIND_IMAGES[f.kind]
  || null;

/* ── SMALL HELPERS ──────────────────────────────────────────────────── */
function mulberry32(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(v) {
  const str = String(v);
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function inRing(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L ? ((x - a[0]) * dx + (y - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
}

function edgeDist(x, y, pts) {
  let d = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const e = segDist(x, y, pts[i], pts[(i + 1) % pts.length]);
    if (e < d) d = e;
  }
  return d;
}

function bboxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  (pts || []).forEach(([x, y]) => {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  });
  return [x0, y0, x1, y1];
}

const ringPath = (pts) => `M${pts.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

function circlesPath(list, ox = 0, oy = 0, k = 1) {
  let d = '';
  for (const t of list) {
    const R = t.r * k;
    const cx = t.x + ox * t.r;
    const cy = t.y + oy * t.r;
    d += `M${(cx - R).toFixed(2)} ${cy.toFixed(2)}a${R.toFixed(2)} ${R.toFixed(2)} 0 1 0 ${(2 * R).toFixed(2)} 0a${R.toFixed(2)} ${R.toFixed(2)} 0 1 0 ${(-2 * R).toFixed(2)} 0`;
  }
  return d;
}

function TreeLayer({ trees }) {
  if (!trees || !trees.length) return null;
  const byColour = TREE_GREENS.map(() => []);
  trees.forEach((t) => byColour[t.c].push(t));
  return (
    <g style={{ pointerEvents: 'none' }}>
      <path d={circlesPath(trees, 0.38, 0.38)} fill={TREE_SHADOW} opacity={0.35} />
      {byColour.map((list, i) => (
        list.length ? <path key={i} d={circlesPath(list)} fill={TREE_GREENS[i]} /> : null
      ))}
      <path d={circlesPath(trees, -0.3, -0.3, 0.5)} fill={TREE_LIGHT} opacity={0.5} />
    </g>
  );
}

/* ── ALTERNATING PLOT TONES ─────────────────────────────────────────── */
function segmentsOf(pts) {
  const out = [];
  if (!pts) return out;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6) out.push([a, b]);
  }
  return out;
}

function sharedLength(a, b, tol) {
  const [ax, ay] = a[0];
  const dx = a[1][0] - ax;
  const dy = a[1][1] - ay;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const off = (p) => Math.abs((p[0] - ax) * uy - (p[1] - ay) * ux);
  if (off(b[0]) > tol || off(b[1]) > tol) return 0;
  const t1 = (b[0][0] - ax) * ux + (b[0][1] - ay) * uy;
  const t2 = (b[1][0] - ax) * ux + (b[1][1] - ay) * uy;
  const lo = Math.max(0, Math.min(t1, t2));
  const hi = Math.min(len, Math.max(t1, t2));
  return Math.max(0, hi - lo);
}

function alternateTones(plots, tol = 0.6, minShare = 0.5) {
  const n = plots.length;
  const segs = plots.map((p) => segmentsOf(p.pts));
  const box = plots.map((p) => {
    const [x0, y0, x1, y1] = bboxOf(p.pts);
    return [x0 - tol, y0 - tol, x1 + tol, y1 + tol];
  });
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const A = box[i], B = box[j];
      if (A[2] < B[0] || B[2] < A[0] || A[3] < B[1] || B[3] < A[1]) continue;
      let shared = 0;
      for (const sa of segs[i]) {
        for (const sb of segs[j]) shared += sharedLength(sa, sb, tol);
      }
      if (shared >= minShare) { adj[i].push(j); adj[j].push(i); }
    }
  }
  const order = plots
    .map((p, idx) => idx)
    .sort((a, b) => (parseInt(plots[a].name, 10) || 0) - (parseInt(plots[b].name, 10) || 0));
  const color = new Array(n).fill(-1);
  for (const start of order) {
    if (color[start] !== -1) continue;
    color[start] = 0;
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift();
      for (const nb of adj[cur]) {
        if (color[nb] === -1) { color[nb] = 1 - color[cur]; queue.push(nb); }
      }
    }
  }
  const out = new Map();
  plots.forEach((p, idx) => out.set(p.i, color[idx]));
  return out;
}

/* ── ORIENTED BOX ───────────────────────────────────────────────────── */
function orientedBox(pts) {
  if (!pts || pts.length < 3) return null;
  let best = 0, bestArea = Infinity, bb = null;
  for (let a = 0; a < 90; a += 1) {
    const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of pts) {
      const u = x * c + y * s;
      const v = -x * s + y * c;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea) { bestArea = area; best = a; bb = [minU, maxU, minV, maxV]; }
  }
  const [minU, maxU, minV, maxV] = bb;
  const r = (best * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const uc = (minU + maxU) / 2, vc = (minV + maxV) / 2;
  const w = maxU - minU, h = maxV - minV;
  return {
    ang: w >= h ? best : best + 90,
    cx: uc * c - vc * s,
    cy: uc * s + vc * c,
    len: Math.max(w, h),
    wid: Math.min(w, h),
  };
}

const foldAngle = (ang) => {
  let a = ang;
  while (a > 90) a -= 180;
  while (a <= -90) a += 180;
  return a;
};

function plotAngle(pts) {
  const ob = orientedBox(pts);
  return ob ? foldAngle(ob.ang) : 0;
}

/* ── ROAD-SIDE FRAME ────────────────────────────────────────────────
   Local frame on the plot-1 side: s runs along the boundary edge
   beside plot 1, t points away from the site (t = 0 on that edge).
   (u, n) is kept a proper rotation so images are never mirrored. */
function roadFrame(boundary, plots) {
  const p1 = (plots || []).find((p) => String(p.name).trim() === ROADS.sidePlot);
  if (!p1) return null;
  let px, py;
  if (p1.lp) [px, py] = p1.lp;
  else {
    const [a, b, c, d] = bboxOf(p1.pts);
    px = (a + c) / 2; py = (b + d) / 2;
  }
  const n = boundary.length;
  const dist = [];
  let minD = Infinity;
  for (let i = 0; i < n; i += 1) {
    const d = segDist(px, py, boundary[i], boundary[(i + 1) % n]);
    dist.push(d);
    if (d < minD) minD = d;
  }
  let bestI = -1, bestLen = -1;
  for (let i = 0; i < n; i += 1) {
    if (dist[i] > minD + 12) continue;
    const a = boundary[i], b = boundary[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > bestLen) { bestLen = len; bestI = i; }
  }
  if (bestI < 0 || bestLen < 1e-6) return null;
  const a = boundary[bestI], b = boundary[(bestI + 1) % n];
  let ux = (b[0] - a[0]) / bestLen, uy = (b[1] - a[1]) / bestLen;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const [x0, y0, x1, y1] = bboxOf(boundary);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let nx = -uy, ny = ux;
  if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
  if (ux * ny - uy * nx < 0) { ux = -ux; uy = -uy; }
  const toLocal = ([x, y]) => [(x - mx) * ux + (y - my) * uy, (x - mx) * nx + (y - my) * ny];
  const toWorld = (s, t) => [mx + ux * s + nx * t, my + uy * s + ny * t];
  return { mx, my, ux, uy, nx, ny, toLocal, toWorld };
}

/* The strip: from the boundary chain that faces the road out to the
   service road, split into image zones by plot number. All local. */
function buildStrip(fr, boundary, plots) {
  const loc = boundary.map(fr.toLocal);
  const n = loc.length;
  let iMin = 0, iMax = 0;
  loc.forEach((p, i) => {
    if (p[0] < loc[iMin][0]) iMin = i;
    if (p[0] > loc[iMax][0]) iMax = i;
  });
  const walk = (from, to) => {
    const out = [];
    for (let i = from; ; i = (i + 1) % n) {
      out.push(loc[i]);
      if (i === to) break;
    }
    return out;
  };
  const A = walk(iMin, iMax);
  const B = walk(iMax, iMin);
  const avgT = (c) => c.reduce((s, p) => s + p[1], 0) / c.length;
  let chain = avgT(A) >= avgT(B) ? A : B.slice().reverse();
  chain = chain.filter((p) => p[1] < ROADS.strip);

  const sMin = loc[iMin][0];
  const sMax = loc[iMax][0];
  const T = ROADS.strip;
  const poly = [...chain, [sMax, T], [sMin, T]];
  const tTop = Math.min(...chain.map((p) => p[1]));

  /* Zones from plot ranges, then stretched to fill end to end. */
  const zones = STRIP_ZONES.map((z) => {
    const lo = Math.min(z.fromPlot, z.toPlot), hi = Math.max(z.fromPlot, z.toPlot);
    let s0 = Infinity, s1 = -Infinity;
    (plots || []).forEach((p) => {
      const num = parseInt(p.name, 10);
      if (!(num >= lo && num <= hi)) return;
      (p.pts || []).forEach((pt) => {
        const [s] = fr.toLocal(pt);
        if (s < s0) s0 = s;
        if (s > s1) s1 = s;
      });
    });
    return Number.isFinite(s0) ? { kind: z.kind, title: z.title, s0, s1 } : null;
  }).filter(Boolean).sort((a, b) => a.s0 - b.s0);

  if (zones.length) {
    zones[0].s0 = sMin;
    zones[zones.length - 1].s1 = sMax;
    for (let i = 0; i < zones.length - 1; i += 1) {
      const mid = (zones[i].s1 + zones[i + 1].s0) / 2;
      zones[i].s1 = mid;
      zones[i + 1].s0 = mid;
    }
  }
  return {
    poly,
    tTop,
    zones,
    sMin,
    sMax,
  };
}

/* ── GATE, TOP VIEW ───────────────────────────────────────────────────
   Seen from above: a light beam across the gate line between two pillar
   tops, with a thin coloured stripe along the beam. Thin shaded sides
   and a bottom shadow make it look raised. The shadow is clipped to road
   and gate floor, so it never smears over the plots beside it.

   No SVG blur filters: the soft shadow is a few stacked see-through
   copies, each a little further out. That looks nearly the same, costs
   almost nothing to draw, and stays sharp at every zoom level.
   u runs along the gate (its long side), v across it. */
const SHADOW_STEPS = [0.35, 0.65, 1];   // soft shadow layers, as a share of its length

function GateIllustration({ f, ob, uid, groundClip }) {
  const L = ob.len;
  const W = ob.wid;
  const ang = foldAngle(ob.ang);
  const p = Math.min(W * 1.05, L * GATE.pillar * 1.2);   // pillar top size
  const pu = L / 2 - p / 2;                               // pillar centre |u|
  const bt = Math.min(W * 0.55, p * 0.7);                 // beam width (seen from above)
  const d = Math.max(0.12, W * 0.18);                     // visible side thickness
  const sh = W * GATE.shadow.len;                         // shadow length
  const g = (k) => `${uid}-gate-${f.i}-${k}`;
  const box = (cx, cy, w, h, rx = 0) => ({ x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx });

  const Shapes = () => (
    <>
      <rect {...box(0, 0, 2 * pu, bt, bt * 0.25)} />
      <rect {...box(-pu, 0, p, p, p * 0.12)} />
      <rect {...box(pu, 0, p, p, p * 0.12)} />
    </>
  );

  const frame = `translate(${ob.cx} ${ob.cy}) rotate(${ang})`;
  const layer = GATE.shadow.opacity / SHADOW_STEPS.length;

  return (
    <g style={{ pointerEvents: 'none' }}>
      <defs>
        <linearGradient id={g('top')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor={GATE.stone} />
        </linearGradient>
      </defs>

      {/* paved floor, cut to the gate's exact shape */}
      <path d={pathWithHoles(f.pts, f.holes)} fill={GATE.base} fillRule="evenodd"
        stroke={GATE.baseEdge} strokeWidth={0.25} />

      {/* Bottom shadow, on road / gate floor only: soft layers falling
          below the gate, and a darker one right along its bottom edge. */}
      <g clipPath={groundClip ? `url(#${groundClip})` : undefined} fill="#000">
        {SHADOW_STEPS.map((k) => (
          <g key={k} transform={`translate(${sh * k * GATE.shadow.x} ${sh * k * GATE.shadow.y})`} opacity={layer}>
            <g transform={frame}><Shapes /></g>
          </g>
        ))}
        <g transform={`translate(0 ${W * GATE.contact.len + d})`} opacity={GATE.contact.opacity * 0.7}>
          <g transform={frame}><Shapes /></g>
        </g>
      </g>

      <g transform={frame}>
        {/* shaded sides, so it reads as raised */}
        <g fill={GATE.stoneSide} transform={`translate(${d * 0.4} ${d})`}>
          <Shapes />
        </g>

        {/* beam top with a coloured stripe */}
        <rect {...box(0, 0, 2 * pu, bt, bt * 0.25)} fill={`url(#${g('top')})`} />
        <rect {...box(0, 0, 2 * pu - p, bt * 0.16)} fill={GATE.beam} opacity={0.9} />

        {/* pillar tops with a cap rim */}
        {[-pu, pu].map((u) => (
          <g key={u}>
            <rect {...box(u, 0, p, p, p * 0.12)} fill={`url(#${g('top')})`} />
            <rect {...box(u, 0, p * 0.72, p * 0.72, p * 0.08)} fill="none"
              stroke={GATE.cap} strokeWidth={p * 0.07} opacity={0.85} />
          </g>
        ))}
      </g>
    </g>
  );
}

/* ── SCENERY GENERATION ───────────────────────────────────────────────
   Everything is seeded, so the same layout always gets the same trees
   and houses. Trees are drawn as a few big paths (TreeLayer), so even
   thousands stay cheap to draw. */
function ihash(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, cell, seed) {
  const gx = x / cell, gy = y / cell;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = ihash(ix, iy, seed), b = ihash(ix + 1, iy, seed);
  const c = ihash(ix, iy + 1, seed), d = ihash(ix + 1, iy + 1, seed);
  const top = a + (b - a) * sx, bot = c + (d - c) * sx;
  return top + (bot - top) * sy;
}
const treeDensity = (x, y) => 0.65 * vnoise(x, y, 26, 11) + 0.35 * vnoise(x, y, 9, 23);

/* Scenery for the strip, in the strip's own frame (s along, t outward). */
function buildStripScenery(strip) {
  const { poly, tTop, zones } = strip;
  const T = ROADS.strip;
  const inside = (x, y, m = 0) => inRing(x, y, poly) && edgeDist(x, y, poly) > m;
  const trees = [], houses = [], gardens = [];
  const rng = mulberry32(4242);
  const [r0, r1] = SCENERY.treeR;
  const S = SCENERY.treeSpacing;

  zones.forEach((z) => {
    const zoneTrees = (density, avoid) => {
      for (let t = tTop; t <= T; t += S) {
        for (let x = z.s0; x <= z.s1; x += S) {
          const px = x + (rng() - 0.5) * S * 0.9;
          const py = t + (rng() - 0.5) * S * 0.9;
          const roll = rng(), rr = rng(), c = Math.floor(rng() * TREE_GREENS.length);
          const d = treeDensity(px, py);
          if (px < z.s0 || px > z.s1 || roll > density(d)) continue;
          const r = r0 + (r1 - r0) * Math.min(1, 0.4 * rr + 0.6 * d);
          if (!inside(px, py, r * 0.6)) continue;
          if (avoid && avoid(px, py, r)) continue;
          trees.push({ x: px, y: py, r, c });
        }
      }
    };

    if (z.kind === 'trees') {
      zoneTrees((d) => Math.min(1, 0.35 + d));
    } else if (z.kind === 'village') {
      const { spacingS, spacingT, chance } = SCENERY.house;
      const placed = [];
      for (let t = tTop + 6; t <= T - 5; t += spacingT) {
        for (let x = z.s0 + 6; x <= z.s1 - 5; x += spacingS) {
          const px = x + (rng() - 0.5) * 3;
          const py = t + (rng() - 0.5) * 3;
          const roll = rng();
          const w = 6 + rng() * 4, h = 5 + rng() * 2.5;
          const a = (rng() - 0.5) * 6;
          const roof = SCENERY.roofs[Math.floor(rng() * SCENERY.roofs.length)];
          const long = rng() < 0.12;       // a few long buildings, like the render
          if (roll > chance) continue;
          const W = long ? w * 2.2 : w;
          if (!inside(px, py, Math.hypot(W, h) / 2 + 1)) continue;
          const hh = { x: px, y: py, w: W, h, a, roof };
          houses.push(hh);
          placed.push(hh);
        }
      }
      const nearHouse = (x, y, r) => placed.some((hh) => Math.hypot(hh.x - x, hh.y - y) < Math.hypot(hh.w, hh.h) / 2 + r * 0.7);
      zoneTrees((d) => 0.15 + d * 0.55, nearHouse);
    } else if (z.kind === 'garden') {
      const midS = (z.s0 + z.s1) / 2;
      const span = z.s1 - z.s0;
      gardens.push({
        s0: z.s0, s1: z.s1,
        path: `M${z.s0 + span * 0.1} ${T - 3} C${midS - span * 0.1} ${T - 10}, ${midS + span * 0.25} ${tTop + 18}, ${z.s1 - span * 0.12} ${tTop + 6}`,
        pavilion: [midS - span * 0.18, (tTop + T) / 2 + 4],
        pr: Math.min(4, span * 0.08),
      });
      const keepOff = (x, y, r) => {
        const [qx, qy] = gardens[gardens.length - 1].pavilion;
        return Math.hypot(x - qx, y - qy) < 7 + r;
      };
      zoneTrees((d) => 0.12 + d * 0.35, keepOff);
    }
  });
  return { trees, houses, gardens };
}

function House({ h }) {
  return (
    <g transform={`translate(${h.x} ${h.y}) rotate(${h.a})`}>
      <rect x={-h.w / 2 + 0.7} y={-h.h / 2 + 0.9} width={h.w} height={h.h} fill="#000" opacity={0.28} />
      <rect x={-h.w / 2} y={-h.h / 2} width={h.w} height={h.h / 2} fill={h.roof[0]} />
      <rect x={-h.w / 2} y={0} width={h.w} height={h.h / 2} fill={h.roof[1]} />
      <line x1={-h.w / 2} y1={0} x2={h.w / 2} y2={0} stroke="rgba(0,0,0,0.25)" strokeWidth={0.15} />
    </g>
  );
}

/* ── PICTURE PLACEMENT ────────────────────────────────────────────────── */
const placementTransform = (m) => (
  `translate(${m.x} ${m.y}) rotate(${m.rotate}) skewX(${m.skew}) scale(${m.width} ${m.height}) translate(-0.5 -0.5)`
);
const round = (n, k = 2) => Math.round(n * 10 ** k) / 10 ** k;

function AlignPanel({
  value, auto, crop, autoCrop, opacity,
  onChange, onCrop, onOpacity, onReset,
}) {
  const [copied, setCopied] = React.useState(false);
  const [tab, setTab] = React.useState('place');
  const [collapsed, setCollapsed] = React.useState(false);
  if (typeof document === 'undefined') return null;

  const placeRows = [
    { k: 'rotate', label: 'Rotate (°)', min: auto.rotate - 20, max: auto.rotate + 20, step: 0.005, fine: 0.05, d: 3 },
    { k: 'skew', label: 'Skew (°)', min: -20, max: 20, step: 0.005, fine: 0.05, d: 3 },
    { k: 'width', label: 'Width (m)', min: auto.width * 0.7, max: auto.width * 1.3, step: 0.01, fine: 0.1, d: 3 },
    { k: 'height', label: 'Height (m)', min: auto.height * 0.7, max: auto.height * 1.3, step: 0.01, fine: 0.1, d: 3 },
    { k: 'x', label: 'Move X (m)', min: auto.x - auto.width * 0.2, max: auto.x + auto.width * 0.2, step: 0.01, fine: 0.1, d: 3 },
    { k: 'y', label: 'Move Y (m)', min: auto.y - auto.height * 0.4, max: auto.y + auto.height * 0.4, step: 0.01, fine: 0.1, d: 3 },
  ];

  /* crop is stored as a share of the picture (0–1), shown as % */
  const cropRows = [
    { k: 'top', label: 'Cut top (%)', min: 0, max: 50 },
    { k: 'left', label: 'Cut left (%)', min: 0, max: 50 },
    { k: 'right', label: 'Cut right (%)', min: 0, max: 50 },
    { k: 'bottomLeft', label: 'Bottom edge – left end (%)', min: 30, max: 100 },
    { k: 'bottomRight', label: 'Bottom edge – right end (%)', min: 30, max: 100 },
  ];

  const setPlace = (k, n) => {
    if (Number.isFinite(n)) onChange({ ...value, [k]: n });
  };
  const setCropPct = (k, pct) => {
    if (Number.isFinite(pct)) onCrop({ ...crop, [k]: round(pct / 100, 4) });
  };

  const placementLine = `placement: { x: ${round(value.x)}, y: ${round(value.y)}, rotate: ${round(value.rotate, 3)}, width: ${round(value.width)}, height: ${round(value.height)}, skew: ${round(value.skew, 3)} },`;
  const cropLine = `crop: { top: ${round(crop.top, 4)}, left: ${round(crop.left, 4)}, right: ${round(crop.right, 4)}, bottomLeft: ${round(crop.bottomLeft, 4)}, bottomRight: ${round(crop.bottomRight, 4)} },`;
  const out = `${placementLine}\n${cropLine}`;

  const copy = () => {
    try { navigator.clipboard.writeText(out); } catch (e) { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const btn = {
    border: '1px solid #c9c2b4', background: '#fff', borderRadius: 8, cursor: 'pointer',
    minWidth: 30, height: 30, padding: '0 8px', fontSize: 15, lineHeight: '28px', color: '#2a241a',
  };
  const numBox = {
    width: 110, height: 30, padding: '0 8px', border: '1px solid #c9c2b4',
    borderRadius: 8, textAlign: 'right', fontSize: 14, boxSizing: 'border-box',
  };
  const tabBtn = (on) => ({
    flex: 1, height: 32, border: 'none', borderRadius: 8, cursor: 'pointer',
    fontWeight: 600, fontSize: 13,
    background: on ? '#2a241a' : 'transparent', color: on ? '#fff' : '#6b6355',
  });

  /* one measurement: label, − / number / +, and a slider */
  const row = ({ key, label, v, min, max, step, fine, d, onSet }) => (
    <div key={key} style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ flex: 1 }}>{label}</span>
        <button type="button" style={btn} onClick={() => onSet(round(v - fine, d))}>−</button>
        <input
          type="number" step={step} value={round(v, d)}
          onChange={(e) => onSet(parseFloat(e.target.value))}
          style={numBox}
        />
        <button type="button" style={btn} onClick={() => onSet(round(v + fine, d))}>+</button>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={v}
        onChange={(e) => onSet(parseFloat(e.target.value))}
        style={{ width: '100%', marginTop: 4 }}
      />
    </div>
  );

  return createPortal(
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      data-map-ui=""
      style={{
        position: 'fixed', top: 16, right: 16, zIndex: 9999,
        width: 'min(420px, calc(100vw - 32px))',
        maxHeight: 'calc(100vh - 32px)', overflowY: 'auto',
        background: 'rgba(255,253,248,0.97)', border: '1px solid #ddd5c4', borderRadius: 16,
        boxShadow: '0 8px 28px rgba(0,0,0,0.25)', padding: collapsed ? '12px 16px' : 18,
        font: '14px/1.4 system-ui, -apple-system, Segoe UI, Roboto, sans-serif', color: '#2a241a',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, fontWeight: 700, fontSize: 17 }}>Align layout picture</div>
        <button type="button" style={btn} onClick={() => setCollapsed((c) => !c)}>
          {collapsed ? 'Open' : 'Hide'}
        </button>
      </div>

      {!collapsed && (
        <>
          <div style={{ fontSize: 13.5, color: '#6b6355', margin: '4px 0 12px' }}>
            Auto-fit says rotate <b>{round(auto.rotate, 2)}°</b>, skew <b>{round(auto.skew, 2)}°</b>.
            Red lines are your real plots.
          </div>

          <div style={{ display: 'flex', gap: 4, padding: 4, background: '#efe9dd', borderRadius: 10, marginBottom: 14 }}>
            <button type="button" style={tabBtn(tab === 'place')} onClick={() => setTab('place')}>Position & size</button>
            <button type="button" style={tabBtn(tab === 'crop')} onClick={() => setTab('crop')}>Crop edges</button>
          </div>

          {tab === 'place' && placeRows.map((r) => row({
            ...r, key: r.k, v: value[r.k], onSet: (n) => setPlace(r.k, n),
          }))}

          {tab === 'crop' && cropRows.map((r) => row({
            key: r.k, label: r.label, min: r.min, max: r.max,
            step: 0.05, fine: 0.1, d: 2,
            v: crop[r.k] * 100,
            onSet: (n) => setCropPct(r.k, n),
          }))}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 14px' }}>
            <span style={{ flex: 1 }}>Picture see-through</span>
            <input
              type="range" min={0} max={1} step={0.05} value={opacity}
              onChange={(e) => onOpacity(parseFloat(e.target.value))}
              style={{ width: 180 }}
            />
          </div>

          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 14,
            fontSize: 12.5, color: '#4a4232', background: '#f5f0e6', borderRadius: 10, padding: 10,
          }}
          >
            <span>Picture size</span>
            <b style={{ textAlign: 'right' }}>{round(value.width, 1)} × {round(value.height, 1)} m</b>
            <span>Visible after crop</span>
            <b style={{ textAlign: 'right' }}>
              {round(value.width * (1 - crop.left - crop.right), 1)} × {round(value.height * (Math.max(crop.bottomLeft, crop.bottomRight) - crop.top), 1)} m
            </b>
            <span>Centre</span>
            <b style={{ textAlign: 'right' }}>X {round(value.x, 2)} · Y {round(value.y, 2)}</b>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button" onClick={copy}
              style={{ ...btn, flex: 1, height: 42, background: '#2a241a', color: '#fff', border: 'none', fontSize: 15 }}
            >
              {copied ? 'Copied ✓' : 'Copy values'}
            </button>
            <button
              type="button"
              onClick={() => { onReset(); onCrop(autoCrop); }}
              style={{ ...btn, height: 42, padding: '0 14px', fontSize: 15 }}
            >
              Reset to auto
            </button>
          </div>

          <pre style={{
            margin: '12px 0 0', fontSize: 12, color: '#6b6355',
            whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontFamily: 'inherit',
          }}
          >
            {out}
          </pre>
        </>
      )}
    </div>,
    document.body,
  );
}

/* ── ROADS (service road + separator + highway), drawn in local frame ── */
function SideRoads({ fr, sMin, sMax }) {
  const L = sMax - sMin;
  const lw = 0.22;
  const H = ROADS.highway;

  const tS = ROADS.strip;                     // service road starts
  const tSep = tS + SERVICE_W;                // separator starts
  const tH = tSep + ROADS.separator;          // highway starts
  const tMed = tH + H.shoulder + HW_CW;       // median starts

  const hLaneDashes = [];
  for (let k = 1; k < H.lanesPerSide; k += 1) {
    hLaneDashes.push(tH + H.shoulder + k * H.lane);
    hLaneDashes.push(tMed + H.median + k * H.lane);
  }
  const sLaneDashes = [];
  for (let k = 1; k < ROADS.service.lanes; k += 1) sLaneDashes.push(tS + k * ROADS.service.lane);

  const shrubs = [];
  for (let s = sMin, k = 0; s <= sMax; s += 1.8, k += 1) {
    shrubs.push({ x: s, y: tMed + H.median / 2 + ((k % 3) - 1) * 0.6, r: 1.0 + (k % 3) * 0.25, c: k % TREE_GREENS.length });
    if (ROADS.separator > 0 && k % 2 === 0) {
      shrubs.push({ x: s + 1.7, y: tSep + ROADS.separator / 2, r: 0.7, c: (k + 2) % TREE_GREENS.length });
    }
  }

  const hline = (y, extra = {}) => (
    <line key={`${y}-${extra.strokeDasharray || 's'}`} x1={sMin} y1={y} x2={sMax} y2={y} stroke={ROADS.line} strokeWidth={lw} {...extra} />
  );

  const ang = foldAngle((Math.atan2(fr.uy, fr.ux) * 180) / Math.PI);
  const labels = [];
  const names = H.labels || [H.label];
  for (let s = sMin + ROADS.labelEvery / 2, k = 0; s < sMax; s += ROADS.labelEvery, k += 1) {
    if (SERVICE_W > 0) labels.push({ p: fr.toWorld(s, tS + SERVICE_W / 2), text: ROADS.service.label, size: 1.9 });
    labels.push({ p: fr.toWorld(s, tH + H.shoulder + H.lane * (Math.floor(H.lanesPerSide / 2) - 0.5)), text: names[k % names.length], size: 3.2 });
    labels.push({ p: fr.toWorld(s + ROADS.labelEvery / 2, tMed + H.median + H.lane * (Math.floor(H.lanesPerSide / 2) + 0.5)), text: names[(k + 1) % names.length], size: 3.2 });
  }

  /* Tree line on the far side of the highway. */
  const far = [];
  const frng = mulberry32(99);
  for (let s = sMin; s <= sMax; s += 3.2) {
    const t = tH + HW_W + 2 + frng() * (SCENERY.farRow - 3);
    if (frng() < 0.8) far.push({ x: s + (frng() - 0.5) * 2, y: t, r: 1.6 + frng() * 1.6, c: Math.floor(frng() * TREE_GREENS.length) });
  }

  return (
    <g style={{ pointerEvents: 'none' }}>
      <g transform={`matrix(${fr.ux} ${fr.uy} ${fr.nx} ${fr.ny} ${fr.mx} ${fr.my})`}>
        {SERVICE_W > 0 && (
          <>
            {/* service road */}
            <rect x={sMin} y={tS} width={L} height={SERVICE_W} fill={ROADS.asphalt} />
            {hline(tS + 0.3)}
            {hline(tSep - 0.3)}
            {sLaneDashes.map((y) => hline(y, { strokeDasharray: '3 3' }))}
          </>
        )}
        {ROADS.separator > 0 && (
          <>
            {/* separator */}
            <rect x={sMin} y={tSep} width={L} height={ROADS.separator} fill={ROADS.green} />
            <line x1={sMin} y1={tSep} x2={sMax} y2={tSep} stroke={ROADS.kerb} strokeWidth={0.35} />
          </>
        )}
        <line x1={sMin} y1={tH} x2={sMax} y2={tH} stroke={ROADS.kerb} strokeWidth={0.5} />

        {/* highway */}
        <rect x={sMin} y={tH} width={L} height={HW_W} fill={ROADS.asphalt} />
        <rect x={sMin} y={tH} width={L} height={H.shoulder} fill={ROADS.shoulderFill} />
        <rect x={sMin} y={tH + HW_W - H.shoulder} width={L} height={H.shoulder} fill={ROADS.shoulderFill} />
        <rect x={sMin} y={tMed} width={L} height={H.median} fill={ROADS.green} />
        <line x1={sMin} y1={tMed} x2={sMax} y2={tMed} stroke={ROADS.kerb} strokeWidth={0.35} />
        <line x1={sMin} y1={tMed + H.median} x2={sMax} y2={tMed + H.median} stroke={ROADS.kerb} strokeWidth={0.35} />
        {hline(tH + H.shoulder)}
        {hline(tH + HW_W - H.shoulder)}
        {hLaneDashes.map((y) => hline(y, { strokeDasharray: '5 6' }))}
        <line x1={sMin} y1={tH + HW_W} x2={sMax} y2={tH + HW_W} stroke={ROADS.kerb} strokeWidth={0.5} />

        <rect x={sMin} y={tH + HW_W} width={L} height={SCENERY.farRow} fill={SCENERY.grass} />
        <TreeLayer trees={shrubs} />
        <TreeLayer trees={far} />
      </g>

      {labels.map(({ p: [x, y], text, size }, i) => (
        <text
          key={`rl${i}`} x={x} y={y} dy="0.35em" textAnchor="middle"
          transform={`rotate(${ang} ${x} ${y})`}
          fontFamily={MAPFONT} fontSize={size} fontWeight="700" letterSpacing={1}
          fill={ROADS.line} opacity={0.8}
        >
          {text}
        </text>
      ))}
    </g>
  );
}

/* ════════════════════════════════════════════════════════════════════ */

export default function PlanContent({
  layout, selected, matches, status, showNumbers, showStatus, hover, setHover, onPick,
  categories, showCategory,
}) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const stateOf = (name) => STATUS[statusKeyOf((status || {})[name])];

  const catOf = (f) => {
    if (!showCategory) return null;
    return categoryFill(categories, f.name)
      || categoryFill({ [f.name]: readCategory(f) }, f.name);
  };

  const layoutBoundary = layout.layoutBoundary;
  const hasBoundary = layoutBoundary && layoutBoundary.length > 2;

  const groundPath = React.useMemo(() => (
    hasBoundary ? pathWithHoles(layoutBoundary) : null
  ), [layoutBoundary, hasBoundary]);

  /* Image strip + service road + highway on the plot-1 side. Nothing
     else is drawn outside the layout, so your base map shows through. */
  const stripData = React.useMemo(() => {
    if (!hasBoundary) return null;
    const fr = roadFrame(layoutBoundary, layout.plots);
    if (!fr) return null;
    return { fr, strip: buildStrip(fr, layoutBoundary, layout.plots) };
  }, [layoutBoundary, hasBoundary, layout.plots]);

  /* Roads don't change on hover, so they are built once. */
  const sideRoadsEl = React.useMemo(() => (
    stripData ? (
      <SideRoads
        fr={stripData.fr}
        sMin={stripData.strip.sMin - ROADS.span}
        sMax={stripData.strip.sMax + ROADS.span}
      />
    ) : null
  ), [stripData]);

  /* Features that get an image, with the oriented box it is laid in. */
  const featureImages = React.useMemo(() => (
    (layout.features || [])
      .filter((f) => f.kind !== 'plot' && f.pts && f.pts.length > 2 && imageFor(f))
      .map((f) => ({ f, src: imageFor(f), ob: orientedBox(f.pts) }))
      .filter((x) => x.ob)
  ), [layout.features]);
  const hasImage = React.useMemo(
    () => new Set(featureImages.map((x) => x.f.i)),
    [featureImages],
  );

  /* Drawn trees only in open spaces that have no image. */
  const parkTreesEl = React.useMemo(() => {
    const all = [];
    (layout.features || []).forEach((f) => {
      if (!TREE_KINDS.has(f.kind) || hasImage.has(f.i) || !f.pts || f.pts.length < 3) return;
      const holes = f.holes || [];
      const rng = mulberry32(hashStr(f.i));
      const [x0, y0, x1, y1] = bboxOf(f.pts);
      const S = 3.6;
      for (let y = y0; y <= y1; y += S) {
        for (let x = x0; x <= x1; x += S) {
          const px = x + (rng() - 0.5) * S * 0.85;
          const py = y + (rng() - 0.5) * S * 0.85;
          const r = 1.5 + rng() * 1.2;
          const c = Math.floor(rng() * TREE_GREENS.length);
          if (!inRing(px, py, f.pts) || edgeDist(px, py, f.pts) < r * 0.9) continue;
          if (holes.some((h) => inRing(px, py, h) || edgeDist(px, py, h) < r)) continue;
          all.push({ x: px, y: py, r, c });
        }
      }
    });
    return <TreeLayer trees={all} />;
  }, [layout.features, hasImage]);

  /* Road markings for every road: the dashed centre line, plus zebra
     crossings on a main road just before and after each side lane
     (gulli) that joins it. */
  /* Entrance gates, drawn as 3D illustrations. */
  const gates = React.useMemo(() => (
    (layout.features || [])
      .filter((f) => isGate(f) && f.pts && f.pts.length > 2)
      .map((f) => ({ f, ob: orientedBox(f.pts) }))
      .filter((x) => x.ob && x.ob.len > 0 && x.ob.wid > 0)
  ), [layout.features]);

  const roadLines = React.useMemo(() => {
    const roads = (layout.features || [])
      .filter((f) => f.kind === 'road' && !isGate(f) && f.pts && f.pts.length > 2)
      .map((f) => {
        const ob = orientedBox(f.pts);
        if (!ob || ob.wid <= 0) return null;
        const a = (ob.ang * Math.PI) / 180;
        return { f, ob, ux: Math.cos(a), uy: Math.sin(a) };
      })
      .filter(Boolean);

    /* Remove [g0, g1] from a list of [s0, s1] ranges. */
    const cutOut = (ranges, g0, g1) => ranges.flatMap(([s0, s1]) => {
      if (g1 <= s0 || g0 >= s1) return [[s0, s1]];
      const out = [];
      if (g0 > s0) out.push([s0, g0]);
      if (g1 < s1) out.push([g1, s1]);
      return out;
    });

    return roads.map((R) => {
      const { f, ob, ux, uy } = R;
      const half = ob.len / 2;
      const along = ([x, y]) => (x - ob.cx) * ux + (y - ob.cy) * uy;

      /* ── Zebra crossings ─────────────────────────────────────────
         A side lane is a shorter road, roughly at right angles to this
         one, touching it. One crossing on each side of its mouth. */
      const crossAt = [];
      roads.forEach((S) => {
        if (S === R || S.ob.len >= ob.len) return;
        const dot = Math.abs(ux * S.ux + uy * S.uy);
        if (dot > ZEBRA.maxDot) return;                      // not across this road
        const touches = S.f.pts.some(([x, y]) => (
          inRing(x, y, f.pts) || edgeDist(x, y, f.pts) < ZEBRA.touchTol
        ));
        if (!touches) return;
        const mid = along([S.ob.cx, S.ob.cy]);
        const off = S.ob.wid / 2 + ZEBRA.offset + ZEBRA.barLen / 2;
        [mid - off, mid + off].forEach((s) => {
          if (Math.abs(s) > half - ZEBRA.barLen) return;     // past the road's end
          if (crossAt.some((c) => Math.abs(c - s) < ZEBRA.barLen * 1.5)) return;
          crossAt.push(s);
        });
      });

      /* Bars of every crossing, in this road's own frame
         (u along the road, v across it). */
      const bars = [];
      const usable = ob.wid - 2 * ZEBRA.margin;
      const step = ZEBRA.bar + ZEBRA.gap;
      const count = Math.max(0, Math.floor((usable + ZEBRA.gap) / step));
      const v0 = -(count * step - ZEBRA.gap) / 2;
      crossAt.forEach((s) => {
        for (let k = 0; k < count; k += 1) {
          bars.push({ u: s - ZEBRA.barLen / 2, v: v0 + k * step });
        }
      });

      /* ── Centre dashes ───────────────────────────────────────────
         Long, thin roads only. Gaps where the road name sits and
         around each crossing, so nothing overlaps. */
      let segs = [];
      if (ob.len >= ob.wid * 1.8) {
        let ranges = [[-half, half]];
        const label = (f.title || f.name || '').trim();
        if (label && f.lp) {
          const size = roadLabelSize(f);
          const halfGap = labelWidth(label, size) / 2 + size * DASH_GAP_PAD;
          const at = along(f.lp);
          ranges = cutOut(ranges, at - halfGap, at + halfGap);
        }
        crossAt.forEach((s) => {
          const g = ZEBRA.barLen / 2 + ZEBRA.dashClear;
          ranges = cutOut(ranges, s - g, s + g);
        });
        segs = ranges
          .filter(([s0, s1]) => s1 - s0 > 1)
          .map(([s0, s1]) => ({
            x1: ob.cx + ux * s0, y1: ob.cy + uy * s0,
            x2: ob.cx + ux * s1, y2: ob.cy + uy * s1,
          }));
      }

      if (!segs.length && !bars.length) return null;
      return {
        i: f.i,
        d: pathWithHoles(f.pts, f.holes),
        segs,
        bars,
        frame: `translate(${ob.cx} ${ob.cy}) rotate(${ob.ang})`,
      };
    }).filter(Boolean);
  }, [layout.features]);

  const plotAngles = React.useMemo(() => {
    const m = new Map();
    (layout.plots || []).forEach((f) => m.set(f.i, plotAngle(f.pts)));
    return m;
  }, [layout.plots]);

  const toneMap = React.useMemo(
    () => alternateTones(layout.plots || []),
    [layout.plots],
  );
  const toneIdx = (f) => toneMap.get(f.i) || 0;

  /* ── SURROUNDING PICTURE ─────────────────────────────────────────────
     Underneath everything, cut away along the layout boundary. While the
     align panel is open it is shown over the layout instead, half
     see-through, so it can be lined up. */
  const [placement, setPlacement] = React.useState(SURROUND.placement);
  /* starts at 0: the map looks exactly as normal until you raise the
     see-through slider to line the picture up */
  const [panelOpacity, setPanelOpacity] = React.useState(0);
  const [crop, setCrop] = React.useState(SURROUND.crop);
  const surroundOn = SURROUND.enabled && !!SURROUND.src;

  /* The picture's crop shape and the "outside the layout" shape, shared
     by the normal picture and the measuring overlay. */
  const surroundClip = React.useMemo(() => {
    if (!surroundOn) return null;
    const { top, left, right, bottomLeft, bottomRight } = crop;
    const cropId = `${uid}-crop`;
    const outId = `${uid}-outside`;
    /* Outside of the layout: a huge rectangle with the boundary punched
       out of it (even-odd). */
    let outsideD = null;
    if (hasBoundary) {
      const [x0, y0, x1, y1] = bboxOf(layoutBoundary);
      const M = Math.max(x1 - x0, y1 - y0) * 4 + 2000;
      outsideD = `M${x0 - M} ${y0 - M}H${x1 + M}V${y1 + M}H${x0 - M}Z ${pathWithHoles(layoutBoundary)}`;
    }
    return {
      cropId,
      outId: outsideD ? outId : null,
      defs: (
        <defs>
          <clipPath id={cropId}>
            <polygon points={`${left},${top} ${1 - right},${top} ${1 - right},${bottomRight} ${left},${bottomLeft}`} />
          </clipPath>
          {outsideD && (
            <clipPath id={outId}>
              <path d={outsideD} clipRule="evenodd" />
            </clipPath>
          )}
        </defs>
      ),
    };
  }, [surroundOn, uid, hasBoundary, layoutBoundary, crop]);

  const pictureOf = (clip) => (
    <image
      href={SURROUND.src}
      x={0} y={0} width={1} height={1}
      preserveAspectRatio="none"
      imageRendering="optimizeQuality"
      transform={placementTransform(placement)}
      clipPath={`url(#${clip.cropId})`}
    />
  );

  /* The picture exactly as it normally shows: underneath everything,
     cut away inside the layout boundary. Drawn the same while measuring. */
  const surroundEl2 = React.useMemo(() => {
    if (!surroundClip) return null;
    return (
      <g style={{ pointerEvents: 'none' }}>
        {surroundClip.defs}
        <g clipPath={surroundClip.outId ? `url(#${surroundClip.outId})` : undefined}>
          {pictureOf(surroundClip)}
        </g>
      </g>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surroundClip, placement]);

  /* Measuring only: the whole picture laid OVER the layout (see-through
     slider), with your real plots in red on top to line it up against. */
  const alignOverlayEl = React.useMemo(() => {
    if (!surroundClip || !SURROUND.adjust) return null;
    return (
      <g style={{ pointerEvents: 'none' }}>
        {panelOpacity > 0 && <g opacity={panelOpacity}>{pictureOf(surroundClip)}</g>}
        <g fill="none" stroke="#E53935" strokeWidth={0.35} strokeLinejoin="round">
          {(layout.plots || []).map((f, i) => (
            f.pts && f.pts.length ? <path key={f.name || i} d={pathWithHoles(f.pts)} /> : null
          ))}
          {hasBoundary && (
            <path d={pathWithHoles(layoutBoundary)} strokeWidth={0.6} strokeDasharray="2 1.2" />
          )}
        </g>
      </g>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surroundClip, placement, panelOpacity, layout.plots, hasBoundary, layoutBoundary]);

  /* ── PERFORMANCE ───────────────────────────────────────────────────
     Hovering a plot re-renders this component. Everything below that
     does not depend on hover is built once and cached (useMemo), so a
     hover only redraws the small hover outline — not every plot, label,
     image and road marking.

     The click/hover handlers are read through refs, so a parent that
     passes new functions on every render doesn't break the cache. */
  const setHoverRef = React.useRef(setHover);
  const onPickRef = React.useRef(onPick);
  setHoverRef.current = setHover;
  onPickRef.current = onPick;

  const defsEl = React.useMemo(() => (
    <defs>
      {roadLines.map((r) => (
        <clipPath key={`c${r.i}`} id={`${uid}-rc-${r.i}`}>
          <path d={r.d} fillRule="evenodd" />
        </clipPath>
      ))}
      {featureImages.map(({ f }) => (
        <clipPath key={`fc${f.i}`} id={`${uid}-fc-${f.i}`}>
          <path d={pathWithHoles(f.pts, f.holes)} fillRule="evenodd" />
        </clipPath>
      ))}
      {/* Where a gate's shadow may fall: roads and gate floors only. */}
      {gates.length > 0 && (
        <clipPath id={`${uid}-gate-ground`}>
          {(layout.features || [])
            .filter((f) => (f.kind === 'road' || isGate(f)) && f.pts && f.pts.length > 2)
            .map((f) => (
              <path key={`gg${f.i}`} d={pathWithHoles(f.pts, f.holes)} fillRule="evenodd" />
            ))}
        </clipPath>
      )}
    </defs>
  ), [roadLines, featureImages, gates, layout.features, uid]);

  /* Strip beside the layout: trees, village and garden, drawn in code. */
  const stripEl = React.useMemo(() => {
    if (!stripData) return null;
    const { fr, strip } = stripData;
    const stripClip = `${uid}-strip`;
    const stripH = ROADS.strip - strip.tTop;
    const sc = buildStripScenery(strip);
    return (
      <g transform={`matrix(${fr.ux} ${fr.uy} ${fr.nx} ${fr.ny} ${fr.mx} ${fr.my})`} style={{ pointerEvents: 'none' }}>
        <defs>
          <clipPath id={stripClip}>
            <path d={ringPath(strip.poly)} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${stripClip})`}>
          <rect x={strip.sMin} y={strip.tTop} width={strip.sMax - strip.sMin} height={stripH} fill={SCENERY.grass} />
          {/* light grass patches */}
          <path fill={SCENERY.grassLight} opacity={0.45}
            d={circlesPath(Array.from({ length: Math.ceil((strip.sMax - strip.sMin) / 14) }, (_, k) => ({
              x: strip.sMin + k * 14 + 5, y: strip.tTop + ((k * 7) % Math.max(1, stripH)), r: 6 + (k % 3) * 2,
            })))} />
          {/* gardens: lawn, winding path, pavilion */}
          {sc.gardens.map((g, k) => (
            <g key={`gd${k}`}>
              <rect x={g.s0} y={strip.tTop} width={g.s1 - g.s0} height={stripH} fill={SCENERY.lawn} />
              {Array.from({ length: Math.ceil((g.s1 - g.s0) / 4) }, (_, j) => (
                j % 2 ? <rect key={j} x={g.s0 + j * 4} y={strip.tTop} width={4} height={stripH} fill={SCENERY.lawnStripe} opacity={0.5} /> : null
              ))}
              <path d={g.path} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth={3.2} strokeLinecap="round"
                transform="translate(0.4 0.6)" />
              <path d={g.path} fill="none" stroke={SCENERY.path} strokeWidth={2.6} strokeLinecap="round" />
              <circle cx={g.pavilion[0] + 0.6} cy={g.pavilion[1] + 0.8} r={g.pr} fill="#000" opacity={0.25} />
              <circle cx={g.pavilion[0]} cy={g.pavilion[1]} r={g.pr} fill={SCENERY.path} stroke="#B9AE98" strokeWidth={0.3} />
              <path d={`M${g.pavilion[0] - g.pr * 0.7} ${g.pavilion[1]} L${g.pavilion[0]} ${g.pavilion[1] - g.pr * 0.8} L${g.pavilion[0] + g.pr * 0.7} ${g.pavilion[1]} Z`}
                fill="#B5653A" />
            </g>
          ))}
          {sc.houses.map((h, k) => <House key={`h${k}`} h={h} />)}
          <TreeLayer trees={sc.trees} />
        </g>
        {/* boundary wall on the layout side, kerb on the highway side */}
        <path d={ringPath(strip.poly)} fill="none" stroke={SCENERY.wall} strokeWidth={0.45} />
      </g>
    );
  }, [stripData, uid]);

  /* Band of trees around the rest of the layout (not on the highway side). */
  const surroundEl = React.useMemo(() => {
    if (!hasBoundary || !SCENERY.surround) return null;
    const band = SCENERY.surround;
    const [x0, y0, x1, y1] = bboxOf(layoutBoundary);
    const rng = mulberry32(7);
    const S = SCENERY.treeSpacing;
    const [r0, r1] = SCENERY.treeR;
    const fr = stripData && stripData.fr;
    const strip = stripData && stripData.strip;
    const trees = [];
    for (let y = y0 - band; y <= y1 + band; y += S) {
      for (let x = x0 - band; x <= x1 + band; x += S) {
        const px = x + (rng() - 0.5) * S * 0.9;
        const py = y + (rng() - 0.5) * S * 0.9;
        const roll = rng(), rr = rng(), c = Math.floor(rng() * TREE_GREENS.length);
        const d = treeDensity(px, py);
        if (roll > 0.3 + d * 0.7) continue;
        const r = r0 + (r1 - r0) * Math.min(1, 0.4 * rr + 0.6 * d);
        if (inRing(px, py, layoutBoundary)) continue;
        const e = edgeDist(px, py, layoutBoundary);
        if (e < r + 1 || e > band) continue;
        if (fr) {
          const [ls, lt] = fr.toLocal([px, py]);
          // keep off the strip, the highway and its far tree line
          if (lt > strip.tTop - r && ls > strip.sMin - ROADS.span && ls < strip.sMax + ROADS.span) continue;
        }
        trees.push({ x: px, y: py, r, c });
      }
    }
    return <TreeLayer trees={trees} />;
  }, [hasBoundary, layoutBoundary, stripData]);

  const groundEl = React.useMemo(() => (
    groundPath ? (
      <path
        d={groundPath}
        fill={KIND.road.fill}
        fillRule="evenodd"
        stroke={SITE_KERB.color}
        strokeWidth={SURROUND.enabled ? SURROUND.kerb : SITE_KERB.width}
        strokeLinejoin="round"
        style={{ pointerEvents: 'none' }}
      />
    ) : null
  ), [groundPath]);

  /* Plots and other features. Hover is drawn separately, so this layer
     does not change when the mouse moves. */
  const shapesEl = React.useMemo(() => (
    <g>
      {layout.sorted.map((f) => {
        const k = KIND[f.kind];
        const isPlot = f.kind === 'plot';
        const isSel = isPlot && selected === f.name;
        const dim = isPlot && matches && !matches.has(f.name);

        let fill = k.fill;
        if (isPlot) {
          const st = stateOf(f.name);
          fill = catOf(f) || (showStatus && st.fill) || PLOT_TONES[toneIdx(f)];
        }
        if (isSel) fill = SOCKET_FILL;

        return (
          <path
            key={f.i}
            data-plot={isPlot ? f.name : undefined}
            d={pathWithHoles(f.pts, f.holes)}
            fill={fill}
            fillRule="evenodd"
            stroke={isSel ? '#E9C6F2' : k.stroke}
            strokeWidth={isSel ? SEL_STROKE : PLOT_STROKE}
            fillOpacity={dim ? DIM_FILL : (isPlot ? 1 : 0.92)}
            strokeOpacity={dim ? DIM_EDGE : 1}
            onMouseEnter={isPlot ? () => setHoverRef.current && setHoverRef.current(f.name) : undefined}
            onClick={isPlot ? () => onPickRef.current && onPickRef.current(f.name) : undefined}
            style={{ cursor: isPlot ? 'pointer' : 'default' }}
          />
        );
      })}
    </g>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [layout.sorted, selected, matches, status, showStatus, categories, showCategory, toneMap]);

  /* Open space / amenity artwork: static, cropped to each feature's exact
     shape. Its "raised" look is a plain offset shadow (no blur filter). */
  const imagesEl = React.useMemo(() => (
    <g style={{ pointerEvents: 'none' }}>
      {featureImages.map(({ f, src, ob }) => {
        const ang = foldAngle(ob.ang);
        const d = pathWithHoles(f.pts, f.holes);
        return (
          <g key={`fi${f.i}`}>
            <path d={d} fillRule="evenodd" fill="#000" opacity={RAISE.shadow.opacity * 0.6}
              transform={`translate(${RAISE.shadow.dx} ${RAISE.shadow.dy})`} />
            <g clipPath={`url(#${uid}-fc-${f.i})`}>
              <path d={d} fill={KIND[f.kind] ? KIND[f.kind].fill : '#6E9A45'} fillRule="evenodd" />
              <image
                href={src}
                x={(-ob.len * RAISE.bleed) / 2} y={(-ob.wid * RAISE.bleed) / 2}
                width={ob.len * RAISE.bleed} height={ob.wid * RAISE.bleed}
                preserveAspectRatio="xMidYMid slice"
                imageRendering="optimizeQuality"
                transform={`translate(${ob.cx} ${ob.cy}) rotate(${ang})`}
              />
            </g>
            <path d={d} fill="none" fillRule="evenodd" stroke="rgba(0,0,0,0.35)" strokeWidth={0.25} />
          </g>
        );
      })}
    </g>
  ), [featureImages, uid]);

  const roadMarksEl = React.useMemo(() => (
    <g style={{ pointerEvents: 'none' }}>
      {roadLines.map((r) => (
        <g key={`rd${r.i}`} clipPath={`url(#${uid}-rc-${r.i})`}>
          {r.segs.map((sg, k) => (
            <line
              key={`d${k}`}
              x1={sg.x1} y1={sg.y1} x2={sg.x2} y2={sg.y2}
              stroke={ROAD_DASH.color}
              strokeWidth={ROAD_DASH.width}
              strokeDasharray={ROAD_DASH.dash}
              strokeOpacity={ROAD_DASH.opacity}
            />
          ))}
          {r.bars.length > 0 && (
            <g transform={r.frame} fill={ZEBRA.color} fillOpacity={ZEBRA.opacity}>
              {r.bars.map((b, k) => (
                <rect key={`z${k}`} x={b.u} y={b.v} width={ZEBRA.barLen} height={ZEBRA.bar} rx={0.08} />
              ))}
            </g>
          )}
        </g>
      ))}
    </g>
  ), [roadLines, uid]);

  const numbersEl = React.useMemo(() => (
    showNumbers ? (
      <g style={{ pointerEvents: 'none' }}>
        {layout.plots.map((f) => {
          if (f.name === selected) return null;
          const dim = matches && !matches.has(f.name);
          const size = fittedNumberSize(f, 3.2);
          if (size < 0.85) return null;
          const st = !catOf(f) && showStatus ? stateOf(f.name) : null;
          let ink;
          if (st && st.fill) ink = st.ink;
          else if (catOf(f)) ink = '#1A1208';
          else ink = PLOT_INKS[toneIdx(f)];
          const [x, y] = f.lp;
          const ang = plotAngles.get(f.i) || 0;
          return (
            <text
              key={`n${f.i}`} x={x} y={y} textAnchor="middle" dy="0.35em"
              transform={`rotate(${ang} ${x} ${y})`}
              fontFamily={MAPFONT} fontSize={size} fontWeight="600" fill={ink}
              fillOpacity={dim ? DIM_INK : 1}
            >
              {f.name}
            </text>
          );
        })}
      </g>
    ) : null
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [showNumbers, layout.plots, selected, matches, status, showStatus, categories, showCategory, toneMap, plotAngles]);

  const labelsEl = React.useMemo(() => (
    <g style={{ pointerEvents: 'none' }}>
      {layout.features.map((f) => {
        if (f.kind === 'plot') return null;
        if (isGate(f)) return null;          // the gate is drawn on its own
        const label = (f.title || f.name || '').trim();
        if (!label) return null;

        const isRoad = f.kind === 'road';
        /* Same sizes the road dashes use to leave their gap. */
        const size = isRoad ? roadLabelSize(f) : areaLabelSize(f);
        if (size < 0.7) return null;

        const ink = KIND[f.kind].ink;
        const [x, y] = f.lp;

        return (
          <g
            key={`l${f.i}`} paintOrder="stroke"
            stroke="rgba(0,0,0,0.45)" strokeWidth={size * 0.028}
            transform={`rotate(${f.angle} ${x} ${y})`}
          >
            <text
              x={x} y={isRoad ? y : y - size * 0.4} textAnchor="middle" dy="0.35em"
              fontFamily={isRoad ? MAPFONT : SANS} fontSize={size}
              letterSpacing={isRoad ? 0 : 0.5} fill={ink} fontWeight="600"
            >
              {label}
            </text>
            {!isRoad && f.area > 200 && (
              <text
                x={x} y={y + size * 0.85} textAnchor="middle" dy="0.35em"
                fontFamily={MONO} fontSize={size * 0.62} fill={ink} opacity="0.85"
              >
                {fmtArea(f.area)} m²
              </text>
            )}
          </g>
        );
      })}
    </g>
  ), [layout.features]);

  const gatesEl = React.useMemo(() => (
    gates.map(({ f, ob }) => (
      <GateIllustration key={`gate${f.i}`} f={f} ob={ob} uid={uid} groundClip={`${uid}-gate-ground`} />
    ))
  ), [gates, uid]);

  /* The only part that changes on hover. The glow is a wide, faint
     stroke under the border (no blur filter), so it stays crisp. */
  const hoverPlot = hover && hover !== selected
    ? (layout.plots || []).find((p) => p.name === hover)
    : null;
  const hoverD = hoverPlot ? pathWithHoles(hoverPlot.pts, hoverPlot.holes) : null;

  return (
    <g
      onMouseLeave={() => setHoverRef.current && setHoverRef.current(null)}
      /* Draw vector edges and text at full precision, so they are redrawn
         sharp at every zoom instead of being smoothed or hinted. */
      shapeRendering="geometricPrecision"
      textRendering="geometricPrecision"
    >
      {defsEl}
      {surroundOn && SURROUND.adjust && (
        <AlignPanel
          value={placement}
          auto={SURROUND.placement}
          crop={crop}
          autoCrop={SURROUND.crop}
          opacity={panelOpacity}
          onChange={setPlacement}
          onCrop={setCrop}
          onOpacity={setPanelOpacity}
          onReset={() => setPlacement(SURROUND.placement)}
        />
      )}
      {surroundOn ? surroundEl2 : (
        <>
          {surroundEl}
          {sideRoadsEl}
          {stripEl}
        </>
      )}
      {groundEl}
      {shapesEl}
      {imagesEl}
      {roadMarksEl}
      {parkTreesEl}

      {hoverD && (
        <g style={{ pointerEvents: 'none' }}>
          <path d={hoverD} fill={HOVER_LIGHT.wash} fillOpacity={HOVER_LIGHT.washOpacity}
            fillRule="evenodd" stroke="none" />
          <path d={hoverD} fill="none" stroke={HOVER_LIGHT.glowColor}
            strokeWidth={HOVER_LIGHT.border + HOVER_LIGHT.glow * 2} strokeOpacity={0.35}
            strokeLinejoin="round" />
          <path d={hoverD} fill="none" stroke={HOVER_LIGHT.edge}
            strokeWidth={HOVER_LIGHT.border} strokeLinejoin="round" strokeLinecap="round" />
        </g>
      )}

      {numbersEl}
      {labelsEl}

      {/* Entrance gate(s), drawn last so they sit on top. */}
      {gatesEl}

      {/* Measuring only: picture + red plot lines over everything. */}
      {alignOverlayEl}
    </g>
  );
}