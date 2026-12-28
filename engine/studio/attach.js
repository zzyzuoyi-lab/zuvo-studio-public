import {saveDownload,nativeWindow} from './save.js';
// Studio attachments (APP-011, ADR-007): add files and images to an instruction
// (button, drag onto the composer, Ctrl+V a screenshot), upload them to this machine's
// zuoyi-ppt server, show real previews, and send their ids with the job.
// Uploads go to the local service. Agent requests and API excerpts are separate.
import { S, $, esc, TOKEN, toast, api, openSheet } from './core.js';
import { I } from './icons.js';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const DOC_LABEL = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', pptx: 'PPT', csv: 'CSV', image: '图片' };
export const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const extOf = (name) => (/\.([^.]+)$/.exec(name || '')?.[1] || '').toLowerCase();
const limits = () => S.studio?.attachments?.limits || { file_bytes: 128 * 1048576, job_bytes: 512 * 1048576, job_count: 100 };
const accepted = () => new Set((S.studio?.attachments?.accept || '').split(',').map((e) => e.replace(/^\./, '')).filter(Boolean));

// pending: what is in the tray now, in order
const pending = [];
let seq = 0;
let onChange = () => {};
export function onTrayChange(fn) { onChange = fn; }

/** Add files from the picker, a drop or the clipboard. Bad ones stay visible with the reason. */
export function addFiles(list) {
  const files = [...list].filter((f) => f && typeof f.size === 'number');
  if (!files.length) return;
  const L = limits();
  for (const f of files) {
    const ext = extOf(f.name);
    const item = { key: ++seq, file: f, name: f.name || 'attachment', size: f.size, ext, image: IMAGE_EXT.has(ext), status: 'queued', progress: 0, id: null, error: null, url: null };
    if (item.image) item.url = URL.createObjectURL(f);
    const live = pending.filter((p) => p.status !== 'error');
    if (!ext || !accepted().has(ext)) { item.status = 'error'; item.fatal = true; item.error = ext ? `不支持 .${ext} 文件` : '没有扩展名，无法判断类型'; }
    else if (f.size > L.file_bytes) { item.status = 'error'; item.fatal = true; item.error = `超过 ${fmtSize(L.file_bytes)}`; }
    else if (f.size === 0) { item.status = 'error'; item.fatal = true; item.error = '文件是空的'; }
    else if (live.length >= L.job_count) { item.status = 'error'; item.fatal = true; item.error = `一次最多 ${L.job_count} 个`; }
    else if (live.reduce((n, p) => n + p.size, 0) + f.size > L.job_bytes) { item.status = 'error'; item.fatal = true; item.error = `合计超过 ${fmtSize(L.job_bytes)}`; }
    pending.push(item);
  }
  pump();
  render();
}

// Cap transfers so a large batch cannot occupy every loopback connection.
function pump(){
  const slots=3-pending.filter(p=>p.status==='uploading').length;
  if(slots>0)pending.filter(p=>p.status==='queued').slice(0,slots).forEach(upload);
}
async function recognize(item) {
  if (item.meta?.kind==='image') {
    const {width,height}=item.meta.info||{};
    item.read=width?`${width} × ${height}`:'图片';
  } else if(item.meta?.kind==='video')item.read='视频';
  else {
    item.read='识别中';
    try{
      const r=await api(`/projects/${item.project}/attachments/${item.id}/recognition`);
      item.detail=r;
      item.read=['failed','empty'].includes(r.status)?'无可读文字':`${r.sections} 段 · ${r.chars} 字${r.status==='partial'?' · 部分识别':''}`;
    }catch{item.read='识别失败';}
  }
  if(pending.includes(item))render();
}
export function fromFolder(meta) {
  const item={key:++seq,name:meta.name,ext:meta.ext,size:meta.size,image:meta.kind==='image',id:meta.id,meta,project:S.projectId,status:'ready'};
  if(pending.filter(p=>p.status!=='error').length>=limits().job_count ||
      pending.reduce((n,p)=>n+(p.status==='error'?0:p.size),0)+item.size>limits().job_bytes){
    item.status='error';item.error='超出任务附件上限';item.fatal=true;
    pending.push(item);render();return;
  }
  pending.push(item);render();recognize(item);
}
function upload(item) {
  item.status = 'uploading'; item.progress = 0; item.error = null;
  const pid = S.projectId;
  const xhr = new XMLHttpRequest();
  item.xhr = xhr;
  xhr.timeout=180000;
  xhr.onloadend=()=>{pump();render();};
  xhr.open('POST', `/api/projects/${encodeURIComponent(pid)}/attachments`);
  xhr.setRequestHeader('x-zppt-token', TOKEN);
  xhr.setRequestHeader('x-zppt-client', 'studio');
  xhr.setRequestHeader('x-zppt-filename', encodeURIComponent(item.name));
  xhr.setRequestHeader('content-type', item.file.type || 'application/octet-stream');
  xhr.upload.onprogress = (e) => { if (e.lengthComputable) { item.progress = e.loaded / e.total; renderItem(item); } };
  xhr.onload = () => {
    item.xhr = null;
    let body = null;
    try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
    if (xhr.status === 201 && body?.id) { item.status = 'ready'; item.id = body.id; item.meta = body; item.project = pid; recognize(item); }
    else { item.status = 'error'; item.error = body?.error?.message || `上传失败（HTTP ${xhr.status}）`; item.fatal = ['UNSUPPORTED_TYPE', 'TYPE_MISMATCH', 'TOO_LARGE'].includes(body?.error?.code); }
    render();
  };
  xhr.onerror = () => { item.xhr = null; item.status = 'error'; item.error = '上传失败：连不上本机服务'; render(); };
  xhr.ontimeout=()=>{item.xhr=null;item.status='error';item.error='上传超时，可重试';};
  xhr.onabort = () => { item.xhr = null; };
  xhr.send(item.file);
  render();
}

function drop(item) {
  const i = pending.indexOf(item);
  if (i < 0) return;
  pending.splice(i, 1);
  item.xhr?.abort();
  if (item.url) URL.revokeObjectURL(item.url);
  // an uploaded file that was never sent is removed from disk too
  if (item.id && item.project) fetch(`/api/projects/${encodeURIComponent(item.project)}/attachments/${item.id}`, { method: 'DELETE', headers: { 'x-zppt-token': TOKEN } }).catch(() => {});
}
export function removeAll() { [...pending].forEach(drop); render(); }
/** After a successful send: the files now belong to the job, keep them on disk. */
export function sent(ids=pending.map(p=>p.id)){
  for(const p of [...pending]) if(p.id&&ids.includes(p.id)){
    if(p.url)URL.revokeObjectURL(p.url);pending.splice(pending.indexOf(p),1);
  }
  render();
}
export async function prepare(){
  const project=S.projectId, expected=pending.map(item=>item.key).join();
  if(pending.some(p=>['queued','uploading'].includes(p.status)))toast('已排队，文件传完后将自动发送。');
  while(pending.some(p=>['queued','uploading'].includes(p.status))){
    await new Promise(r=>setTimeout(r,120));
    if(project!==S.projectId||pending.map(item=>item.key).join()!==expected)return {block:'附件有变化，已取消本次发送。'};
  }
  const failed=pending.filter(p=>p.status==='error');
  if(!failed.length)return readyState();
  const ids=pending.filter(p=>p.status==='ready'&&p.project===project).map(p=>p.id);
  if(!ids.length)return {block:'所有附件均未传入，请查看每个文件的原因。'};
  return new Promise(resolve=>{
    const {host,close}=openSheet(`<h2>${failed.length} 个文件没有上传成功</h2>
      <ul>${failed.map(e=>`<li>${esc(e.name)} · ${esc(e.error)}</li>`).join('')}</ul>
      <div class="sheet-acts"><button class="btn" data-close>返回检查</button><button class="btn primary" id="attPartial">只发送成功的 ${ids.length} 个</button></div>`,{onClose:()=>resolve(null)});
    $('#attPartial',host).onclick=()=>{resolve({ids});close();};
  });
}
/** The project changed: unsent uploads belong to the old project. */
export function resetForProject() { if (pending.length) removeAll(); }

export const count = () => pending.length;
/** What send() may do now: {ids} or {block: reason}. */
export function readyState() {
  if (pending.some((p) => p.status === 'uploading' || p.status === 'queued')) return { block: '附件还在上传，等它完成再发送' };
  if (pending.some((p) => p.status === 'error')) return { block: '有附件没传上去：点重试，或移除后再发送' };
  if (pending.some((p) => p.project !== S.projectId)) return { block: '附件属于另一个项目，请移除后重新添加' };
  return { ids: pending.map((p) => p.id) };
}
export const summary = () => pending.map((p) => ({ name: p.name, image: p.image }));

// ---------------------------------------------------------------- tray
const tray = () => $('#attTray');
function chipHtml(p) {
  const st = p.status === 'uploading' ? `上传中 ${Math.round(p.progress * 100)}%` : p.status === 'error' ? p.error : p.status === 'ready' ? (p.read||fmtSize(p.size)) : '等待上传';
  const thumb = p.image && p.url ? `<img alt="" src="${p.url}">` : `<span class="att-ext">${esc((DOC_LABEL[p.meta?.kind] || p.ext || '?').toUpperCase().slice(0, 5))}</span>`;
  return `<div class="att-chip st-${p.status}" data-key="${p.key}" title="${esc(`${p.name} · ${fmtSize(p.size)}${p.error ? ` · ${p.error}` : ''}`)}">
    <span class="att-thumb">${thumb}</span>
    <span class="att-text"><span class="att-name">${esc(p.name)}</span><span class="att-st">${esc(st)}</span></span>
    ${p.status === 'error' && !p.fatal ? `<button class="att-act" data-retry="${p.key}" type="button" title="重试">${I.redo}</button>` : ''}
    <button class="att-act" data-remove="${p.key}" type="button" title="移除" aria-label="移除 ${esc(p.name)}">${I.close}</button>
    ${p.status === 'uploading' ? `<i class="att-bar" style="width:${Math.round(p.progress * 100)}%"></i>` : ''}
  </div>`;
}
function renderItem(p) {
  const el = tray()?.querySelector(`[data-key="${p.key}"]`);
  if (!el) return render();
  el.querySelector('.att-st').textContent = `上传中 ${Math.round(p.progress * 100)}%`;
  const bar = el.querySelector('.att-bar'); if (bar) bar.style.width = `${Math.round(p.progress * 100)}%`;
}
function render() {
  const t = tray();
  if (!t) return;
  t.hidden = !pending.length;
  const L = limits();
  const completed=pending.filter(p=>p.status==='ready');
  const failed=pending.filter(p=>p.status==='error').length;
  t.innerHTML = `<div class="att-overview">就绪 ${completed.length} / ${pending.length} · ${fmtSize(completed.reduce((n,p)=>n+p.size,0))}${failed?' · '+failed+' 个失败':''}</div>` +pending.map(chipHtml).join('') + (pending.length > 1 ? `<button class="att-clear link" type="button" data-clear>清空附件</button>` : '')
    + `<span class="att-limit dim">${pending.length}/${L.job_count} · 单个 ≤ ${fmtSize(L.file_bytes)}</span>`;
  t.querySelectorAll('[data-remove]').forEach((b) => b.onclick = () => { drop(pending.find((p) => p.key === Number(b.dataset.remove))); render(); });
  t.querySelectorAll('[data-retry]').forEach((b) => b.onclick = () => {const p=pending.find(p=>p.key===Number(b.dataset.retry));if(p){p.status='queued';pump();render();}});
  t.querySelectorAll('.att-chip[data-key]').forEach(el=>{
    const item=pending.find(p=>p.key===Number(el.dataset.key));
    if(!item?.detail)return;
    $('.att-text',el).title='查看提取结果';
    $('.att-text',el).onclick=()=>openSheet(`<h2>${esc(item.name)}</h2><p>${esc(item.read)}</p><p>${esc(item.detail.notes?.join(' · '))}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(item.detail.sample)}</pre><div class="sheet-acts"><button class="btn" data-close>关闭</button></div>`);
  });
  t.querySelector('[data-clear]')?.addEventListener('click', removeAll);
  onChange();
}

// ---------------------------------------------------------------- wiring
export function setupComposer() {
  const L = limits();
  const btn = $('#attachBtn'), input = $('#attachInput'), box = $('#composer');
  btn.innerHTML = I.clip;
  btn.title = `添加附件：图片、视频、PDF、Word、Excel、PPT、CSV、文本和代码。也可以拖进来或 Ctrl+V 粘贴截图。最多 ${L.job_count} 个，每个 ≤ ${fmtSize(L.file_bytes)}`;
  btn.onclick = () => { input.accept = S.studio?.attachments?.accept || ''; input.click(); };
  input.onchange = () => { addFiles(input.files); input.value = ''; };
  // Drag: only the composer takes files; elsewhere the browser must not navigate to the file.
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  box.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth += 1; box.classList.add('drag'); });
  box.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  box.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) box.classList.remove('drag'); });
  box.addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); depth = 0; box.classList.remove('drag'); addFiles(e.dataTransfer.files); $('#composerInput').focus(); });
  window.addEventListener('dragover', (e) => { if (hasFiles(e) && !box.contains(e.target)) { e.preventDefault(); e.dataTransfer.dropEffect = [...e.dataTransfer.items].some((it) => /presentationml|text\/html/.test(it.type)) ? 'copy' : 'none'; } });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e) || box.contains(e.target)) return;
    e.preventDefault();
    // A PowerPoint file dropped on the page (not the composer) is an import, not an attachment.
    const pptx = [...e.dataTransfer.files].find((f) => /\.pptx$/i.test(f.name));
    const html=[...e.dataTransfer.files].find(f=>/\.html?$/i.test(f.name));
    if(!pptx&&html)dispatchEvent(new CustomEvent('zppt:html-drop',{detail:{file:html}}));
    else if (pptx) dispatchEvent(new CustomEvent('zppt:pptx-drop', { detail: { file: pptx } }));
    else toast('要附加文件，请拖到右下角的输入框；导入 PPTX 或 HTML 请拖到画布上');
  });
  // Paste: a copied screenshot (image data, no text) becomes an attachment.
  $('#composerInput').addEventListener('paste', (e) => {
    const dt = e.clipboardData;
    if (!dt) return;
    const files = [...dt.items].filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
    if (!files.length || dt.getData('text/plain')) return; // text wins (e.g. copied from Word)
    e.preventDefault();
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    addFiles(files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `截图-${stamp}${files.length > 1 ? `-${i + 1}` : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))));
  });
  render();
}

// ---------------------------------------------------------------- sent jobs: chips and previews
const thumbs = new Map(); // attachment id -> object URL | Promise
async function blobOf(projectId, id) {
  const r = await fetch(`/api/projects/${encodeURIComponent(projectId)}/attachments/${id}/content`, { headers: { 'x-zppt-token': TOKEN } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.blob();
}
export function jobChips(j) {
  if (!j.attachments?.length) return '';
  return `<div class="att-sent">${j.attachments.map((a) => `<button class="att-chip sent" type="button" data-att="${esc(a.id)}" data-name="${esc(a.name)}" data-kind="${esc(a.kind)}" title="${esc(`${a.name} · ${fmtSize(a.size)}`)}">
      <span class="att-thumb">${a.kind === 'image' ? '<img alt="">' : `<span class="att-ext">${esc((DOC_LABEL[a.kind] || extOf(a.name) || '?').toUpperCase().slice(0, 5))}</span>`}</span>
      <span class="att-text"><span class="att-name">${esc(a.name)}</span><span class="att-st">${fmtSize(a.size)}</span></span>
    </button>`).join('')}</div>`;
}
/** Fill image previews (fetched with the token header) and make chips open the file. */
export function hydrate(root) {
  const pid = S.projectId;
  root.querySelectorAll('.att-chip.sent').forEach((el) => {
    const id = el.dataset.att;
    const img = el.querySelector('img');
    if (img) {
      let u = thumbs.get(id);
      if (!u) { u = blobOf(pid, id).then((b) => { const url = URL.createObjectURL(b); thumbs.set(id, url); return url; }).catch(() => { thumbs.delete(id); return null; }); thumbs.set(id, u); }
      Promise.resolve(u).then((url) => { if (url) img.src = url; else el.classList.add('st-error'); });
    }
    el.onclick = async () => {
      try {
        const b = await blobOf(pid, id);
        if(nativeWindow()){await saveDownload(el.dataset.name,b,pid);return;}
        const url = URL.createObjectURL(b);
        const a = document.createElement('a');
        a.href = url;
        if (el.dataset.kind === 'image') a.target = '_blank'; else a.download = el.dataset.name;
        a.rel = 'noopener';
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (e) { toast(`打不开附件：${e.message}`, { kind: 'err' }); }
    };
  });
}
