import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { TYPE_PRESETS } from '../studio/fonts.js';
import { ApiAgent } from '../src/bridge/api-agent.js';
import { client } from '../src/client.js';
import { startServer } from '../src/server.js';
import { newDeck, applyBatch } from '../src/runtime/deck.js';
import { compositionIssues, draftPalette, requestedPalette, visualFootprint } from '../src/runtime/delivery.js';
import { composeVisual } from '../src/runtime/visual-composer.js';
import { resourceChoice } from '../src/runtime/resource-choice.js';
import { demonstrates } from '../src/runtime/creative.js';

const frame={x:0,y:0,w:1280,h:720};
const image={type:'image',fit:'cover',src:'assets/sun.jpg',...frame};
const panel={type:'shape',shape:'rect',fill:'111530',...frame};
const dark='LIGHT_CANVAS_REQUIRED';
const check=(slide,text='',fresh=true,plan)=>compositionIssues({slides:[{id:'a',elements:[],...slide}]},
  undefined,{palette:draftPalette(text,fresh,plan)}).some(i=>i.code===dark);

test('light canvas checks the visible stack, including cumulative dimming and mixed gradients',()=>{
  assert(check({background:'161619'}));
  assert(check({elements:[image,{...panel,opacity:.42}]}));
  assert(check({elements:[image,{...panel,opacity:.21},{...panel,opacity:.21}]}));
  assert(check({elements:[image,{...panel,fill:{type:'linear',stops:[
    {color:'081219',pos:0,opacity:.65},{color:'111111',pos:.89,opacity:.55},{color:'FFFFFF',pos:1,opacity:0},
  ]}}]}));
  assert(check({elements:[{...image,brightness:-.6}]}));
  assert(!check({background:'101010',elements:[panel,image]}));
  assert(check({background:'101010',elements:[image,{...panel,fill:'slide-bg'}]}));
  assert(!check({background:{image:image.src,color:'000000'},elements:[{...panel,opacity:.16}]}));
  assert(!check({background:'FFFBF0',elements:[{...image,w:370,brightness:-.8}]}));
  assert(!check({elements:[image,{...panel,w:320}]}));
  assert(!check({elements:[image,{...panel,fill:{type:'linear',stops:[
    {pos:0,opacity:.72,color:'090C12'},{pos:.58,opacity:.43,color:'090C12'},{pos:1,opacity:.01,color:'090C12'},
  ]}}]}));
  assert(check({background:'101010',elements:[{type:'chart',chartTheme:'paper',series:[{values:[1]}],...frame}]}));
});

test('explicit design, verified template scope and ordinary edits are distinct from an automatic first draft',()=>{
  const slide={background:'101010'};
  for(const text of ['用深色背景','做黑底白字的海报','按指定模板','use the supplied template','use a dark theme'])
    assert(!check(slide,text),text);
  for(const text of ['我不喜欢深色','不要黑底','深色标题','夜景照片','保留局部深色','不要使用模板','avoid dark themes','use dark text'])
    assert(check(slide,text),text);
  assert.equal(requestedPalette('深色背景\n还是改用浅色'),'light');
  assert.equal(requestedPalette('保持亮色背景，文字用深色字体'),'light');
  assert(!check(slide,'编辑原来的文稿',false));
  const plan={applications:[{template_id:'book',binding:'matched',slide_ids:['a']}]};
  assert(!check(slide,'',true,plan));
  assert(check({...slide,id:'b'},'',true,plan));
});

const actor={kind:'agent',id:'designer'};
const photos=['one','two','three'].map((id,i)=>({src:'assets/'+id+'.jpg',width:1920,height:1080,detail:13,
  coverage:100,dark_field:i===0,text_zones:[{zone:'左上',ink:i===0?'白字':'深字',clear:95}]}));
const apply=(deck,proposal)=>applyBatch(deck,{actor,ops:proposal.stages.flatMap(s=>s.ops)}).deck;
test('automatic composition prefers the bright source, uses dark text on pale washes, and honors dark intent',()=>{
  const blank=newDeck(),cover={slide_id:'first',assets:photos.map(p=>p.src),purpose:'cover',title:'山川纪行'};
  const auto=composeVisual(blank,cover,photos);
  assert.notEqual(auto.src,photos[0].src);
  const first=apply(blank,auto);
  assert.equal(first.slides[0].elements.find(e=>e.textRole==='heading').titleArt,'ink');
  assert.equal(visualFootprint(first.slides[0]).shade,0);
  const explicit=composeVisual(blank,{...cover,assets:[photos[0].src]},photos,null,null,'使用深色背景');
  const night=apply(blank,explicit);
  assert.equal(night.slides[0].elements.find(e=>e.textRole==='heading').titleArt,'gold');
  assert(visualFootprint(night.slides[0]).shade>0);
  const timeline=composeVisual(blank,{...cover,purpose:'timeline',steps:['出发','观景','抵达'].map(label=>({label,detail:'沿途记录'}))},photos);
  const road=apply(blank,timeline).slides[0];
  assert.equal(visualFootprint(road).shade,0);
  assert(demonstrates(timeline.recipe,new Set([road.id]),[road]));
});

test('automatic chapter navigation avoids the two sidebar studies, while manual choices and active plans still work',()=>{
  const tabs=['江畔','山路','林间'];
  const item=i=>({purpose:'sequence',slide_id:'s'+i,title:tabs[i],assets:[photos[i].src],tabs,active:i+1});
  assert.equal(resourceChoice(newDeck(),{instruction:'使用 T013',purpose:'sequence'}).study_id,'t013');
  assert.equal(resourceChoice(newDeck(),{instruction:'保留城市来客',purpose:'sequence'}).study_id,'t008');
  const natural=resourceChoice(newDeck(),{instruction:'自然风景分章'});
  const industry=resourceChoice(newDeck(),{instruction:'智能制造分章'});
  assert.notEqual(natural.recipe_id,industry.recipe_id);
  for(const instruction of ['分章介绍','章节导航','不要再用 T013 和 T008','T013，T008 太重复了','介绍城市来客的生活']) {
    const pick=resourceChoice(newDeck(),{instruction,purpose:'sequence'});
    assert(!['t008','t013'].includes(pick.study_id),instruction);
  }
  for(const [recipe,study] of [['transition.pull-tab-nav','t013'],['transition.tab-list-expand-morph','t008']]){
    let d=newDeck();
    d.theme.motion_recipe=recipe;
    assert.equal(resourceChoice(d,{purpose:'sequence'}).study_id,study);
    for(let i=0;i<2;i++){
      const proposal=composeVisual(d,item(i),photos);
      assert.equal(proposal.recipe,recipe);
      d=apply(d,proposal);
    }
    assert(demonstrates(recipe,new Set(['s0','s1']),d.slides));
  }
  const pan='motion.cutout-window-pan';
  const first=apply(newDeck(),composeVisual(newDeck(),item(0),photos));
  assert.equal(composeVisual(first,item(1),photos,{recipes:[{id:pan}]}).recipe,pan);
  assert.equal(composeVisual(newDeck(),item(0),photos,{static:true,recipes:[]}).recipe,'base.layered-page-foundation');
});

test('direct new_deck plans cannot close or force-export dark new slides, even without a Studio job',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'light-plan-'));
  const server=await startServer({home,port:0,writeInfo:true});
  t.after(async()=>{await server.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});});
  const c=client(server.info), project='light';
  await c.create(project,'Light');
  await c.apply(project,{actor:{kind:'human',id:'studio'},ops:[
    {op:'set_deck',props:{theme:{type:TYPE_PRESETS[0].type}}},{op:'add_slide',slide_id:'manual',background:'000000'}
  ]});
  const base='base.layered-page-foundation';
  const {load_token}=(await c.loadRecipes([base],actor)).recipes[0];
  const {plan_id}=await c.designPlan(project,{actor,task:'new_deck',static:true,recipes:[{id:base,load_token}]});
  const ctx={actor,plan_id};
  await c.apply(project,{...ctx,ops:[{op:'add_slide',slide_id:'new',background:'010508'}]});
  for(const [i,kind] of ['part-arrow','part-chevrons'].entries())
    await c.addComponent(project,{...ctx,id:'g'+i,kind,slide_id:'new',data:{x:300+i*400,y:300},background:false});
  await c.recordRecipeUse(project,{...ctx,recipe_id:base,slide_ids:['new']});
  const problem=e=>e.info?.issues?.some(i=>i.code===dark && i.slide_id==='new');
  const check=await c.validate(project);
  assert.deepEqual(check.issues.filter(i=>i.code===dark).map(i=>i.slide_id),['new']);
  await assert.rejects(c.closeDesignPlan(project,ctx),problem);
  await assert.rejects(c.export(project,true),problem);
  await c.apply(project,{...ctx,ops:[{op:'set_slide',slide_id:'new',props:{background:'FFFDF2'}}]});
  assert(!(await c.validate(project)).issues.some(i=>i.code===dark));

  assert.equal((await c.closeDesignPlan(project,ctx)).status,'closed');
  await c.create('direct','Direct');
  const {stdout}=await promisify(execFile)(process.execPath,['bin/zppt.js','plan','direct','--task','new_deck',
    '--static','--recipes',base+':'+load_token,'--intent','请保留深色背景'],{env:{...process.env,ZPPT_HOME:home,ZPPT_AGENT_ID:actor.id}});
  const other={actor,plan_id:JSON.parse(stdout).plan_id};
  await c.apply('direct',{...other,ops:[{op:'add_slide',slide_id:'chosen',background:'161619'}]});
  assert(!(await c.validate('direct')).issues.some(i=>i.code===dark));
});

test('API proposals cannot use an opaque dark background unless the user requests one',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'light-api-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});});
  const p=srv.store.create({id:'light-api',title:'No media'});
  const ops=[{op:'add_slide',slide_id:'s',background:'030D16'},
    ...['part-arrow','part-chevrons'].map((kind,i)=>({op:'add_component',kind,id:'g'+i,slide_id:'s',data:{x:300+i*400,y:260}}))];
  const agent=new ApiAgent(async()=>Response.json({choices:[{message:{content:JSON.stringify({summary:'Review',ops})}}]}));
  const input={action:'propose',base:'https://example.invalid/v1',key:'test-only',model:'mock',scope:{kind:'deck'},
    revision:0,instruction:'静态，只用图形'};
  await assert.rejects(agent.handle(p,input),e=>e.code==='QUALITY_GATE' && e.details.issues.some(i=>i.code===dark));
  assert.equal(p.deck.revision,0);
  const accepted=await agent.handle(p,{...input,instruction:'静态，只用图形，深色背景'});
  assert.equal(accepted.slides[0].background,'030D16');
  assert.equal(p.deck.revision,0);
});
