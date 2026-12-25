import {media} from './media.js';
import {gradient as g,paint as c,ink,white,glow,polygon} from './draw.js';

const sans='Microsoft YaHei',serif='STZhongsong',strong='Bebas Neue';
export function modules(part){
 const photo=(p,id,x,y,w,h,props={})=>{
  if(!Object.hasOwn(media,id))throw Error('未知内置图片。');
  p.add({type:'image',x,y,w,h,src:media[id],fit:'cover',role:'photo',...props});
 };
 // Private layout primitives are only exposed as members of real arrangements.
 part('case-copy','注解',2,'012.10',480,88,'组内排版',(p,d,a,fg)=>{
  const height=d.height||88,size=d.size||26;
  p.text(d.title||'展览',0,0,480,height,size,fg,d.bold!==false,d.align||'left',{fontFace:d.serif?serif:sans,lineHeight:1.38,letterSpacing:d.space||0});
 });
 part('case-field','叠色层',1,'009.07',600,240,'组内底板',(p,d,a,fg)=>{
  const f=d.end?g(d.direction??0,c(a,d.from??1),c(d.end,d.to??1)):a;
  const o={opacity:d.alpha??1};
  if(d.form==='circle')p.circ(0,0,600,d.height||240,f,o);
  else if(d.form==='wave')p.shape(0,0,600,d.height||240,'M0 87 Q362 547 1000 0 L1000 1000 L0 1000 Z',f,o);
  else p.rect(0,0,600,d.height||240,f,o);
 });
 part('postcard','白边照片与纸签',3,'037.07',253,305,'纸边比内图多留一行，作为下方时间签。对照片、卡纸和文字使用同一旋转中心，错开层次。',(p,d,a,fg)=>{
  const k=Number(d.rot||0);if(!Number.isFinite(k)||k>25||k<-25)throw Error('纸签角度超出范围。');
  p.rect(5,5,243,293,'FFFDF7',{shadow:glow('041121',.29,10,6)});
  photo(p,d.photo||'0eeee9',16,16,221,218);
  p.text(d.title||'黄昏的雪线',13,238,226,53,22,'242F3B',true,'center',{fontFace:serif});
  for(const e of p.els){const z=k*Math.PI/180,dx=e.x+e.w/2-126,dy=e.y+e.h/2-151;
   e.x=126+dx*Math.cos(z)-dy*Math.sin(z)-e.w/2;
   e.y=151+dx*Math.sin(z)+dy*Math.cos(z)-e.h/2;e.rot=k;}
 },true);
 part('waypoint','水滴落点与路径线',0,'033.02',220,172,'定位针尖与连接线落在同一高度，说明文字放在针头和连线之间，避免遮挡路径。',(p,d,a,fg)=>{
  p.shape(72,2,76,100,'M500 1000 C168 697 0 518 0 371 C0 -121 1000 -121 1000 371 C1000 518 832 697 500 1000 Z',a);
  p.circ(88,17,44,44,d.bg||'112E54');
  p.text(d.value||'01',88,20,44,40,23,fg,true,'center',{fontFace:strong});
  p.rect(0,111,220,2,a);p.circ(104,106,12,12,a);
  p.text(d.title||'抵达起点',1,123,218,46,24,fg,true,'center');
 });
 part('timeline','交错编号时间脊',0,'005.18',1090,176,'沿一条横线均分四个节点，奇偶编号交替出现在上方和下方。让年份与注解处在同一个落点。',(p,d,a,fg)=>{
  p.rect(13,87,1064,3,g(0,c(a,.25),a,c(a,.25)));
  const labels=d.labels||['采集','整理','展出','回访'];
  for(let j=0;j<4;j++){
   const x=143+j*268,top=j%2===0;
   p.rect(x-1,top?50:86,2,40,a);
   p.circ(x-12,76,24,24,d.bg||'092140',{lineColor:a,lineWidth:3});
   p.circ(x-4,84,8,8,a);
   p.text(labels[j]||'节点',x-114,top?2:127,228,44,22,fg,true,'center');
  }
 });
 part('hub','环心联结与双侧触点',1,'009.07',325,325,'环心主图与双侧短引线共用一条水平轴。用两道粗细不同的外环合拢焦点，触点留在两端。',(p,d,a)=>{
  p.rect(0,161,325,2,a);p.circ(0,156,13,13,a);p.circ(312,156,13,13,a);
  for(const [s,w]of [[27,2],[39,4],[48,1]])p.circ(s,s,325-2*s,325-2*s,'none',{lineColor:a,lineWidth:w});
  photo(p,d.photo||'2c7d5e',55,55,215,215,{clip:'ellipse'});
  for(const y of [21,291])p.rect(158,y,10,10,a,{rot:45});
 });
 part('band-photo','窄竖图与底切编号',3,'094.08',221,406,'把横向题材裁成窄景，底部叠一层渐变，数字卡压住照片下沿。多联使用时改变单窗位置，保留编号基线。',(p,d,a,fg)=>{
  photo(p,d.photo||'aa191f',4,3,213,363);
  p.rect(4,202,213,164,g(90,c('051B2B',0),c('051B2B',.98)));
  p.text(d.title||'湖岸',16,278,189,65,27,white,true,'center',{fontFace:d.serif?serif:sans});
  p.rect(77,338,65,65,a,{shape:'diamond'});
  p.text(d.value||'01',81,346,56,48,26,ink(a),true,'center',{fontFace:strong});
 });
 part('cut-screen','低台托起宽屏画面',3,'094.28',542,349,'保持图片在屏幕内，底部使用两道不同宽度的斜面。屏幕的水平中心与底座中心重合。',(p,d,a)=>{
  p.rect(29,4,484,300,'142134',{shape:'roundRect',radius:14,lineColor:'9FAEBD',lineWidth:2});
  photo(p,d.photo||'9ccc4c',39,14,464,276);
  p.shape(4,295,534,42,'M56 0 L944 0 L1000 790 L986 1000 L14 1000 L0 790 Z',g(90,'AABBC8','EFF3F7','627789'));
  p.rect(220,310,100,7,'94AAB7',{shape:'roundRect',radius:3});
  p.halo(18,328,502,20,a,.4);
 });
 part('photo-slip','错位影框与折角批注',3,'084.10',460,360,'后层向上错开并倾斜，前层由细白边收住。让两幅图都保留可辨认的独立区域。',(p,d,a,fg)=>{
  p.rect(34,32,368,254,'FFFFFF',{rot:-7,shadow:glow('152536',.28,9,6)});
  photo(p,d.second||'13e782',44,42,348,234,{rot:-7});
  p.rect(133,109,299,219,'FFFDF8',{rot:7,shadow:glow('152536',.28,9,6)});
  photo(p,d.photo||'5392d0',142,118,281,201,{rot:7});
  p.rect(238,102,97,21,'EFD7A9',{rot:7,opacity:.83});
 });
 part('funnel-levels','逐层收拢的漏斗标签',4,'106.11',510,384,'梯形内的文字和侧面读数共用中线。逐层缩小左右宽度，保持垂直间隔一致。',(p,d,a,fg)=>{
  const v=d.labels||['全量记录','复查样本','展示清单','入选作品'];
  for(let j=0;j<4;j++){
   let x=8+j*42,w=494-84*j,y=5+j*95;
   p.shape(x,y,w,82,'M0 0 L1000 0 L899 1000 L101 1000 Z',g(90,c(a,.41+.06*j),c(a,.16+.06*j)));
   p.text(v[j]||'分组',x+24,y+10,w-48,61,25,fg,true,'center');
  }
 });
 part('overlap','交叠圆与中心交集',4,'076.21',505,258,'两圆略微相交，共同项落在交集的中心，差异项在外圈。交集亮度与外侧错开。',(p,d,a,fg)=>{
  p.circ(4,4,264,249,g(0,c(a,.08),c(a,.4)),{lineColor:a,lineWidth:1.4});
  p.circ(236,4,264,249,g(0,c(a,.4),c(a,.08)),{lineColor:a,lineWidth:1.4});
  p.circ(202,79,100,100,a);
  const v=d.labels||['采样','校验','展出'];
  for(const [j,x] of [37,207,319].entries())p.text(v[j],x,j===1?103:95,j===1?90:146,j===1?51:68,j===1?22:27,j===1?ink(a):fg,true,'center');
 });
 part('flag-stat','上标旗与数据列',4,'083.04',252,308,'左侧短旗说明指标，主体数字在中段占据一整行，底部细分隔线托住注解。',(p,d,a,fg)=>{
  p.shape(0,0,252,306,'M0 0 L1000 0 L1000 1000 L0 1000 Z',g(90,c(a,.21),c(a,.04)),{lineColor:a,lineWidth:1.3});
  p.shape(0,0,198,55,'M0 0 L1000 0 L900 1000 L0 1000 Z',a);
  p.text(d.title||'点位数',17,5,157,43,23,ink(a),true);
  p.text(d.value||'24',15,82,220,106,74,fg,true,'center',{fontFace:strong});
  p.rect(27,211,198,1,a);
  p.text(d.line||'覆盖四条路线',15,220,224,70,20,fg,false,'center');
 });
 part('spread','书页对折与中缝暗影',3,'014.05',850,456,'同高双页之间只留一条窄缝。书脊两侧用相反的渐变，再加几条细边暗示纸张厚度。',(p,d,a)=>{
  for(let j=0;j<2;j++){
    const x=8+418*j;
    p.rect(x,28,416,410,'D6C7AB',{shadow:glow('2E200F',.28,12,7)});
    p.rect(x,17,416,412,g(j?0:180,'CFC1A8','FFF8E8','FEFDF6'));
    photo(p,(d.photos||['89c6b8','9a7344'])[j],x+25,44,366,276);
    p.text((d.labels||['河岸','山城'])[j],x+26,337,368,71,29,'5C4328',true,'center',{fontFace:serif});
  }
 });
}
