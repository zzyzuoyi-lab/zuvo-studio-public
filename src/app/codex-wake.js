// Codex Quick Wake (ADR-006): bring the user to a Codex Desktop chat that is ready
// to listen for this project's Studio tasks.
//
// The only launch interface used is Codex's documented deep link
//   codex://new?prompt=<text>&path=<absolute workspace dir>
// which opens a new local chat in that workspace with the prompt in the composer.
// Codex does not send it: the user checks it and presses Enter. No UI automation,
// no key injection, no private Codex files or APIs.
//
// The link is handed to the OS URL handler with a fixed argument vector (no shell),
// after checking it against a strict pattern, so project ids and paths cannot inject.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const PROJECT_ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
// encodeURIComponent output only: letters, digits, %XX and -_.!~*'()
const LINK_RE = /^codex:\/\/new\?prompt=[A-Za-z0-9%\-_.!~*'()]+(&path=[A-Za-z0-9%\-_.!~*'()]+)?$/;

/** The sentence the user sends in Codex. Always built from the current project id. */
export function wakePrompt(projectId) {
  if (!PROJECT_ID_RE.test(projectId || '')) throw new Error(`invalid project id ${projectId}`);
  return `等待 zuoyi-ppt 项目 ${projectId} 的 Studio 任务。持续监听直到我明确停止。空闲超时后立即续等，任务回执后返回同一项目和会话。CLI 用 wait --forever，仅保留一个等待进程。整份新稿先读任务里的 creation。优先用原生生图或联网取图并实际放入页面，按角色搭配字体，执行指定动画或应用动画库原理。没有明确静态要求不得用 --static，完成前检查 validate。`;
}

/** codex://new?prompt=…&path=… ; path omitted when it is not an absolute directory. */
export function wakeLink(prompt, workspace = null) {
  let url = `codex://new?prompt=${encodeURIComponent(prompt)}`;
  if (workspace && path.isAbsolute(workspace)) url += `&path=${encodeURIComponent(workspace)}`;
  if (!LINK_RE.test(url)) throw new Error('refusing to open an unexpected link');
  return url;
}

const sysExe = (...p) => path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', ...p);

/**
 * Is a codex:// handler registered for this user? true / false / null (cannot tell).
 * Windows: HKCU or HKLM Software\Classes\codex with a shell\open\command.
 */
export function schemeRegistered({ platform = process.platform, run = spawnSync } = {}) {
  try {
    if (platform === 'win32') {
      for (const hive of ['HKCU', 'HKLM']) {
        const r = run(sysExe('reg.exe'), ['query', `${hive}\\Software\\Classes\\codex\\shell\\open\\command`, '/ve'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
        if (r.status === 0) {
          const cmd = (/REG_\w+\s+(.*)$/m.exec(r.stdout || '') || [])[1] || '';
          return { registered: true, handler: cmd.trim() || null };
        }
      }
      // A Windows Store app may own a protocol without a shell/open/command.
      // Use only the OS association and the same validated codex:// URL.
      const protocol = run(sysExe('reg.exe'), ['query', 'HKCR\\codex', '/v', 'URL Protocol'],
        { encoding: 'utf8', windowsHide: true, timeout: 1500 });
      return { registered: protocol.status === 0, handler: null };
    }
    if (platform === 'linux') {
      const r = run('xdg-mime', ['query', 'default', 'x-scheme-handler/codex'], { encoding: 'utf8', timeout: 5000 });
      if (r.error) return { registered: null, handler: null };
      const h = (r.stdout || '').trim();
      return { registered: !!h, handler: h || null };
    }
    return { registered: null, handler: null }; // macOS: `open` reports a missing handler itself
  } catch { return { registered: null, handler: null }; }
}

/** The OS command that opens a URL with its registered handler (argument vector, no shell). */
export function opener(url, platform = process.platform) {
  if (platform === 'win32') return [sysExe('rundll32.exe'), ['url.dll,FileProtocolHandler', url]];
  if (platform === 'darwin') return ['/usr/bin/open', [url]];
  return ['xdg-open', [url]];
}

/**
 * Open Codex Desktop on a new chat with the wake prompt prefilled.
 * Returns what actually happened; "requested" means the OS accepted the link,
 * not that Codex is confirmed open (the OS does not report that back).
 *
 *   mode: ZPPT_CODEX_WAKE = link (default) | off
 */
export async function wakeCodex({ projectId, workspace, force = false, env = process.env, platform = process.platform, run = spawnSync, launch = spawn } = {}) {
  const prompt = wakePrompt(projectId);
  const ws = env.ZPPT_CODEX_WAKE_WORKSPACE || workspace || null;
  const usable = ws && path.isAbsolute(ws) && fs.existsSync(ws) && fs.statSync(ws).isDirectory();
  const url = wakeLink(prompt, usable ? path.resolve(ws) : null);
  const base = { prompt, workspace: usable ? path.resolve(ws) : null, link: url, method: 'codex-deep-link', auto_send: false };
  const mode = String(env.ZPPT_CODEX_WAKE || 'link').toLowerCase();
  if (mode === 'off') return { ...base, launched: 'disabled', message: '快捷唤醒已关闭（ZPPT_CODEX_WAKE=off）：请打开 Codex，粘贴指令并发送。' };
  const reg = schemeRegistered({ platform, run });
  // Not found in the usual registry place: say so and let the user decide to try anyway
  // (a Store-packaged install registers its link elsewhere; Windows then asks itself).
  if (reg.registered === false && !force) {
    return { ...base, launched: 'not_found', scheme: reg,
      message: platform === 'win32' ? '没找到 Codex 桌面版的 codex:// 链接注册，可能没装或装法不同。可以手动打开 Codex 粘贴指令，或点「仍然尝试打开」。' : '这台电脑上没有 codex:// 链接处理程序：请在 Codex 里粘贴指令发送。' };
  }
  const [cmd, args] = opener(url, platform);
  const outcome = await new Promise((resolve) => {
    let child;
    try { child = launch(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false }); }
    catch (e) { resolve({ ok: false, error: e.message }); return; }
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    child.once('error', (e) => finish({ ok: false, error: e.message }));
    // macOS `open` and xdg-open exit non-zero when no handler exists; rundll32 always exits 0.
    child.once('exit', (code) => finish(code === 0 || code === null ? { ok: true } : { ok: false, error: `exit ${code}` }));
    setTimeout(() => finish({ ok: true, pending: true }), 4000).unref?.();
    child.unref?.();
  });
  if (!outcome.ok) return { ...base, launched: 'failed', scheme: reg, error: outcome.error, message: `没能请求系统打开 Codex（${outcome.error}）：请手动打开 Codex，粘贴指令发送。` };
  return { ...base, launched: 'requested', scheme: reg,
    message: '已请求系统打开 Codex：新对话里应已填好等待指令，检查后按 Enter 发送。Codex 没出现的话，手动打开它并粘贴指令。' };
}
