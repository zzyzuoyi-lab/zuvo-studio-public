// Thin HTTP client shared by the CLI and the MCP server.
import { readServerInfo } from './config.js';

// transport: which entry point this is (mcp | cli | bridge). The server records it as
// an *observed* tool of the agent, separately from what the agent declares.
export function client(info = readServerInfo(), { transport = process.env.ZPPT_CLIENT || null } = {}) {
  const rawPost = async (pathname, name, buf) => {
    const res = await fetch(`${info.url}/api${pathname}`, { method: 'POST', headers: { 'x-zppt-token': info.token, 'x-zppt-filename': encodeURIComponent(name), 'content-type': 'application/octet-stream', ...(transport ? { 'x-zppt-client': transport } : {}) }, body: buf });
    const json = await res.json();
    if (!res.ok) { const e = new Error(json?.error?.message || res.statusText); e.info = json?.error; e.status = res.status; throw e; }
    return json;
  };
  const call = async (method, path, body, { raw = false, timeoutMs = 130000 } = {}) => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(`${info.url}/api${path}`, {
        method,
        headers: { 'x-zppt-token': info.token, ...(transport ? { 'x-zppt-client': transport } : {}), ...(body !== undefined && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}) },
        body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
        signal: ac.signal,
      });
      if (res.status === 204) return null;
      if (raw && res.ok) return Buffer.from(await res.arrayBuffer());
      const json = await res.json();
      if (!res.ok) { const e = new Error(json?.error?.message || res.statusText); e.info = json?.error; e.status = res.status; throw e; }
      return json;
    } finally { clearTimeout(t); }
  };
  const P = (p) => `/projects/${encodeURIComponent(p)}`;
  return {
    info,
    projects: () => call('GET', '/projects'),
    create: (id, title) => call('POST', '/projects', { id, title }),
    snapshot: (p) => call('GET', P(p)),
    apply: (p, batch) => call('POST', `${P(p)}/ops`, batch),
    undo: (p, actor) => call('POST', `${P(p)}/undo`, { actor }),
    redo: (p, actor) => call('POST', `${P(p)}/redo`, { actor }),
    history: (p, { limit } = {}) => call('GET', `${P(p)}/history${limit ? `?limit=${limit}` : ''}`),
    previewRevert: (p, sel) => call('POST', `${P(p)}/history/preview`, sel),
    revert: (p, sel) => call('POST', `${P(p)}/history/revert`, sel),
    composeVisual: (p, body) => call('POST', `${P(p)}/compose-visual`,body,{timeoutMs:50000}),
    visualReview: (p, body) => call('POST', `${P(p)}/visual-review`,body,{timeoutMs:50000}),
    validate: (p) => call('GET', `${P(p)}/validate`),
    distillClaim: actor => call('POST','/templates/distill/claim',{actor}),
    distillSubmit: (actor,response) => call('POST','/templates/distill/submit',{...response,actor}),
    templates: () => call('GET', '/templates/local'),
    template: id => call('GET', '/templates/local/'+encodeURIComponent(id)),
    buildTemplate: body => call('POST', '/templates/build', body),
    importTemplate: bytes => call('POST','/templates/import',bytes),
    downloadTemplate: id => call('GET','/templates/local/'+encodeURIComponent(id)+'/download',undefined,{raw:true}),
    applyTemplate: (id,body) => call('POST','/templates/local/'+encodeURIComponent(id)+'/use',body),
    // Tutorial recipe dispatch (Task 37)
    recipes: () => call('GET', '/recipes'),
    loadRecipes: (ids, actor) => call('POST', '/recipes/load', { ids, actor }),
    designPlans: (p) => call('GET', `${P(p)}/design`),
    designPlan: (p, body) => call('POST', `${P(p)}/design/plan`, body),
    recordRecipeUse: (p, body) => call('POST', `${P(p)}/design/use`, body),
    verifyRecipeUse: (p, body) => call('POST', `${P(p)}/design/verify`, body),
    closeDesignPlan: (p, body) => call('POST', `${P(p)}/design/close`, body),
    components: () => call('GET', '/components'),
    addComponent: (p, body) => call('POST', `${P(p)}/components`, body),
    pdf: p=>call('POST',`${P(p)}/pdf`,{},{raw:true,timeoutMs:135000}),
    export: (p, force) => call('POST', `${P(p)}/export${force ? '?force=1' : ''}`, {}),
    render: (p, slide) => call('GET', `${P(p)}/slides/${encodeURIComponent(slide)}/render.png`, undefined, { raw: true, timeoutMs: 45000 }),
    asset: (p, name, buf) => call('POST', `${P(p)}/assets?name=${encodeURIComponent(name)}`, buf),
    next: (p, agentId, name, wait = 25, sessionId = null) => call('GET', `${P(p)}/jobs/next?agent_id=${encodeURIComponent(agentId)}&name=${encodeURIComponent(name || agentId)}&wait=${wait}${sessionId ? `&session_id=${encodeURIComponent(sessionId)}` : ''}`, undefined, { timeoutMs: (wait + 10) * 1000 }),
    createJob: (p, body) => call('POST', `${P(p)}/jobs`, body),
    routeJob: (p, id, body) => call('POST', `${P(p)}/jobs/${encodeURIComponent(id)}/route`, body),
    feedback: (p, id, text) => call('POST', `${P(p)}/jobs/${encodeURIComponent(id)}/feedback`, { text }),
    renderAck: (p, body) => call('POST', `${P(p)}/render-ack`, body),
    cancelJob: (p, id) => call('POST', `${P(p)}/jobs/${encodeURIComponent(id)}/cancel`, {}),
    agents: () => call('GET', '/agents'),
    agent: (id) => call('GET', `/agents/${encodeURIComponent(id)}`),
    register: (body) => call('POST', '/agents/register', body),
    agentHeartbeat: (id, body) => call('POST', `/agents/${encodeURIComponent(id)}/heartbeat`, body),
    verifyAgent: (id, body) => call('POST', `/agents/${encodeURIComponent(id)}/verify`, body),
    job: (p, id) => call('GET', `${P(p)}/jobs/${encodeURIComponent(id)}`),
    updateJob: (p, id, body) => call('POST', `${P(p)}/jobs/${encodeURIComponent(id)}`, body),
    heartbeat: (p, body) => call('POST', `${P(p)}/agents/heartbeat`, body),
    say: (p, body) => call('POST', `${P(p)}/messages`, body),
    workspaceFiles:(p,job,body)=>call('POST',`${P(p)}/jobs/${encodeURIComponent(job)}/materials`,body),
    upload: (p, name, buf) => rawPost(`${P(p)}/attachments`, name, buf),
    // PPTX import (ADR-008): a new project, or slides appended to an existing one.
    importPptx: (name, buf, { id, title } = {}) => rawPost(`/import/pptx?${new URLSearchParams({ ...(id ? { id } : {}), ...(title ? { title } : {}) })}`, name, buf),
    appendPptx: (p, name, buf, { index } = {}) => rawPost(`${P(p)}/import-pptx${Number.isInteger(index) ? `?index=${index}` : ''}`, name, buf),
    imageCapabilities: () => call('GET', '/images/capabilities'),
    searchImages: (q, o = {}) => call('GET', `/images/search?${new URLSearchParams(Object.fromEntries(Object.entries({ q, ...o }).filter(([, v]) => v !== undefined && v !== null)))}`),
    fetchImage: (p, body) => call('POST', `${P(p)}/images/fetch`, body),
    addImage: (p, body) => call('POST', `${P(p)}/images/add`, body),
    attachmentAsset: (p, jobId, attId, agentId) => call('POST', `${P(p)}/jobs/${encodeURIComponent(jobId)}/attachments/${encodeURIComponent(attId)}/asset${agentId ? `?agent_id=${encodeURIComponent(agentId)}` : ''}`, {}),
    attachmentList: (p) => call('GET', `${P(p)}/attachments`),
    readAttachment: (p, jobId, attId, { agentId, section, offset, maxChars } = {}) => {
      const q = new URLSearchParams();
      if (agentId) q.set('agent_id', agentId);
      if (section != null) q.set('section', String(section));
      if (offset != null) q.set('offset', String(offset));
      if (maxChars != null) q.set('max_chars', String(maxChars));
      return call('GET', `${P(p)}/jobs/${encodeURIComponent(jobId)}/attachments/${encodeURIComponent(attId)}?${q}`);
    },
  };
}
