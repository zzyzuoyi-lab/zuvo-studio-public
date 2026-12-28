// Scale only approved assets, in the browser. Keep transparent artwork as PNG.
// The source project and the server's bounded .ztemplate validation stay intact.
import {MIB as MiB, TEMPLATE_BYTES, IMAGE_BYTES} from './template-limits.js';
const nextFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
async function scaleBitmap(blob,edge,quality){
  const bitmap=await createImageBitmap(blob);
  try{
    const canvas=document.createElement('canvas');
    const s=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*s));
    canvas.height=Math.max(1,Math.round(bitmap.height*s));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let alpha=false;
    if(blob.type!=='image/jpeg'){
      const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255){alpha=true;break;}
    }
    const encoded=canvas.toDataURL(alpha?'image/png':'image/jpeg',quality);
    canvas.width=canvas.height=0;
    if(!/^data:image\/(jpeg|png);base64,/.test(encoded))throw Error('图片编码失败，请检查素材。');
    return {data:encoded,pixels:Math.max(1,Math.round(s*bitmap.width))*Math.max(1,Math.round(s*bitmap.height))};
  }finally{bitmap.close();}
}
export async function fitMedia(images,licenses,sourceFor,progress){
  const selected=images.filter(im=>licenses[im.key]?.confirmed&&im.supported);
  const result=structuredClone(licenses);
  const queue=[];
  let total=0,pixels=0;
  for(const im of selected){
    const url=sourceFor(im);
    if(im.video||!url)continue;
    const res=await fetch(url,{redirect:'error'});
    if(!res.ok)throw Error('无法读取授权图片，请重新选择素材。');
    const blob=await res.blob();
    total+=blob.size;
    const head=new DataView(await blob.slice(0,24).arrayBuffer());
    let width,height;
    if(head.byteLength===24&&head.getUint32(0)===0x89504e47){
      width=head.getUint32(16);height=head.getUint32(20);
    }else{
      const bmp=await createImageBitmap(blob);width=bmp.width;height=bmp.height;bmp.close();
    }
    if(width*height>64000000||!width||!height)throw Error('图片 '+im.key.slice(5)+' 分辨率过高或无效，请先缩小原图。');
    pixels+=width*height;
    queue.push({key:im.key,blob,size:blob.size,pixels:width*height,edge:Math.max(width,height)});
  }
  // Leave room for the scene and Base64 overhead. The final packer checks exact bytes.
  const videos=selected.reduce((n,x)=>n+(x.video?x.mediaBytes||0:0),0);
  const target=Math.max(0,(TEMPLATE_BYTES-2*MiB)*.75-videos);
  const pixelBudget=selected.some(x=>x.video)?76000000:94000000;
  const oversize=v=>v.size>IMAGE_BYTES||v.pixels>24000000||v.edge>8192;
  const within=()=>total<=target&&pixels<=pixelBudget&&queue.every(v=>!oversize(v));
  if(within())return {licenses:result,changed:0};
  const changed=new Set();
  const passes=queue.length>60?[[1280,.92],[960,.89],[720,.85],[512,.82],[384,.8]]:
    [[1600,.93],[1280,.9],[960,.86],[720,.84],[512,.82]];
  for(const [edge,quality] of passes){
    queue.sort((a,b)=>Number(oversize(b))-Number(oversize(a))||
      (pixels>pixelBudget?b.pixels-a.pixels:b.size-a.size));
    for(const [index,item] of queue.entries()){
      if(within())break;
      if(!oversize(item)&&item.size<70*1024&&pixels<=pixelBudget)continue;
      if(!oversize(item)&&item.edge<=edge&&item.size<135*1024)continue;
      progress('正在精简授权素材 · '+(index+1)+' / '+queue.length+' · 最长边 '+edge+' px');
      await nextFrame();
      const scaled=await scaleBitmap(item.blob,edge,quality);
      const bytes=Math.ceil(scaled.data.length*.75);
      if(bytes<item.size||oversize(item)||pixels>pixelBudget&&scaled.pixels<item.pixels){
        total+=bytes-item.size;pixels+=scaled.pixels-item.pixels;
        Object.assign(item,{size:bytes,pixels:scaled.pixels,edge:Math.min(item.edge,edge)});
        result[item.key].optimized=scaled.data;
        changed.add(item.key);
      }
    }
    if(within())break;
  }
  if(!within())throw Error('图片仍然较大，请减少所选素材或分批制作。');
  return {licenses:result,changed:changed.size};
}
