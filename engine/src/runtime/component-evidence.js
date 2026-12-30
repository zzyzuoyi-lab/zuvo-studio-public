// Server-internal capability. JSON submissions cannot supply this key. The
// instance is recorded only after the native builder's entire batch commits.
export const builtComponent = Symbol('component from catalog');
export const componentRule='普通新稿至少在同一页搭配两种不同组件。可用 zppt_add_component 添加不同 kind、mix-* 组合，或使用结构不同的自定义组。自定义组需在本计划内创建，用同一 group 绑定至少两个可见对象，含文字、图片、视频、表格或图表。重复、空组、隐藏和被遮挡的对象不计。纯画报、摄影集和艺术海报免除此项。';
export const stageRule='统一字体可跨页一次提交，所有 update_element 只能设置相同的 fontFace，或统一设为 null 恢复主题字体。其他视觉修改每批限一页。';

// Match the requested deliverable, not arbitrary slide contents, file names,
// or an agent's unsupported claim that a normal deck needs no verification.
export function componentPolicy(intent=''){
 const text=String(intent).replace(/(?:不要|无需|不做|不是|不用|避免|不需要|拒绝|不采用|非|\b(?:not|no|without|avoid)\b)\s*(?:制作|做成|做|用|an?\s+)?(?:纯画报|摄影集|艺术海报|photo\s*(?:book|album)|art poster|pictorial)/gi,'');
 const exempt=/(?:纯画报|摄影集|艺术海报|\b(?:photo\s*(?:book|album)|photography portfolio|art poster|pure pictorial)\b)(?!\s*(?:的?风格|参考|案例分析|市场分析|行业报告|研究报告|设计教程|style|reference))/i.test(text);
 return {required:!exempt,minimum:exempt?0:2,message:exempt?
  '画报、摄影集或艺术海报免除同页组件组合要求，仍需检查素材、排版、配方和动效。':componentRule};
}
export function recordComponents(plan,result,components){
 if(!components?.length)return;
 const adds=new Map(result.events.filter(e=>e.op==='add_element').map(e=>[e.element_id,e.after]));
 for(const {kind,group,slide_id}of components){
   const members=[...adds.values()].filter(e=>e.group===group).map(e=>({
    id:e.id,type:e.type,role:e.role,shape:e.shape,hasText:!!e.text?.trim()
   }));
   if(!members.length||kind==='part-study')continue;
   (plan.components??=[]).push({kind,group,slide_id,revision:result.revision,members});
 }
}
function covers(e,b){
 if(e.rot||e.rot3d||(e.opacity??1)<.98)return false;
 const solid=typeof e.fill==='string'?/^[A-Fa-f0-9]{6}$/.test(e.fill):e.fill?.stops?.every(x=>(x.opacity??1)>=.98);
 if(!(e.type==='shape'&&e.shape==='rect'&&solid)&&!(e.type==='image'&&!e.clip&&e.fit==='cover'))return false;
 return e.x<=b.x&&e.y<=b.y&&e.x+e.w>=b.x+b.w&&e.y+e.h>=b.y+b.h;
}
function live(e,ref,group){
 if(!e||e.group!==group||ref.type!==e.type||ref.role!==e.role||ref.shape!==e.shape||(e.opacity??1)<.12)return false;
 if(ref.hasText&&!e.text?.trim())return false;
 if(e.type==='text'&&(!e.text?.trim()||(e.fontSize??18)<8))return false;
 if(e.type==='shape'&&!e.text?.trim()&&(!e.lineColor||e.lineColor==='none'||e.lineWidth===0)&&
   (!e.fill||e.fill==='none'||e.fill==='slide-bg'||e.fill?.stops?.every(t=>(t.opacity??1)<.12)))return false;
 const w=Math.max(e.w,e.width||0),h=Math.max(e.h,e.width||0);
 const x=Math.max(0,e.x),y=Math.max(0,e.y),cw=Math.min(1280,e.x+w)-x,ch=Math.min(720,e.y+h)-y;
 if(cw<=0||ch<=0||cw*ch<Math.max(8,.45*w*h))return false;
 return {x,y,w:cw,h:ch};
}
export function mixture(deck,plan,events=[]){
 const rule=componentPolicy(plan?.componentIntent??plan?.intent);
 if(!rule.required)return {ready:true,exempt:true,visible:[]};
 const counted=new Map(),details=[];
 const created=new Map();
 for(const e of events)if(e.op==='add_element'||e.op==='delete_element')created.set(e.element_id,e.revision);
 for(const entry of plan?.components||[]){
  const {slide_id,kind,group,members,revision}=entry;
  const slide=deck.slides.find(s=>s.id===slide_id);
  if(!slide)continue;
  const ids=new Map(slide.elements.map((e,i)=>[e.id,i]));
  const visible=[];
  for(const ref of members){
   if((created.get(ref.id)??revision)>revision)continue;
   const i=ids.get(ref.id),el=slide.elements[i],b=live(el,ref,group);
   if(!b||slide.elements.slice(i+1).some(up=>up.group!==group&&covers(up,b)))continue;
   visible.push(b);
  }
  // Faint edge highlights can be intentional. For a two-piece component both
  // must still exist and the main face must be visible.
  if(members.length<2||visible.length<Math.ceil(members.length*.5))continue;
  if(members.length===2 && members.some(ref=>!ids.has(ref.id)||(created.get(ref.id)??revision)>revision))continue;
  if(visible.length===1&&kind!=='part-arrow')continue;
  const w=Math.max(...visible.map(b=>b.x+b.w))-Math.min(...visible.map(b=>b.x));
  const h=Math.max(...visible.map(b=>b.y+b.h))-Math.min(...visible.map(b=>b.y));
  if(w*h<320||Math.max(w,h)<20)continue;
  const items=counted.get(slide_id)||[];
  if(!items.some(x=>x.kind===kind||x.group===group)){
   const row={kind,group,slide_id,members:visible.length};
   items.push(row);details.push(row);counted.set(slide_id,items);
  }
 }
 // Raw group names alone are insufficient. Count genuine editable groups
 // built in this plan, without double-counting or reviving catalog groups.
 const revisions=new Set(plan?.revisions);
 const reserved=new Set((plan?.components||[]).map(c=>c.group));
 if(revisions.size)for(const slide of deck.slides){
  const groups=new Map();
  slide.elements.forEach((el,i)=>{
    if(!el.group||reserved.has(el.group)||!revisions.has(created.get(el.id)))return;
    const box=live(el,el,el.group);
    if(!box||slide.elements.slice(i+1).some(up=>covers(up,box)))return;
    const type=el.text?.trim()?'text':el.type;
    const group=groups.get(el.group)||[];
    group.push({type,box});groups.set(el.group,group);
  });
  const entries=counted.get(slide.id)||[];
  for(const [group,parts]of groups){
    if(parts.length<2||!parts.some(p=>['text','image','video','chart','table'].includes(p.type)))continue;
    const types=parts.map(p=>p.type).sort();
    if(new Set(types).size<2)continue;
    const boxes=parts.map(p=>p.box);
    const w=Math.max(...boxes.map(b=>b.x+b.w))-Math.min(...boxes.map(b=>b.x));
    const h=Math.max(...boxes.map(b=>b.y+b.h))-Math.min(...boxes.map(b=>b.y));
    if(w*h<320||Math.max(w,h)<20)continue;
    const kind='custom:'+Array.from(new Set(types)).join('+');
    if(entries.some(x=>x.kind===kind))continue;
    const row={kind,group,slide_id:slide.id,members:parts.length};
    entries.push(row);details.push(row);
  }
  counted.set(slide.id,entries);
 }
 return {ready:[...counted.values()].some(s=>s.length>=rule.minimum),visible:details};
}
export function componentIssues(deck,plan,events){
 const report=mixture(deck,plan,events);
 if(report.ready)return [];
 const seen=report.visible.map(r=>r.slide_id+' / '+r.kind).join('、');
 return [{level:'quality',code:'COMPONENT_COMBINATION_REQUIRED',slide_id:null,element_id:null,
  message:componentRule+' 当前可计入的组件为'+(seen||'零项')+'。',visible:report.visible}];
}
