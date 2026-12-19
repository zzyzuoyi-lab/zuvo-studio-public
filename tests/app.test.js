// 0.1 Beta local app (APP-002…006): launcher lifecycle, health/shutdown, Codex config
// editing, Skill install, Studio target, and a full Codex-identity MCP stdio round trip.
// Runs on any OS; the .bat wrappers themselves are tested on Windows by Codex (APP-007).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as L from '../src/app/launcher.js';
import * as cfg from '../src/app/codex-config.js';
import { doctor } from '../src/app/doctor.js';
import { installSkill, inspect, shippedVersion } from '../src/app/skill.js';
import { startServer, studioConfig } from '../src/server.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const readInfo = (home) => JSON.parse(fs.readFileSync(path.join(home, '.zppt', 'server.json'), 'utf8'));
const SKILL_V = shippedVersion();

test('doctor finds npm without invoking the Windows shell shim', async () => {
  const home = tmp('zppt-doctor-');
  const env = { ...process.env, CODEX_HOME: home, ZPPT_HOME: home, ZPPT_PORT: String(await freePort()) };
  try {
    if (process.platform === 'win32') {
      const tools = path.join(home, 'npm & 中文');
      const cli = path.join(tools, 'node_modules', 'npm', 'bin', 'npm-cli.js');
      fs.mkdirSync(path.dirname(cli), { recursive: true });
      fs.writeFileSync(path.join(tools, 'npm.cmd'), '@exit /b 99\r\n');
      fs.writeFileSync(cli, 'if (process.argv[2] !== "-v") process.exit(2); console.log("123.45.6");');
      for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
      env.PATH = tools;
    }
    const output = execFileSync(process.execPath, [
      '--throw-deprecation', path.join(L.REPO, 'bin', 'zppt.js'), 'doctor',
    ], { env, encoding: 'utf8' });
    assert.match(output, process.platform === 'win32' ? /^PASS +npm：v123\.45\.6$/m : /^PASS +npm：v\d+\./m);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
test('launcher: start, reuse, status, stop; data survives; path with spaces and Chinese', async () => {
  const home = path.join(tmp('zppt-app-'), '我的 演示');
  fs.mkdirSync(home, { recursive: true });
  const port = await freePort();
  const a = await L.start({ home, port, browser: false });
  assert.equal(a.ok, true, a.messages.join('\n'));
  assert.equal(a.reused, false);
  try {
    const h = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
    assert.equal(h.app, 'zuoyi-ppt');
    assert.equal(h.pid, a.pid);
    assert.equal(readInfo(home).instance, h.instance);
    // a second start reuses the same process
    const b = await L.start({ home, port, browser: false });
    assert.equal(b.ok, true); assert.equal(b.reused, true); assert.equal(b.pid, a.pid);
    // a project written through the API
    const { token } = readInfo(home);
    const r = await fetch(`http://127.0.0.1:${port}/api/projects`, { method: 'POST', headers: { 'x-zppt-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ id: 'keep', title: '保留' }) });
    assert.equal(r.status, 201);
    // shutdown needs the token
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/shutdown`, { method: 'POST' })).status, 401);
    const s = await L.status({ home, port });
    assert.equal(s.running, true);
  } finally {
    const st = await L.stop({ home, port });
    assert.equal(st.code, 'STOPPED', st.messages.join('\n'));
  }
  assert.equal(L.isAlive(a.pid), false);
  assert.equal(readInfo(home).pid, null);
  assert.equal((await L.probe(port, home)).state, 'free');
  // restart: same token, project still there
  const tokenBefore = readInfo(home).token;
  const c = await L.start({ home, port, browser: false });
  try {
    assert.equal(c.ok, true);
    assert.equal(readInfo(home).token, tokenBefore);
    const list = await (await fetch(`http://127.0.0.1:${port}/api/projects`, { headers: { 'x-zppt-token': tokenBefore } })).json();
    assert.ok(JSON.stringify(list).includes('keep'));
  } finally { await L.stop({ home, port }); }
  assert.equal((await L.stop({ home, port })).code, 'NOT_RUNNING');
});

test('launcher: port held by another program is reported, not touched', async () => {
  const home = tmp('zppt-app-');
  const other = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/plain' }); s.end('someone else'); });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const port = other.address().port;
  try {
    const r = await L.start({ home, port, browser: false });
    assert.equal(r.ok, false); assert.equal(r.code, 'PORT_IN_USE');
    assert.ok(other.listening, 'the other program keeps running');
    const s = await L.stop({ home, port });
    assert.equal(s.ok, true);
    assert.ok(other.listening);
  } finally { other.close(); }
});

test('launcher: another zuoyi-ppt checkout on the port is not reused or stopped', async () => {
  const homeA = tmp('zppt-a-'), homeB = tmp('zppt-b-');
  const port = await freePort();
  const a = await L.start({ home: homeA, port, browser: false });
  try {
    const b = await L.start({ home: homeB, port, browser: false });
    assert.equal(b.ok, false); assert.equal(b.code, 'OTHER_ZPPT');
    await L.stop({ home: homeB, port });
    assert.equal(L.isAlive(a.pid), true);
  } finally { await L.stop({ home: homeA, port }); }
});

test('launcher: a stale pid from a crashed run is cleared, never killed blindly', async () => {
  const home = tmp('zppt-app-');
  const port = await freePort();
  fs.mkdirSync(path.join(home, '.zppt'), { recursive: true });
  // pid of this test process: alive, but not a zuoyi-ppt server
  fs.writeFileSync(path.join(home, '.zppt', 'server.json'), JSON.stringify({ url: `http://127.0.0.1:${port}`, port, token: 'x'.repeat(24), pid: process.pid }));
  const s = await L.stop({ home, port });
  assert.equal(s.ok, true);
  assert.ok(s.messages.some((m) => m.includes(String(process.pid))));
  assert.equal(readInfo(home).pid, null);
  assert.equal(L.isAlive(process.pid), true);
});

test('launcher: dependency check and install marker', () => {
  const home = tmp('zppt-app-');
  assert.equal(L.depsStatus(home).ok, true);
  const m = L.writeInstallMarker(home);
  assert.match(m.lock_sha256, /^[0-9a-f]{64}$/);
  fs.writeFileSync(path.join(home, '.zppt', 'install.json'), JSON.stringify({ ...m, lock_sha256: '0'.repeat(64) }));
  const d = L.depsStatus(home);
  assert.equal(d.ok, false); assert.equal(d.stale, true);
});

test('codex config: add, keep others, detect same/different, replace with backup, refuse unsafe', () => {
  const codexHome = tmp('zppt-codex-');
  const env = { CODEX_HOME: codexHome };
  const file = path.join(codexHome, 'config.toml');
  const repo = path.join('C:', 'Users', '演示用户', 'zuoyi ppt');
  const args = { repo, home: repo, node: 'C:\\Program Files\\nodejs\\node.exe', skillVersion: SKILL_V, env };
  assert.equal(cfg.plan(args).status, 'missing-file');
  const original = 'model = "gpt-5"\r\n\r\n[mcp_servers.other]\r\ncommand = "npx"\r\nargs = ["-y", "x"]\r\n\r\n[mcp_servers.other.env]\r\nK = "V"\r\n';
  fs.writeFileSync(file, original);
  assert.equal(cfg.plan(args).status, 'absent');
  const r1 = cfg.apply(args);
  assert.equal(r1.action, 'added');
  assert.equal(fs.readFileSync(r1.backup, 'utf8'), original);
  const after = fs.readFileSync(file, 'utf8');
  assert.ok(after.startsWith(original.trimEnd()), 'existing content kept as is');
  assert.ok(!/[^\r]\n/.test(after), 'CRLF line endings preserved');
  assert.ok(after.includes('ZPPT_AGENT_ID = "codex"'));
  assert.ok(after.includes(JSON.stringify(path.join(repo, 'src', 'mcp.js'))));
  assert.equal(cfg.plan(args).status, 'same');
  assert.equal(cfg.apply(args).action, 'unchanged');
  // a different checkout: refused without replace, replaced with it; others untouched
  const other = { ...args, repo: path.join('D:', 'old', 'zuoyi-ppt') };
  const p = cfg.plan(other);
  assert.equal(p.status, 'different');
  assert.throws(() => cfg.apply(other), /different/);
  const r2 = cfg.apply({ ...other, replace: true });
  assert.equal(r2.action, 'replaced');
  const replaced = fs.readFileSync(file, 'utf8');
  assert.equal((replaced.match(/\[mcp_servers\.zuoyi-ppt\]/g) || []).length, 1);
  assert.ok(replaced.includes('[mcp_servers.other.env]\r\nK = "V"'));
  assert.equal(cfg.plan(other).status, 'same');
  // inline definition elsewhere: never edited automatically
  fs.writeFileSync(file, '[mcp_servers]\nzuoyi-ppt = { command = "node", args = ["x"] }\n');
  assert.equal(cfg.plan(args).status, 'unsafe');
  assert.throws(() => cfg.apply(args), /will not edit/);
  // a value that merely mentions zuoyi-ppt is fine
  fs.writeFileSync(file, '[mcp_servers.docs]\ncommand = "node"\nargs = ["F:/zuoyi-ppt.notes/x.js"]\n');
  assert.equal(cfg.plan(args).status, 'absent');
});

test('skill: installs to ~/.agents/skills, backs up a previous copy outside the scan folder', () => {
  const zhome = tmp('zppt-skill-');
  const dest = path.join(tmp('zppt-agents-'), 'skills', 'zuoyi-ppt');
  const backupRoot = path.join(zhome, '.zppt', 'skill-backups');
  const r1 = installSkill(dest, { target: 'codex', backupRoot });
  assert.equal(inspect(dest).version, SKILL_V);
  assert.equal(r1.previous, null);
  const r2 = installSkill(dest, { target: 'codex', backupRoot });
  assert.ok(r2.previous.moved_to.startsWith(backupRoot));
  assert.ok(fs.existsSync(path.join(r2.previous.moved_to, 'SKILL.md')));
  assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['zuoyi-ppt'], 'no second skill folder next to it');
  fs.rmSync(path.join(dest, '.zppt-skill.json'));
  assert.equal(inspect(dest).state, 'foreign');
  assert.throws(() => installSkill(dest, { backupRoot }), /not installed by zppt/);
});

test('studio target: Codex by default, picker with ZPPT_STUDIO_TARGET=any', async () => {
  assert.deepEqual(studioConfig({}), { target_agent_id: 'codex', target_name: 'Codex' });
  assert.deepEqual(studioConfig({ ZPPT_STUDIO_TARGET: 'any' }), { target_agent_id: null, target_name: null });
  const home = tmp('zppt-st-');
  const srv = await startServer({ port: 0, home, writeInfo: false });
  try {
    const h = { 'x-zppt-token': srv.token, 'content-type': 'application/json' };
    await fetch(`${srv.info.url}/api/projects`, { method: 'POST', headers: h, body: JSON.stringify({ id: 'p', title: 'p' }) });
    const snap = await (await fetch(`${srv.info.url}/api/projects/p`, { headers: h })).json();
    assert.equal(snap.studio.target_agent_id, 'codex');
    assert.equal(snap.studio.target_name, 'Codex');
    assert.ok(snap.studio.attachments.limits.file_bytes > 0);
  } finally { await srv.close(); }
});

test('Codex over MCP stdio: offline job waits, connects, claims, scoped edit, export, survives a server restart', async () => {
  const home = tmp('zppt-mcp-');
  const port = await freePort();
  const st = await L.start({ home, port, browser: false });
  assert.equal(st.ok, true, st.messages.join('\n'));
  let mcp = null;
  try {
    const { token } = readInfo(home);
    const H = { 'x-zppt-token': token, 'content-type': 'application/json', 'x-zppt-client': 'studio' };
    const api = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${port}/api${p}`, { method: m, headers: H, body: b && JSON.stringify(b) }); return r.json(); };
    await api('POST', '/projects', { id: 'beta', title: 'Beta' });
    await api('POST', '/projects/beta/ops', { actor: { kind: 'human', id: 'studio' }, ops: [
      { op: 'add_slide', slide_id: 's1' },
      { op: 'add_element', slide_id: 's1', element: { id: 'title', type: 'text', x: 60, y: 60, w: 800, h: 80, text: '标题' } },
      { op: 'add_element', slide_id: 's1', element: { id: 'body', type: 'text', x: 60, y: 200, w: 800, h: 80, text: '正文' } },
    ] });
    // Studio sends to Codex before Codex has ever connected: the job waits, nobody else gets it
    const job = await api('POST', '/projects/beta/jobs', { instruction: '正文改成三点', slide_id: 's1', element_ids: ['body'], routing: { mode: 'manual', target_agent_id: 'codex' } });
    assert.equal(job.status, 'blocked');
    assert.equal(job.blocked.code, 'TARGET_UNKNOWN');

    const before = (await doctor({ home, port })).checks.find((c) => c.label === 'Codex 实际连接');
    assert.equal(before.status, 'WARN');
    assert.match(before.detail, /还没见过 Codex/);

    // Codex starts the MCP server exactly as config.toml says (env from desiredBlock)
    const block = cfg.desiredBlock({ repo: L.REPO, home, skillVersion: SKILL_V });
    const env = Object.fromEntries([...block.matchAll(/^(ZPPT_[A-Z_]+) = (".*")$/gm)].map((m) => [m[1], JSON.parse(m[2])]));
    assert.equal(env.ZPPT_AGENT_ID, 'codex');
    mcp = new Client({ name: 'codex-sim', version: '0' });
    await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(L.REPO, 'src', 'mcp.js')], env: { ...process.env, ...env, ZPPT_PORT: String(port) }, stderr: 'ignore' }));
    const call = async (name, args = {}) => { const r = await mcp.callTool({ name, arguments: args }); const v = JSON.parse(r.content[0].text); return r.isError ? { error: v.error } : v; };

    const got = await call('zppt_wait_for_instruction', { project: 'beta', timeout_sec: 10 });
    assert.equal(got.job.id, job.id);
    assert.equal(got.job.status, 'claimed');
    assert.equal(got.job.claimed_by, 'codex');
    const out = await call('zppt_apply_ops', { project: 'beta', job_id: job.id, ops: [{ op: 'update_element', element_id: 'title', props: { text: 'x' } }] });
    assert.equal(out.error.code, 'SCOPE_VIOLATION');
    const ok = await call('zppt_apply_ops', { project: 'beta', job_id: job.id, ops: [{ op: 'update_element', element_id: 'body', props: { text: '一\n二\n三' } }] });
    assert.ok(ok.revision > 0);
    const done = await call('zppt_update_job', { project: 'beta', job_id: job.id, status: 'completed', message: '正文已改成三点' });
    assert.equal(done.status, 'completed');

    const snap = await api('GET', '/projects/beta');
    const j = snap.jobs.find((x) => x.id === job.id);
    assert.deepEqual(j.revisions, [ok.revision]);
    assert.equal(snap.deck.slides[0].elements.find((e) => e.id === 'title').text, '标题');
    const codex = (await api('GET', '/agents')).agents.find((a) => a.agent_id === 'codex');
    assert.ok(codex.tools_observed.includes('mcp'));
    assert.ok(codex.capabilities.verified.ppt_editing);
    assert.equal(codex.skills[0].status, 'current');
    const connected = (await doctor({ home, port })).checks.find((c) => c.label === 'Codex 实际连接');
    assert.equal(connected.status, 'PASS');
    assert.ok(connected.detail.includes('用过的入口：mcp'));
    assert.ok(connected.detail.includes(`Skill ${SKILL_V}`));

    const ex = await call('zppt_export_pptx', { project: 'beta' });
    const file = ex.path || ex.file;
    assert.ok(file && fs.existsSync(file), JSON.stringify(ex));
    assert.equal(fs.readFileSync(file).subarray(0, 2).toString(), 'PK');

    // stop and start the server: the same MCP process keeps working, data is intact
    await L.stop({ home, port });
    const down = await call('zppt_get_deck', { project: 'beta', brief: true });
    assert.equal(down.error.code, 'SERVER_UNAVAILABLE');
    const again = await L.start({ home, port, browser: false });
    assert.equal(again.ok, true);
    const deck = await call('zppt_get_deck', { project: 'beta', brief: true });
    assert.equal(deck.revision, snap.deck.revision);
    const job2 = await api('POST', '/projects/beta/jobs', { instruction: '标题加粗', slide_id: 's1', element_ids: ['title'], routing: { mode: 'manual', target_agent_id: 'codex' } });
    const got2 = await call('zppt_wait_for_instruction', { project: 'beta', timeout_sec: 10 });
    assert.equal(got2.job.id, job2.id);
    assert.equal((await api('GET', '/projects/beta')).jobs.find((x) => x.id === job.id).status, 'completed');
  } finally {
    await mcp?.close();
    await L.stop({ home, port });
  }
});
