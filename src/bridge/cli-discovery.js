import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {cliProviders,isCli} from '../../studio/cli.js';
import {configuredWorkBuddy,desktopWorkBuddy,findDesktopWorkBuddy} from './workbuddy.js';

const win=process.platform==='win32';
const local=file=>typeof file==='string' && path.isAbsolute(file) && !/^[\\/]{2}|[\0\r\n"<>|]/.test(file) &&
  (!win || (/^[a-z]:[\\/]/i.test(file) && !file.slice(2).includes(':')));
const fileExists=file=>{
  try {return local(file) && fs.statSync(file).isFile();}catch{return false;}
};
const json=file=>{
  try {if(fs.statSync(file).size<1024*1024)return JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
};
const canonical=file=>{try{return fs.realpathSync.native(file);}catch{return null;}};
const nodeScript=file=>({file:process.execPath,args:[file]});
const override=(id,env)=>id==='agy'?env.ZUVO_AGY_EXE:env[id==='doubao'?'ZUVO_DOUBAO_EXE':'ZUVO_WORKBUDDY_EXE'];
const aliases=['codebuddy','codebuddy-code','cbc'];
const blocked=reason=>({reason});
const invalid=()=>blocked('invalid_path');

function inside(root,file) {
  const rel=path.relative(root,file);
  return !rel || (!(rel==='..'||rel.startsWith('..'+path.sep)) && !path.isAbsolute(rel));
}
// Both the selected path and the actual executable must be outside the
// workspace, even when the user picks a shim, symlink or junction.
function allowedFile(file,roots){
  if(!local(file))return false;
  const real=canonical(file);
  return local(real) && !roots.some(root=>inside(root,file)||inside(root,real));
}

function doubaoHome(env) {
  return win && local(env.ZUVO_DOUBAO_HOME) ? path.normalize(env.ZUVO_DOUBAO_HOME) : null;
}

function doubaoNative(env) {
  const profile=doubaoHome(env);
  const data=profile?path.join(profile,'AppData','Local'):win?env.LOCALAPPDATA:process.platform==='darwin'?
    env.HOME && path.join(env.HOME,'Library','Application Support'):
    env.XDG_DATA_HOME || (env.HOME && path.join(env.HOME,'.local','share'));
  return data && path.join(data,'doubao_cli','app','current',win?'doubao.exe':'doubao');
}

// A portable Windows install uses bin/doubao.cmd and a sibling private
// profile. Resolve only this fixed layout. Never parse or execute a .cmd file.
function portableDoubao(file) {
  if(!win || !local(file))return null;
  const dir=path.dirname(file);
  const root=path.basename(file).toLowerCase()==='doubao.cmd' ? path.dirname(dir) :
    path.resolve(dir,'..','..','..','..','..','..');
  const shim=path.join(root,'bin','doubao.cmd'),profile=path.join(root,'profile');
  const exe=doubaoNative({ZUVO_DOUBAO_HOME:profile});
  if(![shim,exe].some(x=>path.relative(x,file)==='') || !fileExists(shim)||!fileExists(exe))return null;
  if(path.relative(shim,canonical(shim)) || path.relative(exe,canonical(exe)))return null;
  const manifest=json(path.join(path.dirname(exe),'manifest.json'));
  if(manifest?.brand!=='doubao'||manifest.entrypoint!=='doubao.exe')return null;
  return {file:exe,args:[],portableProfile:profile};
}

function binDirs(env){
  const dirs=(env.PATH||env.Path||'').split(path.delimiter).map(s=>s.trim().replace(/^"|"$/g,''));
  const home=win?env.USERPROFILE:env.HOME;
  const add=(base,...parts)=>{if(base)dirs.push(path.join(base,...parts));};
  add(env.PNPM_HOME);
  add(env.npm_config_prefix||env.NPM_CONFIG_PREFIX,win?'':'bin');
  add(env.VOLTA_HOME,'bin');
  if(win){
    add(env.APPDATA,'npm');add(env.LOCALAPPDATA,'pnpm');add(env.LOCALAPPDATA,'codebuddy','bin');
    add(env.ProgramFiles,'nodejs');add(env.NVM_SYMLINK);
  }else if(home){
    dirs.push('/usr/local/bin','/usr/bin','/opt/homebrew/bin','/opt/local/bin');
    add(home,'Library','pnpm');add(home,'.local','share','pnpm');add(home,'.npm-global','bin');
    // GUI launches often lack the shell initialization that activates nvm.
    const versions=path.join(env.NVM_DIR||path.join(home,'.nvm'),'versions','node');
    if(local(versions))try{
      const installed=fs.readdirSync(versions).filter(v=>/^v\d+\.\d+\.\d+$/.test(v));
      for(const v of installed.sort((a,b)=>b.localeCompare(a,'en',{numeric:true})).slice(0,8))
        add(versions,v,'bin');
    }catch{/* nvm is optional */}
  }
  for(const sub of ['.local/bin','.codebuddy/bin','.volta/bin','.bun/bin','.yarn/bin'])add(home,sub);
  return [...new Set(dirs.filter(local))];
}

// npm and pnpm can expose several aliases to the same entry. Never evaluate
// the shell shim or invoke an arbitrary unrelated "cbc" solver.
function npmBuddy(dir,strict=false){
  const bases=[path.join(dir,'node_modules'),path.resolve(dir,'..','lib','node_modules')];
  if(path.basename(dir)==='.bin')bases.push(path.dirname(dir));
  for(const sub of ['global/5/node_modules','global/node_modules'])bases.push(path.join(dir,sub));
  for(const base of bases){
    const entry=path.join(base,cliProviders.workbuddy.pkg,'bin','codebuddy');
    if(fileExists(entry) && (!strict||validBuddyPackage(entry)))return nodeScript(entry);
  }
}
function validBuddyPackage(entry){
  const root=path.dirname(path.dirname(entry)), pkg=json(path.join(root,'package.json'));
  return path.basename(path.dirname(entry))==='bin' && path.basename(entry)==='codebuddy' &&
    pkg?.name===cliProviders.workbuddy.pkg && /^(?:\.\/)?bin\/codebuddy$/.test(pkg.bin?.codebuddy) &&
    fileExists(path.join(root,'dist','codebuddy-headless.js'));
}

// Antigravity's "antigravity" shim may open an IDE. Only resolve the CLI.
function agyBinary(file){
  if(!local(file))return;
  const dir=path.dirname(file),name=path.basename(file);
  if(win && /^(?:agy|antigravity)\.cmd$/i.test(name))file=path.join(dir,'agy.exe');
  if(!(win?/^agy\.exe$/i:/^agy$/).test(path.basename(file))||!fileExists(file))return;
  return {file,args:[]};
}

export function findCli(id,env=process.env){
  if(id==='agy'){
    if(env.ZUVO_AGY_EXE)return agyBinary(env.ZUVO_AGY_EXE)||null;
    const home=env.USERPROFILE||env.HOME;
    for(const dir of [...binDirs(env),env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'agy','bin'),
      home && path.join(home,'.agy','bin'),home && path.join(home,'.antigravity','bin')]){
      const found=dir && agyBinary(path.join(dir,win?'agy.exe':'agy'));
      if(found)return found;
    }
    return null;
  }
  if(!isCli(id))return null;
  const custom=override(id,env);
  const native=doubaoNative(env);
  if(custom){
    if(!local(custom))return null;
    if(id==='workbuddy'){
      const embedded=configuredWorkBuddy(custom,env);
      if(embedded)return embedded;
    }
    if(!fileExists(custom))return null;
    if(/\.(?:cmd|bat)$/i.test(custom)){
      if(id==='workbuddy')return npmBuddy(path.dirname(custom))||null;
      return portableDoubao(custom)||(fileExists(native)?{file:native,args:[]}:null);
    }
    // A trusted launch environment can point at a private wrapper. Browser
    // requests have a different, stricter path below.
    if(/\.[cm]?js$/i.test(custom) || (id==='workbuddy' && path.normalize(custom).endsWith(path.join(cliProviders.workbuddy.pkg,'bin','codebuddy'))))
      return nodeScript(custom);
    if(win && !/\.exe$/i.test(custom))return null;
    return {file:custom,args:[]};
  }
  if(id==='doubao' && fileExists(native))return {file:native,args:[]};
  for(const dir of binDirs(env)){
    const names=id==='workbuddy'?aliases.slice(0,2):['doubao'];
    for(const name of names){
      const file=path.join(dir,name+(win?'.exe':''));
      if(!fileExists(file))continue;
      const target=canonical(file);
      if(!win && id==='workbuddy' && target && validBuddyPackage(target))return nodeScript(target);
      return {file,args:[]};
    }
    if(id==='doubao' && win){
      const portable=portableDoubao(path.join(dir,'doubao.cmd'));
      if(portable)return portable;
    }
    if(id!=='workbuddy')continue;
    const shim=aliases.some(alias=>fileExists(path.join(dir,alias+(win?'.cmd':''))));
    const entry=npmBuddy(dir,!shim);
    if(entry)return entry;
    if(win){
      const desktop=desktopWorkBuddy(path.join(dir,'WorkBuddy.exe'),env)||desktopWorkBuddy(path.join(dir,'WorkBuddyAI.exe'),env);
      if(desktop)return desktop;
    }
  }
  return null;
}

// The user-supplied path is transported as data, never interpolated into
// PowerShell. Require a valid vendor signature for a Windows native binary.
const signatures=new Map();
async function signedVendor(file,id,refresh){
  if(!win)return false;
  const key=id+'|'+file;
  const mtime=fs.statSync(file).mtimeMs;
  if(!refresh && signatures.get(key)===mtime)return true;
  const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  // A host started from pwsh can contain a PSModulePath for a different
  // version. Use Windows PowerShell's own built-in Security module.
  const script="$env:PSModulePath=$PSHOME+'\\Modules'; $sig=Get-AuthenticodeSignature -LiteralPath $env:ZUVO_VERIFY_FILE; if($sig.Status -eq 'Valid'){$sig.SignerCertificate.Subject}";
  try {
    const {stdout}=await promisify(execFile)(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
      env:{...process.env,ZUVO_VERIFY_FILE:file},windowsHide:true,encoding:'utf8',timeout:6500,maxBuffer:16384});
    const vendor=id==='workbuddy'?/\bO="?Tencent (?:Technology|Cloud|International)\b/i:/\bO="?(?:Beijing Feishu|Beijing Bytedance|ByteDance|Beijing Doubao)\b/i;
    if(id==='agy'?/\bO="?Google LLC"?\s*,/i.test(stdout):vendor.test(stdout)){
      if(signatures.size>16)signatures.clear();
      signatures.set(key,mtime);return true;
    }
  }catch{}
  return false;
}

async function manualCli(id,raw,env,roots,refresh){
  if(typeof raw!=='string'||raw.length>2048)return invalid();
  const file=raw.trim().replace(/^"([^"]+)"$/,'$1');
  if(!allowedFile(file,roots))return invalid();
  const dir=path.dirname(file),name=path.basename(file).toLowerCase();
  if(id==='agy'){
    const binary=agyBinary(file);
    if(!binary || !allowedFile(binary.file,roots))return invalid();
    if(win)return binary;
    const target=canonical(binary.file);
    const magic=Buffer.alloc(4);
    const fd=fs.openSync(target,'r');
    try{fs.readSync(fd,magic);}finally{fs.closeSync(fd);}
    if(!['7f454c46','cffaedfe','feedfacf','cafebabe','cafebabf'].includes(magic.toString('hex')))return invalid();
    return {...binary,file:target};
  }
  if(id==='workbuddy'){
    const embedded=configuredWorkBuddy(file,env);
    if(embedded){
      if(win && embedded.appPath && !await signedVendor(embedded.appPath,id,refresh))return invalid();
      return embedded;
    }
    if(/^(?:codebuddy(?:-code)?|cbc)\.cmd$/.test(name))return npmBuddy(dir,true)||invalid();
    if(!/^(?:codebuddy(?:-code)?|cbc)(?:\.exe)?$/.test(name))return invalid();
    const target=canonical(file);
    if(path.basename(target)==='codebuddy' && validBuddyPackage(target))return nodeScript(target);
    if(win)return await signedVendor(file,id,refresh)?{file,args:[]}:invalid();
    // Unix native installs use a binary, not an interpreter script.
    const magic=Buffer.alloc(4);
    const fd=fs.openSync(target,'r');
    try {fs.readSync(fd,magic);} finally {fs.closeSync(fd);}
    if(!['7f454c46','cffaedfe','feedfacf','cafebabe','cafebabf'].includes(magic.toString('hex')))return invalid();
    const user=env.HOME;
    if(!user|| ![path.join(user,'.local'),path.join(user,'.codebuddy'),'/usr/local','/opt/homebrew'].some(root=>inside(root,target)))return invalid();
    return {file:target,args:[]};
  }
  if(!/^doubao(?:\.exe|\.cmd)?$/.test(name))return invalid();
  const portable=portableDoubao(file);
  const native=portable?.file || (name==='doubao.cmd'?doubaoNative(env):canonical(file));
  if(!allowedFile(native,roots))return invalid();
  const manifest=json(path.join(path.dirname(native),'manifest.json'));
  if(manifest?.brand!=='doubao' || manifest.entrypoint!==path.basename(native) || !fileExists(path.join(path.dirname(native),'resources','js_app','cli-help.txt')))
    return invalid();
  if(win && !await signedVendor(native,id,refresh))return invalid();
  return {file:native,args:[]};
}

export async function resolveCli(id,{env=process.env,path:chosen,refresh=false,home,projectsDir,projectDir}={}){
  const manual=chosen!==undefined && chosen!=='';
  const roots=[projectsDir,projectDir,...(manual || !override(id,env)?[home]:[])].filter(local).flatMap(dir=>[dir,canonical(dir)].filter(Boolean));
  let found;
  try {
    found=manual?await manualCli(id,chosen,env,roots,refresh):findCli(id,env);
    if(!found && !manual && id==='workbuddy' && !override(id,env))found=await findDesktopWorkBuddy(env,refresh);
    if(!found)return blocked('missing');
    if(!found.file)return found;
    const files=[found.args[0]||found.file,found.appPath,found.env?.ACC_PRODUCT_CONFIG_PATH].filter(Boolean);
    if(found.args.length && (found.desktop || manual || !override(id,env))){
      const entry=canonical(found.args[0]);
      if(!entry || (!found.desktop && !validBuddyPackage(entry)))return invalid();
      files.push(path.join(path.dirname(entry),'..','dist','codebuddy-headless.js'));
    }
    if(files.some(file=>!allowedFile(file,roots)))return invalid();
    if(id==='agy' && win && !await signedVendor(found.file,id,refresh))return invalid();
    // A portable CLI can keep its vendor profile on the same drive. This
    // override is process-local and cannot be supplied by a browser request.
    if(found.portableProfile && !await signedVendor(found.file,id,refresh))return invalid();
    const profile=id==='doubao' && (found.portableProfile || portableDoubao(found.file)?.portableProfile ||
      (doubaoHome(env) && canonical(found.file)===canonical(doubaoNative(env))?doubaoHome(env):null));
    if(profile){
      const temp=path.join(profile,'Temp');
      found={...found,env:{USERPROFILE:profile,HOME:profile,LOCALAPPDATA:path.join(profile,'AppData','Local'),
        APPDATA:path.join(profile,'AppData','Roaming'),TMP:temp,TEMP:temp,TMPDIR:temp}};
    }
    const source=found.desktop?'desktop':manual||override(id,env)?'custom':found.args.length?'npm':
      found.file===doubaoNative(env)?'user':'path';
    return {...found,source};
  } catch {return blocked(manual?'invalid_path':'launch_failed');}
}
