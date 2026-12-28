// All measurements use the 1280 × 720 Studio stage. A motif produces ordinary
// elements, even its ornament, contour, shadow and text. No screenshot payloads.
export const staticInsertPrefix='插入静态技法 · ';
export const cyan='74F5FF', white='F6FBFF', navy='061D40', blue='008EDC';
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const dec=x=>Math.round(x*100)/100;
export const paint=(color,a=1)=>({color,opacity:a});
export function gradient(angle,...colors) {
  return {type:'linear',angle,stops:colors.map((z,i)=>({pos:i/(colors.length-1),...(typeof z==='string'?{color:z}:z)}))};
}
export const glow=(color,opacity=.45,blur=12,distance=0)=>({color,opacity,blur,distance,angle:90});
export const cut='M36 0 L964 0 L1000 112 L1000 888 L964 1000 L36 1000 L0 888 L0 112 Z';
export const slash='M0 0 L744 0 L1000 1000 L256 1000 Z';
export const tray='M166 0 L834 0 L1000 1000 L0 1000 Z';
export const wedge='M0 0 L452 0 L1000 500 L452 1000 L0 1000 L545 500 Z';
export const boxCut='M0 0 L962 0 L1000 45 L1000 423 L983 441 L983 767 L1000 802 L1000 1000 L25 1000 L0 973 L0 625 L17 609 L17 279 L0 251 Z';
export function ink(bg){
 const n=parseInt(bg,16);return (n>>16)*.299+((n>>8)&255)*.587+(n&255)*.114>147?'102A48':white;
}
export function polygon(pts,closed=true) {
 return pts.map(([x,y],i)=>(i?'L':'M')+dec(x)+' '+dec(y)).join(' ')+(closed?' Z':'');
}
export function pathForPoints(pts,x,y,w,h){return polygon(pts.map(([a,b])=>[1000*(a-x)/w,1000*(b-y)/h]));}
export function pen(){
 const els=[];
 const add=e=>{els.push(e);return e;};
 const rect=(x,y,w,h,fill,more={})=>add({type:'shape',shape:'rect',x,y,w,h,fill,role:'panel',...more});
 const circ=(x,y,w,h,fill,more)=>rect(x,y,w,h,fill,{shape:'ellipse',role:'disc',...more});
 const shape=(x,y,w,h,path,fill,more)=>rect(x,y,w,h,fill,{shape:'custom',path,role:'contour',...more});
 const text=(text,x,y,w,h,fontSize,color=white,bold=true,align='left',extra={})=>add({type:'text',x,y,w,h,text:String(text),fontFace:'Microsoft YaHei',fontSize,color,bold,padding:0,lineHeight:1.23,valign:'middle',align,role:'label',...extra});
 const line=(x,y,w,h,col='FFFFFF',width=1,extra)=>add({type:'line',x,y,w,h,color:col,width,role:'rule',...extra});
 function halo(x,y,w,h,color,alpha=.84){
   circ(x,y,w,h,{type:'radial',stops:[{color:'FFFFFF',opacity:alpha,pos:0},{color,opacity:alpha*.65,pos:.29},{color,opacity:0,pos:1}]},{role:'halo'});
 }
 return {els,add,rect,circ,shape,text,line,halo};
}
export function place(els,id,x,y,scale=1){
 if(!/^[a-z][a-z0-9_-]{0,38}$/i.test(id))throw Error('组件编号须以字母开头，最多 39 位。');
 if(![x,y,scale].every(Number.isFinite)||scale<.02||scale>12)throw Error('组件位置或缩放无效。');
 return els.map((e,j)=>{
   const a={...e,id:id+'_'+(j+1),group:id,x:dec(x+e.x*scale),y:dec(y+e.y*scale),w:Math.max(.1,dec(e.w*scale)),h:Math.max(.1,dec(e.h*scale))};
   for(const k of ['fontSize','width','radius','lineWidth','letterSpacing','padding','softEdge','blur','depth']){
     if(e[k]==null)continue;
     const px=dec(e[k]*scale);
     a[k]=k==='fontSize'?clamp(px,4,400):k==='softEdge'?clamp(px,1,134):
       k==='letterSpacing'?clamp(px,-12,100):k==='depth'||k==='blur'?clamp(px,0,100):px;
   }
   if(e.textOutline)a.textOutline={...e.textOutline,width:clamp(dec(e.textOutline.width*scale),.01,24)};
   if(a.runs)a.runs=a.runs.map(r=>r.fontSize?{...r,fontSize:clamp(dec(r.fontSize*scale),4,400)}:r);
   if(a.shadow)a.shadow={...e.shadow,blur:clamp(e.shadow.blur*scale,0,200),distance:clamp(e.shadow.distance*scale,0,200)};
   return a;
 });
}
// Width and height describe a bounding box. Scale uniformly so a circle,
// its label and its border keep the same proportions at every size.
export function partScale(d,w,h){
 for(const key of ['w','h','scale'])if(d[key]!=null&&(!Number.isFinite(d[key])||d[key]<=0))
   throw Error('组件尺寸和缩放必须为正数。');
 if(d.scale!=null && (d.w!=null||d.h!=null))throw Error('请用 scale 或 w、h 指定组件大小。');
 if(d.w==null&&d.h==null)return d.scale??1;
 return Math.min((d.w??Infinity)/w,(d.h??Infinity)/h);
}
export function fit(els,maxW,maxH,padding=0){
 const x=Math.min(...els.map(e=>e.x)),y=Math.min(...els.map(e=>e.y));
 const w=Math.max(...els.map(e=>e.x+e.w))-x,h=Math.max(...els.map(e=>e.y+e.h))-y;
 const k=Math.min(10,(maxW-padding*2)/Math.max(w,1),(maxH-padding*2)/Math.max(h,1));
 return {x:(maxW-w*k)/2-x*k,y:(maxH-h*k)/2-y*k,k};
}
export function titleRuns(p,strings,x,y,w,h,fs){
 const runs=strings.map(([text,color,fontSize,bold=true])=>({text:String(text),color,bold,fontSize:fontSize||fs}));
 p.text(runs.map(r=>r.text).join(''),x,y,w,h,fs,runs[0].color,true,'left',{runs,role:'heading'});
}
