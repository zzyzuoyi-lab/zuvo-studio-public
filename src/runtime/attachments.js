// Studio attachments (ADR-007): files and images the user sends to the agent with an
// instruction. Stored per project under projects/<id>/attachments/<att_id>/:
//   file          the original bytes (never named after the upload, so no path tricks)
//   meta.json     id, display name, type, size, sha256, jobs that reference it
//   extract.json  cached text sections (PDF pages, slides, sheets) for agents
// Storage is local. Approved requests may share data with the selected model.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { RuntimeError } from './deck.js';
import { extract, EXTRACTOR_VERSION } from './extract.js';

const MB = 1024 * 1024;
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
/** Limits, configurable through the environment (sizes in MB). */
export function attachmentLimits(env = process.env) {
  return {
    file_bytes: Math.round(num(env.ZPPT_ATTACH_MAX_MB, 128) * MB),
    job_bytes: Math.round(num(env.ZPPT_ATTACH_JOB_MAX_MB, 512) * MB),
    job_count: Math.round(num(env.ZPPT_ATTACH_MAX_FILES, 100)),
    image_read_bytes: Math.round(num(env.ZPPT_ATTACH_IMAGE_READ_MB, 20) * MB),
  };
}

// ext -> [kind, mime]. Anything not listed is refused.
const CODE = ['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'py', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'html', 'htm', 'css', 'scss', 'less', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'java', 'kt', 'go', 'rs', 'rb', 'php', 'swift', 'cs', 'sql', 'r', 'lua', 'vue', 'svelte', 'log', 'tsv', 'rst', 'tex'];
export const TYPES = {
  png: ['image', 'image/png'], jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'], webp: ['image', 'image/webp'], gif: ['image', 'image/gif'],
  mp4:['video','video/mp4'],m4v:['video','video/mp4'],mov:['video','video/quicktime'],webm:['video','video/webm'],
  ppsx:['pptx','application/vnd.openxmlformats-officedocument.presentationml.slideshow'],
  pdf: ['pdf', 'application/pdf'],
  docx: ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  csv: ['csv', 'text/csv'], txt: ['text', 'text/plain'], md: ['text', 'text/markdown'], markdown: ['text', 'text/markdown'], json: ['text', 'application/json'],
  ...Object.fromEntries(CODE.map((e) => [e, ['text', 'text/plain']])),
};
const BLOCKED = new Set(['exe', 'dll', 'bat', 'cmd', 'ps1', 'psm1', 'sh', 'bash', 'msi', 'com', 'scr', 'vbs', 'vbe', 'jse', 'wsf', 'lnk', 'jar', 'app', 'apk', 'reg', 'hta', 'cpl', 'sys', 'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso', 'docm', 'xlsm', 'pptm', 'dotm', 'xltm', 'potm']);
export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(',');

const ATT_ID = /^att_[0-9a-f]{16}$/;
const err = (code, message) => new RuntimeError(code, message);

/** A display name safe to show and to send in a download header. Never used as a path. */
export function cleanName(raw) {
  let n = String(raw || '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*‪-‮⁦-⁩]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').trim();
  if (n.length > 120) { const ext = path.extname(n).slice(0, 12); n = n.slice(0, 120 - ext.length) + ext; }
  return n || 'attachment';
}

const startsWith = (b, bytes, at = 0) => bytes.every((x, i) => b[at + i] === x);
const ascii = (b, s, at = 0) => b.length >= at + s.length && b.toString('latin1', at, at + s.length) === s;
/** Executable or archive signatures that must never be accepted, whatever the name says. */
function dangerousMagic(b) {
  if (ascii(b, 'MZ')) return 'Windows 可执行文件';
  if (startsWith(b, [0x7f, 0x45, 0x4c, 0x46])) return 'ELF 可执行文件';
  if (startsWith(b, [0xcf, 0xfa, 0xed, 0xfe]) || startsWith(b, [0xca, 0xfe, 0xba, 0xbe])) return 'macOS 可执行文件';
  if (ascii(b, 'Rar!') || startsWith(b, [0x37, 0x7a, 0xbc, 0xaf])) return '压缩包';
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0])) return '旧版 Office 或 OLE 文件（请另存为 docx/xlsx/pptx）';
  return null;
}
/** Image size from the header (PNG, JPEG, GIF, WEBP), without decoding. */
export function imageSize(b) {
  try {
    if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (ascii(b, 'GIF8')) return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (ascii(b, 'RIFF') && ascii(b, 'WEBP', 8)) {
      if (ascii(b, 'VP8X', 12)) return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (ascii(b, 'VP8L', 12)) { const v = b.readUInt32LE(21); return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) }; }
      if (ascii(b, 'VP8 ', 12)) return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i += 1; continue; }
        const mk = b[i + 1];
        if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* truncated header */ }
  return null;
}

/**
 * Check that the bytes really are what the extension says. Returns {kind, mime, ext, info}
 * or throws UNSUPPORTED_TYPE / TYPE_MISMATCH.
 */
export async function sniff(buf, name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  if (BLOCKED.has(ext)) throw err('UNSUPPORTED_TYPE', `不支持 .${ext} 文件：可执行文件、脚本、压缩包和带宏的 Office 文件都不接收`);
  const t = Object.hasOwn(TYPES,ext)?TYPES[ext]:null;
  if (!t) throw err('UNSUPPORTED_TYPE', ext ? `不支持 .${ext} 文件` : '文件没有扩展名，无法判断类型');
  const [kind, mime] = t;
  const bad = dangerousMagic(buf);
  if (bad) throw err('TYPE_MISMATCH', `文件内容是${bad}，与扩展名 .${ext} 不符`);
  const mismatch = (what) => err('TYPE_MISMATCH', `文件内容不是${what}（扩展名是 .${ext}）`);
  if (kind === 'image') {
    const ok = { png: startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), jpg: startsWith(buf, [0xff, 0xd8, 0xff]), gif: ascii(buf, 'GIF87a') || ascii(buf, 'GIF89a'), webp: ascii(buf, 'RIFF') && ascii(buf, 'WEBP', 8) };
    ok.jpeg = ok.jpg;
    if (!ok[ext]) {
      // A screenshot saved as .png that is really a JPEG is still an image; record the real type.
      const real = Object.entries(ok).find(([, v]) => v)?.[0];
      if (!real) throw mismatch('图片');
      return { kind, mime: TYPES[real][1], ext, info: { ...imageSize(buf), real_format: real } };
    }
    return { kind, mime, ext, info: imageSize(buf) || {} };
  }
  if (kind==='video') {
    if (ext==='webm'? !startsWith(buf,[0x1a,0x45,0xdf,0xa3]) : !ascii(buf,'ftyp',4)) throw mismatch('视频');
    return {kind,mime,ext,info:{}};
  }
  if (kind === 'pdf') {
    if (!buf.subarray(0, 1024).toString('latin1').includes('%PDF-')) throw mismatch('PDF');
    return { kind, mime, ext, info: {} };
  }
  if (kind === 'docx' || kind === 'xlsx' || kind === 'pptx') {
    if (!startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) throw mismatch(`Office ${ext.toUpperCase()} 文件`);
    let zip;
    try { zip = await JSZip.loadAsync(buf); } catch { throw mismatch(`完整的 ${ext.toUpperCase()} 文件（压缩结构损坏）`); }
    const main = { docx: 'word/document.xml', xlsx: 'xl/workbook.xml', pptx: 'ppt/presentation.xml' }[kind];
    if (!zip.file('[Content_Types].xml') || !zip.file(main)) throw mismatch(`${ext.toUpperCase()} 文件`);
    if (Object.keys(zip.files).some((f) => /vbaProject\.bin$/i.test(f))) throw err('UNSUPPORTED_TYPE', '文件里带宏（VBA），不接收。请另存为不含宏的版本');
    const entries = Object.keys(zip.files).length;
    if (entries > 20000) throw err('UNSUPPORTED_TYPE', '文件内部条目过多');
    return { kind, mime, ext, info: { entries } };
  }
  // text / csv / code: no NUL bytes, decodes as text
  const head = buf.subarray(0, 65536);
  const utf16 = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff);
  if (!utf16 && head.includes(0)) throw mismatch('文本');
  return { kind, mime, ext, info: {} };
}

export class Attachments {
  constructor(projectDir, projectId, limits = attachmentLimits()) {
    this.dir = path.join(projectDir, 'attachments');
    this.projectId = projectId;
    this.limits = limits;
    this.pending = new Map(); // id -> extraction promise
    this.readers = 0;
    this.queue = [];
  }
  _dir(id) {
    if (!ATT_ID.test(id || '')) throw err('NOT_FOUND', `attachment ${id} not found`);
    return path.join(this.dir, id);
  }
  _write(file, data) {
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  }
  get(id) {
    const d = this._dir(id);
    let meta;
    try { meta = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')); } catch { throw err('NOT_FOUND', `attachment ${id} not found in project ${this.projectId}`); }
    if (meta.project_id !== this.projectId || meta.id !== id) throw err('NOT_FOUND', `attachment ${id} not found in project ${this.projectId}`);
    if (!fs.existsSync(path.join(d, 'file'))) return { ...meta, status: 'missing' };
    return meta;
  }
  list() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter((n) => ATT_ID.test(n)).map((n) => { try { return this.get(n); } catch { return null; } }).filter(Boolean)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  /** Store one upload. Atomic: the directory appears only when file and meta are complete. */
  async add(buf, rawName, { declaredMime = null } = {}) {
    if (!buf.length) throw err('INVALID', '文件是空的');
    if (buf.length > this.limits.file_bytes) throw err('TOO_LARGE', `文件超过单个上限 ${Math.round(this.limits.file_bytes / MB)} MB`);
    const name = cleanName(rawName);
    const t = await sniff(buf, name);
    const id = `att_${crypto.randomBytes(8).toString('hex')}`;
    const meta = {
      id, project_id: this.projectId, name, ext: t.ext, kind: t.kind, mime: t.mime, declared_mime: declaredMime ? String(declaredMime).slice(0, 100) : null,
      size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), created_at: new Date().toISOString(),
      status: 'ready', storage: { file: 'file', version: 1 }, info: t.info || {}, job_ids: [],
    };
    fs.mkdirSync(this.dir, { recursive: true });
    const staging = path.join(this.dir, `.${id}.${process.pid}.tmp`);
    fs.mkdirSync(staging);
    try {
      fs.writeFileSync(path.join(staging, 'file'), buf);
      fs.writeFileSync(path.join(staging, 'meta.json'), JSON.stringify(meta, null, 1));
      fs.renameSync(staging, path.join(this.dir, id));
    } catch (e) { fs.rmSync(staging, { recursive: true, force: true }); throw e; }
    // Extract now in the background so the agent's first read is fast; reads await it.
    if (!['image','video'].includes(t.kind))this.extraction(id).catch(() => {});
    return this.get(id);
  }
  content(id) {
    const meta = this.get(id);
    if (meta.status !== 'ready') throw err('NOT_FOUND', `attachment ${id} file is missing`);
    const buf = fs.readFileSync(path.join(this._dir(id), 'file'));
    if (crypto.createHash('sha256').update(buf).digest('hex') !== meta.sha256) throw err('CORRUPT', `attachment ${id} does not match its recorded checksum`);
    return { meta, buf };
  }
  /** Text sections, extracted once and cached next to the file. */
  extraction(id) {
    const d = this._dir(id);
    const cache = path.join(d, 'extract.json');
    try {
      const c = JSON.parse(fs.readFileSync(cache, 'utf8'));
      if (c.version === EXTRACTOR_VERSION && c.sha256 === this.get(id).sha256) return Promise.resolve(c);
    } catch { /* not cached yet */ }
    if (this.pending.has(id)) return this.pending.get(id);
    const p = (async () => {
      if(this.readers>=2)await new Promise(resolve=>this.queue.push(resolve));
      else this.readers++;
      const { meta, buf } = this.content(id);
      const r = { ...(await extract(buf, meta.kind)), sha256: meta.sha256 };
      if (fs.existsSync(d)) this._write(cache, JSON.stringify(r));
      return r;
    })().finally(() => {
      this.pending.delete(id);
      if (this.queue.length) this.queue.shift()(); else this.readers--;
    });
    this.pending.set(id, p);
    return p;
  }
  /** Validate a job's attachment list against this project and the per-job limits. */
  forJob(ids) {
    if (ids == null) return [];
    if (!Array.isArray(ids)) throw err('INVALID', 'attachments must be a list of attachment ids');
    const uniq = [...new Set(ids)];
    if (uniq.length > this.limits.job_count) throw err('TOO_MANY', `一个任务最多 ${this.limits.job_count} 个附件`);
    const metas = uniq.map((id) => { const m = this.get(String(id)); if (m.status !== 'ready') throw err('NOT_FOUND', `attachment ${id} is not available`); return m; });
    const total = metas.reduce((n, m) => n + m.size, 0);
    if (total > this.limits.job_bytes) throw err('TOO_LARGE', `一个任务的附件合计不能超过 ${Math.round(this.limits.job_bytes / MB)} MB`);
    return metas;
  }
  link(id, jobId) {
    const meta = this.get(id);
    if (!meta.job_ids.includes(jobId)) meta.job_ids.push(jobId);
    this._write(path.join(this._dir(id), 'meta.json'), JSON.stringify(meta, null, 1));
  }
  /** Remove an attachment that no job references (an unsent upload). */
  remove(id) {
    const meta = this.get(id);
    if (meta.job_ids.length) throw err('ATTACHMENT_IN_USE', `attachment ${id} belongs to job ${meta.job_ids.join(', ')} and is kept with it`);
    const d = this._dir(id);
    const trash = path.join(this.dir, `.${id}.deleted.${process.pid}`);
    fs.renameSync(d, trash);
    fs.rmSync(trash, { recursive: true, force: true });
    return { ok: true, id };
  }
}

/** The short record kept on a job and shown to agents (no content, no paths). */
export const jobRef = (m) => ({ id: m.id, name: m.name, kind: m.kind, mime: m.mime, size: m.size, sha256: m.sha256, ...(m.info?.width ? { width: m.info.width, height: m.info.height } : {}) });
