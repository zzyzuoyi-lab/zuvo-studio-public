import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { finishJob, runBridge } from '../src/bridge/codex.js';

const job = (id, mode = 'queue') => ({
  id, mode, base_revision: 15, instruction: 'Edit the title',
  scope: { kind: 'selection', element_ids: ['title'] },
});

test('Codex plans use the claimed scope and original revision', async () => {
  const applied = [];
  const statuses = [];
  const api = {
    apply: async (_project, batch) => applied.push(batch),
    updateJob: async (_project, _id, report) => statuses.push(report.status),
  };
  const plan = (id) => ({
    ops_json: JSON.stringify([{ op: 'update_element', element_id: id, props: { text: 'Changed' } }]),
    message: 'Edited title',
  });
  await finishJob(api, 'deck', 'codex', job('1'), plan('other'));
  await finishJob(api, 'deck', 'codex', job('forged'), {
    ops_json: JSON.stringify([{ op: 'add_element', element_id: 'title', slide_id: 'slide' }]),
    message: 'Added an element',
  });
  await finishJob(api, 'deck', 'codex', job('2'), plan('title'));
  assert.deepEqual(statuses, ['failed', 'failed', 'completed']);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].job_id, '2');
  assert.equal(applied[0].base_revision, 15);
});

test('bridge steers a busy turn, queues another, and interrupts a cancelled job on one thread', { timeout: 1000 }, async () => {
  const stop = new AbortController();
  const calls = [];
  const rpc = new EventEmitter();
  const outcomes = [];
  let turnNumber = 0;
  let poll = 0;
  const complete = (id, status, plans) => {
    rpc.emit('notification', {
      method: 'item/completed', params: {
        threadId: 'thread', turnId: id, item: { type: 'agentMessage', text: JSON.stringify({ plans }) },
      },
    });
    rpc.emit('notification', {
      method: 'turn/completed', params: { threadId: 'thread', turn: { id, status } },
    });
  };
  Object.assign(rpc, {
    startThread: async () => 'thread',
    start: async (thread) => {
      const id = String(++turnNumber);
      calls.push(['start', thread, id]);
      return { turn: { id } };
    },
    steer: async (thread, id) => { calls.push(['steer', thread, id]); },
    interrupt: async (thread, id) => {
      calls.push(['interrupt', thread, id]);
      complete(id, 'interrupted', []);
    },
    close: () => {},
  });
  const api = {
    next: async () => {
      poll++;
      if (poll === 1) return { job: job('a') };
      if (poll === 2) return { job: job('b') };
      if (poll === 3) return { job: job('c', 'steer') };
      if (poll === 4) complete('1', 'completed', ['a', 'c'].map((id) => ({
        job_id: id, ops_json: '[]', message: 'Need input',
      })));
      if (poll === 8) stop.abort();
      return null;
    },
    job: async (_project, id) => ({ job: { ...job(id), status: id === 'b' && poll >= 5 ? 'cancelled' : 'claimed' } }),
    updateJob: async (_project, id, report) => {
      if (id === 'b') throw Object.assign(new Error('Job is cancelled'), { info: { code: 'JOB_CLOSED' } });
      outcomes.push([id, report.status]);
    },
  };
  await runBridge('deck', { api, rpc, signal: stop.signal });
  assert.deepEqual(calls, [
    ['start', 'thread', '1'], ['steer', 'thread', '1'],
    ['start', 'thread', '2'], ['interrupt', 'thread', '2'],
  ]);
  assert.deepEqual(outcomes, [['a', 'needs_input'], ['c', 'needs_input']]);
});

test('an approval request from the App Server is refused, never approved, and recorded', { timeout: 5000 }, async () => {
  const { AppServer } = await import('../src/bridge/codex.js');
  const { fileURLToPath } = await import('node:url');
  const rpc = new AppServer(process.execPath, [fileURLToPath(new URL('./fixtures/fake-app-server.mjs', import.meta.url))]);
  try {
    const answered = new Promise((resolve) => rpc.on('notification', (n) => n.method === 'test/approvalAnswer' && resolve(n.params.answer)));
    await rpc.request('initialize', {});
    const answer = await answered;
    assert.equal(answer.id, 900);
    assert.equal(answer.result, undefined, 'must not send a result (that would be an approval)');
    assert.equal(answer.error.code, -32601);
    assert.deepEqual(rpc.declined.map((d) => d.method), ['item/commandExecution/requestApproval']);
  } finally { rpc.close(); }
});
