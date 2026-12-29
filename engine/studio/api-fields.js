import { $, esc, api } from './core.js';

export const post = (project,body,signal) => api(`/projects/${encodeURIComponent(project)}/api-agent`,{
  method:'POST', headers:{'x-zppt-client':'studio'}, body:JSON.stringify(body), signal,
});

export function providerFields(credentials, image=false) {
  return `
    <label>服务地址<input required id="apiBase" type="url" value="${esc(credentials?.base || (image?'':'https://api.openai.com/v1'))}" placeholder="https://api.openai.com/v1" spellcheck="false"></label>
    <label>API Key<input required id="apiKey" type="password" autocomplete="off" maxlength="2048" placeholder="当前窗口内跨项目使用"></label>
    <p class="dim">${image?'查询模型只发送生图密钥。也可以直接填写模型 ID。':'输入密钥后将向上面的服务查询模型列表，不发送文稿。'}</p>
    <div class="api-model-heading"><label for="apiModels">模型</label><button type="button" class="btn sm ghost" id="refreshApiModels" disabled>刷新列表</button></div>
    <select id="apiModels" required><option value="manual">手动输入模型 ID</option></select>
    <input required id="apiModel" aria-label="模型 ID" value="${esc(credentials?.model || '')}" placeholder="填写服务商提供的模型 ID" maxlength="150" spellcheck="false">
    <p role="status" id="apiCatalog"></p>`;
}

export function bindCatalog(form,project,active,{image=false,existing}={}) {
  let lookup, timer;
  function cancelLookup() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = null;
  }
  const base=$('#apiBase',form), key=$('#apiKey',form);
  const menu=$('#apiModels',form), manual=$('#apiModel',form), refresh=$('#refreshApiModels',form);
  const notice=$('#apiNotice',form), status=$('#apiCatalog',form);
  const btn=$('button.primary',form);
  const readKey=()=>key.value.trim() || (existing?.base===base.value.trim()?existing.key:'');
  const canList=()=>!!readKey() && !!base.value.trim() && base.validity.valid;
  if (existing) {
    key.required=false;
    key.placeholder='已设置，留空沿用原密钥';
    refresh.disabled=!canList();
  }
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
      const {models}=await post(project,{action:'models',base:base.value.trim(),key:readKey()},pending.signal);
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
      status.textContent=image?'列表可能含文字模型，请选择支持生图的模型。':'列表来自服务商，工具调用能力以连接测试为准。';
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
    if (image || existing) {
      existing=null;
      key.required=true;
      key.value='';
      key.placeholder='当前窗口内跨项目使用';
    }
    clearModels();
    manual.value='';
    if (key.value) status.textContent='地址已更改，确认服务后请点击刷新列表。';
  };
  key.oninput=()=>{
    clearModels();
    if(!image && canList()) timer=setTimeout(discover,550);
  };
  return {
    cancelLookup,
    getConfig:()=>({base:base.value.trim(),key:readKey(),model:manual.hidden?menu.value:manual.value.trim()}),
    lock(busy) {
      cancelLookup();
      btn.disabled=menu.disabled=busy;
      refresh.disabled=busy || !canList();
      status.textContent='';
      for(const field of [base,key,manual])field.readOnly=busy;
    },
  };
}
