// Local app lifecycle for the Windows double-click entry points (0.1 Beta, APP-002/003/006).
//
//   start   reuse this install's running server, or start one in the background, wait for
//           /api/health, then open the Studio in the default browser.
//   stop    graceful /api/shutdown for this install's server; a forced stop only for a
//           process proven to be this checkout's src/server.js. Never kills by port.
//   status  what is running and where the data lives.
//
// Builtins only: start/stop must work even before `npm install`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defaultHome, serverInfoPath, homeId } from '../config.js';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SERVER_JS = path.join(REPO, 'src', 'server.js');
const DEPS = ['@modelcontextprotocol/sdk', 'jszip', 'pptxgenjs', 'zod'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function paths(home = defaultHome()) {
  const state = path.join(home, '.zppt');
  return { home, projects: path.join(home, 'projects'), state, logs: path.join(state, 'logs'), info: serverInfoPath(home), install: path.join(state, 'install.json') };
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const lockHash = () => { try { return crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, 'package-lock.json'))).digest('hex'); } catch { return null; } };

// Dependencies: present, and installed from the current package-lock.json.
export function depsStatus(home = defaultHome()) {
  const missing = DEPS.filter((d) => !fs.existsSync(path.join(REPO, 'node_modules', ...d.split('/'), 'package.json')));
  const marker = readJson(paths(home).install);
  const lock = lockHash();
  const stale = !missing.length && marker?.lock_sha256 && lock && marker.lock_sha256 !== lock;
  return { ok: !missing.length && !stale, missing, stale: !!stale, marker };
}
export function writeInstallMarker(home = defaultHome()) {
  const p = paths(home);
  fs.mkdirSync(p.state, { recursive: true });
  const m = { lock_sha256: lockHash(), node: process.versions.node, at: new Date().toISOString() };
  fs.writeFileSync(p.install, JSON.stringify(m, null, 1));
  return m;
}

// What answers on the port? free | ours | other-zppt | occupied (+ health when known)
export async function probe(port, home = defaultHome(), { timeoutMs = 1500 } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: ac.signal });
    let body = null; try { body = await res.json(); } catch { /* not JSON */ }
    if (res.ok && body?.app === 'zuoyi-ppt') return { state: body.home_id === homeId(home) ? 'ours' : 'other-zppt', health: body };
    // A zuoyi-ppt build from before 0.1 Beta answers /api/health only with the token.
    if (res.status === 401 && body?.error?.code === 'UNAUTHORIZED') {
      const info = readJson(paths(home).info);
      if (info?.token && info.port === port) {
        try {
          const r2 = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { 'x-zppt-token': info.token } });
          if (r2.ok) return { state: 'ours', legacy: true, health: { pid: info.pid, app: 'zuoyi-ppt', version: 'pre-0.1' } };
        } catch { /* fall through */ }
      }
      return { state: 'other-zppt', health: null, legacy: true };
    }
    return { state: 'occupied', status: res.status };
  } catch (e) {
    const code = e.cause?.code || e.code;
    if (code === 'ECONNREFUSED') return { state: 'free' };
    return { state: 'occupied', error: e.name === 'AbortError' ? 'no answer within 1.5 s' : (code || e.message) };
  } finally { clearTimeout(t); }
}

export function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Command line of a process, to prove it is this checkout's server before a forced stop.
export function commandLine(pid) {
  try {
    if (process.platform === 'win32') {
      return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim();
    }
    if (process.platform === 'linux') return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' ').trim();
    return execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch { return null; }
}
export function isOurServerProcess(pid) {
  const cl = commandLine(pid);
  if (!cl) return false;
  const norm = (s) => (process.platform === 'win32' ? s.toLowerCase() : s).replace(/\\/g, '/');
  return norm(cl).includes(norm(SERVER_JS));
}

// Who holds the port (Windows: netstat), for the error message only. Never used to kill.
export function portOwner(port) {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('netstat.exe', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
      const line = out.split(/\r?\n/).find((l) => new RegExp(`:${port}\\s+\\S+\\s+LISTENING`, 'i').test(l));
      const pid = line ? Number(line.trim().split(/\s+/).pop()) : null;
      if (!pid) return null;
      let name = null;
      try { name = execFileSync('tasklist.exe', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).split(',')[0].replace(/"/g, '').trim() || null; } catch { /* ignore */ }
      return { pid, name };
    }
  } catch { /* ignore */ }
  return null;
}

// Clear a pid left by a server that died without shutting down, so it is not mistaken
// for a running one later. Keeps the token, so Studio tabs and agents reconnect.
function clearStalePid(home, note) {
  const p = paths(home);
  const info = readJson(p.info);
  if (!info?.pid) return null;
  if (isAlive(info.pid) && isOurServerProcess(info.pid)) return null;
  fs.writeFileSync(p.info, JSON.stringify({ ...info, pid: null, stale_cleared_at: new Date().toISOString() }, null, 1), { mode: 0o600 });
  note(`上次运行（pid ${info.pid}）没有正常停止，已清理旧记录。`);
  return info.pid;
}

function openLog(home) {
  const { logs } = paths(home);
  fs.mkdirSync(logs, { recursive: true });
  const old = fs.readdirSync(logs).filter((f) => /^server-.*\.log$/.test(f)).sort();
  for (const f of old.slice(0, Math.max(0, old.length - 9))) { try { fs.rmSync(path.join(logs, f)); } catch { /* in use */ } }
  const file = path.join(logs, `server-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}.log`);
  return { file, fd: fs.openSync(file, 'a') };
}
const tail = (file, n = 15) => { try { return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(-n).join('\n'); } catch { return ''; } };

export function openBrowser(url) {
  const opts = { detached: true, stdio: 'ignore', windowsHide: true };
  let child;
  if (process.platform === 'win32') child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], opts);
  else if (process.platform === 'darwin') child = spawn('open', [url], opts);
  else child = spawn('xdg-open', [url], opts);
  child.on('error', () => { /* no browser: the URL is printed anyway */ });
  child.unref();
}

const studioUrl = (port) => `http://127.0.0.1:${port}/`;

// Start (or reuse) the server. Returns {ok, code?, reused?, url, pid, log, messages}.
export async function start({ home = defaultHome(), port = Number(process.env.ZPPT_PORT || 4317), browser = true, waitMs = 30000, say = () => {} } = {}) {
  const msgs = [];
  const note = (m) => { msgs.push(m); say(m); };
  const url = studioUrl(port);
  const deps = depsStatus(home);
  if (!deps.ok) {
    note(deps.missing.length ? `还没有安装依赖（缺少 ${deps.missing.join('、')}）。请先双击 Install-Zuoyi-PPT.bat。` : 'package-lock.json 已更新，依赖需要重新安装。请先停止服务，再双击 Install-Zuoyi-PPT.bat。');
    return { ok: false, code: 'DEPS_MISSING', messages: msgs };
  }
  const before = await probe(port, home);
  if (before.state === 'ours') {
    note(`zuoyi-ppt 已经在运行（pid ${before.health.pid}），直接打开 Studio：${url}`);
    if (before.legacy) note('正在运行的是更新前的版本。想用新版本：先双击 Stop-Zuoyi-PPT.bat，再双击 Start-Zuoyi-PPT.bat。');
    if (browser) openBrowser(url);
    return { ok: true, reused: true, url, pid: before.health.pid, messages: msgs };
  }
  if (before.state === 'other-zppt') {
    note(`端口 ${port} 上运行的是另一份 zuoyi-ppt（不是 ${home} 这一份）${before.health?.pid ? `，pid ${before.health.pid}` : ''}。没有启动第二份，也没有停止它。请先关掉那一份，或在那一份的目录里双击 Stop-Zuoyi-PPT.bat。`);
    return { ok: false, code: 'OTHER_ZPPT', messages: msgs };
  }
  if (before.state === 'occupied') {
    const owner = portOwner(port);
    note(`端口 ${port} 被其他程序占用${owner ? `（${owner.name || '未知程序'}，pid ${owner.pid}）` : ''}${before.error ? `：${before.error}` : ''}。zuoyi-ppt 没有启动，也没有动那个程序。请关闭占用端口的程序后再试；排查：在命令提示符运行 netstat -ano | findstr :${port}`);
    return { ok: false, code: 'PORT_IN_USE', messages: msgs };
  }
  clearStalePid(home, note);
  fs.mkdirSync(paths(home).projects, { recursive: true });
  const log = openLog(home);
  const child = spawn(process.execPath, [SERVER_JS], {
    cwd: REPO, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd],
    env: { ...process.env, ZPPT_HOME: home, ZPPT_PORT: String(port), ZPPT_LAUNCHED_BY: 'launcher' },
  });
  fs.closeSync(log.fd);
  let exited = null;
  child.on('exit', (code, sig) => { exited = { code, sig }; });
  child.on('error', (e) => { exited = { error: e.message }; });
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    if (exited) break;
    const p = await probe(port, home, { timeoutMs: 1000 });
    if (p.state === 'ours' && p.health.pid === child.pid) {
      child.unref();
      note(`zuoyi-ppt 已启动（pid ${child.pid}）：${url}`);
      note(`日志：${log.file}`);
      if (browser) openBrowser(url);
      return { ok: true, reused: false, url, pid: child.pid, log: log.file, messages: msgs };
    }
    await sleep(300);
  }
  if (!exited) { try { child.kill(); } catch { /* gone */ } }
  child.unref();
  note(`zuoyi-ppt 没能启动${exited ? '（进程已退出）' : `（${Math.round(waitMs / 1000)} 秒内没有通过健康检查，已停止这次启动的进程）`}。日志：${log.file}`);
  const t = tail(log.file);
  if (t) note(`日志末尾：\n${t}`);
  return { ok: false, code: 'START_FAILED', log: log.file, messages: msgs };
}

// Stop this install's server. Returns {ok, code, messages}.
export async function stop({ home = defaultHome(), port = null, waitMs = 10000, say = () => {} } = {}) {
  const msgs = [];
  const note = (m) => { msgs.push(m); say(m); };
  const p = paths(home);
  const info = readJson(p.info);
  port ||= info?.port || Number(process.env.ZPPT_PORT || 4317);
  const now = await probe(port, home);
  let pid = now.state === 'ours' ? now.health.pid : info?.pid;
  if (now.state === 'ours' && info?.token) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/shutdown`, { method: 'POST', headers: { 'x-zppt-token': info.token } });
      if (r.ok || r.status === 202) {
        const deadline = Date.now() + waitMs;
        while (Date.now() < deadline && (isAlive(pid) || (await probe(port, home, { timeoutMs: 800 })).state === 'ours')) await sleep(200);
        if (!isAlive(pid)) { note(`zuoyi-ppt 已停止（pid ${pid}）。项目都保存在 ${p.projects}`); return { ok: true, code: 'STOPPED', messages: msgs }; }
      } else note(`服务没有接受停止请求（HTTP ${r.status}）。`);
    } catch (e) { note(`停止请求失败：${e.message}`); }
  } else if (now.state === 'other-zppt' || now.state === 'occupied') {
    note(`端口 ${port} 上不是这一份 zuoyi-ppt，没有动它。`);
  }
  if (pid && isAlive(pid)) {
    if (isOurServerProcess(pid)) {
      try { process.kill(pid); } catch (e) { note(`无法结束 pid ${pid}：${e.message}`); return { ok: false, code: 'KILL_FAILED', messages: msgs }; }
      await sleep(500);
      note(`zuoyi-ppt（pid ${pid}）没有响应正常停止，已强制结束。已保存的修改不受影响（每次修改都是立即写盘的）。`);
      clearStalePid(home, () => {});
      return { ok: true, code: 'FORCED', messages: msgs };
    }
    note(`记录里的 pid ${pid} 现在不是 zuoyi-ppt 的服务进程，没有动它。`);
  }
  if (clearStalePid(home, note) === null && !msgs.length) note('zuoyi-ppt 没有在运行。');
  return { ok: true, code: 'NOT_RUNNING', messages: msgs };
}

export async function status({ home = defaultHome(), port = null } = {}) {
  const p = paths(home);
  const info = readJson(p.info);
  port ||= info?.port || Number(process.env.ZPPT_PORT || 4317);
  const pr = await probe(port, home);
  return { running: pr.state === 'ours', port_state: pr.state, pid: pr.health?.pid || null, url: studioUrl(port), version: pr.health?.version || null, home: p.home, projects: p.projects, logs: p.logs, info_file: p.info, deps: depsStatus(home) };
}

// Writable data directories (APP-006).
export function checkWritable(home = defaultHome()) {
  const p = paths(home);
  return [p.projects, p.state, p.logs].map((dir) => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, `.zppt-write-test-${process.pid}`);
      fs.writeFileSync(f, 'ok'); fs.rmSync(f);
      return { dir, ok: true };
    } catch (e) { return { dir, ok: false, error: e.code || e.message }; }
  });
}

export const platformInfo = () => ({ platform: process.platform, release: os.release(), version: typeof os.version === 'function' ? os.version() : null, arch: process.arch, node: process.versions.node });
