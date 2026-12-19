import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {createExample,human,sampleOptions} from '../scripts/design-hub-example.mjs';
import {pack,unpack,hash,digest} from '../src/hub/codec.js';
import {TemplateLibrary} from '../src/hub/library.js';
import {encodePng} from '../src/components/png.js';

async function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-template-'));
  const srv=await startServer({home,port:0,writeInfo:false}), c=client(srv.info);
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:3});});
  const {id,draft}=await createExample(c);
  return {id,draft,c,srv,p:srv.store.get(id),home};
}
test('zero-call extraction uses final effective edits, licensed assets, neutral fields and reproducible replay',async t=>{
  const {id,draft,c,p}=await fixture(t);
  const source=structuredClone(p.deck),opts={project:id,revision:p.deck.revision,...sampleOptions};
  const again=await c.buildTemplate(opts);
  assert.equal(again.usage.calls,0);assert.equal(again.usage.hit,true);
  assert.equal(draft.workflow.mode,'observed');assert.equal(draft.workflow.removed,15);
  assert.ok(draft.workflow.phases.some(p=>p.actor==='agent'));
  assert.ok(draft.recipe.depends.includes('base.layered-page-foundation'));
  assert.deepEqual(again.id,draft.id);
  const bytes=await c.downloadTemplate(draft.id);
  const data=unpack(bytes);
  assert.equal(hash(bytes),draft.id);assert.equal(data.assets.length,1);
  assert.equal(data.scene.slides[1].elements[2].x,84);
  const move=data.workflow.phases.flatMap(p=>p.edits).find(e=>e.target==='e8'&&e.kind==='move');
  assert.equal(move.from.x,78);
  assert.doesNotMatch(bytes.toString(),/私人|初稿|提示词|source.jpg|山间的光|沿山而行|load_token/);
  assert.equal((await c.importTemplate(bytes)).id,draft.id);
  const clean=await c.buildTemplate({...opts,licenses:{},fields:{e3:{fixed:true}}});
  assert.equal(clean.scan.unlicensed,1);
  const sanitized=unpack(await c.downloadTemplate(clean.id));
  assert.equal(sanitized.assets[0].credit,'Zuvo 占位图');
  assert.equal(sanitized.scene.slides[0].elements[2].text,'山间的光');
  await assert.rejects(c.applyTemplate(clean.id,{project:id,revision:p.deck.revision,values:{ve3:'修改'}}));
  await assert.rejects(c.buildTemplate({...opts,revision:0}),e=>e.info.code==='STALE_REVISION');
  assert.deepEqual(p.deck,source);
});

test('one transaction preserves native motion, layer order, grouping, locks and links when reused twice',async t=>{
  const {draft,c,srv}=await fixture(t);
  const replace='data:image/png;base64,'+encodePng(130,330,()=>[63,96,27,255]).toString('base64');
  const args={create:true,values:{ve1:replace,ve3:'蓝',ve8:'换一个主题'},palette:{F3BC83:'4FAFC4'}};
  const a=await c.applyTemplate(draft.id,args), p=srv.store.get(a.project);
  const s=p.deck.slides;
  assert.equal(s[0].elements[0].fit,'cover');
  assert.equal(s[0].elements[2].text,'蓝');
  assert.equal(s[1].elements[2].text,'换一个主题');
  assert.equal(s[0].elements[1].fill,'4FAFC4');
  assert.equal(s[2].transition.kind,'morph');
  assert.equal(s[0].elements[3].link.slide,s[1].id);
  assert.equal(s[1].elements[2].motion.length,2);
  assert.equal(s[1].elements[2].morph,s[2].elements[2].morph);
  assert.equal(s[1].elements[2].group,s[1].elements[1].group);
  const ref={project:p.id,revision:p.deck.revision};
  await assert.rejects(c.applyTemplate(draft.id,{...ref,values:{ve3:'海'.repeat(250)}}));
  await c.applyTemplate(draft.id,{...ref,swap:true,tempo:1.25});
  assert.equal(p.deck.slides[5].transition.duration,920);
  assert.equal(p.deck.slides[3].elements[0].x,0);
  assert.equal(p.deck.slides[4].elements[2].motion[0].duration,592);
  assert.notEqual(p.deck.slides[3].elements[2].morph,s[0].elements[2].morph);
  assert.equal(p.deck.slides.length,6);
  await assert.rejects(c.applyTemplate(draft.id,ref),e=>e.info.code==='STALE_REVISION');
  await c.undo(p.id,human);assert.equal(p.deck.slides.length,3);
  await c.redo(p.id,human);assert.equal(p.deck.slides.length,6);
  const out=await c.export(p.id);
  assert.equal(out.motion.native,16);assert.equal(out.effects.transitions,2);
  const imp=await srv.store.importPptx(fs.readFileSync(out.file),{id:'roundtrip',filename:'example.pptx',companion:null});
  const imported=srv.store.get('roundtrip');
  assert.equal(imported.deck.slides.length,6);
  const fallback=await c.buildTemplate({project:imported.id,revision:imported.deck.revision});
  assert.equal(fallback.workflow.mode,'structure');
  assert.equal(fallback.workflow.history,'import');
});

test('component selection remaps groups and skips out-of-scope links, partial history degrades honestly',async t=>{
  const {id,p,c}=await fixture(t);
  const spec={project:id,revision:p.deck.revision,scope:'component',slides:['page1'],elements:['title0','line0','num0']};
  const part=await c.buildTemplate(spec);
  assert.equal(part.scan.links,1);
  await c.applyTemplate(part.id,{project:id,revision:p.deck.revision,into:'page3'});
  assert.equal(p.deck.slides.length,3);
  assert.equal(p.deck.slides[2].elements.length,8);
  p.events.splice(0,4);
  const fallback=await c.buildTemplate({...spec,revision:p.deck.revision});
  assert.equal(fallback.workflow.history,'incomplete');
  assert.equal(fallback.workflow.phases.length,0);
});

test('package import rejects hostile input before display and versioned migration revalidates it',async t=>{
  const {draft,c}=await fixture(t);
  const data=unpack(await c.downloadTemplate(draft.id));
  for(const change of [
    x=>x.assets[0].data='PHN2Zz4=',
    x=>x.assets[0].src='../../outside.jpg',
    x=>x.scene.slides[0].elements[0].src='http://localhost',
    x=>x.scene.slides[0].elements[0].src='data:image/svg+xml;base64,PHN2Zz4=',
    x=>x.scene.slides[1].elements[1].onclick='alert(1)',
    x=>x.scene.slides[1].elements[1].provenance={prompt:'private'},
    x=>x.workflow.steps[0]={action:'delete_slide',slide:'s1'},
    x=>x.recipe.status='verified',
    x=>x.manifest.name='token:secret',
    x=>x.version=99,
  ]){
    const q=structuredClone(data);change(q);q.preview.digest=digest(q.scene);
    assert.throws(()=>unpack(pack(q)));
  }
  assert.throws(()=>unpack(Buffer.from('PK\x03\x04')));
  assert.throws(()=>unpack(Buffer.from('{"sha256":"bad","template":{}}')));
  const old=structuredClone(data);old.version=1;old.fields=old.variables;delete old.variables;
  assert.deepEqual(unpack(pack(old)),data);
});

test('imported recipe requires approval and goes through load, plan, application and verification',async t=>{
  const {home,draft,srv}=await fixture(t);
  const lib=new TemplateLibrary(home,srv.store);
  assert.throws(()=>lib.use(draft.id,{create:true,recipe:true}));
  assert.throws(()=>lib.install(draft.id,{reviewed:'other'}));
  const {recipe}=lib.install(draft.id,{reviewed:draft.id});
  assert.equal(srv.store.recipes.get(recipe).status,'documented');
  const loaded=srv.store.recipes.load([recipe],'not-the-author');
  assert.doesNotMatch(loaded[0].body,/untrustedDesignNotes/);
  const p=srv.store.get('mountain-study');
  assert.throws(()=>p.designPlan({task:'new_slides',recipes:loaded},{kind:'agent',id:'another'}),e=>e.code==='RECIPE_NOT_LOADED');
  const {receipt}=lib.use(draft.id,{create:true,recipe:true});
  assert.equal(receipt.status,'closed');
  const r=receipt.recipes.find(q=>q.id===recipe);
  assert.ok(r.loaded&&r.planned&&r.applied&&r.verified);
});

test('an agent cannot certify unrelated slides, escape a selection, or replace an installed recipe by declaring it verified',async t=>{
  const {draft,srv,c,id,p}=await fixture(t);
  const {recipe}=await (await fetch(srv.info.url+'/api/templates/local/'+draft.id+'/install',{
    method:'POST',headers:{'x-zppt-token':srv.info.token},body:JSON.stringify({reviewed:draft.id}),
  })).json();
  const who={kind:'agent',id:'hub-rx'};
  const asAgent=client(srv.info,{transport:'mcp'});
  await c.register({agent_id:who.id,capabilities:['ppt_editing']});
  const loaded=await asAgent.loadRecipes([recipe],who);
  assert.match(loaded.recipes[0].body,/geometry/);
  const planFor=async scope=>{
    const j=await c.createJob(id,{instruction:'插入已经确认的模板',...scope,routing:{mode:'manual',target_agent_id:who.id}});
    const work=await asAgent.next(id,who.id,'测试用户',1);
    assert.equal(work.job.id,j.id);
    const data={task:'new_slides',actor:who,recipes:loaded.recipes,job_id:j.id};
    const {plan_id}=await asAgent.designPlan(id,data);
    return {project:id,revision:p.deck.revision,actor:who,job_id:j.id,plan_id};
  };
  const restricted=await planFor({element_ids:['title1'],slide_id:'page2'});
  const before=p.deck.revision;
  await assert.rejects(asAgent.applyTemplate(draft.id,restricted),e=>e.info?.code==='SCOPE_VIOLATION');
  assert.equal(p.deck.revision,before);
  await assert.rejects(asAgent.recordRecipeUse(id,{...restricted,recipe_id:recipe,slide_ids:['page2'],replayedTemplate:draft.id}),
    e=>e.info?.code==='RECIPE_NOT_APPLIED');
  await c.cancelJob(id,restricted.job_id);
  const allowed=await planFor({scope_kind:'deck'});
  const result=await asAgent.applyTemplate(draft.id,allowed);
  assert.equal(result.receipt.recipes[0].verified,true);
  const target=p.deck.slides.at(-1).elements[2].id;
  await c.apply(id,{actor:human,ops:[{op:'update_element',element_id:target,props:{x:607}}]});
  const verified=await asAgent.verifyRecipeUse(id,allowed);
  assert.equal(verified.recipes[0].verified,false);
  await c.cancelJob(id,allowed.job_id);
});

test('privacy scan suppresses private text, invisible content and metadata; locks and mixed styles survive reuse',async t=>{
  const {p,id,c,srv}=await fixture(t);
  await c.apply(id,{actor:human,ops:[
    {op:'update_element',element_id:'title0',props:{text:'test-user@example.org',name:'个人身份'}},
    {op:'update_element',element_id:'title1',props:{text:'不可见正文',x:-950}},
    {op:'update_element',element_id:'title2',props:{locked:true,runs:[{text:'换个',color:'EFC98B'},{text:'角度',bold:true}]}},
  ]});
  const options={project:id,scope:'deck',revision:p.deck.revision,fields:{e3:{fixed:true},e8:{fixed:true}}};
  const data=await c.buildTemplate(options);
  assert.equal(data.scan.sensitive,1);assert.equal(data.scan.hidden,1);
  const bytes=await c.downloadTemplate(data.id);
  assert.doesNotMatch(bytes.toString(),/test-user|个人身份|不可见正文/);
  const copy=await c.applyTemplate(data.id,{create:true,values:{ve13:'披星戴月'}});
  const el=srv.store.get(copy.project).deck.slides[2].elements[2];
  assert.equal(el.locked,true);
  assert.equal(el.runs.map(r=>r.text).join(''),'披星戴月');
  await assert.rejects(c.apply(copy.project,{actor:{kind:'agent',id:'designer'},ops:[{op:'delete_element',element_id:el.id}]}),e=>e.info?.code==='LOCKED');
});

test('silent H.264: separate consent, metadata removal, media playback and native export',async t=>{
  const {c,srv}=await fixture(t);
  const id='media';
  await c.create(id,'短片');
  const {src}=await c.asset(id,'film.mp4',fs.readFileSync('previews/tutorials/tut-b7/assets/tide.mp4'));
  const poster=(await c.asset(id,'poster.jpg',fs.readFileSync('previews/tutorials/tut-b7/assets/tide.jpg'))).src;
  await c.apply(id,{actor:human,ops:[{op:'add_slide',slide_id:'first'},{op:'add_element',slide_id:'first',
    element:{type:'video',id:'silent',src,poster,x:0,y:0,w:1280,h:720,loop:true,muted:true,fit:'cover'}}]});
  const opts={project:id,revision:1};
  const denied=await c.buildTemplate(opts);
  assert.equal(denied.inventory.media.length,1);assert.ok(!denied.inventory.media[0].src.endsWith('.mp4'));
  const allow=await c.buildTemplate({...opts,licenses:{video1:{confirmed:true,license:'作者自制',credit:'Studio 测试'}}});
  assert.equal(allow.inventory.media.length,2);
  const packet=unpack(await c.downloadTemplate(allow.id));
  const movie=packet.assets.find(a=>a.src.endsWith('.mp4'));
  assert.ok(movie);assert.ok(!Buffer.from(movie.data,'base64').includes(Buffer.from('udta')));
  const {project}=await c.applyTemplate(allow.id,{create:true});
  const el=srv.store.get(project).deck.slides[0].elements[0];
  assert.equal(el.type,'video');assert.ok(el.loop&&el.muted);
  const out=await c.export(project);
  assert.ok(out.bytes>100000);
});
