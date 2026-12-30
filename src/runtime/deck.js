// zuoyi-ppt Runtime — deck model and the one mutation path.
import {scenarioConfig} from '../../studio/scenario.js';
//
// The deck JSON is the single source of truth. Humans (Studio) and agents
// (CLI / MCP) both mutate it only through applyBatch(), which:
//   1. validates every op on a deep copy (all-or-nothing),
//   2. checks optimistic concurrency per target (element/slide `rev` vs the
//      caller's base_revision), so a stale agent plan never silently
//      overwrites a newer human edit,
//   3. checks job scope (selection-bound edits cannot touch other elements),
//   4. bumps the deck revision once and emits one event per op, each carrying
//      the post-image of what changed so clients apply it without re-deriving
//      op semantics,
//   5. records an inverse batch for undo.

import { textLayout } from './text-layout.js';
import {coverStyles,titleLayout} from '../../studio/cover-type.js';
import { pitchTable, paintAt } from './delivery.js';
import { pitchReview } from '../../studio/visual-review.js';
import { tableStyles } from '../../studio/table-style.js';
import { parsePath } from '../../studio/path.js';
import { validModel } from '../export/model3d.js';
import { validateNative } from '../export/office.js';
import { transitionByKind } from '../../studio/office-transitions.js';
import { officeByKey } from '../../studio/office-presets.js';
import { schedule, motionClass, moveOffset, MAX_MOTIONS, MAX_DELAY, MOTION_EFFECTS as MOTION_EFFECT_LIST, DIAGONALS, DRIFT_DIRECTIONS, DRIFT_DISTANCES, DRIFT_DEFAULT, DRIFT_PX, driftPx, driftDuration, motionSequence } from '../../studio/motion.js';

export const SLIDE_W = 1280; // stage units = CSS px at 96 dpi -> 13.333in
export const SLIDE_H = 720;  //                                   -> 7.5in

export const ELEMENT_TYPES = new Set(['text', 'shape', 'image', 'line', 'table', 'chart', 'video']);
export const SHAPES = new Set(['rect', 'roundRect', 'ellipse', 'triangle', 'rightArrow', 'chevron', 'hexagon', 'diamond', 'custom']);
import {chartProblem,chartFields,order as chartTypes,chartAdvice} from '../../studio/chart-model.js';
export const CHART_TYPES = new Set(chartTypes);

const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const COLOR_RE = /^#?[0-9A-Fa-f]{6}$/;

// Fields an element may carry, by type. Anything else is rejected so a model
// cannot smuggle arbitrary data/markup into the document.
// Scene graph: `group` ties the elements of one component instance together
// (select / move / edit as a unit); `role` names what an element is for inside
// that component (title, kpi_value, hero_image ...). Both are plain ids, so
// agents can address "the value of the second KPI card" without guessing.
const COMMON = ['x', 'y', 'w', 'h', 'rot', 'rot3d', 'name', 'locked', 'motion', 'group', 'role', 'morph', 'link', 'layer', 'provenance']; // provenance: where a fact or picture came from, never drawn (SKILL.md clean presentation layer)
// Depth layer of an element in a multi-layer composition (APP-019). Optional: inferred when absent.
export const LAYERS = ['background', 'structure', 'subject', 'foreground', 'emphasis'];
const TEXT_STYLE = ['letterSpacing', 'textFill', 'textOutline', 'text', 'runs', 'fontSize', 'fontFace', 'fontWeight', 'textRole', 'bold', 'italic', 'underline', 'color', 'align', 'valign', 'lineHeight', 'fill', 'padding', 'bullets', 'vertical'];
const FIELDS = {
  text: [...COMMON, ...TEXT_STYLE, 'titleArt'],
  shape: [...COMMON, 'scenario', 'pattern', 'depth', 'shape', 'fill', 'lineColor', 'lineWidth', 'radius', 'opacity', 'path', 'shadow', 'softEdge', ...TEXT_STYLE],
  image: [...COMMON, 'model3d', 'flipH', 'flipV', 'blur', 'src', 'fit', 'alt', 'opacity', 'shadow', 'clip', 'radius', 'path', 'brightness', 'softEdge', 'crop', 'contrast', 'grayscale', 'duotone', 'transparentColor'],
  // 插入 → 视频: plays muted with the slide (PowerPoint 开始: 自动), `loop` = 循环播放，直到停止
  video: [...COMMON, 'clickToggle', 'bookmarks', 'src', 'poster', 'videoAspect', 'fit', 'alt', 'opacity', 'loop', 'muted'],
  line: [...COMMON, 'color', 'width', 'dash', 'arrowEnd', 'arrowStart', 'flipV'],
  table: [...COMMON, 'rows', 'header', 'fontSize', 'color', 'headerFill', 'headerColor', 'borderColor', 'fontFace', 'colW', 'tableStyle', 'emphasisColumn'],
  chart: [...COMMON, ...chartFields],
};

export class RuntimeError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
  toJSON() { return { code: this.code, message: this.message, ...this.details }; }
}
const fail = (code, msg, details) => { throw new RuntimeError(code, msg, details); };

export const clone = (v) => structuredClone(v);

export function newDeck({ id, title = 'Untitled deck' } = {}) {
  return {
    schema: 'zuoyi-ppt.deck/1',
    id,
    title,
    size: { w: SLIDE_W, h: SLIDE_H },
    theme: {
      fontFace: 'Microsoft YaHei',
      colors: {
        primary: '1F4E79', accent2: '1F4E79', accent: 'E07A1F', accentInk: '96440A', onAccent: '1F2328',
        text: '1F2328', ink: '1F2328', muted: '6E7781', faint: '99A2AC', line: 'D0D7DE',
        background: 'FFFFFF', bg: 'FFFFFF', surface: 'F6F8FA', scrim: 'FFFFFF',
      },
    },
    revision: 0,
    seq: 0,
    slides: [],
  };
}

// ---------------------------------------------------------------- lookup
export function findSlide(deck, slideId) {
  return deck.slides.find((s) => s.id === slideId) || null;
}
export function findElement(deck, elementId) {
  for (const slide of deck.slides) {
    const idx = slide.elements.findIndex((e) => e.id === elementId);
    if (idx >= 0) return { slide, element: slide.elements[idx], index: idx };
  }
  return null;
}
function allIds(deck) {
  const ids = new Set();
  for (const s of deck.slides) { ids.add(s.id); for (const e of s.elements) ids.add(e.id); }
  return ids;
}

// ---------------------------------------------------------------- validation
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function normColor(v, label) {
  if (v === null || v === undefined || v === 'none') return v === 'none' ? 'none' : v;
  if (typeof v !== 'string' || !COLOR_RE.test(v)) fail('INVALID_OP', `${label} must be a 6-digit hex color`, { value: v });
  return v.replace('#', '').toUpperCase();
}

// Components use the art-direction names. Imported decks and the renderer
// use their older aliases. A partial patch must keep both sets in sync and
// preserve the user's extra swatches. The inverse removes newly added keys.
function patchColors(current, patch, inverse) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch))
    fail('INVALID_OP', 'theme.colors must be an object of named 6-digit hex colors');
  const colors = { ...current };
  const write = (key, value) => {
    if (!Object.hasOwn(current, key)) inverse[key] = null;
    if (value === null) delete colors[key];
    else colors[key] = value;
  };
  for (const [key, value] of Object.entries(patch)) {
    if (!key.trim() || key.length > 100 || ['__proto__','prototype','constructor'].includes(key) ||
        (value !== null && (typeof value !== 'string' || !COLOR_RE.test(value))))
      fail('INVALID_OP', 'theme.colors requires named 6-digit hex colors');
    write(key, value === null ? null : normColor(value, key));
  }
  for (const [canonical, alias] of [['text','ink'],['background','bg'],['primary','accent2']]) {
    if (patch[canonical] != null && !Object.hasOwn(patch, alias)) write(alias, colors[canonical]);
    else if (patch[alias] != null && !Object.hasOwn(patch, canonical)) write(canonical, colors[alias]);
  }
  return colors;
}

export function validateImageSrc(src) {
  if (typeof src !== 'string' || !src) fail('INVALID_OP', 'image.src must be a non-empty string');
  if (src.startsWith('data:')) {
    if (!/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src)) fail('INVALID_OP', 'image data URI must be base64 png/jpeg/gif/webp/svg');
    return src;
  }
  // project-relative asset path; resolved & contained by the store layer
  if (!/^assets\/[A-Za-z0-9._-]+$/.test(src)) fail('INVALID_OP', 'image.src must be a data: URI or assets/<file>', { value: src });
  return src;
}
export const VIDEO_EXT = ['.mp4', '.m4v', '.webm', '.mov'];
export function validateVideoSrc(src) {
  if (typeof src !== 'string' || !/^assets\/[A-Za-z0-9._-]+\.(mp4|m4v|webm|mov)$/i.test(src)) fail('INVALID_OP', 'video.src must be assets/<file>.mp4|m4v|webm|mov (upload with zppt asset)', { value: src });
  return src;
}

// Rich text: an ordered list of styled runs; "\n" inside a run starts a new
// paragraph. Run fields override the element's own text style. The element's
// `text` is always the plain projection of its runs, so search, validation and
// agents that only read `text` keep working.
const RUN_FIELDS = ['text', 'bold', 'italic', 'underline', 'color', 'fontSize', 'fontFace', 'fontWeight'];
// 100..900 in steps of 50 (350 = Semilight). PowerPoint gets the matching face name (studio/fonts.js).
const checkWeight = (v, where) => { if (!Number.isInteger(v) || v < 100 || v > 900 || v % 50) fail('INVALID_OP', `${where} must be 100..900 in steps of 50`); return v; };
export function sanitizeRuns(runs) {
  if (!Array.isArray(runs)) fail('INVALID_OP', 'runs must be an array of {text, bold?, italic?, underline?, color?, fontSize?, fontFace?}');
  if (runs.length > 500) fail('INVALID_OP', 'too many runs (max 500)');
  const out = [];
  runs.forEach((r, i) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) fail('INVALID_OP', `runs[${i}] must be an object`);
    const run = {};
    for (const [k, v] of Object.entries(r)) {
      if (!RUN_FIELDS.includes(k)) fail('INVALID_OP', `runs[${i}].${k} is not allowed`, { allowed: RUN_FIELDS });
      if (v === null || v === undefined) continue;
      if (k === 'text') { if (typeof v !== 'string') fail('INVALID_OP', `runs[${i}].text must be a string`); run.text = v; }
      else if (k === 'fontSize') { if (!isNum(v) || v < 4 || v > 400) fail('INVALID_OP', `runs[${i}].fontSize out of range 4..400`); run.fontSize = v; }
      else if (k === 'color') run.color = normColor(v, `runs[${i}].color`);
      else if (k === 'fontFace') { if (typeof v !== 'string') fail('INVALID_OP', `runs[${i}].fontFace must be a string`); run.fontFace = v; }
      else if (k === 'fontWeight') run.fontWeight = checkWeight(v, `runs[${i}].fontWeight`);
      else run[k] = Boolean(v);
    }
    if (typeof run.text !== 'string') fail('INVALID_OP', `runs[${i}].text is required`);
    if (run.text === '') return; // drop empty runs
    const prev = out[out.length - 1];
    const sameStyle = prev && RUN_FIELDS.every((f) => f === 'text' || prev[f] === run[f]);
    if (sameStyle) prev.text += run.text; else out.push(run); // merge adjacent identical styles
  });
  const total = out.reduce((n, r) => n + r.text.length, 0);
  if (total > 20000) fail('INVALID_OP', 'runs text too long');
  return out;
}
export const runsText = (runs) => runs.map((r) => r.text).join('');

// Entrance motion with a narrative job (order, cause, scale, reveal). One
// automatic sequence per slide: `trigger` after = starts when the previous
// effect ends, with = together with it, click = waits for the presenter.
export const MOTION_EFFECTS = new Set(MOTION_EFFECT_LIST);
export function sanitizeMotion(m) {
  if (Array.isArray(m)) {
    if (!m.length || m.length > MAX_MOTIONS) fail('INVALID_OP', `motion array must hold 1..${MAX_MOTIONS} motions`);
    const list = m.map(sanitizeOne);
    return list.length === 1 ? list[0] : list;
  }
  return sanitizeOne(m);
}
// repeat (重复: 2..100 times, or 'loop' = 直到幻灯片末尾) and autoReverse (自动翻转: play forward, then back)
const MOTION_KEYS = {
  'fly-up': ['ease'], 'fly-down': ['ease'], 'fly-left': ['ease'], 'fly-right': ['ease'],
  blink: ['repeat'], 'drift-out': ['direction', 'distance', 'ease'], drift: ['direction', 'distance', 'ease', 'fullFade'], move: ['direction', 'distance', 'ease', 'path', 'repeat', 'autoReverse'], scale: ['scale', 'ease', 'repeat', 'autoReverse'], spin: ['angle', 'ease', 'repeat', 'autoReverse'] };
// ease (move / scale / spin): decel (default, full ease-out), linear (PowerPoint 平滑开始 = 平滑结束 = 0), smooth (PowerPoint default 50 / 50)
export const MOTION_EASES = ['decel', 'linear', 'smooth'];
/** Spin turns evenly by default (PowerPoint 陀螺旋); move and scale decelerate. */
export const defaultEase = (effect) => (effect === 'spin' ? 'linear' : 'decel');
function sanitizeOne(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) fail('INVALID_OP', 'motion must be {effect, trigger?, delay?, duration?} or an array of them');
  const native = officeByKey.has(m.effect);
  const extra = native ? ['native','repeat','autoReverse'] : Object.hasOwn(MOTION_KEYS, m.effect) ? MOTION_KEYS[m.effect] : [];
  if (!extra.includes('direction') && (m.direction !== undefined || m.distance !== undefined)) fail('INVALID_OP', 'motion.direction / motion.distance only apply to effect "drift" or "move"');
  for (const k of Object.keys(m)) if (!['effect', 'trigger', 'delay', 'duration', 'order', 'fromStart', 'wholeGroup', 'textOnly', 'paragraph', 'clickTarget', ...extra].includes(k)) fail('INVALID_OP', `motion.${k} is not allowed${['direction', 'distance', 'scale', 'angle', 'ease', 'repeat', 'autoReverse'].includes(k) ? ` on effect "${m.effect}"` : ''}`);
  if (!MOTION_EFFECTS.has(m.effect)) fail('INVALID_OP', `motion.effect must be one of ${[...MOTION_EFFECTS].join(',')}`);
  const drift = m.effect === 'drift' || m.effect === 'drift-out', move = m.effect === 'move';
  const trigger = m.trigger ?? 'after';
  if (!['after', 'with', 'click'].includes(trigger)) fail('INVALID_OP', 'motion.trigger must be after|with|click');
  let direction, distance;
  // move along a custom curve: `path` (M/L/C/Q in stage px, relative to the start point) replaces direction / distance
  if (move && m.path !== undefined) {
    if (m.direction !== undefined || m.distance !== undefined) fail('INVALID_OP', 'motion.path replaces motion.direction / motion.distance');
    if (typeof m.path !== 'string' || m.path.length > 20000) fail('INVALID_OP', 'motion.path must be a string (max 20000 chars)');
    let cmds;
    try { cmds = parsePath(m.path); } catch (e) { fail('INVALID_OP', `motion.path: ${e.message}`); }
    if (cmds.length < 2) fail('INVALID_OP', 'motion.path needs at least one segment after M');
  } else if (drift || move) {
    direction = m.direction ?? (move ? 'right' : DRIFT_DEFAULT.direction); distance = m.distance ?? (move ? 'long' : DRIFT_DEFAULT.distance);
    const directions=drift?[...DRIFT_DIRECTIONS,...DIAGONALS]:DRIFT_DIRECTIONS;
    if (!directions.includes(direction)) fail('INVALID_OP', `motion.direction must be one of ${directions.join('|')} (where the element travels; up = ${drift ? 'arrives from below' : 'moves up'})`);
    const max = move ? 1600 : DRIFT_PX.max;
    const okNum = isNum(distance) && distance >= DRIFT_PX.min && distance <= max;
    if (!DRIFT_DISTANCES.includes(distance) && !okNum) fail('INVALID_OP', `motion.distance must be ${DRIFT_DISTANCES.join('|')} or ${DRIFT_PX.min}..${max} px`);
    if (okNum) distance = Math.round(distance);
  }
  const delay = m.delay ?? 0, duration = m.duration ?? (drift ? driftDuration(driftPx({ direction, distance })) : move ? 1000 : 500);
  if (!isNum(delay) || delay < 0 || delay > MAX_DELAY) fail('INVALID_OP', `motion.delay must be 0..${MAX_DELAY} ms`);
  // PowerPoint 持续时间 goes up to 59.99 s (T033: a 20 s 陀螺旋)
  if (!isNum(duration) || duration < (native ? 1 : 100) || duration > 60000) fail('INVALID_OP', 'motion.duration must be 100..60000 ms');
  const out = { effect: m.effect, trigger, delay, duration };
  if (native && m.native) {
    try { out.native = validateNative(m.effect,m.native); }
    catch { fail('INVALID_OP', 'Invalid PowerPoint timing data'); }
  }
  for (const key of ['fromStart', 'wholeGroup', 'textOnly', 'fullFade']) {
    if (m[key] === undefined) continue;
    if (typeof m[key] !== 'boolean') fail('INVALID_OP', 'motion.' + key + ' must be boolean');
    if (m[key]) out[key] = true;
  }
  if (m.paragraph!==undefined) {
    if (!Number.isInteger(m.paragraph) || m.paragraph<0 || m.paragraph>19999 || m.wholeGroup)
      fail('INVALID_OP','Invalid paragraph target');
    out.paragraph=m.paragraph;
  }
  if (m.clickTarget!==undefined) {
    if (typeof m.clickTarget!=='string' || !ID_RE.test(m.clickTarget)) fail('INVALID_OP','Invalid click target');
    out.clickTarget=m.clickTarget;
  }
  if (out.fromStart && trigger !== 'with') fail('INVALID_OP', 'fromStart needs a concurrent effect');
  if (out.wholeGroup && out.textOnly) fail('INVALID_OP', 'a group is not a text range');
  if (m.order !== undefined) {
    if (!Number.isSafeInteger(m.order) || m.order < 0) fail('INVALID_OP', 'motion.order must be a non-negative safe integer');
    out.order = m.order;
  }
  if (move && m.path !== undefined) out.path = m.path.trim();
  else if (drift || move) Object.assign(out, { direction, distance });
  if (m.effect === 'scale') {
    const v = m.scale ?? 1.5;
    if (!isNum(v) || v < 0.05 || v > 20) fail('INVALID_OP', 'motion.scale must be 0.05..20 (1.5 = 150 %, 8 = 800 %)');
    out.scale = v;
  }
  if (m.effect === 'spin') {
    const v = m.angle ?? 360;
    if (!isNum(v) || Math.abs(v) > 3600 || v === 0) fail('INVALID_OP', 'motion.angle must be a non-zero number of degrees within ±3600');
    out.angle = v;
  }
  if (m.ease !== undefined) {
    if (!MOTION_EASES.includes(m.ease)) fail('INVALID_OP', `motion.ease must be ${MOTION_EASES.join('|')}`);
    if (m.ease !== defaultEase(m.effect)) out.ease = m.ease;
  }
  if (m.repeat !== undefined) {
    if (m.repeat !== 'loop' && !(Number.isInteger(m.repeat) && m.repeat >= 2 && m.repeat <= 100)) fail('INVALID_OP', "motion.repeat must be 2..100 or 'loop' (直到幻灯片末尾)");
    out.repeat = m.repeat;
  }
  if (m.autoReverse !== undefined) {
    if (typeof m.autoReverse !== 'boolean') fail('INVALID_OP', 'motion.autoReverse must be true or false');
    if (m.autoReverse) out.autoReverse = true;
  }
  return out;
}

// Fill: a hex colour, 'none', 'slide-bg' (show the slide background through
// the shape, PowerPoint 幻灯片背景填充) or a gradient
// {type: linear|radial, angle?, stops: [{color, pos 0..1, opacity? 0..1}]}.
export function sanitizeFill(v, { rich }) {
  if (typeof v === 'string' && v === 'slide-bg') { if (!rich) fail('INVALID_OP', 'fill "slide-bg" only applies to shapes'); return v; }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (!rich) fail('INVALID_OP', 'gradient fills only apply to shapes');
    for (const k of Object.keys(v)) if (!['type', 'angle', 'stops'].includes(k)) fail('INVALID_OP', `fill.${k} is not allowed`);
    const type = v.type ?? 'linear';
    if (!['linear', 'radial'].includes(type)) fail('INVALID_OP', 'fill.type must be linear|radial');
    if (!Array.isArray(v.stops) || v.stops.length < 2 || v.stops.length > 10) fail('INVALID_OP', 'fill.stops must hold 2..10 stops');
    const stops = v.stops.map((st, i) => {
      if (!st || typeof st !== 'object') fail('INVALID_OP', `fill.stops[${i}] must be {color, pos, opacity?}`);
      const pos = st.pos ?? i / (v.stops.length - 1), opacity = st.opacity ?? 1;
      if (!isNum(pos) || pos < 0 || pos > 1) fail('INVALID_OP', `fill.stops[${i}].pos must be 0..1`);
      if (!isNum(opacity) || opacity < 0 || opacity > 1) fail('INVALID_OP', `fill.stops[${i}].opacity must be 0..1`);
      const color = normColor(st.color, `fill.stops[${i}].color`);
      if (!color || color === 'none') fail('INVALID_OP', `fill.stops[${i}].color is required`);
      return opacity === 1 ? { color, pos } : { color, pos, opacity };
    }).sort((a, b) => a.pos - b.pos);
    const out = { type, stops };
    if (type === 'linear') { const a = v.angle ?? 90; if (!isNum(a)) fail('INVALID_OP', 'fill.angle must be a number (degrees, 0 = left to right, 90 = top to bottom)'); out.angle = ((a % 360) + 360) % 360; }
    return out;
  }
  return normColor(v, 'fill');
}

// Outer shadow / glow: {color?, opacity 0..1, blur px, distance px, angle deg, size 0.5..2}.
// PowerPoint 阴影: 透明度 = 1 - opacity, 大小 = size, 模糊 / 距离 in pt (px = pt x 4/3).
export function sanitizeShadow(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('INVALID_OP', 'shadow must be {color?, opacity?, blur?, distance?, angle?, size?}');
  for (const k of Object.keys(v)) if (!['color', 'opacity', 'blur', 'distance', 'angle', 'size'].includes(k)) fail('INVALID_OP', `shadow.${k} is not allowed`);
  const out = { color: normColor(v.color ?? '000000', 'shadow.color'), opacity: v.opacity ?? 0.4, blur: v.blur ?? 8, distance: v.distance ?? 0, angle: v.angle ?? 45, size: v.size ?? 1 };
  if (!isNum(out.opacity) || out.opacity < 0 || out.opacity > 1) fail('INVALID_OP', 'shadow.opacity must be 0..1');
  if (!isNum(out.blur) || out.blur < 0 || out.blur > 200) fail('INVALID_OP', 'shadow.blur must be 0..200 px');
  if (!isNum(out.distance) || out.distance < 0 || out.distance > 200) fail('INVALID_OP', 'shadow.distance must be 0..200 px');
  if (!isNum(out.angle)) fail('INVALID_OP', 'shadow.angle must be degrees');
  if (!isNum(out.size) || out.size < 0.5 || out.size > 2) fail('INVALID_OP', 'shadow.size must be 0.5..2 (1.02 = 102 %)');
  out.angle = ((out.angle % 360) + 360) % 360;
  return out;
}

// Slide background: a hex colour or {image: src, color?} (picture fill,
// 设置背景格式 -> 图片或纹理填充). `color` is the picture's dominant tone, used
// for contrast checks and as the PPTX fallback.
const PROV_KEYS = ['kind', 'source', 'url', 'author', 'license', 'retrieved', 'sha256', 'tool', 'prompt', 'note', 'claims'];
export const TEXT_ROLES = ['heading', 'body', 'numeral', 'caption'];
// theme.type: the deck's type system, one face and weight per role (art-direction.md §Type).
export function sanitizeType(v) {
  if (v === null) return null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('INVALID_OP', `theme.type must be {${TEXT_ROLES.join(', ')}}: each {face, weight}`);
  const out = {};
  for (const [role, r] of Object.entries(v)) {
    if (!TEXT_ROLES.includes(role)) fail('INVALID_OP', `theme.type.${role} is not a role (${TEXT_ROLES.join(', ')})`);
    if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).some((k) => !['face', 'weight'].includes(k))) fail('INVALID_OP', `theme.type.${role} must be {face, weight}`);
    const o = {};
    if (r.face !== undefined) { if (typeof r.face !== 'string' || !r.face.trim() || r.face.length > 64) fail('INVALID_OP', `theme.type.${role}.face must be a font name`); o.face = r.face.trim(); }
    if (r.weight !== undefined) { if (!Number.isInteger(r.weight) || r.weight < 100 || r.weight > 900 || r.weight % 50) fail('INVALID_OP', `theme.type.${role}.weight must be 100..900`); o.weight = r.weight; }
    out[role] = o;
  }
  return out;
}

export function sanitizeProvenance(v) {
  if (v === null) return null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('INVALID_OP', `provenance must be an object with ${PROV_KEYS.join('/')}`);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!PROV_KEYS.includes(k)) fail('INVALID_OP', `provenance.${k} is not allowed (${PROV_KEYS.join(', ')})`);
    if (k === 'claims') {
      if (!Array.isArray(x) || x.length > 20 || x.some((c) => typeof c !== 'string' || c.length > 600)) fail('INVALID_OP', 'provenance.claims must be up to 20 strings');
      out[k] = x;
    } else {
      if (typeof x !== 'string' || x.length > 2000) fail('INVALID_OP', `provenance.${k} must be a string of at most 2000 characters`);
      out[k] = x;
    }
  }
  if (out.kind && !['photo', 'generated', 'procedural', 'user', 'data', 'quote'].includes(out.kind)) fail('INVALID_OP', 'provenance.kind must be photo|generated|procedural|user|data|quote');
  return out;
}

export function sanitizeBackground(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of Object.keys(v)) if (!['image', 'color'].includes(k)) fail('INVALID_OP', `background.${k} is not allowed`);
    const out = { image: validateImageSrc(v.image) };
    if (v.color !== undefined) out.color = normColor(v.color, 'background.color');
    return out;
  }
  return normColor(v, 'background');
}

// Slide transition: {kind: fade|push|morph, duration ms, direction? (push)}.
// morph = PowerPoint 平滑: elements with the same `morph` key on consecutive
// slides travel, resize, turn and recolour into each other.
export const TRANSITIONS = ['fade', 'push', 'morph', 'cut', 'flash', 'wipe', 'cover', 'pull'];
export function sanitizeTransition(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('INVALID_OP', 'transition must be {kind, duration?, direction?, advanceAfter?}');
  for (const k of Object.keys(v)) if (!['kind', 'duration', 'direction', 'advanceAfter', 'advanceClick'].includes(k)) fail('INVALID_OP', `transition.${k} is not allowed`);
  if (!TRANSITIONS.includes(v.kind) && !transitionByKind.has(v.kind)) fail('INVALID_OP', `transition.kind must be one of ${TRANSITIONS.join('|')}`);
  const duration = v.duration ?? (v.kind === 'morph' ? 1500 : 700);
  if (!isNum(duration) || duration < (v.kind === 'cut' ? 0 : 100) || duration > 10000) fail('INVALID_OP', 'transition.duration is invalid');
  const out = { kind: v.kind, duration: Math.round(duration) };
  if (v.advanceClick !== undefined) {
    if (typeof v.advanceClick !== 'boolean') fail('INVALID_OP', 'transition.advanceClick must be boolean');
    if (!v.advanceClick) out.advanceClick = false;
  }
  if (['push','wipe','cover','pull'].includes(v.kind)) { const d = v.direction ?? 'left'; if (!DRIFT_DIRECTIONS.includes(d)) fail('INVALID_OP', `transition.direction must be ${DRIFT_DIRECTIONS.join('|')}`); out.direction = d; }
  else if (v.direction !== undefined) fail('INVALID_OP', 'transition.direction only applies to push, wipe, cover or pull');
  // 换片方式 → 设置自动换片时间: go on to the next slide this many ms after the slide's build
  if (v.advanceAfter !== undefined) {
    if (!isNum(v.advanceAfter) || v.advanceAfter < 0 || v.advanceAfter > 600000) fail('INVALID_OP', 'transition.advanceAfter must be 0..600000 ms (自动换片时间)');
    out.advanceAfter = Math.round(v.advanceAfter);
  }
  return out;
}

function sanitizeProps(type, props, { partial }) {
  if (!props || typeof props !== 'object' || Array.isArray(props)) fail('INVALID_OP', 'props must be an object');
  const allowed = FIELDS[type];
  const out = {};
  for (const [k, v] of Object.entries(props)) {
    if (k === 'id' || k === 'type' || k === 'rev') continue;
    if (!allowed.includes(k)) fail('INVALID_OP', `field "${k}" is not allowed on ${type}`, { field: k, allowed });
    if (v === null) { out[k] = null; continue; } // null = remove field
    switch (k) {
      case 'scenario':
        try { out.scenario=scenarioConfig(v); } catch(error) { fail('INVALID_OP',error.message); }
        break;
      case 'x': case 'y': case 'w': case 'h': case 'rot': case 'fontSize': case 'lineWidth':
      case 'radius': case 'opacity': case 'lineHeight': case 'padding': case 'width': case 'yMin': case 'yMax':
        if (!isNum(v)) fail('INVALID_OP', `${k} must be a finite number`, { value: v });
        if ((k === 'w' || k === 'h') && v < 0) fail('INVALID_OP', `${k} must be >= 0`);
        if (k === 'fontSize' && (v < 4 || v > 400)) fail('INVALID_OP', 'fontSize out of range 4..400');
        out[k] = v; break;
      case 'titleArt':
        if(typeof v!=='string'||!Object.hasOwn(coverStyles,v))fail('INVALID_OP','Unknown cover treatment');
        out.titleArt=v;break;
      case 'letterSpacing':
        if (!isNum(v) || v < -12 || v > 100) fail('INVALID_OP', 'letterSpacing must be -12..100 px');
        out[k] = v; break;
      case 'textFill':
        if (v?.type === 'picture') {
          const {src, crop, duotone} = v;
          if (Object.keys(v).some(key=>!['type','src','crop','duotone'].includes(key)) ||
              typeof src !== 'string' || !/^assets\/[\w.-]+\.(?:png|jpe?g)$/i.test(src))
            fail('INVALID_OP','图片填字需要项目中的 PNG 或 JPEG 图片。');
          const fx = sanitizeProps('image', { ...(crop!=null?{crop}:{}), ...(duotone!=null?{duotone}:{}) }, {partial:true});
          if (fx.duotone?.some(c=>!c||c==='none')) fail('INVALID_OP','图片填字需要两种有效颜色。');
          out[k] = {type:'picture',src,...fx}; break;
        }
        if (v?.type === 'stripes') {
          if (Object.keys(v).some(key=>!['type','color'].includes(key)) || !v.color || v.color==='none')
            fail('INVALID_OP','横纹填字需要一种有效颜色。');
          out[k] = {type:'stripes',color:normColor(v.color,'textFill.color')}; break;
        }
        if (v === 'slide-bg') fail('INVALID_OP', 'Use a gradient, hex or none for textFill');
        out[k] = sanitizeFill(v, { rich:true }); break;
      case 'textOutline':
        if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(x => !['width','color'].includes(x)) ||
            !isNum(v.width) || v.width <= 0 || v.width > 24 || !v.color || v.color === 'none') {
          fail('INVALID_OP', 'textOutline requires color and width in (0,24] px');
        }
        out[k] = {width:v.width,color:normColor(v.color,'textOutline.color')}; break;
      case 'depth': case 'blur':
        if (!isNum(v) || v < 0 || v > 100) fail('INVALID_OP', k + ' must be 0..100 px');
        out[k] = v; break;
      case 'pattern': {
        if (!/^pct(5|10|20|25|30|40|50|60|70|75|80|90)$/.test(v?.preset) || typeof v.preset !== 'string'
          || typeof v.background !== 'string' || !/^[0-9a-f]{6}$/i.test(v.background)) fail('INVALID_OP', 'Invalid pattern fill');
        out[k] = { preset: v.preset, background: v.background.toUpperCase() };
        break;
      }
      case 'fill': out[k] = sanitizeFill(v, { rich: type === 'shape' }); break;
      case 'shadow': out[k] = sanitizeShadow(v); break;
      case 'color': case 'lineColor': case 'headerFill': case 'headerColor': case 'borderColor':
        out[k] = normColor(v, k); break;
      case 'colors':
        if (!Array.isArray(v)) fail('INVALID_OP', 'colors must be an array');
        out[k] = v.map((c, i) => normColor(c, `colors[${i}]`)); break;
      case 'bold': case 'italic': case 'underline': case 'locked': case 'header': case 'showLegend': case 'vertical':
      case 'clickToggle': case 'showValues': case 'arrowEnd': case 'arrowStart': case 'bullets': case 'flipH': case 'flipV': case 'loop': case 'muted':
        out[k] = Boolean(v); break;
      case 'runs': out[k] = sanitizeRuns(v); break;
      case 'motion':
        out[k] = sanitizeMotion(v);
        if(type!=='video' && [out[k]].flat().some(m=>officeByKey.get(m.effect)?.kind==='mediacall'))
          fail('INVALID_OP','媒体控制动画只适用于视频');
        break;
      case 'group': case 'role': case 'morph':
        if (typeof v !== 'string' || !ID_RE.test(v)) fail('INVALID_OP', `${k} must be an id (letters, digits, _ or -, starting with a letter)`, { value: v });
        out[k] = v; break;
      case 'fontWeight': out[k] = checkWeight(v, 'fontWeight'); break;
      case 'layer': if (!LAYERS.includes(v)) fail('INVALID_OP', `layer must be one of ${LAYERS.join('|')}`); out[k] = v; break;
      case 'provenance': // research layer (APP-017/018): where a fact or picture came from. Never rendered on the slide.
        out[k] = sanitizeProvenance(v); break;
      case 'text': case 'name': case 'alt': case 'title': case 'unit': case 'sizeTitle': case 'fontFace':
        if (typeof v !== 'string') fail('INVALID_OP', `${k} must be a string`);
        if (v.length > 20000) fail('INVALID_OP', `${k} too long`);
        out[k] = v; break;
      case 'align':
        if (!['left', 'center', 'right', 'justify'].includes(v)) fail('INVALID_OP', 'align must be left|center|right|justify');
        out[k] = v; break;
      case 'valign':
        if (!['top', 'middle', 'bottom'].includes(v)) fail('INVALID_OP', 'valign must be top|middle|bottom');
        out[k] = v; break;
      case 'shape':
        if (!SHAPES.has(v)) fail('INVALID_OP', `shape must be one of ${[...SHAPES].join(',')}`);
        out[k] = v; break;
      case 'path': // shape: 'custom' outline, M/L/C/Q/Z in a 0..1000 box (studio/path.js)
        try { parsePath(v); } catch (e) { fail('INVALID_OP', `path: ${e.message}`); }
        out[k] = v.trim(); break;
      case 'softEdge': // 效果 → 柔化边缘: the outline fades to transparent over this many px, inwards (PowerPoint 0..100 磅 = 0..133 px; 40 磅 = 53 px)
        if (!isNum(v) || v < 1 || v > 134) fail('INVALID_OP', 'softEdge must be 1..134 px (PowerPoint 柔化边缘 磅 x 4/3)');
        out[k] = Math.round(v); break;
      case 'brightness': // PowerPoint 图片校正 亮度 -100 %..100 % as -1..1 (negative = towards black)
        if (!isNum(v) || v < -1 || v > 1) fail('INVALID_OP', 'brightness must be a number from -1 to 1 (PowerPoint 亮度 -100 %..100 %)');
        out[k] = v; break;
      // 图片处理 (APP-018): all native PowerPoint picture adjustments, so Studio, presenter
      // and PPTX show the same picture from the same data.
      case 'crop': { // 裁剪: fractions cut from each edge of the source picture (a:srcRect); the rest fills the box
        if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((x) => !['l', 't', 'r', 'b'].includes(x))) fail('INVALID_OP', 'crop must be {l?, t?, r?, b?}: fractions 0..0.995 cut from each edge');
        const c = {};
        for (const e of ['l', 't', 'r', 'b']) { const n = v[e] ?? 0; if (!isNum(n) || n < 0 || n > 0.995) fail('INVALID_OP', `crop.${e} must be 0..0.995`); if (n) c[e] = Math.round(n * 100000) / 100000; }
        if ((c.l || 0) + (c.r || 0) > 0.995 || (c.t || 0) + (c.b || 0) > 0.995) fail('INVALID_OP', 'crop leaves less than 0.5 % of the picture');
        out[k] = c; break;
      }
      case 'contrast': // 图片校正 对比度 -100 %..100 % as -1..1
        if (!isNum(v) || v < -1 || v > 1) fail('INVALID_OP', 'contrast must be a number from -1 to 1 (PowerPoint 对比度 -100 %..100 %)');
        out[k] = v; break;
      case 'grayscale': // 颜色 → 灰度
        if (typeof v !== 'boolean') fail('INVALID_OP', 'grayscale must be true or false');
        out[k] = v; break;
      case 'duotone': // 颜色 → 重新着色: shadows to the first colour, highlights to the second
        if (!Array.isArray(v) || v.length !== 2) fail('INVALID_OP', 'duotone must be [dark colour, light colour]');
        out[k] = v.map((c, i) => normColor(c, `duotone[${i}]`)); break;
      case 'transparentColor': // 颜色 → 设置透明色: one colour of the picture becomes transparent
        out[k] = normColor(v, k); break;
      case 'textRole': // 字体角色: takes face and weight from theme.type[role] unless set on the element
        if (!TEXT_ROLES.includes(v)) fail('INVALID_OP', `textRole must be ${TEXT_ROLES.join('|')}`);
        out[k] = v; break;
      case 'link': // jumps to a slide while presenting (PowerPoint 动作 → 超链接到 幻灯片: 单击鼠标 / 鼠标悬停)
        if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.slide !== 'string' || !v.slide || Object.keys(v).some((x) => !['slide','on','key'].includes(x)) || (v.on !== undefined && !['click', 'hover'].includes(v.on))) fail('INVALID_OP', 'link must be {slide: "<slide id>", on?: "click"|"hover"}');
        if(v.key!==undefined && (v.on==='hover' || typeof v.key!=='string' || !/^(?:Arrow(?:Up|Down|Left|Right)|[AB]|[1-9])$/.test(v.key)))
          fail('INVALID_OP','link.key must be an arrow, A, B or 1–9 on a click link');
        out[k] = v.on === 'hover' ? { slide: v.slide, on: 'hover' } : { slide: v.slide, ...(v.key?{key:v.key}:{}) }; break;
      case 'rot3d': { // 三维旋转 with 透视: x = X 旋转 (turn about the vertical axis), y = Y 旋转 (tilt), perspective = 透视 视角
        if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((x) => !['x', 'y', 'perspective'].includes(x))) fail('INVALID_OP', 'rot3d must be {x?, y?, perspective?} in degrees');
        const r = {};
        for (const a of ['x', 'y']) if (v[a] !== undefined) { if (!isNum(v[a]) || Math.abs(v[a]) > 360) fail('INVALID_OP', `rot3d.${a} must be -360..360 degrees`); r[a] = v[a]; }
        if (v.perspective !== undefined) { if (!isNum(v.perspective) || v.perspective < 1 || v.perspective > 120) fail('INVALID_OP', 'rot3d.perspective must be 1..120 degrees (透视 视角)'); r.perspective = v.perspective; }
        out[k] = r; break;
      }
      case 'model3d':
        if(typeof v?.src!=='string'||!/^assets\/[\w.-]+\.glb$/i.test(v.src)||!validModel(v.tree)) fail('INVALID_OP','Invalid model3d');
        out[k]={src:v.src,tree:structuredClone(v.tree)};break;
      case 'bookmarks':
        if(!Array.isArray(v)||v.length>100||v.some(b=>typeof b?.name!=='string'||!/^[\w .-]{1,80}$/.test(b.name)||!Number.isInteger(b.time)||b.time<0||b.time>86400000))
          fail('INVALID_OP','Invalid video bookmarks');
        out[k]=v.map(({name,time})=>({name,time})); break;
      case 'poster': out[k] = validateImageSrc(v); break;
      case 'clip': // image cropped to a shape (PowerPoint 裁剪为形状): ellipse | roundRect (radius) | custom (path)
        if (!['ellipse', 'roundRect', 'custom'].includes(v)) fail('INVALID_OP', 'clip must be ellipse|roundRect|custom (custom needs path)');
        out[k] = v; break;
      case 'dash':
        if (!['solid', 'dash', 'dot'].includes(v)) fail('INVALID_OP', 'dash must be solid|dash|dot');
        out[k] = v; break;
      case 'videoAspect':
        if (!isNum(v) || v < 0.01 || v > 100) fail('INVALID_OP', 'videoAspect must be 0.01..100');
        out[k] = v; break;
      case 'fit':
        if (!['contain', 'cover', 'stretch'].includes(v)) fail('INVALID_OP', 'fit must be contain|cover|stretch');
        out[k] = v; break;
      case 'src': out[k] = type === 'video' ? validateVideoSrc(v) : validateImageSrc(v); break;
      case 'chartType':
        if (!CHART_TYPES.has(v)) fail('INVALID_OP', `chartType must be one of ${[...CHART_TYPES].join(',')}`);
        out[k] = v; break;
      case 'categories':
        if (!Array.isArray(v) || v.some((c) => typeof c !== 'string')) fail('INVALID_OP', 'categories must be string[]');
        out[k] = v; break;
      case 'series':
        if (!Array.isArray(v) || !v.length) fail('INVALID_OP', 'series must be a non-empty array');
        out[k] = v.map((s, i) => {
          if (!s || typeof s.name !== 'string' || !Array.isArray(s.values) || s.values.some((n) => !isNum(n))) fail('INVALID_OP', `series[${i}] must be {name, values:number[]}`);
          if(s.sizes!=null&&(!Array.isArray(s.sizes)||!s.sizes.every(isNum)))fail('INVALID_OP','sizes must be number[]');
          return { name:s.name,values:[...s.values],...(s.sizes?{sizes:[...s.sizes]}:{}) };
        });
        break;
      case 'rows':
        if (!Array.isArray(v) || !v.length || v.some((r) => !Array.isArray(r) || r.some((c) => typeof c !== 'string'))) fail('INVALID_OP', 'rows must be string[][]');
        out[k] = v; break;
      case 'tableStyle':
        if (typeof v!=='string'||!Object.hasOwn(tableStyles,v)) fail('INVALID_OP','Unknown table style');
        out[k]=v; break;
      case 'emphasisColumn':
        if (!Number.isSafeInteger(v)||v<0) fail('INVALID_OP','emphasisColumn must be a zero-based index');
        out[k]=v; break;
      case 'colW':
        if (!Array.isArray(v) || v.some((n) => !isNum(n) || n <= 0)) fail('INVALID_OP', 'colW must be positive number[]');
        out[k] = v; break;
      default: out[k] = v;
    }
  }
  if (out.runs) {
    if (!out.runs.length) out.runs = null; // empty runs = plain text
    else {
      if ('text' in out && out.text !== null && out.text !== runsText(out.runs)) fail('INVALID_OP', 'text and runs disagree; send runs alone (text is derived)');
      out.text = runsText(out.runs);
    }
  } else if (partial && typeof out.text === 'string' && !('runs' in out)) {
    out.runs = null; // plain text replaces any formatting
  }
  if (!partial) {
    for (const k of ['x', 'y', 'w', 'h']) if (!isNum(out[k])) fail('INVALID_OP', `${type}.${k} is required`);
    if (!out.model3d && [out.motion].flat().some(m=>officeByKey.get(m?.effect)?.model)) fail('INVALID_OP','3D 动画需要模型对象');
    if (type === 'image' && !out.src) fail('INVALID_OP', 'image.src is required');
    if (type === 'video' && !out.src) fail('INVALID_OP', 'video.src is required (assets/<file>.mp4)');
    if (type === 'shape' && !out.shape) out.shape = 'rect';
    if (type === 'table' && !out.rows) fail('INVALID_OP', 'table.rows is required');
    if (type === 'chart' && (!out.chartType || !out.categories || !out.series)) fail('INVALID_OP', 'chart requires chartType, categories, series');
  }
  return out;
}

function mergeProps(target, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v === null) delete target[k]; else target[k] = v;
  }
}

// ---------------------------------------------------------------- scope
// A job scope binds an agent's edit to what the human authorised.
//   { kind: 'selection', slide_id, element_ids } -> may update/delete only those
//        ids, may add new elements on the same slide; nothing else.
//   { kind: 'slide', slide_id } -> anything on that slide.
//   { kind: 'slides', slide_ids } -> anything on those slides; may add slides (which then
//        join the scope) and reorder / delete the listed ones.
//   { kind: 'deck' } -> the whole document, including an empty one.
// `created` / `created_slides` carry what the job itself made, so later batches of the
// same job may keep working on it.
export const SCOPE_KINDS = ['selection', 'slide', 'slides', 'deck'];
function checkScope(deck, scope, op, target) {
  if (!scope || scope.kind === 'deck') return;
  const where = scope.kind === 'slides' ? `slides ${scope.slide_ids.join(',')}` : scope.slide_id;
  const violate = (why) => fail('SCOPE_VIOLATION', `${op.op} ${why} is outside the job scope (${scope.kind} on ${where}). Ask the user to widen the scope instead of editing it.`, { op: op.op, scope: { kind: scope.kind, slide_id: scope.slide_id, slide_ids: scope.slide_ids } });
  const slideOk = (sid) => (scope.kind === 'slides' ? scope.slide_ids.includes(sid) : sid === scope.slide_id) || (scope.created_slides || []).includes(sid);
  switch (op.op) {
    case 'add_element': if (!slideOk(op.slide_id)) violate(`on slide ${op.slide_id}`); return;
    case 'update_element': case 'delete_element':
      if (!slideOk(target.slide.id)) violate(`on ${op.element_id}`);
      if (scope.kind === 'selection' && !scope.element_ids.includes(op.element_id) && !(scope.created || []).includes(op.element_id)) violate(`on unselected element ${op.element_id}`);
      return;
    case 'set_slide': if (!slideOk(op.slide_id)) violate(`on slide ${op.slide_id}`); if (scope.kind === 'selection') violate('(slide-level change)'); return;
    case 'add_slide': if (scope.kind !== 'slides') violate('(new slide)'); return;
    case 'delete_slide': case 'move_slide': if (scope.kind !== 'slides' || !slideOk(op.slide_id)) violate(`on slide ${op.slide_id}`); return;
    default: violate('(structural deck change)');
  }
}

/** Normalise a requested scope against the deck; throws on anything unknown or missing. */
export function makeScope(deck, { kind, slide_id, slide_ids, element_ids } = {}) {
  if (!SCOPE_KINDS.includes(kind)) fail('INVALID', `scope kind must be one of ${SCOPE_KINDS.join(', ')}`);
  if (kind === 'deck') return { kind: 'deck' };
  if (kind === 'slides') {
    const ids = [...new Set(Array.isArray(slide_ids) ? slide_ids : [])];
    if (!ids.length) fail('INVALID', 'scope slides needs at least one slide id');
    for (const id of ids) if (!findSlide(deck, id)) fail('NOT_FOUND', `slide ${id} not found`);
    // keep document order so the scope reads naturally
    return { kind: 'slides', slide_ids: deck.slides.map((s) => s.id).filter((id) => ids.includes(id)) };
  }
  if (!findSlide(deck, slide_id)) fail('NOT_FOUND', `slide ${slide_id} not found`);
  if (kind === 'slide') return { kind: 'slide', slide_id };
  const ids = [...new Set(Array.isArray(element_ids) ? element_ids : [])];
  if (!ids.length) fail('INVALID', 'scope selection needs at least one element id');
  for (const id of ids) {
    const hit = findElement(deck, id);
    if (!hit || hit.slide.id !== slide_id) fail('INVALID', `element ${id} is not on slide ${slide_id}`);
  }
  return { kind: 'selection', slide_id, element_ids: ids };
}

// ---------------------------------------------------------------- apply
/**
 * Apply a batch of ops atomically.
 * @param {object} deck   current deck (not mutated on failure)
 * @param {object} batch  { actor:{kind:'human'|'agent', id}, ops:[], base_revision?, scope?, job_id?, summary? }
 * @returns {{deck, events, inverse, revision}}
 */
export function applyBatch(deck, batch, { maxOps = 500 } = {}) { // maxOps: server-internal (history rollback), never from a request
  const { ops, actor } = batch;
  if (!Array.isArray(ops) || ops.length === 0) fail('INVALID_BATCH', 'ops must be a non-empty array');
  if (ops.length > maxOps) fail('INVALID_BATCH', `too many ops in one batch (max ${maxOps})`);
  if (!actor || !['human', 'agent'].includes(actor.kind)) fail('INVALID_BATCH', 'actor.kind must be human|agent');
  const base = batch.base_revision;
  if (base !== undefined && base !== null && (!Number.isInteger(base) || base < 0 || base > deck.revision)) {
    fail('INVALID_BATCH', `base_revision ${base} is invalid (deck is at ${deck.revision})`);
  }
  // Retain untouched slide references; mutations below only change a slide
  // or an element after copying it. Rejected batches leave the base intact.
  const next={...deck,slides:deck.slides.slice()};
  const copied=new Set();
  const ownSlide=slide=>{
    if(!slide||copied.has(slide))return slide;
    const at=next.slides.indexOf(slide);
    const writable={...slide,elements:slide.elements.slice()};
    copied.add(writable);next.slides[at]=writable;
    return writable;
  };
  const rev = deck.revision + 1;
  const scope = batch.scope ? clone(batch.scope) : null;
  if (scope) { scope.created = [...(scope.created || [])]; scope.created_slides = [...(scope.created_slides || [])]; }
  const changes = []; // {op, kind, ids, after, before}
  const inverse = [];

  // A job's own earlier batches are not conflicts: the agent wrote them. Anything else
  // newer than its base revision (a human edit in between) still is.
  const own = new Set(Array.isArray(batch.own_revisions) ? batch.own_revisions : []);
  // Later ops can refine a shape already changed in this atomic batch.
  own.add(rev);
  const stale = (rev0, what) => {
    if (base !== undefined && base !== null && rev0 > base && !own.has(rev0)) {
      fail('STALE_REVISION', `${what} changed at revision ${rev0}, after your base_revision ${base}. Re-read it and re-plan.`, { target: what, target_revision: rev0, base_revision: base, deck_revision: deck.revision });
    }
  };

  // Id set built once per batch and kept current by the add ops; any other op may remove
  // or restore ids, so it drops the cache (rebuilt on next use). Keeps big batches linear.
  let idCache = null, seqs = new Map();
  const ids = () => (idCache ||= allIds(next));
  const newId = (prefix) => { // smallest free id at or after this prefix's last one in the batch
    let n = seqs.get(prefix) || 1;
    while (ids().has(`${prefix}${n}`)) n++;
    seqs.set(prefix, n + 1);
    return `${prefix}${n}`;
  };
  ops.forEach((op, i) => {
    try {
      if (!op || typeof op.op !== 'string') fail('INVALID_OP', 'op.op is required');
      if (op.op !== 'add_element' && op.op !== 'add_slide') { idCache = null; seqs = new Map(); }
      switch (op.op) {
        case 'add_slide': {
          checkScope(next, scope, op);
          const id = op.slide_id ?? newId('s');
          if (!ID_RE.test(id)) fail('INVALID_OP', `bad slide id ${id}`);
          if (ids().has(id)) fail('DUPLICATE_ID', `id ${id} already exists`);
          ids().add(id);
          const index = Number.isInteger(op.index) ? Math.max(0, Math.min(op.index, next.slides.length)) : next.slides.length;
          const slide = { id, rev, background: op.background ? sanitizeBackground(op.background) : undefined, transition: op.transition ? sanitizeTransition(op.transition) : undefined, notes: typeof op.notes === 'string' ? op.notes : '', title: typeof op.title === 'string' ? op.title : '', elements: [] };
          if (slide.background === undefined) delete slide.background;
          if (slide.transition === undefined) delete slide.transition;
          next.slides.splice(index, 0, slide);
          if (scope) scope.created_slides.push(id);
          inverse.unshift({ op: 'delete_slide', slide_id: id });
          changes.push({ op: 'add_slide', slide_id: id, index, after: clone(slide) });
          break;
        }
        case 'delete_slide': {
          checkScope(next, scope, op);
          const idx = next.slides.findIndex((s) => s.id === op.slide_id);
          if (idx < 0) fail('NOT_FOUND', `slide ${op.slide_id} not found`);
          const slide = next.slides[idx];
          stale(Math.max(slide.rev, ...slide.elements.map((e) => e.rev)), `slide ${slide.id}`);
          next.slides.splice(idx, 1);
          inverse.unshift({ op: '_restore_slide', index: idx, slide: clone(slide) });
          changes.push({ op: 'delete_slide', slide_id: slide.id });
          break;
        }
        case '_restore_slide': {
          if (allIds(next).has(op.slide.id)) fail('DUPLICATE_ID', `slide ${op.slide.id} already exists`);
          const slide = clone(op.slide); slide.rev = rev;
          next.slides.splice(Math.min(op.index, next.slides.length), 0, slide);
          inverse.unshift({ op: 'delete_slide', slide_id: slide.id });
          changes.push({ op: 'add_slide', slide_id: slide.id, index: op.index, after: clone(slide) });
          break;
        }
        case 'move_slide': {
          checkScope(next, scope, op);
          const idx = next.slides.findIndex((s) => s.id === op.slide_id);
          if (idx < 0) fail('NOT_FOUND', `slide ${op.slide_id} not found`);
          if (!Number.isInteger(op.index)) fail('INVALID_OP', 'move_slide.index must be an integer');
          const [s] = next.slides.splice(idx, 1);
          const to = Math.max(0, Math.min(op.index, next.slides.length));
          next.slides.splice(to, 0, s);
          inverse.unshift({ op: 'move_slide', slide_id: s.id, index: idx });
          changes.push({ op: 'move_slide', slide_id: s.id, index: to });
          break;
        }
        case 'set_slide': {
          const slide = ownSlide(findSlide(next, op.slide_id));
          if (!slide) fail('NOT_FOUND', `slide ${op.slide_id} not found`);
          checkScope(next, scope, op);
          stale(slide.rev, `slide ${slide.id}`);
          const before = {};
          for (const k of Object.keys(op.props || {})) if (!['background', 'notes', 'title', 'transition'].includes(k)) fail('INVALID_OP', `set_slide.props.${k} is not allowed (background, notes, title, transition)`);
          for (const k of ['background', 'notes', 'title', 'transition']) {
            if (!(k in (op.props || {}))) continue;
            before[k] = slide[k] ?? null;
            const v = op.props[k];
            if (v === null) delete slide[k];
            else if (k === 'background') slide[k] = sanitizeBackground(v);
            else if (k === 'transition') slide[k] = sanitizeTransition(v);
            else if (typeof v === 'string') slide[k] = v;
            else fail('INVALID_OP', `${k} must be a string`);
          }
          slide.rev = rev;
          inverse.unshift({ op: 'set_slide', slide_id: slide.id, props: before });
          changes.push({ op: 'set_slide', slide_id: slide.id, after: { background: slide.background, transition: slide.transition, notes: slide.notes, title: slide.title, rev } });
          break;
        }
        case 'add_element': {
          const slide = ownSlide(findSlide(next, op.slide_id));
          if (!slide) fail('NOT_FOUND', `slide ${op.slide_id} not found`);
          checkScope(next, scope, op);
          const el = op.element || {};
          if (!ELEMENT_TYPES.has(el.type)) fail('INVALID_OP', `element.type must be one of ${[...ELEMENT_TYPES].join(',')}`);
          const id = el.id ?? newId(el.type.slice(0, 3));
          if (!ID_RE.test(id)) fail('INVALID_OP', `bad element id ${id}`);
          if (ids().has(id)) fail('DUPLICATE_ID', `id ${id} already exists`);
          const props = sanitizeProps(el.type, el, { partial: false });
          ids().add(id);
          if(el.type==='chart'&&actor.kind==='agent'&&props.chartTheme==null)props.chartTheme='consulting';
          const element = { id, type: el.type, ...props, rev };
          for (const k of Object.keys(element)) if (element[k] === null) delete element[k];
          const index = Number.isInteger(op.index) ? Math.max(0, Math.min(op.index, slide.elements.length)) : slide.elements.length;
          slide.elements.splice(index, 0, element);
          if (scope) scope.created.push(id);
          inverse.unshift({ op: 'delete_element', element_id: id });
          changes.push({ op: 'add_element', slide_id: slide.id, element_id: id, index, after: clone(element) });
          break;
        }
        case '_restore_element': {
          const slide = ownSlide(findSlide(next, op.slide_id));
          if (!slide) fail('NOT_FOUND', `slide ${op.slide_id} not found`);
          const element = clone(op.element); element.rev = rev;
          slide.elements.splice(Math.min(op.index, slide.elements.length), 0, element);
          inverse.unshift({ op: 'delete_element', element_id: element.id });
          changes.push({ op: 'add_element', slide_id: slide.id, element_id: element.id, index: op.index, after: clone(element) });
          break;
        }
        case 'update_element': {
          const hit = findElement(next, op.element_id);
          if (!hit) fail('NOT_FOUND', `element ${op.element_id} not found`);
          checkScope(next, scope, op, hit);
          stale(hit.element.rev, `element ${op.element_id}`);
          if (hit.element.locked && actor.kind === 'agent' && !('locked' in (op.props || {}))) fail('LOCKED', `element ${op.element_id} is locked by the user`);
          const props = sanitizeProps(hit.element.type, op.props, { partial: true });
          const before = {};
          for (const k of Object.keys(props)) before[k] = k in hit.element ? clone(hit.element[k]) : null;
          hit.slide=ownSlide(hit.slide);
          hit.element=hit.slide.elements[hit.index]={...hit.element};
          mergeProps(hit.element, props);
          if (!hit.element.model3d && [hit.element.motion].flat().some(m=>officeByKey.get(m?.effect)?.model)) fail('INVALID_OP','3D 动画需要模型对象');
          hit.element.rev = rev;
          let index = hit.index;
          if (Number.isInteger(op.z)) { // reorder within slide
            hit.slide.elements.splice(hit.index, 1);
            index = Math.max(0, Math.min(op.z, hit.slide.elements.length));
            hit.slide.elements.splice(index, 0, hit.element);
          }
          inverse.unshift({ op: 'update_element', element_id: op.element_id, props: before, ...(Number.isInteger(op.z) ? { z: hit.index } : {}) });
          changes.push({ op: 'update_element', slide_id: hit.slide.id, element_id: op.element_id, index, after: clone(hit.element), changed: Object.keys(props) });
          break;
        }
        case 'delete_element': {
          const hit = findElement(next, op.element_id);
          if (!hit) fail('NOT_FOUND', `element ${op.element_id} not found`);
          checkScope(next, scope, op, hit);
          stale(hit.element.rev, `element ${op.element_id}`);
          if (hit.element.locked && actor.kind === 'agent') fail('LOCKED', `element ${op.element_id} is locked by the user`);
          hit.slide=ownSlide(hit.slide);
          hit.slide.elements.splice(hit.index, 1);
          inverse.unshift({ op: '_restore_element', slide_id: hit.slide.id, index: hit.index, element: clone(hit.element) });
          changes.push({ op: 'delete_element', slide_id: hit.slide.id, element_id: op.element_id });
          break;
        }
        case 'set_deck': {
          checkScope(next, scope, op);
          const before = {};
          if ('title' in (op.props || {})) { before.title = next.title; if (typeof op.props.title !== 'string') fail('INVALID_OP', 'title must be a string'); next.title = op.props.title; }
          if ('theme' in (op.props || {})) {
            before.theme = clone(next.theme);
            for (const k of ['type', 'motion_recipe', 'direction', 'competition']) if (k in (op.props.theme || {}) && !(k in before.theme)) before.theme[k] = null; // undo clears it again
            const t = { ...op.props.theme };
            if ('colors' in t) t.colors = patchColors(next.theme.colors, t.colors, before.theme.colors);
            if ('type' in t) t.type = sanitizeType(t.type);
            if ('competition' in t && t.competition !== true && t.competition !== null)
              fail('INVALID_OP', 'theme.competition must be true or null');
            // the deck's default animation, chosen in 设计库 → 动画 (or by the agent for a new deck)
            if ('motion_recipe' in t && t.motion_recipe !== null && (typeof t.motion_recipe !== 'string' || !/^(motion|transition|effect|layout|interaction)\.[a-z0-9-]{2,80}$/.test(t.motion_recipe))) fail('INVALID_OP', 'theme.motion_recipe must be a tutorial recipe id such as motion.mask-hole-zoom-reveal, or null');
            next.theme = { ...next.theme, ...t };
            if (next.theme.competition === null) delete next.theme.competition;
            if (next.theme.direction === null) delete next.theme.direction;
            if (next.theme.type === null) delete next.theme.type;
            if (next.theme.motion_recipe === null) delete next.theme.motion_recipe;
          }
          inverse.unshift({ op: 'set_deck', props: before });
          changes.push({ op: 'set_deck', after: { title: next.title, theme: next.theme } });
          break;
        }
        default:
          fail('INVALID_OP', `unknown op "${op.op}"`, { known: ['add_slide', 'delete_slide', 'move_slide', 'set_slide', 'add_element', 'update_element', 'delete_element', 'set_deck'] });
      }
    } catch (err) {
      if (err instanceof RuntimeError) { err.details.op_index = i; err.message = `ops[${i}]: ${err.message}`; }
      throw err;
    }
  });

  // Validate the final state, not a transient state between two related edits.
  for (const id of new Set(changes.filter(x=>x.after?.type==='chart').map(x=>x.element_id))) {
    const el=findElement(next,id)?.element;
    if(el && (el.chartTheme!=null || !['bar','column','line','pie','doughnut'].includes(el.chartType))) {
      const issue=chartProblem(el);
      if(issue)fail('INVALID_OP',issue,{element_id:id});
    }
  }
  for (const slide of next.slides) for (const e of slide.elements) {
    if (!e.scenario) continue;
    if (e.link || e.text || e.runs || e.rot || e.rot3d || e.motion || e.shape && e.shape!=='rect')
      fail('INVALID_OP','试算组件需保持水平，文字、跳转和入场动画请放在其他对象上。');
    if(e.w<420 || e.h<300 || e.x<0 || e.y<0 || e.x+e.w>1280.01 || e.y+e.h>720.01)
      fail('INVALID_OP','请将试算组件放在画布内，至少保留 420 × 300 像素。');
  }
  next.revision = rev;
  const events = changes.map((c) => {
    next.seq += 1;
    return {
      seq: next.seq,
      revision: rev,
      ts: new Date().toISOString(),
      actor,
      job_id: batch.job_id || null,
      summary: batch.summary || null,
      ...c,
    };
  });
  return { deck: next, events, inverse, revision: rev, ...(scope ? { created: { elements: scope.created, slides: scope.created_slides } } : {}) };
}

// ---------------------------------------------------------------- quality checks
// Cheap, deterministic checks an agent (and the export gate) can act on.
export function estimateTextLines(text, fontSize, widthPx) {
  // CJK glyphs ~1em, latin ~0.55em. Good enough to catch obvious overflow.
  const lines = String(text).split('\n');
  let n = 0;
  for (const line of lines) {
    let w = 0;
    for (const ch of line) w += /[⺀-￿]/.test(ch) ? fontSize : fontSize * 0.55;
    n += Math.max(1, Math.ceil(w / Math.max(1, widthPx)));
  }
  return n;
}

// First draft checks only. Ordinary edits and imported documents retain their own styling.
export function typographyIssues(deck) {
  const issues = [];
  const add = (code, message, slide = null, el = null) => issues.push({
    level: 'quality', code, slide_id: slide?.id ?? null, element_id: el?.id ?? null, message,
  });
  const type = deck.theme.type;
  if (!TEXT_ROLES.every(role => type?.[role]?.face && type[role].weight)) {
    add('TYPE_SYSTEM', '为 heading / body / numeral / caption 指定字体和字重');
  }
  const normalized = v => String(v).replace(/^#/, '').toUpperCase();
  const colors = new Set(Object.values(deck.theme.colors || {}).map(normalized));
  const faces = new Set();
  for (const slide of deck.slides) {
    const text = slide.elements.filter(el => el.text?.trim() && !el.locked);
    const inherited = text.filter(el => el.textRole && !el.fontFace);
    if (text.length >= 2 && inherited.length < text.length / 2) add('TYPE_ROLES', '主要文字应继承主题角色，移除不必要的字体覆盖', slide);
    const body = text.filter(el => el.textRole === 'body');
    const headings = text.filter(el => el.textRole === 'heading');
    if (text.length >= 2 && body.length && (!headings.length || Math.max(...headings.map(e => e.fontSize || 18)) < 1.25 * Math.min(...body.map(e => e.fontSize || 18)))) {
      add('TYPE_HIERARCHY', '请突出标题层级，标题建议至少为正文字号的 1.25 倍', slide);
    }
    for (const el of text) {
      const runs = el.runs?.length ? el.runs.filter(r => r.text?.trim()) : [el];
      const inks = new Set();
      for (const run of runs) {
        const face = run.fontFace || el.fontFace || type?.[el.textRole]?.face || deck.theme.fontFace;
        if (face) faces.add(face.toLowerCase());
        const color = run.color || el.color;
        if (!el.textFill && color && !colors.has(normalized(color))) inks.add(normalized(color));
      }
      if (inks.size) add('TYPE_COLOR', '文字颜色未列入主题色板（#' + [...inks].join('、#') + '）', slide, el);
    }
  }
  if (faces.size > 3) add('TYPE_FAMILIES', '请将字体组合控制在三个家族以内');
  return issues;
}

// ---- contrast helpers (WCAG 2.x relative luminance)
function luminance(hex) {
  const n = parseInt(hex, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrastRatio(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
// Only discard a temporary mask if its exit has finished by the end of the
// text's automatic entrance. Never presume a click or a later reveal occurred.
function exitedBeforeReading(slide,mask,text){
  if(!mask.motion||!text.motion||!motionList(mask).some(m=>motionClass(m.effect)==='exit'))return false;
  const first=schedule(slide)[0];
  if(!first||first.click)return false;
  const appears=first.items.find(it=>it.id===text.id&&motionClass(it.effect)==='entr');
  if(!appears)return false;
  const done=appears.start+(appears.span??appears.duration);
  const relevant=first.items.filter(it=>it.id===mask.id&&['entr','exit'].includes(motionClass(it.effect))&&it.start<=done);
  const last=relevant.sort((a,b)=>b.start-a.start)[0];
  return last&&motionClass(last.effect)==='exit'&&last.start+(last.span??last.duration)<=done;
}
// The colour behind an element's text: its own fill, then the filled shapes
// under its centre, blended by their opacity, down to the slide background.
export function backdropOf(deck, slide, i) {
  const el = slide.elements[i];
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
  const layers = [];
  const filled = (u) => (u.type === 'shape' || u.type === 'text') && u.fill && u.fill !== 'none';
  const bgOf = () => { const b = slide.background || deck.theme.colors.background || 'FFFFFF'; return typeof b === 'string' ? b : b.color || null; };
  // A gradient is judged where the text sits: its colour and opacity at the text centre
  // (linear: along the angle across the shape's box; radial: from the box centre outwards).
  const gradAt = (u) => {
    const f = u.fill, st = [...f.stops].sort((p, q) => p.pos - q.pos);
    let t;
    if (f.type === 'radial') t = Math.hypot(cx - (u.x + u.w / 2), cy - (u.y + u.h / 2)) / (Math.hypot(u.w, u.h) / 2 || 1);
    else {
      const r = ((f.angle || 0) * Math.PI) / 180, proj = (x, y) => x * Math.cos(r) + y * Math.sin(r);
      const ps = [[u.x, u.y], [u.x + u.w, u.y], [u.x, u.y + u.h], [u.x + u.w, u.y + u.h]].map(([x, y]) => proj(x, y));
      const lo = Math.min(...ps), hi = Math.max(...ps);
      t = hi > lo ? (proj(cx, cy) - lo) / (hi - lo) : 0;
    }
    t = Math.min(1, Math.max(0, t));
    let k = st.findIndex((x) => x.pos >= t);
    if (k < 0) k = st.length - 1;
    const b = st[k], a0 = st[Math.max(0, k - 1)], w = b.pos > a0.pos ? (t - a0.pos) / (b.pos - a0.pos) : 1;
    const ca = hexRgb(a0.color), cb = hexRgb(b.color);
    return { rgb: ca.map((v, i) => v + (cb[i] - v) * w), alpha: (a0.opacity ?? 1) + ((b.opacity ?? 1) - (a0.opacity ?? 1)) * w };
  };
  const toneOf = (u) => {
    const f = u.fill;
    if (typeof f === 'string') return f === 'slide-bg' ? bgOf() : f;
    return gradAt(u).rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  const alphaOf = (u) => (u.opacity ?? 1) * (typeof u.fill === 'object' ? gradAt(u).alpha : 1);
  if (filled(el)) layers.push(el);
  for (let j = i - 1; j >= 0 && !(layers.length && alphaOf(layers[layers.length - 1]) >= 1 && toneOf(layers[layers.length - 1])); j--) {
    const u = slide.elements[j];
    if(!filled(u)&&u.type!=='image'&&u.type!=='video')continue;
    if(!paintAt(u,cx,cy)||exitedBeforeReading(slide,u,el))continue;
    // The fallback slide colour is not the pixel underneath text on a photo.
    // A solid shape above it still gives a known backdrop and stops the loop.
    if((u.type==='image'||u.type==='video') && (u.opacity??1)>=.95 && u.fit!=='contain')return null;
    if (filled(u)) layers.push(u);
  }
  const base = bgOf();
  let rgb = base ? hexRgb(base) : null;
  for (const u of layers.reverse()) {
    const tone = toneOf(u);
    if (!tone) { rgb = null; continue; } // slide-bg over a picture: unknown
    const a = Math.min(1, Math.max(0, alphaOf(u))), f = hexRgb(tone);
    rgb = a >= 1 || !rgb ? (a >= 1 ? f : null) : rgb.map((c, k) => Math.round(f[k] * a + c * (1 - a)));
  }
  if (!rgb) return null;
  return rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
}
const hexRgb = (h) => [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));

// ---------------------------------------------------------------- presentation layer (APP-017)
// What an audience sees must not carry research-layer text: source credits, internal
// calculation notes or defensive disclaimers. Evidence belongs in `provenance` on the
// element / asset, or on a reference slide the user asked for (role 'reference').
const NOISE = [
  { why: 'a source / credit label', re: /(^|\s|·)(资料来源|数据来源|图片来源|来源|出处|图源|资料|摄影|素材)\s*[:：·]|(^|\s)(source|sources|credit|credits|photo|image|courtesy( of)?)\s*[:：]|©|\bvia (unsplash|pexels|pixabay|wikimedia)\b|(NOAA|NASA|Wikimedia|Unsplash|Pexels|Pixabay|Getty)[^。！？\n]{0,24}$/i },
  { why: 'an internal calculation note', re: /(取整|四舍五入|按[^，。]{0,8}换算|估算方法|计算口径|示意值|约略换算)/ },
  { why: 'a defensive disclaimer', re: /(未核实|待核实|待确认|待确定|待验证|仅供参考|以实际为准|数据可能(有误|不准)|不构成.{0,6}建议|免责声明|由\s*AI\s*生成|AI\s*生成内容|\bunverified\b|\bto be (confirmed|verified)\b|\bfor reference only\b|\bTBD\b)/i },
];
const EXEMPT_ROLE = /reference|citation|attribution|bibliograph/i;
export function presentationNoise(el) {
  if (EXEMPT_ROLE.test(el.role || '')) return null;
  const text = el.runs ? el.runs.map((r) => r.text).join('') : el.text;
  if (!text || !text.trim()) return null;
  for (const n of NOISE) if (n.re.test(text)) return n.why;
  return null;
}
const motionList = (el) => (!el.motion ? [] : Array.isArray(el.motion) ? el.motion : [el.motion]);
const quiet = (m) => ['fade', 'appear'].includes(m.effect) && !m.repeat;
// Is anything on this slide moving: an element animation, a transition other than a plain
// fade, or a morph key carried over from the previous slide (continuity counts).
export function slideHasMotion(deck, slide) {
  if (slide.elements.some((e) => motionList(e).length)) return true;
  const t = slide.transition?.kind;
  if (t && !['fade', 'none'].includes(t)) return true;
  const i = deck.slides.indexOf(slide);
  const prev = i > 0 ? new Set(deck.slides[i - 1].elements.map((e) => e.morph).filter(Boolean)) : null;
  return !!prev && slide.elements.some((e) => e.morph && prev.has(e.morph));
}
function coversSlide(e, frac) { return (Math.max(0, Math.min(e.x + e.w, SLIDE_W) - Math.max(e.x, 0)) * Math.max(0, Math.min(e.y + e.h, SLIDE_H) - Math.max(e.y, 0))) >= SLIDE_W * SLIDE_H * frac; }
/** First-draft quality: issues an agent must fix before it reports a design job done. */
export function qualityIssues(deck, { slideIds = null } = {}) {
  const issues = [];
  const push = (level, code, slide, element, message) => issues.push({ level, code, slide_id: slide?.id || null, element_id: element?.id || null, message });
  const slides = slideIds ? deck.slides.filter((s) => slideIds.includes(s.id)) : deck.slides;
  for (const slide of slides) {
    for (const el of slide.elements) {
      const why = presentationNoise(el);
      if (why) push('warning', 'PRESENTATION_NOISE', slide, el, `${el.id} shows ${why} on the slide. Keep sources in the element's provenance (or a reference slide the user asked for), cut internal notes, and replace unverifiable claims instead of disclaiming them.`);
    }
    if (!slide.elements.length) continue;
    if (!slideHasMotion(deck, slide)) push('quality', 'NO_MOTION', slide, null, 'nothing on this slide moves: give it element animation that follows the content (staged reveal, mask, path, parallax), a transition other than a plain fade, or a morph carry from the previous slide');
    const bg = slide.background;
    const flatBg = !bg || typeof bg === 'string' || !bg.image;
    const visual = slide.elements.some((e) => (e.type==='chart'&&e.chartTheme&&coversSlide(e,.18)) || (e.type === 'image' || e.type === 'video') || (e.type === 'shape' && (typeof e.fill === 'object' || e.softEdge) && coversSlide(e, 0.35)));
    if (flatBg && !visual && !pitchTable(slide,deck.theme)) push('quality', 'FLAT_SLIDE', slide, null, 'one flat background colour with no image, texture or large layered shape: add a background layer (photo, generated texture, gradient field, pattern) that fits the subject');
  }
  const all = deck.slides.flatMap((s) => s.elements.flatMap(motionList));
  if (deck.slides.length >= 3 && all.length >= 3 && all.every(quiet)) push('quality', 'FADE_ONLY', null, null, `every one of the ${all.length} animations is a plain fade/appear: vary the motion by layer and role (move/scale/mask for the subject, slower drift for the background)`);
  for (const slide of slides) {
    const t = slideTimeline(slide);
    if (t.auto > MOTION_AUTO_MAX) push('quality', 'MOTION_TOO_LONG', slide, null, `the automatic part of this slide's animation runs ${(t.auto / 1000).toFixed(1)} s before anyone clicks (over ${MOTION_AUTO_MAX / 1000} s): tighten durations and delays, run layers "with" each other, or split the reveal into click steps`);
    if (t.longest > MOTION_ONE_MAX) push('quality', 'MOTION_TOO_LONG', slide, t.longestEl, `${t.longestEl.id} animates for ${(t.longest / 1000).toFixed(1)} s in one go (over ${MOTION_ONE_MAX / 1000} s): long single moves feel stuck; loop ambient motion instead ("repeat": "loop") or shorten it`);
  }
  if (deck.slides.length >= 3) {
    const moving = new Set(deck.slides.flatMap((s) => s.elements.filter((e) => motionList(e).length).map((e) => layerOf(e, s))));
    if (all.length >= 4 && moving.size === 1) push('quality', 'MOTION_ONE_LAYER', null, null, `all animation sits on one layer (${[...moving][0]}): move at least two depths at different speeds, e.g. a slow background drift plus the subject's reveal, or foreground detail over a still subject`);
    const sigs = deck.slides.filter((s) => s.elements.some((e) => motionList(e).length)).map((s) => s.elements.flatMap((e) => motionList(e).map((m) => m.effect)).sort().join('+'));
    if (sigs.length >= 4 && new Set(sigs).size === 1) push('quality', 'MOTION_SAME_EVERYWHERE', null, null, `every animated slide uses the same motion (${sigs[0]}): let each slide's motion follow its content (sequence, comparison, zoom-in on a detail, path along a process)`);
  }
  if (deck.slides.length >= 4) {
    const carried = deck.slides.some((s, i) => i > 0 && s.elements.some((e) => e.morph && deck.slides[i - 1].elements.some((p) => p.morph === e.morph)));
    const turned = deck.slides.some((s) => s.transition?.kind && !['fade', 'none'].includes(s.transition.kind));
    if (!carried && !turned) push('quality', 'NO_CONTINUITY', null, null, 'no slide hands over to the next: add a morph carry for a shared object (title, hero image, number) or a transition that fits the move between sections');
  }
  return issues;
}

// Automatic (pre-click) running time of a slide and its single longest motion. Same
// grouping rules as the presenter and the PowerPoint timing: "after" waits for the previous
// item, "with" starts alongside it, "click" ends the automatic part. Loops are ambient and
// do not count.
const MOTION_AUTO_MAX = 15000, MOTION_ONE_MAX = 10000;
export function slideTimeline(slide) {
  let t = 0, groupEnd = 0, start = 0, auto = 0, clicked = false, longest = 0, longestEl = null;
  for (const { el, motion: m } of motionSequence(slide)) {
    const trig = m.trigger ?? 'after';
    if (trig === 'click') { if (!clicked) auto = groupEnd; clicked = true; }
    const dur = m.repeat === 'loop' ? 0 : (m.duration ?? 500) * (Number.isInteger(m.repeat) ? m.repeat : 1) * (m.autoReverse ? 2 : 1);
    if (m.repeat !== 'loop' && dur > longest) { longest = dur; longestEl = el; }
    start = (trig === 'click' || m.fromStart ? 0 : trig === 'with' ? start : groupEnd) + (m.delay ?? 0);
    if (trig === 'click') groupEnd = 0;
    t = start + dur;
    groupEnd = Math.max(groupEnd, t);
  }
  if (!clicked) auto = groupEnd;
  return { auto, longest, longestEl };
}

/** Depth layer of an element: its own `layer`, else inferred from what it is and how big. */
export function layerOf(e, slide) {
  if (e.layer) return e.layer;
  const area = (Math.max(0, e.w) * Math.max(0, e.h)) / (SLIDE_W * SLIDE_H);
  if ((e.type === 'image' || e.type === 'video' || e.type === 'shape') && area >= 0.6) return 'background';
  if (e.type === 'line' || (e.type === 'shape' && !e.text && area < 0.02)) return 'foreground';
  if (e.type === 'text' && (e.fontSize ?? 24) >= 44) return 'emphasis';
  if (e.type === 'image' || e.type === 'video' || e.type === 'chart' || e.type === 'table') return 'subject';
  if (e.type === 'shape' && !e.text) return 'structure';
  return 'subject';
}

export function validateDeck(deck, { assetExists, workspaceFonts } = {}) {
  const issues = [];
  const push = (level, code, slide, element, message) => issues.push({ level, code, slide_id: slide?.id, element_id: element?.id, message });
  const seen = new Set();
  deck.slides.forEach((slide) => {
    if (seen.has(slide.id)) push('error', 'DUPLICATE_ID', slide, null, `duplicate id ${slide.id}`);
    seen.add(slide.id);
    if (!slide.elements.length) push('warning', 'EMPTY_SLIDE', slide, null, 'slide has no elements');
    const keys = new Map();
    const inkBounds=new Map();
    for (const el of slide.elements) if (el.morph) { if (keys.has(el.morph)) push('error', 'DUPLICATE_MORPH', slide, el, `morph key "${el.morph}" is used by ${keys.get(el.morph)} and ${el.id} on one slide`); else keys.set(el.morph, el.id); }
    if (slide.background?.image?.startsWith('assets/') && assetExists && !assetExists(slide.background.image)) push('error', 'MISSING_ASSET', slide, null, `background ${slide.background.image} not found`);
    // 重复直到幻灯片末尾 never ends in PowerPoint: an 'after' effect behind it in the same click group never starts
    let looping = null;
    for (const { el, motion: m } of motionSequence(slide)) {
      if ((m.trigger ?? 'after') === 'click') looping = null;
      else if (m.trigger !== 'with' && looping) push('warning', 'AFTER_LOOP', slide, el, `${el.id}: an "after" effect follows the endless loop on ${looping}; PowerPoint never starts it (use trigger "with" + delay)`);
      if (m.repeat === 'loop') looping = el.id;
    }
    if (slide.elements.some((e) => e.fill === 'slide-bg') && !slide.background) push('warning', 'SLIDE_BG_FILL_PLAIN', slide, null, 'shapes use fill "slide-bg" but the slide has no background set: they show the theme background colour');
    for (const el of slide.elements) {
      for (const motion of motionList(el)) {
        if (motion.clickTarget && !slide.elements.some(e=>e.id===motion.clickTarget))
          push('error','MISSING_TRIGGER',slide,el,`${el.id} 的单击触发对象不存在，请重新选择。`);
        if (motion.paragraph!==undefined && (!el.text || motion.paragraph>=el.text.split('\n').length))
          push('error','MISSING_PARAGRAPH',slide,el,`${el.id} 的动画段落已删除，请重新指定。`);
      }
      if (seen.has(el.id)) push('error', 'DUPLICATE_ID', slide, el, `duplicate id ${el.id}`);
      seen.add(el.id);
      const tol = 2;
      if (el.x < -tol || el.y < -tol || el.x + el.w > SLIDE_W + tol || el.y + el.h > SLIDE_H + tol) {
        const covers=(dx,dy)=>el.x+dx<=tol && el.y+dy<=tol && el.x+el.w+dx>=SLIDE_W-tol && el.y+el.h+dy>=SLIDE_H-tol;
        const pan=el.type==='image' && el.fit==='cover' && covers(0,0) && motionList(el).some(m=>{
          if(m.effect!=='move'||m.path)return false;
          const {dx,dy}=moveOffset(m);
          return covers(dx,dy);
        });
        const bleed=el.type==='image'&&!el.clip&&!el.rot&&!el.rot3d&&
          (el.fit==='cover'||el.fit==='stretch')&&covers(0,0)&&
          el.w<=SLIDE_W*1.25&&el.h<=SLIDE_H*1.25&&!motionList(el).some(m=>m.effect==='move');
        if(!pan&&!bleed)push('warning', 'OUT_OF_BOUNDS', slide, el, `${el.id} extends beyond the slide (${el.x},${el.y},${el.w}x${el.h})`);
      }
      if ((el.type === 'text' || el.type === 'shape') && el.text && el.opacity!==0) {
        const { need, minSize, longest, tooWide, ink } = textLayout(el, deck.theme, workspaceFonts);
        if(ink&&!titleLayout(el))inkBounds.set(el,ink);
        const room = el.vertical ? el.w : el.h;
        if (!titleLayout(el) && (tooWide || need > room * 1.08)) push('warning', 'TEXT_OVERFLOW', slide, el, tooWide ?
          `${el.id}: at least one glyph exceeds the available ${el.vertical ? 'height' : 'width'}` :
          `${el.id}: text needs ~${Math.round(need)}px ${el.vertical ? 'width' : 'height'}, box is ${room}px`);
        if (minSize < 12) push('warning', 'SMALL_FONT', slide, el, `${el.id}: font size ${minSize}px (${minSize * 0.75}pt) is hard to read`);
        if (el.type === 'text' && !el.vertical && longest > 5) push('warning', 'LONG_PARAGRAPH', slide, el,
          `${el.id}: a paragraph runs to about ${longest} lines; keep paragraphs to 5 lines or fewer (split it, or cut words)`);
      }
      if (el.link && !deck.slides.some((s) => s.id === el.link.slide)) push('error', 'BROKEN_LINK', slide, el, `${el.id}: link target slide ${el.link.slide} does not exist`);
      if (el.type === 'video' && assetExists) for (const f of [el.src, el.poster]) if (f?.startsWith('assets/') && !assetExists(f)) push('error', 'MISSING_ASSET', slide, el, `${el.id}: ${f} not found`);
      if (el.model3d && assetExists && !assetExists(el.model3d.src)) push('error','MISSING_ASSET',slide,el,'Missing GLB');
      if (el.textFill?.type==='picture' && assetExists && !assetExists(el.textFill.src))
        push('error','MISSING_ASSET',slide,el,el.id+' 缺少文字填充图片 '+el.textFill.src);
      if (el.type === 'image' && el.src?.startsWith('assets/') && assetExists && !assetExists(el.src)) {
        push('error', 'MISSING_ASSET', slide, el, `${el.id}: ${el.src} not found`);
      }
      if(el.type==='chart' && el.chartTheme)for(const note of chartAdvice(el)) push('warning','CHART_DESIGN',slide,el,note);
      if (el.type === 'chart' && el.series?.some((s) => s.values.length !== el.categories.length)) {
        push('error', 'CHART_SHAPE', slide, el, `${el.id}: every series needs one value per category`);
      }
    }
    // A faint, spaced romanization behind the legible title is a print ornament.
    // Keep checking actual copy, including detached words and ungrouped text.
    const captions=new Set(slide.elements.filter(e=>e.group && e.text?.trim() && e.layer!=='background').map(e=>e.group));
    const backing=e=>e.layer==='background' && e.role==='backing' && captions.has(e.group) &&
      e.fontSize>=24 && e.letterSpacing>0 && /^[A-Z0-9 ]{1,24}$/.test(e.text);
    // H4: contrast of every text-bearing element against what is behind it.
    slide.elements.forEach((el, i) => {
      if (!(el.type === 'text' || el.type === 'shape') || !el.text?.trim()) return;
      const bg = backdropOf(deck, slide, i);
      if (!bg) return; // over a picture background with no stated tone: cannot judge
      const sizes = [el.fontSize || 18, ...(el.runs || []).map((r) => r.fontSize || el.fontSize || 18)];
      const visible = (el.runs?.length ? el.runs : [{ text: el.text }]).filter((r) => r.text.trim());
      const baseColor = el.color || deck.theme.colors.text;
      // The element's own color only matters if some visible run inherits it.
      if(backing(el)||el.textFill?.type==='picture')return; // contrast depends on the image under each glyph
      const paint = el.textFill?.type==='stripes' ? [el.textFill.color] : el.textFill === 'none' ? [el.textOutline?.color || bg]
        : el.textFill?.stops?.map(s => s.color) || visible.map(r => el.textFill || r.color || baseColor);
      const colors = [...new Set(paint)];
      for (const fg of colors) {
        const ratio = contrastRatio(fg, bg);
        const runSize = el.runs?.find((r) => (r.color || el.color || deck.theme.colors.text) === fg)?.fontSize || Math.min(...sizes);
        const bold = el.bold || el.runs?.some((r) => (r.color || el.color) === fg && r.bold);
        const large = runSize >= 24 || (bold && runSize >= 18.67);
        const need = large ? 3 : 4.5;
        if (ratio < need) push('warning', 'LOW_CONTRAST', slide, el, `${el.id}: text #${fg} on #${bg} has contrast ${ratio.toFixed(2)} (needs ${need})`);
      }
    });
    // H3: text boxes that overlap each other. Boxes parked wholly off the slide (平滑 staging: the next
    // item waits below the page, the last one leaves above it) cannot be seen, so they never collide.
    const onSlide = (e) => e.x < SLIDE_W && e.x + e.w > 0 && e.y < SLIDE_H && e.y + e.h > 0;
    const texts = slide.elements.filter((e) => (e.type === 'text' || e.type === 'shape') && e.text?.trim() &&
      e.opacity!==0 && (e.textFill!=='none'||e.textOutline) && onSlide(e));
    for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) {
      const A = texts[a], B = texts[b];
      if(A.group===B.group&&(backing(A)||backing(B)))continue;
      const u=inkBounds.get(A)||A,v=inkBounds.get(B)||B;
      if(u.x+u.w<=v.x||v.x+v.w<=u.x||u.y+u.h<=v.y||v.y+v.h<=u.y)continue;
      const ix = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const iy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (ix <= 0 || iy <= 0) continue;
      const frac = (ix * iy) / Math.min(A.w * A.h, B.w * B.h);
      if (frac > 0.08) push('warning', 'TEXT_OVERLAP', slide, A, `${A.id} and ${B.id} overlap (${Math.round(frac * 100)}% of the smaller box)`);
    }
  });
  // T031 字体原则: one deck, at most three typefaces (a title face + a body face is enough)
  const faces = new Set([deck.theme.fontFace].filter(Boolean));
  for (const sl of deck.slides) for (const el of sl.elements) {
    if (!el.text?.trim() && el.type !== 'table') continue;
    const role = el.textRole && deck.theme.type?.[el.textRole];
    faces.add(el.fontFace || role?.face || deck.theme.fontFace);
    for (const r of el.runs || []) if (r.fontFace) faces.add(r.fontFace);
  }
  faces.delete(undefined);
  if (faces.size > 3) issues.push({ level: 'warning', code: 'TOO_MANY_FONTS', slide_id: null, element_id: null, message: `the deck uses ${faces.size} typefaces (${[...faces].join(', ')}); keep it to 3 or fewer: one for titles, one for body text` });
  issues.push(...qualityIssues(deck),...pitchReview(deck));
  return { ok: !issues.some((i) => i.level === 'error'), issues };
}
