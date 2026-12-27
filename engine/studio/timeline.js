import { $, S, esc, view, curSlide, slideIndex, labelOf, assetUrl, invalidate } from './core.js';
import { animationNode, motionClass, schedule, applyAnimation, finalStyle, motionsOf, MAX_DELAY } from './motion.js';
import { newCache, reconcile } from './reconcile.js';
import { select } from './actions.js';
import { focusMotion } from './inspector.js';
import { transitionName } from './office-transitions.js';
import { openOfficeLibrary } from './office-library.js';
import { officeByKey } from './office-presets.js';
import { I } from './icons.js';

const labels = {
  fade:'淡入', rise:'浮入', drift:'滑入', 'drift-out':'滑出', settle:'落定', zoom:'放大', scale:'缩放',
  spin:'旋转', blink:'闪烁', 'fade-out':'淡出', 'split-out':'劈裂', move:'运动路径',
};
const kinds = {mediacall:'媒体',entr:'进入', exit:'退出', emph:'强调', path:'路径'};
const describe = effect => officeByKey.get(effect)?.name || labels[effect] || (effect.startsWith('fly')?'飞入':'擦除') +
  ' · ' + ({right:'向右',left:'向左',up:'向上',down:'向下'}[effect.split('-')[1]] || '');
const time = ms => (ms / 1000).toFixed(3).replace(/0+$/,'').replace(/\.$/,'') + ' s';

export function setupTimeline({setTab}) {
  const pane = $('#timelinePane'), toggle = $('#timelineToggle');
  const preview = document.createElement('div');
  preview.className = 'zp-stage scrub-stage';
  let signature = '', timer = 0, groupIndex = 0, lastPage = '', animations = [];
  function stop() {
    cancelAnimationFrame(timer); timer=0; animations=[];
    preview.remove(); preview.replaceChildren();
    const play=$('#timelinePlay');
    if(play){play.setAttribute('aria-pressed','false');play.textContent='预览';}
    $('#scaler').classList.remove('scrubbing-motion');
    const slider = $('#timelineSeek');
    if (slider) { slider.value = 0; $('#timelineClock').textContent = time(0); }
  }
  function build(slide, groups) {
    preview.replaceChildren(); $('#scaler').appendChild(preview);
    $('#scaler').classList.add('scrubbing-motion');
    reconcile(preview,slide,view().theme,newCache(),{assetUrl});
    const current = new Map();
    groups.forEach((g,gi)=>{
      for(const it of g.items) for(const id of it.members || [it.id]){
        const el = animationNode(preview,id,it);
        if (!el) continue;
        if (gi > groupIndex) { if (motionClass(it.effect)==='entr') el.classList.add('zm-wait'); }
        else if (gi < groupIndex) { if (!g.clickTarget || g.clickTarget===groups[groupIndex]?.clickTarget) finalStyle(el,it); }
        else { if (!current.has(el)) current.set(el,[]); current.get(el).push(it); }
      }
    });
    for(const [el,items] of current) { el.classList.add('zm-run');applyAnimation(el,items); }
    animations = preview.getAnimations({subtree:true});
    for(const a of animations) a.pause();
  }
  function render() {
    const slide = curSlide();
    $('#timelineDock').hidden = !slide;
    const open = pane.classList.contains('on') && !$('#panel').classList.contains('collapsed');
    toggle.setAttribute('aria-expanded', String(open));
    if (!slide) { stop(); signature=''; pane.innerHTML='<p class="tl-empty">添加页面后可以编辑动画。</p>';return; }
    const count = slide.elements.reduce((n,e)=>n + (Array.isArray(e.motion)?e.motion.length:e.motion?1:0),0);
    toggle.innerHTML = `<svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 5h6m-2 5h10M3 15h10M14 3v14"/></svg><span>动画</span><b>${count}</b>`;
    if (!open) {signature=''; if(preview.isConnected)stop(); return;}
    const key = JSON.stringify([S.projectId,slide.id,slideIndex(),slide.rev,slide.elements.map(e=>[e.id,e.rev,e.motion]),groupIndex]);
    if (signature===key)return;
    stop(); signature=key;
    if (lastPage!==slide.id) groupIndex=0;
    lastPage=slide.id;
    const groups = schedule(slide);
    if (!groups[groupIndex]) groupIndex=0;
    let click=0;
    pane.innerHTML = `<header class="tl-head"><div><span class="eyebrow">第 ${slideIndex()+1} 页</span><h2>动画时间线</h2></div><button id="timelineShow" class="btn sm">${I.play}放映</button></header>
      <button class="tl-native" id="timelineNative">${I.plus}<span>PowerPoint 原生动画库</span> <b>${officeByKey.size}</b></button>
      <div class="tl-transition"><span>切换</span><b>${transitionName(slide.transition)}</b><button class="link" id="editTransition">设置</button></div>
      ${(groups.some(g=>g.items.some(it=>officeByKey.has(it.effect)))||slide.transition?.kind?.startsWith('office-'))?'<p class="native-note">网页为示意预览。原生效果请导出 PowerPoint 放映文件。</p>':''}
      ${count ? `<div class="tl-controls"><select aria-label="选择动画组" id="timelineGroup">${groups.map((g,i)=>`<option value="${i}">${g.clickTarget?'点击 '+esc(slide.elements.find(e=>e.id===g.clickTarget)?.name || g.clickTarget):g.click?'单击 '+(++click):'自动播放'} · ${g.items.length} 项</option>`).join('')}</select>
      <button class="btn sm" id="timelinePlay" aria-pressed="false">预览</button><button class="btn sm" id="timelineStop">复位</button></div>
      <div class="tl-seek"><input id="timelineSeek" aria-label="预览时间" type="range" min="0" value="0" step="1"><output id="timelineClock">0 s</output></div><p class="tl-help">拖动色条调整延迟，点击名称编辑参数</p><div class="tl-list"></div>` :
      '<div class="tl-empty">本页还没有动画。选中对象后，可在设计面板添加进入、强调、路径或退出效果。</div>'}`;
    $('#timelineNative').onclick=()=>openOfficeLibrary();
    $('#timelineShow').onclick=()=>$('#presentBtn').click();
    $('#editTransition').onclick=()=>{ select([]); setTab('design'); $('#inspector').scrollTop=0; };
    if(!count)return;
    const group = groups[groupIndex], end = Math.max(...group.items.map(it=>it.start+(it.span||it.duration)));
    const picker = $('#timelineGroup'), slider = $('#timelineSeek'), play = $('#timelinePlay');
    picker.value=String(groupIndex);
    picker.onchange=()=>{groupIndex=Number(picker.value); render();};
    slider.max=String(end);
    const seek = t => {
      if(!preview.isConnected) build(slide,groups);
      for (const a of animations) a.currentTime=t;
      slider.value=t;
      $('#timelineClock').textContent = time(t);
    };
    const pause = () => { cancelAnimationFrame(timer); timer=0;play.setAttribute('aria-pressed','false');play.textContent='预览'; };
    slider.oninput=()=>{pause();seek(Number(slider.value));};
    $('#timelineStop').onclick=()=>{pause();stop();};
    play.onclick=()=>{
      if(timer) return pause();
      play.setAttribute('aria-pressed','true');play.textContent='暂停';
      const start = performance.now() - (Number(slider.value)===end?0:Number(slider.value));
      const tick = now => {
        const elapsed = Math.max(0,Math.min(end,now-start));
        seek(elapsed);
        if (elapsed<end) timer=requestAnimationFrame(tick); else pause();
      };
      timer=requestAnimationFrame(tick);
    };
    const source = new Map(slide.elements.map(e=>[e.id,motionsOf(e).map((m,i)=>[m,i])
      .sort(([a],[b])=>(a.order??Infinity)-(b.order??Infinity))]));
    const take = (it,g)=>{
      const entries=source.get(it.id);
      const match=entries.findIndex(([motion])=>motion.clickTarget===g.clickTarget);
      return entries.splice(match,1)[0];
    };
    for (const g of groups.slice(0,groupIndex)) for(const it of g.items) take(it,g);
    group.items.forEach((it,i)=>{
      const [motion,index]=take(it,group);
      const el = slide.elements.find(e=>e.id===it.id);
      const button=document.createElement('button');
      const kind=motionClass(it.effect);
      button.className='tl-row '+kind;
      const name = it.paragraph!==undefined ? `第 ${it.paragraph+1} 段 · ${el.text?.split('\n')[it.paragraph]||''}` : it.members ? `组合 · ${it.members.length} 个对象` : el.name || labelOf(el);
      button.innerHTML=`<span class="tl-number">${String(i+1).padStart(2,'0')}</span><strong data-user>${esc(name)}</strong><time>${time(it.duration)}</time>
        <span class="tl-kind">${kinds[kind]} · ${describe(it.effect)}${it.repeat?' × '+(it.repeat==='loop'?'∞':it.repeat):''}</span><small>${time(it.start)} 起</small>
        <span class="tl-line"><i style="left:${it.start/end*100}%;width:${(it.span||it.duration)/end*100}%"></i></span>`;
      button.title='定位并编辑动画';
      const line=$('.tl-line',button);
      const bar=$('i',line);
      let moved=false;
      if (!el.locked) {
        line.title='拖动调整延迟 · Shift 微调 · Esc 取消';
        line.onpointerdown=down=>{
          if(down.button!==0)return;
          moved=false;
          const w=line.getBoundingClientRect().width;
          const initial=motion.delay||0, revision=el.rev;
          const original=bar.style.left;
          const startText=$('small',button);
          let delay=initial;
          line.setPointerCapture(down.pointerId);
          const finish=commit=>{
            line.onpointermove=line.onpointercancel=line.onpointerup=line.onlostpointercapture=null;
            window.removeEventListener('keydown',escape,true);
            if(line.hasPointerCapture(down.pointerId))line.releasePointerCapture(down.pointerId);
            if (!moved)return;
            bar.style.left=original;startText.textContent=time(it.start)+' 起';
            const now=curSlide()?.elements.find(e=>e.id===it.id);
            if(commit && delay!==initial && button.isConnected && curSlide()?.id===slide.id &&
                now?.rev===revision && !now.locked && JSON.stringify(motionsOf(now)[index])===JSON.stringify(motion)) {
              const list=motionsOf(now).slice();
              list[index]={...list[index],delay};
              S.store.commit([{op:'update_element',element_id:it.id,props:{motion:list.length===1?list[0]:list}}],'调整动画延迟');
            }
          };
          const escape=e=>{ if(e.key==='Escape'){e.stopPropagation();finish(false);} };
          window.addEventListener('keydown',escape,true);
          line.onpointermove=ev=>{
            const delta=ev.clientX-down.clientX;
            if(!moved && Math.abs(delta)<3)return;
            moved=true;pause();stop();
            const unit=ev.shiftKey?10:50;
            delay=Math.max(0,Math.min(MAX_DELAY,initial+Math.round(delta*end/w/unit)*unit));
            bar.style.left=Math.min(98,(it.start+delay-initial)/end*100)+'%';
            startText.textContent=time(it.start+delay-initial)+' 起';
          };
          line.onpointerup=()=>finish(true);
          line.onlostpointercapture=line.onpointercancel=()=>finish(false);
        };
      }
      button.onclick=ev=>{
        if (ev.target.closest('.tl-line') && moved) {moved=false;return;}
        stop();select([it.id]);focusMotion(it.id,index);setTab('design');
      };
      $('.tl-list').appendChild(button);
    });
  }
  toggle.onclick=()=>setTab(pane.classList.contains('on') && !$('#panel').classList.contains('collapsed')?'design':'motion',{open:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && preview.isConnected)stop();});
  window.addEventListener('zuvo:timeline',render);
  invalidate('composer');
}
