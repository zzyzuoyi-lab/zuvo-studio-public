// This module is copied outside the program directories before Studio closes.
// Keep it dependency-free: neither the old nor new app may be loadable mid-swap.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {fork,spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';

const shared=['app','Start Zuvo Studio.cmd','LICENSE-Node.txt','LICENSE-NSIS.txt','LICENSE-WebView2.txt','NOTICE-WebView2.txt'];
const files={
  installed:[...shared,'Zuvo Studio.exe','Uninstall.exe','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'],
  portable:[...shared,'runtime'],
  lite:['bin','desktop','docs','node_modules','previews','skills','src','studio','LICENSE','THIRD_PARTY_NOTICES.md','package.json','package-lock.json','Start Zuvo.cmd','Stop Zuvo.cmd']
};
export function programEntries(kind){
  if(!Object.hasOwn(files,kind))throw Error('Invalid installation.');
  return files[kind];
}
const present=async file=>fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;});
export function transactionRoot(dir){
  if(!path.isAbsolute(dir)||path.resolve(dir)!==dir||!/^\.zuvo-update-[a-z0-9]{6}$/i.test(path.basename(dir)))
    throw Error('Invalid staging directory.');
  const root=path.dirname(dir);
  if(path.dirname(root)===root)throw Error('Root drive is not an installation.');
  return root;
}
export async function payloadDigest(folder,kind,version){
  const entries=programEntries(kind),names=await fs.readdir(folder);
  if(names.length!==entries.length||names.some(f=>!entries.includes(f)))throw Error('Unexpected program layout.');
  const prefix=kind==='lite'?'':'app/';
  const pkg=JSON.parse(await fs.readFile(path.join(folder,prefix+'package.json'),'utf8'));
  if(pkg.name!=='zuoyi-ppt'||pkg.version!==version)throw Error('Wrong application version.');
  const required=['src/server.js','studio/index.html','studio/app.js','desktop/windows/'+(kind==='lite'?'portable.mjs':'host.mjs')];
  if(kind!=='lite')required.push('node.exe','desktop/windows/launch.mjs');
  if(kind==='portable')for(const name of ['portable.host','Zuvo Studio.exe'])required.push('../runtime/'+name);
  for(const name of required)if(!(await fs.lstat(path.join(folder,prefix,name))).isFile())throw Error('Incomplete update.');
  const hash=createHash('sha256');
  // Bind staged bytes to the verified archive even across a long "install later".
  const visit=async rel=>{
    const file=path.join(folder,rel),stat=await fs.lstat(file);
    if(stat.isSymbolicLink())throw Error('Links are not permitted in program files.');
    if(stat.isDirectory()){
      for(const entry of (await fs.readdir(file)).sort())await visit(path.join(rel,entry));
    }else if(stat.isFile()){
      hash.update(JSON.stringify([rel,stat.size]));
      if(stat.size<256*1024)hash.update(await fs.readFile(file));
      else for await(const block of createReadStream(file))hash.update(block);
    }else throw Error('Unexpected file.');
  };
  for(const entry of entries)await visit(entry);
  return hash.digest('hex');
}

async function move(from,to){
  for(let n=0;;n++){
    try{await fs.rename(from,to);return;}
    catch(e){if(n>=16||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e;await wait(180);}
  }
}
async function registerInstalled(root){
  await new Promise((resolve,reject)=>{
    const child=spawn(path.join(root,'Zuvo Studio.exe'),['--refresh-install'],{cwd:root,windowsHide:true,stdio:'ignore',timeout:15000});
    child.on('error',reject);
    child.on('exit',code=>code===0?resolve():reject(Error('Registration failed.')));
  });
}
function options(cwd){
  const env={...process.env};
  for(const k of Object.keys(env))if(/^(NODE_OPTIONS|NODE_PATH|NODE_COMPILE_CACHE|ELECTRON_RUN_AS_NODE|ZUVO_UPDATE_KEY_FILE|ZUVO_UPDATE_BOOT)$/i.test(k))delete env[k];
  return {env,cwd,execArgv:[],windowsHide:true,detached:true,stdio:['ignore','ignore','ignore','ipc']};
}

// A new instance must finish loading the editor, not merely start a process.
async function boot(root,kind,report){
  const lite=kind==='lite',app=lite?root:path.join(root,'app');
  const entry=path.join(app,'desktop','windows',lite?'portable.mjs':'host.mjs');
  const opts=options(app);
  opts.execPath=lite?process.execPath:path.join(app,'node.exe');
  opts.env.ZUVO_UPDATE_BOOT=report;
  const child=fork(entry,[lite?'browser-service':'--desktop'],opts);
  return new Promise(resolve=>{
    let ended=false,grace;
    const finish=status=>{
      if(ended)return;
      ended=true;clearTimeout(timer);clearTimeout(grace);
      if(child.connected)child.disconnect();
      child.unref();
      resolve(status);
    };
    const timer=setTimeout(()=>{
      // Never kill an unrelated/occupied editor or replace files while it runs.
      grace=setTimeout(()=>finish('blocked'),12000);
      if(child.connected)child.send('stop-unready',()=>{});
    },90000);
    child.once('error',()=>finish('failed'));
    child.once('exit',()=>finish('failed'));
    child.on('message',m=>{if(m==='editor-ready')finish('ready');});
  });
}

// The rollback list only contains names from the managed allowlist. Workspace,
// registry choices, .lnk files, user material and unrelated siblings stay put.
export async function installTransaction(dir,plan,{launch=boot,register=registerInstalled,rename=move}={}){
  const root=transactionRoot(dir),{kind,version,digest}=plan;
  const incoming=path.join(dir,'ready'),old=path.join(dir,'previous'),entries=programEntries(kind);
  if((await fs.lstat(dir)).isSymbolicLink())throw Error('Unsafe staging path.');
  const saved=[],installed=[];
  try{
    if(!(await fs.lstat(incoming)).isDirectory())throw Error('Unsafe staging path.');
    if(await payloadDigest(incoming,kind,version)!==digest)throw Error('Staged package changed.');
    await fs.mkdir(old);
    for(const name of entries){
      const dest=path.join(root,name);
      const stat=await present(dest);
      if(stat?.isSymbolicLink())throw Error('Cannot replace a link.');
      if(!stat)continue;
      await rename(dest,path.join(old,name));
      saved.push(name);
    }
    for(const name of entries){
      await rename(path.join(incoming,name),path.join(root,name));
      installed.push(name);
    }
    if(kind==='installed')await register(root);
    const health=await launch(root,kind,'updated');
    if(health==='ready')return 'updated';
    if(health==='blocked')return 'recovery-needed';
    throw Error('Could not start updated editor.');
  }catch{
    try{
      for(const name of installed.reverse())await move(path.join(root,name),path.join(incoming,name));
      for(const name of saved.reverse())await move(path.join(old,name),path.join(root,name));
      if(kind==='installed'&&installed.length)await register(root);
      return await launch(root,kind,'rolled-back')==='ready'?'rolled-back':'recovery-needed';
    }catch{return 'recovery-needed';}
  }
}

export async function prepareRunner(dir,plan){
  transactionRoot(dir);
  const script=path.join(dir,'run.mjs');
  await fs.copyFile(fileURLToPath(import.meta.url),script);
  const opts=options(dir);
  if(plan.kind!=='lite'){
    // The Windows loader locks a running node.exe. The updater must not
    // keep either the original or replacement app directory open.
    opts.execPath=path.join(dir,'update-node.exe');
    await fs.copyFile(process.execPath,opts.execPath);
  }
  const child=fork(script,[],opts);
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{if(child.connected)child.disconnect();reject(Error('Cannot start updater.'));},12000);
    const fail=()=>{clearTimeout(timeout);reject(Error('Updater unavailable.'));};
    child.once('error',fail);
    child.once('exit',fail);
    child.once('message',message=>{clearTimeout(timeout);message==='ready'?resolve():fail();});
  });
  child.unref();
  return {
    abort(){if(child.connected)child.disconnect();},
    commit(){
      if(!child.connected)throw Error('Updater not listening.');
      return new Promise((resolve,reject)=>child.send({...plan,pid:process.pid},err=>err?reject(err):resolve()));
    }
  };
}

async function main(){
  const dir=path.dirname(fileURLToPath(import.meta.url));
  transactionRoot(dir);
  // The fork-only channel carries intent. An ordinary helper invocation or a
  // cancelled close has no installation authority.
  process.once('message',async plan=>{
    if(!Number.isSafeInteger(plan?.pid)||plan.pid!==process.ppid)return;
    process.disconnect();
    for(let i=0;i<240;i++){
      try{process.kill(plan.pid,0);}catch(e){if(e.code==='ESRCH')break;return;}
      if(i===239)return;
      await wait(125);
    }
    const state=await installTransaction(dir,plan).catch(()=>'recovery-needed');
    if(state==='recovery-needed'){
      await fs.writeFile(path.join(dir,'recovery.txt'),'Startup not confirmed. Retain previous/ and ready/ for recovery. No workspace files were moved.');
      return;
    }
    // The new host removes the small, locked worker after this process exits.
    for(const name of ['previous','ready'])await fs.rm(path.join(dir,name),{recursive:true,force:true,maxRetries:4});
    await fs.writeFile(path.join(dir,'complete'),state);
  });
  process.send('ready');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)&&process.send)await main();
