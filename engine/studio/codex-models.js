import { S, $, api, esc, invalidate, toast } from './core.js';

const notices = {
  empty: '当前账号没有可选模型。检查账号后刷新列表。',
  login: '请在终端运行 codex login，登录后重新连接。',
  permission: '当前账号无权读取列表。请检查账号权限后重试。',
  version: '此版本的 Codex CLI 不支持模型列表。请更新后重连。',
  timeout: '读取超时。请检查网络后刷新列表。',
  unavailable: '请检查网络或登录状态，然后刷新列表。',
};
function modelName(value){
  try {const [provider,name]=JSON.parse(value);if(typeof provider==='string'&&typeof name==='string')return (provider==='deepseek-account'?'DeepSeek Account':provider==='deepseek-official'?'DeepSeek API Key':provider)+' / '+name}catch{}
  return value;
}
const pair = value => [modelName(value?.model), value?.effort].filter(Boolean).join(' · ');

async function change(project, action, selection) {
  const before = S.connection, provider=S.provider;
  try {
    const state = await api('/projects/' + encodeURIComponent(project) + '/' + provider + '-session', {
      method: 'POST', headers:{'x-zppt-client':'studio'}, body: JSON.stringify({ action, selection }),
    });
    if (S.projectId !== project) return false;
    if (S.sessions[provider] === before) S.sessions[provider] = state; // Prefer newer SSE events.
    return true;
  } catch (error) {
    if (S.projectId === project) toast(error.message, { kind: 'err' });
    return false;
  }
}

function update(action, selection) {
  const project = S.projectId;
  const focused = document.activeElement;
  const done = change(project, action, selection);
  S.modelUpdate = { project, done };
  invalidate('route');
  done.finally(() => {
    if (S.modelUpdate?.done === done) {
      S.modelUpdate = null;
      invalidate('route');
      requestAnimationFrame(() => {
        if (S.projectId === project && document.activeElement === document.body) focused?.focus({ preventScroll: true });
      });
    }
  });
}

export function renderModels() {
  const panel = $('#codexModels');
  const data = S.connection.models;
  panel.hidden = !S.connected || !data || !['ready', 'working'].includes(S.connection.phase);
  if (panel.hidden) {
    panel.open = false;
    delete panel.dataset.key;
    return;
  }
  if (panel.dataset.project !== S.projectId) panel.open = false;
  panel.dataset.project = S.projectId;
  const pending = S.modelUpdate?.project === S.projectId || (S.provider==='agy' && S.connection.phase==='working');
  const manual = data.selection.mode === 'manual';
  const mode = manual ? '手动指定' : '跟随默认';
  $('#cxMode').textContent = (S.connection.phase === 'working' ? '新任务 · ' : '') + mode;
  const key = JSON.stringify([S.projectId, S.provider, data, pending]);
  if (panel.dataset.key === key) return;
  panel.dataset.key = key;
  const { items, selection, defaults, status, reset } = data;
  const loading = status === 'loading';
  const dsh = S.provider==='dsh';
  const current = items.find(m => m.model === (selection.model || ((dsh || S.provider==='agy') && defaults?.model)));
  const model = $('#cxModel'), effort = $('#cxEffort'), refresh = $('#cxRefresh');
  const choice = $('#cxChoice');
  choice.textContent = loading ? '正在读取模型…' : notices[status] ? '无法读取模型信息'
    : (S.provider==='agy' && current ? [current.name,manual?selection.effort:defaults.effort].filter(Boolean).join(' · '):pair(manual ? selection : defaults)) || '配置未由协议确认';
  choice.title = choice.textContent;
  panel.classList.toggle('has-notice', !!notices[status] || !!reset);
  model.replaceChildren(new Option(S.provider==='agy'?'跟随 Antigravity 默认配置':S.provider==='dsh'?'桌面账号默认模型':'跟随 Codex 默认配置', ''));
  const groups=new Map();
  for (const item of items) {
    if(dsh && item.provider){
      if(!groups.has(item.provider)){
        const group=document.createElement('optgroup');
        group.label=item.provider==='deepseek-account'?'DeepSeek Account':item.provider;
        groups.set(item.provider,group);
        model.append(group);
      }
      groups.get(item.provider).append(new Option(item.name,item.model));
    }else{
      const label = item.name === item.model ? item.name : item.name + ' (' + item.model + ')';
      model.add(new Option(label + (item.isDefault ? ' · 列表默认' : ''), item.model));
    }
  }
  model.value = selection.model || '';
  model.disabled = pending || status !== 'ready';
  model.title = model.selectedOptions[0]?.text || '';
  effort.replaceChildren();
  if (current?.efforts.length) {
    for (const value of current.efforts) effort.add(new Option(value, value));
    effort.value = manual ? selection.effort : defaults.effort;
  } else effort.add(new Option(manual ? '无可选项' : defaults?.effort || '跟随默认', ''));
  effort.disabled = model.disabled || !current?.efforts.length;
  const notice = $('#cxNotice');
  notice.textContent = [reset && '原选项已失效，新任务已恢复默认。', notices[status],
    S.provider==='dsh' && !notices[status] && '此入口只使用 DeepSeek Harness 桌面账号。密钥计费请使用 API Key 入口。', notices[status] && pair(defaults) && '本机配置 · ' + pair(defaults)].filter(Boolean).join(' ');
  notice.hidden = !notice.textContent;
  refresh.disabled = loading || pending;
  refresh.textContent = loading ? '读取中…' : '刷新列表';
  refresh.onclick = () => update('refresh-models');
  model.onchange = () => {
    const entry = items.find(m => m.model === model.value);
    update('select-model', entry ? { mode: 'manual', model: entry.model, effort: entry.defaultEffort || entry.efforts[0] || null }
      : { mode: 'default' });
  };
  effort.onchange = () => update('select-model', { mode:'manual', model:current.model, effort:effort.value });
}

export function modelTrace(job, open) {
  const trace = job.claimed_by==='antigravity'?job.agy_model:job.dsh_model || job.codex_model || job.agy_model;
  if (!trace?.requested || (job.claimed_by && job.claimed_by !== (trace===job.agy_model?'antigravity':job.dsh_model?'deepseek-harness':'codex'))) return '';
  const { requested, configured, actual } = trace;
  const manual = requested.mode === 'manual';
  const request = manual ? '手动指定 · ' + pair(requested) : trace===job.agy_model?'跟随 Antigravity 默认配置':job.dsh_model ? '跟随 DeepSeek 默认配置' : '跟随 Codex 默认配置';
  const route = actual?.model ? '协议重定向至 ' + actual.model : '实际模型未由协议确认';
  return `<details class="cx-trace" ${open ? 'open' : ''}>
    <summary>模型记录 · ${esc(manual ? pair(requested) : '跟随默认')}</summary>
    <div>请求　${esc(request)}</div>
    ${configured ? `<div>线程配置　${esc(pair(configured) || '未确认')}</div>` : ''}
    <div>${esc(route)}，实际推理强度未确认</div>
  </details>`;
}
