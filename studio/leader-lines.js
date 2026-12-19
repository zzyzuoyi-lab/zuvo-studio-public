// All coordinates are slide pixels. The returned line, marker, heading and
// description remain separate editable objects in the editor and PowerPoint.
const bound=(n,a,b)=>Math.max(a,Math.min(b,n));
const number=(n,hi)=>Math.round(bound(Number.isFinite(n)?n:0,0,hi));
export function straightLine(ax,ay,bx,by,color,width=1.8,dash='solid') {
  return {type:'line',x:Math.min(ax,bx),y:Math.min(ay,by),w:Math.max(.1,Math.abs(bx-ax)),h:Math.max(.1,Math.abs(by-ay)),
    flipV:(ax-bx)*(ay-by)<0,color,width,dash};
}
export function leaderParts(mark,index=0) {
  const ax=number(mark.ax,1280),ay=number(mark.ay,720);
  const bx=number(mark.bx,1280),by=number(mark.by,720);
  const left=bx<ax, available=left?bx:1280-bx;
  const w=bound(available-38,108,295),x=bound(left?bx-w-10:bx+10,28,1252-w);
  const align=left?'right':'left';
  const color=/^[\da-f]{6}$/i.test(mark.color)?mark.color:'355A75';
  const ink=mark.light?'FFFFFF':'182B37',secondary=mark.light?'E8EFF7':'42596D';
  const heading=String(mark.title||'').trim(),description=String(mark.description||'').trim();
  const size=bound(Number(mark.size)||23,14,44);
  const lines=(text,font)=>text.split('\n').reduce((a,l)=>a+Math.max(1,Math.ceil([...l].reduce((n,c)=>n+(c.charCodeAt(0)<128?.56:1),0)*font/(w-6))),0);
  const h=Math.ceil(lines(heading,size)*size*1.27)+5;
  const font=Math.max(14,Math.round(size*.76));
  const extra=description?Math.ceil(lines(description,font)*font*1.4)+7:0;
  const y=bound(by-h/2,6,Math.max(6,712-h-extra));
  const end=left?x+w+6:x-6;
  const tag=String(index+1).padStart(2,'0'),r=mark.numbered?16:5;
  const parts=[
    {...straightLine(ax,ay,end,y+h/2,color),name:'引线 '+tag,role:'callout_line'},
    {type:'shape',shape:'ellipse',x:ax-r,y:ay-r,w:r*2,h:r*2,fill:color,lineColor:'FFFFFF',lineWidth:1.5,
      ...(mark.numbered?{text:tag,fontSize:14,fontFace:'Georgia',color:'FFFFFF',bold:true,padding:0,align:'center',valign:'middle'}:{}),
      name:'定位点 '+tag,role:'callout_pin'},
    {type:'text',x,y,w,h,text:heading,align,color:ink,bold:true,padding:0,valign:'middle',fontSize:size,fontFace:mark.face||'Microsoft YaHei',
      name:'标注标题 '+tag,role:'callout_title'},
  ];
  if(description)parts.push({type:'text',x,y:y+h+2,w,h:extra,text:description,align,fontSize:font,padding:0,
    color:secondary,fontFace:'Microsoft YaHei',valign:'top',name:'标注说明 '+tag,role:'callout_body'});
  return parts;
}

export function labelOperations(slide_id,labels) {
  if(!slide_id || !Array.isArray(labels) || !labels.length || labels.length>20)throw Error('Specify a slide ID and 1–20 part labels.');
  const ops=labels.flatMap((label,i)=>{
    if(!label?.title?.trim() || ![label.ax,label.ay,label.bx,label.by].every(Number.isFinite))
      throw Error('Each label needs title and ax, ay, bx, by coordinates.');
    return leaderParts({numbered:true,...label},i).map(element=>({op:'add_element',slide_id,element}));
  });
  if(ops.some(o=>o.element.y+o.element.h>720))throw Error('Shorten the description or move the label.');
  return ops;
}

export function separateParts(images,distance,axis) {
  const directions={vertical:[0,1],horizontal:[1,0],diagonal:[.8,.6]};
  const [dx,dy]=directions[axis]||directions.vertical;
  const px=e=>e.x+e.w/2,py=e=>e.y+e.h/2;
  const list=[...images].sort((a,b)=>(px(a)-px(b))*dx+(py(a)-py(b))*dy);
  const moves=[],guides=[];
  if(list.length<2||!distance)return {moves,guides};
  for(let i=0;i<list.length;i++){
    const e=list[i], d=(i/(list.length-1)-.5)*distance;
    const x=Math.round(bound(e.x+d*dx,0,Math.max(0,1280-e.w)));
    const y=Math.round(bound(e.y+d*dy,0,Math.max(0,720-e.h)));
    const next={...e,x,y};
    if(i){
      const prev=moves[i-1];
      const gap=Math.min(next.w,next.h,prev.w,prev.h)*.26;
      for(const side of [-1,1]) {
        const sx=gap*side*dy,sy=-gap*side*dx;
        guides.push({...straightLine(px(prev)+sx,py(prev)+sy,px(next)+sx,py(next)+sy,'7DA0BC',1.4,'dash'),
          role:'exploded_alignment',name:'部件对位线 '+i});
      }
    }
    moves.push(next);
  }
  return {moves,guides};
}
