// One-turn writers. Only stdin carries the user's scoped request.
// A CLI can suggest operations. It never receives a Studio token or project path.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {RuntimeError} from '../runtime/deck.js';
import {systemHttpsProxy} from '../assets/library-fetch.js';
import {cliProviders,isCli} from '../../studio/cli.js';
import {resolveCli} from './cli-discovery.js';
import {workBuddyAuth} from './cli-login.js';
import {cliStatus,probeCli} from './cli-probe.js';
export {findCli} from './cli-discovery.js';

const invalid = (message,details) => new RuntimeError('INVALID',message,details);

// Preserve the CLI's own logged-in profile. Do not inherit API keys, proxy
// credentials, Node injection flags, Studio settings or workspace variables.
const safeEnv = env => Object.fromEntries(Object.entries(env).filter(([k])=>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|PROCESSOR_ARCHITECTURE|HOMEDRIVE|HOMEPATH|USERPROFILE|USERNAME|USER|HOME|LOCALAPPDATA|APPDATA|XDG_(?:DATA|CONFIG|CACHE)_HOME|TEMP|TMP|TMPDIR|LANG|LC_ALL|LC_CTYPE)$/i.test(k)));

// Reuse the user's configured HTTP(S) proxy in CLI subprocesses only. Never
// forward credentials embedded in a proxy URL or proxy local OAuth callbacks.
export function cliEnv(id,env,extra){
  const result={...safeEnv(env),...extra};
  if(!['workbuddy','agy'].includes(id))return result;
  const configured=env.HTTPS_PROXY||env.https_proxy||env.HTTP_PROXY||env.http_proxy||
    (env===process.env && process.platform==='win32' ? systemHttpsProxy() : '');
  if(configured)try{
    const url=new URL(configured);
    if(/^https?:$/.test(url.protocol)&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/'){
      result.HTTPS_PROXY=result.HTTP_PROXY=url.origin;
      result.NO_PROXY=[env.NO_PROXY||env.no_proxy,'localhost,127.0.0.1,::1'].filter(Boolean).join(',');
    }
  }catch{}
  return result;
}

const failure = (detail,desktop) => {
  if(/ECONNRESET|socket hang up|connection (?:was )?reset|连接被重置/i.test(detail))
    return invalid('网络连接被重置（ECONNRESET）。请检查网络或代理，再重新发送。',{cliReason:'network'});
  if(/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|ECONNREFUSED|ERR_CONNECTION|network error|fetch failed|网络连接失败/i.test(detail))
    return invalid('无法连接模型服务。请检查网络或代理，再重新发送。',{cliReason:'network'});
  if (/login|log in|sign[ -]?in|not authenticated|auth(?:entication)?[_ -](?:failed|required)|unauthorized|登录|登陆|未认证|401/i.test(detail)){
    const denied=/\b401\b/.test(detail);
    const info={cliReason:'login',...(denied?{providerStatus:401}:{})};
    return invalid(denied?'CLI 登录已失效（401）。请点「登录 CLI」重新授权，文稿和要求已保留。':'请点「登录 CLI」完成授权后重新发送。',info);
  }
  if (desktop && /MODULE_NOT_FOUND|Cannot find module|missing dependency/i.test(detail))
    return invalid('WorkBuddy 桌面版的 CLI 文件不完整，请修复安装或使用独立版 codebuddy。');
  if (/quota|billing|余额|额度|429|rate limit/i.test(detail))
    return invalid('请检查所选 CLI 账号的额度或请求频率。',{cliReason:'quota'});
  if (/unknown option|unsupported|invalid argument|unrecognized|未知选项|参数错误/i.test(detail))
    return invalid('当前 CLI 不支持所需的安全参数，请更新后重试。');
  return invalid('CLI 请求失败，请检查终端登录状态、版本和网络。');
};
function extract(stdout,stderr,code,desktop,chat){
  // WorkBuddy can exit 0 with the only diagnostic (e.g. HTTP 401) on stderr.
  if(code!==0||!stdout.trim())throw failure(stderr+'\n'+stdout,desktop);
  let envelope,plan;
  try {envelope=JSON.parse(stdout.trim());} catch {
    // Some Windows launchers also print a non-JSON startup notice. Only
    // accept a single well-formed final result, never an intermediate event.
    const lines=stdout.trim().split(/\r?\n/).filter(line=>line.trim().startsWith('{'));
    if(lines.length===1)try{envelope=JSON.parse(lines[0]);}catch{}
    if(!envelope){
      if(/\b(?:401|429)\b|unauthorized|login required|未登录|ECONNRESET|network error|connection reset/i.test(stderr))throw failure(stderr,desktop);
      throw invalid('CLI 未返回有效的 JSON 提案，请重试。');
    }
  }
  // CodeBuddy can return its complete event log even with --output-format
  // json. Never treat an echoed prompt or an intermediate tool call as an edit.
  if(Array.isArray(envelope)){
    const result=envelope.at(-1);
    if(result?.type!=='result'||envelope.filter(e=>e?.type==='result').length!==1)
      throw invalid('CLI 未返回有效的 JSON 提案，请重试。');
    if(envelope.some(e=>e?.permission_denials?.length))
      throw invalid('CLI 请求了额外权限，操作已拒绝。请只描述要修改的内容。');
    envelope=result;
  }
  if (envelope?.permission_denials?.length)
    throw invalid('CLI 请求了额外权限，操作已拒绝。请只描述要修改的内容。');
  if (envelope?.is_error || envelope?.error || (typeof envelope?.subtype==='string' && envelope.subtype.startsWith('error')))
    throw failure(stderr+'\n'+JSON.stringify(envelope),desktop);
  // Doubao returns result.{type:"text",content:...}, CodeBuddy returns result as a string.
  const answer=envelope?.structured_output ?? envelope?.result?.content ?? envelope?.result ?? envelope;
  if(chat){
    // Only display the final assistant answer, never progress, reasoning,
    // an echoed instruction, permission messages or a command transcript.
    let reply=typeof answer==='string'?answer:answer?.text;
    if(Array.isArray(answer))reply=answer.filter(x=>x?.type==='text'&&typeof x.text==='string').map(x=>x.text).join('\n');
    if(typeof reply!=='string'||!reply.trim())throw invalid('CLI 没有返回可显示的回复，请重新发送。');
    return {reply:reply.trim().slice(0,12000)};
  }
  try {plan=typeof answer==='string'?JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,'')):answer;}
  catch { /* Do not forward raw output or CLI logs to the browser. */ }
  if (!Array.isArray(plan?.ops) || typeof plan.summary!=='string')
    throw invalid('CLI 未返回有效的 JSON 提案，请重试。');
  return {summary:plan.summary.slice(0,500),ops:plan.ops};
}

function invoke(executable,args,env,cwd,prompt,signal,timeout,chat){
  return new Promise((resolve,reject)=>{
    const child=spawn(executable.file,[...executable.args,...args],{
      env,cwd,windowsHide:true,stdio:['pipe','pipe','pipe'],shell:false,
    });
    let problem,bytes=0,stdout='',stderr='';
    const stop = message => {
      if (problem)return;
      problem=invalid(message);
      if(child.exitCode===null && child.pid)child.kill('SIGKILL');
      // A long-lived vendor service may hold copies of inherited pipe handles.
      // Closing our end also bounds the wait for "close" in that case.
      child.stdin.destroy();child.stdout.destroy();child.stderr.destroy();
    };
    const cancel=()=>stop('已取消');
    const timer=setTimeout(()=>stop('CLI 响应超时，请稍后重试或缩小编辑范围。'),timeout);
    signal?.addEventListener('abort',cancel,{once:true});
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      if((bytes+=Buffer.byteLength(chunk))>2*1024*1024)stop('CLI 输出过大，请缩小编辑范围。');
      else stdout+=chunk;
    });
    child.stderr.setEncoding('utf8').on('data',chunk=>{stderr=(stderr+chunk).slice(-8192);});
    child.once('error',()=>stop('无法启动 CLI，请检查安装位置和执行权限。'));
    // A program can exit before consuming the pipe (e.g. login required).
    child.stdin.on('error',()=>{});
    child.once('close',code=>{
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
      if(problem)return reject(problem);
      try {resolve(extract(stdout,stderr,code,executable.desktop,chat));} catch(error){reject(error);}
    });
    if(signal?.aborted)cancel();
    else child.stdin.end(prompt,'utf8');
  });
}

export function cliWriter(id,options={}){
  if(!isCli(id))throw invalid('请选择受支持的 CLI。');
  const {env=process.env,timeout=180000,token}=options;
  // Defer discovery until needed. Discard/apply cannot launch or probe a CLI.
  let discovery;
  const resolve=()=>discovery??=resolveCli(id,options);
  return {
    id, name:cliProviders[id].name,
    get status(){return resolve().then(found=>cliStatus(id,found));},
    async probe(signal){
      const found=await resolve();
      return probeCli(id,found,{...safeEnv(env),...found.env},signal,Math.min(timeout,12000));
    },
    async connect(signal,login=false,method,onQr,onVerifying){
      const found=await resolve();
      const profile=cliEnv(id,env,found.env);
      const status=await probeCli(id,found,profile,signal,Math.min(timeout,12000));
      if(!status.verified||signal.aborted)return status;
      if(id==='workbuddy')return workBuddyAuth(found,profile,status,{signal,login,method});
      if(status.auth==='signed_in' || (status.reason && status.reason!=='login'))return status;
      if(login && onQr) {
        const {doubaoLogin}=await import('./doubao-login.js');
        return doubaoLogin(found,profile,status,{signal,onQr,onVerifying});
      }
      return status;
    },
    async request(messages,signal,{chat=false}={}){
      const executable=await resolve();
      if(executable.reason==='invalid_path')throw invalid('请选择工作区以外的官方 CLI 安装路径。');
      if(executable.reason==='incomplete')throw invalid('WorkBuddy 桌面版的 CLI 文件不完整，请修复安装或使用独立版 codebuddy。');
      if(!executable.file)throw invalid('未找到所选 CLI，请查看安装说明。');
      if(signal?.aborted)throw invalid('已取消');
      const args=id==='doubao'
        ? ['-p','-','--output-format','json','--permission-mode','ask_always']
        : ['-p','--output-format','json','--tools','','--strict-mcp-config','--setting-sources','none',
           '--permission-mode','default','--no-session-persistence','--max-turns','1'];
      const prompt=chat?[
        'You are a presentation assistant in Zuvo Studio. Reply briefly in the same language as the user.',
        'This is a plain conversation without access to a presentation. Do not edit slides or return JSON.',
        'Never use tools, take actions, read files or access the network. Answer just the message below.',
        messages[0].content,
      ].join('\n\n'):[
        'Write a slide proposal as JSON only: {"summary":"...","ops":[...]}. Never use tools, read files, run commands or browse.',
        'The editing protocol below describes JSON data only. Do not call propose_edits or any other tool.',
        ...messages.map(m=>m.role.toUpperCase()+'\n'+m.content),
        'Return a single JSON object, without markdown or commentary.',
      ].join('\n\n');
      if(token && prompt.includes(token))throw invalid('所选内容包含 Studio 凭据，已取消发送。');
      let cwd;
      try {
        cwd=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-writer-'));
        return await invoke(executable,args,cliEnv(id,env,executable.env),cwd,prompt,signal,timeout,chat);
      } catch(error) {
        if(error instanceof RuntimeError)throw error;
        throw invalid('无法启动 CLI，请检查安装位置和执行权限。');
      } finally {
        // A vendor's background service may hold the cwd after its main
        // process exits. Do not replace the actual result with a cleanup error.
        if(cwd){
          const clean=()=>fs.promises.rm(cwd,{recursive:true,force:true,maxRetries:3,retryDelay:100});
          try{await clean();}catch{
            const retry=setTimeout(()=>clean().catch(()=>console.warn('CLI 临时目录仍被占用。')),15000);
            retry.unref();
          }
        }
      }
    },
  };
}
