// The browser and agents supply data, never XML. Each effect has a typed,
// allow-listed tree. The same codec handles measured defaults and imported variants.
import { timingTrees } from './office-data.js';
import { officeById, officeByKey } from '../../studio/office-presets.js';
import { ooxml } from '../runtime/extract.js';

const names = new Set(), fields = new Set(), props = new Set(), kinds = new Map();
function visit([name,attrs,...kids],fn) {
  fn(name,attrs,kids);
  for (const k of kids) if (Array.isArray(k)) visit(k,fn);
}
for (const [key,tree] of Object.entries(timingTrees)) {
  const filters = new Set();
  visit(tree,(tag,attrs,children)=>{
    names.add(tag);
    for (const k of Object.keys(attrs)) fields.add(k);
    if (tag==='attrName' && children.length) props.add(children[0]);
    if (tag==='animEffect') filters.add(attrs.filter?.split('(')[0]);
  });
  kinds.set(key,filters);
}
for(const n of ['srgbClr','tint','shade','lumMod','lumOff','alpha','rCtr','txEl','pRg','charRg']) names.add(n);
for(const k of ['rAng','st','end','repeatCount','bounceEnd']) fields.add(k);
function check(ok) { if (!ok) throw Error('PowerPoint 动画包含无法安全重建的参数'); }

export function validateNative(effect, native) {
  check(officeByKey.has(effect) && native && Number.isFinite(native.ms) && native.ms>=1 && native.ms<=60000);
  let count=0, bytes=0;
  const spec=officeByKey.get(effect);
  const walk = (t,depth) => {
    check(Array.isArray(t) && t.length>=2 && depth<20 && ++count<1600);
    const [tag,attrs,...kids]=t;
    check(names.has(tag) && attrs && typeof attrs==='object' && !Array.isArray(attrs));
    if (!depth) check(tag==='cTn' && attrs.presetClass===spec.kind && attrs.presetID===String(spec.id));
    for (const [k,v] of Object.entries(attrs)) {
      check(fields.has(k) && typeof v==='string' && (bytes+=v.length)<40000 && !/[\0-\x1f<>]/.test(v));
      if (k==='cmd') check(tag==='cmd' && spec.kind==='mediacall' && /^(playFrom\(\d+(?:\.\d+)?\)|playFromBookmark\([\w .-]{1,80}\)|stop|togglePause)$/.test(v));
      if (k==='filter') check(kinds.get(effect).has(v.split('(')[0]) && /^[a-zA-Z0-9(),. -]+$/.test(v));
      if (k==='path') check(/^[0-9MmLlCcQqZzEe.,+\s-]+$/.test(v));
      if (['delay','dur','st','end'].includes(k)) check(/^\d{1,7}$/.test(v));
    }
    if (tag==='cmd') check(!!attrs.cmd && attrs.type==='call');
    for (const k of kids) {
      if (typeof k==='string') check(tag==='attrName' && props.has(k));
      else walk(k,depth+1);
    }
  };
  walk(native.tree,0);
  return {ms:native.ms,tree:structuredClone(native.tree)};
}

export function importNative(node) {
  const {local,attr}=ooxml;
  const spec=officeById.get(attr(node,'presetClass')+':'+attr(node,'presetID'));
  check(spec);
  let ms=1, count=0;
  function capture(el,depth=0) {
    check(depth<20 && ++count<1600);
    const name=local(el.name), attrs={};
    for(const [key,value] of Object.entries(el.attrs)){
      if (['spid','id','nodeType','grpId'].includes(key) || !depth && ['autoRev','repeatCount'].includes(key)) continue;
      check(fields.has(key)); attrs[key]=value;
    }
    if(name==='cTn' && depth && attrs.dur) {
      const start = Number(attr(ooxml.kid(ooxml.kid(el,'stCondLst'),'cond'),'delay') || 0);
      ms=Math.max(ms,start+Number(attrs.dur)*(attrs.autoRev==='1'?2:1));
    }
    const children=el.children.filter(c=>c.name&&(depth||local(c.name)!=='stCondLst')).map(c=>capture(c,depth+1));
    if (name==='attrName' && ooxml.textOf(el)) children.push(ooxml.textOf(el));
    return [name,attrs,...children];
  }
  const tree=capture(node);
  const repeat=attr(node,'repeatCount');
  const native=validateNative(spec.effect,{ms,tree});
  return {effect:spec.effect,duration:ms,native,
    ...(repeat && repeat!=='1000'?{repeat:repeat==='indefinite'?'loop':Number(repeat)/1000}:{}),
    ...(attr(node,'autoRev')==='1'?{autoReverse:true}:{})};
}

const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function officeXml(it,{spid,grpId,nextId,ctn,node,delay}) {
  const native=it.native ? validateNative(it.effect,it.native) : {ms:1000,tree:timingTrees[it.effect]};
  const scale=it.duration/native.ms;
  function encode([tag,attrs,...kids],isRoot=false) {
    const name=(['schemeClr','srgbClr','tint','shade','lumMod','lumOff','alpha'].includes(tag)?'a:':'p:')+tag;
    const a={...attrs};
    if (tag==='cTn') a.id=isRoot?ctn:nextId();
    if (tag==='spTgt') {
      a.spid=spid;
      if (it.paragraph!==undefined || it.textOnly) kids=[['txEl',{},['pRg',{st:it.paragraph??0,end:it.paragraph??0}]]];
    }
    for(const k of ['dur','delay']) if(a[k]!==undefined) {
      const value=Number(a[k]);
      a[k]=k==='dur' && value===1 ? 1 : value===native.ms-1 && k==='delay' && value>0 ? Math.round(it.duration)-1
        : Math.max(k==='dur'?1:0,Math.round(value*scale));
    }
    if(tag==='tmAbs')a.val=Math.round(Number(a.val)*scale);
    if(isRoot) {
      a.grpId=grpId; a.nodeType=node;
      if(it.repeat)a.repeatCount=it.repeat==='loop'?'indefinite':it.repeat*1000;
      if(it.autoReverse)a.autoRev='1';
    }
    const start=isRoot?`<p:stCondLst><p:cond delay="${Math.round(delay)}"/></p:stCondLst>`:'';
    const head='<'+name+Object.entries(a).map(([k,v])=>` ${k}="${esc(v)}"`).join('');
    return !kids.length&&!start ? head+'/>' : head+'>'+start+kids.map(k=>typeof k==='string'?esc(k):encode(k)).join('')+'</'+name+'>';
  }
  return '<p:par>'+encode(native.tree,true)+'</p:par>';
}
