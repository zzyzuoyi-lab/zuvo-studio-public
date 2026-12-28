// Motion schedule shared by the HTML presenter and the PPTX exporter, so both
// play the same timeline. Pure (no DOM), except that a curved `move` path
// registers its own @keyframes when a document is present.
import { officePresets, officeByKey } from './office-presets.js';
import { officeStyle, officePath } from './office-preview.js';
import { motionPathSampler, motionPathEnd } from './path.js';
//
// Imported effects carry their timeline order. Other effects animate in slide order.
// `after` starts when the previous effect
// ends, `with` starts together with the previous effect, `click` opens a new
// group that waits for the presenter. Delays add on top. Times are ms
// relative to the start of their group.

export const MAX_MOTIONS=128;
export const MAX_DELAY=600000;
export const MOTION_EFFECTS = ['fade', 'rise', 'drift', 'fly-up', 'fly-left', 'fly-right', 'fly-down', 'settle', 'wipe-right', 'wipe-left', 'wipe-up', 'wipe-down', 'zoom', 'scale', 'spin', 'fade-out', 'split-out', 'drift-out', 'wipe-left-out', 'wipe-right-out', 'wipe-up-out', 'wipe-down-out', 'blink', 'move', ...officePresets.map(p=>p.effect)];

// Beyond entrances (APP-019, tutorial techniques T001/T006):
//   scale     emphasis: grow/shrink to `scale` x the size and hold it (PowerPoint
//             Grow/Shrink, 放大/缩小). 8 = 800 %.
//   spin      emphasis: rotate by `angle` degrees (陀螺旋, Spin).
//   fade-out  exit: fade away and stay hidden (淡化 exit).
//   move      motion path: travel `distance` px in `direction` and stay there
//             (动作路径 直线, Lines).
// An element may carry several motions (an array), e.g. scale + spin + fade-out
// all `with` each other, as in a mask that zooms, turns and vanishes.
export const ENTRANCE = new Set(['fade', 'rise', 'drift', 'fly-up', 'fly-left', 'fly-right', 'fly-down', 'settle', 'wipe-right', 'wipe-left', 'wipe-up', 'wipe-down', 'zoom']);
//   split-out exit: 劈裂 中央向左右展开 — opens from a vertical centre line out to the left and right edges (T036: a cover opening on a video)
export const EXIT = new Set(['fade-out', 'split-out', 'drift-out', 'wipe-left-out', 'wipe-right-out', 'wipe-up-out', 'wipe-down-out']);
for (const p of officePresets) {
  if (p.kind === 'entr') ENTRANCE.add(p.effect);
  if (p.kind === 'exit') EXIT.add(p.effect);
}
export const motionClass = (effect) => officeByKey.get(effect)?.kind || (ENTRANCE.has(effect) ? 'entr' : EXIT.has(effect) ? 'exit' : effect === 'move' ? 'path' : 'emph');
export const motionsOf = (el) => (!el.motion ? [] : Array.isArray(el.motion) ? el.motion : [el.motion]);

/** Offset (px) a `move` motion travels. */
export function moveOffset(m) {
  if (m.path) { const [dx, dy] = motionPathEnd(m.path); return { dx, dy }; }
  const d = typeof m.distance === 'number' ? m.distance : m.distance === 'long' ? 320 : m.distance === 'medium' ? 72 : 24;
  switch (m.direction || 'right') {
    case 'up': return { dx: 0, dy: -d };
    case 'down': return { dx: 0, dy: d };
    case 'left': return { dx: -d, dy: 0 };
    default: return { dx: d, dy: 0 };
  }
}

// drift = fade in while travelling to the element's own position, then ease
// to a stop. `direction` is where it travels (up = arrives from below), and
// `distance` how far it travels: a keyword or stage px (T-030).
//   short  24 px              content landing (= rise; rise stays as is)
//   medium 72 px              a stronger arrival, a heading, a card
//   long   25 % of the axis   320 px across, 180 px up/down: a pair arriving
//                             from both sides, a panel sliding in
// The reference decks land content with 2-7 % drifts and open paired groups
// with 25 % glides; their most common direction is down (T-027).
export const DRIFT_DIRECTIONS = ['up', 'down', 'left', 'right'];
// Both axes end at the editable object, with no off-slide staging shapes.
export const DIAGONALS = ['down-right','down-left','up-right','up-left'];
export const DRIFT_DISTANCES = ['short', 'medium', 'long'];
export const DRIFT_DEFAULT = { direction: 'up', distance: 'short' };
export const DRIFT_PX = { min: 8, max: 640 };
const STAGE = { w: 1280, h: 720 };

/** Travel in stage px for a drift motion (keyword or number). */
export function driftPx(m, size = STAGE) {
  const dir = m.direction || DRIFT_DEFAULT.direction, dist = m.distance ?? DRIFT_DEFAULT.distance;
  if (typeof dist === 'number') return dist;
  if (dist === 'medium') return 72;
  if (dist === 'long') return Math.round((dir === 'left' || dir === 'right' ? size.w : size.h) * 0.25);
  return 24;
}

/** Start offset (px) relative to the final position: the opposite of travel. */
export function driftOffset(m, size = STAGE) {
  const d = driftPx(m, size);
  if (DIAGONALS.includes(m.direction))
    return { dx:m.direction.endsWith('right')?-d:d, dy:m.direction.startsWith('down')?-d:d };
  switch (m.direction || DRIFT_DEFAULT.direction) {
    case 'down': return { dx: 0, dy: -d };
    case 'left': return { dx: d, dy: 0 };
    case 'right': return { dx: -d, dy: 0 };
    default: return { dx: 0, dy: d };
  }
}

/** Default drift duration: 500 ms at 24 px growing to 1,000 ms at 320 px+. */
export function driftDuration(px) {
  return Math.round((500 + 500 * Math.min(1, Math.max(0, (px - 24) / 296))) / 50) * 50;
}

// Entrances that travel or scale are opaque early (FADE_SHARE of the
// duration) and keep moving with a full ease-out, so the element is readable
// while it lands. Measured in the reference decks (T-027): 1,696 targets pair
// a 500 ms fade with a 1,000-1,250 ms drift, 97 % of drifts decelerate. The
// PPTX exporter writes the same split (fade dur x FADE_SHARE, decel=100 %).
export const FADE_SHARE = 0.45;
export const SPLIT_FADE = new Set(['rise', 'drift', 'settle', 'zoom']);

// Easing = PowerPoint's 平滑开始 / 平滑结束 (p:cTn accel / decel, fractions of the duration):
// the speed ramps up linearly over `accel`, holds, and ramps down linearly over `decel`.
// The web preview uses the exact same curve as the PPTX exporter writes, so a motion moves
// the same in the browser and in PowerPoint (distill v2, T006: measured 60 fps footage of a
// default motion path matches accel = decel = 50 % to within 0.03 of the distance).
//   decel  = decel 100 %  (Studio default for move / scale and the travel of rise / drift / ...)
//   smooth = accel 50 % + decel 50 %  (PowerPoint's default for motion paths)
//   linear = none  (spin, wipes, and every fade: PowerPoint 淡化 has no easing)
export const EASE_PPT = { decel: [0, 1], linear: [0, 0], smooth: [0.5, 0.5] };
/** Progress (0..1) at time fraction t of a motion with PowerPoint accel / decel fractions. */
export function pptProgress(accel, decel, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const v = 1 / (1 - accel / 2 - decel / 2); // top speed, so the whole trip is 1
  if (t < accel) return v * t * t / (2 * accel);
  if (t <= 1 - decel) return v * (accel / 2 + t - accel);
  return 1 - v * (1 - t) ** 2 / (2 * decel);
}
/** Progress (0..1) of an eased motion at time fraction t. */
export function easeAt(ease, t) {
  const p = EASE_PPT[ease];
  return p ? pptProgress(p[0], p[1], t) : t;
}
// CSS linear() samples of the exact curve (Chromium 113+, Safari 17.2+, Firefox 112+);
// older engines get the nearest cubic-bezier.
const BEZIER = { decel: 'cubic-bezier(.33,.67,.67,1)', linear: 'linear', smooth: 'cubic-bezier(.45,0,.55,1)' };
const canLinearFn = typeof CSS === 'undefined' || !CSS.supports || CSS.supports('animation-timing-function', 'linear(0, 1)');
const linearFn = (ease) => {
  if (ease === 'linear') return 'linear';
  const N = 32;
  return `linear(${Array.from({ length: N + 1 }, (_, i) => `${+easeAt(ease, i / N).toFixed(4)} ${+(i * 100 / N).toFixed(3)}%`).join(', ')})`;
};
export const EASE_CSS = Object.fromEntries(Object.keys(EASE_PPT).map((k) => [k, canLinearFn ? linearFn(k) : BEZIER[k]]));
// A curved path plays as its own @keyframes: positions sampled at even time
// steps with the easing already applied (a timing function would ease each
// keyframe interval, not the whole trip), then run linearly.
const pathFrames = new Map();
function pathAnimationName(it) {
  const key = `${it.ease || 'decel'}|${it.path}`;
  if (pathFrames.has(key)) return pathFrames.get(key);
  let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const name = `zm-path-${(h >>> 0).toString(36)}`;
  pathFrames.set(key, name);
  if (typeof document !== 'undefined') {
    const at = motionPathSampler(it.path), N = 60;
    const frames = Array.from({ length: N + 1 }, (_, i) => { const [x, y] = at(easeAt(it.ease || 'decel', i / N)); return `${+(i * 100 / N).toFixed(3)}% { translate: ${x.toFixed(2)}px ${y.toFixed(2)}px }`; });
    const st = document.createElement('style');
    st.dataset.zmPath = name;
    st.textContent = `@keyframes ${name} { ${frames.join(' ')} }`;
    document.head.appendChild(st);
  }
  return name;
}

// CSS animation properties for one scheduled item (presenter + showcase).
export function animationStyle(it) {
  if (officeByKey.has(it.effect)) {
    if (it.path) return animationStyle({...it,effect:'move'});
    return officeStyle(it);
  }
  if (it.effect === 'scale' || it.effect === 'spin' || it.effect === 'move') {
    const style = { animationName: `zm-${it.effect}`, animationDuration: `${it.duration}ms`, animationDelay: `${it.start}ms`, animationTimingFunction: EASE_CSS[it.ease || 'decel'] };
    if (it.effect === 'scale') style['--zm-scale'] = String(it.scale ?? 1.5);
    if (it.effect === 'spin') style['--zm-angle'] = `${it.angle ?? 360}deg`;
    if (it.effect === 'move' && it.path) { style.animationName = pathAnimationName(it); style.animationTimingFunction = 'linear'; }
    else if (it.effect === 'move') { const { dx, dy } = moveOffset(it); style['--zm-mx'] = `${dx}px`; style['--zm-my'] = `${dy}px`; }
    if (it.repeat !== undefined || it.autoReverse) {
      style.animationIterationCount = it.repeat === 'loop' ? 'infinite' : String((Number.isInteger(it.repeat) ? it.repeat : 1) * (it.autoReverse ? 2 : 1));
      if (it.autoReverse) style.animationDirection = 'alternate';
    }
    return style;
  }
  if (it.effect === 'blink') return {
    animationName: 'zm-blink', animationDuration: `${it.duration}ms`, animationDelay: `${it.start}ms`,
    animationTimingFunction: 'steps(1, end)', animationIterationCount: it.repeat === 'loop' ? 'infinite' : String(it.repeat || 1),
  };
  if (it.effect === 'drift-out') {
    const { dx, dy } = driftOffset(it);
    return { animationName: 'zm-fade-out, zm-drift-out', animationDuration: `${it.duration}ms, ${it.duration}ms`,
      animationDelay: `${it.start}ms, ${it.start}ms`, timings: ['linear', EASE_CSS[it.ease || 'decel']],
      '--zm-out-x': `${-dx}px`, '--zm-out-y': `${-dy}px` };
  }
  if (!SPLIT_FADE.has(it.effect)) {
    const style = { animationName: `zm-${it.effect}`, animationDuration: `${it.duration}ms`, animationDelay: `${it.start}ms` };
    // PowerPoint wipes reveal at an even speed (T009: a wipe paced with a linear path), and its
    // 淡化 (fade in / out) has no easing (T006: opacity rises evenly, measured at 60 fps)
    if (it.effect.startsWith('wipe-') || it.effect === 'split-out' || it.effect === 'fade' || it.effect === 'fade-out') style.animationTimingFunction = 'linear';
    // 飞入 (Fly In from bottom) travels with decel = 100 %, like the exporter's ppt_y anim
    if (it.effect.startsWith('fly-')) style.animationTimingFunction = EASE_CSS[it.ease || 'decel'];
    return style;
  }
  // the fade runs linearly (PowerPoint 淡化), the travel / scale decelerates fully (exporter: decel = 100 %)
  const style = {
    animationName: `zm-fade, zm-${it.effect}`,
    animationDuration: `${it.fullFade ? it.duration : Math.round(it.duration * FADE_SHARE)}ms, ${it.duration}ms`,
    animationDelay: `${it.start}ms, ${it.start}ms`,
    timings: ['linear', EASE_CSS[it.ease || 'decel']],
  };
  if (it.effect === 'drift') {
    const { dx, dy } = driftOffset(it);
    style['--zm-dx'] = `${dx}px`; style['--zm-dy'] = `${dy}px`;
  }
  return style;
}

/** Apply animationStyle() of one or more items to a node (lists merge; custom properties need setProperty). */
export function applyAnimation(node, items, offset = 0) {
  const list = (Array.isArray(items) ? items : [items]).map((it) => animationStyle(offset ? { ...it, start: it.start + offset } : it));
  const join = (k) => list.map((st) => st[k]).filter(Boolean).join(', ');
  node.style.animationName = join('animationName');
  node.style.animationDuration = join('animationDuration');
  node.style.animationDelay = join('animationDelay');
  // one timing function per animation name (a split-fade item has two; linear() itself contains commas)
  node.style.animationTimingFunction = list.flatMap((st) => st.timings || st.animationName.split(',').map(() => st.animationTimingFunction || EASE_CSS.decel)).join(', ');
  // 飞入 starts below the slide (exporter: ppt_y from 1 + #ppt_h/2, i.e. the top edge at the slide's bottom)
  const source = Array.isArray(items) ? items : [items];
  // Only the entrance may paint backwards through its delay. Otherwise a later
  // exit or blink masks the entrance (or a concurrent motion path) at time zero.
  node.style.animationFillMode = list.flatMap((st, i) => st.animationName.split(',').map(() =>
    source[i].effect === 'blink' ? 'none' : ENTRANCE.has(source[i].effect) ? 'both' : 'forwards')).join(', ');
  for (const it of source) {
    if (!it.effect.startsWith('fly-')) continue;
    const b = it.bounds || { x: parseFloat(node.style.left) || 0, y: parseFloat(node.style.top) || 0, w: node.offsetWidth, h: node.offsetHeight };
    const dx = it.effect === 'fly-left' ? 1280 - b.x : it.effect === 'fly-right' ? -b.x - b.w : 0;
    const dy = it.effect === 'fly-up' ? 720 - b.y : it.effect === 'fly-down' ? -b.y - b.h : 0;
    node.style.setProperty('--zm-fx', `${dx}px`);
    node.style.setProperty('--zm-fy', `${dy}px`);
  }
  node.style.animationIterationCount = list.flatMap((st) => st.animationName.split(',').map(() => st.animationIterationCount || '1')).join(', ');
  node.style.animationDirection = list.flatMap((st) => st.animationName.split(',').map(() => st.animationDirection || 'normal')).join(', ');
  for (const st of list) for (const [k, v] of Object.entries(st)) if (k.startsWith('--')) node.style.setProperty(k, v);
}

/** The state an element is left in once a motion has played (exit hidden, scale/move held). */
export function finalStyle(node, it) {
  if (EXIT.has(it.effect)) node.style.visibility = 'hidden';
  if (it.autoReverse) return; // 自动翻转 ends where it started
  if (it.effect === 'spin' && Number.isInteger(it.repeat)) { node.style.rotate = `${((it.angle ?? 360) * it.repeat) % 360}deg`; return; }
  if (it.effect === 'scale') node.style.scale = String(it.scale ?? 1.5);
  if (it.effect === 'spin') node.style.rotate = `${(it.angle ?? 360) % 360}deg`;
  if (it.effect === 'move' || it.path) { const { dx, dy } = moveOffset(it); node.style.translate = `${dx}px ${dy}px`; }
}

export function motionSequence(slide) {
  const entries = slide.elements.flatMap(el => motionsOf(el).map(motion => ({ el, motion })));
  if (entries.some(({ motion }) => motion.order !== undefined)) {
    entries.sort((a, b) => (a.motion.order ?? Infinity) - (b.motion.order ?? Infinity));
  }
  if (entries.some(e=>e.motion.clickTarget)) {
    const byTarget=new Map();
    for (const entry of entries) {
      const id=entry.motion.clickTarget;
      if (!id) continue;
      if(!byTarget.has(id))byTarget.set(id,[]);
      byTarget.get(id).push(entry);
    }
    return [...entries.filter(e=>!e.motion.clickTarget), ...[...byTarget.values()].flat()];
  }
  return entries;
}

export function animationNode(root, id, item) {
  const node=root.querySelector(`[data-id="${CSS.escape(id)}"]`);
  return item.paragraph===undefined ? node : node?.querySelectorAll('.zp-para')[item.paragraph];
}

export function schedule(slide, { preserveImportedTiming = false } = {}) {
  const groups = [];
  let group = null, prevStart = 0, prevEnd = 0;
  for (const { el, motion: m } of motionSequence(slide)) {
    const duration = m.duration ?? 500, delay = m.delay ?? 0, trigger = m.trigger ?? 'after';
    if (!group || trigger === 'click' || group.clickTarget!==m.clickTarget) {
      group = { click: !!m.clickTarget || trigger === 'click', items: [], ...(m.clickTarget?{clickTarget:m.clickTarget}:{}) };
      groups.push(group);
      prevStart = 0; prevEnd = 0;
    }
    const start = m.fromStart ? delay : trigger === 'with' ? prevStart + delay : (group.items.length ? prevEnd : 0) + delay;
    const item = { id: el.id, effect: m.effect, start, duration };
    if (preserveImportedTiming && m.order !== undefined) item.nativeTrigger = trigger;
    const preset = officeByKey.get(m.effect);
    if (m.native) item.native = m.native;
    if (m.paragraph!==undefined) item.paragraph=m.paragraph;
    if (preset?.path) {
      const path = m.native?.tree.find(n=>n[0]==='childTnLst')?.find(n=>n[0]==='animMotion')?.[1]?.path;
      try { item.path = officePath(path || preset.path); }
      catch { item.path = officePath(preset.path); }
      const attrs=m.native?.tree[1];
      item.ease=attrs ? attrs.accel==='50000' && attrs.decel==='50000' ? 'smooth' : attrs.decel==='100000'?'decel':'linear' : 'smooth';
    }
    if (m.wholeGroup && el.group) {
      const members = slide.elements.filter(e => e.group === el.group);
      const x = Math.min(...members.map(e => e.x)), y = Math.min(...members.map(e => e.y));
      item.members = members.map(e => e.id);
      item.bounds = { x, y, w: Math.max(...members.map(e => e.x + e.w)) - x, h: Math.max(...members.map(e => e.y + e.h)) - y };
    }
    if (m.textOnly && el.type === 'text' && !el.text?.includes('\n')) item.textOnly = true;
    if (m.fullFade) item.fullFade = true;
    if (m.ease) item.ease = m.ease;
    if (m.effect === 'drift' || m.effect === 'drift-out') { item.direction = m.direction || DRIFT_DEFAULT.direction; item.distance = m.distance ?? DRIFT_DEFAULT.distance; }
    if (m.effect === 'move' && m.path) item.path = m.path;
    else if (m.effect === 'move') { item.direction = m.direction || 'right'; item.distance = m.distance ?? 'long'; }
    if (m.effect === 'scale') item.scale = m.scale ?? 1.5;
    if (m.effect === 'spin') item.angle = m.angle ?? 360;
    const ease = m.ease || (m.effect === 'spin' ? 'linear' : 'decel');
    if (['move', 'scale', 'spin'].includes(m.effect)) item.ease = ease;
    // one pass = duration (forward and back with autoReverse); a 'loop' keeps going, the sequence moves on after one pass
    if (m.repeat !== undefined) item.repeat = m.repeat;
    if (m.autoReverse) item.autoReverse = true;
    const span = duration * (m.autoReverse ? 2 : 1) * (Number.isInteger(m.repeat) ? m.repeat : 1);
    if (span !== duration || m.repeat !== undefined) item.span = span;
    group.items.push(item);
    prevStart = start;
    prevEnd = Math.max(prevEnd, start + span);
  }
  return groups;
}

// In an automatic film, a presenter can skip the lead-in to each readable
// caption. Seeking to the end of the whole group would also run its exits.
export function filmStops(slide, groups = schedule(slide)) {
  if (groups.length !== 1 || groups[0].click || groups[0].clickTarget ||
      slide.elements.some(e => e.scenario || e.link || e.clickToggle)) return [];
  const videos = slide.elements.filter(e => e.type === 'video');
  if (videos.length !== 1 || videos[0].layer !== 'background' || videos[0].w < 1280 ||
      videos[0].h < 720 || videos[0].muted === false) return [];
  const items = groups[0].items;
  if (items.some(it => motionClass(it.effect) === 'mediacall' || it.clickTarget)) return [];
  const text = new Set(slide.elements.filter(e => e.text?.trim() || e.runs?.some(r=>r.text?.trim())).map(e=>e.id));
  const labels = items.filter(it => (it.members || [it.id]).some(id=>text.has(id)))
    .sort((a,b) => a.start - b.start);
  const stops = [];
  let ready = 0;
  for (const it of labels) {
    if (EXIT.has(it.effect) && ready) {
      if (it.start > ready) stops.push(ready);
      ready = 0;
    } else if (ENTRANCE.has(it.effect)) {
      ready = Math.max(ready, it.start + it.duration);
    }
  }
  if (ready) stops.push(ready);
  return stops;
}
