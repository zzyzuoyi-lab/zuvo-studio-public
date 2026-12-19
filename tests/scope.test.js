// APP-022a: job scope = what the user authorised (selection / slide / slides / deck),
// enforced by the server, valid on an empty deck, recorded in history.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-scope-'));
const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false }); // scope only; the recipe gate has its own tests
const c = client(srv.info, { transport: 'cli' });
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const human = { kind: 'human', id: 'studio' };
const bot = { kind: 'agent', id: 'scope-bot' };
let n = 0;
async function project(slides = 0) {
  const id = `sc${++n}`;
  await c.create(id, id);
  if (slides) await c.apply(id, { actor: human, ops: Array.from({ length: slides }, (_, i) => ({ op: 'add_slide', slide_id: `s${i + 1}` })) });
  return id;
}
let open = null; // the agent works one job at a time: close the last one first
async function claimed(p, body) {
  if (open) { await c.cancelJob(open.p, open.id); open = null; } // scope only; completion has its own gate tests
  const job = await c.createJob(p, { instruction: 'make it', routing: { mode: 'manual', target_agent_id: 'scope-bot' }, ...body });
  const got = await c.next(p, 'scope-bot', 'scope-bot', 1);
  assert.equal(got.job.id, job.id);
  open = { p, id: job.id };
  return got;
}
const write = (p, job, ops) => c.apply(p, { actor: bot, job_id: job.id, ops });
const violation = (e) => e.info?.code === 'SCOPE_VIOLATION';

await c.register({ agent_id: 'scope-bot', name: 'scope-bot', capabilities: ['ppt_editing'] });

test('an empty deck can be handed to an agent as a whole-deck job', async () => {
  const p = await project(0);
  await assert.rejects(c.createJob(p, { instruction: 'x', slide_id: 'nope' }), (e) => e.info.code === 'NOT_FOUND', 'a page job still needs a page');
  const { job, context } = await claimed(p, { scope_kind: 'deck' });
  assert.deepEqual(job.scope, { kind: 'deck' });
  assert.equal(context.scope.kind, 'deck');
  assert.match(context.scope.note, /empty/);
  assert.deepEqual(context.outline, []);
  await write(p, job, [{ op: 'add_slide', slide_id: 'a1', title: 'Cover' }, { op: 'add_slide', slide_id: 'a2' }]);
  await write(p, job, [{ op: 'add_element', slide_id: 'a2', element: { type: 'text', x: 10, y: 10, w: 300, h: 60, text: 'hello' } }, { op: 'move_slide', slide_id: 'a2', index: 0 }]);
  await write(p, job, [{ op: 'delete_slide', slide_id: 'a1' }]);
  const { deck } = await c.snapshot(p);
  assert.deepEqual(deck.slides.map((s) => s.id), ['a2']);
});

test('deleting the last page does not end a whole-deck job', async () => {
  const p = await project(1);
  const { job } = await claimed(p, { scope_kind: 'deck' });
  await write(p, job, [{ op: 'delete_slide', slide_id: 's1' }]);
  assert.equal((await c.snapshot(p)).deck.slides.length, 0);
  await write(p, job, [{ op: 'add_slide', slide_id: 'n1' }]);
  assert.equal((await c.snapshot(p)).deck.slides.length, 1);
});

test('a slides job edits its pages, may add pages that join it, never touches others', async () => {
  const p = await project(3);
  const { job, context } = await claimed(p, { scope_kind: 'slides', slide_ids: ['s3', 's1'] });
  assert.deepEqual(job.scope.slide_ids, ['s1', 's3'], 'kept in document order');
  assert.deepEqual(context.outline.map((o) => o.in_scope), [true, false, true]);
  await write(p, job, [{ op: 'set_slide', slide_id: 's1', props: { title: 'one' } }, { op: 'add_element', slide_id: 's3', element: { type: 'shape', x: 0, y: 0, w: 10, h: 10 } }]);
  await assert.rejects(write(p, job, [{ op: 'set_slide', slide_id: 's2', props: { title: 'nope' } }]), violation);
  await assert.rejects(write(p, job, [{ op: 'delete_slide', slide_id: 's2' }]), violation);
  // a page created in one batch is still the job's in the next
  await write(p, job, [{ op: 'add_slide', slide_id: 'x1', index: 1 }]);
  await write(p, job, [{ op: 'add_element', slide_id: 'x1', element: { type: 'text', x: 0, y: 0, w: 200, h: 40, text: 'new page' } }]);
  await write(p, job, [{ op: 'move_slide', slide_id: 's3', index: 0 }, { op: 'delete_slide', slide_id: 'x1' }]);
  assert.deepEqual((await c.snapshot(p)).deck.slides.map((s) => s.id), ['s3', 's1', 's2']);
});

test('page and selection jobs cannot be silently widened to the deck', async () => {
  const p = await project(2);
  const page = await claimed(p, { slide_id: 's1' });
  assert.equal(page.job.scope.kind, 'slide');
  await assert.rejects(write(p, page.job, [{ op: 'add_slide' }]), violation);
  await assert.rejects(write(p, page.job, [{ op: 'set_slide', slide_id: 's2', props: { title: 'x' } }]), violation);
  // the caller cannot pass its own scope next to a job: the server's wins
  await assert.rejects(c.apply(p, { actor: bot, job_id: page.job.id, scope: { kind: 'deck' }, ops: [{ op: 'add_slide' }] }), violation);
  await c.apply(p, { actor: human, ops: [{ op: 'add_element', slide_id: 's1', element: { id: 'keep', type: 'text', x: 0, y: 0, w: 100, h: 30, text: 'a' } }, { op: 'add_element', slide_id: 's1', element: { id: 'mine', type: 'text', x: 0, y: 50, w: 100, h: 30, text: 'b' } }] });
  const sel = await claimed(p, { slide_id: 's1', element_ids: ['mine'] });
  assert.equal(sel.job.scope.kind, 'selection');
  await assert.rejects(write(p, sel.job, [{ op: 'update_element', element_id: 'keep', props: { text: 'z' } }]), violation);
  await write(p, sel.job, [{ op: 'add_element', slide_id: 's1', element: { id: 'extra', type: 'text', x: 0, y: 100, w: 100, h: 30, text: 'c' } }]);
  await write(p, sel.job, [{ op: 'update_element', element_id: 'extra', props: { text: 'c2' } }]); // its own element, next batch
  await assert.rejects(c.createJob(p, { instruction: 'x', scope_kind: 'slides', slide_ids: [] }), (e) => e.info.code === 'INVALID');
  await assert.rejects(c.createJob(p, { instruction: 'x', scope_kind: 'everything' }), (e) => e.info.code === 'INVALID');
});

test('history records the authorised scope next to what actually changed', async () => {
  const p = await project(2);
  const { job } = await claimed(p, { scope_kind: 'slides', slide_ids: ['s2'] });
  await write(p, job, [{ op: 'set_slide', slide_id: 's2', props: { title: 'two' } }]);
  const { items } = await c.history(p);
  const rec = items.find((r) => r.job_id === job.id);
  assert.deepEqual(rec.scope, { kind: 'slides', slide_ids: ['s2'] });
  assert.deepEqual(rec.slides, [2], 'history shows the page number that changed');
});

// APP-017: an agent's job is complete only when what it made is presentable.
const done = (p, job) => c.updateJob(p, job.id, { agent_id: 'scope-bot', status: 'completed', message: 'done' });
const gate = (codes) => (e) => e.info?.code === 'QUALITY_GATE' && codes.every((k) => e.info.issues.some((i) => i.code === k));

test('completion gate: source credits and disclaimers on slides block an agent job', async () => {
  const p = await project(1);
  const { job } = await claimed(p, { slide_id: 's1' });
  await write(p, job, [{ op: 'add_element', slide_id: 's1', element: { id: 'cr', type: 'text', x: 40, y: 660, w: 600, h: 30, text: '压力取整 · NOAA Ocean Exploration' } }]);
  await assert.rejects(done(p, job), gate(['PRESENTATION_NOISE']));
  await write(p, job, [{ op: 'update_element', element_id: 'cr', props: { text: '一万米深处，压力超过一千个大气压' } }]);
  await write(p, job, [{ op: 'add_element', slide_id: 's1', element: { id: 'dis', type: 'text', x: 40, y: 600, w: 600, h: 30, text: '以上数据未核实，仅供参考' } }]);
  await assert.rejects(done(p, job), gate(['PRESENTATION_NOISE']));
  await write(p, job, [{ op: 'delete_element', element_id: 'dis' }]);
  await done(p, job); open = null;
  // a reference slide the user asked for may list sources
  const ref = await claimed(p, { slide_id: 's1' });
  await write(p, ref.job, [{ op: 'add_element', slide_id: 's1', element: { type: 'text', role: 'reference', x: 40, y: 500, w: 600, h: 30, text: '资料来源：NOAA Ocean Exploration' } }]);
  await done(p, ref.job); open = null;
});

test('completion gate: pages a deck job builds need motion and a background layer', async () => {
  const p = await project(0);
  const { job } = await claimed(p, { scope_kind: 'deck' });
  const text = (id, s, t, more = {}) => ({ op: 'add_element', slide_id: s, element: { id, type: 'text', x: 80, y: 80, w: 800, h: 80, text: t, ...more } });
  await write(p, job, [{ op: 'add_slide', slide_id: 'p1', background: '0B2740' }, text('t1', 'p1', '深海'), { op: 'add_slide', slide_id: 'p2', background: '0B2740' }, text('t2', 'p2', '一万米'), { op: 'add_slide', slide_id: 'p3', background: '0B2740' }, text('t3', 'p3', '下一步')]);
  await assert.rejects(done(p, job), gate(['NO_MOTION', 'FLAT_SLIDE']));
  const bg = (s) => ({ op: 'add_element', slide_id: s, index: 0, element: { type: 'shape', x: 0, y: 0, w: 1280, h: 720, fill: { type: 'radial', stops: [{ pos: 0, color: '1D5C7A' }, { pos: 1, color: '06121E' }] } } });
  await write(p, job, [bg('p1'), bg('p2'), bg('p3'), ...['t1', 't2', 't3'].map((id) => ({ op: 'update_element', element_id: id, props: { motion: { effect: 'fade' } } }))]);
  await assert.rejects(done(p, job), gate(['FADE_ONLY']), 'a whole deck of plain fades is not a motion design');
  await write(p, job, [{ op: 'update_element', element_id: 't2', props: { motion: { effect: 'move', direction: 'up', distance: 60 } } }]);
  await done(p, job); open = null;
});

test('completion gate: a user who asks for a static deck gets one', async () => {
  const p = await project(0);
  const job = await c.createJob(p, { instruction: '做两页静态 PPT，不要动画', scope_kind: 'deck', routing: { mode: 'manual', target_agent_id: 'scope-bot' } });
  await c.next(p, 'scope-bot', 'scope-bot', 1);
  await write(p, job, [{ op: 'add_slide', slide_id: 'q1' }, { op: 'add_element', slide_id: 'q1', element: { type: 'shape', x: 0, y: 0, w: 1280, h: 720, fill: { type: 'linear', angle: 90, stops: [{ pos: 0, color: '223344' }, { pos: 1, color: '111111' }] } } }, { op: 'add_element', slide_id: 'q1', element: { type: 'text', x: 80, y: 80, w: 800, h: 80, text: '标题' } }]);
  await done(p, job);
});
