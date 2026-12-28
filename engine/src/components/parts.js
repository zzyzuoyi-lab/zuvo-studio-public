import fs from 'node:fs';
import {juryLayout,juryCatalog,juryPrompts} from '../../studio/jury-layout.js';
import {pitchCatalog,buildPitch} from './pitch.js';
import {slots} from '../../studio/static-parts/landscape.js';
import {observations} from '../../studio/static-parts/notes.js';
import {imageFiles,mediaLayers} from '../../studio/static-parts/media.js';
import {fileURLToPath} from 'node:url';
import {assemble,sets} from '../../studio/static-parts/sets.js';
import {buildPart,parts} from '../../studio/static-parts/kit.js';
import {fromPage,pageList} from '../../studio/static-parts/atlas.js';
import {componentOps,KINDS} from './catalog.js';
import {backdropOf,contrastRatio} from '../runtime/deck.js';

let pages;
function pictureFields(spec){
 return Object.fromEntries(spec.pictures.map(key=>[key,slots[key]+'（可替换为项目 assets/ 下的 PNG 或 JPG）']));
}
export const visualCatalog=Object.fromEntries(Object.values(parts).map(p=>[p.kind,{
 name:p.name,relation:p.family,source:p.source,usage:p.usage,width:p.w,height:p.h,background:p.bg,
 recommendedSets:Object.keys(sets).filter(k=>sets[k].items.some(([name])=>name===p.kind)),
 slots:'x, y, '+(p.kind==='part-case-photo'?'w (px) or scale, h (source aperture)':'w and/or h (fit in px) or scale')+
  ', accent, accent2, ink, accentInk, onAccent, surface, bg, muted, title, value, unit, keyword, prefix'+
  (p.kind==='part-mist-lines'?', labels[6]（从右往左的竖文）':'')+
  (['part-column','part-pie'].includes(p.kind)?', values[3], labels[3]':p.kind==='part-regions'?', labels[5], levels[36] (0–4)':''),
 ...(p.series?{series:p.series,fields:pictureFields(p)}:{}),
 ...(p.competition?{series:p.family,fields:{...pictureFields(p),animate:'true 启用分层动画'}}:{})
}]));
for(const spec of Object.values(sets)){
 visualCatalog[spec.kind]={name:spec.name,relation:'组合技法',background:spec.bg,source:spec.source,usage:spec.usage,
  examples:observations.flatMap(([page,key],j)=>spec.kind===key?[String(j+1).padStart(3,'0')+'.'+String(page).padStart(2,'0')]:[]),
  ...(spec.series?{series:spec.series,fields:{...(spec.heading?{title:spec.heading}:{}),...(spec.word?{value:spec.word}:{}),...pictureFields(spec)}}:{}),
  ...(spec.competition?{series:'竞赛编排',fields:{...pictureFields(spec),title:'主标题 1 至 6 字',line:'副题 1 至 15 字',keyword:'印章 1 至 2 字',labels:'三个地名或线索',window:'true 使用金线弧窗与织纹页脚',animate:'true 分层动画，false 静态'}}:{}),
  animation:'传入 data.animate=true，沿此组合的主图、题字、数据或路线分层播放。改用项目文字与素材，保留静态时省略此字段。',
  members:spec.items.map(([k,d],index)=>({index,kind:parts[k]?k:'inline',fields:Object.keys(d).filter(x=>['title','value','line','keyword','prefix','unit','labels','values'].includes(x))})),slots:'可按成员顺序传入 items 数组替换标题、数字或单项位置，整组默认 1280 × 720。可传 x、y、w、h 或 scale 等比缩放，可用 accent、ink 配色。'};
}
Object.assign(visualCatalog,pitchCatalog,juryCatalog);
visualCatalog['part-study']={name:'逐页提取的组合',relation:'结构参考',slots:'key* (e.g. 063.02), x, y, w and/or h (px) or scale, accent, accent2, ink, labels[], value'};
export function nativePart(kind,id,data){
 if(typeof id!=='string'||!/^[a-z][a-z0-9_-]{0,38}$/i.test(id))throw Error('需要有效的组件编号');
 if(Object.hasOwn(juryCatalog,kind))return juryLayout(kind,id,data);
 if(Object.hasOwn(pitchCatalog,kind))return buildPitch(kind,id,data);
 if(Object.hasOwn(sets,kind))return assemble(kind,id,data).elements;
 if(kind!=='part-study'&&Object.hasOwn(parts,kind))return buildPart(kind,id,data);
 if(kind!=='part-study')throw Error('该条目只供组合内部排版。');
 pages??=new Map(pageList(JSON.parse(fs.readFileSync(new URL('../../studio/static-parts/atlas.json',import.meta.url),'utf8'))).map(s=>[s.key,s]));
 const sample=pages.get(data.key);
 if(!sample||!sample.piece.length)throw Error('找不到可用的组合，请在静态技法的逐页索引里核对编号。');
 return fromPage(sample,id,data);
}
export function bindingsFor(kind,group,slide_id){
 if(Object.hasOwn(sets,kind))return sets[kind].items.map(([key],j)=>({kind:key,group:group+'g'+j,slide_id})).filter(x=>Object.hasOwn(parts,x.kind));
 return [{kind,group,slide_id}];
}
export function materializePhotos(elements,project){
 const cache=new Map();
 for(const e of mediaLayers(elements)){
   if(/^assets\/[\w.-]+\.(png|jpe?g)$/i.test(e.src)&&project.resolveAsset(e.src))continue;
   if(!imageFiles.has(e.src)&&!Object.hasOwn(juryPrompts,e.src))throw Error('只支持已登记的内置素材。');
   if(!cache.has(e.src)){
    const bytes=fs.readFileSync(fileURLToPath(new URL('../../previews/showcase/'+e.src,import.meta.url)));
    const prompt=juryPrompts[e.src];
    cache.set(e.src,prompt?project.addImage({name:e.src,data:bytes.toString('base64'),provenance:{
      kind:'generated',source:'Studio 竞赛案例',tool:'OpenAI ImageGen',prompt}}).src:project.addAsset(e.src,bytes));
   }
   e.src=cache.get(e.src);
 }
}
export function inheritPartText(els){
 for(const e of els){
  if(!e.text||e.role==='lettering')continue;
  e.textRole=e.textRole||(/^[\d.,:%+−\-\s]+$/.test(e.text)?'numeral':e.role==='heading'||e.fontSize>=36?'heading':'caption');
  delete e.fontFace;
 }
 return els;
}
function inheritPalette(elements,deck,slide,colors,data){
 const page={...slide,elements:[...(slide?.elements||[]),...elements]};
 for(const [index,e] of elements.entries()){
  if(!e.text||e.textFill?.type==='picture'||e.role==='backing'||data.ink)continue;
  const bg=backdropOf(deck,page,page.elements.length-elements.length+index);
  if(!bg)continue;
  const choose=(color,size,bold)=>{
   const limit=size>=24||bold&&size>=18.67?3:4.5;
   return [bg===colors.accent?colors.onAccent:null,color,colors.text,colors.onAccent,
     colors.accentInk,colors.background,'FFFFFF','000000'].find(c=>c&&contrastRatio(c,bg)>=limit)||color;
  };
  e.color=choose(e.color,e.fontSize,e.bold);
  if(e.textFill?.stops)e.textFill.stops=e.textFill.stops.map(s=>({...s,color:choose(s.color,e.fontSize,e.bold)}));
  if(e.textFill?.type==='stripes')e.textFill.color=e.color;
  if(e.runs)e.runs=e.runs.map(r=>({...r,color:choose(r.color||e.color,r.fontSize||e.fontSize,r.bold??e.bold)}));
 }
}
export function catalogOps(slide,kind,opts){
 if(Object.hasOwn(visualCatalog,kind)){
  const entry=visualCatalog[kind],deck=opts.deck||opts.project?.deck;
  const assignBackground=opts.background===true||opts.newSlide&&opts.background!==false;
  const page=deck?.slides.find(s=>s.id===slide);
  const data=opts.data||{};
  if(typeof data!=='object'||Array.isArray(data))throw Error('组件需要参数对象。');
  // A standalone overlay inherits the current slide, not the catalogue's
  // sample background. Preserve full compositions and special lettering.
  const colors=opts.inherit&&(parts[kind]||kind==='part-study')&&(opts.theme?.colors||deck?.theme?.colors);
  const background=colors?.background||entry.background||'092043';
  const surface=assignBackground?background:page?.background||background;
  const input=colors?{
    accent:colors.accent,accent2:data.accent||colors.accent2,ink:colors.text,
    accentInk:data.accent||colors.accentInk,onAccent:colors.onAccent,muted:colors.muted,faint:colors.faint,
    bg:typeof surface==='string'?surface:surface.color||background,surface:colors.surface,...data,
  }:data;
  const elements=nativePart(kind,opts.id,input);
  if(opts.project)materializePhotos(elements,opts.project);
  if(opts.inherit && (!entry.series||colors))inheritPartText(elements);
  if(colors&&deck)inheritPalette(elements,deck,{...page,background:surface},{...colors,...input},data);
  const ops=elements.map(element=>({op:'add_element',slide_id:slide,element}));
  if(assignBackground)ops.unshift({op:'set_slide',slide_id:slide,props:{background}});
  return ops;
 }
 if(!KINDS.includes(kind))throw Error('未知组件');
 return componentOps(slide,kind,opts);
}
