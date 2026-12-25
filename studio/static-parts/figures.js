import {regions} from './regions.js';
import {clamp,gradient as g,paint as c,glow,cyan,white,blue,polygon,pathForPoints,pen,place} from './draw.js';
const PI=Math.PI;
const pack=(points,close=true)=>polygon(points,close);
const pieColors=['41C5F3','00ABE1','50E4F6'];
// Three independent walls under adjacent top faces. Clip the wall to the
// viewer-facing semicircle. Values, angles and labels all use the same sum.
export function pie(p,d){
 const vals=d.values??[48,32,20],labels=d.labels??['晨场','午场','晚场'];
 if(!Array.isArray(vals)||vals.length!==3||!vals.every(v=>Number.isFinite(v)&&v>0&&v<=1e8))throw Error('需要三个正数。');
 if(!Array.isArray(labels)||labels.length!==3||labels.some(s=>typeof s!=='string'||!s.trim()||s.length>6))throw Error('三个分类名称分别填写 1 至 6 字。');
 const sum=vals.reduce((a,b)=>a+b,0),v=vals.map(k=>k/sum);
 if(Math.min(...v)<.075)throw Error('为给扇内标签留出空间，每块占比应至少为 7.5%。');
 const cx=283,cy=172,rx=221,ry=100,h=46;
 const point=(a,r=1)=>[cx+Math.cos(a)*rx*r,cy+Math.sin(a)*ry*r];
 const arc=(a,b)=>Array.from({length:49},(_,i)=>point(a+(b-a)*i/48));
 const face=(pts,paint,role)=>{
  const us=pts.map(o=>o[0]),vs=pts.map(o=>o[1]),x=Math.min(...us),y=Math.min(...vs),w=Math.max(...us)-x,r=Math.max(...vs)-y;
  p.shape(x,y,w,r,pathForPoints(pts,x,y,w,r),paint,{role});
 };
 // Bisect the widest sector across the front and keep the other labels high.
 const order=[0,1,2].sort((a,b)=>v[b]-v[a]);
 let a=PI/2-v[order[0]]*PI;
 const spans=order.map(i=>{const l=a;a+=v[i]*PI*2;return [i,l,a];});
 p.circ(74,156,425,170,'1D4767',{opacity:.14,softEdge:18});
 for(const [i,start,end]of spans)for(const off of [-2*PI,0,2*PI]){
   const lo=Math.max(0,start+off),hi=Math.min(PI,end+off);if(hi-lo<.001)continue;
   const q=arc(lo,hi);
   face([...q,...q.slice().reverse().map(([x,y])=>[x,y+h])],g(0,pieColors[i],'125474','103C59'),'wall');
 }
 for(const [i,lo,hi]of spans)face([[cx,cy],...arc(lo,hi)],pieColors[i],'slice');
 const percent=v.map(a=>Math.floor(a*100));
 const byRemainder=order.slice().sort((a,b)=>(v[b]*100-percent[b])-(v[a]*100-percent[a]));
 for(let j=0,k=100-percent.reduce((a,b)=>a+b);j<k;j++)percent[byRemainder[j]]++;
 for(const [i,lo,hi]of spans){
   const m=(lo+hi)/2,[x,y]=point(m,v[i]<.15?.77:.61);
   p.text(percent[i]+'%',x-39,y-21,78,42,v[i]<.15?20:25,'053655',true,'center',{role:'percent'});
   const outX=i===order[0]?411:i===order[1]?4:397, outY=i===order[0]?319:17;
   const [tx,ty]=point(m,.92),destX=outX+82,destY=outY+(outY===17?40:2);
   p.line(Math.min(tx,destX),Math.min(ty,destY),Math.abs(tx-destX),Math.abs(ty-destY),'2878A3',1.4,{flipV:(tx-destX)*(ty-destY)<0});
   p.circ(tx-3,ty-3,6,6,'114363');
   const s=String(vals[i])+(d.unit??'人');
   p.text(s,outX,outY,162,42,Math.min(26,Math.floor(150/Math.max(1,s.length))),'07598D',true,'center',{role:'amount'});
 }
 labels.forEach((s,j)=>{p.rect(30+j*179,375,18,12,pieColors[j]);p.text(s,58+j*179,364,145,34,18,'244360',false);});
}
const mapColors=['B6E2F3','6CC6DF','218EBE','1664A1','ED7834'];
export function map(p,d){
 const key=d.labels??['80 及以上','60 至 79','40 至 59','20 至 39','低于 20'];
 if(!Array.isArray(key)||key.length!==5||key.some(x=>typeof x!=='string'||x.length>9))throw Error('图例需要 5 档，每档最多 9 字。');
 if(d.levels!=null&&(!Array.isArray(d.levels)||d.levels.length!==regions.length||d.levels.some(n=>!Number.isInteger(n)||n<0||n>4)))throw Error('请为每个轮廓选择 0 至 4 之间的色阶。');
 regions.forEach((group,j)=>{
  const points=group.flat(),xx=points.map(pt=>pt[0]),yy=points.map(pt=>pt[1]);
  const x=Math.min(...xx),y=Math.min(...yy),w=Math.max(...xx)-x,h=Math.max(...yy)-y;
  if(!w||!h)return;
  const layer=d.levels?.[j]??[0,1,2,3,4,3,1,0,2,0,3,4,1,2,0,3,1,1,2,4,1,0,2,1,2,3,0,1,2,0,2,1,0,3,2,2][j];
  const shape=group.map(pts=>pathForPoints(pts,x,y,w,h)).join(' ');
  p.shape(x*.492,13+y*.492,w*.492,h*.492,shape,mapColors[layer],{lineColor:'FFFFFF',lineWidth:1,role:'region'});
 });
 p.text(d.title||'场次 / 月',429,83,165,41,20,'114B6F');
 key.forEach((s,i)=>{p.rect(430,145+i*38,30,15,mapColors[4-i]);p.text(s,470,131+i*38,150,41,16,'1B3B52',false);});
}
// Papers are rebuilt as vectors, with no scans, signatures, official marks or seals.
function paper(p,x,y,w,h,lean,shrink,colour,mirror=0,ledger=false){
 const pt=(a,b)=>[x+w*a,y+h*(b+lean*a+(a-.5)*(b-.5)*shrink)];
 function square(l,t,r,b,f,style={}){
  const pts=[pt(l,t),pt(r,t),pt(r,b),pt(l,b)],xx=pts.map(z=>z[0]),yy=pts.map(z=>z[1]);
  const u=Math.min(...xx),v=Math.min(...yy),s=Math.max(...xx)-u,z=Math.max(...yy)-v;
  p.shape(u,v,s,z,pathForPoints(pts,u,v,s,z),f,style);
 }
 if(mirror){
  const a=pt(0,1),b=pt(1,1),depth=h*mirror,base=Math.min(a[1],b[1]),bh=Math.abs(a[1]-b[1])+depth;
  p.shape(a[0],base,w,bh,pathForPoints([a,b,[b[0],b[1]+depth],[a[0],a[1]+depth]],a[0],base,w,bh),g(90,c(colour,.46),c(colour,.15),c(colour,0)),{role:'reflection'});
 }
 square(0,0,1,1,colour,{shadow:glow('001735',.33,6,4),role:'paper'});
 square(.06,.049,.94,.943,'none',{lineWidth:1,lineColor:ledger?'6BADC8':'C9984E'});
 square(.095,.075,.905,.918,'none',{lineWidth:.75,lineColor:ledger?'A2C6D7':'DBC085'});
 square(.28,.175,.72,.212,ledger?'367EA3':'947544');
 for(let k=0;k<14;k++){
  const y=.305+k*.024+(k>4?.02:0);
  square(.16,y,[.82,.71,.848,.792,.574][k%5],y+.006,k%4?'9CAAB8':'626F85');
 }
 if(ledger){
  for(let k=0;k<4;k++)square(.15,.677+k*.052,.85,.682+k*.052,'78ABC4');
  for(let k=0;k<3;k++)square(.18+k*.29,.677,.187+k*.29,.839,'78ABC4');
 }else{
  const [a,b]=pt(.7,.787);
  p.circ(a-w*.086,b-w*.086,w*.172,w*.172,'E9A655',{role:'medallion'});
  p.circ(a-w*.056,b-w*.056,w*.112,w*.112,'none',{lineWidth:1.1,lineColor:'FFEDBA'});
  square(.17,.797,.51,.81,'728396');
 }
}
export function gallery(p,d){
 // Ground and translucent wings are independent parts.
 for(let i=0;i<6;i++)paper(p,22+i*47,44+29*i,105,176,-.033,.14,'DAF1FC',.4);
 for(let i=0;i<7;i++)paper(p,949-i*42,39+i*24,119,181,.13,-.12,'FFFDFC',.4);
 paper(p,363,179,129,181,0,0,'FFFEF8');
 paper(p,546,179,129,181,0,0,'FFFEF8');
}
export function files(p,d){
 const draw=(x,y,w,h,rot)=>{
  const local=pen();paper(local,0,0,w,h,0,0,'F9FDFF',0,true);
  const a=rot*Math.PI/180;
  for(const e of local.els){
   const dx=e.x+e.w/2-w/2,dy=e.y+e.h/2-h/2;
   p.add({...e,x:x+w/2+Math.cos(a)*dx-Math.sin(a)*dy-e.w/2,y:y+h/2+Math.sin(a)*dx+Math.cos(a)*dy-e.h/2,rot});
  }
 };
 p.shape(17,77,393,218,boxPlate,g(90,c('80E7FF',.1),c('80E7FF',.26)),{lineColor:cyan,lineWidth:1.1});
 p.rect(302,55,132,1,cyan);p.rect(434,55,1,70,cyan);
 for(let j=0;j<2;j++)p.shape(65+j*89,235,148,66,'M0 74 L1000 0 L1000 1000 L0 1000 Z',g(90,c('DBEFF7',.42),c(cyan,0)),{rot:j?15:-6,role:'reflection'});
 draw(66,26,157,218,-7);draw(197,43,149,213,15);
}
const boxPlate='M0 0 L1000 0 L1000 1000 L0 1000 Z';
export function arcPoints(cx,cy,rx,ry,a,b,steps=45){
 return Array.from({length:steps+1},(_,i)=>[cx+rx*Math.cos(a+(b-a)*i/steps),cy+ry*Math.sin(a+(b-a)*i/steps)]);
}
export function annulus(start,end,r=310){
 return pack([...arcPoints(500,500,498,498,start,end),...arcPoints(500,500,r,r,end,start)]);
}
