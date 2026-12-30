import {threadItems,turnMarkup} from './cli-thread.js';
import {issueContent} from './notice.js';
import {bindWindow,presentInPlace} from './window.js';
import { exportName } from './export-names.js';
import { saveDownload, nativeWindow } from './save.js';
// zuoyi-ppt Studio — boot, live sync, top bar, agent feed, log, keyboard.
import { bindLanguage,translate } from './locale.js';
import { receiveStage, noteJob, describeJob, feedback } from './live.js';
import { openLibrary, togglePitchMode } from './library.js';
import {storyEditor,briefChip,briefLabel,instructionFor} from './story.js';
import {openFonts} from './font-browser.js';
import {openOfficeLibrary} from './office-library.js';
import { openHub } from './hub.js';
import { openSceneGuide } from './scene-guide.js';
import { scenarioEditor, navigationEditor } from './live-insert.js';
import { S, $, $$, api, esc, TOKEN, MOD, DeckStore, view, curSlide, slideIndex, invalidate, onRender, toast, openMenu, openSheet, relTime, agentName, labelOf, closeMenu } from './core.js';
import { I } from './icons.js';
import * as A from './actions.js';
import { fitView, zoomBy, zoomTo, openAsk, isTyping, editSelectedText, selectAllOnPage } from './canvas.js';
import './rail.js';
import './inspector.js';
import {openCharts} from './chart-panel.js';
import * as ATT from './attach.js';
import {openCoverEditor} from './cover-editor.js';
import {openCallouts} from './callouts.js';
import {renderMaterials,materialsSheet} from './materials-folder.js';
import { wakeHtml, bindWake, receiveConnection, renderConnection, connectionSource, inheritConnections, changeConnection } from './wake.js';
import { apiSettings, renderApi, renderCli, closeProjectApi } from './review.js';
import { bindConnectors, discoverCli, showInstallHint } from './connectors.js';
import { cliOptions, isCli, usesReview } from './cli.js';
import { renderImages, restoreImages, closeProjectImages, taskImages } from './image-generation.js';
import { deliverySheet,reviewQuality } from './delivery.js';
import { setupTimeline } from './timeline.js';
import { modelTrace } from './codex-models.js';
import {projectPicker,openedProject,confirmTrashClear} from './project-picker.js';
import { setupImport, bindDropImport, pickPptx, pickHtml } from './importer.js';
import { guideSheet, offerGuideOnce } from './guide.js';
import { setupTours } from './tour.js';
import * as HX from './history.js';

// ---------------------------------------------------------------- static chrome
bindLanguage();
$('#brand').innerHTML = I.logo;
$('#projChev').innerHTML = I.chevron;
$('#undoBtn').innerHTML = I.undo; $('#undoBtn').title = `撤销（${MOD}+Z）`;
$('#redoBtn').innerHTML = I.redo; $('#redoBtn').title = `重做（${MOD}+Shift+Z）`;
$('#presentBtn').innerHTML = `${I.play}<span>演示</span>`;
$('#exportBtn').innerHTML = `${I.download}<span>导出</span>`;
$('#panelBtn').innerHTML = I.sidebar; $('#panelBtn').title = `收起 / 展开面板（${MOD}+\\）`;
$('#helpBtn').innerHTML = I.book; $('#helpBtn').title = '使用指南（?）';
$('#composerSend').innerHTML = I.send;
bindConnectors();

// ---------------------------------------------------------------- boot & sync
let deletedProjects=[],deletingId=null;
const docName=p=>{
  const title=p?.title?.trim();
  return title && !(title===p.id&&/^ppt-\d{4}-\d{4}(-\d+)?$/.test(title)) ? title : p?.id?'未命名演示文稿':'项目';
};
const menuHeaders={'x-zppt-client':'studio'};
async function projectList(){
  const {projects,trash,pinned}=await api('/projects?trash=1',{headers:menuHeaders});
  deletedProjects=trash||[];
  S.workspacePinned=!!pinned;
  S.projects=projects;
  return projects;
}
async function boot() {
  const library = new URLSearchParams(location.search).get('library');
  const [projects] = await Promise.all([projectList(),restoreImages()]);
  const want = new URLSearchParams(location.search).get('project') || safeGet('zppt.project');
  const id = projects.find((p) => p.id === want)?.id || projects[0]?.id;
  if (id) await openProject(id);
  else { $('#app').classList.add('no-project'); newProjectSheet(); }
  if (!S.store) return;
  if (['motion', 'static', 'dirs'].includes(library)) openLibrary(library);
  else offerGuideOnce({ onShortcuts: shortcutsSheet });
}
const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

let snapshotGeneration = 0, projectGeneration = 0, switchingFrom = null;
async function openProject(id, generation=++projectGeneration) {
  const current=()=>generation===projectGeneration && S.projectId===id;
  if(S.projectId && S.projectId!==id) switchingFrom ??= connectionSource();
  S.es?.close(); S.es = null; S.connected = false;
  S.live = null; S.flash.clear(); S.sessions = {}; S.waking = '';
  closeProjectApi();
  closeProjectImages();
  if (S.projectId && S.projectId !== id) {
    // The URL changes before the next snapshot and handshakes arrive. Do
    // not leave the previous project's status or commands usable meanwhile.
    for(const button of $$('#agentChoice button')){
      button.dataset.active='switching';
      button.removeAttribute('data-connected');
    }
    $('#agentChoice').hidden=$('#codexModels').hidden=$('#imageDock').hidden=$('#wakeBar').hidden=true;
    $('#presence').className='presence off';
    $('#presence span').textContent=translate('正在重新连接…');
    $('#presence').title='';
    $('#routeNote').hidden=true;
    $('#routeStatus').replaceChildren();
    delete $('#routeStatus').dataset.key;
    S.store=null; S.jobs=[]; S.agents=[]; S.materials=null;
    S.animationBrief=null;
    ATT.resetForProject(); $('#composerInput').value=''; autosize();
  }
  S.projectId = id; S.slideId = null; S.selection = []; S.region = null; S.messages = []; S.log = []; S.scope = { kind: 'auto', slide_ids: [] };
  HX.resetHistory(); $('#log').innerHTML = '';
  safeSet('zppt.project', id);
  openedProject(id);
  history.replaceState(null, '', `?project=${encodeURIComponent(id)}`);
  $('#app').classList.remove('no-project');
  if (!await resync() || !current()) return;
  // Register the boundary for earlier jobs before the new-project form can
  // submit its freshly authored brief. The actual handshake continues on SSE.
  await inheritConnections(switchingFrom,current);
  if(!current())return;
  switchingFrom=null;
  connect();
  fitView();
  histStale = true; if (histShown()) { histStale = false; HX.refreshHistory({ soon: false }); }
}

async function resync() {
  const generation = ++snapshotGeneration,project=S.projectId;
  const snap = await api(`/projects/${project}`);
  if (generation !== snapshotGeneration || project!==S.projectId || (S.store?.base.id === snap.deck.id && S.seq > snap.seq)) return false;
  if (S.store?.base.id === snap.deck.id) S.store.resetBase(snap.deck);
  else S.store = new DeckStore(snap.deck, { onChange: () => invalidate('canvas', 'rail', 'panel', 'top', 'live', 'composer'), onError: storeError });
  S.materials=snap.materials || null;
  S.sessions = {codex:snap.codex, dsh:snap.dsh, agy:snap.agy, api:S.sessions.api || {phase:'off'},
    doubao:S.sessions.doubao || {phase:'off'},workbuddy:S.sessions.workbuddy || {phase:'off'}};
  const provider = safeGet('zuvo.agent.' + S.projectId) || switchingFrom?.preferred;
  S.provider = provider==='agy' && snap.agy ? 'agy' : usesReview(provider) && snap.dsh ? provider : snap.dsh && (provider ? provider === 'dsh' : snap.studio?.target_agent_id === 'deepseek-harness') ? 'dsh' : 'codex';
  if (switchingFrom && snap.dsh) safeSet('zuvo.agent.' + project,S.provider);
  S.jobs = snap.jobs; S.agents = snap.agents; S.seq = snap.seq; S.studio = snap.studio || null; S.practice = snap.practice === true;
  receiveStage(snap.live_stage);
  const working = S.jobs.find(j => j.stage?.state === 'working' && ['claimed', 'running'].includes(j.status));
  if (working) noteJob(working);
  if (!curSlide()) S.slideId = view().slides[0]?.id || null;
  if (working && snap.live_stage?.slide_id && snap.live_stage.revision === snap.deck.revision &&
      !S.selection.length && !S.region && !isTyping() && !$('#composerInput').value.trim()) S.slideId = snap.live_stage.slide_id;
  S.selection = S.selection.filter((id) => curSlide()?.elements.some((e) => e.id === id));
  invalidate();
  if(snap.dsh)discoverCli();
  return true;
}
function storeError(e) {
  const code = e.info?.code;
  toast(code === 'STALE_REVISION' ? 'Agent 刚改过同一处，已刷新到最新' : code === 'LOCKED' ? '这个元素被锁定了' : `没能保存：${e.message}`, { kind: code === 'STALE_REVISION' ? 'info' : 'err' });
  resync();
}

async function recoverStream() {
  const project = S.projectId;
  const es = S.es;
  es?.close(); S.connected = false;
  invalidate('top');
  try {
    await resync();
  } catch (e) { toast(e.message, { kind: 'err' }); }
  if (S.projectId === project && S.es === es) connect();
}

function connect() {
  S.es?.close();
  S.studioId = crypto.randomUUID();
  const es = new EventSource(`/api/projects/${S.projectId}/events?since=${S.seq}&studio=${S.studioId}&token=${encodeURIComponent(TOKEN)}`);
  S.es = es;
  es.onopen = () => { if (S.es !== es) return; S.connected = true; invalidate('top','canvas','live','route','composer'); };
  es.onerror = () => { if (S.es !== es) return; S.connected = false; invalidate('top', 'route', 'composer'); };
  es.addEventListener('trashed',()=>{
    if(S.es!==es)return;
    es.close();
    if(deletingId!==S.projectId) location.replace(location.pathname);
  });
  es.addEventListener('codex-session', m => { if (S.es === es) receiveConnection(JSON.parse(m.data),'codex'); });
  es.addEventListener('dsh-session', m => { if (S.es === es) receiveConnection(JSON.parse(m.data),'dsh'); });
  es.addEventListener('agy-session', m => { if (S.es === es) receiveConnection(JSON.parse(m.data),'agy'); });
  es.addEventListener('presence', message => {
    if (S.es !== es) return;
    const pulse = JSON.parse(message.data);
    const agent = S.agents.find(a => a.agent_id === pulse.agent_id);
    if (!agent || pulse.last_seen < agent.last_seen) return;
    const changed = agent.state !== pulse.state || !agent.online || Date.now() - agent.last_seen >= 90000;
    Object.assign(agent, pulse, { online: true });
    if (changed) invalidate('top', 'route', 'composer');
  });
  es.addEventListener('resync', () => { if (S.es === es) recoverStream(); });
  // SSE can split a single commit across network frames. Buffer only marked
  // stages, leaving the existing per-operation replay cursor intact.
  let batch = [];
  es.addEventListener('change', m => {
    if (S.es !== es || es.readyState === EventSource.CLOSED) return;
    const e = JSON.parse(m.data);
    if (e.seq <= S.seq || (batch.length && e.seq <= batch.at(-1).seq)) return;
    if (e.seq !== (batch.at(-1)?.seq ?? S.seq) + 1) { recoverStream(); return; }
    if (e.stage_end > e.seq) { batch.push(e); return; }
    for (const part of batch) onEvent(part);
    batch = [];
    onEvent(e);
  });
}

let flashTimer;
function scheduleFlashCleanup() {
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    for (const [id, mark] of S.flash) if (mark.until <= Date.now()) S.flash.delete(id);
    invalidate('canvas');
  }, 1450);
}

const DECK_OPS = new Set(['add_slide', 'delete_slide', 'move_slide', 'set_slide', 'add_element', 'update_element', 'delete_element', 'set_deck']);
function onEvent(e) {
  S.seq = e.seq;
  const lat = Date.now() - Date.parse(e.ts);
  // Compatibility with a running server predating transient presence events.
  const author = e.actor?.kind === 'agent' && S.agents.find(a => a.agent_id === e.actor.id);
  if (author && Date.parse(e.ts) > author.last_seen) {
    author.last_seen = Date.parse(e.ts);
    author.online = true;
    invalidate('top','route');
  }
  const byAgent = e.actor?.kind === 'agent';
  if (DECK_OPS.has(e.op)) {
    S.latencies.push(lat); if (S.latencies.length > 200) S.latencies.shift();
    if (byAgent && e.element_id) {
      S.flash.set(e.element_id, { until: Date.now() + 1400, at: e.seq, who: agentName(e.actor.id) });
      if (!e.stage_end) scheduleFlashCleanup();
    }
    // Follow the agent to the slide it is building, unless you are busy with a selection.
    if (byAgent && (e.op === 'add_slide' || e.op === 'add_element') && e.slide_id !== S.slideId && !S.selection.length && !S.region && !isTyping() && !$('#composerInput').value.trim()) S.slideId = e.slide_id;
    S.store.event(e);
    if (e.stage) {
      scheduleFlashCleanup();
      if (e.stage.slide_id && !S.selection.length && !S.region && !isTyping() && !$('#composerInput').value.trim()) S.slideId = e.stage.slide_id;
      receiveStage(e.stage);
    }
    if (e.op === 'delete_element') S.selection = S.selection.filter((x) => x !== e.element_id);
    if (e.op === 'delete_slide' && S.slideId === e.slide_id) {
      S.slideId = view().slides[0]?.id || null;
      S.selection = [];
      S.region = null;
    }
    if (e.op === 'add_slide' && !curSlide()) S.slideId = view().slides[0]?.id || null;
  } else if (e.op === 'job') {
    const i = S.jobs.findIndex((j) => j.id === e.job.id);
    const prev = i >= 0 ? S.jobs[i] : null;
    if (i >= 0) S.jobs[i] = e.job; else S.jobs.push(e.job);
    noteJob(e.job);
    if (prev && prev.status !== e.job.status) jobToast(e.job);
    invalidate('feed', 'canvas', 'rail', 'top', 'route', 'composer');
  } else if (e.op === 'agent') {
    const i = S.agents.findIndex((a) => a.agent_id === e.agent.agent_id);
    if (i >= 0) {
      const seen = S.agents[i].last_seen;
      S.agents[i] = { ...e.agent, last_seen: Math.max(seen, e.agent.last_seen) };
    } else S.agents.push(e.agent);
    invalidate('top', 'feed', 'composer', 'route');
  } else if (e.op === 'message') { S.messages.push(e); invalidate('feed'); }
  logEvent(e, lat);
  // Document changes and job titles feed 修改历史; refresh only while it is on screen.
  if (e.revision || e.op === 'job') { if (histShown()) HX.refreshHistory(); else histStale = true; }
}
function jobToast(j) {
  if (!$('#panel').classList.contains('collapsed') && activeTab === 'agent') return;
  if (j.status === 'completed') toast(`${agentName(j.claimed_by)} 改好了：${j.instruction.slice(0, 24)}`, { kind: 'ok', action: { label: '查看', fn: () => showJob(j) } });
  else if (j.status === 'needs_input') toast(`${agentName(j.claimed_by)} 有问题想问你`, { action: { label: '查看', fn: () => setTab('agent') } });
  else if (j.status === 'failed') toast(`没能完成：${j.instruction.slice(0, 24)}`, { kind: 'err', action: { label: '查看', fn: () => setTab('agent') } });
}

// ---------------------------------------------------------------- top bar
onRender('top', () => {
  const v = view();
  const p = S.projects.find((x) => x.id === S.projectId);
  const title=docName(v||p);
  $('#projName').textContent = title;
  $('#projBtn').title = title+' · '+translate('切换项目')+(S.workspacePinned?' · '+translate('已固定工作区'):'');
  const t = $('#deckTitle');
  if (document.activeElement !== t) t.value = v?.title || '';
  const { working, listening, any } = A.agentOnline();
  const pres = $('#presence');
  let cls, text;
  const ts = A.targetStatus();
  if (!S.connected) { cls = 'off'; text = '正在重新连接…'; }
  else if (ts) { cls = ts.kind === 'connecting' ? 'connecting' : ts.kind === 'working' ? 'working' : ts.kind === 'listening' ? 'ready' : ts.kind === 'idle' ? 'ready' : 'idle'; text = ts.kind === 'idle' ? `${ts.name} 已连接，没在等任务` : ts.label; }
  else if (working) { cls = 'working'; text = `${working.name} 正在工作`; }
  else if (listening) { cls = 'ready'; text = `${listening.name} 待命`; }
  else if (any) { cls = 'ready'; text = `${any.name} 在线`; }
  else { cls = 'idle'; text = '没有 Agent'; }
  if (S.connected && S.provider === 'codex' && S.connection?.phase === 'ready' && !S.connection.listening && !['responded','edited'].includes(S.connection.health?.state))
    cls = S.connection.health?.state === 'failed' ? 'failed' : 'unverified';
  pres.className = `presence ${cls}`;
  pres.querySelector('span').textContent = text;
  pres.title = S.connected ? `已同步 · 版本 r${v?.revision ?? 0}` : '与本机服务的连接断了，正在重试';
});
setInterval(() => invalidate('top', 'feed', 'route', 'composer'), 15000);

$('#presence').onclick = () => setTab('agent', { open: true });
import {setupReleaseCheck} from './releases.js';
const updateReady=()=>window.zuvoClosing?.()==='ok' && !sending && !S.animationBrief &&
  !$('#composerInput').value.trim() && !ATT.count() && !S.modelUpdate &&
  !Object.values(S.sessions).some(s=>['working','connecting','authorizing'].includes(s?.phase));
window.zuvoUpdateReady=updateReady;
const startUpdateCheck=setupReleaseCheck(updateReady);
$('#projBtn').onclick = async (e) => {
  const anchor = e.currentTarget;
  try { await S.store?.settle(); await projectList(); } catch(err){toast(err.message,{kind:'err'});return;}
  projectPicker(anchor,S.projects.map(p=>({
      label:docName(p),title:docName(p)+' · '+p.id,userText:true,hint:p.slides+' 页',checked:p.id===S.projectId,
      icon:p.id===S.projectId?I.check:'',fn:()=>p.id!==S.projectId&&switchProject(p.id),
      action:{label:translate('删除')+' '+docName(p),icon:I.trash,fn:()=>confirmTrash(p)}
    })), [
    ...(deletedProjects.length?[{label:'最近删除',icon:I.undo,hint:String(deletedProjects.length),fn:showTrash}]:[]),
    { label: '新建项目…', icon: I.plus, fn: newProjectSheet },
    { label: '导入 PPTX 为新项目…', icon: I.upload, fn: () => pickPptx() },
    ...(S.projectId ? [{ label: '把 PPTX 加到当前项目…', icon: I.upload, fn: () => pickPptx({ mode: 'append' }) }] : []),
    {label:'导入 HTML…',icon:I.upload,fn:()=>pickHtml()},
  ]);
};
async function changeTrash(p,action){
  return api('/projects/'+encodeURIComponent(p.id)+'/'+action,{
    method:'POST',headers:menuHeaders,body:JSON.stringify({confirm:p.id,revision:p.revision,key:p.key,permanent:action==='purge'})
  });
}
function confirmTrash(p){
  const {host,close}=openSheet('<h2>删除这份文稿？</h2>'+
    '<p class="project-confirm-name" data-user>'+esc(docName(p))+'</p>'+
    '<div class="dim">'+p.slides+' 页　<code data-user>'+esc(p.id)+'</code></div>'+
    '<p>文稿、素材和历史记录会保留，之后可以还原。</p><p class="field-err"></p>'+
    '<div class="sheet-acts"><button class="btn" data-close autofocus>取消</button><button class="btn project-trash">移到最近删除</button></div>');
  const button=$('.project-trash',host);
  button.onclick=async()=>{
    if(deletingId)return;
    button.disabled=true;deletingId=p.id;
    try{
      await S.store?.settle();
      const marker=await changeTrash(p,'trash');
      close();
      const remaining=await projectList();
      if(S.projectId===p.id){
        if(!remaining.length){location.replace(location.pathname);return;}
        await switchProject(remaining[0].id);
      }
      toast(translate('已移到最近删除'),{action:{label:translate('还原'),fn:()=>restoreProject(marker)}});
    }catch(err){
      if(button.isConnected&&host.classList.contains('on'))$('.field-err',host).textContent=err.message;
      else toast(err.message,{kind:'err'});
      button.disabled=false;
    }finally{deletingId=null;}
  };
}
async function restoreProject(p,close){
  try{
    await changeTrash(p,'restore');close?.();await projectList();
    if(!S.projectId)await openProject(p.id);
    else toast(translate('已还原文稿'),{kind:'ok',action:{label:translate('打开'),fn:()=>switchProject(p.id)}});
  }catch(err){toast(err.message,{kind:'err'});}
}
function confirmPurge(p){
  const back=()=>{close();showTrash();return true;};
  const {host,close}=openSheet('<h2>彻底删除这份文稿？</h2>'+
    '<p class="project-confirm-name" data-user>'+esc(docName(p))+'</p>'+
    '<div class="dim">'+p.slides+' 页　<code data-user>'+esc(p.id)+'</code></div>'+
    '<p>文稿、项目内的素材和历史记录将永久删除，无法还原。</p>'+
    '<div class="dim">外部关联文件将保留。</div>'+
    '<p class="field-err" role="alert"></p><div class="sheet-acts">'+
    '<button class="btn" data-cancel autofocus>取消</button><button class="btn project-trash" data-confirm-purge>彻底删除</button></div>',
    {onEscape:()=>deletingId!==null||back()});
  const button=$('[data-confirm-purge]',host),cancel=$('[data-cancel]',host);
  cancel.onclick=back;
  button.onclick=async()=>{
    if(deletingId)return;
    button.disabled=cancel.disabled=true;deletingId=p.id;
    try{
      await changeTrash(p,'purge');
      deletedProjects=deletedProjects.filter(r=>r.key!==p.key);
      if(button.isConnected&&host.classList.contains('on')){
        close();
        if(deletedProjects.length)showTrash();
        else if(!S.projectId)newProjectSheet();
      }
      toast(translate('已彻底删除文稿'),{kind:'ok'});
    }catch(err){
      if(button.isConnected&&host.classList.contains('on'))$('.field-err',host).textContent=err.message;
      else toast(err.message,{kind:'err'});
      button.disabled=cancel.disabled=false;
    }finally{deletingId=null;}
  };
}
function showTrash(){
  const rows=deletedProjects.map((p,i)=>'<div class="trash-item"><div data-user><b title="'+esc(docName(p))+'">'+esc(docName(p))+
    '</b><small class="dim">'+esc(p.id)+'</small></div><span class="dim">'+p.slides+' 页</span>'+
    '<button class="btn" data-restore="'+i+'">还原</button><button class="btn project-trash" data-purge="'+i+'">彻底删除</button></div>').join('');
  const {host,close}=openSheet('<h2>最近删除</h2><div class="trash-scroll">'+rows+'</div><div class="sheet-acts"><button class="btn project-trash" data-clear-trash>清空最近删除</button><button class="btn" data-close>关闭</button></div>');
  $('[data-clear-trash]',host).onclick=()=>{const items=deletedProjects.slice();close();confirmTrashClear(items,docName,async()=>{await projectList();if(deletedProjects.length)showTrash();else if(!S.projectId)newProjectSheet()})};
  for(const b of $$('[data-restore]',host)){
    const rec=deletedProjects[+b.dataset.restore];
    const purge=$('[data-purge]',b.parentElement);
    b.onclick=async()=>{b.disabled=purge.disabled=true;await restoreProject(rec,close);b.disabled=purge.disabled=false;};
    purge.onclick=()=>{close();confirmPurge(rec);};
  }
}
setupImport({
  chooseAssistant:(id,provider)=>safeSet('zuvo.agent.'+id,provider),
  prepareInstruction:(instruction,provider)=>{
    input.value=instruction;autosize();setTab('agent',{open:true});
    if(provider==='api'&&S.provider==='api'&&S.connection?.phase!=='ready')apiSettings();
    else if(usesReview(provider)&&S.provider===provider)toast('优化要求已填好，请核对发送范围后发送。');
    else toast('请选择并连接项目助手，然后发送已填好的优化要求。');
  },
  refreshProjects: async () => { try { S.projects = (await api('/projects')).projects; } catch {} },
  openProject: (id) => switchProject(id),
});
bindDropImport();
async function switchProject(id) {
  const generation=++projectGeneration;
  await S.store?.settle();
  if(generation!==projectGeneration)return;
  const {projects}=await api('/projects');
  if(generation!==projectGeneration)return;
  S.projects=projects;
  await openProject(id,generation);
}
setupTours({ switchProject: (id) => switchProject(id), setTab });
// 创建 PPT: a name (pre-filled, editable) and, optionally, what the deck is about. With a
// brief the new project gets one whole-deck job, so an Agent builds it from page one.
function defaultProjectId() {
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const base = `ppt-${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  let id = base;
  for (let i = 2; [...S.projects,...deletedProjects].some((x) => x.id === id); i++) id = `${base}-${i}`;
  return id;
}
function newProjectSheet() {
  const { host, close } = openSheet(`<div class="np-heading"><div><span class="eyebrow" data-studio-version>Zuvo Studio</span><h2>创建 PPT</h2></div><button class="lang-switch" type="button" data-lang-switch>EN</button></div>
    <div class="np-imports"><button type="button" id="npImport" class="new-import">${I.upload}<strong>打开现有 PPTX</strong>
      <small>作为独立项目导入，保留原文件</small><span>↗</span></button>
    <button type="button" id="npHtml" class="new-import"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18"/></svg><strong>导入 HTML</strong><small>还原为可编辑页面，可交给 Agent 优化</small><span>↗</span></button></div>
    <form id="npForm"><label class="np-label" for="npId">文稿名称</label>
    <input id="npId" maxlength="120" autocomplete="off" spellcheck="false" placeholder="未命名演示文稿" value="${esc(defaultProjectId())}">
    <div class="np-assistant" ${S.studio && !['codex','deepseek-harness'].includes(S.studio.target_agent_id)?'hidden':''}>
      <label for="npAgent">项目助手</label>
      <select id="npAgent"><option value="codex">Codex</option><option value="dsh">DeepSeek Harness</option><option value="api">API Key</option>${cliOptions}<option value="agy">Antigravity CLI · Gemini</option></select>
    </div>
    <p class="dim" id="npCliNote" hidden>CLI 使用终端登录的账号，发送可能消耗额度。请先预览提案，再应用修改。</p>
    <label class="np-pitch"><input type="checkbox" id="npPitch"><b>国赛路演</b><span>按项目组织论点、实物和测算</span></label>
    <label class="np-label" for="npBrief">交给 Agent 生成（可选）</label><textarea id="npBrief" autofocus spellcheck="false" placeholder="比如：给投资人讲我们的深海机器人，10 页左右，要有动画"></textarea>
    <p class="field-err" id="npErr"></p>
    <div class="sheet-acts">${deletedProjects.length?'<button class="btn" type="button" data-restore-list>最近删除</button>':''}<button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit" id="npGo">创建</button></div></form>`);
  $('[data-restore-list]',host)?.addEventListener('click',()=>{close();showTrash();});
  $('#npImport', host).onclick = () => { close(); pickPptx(); };
  $('#npHtml',host).onclick=()=>{close();pickHtml()};
  const inp = $('#npId', host), brief = $('#npBrief', host), go = $('#npGo', host);
  const assistant = $('#npAgent',host);
  const badge = $('[data-studio-version]',host);
  api('/health').then(({version})=>{ if (badge.isConnected && version) badge.textContent = 'Zuvo Studio　'+version; }).catch(()=>{});
  inp.onfocus=()=>inp.select();
  assistant.value = S.projectId ? S.provider : nativeWindow() ? 'dsh' : 'codex';
  const label = () => {
    const cli=isCli(assistant.value);
    $('#npCliNote',host).hidden=!cli;
    go.textContent = brief.value.trim() ? (cli?'创建并发送给所选 CLI':'创建并交给 Agent') : '创建空白 PPT';
  };
  showInstallHint(assistant);
  label(); brief.addEventListener('input', label); assistant.addEventListener('change',label);
  inp.addEventListener('input', () => { $('#npErr', host).textContent = ''; });
  $('#npForm', host).onsubmit = async (ev) => {
    ev.preventDefault();
    const title = inp.value.trim() || '未命名演示文稿';
    const slug = title.toLowerCase().replace(/[\s_]+/g, '-');
    const id = /^[a-z0-9][a-z0-9-]{0,47}$/.test(slug) && !deletedProjects.some(p=>p.id===slug) ? slug : defaultProjectId();
    const text = brief.value.trim(), pitch = $('#npPitch',host).checked;
    go.disabled = assistant.disabled = true;
    try {
      await api('/projects', { method: 'POST', body: JSON.stringify({ id, title }) });
      if(!assistant.parentElement.hidden) safeSet('zuvo.agent.'+id,assistant.value);
      close(); S.projects = (await api('/projects')).projects; await switchProject(id);
      if (S.projectId !== id) return;
      if (pitch) {
        const store = S.store;
        store.commit([{op:'set_deck',props:{theme:{competition:true}}}], '启用国赛路演');
        await store.settle();
        if (S.store !== store || !view().theme.competition) return;
      }
      if (!text) offerGuideOnce({onShortcuts:shortcutsSheet});
      if (text && !assistant.parentElement.hidden) {
        A.setScope('deck'); input.value=text; autosize(); setTab('agent',{open:true});
        if (S.provider!==assistant.value) toast('请重新选择项目助手后发送。',{kind:'err'});
        else if (assistant.value==='api' && S.connection?.phase!=='ready') apiSettings();
        else await send();
      }
      else if (text) { A.setScope('deck'); if (await A.sendInstruction(text)) toast('已创建，整份 PPT 交给 Agent 生成。'); }
    } catch (e) { go.disabled = assistant.disabled = false; $('#npErr', host).textContent = e.info?.code === 'EXISTS' ? '已经有同名项目了，换一个名字。' : e.message; }
  };
}
// Open-licence image search sheet (APP-018)
function imageSearchSheet(onPick) {
  const { host, close } = openSheet(`<h2>找图</h2><p class="dim">在 Openverse 和 Wikimedia Commons 的开放许可图片里找。自动过滤可疑预览标识，下载时尝试本机文字检测。请复核图像和授权，作者及来源保存在素材记录里。</p>
    <form id="isForm" class="is-form"><input id="isQ" autofocus autocomplete="off" spellcheck="false" placeholder="比如：anglerfish、hydrothermal vent、敦煌壁画"><label class="is-any"><input type="checkbox" id="isAny">也列出不可商用的</label><button class="btn primary" id="isGo">搜索</button></form>
    <div class="sheet-acts"><button type="button" class="btn sm" id="isAuto">自动筛选并插入一张</button></div>
    <p class="field-err" id="isErr"></p><div class="is-grid" id="isGrid"></div>
    <div class="sheet-acts"><button type="button" class="btn" data-close>关闭</button></div>`);
  const grid = $('#isGrid', host), err = $('#isErr', host);
  const auto = $('#isAuto',host);
  const project = S.projectId, page = S.slideId;
  const active = () => host.contains(auto) && host.classList.contains('on') &&
    project === S.projectId && page === S.slideId;
  auto.onclick = async () => {
    const query = $('#isQ',host).value.trim();
    if (!query) { $('#isQ',host).focus(); err.textContent='请先输入图片关键词'; return; }
    if ($('#isAny',host).checked) { err.textContent='自动选择仅使用开放商用候选，请先取消“也列出不可商用的”。'; return; }
    auto.disabled = true;
    err.textContent = '正在查找原图、检查许可和可疑标识…';
    try {
      const r = await api(`/projects/${project}/images/fetch`, {method:'POST',body:JSON.stringify({query})});
      if (!active()) return;
      close();
      onPick(r, {title:r.title});
      toast(r.scan?.status === 'unscanned' ? '未能运行本机文字检测，请核对水印和授权。' :
        '已筛选图片，请核对内容和授权。可撤销本次插入。');
    } catch(e) { if (active()) err.textContent=e.message; }
    finally { auto.disabled=false; }
  };
  const thumbUrl = (u) => `/api/images/thumb?${new URLSearchParams({ url: u, token: TOKEN })}`;
  // a source's thumbnail can fail upstream: try the full picture, then show the tile without a preview
  grid.addEventListener('error', (ev) => {
    const img = ev.target; if (img.tagName !== 'IMG') return;
    if (img.dataset.full) { img.src = img.dataset.full; img.dataset.full = ''; } else img.closest('.is-tile')?.classList.add('no-thumb');
  }, true);
  let items = [];
  $('#isForm', host).onsubmit = async (ev) => {
    ev.preventDefault();
    const q = $('#isQ', host).value.trim(); if (!q) return;
    err.textContent = ''; grid.innerHTML = '<p class="dim">搜索中…</p>';
    try {
      const r = await api(`/images/search?${new URLSearchParams({ q, license: $('#isAny', host).checked ? 'any' : 'commercial', limit: '24' })}`);
      items = r.results;
      if (r.errors.length) err.textContent = `${r.errors.map((e) => e.source).join('、')} 暂时没有响应，结果可能不全。`;
      grid.innerHTML = items.length ? items.map((x, i) => `<button type="button" class="is-tile" data-i="${i}" title="${esc(x.title || '')}"><img loading="lazy" src="${esc(thumbUrl(x.thumb))}" data-full="${esc(x.source === 'openverse' && x.url !== x.thumb ? thumbUrl(x.url) : '')}" alt=""><span>${x.width && x.height ? `${x.width}×${x.height}` : ''} · ${esc(x.license || '许可不明')}</span><small>${esc(x.creator || x.provider || '')}</small></button>`).join('') : '<p class="dim">没有找到合适的图片，换个说法试试（英文关键词通常更多）。</p>';
    } catch (e) { grid.innerHTML = ''; err.textContent = e.message; }
  };
  grid.onclick = async (ev) => {
    const t = ev.target.closest('.is-tile'); if (!t) return;
    const x = items[Number(t.dataset.i)];
    t.classList.add('busy'); err.textContent = '';
    try {
      const res = await api(`/projects/${S.projectId}/images/fetch`, { method: 'POST', body: JSON.stringify({ url: x.url, provenance: Object.fromEntries(Object.entries({ kind: 'photo', source: x.landing, author: x.creator, license: x.license, note: x.title }).filter(([, v]) => v)) }) });
      if (!active()) return;
      close(); onPick(res, x);
      if (res.scan?.status === 'unscanned') toast('本次无法检测图片文字，请人工检查水印。');
    } catch (e) { t.classList.remove('busy'); err.textContent = e.info?.code === 'NO_SUITABLE_IMAGE' ? '疑似带有水印或预览标识，已跳过。请选择其他授权图片。' : e.info?.code === 'RATE_LIMITED' ? '图库暂时限制了下载次数，过一分钟再点这张。' : `下载失败：${e.message}`; }
  };
}
A.registerImageSearch(imageSearchSheet);
$('#newDeck').innerHTML = `${I.plus}<span>创建 PPT</span>`;
$('#newDeck').onclick = async () => { try { S.projects = (await api('/projects')).projects; } catch { /* offline: the form still works */ } newProjectSheet(); };
$('#renameDeck').onclick=()=>{
  if(!S.store)return;
  const field=$('#deckTitle');field.hidden=false;
  field.closest('.top-l').classList.add('renaming');
  field.value=view().title||'';field.focus();field.select();
};
$('#deckTitle').addEventListener('blur',e=>{
  e.target.hidden=true;e.target.closest('.top-l').classList.remove('renaming');invalidate('top');
});
$('#deckTitle').addEventListener('keydown', (e) => { if (!e.isComposing && (e.key === 'Enter' || e.key === 'Escape')) { if (e.key === 'Escape') e.target.value = view()?.title || ''; e.target.blur(); } e.stopPropagation(); });
$('#deckTitle').addEventListener('change', (e) => { const t = e.target.value.trim(); if (t && t !== view()?.title) S.store.commit([{ op: 'set_deck', props: { title: t } }], 'title'); });

$('#undoBtn').onclick = A.undo;
$('#redoBtn').onclick = A.redo;
bindWindow();
document.getElementById('presentBtn').onclick = async () => {
  const store=S.store, project=S.projectId;
  await store?.settle();
  if(store!==S.store || project!==S.projectId || !curSlide())return;
  presentInPlace('/present?'+new URLSearchParams({project,slide:slideIndex()+1}));
};
$('#exportBtn').onclick = () => exportDeck();
$('#deliverBtn').onclick = () => deliverySheet({exportDeck,goTimeline:()=>setTab('motion',{open:true})});
$('#panelBtn').onclick = () => togglePanel();
$('#helpBtn').onclick = () => guideSheet({ onShortcuts: shortcutsSheet });

async function exportDeck(force = false) {
  const project=S.projectId;
  const b = $('#exportBtn');
  if (b.disabled) return;
  b.disabled=true;
  b.classList.add('busy');
  try {
    await S.store.settle();
    if (project!==S.projectId)return;
    const r = await api(`/projects/${project}/export${force ? '?force=1' : ''}`, { method: 'POST', body: '{}' });
    if(project!==S.projectId)return;
    // The file is ready. Waiting for Save As is not export work.
    b.classList.remove('busy');
    if(nativeWindow())$('span',b).textContent='选择位置';
    const name=exportName(view().title,'pptx');
    if(!await saveDownload(r.name,null,project))return;
    const extra = [r.motion?.native ? `${r.motion.native} 个原生动画` : '', r.motion?.html_only?.length ? `${r.motion.html_only.length} 个只在网页演示里有` : '', r.issues.length ? `${r.issues.length} 条提示` : ''].filter(Boolean).join('，');
    const mediaNotes=r.issues.filter(i=>i.code==='VIDEO_HIGH_RESOLUTION'||i.code==='VIDEO_NO_POSTER');
    if(mediaNotes.length)toast('文稿已导出，建议核对手机播放效果。',{kind:'warn',ms:9000,action:{label:'查看建议',fn:()=>{if(project===S.projectId)issuesSheet(mediaNotes,false);}}});
    else if (!nativeWindow()) toast(`已导出 ${name}${extra ? `（${extra}）` : ''}`, { kind: 'ok', ms: 5200, action: r.issues.length ? { label: '看提示', fn: () => issuesSheet(r.issues, false) } : null });
    addLog('sys', `导出 ${name}`);
    if(project===S.projectId&&view().revision===r.revision)
      void reviewQuality({automatic:true,revision:r.revision,exportId:r.export_id});
    dispatchEvent(new CustomEvent('zppt:exported', { detail: { name, project: S.projectId } }));
  } catch (e) {
    if (e.info?.issues) issuesSheet(e.info.issues, true); else toast(e.message, { kind: 'err' });
  } finally {
    b.classList.remove('busy');
    b.disabled=false;
    $('span',b).textContent='导出';
  }
}
function issuesSheet(issues, blocking) {
  const v = view();
  const page = (id) => { const i = v.slides.findIndex((s) => s.id === id); return i >= 0 ? `第 ${i + 1} 页` : ''; };
  const strict = issues.some(i=>i.blocking || i.code==='DELIVERY_COPY');
  const { host, close } = openSheet(`${issueContent(issues,page,blocking,strict)}
    <div class="sheet-acts"><button class="btn" id="visualReview" ${!S.slideId?'disabled':''}>审阅当前画面</button><button class="btn" data-close>${blocking ? '先去修改' : '好'}</button>${blocking && !strict ? '<button class="btn primary" id="forceExp">仍然导出</button>' : ''}</div>`);
  $$('.issues li[data-k]', host).forEach((li) => $('button',li).onclick = () => { const it = issues[+li.dataset.k]; close(); if (it.slide_id) { A.gotoSlide(it.slide_id); if (it.element_id) A.select([it.element_id]); } });
  $('#visualReview',host).onclick=async e=>{
    const pageId=S.slideId,project=S.projectId,revision=v.revision,button=e.currentTarget;
    button.disabled=true;button.textContent='正在检查画面…';
    try{
      const review=await api(`/projects/${project}/visual-review`,{method:'POST',body:JSON.stringify({slides:[pageId]})});
      if(!button.isConnected || project!==S.projectId || pageId!==S.slideId || revision!==view()?.revision || review.revision!==revision)
        return toast('页面已变化，请重新检查。');
      close();visualReviewSheet(review.pages[0]);
    }catch(err){toast(err.message,{kind:'err'});}
    finally{button.disabled=false;button.textContent='审阅当前画面';}
  };
  $('#forceExp', host)?.addEventListener('click', () => { close(); exportDeck(true); });
}

function visualReviewSheet(report){
  const {motion,issues}=report;
  const zones=report.text_zones.map(z=>z.zone+' · '+z.ink).join('　');
  const {host,close}=openSheet(`<h2>画面审阅</h2>
    <p>${esc(report.fonts.join(' · '))}</p>
    <p>${zones?'建议排字位置　'+esc(zones):'底图纹理密集，请人工检查文字落点。'}</p>
    <p>影像可见约 ${report.visible_pct}%　·　入场约 ${(motion.entrance_ms/1000).toFixed(1)} 秒　·　平滑配对 ${motion.morph_pairs} 组</p>
    <ul class="issues">${issues.map((i,k)=>`<li data-issue="${k}" class="warning"><i></i><span>${esc(i.message)}</span></li>`).join('')||'<li>未发现明显的画面问题。</li>'}</ul>
    <p class="dim">${report.partial?'部分媒体无法采样。':''}画面采样只提供排版建议。请在放映时核对视频、遮罩、动态画面和字形。</p>
    <div class="sheet-acts"><button class="btn" data-close>完成</button></div>`);
  $$('[data-issue]',host).forEach(el=>el.onclick=()=>{
    const item=issues[Number(el.dataset.issue)];
    if(item.element_id){close();A.select([item.element_id]);}
  });
}

// ---------------------------------------------------------------- panel & tabs
let activeTab = safeGet('zppt.tab') || 'agent';
let histStale = true, logView = safeGet('zppt.logview') === 'act' ? 'act' : 'hist';
const histShown = () => activeTab === 'log' && logView === 'hist' && !$('#panel').classList.contains('collapsed');
function setTab(t, { open = false } = {}) {
  invalidate('composer');
  activeTab = t; safeSet('zppt.tab', t);
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $$('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === t));
  const i = ['agent', 'design', 'motion', 'log'].indexOf(t);
  $('.tabs').style.setProperty('--i', i);
  if (open && $('#panel').classList.contains('collapsed')) togglePanel(true);
  if (t === 'agent') requestAnimationFrame(scrollFeedEnd);
  if (t === 'log') setLogView(logView);
}
$$('.tabs button').forEach((b) => b.onclick = () => setTab(b.dataset.tab));
setTab(activeTab);
function togglePanel(force) {
  const p = $('#panel'), collapsed = force === undefined ? !p.classList.contains('collapsed') : !force;
  invalidate('composer');
  p.classList.toggle('collapsed', collapsed);
  $('#app').classList.toggle('panel-collapsed', collapsed);
  safeSet('zppt.panel', collapsed ? '0' : '1');
  if (!collapsed && histShown() && histStale && S.projectId) { histStale = false; HX.refreshHistory({ soon: false }); }
}
if (safeGet('zppt.panel') === '0') togglePanel(false);

// ---------------------------------------------------------------- agent feed
const STATUS = { queued: '排队中', assigned: '已分配', blocked: '受阻', claimed: '已接手', running: '正在改', completed: '完成', failed: '没完成', cancelled: '已取消', needs_input: '等你回复' };
// How a job is routed, in one line: who it is for and why.
function routeLine(j) {
  const r = j.routing || {};
  const t = A.fixedTarget();
  if (t && r.mode === 'manual' && r.target_agent_id === t.id) return '';
  if (r.mode === 'manual') return `指定 · ${agentName(r.target_agent_id) || r.target_agent_id}${r.target_session_id ? ` · 会话 ${r.target_session_id}` : ''}`;
  if (r.mode === 'auto') return j.assignment ? `自动 · ${agentName(j.assignment.agent_id)}：${j.assignment.reason}` : '自动 · 正在找合适的 Agent';
  return '';
}
const feed = $('#feed');
let feedSig = '';
onRender('feed', () => {
  const items = [
    ...threadItems(),
    ...S.jobs.map((j) => ({ t: Date.parse(j.created_at), kind: 'job', j })),
    ...S.messages.map((m) => ({ t: Date.parse(m.ts), kind: 'msg', m })),
  ].sort((a, b) => a.t - b.t).slice(-60);
  const sig = String(!!view()?.slides.length) + S.provider + (S.connection?.phase === 'working' ? S.connection.step : '') + JSON.stringify(items.map((i) => i.kind === 'cli' ? ['cli',i.seq] : i.kind === 'job' ? [i.j.id, i.j.status, i.j.codex_model, i.j.dsh_model, i.j.agy_model, i.j.messages?.length, i.j.claimed_by, i.j.revisions?.length, i.j.stage, i.j.pending_feedback, i.j.quality_review, i.j.messages?.at(-1)?.ts, i.j.assignment?.agent_id, i.j.blocked?.message, i.j.attachments?.length] : [i.m.seq])) + (S.projectId || '') + Math.floor(Date.now() / 30000);
  if (sig === feedSig) return;
  feedSig = sig;
  const atEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
  const expanded = new Set($$('.cx-trace[open]', feed).map(el => el.closest('.job').dataset.id));
  const { any } = A.agentOnline();
  const v = view();
  const pageOf = (id) => { const i = v?.slides.findIndex((s) => s.id === id) ?? -1; return i >= 0 ? `第 ${i + 1} 页` : '已删除的页面'; };
  const pagesOf = (ids) => { const ns = ids.map((id) => (v?.slides.findIndex((s) => s.id === id) ?? -1) + 1).filter((x) => x > 0).sort((a, b) => a - b); return ns.length ? `第 ${ns.join('、')} 页` : '已删除的页面'; };
  if (!items.length) {
    const ts = A.targetStatus();
    // Connection state lives in the route bar below (with the wake button); here only how to start.
    const who = ts ? ts.name : 'Agent';
    const status = ts ? (['listening', 'working', 'idle'].includes(ts.kind) ? `${esc(ts.name)} 已连接，会按顺序处理。` : '')
      : (any ? `${esc(any.name)} 已连接，会按顺序处理。` : '现在没有 Agent 连接。指令会先排队，Agent 连上后接着做。');
    if (A.directTarget(ts?.id) && S.connection) {
      feed.innerHTML = `<div class="cx-empty">
        <div class="assist-glyph">${I.spark}</div>
        <h3>${v?.slides.length ? '从这一页开始' : '想做一份怎样的 PPT？'}</h3>
        <p>${v?.slides.length ? '选中对象精确修改，或直接描述整页的调整。' : '写下主题、听众和页数，也可以导入现有文稿。'}</p>
        <div class="suggestions">${v?.slides.length ? `
          <button data-draft="精简这一页的文字，保留数字、结论和现有排版。">${I.type.text}<span>精简文字</span>↗</button>
          <button data-draft="为本页补充有节奏的进入动画，保留原有动画和字体。">${I.play}<span>设计入场节奏</span>↗</button>
          <button data-draft="复制当前页">${I.copy}<span>复制当前页</span><small>本地</small></button>` :
          `<button data-import>${I.upload}<span>导入 PPTX</span></button>`}
        </div>
        <button type="button" class="guide-link" data-guide>使用指南　›</button></div>`;
      $$('[data-draft]',feed).forEach(b=>b.onclick=()=>{ input.value=b.dataset.draft;autosize();input.focus(); });
      $('[data-import]',feed)?.addEventListener('click',()=>pickPptx());
    } else feed.innerHTML = `<div class="feed-empty">${I.spark}<p><b>让 ${esc(who)} 改这一页</b></p>
      <ol class="feed-steps"><li>在画布上选中要改的东西；不选就是整页</li><li>在下面写要求，可以附图片或文件</li><li>按 Enter 发送，改动会实时出现，随时可以撤销</li></ol>
      ${status ? `<p class="dim">${status}</p>` : ''}<button class="link guide-link" data-guide>使用指南</button></div>`;
    $('[data-guide]', feed).onclick = () => guideSheet({ onShortcuts: shortcutsSheet });
    return;
  }
  const firstBlocked = items.find((it) => it.kind === 'job' && it.j.status === 'blocked' && it.j.routing?.mode === 'manual' && it.j.routing.target_agent_id === A.fixedTarget()?.id)?.j.id;
  feed.innerHTML = items.map((it) => {
    if (it.kind === 'cli') return turnMarkup(it);
    if (it.kind === 'msg') return `<div class="msg-agent"><div class="who">${esc(agentName(it.m.message.agent_id) || it.m.message.role)}<time>${relTime(it.m.ts)}</time></div><div class="bubble">${esc(it.m.message.text)}</div></div>`;
    const j = it.j;
    const active = ['queued', 'assigned', 'blocked', 'claimed', 'running', 'needs_input'].includes(j.status);
    const rl = routeLine(j);
    const manual = j.routing?.mode === 'manual';
    const ft = A.fixedTarget();
    const fixedJob = ft && manual && j.routing.target_agent_id === ft.id;
    const stepLabel = fixedJob && j.status === 'running' && j.claimed_session?.startsWith('studio-') && S.connection?.phase === 'working'
      ? A.targetStatus()?.detail : null;
    const blocked = j.status !== 'blocked' || !j.blocked ? ''
      : fixedJob && ['codex','deepseek-harness','antigravity'].includes(ft.id) && S.connection ? `<div class="job-blocked cx-queued">等待 ${esc(ft.name)} 接单<button class="btn sm ghost" data-cancel="${esc(j.id)}">取消任务</button></div>`
      : fixedJob ? `<div class="job-blocked"><b>${esc(ft.name)} 未连接：${esc(j.blocked.message)}</b><span class="dim">任务会一直等 ${esc(ft.name)}，不会交给别人；它连上后自动接手。${firstBlocked === j.id ? `在 ${esc(ft.name)} 里发送下面这句话：` : '同一个项目只需唤醒一次，见上面的指令。'}</span>${firstBlocked === j.id ? wakeHtml({ compact: true }) : ''}<div class="acts"><button class="btn sm ghost" data-cancel="${esc(j.id)}">取消</button></div></div>`
      : `<div class="job-blocked"><b>${esc(j.blocked.message)}</b>${manual ? '<span class="dim">手动指定不会自动换人。</span>' : ''}<div class="acts">${manual ? `<button class="btn sm" data-auto="${esc(j.id)}">改为自动选择</button>` : ''}<button class="btn sm ghost" data-cancel="${esc(j.id)}">取消</button></div></div>`;
    const sc = j.scope || {};
    const scope = sc.kind === 'deck' ? '整份 PPT'
      : sc.kind === 'slides' ? pagesOf(sc.slide_ids)
        : `${pageOf(sc.slide_id)}${sc.kind === 'selection' ? ` · ${sc.element_ids.length} 个元素` : j.region ? ' · 一个区域' : ''}`;
    return `<div class="job st-${j.status}" data-id="${esc(j.id)}">
      <div class="you"><div class="bubble${j.instruction_defaulted ? ' defaulted' : ''}">${esc(j.instruction)}</div>${ATT.jobChips(j)}<button class="scope" data-go="${esc(j.id)}" title="在画布上定位">${esc(scope)}</button></div>
      <div class="job-state"><i></i><span>${fixedJob && j.status === 'blocked' ? `等 ${esc(ft.name)} 连接` : stepLabel || STATUS[j.status] || j.status}${(j.revisions || []).length ? ` · 修订 ${j.revisions.length > 3 ? 'r' + j.revisions.at(-1) + '（共 ' + j.revisions.length + ' 次）' : j.revisions.map((r) => `r${r}`).join('、')}` : ''}${j.claimed_by ? ` · ${esc(agentName(j.claimed_by))}` : ''}${j.mode === 'steer' ? ' · 插话' : ''}</span><time>${relTime(j.created_at)}</time>${active && j.status !== 'blocked' ? `<button class="link" data-cancel="${esc(j.id)}">取消</button>` : ''}</div>
      ${j.animation_brief?`<details class="job-story"><summary>${I.play} ${esc(briefLabel(j.animation_brief))} · ${esc(j.animation_brief.theme||'动画要求')}</summary><p data-user>${esc(j.animation_brief.copy||'使用原稿内容')}</p></details>`:''}
      ${describeJob(j)}
      ${['failed','needs_input'].includes(j.status) && !j.attachments?.length ? `<button class="reuse-text" data-reuse="${esc(j.id)}">按当前选区重新编辑 ↗</button>` : ''}
      ${modelTrace(j, expanded.has(j.id))}
      ${rl ? `<div class="job-route" title="${esc(rl)}">${esc(rl)}</div>` : ''}${blocked}
      ${(j.messages || []).map((m) => `<div class="msg-agent"><div class="bubble">${m.acknowledged ? '已确认补充 · ' : ''}${esc(m.text)}</div></div>`).join('')}
    </div>`;
  }).join('');
  $$('[data-reuse]', feed).forEach(b=>b.onclick=()=>{
    const task=S.jobs.find(j=>j.id===b.dataset.reuse);
    S.animationBrief=task?.animation_brief||null;invalidate('composer');
    input.value=task?.instruction||'';autosize();input.focus();
  });
  $$('[data-feedback]', feed).forEach(b => b.onclick = () => feedback(b.dataset.feedback));
  $$('[data-cancel]', feed).forEach((b) => b.onclick = () => A.cancelJob(b.dataset.cancel));
  $$('[data-auto]', feed).forEach((b) => b.onclick = () => A.rerouteJob(b.dataset.auto, { mode: 'auto' }));
  $$('[data-go]', feed).forEach((b) => b.onclick = () => showJob(S.jobs.find((j) => j.id === b.dataset.go)));
  bindWake(feed);
  ATT.hydrate(feed);
  if (atEnd || items.at(-1)?.kind==='cli' && items.at(-1).phase==='pending') scrollFeedEnd();
});
function scrollFeedEnd() { feed.scrollTop = feed.scrollHeight; }
function showJob(j) {
  if (!j) return;
  const sc = j.scope || {};
  const first = j.stage?.slide_id || sc.slide_id || sc.slide_ids?.find((id) => view().slides.some((s) => s.id === id));
  if (first && view().slides.some((s) => s.id === first)) { A.gotoSlide(first); if (sc.kind === 'selection') A.select(sc.element_ids.filter((id) => curSlide()?.elements.some((e) => e.id === id))); }
}

// composer
const input = $('#composerInput');
onRender('composer', () => {
  window.dispatchEvent(new Event('zuvo:timeline'));
  const slide = curSlide();
  const sc = A.effectiveScope();
  briefChip();
  $('#pitchMode').setAttribute('aria-pressed', !!view()?.theme?.competition);
  const n = sc.kind === 'selection' ? S.selection.length : 0;
  const nums = (ids) => ids.map((id) => slideIndex(id) + 1).filter((x) => x > 0).sort((a, b) => a - b);
  const scopeText = sc.kind === 'deck' ? (view()?.slides.length ? `整份 PPT（${view().slides.length} 页，可增删和调整顺序）` : '整份 PPT（新建）')
    : sc.kind === 'slides' ? `第 ${nums(sc.slide_ids).join('、')} 页`
      : n ? `${n === 1 ? labelOf(slide.elements.find((e) => e.id === S.selection[0])) : `${n} 个元素`} · 第 ${slideIndex() + 1} 页` : S.region ? `第 ${slideIndex() + 1} 页的一个区域` : `第 ${slideIndex() + 1} 页`;
  const box = $('#composerScope');
  const sig = `${sc.kind}|${scopeText}|${n || S.region ? 1 : 0}`;
  if (box.dataset.sig !== sig) { // rebuilt only when it changes: keeps focus and hover stable
    box.dataset.sig = sig;
    box.className = `composer-scope k-${sc.kind}`;
    box.innerHTML = `<button class="scope-pick" type="button" title="选择 Agent 可以改的范围"><span>范围</span><b>${esc(scopeText)}</b>${I.chevron}</button>${n || S.region ? `<button class="x" title="改成整页">${I.close}</button>` : ''}`;
    $('.x', box)?.addEventListener('click', () => A.select([]));
    $('.scope-pick', box).addEventListener('click', (ev) => openScopeMenu(ev.currentTarget));
  }
  const { working, listening } = A.agentOnline();
  $('#steerWrap').hidden = !working || usesReview(S.provider);
  const who = A.fixedTarget()?.name || 'Agent';
  input.placeholder = sc.kind === 'deck' ? (view()?.slides.length ? `告诉 ${who} 整份 PPT 要怎么改…` : `告诉 ${who} 这份 PPT 讲什么、给谁看…`)
    : sc.kind === 'slides' ? `告诉 ${who} 这几页要怎么改…`
      : n || S.region ? `告诉 ${who} 怎么改选中的部分…` : listening || working || isCli(S.provider) ? `告诉 ${who} 这一页要怎么改…` : `先写下来，${who} 连上后会接着做…`;
});
// Scope is a visible, explicit choice: the Agent never gets more than what is picked here.
function openScopeMenu(anchor) {
  const v = view(); const has = !!v?.slides.length;
  const k = S.scope.kind;
  openMenu([
    { label: '选中的内容或当前页', hint: '默认', checked: k === 'auto', icon: k === 'auto' ? I.check : '', disabled: !has, fn: () => A.setScope('auto') },
    { label: '选几页…', checked: k === 'slides', icon: k === 'slides' ? I.check : '', disabled: !has, fn: pickPagesSheet },
    { label: '整份 PPT', hint: '可新建、删除、调整顺序', checked: k === 'deck' || !has, icon: k === 'deck' || !has ? I.check : '', fn: () => A.setScope('deck') },
  ], anchor, { className: 'scope-menu' });
}
function pickPagesSheet() {
  const v = view(); if (!v?.slides.length) return;
  const pre = new Set(S.scope.kind === 'slides' ? S.scope.slide_ids : [S.slideId]);
  const { host, close } = openSheet(`<h2>让 Agent 改哪几页</h2><p class="dim">只有勾选的页面会被修改；Agent 也可以在这几页之间新建页面。</p>
    <form id="ppForm"><div class="pp-grid">${v.slides.map((s, i) => `<label class="pp-item"><input type="checkbox" value="${esc(s.id)}"${pre.has(s.id) ? ' checked' : ''}><span class="pp-n">${i + 1}</span><span class="pp-t">${esc(s.title || labelOf(s.elements.find((e) => e.text || e.runs)) || '未命名')}</span></label>`).join('')}</div>
    <p class="field-err" id="ppErr"></p><div class="sheet-acts"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">确定</button></div></form>`);
  $('#ppForm', host).onsubmit = (ev) => {
    ev.preventDefault();
    const ids = $$('input:checked', host).map((x) => x.value);
    if (!ids.length) { $('#ppErr', host).textContent = '至少选一页。'; return; }
    A.setScope('slides', ids); close();
  };
}

// route picker: automatic (default) or one named agent; never a silent fallback
$('#agentChoice').onclick = e => {
  const id = e.target.closest('button')?.dataset.provider;
  if (!id || !S.sessions[id] || S.provider === id || S.modelUpdate) return;
  S.provider = id; S.waking = '';
  safeSet('zuvo.agent.' + S.projectId, id);
  $('#codexModels').open = false;
  invalidate('route','feed','composer','top');
};
const routeAgent = $('#routeAgent'), routeSession = $('#routeSession'), routeNote = $('#routeNote');
const capName = { ppt_editing: '编辑', visual_design: '设计', research: '研究', coding: '代码', office_validation: 'Office 实测' };
const routeStatus = $('#routeStatus'), routeLabel = $('#routeLabel'), wakeBar = $('#wakeBar');
onRender('route', () => {
  const ts = A.targetStatus();
  routeAgent.hidden = !!ts; routeStatus.hidden = !ts;
  const pill = $('#askPill span');
  if (pill) pill.textContent = ts ? `交给 ${ts.name}` : '让 Agent 改';
  const dock = $('#codexDock');
  const direct = !!(A.directTarget(ts?.id) && S.connection);
  $('#agentChoice').hidden = !direct || !S.sessions.dsh;
  for (const b of $$('#agentChoice button')) {
    b.setAttribute('aria-pressed',String(b.dataset.provider === S.provider));
    const session = S.sessions[b.dataset.provider];
    b.dataset.active = !S.connected ? 'switching' : b.dataset.provider === 'codex' && session?.phase === 'ready' && !session.listening && !['responded','edited'].includes(session.health?.state)
      ? session.health?.state || 'local' : session?.phase || 'off';
    b.toggleAttribute('data-detected',!!session?.installed);
    b.toggleAttribute('data-connected',S.connected && session?.phase==='ready' && (!!session.connected||session.auth==='signed_in'));
    b.disabled = !!S.modelUpdate || (usesReview(S.provider) && S.connection?.phase==='working');
  }
  dock.classList.toggle('cx-dock', direct);
  renderImages(direct && S.connected && !isCli(S.provider));
  $('#attachBtn').hidden=false;
  renderMaterials();
  if (usesReview(S.provider)) $('#steerChk').checked = false;
  if (!direct) $('#codexModels').hidden = true;
  routeLabel.hidden = direct;
  if (direct) {
    routeSession.hidden = true;
    if (S.provider === 'api') renderApi();
    else if (isCli(S.provider)) renderCli(ts);
    else renderConnection(ts);
    return;
  }
  delete routeStatus.dataset.key;
  routeNote.hidden = false;
  if (ts) {
    if (!S.connected) {
      routeSession.hidden = true;
      routeStatus.className = 'route-status st-pending';
      routeStatus.textContent = 'Studio 正在重新连接…';
      routeNote.textContent = '暂时无法确认 Agent 状态';
      wakeBar.hidden = true;
      return;
    }
    routeLabel.textContent = '交给';
    routeSession.hidden = true;
    routeStatus.className = `route-status st-${ts.kind}`;
    routeStatus.innerHTML = `<b>${esc(ts.name)}</b><i></i><span>${esc(ts.label)}</span>`;
    routeStatus.title = ts.note || ts.label;
    routeNote.textContent = (ts.note || '').replace(/在 \S+ 里说：“等待 zuoyi-ppt 项目 .*? 的 Studio 任务”。/, '');
    routeNote.className = `route-note${ts.warn ? ' warn' : ''}`;
    routeAgent.dataset.sig = '';
    const needWake = ['none', 'offline', 'idle'].includes(ts.kind);
    const wsig = needWake ? `${S.projectId}|${ts.kind}` : '';
    if (wakeBar.dataset.sig !== wsig) { wakeBar.dataset.sig = wsig; wakeBar.innerHTML = needWake ? wakeHtml() : ''; bindWake(wakeBar); }
    wakeBar.hidden = !needWake;
    return;
  }
  wakeBar.hidden = true;
  const r = A.currentRouting();
  const agents = [...S.agents].sort((a, b) => (Number(!!b.online) - Number(!!a.online)) || String(a.name).localeCompare(String(b.name)));
  const sig = JSON.stringify([r, agents.map((a) => [a.agent_id, a.online, a.state, a.skills, a.capabilities, a.sessions?.map((x) => [x.session_id, x.online])])]);
  if (routeAgent.dataset.sig === sig) return;
  routeAgent.dataset.sig = sig;
  routeAgent.innerHTML = `<option value="">自动选择</option>` + agents.map((a) => `<option value="${esc(a.agent_id)}">${esc(a.name)} · ${a.online ? (a.state === 'working' ? '工作中' : '在线') : '离线'}</option>`).join('')
    + (r.mode === 'manual' && !agents.some((a) => a.agent_id === r.target_agent_id) ? `<option value="${esc(r.target_agent_id)}">${esc(r.target_agent_id)} · 未注册</option>` : '');
  routeAgent.value = r.mode === 'manual' ? r.target_agent_id : '';
  const a = r.mode === 'manual' ? agents.find((x) => x.agent_id === r.target_agent_id) : null;
  const sessions = a?.sessions || [];
  routeSession.hidden = !sessions.length;
  routeSession.innerHTML = `<option value="">任一会话</option>` + sessions.map((x) => `<option value="${esc(x.session_id)}">${esc(x.label || x.session_id)}${x.online ? '' : '（未在等待）'}</option>`).join('');
  routeSession.value = r.target_session_id || '';
  if (r.mode !== 'manual') { routeNote.textContent = '系统按能力、Skill、在线状态和负载选择，并在任务里写明原因。'; routeNote.className = 'route-note'; return; }
  if (!a) { routeNote.textContent = '这个 Agent 还没在本机出现过。任务会显示受阻，不会交给别人。'; routeNote.className = 'route-note warn'; return; }
  const caps = [...new Set([...(a.capabilities?.declared || []), ...Object.keys(a.capabilities?.verified || {})])].map((c) => `${capName[c] || c}${a.capabilities?.verified?.[c] ? '✓' : ''}`).join('、') || '未声明';
  const skills = (a.skills || []).map((s) => `${s.name} ${s.version || ''}${s.status === 'outdated' ? '（旧版）' : ''}`).join('、') || '未声明 Skill';
  routeNote.textContent = `${a.online ? '' : '离线：任务会显示受阻，等它回来，不会转给别人。'}能力：${caps}（✓ 为已验证）· ${skills}${(a.tools_observed || []).length ? ` · 实际用过：${a.tools_observed.join('/')}` : ''}`;
  routeNote.className = `route-note${a.online ? '' : ' warn'}`;
});
routeAgent.onchange = () => { A.setRouting(routeAgent.value ? { mode: 'manual', target_agent_id: routeAgent.value } : { mode: 'auto' }); routeAgent.dataset.sig = ''; invalidate(); };
routeSession.onchange = () => { const r = A.currentRouting(); const next = { ...r }; if (routeSession.value) next.target_session_id = routeSession.value; else delete next.target_session_id; A.setRouting(next); routeAgent.dataset.sig = ''; invalidate(); };
[routeAgent, routeSession, $('#codexModels')].forEach((el) => el.addEventListener('keydown', (e) => e.stopPropagation()));
function autosize() { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 180)}px`; }
input.addEventListener('input', autosize);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
  if (e.key === 'Escape') input.blur();
  e.stopPropagation();
});
function editStory(initial){
  storyEditor({initial, send, library:draft=>openLibrary('motion',{draft})});
}
$('#pitchMode').onclick=togglePitchMode;
$('#storyStart').onclick=()=>editStory();
$('#storyStart').insertAdjacentHTML('afterbegin',I.play);
$('[data-story-edit]').onclick=()=>editStory();
$('[data-story-remove]').onclick=()=>{S.animationBrief=null;invalidate('composer');input.focus();};
window.addEventListener('zuvo:story',e=>editStory(e.detail));
$('#composerSend').onclick = send;
$('#materialsFolder').onclick=materialsSheet;
$('#callouts').onclick=openCallouts;
ATT.setupComposer();
ATT.onTrayChange(() => $('.composer-box').classList.toggle('has-files', ATT.count() > 0));
let sending = false;
async function send() {
  const reference=S.animationBrief;
  const text = input.value.trim() || (reference?instructionFor(reference):'');
  if (!S.store || sending || (!text.trim() && !ATT.count())) return;
  sending = true;
  const project=S.projectId, provider=S.provider, materials=S.materials?.ref;
  const scope=JSON.stringify(A.effectiveScope());
  const images=taskImages(reference,A.effectiveScope());
  input.readOnly = true; $('#composerSend').disabled = true;
  try {
    const st=await ATT.prepare();
    if (!st) return;
    if (st.block) {toast(st.block,{kind:'err'});return;}
    if (project!==S.projectId || reference!==S.animationBrief || provider!==S.provider || materials!==S.materials?.ref ||
        images!==taskImages(reference,A.effectiveScope()) || scope!==JSON.stringify(A.effectiveScope())) {
      toast('范围、模型或素材目录已变化，附件已保留，请确认后重新发送。',{kind:'err'});return;
    }
    if(provider==='agy' && ['off','error'].includes(S.connection?.phase)){
      await changeConnection('login');
      if(project!==S.projectId||provider!==S.provider||!['ready','connecting','working'].includes(S.connection?.phase))return;
    }
    if (await A.sendInstruction(text,{steer:$('#steerChk').checked,attachments:st.ids,reference}) && project===S.projectId){
      if(S.animationBrief===reference)S.animationBrief=null;
      invalidate('composer');
      input.value='';autosize();ATT.sent(st.ids);requestAnimationFrame(scrollFeedEnd);
    }
  } finally {sending=false;input.readOnly=false;$('#composerSend').disabled=false;}
}

// ---------------------------------------------------------------- log
function logEvent(e, lat) {
  let text, who = e.actor?.kind || 'sys';
  switch (e.op) {
    case 'job': text = `指令 ${STATUS[e.job.status] || e.job.status}：${e.job.instruction.slice(0, 40)}`; who = 'sys'; break;
    case 'agent': text = `${e.agent.name} ${{ listening: '待命', working: '工作中', idle: '空闲' }[e.agent.state] || e.agent.state}`; who = 'sys'; break;
    case 'message': text = e.message.text.slice(0, 120); who = 'agent'; break;
    default: {
      const el = e.element_id ? (curSlide()?.elements.find((x) => x.id === e.element_id) || e.after) : null;
      const verb = { add_slide: '新增页面', delete_slide: '删除页面', move_slide: '移动页面', set_slide: '修改页面', add_element: '新增', update_element: '修改', delete_element: '删除', set_deck: '修改演示文稿' }[e.op];
      text = `${verb}${el ? ` ${labelOf(el)}` : ''}${e.changed ? `（${e.changed.join('、')}）` : ''}`;
    }
  }
  addLog(who, text, `r${e.revision ?? '–'} · ${lat} ms`);
}
function addLog(who, text, meta = '') {
  const li = document.createElement('li');
  li.innerHTML = `<span class="lw ${who}">${who === 'agent' ? 'Agent' : who === 'human' ? '你' : '系统'}</span><span class="lt">${esc(text)}</span><span class="lm">${esc(meta)}</span>`;
  const log = $('#log'); log.prepend(li);
  while (log.children.length > 400) log.lastChild.remove();
  const l = [...S.latencies].sort((a, b) => a - b);
  if (l.length) $('#latency').textContent = `同步延迟 中位 ${l[Math.floor(l.length * 0.5)]} ms · 95% ${l[Math.floor(l.length * 0.95)]} ms`;
}
// 历史 tab: 修改历史 (undoable document steps) | 活动 (status stream, never undoable)
function setLogView(v) {
  logView = v; safeSet('zppt.logview', v);
  $$('#logSeg .seg-b').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-selected', String(b.dataset.v === v)); });
  $('#histWrap').hidden = v !== 'hist'; $('#actWrap').hidden = v !== 'act';
  if (histShown() && histStale && S.projectId) { histStale = false; HX.refreshHistory({ soon: false }); }
}
$('#logSeg').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) setLogView(b.dataset.v); };
HX.setupHistory();
$('#checkBtn').onclick = async () => { await S.store.settle(); const v = await api(`/projects/${S.projectId}/validate`); issuesSheet(v.issues, false); };

// ---------------------------------------------------------------- keyboard
addEventListener('keydown', (ev) => {
  if ($('#sheet').classList.contains('on') || $('#menu').classList.contains('on')) return;
  const mod = ev.ctrlKey || ev.metaKey;
  const k = ev.key.toLowerCase();
  // global, even while typing
  if (mod && k === '\\') { togglePanel(); ev.preventDefault(); return; }
  if (mod && k === 'k') { ev.preventDefault(); openCommands(); return; }
  if (mod && k === 'e') { exportDeck(); ev.preventDefault(); return; }
  if (ev.key === 'F5') { $('#presentBtn').click(); ev.preventDefault(); return; }
  if (isTyping()) return;
  const sel = S.selection.length > 0;
  if (mod && k === 'z') { (ev.shiftKey ? A.redo : A.undo)(); ev.preventDefault(); return; }
  if (mod && k === 'y') { A.redo(); ev.preventDefault(); return; }
  if (mod && k === 'a') { selectAllOnPage(); ev.preventDefault(); return; }
  if (mod && k === 'c') { A.copySelection(); return; }
  if (mod && k === 'x') { if (A.copySelection()) A.deleteSelection(); ev.preventDefault(); return; }
  if (mod && k === 'v') { A.paste(); ev.preventDefault(); return; }
  if (mod && k === 'd') { A.duplicateSelection(); ev.preventDefault(); return; }
  if (mod && k === 'l') { A.toggleLock(); ev.preventDefault(); return; }
  if (mod && ev.key === ']') { A.setZ(ev.shiftKey ? 'front' : 'forward'); ev.preventDefault(); return; }
  if (mod && ev.key === '[') { A.setZ(ev.shiftKey ? 'back' : 'backward'); ev.preventDefault(); return; }
  if (mod && ev.key === 'Enter') { A.addSlide(); ev.preventDefault(); return; }
  if (mod && (k === '0')) { fitView({ animate: true }); ev.preventDefault(); return; }
  if (mod && (k === '1')) { zoomTo(1, undefined, undefined, { animate: true }); ev.preventDefault(); return; }
  if (mod && (k === '=' || k === '+')) { zoomBy(1.25); ev.preventDefault(); return; }
  if (mod && k === '-') { zoomBy(0.8); ev.preventDefault(); return; }
  if (mod) return;
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel) { A.deleteSelection(); ev.preventDefault(); return; }
  if (ev.key === 'Escape') { closeMenu(); if (sel || S.region) A.select([]); return; }
  if (ev.key === '/') { if (!openAsk()) { setTab('agent', { open: true }); input.focus(); } ev.preventDefault(); return; }
  if (ev.key === 'Enter' && sel) { if (editSelectedText()) ev.preventDefault(); return; }
  if (ev.key === '?') { guideSheet({ onShortcuts: shortcutsSheet }); return; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (arrows && sel) { const f = ev.shiftKey ? 10 : 1; A.nudge(arrows[0] * f, arrows[1] * f); ev.preventDefault(); return; }
  if ((ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' || ev.key === 'PageUp') && !sel) { A.stepSlide(-1); ev.preventDefault(); return; }
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowRight' || ev.key === 'PageDown') && !sel) { A.stepSlide(1); ev.preventDefault(); return; }
  if (ev.key === 'Home') { A.gotoSlide(view()?.slides[0]?.id); ev.preventDefault(); }
  if (ev.key === 'End') { A.gotoSlide(view()?.slides.at(-1)?.id); ev.preventDefault(); }
});

function shortcutsSheet() {
  const rows = [
    ['切换页面', '↑ ↓ 或 PageUp PageDown'], ['新页面', `${MOD} Enter`],
    ['框选（压在图片上也行）', `按住 ${MOD} 拖动；加 Shift 添加到已选`], ['加选 / 减选', `Shift 或 ${MOD} 单击`],
    ['微调位置', '方向键，加 Shift 一次 10 px'], ['拖动时只沿一个方向', '按住 Shift'], ['拖动时不吸附', '按住 Alt'], ['缩放图片时不保持比例', '按住 Shift'],
    ['改文字', '双击，或选中后按 Enter'], ['让 Agent 改选中的部分', '/'],
    ['撤销 / 重做', `${MOD} Z / ${MOD} Shift Z`], ['复制 / 粘贴 / 再制', `${MOD} C / V / D`], ['全选本页', `${MOD} A`], ['锁定', `${MOD} L`], ['层级', `${MOD} [ ]，加 Shift 到底或到顶`],
    ['缩放画布', `${MOD} 滚轮，或 ${MOD} + / −`], ['适应窗口 / 100%', `${MOD} 0 / ${MOD} 1`], ['平移画布', '按住空格拖动'],
    ['收起面板', `${MOD} \\`], ['导出 PPTX', `${MOD} E`], ['演示', 'F5'],
  ];
  openSheet(`<h2>快捷键</h2><dl class="keys">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="sheet-acts"><button class="btn primary" data-close>好</button></div>`);
}

// Leaving with unsent edits: flush them first.
addEventListener('pagehide', () => S.store?.flush());
// The native shell checks this before stopping its private service.
window.zuvoClosing = () => {
  if (document.activeElement?.isContentEditable) document.activeElement.blur();
  S.store?.flush();
  if (S.store?.pending.length || S.store?.draft.size) return 'saving';
  return S.jobs.some(j => ['running','claimed'].includes(j.status)) ? 'busy' : 'ok';
};
addEventListener('beforeunload', (e) => { if (S.store?.pending.length || S.store?.draft.size) { S.store.flush(); e.preventDefault(); } });

const displayDesignHub=(initial={})=>openHub({initial,library:openLibrary,onUse:async result=>{
  if (result.project !== S.projectId) await switchProject(result.project);
  else await resync();
  A.gotoSlide(result.slides[0]);
} });
$('#hubBtn').onclick=()=>displayDesignHub();
addEventListener('zuvo:hub',e=>displayDesignHub(e.detail));

$('#openPptx').innerHTML = I.upload + '<span>导入 PPTX</span>';
$('#openPptx').onclick = () => pickPptx();
setupTimeline({ setTab });
function openCommands() {
  if (!S.store) return newProjectSheet();
  const commands = [
    ['图表',()=>openCharts(),'Charts 数据 Excel CSV 柱状图 饼图 折线图'],
    ['实拍片源与选片指引…',()=>openSceneGuide(),'视频 航拍 交互设计 指引'],
    ['动画编排',()=>editStory(),'主题 文案 主图 配图 Agent'],['设计库',()=>openLibrary(),'参考 作品 转场 交互 设计 模板'],
    ['字体库',()=>openFonts(),'已导入 字体 试写'],['封面题字',()=>openCoverEditor(),'书法 字效 标题'],
    ['导入字体',()=>openFonts({pick:true})],['原生动画',()=>openOfficeLibrary(),'进入 强调 退出 路径 PowerPoint'],
    ['背景图片',A.setBackgroundImage],['找图',A.findImage,'图片 互联网 素材'],['关联素材目录',materialsSheet,'文件夹 工作区'],
    ['静态技法',()=>openLibrary('static'),'组件 组合 排版 资料 图表 边框'],['风格方向',()=>openLibrary('dirs')],['国赛路演',()=>openLibrary('dirs',{query:'国赛路演'}),'双创 挑战杯 创新创业 竞赛 pitch'],['导出 PDF',()=>{$('#deliverBtn').click();$('#sheet.on [data-delivery=pdf]')?.click();}],
    ['导入 PPTX', () => pickPptx()], ['导入 HTML…',()=>pickHtml()], ['新建项目', newProjectSheet], ['从本页放映', () => $('#presentBtn').click()],
    ['导出 PPTX', () => exportDeck()], ['交付核对 · 离线 HTML · PowerPoint PPSX', () => $('#deliverBtn').click()], ['编辑动画', () => setTab('motion',{open:true})],
    ['修改历史', () => setTab('log',{open:true})], ['复制当前页', () => A.duplicateSlide()],
    ...view().slides.map((s,i) => [`第 ${i+1} 页 · ${s.title || s.elements.find(e=>e.text)?.text?.slice(0,40) || s.id}`, () => A.gotoSlide(s.id)]),
  ];
  const {host, close} = openSheet(`<div class="cmdk"><input autofocus placeholder="搜索操作、页码或标题" aria-label="快速操作"><div></div></div>`);
  const field=$('input',host), list=$('.cmdk > div',host);
  let active=0;
  const mark=()=>$$('button',list).forEach((b,i)=>b.classList.toggle('active',i===active));
  const filter=()=>{
    const q=field.value.trim().toLowerCase();
    const hits=commands.filter(([name,,alias])=>[name,translate(name),alias].join(' ').toLowerCase().includes(q));
    if(q)hits.push(['在设计库中搜索',()=>openLibrary('motion',{query:q})],['在字体库中搜索',()=>openFonts({query:q})]);
    list.innerHTML=hits.map(([name])=>`<button type="button">${esc(name)}</button>`).join('');
    $$('button',list).forEach((b,i)=>b.onclick=()=>{close();hits[i][1]();});
    active=0;list.scrollTop=0;mark();
  };
  field.oninput=filter;
  field.onkeydown=e=>{
    if(e.isComposing)return;
    const buttons=$$('button',list);
    if(e.key==='Enter'){e.preventDefault();buttons[active]?.click();}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
      mark();buttons[active].scrollIntoView({block:'nearest'});
    }
  };
  filter();
}
$('#commands').onclick=openCommands;
boot().then(startUpdateCheck).catch((e) => toast(`打不开：${e.message}`, { kind: 'err', ms: 8000 }));

// ---------------------------------------------------------------- insert bar (APP-022c)
// Plain manual editing: works with no Agent connected; each insert is one undoable step.
{
  const bar = $('#insertBar');
  const ic = { chart:I.type.chart, font:'<span class="type-icon" aria-hidden="true">Aa</span>',cover:'<span class="ct-glyph" aria-hidden="true">书</span>',video: I.play, text: I.type.text, image: I.type.image, library: I.book, bg: I.type.slide };
  ic.interactive=I.spark;
  for (const b of $$('[data-ins]', bar)) b.insertAdjacentHTML('afterbegin',ic[b.dataset.ins]);
  bar.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ins]'); if (!b) return;
    const k = b.dataset.ins;
    if (k === 'text') A.insertElement('text');
    else if (k === 'video') openMenu([
      { label: '全屏视频场景…', icon: I.play, fn: () => A.insertVideo({ scene:true }) },
      { label: '插入视频…', icon: I.play, fn: () => A.insertVideo() },
      { label: '导入背景视频…', icon: I.play, fn: () => A.insertVideo({ background: true }) },
      { label: '实拍片源与选片指引…', icon:I.book, fn:()=>openSceneGuide() },
    ], b);
    else if (k === 'image') openMenu([{ label: '本地图片…', icon: I.upload, fn: () => A.insertImage() }, { label: '找图（开放许可图库）…', icon: I.type.image, fn: () => A.findImage() }], b);
    else if (k === 'chart') openCharts();
    else if (k === 'interactive') openMenu([
      {label:'利润试算…',icon:I.type.chart,fn:()=>scenarioEditor()},
      {label:'页内导航…',icon:I.chevron,fn:navigationEditor},
      {label:'交互设计指引…',icon:I.book,fn:()=>openSceneGuide('interactive')}
    ],b);
    else if (k === 'font') openFonts();
    else if (k === 'cover') openCoverEditor();
    else if (k === 'library') openLibrary();
    else if (k === 'bg') {
      const s = curSlide(); if (!s) return;
      openMenu([
        { label: '导入背景视频…', icon: I.play, fn: () => A.insertVideo({ background: true }) },
        ...s.elements.filter(e => e.type === 'video' && e.layer === 'background').map(e => ({
          label: '编辑背景视频 · ' + e.id, fn: () => { A.select([e.id]); $('[data-tab="design"]').click(); },
        })),
        { label: '背景图片…', icon: I.type.image, fn: A.setBackgroundImage },
        ...(typeof s.background === 'object' ? [{ label: '去掉背景图片', fn: A.clearBackgroundImage }] : []),
        { label: '背景颜色：在「设计」面板里改', fn: () => { A.select([]); $('[data-tab="design"]')?.click(); } },
      ], b);
    }
  });
}
