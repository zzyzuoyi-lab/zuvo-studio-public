import { $, S, esc, uid, curSlide, view, openSheet, toast, invalidate } from './core.js';
import {defaults,renderScenario,scenarioConfig} from './scenario.js';

const fields = [
  ['price','单价（元）'], ['cost','单位成本（元）'], ['units','销量（件）'],['fixed','固定成本（元）'],
  ['baseline','基期利润（元）'], ['ceiling','价格滑块最大值'], ['capacity','销量滑块最大值']
];

function ready(id,session,slide,original) {
  const here=curSlide(), now=here?.elements.find(e=>e.id===id);
  if (S.store!==session || here?.id!==slide || (original && (!now||now.rev!==original.rev||now.locked))) {
    toast('页面或对象有变化，请重新选择。',{kind:'err'});return false;
  }
  return true;
}

export function scenarioEditor(original=null) {
  const session=S.store, slide=curSlide()?.id;
  if(!slide)return toast('请先新建一页。');
  if(original?.locked)return toast('请先解锁组件。');
  const id=original?.id||uid('sim'),initial=original?.scenario||defaults;
  const {host,close}=openSheet(`<form class="sc-config">
    <span class="eyebrow">交互演示</span><h2>利润试算</h2>
    <div class="sc-pair"><div class="sc-fields">${fields.map(([k,label])=>`<label>${label}
      <input required type="number" name="${k}" value="${initial[k]}" step="${['capacity','units'].includes(k)?1:.01}" ${k==='baseline'?'':'min="0"'}></label>`).join('')}</div>
      <div><div class="sc-preview"></div>
      <p>试拖滑块查看结果。保存时使用左边的初始值。</p></div>
    </div>
    <p>利润按单价与单位成本之差乘销量，再减固定成本。变化率以基期利润的绝对值为分母，基期为零时显示「—」。</p>
    <p>普通 PPTX 显示初始结果。请导出交互包，在网页或随包的 PowerPoint 放映器中拖动。</p>
    <p class="sc-error" role="status"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>取消</button>
    <button class="btn primary" id="saveScenario">${original?'保存参数':'插入试算'}</button></div></form>`);
  const form=$('.sc-config',host),status=$('.sc-error',form), button=$('#saveScenario',form);
  const read=()=>scenarioConfig({kind:'profit',...Object.fromEntries(fields.map(([k])=>[k,form.elements.namedItem(k).valueAsNumber]))});
  function update(){
    try {renderScenario($('.sc-preview',form),read());status.textContent='';button.disabled=false}
    catch(e){status.textContent=e.message;button.disabled=true}
  }
  $('.sc-fields',form).oninput=update;update();
  form.onsubmit=e=>{
    e.preventDefault();
    if(!ready(id,session,slide,original)||button.disabled)return;
    const scenario=read();
    const op=original?{op:'update_element',element_id:id,props:{scenario}}:
      {op:'add_element',slide_id:slide,element:{id,name:'利润试算',type:'shape',shape:'rect',
        scenario,fill:'E5F6ED',x:304,y:114,w:672,h:492,
        shadow:{color:'082B44',angle:70,distance:18,opacity:.32,blur:28}}};
    session.commit([op],'利润试算');
    S.selection=[id];S.region=null;close();invalidate();
    $('[data-tab="design"]')?.click();
  };
}

export function navigationEditor() {
  const slide=curSlide(),session=S.store;
  if(!slide||view().slides.length<2)return toast('请先准备两页或更多页面。');
  const existing=S.selection.length===1?slide.elements.find(e=>e.id===S.selection[0]):null;
  const canBind=existing&&!existing.locked&&!existing.scenario&&existing.layer!=='background';
  const {host,close}=openSheet(`<form class="sc-config sc-jump"><h2>页内导航</h2>
    <label>跳转目标<select name="target">${view().slides.map((s,i)=>s===slide?'':`<option value="${esc(s.id)}">第 ${i+1} 页　${esc(s.title)}</option>`).join('')}</select></label>
    <label>点击对象<select name="kind">${canBind?'<option value="bind">为选中对象添加链接</option>':''}<option value="new">插入跳转按钮</option></select></label>
    <label>按钮文字<input required maxlength="14" name="caption" value="查看详情"></label>
    <label>放映快捷键<select name="key"><option value="">无</option>${['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','A','B','1','2','3','4','5','6','7','8','9'].map((k,i)=>'<option value="'+k+'">'+(['↑','↓','←','→'][i]||k)+'</option>').join('')}</select></label>
    <p>Studio 和离线网页可按键跳转，PowerPoint 请点击画面按钮。</p>
    <div class="sheet-acts"><button class="btn" type="button" data-close>取消</button><button class="btn primary">保存跳转</button></div></form>`);
  const form=$('form',host),f=form.elements;
  f.kind.onchange=()=>{f.caption.disabled=f.caption.parentElement.hidden=f.kind.value==='bind'};
  if(canBind && existing.link){f.target.value=existing.link.slide;f.key.value=existing.link.key||'';}
  f.kind.onchange();
  form.onsubmit=e=>{
    e.preventDefault();
    const bind=f.kind.value==='bind',link={slide:f.target.value},id=bind?existing.id:uid('jump');
    if(!ready(id,session,slide.id,bind?existing:null)||!view().slides.some(s=>s.id===link.slide))return;
    if(!bind&&!f.caption.value.trim())return toast('请填写按钮文字。');
    if(f.key.value){
      if(curSlide().elements.some(el=>el.id!==id && el.link?.key===f.key.value))return toast('这一页已使用该按键。');
      link.key=f.key.value;
    }
    session.commit([bind?{op:'update_element',element_id:id,props:{link}}:
      {op:'add_element',slide_id:slide.id,element:{id,type:'shape',shape:'roundRect',radius:12,role:'interactiveNav',
        text:f.caption.value.trim(),x:936,y:595,w:272,h:76,fontSize:25,color:'083848',fill:'FFCE34',align:'center',
        shadow:{color:'042C3A',angle:90,distance:7,opacity:.26,blur:10},link}}],'页内导航');
    S.selection=[id];S.region=null;close();invalidate();
  };
}
