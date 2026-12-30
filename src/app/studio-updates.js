// GitHub supplies discovery and bytes. Only the bundled signing root decides
// which bytes are eligible to replace this particular Studio installation.
import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {spawn} from 'node:child_process';
import JSZip from 'jszip';
import {PACKAGE_VERSION} from '../identity.js';
import {checkRelease,releaseAsset,readJsonLimited} from './releases.js';
import {assetName,manifestName,verifyRelease,maxPackage} from './update-trust.js';
import {payloadDigest,programEntries,transactionRoot,prepareRunner} from './update-runner.mjs';

const error=code=>Object.assign(Error('Update '+code),{updateCode:code});
const exists=async f=>fs.lstat(f).catch(e=>{if(e.code!=='ENOENT')throw e;});
const file=async f=>(await exists(f))?.isFile();
const digestOK=(meta,hex)=>meta.digest==null || meta.digest==='sha256:'+hex;

export async function identifyPackage(root,home,lite=false){
  if(!path.isAbsolute(root)||root===path.dirname(root)||(await fs.lstat(root)).isSymbolicLink())return;
  const has=name=>file(path.join(root,name));
  if(await exists(path.join(root,'.git')))return;
  let kind;
  if(lite){
    if(!await has('Start Zuvo.cmd')||!await has('desktop/windows/portable.mjs'))return;
    kind='lite';
  }else{
    if(process.platform!=='win32'||process.arch!=='x64'||!await has('app/node.exe'))return;
    if(await has('runtime/portable.host')&&await has('runtime/Zuvo Studio.exe'))kind='portable';
    else if(await has('Zuvo Studio.exe')&&await has('Uninstall.exe')&&await has('ZuvoInstall.ini'))kind='installed';
    else return;
  }
  const actual=await fs.realpath(root);
  const data=await fs.realpath(home);
  for(const name of programEntries(kind)){
    const folder=path.join(actual,name);
    const relative=path.relative(folder,data);
    if(!relative || (!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep)))return;
    if((await exists(folder))?.isSymbolicLink())return;
  }
  return kind;
}

async function removeStage(dir){
  if(dir){transactionRoot(dir);await fs.rm(dir,{recursive:true,force:true,maxRetries:4}).catch(()=>{});}
}

// Only the packaged host starts the updater. Source, MCP and hosted plugin
// servers retain the read-only checker and never get an install endpoint.
export async function hostUpdates({root,home,lite=false,onInstall,stopUnready}){
  const kind=await identifyPackage(root,home,lite).catch(()=>null);
  if(!kind)return {};
  const updates=createUpdates({root,home,kind,onInstall});
  const result=process.send && process.env.ZUVO_UPDATE_BOOT;
  delete process.env.ZUVO_UPDATE_BOOT;
  let ready=false;
  if(result)process.on('message',m=>{if(!ready&&m==='stop-unready')stopUnready();});
  const editorReady=()=>{
    if(ready)return;
    ready=true;
    if(result && process.connected)process.send('editor-ready',()=>{});
    return ['updated','rolled-back'].includes(result)?result:undefined;
  };
  // Only remove completed transactions, never a recoverable backup.
  async function tidy(){
    for(const name of await fs.readdir(root)){
      if(!/^\.zuvo-update-[a-z0-9]{6}$/i.test(name))continue;
      const dir=path.join(root,name);
      if(!(await fs.lstat(dir)).isDirectory()||!await file(path.join(dir,'complete')))continue;
      const files=await fs.readdir(dir);
      if(files.every(n=>['run.mjs','update-node.exe','complete'].includes(n)))await removeStage(dir);
    }
  }
  const timer=setTimeout(()=>tidy().catch(()=>{}),15000);timer.unref();
  return {updates,editorReady};
}

export async function unpackZip(archive,dest,kind,signal){
  const prefix=(kind==='lite'?'Zuvo Lite':'Zuvo Studio')+'/';
  const zip=await JSZip.loadAsync(await fs.readFile(archive));
  const entries=Object.values(zip.files),names=new Set();
  if(entries.length>24000)throw error('package');
  const allowed=programEntries(kind);
  let size=0;
  for(const item of entries){
    const raw=item.unsafeOriginalName||item.name;
    if(raw!==item.name || !raw.startsWith(prefix) || (item.unixPermissions&0xf000)===0xa000)throw error('package');
    const parts=raw.slice(prefix.length).split('/');
    if(item.dir)parts.pop();
    if(!parts.length)continue;
    if(!allowed.includes(parts[0]) || parts.some(s=>!s||/[\\:\x00-\x1f<>|"?*]|[ .]$/.test(s)||
       /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s)))throw error('package');
    const key=parts.join('/').toLowerCase();
    if(names.has(key))throw error('package');
    names.add(key);
  }
  await fs.mkdir(dest);
  const folders=new Set();
  for(const item of entries){
    if(item.dir)continue;
    signal.throwIfAborted();
    const output=path.join(dest,item.name.slice(prefix.length));
    const parent=path.dirname(output);
    if(!folders.has(parent)){await fs.mkdir(parent,{recursive:true});folders.add(parent);}
    await pipeline(item.nodeStream('nodebuffer'),async function*(stream){
      for await(const chunk of stream){
        size+=chunk.length;
        if(size>2*1024*1024*1024)throw error('package');
        yield chunk;
      }
    },createWriteStream(output,{flags:'wx'}),{signal});
  }
}

async function unpackInstaller(archive,dest,signal){
  // NSIS /D must be the final, unquoted parameter (including spaces).
  await new Promise((resolve,reject)=>{
    const child=spawn(archive,['/S','/ZUVO-STAGE=1','/D='+dest],{
      cwd:path.dirname(dest),windowsHide:true,windowsVerbatimArguments:true,stdio:'ignore',signal,timeout:240000,
      argv0:'"'+archive+'"'
    });
    child.once('error',()=>reject(error('package')));
    child.once('exit',code=>code===0?resolve():reject(error('package')));
  });
}

async function signedOffer(current,kind,request,trust,temporary){
  const {assets,...release}=await checkRelease(current,request,true);
  if(!release.newer)return {release};
  try{
    const version=release.latest,name=assetName(version,kind);
    const get=label=>{
      const found=assets.filter(v=>v.name===label);
      if(found.length!==1)throw error('unsigned');
      return found[0];
    };
    const asset=get(name),header=get(manifestName);
    if(!Number.isSafeInteger(header.size)||header.size<1||header.size>256*1024)throw error('signature');
    const response=await releaseAsset(version,manifestName,AbortSignal.timeout(18000),request).catch(()=>{throw error('network');});
    const manifest=await readJsonLimited(response,256*1024);
    const target=await verifyRelease({trust,manifest,version,name,temporary});
    if(target.length!==asset.size || !digestOK(asset,target.hashes.sha256))throw error('signature');
    return {release:{...release,verified:true,total:asset.size},name,manifest};
  }catch(e){return {release:{...release,error:e.updateCode||'signature'}};}
}

export function createUpdates({root,home,kind,current=PACKAGE_VERSION,request,trust,runner=prepareRunner,onInstall}){
  let state={phase:'idle',kind,current},offer,stage,download,stopping,checking,armed,expire;
  let installPlan;
  const status=()=>({...state});
  const fail=code=>({...status(),problem:code});
  const update=patch=>Object.assign(state,patch);
  async function check(){
    if(download || armed || state.phase==='ready'||state.phase==='installing')return status();
    if(!checking){
      state={phase:'checking',kind,current};
      checking=signedOffer(current,kind,request,trust).then(result=>{
        offer=result;
        update({...result.release,phase:result.release.error?'error':result.release.newer?'available':'current'});
      }).finally(()=>{checking=null;});
    }
    await checking;
    return status();
  }
  async function prepare(signal){
    const {name,manifest}=offer,version=state.latest;
    try{
      const stat=await fs.statfs(root);
      if(stat.bavail*stat.bsize<4*state.total+100*1024*1024)throw error('space');
      stage=await fs.mkdtemp(path.join(root,'.zuvo-update-'));
      const output=path.join(stage,name),part=output+'.part';
      const downloadFile=async(label,length,consume)=>{
        if(length!==state.total||length>maxPackage)throw error('signature');
        const timeout=AbortSignal.any([signal,AbortSignal.timeout(15*60*1000)]);
        try{
          const response=await releaseAsset(version,label,timeout,request);
          if(response.headers.has('content-length')&&Number(response.headers.get('content-length'))!==length)throw error('integrity');
          let n=0;
          await pipeline(response.body,async function*(stream){
            for await(const chunk of stream){
              n+=chunk.length;
              if(n>length)throw error('integrity');
              state.received=n;
              yield chunk;
            }
          },createWriteStream(part,{flags:'wx'}),{signal:timeout});
          if(n!==length)throw error('integrity');
        }catch(e){throw e.updateCode?e:error(e.code==='ENOSPC'?'space':'network');}
        state.phase='verifying';
        await consume(part);
        await fs.unlink(part);
      };
      try{await verifyRelease({trust,manifest,version,name,temporary:stage,downloadFile,output});}
      catch(e){throw e.updateCode?e:error('integrity');}
      signal.throwIfAborted();
      state.phase='preparing';
      const ready=path.join(stage,'ready');
      if(kind==='installed')await unpackInstaller(output,ready,signal);
      else await unpackZip(output,ready,kind,signal);
      await fs.unlink(output);
      if(kind==='portable'){
        for(const leaf of ['hub-pilot.host','hub-origin.txt']){
          const src=path.join(root,'runtime',leaf);
          if(await file(src))await fs.copyFile(src,path.join(ready,'runtime',leaf));
        }
      }
      const digest=await payloadDigest(ready,kind,version);
      signal.throwIfAborted();
      installPlan={kind,version,digest};
      state.phase='ready';
    }catch(e){
      const code=signal.aborted?'cancelled':e.updateCode || (e.code==='ENOSPC'?'space':e.code==='EPERM'||e.code==='EACCES'?'access':'package');
      await removeStage(stage);stage=null;
      update({phase:'error',error:code});
    }
  }
  function disarm(){
    clearTimeout(expire);armed?.abort();armed=null;
    if(state.phase==='installing')state.phase='ready';
  }
  async function command(action,{version}={},busy=()=>false){
    if(action==='status')return status();
    if(action==='check')return check();
    if(action==='cancel'){
      if(armed||state.phase==='installing')return fail('busy');
      if(download){download.abort();return status();}
      if(stage){const dir=stage;stage=null;installPlan=null;update({phase:'error',error:'cancelled'});await removeStage(dir);}
      return status();
    }
    if(!version || version!==state.latest || !offer?.manifest)return fail('stale');
    if(action==='download'){
      if(state.phase!=='available'||download||armed)return fail('stale');
      update({phase:'downloading',received:0});
      download=new AbortController();
      stopping=prepare(download.signal).finally(()=>{download=null;});
      return status();
    }
    if(action!=='apply'||state.phase!=='ready'||download||!stage||!installPlan)return fail('stale');
    if(busy())return fail('busy');
    state.phase='installing';
    try{
      armed=await runner(stage,installPlan);
      if(busy()){disarm();return fail('busy');}
      expire=setTimeout(disarm,20000);expire.unref();
      onInstall?.();
      return status();
    }catch{disarm();return fail('launch');}
  }
  return {command,status,get locked(){return state.phase==='installing';},
    async finish(allow){
      clearTimeout(expire);
      if(allow && armed){await armed.commit();return;}
      disarm();download?.abort();await stopping;await removeStage(stage);
    },
  };
}
