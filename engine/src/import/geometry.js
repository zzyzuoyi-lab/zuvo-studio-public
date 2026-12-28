// PowerPoint geometry -> custom shape paths (studio/path.js format: M/L/C/Q/Z in a
// 0..1000 box). Used by the PPTX importer for freeforms (custGeom) and for preset
// shapes the deck model has no native kind for, so they keep their outline and stay
// editable vector shapes (and export back as native PowerPoint freeforms).

import { ooxml } from '../runtime/extract.js';

const { local, kids, kid, findAll, attr } = ooxml;
const B = 1000;
const f1 = (v) => Math.round(v * 10) / 10;
const pt = (x, y) => `${f1(x)} ${f1(y)}`;
const poly = (pts) => `M ${pts.map(([x, y]) => pt(x, y)).join(' L ')} Z`;

// Elliptic arc as cubic segments (<= 90 degrees each). Angles in degrees, clockwise from +x (y down).
function arcCubics(cx, cy, rx, ry, a0, sweep) {
  const segs = Math.max(1, Math.ceil(Math.abs(sweep) / 90));
  const step = (sweep / segs) * Math.PI / 180;
  let a = a0 * Math.PI / 180;
  let out = '';
  for (let i = 0; i < segs; i++) {
    const b = a + step, k = (4 / 3) * Math.tan((b - a) / 4);
    const p0 = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)], p3 = [cx + rx * Math.cos(b), cy + ry * Math.sin(b)];
    const c1 = [p0[0] - k * rx * Math.sin(a), p0[1] + k * ry * Math.cos(a)];
    const c2 = [p3[0] + k * rx * Math.sin(b), p3[1] - k * ry * Math.cos(b)];
    out += ` C ${pt(...c1)} ${pt(...c2)} ${pt(...p3)}`;
    a = b;
  }
  return out;
}
const ellipse = (cx, cy, rx, ry) => `M ${pt(cx + rx, cy)}${arcCubics(cx, cy, rx, ry, 0, 360)} Z`;
const ellipseRev = (cx, cy, rx, ry) => `M ${pt(cx + rx, cy)}${arcCubics(cx, cy, rx, ry, 0, -360)} Z`;
function star(n, inner) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : 1, a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push([500 + 500 * r * Math.cos(a), 500 + 500 * r * Math.sin(a)]);
  }
  return poly(pts);
}

// Preset generators. g = { a: w/h, adj(name, def) -> value in 1/100000 }, ssx / ssy: the
// shorter side expressed in x / y box units. Default adjust values follow PowerPoint's.
const PRESETS = {
  rtTriangle: () => poly([[0, 0], [0, B], [B, B]]),
  triangle: (g) => { const x = g.adj('adj', 50000) / 100000 * B; return poly([[x, 0], [B, B], [0, B]]); },
  octagon: (g) => { const d = g.adj('adj', 29289) / 100000; const dx = d * g.ssx, dy = d * g.ssy; return poly([[dx, 0], [B - dx, 0], [B, dy], [B, B - dy], [B - dx, B], [dx, B], [0, B - dy], [0, dy]]); },
  pentagon: () => poly([[500, 0], [1000, 382], [809, 1000], [191, 1000], [0, 382]]),
  homePlate: (g) => { const d = Math.min(B, g.adj('adj', 50000) / 100000 * g.ssx); return poly([[0, 0], [B - d, 0], [B, 500], [B - d, B], [0, B]]); },
  chevron: (g) => { const d = Math.min(B / 2, g.adj('adj', 50000) / 100000 * g.ssx); return poly([[0, 0], [B - d, 0], [B, 500], [B - d, B], [0, B], [d, 500]]); },
  trapezoid: (g) => { const d = Math.min(B / 2, g.adj('adj', 25000) / 100000 * g.ssx); return poly([[0, B], [d, 0], [B - d, 0], [B, B]]); },
  parallelogram: (g) => { const d = Math.min(B, g.adj('adj', 25000) / 100000 * g.ssx); return poly([[d, 0], [B, 0], [B - d, B], [0, B]]); },
  rightArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B, g.adj('adj2', 50000) / 100000 * g.ssx); return poly([[0, 500 - t], [B - d, 500 - t], [B - d, 0], [B, 500], [B - d, B], [B - d, 500 + t], [0, 500 + t]]); },
  leftArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B, g.adj('adj2', 50000) / 100000 * g.ssx); return poly([[B, 500 - t], [d, 500 - t], [d, 0], [0, 500], [d, B], [d, 500 + t], [B, 500 + t]]); },
  upArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B, g.adj('adj2', 50000) / 100000 * g.ssy); return poly([[500 - t, B], [500 - t, d], [0, d], [500, 0], [B, d], [500 + t, d], [500 + t, B]]); },
  downArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B, g.adj('adj2', 50000) / 100000 * g.ssy); return poly([[500 - t, 0], [500 - t, B - d], [0, B - d], [500, B], [B, B - d], [500 + t, B - d], [500 + t, 0]]); },
  leftRightArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B / 2, g.adj('adj2', 50000) / 100000 * g.ssx); return poly([[0, 500], [d, 0], [d, 500 - t], [B - d, 500 - t], [B - d, 0], [B, 500], [B - d, B], [B - d, 500 + t], [d, 500 + t], [d, B]]); },
  upDownArrow: (g) => { const t = g.adj('adj1', 50000) / 200000 * B, d = Math.min(B / 2, g.adj('adj2', 50000) / 100000 * g.ssy); return poly([[500, 0], [B, d], [500 + t, d], [500 + t, B - d], [B, B - d], [500, B], [0, B - d], [500 - t, B - d], [500 - t, d], [0, d]]); },
  plus: (g) => { const dx = g.adj('adj', 25000) / 100000 * g.ssx, dy = g.adj('adj', 25000) / 100000 * g.ssy; return poly([[dx, 0], [B - dx, 0], [B - dx, dy], [B, dy], [B, B - dy], [B - dx, B - dy], [B - dx, B], [dx, B], [dx, B - dy], [0, B - dy], [0, dy], [dx, dy]]); },
  mathPlus: (g) => { const tx = g.adj('adj1', 23520) / 200000 * g.ssx, ty = g.adj('adj1', 23520) / 200000 * g.ssy, ex = 130, ey = 130; return poly([[500 - tx, ey], [500 + tx, ey], [500 + tx, 500 - ty], [B - ex, 500 - ty], [B - ex, 500 + ty], [500 + tx, 500 + ty], [500 + tx, B - ey], [500 - tx, B - ey], [500 - tx, 500 + ty], [ex, 500 + ty], [ex, 500 - ty], [500 - tx, 500 - ty]]); },
  mathMinus: (g) => { const t = g.adj('adj1', 23520) / 200000 * B; return poly([[130, 500 - t], [870, 500 - t], [870, 500 + t], [130, 500 + t]]); },
  mathEqual: (g) => { const t = g.adj('adj1', 23520) / 100000 * B, gap = g.adj('adj2', 11760) / 200000 * B; return `${poly([[130, 500 - gap - t], [870, 500 - gap - t], [870, 500 - gap], [130, 500 - gap]])} ${poly([[130, 500 + gap], [870, 500 + gap], [870, 500 + gap + t], [130, 500 + gap + t]])}`; },
  mathMultiply: (g) => {
    const t = g.adj('adj1', 23520) / 100000 * 500 * 0.75, c = 500, e = 150;
    // Two crossing bars as one outline.
    return poly([[e, e + t], [e + t, e], [c, c - t], [B - e - t, e], [B - e, e + t], [c + t, c], [B - e, B - e - t], [B - e - t, B - e], [c, c + t], [e + t, B - e], [e, B - e - t], [c - t, c]]);
  },
  star4: () => star(4, 0.25), star5: () => star(5, 0.382), star6: () => star(6, 0.5), star7: () => star(7, 0.6), star8: () => star(8, 0.7), star10: () => star(10, 0.75), star12: () => star(12, 0.75),
  teardrop: () => `M 500 0 L 1000 0 L 1000 500${arcCubics(500, 500, 500, 500, 0, 90)}${arcCubics(500, 500, 500, 500, 90, 90)}${arcCubics(500, 500, 500, 500, 180, 90)} Z`,
  heart: () => 'M 500 250 C 500 0 0 0 0 300 C 0 600 400 800 500 1000 C 600 800 1000 600 1000 300 C 1000 0 500 0 500 250 Z',
  pie: (g) => { const a1 = g.adj('adj1', 0) / 60000, a2 = g.adj('adj2', 16200000) / 60000; const sw = ((a2 - a1) % 360 + 360) % 360 || 360; const s = [500 + 500 * Math.cos(a1 * Math.PI / 180), 500 + 500 * Math.sin(a1 * Math.PI / 180)]; return `M 500 500 L ${pt(...s)}${arcCubics(500, 500, 500, 500, a1, sw)} Z`; },
  donut: (g) => { const dx = g.adj('adj', 25000) / 100000 * g.ssx, dy = g.adj('adj', 25000) / 100000 * g.ssy; return `${ellipse(500, 500, 500, 500)} ${ellipseRev(500, 500, 500 - dx, 500 - dy)}`; },
  blockArc: (g) => {
    const a1 = g.adj('adj1', 10800000) / 60000, a2 = g.adj('adj2', 0) / 60000, t = g.adj('adj3', 25000) / 100000;
    const sw = ((a2 - a1) % 360 + 360) % 360 || 360, rx = 500 - t * g.ssx, ry = 500 - t * g.ssy;
    const p = (r1x, r1y, a) => pt(500 + r1x * Math.cos(a * Math.PI / 180), 500 + r1y * Math.sin(a * Math.PI / 180));
    return `M ${p(500, 500, a1)}${arcCubics(500, 500, 500, 500, a1, sw)} L ${p(rx, ry, a1 + sw)}${arcCubics(500, 500, rx, ry, a1 + sw, -sw)} Z`;
  },
  frame: (g) => { const dx = g.adj('adj1', 12500) / 100000 * g.ssx, dy = g.adj('adj1', 12500) / 100000 * g.ssy; return `${poly([[0, 0], [B, 0], [B, B], [0, B]])} ${poly([[dx, dy], [dx, B - dy], [B - dx, B - dy], [B - dx, dy]])}`; },
  can: (g) => { const e = Math.min(500, g.adj('adj', 25000) / 100000 * g.ssy) / 2; return `M 0 ${f1(e)}${arcCubics(500, e, 500, e, 180, 180)} L 1000 ${f1(B - e)}${arcCubics(500, B - e, 500, e, 0, 180)} Z M 0 ${f1(e)}${arcCubics(500, e, 500, e, 180, -180)}`; },
  cube: (g) => { const dx = g.adj('adj', 25000) / 100000 * g.ssx, dy = g.adj('adj', 25000) / 100000 * g.ssy; return `${poly([[0, dy], [dx, 0], [B, 0], [B, B - dy], [B - dx, B], [0, B]])} M ${pt(0, dy)} L ${pt(B - dx, dy)} L ${pt(B, 0)} M ${pt(B - dx, dy)} L ${pt(B - dx, B)}`; },
  flowChartDocument: () => 'M 0 0 L 1000 0 L 1000 806 C 750 806 750 1000 500 1000 C 250 1000 250 806 0 900 Z',
  flowChartManualOperation: () => poly([[0,0],[B,0],[800,B],[200,B]]),
  flowChartMerge: () => poly([[0,0],[B,0],[500,B]]),
  flowChartExtract: () => poly([[500,0],[B,B],[0,B]]),
  flowChartDelay: () => 'M 0 0 L 500 0 C 776 0 1000 224 1000 500 C 1000 776 776 1000 500 1000 L 0 1000 Z',
  flowChartManualInput: () => poly([[0, 200], [B, 0], [B, B], [0, B]]),
  flowChartData: () => poly([[200, 0], [B, 0], [800, B], [0, B]]),
  wedgeRectCallout: (g) => callout(g, 'rect'),
  wedgeRoundRectCallout: (g) => callout(g, 'round'),
  wedgeEllipseCallout: (g) => callout(g, 'ellipse'),
  leftBrace: () => 'M 1000 0 C 750 0 500 40 500 120 L 500 380 C 500 460 250 500 0 500 C 250 500 500 540 500 620 L 500 880 C 500 960 750 1000 1000 1000',
  rightBrace: () => 'M 0 0 C 250 0 500 40 500 120 L 500 380 C 500 460 750 500 1000 500 C 750 500 500 540 500 620 L 500 880 C 500 960 250 1000 0 1000',
  leftBracket: () => 'M 1000 0 C 450 0 0 40 0 120 L 0 880 C 0 960 450 1000 1000 1000',
  rightBracket: () => 'M 0 0 C 550 0 1000 40 1000 120 L 1000 880 C 1000 960 550 1000 0 1000',
  arc: (g) => { const a1 = g.adj('adj1', 16200000) / 60000, a2 = g.adj('adj2', 0) / 60000; const sw = ((a2 - a1) % 360 + 360) % 360 || 360; return `M ${pt(500 + 500 * Math.cos(a1 * Math.PI / 180), 500 + 500 * Math.sin(a1 * Math.PI / 180))}${arcCubics(500, 500, 500, 500, a1, sw)}`; },
};
// Outline-only presets: never filled, whatever the shape's fill says.
export const STROKE_ONLY = new Set(['leftBrace', 'rightBrace', 'leftBracket', 'rightBracket', 'arc']);

function callout(g, body) {
  // Tail tip relative to the centre, in fractions of the size (PowerPoint defaults -20833 / 62500).
  const tx = 500 + g.adj('adj1', -20833) / 100000 * B, ty = 500 + g.adj('adj2', 62500) / 100000 * B;
  const tip = pt(tx, ty);
  if (body === 'ellipse') {
    const a = Math.atan2(ty - 500, tx - 500) * 180 / Math.PI;
    const s = (d) => pt(500 + 500 * Math.cos((a + d) * Math.PI / 180), 500 + 500 * Math.sin((a + d) * Math.PI / 180));
    return `M ${s(12)}${arcCubics(500, 500, 500, 500, a + 12, 336)} L ${tip} Z`;
  }
  // Tail leaves the side nearest the tip.
  const r = body === 'round' ? 167 : 0;
  const side = Math.abs(ty - 500) >= Math.abs(tx - 500) ? (ty > 500 ? 'b' : 't') : (tx > 500 ? 'r' : 'l');
  const near = (v) => Math.max(r + 60, Math.min(B - r - 140, v));
  const c = (x, y, a0) => (r ? arcCubics(x, y, r, r, a0, 90) : '');
  let d = `M ${pt(r, 0)}`;
  if (side === 't') { const x = near(tx); d += ` L ${pt(x, 0)} L ${tip} L ${pt(x + 80, 0)}`; }
  d += ` L ${pt(B - r, 0)}${c(B - r, r, 270)}`;
  if (side === 'r') { const y = near(ty); d += ` L ${pt(B, y)} L ${tip} L ${pt(B, y + 80)}`; }
  d += ` L ${pt(B, B - r)}${c(B - r, B - r, 0)}`;
  if (side === 'b') { const x = near(tx); d += ` L ${pt(x + 80, B)} L ${tip} L ${pt(x, B)}`; }
  d += ` L ${pt(r, B)}${c(r, B - r, 90)}`;
  if (side === 'l') { const y = near(ty); d += ` L ${pt(0, y + 80)} L ${tip} L ${pt(0, y)}`; }
  d += ` L ${pt(0, r)}${c(r, r, 180)} Z`;
  return d;
}

function adjReader(geom) {
  const vals = {};
  for (const gd of findAll(kid(geom, 'avLst'), 'gd')) {
    const m = /^val\s+(-?\d+)/.exec(attr(gd, 'fmla') || '');
    if (m) vals[attr(gd, 'name')] = Number(m[1]);
  }
  return (name, def) => (name in vals ? vals[name] : def);
}

export const hasPreset = (prst) => prst in PRESETS;
export function presetPath(prst, geom, w, h) {
  const gen = PRESETS[prst];
  if (!gen || !(w > 0) || !(h > 0)) return null;
  const ss = Math.min(w, h);
  return gen({ a: w / h, adj: adjReader(geom), ssx: (ss / w) * B, ssy: (ss / h) * B });
}

// a:custGeom -> {d, filled}. Coordinates are in each path's own w/h space (or the shape's
// EMU size when a path gives none); each is stretched to the 0..1000 box.
export function custGeomPath(custGeom, cx, cy) {
  const guides = {};
  for (const gd of findAll(kid(custGeom, 'gdLst'), 'gd')) {
    const m = /^val\s+(-?[\d.]+)/.exec(attr(gd, 'fmla') || '');
    if (m) guides[attr(gd, 'name')] = Number(m[1]);
  }
  const V = (v) => { const n = Number(v); if (Number.isFinite(n)) return n; if (v in guides) return guides[v]; throw new Error(`geometry guide ${v}`); };
  const parts = [];
  let filled = false;
  for (const p of kids(kid(custGeom, 'pathLst'), 'path')) {
    const pw = Number(attr(p, 'w')) || cx || 1, ph = Number(attr(p, 'h')) || cy || 1;
    const sx = B / pw, sy = B / ph;
    if (attr(p, 'fill') !== 'none') filled = true;
    const P = (el) => [V(attr(el, 'x')) * sx, V(attr(el, 'y')) * sy];
    let cur = [0, 0];
    for (const c of p.children || []) {
      if (!c.name) continue;
      const n = local(c.name);
      const pts = kids(c, 'pt').map(P);
      if (n === 'moveTo' && pts[0]) { parts.push(`M ${pt(...pts[0])}`); cur = pts[0]; }
      else if (n === 'lnTo' && pts[0]) { parts.push(`L ${pt(...pts[0])}`); cur = pts[0]; }
      else if (n === 'cubicBezTo' && pts.length === 3) { parts.push(`C ${pts.map((q) => pt(...q)).join(' ')}`); cur = pts[2]; }
      else if (n === 'quadBezTo' && pts.length === 2) { parts.push(`Q ${pts.map((q) => pt(...q)).join(' ')}`); cur = pts[1]; }
      else if (n === 'arcTo') {
        const wR = V(attr(c, 'wR')) * sx, hR = V(attr(c, 'hR')) * sy;
        const st = V(attr(c, 'stAng')) / 60000, sw = V(attr(c, 'swAng')) / 60000;
        const cxe = cur[0] - wR * Math.cos(st * Math.PI / 180), cye = cur[1] - hR * Math.sin(st * Math.PI / 180);
        if (sw) parts.push(arcCubics(cxe, cye, wR, hR, st, sw).trim());
        cur = [cxe + wR * Math.cos((st + sw) * Math.PI / 180), cye + hR * Math.sin((st + sw) * Math.PI / 180)];
      } else if (n === 'close') parts.push('Z');
    }
  }
  if (!parts.length || !parts[0].startsWith('M')) return null;
  return { d: parts.join(' '), filled };
}

// Mirror a box path (flipH: x -> 1000 - x, flipV: y -> 1000 - y).
export function flipPath(d, flipH, flipV) {
  if (!flipH && !flipV) return d;
  let i = 0;
  return d.replace(/-?\d+(?:\.\d+)?/g, (m) => { const v = Number(m); const out = i % 2 ? (flipV ? B - v : v) : (flipH ? B - v : v); i++; return String(f1(out)); });
}
