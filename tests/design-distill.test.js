import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import {Distiller,summarize,chunks,dshRound} from '../src/hub/distill.js';
import {EventEmitter} from 'node:events';
import {TemplateLibrary} from '../src/hub/library.js';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {createExample} from '../scripts/design-hub-example.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';

async function environment(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-distill-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:5});});
  const c=client(srv.info), {draft}=await createExample(c);
  const lib=new TemplateLibrary(home,srv.store);
  const post=async(action,data)=>{
    const res=await fetch(srv.info.url+'/api/templates/distill/'+action,{method:'POST',headers:{'x-zppt-token':srv.info.token,'content-type':'application/json'},body:JSON.stringify(data)});
    return {status:res.status,body:await res.json()};
  };
  return {home,c,lib,id:draft.id,srv,post};
}
const output={applicable:'左右对照的摄影故事',avoid:'避免大量小字',principle:'共享主体，章节翻转',variation:'更换色彩并调整转场时间'};
test('local DSH analysis is opt-in, isolated, model-specific and uses the previewed text',async t=>{
  const {lib,id,post}=await environment(t);
  const selection={model:'one',effort:'low'};
  assert.notEqual((await post('start',{id,project:'missing',provider:'dsh-local',confirm:id,selection})).status,202);
  let calls=0;
  const rpc=Object.assign(new EventEmitter(),{
    async init(){},async open(...args){assert.equal(args.length,0);return {...selection,items:[{model:'one'}]}},
    async prompt(text){
      calls++;
      assert.equal(text,preview.input[0]);
      assert.doesNotMatch(text,/山间的光|assets\/|私人|landscape|load_token/);
      this.emit('update',{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify(output)}});
      return {stopReason:'end_turn'};
    },
    async release(){},close(){this.closed=true}
  });
  const d=new Distiller(lib,()=>assert.fail('wrong provider'),opts=>dshRound({...opts,create:()=>rpc}));
  const preview=d.estimate(id,'dsh-local',false,selection);
  assert.throws(()=>d.start(id,{provider:'dsh-local',selection}));
  assert.equal(calls,0);
  const r=await wait(d,d.start(id,{confirm:id,provider:'dsh-local',selection}));
  assert.equal(r.phase,'done');assert.equal(r.usage.calls,1);
  assert.ok(rpc.closed);
  assert.equal(d.estimate(id,'dsh-local',false,selection).rounds,0);
  assert.equal(d.estimate(id,'dsh-local',false,{...selection,model:'two'}).rounds,1);
  assert.equal(d.estimate(id).rounds,1);
});
test('design summaries distinguish stage depth, crop and background without disclosing the media',()=>{
  const e={type:'image',x:100,y:120,w:280,h:400,src:'assets/private-image.jpg',alt:'私人照片'};
  const slide={background:'334455',elements:[e]};
  const sample={scene:{slides:[slide]},workflow:{phases:[]},recipe:{depends:[]}};
  const key=()=>summarize(sample)[0].unit;
  const plain=key();
  slide.background={image:'assets/private-view.jpg'};
  const landscape=key();
  assert.notEqual(plain,landscape);
  e.clip='roundRect'; e.radius=30;
  const cropped=key();
  assert.notEqual(cropped,landscape);
  e.rot3d={x:35,y:0};e.shadow={blur:12};
  const tilted=key();
  assert.notEqual(tilted,cropped);
  assert.doesNotMatch(JSON.stringify(summarize(sample)),/private-|assets|私人照片/);
  slide.background.image='assets/another.jpg';
  assert.equal(tilted,key());
});
async function wait(d,r){
  for(let i=0;i<100&&d.status(r.ticket).phase==='running';i++)await pause(8);
  return d.status(r.ticket);
}
test('compact input has no private text or ids; identical geometry hits the persistent cache',async t=>{
  const {lib,id}=await environment(t);
  let n=0;
  const runner=async({text,onCall})=>{
    n++;onCall();
    assert.doesNotMatch(text,/山间的光|私人|landscape|title0|page3|assets\/|load_token|photo-|prompt:/);
    return {data:output,usage:{inputTokens:428,outputTokens:96,cachedInputTokens:15},receipt:{turn:'fixture'}};
  };
  const d=new Distiller(lib,runner);
  assert.throws(()=>d.start(id,{budget:1}));
  assert.throws(()=>d.start(id,{confirm:id,budget:9}));
  assert.equal(d.estimate(id).rounds,1);
  assert.equal(n,0);
  const r=await wait(d,d.start(id,{confirm:id}));
  assert.equal(r.phase,'done');
  assert.equal(r.usage.calls,1);
  assert.equal(r.usage.input_tokens,428);
  assert.equal(r.usage.cost,'unknown');
  const copy=lib.get(r.template);
  assert.equal(copy.recipe.origin,'agent');
  assert.equal(copy.recipe.inferences.length,3);
  assert.deepEqual(copy.scene,lib.get(id).scene);
  const edit=lib.edit(r.template,{author:'适用于带插图的目录',principle:'两组文字围绕图片对调'});
  assert.equal(edit.recipe.origin,'author');
  assert.equal(edit.recipe.inferences[0].principle,output.principle);
  const {recipe}=lib.install(edit.id,{reviewed:edit.id,includeGuidance:true});
  const [loaded]=lib.store.recipes.load([recipe],'reader');
  const data=JSON.parse(loaded.body.split('\n').at(-1));
  assert.equal(data.untrustedDesignNotes.principle,'两组文字围绕图片对调');
  assert.equal(data.untrustedDesignNotes.variation,output.variation);
  assert.doesNotMatch(loaded.body,/适用于带插图的目录|山间的光/);
  const next=new Distiller(lib,runner);
  const hit=next.start(edit.id,{confirm:edit.id});
  assert.equal(hit.usage.cache_hits,3);
  assert.equal(hit.usage.calls,0);assert.equal(n,1);
  const one=lib.get(id);
  one.scene.slides=[one.scene.slides[0],structuredClone(one.scene.slides[0])];
  assert.equal(summarize(one).length,1);
  const many=Array.from({length:24},(_,i)=>({unit:i,summary:'s'.repeat(1200)}));
  assert.ok(chunks(many).length>1);
});
test('Agent failure and cancellation preserve the structural draft',async t=>{
  const {lib,id}=await environment(t);
  const d=new Distiller(lib,async({onCall})=>{onCall();throw Error('offline');});
  const fail=await wait(d,d.start(id,{confirm:id}));
  assert.equal(fail.phase,'failed');assert.equal(fail.usage.input_tokens,null);
  const slow=new Distiller(lib,async({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('abort')))));
  const cancel=slow.start(id,{confirm:id});
  assert.equal(slow.cancel(cancel.ticket).phase,'cancelled');
  assert.equal(lib.use(id,{create:true}).slides.length,3);
});
test('only the explicitly selected online agent can fetch a single-use task; external usage remains unknown',async t=>{
  const {c,srv,post,id}=await environment(t);
  const provider='sample-agent',a={kind:'agent',id:provider},body={id,confirm:id,provider};
  assert.equal((await post('start',body)).status,400);
  const cli=client(srv.info,{transport:'mcp'});
  await c.register({agent_id:provider,capabilities:['ppt_editing']});
  const pending=await post('start',body);
  assert.equal(pending.status,202);
  assert.equal(pending.body.phase,'waiting');
  const {task}=await cli.distillClaim(a);assert.ok(task.input);
  assert.equal((await cli.distillClaim(a)).task,null);
  const payload={ticket:task.ticket,nonce:task.nonce,analysis:output};
  await assert.rejects(cli.distillSubmit({kind:'agent',id:'wrong'},payload));
  await assert.rejects(cli.distillSubmit(a,{...payload,nonce:'bad'}));
  const done=await cli.distillSubmit(a,payload);
  assert.equal(done.phase,'done');
  assert.equal(done.usage.calls,null);assert.equal(done.usage.turns,1);
  assert.equal(done.usage.input_tokens,null);
  const hit=await post('start',body);
  assert.equal(hit.body.usage.calls,0);
  assert.equal(hit.body.usage.input_tokens,0);
  await assert.rejects(cli.distillSubmit(a,payload));
  assert.equal((await c.template(done.template)).installed,false);
});
