// zppt doctor: one line per check, PASS / WARN / FAIL, each with the next step.
// "Configured" is never reported as "connected": Codex counts as connected only when the
// server has seen it through MCP (registry heartbeat / completed work). Builtins only.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { defaultHome } from '../config.js';
import { REPO, probe, depsStatus, checkWritable, paths, platformInfo } from './launcher.js';
import * as codexCfg from './codex-config.js';
import { TARGETS, inspect, shippedVersion } from './skill.js';
import { schemeRegistered } from './codex-wake.js';

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  return r.status === 0 ? (r.stdout || '').trim() : null;
};
const windows = process.platform === 'win32';
const windowsPath = () => (process.env.PATH || '').split(path.delimiter)
  .map((dir) => dir.replace(/^"(.*)"$/, '$1'))
  .filter((dir) => path.isAbsolute(dir));
const npmVersion = () => {
  if (!windows) return run('npm', ['-v']);
  // Locate npm.cmd's companion script without running the shell shim or
  // decoding a Windows console tool's output as UTF-8.
  const cli = windowsPath().filter((dir) => fs.existsSync(path.join(dir, 'npm.cmd')))
    .map((dir) => path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
    .find((file) => fs.existsSync(file));
  return cli ? run(process.execPath, [cli, '-v']) : null;
};
const codexPath = () => windows ? windowsPath()
  .flatMap((dir) => ['codex.exe', 'codex.cmd', 'codex.bat'].map((name) => path.join(dir, name)))
  .find((file) => fs.existsSync(file)) : run('which', ['codex']);
const ago = (ms) => (ms < 90e3 ? `${Math.round(ms / 1000)} 秒前` : ms < 3600e3 ? `${Math.round(ms / 60000)} 分钟前` : `${Math.round(ms / 3600e3)} 小时前`);

export async function doctor({ home = defaultHome(), port = null, agentId = 'codex' } = {}) {
  const checks = [];
  const add = (status, label, detail = '', fix = '') => checks.push({ status, label, detail, fix });
  const p = paths(home);
  const info = (() => { try { return JSON.parse(fs.readFileSync(p.info, 'utf8')); } catch { return null; } })();
  port ||= info?.port || Number(process.env.ZPPT_PORT || 4317);
  const skillV = shippedVersion();

  const pi = platformInfo();
  if (pi.platform === 'win32') add('PASS', 'Windows', `${pi.version || ''} ${pi.release} ${pi.arch}`.trim());
  else add('WARN', '操作系统', `${pi.platform} ${pi.release}：不是 Windows（开发环境可以忽略）`);

  const major = Number(pi.node.split('.')[0]);
  add(major >= 20 ? 'PASS' : 'FAIL', 'Node.js', `v${pi.node}`, major >= 20 ? '' : '安装 Node.js 20 或更新版本：https://nodejs.org/');

  const npmV = npmVersion();
  add(npmV ? 'PASS' : 'FAIL', 'npm', npmV ? `v${npmV}` : '找不到 npm', npmV ? '' : '重新安装 Node.js（自带 npm）');

  const deps = depsStatus(home);
  if (deps.ok) add('PASS', '项目依赖', deps.marker ? `按 package-lock.json 安装于 ${deps.marker.at?.slice(0, 10)}` : '已安装');
  else add('FAIL', '项目依赖', deps.missing.length ? `缺少 ${deps.missing.join('、')}` : 'package-lock.json 已变，依赖需要重装', '双击 Install-Zuoyi-PPT.bat');

  for (const w of checkWritable(home)) add(w.ok ? 'PASS' : 'FAIL', '目录可写', `${w.dir}${w.ok ? '' : `：${w.error}`}`, w.ok ? '' : '换一个有写权限的目录，或设置 ZPPT_HOME');

  const pr = await probe(port, home);
  let agents = null;
  if (pr.state === 'ours') {
    add('PASS', 'zuoyi-ppt 服务', `http://127.0.0.1:${port} · pid ${pr.health.pid} · 版本 ${pr.health.version}`);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/agents`, { headers: { 'x-zppt-token': info?.token || '' } });
      if (r.ok) { agents = (await r.json()).agents; add('PASS', '访问令牌', '.zppt/server.json 与服务一致'); }
      else add('FAIL', '访问令牌', `HTTP ${r.status}`, '停止后重新启动服务（Stop，再 Start）');
    } catch (e) { add('FAIL', '访问令牌', e.message); }
  } else if (pr.state === 'free') add('WARN', 'zuoyi-ppt 服务', `没有在运行（端口 ${port} 空闲）`, '双击 Start-Zuoyi-PPT.bat');
  else if (pr.state === 'other-zppt') add('FAIL', 'zuoyi-ppt 服务', `端口 ${port} 上是另一份 zuoyi-ppt`, '先停止那一份');
  else add('FAIL', 'zuoyi-ppt 服务', `端口 ${port} 被其他程序占用${pr.error ? `（${pr.error}）` : ''}`, `关闭占用端口的程序；排查：netstat -ano | findstr :${port}`);

  // Codex: installed, configured, Skill, actually connected
  const cx = codexPath();
  const cxHome = codexCfg.codexHome();
  if (cx) add('PASS', 'Codex 命令行', cx.split(/\r?\n/)[0]);
  else if (fs.existsSync(cxHome)) add('PASS', 'Codex', `找到配置目录 ${cxHome}（没找到 codex 命令行，用桌面版或 IDE 插件时正常）`);
  else add('WARN', 'Codex', '没找到 Codex（命令行和配置目录都没有）', '安装并登录 Codex 后再运行 Install-Zuoyi-PPT.bat');

  const plan = codexCfg.plan({ repo: REPO, home, skillVersion: skillV });
  if (plan.status === 'same') {
    const nodeOk = !plan.command || plan.command === 'node' || fs.existsSync(plan.command);
    add(nodeOk ? 'PASS' : 'FAIL', 'Codex MCP 配置', `${plan.file} 中的 zuoyi-ppt 指向这一份代码`, nodeOk ? '' : `配置里的 Node 路径不存在：${plan.command}。重新运行 Install-Zuoyi-PPT.bat`);
  } else if (plan.status === 'different') add('FAIL', 'Codex MCP 配置', `${plan.file} 中的 zuoyi-ppt ${plan.points_here ? `的 ZPPT_AGENT_ID 是 ${plan.agent_id}，不是 codex` : '指向别的目录'}`, '运行 Install-Zuoyi-PPT.bat，按提示确认替换');
  else if (plan.status === 'unsafe') add('WARN', 'Codex MCP 配置', `${plan.file} 里 zuoyi-ppt 的写法无法自动核对：${plan.reasons.join('；')}`, '按 docs/windows/QUICK_START.md 手动核对');
  else add('WARN', 'Codex MCP 配置', plan.status === 'missing-file' ? `${plan.file} 不存在` : `${plan.file} 里没有 zuoyi-ppt`, '运行 Install-Zuoyi-PPT.bat');

  const sk = inspect(TARGETS.codex());
  if (sk.state === 'zppt' && sk.version === skillV) add('PASS', 'Codex Skill', `${sk.dir} · ${sk.version}`);
  else if (sk.state === 'zppt') add('WARN', 'Codex Skill', `${sk.dir} 是 ${sk.version}，当前是 ${skillV}`, '运行 Install-Zuoyi-PPT.bat 更新');
  else if (sk.state === 'foreign') add('WARN', 'Codex Skill', `${sk.dir} 有一份不是 zppt 安装的 Skill`, '确认后用 zppt skill install --target codex --force 替换');
  else add('WARN', 'Codex Skill', `${sk.dir} 没有安装`, '运行 Install-Zuoyi-PPT.bat');
  const legacy = inspect(TARGETS['codex-legacy']());
  // Quick Wake (APP-010): the Studio opens Codex Desktop through its codex:// link.
  if (process.platform === 'win32' || process.platform === 'darwin') {
    const sch = schemeRegistered();
    if (sch.registered) add('PASS', 'Codex 快捷唤醒', `codex:// 已注册${sch.handler ? `：${sch.handler.slice(0, 120)}` : ''}`);
    else if (sch.registered === false) add('WARN', 'Codex 快捷唤醒', '没找到 codex:// 链接注册（没装 Codex 桌面版，或装法不同）', 'Studio 的「仅复制指令」仍可用；装好 Codex 桌面版后重试');
    else add('PASS', 'Codex 快捷唤醒', '由系统打开 codex:// 链接（这个系统上无法预先确认注册）');
  }
  if (legacy.state !== 'missing') add('WARN', 'Codex Skill（旧位置）', `${legacy.dir} 还有一份 ${legacy.version || ''}`.trim(), '新版 Codex 读 ~/.agents/skills；确认 Codex 不再用这份后可以手动删除，避免两份版本不同');

  if (agents) {
    const a = agents.find((x) => x.agent_id === agentId);
    if (!a) add('WARN', 'Codex 实际连接', '服务还没见过 Codex（配置存在不等于已连接）', '重启 Codex，然后在 Codex 里说：“等待 zuoyi-ppt 项目 <项目名> 的 Studio 任务”');
    else {
      const seen = a.last_seen ? Date.now() - a.last_seen : null;
      const via = (a.tools_observed || []).join('/') || '未知';
      const ver = a.skills?.find((s) => s.name === 'zuoyi-ppt');
      const detail = `${a.online ? `在线（${a.state === 'working' ? '工作中' : a.state === 'listening' ? '正在等任务' : '空闲'}）` : `离线${seen ? `，最后出现 ${ago(seen)}` : '（这次启动后还没出现）'}`} · 用过的入口：${via}${a.capabilities?.verified?.ppt_editing ? ' · ppt_editing 已验证' : ''}${ver ? ` · Skill ${ver.version}${ver.status === 'outdated' ? '（旧版）' : ''}` : ''}`;
      add(a.online ? 'PASS' : 'WARN', 'Codex 实际连接', detail, a.online ? '' : '在 Codex 里说：“等待 zuoyi-ppt 项目 <项目名> 的 Studio 任务”');
    }
  }
  return { checks, home, port, repo: REPO };
}

export function formatDoctor({ checks, home }) {
  const lines = checks.map((c) => `${c.status.padEnd(4)}  ${c.label}${c.detail ? `：${c.detail}` : ''}${c.fix ? `\n      → ${c.fix}` : ''}`);
  const n = (s) => checks.filter((c) => c.status === s).length;
  lines.push('', `${n('PASS')} 项通过 · ${n('WARN')} 项提醒 · ${n('FAIL')} 项失败 · 数据目录 ${path.join(home, 'projects')}`);
  return lines.join('\n');
}
