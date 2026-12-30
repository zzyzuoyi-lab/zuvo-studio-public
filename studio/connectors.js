import {S,$,$$,esc,api,TOKEN,invalidate,openSheet,toast} from './core.js';
import {cliProviders,isCli} from './cli.js';
import {bindPathPicker} from './picker.js';
import {translate} from './locale.js';

const glyphs={
  agy:'<path d="M2 19C8 19 7 5 12 5s4 14 10 14M8 17c3-1 5-1 8 0"/><path d="m18 2 .8 2.2L21 5l-2.2.8L18 8l-.8-2.2L15 5l2.2-.8Z" fill="currentColor" stroke="none"/>',
  codex:'<path d="m6 7 5 5-5 5m7 0h5"/><rect x="2" y="3.5" width="20" height="17" rx="5"/>',
  dsh:'<path d="M3 9c3-4 6-2 9 1 1 1 3 3 5 2 0-3 2-5 5-5l-2 4 1 2-3 1c-1 4-4 5-7 5-5 0-8-4-9-8m4 0h.5"/><path d="M8 13c2 3 4 3 6 2"/>',
  api:'<path d="M15 10a5.5 5.5 0 1 0-2 3l-4 4H6v3H3v-4l7-7"/><circle cx="17" cy="7" r="1"/>',
  doubao:'<path d="M5 18c-5-6-2-14 6-14 6 0 10 3 10 8s-4 8-10 8l-3-.5L4 21z"/><path d="M9 10v1m6-1v1m-5 3q2 2 4 0"/>',
  workbuddy:'<path d="M2 6.5 5.7 17a2 2 0 0 0 3.8 0L12 9l2.5 8a2 2 0 0 0 3.8 0L22 6.5"/><path d="M12 3v1"/>',
};
export function bindConnectors(){
  for(const b of $$('#agentChoice button')){
    b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+glyphs[b.dataset.provider]+'</svg>');
    b.setAttribute('aria-label',b.title||b.textContent);
  }
  $('#agentChoice').addEventListener('keydown',e=>{
    if (!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
    const list=$$('#agentChoice button:not(:disabled)');
    if(!list.length)return;
    e.preventDefault();e.stopPropagation();
    const i=e.key==='Home'?0:e.key==='End'?list.length-1:(list.indexOf(document.activeElement)+(e.key==='ArrowRight'?1:-1)+list.length)%list.length;
    list[i].focus();
  });
}
const key=id=>'zuvo.cli.'+id+'.path';
function savedPath(id){
  try{return localStorage.getItem(key(id))||'';}catch{return '';}
}
function savePath(id,value){
  try{if(value)localStorage.setItem(key(id),value);else localStorage.removeItem(key(id));}
  catch{toast('本机无法记住安装路径。',{kind:'err'});}
}
export function cliPost(provider,project,body,signal){
  const endpoint=project?'/projects/'+encodeURIComponent(project)+'/cli-agent':'/cli-agent/status';
  return api(endpoint,{method:'POST',headers:{'x-zppt-client':'studio'},
    body:JSON.stringify({provider,path:savedPath(provider)||undefined,...body}),signal});
}
function stateFrom(info){
  const error=info.reason||(!info.installed?'missing':info.auth==='signed_out'?'login':'');
  return {...info,phase:error?'error':'ready',error};
}
const reasons={
  auth_unknown:'无法确认登录状态',network:'网络中断',request_failed:'请求失败',
  login_network:'登录连接中断',login_busy:'已有登录正在进行',qr_timeout:'二维码获取超时',login_unconfirmed:'账号尚未确认登录',
  missing:'未找到命令',incomplete:'安装文件不完整',invalid_path:'请检查安装路径',unsupported:'请更新 CLI',
  login_failed:'登录未完成，请重试',cancelled:'已取消',timeout:'检测超时，请重试',launch_failed:'命令无法启动',login:'请先登录',failed:'检测失败',
};
// Preserve the provider's actual rejection until the user tests or reconnects.
export function cliRejected(previous,error){
  if(error?.info?.cliReason!=='login')return null;
  return {...previous,installed:true,phase:'error',connected:false,auth:'signed_out',error:'login',
    providerStatus:error.info.providerStatus===401?401:undefined};
}
export function cliLabel(s){
  if(s.phase==='error'&&s.error==='login'&&s.providerStatus===401)return '需要重新登录（401）';
  if(s.phase==='working')return s.step==='chat'?'正在回复':'正在准备修改';
  if(s.phase==='authorizing')return '等待登录';
  if(s.phase==='error')return reasons[s.error]||'检测失败';
  if(s.phase!=='ready')return '正在检测命令';
  if(s.connected)return '连接已验证';
  if(s.auth==='signed_in')return '已登录';
  if(s.auth==='session')return 'CLI 已连接，等待首次回复';
  return s.verified?'命令可用，登录待确认':'已找到命令';
}
export async function checkCli(id,{probe=false,refresh=false}={}){
  const checking={phase:'checking'},project=S.projectId;
  S.sessions[id]=checking;
  invalidate('route','top');
  let result;
  try{
    result=stateFrom(await cliPost(id,project,{action:probe?'connect':'status',interactive:probe,refresh}));
  }catch{result={phase:'error',error:'failed'};}
  if(project!==S.projectId||S.sessions[id]!==checking)return;
  S.sessions[id]=result;
  invalidate('route','top','composer','feed');
  return result;
}
export function discoverCli(){
  for(const id of Object.keys(cliProviders))if(S.sessions[id]?.phase==='off')checkCli(id);
}
export function showInstallHint(select){
  const hint=document.createElement('small');
  hint.className='cli-hint';hint.setAttribute('role','status');
  select.after(hint);
  let revision=0;
  const update=async()=>{
    const id=select.value,n=++revision;
    hint.hidden=!isCli(id)&&id!=='agy';
    if(hint.hidden)return;
    hint.textContent='正在检测命令';
    let state;
    try{state=stateFrom(await cliPost(id,null,{action:'status'}));}catch{state={phase:'error'};}
    if(revision!==n||!select.isConnected)return;
    hint.textContent=id==='agy'?(state.installed?'已找到 Antigravity CLI':'未找到 agy，请安装 Google Antigravity CLI 或指定路径。'):cliLabel(state);
    hint.dataset.found=String(!!state.installed);
  };
  select.addEventListener('change',update);
  update();
}
function origin(s) {
  return s.source==='desktop'?[s.product,s.version].filter(Boolean).join(' '):
    ({path:'PATH',npm:'npm',custom:'指定路径',user:'本机安装'})[s.source]||'';
}
export function cliHelp(provider){
  const cli=cliProviders[provider],project=S.projectId;
  const initial=S.sessions[provider],control=new AbortController();
  const {host,close}=openSheet(`<div id="cliHelp">
    <div class="eyebrow">STUDIO　/　CLI</div><h2>${cli.name}</h2>
    <div class="cli-check"><div><b role="status"></b><small></small></div><button type="button" class="btn sm" id="checkCli">重新检测</button></div>
    <p>${provider==='workbuddy'?'使用 codebuddy 命令及其独立登录。也能从 WorkBuddy 安装目录找到该命令。':'使用本机豆包 CLI，未登录时会打开扫码登录。'}</p>
    <details ${!initial.installed?'open':''}><summary>手动指定安装路径</summary>
      <label>${provider==='workbuddy'?'WorkBuddy 或 codebuddy 的完整路径':'豆包 CLI 的完整路径'}
        <input type="text" spellcheck="false" id="cliPath" autocomplete="off" maxlength="1024" value="${esc(savedPath(provider))}"></label>
      <p class="dim">请仅选择可信的官方安装。留空恢复自动查找。验证通过后，路径保存在本机。</p>
    </details>
    <details ${!initial.installed?'open':''}><summary>安装说明</summary>
      <code>npm install -g ${cli.pkg}${provider==='doubao'?' --foreground-scripts':''}</code>
      <code>${cli.command}${provider==='doubao'?' login':''}</code>
    </details>
    ${provider==='workbuddy'&&initial.installed?'<div class="cli-login-method"><select aria-label="登录方式" id="cliMethod"><option value="internal">微信登录</option><option value="external">Google / GitHub</option></select><button type="button" class="btn sm" id="forceLogin">登录 CLI</button></div>':''}
    <p class="dim">检测命令不会调用模型。测试连接会发送一次固定测试，可能消耗账号额度，不发送文稿或附件。</p>
    <p class="field-err" role="alert"></p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>关闭</button>
      <button type="button" class="btn" id="testCli">测试连接</button>
      <button type="button" class="btn primary" id="probeCli">检测并使用</button></div>
  </div>`,{onClose:()=>control.abort()});
  const path=$('#cliPath',host),test=$('#testCli',host),probe=$('#probeCli',host),error=$('.field-err',host);
  bindPathPicker(path,'choose-cli');
  const authorize=$('#forceLogin',host);
  if(authorize)authorize.onclick=()=>{const method=$('#cliMethod',host).value;close();loginCli(provider,method);};
  const details=state=>{
    $('.cli-check b',host).textContent=cliLabel(state);
    $('.cli-check small',host).textContent=[translate(origin(state)),state.cliVersion?'CLI '+state.cliVersion:''].filter(Boolean).join(' · ');
    if(authorize)authorize.disabled=path.value.trim()!==savedPath(provider);
    test.disabled=!state.installed||(state.phase==='error'&&state.error!=='login')||path.value.trim()!==savedPath(provider);
  };
  details(initial);
  path.oninput=()=>{if(authorize)authorize.disabled=true;test.disabled=true;error.textContent='';};
  $('#checkCli',host).onclick=()=>{close();checkCli(provider,{refresh:true});};
  const run=async live=>{
    if(project!==S.projectId||provider!==S.provider||control.signal.aborted)return;
    const selected=path.value.trim().replace(/^"(.+)"$/,'$1');
    const state=S.sessions[provider];
    if(live && (!state.installed||selected!==savedPath(provider)))return;
    if(authorize)authorize.disabled=true;
    path.disabled=test.disabled=probe.disabled=$('#checkCli',host).disabled=true;
    error.textContent='';
    $('.cli-check b',host).textContent=live?'正在测试连接':'正在检测命令';
    try{
      const res=await cliPost(provider,project,live?{action:'test',confirm:true}:{action:'probe',refresh:true,path:selected||undefined},control.signal);
      if(control.signal.aborted || S.projectId!==project || S.sessions[provider]!==state)return;
      const next=live?{...state,connected:true,phase:'ready',auth:'signed_in',error:'',providerStatus:undefined}:stateFrom(res);
      if(!live&&(!next.verified||!next.installed)){
        details(next);error.textContent=cliLabel(next);return;
      }
      if(!live)savePath(provider,selected);
      S.sessions[provider]=next;invalidate('top','route','composer','feed');
      details(next);
      if(next.error==='login'){close();return loginCli(provider);}
      if(next.phase==='error'){error.textContent=cliLabel(next);return;}
      close();toast(cliLabel(next),{kind:'ok'});
    }catch(e){
      if(control.signal.aborted||project!==S.projectId||S.sessions[provider]!==state)return;
      const rejected=cliRejected(state,e);
      if(rejected){S.sessions[provider]=rejected;invalidate('top','route','composer','feed');close();return loginCli(provider);}
      details(rejected||state);error.textContent=e.message;
    }
    finally{if(!control.signal.aborted){path.disabled=probe.disabled=$('#checkCli',host).disabled=false;if(authorize)authorize.disabled=path.value.trim()!==savedPath(provider);}}
  };
  probe.onclick=()=>run(false);
  test.onclick=()=>run(true);
}
export function renderCli(ts,cancel){
  const provider=S.provider,state=S.connection,busy=state.phase==='working';
  if(state.phase==='off')checkCli(provider);
  const status=$('#routeStatus'),dock=$('#codexDock'),note=$('#routeNote');
  $('#codexModels').hidden=$('#wakeBar').hidden=true;
  const login=['login','login_failed','login_network','login_busy','qr_timeout','login_unconfirmed'].includes(state.error);
  note.hidden=busy || (!login && state.phase!=='ready');
  note.className='route-note'+(login?' warn':'');
  note.textContent=login?'请点「登录 CLI」完成授权后重新发送。':state.connected?'聊天只发送消息。修改文稿前会展示预览。':'发送将使用 CLI 账号额度，修改前可预览。';
  dock.dataset.provider=provider;
  dock.dataset.state=ts.kind;
  const source=[translate(origin(state)),state.cliVersion?'CLI '+state.cliVersion:''].filter(Boolean).join(' · ');
  const key=[S.projectId,provider,ts.detail,source].join('|');
  if(status.dataset.key===key)return;
  status.dataset.key=key;
  status.title='';
  status.className='route-status cx-status cli-status';
  const canProbe=state.phase==='ready'&&!state.connected&&(!state.verified||state.auth==='unknown') ||
    state.installed && ['network','request_failed','timeout','auth_unknown'].includes(state.error);
  const canLogin=state.installed && login;
  status.innerHTML=`<span class="cx-info"><b title="${esc(source||ts.name)}">${esc(source||ts.name)}</b><small role="status">${esc(ts.detail)}</small></span>
    ${canLogin?'<button type="button" class="cx-primary" id="loginCli">登录 CLI</button>':canProbe?'<button type="button" class="cx-primary" id="quickCli">连接</button>':''}
    <button class="btn sm" id="cliAction" type="button" ${state.phase==='checking'?'disabled':''}>${busy?'取消':state.phase==='error'?'设置':canProbe?'选项':'连接设置'}</button>`;
  $('#cliAction').onclick=()=>busy?cancel():cliHelp(provider);
  if(canLogin)$('#loginCli').onclick=()=>loginCli(provider);
  if(canProbe)$('#quickCli').onclick=async()=>{
    const result=await checkCli(provider,{probe:true,refresh:true});
    if(!result||provider!==S.provider)return;
    if(result.error==='login')return loginCli(provider);
    if(result.phase==='error')cliHelp(provider);
    else toast(cliLabel(result),{kind:'ok',action:{label:'连接设置',fn:()=>{if(provider===S.provider && S.connection?.phase==='ready')cliHelp(provider);}}});
  };
}
// Login is an interactive, cancellable user action. Do not invoke a model,
// read existing tokens, or send the pending instruction after authorization.
async function doubaoQr(project,signal,image,phase) {
  const res=await fetch('/api/projects/'+encodeURIComponent(project)+'/cli-agent',{
    method:'POST',headers:{'content-type':'application/json','x-zppt-token':TOKEN,'x-zppt-client':'studio'},
    signal,cache:'no-store',body:JSON.stringify({provider:'doubao',path:savedPath('doubao')||undefined,action:'login',interactive:true})});
  if(!res.ok||!res.body)throw Error('login');
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let pending='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)throw Error('closed');
      pending+=decoder.decode(value,{stream:true});
      if(pending.length>2*1024*1024)throw Error('size');
      const lines=pending.split('\n');pending=lines.pop();
      for(const line of lines){
        const data=JSON.parse(line);
        if(data.state)return data.state;
        if(data.phase==='verifying'){phase('verifying');continue;}
        if(/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(data.qr||'')){
          image.src=data.qr;image.hidden=false;phase('scanning');
        }
      }
    }
  }finally{reader.releaseLock();}
}

export async function loginCli(provider,method='internal'){
  const project=S.projectId,prior=S.sessions[provider];
  if(!project||provider!==S.provider||!prior?.installed||prior.phase==='working'||prior.phase==='authorizing')return;
  const state={...prior,phase:'authorizing',connected:false};
  const control=new AbortController();
  const active=()=>S.projectId===project&&S.sessions[provider]===state;
  const update=value=>{S.sessions[provider]=value;invalidate('top','route','composer','feed');};
  const retry={...prior,phase:'error',error:'login',connected:false,auth:'signed_out'};
  update(state);
  const buddy=provider==='workbuddy';
  const {host,close}=openSheet(`<section class="cli-login"><div class="eyebrow">ZUVO　/　CLI</div>
    <h2>${buddy?'登录 WorkBuddy CLI':'登录豆包 CLI'}</h2>
    ${prior.providerStatus===401?'<p class="field-err" role="alert">CLI 登录已失效（401），请重新授权。</p>':''}
    <div class="cli-login-body"><i aria-hidden="true"></i>
      <strong role="status">${buddy?'请在浏览器中完成授权':'正在获取登录二维码…'}</strong>
      <img hidden alt="登录二维码">
      <p>${buddy?'授权页由 codebuddy 命令打开。完成登录后，Studio 会检查会话。':'二维码由本机豆包命令生成，关闭窗口将取消本次登录。'}</p>
    </div><p class="dim">本次仅登录，不发送文稿。已输入的要求会保留，请在登录后手动发送。</p>
    <div class="sheet-acts"><button type="button" class="btn" data-close>取消</button>
      <button type="button" class="btn primary" id="loginRetry" hidden>重新连接</button></div></section>`,{onClose:()=>{
      control.abort();image.removeAttribute('src');
      if(active())update(retry);
    }});
  const image=$('.cli-login img',host);
  const message=$('.cli-login-body strong',host), explanation=$('.cli-login-body p',host);
  const phase=name=>{
    if(!image.isConnected||control.signal.aborted)return;
    if(name==='scanning')message.textContent='请用豆包扫码登录';
    if(name==='verifying'){
      image.hidden=true;image.removeAttribute('src');
      message.textContent='正在确认登录结果…';
      explanation.textContent='正在核对本机账号，请稍候，无需重复扫码。';
    }
  };
  let info;
  try{
    info=buddy?await cliPost(provider,project,{action:'login',interactive:true,method},control.signal):
      await doubaoQr(project,control.signal,image,phase);
  }catch{info={reason:'login_failed'};}
  if(control.signal.aborted)return;
  if(!active()||!image.isConnected){if(image.isConnected)close();return;}
  const ok=info.auth==='signed_in'&&!info.reason;
  const next=ok?stateFrom({...info,connected:false}):{...retry,error:info.reason||'login_failed'};
  update(next);
  if(ok){close();toast('CLI 已登录，可以发送要求。',{kind:'ok'});return;}
  image.hidden=true;image.removeAttribute('src');
  $('.cli-login-body i',host).hidden=true;
  $('.cli-login-body',host).classList.add('login-issue');
  message.textContent=cliLabel(next);
  explanation.textContent=({
    login_network:'连接登录服务时网络中断。请检查网络或代理，再重新连接。',
    login_busy:'另一个窗口还在登录。请先完成或取消那次登录。',
    qr_timeout:'18 秒内未收到二维码。请检查网络，稍后再试。',
    login_unconfirmed:'扫码后 CLI 还没有确认账号。点「重新连接」会先核对登录状态。',
    timeout:'等待登录超时。请先完成账号授权，再重新连接。',
    auth_unknown:'暂时无法读取 CLI 的登录状态。请检查命令版本和网络。',
  })[info.reason]||'CLI 未能完成登录。请检查账号授权和网络，再重新连接。';
  const again=$('#loginRetry',host);
  again.hidden=false;
  again.onclick=()=>{close();if(project===S.projectId&&provider===S.provider)loginCli(provider,method);};
}
