import {renderSlide} from './render.js';
const query=new URLSearchParams(location.search);
const token=document.querySelector('meta[name=zppt-token]').content;
const headers={'x-zppt-token':token};
const base='/api/projects/'+encodeURIComponent(query.get('project'));
const url=src=>src.startsWith('data:')?src:base+'/'+src+'?token='+encodeURIComponent(token);

function ready(image){
  if(image.complete)return image.naturalWidth?Promise.resolve():Promise.reject(Error('image'));
  return new Promise((resolve,reject)=>{image.addEventListener('load',resolve,{once:true});image.addEventListener('error',reject,{once:true});});
}
async function draw(slide,theme){
  const elements=slide.elements.map(e=>e.type==='video'&&e.poster?{...e,type:'image',src:e.poster}:e);
  const stage=renderSlide({...slide,elements},theme,{assetUrl:url});
  const waiting=[];
  if(slide.background?.image){
    const bg=new Image();bg.src=url(slide.background.image);
    waiting.push(ready(bg));
  }
  for(const im of stage.querySelectorAll('img'))waiting.push(ready(im));
  for(const v of stage.querySelectorAll('video')){
    v.autoplay=false;v.muted=true;v.pause();v.preload='auto';
    waiting.push(new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('video')),12000);
      const capture=()=>{
        clearTimeout(timer);
        const canvas=document.createElement('canvas');
        canvas.width=v.videoWidth;canvas.height=v.videoHeight;
        if(!canvas.width||!canvas.height)return reject(Error('video'));
        canvas.style.cssText=v.style.cssText;
        canvas.getContext('2d').drawImage(v,0,0);
        v.replaceWith(canvas);v.removeAttribute('src');v.load();resolve();
      };
      if(v.readyState>=2)capture();
      else{v.addEventListener('loadeddata',capture,{once:true});v.addEventListener('error',reject,{once:true});}
    }));
  }
  document.body.appendChild(stage);
  await Promise.all(waiting);
}
const job=base+'/print-session/'+encodeURIComponent(query.get('id'));
try{
  const response=await fetch(job,{headers});
  if(!response.ok)throw Error();
  const deck=await response.json();
  document.title=deck.title||'Zuvo Studio';
  for(let i=0;i<deck.slides.length;i+=5)await Promise.all(deck.slides.slice(i,i+5).map(s=>draw(s,deck.theme)));
  void document.body.offsetHeight;
  await document.fonts.ready;
  if([...document.fonts].some(f=>f.status==='error'))throw Error('font');
  await fetch(job,{method:'POST',headers,body:JSON.stringify({pages:deck.slides.length})});
}catch(e){
  document.body.replaceChildren();
  await fetch(job,{method:'POST',headers,body:JSON.stringify({failed:true})}).catch(()=>{});
}