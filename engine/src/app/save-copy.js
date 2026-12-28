import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createInterface} from 'node:readline';
import {exportName} from '../../studio/export-names.js';
import {RuntimeError} from '../runtime/deck.js';

const allowed=/\.(pptx|ppsx|html|txt|md|csv|json|png|jpg|jpeg|webp|gif|pdf|docx|xlsx|ztemplate|zip|ttf|otf|mp4|webm|mov|m4v)$/i;
const bad = msg=>new RuntimeError('INVALID',msg);
function safeLeaf(value){
  if(typeof value!=='string'||value.length>170||/[\x00-\x1f\\/:*?"<>|]/.test(value)||
      /^\s*\.|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value)||!allowed.test(value))throw bad('不支持的导出文件名');
  return value;
}

// The desktop window owns the native picker. Only its private stdio pipe
// can return a destination, never renderer input or an HTTP request.
export function windowSavePicker(win){
  const replies=createInterface({input:win.stdout,crlfDelay:Infinity});
  let pending,closed=false;
  const end=()=>{
    closed=true;
    pending?.finish(null);
  };
  replies.once('close',end);
  win.once('exit',end);
  win.stdin.once('error',end);
  replies.on('line',line=>{
    const [cmd,id,answer]=line.split('\t');
    if(cmd!=='save'||!pending||pending.id!==id)return;
    if(answer==='cancel')return pending.finish(null);
    if(answer==='error'||!answer)return pending.finish(undefined);
    pending.finish(Buffer.from(answer,'base64').toString('utf8'));
  });
  return (_folder,name,signal)=>{
    if(closed||pending||signal?.aborted)return Promise.resolve(null);
    const id=crypto.randomUUID();
    return new Promise(resolve=>{
      const finish=answer=>{
        if(pending?.id!==id)return;
        pending=null;
        signal?.removeEventListener('abort',cancel);
        resolve(answer);
      };
      const cancel=()=>finish(null);
      pending={id,finish};
      signal?.addEventListener('abort',cancel,{once:true});
      win.stdin.write('save\t'+id+'\t'+Buffer.from(name).toString('base64')+'\n',err=>{
        if(err)cancel();
      });
    });
  };
}

export async function writeVerified(dest,bytes,overwrite=false){
  const temp=path.join(path.dirname(dest),'.zuvo-'+crypto.randomUUID()+'.tmp');
  const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
  try{
    const handle=await fs.open(temp,'wx',0o600);
    try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
    const hash=digest(bytes);
    if(digest(await fs.readFile(temp))!==hash)throw bad('文件写入校验失败。');
    if(!overwrite && await fs.lstat(dest).then(()=>true,err=>{if(err.code!=='ENOENT')throw err;return false;}))
      throw bad('文件已存在。');
    await fs.rename(temp,dest);
    return {file:dest,bytes:bytes.length,sha256:hash};
  }finally{await fs.unlink(temp).catch(()=>{});}
}

export async function saveCopy({home,project,name,bytes,choose,signal}){
  safeLeaf(name);
  if(!choose)throw bad('请使用桌面版的保存窗口。');
  if(!bytes){
    if(!/^[A-Za-z0-9_-]+-r\d+\.(pptx|pdf)$/i.test(name)&&name!==project.id+'-interactive-r'+project.deck.revision+'.zip') throw bad('请选择已经导出的 PPTX、PDF 或当前版本交互包。');
    const file=path.join(project.dir,'exports',name);
    if(!(await fs.lstat(file)).isFile())throw bad('导出文件不存在。');
    bytes=await fs.readFile(file);
    name=exportName(project.deck?.title,path.extname(name));
  }
  if(!bytes.length)throw bad('文件为空，未保存。');
  const folder=path.join(home,'Exports');
  await fs.mkdir(folder,{recursive:true});
  let dest;
  try{dest=await choose(folder,name,signal);}
  catch{if(signal?.aborted)return {cancelled:true};dest=undefined;}
  if(signal?.aborted||dest===null)return {cancelled:true};
  if(dest && (!path.isAbsolute(dest)||path.extname(dest).toLowerCase()!==path.extname(name).toLowerCase()))throw bad('请保留文件扩展名。');
  if (dest) {
    safeLeaf(path.basename(dest));
    try {return await writeVerified(dest,bytes,true);}
    catch(e){if(!['EACCES','EPERM','EBUSY','ENOENT','EROFS','ENAMETOOLONG'].includes(e.code)) throw e;}
  }
  const ext=path.extname(name);
  // A failed picker must never overwrite an earlier delivery.
  for(let n=1;n<=9999;n++){
    const candidate=path.join(folder,n===1?name:path.basename(name,ext)+' ('+n+')'+ext);
    try{await fs.access(candidate);}
    catch(error){
      if(error.code!=='ENOENT')throw error;
      return {...await writeVerified(candidate,bytes),fallback:true};
    }
  }
  throw bad('同名副本过多，请选择另一个保存位置。');
}
