import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {doubaoAuthStatus} from './doubao-status.js';

// No raw output, usernames, account IDs, filenames or login details cross the
// API boundary. A successful probe confirms CLI compatibility, not billing.
export function cliStatus(id,found){
  const state={installed:!!found?.file,verified:false,auth:'unknown',
    product:id==='workbuddy'?'CodeBuddy':'Doubao',...found?.desktop};
  if(found?.source)state.source=found.source;
  if(found?.reason)state.reason=found.reason;
  return state;
}

function readOnly(found,args,env,cwd,signal,timeout) {
  return new Promise(resolve=>{
    const child=execFile(found.file,[...found.args,...args],{
      cwd,env,windowsHide:true,encoding:'utf8',signal,timeout,maxBuffer:256*1024,killSignal:'SIGKILL',
    },(error,out,err)=>resolve({code:error?.code??0,timeout:!!error?.killed,text:out+'\n'+err}));
    child.stdin?.on('error',()=>{});
    child.stdin?.end();
  });
}
const required={
  doubao:['-p','--output-format','--permission-mode','ask_always'],
  workbuddy:['--print','--output-format','--permission-mode','--tools','--strict-mcp-config',
    '--setting-sources','--no-session-persistence','--max-turns'],
};
export async function probeCli(id,found,env,signal,timeout=12000){
  const state=cliStatus(id,found);
  if(!state.installed)return state;
  let cwd;
  const failed=reason=>({...state,reason});
  try{
    cwd=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-probe-'));
    // Some CLI versions create logs and caches even on --help. Run version
    // and help in a disposable profile, with no account or active project.
    const profile={...env,HOME:cwd,USERPROFILE:cwd,LOCALAPPDATA:path.join(cwd,'AppData','Local'),
      APPDATA:path.join(cwd,'AppData','Roaming'),XDG_DATA_HOME:path.join(cwd,'data'),XDG_CONFIG_HOME:path.join(cwd,'config'),
      XDG_CACHE_HOME:path.join(cwd,'cache'),TEMP:cwd,TMP:cwd,TMPDIR:cwd};
    for(const dir of [profile.LOCALAPPDATA,profile.APPDATA])fs.mkdirSync(dir,{recursive:true});
    if(id==='workbuddy'){
      const folder=path.join(cwd,found.env?.WORKBUDDY_DATA_FOLDER_NAME||'.codebuddy');
      profile.WORKBUDDY_CONFIG_DIR=profile.CODEBUDDY_CONFIG_DIR=folder;
      profile.CODEBUDDY_DISABLE_COMPILE_CACHE='1';
    }
    const version=await readOnly(found,['--version'],profile,cwd,signal,timeout);
    if(version.timeout)return failed('timeout');
    if(version.code!==0)return failed('launch_failed');
    state.cliVersion=version.text.match(/\b(?:v)?(\d+\.\d+(?:\.\d+){0,2})\b/)?.[1];
    const help=await readOnly(found,['--help'],profile,cwd,signal,timeout);
    if(help.timeout)return failed('timeout');
    if(help.code!==0)return failed('launch_failed');
    if(!required[id].every(flag=>help.text.includes(flag)))return failed('unsupported');
    state.verified=true;
    // An explicit connection checks the vendor session without submitting a
    // model prompt. Passive auto-discovery only reads installation metadata.
    if(id==='doubao' && /\bauth status\b/.test(help.text)){
      // Its shared service may outlive this read-only command and keep its
      // working directory open. Never hand that service the disposable home.
      const auth=await readOnly(found,['auth','status',...(/auth status[^\n]*--verify/.test(help.text)?['--verify']:[])],env,os.tmpdir(),signal,timeout);
      if(auth.timeout)return failed('timeout');
      state.auth=doubaoAuthStatus(auth.code,auth.text);
      if(state.auth==='signed_out')state.reason='login';
      else if(state.auth==='unknown')state.reason=auth.code===7?'login_busy':
        /ECONNRESET|ERR_CONNECTION|网络|连接失败|net_error\s*=\s*-[1-9]/i.test(auth.text)?'login_network':'auth_unknown';
    }
    return state;
  }catch{return failed('launch_failed');}
  finally {if(cwd)try {await fs.promises.rm(cwd,{recursive:true,force:true,maxRetries:4});}catch{/* A vendor may briefly hold a cache file. */}}
}
