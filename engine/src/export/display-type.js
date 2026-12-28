// Only Studio's packaged static TrueType fonts can become outlines.
// Validation can also read advances from the workspace font registry and
// a fixed list of Windows fonts. A deck can never supply a file path.
import fs from 'node:fs';
import path from 'node:path';
import {bundledFaces} from '../../studio/typefaces/catalog.js';
import {titleLayout,titleFlourish} from '../../studio/cover-type.js';
import {parseFace,resolveType} from '../../studio/fonts.js';

const cache=new Map();
function metrics(face){
  const item=bundledFaces.find(f=>f.face===face);
  if(!item)return null;
  if(cache.has(face))return cache.get(face);
  // A validation-only Design Hub may ship the catalogue without the fonts.
  // In that case retain editable text and let layout use its usual estimate.
  let data;
  try{data=fs.readFileSync(new URL('../../studio/typefaces/'+item.file,import.meta.url));}
  catch(error){if(error.code!=='ENOENT')throw error; cache.set(face,null);return null;}
  const info=readMetrics(data,true);
  cache.set(face,info);
  return info;
}

function readMetrics(data, allowOutlines=false){
  const u=p=>data.readUInt16BE(p),s=p=>data.readInt16BE(p),l=p=>data.readUInt32BE(p);
  const base=data.toString('ascii',0,4)==='ttcf'?l(12):0;
  const table=Object.create(null);
  if(u(base+4)>256)return null;
  for(let i=0;i<u(base+4);i++){
    const p=base+12+16*i;
    if(l(p+8)+l(p+12)>data.length)return null;
    table[data.toString('ascii',p,p+4)]=l(p+8);
  }
  const {cmap,loca,head,hhea,hmtx,glyf,maxp}=table;
  if(!cmap||!head||!hhea||!hmtx||!maxp||u(cmap+2)>256)return null;
  let seg,groups;
  for(let j=0;j<u(cmap+2);j++){
    const p=cmap+4+8*j,addr=cmap+l(p+4);
    if(u(p)!==0 && !(u(p)===3 && [1,10].includes(u(p+2))))continue;
    if(u(addr)===4)seg??=addr;
    if(u(addr)===12 && addr+16+12*l(addr+12)<=data.length)groups??=addr;
  }
  if(!seg&&!groups || allowOutlines && (!glyf||!loca))return null;
  const count=seg?u(seg+6)/2:0;
  const end=seg+14, start=end+2*count+2, delta=start+2*count, range=delta+2*count;
  function glyph(char){
    const code=char.codePointAt(0);
    if(groups && (!seg || code>65535)){
      let lo=0,hi=l(groups+12);
      while(lo<hi){
        const mid=(lo+hi)>>1,p=groups+16+mid*12;
        if(code<l(p))hi=mid;
        else if(code>l(p+4))lo=mid+1;
        else return l(p+8)+code-l(p);
      }
      return 0;
    }
    let lo=0,hi=count;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(u(end+2*mid)<code)lo=mid+1;
      else hi=mid;
    }
    const off=lo*2;
    if(lo===count || u(start+off)>code)return 0;
    const jump=u(range+off);
    const index=jump?u(range+off+jump+2*(code-u(start+off))):code;
    return index?(index+s(delta+off))&65535:0;
  }
  const longOffsets=s(head+50)===1;
  const addr=i=>glyf+(longOffsets?l(loca+i*4):u(loca+i*2)*2);
  const nMetrics=u(hhea+34),glyphCount=u(maxp+4);
  const advance=i=>u(hmtx+Math.min(i,nMetrics-1)*4);
  const em=u(head+18);
  if(!nMetrics||!glyphCount||em<16||em>16384)return null;
  const baseline=(s(hhea+4)+s(hhea+6))/(2*em);
  function bounds(i){
    if(!glyf||!loca)return null; // CFF: advances are still usable
    const p=addr(i);
    return p+10<=addr(i+1)?{bottom:s(p+4)/em,top:s(p+8)/em}:null;
  }
  function outline(index){
    let p=addr(index);
    if(p===addr(index+1))return [];
    const n=s(p);
    if(n<0)return null;
    if(!n)return [];
    p+=10;
    const ends=Array.from({length:n},(_,i)=>u(p+2*i)+1);
    p+=n*2;
    p+=2+u(p);
    const flags=[];
    while(flags.length<ends.at(-1)){
      const flag=data[p++],repeat=flag&8?data[p++]:0;
      for(let j=0;j<=repeat;j++)flags.push(flag);
    }
    function coords(short,same){
      let last=0;
      return flags.map(flag=>{
        if(flag&short)last+=(flag&same?1:-1)*data[p++];
        else if(!(flag&same)){last+=s(p);p+=2;}
        return last;
      });
    }
    const xs=coords(2,16),ys=coords(4,32);
    const points=flags.map((f,i)=>[xs[i],ys[i],Boolean(f&1)]);
    return ends.map((end,i)=>points.slice(ends[i-1]||0,end));
  }
  return {glyph,em,advance,baseline,bounds,glyphCount,...(allowOutlines?{outline}:{})};
}

const windowsFiles=new Map([
  ['Microsoft YaHei',['msyh.ttc','msyhbd.ttc','msyhl.ttc']],
  ['DengXian',['Deng.ttf','Dengb.ttf','Dengl.ttf']],
  ['Segoe UI',['segoeui.ttf','segoeuib.ttf','segoeuil.ttf']],
  ['Georgia',['georgia.ttf','georgiab.ttf']],['Arial',['arial.ttf','arialbd.ttf']],
  ['Impact',['impact.ttf']],['Century Schoolbook',['SCHLBK.TTF','SCHLBKB.TTF']],
  ['Times New Roman',['times.ttf','timesbd.ttf']],['Bahnschrift',['bahnschrift.ttf']],
  ['SimSun',['simsun.ttc']],['KaiTi',['simkai.ttf']],['FangSong',['simfang.ttf']],
  ['SimHei',['simhei.ttf']],['STZhongsong',['STZHONGS.TTF']],['STXingkai',['STXINGKA.TTF']],
]);
const installed=new Map(),local=new WeakMap();
function lookup(cache,key,load){
  if(cache.has(key))return cache.get(key);
  let info=null;
  try{info=readMetrics(load());}catch{/* Optional, missing or invalid font. */}
  // Do not retain a workspace's entire font library in the server.
  if(cache.size>=4)cache.delete(cache.keys().next().value);
  cache.set(key,info);
  return info;
}
export function textMetrics(face,weight,workspaceFonts){
  const builtin=metrics(face);
  if(builtin)return builtin;
  const registered=workspaceFonts?.list().find(f=>f.face===face);
  if(registered){
    if(!local.has(workspaceFonts))local.set(workspaceFonts,new Map());
    return lookup(local.get(workspaceFonts),registered.id,()=>workspaceFonts.bytes(registered.id));
  }
  const parsed=parseFace(face);
  const files=windowsFiles.get(parsed.fontFace);
  if(!files||process.platform!=='win32'||!process.env.SystemRoot)return null;
  const w=weight||parsed.fontWeight||400;
  const file=files[w>=600?1:w<=350?2:0]||files[0];
  return lookup(installed,file,()=>fs.readFileSync(path.join(process.env.SystemRoot,'Fonts',file)));
}

export function displayWidth(text,face,size,spacing=0){
  if(text.length>180)return null;
  const info=metrics(face);
  if(!info)return null;
  let width=0;
  for(const ch of text){
    const id=info.glyph(ch);
    if(!id)return null;
    width+=size*info.advance(id)/info.em+spacing;
  }
  return width;
}

const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2,true];
function contour(points,emit){
  const first=points[0],last=points.at(-1);
  const start=first[2]?first:last[2]?last:mid(first,last);
  emit('M',start);
  let control=null;
  for(const p of [...points.slice(first[2]?1:0),start]){
    if(p[2]){
      if(control)emit('Q',control,p);else emit('L',p);
      control=null;
    }else{
      if(control)emit('Q',control,mid(control,p));
      control=p;
    }
  }
  emit('Z');
}

function coverShape(el,info,glyphs){
  const path=[];
  for(const g of glyphs){
    const id=info.glyph(g.char);
    if(!id)return null;
    const contours=info.outline(id);
    if(!contours)return null;
    const radians=g.angle*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
    const scale=g.size/info.em;
    for(const pts of contours)contour(pts,(op,...pairs)=>{
      path.push(op);
      for(const [dx,dy] of pairs){
        const x=(dx-info.advance(id)/2)*scale,y=.352*g.size-dy*scale;
        path.push(Math.round((g.cx+x*cos-y*sin)*10000/el.w)/10,Math.round((g.cy+x*sin+y*cos)*10000/el.h)/10);
      }
    });
  }
  for(const pts of titleFlourish(el,glyphs)){
    pts.forEach(([x,y],i)=>path.push(i?'L':'M',Math.round(x*10000/el.w)/10,Math.round(y*10000/el.h)/10));
    path.push('Z');
  }
  const d=path.join(' ');
  if(!d||d.length>295000||path.length>80000)return null;
  const {text,titleArt,fontSize,textRole,fontWeight,fontFace,letterSpacing,padding,lineHeight,align,valign,color,textFill,textOutline,...frame}=el;
  return {...frame,type:'shape',shape:'custom',path:d,fill:textFill||color,
    ...(textOutline?{lineWidth:textOutline.width,lineColor:textOutline.color}:{}),
    ...(titleArt!=='ink'?{shadow:{color:'160900',distance:4,blur:7,angle:90,opacity:.36}}:{})};
}
export function displayShape(el,theme){
  const layout=titleLayout(el);
  if(layout && !el.link && !el.rot3d && ![el.motion].flat().some(m=>m?.native||m?.paragraph!=null||m?.textOnly)){
    const info=metrics(resolveType(el,theme).fontFace);
    if(info)return coverShape(el,info,layout);
  }
  if(el.type!=='text'||el.textRole!=='heading'||!el.text?.trim()||el.text.length>48||
      el.runs?.length||el.textFill||el.textOutline||el.bullets||el.vertical||el.bold||el.italic||
      el.underline||el.rot3d||el.fill&&el.fill!=='none'||el.link||!el.w||!el.h||
      [el.motion].flat().some(m=>m?.paragraph!==undefined||m?.textOnly||m?.native))return null;
  const face=resolveType(el,theme).fontFace;
  const info=metrics(face);
  if(!info)return null;
  const size=el.fontSize||18,space=el.letterSpacing||0,pad=el.padding??4;
  const lines=el.text.split('\n'),lineH=size*(el.lineHeight||1.25);
  if(lines.length*lineH>el.h-2*pad+1)return null;
  let top=el.valign==='middle'?(el.h-lineH*lines.length)/2:
    el.valign==='bottom'?el.h-pad-lineH*lines.length:pad;
  const scale=size/info.em,path=[];
  for(const line of lines){
    const width=displayWidth(line,face,size,space);
    if(width===null||width>el.w-2*pad+1)return null;
    let x=el.align==='right'?el.w-pad-width:el.align==='center'?(el.w-width)/2:pad;
    const base=top+lineH/2+size*info.baseline;
    for(const ch of line){
      const index=info.glyph(ch),contours=info.outline(index);
      if(!contours)return null;
      for(const pts of contours)contour(pts,(op,...pairs)=>{
        path.push(op);
        for(const [dx,dy] of pairs)path.push(Math.round((x+scale*dx)*10000/el.w)/10,Math.round((base-scale*dy)*10000/el.h)/10);
      });
      x+=scale*info.advance(index)+space;
    }
    top+=lineH;
  }
  const d=path.join(' ');
  if(!d || d.length>295000 || path.length>80000)return null;
  const {text,fontSize,textRole,fontWeight,fontFace,letterSpacing,padding,lineHeight,align,valign,color,...frame}=el;
  return {...frame,type:'shape',shape:'custom',path:d,fill:color||theme.colors.text};
}

export function outlineTitles(deck){
  const converted=[];
  const slides=deck.slides.map(s=>({...s,elements:s.elements.map(e=>{
    const shape=displayShape(e,deck.theme);
    if(!shape)return e;
    converted.push(e.id);
    return shape;
  })}));
  return {deck:{...deck,slides},converted};
}
