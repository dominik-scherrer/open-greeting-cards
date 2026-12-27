/* Generates the default inside pictures — engine/insides/<occasion>/<name>.svg.
 *
 *   node tools/make-insides.js
 *
 * The output is plain SVG: the engine, the editor and the build never know this
 * script exists. It is here because the detail these drawings want — forty leaves
 * on a wreath, a frost fern, three hundred stipple dots — is arithmetic, not
 * typing. Everything is seeded, so regenerating produces identical files.
 *
 * House rules for every piece:
 *   · viewBox 0 0 240 300, so they sit well in the card's inside panel
 *   · ink is currentColor, the occasion colour is var(--accent)
 *   · every animation is finite and fill-mode both — it must SETTLE, because the
 *     keepsake PDF is the settled frame (ADR-0016, ADR-0024)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'engine', 'insides');
const W = 240, H = 300;

// ------------------------------------------------------------------ helpers
function rng(seed) {                       // mulberry32 — same output every run
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r2 = (n) => Math.round(n * 100) / 100;
const pt = (x, y) => `${r2(x)} ${r2(y)}`;
const rad = (deg) => (deg * Math.PI) / 180;
const on = (cx, cy, ang, d) => [cx + Math.cos(rad(ang)) * d, cy + Math.sin(rad(ang)) * d];

function doc({ cls, title, css, body }) {
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="${cls}" role="img" aria-label="${title}">
<style>
.${cls}{color:#2c2723}
.${cls} .ln{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.${cls} .a{fill:var(--accent,#b4472f)}
.${cls} .as{stroke:var(--accent,#b4472f);fill:none;stroke-linecap:round}
.${cls} .pale{fill:#efe6d6}
.${cls} .mid{fill:#ded1ba}
${css}
</style>
${body}
</svg>
`;
}

/* One keyframe block plus the rule that uses it, for a set of indexed elements. */
function stagger(cls, sel, anim, { dur, ease = 'cubic-bezier(.2,.9,.3,1)', step, base = 0, n }) {
  let out = `.${cls} ${sel}{animation:${anim} ${dur}s ${ease} both}\n`;
  for (let i = 0; i < n; i++) out += `.${cls} ${sel}.i${i}{animation-delay:${r2(base + i * step)}s}\n`;
  return out;
}

const KF = {
  pop: `@keyframes gcPop{from{transform:scale(.1);opacity:0}70%{transform:scale(1.08);opacity:1}to{transform:scale(1);opacity:1}}`,
  fade: `@keyframes gcFade{from{opacity:0}to{opacity:1}}`,
  draw: (name, len) => `@keyframes ${name}{from{stroke-dashoffset:${len}}to{stroke-dashoffset:0}}`,
  rise: (from) => `@keyframes gcRise{from{transform:translateY(${from}px);opacity:0}25%{opacity:1}to{transform:translateY(0);opacity:1}}`,
  fall: (from) => `@keyframes gcFall{from{transform:translateY(${from}px);opacity:0}20%{opacity:1}to{transform:translateY(0);opacity:1}}`,
  grow: `@keyframes gcGrow{from{transform:scale(0);opacity:0}to{transform:scale(1);opacity:1}}`,
};
const BOX = (cls, sel) => `.${cls} ${sel}{transform-box:fill-box;transform-origin:50% 50%}\n`;

/* A CSS transform animation REPLACES an element's transform attribute, so an
   animated element may never carry one. Placement goes on an outer group, the
   animation on an inner one. Every moving part in this file uses this. */
function place(x, y, rot, cls, inner) {
  const t = `translate(${r2(x)} ${r2(y)})` + (rot ? ` rotate(${r2(rot)})` : '');
  return `<g transform="${t}"><g class="${cls}">${inner}</g></g>`;
}

// =========================================================== christmas · 1
function snowGlobe() {
  const cls = 'gc-globe', R = 84, cx = 120, cy = 126;
  const rnd = rng(11);
  const ground = (x) => cy + 44 - 7 * Math.cos((x - cx - 14) / 30);   // the drift the scene stands on

  // flakes spread evenly: a new one keeps its distance from the others and from the glass
  const flakes = [];
  for (let tries = 0; flakes.length < 46 && tries < 6000; tries++) {
    const [x, y] = on(cx, cy, rnd() * 360, Math.sqrt(rnd()) * (R - 9));
    if (y > ground(x) - 5) continue;
    if (x > cx - 2 && x < cx + 50 && y > cy - 14) continue;            // the house stays clear
    if (flakes.some((f) => Math.hypot(f.x - x, f.y - y) < 13)) continue;
    flakes.push({ x, y, r: 1.3 + rnd() * 1.3 });
  }
  /* Shaken up: every flake starts on the ground, is thrown up to somewhere else under the
     glass, and drifts down from there to where it stays. */
  let snow = '', css = '';
  flakes.forEach(({ x, y, r }, i) => {
    const gx = cx + (rnd() - 0.5) * 110;
    const [ux, uy] = on(cx, cy - 22, rnd() * 360, Math.sqrt(rnd()) * (R - 34));
    const v = (n) => r2(n) + 'px';
    snow += `<circle class="fl i${i}" cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}"/>`;
    css += `.${cls} .fl.i${i}{--gx:${v(gx - x)};--gy:${v(ground(gx) - y)};--ux:${v(ux - x)};--uy:${v(Math.min(uy, y - 8) - y)};`
      + `animation-duration:${r2(3.6 + rnd() * 1.8)}s;animation-delay:${r2(1.55 + rnd() * 0.25)}s}\n`;
  });

  let drift = `M${pt(cx - R, cy + R)} L${pt(cx - R, ground(cx - R))}`;
  for (let x = cx - R + 6; x <= cx + R; x += 6) drift += ` L${pt(x, ground(x))}`;
  const surface = drift.replace(/^M\S+ \S+ L/, 'M');

  // a fir with snow on its branches, its foot at 0 0
  const tree = (tx, s, k) => `<g transform="translate(${pt(tx, ground(tx) + 2)}) scale(${s})"><g class="tr t${k}">
    <path class="ln" stroke-width="${r2(2 / s)}" d="M0 0 v-9"/>
    <path class="mid" d="M0 -74 L-13 -48 h6 L-19 -28 h10 L-24 -9 h48 L9 -28 h10 L7 -48 h6 Z"/>
    <path class="snow" d="M0 -74 L-9 -56 q4.5 4 9 0 q4.5 4 9 0 Z"/>
    <path class="ln" stroke-width="${r2(1.9 / s)}" d="M0 -74 L-13 -48 h6 L-19 -28 h10 L-24 -9 h48 L9 -28 h10 L7 -48 h6 Z"/>
  </g></g>`;

  const hx = cx + 24, hy = ground(cx + 24) + 3;
  const house = `<g transform="translate(${pt(hx, hy)})"><g class="ho">
    <path class="ln" stroke-width="1.9" fill="none" d="M10 -36 v-14 h7 v20"/>
    <rect class="pale" x="-18" y="-27" width="36" height="27"/>
    <path class="ln" stroke-width="1.9" d="M-18 0 v-27 M18 -27 V0"/>
    <path class="a" d="M-25 -25 L0 -48 L25 -25 Z"/>
    <path class="snow" d="M-14.5 -34.7 L0 -48 L14.5 -34.7 q-4 4.5 -7.5 .5 q-3.5 5 -7 .5 q-3.5 4.5 -7 -.5 q-3.5 4 -7.5 -.5 Z"/>
    <path class="ln" stroke-width="1.9" d="M-25 -25 L0 -48 L25 -25 Z"/>
    <path class="ln door" stroke-width="1.6" d="M-11 0 v-13 a4.5 4.5 0 0 1 9 0 V0"/>
    <rect class="lamp" x="4" y="-17" width="9" height="9"/>
    <path class="ln" stroke-width="1.3" d="M4 -17 h9 v9 h-9 Z M8.5 -17 v9 M4 -12.5 h9"/>
  </g></g>`;

  // where the glass meets its foot
  const fy = cy + 68, fx = Math.sqrt(R * R - 68 * 68);
  const collar = `M${pt(cx - fx - 7, fy)} h${r2(2 * fx + 14)} a5 5 0 0 1 0 10 h${r2(-2 * fx - 14)} a5 5 0 0 1 0 -10 Z`;
  const foot = `M${pt(cx - fx - 5, fy + 10)} h${r2(2 * fx + 10)} q3 20 14 26 q3 7 -5 7 h${r2(-2 * fx - 28)} q-8 0 -5 -7 q11 -6 14 -26 Z`;

  const body = `
<defs><clipPath id="gc-globe-glass"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>
<g class="shake">
  <g class="ball" clip-path="url(#gc-globe-glass)">
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="#f1e9da"/>
    <path class="snow" d="${drift} V${cy + R} Z"/>
    <path class="ln" stroke-width="1.6" opacity=".55" d="${surface}"/>
    ${tree(cx - 34, 1, 0)}
    ${tree(cx + 57, 0.62, 1)}
    ${house}
    <g class="snowfall">${snow}</g>
  </g>
  <g class="ball">
    <circle class="ln" stroke-width="2.4" cx="${cx}" cy="${cy}" r="${R}"/>
    <path class="ln" stroke-width="2" opacity=".35" d="M${pt(cx - 68, cy - 24)} a72 72 0 0 1 26 -34 M${pt(cx - 34, cy - 63)} a72 72 0 0 1 7 -3.5"/>
  </g>
  <g class="base">
    <path class="mid" d="${foot}"/>
    <path class="ln" stroke-width="2.2" d="${foot}"/>
    <path class="as" stroke-width="2.6" d="M${pt(cx - 38, fy + 27)} h76"/>
    <path class="pale" d="${collar}"/>
    <path class="ln" stroke-width="2.2" d="${collar}"/>
  </g>
</g>`;

  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcBall{from{transform:scale(.86);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes gcShake{0%,100%{transform:rotate(0)}14%{transform:rotate(-7deg)}34%{transform:rotate(6deg)}54%{transform:rotate(-5deg)}74%{transform:rotate(3deg)}90%{transform:rotate(-1deg)}}
@keyframes gcSwirl{0%{transform:translate(var(--gx),var(--gy));opacity:0}4%{opacity:1}22%{transform:translate(var(--ux),var(--uy));animation-timing-function:cubic-bezier(.35,.1,.4,1)}100%{transform:translate(0,0);opacity:1}}
${BOX(cls, '.ho')}${BOX(cls, '.tr')}.${cls} .ho,.${cls} .tr{transform-origin:50% 100%}
.${cls} .snow{fill:#fff}
.${cls} .lamp{fill:#f3c969}
.${cls} .shake{transform-origin:${cx}px ${fy + 43}px;animation:gcShake .95s ease-in-out 1.3s both}
.${cls} .ball{transform-origin:${cx}px ${cy + R}px;animation:gcBall .7s cubic-bezier(.2,.9,.3,1) .15s both}
.${cls} .base{animation:gcFade .5s ease-out .05s both}
.${cls} .tr{animation:gcPop .6s cubic-bezier(.2,1.3,.4,1) both}
.${cls} .tr.t0{animation-delay:.5s}
.${cls} .tr.t1{animation-delay:.62s}
.${cls} .ho{animation:gcPop .6s cubic-bezier(.2,1.3,.4,1) .74s both}
.${cls} .fl{fill:#fff;stroke:currentColor;stroke-width:.5;animation:gcSwirl 4s cubic-bezier(.15,.7,.4,1) both}
${css}`;
  return doc({ cls, title: 'A snow globe with a little house and two fir trees', css: css2, body });
}

// =========================================================== christmas · 2
function wreath() {
  const cls = 'gc-wreath', cx = 120, cy = 140, R = 74;
  const rnd = rng(31);
  const N = 44;
  let leaves = '', css = '';
  for (let i = 0; i < N; i++) {
    const ang = (360 / N) * i + (rnd() - 0.5) * 5;
    const rr = R + (rnd() - 0.5) * 16;
    const [x, y] = on(cx, cy, ang, rr);
    const len = 17 + rnd() * 9, wide = 6 + rnd() * 2.6;
    const tilt = ang + 90 + (rnd() - 0.5) * 40;
    leaves += place(x, y, tilt, `lf i${i}`,
      `<path class="${i % 3 ? 'pale' : 'mid'}" d="M0 0 C ${pt(wide, -len * .4)} ${pt(wide * .7, -len * .8)} ${pt(0, -len)} C ${pt(-wide * .7, -len * .8)} ${pt(-wide, -len * .4)} 0 0 Z"/>
<path class="ln" stroke-width="1.6" d="M0 0 C ${pt(wide, -len * .4)} ${pt(wide * .7, -len * .8)} ${pt(0, -len)} C ${pt(-wide * .7, -len * .8)} ${pt(-wide, -len * .4)} 0 0 Z"/>
<path class="ln" stroke-width="1.1" opacity=".55" d="M0 0 V ${r2(-len)}"/>`);
  }
  css += stagger(cls, '.lf', 'gcPop', { dur: .5, step: .035, base: .15, n: N });

  let berries = '', bcss = '';
  const B = 16;
  for (let i = 0; i < B; i++) {
    const ang = (360 / B) * i + 8, [x, y] = on(cx, cy, ang, R + (rnd() - .5) * 10);
    berries += `<circle class="be j${i}" cx="${r2(x)}" cy="${r2(y)}" r="${r2(3 + rnd() * 1.4)}"/>`;
  }
  bcss = stagger(cls, '.be', 'gcPop', { dur: .42, step: .05, base: 1.9, n: B }).replace(/\.i(\d+)/g, '.j$1');

  const ribbonLen = 210;
  const body = `
<g class="leaves">${leaves}</g>
<g class="a berries">${berries}</g>
<g class="ribbon">
  <path class="as" stroke-width="2.8" stroke-dasharray="${ribbonLen}" fill="none"
        d="M${pt(cx, cy + R + 6)} c -26 -2 -34 20 -12 24 c 10 2 14 -12 12 -24 c -2 12 2 26 12 24 c 22 -4 14 -26 -12 -24 Z"/>
  <path class="as" stroke-width="2.4" stroke-dasharray="90" fill="none"
        d="M${pt(cx - 5, cy + R + 26)} c -6 16 -12 24 -20 32 M${pt(cx + 5, cy + R + 26)} c 6 16 12 24 20 32"/>
  <circle class="a knot" cx="${cx}" cy="${r2(cy + R + 18)}" r="4"/>
</g>
<circle class="ln" stroke-width="1.2" opacity=".2" cx="${cx}" cy="${cy}" r="${R}"/>`;

  const css2 = `
${KF.pop}
${KF.draw('gcRibbon', ribbonLen)}
${KF.draw('gcTails', 90)}
${BOX(cls, '.lf')}${BOX(cls, '.be')}
.${cls} .ribbon path:nth-of-type(1){animation:gcRibbon 1s ease-out 2.5s both}
.${cls} .ribbon path:nth-of-type(2){animation:gcTails .7s ease-out 3.2s both}
.${cls} .knot{animation:gcPop .4s cubic-bezier(.2,1.4,.4,1) 3.1s both}
${BOX(cls, '.knot')}
.${cls} circle[opacity]{animation:gcFade .6s ease-out both}
${KF.fade}
${css}${bcss}`;
  return doc({ cls, title: 'A wreath of leaves and berries with a ribbon', css: css2, body });
}

// =========================================================== christmas · 3
function frostWindow() {
  const cls = 'gc-frost';
  const rnd = rng(913);
  // a fern that branches — the kind of detail only worth generating
  const segs = [];
  (function fern(x, y, ang, len, depth) {
    if (depth === 0 || len < 2.5) return;
    const [x2, y2] = on(x, y, ang, len);
    segs.push({ d: `M${pt(x, y)} L${pt(x2, y2)}`, w: Math.max(0.45, depth * 0.3), len, depth });
    fern(x2, y2, ang - 30 - rnd() * 12, len * 0.66, depth - 1);
    fern(x2, y2, ang + 30 + rnd() * 12, len * 0.66, depth - 1);
    if (depth === 5) fern(x2, y2, ang + (rnd() - .5) * 6, len * 0.8, depth - 1);
  })(0, 0, 0, 21, 5);

  // one fern per pane, growing inward from the pane's outer corner
  const corners = [
    { x: 36, y: 54, a: 46 }, { x: 204, y: 54, a: 134 },
    { x: 36, y: 242, a: -46 }, { x: 204, y: 242, a: -134 },
  ];
  let frost = '', css = '';
  corners.forEach((c, ci) => {
    let g = `<g class="fr" transform="translate(${c.x} ${c.y}) rotate(${c.a})">`;
    segs.forEach((sg, si) => {
      const L = r2(sg.len);
      g += `<path class="ln s${si % 10}" stroke-width="${r2(sg.w)}" opacity=".55"`
        + ` style="--l:${L}px;stroke-dasharray:${L};stroke-dashoffset:${L}" d="${sg.d}"/>`;
    });
    frost += g + '</g>';
    for (let k = 0; k < 10; k++) {
      css += `.${cls} .fr:nth-of-type(${ci + 1}) .s${k}{animation:gcFrost 1.3s ease-out ${r2(1.2 + ci * 0.18 + k * 0.1)}s both}\n`;
    }
  });

  // a few six-point crystals in the gaps
  let ice = '';
  const spots = [[78, 96], [162, 106], [70, 196], [170, 200], [120, 74], [120, 226]];
  spots.forEach(([x, y], i) => {
    let arms = '';
    for (let k = 0; k < 6; k++) {
      const a = k * 60 + 15, [x2, y2] = on(0, 0, a, 8);
      const [b1x, b1y] = on(0, 0, a, 5);
      const [b2x, b2y] = on(b1x, b1y, a - 50, 3.4);
      const [b3x, b3y] = on(b1x, b1y, a + 50, 3.4);
      arms += `<path class="ln" stroke-width=".8" opacity=".6" d="M0 0 L${pt(x2, y2)} M${pt(b1x, b1y)} L${pt(b2x, b2y)} M${pt(b1x, b1y)} L${pt(b3x, b3y)}"/>`;
    }
    ice += place(x, y, 0, `ic n${i}`, arms);
    css += `.${cls} .ic.n${i}{animation:gcPop .5s cubic-bezier(.2,1.4,.4,1) ${r2(2.6 + i * 0.12)}s both}\n`;
  });

  const body = `
<rect class="pale" x="30" y="48" width="180" height="200" rx="4"/>
<defs><radialGradient id="gcGlow" cx="50%" cy="52%" r="50%">
  <stop offset="0" stop-color="var(--accent,#b4472f)" stop-opacity=".30"/>
  <stop offset=".55" stop-color="var(--accent,#b4472f)" stop-opacity=".12"/>
  <stop offset="1" stop-color="var(--accent,#b4472f)" stop-opacity="0"/>
</radialGradient></defs>
<g class="glow"><ellipse cx="120" cy="178" rx="84" ry="92" fill="url(#gcGlow)"/></g>
<g class="frost">${frost}${ice}</g>
<g class="frame">
  <rect class="ln" stroke-width="2.6" x="30" y="48" width="180" height="200" rx="4"/>
  <path class="ln" stroke-width="2.2" d="M120 48 v200 M30 148 h180"/>
  <path class="ln" stroke-width="3" d="M20 250 h200"/>
</g>
<g class="candle">
  <rect class="pale" x="104" y="176" width="32" height="60" rx="4"/>
  <path class="ln" stroke-width="2" d="M104 236 v-56 a4 4 0 0 1 4 -4 h24 a4 4 0 0 1 4 4 v56"/>
  <path class="as" stroke-width="2.6" opacity=".8" d="M108 198 h24"/>
  <path class="ln" stroke-width="1.8" d="M96 236 h48"/>
  <path class="ln" stroke-width="1.6" d="M120 176 v-9"/>
  <path class="a flame" d="M120 167 c-10 -9 -3 -19 0 -23 c3 4 10 14 0 23 Z"/>
  <path class="flame2" fill="#faf6ef" opacity=".55" d="M120 165 c-4 -4 -1.4 -9 0 -11 c1.4 2 4 7 0 11 Z"/>
</g>`;

  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcFrost{from{stroke-dashoffset:var(--l);opacity:0}14%{opacity:.55}to{stroke-dashoffset:0;opacity:.55}}
@keyframes gcFlame{from{transform:scale(.15);opacity:0}to{transform:scale(1);opacity:1}}
${BOX(cls, '.flame')}${BOX(cls, '.flame2')}${BOX(cls, '.ic')}
.${cls} rect.pale{animation:gcFade .6s ease-out both}
.${cls} .frame{animation:gcFade .6s ease-out .1s both}
.${cls} .candle{animation:gcFade .6s ease-out .4s both}
.${cls} .flame{animation:gcFlame .55s cubic-bezier(.2,1.4,.4,1) .8s both}
.${cls} .flame2{animation:gcFlame .55s cubic-bezier(.2,1.4,.4,1) .95s both}
.${cls} .glow{animation:gcFade 1.4s ease-out .9s both}
${css}`;
  return doc({ cls, title: 'A frosted window with a candle burning behind it', css: css2, body });
}

// ------------------------------------------------------ shared by the fir pieces
/* A fir twig along a gentle curve: a spine with needles that shorten to the tip. */
function firTwig(len, { n = 16, needle = 13, bend = 0, w = 1.3 } = {}) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const t = (i + .6) / n, x = len * t, y = bend * t * t;
    const l = needle * (1 - t * .55);
    for (const s of [-1, 1]) {
      const [nx, ny] = on(x, y, s * (48 - t * 14), l);
      d += `M${pt(x, y)} L${pt(nx, ny)} `;
    }
  }
  const [tx, ty] = on(len, bend, 0, needle * .5);
  return `<path class="ln" stroke-width="${w}" d="${d}"/>`
    + `<path class="ln" stroke-width="2" d="M0 0 Q ${pt(len * .5, 0)} ${pt(len, bend)} L${pt(tx, ty)}"/>`;
}

function flakesOver(cls, rnd, spots, base, step) {
  let g = '', css = '';
  spots.forEach(([x, y, r], i) => {
    g += `<circle class="sn i${i}" cx="${x}" cy="${y}" r="${r}"/>`;
    css += `.${cls} .sn.i${i}{animation-delay:${r2(base + rnd() * step)}s}\n`;
  });
  return { g, css };
}

// =========================================================== christmas · 4
function village() {
  const cls = 'gc-village', rnd = rng(404);
  let css = '', k = 0;
  const win = (x, y, w = 7, h = 8) => {
    css += `.${cls} .w.i${k}{animation-delay:${r2(1.7 + k * .13)}s}\n`;
    return `<rect class="mid" x="${x}" y="${y}" width="${w}" height="${h}"/><rect class="a w i${k++}" x="${x}" y="${y}" width="${w}" height="${h}"/>`
      + `<rect class="ln" stroke-width="1.3" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  };
  // a chalet: wide low gable, snow on the roof; origin at the middle of its foot
  const chalet = (x, y, w, h, i, windows) => {
    const e = w / 2 + 8, rise = w * .36;
    return place(x, y, 0, `ho h${i}`, `
      <path class="pale" d="M${-w / 2} 0 V${-h} L0 ${r2(-h - rise)} L${w / 2} ${-h} V0 Z"/>
      <path class="ln" stroke-width="1.9" d="M${-w / 2} 0 V${-h} M${w / 2} 0 V${-h} M${-w / 2} 0 H${w / 2}"/>
      <path class="ln" stroke-width="1.1" opacity=".5" d="M${-w / 2} ${r2(-h * .52)} H${w / 2}"/>
      <path fill="#fffdf8" d="M${-e} ${-h + 5} L0 ${r2(-h - rise)} L${e} ${-h + 5} l3 -6 L0 ${r2(-h - rise - 9)} L${-e - 3} ${-h - 1} Z"/>
      <path class="ln" stroke-width="1.9" d="M${-e} ${-h + 5} L0 ${r2(-h - rise)} L${e} ${-h + 5} l3 -6 L0 ${r2(-h - rise - 9)} L${-e - 3} ${-h - 1} Z"/>
      ${windows}`);
  };
  const fir = (x, y, s, i) => place(x, y, 0, `ho h${i}`, `<g transform="scale(${s})">
      <path class="mid" d="M0 -44 L-10 -26 h5 L-15 -10 h30 L5 -26 h5 Z"/>
      <path class="ln" stroke-width="${r2(1.8 / s)}" d="M0 -44 L-10 -26 h5 L-15 -10 h30 L5 -26 h5 Z M0 -10 V0"/></g>`);

  const church = place(120, 172, 0, 'ho h1', `
      <path class="pale" d="M10 0 V-24 L36 -40 L58 -24 V0 Z"/>
      <path class="ln" stroke-width="1.9" d="M10 0 H54 V-24"/>
      <path fill="#fffdf8" d="M10 -40 H42 L62 -20 H10 Z"/>
      <path class="ln" stroke-width="1.9" d="M10 -40 H42 L62 -20 H10 Z"/>
      <rect class="pale" x="-12" y="-62" width="24" height="62"/>
      <rect class="ln" stroke-width="1.9" x="-12" y="-62" width="24" height="62"/>
      <path class="a" d="M-16 -62 L0 -108 L16 -62 Z"/>
      <path class="ln" stroke-width="1.9" d="M-16 -62 L0 -108 L16 -62 Z M0 -108 V-119 M-4 -115 H4"/>
      <circle class="ln" stroke-width="1.5" cx="0" cy="-48" r="6"/>
      <path class="ln" stroke-width="1.2" d="M0 -48 V-52 M0 -48 H3"/>
      <path class="ln" stroke-width="1.6" d="M-5 0 V-10 a5 5 0 0 1 10 0 V0"/>
      ${win(-3.5, -34, 7, 10)}${win(24, -14, 6, 8)}${win(38, -14, 6, 8)}`);

  const spots = [];
  for (let i = 0; i < 34; i++) spots.push([r2(14 + rnd() * 212), r2(28 + rnd() * 150), r2(1.1 + rnd() * 1.3)]);
  const snow = flakesOver(cls, rnd, spots, 2.4, 1.5);

  const body = `
<g class="peaks">
  <path class="mid" opacity=".55" d="M8 170 L52 92 L74 122 L106 66 L146 118 L176 80 L232 170 Z"/>
  <path fill="#fffdf8" d="M52 92 L40 113 l8 -4 l5 6 l6 -6 l6 1 Z M106 66 L91 92 l9 -4 l6 7 l8 -8 l9 2 Z M176 80 L163 98 l8 -3 l6 6 l5 -6 l7 1 Z"/>
  <path class="ln" stroke-width="1.6" opacity=".7" d="M8 170 L52 92 L74 122 L106 66 L146 118 L176 80 L232 170"/>
</g>
<g class="hill">
  <path class="pale" d="M8 178 Q60 156 122 168 T232 172 V236 Q170 270 120 268 T8 232 Z"/>
  <path class="ln" stroke-width="1.8" d="M8 178 Q60 156 122 168 T232 172"/>
</g>
${fir(22, 182, .8, 0)}${church}${fir(212, 180, .9, 2)}
<path class="hill" fill="#f6f0e4" d="M8 206 Q70 186 130 204 T232 200 V238 Q170 272 120 270 T8 234 Z"/>
${chalet(56, 218, 54, 28, 3, win(-19, -22) + win(-3.5, -22) + win(12, -22) + win(-3.5, -40, 7, 7))}
${chalet(184, 226, 60, 30, 4, win(-22, -24) + win(15, -24) + win(-3.5, -42, 7, 7) + '<path class="ln" stroke-width="1.6" d="M-5 0 V-16 h10 V0"/>')}
${fir(104, 226, .74, 5)}${fir(122, 234, 1, 6)}${fir(228, 236, .7, 7)}
<g class="hill">
  <path class="ln" stroke-width="2.2" d="M8 236 Q36 224 70 228 T140 244 T232 238"/>
  <path class="ln" stroke-width="1.4" opacity=".4" d="M60 250 Q100 246 128 258 M160 256 Q184 250 206 254"/>
</g>
<g>${snow.g}</g>`;
  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcVillageUp{from{transform:translateY(16px);opacity:0}to{transform:translateY(0);opacity:1}}
@keyframes gcVillageSnow{from{transform:translateY(-34px);opacity:0}40%{opacity:1}to{transform:translateY(0);opacity:1}}
.${cls} .peaks{animation:gcFade .9s ease-out .05s both}
.${cls} .hill{animation:gcFade .7s ease-out .35s both}
.${cls} .ho{animation:gcVillageUp .6s cubic-bezier(.2,.9,.3,1) both}
${Array.from({ length: 8 }, (_, i) => `.${cls} .ho.h${i}{animation-delay:${r2(.55 + i * .11)}s}`).join('\n')}
.${cls} .w{animation:gcFade .45s ease-out both}
.${cls} .sn{fill:#fff;stroke:currentColor;stroke-width:.5;animation:gcVillageSnow 1.5s cubic-bezier(.3,.6,.4,1) both}
${css}${snow.css}`;
  return doc({ cls, title: 'A snowy mountain village with a church, its windows lit', css: css2, body });
}

// =========================================================== christmas · 5
function reindeer() {
  const cls = 'gc-reindeer', rnd = rng(1224);
  // antlers are a thick ink stroke with a thinner pale one on top
  const beams = [
    ['M-9 0 C-20 -14 -48 -14 -56 -42 C-61 -60 -52 -78 -40 -88', 130],
    ['M-24 -12 C-26 -24 -22 -34 -15 -40', 34],
    ['M-50 -28 C-62 -30 -74 -38 -77 -50', 40],
    ['M-57 -52 C-68 -58 -74 -68 -73 -80', 38],
    ['M-54 -66 C-50 -72 -44 -74 -36 -72', 24],
  ];
  const antler = () => ['ink', 'bone'].map((c) => beams.map(([d, l], i) =>
    `<path class="${c} b${i}" style="--l:${l}px;stroke-dasharray:${l} ${l}" d="${d}"/>`).join('')).join('');

  let ice = '', css = '';
  [[34, 168, 8], [206, 160, 9], [52, 214, 6], [120, 40, 8], [194, 212, 6], [24, 112, 5], [216, 106, 5]].forEach(([x, y, r], i) => {
    let d = '';
    for (let k = 0; k < 6; k++) {
      const a = k * 60 + 30, [ex, ey] = on(0, 0, a, r), [bx, by] = on(0, 0, a, r * .58);
      const [p, q] = on(bx, by, a - 48, r * .36), [u, v] = on(bx, by, a + 48, r * .36);
      d += `M0 0 L${pt(ex, ey)} M${pt(p, q)} L${pt(bx, by)} L${pt(u, v)} `;
    }
    ice += place(x, y, rnd() * 20, `ic i${i}`, `<path class="ln" stroke-width="1.2" opacity=".6" d="${d}"/>`);
  });
  css += stagger(cls, '.ic', 'gcPop', { dur: .5, step: .1, base: 2.3, n: 7 });

  const head = 'M120 122 C139 122 149 133 148 149 C147 166 139 178 137 194 C136 208 130 215 120 215 C110 215 104 208 103 194 C101 178 93 166 92 149 C91 133 101 122 120 122 Z';
  const ear = `<path class="mid" d="M-24 14 C-38 2 -56 0 -66 8 C-58 22 -40 27 -26 24 Z"/>
    <path class="ln" stroke-width="2" d="M-24 14 C-38 2 -56 0 -66 8 C-58 22 -40 27 -26 24"/>
    <path class="ln" stroke-width="1.2" opacity=".5" d="M-32 17 C-42 11 -50 9 -57 10"/>`;
  const body = `
<g class="bust">
  <path class="mid" d="M98 196 C96 216 90 226 78 238 C64 250 56 262 54 276 Q120 294 186 276 C184 262 176 250 162 238 C150 226 144 216 142 196 Z"/>
  <path class="ln" stroke-width="2" d="M98 196 C96 216 90 226 78 238 C64 250 56 262 54 276 Q120 294 186 276 C184 262 176 250 162 238 C150 226 144 216 142 196"/>
  <path class="ln" stroke-width="1.3" opacity=".45" d="M112 262 l4 8 M126 260 l-3 9 M98 266 l5 7 M141 265 l-5 7 M119 274 l1 5"/>
</g>
<g transform="translate(120 128)">${antler()}</g>
<g transform="translate(120 128) scale(-1 1)">${antler()}</g>
<g class="head">
  <g transform="translate(120 128)">${ear}</g><g transform="translate(120 128) scale(-1 1)">${ear}</g>
  <path class="pale" d="${head}"/>
  <path fill="#fffdf8" d="M120 176 C130 176 134 184 134 196 C133 208 128 213 120 213 C112 213 107 208 106 196 C106 184 110 176 120 176 Z"/>
  <path class="ln" stroke-width="2.2" d="${head}"/>
  <path class="ln" stroke-width="1.4" opacity=".5" d="M113 129 l3 9 M120 127 v12 M127 129 l-3 9"/>
  <ellipse cx="104" cy="158" rx="3.4" ry="4.4" fill="currentColor"/><ellipse cx="136" cy="158" rx="3.4" ry="4.4" fill="currentColor"/>
  <circle cx="105.2" cy="156.4" r="1.1" fill="#fffdf8"/><circle cx="137.2" cy="156.4" r="1.1" fill="#fffdf8"/>
  <path class="ln" stroke-width="1.5" d="M97 149 q6 -5 12 -2 M143 149 q-6 -5 -12 -2"/>
  <path class="ln" stroke-width="1.6" d="M120 198 v5 M112 204 q4 4 8 -1 q4 5 8 1"/>
</g>
<g class="nose"><ellipse class="a" cx="120" cy="190" rx="10" ry="8"/><ellipse class="ln" stroke-width="1.8" cx="120" cy="190" rx="10" ry="8"/>
  <path d="M114 187 q2 -3 5 -3" fill="none" stroke="#fffdf8" stroke-width="1.6" stroke-linecap="round"/></g>
<g class="scarf">
  <path class="a" d="M136 238 l14 34 l17 -6 l-13 -34 Z"/>
  <path class="ln" stroke-width="2" d="M136 238 l14 34 l17 -6 l-13 -34"/>
  <path class="ln" stroke-width="1.6" d="M151 272 l2 7 M157 270 l2 7 M163 267 l3 7"/>
  <path d="M142 254 l17 -6 M146 263 l17 -6" fill="none" stroke="#efe6d6" stroke-width="2.4"/>
  <path class="a" d="M82 224 C104 238 136 238 158 224 L166 240 C140 258 100 258 74 240 Z"/>
  <path d="M94 232 l-6 15 M108 236 l-3 17 M124 236 l2 17 M140 233 l5 15" fill="none" stroke="#efe6d6" stroke-width="2.4"/>
  <path class="ln" stroke-width="2" d="M82 224 C104 238 136 238 158 224 L166 240 C140 258 100 258 74 240 Z"/>
</g>
${ice}`;
  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcAntler{from{stroke-dashoffset:var(--l);opacity:0}8%{opacity:1}to{stroke-dashoffset:0;opacity:1}}
@keyframes gcHeadUp{from{transform:translateY(26px);opacity:0}to{transform:translateY(0);opacity:1}}
${BOX(cls, '.nose')}${BOX(cls, '.ic')}
.${cls} .ink{fill:none;stroke:currentColor;stroke-width:8.4;stroke-linecap:round;stroke-linejoin:round}
.${cls} .bone{fill:none;stroke:#ded1ba;stroke-width:4.6;stroke-linecap:round;stroke-linejoin:round}
.${cls} .ink,.${cls} .bone{animation:gcAntler .5s ease-out 1.2s both}
.${cls} .b0{animation-duration:1.1s;animation-delay:.7s}
.${cls} .b1{animation-delay:1s}
.${cls} .b2{animation-delay:1.2s}
.${cls} .b3{animation-delay:1.4s}
.${cls} .b4{animation-delay:1.5s}
.${cls} .bust{animation:gcHeadUp .8s cubic-bezier(.2,.9,.3,1) .05s both}
.${cls} .head{animation:gcHeadUp .8s cubic-bezier(.2,.9,.3,1) .15s both}
.${cls} .scarf{animation:gcHeadUp .8s cubic-bezier(.2,.9,.3,1) .3s both}
.${cls} .nose{animation:gcPop .6s cubic-bezier(.2,1.4,.4,1) 2s both}
${css}`;
  return doc({ cls, title: 'A reindeer with a red nose and a scarf', css: css2, body });
}

// =========================================================== christmas · 6
function baubles() {
  const cls = 'gc-baubles';
  const twigs = [[120, 40, 172, 104, 12], [120, 40, 8, 104, 12], [84, 41, 148, 50, 4], [160, 41, 34, 52, 4], [58, 44, 206, 40, -4], [186, 44, -26, 40, 4], [118, 40, 112, 34, 2], [128, 40, 66, 32, -2]];
  let fir = '', css = '';
  twigs.forEach(([x, y, a, l, b], i) => {
    // the long left branch is mirrored so both droop
    const bend = i === 0 ? -b : b;
    fir += place(x, y, a, `tw i${i}`, firTwig(l, { n: Math.round(l / 6), needle: 13, bend, w: 1.4 }));
  });
  css += stagger(cls, '.tw', 'gcTwig', { dur: .7, step: .08, base: .1, n: twigs.length });

  const cap = `<path class="mid" d="M-5 0 h10 v7 h-10 Z"/><path class="ln" stroke-width="1.7" d="M-5 0 h10 v7 h-10 Z M0 0 a3.4 3.4 0 1 1 .1 0"/>`;
  const hang = (x, y, drop, i, inner) => place(x, y, 0, `sw s${i}`,
    `<path class="ln" stroke-width="1.3" d="M0 0 V${drop - 6}"/><g transform="translate(0 ${drop})">${inner}${cap}</g>`);

  const R = 31;
  const round = `<circle class="a" cx="0" cy="${R + 5}" r="${R}"/>
    <path fill="#efe6d6" d="M${pt(-R + 1.6, R - 4)} Q0 ${R + 6} ${pt(R - 1.6, R - 4)} L${pt(R - 1.6, R + 14)} Q0 ${R + 26} ${pt(-R + 1.6, R + 14)} Z"/>
    <path class="ln" stroke-width="1.6" d="M${pt(-R + 1.6, R - 4)} Q0 ${R + 6} ${pt(R - 1.6, R - 4)} M${pt(-R + 1.6, R + 14)} Q0 ${R + 26} ${pt(R - 1.6, R + 14)}"/>
    <path class="as" stroke-width="2.4" d="M-24 38 l6 6 l6 -3 l6 5 l6 -4 l6 4 l6 -5 l6 3 l6 -6"/>
    <circle class="ln" stroke-width="2.2" cx="0" cy="${R + 5}" r="${R}"/>
    <path d="M-19 21 a24 24 0 0 1 9 -8" fill="none" stroke="#fffdf8" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>`;
  const drop = `<path class="pale" d="M0 5 C10 24 25 34 25 54 C25 70 13 79 0 92 C-13 79 -25 70 -25 54 C-25 34 -10 24 0 5 Z"/>
    <path class="mid" d="M-24 48 Q0 60 24 48 Q28 62 18 73 Q0 82 -18 73 Q-28 62 -24 48 Z"/>
    <path class="ln" stroke-width="1.5" d="M-24.5 48 Q0 60 24.5 48 M-18 73 Q0 82 18 73"/>
    ${[-15, -5, 5, 15].map((x) => `<circle class="a" cx="${x}" cy="${r2(66.5 - x * x / 60)}" r="2.7"/>`).join('')}
    <path class="as" stroke-width="2" d="M0 24 v17 M-7 28 l14 9 M7 28 l-14 9"/>
    <path class="ln" stroke-width="2.2" d="M0 5 C10 24 25 34 25 54 C25 70 13 79 0 92 C-13 79 -25 70 -25 54 C-25 34 -10 24 0 5 Z"/>`;
  // a star of narrow points, long and short by turns
  let points = '';
  for (let k = 0; k < 8; k++) {
    const a = k * 45 - 90, R1 = k % 2 ? 21 : 31;
    const [x, y] = on(0, 38, a, R1), [l1, l2] = on(0, 38, a - 17, R1 * .56), [m1, m2] = on(0, 38, a + 17, R1 * .56);
    points += `<path class="${k % 2 ? 'mid' : 'pale'}" d="M0 38 L${pt(l1, l2)} L${pt(x, y)} L${pt(m1, m2)} Z"/>
      <path class="ln" stroke-width="1.7" d="M0 38 L${pt(l1, l2)} L${pt(x, y)} L${pt(m1, m2)} Z"/>`;
  }
  const star = `${points}<circle class="as" stroke-width="2.6" cx="0" cy="38" r="9"/><circle class="a" cx="0" cy="38" r="3.6"/>`;

  const body = `
${hang(120, 48, 104, 1, drop)}
${hang(58, 54, 62, 0, round)}
${hang(184, 54, 50, 2, star)}
<g>${fir}</g>
<g class="bow"><path class="a" d="M120 40 C104 22 88 28 92 40 C94 51 108 50 120 40 C136 22 152 28 148 40 C146 51 132 50 120 40 Z"/>
  <path class="ln" stroke-width="1.9" d="M120 40 C104 22 88 28 92 40 C94 51 108 50 120 40 C136 22 152 28 148 40 C146 51 132 50 120 40 Z M117 44 C114 56 108 64 102 70 M123 44 C126 56 132 64 138 70"/>
  <circle class="a" cx="120" cy="40" r="5.5"/><circle class="ln" stroke-width="1.8" cx="120" cy="40" r="5.5"/></g>`;
  const css2 = `
${KF.pop}
@keyframes gcTwig{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes gcSwing{from{transform:translateY(-46px) rotate(0);opacity:0}16%{transform:translateY(0) rotate(9deg);opacity:1}34%{transform:translateY(0) rotate(-6.5deg)}52%{transform:translateY(0) rotate(4deg)}68%{transform:translateY(0) rotate(-2.2deg)}84%{transform:translateY(0) rotate(1deg)}to{transform:translateY(0) rotate(0);opacity:1}}
${BOX(cls, '.bow')}
.${cls} .tw{transform-origin:0 0}
.${cls} .sw{transform-origin:0 0;animation:gcSwing 3.2s ease-in-out both}
.${cls} .sw.s0{animation-delay:.8s}
.${cls} .sw.s1{animation-delay:1.1s}
.${cls} .sw.s2{animation-delay:1.35s}
.${cls} .bow{animation:gcPop .55s cubic-bezier(.2,1.3,.4,1) .7s both}
${css}`;
  return doc({ cls, title: 'A bauble, a glass drop and a star hanging from a fir branch', css: css2, body });
}

// =========================================================== christmas · 7
function adventCandles() {
  const cls = 'gc-advent', rnd = rng(24);
  // the first candle has burnt the longest
  const cs = [[60, 62], [100, 78], [140, 94], [180, 110]];
  const foot = 222;
  let candles = '', glow = '', css = '';
  cs.forEach(([x, h], i) => {
    const top = foot - h;
    glow += `<circle class="gl i${i}" cx="${x}" cy="${top - 18}" r="34" fill="url(#gcAdventGlow)"/>`;
    candles += `
    <g class="cd i${i}">
      <path class="pale" d="M${x - 13} ${foot} V${top + 3} q3 -4 8 -2 t10 0 t8 -1 V${foot} Z"/>
      <path class="ln" stroke-width="2" d="M${x - 13} ${foot} V${top + 3} q3 -4 8 -2 t10 0 t8 -1 V${foot}"/>
      <path class="ln" stroke-width="1.5" opacity=".55" d="M${x - 7} ${top + 3} v${8 + i * 2} q0 4 3 4 t3 -4 v-${5 + i}"/>
      <path class="ln" stroke-width="1.7" d="M${x} ${top + 1} v-7"/>
    </g>
    <g class="fm i${i}"><path class="a" d="M${x} ${top - 5} c-11 -9 -3 -20 0 -25 c3 5 11 16 0 25 Z"/>
      <path fill="#faf6ef" opacity=".6" d="M${x} ${top - 7} c-4.4 -4 -1.4 -9 0 -11.500 c1.4 2.500 4.400 7.500 0 11.500 Z"/></g>`;
    css += `.${cls} .cd.i${i}{animation-delay:${r2(.15 + i * .13)}s}\n`
      + `.${cls} .fm.i${i}{animation-delay:${r2(1.7 + i * .6)}s}\n.${cls} .gl.i${i}{animation-delay:${r2(1.8 + i * .6)}s}\n`;
  });

  let twigs = '', t = 0;
  const T = [[120, 226, 180, 98, -6], [120, 226, 0, 98, 6], [96, 224, 200, 62, 0], [144, 224, -20, 62, 0], [74, 226, 156, 48, 0], [166, 226, 24, 48, 0],
    [112, 228, 140, 42, 0], [128, 228, 40, 42, 0], [82, 224, 226, 26, 0], [120, 224, 250, 22, 0], [160, 224, -54, 26, 0]];
  T.forEach(([x, y, a, l, b]) => {
    twigs += place(x, y, a, `tw j${t++}`, firTwig(l, { n: Math.max(5, Math.round(l / 5.5)), needle: 12, bend: b, w: 1.4 }));
  });
  css += stagger(cls, '.tw', 'gcTwig', { dur: .7, step: .06, base: .55, n: T.length }).replace(/\.i(\d+)/g, '.j$1');

  const spots = [[42, 234], [52, 240], [78, 230], [96, 242], [120, 234], [129, 242], [112, 243], [146, 232], [164, 241], [188, 233], [198, 239]];
  let be = '';
  spots.forEach(([x, y], i) => { be += `<g class="be k${i}"><circle class="a" cx="${x}" cy="${y}" r="${r2(3.6 + rnd() * 1.2)}"/></g>`; });
  css += stagger(cls, '.be', 'gcPop', { dur: .4, step: .05, base: 1.2, n: spots.length }).replace(/\.i(\d+)/g, '.k$1');

  const body = `
<defs><radialGradient id="gcAdventGlow"><stop offset="0" stop-color="var(--accent,#b4472f)" stop-opacity=".26"/>
  <stop offset="1" stop-color="var(--accent,#b4472f)" stop-opacity="0"/></radialGradient></defs>
${glow}
<g class="plate"><path class="mid" d="M22 248 H218 Q210 266 192 266 H48 Q30 266 22 248 Z"/>
  <path class="ln" stroke-width="2.2" d="M22 248 H218 Q210 266 192 266 H48 Q30 266 22 248 Z"/>
  <path class="ln" stroke-width="1.2" opacity=".4" d="M48 256 h60 M120 259 h48"/></g>
${candles}
<g>${twigs}</g>
${be}`;
  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcTwig{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes gcAdventUp{from{transform:translateY(24px);opacity:0}to{transform:translateY(0);opacity:1}}
@keyframes gcAdventLight{from{transform:scale(.1);opacity:0}55%{transform:scale(1.18);opacity:1}78%{transform:scale(.94)}to{transform:scale(1);opacity:1}}
${BOX(cls, '.be')}
.${cls} .plate{animation:gcFade .5s ease-out both}
.${cls} .cd{animation:gcAdventUp .6s cubic-bezier(.2,.9,.3,1) both}
.${cls} .tw{transform-origin:0 0}
.${cls} .fm{transform-box:fill-box;transform-origin:50% 100%;animation:gcAdventLight .7s ease-out both}
.${cls} .gl{animation:gcFade 1s ease-out both}
${css}`;
  return doc({ cls, title: 'Four Advent candles among fir twigs, all lit', css: css2, body });
}

// =========================================================== christmas · 8
function gingerbread() {
  const cls = 'gc-ginger', ICE = '#fffdf8';
  let css = '', c = 0;
  const candy = (x, y, r = 4.2, fill = 'a') => {
    css += `.${cls} .cy.i${c}{animation-delay:${r2(2 + c * .06)}s}\n`;
    return `<g class="cy i${c++}"><circle class="${fill}" cx="${r2(x)}" cy="${r2(y)}" r="${r}"/><circle class="ln" stroke-width="1.3" cx="${r2(x)}" cy="${r2(y)}" r="${r}"/></g>`;
  };
  // icing hanging off each roof edge, in drips of uneven length
  const slope = (s) => {
    const N = 6; let d = `M120 62`;
    const ax = 120, ay = 62, bx = 120 + s * 88, by = 146;
    const nx = 0, drip = [13, 20, 14, 22, 15, 19];
    const P = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
    d += ` L${pt(bx, by)}`;
    for (let i = N; i > 0; i--) {
      const [x1, y1] = P(i / N), [x0, y0] = P((i - 1) / N), h = drip[i - 1];
      d += ` C${pt(x1 + nx, y1 + h)} ${pt(x0 + (x1 - x0) * .25, y0 + (y1 - y0) * .25 + h)} ${pt(x0, y0 + 7)}`;
    }
    return d + ' Z';
  };
  const cane = (x, s, i) => `<g transform="translate(${x} 252) scale(${s} 1)"><g class="cn n${i}">
    <path d="M0 0 V-52 a10 10 0 0 1 20 0 v5" fill="none" stroke="currentColor" stroke-width="10.500" stroke-linecap="round"/>
    <path d="M0 0 V-52 a10 10 0 0 1 20 0 v5" fill="none" stroke="${ICE}" stroke-width="6.800" stroke-linecap="round"/>
    <path d="M0 0 V-52 a10 10 0 0 1 20 0 v5" fill="none" class="as2" stroke-width="6.800" stroke-dasharray="5 7"/></g></g>`;
  const window_ = (x) => `<rect class="pale" x="${x - 12}" y="170" width="24" height="26" rx="3"/>
    <g class="ice"><rect x="${x - 12}" y="170" width="24" height="26" rx="3"/><path d="M${x} 170 v26 M${x - 12} 183 h24"/></g>
    <rect class="ln" stroke-width="1.2" x="${x - 14.5}" y="167.500" width="29" height="31" rx="5"/>`;

  const body = `
<g class="house">
  <path class="mid" d="M158 100 V64 h20 V118 Z"/><path class="ln" stroke-width="2" d="M158 98 V64 h20 V117"/>
  <path fill="${ICE}" d="M154 58 h28 v8 q-3 7 -6 0 q-4 9 -8 0 q-4 6 -7 0 q-4 6 -7 0 Z"/><path class="ln" stroke-width="1.7" d="M154 58 h28 v8 q-3 7 -6 0 q-4 9 -8 0 q-4 6 -7 0 q-4 6 -7 0 Z"/>
  <path class="mid" d="M50 250 V132 L120 66 L190 132 V250 Z"/>
  <path class="ln" stroke-width="2.2" d="M50 140 V250 H190 V140"/>
</g>
<g class="door">
  <path class="pale" d="M102 250 V200 a18 18 0 0 1 36 0 V250 Z"/><path class="ln" stroke-width="2" d="M102 250 V200 a18 18 0 0 1 36 0 V250"/>
  <path class="a" d="M120 217 c-9 -6 -10 -15 -4.500 -16 c3 -.5 4.500 2.500 4.500 4 c0 -1.500 1.500 -4.500 4.500 -4 c5.500 1 4.500 10 -4.500 16 Z"/>
  <circle cx="131" cy="229" r="1.8" fill="currentColor"/>
</g>
${window_(75)}${window_(165)}
<g class="ice zig"><path pathLength="100" d="M56 238 q5.600 -9 11.200 0 t11.200 0 t11.200 0 t11.200 0"/><path pathLength="100" d="M184 238 q-5.600 -9 -11.200 0 t-11.200 0 t-11.200 0 t-11.200 0"/></g>
<g class="ln2"><circle class="pale" cx="120" cy="136" r="15"/><circle class="ln" stroke-width="1.8" cx="120" cy="136" r="15"/>
  <path class="as" stroke-width="2.4" d="M120 126 v20 M111.300 131 l17.400 10 M128.700 131 l-17.400 10"/></g>
<g class="roof"><path fill="${ICE}" d="${slope(-1)}"/><path fill="${ICE}" d="${slope(1)}"/>
  <path class="ln" stroke-width="2" d="${slope(-1)}"/><path class="ln" stroke-width="2" d="${slope(1)}"/>
  <path d="M110 71.500 L30 148 M130 71.500 L210 148" fill="none" stroke="none"/></g>
${[.2, .4, .6, .8].map((t) => candy(120 - 88 * t, 62 + 84 * t + 7, 3.8) + candy(120 + 88 * t, 62 + 84 * t + 7, 3.8)).join('')}
${candy(120, 60, 6.5)}${candy(97, 206, 3.2)}${candy(143, 206, 3.2)}${candy(94, 222, 3.2)}${candy(146, 222, 3.2)}
${cane(28, -1, 0)}${cane(212, 1, 1)}
<g class="base"><path fill="${ICE}" d="M6 254 Q20 244 36 250 T70 250 T106 251 T140 250 T176 250 T206 250 T234 254 Q232 268 210 268 H30 Q8 268 6 254 Z"/>
  <path class="ln" stroke-width="2.2" d="M6 254 Q20 244 36 250 T70 250 T106 251 T140 250 T176 250 T206 250 T234 254 Q232 268 210 268 H30 Q8 268 6 254 Z"/></g>`;
  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcGingerUp{from{transform:translateY(22px);opacity:0}to{transform:translateY(0);opacity:1}}
@keyframes gcGingerRoof{from{transform:translateY(-34px);opacity:0}70%{transform:translateY(3px);opacity:1}to{transform:translateY(0);opacity:1}}
@keyframes gcGingerPipe{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
.${cls} .ice *{fill:none;stroke:${ICE};stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.${cls} .as2{stroke:var(--accent,#b4472f)}
.${cls} .zig path{stroke-dasharray:100;animation:gcGingerPipe .9s ease-out 1.6s both}
${BOX(cls, '.cy')}${BOX(cls, '.ln2')}
.${cls} .house{animation:gcGingerUp .7s cubic-bezier(.2,.9,.3,1) .1s both}
.${cls} .door,.${cls} .ice{animation:gcFade .6s ease-out .7s both}
.${cls} rect{animation:gcFade .6s ease-out .7s both}
.${cls} .ln2{animation:gcPop .5s cubic-bezier(.2,1.3,.4,1) 1.7s both}
.${cls} .roof{animation:gcGingerRoof .7s cubic-bezier(.3,.8,.4,1) 1s both}
.${cls} .base{animation:gcFade .5s ease-out both}
.${cls} .cn{animation:gcGingerUp .6s cubic-bezier(.2,.9,.3,1) 1.4s both}
.${cls} .cn.n1{animation-delay:1.55s}
.${cls} .cy{animation:gcPop .4s cubic-bezier(.2,1.4,.4,1) both}
${css}`;
  return doc({ cls, title: 'A gingerbread house with icing, sweets and two candy canes', css: css2, body });
}

// ============================================================ birthday · 1
function cake() {
  const cls = 'gc-cake';
  const rnd = rng(52);
  const tiers = [
    { y: 236, w: 148, h: 44 }, { y: 192, w: 116, h: 44 }, { y: 148, w: 84, h: 42 },
  ];
  let body = '', css = '';
  tiers.forEach((t, i) => {
    const x = 120 - t.w / 2;
    body += `<g class="tier t${i}">
      <rect class="${i % 2 ? 'mid' : 'pale'}" x="${x}" y="${t.y - t.h}" width="${t.w}" height="${t.h}" rx="4"/>
      <rect class="ln" stroke-width="2" x="${x}" y="${t.y - t.h}" width="${t.w}" height="${t.h}" rx="4"/>
      <path class="ln" stroke-width="1.8" d="M${pt(x, t.y - t.h + 11)} ${Array.from({ length: Math.round(t.w / 18) }, (_, k) =>
        `q 9 11 18 0`).join(' ')}"/>`;
    // piped dots along the tier
    const dots = Math.round(t.w / 15);
    for (let k = 0; k < dots; k++) {
      body += `<circle class="a" opacity=".85" cx="${r2(x + 9 + k * (t.w - 18) / (dots - 1))}" cy="${t.y - 12}" r="2.4"/>`;
    }
    body += `</g>`;
    css += `.${cls} .tier.t${i}{animation:gcRise .55s cubic-bezier(.2,1.1,.35,1) ${r2(.15 + i * .22)}s both}\n`;
  });

  // candles on the top tier
  const C = 5;
  let candles = '';
  for (let i = 0; i < C; i++) {
    const x = 120 - 26 + i * 13;
    candles += `<g class="cd c${i}">
      <rect class="pale" x="${x - 3}" y="80" width="6" height="26" rx="1.5"/>
      <rect class="ln" stroke-width="1.5" x="${x - 3}" y="80" width="6" height="26" rx="1.5"/>
      <path class="as" stroke-width="2.4" d="M${pt(x - 3, 88)} h6"/>
      <path class="a fm" d="M${pt(x, 78)} c-5 -5 -1.5 -10 0 -12 c1.5 2 5 7 0 12 Z"/>
    </g>`;
    css += `.${cls} .cd.c${i}{animation:gcRise .4s ease-out ${r2(.95 + i * .09)}s both}\n`;
    css += `.${cls} .cd.c${i} .fm{animation:gcFlame .42s cubic-bezier(.2,1.5,.4,1) ${r2(1.6 + i * .16)}s both}\n`;
  }

  // confetti settling on the board
  let conf = '';
  for (let i = 0; i < 22; i++) {
    const x = 26 + rnd() * 188, y = 252 + rnd() * 26, a = rnd() * 180;
    conf += place(x, y, a, `cf k${i}`,
      `<rect x="0" y="0" width="8" height="4" rx="1.2" fill="${i % 3 ? 'var(--accent,#c76a1f)' : 'currentColor'}" opacity=".75"/>`);
    css += `.${cls} .cf.k${i}{animation:gcFall 1.1s cubic-bezier(.3,.5,.4,1) ${r2(1.5 + rnd() * 1.1)}s both}\n`;
  }

  const full = `${body}<g class="candles">${candles}</g>
<path class="ln" stroke-width="2.4" d="M18 236 h204"/>
<g class="confetti">${conf}</g>`;

  const css2 = `
${KF.rise(26)}${KF.fall(-58)}${KF.fade}
@keyframes gcFlame{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:1}}
${BOX(cls, '.fm')}${BOX(cls, '.cf')}
.${cls} path[stroke-width="2.4"]{animation:gcFade .5s ease-out both}
${css}`;
  return doc({ cls, title: 'A three-tier cake with five lit candles', css: css2, body: full });
}

// ============================================================ birthday · 2
function balloons() {
  const cls = 'gc-balloons';
  const rnd = rng(88);
  const N = 9;
  let body = '', css = '';
  const spots = [
    [70, 86], [120, 62], [170, 90], [46, 126], [196, 132],
    [96, 116], [146, 116], [74, 158], [166, 162],
  ];
  spots.forEach(([x, y], i) => {
    const rx = 20 + rnd() * 5, ry = rx * 1.2;
    const accent = i % 3 === 0;
    const knotY = y + ry;
    body += `<g class="bl b${i}">
      <path class="ln" stroke-width="1.4" opacity=".6" d="M${pt(x, knotY + 5)} c ${pt(8, 28)} ${pt(-8, 52)} ${pt(2 + (rnd() - .5) * 14, 96)}"/>
      <ellipse class="${accent ? 'a' : 'mid'}" cx="${x}" cy="${y}" rx="${r2(rx)}" ry="${r2(ry)}"/>
      <ellipse class="ln" stroke-width="1.8" cx="${x}" cy="${y}" rx="${r2(rx)}" ry="${r2(ry)}"/>
      <path class="pale" opacity=".65" d="M${pt(x - rx * .45, y - ry * .35)} a ${r2(rx * .3)} ${r2(ry * .28)} 0 0 1 ${pt(rx * .3, -ry * .18)}"/>
      <path class="ln" stroke-width="1.5" d="M${pt(x - 4, knotY)} l4 5 l4 -5 Z"/>
    </g>`;
    css += `.${cls} .bl.b${i}{animation:gcFloat .95s cubic-bezier(.25,.9,.3,1) ${r2(.1 + i * .13)}s both}\n`;
  });

  const css2 = `
@keyframes gcFloat{from{transform:translateY(120px) rotate(${-6}deg);opacity:0}
  30%{opacity:1}
  72%{transform:translateY(-9px) rotate(2deg)}
  to{transform:translateY(0) rotate(0);opacity:1}}
${BOX(cls, '.bl')}
${css}`;
  return doc({ cls, title: 'A bunch of balloons drifting up', css: css2, body });
}

// ============================================================ birthday · 3
function garland() {
  const cls = 'gc-garland';
  const rnd = rng(404);
  let body = '', css = '';
  // three catenary strings of bunting
  const strings = [
    { y0: 62, sag: 40, n: 9 }, { y0: 116, sag: 34, n: 8 }, { y0: 170, sag: 28, n: 7 },
  ];
  strings.forEach((s, si) => {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, x = 16 + t * 208;
      pts.push([x, s.y0 + Math.sin(t * Math.PI) * s.sag]);
    }
    const d = 'M' + pts.map(([x, y]) => pt(x, y)).join(' L');
    const len = 260;
    body += `<path class="ln str v${si}" stroke-width="1.8" stroke-dasharray="${len}" d="${d}"/>`;
    css += `.${cls} .str.v${si}{animation:gcDrawStr 1s ease-out ${r2(.1 + si * .28)}s both}\n`;

    for (let i = 0; i < s.n; i++) {
      const t = (i + 0.5) / s.n;
      const x = 16 + t * 208, y = s.y0 + Math.sin(t * Math.PI) * s.sag;
      const w = 13, h = 19;
      const accent = (i + si) % 3 === 0;
      body += place(x, y, 0, `flag g${si}_${i}`,
        `<path class="${accent ? 'a' : 'mid'}" d="M${-w / 2} 0 h${w} l${-w / 2} ${h} Z"/>
         <path class="ln" stroke-width="1.4" d="M${-w / 2} 0 h${w} l${-w / 2} ${h} Z"/>`);
      css += `.${cls} .flag.g${si}_${i}{animation:gcDropFlag .5s cubic-bezier(.25,1.2,.4,1) ${r2(.7 + si * .28 + i * .06)}s both}\n`;
    }
  });

  let conf = '';
  for (let i = 0; i < 26; i++) {
    const x = 20 + rnd() * 200, y = 210 + rnd() * 78, a = rnd() * 180;
    conf += place(x, y, a, `cf k${i}`,
      `<rect x="0" y="0" width="9" height="4.5" rx="1.4" fill="${i % 3 ? 'var(--accent,#c76a1f)' : 'currentColor'}" opacity=".7"/>`);
    css += `.${cls} .cf.k${i}{animation:gcFall 1.2s cubic-bezier(.3,.5,.4,1) ${r2(1.4 + rnd() * 1.3)}s both}\n`;
  }

  const css2 = `
@keyframes gcDrawStr{from{stroke-dashoffset:260}to{stroke-dashoffset:0}}
@keyframes gcFlagIn{from{transform:scaleY(0) rotate(-8deg);opacity:0}to{transform:scaleY(1) rotate(0);opacity:1}}
${KF.fall(-70)}
${BOX(cls, '.cf')}
.${cls} .flag{transform-box:fill-box;transform-origin:50% 0}
${css.replace(/gcDropFlag/g, 'gcFlagIn')}`;
  return doc({ cls, title: 'Three strings of bunting with confetti settling below', css: css2, body: `<g class="conf">${conf}</g>${body}` });
}

// ============================================================ newyear · 1
function fireworks() {
  const cls = 'gc-fireworks';
  const rnd = rng(1231);
  let body = '', css = '';
  const bursts = [
    { x: 120, y: 92, r: 62, n: 30, delay: .2 },
    { x: 56, y: 140, r: 40, n: 22, delay: 1.0 },
    { x: 186, y: 128, r: 44, n: 24, delay: 1.6 },
  ];
  bursts.forEach((b, bi) => {
    let rays = '';
    for (let i = 0; i < b.n; i++) {
      const ang = (360 / b.n) * i + rnd() * 4;
      const inner = b.r * 0.24, outer = b.r * (0.78 + rnd() * 0.28);
      const [x1, y1] = on(b.x, b.y, ang, inner);
      const [x2, y2] = on(b.x, b.y, ang, outer);
      const [dx, dy] = on(b.x, b.y, ang, outer + 5);
      rays += `<path class="ln ray" stroke-width="${i % 3 ? 1.3 : 1.8}" opacity="${i % 3 ? '.5' : '.85'}" d="M${pt(x1, y1)} L${pt(x2, y2)}"/>`;
      rays += `<circle class="${i % 4 === 0 ? 'a' : 'ln'}" ${i % 4 === 0 ? '' : 'fill="currentColor" stroke="none"'} cx="${r2(dx)}" cy="${r2(dy)}" r="${r2(1.2 + rnd() * 1.3)}" opacity=".8"/>`;
    }
    body += `<g class="burst u${bi}">${rays}<circle class="a" cx="${b.x}" cy="${b.y}" r="3.4"/></g>`;
    css += `.${cls} .burst.u${bi}{animation:gcBurst 1.1s cubic-bezier(.15,.85,.3,1) ${b.delay}s both}\n`;
  });

  // a skyline for the bursts to sit above
  let sky = '';
  let x = 8;
  while (x < 232) {
    const w = 14 + rnd() * 22, h = 24 + rnd() * 54;
    sky += `<rect x="${r2(x)}" y="${r2(268 - h)}" width="${r2(w)}" height="${r2(h)}" fill="currentColor" opacity=".82"/>`;
    for (let wy = 268 - h + 8; wy < 262; wy += 11) {
      for (let wx = x + 4; wx < x + w - 5; wx += 9) {
        if (rnd() > .45) sky += `<rect x="${r2(wx)}" y="${r2(wy)}" width="3.4" height="4.4" fill="var(--accent,#9a7b28)" opacity=".9"/>`;
      }
    }
    x += w + 2 + rnd() * 5;
  }

  const full = `<g class="sky">${sky}<path class="ln" stroke-width="2.2" d="M4 268 h232"/></g>${body}`;
  const css2 = `
@keyframes gcBurst{from{transform:scale(.05);opacity:0}18%{opacity:1}to{transform:scale(1);opacity:1}}
${KF.fade}
${BOX(cls, '.burst')}
.${cls} .sky{animation:gcFade .8s ease-out both}
${css}`;
  return doc({ cls, title: 'Fireworks bursting over a city skyline', css: css2, body: full });
}

// ============================================================ newyear · 2
function clock() {
  const cls = 'gc-clock', cx = 120, cy = 142, R = 82;
  let ticks = '', css = '';
  for (let i = 0; i < 60; i++) {
    const ang = i * 6 - 90;
    const big = i % 5 === 0;
    const [x1, y1] = on(cx, cy, ang, R - (big ? 15 : 8));
    const [x2, y2] = on(cx, cy, ang, R - 3);
    ticks += `<path class="ln tk n${i}" stroke-width="${big ? 2.4 : 1.1}" opacity="${big ? 1 : .5}" d="M${pt(x1, y1)} L${pt(x2, y2)}"/>`;
  }
  css += stagger(cls, '.tk', 'gcFade', { dur: .3, ease: 'ease-out', step: .012, base: .35, n: 60 })
    .replace(/\.tk\.i(\d+)/g, '.tk.n$1');

  // filigree ring
  let fil = '';
  const F = 24;
  for (let i = 0; i < F; i++) {
    const a = (360 / F) * i;
    const [x, y] = on(cx, cy, a, R + 12);
    fil += `<g transform="translate(${r2(x)} ${r2(y)}) rotate(${r2(a + 90)})">
      <path class="ln" stroke-width="1.3" opacity=".55" d="M0 0 c -5 -4 -5 -10 0 -13 c 5 3 5 9 0 13 Z"/></g>`;
  }

  const body = `
<circle class="pale" cx="${cx}" cy="${cy}" r="${R}"/>
<g class="fil">${fil}</g>
<circle class="ln ring" stroke-width="2.6" cx="${cx}" cy="${cy}" r="${R}"/>
<circle class="ln ring2" stroke-width="1.3" opacity=".4" cx="${cx}" cy="${cy}" r="${R - 20}"/>
<g class="ticks">${ticks}</g>
<g class="hands">
  <path class="ln hh" stroke-width="4.4" d="M${pt(cx, cy)} L${pt(cx, cy - 44)}"/>
  <path class="as mh" stroke-width="3" d="M${pt(cx, cy)} L${pt(cx, cy - 64)}"/>
  <circle class="a" cx="${cx}" cy="${cy}" r="5"/>
</g>
<g class="glint">
  ${[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => {
    const [x1, y1] = on(cx, cy, a, R + 24);
    const [x2, y2] = on(cx, cy, a, R + 34 + (i % 2 ? 0 : 8));
    return `<path class="as g${i}" stroke-width="2" opacity=".7" d="M${pt(x1, y1)} L${pt(x2, y2)}"/>`;
  }).join('')}
</g>`;

  const css2 = `
${KF.fade}
@keyframes gcSweepH{from{transform:rotate(-300deg)}to{transform:rotate(0)}}
@keyframes gcSweepM{from{transform:rotate(-1080deg)}to{transform:rotate(0)}}
@keyframes gcGlint{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:.7}}
.${cls} .hh,.${cls} .mh{transform-box:fill-box;transform-origin:50% 100%}
${BOX(cls, '.glint path')}
.${cls} circle.pale,.${cls} .ring{animation:gcFade .6s ease-out both}
.${cls} .ring2{animation:gcFade .6s ease-out .3s both}
.${cls} .fil{animation:gcFade .8s ease-out 1.1s both}
.${cls} .hh{animation:gcSweepH 2.1s cubic-bezier(.3,.05,.2,1) 1.15s both}
.${cls} .mh{animation:gcSweepM 2.4s cubic-bezier(.3,.05,.2,1) 1.15s both}
.${cls} .hands circle{animation:gcFade .4s ease-out 1.1s both}
${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `.${cls} .glint .g${i}{animation:gcGlint .5s cubic-bezier(.2,1.4,.4,1) ${r2(3.5 + i * .05)}s both}`).join('\n')}
${css}`;
  return doc({ cls, title: 'An ornate clock sweeping to midnight', css: css2, body });
}

// ============================================================ newyear · 3
function toast() {
  const cls = 'gc-toast';
  const rnd = rng(2027);
  const LX = 92, RX = 148;
  let bubbles = '', css = '';
  for (let i = 0; i < 34; i++) {
    const left = i % 2 === 0;
    const bx = (left ? LX : RX) + (rnd() - .5) * 30;
    const by = 152 + rnd() * 34;
    bubbles += `<circle class="bb m${i}" cx="${r2(bx)}" cy="${r2(by)}" r="${r2(1.2 + rnd() * 1.8)}" fill="var(--accent,#9a7b28)" opacity=".75"/>`;
    css += `.${cls} .bb.m${i}{animation:gcBub 1.4s ease-out ${r2(1.6 + rnd() * 1.4)}s both}\n`;
  }
  const glass = (x) => `
    <path class="pale" d="M${x - 26} 116 h52 l-9 62 a17 17 0 0 1 -34 0 Z"/>
    <path class="a" opacity=".3" d="M${x - 20} 150 h40 l-6 28 a13 13 0 0 1 -28 0 Z"/>
    <path class="ln" stroke-width="2.2" d="M${x - 26} 116 h52 l-9 62 a17 17 0 0 1 -34 0 Z"/>
    <path class="ln" stroke-width="2.2" d="M${x} 194 v34"/>
    <path class="ln" stroke-width="2.2" d="M${x - 19} 234 h38"/>
    <path class="ln" stroke-width="1.3" opacity=".4" d="M${x - 17} 124 l5 34"/>`;

  const body = `
<g class="left">${glass(LX)}</g>
<g class="right">${glass(RX)}</g>
<g class="bubbles">${bubbles}</g>
<g class="spark">
  ${[[120, 100, 21], [100, 86, 13], [142, 90, 15]].map(([x, y, l], i) =>
    `<g class="sp s${i}"><path class="as" stroke-width="2.2" d="M${pt(x, y - l)} v${r2(l * 2)} M${pt(x - l, y)} h${r2(l * 2)} M${pt(x - l * .7, y - l * .7)} l${r2(l * 1.4)} ${r2(l * 1.4)} M${pt(x + l * .7, y - l * .7)} l${r2(-l * 1.4)} ${r2(l * 1.4)}"/></g>`).join('')}
</g>`;

  const css2 = `
@keyframes gcTiltL{from{transform:translateX(-76px) rotate(-18deg);opacity:0}
  62%{opacity:1;transform:translateX(7px) rotate(5deg)}to{transform:translateX(0) rotate(0);opacity:1}}
@keyframes gcTiltR{from{transform:translateX(76px) rotate(18deg);opacity:0}
  62%{opacity:1;transform:translateX(-7px) rotate(-5deg)}to{transform:translateX(0) rotate(0);opacity:1}}
@keyframes gcBub{from{transform:translateY(30px) scale(.3);opacity:0}30%{opacity:.75}to{transform:translateY(0) scale(1);opacity:.75}}
@keyframes gcSpark{0%{transform:scale(0);opacity:0}45%{transform:scale(1.15);opacity:1}to{transform:scale(1);opacity:.85}}
${BOX(cls, '.bb')}${BOX(cls, '.sp')}
.${cls} .left,.${cls} .right{transform-box:fill-box;transform-origin:50% 100%}
.${cls} .left{animation:gcTiltL 1.1s cubic-bezier(.25,.9,.3,1) .15s both}
.${cls} .right{animation:gcTiltR 1.1s cubic-bezier(.25,.9,.3,1) .15s both}
${[0, 1, 2].map((i) => `.${cls} .spark .s${i}{animation:gcSpark .6s cubic-bezier(.2,1.3,.4,1) ${r2(1.2 + i * .1)}s both}`).join('\n')}
${css}`;
  return doc({ cls, title: 'Two glasses meeting in a toast', css: css2, body });
}

// ============================================================= generic · 1
function bouquet() {
  const cls = 'gc-bouquet';
  const rnd = rng(600);
  let body = '', css = '';
  const blooms = [
    { x: 120, y: 74, r: 25, p: 12 }, { x: 76, y: 104, r: 20, p: 10 },
    { x: 164, y: 100, r: 21, p: 11 }, { x: 96, y: 142, r: 16, p: 9 },
    { x: 150, y: 146, r: 17, p: 9 },
  ];
  // stems first, so the blooms sit on top
  blooms.forEach((b, i) => {
    body += `<path class="ln st s${i}" stroke-width="1.9" stroke-dasharray="150"
      d="M120 236 C ${pt(120 + (b.x - 120) * .3, 200)} ${pt(b.x, 178)} ${pt(b.x, b.y + b.r - 2)}"/>`;
    css += `.${cls} .st.s${i}{animation:gcStem .8s ease-out ${r2(.2 + i * .14)}s both}\n`;
  });
  // leaves on the stems
  for (let i = 0; i < 9; i++) {
    const t = rnd(), x = 120 + (rnd() - .5) * 74, y = 172 + rnd() * 52;
    const tilt = (x > 120 ? 40 : -40) + (rnd() - .5) * 30;
    body += place(x, y, tilt, `lf q${i}`,
      `<path class="pale" d="M0 0 C 9 -7 16 -4 22 2 C 14 8 5 7 0 0 Z"/>
       <path class="ln" stroke-width="1.6" d="M0 0 C 9 -7 16 -4 22 2 C 14 8 5 7 0 0 Z"/>
       <path class="ln" stroke-width="1" opacity=".5" d="M0 0 C 8 0 15 1 22 2"/>`);
    css += `.${cls} .lf.q${i}{animation:gcPop .45s cubic-bezier(.2,1.3,.4,1) ${r2(1.0 + i * .07)}s both}\n`;
  }
  blooms.forEach((b, i) => {
    let petals = '';
    for (let p = 0; p < b.p; p++) {
      const a = (360 / b.p) * p + (rnd() - .5) * 6;
      petals += `<g transform="rotate(${r2(a)} ${b.x} ${b.y})">
        <ellipse class="${i % 2 ? 'pale' : 'mid'}" cx="${b.x}" cy="${r2(b.y - b.r * .58)}" rx="${r2(b.r * .3)}" ry="${r2(b.r * .56)}"/>
        <ellipse class="ln" stroke-width="1.3" cx="${b.x}" cy="${r2(b.y - b.r * .58)}" rx="${r2(b.r * .3)}" ry="${r2(b.r * .56)}"/>
      </g>`;
    }
    body += `<g class="bloom w${i}">${petals}<circle class="a" cx="${b.x}" cy="${b.y}" r="${r2(b.r * .3)}"/>
      <circle class="ln" stroke-width="1.4" cx="${b.x}" cy="${b.y}" r="${r2(b.r * .3)}"/></g>`;
    css += `.${cls} .bloom.w${i}{animation:gcBloom .7s cubic-bezier(.2,1.15,.35,1) ${r2(1.15 + i * .17)}s both}\n`;
  });

  const full = `${body}
<g class="wrap">
  <path class="mid" d="M92 232 h56 l-14 44 h-28 Z"/>
  <path class="ln" stroke-width="2.2" d="M92 232 h56 l-14 44 h-28 Z"/>
  <path class="as" stroke-width="2.6" d="M96 248 h48"/>
</g>`;
  const css2 = `
${KF.pop}${KF.fade}
@keyframes gcStem{from{stroke-dashoffset:150}to{stroke-dashoffset:0}}
@keyframes gcBloom{from{transform:scale(.05) rotate(-40deg);opacity:0}to{transform:scale(1) rotate(0);opacity:1}}
${BOX(cls, '.bloom')}${BOX(cls, '.lf')}
.${cls} .wrap{animation:gcFade .5s ease-out both}
${css}`;
  return doc({ cls, title: 'A bouquet of flowers opening', css: css2, body: full });
}

// ============================================================= generic · 2
function sunrise() {
  const cls = 'gc-sunrise';
  const rnd = rng(31415);
  const cx = 120, cy = 128;
  let rays = '', css = '';
  const N = 36;
  for (let i = 0; i < N; i++) {
    const a = (360 / N) * i;
    const long = i % 3 === 0;
    const [x1, y1] = on(cx, cy, a, 44);
    const [x2, y2] = on(cx, cy, a, long ? 74 : 60);
    rays += `<path class="as ry r${i}" stroke-width="${long ? 2 : 1.2}" opacity="${long ? .85 : .5}" d="M${pt(x1, y1)} L${pt(x2, y2)}"/>`;
  }
  css += stagger(cls, '.ry', 'gcRay', { dur: .5, step: .022, base: 1.05, n: N }).replace(/\.ry\.i(\d+)/g, '.ry.r$1');

  // hills, back to front, each stippled
  const hills = [
    { y: 196, amp: 22, fill: 'pale', seed: 3, dots: 60 },
    { y: 224, amp: 28, fill: 'mid', seed: 9, dots: 80 },
    { y: 254, amp: 20, fill: 'pale', seed: 17, dots: 70 },
  ];
  let hillSvg = '';
  hills.forEach((h, i) => {
    const q = rng(h.seed);
    const pts = [];
    for (let k = 0; k <= 24; k++) {
      const x = -6 + (k / 24) * 252;
      pts.push([x, h.y - Math.sin((k / 24) * Math.PI * (1 + i * .4) + i) * h.amp - q() * 5]);
    }
    const d = `M-6 ${H} L` + pts.map(([x, y]) => pt(x, y)).join(' L') + ` L246 ${H} Z`;
    let stip = '';
    for (let s = 0; s < h.dots; s++) {
      const t = q(), x = -6 + t * 252;
      const top = h.y - Math.sin(t * Math.PI * (1 + i * .4) + i) * h.amp;
      const y = top + 6 + q() * (H - top - 12);
      if (y > H - 4) continue;
      stip += `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(.6 + q() * .9)}" fill="currentColor" opacity=".25"/>`;
    }
    hillSvg += `<g class="hill h${i}"><path class="${h.fill}" d="${d}"/><path class="ln" stroke-width="1.7" opacity=".8" d="${d}"/>${stip}</g>`;
    css += `.${cls} .hill.h${i}{animation:gcHill .8s cubic-bezier(.2,.9,.3,1) ${r2(.15 + i * .18)}s both}\n`;
  });

  let birds = '';
  [[64, 82, 1], [88, 68, .8], [156, 76, .9]].forEach(([x, y, s], i) => {
    birds += `<path class="ln bd d${i}" stroke-width="1.7" transform="translate(${x} ${y}) scale(${s})" d="M0 0 c 5 -6 9 -6 13 0 c 4 -6 8 -6 13 0"/>`;
    css += `.${cls} .bd.d${i}{animation:gcFade .6s ease-out ${r2(2.5 + i * .2)}s both}\n`;
  });

  const body = `<g class="rays">${rays}</g>
<circle class="pale sun" cx="${cx}" cy="${cy}" r="40"/>
<path class="a sun3" opacity=".22" d="M${pt(cx - 40, cy)} a40 40 0 0 0 80 0 Z"/>
<circle class="as sun2" stroke-width="3" cx="${cx}" cy="${cy}" r="40"/>
<circle class="as sun4" stroke-width="1.2" opacity=".5" cx="${cx}" cy="${cy}" r="31"/>
${hillSvg}${birds}`;

  const css2 = `
${KF.fade}
@keyframes gcRay{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:inherit}}
@keyframes gcSun{from{transform:translateY(58px) scale(.7);opacity:0}to{transform:translateY(0) scale(1);opacity:1}}
@keyframes gcHill{from{transform:translateY(44px);opacity:0}to{transform:translateY(0);opacity:1}}
${BOX(cls, '.ry')}${BOX(cls, '.hill')}
.${cls} .sun,.${cls} .sun2,.${cls} .sun3,.${cls} .sun4{transform-box:fill-box;transform-origin:50% 50%;animation:gcSun 1s cubic-bezier(.2,.9,.3,1) .35s both}
${css}`;
  return doc({ cls, title: 'A sun rising over stippled hills', css: css2, body });
}

// ============================================================= generic · 3
function branch() {
  const cls = 'gc-branch';
  const rnd = rng(777);
  let body = '', css = '';
  const seq = [[8, 262], [52, 244], [94, 230], [136, 214], [176, 194], [208, 168], [232, 128]];
  const spine = `M${pt(...seq[0])} C ${pt(...seq[1])} ${pt(...seq[2])} ${pt(...seq[3])} C ${pt(...seq[4])} ${pt(...seq[5])} ${pt(...seq[6])}`;
  const along = (t) => {
    const f = t * (seq.length - 1), i = Math.min(seq.length - 2, Math.floor(f)), k = f - i;
    return [seq[i][0] + (seq[i + 1][0] - seq[i][0]) * k, seq[i][1] + (seq[i + 1][1] - seq[i][1]) * k];
  };

  const N = 40;
  for (let i = 0; i < N; i++) {
    const [x, y] = along(0.04 + (i / N) * 0.94);
    const up = i % 2 === 0;
    const tilt = (up ? -58 : -122) + (rnd() - .5) * 32;
    const len = 18 + rnd() * 12;
    body += place(x, y, tilt, `lf i${i}`,
      `<path class="${i % 3 ? 'pale' : 'mid'}" d="M0 0 C ${pt(6, -len * .45)} ${pt(5, -len * .8)} ${pt(0, -len)} C ${pt(-5, -len * .8)} ${pt(-6, -len * .45)} 0 0 Z"/>
       <path class="ln" stroke-width="1.5" d="M0 0 C ${pt(6, -len * .45)} ${pt(5, -len * .8)} ${pt(0, -len)} C ${pt(-5, -len * .8)} ${pt(-6, -len * .45)} 0 0 Z"/>
       <path class="ln" stroke-width=".9" opacity=".45" d="M0 0 V${r2(-len)}"/>`);
  }
  css += stagger(cls, '.lf', 'gcPop', { dur: .42, step: .045, base: 1.0, n: N });

  let buds = '';
  for (let i = 0; i < 7; i++) {
    const [x, y] = along(0.12 + rnd() * 0.8);
    buds += place(x + (rnd() - .5) * 12, y - 9 - rnd() * 9, 0, `bud p${i}`,
      `<circle class="a" cx="0" cy="0" r="${r2(3 + rnd() * 1.6)}"/>`);
    css += `.${cls} .bud.p${i}{animation:gcPop .45s cubic-bezier(.2,1.4,.4,1) ${r2(2.5 + i * .09)}s both}\n`;
  }

  /* A songbird, built from primitives so the silhouette stays honest.
     Local origin is where the feet meet the branch. */
  const bird = (s2) => `
    <g transform="scale(${s2})">
      <path class="ln" stroke-width="1.6" d="M-3 0 v-7 M5 0 v-7"/>
      <path class="mid" d="M-13 -13 c -9 -2 -18 1 -24 5 c 7 3 15 5 22 4 Z"/>
      <path class="ln" stroke-width="1.6" d="M-13 -13 c -9 -2 -18 1 -24 5 c 7 3 15 5 22 4 Z"/>
      <ellipse class="pale" cx="0" cy="-14" rx="16" ry="11"/>
      <ellipse class="ln" stroke-width="1.8" cx="0" cy="-14" rx="16" ry="11"/>
      <circle class="pale" cx="14" cy="-27" r="9"/>
      <circle class="ln" stroke-width="1.8" cx="14" cy="-27" r="9"/>
      <path class="a" d="M22 -28 l11 3 l-11 4 Z"/>
      <path class="ln" stroke-width="1.5" d="M22 -28 l11 3 l-11 4 Z"/>
      <path class="mid" d="M-6 -19 c 8 -5 16 -2 19 5 c -7 6 -16 4 -19 -5 Z"/>
      <path class="ln" stroke-width="1.5" d="M-6 -19 c 8 -5 16 -2 19 5 c -7 6 -16 4 -19 -5 Z"/>
      <circle cx="17" cy="-30" r="1.8" fill="currentColor"/>
    </g>`;

  const body2 = `
<path class="ln spine" stroke-width="3.8" stroke-dasharray="320" d="${spine}"/>
${body}<g class="buds">${buds}</g>
${place(70, 238, 0, 'bd b1', bird(1.45))}
${place(196, 156, 0, 'bd b2', bird(-1.15).replace('scale(-1.15)', 'scale(-1.15 1.15)'))}`;

  const css2 = `
${KF.pop}
@keyframes gcSpine{from{stroke-dashoffset:320}to{stroke-dashoffset:0}}
@keyframes gcLand{from{transform:translate(-24px,-42px) rotate(-12deg);opacity:0}
  58%{opacity:1}to{transform:translate(0,0) rotate(0);opacity:1}}
${BOX(cls, '.lf')}${BOX(cls, '.bud')}
.${cls} .spine{animation:gcSpine 1.1s ease-out .1s both}
.${cls} .bd{transform-box:fill-box;transform-origin:50% 100%}
.${cls} .bd.b1{animation:gcLand .9s cubic-bezier(.25,.9,.3,1) 2.7s both}
.${cls} .bd.b2{animation:gcLand .9s cubic-bezier(.25,.9,.3,1) 3.05s both}
${css}`;
  return doc({ cls, title: 'Two birds landing on a leafing branch', css: css2, body: body2 });
}

// ---------------------------------------------------------------- write out
const LIBRARY = {
  // a new card starts with the first name in the alphabet, so "frosted-window" is the default
  christmas: { 'snow-globe': snowGlobe, 'wreath': wreath, 'frosted-window': frostWindow,
               'mountain-village': village, 'reindeer': reindeer, 'hanging-baubles': baubles,
               'lebkuchen-house': gingerbread, 'lit-candles': adventCandles },
  birthday:  { 'cake': cake, 'balloons': balloons, 'bunting': garland },
  newyear:   { 'fireworks': fireworks, 'midnight-clock': clock, 'toast': toast },
  generic:   { 'bouquet': bouquet, 'sunrise': sunrise, 'branch': branch },
};

fs.rmSync(OUT, { recursive: true, force: true });
let n = 0;
for (const [occ, pieces] of Object.entries(LIBRARY)) {
  fs.mkdirSync(path.join(OUT, occ), { recursive: true });
  for (const [name, fn] of Object.entries(pieces)) {
    const file = path.join(OUT, occ, name + '.svg');
    fs.writeFileSync(file, fn());
    console.log(`  · ${occ}/${name}.svg  ${(fs.statSync(file).size / 1024).toFixed(1)} kB`);
    n++;
  }
}
console.log(`\n${n} inside pictures in engine/insides/`);
