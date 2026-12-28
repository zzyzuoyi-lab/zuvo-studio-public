// Library exchanges use the same bounded, reviewed v2 packages as slides.
// These builders accept a style allowlist, never a workbook, raw font or path.
import {applyBatch,newDeck} from '../runtime/deck.js';
import {example,styleFields,chartProblem,kinds,themes} from '../../studio/chart-model.js';
import {coverStyles,coverProperties} from '../../studio/cover-type.js';
import {check,clean,digest,user,validateTemplate} from './codec.js';
import {extract} from './template.js';

const labels={chart:'图表',cover:'封面题字',font:'字体搭配'};
const pick=(data,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(data,k)&&data[k]!=null).map(k=>[k,data[k]]));
const chartProps=['chartType',...styleFields.filter(k=>k!=='highlight'),'w','h'];
const coverProps=['titleArt','fontFace','fontSize','align'];
const fontProps=['fontFace','fontWeight','fontSize','italic','bold','letterSpacing','color'];
const clamp=(v,min,max,otherwise)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):otherwise;
const faceOf=raw=>{
  const face=clean(raw,96,'字体名称').trim();
  check(face&&!/[<>;{}"()\\]/.test(face),'字体名称含不支持的字符');
  return face;
};
export function createPreset({kind,name,style}){
  check(Object.hasOwn(labels,kind)&&style&&typeof style==='object');
  const title=clean(name,80,'样式名称').trim();check(title,'请填写模板名称');
  let background='F6F3ED',elements,fields={};
  if(kind==='chart'){
    const {chartType:k,chartTheme:t}=style;
    check(Object.hasOwn(kinds,k)&&Object.hasOwn(themes,t),'请选择图表类型与主题');
    const w=clamp(style.w,150,1280,900),h=clamp(style.h,80,720,520);
    const chart={...example(k,t),...pick(style,chartProps),w,h,x:(1280-w)/2,y:(720-h)/2};
    const invalid=chartProblem(chart);check(!invalid,invalid);
    elements=[chart];background=chart.chartBackground||themes[t].paper;
  }else if(kind==='cover'){
    check(Object.hasOwn(coverStyles,style.titleArt),'题字样式不存在');
    const art=style.titleArt;
    background=art==='ink'?'F6EEE0':art==='ember'?'370F18':art==='gold'?'16283D':'152447';
    const props=coverProperties(art,'山河万里',1104,360,style.align||'center');
    elements=[{...props,x:88,y:180,w:1104,h:360,fontFace:faceOf(style.fontFace||props.fontFace),fontSize:clamp(style.fontSize,40,248,155)}];
    fields={e1:{example:'山河万里'}};
  }else{
    const fontFace=faceOf(style.fontFace);
    const ink=style.color||'223248';
    if(/^[a-f0-9]{6}$/i.test(ink)&&[0,2,4].reduce((n,i)=>n+parseInt(ink.slice(i,i+2),16),0)>493)background='152239';
    const latin=style.latin===true;
    const first=latin?'Form & Field':'山川与远方',second=latin?'Typography    /    0123456789':'山有色，水有声。　0123456789';
    elements=[{...pick(style,fontProps),type:'text',fontFace,fontSize:clamp(style.fontSize,16,140,96),text:first,x:105,y:190,w:1070,h:206,textRole:'heading',valign:'middle',color:ink},
      {type:'text',fontFace:faceOf(style.bodyFace||fontFace),fontSize:35,text:second,x:110,y:414,w:1060,h:92,textRole:'body',color:ink}];
    fields={e1:{example:first},e2:{example:second}};
  }
  const ops=[{op:'add_slide',slide_id:'sample',background},...elements.map((e,i)=>({op:'add_element',slide_id:'sample',element:{...e,id:'item'+i}}))];
  const {deck}=applyBatch(newDeck({id:'design-preview'}),{actor:user,ops});
  const model={deck,recipes:new Set(),events:[],history:{items:[],effective:()=>({active:new Set()})}};
  const {template,scan}=extract(model,{revision:deck.revision,name:title,category:labels[kind],fields,
    source:'Studio · '+labels[kind],scope:'component',slides:['sample'],elements:elements.map((e,i)=>'item'+i)});
  if(kind==='chart'){
    // The example is generated above from hard-coded demo values only.
    const slot=template.scene.slides[0].elements[0];
    Object.assign(slot,pick(deck.slides[0].elements[0],['series','categories','title','unit','sizeTitle','yMin','yMax']));
    template.preview.digest=digest(template.scene);
    template.recipe.principle='保留图表样式和尺寸。数据为示例，可在图表库中替换或粘贴新数据。';
  }else template.recipe.principle='保留可编辑文字和字体搭配。模板只记录字体名称，不包含字体文件。';
  validateTemplate(template);
  return {template,scan};
}

// Reading styles from a mixed slide deliberately discards private text and
// labels, series values, image URLs, arbitrary notes and installation flags.
export function presetsOf(t){
  const out={chart:[],cover:[],font:[]},seen=new Set();
  const add=(kind,style)=>{
    const id=digest({kind,style});
    if(seen.has(id)||out[kind].length>=60)return;
    seen.add(id);
    out[kind].push({id,kind,style,name:t.manifest.name});
  };
  for(const page of t.scene.slides){
    const body=page.elements.find(e=>e.textRole==='body'&&e.fontFace);
    for(const el of page.elements){
      if(el.type==='chart'){
        add('chart',{chartTheme:'consulting',...pick(el,chartProps)});
      }
      if(el.titleArt&&Object.hasOwn(coverStyles,el.titleArt))add('cover',pick(el,coverProps));
      if(el.text?.trim()&&!el.titleArt&&el.fontFace){
        add('font',{...pick(el,fontProps),...(body&&body!==el?{bodyFace:body.fontFace}:{})});
      }
    }
  }
  return out;
}
