import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-test-'));
const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false }) // predates the Task 37 recipe gate (tests/recipes.test.js covers it);
const c = client(srv.info);
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const agent = { kind: 'agent', id: 'tester' };

await c.create('alpha', 'Alpha');
await c.create('beta', 'Beta');
await c.apply('alpha', { actor: agent, ops: [
  { op: 'add_slide', slide_id: 's1' },
  { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 0, y: 0, w: 300, h: 50, text: 'A long title here' } },
  { op: 'add_element', slide_id: 's1', element: { id: 't2', type: 'text', x: 0, y: 80, w: 300, h: 50, text: 'body' } },
] });

test('API requires the token', async () => {
  const res = await fetch(`${srv.info.url}/api/projects`);
  assert.equal(res.status, 401);
});

test('non-loopback Host header is refused (DNS rebinding guard)', async () => {
  const status = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: srv.info.port, path: '/api/projects', headers: { host: 'evil.example:4317', 'x-zppt-token': srv.token } }, (r) => { r.resume(); resolve(r.statusCode); });
  });
  assert.equal(status, 421);
});

test('selection job: long-poll wakes, context is server-derived, scope enforced', async () => {
  const waiting = c.next('alpha', 'tester', 'Tester', 10);
  await new Promise((r) => setTimeout(r, 100));
  const created = await fetch(`${srv.info.url}/api/projects/alpha/jobs`, {
    method: 'POST', headers: { 'x-zppt-token': srv.token, 'content-type': 'application/json' },
    body: JSON.stringify({ instruction: '把这个标题改短并加粗', slide_id: 's1', element_ids: ['t1'], region: { x: -5, y: -5, w: 9999, h: 9999 } }),
  }).then((r) => r.json());
  const got = await waiting;
  assert.equal(got.job.id, created.id);
  assert.equal(got.job.status, 'claimed');
  assert.deepEqual(got.context.selected.map((e) => e.id), ['t1']);
  // out-of-scope edit refused even if the agent claims a broader scope
  await assert.rejects(c.apply('alpha', { actor: agent, job_id: got.job.id, scope: { kind: 'deck' }, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'x' } }] }), (e) => e.status === 403);
  const ok = await c.apply('alpha', { actor: agent, job_id: got.job.id, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'Title', bold: true } }] });
  assert.ok(ok.revision > 1);
  const done = await c.updateJob('alpha', got.job.id, { status: 'completed', message: 'done', agent_id: 'tester' });
  assert.equal(done.status, 'completed');
  await assert.rejects(c.apply('alpha', { actor: agent, job_id: got.job.id, ops: [{ op: 'update_element', element_id: 't1', props: { x: 1 } }] }), (e) => e.info.code === 'JOB_CLOSED');
});

test('cross-project routing is rejected', async () => {
  const job = await fetch(`${srv.info.url}/api/projects/alpha/jobs`, {
    method: 'POST', headers: { 'x-zppt-token': srv.token, 'content-type': 'application/json' },
    body: JSON.stringify({ instruction: 'x', slide_id: 's1', element_ids: ['t2'] }),
  }).then((r) => r.json());
  await assert.rejects(c.updateJob('beta', job.id, { status: 'running' }), (e) => e.status === 404);
  await assert.rejects(c.apply('beta', { actor: agent, job_id: job.id, ops: [{ op: 'add_slide' }] }), (e) => e.status === 404);
  await assert.rejects(c.apply('beta', { actor: agent, ops: [{ op: 'update_element', element_id: 't1', props: { x: 1 } }] }), (e) => e.status === 404);
  await fetch(`${srv.info.url}/api/projects/alpha/jobs/${job.id}/cancel`, { method: 'POST', headers: { 'x-zppt-token': srv.token } });
});

test('SSE replays from a cursor without gaps or duplicates', async () => {
  const { deck } = await c.snapshot('alpha');
  const from = deck.seq - 3;
  const seen = await new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: srv.info.port, path: `/api/projects/alpha/events?since=${from}&token=${srv.token}` }, (res) => {
      let buf = ''; const ids = [];
      res.on('data', (d) => {
        buf += d;
        for (const m of buf.matchAll(/^id: (\d+)$/gm)) if (!ids.includes(+m[1])) ids.push(+m[1]);
        if (ids.length >= 3) { req.destroy(); resolve(ids); }
      });
    });
    req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
  });
  assert.deepEqual(seen, [from + 1, from + 2, from + 3]);
});

test('export produces native shapes, not a picture of the slide', async () => {
  const r = await c.export('alpha');
  const buf = fs.readFileSync(r.file);
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const { execFileSync } = await import('node:child_process');
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', r.file]).toString();
  assert.ok((xml.match(/<p:sp>/g) || []).length >= 2);
  assert.ok(xml.includes('<a:t>Title</a:t>'));
  assert.ok(!xml.includes('<p:pic>'));
});

test('undo reverts the most recent batch, whoever made it', async () => {
  await c.apply('alpha', { actor: agent, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'agent' } }] });
  // undo stack top is the agent edit; a human now edits t2 again
  await c.apply('alpha', { actor: { kind: 'human', id: 'h' }, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'human' } }] });
  const r = await c.undo('alpha', { kind: 'human', id: 'h' }); // undoes the human edit (top of stack)
  assert.ok(r.revision);
  const { deck } = await c.snapshot('alpha');
  assert.equal(deck.slides[0].elements.find((e) => e.id === 't2').text, 'agent');
});

test('redo re-applies an undone batch; a new edit clears the redo stack', async () => {
  const human = { kind: 'human', id: 'h' };
  await c.apply('alpha', { actor: human, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'one' } }] });
  await c.undo('alpha', human);
  let { deck } = await c.snapshot('alpha');
  assert.notEqual(deck.slides[0].elements.find((e) => e.id === 't2').text, 'one');
  await c.redo('alpha', human);
  ({ deck } = await c.snapshot('alpha'));
  assert.equal(deck.slides[0].elements.find((e) => e.id === 't2').text, 'one');
  await c.undo('alpha', human); // redo was undoable
  await c.apply('alpha', { actor: human, ops: [{ op: 'update_element', element_id: 't2', props: { text: 'two' } }] });
  await assert.rejects(() => c.redo('alpha', human), /nothing to redo/);
});

test('refs gallery: local feedback round-trip, strict paths', async () => {
  const api = (p, opts = {}) => fetch(`${srv.info.url}/api/refs${p}`, { ...opts, headers: { 'x-zppt-token': srv.token, 'content-type': 'application/json', ...(opts.headers || {}) } });
  fs.mkdirSync(path.join(home, 'references', 'renders', 'b1', 'D-1'), { recursive: true });
  fs.writeFileSync(path.join(home, 'references', 'renders', 'b1', 'index.json'), JSON.stringify({ 'D-1': { pages: 1, image_only: true } }));
  fs.writeFileSync(path.join(home, 'references', 'renders', 'b1', 'D-1', 'cover.jpg'), 'jpg');
  assert.equal((await api('/b1/img/D-1/cover.jpg')).status, 200);
  assert.equal((await api('/b1/img/..%2F..%2Fsecret/cover.jpg')).status, 404);
  assert.equal((await api('/b1/img/D-1/..%2Findex.json')).status, 404);
  assert.equal((await api('/BAD batch')).status, 400);
  assert.equal((await api('/b1/feedback', { method: 'POST', body: JSON.stringify({ deck: 'D-1', rating: 'love' }) })).status, 400);
  assert.equal((await api('/b1/feedback', { method: 'POST', body: JSON.stringify({ deck: 'D-1', rating: 'like', pages: [2, 'x', 3], note: '好' }) })).status, 200);
  const got = await (await api('/b1')).json();
  assert.deepEqual(got.feedback['D-1'].pages, [2, 3]);
  assert.equal(got.feedback['D-1'].rating, 'like');
});
