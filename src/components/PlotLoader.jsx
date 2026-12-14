import React from 'react';

/* ── PLOT LOADER ─────────────────────────────────────────────────────
   Full-screen loader for the shared layout link. A small site plan
   draws itself: the boundary is surveyed, the road is laid, then the
   plots are marked out one by one in gold, and a location pin settles
   on one of them. Loops until the map is ready.

   Pure SVG + CSS: no images, no libraries, nothing to download. All
   motion stops for people who ask for reduced motion.

     <PlotLoader title="Opening layout" text="Checking your link" />
*/

const BG = '#1E1B17';
const GOLD = '#C9A876';
const GOLD_DEEP = '#A8875A';
const INK = '#E7E1D5';
const LINE = 'rgba(231, 225, 213, 0.28)';

/* plot grid: two rows either side of a road */
const COLS = 5;
const PW = 22; // plot width
const PH = 20; // plot height
const GAP = 3;
const X0 = 20;
const ROAD_Y = 66;
const ROW_Y = [20, 43, 86, 109]; // two rows above, two below the road

const PLOTS = [];
ROW_Y.forEach((y, r) => {
  for (let c = 0; c < COLS; c += 1) {
    PLOTS.push({
      x: X0 + c * (PW + GAP),
      y,
      // snake order, so they are marked out the way a surveyor walks
      order: r * COLS + (r % 2 ? COLS - 1 - c : c),
    });
  }
});

/* the plot the pin lands on */
const PIN = PLOTS.find((p) => p.order === 13);

const CSS = `
.pl-root {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 24px;
  background:
    radial-gradient(ellipse at 50% 42%, rgba(201,168,118,0.10), transparent 62%),
    ${BG};
  color: ${INK};
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  animation: plFade 360ms ease-out both;
}
.pl-card {
  display: grid;
  justify-items: center;
  gap: 22px;
  text-align: center;
}
.pl-svg { width: min(220px, 62vw); height: auto; overflow: visible; }

.pl-boundary {
  fill: none;
  stroke: ${GOLD};
  stroke-width: 1.4;
  stroke-linejoin: round;
  stroke-dasharray: 520;
  stroke-dashoffset: 520;
  animation: plDraw 3.2s cubic-bezier(.65,0,.35,1) infinite;
}
.pl-road {
  fill: rgba(231,225,213,0.07);
  transform-origin: 0 50%;
  transform-box: fill-box;
  animation: plRoad 3.2s ease-out infinite;
}
.pl-dash {
  stroke: ${LINE};
  stroke-width: 0.9;
  stroke-dasharray: 4 4;
  animation: plDashMove 1.2s linear infinite;
}
.pl-plot {
  fill: ${GOLD};
  fill-opacity: 0;
  stroke: ${LINE};
  stroke-width: 0.8;
  animation: plPlot 3.2s ease-in-out infinite;
}
.pl-pin { animation: plPin 3.2s cubic-bezier(.34,1.56,.64,1) infinite; transform-box: fill-box; transform-origin: 50% 100%; }
.pl-ring {
  fill: none;
  stroke: ${GOLD};
  stroke-width: 1;
  transform-box: fill-box;
  transform-origin: center;
  animation: plRing 3.2s ease-out infinite;
}

.pl-title {
  font-size: 18px;
  font-weight: 650;
  letter-spacing: 0.01em;
}
.pl-text {
  margin-top: 4px;
  font-size: 13.5px;
  opacity: 0.66;
}
.pl-dots { padding-left: 1.2em; } /* balances the dots so the title stays centred */
.pl-dots::after {
  content: '';
  display: inline-block;
  width: 1.2em;
  text-align: left;
  animation: plDots 1.4s steps(4, end) infinite;
}
.pl-bar {
  position: relative;
  width: 160px;
  height: 2px;
  border-radius: 2px;
  background: rgba(231,225,213,0.12);
  overflow: hidden;
}
.pl-bar::before {
  content: '';
  position: absolute;
  inset: 0;
  width: 40%;
  border-radius: inherit;
  background: linear-gradient(90deg, transparent, ${GOLD}, transparent);
  animation: plBar 1.4s ease-in-out infinite;
}

@keyframes plFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes plDraw {
  0%   { stroke-dashoffset: 520; opacity: 1; }
  30%  { stroke-dashoffset: 0; }
  88%  { stroke-dashoffset: 0; opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 0; }
}
@keyframes plRoad {
  0%, 18% { transform: scaleX(0); opacity: 0; }
  34%     { transform: scaleX(1); opacity: 1; }
  88%     { opacity: 1; }
  100%    { transform: scaleX(1); opacity: 0; }
}
@keyframes plDashMove { to { stroke-dashoffset: -8; } }
@keyframes plPlot {
  0%, 30% { fill-opacity: 0; }
  42%     { fill-opacity: 0.9; }
  55%     { fill-opacity: 0.32; }
  88%     { fill-opacity: 0.32; }
  100%    { fill-opacity: 0; }
}
@keyframes plPin {
  0%, 62% { transform: translateY(-26px) scale(0.6); opacity: 0; }
  72%     { transform: translateY(0) scale(1); opacity: 1; }
  88%     { transform: translateY(0) scale(1); opacity: 1; }
  100%    { transform: translateY(0) scale(1); opacity: 0; }
}
@keyframes plRing {
  0%, 70% { transform: scale(0.3); opacity: 0; }
  74%     { opacity: 0.9; }
  92%     { transform: scale(2.6); opacity: 0; }
  100%    { opacity: 0; }
}
@keyframes plDots {
  0%  { content: ''; }
  25% { content: '.'; }
  50% { content: '..'; }
  75% { content: '...'; }
}
@keyframes plBar {
  from { transform: translateX(-100%); }
  to   { transform: translateX(250%); }
}

@media (prefers-reduced-motion: reduce) {
  .pl-root, .pl-boundary, .pl-road, .pl-dash, .pl-plot, .pl-pin,
  .pl-ring, .pl-dots::after, .pl-bar::before { animation: none; }
  .pl-boundary { stroke-dashoffset: 0; }
  .pl-plot { fill-opacity: 0.32; }
  .pl-ring { opacity: 0; }
}
`;

export default function PlotLoader({
  title = 'Opening layout',
  text = 'Preparing your map',
}) {
  const right = X0 + COLS * (PW + GAP) - GAP;
  const bottom = ROW_Y[3] + PH;

  return (
    <div className="pl-root" role="status" aria-live="polite" aria-label={`${title}. ${text}`}>
      <style>{CSS}</style>
      <div className="pl-card">
        <svg className="pl-svg" viewBox="0 0 184 150" aria-hidden="true">
          {/* the road through the middle */}
          <rect className="pl-road" x={X0 - 6} y={ROAD_Y} width={right - X0 + 12} height={17} rx="2" />
          <line
            className="pl-dash"
            x1={X0 - 2}
            y1={ROAD_Y + 8.5}
            x2={right + 2}
            y2={ROAD_Y + 8.5}
          />

          {/* plots, marked out in snake order */}
          {PLOTS.map((p) => (
            <rect
              key={`${p.x}-${p.y}`}
              className="pl-plot"
              x={p.x}
              y={p.y}
              width={PW}
              height={PH}
              rx="1.5"
              style={{ animationDelay: `${p.order * 0.045}s` }}
            />
          ))}

          {/* site boundary, surveyed first */}
          <path
            className="pl-boundary"
            d={`M${X0 - 8} ${ROW_Y[0] - 8} H${right + 8} V${bottom + 8} H${X0 - 8} Z`}
          />

          {/* the pin settling on one plot */}
          {PIN && (
            <g>
              <circle className="pl-ring" cx={PIN.x + PW / 2} cy={PIN.y + PH / 2} r="6" />
              <g className="pl-pin">
                <path
                  d={`M${PIN.x + PW / 2} ${PIN.y + PH / 2 + 1}
                      c-5.5-6.5-8-10-8-13.5a8 8 0 0 1 16 0c0 3.5-2.5 7-8 13.5z`}
                  fill={GOLD}
                  stroke={GOLD_DEEP}
                  strokeWidth="0.8"
                />
                <circle cx={PIN.x + PW / 2} cy={PIN.y + PH / 2 - 12.5} r="2.8" fill={BG} />
              </g>
            </g>
          )}
        </svg>

        <div>
          <div className="pl-title">
            <span className="pl-dots">{title}</span>
          </div>
          <div className="pl-text">{text}</div>
        </div>

        <div className="pl-bar" />
      </div>
    </div>
  );
}