import { bundledFaces } from './typefaces/catalog.js';

export const MAX_FONT_BYTES = 128 * 1024 * 1024;

// CSS FontFace is registered without eager downloads. Rendering in Studio,
// the presenter or a headless browser only fetches the selected families.
if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
  for (const f of bundledFaces) {
    document.fonts.add(new FontFace(f.face, 'url("' + (f.file.startsWith('data:') ? f.file : '/studio/typefaces/' + f.file) + '")', { weight:'400', display:'swap' }));
  }
}

// Type system (APP-020): families, weights and how a weight reaches PowerPoint.
//
// OOXML text has only bold on / off. Any other weight is a separate face name
// that Windows installs (微软雅黑 Light, Segoe UI Semibold, ...). So an element
// keeps {fontFace: family, fontWeight: 100..900}; the renderer uses CSS weights
// and the exporter writes the matching face name (or bold for 700+ when the
// family has no named bold face). Import maps face names back.
//
// `office` = ships with Windows 10/11 or Office, so the PPTX opens with the
// intended face on a normal Windows PC. Other families need installing.

export const FAMILIES = [
  ...bundledFaces.map(f => ({ ...f, bundled:true, office:false, weights:{400:f.face} })),
  { face: 'Microsoft YaHei', label: '微软雅黑', script: 'cjk', kind: 'sans', office: true, weights: { 300: 'Microsoft YaHei Light', 400: 'Microsoft YaHei', 700: '' } },
  { face: 'DengXian', label: '等线', script: 'cjk', kind: 'sans', office: true, weights: { 300: 'DengXian Light', 400: 'DengXian', 700: '' } },
  { face: 'STZhongsong', label: '华文中宋', script: 'cjk', kind: 'serif', office: true, weights: { 400: 'STZhongsong', 700: '' } },
  { face: 'SimSun', label: '宋体', script: 'cjk', kind: 'serif', office: true, weights: { 400: 'SimSun', 700: '' } },
  { face: 'STXingkai', label: '华文行楷', script: 'cjk', kind: 'script', office: true, weights: { 400: 'STXingkai' } },
  { face: 'SimHei', label: '黑体', script: 'cjk', kind: 'sans', office: true, weights: { 400: 'SimHei', 700: '' } },
  { face: 'KaiTi', label: '楷体', script: 'cjk', kind: 'script', office: true, weights: { 400: 'KaiTi' } },
  { face: 'FangSong', label: '仿宋', script: 'cjk', kind: 'serif', office: true, weights: { 400: 'FangSong' } },
  { face: 'Source Han Sans SC', label: '思源黑体', script: 'cjk', kind: 'sans', office: false, weights: { 200: 'Source Han Sans SC ExtraLight', 300: 'Source Han Sans SC Light', 400: 'Source Han Sans SC', 500: 'Source Han Sans SC Medium', 700: 'Source Han Sans SC Bold', 900: 'Source Han Sans SC Heavy' } },
  { face: 'Source Han Serif SC', label: '思源宋体', script: 'cjk', kind: 'serif', office: false, weights: { 300: 'Source Han Serif SC Light', 400: 'Source Han Serif SC', 500: 'Source Han Serif SC Medium', 600: 'Source Han Serif SC SemiBold', 700: 'Source Han Serif SC Bold', 900: 'Source Han Serif SC Heavy' } },
  { face: 'Segoe UI', label: 'Segoe UI', script: 'latin', kind: 'sans', office: true, weights: { 300: 'Segoe UI Light', 350: 'Segoe UI Semilight', 400: 'Segoe UI', 600: 'Segoe UI Semibold', 700: '', 900: 'Segoe UI Black' } },
  { face: 'Bahnschrift', label: 'Bahnschrift', script: 'latin', kind: 'sans', office: true, weights: { 300: 'Bahnschrift Light', 350: 'Bahnschrift SemiLight', 400: 'Bahnschrift', 600: 'Bahnschrift SemiBold', 700: '' } },
  { face: 'Century Schoolbook', label: 'Century Schoolbook', script: 'latin', kind: 'serif', office: true, weights: { 400: 'Century Schoolbook', 700: '' } },
  { face: 'Georgia', label: 'Georgia', script: 'latin', kind: 'serif', office: true, weights: { 400: 'Georgia', 700: '' } },
  { face: 'Arial', label: 'Arial', script: 'latin', kind: 'sans', office: true, weights: { 400: 'Arial', 700: '', 900: 'Arial Black' } },
];
export const WEIGHT_NAMES = { 100: '极细', 200: '特细', 300: '细', 350: '半细', 400: '常规', 500: '中等', 600: '半粗', 700: '粗', 800: '特粗', 900: '黑' };

const byFace = new Map(FAMILIES.map((f) => [f.face, f]));
// every named face -> {family, weight}
const byName = new Map();
for (const f of FAMILIES) for (const [w, name] of Object.entries(f.weights)) if (name) byName.set(name.toLowerCase(), { face: f.face, weight: +w });
// Names PowerPoint files also use for the same faces.
for (const [alias, face] of [['微软雅黑', 'Microsoft YaHei'], ['微软雅黑 light', 'Microsoft YaHei'], ['等线', 'DengXian'], ['等线 light', 'DengXian'], ['华文中宋', 'STZhongsong'], ['宋体', 'SimSun'], ['楷体', 'KaiTi'], ['华文行楷', 'STXingkai'], ['黑体', 'SimHei'], ['仿宋', 'FangSong'], ['思源黑体', 'Source Han Sans SC'], ['思源宋体', 'Source Han Serif SC']]) {
  if (!byName.has(alias)) byName.set(alias, { face, weight: /light/.test(alias) ? 300 : 400 });
}

export const familyOf = (face) => byFace.get(face) || null;

// Stored files are local to this Studio workspace. The browser loads a face
// lazily when used by a text element, a presentation or the font browser.
const localFaces = new Map();
const stock = FAMILIES.slice();
export async function refreshWorkspaceFonts({render=false}={}){
  const token=document.querySelector('meta[name="zppt-token"]')?.content;
  if((!token&&!render)||typeof FontFace==='undefined')return;
  // The isolated renderer authenticates both requests through DevTools.
  const response=await fetch('/api/fonts',render?{}:{headers:{'x-zppt-token':token}});
  if(!response.ok){
    if(render)throw Error('Workspace fonts unavailable');
    return;
  }
  const {fonts}=await response.json();
  const incoming = new Set(fonts.map(f => f.id));
  for(const [id,font] of localFaces)if(!incoming.has(id)){
    document.fonts.delete(font);
    localFaces.delete(id);
  }
  const additions=[];
  for(const f of fonts){
    if(!localFaces.has(f.id)){
      const url='/api/fonts/'+f.id+(render?'':'?token='+encodeURIComponent(token));
      const face=new FontFace(f.face,'url("'+url+'")',{display:'swap'});
      document.fonts.add(face);
      localFaces.set(f.id,face);
    }
    additions.push({...f,local:true,weights:{400:f.face,700:''}});
  }
  const names = new Set(additions.map(f => f.face));
  const labels = new Map();
  for (const f of additions) labels.set(f.label, (labels.get(f.label) || 0) + 1);
  for (const f of additions) {
    if (labels.get(f.label) > 1 && f.face !== f.label) f.label += ' · ' + (f.nativeFace || f.face);
  }
  const collator = new Intl.Collator('zh-CN', {numeric:true});
  additions.sort((a,b) => collator.compare(a.label, b.label));
  FAMILIES.splice(0,FAMILIES.length,...additions,...stock.filter(f=>!names.has(f.face)));
  byFace.clear();
  for(const f of FAMILIES)byFace.set(f.face,f);
  window.dispatchEvent(new Event('zuvo-fonts'));
}
if(typeof document!=='undefined' && typeof location!=='undefined') {
  await refreshWorkspaceFonts().catch(()=>{});
}

/** Nearest weight the family actually has (ties go lighter). */
export function nearestWeight(face, weight) {
  const f = byFace.get(face);
  const ws = f ? Object.keys(f.weights).map(Number) : [400, 700];
  return ws.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), ws[0]);
}

/** Face name + bold flag that PowerPoint should get for this family / weight / bold. */
export function exportFace(face, weight, bold) {
  const f = byFace.get(face);
  const want = bold ? Math.max(700, weight || 0) : (weight || 400);
  if (!f) return { fontFace: face, bold: !!bold || want >= 600 };
  const w = nearestWeight(face, want);
  const name = f.weights[w];
  if (name === '') return { fontFace: f.weights[400] || face, bold: true }; // the family's bold is the b flag
  return { fontFace: name || face, bold: false };
}

/** Import: a face name from a PPTX -> {fontFace, fontWeight?} in family terms. */
export function parseFace(name, bold = false) {
  if (!name) return { fontFace: name };
  const hit = byName.get(String(name).toLowerCase());
  if (!hit) return { fontFace: name };
  const weight = bold ? Math.max(700, hit.weight) : hit.weight;
  return weight === 400 || (bold && weight === 700) ? { fontFace: hit.face } : { fontFace: hit.face, fontWeight: weight };
}

/** CSS weight for the renderer. Faces whose name carries a weight keep it. */
export function cssWeight(face, weight, bold) {
  if (bold) return String(Math.max(700, weight || 0));
  if (weight) return String(weight);
  const hit = byName.get(String(face || '').toLowerCase());
  return String(hit?.weight || 400);
}

// Theme type roles (APP-020b): a deck names a face and weight per role once
// (theme.type.heading / body / numeral / caption); a text element with `textRole` takes
// them unless it sets its own fontFace / fontWeight. Used by the Studio renderer, the
// presenter and the PPTX exporter, so all three resolve the same way.
export const TEXT_ROLES = ['heading', 'body', 'numeral', 'caption'];
export const ROLE_NAMES = { heading: '标题', body: '正文', numeral: '数字', caption: '注释' };
export function resolveType(el, theme) {
  const r = el && el.textRole && theme?.type?.[el.textRole];
  if (!r) return el;
  return { ...el, fontFace: el.fontFace || r.face || theme.fontFace, fontWeight: el.fontWeight ?? (el.bold ? el.fontWeight : r.weight) };
}

// Pairings from art-direction.md §Type, as ready type systems.
const pairing = (id, name, note, heading, body, numeral) => ({ id, name, note, type: {
  heading: {face:heading, weight:400}, body: {face:body, weight:400},
  numeral: {face:numeral, weight:400}, caption: {face:body, weight:400},
} });
export const TYPE_PRESETS = [
  { id: 'quiet-tech', name: '安静技术', note: '雅黑细体标题、常规正文、Segoe 细体数字', type: { heading: { face: 'Microsoft YaHei', weight: 300 }, body: { face: 'Microsoft YaHei', weight: 400 }, numeral: { face: 'Segoe UI', weight: 300 }, caption: { face: 'Microsoft YaHei', weight: 400 } } },
  { id: 'editorial', name: '编辑 / 人文', note: '华文中宋标题、等线细体正文、Georgia 数字', type: { heading: { face: 'STZhongsong', weight: 400 }, body: { face: 'DengXian', weight: 300 }, numeral: { face: 'Georgia', weight: 400 }, caption: { face: 'DengXian', weight: 300 } } },
  { id: 'engineering', name: '工程 / 数据', note: 'Bahnschrift 半粗标签和数字、雅黑正文、等线注释', type: { heading: { face: 'Microsoft YaHei', weight: 700 }, body: { face: 'Microsoft YaHei', weight: 400 }, numeral: { face: 'Bahnschrift', weight: 600 }, caption: { face: 'DengXian', weight: 300 } } },
  { id: 'classical', name: '古典中文', note: '楷体标题与引文、宋体正文', type: { heading: { face: 'KaiTi', weight: 400 }, body: { face: 'SimSun', weight: 400 }, numeral: { face: 'Georgia', weight: 400 }, caption: { face: 'DengXian', weight: 300 } } },
  pairing('ink','山水题签','马善政题名，宋体正文，Georgia 数字','Ma Shan Zheng','SimSun','Georgia'),
  pairing('folio','文博展签','小薇体标题，等线注解，Georgia 数字','ZCOOL XiaoWei','DengXian','Georgia'),
  pairing('industrial','工业发布','得意黑短标题，雅黑正文，Bebas 大数字','Smiley Sans Oblique','Microsoft YaHei','Bebas Neue'),
  pairing('launch','产品发布','黄油体短标题，雅黑正文，Bebas 数字','ZCOOL QingKe HuangYou','Microsoft YaHei','Bebas Neue'),
  pairing('playful','儿童科普','快乐体标题，雅黑解释，Bowlby 数字','ZCOOL KuaiLe','Microsoft YaHei','Bowlby One SC'),
  pairing('journal','旅行札记','龙藏题签，等线正文，Bebas 编号','Long Cang','DengXian','Bebas Neue'),
  pairing('speed','动势标题','得意黑自带斜势，等线正文，Bangers 数字','Smiley Sans Oblique','DengXian','Bangers'),
  pairing('festival','演出海报','快乐体标题，雅黑正文，Monoton 编号','ZCOOL KuaiLe','Microsoft YaHei','Monoton'),
  pairing('tech-art','数码视觉','得意黑标题，雅黑正文，Rubik Glitch 编号','Smiley Sans Oblique','Microsoft YaHei','Rubik Glitch'),
  pairing('sketch','速写手记','刘建毛草题字，宋体正文，Lacquer 编号','Liu Jian Mao Cao','SimSun','Lacquer'),
  pairing('forge','智能制造','滑油字标题、朱古力黑体正文、工业镂版数字','WDXL Lubrifont SC','Chocolate Classical Sans','Black Ops One'),
  pairing('classroom','课堂笔记','漫黑标题、文楷正文、等宽编号','LXGW Marker Gothic','LXGW WenKai Lite','Space Mono'),
  pairing('exhibit','艺术展陈','天穹标题、文楷正文、古典数字，适合繁体','UoqMunThenKhung','LXGW WenKai Lite','DM Serif Display'),
  pairing('round-life','生活手册','粉圆标题、朱古力黑体正文、窄体数字，适合繁体','Huninn','Chocolate Classical Sans','Anton'),
  pairing('poem','诗词节选','志莽行书大字，宋体正文，Georgia 页码','Zhi Mang Xing','SimSun','Georgia'),
];
