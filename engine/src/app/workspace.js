import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';

const configRoot=()=>process.env.LOCALAPPDATA||path.join(os.homedir(),'.config');
export const workspaceFile=()=>path.join(configRoot(),'Zuvo Studio','workspace.json');

// Only a local CLI action may select a filesystem root. A missing external
// drive must not silently turn into a different, empty project list.
function checked(directory){
  if(typeof directory!=='string'||!path.isAbsolute(directory)||/^[\\/]{2}/.test(directory))
    throw Error('请指定本机工作区的绝对路径。');
  const home=path.resolve(directory);
  if(!fs.statSync(path.join(home,'projects'),{throwIfNoEntry:false})?.isDirectory() ||
     !fs.statSync(path.join(home,'.zppt'),{throwIfNoEntry:false})?.isDirectory())
    throw Error('固定工作区不可用，请检查磁盘，或运行 zppt workspace unpin。');
  return home;
}
export function pinnedWorkspace(file=workspaceFile()){
  let raw;
  try{raw=fs.readFileSync(file,'utf8');}catch(error){
    if(error.code==='ENOENT')return null;
    throw error;
  }
  const config=JSON.parse(raw.replace(/^\uFEFF/,''));
  if(config.version!==1)throw Error('工作区配置版本不受支持。');
  return checked(config.home);
}
export function pinWorkspace(directory,file=workspaceFile()){
  const home=checked(directory);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{
    fs.writeFileSync(tmp,JSON.stringify({version:1,home})+'\n',{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true});}
  return home;
}
export function unpinWorkspace(file=workspaceFile()){
  fs.rmSync(file,{force:true});
}
