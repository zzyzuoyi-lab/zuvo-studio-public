import {askStudio} from './notice.js';
import { S, $, $$, api, openSheet, esc, toast, curSlide, view } from './core.js';
import { resolveType, MAX_FONT_BYTES, FAMILIES, familyOf, refreshWorkspaceFonts, TEXT_ROLES, ROLE_NAMES } from './fonts.js';
import { fontStack } from './render.js';
import { translate } from './locale.js';
import {stylesFor,stageStyle,browseStyles,removeStyle} from './kit-links.js';

const statusOf=f=>f.local?'已导入':f.bundled?'内置':f.office?'系统字体':'需安装';
const sample=f=>f.script==='latin'?'Studio 2026':'云起山海';
const icon='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6M10 7v6m-3-3h6"/></svg>';

export function openFonts({query='',pick=false}={}){
  const page=curSlide(), doc=view();
  if(!doc)return;
  const targets=(page?.elements||[]).filter(e=>S.selection.includes(e.id) && !e.locked &&
    (e.type==='text'||e.type==='shape'&&(e.text||e.runs)));
  if(S.selection.length&&!targets.length)return toast('请选择未锁定的文字，或取消选择后设置全稿字体。');
  const first=targets[0];
  const face=first?resolveType(first,doc.theme).fontFace:doc.theme.type?.heading?.face;
  const revision=doc.revision;
  browse({face:face||doc.theme.fontFace,text:first?.text,role:!first,query,apply:(fontFace,role,style)=>{
    if(view().revision!==revision)return toast('文稿已变化，请再次选择字体。');
    const ops=targets.length?targets.map(e=>({
      op:'update_element',element_id:e.id,props:{fontFace,fontWeight:null,
        ...(style?Object.fromEntries(['fontWeight','bold','italic','letterSpacing','color','fontSize'].filter(k=>style[k]!=null).map(k=>[k,style[k]])):{}),
        ...(e.runs?{runs:e.runs.map(({fontFace,fontWeight,...r})=>r)}:{})}
    })):[{op:'set_deck',props:{theme:{type:{...doc.theme.type,...(style?.bodyFace&&role==='heading'&&familyOf(style.bodyFace)?{body:{face:style.bodyFace,weight:400}}:{}),[role]:{face:fontFace,weight:style?.fontWeight||400}}}}}];
    S.store.commit(ops,'应用字体');
  }},pick);
}

export function fontLauncher({face,text,apply,role=false}){
  const root=document.createElement('div');
  root.className='font-launcher';
  const f=familyOf(face)||{face,label:face};
  root.innerHTML=`<div class="font-bar"><button class="font-open" type="button">选字体 <small>${FAMILIES.filter(f=>f.local).length || FAMILIES.length}</small></button><button class="link" data-font-import>导入字体</button></div>
    <button class="font-large" type="button" title="放大预览与试写">
      <span class="font-sample" data-user></span>
      <span class="font-foot"><span>${esc(f.label)}</span>${icon}</span>
    </button>`;
  const demo=$('.font-sample',root);
  demo.style.fontFamily=fontStack(f.face);
  demo.textContent=(text||'').trim().slice(0,40)||sample(f);
  const options={face:f.face,text,apply,role};
  $('.font-open',root).onclick=$('.font-large',root).onclick=()=>browse(options);
  $('[data-font-import]',root).onclick=()=>browse(options,true);
  return root;
}

function browse({face,text,apply,role,query=''},pick=false){
  const project=S.projectId,store=S.store,slide=S.slideId,selection=S.selection.join('|');
  const {host,close}=openSheet(`<div class="font-browser">
    <header><h2>字体库</h2><button class="btn" data-font-community>从社区导入</button><button class="btn" data-font-share>分享搭配</button><button type="button" class="btn" data-import>导入字体</button>
    <input data-file type="file" accept=".ttf,.otf" multiple hidden>
    <button class="font-close" data-close aria-label="关闭">×</button></header>
    <div class="font-split">
      <aside><input type="search" placeholder="搜索字体" aria-label="搜索字体" autofocus>
        <div class="font-tabs"><button data-filter="all" aria-pressed="true">全部</button><button data-filter="mine" aria-pressed="false">已导入</button><button data-filter="kits" aria-pressed="false">社区</button></div>
        <div class="font-list"></div></aside>
      <div class="font-main">
        <div class="font-meta"><strong data-name data-user></strong><span data-origin></span></div>
        <div class="font-stage"><div data-demo data-user></div></div>
        <div class="font-size"><span>预览字号</span><input aria-label="预览字号" type="range" min="32" max="160" step="2" value="88"><output>88 px</output></div>
        <textarea rows="2" maxlength="360" aria-label="试写文字" placeholder="输入你想试看的文字"></textarea>
        <div class="font-embed"><label><input type="checkbox"> <span>我已确认授权，允许在 PPTX 中嵌入此字体</span></label><p class="dim"></p></div>
        <div class="font-message" role="status"></div>
        <footer><button type="button" class="link" data-remove>移除字体</button>
        ${role?'<select aria-label="字体角色">'+TEXT_ROLES.map(r=>'<option value="'+r+'">'+ROLE_NAMES[r]+'</option>').join('')+'</select>':''}
        <button type="button" class="btn primary" data-apply>应用字体</button></footer>
      </div>
    </div></div>`);
  $('.sheet-card',host).classList.add('font-sheet');
  const root=$('.font-browser',host),get=s=>$(s,root);
  const list=get('.font-list'),input=get('textarea'),file=get('[data-file]'),search=get('[type=search]');
  const stage=get('[data-demo]'),size=get('[type=range]'),message=get('.font-message');
  const box=get('[type=checkbox]'),remove=get('[data-remove]'),use=get('[data-apply]');
  search.value=query;
  input.value=(text||'').slice(0,360);
  let current=familyOf(face)||FAMILIES[0],mine=false,confirming=false,shared=false,presets=[],currentStyle=null;
  function test(){
    stage.textContent=input.value||sample(current);
    stage.style.fontFamily=fontStack(current.face);
    stage.style.fontSize=size.value+'px';
    get('output').value=size.value+' px';
  }
  function select(f,style=null){
    currentStyle=style;
    current=f;confirming=false;
    get('[data-name]').textContent=f.label;
    get('[data-origin]').textContent=translate(statusOf(f))+(f.format?' · '+f.format.toUpperCase():'');
    box.parentElement.hidden=!f.local||!f.canEmbed;
    box.checked=!!f.embed;
    get('.font-embed p').textContent=f.local
      ? f.canEmbed ? '授权选项对当前工作区生效，导出时仅嵌入文稿使用的字体。' : '本机预览可用，PPTX 保留字体名称。其他电脑需安装同款字体。'
      : f.bundled?'随稿使用的内置字体会自动嵌入。':'字体效果取决于本机安装情况。';
    remove.hidden=!f.local;remove.textContent='移除字体';
    for(const el of $$('button',list))el.setAttribute('aria-pressed',String(el.dataset.face===f.face));
    test();
  }
  function draw(){
    get('[data-filter="mine"]').textContent = translate('已导入') + ' (' + FAMILIES.filter(f=>f.local).length + ')';
    const q=search.value.trim().toLowerCase();
    list.replaceChildren();
    if(shared){
      for(const kit of presets){
        const style=kit.style;
        if(![kit.name,style.fontFace,style.bodyFace].join(' ').toLowerCase().includes(q))continue;
        const group=document.createElement('div');group.className='font-kit-row';
        const b=document.createElement('button');
        b.dataset.face=style.fontFace;
        b.innerHTML='<span>'+esc(kit.name)+'</span><small>'+esc([style.fontFace,style.bodyFace].filter(Boolean).join(' / '))+'</small>';
        b.onclick=()=>{
          const f=familyOf(style.fontFace);
          if(!f){
            message.textContent='缺少 '+style.fontFace+'，请先导入有权使用的字体，或在全部字体中另选。';
            return;
          }
          if(style.fontSize)size.value=style.fontSize;
          select(f,style);
          message.textContent=style.bodyFace?'标题 '+style.fontFace+' · 正文 '+style.bodyFace:'已载入社区样式。可调整预览字号。';
        };
        const drop=document.createElement('button');drop.textContent='×';drop.title='从本机移除此搭配';
        drop.onclick=async()=>{
          try{await removeStyle('font',kit.id);presets=presets.filter(x=>x.id!==kit.id);draw();}
          catch(e){message.textContent=e.message;}
        };
        group.append(b,drop);list.append(group);
      }
      if(!list.childElementCount)list.textContent='暂无匹配的搭配，点击「从社区导入」浏览。';
      return;
    }
    for(const f of FAMILIES){
      if((mine&&!f.local)||![f.face,f.label,translate(f.label)].join(' ').toLowerCase().includes(q))continue;
      const btn=document.createElement('button');
      btn.type='button';btn.dataset.face=f.face;btn.setAttribute('aria-pressed',String(current.face===f.face));
      const name = f.nativeFace || f.face;
      btn.innerHTML='<span>'+esc(f.label)+'</span><small>'+esc(f.local && !f.label.includes(name) ? name : translate(statusOf(f)))+'</small>';
      btn.onclick=()=>{message.textContent='';select(f)};
      list.append(btn);
    }
    if(!list.childElementCount)list.textContent=mine?'点击「导入字体」，添加 TTF 或 OTF 文件。':'没有匹配的字体';
  }
  function setFilter(local){
    mine=local===true;shared=local==='kits';
    for(const btn of $$('[data-filter]',root))btn.setAttribute('aria-pressed',String(btn.dataset.filter===(shared?'kits':mine?'mine':'all')));
    draw();
  }
  for(const btn of $$('[data-filter]',root))btn.onclick=()=>setFilter(btn.dataset.filter==='kits'?'kits':btn.dataset.filter==='mine');
  stylesFor('font').then(items=>{presets=items;if(root.isConnected&&shared)draw();}).catch(e=>{message.textContent=e.message;});
  get('[data-font-community]').onclick=()=>browseStyles('font',close);
  get('[data-font-share]').onclick=async()=>{
    const bodyFace=view().theme.type?.body?.face||view().theme.fontFace||current.face;
    const name=await askStudio('样式名称','分享字体搭配。只保留字体名称与排版，不上传字体文件和试写内容。',{value:current.label+' · '+bodyFace,limit:60});
    if(name)stageStyle('font',{fontFace:current.face,bodyFace,fontSize:Number(size.value),latin:current.script==='latin'},name,get('[data-font-share]'),close);
  };
  input.oninput=size.oninput=test;search.oninput=draw;
  root.onkeydown=e=>e.stopPropagation();
  get('[data-import]').onclick=()=>file.click();
  const busy=on=>{use.disabled=remove.disabled=box.disabled=get('[data-import]').disabled=on;list.inert=on};
  async function upload(files){
    if(!files.length||use.disabled)return;
    busy(true);message.textContent='正在检查字体…';
    const failed=[];let added;
    try{
      for(const item of files){
        if(!/\.(ttf|otf)$/i.test(item.name)||item.size>MAX_FONT_BYTES){failed.push(item.name);continue}
        try{
          // Run the browser's OpenType sanitizer before storing anything.
          const buf=await item.arrayBuffer();
          await new FontFace('ZuvoPreviewCheck',buf).load();
          added=await api('/fonts',{method:'POST',headers:{'content-type':'application/octet-stream'},body:buf});
        }catch(e){failed.push(item.name+' · '+translate(e.message))}
      }
      if(added){
        await refreshWorkspaceFonts();
        search.value='';setFilter(true);select(familyOf(added.face));
      }
      message.textContent=failed.length ? translate('部分字体未导入')+' · '+failed.join(', ') : '已导入，点击应用字体即可使用。';
    }catch(e){message.textContent=e.message}finally{busy(false);file.value=''}
  }
  file.onchange=()=>upload([...file.files]);
  root.ondragover=e=>{e.preventDefault();e.stopPropagation()};
  root.ondrop=e=>{e.preventDefault();e.stopPropagation();upload([...e.dataTransfer.files])};
  box.onchange=async()=>{
    const f=current;
    busy(true);
    try{
      const saved=await api('/fonts/'+f.id+'/embed',{method:'PUT',body:JSON.stringify(box.checked)});
      f.embed=saved.embed;
      message.textContent=f.embed?'已允许嵌入':'已关闭嵌入';
    }catch(e){box.checked=!!f.embed;message.textContent=e.message}finally{busy(false)}
  };
  remove.onclick=async()=>{
    if(!confirming){confirming=true;message.textContent='用到它的文稿可能会显示替代字体。再次点击确认移除。';remove.textContent='确认移除';return}
    busy(true);
    try{
      await api('/fonts/'+current.id,{method:'DELETE'});
      await refreshWorkspaceFonts();
      setFilter(false);select(FAMILIES[0]);message.textContent='已从本工作区移除';
    }catch(e){message.textContent=e.message}finally{busy(false)}
  };
  use.onclick=()=>{
    if(S.store!==store||S.projectId!==project||S.slideId!==slide||S.selection.join('|')!==selection){
      toast('选区已改变，请重新选择。',{kind:'err'});close();return;
    }
    if(apply)apply(current.face,get('select')?.value,currentStyle);
    close();
  };
  if(!apply)use.hidden=true;
  draw();select(current);
  $('[aria-pressed=true]',list)?.scrollIntoView({block:'nearest'});
  if(pick)file.click();
}
