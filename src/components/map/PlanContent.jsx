import React from 'react';
import { pathWithHoles } from '../../lib/geometry';
import { fittedNumberSize } from '../../lib/labels';
import { STATUS, statusKeyOf } from '../../theme/status';
import {
  DIM_EDGE, DIM_FILL, DIM_INK,
  KIND, MAPFONT, MONO, SANS, PLOT_STROKE, SEL_STROKE, SOCKET_FILL,
  PLOT_TONES, PLOT_INKS,
} from '../../theme/tokens';
import { categoryFill, readCategory } from '../../config/plotCategories';

/* Plots alternate dark terracotta / light sand by ADJACENCY (see
   alternateTones below): any two plots that share a side get opposite
   tones, so it reads one dark, one light, one dark, as in the reference
   render. A sale or category colour still overrides this when its switch
   is on.

   Roads, open spaces and amenities come from KIND, not from here.
   To recolour plots, edit PLOT_TONES in tokens.js. */

const ROAD_FONT_BOOST = 2;

/* ── ALTERNATING PLOT TONES ──────────────────────────────────────────
   Two plots are neighbours when they share a side (collinear edges that
   overlap by at least `minShare` metres). Corner-only contact does not
   count, so a two-column block comes out as a checkerboard.
   Neighbours get opposite tones (0 = dark, 1 = light).
   Returns Map<plot.i, 0 | 1>. */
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

/* Length over which segment b lies along segment a (0 if not collinear). */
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
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    (p.pts || []).forEach(([x, y]) => {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    });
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

  // Walk in plot-number order so the result is stable between loads.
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

/* ── PLOT NUMBER ORIENTATION ─────────────────────────────────────────
   Orientation of a plot, in degrees, for SVG rotate().
   Sweeps the polygon through 0–89° and keeps the angle where its
   bounding box is tightest, which is the plot's own "grain". Rounded
   corners don't confuse it, unlike a longest-edge approach. The text
   runs along the plot's longer side and is folded into (-90, 90] so
   a number is never upside-down. */
function plotAngle(pts) {
  if (!pts || pts.length < 3) return 0;
  let best = 0, bestArea = Infinity, bestW = 0, bestH = 0;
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
    const w = maxU - minU, h = maxV - minV;
    if (w * h < bestArea) { bestArea = w * h; best = a; bestW = w; bestH = h; }
  }
  // Text runs along the longer side. Change `>=` to `<` to run across the short side.
  let ang = bestW >= bestH ? best : best + 90;
  while (ang > 90) ang -= 180;
  while (ang <= -90) ang += 180;
  return ang;
}

export default function PlanContent({
  layout, selected, matches, status, showNumbers, showStatus, hover, setHover, onPick,
  categories, showCategory,
}) {
  /* One reading of a plot's status, shared by the shape and its number:
     they have to agree, or a plot ends up with dark ink on a red fill.

     `status` is undefined for the first frames, before the Firestore
     read lands, so it is guarded here rather than indexed raw. */
  const stateOf = (name) => STATUS[statusKeyOf((status || {})[name])];

  /* The plot's category colour, only while the Category switch is on.
     null when the plot has no (known) category, so it falls through to
     the status colour or the terracotta / sand drawing tone. */
  const catOf = (f) => {
    if (!showCategory) return null;
    return categoryFill(categories, f.name)
      || categoryFill({ [f.name]: readCategory(f) }, f.name);
  };

  /* ── THE LAYOUT BOUNDARY ───────────────────────────────────────────
     The outer edge of the whole site, already a ring of [x, y] points
     in drawing-space metres. The ground is drawn from this ring ONLY,
     in the road colour, so the space between plots reads as road, as in
     the reference render. A project with no layoutBoundary gets no
     background. Drawn first, so it sits under the whole layout. */
  const layoutBoundary = layout.layoutBoundary;

  const groundPath = React.useMemo(() => (
    layoutBoundary && layoutBoundary.length > 2
      ? pathWithHoles(layoutBoundary)
      : null
  ), [layoutBoundary]);

  /* Each plot's angle, worked out once per layout rather than on every
     hover/selection re-render. Keyed by f.i, the same key the plots use. */
  const plotAngles = React.useMemo(() => {
    const m = new Map();
    (layout.plots || []).forEach((f) => m.set(f.i, plotAngle(f.pts)));
    return m;
  }, [layout.plots]);

  /* Dark/light per plot, alternating with its neighbours. */
  const toneMap = React.useMemo(
    () => alternateTones(layout.plots || []),
    [layout.plots],
  );
  const toneIdx = (f) => toneMap.get(f.i) || 0;

  return (
    <g>
      {groundPath && (
        <path
          d={groundPath}
          fill={KIND.road.fill}
          fillOpacity={1}
          fillRule="evenodd"
          stroke="none"
          style={{ pointerEvents: 'none' }}
        />
      )}

      {layout.sorted.map((f) => {
        const k = KIND[f.kind];
        const isPlot = f.kind === 'plot';
        const isSel = isPlot && selected === f.name;
        const dim = isPlot && matches && !matches.has(f.name);

        let fill = k.fill;
        if (isPlot) {
          /* Priority: category colour (switch on) → sale colour (switch
             on) → alternating terracotta / sand tone. */
          const st = stateOf(f.name);
          fill = catOf(f) || (showStatus && st.fill) || PLOT_TONES[toneIdx(f)];
        }
        if (isSel) fill = SOCKET_FILL;   // the raised copy carries the real colour

        return (
          <path
            key={f.i}
            data-plot={isPlot ? f.name : undefined}
            d={pathWithHoles(f.pts, f.holes)}
            fill={fill}
            fillRule="evenodd"
            stroke={isSel ? '#E9C6F2' : k.stroke}
            strokeWidth={isSel ? SEL_STROKE : PLOT_STROKE}
            /* Plots are fully opaque so the sampled colours show true
               over the dark road ground; other kinds keep 0.92. */
            fillOpacity={dim ? DIM_FILL : (isPlot ? 1 : 0.92)}
            strokeOpacity={dim ? DIM_EDGE : 1}
            opacity={hover === f.name && isPlot ? 0.85 : 1}
            onMouseEnter={() => isPlot && setHover(f.name)}
            onClick={() => isPlot && onPick(f.name)}
            style={{ cursor: isPlot ? 'pointer' : 'default' }}
          />
        );
      })}

      {showNumbers && layout.plots.map((f) => {
        if (f.name === selected) return null;
        const dim = matches && !matches.has(f.name);
        const size = fittedNumberSize(f, 3.2);
        if (size < 0.85) return null;   // smaller than this is a smudge, not a number
        /* Number colour: with the status view on, whatever the status
           says is legible on its fill (dark on pale "available", white
           on red/blue). A category colour is light, so it takes dark
           ink. With neither on, the plot sits on terracotta / sand, so
           the number is white like the reference render. */
        const st = !catOf(f) && showStatus ? stateOf(f.name) : null;
        let ink;
        if (st && st.fill) ink = st.ink;
        else if (catOf(f)) ink = '#1A1208';
        else ink = PLOT_INKS[toneIdx(f)];
        const [x, y] = f.lp;
        const ang = plotAngles.get(f.i) || 0;   // number runs along the plot line
        return (
          <text
            key={`n${f.i}`} x={x} y={y} textAnchor="middle" dy="0.35em"
            transform={`rotate(${ang} ${x} ${y})`}
            fontFamily={MAPFONT} fontSize={size} fontWeight="600" fill={ink}
            fillOpacity={dim ? DIM_INK : 1}
            style={{ pointerEvents: 'none' }}
          >
            {f.name}
          </text>
        );
      })}

      {/* Roads, open spaces, amenities and utilities name themselves. A
          road polygon is long and thin, so its longest edge is the
          direction the name should run. */}
      {layout.features.map((f) => {
        if (f.kind === 'plot') return null;
        const label = (f.title || f.name || '').trim();
        if (!label) return null;

        const isRoad = f.kind === 'road';
        const baseSize = Math.min(Math.max(f.ir * (isRoad ? 0.55 : 0.9), 1.2), isRoad ? 2.8 : 3.8);
        const size = isRoad ? baseSize + ROAD_FONT_BOOST : baseSize;
        if (size < 1.2) return null;

        const ink = KIND[f.kind].ink;
        const [x, y] = f.lp;

        return (
          <g
            key={`l${f.i}`} style={{ pointerEvents: 'none' }} paintOrder="stroke"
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
                {Math.round(f.area).toLocaleString('en-IN')} m²
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}