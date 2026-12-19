// Component library v0.1 (T-020 / T-026).
//
// A component is a pure function: (id, art direction, data) -> Deck JSON
// elements. Every element it returns carries
//   id    = `${instance}_${role}${index?}`  (stable, readable, addressable)
//   group = instance id                       (select / move / scope as one)
//   role  = what the element is for           (title, kpi_value, hero_image …)
//   motion, if it moves                       (native in PPTX, see motion.md)
// so a human can click one part in the Studio and an agent can be told "the
// second KPI value" without guessing. Nothing here is a picture of a slide:
// text stays text, numbers stay chart/table data.
//
// Source evidence for each component is in CATALOG[kind].evidence. Page
// numbers first came from ChatGPT's first pass over the four local reference
// decks; Claude checked every cited page against the originals in T-027 (page
// title, object counts, geometry; see docs/research/local-ppts/README.md).
// Layouts, copy and imagery here are original.

import { direction } from './directions.js';
import { scrim } from './png.js';

const W = 1280, H = 720, M = 80;
const CJK = /[㐀-鿿豈-﫿]/;
const r = Math.round;

function context(id, adId) {
  const D = direction(adId);
  const out = [];
  const add = (role, n, type, [x, y, w, h], props = {}) => {
    const e = { id: n == null ? `${id}_${role}` : `${id}_${role}${n}`, type, x: r(x), y: r(y), w: r(w), h: r(h), group: id, role, ...props };
    for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
    out.push(e);
    return e;
  };
  // Motion: kind = enter | hero | reveal | an explicit effect name.
  const mo = (kind = 'enter', trigger = 'after', delay = 0, duration) => {
    const effect = D.motion[kind] || kind;
    const dur = duration ?? (kind === 'hero' ? D.motion.heroDur : D.motion.dur);
    return { effect, trigger, delay: r(delay), duration: r(Math.min(5000, Math.max(100, dur))) };
  };
  const face = (kind, text = '') => {
    const t = typeof text === 'string' ? text : (text || []).map((x) => x.text).join('');
    if (kind === 'display') return CJK.test(t) ? D.f.displayCJK : D.f.display;
    if (kind === 'numeral') return CJK.test(t) ? D.f.text : D.f.numeral;
    return D.f.text;
  };
  const T = (role, n, box, text, o = {}) => {
    const k = o.face || 'text';
    const p = { fontFace: face(k, text), fontSize: o.size || D.size.body, color: o.color || D.c.ink, align: o.align, valign: o.valign, lineHeight: o.lh, padding: o.padding ?? 0, motion: o.motion };
    if (o.bold ?? (k === 'display' && D.displayBold)) p.bold = true;
    if (k === 'display' && D.displayItalic) p.italic = true;
    if (Array.isArray(text)) p.runs = text.map((x) => ({ ...x, ...(x.face ? { fontFace: face(x.face, x.text) } : {}), face: undefined })).map(({ face: _, ...x }) => x);
    else p.text = text;
    return add(role, n, 'text', box, p);
  };
  const R = (role, n, box, fill, o = {}) => add(role, n, 'shape', box, { shape: o.shape || (o.radius ? 'roundRect' : 'rect'), fill, opacity: o.opacity, radius: o.radius, lineColor: o.line, lineWidth: o.lineWidth, motion: o.motion, rot: o.rot });
  const I = (role, n, box, src, o = {}) => add(role, n, 'image', box, { src, fit: o.fit || 'cover', alt: o.alt || '', motion: o.motion });
  const L = (role, n, [x1, y1, x2, y2], color, width = 1, o = {}) => add(role, n, 'line', [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)], {
    color, width, dash: o.dash, arrowEnd: o.arrowEnd, motion: o.motion, flipV: (x2 - x1) * (y2 - y1) < 0 ? true : undefined,
  });
  const S = (role, n, box, to, a1 = 0.92, a0 = 0, o = {}) => I(role, n, box, scrim(o.color || D.c.scrim, to, a1, a0), { fit: 'stretch', alt: 'gradient', motion: o.motion });
  const header = (title, o = {}) => T('title', null, [M, o.y ?? 52, o.w ?? 1120, o.h ?? 64], title, { face: 'display', size: o.size ?? D.size.h2 + 6, lh: 1.15, motion: mo('enter') });
  const source = (text) => text && T('source', null, [M, 662, 1120, 26], text, { size: D.size.small, color: D.c.muted, motion: mo('fade', 'with', 200) });
  const st = (i) => i * D.motion.stagger;
  return { id, D, c: D.c, s: D.size, out, add, mo, face, T, R, I, L, S, header, source, st };
}

// Text colour for a fill blended over the slide background: whichever of
// ink / onAccent reads better (WCAG relative luminance).
const lum = (h) => { const c = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const blend = (fill, bg, a) => [0, 2, 4].map((k) => Math.round(parseInt(fill.slice(k, k + 2), 16) * a + parseInt(bg.slice(k, k + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('').toUpperCase();
const textOn = (t, fill, a = 1) => { const b = blend(fill, t.c.bg, a); return ratio(t.c.ink, b) >= ratio(t.c.onAccent, b) ? t.c.ink : t.c.onAccent; };

const req = (data, kind, ...keys) => { for (const k of keys) if (data[k] === undefined || data[k] === null || data[k] === '') throw new Error(`${kind}: data.${k} is required`); };
const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[, ]/g, '')); return Number.isFinite(n) ? n : 0; };

// ------------------------------------------------------------------ builders
const B = {};

B['hero-cover'] = (t, d) => {
  req(d, 'hero-cover', 'title', 'image');
  const textLeft = (d.focus || 'right') === 'right';
  t.I('hero_image', null, [0, 0, W, H], d.image, { alt: d.alt, motion: t.mo('hero') });
  t.S('scrim', null, textLeft ? [0, 0, 900, H] : [380, 0, 900, H], textLeft ? 'left' : 'right', 0.94, 0);
  t.S('scrim_low', null, [0, 420, W, 300], 'bottom', 0.75, 0);
  const x = textLeft ? M : 1200 - 760;
  t.T('title', null, [x, 330, 760, 230], d.title, { face: 'display', size: t.s.display, lh: 1.04, valign: 'bottom', align: textLeft ? 'left' : 'right', motion: t.mo('enter', 'with', 500, t.D.motion.dur * 1.3) });
  if (d.subtitle) t.T('subtitle', null, [x, 574, 760, 64], d.subtitle, { size: t.s.lead, color: t.c.muted, lh: 1.4, align: textLeft ? 'left' : 'right', motion: t.mo('enter', 'with', 500 + t.st(2)) });
  if (d.meta) t.T('meta', null, [x, 652, 760, 26], d.meta, { size: t.s.small, color: t.c.muted, align: textLeft ? 'left' : 'right', motion: t.mo('fade', 'with', 500 + t.st(4)) });
};

B['type-cover'] = (t, d) => {
  req(d, 'type-cover', 'title');
  const imgW = d.image ? 420 : 0;
  if (d.image) t.I('plate', null, [W - imgW, 0, imgW, H], d.image, { alt: d.alt, motion: t.mo('reveal', 'after', 0, t.D.motion.heroDur * 0.6) });
  t.R('rule', null, [M, 176, 72, 4], t.c.accent, { motion: t.mo('wipe-right', 'with', 120, 500) });
  t.T('title', null, [M, 200, 1120 - imgW - 60, 300], d.title, { face: 'display', size: t.s.display + 8, lh: 1.02, motion: t.mo('enter', 'with', 200) });
  if (d.subtitle) t.T('subtitle', null, [M, 516, 1120 - imgW - 120, 70], d.subtitle, { size: t.s.lead, color: t.c.muted, lh: 1.4, motion: t.mo('enter', 'with', 200 + t.st(2)) });
  if (d.meta) t.T('meta', null, [M, 652, 700, 26], d.meta, { size: t.s.small, color: t.c.muted, motion: t.mo('fade', 'with', 200 + t.st(4)) });
};

B['chapter'] = (t, d) => {
  req(d, 'chapter', 'number', 'title');
  if (d.image) {
    t.I('image', null, [380, 0, 900, H], d.image, { alt: d.alt, motion: t.mo('hero') });
    t.S('scrim', null, [380, 0, 700, H], 'left', 1, 0);
  }
  t.T('number', null, [M - 6, 96, 560, 240], String(d.number), { face: 'numeral', size: r(t.s.numeral * 1.45), color: t.c.accentInk, lh: 1, motion: t.mo('fade', 'with', 300, 1000) });
  t.T('title', null, [M, 360, 640, 136], d.title, { face: 'display', size: t.s.h1, lh: 1.12, motion: t.mo('enter', 'with', 300 + t.st(2)) });
  if (d.summary) t.T('summary', null, [M, 510, 560, 96], d.summary, { size: t.s.lead, color: t.c.muted, lh: 1.45, motion: t.mo('enter', 'with', 300 + t.st(4)) });
};

B['agenda'] = (t, d) => {
  req(d, 'agenda', 'items');
  const left = d.image ? 520 : M;
  if (d.image) t.I('image', null, [0, 0, 440, H], d.image, { alt: d.alt, motion: t.mo('hero') });
  t.header(d.title || 'Contents', { y: 64, w: 680 }).x = left;
  const n = d.items.length, rowH = Math.min(112, 460 / n), y0 = 176;
  d.items.forEach((it, i) => {
    const y = y0 + i * rowH, on = d.current === i;
    t.T('item_no', i + 1, [left, y + 4, 64, 44], String(i + 1).padStart(2, '0'), { face: 'numeral', size: t.s.h2, color: on ? t.c.accentInk : t.c.muted, motion: t.mo('enter', 'with', 200 + t.st(i)) });
    t.T('item_title', i + 1, [left + 84, y + 4, 600, 42], it.title, { size: t.s.h2 - 4, color: on ? t.c.ink : t.c.ink, bold: on, motion: t.mo('enter', 'with', 0) });
    if (it.note) t.T('item_note', i + 1, [left + 84, y + 48, 600, rowH - 58], it.note, { size: t.s.small + 1, color: t.c.muted, lh: 1.35, motion: t.mo('fade', 'with', 80) });
    t.L('item_rule', i + 1, [left, y + rowH - 6, 1200, y + rowH - 6], t.c.line, 1, { motion: t.mo('wipe-right', 'with', 0, 600) });
  });
};

B['statement'] = (t, d) => {
  req(d, 'statement', 'text');
  t.R('rule', null, [160, 176, 56, 3], t.c.accent, { motion: t.mo('wipe-right', 'after', 0, 500) });
  t.T('text', null, [160, 200, 960, 270], d.text, { face: 'display', size: t.s.h1 + 6, lh: 1.18, motion: t.mo('enter', 'with', 200, t.D.motion.dur * 1.4) });
  if (d.attribution) t.T('attribution', null, [160, 494, 960, 34], d.attribution, { size: t.s.body, color: t.c.accentInk, motion: t.mo('fade', 'with', 200 + t.st(3)) });
  if (d.context) t.T('context', null, [160, 536, 760, 90], d.context, { size: t.s.body, color: t.c.muted, lh: 1.5, motion: t.mo('fade', 'with', 200 + t.st(4)) });
};

B['kpi-hero'] = (t, d) => {
  req(d, 'kpi-hero', 'value', 'label');
  if (d.image) {
    t.I('image', null, [640, 0, 640, H], d.image, { alt: d.alt, motion: t.mo('hero') });
    t.S('scrim', null, [640, 0, 420, H], 'left', 1, 0);
  }
  t.T('value', null, [M, 150, 760, 230], [{ text: String(d.value), face: 'numeral', fontSize: r(t.s.numeral * 1.2) }, ...(d.unit ? [{ text: ` ${d.unit}`, fontSize: t.s.h1, color: t.c.muted }] : [])], { face: 'numeral', lh: 1, valign: 'bottom', motion: t.mo('settle', 'with', 300, t.D.motion.dur * 1.4) });
  t.R('rule', null, [M, 400, 64, 3], t.c.accent, { motion: t.mo('wipe-right', 'with', 300 + t.st(2), 400) });
  t.T('label', null, [M, 420, 560, 70], d.label, { size: t.s.lead + 2, lh: 1.3, motion: t.mo('enter', 'with', 300 + t.st(2)) });
  if (d.context) t.T('context', null, [M, 500, 520, 120], d.context, { size: t.s.body, color: t.c.muted, lh: 1.5, motion: t.mo('enter', 'with', 300 + t.st(3)) });
  t.source(d.source);
};

B['kpi-cards'] = (t, d) => {
  req(d, 'kpi-cards', 'items');
  const n = d.items.length; if (n < 2 || n > 4) throw new Error('kpi-cards: 2–4 items');
  if (d.title) t.header(d.title);
  const cw = 1120 / n, vs = n <= 3 ? 92 : 76;
  d.items.forEach((k, i) => {
    const x = M + i * cw, on = d.focus === i;
    t.R('kpi_rule', i + 1, [x, 228, cw - 40, on ? 4 : 1], on ? t.c.accent : t.c.line, { motion: t.mo('wipe-right', i ? 'with' : 'after', i ? t.st(1) : 0, 500) });
    t.T('kpi_value', i + 1, [x, 252, cw - 40, 124], [{ text: String(k.value), face: 'numeral', fontSize: vs }, ...(k.unit ? [{ text: ` ${k.unit}`, fontSize: r(vs * 0.36), color: t.c.muted }] : [])], { face: 'numeral', valign: 'bottom', lh: 1, color: on ? t.c.accentInk : t.c.ink, motion: t.mo('enter', 'with', 120) });
    t.T('kpi_label', i + 1, [x, 392, cw - 40, 34], k.label, { size: t.s.lead - 2, motion: t.mo('fade', 'with', 120) });
    if (k.note) t.T('kpi_note', i + 1, [x, 434, cw - 48, 110], k.note, { size: t.s.small + 2, color: t.c.muted, lh: 1.45, motion: t.mo('fade', 'with', 60) });
  });
  t.source(d.source);
};

B['compare-pair'] = (t, d) => {
  req(d, 'compare-pair', 'left', 'right');
  if (d.title) t.header(d.title);
  const vmax = Math.max(num(d.left.value), num(d.right.value)) || 1;
  [['left', d.left, M], ['right', d.right, 680]].forEach(([side, s, x], i) => {
    const on = d.focus === side;
    const later = i === 1 && d.reveal === 'click';
    t.T(`${side}_label`, null, [x, 168, 520, 34], s.label, { size: t.s.lead - 2, color: t.c.muted, motion: t.mo('fade', later ? 'click' : i ? 'with' : 'after', 0) });
    t.T(`${side}_value`, null, [x, 208, 520, 120], [{ text: String(s.value), face: 'numeral', fontSize: 96 }, ...(s.unit ? [{ text: ` ${s.unit}`, fontSize: 34, color: t.c.muted }] : [])], { face: 'numeral', lh: 1, valign: 'bottom', color: on ? t.c.accentInk : t.c.ink, motion: t.mo('enter', 'with', 100) });
    t.R(`${side}_bar`, null, [x, 346, Math.max(4, 500 * num(s.value) / vmax), 10], on ? t.c.accent : t.c.faint, { motion: t.mo('wipe-right', 'with', 250, 900) });
    if (s.note) t.T(`${side}_note`, null, [x, 376, 500, 90], s.note, { size: t.s.body, color: t.c.muted, lh: 1.45, motion: t.mo('fade', 'with', 350) });
  });
  if (d.verdict) {
    t.L('verdict_rule', null, [M, 516, 1200, 516], t.c.line, 1, { motion: t.mo('wipe-right', 'click', 0, 500) });
    t.T('verdict', null, [M, 536, 1120, 90], d.verdict, { face: 'display', size: t.s.h2 + 2, lh: 1.3, motion: t.mo('enter', 'with', 150) });
  }
  t.source(d.source);
};

function tableFrame(t, d, rows, { colW, highlightCol, highlightRow, y = 150 }) {
  const rowH = Math.min(58, 470 / rows.length), th = r(rowH * rows.length);
  const x0 = M;
  if (highlightCol != null) {
    const x = x0 + colW.slice(0, highlightCol).reduce((a, b) => a + b, 0);
    t.R('highlight', null, [x, y - 10, colW[highlightCol], th + 20], t.c.accent, { opacity: t.D.id === 'bench-white' ? 0.28 : 0.14, motion: t.mo('wipe-down', 'click', 0, 600) });
  }
  if (highlightRow != null) t.R('total_band', null, [x0, y + r(rowH * highlightRow), 1120, r(rowH)], t.c.accent2, { opacity: 0.18, motion: t.mo('wipe-right', 'with', 400, 600) });
  t.add('table', null, 'table', [x0, y, 1120, th], {
    rows, colW, fontSize: rows.length > 7 ? t.s.small + 1 : t.s.body - 1, fontFace: t.D.f.text,
    color: t.c.ink, headerFill: t.c.surface, headerColor: t.c.muted, borderColor: t.c.line,
    motion: t.mo('fade', 'after', 0, t.D.motion.dur),
  });
}

B['comparison-matrix'] = (t, d) => {
  req(d, 'comparison-matrix', 'columns', 'rows');
  t.header(d.title || '');
  const n = d.columns.length, first = d.firstWidth || 300;
  const colW = [first, ...Array(n - 1).fill((1120 - first) / (n - 1))];
  // highlight first so it sits behind the table; it waits for a click (the payoff)
  tableFrame(t, d, [d.columns, ...d.rows], { colW, highlightCol: d.highlight });
  // move the highlight behind the table but keep its click step after the table's fade
  const hi = t.out.findIndex((e) => e.role === 'highlight');
  if (hi >= 0) { const [h] = t.out.splice(hi, 1); t.out.splice(t.out.findIndex((e) => e.role === 'table'), 0, h); }
  t.source(d.source);
};

B['financial-table'] = (t, d) => {
  req(d, 'financial-table', 'header', 'rows');
  t.header(d.title || '');
  if (d.unit) t.T('unit', null, [880, 120, 320, 24], d.unit, { size: t.s.small, color: t.c.muted, align: 'right', motion: t.mo('fade', 'with', 100) });
  const rows = [d.header, ...d.rows, ...(d.totals ? [d.totals] : [])];
  const n = d.header.length, first = d.firstWidth || 380;
  tableFrame(t, d, rows, { colW: [first, ...Array(n - 1).fill((1120 - first) / (n - 1))], highlightRow: d.totals ? rows.length - 1 : null });
  const band = t.out.findIndex((e) => e.role === 'total_band');
  if (band >= 0) { const [b] = t.out.splice(band, 1); t.out.splice(t.out.findIndex((e) => e.role === 'table'), 0, b); b.motion = t.mo('fade', 'with', 300, 600); }
  t.source(d.source || d.note);
};

B['editorial-split'] = (t, d) => {
  req(d, 'editorial-split', 'title', 'chart');
  const panel = (d.variant || 'panel') === 'panel';
  const tx = panel ? 64 : 860, tw = panel ? 380 : 340;
  if (panel) t.R('panel', null, [0, 0, 500, H], t.c.surface, { motion: t.mo('wipe-right', 'after', 0, 600) });
  t.T('title', null, [tx, panel ? 88 : 120, tw, 190], d.title, { face: 'display', size: t.s.h1 - 8, lh: 1.15, motion: t.mo('enter', 'with', 150) });
  if (d.body) t.T('body', null, [tx, panel ? 300 : 330, tw, 220], d.body, { size: t.s.body, color: t.c.muted, lh: 1.55, motion: t.mo('enter', 'with', 150 + t.st(2)) });
  const ch = d.chart;
  t.add('chart', null, 'chart', panel ? [560, 96, 660, 520] : [M, 110, 740, 520], {
    chartType: ch.chartType || ch.type || 'line', categories: ch.categories, series: ch.series, chartTheme:ch.chartTheme||'consulting', ...(ch.colors?{colors:ch.colors}:{}),
    showLegend: ch.showLegend ?? (ch.series.length > 1 || ['pie','doughnut','waterfall','bubble'].includes(ch.chartType || ch.type)), sizeTitle:ch.sizeTitle, showValues: ch.showValues ?? true, fontSize: 14, unit: ch.unit, yMin: ch.yMin, yMax: ch.yMax,
    motion: t.mo('reveal', 'after', 0, 900),
  });
  if (d.takeaway) t.T('takeaway', null, [tx, panel ? 548 : 560, tw, 110], d.takeaway, { size: t.s.lead, color: t.c.accentInk, lh: 1.35, motion: t.mo('enter', 'click', 0) });
  t.source(d.source);
};

B['image-mosaic'] = (t, d) => {
  req(d, 'image-mosaic', 'images');
  const im = d.images; if (im.length < 3 || im.length > 4) throw new Error('image-mosaic: 3–4 images');
  const boxes = im.length === 4
    ? [[M, 80, 640, 560], [744, 80, 456, 268], [744, 372, 216, 268], [984, 372, 216, 268]]
    : [[M, 80, 640, 560], [744, 80, 456, 268], [744, 372, 456, 268]];
  im.forEach((g, i) => {
    t.I('image', i + 1, boxes[i], g.src, { alt: g.caption, motion: i ? t.mo('reveal', 'with', 400 + t.st(i), t.D.motion.dur) : t.mo('hero') });
    if (g.caption && !(i === 0 && d.title)) { // the title takes the big image's caption slot
      const [x, y, w, h] = boxes[i];
      t.S('cap_scrim', i + 1, [x, y + h - 96, w, 96], 'bottom', 0.85, 0);
      t.T('caption', i + 1, [x + 20, y + h - 64, w - 40, 48], g.caption, { size: i ? t.s.small : t.s.body, color: t.c.ink, valign: 'bottom', lh: 1.3, motion: t.mo('fade', 'with', 200) });
    }
  });
  if (d.title) {
    t.S('title_scrim', null, [M, 380, 640, 260], 'bottom', 0.9, 0);
    t.T('title', null, [M + 32, 470, 580, 120], d.title, { face: 'display', size: t.s.h1 - 6, lh: 1.12, valign: 'bottom', motion: t.mo('enter', 'with', 300) });
  }
};

B['image-strip'] = (t, d) => {
  req(d, 'image-strip', 'items');
  const n = d.items.length; if (n < 2 || n > 4) throw new Error('image-strip: 2–4 items');
  if (d.title) t.header(d.title);
  const gap = 24, w = (1120 - gap * (n - 1)) / n, ih = Math.min(380, w * 0.85), y0 = 148 + (380 - ih) / 2;
  d.items.forEach((it, i) => {
    const x = M + i * (w + gap);
    t.I('image', i + 1, [x, y0, w, ih], it.src, { alt: it.title, motion: t.mo('reveal', i ? 'with' : 'after', i ? t.st(1) : 0, t.D.motion.dur * 1.2) });
    t.T('item_title', i + 1, [x, y0 + ih + 18, w, 34], it.title, { size: t.s.lead - 2, motion: t.mo('fade', 'with', 200) });
    if (it.note) t.T('item_note', i + 1, [x, y0 + ih + 56, w, 64], it.note, { size: t.s.small + 1, color: t.c.muted, lh: 1.4, motion: t.mo('fade', 'with', 60) });
  });
};

B['product-spec-hero'] = (t, d) => {
  req(d, 'product-spec-hero', 'image', 'specs');
  t.I('image', null, [0, 0, 620, H], d.image, { alt: d.alt, motion: t.mo('hero') });
  if (d.title) t.T('title', null, [700, 76, 500, 130], d.title, { face: 'display', size: t.s.h1 - 6, lh: 1.12, motion: t.mo('enter', 'with', 300) });
  const n = d.specs.length, rowH = Math.min(84, 380 / n);
  d.specs.forEach((s, i) => {
    const y = 236 + i * rowH;
    t.T('spec_label', i + 1, [700, y + 4, 220, rowH - 8], s.label, { size: t.s.body - 1, color: t.c.muted, valign: 'middle', lh: 1.25, motion: t.mo('fade', 'with', 300 + t.st(i + 2)) });
    t.T('spec_value', i + 1, [920, y + 4, 280, rowH - 8], [{ text: String(s.value), face: 'numeral', fontSize: 40 }, ...(s.unit ? [{ text: ` ${s.unit}`, fontSize: 18, color: t.c.muted }] : [])], { face: 'numeral', align: 'right', valign: 'middle', lh: 1, motion: t.mo('enter', 'with', 40) });
    t.L('spec_rule', i + 1, [700, y + rowH, 1200, y + rowH], t.c.line, 1, { motion: t.mo('wipe-right', 'with', 0, 500) });
  });
  if (d.note) t.T('note', null, [700, 640, 500, 40], d.note, { size: t.s.small, color: t.c.muted, lh: 1.35, motion: t.mo('fade', 'with', 200) });
};

B['dashboard-grid'] = (t, d) => {
  req(d, 'dashboard-grid', 'kpis', 'chart');
  if (d.title) t.header(d.title);
  const k = d.kpis.slice(0, 4), cw = 1120 / k.length;
  k.forEach((x, i) => {
    const X = M + i * cw;
    t.L('kpi_rule', i + 1, [X, 140, X + cw - 32, 140], i === (d.focus ?? -1) ? t.c.accent : t.c.line, i === (d.focus ?? -1) ? 3 : 1, { motion: t.mo('wipe-right', i ? 'with' : 'after', i ? t.st(1) : 0, 400) });
    t.T('kpi_value', i + 1, [X, 150, cw - 32, 72], [{ text: String(x.value), face: 'numeral', fontSize: 56 }, ...(x.unit ? [{ text: ` ${x.unit}`, fontSize: 22, color: t.c.muted }] : [])], { face: 'numeral', valign: 'bottom', lh: 1, motion: t.mo('enter', 'with', 80) });
    t.T('kpi_label', i + 1, [X, 228, cw - 32, 28], x.label, { size: t.s.small + 1, color: t.c.muted, motion: t.mo('fade', 'with', 60) });
  });
  const ch = d.chart, sideW = d.side ? 380 : 0;
  t.add('chart', null, 'chart', [M, 284, 1120 - sideW - (sideW ? 40 : 0), 360], {
    chartType: ch.chartType || ch.type || 'column', categories: ch.categories, series: ch.series, chartTheme:ch.chartTheme||'consulting', ...(ch.colors?{colors:ch.colors}:{}),
    showLegend: ch.showLegend ?? (ch.series.length > 1 || ['pie','doughnut','waterfall','bubble'].includes(ch.chartType || ch.type)), sizeTitle:ch.sizeTitle, showValues: ch.showValues ?? true, fontSize: 13, unit: ch.unit, motion: t.mo('reveal', 'after', 0, 800),
  });
  if (d.side) {
    t.R('side_panel', null, [1200 - sideW, 284, sideW, 360], t.c.surface, { motion: t.mo('fade', 'with', 100) });
    t.T('side_title', null, [1200 - sideW + 24, 300, sideW - 48, 30], d.side.title, { size: t.s.body, bold: true, motion: t.mo('fade', 'with', 100) });
    t.add('side_table', null, 'table', [1200 - sideW + 24, 344, sideW - 48, Math.min(280, 40 * d.side.rows.length)], {
      rows: d.side.rows, header: false, fontSize: t.s.small, fontFace: t.D.f.text, color: t.c.ink, borderColor: t.c.line, motion: t.mo('fade', 'with', 150),
    });
  }
  t.source(d.source);
};

B['process-flow'] = (t, d) => {
  req(d, 'process-flow', 'steps');
  if (d.title) t.header(d.title);
  const n = d.steps.length, x0 = 150, x1 = 1130, cy = 392, gap = (x1 - x0) / (n - 1);
  const active = d.active ?? -1;
  d.steps.forEach((s, i) => {
    const cx = x0 + i * gap, on = i === active;
    if (i > 0) t.L('link', i, [cx - gap + 18, cy, cx - 18, cy], t.c.line, 2, { motion: t.mo('wipe-right', 'after', 0, 260) });
    const rr = on ? 15 : 9;
    t.R('node', i + 1, [cx - rr, cy - rr, rr * 2, rr * 2], on ? t.c.accent : t.c.ink, { shape: 'ellipse', motion: t.mo('settle', 'after', 0, 240) });
    if (s.value) t.T('step_value', i + 1, [cx - 90, 280, 180, 76], String(s.value), { face: 'numeral', size: 40, align: 'center', valign: 'bottom', color: on ? t.c.accentInk : t.c.ink, motion: t.mo('enter', 'with', 0, 360) });
    t.T('step_label', i + 1, [cx - 96, 424, 192, 80], s.label, { size: t.s.small + 1, color: t.c.muted, align: 'center', lh: 1.35, motion: t.mo('fade', 'with', 60, 360) });
  });
  if (d.note && active >= 0) {
    const cx = x0 + active * gap, bx = Math.min(Math.max(cx - 210, M), 1200 - 420);
    t.L('callout_line', null, [cx, cy + 112, cx, 540], t.c.accent, 1, { motion: t.mo('wipe-down', 'click', 0, 300) });
    t.T('callout', null, [bx, 548, 420, 70], d.note, { size: t.s.body, color: t.c.accentInk, align: cx - 210 < M ? 'left' : cx + 210 > 1200 ? 'right' : 'center', lh: 1.4, motion: t.mo('enter', 'with', 150) });
  }
  t.source(d.source);
};

B['pyramid'] = (t, d) => {
  req(d, 'pyramid', 'layers');
  if (d.title) t.header(d.title);
  const n = d.layers.length, h = Math.min(78, (480 - 8 * (n - 1)) / n), cx = 380, wTop = 180, wBot = 600;
  // build from the base up: foundations first
  for (let i = n - 1, k = 0; i >= 0; i--, k++) {
    const L = d.layers[i], y = 156 + i * (h + 8), w = wTop + (wBot - wTop) * (n === 1 ? 1 : i / (n - 1));
    const top = i === 0;
    t.R('layer', i + 1, [cx - w / 2, y, w, h], top ? t.c.accent : t.c.surface, { motion: t.mo('enter', k ? 'after' : 'after', 0, t.D.motion.dur * 0.7) });
    t.T('layer_title', i + 1, [cx - w / 2 + 12, y, w - 24, h], L.title, { size: Math.min(t.s.body, h * 0.36), align: 'center', valign: 'middle', bold: true, color: top ? t.c.onAccent : t.c.ink, motion: t.mo('fade', 'with', 100) });
    if (L.note) {
      t.L('layer_link', i + 1, [cx + w / 2 + 12, y + h / 2, 712, y + h / 2], t.c.line, 1, { motion: t.mo('wipe-right', 'with', 150, 300) });
      t.T('layer_note', i + 1, [724, y, 476, h], L.note, { size: t.s.small + 2, color: t.c.muted, valign: 'middle', lh: 1.35, motion: t.mo('fade', 'with', 200) });
    }
  }
};

B['strategy-house'] = (t, d) => {
  req(d, 'strategy-house', 'goal', 'pillars');
  const n = d.pillars.length, gap = 20, pw = (1120 - gap * (n - 1)) / n;
  if (d.base) {
    t.R('base', null, [M, 580, 1120, 64], t.c.surface, { motion: t.mo('wipe-right', 'after', 0, 600) });
    t.T('base_text', null, [M + 24, 580, 1072, 64], d.base, { size: t.s.body, align: 'center', valign: 'middle', color: t.c.ink, motion: t.mo('fade', 'with', 200) });
  }
  d.pillars.forEach((p, i) => {
    const x = M + i * (pw + gap);
    t.R('pillar', i + 1, [x, 232, pw, 332], t.c.surface, { opacity: 0.6, motion: t.mo('enter', i ? 'with' : 'after', i ? t.st(1) : 0) });
    t.R('pillar_cap', i + 1, [x, 232, pw, 4], t.c.accent2, { motion: t.mo('wipe-right', 'with', 120, 400) });
    t.T('pillar_title', i + 1, [x + 20, 256, pw - 40, 64], p.title, { size: t.s.lead - 1, bold: true, lh: 1.25, motion: t.mo('fade', 'with', 80) });
    if (p.note) t.T('pillar_note', i + 1, [x + 20, 328, pw - 40, 220], p.note, { size: t.s.small + 2, color: t.c.muted, lh: 1.5, motion: t.mo('fade', 'with', 60) });
  });
  t.R('roof', null, [M, 104, 1120, 108], t.c.accent, { motion: t.mo('settle', 'click', 0, t.D.motion.dur) });
  t.T('goal', null, [M + 40, 104, 1040, 108], d.goal, { face: 'display', size: t.s.h2, align: 'center', valign: 'middle', color: t.c.onAccent, motion: t.mo('fade', 'with', 200) });
  if (d.title) t.T('title', null, [M, 44, 1120, 44], d.title, { size: t.s.body, color: t.c.muted, motion: t.mo('fade', 'with', 0) });
};

B['funnel'] = (t, d) => {
  req(d, 'funnel', 'stages');
  if (d.title) t.header(d.title);
  const st = d.stages, n = st.length, vmax = num(st[0].value) || 1, h = Math.min(70, (440 - 10 * (n - 1)) / n), cx = 700, wMax = 680;
  st.forEach((s, i) => {
    const v = num(s.value), w = Math.max(wMax * 0.14, wMax * v / vmax), y = 150 + i * (h + 10), last = i === n - 1;
    const fill = last ? t.c.accent : t.c.accent2, alpha = last ? 1 : 0.35 + 0.5 * (1 - i / n);
    t.T('stage_label', i + 1, [M, y, 250, h], s.label, { size: t.s.body - 1, color: t.c.muted, align: 'right', valign: 'middle', motion: t.mo('fade', i ? 'after' : 'after', 0, 300) });
    t.R('stage_bar', i + 1, [cx - w / 2, y, w, h], fill, { opacity: alpha, motion: t.mo('wipe-down', 'with', 0, 360) });
    t.T('stage_value', i + 1, [cx - w / 2, y, w, h], `${s.value}${d.unit ? ` ${d.unit}` : ''}`, { face: 'numeral', size: Math.min(28, h * 0.42), align: 'center', valign: 'middle', color: textOn(t, fill, alpha), motion: t.mo('fade', 'with', 120, 300) });
    if (i > 0) t.T('stage_rate', i + 1, [1080, y, 120, h], `${(100 * v / num(st[i - 1].value)).toFixed(1)}%`, { size: t.s.small + 1, color: t.c.muted, valign: 'middle', motion: t.mo('fade', 'with', 160, 300) });
  });
  t.source(d.source);
};

B['cycle'] = (t, d) => {
  req(d, 'cycle', 'steps');
  if (d.title) t.header(d.title);
  const n = d.steps.length, cx = 640, cy = 404, R = 196;
  t.R('ring', null, [cx - R, cy - R, 2 * R, 2 * R], 'none', { shape: 'ellipse', line: t.c.line, lineWidth: 2, motion: t.mo('settle', 'after', 0, 700) });
  if (d.center) t.T('center', null, [cx - 150, cy - 50, 300, 100], d.center, { face: 'display', size: t.s.h2, align: 'center', valign: 'middle', lh: 1.2, motion: t.mo('fade', 'with', 200) });
  d.steps.forEach((s, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    const am = a + Math.PI / n, mx = cx + R * Math.cos(am), my = cy + R * Math.sin(am);
    t.R('node', i + 1, [x - 9, y - 9, 18, 18], i === (d.focus ?? -1) ? t.c.accent : t.c.ink, { shape: 'ellipse', motion: t.mo('settle', 'after', 0, 260) });
    const right = Math.cos(a) > 0.3, left = Math.cos(a) < -0.3;
    const bw = 300, bx = right ? x + 28 : left ? x - 28 - bw : x - bw / 2;
    const by = Math.sin(a) < -0.6 ? y - 88 : Math.sin(a) > 0.6 ? y + 18 : y - 36;
    t.T('step', i + 1, [bx, by, bw, 76], [{ text: s.title, bold: true, fontSize: t.s.body }, ...(s.note ? [{ text: `\n${s.note}`, fontSize: t.s.small, color: t.c.muted }] : [])], { align: right ? 'left' : left ? 'right' : 'center', lh: 1.35, motion: t.mo('fade', 'with', 60, 300) });
    t.R('arrow', i + 1, [mx - 7, my - 7, 14, 14], t.c.faint, { shape: 'chevron', rot: r((am * 180) / Math.PI + 90), motion: t.mo('fade', 'with', 0, 200) });
  });
};

// dates: YYYY-MM-DD or a full ISO time (2026-12-06T20:43+08:00)
const days = (s) => Date.parse(s.includes('T') ? s : `${s}T00:00:00Z`) / 864e5;

B['roadmap'] = (t, d) => {
  req(d, 'roadmap', 'milestones');
  if (d.title) t.header(d.title);
  const ms = d.milestones, n = ms.length, y = 384, x0 = 120, x1 = 1160;
  t.L('axis', null, [M, y, 1200, y], t.c.line, 2, { motion: t.mo('wipe-right', 'after', 0, 900) });
  ms.forEach((m, i) => {
    const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1), up = i % 2 === 0;
    t.R('dot', i + 1, [x - 8, y - 8, 16, 16], m.done ? t.c.accent : t.c.bg, { shape: 'ellipse', line: m.done ? undefined : t.c.accent, lineWidth: m.done ? undefined : 2, motion: t.mo('settle', i ? 'with' : 'after', i ? t.st(1) : 0, 300) });
    t.L('stem', i + 1, up ? [x, y - 36, x, y - 12] : [x, y + 12, x, y + 56], t.c.line, 1, { motion: t.mo('fade', 'with', 60, 200) });
    const bw = Math.min(260, (x1 - x0) / Math.max(1, n - 1) * 1.7), bx = Math.min(Math.max(x - bw / 2, M), 1200 - bw);
    // date sits directly above its title on both sides of the axis
    const dy = up ? y - 156 : y + 64, iy = dy + 30;
    t.T('date', i + 1, [bx, dy, bw, 26], m.date, { face: 'numeral', size: t.s.small + 1, color: t.c.accentInk, align: 'center', motion: t.mo('fade', 'with', 80, 300) });
    t.T('item', i + 1, [bx, iy, bw, 84], [{ text: m.title, bold: true, fontSize: t.s.body - 1 }, ...(m.note ? [{ text: `\n${m.note}`, fontSize: t.s.small, color: t.c.muted }] : [])], { align: 'center', lh: 1.35, motion: t.mo('fade', 'with', 40, 300) });
  });
  t.source(d.source);
};

B['gantt'] = (t, d) => {
  req(d, 'gantt', 'from', 'to', 'tasks');
  if (d.title) t.header(d.title);
  const a = days(d.from), b = days(d.to), X0 = 380, X1 = 1200, X = (s) => X0 + ((X1 - X0) * (days(s) - a)) / (b - a);
  const n = d.tasks.length, rowH = Math.min(52, 440 / n), y0 = 186;
  (d.ticks || []).forEach((tk, i) => {
    const x = X(tk.date);
    t.L('tick', i + 1, [x, y0 - 10, x, y0 + n * rowH], t.c.line, 1, { dash: 'dot', motion: t.mo('fade', i ? 'with' : 'after', 0, 300) });
    t.T('tick_label', i + 1, [x - 60, y0 - 44, 120, 26], tk.label, { size: t.s.small, color: t.c.muted, align: 'center', motion: t.mo('fade', 'with', 0, 300) });
  });
  d.tasks.forEach((k, i) => {
    const y = y0 + i * rowH, x = X(k.start), w = Math.max(10, X(k.end) - x);
    const fill = k.state === 'done' ? t.c.accent2 : k.state === 'active' ? t.c.accent : t.c.faint;
    t.T('task_label', i + 1, [M, y, 284, rowH], k.label, { size: t.s.small + 1, color: k.state === 'next' ? t.c.muted : t.c.ink, valign: 'middle', motion: t.mo('fade', 'after', 0, 200) });
    t.R('task_bar', i + 1, [x, y + rowH / 2 - 8, w, 16], fill, { radius: 8, motion: t.mo('wipe-right', 'with', 60, 420) });
  });
  if (d.today) {
    const x = X(d.today);
    t.L('today', null, [x, y0 - 14, x, y0 + n * rowH + 6], t.c.accent, 2, { motion: t.mo('wipe-down', 'click', 0, 400) });
    t.T('today_label', null, [x - 60, y0 + n * rowH + 10, 120, 24], d.todayLabel || d.today, { size: t.s.small, color: t.c.accentInk, align: 'center', motion: t.mo('fade', 'with', 100) });
  }
  t.source(d.source);
};

B['tile-map'] = (t, d) => {
  req(d, 'tile-map', 'tiles', 'cols', 'rows');
  const ax = 560, aw = 640, ah = 520, ay = 120;
  const size = Math.min(aw / d.cols, ah / d.rows), gap = 6;
  if (d.title) t.T('title', null, [M, 120, 420, 180], d.title, { face: 'display', size: t.s.h1 - 8, lh: 1.15, motion: t.mo('enter', 'after', 0) });
  if (d.body) t.T('body', null, [M, 320, 400, 200], d.body, { size: t.s.body, color: t.c.muted, lh: 1.55, motion: t.mo('enter', 'with', t.st(2)) });
  const order = d.tiles.map((tile, i) => ({ tile, i })).sort((p, q) => (p.tile.col + p.tile.row) - (q.tile.col + q.tile.row));
  order.forEach(({ tile, i }, k) => {
    const x = ax + tile.col * size, y = ay + tile.row * size;
    t.R('tile', i + 1, [x, y, size - gap, size - gap], tile.on ? t.c.accent : t.c.surface, { motion: t.mo('fade', k ? 'with' : 'after', k ? 40 : 0, 300) });
    t.T('tile_label', i + 1, [x + 4, y + 4, size - gap - 8, size - gap - 8], tile.label, { size: Math.min(15, size * 0.24), align: 'center', valign: 'middle', color: tile.on ? t.c.onAccent : t.c.muted, lh: 1.1, motion: t.mo('fade', 'with', 0, 300) });
  });
  if (d.legend) {
    t.R('legend_key', null, [M, 560, 18, 18], t.c.accent, { motion: t.mo('fade', 'after', 0, 300) });
    t.T('legend', null, [M + 30, 554, 400, 30], d.legend, { size: t.s.small + 1, color: t.c.muted, motion: t.mo('fade', 'with', 0, 300) });
  }
  t.source(d.source);
};

B['team-grid'] = (t, d) => {
  req(d, 'team-grid', 'people');
  if (d.title) t.header(d.title);
  const n = d.people.length, per = Math.min(4, n), gap = 32, w = (1120 - gap * (per - 1)) / per, ph = n > 4 ? 150 : 220;
  d.people.forEach((p, i) => {
    const row = Math.floor(i / per), col = i % per, x = M + col * (w + gap), y = 156 + row * (ph + 150);
    if (p.src) t.I('portrait', i + 1, [x, y, w, ph], p.src, { alt: p.name, motion: t.mo('reveal', i ? 'with' : 'after', i ? t.st(1) : 0) });
    else {
      t.R('portrait', i + 1, [x, y, w, ph], t.c.surface, { motion: t.mo('enter', i ? 'with' : 'after', i ? t.st(1) : 0) });
      t.T('monogram', i + 1, [x, y, w, ph], p.mark || [...p.name][0], { face: 'display', size: ph * 0.42, align: 'center', valign: 'middle', color: t.c.accentInk, motion: t.mo('fade', 'with', 120) });
    }
    t.T('name', i + 1, [x, y + ph + 14, w, 34], p.name, { size: t.s.lead - 2, bold: true, motion: t.mo('fade', 'with', 80) });
    t.T('person_role', i + 1, [x, y + ph + 50, w, 26], p.role, { size: t.s.small + 1, color: t.c.accentInk, motion: t.mo('fade', 'with', 40) });
    if (p.note) t.T('person_note', i + 1, [x, y + ph + 80, w, 56], p.note, { size: t.s.small, color: t.c.muted, lh: 1.4, motion: t.mo('fade', 'with', 40) });
  });
};

B['fishbone'] = (t, d) => {
  req(d, 'fishbone', 'effect', 'categories');
  if (d.title) t.header(d.title);
  const cy = 404, cats = d.categories.slice(0, 6), perSide = Math.ceil(cats.length / 2);
  t.L('spine', null, [100, cy, 990, cy], t.c.ink, 2, { arrowEnd: true, motion: t.mo('wipe-right', 'after', 0, 700) });
  t.R('effect_box', null, [1000, cy - 54, 200, 108], t.c.accent, { motion: t.mo('settle', 'with', 400, 500) });
  t.T('effect', null, [1012, cy - 54, 176, 108], d.effect, { size: t.s.body, bold: true, align: 'center', valign: 'middle', color: t.c.onAccent, lh: 1.3, motion: t.mo('fade', 'with', 100) });
  cats.forEach((c, i) => {
    const up = i < perSide, k = up ? i : i - perSide, bx = 400 + k * 280;
    const y1 = up ? cy - 190 : cy + 190;
    t.L('bone', i + 1, [bx - 110, y1, bx, cy], t.c.muted, 1.5, { motion: t.mo('fade', 'after', 0, 300) });
    t.T('cat', i + 1, [bx - 230, up ? y1 - 40 : y1 + 6, 240, 32], c.title, { size: t.s.body, bold: true, align: 'center', motion: t.mo('fade', 'with', 60, 300) });
    t.T('causes', i + 1, [bx - 290, up ? cy - 150 : cy + 20, 160, 130], (c.causes || []).join('\n'), { size: t.s.small, color: t.c.muted, align: 'right', valign: up ? 'top' : 'bottom', lh: 1.45, motion: t.mo('fade', 'with', 120, 300) });
  });
  t.source(d.source);
};

// ------------------------------------------------------------------ catalog
const CHECKED = 'Claude 已核对原件：页标题与对象结构（T-027）';
const ev = (src, note, status = CHECKED) => ({ source: src, note, status });
export const CATALOG = {
  'hero-cover': { name: '主图封面', relation: 'opening · one image carries the subject', slots: 'title*, subtitle, meta, image*, alt, focus: right|left (where the photo subject is)', avoid: 'no strong photograph available; a busy photo with no calm side for the title', evidence: [ev('深蓝版 p6, p9', 'full-bleed photo + title zone')] },
  'type-cover': { name: '字体封面', relation: 'opening · the words carry it', slots: 'title*, subtitle, meta, image (side plate)', avoid: 'long titles (> 3 lines at display size)', evidence: [] },
  'chapter': { name: '章节过渡', relation: 'section break', slots: 'number*, title*, summary, image', avoid: 'decks under ~8 pages: a divider is then just padding', evidence: [ev('深蓝版 p31, p32', 'full-bleed photo, mask, giant section numeral')] },
  'agenda': { name: '目录', relation: 'sequence of parts', slots: 'title, items*[{title, note}], current (index to highlight), image', avoid: 'more than 6 items', evidence: [ev('深蓝版 p17, p22, p24, p27', 'image cards or photo + contents band')] },
  'statement': { name: '观点 / 引语', relation: 'one claim or quote', slots: 'text*, attribution, context', avoid: 'quotes nobody said; paraphrase shown as a quote', evidence: [] },
  'kpi-hero': { name: '单一大数', relation: 'one number is the point', slots: 'value*, unit, label*, context, image, source', avoid: 'numbers without a source or derivation', evidence: [ev('表格页 p8, p11', 'number cards')] },
  'kpi-cards': { name: 'KPI 数字组', relation: '2–4 parallel measures', slots: 'title, items*[{value, unit, label, note}], focus (index), source', avoid: 'more than 4; decorative trend lines without data', evidence: [ev('逻辑版 p27–52; 表格页 p8, p11', 'KPI tiles + light trend')] },
  'compare-pair': { name: 'A/B 对照', relation: 'A vs B on one measure, bars to scale', slots: 'title, left*{label, value, unit, note}, right*, focus: left|right, reveal: click, verdict, source', avoid: 'values on different units', evidence: [] },
  'comparison-matrix': { name: '对比矩阵', relation: 'several options × several criteria', slots: 'title, columns*, rows*, highlight (column index), firstWidth, source', avoid: 'cells longer than ~16 CJK chars; fewer than 3 criteria (use compare-pair)', evidence: [ev('表格页 p1, p9, p41', 'competitor / plan matrices'), ev('表格页 p1, p9, p41', 'matrices drawn with shapes, not native tables (0 tables on these pages): free styling, but data cannot be edited as a table'), ev('表格页（反例）', 'unit wrapping, cramped columns', 'ChatGPT 初稿观察，未目视核对')] },
  'financial-table': { name: '数值表', relation: 'exact values with a total', slots: 'title, header*, rows*, totals, unit, firstWidth, source', avoid: 'a chart would show the pattern better; > 9 rows', evidence: [ev('表格页 p7, p27, p32, p33, p39', 'fee tables, quarterly columns')] },
  'editorial-split': { name: '叙事 + 证据', relation: 'explanation beside its evidence', slots: 'title*, body, chart*{type, categories, series, unit}, takeaway, variant: panel|open, source', avoid: 'a chart with no stated conclusion', evidence: [ev('表格页 p21', 'dark narrative column + financial curve')] },
  'image-mosaic': { name: '非对称图片拼贴', relation: 'one scene, several views', slots: 'images*[3–4 {src, caption}], title', avoid: 'unrelated photos; low-resolution images', evidence: [ev('深蓝版 p150', '4 images + 2 text blocks, asymmetric')] },
  'image-strip': { name: '图片条', relation: '2–4 parallel visual items', slots: 'title, items*[{src, title, note}]', avoid: 'numbering items that are not a sequence', evidence: [ev('深蓝版 p17, p22, p150', 'image card stacks')] },
  'product-spec-hero': { name: '产品规格 + 主图', relation: 'one object and its numbers', slots: 'image*, title, specs*[{label, value, unit}], note', avoid: 'units fused into values (they wrap); > 6 specs', evidence: [ev('表格页 p2, p15', 'product photo + parameter list')] },
  'dashboard-grid': { name: '数据看板', relation: 'status at a glance', slots: 'title, kpis*[≤4 {value, unit, label}], chart*, side{title, rows}, focus, source', avoid: 'every number equally loud', evidence: [ev('逻辑版 p27–52, p167–172', 'dashboards')] },
  'process-flow': { name: '流程链', relation: 'ordered stages', slots: 'title, steps*[{value, label}], active (index), note (callout for the active step), source', avoid: 'more than 7 steps', evidence: [ev('逻辑版 p6, p7, p25, p175', 'flows')] },
  'pyramid': { name: '层级金字塔', relation: 'hierarchy where each layer rests on the one below', slots: 'title, layers*[{title, note}] top → bottom', avoid: 'items that are not really layered', evidence: [ev('逻辑版 p14', 'stacked positioning layers', '页标题与对象已核对；12 个自定义形状 + 三角形，金字塔形态未目视确认（T-027）')] },
  'strategy-house': { name: '战略屋', relation: 'goal held up by parallel pillars on a shared base', slots: 'title, goal*, pillars*[3–5 {title, note}], base', avoid: 'pillars that do not each support the goal', evidence: [ev('逻辑版 p14, p20', 'strategy house')] },
  'funnel': { name: '漏斗', relation: 'a quantity shrinking stage by stage', slots: 'title, stages*[{label, value}], unit, source; widths and rates are computed from values', avoid: 'stages without real values', evidence: [ev('逻辑版 p74, p76', 'sales funnels')] },
  'cycle': { name: '循环', relation: 'stages that feed back', slots: 'title, steps*[3–6 {title, note}], center, focus', avoid: 'a one-way process drawn as a loop', evidence: [ev('逻辑版 p65, p69, p114', 'lifecycle / PDCA loops')] },
  'roadmap': { name: '路线图', relation: 'milestones in time', slots: 'title, milestones*[{date, title, note, done}], source', avoid: 'more than 7 milestones', evidence: [ev('逻辑版 p31, p113', 'roadmaps')] },
  'gantt': { name: '甘特图', relation: 'overlapping work over time', slots: 'title, from*, to* (YYYY-MM-DD), ticks[{date, label}], tasks*[{label, start, end, state: done|active|next}], today, todayLabel', avoid: 'more than ~9 rows', evidence: [ev('逻辑版 p135', 'gantt')] },
  'tile-map': { name: '方格地图', relation: 'where things are (equal-area tiles)', slots: 'title, body, cols*, rows*, tiles*[{label, col, row, on}], legend, source', avoid: 'implying exact geography; sizes that suggest area', evidence: [ev('深蓝版 p500, p550, p604; 逻辑版 p167–172', 'map distributions')] },
  'team-grid': { name: '团队', relation: 'people and roles', slots: 'title, people*[{name, role, note, src, mark}] (monogram `mark` when no photo)', avoid: 'stock portraits of people who are not on the team', evidence: [ev('深蓝版 p400', 'portrait cards')] },
  'fishbone': { name: '鱼骨归因', relation: 'causes grouped by category', slots: 'title, effect*, categories*[≤6 {title, causes[]}], source', avoid: 'causes without evidence', evidence: [ev('逻辑版 p78, p112', 'fishbone / 5Why')] },
};

/** Build one component. Returns the element list (ids, group, role, motion set). */
export function build(kind, { id, direction: ad, data = {} } = {}) {
  const fn = B[kind];
  if (!fn) throw new Error(`unknown component ${kind}; use one of ${Object.keys(B).join(', ')}`);
  if (!id || !/^[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(id)) throw new Error('component id must be a short id (letters, digits, _ or -)');
  const t = context(id, ad);
  fn(t, data);
  return t.out;
}

/** Ops that put a component on a slide (optionally setting the slide background). */
export function componentOps(slideId, kind, opts = {}) {
  const els = build(kind, opts);
  const ops = els.map((element) => ({ op: 'add_element', slide_id: slideId, element }));
  if (opts.background !== false) ops.unshift({ op: 'set_slide', slide_id: slideId, props: { background: direction(opts.direction).c.bg } });
  return ops;
}

export const KINDS = Object.keys(B);
