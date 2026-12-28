import {S,$,$$,api,esc,toast,openSheet,invalidate,curSlide} from './core.js';
import {fromFolder,fmtSize} from './attach.js';
import {bindPathPicker} from './picker.js';
import {usesReview} from './cli.js';

const hub=()=>$('#materialsFolder');
export function renderMaterials(){
  const b=hub();
  b.hidden=!S.projectId;
  b.classList.toggle('bound',!!S.materials);
  const label=b.querySelector('span');
  label.toggleAttribute('data-user',!!S.materials);
  label.textContent=S.materials ? `${S.materials.name} · ${S.materials.count}${usesReview(S.provider)?' · 手选':''}`:'关联素材目录';
  b.title=S.materials?label.textContent+' · 管理此项目的只读工作区':'为当前项目指定本机素材文件夹';
}
export function materialsSheet(){
  const project=S.projectId;
  let ref=S.materials?.ref,offset=0,query='',searchTimer,revision=0,closed=false;
  const {host,close}=openSheet(`<div class="mat-dialog">
    <span class="eyebrow">${esc(project)} · 本机只读</span><h2>项目素材目录</h2>
    <p class="dim">关联后，发送给 Codex 或 DeepSeek 的新任务可搜索并按需读取目录及子目录中的素材。模型会收到所读取的内容，请只关联可分享的项目目录。API Key、豆包 CLI 和 WorkBuddy CLI 只使用手动附加的文件。</p>
    <form id="matBind"><input aria-label="素材文件夹路径" autofocus required spellcheck="false" placeholder="粘贴目录路径，如 F:\\演示素材"><button class="btn primary">关联目录</button></form>
    <div class="mat-status" role="status"></div>
    <div class="mat-search" hidden><input type="search" aria-label="筛选素材" placeholder="搜索文件名或子目录"><button type="button" id="matRefresh" class="btn sm">刷新</button></div>
    <div class="mat-items"></div><div class="mat-actions"><button id="matPrev">上一页</button><span></span><button id="matNext">下一页</button></div>
    <div class="sheet-acts"><button id="matDetach" class="btn ghost">断开目录</button><button class="btn" data-close>完成</button></div></div>`,
    {onClose:()=>{closed=true;clearTimeout(searchTimer);}});
  const form=$('#matBind',host), input=$('input',form), list=$('.mat-items',host), status=$('.mat-status',host);
  bindPathPicker(input,'choose-materials');
  const call=payload=>api(`/projects/${project}/materials`,{method:'POST',headers:{'x-zppt-client':'studio'},body:JSON.stringify(payload)});
  function active(){return S.projectId===project && !closed && list.isConnected;}
  const update=async(action='list')=>{
    const count=++revision;
    if(action!=='list')form.querySelector('.primary').disabled=true;
    status.textContent=action==='bind' ||action==='refresh'?'正在索引文件…':'正在读取目录…';
    try{
      const result=await call({action,ref,dir:input.value.trim().replace(/^"|"$/g,''),offset,query,limit:40});
      if(S.projectId!==project || count!==revision)return;
      const {source,items=[],total=0,next}=result;
      S.materials=source?{name:source.name,ref:source.ref,count:source.count}:null;
      ref=source?.ref;
      renderMaterials();
      if(!active())return;
      if(action!=='list'||!input.value)input.value=source?.dir||'';
      $('.mat-search',host).hidden=$('#matDetach',host).hidden=!source;
      $('.mat-actions',host).hidden=!source||total<=40;
      $('#matPrev',host).disabled=offset===0;$('#matNext',host).disabled=next==null;
      $('.mat-actions span',host).textContent=`${offset+1}–${offset+items.length} / ${total}`;
      status.textContent=source?`已关联 ${source.count} 个文件 · 匹配 ${total} · 跳过 ${source.skipped} 项${source.limited?' · 已达索引上限，请选择更小的子目录':''}`:'未关联素材目录。原文件不会被修改。';
      list.replaceChildren();
      for(const item of items){
        const row=document.createElement('div');
        row.innerHTML=`<span data-user title="${esc(item.relative)}">${esc(item.relative)}</span><small>${fmtSize(item.size)}</small>
        <button class="btn sm" data-attach>附加</button>${item.kind==='image'?'<button class="btn sm" data-place>插入图片</button>':''}${['image','video'].includes(item.kind)?'<button class="btn sm" data-bg>设为背景</button>':''}`;
        const use=async(action)=>{
          const page=curSlide()?.id;
          if(action!=='attach'&&!page){toast('请先创建页面。',{kind:'err'});return;}
          $$('button',row).forEach(b=>b.disabled=true);
          try{
            const r=await call({action:action==='place'?'asset':action,file_id:item.id,ref});
            if(S.projectId!==project)return;
            if(action==='attach'){fromFolder(r);$('[data-attach]',row).textContent='已附加';}
            else if(active() && curSlide()?.id===page){
              if(action==='place'){
                const ratio=r.width && r.height?r.width/r.height:1.6;
                const w=Math.min(980,560*ratio), h=w/ratio;
                S.store.commit([{op:'add_element',slide_id:page,element:{type:'image',name:item.name.slice(0,120),
                  x:(1280-w)/2,y:(720-h)/2,w,h,fit:'contain',src:r.src}}],'从素材目录插入图片');
                invalidate();close();return;
              }
              const op=item.kind==='image'?{op:'set_slide',slide_id:page,props:{background:{image:r.src}}}:
                {op:'add_element',slide_id:page,index:0,element:{type:'video',x:0,y:0,w:1280,h:720,fit:'cover',layer:'background',src:r.src,muted:true,loop:true}};
              S.store.commit([op],'使用目录素材作为背景');invalidate();close();
            }
          }catch(e){toast(e.message,{kind:'err'});}
          finally{$$('button',row).forEach(b=>b.disabled=false);}
        };
        $('[data-attach]',row).onclick=()=>use('attach');
        if($('[data-place]',row))$('[data-place]',row).onclick=()=>use('place');
        if($('[data-bg]',row))$('[data-bg]',row).onclick=()=>use('asset');
        list.appendChild(row);
      }
    }catch(e){if(active()&&count===revision)status.textContent=e.message;}
    finally{if(active()&&count===revision)form.querySelector('.primary').disabled=false;}
  };
  form.onsubmit=e=>{e.preventDefault();offset=0;query='';$('.mat-search input',host).value='';update('bind');};
  $('#matDetach',host).onclick=()=>update('detach');
  $('#matRefresh',host).onclick=()=>{offset=0;update('refresh');};
  $('#matPrev',host).onclick=()=>{offset=Math.max(0,offset-40);update();};
  $('#matNext',host).onclick=()=>{offset+=40;update();};
  $('.mat-search input',host).oninput=e=>{query=e.target.value;offset=0;clearTimeout(searchTimer);searchTimer=setTimeout(()=>update(),150);};
  update();
}
