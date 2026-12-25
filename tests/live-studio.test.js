// Live Creative Streaming acceptance: real stdio MCP, SSE and a visible
// Chromium Studio tab. Set ZPPT_LIVE_EVIDENCE to retain the trace and PPTX.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { launchBrowser, findChrome } from './helpers/browser.js';

test('MCP builds a visible two-page deck, handles feedback, plays motion and survives SSE reconnect', {
  skip: !findChrome(), timeout: 65000,
}, async t => {
  const keep = process.env.ZPPT_LIVE_EVIDENCE;
  const home = fs.mkdtempSync(path.join(keep || os.tmpdir(), 'stages-'));
  if (keep) console.log('Evidence:', home);
  const srv = await startServer({ home, port: 0, writeInfo: true });
  const c = client(srv.info);
  const m = new Client({ name: 'codex', version: '1' });
  let browser;
  t.after(async () => {
    try { await m.close(); await browser?.close(); }
    finally { await srv.close(); if (!keep) fs.rmSync(home, {recursive:true, force:true, maxRetries:5}); }
  });
  const project = 'mountains';
  await c.create(project, '山行笔记');
  const p = srv.store.get(project);
  let stream;
  srv.server.on('request', (req,res) => {
    if (req.url.startsWith('/api/projects/mountains/events?')) stream = res;
  });
  await m.connect(new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL('../src/mcp.js', import.meta.url))],
    env: { ...process.env, ZPPT_HOME: home, ZPPT_AGENT_ID: 'codex', ZPPT_AGENT_NAME:'Codex' }, stderr: 'ignore' }));
  async function call(tool, args) {
    const r = await m.callTool({ name:'zppt_' + tool, arguments:args });
    const obj = JSON.parse(r.content[0].text);
    if (r.isError) throw Object.assign(new Error(obj.error.message), obj.error);
    return obj;
  }
  browser = await launchBrowser({ width:1440, height:900 });
  const page = browser.page;
  const shot = name => keep && page.screenshot(path.join(home,name+'.png'));
  await page.goto(srv.info.url + '/studio/style.css');
  await page.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
  await page.goto(srv.info.url+'/?project='+project);
  await page.waitFor("(async()=>{window.state=(await import('/studio/core.js')).S;return state.connected})()");
  await page.eval(`(() => {
    window.received=[]; window.paints=[];
    state.es.addEventListener('change',e=>{
      const m=JSON.parse(e.data);
      if(m.stage) received.push({seq:m.seq,revision:m.revision,received:Date.now()});
    });
    let prev=0;
    const probe=()=>{
      const st=document.querySelector('#stage');
      if(state.live?.seq && state.live.seq!==prev && state.live.local==='rendered'){
        prev=state.live.seq;
        paints.push({seq:prev,time:state.live.paintedAt,slide:st.dataset.slideId,ids:[...st.querySelectorAll('[data-id]')].map(n=>n.dataset.id)});
      }
      requestAnimationFrame(probe);
    };requestAnimationFrame(probe);
  })()`);
  const assetDir=fileURLToPath(new URL('../previews/tutorials/tut-b1/assets/',import.meta.url));
  const imageFile=process.env.ZPPT_LIVE_IMAGE || path.join(assetDir,fs.readdirSync(assetDir).find(f=>f.endsWith('.jpg')));
  const {src}=await call('add_image',{project,name:'landscape.jpg',data:fs.readFileSync(imageFile).toString('base64'),provenance:{kind:'photo',source:path.basename(imageFile),note:'本机演示素材'}});
  const {recipes}=await call('load_recipes',{ids:['motion.progress-bar-open']});
  const recipe_id=recipes[0].id;
  await c.createJob(project,{scope_kind:'deck',instruction:'分两页展示上山路线，让读者跟着指示点读线路。'});
  const {job,context}=await call('wait_for_instruction',{project,timeout_sec:3});
  assert.match(context.creation.visuals,/image-add/);
  const ctx={project,job_id:job.id};
  const online = "document.getElementById('presence').textContent.includes('正在改') && document.getElementById('routeStatus').textContent.includes('正在改')";
  await page.waitFor(online);
  // Simulate an old client-side snapshot, followed by a real write/heartbeat
  // with unchanged agent state. Neither path should advertise a false disconnect.
  await page.eval(`(async()=>{
    state.agents.find(a=>a.agent_id==='codex').last_seen-=100000;
    (await import('/studio/core.js')).invalidate('top','route');
  })()`);
  await page.waitFor("document.getElementById('presence').textContent.includes('等待心跳') && document.getElementById('wakeBar').hidden");
  const beforePulse=p.deck.seq;
  srv.registry.touch(job.claimed_by, {state:'working'});
  await page.waitFor(online);
  assert.equal(p.deck.seq,beforePulse);

  const plan=await call('design_plan',{...ctx,task:'new_deck',
    recipes:[{id:recipe_id,load_token:recipes[0].load_token}],
    motion_plan:{rhythm:'measured',slides:[1,2].map(page=>({page,beat:'路线与进度同步',layers:['subject']}))}});
  const trace=[];
  let base_revision=job.base_revision;
  async function write(slide_id, stage, ops) {
    const started=Date.now();
    const result=await call('apply_ops',{...ctx,base_revision,stage,summary:slide_id+' · '+stage,ops,render_timeout_ms:5000});
    trace.push({ stage,started,ended:Date.now(),size:ops.length,...result });
    assert.equal(result.render?.status,'rendered');
    assert.equal(result.render.revision,result.revision);
    assert.equal(result.render.seq,result.stage.seq);
    assert.equal(result.render.slide_id,slide_id);
    assert.equal(result.job_status,'running');
    base_revision=result.revision;
    await page.waitFor('paints.some(x=>x.seq==='+result.stage.seq+')');
    if (keep) await shot('stage-'+trace.length);
  }
  for(const i of [1,2]) {
    const id='s'+i;
    const add=element=>({op:'add_element',slide_id:id,element});
    const txt=(key,x,y,w,h,text,fontSize,textRole)=>add({id:id+key,type:'text',x,y,w,h,text,fontSize,textRole,color:'FFFFFF'});
    const title=i===1?'沿山脊看日出':'穿过林线，抵达山顶';
    await call('update_job',{...ctx,stage:'准备布局',slide_id:id,status:'running'});
    await write(id,'背景与布局',[
      {op:'add_slide',slide_id:id,title,background:'102B3C',...(i===2?{transition:{kind:'morph',duration:700}}:{})},
      add({id:id+'line',type:'shape',shape:'rect',x:80,y:131,w:470,h:3,fill:'FFB78C'}),
    ]);
    await write(id,'标题与说明',[
      txt('chapter',80,58,480,44,'0'+i+'     /     02',23,'numeral'),
      txt('heading',75,190,585,154,title,54,'heading'),
      txt('body',80,374,500,80,i===1?'从山脚出发，在第一处观景台停留。':'沿着开阔山脊继续向上。',26,'body'),
    ]);
    if(i===1) {
      await page.clickSel('[data-feedback]');
      await page.waitFor("!!document.querySelector('#liveNote')");
      await page.eval("document.querySelector('#liveNote').value='请加终点标记'");
      await page.clickSel('#sendNote');
      await page.waitFor("!!document.querySelector('.live-note')");
      const state=await call('live_status',ctx);
      assert.equal(state.pending_feedback[0].text,'请加终点标记');
      await shot('user-note');
      await call('update_job',{...ctx,status:'running',acknowledge_feedback:state.pending_feedback.map(f=>f.id),message:'会标明终点。'});
    }
    await write(id,'主视觉与路线',[
      {op:'add_element',slide_id:id,index:0,element:{id:id+'photo',type:'image',src,x:0,y:0,w:1280,h:720,fit:'cover',morph:'landscape'}},
      add({id:id+'rail',type:'shape',shape:'rect',x:98,y:567,w:426,h:6,fill:'698A9B'}),
      add({id:id+'end',type:'shape',shape:'ellipse',x:512,y:558,w:24,h:24,fill:'FFFFFF'}),
      add({id:id+'dot',type:'shape',shape:'ellipse',x:79,y:551,w:38,h:38,fill:'FFB78C'}),
      txt('readout',98,470,426,52,i===1?'山脚  →  观景台':'观景台  →  山顶',22,'caption'),
    ]);
    await page.eval("window.sameImage=document.querySelector('#stage img'); window.railScroll=document.querySelector('#railList').scrollTop");
    await call('update_job',{...ctx,status:'running',stage:'编排路线动画',slide_id:id,element_ids:[id+'dot',id+'readout']});
    await page.waitFor("document.querySelectorAll('#overlay .agent-busy').length===2");
    const effect=(suffix,motion)=>({op:'update_element',element_id:id+suffix,props:{motion}});
    await write(id,'动画与精修',[
      effect('dot',{effect:'move',duration:1300,direction:'right',distance:426,ease:'linear',trigger:'click',order:0}),
      effect('readout',{effect:'wipe-right',trigger:'with',duration:1300,order:1}),
    ]);
    assert.ok(await page.eval("window.sameImage===document.querySelector('#stage img') && railScroll===document.querySelector('#railList').scrollTop"));
    await page.waitFor("!!document.querySelector('#livePreview')");
    assert.ok(await page.eval("document.querySelector('#liveStage').textContent.includes('动画已写入')"));
    if(i===1) {
      await page.clickSel('#livePreview');
      await page.waitFor("document.querySelector('#liveStage').textContent.includes('正在预览')");
      await shot('motion');
      await page.waitFor("document.querySelector('#liveStage').textContent.includes('动画已播放')");
      assert.equal(await page.eval("document.querySelectorAll('#stage .zm-run').length"),0);
    }
  }
  const link = await page.eval("document.querySelector('#liveTransition')?.href");
  assert.equal(new URL(link).searchParams.get('slide'), '1');
  assert.equal(new URL(link).searchParams.get('to'), '2');
  assert.equal(p.history.items.filter(r=>r.job_id===job.id).length,8);
  const timings=await page.eval('({received,paints})');
  if(keep) fs.writeFileSync(path.join(home,'trace.json'), JSON.stringify({trace,...timings},null,2));
  assert.deepEqual(timings.paints.map(x=>x.seq),trace.map(c=>c.stage.seq));
  assert.deepEqual(timings.received.map(x=>x.seq),trace.map(c=>c.stage.seq));
  for (const [i, result] of trace.entries()) {
    assert.ok(timings.received[i].received <= timings.paints[i].time);
    assert.ok(timings.paints[i].time <= result.ended);
    if (i) assert.ok(trace[i-1].ended <= result.started);
  }
  assert.ok(!await page.eval("document.getElementById('composerScope').textContent.includes('还没有页面')"));
  assert.deepEqual(timings.paints.map(x=>x.ids.length),[1,4,9,9,1,4,9,9]);
  for(const [j,kind] of ['part-step','part-chevrons'].entries()){
    await call('add_component',{...ctx,plan_id:plan.plan_id,slide_id:'s1',id:'pair'+j,kind,data:{x:700+j*330,y:620},stage:'末行指向标记',background:false});
  }
  await call('record_recipe_use',{project,plan_id:plan.plan_id,recipe_id,slide_ids:['s1','s2'],note:'路线和文字同程同速'});
  await call('verify_recipe_use',{project,plan_id:plan.plan_id});
  const valid=await call('validate',{project});
  assert.ok(valid.ok, JSON.stringify(valid.issues));
  const done=await call('update_job',{...ctx,status:'completed',message:'两页已核对。'});
  assert.equal(done.status,'completed');
  const pptx=await call('export_pptx',{project});
  assert.ok(fs.statSync(pptx.file).size>1000);
  await shot('completed');

  // Split the two ops of a real commit over separate network frames.
  // Neither canvas nor the confirmed store may expose the first op alone.
  const rawWrite = stream.write.bind(stream);
  let held;
  stream.write = (chunk, ...rest) => {
    if (String(chunk).includes('"stage":{')) { held = () => rawWrite(chunk, ...rest); return true; }
    return rawWrite(chunk, ...rest);
  };
  const edit = await c.apply(project, {actor:{kind:'agent', id:'proof'}, base_revision:p.deck.revision,
    stage:'修订文案', wait_for_render:false, ops:[
      {op:'update_element',element_id:'s2body',props:{text:'新说明'}},
      {op:'update_element',element_id:'s2chapter',props:{text:'新章节'}},
    ]});
  assert.ok(held);
  await page.eval('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  assert.equal(await page.eval('state.store.base.revision'),edit.revision-1);
  held();
  stream.write = rawWrite;
  await page.waitFor("document.querySelector('#stage [data-id=s2body]')?.textContent==='新说明'");
  assert.equal(await page.eval("document.querySelector('#stage [data-id=s2chapter]').textContent"),'新章节');

  // A real socket interruption. First catch up via Last-Event-ID, then
  // simulate eviction from the replay window and exercise snapshot resync.
  for (const gap of [false,true]) {
    const previous = stream;
    previous.destroy();
    const text=gap?'重同步后':'重连后';
    await c.apply(project,{actor:{kind:'human',id:'studio'},ops:[
      {op:'update_element',element_id:'s2body',props:{text}},
      {op:'update_element',element_id:'s2chapter',props:{text:'已更新'}},
    ]});
    if(gap) p.events.splice(0,p.events.length-1);
    await page.waitFor("state.connected && document.querySelector('#stage [data-id=s2body]')?.textContent==='"+text+"'",{timeout:13000});
    assert.equal(await page.eval("document.querySelectorAll('#stage [data-id=s2body]').length"),1);
    assert.notEqual(previous,stream);
  }
  assert.deepEqual(page.errors,[]);
});

test('a pinned Studio cannot confirm a different page, a second visible tab can, and cancelling stops the next edit', {
  skip: !findChrome(), timeout: 45000,
}, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-sessions-'));
  const srv = await startServer({ home, port:0, writeInfo:false });
  const c = client(srv.info);
  const sessions = [];
  t.after(async () => {
    try { await Promise.all(sessions.map(br=>br.close())); }
    finally { await srv.close(); fs.rmSync(home,{recursive:true,force:true,maxRetries:5}); }
  });
  const project = 'sessions', actor = {kind:'agent',id:'codex'};
  await c.create(project,'同步检查');
  const ops = Array.from({length:12},(_,i)=>[
    {op:'add_slide',slide_id:'s'+i},
    {op:'add_element',slide_id:'s'+i,element:{id:'title'+i,type:'text',text:'标题 '+i,x:100,y:100,w:600,h:96,fontSize:40}},
  ]).flat();
  await c.apply(project,{actor:{kind:'human',id:'test'},ops});
  const {id:job_id}=await c.createJob(project,{instruction:'修改最后一页',slide_id:'s11'});
  await c.next(project,actor.id,'Codex',1);
  async function tab() {
    const br=await launchBrowser({width:1280,height:800});
    sessions.push(br);
    await br.page.goto(srv.info.url+'/studio/style.css');
    await br.page.eval("localStorage.setItem('zppt.guide.seen','1'); localStorage.setItem('zppt.tour.offered','1')");
    await br.page.goto(srv.info.url+'/?project='+project);
    await br.page.waitFor("(async()=>{window.state=(await import('/studio/core.js')).S;return state.connected && !!document.querySelector('#overlay .hit')})()");
    return br.page;
  }
  const a = await tab();
  await a.clickSel('#overlay .hit');
  await a.waitFor('state.selection.includes("title0")');
  const write = (text,ms=2500) => c.apply(project,{actor,stage:'改标题',job_id,render_timeout_ms:ms,
    ops:[{op:'update_element',element_id:'title11',props:{text}}]});
  assert.equal((await write('第一次',250)).render.status,'timed_out');
  assert.equal(await a.eval('state.slideId'),'s0');
  assert.equal(await a.eval("document.getElementById('railList').scrollTop"),0);
  const b = await tab();
  const r = await write('第二次');
  assert.equal(r.render.status,'rendered');
  assert.equal(r.render.studio_id,await b.eval('state.studioId'));
  assert.notEqual(r.render.studio_id,await a.eval('state.studioId'));
  assert.equal(await a.eval('state.slideId'),'s0');
  // Navigate by keyboard while the thumbnail rail is still scrolling, then
  // wait for the correct keyed hit layer before selecting an object.
  await b.press('ArrowUp');
  await b.waitFor("state.slideId==='s10' && !!document.querySelector('#overlay .hit[data-id=title10]')");
  await b.clickSel('#overlay .hit[data-id=title10]');
  await b.waitFor('state.selection.includes("title10")');
  const next = write('保留本批', 6000);
  await a.waitFor("state.store.base.revision===4");
  await a.clickSel('[data-cancel]');
  const committed = await next;
  assert.equal(committed.render.status,'cancelled');
  assert.equal(committed.job_status,'cancelled');
  await assert.rejects(write('不能覆盖'), e => e.info?.code === 'JOB_CLOSED');
  assert.equal((await c.snapshot(project)).deck.slides[11].elements[0].text,'保留本批');
  assert.deepEqual(await a.eval('state.selection'),['title0']);
  assert.deepEqual(a.errors,[]);
  assert.deepEqual(b.errors,[]);
});
