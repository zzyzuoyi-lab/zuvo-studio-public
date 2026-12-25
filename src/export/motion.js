import fs from 'node:fs';
// Native PowerPoint entrance animations from element `motion` (T-015/T-016,
// extended in T-026). Writes one <p:timing> per slide into the PPTX produced
// by PptxGenJS. Shape ids are found through the object name, which the
// exporter sets to the element id, for text/shape/line (p:sp), picture (p:pic)
// and chart/table (p:graphicFrame) objects.
//
// Structure follows PowerPoint's own files: an auto-starting main sequence
// (first group begins with the slide), effects placed with absolute delays
// inside a group; every effect = a p:set that makes the target visible plus
// the behaviours that carry the movement. Build list: bldP for p:sp,
// bldGraphic/bldAsOne for charts, nothing for pictures and tables.
//
// Preset ids (PowerPoint's names in brackets):
//   fade 10 [Fade] · rise 42 [Float In / Ascend: fade + short move up]
//   fly-up 2/4 [Fly In from bottom] · settle 53/16 [Zoom, object centre,
//   from 108 % instead of 0 %] · wipe 22 (8 from left, 2 from right,
//   4 from bottom, 1 from top) · zoom 53/16 [Zoom] · drift: see DRIFT_PRESET.
// rise and settle use PowerPoint's own formula syntax (#ppt_y+.033,
// #ppt_w*1.08), so the effect still opens in the Animation pane; editing it
// there replaces the custom distance with PowerPoint's default.

import JSZip from 'jszip';
import { embedTypefaces } from './typefaces.js';
import { schedule, FADE_SHARE, driftOffset, moveOffset, motionClass } from '../../studio/motion.js';
import { createHash } from 'node:crypto';
import { motionSegments } from '../../studio/path.js';
import { restoreModels } from './model3d.js';
import { officeXml } from './office.js';
import { officeByKey } from '../../studio/office-presets.js';
import { applyEffects, objectNames, coverBackground } from './effects.js';
import { linkedMorphSlides } from '../../studio/office-transitions.js';

const PRESET = {
  fade: { id: 10, sub: 0 },
  rise: { id: 42, sub: 0 },
  'fly-up': { id: 2, sub: 4 },
  'fly-left': { id: 2, sub: 2 }, 'fly-right': { id: 2, sub: 8 }, 'fly-down': { id: 2, sub: 1 },
  blink: { id: 35, sub: 0 },
  settle: { id: 53, sub: 16 },
  'wipe-right': { id: 22, sub: 8, filter: 'wipe(left)' },
  'wipe-left': { id: 22, sub: 2, filter: 'wipe(right)' },
  'wipe-up': { id: 22, sub: 4, filter: 'wipe(down)' },
  'wipe-down': { id: 22, sub: 1, filter: 'wipe(up)' },
  zoom: { id: 53, sub: 16 },
  // emphasis / exit / path (APP-019): Grow/Shrink 6, Spin 8, Fade exit 10, custom path 0
  scale: { id: 6, sub: 0 },
  spin: { id: 8, sub: 0 },
  'fade-out': { id: 10, sub: 0 },
  // 劈裂 exit, 中央向左右展开 (Split, Vertical Out): an out-transition of barn(outVertical) erases from the centre outwards
  'split-out': { id: 16, sub: 37 },
  move: { id: 0, sub: 0 },
};

// drift picks the PowerPoint entrance whose name matches its travel, so the
// Animation pane reads sensibly: up = Float In (Ascend, 42), down = Float Down
// (Descend, 47), left / right = Fly In from the right (2/2) / left (2/8).
// The distance is PowerPoint's own formula syntax relative to the slide
// (#ppt_x-.25 = a quarter of the slide width); editing the effect in
// PowerPoint resets it to that preset's default distance.
const DRIFT_PRESET = { up: { id: 42, sub: 0 }, down: { id: 47, sub: 0 }, left: { id: 2, sub: 2 }, right: { id: 2, sub: 8 },
  'down-right':{id:2,sub:9}, 'down-left':{id:2,sub:3}, 'up-right':{id:2,sub:12}, 'up-left':{id:2,sub:6} };
const opposite = { left:'right', right:'left', up:'down', down:'up',
  'down-left':'up-right','down-right':'up-left','up-left':'down-right','up-right':'down-left' };
export function presetOf(it) {
  if (officeByKey.has(it.effect)) return officeByKey.get(it.effect);
  if (it.effect === 'drift-out') return DRIFT_PRESET[opposite[it.direction || 'up']];
  if (it.effect === 'drift') return DRIFT_PRESET[it.direction || 'up'];
  if (it.effect.startsWith('wipe-')) return PRESET[it.effect.replace(/-out$/, '')];
  return PRESET[it.effect];
}

// '#ppt_y' + offset as a fraction of the slide: +.033, -.25 (4 decimals).
function axis(name, frac) {
  if (!frac) return `#${name}`;
  const v = (+Math.abs(frac).toFixed(4)).toString().replace(/^0\./, '.');
  return `#${name}${frac < 0 ? '-' : '+'}${v}`;
}

// Office saves single-behaviour easing on the effect's timing node. Preserve that
// scope on re-export while keeping older Studio-created timelines compatible.
const EASE_XML = { decel: ' decel="100000"', linear: '', smooth: ' accel="50000" decel="50000"' };
const editableEase = it => EASE_XML[it.ease || 'decel'];
const nativeEase = it => it.nativeTrigger && ['move', 'scale', 'spin'].includes(it.effect) ? editableEase(it) : '';

function behaviours(effect, spid, dur, nextId, it = {}, size = { w: 1280, h: 720 }) {
  const tgt = it.textOnly || it.paragraph!==undefined
    ? `<p:tgtEl><p:spTgt spid="${spid}"><p:txEl><p:pRg st="${it.paragraph??0}" end="${it.paragraph??0}"/></p:txEl></p:spTgt></p:tgtEl>`
    : `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
  // move / scale / spin easing: decel = full ease-out, linear = none, smooth = PowerPoint default 50 / 50
  const ease = it.nativeTrigger ? '' : editableEase(it);
  const set = `<p:set><p:cBhvr><p:cTn id="${nextId()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
  // Travel and scale decelerate fully (decel=100 %), like the HTML ease-out.
  const anim = (attr, from, to) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${nextId()}" dur="${dur}"${editableEase(it)} fill="hold"/>${tgt}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
  const filter = (f, d = dur) => `<p:animEffect transition="in" filter="${f}"><p:cBhvr><p:cTn id="${nextId()}" dur="${d}"/>${tgt}</p:cBhvr></p:animEffect>`;
  const early = it.fullFade ? dur : Math.max(1, Math.round(dur * FADE_SHARE)); // opaque early, keep travelling
  switch (effect) {
    case 'fade': return set + filter('fade');
    case 'wipe-right': case 'wipe-left': case 'wipe-up': case 'wipe-down': return set + filter(PRESET[effect].filter);
    case 'rise': return set + filter('fade', early) + anim('ppt_x', '#ppt_x', '#ppt_x') + anim('ppt_y', '#ppt_y+.033', '#ppt_y');
    case 'settle': return set + anim('ppt_w', '#ppt_w*1.08', '#ppt_w') + anim('ppt_h', '#ppt_h*1.08', '#ppt_h') + filter('fade', early);
    case 'drift': {
      const { dx, dy } = driftOffset(it, size);
      return set + filter('fade', early) + anim('ppt_x', axis('ppt_x', dx / size.w), '#ppt_x') + anim('ppt_y', axis('ppt_y', dy / size.h), '#ppt_y');
    }
    case 'fly-right': return set + anim('ppt_x', '0-#ppt_w/2', '#ppt_x') + anim('ppt_y', '#ppt_y', '#ppt_y');
    case 'fly-left': return set + anim('ppt_x', '1+#ppt_w/2', '#ppt_x') + anim('ppt_y', '#ppt_y', '#ppt_y');
    case 'fly-down': return set + anim('ppt_x', '#ppt_x', '#ppt_x') + anim('ppt_y', '0-#ppt_h/2', '#ppt_y');
    case 'blink': return `<p:anim calcmode="discrete" valueType="str"><p:cBhvr><p:cTn id="${nextId()}" dur="${dur}" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="hidden"/></p:val></p:tav><p:tav tm="50000"><p:val><p:strVal val="visible"/></p:val></p:tav></p:tavLst></p:anim>`;
    case 'fly-up': return set + anim('ppt_x', '#ppt_x', '#ppt_x') + anim('ppt_y', '1+#ppt_h/2', '#ppt_y');
    case 'zoom': return set + anim('ppt_w', '0', '#ppt_w') + anim('ppt_h', '0', '#ppt_h') + filter('fade', early);
    // emphasis: no visibility set, the element is already on the slide
    case 'scale': { const by = Math.round((it.scale ?? 1.5) * 100000); return `<p:animScale><p:cBhvr><p:cTn id="${nextId()}" dur="${dur}"${ease} fill="hold"/>${tgt}</p:cBhvr><p:by x="${by}" y="${by}"/></p:animScale>`; }
    case 'spin': return `<p:animRot by="${Math.round((it.angle ?? 360) * 60000)}"><p:cBhvr><p:cTn id="${nextId()}" dur="${dur}"${ease} fill="hold"/>${tgt}<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>`;
    case 'wipe-right-out': case 'wipe-left-out': case 'wipe-down-out': case 'wipe-up-out':
    case 'drift-out': case 'fade-out': case 'split-out': {
      const name = effect === 'split-out' ? 'barn(outVertical)' : presetOf({ ...it, effect }).filter || 'fade';
      let tracks = '';
      if (effect === 'drift-out') {
        const { dx, dy } = driftOffset(it, size);
        tracks = anim('ppt_x', 'ppt_x', axis('ppt_x', -dx / size.w).slice(1))
          + anim('ppt_y', 'ppt_y', axis('ppt_y', -dy / size.h).slice(1));
      }
      return filter(name).replace('transition="in"', 'transition="out"') + tracks + `<p:set><p:cBhvr><p:cTn id="${nextId()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${Math.max(0, dur - 1)}"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="hidden"/></p:to></p:set>`;
    }
    case 'move': {
      const { dx, dy } = moveOffset(it);
      const fx = +(dx / size.w).toFixed(4), fy = +(dy / size.h).toFixed(4);
      // custom curve: slide-fraction M / L / C relative to the start (PowerPoint 自定义路径)
      let pathAttr = `path="M 0 0 L ${fx} ${fy} E" pathEditMode="relative" rAng="0" ptsTypes="AA"`;
      if (it.path) {
        const P = ([x, y]) => `${+(x / size.w).toFixed(it.nativeTrigger ? 8 : 4)} ${+(y / size.h).toFixed(it.nativeTrigger ? 8 : 4)}`;
        const d = motionSegments(it.path).map((s) => (s.k === 'L' ? `L ${P(s.pts[1])}` : `C ${P(s.pts[1])} ${P(s.pts[2])} ${P(s.pts[3])}`)).join(' ');
        pathAttr = `path="M 0 0 ${d} E" pathEditMode="relative" rAng="0"`;
      }
      return `<p:animMotion origin="layout" ${pathAttr}><p:cBhvr><p:cTn id="${nextId()}" dur="${dur}"${ease} fill="hold"/>${tgt}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr><p:rCtr x="0" y="0"/></p:animMotion>`;
    }
    default: throw new Error(`unknown motion effect ${effect}`);
  }
}

// MP4 / MOV length in ms from the movie header (mvhd), or null.
export function mp4Duration(buf) {
  const at = buf.indexOf('mvhd');
  if (at < 4 || at + 32 > buf.length) return null;
  const v = buf[at + 4];
  const [scale, dur] = v === 1 ? [buf.readUInt32BE(at + 24), Number(buf.readBigUInt64BE(at + 28))] : [buf.readUInt32BE(at + 16), buf.readUInt32BE(at + 20)];
  return scale ? Math.round((dur / scale) * 1000) : null;
}

/** 视频 开始: 自动 — playFrom(0) as the slide begins, plus the media node (循环, 静音). */
function mediaXml(media, nextId) {
  const play = media.filter(m=>!m.manual).map((m, i) => `<p:par><p:cTn id="${nextId()}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="${i === 0 ? 'afterEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${nextId()}" dur="${m.dur || 1}" fill="hold"/><p:tgtEl><p:spTgt spid="${m.spid}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`).join('');
  const nodes = (firstId) => media.map((m) => `<p:video><p:cMediaNode vol="80000"${m.muted ? ' mute="1"' : ''}><p:cTn id="${firstId()}"${m.loop ? ' repeatCount="indefinite"' : ''} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${m.spid}"/></p:tgtEl></p:cMediaNode></p:video>`).join('');
  const toggles = () => media.filter(m=>m.clickToggle).map(m=>{
    const a=nextId(),b=nextId(),c=nextId();
    const effect=officeXml({effect:'ppt-84',duration:1},{spid:m.spid,grpId:0,nextId,ctn:nextId(),node:'clickEffect',delay:0});
    return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${a}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="${m.spid}"/></p:tgtEl></p:cond></p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst><p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${c}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effect}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:seq>`;
  }).join('');
  return { play, nodes, toggles };
}

export function timingXml(groups, shapeOf, size, media = []) {
  let id = 2;
  const nextId = () => ++id;
  const used = [];
  const builds = new Map();
  const spidOf = (it) => (it.groupShape || shapeOf(it.id))?.id;
  // videos start with the slide: their play commands lead the first automatic group
  const mx = media.length ? mediaXml(media, nextId) : null;
  let mediaPending = Boolean(mx?.play);
  const work = mediaPending && (!groups.length || groups[0].click) ? [{ click: false, items: [], media: true }, ...groups] : groups;
  const interactive = new Map(), paragraphs = new Map();
  const groupXml = work.map((g, gi) => {
    const clickShape = g.clickTarget && shapeOf(g.clickTarget);
    if(g.clickTarget && !clickShape) return '';
    const items = g.items.filter((it) => !it.unbound && spidOf(it));
    const lead = gi === 0 && !g.clickTarget && mediaPending ? (mediaPending = false, mx.play) : '';
    if (!items.length && !lead) return '';
    const outer = nextId();
    // Imported After Previous effects keep their own native parallel block.
    // Legacy Studio timelines already use absolute delays within a single block.
    const blocks = [];
    let anchor = 0, end = 0, inner = nextId(), effects = lead;
    const seal = () => {
      blocks.push(`<p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="${Math.round(anchor)}"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par>`);
    };
    for (const [i, it] of items.entries()) {
      if (i && it.nativeTrigger === 'after') {
        seal();
        anchor = end;
        inner = nextId();
        effects = '';
      }
      const shape = it.groupShape || shapeOf(it.id), spid = shape.id;
      // PowerPoint uses a distinct build group for each effect on the same object.
      // Reusing grpId 0 can hide a later effect in the Animation Pane.
      let grpId = builds.get(spid) ?? 0;
      if (it.paragraph!==undefined && paragraphs.has(spid)) grpId=paragraphs.get(spid);
      else {
        builds.set(spid, grpId+1);
        if (it.paragraph!==undefined) paragraphs.set(spid,grpId);
        used.push({...shape,grpId,textOnly:it.textOnly,paragraph:it.paragraph!==undefined});
      }
      const p = presetOf(it);
      const node = effects ? 'withEffect' : i === 0 && g.click ? 'clickEffect' : 'afterEffect';
      const ctn = nextId();
      if (officeByKey.has(it.effect)) effects += officeXml(it,{spid,grpId,nextId,ctn,node,delay:it.start-anchor});
      else effects += `<p:par><p:cTn id="${ctn}" presetID="${p.id}" presetClass="${motionClass(it.effect)}" presetSubtype="${p.sub}"${it.repeat === 'loop' ? ' repeatCount="indefinite"' : Number.isInteger(it.repeat) ? ` repeatCount="${it.repeat * 1000}"` : ''}${it.autoReverse ? ' autoRev="1"' : ''}${nativeEase(it)} fill="hold" grpId="${grpId}" nodeType="${node}"><p:stCondLst><p:cond delay="${Math.round(it.start - anchor)}"/></p:stCondLst><p:childTnLst>${behaviours(it.effect, spid, Math.round(it.duration), nextId, it, size)}</p:childTnLst></p:cTn></p:par>`;
      end = Math.max(end, it.start + (it.span ?? it.duration));
    }
    seal();
    // The first non-click group starts with the slide; click groups wait.
    if (clickShape) {
      if (!interactive.has(clickShape.id)) interactive.set(clickShape.id,[]);
      const list=interactive.get(clickShape.id);
      list.push(`<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="${list.length?'indefinite':0}"/></p:stCondLst><p:childTnLst>${blocks.join('')}</p:childTnLst></p:cTn></p:par>`);
      return '';
    }
    const start = g.click || gi > 0 ? '<p:cond delay="indefinite"/>' : '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>';
    return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst>${start}</p:stCondLst><p:childTnLst>${blocks.join('')}</p:childTnLst></p:cTn></p:par>`;
  }).join('');
  if (!used.length && !mx) return '';
  const bld = used.map((s) => {
    if (s.textOnly) return '';
    if (s.paragraph) return `<p:bldP spid="${s.id}" grpId="${s.grpId}" build="p"/>`;
    if (s.kind === 'sp') return `<p:bldP spid="${s.id}" grpId="${s.grpId}" animBg="1"/>`;
    if (s.kind === 'chart') return `<p:bldGraphic spid="${s.id}" grpId="${s.grpId}"><p:bldAsOne/></p:bldGraphic>`;
    return '';
  }).join('');
  const triggers=[...interactive].map(([target,blocks])=>{
    const cond=`<p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="${target}"/></p:tgtEl></p:cond>`;
    return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${nextId()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst>${cond}</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst>${blocks.join('')}</p:childTnLst></p:cTn><p:nextCondLst>${cond}</p:nextCondLst></p:seq>`;
  }).join('');
  const main = groupXml ? `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${groupXml}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>` : '';
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${main}${triggers}${mx ? mx.toggles() + mx.nodes(nextId) : ''}</p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ''}</p:timing>`;
}

// Object name (= element id) -> {id, kind} for every animatable top-level object.
export function shapeIndex(xml) {
  const out = new Map();
  const re = /<p:(sp|pic|graphicFrame)\b[^>]*>\s*<p:nv(?:Sp|Pic|GraphicFrame)Pr>\s*<p:cNvPr id="(\d+)" name="([^"]+)"/g;
  for (const m of xml.matchAll(re)) {
    let kind = m[1];
    if (kind === 'graphicFrame') {
      const end = xml.indexOf('</p:graphicFrame>', m.index);
      kind = xml.slice(m.index, end).includes('/chart"') ? 'chart' : 'table';
    }
    out.set(m[3], { id: m[2], kind });
  }
  return out;
}

// PptxGenJS numbers table and chart frames with its own counter, so a frame
// can share a cNvPr id with a shape on the same slide (invalid OOXML, and an
// animation target would be ambiguous). Give every later duplicate a fresh id.
export function uniqueShapeIds(xml) {
  const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => Number(m[1]));
  let next = Math.max(1, ...ids) + 1;
  const seen = new Set();
  let fixed = 0;
  const out = xml.replace(/<p:cNvPr id="(\d+)"/g, (m, id) => {
    if (!seen.has(id)) { seen.add(id); return m; }
    fixed++;
    return `<p:cNvPr id="${next++}"`;
  });
  return { xml: out, fixed };
}

/** Fix duplicate shape ids and inject native animations; returns {buffer, report}. */
// Rebuild a native group for imported group effects. The child space
// equals slide space, so flattening the source transform is reversible.
function groupMotionTargets(xml, groups, shapeOf) {
  const byLeader = new Map();
  let next = 1;
  for (const m of xml.matchAll(/<p:cNvPr\b[^>]*\bid="(\d+)"/g)) next = Math.max(next, Number(m[1]) + 1);
  for (const g of groups) for (const it of g.items) {
    if (!it.members || it.members.length < 2) continue;
    const key = it.members.join('|');
    if (byLeader.has(key)) { it.groupShape = byLeader.get(key); continue; }
    const ids = new Set(it.members.map(id => shapeOf(id)?.id));
    const objects = [...xml.matchAll(/<p:(sp|pic|graphicFrame)\b[^>]*>[\s\S]*?<\/p:\1>/g)]
      .filter(m => ids.has(/<p:cNvPr id="(\d+)"/.exec(m[0])?.[1]));
    const start = objects[0]?.index, last = objects.at(-1);
    if (ids.has(undefined) || objects.length !== it.members.length ||
        objects.some((m, i) => i && xml.slice(objects[i-1].index + objects[i-1][0].length, m.index).trim())) {
      // Never pull unrelated shapes across the z order.
      it.unbound = true;
      continue;
    }
    const group = { id: String(next++), kind: 'grpSp' };
    byLeader.set(key, group);
    it.groupShape = group;
    const emu = n => Math.round(n * 9525);
    const { x, y, w, h } = it.bounds;
    const off = `x="${emu(x)}" y="${emu(y)}"`, ext = `cx="${Math.max(1,emu(w))}" cy="${Math.max(1,emu(h))}"`;
    const header = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${group.id}" name="Group ${group.id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off ${off}/><a:ext ${ext}/><a:chOff ${off}/><a:chExt ${ext}/></a:xfrm></p:grpSpPr>`;
    const end = last.index + last[0].length;
    xml = xml.slice(0, start) + header + xml.slice(start, end) + '</p:grpSp>' + xml.slice(end);
  }
  return xml;
}

// PptxGenJS emits blank notes pages even without addNotes(). Remove the
// parts and stale relationships, keeping p:notesSz required by PresentationML.
async function omitSpeakerNotes(zip) {
  zip.remove('ppt/notesSlides/');
  zip.remove('ppt/notesMasters/');
  for(const name of Object.keys(zip.files)){
    if(!/^(?:\[Content_Types\]\.xml|docProps\/app\.xml|ppt\/presentation\.xml|ppt\/(?:slides\/)?_rels\/[^/]+\.rels)$/.test(name))continue;
    const xml=await zip.file(name).async('string');
    const clean=xml.replace(/<Override\b[^>]*PartName="\/ppt\/notes(?:Slides|Masters)\/[^"]+"[^>]*\/>/g,'')
      .replace(/<Relationship\b[^>]*Type="[^"]+\/notes(?:Slide|Master)"[^>]*\/>/g,'')
      .replace(/<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/g,'')
      .replace(/<Notes>\d+<\/Notes>/g,'<Notes>0</Notes>');
    if(clean!==xml)zip.file(name,clean);
  }
}

// The same source can occur on many slides, as background and foreground,
// or in successive Morph frames. Share bytes, keeping every picture ID,
// crop, relationship ID, and motion target independent.
export async function sharePictureParts(zip) {
  const known=new Map(),aliases=new Map();
  const entries=Object.keys(zip.files);
  // PptxGenJS names backgrounds Slide-N-image-M.png even for JPEGs.
  // Prefer the ordinary picture part with the correct extension when present.
  const media=entries.filter(n=>/^ppt\/media\/(?:Slide-\d+-)?image-[\w.-]+\.(png|jpe?g|gif|webp)$/i.test(n));
  media.sort((a,b)=>Number(a.includes('/Slide-'))-Number(b.includes('/Slide-')));
  for(const name of media){
    const part=zip.file(name);
    const key=createHash('sha256').update(await part.async('nodebuffer')).digest('hex');
    if(known.has(key))aliases.set(name.slice(4),known.get(key));
    else known.set(key,name.slice(4));
  }
  if(!aliases.size)return;
  for(const name of entries.filter(n=>n.endsWith('.rels'))){
    const xml=await zip.file(name).async('string');
    const next=xml.replace(/Target="((?:\.\.\/)+|\/ppt\/)(media\/(?:Slide-\d+-)?image-[\w.-]+)"/g,(raw,prefix,old)=>
      aliases.has(old)?`Target="${prefix}${aliases.get(old)}"`:raw);
    if(xml!==next)zip.file(name,next);
  }
  for(const old of aliases.keys())zip.remove('ppt/'+old);
}

// One media part per unique texture. Relationship ids are local to each slide.
async function bindTextPictures(zip, slides, resolve) {
  const bySlide=new Map(),textures=new Map();
  for(const [i,slide] of slides.entries()){
    const refs=new Map();
    for(const {textFill:f} of slide.elements){
      if(f?.type!=='picture'||refs.has(f.src))continue;
      if(!textures.has(f.src)){
        const file=resolve?.(f.src);
        if(!file)throw Error('缺少文字填充图片 '+f.src);
        const data=fs.readFileSync(file);
        const ext=/\.png$/i.test(f.src)?'png':'jpeg';
        const name='image-type-'+createHash('sha256').update(data).digest('hex')+'.'+ext;
        textures.set(f.src,name);
        zip.file('ppt/media/'+name,data,{compression:'STORE'});
        const types='[Content_Types].xml',content=await zip.file(types).async('string');
        if(!content.includes('Extension="'+ext+'"')) zip.file(types,content.replace('</Types>',
          '<Default Extension="'+ext+'" ContentType="image/'+ext+'"/></Types>'));
      }
      refs.set(f.src,'rTypePicture'+(refs.size+1));
    }
    if(!refs.size)continue;
    const rel='ppt/slides/_rels/slide'+(i+1)+'.xml.rels';
    const old=await zip.file(rel).async('string');
    const extra=[...refs].map(([src,id])=>'<Relationship Id="'+id+
      '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/'+textures.get(src)+'"/>').join('');
    zip.file(rel,old.replace('</Relationships>',extra+'</Relationships>'));
    bySlide.set(i,refs);
  }
  return bySlide;
}

export async function addMotion(buffer, deck, { bgSizes, resolveAsset, workspaceFonts, asPackage=false } = {}) {
  const report = { animated: [], skipped: [], fixedIds: 0, effects: { native: [], skipped: [], transitions: [] } };
  const zip = buffer instanceof JSZip?buffer:await JSZip.loadAsync(buffer);
  await omitSpeakerNotes(zip);
  const pictures=await bindTextPictures(zip,deck.slides,resolveAsset);
  await sharePictureParts(zip);
  report.embeddedFonts = await embedTypefaces(zip, deck, workspaceFonts);
  const slides = linkedMorphSlides(deck.slides);
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const file = `ppt/slides/slide${i + 1}.xml`;
    const u = uniqueShapeIds(await zip.file(file).async('string'));
    let xml = u.xml;
    report.fixedIds += u.fixed;
    const names = objectNames(slide);
    xml = applyEffects(xml, slide, names, report.effects, pictures.get(i));
    if (bgSizes?.get(slide.id)) xml = coverBackground(xml, bgSizes.get(slide.id), (deck.size?.w || 1280) / (deck.size?.h || 720));
    if (slide.elements.some(e=>e.model3d)) {
      const index = shapeIndex(xml);
      xml = await restoreModels(zip,xml,slide,i+1,id=>index.get(names.get(id)),resolveAsset);
    }
    zip.file(file, xml);
    const groups = schedule(slide, { preserveImportedTiming: true });
    const videos = slide.elements.filter((e) => e.type === 'video');
    if (!groups.length && !videos.length) continue;
    const shapes = shapeIndex(xml);
    const shapeOf = (id) => shapes.get(names.get(id) ?? id);
    xml = groupMotionTargets(xml, groups, shapeOf);
    const media = videos.filter((v) => shapeOf(v.id)).map((v) => {
      const f = resolveAsset?.(v.src);
      let dur = null;
      try { if (f) dur = mp4Duration(fs.readFileSync(f)); } catch { /* unknown length */ }
      const manual = groups.some(g=>g.items.some(it=>it.id===v.id && officeByKey.get(it.effect)?.kind==='mediacall'));
      (report.media ||= []).push({ slide: slide.id, element: v.id, autoplay: !manual, loop: Boolean(v.loop), muted: v.muted !== false, ms: dur });
      return { spid: shapeOf(v.id).id, manual, clickToggle:v.clickToggle, loop: Boolean(v.loop), muted: v.muted !== false, dur };
    });
    for (const g of groups) for (const it of g.items) {
      const s = !it.unbound && (!g.clickTarget || shapeOf(g.clickTarget)) && (it.groupShape || shapeOf(it.id));
      (s ? report.animated : report.skipped).push({ slide: slide.id, element: it.id, effect: it.effect, ...(it.path ? { path: true } : it.effect === 'drift' || it.effect === 'move' ? { direction: it.direction, distance: it.distance } : {}), ...(s ? { object: s.kind } : {}) });
    }
    const timing = timingXml(groups, shapeOf, deck.size || { w: 1280, h: 720 }, media);
    if (!timing) continue;
    xml = xml.replace(/<p:timing\b[\s\S]*?<\/p:timing>/, '');
    // p:sld order: cSld, clrMapOvr, transition, timing
    xml = xml.replace('</p:sld>', `${timing}</p:sld>`);
    zip.file(file, xml);
  }
  if(asPackage)return {zip,report};
  return {buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),report};
}
