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
import {sampleText} from '../src/hub/examples.js';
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

test('uncommitted previews never create drafts; unapproved images stay transparent and opt-in text stays editable',async t=>{
  const {p,srv,id,c,home}=await fixture(t);
  const lib=new TemplateLibrary(home,srv.store);
  const n=lib.list().length;
  const opts={scope:'deck',revision:p.deck.revision};
  const inspected=lib.inspect(id,opts);
  assert.equal(lib.list().length,n);
  assert.equal(inspected.images.length,1);
  assert.ok(!JSON.stringify(inspected.scene).includes('山间的光'));
  const preview=await c.buildTemplate({...opts,project:id,fields:{e3:{keep:true}}});
  const {blank}=await import('../src/hub/codec.js');
  const {inflateSync}=await import('node:zlib');
  const raw=inflateSync(blank.subarray(41,41+blank.readUInt32BE(33)));
  assert.ok(raw.every(x=>x===0));
  const d=unpack(await c.downloadTemplate(preview.id));
  assert.equal(d.assets.length,1);
  assert.equal(d.assets[0].data,blank.toString('base64'));
  assert.equal(d.scene.slides[0].elements[2].text,'山间的光');
  assert.equal(d.variables.find(v=>v.id==='ve3').fixed,false);
  const copy=await c.applyTemplate(preview.id,{create:true,values:{ve3:'轻舟'}});
  assert.equal((await c.snapshot(copy.project)).deck.slides[0].elements[2].text,'轻舟');
});

test('anonymous text fits a narrow Latin caption, even with dividers, digits and padding',()=>{
  const label={fontSize:33,w:307,h:64,text:'TRAVEL   LOG      02',letterSpacing:2};
  const text=sampleText(label,null,0,6,'text',30);
  assert.match(text,/^[a-z ]+$/i);
  assert.ok(text.length<=11);
  const short=sampleText({...label,text:'EXAMPLE  ×  EXAMPLE',w:152},null,0,0,'text',30);
  assert.ok([...short].length<=3);
});

test('interleaved shelf and image views reuse verified files but discard them after a change',async t=>{
  const {id,draft,c,home,srv}=await fixture(t);
  const second=await c.buildTemplate({project:id,revision:draft.revision,...sampleOptions,name:'另一份'});
  const active=new TemplateLibrary(home,srv.store);
  let reads=0;
  const get=active.get.bind(active);
  active.get=key=>{reads++;return get(key);};
  active.organize(draft.id);
  const photo=active.localView(draft.id).assets[0].src.slice('assets/'.length);
  active.organize(second.id);
  active.media(draft.id,photo);
  active.preview(second.id);
  assert.equal(reads,2);
  fs.writeFileSync(active.file(draft.id),'invalid');
  assert.throws(()=>active.media(draft.id,photo),/校验失败/);
  assert.throws(()=>active.preview(draft.id),/校验失败/);
});

test('split-character titles use distinct sample glyphs, stay editable as one phrase and retain the original deck',async t=>{
  const {c,srv}=await fixture(t);
  const p='split-heading';
  await c.create(p,'试验');
  const ops=[{op:'add_slide',slide_id:'one'}];
  [214,366,767,932].forEach((x,i)=>ops.push({op:'add_element',slide_id:'one',element:{
    id:'g'+i,type:'text',x,y:150,w:184,h:278,text:'绝密原文'[i],fontSize:221,align:'center',valign:'top',color:'000000'}}));
  await c.apply(p,{actor:human,ops});
  const base={project:p,revision:1,scope:'deck'};
  const draft=await c.buildTemplate({...base,fitDisplay:true});
  const {scene}=unpack(await c.downloadTemplate(draft.id));
  assert.equal(scene.slides[0].elements.map(e=>e.text).join(''),'山河有韵');
  assert.deepEqual(draft.inventory.fields[0].line,['ve1','ve2','ve3','ve4']);
  assert.ok(scene.slides[0].elements.every(e=>e.fontSize<152));
  const raw=await c.buildTemplate(base);
  assert.equal(unpack(await c.downloadTemplate(raw.id)).scene.slides[0].elements[0].fontSize,221);
  assert.equal(srv.store.get(p).deck.slides[0].elements.map(e=>e.text).join(''),'绝密原文');
});

test('long vector outlines are validated as geometry, without bypassing private text checks',async t=>{
  const {c}=await fixture(t);
  const id='vector-proof', path='M0 0 '+ 'C 1 2 3 4 5 6 '.repeat(4500)+'Z';
  await c.create(id,'geometry');
  await c.apply(id,{actor:human,ops:[{op:'add_slide',slide_id:'s'},{op:'add_element',slide_id:'s',
    element:{id:'freeform',type:'shape',shape:'custom',path,x:0,y:0,w:100,h:100,fill:'123456'}}]});
  const built=await c.buildTemplate({project:id,revision:1,scope:'deck'});
  const data=unpack(await c.downloadTemplate(built.id));
  assert.equal(data.scene.slides[0].elements[0].path,path);
  for(const bad of ['M1 1 L2',path+' https://invalid.example','M 0 0 L 1 99999','M0 0 '+'L1 1 '.repeat(30001)]){
    const q=structuredClone(data);q.scene.slides[0].elements[0].path=bad;q.preview.digest=digest(q.scene);
    assert.throws(()=>unpack(pack(q)),/矢量轮廓/);
  }
  for(const privateText of ['test@example.org','api_key:do-not-upload','A'.repeat(48001)]){
    const q=structuredClone(data);q.scene.slides[0].elements[0].text=privateText;q.preview.digest=digest(q.scene);
    assert.throws(()=>unpack(pack(q)),/第 1 页 · 对象 1/);
  }
});

test('an outline and foreground keep one sample and edit, adjacent styles regroup after replacement',async t=>{
  const {c}=await fixture(t);
  const id='outline-demo';
  await c.create(id,'outline');
  const label={x:120,y:80,w:480,h:60,fontSize:28,group:'pair',text:'这是一段私人的原始标题',type:'text',align:'center'};
  const els=[{...label,id:'back',color:'FFFFFF'},{...label,id:'front',color:'AA0011',y:81},
    {...label,id:'elsewhere',y:400,color:'AA0011'},
    {type:'text',id:'rich',x:100,y:220,w:680,h:64,fontSize:20,color:'303030',
      runs:[{text:'A'.repeat(48)},{text:'B',bold:true},{text:'C'.repeat(48)}]}];
  await c.apply(id,{actor:human,ops:[{op:'add_slide',slide_id:'s'},...els.map(element=>({op:'add_element',slide_id:'s',element}))]});
  const d=await c.buildTemplate({project:id,revision:1,scope:'deck',fields:{e4:{example:'例子'}}});
  const [a,b,,rich]=unpack(await c.downloadTemplate(d.id)).scene.slides[0].elements;
  assert.equal(a.text,b.text);assert.equal(rich.runs.length,1);
  assert.equal(d.inventory.fields.length,3);
  const used=await c.applyTemplate(d.id,{create:true,values:{ve1:'一起修改'}});
  const [x,y,z]=(await c.snapshot(used.project)).deck.slides[0].elements;
  assert.equal(x.text,'一起修改');assert.equal(y.text,x.text);assert.notEqual(z.text,x.text);assert.notEqual(x.color,y.color);
});
test('local deletion is confirmed, scoped to a saved copy, and persists after reopening', async t=>{
  const {draft,c,srv,p,home}=await fixture(t);
  const {id,time}=draft, original=structuredClone(p.deck);
  const {url,token}=srv.info,bytes=await c.downloadTemplate(id);
  const call=(action,data,transport='studio')=>fetch(url+'/api/templates/local/'+id+'/'+action,{
    method:'POST',headers:{origin:new URL(url).origin,'x-zppt-client':transport,'x-zppt-token':token},body:JSON.stringify(data)});
  const {recipe}=await (await call('install',{reviewed:id})).json();
  const del={confirm:id,time};
  assert.equal((await call('remove',del,'mcp')).ok,false);
  assert.equal((await call('remove',{...del,time:time-1})).ok,false);
  assert.equal((await call('remove',{})).ok,false);
  assert.ok(srv.store.recipes.has(recipe));
  assert.deepEqual(await (await call('remove',del)).json(),{removed:id});
  assert.equal(srv.store.recipes.has(recipe),false);
  assert.equal((await call('remove',del)).ok,false);
  const reopened=new TemplateLibrary(home,srv.store);
  assert.equal(fs.existsSync(reopened.file(id)),false);
  assert.equal(reopened.list().length,0);
  assert.ok(!Object.values(reopened.cache).some(x=>x.id===id));
  assert.deepEqual(p.deck,original);
  assert.equal((await c.importTemplate(bytes)).id,id);
});
