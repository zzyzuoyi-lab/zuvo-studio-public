import {$,S,openMenu,openSheet,esc,api,toast} from './core.js';
import {translate as tr} from './locale.js';

const recentKey='zuvo.recentProjects',starKey='zuvo.favoriteProjects';
function ids(key){
  try{const list=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(list)?list.filter(x=>typeof x==='string'):[];}catch{return [];}
}
function remember(k,list){try{localStorage.setItem(k,JSON.stringify(list))}catch{}}
export function openedProject(id){
  remember(recentKey,[id,...ids(recentKey).filter(x=>x!==id)].slice(0,200));
}
export function projectPicker(at,entries,commands){
  const head=document.createElement('div');
  head.className='project-find';
  head.innerHTML='<input type="search" placeholder="搜索文稿名称或编号" aria-label="搜索文稿名称或编号" autocomplete="off"><div><select aria-label="文稿排序"><option value="recent">最近打开</option><option value="title">按名称排序</option><option value="star">仅看收藏</option></select><span class="dim" role="status"></span></div>';
  const menu=openMenu([{node:head},...entries,'-',...commands],at,{className:'proj-menu project-picker'});
  const rows=document.createElement('div');
  rows.className='project-results';head.after(rows);
  const search=$('input',head),mode=$('select',head),counter=$('[role=status]',head);
  const recent=ids(recentKey),pins=new Set(ids(starKey));
  const rank=id=>recent.includes(id)?recent.indexOf(id):Infinity;
  const list=Array.from(menu.querySelectorAll('.menu-row'),(el,i)=>{
    const p=S.projects[i],pin=document.createElement('button');
    pin.className='project-pin';pin.type='button';
    pin.onclick=()=>{
      if(!pins.delete(p.id))pins.add(p.id);
      remember(starKey,[...pins]);filter();
      if(el.isConnected&&!el.hidden)pin.focus();else search.focus();
    };
    el.insertBefore(pin,el.lastElementChild);return {el,p,pin,label:entries[i].label};
  });
  const blank=document.createElement('div');blank.className='project-empty dim';blank.textContent=tr('没有符合条件的文稿');
  function filter(){
    const q=search.value.toLocaleLowerCase().trim().split(/\s+/);
    const sorted=list.slice().sort((a,b)=>{
      if(mode.value==='title')return a.label.localeCompare(b.label,'zh-Hans-CN',{numeric:true});
      return Number(pins.has(b.p.id))-Number(pins.has(a.p.id))||rank(a.p.id)-rank(b.p.id);
    });
    let count=0;
    for(const {el,p,pin,label} of sorted){
      const saved=pins.has(p.id);
      pin.textContent=saved?'★':'☆';pin.setAttribute('aria-pressed',String(saved));
      pin.title=tr(saved?'取消收藏':'收藏文稿');pin.setAttribute('aria-label',pin.title+' '+label);
      const text=(label+' '+p.id).toLocaleLowerCase();
      el.hidden=(mode.value==='star'&&!saved)||!q.every(x=>text.includes(x));
      rows.append(el);if(!el.hidden)count++;
    }
    counter.textContent=count+' / '+list.length;
    blank.hidden=!!count;rows.append(blank);rows.scrollTop=0;
  }
  search.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();e.stopPropagation();rows.querySelector('.menu-row:not([hidden]) .menu-item')?.click()}
  });
  search.oninput=filter;mode.onchange=filter;filter();
  search.focus({preventScroll:true});
}
export function confirmTrashClear(items,docName,refresh){
  let busy=false;
  const back=()=>{if(!busy){close();refresh()}return true;};
  const {host,close}=openSheet('<h2>清空最近删除？</h2><p>'+tr('以下文稿及项目内素材和历史记录将永久删除，无法还原。')+'</p>'+
    '<div class="trash-scroll purge-list" data-user>'+items.map(p=>'<div>'+esc(docName(p))+' <small>'+esc(p.id)+'</small></div>').join('')+'</div>'+
    '<p class="dim">外部关联文件将保留。</p><p class="field-err" role="alert"></p><div class="sheet-acts">'+
    '<button class="btn" data-cancel autofocus>取消</button><button class="btn project-trash" data-purge-all>'+
    tr('永久删除全部')+' ('+items.length+')</button></div>',{onEscape:back});
  const go=$('[data-purge-all]',host),cancel=$('[data-cancel]',host);
  cancel.onclick=back;
  go.onclick=async()=>{
    if(busy)return;
    busy=true;go.disabled=cancel.disabled=true;
    try{
      const result=await api('/projects/trash/purge-all',{method:'POST',headers:{'x-zppt-client':'studio'},body:JSON.stringify({
        permanent:true,records:items.map(({id,key})=>({id,key}))})});
      toast(result.failed?tr('部分文稿未删除，请刷新后重试。'):tr('已清空最近删除'),{kind:result.failed?'err':'ok'});
      if(go.isConnected&&host.classList.contains('on')){close();await refresh();}
    }catch(err){
      if(go.isConnected)$('.field-err',host).textContent=err.message;
      else toast(err.message,{kind:'err'});
      busy=false;cancel.disabled=false;
    }
  };
}
