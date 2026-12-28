// Server-internal capability. JSON submissions cannot supply this key. The
// instance is recorded only after the native builder's entire batch commits.
export const builtComponent = Symbol('component from catalog');
export const componentRule='新稿至少在同一页用两种不同内置组件搭配。先用 zppt_list_components 选型，再分两次用 zppt_add_component，传不同的 kind 与 id，保留可见的分组。静态小件 part-* 的 data 可传 x、y、w、h 或 scale 等比缩放，传 accent、ink 覆盖主题配色。已有页面用 background:false。也可用 mix-* 一次放入按实测关系编排的多个部件，组合按实际成员核验。重复相同类型、只填分组名、隐藏或已删除都不计。';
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
 return {ready:[...counted.values()].some(s=>s.length>=2),visible:details};
}
export function componentIssues(deck,plan,events){
 const report=mixture(deck,plan,events);
 if(report.ready)return [];
 const seen=report.visible.map(r=>r.slide_id+' / '+r.kind).join('、');
 return [{level:'quality',code:'COMPONENT_COMBINATION_REQUIRED',slide_id:null,element_id:null,
  message:componentRule+' 当前可计入的组件为'+(seen||'零项')+'。',visible:report.visible}];
}
