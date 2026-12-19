// APP-024: DeepSeek Harness adapter. Contract tests against the official DSH interface
// (deepseek-ai/deepseek-harness, mcp-manager server row + mcp-client stdio rules). These
// simulate DSH's side; they do not run DSH itself (see WORK_LOG: real connection unverified).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as L from '../src/app/launcher.js';
import * as dsh from '../src/app/dsh-config.js';
import { shippedVersion } from '../src/app/skill.js';
import { studioConfig } from '../src/server.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const V = shippedVersion();
// the row's env as DSH reads it (double-quoted YAML scalars are JSON strings)
const rowEnv = (block) => Object.fromEntries([...block.matchAll(/^ {10}(ZPPT_[A-Z_]+): (".*")$/gm)].map((m) => [m[1], JSON.parse(m[2])]));

test('DSH patch: official row shape, created, appended, idempotent, replaced only on request, CRLF kept', () => {
  const home = tmp('zppt-dsh-');
  const env = { DSH_HOME: path.join(home, '.dsh') };
  try {
    const block = dsh.desiredBlock({ repo: '/r', home: '/h', node: '/usr/bin/node', skillVersion: V });
    assert.match(block, /^- insert:$/m);
    assert.match(block, /^ {6}name: '@deepseek-ai\/dsh-mcp-manager\/server'$/m);
    assert.match(block, /^ {8}serverName: zuoyi_ppt$/m);
    assert.match(block, /^ {8}transport: stdio$/m);
    assert.deepEqual(JSON.parse(block.match(/^ {8}args: (.+)$/m)[1]), [path.join('/r', 'src', 'mcp.js')]);
    assert.ok(/^[A-Za-z0-9_-]{1,32}$/.test(dsh.SERVER_NAME), 'serverName rule from the manager catalog');
    assert.equal(rowEnv(block).ZPPT_AGENT_ID, 'deepseek-harness');
    assert.ok(!Object.keys(rowEnv(block)).some((k) => /KEY|PASSWORD|SECRET|TOKEN/i.test(k)), 'no secret is passed through the row');

    // missing file → created
    const a = dsh.apply({ repo: '/r', home: '/h', node: '/usr/bin/node', skillVersion: V, env });
    assert.equal(a.action, 'created');
    assert.equal(dsh.plan({ repo: '/r', home: '/h', node: '/usr/bin/node', skillVersion: V, env }).status, 'same');
    // an existing user patch list (CRLF) → our block appended, theirs untouched
    const file = dsh.dshPatchPath(env);
    const theirs = '# my patches\r\n- id: mcp-server-github\r\n  disabled: true\r\n';
    fs.writeFileSync(file, theirs);
    const b = dsh.apply({ repo: '/r', home: '/h', node: '/usr/bin/node', skillVersion: V, env });
    assert.equal(b.action, 'added');
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.startsWith(theirs.trimEnd()));
    assert.ok(!/[^\r]\n/.test(text), 'CRLF kept everywhere');
    assert.equal(fs.readFileSync(b.backup, 'utf8'), theirs);
    // same again → unchanged; other checkout → different, refused unless replace
    assert.equal(dsh.apply({ repo: '/r', home: '/h', node: '/usr/bin/node', skillVersion: V, env }).action, 'unchanged');
    assert.throws(() => dsh.apply({ repo: '/other', home: '/h', node: '/usr/bin/node', skillVersion: V, env }), /different/);
    const c = dsh.apply({ repo: '/other', home: '/h', node: '/usr/bin/node', skillVersion: V, env, replace: true });
    assert.equal(c.action, 'replaced');
    const after = fs.readFileSync(file, 'utf8');
    assert.equal((after.match(/# >>> zuoyi-ppt/g) || []).length, 1);
    assert.deepEqual(JSON.parse(after.match(/^ {8}args: (.+)$/m)[1]), [path.join('/other', 'src', 'mcp.js')]);
    assert.ok(after.includes('- id: mcp-server-github'));
    assert.deepEqual(studioConfig({ ZPPT_STUDIO_TARGET: 'deepseek-harness' }), { target_agent_id: 'deepseek-harness', target_name: 'DeepSeek Harness' });
    // per-profile layer
    assert.match(dsh.dshPatchPath(env, 'work'), /profiles[\\/]work[\\/]cordis\.patch\.yml$/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('DSH patch: refuses files it cannot append to safely', () => {
  const home = tmp('zppt-dsh-');
  const env = { DSH_HOME: home };
  const file = dsh.dshPatchPath(env);
  const opts = { repo: '/r', home: '/h', node: 'node', skillVersion: V, env };
  try {
    for (const [content, why] of [
      ['plugins:\n  - foo\n', /not a top-level "- " patch item/],
      ['- insert:\n    - id: zuoyi-ppt-mcp\n      name: x\n', /zuoyi-ppt-mcp/],
      ['- id: mcp\n  config:\n    servers:\n      zuoyi_ppt:\n        transport: stdio\n', /zuoyi_ppt/],
    ]) {
      fs.writeFileSync(file, content);
      const p = dsh.plan(opts);
      assert.equal(p.status, 'unsafe', content);
      assert.match(p.reasons.join(' '), why);
      assert.throws(() => dsh.apply(opts), /will not edit automatically/);
      assert.equal(fs.readFileSync(file, 'utf8'), content, 'file untouched');
    }
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('DSH child over MCP stdio: scrubbed env, valid tool names, own identity, routing and scope enforced', async () => {
  const home = tmp('zppt-dshrun-');
  const port = await freePort();
  const st = await L.start({ home, port, browser: false });
  assert.equal(st.ok, true, st.messages.join('\n'));
  let mcp = null;
  try {
    const { token } = JSON.parse(fs.readFileSync(path.join(home, '.zppt', 'server.json'), 'utf8'));
    const H = { 'x-zppt-token': token, 'content-type': 'application/json', 'x-zppt-client': 'studio' };
    const api = async (m, p, b) => (await fetch(`http://127.0.0.1:${port}/api${p}`, { method: m, headers: H, body: b && JSON.stringify(b) })).json();
    await api('POST', '/projects', { id: 'ds', title: 'DS' });
    await api('POST', '/projects/ds/ops', { actor: { kind: 'human', id: 'studio' }, ops: [
      { op: 'add_slide', slide_id: 's1' },
      { op: 'add_element', slide_id: 's1', element: { id: 'title', type: 'text', x: 60, y: 60, w: 800, h: 80, text: '标题' } },
      { op: 'add_element', slide_id: 's1', element: { id: 'body', type: 'text', x: 60, y: 200, w: 800, h: 80, text: '正文' } },
    ] });

    // DSH launches the child with a scrubbed environment plus the row's env
    const block = dsh.desiredBlock({ repo: L.REPO, home, skillVersion: V });
    const parent = { ...process.env, OPENAI_API_KEY: 'sk-should-not-pass', ZPPT_TOKEN: 'nope', DSH_INTERNAL: '1' };
    delete parent.ZPPT_PORT; delete parent.ZPPT_HOME; // DSH knows neither: the child finds the server through the row's ZPPT_HOME
    const childEnv = dsh.dshChildEnv(parent, rowEnv(block));
    assert.equal(childEnv.OPENAI_API_KEY, undefined);
    assert.equal(childEnv.DSH_INTERNAL, undefined);
    mcp = new Client({ name: 'dsh-sim', version: '0' });
    await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(L.REPO, 'src', 'mcp.js')], env: childEnv, stderr: 'ignore' }));
    const call = async (name, args = {}) => { const r = await mcp.callTool({ name, arguments: args }); const v = JSON.parse(r.content[0].text); return r.isError ? { error: v.error } : v; };

    // every tool keeps its exact name inside DSH (no lossy normalisation, no hash suffix)
    const { tools } = await mcp.listTools();
    assert.ok(tools.length > 20);
    for (const t of tools) assert.match(dsh.publicToolName(t.name), dsh.FUNCTION_NAME, t.name);

    // a job routed to Codex is never handed to DSH
    const forCodex = await api('POST', '/projects/ds/jobs', { instruction: '标题加粗', slide_id: 's1', element_ids: ['title'], routing: { mode: 'manual', target_agent_id: 'codex' } });
    const none = await call('zppt_wait_for_instruction', { project: 'ds', timeout_sec: 1 });
    assert.ok(!none.job || none.job.id !== forCodex.id);
    // a job routed to DSH reaches it, under its own identity
    const job = await api('POST', '/projects/ds/jobs', { instruction: '正文改成三点', slide_id: 's1', element_ids: ['body'], routing: { mode: 'manual', target_agent_id: 'deepseek-harness' } });
    const got = await call('zppt_wait_for_instruction', { project: 'ds', timeout_sec: 10 });
    assert.equal(got.job.id, job.id);
    assert.equal(got.job.claimed_by, 'deepseek-harness');
    const out = await call('zppt_apply_ops', { project: 'ds', job_id: job.id, ops: [{ op: 'update_element', element_id: 'title', props: { text: 'x' } }] });
    assert.equal(out.error.code, 'SCOPE_VIOLATION');
    const ok = await call('zppt_apply_ops', { project: 'ds', job_id: job.id, ops: [{ op: 'update_element', element_id: 'body', props: { text: '一\n二\n三' } }] });
    assert.ok(ok.revision > 0);
    assert.equal((await call('zppt_update_job', { project: 'ds', job_id: job.id, status: 'completed', message: '正文已改成三点' })).status, 'completed');

    const agent = (await api('GET', '/agents')).agents.find((a) => a.agent_id === 'deepseek-harness');
    assert.equal(agent.name, 'DeepSeek Harness');
    assert.equal(agent.client?.kind, 'deepseek-harness');
    assert.ok(agent.tools_observed.includes('mcp'));
    const snap = await api('GET', '/projects/ds');
    assert.deepEqual(snap.jobs.find((x) => x.id === job.id).revisions, [ok.revision]);
    assert.equal(snap.deck.slides[0].elements.find((e) => e.id === 'title').text, '标题');
    assert.equal(snap.jobs.find((x) => x.id === forCodex.id).claimed_by ?? null, null, 'the Codex job stays unclaimed');
  } finally {
    await mcp?.close();
    await L.stop({ home, port });
    fs.rmSync(home, { recursive: true, force: true });
  }
});
