// One reference per request. Theme, copy and visual notes stay separate
// from conversation text and never change a project's default recipe.
import {S,$,$$,esc,openSheet,api,TOKEN,invalidate,view,slideIndex,toast} from './core.js';
import {effectiveScope,select,setScope} from './actions.js';
import {I} from './icons.js';
import {familyOf} from './fonts.js';
import {taskImages} from './image-generation.js';
import {usesReview} from './cli.js';

const poster=id=>'/api/showcase/'+id+'.jpg?token='+encodeURIComponent(TOKEN);
const defaults={theme:'',copy:'',media:'online'};
export const briefLabel=ref=>ref?.name || '由 Agent 选动画';
export const instructionFor=ref=>ref?.theme?.trim() ? '围绕「'+ref.theme.trim()+'」编排图文与动画。' : '请按当前内容和参考动画进行编排。';

export function scopeCaption(){
  const sc=effectiveScope();
  if(sc.kind==='selection')return '选中 '+sc.element_ids.length+' 个对象';
  if(sc.kind==='slides')return '第 '+sc.slide_ids.map(id=>slideIndex(id)+1).join('、')+' 页';
  if(sc.kind==='deck')return view().slides.length?'整份 PPT':'新建文稿';
  return '第 '+(slideIndex()+1)+' 页'+(sc.region?' · 区域':'');
}

export function selectStudy(r,sample,scene){
  return {recipe_id:r.id,study_id:sample?.id,name:scene?.label||sample?.name||r.title,
    scene:scene?scene.page+1:undefined,tutorial:r.tutorials[0],category:r.category,
    page_count:sample?.count||1};
}
export function briefChip(){
  const ref=S.animationBrief;
  const host=$('#storyChip');
  if(!host)return;
  host.hidden=!ref;
  $('#storyStart').hidden=!!ref;
  if(!ref)return;
  $('.story-name',host).textContent=briefLabel(ref);
  $('.story-title',host).textContent=ref.theme||ref.copy?.split('\n')[0]||'按当前内容编排';
  const img=$('img',host);
  img.hidden=!ref.study_id;
  if(ref.study_id && img.dataset.id!==ref.study_id){img.dataset.id=ref.study_id;img.src=poster(ref.study_id);}
  if(!ref.study_id){img.removeAttribute('src');delete img.dataset.id;}
}

function ideas(text){
  if(/抽拉|票签|抽屉/.test(text))return ['T013','T008','T010'];
  if(/四角|画外|开场/.test(text))return ['T101','T011','T006'];
  if(/诗词|山水|国风|古风|题字/.test(text))return ['T102','T104','T105'];
  if(/地标|文旅|山野|山谷|湖畔|湖光|游记/.test(text))return ['T116','T112','T114'];
  if(/历程|时间|流程|演进|旅程|阶段|计划|路线|发展|timeline|\d{4}年|步骤|之路|之旅|里程碑/.test(text))
    return ['T016','T009','T114'];
  if(/对比|前后|变化|两种|演变|比较|左右/.test(text))return ['T041','T026','T109'];
  if(/产品|架构|部件|方案|项目|系统|技术|章节|参数/.test(text))return ['T035','T026','T111'];
  if(/目录|展览|互动|景点|分类|导航/.test(text))return ['T028','T010','T035'];
  if(/收尾|感谢|结语|结束/.test(text))return ['T014','T042','T011'];
  return ['T011','T006','T016'];
}
const beats={
  T101:['四角入画','主体保持不动，四组前景从画外斜向合拢。'],
  T102:['云肩分题','将两组题字推向中轴，主体从字间探出。'],
  T116:['移环换景','保持图窗固定，活动圆环沿轴移动，支持任意往返。'],
  T016:['沿时间轴依次揭示','把每个节点的文字放在路径上，让光点到达时点亮内容。'],
  T013:['左侧抽拉导航','左侧保留栏目，切换时同步更新主图、标题与说明。'],
  T009:['指针与读数联动','随进度更新正文和刻度，保留数字及单位。'],
  T011:['开窗与慢移','用新主图的景深带动视线，先显标题，再显说明。'],
  T041:['双画面对照','先展示两组内容，再依次放大各自的主图与说明。'],
  T026:['主图轮换','把当前主题推至正面，前后两组内容退到两侧。'],
  T028:['交互式目录','用章节名组织入口，点击后进入对应内容。'],
  T035:['点击查看细节','每个主题对应一张图片，点开后显示细节。'],
  T006:['分层开场','用前后景的速度差揭示主题，让文字在主体旁落定。'],
  T010:['指针导航','沿圆周依次点亮栏目，同步切换对应图文。'],
  T014:['照片汇聚','将同一主题的不同片段汇聚为收尾画面。'],
  T042:['视频收尾','先播放场景，再揭示结束语。'],
};
export function storyEditor({initial,library,send}){
  const id=S.projectId, scope=JSON.stringify(effectiveScope());
  const input=$('#composerInput');
  const source=initial||S.animationBrief||defaults;
  const {theme='',copy='',media='online',target='keep',note:originalNote,...choice}=source;
  let ref=choice.recipe_id?choice:null;
  let items=[],last='',raf=0,timer=0,generation=0,suggestion=null;
  const isApi=usesReview(S.provider);
  const images=taskImages(null,effectiveScope());
  const {host,close}=openSheet(`<div class="story-editor">
    <header><div><h2>用内容编排动画</h2><select id="storyScope" aria-label="编辑范围">
      <option value="keep">${esc(scopeCaption())}</option>
      ${view().slides.length && (effectiveScope().kind!=='slide'||S.region)?'<option value="page">仅当前页</option>':''}
      ${view().slides.length && effectiveScope().kind!=='deck'?'<option value="deck">整份 PPT</option>':''}
      </select></div>
    <button class="icon-btn" data-close aria-label="关闭">${I.close}</button></header>
    <div class="story-columns">
     <section>
      <label>演示主题<input id="storyTheme" autofocus maxlength="120" placeholder="例如，一颗种子的旅程" value="${esc(theme)}"></label>
      <label>要呈现的文字<textarea id="storyCopy" rows="5" maxlength="3000" placeholder="每行一个要点，按顺序呈现。留空时使用原稿文字。">${esc(copy)}</textarea></label>
      <div class="story-counter"><span>保留原文和数字</span><output></output></div>
      <label>补充要求<textarea id="storyNote" rows="2" placeholder="受众、氛围、出场顺序，或希望保留的部分">${esc(originalNote??input.value)}</textarea></label>
      <fieldset><legend>主图来源</legend>
      ${isApi&&!images?'<p>提案模式使用已授权的图片附件。可先回输入框添加图片。</p>':
      `<label><input type="radio" name="media" value="online" ${media==='local'?'':'checked'}>${isApi?'使用附件或所选生图模型':images?'联网找图或由 Agent 生图':'联网找图'}</label>
      <label><input type="radio" name="media" value="local" ${media==='local'?'checked':''}>仅使用已有素材</label>`}
      </fieldset>
     </section>
     <aside>
       <div class="story-row"><b>动画参考</b><button class="link" data-browse>打开设计库 ${I.chevron}</button></div>
       <div class="story-hero"></div>
       <div class="story-style" hidden><span>标题</span><b data-head data-user></b><span>正文</span><b data-body data-user></b></div>
       <div class="story-caption"></div>
       <div class="story-row"><b>推荐给这段内容</b><button class="link" data-auto>让 Agent 选择</button></div>
       <div class="story-recs"></div>
     </aside>
    </div>
    <footer><span class="dim" role="status"></span><button class="btn" data-save>放到输入框</button><button class="btn primary" data-submit>交给 Agent ${I.send}</button></footer>
    </div>`,{onClose:()=>{generation++;clearTimeout(timer);cancelAnimationFrame(raf);$('.story-hero iframe',host)?.remove();}});
  const root=$('.story-editor',host),get=s=>$(s,root);
  const subject=get('#storyTheme'),words=get('#storyCopy'),note=get('#storyNote');
  const picker=get('#storyScope');
  if([...picker.options].some(o=>o.value===target))picker.value=target;
  const value=()=>({...ref,theme:subject.value.trim(),copy:words.value.trim(),media:get('input[name=media]:checked')?.value||'local'});
  function offer(){
    const tick=++generation;
    clearTimeout(timer);
    const {theme,copy,media}=value();
    if(!(theme||copy||note.value.trim())){
      suggestion=null;get('.story-style').hidden=true;if(!ref)hero();return;
    }
    timer=setTimeout(async()=>{
      try{
        const data=await api('/projects/'+id+'/resource-choice',{method:'POST',body:JSON.stringify({
          theme,copy,media,instruction:note.value.trim().slice(0,1800),
          single:picker.value==='page'||(picker.value==='keep'&&['slide','selection'].includes(effectiveScope().kind))
        })});
        if(!root.isConnected || tick!==generation || S.projectId!==id)return;
        const r=items.find(row=>row.id===data.recipe_id);
        const sample=r?.studies.find(s=>s.id===data.study_id)||r?.studies[0];
        const old=suggestion?.study_id;
        suggestion=sample?selectStudy(r,sample):null;
        for(const [field,face] of [['head',data.heading],['body',data.body]]){
          const b=get('[data-'+field+']');
          b.textContent=familyOf(face)?.label||face;
          b.title=face;
        }
        get('.story-style').hidden=false;
        if(!ref && old!==suggestion?.study_id)hero();
      }catch{if(tick===generation)get('.story-style').hidden=true;}
    },220);
  }
  function hero(){
    const selected=ref||suggestion;
    const explanation=beats[selected?.tutorial];
    const pic=selected?.study_id?poster(selected.study_id):null;
    get('.story-hero').innerHTML=pic?`<img src="${esc(pic)}" alt=""><strong data-user>${ref?'':'<small>自动搭配</small>'}${esc(selected.name)}</strong>`:
      `<div>${I.play}<strong>${esc(briefLabel(ref))}</strong></div>`;
    if(pic){
      const preview=document.createElement('button');
      preview.type='button';preview.className='story-play';preview.innerHTML=I.play+'<span>预览动画</span>';
      get('.story-hero').append(preview);
      preview.onclick=()=>{
        const player=document.createElement('iframe');
        const params=new URLSearchParams({study:selected.study_id,preview:'1',library:'1',to:String(selected.page_count||1)});
        if(selected.scene)params.set('scene',String(selected.scene-1));
        player.src='/present?'+params;
        player.title='动画预览';
        get('.story-hero').append(player);
        preview.innerHTML=I.close+'<span>结束预览</span>';
        preview.onclick=hero;
      };
    }
    get('.story-caption').textContent=explanation?.[1] || (ref?'提取动作与节奏，用你的主题、文案和主图重新编排。':'根据文案选择技法，先确定主图与文字位置，再编排每次出场。');
    get('[data-auto]').disabled=!ref;
    for(const b of $$('[data-rec]',root))b.setAttribute('aria-pressed',String(b.dataset.rec===ref?.study_id));
  }
  function refresh(){
    const lines=words.value.split(/\r?\n/).filter(x=>x.trim());
    get('output').textContent=lines.length+' 段';
    const prompt=subject.value+' '+words.value+' '+note.value;
    const tags=ideas(prompt);
    if(lines.length===3 && tags[0]==='T011'){
      tags.splice(tags.indexOf('T016'),1);
      tags.unshift('T016');
    }
    const key=tags.join()+items.length;
    if(last!==key){
      last=key;
      const group=get('.story-recs');
      group.replaceChildren();
      for(const t of tags.slice(0,3)){
        const recipe=items.find(x=>x.tutorials.includes(t)&&x.studies.length);
        if(!recipe)continue;
        const sample=recipe.studies.find(x=>['t011-ridge','t009-tide'].includes(x.id))||recipe.studies[0];
        const b=document.createElement('button');
        b.type='button';b.dataset.rec=sample.id;
        b.innerHTML=`<img alt="" src="${esc(poster(sample.id))}"><span>${esc(beats[t]?.[0]||sample.name)}</span>`;
        b.onclick=()=>{
          ref=selectStudy(recipe,sample);
          cancelAnimationFrame(raf);
          hero();refresh();
        };
        group.appendChild(b);
      }
      if(!group.childElementCount)group.textContent=items.length?'打开设计库选择其他技法。':'正在读取设计库…';
      if(!ref&&!get('.story-hero iframe'))hero();
    }
    const multiple=ref?.page_count>1 && ['transition','interaction'].includes(ref.category);
    const one=picker.value==='page'||(picker.value==='keep'&&['slide','selection'].includes(effectiveScope().kind));
    get('[role=status]').textContent=multiple&&one?'跨页效果需要多页范围，可在上方选择整份 PPT。':'仅本次使用，不改变文稿默认动画。';
    get('[data-submit]').disabled=(!prompt.trim()&&!ref)||!!(one&&multiple);
  }
  const valid=()=>id===S.projectId && JSON.stringify(effectiveScope())===scope;
  get('[data-browse]').onclick=()=>{
    if(!valid())return close();
    const draft={...value(),note:note.value,target:picker.value};
    close();library(draft);
  };
  get('[data-auto]').onclick=()=>{ref=null;hero();refresh()};
  const finish=submit=>{
    if(!valid()){close();toast('编辑范围已变化，请重新选择。');return;}
    if(submit && get('[data-submit]').disabled)return;
    if(picker.value==='page'){setScope('auto');select([]);}
    if(picker.value==='deck')setScope('deck');
    S.animationBrief=value();
    input.value=note.value.trim();
    input.dispatchEvent(new Event('input'));
    close();
    if($('#panel').classList.contains('collapsed'))$('#panelBtn').click();
    $('.tabs [data-tab="agent"]').click();
    invalidate('composer');
    input.focus();
    if(submit)send();
  };
  get('[data-save]').onclick=()=>finish(false);
  get('[data-submit]').onclick=()=>finish(true);
  root.oninput=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(refresh);offer()};
  picker.onchange=()=>{refresh();offer()};
  hero();refresh();
  api('/motion-library').then(data=>{if(root.isConnected){items=data.recipes;refresh();offer()}})
    .catch(()=>{get('.story-recs').textContent='暂时无法读取设计库。'});
}
