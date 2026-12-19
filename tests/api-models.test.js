import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApiAgent } from '../src/bridge/api-agent.js';
import { startServer } from '../src/server.js';
import { launchBrowser } from './helpers/browser.js';

const input = { action:'models', base:'https://example.invalid/tenant/v1/chat/completions/', key:'local-test-key' };

test('discovery only sends an authenticated GET to the configured provider and returns unique IDs', async () => {
  const calls = [];
  const agent = new ApiAgent(async (url, options) => {
    calls.push([url.href, options.method, options.headers.authorization, options.body, options.redirect]);
    return Response.json({data:[null,{id:'z'},{id:'a/b',owner:'private'},{id:'a/b'}, {id:'x'.repeat(151)}, {id:'bad\nname'}]});
  });
  assert.deepEqual(await agent.handle(null,input), {models:['a/b','z']});
  assert.deepEqual(calls,[['https://example.invalid/tenant/v1/models','GET','Bearer '+input.key,undefined,'error']]);
  for (const base of ['http://remote.invalid','https://user@remote.invalid','https://remote.invalid?foo=1'])
    await assert.rejects(agent.handle(null,{...input,base}));
  assert.equal(calls.length,1);
  assert.equal(agent.pending.size,0);
});

test('model errors and credentials stay out of the returned catalog', async () => {
  for (const response of [Response.json({data:[]}), new Response(input.key,{status:401}),
    Response.json({data:[{id:input.key}]}),new Response('x'.repeat(1024*1024+1)),new Response('not JSON')]) {
    const agent = new ApiAgent(async()=>response);
    await assert.rejects(agent.handle(null,input), e=>e.code==='INVALID' && !e.message.includes(input.key));
  }
});

test('API Key UI discovers models, handles changes and only tests a selected model on submit', {timeout:45000}, async t=>{
  const browser=await launchBrowser();
  if(!browser)return t.skip('Chromium unavailable');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-models-'));
  const studio=await startServer({home,port:0,writeInfo:false});
  const p=browser.page, calls=[];
  const provider=createServer(async (req,res)=>{
    let body='';
    for await(const chunk of req)body+=chunk;
    calls.push([req.method,req.url,body,req.headers.authorization]);
    res.setHeader('content-type','application/json');
    if(req.url==='/other/models') { res.writeHead(404); res.end('{}'); return; }
    if(req.method==='GET') {
      if(req.headers.authorization==='Bearer old-key') {
        setTimeout(()=>res.end(JSON.stringify({data:[{id:'stale'}]})),1300);
      } else res.end(JSON.stringify({data:[{id:'zeta'},{id:'alpha'},{id:'alpha'}]}));
      return;
    }
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'OK',ops:[]})}}]}));
  });
  t.after(async()=>{
    await browser.close(); provider.close(); await studio.close();
    fs.rmSync(home,{recursive:true,force:true,maxRetries:5});
  });
  await new Promise(r=>provider.listen(0,'127.0.0.1',r));
  const address='http://127.0.0.1:'+provider.address().port;
  const project=studio.store.create({id:'demo',title:'Private slide title'});
  project.apply({actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'s1'}]});
  await p.goto(studio.info.url+'/studio/style.css');
  await p.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
  await p.goto(studio.info.url+'/?project=demo');
  await p.waitFor("document.querySelector('[data-provider=api]')?.offsetWidth");
  await p.clickSel('[data-provider=api]');
  await p.waitFor("document.querySelector('#configApi')?.offsetWidth");
  await p.clickSel('#configApi');
  const fill=(field,value)=>p.eval(`(()=>{const f=document.getElementById('${field}'); f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('input'));})()`);
  await fill('apiBase',address+'/v1/');
  await fill('apiKey','old-key');
  await p.clickSel('#refreshApiModels');
  await p.waitFor("document.querySelector('#apiCatalog').textContent.includes('正在')");
  await fill('apiKey',input.key);
  await p.waitFor("document.querySelector('#apiModels').options.length===4");
  await new Promise(r=>setTimeout(r,850));
  assert.deepEqual(await p.eval("Array.from(document.querySelector('#apiModels').options,o=>o.value)"),['','alpha','zeta','manual']);
  assert.equal(calls.at(-1)[3],'Bearer '+input.key);
  assert.ok(calls.every(([method,url,body])=>method==='GET' && url==='/v1/models' && body===''));
  const count=calls.length;
  await fill('apiBase',address+'/other');
  await new Promise(r=>setTimeout(r,700));
  assert.equal(calls.length,count,'do not automatically forward the key after a destination change');
  await p.clickSel('#refreshApiModels');
  await p.waitFor("document.querySelector('#apiCatalog').textContent.includes('手动输入')");
  assert.ok(await p.eval("document.querySelector('#apiModel').offsetWidth>0"));
  await fill('apiBase',address+'/v1/chat/completions');
  await p.clickSel('#refreshApiModels');
  await p.waitFor("document.querySelector('#apiModels').options.length===4");
  await p.eval("const menu=document.querySelector('#apiModels');menu.value='zeta';menu.dispatchEvent(new Event('change'))");
  await p.clickSel('#testApi');
  await p.waitFor("document.querySelector('#forgetApi')?.offsetWidth");
  assert.equal(calls.filter(c=>c[0]==='POST').length,1);
  assert.equal(calls.at(-1)[1],'/v1/chat/completions');
  assert.equal(JSON.parse(calls.at(-1)[2]).model,'zeta');
  assert.doesNotMatch(calls.at(-1)[2], /Private slide title|local-test-key/);
  assert.equal(await p.eval("document.querySelector('#apiKey').value"),'');
  assert.ok(!await p.eval("JSON.stringify([localStorage,sessionStorage]).includes('local-test-key')"));
  assert.deepEqual(p.errors,[]);
});
