import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as pause} from 'node:timers/promises';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {launchBrowser} from './helpers/browser.js';
import {DSH} from '../src/bridge/dsh-acp.js';

const providers=['codex','dsh'];
async function until(fn){
  for(let i=0;i<300;i++){if(await fn())return;await pause(20);}
  assert.fail('Timed out waiting for session transition');
}

class Codex extends EventEmitter {
  constructor(opts,config,number){
    super();this.opts=opts;this.config=config;this.number=number;this.turns=[];
  }
  send(){}
  async request(method,p){
    if(method==='initialize')return {};
    if(method==='account/read')return {account:{type:this.config.type,email:this.config.identity}};
    if(method==='config/read')return {config:{model_provider:this.config.provider}};
    if(method==='model/list')return {data:[]};
    if(method==='thread/start'){
      await this.config.gate;
      return {thread:{id:'thread'+this.number},sandbox:{type:'readOnly'}};
    }
    if(method==='turn/start'){
      this.turns.push(p);
      return {turn:{id:'turn'+this.turns.length}};
    }
    throw Error('Unexpected method '+method);
  }
  finish(){
    this.emit('notification',{method:'turn/completed',params:{
      threadId:this.turns.at(-1).threadId,turn:{id:'turn'+this.turns.length,status:'completed'}
    }});
  }
  close(){this.closed=true;}
}

class Harness extends EventEmitter {
  constructor(dir,config,number){
    super();this.cwd=dir;this.config=config;this.turns=[];this.sessionId='acp'+number;
  }
  async init(){await this.config.gate;}
  async open(server){
    this.tools=server;
    const provider=this.config.dshProvider;
    const model=JSON.stringify([provider,'deepseek-flash']);
    return {model,effort:null,items:[{model,name:'DeepSeek Flash',provider,efforts:[]}]};
  }
  async prompt(text){
    this.turns.push(text);
    return new Promise(resolve=>{this.finish=()=>resolve({stopReason:'end_turn'});});
  }
  cancel(){this.finish?.();}
  async release(){}
  close(){this.closed=true;}
}

async function setup(t){
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'switch-'));
  const options={type:'chatgpt',identity:'private@example.invalid',provider:'openai',dshProvider:'deepseek-account'};
  const codex=[],dsh=[];
  const srv=await startServer({home,port:0,writeInfo:false,
    createCodex:opts=>{const rpc=new Codex(opts,{...options},codex.length);codex.push(rpc);return rpc;},
    createDsh:async dir=>{const rpc=new Harness(dir,{...options},dsh.length);dsh.push(rpc);return rpc;}
  });
  t.after(async()=>{await srv.close();await fs.rm(home,{recursive:true,force:true,maxRetries:4});});
  const api=client(srv.info);
  const projects={};
  for(const id of ['first','second','third','fourth']){
    projects[id]=srv.store.create({id,title:'deck-'+id});
    projects[id].apply({actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'s'}]});
  }
  const session=(id,provider,action,from,headers={})=>fetch(srv.info.url+'/api/projects/'+id+'/'+provider+'-session',{
    method:'POST',headers:{'x-zppt-token':srv.info.token,'x-zppt-client':'studio',origin:srv.info.url,...headers},
    body:JSON.stringify({action,from,verify:action!=='connect'})
  });
  const both=async(id,action,from)=>{
    const results=await Promise.all(providers.map(p=>session(id,p,action,from)));
    for(const response of results)assert.equal(response.status,200);
  };
  const ready=id=>until(()=>providers.every(p=>projects[id][p]?.phase==='ready'));
  const submit=(id,provider,text)=>api.createJob(id,{slide_id:'s',instruction:text,
    routing:{mode:'manual',target_agent_id:provider==='codex'?'codex':DSH}});
  return {srv,api,projects,options,codex,dsh,session,both,ready,submit};
}

test('restored and inherited sessions keep old work parked and run only new project tasks',async t=>{
  const {srv,api,projects,codex,dsh,session,both,ready,submit}=await setup(t);
  for(const p of providers){
    assert.equal((await session('first',p,'restore',null,{'x-zppt-client':'cli'})).status,403);
    assert.equal((await session('first',p,'inherit','third',{origin:'https://example.invalid'})).status,403);
    await submit('first',p,'old-first-'+p);
    await submit('second',p,'old-second-'+p);
  }
  await both('first','restore');
  await ready('first');
  await both('second','inherit','first');
  await ready('second');
  assert.equal(codex.length,2);assert.equal(dsh.length,2);
  assert.notEqual(codex[0].opts.cwd,codex[1].opts.cwd);
  assert.notEqual(dsh[0].cwd,dsh[1].cwd);
  assert.notEqual(dsh[0].tools.url,dsh[1].tools.url);
  for(const id of ['first','second']){
    const state=await api.snapshot(id);
    for(const p of providers){
      assert.equal(state[p].phase,'ready');
      assert.equal(state[p].parked,1);
      assert.equal(state[p].switchable,true);
      assert.doesNotMatch(JSON.stringify(state[p]),/private@|email|link|Bearer/);
    }
  }
  assert.ok([...codex,...dsh].every(r=>r.turns.length===0));
  for(const p of providers)await submit('second',p,'fresh-second-'+p);
  await until(()=>codex[1].turns.length===1 && dsh[1].turns.length===1);
  const turn=codex[1].turns[0];
  assert.equal(JSON.parse(turn.input[0].text).project,'second');
  assert.match(dsh[1].turns[0],/fresh-second-dsh/);
  assert.ok(!dsh[1].turns[0].includes(srv.info.token));
  const wrong=await codex[1].opts.callTool({tool:'zppt_get_deck',threadId:turn.threadId,turnId:'turn1',arguments:{project:'first'}});
  assert.equal(wrong.success,false);
  await both('third','inherit','second');await ready('third');
  assert.ok(projects.second.codex.active && projects.second.dsh.active);
  for(const p of providers)await submit('third',p,'fresh-third-'+p);
  assert.equal(codex[2].turns.length+dsh[2].turns.length,0);
  codex[1].finish();dsh[1].finish();
  await ready('second');
  await until(()=>codex[2].turns.length===1 && dsh[2].turns.length===1);
  assert.equal(JSON.parse(codex[2].turns[0].input[0].text).project,'third');
  assert.match(dsh[2].turns[0],/fresh-third-dsh/);
  codex[2].finish();dsh[2].finish();
  await ready('third');
  await pause(60);
  for(const id of ['first','second'])for(const job of projects[id].jobs.filter(j=>j.instruction.startsWith('old-')))
    assert.equal(job.attempts,0);
  assert.ok([...codex,...dsh].every(r=>r.turns.length<=1));
  assert.ok(codex.filter(r=>!r.closed).length<=2 && dsh.filter(r=>!r.closed).length<=2);
});

test('a changed account, a custom provider or an external listener never inherits an unrelated login',async t=>{
  const {api,options,session,projects,codex}=await setup(t);
  await session('first','codex','restore');
  await until(()=>projects.first.codex.phase==='ready');
  options.identity='another@example.invalid';
  await session('second','codex','inherit','first');
  await until(()=>projects.second.codex.phase==='error');
  options.provider='custom-provider';
  await session('third','codex','connect');
  await until(()=>projects.third.codex.phase==='ready');
  assert.ok(!(await api.snapshot('third')).codex.switchable);
  await session('fourth','codex','inherit','third');
  assert.ok(!projects.fourth.codex);
  const listener=api.next('fourth','codex','Codex',1);
  await until(()=>projects.fourth.waiters.length===1);
  await session('fourth','codex','inherit','first');
  assert.ok(!projects.fourth.codex);
  await listener;
  assert.equal(codex.length,3);
  assert.ok(codex.every(r=>r.turns.length===0));
});

test('disconnect wins over a pending inherited handshake and stale follow requests',async t=>{
  const {projects,options,session,both,ready,codex,dsh}=await setup(t);
  await both('first','restore');await ready('first');
  let release;
  options.gate=new Promise(r=>{release=r;});
  await both('second','inherit','first');
  await both('second','disconnect');
  release();await pause(80);
  await both('second','inherit','first');
  await both('second','restore');
  for(const p of providers)assert.equal(projects.second[p],null);
  assert.ok([...codex,...dsh].every(s=>!s.turns.length));
  for(const p of providers)await session('second',p,'connect');
  await ready('second');
});

test('the same official CLI login is allowed, changed or unsupported billing routes fail closed',async t=>{
  const {projects,options,both,ready,codex,dsh,submit}=await setup(t);
  options.type='apiKey';
  await both('first','restore');await ready('first');
  await both('second','inherit','first');await ready('second');
  options.type='chatgpt';options.dshProvider='deepseek-official';
  await both('third','inherit','second');
  await until(()=>projects.third.codex.phase==='error' && projects.third.dsh.phase==='error');
  assert.equal(projects.third.dsh.error,'account');
  await submit('third','codex','never send');
  await submit('third','dsh','never send');
  assert.ok([...codex,...dsh].every(s=>s.turns.length===0));
});

test('Studio project picker follows both embedded sessions and ignores late project snapshots',{timeout:50000},async t=>{
  const {srv,both,ready,codex,dsh,projects}=await setup(t);
  const browser=await launchBrowser();
  if(!browser)return t.skip('Chromium unavailable');
  try{
    const p=browser.page;
    await both('first','restore');await ready('first');
    await p.goto(srv.info.url+'/studio/style.css');
    await p.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    await p.goto(srv.info.url+'/?project=first');
    const online=id=>p.waitFor(`location.search==='?project=${id}' &&
      !!document.querySelector('#agentChoice [data-provider=dsh][data-active=ready]') &&
      !!document.querySelector('#agentChoice [data-provider=codex][data-active=local]')`);
    const choose=async id=>{
      await p.clickSel('#projBtn');
      const row=`[...document.querySelectorAll('.project-results .menu-item')].find(b=>b.textContent.includes('deck-${id}'))`;
      await p.waitFor('!!'+row);
      await p.eval(row+'.click()');
    };
    await online('first');
    await p.clickSel('[data-provider=dsh]');
    await p.eval(`document.querySelector('#composerInput').value='private-draft'`);
    await p.eval(`import('/studio/core.js').then(({S})=>{
      S.sessions.api={phase:'ready',marker:'private-setting'};
      S.materials={ref:'private-folder'};
    })`);
    await choose('second');await online('second');
    assert.ok(await p.eval("!!document.querySelector('[data-provider=dsh][aria-pressed=true]')"));
    assert.equal(await p.eval("document.querySelector('#composerInput').value"),'');
    assert.ok(await p.eval(`import('/studio/core.js').then(({S})=>
      S.sessions.api.phase==='off' && !S.sessions.api.marker && S.materials?.ref!=='private-folder')`));
    await p.eval(`(()=>{
      const original=window.fetch;
      // Hold exactly one response. The later visit to this project must
      // actually fetch and load it, even if both status dots look correct.
      window.fetch=async(url,opts)=>{
        if(url!=='/api/projects/third')return original(url,opts);
        window.fetch=original;
        const response=await original(url,opts);
        const read=response.json.bind(response);
        response.json=async()=>{
          const data=await read();
          await new Promise(resolve=>{window.resumeSnapshot=resolve;});
          window.deliveredLateSnapshot=true;
          return data;
        };
        return response;
      };
    })()`);
    await choose('third');
    await p.waitFor('!!window.resumeSnapshot');
    assert.equal(await p.eval("document.querySelectorAll('#agentChoice [data-active=local],#agentChoice [data-active=ready],#agentChoice [data-connected]').length"),0);
    assert.ok(await p.eval("document.querySelector('#presence').classList.contains('off') && !document.querySelector('#routeStatus [data-session]')"));
    await choose('fourth');await online('fourth');
    await p.eval('window.resumeSnapshot()');
    await p.waitFor('window.deliveredLateSnapshot===true');
    assert.equal(await p.eval("import('/studio/core.js').then(m=>m.S.store.base.id)"),'fourth');
    assert.ok(!projects.third.codex&&!projects.third.dsh);
    assert.ok([...codex,...dsh].every(s=>s.turns.length===0));
    assert.equal(projects.fourth.codex.phase,'ready');
    assert.equal(projects.fourth.dsh.phase,'ready');
    await p.clickSel('.cx-more');
    await p.clickSel('[data-session=disconnect]');
    await p.waitFor("!!document.querySelector('[data-provider=dsh][data-active=off]')");
    await choose('third');
    await p.waitFor(`location.search==='?project=third' &&
      !!document.querySelector('[data-provider=codex][data-active=local]') &&
      !!document.querySelector('[data-provider=dsh][data-active=off]')`);
    assert.ok(await p.eval("import('/studio/core.js').then(({S})=>S.store?.base.id==='third' && S.connected && S.sessions.codex.phase==='ready' && S.sessions.dsh.phase==='off')"));
    assert.equal(projects.third.codex?.phase,'ready');
    assert.ok(!projects.third.dsh);
    assert.ok([...codex,...dsh].every(s=>s.turns.length===0));
    assert.deepEqual(p.errors,[]);
  }finally{await browser.close();}
});
