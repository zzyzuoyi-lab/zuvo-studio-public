// Studio core: API, shared state, the optimistic deck store, the frame
// scheduler and small UI primitives (toast, menu, sheet). No rendering here.

export const TOKEN = document.querySelector('meta[name="zppt-token"]').content;
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = isMac ? '⌘' : 'Ctrl';
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

export async function api(path, opts = {}) {
  const res = await fetch(`/api${path}`, { ...opts, headers: { 'content-type': 'application/json', 'x-zppt-token': TOKEN, ...(opts.headers || {}) } });
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('json') ? await res.json() : await res.blob();
  if (!res.ok) { const e = new Error(body?.error?.message || res.statusText); e.info = body?.error; e.status = res.status; throw e; }
  return body;
}

export const uid = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------- state
export const S = {
  projectId: null, projects: [], practice: false,
  store: null,
  slideId: null, selection: [], region: null,
  // What the next Agent request may change. 'auto' = the selection, else the current page.
  // 'slides' / 'deck' are explicit choices; the Studio never widens a selection on its own.
  scope: { kind: 'auto', slide_ids: [] },
  jobs: [], agents: [], messages: [], seq: 0,
  latencies: [], log: [], live: null, studioId: null,
  flash: new Map(), // element id -> {until, who}
  connected: false,
  provider:'codex', sessions:{},
  get connection() { return this.sessions[this.provider]; },
  set connection(value) { this.sessions[this.provider]=value; },
};
export const view = () => S.store?.view() || null;
export const curSlide = () => view()?.slides.find((s) => s.id === S.slideId) || null;
export const slideIndex = (id = S.slideId) => view()?.slides.findIndex((s) => s.id === id) ?? -1;
export const assetUrl = (src) => `/api/projects/${S.projectId}/${src}?token=${encodeURIComponent(TOKEN)}`;

const TYPE_LABEL = { text: '文本', shape: '形状', image: '图片', line: '线条', table: '表格', chart: '图表' };
export function labelOf(el) {
  if (!el) return '';
  if (el.name) return el.name;
  if (el.type === 'text' || (el.type === 'shape' && (el.text || el.runs))) {
    const t = (el.runs ? el.runs.map((r) => r.text).join('') : el.text || '').replace(/\s+/g, ' ').trim();
    if (t) return t.length > 16 ? `${t.slice(0, 16)}…` : t;
  }
  return TYPE_LABEL[el.type] || el.type;
}
export const typeLabel = (t) => TYPE_LABEL[t] || t;

export function agentName(id) {
  const a = S.agents.find((x) => x.agent_id === id);
  return a?.name || id || 'Agent';
}

// ---------------------------------------------------------------- scheduler
// Every view registers a renderer; invalidate() marks parts dirty and one
// animation frame redraws them, however many events arrived in between.
const renderers = new Map();
const dirty = new Set();
let frame = 0;
export function onRender(part, fn) { renderers.set(part, fn); }
export function invalidate(...parts) {
  for (const p of parts.length ? parts : renderers.keys()) dirty.add(p);
  if (!frame) frame = requestAnimationFrame(flushFrame);
}
function flushFrame() {
  frame = 0;
  const parts = [...dirty]; dirty.clear();
  for (const p of parts) { try { renderers.get(p)?.(); } catch (e) { console.error(`render ${p}`, e); } }
}

// ---------------------------------------------------------------- local op application
function findEl(d, id) {
  for (const s of d.slides) { const i = s.elements.findIndex((e) => e.id === id); if (i >= 0) return { slide: s, el: s.elements[i], index: i }; }
  return null;
}
export function applyLocal(d, op) {
  switch (op.op) {
    case 'update_element': {
      const h = findEl(d, op.element_id); if (!h) return;
      for (const [k, v] of Object.entries(op.props || {})) { if (v === null) delete h.el[k]; else h.el[k] = v; }
      if (Number.isInteger(op.z)) { h.slide.elements.splice(h.index, 1); h.slide.elements.splice(clamp(op.z, 0, h.slide.elements.length), 0, h.el); }
      return;
    }
    case 'delete_element': { const h = findEl(d, op.element_id); if (h) h.slide.elements.splice(h.index, 1); return; }
    case 'add_element': {
      const s = d.slides.find((x) => x.id === op.slide_id); if (!s) return;
      const el = structuredClone(op.element);
      s.elements.splice(Number.isInteger(op.index) ? op.index : s.elements.length, 0, el);
      return;
    }
    case 'add_slide': {
      const s = { id: op.slide_id, notes: op.notes || '', title: op.title || '', elements: [] };
      if (op.background) s.background = op.background;
      if (op.transition) s.transition = op.transition;
      d.slides.splice(Number.isInteger(op.index) ? op.index : d.slides.length, 0, s);
      return;
    }
    case 'delete_slide': d.slides = d.slides.filter((s) => s.id !== op.slide_id); return;
    case 'move_slide': { const i = d.slides.findIndex((s) => s.id === op.slide_id); if (i < 0) return; const [s] = d.slides.splice(i, 1); d.slides.splice(clamp(op.index, 0, d.slides.length), 0, s); return; }
    case 'set_slide': { const s = d.slides.find((x) => x.id === op.slide_id); if (!s) return; for (const [k, v] of Object.entries(op.props || {})) { if (v === null) delete s[k]; else s[k] = v; } return; }
    case 'set_deck': if ('title' in op.props) d.title = op.props.title; if (op.props.theme) {
      d.theme = { ...d.theme, ...op.props.theme };
      for (const k of ['direction', 'motion_recipe', 'type', 'competition']) if (d.theme[k] === null) delete d.theme[k];
    } return;
  }
}

// Server events -> confirmed deck.
export function applyEvent(d, e) {
  switch (e.op) {
    case 'add_slide': d.slides = d.slides.filter((s) => s.id !== e.slide_id); d.slides.splice(e.index, 0, e.after); break;
    case 'delete_slide': d.slides = d.slides.filter((s) => s.id !== e.slide_id); break;
    case 'move_slide': { const i = d.slides.findIndex((s) => s.id === e.slide_id); if (i < 0) break; const [s] = d.slides.splice(i, 1); d.slides.splice(e.index, 0, s); break; }
    case 'set_slide': {
      const slide = d.slides.find(s => s.id === e.slide_id);
      if (!slide) break;
      // The event contains the complete slide settings. JSON omits cleared fields.
      for (const key of ['background', 'transition', 'notes', 'title']) {
        if (!Object.hasOwn(e.after, key)) delete slide[key];
      }
      Object.assign(slide, e.after);
      break;
    }
    case 'add_element': case 'update_element': {
      const s = d.slides.find((x) => x.id === e.slide_id); if (!s) break;
      const i = s.elements.findIndex((x) => x.id === e.element_id);
      if (i >= 0) s.elements.splice(i, 1);
      s.elements.splice(e.index, 0, e.after);
      break;
    }
    case 'delete_element': { const s = d.slides.find((x) => x.id === e.slide_id); if (s) s.elements = s.elements.filter((x) => x.id !== e.element_id); break; }
    case 'set_deck': Object.assign(d, e.after); break;
  }
  if (e.revision !== undefined) d.revision = Math.max(d.revision, e.revision);
}

// ---------------------------------------------------------------- optimistic store
// base     = what the server confirmed (snapshot + events)
// pending  = batches sent or queued but not yet echoed back by events
// draft    = coalesced element props not yet sent (inspector typing)
// view()   = base + pending + draft, recomputed lazily.
// Batches go out one at a time; each uses the newest revision we know about,
// so a burst of edits from this Studio never conflicts with itself.
export class DeckStore {
  constructor(deck, { onError, onChange }) {
    this.locations=new Map();
    this.base = deck; this.pending = []; this.draft = new Map(); this.draftSummary = '';
    this.knownRev = deck.revision; this.busy = false; this._view = null;
    this.onError = onError; this.onChange = onChange; this.draftTimer = 0;
    this.idle = Promise.resolve(); this._resolveIdle = null;
  }
  view() {
    if(this._view)return this._view;
    if(!this.pending.length&&!this.draft.size)return this.base;
    // Share unmodified slides. Copy the affected list once per preview and
    // replace only modified objects, including successive edits in one frame.
    const v={...this.base,slides:this.base.slides.slice()};
    const writable=new Map();
    const edit=op=>{
      const target=op.element_id;
      let sid=op.slide_id;
      if(target){
        sid=this.locations.get(target);
        if(!sid || !v.slides.some(s=>s.id===sid && s.elements.some(e=>e.id===target))){
          sid=findEl(v,target)?.slide.id;
          if(sid)this.locations.set(target,sid);
        }
        if(!sid)return;
      }
      if(sid && !['add_slide','delete_slide','move_slide'].includes(op.op)){
        let slide=writable.get(sid);
        if(!slide){
          const at=v.slides.findIndex(s=>s.id===sid);
          if(at<0)return;
          slide={...v.slides[at],elements:v.slides[at].elements.slice()};
          v.slides[at]=slide;writable.set(sid,slide);
        }
        if(op.op==='update_element'){
          const at=slide.elements.findIndex(e=>e.id===target);
          if(at<0)return;
          slide.elements[at]={...slide.elements[at]};
        }
        applyLocal({slides:[slide]},op);
      }else{
        if(sid)writable.delete(sid);
        applyLocal(v,op);
      }
    };
    for(const b of this.pending)for(const op of b.ops)edit(op);
    for(const [id,props] of this.draft)edit({op:'update_element',element_id:id,props});
    return this._view=v;
  }
  touch() { this._view = null; this.onChange?.(); }
  resetBase(deck) { this.locations.clear(); this.base = deck; this.knownRev = Math.max(this.knownRev, deck.revision); this.pending = this.pending.filter((b) => !b.rev || b.rev > deck.revision); this.touch(); }
  event(e) {
    const next={...this.base,slides:this.base.slides.slice()};
    if(e.element_id||e.op==='set_slide'){
      const i=next.slides.findIndex(s=>s.id===e.slide_id);
      if(i>=0)next.slides[i]={...next.slides[i],elements:next.slides[i].elements.slice()};
      if(e.op==='delete_element')this.locations.delete(e.element_id);
    }
    applyEvent(next,e);
    this.base=next;
    if (e.revision !== undefined) {
      this.knownRev = Math.max(this.knownRev, e.revision);
      for (const b of this.pending) if (b.rev === e.revision) b.seen += 1;
      this.pending = this.pending.filter((b) => !(b.rev && (b.seen >= b.events || this.base.revision > b.rev)));
    }
    this.touch();
  }
  // Coalesced element edits (sent after a short pause or on flush()).
  stage(id, props, summary = 'edit', delay = 260) {
    // Coalesce repeated input from the same gesture, never the next field.
    if(this.draft.size && (summary!==this.draftSummary || summary==='inspector' &&
      (!this.draft.has(id)||Object.keys(props).some(k=>!Object.hasOwn(this.draft.get(id),k)))))this.flush();
    this.draft.set(id, { ...(this.draft.get(id) || {}), ...props });
    this.draftSummary = summary;
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.flush(), delay);
    this.touch();
  }
  flush() {
    clearTimeout(this.draftTimer);
    if (!this.draft.size) return;
    const ops = [...this.draft].map(([id, props]) => ({ op: 'update_element', element_id: id, props }));
    this.draft.clear();
    this._enqueue(ops, this.draftSummary);
  }
  commit(ops, summary) { this.flush(); if (ops.length) this._enqueue(ops, summary); }
  _enqueue(ops, summary) {
    this.pending.push({ ops, summary, rev: 0, events: 0, seen: 0, sent: false });
    if (!this._resolveIdle) this.idle = new Promise((r) => { this._resolveIdle = r; });
    this.touch();
    this._pump();
  }
  async _pump() {
    if (this.busy) return;
    const b = this.pending.find((x) => !x.sent);
    if (!b) { this._resolveIdle?.(); this._resolveIdle = null; return; }
    this.busy = true; b.sent = true;
    try {
      const r = await api(`/projects/${S.projectId}/ops`, { method: 'POST', body: JSON.stringify({ actor: { kind: 'human', id: 'studio' }, ops: b.ops, base_revision: this.knownRev, summary: b.summary }) });
      b.rev = r.revision; b.events = r.events;
      this.knownRev = Math.max(this.knownRev, r.revision);
      if (this.base.revision >= r.revision) this.pending = this.pending.filter((x) => x !== b);
    } catch (err) {
      this.pending = []; this.draft.clear();
      this.busy = false; this.touch();
      this._resolveIdle?.(); this._resolveIdle = null;
      this.onError?.(err);
      return;
    }
    this.busy = false;
    this.touch();
    this._pump();
  }
  async settle() { this.flush(); await this.idle; }
}

// ---------------------------------------------------------------- toast
let toastTimer = 0;
export function toast(msg, { kind = 'info', action = null, ms = 3600 } = {}) {
  const host = $('#toast');
  host.className = `toast ${kind}`;
  const mark=kind==='ok'?'M4 9l3 3 7-7':kind==='err'?'M5 5l8 8M13 5l-8 8':kind==='warn'?'M9 4v6m0 3v.1':'M9 8v5m0-8v.1';
  host.setAttribute('aria-live',kind==='err'?'assertive':'polite');
  host.innerHTML = `<svg viewBox="0 0 18 18" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="8" opacity=".25"/><path d="${mark}"/></svg><span class="toast-msg">${esc(msg)}</span>${action ? `<button class="toast-act">${esc(action.label)}</button>` : ''}<button class="toast-end" type="button" aria-label="关闭">×</button>`;
  $('.toast-end',host).onclick=()=>hide();
  if (action) $('.toast-act', host).onclick = () => { hide(); action.fn(); };
  host.offsetWidth; // restart the enter transition
  host.classList.add('on');
  const hide = () => host.classList.remove('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, ms);
}

// ---------------------------------------------------------------- menu
// items: [{label, icon?, kbd?, fn, danger?, disabled?, checked?} | '-' | {html}]
let menuCleanup = null;
export function closeMenu() { menuCleanup?.(); menuCleanup = null; }
export function openMenu(items, at, { align = 'start', className = '' } = {}) {
  closeMenu();
  const m = $('#menu');
  m.className = `menu ${className}`;
  m.innerHTML = '';
  const buttons = [];
  for (const it of items) {
    if (it === '-') { m.insertAdjacentHTML('beforeend', '<div class="menu-sep"></div>'); continue; }
    if (it.node) { m.appendChild(it.node); continue; }
    const b = document.createElement('button');
    b.className = `menu-item${it.danger ? ' danger' : ''}${it.checked ? ' checked' : ''}`;
    b.disabled = !!it.disabled;
    b.innerHTML = `<span class="mi-icon">${it.icon || ''}</span><span class="mi-label">${esc(it.label)}</span>${it.hint ? `<span class="mi-hint">${esc(it.hint)}</span>` : ''}${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}`;
    b.onclick = () => { closeMenu(); it.fn?.(); };
    if(it.userText)b.querySelector('.mi-label').dataset.user='';
    if(it.title)b.title=it.title;
    buttons.push(b);
    if(it.action){
      const row=document.createElement('div'),a=document.createElement('button');
      row.className='menu-row';a.className='menu-action';a.type='button';
      a.title=it.action.label;a.setAttribute('aria-label',it.action.label);a.innerHTML=it.action.icon;
      a.onclick=()=>{closeMenu();it.action.fn();};
      row.append(b,a);m.appendChild(row);
    }else m.appendChild(b);
  }
  m.style.left = '0px'; m.style.top = '0px';
  m.classList.add('on');
  const r = m.getBoundingClientRect();
  let x, y;
  if (at instanceof Element) { const a = at.getBoundingClientRect(); x = align === 'end' ? a.right - r.width : a.left; y = a.bottom + 6; }
  else { x = at.x; y = at.y; }
  x = clamp(x, 8, innerWidth - r.width - 8); y = clamp(y, 8, innerHeight - r.height - 8);
  m.style.left = `${x}px`; m.style.top = `${y}px`;
  const onDown = (e) => { if (!m.contains(e.target)) closeMenu(); };
  const onKey = (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeMenu(); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if(e.target.tagName==='SELECT')return;
      const n = Array.from(m.querySelectorAll('button.menu-item:not(:disabled)')).filter(b=>!b.closest('[hidden]'));
      const j = n.indexOf(document.activeElement);
      n[(j + (e.key === 'ArrowDown' ? 1 : -1) + n.length) % n.length]?.focus(); e.preventDefault(); e.stopPropagation();
    } else if (i < 0 && e.key !== 'Tab' && !m.contains(document.activeElement)) { /* let typing reach inputs inside the menu */ }
  };
  setTimeout(() => addEventListener('pointerdown', onDown, true));
  addEventListener('keydown', onKey, true);
  addEventListener('blur', closeMenu);
  menuCleanup = () => { m.classList.remove('on'); removeEventListener('pointerdown', onDown, true); removeEventListener('keydown', onKey, true); removeEventListener('blur', closeMenu); };
  return m;
}

// ---------------------------------------------------------------- sheet (modal)
export function openSheet(html, { onClose, onEscape } = {}) {
  const host = $('#sheet');
  $('#toast')?.classList.remove('on');
  host.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true">${html}</div>`;
  host.classList.add('on');
  const close = () => { host.classList.remove('on'); removeEventListener('keydown', onKey, true); onClose?.(); };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    if (host.querySelector('dialog[open]')) return;
    if (!onEscape?.()) close();
    e.stopPropagation();
    e.preventDefault();
  };
  addEventListener('keydown', onKey, true);
  host.onpointerdown = (e) => { if (e.target === host) close(); };
  $$('[data-close]', host).forEach((b) => b.onclick = close);
  setTimeout(() => $('[autofocus], .sheet-card button.primary', host)?.focus());
  return { host, close };
}

export function relTime(ts) {
  const s = (Date.now() - Date.parse(ts)) / 1000;
  if (s < 45) return '刚刚';
  if (s < 3600) return `${Math.round(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.round(s / 3600)} 小时前`;
  return new Date(ts).toLocaleDateString();
}
