// Every user-level command lives here so the canvas, menus, inspector and
// keyboard all do exactly the same thing.
import { pageCommand } from './page-command.js';
import { filmOps, filmSetup } from './film.js';
import { confirmPage, propose } from './review.js';
import {cliLabel} from './connectors.js';
import { cliProviders, isCli, usesReview } from './cli.js';
import { taskImages } from './image-generation.js';
import { chatOnly, beginTurn } from './cli-thread.js';
import { S, esc, openSheet, TOKEN, api, view, curSlide, slideIndex, invalidate, toast, uid, clamp } from './core.js';

const store = () => S.store;
const elementsOf = (ids) => { const s = curSlide(); return ids.map((id) => s?.elements.find((e) => e.id === id)).filter(Boolean); };
const strip = (el) => { const { rev, ...rest } = el; return structuredClone(rest); };

export function select(ids, { region = null } = {}) {
  S.selection = [...new Set(ids)]; S.region = region;
  invalidate('canvas', 'panel', 'composer');
}
export function gotoSlide(id) {
  if (!id || id === S.slideId) return;
  S.slideId = id; S.selection = []; S.region = null;
  invalidate('canvas', 'rail', 'panel', 'composer', 'history', 'live');
}
export function stepSlide(d) {
  const v = view(); if (!v?.slides.length) return;
  const i = clamp(slideIndex() + d, 0, v.slides.length - 1);
  gotoSlide(v.slides[i].id);
}

// ---------------------------------------------------------------- elements
export function deleteSelection() {
  const els = elementsOf(S.selection).filter((e) => !e.locked);
  if (!els.length) return;
  store().commit(els.map((e) => ({ op: 'delete_element', element_id: e.id })), 'delete');
  select([]);
  toast(els.length > 1 ? `已删除 ${els.length} 个元素` : '已删除', { action: { label: '撤销', fn: undo } });
}
let clipboard = null;
export function copySelection() {
  const els = elementsOf(S.selection); if (!els.length) return false;
  clipboard = els.map(strip);
  return true;
}
export function paste({ offset = 16 } = {}) {
  const s = curSlide(); if (!clipboard?.length || !s) return;
  const ids = [];
  const pasteIds = new Map(clipboard.map(el=>[el.id,uid(el.type.slice(0,3))]));
  const ops = clipboard.map((el) => {
    const id = pasteIds.get(el.id); ids.push(id);
    const sameSlide = s.elements.some((e) => e.id === el.id);
    return { op: 'add_element', slide_id: s.id, element: { ...structuredClone(el), id, locked: undefined, x: el.x + (sameSlide ? offset : 0), y: el.y + (sameSlide ? offset : 0) } };
  });
  ops.forEach((o) => {
    delete o.element.locked;
    for(const m of [o.element.motion].flat()) if (m?.clickTarget) {
      if(pasteIds.has(m.clickTarget)) m.clickTarget=pasteIds.get(m.clickTarget);
      else if(!s.elements.some(e=>e.id===m.clickTarget)) delete m.clickTarget;
    }
  });
  clipboard = clipboard.map((el) => ({ ...el, x: el.x + offset, y: el.y + offset }));
  store().commit(ops, 'paste');
  select(ids);
}
export function duplicateSelection() { if (copySelection()) paste(); }

export function setZ(where) {
  const s = curSlide(); const els = elementsOf(S.selection); if (!els.length) return;
  const n = s.elements.length;
  const ops = els.map((e) => {
    const i = s.elements.indexOf(e);
    const z = { front: n - 1, back: 0, forward: Math.min(n - 1, i + 1), backward: Math.max(0, i - 1) }[where];
    return { op: 'update_element', element_id: e.id, props: {}, z };
  });
  if (where === 'back' || where === 'forward') ops.reverse();
  store().commit(ops, `z ${where}`);
}
export function toggleLock() {
  const els = elementsOf(S.selection); if (!els.length) return;
  const lock = !els.every((e) => e.locked);
  store().commit(els.map((e) => ({ op: 'update_element', element_id: e.id, props: { locked: lock } })), lock ? 'lock' : 'unlock');
}
export function nudge(dx, dy) {
  const ops = elementsOf(S.selection).filter(e => !e.locked).map(e => ({
    op: 'update_element', element_id: e.id, props: { x: Math.round(e.x + dx), y: Math.round(e.y + dy) },
  }));
  store().commit(ops, 'nudge');
}
export function align(how) {
  const els = elementsOf(S.selection).filter((e) => !e.locked); if (!els.length) return;
  const one = els.length === 1;
  const box = one ? { x: 0, y: 0, w: 1280, h: 720 } : union(els);
  const ops = els.map((e) => {
    const p = {};
    if (how === 'left') p.x = box.x; if (how === 'right') p.x = box.x + box.w - e.w; if (how === 'center') p.x = box.x + (box.w - e.w) / 2;
    if (how === 'top') p.y = box.y; if (how === 'bottom') p.y = box.y + box.h - e.h; if (how === 'middle') p.y = box.y + (box.h - e.h) / 2;
    for (const k in p) p[k] = Math.round(p[k]);
    return { op: 'update_element', element_id: e.id, props: p };
  });
  store().commit(ops, `align ${how}`);
}
export function distribute(axis) {
  const els = elementsOf(S.selection).filter((e) => !e.locked); if (els.length < 3) return;
  const [pos, size] = axis === 'h' ? ['x', 'w'] : ['y', 'h'];
  const sorted = [...els].sort((a, b) => a[pos] - b[pos]);
  const first = sorted[0], last = sorted[sorted.length - 1];
  const total = sorted.reduce((t, e) => t + e[size], 0);
  const gap = (last[pos] + last[size] - first[pos] - total) / (sorted.length - 1);
  let at = first[pos];
  const ops = sorted.map((e) => { const op = { op: 'update_element', element_id: e.id, props: { [pos]: Math.round(at) } }; at += e[size] + gap; return op; });
  store().commit(ops, `distribute ${axis}`);
}
export function union(els) {
  const x = Math.min(...els.map((e) => e.x)), y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
}

// ---------------------------------------------------------------- slides
export function addSlide() {
  const v = view(); const id = uid('s');
  const cur = v.slides.find((s) => s.id === S.slideId);
  store().commit([{ op: 'add_slide', slide_id: id, index: slideIndex() + 1, ...(cur?.background ? { background: cur.background } : {}) }], 'add slide');
  gotoSlide(id);
}
export function duplicateSlide(id = S.slideId) {
  const v = view(); const i = v.slides.findIndex((s) => s.id === id); if (i < 0) return;
  const src = v.slides[i]; const nid = uid('s');
  const ops = [{ op: 'add_slide', slide_id: nid, index: i + 1, title: src.title || '', ...(src.background ? { background: src.background } : {}), ...(src.transition ? { transition: src.transition } : {}) }];
  const ids = new Map(src.elements.map(e=>[e.id,uid(e.type.slice(0,3))]));
  for (const el of src.elements) {
    const copy = { ...strip(el),id:ids.get(el.id) };
    for (const m of [copy.motion].flat()) if(m?.clickTarget && ids.has(m.clickTarget))m.clickTarget=ids.get(m.clickTarget);
    ops.push({op:'add_element',slide_id:nid,element:copy});
  }
  store().commit(ops, 'duplicate slide');
  gotoSlide(nid);
}
export function deleteSlide(id = S.slideId) {
  const v = view(); const i = v.slides.findIndex((s) => s.id === id); if (i < 0) return;
  if (id === S.slideId) { const nb = v.slides[i + 1] || v.slides[i - 1]; S.slideId = nb?.id || null; S.selection = []; S.region = null; }
  store().commit([{ op: 'delete_slide', slide_id: id }], 'delete slide');
  invalidate('canvas', 'rail', 'panel', 'composer');
  toast(`已删除第 ${i + 1} 页`, { action: { label: '撤销', fn: async () => { await undo(); S.slideId = id; invalidate(); } } });
}
export function moveSlide(id, index) { store().commit([{ op: 'move_slide', slide_id: id, index }], 'move slide'); }

// ---------------------------------------------------------------- history
let historyQueue=Promise.resolve();
function history(kind) {
  const session=store(), project=S.projectId;
  const perform=async()=>{
    await session.settle();
    if(store()!==session||project!==S.projectId)return;
    try { await api(`/projects/${project}/${kind}`, { method:'POST',body:JSON.stringify({single:true}) }); }
    catch (e) {
      const code=e.info?.code;
      toast(code==='NOTHING_TO_UNDO'?'没有可撤销的操作':code==='NOTHING_TO_REDO'?'没有可重做的操作'
        :code==='UNDO_CONFLICT'?'该项有后续修改或任务仍在运行，请在历史中查看。':e.message,{kind:code?'info':'err'});
    }
  };
  historyQueue=historyQueue.then(perform,perform);
  return historyQueue;
}
export const undo = () => history('undo');
export const redo = () => history('redo');

// ---------------------------------------------------------------- agent
// The built-in picker can also target one-shot proposals. External fixed
// routes always stay with the server's named agent.
export const directTarget = id => ['codex','deepseek-harness','antigravity','api-agent'].includes(id) || isCli(id);
export function fixedTarget() {
  const id = S.studio?.target_agent_id;
  if (S.provider==='agy' && S.sessions.agy && ['codex','deepseek-harness'].includes(id))
    return {id:'antigravity',name:'Antigravity'};
  if (isCli(S.provider) && S.sessions[S.provider] && ['codex','deepseek-harness'].includes(id))
    return {id:S.provider,name:cliProviders[S.provider].name};
  if (S.provider === 'api' && S.sessions.api && ['codex','deepseek-harness'].includes(id)) return {id:'api-agent',name:'API'};
  if (S.sessions.dsh && ['codex','deepseek-harness'].includes(id)) return S.provider==='dsh'
    ? { id:'deepseek-harness', name:'DeepSeek Harness' } : { id:'codex',name:'Codex' };
  return id ? { id, name:S.studio.target_name || id } : null;
}
const isUp = (a) => !!a && a.online !== false && Date.now() - (a.last_seen || 0) < 90000;
// The fixed agent's connection, for the Studio: kind none|offline|idle|listening|working
export function targetStatus() {
  const t = fixedTarget();
  if (!t) return null;
  const a = S.agents.find((x) => x.agent_id === t.id);
  const sk = a?.skills?.find((s) => s.name === 'zuoyi-ppt');
  const outdated = sk?.status === 'outdated' ? `${t.name} 的 Skill 是 ${sk.version}，需要更新：运行 Install-Zuoyi-PPT.bat，再重启 ${t.name}。` : '';
  // A desktop session in another project is not a listener for this deck.
  if (directTarget(t.id) && S.connection) {
    const { phase, listening, error } = S.connection;
    const job = S.jobs.some(j => ['claimed', 'running'].includes(j.status) && j.claimed_by === t.id);
    const status = (kind, label, note = '') => ({ ...t, kind, label: t.name + ' ' + label, detail: label, note, warn: kind === 'error' });
    if (isCli(t.id)) {
      const kind=phase==='ready'?(S.connection.connected?'listening':'manual'):phase==='working'?'working':phase==='error'?'error':'connecting';
      return status(kind,cliLabel(S.connection));
    }
    if (phase === 'working') {
      const steps = { waiting: '等待响应', slow: '仍在等待', thinking: '分析要求', reading: '读取文稿', editing: '正在改', checking: '检查页面', settling: '正在收尾', retry: '重试请求', feedback: '有补充要求' };
      const help = { retry: (S.connection.health?.note || '正在重试模型请求。') + ' · ' + (S.connection.retries || 1) + '/3', slow: '响应比平时慢，可以继续等或取消本次任务。' };
      return status('working', steps[S.connection.step] || '正在改', help[S.connection.step] || '');
    }
    if (job) return isUp(a) ? status('working', '正在改', outdated) : status('pending', '任务中，等待心跳');
    if (t.id === 'codex' && !listening && phase === 'ready') {
      const health = S.connection.health;
      if (health?.state === 'failed') return status('listening', '上次请求失败', health.note);
      if (['responded','edited'].includes(health?.state)) return status('listening', '已连接');
      return status('listening', '本地会话就绪');
    }
    if (listening || phase === 'ready') return status('listening', '已连接', listening ? outdated : '');
    if (phase === 'connecting') return status('connecting', '连接中');
    if (phase === 'error') {
      const messages = S.provider==='agy' ? {
        missing:'未找到 agy，请安装 Google Antigravity CLI 或指定路径。',
        invalid_path:'请选择工作区以外的官方 agy 程序。',
        version:'请更新 Antigravity CLI 至支持 ACP 和 HTTP 工具的版本。',
        login:'请通过 Google 登录 Antigravity CLI，完成后回到 Studio。',
        account:'该会话没有可用的 Gemini 模型，请检查 Antigravity 账号。',
        timeout:'Antigravity 连接或请求超时。请检查网络后重试。',
        network:'无法连接 Google 服务，请检查网络或代理。',
        quota:'Antigravity 额度不足，请在额度恢复后重试。',
        unavailable:'Antigravity CLI 已断开，请重试。'
      } : S.provider==='dsh' ? {
        missing:'未找到 DeepSeek Harness，请安装桌面版或 DSH CLI 后重试。',
        login:'请在 DeepSeek Harness 登录或检查模型权限和余额。',
        account:'未能确认桌面账号模型。请检查 DeepSeek Harness 登录状态和网络后重连，不会改用 API Key。',
        version:'请更新 DeepSeek Harness 至支持 ACP 的版本。',
        timeout:'DeepSeek Harness 连接超时，请重试。',
        unavailable:'DeepSeek Harness 已断开，请重试。'
      } : {
        missing: '未找到 Codex CLI。安装后重启 Studio，或使用桌面连接。',
        storage: 'Codex 无法打开本地状态库。请从 Start Zuvo Studio.cmd 或安装快捷方式打开，保留现有账号。',
        login: S.connection.isolated ? '当前项目的独立 Codex 登录已失效。请重新登录或使用桌面会话。' : '请登录 Codex，再继续此项目。',
        version: '请更新 Codex CLI 后重试，或使用桌面连接。',
        timeout: '连接超时。检查网络或登录状态，再点重试。',
        unavailable: '会话已中断。可以重试，或改用桌面连接。',
      };
      return status('error', error === 'login' ? '需要登录' : '连接失败', S.connection.health?.note || messages[error] || messages.unavailable);
    }
    if (S.waking) return status('manual', '等待你发送', S.waking);
    return status('offline', '未连接');
  }
  const hint = `在 ${t.name} 里说：“等待 zuoyi-ppt 项目 ${S.projectId} 的 Studio 任务”。`;
  if (!a) return { ...t, kind: 'none', label: `${t.name} 还没连接过`, note: `首次使用：双击 Install-Zuoyi-PPT.bat，重启 ${t.name}，然后${hint}现在发的任务会排队等它。`, warn: true };
  const active = S.jobs.find(j => ['running','claimed'].includes(j.status) && j.claimed_by === t.id);
  if (active && !isUp(a) && (a.active_jobs?.includes(S.projectId + '/' + active.id) || Date.parse(active.lease?.expires_at) > Date.now())) {
    return { ...t, kind:'pending', label: t.name + ' 任务中，等待心跳', note:'任务仍由该 Agent 持有。等待下一次操作确认连接。', warn:false };
  }
  if (!isUp(a)) {
    const ago = a.last_seen ? Math.max(1, Math.round((Date.now() - a.last_seen) / 60000)) : null;
    return { ...t, kind: 'offline', label: `${t.name} 未连接`, note: `${ago ? `最后出现在 ${ago} 分钟前。` : '这次启动后还没出现。'}任务会排队，${t.name} 回来后接手，不会交给别人。${hint}${outdated}`, warn: true };
  }
  if (active || a.state === 'working') return { ...t, kind: 'working', label: `${t.name} 正在改`, note: outdated, warn: !!outdated };
  if (a.state === 'listening') return { ...t, kind: 'listening', label: `${t.name} 已连接`, note: outdated || `${t.name} 正在等任务，发出去就会接手。`, warn: !!outdated };
  return { ...t, kind: 'idle', label: `${t.name} 已连接`, note: `${t.name} 现在没在等任务。任务会排队，它下一次等待时接手。${outdated}`, warn: !!outdated };
}
// Routing chosen in the composer: {mode:'auto'} or {mode:'manual', target_agent_id, target_session_id?}
export function currentRouting() {
  const t = fixedTarget();
  if (t) return { mode: 'manual', target_agent_id: t.id };
  let r = null;
  try { r = JSON.parse(localStorage.getItem('zppt.route') || 'null'); } catch { /* private mode */ }
  return r && r.mode === 'manual' && r.target_agent_id ? r : { mode: 'auto' };
}
export function setRouting(r) { try { localStorage.setItem('zppt.route', JSON.stringify(r)); } catch { /* private mode */ } }
export async function rerouteJob(id, routing) {
  try { await api(`/projects/${S.projectId}/jobs/${id}/route`, { method: 'POST', headers:{'x-zppt-client':'studio'}, body: JSON.stringify({ routing, actor: { kind: 'human', id: 'studio' } }) }); }
  catch (e) { toast(e.message, { kind: 'err' }); }
}
// The scope the next request carries. An empty project can only be worked on as a whole.
export function effectiveScope() {
  const v = view();
  const have = new Set((v?.slides || []).map((s) => s.id));
  if (!have.size || S.scope.kind === 'deck') return { kind: 'deck', forced: !have.size && S.scope.kind !== 'deck' };
  if (S.scope.kind === 'slides') {
    const ids = S.scope.slide_ids.filter((id) => have.has(id));
    if (ids.length) return { kind: 'slides', slide_ids: ids };
  }
  if (!S.slideId) return { kind: 'deck', forced: true };
  return S.selection.length ? { kind: 'selection', slide_id: S.slideId, element_ids: S.selection } : { kind: 'slide', slide_id: S.slideId, region: S.region };
}
export function setScope(kind, slide_ids = []) {
  S.scope = { kind, slide_ids: kind === 'slides' ? slide_ids : [] };
  if (kind !== 'auto') { S.selection = []; S.region = null; }
  invalidate();
}
export async function sendInstruction(text, { steer = false, attachments = [], reference = null } = {}) {
  // Freeze the scope and provider before flushing keystrokes or waiting for a
  // model change. A late stage event must not retarget a draft to another page.
  const project = S.projectId, session = store(), provider = S.provider;
  const sc = structuredClone(effectiveScope()), routing = currentRouting(), materials=S.materials?.ref;
  const images=taskImages(reference,sc);
  text = text.trim(); if (!text && !attachments.length) return false;
  if (S.scope.kind === 'slides' && effectiveScope().kind !== 'slides') { toast('选中的页面已经不在了，请重新选择范围。', { kind: 'err' }); return false; }
  const command = !reference && !steer && !attachments.length && pageCommand(text);
  if (S.modelUpdate?.project === project && !(await S.modelUpdate.done)) return false;
  // The first brief on a new deck can arrive before the inherited
  // connection is ready. Never drop its image permission or change routes.
  if ((images || provider==='agy') && !command && !usesReview(provider) && S.connection?.phase==='connecting') {
    const end=Date.now()+65000, stream=S.es;
    while (S.connection?.phase==='connecting' && Date.now()<end) {
      if (session!==store() || provider!==S.provider || S.es!==stream || images!==taskImages(reference,sc)) return false;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if (session!==store() || provider!==S.provider || S.es!==stream) return false;
    if (!['ready','working'].includes(S.connection?.phase)) {
      toast('助手尚未连接，要求已保留。请连接后重新发送。',{kind:'err'});
      return false;
    }
  }
  await session.settle();
  if (project !== S.projectId || session !== store() || provider !== S.provider || materials!==S.materials?.ref ||
      images!==taskImages(reference,sc) ||
      JSON.stringify(sc) !== JSON.stringify(effectiveScope())) {
    toast('编辑范围有变化，请核对后再发送。', {kind:'err'}); return false;
  }
  if (command) {
    if (sc.kind === 'selection' || sc.region || sc.kind === 'slides') {
      toast('请先把范围切回当前页，再使用整页快捷指令。', {kind:'err'}); return false;
    }
    return confirmPage(command, id => {
      if (command.action === 'delete') deleteSlide(id);
      else if (command.action === 'copy') duplicateSlide(id);
      else {
        gotoSlide(id);
        if (command.action === 'play') document.getElementById('presentBtn').click();
      }
    });
  }
  if (provider==='agy' && !steer && !reference && !attachments.length && chatOnly(text)) {
    const show=beginTurn(text,true);
    try {
      const res=await api('/projects/'+encodeURIComponent(project)+'/agy-session',{method:'POST',headers:{'x-zppt-client':'studio'},
        body:JSON.stringify({action:'chat',chat:text})});
      show('answer',res.reply);
      return true;
    }catch(e){show('failure',e.message);return false;}
  }
  if (usesReview(provider)) {
    if (steer) {toast('提案模式暂不支持插话。',{kind:'err'});return false;}
    return propose(text || '请根据附件提炼内容并生成可编辑的演示稿。',sc,attachments,reference,images);
  }
  const where = sc.kind === 'deck' ? { scope_kind: 'deck' }
    : sc.kind === 'slides' ? { scope_kind: 'slides', slide_ids: sc.slide_ids }
      : { slide_id: sc.slide_id, element_ids: sc.element_ids || [], region: sc.region || null };
  try {
    await api(`/projects/${S.projectId}/jobs`, { method: 'POST', headers:{'x-zppt-client':'studio'},body: JSON.stringify({
      instruction:text, ...where, image_generation:images, ...(reference?{animation_brief:reference}:{}),
      ...(materials ? {material_ref:materials} : {}), mode: steer ? 'steer' : 'queue', routing, ...(attachments.length ? { attachments } : {})
    }) });
    return true;
  } catch (e) { toast(e.message, { kind: 'err' }); return false; }
}
export async function cancelJob(id) { try { await api(`/projects/${S.projectId}/jobs/${id}/cancel`, { method: 'POST' }); } catch (e) { toast(e.message, { kind: 'err' }); } }

export function activeJobs() { return S.jobs.filter((j) => ['queued', 'assigned', 'blocked', 'claimed', 'running', 'needs_input'].includes(j.status)); }
export function agentOnline() {
  const t = fixedTarget();
  if (directTarget(t?.id) && S.connection) {
    const status = targetStatus();
    const any = S.connected && ['listening', 'working'].includes(status.kind) ? t : null;
    return { working: status.kind === 'working' && any, listening: status.kind === 'listening' && any, any };
  }
  const on = S.agents.filter((a) => isUp(a) && (!t || a.agent_id === t.id));
  return { working: on.find((a) => a.state === 'working'), listening: on.find((a) => a.state === 'listening'), any: on[0] };
}


// ---------------------------------------------------------------- insert (APP-022c)
// Manual editing does not need an Agent: every insert is one ordinary batch (undo,
// history, revision checks), placed in the middle of the page and selected.
const INSERTS = {
  text: () => ({ type: 'text', w: 560, h: 72, text: document.documentElement.lang === 'en' ? 'Double-click to type' : '双击输入文字', fontSize: 32, textRole: 'body' }),
  rect: () => ({ type: 'shape', shape: 'rect', w: 320, h: 200 }),
  roundRect: () => ({ type: 'shape', shape: 'roundRect', w: 320, h: 200, radius: 24 }),
  ellipse: () => ({ type: 'shape', shape: 'ellipse', w: 220, h: 220 }),
  rightArrow: () => ({ type: 'shape', shape: 'rightArrow', w: 280, h: 120 }),
  line: () => ({ type: 'line', w: 360, h: 0, lineWidth: 3 }),
};
export function insertElement(kind, extra = {}) {
  const slide = curSlide(); if (!slide) { toast('先新建一页。'); return null; }
  const theme = view().theme;
  const base = INSERTS[kind] ? INSERTS[kind]() : { ...extra };
  const el = { ...base, ...extra };
  if (el.type === 'shape' && !el.fill) el.fill = theme.colors.primary;
  if (el.type === 'line' && !el.lineColor) el.lineColor = theme.colors.text;
  el.id = uid(el.type.slice(0, 3));
  el.x = Math.round(640 - el.w / 2); el.y = Math.round(360 - (el.h || 0) / 2);
  store().commit([{ op: 'add_element', slide_id: slide.id, element: el }], `insert ${kind}`);
  select([el.id]);
  return el.id;
}
async function uploadImage(file) {
  if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type)) throw new Error('只支持 PNG、JPG、GIF、WebP、SVG 图片。');
  const res = await fetch(`/api/projects/${S.projectId}/assets?name=${encodeURIComponent(file.name || 'image.png')}`, { method: 'POST', headers: { 'x-zppt-token': document.querySelector('meta[name="zppt-token"]').content, 'content-type': 'application/octet-stream' }, body: file });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message || '上传失败');
  const dim = await new Promise((ok) => { const img = new Image(); img.onload = () => ok({ w: img.naturalWidth, h: img.naturalHeight }); img.onerror = () => ok(null); img.src = URL.createObjectURL(file); });
  return { src: body.src, dim };
}
function pickFile(accept) {
  return new Promise((ok) => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.onchange = () => ok(inp.files[0] || null); inp.click(); });
}

function readVideo(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const finish = error => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      if (error) reject(new Error('无法读取视频。请尝试 H.264 / AAC 编码的 MP4。'));
      else resolve({ w: video.videoWidth, h: video.videoHeight });
    };
    const timer = setTimeout(() => finish(true), 15000);
    video.onloadedmetadata = () => finish(!video.videoWidth || !video.videoHeight);
    video.onerror = () => finish(true);
    video.preload = 'metadata';
    video.src = url;
  });
}

function sendVideo(file, project) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const {host, close} = openSheet(`<h2>导入本地视频</h2><p>${esc(file.name)} · ${(file.size / 1048576).toFixed(1)} MB</p>
      <progress max="100" value="0"></progress><p class="dim">正在上传到本机项目</p>
      <div class="sheet-acts"><button class="btn" data-close>取消</button></div>`, {
      onClose: () => { if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort(); },
    });
    xhr.open('POST', '/api/projects/' + encodeURIComponent(project) + '/assets?name=' + encodeURIComponent(file.name));
    xhr.setRequestHeader('x-zppt-token', TOKEN);
    xhr.responseType = 'json';
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) host.querySelector('progress').value = Math.floor(e.loaded / e.total * 100);
    };
    xhr.onabort = () => resolve(null);
    xhr.onerror = () => { close(); reject(new Error('本机连接中断，视频导入失败')); };
    xhr.onload = () => {
      close();
      if (xhr.status !== 201 || !xhr.response?.src) reject(new Error(xhr.response?.error?.message || '视频导入失败'));
      else resolve(xhr.response.src);
    };
    xhr.send(file);
  });
}

const backgroundBox = { x: 0, y: 0, w: 1280, h: 720, layer: 'background', rot: 0 };
export function videoToBack(id) {
  store().commit([{ op: 'update_element', element_id: id, props: backgroundBox, z: 0 }], '视频铺满并置底');
}

export async function insertVideo({ background = false, replace = null, poster = false, scene=false } = {}) {
  const slide = curSlide(), original = store();
  if (!slide) { toast('先新建一页。'); return; }
  const samePage = () => store() === original && curSlide()?.id === slide.id;
  const file = await pickFile(poster ? '.png,.jpg,.jpeg' : '.mp4,.m4v,.webm,.mov');
  if (!file || !samePage()) return;
  try {
    if (poster) {
      const {src, dim} = await uploadImage(file);
      if (!dim) throw new Error('无法读取封面图片');
      if (samePage()) original.commit([{op:'update_element', element_id:replace, props:{poster:src}}], '选择视频封面');
      return;
    }
    if (!/\.(mp4|m4v|webm|mov)$/i.test(file.name) || !file.size || file.size > 200 * 1024 * 1024) {
      throw new Error('请选择不超过 200 MB 的 MP4、M4V、WebM 或 MOV 视频。');
    }
    if(scene){
      const rev=slide.rev,project=S.projectId;
      const check=()=>{if(!samePage()||curSlide().rev!==rev)throw Error('页面发生变化，未覆盖现有视频。')};
      if (!/\.mp4$/i.test(file.name))throw Error('全屏视频场景请使用 H.264 MP4。');
      const settings=await filmSetup(file,slide,openSheet);
      if(!settings)return;
      check();
      const asset=await uploadImage(settings.preview);
      check();
      const src=await sendVideo(file,project);
      if(!src)return;
      check();
      const id=uid('vid');
      original.commit(filmOps({...settings,id,slide:curSlide(),src,poster:asset.src}),'全屏视频场景');
      select([id]);return;
    }
    const dim = await readVideo(file);
    if (!samePage()) return;
    const src = await sendVideo(file, S.projectId);
    if (!src || !samePage()) return;
    if (replace) {
      original.commit([{op:'update_element', element_id:replace, props:{src, videoAspect:dim.w / dim.h, poster:null}}], '替换视频');
      return;
    }
    const id = uid('vid');
    const scale = Math.min(800 / dim.w, 450 / dim.h);
    const w = Math.round(dim.w * scale), h = Math.round(dim.h * scale);
    const box = background ? backgroundBox : { x: (1280 - w) / 2, y: (720 - h) / 2, w, h };
    const element = { id, type:'video', src, videoAspect:dim.w / dim.h, ...box, fit:'cover', muted:true, loop:background };
    const ops = [{ op:'add_element', slide_id:slide.id, element, ...(background ? {index:0} : {}) }];
    if (background && S.practice && slide.elements[0]?.id === 'tp_bg') {
      ops.unshift({op:'delete_element', element_id:'tp_bg'});
    }
    original.commit(ops, background ? '导入背景视频' : '插入视频');
    select([id]);
    document.querySelector('[data-tab="design"]')?.click();
  } catch (error) { toast(error.message, {kind:'err', ms:6500}); }
}

export async function insertImage(file) {
  if (!curSlide()) { toast('先新建一页。'); return; }
  file ||= await pickFile('image/*'); if (!file) return;
  try {
    const { src, dim } = await uploadImage(file);
    const k = dim ? Math.min(1, 900 / dim.w, 560 / dim.h) : 1;
    const w = dim ? Math.round(dim.w * k) : 640, h = dim ? Math.round(dim.h * k) : 360;
    insertElement('image', { type: 'image', src, w, h, fit: 'cover', alt: file.name.replace(/\.[^.]+$/, ''), provenance: { kind: 'user', source: file.name } });
  } catch (e) { toast(e.message, { kind: 'err' }); }
}
// Open-licence image search (APP-018): pick a result, the server downloads it into the
// assets with provenance; it is placed (or replaces a picture) as one undoable step.
let findSheet = null;
export function registerImageSearch(fn) { findSheet = fn; }
export function findImage({ replace = null } = {}) {
  if (!replace && !curSlide()) { toast('先新建一页。'); return; }
  findSheet?.(async (res, item) => {
    if (replace) { store().commit([{ op: 'update_element', element_id: replace, props: { src: res.src, alt: item.title || '', provenance: res.provenance } }], 'replace image'); return; }
    const k = res.width ? Math.min(1, 900 / res.width, 560 / res.height) : 1;
    const w = res.width ? Math.round(res.width * k) : 640, h = res.height ? Math.round(res.height * k) : 360;
    insertElement('image', { type: 'image', src: res.src, w, h, fit: 'cover', alt: item.title || '', provenance: res.provenance });
  });
}
export async function pictureLettering(id) {
  const target=store();
  const file=await pickFile('image/png,image/jpeg');
  if(!file||target!==store())return;
  try {
    if(!['image/png','image/jpeg'].includes(file.type))throw Error('请选择 PNG 或 JPEG 图片。');
    const {src}=await uploadImage(file);
    if(target!==store()||!curSlide()?.elements.some(e=>e.id===id&&!e.locked))return;
    target.commit([{op:'update_element',element_id:id,props:{titleArt:null,textFill:{type:'picture',src},textOutline:null}}],'图片填字');
  }catch(e){toast(e.message,{kind:'err'});}
}
export async function replaceImage(id) {
  const file = await pickFile('image/*'); if (!file) return;
  try {
    const { src } = await uploadImage(file);
    store().commit([{ op: 'update_element', element_id: id, props: { src, provenance: { kind: 'user', source: file.name } } }], 'replace image');
  } catch (e) { toast(e.message, { kind: 'err' }); }
}
export async function setBackgroundImage() {
  const slide = curSlide(); if (!slide) return;
  const file = await pickFile('image/*'); if (!file) return;
  try {
    const { src } = await uploadImage(file);
    const color = typeof slide.background === 'string' ? slide.background : slide.background?.color;
    store().commit([{ op: 'set_slide', slide_id: slide.id, props: { background: { image: src, ...(color ? { color } : {}) } } }], 'background image');
  } catch (e) { toast(e.message, { kind: 'err' }); }
}
export function clearBackgroundImage() {
  const slide = curSlide(); if (!slide || typeof slide.background !== 'object') return;
  store().commit([{ op: 'set_slide', slide_id: slide.id, props: { background: slide.background.color || null } }], 'remove background image');
}
