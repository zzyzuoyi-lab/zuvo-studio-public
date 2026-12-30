import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { LiveCanvas } from '../src/runtime/live.js';

const agent = { kind: 'agent', id: 'writer' };
const human = { kind: 'human', id: 'studio' };
const code = k => e => e.info?.code === k;
const msg = (slide_id, id, text) => ({ op: 'add_element', slide_id, element: {
  id, type: 'text', x: 40, y: 140, w: 500, h: 80, text, fontSize: 32,
} });
const update = (id, text) => ({ op: 'update_element', element_id: id, props: { text } });
async function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-live-'));
  const srv = await startServer({ home, port: 0, writeInfo: false });
  t.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });
  const c = client(srv.info);
  await c.create('live', 'Live');
  await c.apply('live', { actor: human, ops: [{ op:'add_slide', slide_id:'s' }, msg('s','title','initial'),
    { op:'add_slide', slide_id:'other' }, msg('other','unrelated','untouched')] });
  const job = await c.createJob('live', { scope_kind: 'slide', slide_id: 's', instruction: '修改标题' });
  const { job: claimed } = await c.next('live', agent.id, 'Writer', 1);
  assert.equal(claimed.id, job.id);
  const write = (text, more) => c.apply('live', { actor: agent, job_id: job.id, stage: '标题', ops: [update('title', text)], ...more });
  return { c, job, write, p: srv.store.get('live') };
}

test('one undoable font migration spans slides without acknowledging a single-slide canvas',async t=>{
  const {c,p,job}=await setup(t);
  await c.cancelJob('live',job.id);
  const loaded=await c.loadRecipes(['base.layered-page-foundation'],agent);
  const {plan_id}=await c.designPlan('live',{actor:agent,task:'visual_polish',static:true,
    recipes:loaded.recipes.map(({id,load_token})=>({id,load_token}))});
  const base=p.deck.revision;
  const ops=['title','unrelated'].map(element_id=>({op:'update_element',element_id,props:{fontFace:'Arial'}}));
  const send=changes=>c.apply('live',{actor:agent,plan_id,stage:'全稿字体',base_revision:base,ops:changes});
  for(const extra of [{props:{text:'different'}},{props:{fontFace:'Courier New'}},{z:0}]){
    await assert.rejects(send([ops[0],{...ops[1],...extra}]),code('STAGE_SCOPE'));
    assert.equal(p.deck.revision,base);
  }
  const receipt=await send(ops);
  assert.equal(receipt.revision,base+1);
  assert.equal(receipt.stage.slide_id,null);
  assert.deepEqual(receipt.stage.slide_ids,['s','other']);
  assert.ok(p.deck.slides.every(s=>s.elements[0].fontFace==='Arial'));
  await c.undo('live',human);
  assert.ok(p.deck.slides.every(s=>s.elements[0].fontFace!=='Arial'));
});

test('one exact visible subscriber is sufficient, other tabs and revisions cannot acknowledge', async () => {
  const live = new LiveCanvas();
  const a = live.connect('studio-a'), b = live.connect('studio-b');
  const stage = { agent_id:'writer', revision:3, seq:12, slide_id:'s', job_id:'job1' };
  live.advance(stage);
  const waiting = live.wait(stage, 1000);
  const ack = { ...stage, studio_id:'studio-b' };
  for (const invalid of [{ seq:11 }, { revision:2 }, { slide_id:'other' }, { studio_id:'unknown' }]) {
    assert.equal(live.acknowledge({ ...ack, ...invalid }).accepted, false);
  }
  a();
  assert.equal(live.waiters.size, 1);
  assert.ok(live.acknowledge(ack).accepted);
  const r = await waiting;
  assert.equal(r.studio_id, 'studio-b');
  assert.equal(r.policy, 'first_visible');
  assert.equal(r.status, 'rendered');
  b();
  assert.equal(live.waiters.size, 0);
});

test('no Studio, hidden tab timeout, disconnect, stale edit and cancellation never replay a write', async t => {
  const { c, job, write, p } = await setup(t);
  const first = await write('first');
  assert.equal(first.render.status, 'no_studio');
  assert.equal(first.revision, 2);
  assert.equal(first.stage.seq, first.render.seq);
  assert.ok(first.seq > first.stage.seq, 'first job progress also has a meta event');
  const disconnect = p.live.connect('studio-a');
  const timed = await write('second', { render_timeout_ms: 30 });
  assert.equal(timed.render.status, 'timed_out');
  assert.equal(timed.revision, 3);
  assert.equal(p.history.items.at(-1).summary,'标题');
  const pending = write('third');
  await new Promise(r => p.once('event', r));
  await assert.rejects(write('must not start'), code('STAGE_IN_FLIGHT'));
  disconnect();
  assert.equal((await pending).render.status,'no_studio');
  const close = p.live.connect('studio-b');
  const next = write('fourth');
  await new Promise(r => p.once('event', r));
  await c.apply('live', {actor: human, ops:[update('title','human')]});
  assert.equal((await next).render.status, 'superseded');
  await assert.rejects(write('overwrite'),code('STALE_REVISION'));
  const last = write('updated after reread', {base_revision:p.deck.revision});
  await new Promise(r => p.once('event', r));
  await c.cancelJob('live',job.id);
  assert.equal((await last).render.status,'cancelled');
  await assert.rejects(write('ignore cancel'),code('JOB_CLOSED'));
  assert.equal(p.deck.slides[0].elements[0].text,'updated after reread');
  assert.equal(p.live.waiters.size,0);
  close();
});

test('feedback is tied to the original lease and scope, a failed batch remains atomic', async t => {
  const { c, job, p, write } = await setup(t);
  const r = p.deck.revision;
  const note = await c.feedback('live', job.id, '加上时间');
  await assert.rejects(write('a'), code('FEEDBACK_PENDING'));
  await assert.rejects(c.updateJob('live', job.id, {agent_id:agent.id,status:'completed'}), code('FEEDBACK_PENDING'));
  await assert.rejects(c.updateJob('live', job.id, {agent_id:'other', acknowledge_feedback:[note.id]}),code('JOB_NOT_YOURS'));
  await c.updateJob('live',job.id,{agent_id:agent.id,status:'running',acknowledge_feedback:[note.id]});
  await assert.rejects(write('b',{ops:[update('title','ok'),update('unrelated','no')]}), code('SCOPE_VIOLATION'));
  assert.equal(p.deck.revision,r);
  assert.equal(p.deck.slides[0].elements[0].text,'initial');
  await assert.rejects(write('a',{render_timeout_ms:-1}),code('INVALID'));
  await assert.rejects(c.apply('live',{actor:agent,stage:'two pages',ops:[update('title','x'),update('unrelated','z')]}),code('STAGE_SCOPE'));
  assert.equal(p.deck.revision,r);
  const stage = await write('final',{wait_for_render:false});
  assert.equal(stage.revision,r+1);
  assert.equal(stage.render,undefined);
  assert.equal(p.eventsSince(stage.stage.seq-1)[0].stage.name,'标题');
  await c.undo('live',human);
  assert.equal(p.deck.slides[0].elements[0].text,'initial');
  await c.redo('live',human);
  assert.equal(p.deck.slides[0].elements[0].text,'final');
});
