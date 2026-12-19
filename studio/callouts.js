import { S,$,$$,esc,toast,openSheet,curSlide,view,assetUrl,labelOf,uid,clamp } from './core.js';
import {renderSlide,renderElement} from './render.js';
import {leaderParts,separateParts} from './leader-lines.js';
import {select} from './actions.js';

export function openCallouts(){
  const page=curSlide(),project=S.projectId;
  if(!page)return;
  const original=structuredClone(page), theme=view().theme;
  const pictures=original.elements.filter(e=>e.type==='image'&&!e.locked);
  const selected=new Set(pictures.filter(e=>S.selection.includes(e.id)).map(e=>e.id));
  const annotations=[];
  let active=-1,drag,observer,split=0,axis='vertical',guide=true;
  const {host,close}=openSheet(`<section class="callout-tool">
    <header><div><span class="eyebrow">Zuvo Studio</span><h2>图片标注与爆炸图</h2></div>
      <button class="btn" data-close>取消</button></header>
    <div class="callout-main"><div class="co-left">
      <div class="co-viewport"><div class="co-canvas"></div></div>
      <p>从部件拖向留白处画直线。拖动端点微调，点击标注切换编辑。</p>
    </div><aside>
      <div class="co-row"><strong>引线标注</strong><button class="link" id="coNew">＋ 新增</button></div>
      <div id="coList"></div>
      <fieldset id="coFields" disabled>
        <label>名称<input id="coTitle" maxlength="72" placeholder="输入部件名称"></label>
        <label>介绍<textarea rows="3" maxlength="220" id="coDesc" placeholder="简要说明功能或关系，可留空"></textarea></label>
        <div class="co-row"><label>引线颜色<input id="coColor" type="color" value="#355a75"></label>
          <label>标题字号<input id="coSize" type="number" min="14" max="44" value="23"></label></div>
        <div class="co-row"><label><input id="coNumber" type="checkbox" checked> 编号</label>
          <label><input id="coLight" type="checkbox"> 浅色字</label><button class="link" id="coDelete">删除</button></div>
      </fieldset>
      <details class="co-split" ${selected.size>=2?'open':''}><summary>分离部件图 · ${pictures.length} 张可用</summary>
        <p>勾选至少两张独立部件图，拉开间距。单张成品爆炸图可直接在画面上标注。</p>
        <div class="co-images">${pictures.map((e,i)=>`<label><input type="checkbox" value="${esc(e.id)}" ${selected.has(e.id)?'checked':''}>${i+1} · ${esc(e.name||labelOf(e))}</label>`).join('')}</div>
        <select id="coAxis" aria-label="分离方向"><option value="vertical">上下分离</option><option value="diagonal">斜向分离</option><option value="horizontal">左右分离</option></select>
        <label>间距<input id="coGap" type="range" value="0" min="0" max="540" step="4"></label>
        <label><input id="coGuide" type="checkbox" checked> 显示虚线对位</label>
      </details>
      <p id="coHint" role="status"></p><button class="btn primary" id="coCommit" disabled>应用到本页</button>
    </aside></div></section>`,{onClose:()=>observer?.disconnect()});
  const box=$('.co-viewport',host), canvas=$('.co-canvas',host), aside=$('aside',host);
  const fields=$('#coFields',host), title=$('#coTitle',host), desc=$('#coDesc',host);
  const layer=renderSlide(original,theme,{assetUrl});
  for(const video of layer.querySelectorAll('video')){video.muted=true;video.autoplay=false;video.pause();}
  canvas.append(layer);
  const overlay=document.createElement('div');
  overlay.className='co-overlay';canvas.append(overlay);
  const pictureNodes=new Map([...layer.querySelectorAll('[data-id]')].map(n=>[n.dataset.id,n]));
  function fit(){
    const k=Math.min((box.clientWidth-24)/1280,(box.clientHeight-24)/720);
    canvas.style.transform=`translate(-50%,-50%) scale(${k})`;
    canvas.style.setProperty('--handle',Math.max(13,15/k)+'px');
  }
  observer=new ResizeObserver(fit);observer.observe(box);
  const exploded=()=>separateParts(pictures.filter(e=>selected.has(e.id)),split,axis);
  function paint(){
    const {moves,guides}=exploded();
    for(const pic of pictures) {
      const node=pictureNodes.get(pic.id), p=moves.find(e=>e.id===pic.id)||pic;
      if(node){node.style.left=p.x+'px';node.style.top=p.y+'px';}
    }
    layer.querySelectorAll('.co-guide').forEach(n=>n.remove());
    if(guide)for(const line of guides){
      const n=renderElement({...line,id:uid('guide')},theme,{assetUrl});
      n.classList.add('co-guide');
      const first=pictureNodes.get(pictures.find(e=>selected.has(e.id))?.id);
      if(first)first.before(n);else layer.prepend(n);
    }
    overlay.replaceChildren();
    let overflow=false;
    annotations.forEach((a,i)=>{
      const parts=leaderParts({...a,title:a.title||'部件名称'},i);
      for(const part of parts){
        const el=renderElement({...part,id:uid('mark')},theme,{assetUrl});
        el.dataset.callout=i;el.dataset.end=part.role==='callout_pin'?'a':'b';
        if(part.type==='line')el.style.pointerEvents='none';
        if(part.y+part.h>720)overflow=true;
        overlay.appendChild(el);
      }
      if(i===active)for(const end of ['a','b']){
        const handle=document.createElement('i');handle.className='co-handle';
        handle.dataset.callout=i;handle.dataset.end=end;
        handle.style.left=a[end+'x']+'px';handle.style.top=a[end+'y']+'px';overlay.appendChild(handle);
      }
    });
    $('#coHint',host).textContent=overflow?'说明超出页面，请缩短或调整位置。':
      annotations.some(a=>!a.title.trim())?'请为每条引线填写名称。':annotations.length?'标记、引线、文字将分别保持可编辑。':'先在图上点选需要说明的部件。';
    $('#coCommit',host).disabled=overflow||annotations.some(a=>!a.title.trim())||!(moves.length||annotations.length);
  }
  function sync(){
    const a=annotations[active];fields.disabled=!a;
    title.value=a?.title||'';desc.value=a?.description||'';
    if(a){
      $('#coSize',host).value=a.size;$('#coColor',host).value='#'+a.color;
      $('#coNumber',host).checked=a.numbered;$('#coLight',host).checked=a.light;
    }
    const list=$('#coList',host);
    list.innerHTML=annotations.map((m,i)=>`<button data-mark="${i}" aria-pressed="${i===active}">${String(i+1).padStart(2,'0')}</button>`).join('');
    $$('[data-mark]',host).forEach(b=>b.onclick=()=>{active=Number(b.dataset.mark);sync();});
    paint();
  }
  function point(e){
    const rect=canvas.getBoundingClientRect();
    return [clamp(Math.round((e.clientX-rect.left)*1280/rect.width),16,1264),
      clamp(Math.round((e.clientY-rect.top)*720/rect.height),16,704)];
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();
    const [x,y]=point(e), hit=e.target.closest('[data-callout]');
    if(hit)active=Number(hit.dataset.callout);
    else{
      if(annotations.length>=30){toast('本次最多添加 30 条标注。');return;}
      annotations.push({ax:x,ay:y,bx:x<640?260:1010,by:clamp(y-56,28,680),title:'',description:'',
        numbered:$('#coNumber',host).checked,light:$('#coLight',host).checked,color:$('#coColor',host).value.slice(1),size:Number($('#coSize',host).value)||23});
      active=annotations.length-1;
    }
    const end=hit?.dataset.end||'b',a=annotations[active];
    drag={end,x,y,ox:hit?a[end+'x']:x,oy:hit?a[end+'y']:y,isNew:!hit};
    canvas.setPointerCapture(e.pointerId);sync();
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    const [x,y]=point(e),a=annotations[active];
    if(Math.hypot(x-drag.x,y-drag.y)<3)return;
    const end=drag.end;
    a[end+'x']=clamp(drag.ox+x-drag.x,16,1264);a[end+'y']=clamp(drag.oy+y-drag.y,16,704);paint();
  };
  canvas.onpointerup=()=>{if(drag?.isNew)title.focus();drag=null;};
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;};
  fields.oninput=()=>{
    const a=annotations[active];if(!a)return;
    Object.assign(a,{title:title.value,description:desc.value,color:$('#coColor',host).value.slice(1),size:Number($('#coSize',host).value),light:$('#coLight',host).checked,numbered:$('#coNumber',host).checked});
    paint();
  };
  $('#coNew',host).onclick=()=>{active=-1;sync();};
  $('#coDelete',host).onclick=()=>{annotations.splice(active,1);active=annotations.length-1;sync();};
  aside.querySelector('.co-split').oninput=()=>{
    selected.clear();$$('.co-images input:checked',host).forEach(c=>selected.add(c.value));
    axis=$('#coAxis',host).value;split=Number($('#coGap',host).value);guide=$('#coGuide',host).checked;paint();
  };
  $('#coCommit',host).onclick=()=>{
    if(S.projectId!==project || JSON.stringify(curSlide())!==JSON.stringify(original)){
      toast('本页已变化，请重新打开图片标注。',{kind:'err'});return;
    }
    const {moves,guides}=exploded();
    const ops=moves.map(e=>({op:'update_element',element_id:e.id,props:{x:e.x,y:e.y}}));
    const add=(part,index)=>({op:'add_element',slide_id:page.id,element:{...part,id:uid('co')},...(index===undefined?{}:{index})});
    if(guide && moves.length) {
      const first=original.elements.findIndex(e=>selected.has(e.id));
      for(const line of guides)ops.push(add(line,first));
    }
    const labels=annotations.flatMap((mark,i)=>leaderParts(mark,i).map(part=>add(part)));
    ops.push(...labels);
    if(ops.length>500){toast('请分批调整部件。');return;}
    S.store.commit(ops,'图片标注与部件分离');close();select(labels.map(o=>o.element.id));
  };
  sync();fit();
}
