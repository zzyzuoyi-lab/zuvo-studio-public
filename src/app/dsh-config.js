// DeepSeek Harness (DSH) adapter for zuoyi-ppt (APP-024).
//
// Verified against the official repository deepseek-ai/deepseek-harness (master, 2026-12):
// - DSH is an MCP host. A stdio server is declared as one
//   `@deepseek-ai/dsh-mcp-manager/server` row; a user patch layer at
//   `$DSH_HOME/cordis.patch.yml` (DSH_HOME defaults to ~/.dsh) applies to every profile,
//   `$DSH_HOME/profiles/<name>/cordis.patch.yml` to one. The patch file is a YAML sequence
//   of patch operations; `- insert: [row]` adds our row.
//   (packages/mcp/mcp-manager/README.md "Declaring a server as its own row",
//    docs/user/guide/mcp-memory.md "Bring another MCP server")
// - Server names are `[A-Za-z0-9_-]{1,32}`; tools reach the model as
//   `mcp__<serverName>__<tool>`. We use `zuoyi_ppt` so no name needs lossy normalisation.
// - The stdio child gets a scrubbed environment: ambient names matching
//   /KEY|PASSWORD|SECRET|TOKEN/i and DSH_* are dropped, then the row's `env` merges on top.
//   zuoyi-ppt passes no secret: the MCP server reads the local token from ZPPT_HOME.
// - Skills: DSH scans `$DSH_AGENTS_HOME/skills` (default ~/.agents/skills), the same
//   directory the Codex install uses, so one Skill install serves both.
//
// Rules, as for Codex: only our own marked block is ever written; back up first; keep
// CRLF; never edit a file whose shape we cannot splice safely (print the snippet instead).
// Builtins only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SERVER_NAME = 'zuoyi_ppt';
export const ROW_ID = 'zuoyi-ppt-mcp';
export const AGENT_ID = 'deepseek-harness';
const BEGIN = '# >>> zuoyi-ppt';
const END = '# <<< zuoyi-ppt';

export const dshHome = (env = process.env) => env.DSH_HOME || path.join(os.homedir(), '.dsh');
export const dshPatchPath = (env = process.env, profile = null) => (profile
  ? path.join(dshHome(env), 'profiles', profile, 'cordis.patch.yml')
  : path.join(dshHome(env), 'cordis.patch.yml'));
export const dshSkillsDir = (env = process.env) => path.join(env.DSH_AGENTS_HOME || path.join(os.homedir(), '.agents'), 'skills');

const q = (s) => JSON.stringify(String(s)); // a JSON string is a valid YAML double-quoted scalar

/** The environment zuoyi-ppt's MCP server gets inside DSH. */
export function identityEnv({ home, skillVersion }) {
  return {
    ZPPT_AGENT_ID: AGENT_ID,
    ZPPT_AGENT_NAME: 'DeepSeek Harness',
    ZPPT_CLIENT_KIND: 'deepseek-harness',
    ZPPT_AGENT_CAPS: 'ppt_editing',
    ZPPT_AGENT_SKILLS: `zuoyi-ppt@${skillVersion}`,
    ZPPT_HOME: home,
  };
}

export function desiredBlock({ repo, home, node = process.execPath, skillVersion, date = new Date() }) {
  const env = identityEnv({ home, skillVersion });
  return [
    `${BEGIN}: added by zuoyi-ppt ${date.toISOString().slice(0, 10)}. Points at this checkout's MCP server. Delete this block to remove it.`,
    '- insert:',
    `    - id: ${ROW_ID}`,
    "      name: '@deepseek-ai/dsh-mcp-manager/server'",
    '      config:',
    `        serverName: ${SERVER_NAME}`,
    '        transport: stdio',
    `        command: ${q(node)}`,
    `        args: [${q(path.join(repo, 'src', 'mcp.js'))}]`,
    '        startupTimeoutMs: 20000',
    '        toolCallTimeoutMs: 120000',
    '        env:',
    ...Object.entries(env).map(([k, v]) => `          ${k}: ${q(v)}`),
    END,
    '',
  ].join('\n');
}

// Where is our block? {lines, start, end} (end exclusive) or {unsafe: [...]}.
export function locate(text) {
  const lines = text.split(/\r?\n/);
  const unsafe = [];
  let start = -1, end = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith(BEGIN)) { if (start >= 0) unsafe.push(`second zuoyi-ppt block at line ${i + 1}`); else start = i; }
    else if (lines[i].startsWith(END) && start >= 0 && end < 0) end = i + 1;
  }
  if (start >= 0 && end < 0) unsafe.push(`zuoyi-ppt block at line ${start + 1} has no end marker`);
  // the file must be a top-level YAML sequence of patches (or empty / comments only)
  const first = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#'));
  if (first >= 0 && !/^-(\s|$)/.test(lines[first])) unsafe.push(`line ${first + 1} is not a top-level "- " patch item, so the file is not a patch list we can append to`);
  // our server defined by hand elsewhere
  lines.forEach((l, i) => {
    const inside = start >= 0 && i >= start && (end < 0 || i < end);
    if (!inside && (new RegExp(`\\bid:\\s*['"]?${ROW_ID}\\b`).test(l) || new RegExp(`\\bserverName:\\s*['"]?${SERVER_NAME}\\b`).test(l) || /^\s{2,}zuoyi_ppt:\s*$/.test(l))) unsafe.push(`line ${i + 1}: ${l.trim().slice(0, 80)}`);
  });
  if (unsafe.length) return { lines, unsafe };
  return { lines, start, end };
}

export function plan({ repo, home, node = process.execPath, skillVersion, env = process.env, profile = null }) {
  const file = dshPatchPath(env, profile);
  const want = desiredBlock({ repo, home, node, skillVersion });
  const body = (s) => s.split(/\r?\n/).filter((l) => !l.startsWith(BEGIN)).join('\n').trim();
  if (!fs.existsSync(file)) return { status: 'missing-file', file, desired: want };
  const text = fs.readFileSync(file, 'utf8');
  const loc = locate(text);
  if (loc.unsafe) return { status: 'unsafe', file, desired: want, reasons: loc.unsafe };
  if (loc.start < 0) return { status: 'absent', file, desired: want };
  const existing = loc.lines.slice(loc.start, loc.end).join('\n');
  return { status: body(existing) === body(want) ? 'same' : 'different', file, desired: want, existing };
}

/** Write our block: create, append, or (with replace) splice over our old block. */
export function apply({ repo, home, node = process.execPath, skillVersion, env = process.env, profile = null, replace = false, now = new Date() }) {
  const p = plan({ repo, home, node, skillVersion, env, profile });
  if (p.status === 'same') return { file: p.file, backup: null, action: 'unchanged' };
  if (p.status === 'unsafe') throw Object.assign(new Error(`${p.file} defines zuoyi-ppt in a form zuoyi-ppt will not edit automatically`), { code: 'UNSAFE', reasons: p.reasons });
  if (p.status === 'different' && !replace) throw Object.assign(new Error(`${p.file} already has a different zuoyi-ppt block`), { code: 'DIFFERENT' });
  fs.mkdirSync(path.dirname(p.file), { recursive: true });
  if (p.status === 'missing-file') { fs.writeFileSync(p.file, p.desired); return { file: p.file, backup: null, action: 'created' }; }
  const text = fs.readFileSync(p.file, 'utf8');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  const backup = `${p.file}.zppt-backup-${stamp}`;
  fs.copyFileSync(p.file, backup);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = p.desired.replace(/\n/g, eol);
  let out;
  if (p.status === 'absent') out = (text.trim() ? text.replace(/\s*$/, '') + eol + eol : '') + block;
  else {
    const { lines, start, end } = locate(text);
    out = [...lines.slice(0, start), ...block.replace(/(\r?\n)+$/, '').split(/\r?\n/), ...lines.slice(end)].join(eol);
    if (!out.endsWith(eol)) out += eol;
  }
  const tmp = `${p.file}.zppt-tmp`;
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, p.file);
  return { file: p.file, backup, action: p.status === 'absent' ? 'added' : 'replaced' };
}

/** The child environment DSH would give the MCP server (scrub ambient, merge the row's env). */
export function dshChildEnv(parentEnv, rowEnv) {
  const out = {};
  for (const [k, v] of Object.entries(parentEnv)) if (!/KEY|PASSWORD|SECRET|TOKEN/i.test(k) && !/^DSH_/i.test(k)) out[k] = v;
  return { ...out, ...rowEnv };
}

/** Model-facing tool name as DSH builds it, and whether it passes the function-name contract unchanged. */
export const publicToolName = (tool) => `mcp__${SERVER_NAME}__${tool}`;
export const FUNCTION_NAME = /^[A-Za-z0-9_-]{1,64}$/;
