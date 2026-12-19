// ADR-009: operation history and selective rollback. Each test names the acceptance
// item it covers (CLAUDE_TASK_STUDIO_UI_UX_OPERATION_HISTORY_ROLLBACK, items 1-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { Store } from '../src/runtime/store.js';
import { exportPptx } from '../src/export/pptx.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-hist-'));
const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false }) // predates the Task 37 recipe gate (tests/recipes.test.js covers it);
const c = client(srv.info, { transport: 'cli' });
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const human = { kind: 'human', id: 'studio' };
const agent = (id) => ({ kind: 'agent', id });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let n = 0;
async function deck() {
  const id = `h${++n}`;
  await c.create(id, id);
  await c.apply(id, { actor: human, ops: [
    { op: 'add_slide', slide_id: 's1' },
    { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 0, y: 0, w: 300, h: 50, text: '标题' } },
    { op: 'add_element', slide_id: 's1', element: { id: 't2', type: 'text', x: 0, y: 80, w: 300, h: 50, text: '正文' } },
  ] });
  return id;
}
const el = async (p, id) => (await c.snapshot(p)).deck.slides.flatMap((s) => s.elements).find((e) => e.id === id);
const rev = async (p) => (await c.snapshot(p)).deck.revision;
const item = (h, tx) => h.items.find((i) => i.tx === tx);
const edit = async (p, props, id = 't1', actor = human) => `r${(await c.apply(p, { actor, ops: [{ op: 'update_element', element_id: id, props }] })).revision}`;
// A claimed job for agent `a` on t1/t2, as the Studio routes it.
async function job(p, a) {
  await c.register({ agent_id: a, name: a, capabilities: ['ppt_editing'] });
  const j = await c.createJob(p, { instruction: '改短', slide_id: 's1', element_ids: ['t1', 't2'], routing: { mode: 'manual', target_agent_id: a } });
  await c.next(p, a, a, 1);
  return j;
}

test('1, 9, 11: an added image is removed by rolling back its step; preview changes nothing; the rollback is a new revision on record', async () => {
  const p = await deck();
  const add = `r${(await c.apply(p, { actor: human, ops: [{ op: 'add_element', slide_id: 's1', element: { id: 'img', type: 'image', x: 400, y: 0, w: 100, h: 100, src: PNG, alt: '小图' } }] })).revision}`;
  const before = await rev(p);
  const pv = await c.previewRevert(p, { tx_ids: [add] });
  assert.equal(pv.ok, true);
  assert.equal(pv.inverse_ops, undefined, 'internal ops never leave the server');
  assert.deepEqual(pv.changes.map((x) => x.kind), ['remove']);
  assert.match(pv.changes[0].text, /图片/);
  assert.equal(await rev(p), before, 'preview (and cancelling it) leaves the deck alone');
  const r = await c.revert(p, { tx_ids: [add], base_revision: pv.base_revision });
  assert.equal(r.revision, before + 1);
  assert.deepEqual(r.reverted, [add]);
  assert.equal(await el(p, 'img'), undefined);
  const h = await c.history(p);
  assert.equal(item(h, add).status, 'reverted');
  assert.equal(item(h, add).reverted_by, r.tx);
  assert.equal(item(h, r.tx).kind, 'revert');
  assert.deepEqual(item(h, r.tx).reverts, [add]);
  assert.equal(item(h, r.tx).actor.id, 'studio');
  // reverting it again is refused, not repeated
  await assert.rejects(c.revert(p, { tx_ids: [add] }), (e) => e.status === 409 && e.info.plan.problems[0].code === 'ALREADY_REVERTED');
});

test('2, 3, 5: one batch of an agent job is rolled back; its other batch and later unrelated edits stay', async () => {
  const p = await deck();
  const j = await job(p, 'ag-a');
  const b1 = `r${(await c.apply(p, { actor: agent('ag-a'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't1', props: { text: '新标题' } }] })).revision}`;
  const b2 = `r${(await c.apply(p, { actor: agent('ag-a'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't2', props: { text: '新正文' } }] })).revision}`;
  await c.updateJob(p, j.id, { agent_id: 'ag-a', status: 'completed' });
  await c.apply(p, { actor: human, ops: [{ op: 'add_slide', slide_id: 's2' }, { op: 'add_element', slide_id: 's2', element: { id: 'u1', type: 'text', x: 0, y: 0, w: 100, h: 40, text: '无关' } }] });
  const h = await c.history(p);
  assert.equal(item(h, b1).job_id, j.id);
  assert.equal(item(h, b1).actor.id, 'ag-a');
  assert.match(item(h, b1).desc, /修改 文本「新标题」（文字）/);
  assert.equal(item(h, b1).status, 'undoable');
  const pv = await c.previewRevert(p, { tx_ids: [b1] });
  assert.match(pv.changes[0].text, /「新标题」→「标题」/);
  await c.revert(p, { tx_ids: [b1] });
  assert.equal((await el(p, 't1')).text, '标题');
  assert.equal((await el(p, 't2')).text, '新正文', 'the job\'s other batch stays');
  assert.equal((await el(p, 'u1')).text, '无关', 'later unrelated work stays');
  assert.equal(item(await c.history(p), b2).status, 'undoable');
});

test('4: all of a job\'s changes roll back together, atomically', async () => {
  const p = await deck();
  const j = await job(p, 'ag-b');
  await c.apply(p, { actor: agent('ag-b'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'A' } }] });
  await c.apply(p, { actor: agent('ag-b'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'B', bold: true } }] });
  await c.apply(p, { actor: agent('ag-b'), job_id: j.id, base_revision: await rev(p), ops: [{ op: 'update_element', element_id: 't1', props: { fontSize: 40 } }] });
  // still running: refused, the agent would race the rollback
  await assert.rejects(c.revert(p, { job_id: j.id }), (e) => e.info.code === 'REVERT_CONFLICT' && e.info.plan.problems.some((x) => x.code === 'JOB_ACTIVE'));
  await c.updateJob(p, j.id, { agent_id: 'ag-b', status: 'completed' });
  const pv = await c.previewRevert(p, { job_id: j.id });
  assert.equal(pv.steps.length, 3);
  assert.ok(pv.ok);
  const r = await c.revert(p, { job_id: j.id });
  assert.equal(r.reverted.length, 3);
  const [t1, t2] = [await el(p, 't1'), await el(p, 't2')];
  assert.deepEqual([t1.text, t1.fontSize, t2.text, t2.bold], ['标题', undefined, '正文', undefined]);
  const h = await c.history(p);
  assert.equal(h.items.filter((i) => i.job_id === j.id && i.status === 'reverted').length, 3);
  // The job itself is still "completed": its document changes were reverted, the job record is untouched.
  assert.equal((await c.job(p, j.id)).job.status, 'completed');
});

test('6: a target changed later blocks the rollback with the exact conflict; nothing is applied', async () => {
  const p = await deck();
  const a = await edit(p, { text: '第一版' });
  const b = await edit(p, { color: 'FF0000' });
  const before = await rev(p);
  const pv = await c.previewRevert(p, { tx_ids: [a] });
  assert.equal(pv.ok, false);
  assert.equal(pv.conflicts[0].tx, b);
  assert.match(pv.conflicts[0].labels[0], /文本「第一版」（第 1 页）/);
  await assert.rejects(c.revert(p, { tx_ids: [a] }), (e) => e.status === 409 && e.info.code === 'REVERT_CONFLICT' && /r\d+/.test(e.info.message));
  assert.equal(await rev(p), before, 'no partial rollback');
  assert.equal(item(await c.history(p), a).status, 'conflict');
  // Rolling back both together is consistent and allowed.
  await c.revert(p, { tx_ids: [a, b] });
  const t1 = await el(p, 't1');
  assert.deepEqual([t1.text, t1.color], ['标题', undefined]);
});

test('6b: an undo of a later edit cancels it out and no longer blocks an earlier rollback', async () => {
  const p = await deck();
  const a = await edit(p, { text: '甲' });
  await edit(p, { text: '乙' });
  await c.undo(p, human); // back to 甲
  assert.equal((await el(p, 't1')).text, '甲');
  const pv = await c.previewRevert(p, { tx_ids: [a] });
  assert.ok(pv.ok, JSON.stringify(pv.conflicts));
  await c.revert(p, { tx_ids: [a] });
  assert.equal((await el(p, 't1')).text, '标题');
});

test('7: dependencies are listed, never cascaded', async () => {
  const p = await deck();
  const addSlide = `r${(await c.apply(p, { actor: human, ops: [{ op: 'add_slide', slide_id: 'sx' }] })).revision}`;
  const addOn = `r${(await c.apply(p, { actor: human, ops: [{ op: 'add_element', slide_id: 'sx', element: { id: 'onx', type: 'text', x: 0, y: 0, w: 100, h: 40, text: '依赖' } }] })).revision}`;
  const pv = await c.previewRevert(p, { tx_ids: [addSlide] });
  assert.equal(pv.ok, false);
  assert.deepEqual(pv.conflicts.map((x) => x.tx), [addOn]);
  await assert.rejects(c.revert(p, { tx_ids: [addSlide] }));
  assert.ok(await el(p, 'onx'), 'the dependent element was not removed');
});

test('8: history survives a restart; steps from before history existed are view-only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-hist-rs-'));
  try {
    let store = new Store(root);
    let pr = store.create({ id: 'rs', title: 'rs' });
    pr.apply({ actor: human, ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 0, y: 0, w: 100, h: 40, text: 'A' } }] });
    const r = pr.apply({ actor: human, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'B' } }] });
    // restart
    store = new Store(root);
    pr = store.get('rs');
    assert.equal(pr.undoStack.length, 0, 'the in-memory undo stack does not survive');
    const h = pr.historyList();
    assert.equal(item(h, `r${r.revision}`).status, 'undoable', 'but the persisted history does');
    pr.revert({ tx_ids: [`r${r.revision}`] });
    assert.equal(pr.deck.slides[0].elements[0].text, 'A');

    // A project whose edits predate history.jsonl: listed from the event log, never undoable.
    fs.rmSync(path.join(pr.dir, 'history.jsonl'));
    store = new Store(root);
    pr = store.get('rs');
    const legacy = pr.historyList();
    assert.ok(legacy.items.length >= 3);
    assert.ok(legacy.items.every((i) => i.status === 'view_only' && i.legacy));
    assert.throws(() => pr.revert({ tx_ids: [`r${r.revision}`] }), (e) => e.code === 'REVERT_CONFLICT' && e.details.plan.problems[0].code === 'UNKNOWN');
    pr.apply({ actor: human, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'C' } }] });
    const mixed = pr.historyList();
    assert.equal(mixed.items[0].status, 'undoable');
    assert.equal(mixed.retention.limit, 1000);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('10: Ctrl+Z / Ctrl+Shift+Z still work and are recorded; Ctrl+Z after a rollback undoes the rollback', async () => {
  const p = await deck();
  const a = await edit(p, { text: 'X' });
  const u = await c.undo(p, human);
  assert.equal((await el(p, 't1')).text, '标题');
  let h = await c.history(p);
  assert.equal(item(h, `r${u.revision}`).kind, 'undo');
  assert.equal(item(h, a).status, 'reverted');
  await c.redo(p, human);
  assert.equal((await el(p, 't1')).text, 'X');
  h = await c.history(p);
  assert.equal(item(h, a).status, 'undoable', 'redo puts the step back in effect');
  const r = await c.revert(p, { tx_ids: [a] });
  assert.equal((await el(p, 't1')).text, '标题');
  await c.undo(p, human);
  assert.equal((await el(p, 't1')).text, 'X');
  h = await c.history(p);
  assert.equal(item(h, r.tx).status, 'reverted');
  assert.equal(item(h, a).status, 'undoable');
});

test('12: rollback goes through the ordinary validator, keeps import as one step, and the deck still exports', async () => {
  const p = await deck();
  const theme = `r${(await c.apply(p, { actor: human, ops: [{ op: 'set_deck', props: { title: '新名字' } }] })).revision}`;
  await c.revert(p, { tx_ids: [theme] });
  assert.notEqual((await c.snapshot(p)).deck.title, '新名字');
  await assert.rejects(c.previewRevert(p, {}), (e) => e.status === 400);
  await assert.rejects(c.previewRevert(p, { job_id: 'nope' }), (e) => e.status === 404);
  // PPTX import is one history step that removes exactly the imported slides
  const buf = await exportPptx((await c.snapshot(p)).deck);
  const imp = await c.appendPptx(p, 'x.pptx', buf, { index: 1 });
  let h = await c.history(p);
  assert.equal(h.items[0].kind, 'import');
  assert.equal(h.items.filter((i) => i.kind === 'import').length, 1);
  await c.revert(p, { tx_ids: [h.items[0].tx] });
  const d = (await c.snapshot(p)).deck;
  assert.ok(!d.slides.some((s) => imp.slide_ids.includes(s.id)));
  assert.ok((await exportPptx(d)).length > 1000);
  // status events never appear in document history
  await c.say(p, { actor: human, text: 'hi' }).catch(() => {});
  await c.register({ agent_id: 'idle-1', name: 'idle-1', capabilities: ['ppt_editing'] });
  h = await c.history(p);
  assert.ok(h.items.every((i) => ['edit', 'undo', 'redo', 'revert', 'import'].includes(i.kind)));
});

test('original history row previews a grouped restore, survives reload and rejects an intervening edit', async () => {
  const p = await deck();
  const one = await edit(p, { text: '新标题' });
  const two = await edit(p, { text: '新正文' }, 't2');
  const undo = await c.revert(p, { tx_ids: [one, two] });
  const reopened = new Store(srv.store.root).get(p);
  const h = reopened.historyList();
  for (const original of [one, two]) assert.equal(item(h, original).reverted_by, undo.tx);
  assert.deepEqual(new Set(item(h, undo.tx).reverts), new Set([one, two]));
  const sel = { tx_ids: [undo.tx] };
  const preview = await c.previewRevert(p, sel);
  assert.equal(preview.ok, true);
  assert.equal(preview.changes.length, 2);
  await edit(p, { text: '稍后修改' });
  await assert.rejects(c.revert(p, { ...sel, base_revision: preview.base_revision }), e => e.info.code === 'REVERT_CONFLICT');
  assert.equal((await el(p, 't1')).text, '稍后修改');
  assert.equal((await el(p, 't2')).text, '正文');
});
