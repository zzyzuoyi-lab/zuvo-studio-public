// Native OOXML timing -> the same element motions used by the Studio and exporter.
// Read whole effects: visibility sets and property tracks are not separate animations.
import { ooxml } from '../runtime/extract.js';
import { importNative } from '../export/office.js';
import { sanitizeMotion } from '../runtime/deck.js';
import { MAX_MOTIONS, FADE_SHARE } from '../../studio/motion.js';
import { parsePath } from '../../studio/path.js';

const { local, kid, kids, attr, textOf, findAll } = ooxml;
const children = node => (node?.children || []).filter(c => c.name);
const time = node => kid(node, 'cTn');
const timeline = node => children(kid(node, 'childTnLst'));
const conditions = node => kids(kid(node, 'stCondLst'), 'cond');
const has = (node, ...names) => names.some(name => attr(node, name) !== undefined);
const yes = value => value === '1' || value === 'true';
const number = value => (value !== undefined && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN);
export const shapeID = value => /^\d{1,10}$/.test(value ?? '') && Number(value) <= 4294967295 ? String(Number(value)) : null;
const require = (ok, message) => { if (!ok) throw new Error(message); };
const plain = cond => !has(cond, 'evt') && !children(cond).length;
const delayOf = cond => number(attr(cond, 'delay') ?? '0');
const fixedDelay = node => {
  const start = conditions(node);
  if (!start.length) return 0;
  return start.length === 1 && plain(start[0]) ? delayOf(start[0]) : NaN;
};
const controls = node => ['endCondLst', 'endSync', 'subTnLst', 'iterate'].some(name => kid(node, name));
const paced = node => controls(node) || has(node, 'repeatDur', 'spd', 'restart', 'bmc');
const block = node => !paced(node) && !has(node, 'dur', 'repeatCount', 'autoRev', 'accel', 'decel')
  && (!has(node, 'fill') || attr(node, 'fill') === 'hold');

const TRIGGERS = { afterEffect: 'after', withEffect: 'with', clickEffect: 'click' };
const BEHAVIOURS = new Set(['set', 'animEffect', 'anim', 'animMotion', 'animScale', 'animRot', 'animClr', 'cmd', 'audio', 'video']);
const isEffect = node => local(node.name) === 'cTn'
  && (has(node, 'presetID', 'presetClass') || Object.hasOwn(TRIGGERS, attr(node, 'nodeType')));

function positions(timing) {
  const map = new Map();
  const roots = kids(kid(timing, 'tnLst'), 'par').map(time).filter(n => attr(n, 'nodeType') === 'tmRoot');
  const sequences = roots.flatMap(root => timeline(root).filter(n => local(n.name) === 'seq' && attr(time(n), 'nodeType') === 'mainSeq'));
  if (sequences.length !== 1) return map;
  const sequence = sequences[0], main = time(sequence), mainId = attr(main, 'id');
  const next = kids(kid(sequence, 'nextCondLst'), 'cond');
  const nextIsClick = !next.length || (next.length === 1 && attr(next[0], 'evt') === 'onNext'
    && delayOf(next[0]) === 0 && kid(kid(next[0], 'tgtEl'), 'sldTgt'));
  for (const [index, outer] of timeline(main).entries()) {
    const group = { click: false };
    const groupTime = time(outer), cond = conditions(groupTime);
    if (local(outer.name) !== 'par' || !groupTime || !block(groupTime) || controls(main)) continue;
    const waits = cond.filter(c => plain(c) && attr(c, 'delay') === 'indefinite');
    const begins = cond.find(c => attr(c, 'evt') === 'onBegin' && mainId && attr(kid(c, 'tn'), 'val') === mainId
      && children(c).length === 1 && delayOf(c) >= 0);
    let start = NaN;
    if (index === 0 && cond.length === 2 && waits.length === 1 && begins) start = delayOf(begins);
    else if (cond.length === 1 && waits.length === 1 && nextIsClick) { group.click = true; start = 0; }
    else if (index === 0) start = fixedDelay(groupTime);
    if (!(start >= 0)) continue;
    for (const [part, inner] of timeline(groupTime).entries()) {
      const innerTime = time(inner), offset = fixedDelay(innerTime);
      if (local(inner.name) !== 'par' || !innerTime || !block(innerTime) || !(offset >= 0)) continue;
      for (const [indexInPart, wrapper] of timeline(innerTime).entries()) {
        const effect = time(wrapper), begin = fixedDelay(effect);
        if (local(wrapper.name) !== 'par' || !effect || !isEffect(effect) || !(begin >= 0)) continue;
        const type = attr(effect, 'nodeType');
        const trigger = Object.hasOwn(TRIGGERS, type) ? TRIGGERS[type] : null;
        if (!trigger || (trigger === 'click' && (!group.click || part !== 0 || indexInPart !== 0))) continue;
        map.set(effect, { group, trigger, start: start + offset + begin });
      }
    }
  }
  return map;
}

function listEffects(timing) {
  const result = [];
  const stack = children(kid(timing, 'tnLst')).reverse();
  while (stack.length) {
    const n = stack.pop();
    const name = local(n.name);
    if (isEffect(n) || BEHAVIOURS.has(name) || kid(n, 'cBhvr') || kid(n, 'cMediaNode')
      || (!['seq', 'par', 'excl'].includes(name) && time(n))) result.push(n);
    else for (let i = n.children.length - 1; i >= 0; i--) if (n.children[i].name) stack.push(n.children[i]);
  }
  return result;
}

const buildIsWhole = n => {
  const name = local(n.name);
  if (name === 'bldP') return !children(n).length && (attr(n, 'build') ?? 'allAtOnce') === 'allAtOnce'
    && !yes(attr(n, 'rev')) && !has(n, 'advAuto');
  return name === 'bldGraphic' && children(n).length === 1 && !!kid(n, 'bldAsOne');
};

const behaviourTime = node => time(kid(node, 'cBhvr'));
function easing(effect, behaviour) {
  const read = n => [number(attr(n, 'accel') ?? '0'), number(attr(n, 'decel') ?? '0')];
  const a = read(effect), b = read(behaviour);
  require(!(a.some(Boolean) && b.some(Boolean)), '效果与行为各有一套缓动，无法合并');
  const pair = a.some(v => v !== 0) ? a : b;
  const ease = ({ '0,0': 'linear', '0,100000': 'decel', '50000,50000': 'smooth' })[pair.join(',')];
  require(ease, '缓动比例超出现有模型支持范围');
  return ease;
}

function oneDuration(nodes) {
  const ts = nodes.map(behaviourTime);
  const duration = number(attr(ts[0], 'dur'));
  require(ts.every(n => n && number(attr(n, 'dur')) === duration && fixedDelay(n) === 0
    && !paced(n) && !has(n, 'repeatCount', 'autoRev')), '行为时长不一致或使用了独立计时');
  return duration;
}

function keyframes(node, axis, exit = false) {
  const b = kid(node, 'cBhvr');
  const keys = kids(kid(node, 'tavLst'), 'tav');
  const field = kids(kid(b, 'attrNameLst'), 'attrName');
  // Office omits its default linear/numeric settings when it saves the file.
  // Earlier Studio exports used the legacy camel-case spelling.
  const mode = attr(node, 'calcmode') ?? attr(node, 'calcMode') ?? 'lin';
  if (field.length !== 1 || textOf(field[0]) !== axis || mode !== 'lin'
    || (attr(node, 'valueType') ?? 'num') !== 'num' || ![undefined, 'base'].includes(attr(b, 'additive'))
    || has(node, 'by', 'from', 'to') || number(attr(node, 'bounceEnd') ?? '0') !== 0 || keys.length !== 2) return null;
  const [a, z] = keys;
  const value = k => attr(kid(kid(k, 'val'), 'strVal'), 'val');
  return number(attr(a, 'tm')) === 0 && number(attr(z, 'tm')) === 100000
    && !has(a, 'fmla') && !has(z, 'fmla') && [axis, '#' + axis].includes(value(exit ? a : z))
    ? value(exit ? z : a)?.replace(/^ppt_/, '#ppt_') : null;
}

function travelMotion(tracks, filter, preset, size, exit) {
  const names = tracks.map(a => { const n = kid(kid(kid(a, 'cBhvr'), 'attrNameLst'), 'attrName'); return n ? textOf(n) : ''; });
  const [x, y] = ['ppt_x', 'ppt_y'].map(axis => keyframes(tracks[names.indexOf(axis)], axis, exit));
  const [w, h] = ['ppt_w', 'ppt_h'].map(axis => keyframes(tracks[names.indexOf(axis)], axis, exit));
  if (!filter && !exit) {
    if (preset === '2/4' && x === '#ppt_x' && y === '1+#ppt_h/2') return { effect: 'fly-up' };
    if (preset === '2/1' && x === '#ppt_x' && y === '0-#ppt_h/2') return { effect: 'fly-down' };
    if (preset === '2/8' && y === '#ppt_y' && x === '0-#ppt_w/2') return { effect: 'fly-right' };
    if (preset === '2/2' && y === '#ppt_y' && x === '1+#ppt_w/2') return { effect: 'fly-left' };
  }
  require(attr(filter, 'filter') === 'fade' && attr(filter, 'transition') === (exit ? 'out' : 'in'), '不支持该位置或大小动画的属性曲线');
  if (!exit && preset === '53/16' && w === '0' && h === '0') return { effect: 'zoom' };
  if (!exit && preset === '53/16' && w === '#ppt_w*1.08' && h === '#ppt_h*1.08') return { effect: 'settle' };
  const offset = (value, axis) => {
    const base = '#' + axis;
    if (value === base) return 0;
    const rest = value?.startsWith(base) ? value.slice(base.length) : '';
    return /^[+-](?:\d+(?:\.\d+)?|\.\d+)$/.test(rest) ? Number(rest) : NaN;
  };
  const dx = offset(x, 'ppt_x'), dy = offset(y, 'ppt_y');
  const corner = { '2/9':'down-right','2/3':'down-left','2/12':'up-right','2/6':'up-left' }[preset];
  if(corner){
    const d=Math.round(Math.abs(dx*size.w));
    require((dx<0)===corner.endsWith('right') && (dy<0)===corner.startsWith('down') &&
      Math.abs(Math.abs(dx*size.w)-d)<=size.w/20000+1e-8 && Math.abs(Math.abs(dy*size.h)-d)<=size.h/20000+1e-8,
      '斜向滑入的两轴位移不匹配');
    const reverse={'down-left':'up-right','down-right':'up-left','up-left':'down-right','up-right':'down-left'};
    return {effect:exit?'drift-out':'drift',direction:exit?reverse[corner]:corner,distance:d};
  }
  const directions = { '42/0': 'up', '47/0': 'down', '2/2': 'left', '2/8': 'right' };
  const direction = directions[preset];
  require(direction && (direction === 'up' ? dx === 0 && dy > 0
    : direction === 'down' ? dx === 0 && dy < 0 : direction === 'left' ? dy === 0 && dx > 0 : dy === 0 && dx < 0),
  '移动公式与所选方向不匹配');
  if (!exit && direction === 'up' && dy === 0.033 && Math.abs(size.h - 720) < 1e-8) return { effect: 'rise' };
  const distance = Math.abs(dx * size.w + dy * size.h);
  // The exporter writes fractions to four places. Recover the exact integer in that interval.
  const resolution = (dx ? size.w : size.h) / 20000;
  require(Math.abs(distance - Math.round(distance)) <= resolution + 1e-8, '滑入位移无法用整数舞台像素表示');
  return { effect: exit ? 'drift-out' : 'drift',
    direction: exit ? { up: 'down', down: 'up', left: 'right', right: 'left' }[direction] : direction,
    distance: Math.round(distance) };
}

function moveMotion(behaviour, size) {
  require(attr(behaviour, 'origin') === 'layout' && attr(behaviour, 'pathEditMode') === 'relative'
    && [undefined, '0'].includes(attr(behaviour, 'rAng')) && !has(behaviour, 'by', 'from', 'to'),
  '路径不是无旋转的相对页面路径');
  const raw = (attr(behaviour, 'path') || '').trim();
  require(raw.length <= 20000 && !/[a-z]/.test(raw.replace(/e[+-]?\d+/g, '')), '路径语法超出支持范围');
  const points = parsePath(raw.replace(/\s+E$/, '').replace(/(\d)E([+-]?\d+)/g, '$1e$2'));
  require(points.length >= 2 && points[0].args.every(x => Math.abs(x) <= 0.00001)
    && points.slice(1).every(p => ['L', 'C', 'Z'].includes(p.cmd)), '路径必须从原点起步并由直线或贝塞尔曲线组成');
  points[0].args = [0, 0]; // PowerPoint often serializes sub-pixel rounding at the origin.
  const scaled = points.map(p => ({ cmd: p.cmd, args: p.args.map((v, i) => v * (i % 2 ? size.h : size.w)) }));
  if (scaled.length === 2 && scaled[1].cmd === 'L') {
    const [x, y] = scaled[1].args, distance = Math.abs(x || y), px = Math.round(distance);
    if ((!x || !y) && px >= 8 && px <= 1600 && Math.abs(px - distance) <= (x ? size.w : size.h) / 20000 + 1e-8) {
      return { effect: 'move', direction: x ? x > 0 ? 'right' : 'left' : y > 0 ? 'down' : 'up', distance: px };
    }
  }
  return { effect: 'move', path: scaled.map(p => [p.cmd, ...p.args.map(v => +v.toFixed(8))].join(' ')).join(' ') };
}

const WIPE = {
  'wipe(left)': 'wipe-right', 'wipe(right)': 'wipe-left', 'wipe(down)': 'wipe-up', 'wipe(up)': 'wipe-down',
};
function effectMotion(node, size) {
  require(!paced(node) && [undefined, 'hold'].includes(attr(node, 'fill')), '效果有独立终止、子计时或其他播放设置');
  const bs = timeline(node), cls = attr(node, 'presetClass');
  const preset = (attr(node, 'presetID') ?? '') + '/' + (attr(node, 'presetSubtype') ?? '0');
  const sets = bs.filter(b => local(b.name) === 'set');
  const live = bs.filter(b => local(b.name) !== 'set');
  const tag = live.map(b => local(b.name));
  const [visual] = live;
  let motion, duration;
  if (cls === 'path' && tag.join() === 'animMotion') motion = moveMotion(visual, size);
  else if (cls === 'emph' && tag.join() === 'anim' && preset === '35/0') {
    const keys = kids(kid(visual, 'tavLst'), 'tav');
    require(attr(visual, 'calcmode') === 'discrete' && attr(visual, 'valueType') === 'str'
      && textOf(kid(kid(kid(visual, 'cBhvr'), 'attrNameLst'), 'attrName')) === 'style.visibility'
      && keys.length === 2 && keys.every((k, i) => number(attr(k, 'tm')) === i * 50000 &&
        attr(kid(kid(k, 'val'), 'strVal'), 'val') === (i ? 'visible' : 'hidden')), '闪烁关键帧不匹配');
    motion = { effect: 'blink' };
  } else if (cls === 'emph' && tag.join() === 'animScale' && preset === '6/0') {
    const by = kid(visual, 'by'), x = number(attr(by, 'x')), y = number(attr(by, 'y'));
    require(x === y && !kid(visual, 'from') && !kid(visual, 'to'), '缩放含起止值或不是等比缩放');
    motion = { effect: 'scale', scale: x / 100000 };
  } else if (cls === 'emph' && tag.join() === 'animRot' && preset === '8/0') {
    require(!has(visual, 'from', 'to'), '旋转含模型无法表达的绝对起止角度');
    motion = { effect: 'spin', angle: number(attr(visual, 'by')) / 60000 };
  } else if ((cls === 'entr' || cls === 'exit') && tag.join() === 'animEffect') {
    const filter = attr(visual, 'filter');
    const entrance = cls === 'entr';
    const effect = filter === 'fade' && preset === '10/0' ? entrance ? 'fade' : 'fade-out'
      : attr(node, 'presetID') === '22' && Object.hasOwn(WIPE, filter) ? WIPE[filter] + (entrance ? '' : '-out')
        // Old zuoyi-ppt exports combined subtype 37 with the wrong filter.
        // Keep accepting that pair. Office's actual inward split is 16/21.
        : !entrance && preset === '16/37' && ['barn(outVertical)', 'barn(inVertical)'].includes(filter) ? 'split-out' : null;
    require(effect && attr(visual, 'transition') === (entrance ? 'in' : 'out'), '不支持此滤镜或进出方向');
    require(easing(node, behaviourTime(visual)) === 'linear', '渐变滤镜使用了模型之外的缓动');
    motion = { effect };
  } else if (['entr', 'exit'].includes(cls) && tag.filter(k => k === 'anim').length === 2
    && (live.length === 2 || (live.length === 3 && tag.includes('animEffect')))) {
    const tracks = live.filter(b => local(b.name) === 'anim');
    const fade = live.find(b => local(b.name) === 'animEffect');
    duration = oneDuration(tracks);
    const curve = easing(node, behaviourTime(tracks[0]));
    require(tracks.every(b => easing(node, behaviourTime(b)) === curve), '两轴使用不同的缓动');
    motion = travelMotion(tracks, fade, preset, size, cls === 'exit');
    if (curve !== 'decel') motion.ease = curve;
    if (fade) {
      const fadeTime = oneDuration([fade]);
      require(easing(node, behaviourTime(fade)) === 'linear', '淡化使用了独立缓动');
      if (motion.effect === 'drift' && fadeTime === duration) motion.fullFade = true;
      else require(fadeTime === (cls === 'exit' ? duration : Math.max(1, Math.round(duration * FADE_SHARE))), '淡化与移动节奏不匹配');
    }
  } else throw new Error('此 PowerPoint 效果或行为组合没有对应模型');

  duration ??= oneDuration(live);
  require(!has(node, 'dur') || number(attr(node, 'dur')) === duration, '效果时长会裁切子行为');
  if (cls === 'entr' || cls === 'exit') {
    const set = sets[0], b = kid(set, 'cBhvr');
    const field = kids(kid(b, 'attrNameLst'), 'attrName');
    const entrance = cls === 'entr';
    require(sets.length === 1 && field.length === 1 && textOf(field[0]) === 'style.visibility'
      && attr(kid(kid(set, 'to'), 'strVal'), 'val') === (entrance ? 'visible' : 'hidden')
      && number(attr(time(b), 'dur')) === 1 && attr(time(b), 'fill') === 'hold'
      && !paced(time(b)) && !has(time(b), 'repeatCount', 'autoRev', 'accel', 'decel')
      && fixedDelay(time(b)) === (entrance ? 0 : duration - 1), '对象可见性使用了模型之外的设置');
  } else {
    require(!sets.length, '路径或强调效果含独立可见性设置');
    if (motion.effect !== 'blink') motion.ease = easing(node, behaviourTime(visual));
  }
  const repeat = attr(node, 'repeatCount'), reverse = attr(node, 'autoRev');
  if (repeat !== undefined && repeat !== '1000') motion.repeat = repeat === 'indefinite' ? 'loop' : number(repeat) / 1000;
  if (reverse !== undefined) {
    require(['0', '1', 'false', 'true'].includes(reverse), '自动反转值无效');
    if (yes(reverse)) motion.autoReverse = true;
  }
  return { ...motion, duration };
}

export function animationSummary(slides) {
  const result = { total: 0, imported: 0, unsupported: 0, unresolved: 0 };
  for (const s of slides) for (const k of Object.keys(result)) result[k] += s[k];
  const status = !result.total ? 'none' : result.imported === result.total ? 'all' : result.imported ? 'partial' : 'unsupported';
  return { ...result, status, slides };
}

// sourceByMotion is transient. Store uses it only if writing the parsed element fails.
export function readSlideMotions(timing, targets, size, slide, sourceByMotion) {
  const report = { slide, total: 0, imported: 0, unsupported: 0, unresolved: 0, issues: [] };
  if (!timing) return report;
  const schedule = positions(timing);
  // PowerPoint also creates an independent video-click sequence outside
  // the main animation pane. Bind it to the video, never to the next slide.
  const toggles = new Set();
  for (const seq of findAll(timing,'cTn').filter(n=>attr(n,'nodeType')==='interactiveSeq')) {
    const cond = conditions(seq)[0];
    const id = shapeID(attr(kid(kid(cond,'tgtEl'),'spTgt'),'spid'));
    const element = targets.get(id)?.element;
    const effects = findAll(seq,'cTn').filter(isEffect);
    if (element?.type === 'video' && effects.length===1 && attr(cond,'evt')==='onClick'
      && attr(effects[0],'presetClass')==='mediacall' && attr(timeline(effects[0])[0],'cmd')==='togglePause'
      && findAll(effects[0],'spTgt').every(t=>shapeID(attr(t,'spid'))===id)) {
      toggles.add(effects[0]); element.clickToggle = true;
      continue;
    }
    if (!element || attr(cond,'evt')!=='onClick' || delayOf(cond)!==0 || conditions(seq).length!==1) continue;
    // Independent on-click sequences carry their own timing origin.
    for (const [i,outer] of timeline(seq).entries()) {
      const group={click:true};
      const groupTime=time(outer);
      const wait=conditions(groupTime);
      if (!groupTime || !block(groupTime) || !(fixedDelay(groupTime)===0 || i>0 && wait.length===1 && attr(wait[0],'delay')==='indefinite')) continue;
      for (const inner of timeline(groupTime)) {
        const innerTime=time(inner), offset=fixedDelay(innerTime);
        if (!innerTime || !block(innerTime) || !(offset>=0)) continue;
        for (const wrapper of timeline(innerTime)) {
          const effect=time(wrapper);
          if (!effect || !isEffect(effect) || !(fixedDelay(effect)>=0)) continue;
          const trigger=TRIGGERS[attr(effect,'nodeType')];
          if (!trigger || typeof trigger!=='string') continue;
          element.id ||= `trigger_${slide}_${id}`;
          schedule.set(effect,{group,trigger,start:offset+fixedDelay(effect),clickTarget:element.id});
        }
      }
    }
  }
  const build = new Set(children(kid(timing, 'bldLst')).filter(n => !buildIsWhole(n))
    .map(n => shapeID(attr(n, 'spid')) + '/' + (attr(n, 'grpId') ?? '0')));
  const byElement = new Map();
  const state = new Map();
  for (const node of listEffects(timing)) {
    if (toggles.has(node)) continue;
    const shapeTargets = findAll(node, 'spTgt');
    const ids = [...new Set(shapeTargets.map(n => shapeID(attr(n, 'spid'))))];
    const target = ids.length === 1 && ids[0] !== null ? targets.get(ids[0]) : null;
    const element = target?.element;
    const tag = local(node.name), cls = attr(node, 'presetClass');
    const nodes = timeline(node);
    if (element?.type === 'video' && (tag === 'video' || (cls === 'mediacall' && nodes.length === 1
      && local(nodes[0].name) === 'cmd' && attr(nodes[0], 'cmd') === 'playFrom(0.0)' && schedule.get(node)?.start === 0
      && !schedule.get(node)?.group.click))) continue;
    const filter = attr(nodes.find(b => local(b.name) === 'animEffect'), 'filter');
    const detail = { slide, timingId: attr(node, 'id') ?? attr(behaviourTime(node), 'id') ?? null,
      targetId: ids.filter(Boolean).join(', ') || null, targetName: target?.name || null,
      effect: cls ? cls + ':' + (attr(node, 'presetID') ?? '?') + '/' + (attr(node, 'presetSubtype') ?? '0') : tag,
      ...(filter ? { filter: filter.slice(0, 150) } : {}) };
    const order = report.total++;
    const reject = (status, reason) => { report[status]++; report.issues.push({ ...detail, status, reason }); };
    if (target?.ambiguous) { reject('unresolved', '本页的对象 ID 重复，无法唯一绑定'); continue; }
    if (target?.group && !element) { reject('unsupported', '组合已拆成多个对象，整组效果无法绑定'); continue; }
    if (!element) { reject('unresolved', '目标对象不存在、未导入或不唯一'); continue; }
    const pos = schedule.get(node);
    try {
      require(pos, '不支持此时间线结构、对象点击或其他触发条件');
      const ranges=shapeTargets.map(n=>{
        const tx=kid(n,'txEl'),r=kid(tx,'pRg');
        const start=number(attr(r,'st'));
        return children(n).length===1 && children(tx).length===1 && Number.isInteger(start) && start>=0 &&
          start===number(attr(r,'end')) ? start : -1;
      });
      const paragraph = ranges[0];
      const perParagraph = paragraph>=0 && !!element.text && paragraph<target.paragraphs &&
        target.paragraphs===element.text.split('\n').length && ranges.every(i=>i===paragraph);
      const textOnly = perParagraph && target.paragraphs===1 && element.type==='text';
      const buildKey = ids[0] + '/' + (attr(node, 'grpId') ?? '0');
      require((perParagraph && (!build.has(buildKey) || children(kid(timing,'bldLst')).some(n=>
        shapeID(attr(n,'spid'))+'/'+(attr(n,'grpId')??'0')===buildKey && attr(n,'build')==='p' && !has(n,'advAuto') && !yes(attr(n,'rev'))))) ||
        (shapeTargets.every(n=>!children(n).length) && !build.has(buildKey)), '不支持段落、子对象或图表系列的分步构建');
      require(nodes.every(n => {
        const shape = kid(kid(kid(n, 'cBhvr'), 'tgtEl'), 'spTgt');
        return shape && shapeID(attr(shape, 'spid')) === ids[0];
      }), '行为的对象目标不一致');
      const list = byElement.get(element) || [];
      require(list.length < MAX_MOTIONS, `单个对象最多可保留 ${MAX_MOTIONS} 个动画`);
      const prev = state.get(pos.group);
      const trigger = prev ? pos.trigger : pos.group.click ? 'click' : 'after';
      require(!prev || trigger !== 'click', '同一个单击组内出现额外的单击触发');
      require(trigger !== 'after' || !prev?.loop, '无法在同组无限循环结束后启动');
      const anchor = !prev ? 0 : trigger === 'with' ? prev.start : prev.end;
      // OOXML lists concurrent effects in pane order, which need not be chronological.
      const earlier = trigger === 'with' && pos.start < anchor;
      let model;
      try {
        // The PowerPoint path ID distinguishes a built-in path from a
        // freeform path even when the numeric control points are identical.
        model = cls==='path' && Number(attr(node,'presetID')) > 0 ? importNative(node) : effectMotion(node, size);
      } catch (error) {
        try { model = importNative(node); }
        catch { throw error; }
      }
      if (target.group && element.group) {
        require(model.effect.startsWith('ppt-') || model.effect.startsWith('fly-') || ['drift', 'drift-out', 'fade', 'fade-out', 'move', 'blink'].includes(model.effect),
          '组合动画需要共享变换中心');
        model.wholeGroup = true;
      }
      const m = sanitizeMotion({ ...model, trigger, delay: earlier ? pos.start : pos.start - anchor, order,
        ...(earlier ? { fromStart: true } : {}), ...(textOnly ? { textOnly: true } : perParagraph?{paragraph}:{}),
        ...(pos.clickTarget?{clickTarget:pos.clickTarget}:{}) });
      const span = m.duration * (m.autoReverse ? 2 : 1) * (Number.isInteger(m.repeat) ? m.repeat : 1);
      state.set(pos.group, { start: pos.start, end: Math.max(prev?.end ?? 0, pos.start + span),
        loop: prev?.loop || m.repeat === 'loop' });
      list.push(m);
      byElement.set(element, list);
      sourceByMotion.set(m, detail);
      report.imported++;
    } catch (error) { reject('unsupported', error.message); }
  }
  for (const [el, list] of byElement) el.motion = list.length === 1 ? list[0] : list;
  return report;
}
