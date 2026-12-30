import {askStudio} from './notice.js';
// Design Hub lives inside the Studio sheet. Credentials stay in memory for
// this tab. All package content is rendered as data through Studio's renderer.
import { $, $$, S, api, esc, TOKEN, openSheet, toast, view, slideIndex, assetUrl } from './core.js';
import { renderSlide } from './render.js';
import { exportName } from './export-names.js';
import { saveDownload } from './save.js';
import { makeCover } from './hub-cover.js';
import { kitLabels,kitLibraries } from './kit-links.js';
import { compose } from './hub-compose.js';
import { libraryView,makeStrip } from './hub-library.js';
import { renderMembers } from './hub-members.js';
import { readPreview,readyForReview } from './hub-preview.js';
import { gallery,quickActions,icon } from './hub-gallery.js';

let login, activeTask;
const hub=(path,opts)=>api('/templates/'+path,opts);
const post=(path,data={},headers={})=>hub(path,{method:'POST',body:JSON.stringify(data),headers});
const community=(name,data)=>post('community/'+name,data,login?{'x-hub-session':login.session}:{});
const kb=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.ceil(n/1024).toLocaleString('zh-CN')+' KB';
const titleOf={deck:'整份文稿',pages:'选定页面',component:'组件',technique:'动画技法'};
const roleOf={text:'文本',number:'数字',image:'图片'};
const actions={page:'建立画布',place:'放置对象',animate:'绑定动画',transition:'设置转场',style:'样式',move:'位置',theme:'主题',motion:'动效'};
const planLabels={applicable:'适合',avoid:'限制',principle:'设计原理',variation:'变化策略',author:'作者说明'};
const readFile=file=>new Promise((resolve,reject)=>{
  if(file.size>8*1024*1024)return reject(Error('请使用小于 8 MiB 的图片'));
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('无法读取图片'));reader.readAsDataURL(file);
});
const options=(rows,value)=>rows.map(([v,k])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(k)}</option>`).join('');
const button=(act,name,style='')=>`<button type="button" class="hb-btn ${style}" data-hb="${act}">${name}</button>`;
const area=(k,name,value='',max=450)=>`<label>${name}<textarea data-k="${k}" rows="2" maxlength="${max}">${esc(value)}</textarea></label>`;
const field=(k,label,value='',more='')=>`<label>${label}<input data-k="${k}" value="${esc(value)}" ${more}></label>`;
const tick=(key,name,on=false,disabled=false)=>`<label class="hb-tick"><input type="checkbox" data-k="${key}" ${on?'checked':''} ${disabled?'disabled':''}><span>${name}</span></label>`;
const art=(id,n,start=1)=>`<iframe class="hb-film" title="模板放映" src="/present?template=${encodeURIComponent(id)}&amp;preview=1&amp;slide=${Number(start)}&amp;to=${Number(n)}"></iframe>`;
const stats=r=>`<div class="hb-metrics"><span><b>${r.calls??'未知'}</b>模型调用</span><span><b>${r.hit?1:r.cache_hits||0}</b>缓存命中</span><span><b>${r.ms} ms</b>耗时</span></div>`;
const bars=(h)=>`<div class="hb-bar">${h}</div>`;
const studioAsset=(id,src)=>'/api/templates/local/'+id+'/'+src+'?token='+encodeURIComponent(TOKEN);
const cloudTabs=[['featured','精选'],['popular','热门'],['latest','最新'],['stars','我的收藏'],['mine','我的发布']];
const localRoute=id=>'local/'+id;
const stateName={pending:'待审核',rejected:'已退回',published:'已上架'};
const statusOf=r=>r.hidden?'已隐藏':r.withdrawn?'已撤回':stateName[r.status]||'';
const coverImage=(src,alt)=>`<img class="hb-jpeg" src="${esc(src)}" alt="${esc(alt)}">`;
const likes=r=>(r.liked?'♥ 已赞':'♡ 点赞')+'　'+Number(r.likes||0);


export function openHub({onUse,library,initial={}}){
  let screen=0,filter='featured',query='',cat='',page=1,mode='local',draft,config,fromBuilder=false,tour=0;
  let timer,observer,visibility,dispose;
  const shelf={kind:'全部',order:'new',query:'',active:null};
  const {host,close}=openSheet(`<div class="hub">
    <header class="hb-top">
      <div class="hb-mark"><svg viewBox="0 0 26 26" width="27" height="27" aria-hidden="true"><path fill="#f3bd68" d="M2 3h21v5L10 19h14v4H2v-5L15 7H2z"/><path fill="#fff" d="M2 10h8L2 16zM24 16h-8l8-6z"/></svg>Design Hub</div>
      <nav>${button('local','本地模板')}${button('cloud','设计社区')}</nav>
      <div class="hb-right">${button('tutorial','使用教程','plain')}${button('library','设计库','plain')}<button type="button" data-close aria-label="关闭设计社区">×</button></div>
    </header><div class="hb-error" role="alert" hidden></div><section class="hb-content"></section>
  </div>`,{onClose(){cleanup();host.replaceChildren();}});
  $('.sheet-card',host).classList.add('hub-sheet');
  const root=$('.hub',host),body=$('.hb-content',root),err=$('.hb-error',root);
  const el=k=>$('[data-k="'+k+'"]',body);
  const val=k=>el(k)?.value.trim()||'';
  const on=k=>!!el(k)?.checked;
  function cleanup(){screen++;clearTimeout(timer);observer?.disconnect();visibility?.disconnect();dispose?.();dispose=null;}
  function render(html){
    cleanup();
    err.hidden=true;body.innerHTML=html;body.scrollTop=0;
    body.classList.toggle('has-gallery',!!$('.hb-gallery',body));
    body.classList.toggle('has-shelf',!!$('.hb-shelf',body));
    $$('nav button',root).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hb===mode)));
    const stamp=screen;
    observer=new ResizeObserver(cols=>cols.forEach(({target,contentRect})=>{
      const scene=$('.zp-stage',target);if(scene)scene.style.transform='scale('+contentRect.width/1280+')';
    }));
    visibility=new IntersectionObserver(rows=>{
      for(const row of rows)if(row.isIntersecting){
        const tile=row.target;visibility.unobserve(tile);
        const id=tile.dataset.local;
        if(id)hub(localRoute(id)+'/preview').then(doc=>{if(screen===stamp)draw(tile,doc,s=>studioAsset(id,s));}).catch(()=>tile.textContent='预览不可用');
      }
    },{root:body});
    $$('[data-local]',body).forEach(tile=>visibility.observe(tile));
  }
  function draw(box,doc,resolve,i=0){
    if(!box||!doc?.slides[i])return;
    const stage=renderSlide(doc.slides[i],doc.theme,{assetUrl:resolve});
    box.replaceChildren(stage);observer.observe(box);
    stage.style.transform='scale('+box.clientWidth/1280+')';
  }
  function message(e){
    if(!root.isConnected)return;
    err.textContent=e.message||String(e);err.hidden=false;
  }
  async function run(fn,btn){
    if(btn?.disabled)return;
    if(btn)btn.disabled=true;
    err.hidden=true;
    try{await fn();}catch(e){
      if(e.info?.code==='HUB_AUTH'&&root.isConnected){
        login=null;filter='featured';query=cat='';page=1;await signIn(cloud);
      }
      message(e);
    }finally{if(btn)btn.disabled=false;}
  }
  const act=(name,fn)=>{const b=$('[data-hb="'+name+'"]',body);if(b)b.onclick=()=>run(fn,b);};
  function grid(title,sub,items,controls){
    return `<div class="hb-heading"><div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>${bars(controls)}</div>${items}`;
  }
  function dual(title,back,preview,controls,content,foot=''){
    render(`<div class="hb-headline">${button('back','‹　返回','plain')}<h2>${esc(title)}</h2>${bars(controls)}</div>
      <div class="hb-dual"><div class="hb-work"><div class="hb-view">${preview}</div>${foot}</div>
      <div class="hb-controls">${content}</div></div>`);
    act('back',back);
  }
  function cards(rows,remote=false){
    const single=remote&&rows.length===1;
    return `<div class="hb-grid${single?' hb-solo':''}">${rows.map((r,i)=>{
      const pilot=remote&&login?.pilot;
      const sub=remote?esc(r.author)+'　·　v'+Number(r.version)+(statusOf(r)?'　·　'+esc(statusOf(r)):''):
        esc(r.category)+'　·　'+(r.installed?'已安装配方':r.origin==='community'?'社区下载':'本地草稿');
      const metric=pilot?((r.liked?'♥ ':'♡ ')+Number(r.likes)+(r.starred?'　★':'')):
        remote?(r.starred?'★ ':'☆ ')+Number(r.stars):Number(r.pages)+' 页';
      const quick=pilot&&r.status==='published'&&!r.hidden;
      return `<article class="hb-card"><button class="hb-item" data-pos="${i}" type="button">
        <div class="hb-cover" ${remote?'':'data-local="'+esc(r.id)+'"'}>${remote?fallback(r):''}</div>
        <div class="hb-card-copy">${single?`<div class="hb-kicker">${esc(r.category)}　/　${esc(titleOf[r.scope]||'演示模板')}</div>`:''}
        <div class="hb-sub"><b title="${esc(r.name)}">${esc(r.name)}</b><span>${pilot?Number(r.pages)+' 页':metric}</span></div>
        <p>${sub}${pilot&&r.ai?'　·　AI':''}</p>
        ${single?`<small>${kb(r.bytes)}　·　${esc(String(r.at||'').slice(0,10))}</small><div class="hb-see">查看详情　↗</div>`:''}</div></button>
        ${quick?quickActions(r,i):''}</article>`;
    }).join('')}</div>`;
  }
  function fallback(r){
    return `<div class="hb-artwork"><span>${esc(r.category)}</span><b>${esc(r.name)}</b><small>${esc(r.author)}　/　V${Number(r.version)}</small></div>`;
  }
  async function local(selectForPublish=false){
    mode='local';fromBuilder=false;
    const selecting=selectForPublish===true;
    const stamp=screen;
    const {templates}=await hub('local');if(stamp!==screen)return;
    const detail=r=>hub(localRoute(r.id));
    const pick=async d=>{
      shelf.active=d.id;shelf.kind='全部';shelf.query='';
      if(selecting)return publish(d);
      showLocal(d);
    };
    dispose=libraryView({body,templates,selecting,button,act,render,run,draw,kb,state:shelf,
      fetchScene:r=>hub(localRoute(r.id)+'/browse'),resolveAsset:studioAsset,
      onDetail:async r=>showLocal(await detail(r)),onUse:async r=>use(await detail(r)),onPublish:publish,
      onRemove:async (r,next)=>{
        const current=screen;
        await post(localRoute(r.id)+'/remove',{confirm:r.id,time:r.time},{'x-zppt-client':'studio'});
        if(body.isConnected&&current===screen){shelf.active=next;await local();}
        toast('已删除本地模板「'+r.name+'」');
      },
      onCopy:async r=>pick(await post(localRoute(r.id)+'/organize')),
      onExport:async r=>saveDownload(exportName(r.name,'ztemplate'),await hub(localRoute(r.id)+'/download')),
      onImport:async file=>pick(await hub('import',{method:'POST',headers:{'content-type':'application/octet-stream'},body:file})),
      onBuild:begin,onTour:beginTour,onCloud:cloud,resume:activeTask?()=>watch(activeTask):null});
  }
  function beginTour(){tour=1;mode='local';begin();}
  function coach(step,text){
    if(tour) return `<div class="hb-coach"><strong>跟着做　${step} / 4</strong>${esc(text)}</div>`;
    return '';
  }
  async function begin(rebuild=null){
    await S.store?.settle();
    const doc=view();
    if(!doc?.slides.length)throw Error('请先在文稿中创建一页。');
    config={project:S.projectId,revision:doc.revision,name:'我的模板',category:'通用',scope:'pages',slides:[S.slideId],elements:[...S.selection],licenses:{},fields:{}};
    if(rebuild?.manifest)Object.assign(config,{name:rebuild.name,category:rebuild.category,scope:rebuild.scope==='deck'?'deck':'pages'});
    builder();
  }
  function builder(){
    const doc=view();
    let current=Math.max(0,doc.slides.findIndex(s=>config.slides.includes(s.id)));
    const selected=new Set(config.slides),objects=new Set(config.elements);
    const steps='<div class="hb-steps"><strong>01 选择范围</strong><i></i><span>02 模板内容</span><i></i><span>03 发布</span></div>';
    dual('制作模板',local,'',steps,`<div class="hb-range-main">
      ${coach(1,'从整份文稿或需要的页面开始。')}
      <h3>选择范围</h3>
      <div class="hb-scope-pick">${Object.entries(titleOf).map(([key,label])=>
        button('scope-'+key,icon(key)+'<span>'+esc(label)+'</span>','plain')).join('')}</div>
      <select aria-label="提取范围" hidden data-k="scope">${options(Object.entries(titleOf),config.scope)}</select>
      <div id="hbPages" class="hb-pages-box"><div class="hb-pair"><small>点选需要的页面</small>${button('selectAll','全选','plain')}</div>
      <div class="hb-number-grid">${doc.slides.map((s,i)=>`<label><input type="checkbox" data-k="p${i}" aria-label="选择第 ${i+1} 页" ${selected.has(s.id)?'checked':''}><span>${String(i+1).padStart(2,'0')}</span></label>`).join('')}</div></div>
      <div id="hbObjects" class="hb-list"></div>
      <p class="hb-small" id="hbCount"></p>
      <div class="hb-metadata"><h3>模板信息</h3>
      ${field('name','模板名称',config.name,'maxlength="80" autocomplete="off" placeholder="给设计取个名字"')}
      ${field('category','分类',config.category,'maxlength="30" list="hbCategories"')}
      <datalist id="hbCategories">${['通用','学术答辩','产品介绍','课程教学','项目路演','工作汇报','创意设计'].map(s=>'<option value="'+s+'"></option>').join('')}</datalist></div>
      ${tick('fitDisplay','优化逐字标题间距',config.fitDisplay!==false)}
      </div><div class="hb-commit single"><div id="hbSaveState" role="status"></div>${button('extract','下一步 · 预览与素材　→','gold wide')}</div>`,
      `<div class="hb-preview-tools">${button('left',icon('prev'),'plain')}<b id="hbNow"></b>${button('right',icon('next'),'plain')}</div>
       <div class="hb-filmline"></div><p class="hb-sidenote">原稿预览仅自己可见，下一步选择要分享的内容。</p>`);
    const panel=$('.hb-controls',body);
    panel.classList.add('hb-composer');
    const btn=k=>$('[data-hb="'+k+'"]',body);
    const strip=makeStrip($('.hb-filmline',body),doc,assetUrl,draw,n=>{
      current=n;draw($('.hb-view',body),doc,assetUrl,n);
      $('#hbNow',body).textContent=(n+1)+' / '+doc.slides.length;
      btn('left').disabled=n===0;btn('right').disabled=n===doc.slides.length-1;
    },current);
    dispose=()=>strip.close();
    act('left',()=>strip.move(current-1));act('right',()=>strip.move(current+1));
    const list=$('#hbObjects',body);
    const syncChecked=()=>doc.slides.forEach((s,i)=>{el('p'+i).checked=selected.has(s.id);});
    function refresh(){
      const scope=val('scope'),isPart=['component','technique'].includes(scope);
      for(const k of Object.keys(titleOf))btn('scope-'+k).setAttribute('aria-pressed',String(scope===k));
      const all=scope==='deck';
      $('#hbPages',body).hidden=all;btn('selectAll').hidden=scope==='component';
      btn('selectAll').textContent=selected.size===doc.slides.length?'清空':'全选';
      const picked=doc.slides.filter(s=>all||selected.has(s.id));
      config.slides=picked.map(s=>s.id);
      list.hidden=!isPart;
      list.innerHTML=isPart?picked.map(s=>s.elements.map(e=>tick('e-'+e.id,esc([e.type,e.group,e.text?.slice(0,24)||e.role].filter(Boolean).join('　')),objects.has(e.id))).join('')).join(''):'';
      const count=picked.reduce((sum,s)=>sum+s.elements.filter(e=>!isPart||objects.has(e.id)).length,0);
      $('#hbCount',body).textContent='已选 '+picked.length+' / '+doc.slides.length+' 页　·　'+count+' 个对象';
      btn('extract').disabled=!count;
      for(const [n,b]of $$('.hb-filmline button',body).entries())b.classList.toggle('included',all||selected.has(doc.slides[n].id));
    }
    function switchScope(){
      if(val('scope')==='component'||!selected.size){selected.clear();selected.add(doc.slides[current].id);}
      syncChecked();refresh();
    }
    for(const key of Object.keys(titleOf))act('scope-'+key,()=>{el('scope').value=key;switchScope();});
    el('scope').onchange=switchScope;
    $('#hbPages',body).onchange=e=>{
      const i=Number(e.target.dataset.k.slice(1)),id=doc.slides[i].id;
      if(val('scope')==='component'){selected.clear();selected.add(id);syncChecked();}
      else if(e.target.checked)selected.add(id);else selected.delete(id);
      strip.move(i);refresh();
    };
    list.onchange=e=>{
      const id=e.target.dataset.k.slice(2),scroll=list.scrollTop;
      if(e.target.checked)objects.add(id);else objects.delete(id);
      refresh();list.scrollTop=scroll;
    };
    act('selectAll',()=>{
      if(selected.size===doc.slides.length)selected.clear();else doc.slides.forEach(s=>selected.add(s.id));
      syncChecked();refresh();
    });
    refresh();
    act('extract',async()=>{
      if(!val('name'))throw Error('请填写模板名称。');
      const elements=doc.slides.filter(s=>selected.has(s.id)).flatMap(s=>s.elements).filter(e=>objects.has(e.id)).map(e=>e.id);
      const scope=val('scope'),signature=JSON.stringify([scope,config.slides,elements]);
      if(config.signature!==signature){
        config.fields={};config.licenses={};
        // Only the interactive builder defaults to visible copy. Explicit sample mode survives a range change.
        config.keepText??=true;
      }
      Object.assign(config,{name:val('name'),category:val('category')||'通用',scope,signature,elements,fitDisplay:on('fitDisplay')});
      const stamp=screen,status=$('#hbSaveState',body);
      status.textContent='正在检查页面和素材…';panel.inert=true;
      try{draft=await post('inspect',{project:config.project,revision:config.revision,scope,slides:config.slides,elements,fitDisplay:config.fitDisplay});}
      finally{panel.inert=false;status.textContent='';}
      if(screen!==stamp)return;
      fromBuilder=true;chooseFields();
    });
  }
  function chooseFields(){
    compose({body,config,draft,button,field,tick,area,act,el,val,on,dual,draw,back:builder,author:login?.user,tour,
      commit:async(options,goPublish,changed)=>{
        const current=screen;
        const built=await post('build',options);
        if(screen!==current)return;
        config.lastSaved=built.id;shelf.active=built.id;shelf.kind='全部';shelf.query='';
        if(changed)toast('已在本机精简 '+changed+' 张图片，原稿未改动。',{kind:'ok'});
        if(goPublish)return publish(built);
        showLocal(built);
      }});
  }
  function workflow(d){
    const w=d.workflow,r=d.recipe;
    return `<h3>制作逻辑</h3><p>${esc(w.reason)}</p>
      <div class="hb-metrics"><span><b>${w.events}</b>相关事件</span><span><b>${w.removed}</b>省略操作</span><span><b>${w.steps.length}</b>重放步骤</span></div>
      <details><summary>历史证据与结构重放</summary>
      <ol>${w.phases.map(p=>`<li>r${p.revision} · ${p.actor==='agent'?'Agent':'人工'}　${esc(p.edits.map(e=>actions[e.kind]+' '+e.target).join('、'))}</li>`).join('')}</ol>
      <p>结构推导 · ${esc(w.steps.map(e=>actions[e.action]+' '+(e.element||e.slide)).join(' → '))}</p></details>
      <p>参考配方　${esc(r.depends.join('、')||'无')}</p>
      <p>${({structure:'根据最终结构推导',agent:'AI 推断 · 等待作者核对',author:'作者已编辑'})[r.origin]}</p>
      ${Object.entries(planLabels).map(([k,label])=>`<p><b>${label}</b>　${esc(r[k]||'未说明')}</p>`).join('')}
      ${r.inferences.length?`<details><summary>查看 ${r.inferences.length} 项 AI 推断</summary>${r.inferences.map((x,i)=>`<h4>结构 ${i+1}</h4><p>${esc(x.applicable)} ${esc(x.avoid)}</p><p>${esc(x.principle)} ${esc(x.variation)}</p>`).join('')}</details>`:''}`;
  }
  function styleImport(d){
    const available=Object.keys(kitLabels).filter(k=>d.counts?.[k]);
    if(!available.length)return '';
    return `<section class="hb-group hb-style-import"><h4>导入到本机设计工具</h4>
      ${available.map(k=>button('collect-'+k,kitLibraries[k]+'　＋ '+Number(d.counts[k])+' 项','wide')).join('')}
      ${available.includes('font')?'<p>只保存字体搭配。缺少的字体可在字体库导入本机文件。</p>':''}</section>`;
  }
  async function saveKit(d,k){
    const r=await post(localRoute(d.id)+'/styles',{kind:k});
    const label=r.added?'已导入 '+r.added+' 项到'+kitLibraries[k]:'已在'+kitLibraries[k]+'中';
    toast(label,{kind:'ok'});
    const b=$('[data-hb=collect-'+k+']',body);if(b)b.textContent=label;
  }
  function showLocal(d){
    mode='local';
    dual(d.name,local,art(d.id,d.pages),button('export','导出 .ztemplate')+button('publish','发布到设计社区'),
      coach(3,'查看结构与历史的区别，点击「使用模板」。')+
      `<div class="hb-pair"><b>${d.pages} 页　·　${esc(d.category)}</b><span>${kb(d.bytes)}</span></div>
      <h3>${esc(d.name)}</h3><p>${esc(d.recipe.principle)}</p>
      <div class="hb-swatch">${d.manifest.palette.slice(-8).map(c=>`<i title="#${c}" style="background:#${c}"></i>`).join('')}</div>
      <p>${d.inventory.fields.filter(v=>!v.fixed).length} 个可编辑字段　·　${d.inventory.media.filter(m=>m.credit!=='Zuvo 占位图').length} 份素材</p>
      ${button('use','使用模板　→','gold wide')}
      ${fromBuilder&&config?.lastSaved===d.id?button('fields','调整文字与素材','wide'):''}
      ${d.scan?.unlicensed?`<div class="hb-warn">有 ${Number(d.scan.unlicensed)} 项素材未保留，旧模板须由原稿重新提取。</div>`:''}
      ${d.scan?.unlicensed||d.origin==='local'&&!Object.values(kitLabels).includes(d.category)?button('rebuild','从当前文稿重新提取','wide'):''}
      ${styleImport(d)}
      <details class="hb-group"><summary>制作逻辑与设计说明</summary>${workflow(d)}${bars(button('edit','编辑设计说明')+button('semantic','用 Agent 提炼'))}</details>
      <details class="hb-group"><summary>Agent 配方 · 可选</summary><p>安装后，Agent 可读取结构步骤与参数。</p>
      ${d.installed?`<p class="hb-ok">已安装 · ${d.includeGuidance?'含设计说明':'仅结构'} · ${esc(d.recipeId)}</p>`:
        tick('guidance','同时允许 Agent 参考上方的适合、限制、设计原理和变化策略')+
        tick('reviewed','已审阅本版配方并同意安装')+button('install','安装配方','wide')}</details>`,
      `<p class="hb-sidenote">来自 ${esc(d.manifest.source)}　·　${esc(titleOf[d.scope])}　·　源版本 r${d.revision}　·　结构回放通过</p>
      `);
    for(const k of Object.keys(kitLabels))act('collect-'+k,()=>saveKit(d,k));
    act('rebuild',async()=>{await begin(d);});
    act('export',async()=>{
      const blob=await hub(localRoute(d.id)+'/download');
      await saveDownload(exportName(d.name,'ztemplate'),blob);
    });
    act('publish',()=>publish(d));act('use',()=>use(d));act('fields',chooseFields);
    act('edit',()=>edit(d));act('semantic',()=>semantic(d));
    act('install',async()=>{
      if(!on('reviewed'))throw Error('请先审阅并确认配方。');
      await post(localRoute(d.id)+'/install',{reviewed:d.id,includeGuidance:on('guidance')});
      showLocal(await hub(localRoute(d.id)));
    });
  }
  function edit(d){
    dual('审阅设计配方',()=>showLocal(d),art(d.id,d.pages),'',
      '<p>编辑后保存新版本。原始推断单独保留，作者说明始终由你填写。</p>'+
      Object.entries(planLabels).map(([k,label])=>area(k,label,d.recipe[k])).join('')+button('saveReview','保存为新版本','gold wide'));
    act('saveReview',async()=>{
      const values=Object.fromEntries(Object.keys(planLabels).map(k=>[k,val(k)]));
      showLocal(await post(localRoute(d.id)+'/review',values));
    });
  }
  function use(d){
    const active=view().revision;
    const vars=d.inventory.fields.filter(v=>!v.fixed);
    const byId=new Map(vars.map(v=>[v.id,v]));
    const groups=new Map(),skip=new Set();
    const rows=Array.from({length:d.pages},()=>[]);
    for(const v of [...vars].sort((a,b)=>Number(a.kind==='image')-Number(b.kind==='image'))){
      if(skip.has(v.id))continue;
      const lines=rows[v.page||0];
      if(v.kind==='image'){
        lines.push(`<label>${esc(v.label)} · ${Number(v.aspect).toFixed(2)}∶1<input type="file" data-k="${v.id}" accept="image/png,image/jpeg"></label>`);
      }else if(v.line?.length>1&&v.line.every(id=>byId.get(id)?.kind==='text')){
        const title=v.line.map(id=>byId.get(id).example).join('');
        groups.set(v.id,v.line);
        for(const id of v.line)if(id!==v.id)skip.add(id);
        lines.push(field(v.id,'组合文字 · '+v.line.length+' 字','',`maxlength="${v.line.length}" placeholder="${esc(title)}"`));
      }else{
        lines.push(field(v.id,esc(v.label)+' · '+roleOf[v.kind]+' ≤ '+v.max,'',`maxlength="${v.max}" placeholder="${esc(v.example||'留空使用示例')}"`));
      }
    }
    dual('替换内容',()=>showLocal(d),art(d.id,d.pages),'',
      coach(4,'替换一个字段，选择新建文稿并点击「确认使用」。原始作品保留。')+
      `<label>放到哪里<select data-k="target"><option value="new">新建文稿</option><option value="current">插入当前页之后</option>
        ${d.scope==='component'?'<option value="into">加入当前页</option>':''}</select></label>
      ${d.installed?tick('recipe','使用已安装配方，生成核验回执',true):''}
      ${d.parameters.swap?tick('swap','交换左右图文列'):''}
      ${d.parameters.pace?'<label>动画速度<select data-k="tempo"><option value="1">原速</option><option value="0.75">舒缓 0.75×</option><option value="1.25">紧凑 1.25×</option><option value="1.5">快速 1.5×</option></select></label>':''}
      <details class="hb-group"><summary>调整配色 · ${d.manifest.palette.length} 色</summary><div class="hb-hues">${d.manifest.palette.map(c=>`<input aria-label="替换 ${c}" type="color" data-original="${c}" value="#${c}">`).join('')}</div></details>
      <p>可以直接套用，或按页替换内容。留空的字段沿用模板。</p>
      ${rows.map((set,i)=>set.length?`<details class="hb-group" ${vars.length<=16||i===0?'open':''}>
        <summary>第 ${i+1} 页　·　${set.length} 项</summary>${set.join('')}</details>`:'').join('')}
      <div class="hb-bottom">${button('apply','确认使用','gold wide')}</div>`,'<p class="hb-sidenote">新建文稿沿用模板主题，插入页面保留当前主题。导入后可撤销。</p>');
    act('apply',async()=>{
      const values={},palette={};
      for(const v of vars){
        if(skip.has(v.id))continue;
        if(groups.has(v.id)&&val(v.id)){
          const chars=[...val(v.id)],line=groups.get(v.id);
          if(chars.length!==line.length)throw Error('组合文字需要 '+line.length+' 个字，以保持逐字排版。');
          line.forEach((id,i)=>{values[id]=chars[i];});continue;
        }
        if(v.kind==='image'){const f=el(v.id).files[0];if(f)values[v.id]=await readFile(f);}
        else if(val(v.id))values[v.id]=val(v.id);
      }
      for(const c of $$('[data-original]',body))if(c.value.slice(1).toUpperCase()!==c.dataset.original)palette[c.dataset.original]=c.value.slice(1).toUpperCase();
      await S.store.settle();
      const opt={create:val('target')==='new',title:d.name,values,palette,swap:on('swap'),tempo:+val('tempo')||1,recipe:on('recipe')};
      if(!opt.create)Object.assign(opt,{project:S.projectId,revision:active,index:slideIndex()+1,...(val('target')==='into'?{into:S.slideId}:{})});
      const r=await post(localRoute(d.id)+'/use',opt);
      close();
      await onUse(r);
      const warn=r.issues.filter(i=>i.code==='TEXT_OVERFLOW'||i.code==='TEXT_OVERLAP').length;
      const outcome=r.receipt?(r.receipt.recipes[0].verified?' · 配方验证通过':' · 配方待核验'):'';
      toast((tour?'教程完成 · ':'')+'已使用 '+r.slides.length+' 页'+outcome+(warn?' · 请检查 '+warn+' 处排版提示':''),{kind:warn?'info':'ok',ms:5500});
    });
  }
  async function semantic(d){
    const ds=S.sessions.dsh?.models;
    const agents=(await api('/agents')).agents.filter(a=>a.online&&!(ds&&a.agent_id==='deepseek-harness')&&a.agent_id!=='dsh-local');
    const selection=ds?.selection.mode==='manual'?ds.selection:ds?.defaults;
    const selected=ds?.items.find(item=>item.model===selection?.model);
    const local=selection?.model ? [['dsh-local','DeepSeek Harness · '+(selected?.provider||'')+' / '+(selected?.name||selection.model)+' · '+(selection.effort||'—')]] : [];
    const source=()=>({provider:val('provider'),...(val('provider')==='dsh-local'?{project:S.projectId,selection}: {})});
    dual('提炼设计逻辑',()=>showLocal(d),art(d.id,d.pages),'',`
      <h3>先核对发送内容</h3>
      <p>可直接使用结构模板，模型调用为 0。提炼可补充适用场景和变化策略，使用你的 Agent 额度。</p>
      <label>处理方式<select data-k="provider">${options([['codex-local','本机 Codex · 使用已登录账号'],...local,...agents.map(a=>[a.agent_id,'已连接 · '+a.name])],S.provider==='dsh'&&local.length?'dsh-local':'codex-local')}</select></label>
      <label>最多调用轮次<select data-k="rounds">${options([1,2,3,4,6,8].map(n=>[n,n+' 轮']))}</select></label>
      <section id="hbEstimate"></section>
      ${tick('confirm','仅发送上面的匿名结构，使用我选择的 Agent')}
      ${button('startAgent','确认提炼','gold wide')}${button('zero','仅使用结构模板 · 0 调用','wide')}`);
    let preview=0;
    async function estimate(){
      const generation=++preview;
      const confirm=el('confirm');
      confirm.checked=false;confirm.disabled=true;
      const r=await post('distill/estimate',{id:d.id,...source()});
      if(!confirm.isConnected||generation!==preview)return;
      confirm.disabled=false;
      $('#hbEstimate',body).innerHTML=`<p>${r.units} 个结构 · 命中 ${r.cache_hits} 个 · 预计 ${r.rounds} 轮</p>
        <details><summary>查看实际请求正文 · ${r.bytes.reduce((a,b)=>a+b,0)} 字节</summary><pre>${esc(r.input.join('\n\n'))}</pre></details>
        <p>不含文案、图片、聊天或源文件。单次只处理预算内的部分，剩余内容可稍后继续。外部 Agent 需领取分析请求并提交一次性回执。</p>`;
    }
    el('provider').onchange=()=>run(estimate);await estimate();
    act('startAgent',async()=>{
      if(!on('confirm'))throw Error('请先确认资料范围和预算。');
      const r=await post('distill/start',{id:d.id,confirm:d.id,...source(),budget:Number(val('rounds'))});
      activeTask=r.ticket;watch(r.ticket);
    });
    act('zero',()=>showLocal(d));
  }
  async function watch(ticket){
    const stamp=screen;
    const r=await hub('distill/'+ticket);if(screen!==stamp)return;
    const t=r.usage;
    const pending=['running','waiting','claimed'].includes(r.phase);
    const note={done:'提炼完成',partial:'预算用完，可再提炼剩余单元',waiting:'等待 Agent 领取',claimed:'Agent 正在分析',running:'正在提炼',failed:'提炼未完成',cancelled:'已取消'}[r.phase];
    render(`<div class="hb-narrow"><h2>${note}</h2>${stats(t)}<p>提交 ${t.input_bytes} 字节 · 回执 ${t.turns} 轮 · 剩余 ${r.remaining} 组</p>
      <p>输入 token ${t.input_tokens??'未知'}　输出 token ${t.output_tokens??'未知'}</p><p>费用和额度未计量</p>
      <p>${esc(r.error||'')}</p>${pending?button('cancel','取消提炼'):button('outcome',r.template?'审阅配方':'返回原模板','gold')}
      ${button('later','返回本地模板','plain')}</div>`);
    if(pending)timer=setTimeout(()=>run(()=>watch(ticket)),850);
    act('later',local);
    act('outcome',async()=>{activeTask=null;showLocal(await hub(localRoute(r.template||r.source)));});
    act('cancel',async()=>{await post('distill/cancel',{ticket});await watch(ticket);});
  }

  async function signIn(next,tab){
    mode='cloud';
    const stamp=screen;
    const status=await community('status');
    if(screen!==stamp)return;
    const register=tab==='register';
    const label=register?'受邀注册':'登录社区';
    const source=status.official?'Zuvo 云端社区':'自定义社区';
    render(`<div class="hb-login"><div class="hb-promo"><small>Z U V O　 /　 D E S I G N　 H U B</small>
      <h2>让下一份作品<br>从好设计出发</h2><p>分享可编辑的页面与动效，给设计点赞，把喜欢的模板用进自己的文稿。</p>
      <div class="hb-scope">${source} · ${esc(status.host)}</div></div>
      <section><h2>${label}</h2>
      <p>${register?'请向社区管理员索取一次性邀请码。注册后将成为普通成员。':'使用此社区的账号登录。旧版本机账号无法登录云端，首次加入请使用邀请码注册。'}</p>
      ${bars(button('signin','账号登录',register?'plain':'current')+button('register','使用邀请码',register?'current':'plain'))}
      ${register?field('invite','一次性邀请码','','autocomplete="off" maxlength="64"'):''}
      ${field('account','用户名','','autocomplete="off" maxlength="24" placeholder="2–24 个汉字、字母、数字或 _ -"')}
      ${field('password','密码','','type="password" autocomplete="off" maxlength="128" placeholder="至少 10 位"')}
      ${register?field('repeat','再次输入密码','','type="password" autocomplete="off" maxlength="128"'):''}
      ${button('enter',label,'gold wide')}
      ${status.legacy&&!register?`<details class="hb-old-login" open><summary>使用旧版本机社区密钥</summary>
      ${field('token','社区密钥','','type="password" autocomplete="off" placeholder="仅用于旧版测试服务"')}
      ${button('login','密钥连接','wide')}</details>`:''}
      ${button('offline','继续使用本地模板','wide plain')}</section></div>`);
    act('register',()=>signIn(next,'register'));
    act('signin',()=>signIn(next,'login'));
    const enter=async legacy=>{
      const password=el('password').value;
      if(!legacy){
        if(!val('account')||password.trim().length<10)throw Error('请填写用户名和至少 10 位密码。');
        if(register&&password!==el('repeat').value)throw Error('两次密码不一致。');
        if(register&&!val('invite'))throw Error('请输入管理员给你的一次性邀请码。');
      }
      const result=await community(legacy?'login':register?'register':'login',
        legacy?{token:val('token')}:{name:val('account'),password,invite:val('invite')});
      login=result;
      if(!root.isConnected)return;
      for(const k of ['password','repeat','token','invite'])if(el(k))el(k).value='';
      await next();
    };
    act('enter',()=>enter(false));act('login',()=>enter(true));act('offline',local);
    for(const k of ['password','repeat','token'])if(el(k))el(k).onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing)$('[data-hb="'+(k==='token'?'login':'enter')+'"]',body).click();
    };
  }
  async function cloud(){
    mode='cloud';tour=0;
    if(!login)return signIn(cloud);
    const stamp=screen;
    const tabs=login.admin&&login.pilot?[...cloudTabs,['pending','待审核'],['hidden','已隐藏']]:cloudTabs;
    const data=await community('list',{q:query,tab:filter,category:cat,page,limit:9});

    if(stamp!==screen)return;
    if(!data.items.length&&page>1){page--;return cloud();}
    render(gallery({data,login,filter,query,cat,options,button,cards}));
    const go=k=>{filter=k;query=cat='';page=1;return cloud();};
    for(const [k]of tabs)act('tab-'+k,()=>{
      if(['stars','mine','pending','hidden'].includes(k))return go(k);
      filter=k;page=1;return cloud();
    });
    for(const k of Object.keys(kitLabels))act('catalog-'+k,()=>{
      filter='featured';query='';cat=kitLabels[k];page=1;return cloud();
    });
    act('discover',()=>go('featured'));act('browse',()=>go('featured'));act('reset',()=>go(filter));
    if($('[data-hb=prev]',body)){
      $('[data-hb=prev]',body).disabled=page<=1;
      $('[data-hb=next]',body).disabled=page*data.limit>=data.total;
    }
    const search=()=>{query=val('query');cat=val('category');page=1;return cloud();};
    act('search',search);el('category').onchange=()=>run(search);
    el('query').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)run(search);};
    el('query').onsearch=()=>{if(!val('query')&&query)run(search);};
    act('prev',()=>{page--;return cloud();});act('next',()=>{page++;return cloud();});
    act('mine',()=>local(login.pilot));act('refresh',cloud);act('reports',reports);act('admin',adminPanel);
    act('logout',async()=>{
      try{await community('logout');}
      finally{login=null;query=cat='';filter='featured';page=1;await signIn(cloud);}
    });
    const coverQueue=[];
    for(const b of $$('[data-pos]',body)){
      const i=Number(b.dataset.pos),row=data.items[i];
      for(const [action,prop,glyph]of [['like','liked','heart'],['star','starred','stars']])act(action+i,async()=>{
        const target=$('[data-hb="'+action+i+'"]',body);
        const res=await community(action,{id:row.id,on:!row[prop]});
        if(!target.isConnected)return;
        row[prop]=res[prop];row.likes=res.likes;
        if(action==='star'&&filter==='stars'&&!row.starred)return cloud();
        target.innerHTML=icon(glyph,row[prop])+(action==='like'?Number(row.likes):'');
        target.setAttribute('aria-pressed',String(!!row[prop]));
        target.title=(row[prop]?'取消':'')+(action==='like'?'点赞':'收藏');
      });
      act('use'+i,async()=>{
        const target=$('[data-hb="use'+i+'"]',body);
        target.textContent='取回中…';
        try{
          const item=await community('download',{id:row.id,version:row.version,sha:row.sha});
          if(target.isConnected)use(item);
        }finally{target.textContent='套用';}
      });
      if(row.withdrawn||row.hidden&&!login.pilot){b.disabled=true;continue;}
      b.onclick=()=>run(()=>showOnline(row),b);
      if(login.pilot?row.cover&&row.status!=='rejected'&&(!row.hidden||login.admin):row.bytes<=1800000)coverQueue.push([b,row]);
    }
    // Trial cards fetch only 512 px JPEGs. Old test servers serve small packages.
    const work=async()=>{
      while(coverQueue.length&&$('.hb-grid',body)?.contains(coverQueue[0][0])){
        const [b,r]=coverQueue.shift();
        try{
          const doc=await community('cover',{id:r.id,version:r.version,sha:r.sha});
          if(!b.isConnected)return;
          if(doc.image)$('.hb-cover',b).innerHTML=coverImage(doc.image,r.name);
          else draw($('.hb-cover',b),doc,s=>doc.media[s]);
        }catch{ /* a readable text card remains, with a retry via details */ }
      }
    };
    void work();void work();
  }
  async function adminPanel(){
    const stamp=screen;
    const data=await community('admin');
    if(screen!==stamp)return;
    if(!login?.admin)return;
    renderMembers({body,render,act,button,data,login,community,back:cloud,refresh:adminPanel,
      review:()=>{filter='pending';page=1;query=cat='';return cloud();}});
  }
  async function pilotDetail(row,version){
    const stamp=screen;
    const d=await community('detail',{id:row.id,version:version||row.version});
    if(screen!==stamp)return;
    const snap=d.versions.find(v=>v.version===(version||row.version))||d.versions.at(-1);
    const params={id:d.id,version:snap.version,sha:snap.sha};
    const live=snap.status==='published'&&!d.hidden;
    const pending=snap.status==='pending'&&!d.hidden;
    const readable=live||pending||login.admin&&snap.status!=='rejected';
    const manage=login.admin&&pending;
    const kit=Object.keys(kitLabels).find(k=>kitLabels[k]===snap.category);
    const controls=()=>{
      const react=live&&!d.owner;
      return (react?button('like',likes(d),d.liked?'hearted':'')+button('star',d.starred?'★ 已收藏':'☆ 收藏',d.starred?'current':''):'')+
        (d.owner?button('withdraw','撤回作品','danger'):'')+(live?button('report','举报','plain'):'');
    };
    const heading={...d,...snap};
    const rights=[...new Set(snap.media.map(m=>m.credit+' · '+m.license))];
    dual(snap.name,cloud,fallback(heading),controls(),
      `<div class="hb-pair"><small>${esc(snap.category)}　/　${Number(snap.pages)} 页　/　${kb(snap.bytes)}</small>
      <span class="hb-state">${esc(statusOf(heading))}</span></div>
      <p>作者　${esc(d.author)}${pending?'':'　·　<span data-like-count>'+Number(d.likes)+'</span> 人赞过'}${snap.ai?'　·　含 AI 生成内容':''}</p>
      <label>版本<select data-k="version">${options(d.versions.map(v=>[v.version,'v'+v.version+'　'+v.at.slice(0,10)+'　'+stateName[v.status]]),snap.version)}</select></label>
      ${snap.reason?'<div class="hb-warn">退回原因　'+esc(snap.reason)+'</div>':''}
      ${pending&&!manage?'<p class="hb-warn">此版本仅作者与管理员可见，审核通过后才能套用。</p>':''}
      ${live&&kit?button('collectOnline','导入到'+kitLibraries[kit]+'　→','gold wide'):''}
      ${live?button('useOnline','套用此版本　→','gold wide')+button('download','保存到本地模板','wide'):''}
      ${readable?`<div class="hb-fetch">
        ${button('play','打开完整预览','wide'+(manage?' gold':''))}
        <div class="hb-transfer" hidden><div class="hb-pair"><span role="status"></span>${button('cancelPreview','取消','plain')}</div>
          <progress max="1" aria-label="模板读取进度"></progress></div>
        <div class="hb-read-error" role="alert" hidden></div>
      </div>`:''}
      <div class="hb-loading" role="status"></div>
      ${d.owner&&!d.hidden&&d.status!=='pending'?button('update',d.status==='rejected'?'修改后重新提交':'从本地模板更新版本','wide'):''}
      ${manage?`<section class="hb-review">
        <div class="hb-pair"><h4>审核投稿</h4><small data-review-state>待预览</small></div>
        <p>${esc(snap.source)} · ${snap.ai?'含 AI 生成内容':'作者声明未使用 AI'}</p>
        ${tick('inspected','已检查完整预览、封面、授权与 AI 声明',false,true)}
        <div class="hb-actions">${button('returnDraft','退回修改')}${button('approve','通过并上架','gold')}</div>
        <div class="hb-rejection" hidden>${area('reason','退回原因','',240)}${button('reject','确认退回','danger wide')}</div>
      </section>`:''}
      <details class="hb-rights"><summary>字体与素材许可 · ${snap.fonts.length} 种字体 / ${snap.media.length} 份素材</summary>
        <p>${esc(snap.source)}。可用于文稿及编辑，不含模板再分发授权。下载不会自动安装配方。</p>
        <p>${esc(snap.fonts.join('、'))}</p>
        ${rights.map(r=>'<p>'+esc(r)+'</p>').join('')||'<p>无外部媒体</p>'}</details>
      <details class="hb-rights" ${manage?'':'open'}><summary>设计说明 · ${Number(snap.fields)} 个可替换字段</summary>
        <p>${esc(titleOf[snap.scope])} · ${esc(snap.principle)} ${esc(snap.variation)}</p><p>${esc(snap.authorNote)}</p></details>
      ${login.admin?bars(button('hide',d.hidden?'恢复展示':'暂停展示')+(live?button('feature',d.featured?'取消精选':'设为精选'):'')):''}`,
      '<div class="hb-review-nav" hidden></div><p class="hb-sidenote">当前为封面缩略图。打开完整预览后可逐页检查或播放动画。</p>');
    const viewBox=$('.hb-view',body);
    if(snap.cover&&readable)community('cover',params).then(data=>{
      if(viewBox.isConnected&&!viewBox.dataset.ready)viewBox.innerHTML=coverImage(data.image,snap.name);
    }).catch(()=>{});
    el('version').onchange=()=>run(async()=>{
      const panel=$('.hb-controls',body);
      panel.inert=true;
      request?.abort();
      try{await showOnline(d,Number(val('version')));}
      finally{
        if(panel.isConnected){el('version').value=String(snap.version);panel.inert=false;}
      }
    });
    const reaction=(action,prop)=>act(action,async()=>{
      const result=await community(action,{id:d.id,on:!d[prop]});
      if(!viewBox.isConnected)return;
      d[prop]=result[prop];
      const btn=$('[data-hb="'+action+'"]',body);
      if(action==='like'){
        d.likes=result.likes;btn.textContent=likes(d);btn.classList.toggle('hearted',d.liked);
        $('[data-like-count]',body).textContent=String(d.likes);
      }else{btn.textContent=d.starred?'★ 已收藏':'☆ 收藏';btn.classList.toggle('current',d.starred);}
    });
    reaction('like','liked');reaction('star','starred');
    let played=false,loading=false,request,strip;
    const byAction=name=>$('[data-hb="'+name+'"]',body);
    const play=byAction('play'),approve=byAction('approve'),inspected=el('inspected');
    const state=$('[data-review-state]',body),nav=$('.hb-review-nav',body);
    const note=$('.hb-sidenote',body);
    const checkReview=()=>{
      if(!manage)return;
      inspected.disabled=!played;
      approve.disabled=!played||!inspected.checked;
      state.textContent=played?(inspected.checked?'已确认':'待确认'):(loading?'读取中':'待预览');
    };
    if(manage){
      inspected.onchange=checkReview;checkReview();
      act('returnDraft',()=>{
        const panel=$('.hb-rejection',body);
        panel.hidden=!panel.hidden;
        byAction('returnDraft').textContent=panel.hidden?'退回修改':'取消退回';
        if(!panel.hidden)el('reason').focus();
      });
    }
    dispose=()=>{request?.abort();strip?.close();};
    act('cancelPreview',()=>request?.abort());
    act('play',async()=>{
      if(loading)return;
      loading=true;
      request=new AbortController();
      const {signal}=request;
      const progress=$('.hb-transfer',body),info=$('[role=status]',progress);
      const meter=$('progress',progress),failure=$('.hb-read-error',body);
      const paint=({phase,received=0,total=snap.bytes})=>{
        const labels={authorizing:'正在核对版本与访问权限…',local:'正在校验本机同一版本…',
          verifying:'正在校验文件和素材…',rendering:'正在绘制页面…'};
        meter.removeAttribute('value');
        if(phase==='receiving'&&total>0){
          meter.value=Math.min(1,received/total);
          info.textContent='下载 '+kb(received)+' / '+kb(total)+' · '+Math.floor(meter.value*100)+'%';
        }else info.textContent=labels[phase]||'已下载 '+kb(received);
      };
      play.hidden=true;failure.hidden=true;progress.hidden=false;
      paint({phase:'authorizing'});checkReview();
      const cover=viewBox.innerHTML;
      try{
        const sample=await readPreview(params,login.session,signal,paint);
        if(signal.aborted||!viewBox.isConnected)return;
        if(sample.id!==snap.sha||sample.pages!==snap.pages)throw Error('预览与所选版本不匹配，请刷新后重试。');
        paint({phase:'rendering'});
        const doc=await hub(localRoute(sample.id)+'/preview',{signal});
        if(signal.aborted||!viewBox.isConnected)return;
        if(doc.slides.length!==sample.pages)throw Error('预览页数不完整，请重试。');
        const resolve=s=>studioAsset(sample.id,s);
        viewBox.dataset.ready='true';
        draw(viewBox,doc,resolve);
        await readyForReview(viewBox,signal);
        if(signal.aborted||!viewBox.isConnected)return;
        const origin={local:'本地同版',cache:'已缓存',remote:'已下载'}[sample.source]||'已读取';
        nav.innerHTML=`<div class="hb-pair"><span class="hb-page-no"></span>${button('motionPreview','播放动画')}</div>
          <div class="hb-filmline"></div>`;
        nav.hidden=false;
        let page=0;
        const motion=byAction('motionPreview');
        const showPage=i=>{
          if(page!==i||$('.hb-film',viewBox))draw(viewBox,doc,resolve,i);
          page=i;motion.textContent='播放动画';
          $('.hb-page-no',nav).textContent='第 '+(i+1)+' / '+sample.pages+' 页';
        };
        strip=makeStrip($('.hb-filmline',nav),doc,resolve,draw,showPage);
        act('motionPreview',()=>{
          if($('.hb-film',viewBox))return showPage(page);
          viewBox.innerHTML=art(sample.id,sample.pages,page+1);
          motion.textContent='返回逐页预览';
        });
        note.textContent=origin+' · 已校验 v'+snap.version+' · '+sample.pages+' 页';
        note.title='SHA-256　'+snap.sha;
        played=true;
      }catch(error){
        if(!viewBox.isConnected)return;
        if(viewBox.dataset.ready){delete viewBox.dataset.ready;viewBox.innerHTML=cover;}
        if(error.info?.code==='HUB_AUTH')throw error;
        if(!signal.aborted){
          failure.textContent=error.message||'模板读取失败，请重试。';failure.hidden=false;
        }
      }finally{
        request=null;loading=false;progress.hidden=true;play.hidden=played;
        play.closest('.hb-fetch').hidden=played;
        if(!played)play.textContent=signal.aborted?'重新打开预览':'重试完整预览';
        checkReview();
      }
    });
    const transfer=(action,callback)=>act(action,async()=>{
      if(loading)return;
      loading=true;
      const msg=$('.hb-loading',body);
      msg.textContent='正在取回并校验模板，较大文件可能需要一些时间…';
      try{
        const result=await community('download',params);
        if(viewBox.isConnected)await callback(result);
      }finally{loading=false;msg.textContent='';}
    });
    if(kit)transfer('collectOnline',async item=>{
      const r=await post(localRoute(item.id)+'/styles',{kind:kit});
      const label=r.added?'已导入'+kitLibraries[kit]:'已在'+kitLibraries[kit]+'中';
      toast(label,{kind:'ok'});
      if(viewBox.isConnected)$('[data-hb=collectOnline]',body).textContent=label;
    });
    transfer('download',showLocal);transfer('useOnline',use);
    act('update',()=>publish(null,d));
    act('withdraw',async()=>{
      if(!await askStudio('撤回作品','撤回会移除所有版本的模板文件和封面，已下载的副本仍可用。确定撤回？',{danger:true,label:'撤回'}))return;
      await community('withdraw',{id:d.id,confirm:d.id});await cloud();
    });
    act('report',async()=>{
      const reason=await askStudio('举报作品','请描述需要核实的内容，请勿填写私人信息。',{value:'',limit:500,label:'提交'});
      if(reason){await community('report',{...params,reason});toast('举报已提交',{kind:'ok'});}
    });
    const moderate=async(operation,reason='')=>{
      await community('moderate',{id:d.id,operation,version:snap.version,reason});
      toast('已处理 v'+snap.version,{kind:'ok'});await cloud();
    };
    act('approve',async()=>{
      if(!played||!inspected.checked||!viewBox.isConnected)return;
      await moderate('approve');
    });
    act('reject',async()=>{
      if(!val('reason'))throw Error('请填写退回原因。');
      await moderate('reject',val('reason'));
    });
    act('hide',()=>moderate(d.hidden?'restore':'hide'));
    act('feature',()=>moderate(d.featured?'unfeature':'feature'));
  }
  async function showOnline(row,version){
    if(login.pilot)return pilotDetail(row,version);
    const stamp=screen;
    const detail=await community('detail',{id:row.id});
    const snapshot=detail.versions.find(v=>v.version===version)||detail.versions.at(-1);
    const params={id:row.id,version:snapshot.version,sha:snapshot.sha};
    const sample=await community('preview',params);
    if(screen!==stamp)return;
    dual(snapshot.name,cloud,art(sample.id,sample.pages),
      (detail.owner?button('withdraw','撤回作品','danger'):button('star',(detail.starred?'★ 已收藏':'☆ 收藏')+'　'+detail.stars,detail.starred?'current':''))+button('report','举报','plain'),
      `<small>${esc(snapshot.category)}　/　${snapshot.pages} 页</small><h3>${esc(snapshot.name)}</h3>
      <p>作者　${esc(detail.author)}　·　★ ${detail.stars}</p>
      <label>不可变版本<select data-k="version">${options(detail.versions.map(v=>[v.version,'v'+v.version+'　·　'+v.at.slice(0,10)]),snapshot.version)}</select></label>
      <p>${esc(snapshot.compatibility)} · ${kb(snapshot.bytes)}</p><p>来源　${esc(snapshot.source)}</p>
      ${button('useOnline','使用此版本','gold wide')}${button('download','下载到本地模板','wide')}
      ${detail.owner?button('update','从本地模板更新版本','wide'):''}
      <h4>设计说明</h4><p>${esc(sample.recipe.principle)}</p>
      <p>${esc(sample.recipe.variation)}</p><p>作者说明　${esc(sample.recipe.author||'未填写')}</p>
      <p>${sample.variables.filter(v=>!v.fixed).length} 个替换字段。下载后可离线使用，不会自动安装配方。</p>
      ${login.admin?bars(button('hide','暂停展示')+button('feature',detail.featured?'取消精选':'设为精选')):''}`,
      '<p class="hb-sidenote">已校验文件指纹 · '+esc(snapshot.sha.slice(0,16))+'…</p>');
    el('version').onchange=()=>run(()=>showOnline(row,Number(val('version'))));
    act('star',async()=>{await community('star',{id:row.id,on:!detail.starred});await showOnline(row,snapshot.version);});
    act('download',async()=>showLocal(await community('download',params)));
    act('useOnline',async()=>use(await community('download',params)));
    act('update',()=>publish(null,detail));
    act('withdraw',async()=>{
      if(!await askStudio('撤回作品','撤回后其他用户将不能再下载任何版本。已下载的副本仍可用。确认撤回？',{danger:true,label:'撤回'}))return;
      await community('withdraw',{id:row.id,confirm:row.id});await cloud();
    });
    act('report',async()=>{const reason=await askStudio('举报作品','请描述需要核实的内容，请勿填写私人信息。',{value:'',limit:500,label:'提交'});if(reason){await community('report',{id:row.id,reason});toast('举报已提交。',{kind:'ok'});}});
    act('hide',async()=>{await community('moderate',{id:row.id,operation:'hide'});await cloud();});
    act('feature',async()=>{await community('moderate',{id:row.id,operation:detail.featured?'unfeature':'feature'});await showOnline(row);});
  }
  async function reports(){
    const r=await community('reports',{limit:36});
    if(login.pilot){
      render(grid('举报处理','仅显示尚未处理的举报。暂停会隐藏整个作品，处理后将显示下一批。',
        r.items.map((x,i)=>`<section class="hb-report"><b>v${Number(x.version)}　·　${esc(x.created.slice(0,10))}</b>
        <p>${esc(x.reason)}　·　${esc(x.from)}</p>${bars(button('inspect'+i,'查看作品')+button('hide'+i,'暂停展示','danger')+button('dismiss'+i,'驳回举报'))}</section>`).join('')||'<p>暂无举报</p>',button('return','返回社区')));
      act('return',cloud);
      r.items.forEach((x,i)=>{
        act('inspect'+i,()=>pilotDetail(x,x.version));
        for(const operation of ['hide','dismiss'])act(operation+i,async()=>{
          await community('moderate',{id:x.id,operation,ticket:x.ticket,version:x.version});
          await reports();
        });
      });return;
    }
    render(grid('举报处理','处理会保留举报记录，撤回的作品不能恢复。',r.items.map((x,i)=>`<section class="hb-report"><b>${esc(x.id)} · v${Number(x.version)}</b>
      <p>${esc(x.reason)} · ${esc(x.from)}</p>${button('hide'+i,'暂停展示')}${button('restore'+i,'恢复展示')}</section>`).join('')||'<p>暂无举报</p>',button('return','返回社区')));
    act('return',cloud);
    r.items.forEach((x,i)=>['hide','restore'].forEach(op=>act(op+i,async()=>{await community('moderate',{id:x.id,operation:op});await reports();})));
  }
  async function publish(item,listing){
    if(!login)return signIn(()=>publish(item,listing));
    const {templates}=await hub('local');
    if(!templates.length)throw Error('请先制作本地模板');
    const stamp=screen;
    const version=item?.id||templates[0].id;
    const {packet:d,challenge}=await community('review',{template:version,id:listing?.id,version:listing?.version});
    const inv=d.inventory;
    const source=await hub(localRoute(d.id)+'/preview');
    const texts=source.slides.flatMap(s=>s.elements.flatMap(e=>{
      if(e.type==='table')return e.rows.map(row=>row.join(' · '));
      if(e.type==='chart')return [e.title,e.unit,...e.categories,...e.series.map(row=>row.name+' '+row.values.join(' '))].filter(Boolean);
      return e.text?[e.text]:[];
    }));
    let cover='',coverPage=0,busy=false;
    if(stamp!==screen||!login)return;
    const pilot=login.pilot;
    const back=()=>listing?showOnline(listing):fromBuilder&&config?.lastSaved===d.id?chooseFields():showLocal(d);
    mode='cloud';
    const selected=inv.media.filter(m=>m.credit!=='Zuvo 占位图');
    const changes=d.scan?.unlicensed||0;
    const consent=pilot?
      `<label>是否含 AI 生成内容<select data-k="ai"><option value="">请选择</option><option value="yes">包含 AI 生成内容</option><option value="no">不包含</option></select></label>
      ${tick('grant','我已核对包内文字、隐私和素材权利，允许成员下载、编辑并在文稿中使用，不含模板再分发权。')}`:
      tick('privacy','已确认内容和隐私范围')+tick('rights','我有权发布这些素材和设计');
    dual(listing?'更新模板':'发布模板',back,art(d.id,d.pages),'<div class="hb-steps"><span>01 选择范围</span><i></i><span>02 模板内容</span><i></i><strong>03 发布</strong></div>',`
      <div class="hb-publish-main">
        <div class="hb-pair"><h3>${esc(d.name)}</h3><span>v${listing?listing.version+1:1}</span></div>
        <p>${esc(login.user)}　·　${esc(d.category)}　·　${Number(d.pages)} 页　·　${kb(d.bytes)}</p>
        <label>本地模板<select data-k="publishId">${options(templates.map(row=>[row.id,row.name+' · '+kb(row.bytes)]),d.id)}</select></label>
        ${pilot?`<div class="hb-poster"><div id="hbPoster">封面生成中…</div>
          <label>社区封面<select data-k="poster">${options(source.slides.map((s,i)=>[i,'第 '+(i+1)+' 页']),0)}</select></label></div>`:''}
        ${changes?`<div class="hb-warn">${changes} 项素材未保留。请检查放映效果。${fromBuilder&&config?.lastSaved===d.id?button('adjust','调整素材','plain'):button('rebuild','从当前文稿重新提取','plain')}</div>`:''}
        ${texts.length?`<details class="hb-group hb-copy-review"><summary>核对将要公开的文字 · ${texts.length} 项</summary>
          <p>下方文字随模板一同分享。如需隐去原文，请在制作模板时选择「示例文案」。</p>
          <pre>${esc(texts.join('\n'))}</pre></details>`:''}
        <details class="hb-group">
          <summary>上传清单 · ${selected.length} 份素材 · ${inv.fields.length} 个字段</summary>
          <p>模板来源　${esc(d.manifest.source)}。上传的是当前预览的模板包和封面，不含原工程目录。</p>
          <p>${esc(inv.fonts.join('、'))}</p>
          ${selected.map(a=>`<p>${esc(a.credit)} · ${esc(a.license)} · ${kb(a.bytes)}</p>`).join('')}
          <details><summary>结构、设计说明与指纹</summary>${workflow(d)}<pre>SHA-256　${esc(d.id)}</pre></details>
        </details>
        ${consent}
      </div>
      <div class="hb-commit single"><div id="hbSaveState" role="status" aria-live="polite"></div>
        ${button('confirmPublish',pilot?'提交审核':'确认上传并发布','gold wide')}</div>`,
      '<p class="hb-sidenote">放映的是将要分享的版本，确认后才会上传。</p>');
    const panel=$('.hb-controls',body);
    panel.classList.add('hb-composer');
    const send=$('[data-hb=confirmPublish]',panel),state=$('#hbSaveState',panel);
    const make=async()=>{
      const page=Number(val('poster')),poster=$('#hbPoster',panel);
      coverPage=page;cover='';send.disabled=true;poster.textContent='生成封面…';
      let src='';
      try{src=await makeCover({...source,slides:[source.slides[page]]},s=>studioAsset(d.id,s));}catch{}
      if(!poster.isConnected||coverPage!==page)return;
      cover=src;poster.innerHTML=src?coverImage(src,d.name):'使用标题封面';send.disabled=false;
    };
    if(pilot){el('poster').onchange=()=>run(make);void make();}
    el('publishId').onchange=()=>run(()=>publish({id:val('publishId')},listing));
    act('adjust',chooseFields);act('rebuild',()=>begin(d));
    act('confirmPublish',async()=>{
      if(busy)return;
      if(pilot&&(!on('grant')||!val('ai')))throw Error('请先选择 AI 声明并确认分享授权。');
      if(!pilot&&(!on('privacy')||!on('rights')))throw Error('请先确认隐私和素材授权。');
      busy=true;
      const controls=$('.hb-publish-main',panel);
      controls.inert=true;state.textContent='正在上传 '+kb(d.bytes)+'，等待社区确认…';
      send.textContent='正在上传…';send.classList.add('sending');
      let result;
      try{
        result=await community('publish',{challenge,confirm:d.id,privacy:true,rights:true,
          ...(pilot?{grant:true,ai:val('ai')==='yes',cover}:{})});
      }finally{
        busy=false;controls.inert=false;state.textContent='';send.classList.remove('sending');
        send.textContent=result?'已提交':'重新提交';
      }
      toast((result.status==='pending'?'已提交审核 v':'已发布 v')+result.version,{kind:'ok'});
      if(!panel.isConnected)return;
      mode='cloud';query=cat='';page=1;filter='mine';
      if(pilot&&result.status==='pending'){
        render(`<section class="hb-receipt"><div class="hb-seal">✓</div><h2>已提交审核</h2>
          <p>${esc(d.name)} · v${Number(result.version)}　审核通过后，其他成员就可以套用。</p>
          ${bars(button('back','查看我的发布','gold')+(login.admin?button('openReview','去审核'):button('item','查看投稿')))}</section>`);
        act('back',cloud);
        act('openReview',()=>{filter='pending';return showOnline(result);});
        act('item',()=>showOnline(result));
        return;
      }
      await showOnline(result);
    });
  }
  $$('[data-hb]',root).forEach(b=>b.onclick=()=>run(async()=>{
    tour=0;
    if(b.dataset.hb==='library'){close();library();return;}
    if(b.dataset.hb==='tutorial')return beginTour();
    if(b.dataset.hb==='cloud')return cloud();
    return local();
  },b));
  if(initial.packet)run(()=>showLocal(initial.packet));
  else if(initial.category){cat=initial.category;run(cloud);}
  else run(local);
}
