// Reserve the Windows session before starting the loopback service.
// In service-first mode Node owns the pipe and follows the native window.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {claimWindow} from '../../src/app/window-owner.js';
import { serverInfoPath } from '../../src/config.js';

const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const portable=path.resolve(app,'../runtime');
const desktop=path.join(fs.existsSync(path.join(portable,'portable.host')) ? portable : path.dirname(app),'Zuvo Studio.exe');
const managed=process.argv[2]==='--desktop';
const home=managed ? path.resolve(app,'../Workspace') : process.env.ZPPT_HOME;
if (!path.isAbsolute(home||'')) throw Error('Missing workspace.');
let active=false,stopping=false;
const focus=()=>{
  if(!active||stopping)return;
  const child=spawn(desktop,['--activate'],{cwd:app,stdio:'ignore',windowsHide:true});
  child.on('error',()=>{});child.unref();
};
const owner=managed?await claimWindow(focus):null;
if(managed&&!owner)process.exit(0);
const {startServer}=await import('../../src/server.js');
fs.mkdirSync(home,{recursive:true});
if(managed){
  const tmp=path.join(home,'Temp');
  fs.mkdirSync(tmp,{recursive:true});
  Object.assign(process.env,{ZPPT_HOME:home,TEMP:tmp,TMP:tmp,TMPDIR:tmp});
}
let previous;
try { previous=JSON.parse(fs.readFileSync(serverInfoPath(home),'utf8')); } catch {}
const port=Number.isInteger(previous?.port)&&previous.port>1024&&previous.port<=65535?previous.port:0;
if(port&&previous.pid){
  const health=await fetch('http://127.0.0.1:'+port+'/api/health',{redirect:'error',signal:AbortSignal.timeout(1200)}).then(r=>r.json()).catch(()=>null);
  if(health?.instance===previous.instance && health?.pid===previous.pid){
    if(!managed)throw Error('Workspace is already open.');
    active=true;focus();
    process.exit(0);
  }
}
let chooseSave;
const service=await startServer({
  chooseSave: managed ? (...args)=>chooseSave ? chooseSave(...args) : null : undefined,
  home,port,host:'127.0.0.1',fallbackToFreePort:true,onShutdown:()=>process.exit(0)
});
async function exit(){
  if(stopping)return;
  stopping=true;
  // A stalled connection must never leave a detached HTTP service behind.
  const deadline=setTimeout(()=>process.exit(1),3500);
  try{
    await service.close();
    await owner?.close();
  }finally{
    clearTimeout(deadline);
    process.exit(0);
  }
}
process.on('SIGTERM',exit);
if(managed){
  const {windowSavePicker}=await import('../../src/app/save-copy.js');
  const win=spawn(desktop,['--workspace-service'],{cwd:app,stdio:['pipe','pipe','ignore']});
  chooseSave=windowSavePicker(win);
  win.once('spawn',()=>{active=true});
  win.once('exit',exit);
  win.once('error',exit);
  win.stdin.on('error',exit);
  win.stdin.write(service.info.url+'\n');
}else{
  process.stdin.on('end',exit);
  process.stdin.on('data',d=>{if(d.toString().trim()==='stop')exit()});
  process.stdin.resume();
  console.log(service.info.url);
}
