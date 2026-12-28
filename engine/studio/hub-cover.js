import {renderSlide} from './render.js';

// Render only the reviewed template, never the active document. Embed local
// bitmaps into a detached stage. No HTML, SVG or asset URL goes to the server.
export async function makeCover(doc,assetUrl){
  const slide=structuredClone(doc.slides[0]);
  slide.elements=slide.elements.flatMap(el=>{
    if(el.type!=='video')return [el];
    return el.poster?[{...el,type:'image',src:el.poster}]:[];
  });
  const sources=new Set([slide.background?.image,...slide.elements.flatMap(e=>[e.src,e.textFill?.src])].filter(Boolean));
  const images=new Map();
  for(const src of sources){
    if(!/^assets\/[a-f0-9]{64}\.(jpg|png)$/.test(src))throw Error('不支持的封面素材');
    const response=await fetch(assetUrl(src),{redirect:'error'});
    if(!response.ok)throw Error('无法读取封面素材');
    const bitmap=await createImageBitmap(await response.blob());
    try{
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(scale*bitmap.width));canvas.height=Math.max(1,Math.round(scale*bitmap.height));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      images.set(src,canvas.toDataURL(src.endsWith('.jpg')?'image/jpeg':'image/png',.85));
    }finally{bitmap.close();}
  }
  const stage=renderSlide(slide,doc.theme,{assetUrl:s=>images.get(s)||''});
  const sheet=[...document.styleSheets].find(s=>s.href?.endsWith('/studio/slide.css'));
  const styles=document.createElement('style');
  styles.textContent='*{box-sizing:border-box}'+[...sheet.cssRules].map(x=>x.cssText).join('\n');
  stage.prepend(styles);
  const xml=new XMLSerializer().serializeToString(stage);
  if(xml.length>12*1024*1024)throw Error('复杂封面');
  const src='<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">'+
    '<foreignObject width="1280" height="720">'+xml+'</foreignObject></svg>';
  const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(src);
  await image.decode();
  const out=document.createElement('canvas');
  out.width=512;out.height=288;
  out.getContext('2d').drawImage(image,0,0,512,288);
  for(const quality of [.84,.65,.45,.25]){
    const jpeg=out.toDataURL('image/jpeg',quality);
    if(jpeg.length<87000)return jpeg;
  }
  throw Error('封面过大');
}
