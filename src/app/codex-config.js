// Codex MCP configuration for zuoyi-ppt: read, compare, and (only when asked) add or
// replace the [mcp_servers.zuoyi-ppt] table in $CODEX_HOME/config.toml.
//
// Rules (0.1 Beta task, section 3.2):
// - Never touch other tables. Edits are line-range splices of our own table only.
// - Always back up before writing; never write when zuoyi-ppt is defined in a form we
//   cannot splice safely (inline table, dotted keys elsewhere): print the snippet instead.
// - An existing zuoyi-ppt entry that points elsewhere is replaced only after the user agrees.
// Builtins only: this runs before `npm install`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SERVER_NAME = 'zuoyi-ppt';
export const codexHome = (env = process.env) => env.CODEX_HOME || path.join(os.homedir(), '.codex');
export const codexConfigPath = (env = process.env) => path.join(codexHome(env), 'config.toml');

const q = (s) => JSON.stringify(String(s)); // a JSON string is a valid TOML basic string
const HEADER = /^\s*\[\[?\s*([^\]#]+?)\s*\]\]?\s*(#.*)?$/;
const normKey = (k) => k.split('.').map((p) => p.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')).join('.');
const ours = (key) => key === `mcp_servers.${SERVER_NAME}` || key.startsWith(`mcp_servers.${SERVER_NAME}.`);
const normPath = (p) => { let s = String(p).replace(/\\\\/g, '\\').replace(/\\/g, '/'); if (process.platform === 'win32' || /[a-z]:\//i.test(s)) s = s.toLowerCase(); return s; };

export function desiredBlock({ repo, home, node = process.execPath, skillVersion, date = new Date() }) {
  return [
    `# zuoyi-ppt: added by Install-Zuoyi-PPT ${date.toISOString().slice(0, 10)}. Points at this checkout's MCP server.`,
    `[mcp_servers.${SERVER_NAME}]`,
    `command = ${q(node)}`,
    `args = [${q(path.join(repo, 'src', 'mcp.js'))}]`,
    'startup_timeout_sec = 20',
    'tool_timeout_sec = 120',
    '',
    `[mcp_servers.${SERVER_NAME}.env]`,
    'ZPPT_AGENT_ID = "codex"',
    'ZPPT_AGENT_NAME = "Codex"',
    'ZPPT_CLIENT_KIND = "codex"',
    'ZPPT_AGENT_CAPS = "ppt_editing"',
    `ZPPT_AGENT_SKILLS = ${q(`zuoyi-ppt@${skillVersion}`)}`,
    `ZPPT_HOME = ${q(home)}`,
    '',
  ].join('\n');
}

// Where is zuoyi-ppt in this config text? Returns {start, end} line indexes of our tables
// (end exclusive, including a marker comment just above), or {unsafe} when it is defined
// in a way a line splice could break.
export function locate(text) {
  const lines = text.split(/\r?\n/);
  let start = -1, end = -1, cur = null;
  const unsafe = [];
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(HEADER);
    if (h) {
      cur = normKey(h[1]);
      if (ours(cur)) { if (start < 0) start = i; else if (end >= 0 && end < i) unsafe.push(`second ${SERVER_NAME} table at line ${i + 1}`); end = -1; }
      else if (start >= 0 && end < 0) end = i;
      continue;
    }
    // a key (not a value) naming zuoyi-ppt outside our own tables: inline table under
    // [mcp_servers], or dotted keys such as mcp_servers.zuoyi-ppt.command = …
    const key = lines[i].match(/^\s*([A-Za-z0-9_\-."' ]+?)\s*=/);
    if (key && !ours(cur || '') && normKey(key[1]).split('.').includes(SERVER_NAME)) unsafe.push(`line ${i + 1}: ${lines[i].trim().slice(0, 80)}`);
  }
  if (start >= 0 && end < 0) end = lines.length;
  if (unsafe.length) return { lines, unsafe };
  if (start < 0) return { lines, start: -1, end: -1 };
  if (start > 0 && /^\s*#\s*zuoyi-ppt:/.test(lines[start - 1])) start -= 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;
  return { lines, start, end };
}

const field = (block, key) => { const m = block.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, 'm')); return m ? m[1].trim() : null; };

// Compare what is configured with what this checkout needs.
// status: missing-file | absent | same | different | unsafe
export function plan({ repo, home, node = process.execPath, skillVersion, env = process.env }) {
  const file = codexConfigPath(env);
  const want = desiredBlock({ repo, home, node, skillVersion });
  if (!fs.existsSync(file)) return { status: 'missing-file', file, desired: want };
  const text = fs.readFileSync(file, 'utf8');
  const loc = locate(text);
  if (loc.unsafe) return { status: 'unsafe', file, desired: want, reasons: loc.unsafe };
  if (loc.start < 0) return { status: 'absent', file, desired: want };
  const existing = loc.lines.slice(loc.start, loc.end).join('\n');
  const args = field(existing, 'args') || '';
  const mcp = path.join(repo, 'src', 'mcp.js');
  const pointsHere = normPath(args).includes(normPath(mcp));
  const agent = (existing.match(/ZPPT_AGENT_ID\s*=\s*"([^"]*)"/) || [])[1] || null;
  const cmd = field(existing, 'command');
  let command = null; try { command = cmd ? JSON.parse(cmd) : null; } catch { command = cmd; }
  return { status: pointsHere && agent === 'codex' ? 'same' : 'different', file, desired: want, existing, points_here: pointsHere, agent_id: agent, command };
}

// Write our table: append when absent, replace (splice) when the user agreed.
// Returns {file, backup, action}. Throws on 'unsafe' or on 'different' without replace.
export function apply({ repo, home, node = process.execPath, skillVersion, env = process.env, replace = false, now = new Date() }) {
  const p = plan({ repo, home, node, skillVersion, env });
  if (p.status === 'same') return { file: p.file, backup: null, action: 'unchanged' };
  if (p.status === 'unsafe') throw Object.assign(new Error(`${SERVER_NAME} is defined in ${p.file} in a form zuoyi-ppt will not edit automatically`), { code: 'UNSAFE', reasons: p.reasons });
  if (p.status === 'different' && !replace) throw Object.assign(new Error(`${p.file} already has a different ${SERVER_NAME} entry`), { code: 'DIFFERENT' });
  fs.mkdirSync(path.dirname(p.file), { recursive: true });
  if (p.status === 'missing-file') { fs.writeFileSync(p.file, p.desired); return { file: p.file, backup: null, action: 'created' }; }
  const text = fs.readFileSync(p.file, 'utf8');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  const backup = `${p.file}.zppt-backup-${stamp}`;
  fs.copyFileSync(p.file, backup);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = p.desired.replace(/\n/g, eol);
  let out;
  if (p.status === 'absent') out = text.replace(/\s*$/, '') + eol + eol + block;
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
