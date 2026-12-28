import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Acp} from './dsh-acp.js';
import {PACKAGE_VERSION} from '../identity.js';

export async function workBuddyAuth(found,env,state,{signal,login=false,method}){
  const cwd=await fs.promises.mkdtemp(path.join(os.tmpdir(),'zuvo-connect-'));
  let rpc;
  const stop=()=>{if(rpc?.child.exitCode===null)rpc.child.kill();};
  const denied=()=>({...state,auth:'signed_out',reason:'login'});
  try{
    if(signal.aborted)return {...state,reason:'cancelled'};
    rpc=new Acp({file:found.file,args:[...found.args,'--acp','--tools','','--strict-mcp-config',
      '--setting-sources','none','--no-session-persistence'],env,cwd});
    signal.addEventListener('abort',stop,{once:true});
    const info=await rpc.request('initialize',{protocolVersion:1,clientCapabilities:{},
      clientInfo:{name:'zuvo-studio',version:PACKAGE_VERSION}},15000);
    if(info?.protocolVersion!==1)return {...state,reason:'unsupported'};
    if(login){
      // The CLI owns the browser redirect, OAuth callback and credential storage.
      const ids=(info.authMethods||[]).filter(item=>!item.type||item.type==='agent').map(item=>item.id);
      const auth=method||'internal';
      if(!['internal','external'].includes(auth)||!ids.includes(auth))return {...state,reason:'unsupported'};
      await rpc.request('authenticate',{methodId:auth},180000);
    }
    // No session/prompt. Discard account metadata and leave only a boolean.
    const session=await rpc.request('session/new',{cwd,mcpServers:[]},20000);
    if(!session?.sessionId)return denied();
    rpc.sessionId=session.sessionId;
    return {...state,auth:login?'signed_in':'session'};
  }catch(error){
    if(signal.aborted)return {...state,reason:'cancelled'};
    if(error?.code===-32000||/auth.*required|401|login required/i.test(error.message))return denied();
    return {...state,reason:/timed out/i.test(error.message)?'timeout':login?'login_failed':'launch_failed'};
  }finally{
    signal.removeEventListener('abort',stop);
    if(rpc){
      const exit=rpc.child.exitCode===null && rpc.child.signalCode===null?
        new Promise(resolve=>rpc.child.once('close',resolve)):Promise.resolve();
      await rpc.release();rpc.close();
      await Promise.race([exit,new Promise(resolve=>setTimeout(resolve,2200).unref())]);
    }
    await fs.promises.rm(cwd,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
