import { $, S, esc, view, assetUrl, openSheet, api, invalidate, toast } from './core.js';
import { newCache, reconcile } from './reconcile.js';

let credentials, controller, cancelSettings;
export function resetApi() {
  cancelSettings?.();
  controller?.abort();
  credentials = null;
  S.sessions.api = {phase:'off'};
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

const post = (project,body,signal) => api(`/projects/${encodeURIComponent(project)}/api-agent`,{
  method:'POST', headers:{'x-zppt-client':'studio'}, body:JSON.stringify(body), signal,
});
function apiState(value) {
  S.sessions.api = value;
  invalidate('top','route','composer','feed');
}
export function apiSettings() {
  const project = S.projectId, test = new AbortController();
  let lookup, timer;
  function cancelLookup() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = null;
  }
  const {host,close} = openSheet(`<form id="apiSettings" autocomplete="off">
    <span class="eyebrow">OpenAI · Chat Completions</span><h2>连接 API Key</h2>
    <label>服务地址<input required id="apiBase" type="url" value="${esc(credentials?.base || 'https://api.openai.com/v1')}" spellcheck="false"></label>
    <label>API Key<input required id="apiKey" type="password" autocomplete="off" maxlength="2048" placeholder="仅在当前项目标签页中使用"></label>
    <p class="dim">输入密钥后将向上面的服务查询模型列表，不发送文稿。</p>
    <div class="api-model-heading"><label for="apiModels">模型</label><button type="button" class="btn sm ghost" id="refreshApiModels" disabled>刷新列表</button></div>
    <select id="apiModels" required><option value="manual">手动输入模型 ID</option></select>
    <input required id="apiModel" aria-label="模型 ID" value="${esc(credentials?.model || '')}" placeholder="填写服务商提供的模型 ID" maxlength="150" spellcheck="false">
    <p role="status" id="apiCatalog"></p>
    <p class="dim">测试会发送一次不含文稿的模型请求，可能产生费用。发送编辑指令时仅附上范围内的文字和对象属性，校验失败最多重试一次。选中附件时，另行确认发送摘要。</p>
    <p role="status" id="apiNotice"></p><div class="sheet-acts"><button type="button" class="btn" data-close>取消</button><button class="btn primary" id="testApi">测试并连接</button></div></form>`,
    {onClose:()=>{ cancelLookup(); test.abort(); key.value=''; cancelSettings=null; }});
  const form=$('#apiSettings',host), base=$('#apiBase',form), key=$('#apiKey',form);
  const menu=$('#apiModels',form), manual=$('#apiModel',form), refresh=$('#refreshApiModels',form);
  const btn=$('#testApi',form), notice=$('#apiNotice',form), status=$('#apiCatalog',form);
  cancelSettings=close;
  const active=()=>!test.signal.aborted && project===S.projectId && form.isConnected;
  const canList=()=>!!key.value.trim() && !!base.value.trim() && base.validity.valid;
  function toggleManual() {
    manual.hidden = manual.disabled = menu.selectedIndex!==menu.options.length-1;
    notice.textContent='';
  }
  function clearModels() {
    cancelLookup();
    menu.replaceChildren(new Option('手动输入模型 ID','manual'));
    toggleManual();
    refresh.disabled=!canList();
    status.textContent='';
  }
  async function discover() {
    cancelLookup();
    if (!active() || btn.disabled || !canList()) return;
    const pending=lookup=new AbortController();
    refresh.disabled=true;
    notice.textContent='';
    status.textContent='正在读取模型列表…';
    try {
      const {models}=await post(project,{action:'models',base:base.value.trim(),key:key.value.trim()},pending.signal);
      if (pending.signal.aborted || !active()) return;
      const previous=manual.hidden ? menu.value : manual.value.trim();
      const options=models.map(id=>{
        const option=new Option(id,id);
        option.dataset.user='';
        return option;
      });
      menu.replaceChildren(new Option('请选择模型',''), ...options, new Option('手动输入模型 ID','manual'));
      const index=models.indexOf(previous);
      if (index>=0) menu.selectedIndex=index+1;
      else if (previous) { manual.value=previous; menu.selectedIndex=menu.options.length-1; }
      else if (models.length===1) menu.selectedIndex=1;
      toggleManual();
      status.textContent='列表来自服务商，工具调用能力以连接测试为准。';
    } catch(e) {
      if (pending.signal.aborted || !active()) return;
      status.textContent=e.message;
    } finally {
      if (lookup===pending) { lookup=null; refresh.disabled=!canList(); }
    }
  }
  menu.onchange=()=>{toggleManual(); if(!manual.hidden)manual.focus();};
  refresh.onclick=discover;
  base.oninput=()=>{
    clearModels();
    manual.value='';
    if (key.value) status.textContent='地址已更改，确认服务后请点击刷新列表。';
  };
  key.oninput=()=>{
    clearModels();
    if(canList()) timer=setTimeout(discover,550);
  };
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!active() || btn.disabled) return;
    const model=manual.hidden ? menu.value : manual.value.trim();
    const config={base:base.value.trim(),model,key:key.value.trim()};
    cancelLookup();
    btn.disabled=menu.disabled=refresh.disabled=true;
    status.textContent=''; notice.textContent='正在测试工具调用…';
    form.querySelectorAll('input').forEach(field=>field.readOnly=true);
    try {
      await post(project,{...config,action:'test'},test.signal);
      if(!active())return;
      credentials=config; close(); apiState({phase:'ready',model:config.model});
    } catch(e) {
      if(!active())return;
      notice.textContent=e.message;
      btn.disabled=menu.disabled=refresh.disabled=false;
      form.querySelectorAll('input').forEach(field=>field.readOnly=false);
    }
  };
}
export function renderApi() {
  const busy = !!controller;
  const status = $('#routeStatus');
  delete status.dataset.key;
  $('#codexModels').hidden = $('#wakeBar').hidden = true;
  $('#routeNote').hidden = true;
  $('#codexDock').dataset.state = busy ? 'working' : credentials ? 'listening' : 'offline';
  status.className='route-status cx-status api-status';
  status.innerHTML = `<span class="cx-info"><b>${esc(credentials?.model || 'API Key')}</b><small>${busy ? '生成提案中' : credentials ? esc(new URL(credentials.base).host) + ' · 已验证' : '兼容 Chat Completions'}</small></span>
    <button class="btn sm" id="configApi" type="button">${busy ? '取消' : credentials ? '更换' : '连接'}</button>
    ${!busy && credentials ? '<button type="button" class="btn sm ghost" id="forgetApi">断开</button>' : ''}`;
  $('#configApi').onclick=()=>busy ? controller?.abort() : apiSettings();
  if($('#forgetApi')) $('#forgetApi').onclick=()=>{resetApi();invalidate();};
}

function confirmSharing(recipient,count){
  return new Promise(resolve=>{
    const {host,close}=openSheet(`<h2>确认发送 ${count} 个附件的摘要</h2>
    <p>接收方为 <strong data-user>${esc(recipient)}</strong>。将发送选定文件名、文档文字节选（合计最多 48,000 字）、图片和视频的类型与尺寸。原文件、图片像素和目录中其他文件不会发送。服务可能按输入量计费。</p>
    <div class="sheet-acts"><button class="btn" data-close autofocus>取消</button><button class="btn primary" id="allowExcerpts">发送摘要</button></div>`,{onClose:()=>resolve(false)});
    $('#allowExcerpts',host).onclick=()=>{resolve(true);close();};
  });
}
export async function propose(text,scope,attachments=[],reference=null) {
  if (!credentials) { apiSettings(); return false; }
  if (scope.region) { toast('API 编辑请选中具体对象或页面。',{kind:'err'}); return false; }
  if (controller) return false;
  const project=S.projectId, config=credentials;
  if(attachments.length && !await confirmSharing(new URL(config.base).host,attachments.length))return false;
  if (S.projectId!==project || credentials!==config)return false;
  const task=controller=new AbortController();
  apiState({phase:'working',step:'thinking'});
  try {
    const result=await post(project,{...credentials,action:'propose',instruction:text,animation_brief:reference,scope,revision:view().revision,attachments,share:!!attachments.length},task.signal);
    if(project!==S.projectId || task.signal.aborted)return false;
    if(!result.id){toast(result.summary || '没有可应用的修改。',{ms:8000});return false;}
    return await reviewPlan(project,result);
  } catch(e) {
    if(!task.signal.aborted) toast(e.message,{kind:'err',ms:8000});
    return false;
  } finally {
    if(controller===task) { controller=null; if(project===S.projectId)apiState({phase:credentials?'ready':'off',model:credentials?.model}); }
  }
}
function reviewPlan(project,result) {
  return new Promise(resolve=>{
    let committed=false, applying=false;
    const {host,close}=openSheet(`<div class="review proposal"><span class="eyebrow">API · ${result.ops.length} 项修改</span>
      <h2>确认修改</h2><p data-user>${esc(result.summary)}</p>
      <select id="reviewPage" aria-label="查看改动页"></select>
      <div class="diff-pages"><div>修改前<div class="review-page" id="beforePage"></div></div><div>修改后<div class="review-page" id="afterPage"></div></div></div>
      <details><summary>查看全部操作</summary><pre>${esc(JSON.stringify(result.ops,null,2))}</pre></details>
      <p class="dim">仅本次提案有效，文稿有变动时需重新生成。</p>
      <div class="sheet-acts"><button class="btn" data-close autofocus>放弃</button><button class="btn primary" id="approveApi">应用修改</button></div></div>`,
      {onClose:()=>{if(!committed&&!applying)post(project,{action:'discard',id:result.id}).catch(()=>{});if(!applying)resolve(committed);},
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
        await post(project,{action:'apply',id:result.id});
        committed=true; toast('修改已应用，可按 Ctrl+Z 撤销。',{kind:'ok'});
      } catch(e){toast(e.message,{kind:'err'});}
      finally{applying=false;close();}
    };
  });
}
