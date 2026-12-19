// 修改历史 (ADR-009): every document change as one step, who made it, and a way to
// roll back one step or a whole Agent task without touching anything done since.
// Pick a step -> see what it did -> 「撤销此步骤」 -> preview of exactly what will be
// restored or removed (and what blocks it) -> confirm. Status events (online, idle,
// job state) live in 活动, never here, and never get an undo control.
import { S, $, $$, esc, api, view, agentName, openSheet, toast, relTime, onRender } from './core.js';
import * as A from './actions.js';

let data = null; // last GET /history
let filter = 'all'; // all | page | agent | me
const open = new Set(); // expanded tx / job ids
let timer = 0, loading = false, again = false;

const STATUS = {
  reverted: ['已撤销', 'rv'],
  conflict: ['有冲突', 'cf'],
  view_only: ['不可撤销', 'vo'],
  legacy: ['仅可查看', 'vo'],
};
const who = (a, kind) => (kind === 'inferred' ? '文件' : !a ? '系统' : a.kind === 'human' ? '你' : agentName(a.id));
const whoCls = (a) => (a?.kind === 'agent' ? 'agent' : a?.kind === 'human' ? 'human' : 'sys');
const pages = (it) => (it.slides?.length ? (it.slides.length > 3 ? `第 ${it.slides[0]}–${it.slides.at(-1)} 页等 ${it.slides.length} 页` : `第 ${it.slides.join('、')} 页`) : '');
const jobOf = (id) => S.jobs.find((j) => j.id === id);
const short = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };

function title(it) {
  if (it.kind === 'revert') return `撤销了 ${it.reverts.join('、')}`;
  if (it.kind === 'undo') return `撤销上一步（${it.reverts[0]}）`;
  if (it.kind === 'redo') return '重做';
  if (it.kind === 'inferred') return '这份文件的来历';
  if (it.kind === 'import' && it.desc) return it.desc.split('。')[0];
  if (it.job_id && it.summary) return short(it.summary, 120);
  return it.desc || it.summary || `${it.ops} 处修改`;
}
const statusOf = (it) => (it.legacy ? 'legacy' : it.status);

// ---------------------------------------------------------------- load & render
export function refreshHistory({ soon = true } = {}) {
  clearTimeout(timer);
  if (!S.projectId) return;
  timer = setTimeout(load, soon ? 250 : 0);
}
async function load() {
  if (loading) { again = true; return; }
  loading = true;
  const pid = S.projectId;
  try {
    const d = await api(`/projects/${encodeURIComponent(pid)}/history?limit=400`);
    if (pid === S.projectId) { data = d; render(); }
  } catch (e) { if (pid === S.projectId) $('#hist').innerHTML = `<li class="hx-empty">读不到修改历史：${esc(e.message)}</li>`; }
  finally { loading = false; if (again) { again = false; refreshHistory(); } }
}
export function resetHistory() { data = null; open.clear(); $('#hist').innerHTML = ''; $('#histFoot').textContent = ''; }

function visible(it) {
  if (filter === 'agent') return it.actor?.kind === 'agent';
  if (filter === 'me') return it.actor?.kind === 'human';
  if (filter === 'page') return (it.slide_ids || []).includes(S.slideId);
  return true;
}

function render() {
  if (!data) return;
  const items = data.items.filter(it => !['undo', 'redo', 'revert'].includes(it.kind) && visible(it));
  // A job's steps form one group, shown where its newest step is.
  const out = [], groups = new Map();
  for (const it of items) {
    if (it.job_id && it.kind !== 'revert') {
      let g = groups.get(it.job_id);
      if (!g) { g = { job_id: it.job_id, items: [] }; groups.set(it.job_id, g); out.push(g); }
      g.items.push(it);
    } else out.push(it);
  }
  const host = $('#hist');
  host.innerHTML = out.length ? out.map((x) => (x.items ? groupHtml(x) : rowHtml(x))).join('')
    : `<li class="hx-empty">${data.items.length ? '这个筛选下没有修改。' : '还没有修改。你或 Agent 每改一次，这里就多一步，可以单独撤销。'}</li>`;
  const r = data.retention;
  const legacy = data.items.filter((i) => i.legacy).length;
  $('#histFoot').textContent = [
    `保留最近 ${r.limit} 步${r.dropped ? `，更早的 ${r.dropped} 步已不在历史里` : ''}。`,
    legacy ? `标「仅可查看」的 ${legacy} 步发生在记录撤销信息之前，不能撤销。` : '',
  ].join('');
}

function rowHtml(it, inJob = false) {
  const st = statusOf(it);
  const [label, cls] = STATUS[st] || [];
  const isOpen = open.has(it.tx);
  const meta = it.kind === 'inherited' ? ['导出前', pages(it), relTime(it.ts)].filter(Boolean).join(' · ')
    : it.kind === 'inferred' ? '从文件属性推断'
    : [it.tx, pages(it), relTime(it.ts)].filter(Boolean).join(' · ');
  return `<li class="hx ${cls || ''} ${isOpen ? 'open' : ''}" data-tx="${esc(it.tx)}">
    <button class="hx-main" aria-expanded="${isOpen}">
      ${inJob ? '' : `<span class="hx-who ${whoCls(it.actor)}">${esc(who(it.actor, it.kind))}</span>`}
      <span class="hx-desc">${esc(title(it))}</span>
      ${label ? `<span class="hx-badge ${cls}">${label}</span>` : ''}
      <span class="hx-meta">${esc(meta)}</span>
    </button>
    ${isOpen ? detailHtml(it) : ''}
  </li>`;
}

function detailHtml(it) {
  const st = statusOf(it);
  const lines = [];
  if (it.kind !== 'edit' && it.desc) lines.push(`<p>${esc(it.desc)}</p>`);
  if (it.kind === 'inherited') lines.push(`<p class="dim">这一步发生在导出 PPTX 之前，随文件一起带回来。${st === 'view_only' ? esc(it.undo_note || '文件里只有记录，没有撤销信息，只能查看。') : '这一页导出后没被改过，可以单独撤销。'}</p>`);
  if (it.summary && it.summary !== it.desc && it.kind === 'edit') lines.push(`<p class="dim">说明：${esc(short(it.summary, 120))}</p>`);
  const reversal = data.items.find(row => row.tx === it.reverted_by);
  const restore = reversal && reversal.status !== 'view_only' && !reversal.legacy;
  if(it.parts)lines.push(`<p class="dim">共 ${it.parts} 项，剩余 ${it.remaining} 项。可单独撤销或恢复。</p>`);
  if (it.reverted_by) lines.push(`<p class="dim">已撤销 · ${esc(it.reverted_by)}${restore ? '' : ' · 无可用恢复记录'}</p>`);
  if (it.reverts?.length && it.kind === 'revert') lines.push(`<p class="dim">还原了 ${it.reverts.map((t) => `<button class="link hx-jump" data-jump="${esc(t)}">${esc(t)}</button>`).join('、')}。</p>`);
  if (st === 'conflict') lines.push(`<p class="hx-why">后来 ${it.blocked_by.map((b) => `<b>${esc(b.tx)}</b>`).join('、')} 又改了同样的内容，单独撤销会覆盖它们。点「撤销此步骤」看详情。</p>`);
  if (st === 'legacy') lines.push('<p class="dim">这一步发生在开始记录撤销信息之前，只能查看。</p>');
  if (st === 'view_only' && it.kind !== 'inherited' && it.kind !== 'inferred') lines.push('<p class="dim">这一步没有保存撤销信息（例如太大），只能查看。</p>');
  const canTry = st === 'undoable' || st === 'conflict' || it.partial;
  const go = it.slide_ids?.[0] && view()?.slides.some((s) => s.id === it.slide_ids[0]);
  return `<div class="hx-more">${lines.join('')}
    <div class="hx-acts">${restore ? `<button class="btn sm" data-restore="${esc(it.reverted_by)}">${reversal.reverts.length > 1 ? '一起恢复 ' + reversal.reverts.length + ' 步' : '恢复'}</button>` : ''}${go ? `<button class="btn sm" data-go="${esc(it.tx)}">查看${it.slides[0] ? `第 ${it.slides[0]} 页` : ''}</button>` : ''}${canTry ? `<button class="btn sm hx-undo" data-undo="${esc(it.tx)}">${it.parts?'逐项撤销 / 恢复':'撤销此步骤'}</button>` : ''}</div>
  </div>`;
}

function groupHtml(g) {
  const j = jobOf(g.job_id);
  const isOpen = !open.has(g.job_id);
  const restoreIds = [...new Set(g.items.map(it => it.reverted_by).filter(Boolean))];
  const live = g.items.filter((i) => i.status === 'undoable' || i.status === 'conflict');
  const allReverted = g.items.every((i) => i.status === 'reverted');
  const agentActor = g.items.find((i) => i.actor?.kind === 'agent')?.actor || g.items[0].actor;
  const jobState = j ? { completed: '已完成', failed: '未完成', cancelled: '已取消', needs_input: '等你回复', running: '进行中', claimed: '进行中' }[j.status] || '' : '';
  return `<li class="hx-job ${isOpen ? 'open' : ''}" data-job="${esc(g.job_id)}">
    <button class="hx-main hx-jh" aria-expanded="${isOpen}">
      <span class="hx-who ${whoCls(agentActor)}">${esc(who(agentActor))}</span>
      <span class="hx-desc">任务：${esc(short(j?.instruction || g.job_id, 40))}</span>
      ${allReverted ? '<span class="hx-badge rv">修改已撤销</span>' : ''}
      <span class="hx-meta">${g.items.length} 步${jobState ? ` · 任务${jobState}` : ''} · ${esc(relTime(g.items[0].ts))}</span>
    </button>
    ${isOpen ? `<div class="hx-jbody">
      ${j?.instruction && j.instruction.length > 40 ? `<p class="hx-instr">${esc(j.instruction)}</p>` : ''}
      <ol class="hx-steps">${g.items.map((it) => rowHtml(it, true)).join('')}</ol>
      ${restoreIds.length && filter === 'all' ? `<button class="btn sm" data-restore="${esc(restoreIds.join(','))}">恢复任务中已撤销的步骤</button>` : ''}
      ${live.length && filter === 'all' ? `<div class="hx-acts"><button class="btn sm hx-undo" data-undo-job="${esc(g.job_id)}">撤销此任务的全部修改</button></div>` : ''}
    </div>` : ''}
  </li>`;
}

// ---------------------------------------------------------------- interaction
export function setupHistory() {
  $('#histFilters').onclick = (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    filter = b.dataset.f;
    $$('#histFilters [data-f]').forEach((x) => x.classList.toggle('on', x === b));
    render();
  };
  $('#hist').onclick = (e) => {
    const t = e.target;
    const restore = t.closest('[data-restore]');
    if (restore) return previewSheet({ tx_ids: restore.dataset.restore.split(','), restoring: true });
    const undo = t.closest('[data-undo]'); if (undo) return previewSheet({ tx_ids: [undo.dataset.undo] });
    const undoJob = t.closest('[data-undo-job]'); if (undoJob) return previewSheet({ job_id: undoJob.dataset.undoJob });
    const go = t.closest('[data-go]'); if (go) { const it = data.items.find((i) => i.tx === go.dataset.go); A.gotoSlide(it.slide_ids[0]); const ids = (it.element_ids || []).filter((id) => view().slides.find((s) => s.id === it.slide_ids[0])?.elements.some((x) => x.id === id)); if (ids.length) A.select(ids); return; }
    const jump = t.closest('[data-jump]'); if (jump) return reveal(jump.dataset.jump);
    const main = t.closest('.hx-main'); if (!main) return;
    const key = main.closest('[data-tx]')?.dataset.tx;
    const job = main.classList.contains('hx-jh') ? main.closest('[data-job]').dataset.job : null;
    const k = job || key;
    if (open.has(k)) open.delete(k); else open.add(k);
    render();
  };
}
// Bring one step into view (expanding its job), e.g. from 「已被 r15 撤销」.
function reveal(tx) {
  const it = data?.items.find((i) => i.tx === tx);
  if (!it) { toast(`${tx} 已经不在保留的历史里`); return; }
  if (!visible(it)) { filter = 'all'; $$('#histFilters [data-f]').forEach((x) => x.classList.toggle('on', x.dataset.f === 'all')); }
  open.add(tx); if (it.job_id) open.delete(it.job_id);
  render();
  const el = $(`#hist [data-tx="${CSS.escape(tx)}"]`);
  el?.scrollIntoView({ block: 'nearest' });
  el?.classList.add('flash'); setTimeout(() => el?.classList.remove('flash'), 1200);
}

// ---------------------------------------------------------------- preview & confirm
const KIND = { remove: ['删除', 'rm'], restore: ['恢复', 'rs'], change: ['还原', 'ch'] };
async function previewSheet(sel) {
  const project = S.projectId;
  await S.store.settle();
  if (project !== S.projectId) return;
  let plan;
  try { plan = await api(`/projects/${encodeURIComponent(S.projectId)}/history/preview`, { method: 'POST', body: JSON.stringify(sel) }); }
  catch (e) { toast(e.message, { kind: 'err' }); return; }
  if (project === S.projectId) showPlan(sel, plan);
}

// Keep all items reachable even when a batch-level rollback conflicts.
// The server checks the selected item again before the confirmation.
function chooseOperation(sel,plan){
  const tx=sel.tx_ids[0],project=S.projectId;
  const remaining=plan.parts.filter(c=>c.available);
  const {host,close}=openSheet(`<h2>逐项撤销 · ${esc(tx)}</h2>
    <p class="dim">点击一项查看变化。其余对象将保留。</p>
    <div class="pv-parts">${plan.parts.map((p,i)=>`<button class="pv-item" data-part="${i}">
      <span>${p.available?'撤销':'恢复'}</span><strong>${esc(p.text)}</strong><small>${p.slide?'第 '+p.slide+' 页':''}</small>
    </button>`).join('')}</div>
    <div class="sheet-acts">${remaining.length>1?`<button class="btn ghost" id="pvAll">撤销剩余 ${remaining.length} 项…</button>`:''}
    <button class="btn" data-close>关闭</button></div>`);
  $$('[data-part]',host).forEach(b=>b.onclick=()=>{
    if(project!==S.projectId)return close();
    const part=plan.parts[Number(b.dataset.part)];
    close();previewSheet({tx_ids:[part.restore||part.tx],restoring:!!part.restore,parent:tx});
  });
  $('#pvAll',host)?.addEventListener('click',()=>{close();previewSheet({...sel,all:true});});
}

function showPlan(sel, plan) {
  const project = S.projectId;
  if(plan.parts?.length && !sel.job_id && !sel.restoring && !sel.all)return chooseOperation(sel,plan);
  const verb = sel.restoring ? '恢复' : '撤销';
  const affected = sel.restoring ? sel.tx_ids.flatMap(id => data.items.find(it => it.tx === id)?.reverts || []) : [];
  const what = sel.restoring ? '以下 ' + affected.length + ' 个步骤' : sel.job_id ? `任务「${short(jobOf(sel.job_id)?.instruction || sel.job_id, 24)}」的全部修改` : plan.steps.length === 1 ? `步骤 ${plan.steps[0].tx}` : `${plan.steps.length} 个步骤`;
  const changes = plan.changes.slice(0, 60);
  const conflictTx = [...new Set(plan.conflicts.filter((c) => c.kind !== 'unknown').map((c) => c.tx))];
  const html = `<h2>${verb}${sel.parent?'这一项':esc(what)}？</h2>
    ${affected.map(id => `<p>${esc(id)} · ${esc(data.items.find(it => it.tx === id)?.summary || '原修改')}</p>`).join('')}
    ${plan.steps.length > 1 ? `<ol class="pv-steps">${plan.steps.map((s) => `<li><b>${esc(s.tx)}</b> <span class="dim">${esc(who(s.actor))}</span> ${esc(short(s.desc, 60))}</li>`).join('')}</ol>` : plan.steps[0] ? `<p class="dim">${esc(who(plan.steps[0].actor))} · ${esc(plan.steps[0].desc || '')}</p>` : ''}
    ${plan.conflicts.length ? `<div class="pv-block pv-cf"><h3>不能单独${verb}：后来的修改也动了这些内容</h3><ul>${plan.conflicts.map((c) => `<li><b>${esc(c.tx)}</b> ${c.actor ? `<span class="dim">${esc(who(c.actor))}</span> ` : ''}${esc(short(c.desc, 50))}<div class="dim">涉及 ${esc(c.labels.slice(0, 4).join('、'))}${c.labels.length > 4 ? ` 等 ${c.labels.length} 处` : ''}</div></li>`).join('')}</ul>
      <p class="dim">请先核对后续修改。</p></div>` : ''}
    ${plan.problems.length ? `<div class="pv-block pv-cf"><h3>不能${verb}</h3><ul>${plan.problems.map((p) => `<li>${esc(p.message)}</li>`).join('')}</ul></div>` : ''}
    ${plan.ok ? `<h3 class="pv-h">会发生的变化（${plan.changes.length} 处）</h3>
      <ul class="pv-list">${changes.map((c) => { const [k, cls] = KIND[c.kind] || KIND.change; return `<li><span class="pv-k ${cls}">${k}</span><span>${esc(c.text)}</span>${c.slide ? `<span class="dim">第 ${c.slide} 页</span>` : ''}</li>`; }).join('')}${plan.changes.length > changes.length ? `<li class="dim">…还有 ${plan.changes.length - changes.length} 处</li>` : ''}</ul>
      <p class="dim pv-foot">${verb}会生成新版本，原记录和审计信息都会保留。</p>` : ''}
    <div class="sheet-acts">
      ${!sel.restoring && !plan.ok && conflictTx.length && !plan.problems.length ? `<button class="btn" id="pvWith">连同 ${esc(conflictTx.join('、'))} 一起撤销…</button>` : ''}
      ${sel.parent?'<button class="btn ghost" id="pvBack">返回列表</button>':''}
      <button class="btn" data-close>${plan.ok ? '取消' : '好'}</button>
      ${plan.ok ? `<button class="btn primary" id="pvGo">确认${verb}</button>` : ''}
    </div>`;
  const { host, close } = openSheet(html);
  $('#pvBack',host)?.addEventListener('click',()=>{close();previewSheet({tx_ids:[sel.parent]});});
  $('#pvWith', host)?.addEventListener('click', () => {
    const ids = [...new Set([...plan.steps.map((s) => s.tx), ...conflictTx])];
    close(); previewSheet({ tx_ids: ids });
  });
  $('#pvGo', host)?.addEventListener('click', async (ev) => {
    if (project !== S.projectId) { close(); return; }
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      const r = await api(`/projects/${encodeURIComponent(S.projectId)}/history/revert`, { method: 'POST', body: JSON.stringify({ tx_ids: plan.steps.map(s => s.tx), base_revision: plan.base_revision }) });
      close();
      const name = sel.parent?'这一项':sel.job_id ? '任务的全部修改' : `步骤 ${r.reverted.join('、')}`;
      toast(`已${verb}${sel.parent?'这一项':sel.restoring ? what : name}，生成 ${r.tx}`, { kind: 'ok' });
      refreshHistory({ soon: false });
    } catch (e) {
      // Something changed between preview and confirm: show the new reason, nothing was applied.
      if (e.info?.plan) { close(); showPlan(sel, e.info.plan); toast('没有撤销：文档在预览之后有了冲突的改动', { kind: 'err' }); }
      else { toast(e.message, { kind: 'err' }); button.disabled = false; }
    }
  });
}

// Current page changed: the 当前页 filter follows it.
let lastSlide = null;
onRender('history', () => { if (filter === 'page' && S.slideId !== lastSlide) render(); lastSlide = S.slideId; });
