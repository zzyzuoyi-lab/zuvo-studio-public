import { $, S, esc, assetUrl, curSlide, view, openSheet, invalidate, uid, toast } from './core.js';
import { bindCatalog, post, providerFields } from './api-fields.js';
import { translate } from './locale.js';

// A connection belongs to the selected assistant. Drafts, previews and
// in-flight requests belong to the document that opened the sheet.
let closeDialog;
const routes = new Map();
const remembered = new Set();
const vault = window.zuvoImageStore && window.chrome?.webview;
const ready = () => ['ready','working'].includes(S.connection?.phase);
const nameOf = config => config.source==='codex' ? 'Codex ImageGen' : config.model;
const current = () => routes.get(S.provider);

// The Windows editor has a private DPAPI channel. Browser tabs deliberately
// keep keys in memory only. No image secret goes into web storage or a deck.
function preference(provider,request) {
  return new Promise((resolve,reject)=>{
    const prefix='image-api:'+crypto.randomUUID()+':';
    const finish=value=>{
      clearTimeout(timer);
      vault.removeEventListener('message',receive);
      if (value && (value!=='error' || request==='load')) resolve(value);
      else reject(Error('未能更新加密设置，请重试。'));
    };
    const receive=({data})=>{
      if(typeof data==='string' && data.startsWith(prefix)) finish(data.slice(prefix.length));
    };
    const timer=setTimeout(finish,4000);
    vault.addEventListener('message',receive);
    try { vault.postMessage(prefix+provider+':'+request); } catch { finish(); }
  });
}
export async function restoreImages() {
  if (!vault) return;
  const results=await Promise.allSettled(['dsh','api','codex','agy'].map(async provider=>{
    const data=await preference(provider,'load');
    if (data==='empty') return;
    // A damaged record still needs a working Forget button. Never enable
    // a route until the host has decrypted it and its fields are valid.
    remembered.add(provider);
    if (data==='error') throw Error();
    const {source,mode,base,key,model}=JSON.parse(data);
    if (source!=='api' || !['auto','manual'].includes(mode) || ![base,key,model].every(s=>typeof s==='string' && s.trim()) ||
        !/^https?:$/.test(new URL(base).protocol)) throw Error();
    routes.set(provider,{source,mode,base,key,model});
  }));
  if (results.some(r=>r.status==='rejected')) toast('部分生图设置无法读取，请在当前 Windows 账户下重新配置。',{kind:'err'});
}
export function closeProjectImages() {
  closeDialog?.();
}
export function taskImages(brief,scope) {
  if (!['codex','deepseek-harness'].includes(S.studio?.target_agent_id)) return;
  const config=current();
  if (config?.mode!=='auto' || brief?.media==='local' || scope?.kind==='selection' || scope?.region) return;
  return config;
}

export function renderImages(direct) {
  const row=$('#imageDock'), pick=$('#imageSettings'), make=$('#makeImage');
  row.hidden=!direct;
  if (!direct) return;
  const config=current();
  row.dataset.enabled=String(!!config);
  const label=!config ? translate('未启用') : nameOf(config);
  const usage=translate(config?.mode==='auto'?'按需生成':'仅手动');
  const choice=$('#imageChoice');
  choice.textContent=label;
  pick.title=config ? [config.source==='api'?new URL(config.base).host:'',label,usage].filter(Boolean).join(' · ') : translate('选择生图模型');
  pick.onclick=settings;
  make.hidden=!config;
  make.onclick=generate;
}

function settings() {
  const project=S.projectId, provider=S.provider, config=current(), controller=new AbortController();
  const external=config?.source==='api'?config:[...routes.values()].find(c=>c.source==='api');
  const codex=provider==='codex', canUseNative=codex && ready() && S.connection.nativeImageGen;
  const {host,close}=openSheet(`<form id="apiSettings" class="image-config" autocomplete="off">
    <span class="eyebrow">${codex?'Codex':provider==='dsh'?'DeepSeek Harness':provider==='agy'?'Antigravity':'API Key'}</span><h2>生图模型</h2>
    <div class="image-options">
    <label>生图来源<select id="imageSource" autofocus>
      ${codex?' <option value="codex" '+(canUseNative?'':'disabled')+'>'+(canUseNative?'Codex 原生 ImageGen':ready()?'当前 Codex 服务不支持原生 ImageGen。':'连接 Codex 后可用原生 ImageGen')+'</option>':''}
      <option value="api">第三方 API Key</option></select></label>
    <label>生图方式<select id="imageMode">
      <option value="auto">按需生成</option><option value="manual">仅手动</option></select></label>
    </div>
    <p id="nativeInfo">使用当前连接的 Codex 账号和生图额度，无需填写密钥。</p>
    <fieldset id="imageFields">
      <p>兼容 OpenAI Images API，生图密钥与文字模型分开使用。</p>
      ${providerFields(external,true)}
      ${vault?'<label class="image-remember"><input type="checkbox" id="rememberImage" '+(config && remembered.has(provider)?'checked':'')+'><span>重启后记住此配置和密钥（当前 Windows 账户加密）</span></label>':''}
    </fieldset>
    <p id="imageConsent"></p>
    <p>新建、切换和导入文稿会沿用此助手的设置。保存不会发起生图，生成图片可能计费。</p>
    <p role="status" id="apiNotice"></p>
    <div class="sheet-acts">
      ${config || remembered.has(provider)?'<button type="button" class="btn ghost" id="disableImages">关闭生图</button>':''}
      <button type="button" class="btn" data-close>取消</button>
      <button class="btn primary" id="saveImage">保存并启用</button>
    </div></form>`,{onClose:()=>{
      controller.abort(); catalog.cancelLookup(); $('#apiKey',form).value=''; closeDialog=null;
      if(form.isConnected){host.onpointerdown=null;form.remove();}
    }});
  closeDialog=close;
  const form=$('#apiSettings',host), source=$('#imageSource',form), fields=$('#imageFields',form);
  const mode=$('#imageMode',form), notice=$('#apiNotice',form), save=$('#saveImage',form);
  const active=()=>!controller.signal.aborted && form.isConnected && S.projectId===project && S.provider===provider;
  const catalog=bindCatalog(form,project,active,{image:true,existing:external});
  source.value=config?.source==='api' || !canUseNative ? 'api' : 'codex';
  mode.value=config?.mode ?? 'auto';
  function update() {
    fields.hidden=fields.disabled=source.value!=='api';
    $('#nativeInfo',form).hidden=!fields.hidden;
    $('#imageConsent',form).textContent=mode.value==='manual'?'只有点击「生成一张」才发送画面描述。':
      '允许当前 Agent 将根据任务撰写的画面描述交给所选生图服务。仅使用已有素材时跳过生图。';
    notice.textContent='';
  }
  source.onchange=mode.onchange=update;
  update();
  const remember=$('#rememberImage',form), disable=$('#disableImages',form);
  const lock=busy=>{
    source.disabled=mode.disabled=busy;
    if (remember) remember.disabled=busy;
    if (disable) disable.disabled=busy;
    catalog.lock(busy);
  };
  async function apply(choice) {
    const keep=choice?.source==='api' && remember?.checked;
    if (keep || remembered.has(provider)) {
      const result=await preference(provider,keep?JSON.stringify(choice):'forget');
      if (result!=='ok') throw Error('未能更新加密设置，请重试。');
      if (keep) remembered.add(provider);
      else remembered.delete(provider);
    }
    if (choice) routes.set(provider,choice);
    else routes.delete(provider);
    if (active()) close();
    invalidate('route','composer');
  }
  if (disable) disable.onclick=async()=>{
    lock(true);
    try { await apply(null); }
    catch(err) { if(active()){lock(false);notice.textContent=err.message;} }
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if (save.disabled || !active()) return;
    const choice={source:source.value,mode:mode.value};
    lock(true);
    try {
      if (choice.source==='codex') {
        if (!codex || !ready() || !S.connection.nativeImageGen) throw Error('请先在 Studio 内连接 Codex。');
      } else {
        const api=catalog.getConfig();
        await post(project,{action:'image-config',...api},controller.signal);
        if (!active()) return;
        Object.assign(choice,api);
      }
      await apply(choice);
    } catch(err) {
      if (!active()) return;
      lock(false);
      notice.textContent=err.message;
    }
  };
}

function generate() {
  const config=current(), project=S.projectId, slide=curSlide()?.id, controller=new AbortController();
  if (!config) return;
  if (config.source==='codex' && !ready()) return toast('请先在 Studio 内连接 Codex。',{kind:'err'});
  const recipient=config.source==='api' ? new URL(config.base).host+' · '+config.model : nameOf(config);
  const {host,close}=openSheet(`<form class="make-image review">
    <h2>生成一张</h2><strong data-user>${esc(recipient)}</strong>
    <label>画面描述<textarea id="imagePrompt" maxlength="2000" required autofocus rows="4" placeholder="例如，清晨的林间小路，水彩插画，左侧留白，横向构图"></textarea></label>
    <p>只发送画面描述，可能产生费用。生成结果保存在本项目素材中。</p>
    <img hidden alt="生成预览"><p role="status"></p>
    <div class="sheet-acts"><button class="btn" type="button" data-close>取消</button>
    <button class="btn primary" id="generateImage">生成预览</button>
    <button class="btn primary" id="insertGenerated" type="button" hidden>${slide?'插入当前页':'新建一页并插入'}</button></div>
    </form>`,{onClose:()=>{controller.abort();closeDialog=null;if(form.isConnected){host.onpointerdown=null;form.remove();}}});
  closeDialog=close;
  const form=$('.make-image',host), prompt=$('#imagePrompt',form), submit=$('#generateImage',form);
  const insert=$('#insertGenerated',form), preview=$('img',form), status=$('[role=status]',form);
  const active=()=>form.isConnected && !controller.signal.aborted && S.projectId===project && current()===config;
  form.onsubmit=async e=>{
    e.preventDefault();
    if (!active() || submit.disabled || !prompt.value.trim()) return;
    prompt.readOnly=submit.disabled=true;
    status.textContent='正在生成图片…';
    try {
      const asset=await post(project,{action:'generate-image',image_generation:config,
        target:S.provider,prompt:prompt.value.trim()},controller.signal);
      if (!active()) return;
      preview.src=assetUrl(asset.src);
      await preview.decode();
      if (!active()) return;
      status.textContent=asset.width+' × '+asset.height;
      submit.hidden=true;
      insert.hidden=preview.hidden=false;
      insert.focus();
      insert.onclick=()=>{
        if (!active() || slide!==curSlide()?.id || (!slide && view().slides.length))
          return toast('页面已变化，请重新确认。',{kind:'err'});
        const scale=Math.min(960/asset.width,540/asset.height,1);
        const w=Math.max(1,Math.round(asset.width*scale)), h=Math.max(1,Math.round(asset.height*scale));
        const id=uid('img'), page=slide||uid('s');
        const ops=slide?[]:[{op:'add_slide',slide_id:page}];
        ops.push({op:'add_element',slide_id:page,element:{id,type:'image',src:asset.src,
          x:Math.round(640-w/2),y:Math.round(360-h/2),w,h,fit:'contain'}});
        S.store.commit(ops,'insert generated image');
        S.slideId=page; S.selection=[id]; S.region=null;
        close(); invalidate();
      };
    } catch(err) {
      if (!active()) return;
      status.textContent=preview.src?'无法读取图片':err.message;
      prompt.readOnly=submit.disabled=false;
    }
  };
}
