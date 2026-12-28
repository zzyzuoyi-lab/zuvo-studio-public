// Native PowerPoint looks PptxGenJS cannot write, spliced into each slide's
// XML after export (APP-019, tutorial techniques):
//   fill 'slide-bg'  -> <p:sp useBgFill="1"> (幻灯片背景填充)
//   gradient fill    -> <a:gradFill> (线性 / 射线, per-stop transparency)
//   shadow           -> <a:effectLst><a:outerShdw> (透明度 / 大小 / 模糊 / 角度 / 距离)
//   slide transition -> <p:transition> fade / push, morph via mc:AlternateContent (平滑)
// Objects are found by their name: the element id, or `!!<morph key>` for
// elements that pair up across slides (PowerPoint matches `!!` names in morph).

import { parsePath, PATH_BOX } from '../../studio/path.js';

import { transitionByKind } from '../../studio/office-transitions.js';
const EMU_PER_PX = 9525;
const ang = (deg) => Math.round((((deg % 360) + 360) % 360) * 60000);

/** The PowerPoint object name an element is exported under. */
export function objectNames(slide) {
  const out = new Map(), used = new Set();
  for (const el of slide.elements) {
    let name = el.morph ? `!!${el.morph}` : el.id;
    if (used.has(name)) name = el.id; // duplicate morph keys (validator error): keep the export valid
    used.add(name); out.set(el.id, name);
  }
  return out;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const xmlName = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Locate the <p:sp>/<p:pic> object called `name`: {start, end, tag}. */
function findObject(xml, name) {
  const re = new RegExp(`<p:(sp|pic)\\b[^>]*>\\s*<p:nv(?:Sp|Pic)Pr>\\s*<p:cNvPr id="\\d+" name="${escRe(xmlName(name))}"`);
  const m = re.exec(xml);
  if (!m) return null;
  const close = `</p:${m[1]}>`;
  const end = xml.indexOf(close, m.index) + close.length;
  return { start: m.index, end, tag: m[1] };
}

const color = (hex, opacity = 1) => `<a:srgbClr val="${hex}">${opacity < 1 ? `<a:alpha val="${Math.round(opacity * 100000)}"/>` : ''}</a:srgbClr>`;

export function gradFillXml(f, opacity = 1) {
  const gs = f.stops.map((st) => `<a:gs pos="${Math.round(st.pos * 100000)}">${color(st.color, (st.opacity ?? 1) * opacity)}</a:gs>`).join('');
  const shade = f.type === 'radial'
    ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>'
    : `<a:lin ang="${ang(f.angle ?? 90)}" scaled="0"/>`;
  return `<a:gradFill rotWithShape="1"><a:gsLst>${gs}</a:gsLst>${shade}</a:gradFill>`;
}

export function shadowXml(sh) {
  const size = Math.round((sh.size ?? 1) * 100000);
  return `<a:effectLst><a:outerShdw blurRad="${Math.round((sh.blur ?? 8) * EMU_PER_PX)}" dist="${Math.round((sh.distance ?? 0) * EMU_PER_PX)}" dir="${ang(sh.angle ?? 45)}" sx="${size}" sy="${size}" algn="ctr" rotWithShape="0">${color(sh.color || '000000', sh.opacity ?? 0.4)}</a:outerShdw></a:effectLst>`;
}

/** A 0..1000 box path as native <a:custGeom> (used for pictures cut to a shape). */
export function custGeomXml(d) {
  const P = (x, y) => `<a:pt x="${Math.round(x)}" y="${Math.round(y)}"/>`;
  const body = parsePath(d).map(({ cmd, args: a }) => {
    if (cmd === 'M') return `<a:moveTo>${P(a[0], a[1])}</a:moveTo>`;
    if (cmd === 'L') return `<a:lnTo>${P(a[0], a[1])}</a:lnTo>`;
    if (cmd === 'C') return `<a:cubicBezTo>${P(a[0], a[1])}${P(a[2], a[3])}${P(a[4], a[5])}</a:cubicBezTo>`;
    if (cmd === 'Q') return `<a:quadBezTo>${P(a[0], a[1])}${P(a[2], a[3])}</a:quadBezTo>`;
    return '<a:close/>';
  }).join('');
  // PowerPoint maps a picture onto the ink bounds of its custom path.
  // Two closed, zero-length segments keep the source rectangle intact even
  // when a cutout uses only the centre of the image. A move alone is ignored.
  const anchor = v => `<a:moveTo>${P(v,v)}</a:moveTo><a:lnTo>${P(v,v)}</a:lnTo><a:close/>`;
  const bounds = anchor(0)+anchor(PATH_BOX);
  const geometry = body.endsWith(bounds) ? body : body + bounds;
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="${PATH_BOX}" h="${PATH_BOX}">${geometry}</a:path></a:pathLst></a:custGeom>`;
}
/** Geometry for 裁剪为形状 (image clip). */
export function clipGeomXml(el) {
  if (el.clip === 'ellipse') return '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>';
  if (el.clip === 'roundRect') {
    const adj = Math.min(50000, Math.round(((el.radius ?? 12) / Math.max(1, Math.min(el.w, el.h))) * 100000));
    return `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`;
  }
  if (el.clip === 'custom' && el.path) return custGeomXml(el.path);
  return null;
}

// Fill elements PptxGenJS may have written directly in spPr (not inside <a:ln>).
const FILL_RE = /<a:(?:noFill\/>|solidFill>[\s\S]*?<\/a:solidFill>|gradFill[\s\S]*?<\/a:gradFill>)/;

// 三维旋转 + 透视 (perspectiveFront): lon = X 旋转, lat = Y 旋转, fov = 视角
export function scene3dXml(r3) {
  const deg = (d) => Math.round((((d % 360) + 360) % 360) * 60000);
  return `<a:scene3d><a:camera prst="perspectiveFront" fov="${Math.round((r3.perspective ?? 45) * 60000)}"><a:rot lat="${deg(r3.y || 0)}" lon="${deg(r3.x || 0)}" rev="0"/></a:camera><a:lightRig rig="threePt" dir="t"/></a:scene3d>`;
}

// Character properties are distinct from the text frame's shape fill.
// Keep text, run boundaries, fonts, bullet styling and hyperlinks editable.
function textPaint(f, pictures) {
  if (!f) return '';
  if(f.type==='stripes')return '<a:pattFill prst="dkHorz"><a:fgClr>'+color(f.color)+
    '</a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:bgClr></a:pattFill>';
  if(f.type==='picture'){
    const id=pictures?.get(f.src);
    if(!id)throw Error('缺少文字填充图片');
    const src=['l','t','r','b'].map(key=>key+'="'+Math.round(100000*(f.crop?.[key]||0))+'"').join(' ');
    return '<a:blipFill rotWithShape="1"><a:blip r:embed="'+id+'">'+imageEffectsXml(f)+
      '</a:blip><a:srcRect '+src+'/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
  }
  return typeof f==='object'?gradFillXml(f):f==='none'?'<a:noFill/>':'<a:solidFill>'+color(f)+'</a:solidFill>';
}
function paintRuns(xml, el, pictures) {
  const line = el.textOutline
    ? '<a:ln w="' + Math.round(el.textOutline.width * EMU_PER_PX) + '"><a:solidFill>' +
      color(el.textOutline.color) + '</a:solidFill><a:round/></a:ln>' : '';
  const paint = textPaint(el.textFill, pictures);
  return xml.replace(/(<a:rPr\b[^>]*>)([\s\S]*?)(<\/a:rPr>)/g, (_, start, body, end) => {
    if (line) body = body.replace(/<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/, '');
    if (paint) body = body.replace(FILL_RE, '');
    return start + line + paint + body + end;
  });
}

function patchObject(obj, el, pictures) {
  let out = el.textFill || el.textOutline ? paintRuns(obj, el, pictures) : obj;
  if (el.type === 'video' && [el.motion].flat().some(m=>m?.effect==='ppt-150')) {
    const entries = [...(el.bookmarks || [])];
    if (!entries.some(b=>b.name==='A') && [el.motion].flat().some(m=>m?.effect==='ppt-150' && !m.native))
      entries.push({name:'A',time:1000});
    const tags = entries.map(b=>`<p14:bmk name="${xmlName(b.name)}" time="${b.time}"/>`).join('');
    out = out.replace(/(<p14:media\b[^>]*)\/>/,`$1><p14:bmkLst>${tags}</p14:bmkLst></p14:media>`);
  }
  // 动作设置 → 鼠标悬停: the same jump, on hover
  // PptxGenJS writes the link twice on text: in <p:cNvPr> (self-closing) and in each run's <a:rPr> (with
  // children). The shape's becomes <a:hlinkHover>; a run's must be <a:hlinkMouseOver> (CT_TextCharacterProperties
  // has no hlinkHover). Every open and close tag is renamed, or the part is malformed.
  if (el.link?.on === 'hover') {
    const rename = (xml, to) => xml.replace(/<a:hlinkClick\b/g, `<a:${to}`).replace(/<\/a:hlinkClick>/g, `</a:${to}>`);
    out = out.replace(/(<p:cNvPr\b[^>]*>)([\s\S]*?)(<\/p:cNvPr>)/, (m, open, body, close) => open + rename(body, 'hlinkHover') + close);
    out = rename(out, 'hlinkMouseOver');
  }
  // PptxGenJS underlines hyperlinked runs; the deck (and the Studio) only underline when asked
  if (el.link && !el.underline) out = out.replace(/(<a:rPr\b[^>]*?) u="sng"/g, '$1');
  // 图片处理: picture adjustments inside the blip (a:blip children are an unordered choice),
  // and the crop as a:srcRect (replacing any crop PptxGenJS made for fit).
  if (el.type === 'image') {
    const fx = imageEffectsXml(el);
    if (fx) {
      if (/<a:blip\b[^>]*?\/>/.test(out)) out = out.replace(/<a:blip\b([^>]*?)\/>/, `<a:blip$1>${fx}</a:blip>`);
      else out = out.replace(/(<a:blip\b[^>]*>)/, `$1${fx}`);
    }
    if (el.crop) {
      const c = el.crop, pct = (v) => Math.round((v || 0) * 100000);
      const rect = `<a:srcRect l="${pct(c.l)}" t="${pct(c.t)}" r="${pct(c.r)}" b="${pct(c.b)}"/>`;
      out = out.replace(/<a:srcRect\b[^>]*\/>/, '');
      out = out.replace(/(<\/a:blip>|<a:blip\b[^>]*?\/>)/, `$1${rect}`);
    }
  }
  if (el.type === 'video' && el.videoAspect && el.w > 0 && el.h > 0) {
    const ratio = el.videoAspect / (el.w / el.h);
    const fit = el.fit || 'cover';
    // OOXML source rectangles: positive insets crop; negative ones pad.
    const horizontal = fit === 'cover' ? ratio > 1 : ratio < 1;
    const edge = Math.round(50000 * (1 - (horizontal ? 1 / ratio : ratio)));
    if (edge && fit !== 'stretch') {
      const insets = horizontal ? `l="${edge}" r="${edge}"` : `t="${edge}" b="${edge}"`;
      out = out.replace('<a:stretch>', `<a:srcRect ${insets}/><a:stretch>`);
    }
    const extension = `<a:extLst><a:ext uri="{08F812CB-27F1-4EC8-8C01-0399619D6C99}"><zp:videoFit xmlns:zp="urn:zuoyi-ppt:video" fit="${fit}" aspect="${el.videoAspect}"/></a:ext></a:extLst>`;
    out = out.replace('</p:cNvPr>', extension + '</p:cNvPr>');
  }
  const spPrStart = out.indexOf('<p:spPr');
  const spPrEnd = out.indexOf('</p:spPr>');
  if (spPrStart < 0 || spPrEnd < 0) return out;
  let spPr = out.slice(spPrStart, spPrEnd);
  const lnAt = spPr.search(/<a:ln\b/);
  let head = lnAt < 0 ? spPr : spPr.slice(0, lnAt), tail = lnAt < 0 ? '' : spPr.slice(lnAt);
  if (el.type === 'image' && (el.flipH || el.flipV)) {
    head = head.replace('<a:xfrm', `<a:xfrm${el.flipH ? ' flipH="1"' : ''}${el.flipV ? ' flipV="1"' : ''}`);
  }
  if (el.pattern && /^[a-f0-9]{6}$/i.test(el.fill)) {
    const pat = `<a:pattFill prst="${el.pattern.preset}"><a:fgClr>${color(el.fill)}</a:fgClr><a:bgClr>${color(el.pattern.background)}</a:bgClr></a:pattFill>`;
    head = head.replace(FILL_RE, pat);
  } else if (el.fill === 'slide-bg') {
    head = head.replace(FILL_RE, '');
  } else if (el.fill && typeof el.fill === 'object') {
    const g = gradFillXml(el.fill, el.opacity ?? 1);
    head = FILL_RE.test(head) ? head.replace(FILL_RE, g) : head.replace(/(<\/a:(?:prstGeom|custGeom)>)/, `$1${g}`);
  }
  if (el.type === 'image' && el.clip) {
    const g = clipGeomXml(el);
    if (g) head = head.replace(/<a:prstGeom prst="rect">\s*<a:avLst\s*\/>\s*<\/a:prstGeom>|<a:prstGeom prst="rect">\s*<a:avLst>\s*<\/a:avLst>\s*<\/a:prstGeom>/, g);
  }
  if (el.shadow) {
    tail = tail.replace(/<a:effectLst\/>|<a:effectLst>[\s\S]*?<\/a:effectLst>/, '');
    head = head.replace(/<a:effectLst\/>|<a:effectLst>[\s\S]*?<\/a:effectLst>/, '');
    tail += shadowXml(el.shadow); // effectLst follows fill and ln in spPr
  }
  if (el.softEdge) {
    // effectLst children run blur..outerShdw..softEdge: soft edge goes last
    const se = `<a:softEdge rad="${Math.round(el.softEdge * EMU_PER_PX)}"/>`;
    if (/<a:effectLst>[\s\S]*?<\/a:effectLst>/.test(tail)) tail = tail.replace('</a:effectLst>', `${se}</a:effectLst>`);
    else {
      head = head.replace(/<a:effectLst\/>|<a:effectLst>[\s\S]*?<\/a:effectLst>/, ''); tail = tail.replace(/<a:effectLst\/>/, '');
      tail += `<a:effectLst>${se}</a:effectLst>`;
    }
  }
  // Windows PowerPoint ignores a:blur as a picture blip adjustment.
  // Blur the cropped picture itself before shadow and edge effects.
  if (el.blur) {
    const blur = '<a:blur rad="' + Math.round(el.blur * EMU_PER_PX) + '" grow="0"/>';
    if (tail.includes('<a:effectLst>')) tail = tail.replace('<a:effectLst>', '<a:effectLst>' + blur);
    else if (head.includes('<a:effectLst>')) head = head.replace('<a:effectLst>', '<a:effectLst>' + blur);
    else {
      head = head.replace('<a:effectLst/>', '');
      tail = tail.replace('<a:effectLst/>', '') + '<a:effectLst>' + blur + '</a:effectLst>';
    }
  }
  if (el.rot3d || el.depth) {
    head = head.replace(/<a:scene3d>[\s\S]*?<\/a:scene3d>/, ''); tail = tail.replace(/<a:scene3d>[\s\S]*?<\/a:scene3d>/, '');
    tail += scene3dXml(el.rot3d || {x:0, y:0}); // scene3d follows effectLst
  }
  if (el.depth) {
    const bevel = Math.round(Math.min(el.depth / 2, 5) * EMU_PER_PX);
    tail += '<a:sp3d extrusionH="' + Math.round(el.depth * EMU_PER_PX) +
      '" prstMaterial="plastic"><a:bevelT w="' + bevel + '" h="' + bevel + '" prst="circle"/></a:sp3d>';
  }
  spPr = head + tail;
  out = out.slice(0, spPrStart) + spPr + out.slice(spPrEnd);
  if (el.fill === 'slide-bg') out = out.replace(/^<p:sp\b/, '<p:sp useBgFill="1"');
  return out;
}

export function transitionXml(tr) {
  if (!tr) return '';
  // 设置自动换片时间 (advTm); a click still advances too
  const adv = (tr.advanceClick === false ? ' advClick="0"' : '') + (tr.advanceAfter !== undefined ? ` advTm="${tr.advanceAfter}"` : '');
  const P14 = 'xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"';
  const MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
  const dur = Math.round(tr.duration);
  const spd = dur <= 500 ? 'fast' : dur <= 750 ? 'med' : 'slow';
  const spec=transitionByKind.get(tr.kind);
  if(spec && tr.kind!=='morph'){
    const tag='<'+spec.tag+Object.entries(spec.attrs).map(([k,v])=>` ${k}="${v}"`).join('')+'/>';
    const ns=spec.tag.split(':')[0];
    const extension = ns==='p15'?'xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main" Requires="p15"'
      :ns==='p159'?'xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"':P14+' Requires="p14"';
    return `<mc:AlternateContent ${MC}><mc:Choice ${extension}><p:transition spd="${spd}" ${P14} p14:dur="${dur}"${adv}>${tag}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}"${adv}>${ns==='p'?tag:'<p:fade/>'}</p:transition></mc:Fallback></mc:AlternateContent>`;
  }
  if (tr.kind === 'morph') {
    return `<mc:AlternateContent ${MC}><mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"><p:transition spd="slow" ${P14} p14:dur="${dur}"${adv}><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"${adv}><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>`;
  }
  const body = ['push', 'cover', 'pull', 'wipe'].includes(tr.kind) ? `<p:${tr.kind} dir="${{ left: 'l', right: 'r', up: 'u', down: 'd' }[tr.direction || 'left']}"/>`
    : tr.kind === 'cut' ? '' : tr.kind === 'flash' ? '<p14:flash/>' : '<p:fade/>';
  return `<mc:AlternateContent ${MC}><mc:Choice ${P14} Requires="p14"><p:transition spd="${spd}" p14:dur="${dur}"${adv}>${body}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}"${adv}>${tr.kind === 'flash' ? '<p:fade/>' : body}</p:transition></mc:Fallback></mc:AlternateContent>`;
}

/** Apply slide-bg fills, gradients, shadows and the transition to one slide's XML. */
export function imageEffectsXml(el) {
  const fx = [];
  if (el.transparentColor) fx.push(`<a:clrChange><a:clrFrom><a:srgbClr val="${el.transparentColor}"/></a:clrFrom><a:clrTo><a:srgbClr val="${el.transparentColor}"><a:alpha val="0"/></a:srgbClr></a:clrTo></a:clrChange>`);
  if (el.duotone) fx.push(`<a:duotone><a:srgbClr val="${el.duotone[0]}"/><a:srgbClr val="${el.duotone[1]}"/></a:duotone>`);
  if (el.grayscale) fx.push('<a:grayscl/>');
  if (el.brightness || el.contrast) fx.push(`<a:lum${el.brightness ? ` bright="${Math.round(el.brightness * 100000)}"` : ''}${el.contrast ? ` contrast="${Math.round(el.contrast * 100000)}"` : ''}/>`);
  return fx.join('');
}

export function applyEffects(xml, slide, names, report, pictures) {
  let out = xml;
  for (const el of slide.elements) {
    const rich = (el.type==='video' && !!el.motion) || el.pattern || el.flipH || (el.type === 'image' && el.flipV) || el.textFill || el.textOutline || el.depth || el.blur || (el.type === 'video' && el.videoAspect) || el.fill === 'slide-bg' || (el.fill && typeof el.fill === 'object') || el.shadow || (el.type === 'image' && (el.clip || el.brightness || el.contrast || el.grayscale || el.duotone || el.transparentColor || el.crop)) || el.rot3d || el.softEdge || el.link?.on === 'hover' || (el.link && el.text && !el.underline);
    if (!rich) continue;
    const obj = findObject(out, names.get(el.id));
    if (!obj) { report.skipped.push({ slide: slide.id, element: el.id, reason: 'object not found' }); continue; }
    const patched = patchObject(out.slice(obj.start, obj.end), el, pictures);
    out = out.slice(0, obj.start) + patched + out.slice(obj.end);
    report.native.push({ slide: slide.id, element: el.id,
      ...(el.textFill ? { textFill: el.textFill.type || el.textFill } : {}),
      ...(el.textOutline ? { textOutline: true } : {}),
      ...(el.blur ? { blur: el.blur } : {}), ...(el.depth ? { depth: el.depth } : {}), ...(el.fill === 'slide-bg' ? { fill: 'slide-bg' } : typeof el.fill === 'object' ? { fill: `gradient-${el.fill.type}` } : {}), ...(el.shadow ? { shadow: true } : {}), ...(el.type === 'image' && el.clip ? { clip: el.clip } : {}), ...(el.type === 'image' && el.brightness ? { brightness: el.brightness } : {}), ...(el.type === 'image' && (el.contrast || el.grayscale || el.duotone || el.transparentColor || el.crop) ? { picture: ['contrast', 'grayscale', 'duotone', 'transparentColor', 'crop'].filter((k) => el[k]) } : {}), ...(el.rot3d ? { rot3d: el.rot3d } : {}), ...(el.softEdge ? { softEdge: el.softEdge } : {}), ...(el.link?.on === 'hover' ? { hover: true } : {}) });
  }
  if (slide.transition) {
    out = out.replace(/<mc:AlternateContent[^>]*>\s*<mc:Choice[^>]*>\s*<p:transition[\s\S]*?<\/mc:AlternateContent>|<p:transition\b[\s\S]*?<\/p:transition>|<p:transition\b[^>]*\/>/, '');
    const t = transitionXml(slide.transition);
    out = out.includes('</p:clrMapOvr>') ? out.replace('</p:clrMapOvr>', `</p:clrMapOvr>${t}`) : out.replace(/(<p:timing\b|<\/p:sld>)/, `${t}$1`);
    report.transitions.push({ slide: slide.id, kind: slide.transition.kind, duration: slide.transition.duration, ...(slide.transition.advanceAfter !== undefined ? { advanceAfter: slide.transition.advanceAfter } : {}) });
  }
  return out;
}

/** Pixel size of a PNG / JPEG / GIF / WebP buffer, or null. */
export function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length > 10 && buf.toString('ascii', 0, 3) === 'GIF') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** Crop the background picture to `cover` the slide (PowerPoint would stretch it). */
export function coverBackground(xml, size, slideAspect = 1280 / 720) {
  if (!size || !size.w || !size.h) return xml;
  const a = size.w / size.h;
  let rect = '';
  if (a > slideAspect + 1e-3) { const cut = Math.round(((1 - slideAspect / a) / 2) * 100000); rect = `<a:srcRect l="${cut}" r="${cut}"/>`; }
  else if (a < slideAspect - 1e-3) { const cut = Math.round(((1 - a / slideAspect) / 2) * 100000); rect = `<a:srcRect t="${cut}" b="${cut}"/>`; }
  if (!rect) return xml;
  return xml.replace(/(<p:bgPr>\s*<a:blipFill[^>]*>\s*<a:blip\b[\s\S]*?<\/a:blip>)\s*<a:srcRect\/>/, `$1${rect}`);
}
