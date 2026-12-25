import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {newDeck,applyBatch,typographyIssues} from '../src/runtime/deck.js';
import {composeVisual} from '../src/runtime/visual-composer.js';
import {demonstrates} from '../src/runtime/creative.js';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {projectTools} from '../src/bridge/project-tools.js';
import {ApiAgent} from '../src/bridge/api-agent.js';
import {findChrome} from './helpers/browser.js';

const fresh=()=>newDeck({id:'trial'});
const actor={kind:'agent',id:'codex'};
const pictures=['one','two','three'].map((name,i)=>({src:'assets/'+name+'.jpg',width:1920,height:1080,
  detail:15,coverage:100,text_zones:[{zone:i?'右上':'左下',ink:i?'深字':'白字',clear:95}]}));
const brief={title:'雪线之上',body:'越过山脊，云海就在脚下。',slide_id:'a',purpose:'cover',assets:[pictures[0].src]};
const propose=(deck,b={},assets=pictures)=>composeVisual(deck,{...brief,...b},assets);
function apply(deck,suggestion){
  for(const stage of suggestion.stages)deck=applyBatch(deck,{actor,ops:stage.ops}).deck;
  return deck;
}
test('source, crop, type and opening follow the photograph and brief, not the previous project',()=>{
  const deck=fresh(),copy=structuredClone(deck);
  const nature=propose(deck,{style:'ink',focus:{x:230,y:470}});
  const hardware=propose(deck,{style:'industrial'});
  assert.deepEqual(deck,copy);
  assert.equal(nature.placement.side,'right');
  assert.equal(hardware.placement.side,'left');
  assert.notEqual(nature.placement.heading,hardware.placement.heading);
  assert.notEqual(nature.recipe,hardware.recipe);
  for(const proposal of [nature,hardware]){
    const d=apply(deck,proposal);
    assert.equal(d.slides.length,1);
    assert.equal(d.slides[0].background.image,brief.assets[0]);
    assert.ok(demonstrates(proposal.recipe,new Set(['a']),d.slides));
    assert.deepEqual(typographyIssues(d),[]);
    assert.deepEqual(proposal.warnings,[]);
  }
  const built=apply(deck,nature);
  const next=propose(built,{slide_id:'b',purpose:'feature',assets:pictures.map(p=>p.src),style:'industrial'});
  assert.notEqual(next.src,nature.src);
  assert.equal(next.placement.heading,nature.placement.heading);
  assert.ok(!next.stages.flatMap(s=>s.ops).some(op=>op.op==='set_deck'));
  const close=propose(built,{slide_id:'b',purpose:'closing',focus:{x:420,y:460}});
  assert.ok(close.placement.detail_crop);
  const crop=apply(built,close).slides[1].elements.find(e=>e.crop).crop;
  const ratio=1920*(1-(crop.l||0)-(crop.r||0))/(1080*(1-(crop.t||0)-(crop.b||0)));
  assert.ok(Math.abs(ratio-16/9)<.001);
});
test('refuses weak or foreign pictures, unsafe paths, invented values and overrides',()=>{
  const d=fresh();
  for(const props of [{width:480},{flat:true},{unavailable:true},{coverage:30},{src:'assets/unknown.jpg'}])
    assert.throws(()=>propose(d,{},[{...pictures[0],...props}]),{code:'VISUAL_ASSET_REQUIRED'});
  for(const b of [{assets:['../other.jpg']},{purpose:'sequence'},{purpose:'timeline'},{purpose:'metric',value:'1-.'},
     {purpose:'parts',parts:[]},{focus:{x:500,y:350},assets:pictures.map(a=>a.src)},{notes:'extra'}])
    assert.throws(()=>propose(d,b),{code:'INVALID'});
  assert.throws(()=>propose(d,{title:'数据未核实'}),{code:'QUALITY_GATE'});
  assert.throws(()=>propose(d,{title:'很长的一个标题'.repeat(6)}),{code:'COPY_TOO_LONG'});
  d.theme.motion_recipe='transition.pull-tab-nav';
  assert.throws(()=>propose(d),{code:'MOTION_RECIPE_CHANGED'});
  const still=apply(d,propose(d,{static:true}));
  assert.ok(!still.slides[0].elements.some(e=>e.motion));
});
test('parts keep the inspected anchors and relocate the heading away from pins',()=>{
  const parts=[{x:450,y:90,end_x:255,end_y:205,title:'头梁',description:'弧面贴合头顶'},
    {x:772,y:440,end_x:1005,end_y:490,title:'耳罩'}];
  const q=propose(fresh(),{purpose:'parts',parts,body:undefined});
  const d=apply(fresh(),q);
  const elements=d.slides[0].elements;
  const h=elements.find(e=>e.textRole==='heading');
  assert.equal(elements.filter(e=>e.type==='line').length,2);
  const pins=elements.filter(e=>e.role==='callout_pin');
  assert.deepEqual(pins.map(e=>[e.x+e.w/2,e.y+e.h/2]),parts.map(p=>[p.x,p.y]));
  assert.ok(h.x>parts[0].x || h.y>parts[0].y);
  assert.deepEqual(q.warnings,[]);
  assert.throws(()=>propose(fresh(),{purpose:'parts',parts:[parts[0],parts[0]],body:undefined}),{code:'LABEL_COLLISION'});
});
test('horizontal chapter progress, timeline cues, metric units, and user-requested static slides',()=>{
  let d=fresh();
  const tabs=['森林','山脊','日落'];
  const seq=(i,opts={})=>propose(d,{purpose:'sequence',slide_id:'s'+i,active:i,tabs,
    assets:[pictures[i-1].src],title:tabs[i-1],...opts});
  const first=seq(1);
  d=apply(d,first);
  assert.throws(()=>seq(2,{active:1}),{code:'INVALID'});
  assert.throws(()=>seq(2,{assets:[pictures[0].src]}),{code:'INVALID'});
  const second=seq(2);
  assert.notEqual(first.recipe,second.recipe);
  assert.ok([first,second].every(p=>['motion.cutout-window-pan','motion.parallax-glass-split'].includes(p.recipe)));
  d=apply(d,second);
  d=apply(d,seq(3));
  const marks=d.slides.map(s=>s.elements.find(e=>e.morph==='progressHead'));
  assert(marks.every((m,i)=>m.y===marks[0].y && (!i||m.x>marks[i-1].x)));
  assert(d.slides.every(s=>s.elements.every(e=>e.morph!=='drawer')));
  assert.ok(demonstrates(second.recipe,new Set(['s2']),d.slides));
  assert.ok(demonstrates(first.recipe,new Set(['s1','s2','s3']),d.slides));
  const opts={purpose:'timeline',steps:tabs.map(label=>({label,detail:'下一处观景点'})),body:undefined};
  const roadmap=apply(d,propose(d,opts)).slides.at(-1);
  const dots=roadmap.elements.filter(e=>e.motion?.path);
  assert.equal(dots.length,20);
  assert.equal(dots.at(-1).motion.delay,304);
  assert.equal(roadmap.elements.find(e=>e.text===tabs.at(-1)).motion.delay,dots[0].motion.duration);
  const staticPage=apply(d,propose(d,{...opts,static:true})).slides.at(-1);
  assert.ok(!staticPage.transition && !staticPage.elements.some(e=>e.motion));
  assert.equal(staticPage.elements.filter(e=>e.shape==='ellipse').length,3);
  const metric=propose(fresh(),{purpose:'metric',title:'年度产量',assets:[pictures[1].src],value:'1,240',unit:'件'});
  assert.equal(metric.placement.side,'right');
  const el=apply(fresh(),metric).slides[0].elements;
  const value=el.find(e=>e.text==='1,240'),unit=el.find(e=>e.text==='件');
  assert.ok(unit.x>value.x+value.w);
});

test('the active plan wins over a style default and an incompatible mechanism never reaches the canvas',()=>{
  const deck=fresh(),pan='motion.cutout-window-pan',glass='motion.parallax-glass-split';
  const make=(ids,b={})=>composeVisual(deck,{...brief,style:'editorial',...b},pictures,{recipes:ids.map(id=>({id}))});
  for(const [planned,options,expected] of [
    [[pan],{},pan],[[glass],{style:'ink'},glass],[[pan,glass],{recipe_id:pan},pan]
  ]){
    const proposal=make(planned,options);
    const slide=apply(deck,proposal).slides[0];
    assert.equal(proposal.recipe,expected);
    assert.ok(demonstrates(expected,new Set([slide.id]),[slide]));
    assert.equal(slide.elements.some(e=>e.type==='image'&&e.motion?.effect==='move'),expected===pan);
  }
  assert.throws(()=>make([glass],{recipe_id:pan}),{code:'RECIPE_NOT_IN_PLAN'});
  assert.throws(()=>make(['transition.pull-tab-nav']),{code:'RECIPE_NOT_IN_PLAN'});
  assert.throws(()=>make([pan],{static:true}),{code:'STATIC_NOT_REQUESTED'});
  deck.theme.motion_recipe=pan;
  assert.throws(()=>make([glass],{recipe_id:glass}),{code:'MOTION_RECIPE_CHANGED'});
  assert.equal(deck.revision,0);
});

test('real project tools can apply each visual stage once and refuse a human edit between stages',{skip:!findChrome(),timeout:60000},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'compose-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  const p=srv.store.create({id:'trial',title:'Trial'});
  const api=client(srv.info);
  const {src}=await api.addImage('trial',{path:path.resolve('previews/showcase/m-0eeee9b3f3f5a6.jpg'),provenance:{kind:'user'}});
  p.heartbeat({agent_id:actor.id,state:'idle',session_id:'session'},'bridge');
  const job=p.createJob({instruction:'雪山摄影展',scope_kind:'deck',routing:{mode:'manual',target_agent_id:actor.id}});
  p.claimNext(actor.id,'session');
  const {recipes}=await api.loadRecipes(['motion.cutout-window-pan'],actor);
  await api.designPlan(p.id,{actor,task:'new_deck',job_id:job.id,recipes:recipes.map(({id,load_token})=>({id,load_token}))});
  const tools=await projectTools(srv.info,p,()=>({job:job.id,thread:'t',turn:'turn',session:'session'}));
  t.after(async()=>{await tools.close();await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:5});});
  const call=(tool,args)=>tools.invoke({tool,arguments:args,threadId:'t',turnId:'turn'});
  const proposal=await call('zppt_compose_visual',{...brief,assets:[src]});
  assert.ok(proposal.success,proposal.contentItems[0].text.slice(0,180));
  const {stages,recipe}=JSON.parse(proposal.contentItems[0].text);
  assert.equal(recipe,'motion.cutout-window-pan');
  assert.equal(p.deck.revision,0);
  const commit=i=>call('zppt_apply_ops',{ops:[],visual_stage:stages[i].ref,wait_for_render:false});
  assert.ok(!(await commit(1)).success);
  assert.ok((await commit(0)).success);
  assert.ok(!(await commit(0)).success);
  assert.ok((await commit(1)).success);
  assert.equal(p.deck.slides.length,1);
  p.apply({actor:{kind:'human',id:'studio'},ops:[{op:'set_slide',slide_id:'a',props:{title:'新标题'}}]});
  const stale=await commit(2);
  assert.ok(!stale.success);
  assert.match(stale.contentItems[0].text,/STALE_REVISION/);
  assert.equal(p.deck.slides[0].title,'新标题');
});

test('API visual brief stays local, cannot inject operations or substitute files, and requires user review',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'visual-api-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});});
  const p=srv.store.create({id:'art',title:'Review'});
  const photo=fs.readFileSync('previews/showcase/m-0eeee9b3f3f5a6.jpg');
  const item=await p.attachments.add(photo,'mountain.jpg');
  const input={action:'propose',base:'https://demo.invalid/v1',model:'mock',key:'test-only-secret',scope:{kind:'deck'},
    revision:0,instruction:'new photo cover',share:true,attachments:[item.id]};
  const request={...brief,style:'ink',assets:[item.id]};
  let sampleCount=0;
  const mock=async(_url,opts)=>{
    assert.ok(!opts.body.includes(photo.subarray(0,45).toString('base64')));
    assert.ok(!opts.body.includes('assets/mountain-'));
    const msg={summary:'New title',ops:[{op:'compose_visual',brief:request},
      {op:'add_component',kind:'part-step',id:'lineA',slide_id:'a',data:{x:24,y:640,w:225}},
      {op:'add_component',kind:'part-chevrons',id:'lineB',slide_id:'a',data:{x:253,y:646,w:64}}]};
    return Response.json({choices:[{message:{content:JSON.stringify(msg)}}]});
  };
  const a=new ApiAgent(mock,async(project,assets)=>{
    sampleCount++;assert.equal(project,p);assert.equal(assets.length,1);
    return [{...pictures[0],src:assets[0]}];
  });
  await assert.rejects(a.handle(p,{...input,share:false}),/确认/);
  request.assets=['assets/other.jpg'];
  await assert.rejects(a.handle(p,input),/没有写入/);
  request.assets=[item.id];request.ops=[{op:'delete_slide',slide_id:'s'}];
  await assert.rejects(a.handle(p,input),/没有写入/);
  delete request.ops;
  assert.equal(sampleCount,0);
  const q=await a.handle(p,input);
  assert.equal(sampleCount,1);
  assert.equal(q.theme.type.heading.face,'Ma Shan Zheng');
  assert.deepEqual(q.ids,['a']);assert.equal(p.deck.revision,0);
  q.ops.splice(0,1,{op:'set_deck',props:{title:'injected'}});
  await a.handle(p,{action:'apply',id:q.id});
  assert.equal(p.deck.title,'Review');
  assert.deepEqual(p.deck.theme,q.theme);
  assert.ok(p.deck.slides[0].elements.some(e=>e.text===brief.title));
  p.undo({kind:'human',id:'studio'});
  assert.equal(p.deck.slides.length,0);
});
