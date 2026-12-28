import {directionReview,imageProfile,textContrast,SAMPLE_W as W,SAMPLE_H as H} from './visual-review.js';
import {renderSlide} from './render.js';
import {pathToSvg} from './path.js';

const q=new URLSearchParams(location.search);
const token=document.querySelector('meta[name=zppt-token]').content;
const base='/api/projects/'+encodeURIComponent(q.get('project'));
const url=s=>base+'/'+s+'?token='+encodeURIComponent(token);
const stage=document.querySelector('#stage');
function surface(){
  const canvas=document.createElement('canvas');
  canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.scale(W/1280,H/720);
  return ctx;
}
const pixels=ctx=>ctx.getImageData(0,0,W,H);
const frame={x:0,y:0,w:1280,h:720};
async function load(src){
  const inline=/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(src);
  if(!inline && !/^assets\/[a-zA-Z0-9_.-]+$/.test(src))return null;
  const img=new Image();
  return new Promise(resolve=>{
    img.onload=()=>resolve(img);
    img.onerror=()=>resolve(null);
    img.src=inline?src:url(src);
  });
}
function photo(ctx,img,e){
  const {x,y,w,h}=e, sw=img.naturalWidth,sh=img.naturalHeight;
  const c=e.crop;
  const k=e.fit==='contain'||e.type==='image'&&!e.fit?Math.min(w/sw,h/sh):Math.max(w/sw,h/sh);
  ctx.save();
  ctx.translate(x+w/2,y+h/2);ctx.rotate((e.rot||0)*Math.PI/180);ctx.scale(e.flipH?-1:1,e.flipV?-1:1);
  ctx.translate(-w/2,-h/2);
  ctx.beginPath();
  if(e.clip==='ellipse')ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);
  else ctx.rect(0,0,w,h);
  ctx.clip();
  if(e.clip==='custom'&&e.path)ctx.clip(new Path2D(pathToSvg(e.path,w,h)),'evenodd');
  ctx.globalAlpha=e.opacity??1;
  if(e.brightness || e.contrast)ctx.filter=`brightness(${1+(e.brightness||0)}) contrast(${1+(e.contrast||0)})`;
  if(c)ctx.drawImage(img,(c.l||0)*sw,(c.t||0)*sh,sw*(1-(c.l||0)-(c.r||0)),sh*(1-(c.t||0)-(c.b||0)),0,0,w,h);
  else if(e.fit==='stretch')ctx.drawImage(img,0,0,w,h);
  else ctx.drawImage(img,(w-sw*k)/2,(h-sh*k)/2,sw*k,sh*k);
  ctx.restore();
  return c?Math.min(sw*(1-(c.l||0)-(c.r||0))/w,sh*(1-(c.t||0)-(c.b||0))/h):1/k;
}
function overlay(ctx,e){
  const {x,y,w,h,fill}=e;
  if(!fill||fill==='none'||fill==='slide-bg')return;
  ctx.save();
  ctx.translate(x+w/2,y+h/2);ctx.rotate((e.rot||0)*Math.PI/180);ctx.translate(-w/2,-h/2);
  ctx.globalAlpha=e.opacity??1;
  if(typeof fill==='string')ctx.fillStyle='#'+fill;
  else{
    const a=(fill.angle??90)*Math.PI/180;
    const radius=(Math.abs(w*Math.cos(a))+Math.abs(h*Math.sin(a)))/2;
    const dx=radius*Math.cos(a),dy=radius*Math.sin(a);
    const gradient=fill.type==='radial'?ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.hypot(w,h)/2):
      ctx.createLinearGradient(w/2-dx,h/2-dy,w/2+dx,h/2+dy);
    for(const s of fill.stops)gradient.addColorStop(s.pos,'#'+s.color+Math.round((s.opacity??1)*255).toString(16).padStart(2,'0'));
    ctx.fillStyle=gradient;
  }
  if(e.shape==='custom'&&e.path)ctx.fill(new Path2D(pathToSvg(e.path,w,h)),'evenodd');
  else if(e.shape==='ellipse'){ctx.beginPath();ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);ctx.fill();}
  else ctx.fillRect(0,0,w,h);
  ctx.restore();
}
async function review(deck,slide,report){
  const ctx=surface(),bg=slide.background||deck.theme.colors.background;
  ctx.fillStyle='#'+(bg.color|| (typeof bg==='string'?bg:'FFFFFF'));ctx.fillRect(0,0,1280,720);
  const add=(code,message,el)=>report.issues.push({code,message,slide_id:slide.id,element_id:el.id,level:'warning'});
  renderSlide(slide,deck.theme,{container:stage,assetUrl:url});
  await document.fonts.ready;
  const nodes=new Map([...stage.children].map(n=>[n.dataset.id,n]));
  const subjects=[],coverage=surface();
  let backdrop=null;
  const items=bg.image?[{...frame,type:'image',src:bg.image},...slide.elements]:slide.elements;
  for(const e of items){
    if(e.opacity===0||e.x>=1280||e.y>=720||e.x+e.w<=0||e.y+e.h<=0)continue;
    if(e.type==='image'||e.type==='video'){
      const src=e.type==='image'?e.src:e.poster;
      const img=await load(src);
      if(img){
        const density=photo(ctx,img,e);backdrop=null;
        photo(coverage,img,e);
        if(e.w*e.h>180000){
          const source=surface();
          source.drawImage(img,0,0,1280,720);
          const profile=imageProfile(pixels(source));
          subjects.push({id:e.id||'background',...profile,px_per_unit:+density.toFixed(2)});
          if(profile.flat)add('FLAT_IMAGE','主图缺少有效纹理，请检查是否为纯色位图或占位图。',e);
          if(density<.75)add('SOFT_CROP','裁切后像素不足，请缩小放大倍率或改用更清晰的原图。',e);
        }
      } else report.partial=true;
    }
    if((e.type==='text'||e.type==='shape')&&e.fill){
      if(e.fill==='slide-bg' && bg.image && e.shape==='rect'){
        const img=await load(bg.image);
        if(img)for(const target of [ctx,coverage]){
          target.save();target.beginPath();target.rect(e.x,e.y,e.w,e.h);target.clip();
          photo(target,img,frame);target.restore();
        }
      }else{
        overlay(ctx,e);
        coverage.globalCompositeOperation='destination-out';overlay(coverage,e);coverage.globalCompositeOperation='source-over';
      }
      backdrop=null;
    }
    if(e.type==='table'&&!e.rot&&!e.rot3d){
      const target=nodes.get(e.id),grid=target?.querySelector('table');
      if(!grid)continue;
      // A CSS table's minimum row heights can push its last row outside
      // a nominally valid shape. Inspect the actual cells after font loading.
      const box=grid.getBoundingClientRect(),frameRect=target.getBoundingClientRect();
      const canvas=stage.getBoundingClientRect();
      if(box.bottom>canvas.bottom+1||box.right>canvas.right+1||
         box.height>frameRect.height+2||box.width>frameRect.width+2)
        add('TABLE_OVERFLOW','表格实际占用 '+Math.ceil(box.width)+' × '+Math.ceil(box.height)+' 像素，请留足行高和列宽，并核对末行。',e);
      else if([...grid.querySelectorAll('td,th')].some(c=>c.scrollWidth>c.clientWidth+2))
        add('CELL_OVERFLOW','有单元格的文字超出列宽。请缩短内容或重新分配列宽。',e);
      continue;
    }
    if((!e.text&&!e.runs?.length)||e.vertical||e.rot3d||e.textFill||e.rot)continue;
    const node=nodes.get(e.id), inner=node?.querySelector('.zp-text-inner');
    if(!inner)continue;
    const range=document.createRange();
    range.selectNodeContents(inner);
    const bounds=node.getBoundingClientRect(),origin=stage.getBoundingClientRect();
    const lines=[...range.getClientRects()].filter(r=>r.width>1&&r.height>1);
    // DOM ranges include font leading. Keep horizontal overflow strict and
    // allow the built-in ascender/descender overshoot on display numerals.
    const leading=Math.max(5,(e.fontSize||18)*.14);
    if(lines.some(r=>r.left<bounds.left-3||r.right>bounds.right+3||r.top<bounds.top-leading||r.bottom>bounds.bottom+leading))
      add('FONT_SPILL','字体实际排版超出文本框，请调整框宽、字号或分行。',e);
    if(e.runs?.some(r=>r.color)||e.opacity<.7)continue;
    // Only sample glyphs, excluding the paragraph container and anything
    // hidden under a drawer or a later opaque foreground shape.
    const above=items.slice(items.indexOf(e)+1).filter(o=>o.type==='shape' && (o.opacity??1)>.96 &&
      (o.shape||'rect')==='rect' && typeof o.fill==='string' && o.fill!=='none' && !o.rot);
    const rects=[...inner.querySelectorAll('span')].flatMap(el=>[...el.getClientRects()]).map(r=>({
      x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height
    })).filter(r=>!above.some(a=>a.x<=r.x && a.y<=r.y && a.x+a.w>=r.x+r.w && a.y+a.h>=r.y+r.h));
    const ratio=textContrast(backdrop??=pixels(ctx),rects,e.color||deck.theme.colors.text);
    if(ratio!==null && ratio<(e.fontSize>=29?2.6:3.6)){
      add('PHOTO_CONTRAST',`文字与底图的局部对比度约 ${ratio}∶1，请移到留白处或调整局部明暗。`,e);
    }
  }
  const alpha=pixels(coverage).data;
  let amount=0;
  for(let i=3;i<alpha.length;i+=4)amount+=Math.max(0,Math.min(1,(alpha[i]/255-.09)/.25));
  report.visible_pct=Math.round(amount*100/(W*H));
  if(!report.partial && subjects.length && report.visible_pct<38)
    add('LOW_MEDIA_COVERAGE',`扣除透明区域和遮挡后可见影像约 ${report.visible_pct}%，请调整主图。`,{});
  report.subjects=subjects;
  report.text_zones=imageProfile(pixels(ctx)).text_zones;
  stage.replaceChildren();
  return report;
}
async function run(){
  const res=await fetch(base,{headers:{'x-zppt-token':token}});
  if(!res.ok)throw Error();
  const {deck}=await res.json();
  const ids=new Set(q.getAll('slide'));
  const pages=[],assets=[];
  const reports=directionReview(deck);
  for(const [i,s] of deck.slides.entries())if(ids.has(s.id))pages.push(await review(deck,s,reports[i]));
  for(const src of q.getAll('asset')){
    const img=await load(src);
    if(!img){assets.push({src,unavailable:true});continue;}
    const ctx=surface();photo(ctx,img,frame);
    assets.push({src,width:img.naturalWidth,height:img.naturalHeight,...imageProfile(pixels(ctx))});
  }
  return {revision:deck.revision,pages,assets};
}
try{
  const report=await run();
  document.querySelector('#result').textContent=encodeURIComponent(JSON.stringify(report));
}catch{document.querySelector('#result').textContent='error';}
