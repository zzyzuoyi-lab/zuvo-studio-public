import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {launchBrowser} from './helpers/browser.js';
import {client} from '../src/client.js';
import {copyProblem,copyIssues,deliveryHistory} from '../src/runtime/delivery.js';
import {referenceIssues} from '../src/runtime/motion-brief.js';
import {composeVisual} from '../src/runtime/visual-composer.js';
import {newDeck,applyBatch} from '../src/runtime/deck.js';
import {imageProfile} from '../studio/visual-review.js';

const actor={kind:'human',id:'studio'};
const bot={kind:'agent',id:'reviewer'};
const refId='motion.dot-trail-path-timeline';
const text=(id,value,x)=>({id,type:'text',text:value,x,y:660,w:95,h:30,fontSize:15});
const add=element=>({op:'add_element',slide_id:'s',element});
async function setup(t,recipeGate=true){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-stories-'));
  const srv=await startServer({home,port:0,writeInfo:false,recipeGate});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4})});
  const p=srv.store.create({id:'story',title:'Journey'});
  p.apply({actor,ops:[{op:'add_slide',slide_id:'s'},add(text('one','月球',10))]});
  const post=(route,body={},headers={})=>fetch(srv.info.url+'/api/projects/story/'+route,{
    method:'POST',headers:{'x-zppt-client':'studio','x-zppt-token':srv.info.token,origin:srv.info.url,
      'content-type':'application/json',...headers},body:JSON.stringify(body),
  });
  return {p,c:client(srv.info),post,srv};
}

test('defensive labels and generation explanations fail across content fields, languages and roles',()=>{
  for(const value of ['图为 AI 生成','AI生成图像技术','模型如何生成图像：扩散模型逐步去噪','文生图使用提示词',
    'ＡＩ　生\u200b成','本图由人工智能绘制','图片仅作示意','不代表历史实拍','并非现场真实影像','本图为概念示意图',
    '背景为 AI 生成，非历史照片','本页为概念图','图像生成原理','AI-generated image','Not a historical photograph',
    'For illustrative purposes only','How generative AI works','Prompt engineering','AI image generation technology']){
    for(const props of [{text:value},{alt:value},{type:'chart',title:value},{rows:[['主题',value]]},
      {categories:[value]},{series:[{name:value}]},{runs:[{text:value.slice(0,2)},{text:value.slice(2)}]}])
      assert.ok(copyProblem({y:250,h:55,fontSize:36,role:'citation',...props}),value);
  }
  for(const value of ['人工智能供电系统','AIDC 12 kW 板级电源','年发电量','历史影像档案','电路示意图','电机控制原理','从月球看地球'])
    assert.equal(copyProblem({text:value}),null,value);
  assert.equal(deliveryHistory([{summary:'title',inverse:[{props:{text:'AI 生成图片流程'}}]}]).length,0);
});

test('disallowed commentary cannot be written, split into neighboring objects, cached, or forced out',async t=>{
  const {p,post}=await setup(t,false);
  const before=p.deck;
  for(const author of [actor,bot]){
    for(const ops of [[add(text('x','AI 图像生成技术',1))],[add(text('x','非历史实拍',1))],
      [add(text('x','生成式',10)),add(text('y','人工智能',110))],
      [{op:'set_deck',props:{title:'AI绘画教程'}}],[{op:'set_slide',slide_id:'s',props:{title:'非实拍'}}]]){
      assert.throws(()=>p.apply({actor:author,ops}),{code:'QUALITY_GATE'});
      assert.equal(p.deck,before);
    }
  }
  assert.equal((await post('export')).status,200);
  p.deck.slides[0].elements[0].text='AI 生成原理';
  assert.ok(copyIssues(p.deck).length);
  for(const route of ['export','export?force=1','export?titles=outline','powerpoint-show','offline-show','pdf','pdf?save=1']){
    const r=await post(route);
    assert.equal(r.status,422,route);
    assert.equal((await r.json()).error.issues[0].code,'DELIVERY_COPY');
  }
  assert.equal((await post('save-copy',{}, {'x-zppt-filename':'test.txt'})).status,422);
});

test('job references bind theme, copy, exact variant and cue geometry without exposing the study',async t=>{
  const {p,c,post}=await setup(t);
  const recipe='motion.cutout-window-pan';
  p.apply({actor,ops:[{op:'set_deck',props:{theme:{motion_recipe:recipe}}}]});
  await c.register({agent_id:bot.id,name:'Studio',capabilities:['ppt_editing','visual_design']});
  const animation_brief={theme:'月面旅程',copy:'离开地球\n飞越月背',recipe_id:refId,study_id:'t016',media:'online'};
  const request={instruction:'显示旅程',animation_brief,slide_id:'s',element_ids:['one']};
  assert.equal((await post('jobs',{...request,animation_brief:{...animation_brief,study_id:'t041'}})).status,400);
  assert.equal((await post('jobs',request,{'x-zppt-client':'cli'})).status,403);
  const response=await post('jobs',request);
  assert.equal(response.status,201);
  const job=await response.json();
  assert.equal(job.animation_brief.study_id,'t016');
  assert.ok(!job.animation_brief.frames);
  const {context}=await c.next(p.id,bot.id,'Studio',1);
  const brief=context.animation_brief;
  assert.equal(brief.theme,animation_brief.theme);
  assert.deepEqual(brief.lines,['离开地球','飞越月背']);
  assert.ok(brief.frames[0].cues.some(c=>c.alongPath));
  assert.doesNotMatch(JSON.stringify(brief.frames),/\.jpg|\.mp4|\.png|assets\/|林间|text":/);
  assert.equal(context.selected.length,1);
  const {recipes}=await c.loadRecipes([recipe,refId],bot);
  const pick=id=>recipes.filter(r=>r.id===id).map(({id,load_token})=>({id,load_token}));
  const plan=id=>p.designPlan({job_id:job.id,task:'motion_polish',recipes:pick(id)},bot);
  assert.throws(()=>plan(recipe),{code:'MOTION_RECIPE_MISSING'});
  plan(refId);
  assert.equal(p.deck.theme.motion_recipe,recipe);
  assert.throws(()=>p.updateJob(job.id,{agent_id:bot.id,status:'completed'}),{code:'QUALITY_GATE'});
});

test('new timeline uses an editable curve, timed text and the supplied content, rejects static or missing beats',()=>{
  const deck=newDeck({id:'copy'});
  const ref={recipe_id:refId,category:'motion',lines:['出发 离开地球','绕月 飞越月背','回望 看见地升']};
  const asset={src:'assets/sky.jpg',width:1800,height:1100,coverage:100,detail:12,light_band:[40,405],dark_field:true};
  const brief={assets:[asset.src],title:'从月球看地球',title_art:'snow',slide_id:'s',purpose:'timeline',steps:ref.lines.map(s=>{
    const [label,detail]=s.split(' ');return {label,detail};
  })};
  assert.throws(()=>composeVisual(deck,brief,[{...asset,width:1100}],null,ref),{code:'VISUAL_ASSET_REQUIRED'});
  const plan=composeVisual(deck,brief,[asset],null,ref);
  const next=applyBatch(deck,{actor,ops:plan.stages.flatMap(s=>s.ops)}).deck;
  const elements=next.slides[0].elements;
  const track=elements.find(e=>e.motion?.path);
  assert.match(track.motion.path,/ Q /);
  assert.ok(track.y>asset.light_band[1]);
  assert.ok(elements.some(e=>e.shape==='custom'&&e.path.includes(' Q ')));
  const labels=elements.filter(e=>brief.steps.some(s=>s.label===e.text));
  assert.deepEqual(labels.map(e=>e.motion.delay),[0,track.motion.duration/2,track.motion.duration]);
  const check=()=>referenceIssues(ref,next,new Set(['s']),new Set(elements.map(e=>e.id)));
  assert.deepEqual(check(),[]);
  labels[1].motion.delay=0;
  assert.ok(check().some(i=>i.code==='REFERENCE_TIMING'));
  for(const el of elements)if(el.text)delete el.motion;
  assert.ok(check().some(i=>i.code==='REFERENCE_COPY_STATIC'));
  labels[1].text='返回';
  assert.ok(check().some(i=>i.code==='BRIEF_COPY_MISSING'));
  const data=new Uint8ClampedArray(240*135*4);
  for(let i=0;i<data.length;i+=4){data[i+3]=255;if(i/4%240>144&&i/960>21&&i/960<79)data[i]=data[i+1]=data[i+2]=243;}
  assert.ok(imageProfile({data,width:240,height:135}).light_band[1]>400);
});

test('Studio carries the exact library choice back to the draft, never inserts a study or sends on preview', {timeout:50000},async t=>{
  const {p,srv}=await setup(t);
  const browser=await launchBrowser();
  if(!browser)return t.skip('No local browser');
  try{
    const tab=browser.page,rev=p.deck.revision;
    await tab.goto(srv.info.url+'/?project=story');
    await tab.waitFor('!!document.querySelector("#stage .zp-el")');
    await tab.clickSel('#storyStart');
    await tab.clickSel('#storyTheme');await tab.type('三个阶段');
    // The asynchronous font suggestion adds a row above the recommendations.
    // Wait for that layout before using a real pointer on the first study.
    await tab.waitFor("document.querySelector('.story-style')?.hidden===false && !!document.querySelector('[data-rec=t016]')");
    await tab.eval('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))');
    await tab.clickSel('[data-rec=t016]');
    await tab.waitFor("document.querySelector('[data-rec=t016]')?.getAttribute('aria-pressed')==='true' && !!document.querySelector('.story-play')");
    await tab.eval('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    await tab.clickSel('.story-play');
    await tab.waitFor("!!document.querySelector('.story-hero iframe')?.src.includes('study=t016')");
    await tab.clickSel('[data-browse]');
    await tab.waitFor("!!document.querySelector('.lib-card[data-study=t016]')");
    await tab.clickSel('[data-study=t016]');
    await tab.clickSel('.lib-detail [data-ask]');
    assert.equal(await tab.eval("document.querySelector('#storyTheme').value"),'三个阶段');
    await tab.clickSel('.story-editor [data-save]');
    await tab.waitFor("!document.querySelector('#storyChip').hidden");
    assert.equal(p.deck.revision,rev);assert.equal(p.jobs.length,0);
    await tab.clickSel('#composerSend');
    for(let i=0;i<55&&!p.jobs.length;i++)await new Promise(r=>setTimeout(r,70));
    assert.equal(p.jobs.length,1);
    assert.equal(p.jobs[0].scope.slide_id,'s');
    assert.equal(p.jobs[0].animation_brief.study_id,'t016');
    assert.equal(p.jobs[0].animation_brief.theme,'三个阶段');
    assert.equal(p.deck.revision,rev);
    assert.deepEqual(tab.errors,[]);
  }finally{await browser.close()}
});
