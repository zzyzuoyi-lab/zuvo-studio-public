import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { applyBatch, newDeck, validateDeck } from '../runtime/deck.js';
import { check,clean,unsafe,issue,addImage,blank,stepsFor,operations,user,MAX_OPS,digest,hash,validateTemplate,pack,sceneOf,assetRefs } from './codec.js';
import { trace } from './workflow.js';

const size = text=>Array.from(text).length;
const colors = /^[A-F0-9]{6}$/i;
const entries = o=>Object.entries(o||{});
const paletteOf = scene=>{
  const set=new Set(Object.values(scene.theme.colors));
  function walk(o) {
    for (const [k,v]of entries(o)){
      if(v&&typeof v==='object') walk(v);
      if(['background','fill','color','lineColor','textFill','headerFill'].includes(k)&&typeof v==='string'&&colors.test(v))set.add(v);
    }
  }
  walk(scene.slides);return [...set].slice(0,60);
};
export function revision(p,v) {
  if(p.deck.revision!==v)issue('文稿已变更，请刷新后重新选择范围。','STALE_REVISION');
}
export function selection(p,o={}) {
  revision(p,o.revision);
  const scope=o.scope||'deck';
  check(['deck','pages','component','technique'].includes(scope));
  const ids=o.slides||[],els=o.elements||[];
  check(Array.isArray(ids)&&Array.isArray(els));
  const slides=p.deck.slides.filter(s=>scope==='deck'||ids.includes(s.id));
  check(slides.length && (scope==='deck'||ids.length===slides.length),'请选择有效页面');
  const filter=scope==='component'||scope==='technique';
  if(filter){
    check(els.length>0 && els.every(id=>slides.some(s=>s.elements.some(e=>e.id===id))),'请选中要复用的对象');
    if(scope==='component')check(slides.length===1,'组件只接受单页选区');
  }
  let count=0;
  const map=new Map();
  const pages=slides.map((s,i)=>{
    map.set(s.id,'s'+(i+1));
    const elements=filter?s.elements.filter(e=>els.includes(e.id)):s.elements;
    check(!filter||elements.length,'每个选中页面至少需要一个对象');
    for(const e of elements)map.set(e.id,'e'+(++count));
    return {...s,elements};
  });
  check(count&&count<=1900&&pages.length<=80,'范围须为 1–80 页、最多 1900 个对象');
  return {scope,pages,map};
}
function sourceBytes(p,src){
  if(/^data:image\/(?:png|jpeg);base64,/.test(src))return Buffer.from(src.split(',')[1],'base64');
  check(/^assets\/[A-Za-z0-9_-]+\.(?:jpe?g|png|mp4)$/i.test(src),'仅支持已授权 PNG、JPEG 或 MP4');
  const f=p.resolveAsset(src);
  check(f && !fs.lstatSync(f).isSymbolicLink() && path.dirname(fs.realpathSync(f))===fs.realpathSync(p.assetsDir)
    &&fs.statSync(f).size<=8*1024*1024,'本地图片缺失或超出限制');
  return fs.readFileSync(f);
}
function writeText(e,text){
  e.text=text;
  if(e.runs){
    const chars=[...text],total=e.runs.reduce((n,r)=>n+size(r.text),0)||1;
    let cursor=0,pos=0;
    e.runs=e.runs.map((r,i)=>{
      pos+=size(r.text);
      const end=i===e.runs.length-1?chars.length:Math.round(chars.length*pos/total);
      const part=chars.slice(cursor,end).join('');cursor=end;return {...r,text:part};
    }).filter(r=>r.text);
    if(!e.runs.length)delete e.runs;
  }
}
function maxLength(e){
  const fs=Math.max(e.fontSize||18,...(e.runs||[]).map(r=>r.fontSize||0));
  const inner=e.padding??(e.type==='shape'?8:4);
  const line=Math.max(1,Math.floor(((e.vertical?e.h:e.w)-inner*2)/(fs+Math.max(0,e.letterSpacing||0))));
  const rows=Math.max(1,Math.floor(((e.vertical?e.w:e.h)-inner*2)/(fs*(e.lineHeight||1.25))));
  return Math.min(5000,Math.max(size(e.text),line*rows));
}
function sourceRole(e){
  return /^(?:title|hero|eyebrow|image|number|note|label|body|heading|caption|subject|kpi|value|background|subtitle|decoration|chart|card|meta|rule)(?:[_-][a-z]{1,16})?\d*$/.test(e.role||'')?e.role:e.textRole||e.layer||e.type;
}
function denied(e){return e.opacity===0||e.w===0||e.h===0||e.x+e.w<=0||e.y+e.h<=0||e.x>=1280||e.y>=720;}
function relies(p,ids){
  const found=new Set([p.deck.theme.motion_recipe]);
  for(const plan of p.design?.plans||[])for(const app of plan.applications||[]){
    if([...app.slide_ids,...app.element_ids].some(id=>ids.has(id)))found.add(app.recipe_id);
  }
  return [...found].filter(id=>id&&p.recipes.has(id)&&!id.startsWith('community.')).slice(0,20);
}

export function extract(p,o) {
  const {scope,pages,map}=selection(p,o);
  const fonts=new Set(), aliases=new Map(), assets=[], variables=[],fields=[],images=[];
  const scan={notes:0,metadata:0,hidden:0,sensitive:0,links:0,unlicensed:0,video:0,paths:0};
  const fieldsById=o.fields||{},licenses=o.licenses||{};
  const anon=(value,prefix)=>{
    const key=prefix+value;
    if(!aliases.has(key))aliases.set(key,prefix+(aliases.size+1));return aliases.get(key);
  };
  const theme={fontFace:p.deck.theme.fontFace||'Microsoft YaHei',colors:{...newDeck().theme.colors,...p.deck.theme.colors}};
  for(const key of ['type','direction','motion_recipe']) if(p.deck.theme[key])theme[key]=structuredClone(p.deck.theme[key]);
  fonts.add(theme.fontFace);
  for(const r of Object.values(theme.type||{}))fonts.add(r.face);
  const imageMap=new Map();
  const image=(raw,id,element,role,videoKey)=>{
    // A video placeholder must never renumber the photos the author approved.
    let ref=imageMap.get(raw);
    if(videoKey){
      scan.unlicensed++;
      ref={key:videoKey,approved:false,src:addImage(assets,blank,{license:'CC0',credit:'Zuvo 占位图'})};
    }else if(!ref){
      const key='image'+(imageMap.size+1);
      const permitted=licenses[key], supported=/^(?:assets\/[A-Za-z0-9_-]+\.(?:jpg|png|jpeg)|data:image\/(?:png|jpeg);base64,)/i.test(raw);
      const approved=permitted?.confirmed===true&&supported;
      if(!approved)scan.unlicensed++;
      const src=approved?addImage(assets,sourceBytes(p,raw),permitted):addImage(assets,blank,{license:'CC0',credit:'Zuvo 占位图'});
      ref={key,src,approved};imageMap.set(raw,ref);
      images.push({key,supported,approved,preview:supported&&raw.startsWith('assets/')?raw:null});
    }
    // The text remains the editable variable. Embedded ink still needs a licence.
    if(role==='textFill'&&!element)return ref.approved?ref.src:null;
    const a=assets.find(a=>a.src===ref.src),v={id:'v'+id,target:id,kind:'image',label:'图片 '+(images.findIndex(im=>im.key===ref.key)+1),role,aspect:ref.approved?a.w/a.h:(element?.w||1280)/(element?.h||720),fit:element?.fit||'cover',fixed:!!fieldsById[id]?.fixed&&ref.approved};
    fields.push({...v,imageKey:ref.key});
    variables.push(v);
    return ref.src;
  };
  const slides=pages.map(s=>{
    const slide={id:map.get(s.id),elements:[]};
    if(s.notes)scan.notes++;
    if(s.title)scan.metadata++;
    if(s.background){
      slide.background=structuredClone(s.background);
      if(s.background.image)slide.background.image=image(s.background.image,slide.id,null,'background');
    }
    if(s.transition&&scope!=='component')slide.transition=structuredClone(s.transition);
    for(const original of s.elements){
      const id=map.get(original.id);
      const e=structuredClone(original);
      for(const k of ['name','alt','provenance','rev']){if(k!=='rev'&&e[k])scan.metadata++;delete e[k];}
      e.id=id;
      if(e.group)e.group=anon(e.group,'g');
      if(e.morph)e.morph=anon(e.morph,'m');
      if(e.role)e.role=sourceRole(e);
      if(e.link){if(map.get(e.link.slide)?.startsWith('s'))e.link.slide=map.get(e.link.slide);else {scan.links++;delete e.link;}}
      if(e.fontFace)fonts.add(e.fontFace);
      for(const r of (e.runs||[]))if(r.fontFace)fonts.add(r.fontFace);
      const hidden=denied(e);
      if(hidden)scan.hidden++;
      if(e.textFill?.type==='picture'){
        const src=!hidden&&image(e.textFill.src,id,null,'textFill');
        if(src)e.textFill.src=src;else delete e.textFill;
      }
      if(e.type==='video'){
        scan.video++;
        const key='video'+scan.video,permit=licenses[key];
        const supported=!hidden&&/^assets\/[A-Za-z0-9_-]+\.mp4$/i.test(e.src);
        const approved=permit?.confirmed===true&&supported;
        images.push({key,supported,approved,video:true,preview:supported?e.poster:null});
        if(approved){
          e.src=addImage(assets,sourceBytes(p,e.src),permit,true);
          e.muted=true;
          if(e.poster&&/\.(?:png|jpe?g)$/i.test(e.poster))e.poster=addImage(assets,sourceBytes(p,e.poster),permit);
          else delete e.poster;
        }else{
          e.type='image';
          e.src=image(null,id,e,sourceRole(e),key);
          for(const k of ['poster','videoAspect','muted','loop'])delete e[k];
        }
      }else if(e.type==='image')e.src=image(e.src,id,e,sourceRole(e));
      if(e.type==='table'){
        e.rows=e.rows.map((row,i)=>row.map((_,j)=>i?'–':'列 '+(j+1)));
        scan.metadata++;
      }
      if(e.type==='chart'){
        e.categories=e.categories.map((_,i)=>'类别 '+(i+1));
        e.series=e.series.map((ser,i)=>({name:'系列 '+(i+1),values:ser.values.map((_,j)=>(i+1)*(j+1))}));
        delete e.unit;delete e.title;delete e.yMin;delete e.yMax;scan.metadata++;
      }
      if(e.runs)e.text=e.runs.map(r=>r.text).join('');
      if(typeof e.text==='string'&&e.text.trim()){
        const spec=fieldsById[id]||{}, sensitivity=unsafe.test(e.text);
        if(sensitivity)scan.sensitive++;
        if(/(?:[A-Z]:[\\/]|https?:|\/home\/)/i.test(e.text))scan.paths++;
        const kind=/^[-+%\d,.，：:。%％￥$ ]+$/.test(e.text)?'number':'text';
        const role=sourceRole(e), n=variables.length+1;
        const label=clean(spec.label||((kind==='number'?'数字':e.textRole==='heading'||e.fontSize>=42?'标题':'正文')+' '+n),64);
        const max=maxLength(e),fixed=!!spec.fixed&&!sensitivity&&!hidden;
        const v={id:'v'+id,target:id,kind,label,role,max,fixed};
        fields.push({...v,sensitive:sensitivity,hidden,source:original.id});
        variables.push(v);
        if(!fixed){
          const example=clean(spec.example||'',max);
          if(example&&kind==='number')check(/^[-+%\d,.，：:。%％￥$ ]+$/.test(example),'数字示例须为数字');
          writeText(e,example||(kind==='number'?'0':[...label].slice(0,Math.min(max,size(e.text),12)).join('')));
        }
      }
      if(e.type==='image'&&hidden){
        e.src=addImage(assets,blank,{license:'CC0',credit:'Zuvo 占位图'});
        variables.at(-1).fixed=false;
      }
      slide.elements.push(e);
    }
    return slide;
  });
  const scene={theme,slides};
  const used=assetRefs(scene);
  const workflow=trace(p,scene,map);
  const manifest={name:clean(o.name||'未命名模板',80),category:clean(o.category||'通用',30),version:1,
    compatibility:'zuoyi-ppt.deck/1',scope,revision:o.revision,source:clean(o.source||'作者自制',120),
    fonts:[...fonts].filter(Boolean),palette:paletteOf(scene)};
  const recipe={title:manifest.name,origin:'structure',applicable:scope==='component'?'单页选区':'同类版面',
    avoid:'文字超过容量时请调整变量；替换图片需检查裁切。',principle:'保留层级、内容框、动画目标和跨页配对。',variation:'替换内容和色板，不改变对象关系。',
    author:clean(o.authorNote||'',450),inferences:[],variables:variables.map(v=>v.id),
    steps:workflow.steps.map(s=>s.action),depends:relies(p,map)};
  const t={format:'zuvo.template',version:2,manifest,scene,workflow,variables,recipe,assets:assets.filter(a=>used.has(a.src)),
    preview:{engine:'studio',pages:slides.map(s=>s.id),digest:digest(scene)}};
  const {issues}=validateTemplate(t);pack(t);
  return {template:t,scan,fields,images,issues};
}

// Layout variation is deterministic. Reflect whole columns, not letterforms.
// Objects sharing the same left edge remain aligned; paths and complex masks
// intentionally make this operation unavailable.
export function parameters(scene){
  const all=scene.slides.flatMap(s=>s.elements);
  const timed=scene.slides.some(s=>s.transition)||all.some(e=>e.motion);
  const halves=scene.slides.every(s=>s.elements.some(e=>e.type==='image'&&e.w>420&&e.h>=600)
    &&s.elements.every(e=>!e.path&&!e.rot&&!e.rot3d&&![e.motion||[]].flat().some(m=>m.path)));
  return {pace:timed?[0.6,1.6]:null,swap:halves};
}
function vary(scene,tempo,swap){
  const params=parameters(scene);
  check(typeof tempo==='number'&&tempo>=0.6&&tempo<=1.6&&(!swap||params.swap),'不支持此变化参数');
  const speed=(v,limit,min=0)=>Math.max(min,Math.min(limit,Math.round(v/tempo)));
  const opposite=d=>d==='left'?'right':d==='right'?'left':d;
  for(const s of scene.slides){
    if(s.transition){
      s.transition.duration=speed(s.transition.duration,10000,100);
      if(s.transition.advanceAfter!==undefined)s.transition.advanceAfter=speed(s.transition.advanceAfter,600000);
      if(swap&&s.transition.direction)s.transition.direction=opposite(s.transition.direction);
    }
    const widths=new Map();
    for(const e of s.elements)widths.set(e.x,Math.max(e.w,widths.get(e.x)||0));
    for(const e of s.elements){
      if(swap)e.x=1280-e.x-widths.get(e.x);
      for(const m of [e.motion||[]].flat()){
        if(m.delay!==undefined)m.delay=speed(m.delay,10000);
        m.duration=speed(m.duration,60000,100);
        if(swap&&m.direction)m.direction=opposite(m.direction);
      }
    }
  }
}

export function instantiate(t,{values={},palette={},theme:custom,into,index,tempo=1,swap=false}={},target) {
  validateTemplate(t);
  check(values && typeof values==='object'&&palette&&typeof palette==='object');
  const scene=structuredClone(t.scene);
  if(tempo!==1||swap)vary(scene,tempo,swap);
  const prefix='t'+crypto.randomBytes(7).toString('hex')+'_';
  const node=new Map(scene.slides.flatMap(s=>[[s.id,s],...s.elements.map(e=>[e.id,e])]));
  const assets=structuredClone(t.assets);
  for(const [id,value]of entries(values)){
    const v=t.variables.find(v=>v.id===id);
    check(v&&!v.fixed,'未知或不可替换的字段');
    const e=node.get(v.target);
    if(v.kind==='image'){
      check(typeof value==='string'&&/^data:image\/(?:jpeg|png);base64,/.test(value),'请选择 PNG/JPEG 图片');
      const src=addImage(assets,Buffer.from(value.split(',')[1],'base64'),{credit:'本地替换',license:'local only'});
      if(e.type){e.src=src;e.fit=v.fit==='stretch'?'cover':v.fit;delete e.crop;}
      else e.background.image=src;
    }else{
      check(typeof value==='string'&&size(value)<=v.max&&value.trim(),v.label+' 最多 '+v.max+' 个字符');
      if(v.kind==='number')check(/^[-+%\d,.，：:。%％￥$ ]+$/.test(value),'请输入数字');
      writeText(e,value);
    }
  }
  const cmap=new Map(entries(palette));
  for(const [k,c] of cmap)check(t.manifest.palette.includes(k)&&typeof c==='string'&&colors.test(c),'无效的颜色');
  function recolor(obj){
    for(const [k,v]of entries(obj)){
      if(v&&typeof v==='object')recolor(v);
      else if(!['text','role','id','name','title','group','morph','src','image','fontFace'].includes(k)&&cmap.has(v))obj[k]=cmap.get(v);
    }
  }
  recolor(scene);
  if(custom) {
    check(typeof custom==='string'&&colors.test(custom)); scene.theme.colors.accent=custom;
  }
  if(into)check(t.manifest.scope==='component'&&target.slides.some(s=>s.id===into),'只能向已有页插入组件');
  const used=assetRefs(scene),files=new Map();
  for(const a of assets.filter(a=>used.has(a.src))){
    const name='template-'+a.sha.slice(0,22);
    files.set(a.src,{name:name+'.'+a.src.split('.').at(-1),src:'assets/'+name+'-'+a.sha.slice(0,8)+'.'+a.src.split('.').at(-1),data:a.data});
  }
  for(const s of scene.slides){
    s.id=prefix+s.id;
    if(s.background?.image)s.background.image=files.get(s.background.image).src;
    for(const e of s.elements){
      for(const k of ['id','group','morph'])if(e[k])e[k]=prefix+e[k];
      if(e.link)e.link.slide=into||prefix+e.link.slide;
      if(e.src)e.src=files.get(e.src).src;
      if(e.textFill?.type==='picture')e.textFill.src=files.get(e.textFill.src).src;
      if(e.poster)e.poster=files.get(e.poster).src;
      if(target.slides.length){
        const role=scene.theme.type?.[e.textRole];
        if((e.text||e.runs)&&!e.fontFace)e.fontFace=role?.face||scene.theme.fontFace;
        if(e.text&&!e.color)e.color=scene.theme.colors.text;
      }
    }
  }
  const ops=operations(scene,stepsFor(scene),{theme:!target.slides.length&&!into,into,index,atomic:true});
  const preview=applyBatch(target,{actor:user,ops,base_revision:target.revision},{maxOps:MAX_OPS}).deck;
  const ids=scene.slides.map(s=>s.id);
  const issues=validateDeck(preview).issues.filter(i=>ids.includes(i.slide_id)||into===i.slide_id);
  check(!issues.some(i=>i.level==='error'),'替换后布局不合法，请检查字段长度与对象边界');
  return {ops,files,slides:into?[into]:ids,issues,preview};
}
