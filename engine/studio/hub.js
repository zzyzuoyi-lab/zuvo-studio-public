// Design Hub lives inside the Studio sheet. Credentials stay in memory for
// this tab. All package content is rendered as data through Studio's renderer.
import { $, $$, S, api, esc, TOKEN, openSheet, toast, view, slideIndex, assetUrl } from './core.js';
import { renderSlide } from './render.js';
import { saveDownload } from './save.js';

let login, activeTask;
const hub=(path,opts)=>api('/templates/'+path,opts);
const post=(path,data={},headers={})=>hub(path,{method:'POST',body:JSON.stringify(data),headers});
const community=(name,data)=>post('community/'+name,data,login?{'x-hub-session':login.session}:{});
const kb=n=>Math.ceil(n/1024).toLocaleString('zh-CN')+' KB';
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
const art=(id,n)=>`<iframe class="hb-film" title="模板放映" src="/present?template=${encodeURIComponent(id)}&amp;preview=1&amp;to=${Number(n)}"></iframe>`;
const stats=r=>`<div class="hb-metrics"><span><b>${r.calls??'未知'}</b>模型调用</span><span><b>${r.hit?1:r.cache_hits||0}</b>缓存命中</span><span><b>${r.ms} ms</b>耗时</span></div>`;
const bars=(h)=>`<div class="hb-bar">${h}</div>`;
const studioAsset=(id,src)=>'/api/templates/local/'+id+'/'+src+'?token='+encodeURIComponent(TOKEN);
const cloudTabs=[['featured','精选'],['popular','热门'],['latest','最新'],['stars','我的收藏'],['mine','我的发布']];
const localRoute=id=>'local/'+id;

export function openHub({onUse,library}){
  let screen=0,filter='featured',query='',cat='',page=1,mode='local',draft,config,fromBuilder=false,tour=0;
  let timer,observer,visibility;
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
  function cleanup(){screen++;clearTimeout(timer);observer?.disconnect();visibility?.disconnect();}
  function render(html){
    cleanup();
    err.hidden=true;body.innerHTML=html;body.scrollTop=0;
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
    try{await fn();}catch(e){message(e);}finally{if(btn)btn.disabled=false;}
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
    return `<div class="hb-grid">${rows.map((r,i)=>`<button class="hb-item" data-pos="${i}" type="button">
      <div class="hb-cover" ${remote?'':'data-local="'+esc(r.id)+'"'}>${remote?`<div class="hb-artwork"><span>${esc(r.category)}</span><b>${esc(r.name)}</b><small>${esc(r.author)}　/　V${r.version}</small></div>`:''}</div>
      <div class="hb-sub"><b>${esc(r.name)}</b><span>${remote?(r.starred?'★ ':'☆ ')+Number(r.stars):Number(r.pages)+' 页'}</span></div>
      <p>${remote?esc(r.author)+'　·　v'+Number(r.version)+(r.withdrawn?'　已撤回':r.hidden?'　暂停展示':''):esc(r.category)+'　·　'+(r.installed?'已安装配方':r.origin==='community'?'社区下载':'本地草稿')}</p>
    </button>`).join('')}</div>`;
  }
  async function local(){
    mode='local';fromBuilder=false;
    const stamp=screen;
    const {templates}=await hub('local');if(stamp!==screen)return;
    render(grid('本地模板','结构复用无需模型。仅在你确认发布后，模板才会传到社区。',templates.length?cards(templates):`
      <div class="hb-start"><div><small>ZERO CALLS　 /　 01</small><h3>把这一页留给下一次创作</h3>
      <p>选取作品、页面或组件，保留版式与动画，为文字和图片留出替换位置。</p>
      ${button('first','制作第一个模板　→','gold')}</div><div class="hb-pile"><div class="hb-cover" id="hbSource"></div></div></div>`,
      button('import','导入 .ztemplate')+button('builder','＋ 制作模板','gold'))+
      `<input type="file" id="hbImport" accept=".ztemplate" hidden>
       <div class="hb-links">${button('tour','跟着做一遍','plain')}${button('visit','浏览设计社区　↗','plain')}${activeTask?button('resume','查看提炼进度','plain'):''}</div>`);
    if(!templates.length)draw($('#hbSource',body),view(),assetUrl,Math.max(0,slideIndex()));
    act('import',()=>$('#hbImport',body).click());
    $('#hbImport',body).onchange=e=>run(async()=>{
      const f=e.target.files[0];if(!f)return;
      if(f.size>24*1024*1024)throw Error('模板超过 24 MiB');
      const d=await hub('import',{method:'POST',headers:{'content-type':'application/octet-stream'},body:f});
      showLocal(d);
    });
    act('builder',begin);act('first',begin);act('tour',beginTour);act('visit',cloud);act('resume',()=>watch(activeTask));
    $$('[data-pos]',body).forEach(b=>b.onclick=()=>run(async()=>showLocal(await hub(localRoute(templates[+b.dataset.pos].id))),b));
  }
  function beginTour(){tour=1;mode='local';begin();}
  function coach(step,text){
    if(tour) return `<div class="hb-coach"><strong>跟着做　${step} / 4</strong>${esc(text)}</div>`;
    return '';
  }
  async function begin(){
    await S.store?.settle();
    const doc=view();
    if(!doc?.slides.length)throw Error('请先在文稿中创建一页。');
    config={project:S.projectId,revision:doc.revision,name:'我的模板',category:'通用',scope:'pages',slides:[S.slideId],elements:[...S.selection],licenses:{},fields:{}};
    builder();
  }
  function builder(){
    const doc=view();
    dual('制作模板',local,'','',coach(1,'选择范围，再点击「生成脱敏预览」。')+`
      <p class="hb-small">源版本 r${config.revision}　·　只读</p>
      ${field('name','模板名称',config.name,'maxlength="80"')}
      ${field('category','分类',config.category,'maxlength="30"')}
      <label>提取范围<select data-k="scope">${options(Object.entries(titleOf),config.scope)}</select></label>
      <div class="hb-list" id="hbPages">${doc.slides.map((s,i)=>tick('p'+i,'第 '+(i+1)+' 页　'+esc(s.title||s.elements.find(e=>e.text)?.text?.slice(0,24)||s.id),config.slides.includes(s.id))).join('')}</div>
      <div id="hbObjects" class="hb-list"></div><p class="hb-small" id="hbCount"></p>
      ${button('extract','生成脱敏预览　→','gold wide')}`,
      '<p class="hb-sidenote">当前文稿预览 · 只有你能看到原文。下一步选择可以公开的字段与素材。</p>');
    function refresh(){
      const scope=val('scope'),isPart=['component','technique'].includes(scope);
      $('#hbPages',body).hidden=scope==='deck';
      config.slides=doc.slides.filter((s,i)=>scope==='deck'||on('p'+i)).map(s=>s.id);
      const picked=doc.slides.filter(s=>config.slides.includes(s.id));
      draw($('.hb-view',body),doc,assetUrl,Math.max(0,doc.slides.indexOf(picked[0])));
      const table=$('#hbObjects',body);
      table.hidden=!isPart;
      table.innerHTML=isPart?picked.map(s=>s.elements.map(e=>tick('e-'+e.id,esc([e.type,e.group,e.text?.slice(0,16)||e.role].filter(Boolean).join('　')),config.elements.includes(e.id))).join('')).join(''):'';
      $('#hbCount',body).textContent='已选择 '+picked.length+' 页'+(isPart?' · 可勾选需要复用的对象':'');
    }
    el('scope').onchange=refresh;$('#hbPages',body).onchange=refresh;refresh();
    act('extract',async()=>{
      Object.assign(config,{name:val('name'),category:val('category'),scope:val('scope'),fields:{},licenses:{},
        elements:doc.slides.flatMap(s=>s.elements).filter(e=>on('e-'+e.id)).map(e=>e.id)});
      draft=await post('build',config);
      fromBuilder=true;chooseFields();
    });
  }
  function chooseFields(){
    const {scan,images,fields}=draft;
    const sources=new Map(view().slides.flatMap(s=>s.elements.map(e=>[e.id,e.text])));
    dual('字段与授权',builder,art(draft.id,draft.pages),'',coach(2,'调整可替换字段。图片默认不共享，点击「保存本地模板」继续。')+`
      <h3>默认隐藏原始内容</h3>
      <p>未固定的文字会替换为字段名，未授权的素材使用占位图。原始图表和表格数值已替换为示例数据。</p>
      <div class="hb-warn">已去除 ${scan.notes} 组备注、${scan.metadata} 项元数据、${scan.links} 条范围外跳转。识别 ${scan.hidden} 个不可见或画外对象，${scan.sensitive} 项敏感文本，${scan.paths} 条路径。视频 ${scan.video} 个，默认只使用占位图。</div>
      <h4>替换字段</h4><div class="hb-list fields">${fields.map(v=>{
        const old=sources.get(v.source);
        return `<div class="hb-field"><span>${esc(v.label)}　·　${roleOf[v.kind]} ${v.max?'≤ '+v.max:''}</span>
          ${v.kind==='image'?'':field('label'+v.id,'字段名',v.label,'maxlength="64"')+field('example'+v.id,'公开示例文案',config.fields[v.target]?.example||'',`maxlength="${v.max}" placeholder="留空自动生成占位内容"`)}
          ${tick('fixed'+v.id,'固定'+(old&&!(v.sensitive||v.hidden)?'「'+esc(old.slice(0,26))+'」':''),v.fixed,v.sensitive||v.hidden)}
        </div>`;
      }).join('')}</div><h4>素材与署名</h4>
      ${images.map(im=>`<section class="hb-media">${im.preview?`<img alt="本机原图" src="${esc(assetUrl(im.preview))}">`:''}
        ${tick('img'+im.key,im.supported?(im.video?'允许分享此视频和海报（无音轨 H.264，≤ 8 MiB）':'我可以分享这张图'):'不支持此类型，保留占位图',im.approved,!im.supported)}
        ${im.supported?field('credit'+im.key,'作者与出处',config.licenses?.[im.key]?.credit)+field('license'+im.key,'许可',config.licenses?.[im.key]?.license):''}</section>`).join('')||'<p>没有外部图片</p>'}
      ${field('source','模板来源与署名',config.source||'作者自制','maxlength="120"')}
      ${area('authorNote','设计说明（可选）',config.authorNote)}
      ${button('save','保存本地模板','gold wide')}`,
      '<p class="hb-sidenote">清理后的模板预览。保存后可重新检查出稿效果。</p>'+stats(draft.usage));
    act('save',async()=>{
      config.source=val('source');config.authorNote=val('authorNote');
      for(const v of fields)config.fields[v.target]={fixed:on('fixed'+v.id),label:val('label'+v.id)||v.label,example:val('example'+v.id)};
      for(const im of images)config.licenses[im.key]={confirmed:on('img'+im.key),credit:val('credit'+im.key),license:val('license'+im.key)};
      draft=await post('build',config);showLocal(draft);
    });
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
  function showLocal(d){
    mode='local';
    dual(d.name,local,art(d.id,d.pages),button('export','导出 .ztemplate')+button('publish','发布到设计社区'),
      coach(3,'查看结构与历史的区别，点击「使用模板」。')+
      `<div class="hb-pair"><b>${d.pages} 页　·　${esc(d.category)}</b><span>${kb(d.bytes)}</span></div>
      ${button('use','使用模板　→','gold wide')}
      ${fromBuilder&&draft?.id===d.id?button('fields','调整字段与素材','wide'):''}
      ${workflow(d)}
      ${bars(button('edit','编辑设计说明')+button('semantic','用 Agent 提炼'))}
      <hr><p>安装后，Agent 加载配方时可读取结构步骤与参数。</p>
      ${d.installed?`<p class="hb-ok">已安装 · ${d.includeGuidance?'含设计说明':'仅结构'} · ${esc(d.recipeId)}</p>`:
        tick('guidance','同时允许 Agent 参考上方的适合、限制、设计原理和变化策略')+
        tick('reviewed','已审阅本版配方并同意安装')+button('install','安装配方','wide')}`,
      `<p class="hb-sidenote">来自 ${esc(d.manifest.source)}　·　${esc(titleOf[d.scope])}　·　源版本 r${d.revision}　·　结构回放通过</p>
      ${d.usage?stats(d.usage):''}${d.scan?`<p class="hb-sidenote">${d.scan.unlicensed} 个未授权或不支持的素材已换为占位图</p>`:''}`);
    act('export',async()=>{
      const blob=await hub(localRoute(d.id)+'/download');
      await saveDownload('zuvo-'+d.id.slice(0,12)+'.ztemplate',blob);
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
    dual('替换内容',()=>showLocal(d),art(d.id,d.pages),'',
      coach(4,'替换一个字段，选择新建文稿并点击「确认使用」。原始作品保留。')+
      `<label>放到哪里<select data-k="target"><option value="new">新建文稿</option><option value="current">插入当前页之后</option>
        ${d.scope==='component'?'<option value="into">加入当前页</option>':''}</select></label>
      ${d.installed?tick('recipe','使用已安装配方，生成核验回执',true):''}
      ${d.parameters.swap?tick('swap','交换左右图文列'):''}
      ${d.parameters.pace?'<label>动画速度<select data-k="tempo"><option value="1">原速</option><option value="0.75">舒缓 0.75×</option><option value="1.25">紧凑 1.25×</option><option value="1.5">快速 1.5×</option></select></label>':''}
      <h4>替换色板</h4><div class="hb-hues">${d.manifest.palette.map(c=>`<input aria-label="替换 ${c}" type="color" data-original="${c}" value="#${c}">`).join('')}</div>
      <h4>可替换内容　${vars.length}</h4>${vars.map(v=>v.kind==='image'?
        `<label>${esc(v.label)} · ${Number(v.aspect).toFixed(2)}∶1　${v.fit}<input type="file" data-k="${v.id}" accept="image/png,image/jpeg"></label>`:
        field(v.id,esc(v.label)+' · '+roleOf[v.kind]+' ≤ '+v.max,'',`maxlength="${v.max}" placeholder="留空使用示例"`)).join('')}
      ${button('apply','确认使用','gold wide')}`,'<p class="hb-sidenote">上方展示原模板。新文稿使用模板字体和色板，插入当前稿保留现有主题。导入后可以撤销。</p>');
    act('apply',async()=>{
      const values={},palette={};
      for(const v of vars){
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

  function signIn(next){
    mode='cloud';
    render(`<div class="hb-login"><div class="hb-promo"><small>Z U V O　 /　 D E S I G N　 H U B</small>
      <h2>让下一份作品<br>从好设计出发</h2><p>收藏别人的排版和动画，把自己的创作过程做成可编辑模板。</p></div>
      <section><h2>连接设计社区</h2><p>使用社区管理员发给你的账号密钥。凭证只在本次会话有效。</p>
      ${field('token','社区密钥','','type="password" autocomplete="off" placeholder="粘贴本地社区密钥"')}
      ${button('login','连接社区','gold wide')}${button('offline','继续使用本地模板','wide plain')}</section></div>`);
    act('login',async()=>{
      login=await community('login',{token:val('token')});
      el('token').value='';
      await next();
    });
    act('offline',local);
    el('token').onkeydown=e=>{if(e.key==='Enter')$('[data-hb="login"]',body).click();};
  }
  async function cloud(){
    mode='cloud';tour=0;
    if(!login)return signIn(cloud);
    const stamp=screen;
    const data=await community('list',{q:query,tab:filter,category:cat,page,limit:9});
    if(stamp!==screen)return;
    render(grid('设计社区','当前账号　'+login.user,
      `<div class="hb-tools"><div>${cloudTabs.map(([k,v])=>button('tab-'+k,v,filter===k?'current':'plain')).join('')}</div>
      <select aria-label="分类" data-k="category">${options([['','全部分类'],...data.categories.map(c=>[c,c])],cat)}</select>
      <input data-k="query" type="search" value="${esc(query)}" placeholder="搜索作品或作者" aria-label="搜索作品或作者">${button('search','搜索')}</div>
      ${data.items.length?cards(data.items,true):'<p class="hb-empty">暂时没有匹配的模板。可以调整搜索条件，或从本地模板发布第一份作品。</p>'}
      ${bars((data.page>1?button('prev','上一页'):'')+'<span>第 '+data.page+' 页 · 共 '+data.total+' 份</span>'+(data.page*data.limit<data.total?button('next','下一页'):''))}`,
      button('refresh','刷新')+button('mine','去发布','gold')+(login.admin?button('reports','举报处理'):'')+button('logout','退出','plain')));
    for(const [k]of cloudTabs)act('tab-'+k,()=>{filter=k;page=1;return cloud();});
    const search=()=>{query=val('query');cat=val('category');page=1;return cloud();};
    act('search',search);el('category').onchange=()=>run(search);
    el('query').onkeydown=e=>{if(e.key==='Enter')run(search);};
    act('prev',()=>{page--;return cloud();});act('next',()=>{page++;return cloud();});
    act('mine',local);act('refresh',cloud);act('reports',reports);
    act('logout',async()=>{await community('logout');login=null;query=cat='';filter='featured';page=1;signIn(cloud);});
    const coverQueue=[];
    for(const b of $$('[data-pos]',body)){
      const row=data.items[+b.dataset.pos];
      if(row.withdrawn||row.hidden){b.disabled=true;continue;}
      b.onclick=()=>run(()=>showOnline(row),b);
      if(row.bytes<=1800000)coverQueue.push([b,row]);
    }
    // Never open all the presenters in a scrolling grid. Only render one
    // sanitized, static first slide per small package, with bounded concurrency.
    const work=async()=>{
      while(coverQueue.length&&$('.hb-grid',body)?.contains(coverQueue[0][0])){
        const [b,r]=coverQueue.shift();
        try{
          const doc=await community('cover',{id:r.id,version:r.version,sha:r.sha});
          if(!b.isConnected)return;
          draw($('.hb-cover',b),doc,s=>doc.media[s]);
        }catch{ /* a readable text card remains, with a retry via details */ }
      }
    };
    void work();void work();
  }
  async function showOnline(row,version){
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
      if(!confirm('撤回后其他用户将不能再下载任何版本。已下载的副本仍可用。确认撤回？'))return;
      await community('withdraw',{id:row.id,confirm:row.id});await cloud();
    });
    act('report',async()=>{const reason=prompt('请描述需要核实的内容，请勿填写私人信息。');if(reason){await community('report',{id:row.id,reason});toast('举报已提交。',{kind:'ok'});}});
    act('hide',async()=>{await community('moderate',{id:row.id,operation:'hide'});await cloud();});
    act('feature',async()=>{await community('moderate',{id:row.id,operation:detail.featured?'unfeature':'feature'});await showOnline(row);});
  }
  async function reports(){
    const r=await community('reports',{limit:36});
    render(grid('举报处理','处理会保留举报记录，撤回的作品不能恢复。',r.items.map((x,i)=>`<section class="hb-report"><b>${esc(x.id)} · v${Number(x.version)}</b>
      <p>${esc(x.reason)} · ${esc(x.from)}</p>${button('hide'+i,'暂停展示')}${button('restore'+i,'恢复展示')}</section>`).join('')||'<p>暂无举报</p>',button('return','返回社区')));
    act('return',cloud);
    r.items.forEach((x,i)=>['hide','restore'].forEach(op=>act(op+i,async()=>{await community('moderate',{id:x.id,operation:op});await reports();})));
  }
  async function publish(item,listing){
    if(!login)return signIn(()=>publish(item,listing));
    const {templates}=await hub('local');
    if(!templates.length)throw Error('请先制作本地模板');
    const version=item?.id||templates[0].id;
    const {packet:d,challenge}=await community('review',{template:version,id:listing?.id,version:listing?.version});
    const inv=d.inventory;
    const source=await hub(localRoute(d.id)+'/preview');
    const texts=source.slides.flatMap(s=>s.elements.flatMap(e=>{
      if(e.type==='table')return e.rows.map(row=>row.join(' · '));
      if(e.type==='chart')return [e.title,e.unit,...e.categories,...e.series.map(row=>row.name+' '+row.values.join(' '))].filter(Boolean);
      return e.text?[e.text]:[];
    }));
    dual(listing?'发布新版本':'发布到设计社区',()=>listing?showOnline(listing):showLocal(d),art(d.id,d.pages),'',`
      <label>上传这个本地快照<select data-k="publishId">${options(templates.map(row=>[row.id,row.name+' · '+row.id.slice(0,7)]),d.id)}</select></label>
      <p>以 ${esc(login.user)} 身份发布 · ${listing?'更新至 v'+(listing.version+1):'新作品 v1'}</p>
      <h4>待上传文件 · ${kb(d.bytes)}</h4>
      <p>zuvo-${d.id.slice(0,10)}.ztemplate</p>
      <details><summary>包内清单和指纹</summary><pre>SHA-256　${d.id}
${inv.sections.map(x=>esc(x.key)+'　'+x.bytes+' B').join('\n')}</pre></details>
      <p>${inv.fields.length} 个字段 · ${inv.fields.filter(v=>v.fixed).length} 个固定项</p>
      <details><summary>检查全部可见文本和替换字段</summary><pre>${esc(texts.join('\n'))}\n${esc(inv.fields.map(x=>x.label+'　'+(x.fixed?'固定':'替换')).join('\n'))}</pre></details>
      ${d.scan?`<p>提取时发现 ${d.scan.sensitive} 项敏感文本、${d.scan.paths} 条路径、${d.scan.hidden} 个不可见或画外对象。清理了 ${d.scan.notes} 组备注和 ${d.scan.metadata} 项元数据。</p>`:'<p>原稿扫描记录不可用，请按清单检查导入的内容。</p>'}
      <p>模板来源　${esc(d.manifest.source)}</p>
      <h4>媒体许可与字体</h4>
      ${inv.media.map(a=>`<p>${esc(a.src.slice(-14))} · ${esc(a.credit)} · ${esc(a.license)} · ${kb(a.bytes)}</p>`).join('')||'<p>不含媒体文件</p>'}
      <p>${esc(inv.fonts.join('、'))}</p><p>${esc(inv.license)}</p>
      <div class="hb-warn">不上传原稿、备注、聊天、提示词、原始操作日志或本机文件路径。保留脱敏后的步骤、配方、固定文本和已授权图片或视频。请核查画面、隐藏对象、署名和设计说明，自动筛查无法识别图片中的全部私人信息。</div>
      <details><summary>查看设计说明与原理</summary>${workflow(d)}</details>
      ${tick('privacy','已确认内容和隐私范围')}${tick('rights','我有权发布这些素材和设计')}
      ${button('confirmPublish','确认上传并发布','gold wide')}`,'<p class="hb-sidenote">此处放映的就是将要上传的脱敏版本。确认前不会上传。</p>');
    el('publishId').onchange=()=>run(()=>publish({id:val('publishId')},listing));
    act('confirmPublish',async()=>{
      if(!on('privacy')||!on('rights'))throw Error('请先确认隐私和素材授权。');
      const r=await community('publish',{challenge,confirm:d.id,privacy:true,rights:true});
      mode='cloud';query=cat='';page=1;filter='mine';
      toast('已发布 v'+r.version,{kind:'ok'});
      await showOnline(r);
    });
  }
  $$('[data-hb]',root).forEach(b=>b.onclick=()=>run(async()=>{
    tour=0;
    if(b.dataset.hb==='library'){close();library();return;}
    if(b.dataset.hb==='tutorial')return beginTour();
    if(b.dataset.hb==='cloud')return cloud();
    return local();
  },b));
  run(local);
}
