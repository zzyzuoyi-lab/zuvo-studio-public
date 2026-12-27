// 修改历史 (ADR-009): every document change as one step, who made it, and a way to
// roll back one step or a whole Agent task without touching anything done since.
// Pick a step -> see what it did -> 「撤销此步骤」 -> preview of exactly what will be
// restored or removed (and what blocks it) -> confirm. Status events (online, idle,
// job state) live in 活动, never here, and never get an undo control.
import { S, $, $$, esc, api, view, agentName, openSheet, toast, relTime, onRender, clamp } from './core.js';
import { fitView } from './canvas.js';
import { I } from './icons.js';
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
export function resetHistory() { closePreview?.(); data = null; open.clear(); $('#hist').innerHTML = ''; $('#histFoot').textContent = ''; }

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
let closePreview, request = 0;
const words = (cn, en) => document.documentElement.lang === 'en' ? en : cn;
const preview = sel => api(`/projects/${encodeURIComponent(S.projectId)}/history/preview`, { method: 'POST', body: JSON.stringify(sel) });

async function previewSheet(sel) {
  const project = S.projectId, current = ++request;
  await S.store.settle();
  if (project !== S.projectId || current !== request) return;
  try {
    const plan = await preview(sel);
    if (project === S.projectId && current === request && !$('#sheet').classList.contains('on')) showPlan(sel, plan);
  } catch (e) { if (project === S.projectId) toast(e.message, { kind: 'err' }); }
}

// A removed object has no .hit in the live slide. Draw its footprint at the
// original coordinates in the scaler, never in the document or export stage.
function outline(layer, b, className, label = '') {
  const mark = document.createElement('div');
  mark.className = className;
  if (label) {
    mark.dataset.user = '';
    mark.textContent = label;
  }
  Object.assign(mark.style, { left: b.x+'px', top: b.y+'px', width: Math.max(4,b.w)+'px', height: Math.max(4,b.h)+'px', transform: b.rot ? 'rotate('+b.rot+'deg)' : '' });
  layer.append(mark);
}

// The picker names the original action. The plan describes its inverse.
function partLabel(p) {
  if (!p.element_id || p.kind === 'change') return p.text;
  const added = p.available === (p.kind === 'remove');
  return (added ? words('新增','Added') : words('删除','Removed')) + ' ' +
    p.text.replace(/^(删除 |恢复被删除的 )/, '');
}

function showPlan(sel, initial) {
  const project = S.projectId, origin = { id: S.slideId, selection: S.selection, region: S.region };
  const parts = !sel.job_id && !sel.restoring && !sel.all ? initial.parts : null;
  const picked = new Set(), canvas = $('#canvas'), app = $('#app');
  const ghost = document.createElement('div');
  ghost.className = 'pv-ghosts';
  let plan, restoring = !!sel.restoring, pages, current, selection, seq = 0, busy = false, committed = false;
  const key = p => p.restore || p.tx;
  const {host,close} = openSheet(`
    <aside class="pv-picker">
      <header><h2>${words('逐项撤销 / 恢复','Undo / restore by item')}</h2>
        <button class="icon-btn" data-close aria-label="关闭">${I.close}</button></header>
      <div class="pv-info" role="status"></div>
      <div class="pv-parts">${parts ? parts.map((p,i)=>`<button class="pv-item" data-part="${i}" aria-pressed="false">
        <span>${p.available ? words('撤销','Undo') : words('恢复','Restore')}</span>
        <strong data-user>${esc(partLabel(p))}</strong><small>${p.slide ? words('第 '+p.slide+' 页','Slide '+p.slide) : ''}</small>
      </button>`).join('') : ''}</div>
      <div class="pv-errors" role="alert" hidden></div>
      <footer>${parts?.some(p=>p.available) ? `<button class="btn sm" id="pvAll">${words('选择剩余全部','Select remaining')}</button>` : ''}
        ${parts ? `<button class="btn sm ghost" id="pvClear">${words('清空选择','Clear selection')}</button>` : ''}
        <button class="btn sm" data-close>取消</button></footer>
    </aside>
    <div class="pv-bar" hidden>
      <div class="pv-nav">
        <button type="button" data-dir="-1" aria-label="${words('上一处','Previous slide')}">${I.up}</button>
        <span aria-live="polite"></span>
        <button type="button" data-dir="1" aria-label="${words('下一处','Next slide')}">${I.down}</button>
      </div>
      <button type="button" id="pvGo"></button>
      <button type="button" class="pv-dismiss" data-close aria-label="取消" title="取消">${I.close}</button>
    </div>`, {
      onEscape: () => busy,
      onClose() {
        ++seq;
        closePreview = null;
        observer.disconnect();
        ghost.remove();
        canvas.classList.remove('pv-active');
        app.inert = false;
        if (project !== S.projectId) return;
        const target = committed ? pages?.[current]?.id : origin.id;
        const slide = view()?.slides.find(s => s.id === target);
        if (!slide) return;
        A.gotoSlide(target);
        const ids = committed ? selection : origin.selection;
        A.select(ids.filter(id => slide.elements.some(e => e.id === id)), {region: committed ? null : origin.region});
      }
    });
  closePreview = close;
  const bar = $('.pv-bar',host), go = $('#pvGo',host), nav = $('.pv-nav',bar), picker = $('.pv-picker',host);
  const info = $('.pv-info',picker), list = $('.pv-parts',picker), errors = $('.pv-errors',picker);
  const rows = $$('[data-part]',list), observer = new ResizeObserver(position);
  const card = $('.sheet-card',host);
  card.setAttribute('aria-label', $('h2',picker).textContent);
  app.inert = true;
  canvas.classList.add('pv-active');
  $('#scaler').append(ghost);
  observer.observe(canvas); observer.observe(bar);
  host.onpointerdown = e => { if (e.target === host && !busy) close(); };
  const live = () => closePreview === close && project === S.projectId;
  function position() {
    if (!live()) return;
    const bounds = canvas.getBoundingClientRect();
    const panel = $('#panel').getBoundingClientRect();
    picker.style.width = Math.max(260,panel.width)+'px';
    picker.style.top = panel.top+'px';
    if (bar.hidden) return;
    const rect = $('#scaler').getBoundingClientRect();
    const scale = rect.width / 1280, {x,y,w,h} = pages[current].box;
    const width = bar.offsetWidth, height = bar.offsetHeight;
    const left = clamp(rect.left+(x+w/2)*scale-width/2,bounds.left+6,bounds.right-width-6);
    const below = rect.top+(y+h)*scale+10;
    const above = rect.top+y*scale-height-10;
    const top = below+height <= bounds.bottom-5 ? below : above;
    bar.style.left = left+'px';
    bar.style.top = clamp(top,bounds.top+5,bounds.bottom-height-5)+'px';
  }
  function focusPage(index) {
    current = index;
    const page = pages[index], slide = view().slides.find(s => s.id === page.id);
    const selected = new Set(page.items.map(c=>c.element_id).filter(Boolean));
    selection = [...selected];
    const els = slide?.elements.filter(e=>selected.has(e.id)) || [];
    const missing = page.items.flatMap(c=>c.ghost_page || (c.ghost ? [c.ghost] : []));
    const whole = page.items.some(c=>!c.element_id);
    const targets = [...els, ...missing];
    page.box = !whole && targets.length ? A.union(targets) : {x:0,y:0,w:1280,h:720};
    if (slide) A.gotoSlide(slide.id);
    A.select(els.map(e=>e.id), {region: !els.length && page.id && slide ? page.box : null});
    ghost.replaceChildren();
    ghost.classList.toggle('pv-missing-page', !slide && !!page.id);
    for (const c of page.items) {
      if (c.ghost) outline(ghost, c.ghost, 'pv-ghost', c.text.replace(/^恢复被删除的 /, ''));
      for (const b of c.ghost_page || []) outline(ghost,b,'pv-ghost');
    }
    if (page.id && (whole || (els.length && missing.length))) outline(ghost,page.box,'pv-union');
    const {x,y,w,h} = page.box, rect = $('#scaler').getBoundingClientRect(), bounds = canvas.getBoundingClientRect(), s = rect.width/1280;
    if (rect.left+x*s<bounds.left || rect.top+y*s<bounds.top || rect.left+(x+w)*s>bounds.right || rect.top+(y+h)*s>bounds.bottom) fitView();
    nav.hidden = pages.length < 2;
    $('span',nav).textContent = page.no ? words('第 '+page.no+' 页','Slide '+page.no) : words('文稿','Deck');
    $$('[data-dir]',nav).forEach(b => b.disabled = !pages[index + Number(b.dataset.dir)]);
    bar.hidden = false;
    position();
  }

  function display(next, wanted) {
    plan = next;
    errors.hidden = plan.ok;
    if (!plan.ok) {
      info.textContent = words('请核对冲突或重新选择。','Review the conflicts or change the selection.');
      errors.innerHTML = [...plan.conflicts.map(c=>[c.tx, c.desc, c.labels.slice(0,4).join('、')].join(' · ')),
        ...plan.problems.map(p=>p.message)].map(s=>'<p>'+esc(s)+'</p>').join('');
      const ids = plan.conflicts.filter(c=>c.kind !== 'unknown').map(c=>c.tx);
      if (!restoring && ids.length && !plan.problems.length) {
        const tx_ids = [...new Set([...plan.steps.map(s=>s.tx), ...ids])];
        const more = document.createElement('button');
        more.className = 'btn sm';
        more.textContent = words('连同这些修改一起预览','Include conflicting edits in preview');
        more.onclick = () => { close(); previewSheet({tx_ids,all:true}); };
        errors.append(more);
      }
      return;
    }
    const byPage = new Map();
    for (const c of plan.changes) {
      if (!byPage.has(c.slide_id)) byPage.set(c.slide_id, {id:c.slide_id, no:c.slide, items:[]});
      byPage.get(c.slide_id).items.push(c);
    }
    pages = [...byPage.values()].sort((a,b)=>(a.no || Infinity)-(b.no || Infinity));
    if (!pages.length) return;
    if (!parts) list.innerHTML = plan.changes.map(c=>`<p>${c.slide ? `<small>第 ${c.slide} 页</small> ` : ''}${esc(c.text)}</p>`).join('');
    const n = plan.changes.length;
    const across = pages.filter(p=>p.id).length;
    info.textContent = words(`已选 ${n} 项${across>1?' · 共 '+across+' 页':''}。`,`${n} selected`) +
      (parts && restoring && picked.size < n ? words('同批撤销的项目会一起恢复。',' Items undone together are restored together.') : '') +
      (plan.changes.some(c=>c.ghost || c.ghost_page) ? words('虚线标出原位置。',' Dashed outlines show original positions.') : '');
    go.innerHTML = (restoring ? I.redo : I.undo) + (restoring ? words('确认恢复','Restore') : words('确认撤销','Undo')) + (n>1 ? ` (${n})` : '');
    focusPage(Math.max(0,pages.findIndex(p=>p.id === wanted)));
  }
  const clear = () => {
    seq++;
    plan = null;
    errors.hidden = bar.hidden = true;
    ghost.replaceChildren(); ghost.classList.remove('pv-missing-page');
    A.select([]);
    rows.forEach((row,i)=>row.setAttribute('aria-pressed',String(picked.has(key(parts[i])))));
    info.textContent = words('点选一项定位到画布，可连续选择多项。','Select one or more items to locate them on the slide.');
  };
  async function choose(wanted) {
    clear();
    if (!picked.size) return;
    if (picked.size>2000) {info.textContent = words('一次最多选择 2000 项。','Select up to 2000 items.'); return;}
    const version = seq;
    try {
      const next = await preview({tx_ids:[...picked]});
      if (live() && seq === version) display(next,wanted);
    } catch (e) { if (live() && seq === version) info.textContent = e.message; }
  }
  rows.forEach((row,i)=>row.onclick=()=>{
    const p = parts[i], id = key(p);
    if (!!p.restore !== restoring) picked.clear();
    restoring = !!p.restore;
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    choose(picked.has(id) ? p.slide_id : S.slideId);
  });
  $('#pvClear',host)?.addEventListener('click',()=>{ picked.clear(); clear(); });
  $('#pvAll',host)?.addEventListener('click',()=>{
    picked.clear(); restoring = false;
    parts.filter(p=>p.available).forEach(p=>picked.add(key(p)));
    clear();
    display(initial,S.slideId);
  });
  $$('[data-dir]',nav).forEach(b => b.onclick=()=>focusPage(current + Number(b.dataset.dir)));
  go.onclick = async () => {
    if (!live() || busy || !plan?.ok) return;
    busy = true;
    card.inert = true;
    try {
      const r = await api(`/projects/${encodeURIComponent(project)}/history/revert`, { method: 'POST', body: JSON.stringify({ tx_ids: plan.steps.map(s => s.tx), base_revision: plan.base_revision }) });
      if (!live()) return;
      committed = true;
      close();
      toast((restoring ? words('已恢复','Restored') : words('已撤销','Undone')) + ' · ' + r.tx, { kind:'ok' });
      refreshHistory({soon:false});
    } catch (e) {
      if (!live()) return;
      card.inert = busy = false;
      if (e.info?.plan) { clear(); display(e.info.plan); }
      else toast(e.message, {kind:'err'});
    }
  };
  if (parts) clear(); else display(initial,S.slideId);
  position();
  (rows[0] || (!bar.hidden && go) || $('[data-close]',host)).focus();
}

// Current page changed: the 当前页 filter follows it.
let lastSlide = null;
onRender('history', () => { if (filter === 'page' && S.slideId !== lastSlide) render(); lastSlide = S.slideId; });
