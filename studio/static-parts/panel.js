import {S, $, $$, esc, toast, uid, curSlide, slideIndex,api} from '../core.js';
import {applyAnimation,animationNode,schedule} from '../motion.js';
import {movementName} from './choreography.js';
import {gotoSlide,select} from '../actions.js';
import {series,slots} from './landscape.js';
import {imageFiles,mediaLayers} from './media.js';
import {parts,buildPart,families} from './kit.js';
import {sets,assemble,exhibit} from './sets.js';
import {fromPage,pageList} from './atlas.js';
import {observations} from './notes.js';
import {relation} from './relations.js';
import {fit,place,ink,staticInsertPrefix} from './draw.js';

let data;
const getPages=()=>data??=fetch('/studio/static-parts/atlas.json').then(async r=>{
 if(!r.ok)throw Error('逐页索引读取失败');
 return pageList(await r.json());
}).catch(e=>{data=null;throw e;});
const themes=['原色','青绿','暖橙'];
const category=record=>{
 if(record.competition)return '竞赛编排';
 if(record.series)return record.series;
 const text=record.name;
 if(/环图|数据|指标|数量|数字|读数|图表|占比|对读|漏斗|测算|地图|分区|柱|对照内容/.test(text))return '数据';
 if(/进度|落点|时序|编号|时刻|路线|流程|阶段|胶片|路径|串起|年表|标时|次序/.test(text))return '流程';
 if(/文件|纸|书|票|资料|陈列|台面|落脚|样本|勾选|证据|叠台|侧注/.test(text))return '陈列';
 if(/圆|环|汇入|中心|弧|交集|夹住|联结|方向|引线|节点/.test(text))return '关系';
 return '图文';
};
const caseTopic=entry=>entry.items?.find(([key])=>['part-case-title','part-line-title','part-prefix'].includes(key))?.[1].title;
const rowCode=(deck,page)=>String(deck).padStart(3,'0')+'.'+String(page).padStart(2,'0');
const list=Object.values(parts),groups=Object.values(sets);
function recolour(page,tone,landscape){
 if(!tone)return page;
 const copy=structuredClone(page);
 if(landscape){
  const cool=tone===1;
  copy.background=cool?'EEF5EC':'FFF1DA';
  for(const el of copy.elements){
   if(['window','distance','shore','plane'].includes(el.role))
     el.duotone=cool?['103D45','E8EECF']:['492D22','FFE6B6'];
   if(el.textFill?.type==='picture')el.textFill.duotone=cool?['073644','8BC3B0']:['582213','E59852'];
   if(el.role==='backing')el.color=cool?'BAD3C9':'E4BF9D';
   else if(el.type==='text'&&!el.textFill)el.color=cool?'164942':'913A1D';
   if(el.role==='rule')el.fill=cool?'438A79':'B15C32';
   if(el.role==='sky'||el.role==='sun'){
     const colors=el.role==='sky'?(cool?['104853','397A78','9AD6BE','F4EBBD']:['8C2D23','D86032','FFC057','FFE0A2']):
       (cool?['AF451F','E7863E','FFD575']:['95131B','C93614','F5821D']);
     el.fill.stops.forEach((stop,i)=>stop.color=colors[i]);
   }
  }
  return copy;
 }
 function rgb(col){
  if(!/^[a-f0-9]{6}$/i.test(col))return col;
  const [r,g,b]=col.match(/../g).map(z=>parseInt(z,16)),low=Math.min(r,g,b),high=Math.max(r,g,b);
  if(high-low<21||b<r||b<g*.83)return col;
  const luma=.299*r+.587*g+.114*b,amp=(high-low)*.91;
  const mix=tone===1?[0,1,.72]:[1,.53,.045];
  const center=mix[0]*.299+mix[1]*.587+mix[2]*.114;
  return mix.map(z=>Math.max(0,Math.min(255,Math.round(luma+(z-center)*amp))).toString(16).padStart(2,'0')).join('').toUpperCase();
 }
 function paint(obj){
  for(const [k,v]of Object.entries(obj)){
   if(v&&typeof v==='object')paint(v);
   else if(['color','fill','lineColor','background','textFill'].includes(k))obj[k]=rgb(v);
  }
 }
 paint(copy);return copy;
}
async function insert(page,newSlide,label,close,button,local){
 const project=S.projectId,store=S.store;
 const after=S.slideId,slide=newSlide?uid('s'):after;
 if(!S.store||!slide||(!newSlide&&!curSlide()))return;
 const srcs=[...new Set(mediaLayers(page.elements).map(e=>e.src))];
 const files=new Map();
 for(const src of srcs){
   const picked=local.get(src);
   if(!picked&&!imageFiles.has(src))throw Error('该图片不在内置素材清单中。');
   const blob=picked?.file||await api('/showcase/'+src);
   if(store!==S.store||after!==S.slideId||!button.isConnected)return;
   const saved=await api('/projects/'+encodeURIComponent(project)+'/assets?name='+encodeURIComponent(picked?src.slice(7):src),{method:'POST',headers:{'content-type':'application/octet-stream'},body:blob});
   files.set(src,saved.src);
 }
 if(store!==S.store||after!==S.slideId||!button.isConnected)return;
 const prefix=uid('v'),names=new Map(),ids=[];
 const ops=page.elements.map((e,i)=>{
  const id=prefix+'e'+i;ids.push(id);
  if(e.textFill?.type==='picture')e={...e,textFill:{...e.textFill,src:files.get(e.textFill.src)}};
  if(!names.has(e.group))names.set(e.group,prefix+'g'+names.size);
  return {op:'add_element',slide_id:slide,element:{...e,...(e.src?{src:files.get(e.src)}:{}),id,group:names.get(e.group)}};
 });
 if(!ops.length||ops.length>498){toast('对象数量超出了页面上限',{kind:'err'});return;}
 if(newSlide)ops.unshift({op:'add_slide',slide_id:slide,index:slideIndex()+1,title:label,background:page.background});
 S.store.commit(ops,staticInsertPrefix+label);
 if(newSlide)gotoSlide(slide);else select(ids);
 close();
}
function specimen(item,mode,tone,full,opts={}){
 let elements,background=item.bg||'10243B';
 if(item.key){
  elements=fromPage(item,'part',{copy:false},full);
  if(mode==='card'&&!full){
    const scale=fit(elements,1280,720,96);elements=place(elements,'bit',scale.x,scale.y,scale.k);
  }
 }else if(mode==='card'||mode==='page')return recolour(exhibit(item,opts),tone,item.series);
 else if(item.items)elements=assemble(item.kind,'unit',opts).elements;
 else {
  const b=curSlide()?.background;
  const font=typeof b==='string'?ink(b):undefined;
  const props=font&&!item.light?{ink:font}: {};
  elements=buildPart(item.kind,'element',{...props,...opts});
 }
 return recolour({id:'example',background,elements},tone,item.series);
}
const chip=(attr,id,name,active)=>`<button type="button" ${attr}="${esc(String(id))}" aria-pressed="${active}">${esc(name)}</button>`;
const surface={theme:{fontFace:'Microsoft YaHei',colors:{text:'F3F7FC',background:'0C1E37'}}};
export function staticView({filters,body,search,observer,pageIn,close,active}){
 let sizing,mode='mix',family='',deck=1,range=0,samples=[],opened,items=[],offset=0,revision=0;
 // Keep replacement files private to this preview until Insert is pressed.
 const local=new Map();
 function clearLocal(){
  for(const item of local.values())URL.revokeObjectURL(item.url);
  local.clear();
 }
 const mount=(box,page)=>{
  pageIn(box,page,surface,local);
  if(box.firstChild&&box.clientWidth)box.firstChild.style.transform='scale('+box.clientWidth/1280+')';
 };
 const inMain=()=>!opened;
 const hasPage=()=>!!curSlide();
 const renderRow=el=>{
   const entry=items[Number(el.dataset.part)];
   if(!entry)return;
   const box=$('.lib-art',el);
   if(entry.method==='仅底图'){box.textContent='整页图像，未提取';return;}
   try{mount(box,specimen(entry,'card',0,!!entry.key));}
   catch{box.textContent='该页没有可用的布局对象';}
 };
 const lazy=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){
  lazy.unobserve(e.target);if(active()&&inMain()&&e.target.isConnected)renderRow(e.target);
 }},{root:body,rootMargin:'140px'});
 function reset(){clearLocal();sizing?.disconnect();observer.disconnect();lazy.disconnect();body.scrollTop=0;body.replaceChildren();filters.replaceChildren();}
 function leave(){clearLocal();sizing?.disconnect();opened=null;lazy.disconnect();++revision;search.parentElement.hidden=false;body.classList.remove('static-body');}
 function home(){
  const last=opened;opened=null;draw();body.scrollTop=offset;
  if(last)$('[data-part="'+items.indexOf(last)+'"]',body)?.focus({preventScroll:true});
 }
 function draw(){
  if(!active())return;
  reset();body.classList.add('static-body');search.parentElement.hidden=false;
  search.placeholder=mode==='pages'?'搜索技法或编号，如 063.02':'搜索组件、组合或来源';
  let q=search.value.trim().toLowerCase();
  const tabs=[['mix','组合技法 '+groups.length],['part','独立组件 '+list.length],['pages','逐页索引']];
  filters.innerHTML='<div class="anim-cats">'+tabs.map(([v,t])=>chip('data-mode',v,t,mode===v)).join('')+'</div>';
  $$('[data-mode]',filters).forEach(b=>b.onclick=()=>{mode=b.dataset.mode;family='';range=0;search.value='';draw();});
  if(mode==='pages'&&!samples.length){
    body.textContent='正在读取版式索引…';const rev=++revision;
    getPages().then(rows=>{samples=rows;if(active()&&!opened&&revision===rev)draw();}).catch(e=>{if(active()&&revision===rev)body.textContent=e.message;});
    return;
  }
  if(mode==='mix'){
   filters.insertAdjacentHTML('beforeend','<div class="anim-cats static-types">'+['',series,'竞赛编排','图文','陈列','流程','数据','关系'].map(v=>chip('data-case-filter',v,v||'全部',family===v)).join('')+'</div>');
   $$('[data-case-filter]',filters).forEach(b=>b.onclick=()=>{family=b.dataset.caseFilter;range=0;draw();});
  }
  if(mode==='part'){
   filters.insertAdjacentHTML('beforeend','<div class="anim-cats static-types">'+['',...families].map(v=>chip('data-kind',v,v||'全部',v===family)).join('')+'</div>');
   $$('[data-kind]',filters).forEach(b=>b.onclick=()=>{family=b.dataset.kind;range=0;draw();});
  }
  if(mode==='pages'){
    const counts=new Map();for(const entry of samples)counts.set(entry.deck,(counts.get(entry.deck)||0)+1);
    filters.insertAdjacentHTML('beforeend','<select data-decks aria-label="原稿编号"><option value="0">全部稿件</option>'+[...counts].map(([k,n])=>`<option value="${k}" ${deck===k?'selected':''}>稿件 ${String(k).padStart(3,'0')} · ${n} 页</option>`).join('')+'</select>');
    $('[data-decks]',filters).onchange=e=>{deck=Number(e.target.value);range=0;search.value='';draw();};
  }
  const lib=mode==='pages'?samples:mode==='part'?list:groups;
  items=lib.filter(e=>{
   if(mode==='pages'&&deck&&!q&&e.deck!==deck)return false;
   if(mode==='part'&&family&&e.family!==family)return false;
   if(mode==='mix'&&family&&category(e)!==family)return false;
   const related=e.items?.map(([k])=>parts[k]?.name).join(' ')||'';
   return [e.key,e.source,e.kind,e.name,e.usage,e.family,e.method,e.competition?'竞赛 答辩 开场 游线 竞赛编排':'',e.series?'古风 取景与题字 鹤归汀洲':'',related,caseTopic(e),...(e.items||[]).flatMap(([,d])=>[d.title,d.line])].join(' ').toLowerCase().includes(q);
  });
  const limit=24;
  if(range>=items.length)range=0;
  filters.insertAdjacentHTML('beforeend',`<span class="lib-count">${items.length} ${mode==='pages'?'页':'项'}</span>`);
  if(items.length>limit){
   filters.insertAdjacentHTML('beforeend',`<div class="part-pages"><button data-paging="-1" ${range?'':'disabled'}>上一组</button> ${1+range/limit} / ${Math.ceil(items.length/limit)} <button data-paging="1" ${range+limit>=items.length?'disabled':''}>下一组</button></div>`);
   $$('[data-paging]',filters).forEach(b=>b.onclick=()=>{range+=Number(b.dataset.paging)*limit;draw();});
  }
  if(mode==='pages'){
    if(deck&&!q){
     const [page,key,why]=observations[deck-1],linked=sets[key];
     body.insertAdjacentHTML('beforeend','<div class="source-reading"><span><b>第 '+page+' 页观察</b>　'+esc(why)+'</span><button class="btn" data-example>查看相关案例　›</button></div>');
     $('[data-example]',body).onclick=()=>{mode='mix';family='';items=groups;offset=0;range=Math.floor(items.indexOf(linked)/limit)*limit;details(linked);};
    }
    body.insertAdjacentHTML('beforeend','<p class="part-note">下面是版式草图。短线代表文字，色块代表图片，复杂轮廓经过简化。可跨稿件搜索编号。</p>');
  }
  const grid=document.createElement('div');grid.className='lib-grid';body.append(grid);
  if(!items.length)grid.innerHTML='<p class="dim">暂无匹配结果，试试换一个关键词。</p>';
  items.slice(range,range+limit).forEach((e,j)=>{
    const b=document.createElement('button');b.className='lib-card';b.dataset.part=range+j;
   if(e.kind)b.dataset.recipe=e.kind;
    b.innerHTML=`<div class="lib-art"></div><div class="lib-cap"><b>${esc(e.name)}</b><span>${esc(e.method||(e.items?category(e):e.family))}</span><small>${esc(e.key||e.source)}</small></div>`;
    if(e.method==='仅底图')b.disabled=true;
    b.onclick=()=>{offset=body.scrollTop;details(e);};
    grid.append(b);lazy.observe(b);
  });
 }
 function details(entry){
  reset();opened=entry;search.parentElement.hidden=true;
  const k=items.indexOf(entry),source=entry.key||entry.source;
  const unverified=!!entry.key;
  const studyRefs=entry.items?observations.flatMap(([page,name],j)=>entry.kind===name?[rowCode(j+1,page)]:[]):[];
  let tone=0,full=unverified,opts={},compare=false;
  const linked=entry.items?[...new Set(entry.items.map(([key])=>key))].map(key=>parts[key]).filter(Boolean):groups.filter(x=>x.items.some(([key])=>key===entry.kind));
  let desc=entry.usage||`${relation(entry)} 检出对象 ${entry.count} 个，图片 ${entry.pictures} 个，渐变填充 ${entry.gradients} 个，倒影 ${entry.reflections} 个。${entry.largest?'可读到的最大字号为 '+entry.largest+' 磅。':''}图像与文字均由简图代替。`;
  filters.innerHTML=`<button class="btn" data-home>‹　返回列表</button><b>${esc(entry.name)}</b><div class="anim-cats">${themes.map((name,i)=>chip('data-tone',i,name,i===0)).join('')}</div>
   ${unverified?'<button class="btn" data-switch>查看局部组合</button>':''}
   <div class="lib-nav"><button class="btn" data-left ${k<=0?'disabled':''}>‹</button><span>${Math.max(1,k+1)} / ${items.length}</span><button class="btn" data-right ${k<0||k>=items.length-1?'disabled':''}>›</button></div>`;
  body.innerHTML=`<section class="static-detail"><div class="part-view"><div class="lib-art"></div></div>
  <div class="part-info"><div class="part-main"><div class="part-kicker">${esc(unverified?'自动提取 · '+entry.method:entry.family)}　/　${esc(source)}　<span data-size></span></div>
  <p>${esc(desc)}</p><div class="part-links"></div><div class="part-input"></div></div>
  <aside><button class="btn primary" data-use-part ${hasPage()?'':'disabled'}>${entry.items?'插入整组':entry.key?'插入局部组合':'插入组件'}</button><button class="btn" data-use-page>${entry.key?'插入版式草图':'插入示例页'}</button></aside></div></section>`;
  if(studyRefs.length){
   const tip=$('.part-kicker',body);tip.title='相近原稿位置 '+studyRefs.join('、');
  }
  const preview=$('.lib-art',body);
  const frame=preview.parentElement;
  function size(){
   preview.style.width=Math.max(1,Math.min(frame.clientWidth,frame.clientHeight*1280/720))+'px';
   preview.style.height=(parseFloat(preview.style.width)*720/1280)+'px';
  }
  sizing?.disconnect();
  sizing=new ResizeObserver(size);sizing.observe(frame);size();
  const show=()=>{
    try{
     const page=specimen(entry,'card',tone,full,{...opts,compare});
     mount(preview,page);
     if(opts.animate&&!compare){
       const items=new Map();
       for(const group of schedule(page))for(const fx of group.items)for(const id of fx.members||[fx.id]){
         const node=animationNode(preview,id,fx);
         if(!node)continue;
         if(!items.has(node))items.set(node,[]);
         items.get(node).push(fx);
       }
       for(const [node,fx] of items)applyAnimation(node,fx);
     }
     $('[data-size]',body).textContent=page.elements.filter(e=>e.group!=='underlay').length+' 个对象';
     $('[data-use-part]',body).disabled=compare||!hasPage();$('[data-use-page]',body).disabled=compare;
     const error=$('[data-error]',body);if(error)error.textContent='';
    }catch(e){const error=$('[data-error]',body);if(error)error.textContent=e.message;else toast(e.message,{kind:'err'});$('[data-use-part]',body).disabled=$('[data-use-page]',body).disabled=true;}
  };
  if(entry.items&&!entry.competition){
    const aside=$('.part-info aside',body);
    const option=document.createElement('button');
    option.className='btn';option.type='button';option.dataset.animate='';
    const play=document.createElement('button');
    play.className='btn';play.type='button';play.textContent='重播';play.hidden=true;
    const label=()=>{
      option.textContent=(opts.animate?'✓ 带动画 · ':'试播 · ')+movementName(entry.kind);
      option.setAttribute('aria-pressed',String(!!opts.animate));play.hidden=!opts.animate;
      $('[data-use-page]',body).textContent=opts.animate?'插入动画页':'插入示例页';
    };
    option.onclick=()=>{opts.animate=!opts.animate;label();show();};
    play.onclick=show;aside.prepend(option,play);label();
  }
  if(entry.series&&entry.items){
    const inputs=$('.part-input',body);
    const field=(key,label,value,length)=>value?'<label>'+label+' <input class="landscape-field" data-edit="'+key+'" maxlength="'+length+'" value="'+esc(value)+'"></label>':'';
    inputs.innerHTML=field('title','四字题名',entry.heading,4)+field('value','衬字',entry.word,entry.source==='G01'?18:14)+
      '<button type="button" class="btn sm" data-contrast aria-pressed="false">对照 · '+esc(entry.compare)+'</button><span data-error></span>';
    const toggle=$('[data-contrast]',inputs);
    const setCompare=on=>{
      compare=on;toggle.setAttribute('aria-pressed',String(on));
      toggle.textContent=on?'返回成稿':'对照 · '+entry.compare;
      show();
    };
    toggle.onclick=()=>setCompare(!compare);
    inputs.oninput=e=>{
      if(!e.target.dataset.edit||e.isComposing)return;
      opts[e.target.dataset.edit]=e.target.value;
      setCompare(false);
    };
    inputs.oncompositionend=e=>{opts[e.target.dataset.edit]=e.target.value;setCompare(false);};
  }
  if(entry.competition){
    const row=$('.part-input',body);
    const create=(key,label,max,value)=>{
      const f=document.createElement('input'),wrapper=document.createElement('label');
      f.className='landscape-field';f.maxLength=max;f.value=value;f.dataset.edit=key;
      wrapper.append(label+' ',f);row.append(wrapper);
      f.oninput=()=>{opts[key]=f.value;show();};
    };
    if(entry.items||entry.kind==='part-gold-inscription'){
      create('title','题名',6,'湖山');create('keyword','落印',2,'江南');create('line','副题',15,'湖光山色入画来');
    }
    if(entry.items||entry.kind==='part-route-thread'){
      const f=document.createElement('input');f.value='山门 / 湖心 / 古渡';f.className='landscape-field';f.setAttribute('aria-label','游线地名');
      f.oninput=()=>{opts.labels=f.value.split(/[/／]/);show();};row.append('游线',f);
    }
    if(entry.items||entry.kind==='part-horizon'){
      const frame=document.createElement('label');frame.innerHTML='<input type="checkbox">金线弧窗';
      row.append(frame);frame.firstChild.onchange=()=>{opts.window=frame.firstChild.checked;show();};
    }
    const anim=document.createElement('label');anim.innerHTML='<input type="checkbox" checked>分层动画';
    row.append(anim);opts.animate=true;
    anim.firstChild.onchange=()=>{opts.animate=anim.firstChild.checked;show();};
    const error=document.createElement('span');error.dataset.error='';row.append(error);
  }
  if(entry.pictures?.length){
    const row=$('.part-input',body);
    for(const key of entry.pictures){
      const button=document.createElement('button'),input=document.createElement('input');
      button.type='button';button.className='btn sm';button.textContent='换'+slots[key];
      input.type='file';input.accept='image/png,image/jpeg';input.hidden=true;input.dataset.picture=key;
      button.onclick=()=>input.click();
      input.onchange=async()=>{
        const file=input.files?.[0];
        if(!file)return;
        input.value='';
        if(!['image/png','image/jpeg'].includes(file.type)||file.size>20*1024*1024)
          return toast('请选择不超过 20 MB 的 PNG 或 JPG。',{kind:'err'});
        const url=URL.createObjectURL(file);
        try{
          const img=new Image();img.src=url;await img.decode();
          if(!button.isConnected){URL.revokeObjectURL(url);return;}
        }catch{
          URL.revokeObjectURL(url);toast('无法打开图片，请换一张。',{kind:'err'});return;
        }
        const src='assets/'+key+(file.type==='image/png'?'.png':'.jpg');
        const old=local.get(opts[key]);
        if(old){URL.revokeObjectURL(old.url);local.delete(opts[key]);}
        local.set(src,{file,url});opts[key]=src;
        button.textContent='重选'+slots[key];restore.hidden=false;show();
      };
      row.append(button,input);
    }
    const restore=document.createElement('button');
    restore.className='btn sm';restore.textContent='还原配图';restore.hidden=true;
    restore.onclick=()=>{
      clearLocal();
      for(const key of entry.pictures){
        delete opts[key];row.querySelector('[data-picture="'+key+'"]').previousElementSibling.textContent='换'+slots[key];
      }
      restore.hidden=true;show();
    };
    row.append(restore);
  }
  if(entry.kind==='part-pie'||entry.kind==='part-column'){
    const inputs=$('.part-input',body);
    inputs.innerHTML='数值　'+(entry.kind==='part-pie'?[48,32,20]:[28,54,41]).map((n,j)=>`<input type="number" min="1" aria-label="第${j+1}项数值" value="${n}">`).join('')+'<span data-error></span>';
    inputs.oninput=()=>{opts.values=$$('input',inputs).map(f=>Number(f.value));show();};
  }
  if(linked.length){
   const box=$('.part-links',body);
   box.textContent=entry.items?'可拆分　':'用于　';
   for(const item of linked){const b=document.createElement('button');b.textContent=item.name;b.onclick=()=>{mode=item.items?'mix':'part';family='';search.value='';items=item.items?groups:list;offset=0;range=Math.floor(items.indexOf(item)/24)*24;details(item);};box.append(b);}
  }
  $('[data-home]',filters).onclick=home;
  $('[data-left]',filters).onclick=()=>step(-1);$('[data-right]',filters).onclick=()=>step(1);
  $$('[data-tone]',filters).forEach(b=>b.onclick=()=>{tone=+b.dataset.tone;$$('[data-tone]',filters).forEach(t=>t.setAttribute('aria-pressed',String(b===t)));show();});
  if(unverified)$('[data-switch]',filters).onclick=e=>{full=!full;e.currentTarget.textContent=full?'查看局部组合':'查看原页布局';show();};
  for(const type of ['page','part'])$('[data-use-'+type+']',body).onclick=async event=>{
   const button=event.currentTarget;button.disabled=true;
   try{await insert(specimen(entry,type,tone,type==='page'&&unverified,opts),type==='page',entry.name,close,button,new Map(local));}
   catch(e){toast(e.message,{kind:'err'});}finally{button.disabled=false;}
  };
  show();
 }
 function step(delta){
   let i=items.indexOf(opened)+delta;
   while(items[i]?.method==='仅底图')i+=delta;
   if(items[i]){range=Math.floor(i/24)*24;details(items[i]);}
 }
 function key(k){
  if(!opened)return false;
  if(k==='Escape')home();else if(k==='ArrowLeft')step(-1);else if(k==='ArrowRight')step(1);else return false;
  return true;
 }
 return {draw,leave,key,search:()=>{range=0;draw();}};
}
