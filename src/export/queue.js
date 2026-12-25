import fs from 'node:fs';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {RuntimeError} from '../runtime/deck.js';

const jobs=new WeakMap();
const stamp=file=>{
  const st=fs.statSync(file,{throwIfNoEntry:false,bigint:true});
  return st?.isFile()?`${st.dev}/${st.ino}/${st.size}/${st.mtimeNs}/${st.ctimeNs}`:null;
};
export function inputs(project,workspaceFonts){
  const files=new Map(),tokens=[];
  function add(src){
    if(!src||files.has(src)||!src.startsWith('assets/'))return;
    const file=project.resolveAsset(src);
    if(!file)throw new RuntimeError('NOT_FOUND','文稿引用的素材不存在，请重新关联。');
    files.set(src,file);tokens.push(src,stamp(file));
  }
  const theme=project.deck.theme;
  const used=new Set([theme.fontFace]);
  for(const s of project.deck.slides){
    add(s.background?.image);
    for(const e of s.elements){
      add(e.src);add(e.textFill?.src);add(e.poster);add(e.model3d?.src);
      used.add(e.fontFace || theme.type?.[e.textRole]?.face);
      for(const r of e.runs||[])used.add(r.fontFace);
    }
  }
  // Other versions of the same face only need their name mapped for Office.
  // Never copy the entire authorized font library to an export worker.
  const fonts=workspaceFonts.list().filter(f=>used.has(f.face) && (f.nativeFace || (f.embed&&f.canEmbed)));
  for(const f of fonts)tokens.push(f.id,f.nativeFace || stamp(workspaceFonts.file(f.id+'.'+f.format)));
  return {files,fonts,key:JSON.stringify(tokens)};
}
function run(data){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./worker.js',import.meta.url),{workerData:data,execArgv:[]});
    worker.once('message',msg=>msg.failure?reject(new RuntimeError(msg.code||'INVALID',msg.failure)):resolve(msg));
    worker.once('error',reject);
    worker.once('exit',()=>reject(new RuntimeError('INVALID','导出进程已退出，请重试。')));
  });
}

// Serialize builds of one variant. Cache only file identities, never entire
// presentations, and never across a new revision or changed source media.
export async function prepareExport(project,workspaceFonts,mode,{audit=false}={}){
  const deck=project.deck;
  const state=jobs.get(project)||new Map();
  jobs.set(project,state);
  const prev=state.get(mode);
  if(prev?.building){
    await prev.building.catch(()=>{});
    if(project.deck!==deck)throw new RuntimeError('STALE_REVISION','文稿已变化，请重新导出。');
    return prepareExport(project,workspaceFonts,mode,{audit});
  }
  const {files,fonts,key}=inputs(project,workspaceFonts);
  const pptx=mode==='pptx'||mode==='outline';
  if(pptx && prev?.revision===deck.revision && prev.key===key && (!audit||prev.result.audit)
     && stamp(prev.result.file)===prev.file && stamp(prev.result.companion)===prev.companion){
    return {...prev.result,cached:true};
  }
  const job={};
  state.set(mode,job);
  const build=async()=>{
    const payload=await run({mode,audit,deck,files,
      history:pptx?project.history.items:[],
      fonts:mode==='web'?[]:fonts.map(font=>font.nativeFace?{font}:{font,bytes:workspaceFonts.bytes(font.id)})});
    const bytes=Buffer.from(payload.buffer.buffer,payload.buffer.byteOffset,payload.buffer.byteLength);
    const current=()=>{
      if(project.deck!==deck || key!==inputs(project,workspaceFonts).key)
        throw new RuntimeError('STALE_REVISION','导出时文稿、字体或素材已变化，请重新导出。');
    };
    current();
    if(!pptx)return bytes;
    const dir=path.join(project.dir,'exports');
    fs.mkdirSync(dir,{recursive:true});
    const name=`${project.id}${mode==='outline'?'-outline':''}-r${deck.revision}.pptx`;
    const file=path.join(dir,name),companion=name.replace(/\.pptx$/,'.history.json');
    const historyFile=path.join(dir,companion);
    const {memory}=payload;
    const tmp=path.join(dir,'.'+memory.export_id+'.tmp');
    try{
      await fs.promises.writeFile(tmp,bytes,{flag:'wx'});
      await fs.promises.writeFile(tmp+'.history',payload.companion,{flag:'wx'});
      current();
      fs.renameSync(tmp,file);
      fs.renameSync(tmp+'.history',historyFile);
    }finally{
      for(const part of [tmp,tmp+'.history'])fs.rmSync(part,{force:true});
    }
    fs.appendFileSync(path.join(dir,'exports.jsonl'),JSON.stringify({name,companion,export_id:memory.export_id,revision:memory.revision,ts:memory.exported_at,slides:memory.slides})+'\n');
    const result={file,name,companion:historyFile,export_id:memory.export_id,revision:deck.revision,bytes:bytes.length,
      audit:payload.audit,outlined_titles:payload.converted,motion:payload.motion,effects:payload.effects,embedded_fonts:payload.fonts};
    state.set(mode,{result,revision:deck.revision,key,file:stamp(file),companion:stamp(historyFile)});
    return {...result,cached:false};
  };
  job.building=build();
  try{return await job.building;}
  finally{if(state.get(mode)===job)state.delete(mode);}
}
