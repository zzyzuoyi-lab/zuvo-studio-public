// Operation history and selective rollback (ADR-009).
//
// Every document batch that goes through Project.apply() becomes one transaction
// record in projects/<id>/history.jsonl: who, when, which job, what it touched, a
// readable description, and the inverse ops that undo it. Records are append-only;
// undo / redo / rollback are new transactions that point at what they reverse
// (`reverts`), so the audit trail is never rewritten.
//
// A selected transaction (or all of a job's) can be rolled back when no later,
// still-effective transaction touched the same things. The inverse is dry-run on a
// copy of the deck first, then applied as one new atomic batch through applyBatch,
// so validation, locks and revision checks are the ordinary ones.
//
// Agent status, job state and messages are not document transactions and never
// appear here.

import fs from 'node:fs';
import { applyBatch, findElement, findSlide } from './deck.js';

export const HISTORY_LIMIT = 1000; // transactions kept in memory and offered for rollback
const KEEP_ON_DISK = 4000; // compacted beyond this
export const MAX_REVERT_OPS = 20000;

const TYPE_NAME = { text: '文本', shape: '形状', image: '图片', line: '线条', table: '表格', chart: '图表' };
const FIELD_NAME = {
  x: '位置', y: '位置', w: '大小', h: '大小', rot: '旋转', text: '文字', runs: '文字', fontSize: '字号', fontFace: '字体', bold: '加粗', italic: '斜体', underline: '下划线',
  titleArt: '题字', color: '颜色', fill: '填充', align: '对齐', valign: '垂直对齐', lineHeight: '行距', padding: '内边距', bullets: '项目符号', lineColor: '边框', lineWidth: '边框粗细',
  opacity: '透明度', radius: '圆角', shape: '形状', path: '轮廓', src: '图片', fit: '图片填充', alt: '替代文字', rows: '表格内容', header: '表头', colW: '列宽',
  unit:'单位', sizeTitle:'面积含义', showValues:'数值标签', showLegend:'图例', chartTheme:'视觉主题', chartBackground:'图表背景', highlight:'强调类别', holeSize:'环形内径', barRatio:'柱宽', series: '图表数据', categories: '图表分类', chartType: '图表类型', title: '标题', locked: '锁定', motion: '动画', name: '名称', group: '组合', role: '角色',
  background: '背景', notes: '备注', theme: '主题', dash: '线型', arrowEnd: '箭头', arrowStart: '箭头', width: '粗细', flipV: '方向',
};
const short = (s, n = 18) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };
export function labelOf(el) {
  if (!el) return '元素';
  const t = el.text && short(el.text, 14);
  const kind = TYPE_NAME[el.type] || '元素';
  return t ? `${kind}「${t}」` : el.name && !/^版式：/.test(el.name) ? `${kind}「${short(el.name, 14)}」` : kind;
}
const fieldsOf = (keys) => [...new Set(keys.map((k) => FIELD_NAME[k] || k))];

// ------------------------------------------------------------------ records
// res: applyBatch result; batch: the applied batch; deckBefore: deck before the batch (for labels of removed things).
export function scopeSummary(sc) {
  if (!sc) return null;
  if (sc.kind === 'deck') return { kind: 'deck' };
  if (sc.kind === 'slides') return { kind: 'slides', slide_ids: [...sc.slide_ids] };
  if (sc.kind === 'selection') return { kind: 'selection', slide_id: sc.slide_id, element_ids: [...sc.element_ids] };
  return { kind: sc.kind, slide_id: sc.slide_id };
}
export function makeRecord(res, batch, { kind = 'edit', reverts = [], deckBefore = null, summary } = {}) {
  const targets = new Set(), slides = new Set(), structural = new Set();
  const lines = [];
  let elems = 0;
  for (const e of res.events) {
    if (e.element_id) { targets.add(e.element_id); elems += 1; }
    if (e.slide_id) slides.add(e.slide_id);
    if (!e.element_id && e.slide_id) targets.add(e.slide_id);
    if (e.op === 'add_slide' || e.op === 'delete_slide') structural.add(e.slide_id);
    if (e.op === 'set_deck') targets.add('@deck');
  }
  // Description from the events, compact: same verb + kind collapse into a count.
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  for (const e of res.events) {
    switch (e.op) {
      case 'add_element': bump(`新增|${labelOf(e.after)}`); break;
      case 'update_element': bump(`修改|${labelOf(e.after)}（${fieldsOf(e.changed || []).join('、')}）`); break;
      case 'delete_element': { const el = deckBefore && findElement(deckBefore, e.element_id)?.element; bump(`删除|${labelOf(el)}`); break; }
      case 'add_slide': bump(`新增页面|${short(e.after?.title) || ''}`); break;
      case 'delete_slide': { const s = deckBefore && findSlide(deckBefore, e.slide_id); bump(`删除页面|${short(s?.title) || ''}`); break; }
      case 'move_slide': bump('调整页面顺序|'); break;
      case 'set_slide': bump(`修改页面|（${fieldsOf(Object.keys(batch.ops.find((o) => o.op === 'set_slide' && o.slide_id === e.slide_id)?.props || {})).join('、')}）`); break;
      case 'set_deck': bump('修改演示文稿|'); break;
      default: break;
    }
  }
  for (const [k, n] of counts) { const [verb, what] = k.split('|'); lines.push(n > 1 ? `${verb} ${n} 个${what.startsWith('（') ? what : ''}` : `${verb}${what ? ` ${what}` : ''}`.trim()); }
  const desc = lines.length > 3 ? `${lines.slice(0, 2).join('；')} 等 ${res.events.length} 处` : lines.join('；');
  return {
    tx: `r${res.revision}`, revision: res.revision, ts: new Date().toISOString(),
    actor: batch.actor ? { kind: batch.actor.kind, id: batch.actor.id } : null,
    job_id: batch.job_id || null, kind, reverts,
    // authorised scope (what the user allowed) next to `slides` / `targets` (what actually changed)
    ...(batch.scope ? { scope: scopeSummary(batch.scope) } : {}),
    summary: summary ?? batch.summary ?? null, desc, ops: res.events.length, elements: elems,
    targets: [...targets], slides: [...slides], structural: [...structural],
    // Stable substep numbers follow inverse order (last write first). Single
    // slide records, including older versions, need no additional metadata.
    ...(slides.size>1?{inverse_slides:res.events.map(e=>e.slide_id||null).reverse()}:{}),
    inverse: res.inverse,
  };
}

// A batch is still atomic. A virtual id points to one original inverse and
// never rewrites history.jsonl. Reversing its undo reactivates just that id.
const unitId=(tx,index)=>tx+'~'+index;
const parseUnit=tx=>/^(r\d+)~(0|[1-9]\d*)$/.exec(tx);
export const canSplit=r=>r && ['edit','import'].includes(r.kind) && /^r\d+$/.test(r.tx) && r.inverse?.length>1;
const targetOf=op=>op.element_id||op.element?.id||op.slide_id||op.slide?.id||'@deck';
function selectedRecord(r,indices,deck,one=false){
  const inverse=indices.map(i=>r.inverse[i]);
  const targets=[...new Set(inverse.map(targetOf))];
  const slides=new Set(),structural=[];
  for(const i of indices){
    const op=r.inverse[i];
    const slide=op.slide_id||op.slide?.id||r.inverse_slides?.[i]||
      (r.slides.length===1?r.slides[0]:deck&&findElement(deck,targetOf(op))?.slide.id);
    if(slide)slides.add(slide);
    if(['delete_slide','_restore_slide'].includes(op.op))structural.push(slide);
  }
  return {...r,tx:one?unitId(r.tx,indices[0]):r.tx,indices,parent:r.tx,
    targets,slides:[...slides],structural,inverse};
}
const remaining=(r,active)=>r.inverse.map((_,i)=>i).filter(i=>active.get(unitId(r.tx,i))!==false);
export function unitsOf(r,deck,active,revertedBy,history){
  if(!canSplit(r))return [];
  const changes=changeLines(deck,r.inverse);
  const restored = new Map();
  return changes.map((c,i)=>{
    const id=unitId(r.tx,i);
    const restore=revertedBy.get(id)||null;
    if(restore){
      // The live object may already be gone. Recover its human-readable label
      // and slide from the reversal, including grouped, cross-page restores.
      if (!restored.has(restore)) {
        const undo = history?.get(restore)?.inverse || [];
        restored.set(restore, new Map(undo.map(op => [targetOf(op), op])));
      }
      const op = restored.get(restore).get(targetOf(r.inverse[i]));
      if (op) c = changeLines(deck,[op])[0];
      else c.text = `恢复第 ${i+1} 项修改`;
    }
    const { ghost, ghost_page, ...label } = c;
    return {...label,tx:id,index:i,restore,available:active.get(id)!==false};
  });
}

// ------------------------------------------------------------------ store
export class History {
  constructor(file) {
    this.file = file;
    this.items = [];
    this.dropped = 0; // older records no longer in memory
    this.byId=new Map();
    if (!fs.existsSync(file)) return;
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    const recs = [];
    for (const l of lines) { try { recs.push(JSON.parse(l)); } catch { /* torn tail line */ } }
    if (recs.length > KEEP_ON_DISK) {
      const keep = recs.slice(-HISTORY_LIMIT);
      fs.writeFileSync(`${file}.tmp`, keep.map((r) => JSON.stringify(r)).join('\n') + '\n');
      fs.renameSync(`${file}.tmp`, file);
    }
    this.dropped = Math.max(0, recs.length - HISTORY_LIMIT);
    this.items = recs.slice(-HISTORY_LIMIT);
    this.byId=new Map(this.items.map(r=>[r.tx,r]));
  }
  append(rec) {
    this.items.push(rec);
    this.byId.set(rec.tx,rec);
    if (this.items.length > HISTORY_LIMIT) { this.byId.delete(this.items.shift().tx); this.dropped += 1; }
    fs.appendFileSync(this.file, JSON.stringify(rec) + '\n');
  }
  get(tx,deck) {
    const m=parseUnit(tx);
    if(!m)return this.byId.get(tx)||null;
    const parent=this.byId.get(m[1]),i=Number(m[2]);
    return canSplit(parent)&&i<parent.inverse.length?selectedRecord(parent,[i],deck,true):null;
  }

  // Which transactions are in effect: a reverting transaction cancels its targets,
  // unless it was itself reverted later (undo of an undo). Latest first.
  effective() {
    const active=new Map(),revertedBy=new Map(),partial=new Set();
    for(let i=this.items.length-1;i>=0;i--){
      const r=this.items[i];
      if(!active.has(r.tx))active.set(r.tx,true);
      if(active.get(r.tx) && partial.has(r.tx) && canSplit(r) && !remaining(r,active).length)
        active.set(r.tx,false);
      if(!active.get(r.tx))continue;
      for(const target of r.reverts||[]){
        active.set(target,false);
        revertedBy.set(target,r.tx);
        const m=parseUnit(target);
        if(m)partial.add(m[1]);
      }
    }
    return {active,revertedBy,partial};
  }

  // Later in-effect transactions that touch what `set` changed. Pure history check.
  laterConflicts(set, active, partial=new Set(),deck) {
    const ids = new Set(set.map((r) => r.tx));
    const from = Math.min(...set.map((r) => r.revision));
    const T = new Set(set.flatMap((r) => r.targets)), SL = new Set(set.flatMap((r) => r.slides)), ST = new Set(set.flatMap((r) => r.structural));
    const out = [];
    for (const orig of this.items) {
      if(orig.revision<=from || ids.has(orig.tx)||!active.get(orig.tx))continue;
      const L=partial.has(orig.tx)&&canSplit(orig)?selectedRecord(orig,remaining(orig,active),deck):orig;
      // The import that brought inherited steps back re-created their pages as they were
      // exported (fingerprint-checked); it is their baseline, not a later edit.
      if (L.kind === 'import' && L.lineage && set.every((r) => r.kind === 'inherited')) continue;
      // An undo of something that itself came after the selection cancels out with it
      // (edit then undo leaves those targets as the selection left them).
      if (L.reverts?.length && L.reverts.every((t) => { const x = this.get(t); return x && !ids.has(t) && (x.revision>from || x.parent && x.revision===from && set.some(s=>(s.parent||s.tx)===x.parent)); })) continue;
      const hit = new Set();
      for (const t of L.targets) if (T.has(t)) hit.add(t);
      for (const s of L.slides) if (ST.has(s)) hit.add(s); // we would remove / re-create a slide they worked on
      for (const s of L.structural) if (SL.has(s)) hit.add(s); // they removed / created a slide we worked on
      if (hit.size) out.push({ tx: L.tx, revision: L.revision, actor: L.actor, job_id: L.job_id, desc: L.desc, kind: L.kind, targets: [...hit] });
    }
    return out;
  }
}

// ------------------------------------------------------------------ preview
const slideNo = (deck, id) => { const i = deck.slides.findIndex((s) => s.id === id); return i >= 0 ? i + 1 : null; };
// Deleted objects have no live hit target on the canvas. Only give the preview
// their visible footprint, never raw inverses, embedded media or slide notes.
const footprint = ({ x, y, w, h, rot = 0 }) => ({ x, y, w, h, rot });
function changeLines(deck, ops) {
  const out = [];
  for (const op of ops) {
    switch (op.op) {
      case 'delete_element': { const h = findElement(deck, op.element_id); out.push({ kind: 'remove', text: `删除 ${labelOf(h?.element)}`, slide: h ? slideNo(deck, h.slide.id) : null, element_id: op.element_id }); break; }
      case '_restore_element': out.push({ kind: 'restore', text: `恢复被删除的 ${labelOf(op.element)}`, slide: slideNo(deck, op.slide_id), element_id: op.element.id }); break;
      case 'update_element': {
        const h = findElement(deck, op.element_id);
        const fields = fieldsOf(Object.keys(op.props || {}));
        let detail = '';
        if ('text' in (op.props || {}) && h) detail = `：「${short(h.element.text, 16)}」→「${short(op.props.text, 16)}」`;
        out.push({ kind: 'change', text: `${labelOf(h?.element)} 的${fields.join('、')}改回原来的样子${detail}`, slide: h ? slideNo(deck, h.slide.id) : null, element_id: op.element_id }); break;
      }
      case 'delete_slide': { const s = findSlide(deck, op.slide_id); out.push({ kind: 'remove', text: `删除第 ${slideNo(deck, op.slide_id)} 页${s?.title ? `「${short(s.title)}」` : ''}${s?.elements.length ? `（含 ${s.elements.length} 个元素）` : ''}`, slide: slideNo(deck, op.slide_id) }); break; }
      case '_restore_slide': out.push({ kind: 'restore', text: `恢复被删除的页面${op.slide.title ? `「${short(op.slide.title)}」` : ''}（放回第 ${op.index + 1} 页）`, slide: op.index + 1 }); break;
      case 'move_slide': out.push({ kind: 'change', text: `第 ${slideNo(deck, op.slide_id)} 页移回第 ${op.index + 1} 页`, slide: slideNo(deck, op.slide_id) }); break;
      case 'set_slide': out.push({ kind: 'change', text: `第 ${slideNo(deck, op.slide_id)} 页的${fieldsOf(Object.keys(op.props || {})).join('、')}改回原来的样子`, slide: slideNo(deck, op.slide_id) }); break;
      case 'set_deck': out.push({ kind: 'change', text: `演示文稿的${fieldsOf(Object.keys(op.props || {})).join('、')}改回原来的样子` }); break;
      default: out.push({ kind: 'change', text: op.op });
    }
    const change = out.at(-1);
    const slideId = op.slide_id || op.slide?.id || deck.slides[change.slide - 1]?.id;
    if (slideId) change.slide_id = slideId;
    if (op.op === '_restore_element') change.ghost = footprint(op.element);
    if (op.op === '_restore_slide') change.ghost_page = op.slide.elements.map(footprint);
  }
  return out;
}

// Plan a rollback of `txIds` against the current deck. Never mutates anything.
export function planRevert(history, deck, txIds) {
  const { active, revertedBy, partial } = history.effective();
  const problems = [];
  const set = [];
  const requested = new Set(txIds);
  for (const id of requested) {
    let r = history.get(id,deck);
    if (!r) { problems.push({ code: 'UNKNOWN', tx: id, message: `${id} 不在可撤销的历史里（可能太早，或者没有记录撤销信息）` }); continue; }
    if (!active.get(r.parent||r.tx) || active.get(r.tx)===false) { problems.push({ code: 'ALREADY_REVERTED', tx: id, message: `${id} 已经被 ${revertedBy.get(r.tx) || '后来的操作'} 撤销了` }); continue; }
    if (!Array.isArray(r.inverse) || !r.inverse.length) { problems.push({ code: 'NO_INVERSE', tx: id, message: `${id} 没有保存撤销信息，只能查看` }); continue; }
    if(r.parent){
      const parent=history.get(r.parent);
      const op=r.inverse[0];
      if(requested.has(r.parent))problems.push({code:'DUPLICATE',message:'请选择整步或单项，不要同时选择。'});
      // Do not cascade from a page insertion into later objects in its batch.
      if(op.op==='delete_slide' && parent.kind!=='import' && findSlide(deck,op.slide_id)?.elements.length)
        problems.push({code:'DEPENDENCY',message:'本页仍有对象，请先撤销这些对象，或明确选择撤销整步。'});
      if(parent.inverse.slice(0,r.indices[0]).some((e,i)=>targetOf(e)===targetOf(op) && active.get(unitId(r.parent,i))!==false && !requested.has(unitId(r.parent,i))))
        problems.push({code:'DEPENDENCY',message:'同一对象还有更新的操作，请先从最近一项开始撤销。'});
      r.desc=changeLines(deck,r.inverse)[0].text;
    }else if(canSplit(r)&&partial.has(r.tx)){
      r=selectedRecord(r,remaining(r,active),deck);
    }
    set.push(r);
  }
  // Users may tick rows in any order. Run siblings in the batch's original
  // inverse order to restore overlapping edits and stacking positions exactly.
  set.sort((a,b) => b.revision - a.revision || (a.indices?.[0] || 0) - (b.indices?.[0] || 0));
  const conflicts = set.length ? history.laterConflicts(set, active,partial,deck) : [];
  // Current-state check as well: something changed a target after the newest selected step
  // without a record (older history, or a record that failed to write).
  const newest = set.length ? Math.max(set[0].revision, ...set.map((r) => r.baseline_revision ?? -Infinity)) : 0;
  const explained = new Set(conflicts.flatMap((c) => c.targets));
  for (const t of new Set(set.flatMap((r) => r.targets))) {
    if (explained.has(t) || t === '@deck') continue;
    const h = findElement(deck, t);
    const rev = h ? h.element.rev : null;
    if (rev !== null && rev > newest && !history.get(`r${rev}`)) conflicts.push({ tx: `r${rev}`, revision: rev, actor: null, desc: '后来的修改（历史里没有详细记录）', kind: 'unknown', targets: [t] });
  }
  const ops = set.flatMap((r) => r.inverse);
  let dry = null;
  if (set.length && !conflicts.length && !problems.length) {
    if (ops.length > MAX_REVERT_OPS) problems.push({ code: 'TOO_LARGE', message: `一次要还原 ${ops.length} 处，超过上限 ${MAX_REVERT_OPS}` });
    else {
      try { applyBatch(deck, { actor: { kind: 'human', id: 'preview' }, ops }, { maxOps: MAX_REVERT_OPS }); dry = 'ok'; }
      catch (e) { problems.push({ code: e.code || 'INVALID', message: `这一步无法安全还原：${e.message}` }); }
    }
  }
  const labels = (c) => c.targets.map((t) => {
    if (t === '@deck') return '演示文稿设置';
    const h = findElement(deck, t);
    if (h) return `${labelOf(h.element)}（第 ${slideNo(deck, h.slide.id)} 页）`;
    const n = slideNo(deck, t);
    return n ? `第 ${n} 页` : t;
  });
  return {
    ok: !!set.length && !conflicts.length && !problems.length && dry === 'ok',
    base_revision: deck.revision,
    steps: set.map((r) => ({ tx: r.tx, revision: r.revision, actor: r.actor, job_id: r.job_id, desc: r.desc, kind: r.kind, ts: r.ts })),
    changes: changeLines(deck, ops),
    ...(txIds.length===1 && !parseUnit(txIds[0]) && canSplit(history.get(txIds[0]))?
      {parts:unitsOf(history.get(txIds[0]),deck,active,revertedBy,history)}:{}),
    conflicts: conflicts.sort((a, b) => a.revision - b.revision).map((c) => ({ ...c, labels: labels(c) })),
    problems,
    ops: ops.length,
    inverse_ops: ops, // internal: what revert applies; stripped before it leaves the server
  };
}

// History as the Studio shows it: newest first, with a status per transaction.
export function historyView(history, deck, { limit = 300, legacy = [] } = {}) {
  const { active, revertedBy, partial } = history.effective();
  const items = [];
  const recs = history.items.slice(-limit).reverse();
  const pageNumbers = new Map(deck.slides.map((s, i) => [s.id, i + 1]));
  const elements = new Set();
  for (const s of deck.slides) for (const e of s.elements) elements.add(e.id);
  for (const r of recs) {
    const live=partial.has(r.tx)&&canSplit(r)?selectedRecord(r,remaining(r,active),deck):r;
    let status = 'undoable', conflicts = [];
    if (!active.get(r.tx)) status = 'reverted';
    else if (!r.inverse?.length) status = 'view_only';
    else {
      conflicts = history.laterConflicts([live], active,partial,deck);
      if (conflicts.length) status = 'conflict';
    }
    const slideIds = r.slides.filter(s => pageNumbers.has(s));
    const slides = slideIds.map(s => pageNumbers.get(s));
    const elementIds = r.targets.filter(t => elements.has(t)).slice(0, 50);
    items.push({
      tx: r.tx, revision: r.revision, ts: r.ts, actor: r.actor, job_id: r.job_id, kind: r.kind, reverts: r.reverts || [], scope: r.scope || null,
      summary: r.summary, desc: r.desc, ops: r.ops, elements: r.elements, slides: [...new Set(slides)].sort((a, b) => a - b),
      slide_ids: [...new Set(slideIds)].slice(0, 50), element_ids: elementIds,
      ...(canSplit(r)?{parts:r.inverse.length,remaining:active.get(r.tx)?live.inverse.length:0,partial:partial.has(r.tx)}:{}),
      status, reverted_by: revertedBy.get(r.tx) || null, ...(r.undo_note ? { undo_note: r.undo_note } : {}),
      blocked_by: conflicts.map((c) => ({ tx: c.tx, desc: c.desc })).slice(0, 5),
    });
  }
  const first = history.items[0]?.revision ?? deck.revision + 1;
  for (const l of legacy) if (l.revision < first) items.push({ ...l, status: 'view_only', legacy: true });
  return {
    items,
    retention: { limit: HISTORY_LIMIT, kept: history.items.length, dropped: history.dropped, first_revision: history.items[0]?.revision ?? null },
  };
}

