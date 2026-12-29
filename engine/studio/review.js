import { post, providerFields, bindCatalog } from './api-fields.js';
import { $, S, api, esc, view, assetUrl, openSheet, invalidate, toast } from './core.js';
import {beginTurn,chatOnly} from './cli-thread.js';
import {cliPost,cliRejected,loginCli,renderCli as drawCli} from './connectors.js';
import { cliProviders,isCli } from './cli.js';
import {translate} from './locale.js';
import { newCache, reconcile } from './reconcile.js';

let credentials, controller, cancelSettings;
export function closeProjectApi() {
  cancelSettings?.();
  controller?.abort();
  controller=null;
  // Never carry a request or a proposal to a new deck. Rebuild the badge
  // from the verified connection, not the old project's transient state.
  S.sessions.api = credentials ? {phase:'ready',model:credentials.model} : {phase:'off'};
}
export function miniSlide(host, slide, theme=view().theme) {
  if (!slide) { host.textContent = '无页面'; return; }
  const stage = document.createElement('div');
  stage.className = 'zp-stage';
  stage.style.transformOrigin = 'top left';
  host.replaceChildren(stage);
  stage.style.transform = `scale(${host.clientWidth/1280})`;
  reconcile(stage, slide, theme, newCache(), {assetUrl});
}

export function confirmPage(command, onConfirm) {
  const deck = view(), project = S.projectId;
  const index = command.page === 'current' ? deck.slides.findIndex(s=>s.id===S.slideId)
    : command.page === 'last' ? deck.slides.length-1 : command.page-1;
  const slide = deck.slides[index];
  if (!slide) { toast('没有这一页，请核对页码。',{kind:'err'}); return false; }
  if (command.action !== 'delete') { onConfirm(slide.id); return true; }
  return new Promise(resolve => {
    const label = `第 ${index+1} 页${slide.title ? ' · '+slide.title : ''}`;
    const {host,close} = openSheet(`<div class="review"><span class="eyebrow">本地编辑</span><h2>删除${esc(label)}？</h2>
      <div class="review-page" data-page></div><p>只删除上方这一页。可以用 Ctrl+Z 撤销。</p>
      <div class="sheet-acts"><button type="button" class="btn" data-close autofocus>取消</button>
      <button type="button" class="btn danger" id="confirmPage">删除第 ${index+1} 页</button></div></div>`,
      {onClose:()=>resolve(false)});
    miniSlide($('[data-page]',host),slide);
    $('#confirmPage',host).onclick = () => {
      const now = view()?.slides[index];
      if (S.projectId !== project || now?.id !== slide.id || now.rev !== slide.rev || JSON.stringify(now) !== JSON.stringify(slide)) {
        close(); toast('页面已变化，请重新确认。',{kind:'err'}); return;
      }
      onConfirm(slide.id);
      resolve(true); close();
    };
  });
}

function apiState(value,provider='api') {
  S.sessions[provider] = value;
  invalidate('top','route','composer','feed');
}
export function apiSettings() {
  const project = S.projectId, test = new AbortController();
  const {host,close} = openSheet(`<form id="apiSettings" autocomplete="off">
    <span class="eyebrow">OpenAI · Chat Completions</span><h2>连接 API Key</h2>
    ${providerFields(credentials)}
    <p class="dim">测试会发送一次不含文稿的模型请求，可能产生费用。发送编辑指令时仅附上范围内的文字和对象属性，校验失败最多重试一次。选中附件时，另行确认发送摘要。</p>
    <p role="status" id="apiNotice"></p><div class="sheet-acts"><button type="button" class="btn" data-close>取消</button><button class="btn primary" id="testApi">测试并连接</button></div></form>`,
    {onClose:()=>{ cancelLookup(); test.abort(); key.value=''; cancelSettings=null; }});
  const form=$('#apiSettings',host), key=$('#apiKey',form),btn=$('#testApi',form),notice=$('#apiNotice',form);
  cancelSettings=close;
  const active=()=>!test.signal.aborted && project===S.projectId && form.isConnected;
  const {cancelLookup,getConfig,lock} = bindCatalog(form,project,active,{existing:credentials});
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!active() || btn.disabled) return;
    const config=getConfig();
    lock(true); notice.textContent='正在测试工具调用…';
    try {
      await post(project,{...config,action:'test'},test.signal);
      if(!active())return;
      credentials=config; close(); apiState({phase:'ready',model:config.model});
    } catch(e) {
      if(!active())return;
      notice.textContent=e.message;
      lock(false);
    }
  };
}
export function renderApi() {
  const busy = !!controller;
  const status = $('#routeStatus');
  // Background discovery for another assistant must not replace a focused
  // API key button or interrupt a pointer click.
  const key=JSON.stringify(['api',S.projectId,busy,credentials?.model,credentials?new URL(credentials.base).host:null]);
  if(status.dataset.key===key)return;
  status.dataset.key=key;
  status.title='';
  $('#codexModels').hidden = $('#wakeBar').hidden = true;
  $('#routeNote').hidden = true;
  $('#codexDock').dataset.provider='api';
  $('#codexDock').dataset.state = busy ? 'working' : credentials ? 'listening' : 'offline';
  status.className='route-status cx-status api-status';
  status.innerHTML = `<span class="cx-info"><b>${esc(credentials?.model || 'API Key')}</b><small>${busy ? '生成提案中' : credentials ? esc(new URL(credentials.base).host) + ' · 已验证' : '兼容 Chat Completions'}</small></span>
    <button class="btn sm${!busy&&!credentials?' cx-primary':''}" id="configApi" type="button">${busy ? '取消' : credentials ? '更换' : '连接'}</button>
    ${!busy && credentials ? '<button type="button" class="btn sm ghost" id="forgetApi">断开</button>' : ''}`;
  $('#configApi').onclick=()=>busy ? controller?.abort() : apiSettings();
  if($('#forgetApi')) $('#forgetApi').onclick=()=>{credentials=null;closeProjectApi();invalidate();};
}

export function renderCli(ts){drawCli(ts,()=>controller?.abort());}

function confirmSharing(recipient,count){
  return new Promise(resolve=>{
    const {host,close}=openSheet(`<h2>确认发送 ${count} 个附件的摘要</h2>
    <p>接收方为 <strong data-user>${esc(recipient)}</strong>。将发送选定文件名、文档文字节选（合计最多 48,000 字）、图片和视频的类型与尺寸。原文件、图片像素和目录中其他文件不会发送。服务可能按输入量计费。</p>
    <div class="sheet-acts"><button class="btn" data-close autofocus>取消</button><button class="btn primary" id="allowExcerpts">发送摘要</button></div>`,{onClose:()=>resolve(false)});
    $('#allowExcerpts',host).onclick=()=>{resolve(true);close();};
  });
}
export async function propose(text,scope,attachments=[],reference=null,images) {
  const provider=S.provider, cli=isCli(provider)?cliProviders[provider]:null;
  if (!cli && !credentials) { apiSettings(); return false; }
  const chat=!!cli && !reference && !attachments.length && chatOnly(text);
  if (!chat && scope.region) { toast('请选中具体对象或页面。',{kind:'err'}); return false; }
  if (controller) return false;
  const project=S.projectId, config=cli?null:credentials, revision=view().revision;
  const submit=cli ? cliPost.bind(null,provider) : post;
  if(attachments.length && !await confirmSharing(cli?translate(cli.name):new URL(config.base).host,attachments.length))return false;
  if (S.projectId!==project || S.provider!==provider || (!cli && credentials!==config))return false;
  const previous=S.connection;
  const show=cli?beginTurn(text,chat):()=>{};
  let responded=false,rejected=null,failed=null;
  const task=controller=new AbortController();
  apiState({...previous,phase:'working',step:chat?'chat':'thinking'},provider);
  try {
    const result=await submit(project,chat?{action:'chat',instruction:text}:{...config,action:'propose',instruction:text,animation_brief:reference,
      image_generation:cli?undefined:images,scope,revision,attachments,share:!!attachments.length},task.signal);
    if(project!==S.projectId || task.signal.aborted){show('cancelled','已取消发送');return false;}
    responded=true;
    if(!result.id){
      if(cli){show('answer',result.reply||result.summary||'没有可应用的修改。');return true;}
      toast(result.summary||'没有可应用的修改。',{ms:8000});return false;
    }
    show('pending','等待确认修改');
    const applied=await reviewPlan(project,result,submit,cli?.name || 'API');
    show('complete',applied?'已应用修改':'未应用修改');
    return applied;
  } catch(e) {
    if(cli && !task.signal.aborted){
      rejected=cliRejected(previous,e);
      failed={...previous,phase:'error',connected:false,error:e.info?.cliReason==='network'?'network':'request_failed'};
      show('failure',e.message||'发送失败');
    }else if(cli)show('cancelled','已取消发送');
    else if(!task.signal.aborted)toast(e.message,{kind:'err',ms:8000});
    return false;
  } finally {
    if(controller===task) {
      controller=null;
      if(project===S.projectId){
        const ready={...previous,installed:true,phase:'ready',connected:true,auth:'signed_in',error:'',providerStatus:undefined};
        apiState(cli?(responded?ready:rejected||failed||(previous?.phase==='checking'?{phase:'off'}:previous)):{phase:credentials?'ready':'off',model:credentials?.model},provider);
        if(rejected && provider===S.provider && !$('#sheet.on'))void loginCli(provider);
      }
    }
  }
}
function reviewPlan(project,result,submit,name) {
  return new Promise(resolve=>{
    let committed=false, applying=false;
    const {host,close}=openSheet(`<div class="review proposal"><span class="eyebrow">${name} · ${result.ops.length} 项修改</span>
      <h2>确认修改</h2><p data-user>${esc(result.summary)}</p>
      <select id="reviewPage" aria-label="查看改动页"></select>
      <div class="diff-pages"><div>修改前<div class="review-page" id="beforePage"></div></div><div>修改后<div class="review-page" id="afterPage"></div></div></div>
      <details><summary>查看全部操作</summary><pre>${esc(JSON.stringify(result.ops,null,2))}</pre></details>
      <p class="dim">仅本次提案有效，文稿有变动时需重新生成。</p>
      <div class="sheet-acts"><button class="btn" data-close autofocus>放弃</button><button class="btn primary" id="approveApi">应用修改</button></div></div>`,
      {onClose:()=>{if(!committed&&!applying)submit(project,{action:'discard',id:result.id}).catch(()=>{});if(!applying)resolve(committed);},
       onEscape:()=>applying});
    const pick=$('#reviewPage',host);
    for(const id of result.ids){
      const i=view().slides.findIndex(s=>s.id===id);
      pick.add(new Option((i>=0?'第 '+(i+1)+' 页':'新页面')+' · '+id,id));
    }
    pick.onchange=()=>{
      miniSlide($('#beforePage',host),view().slides.find(s=>s.id===pick.value));
      miniSlide($('#afterPage',host),result.slides.find(s=>s.id===pick.value),result.theme);
    };
    pick.onchange();
    $('#approveApi',host).onclick=async()=>{
      if(applying || project!==S.projectId)return;
      applying=true;
      host.onpointerdown=null;
      for (const b of host.querySelectorAll('button')) b.disabled=true;
      try {
        await S.store.settle();
        if(project!==S.projectId)return;
        await submit(project,{action:'apply',id:result.id});
        committed=true; toast('修改已应用，可按 Ctrl+Z 撤销。',{kind:'ok'});
      } catch(e){toast(e.message,{kind:'err'});}
      finally{applying=false;close();}
    };
  });
}
