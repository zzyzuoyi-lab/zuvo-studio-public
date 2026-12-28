// Shared slide renderer (Studio canvas, thumbnails, headless screenshots).
// Pure DOM, no framework. Units: stage px (1280x720).

import {titleLayout,renderCover} from './cover-type.js';
import { tableCell } from './table-style.js';
import { pathToSvg } from './path.js';
import { cssWeight, resolveType } from './fonts.js';
import { renderScenario,renderDeparture,isDeparture } from './scenario.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const hex = (c, fallback = 'transparent') => (!c || c === 'none' ? fallback : `#${c}`);

// Windows faces the art directions use, with the closest faces found on
// other systems, so previews keep the right texture. The PPTX keeps the
// Windows face name only.
const FALLBACK = {
  'STZhongsong': '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", serif',
  'SimSun': '"Songti SC", "Noto Serif CJK SC", serif',
  'STXingkai': '"华文行楷", "Ma Shan Zheng", "KaiTi", cursive',
  'SimHei': '"黑体", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  'KaiTi': '"Kaiti SC", "STKaiti", "AR PL UKai CN", "Noto Serif CJK SC", serif',
  'Century Schoolbook': '"TeX Gyre Schola", "C059", "Noto Serif CJK SC", serif',
  'Bahnschrift': '"DIN Alternate", "Nimbus Sans Narrow", "Noto Sans CJK SC", sans-serif',
  'Segoe UI': '"Helvetica Neue", "Nimbus Sans", "Noto Sans CJK SC", sans-serif',
  'Segoe UI Light': '"Helvetica Neue", "Nimbus Sans", "Noto Sans CJK SC", sans-serif',
  'Microsoft YaHei Light': '"PingFang SC", "Noto Sans CJK SC", sans-serif',
};
export const fontStack = (face) => `"${face}", ${FALLBACK[face] || '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif'}`;

// Slide background: a colour, or {image, color?} drawn as `cover`.
export const srcUrl = (src, assetUrl) => (src.startsWith('data:') ? src : (assetUrl ? assetUrl(src) : src));
export function paintBackground(stage, slide, theme, assetUrl) {
  const bg = slide.background || theme.colors.background;
  stage.style.background = '';
  if (bg && typeof bg === 'object') {
    stage.style.backgroundColor = hex(bg.color, '#fff');
    stage.style.backgroundImage = `url("${srcUrl(bg.image, assetUrl)}")`;
    stage.style.backgroundSize = 'cover';
    stage.style.backgroundPosition = 'center';
  } else stage.style.background = hex(bg, '#fff');
}

export function renderSlide(slide, theme, { assetUrl, container, interactive = false } = {}) {
  const stage = container || document.createElement('div');
  stage.className = 'zp-stage';
  stage.innerHTML = '';
  paintBackground(stage, slide, theme, assetUrl);
  stage.dataset.slideId = slide.id;
  const background = slide.background || theme.colors.background;
  for (const el of slide.elements) stage.appendChild(renderElement(el, theme, { assetUrl, interactive, background }));
  return stage;
}

let paintSeq = 0;
// SVG paint for a shape fill: colour, gradient, or the slide background seen
// through the shape (`slide-bg`, aligned to the slide even when the shape turns).
function shapePaint(svg, el, background, assetUrl) {
  const f = el.fill;
  if (!f || f === 'none') return 'none';
  if (el.pattern && typeof f === 'string' && /^[0-9a-f]{6}$/i.test(f)) {
    const id = 'pct-' + (++paintSeq), defs = document.createElementNS(svg.namespaceURI, 'defs');
    const amount = Math.round(Number(el.pattern.preset.slice(3)) * 64 / 100);
    let dots = '';
    for (let j = 0; j < 64; j++) {
      const x = j % 8, y = j >> 3;
      let rank = 0;
      for (let bit = 0; bit < 3; bit++) rank = rank * 4 + (((x ^ y) >> bit & 1) * 2 + (y >> bit & 1));
      if (rank < amount) dots += `M${x} ${y}h1v1h-1Z`;
    }
    defs.innerHTML = `<pattern id="${id}" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="${hex(el.pattern.background)}"/><path d="${dots}" fill="#${f}"/></pattern>`;
    svg.appendChild(defs);
    return `url(#${id})`;
  }
  if (typeof f === 'string' && f !== 'slide-bg') return `#${f}`;
  const defs = document.createElementNS(SVGNS, 'defs');
  const id = `zp-paint-${++paintSeq}`;
  if (f === 'slide-bg') {
    if (!background || typeof background === 'string') return hex(background, '#fff');
    const r = el.rot || 0;
    defs.innerHTML = `<pattern id="${id}" patternUnits="userSpaceOnUse" x="0" y="0" width="1280" height="720" patternTransform="rotate(${-r} ${el.w / 2} ${el.h / 2}) translate(${-el.x} ${-el.y})"><rect width="1280" height="720" fill="${hex(background.color, '#808080')}"/><image href="${srcUrl(background.image, assetUrl).replace(/"/g, '&quot;')}" width="1280" height="720" preserveAspectRatio="xMidYMid slice"/></pattern>`;
  } else {
    const stops = f.stops.map((st) => `<stop offset="${st.pos}" stop-color="#${st.color}" stop-opacity="${st.opacity ?? 1}"/>`).join('');
    defs.innerHTML = f.type === 'radial'
      ? `<radialGradient id="${id}" cx=".5" cy=".5" r=".71">${stops}</radialGradient>`
      : `<linearGradient id="${id}" gradientTransform="rotate(${f.angle ?? 90} .5 .5)">${stops}</linearGradient>`;
  }
  svg.appendChild(defs);
  return `url(#${id})`;
}

// Outer shadow -> CSS drop-shadow. `size` > 1 (a halo) widens the blur.
export function shadowFilter(sh, el) {
  if (!sh) return '';
  const a = (sh.angle ?? 45) * Math.PI / 180, d = sh.distance ?? 0;
  const blur = (sh.blur ?? 8) + Math.max(0, (sh.size ?? 1) - 1) * Math.min(el.w, el.h) * 0.5;
  const [r, g, b] = [0, 2, 4].map((k) => parseInt((sh.color || '000000').slice(k, k + 2), 16));
  return `drop-shadow(${(Math.cos(a) * d).toFixed(1)}px ${(Math.sin(a) * d).toFixed(1)}px ${blur.toFixed(1)}px rgba(${r},${g},${b},${sh.opacity ?? 0.4}))`;
}

// 三维旋转 + 透视 (PowerPoint perspectiveFront camera): X 旋转 turns about the vertical
// axis, Y 旋转 tilts about the horizontal one, then the flat rotation. The camera
// distance follows the 视角 (field of view, default 45°) across the object's longer side.
export function perspectiveOf(el) {
  const fov = (el.rot3d?.perspective ?? 45) * Math.PI / 180;
  return Math.round(Math.max(el.w, el.h) / (2 * Math.tan(fov / 2)) + Math.max(el.w, el.h) / 2);
}
/** CSS transform for an element; `full` writes every function so two states interpolate. */
export function transformOf(el, full = false) {
  const r3 = el.rot3d;
  const flip = el.type === 'image' && (el.flipH || el.flipV) ? ` scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})` : '';
  if (!r3 && !full) return ((el.rot ? `rotate(${el.rot}deg)` : '') + flip).trim();
  return `perspective(${perspectiveOf(el)}px) rotateY(${r3?.x || 0}deg) rotateX(${-(r3?.y || 0)}deg) rotate(${el.rot || 0}deg)${flip}`;
}

// 柔化边缘: fade the outline inwards over softEdge px (an ellipse fades radially, anything else edge by edge)
function softEdgeMask(node, el) {
  const r = el.softEdge, oval = el.clip === 'ellipse' || el.shape === 'ellipse';
  let mask;
  if (oval) mask = `radial-gradient(closest-side, #000 ${Math.max(0, 100 - (100 * r) / (Math.min(el.w, el.h) / 2)).toFixed(1)}%, transparent 100%)`;
  else {
    const g = (dir) => `linear-gradient(${dir}, transparent, #000 ${r}px, #000 calc(100% - ${r}px), transparent)`;
    mask = `${g('to right')}, ${g('to bottom')}`;
    node.style.maskComposite = 'intersect'; node.style.webkitMaskComposite = 'source-in';
  }
  node.style.maskImage = mask; node.style.webkitMaskImage = mask;
}

export function renderElement(el, theme, { assetUrl, background, interactive=false } = {}) {
  el = resolveType(el, theme);
  const node = document.createElement('div');
  node.className = `zp-el zp-${el.type}`;
  node.dataset.id = el.id;
  if (el.link) { node.dataset.link = el.link.slide; if(el.link.key){node.dataset.shortcut=el.link.key;node.setAttribute('aria-keyshortcuts',el.link.key);} if (el.link.on === 'hover') node.dataset.linkOn = 'hover'; }
  Object.assign(node.style, { left: `${el.x}px`, top: `${el.y}px`, width: `${el.w}px`, height: `${el.h}px` });
  const tf = transformOf(el);
  if (tf) node.style.transform = tf;
  if (el.locked) node.classList.add('zp-locked');
  if (el.shadow) node.style.filter = shadowFilter(el.shadow, el);
  if (el.softEdge) softEdgeMask(node, el);

  const applyText = (target) => {
    target.classList.add('zp-text-body');
    Object.assign(target.style, {
      fontFamily: fontStack(el.fontFace || theme.fontFace),
      fontSize: `${el.fontSize || 18}px`,
      letterSpacing: el.letterSpacing ? el.letterSpacing + 'px' : '',
      color: hex(el.color || theme.colors.text, '#000'),
      fontWeight: cssWeight(el.fontFace || theme.fontFace, el.fontWeight, el.bold),
      fontStyle: el.italic ? 'italic' : 'normal',
      textDecoration: el.underline ? 'underline' : 'none',
      textAlign: el.align || (el.type === 'shape' ? 'center' : 'left'),
      lineHeight: String(el.lineHeight || 1.25),
      padding: `${el.padding ?? (el.type === 'shape' ? 8 : 4)}px`,
      justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[el.valign || (el.type === 'shape' ? 'middle' : 'top')],
    });
    // 竖排: columns right-to-left, CJK upright (PowerPoint eaVert; valign top = right edge)
    if (el.vertical) target.style.writingMode = 'vertical-rl';
    const inner = document.createElement('div');
    inner.className = 'zp-text-inner';
    fillParagraphs(inner, el, theme);
    if (el.textFill && typeof el.textFill === 'object') {
      const f = el.textFill;
      if (f.type==='picture') {
        const {l=0,t=0,r=0,b=0}=f.crop||{};
        inner.style.backgroundImage='url('+JSON.stringify(srcUrl(f.src,assetUrl))+')';
        inner.style.backgroundSize=(100/(1-l-r))+'% '+(100/(1-t-b))+'%';
        inner.style.backgroundPosition=(l?100*l/(l+r):0)+'% '+(t?100*t/(t+b):0)+'%';
        if (f.duotone) inner.style.filter='url(#'+duotoneFilter(f.duotone)+')';
      } else if (f.type==='stripes') {
        inner.style.backgroundImage='repeating-linear-gradient(0deg,#'+f.color+' 0 2px,transparent 2px 4px)';
      } else {
        const stops = f.stops.map(st => '#' + st.color + Math.round(255*(st.opacity ?? 1)).toString(16).padStart(2,'0') + ' ' + st.pos*100 + '%').join(', ');
        inner.style.backgroundImage = f.type === 'radial' ? 'radial-gradient(ellipse, '+stops+')'
          : 'linear-gradient(' + ((f.angle ?? 90)+90) + 'deg, ' + stops + ')';
      }
      inner.style.backgroundClip = 'text';
      inner.style.webkitTextFillColor = 'transparent';
    } else if (el.textFill) inner.style.webkitTextFillColor = el.textFill === 'none' ? 'transparent' : '#' + el.textFill;
    if (el.textOutline) inner.style.webkitTextStroke = el.textOutline.width + 'px #' + el.textOutline.color;
    target.appendChild(inner);
  };

  switch (el.type) {
    case 'text':
      if (el.fill && el.fill !== 'none') node.style.background = hex(el.fill);
      {
        const glyphs=el.titleArt && titleLayout(el);
        if(glyphs)node.append(renderCover(el,glyphs));
        else applyText(node);
      }
      break;
    case 'shape': {
      if(isDeparture(el)){
        renderDeparture(node,el.text,interactive);
        break;
      }
      if (el.scenario) {
        renderScenario(node,el.scenario,interactive);
        break;
      }
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('class', 'zp-shape-svg');
      svg.setAttribute('viewBox', `0 0 ${el.w} ${el.h}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      const lw = el.lineColor && el.lineColor !== 'none' ? (el.lineWidth || 1) : 0;
      const p = shapeElement(el.shape || 'rect', el.w, el.h, lw, el.radius ?? 12, el.path);
      p.setAttribute('fill', shapePaint(svg, el, background, assetUrl));
      if (el.opacity !== undefined) p.setAttribute('fill-opacity', el.opacity);
      p.setAttribute('stroke', lw ? hex(el.lineColor) : 'none');
      p.setAttribute('stroke-width', lw);
      if (el.depth) {
        svg.style.overflow = 'visible';
        const steps = Math.min(24, Math.ceil(el.depth));
        for (let i = steps; i > 0; i--) {
          const edge = p.cloneNode(true);
          edge.setAttribute('transform','translate(' + (-el.depth*.32*i/steps) + ' ' + (el.depth*.67*i/steps) + ')');
          edge.setAttribute('stroke','none');
          edge.style.filter = 'brightness(.67)';
          svg.appendChild(edge);
        }
      }
      svg.appendChild(p);
      node.appendChild(svg);
      if (el.text) { const t = document.createElement('div'); t.className = 'zp-shape-text'; applyText(t); node.appendChild(t); }
      break;
    }
    case 'line': {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('class', 'zp-shape-svg');
      svg.setAttribute('viewBox', `0 0 ${Math.max(el.w, 1)} ${Math.max(el.h, 1)}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.style.overflow = 'visible';
      // a zero-size SVG does not render at all: keep straight lines 1px thick
      svg.style.minWidth = '1px'; svg.style.minHeight = '1px';
      const color = hex(el.color || theme.colors.text);
      const mid = `zp-arrow-${el.id}`;
      if (el.arrowEnd || el.arrowStart) {
        const defs = document.createElementNS(SVGNS, 'defs');
        defs.innerHTML = `<marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker>`;
        svg.appendChild(defs);
      }
      const l = document.createElementNS(SVGNS, 'line');
      const [y1, y2] = el.flipV ? [el.h, 0] : [0, el.h];
      l.setAttribute('x1', 0); l.setAttribute('y1', y1); l.setAttribute('x2', el.w); l.setAttribute('y2', y2);
      l.setAttribute('stroke', color);
      l.setAttribute('stroke-width', el.width || 2);
      l.setAttribute('vector-effect', 'non-scaling-stroke');
      if (el.dash === 'dash') l.setAttribute('stroke-dasharray', '8 6');
      if (el.dash === 'dot') l.setAttribute('stroke-dasharray', '2 4');
      if (el.arrowEnd) l.setAttribute('marker-end', `url(#${mid})`);
      if (el.arrowStart) l.setAttribute('marker-start', `url(#${mid})`);
      svg.appendChild(l);
      node.appendChild(svg);
      break;
    }
    case 'image': {
      const img = document.createElement('img');
      img.draggable = false;
      img.alt = el.alt || '';
      const srcUrl = el.src.startsWith('data:') ? el.src : (assetUrl ? assetUrl(el.src) : el.src);
      img.src = srcUrl;
      img.style.objectFit = el.fit === 'stretch' || el.crop ? 'fill' : (el.fit || 'contain');
      if (el.opacity !== undefined) img.style.opacity = el.opacity;
      // 图片校正 / 颜色: same adjustments PowerPoint applies to the blip
      const filters = [];
      if (el.blur) filters.push('blur(' + el.blur + 'px)');
      if (el.duotone) filters.push(`url(#${duotoneFilter(el.duotone)})`);
      else if (el.grayscale) filters.push('grayscale(1)');
      // 亮度: PowerPoint darkens towards black / lightens towards white
      if (el.brightness) filters.push(el.brightness < 0 ? `brightness(${1 + el.brightness})` : `brightness(${1 + el.brightness}) contrast(${1 - el.brightness * 0.5})`);
      if (el.contrast) filters.push(`contrast(${el.contrast >= 0 ? 1 + el.contrast * 2 : 1 + el.contrast})`);
      if (filters.length) img.style.filter = filters.join(' ');
      if (el.transparentColor) keyOut(img, srcUrl, el.transparentColor);
      // 裁剪: the visible part of the source fills the box
      let holder = img;
      if (el.crop) {
        const c = el.crop, fw = 1 - (c.l || 0) - (c.r || 0), fh = 1 - (c.t || 0) - (c.b || 0);
        Object.assign(img.style, { position: 'absolute', width: `${100 / fw}%`, height: `${100 / fh}%`, left: `${-(c.l || 0) / fw * 100}%`, top: `${-(c.t || 0) / fh * 100}%`, maxWidth: 'none' });
        holder = document.createElement('div');
        Object.assign(holder.style, { position: 'absolute', inset: '0', overflow: 'hidden' });
        holder.appendChild(img);
      }
      // 裁剪为形状: the picture is cut to the outline (the shadow filter on the node follows it)
      if (el.clip === 'ellipse') holder.style.clipPath = 'ellipse(50% 50% at 50% 50%)';
      else if (el.clip === 'roundRect') holder.style.clipPath = `inset(0 round ${el.radius ?? 12}px)`;
      else if (el.clip === 'custom' && el.path) { try { holder.style.clipPath = `path(evenodd, '${pathToSvg(el.path, el.w, el.h)}')`; } catch { /* invalid path: unclipped */ } }
      if (holder.style.clipPath) node.classList.add('zp-clipped');
      node.appendChild(holder);
      break;
    }
    case 'video': {
      // 插入 → 视频, 开始: 自动; muted unless muted:false, 循环播放 with loop
      const v = document.createElement('video');
      const url = (f) => (assetUrl ? assetUrl(f) : f);
      v.src = url(el.src);
      if (el.poster) v.poster = url(el.poster);
      v.muted = el.muted !== false; v.defaultMuted = v.muted;
      v.loop = Boolean(el.loop); v.autoplay = true; v.playsInline = true;
      v.setAttribute('playsinline', ''); if (v.muted) v.setAttribute('muted', '');
      v.style.objectFit = el.fit === 'stretch' ? 'fill' : (el.fit || 'cover');
      Object.assign(v.style, { width: '100%', height: '100%', display: 'block' });
      if (el.opacity !== undefined) v.style.opacity = el.opacity;
      if (el.alt) v.setAttribute('aria-label', el.alt);
      node.appendChild(v);
      break;
    }
    case 'table': {
      const table = document.createElement('table');
      table.className = 'zp-table';
      table.style.fontSize = `${el.fontSize || 16}px`;
      table.style.fontFamily = fontStack(el.fontFace || theme.fontFace);
      if (el.colW?.length) {
        const total = el.colW.reduce((a, b) => a + b, 0);
        const cg = document.createElement('colgroup');
        for (const w of el.colW) { const col = document.createElement('col'); col.style.width = `${(w / total) * 100}%`; cg.appendChild(col); }
        table.appendChild(cg);
      }
      el.rows.forEach((row, ri) => {
        const tr = document.createElement('tr');
        row.forEach((cell, ci) => {
          const td = document.createElement(ri === 0 && el.header !== false ? 'th' : 'td');
          td.textContent = cell;
          const paint = tableCell(el,theme,ri,ci);
          if (paint) {
            Object.assign(td.style,{border:'none',borderBottom:paint.weight*4/3+'px solid '+hex(paint.rule),
              background:hex(paint.background),color:hex(paint.color),textAlign:paint.align,
              fontWeight:paint.bold?'700':'400',padding:'4px 9px'});
          } else {
            td.style.borderColor = hex(el.borderColor || 'D0D7DE');
            if (ri === 0 && el.header !== false) { td.style.background = hex(el.headerFill || theme.colors.primary); td.style.color = hex(el.headerColor || 'FFFFFF'); }
            else td.style.color = hex(el.color || theme.colors.text);
          }
          tr.appendChild(td);
        });
        table.appendChild(tr);
      });
      node.appendChild(table);
      break;
    }
    case 'chart':
      node.appendChild(renderChart(el, theme));
      break;
  }
  return node;
}

// Paragraphs from runs (or plain text). Each paragraph is a block (or <li> when
// bullets); each run a <span> carrying only the styles it overrides.
export function paragraphsOf(el) {
  const runs = el.runs?.length ? el.runs : [{ text: String(el.text ?? '') }];
  const paras = [[]];
  for (const r of runs) {
    r.text.split('\n').forEach((piece, i) => {
      if (i > 0) paras.push([]);
      if (piece) paras[paras.length - 1].push({ ...r, text: piece });
    });
  }
  return paras;
}
export function fillParagraphs(inner, el, theme = {}) {
  const list = el.bullets ? document.createElement('ul') : inner;
  for (const para of paragraphsOf(el)) {
    const p = document.createElement(el.bullets ? 'li' : 'div');
    p.className = 'zp-para';
    if (!para.length) p.appendChild(document.createElement('br'));
    for (const r of para) {
      const span = document.createElement('span');
      span.textContent = r.text;
      if (r.bold !== undefined || r.fontWeight || r.fontFace) span.style.fontWeight = cssWeight(r.fontFace || el.fontFace || theme.fontFace, r.fontWeight ?? (r.bold === false ? 400 : el.fontWeight), r.bold ?? (r.fontWeight ? false : el.bold));
      if (r.italic !== undefined) span.style.fontStyle = r.italic ? 'italic' : 'normal';
      if (r.underline !== undefined) span.style.textDecoration = r.underline ? 'underline' : 'none';
      if (r.color) span.style.color = `#${r.color}`;
      if (r.fontSize) span.style.fontSize = `${r.fontSize}px`;
      if (r.fontFace) span.style.fontFamily = fontStack(r.fontFace);
      p.appendChild(span);
    }
    list.appendChild(p);
  }
  if (list !== inner) inner.appendChild(list);
}

function shapeElement(kind, w, h, lw, r, path) {
  const i = lw / 2;
  const mk = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const poly = (pts) => mk('polygon', { points: pts.map((p) => p.join(',')).join(' ') });
  switch (kind) {
    case 'custom': if (path) { try { return mk('path', { d: pathToSvg(path, w, h), 'fill-rule': 'evenodd' }); } catch { /* fall through to a rectangle */ } } break;
    case 'roundRect': return mk('rect', { x: i, y: i, width: Math.max(0, w - lw), height: Math.max(0, h - lw), rx: r, ry: r });
    case 'ellipse': return mk('ellipse', { cx: w / 2, cy: h / 2, rx: Math.max(0, w / 2 - i), ry: Math.max(0, h / 2 - i) });
    case 'triangle': return poly([[w / 2, i], [w - i, h - i], [i, h - i]]);
    case 'diamond': return poly([[w / 2, i], [w - i, h / 2], [w / 2, h - i], [i, h / 2]]);
    case 'hexagon': { const d = Math.min(w / 4, h / 2); return poly([[d, i], [w - d, i], [w - i, h / 2], [w - d, h - i], [d, h - i], [i, h / 2]]); }
    case 'chevron': { const d = Math.min(w / 3, h / 2); return poly([[i, i], [w - d, i], [w - i, h / 2], [w - d, h - i], [i, h - i], [d, h / 2]]); }
    case 'rightArrow': { const hw = Math.min(w / 2, h); return poly([[i, h * 0.25], [w - hw, h * 0.25], [w - hw, i], [w - i, h / 2], [w - hw, h - i], [w - hw, h * 0.75], [i, h * 0.75]]); }
    default: break;
  }
  return mk('rect', { x: i, y: i, width: Math.max(0, w - lw), height: Math.max(0, h - lw) });
}

import {chartSVG} from './chart-render.js';
import {chartProblem as legacyChartProblem} from './chart-model.js';
let chartId=0;
function renderChart(el, theme) {
  if(el.chartTheme || !legacyChartProblem({...el,chartTheme:'consulting'}) || !['bar','column','line','pie','doughnut'].includes(el.chartType)){
    const holder=document.createElement('div');
    try{holder.innerHTML=chartSVG(el,'zc'+(++chartId));return holder.firstElementChild}
    catch(e){holder.textContent=e.message;return holder}
  }
  const W = el.w, H = el.h;
  const colors = (el.colors || [theme.colors.primary, theme.colors.accent, '2E8B57', '8E44AD', '7F8C8D']).map((c) => `#${c}`);
  const fs = el.fontSize || 14;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'zp-chart-svg');
  const add = (tag, attrs, text) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; svg.appendChild(e); return e; };
  const textColor = `#${theme.colors.muted || '6E7781'}`;
  let top = 8;
  if (el.title) { add('text', { x: W / 2, y: fs + 4, 'text-anchor': 'middle', 'font-size': fs * 1.1, 'font-weight': 700, fill: `#${theme.colors.text}` }, el.title); top = fs * 2; }
  const legend = el.showLegend ?? el.series.length > 1;
  const bottomPad = fs * 2 + (legend ? fs * 1.8 : 0);

  if (el.chartType === 'pie' || el.chartType === 'doughnut') {
    const vals = el.series[0].values; const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = W / 2, cy = top + (H - top - (legend ? fs * 2 : 0)) / 2, r = Math.min(W, H - top - (legend ? fs * 2 : 0)) / 2 - 6;
    let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      add('path', { d: `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`, fill: colors[i % colors.length], stroke: '#fff', 'stroke-width': 2 });
      if (el.showValues) { const [tx, ty] = [cx + r * 0.62 * Math.cos((a0 + a1) / 2), cy + r * 0.62 * Math.sin((a0 + a1) / 2)]; add('text', { x: tx, y: ty + fs / 3, 'text-anchor': 'middle', 'font-size': fs, fill: '#fff', 'font-weight': 700 }, `${Math.round((v / total) * 100)}%`); }
      a0 = a1;
    });
    if (el.chartType === 'doughnut') add('circle', { cx, cy, r: r * 0.55, fill: '#fff' });
    if (legend) el.categories.forEach((c, i) => { const lx = 10 + i * (W - 20) / el.categories.length; add('rect', { x: lx, y: H - fs * 1.4, width: fs * 0.8, height: fs * 0.8, fill: colors[i % colors.length] }); add('text', { x: lx + fs, y: H - fs * 0.65, 'font-size': fs, fill: textColor }, c); });
    return svg;
  }

  const all = el.series.flatMap((s) => s.values);
  const [min, nice] = axisRange(el, all);
  const left = fs * 3.2, right = 10, bottom = H - bottomPad, plotH = bottom - top, plotW = W - left - right;
  const y = (v) => bottom - ((v - min) / ((nice - min) || 1)) * plotH;
  for (let t = 0; t <= 4; t++) {
    const v = min + ((nice - min) * t) / 4; const yy = y(v);
    add('line', { x1: left, x2: W - right, y1: yy, y2: yy, stroke: '#E5E7EB', 'stroke-width': 1 });
    add('text', { x: left - 6, y: yy + fs / 3, 'text-anchor': 'end', 'font-size': fs * 0.9, fill: textColor }, fmt(v));
  }
  const n = el.categories.length, k = el.series.length;
  const band = plotW / n;
  if (el.chartType === 'line') {
    el.series.forEach((s, si) => {
      const dp = decimalsOf(s.values);
      const pts = s.values.map((v, i) => [left + band * (i + 0.5), y(v)]);
      add('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: colors[si % colors.length], 'stroke-width': 3 });
      pts.forEach(([px, py], i) => { add('circle', { cx: px, cy: py, r: 4, fill: colors[si % colors.length] }); if (el.showValues) add('text', { x: px, y: py - 8, 'text-anchor': 'middle', 'font-size': fs * 0.9, fill: `#${theme.colors.text}` }, fmtLabel(s.values[i], dp)); });
    });
  } else {
    const gw = band * 0.7, bw = gw / k;
    el.series.forEach((s, si) => { const dp = decimalsOf(s.values); s.values.forEach((v, i) => {
      const bx = left + band * i + (band - gw) / 2 + bw * si;
      const y0 = y(Math.max(v, 0)), y1 = y(Math.min(v, 0));
      add('rect', { x: bx, y: y0, width: Math.max(1, bw - 2), height: Math.max(0, y1 - y0), fill: colors[si % colors.length], rx: 2 });
      if (el.showValues) add('text', { x: bx + bw / 2, y: y0 - 6, 'text-anchor': 'middle', 'font-size': fs * 0.9, fill: `#${theme.colors.text}` }, fmtLabel(v, dp));
    }); });
  }
  el.categories.forEach((c, i) => add('text', { x: left + band * (i + 0.5), y: bottom + fs * 1.3, 'text-anchor': 'middle', 'font-size': fs, fill: textColor }, c));
  add('line', { x1: left, x2: W - right, y1: y(0), y2: y(0), stroke: '#9CA3AF', 'stroke-width': 1 });
  if (legend) el.series.forEach((s, si) => { const lx = left + si * 160; add('rect', { x: lx, y: H - fs * 1.3, width: fs * 0.8, height: fs * 0.8, fill: colors[si % colors.length] }); add('text', { x: lx + fs * 1.1, y: H - fs * 0.55, 'font-size': fs, fill: textColor }, s.name); });
  return svg;
}
// Line charts zoom to the data (a 0-based axis flattens trends); bars keep 0.
export function axisRange(el, all) {
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  if (el.chartType === 'line' && all.length) {
    const dmin = Math.min(...all), dmax = Math.max(...all), pad = (dmax - dmin || Math.abs(dmax) || 1) * 0.15;
    lo = dmin >= 0 ? Math.max(0, dmin - pad) : dmin - pad; hi = dmax + pad;
    const step = niceStep((hi - lo) / 4); lo = Math.floor(lo / step) * step; hi = lo + step * Math.ceil((hi - lo) / step);
  } else hi = niceMax(hi);
  if (Number.isFinite(el.yMin)) lo = el.yMin;
  if (Number.isFinite(el.yMax)) hi = el.yMax;
  return [lo, hi];
}
function niceStep(v) { const p = 10 ** Math.floor(Math.log10(v || 1)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
function fmt(v) { return Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : `${+v.toFixed(2)}`; }
// Data labels keep each series' own precision (max decimals written in that
// series, at most 3), so 694.4 and 0.006 in two series read as written. The
// PPTX exporter writes the same rule per series (labelFormat below).
export function decimalsOf(values) {
  let d = 0;
  for (const v of values) {
    const s = String(v);
    if (/e/i.test(s)) return 3;
    d = Math.max(d, (s.split('.')[1] || '').length);
  }
  return Math.min(3, d);
}
export function labelFormat(d) { return d ? `#,##0.${'0'.repeat(d)}` : '#,##0'; }
function fmtLabel(v, d) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }

// ---------------------------------------------------------------- picture colour helpers
// 重新着色 (duotone): one shared SVG filter per colour pair, mapping luminance from the
// dark colour to the light one, as PowerPoint's a:duotone does.
const duo = new Map();
function duotoneFilter([dark, light]) {
  const id = `zd-${dark}-${light}`.toLowerCase();
  if (duo.has(id) || typeof document === 'undefined') return id;
  let defs = document.getElementById('zppt-filter-defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    defs.id = 'zppt-filter-defs';
    defs.setAttribute('aria-hidden', 'true');
    defs.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    document.body.appendChild(defs);
  }
  const ch = (hex, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255;
  const f = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  f.id = id; f.setAttribute('color-interpolation-filters', 'sRGB');
  f.innerHTML = `<feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0 0 0 1 0"/>
    <feComponentTransfer><feFuncR type="table" tableValues="${ch(dark, 0)} ${ch(light, 0)}"/><feFuncG type="table" tableValues="${ch(dark, 1)} ${ch(light, 1)}"/><feFuncB type="table" tableValues="${ch(dark, 2)} ${ch(light, 2)}"/></feComponentTransfer>`;
  defs.appendChild(f);
  duo.set(id, true);
  return id;
}
// 设置透明色: pixels close to one colour become transparent (PowerPoint a:clrChange uses a
// small tolerance too). Done once per picture and colour, then reused.
const keyed = new Map();
function keyOut(img, url, hex) {
  const k = `${url}|${hex}`;
  if (keyed.has(k)) { img.src = keyed.get(k); return; }
  const src = new Image();
  src.crossOrigin = 'anonymous';
  src.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = src.naturalWidth; c.height = src.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      const r = parseInt(hex.slice(0, 2), 16), gg = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - r) + Math.abs(p[i + 1] - gg) + Math.abs(p[i + 2] - b) < 30) p[i + 3] = 0;
      g.putImageData(d, 0, 0);
      const out = c.toDataURL('image/png');
      keyed.set(k, out);
      img.src = out;
    } catch { /* tainted or too large: shown without the key colour removed */ }
  };
  src.src = url;
}
