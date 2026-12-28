import {pen,place,partScale,gradient as g,paint as c,glow,cut,cyan,white,navy,blue,ink,polygon,boxCut,tray,slash,wedge,titleRuns} from './draw.js';
import {landscapeParts,series} from './landscape.js';
import {competitionParts} from './competition.js';
import {modules} from './modules.js';
import {photoParts} from './photo-parts.js';
import {patternParts} from './patterns.js';
import {extra} from './extra.js';
import {pie,map,gallery,files,annulus} from './figures.js';

export const families=['线条与装饰','底托与边框','字形与标记','资料陈列','图表与地图',series,'竞赛编排'];
const data={};
function part(key,name,section,page,w,h,usage,builder,light=false){
 const kind='part-'+key;
 return data[kind]={kind,name,family:families[section],source:page,w,h,usage,builder,light,bg:light?'EFF7FB':'071D40'};
}
const softBlue=(angle=90)=>g(angle,c('009CE2',0),c('009CE2',.25));
const cold=(a=0)=>g(a,c(cyan,0),cyan,c(cyan,0));
const hot='FFCD39';
function removeEdge(p,x,y,w,h,color,weight=2){
 for(const u of [0,1])for(const v of [0,1]){
  p.rect(x+(w-23)*u,y+(h-weight)*v,23,weight,color);
  p.rect(x+(w-weight)*u,y+v*(h-23),weight,23,color);
 }
}
part('step','折线上的四段渐隐斜片',0,'063.02',312,53,'斜片沿折点排成一行。四块同色，依次使用 80%、60%、40%、20% 不透明度。折线接在底边，右侧留出延长段。',(p,d,a)=>{
 p.shape(0,8,312,45,'M0 0 L126 0 L183 724 L1000 724 L1000 1000 L0 1000 Z',g(0,c(a,.21),c(a,.04)));
 p.shape(0,8,312,33,'M0 0 L126 0 L183 1000 L1000 1000','none',{lineColor:a,lineWidth:1.6});
 for(let i=0;i<4;i++)p.shape(59+38*i,7,40,28,slash,a,{opacity:[.8,.6,.4,.2][i],role:'slat'});
});
part('fading-rule','渐隐金线与端点',0,'C02',428,18,'沿标题基线布置，带菱形的实端指向正文。可镜像或改色。',(p,d)=>{
 const accent=d.accent||'A24A30',reverse=d.reverse===true;
 p.rect(7,8,414,1.7,g(reverse?180:0,c(accent,0),c(accent,.35),accent),{role:'thread'});
 p.shape(reverse?1:413,2,14,14,'M0 500 L500 0 L1000 500 L500 1000 Z',accent,{role:'finial'});
},true);
part('lake-ripples','叠金水纹',0,'C02',635,70,'五条细线共用一段贝塞尔曲线，向下减淡。适合页脚或前景过渡。',(p,d)=>{
 for(let i=0;i<5;i++)p.shape(1,i*5,633,48,'M0 380 C245 -430 440 1248 705 542 Q900 30 1000 185','none',
  {role:'wave',lineColor:d.accent||'AA7027',lineWidth:i?1.3:2.3,opacity:.93-i*.112});
},true);
part('tray','半透明梯形托字',1,'063.02',294,61,'托面从透明渐变到 25% 蓝，描边从透明渐变到 65%。让字的下半部压住托面，底线保持最亮。',(p,d,a,fg)=>{
 p.shape(4,23,286,36,'M80 0 L920 0 L1000 1000 L0 1000 Z',softBlue());
 p.rect(4,58,286,1.4,c('009CE2',.65).color,{opacity:.65});
 for(const left of [true,false])p.shape(left?4:267,23,23,36,left?'M0 1000 L950 0 L1000 0 L50 1000 Z':'M0 0 L50 0 L1000 1000 L950 1000 Z',g(90,c(blue,0),c(a,.62)));
 p.text(d.title||'光谱校准',13,0,268,47,25,fg,false,'center',{fontFace:'Microsoft YaHei',fontWeight:400,letterSpacing:1.3});
});
part('arrow','收腰渐隐箭头',0,'063.02',100,68,'宽尾向中间收束，尖端保留约 35% 亮色，尾部渐隐。放在上下两行之间，让流向可见又不抢字。',(p,d,a,fg)=>{
 const f=g(90,c(fg,0),c(fg,.35),c(fg,.35));f.stops[1].pos=.45;
 p.shape(0,0,100,68,'M0 0 C239 208 366 448 401 692 L307 692 L501 1000 L694 692 L597 692 C632 448 761 208 1000 0 Z',f);
 p.shape(30.7,47,38.7,21,'M0 0 L500 1000 L1000 0 Z',fg,{opacity:.045});
});
part('plate','切角发光标题牌',1,'063.02',362,101,'将四角切去短边约六分之一，叠加一圈青色细线、四个定位点和底部的水平高光。标题字保持实色。',(p,d,a,fg)=>{
 const path='M40 0 L960 0 L1000 167 L1000 833 L960 1000 L40 1000 L0 833 L0 167 Z';
 p.shape(9,6,344,84,path,g(90,c(a,.06),c(a,.24)),{lineColor:a,lineWidth:1.6,shadow:glow(a,.7,20)});
 for(const x of [9,349])for(const y of [7,86])p.rect(x,y,4,3,a);
 p.halo(34,78,291,21,a,.95);p.rect(60,89,242,2,cold());
 p.text(d.title||'校准记录',25,13,312,66,34,fg,true,'center',{fontFace:'WDXL Lubrifont SC',letterSpacing:2.7});
});
part('frame','两侧内收的透光舱框',1,'063.02',396,341,'四边保留硬折角，两侧中段向内收。边光从下往上衰减，在两侧叠加纵向亮斑，框内保持透明。',(p,d,a)=>{
 p.shape(10,9,376,323,boxCut,{type:'radial',stops:[{color:a,pos:0,opacity:0},{color:a,pos:1,opacity:.18}]},{lineColor:a,lineWidth:1.2,shadow:glow(a,.42,16)});
 for(let x of [15,380]){p.halo(x-14,68,29,192,a);p.rect(x,95,1.4,157,cold(90));}
 p.rect(14,331,363,2,cold(0));p.halo(129,322,133,18,a);
});
part('sheets','错角公文与短倒影',3,'063.02',450,317,'让前页盖住后页右下部。整组约转 9° 后，两页的视觉倾角分别约为 −7° 和 15°。倒影只留纸张高度的前 18%。',files);
part('check','越框勾与双色关键词',2,'053.04',438,73,'原稿把符号框和勾独立对齐。这里用可编辑路径重画，勾尖越过上沿，前缀为白色，结论为黄色。',(p,d,a,fg)=>{
 p.rect(6,17,41,41,'none',{lineColor:'00B0F0',lineWidth:3.8});
 p.shape(11,6,38,48,'M0 670 L95 572 L397 813 L881 0 L1000 27 L467 1000 L343 1000 Z','00B050');
 titleRuns(p,[[d.prefix||'完成',fg],[d.title||'焦点复核',hot]],70,1,363,70,33);
});
part('certificate','双翼证书透视阵列',3,'053.05',1092,455,'左右两列分别用六份和七份纸张，从远处向中央错位叠放。前缘逐渐降低，侧排有倒影，中间两份正放。',gallery);
part('pie','椭圆厚饼与双层标数',4,'087.02',575,404,'三组数量先求和再换算角度。顶面压成椭圆，朝向观众的半圈向下延展，用明暗侧壁表现厚度。扇内读占比，外圈读数量。',pie,true);
part('regions','分区着色与五级图例',4,'087.02',624,398,'地图用白色细边界分区。高值用一个暖色，其余四档逐级降低明度对比。右边同轴排列色块、区间与单位。新色阶用于演示。',map,true);
part('divide','中亮两端隐的分栏线',0,'087.02',22,336,'分隔线中段的亮度最高，线的两端完全透明。放在并排图表之间，让标题和脚注保持连贯。',(p,d,a)=>{
 p.rect(10,0,2.5,336,g(90,c(a,0),a,c(a,0)));
 p.halo(4,86,14,164,a,.28);
},true);
part('lastword','句末单字放大着色',2,'087.02',464,82,'把结论中的一个字留到最后，字号是主体的两倍，暖色强调。保留同一行的共同基线。',(p,d,a,fg)=>{
 titleRuns(p,[[d.title||'周末入场人数',fg,28,false],[d.keyword||'多','D56611',54]],3,0,459,82,28);
},true);
part('chevrons','半步咬合的三连箭',0,'029.06',105,45,'三个等宽折箭按约三分之二宽度推进。后一个箭头沿前一个的凹口嵌入，渐变向同一方向汇聚。',(p,d,a)=>{
 for(let j=0;j<3;j++)p.shape(1+j*28,1,44,43,wedge,g(0,c(a,.09+j*.09),c(a,.35+j*.32)));
});
part('crop','四角短线取景框',1,'042.03',278,331,'把边框减到四个角。相对的角镜像摆放，横臂短于竖臂，中央留给证件、海报或竖版配图。',(p,d,a)=>{
 p.rect(8,8,262,315,g(90,c(a,.04),c(a,.14)));
 removeEdge(p,1,1,276,329,d.accent||'E8C989',4);
});
part('hex','六边形上下错层描边',1,'007.15',227,228,'同一轮廓上下各偏移约一成。实色面承载编号，轮廓只在顶部、底部和转折处露出。',(p,d,a,fg)=>{
 const path='M500 0 L1000 250 L1000 750 L500 1000 L0 750 L0 250 Z';
 for(let y of [2,33])p.shape(26,y,175,194,path,'none',{lineColor:a,lineWidth:1.7,opacity:.7});
 p.shape(26,17,175,194,path,g(120,c(a,.57),c('00509A',.47)),{lineWidth:1.5,lineColor:a});
 p.text(d.value||'03',27,63,173,102,71,fg,true,'center',{fontFace:'Bebas Neue',letterSpacing:2});
});
part('node','双圈落点与标注线',0,'012.10',281,61,'两圈共用圆心，直径比约为 1 比 1.35。细线从外圈向右延展，短标签压在线上方。',(p,d,a,fg)=>{
 for(let r of [27,20])p.circ(29-r,31-r,2*r,2*r,'none',{lineColor:a,lineWidth:r===20?3:1.6});
 p.circ(22,24,14,14,a);p.rect(56,31,224,1.5,g(0,a,c(a,.07)));
 p.text(d.title||'落点 A',71,0,208,29,18,fg);
});
part('ticks','斜向刻度渐亮带',0,'067.19',385,45,'斜片窄于间距，方向与高度固定。每片内部再用从上到下的透明渐变，让细节沿着同一条底边排列。',(p,d,a)=>{
 for(let k=0;k<16;k++)p.shape(1+k*24,3,20,38,slash,g(270,c('FFFFFF',0),c('FFFFFF',.18),c('FFFFFF',0)));
});
part('notch','双对角深浅色标题带',1,'100.08',529,76,'只切去两个对角，叠加深色底面和向右渐隐的高光面，文字向完整直角的一侧对齐。',(p,d,a,fg)=>{
 const outline='M41 0 L1000 0 L1000 650 L959 1000 L0 1000 L0 350 Z';
 p.shape(0,7,529,68,outline,g(0,c(a,.37),c(a,.02)));
 p.shape(0,0,529,68,outline,g(0,'165991','0A274F'),{lineWidth:1,lineColor:a});
 p.text(d.title||'记录与校验',39,5,454,58,30,white,true,'left',{fontFace:'WDXL Lubrifont SC',letterSpacing:2});
});
part('diamond','三层扁菱承台',1,'045.07',376,109,'轮廓压到约六比一的宽高比，三层各错开六分之一短边。只让上面一层有实色，让下面两道轮廓托住主体。',(p,d,a)=>{
 for(let i=2;i>=0;i--)p.rect(6,10+12*i,364,63,i? 'none':g(90,c(a,.43),c(a,.08)),{shape:'diamond',lineWidth:1.5,lineColor:a,opacity:1-i*.25});
});
part('tag','对角圆弧短签',1,'077.13',288,68,'左上和右下各留一段圆弧。深蓝面、淡金描边与宽字距宋体配合，文字沿长度方向居中，左右小菱形呼应边角。',(p,d,a,fg)=>{
 const d0='M162 0 L1000 0 L1000 320 Q1000 1000 838 1000 L0 1000 L0 680 Q0 0 162 0 Z';
 p.shape(1,4,286,60,d0,'142337');
 p.shape(1,4,286,60,d0,g(90,c('170CF8',.88),c('13268C',.97)),{lineColor:'F2D883',lineWidth:1.8});
 p.text(d.title||'第一轮',15,4,258,60,33,'FFF3CF',true,'center',{fontFace:'STZhongsong',letterSpacing:4});
 for(const x of [32,242])p.shape(x,28,13,13,'M500 0 L1000 500 L500 1000 L0 500 Z','F5D880');
});
part('column','单削角立柱对比',4,'046.21',459,242,'让各列从同一条线起算，顶部切去一个角，底部渐隐。柱顶数值保持横排，柱高随输入值按比例改变。',(p,d,a,fg)=>{
 const v=d.values||[28,54,41];if(v.length!==3||!v.every(n=>Number.isFinite(n)&&n>0&&n<=100000))throw Error('请给出三个正值');
 for(let i=0;i<3;i++){
  const x=41+153*i,h=v[i]/Math.max(...v)*176;
  p.shape(x,229-h,78,h,'M0 0 L770 0 L1000 140 L1000 1000 L0 1000 Z',g(90,a,c(a,.11)));
  p.text(v[i],x-26,182-h,130,44,27,fg,true,'center',{fontFace:'Arial'});
 }
 p.rect(1,230,457,2,cold());
});
part('pinch','一对内向尖角夹字',2,'078.19',313,54,'两枚短三角被放在同一条文字中线上。保持左右留白相等，把三角当作夹点，避免大面积底色。',(p,d,a,fg)=>{
 for(const l of [true,false])p.shape(l?1:292,13,19,28,l?'M0 0 L1000 500 L0 1000 Z':'M1000 0 L0 500 L1000 1000 Z',a);
 p.text(d.title||'过程指标',28,0,257,54,26,fg,true,'center');
});
part('fork','阶梯宽度并行箭带',0,'120.20',357,209,'三支指向同侧的箭头由同一直线起步，长度分档。透明尾部衔接说明，箭尖处用实色。',(p,d,a)=>{
 [257,352,196].forEach((w,i)=>p.rect(1,5+i*68,w,54,g(0,c(a,0),c(a,.05),c(a,.34)),{shape:'rightArrow'}));
});
part('orbital','嵌套半弧分层索引',0,'073.11',212,343,'逐层缩短弧面的半径，让外弧和内弧之间形成通道。端点用小圆标定位，空出的半边可放正文。',(p,d,a)=>{
 for(let j=0;j<4;j++){
  let r=162-27*j;
  p.shape(176-r,171-r,r*2,r*2,annulus(1.6,4.68,490-j*2),g(90,'F9C10C','FE8817'),{opacity:1-j*.16});
  p.circ(166,165-r,12,12,a);
 }
});
part('catch','折返汇流箭线',0,'008.10',398,190,'把三个分支压在相邻的平行线上，转弯位置错开。渐变引导视线沿横向移动，再从同一端下落。',(p,d,a)=>{
 for(let j=0;j<3;j++)p.shape(8,7+j*46,381-j*55,177-j*46,'M0 0 L875 0 Q950 0 950 175 L950 734 L1000 734 L925 1000 L850 734 L901 734 L901 193 Q901 97 839 97 L0 97 Z',g(0,'0319E7',a));
});
part('line-title','速度线与斜底大标题',2,'063.02',556,123,'标题笔画压住底部的透明斜切带。上下短线分三种长度，起点错开，颜色在两端收细。',(p,d,a,fg)=>{
 p.shape(2,64,544,42,'M40 0 L1000 0 L960 1000 L0 1000 Z',g(0,c(a,.04),c('009FDA',.6),c(a,0)));
 for(const [x,y,w] of [[38,111,88],[178,113,111],[377,108,99],[213,9,110],[390,11,64],[453,19,84]])p.rect(x,y,w,2,cold());
 p.text(d.title||'海岸观测计划',18,16,532,85,54,fg,true,'left',{fontFace:'Smiley Sans Oblique',letterSpacing:3});
});
part('triad','双字号数字与窄单位',2,'087.02',384,114,'压缩单位字重和字号，突出数值。将解释与数字置于同一基线，关键数值使用斜体或重体。',(p,d,a,fg)=>{
 titleRuns(p,[[d.value||'128',a,68],[d.unit||' 场',fg,25,false]],8,0,374,104,68);
 p.rect(9,109,366,2,g(0,a,c(a,0)));
});
part('shelf','发光梯形底座',1,'053.04',527,48,'长梯形只留很薄一层，上沿高光、下沿细线，外发光集中在底面。适合给并列陈列物提供共同落脚点。',(p,d,a)=>{
 p.shape(2,5,523,36,'M85 0 L915 0 L1000 1000 L0 1000 Z',g(90,c(a,.06),c('0B70D0',.52)),{shadow:glow(a,.44,9)});
 p.rect(4,40,519,2,cold());p.halo(165,32,208,16,a,.74);
});
part('band','两栏数字的通透底板',1,'087.02',1038,397,'一块浅底托住两个图表，顶部接近白色，右下转入浅蓝。底端压住整页色带，分隔线只在中部显色。',(p,d,a)=>{
 p.rect(12,313,1014,81,'3BC1EC');
 p.rect(34,13,970,353,g(68,'FFFFFF','D2EFFF'),{shadow:glow('93DCFA',.79,13)});
 p.rect(515,27,2.5,318,g(90,c('00A3E1',0),'009DD7',c('00A3E1',0)));
},true);

part('prefix','异色序号与短标题',2,'063.02',424,65,'序号独立设色，标题与序号沿同一视觉中线对齐，可各自移动。',(p,d,a,fg)=>{
 p.text(d.value||'01',0,0,84,63,39,a,true,'center',{fontFace:'Arial'});
 p.text(d.title||'夜间观测',92,0,330,63,34,fg);
});
part('type-pair','数值与解释分级',2,'087.02',380,90,'数值与量纲分成两个文字对象。以视觉基线对齐，字号差控制在两倍左右。',(p,d,a,fg)=>{
 p.text(d.value||'36',0,1,138,87,59,a,true,'right',{fontFace:'Arial',italic:true});
 p.text(d.title||'条记录',153,24,223,57,26,fg);
});
for(const k of ['part-pinch','part-diamond','part-node','part-chevrons']){
 data[k].bg='FFF9F1';data[k].light=true;
}
extra(part);
patternParts(part);
photoParts(part);
modules(part);
landscapeParts(part);
competitionParts(part);
// Typographic cues and transparent supports belong to a composition.
 // They do not create standalone cards or count toward the two-part rule.
export const inlineOnly=new Set(['part-window-note','part-case-copy','part-case-field','part-case-title','part-case-label','part-case-close','part-prefix','part-type-pair','part-triad','part-lastword','part-divide','part-shade']);
export const parts=Object.freeze(Object.fromEntries(Object.entries(data).filter(([name])=>!inlineOnly.has(name))));
export const regionCount=36;
export function buildPart(kind,id,d={},nested=false){
 if(!Object.hasOwn(data,kind))throw Error('未知静态组件。');
 const spec=data[kind];
 if(!d||typeof d!=='object'||Array.isArray(d))throw Error('组件需要参数对象。');
 for(const key of ['accent','ink','accentInk','accent2','onAccent','bg','surface','muted','faint'])if(d[key]!=null&&(typeof d[key]!=='string'||!/^[a-fA-F0-9]{6}$/.test(d[key])))throw Error('颜色需要 6 位十六进制值。');
 for(const key of ['title','value','unit','prefix','keyword'])if(d[key]!=null&&(!['string','number'].includes(typeof d[key])||String(d[key]).length>80))throw Error('文字不符合要求。');
 // case-photo's h already describes its editable aperture in source units.
 const photo=kind==='part-case-photo';
 const height=photo?d.h??spec.h:kind==='part-case-field'||kind==='part-case-copy'?d.height??spec.h:spec.h;
 const p=pen(),k=partScale(photo?{...d,h:undefined}:d,spec.w,spec.h);
 if(!Number.isFinite(height)||height<=0||k*spec.w<6||k*spec.w>1280.01||k*height>720.01)throw Error('组件尺寸超出页面。');
 const accents={'063':'7EFFFF','007':'00CCE2','012':'AA5728','029':'037EF3','046':'25E781','045':'96271B','073':'FFAA15','078':'0070C0','120':'27CED7','100':'27FDFB'};
 spec.builder(p,d,d.accent||accents[spec.source.slice(0,3)]||(spec.light?'166CA1':cyan),d.ink||ink(spec.bg));
 if(!nested)applyPartColors(p.els,d);
 return place(p.els,id,d.x??(1280-spec.w*k)/2,d.y??(720-height*k)/2,k);
}

// The original gallery is unchanged until a caller supplies a palette.
// Recolour native paints, including nested stops and rich text. Never replace
// images, clipping paths, text content, gradient opacity or the member IDs.
export function applyPartColors(elements,d){
 const {accent,ink:fg,accentInk=accent,accent2=accent,surface=accent,bg=surface}=d;
 if(!accent&&!fg)return;
 const swatches=new Map();
 for(const e of elements){
  if(e.text){
   const original=e.color;
   if(fg)e.color=e.role==='backing'?d.faint||original:fg;
   if(e.runs)e.runs=e.runs.map(r=>({...r,color:(r.color===original?fg:accentInk)||r.color}));
   if(fg&&e.textFill?.type==='stripes')e.textFill={...e.textFill,color:fg};
   if(fg&&e.textFill?.stops)e.textFill={...e.textFill,stops:e.textFill.stops.map(s=>({...s,color:fg}))};
   if(e.type==='text')continue;
  }
  if(!accent)continue;
  if(e.type==='line')e.color=accent;
  if(e.lineColor&&e.lineColor!=='none')e.lineColor=accent;
  if(e.shadow)e.shadow={...e.shadow,color:accent};
  if(e.type!=='shape'||!e.fill||e.fill==='none'||e.fill==='slide-bg')continue;
  const paint=original=>{
   if(original===accent||original===fg||original===bg)return original;
   if(swatches.has(original))return swatches.get(original);
   if(e.role==='region'||e.role==='slice'){
    // Keep map levels, pie slices and the matching legend distinguishable.
    const n=swatches.size,from=accent,to=accent2!==accent?accent2:(bg!==accent?bg:'FFFFFF');
    const t=(n%5)*.2;
    const color=[0,2,4].map(i=>Math.round((1-t)*parseInt(from.slice(i,i+2),16)+t*parseInt(to.slice(i,i+2),16)).toString(16).padStart(2,'0')).join('').toUpperCase();
    swatches.set(original,color);
    return color;
   }
   if(e.role==='paper'||e.text||e.role==='panel' && /^F[0-9A-F]F[0-9A-F]/i.test(original))return surface;
   return accent;
  };
  if(typeof e.fill==='string')e.fill=paint(e.fill);
  else if(e.fill.stops){
   const first=e.fill.stops[0].color;
   e.fill={...e.fill,stops:e.fill.stops.map(s=>({...s,color:s.color===first?paint(first):accent2}))};
  }
 }
}
