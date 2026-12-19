import { isDeepStrictEqual as equal } from 'node:util';
import { stepsFor } from './codec.js';

const trackable = new Set(['add_slide','add_element','update_element','move_slide','set_slide','set_deck','delete_slide','delete_element']);
const excluded = new Set(['rev','name','alt','notes','provenance','id','type']);
const motionFields = new Set(['motion','morph','transition']);
const positions = new Set(['x','y','w','h','rot','z','index']);

// Use the same undo-of-undo calculation as the editor. Only field names and
// surviving structural dependencies leave the editor. Never copy event bodies.
export function trace(project, scene, mapping) {
  const steps=stepsFor(scene);
  const {active}=project.history.effective();
  const relevant = e => mapping.has(e.element_id || e.slide_id) || e.op === 'set_deck';
  const journal=project.events.filter(e=>trackable.has(e.op));
  const records=project.history.items.filter(r=>r.revision>0);
  const fallback=(history,reason)=>({ mode:'structure', history, reason, events:0, removed:0, phases:[], steps });
  if(!records.length||!journal.length) return fallback('none','没有可对应的编辑历史，仅依据最终结构生成步骤。');
  if(records.some(r=>r.kind==='import'&&r.slides?.some(id=>mapping.has(id))))return fallback('import','PPTX 导入记录或伴随文件不能证明原始制作顺序，仅重用最终结构。');
  const byRev=new Map(records.map(r=>[r.revision,r]));
  const counts=new Map();
  for(const e of journal)counts.set(e.revision,(counts.get(e.revision)||0)+1);
  const incomplete = () => fallback('incomplete','历史、事件或最终对象无法完整对齐，已降级为结构重放。');
  if(records.length!==project.deck.revision||records.some(r=>r.ops!==counts.get(r.revision)))return incomplete();
  const sources=new Map(), final=new Map(), adds=new Map(), last=new Map();
  project.deck.slides.forEach((s,index)=>{
    sources.set(s.id,{...s,index});
    s.elements.forEach((e,z)=>sources.set(e.id,{...e,z}));
  });
  let seen=0;
  for(const e of journal) {
    if(!relevant(e))continue;
    seen++;
    const rec=byRev.get(e.revision);
    if(!rec||!active.get(rec.tx)||rec.reverts?.length||rec.kind!=='edit') continue;
    const id=e.element_id||e.slide_id||'theme', obj=e.after;
    if(e.op.startsWith('delete')) {adds.delete(id);last.delete(id);final.delete(id);continue;}
    if(e.op==='set_deck'){last.set(id,new Map([['theme',e]]));continue;}
    const pos=e.element_id?'z':'index';
    if(e.op.startsWith('add')){
      adds.set(id,e);last.set(id,new Map());final.set(id,{...obj,[pos]:e.index});continue;
    }
    if(!adds.has(id))continue;
    const props=last.get(id);
    const prev=final.get(id);
    const fields=e.op==='move_slide'?[]:e.changed||Object.keys(obj||{});
    for(const k of fields)if(!excluded.has(k)&&!equal(prev[k],obj?.[k])){props.set(k,e);prev[k]=obj?.[k];}
    if(Number.isInteger(e.index)&&e.index!==prev[pos]){props.set(pos,e);prev[pos]=e.index;}
  }
  const edits=new Map();
  function add(e,target,kind,fields=[]){
    if(!edits.has(e))edits.set(e,{target,kind,fields:[]});
    edits.get(e).fields.push(...fields);
  }
  for(const [id,target] of mapping){
    const birth=adds.get(id),source=sources.get(id);
    if(!birth||!source)return incomplete();
    const start=birth.after;
    add(birth,target,birth.element_id?'place':'page');
    for(const k of Object.keys(source)) {
      if(excluded.has(k)||['z','index','elements'].includes(k))continue;
      if(!equal(source[k],final.get(id)?.[k]))return incomplete();
    }
    for(const [field,e] of last.get(id)) {
      const was=['index','z'].includes(field)?birth.index:start[field];
      if(equal(was,source[field]))continue;
      add(e,target,motionFields.has(field)?'motion':positions.has(field)?'move':'style',[field]);
      if(birth.element_id&&!source.locked&&['x','y','w','h','rot','fontSize'].includes(field)
          &&Number.isFinite(was)&&Math.abs(was)<100000&&Number.isFinite(source[field])){
        (edits.get(e).from??={})[field]=was;
      }
    }
  }
  if(last.has('theme')) add(last.get('theme').get('theme'),'theme','theme',['theme']);
  const phases=[];
  for(const e of journal)if(edits.has(e)){
    if(phases.at(-1)?.revision!==e.revision)phases.push({revision:e.revision,actor:e.actor?.kind==='agent'?'agent':'human',edits:[]});
    phases.at(-1).edits.push(edits.get(e));
  }
  return { mode:'observed',history:'complete',reason:'按有效事务归并，省略撤销、重复及被覆盖的更改。执行步骤由最终结构生成，不推断创作动机。',events:seen,removed:seen-edits.size,phases,steps };
}
