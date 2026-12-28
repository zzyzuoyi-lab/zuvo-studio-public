import { pen,place,fit,partScale,gradient as g,paint as c,ink,cut,wedge,slash,tray } from './draw.js';
import {annulus} from './figures.js';

// A source record contains measured boxes, primitive classes and colour
// references only. Do not interpret it as a deck or as executable operations.
export function pageList(rows){
 return rows.flatMap((deck,i)=>deck.map(([name,accent,count,pictures,gradients,reflections,largest,method,piece,layout],j)=>{
  const key=String(i+1).padStart(3,'0')+'.'+String(j+1).padStart(2,'0');
  return {key,name,accent,count,pictures,gradients,reflections,largest,method,piece,layout,deck:i+1,page:j+1};
 }));
}
const star=Array.from({length:10},(_,i)=>[500+Math.sin(Math.PI*i/5)*(i%2?205:495),500-Math.cos(Math.PI*i/5)*(i%2?205:495)]).map(([x,y],i)=>(i?'L':'M')+Math.round(x)+' '+Math.round(y)).join(' ')+' Z';
const outlines={cut,chev:wedge,tray,slant:slash,star,arc:annulus(-Math.PI*.5,Math.PI*.5,470),ring:annulus(0,Math.PI*2,345),
 corner:'M0 0 L1000 0 L1000 200 L200 200 L200 1000 L0 1000 Z'};
const shapes={diamond:'diamond',triangle:'triangle',circle:'ellipse',hex:'hexagon',arrow:'rightArrow',soft:'roundRect'};
function sketch(nodes,sample,opt){
 const t=pen(),base=opt.accent||sample.accent||'51C6FF';
 let labels=0,nums=0;
 for(const [kind,x,y,w,h,rot,grad,hue]of nodes){
  if(w<1||h<1)continue;
  const color=opt.accent||hue||base,fg=opt.ink||'D9EAFE';
  const props=rot?{rot}:{};
  if(kind==='text'||kind==='numbers'){
   // Replace every original text line, including short labels, with new content.
   const numeric=kind==='numbers',size=Math.min(h*.64,w/4.6,52);
   if(size>=13&&opt.copy){
    const phrase=numeric?String(opt.value??(++nums*12)):(opt.labels?.[labels]||opt.title||['观测记录','晴空时段','风向变化','点位分布'][labels%4]);
    const str=phrase.slice(0,Math.max(1,Math.floor(w/size)));
    ++labels;t.text(str,x,y,w,h,size,fg,true,'center',props);
   }else{
    const n=Math.min(4,Math.max(1,Math.round(h/28)));
    for(let r=0;r<n;r++)t.rect(x,y+(r+.26)*h/n,w*(r===n-1?.72:.97),Math.max(1,h/n*.44),numeric?base:fg,{opacity:numeric?.96:.65,role:'line',...props});
   }
  }else if(kind==='photo'){
   t.rect(x,y,w,h,g(145,c(base,.5),c(opt.accent2||opt.accent||'31537A',.78)),{role:'window',lineColor:base,lineWidth:1,...props});
   t.shape(x,y,w,h,'M0 1000 L0 833 L355 386 L570 679 L730 512 L1000 850 L1000 1000 Z',fg,{opacity:.35,...props});
  }else if(kind==='plot'){
   for(let i=0;i<4;i++)t.rect(x+i*w/4,y+h*(.6-.15*i),w*.2,h*(.4+.15*i),base,{role:'bar'});
  }else if(kind==='line'||kind==='outline'){
   t.rect(x,y,w,h,kind==='line'?color:'none',{lineColor:color,lineWidth:1.6,...props});
  }else{
   const paint=grad?g(90,c(color,.07),c(color,.76)):color;
   const style={...props,opacity:grad?.92:.72};
   if(outlines[kind])t.shape(x,y,w,h,outlines[kind],paint,style);
   else t.rect(x,y,w,h,paint,{...style,shape:shapes[kind]||'rect'});
  }
 }
 return t.els;
}
export function fromPage(sample,id,opts={},full=false){
 const nodes=full&&sample.layout.length?sample.layout:sample.piece;
 if(!nodes?.length)throw Error('本页只有整幅背景，未发现可拆分的对象。');
 if(opts.labels!=null&&(!Array.isArray(opts.labels)||opts.labels.some(s=>typeof s!=='string'||s.length>96)))throw Error('请填写简短的文字数组。');
 const els=sketch(nodes,sample,{...opts,copy:!full&&opts.copy!==false&&!!(opts.title||opts.labels?.length||opts.value)});
 if(!els.length)throw Error('此页没有可用的图形。');
 if(full){
  const clipped=els.map(e=>({...e,x:Math.max(e.x,0),y:Math.max(e.y,0)})).filter(e=>e.x<1279&&e.y<719);
  for(const e of clipped){e.w=Math.min(e.w,1280-e.x);e.h=Math.min(e.h,720-e.y);}
  return place(clipped,id,0,0);
 }
 const {x,y,k}=fit(els,1280,720,20);
 const originalWidth=Math.max(...els.map(e=>e.x+e.w))-Math.min(...els.map(e=>e.x));
 const originalHeight=Math.max(...els.map(e=>e.y+e.h))-Math.min(...els.map(e=>e.y));
 const size=opts.w==null&&opts.h==null&&opts.scale==null?{w:Math.min(850,Math.max(300,originalWidth))}:opts;
 const scale=Math.min(k,partScale(size,Math.max(1,originalWidth),Math.max(1,originalHeight)));
 const dx=opts.x==null?640+(x-640)*scale/k:opts.x-scale*Math.min(...els.map(e=>e.x));
 const dy=opts.y==null?360+(y-360)*scale/k:opts.y-scale*Math.min(...els.map(e=>e.y));
 return place(els,id,dx,dy,scale);
}
