// One native scene per judging question. The gallery and the agent builder
// share the same geometry. The demonstration art is opt-in for this subject.
import {pen,gradient as g,paint} from './static-parts/draw.js';
import {riceLetters} from './rice-lettering.js';

export const juryMedia = {
  air:'m-07f073bb09b006.png', kit:'m-fa51b0ce04649f.png', mist:'m-e0c3e339b14fb4.png'
};
export const juryPrompts = {
  [juryMedia.air]:'白蓝色测绘四旋翼与稻田，右侧机身，地面投射田块网格。农业产品方案海报。',
  [juryMedia.kit]:'稻田巡检产品场景图。任务地图、田边核验、设备与机手回单，四个独立取景。',
  [juryMedia.mist]:'白瓷色纸张边缘的浅蓝梯田、等高线与金色稻穗纹样。'
};
const layouts={
  cover:['项目开场','开场','一幅主视觉托住题字、用途与对象。','images[1], items[2] {label≤4,text≤7}, title≤18, lead≤21'],
  issues:['现场与决策','田间难题','三个现场切片分别对应障碍、影响、处理依据。','images[3], items[3]'],
  process:['四站工单','产品方案','用同一个案例贯穿四个动作，每站一幅图和两条信息。','images[4], items[4]'],
  focus:['主体与四处引线','技术路线','居中主图，四个局部配说明和落点。','images[5] 主图在前, items[4], anchors? 四个 [x,y] 相对中心图的0–1比例坐标'],
  proof:['双组核验','验证设计','两张现场记录、原生核验表和两个分母。','images[2], items[2], rows[3..5][3..4] 含表头, metrics[2] {label,value,formula}'],
  compare:['替代路径','替代对比','现有做法与项目方案并排比较，图解展示两个差异。','images[2], items[2], rows[4..6][3..4] 含表头'],
  ledger:['成本与交付','经营测算','实物、明细、原生图表和算式同屏。','images[1], rows[5..7][2] 含表头, metrics[3] {label,value,formula}, series[2] {name,values} 第一项为横轴四个数值，第二项为四个对应数值'],
  roadmap:['里程碑与验收','试点计划','沿四个时间节点展开交付和验收条件。','images[4], items[4]']
};
export const juryCatalog=Object.fromEntries(Object.entries(layouts).map(([kind,[name,section,relation,slots]])=>['jury-'+kind,{
  name,relation,series:'国赛实战',width:1280,height:720,background:'FFFFFF',
  usage:'一页一组，空白页或 add_slide:true。请用自己的数据和照片。两组对照才用 proof，测算才用 ledger。',
  slots:slots+'。通用 brand≤6字,page,total,section≤6字,title与highlight合计≤24字,lead≤36字,key≤36字为判断或下一步,theme 可选 blue/jade, items 含 label≤7、text 和 note 各≤16，metrics.value≤8、formula≤19。图片填 assets/ 路径。仅稻尺样稿可用 @air 封面、@map 地图、@check 复核、@unit 设备、@drive 回执、@camera 镜头、@battery 电池、@meter 量尺、@panel 终端，均为概念插图。'
}]));
const safe=(s,max,k)=>{
  if(typeof s!=='string'||!s.trim()||/[\n\r]/.test(s)||[...s.trim()].length>max)
    throw Error(k+' 需要一行 1 至 '+max+' 字的内容。');
  return s.trim();
};
const pad=i=>String(i).padStart(2,'0');
const length=t=>Array.from(t).reduce((s,c)=>s+(c.charCodeAt(0)>255?1:.61),0);
const white='FFFFFF',gold='FFDA78',accent='BC460B',dark='142E4E',steel='38516D';
const edge='M38 0 L1000 0 L1000 895 L962 1000 L0 1000 L0 105 Z';
const flag='M57 0 L982 0 L1000 155 L944 1000 L16 1000 L0 848 Z';
const slant='M80 0 L1000 0 L920 1000 L0 1000 Z';
const gem='M500 0 L1000 500 L500 1000 L0 500 Z';
const shine=g(102,'FFEDA9','D29422','FFE09A','F9B340');
const shadow={color:'082E67',opacity:.19,angle:88,blur:6,distance:3};
const cuts={map:[0,0],check:[1,0],unit:[0,1],drive:[1,1]};
// Detail windows in the original demonstration board. The leader targets on
// the central equipment view correspond to these four parts.
const macro={camera:[.153,.79,.16],battery:[.382,.72,.155],meter:[.414,.899,.118],panel:[.269,.877,.192]};

export function juryLayout(kind,id,d,{links,manualType=false}={}){
  const layout=kind.slice(5);
  if(!Object.hasOwn(layouts,layout))throw Error('未知路演版式。');
  const brand=safe(d.brand,6,'brand'),isRice=brand==='稻尺';
  const section=safe(d.section||layouts[layout][1],6,'section');
  const page=d.page??Object.keys(layouts).indexOf(layout)+1, total=d.total??8;
  if(!Number.isInteger(page)||!Number.isInteger(total)||page<1||page>total||total>99)throw Error('请核对路演页码。');
  const title=safe(d.title,layout==='cover'?18:24,'title');
  const hi=d.highlight?safe(d.highlight,20,'highlight'):'';
  if(length(title+hi)>24)throw Error('请把主标题和强调部分压缩到 24 字以内。');
  const lead=safe(d.lead,layout==='cover'?21:36,'lead');
  const key=layout==='cover'?'':safe(d.key,36,'key');
  const jade=d.theme==='jade';
  const deep=jade?'064C54':'092C76',main=jade?'056967':'114CA5',bright=jade?'09A598':'1D89D3';
  const faint=jade?'E3F6EF':'E8F4FF',line=jade?'91CDC6':'9CC9EE';
  const tape=g(105,deep,main,bright,main),ink=g(92,bright,main,deep),orange=g(87,'F9C039','F2960A','C24B06');
  const p=pen();
  const move=(effect,delay,duration=570)=>d.animate===false?{}:{motion:{effect,trigger:'with',fromStart:true,delay,duration}};
  const tx=(v,x,y,w,h,size,clr=dark,bold=false,align='left',opt={})=>{
    const role=opt.textRole||(size>=30?'heading':bold?'caption':'body');
    const el=p.text(v,x,y,w,h,size,clr,bold,align,{lineHeight:1.12,layer:role==='heading'||role==='numeral'?'emphasis':'foreground',textRole:role,...opt});
    if(!opt.fontFace)delete el.fontFace;
    return el;
  };
  const center=(s,x,y,w,h,sz,color=dark,bold=false,more)=>tx(s,x,y,w,h,sz,color,bold,'center',more);
  const num=(v,x,y,w,h,size,col,delay)=>center(v,x,y,w,h,size,col,false,{textRole:'numeral',...move('settle',delay)});
  const rule=(x,y,w,color=bright)=>p.rect(x,y,w,1.6,g(0,color,paint(color,.45),paint(color,.03)));
  const tab=(s,x,y,w,h=42,t=300,sz=22,fill=tape)=>{
    p.shape(x,y,w,h,flag,fill,{shadow,...move('wipe-right',t)});
    p.shape(x+4,y+2,10,h-4,slant,shine,move('fade',t+180));
    p.rect(x+23,y+1,w*.59,1.3,g(0,white,paint(white,0)),move('wipe-right',t+80));
    center(s,x+13,y,w-27,h,Math.min(sz,Math.floor((w-30)/(length(s)+.2))),white,true,move('fade',t+180));
  };
  const arrow=(x,y,t=510)=>{
    for(let i=0;i<3;i++)p.shape(x+i*10,y,14,19,'M0 0 L500 0 L1000 500 L500 1000 L0 1000 L486 500 Z',[line,bright,main][i],move('wipe-right',t+70*i));
  };
  const item=i=>{
    const v=d.items?.[i]||{};
    return {label:safe(v.label,7,'items['+i+'].label'),text:safe(v.text,16,'items['+i+'].text'),note:safe(v.note,16,'items['+i+'].note')};
  };
  const metric=i=>{
    const m=d.metrics?.[i]||{};
    return {label:safe(m.label,10,'指标名称'),value:safe(String(m.value??''),8,'指标数值'),formula:safe(m.formula,19,'指标算式')};
  };
  const image=(source,x,y,w,h,delay=0,mask=edge,more={})=>{
    let src=source,extra={fit:'cover'};
    if(typeof src==='string'&&src.startsWith('@')&&isRice){
      const key=src.slice(1);
      if(key==='air'||key==='mist')src=juryMedia[key];
      else if(Object.hasOwn(macro,key)){
        const [cx,cy,maxH]=macro[key],q=w/h/(1672/941),ch=Math.min(maxH,(.496-cx)*2/q),cw=ch*q;
        extra={fit:'stretch',crop:{l:cx-cw/2,t:cy-ch/2,r:1-cx-cw/2,b:1-cy-ch/2}};src=juryMedia.kit;
      }else if(Object.hasOwn(cuts,key)){
        const [ix,iy]=cuts[key];
        const q=w/h/(1672/941),cw=Math.min(1,q)*.492,ch=Math.min(1,1/q)*.492;
        const l=.25+.5*ix-cw/2,t=.25+.5*iy-ch/2;
        extra={fit:'stretch',crop:{l,t,r:1-l-cw,b:1-t-ch}};src=juryMedia.kit;
      }
    }
    if(typeof src!=='string'||(!Object.hasOwn(juryPrompts,src)&&!/^assets\/[\w.-]+\.(png|jpe?g|webp)$/i.test(src)))throw Error('images 需要当前项目的图片路径，每个图位都要有材料。');
    const el=p.add({type:'image',role:'evidence',layer:'subject',x,y,w,h,src,...extra,
      ...(mask?{clip:'custom',path:mask}:{}),...(delay==null?{}:move('fade',delay)),...more});
    if(mask)p.shape(x,y,w,h,mask,'none',{lineColor:line,lineWidth:1.4,...move('wipe-right',delay+125)});
    return el;
  };
  const picture=(i,...rest)=>image(d.images?.[i],...rest);
  const table=(x,y,w,h,min,max,columns,style='comparison',emphasisColumn,sz=19)=>{
    const rows=d.rows;
    if(!Array.isArray(rows)||rows.length<min||rows.length>max||!Array.isArray(rows[0])||!columns.includes(rows[0].length)||
       rows.some(r=>!Array.isArray(r)||r.length!==rows[0].length||r.some(s=>typeof s!=='string')))throw Error('请按 slots 传入含表头的原生表格。');
    const n=rows[0].length,first=Math.round(w*(n===2 ? .56 : .22));
    const colW=[first,...Array(n-1).fill((w-first)/(n-1))];
    for(const row of rows)row.forEach((s,i)=>{
      if(Math.ceil(length(s)/Math.max(1,Math.floor((colW[i]-16)/sz)))>Math.max(1,Math.floor(h/rows.length/(sz*1.22))))throw Error('表格文字偏长，请精简第 '+(i+1)+' 列，保留单位。');
    });
    p.add({type:'table',role:'comparison',layer:'subject',x,y,w,h,rows,colW,header:true,tableStyle:style,
      emphasisColumn:emphasisColumn??n-1,headerFill:main,headerColor:white,color:dark,borderColor:line,fontSize:sz,...move('wipe-down',450,820)});
  };
  const textArt=(word,x,y,w,h,paint,delay)=>{
    const chars=Array.from(word),cell=w/chars.length;
    if(!manualType&&isRice&&chars.every(c=>Object.hasOwn(riceLetters,c))){
      chars.forEach((c,i)=>p.shape(x+cell*i,y,cell-2,h,riceLetters[c],paint,{name:'题字 · '+c,layer:'emphasis',...move('wipe-right',delay+i*43)}));
    }else center(word,x,y-4,w,h+9,Math.min(h,Math.floor(w/length(word))),main,true,{italic:true,textFill:paint,...move('wipe-right',delay)});
  };
  const smallTitle=(s,x,y,w,t=430)=>center(s,x,y,w,39,21,deep,true,move('fade',t));
  const point=(x,y,t)=>{
    p.circ(x-9,y-9,18,18,white,{lineColor:main,lineWidth:1.7,...move('settle',t)});
    p.circ(x-5.5,y-5.5,11,11,accent,move('settle',t+80));
  };
  const closing=(mode='light')=>{
    const stripe=mode==='stripe', y=stripe?645:654;
    if(stripe){
      p.shape(0,636,1280,84,'M0 0 Q420 210 720 95 Q925 0 1000 0 L1000 1000 L0 1000 Z',shine);
      p.shape(0,642,1280,78,'M0 0 Q420 210 720 95 Q925 0 1000 0 L1000 1000 L0 1000 Z',g(0,deep,main,deep));
    }else{
      const width=Math.min(1100,length(key)*23+135);
      p.shape(640-width/2,648,width,56,slant,g(0,paint(faint,.1),faint,white,faint,paint(faint,.1)));
      arrow(640-width/2+28,667,1100);
    }
    center(key,60,y,1160,stripe?73:48,stripe?27:23,stripe?white:deep,true,move('wipe-right',1220,800));
  };
  function header(){
    if(isRice)image('@mist',0,0,1280,720,null,null,{layer:'background',role:'paper'});
    p.rect(0,0,1280,52,g(0,white,faint,line,white));
    p.shape(0,0,209,52,'M0 0 L1000 0 L849 1000 L0 1000 Z',ink);
    if(isRice&&!manualType)textArt(brand,32,7,85,38,white,0);
    else center(brand,10,2,161,46,Math.min(29,Math.floor(150/length(brand))),white,true);
    if(isRice&&!manualType)center('巡田',119,6,55,41,19,gold,true);
    const labels=['需求现场','方案设计','技术验证','经营测算','试点计划'];
    const current=({issues:0,process:1,focus:2,proof:2,compare:1,ledger:3,roadmap:4})[layout];
    labels.forEach((name,i)=>{
      const x=199+188*i,active=i===current;
      p.shape(x,1,198,49,'M133 0 L1000 0 L863 1000 L0 1000 Z',active?tape:g(90,white,faint));
      if(active)p.shape(x+7,45,169,4,slant,shine);
      center(name,x+20,1,158,45,21,active?white:steel,active);
      if(links?.[i]&&links[i]!==page)p.rect(x+18,3,160,45,white,{opacity:.001,role:'hit',link:{slide:'p'+pad(links[i])}});
    });
    if(links)p.rect(0,0,174,49,white,{opacity:.001,role:'hit',link:{slide:'p01'}});
    num(pad(page),1152,3,48,43,28,main,0);center('/ '+pad(total),1202,3,64,43,18,steel,true);
    p.rect(0,51,1280,2.5,g(0,deep,bright,deep));
    textArt(section,32,72,184,41,ink,35);
    p.shape(226,71,12,43,'M702 0 L1000 0 L271 1000 L0 1000 Z',shine);
    const sz=Math.min(33,Math.floor(943/(length(title+hi)+.4))),w=length(title)*sz+12;
    tx(title,253,63,hi?w:989,59,sz,deep,true,'left',{textRole:'heading',...move('fade',115)});
    if(hi)tx(hi,255+w,63,991-w,59,sz,accent,true,'left',{textRole:'heading',...move('wipe-right',185)});
    rule(30,128,1220);
    for(let i=0;i<5;i++)p.shape(29+i*17,123,15,10,slant,main,{opacity:1-i*.16});
  }
  if(layout!=='cover')header();
  if(layout==='cover'){
    picture(0,0,0,1280,720,0,null,{layer:'background'});
    if(!isRice||d.images[0]!=='@air')p.rect(0,0,865,720,g(0,white,paint(white,.88),paint(white,.42),paint(white,0)),{layer:'background'});
    p.shape(0,31,405,51,'M0 0 L1000 0 L911 1000 L0 1000 Z',ink,move('wipe-right',60));
    p.shape(371,31,47,51,'M785 0 L1000 0 L212 1000 L0 1000 Z',shine);
    center(d.contest?safe(d.contest,13,'contest'):'大学生创新创业大赛',17,30,343,51,25,white,true,{letterSpacing:3,...move('fade',170)});
    if(isRice&&!manualType){
      p.shape(54,124,235,231,riceLetters['稻'],orange,{name:'封面题字 · 稻',shadow,layer:'emphasis',rot:-5,...move('settle',140,740)});
      p.shape(283,144,238,215,riceLetters['尺'],ink,{name:'封面题字 · 尺',shadow,layer:'emphasis',rot:-6,...move('settle',340,710)});
      p.rect(489,117,39,75,'B82F17',move('wipe-down',660));
      p.rect(492,120,33,69,'none',{lineColor:'FFEABF',lineWidth:1.3,...move('fade',750)});
      center('巡\n田',493,122,31,64,24,'FFF4D7',true,move('fade',810));
    }else{
      tx(brand,50,100,673,222,Math.min(170,Math.floor(625/length(brand))),deep,true,'left',{italic:true,textFill:ink,...move('wipe-right',230)});
    }
    p.shape(35,373,744,72,slant,g(0,paint(white,.14),white,paint(white,.84),paint(white,0)));
    p.shape(50,382,16,53,slant,ink);
    p.shape(66,382,6,53,slant,shine);
    tx(title,84,367,714,78,Math.min(38,Math.floor(664/length(title))),deep,true,'left',{textRole:'heading',...move('wipe-right',620)});
    p.rect(0,435,690,83,g(0,paint(white,.60),paint(white,.52),paint(white,0)));
    tx(lead,58,451,665,58,26,dark,true,'left',{...move('fade',820)});
    for(let i=0;i<2;i++){
      const x=54+283*i,k=d.items?.[i];
      p.shape(x,533,269,48,'M0 0 L950 0 L1000 500 L950 1000 L0 1000 Z',g(110,deep,main,deep),{shadow,...move('wipe-right',860+150*i)});
      p.shape(x+11,552,9,9,gem,gold);
      center(safe(k?.label,4,'项名'),x+22,534,89,45,18,white,false,move('fade',1000+150*i));
      p.rect(x+112,546,1,23,white);
      center(safe(k?.text,7,'内容'),x+114,534,143,45,18,white,true,move('fade',1030+150*i));
    }
    p.shape(0,647,1280,73,'M0 80 Q580 1230 1000 0 L1000 1000 L0 1000 Z',shine);
    p.shape(0,653,1280,67,'M0 80 Q580 1230 1000 0 L1000 1000 L0 1000 Z',g(0,deep,bright,main));
  }
  if(layout==='issues'){
    for(let i=0;i<3;i++){
      const v=item(i),x=33+i*408,t=130+i*225;
      picture(i,x,148,395,272,t);
      p.shape(x,337,395,118,'M0 467 L1000 0 L946 1000 L0 1000 Z',shine,move('wipe-right',t+110));
      p.shape(x,342,395,113,'M0 466 L1000 0 L946 1000 L0 1000 Z',g(0,main,bright,deep),move('wipe-right',t+150));
      num(pad(i+1),x+4,382,102,69,53,white,t+200);
      center(v.label,x+98,384,273,61,29,white,true,move('fade',t+260));
      center(v.text,x+3,464,383,54,22,dark,false,move('fade',t+350));
      p.shape(x+10,529,372,52,slant,g(0,line,faint,paint(faint,.7)));
      arrow(x+25,545,t+200);
      center(v.note,x+58,528,303,51,Math.min(21,Math.floor(294/length(v.note))),main,true,move('fade',t+490));
    }
    center(lead,60,586,1160,48,23,deep,true);
    center(key,60,642,1160,59,24,accent,true,move('wipe-right',1180));
  }
  if(layout==='process'||layout==='roadmap'){
    const road=layout==='roadmap';
    center(lead,43,145,1194,42,23,dark,false,move('fade',170));
    for(let i=0;i<4;i++){
      const x=32+i*307,t=180+i*180,v=item(i);
      picture(i,x,201,293,183,t,road?'M0 0 L906 0 L1000 146 L1000 1000 L0 1000 Z':edge);
      tab(v.label,x+20,357,253,45,t+120,23,i===3?g(90,bright,main):tape);
      if(road){
        const mid=x+146;
        if(i!==3)p.rect(mid,451,307,3,g(0,main,bright),move('wipe-right',t+180));
        point(mid,452,t+230);
        num(pad(i+1),mid-34,405,68,39,25,main,t+190);
      }else{
        num(pad(i+1),x+94,407,102,54,37,main,t+210);
        if(i!==3)arrow(x+283,424,t+200);
      }
      center(v.text,x+5,474,282,66,21,deep,true,move('fade',t+240));
      center(v.note,x+3,546,286,60,20,road?accent:dark,false,move('fade',t+310));
    }
    if(road){
      p.rect(220,630,840,1.6,g(0,paint(main,0),main,paint(main,0)));
      center(key,60,645,1160,53,24,deep,true,move('wipe-right',1310,770));
    } else closing();
  }
  if(layout==='focus'){
    const hood='M210 0 L790 0 L1000 183 L1000 805 L808 1000 L193 1000 L0 810 L0 186 Z';
    picture(0,365,175,550,386,150,hood);
    p.shape(375,540,530,46,'M138 0 L862 0 L1000 1000 L0 1000 Z',g(90,paint(bright,0),paint(bright,.15),paint(main,.83)),move('wipe-up',310));
    const anchors=d.anchors||[[.27,.29],[.7,.26],[.31,.64],[.7,.69]];
    for(let i=0;i<4;i++){
      const right=i%2===1,lower=i>=2,x=right?936:28,y=lower?393:148,t=260+i*185,v=item(i);
      picture(i+1,x,y,315,136,t);
      tab(v.label,x+23,y+113,270,39,t+70,21);
      center(v.text,x-6,y+155,327,39,Math.min(20,Math.floor(326/length(v.text))),dark,true,move('fade',t+190));
      center(v.note,x-6,y+196,327,36,Math.min(19,Math.floor(325/length(v.note))),steel,false,move('fade',t+260));
      const [ax,ay]=anchors[i]||[];
      if(![ax,ay].every(f=>Number.isFinite(f)&&f>=0&&f<=1))throw Error('请用 0 到 1 的相对坐标标出引线终点。');
      const ex=365+ax*550,ey=175+ay*386,start=right?x:x+315,sy=y+69;
      const bend=ey>=sy?'M0 0 L447 0 L734 1000 L1000 1000':'M0 1000 L447 1000 L734 0 L1000 0';
      p.shape(Math.min(ex,start),Math.min(ey,sy),Math.abs(ex-start),Math.max(1,Math.abs(ey-sy)),
        right?bend.replace(/M0 |L447 |L734 |L1000 /g,m=>({'M0 ':'M1000 ','L447 ':'L553 ','L734 ':'L266 ','L1000 ':'L0 '})[m]):bend,
        'none',{lineColor:main,lineWidth:2.4,...move(right?'wipe-left':'wipe-right',t+200)});
      point(ex,ey,t+370);
    }
    center(lead,355,588,571,56,20,deep,true,move('fade',900));
    closing('stripe');
  }
  if(layout==='proof'){
    for(let i=0;i<2;i++){
      const x=29+i*280,v=item(i),t=180+i*180;
      p.shape(x,151,269,346,edge,g(90,white,faint),{lineColor:line,lineWidth:1.2,shadow});
      picture(i,x+4,155,261,165,t,edge);
      tab(v.label,x+13,295,243,41,t+90,21);
      center(v.text,x+8,342,253,69,21,deep,true,move('fade',t+160));
      center(v.note,x+8,412,253,69,20,dark,false,move('fade',t+230));
    }
    tab('核验记录',602,151,644,43,350,23);
    table(602,207,644,287,3,5,[3,4],'bands',0,19);
    for(let i=0;i<2;i++){
      const m=metric(i),x=37+i*611;
      p.shape(x,518,586,91,slant,g(0,faint,white,faint),{lineColor:line,lineWidth:.8});
      center(m.label,x+35,532,169,57,22,deep,true);
      num(m.value,x+205,531,156,58,36,accent,820+i*160);
      center(m.formula,x+361,532,190,57,18,dark,false,move('fade',1090+i*90));
    }
    center(lead,43,608,1194,39,20,steel);
    closing();
  }
  if(layout==='compare'){
    table(35,170,759,370,4,6,[3,4],'comparison',undefined,19);
    p.rect(35,148,760,6,g(0,main,bright,line));
    for(let i=0;i<2;i++){
      const y=151+i*207,v=item(i);
      picture(i,824,y,201,132,170+i*240,edge);
      tab(v.label,828,y+112,193,38,250+i*210,20);
      center(v.text,1038,y+6,208,79,20,deep,true,move('fade',390+i*215));
      center(v.note,1038,y+85,208,81,19,dark,false,move('fade',520+i*215));
    }
    center(lead,51,567,1178,57,23,deep,true,move('fade',980));
    closing();
  }
  if(layout==='ledger'){
    picture(0,32,158,371,241,130);
    tab('交付内容',56,369,322,44,340);
    center(lead,41,427,351,84,20,dark,false,move('fade',510));
    tab('单次收支明细',427,152,380,44,180);
    table(428,212,377,294,5,7,[2],'bands',1,19);
    tab('业务量与收支',829,152,418,44,280);
    const [xs,ys]=d.series||[];
    if(![xs,ys].every(row=>Array.isArray(row?.values)&&row.values.length===4&&row.values.every(Number.isFinite)))
      throw Error('series 需要两组同为 4 项的数值，依次为横轴和纵轴。');
    const xName=safe(xs.name,12,'横轴单位'),yName=safe(ys.name,12,'纵轴单位');
    p.add({type:'chart',role:'outcome',layer:'subject',chartTheme:'consulting',chartType:'line',
      x:823,y:208,w:432,h:296,categories:xs.values.map(String),series:[{name:yName,values:ys.values}],
      title:xName+' / '+yName.replace(/[（(].*?[）)]$/,''),unit:yName.match(/[（(]([^（）()]+)[）)]$/)?.[1]||yName,colors:[main],showLegend:false,showValues:false,fontSize:16,...move('wipe-right',480,1100)});
    for (let i=0;i<3;i++){
      const x=[36,426,821][i],w=[363,385,426][i],m=metric(i);
      p.rect(x+20,517,w-40,1.5,g(0,paint(line,0),main,paint(line,0)));
      center(m.label,x,524,w,33,20,deep,true);
      num(m.value,x,559,w,48,36,accent,810+i*140);
      center(m.formula,x,605,w,33,18,dark,false,move('fade',1020+i*150));
    }
    closing('stripe');
  }
  return p.els.map((e,i)=>({...e,id:id+'_'+(i+1),group:id}));
}
