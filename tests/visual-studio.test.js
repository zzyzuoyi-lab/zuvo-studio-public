import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findChrome, launchBrowser } from './helpers/browser.js';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

test('Studio font picker, text paint, 3D material and one-step frosted crop', {skip:!findChrome(),timeout:35000},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zppt-art-'));
  const srv=await startServer({port:0,home,writeInfo:false});
  const c=client(srv.info);
  let br;
  t.after(async()=>{try{await br?.close();}finally{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:5});}});
  await c.create('styles','样式');
  const {src}=await c.asset('styles','sample.jpg',fs.readFileSync('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg'));
  const elements=[
    {id:'title',type:'text',x:80,y:90,w:500,h:120,text:'天光',fontSize:82,color:'FFFFFF'},
    {id:'card',type:'shape',shape:'rect',x:90,y:330,w:410,h:210,fill:'EBCEBE'},
    {id:'photo',type:'image',src,x:610,y:0,w:670,h:720,fit:'cover'},
  ];
  await c.apply('styles',{actor:{kind:'human',id:'test'},ops:[{op:'add_slide',slide_id:'s',background:'132232'},
    ...elements.map(element=>({op:'add_element',slide_id:'s',element}))]});
  br=await launchBrowser({width:1440,height:900}); const page=br.page;
  await page.goto(srv.info.url+'/studio/style.css');
  await page.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
  await page.goto(srv.info.url+'/?project=styles');
  await page.waitFor("document.querySelectorAll('#stage [data-id]').length===3");
  await page.clickSel('[data-tab=design]');
  async function choose(value){
    const option = JSON.stringify(value);
    await page.waitFor(`[...document.querySelectorAll('#inspector option')].some(o=>o.value===${option})`);
    await page.eval(`(()=>{const s=[...document.querySelectorAll('#inspector option')].find(o=>o.value===${option}).parentNode;
      s.value=${option}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  await page.clickSel('#overlay [data-id=title]');
  await page.waitFor("document.querySelector('#inspector').innerText.includes('字效')");
  await choose('Ma Shan Zheng');
  await page.waitFor("document.querySelector('#stage [data-id=title]').style.fontFamily.includes('Ma Shan Zheng')");
  await choose('gilded');
  await page.waitFor("document.querySelector('#stage .zp-text-inner').style.backgroundImage.includes('linear-gradient')");
  const loaded=await page.eval(`(async()=>{const {bundledFaces}=await import('/studio/typefaces/catalog.js');
    return Promise.all(bundledFaces.map(async f=>(await document.fonts.load('400 42px "'+f.face+'"')).length))})()`);
  assert.deepEqual(loaded,Array(24).fill(1));
  await page.clickSel('#overlay [data-id=card]');
  await choose('prism');
  await page.waitFor("document.querySelector('#stage [data-id=card]').style.transform.includes('perspective')");
  await page.clickSel('#overlay [data-id=photo]');
  await page.waitFor("document.querySelector('#inspector').innerText.includes('添加毛玻璃窗')");
  await page.eval("[...document.querySelectorAll('#inspector button')].find(b=>b.textContent==='添加毛玻璃窗').click()");
  await page.waitFor("document.querySelectorAll('#stage [data-id]').length===5");
  await page.waitFor("(async()=>{const {S}=await import('/studio/core.js');return !S.store.pending.length && !S.store.draft.size})()");
  const snap=await c.snapshot('styles');
  assert.equal(snap.deck.slides[0].elements[3].blur,14);
  assert.equal(snap.deck.slides[0].elements[1].depth,19);
  assert.equal(snap.deck.slides[0].elements[0].textFill.stops.length,6);
  assert.equal(srv.store.get('styles').history.items.at(-1).ops,2);
  await c.undo('styles',{kind:'human',id:'studio'});
  await page.waitFor("document.querySelectorAll('#stage [data-id]').length===3");
  assert.deepEqual(page.errors,[]);
});
