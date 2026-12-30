// Codex Quick Wake (APP-010, ADR-006): one click copies the wait sentence for the
// current project and asks the local server to open Codex Desktop on a new chat with
// that sentence prefilled (codex://new). Codex never sends it by itself.
import { S, $, api, esc, toast, invalidate } from './core.js';
import { waitInstruction } from './agent-guidance.js';
import { fixedTarget } from './actions.js';
import { renderModels } from './codex-models.js';
import { agyLabel, agySettings, agyPath } from './antigravity.js';

/** The sentence, always for the project that is open now. */
export const wakePrompt = (projectId = S.projectId) => waitInstruction(projectId);

/** Copy text; true only when the browser confirmed it. */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* permission refused or not focused: try the older path */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

let busy = false;
/** Copy, then ask the server to open Codex. Every outcome is reported as it is. */
export async function wake({ force = false } = {}) {
  if (busy) return;
  busy = true;
  const pid = S.projectId;
  const prompt = wakePrompt(pid);
  const copy = copyText(prompt);
  let copyNote = '';
  try {
    const r = await api(`/projects/${encodeURIComponent(pid)}/codex-wake`, { method: 'POST', body: JSON.stringify({ force }) });
    const copied = await copy;
    if (pid !== S.projectId) return;
    copyNote = copied ? '指令已复制。' : '未能复制，请展开指令手动复制。';
    if (r.launched === 'requested' && S.connection && !S.connection.listening && S.connection.phase !== 'ready') {
      S.waking = '在桌面对话按 Enter 发送，接通后自动更新。';
      invalidate('top', 'route');
    }
    if (r.prompt !== prompt) throw new Error('服务端生成的指令与当前项目不一致');
    const kind = r.launched === 'requested' || r.launched === 'disabled' ? 'info' : 'err';
    toast(`${copyNote}${r.message}`, { kind, ms: 12000, action: r.launched === 'not_found' ? { label: '仍然尝试打开', fn: () => wake({ force: true }) } : null });
  } catch (e) {
    toast(`${copyNote}没能请求打开 Codex：${e.message}`, { kind: 'err', ms: 9000 });
  } finally { busy = false; }
}

export async function copyOnly() {
  const pid = S.projectId;
  const ok = await copyText(wakePrompt());
  if (pid !== S.projectId) return;
  if (ok && S.connection && !S.connection.listening && S.connection.phase !== 'ready') {
    S.waking = '指令已复制，请在 Codex 里粘贴并发送。';
    invalidate('top', 'route');
  }
  toast(ok ? '指令已复制。到 Codex 里粘贴，按 Enter 发送。' : '没能写入剪贴板，请手动选中指令复制。', { kind: ok ? 'info' : 'err' });
}

// Opening another app is an explicit fallback. The primary button speaks to
// the authenticated Studio service. Its SSE state is shared by all open tabs.
export function receiveConnection(state,provider = S.provider) {
  S.sessions[provider] = state;
  if(provider!==S.provider){invalidate('route');return;}
  if (state?.listening || ['ready','working'].includes(state?.phase)) S.waking = '';
  invalidate('top', 'route', 'composer', 'feed');
}

// Keep only project/provider identifiers while switching. The new project
// receives its own session and state from the server, never the previous UI's.
export function connectionSource(){
  const providers=['codex','dsh','agy'].filter(p=>S.sessions[p]?.switchable && !S.sessions[p].listening);
  // The selection can be reused even for manual images with no active
  // text session. Only the explicitly switchable sessions may reconnect.
  return {from:S.projectId,providers,preferred:S.provider};
}

export async function inheritConnections(source,current){
  const target=S.projectId;
  if(!source || source.from===target)return;
  await Promise.all(source.providers.map(async provider=>{
    const before=S.sessions[provider];
    if(!before || before.phase!=='off' || before.listening)return;
    try{
      const state=await api('/projects/'+encodeURIComponent(target)+'/'+provider+'-session',{
        method:'POST',headers:{'x-zppt-client':'studio'},
        body:JSON.stringify({action:'inherit',from:source.from})
      });
      if(current() && S.sessions[provider]===before)receiveConnection(state,provider);
    }catch{
      if(current())toast('未能恢复 '+(provider==='codex'?'Codex':provider==='agy'?'Antigravity':'DeepSeek')+' 连接，请在当前作品中重试。',{kind:'err'});
    }
  }));
}

export async function changeConnection(action) {
  const project = S.projectId, provider = S.provider;
  if ((!S.connected && !(provider==='agy' && S.es?.readyState===EventSource.CONNECTING)) || !project) return;
  S.waking = '';
  const optimistic = { phase: action === 'disconnect' ? 'off' : 'connecting', listening: false };
  receiveConnection(optimistic);
  try {
    const state = await api(`/projects/${encodeURIComponent(project)}/${provider}-session`, {
      method:'POST',headers:{'x-zppt-client':'studio'},
      body:JSON.stringify({action,...(provider==='agy'?{path:agyPath()}:{}),...(provider==='codex' && ['login','connect'].includes(action)?{verify:true}:{})}),
    });
    if (S.projectId === project && S.sessions[provider] === optimistic) receiveConnection(state,provider);
  } catch (e) {
    if (S.projectId !== project) return;
    if (S.sessions[provider] === optimistic) {
      try {
        const snapshot = await api('/projects/' + encodeURIComponent(project));
        if (S.projectId === project && S.sessions[provider] === optimistic) receiveConnection(snapshot[provider],provider);
      } catch {
        if (S.projectId === project && S.sessions[provider] === optimistic) receiveConnection({ phase:'error', error:'unavailable' },provider);
      }
    }
    toast(e.message, { kind: 'err' });
  }
}

const symbol = (d, c = '') => `<svg class="cx-icon ${c}" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const connectIcon = symbol('M10 13a4 4 0 0 0 6 .5l4-4a4 4 0 0 0-5.5-5.8l-2 2M14 11a4 4 0 0 0-6-.5l-4 4a4 4 0 0 0 5.5 5.8l2-2');
const retryIcon = symbol('M4 8a9 9 0 1 1-.6 7M4 3v6h6');
const terminal = symbol('m6 7 5 5-5 5m7-1h5');
const chevron = symbol('m6 9 6 6 6-6');

export function renderConnection(ts) {
  renderModels();
  const dsh = S.provider === 'dsh';
  const agy = S.provider === 'agy';
  const agent = agy ? 'Antigravity' : dsh ? 'DeepSeek' : 'Codex';
  const box = $('#codexDock'), status = $('#routeStatus'), note = $('#routeNote'), more = $('#wakeBar');
  const { phase, listening } = S.connection;
  const kind = S.connected ? ts.kind : 'linking';
  const waiting = S.jobs.filter(j => ['blocked', 'assigned', 'queued'].includes(j.status) && j.routing?.target_agent_id === ts.id).length;
  const parked=Math.min(waiting,S.connection.parked||0);
  const key = [S.projectId, S.provider, kind, phase, listening, waiting, parked, ts.note, S.connection.step, ts.detail,agy && JSON.stringify(S.connection.metrics)].join('|');
  if (status.dataset.key === key) return;
  status.dataset.key = key;
  const wasFocused = status.contains(document.activeElement) || more.contains(document.activeElement);
  const step = { hello:'等待 Codex 回复', start: '启动本地会话', login: '验证登录状态', tools: '加载项目工具', signin:'等待浏览器登录' };
  const label = !S.connected ? '正在重连 Studio' : kind === 'connecting' ? step[S.connection.step] || '正在连接' : agy && (S.connection.metrics?.checking || kind==='listening') ? agyLabel(S.connection) : ts.detail;
  const busy = ['connecting', 'linking', 'pending', 'working'].includes(kind);
  const ready = kind === 'listening';
  const external = ready && listening && phase !== 'ready';
  const canConnect = ['offline','error','manual'].includes(kind);
  const signIn=!agy && !dsh && S.connection.error==='login';
  const caption = signIn ? '登录 Codex' : agy && S.connection.error==='login' ? '登录 CLI' : kind === 'offline' ? agy?'连接':'连接 ' + agent : kind === 'manual' ? '站内连接' : '重试';
  const desc = canConnect && waiting ? `连接后将按顺序处理 ${waiting} 项已提交的任务。`
    : parked ? `切换前的 ${parked} 项任务没有自动启动。需要处理时请重新指定助手。` : '';
  const noteText = S.connected ? [ts.note, desc].filter(Boolean).join(' ') : '连接恢复后会自动同步任务。';
  box.dataset.state = !agy && !dsh && ready && !external && !['edited','responded'].includes(S.connection.health?.state)
    ? S.connection.health?.state || 'local' : kind;
  box.dataset.provider = S.provider;
  status.className = 'route-status cx-status st-' + kind;
  status.title = '';
  status.innerHTML = `<span class="cx-logo">${terminal}</span>
    <span class="cx-info"><b>${agent}</b><span class="cx-label" role="status"><i></i>${esc(label)}${external ? ' · 桌面' : ''}</span></span>
    ${canConnect ? `<button type="button" class="cx-primary" data-session="connect" aria-label="${kind === 'error' ? '重试连接 '+agent : '连接 '+agent}" title="在 Studio 内直接连接 ${agent}">${kind==='error' ? retryIcon : connectIcon}${caption}</button>` : ''}
    ${kind === 'connecting' ? '<button type="button" class="cx-cancel" data-session="disconnect">取消</button>' : ''}
    ${agy && !busy ? '<button class="btn sm ghost" id="agySettings" type="button">'+(ready?'工具检测':'设置')+'</button>':''}
    ${!agy && !busy ? `<button type="button" class="cx-more" aria-expanded="false" aria-controls="wakeBar" aria-label="连接选项" title="连接选项">${chevron}</button>` : ''}`;
  note.textContent = noteText;
  note.hidden = !noteText;
  note.className = 'route-note' + (kind === 'error' ? ' warn' : '');
  more.hidden = true;
  more.replaceChildren();
  const options = $('.cx-more', status);
  const command = $('[data-session]', status);
  if(agy && $('#agySettings',status))$('#agySettings',status).onclick=()=>agySettings(changeConnection);
  if (command) {
    if(!agy && !dsh && command.dataset.session==='connect')command.title='发送一次“你好”确认连接，不包含文稿。';
    if(signIn){command.title=caption;command.setAttribute('aria-label',caption)}
    command.onclick = () => changeConnection(signIn || agy && command.dataset.session==='connect'?'login':command.dataset.session);
  }
  if (options) options.onclick = () => {
    more.hidden = !more.hidden;
    options.setAttribute('aria-expanded', String(!more.hidden));
    if (more.hidden) return;
    if (ready) {
      more.innerHTML = external ? '<p>当前由桌面会话接单。要断开，请在该会话中停止监听。</p>'
        : '<p>使用本机 Agent 账号。任务只发给此项目的会话。</p><button class="btn sm ghost" type="button" data-session="disconnect">断开连接</button>';
      const end = $('[data-session]', more);
      if (end) end.onclick = () => changeConnection('disconnect');
    } else {
      more.innerHTML = dsh ? '<p>使用 DeepSeek Harness 桌面登录账号。API Key 在单独入口使用。</p>' : '<p>也可以在 Codex 桌面端发送连接指令。</p>' + wakeHtml();
      if(!dsh)bindWake(more);
    }
  };
  if (wasFocused) (command || options)?.focus({ preventScroll: true });
}

/** The wake controls: the sentence (selectable) and the two buttons. */
export function wakeHtml({ compact = false } = {}) {
  const t = fixedTarget();
  if (!t || !S.projectId) return '';
  const codex = t.id === 'codex';
  return `<div class="wake${compact ? ' compact' : ''}">
    <details><summary>查看完整连接指令</summary><code class="wake-prompt" tabindex="0" title="可以手动选中复制">${esc(wakePrompt())}</code></details>
    <div class="acts">${codex ? `<button class="btn sm wake-open" data-wake="open" type="button" title="复制这句话，并打开 Codex 新对话（已填好，检查后按 Enter 发送）">打开桌面端</button>` : ''}<button class="btn sm ghost" data-wake="copy" type="button">复制指令</button></div>
  </div>`;
}
export function bindWake(root) {
  root.querySelectorAll('[data-wake]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); if (b.dataset.wake === 'open') wake(); else copyOnly(); };
  });
}
