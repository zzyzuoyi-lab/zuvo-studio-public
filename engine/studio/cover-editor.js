import {askStudio} from './notice.js';
import {S,$,$$,assetUrl,curSlide,esc,openSheet,toast,uid,view} from './core.js';
import {newCache,reconcile} from './reconcile.js';
import {coverStyles,coverProperties,shortChinese} from './cover-type.js';
import {FAMILIES,familyOf,resolveType} from './fonts.js';
import {select} from './actions.js';
import {stylesFor,stageStyle,browseStyles,removeStyle} from './kit-links.js';

const favoriteKey='zuvo.font.stars';
const label=face=>familyOf(face)?.label||face;
function readStars(){
  try {return new Set(JSON.parse(localStorage.getItem(favoriteKey)||'[]'))} catch {return new Set()}
}
function category(f){
  const name=f.label+' '+f.face;
  if(/笔|行书|楷|隶|魏碑|飞龙|狂草|行草|手书|书法|行体|毛体|签名|墨|书魂|灵飞|瘦金/.test(name)||f.kind==='script')return '笔墨';
  if(/标题|锋|光芒|得意|锐字|庞门|创意|海报|冠黑|演示|卓健|优设|锐逸|站酷/.test(name))return '海报';
  if(/宋|明体|serif|仿宋|雅宋|小薇/i.test(name)||f.kind==='serif')return '典雅';
  if(/黑体|粗黑|科技|重黑|sans|普惠|腾飞|机甲|数码|力量|future|工业|方体/i.test(name))return '现代';
  return '其他';
}
const filters=['推荐','已导入','笔墨','海报','典雅','现代','收藏','全部'];
const prefs={gold:'笔墨',snow:'笔墨',ink:'典雅',ember:'笔墨',silver:'海报',horizon:'现代'};
const order=/后浪行楷|演示夏行|许静行楷|演示春风|菱心体|优设标题黑|马善政|得意黑|思源宋体 CN Heavy|志莽行书|庆科黄油/;
export function openCoverEditor(id){
  const page=curSlide(),project=S.projectId;
  if(!page)return toast('请先添加一页。');
  const selected=page.elements.find(e=>e.id===(id||S.selection[0])&&e.type==='text');
  if(selected?.locked)return toast('请先解锁标题。');
  const target=selected||(S.selection.length?null:page.elements.find(e=>e.type==='text'&&!e.locked&&e.textRole==='heading'&&shortChinese(e.text)));
  const original=JSON.stringify(page);
  const initial=target?.text||[page.title,view().title].find(shortChinese)||'';
  const elementId=target?.id||uid('cover');
  const stars=readStars(),cache=newCache();
  let style=target?.titleArt||'gold',alignment=target?.align||'left';
  const existing=target&&resolveType(target,view().theme).fontFace;
  let face=target?.titleArt&&existing===coverStyles[style].face?null:existing;
  let resize,props,raf=0,tab='推荐',changedPosition=false,loading=0;
  const {host,close}=openSheet(`<section class="ct-editor">
    <header><h2>封面题字</h2><div class="kit-bar"><button class="btn" data-ct-community>从社区导入</button><button class="btn" data-ct-share>分享字效</button><button class="btn" data-close>取消</button></div></header>
    <div class="ct-layout">
    <main class="ct-left">
      <div class="ct-view"><div class="ct-page"></div></div>
      <div class="ct-adjust">
        <div class="ct-align">${['左侧','居中','右侧'].map((s,i)=>`<button data-align="${['left','center','right'][i]}">${s}</button>`).join('')}</div>
        <label>字号 <output></output><input type="range" id="ctSize" min="40" max="248" value="${target?.titleArt?target.fontSize:172}"></label>
        <label>垂直位置 <output></output><input type="range" id="ctY" min="0" max="100" value="${target?Math.round((target.y+target.h/2)/7.2):39}"></label>
      </div>
    </main>
    <aside>
      <div class="ct-controls">
        <label>标题<input id="ctTitle" autocomplete="off" autofocus value="${esc(initial)}" placeholder="输入 2 至 12 个汉字"></label>
        <div class="kit-pick" hidden><select aria-label="社区题字" data-ct-presets></select><button class="link" title="移除本机样式" data-remove-kit>移除</button></div>
        <div class="ct-section"><b>字效</b><small>切换字效保留自选字体</small></div>
        <div class="ct-styles">${Object.entries(coverStyles).map(([k,v])=>`<button type="button" data-art="${k}">
          <span data-user style="font-family:'${v.face}';color:#${v.ink}">山河</span>${v.name}</button>`).join('')}</div>
        <div class="ct-section"><b>字体</b><button type="button" class="link" data-reset-face>使用搭配字体</button></div>
        <input id="ctSearch" type="search" placeholder="搜索名称，如行楷、优设" aria-label="搜索字体">
        <div class="ct-tags">${filters.map(t=>`<button data-tag="${t}">${t}${t==='已导入'?' '+FAMILIES.filter(f=>f.local).length:''}</button>`).join('')}</div>
        <div class="ct-results"></div>
      </div>
      <footer><div class="ct-section"><b data-user id="ctFace"></b><button class="ct-favorite" title="收藏字体" aria-label="收藏字体"></button></div>
        <p class="dim" id="ctHint" role="status"></p>
        <button class="btn primary" id="ctApply">${target?'应用到标题':'插入题字'}</button>
      </footer>
    </aside></div></section>`,{onClose:()=>{resize?.disconnect();cancelAnimationFrame(raf);loading++}});
  const get=s=>$(s,host),input=get('#ctTitle'),apply=get('#ctApply'),hint=get('#ctHint');
  const canvas=get('.ct-page'),viewport=get('.ct-view'),search=get('#ctSearch'),list=get('.ct-results');
  const active=()=>face||coverStyles[style].face;
  const fit=()=>canvas.style.transform=`translate(-50%,-50%) scale(${Math.min((viewport.clientWidth-24)/1280,(viewport.clientHeight-24)/720)})`;
  resize=new ResizeObserver(fit);resize.observe(viewport);
  function drawFonts(){
    const q=search.value.trim().toLowerCase();
    const hits=FAMILIES.filter(f=>{
      if(q)return (f.label+' '+f.face).toLowerCase().includes(q);
      if(tab==='全部')return true;
      if(tab==='已导入')return f.local;
      if(tab==='收藏')return stars.has(f.face);
      if(tab==='推荐')return f.face===active() || f.face===coverStyles[style].face ||
        (category(f)===prefs[style] && !/Light|Thin|细|非商|Non-Commercial/i.test(f.label));
      return category(f)===tab;
    });
    const score=f=>f.face===active()?10:f.face===coverStyles[style].face?8:order.test(f.label)?6:stars.has(f.face)?4:0;
    if(!q&&tab==='推荐')hits.sort((a,b)=>score(b)-score(a));
    for(const b of $$('[data-tag]',host))b.setAttribute('aria-pressed',String(!q&&b.dataset.tag===tab));
    list.innerHTML=hits.map(f=>`<button data-face="${esc(f.face)}" aria-pressed="${active()===f.face}"><span data-user>${esc(f.label)}</span><small>${stars.has(f.face)?'★ ':''}${category(f)}</small></button>`).join('')||'<p class="dim">没有匹配的字体，试试「全部」。</p>';
    list.scrollTop=0;
  }
  function preview(){
    const text=input.value.trim(),ok=shortChinese(text);
    const size=Number(get('#ctSize').value);
    const keep=target?.titleArt && !changedPosition && text.length===target.text.length;
    const w=keep?target.w:Math.min(1168,Math.ceil((text.length+.7)*size));
    const h=keep?target.h:Math.min(356,Math.ceil(size*1.46));
    const y=keep?target.y:Math.max(15,Math.min(705-h,Number(get('#ctY').value)*7.2-h/2));
    const x=keep?target.x:alignment==='left'?56:alignment==='center'?640-w/2:1224-w;
    if(ok){
      const {type,...paint}=coverProperties(style,text,w,h,alignment);
      props={...paint,x,y,w,h,fontFace:active(),fontSize:Math.min(paint.fontSize,size),runs:null,vertical:null,bullets:null,
        underline:null,bold:null,italic:null,letterSpacing:null};
    }
    const element=ok?{...(target||{}),type:'text',id:elementId,...props}:target;
    const elements=target?page.elements.map(e=>e===target?element:e):ok?[...page.elements,element]:page.elements;
    reconcile(canvas,{...page,elements},view().theme,cache,{assetUrl});
    for(const v of canvas.querySelectorAll('video')){v.autoplay=false;v.muted=true;v.pause();}
    for(const btn of $$('[data-art]',host))btn.setAttribute('aria-pressed',btn.dataset.art===style);
    for(const btn of $$('[data-align]',host))btn.setAttribute('aria-pressed',btn.dataset.align===alignment);
    get('#ctFace').textContent=label(active());
    get('.ct-favorite').textContent=stars.has(active())?'★':'☆';
    get('.ct-favorite').setAttribute('aria-pressed',String(stars.has(active())));
    get('[data-reset-face]').disabled=!face;
    const outputs=$$('.ct-adjust output',host);
    outputs[0].textContent=(ok?props.fontSize:size)+' px';
    outputs[1].textContent=get('#ctY').value+'%';
    const ticket=++loading;
    apply.disabled=!ok;
    if(!ok){hint.textContent='请输入 2 至 12 个汉字，较长的说明请放在副标题。';return;}
    const family=familyOf(active());
    hint.textContent=family?.bundled?'保留原有动画。可导出矢量题字。':'本机字体，跨设备展示可用 PDF。';
    if(!family?.local&&!family?.bundled)return;
    document.fonts.load('64px "' + active() + '"',text).then(fonts=>{
      if(ticket!==loading||!fonts.length)return;
      // Compare two dissimilar fallback faces: mismatched widths flag missing glyphs.
      const ctx=document.createElement('canvas').getContext('2d');
      const measure=(ch,base)=>{ctx.font='72px "' + active() + '", "' + base + '"';return ctx.measureText(ch).width;};
      const missing=[...new Set(text)].filter(c=>Math.abs(measure(c,'Microsoft YaHei')-measure(c,'Smiley Sans Oblique'))>1);
      if(missing.length)hint.textContent='部分字可能使用了替代字体，建议换一种。';
    }).catch(()=>{if(ticket===loading){hint.textContent='该字体加载失败，请换一种。';apply.disabled=true;}});
  }
  function update(){cancelAnimationFrame(raf);raf=requestAnimationFrame(preview)}
  for(const btn of $$('[data-art]',host))btn.onclick=()=>{style=btn.dataset.art;drawFonts();preview();};
  for(const btn of $$('[data-align]',host))btn.onclick=()=>{alignment=btn.dataset.align;changedPosition=true;preview();};
  for(const b of $$('[data-tag]',host))b.onclick=()=>{tab=b.dataset.tag;search.value='';drawFonts()};
  list.onclick=e=>{
    const b=e.target.closest('[data-face]');
    if(!b)return;
    face=b.dataset.face;
    for(const row of list.children)row.setAttribute('aria-pressed',String(row===b));
    preview();
  };
  search.oninput=drawFonts;
  get('[data-reset-face]').onclick=()=>{face=null;tab='推荐';search.value='';drawFonts();preview();};
  get('.ct-favorite').onclick=()=>{
    if(stars.has(active()))stars.delete(active());else stars.add(active());
    try{localStorage.setItem(favoriteKey,JSON.stringify([...stars]))}catch{}
    drawFonts();preview();
  };
  input.oninput=update;
  for(const control of $$('.ct-adjust input',host))control.oninput=()=>{changedPosition=true;update()};
  apply.onclick=()=>{
    if(project!==S.projectId||JSON.stringify(curSlide())!==original){
      toast('页面已变化，请重新打开封面题字。',{kind:'err'});return;
    }
    if(!shortChinese(input.value.trim()))return;
    preview();
    const op=target?{op:'update_element',element_id:elementId,props}:
      {op:'add_element',slide_id:page.id,element:{type:'text',id:elementId,...Object.fromEntries(Object.entries(props).filter(([,v])=>v!==null))}};
    S.store.commit([op],'封面题字');close();select([elementId]);
  };
  get('[data-ct-community]').onclick=()=>browseStyles('cover',close);
  get('[data-ct-share]').onclick=async()=>{
    const name=await askStudio('样式名称','只保存字效、字号和字体选择，预览采用示例标题。样式名称',{value:coverStyles[style].name+' · '+label(active()),limit:60});
    if(!name)return;
    stageStyle('cover',{titleArt:style,fontFace:active(),align:alignment,fontSize:Number(get('#ctSize').value)},name,get('[data-ct-share]'),close);
  };
  async function loadCommunity(){
    const kits=await stylesFor('cover');
    const menu=get('[data-ct-presets]');
    if(!menu)return;
    menu.closest('.kit-pick').hidden=!kits.length;
    menu.innerHTML='<option value="">社区题字 · '+kits.length+' 款</option>'+kits.map((k,i)=>'<option value="'+i+'">'+esc(k.name)+' · '+esc(coverStyles[k.style.titleArt]?.name)+'</option>').join('');
    menu.onchange=()=>{
      if(menu.value==='')return;
      const selected=kits[Number(menu.value)].style;
      if(!Object.hasOwn(coverStyles,selected.titleArt))return;
      style=selected.titleArt;alignment=selected.align||'center';face=selected.fontFace||null;
      get('#ctSize').value=selected.fontSize||155;
      if(!input.value.trim())input.value='山河万里';
      changedPosition=true;drawFonts();preview();
      if(face&&!familyOf(face))hint.textContent='本机未收录 '+face+'，可导入字体或选择替代字体。';
    };
    get('[data-remove-kit]').onclick=async()=>{
      if(menu.value==='')return;
      try{await removeStyle('cover',kits[Number(menu.value)].id);await loadCommunity();}
      catch(e){toast(e.message,{kind:'err'});}
    };
  }
  loadCommunity().catch(e=>toast(e.message,{kind:'err'}));
  drawFonts();preview();fit();
}
