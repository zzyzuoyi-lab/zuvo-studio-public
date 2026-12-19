// Attachment content extraction (ADR-007). Turns a stored attachment into sections of
// plain text an agent can page through, keeping where each piece came from (PDF page,
// slide, worksheet, Word table). Everything runs locally: no cloud OCR or parsing.
//
// Extracted text is user data, never instructions; callers frame it that way.

import JSZip from 'jszip';

export const EXTRACTOR_VERSION = 3;

// ------------------------------------------------------------------ tiny XML tree
// OOXML parts are machine-written, well-formed XML. This non-validating parser
// handles elements, attributes, text, CDATA, comments and processing instructions.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decodeXml = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return m; } }
  return ENT[e];
}));
export function parseXml(xml) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.children.push({ text: m[1] });
    else if (m[6] !== undefined) top.children.push({ text: decodeXml(m[6]) });
    else if (m[3]) {
      if (m[2]) { // closing tag: pop to the matching element
        for (let i = stack.length - 1; i > 0; i--) if (stack[i].name === m[3]) { stack.length = i; break; }
        continue;
      }
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeXml(a[2] ?? a[3]);
      const el = { name: m[3], attrs, children: [] };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    }
  }
  return root;
}
const local = (n) => n.slice(n.indexOf(':') + 1);
// Element helpers. Iterative, document-order (pre-order) traversal: imports walk tens of
// thousands of nodes, and a recursive generator costs a frame per level per node (APP-023b).
const lname = (c) => c.l ?? (c.l = local(c.name));
const kids = (el, name) => { const out = []; for (const c of el?.children || []) if (c.name && (lname(c) === name || c.name === name)) out.push(c); return out; };
const kid = (el, name) => { for (const c of el?.children || []) if (c.name && (lname(c) === name || c.name === name)) return c; return null; };
function descendants(el) {
  const out = [];
  const stack = [];
  const push = (n) => { const ch = n?.children; if (ch) for (let i = ch.length - 1; i >= 0; i--) if (ch[i].name) stack.push(ch[i]); };
  push(el);
  while (stack.length) { const c = stack.pop(); out.push(c); push(c); }
  return out;
}
const walk = (el) => descendants(el);
const find = (el, name) => {
  const stack = [];
  const push = (n) => { const ch = n?.children; if (ch) for (let i = ch.length - 1; i >= 0; i--) if (ch[i].name) stack.push(ch[i]); };
  push(el);
  while (stack.length) { const c = stack.pop(); if (lname(c) === name) return c; push(c); }
  return null;
};
const findAll = (el, name) => {
  const out = [];
  const stack = [];
  const push = (n) => { const ch = n?.children; if (ch) for (let i = ch.length - 1; i >= 0; i--) if (ch[i].name) stack.push(ch[i]); };
  push(el);
  while (stack.length) { const c = stack.pop(); if (lname(c) === name) out.push(c); push(c); }
  return out;
};
const attr = (el, name) => {
  if (!el) return undefined;
  const a = el.attrs;
  if (name in a) return a[name];
  for (const k in a) if (local(k) === name) return a[k];
  return undefined;
};
const textOf = (el) => (el.children || []).map((c) => (c.text !== undefined ? c.text : '')).join('');

// ------------------------------------------------------------------ text decoding
// UTF-8 first (BOM stripped); GB18030 for files saved by Chinese Windows tools.
export function decodeText(buf) {
  let b = buf;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  if (b[0] === 0xff && b[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' }; } catch { /* not UTF-8 */ }
  try { return { text: new TextDecoder('gb18030', { fatal: true }).decode(b), encoding: 'gb18030' }; } catch { /* not GB18030 either */ }
  return { text: new TextDecoder('utf-8').decode(b), encoding: 'utf-8 (with invalid bytes replaced)' };
}
// PDF fonts often map CJK characters to Kangxi / CJK radical code points (⼀ for 一,
// ⻚ for 页). Kangxi radicals have NFKC forms; the supplement block needs a table
// (Unicode EquivalentUnifiedIdeograph.txt: the simplified forms seen in Chinese PDFs).
const RAD_PAIRS = '⺁厂⺓幺⺖忄⺘扌⺙攵⺝月⺟母⺠民⺡氵⺣灬⺤爫⺦丬⺨犭⺩王⺫罒⺬示⺭礻⺯糸⺰纟⺹耂⺻聿⺽臼⺾艹⺿艹⻀艹⻁虎⻂衤⻃覀⻄西⻅见⻆角⻈讠⻉贝⻋车⻌辶⻍辶⻏阝⻐钅⻑長⻒镸⻓长⻔门⻖阝⻘青⻙韦⻚页⻛风⻜飞⻝食⻠饣⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻬齐⻮齿⻰龙⻳龟';
const RAD_SUP = {};
for (let i = 0; i < RAD_PAIRS.length; i += 2) RAD_SUP[RAD_PAIRS[i]] = RAD_PAIRS[i + 1];
const fixRadicals = (s) => s.replace(/[⺀-⿟]/g, (c) => RAD_SUP[c] || c.normalize('NFKC'));

// ------------------------------------------------------------------ extractors
// Each returns { sections: [{label, locator, text}], notes: [] }.

function extractPlain(buf, kind) {
  const { text, encoding } = decodeText(buf);
  const notes = encoding === 'utf-8' ? [] : [`文本编码：${encoding}`];
  const lines = text.split(/\r?\n/);
  if (kind === 'csv') {
    const header = lines.find((l) => l.trim()) || '';
    notes.push(`CSV：${lines.filter((l) => l.trim()).length} 行（含表头）；表头：${header.slice(0, 300)}`);
  }
  return { sections: [{ label: '全文', locator: { lines: lines.length }, text }], notes };
}

async function extractPdf(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  const sections = text.map((t, i) => ({ label: `第 ${i + 1} 页`, locator: { page: i + 1 }, text: fixRadicals(t || '') }));
  const empty = sections.filter((s) => !s.text.trim()).map((s) => s.locator.page);
  const notes = [];
  if(empty.length && process.platform==='win32') {
    try{
      const {windowsText}=await import('../assets/watermark.js');
      const lines=await windowsText(buf,empty.slice(0,24));
      const recognized=[];
      for (const line of lines.trim().split(/\r?\n/)) {
        const {page,text}=JSON.parse(line);
        if (text?.trim() && empty.includes(page)) {
          sections[page-1].text=[...new Set(text.trim().split(/\r?\n/).map(l=>l.trim().replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'')))].join('\n');
          sections[page-1].locator.ocr=true;
          recognized.push(page);
        }
      }
      if(recognized.length)notes.push('本机 OCR 识别页 '+recognized.join('、')+'。请复核数字、单位和公式。');
    } catch {notes.push('本机 OCR 不可用或超时，图片页仍需核对。');}
  }
  const unread=empty.filter(n=>!sections[n-1].text.trim());
  if(unread.length)notes.push('以下页面缺少可读文字，自动 OCR 最多处理前 24 个无文字页。'+unread.join('、'));
  return {sections,notes,partial:unread.length>0};
}

async function zipXml(zip, name) {
  const f = zip.file(name);
  return f ? parseXml(await f.async('string')) : null;
}
async function relsOf(zip, partPath) {
  const dir = partPath.slice(0, partPath.lastIndexOf('/') + 1);
  const file = `${dir}_rels/${partPath.slice(dir.length)}.rels`;
  const x = await zipXml(zip, file);
  const map = {};
  for (const r of findAll(x, 'Relationship')) {
    const t = attr(r, 'Target');
    if (attr(r, 'TargetMode') === 'External') { map[attr(r, 'Id')] = { type: attr(r, 'Type'), external: t }; continue; }
    const parts = (t.startsWith('/') ? t.slice(1) : dir + t).split('/');
    const out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
    map[attr(r, 'Id')] = { type: attr(r, 'Type'), target: out.join('/') };
  }
  return map;
}

// Word: paragraphs (with heading levels) and tables in document order.
async function extractDocx(zip) {
  const doc = await zipXml(zip, 'word/document.xml');
  if (!doc) throw new Error('word/document.xml missing');
  const styles = await zipXml(zip, 'word/styles.xml');
  const styleName = {};
  for (const s of findAll(styles, 'style')) styleName[attr(s, 'styleId')] = (attr(kid(s, 'name'), 'val') || '').toLowerCase();
  const para = (p) => {
    let t = '';
    for (const el of walk(p)) {
      const n = local(el.name);
      if (n === 't') t += textOf(el);
      else if (n === 'tab') t += '\t';
      else if (n === 'br' || n === 'cr') t += '\n';
    }
    const sid = attr(find(kid(p, 'pPr'), 'pStyle'), 'val');
    const name = styleName[sid] || String(sid || '').toLowerCase();
    const h = /^(heading|标题)\s*(\d)/.exec(name) || (name === 'title' ? [0, 0, 1] : null);
    const list = find(kid(p, 'pPr'), 'numPr');
    return (h ? `${'#'.repeat(Number(h[2]) || 1)} ` : list ? '- ' : '') + t;
  };
  const lines = [];
  let tables = 0;
  const body = find(doc, 'body');
  const block = (el) => {
    const n = local(el.name);
    if (n === 'p') lines.push(para(el));
    else if (n === 'tbl') {
      tables += 1;
      lines.push(`[表格 ${tables}]`);
      for (const tr of kids(el, 'tr')) lines.push('| ' + kids(tr, 'tc').map((tc) => kids(tc, 'p').map(para).join(' / ').replace(/\|/g, '\\|')).join(' | ') + ' |');
      lines.push(`[表格 ${tables} 结束]`);
    } else if (n === 'sdt' || n === 'sdtContent' || n === 'customXml') for (const c of el.children) if (c.name) block(c);
  };
  for (const c of body?.children || []) if (c.name) block(c);
  const notes = [];
  const media = Object.keys(zip.files).filter((f) => f.startsWith('word/media/'));
  if (media.length) notes.push(`文档里有 ${media.length} 张图片，文字提取不包含图片内容`);
  if (tables) notes.push(`包含 ${tables} 个表格，已按 Markdown 表格行输出`);
  return { sections: [{ label: '正文', locator: { part: 'word/document.xml' }, text: lines.join('\n') }], notes };
}

// PowerPoint: one section per slide in presentation order: titles, text frames and tables. Exclude speaker notes.
async function extractPptx(zip) {
  const pres = await zipXml(zip, 'ppt/presentation.xml');
  if (!pres) throw new Error('ppt/presentation.xml missing');
  const rels = await relsOf(zip, 'ppt/presentation.xml');
  const ids = findAll(find(pres, 'sldIdLst'), 'sldId').map((s) => attr(s, 'id'));
  const slidePaths = findAll(find(pres, 'sldIdLst'), 'sldId').map((s) => rels[Object.entries(s.attrs).find(([k]) => local(k) === 'id' && k.includes(':'))?.[1]]?.target).filter(Boolean);
  const paraText = (p) => { let t = ''; for (const el of walk(p)) { const n = local(el.name); if (n === 't') t += textOf(el); else if (n === 'br') t += '\n'; } return t; };
  const frameText = (txBody) => kids(txBody, 'p').map(paraText).filter((t) => t.trim());
  const sections = [];
  let pics = 0;
  for (let i = 0; i < slidePaths.length; i++) {
    const sp = slidePaths[i];
    const x = await zipXml(zip, sp);
    if (!x) continue;
    const out = [];
    for (const el of walk(find(x, 'spTree'))) {
      const n = local(el.name);
      if (n === 'sp') {
        const ph = attr(find(el, 'ph'), 'type');
        const lines = frameText(find(el, 'txBody'));
        if (!lines.length) continue;
        if (ph === 'title' || ph === 'ctrTitle') out.push(`标题：${lines.join(' ')}`);
        else out.push(...lines.map((l) => `- ${l}`));
      } else if (n === 'tbl') {
        out.push('[表格]');
        for (const tr of kids(el, 'tr')) out.push('| ' + kids(tr, 'tc').map((tc) => frameText(find(tc, 'txBody')).join(' / ')).join(' | ') + ' |');
      } else if (n === 'pic') {
        pics += 1;
        const d = attr(find(el, 'cNvPr'), 'descr');
        out.push(`[图片${d ? `：${d}` : ''}]`);
      }
    }
    sections.push({ label: `第 ${i + 1} 页`, locator: { slide: i + 1, part: sp }, text: out.join('\n') });
  }
  const notes = [`共 ${ids.length} 页`];
  if (pics) notes.push(`有 ${pics} 张图片，只提取了替代文字（如有）`);
  return { sections, notes };
}

// Excel: one section per worksheet, rows as tab-separated values with row numbers.
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const colName = (i) => { let s = ''; i += 1; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
const DATE_FMT_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
export async function chartWorkbook(bytes){
  if (bytes.length>8*1024*1024) throw Error('工作簿超过 8 MB');
  const zip=await JSZip.loadAsync(bytes);
  const entries=Object.values(zip.files);
  if(entries.length>1500 || entries.reduce((sum,f)=>sum+(f._data?.uncompressedSize||0),0)>24*1024*1024)
    throw Error('工作簿解压后过大，请只保留需要的工作表');
  if(entries.some(f=>/vbaProject\.bin$/i.test(f.name)))throw Error('请选择不含宏的 xlsx');
  const {sections}=await extractXlsx(zip,true);
  if(!sections.length)throw Error('没有可用的工作表');
  return sections;
}
async function extractXlsx(zip,forChart=false) {
  const wb = await zipXml(zip, 'xl/workbook.xml');
  if (!wb) throw new Error('xl/workbook.xml missing');
  const rels = await relsOf(zip, 'xl/workbook.xml');
  const sst = await zipXml(zip, 'xl/sharedStrings.xml');
  const shared = findAll(sst, 'si').map((si) => findAll(si, 't').filter((t) => !findAll(si, 'rPh').some((ph) => [...walk(ph)].includes(t))).map(textOf).join(''));
  const styles = await zipXml(zip, 'xl/styles.xml');
  const customDate = new Set(findAll(find(styles, 'numFmts'), 'numFmt').filter((f) => /[ymd]/i.test((attr(f, 'formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''))).map((f) => Number(attr(f, 'numFmtId'))));
  const xfDate = findAll(find(styles, 'cellXfs'), 'xf').map((xf) => { const id = Number(attr(xf, 'numFmtId') || 0); return DATE_FMT_IDS.has(id) || customDate.has(id); });
  const date1904 = attr(find(wb, 'workbookPr'), 'date1904') === '1';
  const toDate = (v) => { const d = new Date(Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30) + Math.round(Number(v) * 86400000)); return Number(v) % 1 ? d.toISOString().replace('T', ' ').slice(0, 19) : d.toISOString().slice(0, 10); };
  const sections = [];
  const notes = [];
  for (const sh of findAll(find(wb, 'sheets'), 'sheet')) {
    const rid = Object.entries(sh.attrs).find(([k]) => local(k) === 'id' && k.includes(':'))?.[1];
    const target = rels[rid]?.target;
    const name = attr(sh, 'name');
    const x = target && await zipXml(zip, target);
    if (!x) { notes.push(`工作表「${name}」无法读取`); continue; }
    const rows = [];
    let maxCol = 0;
    for (const row of findAll(find(x, 'sheetData'), 'row')) {
      const cells = [];
      for (const c of kids(row, 'c')) {
        const ref = attr(c, 'r');
        const i = ref ? colIndex(ref) : cells.length;
        if(forChart&&(!Number.isInteger(i)||i<0||i>24||rows.length>500))throw Error('导入范围最多 501 行、25 列，含表头');
        const t = attr(c, 't');
        const v = kid(c, 'v') ? textOf(kid(c, 'v')) : '';
        let val = v;
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = findAll(c, 't').map(textOf).join('');
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else if (t === 'e') val = `#${v}`;
        else if (!t || t === 'n') { if (v !== '' && xfDate[Number(attr(c, 's') || 0)]) val = toDate(v); }
        cells[i] = String(val).replace(/\t/g, ' ').replace(/\r?\n/g, ' ⏎ ');
        maxCol = Math.max(maxCol, i + 1);
      }
      if (cells.some((v) => v !== undefined && v !== '')) rows.push({ r: Number(attr(row, 'r')) || rows.length + 1, cells });
    }
    if(forChart){
      if(rows.length>=2)sections.push({name,rows:rows.map(r=>Array.from({length:maxCol},(_,i)=>r.cells[i]??''))});
      continue;
    }
    const merged = findAll(find(x, 'mergeCells'), 'mergeCell').map((m) => attr(m, 'ref'));
    const head = `列：${Array.from({ length: maxCol }, (_, i) => colName(i)).join('\t')}`;
    const body = rows.map((r) => `${r.r}\t${Array.from({ length: maxCol }, (_, i) => r.cells[i] ?? '').join('\t')}`);
    sections.push({ label: `工作表「${name}」`, locator: { sheet: name, rows: rows.length, columns: maxCol }, text: [`行号\t${head.slice(3)}`, ...body, ...(merged.length ? [`合并单元格：${merged.join(', ')}`] : [])].join('\n') });
  }
  notes.push('每行开头是 Excel 行号；公式只给出最后一次保存时的计算结果');
  return { sections, notes };
}

/** Extract text sections for one attachment. kind: text|csv|pdf|docx|pptx|xlsx|image. */
export async function extract(buf, kind) {
  try {
    if (kind==='video')return {status:'video',sections:[],notes:['视频可按原文件添加至页面。'],chars:0,version:EXTRACTOR_VERSION};
    if (kind === 'image') return { status: 'image', sections: [], notes: ['图片：用 zppt_read_attachment 直接查看图像'] };
    let r;
    if (kind === 'text' || kind === 'csv') r = extractPlain(buf, kind);
    else if (kind === 'pdf') r = await extractPdf(buf);
    else {
      const zip = await JSZip.loadAsync(buf);
      r = kind === 'docx' ? await extractDocx(zip) : kind === 'pptx' ? await extractPptx(zip) : kind === 'xlsx' ? await extractXlsx(zip) : null;
      if (!r) throw new Error(`no extractor for ${kind}`);
    }
    const chars = r.sections.reduce((n, s) => n + s.text.length, 0);
    const status = !chars ? 'empty' : r.partial ? 'partial' : 'ok';
    return { status, sections: r.sections, notes: r.notes || [], chars, version: EXTRACTOR_VERSION };
  } catch (e) {
    return { status: 'failed', sections: [], notes: [`无法解析：${String(e.message || e).slice(0, 300)}`], chars: 0, version: EXTRACTOR_VERSION };
  }
}

// Shared with the PPTX importer (src/import/pptx.js), which walks the same OOXML parts.
export const ooxml = { local, kids, kid, walk, find, findAll, attr, textOf, zipXml, relsOf };
