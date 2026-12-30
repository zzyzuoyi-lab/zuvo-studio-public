import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {client} from '../src/client.js';
import {startServer} from '../src/server.js';
import {newDeck,applyBatch,validateDeck} from '../src/runtime/deck.js';
import {imageFiles,mediaLayers} from '../studio/static-parts/media.js';
import {observations} from '../studio/static-parts/notes.js';
import {componentPolicy,mixture,recordComponents} from '../src/runtime/component-evidence.js';
import {parts,buildPart} from '../studio/static-parts/kit.js';
import {assemble,exhibit,sets} from '../studio/static-parts/sets.js';
import {nativePart,bindingsFor} from '../src/components/parts.js';
import {launchBrowser} from './helpers/browser.js';

const actor={kind:'agent',id:'component-test'},human={kind:'human',id:'studio'};
test('poster and photo briefs declare their exemption before drafting and keep it through the job check',async t=>{
 for(const intent of ['制作一份纯画报','做杭州西湖摄影集','布展艺术海报','An art poster','photo album'])
   assert.equal(componentPolicy(intent).required,false,intent);
 for(const intent of ['不要摄影集','非艺术海报','用摄影集风格做商业计划书','普通研究汇报'])
   assert.equal(componentPolicy(intent).required,true,intent);
 const {api:c}=await fixture(t);
 const job=await c.createJob('book',{instruction:'静态摄影集，展示杭州四季',scope_kind:'deck'});
 const first=await c.next('book',actor.id,actor.id,1);
 assert.match(first.context.creation.components,/免除/);
 const recipes=(await c.loadRecipes(['base.layered-page-foundation'],actor)).recipes.map(({id,load_token})=>({id,load_token}));
 const plan=await c.designPlan('book',{actor,job_id:job.id,task:'new_deck',static:true,recipes});
 assert.equal(plan.component_policy.required,false);
 assert.match(plan.stage_rule,/fontFace/);
 await c.apply('book',{actor,job_id:job.id,ops:[{op:'add_slide',slide_id:'lake'}]});
 const report=await c.validate('book');
 assert.ok(report.component_review.find(p=>p.plan_id===plan.plan_id)?.exempt);
 assert.ok(!report.issues.some(i=>i.code==='COMPONENT_COMBINATION_REQUIRED'));
 assert.ok(report.issues.length>0,'an empty page must not bypass other checks');
});

test('only real visible, distinct custom groups created by the active plan count',()=>{
 const elements=[
   {id:'panel',group:'caption',type:'shape',shape:'rect',fill:'123456',x:20,y:20,w:220,h:100},
   {id:'title',group:'caption',type:'text',text:'标题',x:40,y:50,w:100,h:40},
   {id:'art',group:'photo',type:'image',src:'assets/example.jpg',x:450,y:20,w:300,h:240},
   {id:'label',group:'photo',type:'text',text:'配图',x:450,y:270,w:100,h:40}
 ];
 const events=elements.map(e=>({op:'add_element',element_id:e.id,revision:2}));
 const report=revisions=>mixture({slides:[{id:'one',elements}]},{revisions},events);
 assert.equal(report([1]).ready,false);
 assert.equal(report([2]).ready,true);
 elements[3].opacity=0;assert.equal(report([2]).ready,false);
});
async function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'static-test-'));
 const srv=await startServer({home,port:0,writeInfo:false});
 t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,maxRetries:5,force:true});});
 const api=client(srv.info);await api.create('book','Test');return {api,srv};
}
test('native parts, original combination geometry, and decorative layers are editable and stay in bounds',()=>{
 for(const [kind,entry]of Object.entries({...parts,...sets})){
  const page=exhibit(entry);
  const copy=structuredClone(page.elements);
  for(const layer of mediaLayers(copy)){
    assert(imageFiles.has(layer.src));
    layer.src='assets/'+layer.src;
  }
  const ops=[{op:'add_slide',slide_id:'s',background:page.background},...copy.map(element=>({op:'add_element',element,slide_id:'s'}))];
  const result=applyBatch(newDeck(),{actor:human,ops}),{deck}=result;
  assert.deepEqual(validateDeck(deck).issues.filter(e=>e.level!=='quality'),[],kind);
  assert(page.elements.every(e=>e.group&&(!e.src||imageFiles.has(e.src))&&!e.motion));
  if(entry.items){
   assert(new Set(bindingsFor(kind,'item','s').map(s=>s.kind)).size>=2,kind);
   const plan={};recordComponents(plan,result,bindingsFor(kind,'show','s'));
   assert.equal(mixture(deck,plan,result.events).ready,true,kind);
   assert.deepEqual(assemble(kind,'item').elements,nativePart(kind,'item',{}));
  }
 }
 assert.deepEqual(buildPart('part-step','test').filter(e=>e.role==='slat').map(e=>e.opacity),[.8,.6,.4,.2]);
 const v=buildPart('part-pie','test',{values:[60,32,20]});
 assert.equal(v.filter(e=>e.role==='percent').reduce((n,e)=>n+parseInt(e.text),0),100);
 assert.equal(v.filter(e=>e.role==='slice').length,3);
 assert.throws(()=>buildPart('part-pie','test',{values:[0,1,2]}));
 assert.throws(()=>nativePart('part-type-pair','test',{}));
 assert.throws(()=>nativePart('part-study','test',{key:'../../invalid'}));
});
test('all anonymous sources have an observation and a reachable example',()=>{
 const atlas=JSON.parse(fs.readFileSync(new URL('../studio/static-parts/atlas.json',import.meta.url),'utf8'));
 assert.equal(observations.length,121);
 assert.equal(atlas.flat().length,2274);
 for(const [i,[page,kind,note]] of observations.entries()){
   assert(atlas[i][page-1]&&sets[kind]&&note.length>12,kind);
 }
});
test('a mixed media component uses only the installed assets and supports a single undo',async t=>{
 const {api}=await fixture(t);
 await api.addComponent('book',{actor:human,id:'case',add_slide:true,kind:'mix-ring',slide_id:'study',data:{}});
 const {deck}=await api.snapshot('book'),images=deck.slides[0].elements.filter(e=>e.type==='image');
 assert.equal(images.length,5);
 assert(images.every(e=>e.src.startsWith('assets/')));
 await assert.rejects(api.addComponent('book',{actor:human,slide_id:'study',kind:'part-case-photo',id:'bad',data:{photo:'../unknown.jpg'}}),e=>e.info.code==='INVALID_OP');
 await api.undo('book',human);
 assert.equal((await api.snapshot('book')).deck.slides.length,0);
});
test('new deck gate rejects invented groups, duplicated kinds, off-page, covered, replaced and deleted members',async t=>{
 const {api:c}=await fixture(t);
 const p='book',job=await c.createJob(p,{instruction:'静态演示，只用图形，使用深色背景',scope_kind:'deck'});
 const work=await c.next(p,actor.id,actor.id,1);
 assert.match(work.context.creation.components,/两种不同/);
 const ctx={actor,job_id:job.id};
 const recipes=(await c.loadRecipes(['base.layered-page-foundation'],actor)).recipes.map(({id,load_token})=>({id,load_token}));
 const {plan_id}=await c.designPlan(p,{...ctx,task:'new_deck',static:true,recipes});
 const post=ops=>c.apply(p,{...ctx,ops});
 const read=async()=> (await c.validate(p)).component_review.find(r=>r.plan_id===plan_id);
 const part=(kind,id,x,slide_id='s')=>c.addComponent(p,{...ctx,id,kind,slide_id,data:{x,y:300},background:false});
 const reject=()=>assert.rejects(c.updateJob(p,job.id,{agent_id:actor.id,status:'completed'}),
   e=>e.info.code==='QUALITY_GATE'&&e.info.issues.some(x=>x.code==='COMPONENT_COMBINATION_REQUIRED'));
 await post([{op:'add_slide',slide_id:'s',background:'081530'},{op:'add_slide',slide_id:'other',background:'081530'},
   ...buildPart('part-frame','fake').map(element=>({op:'add_element',slide_id:'s',element}))]);
 await c.recordRecipeUse(p,{actor,plan_id,recipe_id:recipes[0].id,slide_ids:['s']});
 await part('part-step','edge',12);await part('part-step','dup',350);await part('part-arrow','out',1800);await part('part-fork','othergroup',30,'other');
 assert.equal((await read()).ready,false);await reject();
 const {elements}=await part('part-chevrons','arrows',760);
 assert.equal((await read()).ready,true);
 await post([{op:'add_element',slide_id:'s',element:{id:'mask',type:'shape',shape:'rect',fill:'081530',x:752,y:290,w:140,h:81}}]);
 await reject();await post([{op:'delete_element',element_id:'mask'}]);
 const original=(await c.snapshot(p)).deck.slides[0].elements.filter(e=>e.group==='arrows');
 await post(elements.map(e=>({op:'delete_element',element_id:e.id})));
 await reject();
 await post(original.map(({rev,...element})=>({op:'add_element',slide_id:'s',element})));
 await reject();
 await part('part-arrow','top',935);assert.equal((await read()).ready,true);
 assert.equal((await c.updateJob(p,job.id,{agent_id:actor.id,status:'completed'})).status,'completed');
});
test('static combinations preview and insert, with stable groups and one undo',async t=>{
 const {api:c,srv}=await fixture(t);
 await c.apply('book',{actor:human,ops:[{op:'add_slide',slide_id:'s'}]});
 const b=await launchBrowser({width:1360,height:900});
 if(!b)return t.skip('Chromium unavailable');
 try{
  const p=b.page;
  await p.goto(srv.info.url+'/?project=book&library=static');
  await p.waitFor("!!document.querySelector('[data-part] .zp-stage')");
  await p.clickSel('[data-recipe="mix-stage"]');
  await p.waitFor("document.querySelector('.part-view .zp-stage')?.getBoundingClientRect().width>510");
  await p.clickSel('[data-tone="1"]');
  await p.waitFor("document.querySelector('.part-view .zp-stage')?.getBoundingClientRect().height<700");
  await p.clickSel('[data-use-page]');
  await p.waitFor("!document.querySelector('#sheet.on')");
  await p.waitFor("(async()=> (await import('/studio/core.js')).S.store.confirmed?.slides?.length===2 || document.querySelectorAll('#stage .zp-el').length>180)()");
  const {deck}=await c.snapshot('book');
  assert.equal(deck.slides.length,2);
  assert(new Set(deck.slides[1].elements.map(e=>e.group)).size>=5);
  await p.clickSel('#undoBtn');
  await p.waitFor("document.querySelectorAll('#railList .thumb').length===1");
  assert.equal((await c.snapshot('book')).deck.slides.length,1);
  await p.clickSel('#redoBtn');
  await p.waitFor("document.querySelectorAll('#railList .thumb').length===2");
  assert.equal((await c.snapshot('book')).deck.slides[1].elements.length,deck.slides[1].elements.length);
  await p.clickSel('#undoBtn');
  await p.waitFor("document.querySelectorAll('#railList .thumb').length===1");
  await p.clickSel('[data-ins="library"]');
  await p.waitFor("!!document.querySelector('.lib-card')");
  await p.clickSel('[data-tab="static"]');
  await p.clickSel('[data-mode="pages"]');
  await p.waitFor("!!document.querySelector('[data-example]')");
  await p.eval("(()=>{const b=document.querySelector('[data-decks]');b.value='73';b.dispatchEvent(new Event('change'));return true})()");
  await p.waitFor("document.querySelector('.source-reading').textContent.includes('五张圆形')");
  await p.clickSel('[data-example]');
  await p.waitFor("[...document.querySelectorAll('.part-view img')].filter(e=>e.naturalWidth>0).length===5");
  await p.clickSel('[data-use-page]');
  await p.waitFor("!document.querySelector('#sheet.on')");
  await p.waitFor("document.querySelectorAll('#stage img').length>=5");
  const applied=await c.snapshot('book');
  assert.equal(applied.deck.slides[1].elements.filter(e=>e.type==='image'&&e.src.startsWith('assets/')).length,5);
  await p.clickSel('#undoBtn');
  await p.waitFor("document.querySelectorAll('#railList .thumb').length===1");
  await p.clickSel('[data-ins="library"]');
  await p.waitFor("!!document.querySelector('.lib-card')");
  await p.clickSel('[data-tab="static"]');
  await p.clickSel('[data-mode="part"]');
  await p.clickSel('[data-part="0"]');
  await p.clickSel('[data-use-part]');
  await p.waitFor("document.querySelectorAll('#stage .zp-el').length>=4");
  await p.clickSel('#undoBtn');
  await p.waitFor("document.querySelectorAll('#stage .zp-el').length===0");
  assert.equal((await c.snapshot('book')).deck.slides[0].elements.length,0);
  assert.deepEqual(p.errors,[]);
 }finally{await b.close();}
});
