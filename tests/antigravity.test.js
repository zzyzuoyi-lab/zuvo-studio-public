import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {Acp} from '../src/bridge/dsh-acp.js';
import {agyCatalog,agyQuota,agyFailure} from '../src/bridge/antigravity.js';
import {findCli,resolveCli} from '../src/bridge/cli-discovery.js';
import {cliEnv} from '../src/bridge/cli-agent.js';
import {launchBrowser} from './helpers/browser.js';

const model='gemini-example';
const config=(name=model)=>({configOptions:[
  {id:'model',currentValue:name,options:[{value:name,name:'Example'},{value:'other-provider',name:'Other'}]},
  {id:'thought_level',currentValue:'high',options:[{value:'low'},{value:'high'}]}
]});
const routing={mode:'manual',target_agent_id:'antigravity'};
const until=async predicate=>{
  for(let n=0;n<240;n++){if(await predicate())return;await sleep(25);}
  assert.fail('Antigravity did not reach expected state');
};
async function temp(){
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-agy-test-'));
  return home;
}
test('native agy discovery avoids desktop shims, project paths and unrelated credentials',async t=>{
  const dir=await temp();
  t.after(()=>fs.rm(dir,{recursive:true,force:true,maxRetries:4}));
  const file=path.join(dir,process.platform==='win32'?'agy.exe':'agy');
  await fs.writeFile(path.join(dir,'antigravity.cmd'),'not a CLI');
  const env={PATH:dir,HOME:dir,USERPROFILE:dir,GEMINI_API_KEY:'private',GOOGLE_API_KEY:'private',ZPPT_HOME:dir,
    HTTPS_PROXY:'https://login:private@example.invalid',NODE_OPTIONS:'private'};
  assert.equal(findCli('agy',{...env,ZUVO_AGY_EXE:path.join(dir,'antigravity.cmd')}),null);
  await fs.writeFile(file,'not a CLI');
  assert.equal(findCli('agy',env).file,file);
  assert.equal((await resolveCli('agy',{env,path:file,projectsDir:dir})).reason,'invalid_path');
  assert.equal((await resolveCli('agy',{env,path:file})).reason,'invalid_path');
  assert.doesNotMatch(JSON.stringify(cliEnv('agy',env)),/private|ZPPT_HOME/);
});
test('quota distinguishes an exhausted Gemini group from an unavailable report',()=>{
  const usage=f=>({status:'SUCCESS',command:{data:{groups:[
    {name:'Gemini Models',buckets:[{remaining_fraction:f},{remaining_fraction:0.9}]},
    {name:'Other',buckets:[{remaining_fraction:0}]}
  ]}}});
  assert.equal(agyQuota(usage(0)),0);
  assert.equal(agyQuota(usage(0.6)),0.6);
  assert.equal(agyQuota({status:'SUCCESS',command:{}}),null);
  assert.equal(agyFailure(Error('RESOURCE_EXHAUSTED 429')),'quota');
  assert.equal(agyFailure(Error('not signed in')),'login');
  assert.deepEqual(agyCatalog(config()).items.map(m=>m.model),[model]);
});
test('ACP checks the dispatcher, server, tool, ID and active session before allowing a single call',async t=>{
  const home=await temp();
  const fake=path.join(home,'mock.cjs');
  await fs.writeFile(fake,[
    "const readline=require('readline').createInterface({input:process.stdin})",
    "const send=o=>console.log(JSON.stringify({jsonrpc:'2.0',...o}))",
    "readline.on('line',l=>{const m=JSON.parse(l);if(m.method==='session/new')send({id:m.id,result:{sessionId:'s'}});",
    "if(m.method==='go'){const base={ServerName:'zuvo',ToolName:'zppt_get_deck'};",
    "for(const [i,bad] of [null,'host','other','shell','session','mismatch','stale'].entries()){",
    "const rawInput={...base,...(bad==='host'?{ServerName:'other'}:bad==='other'?{ToolName:'zppt_unknown'}:{})};",
    "const toolCall={sessionUpdate:'tool_call',toolCallId:String(i),name:bad==='shell'?'run_command':'call_mcp_tool',rawInput,args:rawInput,title:'MCP Tool zppt_get_deck'};",
    "if(bad!=='stale')send({method:'session/update',params:{sessionId:'s',update:toolCall}});",
    "if(bad==='mismatch')toolCall.rawInput={...base,ToolName:'zppt_apply_ops'};",
    "send({id:100+i,method:'session/request_permission',params:{sessionId:bad==='session'?'wrong':'s',toolCall,options:[{kind:'allow_once',optionId:'yes'},{kind:'reject_once',optionId:'no'}]}});}}",
    "if(m.result?.outcome)send({method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'decision',value:m.result.outcome.optionId}}})})"
  ].join('\n'));
  const rpc=new Acp({file:process.execPath,args:[fake],cwd:home,google:true});
  t.after(async()=>{rpc.close();await fs.rm(home,{recursive:true,force:true,maxRetries:6});});
  const answers=[];
  rpc.authorize=()=>true;
  rpc.on('update',u=>{if(u.sessionUpdate==='decision')answers.push(u.value);});
  await rpc.open(null,[{name:'zppt_get_deck'},{name:'zppt_apply_ops'}]);
  rpc.send({method:'go'});
  await until(()=>answers.length===7);
  assert.deepEqual(answers,['yes','no','no','no','no','no','no']);
});

class Fake extends EventEmitter{
  constructor(){super();this.version='1.6.5';this.turns=[];this.sessions=[];}
  async init(){}
  async open(server){this.sessions.push(server);this.sessionId='s'+this.sessions.length;return agyCatalog(config());}
  async quota(){return 0.85;}
  async request(method){return method==='session/new'?{...config(),sessionId:'models'}:{};}
  async release(){this.sessionId=null;}
  close(){this.closed=true;}
  cancel(){this.finish?.({stopReason:'cancelled'});}
  async call(name,args={}){
    const s=this.sessions.at(-1);
    const r=await fetch(s.url,{method:'POST',headers:{authorization:s.headers[0].value,'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:4,method:'tools/call',params:{name,arguments:args}})});
    return (await r.json()).result;
  }
  async prompt(text){
    this.turns.push(text);
    if(text.includes('zppt_connection_check') || text.startsWith('Reply briefly')){
      let answer='Hello';
      if(text.includes('zppt_connection_check')&&!this.forge){
        const other=await this.call('zppt_get_deck');
        this.refused=other.isError;
        answer=(await this.call('zppt_connection_check')).content[0].text;
      }
      this.emit('update',{sessionUpdate:'agent_message_chunk',content:{type:'text',text:answer}});
      return {stopReason:'end_turn'};
    }
    return new Promise(done=>{this.finish=done;});
  }
}
async function setup(t){
  const home=await temp(),agents=[];
  const srv=await startServer({home,port:0,writeInfo:false,createAgy:async()=>{
    const agent=new Fake();agents.push(agent);return agent;
  }});
  t.after(async()=>{await srv.close();await fs.rm(home,{recursive:true,force:true,maxRetries:5});});
  const p=srv.store.create({id:'first',title:'Private title'});
  const q=srv.store.create({id:'second',title:'Other'});
  const api=client(srv.info);
  const send=(data,id='first',headers={})=>fetch(srv.info.url+'/api/projects/'+id+'/agy-session',{
    method:'POST',headers:{'x-zppt-client':'studio','x-zppt-token':srv.info.token,origin:srv.info.url,...headers},body:JSON.stringify(data)});
  return {p,q,srv,agents,send,api};
}
test('tool check requires confirmation and a genuine return, and cannot read a deck or consume a queued job',async t=>{
  const {agents,send,p,q,api,srv}=await setup(t);
  for(const headers of [{origin:'https://example.invalid'},{'x-zppt-client':'bridge'}]){
    assert.equal((await send({action:'login'},'first',headers)).status,403);
  }
  assert.equal(agents.length,0);
  await send({action:'connect'});await until(()=>p.agy?.phase==='ready');
  const rpc=agents[0];
  assert.equal((await send({action:'check-tools'})).status,400);
  assert.equal((await (await send({action:'quota'})).json()).metrics.quota,0.85);
  assert.equal(rpc.turns.length,0);
  rpc.forge=true;
  const check=async()=> (await send({action:'check-tools',confirm:true})).json();
  assert.equal((await check()).metrics.verified,false);
  rpc.forge=false;
  const result=await check();
  assert.ok(result.metrics.verified&&rpc.refused);
  assert.equal(result.metrics.tools,1);
  assert.equal((await rpc.call('zppt_connection_check')).isError,true);
  assert.equal((await (await send({action:'chat',chat:'你好'})).json()).reply,'Hello');
  assert.equal(p.jobs.length,0);
  assert.ok(rpc.turns.every(t=>!t.includes('Private title')&&!t.includes(srv.info.token)));
  const job=await api.createJob('first',{instruction:'做一页插图',scope_kind:'deck',routing});
  await until(()=>!!rpc.finish);
  assert.equal((await rpc.call('zppt_get_deck',{project:'second'})).isError,true);
  assert.equal((await rpc.call('zppt_get_deck',{project:'first'})).isError,false);
  assert.equal((await rpc.call('zppt_connection_check')).isError,true);
  assert.equal((await api.snapshot('first')).jobs.at(-1).agy_model.configured.model,model);
  await api.cancelJob('first',job.id);await until(()=>p.agy?.phase==='ready');
  assert.equal((await rpc.call('zppt_get_deck',{project:'first'})).isError,true);
  await api.createJob('second',{instruction:'parked',scope_kind:'deck',routing});
  await send({action:'inherit',from:'first'},'second');
  await until(()=>q.agy?.phase==='ready');
  assert.equal(agents[1].turns.length,0);
  assert.notEqual(agents[1].sessions[0].url,rpc.sessions.at(-1).url);
  await send({action:'disconnect'},'second');
  assert.ok(!q.agy);
});

test('Antigravity runs from the Studio picker, checks tools, replies to greetings, and follows new decks',{timeout:50000},async t=>{
  const browser=await launchBrowser({width:1160,height:820});
  if(!browser)return t.skip('Chromium unavailable');
  const {srv,p,agents}=await setup(t);
  t.after(()=>browser.close());
  const page=browser.page;
  const click=async selector=>{
    await page.waitFor(`document.querySelector('${selector}')?.offsetWidth`);
    await page.clickSel(selector);
  };
  const fill=async(id,value)=>page.eval(`(()=>{const f=document.getElementById('${id}'); f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('input'));})()`);
  await page.goto(srv.info.url+'/studio/style.css');
  await page.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
  await page.goto(srv.info.url+'/?project=first');
  await click('#agentChoice [data-provider=agy]');
  await click('[data-session=connect]');
  await page.waitFor("document.querySelector('#agentChoice [data-provider=agy][data-active=ready]')");
  assert.equal(agents[0].turns.length,0);
  await click('#agySettings');await click('#agyQuota');
  await page.waitFor("document.querySelector('#agyResult').textContent.includes('85.0%')");
  await click('#agyRun');
  await page.waitFor("document.querySelector('#agyHealth').textContent.includes('工具已验证')");
  await click('#sheet.on [data-close]');
  await fill('composerInput','你好');await click('#composerSend');
  await page.waitFor("document.querySelector('.cli-turn.answer')?.textContent.includes('Hello')");
  assert.equal(p.jobs.length,0);
  await click('#newDeck');
  await page.waitFor("document.querySelector('#npAgent')?.value==='agy'");
  await fill('npId','next');await click('#npGo');
  await page.waitFor("location.search==='?project=next' && document.querySelector('#agentChoice [data-provider=agy][aria-pressed=true][data-active=ready]')");
  assert.equal(agents.length,2);
  assert.equal(agents[1].turns.length,0);
  assert.equal(await page.eval("!!document.querySelector('.cli-turn')"),false);
  await click('#agySettings');await click('#agyOff');
  await page.waitFor("!!document.querySelector('#agentChoice [data-provider=agy][data-active=off]')");
  assert.deepEqual(page.errors,[]);
});

test('a missing login and a quota error never become a ready account',async t=>{
  const home=await temp();
  let code='login';
  const srv=await startServer({home,port:0,writeInfo:false,createAgy:async()=>{
    throw Error(code==='login'?'not signed in user@example.invalid':'429 quota exhausted');
  }});
  t.after(async()=>{await srv.close();await fs.rm(home,{recursive:true,force:true,maxRetries:4});});
  const p=srv.store.create({id:'offline',title:'test'});
  for(code of ['login','quota']){
    const res=await fetch(srv.info.url+'/api/projects/offline/agy-session',{method:'POST',headers:{
      'x-zppt-client':'studio','x-zppt-token':srv.info.token,origin:srv.info.url},body:'{"action":"connect"}'});
    assert.equal(res.status,200);
    await until(()=>p.agy?.phase==='error');
    const state=(await client(srv.info).snapshot('offline')).agy;
    assert.equal(state.error,code);
    assert.doesNotMatch(JSON.stringify(state),/example.invalid/);
    assert.equal(p.jobs.length,0);
  }
});
