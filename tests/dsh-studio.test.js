import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { catalog, DSH, findHarness, harnessOptions } from '../src/bridge/dsh-acp.js';
import { launchBrowser } from './helpers/browser.js';

function options(model='one',effort='low') {
  return [
    {id:'model',currentValue:model,options:[
      {group:'sample',options:[{value:'one',name:'Model One'},{value:'two',name:'Model Two'}]}]},
    {id:'reasoning_effort',currentValue:effort,options:['low','high'].map(value=>({value}))}
  ];
}
class Harness extends EventEmitter {
  constructor(){super();this.dialogs=[];this.history=[];this.cwd=process.cwd()}
  async init(){}
  async open(server,tools) {
    this.dialogs.push(server);this.sessionId='s'+this.dialogs.length;
    this.config=catalog(options());this.tools=tools;
    return this.config;
  }
  async request(method,params) {
    if(method==='session/close')return {};
    if(method==='session/new')return {sessionId:'preview',configOptions:options()};
    assert.equal(params.sessionId,'preview');
    assert.equal(method,'session/set_config_option');
    return {configOptions:options(params.value)};
  }
  async select(id,value){
    this.config=catalog(options(id==='model'?value:this.config.model,id==='reasoning_effort'?value:'low'));
    return this.config;
  }
  async prompt(text){
    this.history.push({model:this.config.model,effort:this.config.effort,text});
    return new Promise(resolve=>{this.done=stopReason=>resolve({stopReason})});
  }
  async call(name,args) {
    const server=this.dialogs.at(-1);
    const reply=await fetch(server.url,{method:'POST',headers:{authorization:server.headers[0].value,
      'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
    assert.equal(reply.status,200);
    return (await reply.json()).result;
  }
  async release(){this.sessionId=null}
  cancel(){this.cancelled=true;this.done?.('cancelled')}
  close(){this.closed=true}
}
async function create(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-dsh-'));
  const harness=new Harness();
  const srv=await startServer({home,port:0,writeInfo:false,createDsh:async()=>harness});
  t.after(async()=>{await srv.close();await fs.promises.rm(home,{recursive:true,force:true,maxRetries:4})});
  const c=client(srv.info);
  await c.create('test','设计');
  const text=(id,x)=>({op:'add_element',slide_id:'s',element:{type:'text',id,x,y:40,w:260,h:60,text:'设计'}});
  await c.apply('test',{actor:{kind:'human',id:'studio'},ops:[
    {op:'add_slide',slide_id:'s'},text('a',30),text('b',350)]});
  const api=(action,selection,origin=srv.info.url)=>fetch(srv.info.url+'/api/projects/test/dsh-session',{
    method:'POST',headers:{'x-zppt-token':srv.info.token,origin,'content-type':'application/json'},
    body:JSON.stringify({action,selection})});
  const queue=()=>c.createJob('test',{instruction:'edit',slide_id:'s',element_ids:['a'],routing:{mode:'manual',target_agent_id:DSH}});
  return {home,srv,c,harness,api,queue};
}
async function until(fn){
  for(let i=0;i<200;i++){if(await fn())return;await wait(20)}
  assert.fail('Timed out waiting for harness');
}

test('ACP catalog and process setup keep login with Harness and tools inside Studio',async t=>{
  const {home}=await create(t);
  assert.equal(await findHarness({ZUVO_DSH_EXE:'relative.exe'}),null);
  const state=catalog(options());
  assert.deepEqual(state.items.map(m=>m.provider),['sample','sample']);
  assert.deepEqual(state.items[0].efforts,['low','high']);
  assert.deepEqual(state.items[1].efforts,[]);
  fs.writeFileSync(path.join(home,'.credentials.yaml'),'private-test-marker');
  const run=harnessOptions(path.join(home,'runtime'),{file:'demo',desktop:true,args:[]},{DSH_HOME:home});
  const patches=fs.readFileSync(run.args.at(-1),'utf8');
  assert.doesNotMatch(patches,/private-test-marker/);
  assert.ok(JSON.parse(patches).some(p=>p.id==='tool-pwsh'&&p.disabled));
  assert.equal(run.env.ELECTRON_RUN_AS_NODE,'1');
  assert.notEqual(run.env.DSH_HOME,home);
});

test('DSH uses project tools, validates selection, pins each turn and cancels active work',async t=>{
  const {srv,c,harness:h,api,queue}=await create(t);
  assert.equal((await api('connect',null,'http://example.invalid')).status,403);
  await api('connect');
  await until(async()=> (await c.snapshot('test')).dsh.phase==='ready');
  assert.equal(h.history.length,0);
  assert.equal((await fetch(h.dialogs[0].url,{method:'POST'})).status,403);
  assert.ok(!h.tools.some(t=>t.name==='zppt_create_project'));
  assert.equal((await h.call('zppt_get_deck',{})).isError,true);
  assert.equal((await api('select-model',{mode:'manual',model:'bad',effort:'high'})).status,400);
  await api('select-model',{mode:'manual',model:'two',effort:'high'});
  const job=await queue();
  await until(()=>h.history.length===1);
  assert.equal(h.history[0].model,'two');assert.equal(h.history[0].effort,'high');
  assert.ok(!h.history[0].text.includes(srv.info.token));
  assert.match(h.history[0].text, /独立内容页[\s\S]*不得用 AI 生成图代替实景[\s\S]*授权证据/);
  assert.equal((await api('disconnect')).status,409);
  await api('select-model',{mode:'default'});
  assert.equal(h.config.model,'two');
  const apply=element_id=>h.call('zppt_apply_ops',{project:'test',job_id:job.id,
    ops:[{op:'update_element',element_id,props:{text:'updated'}}]});
  assert.equal((await h.call('zppt_get_deck',{project:'foreign'})).isError,true);
  assert.equal((await apply('b')).isError,true);
  assert.ok(!(await apply('a')).isError);
  assert.deepEqual((await c.snapshot('test')).deck.slides[0].elements.map(e=>e.text),['updated','设计']);
  await c.feedback('test',job.id,'Keep font');
  const report=await h.call('zppt_live_status',{project:'test',job_id:job.id});
  assert.match(JSON.stringify(report),/Keep font/);
  await c.cancelJob('test',job.id);
  await until(()=>h.cancelled);
  const second=await queue();
  await until(()=>h.history.length===2);
  assert.equal(h.history[1].model,'one');assert.equal(h.history[1].effort,'low');
  assert.notEqual(h.dialogs[1].headers[0].value,h.dialogs[0].headers[0].value);
  assert.equal((await apply('a')).isError,true);
  const record=(await c.snapshot('test')).jobs.find(j=>j.id===job.id);
  assert.equal(record.dsh_model.configured.model,'two');
  assert.equal(record.dsh_model.actual,null);
  await c.cancelJob('test',second.id);
  await until(async()=> (await c.snapshot('test')).dsh.phase==='ready');
  assert.equal((await api('disconnect')).status,200);
});

test('English and Chinese UI, agent selection, draft, slide contents and library search', {timeout:60000},async t=>{
  const {srv,c,harness}=await create(t);
  const b=await launchBrowser();
  if(!b)return t.skip('Chromium unavailable');
  try{
    const p=b.page;
    await p.goto(srv.info.url+'/studio/style.css');
    await p.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    const url=srv.info.url+'/?project=test';
    await p.goto(url);
    await p.waitFor("!!document.querySelector('[data-session=connect]')");
    await p.clickSel('[data-provider=dsh]');await p.clickSel('[data-session=connect]');
    await p.waitFor("document.querySelector('.cx-status.st-listening')");
    await p.clickSel('#codexModels summary');
    await p.waitFor("document.querySelector('#cxModel optgroup')?.label==='sample' && document.querySelector('#cxEffort:enabled')?.value==='low'");
    await p.eval("document.querySelector('#cxEffort').focus()");
    await p.press('ArrowDown');
    await p.waitFor("document.querySelector('#cxChoice').textContent.includes('high') && !document.querySelector('#cxRefresh').disabled");
    await p.clickSel('#codexModels summary');
    await p.clickSel('#composerInput');await p.type('设计');
    await p.clickSel('.top [data-lang-switch]');
    await p.waitFor("document.querySelector('#newDeck').innerText.trim()==='New presentation'");
    assert.equal(await p.eval("document.querySelector('#stage [data-id=a]').innerText"),'设计');
    assert.equal(await p.eval("document.querySelector('#composerInput').value"),'设计');
    await p.clickSel('[data-provider=codex]');
    await p.waitFor("document.querySelector('#routeStatus').innerText.includes('Codex')");
    await p.clickSel('[data-provider=dsh]');
    await p.waitFor("document.querySelector('.cx-status.st-listening')");
    await p.clickSel('[data-ins=library]');
    await p.waitFor("document.querySelectorAll('.lib-card').length>=41");
    await p.clickSel('.lib-search input');await p.type('Forest Trail');await p.press('Enter');
    await p.waitFor("document.querySelector('.lib-detail iframe')?.src.includes('study=t016')");
    await p.press('Escape');await p.press('Escape');
    await p.goto(url);
    await p.waitFor("document.documentElement.lang==='en' && !!document.querySelector('[data-provider=dsh][aria-pressed=true]')");
    // Reconnection changes the width of the status label next to the language
    // button. Wait until the live session and its translated label have settled.
    await p.waitFor("document.querySelector('#presence.ready span')?.textContent==='DeepSeek Harness Connected'");
    await p.clickSel('.top [data-lang-switch]');
    await p.waitFor("document.querySelector('#newDeck').innerText.trim()==='创建 PPT'");
    assert.equal((await c.snapshot('test')).deck.revision,1);
    assert.equal(harness.history.length,0);assert.deepEqual(p.errors,[]);
  }finally{await b.close()}
});
