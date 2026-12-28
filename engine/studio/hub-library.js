import { $, $$, esc, assetUrl, slideIndex, view } from './core.js';
import {TEMPLATE_BYTES, TEMPLATE_TOO_LARGE} from './template-limits.js';
import {icon} from './hub-gallery.js';

const origins={local:'自己制作',reviewed:'自己制作',community:'社区下载',file:'文件导入'};
const tag=r=>origins[r.origin]||'本地模板';
const transparent='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const stamp=t=>new Date(t).toLocaleDateString('zh-CN',{month:'short',day:'numeric'});
const pad=n=>String(n).padStart(2,'0');

// The master list and the preview share a single validated document promise.
// Only paint the visible thumbnails, even for a full imported deck.
export function makeStrip(container,doc,resolve,draw,select,initial=0){
  container.innerHTML=doc.slides.map((_,i)=>`<button type="button" title="第 ${i+1} 页" aria-label="预览第 ${i+1} 页" data-hb="page${i}"><div class="hb-mini"></div><span>${pad(i+1)}</span></button>`).join('');
  const buttons=$$('button',container);
  const lazy=new IntersectionObserver(entries=>{
    for(const row of entries)if(row.isIntersecting){
      lazy.unobserve(row.target);
      if(!row.target.isConnected)continue;
      const i=buttons.indexOf(row.target);
      if(i>=0)draw($('.hb-mini',row.target),doc,resolve,i);
    }
  },{root:container,rootMargin:'0px 60px'});
  function move(i){
    if(i<0||i>=buttons.length)return;
    buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
    const current=buttons[i];
    const left=current.offsetLeft, right=left+current.offsetWidth;
    if(left<container.scrollLeft||right>container.scrollLeft+container.clientWidth){
      container.scrollLeft=Math.max(0,left-(container.clientWidth-current.offsetWidth)/2);
    }
    select(i);
  }
  buttons.forEach((b,i)=>{b.onclick=()=>move(i);lazy.observe(b);});
  container.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    const i=buttons.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1);
    if(buttons[i]){e.preventDefault();buttons[i].focus();move(i);}
  };
  move(initial);
  return {move,close:()=>lazy.disconnect()};
}

export function libraryView({body,templates,selecting,button,act,render,run,draw,kb,fetchScene,resolveAsset,
  onDetail,onUse,onPublish,onCopy,onRemove,onExport,onImport,onBuild,onTour,onCloud,resume,state}){
  const all=templates.length;
  const filters=['全部',...new Set(templates.map(tag))];
  if(!filters.includes(state.kind))state.kind='全部';
  let shown=templates,strip,seq=0;
  const recent=new Map();
  const doc=view();
  const ready=!!doc?.slides?.length;
  const heading=selecting?'选择要发布的模板':'本地模板';
  const create=button('builder',icon('plus')+'制作模板','gold');
  const add=button('import',icon('import')+'导入模板');
  const bar=`<header class="hb-shelf-head"><div><h2>${heading}</h2><small>${all?all+' 份':'本机保存'}</small></div>
    <div class="hb-bar">${resume?button('resume','查看提炼进度','plain'):''}${add}${create}</div></header>`;
  const empty=`<div class="hb-welcome">
    <div class="hb-invite-copy"><div class="hb-kicker">本地创作</div><h2>把喜欢的设计<br>留给下一份文稿</h2>
      <p>选择整份文稿、页面或组件。文字可以替换，排版和动效继续保留。</p>
      <div class="hb-bar">${button('first','从当前文稿制作　→','gold')}${button('tour','跟着做一遍','plain')}</div></div>
      <div class="hb-deck-stack"><div class="hb-cover" id="hbSource"></div></div></div>`;
  render(`<div class="hb-shelf">${bar}
    ${!all?empty:`<div class="hb-shelf-layout">
      <aside class="hb-files">
        <div class="hb-lookup">${icon('search')}<input type="search" value="${esc(state.query)}" data-k="filterLocal" placeholder="搜索名称或分类" aria-label="搜索本地模板"></div>
        <div class="hb-filters">${filters.map((t,i)=>button('kind'+i,t,state.kind===t?'current':'plain')).join('')}</div>
        <div class="hb-files-head"><small>共 <span data-count></span> 份</small>
          <select data-k="order" aria-label="排序方式"><option value="new">最近保存</option><option value="name">名称顺序</option><option value="pages">页数最多</option></select></div>
        <div class="hb-entries"></div>
        <div class="hb-drop">${icon('import')}<span>拖入 .ztemplate 或<button type="button" data-hb="pick">选择文件</button></span></div>
      </aside>
      <section class="hb-reader" aria-live="polite"></section>
    </div>`}
    <input type="file" id="hbImport" accept=".ztemplate" hidden>
    <div class="hb-draghint">${icon('import')}松开鼠标，导入模板到本地</div>
    </div>`);
  const root=$('.hb-shelf',body);
  const file=$('#hbImport',root);
  const choose=()=>file.click();
  const importOne=async files=>{
    if(!files?.length)return;
    if(files.length!==1||!files[0].name.toLowerCase().endsWith('.ztemplate'))throw Error('请每次选择一份 .ztemplate 文件。');
    if(files[0].size>TEMPLATE_BYTES)throw Error(TEMPLATE_TOO_LARGE);
    await onImport(files[0]);
  };
  file.onchange=()=>{const files=[...file.files];file.value='';run(()=>importOne(files));};
  root.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';root.classList.add('dragging');};
  root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.classList.remove('dragging');};
  root.ondrop=e=>{e.preventDefault();root.classList.remove('dragging');run(()=>importOne(e.dataTransfer.files));};
  act('builder',onBuild);act('first',onBuild);act('tour',onTour);act('import',choose);act('pick',choose);
  if(resume)act('resume',resume);
  if(!all){
    const box=$('#hbSource',body);
    if(ready)draw(box,doc,assetUrl,Math.max(0,slideIndex()));
    else box.innerHTML='<div class="hb-artwork"><span>ZUVO STUDIO</span><b>我的第一份模板</b><small>01　 /　 设计起点</small></div>';
    return ()=>{};
  }
  const entries=$('.hb-entries',root),reader=$('.hb-reader',root);
  const fetch=r=>{
    if(recent.has(r.id))return recent.get(r.id);
    if(recent.size>=6)recent.delete(recent.keys().next().value);
    const promise=fetchScene(r).catch(e=>{if(recent.get(r.id)===promise)recent.delete(r.id);throw e;});
    recent.set(r.id,promise);
    return promise;
  };
  const media=(r,data)=>s=>data.transparent===s?transparent:resolveAsset(r.id,s);
  const cover=(target,r,data)=>{
    if(!target.isConnected)return;
    draw(target,data.scene,media(r,data));
    delete target.dataset.failed;
  };
  const watch=new IntersectionObserver(rows=>{
    for(const item of rows)if(item.isIntersecting){
      const target=item.target;
      watch.unobserve(target);
      const r=shown.find(v=>v.id===target.dataset.file);
      if(!r)continue;
      fetch(r).then(data=>cover(target,r,data)).catch(()=>{
        if(target.isConnected){target.dataset.failed='true';target.textContent='无法预览';}
      });
    }
  },{root:entries});
  function open(r){
    const request=++seq;
    strip?.close();strip=null;
    state.active=r.id;
    for(const cell of $$('.hb-file',entries))cell.setAttribute('aria-pressed',String(cell.dataset.id===r.id));
    let current=0;
    reader.innerHTML=`<div class="hb-reader-head"><div>
      <h2 title="${esc(r.name)}">${esc(r.name)}</h2>
      <p>${esc(r.category)}　·　${Number(r.pages)} 页　·　${kb(r.bytes)}　·　${esc(tag(r))}</p></div>
      <div class="hb-bar">${button('info','查看详情','plain')}${button('downloadLocal',icon('export')+'导出','plain')}${selecting?'':button('removeLocal','删除','plain hb-remove')}</div></div>
      <div class="hb-proof"><div class="hb-view"><span>正在读取本地模板…</span></div></div>
      <div class="hb-filmline"></div><div class="hb-reader-bottom"></div>`;
    act('info',()=>onDetail(r));act('downloadLocal',()=>onExport(r));
    act('removeLocal',()=>{
      const dialog=document.createElement('dialog');
      dialog.className='hb-confirm-remove';
      dialog.setAttribute('aria-labelledby','hbRemoveTitle');
      dialog.innerHTML=`<h3 id="hbRemoveTitle">删除本地模板「${esc(r.name)}」？</h3>
        <p>将永久删除本机保存的这份模板${r.installed?'和已安装的配方':''}。原始文件、已有项目和社区发布的版本都会保留。</p>
        <div class="hb-bar">${button('keepLocal','取消')}${button('confirmRemove','删除本地模板','hb-destructive')}</div>`;
      reader.append(dialog);
      dialog.onkeydown=e=>e.stopPropagation();
      dialog.onclose=()=>dialog.remove();
      act('keepLocal',()=>dialog.close());
      act('confirmRemove',async()=>{
        const i=shown.indexOf(r);
        dialog.close();
        await onRemove(r,(shown[i+1]||shown[i-1])?.id);
      });
      dialog.showModal();
      $('[data-hb=keepLocal]',dialog).focus();
    });
    const bottom=$('.hb-reader-bottom',reader);
    bottom.innerHTML='<small>正在检查模板…</small>';
    return fetch(r).then(data=>{
      if(request!==seq||!root.isConnected)return;
      const scene=data.scene,asset=media(r,data),box=$('.hb-view',reader);
      // A failed lazy thumbnail has already been unobserved. A successful
      // retry should repair the list as well as the large preview.
      const failed=$('.hb-file[aria-pressed=true] [data-failed]',entries);
      if(failed)cover(failed,r,data);
      const drawPage=k=>{current=k;draw(box,scene,asset,k);};
      const line=$('.hb-filmline',reader);
      if(r.pages>1)strip=makeStrip(line,scene,asset,draw,drawPage);
      else{line.hidden=true;drawPage(0);}
      bottom.innerHTML=data.legacy?`<p><b>旧版模板 · 整理预览</b><br>已隐藏蓝色占位块。原图未存入旧模板，可从原稿重新提取。</p>
        <div class="hb-bar">${button('restore','保存整理副本','gold')}</div>`:
        `<p>${r.scan?.unlicensed?Number(r.scan.unlicensed)+' 项素材保留透明位置':r.installed?'已安装设计配方':'可编辑副本，原模板保持不变'}</p>
          <div class="hb-bar">${button('share',icon('mine')+(selecting?'核对并发布':'发布到社区'),selecting?'gold':'')}${selecting?'':button('quickUse','套用模板　→','gold')}</div>`;
      act('restore',()=>onCopy(r));
      act('share',()=>onPublish(r));act('quickUse',()=>onUse(r));
      if(data.legacy)$('[data-hb=info]',reader).textContent='原版详情';
      box.onkeydown=e=>{if(!strip)return;if(e.key==='ArrowRight')strip.move(current+1);if(e.key==='ArrowLeft')strip.move(current-1);};
      if(strip)box.tabIndex=0;
    }).catch(error=>{
      if(request!==seq||!root.isConnected)return;
      recent.delete(r.id);
      $('.hb-view',reader).innerHTML='<span>无法预览</span>';
      bottom.innerHTML='<p role="alert">'+esc(error.message||'无法预览')+'</p><div class="hb-bar">'+button('retryLocal','重试','gold')+'</div>';
      act('retryLocal',()=>open(r));
    });
  }
  function filter(){
    watch.disconnect();
    const q=state.query.toLowerCase().trim();
    shown=templates.filter(r=>(state.kind==='全部'||tag(r)===state.kind)&&[r.name,r.category].join(' ').toLowerCase().includes(q));
    if(state.order==='name')shown.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
    if(state.order==='pages')shown.sort((a,b)=>b.pages-a.pages);
    $('[data-count]',root).textContent=String(shown.length);
    filters.forEach((t,i)=>$('[data-hb=kind'+i+']',root).classList.toggle('current',state.kind===t));
    entries.innerHTML=shown.map((r,i)=>`<button type="button" class="hb-item hb-file" data-pos="${i}" data-id="${r.id}">
      <div class="hb-mini" data-file="${r.id}"></div>
      <span><b>${esc(r.name)}</b><small>${esc(r.category)} · ${Number(r.pages)} 页</small><small>${esc(stamp(r.time))}保存</small></span>
      <span class="hb-file-arrow">›</span></button>`).join('');
    if(!shown.length){
      seq++;strip?.close();reader.innerHTML=`<div class="hb-empty">${icon('search')}<h3>没有匹配的模板</h3>${button('resetShelf','清除筛选')}</div>`;
      act('resetShelf',()=>{state.kind='全部';state.query='';query.value='';filter();});return;
    }
    for(const cell of $$('.hb-file',entries)){
      watch.observe($('.hb-mini',cell));
      const r=shown[+cell.dataset.pos];
      cell.onclick=()=>run(()=>selecting?onPublish(r):open(r),cell);
      if(!selecting)cell.ondblclick=()=>run(()=>onDetail(r));
    }
    run(()=>open(shown.find(r=>r.id===state.active)||shown[0]));
  }
  const query=$('[data-k=filterLocal]',root),order=$('[data-k=order]',root);
  order.value=state.order;
  query.oninput=()=>{state.query=query.value;filter();};
  order.onchange=()=>{state.order=order.value;filter();};
  filters.forEach((t,i)=>act('kind'+i,()=>{state.kind=t;filter();}));
  filter();
  return ()=>{seq++;watch.disconnect();strip?.close();recent.clear();};
}
