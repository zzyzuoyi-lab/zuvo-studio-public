// Slide rail: keyed thumbnails (each with its own render cache), drag to
// reorder with a live gap, hover actions, and the agent's mark on a slide.
import { S, $, view, invalidate, onRender, openMenu, MOD, reduceMotion, assetUrl } from './core.js';
import { reconcile, newCache } from './reconcile.js';
import { I } from './icons.js';
import * as A from './actions.js';

const list = $('#railList');
const thumbs = new Map(); // slide id -> thumbnail and its last painted snapshot
let lastActive = null, lastProject = null, dragging = false;
function drawThumb(t){
  if(!t.slide || (t.painted===t.slide && t.paintedTheme===t.theme && t.project===S.projectId))return;
  reconcile(t.stage,t.slide,t.theme,t.cache,{assetUrl});
  t.painted=t.slide;t.paintedTheme=t.theme;t.project=S.projectId;
}
const watch=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
  for(const entry of entries){
    const t=thumbs.get(entry.target.dataset.id);
    if(t?.node!==entry.target)continue;
    t.visible=entry.isIntersecting;
    if(t.visible)drawThumb(t);
    else if(t.slide?.id!==S.slideId && t.painted && thumbs.size>20){
      t.stage.replaceChildren();t.stage.style.backgroundImage='';
      t.cache=newCache();t.painted=null;t.paintedTheme=null;
    }
  }
},{root:list,rootMargin:'280px 0px'});

onRender('rail', renderRail);
function renderRail() {
  const v = view();
  if(lastProject!==S.projectId||!v){
    watch?.disconnect();thumbs.clear();list.replaceChildren();
    lastActive=null;lastProject=S.projectId;dragging=false;
  }
  if(!v){$('#railCount').textContent='';return;}
  const working = new Map();
  for (const j of A.activeJobs()) {
    const st = j.status === 'queued' ? 'queued' : 'live';
    const ids = j.scope?.kind === 'deck' ? v.slides.map((s) => s.id) : [j.scope?.slide_id, ...(j.scope?.slide_ids || []), ...(j.scope?.created_slides || [])].filter(Boolean);
    for (const id of ids) if (working.get(id) !== 'live') working.set(id, st);
  }
  list.classList.toggle('pick-pages', S.scope.kind === 'slides');
  const picked = new Set(S.scope.kind === 'slides' ? S.scope.slide_ids : []);
  const seen = new Set();
  let prev = null;
  v.slides.forEach((s, i) => {
    seen.add(s.id);
    let t = thumbs.get(s.id);
    if (!t) t = makeThumb(s.id);
    if (!dragging) { const want = prev ? prev.nextSibling : list.firstChild; if (t.node !== want) list.insertBefore(t.node, want); }
    prev = t.node;
    if(t.index!==i){t.node.querySelector('.num').textContent=i+1;t.index=i;}
    t.node.classList.toggle('active', s.id === S.slideId);
    const frame=t.node.querySelector('.frame');
    frame.tabIndex=s.id===S.slideId||(!S.slideId&&i===0)?0:-1;
    frame.setAttribute('aria-current',String(s.id===S.slideId));
    const title=s.title||s.elements.find(e=>e.textRole==='heading')?.text;
    frame.setAttribute('aria-label','第 '+(i+1)+' 页'+(title?'，'+String(title).slice(0,64):''));
    const status=working.get(s.id)||'';
    if(t.node.dataset.agent!==status)t.node.dataset.agent=status;
    t.node.classList.toggle('in-scope', picked.has(s.id));
    t.slide=s;t.theme=v.theme;
    if(!watch||t.visible||s.id===S.slideId)drawThumb(t);
  });
  for (const [id, t] of thumbs) if (!seen.has(id)) { watch?.unobserve(t.node);t.node.remove(); thumbs.delete(id); }
  $('#railCount').textContent = v.slides.length ? `${v.slides.length} 页` : '';
  if (S.slideId !== lastActive) {
    lastActive = S.slideId;
    thumbs.get(S.slideId)?.node.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }
}

function makeThumb(id) {
  const node = document.createElement('div');
  node.className = 'thumb'; node.dataset.id = id; node.tabIndex = -1;
  node.innerHTML = `<span class="num"></span><div class="frame" role="button"><div class="mini" inert></div><i class="agent-mark"></i></div>
    <div class="thumb-acts"><button class="ta" data-a="dup" title="复制这一页">${I.copy}</button><button class="ta" data-a="del" title="删除这一页">${I.trash}</button></div>`;
  const t = { node, stage: node.querySelector('.mini'), cache: newCache(), visible:false };
  thumbs.set(id, t);watch?.observe(node);
  const frame=node.querySelector('.frame');
  frame.onclick=e=>{if(e.detail===0)A.gotoSlide(id);};
  frame.onkeydown=e=>{
    const key=e.key;
    if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!['Enter',' ','ArrowUp','ArrowDown','Home','End'].includes(key))return;
    e.preventDefault();e.stopPropagation();
    const next=key==='Home'?list.firstElementChild:key==='End'?list.lastElementChild:
      key==='ArrowUp'?node.previousElementSibling:key==='ArrowDown'?node.nextElementSibling:node;
    if(next){A.gotoSlide(next.dataset.id);next.querySelector('.frame').focus();}
  };
  node.querySelector('[data-a="dup"]').onclick = (e) => { e.stopPropagation(); A.duplicateSlide(id); };
  node.querySelector('[data-a="del"]').onclick = (e) => { e.stopPropagation(); A.deleteSlide(id); };
  node.addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('.ta')) startDrag(e, id); });
  node.addEventListener('contextmenu', (e) => {
    e.preventDefault(); A.gotoSlide(id);
    openMenu([
      { label: '新页面', icon: I.plus, fn: A.addSlide },
      { label: '复制这一页', icon: I.copy, fn: () => A.duplicateSlide(id) },
      '-',
      { label: '从这一页开始演示', icon: I.play, kbd: 'F5', fn: () => document.getElementById('presentBtn').click() },
      '-',
      { label: '删除这一页', icon: I.trash, danger: true, fn: () => A.deleteSlide(id) },
    ], { x: e.clientX, y: e.clientY });
  });
  return t;
}

// Pointer drag with FLIP-free gap: siblings shift by transform while dragging.
function startDrag(e, id) {
  const t = thumbs.get(id); const node = t.node;
  const nodes = [...list.children];
  const from = nodes.indexOf(node);
  const y0 = e.clientY; const rects = nodes.map((n) => n.getBoundingClientRect());
  const step = rects[1] ? rects[1].top - rects[0].top : rects[0].height + 10;
  let moved = false, to = from;
  const move = (m) => {
    const dy = m.clientY - y0;
    if (!moved && Math.abs(dy) < 5) return;
    if (!moved) { moved = true; dragging = true; node.classList.add('lifted'); list.classList.add('sorting'); }
    const listRect = list.getBoundingClientRect();
    if (m.clientY < listRect.top + 30) list.scrollTop -= 8; else if (m.clientY > listRect.bottom - 30) list.scrollTop += 8;
    to = Math.max(0, Math.min(nodes.length - 1, from + Math.round(dy / step)));
    node.style.transform = `translateY(${dy}px) scale(1.03)`;
    nodes.forEach((n, i) => {
      if (n === node) return;
      const shift = from < to && i > from && i <= to ? -step : from > to && i >= to && i < from ? step : 0;
      n.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    if (!moved) { A.gotoSlide(id); return; }
    nodes.forEach((n) => { n.style.transform = ''; });
    node.classList.remove('lifted'); list.classList.remove('sorting');
    dragging = false;
    if (to !== from) A.moveSlide(id, to);
    invalidate('rail');
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

$('#addSlide').innerHTML = `${I.plus}<span>新页面</span>`;
$('#addSlide').onclick = A.addSlide;
$('#addSlide').title = `新页面（${MOD}+Enter）`;
