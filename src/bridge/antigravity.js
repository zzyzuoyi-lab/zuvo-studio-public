import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {Acp} from './dsh-acp.js';
import {StudioAcp} from './studio-dsh.js';
import {resolveCli} from './cli-discovery.js';
import {cliEnv} from './cli-agent.js';
import {identifier} from './codex-models.js';
import {RuntimeError} from '../runtime/deck.js';

const failed=code=>Object.assign(Error('Antigravity '+code),{agyReason:code});
const valid=model=>typeof model==='string' && /^gemini[-.][a-z0-9_.-]{1,100}$/i.test(model);
export function agyFailure(e){
  if(e?.agyReason)return e.agyReason;
  if(e?.code==='ENOENT')return 'missing';
  const text=e?.message||'';
  if(/quota|resource.exhausted|429|insufficient credits|额度不足/i.test(text))return 'quota';
  if(e?.code===-32000||/unauth|not signed in|sign in|login|authentication required|401/i.test(text))return 'login';
  if(/timeout|timed out/i.test(text))return 'timeout';
  if(/unsupported|unknown flag|invalid params/i.test(text))return 'version';
  if(/connect|network|dns|ECONN|proxy|unavailable|transport/i.test(text))return 'network';
  return 'unavailable';
}

export function agyCatalog(result){
  const option=id=>result?.configOptions?.find(x=>x.id===id);
  const model=option('model'),level=option('thought_level');
  const efforts=(level?.options||[]).map(o=>identifier(o.value)).filter(Boolean);
  const effort=efforts.includes(level?.currentValue)?level.currentValue:null;
  const items=(model?.options||[]).filter(o=>valid(o.value)).map(o=>({
    model:o.value,name:identifier(o.name)||o.value,efforts,defaultEffort:effort
  }));
  return {items,model:model?.currentValue,effort};
}
async function selectGemini(c,select,requested={}){
  const model=requested.model??c.model;
  if(!valid(model)||!c.items.some(i=>i.model===model))throw failed('account');
  if(model!==c.model)c=await select('model',model);
  if(requested.effort && requested.effort!==c.effort){
    if(!c.items.find(i=>i.model===model)?.efforts.includes(requested.effort))throw failed('version');
    c=await select('thought_level',requested.effort);
  }
  if(c.model!==model||!c.items.some(i=>i.model===model)||(requested.effort && c.effort!==requested.effort))throw failed('account');
  return c;
}

// Return only the available fraction of the Gemini quota. Some login types
// do not report quota. Unknown must never be interpreted as zero or unlimited.
export function agyQuota(raw){
  const groups=raw?.command?.data?.groups;
  if(raw?.status!=='SUCCESS'||!Array.isArray(groups))return null;
  const buckets=groups.filter(g=>/gemini/i.test(g?.name)).flatMap(g=>Array.isArray(g.buckets)?g.buckets:[]);
  const fractions=buckets.map(b=>b?.remaining_fraction).filter(n=>Number.isFinite(n)&&n>=0&&n<=1);
  return fractions.length?Math.min(...fractions):null;
}

function run(file,args,cwd,env,signal,timeout=15000){
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(failed('cancelled'));
    const child=execFile(file,args,{cwd,env,signal,windowsHide:true,timeout,maxBuffer:256*1024},(err,out,diag)=>{
      if(signal.aborted)return reject(failed('cancelled'));
      if(err?.killed)return reject(failed('timeout'));
      if(err)return reject(failed(agyFailure({code:err.code,message:diag+'\n'+out})));
      resolve(out);
    });
    child.stdin?.on('error',()=>{});child.stdin?.end();
  });
}
async function openCli(home,projectsDir,{link,signal,login,progress,path:chosen}){
  const found=await resolveCli('agy',{home,projectsDir,path:link.binary||chosen});
  if(!found.file)throw failed(found.reason||'missing');
  const file=found.file;
  const env=cliEnv('agy',process.env);
  // Never start the agent in a deck directory or pass Studio's environment.
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-agy-'));
  const clean=()=>fs.rm(cwd,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  try{
    const version=(await run(file,['--version'],cwd,env,signal)).match(/\b\d+\.\d+\.\d+\b/)?.[0];
    if(!version)throw failed('version');
    progress('login');
    try{await run(file,['login','--status'],cwd,env,signal);}
    catch(error){
      if(!login || error.agyReason!=='login')throw error;
      progress('signin');
      await run(file,['login'],cwd,env,signal,155000);
      await run(file,['login','--status'],cwd,env,signal);
    }
    if(signal.aborted)throw failed('cancelled');
    progress('start');
    link.binary=file;
    const rpc=new Acp({file,env,cwd,google:true,args:['acp','--stdio','--disable-telemetry','--include-default-customizations=false','--sandbox']});
    rpc.child.once('close',clean);
    rpc.version=version;rpc.catalog=agyCatalog;
    rpc.quota=async()=>agyQuota(JSON.parse(await run(file,['usage','--json'],cwd,env,signal,25000)));
    return rpc;
  }catch(error){await clean();throw error;}
}

export class StudioAntigravity extends StudioAcp {
  constructor(home,info,create,projectsDir){
    super(home,info,create||((dir,options)=>openCli(home,projectsDir,options)),{
      key:'agy',id:'antigravity',name:'Antigravity',route:'google-cli',valid,reason:agyFailure,
      catalog:agyCatalog,use:selectGemini,check:true,
      toolHint:[
        'Use call_mcp_tool with ServerName zuvo and exact ToolName. Only the supplied Studio tools are available. Do not use terminal, task lists, external agents or local files.',
        'Begin with zppt_get_deck. Query only relevant recipes or components. Never enumerate components by category or load the same instructions twice.',
        'Use the current job_id and a valid recipe load_token. For zppt_design_plan, pages and gaps are arrays. Use textRole for typography and register colors in the deck theme before use.',
        'If a call is rejected, check its error and fix the inputs before continuing. Acknowledge feedback IDs with zppt_update_job(acknowledge_feedback:[...],status:"running") before editing. Avoid duplicate full-deck reads and unused tools.'
      ].join(' ')
    });
  }
  async diagnose(project,action){
    const s=project.agy;
    if(!s||s.closed||s.phase!=='ready')throw new RuntimeError('INVALID','请先连接 Antigravity 并等待空闲。');
    if(action==='check-tools')await s.utilityTurn();
    else{
      try{s.metrics.quota=await s.rpc.quota();}
      catch{s.metrics.quota=null;}
      if(!s.closed)project.emit('agy-session');
    }
    return this.state(project);
  }
}
