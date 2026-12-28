import {openCoverEditor} from './cover-editor.js';
import {chartGrips} from './chart-direct.js';
import {chartSVG} from './chart-render.js';
// Canvas: view transform (fit / zoom / pan), keyed slide rendering, the
// selection overlay, drag / resize with snapping, marquee, inline text editing,
// the on-canvas "ask the agent" bar and the agent's presence on the slide.
import { S, $, esc, clamp, view, curSlide, labelOf, invalidate, onRender, openMenu, MOD, isMac, agentName, assetUrl, reduceMotion, toast } from './core.js';
import { forceMarqueeKey, isBackdrop, marqueeHits, selectAllIds } from './select.js';
import { afterCanvas } from './live.js';
import { reconcile, newCache } from './reconcile.js';
import { renderElement, transformOf } from './render.js';
import { I } from './icons.js';
import * as A from './actions.js';

const W = 1280, H = 720;
const canvasEl = $('#canvas'), viewport = $('#viewport'), scaler = $('#scaler'), stage = $('#stage'), overlay = $('#overlay');
const cache = newCache();
const hits = new Map();
const V = { s: 1, tx: 0, ty: 0, fit: true };
let selbox = null, guides = null, regionPin = null, editing = null, spaceDown = false;
const hitLayer = document.createElement('div'); hitLayer.className = 'hit-layer'; overlay.appendChild(hitLayer);

// ---------------------------------------------------------------- view transform
function applyView({ animate = false } = {}) {
  if (animate && !reduceMotion.matches) { scaler.classList.add('anim'); clearTimeout(applyView.t); applyView.t = setTimeout(() => scaler.classList.remove('anim'), 240); }
  scaler.style.transform = `translate(${V.tx}px, ${V.ty}px) scale(${V.s})`;
  scaler.style.setProperty('--inv', String(1 / V.s));
  $('#zoomPct').textContent = `${Math.round(V.s * 100)}%`;
  $('#zoomFit').classList.toggle('on', V.fit);
  positionAsk();
}
export function fitView(opts) {
  const r = viewport.getBoundingClientRect();
  if (!r.width) return;
  V.s = Math.max(0.05, Math.min((r.width - 80) / W, (r.height - 132) / H));
  V.tx = (r.width - W * V.s) / 2; V.ty = (r.height - H * V.s) / 2; V.fit = true;
  applyView(opts);
}
export function zoomTo(s, cx, cy, opts) {
  const r = viewport.getBoundingClientRect();
  cx ??= r.width / 2; cy ??= r.height / 2;
  s = clamp(s, 0.1, 4);
  V.tx = cx - (cx - V.tx) * (s / V.s); V.ty = cy - (cy - V.ty) * (s / V.s); V.s = s; V.fit = false;
  clampPan(); applyView(opts);
}
export const zoomBy = (f) => zoomTo(V.s * f, undefined, undefined, { animate: true });
function clampPan() {
  const r = viewport.getBoundingClientRect(), m = 120;
  V.tx = clamp(V.tx, m - W * V.s, r.width - m); V.ty = clamp(V.ty, m - H * V.s, r.height - m);
}
new ResizeObserver(() => { if (V.fit) fitView(); else { clampPan(); applyView(); } }).observe(viewport);

viewport.addEventListener('wheel', (e) => {
  if (editing) return;
  const r = viewport.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) { zoomTo(V.s * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top); }
  else if (!V.fit) { V.tx -= e.deltaX; V.ty -= e.deltaY; clampPan(); applyView(); }
  e.preventDefault();
}, { passive: false });

function stagePoint(ev) {
  const r = viewport.getBoundingClientRect();
  return { x: (ev.clientX - r.left - V.tx) / V.s, y: (ev.clientY - r.top - V.ty) / V.s };
}

// ---------------------------------------------------------------- render
onRender('canvas', renderCanvas);
function renderCanvas() {
  const v = view(), slide = curSlide();
  canvasEl.classList.toggle('is-empty', !v?.slides.length);
  if (!slide) { afterCanvas(stage, null); stage.replaceChildren(); cache.slideId = null; cache.map.clear(); clearOverlay(); renderPresence(); positionAsk(); return; }
  const added = reconcile(stage, slide, v.theme, cache, { assetUrl });
  canvasEl.classList.toggle('slide-blank', !slide.elements.length);
  const now = Date.now();
  for (const id of added) if (S.flash.get(id)?.until > now && !reduceMotion.matches) cache.map.get(id).node.classList.add('zp-new');
  if (editing) { const n = cache.map.get(editing.id)?.node; if (n) n.style.visibility = 'hidden'; }
  renderOverlay(slide);
  afterCanvas(stage, slide);
  renderPresence();
  positionAsk();
}

function clearOverlay() { hitLayer.replaceChildren(); overlay.replaceChildren(hitLayer); hits.clear(); selbox = guides = regionPin = null; }

function renderOverlay(slide) {
  if (overlay.dataset.slideId !== slide.id) { clearOverlay(); overlay.dataset.slideId = slide.id; }
  const busy = busyIds();
  const now = Date.now();
  const seen = new Set();
  let prev = null;
  for (const el of slide.elements) {
    seen.add(el.id);
    let h = hits.get(el.id);
    if (!h) { h = document.createElement('div'); h.className = 'hit'; h.dataset.id = el.id; hits.set(el.id, h); }
    const want = prev ? prev.nextSibling : hitLayer.firstChild; // same z-order as the stage
    if (h !== want) hitLayer.insertBefore(h, want);
    prev = h;
    h.style.left = `${el.x}px`; h.style.top = `${el.y}px`;
    h.style.width = `${Math.max(el.w, 6)}px`; h.style.height = `${Math.max(el.h, 6)}px`;
    h.style.transform = el.rot ? `rotate(${el.rot}deg)` : '';
    if (el.h < 6) h.style.marginTop = `${(el.h - 6) / 2}px`; else h.style.marginTop = '';
    h.dataset.label = labelOf(el);
    h.classList.toggle('sel', S.selection.includes(el.id));
    h.classList.toggle('locked', !!el.locked);
    h.classList.toggle('agent-busy', busy.has(el.id));
    const f = S.flash.get(el.id);
    if (f && f.until > now) {
      if (h.dataset.flashAt !== String(f.at)) { h.classList.remove('agent-touch'); void h.offsetWidth; h.classList.add('agent-touch'); h.dataset.flashAt = String(f.at); h.dataset.who = f.who; }
    } else h.classList.remove('agent-touch');
  }
  for (const [id, h] of hits) if (!seen.has(id)) { h.remove(); hits.delete(id); }
  // selection box + handles
  const sel = slide.elements.filter((e) => S.selection.includes(e.id));
  if (sel.length) {
    if (!selbox) { selbox = document.createElement('div'); selbox.className = 'selbox'; overlay.appendChild(selbox); }
    const b = A.union(sel);
    Object.assign(selbox.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, transform: '' });
    const resizable = sel.length === 1 && !sel[0].locked;
    const key = resizable ? `r:${sel[0].h < 4 ? 'line' : 'box'}` : 'none';
    if (selbox.dataset.key !== key) {
      selbox.dataset.key = key;
      const dirs = !resizable ? [] : sel[0].h < 4 ? ['w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
      selbox.innerHTML = dirs.map((d) => `<i class="handle h-${d}" data-dir="${d}"></i>`).join('') + '<span class="sizetip"></span>';
    }
    selbox.classList.toggle('multi', sel.length > 1);
    const chart=resizable&&sel[0].type==='chart'?sel[0]:null;
    selbox.classList.toggle('chart-frame',!!chart);
    const store=S.store;
    chartGrips(selbox,chart,chart&&cache.map.get(chart.id)?.node,{
      current:()=>store===S.store&&curSlide()?.id===slide.id&&S.selection.length===1&&S.selection[0]===chart.id&&
        curSlide().elements.some(e=>e.id===chart.id&&!e.locked&&e.rev===chart.rev),
      commit:series=>store.commit([{op:'update_element',element_id:chart.id,props:{series}}],'手动调整图表数据'),
      notify:toast
    });
  } else if (selbox) { selbox.remove(); selbox = null; }
  if (S.region) {
    if (!regionPin) { regionPin = document.createElement('div'); regionPin.className = 'region-pin'; overlay.appendChild(regionPin); }
    Object.assign(regionPin.style, { left: `${S.region.x}px`, top: `${S.region.y}px`, width: `${S.region.w}px`, height: `${S.region.h}px` });
  } else if (regionPin) { regionPin.remove(); regionPin = null; }
}

// ---------------------------------------------------------------- agent presence
function jobsHere() { return A.activeJobs().filter((j) => j.scope?.kind === 'deck' || j.scope?.slide_id === S.slideId || j.scope?.slide_ids?.includes(S.slideId) || j.scope?.created_slides?.includes(S.slideId)); }
function busyIds() {
  const ids = new Set();
  for (const j of jobsHere()) {
    if (j.stage?.state === 'working' && j.stage.slide_id === S.slideId && ['running','claimed'].includes(j.status)) {
      for (const id of j.stage.element_ids) ids.add(id);
    }
  }
  for (const j of jobsHere()) if (j.status !== 'queued' && j.scope.kind === 'selection') j.scope.element_ids.forEach((id) => ids.add(id));
  return ids;
}
function renderPresence() {
  const jobs = jobsHere();
  const live = jobs.find((j) => j.status === 'claimed' || j.status === 'running');
  const ask = jobs.find((j) => j.status === 'needs_input');
  const queued = jobs.filter((j) => j.status === 'queued');
  canvasEl.classList.toggle('agent-slide', !!live && live.scope.kind !== 'selection');
  const b = $('#agentBanner');
  const j = live || ask || queued[0];
  if (!j) { b.classList.remove('on'); return; }
  const who = esc(agentName(j.claimed_by));
  const text = esc(j.instruction.length > 42 ? `${j.instruction.slice(0, 42)}…` : j.instruction);
  b.className = `agent-banner on ${live ? 'live' : ask ? 'ask' : 'queued'}`;
  b.innerHTML = live ? `<i class="pulse"></i><b>${who}</b> 正在改：${text}`
    : ask ? `<i class="pulse"></i><b>${who}</b> 有问题想问你 · 在右侧回复`
      : `<i class="dot"></i>排队中${queued.length > 1 ? ` ${queued.length} 条` : ''}：${text}`;
}

// ---------------------------------------------------------------- ask bar
const ask = $('#ask'), askInput = $('#askInput');
let askOpen = false;
function selectionScreenBox() {
  const slide = curSlide(); if (!slide) return null;
  let b = null;
  if (S.selection.length) { const els = slide.elements.filter((e) => S.selection.includes(e.id)); if (els.length) b = A.union(els); }
  if (!b && S.region) b = S.region;
  if (!b) return null;
  return { x: V.tx + b.x * V.s, y: V.ty + b.y * V.s, w: b.w * V.s, h: b.h * V.s };
}
export function positionAsk() {
  const b = selectionScreenBox();
  const show = !!b && !editing && !canvasEl.classList.contains('dragging');
  ask.classList.toggle('on', show);
  if (!show) { if (askOpen && !b) closeAsk(); return; }
  const r = viewport.getBoundingClientRect();
  const aw = ask.offsetWidth || 200, ah = ask.offsetHeight || 34;
  let x = b.x + b.w / 2 - aw / 2, y = b.y + b.h + 12;
  if (y + ah > r.height - 56) y = b.y - ah - 12;
  if (y < 8) y = clamp(b.y + 12, 8, r.height - ah - 8);
  x = clamp(x, 10, r.width - aw - 10);
  ask.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  const n = S.selection.length;
  $('#askScope').textContent = n ? (n === 1 ? labelOf(curSlide()?.elements.find((e) => e.id === S.selection[0])) : `${n} 个元素`) : `区域 ${S.region.w}×${S.region.h}`;
}
export function openAsk() {
  if (!selectionScreenBox()) return false;
  askOpen = true; ask.classList.add('open'); positionAsk();
  requestAnimationFrame(() => { askInput.focus(); positionAsk(); });
  return true;
}
function closeAsk() { askOpen = false; ask.classList.remove('open'); askInput.blur(); requestAnimationFrame(positionAsk); }
$('#askPill').onclick = openAsk;
$('#askPill').innerHTML = `${I.spark}<span>让 Agent 改</span><kbd>/</kbd>`;
$('#askSend').innerHTML = I.send;
$('#askForm').onsubmit = async (e) => {
  e.preventDefault();
  const text = askInput.value;
  if (!text.trim()) return;
  askInput.value = '';
  closeAsk();
  const project = S.projectId;
  if (await A.sendInstruction(text)) invalidate('feed');
  else if (project===S.projectId && !askInput.value) askInput.value=text;
};
askInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAsk(); }
  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $('#askForm').requestSubmit(); }
});
askInput.addEventListener('blur', () => { if (!askInput.value.trim()) setTimeout(() => { if (document.activeElement !== askInput) { askOpen = false; ask.classList.remove('open'); positionAsk(); } }, 120); });

// ---------------------------------------------------------------- snapping
function snapTargets(slide, exclude) {
  const xs = [0, W / 2, W], ys = [0, H / 2, H];
  for (const e of slide.elements) {
    if (exclude.has(e.id)) continue;
    if (isBackdrop(e)) continue; // full-bleed backgrounds add nothing
    xs.push(e.x, e.x + e.w / 2, e.x + e.w); ys.push(e.y, e.y + e.h / 2, e.y + e.h);
  }
  return { xs, ys };
}
function nearest(vals, targets) {
  const thr = 6 / V.s; let best = null;
  for (const v of vals) for (const t of targets) { const d = t - v; if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; }
  return best;
}
function showGuides(gx, gy) {
  if (!guides) { guides = document.createElement('div'); guides.className = 'guides'; overlay.appendChild(guides); }
  guides.innerHTML = (gx != null ? `<i class="gv" style="left:${gx}px"></i>` : '') + (gy != null ? `<i class="gh" style="top:${gy}px"></i>` : '');
}
function hideGuides() { guides?.remove(); guides = null; }

// ---------------------------------------------------------------- pointer
function dragSession({ onMove, onUp }) {
  let raf = 0, last = null;
  const move = (e) => { last = e; if (!raf) raf = requestAnimationFrame(() => { raf = 0; onMove(last); }); };
  const up = (e) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    cancelAnimationFrame(raf); if (last) onMove(last);
    canvasEl.classList.remove('dragging'); hideGuides(); onUp(e);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

overlay.addEventListener('pointerdown', (ev) => {
  if (editing || spaceDown || ev.button !== 0) return;
  const slide = curSlide(); if (!slide) return;
  ev.preventDefault();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  // Forced marquee (APP-026a): with Ctrl (⌘) held, a press never grabs the object
  // under it, however large. A drag draws a box; a click keeps toggling the object.
  if (forceMarqueeKey(ev, isMac)) return startMarquee(ev, slide, { force: true, clickId: ev.target.closest('.hit')?.dataset.id || null });
  const handle = ev.target.closest('.handle');
  if (handle) return startResize(ev, slide, handle.dataset.dir);
  const hit = ev.target.closest('.hit');
  const insideSel = !hit && ev.target.closest('.selbox');
  if (hit || insideSel) {
    const id = hit ? hit.dataset.id : null;
    const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    if (id && additive) { A.select(S.selection.includes(id) ? S.selection.filter((x) => x !== id) : [...S.selection, id]); return; }
    // Components are groups: the first click takes the whole group, a click
    // on a member of the already selected group drills into that element.
    let drill = null;
    if (id && !S.selection.includes(id)) { A.select(groupOf(slide, id)); hintBackdrop(slide, id); }
    else if (id && S.selection.length > 1 && sameIds(S.selection, groupOf(slide, id))) drill = id;
    return startMove(ev, slide, drill);
  }
  startMarquee(ev, slide);
});

function groupOf(slide, id) {
  const g = slide.elements.find((e) => e.id === id)?.group;
  return g ? slide.elements.filter((e) => e.group === g).map((e) => e.id) : [id];
}
const sameIds = (a, b) => a.length === b.length && b.every((x) => a.includes(x));

function startMove(ev, slide, drill = null) {
  const els = slide.elements.filter((e) => S.selection.includes(e.id) && !e.locked);
  if (!els.length) return;
  const start = els.map((e) => ({ ...e }));
  const box = A.union(start);
  const T = snapTargets(slide, new Set(S.selection));
  const p0 = stagePoint(ev);
  let moved = false, dx = 0, dy = 0;
  dragSession({
    onMove(mv) {
      const p = stagePoint(mv); let ddx = p.x - p0.x, ddy = p.y - p0.y;
      if (!moved && Math.hypot(ddx, ddy) * V.s < 3) return;
      if (!moved) { moved = true; canvasEl.classList.add('dragging'); positionAsk(); }
      if (mv.shiftKey) { if (Math.abs(ddx) > Math.abs(ddy)) ddy = 0; else ddx = 0; }
      let gx = null, gy = null;
      if (!mv.altKey) {
        const sx = nearest([box.x + ddx, box.x + ddx + box.w / 2, box.x + ddx + box.w], T.xs);
        const sy = nearest([box.y + ddy, box.y + ddy + box.h / 2, box.y + ddy + box.h], T.ys);
        if (sx) { ddx += sx.d; gx = sx.t; } if (sy) { ddy += sy.d; gy = sy.t; }
      }
      dx = Math.round(ddx); dy = Math.round(ddy);
      showGuides(gx, gy);
      const t = `translate(${dx}px, ${dy}px)`;
      for (const s of start) {
        const n = cache.map.get(s.id)?.node, h = hits.get(s.id);
        if (n) n.style.transform = `${t} ${transformOf(s)}`.trim();
        if (h) h.style.transform = `${t}${s.rot ? ` rotate(${s.rot}deg)` : ''}`;
      }
      if (selbox) selbox.style.transform = t;
    },
    onUp() {
      if (!moved && drill) { A.select([drill]); return; }
      if (!moved || (!dx && !dy)) { renderOverlay(slide); positionAsk(); return; }
      S.store.commit(start.map((s) => ({ op: 'update_element', element_id: s.id, props: { x: s.x + dx, y: s.y + dy } })), 'move');
    },
  });
}

function startResize(ev, slide, dir) {
  const el = slide.elements.find((e) => e.id === S.selection[0]); if (!el) return;
  const s0 = { x: el.x, y: el.y, w: el.w, h: el.h };
  const ratio = s0.w / (s0.h || 1);
  const T = snapTargets(slide, new Set([el.id]));
  const p0 = stagePoint(ev);
  const corner = dir.length === 2;
  let r = { ...s0 };
  canvasEl.classList.add('dragging'); positionAsk();
  const tip = selbox?.querySelector('.sizetip');
  dragSession({
    onMove(mv) {
      const p = stagePoint(mv); const dx = p.x - p0.x, dy = p.y - p0.y;
      let { x, y, w, h } = s0;
      if (dir.includes('e')) w = s0.w + dx;
      if (dir.includes('w')) { x = s0.x + dx; w = s0.w - dx; }
      if (dir.includes('s')) h = s0.h + dy;
      if (dir.includes('n')) { y = s0.y + dy; h = s0.h - dy; }
      let gx = null, gy = null;
      if (!mv.altKey) {
        if (dir.includes('e')) { const s = nearest([x + w], T.xs); if (s) { w += s.d; gx = s.t; } }
        if (dir.includes('w')) { const s = nearest([x], T.xs); if (s) { x += s.d; w -= s.d; gx = s.t; } }
        if (dir.includes('s')) { const s = nearest([y + h], T.ys); if (s) { h += s.d; gy = s.t; } }
        if (dir.includes('n')) { const s = nearest([y], T.ys); if (s) { y += s.d; h -= s.d; gy = s.t; } }
      }
      const keep = corner && (mv.shiftKey !== (el.type === 'image'));
      if (keep && s0.h > 0) {
        if (Math.abs(w / s0.w) >= Math.abs(h / s0.h)) h = w / ratio; else w = h * ratio;
        if (dir.includes('w')) x = s0.x + s0.w - w;
        if (dir.includes('n')) y = s0.y + s0.h - h;
        gx = gy = null;
      }
      w = Math.max(4, w); h = Math.max(el.h < 4 ? el.h : 4, h);
      r = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      showGuides(gx, gy);
      const n = cache.map.get(el.id)?.node, hh = hits.get(el.id);
      for (const node of [n, hh, selbox]) if (node) Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${node === hh ? Math.max(r.w, 6) : r.w}px`, height: `${node === hh ? Math.max(r.h, 6) : r.h}px` });
      if(el.type==='chart'&&n){
        try{n.innerHTML=chartSVG({...el,w:r.w,h:r.h},'chartResize');}
        catch{ /* Imported legacy charts keep their fallback view while resizing. */ }
        const handles=selbox?.querySelector('.chart-grips');if(handles)handles.hidden=true;
      }
      if (tip) tip.textContent = `${r.w} × ${r.h}`;
    },
    onUp(event) {
      if (tip) tip.textContent = '';
      const handles=selbox?.querySelector('.chart-grips');if(handles)handles.hidden=false;
      if (event.type==='pointercancel'||curSlide()?.id!==slide.id||!curSlide().elements.some(e=>e.id===el.id&&e.rev===el.rev&&!e.locked)){
        const entry=cache.map.get(el.id);
        if(entry){entry.key=null;entry.value=null;}
        renderCanvas();return;
      }
      if (r.x === s0.x && r.y === s0.y && r.w === s0.w && r.h === s0.h) { positionAsk(); return; }
      S.store.commit([{ op: 'update_element', element_id: el.id, props: r }], 'resize');
    },
  });
}

function startMarquee(ev, slide, { force = false, clickId = null } = {}) {
  const p0 = stagePoint(ev);
  const base = ev.shiftKey ? [...S.selection] : [];
  const mq = document.createElement('div'); mq.className = force ? 'marquee force' : 'marquee';
  let rect = null, cancelled = false;
  const restore = () => { for (const [id, h] of hits) h.classList.toggle('sel', S.selection.includes(id)); };
  // Esc while dragging drops the box and leaves the selection as it was.
  const onKey = (k) => {
    if (k.key !== 'Escape') return;
    k.preventDefault(); k.stopImmediatePropagation();
    cancelled = true; mq.remove(); canvasEl.classList.remove('dragging'); restore();
  };
  addEventListener('keydown', onKey, true);
  dragSession({
    onMove(mv) {
      if (cancelled) return;
      const p = stagePoint(mv);
      rect = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      if (rect.w * V.s < 3 && rect.h * V.s < 3) return;
      if (!mq.parentNode) { overlay.appendChild(mq); canvasEl.classList.add('dragging'); }
      Object.assign(mq.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
      const inside = marqueeHits(slide.elements, rect);
      for (const [id, h] of hits) h.classList.toggle('sel', base.includes(id) || inside.includes(id));
    },
    onUp() {
      removeEventListener('keydown', onKey, true);
      mq.remove();
      if (cancelled) return;
      if (!rect || (rect.w * V.s < 3 && rect.h * V.s < 3)) {
        // a click, not a drag: Ctrl/⌘ + click toggles the object under the pointer, as before
        if (clickId) A.select(S.selection.includes(clickId) ? S.selection.filter((x) => x !== clickId) : [...S.selection, clickId]);
        else if (!ev.shiftKey) A.select([]);
        return;
      }
      const ids = [...new Set([...base, ...marqueeHits(slide.elements, rect)])];
      const region = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
      // A drag over empty space (or only over the backdrop) is a region for the agent; over elements it is a selection.
      A.select(ids, { region: ids.length ? null : region });
      dispatchEvent(new CustomEvent('zppt:marquee', { detail: { force, ids, region: ids.length ? null : region } }));
      if (!ids.length) requestAnimationFrame(openAsk);
    },
  });
}
export const selectAllOnPage = () => A.select(selectAllIds(curSlide()?.elements || []));

// The first time someone picks a full-page picture, say how to reach what lies on it.
let backdropHinted = false;
function hintBackdrop(slide, id) {
  const el = slide.elements.find((e) => e.id === id);
  if (backdropHinted || !el || !isBackdrop(el) || slide.elements.length < 2) return;
  backdropHinted = true;
  toast(`选中的是铺满整页的背景。要框选它上面的对象，按住 ${MOD} 拖动。`, { ms: 6000 });
}

// Holding Ctrl (⌘) over the canvas shows that a drag will draw a box. A short
// delay keeps the hint out of the way of Ctrl+Z and the other shortcuts.
let overCanvas = false, forceTimer = 0;
const forceHint = document.createElement('div'); forceHint.className = 'force-hint'; forceHint.setAttribute('role', 'status');
forceHint.innerHTML = '<b>框选模式</b>拖动选择多个对象，铺满整页的背景不会被选中';
canvasEl.appendChild(forceHint);
const forceKeyName = isMac ? 'Meta' : 'Control';
const forceOff = () => { clearTimeout(forceTimer); forceTimer = 0; canvasEl.classList.remove('force-marquee'); };
viewport.addEventListener('pointerenter', () => { overCanvas = true; });
viewport.addEventListener('pointerleave', () => { overCanvas = false; });
addEventListener('keydown', (e) => {
  if (e.key !== forceKeyName) { forceOff(); return; }
  if (e.repeat || editing || isTyping() || !curSlide()) return;
  clearTimeout(forceTimer);
  forceTimer = setTimeout(() => { if (overCanvas) canvasEl.classList.add('force-marquee'); }, 220);
});
addEventListener('keyup', (e) => { if (e.key === forceKeyName) forceOff(); });
addEventListener('blur', forceOff);

// space / middle-button panning
addEventListener('keydown', (e) => { if (e.code === 'Space' && !isTyping() && !e.repeat) { spaceDown = true; canvasEl.classList.add('panning'); e.preventDefault(); } });
addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; canvasEl.classList.remove('panning'); } });
viewport.addEventListener('pointerdown', (ev) => {
  if (!(spaceDown || ev.button === 1)) return;
  ev.preventDefault(); ev.stopPropagation();
  const x0 = ev.clientX, y0 = ev.clientY, tx = V.tx, ty = V.ty;
  canvasEl.classList.add('grabbing');
  dragSession({ onMove(m) { V.tx = tx + m.clientX - x0; V.ty = ty + m.clientY - y0; V.fit = false; clampPan(); applyView(); }, onUp() { canvasEl.classList.remove('grabbing'); } });
}, true);
// Clicking the grey surround clears the selection.
viewport.addEventListener('pointerdown', (ev) => { if (ev.target === viewport && ev.button === 0 && !spaceDown) A.select([]); });

export const isTyping = () => { const a = document.activeElement; return !!a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable); };

// ---------------------------------------------------------------- context menu
overlay.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  const hit = ev.target.closest('.hit');
  if (hit && !S.selection.includes(hit.dataset.id)) A.select([hit.dataset.id]);
  const has = S.selection.length > 0;
  const locked = has && curSlide().elements.filter((e) => S.selection.includes(e.id)).every((e) => e.locked);
  const at = { x: ev.clientX, y: ev.clientY };
  if (!has) {
    openMenu([
      { label: '让 Agent 改这一页', icon: I.spark, fn: () => { $('#composerInput').focus(); } },
      '-',
      { label: '粘贴', icon: I.copy, kbd: `${MOD}+V`, fn: () => A.paste() },
      { label: '全选', kbd: `${MOD}+A`, fn: selectAllOnPage },
    ], at);
    return;
  }
  const gHit = curSlide().elements.find((e) => e.id === S.selection[0])?.group;
  openMenu([
    { label: '让 Agent 改', icon: I.spark, kbd: '/', fn: openAsk },
    ...(gHit && !sameIds(S.selection, groupOf(curSlide(), S.selection[0])) ? [{ label: '选中整个组件', fn: () => A.select(groupOf(curSlide(), S.selection[0])) }] : []),
    '-',
    { label: '再制', icon: I.copy, kbd: `${MOD}+D`, fn: A.duplicateSelection },
    { label: '复制', kbd: `${MOD}+C`, fn: A.copySelection },
    { label: '粘贴', kbd: `${MOD}+V`, fn: () => A.paste() },
    '-',
    { label: '置于顶层', icon: I.front, kbd: `${MOD}+⇧+]`, fn: () => A.setZ('front') },
    { label: '上移一层', icon: I.up, kbd: `${MOD}+]`, fn: () => A.setZ('forward') },
    { label: '下移一层', icon: I.down, kbd: `${MOD}+[`, fn: () => A.setZ('backward') },
    { label: '置于底层', icon: I.back, kbd: `${MOD}+⇧+[`, fn: () => A.setZ('back') },
    '-',
    { label: locked ? '解锁' : '锁定（Agent 不会改它）', icon: locked ? I.unlock : I.lock, kbd: `${MOD}+L`, fn: A.toggleLock },
    { label: '删除', icon: I.trash, kbd: 'Delete', danger: true, disabled: locked, fn: A.deleteSelection },
  ], at);
});

import {openCharts} from './chart-panel.js';
// ---------------------------------------------------------------- inline rich text editing
overlay.addEventListener('dblclick', (ev) => {
  if (editing) return;
  const slide = curSlide(); if (!slide) return;
  const hit = ev.target.closest('.hit');
  const p = stagePoint(ev);
  const el = hit ? slide.elements.find((e) => e.id === hit.dataset.id)
    : [...slide.elements].reverse().find((e) => p.x >= e.x && p.x <= e.x + e.w && p.y >= e.y && p.y <= e.y + e.h);
  if(el?.type==='chart'&&!el.locked)return openCharts(el);
  if (!el || el.scenario || !(el.type === 'text' || el.type === 'shape') || el.locked) return;
  openRichEditor(el);
});

export function editSelectedText() {
  const el = curSlide()?.elements.find((e) => e.id === S.selection[0]);
  if (el && !el.scenario && (el.type === 'text' || el.type === 'shape') && !el.locked) { openRichEditor(el); return true; }
  return false;
}

// An editable copy of the element drawn by the same renderer. Ctrl+B/I/U
// style the selection; the DOM is read back into runs via computed styles.
function openRichEditor(el) {
  if(el.titleArt)return openCoverEditor(el.id);
  S.store.flush();
  const node = renderElement(el, view().theme, { assetUrl });
  node.classList.add('inline-editor');
  let inner = node.querySelector('.zp-text-inner');
  if (!inner) {
    const body = renderElement({ ...el, text: ' ' }, view().theme).querySelector('.zp-shape-text');
    node.appendChild(body); inner = body.querySelector('.zp-text-inner'); inner.textContent = '';
  }
  inner.contentEditable = 'true'; inner.spellcheck = false;
  inner.style.outline = 'none'; inner.style.minHeight = '1em'; inner.style.cursor = 'text';
  editing = { id: el.id };
  const stageNode = cache.map.get(el.id)?.node;
  if (stageNode) stageNode.style.visibility = 'hidden';
  overlay.appendChild(node);
  canvasEl.classList.add('is-editing');
  positionAsk();
  inner.focus();
  getSelection().selectAllChildren(inner);
  let closed = false;
  const done = (commit) => {
    if (closed) return; closed = true;
    const props = commit ? readRuns(inner) : null;
    node.remove(); editing = null; canvasEl.classList.remove('is-editing');
    const n = cache.map.get(el.id)?.node; if (n) n.style.visibility = '';
    positionAsk();
    if (!props) return;
    const same = props.runs ? JSON.stringify(props.runs) === JSON.stringify(el.runs || null) : (!el.runs && props.text === (el.text || ''));
    if (!same) S.store.commit([{ op: 'update_element', element_id: el.id, props: props.runs ? { runs: props.runs, text: props.runs.map((r) => r.text).join('') } : { text: props.text, runs: null } }], props.runs ? 'edit rich text' : 'edit text');
  };
  inner.addEventListener('keydown', (k) => {
    const mod = k.ctrlKey || k.metaKey;
    if (k.key === 'Escape') { done(false); k.preventDefault(); }
    else if (k.key === 'Enter' && mod) { done(true); k.preventDefault(); }
    else if (mod && ['b', 'i', 'u'].includes(k.key.toLowerCase())) { document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[k.key.toLowerCase()]); k.preventDefault(); }
    k.stopPropagation();
  });
  inner.addEventListener('paste', (p) => { p.preventDefault(); document.execCommand('insertText', false, p.clipboardData.getData('text/plain')); });
  inner.addEventListener('blur', () => done(true));
}

const BLOCKS = new Set(['DIV', 'P', 'LI', 'UL', 'OL']);
const rgbToHex = (c) => { const m = c.match(/\d+/g); return m ? m.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('').toUpperCase() : null; };
function styleOf(node) {
  const cs = getComputedStyle(node);
  return { bold: parseInt(cs.fontWeight, 10) >= 600, italic: cs.fontStyle === 'italic', underline: cs.textDecorationLine.includes('underline'), color: rgbToHex(cs.color), fontSize: Math.round(parseFloat(cs.fontSize)) };
}
function readRuns(root) {
  const base = styleOf(root);
  const runs = [];
  const push = (text, st) => {
    const r = { text };
    for (const k of ['bold', 'italic', 'underline']) if (st[k] !== base[k]) r[k] = st[k];
    if (st.color !== base.color) r.color = st.color;
    if (st.fontSize !== base.fontSize) r.fontSize = st.fontSize;
    runs.push(r);
  };
  const newline = () => { const last = runs[runs.length - 1]; if (last && !last.text.endsWith('\n')) last.text += '\n'; };
  let firstBlock = true;
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.textContent) push(c.textContent.replace(/ /g, ' '), styleOf(c.parentElement)); }
      else if (c.nodeName === 'BR') { if (!(c.parentElement.childNodes.length === 1 && BLOCKS.has(c.parentElement.nodeName))) push('\n', base); }
      else if (BLOCKS.has(c.nodeName)) {
        if (c.nodeName === 'DIV' || c.nodeName === 'P' || c.nodeName === 'LI') { if (!firstBlock || runs.length) newline(); firstBlock = false; if (!runs.length && c.childNodes.length === 1 && c.firstChild.nodeName === 'BR') runs.push({ text: '' }); }
        walk(c);
      } else walk(c);
    }
  };
  walk(root);
  const out = [];
  for (const r of runs) {
    const prev = out[out.length - 1];
    if (prev && ['bold', 'italic', 'underline', 'color', 'fontSize'].every((k) => prev[k] === r[k])) prev.text += r.text; else out.push({ ...r });
  }
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.replace(/\n$/, '');
  const clean = out.filter((r) => r.text !== '');
  const styled = clean.some((r) => Object.keys(r).length > 1);
  return styled ? { runs: clean } : { text: clean.map((r) => r.text).join('') };
}

// ---------------------------------------------------------------- HUD
$('#zoomOut').innerHTML = I.minus; $('#zoomIn').innerHTML = I.plus; $('#zoomFit').innerHTML = I.fit;
$('#zoomOut').onclick = () => zoomBy(1 / 1.25);
$('#zoomIn').onclick = () => zoomBy(1.25);
$('#zoomFit').onclick = () => fitView({ animate: true });
$('#zoomPct').onclick = (e) => openMenu([
  { label: '适应窗口', kbd: `${MOD}+0`, fn: () => fitView({ animate: true }) },
  '-',
  ...[0.5, 1, 1.5, 2].map((z) => ({ label: `${z * 100}%`, kbd: z === 1 ? `${MOD}+1` : '', fn: () => zoomTo(z, undefined, undefined, { animate: true }) })),
], e.currentTarget);
