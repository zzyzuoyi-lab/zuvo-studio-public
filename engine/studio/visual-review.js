// Art direction at the same 1280 x 720 coordinates as the editor. A thumbnail
// is a useful exposure/composition signal, never evidence of subject relevance.
import {resolveType,FAMILIES} from './fonts.js';
import {schedule,motionClass,moveOffset} from './motion.js';

export const SAMPLE_W=240, SAMPLE_H=135;
const pct=v=>Math.round(v*100);
const clamp=v=>Math.max(0,Math.min(1,v));
const channel=v=>v<=10?v/3294.6:((v/255+.055)/1.055)**2.4;
const linear=Array.from({length:256},(_,v)=>channel(v));
const luminance=(r,g,b)=>linear[r]*.2126+linear[g]*.7152+linear[b]*.0722;
const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
const luma=(data,k)=>luminance(data[k],data[k+1],data[k+2]);
export function imageProfile({data,width,height}){
  const areas=['左上','右上','左下','右下','中间'].map((zone,i)=>{
    const x=Math.floor(width*[.04,.55,.04,.55,.295][i]);
    const y=Math.floor(height*[.08,.08,.56,.56,.32][i]);
    let ink=0,white=0,n=0,edge=0;
    for(let j=y;j<y+Math.floor(height*.36);j++)for(let c=x;c<x+Math.floor(width*.41);c++){
      const k=(j*width+c)*4;
      if(data[k+3]<150)continue;
      const v=luma(data,k);
      ink+=contrast(.012,v)>=4.5;white+=contrast(1,v)>=4.5;n++;
      if(c>0)edge+=Math.abs(v-luma(data,k-4));
    }
    return {zone,ink:ink>=white?'深字':'白字',clear:n?pct(Math.max(ink,white)/n):0,
      score:n?Math.max(ink,white)/n-Math.min(.5,edge/n*2):-1};
  }).sort((a,b)=>b.score-a.score);
  const tones=new Set();
  let occupied=0,detail=0,dark=0;
  // A compact highlight against a dark field (a face on a stage, a
  // product in a studio shot) should not be covered by a progress line.
  const yBands=Array(height).fill(0);
  for(let k=0;k<data.length;k+=4){
    if(data[k+3]<80)continue;
    occupied++;
    const lum=luma(data,k);
    if(lum<.055)dark++;
    if(lum>.12)yBands[Math.floor(k/4/width)]++;
    tones.add((data[k]>>4)*256+(data[k+1]>>4)*16+(data[k+2]>>4));
    if((k/4)%width&&data[k-1]>=80 && Math.abs(luma(data,k)-luma(data,k-4))>.025)detail++;
  }
  const flat=!occupied||tones.size<6 && detail<occupied*.008;
  const darkField=dark>occupied*.67;
  const brightRows=yBands.flatMap((count,i)=>count>width*.03 && i<height*.87?[i]:[]);
  const isolation=darkField && brightRows.length>=height*.04 && brightRows.length<height*.53
    ? {light_band:[Math.round(brightRows[0]*720/height),Math.round(brightRows.at(-1)*720/height)]}:{};
  return {flat,dark_field:darkField,...isolation,coverage:pct(occupied/(width*height)),detail:pct(detail/Math.max(1,occupied)),
    text_zones:areas.filter(z=>z.score>=.45).slice(0,2).map(({score,...z})=>z)};
}

// Measure a low percentile over actual text line bounds. Averages hide
// important digits crossing bright highlights on otherwise dark photographs.
export function textContrast(pixels,rects,color){
  if(!/^[0-9a-f]{6}$/i.test(color))return null;
  const fg=luminance(...color.match(/../g).map(p=>parseInt(p,16)));
  const {data,width,height}=pixels,values=[];
  for(const box of rects){
    const top=Math.floor(clamp(box.y/720)*height),bottom=Math.ceil(clamp((box.y+box.h)/720)*height);
    const start=Math.floor(clamp(box.x/1280)*width),end=Math.ceil(clamp((box.x+box.w)/1280)*width);
    for(let row=top;row<bottom;row++)for(let col=start;col<end;col++)values.push(contrast(fg,luma(data,(row*width+col)*4)));
  }
  values.sort((a,b)=>a-b);
  return values.length?Math.round(values[Math.floor(values.length*.15)]*10)/10:null;
}

const visible=e=>(e.opacity??1)>0 && e.x<1280 && e.y<720 && e.x+e.w>0 && e.y+e.h>0;
const area=e=>Math.max(0,Math.min(e.x+e.w,1280)-Math.max(0,e.x))*Math.max(0,Math.min(e.y+e.h,720)-Math.max(0,e.y));
// Brief the author while the opening is being built. Geometry can flag a
// review candidate, but cannot tell whether a photograph tells the story.
export function openingWarnings(slide){
  if(!slide)return [];
  const els=slide.elements.filter(visible);
  const links=els.filter(e=>e.link?.slide&&e.link.on!=='hover');
  if(!links.length)return [];
  const warnings=[];
  const warn=(code,message,el)=>warnings.push({slide_id:slide.id,element_id:el?.id||null,code,message,level:'warning'});
  const stage=1280*720;
  const media=els.filter(e=>['image','video'].includes(e.type)&&(e.opacity??1)>.15);
  const back=media.find(e=>area(e)>=stage*.8&&!e.clip);
  const focus=media.some(e=>e!==back&&area(e)>=stage*.02&&e.role!=='paper')||
    els.some(e=>e.scenario||e.type==='chart'||e.type==='table');
  if((back||slide.background?.image)&&!focus){
    const marks=els.filter(e=>!e.link&&!e.text&&!e.runs?.length&&area(e)<stage*.01&&
      (e.type==='line'||e.type==='shape'&&['rect','ellipse','roundRect'].includes(e.shape||'rect')));
    if(marks.length>=8&&marks.length>els.length/2){
      warn('COVER_FOCUS','互动首页有 '+marks.length+' 个小图形，影像集中在底图。缩小并暂时忽略装饰和按钮，检查是否能认出主体和动作。若看不清，先调整取景或标题位置。主体清楚时可以保留原构图。',back);
    }
  }
  // Transparent rectangles can be intentional hit areas. Compare distinct
  // destinations only, excluding wedges, masks, rotated shapes and hover links.
  const targets=links.filter(e=>e.type==='shape'&&(e.shape||'rect')==='rect'&&!e.rot&&!e.rot3d);
  for(const [i,a] of targets.entries()){
    const other=targets.find((b,j)=>{
      if(j<=i||a.link.slide===b.link.slide)return false;
      const w=Math.min(1280,a.x+a.w,b.x+b.w)-Math.max(0,a.x,b.x);
      const h=Math.min(720,a.y+a.h,b.y+b.h)-Math.max(0,a.y,b.y);
      return w>0&&h>0&&w*h>Math.min(area(a),area(b))*.5;
    });
    if(other){
      warn('COVER_HIT_AREA','互动首页有两个通往不同页面的按钮，点击范围重叠过半。检查入场和停留时的实际点击目标，分开误触区域。',a);
      break;
    }
  }
  return warnings;
}

export function directionReview(deck){
  const reports=[];
  for(const [idx,slide] of deck.slides.entries()){
    const els=slide.elements.filter(visible);
    const issues=idx===0?openingWarnings(slide):[],types=new Set();
    const add=(code,message,e)=>issues.push({slide_id:slide.id,element_id:e?.id||null,code,message,level:'warning'});
    const text=els.filter(e=>e.text?.trim()||e.runs?.length).map(e=>resolveType(e,deck.theme));
    const heading=text.filter(t=>t.textRole==='heading').sort((a,b)=>b.fontSize-a.fontSize)[0];
    const body=text.filter(t=>t.textRole==='body');
    for(const e of text){
      const face=e.fontFace||deck.theme.fontFace;
      types.add(face);
      const family=FAMILIES.find(f=>f.face===face);
      const copy=e.runs?.map(r=>r.text).join('')||e.text;
      if((family?.kind==='display'||family?.kind==='script') && (e.textRole==='body'||copy.length>36))
        add('DISPLAY_BODY','装饰字体只用于短标题，请将长段落切换到正文字体。',e);
      if(family?.script==='latin' && /[\u3400-\u9fff]/.test(copy) && family.bundled)
        add('CJK_FALLBACK','这款西文字体不含中文字形。将中文单位拆到中文字体的文本框里。',e);
      if(e.textRole==='body' && e.fontSize<17)add('SMALL_BODY','投影时正文偏小，删减内容并提高字号。',e);
    }
    if(heading && body.some(e=>heading.fontFace===e.fontFace && (heading.fontWeight||400)===(e.fontWeight||400) &&
        heading.fontSize<1.6*e.fontSize))add('WEAK_HIERARCHY','标题与正文接近。换用短标题展示体或增大字号与字重差。',heading);
    const hero=els.filter(e=>['image','video'].includes(e.type)&&!(e.role==='paper'&&e.layer==='background')).sort((a,b)=>area(b)-area(a))[0];
    const groups=schedule(slide);
    const automatic=groups[0]?.click?[]:(groups[0]?.items||[]);
    const main=automatic.filter(m=>els.some(e=>e.id===m.id && (area(e)>45000||e.textRole==='heading'||e.textRole==='numeral')));
    const ready=Math.max(0,...automatic.filter(m=>motionClass(m.effect)==='entr').map(m=>m.start+m.duration));
    const previous=deck.slides[idx-1];
    const morph=slide.transition?.kind==='morph';
    const pairs=morph?els.filter(e=>e.morph && previous?.elements.some(a=>a.morph===e.morph)):[];
    if(morph && previous && !pairs.length)add('EMPTY_MORPH','平滑切换没有跨页配对对象，请配对主图或导航。');
    if(!morph && automatic.length && !main.length && automatic.every(m=>els.some(e=>e.id===m.id && area(e)<12000)))
      add('CORNER_MOTION','只有小装饰在动。让主图、关键数据或标题承担本页的动作。');
    if(ready>5500)add('SLOW_REVEAL','主要内容出现较晚，缩短等待或改成分步单击。');
    if(hero?.type==='image' && area(hero)>1280*720*.84 && !slide.background?.image){
      for(const m of [hero.motion].flat().filter(m=>m?.effect==='move' && !m.autoReverse)){
        const {dx,dy}=moveOffset(m);
        if(hero.x+dx>1 || hero.y+dy>1 || hero.x+hero.w+dx<1279 || hero.y+hero.h+dy<719)
          add('PAN_EDGE','画面移动后主图边缘会进入画布，请预留移动距离或补一层同图背景。',hero);
      }
    }
    const layout=heading ? (heading.x+heading.w*.5<500?'左':heading.x+heading.w*.5>780?'右':'中')+
      (heading.y<210?'上':heading.y<415?'中':'下') : '';
    const scene=hero?.src||slide.background?.image;
    const signature=layout+'|'+(hero?[hero.x,hero.y,hero.w,hero.h].map(n=>Math.round(n/65)).join(','):'bg');
    const same=reports.at(-1)?.signature===signature;
    if(!morph && idx>=2 && layout && same && reports.at(-2)?.signature===signature)
      add('REPEATED_FRAME','连续三页主图边界和标题位置相同。换一次景别或用图中标注替代重复文案。',heading);
    if(!morph && scene && scene===reports.at(-1)?.scene && same)
      add('REUSED_HERO','主图和景别没有变化。推进到局部细节，或更换主体。',hero);
    reports.push({slide_id:slide.id,signature,scene,layout,fonts:[...types],motion:{groups:groups.length,
      entrance_ms:ready,morph_pairs:pairs.length,focus:main.map(i=>i.id)},issues});
  }
  return reports.map(({signature,scene,...page})=>page);
}

// Recurring chapter furniture is often intentional. Report clusters of
// substantive caption bars and repeated photo placements, never page numbers,
// decorative rules or successive states of a morph sequence.
export function pitchReview(deck) {
  if (!deck.theme?.competition) return [];
  const buckets=new Map();
  const add=(kind,signature,slide,element)=>{
    const key=kind+'|'+signature;
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push({kind,slide,element});
  };
  for(const slide of deck.slides) {
    if(slide.transition?.kind==='morph')continue;
    const els=slide.elements.filter(e=>(e.opacity??1)>.45);
    const bar=els.find(e=>e.type==='shape' && e.fill && e.fill!=='none' &&
      e.w>=850 && e.y>=548 && e.h>=36 && e.y+e.h<=726 &&
      els.some(t=>t.type==='text' && t.text?.trim().length>=10 && t.fontSize>=17 &&
        t.y+t.h/2>=e.y && t.y+t.h/2<=e.y+e.h && t.x>=e.x && t.x<e.x+e.w));
    if(bar)add('PITCH_FOOTER',Math.round(bar.y/42),slide,bar);
    const window=els.find(e=>e.type==='shape' && e.shape==='custom' && e.fill && e.fill!=='none' &&
      e.w>512 && e.w<1120 && e.h>=612 && (e.x<50 || e.x+e.w>1230));
    if(window && els.some(e=>e.type==='image' && area(e)>370000))
      add('PITCH_SIDE_WINDOW',Math.round(window.w/160),slide,window);
    const pics=els.filter(e=>e.type==='image' && e.role!=='inscription' &&
      e.layer!=='background' && e.w*e.h>=14500 && e.w*e.h<760000).sort((a,b)=>area(b)-area(a));
    if(pics.length && !els.some(e=>e.type==='table'||e.type==='chart')){
      const key=pics.slice(0,4).map(p=>[p.x,p.y,p.w,p.h].map(v=>Math.round(v/85)).join(',')).join('/');
      add('PITCH_IMAGE_GRID',key,slide,pics[0]);
    }
  }
  const result=[];
  for(const group of buckets.values()) {
    if(group.length<3)continue;
    const pages=group.map(({slide})=>deck.slides.indexOf(slide)+1).join('、');
    for (const {kind,slide,element} of group.slice(2)){
      const advice=kind==='PITCH_SIDE_WINDOW'?'反复用半幅曲面遮图，左右翻转后信息仍集中在窄栏。可改为通栏证据对照、局部放大或以数据为主。':
        kind==='PITCH_FOOTER'?'重复使用宽底条承载整句结论。可把判断移到标题、数据旁或图中。':'主图和配图的位置反复相同。按证据关系改变取景、遮挡或阅读顺序。';
      result.push({level:'warning',code:kind,slide_id:slide.id,element_id:element.id,message:'第 '+pages+' 页'+advice});
    }
  }
  return result;
}
