// Public examples depend on geometry and typography only. Imported slides
// often split a heading into one editable text box per character.
const length=s=>Array.from(s).length;
const samples={
  cover:['山河有韵','云起东方','山水之间','见微知著','向光而行','万物有序'],
  section:['设计思路','项目背景','研究方法','核心发现','成果展示','未来展望'],
  tag:['起承转合','春夏秋冬','探索发现','由此出发','一路同行','山高水长']
};
const english=['A new direction','Design insights','Looking ahead','Key findings','Next steps','Overview','Results','Design','Study','Plan','Art','A'];
const notes=['从最初的构想出发，在实践中寻找新的方向。','用具体的案例，呈现方案如何落地。','选取有代表性的样本，对照前后变化。','沿着时间线回顾每个阶段的进展。'];
const short=['研究背景','设计目标','实施路径','阶段成果','应用场景','主要发现','实际成效','发展方向','案例分析','用户需求','关键数据','未来计划'];
const compact=['项目发展历程','核心指标变化','需求与解决方案','设计与实施过程','阶段性成果展示','从构想到实践','探索新的可能','数据背后的故事','面向未来的设计','观察与验证'];
const coverLine=['从创意到实践，探索更多可能','以细节为起点，呈现完整的设计过程'];
function single(e){
  return e.text?.trim()&&length(e.text.trim())===1&&!/[\d０-９]/u.test(e.text.trim())&&e.opacity!==0;
}
function neighbours(boxes,start,vertical){
  const along=e=>vertical?e.y:e.x;
  const across=e=>vertical?e.x+e.w/2:e.y+e.h/2;
  const size=start.fontSize||18;
  const lane=boxes.filter(e=>Math.abs(across(e)-across(start))<size*.38&&
    Math.abs((e.fontSize||18)-size)<size*.18&&(!start.group||start.group===e.group))
    .sort((a,b)=>along(a)-along(b));
  const gap=Math.max(size,Math.min(size*1.4,vertical?start.h:start.w))*2.6;
  let left=lane.indexOf(start),right=left;
  while(left>0&&along(lane[left])-along(lane[left-1])<=gap)left--;
  while(right+1<lane.length&&along(lane[right+1])-along(lane[right])<=gap)right++;
  return lane.slice(left,right+1);
}
export function phrases(elements,pageIndex){
  const out=new Map(),seen=new Set(),boxes=elements.filter(single);
  let count=0;
  for(const start of boxes){
    if(seen.has(start))continue;
    const near=boxes.filter(e=>!seen.has(e));
    const row=neighbours(near,start,false),column=neighbours(near,start,true);
    const chain=column.length>row.length?column:row;
    if(chain.length<2||chain.length>32)continue;
    const ids=chain.map(x=>x.id);
    const pool=(start.fontSize||0)>48?(pageIndex?samples.section:samples.cover):samples.tag;
    const offset=(pageIndex+count++)%pool.length;
    let phrase='';
    for(let j=0;phrase.length<chain.length;j++)phrase+=pool[(offset+j)%pool.length];
    const center=e=>e.x+e.w/2;
    // Imported display fonts may be missing on another computer. A fallback
    // CJK glyph can fill a whole em even when the original was condensed.
    const pitch=Math.min(...chain.slice(1).map((e,i)=>center(e)-center(chain[i])));
    const fit=chain===row&&pitch>=16?Math.floor(.94*Math.min(pitch,...row.map(e=>e.w))):null;
    chain.forEach((el,i)=>{seen.add(el);out.set(el.id,{char:phrase[i],group:ids,fit});});
  }
  return out;
}

export function fitHeading(e,phrase){
  if(!phrase?.fit||e.type!=='text'||e.runs||e.rot||e.vertical||e.fontSize<36||e.fontSize<=phrase.fit)return false;
  const size=Math.max(phrase.fit,Math.round(e.fontSize*.62));
  if(!e.valign||e.valign==='top')e.y+=Math.round((e.fontSize-size)*.5);
  e.fontSize=size;
  return true;
}

export function sampleText(e,phrase,index,pageIndex,kind,max){
  const raw=e.text.trim();
  if(phrase)return phrase.char;
  // A long source string can be a condensed Latin label padded with spaces.
  // Its character count is not the number of full-width glyphs that will fit.
  const latin=kind!=='number'&&/[a-z]/i.test(raw)&&/^[\x20-\x7e’·–—]+$/i.test(raw);
  const em=Math.max(e.fontSize||18,...(e.runs||[]).map(r=>r.fontSize||0));
  const pad=2*(e.padding??(e.type==='shape'?8:4));
  const width=(e.vertical?e.h:e.w)-pad,height=(e.vertical?e.w:e.h)-pad;
  const perLine=Math.max(1,Math.floor(width/(em*(latin ? 0.75 : 1.04)+Math.max(0,e.letterSpacing||0))));
  const lines=latin?1:Math.max(1,Math.floor(height/(em*(e.lineHeight||1.25))));
  const n=Math.min(length(raw),max,perLine*lines);
  if(kind==='number'){
    const val=String(1+index%9);
    if(n===1)return val;
    if(n===2)return '0'+val;
    const example=raw.includes('%')?'36%':raw.includes('％')?'36％':'128';
    return example.slice(0,n);
  }
  if(latin){
    const fits=english.filter(x=>x.length<=n);
    return fits[(index+pageIndex)%Math.min(3,fits.length)];
  }
  if(n===1)return '序景承启思行远境'[index%8];
  if(n===2)return ['背景','方法','目标','进展','成果','计划'][index%6];
  if(n===3)return ['出发点','新思路','下一步','关键词'][index%4];
  const c=index+pageIndex*3;
  if(pageIndex===0&&e.y>560&&e.w<360&&e.fontSize<34&&n<=11)return e.x<600?'汇报人':'演示日期';
  if(n<=5)return short[c%short.length];
  const pick=(rows)=>{const options=rows.filter(x=>x.length<=n);return options[c%options.length];};
  if(n<=13)return pick(compact)||short[c%short.length];
  if(e.textRole==='heading'||e.fontSize>=36)return pick(['把想法变成可行的方案','从问题出发寻找答案','看见变化背后的规律']);
  return pick(!pageIndex?coverLine:notes)||pick(compact)||short[c%short.length];
}

// One printed line may be two objects: an outlined silhouette and the glyphs
// above it. Keep their geometry and effects, but give them one editing value.
export function textLayers(elements){
  const groups=new Map(),members=new Map();
  for(const el of elements){
    if(!el.group||!el.text?.trim()||el.opacity===0)continue;
    const key=JSON.stringify([el.group,el.text,el.align,el.vertical,el.rot||0]);
    const list=groups.get(key)||[];
    const size=el.fontSize||18;
    const peer=list.find(p=>Math.abs(size-(p.fontSize||18))<=1&&
      Math.abs((el.y+el.h/2)-(p.y+p.h/2))<=Math.max(3,size*.12)&&
      Math.abs((el.x+el.w/2)-(p.x+p.w/2))<=Math.max(3,size*.18)&&
      Math.min(el.w,p.w)>=Math.max(el.w,p.w)*.7&&
      (el.textOutline||p.textOutline||el.shadow||p.shadow||el.type!==p.type||el.color!==p.color));
    if(peer)members.set(el.id,peer.id);
    else{list.push(el);groups.set(key,list);}
  }
  return members;
}
