import { fitMedia } from './hub-media.js';
import { $, $$, esc, assetUrl, S, view } from './core.js';

const blank='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const originalText=e=>e?.runs?.map(r=>r.text).join('')??e?.text??'';
function setText(e,value){
  e.text=value;
  if(!e.runs)return;
  const chars=[...value],total=e.runs.reduce((n,r)=>n+[...r.text].length,0)||1;
  let cursor=0,p=0;
  e.runs=e.runs.map(r=>{
    p+=[...r.text].length;
    const end=Math.round(chars.length*p/total),text=chars.slice(cursor,end).join('');
    cursor=end;return {...r,text};
  }).filter(r=>r.text);
}

// The preview stays in this tab until the user saves. Switches only affect the
// working selection; publishing requires a fresh review of the resulting file.
export function compose({body,config,draft,button,field,tick,area,act,el,val,on,dual,draw,back,commit,author,tour}){
  const doc=view();
  const {scan,fields,images,scene}=draft;
  const pages=doc.slides.filter(s=>config.scope==='deck'||config.slides.includes(s.id));
  const selected=new Set(config.elements);
  const originals=new Map();
  let i=0;
  for(const [n,s] of pages.entries()){
    originals.set('s'+(n+1),s);
    for(const e of s.elements){
      if(['component','technique'].includes(config.scope)&&!selected.has(e.id))continue;
      originals.set('e'+(++i),e);
    }
  }
  const photos=images.filter(im=>im.supported&&!im.video);
  const src=im=>{
    if(im.preview)return assetUrl(im.preview);
    const e=originals.get(im.first);
    const raw=e?.src||e?.textFill?.src||e?.background?.image;
    return /^data:image\/(jpeg|png);base64,/.test(raw||'')?raw:'';
  };
  const byKey=new Map(images.map(m=>[m.key,m]));
  const fieldMap=new Map(fields.map(f=>[f.target,f]));
  const choices=config.licenses;
  const texts=fields.filter(v=>v.kind!=='image'&&(!v.linked||v.linked===v.target));
  texts.sort((a,b)=>a.page-b.page||Number(a.hidden)-Number(b.hidden));
  const examples=new Map(scene.slides.flatMap(s=>s.elements.map(e=>[e.id,e.text])));
  const peerIds=new Set(fields.filter(f=>f.linked&&f.linked!==f.target).map(f=>f.linked));
  const mediaFields=fields.filter(v=>v.kind==='image');
  let current=0,original=false,saving=false;
  const editable=v=>!v.sensitive&&!v.hidden;
  const credit=config.credit||author||'模板作者';
  const license=config.license||'经授权随模板使用';
  const textRows=texts.map(v=>{
    const old=originalText(originals.get(v.target));
    const spec=config.fields[v.target]||{};
    return `<div class="hb-field" data-field-page="${v.page}">
      <div class="hb-pair"><b>第 ${v.page+1} 页 · ${esc(v.label)}</b><small>${v.hidden?'画外内容':v.sensitive?'敏感内容':peerIds.has(v.target)?'同步描边':'最多 '+v.max+' 字'}</small></div>
      ${field('example'+v.id,'替换文案',spec.example||'',`maxlength="${v.max}"`)}
      <details><summary>字段名称与固定内容</summary>
        ${field('label'+v.id,'字段名',spec.label||v.label,'maxlength="64"')}
        ${tick('fixed'+v.id,'固定原文'+(old&&editable(v)?'「'+esc(old.slice(0,26))+'」':''),!!spec.fixed,!editable(v))}
      </details></div>`;
  }).join('');
  const mediaRows=images.map((im,index)=>{
    const from=src(im),chosen=choices[im.key]||{};
    return `<section class="hb-material" data-media="${im.key}">
      <label class="hb-thumb">
        <input type="checkbox" data-k="img${im.key}" ${chosen.confirmed?'checked':''} ${im.supported?'':'disabled'}
          aria-label="允许使用${im.video?'视频':'图片'} ${index+1}">
        ${from?`<img src="${esc(from)}" loading="lazy" alt="">`:'<span>无预览</span>'}
        <span>${im.video?'视频':'图片'} ${String(index+1).padStart(2,'0')}</span>
      </label>
      ${im.supported?`<details ${photos.length===1&&!im.video?'open':''}><summary>${im.video?'单独授权视频及海报':'单独署名'}</summary>
        ${field('credit'+im.key,'作者与出处',chosen.ownCredit||'','maxlength="160" placeholder="同统一署名"')}
        ${field('license'+im.key,'许可',chosen.ownLicense||'','maxlength="90" placeholder="同统一许可"')}</details>`:'<small>仅保留占位</small>'}
    </section>`;
  }).join('');
  const steps=`<div class="hb-steps"><span>01 选择范围</span><i></i><strong>02 模板内容</strong><i></i><span>03 发布</span></div>`;
  dual('制作模板',()=>{remember();back();},'',steps,
    `<div class="hb-compose-main">
      <div class="hb-pane-tabs">${button('materials','素材　'+images.length,'plain')}${button('words','文字　'+texts.length,'plain')}${button('info','信息','plain')}</div>
      ${tour?'<p class="hb-coach">检查脱敏预览，选择你有权分享的图片。可直接保存本地模板。</p>':''}
      <section class="hb-group hb-pane" data-pane="materials">
        <div class="hb-pair"><h4>分享素材</h4><span id="hbChosen"></span></div>
        ${images.length?`
          ${photos.length?tick('allowPhotos','我有权分享这些图片，全部保留',photos.every(im=>choices[im.key]?.confirmed)):''}
          <p class="hb-tip">模板包上限 100 MiB，含编码后的素材。</p>
          <p class="hb-tip">可逐张选择。未选图片只保留透明位置${images.some(im=>im.video)?'，视频及海报请逐项确认':''}。</p>
          <details class="hb-shared"><summary>统一署名与许可</summary>
          ${field('batchCredit','作者与出处',credit,'maxlength="160"')}${field('batchLicense','许可',license,'maxlength="90"')}</details>
          <div class="hb-materials ${photos.length>6?'folded':''}">${mediaRows}</div>
          ${photos.length>6?button('expandMedia','展开全部 '+images.length+' 项素材　⌄','wide plain'):''}
        `:'<p>无需授权外部素材</p>'}
      </section>
      <section class="hb-group hb-pane" data-pane="words"><div class="hb-pair"><h4>可编辑文字</h4><span>${texts.length} 个文本框</span></div>
        ${texts.length?`<div class="hb-segment">${button('keepText','保留可见原文')}${button('demoText','示例文案')}</div>
        <p class="hb-tip" id="hbTextInfo"></p>
        <details class="hb-editor hb-specific" open><summary>逐项修改文案</summary>
        ${pages.length>1?`<label>筛选页面<select data-k="textPage"><option value="">全部页面</option>${pages.map((s,i)=>`<option value="${i}">第 ${i+1} 页</option>`).join('')}</select></label>`:''}
        <div class="hb-list fields">${textRows}</div></details>`:'<p>无文本框</p>'}
        ${mediaFields.length?`<details class="hb-editor"><summary>设置固定图片</summary><div class="hb-list">${mediaFields.map(v=>tick('fixed'+v.id,'第 '+(v.page+1)+' 页 · '+esc(v.label),!!config.fields[v.target]?.fixed)).join('')}</div></details>`:''}
      </section>
      <section class="hb-group hb-extra hb-pane" data-pane="info"><h4>作品信息与隐私检查</h4>
        ${field('source','模板来源',config.source||'作者自制','maxlength="120"')}
        ${area('authorNote','设计说明（可选）',config.authorNote)}
        <p>已清理 ${scan.notes} 组备注、${scan.metadata} 项元数据、${scan.links} 条范围外跳转。检测到 ${scan.hidden} 个不可见对象、${scan.sensitive} 处敏感文字。表格与图表使用示例数据。</p>
        <p>${draft.pages} 页 · ${scan.fitted||0} 个标题字框已适配，描边和正文同步替换。</p>
      </section>
    </div>
    <div class="hb-commit"><div id="hbSaveState" role="status"></div>
      ${button('save','存到本地','wide')}${button('toPublish','下一步 · 发布 →','gold wide')}</div>`,
    `<div class="hb-preview-tools">
      <div class="hb-segment">${button('sample','模板预览')}${button('original','原稿对照')}</div>
      <div class="hb-turn" ${pages.length===1?'hidden':''}>${button('left','‹','plain')}<span id="hbPageNumber"></span>${button('right','›','plain')}</div>
    </div><div class="hb-strip" ${pages.length===1?'hidden':''}>${scene.slides.map((s,j)=>button('page'+j,String(j+1).padStart(2,'0'),'plain')).join('')}</div>
    <p class="hb-sidenote" id="hbPrivacy"></p>`);
  $('.hb-controls',body).classList.add('hb-composer');
  const btn=k=>$('[data-hb="'+k+'"]',body);
  const imgOn=im=>im?.supported&&on('img'+im.key);
  const fixed=v=>on('fixed'+v.id)&&editable(v);
  function update(){
    const media=$('#hbChosen',body);
    const count=images.filter(imgOn).length;
    media.textContent=images.length?count+' / '+images.length+' 已选':'';
    if(el('allowPhotos')){
      const chosen=photos.filter(imgOn).length;
      el('allowPhotos').indeterminate=chosen>0&&chosen<photos.length;
      el('allowPhotos').checked=!!chosen&&chosen===photos.length;
    }
    for(const im of images){
      const yes=imgOn(im);
      $('[data-media="'+im.key+'"]',body).classList.toggle('selected',!!yes);
      for(const v of mediaFields.filter(f=>f.imageKey===im.key)){
        if(!yes)el('fixed'+v.id).checked=false;
        el('fixed'+v.id).disabled=!yes;
      }
    }
    for(const name of ['sample','original','demoText','keepText']){
      const active={sample:!original,original,demoText:!config.keepText,keepText:!!config.keepText}[name];
      btn(name)?.setAttribute('aria-pressed',String(active));
    }
    if(texts.length)$('#hbTextInfo',body).textContent=config.keepText?
      '原文可继续替换。敏感和画外文字仍会隐去，表格与图表使用示例数据。':
      '未固定的文字将改成示例，保存前请核对换行和排版。';
    for(const v of texts){
      const original=(fixed(v)||config.keepText)&&editable(v);
      const copy=original?originalText(originals.get(v.target)):examples.get(v.target);
      el('example'+v.id).placeholder=copy?.slice(0,48)||'留空使用当前预览';
    }
    $('#hbPageNumber',body).textContent=(current+1)+' / '+pages.length;
    btn('left').disabled=current===0;btn('right').disabled=current===pages.length-1;
    pages.forEach((_,n)=>btn('page'+n).setAttribute('aria-pressed',String(n===current)));
    const strip=$('.hb-strip',body),focus=btn('page'+current);
    if(strip.clientWidth&&(focus.offsetLeft<strip.scrollLeft||focus.offsetLeft+focus.offsetWidth>strip.scrollLeft+strip.clientWidth)){
      strip.scrollLeft=Math.max(0,focus.offsetLeft-strip.clientWidth/2);
    }
    $('#hbPrivacy',body).textContent=original?'原稿对照仅在本机显示，提交时请核对模板预览。':
      (texts.length?(config.keepText?'保留可见原文。':'使用示例文案。'):'')+
      (images.length-count?('未勾选 '+(images.length-count)+' 项，预览中保留透明位置。'):'所选素材将在本机处理。')+' 此时尚未上传。';
    const box=$('.hb-view',body);
    if(original){draw(box,doc,assetUrl,doc.slides.indexOf(pages[current]));return;}
    const slide=structuredClone(scene.slides[current]);
    const raw=new Map();
    for(const v of mediaFields)if(v.page===current){
      const im=byKey.get(v.imageKey);
      if(imgOn(im)&&src(im))raw.set(v.target,src(im));
    }
    const assign=(target,key,prop)=>{
      if(target&&typeof target==='object'&&prop in target){target[prop]='local-'+key;}
    };
    assign(slide.background,slide.id,'image');
    for(const e of slide.elements){
      const f=fieldMap.get(fieldMap.get(e.id)?.linked||e.id),orig=originals.get(e.id);
      if(f&&f.kind!=='image'){
        const v=val('example'+f.id);
        if(fixed(f)||(!v&&config.keepText&&editable(f))){
          e.text=originalText(orig);
          if(orig?.runs)e.runs=structuredClone(orig.runs);
        }else if(v)setText(e,v);
      }
      if(e.type==='image')assign(e,e.id,'src');
      const ink=images.find(im=>im.textFills?.includes(e.id)&&imgOn(im));
      if(ink&&orig?.textFill){raw.set('ink'+e.id,src(ink));e.textFill={...orig.textFill,src:'local-ink'+e.id};}
    }
    draw(box,{theme:scene.theme,slides:[slide]},s=>raw.get(s.slice(6))||blank);
    for(const node of $$('.zp-el[data-id]',box)){
      const key=node.dataset.id,slot=fieldMap.get(key);
      if(!slot||slot.kind==='image'||slot.hidden)continue;
      const f=fieldMap.get(slot.linked||key);
      node.classList.add('hb-editable-copy');
      node.title='编辑这段文字';
      node.onclick=()=>{
        tab('words');
        const page=el('textPage');
        if(page){
          page.value=String(current);
          for(const row of $$('[data-field-page]',areaEl))row.hidden=row.dataset.fieldPage!==page.value;
        }
        const input=el('example'+f.id);
        if(input){
          input.closest('details').open=true;
          input.focus({preventScroll:true});
          const top=areaEl.getBoundingClientRect().top,y=input.getBoundingClientRect().top-top;
          if(y<78||y>areaEl.clientHeight-52)areaEl.scrollTop+=y-areaEl.clientHeight*.5;
        }
      };
    }
  }
  function remember(){
    config.source=val('source');config.authorNote=val('authorNote');
    config.credit=val('batchCredit');config.license=val('batchLicense');
    for(const v of [...texts,...mediaFields])config.fields[v.target]={fixed:fixed(v),label:val('label'+v.id)||v.label,example:val('example'+v.id),keep:!!config.keepText};
    for(const im of images){
      const ownCredit=val('credit'+im.key),ownLicense=val('license'+im.key);
      choices[im.key]={confirmed:!!imgOn(im),ownCredit,ownLicense,credit:ownCredit||config.credit,license:ownLicense||config.license};
    }
  }
  act('expandMedia',()=>{
    const folded=$('.hb-materials',body).classList.toggle('folded');
    btn('expandMedia').textContent=folded?'展开全部 '+images.length+' 项素材　⌄':'收起素材　⌃';
  });
  const step=(n)=>{
    current=n;
    const page=el('textPage');
    if(page&&page.value!==''){
      page.value=String(n);
      for(const row of $$('[data-field-page]',body))row.hidden=row.dataset.fieldPage!==page.value;
    }
    update();
  };
  act('left',()=>step(current-1));act('right',()=>step(current+1));
  pages.forEach((_,n)=>act('page'+n,()=>step(n)));
  act('original',()=>{original=true;update();});act('sample',()=>{original=false;update();});
  for(const k of ['demoText','keepText'])act(k,()=>{config.keepText=k==='keepText';original=false;update();});
  if(el('allowPhotos'))el('allowPhotos').onchange=()=>{for(const im of photos)el('img'+im.key).checked=on('allowPhotos');};
  const areaEl=$('.hb-compose-main',body);
  function tab(key){
    for(const pane of $$('.hb-pane',areaEl)){
      pane.hidden=pane.dataset.pane!==key;
      btn(pane.dataset.pane).setAttribute('aria-pressed',String(!pane.hidden));
    }
    areaEl.scrollTop=0;
  }
  for(const k of ['materials','words','info'])act(k,()=>tab(k));
  tab(images.length?'materials':'words');
  if(el('textPage'))el('textPage').onchange=()=>{
    const n=val('textPage');
    for(const row of $$('[data-field-page]',areaEl))row.hidden=n!==''&&row.dataset.fieldPage!==n;
    $('.hb-list.fields',areaEl).scrollTop=0;
    if(n!=='')step(Number(n));
  };
  let nextFrame;
  areaEl.oninput=e=>{
    if(saving)return;
    const key=e.target.dataset.k||'';
    if(!/^(img|fixed|example|allowPhotos)/.test(key)||e.target.type==='checkbox')return;
    const v=texts.find(v=>'example'+v.id===key||'fixed'+v.id===key);
    if(v){current=v.page;if(e.target.value)el('fixed'+v.id).checked=false;}
    original=false;
    cancelAnimationFrame(nextFrame);
    nextFrame=requestAnimationFrame(()=>{if(areaEl.isConnected)update();});
  };
  areaEl.onchange=e=>{if(e.target.type==='checkbox'){original=false;update();}};
  async function save(publish){
    if(saving)return;
    remember();
    if(config.project!==S.projectId||config.revision!==view().revision)throw Error('原稿已变化，请重新选择页面。');
    for(const m of Object.values(choices))if(m.confirmed&&(!m.credit||!m.license))throw Error('请填写统一署名与许可，或者为所选素材单独填写。');
    const status=$('#hbSaveState',body);
    const progress=msg=>status.textContent=msg;
    const controls=[btn('save'),btn('toPublish')];
    saving=true;areaEl.inert=true;controls.forEach(b=>b.disabled=true);
    try{
      progress('正在读取所选素材…');
      const {licenses,changed}=await fitMedia(images,choices,src,progress);
      if(!status.isConnected)return;
      progress('正在校验版式与动效…');
      await commit({...config,licenses},publish,changed);
    }finally{controls.forEach(b=>b.disabled=false);saving=false;areaEl.inert=false;progress('');}
  }
  act('save',()=>save(false));act('toPublish',()=>save(true));update();
}
