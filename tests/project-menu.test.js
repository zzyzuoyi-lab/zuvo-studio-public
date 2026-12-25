import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {launchBrowser} from './helpers/browser.js';

const actor={kind:'human',id:'studio'};
async function setup(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'menu-test-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,maxRetries:5,force:true});});
  const c=client(srv.info);
  await c.create('ppt-001','听潮记');
  await c.apply('ppt-001',{actor,ops:[{op:'add_slide',slide_id:'s'}]});
  return {srv,c};
}
test('projects move to a recoverable collection, with stale, busy and non-studio actions rejected',async t=>{
  const {srv,c}=await setup(t);
  const p=srv.store.get('ppt-001'),rev=p.deck.revision;
  const original=fs.readFileSync(p.deckFile);
  const change=(cmd,body,origin=srv.info.url)=>fetch(srv.info.url+'/api/projects/ppt-001/'+cmd,{
    method:'POST',headers:{origin,'x-zppt-token':srv.info.token,'x-zppt-client':'studio','content-type':'application/json'},
    body:JSON.stringify({confirm:'ppt-001',...body})
  });
  assert.equal((await change('trash',{revision:rev},'http://example.invalid')).status,403);
  assert.equal((await change('trash',{revision:rev-1})).status,409);
  assert.equal((await change('trash',{revision:rev,confirm:'another'})).status,400);
  const job=await c.createJob('ppt-001',{instruction:'检查',scope_kind:'deck'});
  assert.equal((await change('trash',{revision:rev})).status,409);
  await c.cancelJob('ppt-001',job.id);
  const before=fs.readFileSync(p.deckFile);
  const r=await change('trash',{revision:rev});
  assert.equal(r.status,200);
  const {key}=await r.json();
  assert.deepEqual(srv.store.list(),[]);
  assert.throws(()=>srv.store.get(p.id));
  assert.throws(()=>srv.store.create({id:p.id}));
  assert.equal((await change('restore',{key:'stale'})).status,404);
  assert.equal((await change('restore',{key})).status,200);
  assert.equal(srv.store.get(p.id).deck.title,'听潮记');
  assert.equal(srv.store.get(p.id).deck.revision,JSON.parse(original).revision);
  assert.deepEqual(fs.readFileSync(p.deckFile),before);
});
test('menu displays titles, rename, cancel, delete the current or last deck, and restore after reload',async t=>{
  const {srv,c}=await setup(t);
  await c.create('ppt-002','海上日出');
  const browser=await launchBrowser({width:1370,height:850});
  if(!browser)return t.skip('Chromium unavailable');
  const p=browser.page;
  const waitTitle=s=>p.waitFor("document.querySelector('#projName')?.textContent==="+JSON.stringify(s));
  const menu=async()=>{await p.clickSel('#projBtn');await p.waitFor("!!document.querySelector('#menu.on .menu-action')");};
  const remove=async()=>{await p.clickSel('.menu-row .menu-action');await p.waitFor("!!document.querySelector('#sheet.on .project-trash')");};
  try{
    await p.goto(srv.info.url+'/?project=ppt-001');
    await waitTitle('听潮记');await menu();
    assert.deepEqual(await p.eval("[...document.querySelectorAll('.menu-row .mi-label')].map(n=>n.textContent)"),['听潮记','海上日出']);
    if(process.env.ZUVO_MENU_SHOT)await p.screenshot(process.env.ZUVO_MENU_SHOT);
    await remove();await p.clickSel('#sheet [data-close]');
    assert.equal(srv.store.list().length,2);
    await p.clickSel('#renameDeck');
    await p.eval("(()=>{const t=document.querySelector('#deckTitle');t.value='新标题';t.dispatchEvent(new Event('change'));t.blur();return true})()");
    await waitTitle('新标题');await menu();await remove();
    await p.clickSel('.project-trash');await waitTitle('海上日出');
    assert.equal(srv.store.list().length,1);
    await menu();await remove();await p.clickSel('.project-trash');
    await p.waitFor("!!document.querySelector('#sheet.on [data-restore-list]')");
    assert.equal(srv.store.list().length,0);
    await p.clickSel('[data-restore-list]');await p.clickSel('[data-restore="1"]');
    await waitTitle('新标题');
    assert.equal(srv.store.list()[0].slides,1);
    assert.deepEqual(p.errors,[]);
  }finally{await browser.close();}
});
