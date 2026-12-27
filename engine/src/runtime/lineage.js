// APP-023c: edit memory that travels with an exported PPTX.
//
// On export the file carries (a) the project id / revision / export id as document custom
// properties, (b) each slide's id in <p:cSld name="zppt:<id>">, and (c) a custom XML part
// with each slide's content fingerprint and a slim copy of the edit history. PowerPoint
// keeps all three when it saves the file. On import we use them to keep slide and element
// ids, to tell which slides were changed outside, and to show the earlier history (view
// only). A file we did not export gets an "inferred" entry built from its document
// properties; it never pretends to have step-by-step history.
import crypto from 'node:crypto';

export const MEMORY_NS = 'urn:zuoyi-ppt:memory:1';
export const MEMORY_FORMAT = 1;
export const MEMORY_MAX_BYTES = 4 * 1024 * 1024;
const HISTORY_KEEP = 1000;

// What a person would call "the same slide": position, size and content of each object,
// and the slide colour. Computed from the *parsed* slide on both sides (export and
// re-import), so a PowerPoint re-save that only rewrites XML does not count as a change.
export function slideFingerprint(sl) {
  const r = (v) => Math.round(Number(v) || 0);
  const parts = (sl.elements || []).map((e) => [
    e.type, r(e.x), r(e.y), r(e.w), r(e.h), r(e.rot),
    e.text ?? '', e.fill ?? '', e.color ?? '', r(e.fontSize),
    e.rows ? JSON.stringify(e.rows) : '', e.series ? JSON.stringify(e.series) : '',
  ].join('\u0001'));
  parts.push(`bg:${typeof sl.background === 'string' ? sl.background : ''}`);
  return crypto.createHash('sha256').update(parts.join('\u0002')).digest('hex').slice(0, 16);
}

const cut = (s, n) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n)}…` : s);
export function slimHistory(items) {
  return items.slice(-HISTORY_KEEP).map((h) => ({
    tx: h.tx, revision: h.revision, ts: h.ts, actor: h.actor || null, job_id: h.job_id || null, kind: h.kind,
    summary: cut(h.summary, 200) || null, desc: cut(h.desc, 300) || null, ops: h.ops ?? null, elements: h.elements ?? null,
    slides: (h.slides || []).slice(0, 60), targets: (h.targets || []).slice(0, 200), reverts: (h.reverts || []).slice(0, 20),
  }));
}

/** The memory object read back from a file, or null if it is missing or not ours. */
export function checkMemory(m) {
  if (!m || typeof m !== 'object' || m.format !== MEMORY_FORMAT) return null;
  if (typeof m.project !== 'string' || !Array.isArray(m.slides)) return null;
  return {
    format: m.format, project: m.project.slice(0, 64), title: String(m.title || '').slice(0, 200),
    revision: Number.isInteger(m.revision) ? m.revision : null, export_id: String(m.export_id || '').slice(0, 64),
    exported_at: String(m.exported_at || '').slice(0, 40),
    slides: m.slides.filter((s) => s && typeof s.id === 'string').map((s) => ({ id: s.id.slice(0, 64), fp: typeof s.fp === 'string' ? s.fp : null })),
    history: Array.isArray(m.history) ? m.history.filter((h) => h && typeof h.tx === 'string').slice(-HISTORY_KEEP) : [],
  };
}

const pagesText = (ns) => (ns.length > 8 ? `第 ${ns.slice(0, 8).join('、')} 页等 ${ns.length} 页` : `第 ${ns.join('、')} 页`);

/** Compare the slides of a re-imported file with what was exported. */
export function lineageDiff(memory, slides) {
  const exported = new Map(memory.slides.map((s, i) => [s.id, { fp: s.fp, index: i }]));
  const changed = [], added = [], seenOrder = [], sameIds = [], changedIds = [];
  let same = 0;
  slides.forEach((sl, i) => {
    const e = sl.zid ? exported.get(sl.zid) : null;
    if (!e || seenOrder.includes(sl.zid)) { added.push(i + 1); return; }
    seenOrder.push(sl.zid);
    if (e.fp && sl.fp && e.fp === sl.fp) { same += 1; sameIds.push(sl.zid); } else { changed.push(i + 1); changedIds.push(sl.zid); }
  });
  const removedIds = memory.slides.filter((s) => !seenOrder.includes(s.id)).map((s) => s.id);
  const removed = removedIds.length;
  const order = seenOrder.map((id) => exported.get(id).index);
  const reordered = order.some((v, i) => i > 0 && v < order[i - 1]);
  const when = memory.exported_at ? `${memory.exported_at.slice(0, 16).replace('T', ' ')} ` : '';
  let desc = `来自「${memory.title || memory.project}」第 ${memory.revision ?? '?'} 版（${when}导出）。`;
  const outside = [];
  if (changed.length) outside.push(`改了${pagesText(changed)}`);
  if (added.length) outside.push(`新增${pagesText(added)}`);
  if (removed) outside.push(`删除 ${removed} 页`);
  if (reordered) outside.push('调整了页面顺序');
  desc += outside.length ? `导出后在外部${outside.join('；')}。` : '导出后没有在外部改动。';
  return { project: memory.project, revision: memory.revision, export_id: memory.export_id, same, changed, added, removed, reordered, same_ids: sameIds, changed_ids: changedIds, removed_ids: removedIds, desc };
}

// ------------------------------------------------------------------ companion history
// The PPTX only carries a slim, view-only history. The full records (with inverse ops)
// go to a companion file written next to the export: <name>.history.json. It is bound to
// one export by export_id; a companion from another export is never applied.
export const COMPANION_FORMAT = 1;
export function makeCompanion(memory, records) {
  return { format: COMPANION_FORMAT, kind: 'zuoyi-ppt-history', project: memory.project, export_id: memory.export_id, revision: memory.revision, exported_at: memory.exported_at, slides: memory.slides, records: records.slice(-HISTORY_KEEP) };
}
/** {ok, companion?, note} for a companion offered for this file. */
export function checkCompanion(memory, c) {
  if (!c) return { ok: false, note: '没有找到这份文件的伴随历史（.history.json），导出前的步骤只能查看。' };
  if (c.kind !== 'zuoyi-ppt-history' || c.format !== COMPANION_FORMAT || !Array.isArray(c.records)) return { ok: false, note: '伴随历史文件格式不对，没有使用，导出前的步骤只能查看。' };
  if (c.export_id !== memory.export_id || c.project !== memory.project) return { ok: false, note: '伴随历史文件和这份 PPTX 不是同一次导出，没有套用，导出前的步骤只能查看。' };
  return { ok: true, companion: c, note: null };
}

/**
 * History records carried in the file, as entries of the new project. Revisions are
 * shifted below zero so they sort before everything done in the new project. A step is
 * undoable only with a matching companion and only if every page it touched came back
 * unchanged (fingerprint) — otherwise the inverse would act on content that is no longer
 * what it was written for.
 */
export function inheritedRecords(memory, { companion = null, diff = null, baseline = 0 } = {}) {
  const shift = (memory.revision ?? 0) + 1;
  const full = new Map((companion?.records || []).map((r) => [r.tx, r]));
  const same = new Set(diff?.same_ids || []);
  return memory.history.map((h) => {
    const f = full.get(h.tx);
    const touched = [...new Set([...(f?.slides || h.slides || []), ...(f?.structural || [])])];
    let inverse = null, undoNote = null;
    if (!f) undoNote = companion ? '伴随历史里没有这一步的撤销信息。' : null;
    else if (!Array.isArray(f.inverse) || !f.inverse.length) undoNote = '这一步原本就没有撤销信息。';
    else if (touched.some((id) => !same.has(id))) undoNote = '这一步改过的页面在导出后被改动或删除了，不能安全撤销。';
    else inverse = f.inverse;
    return {
      tx: `${memory.project}:${h.tx}`.slice(0, 80), revision: (h.revision ?? 0) - shift, source_revision: h.revision ?? null, baseline_revision: baseline,
      ts: h.ts, actor: h.actor, job_id: null, kind: 'inherited', reverts: [], summary: h.summary || null,
      desc: h.desc || h.summary || '更早的修改', ops: h.ops, elements: h.elements,
      slides: f?.slides || h.slides || [], targets: f?.targets || h.targets || [], structural: f?.structural || [], inverse,
      ...(undoNote ? { undo_note: undoNote } : {}),
      origin: { project: memory.project, tx: h.tx },
    };
  });
}

/** Third-party file: what its document properties say, clearly marked as inferred. */
export function inferredRecord(info = {}, sections = []) {
  const d = (s) => (s ? String(s).slice(0, 10) : '');
  const bits = [];
  if (info.creator || info.created) bits.push(`${info.creator ? `${info.creator} ` : ''}${info.created ? `于 ${d(info.created)} ` : ''}创建`);
  if (info.lastModifiedBy || info.modified) bits.push(`${info.lastModifiedBy ? `${info.lastModifiedBy} ` : ''}${info.modified ? `于 ${d(info.modified)} ` : ''}最后保存`);
  if (Number(info.revision) > 1) bits.push(`保存过 ${Number(info.revision)} 次`);
  if (Number(info.totalTime) > 0) bits.push(`累计编辑约 ${Number(info.totalTime) >= 120 ? `${Math.round(Number(info.totalTime) / 60)} 小时` : `${Number(info.totalTime)} 分钟`}`);
  if (info.application) bits.push(`用 ${info.application} 制作`);
  let desc = `外部文件，没有逐步编辑记录。${bits.length ? `从文件属性看：${bits.join('；')}。` : '文件里也没有作者和时间信息。'}`;
  if (sections.length) desc += `章节：${sections.slice(0, 12).map((s) => `${s.name}（${s.slides.length ? (s.slides.length > 1 ? `${s.slides[0]}–${s.slides.at(-1)}` : s.slides[0]) : '空'}）`).join('、')}。`;
  return {
    tx: 'file', revision: 0, ts: info.modified || info.created || null, actor: null, job_id: null, kind: 'inferred',
    reverts: [], summary: null, desc, ops: 0, elements: 0, slides: [], targets: [], structural: [], inverse: null,
    info: { ...info }, sections: sections.slice(0, 50),
  };
}

/** Memory rebuilt from a companion when the file kept only its custom properties. */
export function memoryFromCompanion(identity, c) {
  if (!identity || !c || c.export_id !== identity.export_id || c.project !== identity.project) return null;
  return checkMemory({ format: MEMORY_FORMAT, project: c.project, title: '', revision: c.revision, export_id: c.export_id, exported_at: c.exported_at, slides: c.slides, history: slimHistory(c.records || []) });
}
