// Bounded, uncompressed JSON. Nothing in a template is a pathname, URL or script to execute.
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { RuntimeError, newDeck, applyBatch, validateDeck } from '../runtime/deck.js';
import { mp4Duration } from '../export/motion.js';
import { imageSize } from '../export/effects.js';
import { encodePng } from '../components/png.js';
import { parsePath } from '../../studio/path.js';

import {TEMPLATE_BYTES, MOVIE_BYTES, IMAGE_BYTES, TEMPLATE_TOO_LARGE} from '../../studio/template-limits.js';

export const MAX_BYTES = TEMPLATE_BYTES;
export const MAX_OPS = 4000;
const MAX_ASSETS = 160;
export const hash = data => crypto.createHash('sha256').update(data).digest('hex');
export const json = data => JSON.stringify(data);
export const digest = v => hash(json(v));
export const user = {kind:'human', id:'studio'};
export const issue = (message,code='INVALID') => { throw new RuntimeError(code,message); };
export const check = (ok, message='模板格式不受支持') => { if (!ok) issue(message); };
export const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const keys = (v, names) => check(record(v) && Object.keys(v).every(k => names.includes(k)), '包含未知字段');
export const ID = /^[a-f0-9]{64}$/;
export const sourceId = id => { check(typeof id==='string' && ID.test(id));return id; };
export const unsafe = /(?:[a-z][a-z\d+.-]*:\/\/|data:|javascript:|file:|[a-z]:[\\/]|\\\\|\/(?:home|Users|root|mnt|var|tmp)\/|[\w.+-]+@[\w.-]+\.\w+|(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)|(?:sk-|ghp_|github_pat_|Bearer\s+)[\w-]{6}|(?:token|secret|password|api.?key|密码|凭据|提示词|prompt)\s*[:=：]|私钥|BEGIN [A-Z ]*PRIVATE|<\s*\/?\s*(?:script|svg|html|iframe|object|a\s)|[\x00-\x08\x0b\x0c\x0e-\x1f])/i;
export function clean(text, max=200, label='字段') {
  check(typeof text==='string',label+'应为文字。');
  check(text.length<=max,label+'超过 '+max+' 个字符，请缩短。');
  check(!unsafe.test(text),label+'含敏感内容、网址、路径或不支持的字符，请修改后重试。');
  return text;
}
// Keep the slot, geometry, mask and animation without painting a solid
// rectangle over other layers when the author withholds artwork.
export const blank = encodePng(16,9,()=>[0,0,0,0]);

function bounded(value, depth=0, count={n:0}, where='模板', branch='root') {
  check(depth<=18 && ++count.n<145000,where+'嵌套或节点过多');
  if (typeof value==='string' && !/^(?:assets\/)?[a-f0-9]{64}(?:\.(?:jpg|png|mp4))?$/.test(value)) clean(value,48000,where);
  else if (typeof value==='number') check(Number.isFinite(value)&&Math.abs(value)<1e9,'数字超出范围');
  else if (value && typeof value==='object') {
    check(Object.keys(value).length<=MAX_OPS,'数组过长');
    for(const [key,v] of Object.entries(value)){
      check(/^[a-zA-Z0-9_-]{1,90}$/.test(key) && !['__proto__','constructor','prototype'].includes(key));
      // Only actual paths on slide objects are geometry. They must parse with
      // the same bounded grammar as the deck editor, never as arbitrary text.
      if(key==='path'&&branch==='element'&&((value.type==='shape'&&value.shape==='custom')||
          (value.type==='image'&&value.clip==='custom'))){
        check(typeof v==='string'&&v.length<=300000,where+'的矢量轮廓超过 30 万字符，请拆分图形。');
        check(/^[MLCQZ0-9eE.\x20\t\r\n-]+$/i.test(v),where+'的矢量轮廓含非法字符。');
        try{parsePath(v);}catch{issue(where+'的矢量轮廓不完整或过于复杂，请在原稿中检查此图形。');}
        continue;
      }
      let next='',pos=where;
      if(branch==='root'&&key==='scene')next='scene';
      if(branch==='scene'&&key==='slides')next='slides';
      if(branch==='slides'&&Array.isArray(value)){next='slide';pos='第 '+(Number(key)+1)+' 页';}
      if(branch==='slide'&&key==='elements')next='elements';
      if(branch==='elements'&&Array.isArray(value)){next='element';pos=where+' · 对象 '+(Number(key)+1);}
      bounded(v,depth+1,count,pos,next);
    }
  }
}

// Strip EXIF, IPTC, text chunks and bytes beyond the coded image. Accept only
// raster formats that the web renderer and PowerPoint can both display.
export function raster(input) {
  check(Buffer.isBuffer(input)&&input.length>=32&&input.length<=IMAGE_BYTES,'图片必须小于 8 MiB');
  let type, bytes;
  const pieces=[];
  if(input.subarray(0,8).toString('hex')==='89504e470d0a1a0a'){
    type='png';pieces.push(input.subarray(0,8));
    let end=false, data=false;
    for(let i=8,n=0; i+12<=input.length;){
      const k=input.toString('ascii',i+4,i+8), len=input.readUInt32BE(i), next=i+12+len;
      check(++n<4096 && next<=input.length && (i!==8 || (k==='IHDR'&&len===13)));
      if(['IHDR','PLTE','IDAT','tRNS','IEND'].includes(k)) pieces.push(input.subarray(i,next));
      if(k==='IDAT') data=true;
      if(k==='IEND'){end=len===0;break;}
      i=next;
    }
    check(data && end,'PNG 不完整');
    bytes=Buffer.concat(pieces);
  }else if(input.readUInt16BE(0)===0xffd8){
    type='jpg'; pieces.push(input.subarray(0,2));
    let end=false, scans=0;
    for(let i=2,n=0;i+2<=input.length;){
      check(++n<4096 && input[i]===255,'JPEG 数据无效');
      const tag=input[i+1];
      if(tag===217){pieces.push(input.subarray(i,i+2));end=true;break;}
      if(tag===255){i++;continue;}
      check(i+4<=input.length);
      const len=input.readUInt16BE(i+2), next=i+2+len;
      check(len>=2&&next<=input.length);
      if(tag!==254 && (tag<224||tag>239)) pieces.push(input.subarray(i,next));
      i=next;
      if(tag===218){
        scans++;
        const start=i;
        while(i+1<input.length && (input[i]!==255||input[i+1]===0||(input[i+1]>=208&&input[i+1]<=215))) i++;
        pieces.push(input.subarray(start,i));
      }
    }
    check(end&&scans,'JPEG 不完整');bytes=Buffer.concat(pieces);
  }else issue('仅接收 PNG、JPEG 静态图片。请先转换不支持的素材。');
  const size=imageSize(bytes);
  check(size?.w>0 && size?.h>0 && size.w*size.h<=24000000 && Math.max(size.w,size.h)<=8192,'图片分辨率过高或无效');
  return {bytes,type,...size};
}

// A narrow, offline-friendly profile: local, self-contained AVC, one silent
// track. Metadata is replaced by same-sized free boxes to keep offsets valid.
export function silentMovie(input){
  check(Buffer.isBuffer(input)&&input.length>64&&input.length<=MOVIE_BYTES,'视频编码后超出 100 MiB 模板上限');
  const bytes=Buffer.from(input);
  const allowed=new Set(['ftyp','mdat','free','moov','mvhd','trak','tkhd','edts','elst','mdia','mdhd','hdlr','minf','vmhd','dinf','dref','stbl','stsd','stts','stss','ctts','stsc','stsz','stco','co64','sgpd','sbgp','sdtp','udta','meta','uuid','skip','avcC','btrt','pasp','colr','clap','fiel','gama']);
  let w,h,mdat=0,tracks=0,n=0,codec=0,refs=0;
  const problems='仅支持单轨、无音频、内嵌 H.264 的标准 MP4。也可以不授权视频，仅使用占位图。';
  check(bytes.toString('ascii',4,8)==='ftyp',problems);
  function walk(start,end,level=0){
    check(level<10,problems);
    for(let i=start;i<end;){
      check(++n<=1024&&i+8<=end,problems);
      const length=bytes.readUInt32BE(i),tag=bytes.toString('latin1',i+4,i+8),next=i+length;
      check(allowed.has(tag)&&length>=8&&next<=end,problems);
      if(['moov','trak','edts','mdia','minf','dinf','stbl'].includes(tag)){
        if(tag==='trak')tracks++;
        walk(i+8,next,level+1);
      }else if(['meta','free','skip','uuid','udta'].includes(tag)){
        bytes.write('free',i+4,'ascii');bytes.fill(0,i+8,next);
      }else if(tag==='mdat'){mdat++;}
      else if(tag==='hdlr'){
        check(length>=32&&bytes.toString('ascii',i+16,i+20)==='vide',problems);
        bytes.fill(0,i+32,next);
      }else if(tag==='dref'){
        check(length===28&&bytes.readUInt32BE(i+12)===1&&bytes.readUInt32BE(i+16)===12&&
          bytes.toString('ascii',i+20,i+24)==='url '&&bytes.readUInt32BE(i+24)===1,problems);refs++;
      }else if(tag==='stsd'){
        check(length>=102&&bytes.readUInt32BE(i+12)===1&&bytes.readUInt32BE(i+16)===length-16&&
          bytes.toString('ascii',i+20,i+24)==='avc1',problems);
        w=bytes.readUInt16BE(i+48);h=bytes.readUInt16BE(i+50);
        bytes.fill(0,i+66,i+98);walk(i+102,next,level+1);codec++;
      }else if(tag==='stsz')check(length>=20&&bytes.readUInt32BE(i+16)<=18000,problems);
      i=next;
    }
  }
  walk(0,bytes.length);
  const ms=mp4Duration(bytes);
  check(tracks===1&&codec===1&&mdat===1&&refs===1&&w>0&&h>0&&w<=4096&&h<=4096&&ms>0&&ms<=180000,problems);
  return {bytes,type:'mp4',w,h};
}

export function addImage(assets,buffer,rights,video=false) {
  const {bytes,type,w,h}=video?silentMovie(buffer):raster(buffer);
  const sha=hash(bytes), src='assets/'+sha+'.'+type;
  if(!assets.some(a=>a.src===src)){
    check(assets.reduce((n,a)=>n+a.data.length,0)+4*Math.ceil(bytes.length/3)<=MAX_BYTES,TEMPLATE_TOO_LARGE);
    check(assets.length<MAX_ASSETS,'媒体数量超过 '+MAX_ASSETS+' 份，请分批选择。');
    assets.push({src,sha,w,h,license:clean(rights.license,90),credit:clean(rights.credit,160),data:bytes.toString('base64')});
  }
  return src;
}
export function assetRefs(scene) {
  const refs=new Set();
  for(const s of scene.slides){
    if(s.background?.image) refs.add(s.background.image);
    for(const e of s.elements){
      if(e.src) refs.add(e.src);
      if(e.textFill?.type==='picture')refs.add(e.textFill.src);
      if(e.poster)refs.add(e.poster);
    }
  }
  return refs;
}
const revless = (value) => JSON.parse(JSON.stringify(value,(k,v)=>k==='rev'?undefined:v));
export function sceneOf(deck){
  return revless({theme:deck.theme,slides:deck.slides.map(({id,background,transition,elements})=>({id,background,transition,elements}))});
}

// The executable vocabulary consists only of references into the final scene.
// No arbitrary operations from imported history ever reach the runtime.
export function stepsFor(scene) {
  const groups=[];
  for(const s of scene.slides){
    groups.push({action:'page',slide:s.id});
    for(const e of s.elements)groups.push({action:'place',slide:s.id,element:e.id});
    for(const e of s.elements)if(e.motion&&!e.locked)groups.push({action:'animate',slide:s.id,element:e.id});
    if(s.transition) groups.push({action:'transition',slide:s.id});
  }
  check(groups.length<MAX_OPS,'页面或对象太多，请分批制作');
  return groups;
}

// A template contains a palette snapshot, whereas set_deck normally merges
// edits and supplies aliases. Explicit deletion markers keep newer defaults
// out of both a legacy replay and a new deck. The saved scene and digest stay intact.
const initialSwatches=Object.keys(newDeck().theme.colors);
const requiredSwatches=['primary','accent','text','muted','background'];
function snapshotTheme(theme){
  const colors=theme.colors;
  check(record(colors)&&requiredSwatches.every(k=>Object.hasOwn(colors,k)),'模板主题缺少必要颜色');
  const missing=initialSwatches.filter(k=>!Object.hasOwn(colors,k));
  if(!missing.length)return theme;
  return {...theme,colors:{...Object.fromEntries(missing.map(k=>[k,null])),...colors}};
}

export function operations(scene,steps,{theme=true,index,into,atomic=false}={}) {
  const ops=theme?[{op:'set_deck',props:{theme:snapshotTheme(scene.theme)}}]:[];
  const slides=new Map(scene.slides.map(s=>[s.id,s]));
  const objects=new Map(scene.slides.flatMap(s=>s.elements.map(e=>[e.id,e])));
  let at=index;
  for(const step of steps){
    const s=slides.get(step.slide),e=objects.get(step.element),slide_id=into||s.id;
    if(step.action==='page'&&!into)ops.push({op:'add_slide',slide_id,...(atomic&&s.transition?{transition:s.transition}:{}),...(at===undefined?{}:{index:at++}),...(s.background?{background:s.background}:{})});
    if(step.action==='place'){
      const el={...e};if(!atomic&&el.motion&&!el.locked)delete el.motion;
      ops.push({op:'add_element',slide_id,element:el});
    }
    if(!atomic&&step.action==='animate')ops.push({op:'update_element',element_id:e.id,props:{motion:e.motion}});
    if(!atomic&&step.action==='transition'&&!into)ops.push({op:'set_slide',slide_id,props:{transition:s.transition}});
  }
  return ops;
}
export function replay(scene,steps,phases=[]) {
  check(isDeepStrictEqual(steps,stepsFor(scene)),'工作流与结构不一致');
  const ops=operations(scene,steps);
  // Replay numeric changes from the first observed placement. No original
  // text, image, author name or arbitrary operation is read from a phase.
  const placements=new Map(ops.filter(op=>op.op==='add_element').map(op=>[op.element.id,op.element]));
  const touched=new Set();
  for(const phase of phases)for(const edit of phase.edits)if(edit.from){
    const el=placements.get(edit.target);
    const props={};
    for(const [field,initial] of Object.entries(edit.from)){
      const mark=edit.target+'-'+field;
      check(el&&!el.locked&&edit.fields.includes(field)&&['x','y','w','h','rot','fontSize'].includes(field)&&
        Number.isFinite(initial)&&Math.abs(initial)<100000&&Number.isFinite(el[field])&&!touched.has(mark),'历史参数未绑定到有效的可编辑对象');
      touched.add(mark);
      props[field]=el[field];
      el[field]=initial;
    }
    if(Object.keys(props).length)ops.push({op:'update_element',element_id:edit.target,props});
  }
  const result=applyBatch(newDeck({id:'sandbox'}),{actor:user,ops},{maxOps:MAX_OPS*2}).deck;
  check(isDeepStrictEqual(sceneOf(result),scene),'模板重放后页面结构不一致');
  const issues=validateDeck(result).issues;
  check(!issues.some(e=>e.level==='error'),'模板重放存在布局或引用错误');
  return {deck:result,issues};
}
export function validateRecipe(r,scene,vars){
  keys(r,['title','applicable','avoid','principle','variation','variables','depends','steps','author','origin','inferences']);
  for(const k of ['title','applicable','avoid','principle','variation','author'])clean(r[k],k==='title'?80:450);
  check(['structure','agent','author'].includes(r.origin));
  check(Array.isArray(r.inferences)&&r.inferences.length<=64);
  for(const advice of r.inferences){
    keys(advice,['unit','applicable','avoid','principle','variation']);
    sourceId(advice.unit);
    for(const k of ['applicable','avoid','principle','variation'])clean(advice[k],350);
  }
  check(Array.isArray(r.depends)&&r.depends.length<=20&&r.depends.every(id=>/^(?:motion|base|transition|layout|effect|interaction)\.[a-z0-9-]{2,80}$/.test(id)));
  check(isDeepStrictEqual(r.variables,vars.map(v=>v.id))&&isDeepStrictEqual(r.steps,stepsFor(scene).map(s=>s.action)),'配方参数或步骤未绑定');
}

export function validateTemplate(t){
  keys(t,['format','version','manifest','scene','workflow','variables','recipe','assets','preview']);
  check(t.format==='zuvo.template'&&t.version===2,'模板版本不兼容');
  bounded({...t,assets:null});
  check(Buffer.byteLength(json({...t,assets:null}))<2500000,'模板结构过大');
  const m=t.manifest;
  keys(m,['name','category','version','compatibility','scope','revision','source','fonts','palette']);
  clean(m.name,80);clean(m.category,30);clean(m.source,120);
  check(m.name.trim() && m.category.trim() && ['deck','pages','component','technique'].includes(m.scope)
    && m.compatibility==='zuoyi-ppt.deck/1' && Number.isSafeInteger(m.revision)&&m.revision>=0
    && m.version===1);
  check(Array.isArray(m.fonts)&&m.fonts.length<=64 && m.fonts.every(s=>typeof s==='string'&&s.length<=100));
  check(Array.isArray(m.palette)&&m.palette.length<=60&&m.palette.every(c=>/^[A-F0-9]{6}$/i.test(c)));
  const {scene,workflow,variables,recipe}=t;
  keys(scene,['theme','slides']);keys(scene.theme,['colors','type','fontFace','motion_recipe','direction']);
  check(typeof scene.theme.fontFace==='string' && scene.theme.fontFace.length<=96);
  check(record(scene.theme.colors)&&Object.values(scene.theme.colors).every(c=>typeof c==='string'&&/^[A-F0-9]{6}$/i.test(c)));
  if(scene.theme.direction)check(/^[a-z][a-z0-9-]{0,60}$/.test(scene.theme.direction));
  check(Array.isArray(scene.slides)&&scene.slides.length>0&&scene.slides.length<=80);
  const targets=new Map();
  let objects=0;
  const fonts=new Set([scene.theme.fontFace]);
  for(const style of Object.values(scene.theme.type||{}))fonts.add(style?.face);
  for(const s of scene.slides){
    keys(s,['id','background','transition','elements']);
    check(/^s\d+$/.test(s.id)&&Array.isArray(s.elements)&&s.elements.length<=500);
    if(s.background?.image){
      check(/^assets\/[a-f0-9]{64}\.(jpg|png)$/.test(s.background.image));
      targets.set(s.id,s.background);
    }
    for(const e of s.elements){
      check(/^e\d{1,5}$/.test(e.id)&&!('provenance' in e)&&!('name' in e)&&!('alt' in e)&&!('rev' in e));
      check(!targets.has(e.id));
      if(e.textFill?.type==='picture')check(/^assets\/[a-f0-9]{64}\.(jpg|png)$/.test(e.textFill.src));
      if(e.type==='video')check(e.muted===true&&e.src.endsWith('.mp4')&&(!e.poster||/\.(?:png|jpg)$/.test(e.poster)));
      else if(e.src)check(e.type==='image'&&/\.(?:png|jpg)$/.test(e.src));
      check(++objects<=1900 && ['x','y','w','h'].every(k=>Number.isFinite(e[k])&&Math.abs(e[k])<=100000),'对象几何超出限制');
      if(e.fontFace)fonts.add(e.fontFace);
      for(const r of e.runs||[])if(r.fontFace)fonts.add(r.fontFace);
      if(e.type==='table')check(e.rows.length<=200&&e.rows.every(row=>row.length<=120));
      if(e.type==='chart')check(e.series.length<=32&&e.categories.length<=512&&e.series.every(x=>x.values.length<=512));
      if(e.path&&!(e.type==='shape'&&e.shape==='custom'||e.type==='image'&&e.clip==='custom'))
        check(e.path.length<=20000,'路径过长，请检查图形类型。');
      if(e.motion)check(json(e.motion).length<=10000);
      targets.set(e.id,e);
    }
  }
  check([...fonts].every(f=>m.fonts.includes(f)&&typeof f==='string'&&!/[<>;{}"()\\]/.test(f)),'字体清单不完整或格式无效');
  check(Array.isArray(t.assets)&&t.assets.length<=MAX_ASSETS,'媒体数量超过 '+MAX_ASSETS+' 份，请分批选择。');
  const refs=assetRefs(scene);
  let pixels=0;
  for(const a of t.assets){
    keys(a,['src','sha','license','credit','data','w','h']);
    const maxRaw=typeof a.src==='string' && a.src.endsWith('.mp4') ? MOVIE_BYTES : IMAGE_BYTES;
    check(typeof a.data==='string' && a.data.length<=4*Math.ceil(maxRaw/3),TEMPLATE_TOO_LARGE);
    const bytes=Buffer.from(a.data,'base64');
    const pic=a.src.endsWith('.mp4')?silentMovie(bytes):raster(bytes);
    check(bytes.toString('base64')===a.data&&pic.bytes.equals(bytes)&&hash(bytes)===a.sha&&a.src==='assets/'+a.sha+'.'+pic.type&&refs.delete(a.src)
      &&pic.w===a.w&&pic.h===a.h,'图片或摘要校验失败');
    check((pixels+=a.w*a.h)<=96000000,'图片总像素超限');
    check(clean(a.license,90).trim()&&clean(a.credit,160).trim(),'缺少素材署名或许可');
  }
  check(refs.size===0,'缺少引用的素材');
  keys(workflow,['mode','reason','events','removed','history','steps','phases']);
  check(['observed','structure'].includes(workflow.mode)&&Array.isArray(workflow.phases)&&workflow.phases.length<=1000);
  check([workflow.events,workflow.removed].every(n=>Number.isInteger(n)&&n>=0));
  check(['complete','incomplete','import','none'].includes(workflow.history));clean(workflow.reason,160);
  for(const p of workflow.phases){
    keys(p,['revision','actor','edits']);
    check(Number.isSafeInteger(p.revision)&&['human','agent'].includes(p.actor)&&Array.isArray(p.edits));
    for(const e of p.edits){
      keys(e,['target','kind','fields','from']);
      if(e.from)check(record(e.from));check(/^([es]\d+|theme)$/.test(e.target)&&['place','style','move','page','theme','motion'].includes(e.kind));
      check(Array.isArray(e.fields)&&e.fields.every(k=>typeof k==='string'&&/^[a-zA-Z]{1,32}$/.test(k)));
    }
  }
  check(Array.isArray(variables)&&variables.length<=2000);
  const seen=new Set();
  for(const v of variables){
    keys(v,['id','target','kind','label','max','aspect','fit','fixed','role']);
    check(v.id==='v'+v.target&&targets.has(v.target)&&!seen.has(v.id)&&typeof v.fixed==='boolean');
    seen.add(v.id);clean(v.label,64);clean(v.role,64);
    const target=targets.get(v.target);
    check(['text','number','image'].includes(v.kind));
    if(v.kind==='image')check(target.type!=='video'&&(target.src||target.image)&&Number.isFinite(v.aspect)&&v.aspect>0&&v.aspect<=1000&&['cover','contain','stretch'].includes(v.fit));
    else check(typeof target.text==='string'&&Number.isInteger(v.max)&&v.max>0&&v.max<=5000);
  }
  for(const [id,el]of targets)if(el.type==='image'||el.text?.trim()||el.image)check(seen.has('v'+id),'可替换字段未列入清单');
  validateRecipe(recipe,scene,variables);
  check(isDeepStrictEqual(t.preview,{engine:'studio',pages:scene.slides.map(s=>s.id),digest:digest(scene)}),'预览指纹不一致');
  check(workflow.mode==='observed'?workflow.history==='complete':!workflow.phases.length,'缺失历史禁止附加推断的操作记录');
  return replay(scene,workflow.steps,workflow.phases);
}
export function pack(t){
  const bytes=Buffer.from(json({sha256:digest(t),template:t}));
  check(bytes.length<=MAX_BYTES,TEMPLATE_TOO_LARGE);
  return bytes;
}
export function unpack(bytes,{requireV2=false}={}){
  check(!Buffer.isBuffer(bytes)||bytes.length<=MAX_BYTES,TEMPLATE_TOO_LARGE);
  check(Buffer.isBuffer(bytes)&&bytes[0]===123,'请选择有效的 .ztemplate 文件');
  try{
    const obj=JSON.parse(bytes.toString('utf8'));
    keys(obj,['template','sha256']);
    const t=obj.template;
    if(requireV2)check(t?.version===2,'请先在 Studio 升级模板');
    check(digest(t)===obj.sha256,'模板指纹不匹配');
    if(t.version===1&&t.fields&&!t.variables){t.variables=t.fields;delete t.fields;t.version=2;}
    validateTemplate(t);
    return t;
  }catch(e){if(e instanceof RuntimeError)throw e;issue('模板包无法解析或未通过校验');}
}
