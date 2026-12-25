import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { launchBrowser } from './helpers/browser.js';
import { AppServer } from '../src/bridge/codex.js';

const sampleModels = [
  { model: 'model-one', displayName: 'One', isDefault: true, defaultReasoningEffort: 'fast',
    supportedReasoningEfforts: [{ reasoningEffort: 'fast' }, { reasoningEffort: 'precise' }] },
  { model: 'model-two', displayName: 'Two', supportedReasoningEfforts: [] },
];

class Fixture extends EventEmitter {
  constructor({ callTool }, auth) {
    super();
    this.callTool = callTool;
    this.auth = auth;
    this.turns = [];
    this.requests = [];
    this.threads = [];
    this.models = () => ({ data: sampleModels });
  }
  send() {}
  close() { this.closed = true; }
  async request(method, params) {
    if (method === 'initialize') return {};
    if (method === 'account/read') return { account: this.auth ? { type: 'chatgpt' } : null, requiresOpenaiAuth: true };
    if (method === 'config/read') return { config: { mcp_servers: { another: { enabled: true } } } };
    if (method === 'model/list') return this.models(params);
    if (method === 'thread/read') return { thread: { id: params.threadId } };
    if (method === 'thread/unsubscribe') return {};
    if (method === 'thread/start') {
      this.settings = params;
      this.threads.push(params);
      await pause(50);
      return { thread: { id: this.threads.length === 1 ? 'session' : 'custom' + this.threads.length },
        model: 'model-two', reasoningEffort: 'local', sandbox: { type: 'readOnly' } };
    }
    assert.equal(method, 'turn/start');
    if(params.input[0].text==='你好'){
      this.hello=(this.hello||0)+1;
      this.helloRequest=params;
      if(!this.holdGreeting){
        const threadId=params.threadId,turnId='probe';
        this.emit('notification',{method:'item/completed',params:{threadId,turnId,item:{type:'agentMessage',text:'你好'}}});
        this.emit('notification',{method:'turn/completed',params:{threadId,turn:{id:turnId,status:'completed'}}});
      }
      return {turn:{id:'probe'}};
    }
    this.requests.push(params);
    this.turns.push(JSON.parse(params.input[0].text));
    return { turn: { id: 'turn' + this.turns.length } };
  }
  invoke(tool, args, turnId = 'turn1') {
    return this.callTool({ tool: 'zppt_' + tool, threadId: 'session', turnId, arguments: args });
  }
  finish(status = 'completed') {
    this.emit('notification', { method: 'turn/completed', params: {
      threadId: this.requests.at(-1).threadId, turn: { id: 'turn' + this.turns.length, status },
    } });
  }
  async interrupt() { this.finish('interrupted'); }
}
async function setup(t, auth = true, factory) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-direct-'));
  const opens = [];
  const srv = await startServer({ port: 0, home, writeInfo: false,
    createCodex: opts => { const rpc = factory ? factory(opts) : new Fixture(opts, auth); opens.push(rpc); return rpc; } });
  t.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });
  const c = client(srv.info);
  await c.create('here', '临时测试');
  await c.create('elsewhere', '另一个项目');
  const text = (id,x) => ({ op: 'add_element', slide_id: 's1',
    element: { id, type: 'text', x, y: 40, w: 380, h: 80, text: id } });
  await c.apply('here', { actor: { kind:'human', id:'studio' },
    ops: [{ op: 'add_slide', slide_id:'s1' }, text('one', 50), text('two', 540)] });
  const project = srv.store.get('here');
  const api = async (action, extra = {}, selection) => fetch(srv.info.url + '/api/projects/here/codex-session', {
    method: 'POST', headers: { 'x-zppt-token': srv.info.token, ...extra }, body: JSON.stringify({ action, selection }),
  });
  const queue = () => c.createJob('here', { instruction: '改标题', slide_id: 's1', element_ids: ['one'],
    routing: { mode: 'manual', target_agent_id: 'codex' } });
  return { srv, c, api, project, queue, opens };
}
async function until(fn) {
  for (let i = 0; i < 250; i++) { if (fn()) return; await pause(15); }
  throw Error('condition timeout');
}

test('Codex startup storage failure retries once with workspace SQLite and the same account, without a model turn',async t=>{
  const calls=[];
  const {api,project,opens}=await setup(t,true,opts=>{
    calls.push({profile:opts.profile,database:opts.database});
    if(opts.database)return new Fixture(opts,true);
    return new AppServer(process.execPath,['-e',"process.stderr.write('Error: failed to initialize sqlite state runtime: unable to open database file\\n');process.exitCode=1"],{diagnose:true});
  });
  await api('connect');
  await until(()=>project.codex?.phase==='ready');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],{profile:null,database:null});
  assert.equal(calls[1].profile,null);
  assert.equal(path.basename(calls[1].database),'codex-state');
  assert.equal(project.codex.localDatabase,true);
  assert.equal(project.codex.isolated,false);
  assert.equal(opens[1].turns.length,0);
  assert.equal((await api('login',{origin:'https://example.org'})).status,403);
  assert.equal((await api('disconnect')).status,200);
});

test('profile failure is bounded and does not masquerade as a general disconnect',async t=>{
  const {api,project,opens}=await setup(t,true,opts=>{
    const rpc=new Fixture(opts,false);
    rpc.request=async()=>{throw Object.assign(Error('Access denied'),{code:'PROFILE_UNAVAILABLE'})};
    return rpc;
  });
  await api('connect');
  await until(()=>project.codex?.phase==='error');
  assert.equal(opens.length,2);
  assert.equal(project.codex.error,'storage');
});

test('direct session connects once, waits without a turn and enforces project, lease and selection via real MCP', async t => {
  const { api, project, queue, opens, c } = await setup(t);
  assert.equal((await api('connect', { origin: 'https://example.org' })).status, 403);
  assert.equal(opens.length, 0);
  const before = project.deck.seq;
  await Promise.all([api('connect'), api('connect')]);
  await until(() => project.codex?.phase === 'ready');
  assert.equal(opens.length, 1);
  const [rpc] = opens;
  assert.equal(rpc.settings.sandbox, 'read-only');
  assert.match(rpc.settings.developerInstructions, /独立内容页[\s\S]*镜头感[\s\S]*高质量摄影实拍/);
  assert.match(rpc.settings.developerInstructions, /zppt_search_images before zppt_fetch_image/);
  assert.equal(rpc.settings.config.mcp_servers.another.enabled, false);
  assert.equal(rpc.turns.length, 0);
  assert.equal(project.deck.seq, before);
  assert.equal((await c.snapshot('elsewhere')).codex.phase, 'off');
  assert.equal((await (await api('connect')).json()).phase, 'ready');
  const job = await queue();
  await until(() => project.codex.active?.turn);
  assert.equal(rpc.turns[0].job_id, job.id);
  assert.equal((await rpc.invoke('get_deck', {project: 'elsewhere'})).success, false);
  assert.equal((await rpc.invoke('get_deck', {}, 'other')).success, false);
  assert.equal((await rpc.invoke('add_image', {path:'no-local-file'})).success, false);
  assert.equal((await rpc.invoke('undo', {})).success, false);
  const edit = id => ({ ops: [{ op: 'update_element', element_id: id, props:{ text: '新标题' } }], wait_for_render: false });
  assert.equal((await rpc.invoke('apply_ops', edit('two'))).success, false);
  const result = await rpc.invoke('apply_ops', edit('one'));
  assert.ok(result.success, result.contentItems[0].text);
  assert.deepEqual(project.deck.slides[0].elements.map(e=>e.text), ['新标题','two']);
  rpc.finish();
  assert.equal(project.jobs[0].status, 'completed');
  assert.equal((await rpc.invoke('apply_ops', edit('one'))).success, false);
  const second = await queue();
  await until(() => rpc.turns.length === 2);
  await c.cancelJob('here', second.id);
  await until(() => project.codex.phase === 'ready');
  assert.equal(project.jobs[1].status, 'cancelled');
  assert.equal((await (await api('disconnect')).json()).phase, 'off');
  assert.equal(rpc.closed, true);
});

test('unavailable login never consumes a queued job', async t => {
  const { api, project, queue, opens } = await setup(t, false);
  await queue();
  await api('connect');
  await until(() => project.codex.error === 'login');
  assert.equal(project.jobs[0].status,'blocked');
  assert.equal(opens[0].closed, true);
  await api('disconnect');
  assert.equal(project.codex, null);
});

test('cancelling initialization ignores late readiness and releases the process', async t => {
  const { api, project, opens } = await setup(t);
  await api('connect');
  await api('disconnect');
  await pause(95);
  assert.equal(project.codex, null);
  assert.equal(opens[0].closed, true);
  await api('connect');
  await until(() => project.codex.phase === 'ready');
  opens[1].emit('closed', Error('app-server stopped'));
  assert.equal(project.codex.phase, 'error');
  assert.equal(project.codex.error, 'unavailable');
});

test('a project-local desktop listener takes precedence and an offline queued task starts after connecting', async t => {
  const { api, project, queue, opens, c } = await setup(t);
  const ac = new AbortController();
  const wait = project.waitForJob('codex', 2000, ac.signal, 'desktop');
  assert.equal((await (await api('connect')).json()).listening, true);
  assert.equal(opens.length, 0);
  ac.abort(); await wait;
  assert.equal((await c.snapshot('here')).codex.listening, false);
  const job = await queue();
  assert.equal(job.status, 'blocked');
  await api('connect');
  await until(() => project.codex.active?.turn);
  const link = project.codex;
  assert.equal(link.step, 'waiting');
  assert.equal(opens[0].turns[0].job_id, job.id);
  assert.equal((await api('disconnect')).ok, false);
  const msg = { threadId: 'session', turnId: 'turn1' };
  opens[0].emit('notification', {method:'error',params:{...msg,willRetry:true}});
  assert.equal(link.step,'retry');
  opens[0].emit('notification',{method:'item/started',params:{...msg,item:{ type:'dynamicToolCall',tool:'zppt_get_deck' }}});
  assert.equal(link.step,'reading');
  opens[0].emit('notification',{method:'item/started',params:{...msg,item:{ type:'dynamicToolCall',tool:'zppt_apply_ops' }}});
  assert.equal(link.step,'editing');
  const sent = [];
  opens[0].steer = async (thread, turn, input) => sent.push({ thread, turn, input });
  await c.feedback('here',job.id,'保留副标题');
  assert.equal(sent.length,1);
  assert.match(sent[0].input[0].text,/保留副标题/);
  await c.cancelJob('here',job.id);
  assert.equal(link.phase, 'ready');
  assert.equal(project.jobs[0].status,'cancelled');
});

const manual = { mode: 'manual', model: 'model-one', effort: 'precise' };
const follow = { mode: 'default' };

test('model selection is validated, frozen at enqueue, and confirmed only by matching protocol events', async t => {
  const { api, project, queue, opens, c } = await setup(t);
  const select = choice => api('select-model', {}, choice);
  assert.equal((await select(manual)).ok, false);
  await api('connect');
  await until(() => project.codex.phase === 'ready');
  const [rpc] = opens;
  const state = (await c.snapshot('here')).codex.models;
  assert.equal(state.defaults.model, 'model-two');
  assert.equal(state.items[0].isDefault, true);
  assert.equal(state.selection.mode, 'default');
  assert.equal((await select({ ...manual, effort: 'invented' })).ok, false);
  assert.equal((await select({ ...manual, model: 'model-two' })).ok, false);
  assert.equal((await select({ ...manual, model: 'invented' })).ok, false);
  assert.equal((await api('select-model', { origin: 'https://example.org' }, manual)).status, 403);
  await queue();
  await until(() => project.codex.active?.turn);
  assert.equal((await select(manual)).ok, true);
  assert.equal((await c.snapshot('elsewhere')).codex.models, undefined);
  const second = await queue();
  assert.deepEqual(second.codex_model.requested, manual);
  assert.equal((await select(follow)).ok, true);
  await queue();
  assert.equal(rpc.requests.length, 1);
  assert.ok(!('model' in rpc.requests[0]) && !('effort' in rpc.requests[0]));
  rpc.finish();
  await until(() => project.codex.active?.turn === 'turn2');
  const { threadId, model, effort } = rpc.requests[1];
  assert.notEqual(threadId, 'session');
  assert.deepEqual({ model, effort }, { model: manual.model, effort: manual.effort });
  assert.ok(rpc.threads.every(params => !('model' in params) && !('effort' in params)));
  const emit = (method, params) => rpc.emit('notification', { method, params: { threadId, ...params } });
  emit('thread/settings/updated', { threadSettings: { model, effort } });
  emit('model/rerouted', { turnId: 'turn2', threadId: 'session', toModel: 'wrong' });
  emit('model/rerouted', { turnId: 'turn1', toModel: 'wrong' });
  assert.equal(project.jobs[1].codex_model.actual, null);
  assert.deepEqual(project.jobs[1].codex_model.configured, { model, effort });
  emit('model/rerouted', { turnId: 'turn2', toModel: 'alternate' });
  rpc.finish();
  await until(() => project.codex.active?.turn === 'turn3');
  assert.equal(rpc.requests[2].threadId, 'session');
  assert.ok(!('model' in rpc.requests[2]) && !('effort' in rpc.requests[2]));
  rpc.finish();
  await api('disconnect');
  const saved = JSON.parse(fs.readFileSync(project.jobsFile, 'utf8'));
  assert.deepEqual(saved[1].codex_model.actual, { model: 'alternate', effort: null, source: 'model/rerouted' });
  assert.equal(saved[2].codex_model.actual, null);
  assert.deepEqual(saved[2].codex_model.configured, state.defaults);
});

test('model discovery handles pagination, stale selections, unsupported CLI and offline fallback', async t => {
  const { api, project, queue, opens } = await setup(t);
  await api('connect');
  await until(() => project.codex.phase === 'ready');
  const [rpc] = opens;
  const refresh = async models => {
    rpc.models = models;
    await api('refresh-models');
    await until(() => project.codex.catalog.status !== 'loading');
    return project.codex.catalog;
  };
  const catalog = await refresh(({ cursor }) => cursor === 'p2' ? { data: sampleModels } :
    { data: [{ ...sampleModels[0], model: 'hidden', hidden: true },sampleModels[0]], nextCursor: 'p2' });
  assert.deepEqual(catalog.items.map(m => m.model), ['model-one', 'model-two']);
  await queue();
  await until(() => project.codex.active?.turn);
  await api('select-model', {}, manual);
  await queue();
  assert.equal((await refresh(() => ({ data: [] }))).status, 'empty');
  assert.equal(project.codex.selection.mode, 'default');
  rpc.finish();
  await until(() => project.jobs[1].status === 'failed');
  assert.equal(rpc.turns.length, 1);
  assert.deepEqual(project.jobs[1].codex_model.requested, manual);
  for (const [message, status] of [['method not found', 'version'], ['403 forbidden', 'permission'],
    ['network down', 'unavailable'], ['authentication required', 'login'], ['timed out', 'timeout']]) {
    assert.equal((await refresh(() => { throw Error(message); })).status, status);
    assert.equal(project.codex.phase, 'ready');
    assert.equal((await api('select-model', {}, manual)).ok, false);
  }
  await queue();
  await until(() => project.codex.active?.turn);
  assert.equal(rpc.requests[1].model, undefined);
  rpc.finish();
  assert.equal((await refresh(() => ({ data: sampleModels }))).status, 'ready');
  assert.equal(project.codex.selection.mode, 'default');
});

test('cancelling a manual job during thread startup prevents its turn and releases the queue', async t => {
  const { api, project, queue, opens, c } = await setup(t);
  await api('connect');
  await until(() => project.codex.phase === 'ready');
  const [rpc] = opens;
  await api('select-model', {}, manual);
  const job = await queue();
  await until(() => rpc.threads.length === 2);
  await c.cancelJob('here', job.id);
  await until(() => project.codex.phase === 'ready');
  assert.equal(rpc.requests.length, 0);
  assert.equal(project.jobs[0].status, 'cancelled');
  await api('select-model', {}, { ...manual, model: 'model-two', effort: null });
  await queue();
  await until(() => project.codex.active?.turn);
  assert.equal(rpc.requests[0].model, 'model-two');
  assert.ok(!('effort' in rpc.requests[0]));
  rpc.finish();
});

test('a timed-out optional RPC leaves the App Server available for default turns', async t => {
  const rpc = new AppServer(process.execPath, ['-e', `
    require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
      const { id, method } = JSON.parse(line);
      if (method !== 'model/list') console.log(JSON.stringify({id, result: {ok:true}}));
    });
  `]);
  t.after(() => rpc.close());
  await assert.rejects(rpc.request('model/list', {}, { optional: true, timeoutMs: 30 }), /timed out/);
  assert.deepEqual(await rpc.request('account/read', {}), { ok: true });
});

test('Studio button uses same-window sessions, retains a draft and ignores a listener in a different project', async t => {
  const { c, srv, opens } = await setup(t);
  const b = await launchBrowser({width:1320,height:780});
  if (!b) return t.skip('Chromium unavailable');
  try {
    const p = b.page;
    await p.goto(srv.info.url + '/studio/style.css');
    await p.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    await p.goto(srv.info.url+'/?project=here');
    await p.waitFor("!!document.querySelector('[data-session=connect]')");
    const other = c.next('elsewhere','codex','Codex',1);
    await pause(200);
    assert.equal(await p.eval("!!document.querySelector('[data-session=connect]')"), true);
    await p.eval("window.externalCall=false;window.open=navigator.clipboard.writeText=()=>window.externalCall=true;document.querySelector('#composerInput').value='保留此草稿'");
    await p.clickSel('[data-session=connect]');
    await p.waitFor("!!document.querySelector('.cx-status.st-listening')");
    assert.equal(await p.eval("document.querySelector('#composerInput').value"), '保留此草稿');
    assert.equal(await p.eval('externalCall'),false);
    assert.equal(opens.length,1);
    await p.clickSel('#codexModels summary');
    await p.waitFor("document.querySelector('#cxModel:enabled') && document.querySelector('#cxChoice').textContent.includes('model-two')");
    await p.eval("document.querySelector('#cxModel').focus()");
    await p.press('ArrowDown');
    // SSE can update the selection before the POST completes and unlocks the controls.
    await p.waitFor("document.querySelector('#cxEffort:enabled')?.value === 'fast'");
    await p.eval("document.querySelector('#cxEffort').focus()");
    await p.press('ArrowDown');
    await p.waitFor("document.querySelector('#cxRefresh:enabled') && document.querySelector('#cxChoice').textContent.includes('precise')");
    opens[0].models = () => { throw Error('method not found'); };
    await p.clickSel('#cxRefresh');
    await p.waitFor("document.querySelector('#cxRefresh:enabled') && document.querySelector('#cxChoice').textContent === '无法读取模型信息'");
    assert.equal(await p.eval("document.querySelector('#cxModel').disabled"), true);
    assert.match(await p.eval("document.querySelector('#cxNotice').innerText"), /恢复默认/);
    opens[0].models = () => ({ data: sampleModels });
    await p.clickSel('#cxRefresh');
    await p.waitFor("!document.querySelector('#cxModel').disabled");
    assert.equal(await p.eval("document.querySelector('#cxModel').value"), '');
    assert.equal(await p.eval("document.querySelector('#composerInput').value"), '保留此草稿');
    assert.equal(opens[0].requests.length,0);
    assert.equal(opens[0].hello,1);
    assert.equal(opens[0].helloRequest.input[0].text,'你好');
    assert.equal(opens[0].threads[1].dynamicTools.length,0);
    assert.ok(await p.eval("document.querySelector('.cx-status').textContent.includes('已连接')"));
    await p.clickSel('.cx-more');
    await p.clickSel('[data-session=disconnect]');
    await p.waitFor("!!document.querySelector('[data-session=connect]')");
    await other;
    assert.deepEqual(p.errors,[]);
  } finally { await b.close(); }
});

test('Model retries stop after three failures, release the lease, and never replay the job', async t=>{
  const {project,queue,opens,api,c}=await setup(t);
  await api('connect');
  await until(()=>project.codex?.phase==='ready');
  assert.equal((await c.snapshot('here')).codex.health,undefined);
  await queue();
  await until(()=>project.codex.active?.turn);
  for(let i=1;i<=3;i++) opens[0].emit('notification',{method:'error',params:{
    threadId:'session',turnId:'turn1',willRetry:true,error:{message:'429 rate limit private-token'},
  }});
  assert.equal(project.codex.phase,'error');
  assert.equal(project.jobs[0].status,'failed');
  assert.equal(project.jobs[0].lease,null);
  assert.match(project.jobs[0].messages.at(-1).text,/用量限制/);
  assert.doesNotMatch(JSON.stringify(project.jobs),/private-token/);
  await api('connect');
  await until(()=>project.codex?.phase==='ready');
  assert.equal(opens[1].turns.length,0);
});

test('desktop hello accepts only a text reply for its own turn, never consumes a project job',async t=>{
  const {opens,api,srv,c,project}=await setup(t,true,opts=>{
    const rpc=new Fixture(opts,true);rpc.holdGreeting=true;return rpc;
  });
  const connect=()=>fetch(srv.info.url+'/api/projects/here/codex-session',{
    method:'POST',headers:{'x-zppt-client':'studio',origin:srv.info.url,'x-zppt-token':srv.info.token},
    body:JSON.stringify({action:'connect',verify:true})
  });
  const revision=project.deck.revision;
  await Promise.all([connect(),connect()]);
  await until(()=>opens[0]?.hello);
  const rpc=opens[0],threadId=rpc.helloRequest.threadId;
  assert.equal(rpc.hello,1);assert.notEqual(threadId,'session');
  assert.equal((await c.snapshot('here')).codex.step,'hello');
  const reply=(threadId,turnId,text)=>rpc.emit('notification',{method:'item/completed',
    params:{threadId,turnId,item:{type:'agentMessage',text}}});
  reply('session','probe','hello');reply(threadId,'different','hello');reply(threadId,'probe','  ');
  rpc.emit('notification',{method:'turn/completed',params:{threadId,turn:{id:'probe',status:'completed'}}});
  await until(()=>project.codex.phase==='error');
  assert.equal(project.codex.health.state,'failed');
  assert.equal(project.jobs.length,0);
  assert.equal(project.deck.revision,revision);
  await connect();
  await until(()=>opens[1]?.hello);
  await api('disconnect');
  assert.equal((await c.snapshot('here')).codex.phase,'off');
  assert.equal(project.jobs.length,0);
});
