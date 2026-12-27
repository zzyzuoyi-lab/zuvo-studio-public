import { $, $$, S, esc, labelOf, curSlide, openSheet, toast } from './core.js';
import { officePresets } from './office-presets.js';
import { MAX_MOTIONS, motionsOf, applyAnimation } from './motion.js';
import { officePath } from './office-preview.js';
import { parsePath } from './path.js';

export const officeCategories = {entr:'进入',emph:'强调',exit:'退出',path:'路径',mediacall:'媒体'};
export function openOfficeLibrary(preferred) {
  const slide = curSlide(), project = S.projectId;
  if (!slide?.elements.length) return toast('先插入或选中一个对象。');
  const targets = slide.elements.filter(e=>!e.locked);
  if (!targets.length) return toast('本页对象均已锁定。');
  const first = targets.find(e=>e.id===(preferred || S.selection[0])) || targets[0];
  let kind = first.type==='video'?'mediacall':'entr', chosen;
  const {host,close} = openSheet(`<div class="office-picker">
    <span class="eyebrow">PowerPoint · ${officePresets.length} 项</span>
    <h2>原生动画库</h2>
    <div class="office-params"><label>应用到<select id="officeTarget">${[...new Set(targets.map(e=>e.group).filter(Boolean))].map(g=>`<option value="@${esc(g)}">整组 · ${esc(g)} · ${targets.filter(e=>e.group===g).length} 个对象</option>`).join('')}${targets.map((e,i)=>`<option value="${esc(e.id)}">${i+1} · ${esc(e.name || labelOf(e))}</option>`).join('')}</select></label>
    <label>开始<select id="officeTrigger"><option value="click">单击时</option><option value="with">与上一项同时</option><option value="after">上一项后</option></select></label>
    <label>时长 (ms)<input type="number" min="100" max="60000" step="50" value="1000" id="officeDuration"></label></div>
    <div class="office-binding"><label>单击触发器<select id="officeClick"><option value="">按页面顺序</option>
      ${slide.elements.map((e,i)=>`<option value="${esc(e.id)}">${i+1} · ${esc(e.name||labelOf(e))}</option>`).join('')}</select></label>
      <label id="officeParagraphLine">文字动画<select id="officeParagraph"></select></label></div>
    <div class="office-cats">${Object.entries(officeCategories).map(([k,v])=>`<button data-kind="${k}">${v} <small>${officePresets.filter(p=>p.kind===k).length}</small></button>`).join('')}</div>
    <input type="search" id="officeSearch" placeholder="按中文或英文名称搜索全部效果" autocomplete="off" autofocus>
    <div class="office-body"><div class="office-grid"></div><div class="office-sample">
      <div class="office-demo"></div><h3></h3><small></small><button id="officeReplay" class="link">重播示意</button>
      <p class="dim">浏览器提供近似预览。导出 PowerPoint 放映文件可查看原生效果。</p></div></div>
    <div class="office-custom" hidden><label>路径坐标（舞台像素）<input id="officePath" value="M 0 0 C 70 -120 230 120 320 0"></label></div>
    <div class="sheet-acts"><span role="status" class="dim" id="officeNote"></span><button data-close class="btn">取消</button>
    <button class="btn primary" id="officeApply">添加动画</button></div></div>`);
  const target=$('#officeTarget',host), search=$('#officeSearch',host), grid=$('.office-grid',host);
  const preview=$('.office-demo',host), duration=$('#officeDuration',host), note=$('#officeNote',host);
  const resolveTarget = () => target.value.startsWith('@') ? targets.find(e=>e.group===target.value.slice(1)) : targets.find(e=>e.id===target.value);
  target.value=first.group && S.selection.length>1 && !preferred ? '@'+first.group : first.id;
  const click=$('#officeClick',host), paragraph=$('#officeParagraph',host);
  function bindTarget() {
    const el=resolveTarget();
    const text=el.text?.split('\n') || [];
    paragraph.replaceChildren(new Option('整个对象',''));
    if(text.length>1)paragraph.add(new Option('逐段播放','all'));
    text.forEach((t,i)=>paragraph.add(new Option(`第 ${i+1} 段 · ${t.slice(0,24)}`,String(i))));
    $('#officeParagraphLine',host).hidden=target.value.startsWith('@') || !text.length;
  }
  bindTarget();
  click.onchange=()=>{
    if(click.value)$('#officeTrigger',host).value='click';
    $('#officeTrigger',host).disabled=!!click.value;
  };
  const custom = {kind:'path',effect:'move',name:'自定义路径',english:'Custom path'};
  const options = [custom,...officePresets];
  const select = p=>{
    chosen=p;
    $$('.office-grid button',host).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.effect===p?.effect)));
    $('.office-custom',host).hidden=p!==custom;
    $('#officeApply',host).disabled=!p;
    preview.replaceChildren();
    $('.office-sample h3',host).textContent=p?.name||'';
    $('.office-sample small',host).textContent=p ? officeCategories[p.kind]+' · '+p.english : '';
    note.textContent='';
    if(!p)return;
    const isMedia=p.kind==='mediacall';
    const el=resolveTarget();
    if(target.value.startsWith('@') && (p.model || isMedia || slide.elements.some(e=>e.group===el.group && e.locked))) {
      note.textContent='不能对锁定的组合或特殊媒体应用此效果。';$('#officeApply',host).disabled=true;
    }
    else if(p.model && !el.model3d) { note.textContent='请先导入含 3D 模型的 PPTX 并选中模型。';$('#officeApply',host).disabled=true; }
    else if(isMedia && el.type!=='video'){ note.textContent='媒体控制需选择视频对象。';$('#officeApply',host).disabled=true; }
    else if(p.effect==='ppt-150')note.textContent='从视频书签 A 开始播放，默认位于 1 秒处。';
    else if(target.value.startsWith('@'))note.textContent='组内对象会一起播放。';
    else if(el.group) note.textContent='将作用在所选组合成员上。';
    else if(p.kind==='emph')note.textContent='字体相关效果需要对象包含文字。';
    if (p.model) {
      preview.textContent='3D · PowerPoint';
    }else if (p.kind==='path'){
      try {
        const d=p===custom?$('#officePath',host).value:officePath(p.path);
        const nums=parsePath(d).flatMap(t=>t.args);
        const x=nums.filter((v,i)=>i%2===0), y=nums.filter((v,i)=>i%2);
        const box=[Math.min(...x)-25,Math.min(...y)-25,Math.max(...x)-Math.min(...x)+50,Math.max(...y)-Math.min(...y)+50];
        preview.innerHTML=`<svg width="88%" height="85%" viewBox="${box.join(' ')}"><path d="${esc(d)}" fill="none" vector-effect="non-scaling-stroke" stroke="#9383f9" stroke-dasharray="4 2" stroke-width="1.6"/><circle r="12" fill="#d5cfff"><animateMotion dur="${Math.max(100,Number(duration.value))}ms" path="${esc(d)}" fill="freeze"/></circle></svg>`;
      }catch{note.textContent='请检查路径坐标。';$('#officeApply',host).disabled=true;}
    }else {
      const block=document.createElement('div');
      block.className='office-block zm-run';block.textContent=isMedia?'▶':'Zuvo';
      preview.appendChild(block);
      if(!isMedia)applyAnimation(block,{effect:p.effect,start:0,duration:Number(duration.value)||1000});
    }
  };
  function draw(){
    const term=search.value.trim().toLowerCase();
    const matches=options.filter(p=>term?(p.name+' '+p.english+' '+officeCategories[p.kind]).toLowerCase().includes(term):p.kind===kind);
    $$('.office-cats button',host).forEach(b=>b.setAttribute('aria-pressed',String(!term&&b.dataset.kind===kind)));
    grid.innerHTML='';
    for(const p of matches){
      const b=document.createElement('button'); b.dataset.effect=p.effect;
      b.innerHTML=`<span>${p.name}</span><small>${term?officeCategories[p.kind]+' · ':''}${p.english}</small>`;
      b.onclick=()=>select(p); grid.appendChild(b);
    }
    if(!matches.length)grid.textContent='没有匹配的动画。';
    grid.scrollTop=0;select(matches[0]);
  }
  $$('.office-cats button',host).forEach(b=>b.onclick=()=>{search.value='';kind=b.dataset.kind;draw();});
  search.oninput=draw;
  target.onchange=()=>{bindTarget();select(chosen);};
  duration.onchange=$('#officeReplay',host).onclick=$('#officePath',host).onchange=()=>select(chosen);
  $('#officeApply',host).onclick=()=>{
    const el=curSlide()?.elements.find(e=>e.id===resolveTarget()?.id);
    if(!chosen || !el || el.locked || curSlide().id!==slide.id || project!==S.projectId || el.rev!==targets.find(e=>e.id===el.id).rev){
      note.textContent='对象已变化，请重新选择。';return;
    }
    if (click.value && target.value.startsWith('@') && chosen.kind==='entr' && targets.some(e=>e.id===click.value && e.group===el.group)) {
      note.textContent='请选择组合外的触发对象。';return;
    }
    if(!duration.checkValidity() || !duration.value){note.textContent='时长需要在 100–60000 ms 之间。';return;}
    const motion={effect:chosen.effect,duration:Number(duration.value),trigger:$('#officeTrigger',host).value,delay:0};
    if(target.value.startsWith('@')) {
      if(JSON.stringify(curSlide().elements.filter(e=>e.group===el.group))!==JSON.stringify(targets.filter(e=>e.group===el.group))) {
        note.textContent='组合或锁定状态有变化，请重新选择。';return;
      }
      motion.wholeGroup=true;
    }
    if(chosen===custom) {
      motion.path=$('#officePath',host).value.trim();
      try{if(parsePath(motion.path).length<2 || motion.path.length>20000)throw Error();}
      catch{note.textContent='请至少绘制一段直线或曲线。';return;}
    }
    if (click.value) {
      if (click.value===el.id && chosen.kind==='entr') {note.textContent='隐藏的对象无法触发自身的进入动画，请选择其他对象。';return;}
      if (!curSlide().elements.some(e=>e.id===click.value)) {note.textContent='触发对象已经移除。';return;}
      motion.clickTarget=click.value;
    }
    const list=motionsOf(el);
    if (paragraph.value && paragraph.value!=='all') motion.paragraph=Number(paragraph.value);
    const additions=paragraph.value==='all'?el.text.split('\n').map((t,i)=>({...motion,paragraph:i,trigger:i&&motion.trigger==='with'?'after':motion.trigger})):[motion];
    if(list.length+additions.length>MAX_MOTIONS){note.textContent=`每个对象最多 ${MAX_MOTIONS} 个动画，请减少段落或动画。`;return;}
    const order = slide.elements.reduce((n,e)=>motionsOf(e).reduce((v,m)=>Math.max(v,m.order??-1),n),-1);
    if(order>=0) additions.forEach((m,i)=>m.order=order+1+i);
    S.store.commit([{op:'update_element',element_id:el.id,props:{motion:[...list,...additions]}}],'添加 PowerPoint 动画 · '+chosen.name);
    close(); toast('已添加动画 · '+chosen.name,{kind:'ok'});
  };
  draw();
}
