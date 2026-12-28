// Deck JSON -> native, editable PPTX via PptxGenJS (MIT).
// Every element becomes a real PowerPoint object: text boxes, preset shapes,
// pictures, tables and native charts. Nothing is rasterised.

import fs from 'node:fs';
import { tableCell } from '../../studio/table-style.js';
import {randomUUID} from 'node:crypto';
import PptxGenJSModule from 'pptxgenjs';
import JSZip from 'jszip';
import { axisRange, decimalsOf, labelFormat } from '../../studio/render.js';
import { resolveType } from '../../studio/fonts.js';
import { nativeChart,styleExtensions } from './charts.js';
import { scenarioSummary } from '../../studio/scenario.js';
import { embedInteraction } from './interaction.js';
import { controlShots } from '../render/interaction-shots.js';
import { addMotion } from './motion.js';
import { pathToPptxPoints } from '../../studio/path.js';
import { exportFace } from '../../studio/fonts.js';
import { titleLayout } from '../../studio/cover-type.js';
import { displayWidth } from './display-type.js';
import { objectNames, imageSize } from './effects.js';

const PptxGenJS = PptxGenJSModule.default || PptxGenJSModule;
const IN = (px) => +(px / 96).toFixed(4);
const PT = (px) => +(px * 0.75).toFixed(2);

const CHART = { bar: 'bar', column: 'bar', line: 'line', pie: 'pie', doughnut: 'doughnut' };

function textOpts(el, theme) {
  const o = {
    x: IN(el.x), y: IN(el.y), w: IN(el.w), h: IN(el.h),
    ...exportFace(el.fontFace || theme.fontFace, el.fontWeight, el.bold),
    fontSize: PT(el.fontSize || 18),
    color: el.color || theme.colors.text,
    italic: !!el.italic,
    align: el.align || 'left',
    valign: el.valign || 'top',
    margin: PT(el.padding ?? (el.type === 'shape' ? 8 : 4)),
    lineSpacingMultiple: el.lineHeight || 1.15,
    fit: 'none',
    wrap: true,
    lang: /[\u3400-\u9fff\uf900-\ufaff]/.test(el.text || '') ? 'zh-CN' : 'en-US', // proofing language
  };
  const singleHeading = el.type==='text' && el.textRole==='heading' && el.text?.length<=48 &&
    !el.runs?.length && !el.vertical && !el.bullets && !el.text.includes('\n') &&
    /[\u3400-\u9fff]/u.test(el.text) &&
    (displayWidth(el.text,el.fontFace,el.fontSize||18,el.letterSpacing||0)??Infinity)<=el.w-2*(el.padding??4)+1;
  if (titleLayout(el) || singleHeading) {
    // A recipient's PowerPoint may substitute a full-width CJK face for
    // an embedded condensed font. Reserve one em per character for it.
    const available = el.w - 2 * (el.padding ?? 4) - Math.max(0, el.letterSpacing || 0) * (el.text.length - 1);
    const units = [...el.text].reduce((n,ch)=>n+(ch.codePointAt(0)<128?.78:1),0);
    o.fontSize = Math.min(o.fontSize, PT(Math.max(1, available / (units + .2))));
    o.wrap = false;
  }
  if (el.letterSpacing) o.charSpacing = el.letterSpacing * .75;
  if (el.underline) o.underline = { style: 'sng' };
  if (el.vertical) o.vert = 'eaVert';
  if (el.rot) o.rotate = el.rot;
  if (el.fill && el.fill !== 'none' && el.type === 'text') o.fill = { color: el.fill };
  return o;
}

// Runs -> PptxGenJS text objects. A paragraph ends with breakLine on its last
// run; with bullets, the first run of every paragraph carries bullet:true
// (PptxGenJS starts a new <a:p> at each bulleted run).
function paragraphs(el) {
  const runs = el.runs?.length ? el.runs : [{ text: String(el.text ?? '') }];
  const paras = [[]];
  for (const r of runs) r.text.split('\n').forEach((piece, i) => { if (i > 0) paras.push([]); if (piece) paras[paras.length - 1].push({ ...r, text: piece }); });
  return paras;
}
function runOptions(r, el = {}, theme = {}) {
  const o = {};
  if (r.bold !== undefined || r.fontWeight || r.fontFace) {
    // weight lives in the face name; resolve against the element's family and weight
    const f = exportFace(r.fontFace || el.fontFace || theme.fontFace, r.fontWeight ?? (r.bold === false ? 400 : el.fontWeight), r.bold ?? (r.fontWeight ? false : el.bold));
    o.bold = f.bold; o.fontFace = f.fontFace;
  }
  if (r.italic !== undefined) o.italic = r.italic;
  if (r.underline !== undefined) o.underline = r.underline ? { style: 'sng' } : { style: 'none' };
  if (r.color) o.color = r.color;
  if (r.fontSize) o.fontSize = PT(r.fontSize);
  return o;
}
function textRuns(el, theme = {}) {
  if (!el.runs?.length && !el.bullets) return String(el.text ?? '');
  const out = [];
  const paras = paragraphs(el);
  paras.forEach((para, pi) => {
    const items = para.length ? para : [{ text: '' }];
    items.forEach((r, ri) => {
      const options = runOptions(r, el, theme);
      if (el.bullets && ri === 0) options.bullet = true;
      if (ri === items.length - 1 && pi < paras.length - 1) options.breakLine = true;
      out.push({ text: r.text, options });
    });
  });
  return out;
}

export async function exportPptx(deck, { resolveAsset, workspaceFonts, asPackage=false } = {}) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in == 1280 x 720 stage px
  pptx.title = deck.title;
  pptx.author = 'zuoyi-ppt';
  // A local version label distinguishes same-name files in Studio only.
  // Leave the original deck intact for the opt-in embedding checks.
  const aliases = new Map((workspaceFonts?.list() || []).filter(f => f.nativeFace).map(f => [f.face, f.nativeFace]));
  const officeName = item => aliases.has(item.fontFace) ? {...item, fontFace:aliases.get(item.fontFace)} : item;
  const theme = officeName(deck.theme);
  const S = pptx.ShapeType;

  // PptxGenJS expects base64 strings and expands every duplicate. For local
  // media pass short unique references and bind the original bytes once in
  // the in-memory zip, before any output can leave this function.
  const files=new Map(),parts=new Map();
  function mediaPart(file){
    if(!files.has(file)){
      const bytes=fs.readFileSync(file);
      const key='zuvo-'+randomUUID();
      parts.set(key,bytes);
      files.set(file,{bytes,base64:Buffer.from(key).toString('base64')});
    }
    return files.get(file);
  }
  const imageData = (src, id) => {
    if (src.startsWith('data:')) return { data: src.slice(5), bytes: Buffer.from(src.split(',')[1] || '', 'base64') };
    const file = resolveAsset?.(src);
    if (!file) throw new Error(`missing asset ${src} (${id})`);
    if(file.endsWith('.svg')){
      const bytes=fs.readFileSync(file);
      return {data:'image/svg+xml;base64,'+bytes.toString('base64'),bytes};
    }
    const {bytes,base64}=mediaPart(file);
    return {data:`image/${file.split('.').pop().replace('jpg','jpeg')};base64,${base64}`,bytes};
  };
  const bgSizes = new Map(), chartEntries=[];
  const controls=await controlShots(deck);
  for (const slideSpec of deck.slides) {
    const slide = pptx.addSlide();
    const bg = slideSpec.background || theme.colors.background || 'FFFFFF';
    if (typeof bg === 'object') {
      const img = imageData(bg.image, `${slideSpec.id} background`);
      slide.background = { data: img.data };
      bgSizes.set(slideSpec.id, imageSize(img.bytes));
    } else slide.background = { color: bg };
    const names = objectNames(slideSpec);

    for (const rawEl of slideSpec.elements) {
      let el = officeName(resolveType(rawEl, deck.theme));
      if (aliases.size && el.runs?.length) el = {...el, runs:el.runs.map(officeName)};
      const box = { x: IN(el.x), y: IN(el.y), w: IN(el.w), h: IN(el.h) };
      // runtime identity in PowerPoint's selection pane; `!!key` for morph pairs
      const objectName = names.get(el.id);
      // 动作 → 超链接到幻灯片 (1-based slide number; a missing target is a validation error)
      const tgt = el.link ? deck.slides.findIndex((s) => s.id === el.link.slide) : -1;
      const link = tgt >= 0 ? { hyperlink: { slide: tgt + 1 } } : {}; // 鼠标悬停 is rewritten to hlinkHover in effects.js
      switch (el.type) {
        case 'text':
          slide.addText(textRuns(el, theme), { ...textOpts(el, theme), objectName, ...link });
          break;
        case 'shape': {
          if(controls.has(el.id)){
            slide.addImage({...box,objectName,...link,data:controls.get(el.id),
              altText:el.scenario?scenarioSummary(el.scenario):el.text});
            break;
          }
          if (el.scenario) {
            slide.addText(scenarioSummary(el.scenario),{...box,objectName,shape:pptx.ShapeType.rect,
              fill:{color:'0C2131'},line:{type:'none'},fontFace:'Microsoft YaHei',
              fontSize:PT(Math.min(el.h/10,el.w/25)),color:'EDF9F8',valign:'middle',align:'center',
              paraSpaceAfter:12,margin:8,fit:'shrink'});
            break;
          }
          const o = {
            ...box,
            objectName,
            ...link,
            // slide-bg and gradients are written natively after export (effects.js)
            fill: el.fill === 'slide-bg' ? { type: 'none' } : el.fill && typeof el.fill === 'object' ? { color: el.fill.stops[0].color } : el.fill && el.fill !== 'none' ? { color: el.fill, transparency: el.opacity !== undefined ? Math.round((1 - el.opacity) * 100) : 0 } : { type: 'none' },
            line: el.lineColor && el.lineColor !== 'none' ? { color: el.lineColor, width: PT(el.lineWidth || 1) } : { type: 'none' },
          };
          if (el.rot) o.rotate = el.rot;
          if (el.shape === 'roundRect') o.rectRadius = IN(el.radius ?? 12);
          let shape = S[el.shape] || S.rect;
          if (el.shape === 'custom') {
            if (el.path) { shape = S.custGeom; o.points = pathToPptxPoints(el.path, box.w, box.h); } else shape = S.rect;
          }
          if (el.text) slide.addText(textRuns(el, theme), { ...textOpts(el, theme), ...o, shape, align: el.align || 'center', valign: el.valign || 'middle' });
          else slide.addShape(shape, o);
          break;
        }
        case 'line': {
          const line = { color: el.color || theme.colors.text, width: PT(el.width || 2) };
          if (el.dash && el.dash !== 'solid') line.dashType = el.dash === 'dot' ? 'sysDot' : 'dash';
          if (el.arrowEnd) line.endArrowType = 'triangle';
          if (el.arrowStart) line.beginArrowType = 'triangle';
          slide.addShape(S.line, { ...box, line, objectName, ...(el.rot?{rotate:el.rot}:{}), ...(el.flipV ? { flipV: true } : {}) });
          break;
        }
        case 'image': {
          const o = { ...box, objectName, altText: el.alt || '', ...link };
          const picture = imageData(el.src, el.id);
          o.data = picture.data;
          if (el.opacity !== undefined && el.opacity < 1) o.transparency = Math.round((1 - el.opacity) * 100);
          if (el.rot) o.rotate = el.rot;
          if (!el.crop && (el.fit === 'contain' || el.fit === 'cover')) {
            // PptxGenJS uses the outer dimensions as the source aspect ratio
            // and sizing.w/h as the destination. Equal boxes stretch the photo.
            const size = imageSize(picture.bytes);
            if (size?.w && size.h) { o.w = IN(size.w); o.h = IN(size.h); }
            o.sizing = { type: el.fit, w: box.w, h: box.h };
          }
          slide.addImage(o);
          break;
        }
        case 'video': {
          // 插入 → 视频. Playback (自动, 循环, 静音) is written into p:timing by motion.js.
          const file = resolveAsset?.(el.src);
          if (!file) throw new Error(`missing asset ${el.src} (${el.id})`);
          const ext = file.split('.').pop().toLowerCase();
          const o = { ...box, objectName, type: 'video', extn: ext === 'm4v' ? 'mp4' : ext, data: `video/${ext === 'mov' ? 'quicktime' : ext === 'm4v' ? 'mp4' : ext};base64,${mediaPart(file).base64}` };
          if (el.poster) o.cover = imageData(el.poster, el.id).data;
          slide.addMedia(o);
          break;
        }
        case 'table': {
          const fs_ = PT(el.fontSize || 16);
          const rows = el.rows.map((r, ri) => r.map((text,ci) => {
            const paint=tableCell(el,theme,ri,ci);
            if (paint) return {text,options:{
              color:paint.color,fill:{color:paint.background},align:paint.align,bold:paint.bold,
              border:[{type:'none'},{type:'none'},{type:'solid',pt:paint.weight,color:paint.rule},{type:'none'}]
            }};
            return { text, options:ri===0 && el.header!==false
              ? { bold:true, color:el.headerColor || 'FFFFFF',fill:{color:el.headerFill || theme.colors.primary} }
              : {color:el.color || theme.colors.text} };
          }));
          const o = { ...box, objectName, fontSize: fs_, fontFace: el.fontFace || theme.fontFace, border: { type: 'solid', pt: 0.75, color: el.borderColor || 'D0D7DE' }, valign: 'middle', margin: 4 };
          if (el.tableStyle && el.tableStyle!=='grid') o.margin=[3,6.75,3,6.75];
          if (el.colW) o.colW = el.colW.map(IN);
          slide.addTable(rows, o);
          break;
        }
        case 'chart': {
          const data = el.series.map((s) => ({ name: s.name, labels: el.categories, values: s.values }));
          const o = {
            ...box, objectName,
            showLegend: el.showLegend ?? el.series.length > 1, legendPos: 'b',
            showValue: !!el.showValues,
            showTitle: !!el.title, title: el.title || undefined,
            chartColors: el.colors || [theme.colors.primary, theme.colors.accent, '2E8B57', '8E44AD', '7F8C8D'],
            catAxisLabelFontSize: PT(el.fontSize || 14), valAxisLabelFontSize: PT(el.fontSize || 14),
            dataLabelFontSize: PT(el.fontSize || 14), legendFontSize: PT(el.fontSize || 14),
            catAxisLabelFontFace: theme.fontFace, valAxisLabelFontFace: theme.fontFace,
          };
          if (el.chartType === 'line' || Number.isFinite(el.yMin) || Number.isFinite(el.yMax)) {
            const [lo, hi] = axisRange(el, el.series.flatMap((s) => s.values));
            o.valAxisMinVal = lo; o.valAxisMaxVal = hi;
          }
          // Labels keep the data's precision (PowerPoint otherwise rounds 95.1
          // to 95). PptxGenJS takes one code per chart; seriesLabelFormats()
          // narrows it to each series after writing.
          o.dataLabelFormatCode = labelFormat(decimalsOf(el.series.flatMap((s) => s.values)));
          o.valAxisLabelFormatCode = 'General';
          if (el.chartType === 'bar') o.barDir = 'bar';
          if (el.chartType === 'column') o.barDir = 'col';
          if (el.chartType === 'pie' || el.chartType === 'doughnut') { o.showPercent = !!el.showValues; o.showValue = false; o.dataLabelFormatCode = '0%'; }
          chartEntries.push(el);
          if(el.chartTheme||!CHART[el.chartType]){
            const chart=nativeChart(el,o);
            slide.addChart(pptx.ChartType[chart.type],chart.data,chart.options);
          }else slide.addChart(pptx.ChartType[CHART[el.chartType]], data, o);
          break;
        }
        default:
          throw new Error(`cannot export element type ${el.type}`);
      }
    }
  }
  const zip=await JSZip.loadAsync(await pptx.write({outputType:'nodebuffer'}));
  const bound=new Set();
  const tokenSize = parts.size && Buffer.byteLength(parts.keys().next().value);
  if(parts.size)for(const part of zip.file(/^ppt\/media\//)){
    if(part._data?.uncompressedSize!==tokenSize)continue;
    const key=await part.async('string');
    if(!parts.has(key))continue;
    zip.file(part.name,parts.get(key),{compression:'STORE'});
    bound.add(key);
  }
  if(bound.size!==parts.size)throw Error('未能绑定完整的媒体文件，已中止导出。');
  await styleExtensions(zip,chartEntries);
  await seriesLabelFormats(zip);
  await embedInteraction(zip,deck);
  const result=await addMotion(zip,deck,{bgSizes,resolveAsset,workspaceFonts,asPackage});
  lastMotionReport=result.report;
  return asPackage?result:result.buffer;
}

// One data-label number format per series, from the values that series
// carries (the chart's cached values are what PowerPoint shows). Bar, column
// and line only: pie and doughnut labels are percentages.
export async function seriesLabelFormats(buffer) {
  const zip = buffer instanceof JSZip?buffer:await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n));
  if (!names.length) return buffer;
  for (const n of names) {
    const xml = await zip.file(n).async('string');
    if (!/<c:(barChart|lineChart)>/.test(xml)) continue;
    const out = xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
      const val = ser.match(/<c:val>[\s\S]*?<\/c:val>/);
      if (!val) return ser;
      const nums = [...val[0].matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1]);
      return ser.replace(/(<c:dLbls>\s*<c:numFmt formatCode=")[^"]*(")/, `$1${labelFormat(decimalsOf(nums))}$2`);
    });
    if (out !== xml) zip.file(n, out);
  }
  return buffer===zip?zip:zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}

// Which motions became native PowerPoint animations, and which stayed HTML-only.
export let lastMotionReport = { animated: [], skipped: [] };
