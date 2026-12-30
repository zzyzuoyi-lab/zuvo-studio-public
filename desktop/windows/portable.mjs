// Portable, browser-only build. No installer, registry edits or global packages.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { openBrowser, probe, isAlive } from '../../src/app/launcher.js';
import {pinnedWorkspace} from '../../src/app/workspace.js';
import { serverInfoPath } from '../../src/config.js';
import { claimWindow,browserWindows } from '../../src/app/window-owner.js';

const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const pinned=pinnedWorkspace();
const home=pinned||path.join(base,'Workspace');
const tmp=path.join(home,'Temp');
fs.mkdirSync(tmp,{recursive:true});
Object.assign(process.env,{TEMP:tmp,TMP:tmp,TMPDIR:tmp,ZPPT_HOME:home});
const action=process.argv[2] || 'start';
const read=()=>{try{return JSON.parse(fs.readFileSync(serverInfoPath(home),'utf8'));}catch{return null;}};
async function running(){
  const info=read();
  if (!info?.port || !info.pid || !isAlive(info.pid)) return;
  const result=await probe(info.port,home,{timeoutMs:1500});
  if (result.state!=='ours' || result.health.instance!==info.instance || info.pid!==result.health.pid) return;
  return {url:'http://127.0.0.1:'+info.port+'/',token:info.token};
}
if(action==='start'){
  // Only the winning service opens a tab, even after several rapid clicks.
  const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'browser-service'],{
    cwd:base,windowsHide:true,stdio:'ignore',detached:true
  });
  child.unref();
}else if(action==='service'||action==='browser-service'){
  const ui=action==='browser-service';
  let tracker;
  const owner=ui?await claimWindow(()=>tracker?.focus()):null;
  if(ui&&!owner)process.exit(0);
  if(ui){
    const active=await running();
    if(active){openBrowser(active.url);process.exit(0);}
  }
  const {startServer}=await import('../../src/server.js');
  if(ui)tracker=browserWindows(()=>service.shutdown('last-window'));
  const updateHost=ui?await (await import('../../src/app/studio-updates.js')).hostUpdates({
    root:base,home,lite:true,
    onInstall:()=>setTimeout(()=>service.shutdown('update'),400),
    stopUnready:()=>service.shutdown('startup-failed')
  }):{};
  const service=await startServer({home,pinned:!!pinned,port:0,windowTracker:tracker,...updateHost,onShutdown:async why=>{
    await updateHost.updates?.finish(why==='update');
    process.exit(0);
  }});
  if(ui)openBrowser(service.info.url+'/');
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>service.shutdown(signal));
} else if(action==='stop'){
  const current=await running();
  if (current){
    const res=await fetch(current.url+'api/shutdown',{method:'POST',headers:{'x-zppt-token':current.token},redirect:'error'});
    if(!res.ok) throw Error('Could not stop this workspace.');
  }
} else {
  const require=createRequire(import.meta.url);
  for (const name of ['jszip','pptxgenjs','zod']) require.resolve(name);
  const lock=path.join(tmp,'starting');
  let current=await running();
  if(!current){
    let handle;
    try{
      try { handle=fs.openSync(lock,'wx'); }
      catch(e){
        if (e.code!=='EEXIST')throw e;
        const owner=Number(fs.readFileSync(lock,'utf8'));
        if (owner>0 && !isAlive(owner)) {fs.unlinkSync(lock);handle=fs.openSync(lock,'wx');}
      }
      if(handle!==undefined){
        fs.writeFileSync(handle,String(process.pid));
        const fd=fs.openSync(path.join(tmp,'service.log'),'w');
        const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'service'],{cwd:base,windowsHide:true,stdio:['ignore',fd,fd],detached:true});
        fs.closeSync(fd);
        child.unref();
      }
      for(let i=0;i<100&&!current;i++){await sleep(125);current=await running();}
    }finally{
      if(handle!==undefined){fs.closeSync(handle);fs.unlinkSync(lock);}
    }
  }
  if(!current)throw Error('Studio did not start. See Workspace/Temp/service.log.');
  console.log(current.url);
  if (action!=='headless')openBrowser(current.url);
}
