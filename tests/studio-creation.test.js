import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { client } from '../src/client.js';
import { startServer } from '../src/server.js';
import { noPictures, requestsStatic } from '../src/runtime/creative.js';
import { TYPE_PRESETS } from '../studio/fonts.js';

const actor = { kind:'agent', id:'codex' };
const project = 'proof';
const dial = 'transition.dial-pointer-nav', motion = 'motion.progress-bar-open';
const base = 'base.deck-method-rules';
const image = path.resolve('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg');
const code = c => e => e.info?.code === c;
async function setup(t, instruction = '制作两页主题介绍') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-creation-'));
  const srv = await startServer({home,port:0,writeInfo:true});
  t.after(async () => {await srv.close(); fs.rmSync(home,{recursive:true,force:true,maxRetries:5});});
  const api = client(srv.info);
  await api.create(project, 'Regression');
  const job = await api.createJob(project,{instruction, scope_kind:'deck'});
  const got = await api.next(project,actor.id,'Codex',1);
  assert.match(got.context.creation.typography, instruction.includes('统一用黑体') ? /指定字体/ : /2–3/);
  const ctx = {actor,job_id:job.id};
  const recipes = async ids => (await api.loadRecipes(ids,actor)).recipes.map(({id,load_token})=>({id,load_token}));
  const plan = async (ids, fields={}) => api.designPlan(project,{...ctx,task:'new_deck',recipes:await recipes(ids),...fields});
  const done = () => api.updateJob(project,job.id,{agent_id:actor.id,status:'completed'});
  const apply = ops => api.apply(project,{...ctx,ops});
  return {home,srv,api,ctx,plan,done,apply,recipes,creation:got.context.creation};
}
const motion_plan = {slides:[1,2].map(page=>({page, beat:'转到本项并显示新读数', layers:['subject']}))};
const text = (s,role,str,y) => ({op:'add_element',slide_id:s,element:{
  id:s+role,type:'text',x:60,y,w:450,h:100,fontSize:y===100?50:24,text:str,color:'FFFFFF',textRole:role,
  motion:{effect:y===100?'rise':'fade',duration:450},
}});
const pages = () => ['p1','p2'].flatMap((id,i)=>[
  {op:'add_slide',slide_id:id,background:'102B3C',...(i?{transition:{kind:'morph',duration:900}}:{})},
  {op:'add_element',slide_id:id,element:{id:id+'art',type:'shape',shape:'rect',x:0,y:0,w:1280,h:720,
    fill:{type:'linear',stops:[{pos:0,color:'102B3C'},{pos:1,color:'143742'}]}}},
  text(id,'heading','标题',100),text(id,'body','说明',280),
]);
test('a claimed travel brief carries the same photo, title and content rules through planning and repair', async t => {
  const {api,srv,plan,apply,creation}=await setup(t,'文旅主题，三页介绍沿江古镇的码头、街巷和市集');
  assert.match(creation.requirements,/独立内容页.*连续切换.*只算 1 页.*去重后不足就补内容/);
  assert.match(creation.requirements,/摄影获奖或入选.*主办方.*区分获奖与入选.*原始来源、作者、授权证据/);
  assert.match(creation.requirements,/有实景的题材.*优先联网.*不得用 AI 生成图代替实景/);
  assert.match(creation.cover,/首页创意.*镜头.*缩略图中标题清晰/);
  assert.match(creation.visuals,/zppt_search_images.*实拍.*zppt_fetch_image/);
  assert.doesNotMatch(creation.visuals,/优先.*原生生图/);
  assert.equal((await plan([motion],{motion_plan})).creation.requirements,creation.requirements);
  await apply(pages());
  const missing=(await api.validate(project)).creation[0].issues.find(i=>i.code==='SUBJECT_IMAGE_MISSING');
  assert.match(missing.message,/实拍.*不能用生成图替代/);

  // The same guidance must not override the project-only setting on an actual job.
  const local=srv.store.create({id:'local',title:'资料限定'});
  local.createJob({scope_kind:'deck', instruction:'用项目照片做江岸导览',animation_brief:{media:'local'}});
  const next=await api.next('local','author','Author',1);
  assert.match(next.context.creation.visuals,/不联网、不生图/);
  assert.doesNotMatch(next.context.creation.visuals,/zppt_search_images|image-add/);
  assert.match(next.context.animation_brief.directions.join(' '),/Do not search online or generate/);
});
test('Studio cannot waive motion on its own, including when a user picks a recipe mid-job',async t=>{
  const {api,ctx,plan,done,apply}=await setup(t);
  await assert.rejects(plan([base],{static:true}),code('STATIC_NOT_REQUESTED'));
  await assert.rejects(plan([base],{task:'post_import_edit'}),code('INVALID'));
  await plan([motion],{motion_plan});
  await apply(pages());
  await api.apply(project,{actor:{kind:'human',id:'studio'},ops:[{op:'set_deck',props:{theme:{motion_recipe:dial}}}]});
  await assert.rejects(apply([{op:'set_deck',props:{theme:{motion_recipe:motion}}}]),code('MOTION_RECIPE_CHANGED'));
  await assert.rejects(plan([motion],{motion_plan}),code('MOTION_RECIPE_MISSING'));
  const check=await api.validate(project);
  const issues=check.creation[0].issues;
  assert.equal(check.ok,false);
  assert.equal(issues.filter(r=>r.code==='SUBJECT_IMAGE_MISSING').length,2);
  assert.equal(check.issues.filter(i=>i.blocking && i.code==='SOLID_SPLIT').length,2);
  assert.ok(issues.some(r=>r.code==='TYPE_VARIETY'));
  assert.ok(issues.some(r=>r.code==='MOTION_RECIPE_UNUSED' && r.message.includes(dial)));
  await assert.rejects(done(),code('QUALITY_GATE'));
  const rejected = (await api.job(project,ctx.job_id)).job;
  assert.equal(rejected.status, 'running');
  assert.ok(rejected.quality_review.issues.some(i=>i.code==='SUBJECT_IMAGE_MISSING'));
  const {plan_id}=await plan([dial],{motion_plan});
  const {src}=await api.addImage(project,{path:image,provenance:{kind:'photo',source:'local test fixture'}});
  await apply([{op:'set_deck',props:{theme:{type:TYPE_PRESETS.find(p=>p.id==='editorial').type}}},
    ...['p1','p2'].map(slide_id=>({op:'add_element',slide_id,index:1,element:{id:slide_id+'photo',type:'image',src,
      x:0,y:0,w:1280,h:720,fit:'cover',morph:'disc'}}))]);
  await apply([{op:'update_element',element_id:'p1photo',props:{x:650,w:500,h:400}}]);
  const inset=await api.validate(project);
  assert.ok(inset.issues.some(i=>i.blocking && i.code==='VISUAL_TOO_SMALL' && i.slide_id==='p1'));
  await apply([{op:'update_element',element_id:'p1photo',props:{x:0,w:1280,h:720}}]);
  await api.recordRecipeUse(project,{actor,plan_id,recipe_id:dial,slide_ids:['p1','p2']});
  const fake = await api.verifyRecipeUse(project,{actor,plan_id});
  assert.equal(fake.recipes[0].verified,false);
  await assert.rejects(done(),e=>e.info.issues.some(i=>i.code==='MOTION_MECHANISM_MISSING'));
  await apply([{op:'update_element',element_id:'p2photo',props:{rot:30}}]);
  for (const [index,kind] of ['part-step','part-chevrons'].entries())
    await api.addComponent(project,{...ctx,id:'tested'+index,slide_id:'p1',kind,data:{x:700,y:480+index*65},background:false});
  const pass = await api.verifyRecipeUse(project,{actor,plan_id});
  assert.ok(pass.recipes[0].verified);
  assert.equal((await api.validate(project)).creation[0].ready,true);
  assert.equal((await done()).status,'completed');
  assert.equal((await api.job(project,ctx.job_id)).job.quality_review, undefined);
});
test('a static, text-only brief is respected and other instructions remain dynamic',async t=>{
  assert.equal(noPictures('不要纯文字，请配图'),false);
  assert.equal(requestsStatic('不要静态，做有动画的介绍'),false);
  assert.equal(requestsStatic('请不要添加动画'),true);
  const {api,plan,ctx,apply,done}=await setup(t,'静态 PPT，只用文字，统一用黑体');
  const {plan_id}=await plan([base],{static:true});
  await apply(pages().map(o=>{if(o.element)delete o.element.motion;delete o.transition;return o;}));
  await assert.rejects(done(),e=>e.info.issues.some(i=>i.code==='COMPONENT_COMBINATION_REQUIRED'));
  for(const [index,kind] of ['chapter','statement'].entries()){
    const batch=await api.addComponent(project,{...ctx,id:'type'+index,kind,slide_id:'p1',background:false,
      data:index?{text:'静态展示',attribution:'参观须知'}:{title:'现场记录',number:'01'}});
    await apply(batch.elements.map(({id,type},j)=>type!=='text'?{op:'delete_element',element_id:id}:
      {op:'update_element',element_id:id,props:{motion:null,fontFace:null,textRole:'caption',fontSize:26,color:'FFFFFF',
       x:560+index*340,y:140+j*95,w:290,h:84}}));
  }
  await api.recordRecipeUse(project,{actor,plan_id,recipe_id:base,slide_ids:['p1','p2']});
  const blocked=e=>e.info?.issues.some(i=>i.code==='LIGHT_CANVAS_REQUIRED');
  await assert.rejects(done(),blocked);
  await assert.rejects(api.export(project,true),blocked);
  const choice=await api.feedback(project,ctx.job_id,'请保留深色背景');
  await api.updateJob(project,ctx.job_id,{agent_id:actor.id,status:'running',acknowledge_feedback:[choice.id]});
  assert.equal((await done()).status,'completed');
});
test('CLI transmits a real per-page motion plan, and a tiny or off-slide image cannot pass', async t=>{
  const {home,api,ctx,apply,recipes}=await setup(t);
  const f = path.join(home,'motion.json');
  fs.writeFileSync(f,'\uFEFF'+JSON.stringify(motion_plan));
  const [r]=await recipes([motion]);
  const {stdout}=await promisify(execFile)(process.execPath, ['bin/zppt.js','plan',project,'--task','new_deck','--job',ctx.job_id,
    '--recipes',r.id+':'+r.load_token,'--motion-plan','@'+f],{env:{...process.env,ZPPT_HOME:home,ZPPT_AGENT_ID:actor.id}});
  assert.equal(JSON.parse(stdout).motion_plan.slides[1].beat,motion_plan.slides[1].beat);
  const {src}=await api.addImage(project,{path:image,provenance:{kind:'user'}});
  const intro = pages();
  delete intro.find(o=>o.slide_id==='p2' && o.op==='add_slide').transition;
  await apply([...intro,...['p1','p2'].map((slide_id,i)=>({op:'add_element',slide_id,
    element:{id:slide_id+'photo',type:'image',src,x:i?1280:20,y:0,w:i?400:20,h:i?400:20}}))]);
  const result=await api.validate(project);
  assert.ok(result.creation[0].issues.some(r=>r.code==='BASIC_ENTRANCES_ONLY'));
  assert.equal(result.creation[0].issues.filter(r=>r.code==='SUBJECT_IMAGE_MISSING').length,2);
});
