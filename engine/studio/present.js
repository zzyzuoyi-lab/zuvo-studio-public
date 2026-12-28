// HTML-first presenter: renders the live deck (same renderer as the Studio)
// and plays element motion on the same schedule the PPTX exporter writes.
import { transitionByKind, linkedMorphSlides, isLinkedMorph, orbitOffsets } from './office-transitions.js';
import { renderSlide, renderElement, paintBackground, transformOf } from './render.js';
import { animationNode, schedule, filmStops, applyAnimation, finalStyle, motionClass } from './motion.js';

import { bindLanguage } from './locale.js';
import { flyDeparture } from './scenario.js';
const offline = document.getElementById('offlineDeck');
const TOKEN = document.querySelector('meta[name="zppt-token"]')?.content;
const q = new URLSearchParams(offline ? '' : location.search);
const project = q.get('project');
const stage = document.getElementById('stage');
const template = !project && /^[a-f0-9]{64}$/.test(q.get('template')) ? q.get('template') : null;
const templateRoot = template && '/api/templates/local/' + template;
const study = !project && /^t\d{3}(-[a-z]+)?$/.test(q.get('study')) ? q.get('study') : null;
const media = new Map();
function offlineMedia(id) {
  if (!media.has(id)) {
    const data = document.getElementById(id);
    if (!data || data.type !== 'application/octet-stream') return '';
    const bin = atob(data.textContent), bytes = new Uint8Array(bin.length);
    for (let i=0; i<bin.length; i++) bytes[i]=bin.charCodeAt(i);
    media.set(id, URL.createObjectURL(new Blob([bytes], {type:data.dataset.mime})));
    data.remove();
  }
  return media.get(id);
}
const assetUrl = (src) => offline ? offlineMedia(src) : (template ? templateRoot + '/' + src : study ? '/api/showcase/' + encodeURIComponent(src) : `/api/projects/${project}/${src}`) + '?token=' + encodeURIComponent(TOKEN);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let deck = null, idx = Math.max(0, Number(q.get('slide') || 1) - 1), step = 0, seq = 0;
// 预览 (设计库 → 动画): plays slides slide..to by itself, each click group as soon as the one
// before has finished, then starts over. No controls, no notes.
const preview = q.get('preview') === '1';
if (!preview) bindLanguage();
const library = preview && q.get('library') === '1' && !template;
const span = { from: idx, to: Math.max(idx, Number(q.get('to') || q.get('slide') || 1) - 1) };
if (preview) document.documentElement.classList.add('preview');
let autoTimer = 0;
function autoplay(offset = 0) {
  if (!preview) return;
  clearTimeout(autoTimer);
  const groups = groupsOf(deck.slides[idx]);
  const g = step >= 0 ? groups[step] : null;
  const build = g ? Math.min(12000, Math.max(0, ...g.items.map((it) => it.start + (Number.isFinite(it.span) ? it.span : it.duration)))) : 0;
  const more = step < groups.length - 1;
  autoTimer = setTimeout(() => {
    if (more) { step += 1; draw(step); autoplay(); } else if (idx < Math.min(span.to, deck.slides.length - 1)) enter(idx + 1, { play: true }); else enter(span.from);
  }, offset + build + (more ? 450 : 1800));
}

function fit() { stage.style.transform = `translate(-50%,-50%) scale(${Math.min(innerWidth / 1280, innerHeight / 720)})`; }
addEventListener('resize', fit);

let film = null;
const triggered = new Map();
function groupsOf(slide) { return schedule(slide).filter(g=>!g.clickTarget); }
function bindTriggers(node,slide) {
  const groups = new Map();
  for (const group of schedule(slide)) if (group.clickTarget) {
    if (!groups.has(group.clickTarget)) groups.set(group.clickTarget,[]);
    groups.get(group.clickTarget).push(group);
  }
  for (const [id,sequence] of groups) {
    const target=animationNode(node,id,{});
    if (!target) continue;
    target.style.cursor='pointer';
    const count=triggered.get(id)||0;
    const each=(g,visit)=>{
      for (const it of g.items) for (const member of it.members||[it.id]) {
        const el=animationNode(node,member,it);
        if(el)visit(el,it);
      }
    };
    sequence.forEach((g,i)=>each(g,(el,it)=>{
      if (i<count) finalStyle(el,it);
      else if (motionClass(it.effect)==='entr')el.classList.add('zm-wait');
    }));
    target.addEventListener('click',event=>{
      event.stopPropagation();
      const n=(triggered.get(id)||0)%sequence.length;
      const tracks=new Map();
      each(sequence[n],(el,it)=>{
        el.classList.remove('zm-wait');
        el.style.visibility='';
        if (!tracks.has(el)) tracks.set(el,[]);
        tracks.get(el).push(it);
      });
      for (const [el,items] of tracks) {
        if(reduce){for(const it of items)finalStyle(el,it); continue;}
        el.style.animationName='none';void el.offsetWidth;
        el.classList.add('zm-run'); applyAnimation(el,items);
      }
      triggered.set(id,n+1);
    });
  }
}

// Draw the slide. Groups up to `step` have been triggered; `animateGroup`
// plays now (after `offset` ms, the slide transition), earlier groups are
// shown in the state they leave (exits hidden, emphasis held).
function draw(animateGroup = -1, offset = 0, settleEntrances = false) {
  const slide = deck.slides[idx];
  if (!slide) return;
  const values = new Map();
  if(stage.dataset.slide===slide.id) for(const input of stage.querySelectorAll('[data-scenario] input')){
    values.set(input.closest('[data-id]').dataset.id+'/'+input.dataset.field,input.value);
  }
  const node = renderSlide(slide, deck.theme, { assetUrl, interactive:true });
  for (const input of node.querySelectorAll('[data-scenario] input')){
    const previous=values.get(input.closest('[data-id]').dataset.id+'/'+input.dataset.field);
    if(previous!==undefined){input.value=previous;input.dispatchEvent(new Event('input'));}
  }
  // a redraw for the next click keeps videos playing where they were
  const playing = new Map([...stage.querySelectorAll('[data-id] > video')].map((v) => [v.parentElement.dataset.id + '@' + stage.dataset.slide, v.currentTime]));
  stage.replaceChildren(node);
  stage.dataset.slide = slide.id;
  const groups = groupsOf(slide);
  for (const v of node.querySelectorAll('[data-id] > video')) {
    const id = v.parentElement.dataset.id;
    if (groups.some(g=>g.items.some(it=>it.id===id && motionClass(it.effect)==='mediacall'))) {
      v.autoplay=false; v.pause();
      const t = playing.get(id + '@' + slide.id);
      if(t) v.currentTime=t;
      continue;
    }
    const t = playing.get(v.parentElement.dataset.id + '@' + slide.id);
    if (t && !library) v.currentTime = t;
    v.play?.().catch(() => {});
  }
  const stops = !preview && !reduce && animateGroup === 0 ? filmStops(slide) : [];
  film = stops.length ? { node, stops, origin:performance.now()+offset, video:node.querySelector('video') } : null;
  const running = new Map();
  groups.forEach((g, gi) => {
    for (const it of g.items) for (const member of it.members || [it.id]) {
      const el = animationNode(node,member,it);
      if (!el) continue;
      if (motionClass(it.effect)==='mediacall') {
        const video=el.querySelector('video');
        if (video && gi===animateGroup) setTimeout(()=>{
          if (!video.isConnected) return;
          if (it.effect==='ppt-84') video.pause();
          else if (it.effect==='ppt-85') { video.pause(); video.currentTime=0; }
          else {
            const cmd=it.native?.tree.find(c=>c[0]==='childTnLst')?.find(c=>c[0]==='cmd')?.[1]?.cmd;
            const bookmark=/^playFromBookmark\((.+)\)$/.exec(cmd)?.[1] || 'A';
            const marker=slide.elements.find(e=>e.id===member)?.bookmarks?.find(b=>b.name===bookmark);
            video.currentTime=it.effect==='ppt-150'?(marker?.time??1000)/1000:Number(/^playFrom\(([\d.]+)\)$/.exec(cmd)?.[1]||0);
            video.play()?.catch(()=>{});
          }
        },it.start+offset);
        continue;
      }
      if (gi > step) { if (motionClass(it.effect) === 'entr') el.classList.add('zm-wait'); continue; }
      if (settleEntrances && !g.click && motionClass(it.effect) === 'entr') continue;
      const key = `${slide.id}|${it.id}|${it.effect}|${it.start}`;
      if (gi === animateGroup && !reduce) {
        el.classList.add('zm-run');
        if (!running.has(el)) running.set(el, []);
        running.get(el).push(it);
        if (it.repeat === 'loop') loopClock.set(key, performance.now() + offset + it.start);
      } else if (it.repeat === 'loop' && !reduce) {
        // 重复直到幻灯片末尾: keeps turning after later clicks, continuing from where it is
        const t0 = loopClock.get(key) ?? performance.now();
        el.classList.add('zm-run');
        if (!running.has(el)) running.set(el, []);
        running.get(el).push({ ...it, start: t0 - performance.now() - offset });
      } else finalStyle(el, it);
    }
  });
  for (const [el, items] of running) applyAnimation(el, items, offset);
  bindTriggers(node,slide);
  const hint = document.querySelector('#bar #pos + span');
  if(hint){
    const keys=slide.elements.map(el=>el.link?.key).filter(Boolean);
    if(!hint.dataset.standard)hint.dataset.standard=hint.textContent;
    const symbols={ArrowLeft:'←',ArrowUp:'↑',ArrowDown:'↓',ArrowRight:'→'};
    hint.textContent=keys.length
      ? (document.documentElement.lang==='en'?'Click a choice or press ':'点击选项或按 ')+keys.map(k=>symbols[k]||k).join('  ')+'  ·  F'
      : hint.dataset.standard;
  }
  document.getElementById('pos').textContent = `${idx + 1} / ${deck.slides.length}`;
  if (!offline && !preview && !template) history.replaceState(null, '', '?' + new URLSearchParams({ ...(study ? { study } : { project }), slide: idx + 1 }));
}

const loopClock = new Map(); // looping effects: when each started, so a redraw continues them
const GEOMETRY = new Set(['id', 'x', 'y', 'w', 'h', 'rot', 'morph', 'link', 'motion', 'name', 'locked', 'group', 'role']);
const lookOf = (e) => JSON.stringify(Object.keys(e).filter((k) => !GEOMETRY.has(k)).sort().map((k) => [k, e[k]]));
const sameLook = (a, b) => lookOf(a) === lookOf(b);
const translucent = (e) => (e.opacity ?? 1) < 1 || (typeof e.fill === 'object' && e.fill?.stops?.some((st) => (st.opacity ?? 1) < 1));
function enter(i, { play = false, previous = false } = {}) {
  loopClock.clear();
  triggered.clear();
  const origin = idx, before = deck.slides[idx], beforeNode = stage.firstElementChild;
  idx = Math.max(0, Math.min(deck.slides.length - 1, i));
  const slide = deck.slides[idx], groups = groupsOf(slide);
  if (previous && !preview && !reduce && filmStops(slide).length) previous = false;
  const returning = origin > idx && isLinkedMorph(before, slide);
  // A tile has no presenter to click through a blank opening frame.
  step = previous ? groups.length - 1 : !preview && groups.length && groups[0].click ? -1 : 0;
  const tr = (play || (previous && returning)) && !reduce && before && beforeNode && slide.transition?.kind !== 'cut' ? slide.transition : null;
  draw(previous ? -1 : step, tr ? tr.duration : 0, returning);
  if (tr) playTransition(tr, before, beforeNode, stage.firstElementChild, returning);
  if (preview) autoplay(tr ? tr.duration : 0);
  else armAdvance(tr ? tr.duration : 0);
}
// 设置自动换片时间: once the last group has been released, the slide moves on after
// max(its build, advanceAfter), counted from the end of its transition.
let advanceTimer = 0;
function armAdvance(offset = 0) {
  clearTimeout(advanceTimer);
  const slide = deck.slides[idx], after = slide?.transition?.advanceAfter;
  const groups = groupsOf(slide);
  if (after === undefined || idx >= deck.slides.length - 1 || step < groups.length - 1) return;
  const g = groups[Math.max(0, step)];
  const build = g && !(step < 0) ? Math.max(0, ...g.items.map((it) => it.start + (it.span ?? it.duration))) : 0;
  const at = idx;
  advanceTimer = setTimeout(() => { if (idx === at) enter(idx + 1, { play: true }); }, offset + Math.max(after, build));
}
function advanceFilm() {
  if (!film) return false;
  const {node, stops, origin, video} = film;
  const now = performance.now(), elapsed = now - origin;
  while (stops.length && stops[0] <= elapsed) stops.shift();
  if (!stops.length) return false;
  // Finish a running slide transition before touching its new content.
  if (elapsed < 0) return true;
  const target = stops.shift();
  // Let the last fraction of the entrance play normally. Only advance the
  // authored CSS tracks, leaving transitions and any ambient UI untouched.
  const jump = target - elapsed - 150;
  if (jump <= 0) return true;
  for (const el of node.querySelectorAll('.zm-run')) {
    for (const animation of el.getAnimations()) {
      if (animation.animationName?.startsWith('zm-')) animation.currentTime = (animation.currentTime || 0) + jump;
    }
  }
  if (video && Number.isFinite(video.duration) && video.duration > 0) {
    const pos = video.currentTime + jump/1000;
    video.currentTime = video.loop ? pos % video.duration : Math.min(pos,video.duration);
  }
  film.origin -= jump;
  armAdvance(film.origin - now);
  return true;
}

function next() {
  if (advanceFilm()) return;
  const groups = groupsOf(deck.slides[idx]);
  if (step < groups.length - 1) { step += 1; draw(step); if (preview) autoplay(); else armAdvance(); } else if (idx < deck.slides.length - 1) enter(idx + 1, { play: true });
}

// Slide transitions (deck slide.transition): fade, push, and morph, where
// elements sharing a `morph` key with the previous slide travel, resize, turn
// and recolour into their new state (PowerPoint 平滑).
// both ends write the same transform functions (3D only when either end turns in 3D) so they interpolate
const box = (e, o = e) => ({ left: `${e.x}px`, top: `${e.y}px`, width: `${e.w}px`, height: `${e.h}px`, transform: e.rot3d || o.rot3d ? transformOf(e, true) : (e.rot ? `rotate(${e.rot}deg)` : 'rotate(0deg)') });
function playTransition(tr, before, oldNode, newNode, returning = false) {
  // Outgoing layers are still visible, but their slide links are no longer active.
  oldNode.inert = true;
  const dur = tr.duration, easing = 'cubic-bezier(.45,.05,.25,1)';
  const opt = { duration: dur, easing, fill: 'both' };
  const done = (n) => n.animate([{ opacity: 1 }, { opacity: 0 }], opt).finished.then(() => n.remove()).catch(() => {});
  const spec=transitionByKind.get(tr.kind);
  if (spec?.kind.startsWith('office-')) {
    const name=spec.english;
    const sign=/Right|Down/.test(name)?1:-1;
    const vertical=/Up|Down/.test(name);
    const rot=vertical?'rotateX':'rotateY';
    const vector=vertical?`0 ${sign*100}%`:`${sign*100}% 0`;
    stage.prepend(oldNode);
    const dissolve=()=>oldNode.remove();
    if (/Cube|Rotate|Flip|Orbit|Switch|Gallery|Box|Doors|Window|Conveyor/.test(name)) {
      newNode.animate([{transform:`perspective(1500px) ${rot}(${-sign*92}deg)`,opacity:0},{transform:`perspective(1500px) ${rot}(0deg)`,opacity:1}],opt);
      oldNode.animate([{opacity:1},{transform:`perspective(1500px) ${rot}(${sign*90}deg)`,opacity:0}],opt).finished.then(dissolve,dissolve);
    } else if (/Wheel|Circle|Diamond|Vortex|Ripple|Honeycomb/.test(name)) {
      newNode.animate([{clipPath:'circle(0% at 50% 50%)'},{clipPath:'circle(75% at 50% 50%)'}],opt).finished.then(dissolve,dissolve);
    } else if (/Warp|FlyThrough|Fracture|Crush|Origami/.test(name)) {
      newNode.animate([{scale:/Out/.test(name)?2:.2,opacity:0},{scale:1,opacity:1}],opt).finished.then(dissolve,dissolve);
    } else if (/Black/.test(name)) {
      newNode.animate([{opacity:0},{opacity:0,offset:.5},{opacity:1}],opt);
      oldNode.animate([{opacity:1},{opacity:0,offset:.5},{opacity:0}],opt).finished.then(dissolve,dissolve);
    } else if (/Left|Right|Up|Down/.test(name)){
      newNode.animate([{translate:vector,opacity:.25},{translate:'0 0',opacity:1}],opt).finished.then(dissolve,dissolve);
    } else newNode.animate([{opacity:0},{opacity:1}],opt).finished.then(dissolve,dissolve);
    return;
  }
  if (tr.kind === 'cut') { oldNode.remove(); return; }
  if (tr.kind === 'flash') {
    newNode.animate([{ filter: 'brightness(1.5)', opacity: 0.25 }, { filter: 'brightness(1)', opacity: 1 }], opt);
    return;
  }
  if (tr.kind === 'wipe') {
    const clipPath = { left: 'inset(0 0 0 100%)', right: 'inset(0 100% 0 0)', up: 'inset(100% 0 0 0)', down: 'inset(0 0 100% 0)' }[tr.direction || 'left'];
    stage.prepend(oldNode);
    newNode.animate([{ clipPath }, { clipPath: 'inset(0)' }], opt).finished.then(() => oldNode.remove()).catch(() => oldNode.remove());
    return;
  }
  if (tr.kind === 'fade') {
    Object.assign(oldNode.style, { position: 'absolute', inset: '0', zIndex: 50 });
    newNode.appendChild(oldNode); done(oldNode); return;
  }
  if (['push', 'cover', 'pull'].includes(tr.kind)) {
    const v = { left: ['100%', '0'], right: ['-100%', '0'], up: ['0', '100%'], down: ['0', '-100%'] }[tr.direction || 'left'];
    const vec = (k) => (v[1] === '0' ? `${k} 0` : `0 ${k}`);
    const into = v[1] === '0' ? v[0] : v[1];
    const out = into.startsWith('-') ? into.slice(1) : `-${into}`;
    stage.style.overflow = 'hidden';
    if (tr.kind === 'cover') stage.prepend(oldNode); else stage.appendChild(oldNode);
    if (tr.kind !== 'pull') newNode.animate([{ translate: vec(into) }, { translate: vec('0') }], opt);
    const cleanup = () => { oldNode.remove(); stage.style.overflow = ''; };
    oldNode.animate([{ translate: vec('0') }, { translate: vec(tr.kind === 'cover' ? '0' : out) }], opt).finished.then(cleanup, cleanup);
    return;
  }
  // morph
  const slide = deck.slides[idx];
  const oldBg = document.createElement('div');
  Object.assign(oldBg.style, { position: 'absolute', inset: '0', zIndex: 0 });
  paintBackground(oldBg, before, deck.theme, assetUrl);
  newNode.prepend(oldBg); done(oldBg);
  // A morph must not turn the next page's delayed entrances into a flash.
  // Keep title changes readable even if the agent didn't pair the text boxes.
  const builds=new Set(groupsOf(slide).flatMap((g, gi) => returning && gi <= step ? [] :
    g.items.filter(m=>motionClass(m.effect)==='entr').flatMap(m=>m.members || [m.id])));
  const words=e=>e.type==='text'||(e.type==='shape'&&!!(e.text||e.runs?.length));
  const byKey = new Map(before.elements.filter((e) => e.morph).map((e) => [e.morph, e]));
  const arcs = orbitOffsets(byKey, slide.elements);
  const lowest = new Map(); // old element id -> the lowest node standing for it on the new slide
  for (const el of slide.elements) {
    const n = newNode.querySelector(`[data-id="${CSS.escape(el.id)}"]`);
    if (!n) continue;
    const from = el.morph && byKey.get(el.morph);
    if (!from) {
      if(builds.has(el.id))continue;
      const frames=[{opacity:0},{opacity:1}];
      if(words(el))frames.splice(1,0,{offset:.48,opacity:0});
      n.animate(frames,{...opt,fill:'backwards'});
      continue;
    }
    const arc = arcs.size && arcs.get(el.morph.split('-',3).join('-'));
    // Add only position keyframes. Rotation, size and text opacity keep
    // their original tracks on both the incoming and outgoing copies.
    const travel = frames => {
      if (!arc) return frames;
      const positions = arc.map(({offset,dx,dy}) => ({
        offset, left:(from.x+(el.x-from.x)*offset+dx)+'px', top:(from.y+(el.y-from.y)*offset+dy)+'px',
      }));
      return [{...frames[0],offset:0}, ...positions, ...frames.slice(1,-1), {...frames.at(-1),offset:1}]
        .sort((a,b) => a.offset-b.offset);
    };
    // the same look (only place / size / turn change): no old copy, or a translucent veil would darken twice
    if (sameLook(from, el)) { n.animate(travel([box(from, el), box(el, from)]), opt); lowest.set(from.id, n); continue; }
    // a translucent element cross-fades; an opaque one covers its fading old copy
    // Distinct words need separate reading time even when they share a morph key.
    const changeText=words(el) && words(from) &&
      (el.text!==from.text||JSON.stringify(el.runs)!==JSON.stringify(from.runs));
    const fadeIn = changeText || translucent(el) || translucent(from);
    const incoming = fadeIn ? [{ ...box(from, el), opacity: 0 }, { ...box(el, from), opacity: 1 }] : [box(from, el), box(el, from)];
    const outgoing = [{ ...box(from, el), opacity: 1 }, { ...box(el, from), opacity: 0 }];
    if (changeText) {
      incoming.splice(1, 0, { offset: 0.44, opacity: 0 });
      outgoing.splice(1, 0, { offset: 0.44, opacity: 0 });
    }
    if(builds.has(el.id))for(const frame of incoming)frame.opacity=0;
    n.animate(travel(incoming), {...opt,fill:'backwards'});
    // the old look (colour, text, picture) dissolves on the same path
    const ghost = renderElement(from, deck.theme, { assetUrl, background: before.background || deck.theme.colors.background });
    ghost.inert = true;
    Object.assign(ghost.style, box(from, el));
    n.before(ghost);
    lowest.set(from.id, ghost);
    ghost.animate(travel(outgoing), opt).finished.then(() => ghost.remove()).catch(() => {});
  }
  // Old elements without a partner fade out where they stood in the old stack (PowerPoint 平滑),
  // not above everything: an unkeyed full-page photo must not wash over the new slide's shapes.
  before.elements.forEach((from, i) => {
    if (lowest.has(from.id)) return;
    const ghost = renderElement(from, deck.theme, { assetUrl, background: before.background || deck.theme.colors.background });
    ghost.inert = true;
    const above = before.elements.slice(i + 1).map((e) => lowest.get(e.id)).find(Boolean);
    if (above) above.before(ghost); else newNode.appendChild(ghost);
    lowest.set(from.id, ghost);
    if(words(from)){
      ghost.animate([{opacity:1},{opacity:0,offset:.44},{opacity:0}],opt)
        .finished.then(()=>ghost.remove(),()=>ghost.remove());
    }else done(ghost);
  });
}
function prev() { if (idx > 0) enter(idx - 1, { previous: true }); }

async function startPresentation() {
  deck = { ...deck, slides: linkedMorphSlides(deck.slides) };
  fit();
  const scene=study==='t041' ? Number(q.get('scene')) : 0;
  if (!library) { enter(Number.isInteger(scene) && scene>0 ? scene : idx); return; }
  const { libraryPlayer } = await import('./library-player.js');
  const to = Math.min(span.to, deck.slides.length - 1);
  const render = ({ page, group, transition }, origin, inTransition) => {
    loopClock.clear();
    stage.style.overflow = '';
    const previous = origin ?? page - 1;
    const tr = !reduce && (transition || origin !== undefined) && deck.slides[page].transition;
    let oldNode;
    if (inTransition && tr && previous >= span.from) {
      idx = previous;
      step = groupsOf(deck.slides[idx]).length - 1;
      draw();
      oldNode = stage.firstElementChild;
    }
    idx = page;
    step = group;
    const returning = origin > page && isLinkedMorph(deck.slides[previous], deck.slides[page]);
    draw(group, tr ? tr.duration : 0, returning);
    if (tr && oldNode) playTransition(tr, deck.slides[previous], oldNode, stage.firstElementChild, returning);
    return oldNode;
  };
  window.libraryPlayer = libraryPlayer({ stage, slides:deck.slides, from:span.from, to, render,
    manual:q.get('manual') === '1', reduce });
  if (Number.isInteger(scene) && scene>0 && scene<window.libraryPlayer.pageStarts.length) {
    const player=window.libraryPlayer;
    player.sceneTime=player.pageStarts[scene]+(deck.slides[scene].transition?.duration||0);
    player.seek(player.sceneTime);
  }
}

addEventListener('keydown', (e) => {
  if(e.target.closest?.('[data-departure]')&&['Enter',' '].includes(e.key))return;
  if(e.key==='Escape' && !library && window.parent!==window){
    if(document.fullscreenElement)return;
    e.preventDefault();
    window.parent.postMessage('zuvo:exit-show',location.origin);
    return;
  }
  if(!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !e.target.closest?.('input,select,textarea,[contenteditable]')){
    const key=e.key.length===1?e.key.toUpperCase():e.key;
    const links=deck?.slides[idx]?.elements.filter(el=>el.link?.key) || [];
    const shortcut=links.find(el=>el.link.key===key);
    if(shortcut || links.length && ['ArrowLeft','ArrowRight','ArrowDown','ArrowUp',' ','Enter','PageDown','PageUp'].includes(key)){
      e.preventDefault();
      if(shortcut && !e.repeat){
        const node=stage.querySelector('.zp-stage:not([inert])');
        const el=node && animationNode(node,shortcut.id,{});
        if(el && !el.closest('[inert]') && !el.classList.contains('zm-wait'))el.click();
      }
      return;
    }
  }
  if (library) {
    if (['Escape', 'ArrowLeft', 'ArrowRight', ' ', 'f', 'F'].includes(e.key)) {
      window.parent.postMessage({ action:'library-key', key:e.key }, location.origin);
      e.preventDefault();
    }
    return;
  }
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { next(); e.preventDefault(); }
  if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { prev(); e.preventDefault(); }
  if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen?.().catch(() => {});
  if (e.key === 'Escape' && window.chrome?.webview && !document.fullscreenElement) {
    window.chrome.webview.postMessage('close-presentation'); return;
  }
  if (e.key === 'Escape' && project) location.href = `/?project=${encodeURIComponent(project)}`;
});
// 动作 → 超链接到幻灯片: a linked element jumps (with the target's transition); anything else advances
document.head.insertAdjacentHTML('beforeend', '<style>[data-link]{cursor:pointer} [data-shortcut]{transition:filter .16s ease} [data-shortcut]:hover {filter:brightness(1.3) drop-shadow(0 0 10px #fac96866)} [data-shortcut]:active{filter:brightness(1.6)}</style>');
stage.addEventListener('click', (e) => {
  if (e.target.tagName==='VIDEO' && deck.slides[idx]?.elements.find(el=>el.id===e.target.parentElement.dataset.id)?.clickToggle) {
    e.target.paused ? e.target.play().catch(()=>{}) : e.target.pause(); return;
  }
  const n = e.target.closest?.('[data-link]');
  const to = n ? deck.slides.findIndex((s) => s.id === n.dataset.link) : -1;
  const button=n?.querySelector('[data-departure]');
  if(button && to>=0 && to!==idx){
    const here=idx;
    flyDeparture(button,()=>{if(here===idx)library?window.libraryPlayer?.jump(to):enter(to,{play:true})});
    return;
  }
  if (library) {
    if (to >= 0) window.libraryPlayer?.jump(to);
    else if (!stage.querySelector('[data-link]')) window.libraryPlayer?.advance();
    return;
  }
  if (to >= 0 && to !== idx) enter(to, { play: true }); else if ((!n || n.dataset.linkOn === 'hover') && (deck.slides[idx].transition?.advanceClick !== false || step < groupsOf(deck.slides[idx]).length - 1)) next();
});
// 鼠标悬停 (动作设置 → 鼠标悬停): pointing at the element is enough
stage.addEventListener('pointerover', (e) => {
  const n = e.target.closest?.('[data-link-on="hover"]');
  if (!n || n.contains(e.relatedTarget)) return;
  const to = deck.slides.findIndex((s) => s.id === n.dataset.link);
  if (library) { window.libraryPlayer?.jump(to); return; }
  if (to >= 0 && to !== idx) enter(to, { play: true });
});

async function load() {
  if (offline) {
    deck = JSON.parse(offline.textContent);
    offline.remove();
    return startPresentation();
  }
  if (template || study) {
    const mode = q.get('mode') === 'scene' ? 'scene' : 'replay';
    const res = await fetch(template ? templateRoot + '/preview?mode=' + mode : '/api/showcase/' + study + '.json', { headers: { 'x-zppt-token': TOKEN } });
    if (!res.ok) { stage.textContent = '未能载入示例'; return; }
    deck = await res.json();
    await startPresentation();
    return;
  }
  const res = await fetch(`/api/projects/${encodeURIComponent(project)}`, { headers: { 'x-zppt-token': TOKEN } });
  const snap = await res.json();
  deck = snap.deck; seq = snap.seq;
  await startPresentation();
  if (preview) return; // a preview tile plays a snapshot; many tiles must not each hold a live stream
  // Live: edits made in the Studio or by the agent show up while presenting (no replay).
  const es = new EventSource(`/api/projects/${encodeURIComponent(project)}/events?since=${seq}&token=${encodeURIComponent(TOKEN)}`);
  es.addEventListener('change', async (m) => {
    const e = JSON.parse(m.data);
    if (!['add_slide', 'delete_slide', 'move_slide', 'set_slide', 'add_element', 'update_element', 'delete_element', 'set_deck'].includes(e.op)) return;
    const r = await fetch(`/api/projects/${encodeURIComponent(project)}`, { headers: { 'x-zppt-token': TOKEN } });
    const updated = (await r.json()).deck;
    deck = { ...updated, slides: linkedMorphSlides(updated.slides) };
    idx = Math.min(idx, deck.slides.length - 1);
    draw();
  });
}
load();
