// ADR-004: Agent Registry, manual/auto routing, sessions, leases, writer checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { Store } from '../src/runtime/store.js';
import { AgentRegistry } from '../src/runtime/agents.js';
import { SKILL_VERSION } from '../src/identity.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-route-'));
const srv = await startServer({ port: 0, home, writeInfo: false });
const c = client(srv.info, { transport: 'cli' });
const mcp = client(srv.info, { transport: 'mcp' });
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const human = { kind: 'human', id: 'studio' };
const agent = (id) => ({ kind: 'agent', id });
let n = 0;
async function deck() {
  const id = `r${++n}`;
  await c.create(id, id);
  await c.apply(id, { actor: human, ops: [
    { op: 'add_slide', slide_id: 's1' },
    { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 0, y: 0, w: 300, h: 50, text: 'Title' } },
    { op: 'add_element', slide_id: 's1', element: { id: 't2', type: 'text', x: 0, y: 80, w: 300, h: 50, text: 'Body' } },
  ] });
  return id;
}
const ask = (p, routing, extra = {}) => c.createJob(p, { instruction: 'shorten', slide_id: 's1', element_ids: ['t1'], routing, ...extra });
const reg = (agent_id, more = {}) => c.register({ agent_id, name: agent_id, capabilities: ['ppt_editing'], ...more });
const later = (ms) => { const base = srv.registry.now; srv.registry.now = () => base() + ms; return () => { srv.registry.now = base; }; };

test('registry keeps declared, observed and verified apart', async () => {
  await reg('alice', { capabilities: ['ppt_editing', 'visual_design'], skills: [`zuoyi-ppt@${SKILL_VERSION}`], client: { kind: 'claude-code' } });
  await mcp.register({ agent_id: 'bob', capabilities: ['ppt_editing'], skills: ['zuoyi-ppt@0.3.1'] });
  const { agents, skill } = await c.agents();
  const a = agents.find((x) => x.agent_id === 'alice');
  const b = agents.find((x) => x.agent_id === 'bob');
  assert.equal(skill.version, fs.readFileSync(new URL('../skills/zuoyi-ppt/VERSION', import.meta.url), 'utf8').trim());
  assert.deepEqual(a.capabilities.declared, ['ppt_editing', 'visual_design']);
  assert.deepEqual(a.capabilities.verified, {}, 'a declaration is not a verification');
  assert.deepEqual(a.tools_observed, ['cli']);
  assert.deepEqual(b.tools_observed, ['mcp']);
  assert.equal(a.skills[0].status, 'current');
  assert.equal(b.skills[0].status, 'outdated');
  assert.equal(a.online, true);
  // only the user records a verified capability, and only with evidence
  await assert.rejects(c.verifyAgent('alice', { capability: 'office_validation', evidence: 'trust me please', actor: agent('alice') }), (e) => e.info.code === 'FORBIDDEN');
  await assert.rejects(c.verifyAgent('alice', { capability: 'office_validation', evidence: 'x', actor: human }), (e) => e.info.code === 'INVALID');
  const v = await c.verifyAgent('alice', { capability: 'office_validation', evidence: 'PowerPoint COM readback 2026-12-08, receipt T-029', actor: human });
  assert.equal(v.capabilities.verified.office_validation.by, 'studio');
});

test('manual: only the target can claim; others never see it', async () => {
  const p = await deck();
  await reg('m-a'); await reg('m-b');
  const job = await ask(p, { mode: 'manual', target_agent_id: 'm-b' });
  assert.equal(job.status, 'assigned');
  assert.equal(job.assignment.agent_id, 'm-b');
  assert.equal(await c.next(p, 'm-a', 'm-a', 1), null, 'another agent must not receive a manual job');
  const got = await c.next(p, 'm-b', 'm-b', 1);
  assert.equal(got.job.id, job.id);
  assert.equal(got.job.claimed_by, 'm-b');
  assert.ok(got.job.lease.expires_at);
});

test('manual: target offline / unknown / lacking capability -> blocked, no silent fallback', async () => {
  const p = await deck();
  await reg('off-1'); await reg('helper');
  const restore = later(120_000); // off-1 has not been seen for 2 minutes
  await c.agentHeartbeat('helper', { state: 'listening' }); // helper is online "now"
  const j = await ask(p, { mode: 'manual', target_agent_id: 'off-1' });
  assert.equal(j.status, 'blocked');
  assert.equal(j.blocked.code, 'TARGET_OFFLINE');
  assert.ok(j.blocked.actions.includes('switch_auto'));
  assert.equal(await c.next(p, 'helper', 'helper', 1), null, 'an online helper must not take it');
  // the target comes back: the same job is assigned to the same target
  await c.agentHeartbeat('off-1', { state: 'listening' });
  const again = (await c.job(p, j.id)).job;
  assert.equal(again.status, 'assigned');
  assert.equal(again.assignment.agent_id, 'off-1');
  restore();

  const u = await ask(p, { mode: 'manual', target_agent_id: 'nobody-here' });
  assert.equal(u.blocked.code, 'TARGET_UNKNOWN');
  await reg('designer-less', { capabilities: ['research'] });
  const d = await ask(p, { mode: 'manual', target_agent_id: 'designer-less', task_type: 'design' });
  assert.equal(d.blocked.code, 'MISSING_CAPABILITY');
  assert.match(d.blocked.message, /ppt_editing/);
  await assert.rejects(ask(p, { mode: 'manual', target_agent_id: 'm-b', fallback: 'auto' }), (e) => e.info.code === 'INVALID');
});

test('auto: hard filters, ordered rules, readable reason; nobody fits -> blocked, not faked', async () => {
  const p = await deck();
  const restore = later(600_000); // everyone registered earlier is now offline
  const none = await ask(p, { mode: 'auto', task_type: 'office_validation' });
  assert.equal(none.status, 'blocked');
  assert.equal(none.blocked.code, 'NO_CANDIDATE');
  assert.ok(none.blocked.candidates.every((x) => !x.eligible && x.reasons.length));
  await reg('auto-ed', { capabilities: ['ppt_editing'] });
  await reg('auto-office', { capabilities: ['office_validation'], skills: ['zuoyi-ppt@0.4.0'] });
  const now = (await c.job(p, none.id)).job;
  assert.equal(now.status, 'assigned', 'a matching agent appeared: the waiting job is assigned');
  assert.equal(now.assignment.agent_id, 'auto-office');
  assert.match(now.assignment.reason, /office_validation/);
  const ed = now.assignment.candidates.find((x) => x.agent_id === 'auto-ed');
  assert.equal(ed.eligible, false);
  assert.match(ed.reasons.join(' '), /office_validation/);
  // skill version gate
  const sk = await ask(p, { mode: 'auto', required_capabilities: ['ppt_editing'], required_skills: ['zuoyi-ppt@0.9.0'] });
  assert.equal(sk.status, 'blocked');
  // a listening agent wins over an idle one when nothing else differs
  await reg('auto-x', { capabilities: ['ppt_editing'] }); await reg('auto-y', { capabilities: ['ppt_editing'] });
  await c.agentHeartbeat('auto-ed', { state: 'working' });
  await c.agentHeartbeat('auto-x', { state: 'idle' });
  await c.agentHeartbeat('auto-y', { state: 'listening' });
  const pick = await ask(p, { mode: 'auto' });
  assert.equal(pick.assignment.agent_id, 'auto-y');
  assert.match(pick.assignment.reason, /^正在等待任务/);
  assert.equal(await c.next(p, 'auto-x', 'auto-x', 1), null, 'auto-assigned jobs are not first-come');
  restore();
});

test('sessions: a job aimed at one session is claimed only by a poll from that session', async () => {
  const p = await deck();
  await reg('sess', { sessions: [{ session_id: 'thread-1' }, { session_id: 'thread-2' }] });
  await c.agentHeartbeat('sess', { session_id: 'thread-2' });
  const j = await ask(p, { mode: 'manual', target_agent_id: 'sess', target_session_id: 'thread-2' });
  assert.equal(j.status, 'assigned');
  assert.equal(await c.next(p, 'sess', 'sess', 1, 'thread-1'), null);
  assert.equal(await c.next(p, 'sess', 'sess', 1, null), null);
  assert.equal((await c.next(p, 'sess', 'sess', 1, 'thread-2')).job.id, j.id);
  const dead = await ask(p, { mode: 'manual', target_agent_id: 'sess', target_session_id: 'thread-9' });
  assert.equal(dead.blocked.code, 'SESSION_UNAVAILABLE');
});

test('writer check, idempotent redelivery, single claim under concurrency', async () => {
  const p = await deck();
  await reg('w1'); await reg('w2');
  const j = await ask(p, { mode: 'manual', target_agent_id: 'w1' });
  const first = await c.next(p, 'w1', 'w1', 1);
  const second = await c.next(p, 'w1', 'w1', 1);
  assert.equal(second.job.id, first.job.id, 'a lost response is redelivered, not doubled');
  assert.equal(second.redelivered, true);
  await assert.rejects(c.apply(p, { actor: agent('w2'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'hijack' } }] }), (e) => e.info.code === 'JOB_NOT_YOURS');
  await assert.rejects(c.updateJob(p, j.id, { agent_id: 'w2', status: 'completed' }), (e) => e.info.code === 'JOB_NOT_YOURS');
  await c.apply(p, { actor: agent('w1'), job_id: j.id, ops: [{ op: 'update_element', element_id: 't1', props: { text: 'Short' } }] });
  await c.updateJob(p, j.id, { agent_id: 'w1', status: 'completed', message: 'ok' });
  const w1 = await c.agent('w1');
  assert.match(w1.capabilities.verified.ppt_editing.evidence, new RegExp(j.id), 'completed work verifies ppt_editing');

  // two agents race for one legacy "any" job: exactly one wins
  const legacy = await c.createJob(p, { instruction: 'x', slide_id: 's1', element_ids: ['t2'] });
  assert.equal(legacy.routing.mode, 'any');
  const [r1, r2] = await Promise.all([c.next(p, 'w1', 'w1', 1), c.next(p, 'w2', 'w2', 1)]);
  assert.equal([r1, r2].filter(Boolean).length, 1);
  assert.equal([r1, r2].find(Boolean).job.id, legacy.id);
});

test('re-routing is a user action and only before a claim', async () => {
  const p = await deck();
  await reg('rr-a'); await reg('rr-b', { capabilities: ['ppt_editing', 'rr_only'] });
  const restore = later(120_000);
  await c.agentHeartbeat('rr-b', {});
  const j = await ask(p, { mode: 'manual', target_agent_id: 'rr-a' });
  assert.equal(j.status, 'blocked');
  await assert.rejects(c.routeJob(p, j.id, { routing: { mode: 'auto' }, actor: agent('rr-b') }), (e) => e.info.code === 'FORBIDDEN');
  await assert.rejects(c.routeJob(p, j.id, { routing: { mode: 'auto' } }), (e) => e.info.code === 'FORBIDDEN');
  const moved = await c.routeJob(p, j.id, { routing: { mode: 'auto', required_capabilities: ['rr_only'] }, actor: human });
  assert.equal(moved.status, 'assigned');
  assert.equal(moved.assignment.agent_id, 'rr-b');
  assert.deepEqual(moved.reroutes.map((r) => [r.from.mode, r.to.mode]), [['manual', 'auto']]);
  await c.next(p, 'rr-b', 'rr-b', 1);
  await assert.rejects(c.routeJob(p, j.id, { routing: { mode: 'auto' }, actor: human }), (e) => e.info.code === 'JOB_CLAIMED');
  // switching manual -> auto keeps the job's requirements (found in the live Studio run)
  await reg('rr-plain', { capabilities: ['ppt_editing'] });
  await reg('rr-designer', { capabilities: ['ppt_editing', 'visual_design'] });
  await c.agentHeartbeat('rr-plain', { state: 'listening' });
  const d = await ask(p, { mode: 'manual', target_agent_id: 'rr-plain', task_type: 'design' });
  assert.equal(d.blocked.code, 'MISSING_CAPABILITY');
  const da = await c.routeJob(p, d.id, { routing: { mode: 'auto' }, actor: human });
  assert.deepEqual(da.routing.required_capabilities, ['ppt_editing', 'visual_design']);
  assert.notEqual(da.assignment?.agent_id, 'rr-plain');
  restore();
});

// Lease behaviour with a controllable clock, directly on the store.
test('leases: expiry requeues untouched work, parks partial work, fails after 3 attempts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lease-'));
  let t = Date.parse('2026-12-08T00:00:00Z');
  const registry = new AgentRegistry({ now: () => t });
  const store = new Store(dir, { registry });
  const p = store.create({ id: 'lease', title: 'Lease' });
  p.apply({ actor: human, ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: { id: 'e', type: 'text', x: 0, y: 0, w: 100, h: 40, text: 'x' } }] });
  registry.register({ agent_id: 'crashy', capabilities: ['ppt_editing'] });
  const job = p.createJob({ instruction: 'x', slide_id: 's1', element_ids: ['e'], routing: { mode: 'manual', target_agent_id: 'crashy', lease_sec: 30 } });
  for (let attempt = 1; attempt <= 3; attempt++) {
    registry.touch('crashy', { state: 'listening' });
    const got = p.claimNext('crashy');
    assert.equal(got.job.id, job.id, `attempt ${attempt} claims`);
    t += 31_000; registry.touch('crashy', {});
    p.sweep();
  }
  assert.equal(job.status, 'failed');
  assert.equal(job.failure_reason, 'LEASE_EXPIRED');
  assert.equal(registry.get('crashy').health.timeouts, 3);
  assert.equal(registry.get('crashy').active_jobs.length, 0);

  // partial work is parked for the human, and the old holder loses the right to write
  const j2 = p.createJob({ instruction: 'y', slide_id: 's1', element_ids: ['e'], routing: { mode: 'auto', lease_sec: 30 } });
  registry.agents.get('crashy').health.consecutive_failures = 0;
  registry.touch('crashy', { state: 'listening' });
  assert.equal(p.claimNext('crashy').job.id, j2.id);
  p.apply({ actor: agent('crashy'), job_id: j2.id, ops: [{ op: 'update_element', element_id: 'e', props: { text: 'half' } }] });
  t += 31_000; p.sweep();
  assert.equal(j2.status, 'needs_input');
  assert.equal(j2.failure_reason, 'LEASE_EXPIRED_PARTIAL');
  assert.throws(() => p.apply({ actor: agent('crashy'), job_id: j2.id, ops: [{ op: 'update_element', element_id: 'e', props: { text: 'again' } }] }), (e) => e.code === 'JOB_CLOSED');

  // a live agent's activity renews its lease
  registry.touch('crashy', { state: 'listening' });
  const j3 = p.createJob({ instruction: 'z', slide_id: 's1', element_ids: ['e'], routing: { mode: 'manual', target_agent_id: 'crashy', lease_sec: 30 } });
  p.claimNext('crashy');
  t += 20_000; p.updateJob(j3.id, { status: 'running', agent_id: 'crashy' });
  t += 20_000; p.sweep();
  assert.equal(j3.status, 'running', 'renewed lease has not expired');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a job requeued after lease expiry refuses the old holder with LEASE_LOST', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lease2-'));
  let t = Date.parse('2026-12-08T00:00:00Z');
  const registry = new AgentRegistry({ now: () => t });
  const store = new Store(dir, { registry });
  const p = store.create({ id: 'lease2', title: 'L' });
  p.apply({ actor: human, ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: { id: 'e', type: 'text', x: 0, y: 0, w: 100, h: 40, text: 'x' } }] });
  registry.register({ agent_id: 'slow', capabilities: ['ppt_editing'] });
  registry.register({ agent_id: 'fast', capabilities: ['ppt_editing'] });
  const job = p.createJob({ instruction: 'x', slide_id: 's1', element_ids: ['e'], routing: { mode: 'auto', lease_sec: 30 } });
  const holder = job.assignment.agent_id;
  const other = holder === 'slow' ? 'fast' : 'slow';
  p.claimNext(holder);
  t += 31_000; registry.touch(other, { state: 'listening' }); p.sweep();
  assert.equal(job.status, 'assigned');
  p.claimNext(job.assignment.agent_id);
  if (job.lease.agent_id !== holder) {
    assert.throws(() => p.apply({ actor: agent(holder), job_id: job.id, ops: [{ op: 'update_element', element_id: 'e', props: { text: 'late' } }] }), (e) => e.code === 'LEASE_LOST');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
