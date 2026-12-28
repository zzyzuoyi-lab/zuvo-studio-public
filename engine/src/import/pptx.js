// PPTX -> editable deck slides (ADR-008).
//
// Reads a PowerPoint file and rebuilds every slide from the deck model's own
// element types (text, shape, image, line, table, chart), so an imported deck
// is edited exactly like one made in the Studio. Nothing is rasterised.
//
// What is resolved: slide size (letterboxed onto the 1280x720 stage), layout
// and master placeholders (position, text styles), theme colours and fonts,
// shape styles, groups (flattened, kept as a group), backgrounds, master /
// layout decorations (copied onto each slide, locked), tables, native charts
// (from the cached values), pictures, notes, slide titles, supported native
// object effects and fade/push/morph transitions. Unsupported effects and
// unresolved targets are reported with their source page and object.
//
// Pure: parsePptx() reads the file and returns slides plus the media they use.
// The store turns media into project assets and applies the slides as ops.

import JSZip from 'jszip';
import { parseFace } from '../../studio/fonts.js';
import { MEMORY_NS, MEMORY_MAX_BYTES, checkMemory, slideFingerprint } from '../runtime/lineage.js';
import {styleFields,chartProblem} from '../../studio/chart-model.js';
import { ooxml } from '../runtime/extract.js';
import { SLIDE_W, SLIDE_H, SHAPES, CHART_TYPES } from '../runtime/deck.js';
import { presetPath, custGeomPath, flipPath, hasPreset, STROKE_ONLY } from './geometry.js';
import { captureModel, glbSafe, validModel } from '../export/model3d.js';
import { transitionSpec } from '../../studio/office-transitions.js';
import { animationSummary, readSlideMotions, shapeID } from './motion.js';
import { METAFILE_LIMITS, metafilePreview } from './metafile.js';

const { local, kids, kid, walk, find, findAll, attr, zipXml, relsOf } = ooxml;

export const IMPORT_VERSION = 1;
const MB = 1024 * 1024;
const EMU_PX = 9525; // 914400 EMU per inch / 96 px per inch

export function importLimits(env = process.env) {
  const n = (k, d) => { const v = Number(env[k]); return Number.isFinite(v) && v > 0 ? v : d; };
  return { file_bytes: n('ZPPT_IMPORT_MAX_MB', 300) * MB, max_slides: n('ZPPT_IMPORT_MAX_SLIDES', 600), max_entries: 20000, part_bytes: 40 * MB, media_bytes: 400 * MB };
}

export class ImportError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// ------------------------------------------------------------------ report
class Report {
  constructor() { this.notes = new Map(); this.counts = { slides: 0, elements: 0, images: 0, tables: 0, charts: 0, groups: 0, inherited: 0 }; }
  note(slide, message) {
    const n = this.notes.get(message) || { message, slides: new Set(), count: 0 };
    n.count += 1;
    if (slide) n.slides.add(slide);
    this.notes.set(message, n);
  }
  toJSON() {
    return { ...this.counts, notes: [...this.notes.values()].map((n) => ({ message: n.message, count: n.count, slides: [...n.slides].sort((a, b) => a - b) })) };
  }
}

// ------------------------------------------------------------------ small helpers
const r1 = (v) => Math.round(v * 10) / 10;
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const fraction = (v, fallback = 0) => typeof v === 'string' && v.endsWith('%')
  ? num(v.slice(0,-1), fallback * 100) / 100 : num(v, fallback * 100000) / 100000;
const unit = v => Math.min(1, Math.max(0, v));
const truthy = (v) => v === '1' || v === 'true' || v === 'on';
const off = v => v === '0' || v === 'false' || v === 'off';
const rattr = (el, name) => { if (!el) return undefined; for (const [k, v] of Object.entries(el.attrs)) if (k.includes(':') && local(k) === name) return v; return undefined; };
const CJK = /[㐀-鿿豈-﫿　-〿＀-￯]/;

// ------------------------------------------------------------------ colours
const PRESET = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', darkGray: 'A9A9A9', lightGray: 'D3D3D3', orange: 'FFA500', navy: '000080' };
function hexToRgb(h) { return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function rgbToHex(rgb) { return rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb([h, s, l]) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

// A colour choice element (srgbClr / schemeClr / sysClr / prstClr / scrgbClr / hslClr)
// with its modifiers -> {hex, alpha}. `phClr` comes from a style reference.
function colorChoice(c, ctx, phClr) {
  if (!c) return null;
  const n = local(c.name);
  let hex = null;
  if (n === 'srgbClr') hex = (attr(c, 'val') || '').toUpperCase();
  else if (n === 'sysClr') hex = (attr(c, 'lastClr') || (attr(c, 'val') === 'window' ? 'FFFFFF' : '000000')).toUpperCase();
  else if (n === 'prstClr') hex = PRESET[attr(c, 'val')];
  else if (n === 'scrgbClr') hex = rgbToHex(['r', 'g', 'b'].map(k => {
    const v=unit(fraction(attr(c, k)));
    return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055);
  }));
  else if (n === 'hslClr') hex = rgbToHex(hslToRgb([num(attr(c, 'hue')) / 21600000, unit(fraction(attr(c, 'sat'))), unit(fraction(attr(c, 'lum')))]));
  else if (n === 'schemeClr') {
    const v = attr(c, 'val');
    if (v === 'phClr') hex = phClr || null;
    else hex = ctx.scheme(v);
  }
  if (!hex || !/^[0-9A-F]{6}$/.test(hex)) return null;
  let rgb = hexToRgb(hex), alpha = 1;
  for (const m of c.children || []) {
    if (!m.name) continue;
    const v = fraction(attr(m, 'val'));
    switch (local(m.name)) {
      case 'alpha': alpha = unit(v); break;
      case 'alphaMod': alpha = unit(alpha * v); break;
      case 'alphaOff': alpha = unit(alpha + v); break;
      case 'lumMod': { const hsl = rgbToHsl(rgb); hsl[2] *= v; rgb = hslToRgb(hsl); break; }
      case 'lumOff': { const hsl = rgbToHsl(rgb); hsl[2] = Math.min(1, Math.max(0, hsl[2] + v)); rgb = hslToRgb(hsl); break; }
      case 'tint': rgb = rgb.map((x) => 255 - (255 - x) * v); break;
      case 'shade': rgb = rgb.map((x) => x * v); break;
      case 'satMod': { const hsl = rgbToHsl(rgb); hsl[1] = Math.min(1, hsl[1] * v); rgb = hslToRgb(hsl); break; }
      default: break;
    }
  }
  return { hex: rgbToHex(rgb), alpha: Math.round(alpha * 100000) / 100000 };
}
const COLOR_TAGS = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr']);
const firstColor = (el) => (el?.children || []).find((c) => c.name && COLOR_TAGS.has(local(c.name))) || null;

// A fill-bearing parent (spPr, bgPr, tcPr, rPr ...) -> {kind:'none'|'solid'|'image', hex?, alpha?, media?}
function fillOf(parent, ctx, slideNo, rels, { keepGradient = false } = {}) {
  if (!parent) return null;
  for (const c of parent.children || []) {
    if (!c.name) continue;
    switch (local(c.name)) {
      case 'noFill': return { kind: 'none' };
      case 'solidFill': {
        const col = colorChoice(firstColor(c), ctx);
        if (!col) ctx.report.note(slideNo, '纯色填充无法解析，已使用继承颜色或无填充');
        return col ? { kind: 'solid', ...col } : null;
      }
      case 'gradFill': {
        const stops = findAll(c, 'gs').sort((a, b) => fraction(attr(a, 'pos')) - fraction(attr(b, 'pos')));
        const col = stops.length ? colorChoice(firstColor(stops[0]), ctx) : null;
        const gradient = keepGradient ? gradientOf(c, stops, ctx) : null;
        if (!gradient) ctx.report.note(slideNo, '渐变填充改成了渐变的第一个颜色');
        return col ? { kind: 'solid', ...col, ...(gradient ? { gradient } : {}) } : null;
      }
      case 'pattFill': {
        const col = colorChoice(firstColor(kid(c, 'fgClr')), ctx);
        const bg = colorChoice(firstColor(kid(c, 'bgClr')), ctx);
        const preset = attr(c, 'prst');
        if (col && bg && /^pct(5|10|20|25|30|40|50|60|70|75|80|90)$/.test(preset))
          return { kind: 'solid', ...col, pattern: { preset, background: bg.hex } };
        ctx.report.note(slideNo, '图案填充改成了纯色');
        return col ? { kind: 'solid', ...col } : null;
      }
      case 'blipFill': {
        const media = blipMedia(c, rels, ctx, slideNo);
        return media ? { kind: 'image', media, source: c } : null;
      }
      case 'grpFill': return { kind: 'group' };
      default: break;
    }
  }
  return null;
}
// <a:gradFill> -> deck gradient {type, angle, stops}; null when it cannot be kept (2..10 stops).
function gradientOf(g, stops, ctx) {
  if (stops.length < 2 || stops.length > 10) return null;
  const out = [];
  for (const st of stops) {
    const col = colorChoice(firstColor(st), ctx);
    if (!col) return null;
    out.push({color:col.hex,pos:unit(fraction(attr(st,'pos'))),...(col.alpha < 1 ? {opacity:col.alpha} : {})});
  }
  const path = kid(g, 'path');
  if (path) return { type: 'radial', stops: out };
  const lin = kid(g, 'lin');
  return { type: 'linear', angle: Math.round(num(attr(lin, 'ang'), 5400000) / 60000) % 360, stops: out };
}
// spPr <a:effectLst><a:outerShdw> -> deck shadow (px at deck scale `k`).
function shadowOf(spPr, ctx, k) {
  const sh = find(kid(spPr, 'effectLst'), 'outerShdw');
  if (!sh) return null;
  const col = colorChoice(firstColor(sh), ctx) || { hex: '000000', alpha: 0.4 };
  const size = num(attr(sh, 'sx'), 100000) / 100000;
  const px = key => {
    const v = r1(num(attr(sh, key)) * k / EMU_PX);
    if (v < 0 || v > 200) ctx.report.note(ctx.slideNo,'阴影尺寸超出支持范围，已限制在 0–200 像素');
    return Math.min(200, Math.max(0,v));
  };
  return {
    color: col.hex, opacity: col.alpha,
    blur: px('blurRad'), distance: px('dist'),
    angle: Math.round(num(attr(sh, 'dir')) / 60000) % 360, size: Math.min(2, Math.max(0.5, Math.round(size * 100) / 100)),
  };
}
// <a:effectLst><a:softEdge rad> -> softEdge px (柔化边缘)
function softEdgeOf(spPr, k) {
  const se = find(kid(spPr, 'effectLst'), 'softEdge');
  if (!se) return {};
  const px = Math.round((num(attr(se, 'rad')) / 9525) * k);
  return px >= 1 ? { softEdge: Math.min(134, px) } : {};
}
// `!!key` object names pair elements across slides for Morph (平滑).
const MORPH_NAME = /^!!([A-Za-z][A-Za-z0-9_-]{0,63})$/;
// 动作 → 超链接到幻灯片: the target slide part, resolved to a slide index after all slides are read
function linkOf(cNvPr, rels) {
  const hover = kid(cNvPr, 'hlinkHover');
  const h = hover && attr(hover, 'action') === 'ppaction://hlinksldjump' ? hover : kid(cNvPr, 'hlinkClick');
  if (!h || attr(h, 'action') !== 'ppaction://hlinksldjump') return {};
  const target = rels[rattr(h, 'id')]?.target;
  return target ? { _linkPart: target, ...(h === hover ? { _linkHover: true } : {}) } : {};
}
// <a:scene3d><a:camera><a:rot lat lon/> -> rot3d {x: X 旋转 (lon), y: Y 旋转 (lat), perspective: 视角}
function rot3dOf(spPr) {
  const cam = find(kid(spPr, 'scene3d'), 'camera');
  const rot = cam && kid(cam, 'rot');
  if (!rot) return {};
  const deg = (v) => { const d = Math.round(num(v, 0) / 600) / 100; return d > 180 ? Math.round((d - 360) * 100) / 100 : d; };
  const r = { x: deg(attr(rot, 'lon')), y: deg(attr(rot, 'lat')) };
  if (!r.x && !r.y) return {};
  if (String(attr(cam, 'prst') || '').startsWith('perspective')) r.perspective = Math.min(120, Math.max(1, Math.round(num(attr(cam, 'fov'), 2700000) / 60000)));
  return { rot3d: r };
}
function nameAndMorph(name) {
  const m = name && MORPH_NAME.exec(name);
  return m ? { morph: m[1] } : name ? { name } : {};
}
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
const VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'mov']);
function blipMedia(blipFill, rels, ctx, slideNo) {
  const blip = kid(blipFill, 'blip');
  if (!blip) return null;
  const embed = rattr(blip, 'embed');
  if (!embed) { if (rattr(blip, 'link')) ctx.report.note(slideNo, '链接到外部文件的图片没有导入'); return null; }
  return imageMedia(rels[embed]?.target,ctx,slideNo);
}

// Both ordinary pictures and static OLE previews pass relationship
// targets here. Virtual names can never replace a real part in the archive.
function imageMedia(target,ctx,slideNo) {
  if (!target || !ctx.zip.file(target)) { ctx.report.note(slideNo, '有图片在文件里找不到，已跳过'); return null; }
  const ext = target.split('.').pop().toLowerCase();
  if (ext==='wmf'||ext==='emf') {
    let entry=ctx.vectors.get(target);
    if (!entry) {
      if (ctx.vectors.size>=METAFILE_LIMITS.files) {
        ctx.report.note(slideNo,'本稿矢量预览数量超限，已跳过后续预览');
        return null;
      }
      let name;
      do {name='ppt/media/zuvo-metafile-'+(++ctx.vectorIndex)+'.svg';} while(ctx.zip.file(name));
      entry={name,target,kind:ext,slides:new Set()};
      ctx.vectors.set(target,entry);
      ctx.virtual.set(name,entry);
      ctx.media.add(name);
    }
    entry.slides.add(slideNo);
    return entry.name;
  }
  if (!IMAGE_EXT.has(ext)) {
    ctx.report.note(slideNo, `${ext.toUpperCase()} 格式的图片浏览器不能显示，没有导入（可在 PowerPoint 里另存为 PNG 后再导入）`);
    return null;
  }
  ctx.media.add(target);
  return target;
}

// Limit inflation as well as parsed records. A ZIP header's advertised size
// alone is not a memory bound for a malformed compressed entry.
function vectorBytes(file,max,deadline,signal){
  return new Promise((resolve,reject)=>{
    const stream=file.internalStream('nodebuffer'),chunks=[];
    let size=0;
    stream.on('data',chunk=>{
      size+=chunk.length;
      if(size>max||performance.now()>deadline||signal?.aborted) {
        stream.pause();
        reject(new Error('预览超过限制'));
      } else chunks.push(chunk);
    }).on('error',reject).on('end',()=>resolve(Buffer.concat(chunks,size))).resume();
  });
}

// ------------------------------------------------------------------ geometry
function xfrmOf(el) {
  const holder = kid(el, 'spPr') || kid(el, 'grpSpPr');
  const x = kid(holder, 'xfrm') || kid(el, 'xfrm');
  if (!x) return null;
  const off = kid(x, 'off'), ext = kid(x, 'ext');
  if (!off || !ext) return null;
  const out = { x: num(attr(off, 'x')), y: num(attr(off, 'y')), cx: num(attr(ext, 'cx')), cy: num(attr(ext, 'cy')), rot: num(attr(x, 'rot')) / 60000, flipH: truthy(attr(x, 'flipH')), flipV: truthy(attr(x, 'flipV')) };
  const chOff = kid(x, 'chOff'), chExt = kid(x, 'chExt');
  if (chOff && chExt) Object.assign(out, { chx: num(attr(chOff, 'x')), chy: num(attr(chOff, 'y')), chcx: num(attr(chExt, 'cx')), chcy: num(attr(chExt, 'cy')) });
  return out;
}
// Transform: stage = a * emu + b, per axis.
function box(xf, tf) {
  const out = { x: r1(tf.ax * xf.x + tf.bx), y: r1(tf.ay * xf.y + tf.by), w: r1(Math.max(0, tf.ax * xf.cx)), h: r1(Math.max(0, tf.ay * xf.cy)) };
  const rot = ((xf.rot % 360) + 360) % 360;
  if (rot) out.rot = r1(rot);
  return out;
}
function childTransform(tf, xf) {
  if (xf.chcx === undefined) return tf;
  const kx = xf.chcx ? xf.cx / xf.chcx : 1, ky = xf.chcy ? xf.cy / xf.chcy : 1;
  return { ...tf, ax: tf.ax * kx, bx: tf.ax * (xf.x - xf.chx * kx) + tf.bx, ay: tf.ay * ky, by: tf.ay * (xf.y - xf.chy * ky) + tf.by };
}

// ------------------------------------------------------------------ placeholders & text styles
function phOf(el) {
  const nv = kid(el, 'nvSpPr') || kid(el, 'nvPicPr') || kid(el, 'nvGraphicFramePr') || kid(el, 'nvCxnSpPr');
  const ph = find(nv, 'ph');
  if (!ph) return null;
  const type = attr(ph, 'type');
  return { type: type || 'obj', idx: attr(ph, 'idx'), explicit: !!type };
}
const phFamily = (t) => (t === 'ctrTitle' || t === 'title' ? 'title' : ['body', 'obj', 'subTitle'].includes(t) ? 'body' : t);
function findPh(tree, ph, { master = false } = {}) {
  if (!tree || !ph) return null;
  const cands = [...walk(tree)].filter((e) => ['sp', 'pic', 'graphicFrame'].includes(local(e.name)) && phOf(e));
  if (!master && ph.idx !== undefined) { const byIdx = cands.find((e) => phOf(e).idx === ph.idx); if (byIdx) return byIdx; }
  if (!master && !ph.explicit && ph.idx === undefined) {
    const first = cands.find(e => (phOf(e).idx ?? '0') === '0');
    if (first) return first;
  }
  return cands.find((e) => phOf(e).type === ph.type) || cands.find((e) => phFamily(phOf(e).type) === phFamily(ph.type)) || null;
}

function placeholderChain(el, env) {
  const source = phOf(el);
  const layout = source && !env.inherited ? findPh(env.layoutTree,source) : null;
  // The slide often stores just idx. Its layout supplies the actual
  // placeholder family used to find the right master style and position.
  const ph = layout && !source.explicit ? phOf(layout) : source;
  const master = ph && !env.inherited ? findPh(env.masterTree,ph,{master:true}) : null;
  return { ph, master, chain:[el,layout,master].filter(Boolean) };
}

function fontPixels(points, scale, ctx) {
  const px = r1(points * scale * 4 / 3);
  if (px < 4 || px > 400) ctx.report.note(ctx.slideNo, '字号经页面和文本框缩放后超出范围，已限制在 4–400 像素');
  return Math.max(4,Math.min(400,px));
}

function mergeRPr(out, rPr, ctx) {
  if (!rPr) return out;
  const spc = attr(rPr,'spc'); if (spc !== undefined) out.letterSpacing = num(spc)/75;
  const sz = attr(rPr, 'sz');
  if (sz !== undefined) {
    if (num(sz)>0) out.sz = num(sz)/100;
    else ctx.report.note(ctx.slideNo, '无效的字号已改用继承字号或默认字号');
  }
  const b = attr(rPr, 'b'); if (b !== undefined) out.b = truthy(b);
  const i = attr(rPr, 'i'); if (i !== undefined) out.i = truthy(i);
  const u = attr(rPr, 'u'); if (u !== undefined) out.u = u !== 'none';
  for (const c of rPr.children || []) {
    if (!c.name) continue;
    const n = local(c.name);
    if (n === 'solidFill') {
      const col = colorChoice(firstColor(c), ctx);
      if (!col) { ctx.report.note(ctx.slideNo,'文字颜色无法解析，已使用继承颜色或主题文字色'); continue; }
      delete out.textFill;
      out.color = col.hex;
      if (col.alpha === 0) out.textFill='none';
      else if (col.alpha < 1) out.textFill={type:'linear',angle:0,
        stops:[0,1].map(pos=>({pos,color:col.hex,opacity:col.alpha}))};
    }
    else if (n === 'gradFill') {
      const stops = findAll(c, 'gs');
      const gradient = gradientOf(c, stops, ctx);
      if (gradient) out.textFill = gradient;
      else { delete out.textFill; ctx.report.note(ctx.slideNo,'文字渐变不支持，改用首个可用颜色'); }
      const col = stops[0] && colorChoice(firstColor(stops[0]),ctx);
      if (col) out.color = col.hex;
    } else if (n === 'pattFill' && attr(c,'prst')==='dkHorz' && attr(find(kid(c,'bgClr'),'alpha'),'val')==='0') {
      const col=colorChoice(firstColor(kid(c,'fgClr')),ctx);
      if(col){out.textFill={type:'stripes',color:col.hex};out.color=col.hex;}
    } else if(n==='blipFill' && ctx.textRels){
      const media=blipMedia(c,ctx.textRels,ctx,ctx.slideNo);
      if(media&&/\.(png|jpe?g)$/i.test(media)){
        const f={type:'picture',media};
        const sr=kid(c,'srcRect');
        if(sr){
          const crop=Object.fromEntries(['l','t','r','b'].map(k=>[k,Math.max(0,num(attr(sr,k),0)/100000)]));
          if(crop.l+crop.r<=.995&&crop.t+crop.b<=.995)f.crop=crop;
        }
        const duo=find(kid(c,'blip'),'duotone');
        const colors=duo&&kids(duo,'srgbClr').map(k=>attr(k,'val'));
        if(colors?.length===2&&colors.every(v=>/^[A-Fa-f0-9]{6}$/.test(v)))f.duotone=colors;
        out.textFill=f;
      }
    } else if (n === 'noFill') out.textFill = 'none';
    else if (n === 'ln') {
      const col = colorChoice(firstColor(kid(c, 'solidFill')),ctx);
      const width = r1(num(attr(c,'w'),0) / 9525);
      if (kid(c,'noFill')||col?.alpha===0)delete out.textOutline;
      else if (col && width > 0) {
        out.textOutline = {color:col.hex,width:Math.min(24,width)};
        if(width>24)ctx.report.note(ctx.slideNo,'文字描边超出范围，已限制在 24 像素');
      }
    }
    else if (n === 'latin') { const t = attr(c, 'typeface'); if (t) out.latin = t; }
    else if (n === 'ea') { const t = attr(c, 'typeface'); if (t) out.ea = t; }
  }
  return out;
}
function mergePPr(out, pPr, ctx) {
  if (!pPr) return out;
  const algn = attr(pPr, 'algn'); if (algn) out.algn = algn;
  for (const c of pPr.children || []) {
    if (!c.name) continue;
    const n = local(c.name);
    if (n === 'lnSpc') {
      const pct = kid(c,'spcPct'), pts = kid(c,'spcPts');
      if (pct) { out.lnSpc = fraction(attr(pct,'val')); delete out.lnPoints; }
      else if (pts) { out.lnPoints = num(attr(pts,'val')) / 100; delete out.lnSpc; }
    }
    else if (n === 'buNone') out.bullet = false;
    else if (n === 'buChar' || n === 'buAutoNum' || n === 'buBlip') out.bullet = true;
    else if (n === 'defRPr') mergeRPr(out, c, ctx);
  }
  return out;
}
// chain: most specific first; entries are lstStyle-like elements or plain {color, b, ...} objects.
function levelProps(chain, lvl, ctx) {
  const out = {};
  for (const entry of [...chain].reverse()) {
    if (!entry) continue;
    if (!entry.name) { Object.assign(out, entry); continue; }
    mergePPr(out, kid(entry, 'defPPr'), ctx);
    mergePPr(out, kid(entry, `lvl${lvl + 1}pPr`), ctx);
  }
  return out;
}
function fontName(p, text, ctx) {
  const pick = (f) => (f && f.startsWith('+') ? ctx.themeFont(f) : f) || null;
  const ea = pick(p.ea), latin = pick(p.latin);
  if (CJK.test(text)) return ea || (p.latin?.startsWith('+') && ctx.themeFont(p.latin.replace(/-lt$/, '-ea'))) ||
    latin || ctx.fonts.minorEa || ctx.fonts.minorLatin || null;
  return latin || ea || ctx.fonts.minorLatin || ctx.fonts.minorEa || null;
}

// txBody -> paragraphs of styled runs, with element-level text frame settings.
function readText(txBody, chain, bodyPrs, ctx, tf) {
  const paras = [];
  const bp = {};
  for (const b of [...bodyPrs].reverse()) if (b) for (const [k, v] of Object.entries(b.attrs)) bp[local(k)] = v;
  const fit = bodyPrs.find(b=>kid(b,'normAutofit')||kid(b,'noAutofit')||kid(b,'spAutoFit'));
  const norm = kid(fit, 'normAutofit');
  const fontScale = fraction(attr(norm,'fontScale'),1);
  for (const p of kids(txBody, 'p')) {
    const pPr = kid(p, 'pPr');
    const lvl = Math.min(8, num(attr(pPr, 'lvl')));
    const base = mergePPr(levelProps(chain, lvl, ctx), pPr, ctx);
    const runs = [];
    for (const c of p.children || []) {
      if (!c.name) continue;
      const n = local(c.name);
      if (n === 'r' || n === 'fld') {
        const t = (kid(c, 't')?.children || []).map((x) => x.text || '').join('').replace(/\r\n?/g, '\n').replace(/[\u000b]/g, '\n');
        if (!t) continue;
        runs.push({ text: t, ...mergeRPr({ ...base }, kid(c, 'rPr'), ctx) });
      } else if (n === 'br') runs.push({ text: '\n', ...mergeRPr({ ...base }, kid(c, 'rPr'), ctx) });
    }
    const lnSpc = base.lnPoints ? base.lnPoints/(runs[0]?.sz||base.sz||18) : base.lnSpc;
    paras.push({ runs, algn: base.algn, bullet: base.bullet, lnSpc });
  }
  const s = tf.fontScale * (fontScale > 0 ? fontScale : 1);
  for (const para of paras) for (const r of para.runs) {
    r.px = fontPixels(r.sz || 18,s,ctx);
    r.font = fontName(r,r.text,ctx);
    if (r.letterSpacing !== undefined) r.letterSpacing=Math.max(-12,Math.min(100,r1(r.letterSpacing*s)));
  }
  return { paras, bodyPr: bp };
}

const ALIGN = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify', justLow: 'justify', thaiDist: 'justify' };
const VALIGN = { t: 'top', ctr: 'middle', b: 'bottom', just: 'middle', dist: 'middle' };

// Paragraphs -> element text fields: element style from the dominant run, runs only where styles differ.
function textFields(text, ctx, slideNo, defaults) {
  const { paras, bodyPr } = text;
  const all = paras.flatMap((p) => p.runs.filter((r) => r.text.trim()));
  if (!all.length) return null;
  const score = new Map();
  for (const r of all) { const k = JSON.stringify([r.px, r.color, r.font, !!r.b, !!r.i, !!r.u]); score.set(k, (score.get(k) || 0) + r.text.length); }
  const [px, color, font, b, i, u] = JSON.parse([...score.entries()].sort((a, c) => c[1] - a[1])[0][0]);
  const out = { fontSize: px, color: color || ctx.scheme('tx1') || '000000' };
  for (const property of ['textFill','textOutline','letterSpacing']) {
    const style = all[0][property];
    if (all.every(r => JSON.stringify(r[property]) === JSON.stringify(style))) {
      if (style) out[property] = style;
    } else ctx.report.note(slideNo,'同一文本框内的特殊填充、描边或字距不同，保留文字并合并为统一样式');
  }
  if (font) Object.assign(out, parseFace(font, b)); // 'Microsoft YaHei Light' -> family + fontWeight 300
  if (b) out.bold = true;
  if (i) out.italic = true;
  if (u) out.underline = true;
  const runs = [];
  paras.forEach((p, pi) => {
    p.runs.forEach((r) => {
      const run = { text: r.text };
      if (r.px !== px) run.fontSize = r.px;
      if ((r.color || out.color) !== out.color) run.color = r.color;
      if (r.font && r.font !== font) { const f = parseFace(r.font, r.b); run.fontFace = f.fontFace; if (f.fontWeight) run.fontWeight = f.fontWeight; else if (out.fontWeight) run.fontWeight = 400; }
      if (!!r.b !== b) run.bold = !!r.b;
      if (!!r.i !== i) run.italic = !!r.i;
      if (!!r.u !== u) run.underline = !!r.u;
      runs.push(run);
    });
    if (pi < paras.length - 1) runs.push({ text: '\n' });
  });
  // Trailing empty paragraphs are layout noise in PowerPoint; drop them.
  while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
  const compact = [];
  let remaining = 20000;
  for (const run of runs) {
    const cut = run.text.length > remaining;
    if (cut) {
      run.text = run.text.slice(0,remaining).replace(/[\uD800-\uDBFF]$/,'');
      ctx.report.note(slideNo,'超长文本已截断至最多 20000 个字符');
    }
    const prev = compact.at(-1);
    if (prev && ['fontSize','fontFace','fontWeight','bold','italic','underline','color'].every(k=>prev[k]===run[k])) prev.text+=run.text;
    else if (run.text) compact.push(run);
    remaining -= run.text.length;
    if (cut) break;
  }
  out.text = compact.map(r=>r.text).join('');
  if (compact.length > 500) ctx.report.note(slideNo,'同一文本框超过 500 段文字格式，保留文字并改用主要样式');
  else if (compact.some(r=>Object.keys(r).length>1)) out.runs=compact;
  const nonEmpty = paras.filter((p) => p.runs.some((r) => r.text.trim()));
  const algn = nonEmpty[0]?.algn;
  out.align = ALIGN[algn] || defaults.align || 'left';
  if (nonEmpty.some((p) => p.algn && ALIGN[p.algn] !== out.align)) ctx.report.note(slideNo, '同一个文本框里的段落对齐不同，统一成第一段的对齐');
  if (nonEmpty.filter((p) => p.bullet).length * 2 > nonEmpty.length) out.bullets = true;
  const ln = nonEmpty[0]?.lnSpc;
  if (ln && ln > 0.5 && ln < 4) out.lineHeight = r1(ln * 100) / 100;
  out.valign = VALIGN[bodyPr.anchor] || defaults.valign || 'top';
  const lIns = bodyPr.lIns !== undefined ? num(bodyPr.lIns) : 91440;
  out.padding = r1(Math.max(0, (lIns / EMU_PX) * defaults.scale));
  if (bodyPr.vert === 'eaVert' || bodyPr.vert === 'wordArtVertRtl') out.vertical = true;
  else if (bodyPr.vert && !['horz','vert','vert270'].includes(bodyPr.vert)) ctx.report.note(slideNo, '此文字方向暂不支持，已改为横排');
  if (num(bodyPr.numCol, 1) > 1) ctx.report.note(slideNo, '分栏文本合成了一栏');
  return out;
}

// ------------------------------------------------------------------ shapes
// Presets drawn natively by the deck model (close enough to PowerPoint's outline).
// Everything else with a generator in geometry.js becomes a custom path.
const SHAPE_MAP = {
  rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rightArrow: 'rightArrow', chevron: 'chevron', hexagon: 'hexagon', diamond: 'diamond',
  snip1Rect: 'roundRect', snip2SameRect: 'roundRect', round1Rect: 'roundRect', round2SameRect: 'roundRect', round2DiagRect: 'roundRect', snipRoundRect: 'roundRect',
  flowChartProcess: 'rect', flowChartAlternateProcess: 'roundRect', flowChartDecision: 'diamond', flowChartConnector: 'ellipse', flowChartPreparation: 'hexagon', flowChartTerminator: 'roundRect',
  chord: 'ellipse', plaque: 'roundRect', bevel: 'rect', notchedRightArrow: 'rightArrow', stripedRightArrow: 'rightArrow',
};
const LINE_GEOM = /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/;
for (const v of Object.values(SHAPE_MAP)) if (!SHAPES.has(v)) throw new Error(`SHAPE_MAP maps to unknown shape ${v}`);

function lineOf(spPr, style, ctx, scale) {
  const ln = kid(spPr, 'ln');
  let color = null, width = null, dash = 'solid', none = false, head = false, tail = false;
  if (style) {
    const ref = kid(style, 'lnRef');
    if (ref && num(attr(ref, 'idx')) > 0) { const col = colorChoice(firstColor(ref), ctx); if (col?.alpha) color = col.hex; width = 12700; }
  }
  if (ln) {
    if (attr(ln, 'w') !== undefined) width = num(attr(ln, 'w'));
    for (const c of ln.children || []) {
      if (!c.name) continue;
      const n = local(c.name);
      if (n === 'noFill') none = true;
      else if (n === 'solidFill') {
        const col = colorChoice(firstColor(c), ctx);
        if (col) {
          color = col.hex;
          none = col.alpha === 0;
          if (!none && col.alpha < 1) {
            const fg = hexToRgb(color), bg = hexToRgb(ctx.background || 'FFFFFF');
            color = rgbToHex(fg.map((v,j) => col.alpha*v + (1-col.alpha)*bg[j]));
            ctx.report.note(ctx.slideNo,'半透明线条已按页面底色合成为近似颜色');
          }
        }
      }
      else if (n === 'gradFill') { const gs = findAll(c, 'gs')[0]; const col = gs && colorChoice(firstColor(gs), ctx); if (col) { color = col.hex; none = false; } }
      else if (n === 'prstDash') { const v = attr(c, 'val') || 'solid'; dash = v === 'solid' ? 'solid' : /dot/i.test(v) && !/dash/i.test(v) ? 'dot' : 'dash'; }
      else if (n === 'headEnd') head = (attr(c, 'type') || 'none') !== 'none';
      else if (n === 'tailEnd') tail = (attr(c, 'type') || 'none') !== 'none';
    }
  }
  if (none || !color) return null;
  return { color, width: r1(Math.max(0.5, ((width ?? 12700) / EMU_PX) * scale)), dash, head, tail };
}

function styleRefColor(style, name, ctx) {
  const ref = kid(style, name);
  if (!ref) return null;
  if (name !== 'fontRef' && num(attr(ref, 'idx')) === 0) return null;
  return colorChoice(firstColor(ref), ctx);
}

// ------------------------------------------------------------------ element readers
function readSp(sp, env) {
  const { ctx, tf, slideNo, rels } = env;
  const nv = kid(sp, 'nvSpPr') || kid(sp, 'nvCxnSpPr');
  const cNvPr = kid(nv, 'cNvPr');
  if (truthy(attr(cNvPr, 'hidden'))) return [];
  const name = attr(cNvPr, 'name') || undefined;
  const {ph,master,chain} = placeholderChain(sp,env);
  let xf = null;
  for (const s of chain) { xf = xfrmOf(s); if (xf) break; }
  if (!xf) { ctx.report.note(slideNo, '有对象没有位置信息，已跳过'); return []; }
  const spPr = kid(sp, 'spPr');
  const style = chain.map(s=>kid(s,'style')).find(Boolean);
  const geometry = chain.map(s=>kid(s,'spPr')).find(s=>kid(s,'prstGeom')||kid(s,'custGeom'));
  const geom = kid(geometry, 'prstGeom');
  const prst = geom ? attr(geom, 'prst') : kid(geometry, 'custGeom') ? 'custom' : 'rect';
  const b = box(xf, tf);
  const scale = tf.fontScale;

  // Lines and connectors
  if (local(sp.name) === 'cxnSp' || LINE_GEOM.test(prst)) {
    const ln = lineOf(spPr, style, ctx, scale);
    if (!ln) return [];
    if (/^(bent|curved)/.test(prst)) ctx.report.note(slideNo, '折线 / 曲线连接线改成了直线');
    const flip = xf.flipH !== xf.flipV;
    const el = { type: 'line', ...b, color: ln.color, width: ln.width };
    if (name) el.name = name;
    if (ln.dash !== 'solid') el.dash = ln.dash;
    // PowerPoint draws from the (possibly flipped) start corner; our line runs top-left -> bottom-right
    // unless flipV. A horizontal flip reverses the direction, so the arrow ends swap.
    const [start, end] = xf.flipH ? [ln.tail, ln.head] : [ln.head, ln.tail];
    if (start) el.arrowStart = true;
    if (end) el.arrowEnd = true;
    if (flip) el.flipV = true;
    // Both the Studio renderer and the PowerPoint writer rotate around the centre.
    return [el];
  }

  // Fill: own spPr > style fillRef; the master/layout placeholder's spPr for placeholders.
  const bgFill = truthy(attr(sp, 'useBgFill'));
  let fill = bgFill ? { kind: 'slide-bg' } : fillOf(spPr, ctx, slideNo, rels, { keepGradient: true });
  if (!fill && ph) for (const s of chain.slice(1)) {
    fill = fillOf(kid(s,'spPr'),ctx,slideNo,s===master?env.masterRels:env.phRels,{keepGradient:true});
    if (fill) break;
  }
  if (!fill && style) { const c = styleRefColor(style, 'fillRef', ctx); if (c) fill = { kind: 'solid', ...c }; }
  if (fill?.kind === 'group') fill = env.groupFill || null;
  const line = lineOf(chain.map(s=>kid(s,'spPr')).find(p=>kid(p,'ln')),style,ctx,scale);

  // Text
  const txBody = kid(sp, 'txBody');
  const lstChain = [];
  for (const s of chain) {
    const l = kid(kid(s,'txBody'),'lstStyle');
    if (l) lstChain.push(l);
    const ref = kid(kid(s,'style'),'fontRef');
    if (ref) {
      const fc = colorChoice(firstColor(ref),ctx);
      const family = {major:'mj',minor:'mn'}[attr(ref,'idx')];
      lstChain.push({...(fc?{color:fc.hex}:{}),...(family?{latin:'+'+family+'-lt',ea:'+'+family+'-ea'}:{})});
    }
  }
  const family = phFamily(ph?.type);
  lstChain.push(family==='title'?ctx.txStyles.title:family==='body'?ctx.txStyles.body:ctx.txStyles.other);
  lstChain.push(ctx.defaultText);
  const bodyPrs = chain.map((s) => kid(kid(s, 'txBody'), 'bodyPr'));
  const isShape = prst !== 'rect' || !!line;
  const content = txBody && readText(txBody, lstChain, bodyPrs, { ...ctx,textRels:rels,slideNo }, tf);
  const text = content ? textFields(content,ctx,slideNo,{scale,align:isShape?'center':'left',valign:isShape?'middle':'top'}) : null;
  const direction=content?.bodyPr.vert;
  if(text && (direction==='vert'||direction==='vert270')){
    if (!isShape && !fill) {
      // Western vertical text rotates as a unit, unlike upright East Asian text.
      const {x,y,w,h,rot=0}=b;
      Object.assign(b,{x:r1(x+(w-h)/2),y:r1(y+(h-w)/2),w:h,h:w,rot:(rot+(direction==='vert'?90:270))%360});
    }else ctx.report.note(slideNo,'形状内独立旋转的文字已改成横排');
  }
  if (fill?.kind === 'image') {
    ctx.report.counts.images++;
    const image={type:'image',...b,media:fill.media,fit:'stretch',...nameAndMorph(name),...linkOf(cNvPr,rels)};
    picturePaint(image,fill.source,ctx,slideNo);
    if (prst==='ellipse'||prst==='roundRect') image.clip=prst;
    else if (prst!=='rect') ctx.report.note(slideNo,'图片填充形状的轮廓已简化为矩形');
    if (line) ctx.report.note(slideNo,'图片填充形状的描边未保留');
    if (!text) return [image];
    const group='grp'+ctx.groupSeq++;
    image.group=group;
    ctx.report.counts.groups++;
    ctx.report.note(slideNo,'图片填充与文字拆分为一组可编辑对象');
    return [image,{type:'text',...b,...text,group,...linkOf(cNvPr,rels)}];
  }
  let solid = fill?.kind === 'solid' || fill?.kind === 'slide-bg' ? fill : null;
  if (!text && !solid && !line) return []; // empty placeholder prompt or invisible frame

  // Outline: native kind, or a custom path (freeform, other presets, flipped asymmetric presets).
  let shape = SHAPE_MAP[prst] || null, path = null;
  const flipped = xf.flipH || xf.flipV;
  if (prst === 'custom') {
    try {
      const cg = custGeomPath(kid(geometry, 'custGeom'), xf.cx, xf.cy);
      if (cg) { path = cg.d; if (!cg.filled) solid = null; }
    } catch { /* guide formulas we do not evaluate */ }
    if (!path) ctx.report.note(slideNo, '有自由形状无法读取轮廓，改成了矩形');
  } else if (!shape || (flipped && ['triangle', 'rightArrow', 'chevron'].includes(shape))) {
    path = hasPreset(prst) ? presetPath(prst, geom, b.w, b.h) : null;
    if (!path && !shape) ctx.report.note(slideNo, `形状“${prst}”改成了矩形`);
  }
  if (path) { shape = 'custom'; path = flipPath(path, xf.flipH, xf.flipV); if (STROKE_ONLY.has(prst)) solid = null; }
  shape ||= 'rect';
  if (!text && !solid && !line) return [];

  const rich = solid && (solid.kind === 'slide-bg' || solid.gradient || solid.pattern);
  const k = xf.cx ? b.w / (xf.cx / 9525) : 1;
  const shadow=shadowOf(spPr,ctx,k);
  const extra = { ...nameAndMorph(name), ...linkOf(cNvPr, rels), ...rot3dOf(spPr), ...softEdgeOf(spPr, k), ...(shadow ? { shadow } : {}) };
  const depth = r1(num(attr(kid(spPr,'sp3d'),'extrusionH'),0) * k / 9525);
  if (depth > 0 && depth <= 100) extra.depth = depth;
  if (rich || extra.shadow || extra.depth || extra.softEdge) {
    // slide-bg, gradients and shadows live on shapes
    const el = shapeEl(shape, b, solid, line, undefined, text, xf, geom, ctx, slideNo);
    if (path) el.path = path;
    return [Object.assign(el, extra)];
  }
  if (!isShape || (prst === 'custom' && !path && !solid && !line)) {
    if (!text) return [Object.assign(shapeEl('rect', b, solid, null, undefined, null, xf, geom, ctx, slideNo), extra)];
    if (solid && solid.alpha < 1) {
      // Text elements have no fill opacity; a rectangle shape keeps it and holds the same text.
      return [Object.assign(shapeEl('rect', b, solid, null, undefined, text, xf, geom, ctx, slideNo), extra)];
    }
    const el = { type: 'text', ...b, ...text, ...extra };
    if (solid) el.fill = solid.hex;
    return [el];
  }
  const el = shapeEl(shape, b, solid, line, undefined, text, xf, geom, ctx, slideNo);
  if (path) el.path = path;
  return [Object.assign(el, extra)];
}

function shapeEl(shape, b, solid, line, name, text, xf, geom, ctx, slideNo) {
  const el = { type: 'shape', ...b, shape, fill: solid?.kind === 'slide-bg' ? 'slide-bg' : solid?.gradient ? solid.gradient : solid ? solid.hex : 'none' };
  if (name) el.name = name;
  if (solid?.pattern) el.pattern = solid.pattern;
  if (!solid?.gradient && solid?.alpha < 1) el.opacity = solid.alpha;
  if (line) { el.lineColor = line.color; el.lineWidth = line.width; } else el.lineColor = 'none';
  if (shape === 'roundRect') {
    const gd = findAll(kid(geom, 'avLst'), 'gd').find((g) => attr(g, 'name') === 'adj');
    const adj = gd ? num(String(attr(gd, 'fmla') || '').replace(/^val\s+/, ''), 16667) : 16667;
    el.radius = r1((Math.min(b.w, b.h) * adj) / 100000);
  }
  if (text) Object.assign(el, text);
  return el;
}

function picturePaint(el, fill, ctx, slideNo) {
  const sr = kid(fill,'srcRect');
  if (sr) {
    const raw = ['l','t','r','b'].map(k=>[k,fraction(attr(sr,k))]);
    const crop = Object.fromEntries(raw.filter(([,v])=>v>0));
    if (raw.some(([,v])=>v<0)) ctx.report.note(slideNo,'图片裁剪框包含外扩留白，已保留可用的裁剪位置');
    if ((crop.l||0)+(crop.r||0)>.995 || (crop.t||0)+(crop.b||0)>.995) {
      el.fit='cover';
      ctx.report.note(slideNo,'图片裁剪范围过小，改成了“填满”显示');
    } else if (Object.keys(crop).length) el.crop=crop;
  }
  const blip=kid(fill,'blip');
  let alpha=1;
  for (const fx of blip?.children||[]) {
    if (!fx.name) continue;
    const kind=local(fx.name);
    if (kind==='alphaModFix') alpha=unit(alpha*fraction(attr(fx,'amt'),1));
    if (kind==='alphaRepl') alpha=unit(fraction(attr(fx,'a'),1));
    if (kind==='clrChange') {
      const from=colorChoice(firstColor(kid(fx,'clrFrom')),ctx);
      const to=colorChoice(firstColor(kid(fx,'clrTo')),ctx);
      if (from && to?.alpha===0 && !el.transparentColor) el.transparentColor=from.hex;
      else ctx.report.note(slideNo,'不支持此图片颜色替换，已保留原图颜色');
    }
  }
  if (alpha<1) el.opacity=Math.round(alpha*100000)/100000;
}

function readPic(pic, env) {
  const { ctx, tf, slideNo, rels } = env;
  const cNvPr = kid(kid(pic, 'nvPicPr'), 'cNvPr');
  if (truthy(attr(cNvPr, 'hidden'))) return [];
  const nvPr = kid(kid(pic, 'nvPicPr'), 'nvPr');
  // 视频: the embedded movie (p14:media r:embed) becomes a video element, its cover the poster
  let movie = null;
  if (find(nvPr, 'videoFile') || find(nvPr, 'media')) {
    const target = rels[rattr(find(nvPr, 'media'), 'embed')]?.target;
    const ext = target && target.split('.').pop().toLowerCase();
    if (target && VIDEO_EXT.has(ext) && ctx.zip.file(target)) { ctx.media.add(target); movie = target; }
    else ctx.report.note(slideNo, '视频没有导入（只支持嵌入的 MP4 / M4V / WebM / MOV），只保留了封面图');
  } else if (find(nvPr, 'audioFile')) ctx.report.note(slideNo, '音频没有导入');
  const xf = xfrmOf(pic) || placeholderChain(pic,env).chain.slice(1).map(xfrmOf).find(Boolean);
  if (!xf) { ctx.report.note(slideNo,'有图片没有位置信息，已跳过'); return []; }
  const blipFill = kid(pic, 'blipFill');
  const media = blipFill && blipMedia(blipFill, rels, ctx, slideNo);
  if (!media) return [];
  ctx.report.counts.images += 1;
  const el = { type: 'image', ...box(xf, tf), media, fit: 'stretch' };
  Object.assign(el, nameAndMorph(attr(cNvPr, 'name')), linkOf(cNvPr, rels), rot3dOf(kid(pic, 'spPr')));
  if (movie) {
    const v = { type: 'video', x: el.x, y: el.y, w: el.w, h: el.h, ...(el.rot ? { rot: el.rot } : {}), media: movie, posterMedia: media, fit: 'cover', ...nameAndMorph(attr(cNvPr, 'name')), ...linkOf(cNvPr, rels), ...rot3dOf(kid(pic, 'spPr')) };
    const bookmarks=findAll(nvPr,'bmk').map(b=>({name:attr(b,'name'),time:Number(attr(b,'time'))}))
      .filter(b=>typeof b.name==='string' && /^[\w .-]{1,80}$/.test(b.name) && Number.isInteger(b.time) && b.time>=0 && b.time<=86400000).slice(0,100);
    if(bookmarks.length) v.bookmarks=bookmarks;
    // 开始 / 循环 / 静音 live in p:timing: the slide's media node for this picture
    const node = env.mediaNodes?.get(attr(cNvPr, 'id'));
    if (node) { if (node.loop) v.loop = true; if (!node.mute) v.muted = false; }
    if (v.x === 0 && v.y === 0 && v.w === SLIDE_W && v.h === SLIDE_H) v.layer = 'background';
    const fit = find(cNvPr, 'videoFit');
    const aspect = Number(attr(fit, 'aspect'));
    if (aspect >= 0.01 && aspect <= 100 && ['cover', 'contain', 'stretch'].includes(attr(fit, 'fit'))) {
      v.videoAspect = aspect;
      v.fit = attr(fit, 'fit');
    } else ctx.report.note(slideNo, '未找到视频适配信息，网页默认填满，请核对宽高比和封面。');
    return [v];
  }
  const lum = attr(find(kid(blipFill, 'blip'), 'lum'), 'bright');
  if (lum !== undefined && num(lum, 0)) el.brightness = Math.max(-1, Math.min(1, Math.round(num(lum) / 1000) / 100));
  const blipEl = kid(blipFill, 'blip');
  const blur = r1(num(attr(kid(kid(kid(pic,'spPr'),'effectLst'),'blur') || kid(blipEl,'blur'),'rad'),0) / 9525);
  if (blur > 0 && blur <= 100) el.blur = blur;
  const con = attr(find(blipEl, 'lum'), 'contrast');
  if (con !== undefined && num(con, 0)) el.contrast = Math.max(-1, Math.min(1, Math.round(num(con) / 1000) / 100));
  if (find(blipEl, 'grayscl')) el.grayscale = true;
  const duo = find(blipEl, 'duotone');
  if (duo) { const cs = kids(duo, 'srgbClr').map((x) => attr(x, 'val')).filter((v) => /^[0-9A-Fa-f]{6}$/.test(v || '')); if (cs.length === 2) el.duotone = cs.map((v) => v.toUpperCase()); }
  picturePaint(el,blipFill,ctx,slideNo);
  const sh = shadowOf(kid(pic, 'spPr'), ctx, xf.cx ? el.w / (xf.cx / 9525) : 1);
  if (sh) el.shadow = sh;
  Object.assign(el, softEdgeOf(kid(pic, 'spPr'), xf.cx ? el.w / (xf.cx / 9525) : 1));
  // 裁剪为形状: picture geometry other than a rectangle
  const pg = kid(kid(pic, 'spPr'), 'prstGeom'), pcg = kid(kid(pic, 'spPr'), 'custGeom');
  const pprst = pg && attr(pg, 'prst');
  if (pprst === 'ellipse') el.clip = 'ellipse';
  else if (pprst === 'roundRect') {
    const gd = findAll(kid(pg, 'avLst'), 'gd').find((g) => attr(g, 'name') === 'adj');
    const adj = gd ? num(String(attr(gd, 'fmla') || '').replace(/^val\s+/, ''), 16667) : 16667;
    el.clip = 'roundRect'; el.radius = r1((Math.min(el.w, el.h) * adj) / 100000);
  } else if (pcg) {
    try { const cg = custGeomPath(pcg, xf.cx, xf.cy); if (cg) { el.clip = 'custom'; el.path = cg.d; } } catch { ctx.report.note(slideNo, '裁剪为形状的图片轮廓无法读取，改成了矩形'); }
  } else if (pprst && pprst !== 'rect') ctx.report.note(slideNo, `裁剪为“${pprst}”的图片改成了矩形`);
  const alt = attr(cNvPr, 'descr'); if (alt) el.alt = alt.slice(0, 2000);
  if (xf.flipH) el.flipH = true;
  if (xf.flipV) el.flipV = true;
  return [el];
}

// Diagram drawings contain the final positions of the editable shapes. Different
// Office versions store their relationship on either the slide or the data part.
async function readDiagram(gd, xf, env) {
  const {ctx,tf,slideNo,rels}=env;
  const data=rels[rattr(find(gd,'relIds'),'dm')];
  if (!data?.target || !data.type?.endsWith('/diagramData')) return [];
  const doc=await partXml(ctx,data.target);
  const id=attr(find(doc,'dataModelExt'),'relId');
  const own=await relsCached(ctx,data.target);
  const drawing=[own[id],rels[id],relOfType(own,'/diagramDrawing')].find(r=>r?.target && r.type?.endsWith('/diagramDrawing'));
  const elements=[];
  if (drawing) {
    const tree=find(await partXml(ctx,drawing.target),'spTree');
    const localEnv={...env,rels:await relsCached(ctx,drawing.target),inGroup:true,motionTargets:null,
      tf:{...tf,bx:tf.bx+tf.ax*xf.x,by:tf.by+tf.ay*xf.y}};
    // Only drawing primitives. A diagram must never load another diagram/frame.
    for (const item of tree?.children||[]) {
      if (!item.name) continue;
      const n=local(item.name);
      if (n==='sp' || n==='cxnSp') elements.push(...readSp(item,localEnv));
      if (n==='pic') elements.push(...readPic(item,localEnv));
    }
  }
  if (elements.length) {
    if (!env.inGroup && elements.length>1) {
      const group='grp'+ctx.groupSeq++;
      for (const e of elements) e.group=group;
      ctx.report.counts.groups++;
    }
    ctx.report.note(slideNo,'SmartArt 已转为可编辑对象，自动布局与连接关系不再联动');
  } else {
    const text=kids(find(doc,'ptLst'),'pt').filter(pt=>[undefined,'node','asst'].includes(attr(pt,'type')))
      .map(pt=>findAll(kid(pt,'t'),'t').map(t=>t.children.map(c=>c.text||'').join('')).join('').trim()).filter(Boolean).join('\n');
    if (text) {
      elements.push({type:'text',...box(xf,tf),text:text.slice(0,20000),fontSize:18,color:ctx.scheme('tx1')||'222222'});
      ctx.report.note(slideNo,'SmartArt 缺少绘图缓存，仅保留节点文字');
      if(text.length>20000)ctx.report.note(slideNo,'SmartArt 节点文字超长，保留前 20000 个字符');
    }
  }
  return elements;
}

// Embedded binaries are never opened. Prefer a modern inline preview, then the
// image linked by this object's VML shape id (common for Equation Editor).
async function olePreview(gd,env) {
  const {ctx,rels,slideNo}=env, obj=find(gd,'oleObj');
  let image=rels[rattr(find(obj,'blip'),'embed')];
  const spid=attr(obj,'spid');
  const vml=relOfType(rels,'/vmlDrawing');
  if (!image?.target && spid && vml) {
    const tree=await partXml(ctx,vml.target);
    const shape=findAll(tree,'shape').find(s=>attr(s,'id')===spid || rattr(s,'spid')===spid);
    const data=kid(shape,'imagedata');
    const ids=await relsCached(ctx,vml.target);
    image=ids[rattr(data,'relid')||rattr(data,'id')];
  }
  return image?.type?.endsWith('/image') && image.target ? imageMedia(image.target,ctx,slideNo) : null;
}

async function readFrame(gf, env) {
  const { ctx, tf, slideNo, rels } = env;
  const cNvPr = kid(kid(gf, 'nvGraphicFramePr'), 'cNvPr');
  if (truthy(attr(cNvPr, 'hidden'))) return [];
  const xf = xfrmOf(gf) || placeholderChain(gf,env).chain.slice(1).map(xfrmOf).find(Boolean);
  const gd = find(gf, 'graphicData');
  const uri = attr(gd, 'uri') || '';
  if (!xf) {ctx.report.note(slideNo,'图表或表格没有位置信息，已跳过');return [];}
  const b = box(xf, tf);
  delete b.rot;
  const name = attr(cNvPr, 'name');
  if (uri.endsWith('/table')) {
    const el = readTable(kid(gd, 'tbl'), b, env);
    if (el && name) el.name = name;
    return el ? [el] : [];
  }
  if (uri.endsWith('/chart')) {
    const c = find(gd, 'chart');
    const target = rels[rattr(c, 'id')]?.target;
    const el = target ? await readChart(target, b, env) : null;
    if (el && name) el.name = name;
    return el ? [el] : [];
  }
  if (uri.includes('/diagram')) {
    const elements=await readDiagram(gd,xf,env);
    if (elements.length) return elements;
    ctx.report.note(slideNo, 'SmartArt 没有可读的绘图或文字，可在 PowerPoint 中转为形状后导入');
  } else if (uri.endsWith('/ole')) {
    const media=await olePreview(gd,env);
    if (media) {
      ctx.report.counts.images++;
      ctx.report.note(slideNo,'嵌入对象仅导入静态预览，无法编辑公式或源文件');
      return [{type:'image',...b,media,fit:'stretch',...nameAndMorph(name)}];
    }
    ctx.report.note(slideNo,'嵌入对象缺少可显示的预览图，已跳过');
  }
  else ctx.report.note(slideNo, '有不支持的对象没有导入');
  return [];
}

function readTable(tbl, b, env) {
  const { ctx, tf, slideNo } = env;
  if (!tbl) return null;
  const chain = [ctx.defaultText];
  const rows = [];
  let fontSize = null, color = null, headerColor = null, headerFill = null, bodyFill = null, borderColor = null, fontFace = null;
  const trs = kids(tbl, 'tr');
  trs.forEach((tr, ri) => {
    const row = [];
    for (const tc of kids(tr, 'tc')) {
      if (truthy(attr(tc, 'hMerge')) || truthy(attr(tc, 'vMerge'))) { row.push(''); continue; }
      const body = kid(tc, 'txBody');
      const t = body ? readText(body, chain, [kid(body, 'bodyPr')], ctx, tf) : { paras: [] };
      const runs = t.paras.flatMap((p) => p.runs);
      row.push(t.paras.map((p) => p.runs.map((r) => r.text).join('')).join('\n').replace(/\n+$/, ''));
      const first = runs.find((r) => r.text.trim());
      if (first) {
        fontSize ??= first.px;
        fontFace ??= first.font;
        if (ri === 0) headerColor ??= first.color || null; else color ??= first.color || null;
      }
      const tcPr = kid(tc, 'tcPr');
      const f = fillOf(tcPr, ctx, slideNo, {});
      if (f?.kind === 'solid') { if (ri === 0) headerFill ??= f.hex; else bodyFill ??= f.hex; }
      if (!borderColor) for (const side of ['lnB', 'lnT', 'lnL', 'lnR']) { const l = kid(tcPr, side); const s = l && kid(l, 'solidFill'); const c = s && colorChoice(firstColor(s), ctx); if (c) { borderColor = c.hex; break; } }
      for (let k = 1; k < num(attr(tc, 'gridSpan'), 1); k++) row.push('');
    }
    rows.push(row);
  });
  if (!rows.length || !rows[0].length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  for (const r of rows) while (r.length < width) r.push('');
  ctx.report.counts.tables += 1;
  const tblPr = kid(tbl, 'tblPr');
  // A header is the firstRow flag, or a first row filled differently from the body.
  const header = truthy(attr(tblPr, 'firstRow')) || (!!headerFill && headerFill !== bodyFill);
  const el = { type: 'table', ...b, rows, header };
  if (fontSize) el.fontSize = fontSize;
  if (fontFace) el.fontFace = fontFace;
  el.color = color || ctx.scheme('tx1') || '1F2328';
  if (header) {
    // Table styles (tableStyleId) are not resolved; PowerPoint's default style uses accent1 + white.
    el.headerFill = headerFill || ctx.scheme('accent1') || '1F4E79';
    el.headerColor = headerColor || (headerFill ? el.color : 'FFFFFF');
    if (!headerFill && kid(tblPr, 'tableStyleId')) ctx.report.note(slideNo, '表格样式按主题色近似（表头用强调色 1）');
  }
  if (borderColor) el.borderColor = borderColor;
  if (bodyFill && bodyFill !== 'FFFFFF') ctx.report.note(slideNo, '表格单元格的底色没有保留');
  const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => r1(num(attr(g, 'w')) * tf.ax));
  if (cols.length === width && cols.every((w) => w > 0)) el.colW = cols;
  return el;
}

const CHART_KIND = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', radarChart:'radar',scatterChart:'scatter',bubbleChart:'bubble', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'doughnut' };
async function readChart(part, b, env) {
  const { ctx, slideNo } = env;
  const x = await partXml(ctx, part);
  if (!x) return null;
  const plot = find(x, 'plotArea');
  const groups = (plot?.children || []).filter((c) => c.name && /Chart$/.test(local(c.name)));
  if (!groups.length) return null;
  const g = groups[0];
  const kind = CHART_KIND[local(g.name)];
  if (!kind) { ctx.report.note(slideNo, `图表类型 ${local(g.name)} 不支持，没有导入`); return null; }
  if (groups.length > 1) ctx.report.note(slideNo, '组合图表只导入了第一种图表');
  if (/3D/.test(local(g.name))) ctx.report.note(slideNo, '三维图表改成了平面图表');
  let chartType = kind;
  if (kind === 'bar') chartType = attr(kid(g, 'barDir'), 'val') === 'bar' ? 'bar' : 'column';
  const xy=kind==='bubble'||kind==='scatter';
  if(chartType==='column'&&attr(kid(g,'grouping'),'val')==='stacked')chartType='stacked';
  const cache = (ref) => {
    const c = ref && (find(ref, 'strCache') || find(ref, 'numCache'));
    if (c) {
      const n = num(attr(kid(c, 'ptCount'), 'val'), 0);
      if(!Number.isInteger(n)||n<0||n>100000)throw new ImportError('INVALID','图表缓存数据过大');
      const out = new Array(n).fill(null);
      for (const pt of kids(c, 'pt')) { const i = num(attr(pt, 'idx')); if(!Number.isInteger(i)||i<0||i>=n)continue; const v = kid(pt, 'v'); out[i] = v ? (v.children || []).map((t) => t.text || '').join('') : ''; }
      return out;
    }
    const lit = ref && (kid(ref, 'strLit') || kid(ref, 'numLit'));
    return lit ? kids(lit, 'pt').map((pt) => (kid(pt, 'v')?.children || []).map((t) => t.text || '').join('')) : [];
  };
  const series = [],xyData=[];
  let categories = null,independentAxes=false;
  const colors = [];
  for (const ser of kids(g, 'ser')) {
    const tx = kid(ser, 'tx');
    const name = tx ? (cache(kid(tx, 'strRef'))[0] ?? (kid(tx, 'v')?.children || []).map((t) => t.text || '').join('')) : '';
    const rawValues=cache(kid(ser,xy?'yVal':'val'));
    const vals=rawValues.map(v=>num(v,0));
    if(xy){
      const xs=cache(kid(ser,'xVal')).map(v=>String(v??''));
      if ((categories && JSON.stringify(xs)!==JSON.stringify(categories)) ||
          xs.length!==rawValues.length || [...xs,...rawValues].some(v=>!String(v??'').trim()||!Number.isFinite(Number(v))))
        independentAxes=true;
      xyData.push({xs,ys:rawValues,sizes:kind==='bubble'?cache(kid(ser,'bubbleSize')):[]});
      categories=xs;
    }
    if (!categories) {
      const cat = kid(ser, 'cat');
      const multi = cat && kid(cat, 'multiLvlStrRef');
      categories = multi ? (() => { const lvl = find(multi, 'lvl'); return lvl ? kids(lvl, 'pt').map((pt) => (kid(pt, 'v')?.children || []).map((t) => t.text || '').join('')) : []; })() : cache(cat).map((c) => String(c ?? ''));
    }
    series.push({ name:name||'系列 '+(series.length+1), values:vals,...(kind==='bubble'?{sizes:cache(kid(ser,'bubbleSize')).map(Number)}:{}) });
    const c = colorChoice(firstColor(kid(kid(ser, 'spPr'), 'solidFill')), ctx);
    if (c) colors.push(c.hex);
    if (kind === 'pie' || kind === 'doughnut') {
      const pts = kids(ser, 'dPt').sort((a, z) => num(attr(kid(a, 'idx'), 'val')) - num(attr(kid(z, 'idx'), 'val')));
      const pc = pts.map((p) => colorChoice(firstColor(kid(kid(p, 'spPr'), 'solidFill')), ctx)?.hex).filter(Boolean);
      if (pc.length) colors.splice(0, colors.length, ...pc);
    }
  }
  if (!series.length || !series.some((s) => s.values.length)) { ctx.report.note(slideNo, '有图表没有缓存数据，没有导入'); return null; }
  if (independentAxes) {
    // This chart model shares X across series. Preserve the real coordinates,
    // including empty cells, instead of aligning unrelated points or adding zeros.
    const lengths=xyData.map(p=>Math.max(p.xs.length,p.ys.length,p.sizes.length));
    const count=lengths.reduce((a,b)=>a+b,0);
    if(count>500){ctx.report.note(slideNo,'散点坐标不一致且超出表格容量，未导入此图表');return null;}
    const bubble=kind==='bubble';
    const rows=[bubble?['系列','X','Y','大小']:['系列','X','Y']];
    xyData.forEach(({xs,ys,sizes},k)=>{
      for(let i=0;i<lengths[k];i++)rows.push([series[k].name,xs[i]??'',ys[i]??'',...(bubble?[sizes[i]??'']:[])]);
    });
    ctx.report.counts.tables++;
    ctx.report.note(slideNo,'散点或气泡图无法共用数值 X 轴，原始坐标已保留为可编辑表格');
    return {type:'table',...b,rows,header:true,fontSize:Math.max(4,Math.min(20,Math.floor(b.h/rows.length*.58)))};
  }
  const n = Math.max(categories?.length || 0, ...series.map((s) => s.values.length));
  categories = Array.from({ length: n }, (_, i) => categories?.[i] ?? String(i + 1));
  for (const s of series) while (s.values.length < n) s.values.push(0);
  if (!CHART_TYPES.has(chartType)) return null;
  ctx.report.counts.charts += 1;
  const el = { type:'chart', ...b, chartType, categories, series };
  if(['scatter','bubble','area','stacked','radar'].includes(chartType))el.chartTheme='consulting';
  if (colors.length) el.colors = colors;
  const chartEl = find(x, 'chart');
  const titleEl = kid(chartEl, 'title');
  if (titleEl && !truthy(attr(kid(chartEl, 'autoTitleDeleted'), 'val'))) {
    const t = findAll(titleEl, 't').map((e) => (e.children || []).map((c) => c.text || '').join('')).join('');
    if (t) el.title = t.slice(0, 200);
  }
  el.showLegend = !!kid(chartEl, 'legend');
  const dl = kid(g, 'dLbls') || find(kids(g, 'ser')[0], 'dLbls');
  const shows = (d) => !truthy(attr(kid(d, 'delete'), 'val')) && (truthy(attr(kid(d, 'showVal'), 'val')) || truthy(attr(kid(d, 'showPercent'), 'val')));
  const points = dl ? kids(dl, 'dLbl') : [];
  // Per-point labels override the series default (PptxGenJS hides every point this way).
  el.showValues = !!dl && (points.length ? points.some(shows) : shows(dl));
  const scaling=find(xy?kids(plot,'valAx').at(-1):kid(plot,'valAx'),'scaling');
  if (scaling) {
    const mn = kid(scaling, 'min'), mx = kid(scaling, 'max');
    if (mn) el.yMin = num(attr(mn, 'val'));
    if (mx) el.yMax = num(attr(mx, 'val'));
  }
  const custom=attr(find(x,'chartStyle'),'data');
  if(custom&&custom.length<8192){
    try{
      const raw=JSON.parse(Buffer.from(custom,'base64').toString());
      const choices=Object.fromEntries([...styleFields,'unit','sizeTitle','yMin','yMax'].filter(k=>raw[k]!=null).map(k=>[k,raw[k]]));
      const next={...el,...choices};
      for(const k of [...styleFields,'unit','sizeTitle','yMin','yMax'])if(choices[k]==null)delete next[k];
      if(raw.chartType==='grouped'&&chartType==='column')next.chartType='grouped';
      if(raw.chartType==='waterfall'&&chartType==='stacked'&&series.length===6){
        const values=categories.slice(0,-1).map((_,i)=>i===0?series[1].values[0]:
          series[2].values[i]-series[3].values[i]-series[4].values[i]+series[5].values[i]);
        next.chartType='waterfall';next.categories=categories.slice(0,-1);next.series=[{name:series[1].name,values}];
      }
      if(next.chartType==='bubble'&&next.sizeTitle&&next.title?.endsWith('面积 · '+next.sizeTitle))
        next.title=next.title.slice(0,-('面积 · '+next.sizeTitle).length).trimEnd();
      if(next.unit&&next.title?.endsWith('('+next.unit+')'))next.title=next.title.slice(0,-next.unit.length-2).trimEnd();
      if(next.chartTheme&&!chartProblem(next))return next;
    }catch{ /* Unrecognized theme extensions do not replace the workbook's data. */ }
  }
  const rPr = find(find(x, 'txPr'), 'defRPr');
  if (rPr && attr(rPr, 'sz')) el.fontSize = fontPixels(num(attr(rPr,'sz'))/100,env.tf.fontScale,ctx);
  // Keep source values, series colours and axes. Compatible Office charts
  // should use the same responsive editor and hit geometry as new charts.
  if(!el.chartTheme&&!chartProblem({...el,chartTheme:'consulting'}))el.chartTheme='consulting';
  if(el.chartTheme&&chartProblem(el)){ctx.report.note(slideNo,'图表数据不兼容：'+chartProblem(el));return null;}
  return el;
}

// Walk a spTree (or group) in z-order. Timing targets are local to the slide,
// excluding master/layout decorations, and attach to the object before Store assigns IDs.
async function readTree(tree, env, out) {
  for (const el of tree?.children || []) {
    if (!el.name) continue;
    const n = local(el.name);
    const start = out.length;
    try {
      if (n === 'sp' || n === 'cxnSp') out.push(...readSp(el, env));
      else if (n === 'pic') out.push(...readPic(el, env));
      else if (n === 'graphicFrame') out.push(...await readFrame(el, env));
      else if (n === 'grpSp') {
        const xf = xfrmOf(el);
        if (!xf) continue;
        if (xf.rot) env.ctx.report.note(env.slideNo, '旋转过的组合按未旋转的位置导入');
        const before = out.length;
        const grpFill = fillOf(kid(el, 'grpSpPr'), env.ctx, env.slideNo, env.rels);
        await readTree(el, { ...env, tf: childTransform(env.tf, xf), groupFill: grpFill?.kind === 'solid' ? grpFill : env.groupFill, inGroup: true }, out);
        if (!env.inGroup && out.length - before > 1) {
          env.ctx.report.counts.groups += 1;
          const gid = `grp${env.ctx.groupSeq++}`;
          for (let i = before; i < out.length; i++) out[i].group = gid;
        }
      } else if (n === 'AlternateContent') {
        const branch = kid(el, 'Fallback') || kid(el, 'Choice');
        if (branch) await readTree(branch, env, out);
        const model=find(kid(el,'Choice'),'model3d');
        if (model && out.length===start+1 && out[start].type==='image') {
          const target=env.rels[rattr(model,'embed')]?.target;
          const tree=captureModel(model);
          if (target?.toLowerCase().endsWith('.glb') && env.ctx.zip.file(target) && validModel(tree)) {
            out[start].model3d={media:target,tree};
            env.ctx.media.add(target);
          } else env.ctx.report.note(env.slideNo,'无法读取内嵌 3D 模型，保留封面');
        }
      } else if (n === 'contentPart') env.ctx.report.note(env.slideNo, '墨迹没有导入');
    } catch (err) {
      if (err instanceof ImportError && ['TOO_LARGE','CANCELLED'].includes(err.code)) throw err;
      env.ctx.report.note(env.slideNo, `有对象读取失败，已跳过（${String(err.message || err).slice(0, 80)}）`);
    } finally {
      if (env.motionTargets) {
        const nv = el.children.find(c => c.name && /^nv.*Pr$/.test(local(c.name)));
        const props = kid(nv, 'cNvPr'), id = shapeID(attr(props, 'id'));
        if (id !== null) {
          const name = attr(props, 'name')?.slice(0, 200);
          const targets = env.motionTargets;
          const group=n==='grpSp'||(['sp','graphicFrame'].includes(n) && out.length>start+1 && !!out[start]?.group);
          targets.set(id, targets.has(id) ? { name, ambiguous: true }
            : { name, group, paragraphs: kids(kid(el, 'txBody'), 'p').length,
                element: out.length === start + 1 || (group && !env.inGroup && out[start]?.group) ? out[start] : null });
        }
      }
    }
  }
}

// ------------------------------------------------------------------ parts
async function partXml(ctx, name) {
  if (ctx.parts.has(name)) return ctx.parts.get(name);
  const f = ctx.zip.file(name);
  if (!f) { ctx.parts.set(name, null); return null; }
  const size = f._data?.uncompressedSize;
  if (size !== undefined && size > ctx.limits.part_bytes) throw new ImportError('TOO_LARGE', `${name} 解压后超过 ${Math.round(ctx.limits.part_bytes / MB)} MB`);
  const x = await zipXml(ctx.zip, name);
  ctx.parts.set(name, x);
  return x;
}
async function relsCached(ctx, part) {
  const k = `rels:${part}`;
  if (!ctx.parts.has(k)) ctx.parts.set(k, await relsOf(ctx.zip, part));
  return ctx.parts.get(k);
}
const relOfType = (rels, suffix) => Object.values(rels).find((r) => (r.type || '').endsWith(suffix) && r.target);

// <p:transition> (plain or inside mc:AlternateContent) -> {kind, duration, direction?} for morph / fade / push.
function transitionOf(doc) {
  const all = findAll(doc, 'transition');
  if (!all.length) return null;
  for (const t of all) {
    const kids = (t.children || []).filter((c) => c.name).map((c) => [local(c.name), c]);
    const spd = { fast: 500, med: 750, slow: 1000 }[attr(t, 'spd') || 'fast'] || 700;
    const dur = Math.min(10000, Math.max(100, Math.round(num(rattr(t, 'dur') ?? attr(t, 'dur'), spd))));
    const adv = attr(t, 'advTm') !== undefined ? { advanceAfter: Math.min(600000, Math.max(0, Math.round(num(attr(t, 'advTm'), 0)))) } : {};
    if (['0','false'].includes(attr(t, 'advClick'))) adv.advanceClick = false;
    const preset=transitionSpec(kids[0]?.[1]);
    if (preset && (!['cut','pull','push','cover','wipe','fade','flash'].includes(kids[0][0]) ||
        attr(kids[0][1], 'thruBlk')==='1' || ['lu','ru','ld','rd'].includes(attr(kids[0][1],'dir'))))
      return {kind:preset.kind, duration:dur, ...adv};
    if (!kids.length || kids[0][0] === 'cut') return { kind: 'cut', duration: Math.min(10000, Math.max(0, num(rattr(t, 'dur'), 0))), ...adv };
    for (const [n, c] of kids) {
      if (n === 'flash' || n === 'fade') return { kind: n, duration: dur, ...adv };
      if (n === 'morph') return { kind: 'morph', duration: dur, ...adv };
      if (['push', 'wipe', 'cover', 'pull'].includes(n) && ['l','r','u','d'].includes(attr(c, 'dir') || 'l')) return { kind: n, duration: dur, direction: { l: 'left', r: 'right', u: 'up', d: 'down' }[attr(c, 'dir') || 'l'] || 'left', ...adv };
    }
  }
  return null;
}

function bgOf(doc, ctx, slideNo, rels) {
  const bg = find(find(doc, 'cSld'), 'bg');
  if (!bg) return null;
  const bgPr = kid(bg, 'bgPr');
  if (bgPr) return fillOf(bgPr, ctx, slideNo, rels, {keepGradient:true});
  const ref = kid(bg, 'bgRef');
  if (ref) { const c = colorChoice(firstColor(ref), ctx); return c ? { kind: 'solid', ...c } : null; }
  return null;
}

// ------------------------------------------------------------------ entry point
async function readMemory(zip) {
  for (const name of Object.keys(zip.files).filter((n) => /^customXml\/item\d+\.xml$/i.test(n))) {
    const f = zip.file(name);
    if ((f?._data?.uncompressedSize ?? 0) > MEMORY_MAX_BYTES + 4096) continue;
    const xml = await f.async('string');
    if (!xml.includes(MEMORY_NS)) continue;
    const m = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(xml);
    try { return checkMemory(JSON.parse(m ? m[1] : '')); } catch { return null; }
  }
  return null;
}
async function docInfo(ctx, core) {
  const text = (doc, name) => { const el = find(doc, name); return el ? (el.children || []).map((c) => c.text || '').join('').trim().slice(0, 120) : ''; };
  const app = await partXml(ctx, 'docProps/app.xml').catch(() => null);
  const out = {
    creator: text(core, 'creator'), lastModifiedBy: text(core, 'lastModifiedBy'), created: text(core, 'created'), modified: text(core, 'modified'),
    revision: text(core, 'revision'), application: text(app, 'Application'), totalTime: text(app, 'TotalTime'),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

export async function parsePptx(buf, { limits = importLimits(), filename = '', signal = null } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) throw new ImportError('INVALID', '文件是空的');
  if (buf.length > limits.file_bytes) throw new ImportError('TOO_LARGE', `文件超过 ${Math.round(limits.file_bytes / MB)} MB`);
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) throw new ImportError('UNSUPPORTED_TYPE', '这是旧版 .ppt 或加了密码的文件。请在 PowerPoint 里另存为 .pptx（不设密码）后再导入');
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new ImportError('UNSUPPORTED_TYPE', '不是 .pptx 文件');
  let zip;
  try { zip = await JSZip.loadAsync(buf); } catch { throw new ImportError('INVALID', '文件损坏，无法打开'); }
  return parsePackageParts(zip,{limits,filename,signal});
}

// The native export pipeline already has the exact OOXML parts in memory.
export async function parsePackageParts(zip,{limits=importLimits(),filename='',signal=null}={}){
  const cancelled=()=>{if(signal?.aborted)throw new ImportError('CANCELLED','导入已取消');};
  const names = Object.keys(zip.files);
  if (names.length > limits.max_entries) throw new ImportError('TOO_LARGE', '文件里的部件太多');
  if (names.some((n) => /vbaProject\.bin$/i.test(n))) throw new ImportError('UNSUPPORTED_TYPE', '带宏的演示文稿（.pptm）不能导入。请另存为 .pptx 后再导入');
  const ctx = { zip, limits, parts: new Map(), report: new Report(), media: new Set(), groupSeq: 1,
    vectors:new Map(),virtual:new Map(),vectorIndex:0 };
  const pres = await partXml(ctx, 'ppt/presentation.xml');
  if (!pres) throw new ImportError('UNSUPPORTED_TYPE', '不是 PowerPoint 演示文稿（缺少 ppt/presentation.xml）');

  // Slide size -> stage transform (letterboxed, centred).
  const sz = find(pres, 'sldSz');
  const cx = num(attr(sz, 'cx'), 12192000), cy = num(attr(sz, 'cy'), 6858000);
  if (cx<1||cy<1||!Number.isSafeInteger(cx)||!Number.isSafeInteger(cy))
    throw new ImportError('INVALID','演示文稿页面尺寸无效');
  const sw = cx / EMU_PX, sh = cy / EMU_PX;
  const s = Math.min(SLIDE_W / sw, SLIDE_H / sh);
  const tf0 = { ax: s / EMU_PX, ay: s / EMU_PX, bx: (SLIDE_W - sw * s) / 2, by: (SLIDE_H - sh * s) / 2, fontScale: s };
  if (Math.abs(sw / sh - SLIDE_W / SLIDE_H) > 0.01) ctx.report.note(0, `原文件页面比例是 ${(sw / sh).toFixed(2)}:1，已等比缩放并居中到 16:9，两侧或上下留白`);

  const presRels = await relsCached(ctx, 'ppt/presentation.xml');
  const sldIds = findAll(find(pres, 'sldIdLst'), 'sldId');
  if (sldIds.length > limits.max_slides) throw new ImportError('TOO_MANY', `演示文稿有 ${sldIds.length} 页，超过一次导入的上限 ${limits.max_slides} 页`);
  ctx.defaultText = find(pres, 'defaultTextStyle');

  // Theme cache per master (colour scheme, fonts, clrMap, text styles).
  const masters = new Map();
  async function masterInfo(masterPart) {
    if (masters.has(masterPart)) return masters.get(masterPart);
    const m = await partXml(ctx, masterPart);
    const mRels = await relsCached(ctx, masterPart);
    const themeRel = relOfType(mRels, '/theme');
    const theme = themeRel ? await partXml(ctx, themeRel.target) : null;
    const colors = Object.create(null);
    const scheme = find(theme, 'clrScheme');
    for (const c of scheme?.children || []) if (c.name && local(c.name)!=='extLst') {
      const color=colorChoice(firstColor(c),{scheme:key=>colors[key]});
      if (color) colors[local(c.name)]=color.hex;
      else ctx.report.note(ctx.slideNo,'母版主题颜色无法解析，已使用默认颜色');
    }
    const map = Object.create(null);
    for (const [k, v] of Object.entries(kid(m, 'clrMap')?.attrs || {})) map[local(k)] = v;
    const fontScheme = find(theme, 'fontScheme');
    const fontOf = (tag, script) => {
      const f = kid(fontScheme, tag);
      if (!f) return null;
      if (script === 'latin') return attr(kid(f, 'latin'), 'typeface') || null;
      return attr(kid(f, 'ea'), 'typeface') || attr(kids(f, 'font').find((x) => attr(x, 'script') === 'Hans'), 'typeface') || null;
    };
    const info = {
      tree: find(find(m, 'cSld'), 'spTree'), doc: m, rels: mRels,
      colors, map,
      fonts: { majorLatin: fontOf('majorFont', 'latin'), majorEa: fontOf('majorFont', 'ea'), minorLatin: fontOf('minorFont', 'latin'), minorEa: fontOf('minorFont', 'ea') },
      txStyles: { title: find(m, 'titleStyle'), body: find(m, 'bodyStyle'), other: find(m, 'otherStyle') },
    };
    masters.set(masterPart, info);
    return info;
  }
  function useMaster(info,layout,slide) {
    let map=info.map;
    for (const doc of [layout,slide]){
      const override=find(doc,'clrMapOvr');
      if (kid(override,'masterClrMapping')) map=info.map;
      const custom=kid(override,'overrideClrMapping');
      if (custom) map={...map,...custom.attrs};
    }
    ctx.scheme = (v) => {
      const alias = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
      const key = map[v] || alias[v] || v;
      const color=info.colors[key]||info.colors[alias[key]];
      return typeof color==='string' && /^[0-9A-F]{6}$/.test(color)?color:null;
    };
    ctx.fonts = info.fonts;
    ctx.themeFont = (ref) => {
      const [, kind, script] = ref.match(/^\+(mj|mn)-(lt|ea|cs)$/) || [];
      if (!kind) return null;
      const pre = kind === 'mj' ? 'major' : 'minor';
      return script === 'ea' ? info.fonts[`${pre}Ea`] || info.fonts[`${pre}Latin`] : info.fonts[`${pre}Latin`];
    };
    ctx.txStyles = info.txStyles;
  }

  const slides = [];
  const motionInputs = [];
  const slidePart = new Map(); // slide part -> index in slides (for slide-jump links)
  let firstMaster = null;
  for (let i = 0; i < sldIds.length; i++) {
    cancelled();
    const slideNo = i + 1;
    ctx.slideNo=slideNo;
    const part = presRels[rattr(sldIds[i], 'id')]?.target;
    const doc = part && await partXml(ctx, part);
    if (!doc) { ctx.report.note(slideNo, '这一页在文件里找不到，已跳过'); continue; }
    const rels = await relsCached(ctx, part);
    const layoutPart = relOfType(rels, '/slideLayout')?.target;
    const layout = layoutPart ? await partXml(ctx, layoutPart) : null;
    const layoutRels = layoutPart ? await relsCached(ctx, layoutPart) : {};
    const masterPart = relOfType(layoutRels, '/slideMaster')?.target;
    const master = masterPart ? await masterInfo(masterPart) : { tree: null, colors: {}, map: {}, fonts: {}, txStyles: {}, rels: {} };
    firstMaster ||= master;
    useMaster(master,layout,doc);
    const layoutTree = find(find(layout, 'cSld'), 'spTree');
    // p:timing media nodes: which picture loops (repeatCount) or is muted
    const timing = find(doc, 'timing');
    const mediaNodes = new Map(findAll(timing, 'cMediaNode').map((m) => [attr(find(m, 'spTgt'), 'spid'), { loop: attr(kid(m, 'cTn'), 'repeatCount') === 'indefinite', mute: truthy(attr(m, 'mute')) }]));
    const env = { ctx, tf: tf0, slideNo, rels, layoutTree, masterTree: master.tree, inherited: false, phRels: layoutRels, masterRels:master.rels, mediaNodes };
    const elements = [];

    // Background: slide > layout > master.
    let bg = bgOf(doc, ctx, slideNo, rels) || bgOf(layout, ctx, slideNo, layoutRels) || bgOf(master.doc, ctx, slideNo, master.rels);
    let background = ctx.scheme('bg1') || 'FFFFFF', backgroundMedia = null;
    if (bg?.gradient) {
      // The deck background field is a solid or a photograph. Keep gradient
      // geometry and transparency on an editable, locked bottom layer.
      elements.push({type:'shape',shape:'rect',x:r1(tf0.bx),y:r1(tf0.by),w:r1(sw*s),h:r1(sh*s),
        name:'版式：渐变背景',locked:true,layer:'background',fill:bg.gradient,lineColor:'none'});
      ctx.report.counts.inherited++;
    } else if (bg?.kind === 'solid') {
      const base=hexToRgb(background);
      background=bg.alpha===1?bg.hex:rgbToHex(hexToRgb(bg.hex).map((v,j)=>v*bg.alpha+base[j]*(1-bg.alpha)));
    }
    else if (bg?.kind === 'image') {
      // a picture background stays the slide background, so 幻灯片背景填充 shapes keep showing it
      backgroundMedia = bg.media;
      ctx.report.counts.images += 1;
    }

    // Master and layout decorations (non-placeholder shapes), unless hidden for this slide/layout.
    ctx.background=background;
    const showMaster = !off(attr(doc.children.find((c) => c.name), 'showMasterSp')) && !off(attr(layout?.children.find((c) => c.name), 'showMasterSp'));
    const deco = [];
    const decoTree = async (tree, treeRels) => {
      if (!tree) return;
      const shallow = { ...tree, children: (tree.children || []).filter((c) => c.name && ['sp', 'pic', 'grpSp', 'cxnSp', 'graphicFrame', 'AlternateContent'].includes(local(c.name)) && !phOf(c)) };
      await readTree(shallow, { ...env, rels: treeRels, inherited: true }, deco);
    };
    if (showMaster) await decoTree(master.tree, master.rels);
    await decoTree(layoutTree, layoutRels);
    for (const d of deco) { d.locked = true; d.name = `版式：${d.name || d.type}`; }
    if (deco.length) ctx.report.counts.inherited += deco.length;
    elements.push(...deco);

    const motionTargets = timing ? new Map() : null;
    await readTree(find(find(doc, 'cSld'), 'spTree'), { ...env, motionTargets }, elements);
    motionInputs.push({ timing, targets: motionTargets, slide: slideNo });

    // Title: the slide's title placeholder text.
    let title = '';
    for (const sp of findAll(find(find(doc, 'cSld'), 'spTree'), 'sp')) {
      const ph = placeholderChain(sp,env).ph;
      if (ph && phFamily(ph.type) === 'title') { title = findAll(sp, 't').map((t) => (t.children || []).map((c) => c.text || '').join('')).join('').trim(); if (title) break; }
    }
    // No title placeholder (decks made outside PowerPoint's layouts): the largest short text.
    if (!title) {
      // Real words (not a number, a percentage or one decorative letter), top of the page first.
      const cand = elements.filter((e) => {
        const t = (e.text || '').trim();
        return !e.locked && (e.type === 'text' || e.type === 'shape') && t.length >= 2 && t.length <= 60 && !t.includes('\n') && !/^[\d\s.,%+\-−×x:：/#]+$/i.test(t);
      });
      cand.sort((a, b) => (a.y < 200 ? 0 : 1) - (b.y < 200 ? 0 : 1) || b.fontSize - a.fontSize || a.y - b.y);
      if (cand[0]) title = cand[0].text.trim();
    }
    // Notes
    let notes = '';
    const notesRel = relOfType(rels, '/notesSlide');
    if (notesRel) {
      const nx = await partXml(ctx, notesRel.target);
      const parts = [];
      for (const sp of findAll(nx, 'sp')) if (phOf(sp)?.type === 'body') for (const p of findAll(kid(sp, 'txBody'), 'p')) parts.push(findAll(p, 't').map((t) => (t.children || []).map((c) => c.text || '').join('')).join(''));
      notes = parts.join('\n').replace(/\r\n?/g, '\n').replace(/\n+$/, '').slice(0, 20000);
    }
    if (off(attr(doc.children.find((c) => c.name), 'show'))) ctx.report.note(slideNo, '这一页在原文件里是隐藏页，导入后会正常显示');
    const transition = transitionOf(doc);
    if (find(doc, 'transition') && !transition) ctx.report.note(slideNo, '此页面切换超出支持范围');

    slidePart.set(part, slides.length);
    const zid = /^zppt:([A-Za-z][A-Za-z0-9_-]{0,63})$/.exec(attr(find(doc, 'cSld'), 'name') || '')?.[1];
    slides.push({ ...(zid ? { zid } : {}), sldId: attr(sldIds[i], 'id'), title: title.slice(0, 200), notes, background, ...(backgroundMedia ? { backgroundMedia } : {}), ...(transition ? { transition } : {}), elements });
    ctx.report.counts.slides += 1;
    ctx.report.counts.elements += elements.length;
  }

  // slide-jump links: part name -> index into `slides` (the store turns it into a slide id)
  for (const sl of slides) for (const e of sl.elements) {
    if (e._linkPart === undefined) continue;
    const to = slidePart.get(e._linkPart);
    delete e._linkPart;
    if (to !== undefined) { e.linkTo = to; if (e._linkHover) e.linkOn = 'hover'; }
    delete e._linkHover;
  }

  // Deck-level theme from the first master: fonts and colours for new elements.
  let deckTheme = null;
  if (firstMaster) {
    useMaster(firstMaster);
    const pick = (k) => ctx.scheme(k);
    deckTheme = { colors: {} };
    const font = firstMaster.fonts.minorEa || firstMaster.fonts.minorLatin;
    if (font) deckTheme.fontFace = font;
    for (const [k, v] of [['primary','accent1'],['accent2','accent1'],['accent','accent2'],['text','tx1'],['ink','tx1'],['background','bg1'],['bg','bg1']]) {
      const c=pick(v);
      if (c) deckTheme.colors[k]=c;
    }
  }
  // Title: docProps/core.xml dc:title, else the file name.
  const core = await partXml(ctx, 'docProps/core.xml').catch(() => null);
  const docTitle = core ? findAll(core, 'title').map((t) => (t.children || []).map((c) => c.text || '').join('')).join('').trim() : '';
  const title = (docTitle || String(filename).replace(/\.pptx$/i, '') || '导入的演示文稿').slice(0, 200);

  // Media: read the bytes once, bounded.
  const media = new Map();
  let total = 0,vectorBytesUsed=0,vectorOutput=0,vectorMs=0;
  for (const name of ctx.media) {
    cancelled();
    const vector=ctx.virtual.get(name);
    const f = zip.file(vector?.target||name);
    const size = f?._data?.uncompressedSize ?? 0;
    if(vector) {
      const m=METAFILE_LIMITS;
      const note=message=>{for(const page of vector.slides)ctx.report.note(page,vector.kind.toUpperCase()+' '+message);};
      const max=Math.min(m.bytes,m.total-vectorBytesUsed,limits.media_bytes-total);
      if(!f||size>max||max<=0||vectorMs>=m.totalMs||vectorOutput>=m.outputTotal) {
        note('静态预览超过大小或处理时间限制，已跳过');
        continue;
      }
      const start=performance.now(),deadline=start+Math.min(m.ms,m.totalMs-vectorMs);
      try {
        const input=await vectorBytes(f,max,deadline,signal);
        vectorBytesUsed+=input.length;
        const {bytes,partial}=metafilePreview(input,vector.kind,{deadline,signal});
        if (vectorOutput+bytes.length>m.outputTotal || total+Math.max(input.length,bytes.length)>limits.media_bytes) {
          note('静态预览超出本稿媒体总量限制，已跳过');
          continue;
        }
        vectorOutput+=bytes.length;
        total+=Math.max(input.length,bytes.length);
        media.set(name,bytes);
        note(partial?'已转换为静态预览，部分图形或特殊字形可能不同，请核对原稿':'已转换为静态矢量预览，文字外观依赖本机字体');
      } catch {
        cancelled();
        note('预览损坏、不支持或超出安全限制，已跳过。可在原稿中改用 PNG');
      } finally { vectorMs+=performance.now()-start; }
      continue;
    }
    const big = VIDEO_EXT.has(name.split('.').pop().toLowerCase()) ? 200 : 40;
    if (!f || size > big * MB) { ctx.report.note(0, `文件 ${name.split('/').pop()} 超过 ${big} MB，没有导入`); continue; }
    total += size;
    if (total > limits.media_bytes) throw new ImportError('TOO_LARGE', `图片总量超过 ${Math.round(limits.media_bytes / MB)} MB`);
    const bytes=await f.async('nodebuffer');
    if (name.toLowerCase().endsWith('.glb') && !glbSafe(bytes)) {ctx.report.note(0,'3D 模型包含外链或格式异常，保留封面');continue;}
    media.set(name, bytes);
  }
  // Bind after dropping unavailable media so reported targets really exist.
  const motionSource = new WeakMap();
  const animationPages = slides.map((sl, index) => {
    if(sl.backgroundMedia && !media.has(sl.backgroundMedia))delete sl.backgroundMedia;
    sl.elements = sl.elements.filter(e => (e.type !== 'image' && e.type !== 'video') || media.has(e.media));
    for (const e of sl.elements) if(e.model3d && !media.has(e.model3d.media)) delete e.model3d;
    const { timing, targets, slide } = motionInputs[index];
    if (targets) {
      const remaining = new Set(sl.elements);
      for (const target of targets.values()) if (target.element && !remaining.has(target.element)) target.element = null;
    }
    return readSlideMotions(timing, targets, { w: sw * s, h: sh * s }, slide, motionSource);
  });
  ctx.report.counts.elements=slides.reduce((n,sl)=>n+sl.elements.length,0);
  ctx.report.counts.images=slides.reduce((n,sl)=>n+Number(!!sl.backgroundMedia)+sl.elements.filter(e=>e.type==='image'||e.type==='video').length,0);

  // APP-023c: edit memory (our own exports), document properties and sections (any file).
  for (const sl of slides) sl.fp = slideFingerprint(sl);
  const memory = await readMemory(zip);
  const info = await docInfo(ctx, core);
  // Short identity from document custom properties: lets a companion history be found even
  // if an editor dropped the custom XML part but kept File > Properties > Custom.
  const customProps = await partXml(ctx, 'docProps/custom.xml').catch(() => null);
  const prop = (n) => { const el = findAll(customProps, 'property').find((x) => attr(x, 'name') === n); return el ? find(el, 'lpwstr')?.children?.map((c) => c.text || '').join('').trim() || null : null; };
  const identity = prop('zppt.export') ? { project: prop('zppt.project'), export_id: prop('zppt.export'), revision: Number(prop('zppt.revision')) || null } : null;
  const sections = [];
  const idToNo = new Map(slides.map((sl, i) => [sl.sldId, i + 1]));
  for (const sec of findAll(pres, 'section')) {
    const nos = findAll(sec, 'sldId').map((x) => idToNo.get(attr(x, 'id'))).filter(Boolean);
    sections.push({ name: String(attr(sec, 'name') || '').slice(0, 80), slides: nos });
  }
  for (const sl of slides) delete sl.sldId;
  const report = { ...ctx.report.toJSON(), animations: animationSummary(animationPages) };
  return { title, theme: deckTheme, size: { w: r1(sw), h: r1(sh) }, slides, media, report, motionSource, version: IMPORT_VERSION, memory, identity, info, sections };
}
