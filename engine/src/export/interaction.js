import {createHash} from 'node:crypto';
import {profitAt,scenarioConfig,scenarioRuntime,isDeparture} from '../../studio/scenario.js';

export const hash=b=>createHash('sha256').update(b).digest('hex');
export const hasInteraction=deck=>deck.slides.some(s=>s.elements.some(e=>e.scenario||e.link));

export function interactionPlan(deck) {
  const widgets=[],links=[],targets=new Map(deck.slides.map((s,i)=>[s.id,i+1]));
  for(const [i,slide] of deck.slides.entries()) {
    for(const el of slide.elements) {
      if(el.link) {
        const to=targets.get(el.link.slide);
        if (!to) throw Error('第 '+(i+1)+' 页有不存在的跳转目标。');
        const button=isDeparture(el);
        if(button && (el.rot||el.rot3d||el.motion||el.w<80||el.h<30||el.x<0||el.y<0||el.x+el.w>1280.01||el.y+el.h>720.01))
          throw Error('请将交互跳转按钮放在画布内，保持水平并使用自带的逐字离场动画。');
        links.push({page:i+1,id:el.id,to,on:el.link.on||'click',
          ...(button?{x:el.x,y:el.y,w:el.w,h:el.h,caption:el.text}:{})});
      }
      if(!el.scenario)continue;
      const {x,y,w,h}=el;
      const config=scenarioConfig(el.scenario);
      const overlaps=other=>other.x<x+w && other.x+other.w>x && other.y<y+h && other.y+other.h>y;
      const above=slide.elements.slice(slide.elements.indexOf(el)+1);
      if(above.some(overlaps))throw Error('第 '+(i+1)+' 页有对象盖在试算区上。请将试算组件置顶或移开遮挡。');
      if(slide.elements.some(other=>other.link && overlaps(other)))
        throw Error('第 '+(i+1)+' 页有跳转对象与试算区重叠。');
      widgets.push({page:i+1,id:el.id,x,y,w,h,config});
    }
  }
  return {version:1,pages:deck.slides.length,widgets,links};
}

// For every saved state exercise start, both ends of each control and reset.
export function checkpoints({config:s}){
  return [[null,0],['price',0],['price',s.ceiling],['units',0],['units',s.capacity],
    ['cost',0],['cost',s.ceiling],[null,0]].map(([key,value])=>profitAt(key?{...s,[key]:value}:s));
}

export const probe=`(box=>{
 const out=[];
 const saved=()=>out.push(JSON.parse(box.dataset.result));
 const reset=()=>box.querySelector('[data-reset]').click();
 reset();saved();
 for(const key of ['price','units','cost']){
   const slider=box.querySelector('[data-field='+key+']');
   for (const n of [slider.min,slider.max]){
     reset();slider.value=n;slider.dispatchEvent(new Event('input',{bubbles:true}));saved();
   }
 }
 reset();saved();return out;
})`;

export async function embedInteraction(zip,deck) {
  if(!hasInteraction(deck))return;
  // Keep the document useful as a native slide even if the host is unavailable.
  // Invalid or covered areas are rejected by the interactive exporter separately.
  let plan;
  try{plan=interactionPlan(deck)}catch{return}
  const data=Buffer.from(JSON.stringify(plan)).toString('base64');
  const runtime=Buffer.from(scenarioRuntime()).toString('base64');
  zip.file('ppt/zuvo/interaction.xml','<?xml version="1.0" encoding="UTF-8"?><zuvo xmlns="urn:zuvo:interaction:v1"><data>'+data+'</data><runtime>'+runtime+'</runtime></zuvo>');
  const key='ppt/_rels/presentation.xml.rels';
  const rels=await zip.file(key).async('string');
  zip.file(key,rels.replace('</Relationships>','<Relationship Id="rIdZuvoInteractive" Type="urn:zuvo:interaction:v1" Target="zuvo/interaction.xml"/></Relationships>'));
}
