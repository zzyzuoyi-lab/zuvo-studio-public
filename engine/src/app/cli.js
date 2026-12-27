#!/usr/bin/env node
// Entry point for the Windows .bat files (and anyone else):
//   node src/app/cli.js start [--no-browser]   reuse or start the server, open the Studio
//   node src/app/cli.js stop                   stop this install's server
//   node src/app/cli.js status                 what runs, where the data lives
//   node src/app/cli.js deps-ok                exit 0 if dependencies match package-lock.json
//   node src/app/cli.js running                exit 0 if this install's server is running
//   node src/app/cli.js install [--yes]        first-time setup after `npm ci`
//   node src/app/cli.js doctor [--json]        PASS / WARN / FAIL checks
//   node src/app/cli.js install-dsh [--yes] [--profile NAME]  connect DeepSeek Harness (MCP row + Skill)
// Builtins only, so it runs before `npm install`.
import readline from 'node:readline/promises';
import path from 'node:path';
import { defaultHome } from '../config.js';
import * as L from './launcher.js';
import * as codexCfg from './codex-config.js';
import * as dshCfg from './dsh-config.js';
import { TARGETS, inspect, installSkill, shippedVersion } from './skill.js';
import { doctor, formatDoctor } from './doctor.js';

const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (f) => argv.includes(f);
const say = (m) => console.log(m);
const home = defaultHome();

async function ask(rl, question, def) {
  if (has('--yes')) { say(`${question} ${def ? '是' : '否'}（--yes）`); return def; }
  if (!process.stdin.isTTY) { say(`${question} ${def ? '是' : '否'}（非交互，取默认）`); return def; }
  const a = (await rl.question(`${question} ${def ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase();
  return a ? a === 'y' || a === 'yes' || a === '是' : def;
}

async function install() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    say('== zuoyi-ppt 首次安装 ==');
    const deps = L.depsStatus(home);
    if (!deps.ok) { say(`依赖不完整：${deps.missing.join('、') || 'package-lock.json 已变'}。请运行 npm ci 后再试。`); return 1; }
    L.writeInstallMarker(home);
    say('依赖：已按 package-lock.json 安装。');
    for (const w of L.checkWritable(home)) say(`${w.ok ? '可写' : '不可写'}：${w.dir}${w.ok ? '' : `（${w.error}）`}`);

    // 1. Skill for Codex
    const v = shippedVersion();
    const dest = TARGETS.codex();
    const cur = inspect(dest);
    say(`\n-- Codex Skill（zuoyi-ppt ${v}）--`);
    if (cur.state === 'zppt' && cur.version === v) say(`已安装：${dest}`);
    else if (cur.state === 'foreign') say(`${dest} 已有一份不是本程序安装的 Skill，没有改动。需要替换时运行：node bin\\zppt.js skill install --target codex --force`);
    else if (await ask(rl, cur.state === 'missing' ? `把 Skill 安装到 ${dest}？` : `把 ${dest} 从 ${cur.version} 更新到 ${v}？（旧版会备份到 .zppt\\skill-backups）`, true)) {
      const r = installSkill(dest, { target: 'codex' });
      say(`已安装：${r.installed}${r.previous?.moved_to ? `（旧版备份在 ${r.previous.moved_to}）` : ''}`);
    } else say('跳过。');

    // 2. Codex MCP
    say('\n-- Codex MCP 配置 --');
    const p = codexCfg.plan({ repo: L.REPO, home, skillVersion: v });
    if (p.status === 'same') say(`已配置：${p.file} 中的 zuoyi-ppt 指向这一份代码。`);
    else if (p.status === 'unsafe') {
      say(`${p.file} 里已经以其他写法定义了 zuoyi-ppt（${p.reasons.join('；')}），为了不破坏配置，没有自动修改。请手动改成：\n\n${p.desired}`);
    } else if (p.status === 'different') {
      say(`${p.file} 里已有 zuoyi-ppt，但和这一份不一致：\n\n--- 现在 ---\n${p.existing}\n\n--- 需要 ---\n${p.desired}`);
      if (await ask(rl, '替换成上面“需要”的内容？（先备份原文件；其他 MCP 配置不动）', false)) {
        const r = codexCfg.apply({ repo: L.REPO, home, skillVersion: v, replace: true });
        say(`已替换。备份：${r.backup}`);
      } else say('没有修改。');
    } else if (await ask(rl, `在 ${p.file} ${p.status === 'missing-file' ? '新建配置并' : ''}加入 zuoyi-ppt MCP？（${p.status === 'missing-file' ? '' : '先备份原文件；'}其他配置不动）`, true)) {
      const r = codexCfg.apply({ repo: L.REPO, home, skillVersion: v });
      say(`已${r.action === 'created' ? '新建' : '加入'}：${r.file}${r.backup ? `（备份：${r.backup}）` : ''}`);
    } else say(`跳过。需要时手动加入：\n\n${p.desired}`);

    say('\n-- 检查 --');
    say(formatDoctor(await doctor({ home })));
    say('\n下一步：\n  1. 双击 Start-Zuoyi-PPT.bat 打开 Studio。\n  2. 重启 Codex（让它读到新的 Skill 和 MCP）。\n  3. 在 Codex 里说：“等待 zuoyi-ppt 项目 <项目名> 的 Studio 任务”。之后在 Studio 选中内容、写要求，点“交给 Codex”。');
    return 0;
  } finally { rl.close(); }
}

// DeepSeek Harness (APP-024): the same MCP server and Skill, DSH's own config format.
async function installDsh() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    say('== 连接 DeepSeek Harness ==');
    const v = shippedVersion();
    const dest = path.join(dshCfg.dshSkillsDir(), 'zuoyi-ppt');
    const cur = inspect(dest);
    say(`\n-- Skill（DSH 读 ${dshCfg.dshSkillsDir()}，和 Codex 共用）--`);
    if (cur.state === 'zppt' && cur.version === v) say(`已安装：${dest}`);
    else if (cur.state === 'foreign') say(`${dest} 已有一份不是本程序安装的 Skill，没有改动。`);
    else if (await ask(rl, cur.state === 'missing' ? `把 Skill 安装到 ${dest}？` : `把 ${dest} 从 ${cur.version} 更新到 ${v}？`, true)) {
      const r = installSkill(dest, { target: 'agents' });
      say(`已安装：${r.installed}`);
    } else say('跳过。');
    const profileIdx = argv.indexOf('--profile');
    const profile = profileIdx > 0 ? argv[profileIdx + 1] : null;
    say('\n-- MCP（cordis.patch.yml 里的一行 server 配置）--');
    const p = dshCfg.plan({ repo: L.REPO, home, skillVersion: v, profile });
    if (p.status === 'same') say(`已配置：${p.file}`);
    else if (p.status === 'unsafe') say(`${p.file} 的写法没法安全地自动修改（${p.reasons.join('；')}）。请手动加入：\n\n${p.desired}`);
    else if (p.status === 'different') {
      say(`${p.file} 里的 zuoyi-ppt 和这一份不一致：\n\n--- 现在 ---\n${p.existing}\n\n--- 需要 ---\n${p.desired}`);
      if (await ask(rl, '替换成“需要”的内容？（先备份；其他配置不动）', false)) say(`已替换。备份：${dshCfg.apply({ repo: L.REPO, home, skillVersion: v, profile, replace: true }).backup}`);
      else say('没有修改。');
    } else if (await ask(rl, `在 ${p.file} ${p.status === 'missing-file' ? '新建并' : ''}加入 zuoyi-ppt？（${p.status === 'missing-file' ? '' : '先备份；'}其他配置不动）`, true)) {
      const r = dshCfg.apply({ repo: L.REPO, home, skillVersion: v, profile });
      say(`已${r.action === 'created' ? '新建' : '加入'}：${r.file}${r.backup ? `（备份：${r.backup}）` : ''}`);
    } else say(`跳过。需要时手动加入：\n\n${p.desired}`);
    say('\n下一步：\n  1. 重启 DeepSeek Harness（新会话里会出现 mcp__zuoyi_ppt__… 工具）。\n  2. 在 DSH 里说：“等待 zuoyi-ppt 项目 <项目名> 的 Studio 任务”。\n  3. 让 Studio 把任务交给 DSH：启动前设置环境变量 ZPPT_STUDIO_TARGET=deepseek-harness（只用 DSH），或 ZPPT_STUDIO_TARGET=any（在 Agent 面板里自己选）。\n注意：这一步只在本机按官方文档写好了配置，DSH 实际连接还要在装了 DSH 的电脑上验证。');
    return 0;
  } finally { rl.close(); }
}

async function main() {
  switch (cmd) {
    case 'start': { const r = await L.start({ home, browser: !has('--no-browser'), say }); return r.ok ? 0 : 1; }
    case 'stop': { const r = await L.stop({ home, say }); return r.ok ? 0 : 1; }
    case 'status': { const s = await L.status({ home }); console.log(JSON.stringify(s, null, 1)); return 0; }
    case 'deps-ok': return L.depsStatus(home).ok ? 0 : 1;
    case 'running': return (await L.status({ home })).running ? 0 : 1;
    case 'install': return install();
    case 'install-dsh': return installDsh();
    case 'doctor': { const d = await doctor({ home }); console.log(has('--json') ? JSON.stringify(d, null, 1) : formatDoctor(d)); return d.checks.some((c) => c.status === 'FAIL') ? 1 : 0; }
    default:
      console.error('usage: node src/app/cli.js start [--no-browser] | stop | status | deps-ok | install [--yes] | install-dsh [--yes] [--profile NAME] | doctor [--json]');
      return 2;
  }
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error(`出错了：${e.message}`); process.exitCode = 1; });
