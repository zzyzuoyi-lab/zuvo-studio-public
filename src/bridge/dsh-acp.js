import { PACKAGE_VERSION } from '../identity.js';
// ACP v1 over stdio. DSH owns login, provider discovery, and inference.
// No preferences, plugins or MCP rows are installed into the user's profile.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { identifier } from './codex-models.js';

export const DSH = 'deepseek-harness';
const accountProvider = 'deepseek-account';
const defaultModel = 'deepseek-flash';
const accountDefault = JSON.stringify([accountProvider, defaultModel]);

// ACP identifiers are JSON tuples. Neither a friendly name nor a provider
// group alone proves which credentials the next request will use.
export function isAccountModel(value) {
  if (!identifier(value)) return false;
  try {
    const pair = JSON.parse(value);
    return Array.isArray(pair) && pair.length===2 && pair[0]===accountProvider &&
      typeof pair[1]==='string' && !!pair[1].trim() && JSON.stringify(pair)===value;
  } catch { return false; }
}

function accountModels(c) {
  const items = c.items.filter(i=>isAccountModel(i.model) && (!i.provider || i.provider===accountProvider));
  // Harness echoes an unlisted configured model with its raw id as its
  // label if the account is signed out or discovery failed.
  return items.filter(i=>i.name!==JSON.parse(i.model)[1]);
}
const unavailable = () => Object.assign(Error('No verified DeepSeek desktop account model'), {code:'DSH_ACCOUNT'});

// The first session, option preview, new turns and template analysis must
// each verify the model selected by their own ACP session before prompting.
export async function useAccount(c, select, requested = {}) {
  const items = accountModels(c);
  const model = requested.model ?? (items.some(i=>i.model===c.model) ? c.model : accountDefault);
  if (!items.some(i=>i.model===model)) throw unavailable();
  if (c.model!==model) c=await select('model',model);
  const active = config => config.model===model && accountModels(config).find(i=>i.model===model);
  const current = active(c);
  if (!current) throw unavailable();
  if (requested.effort != null && requested.effort!==c.effort) {
    if (!current.efforts.includes(requested.effort)) throw Error('unsupported effort');
    c=await select('reasoning_effort',requested.effort);
  }
  if (!active(c)) throw unavailable();
  if (requested.effort!=null && requested.effort!==c.effort) throw Error('setting not accepted');
  return {...c,items:accountModels(c)};
}

export async function findHarness(env = process.env) {
  const desktop = file => {
    if (!file || !path.isAbsolute(file) || !fs.existsSync(file)) return;
    const root = path.dirname(file);
    const entry = path.join(root,'resources','app.asar','dsh','node_modules','@deepseek-ai','dsh-desktop-host','lib','cli.js');
    if (!fs.existsSync(path.join(root,'resources','app.asar'))) return;
    return {file,args:['--expose-internals',entry],desktop:true};
  };
  if (env.ZUVO_DSH_EXE) {
    const file = env.ZUVO_DSH_EXE;
    if (!path.isAbsolute(file) || !fs.existsSync(file)) return null;
    return /DeepSeek Harness\.exe$/i.test(file) ? desktop(file) : {file,args:[]};
  }
  for (const dir of (env.PATH||'').split(path.delimiter)) {
    const root=dir.replace(/^"|"$/g,'');
    if (!path.isAbsolute(root)) continue;
    const file=path.join(root,process.platform==='win32'?'dsh.exe':'dsh');
    if (fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return {file,args:[]};
    if (process.platform!=='win32') continue;
    const fromShim=desktop(path.resolve(root,'../../../../DeepSeek Harness.exe'));
    if (fs.existsSync(path.join(root,'dsh.cmd')) && fromShim) return fromShim;
    const pkg=path.join(root,'node_modules','@deepseek-ai','dsh');
    try {
      const {bin}=JSON.parse(fs.readFileSync(path.join(pkg,'package.json'),'utf8'));
      const entry=path.resolve(pkg,typeof bin==='string'?bin:bin.dsh);
      if (entry.startsWith(pkg+path.sep) && fs.existsSync(entry)) return {file:process.execPath,args:[entry]};
    } catch {}
  }
  if (process.platform==='win32') {
    const folders=[env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs'),env.ProgramFiles,env['ProgramFiles(x86)']];
    // Custom installations are discoverable without changing PATH.
    const ps=path.join(env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    try {
      const script="[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path; Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq 'DeepSeek Harness' | ForEach-Object { if ($_.InstallLocation) { Join-Path $_.InstallLocation 'DeepSeek Harness.exe' } }; exit 0";
      const {stdout:names}=await promisify(execFile)(ps,['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,encoding:'utf8',timeout:4500,stdio:['ignore','pipe','ignore']});
      for(const name of names.split(/\r?\n/)){
        const found=desktop(name.trim());
        if(found)return found;
      }
    }catch{}
    for(const dir of folders.filter(Boolean)){
      const found=desktop(path.join(dir,'DeepSeek Harness','DeepSeek Harness.exe'));
      if(found)return found;
    }
  }
  return null;
}

export function catalog(configOptions) {
  const current=configOptions?.find(o=>o.id==='model');
  const effort=configOptions?.find(o=>o.id==='reasoning_effort');
  const options=(o)=> (o?.options||[]).flatMap(x=>x.options||[x]).filter(x=>identifier(x.value));
  const model=identifier(current?.currentValue);
  const items=options(current).map(e=>({
    model:e.value,name:identifier(e.name)||e.value,provider:current.options.find(g=>g.options?.includes(e))?.group || '',
    efforts:e.value===model?options(effort).map(x=>x.value):[],
    defaultEffort:e.value===model?identifier(effort?.currentValue):null
  }));
  return {model,effort:identifier(effort?.currentValue),items};
}

export function harnessOptions(dir, executable, env=process.env) {
  const home=env.DSH_HOME || path.join(os.homedir(),'.dsh');
  const root=path.join(dir,'harness'), workspace=path.join(dir,'work');
  fs.mkdirSync(root,{recursive:true}); fs.mkdirSync(workspace,{recursive:true});
  const entry=path.join(dir,'studio.patch.yml');
  const disable=['tool-bash','tool-pwsh','tool-fs','tool-fs-search','tool-jobs','tool-working-directory','tool-skill','tool-subagent','tool-subagent-control','tool-subagent-fork','tool-workflow','tool-web','tool-goal','tool-todo','agent-instructions','skill-filesystem','session-telemetry-otel','session-log-deepseek','session-title-llm'];
  // Keep personal ACP providers out of the embedded Studio process. The
  // standalone Harness and Studio's separate API Key panel keep their settings.
  const patches=[...disable,'llm-deepseek','llm-pi-ai'].map(id=>({id,disabled:true}));
  for (const id of ['acp','agent-default-model'])
    patches.push({id,config:{provider:accountProvider,model:defaultModel}});
  const credentials=path.join(home,'.credentials.yaml');
  if(fs.existsSync(credentials))patches.push({id:'credentials',config:{path:credentials}});
  fs.writeFileSync(entry,JSON.stringify(patches),{mode:0o600});
  const args=[...executable.args,'--profile','acp'];
  args.push('--patch',entry);
  const childEnv={...env,DSH_HOME:root,DSH_AGENTS_HOME:path.join(root,'agents')};
  for (const k of Object.keys(childEnv))
    if (/^DEEPSEEK_(?:API_KEY|BASE_URL)$/i.test(k)) delete childEnv[k];
  if (executable.desktop) childEnv.ELECTRON_RUN_AS_NODE='1';
  return {file:executable.file,args,env:childEnv,cwd:workspace};
}

// Antigravity exposes a generic tool dispatcher. Its display title alone
// cannot grant permission. Match both ACP events to the injected MCP server.
function googleCall(call) {
  const data=call?.rawInput;
  if(call?.name!=='call_mcp_tool' || data?.ServerName!=='zuvo' || !/^zppt_[a-z0-9_]+$/.test(data?.ToolName))return;
  if(call.args && (call.args.ServerName!==data.ServerName || call.args.ToolName!==data.ToolName))return;
  return 'mcp__zuvo__'+data.ToolName;
}

export class Acp extends EventEmitter {
  constructor(options) {
    super();
    const {file,args,env,cwd}=options;
    this.cwd=cwd; this.pending=new Map(); this.seq=0;
    const child=this.child=spawn(file,args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
    child.stderr.resume();
    const end=error=>{
      if(this.ended)return;
      this.ended=true;
      for(const request of this.pending.values())request.reject(error);
      this.pending.clear();this.emit('closed',error);
    };
    child.once('error',end);child.stdin.on('error',end);
    child.once('exit',()=>end(Error('DSH process exited')));
    createInterface({input:child.stdout}).on('line',line=>{
      if(!line.trim()||this.ended)return;
      let msg;
      try{msg=JSON.parse(line)}catch{end(Error('unsupported ACP output'));this.close();return}
      if(msg.method){
        if(msg.id!==undefined) {
          if(msg.method==='session/request_permission'){
            // Authorize only a tool call already identified as a scoped Studio tool.
            const tool=this.calls?.get(msg.params?.toolCall?.toolCallId);
            const allow=msg.params?.options?.find(o=>o.kind==='allow_once');
            const yes=msg.params?.sessionId===this.sessionId&&allow&&this.allowed?.has(tool)&&
              (!options.google || (googleCall(msg.params.toolCall)===tool && this.authorize?.(msg.params.toolCall.rawInput.ToolName)));
            if(options.google)this.calls?.delete(msg.params?.toolCall?.toolCallId);
            // For unrelated tools reject just that request. Cancelling the
            // permission RPC ends the entire turn on Antigravity.
            const choice=yes?allow:options.google && msg.params?.options?.find(o=>o.kind==='reject_once');
            if(options.google && !yes)this.emit('denied');
            const outcome=choice?{outcome:'selected',optionId:choice.optionId}:{outcome:'cancelled'};
            this.send({id:msg.id,result:{outcome}});
          }else this.send({id:msg.id,error:{code:-32601,message:'Unsupported client method'}});
        } else if(msg.method==='session/update'&&msg.params?.sessionId===this.sessionId){
          const u=msg.params.update;
          if(u?.sessionUpdate==='tool_call'&&this.calls&&u.toolCallId)this.calls.set(u.toolCallId,options.google?googleCall(u):u.title);
          if(u)this.emit('update',u);
        }
        return;
      }
      const req=this.pending.get(msg.id); if(!req)return;
      if(msg.error)req.reject(Object.assign(Error(msg.error.message||'DSH failed'),{code:msg.error.code}));
      else req.resolve(msg.result);
    });
  }
  send(msg){if(!this.ended&&this.child.stdin.writable)this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')}
  async request(method,params,timeout=25000){
    if(this.ended)throw Error('DSH closed');
    const id=++this.seq;
    let timer;
    try{
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('DSH timed out')),timeout);
        this.pending.set(id,{resolve,reject});this.send({id,method,params});
      });
    }finally{clearTimeout(timer);this.pending.delete(id)}
  }
  async init(){
    const result=await this.request('initialize',{protocolVersion:1,clientInfo:{name:'zuvo-studio',version:PACKAGE_VERSION},clientCapabilities:{}});
    if(result?.protocolVersion!==1||!result.agentCapabilities?.mcpCapabilities?.http)throw Error('unsupported ACP version');
  }
  async open(server=null,tools=[]){
    const result=await this.request('session/new',{cwd:this.cwd,mcpServers:server?[server]:[]});
    this.sessionId=result.sessionId;
    this.allowed=new Set(tools.map(t=>'mcp__zuvo__'+t.name));this.calls=new Map();
    if(!this.sessionId)throw Error('unsupported session');
    return this.catalog ? this.catalog(result) : catalog(result.configOptions);
  }
  async select(configId,value){
    const res=await this.request('session/set_config_option',{sessionId:this.sessionId,configId,value});
    return this.catalog ? this.catalog(res) : catalog(res.configOptions);
  }
  prompt(text,timeout=15*60*1000){
    this.calls.clear();
    return this.request('session/prompt',{sessionId:this.sessionId,prompt:[{type:'text',text}]},timeout);
  }
  cancel(){this.send({method:'session/cancel',params:{sessionId:this.sessionId}})}
  async release(){
    if(this.sessionId&&!this.ended) await this.request('session/close',{sessionId:this.sessionId},3000).catch(()=>{});
    this.sessionId=null;
  }
  close(){
    this.child.stdin.end();
    setTimeout(()=>{if(this.child.exitCode===null)this.child.kill()},1800).unref();
  }
}
