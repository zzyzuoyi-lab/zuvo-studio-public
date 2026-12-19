// The Skill must describe the tools that actually exist (roadmap P1-F).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/zuoyi-ppt/SKILL.md');
const tools = read('skills/zuoyi-ppt/references/tools.md');
const mcp = read('src/mcp.js');
const cli = read('bin/zppt.js');
const help = cli.slice(cli.indexOf('const HELP'), cli.indexOf('`;', cli.indexOf('const HELP')));

const registered = [...mcp.matchAll(/registerTool\('([a-z_]+)'/g)].map((m) => m[1]);
const rows = tools.split('\n').filter((l) => /^\| `zppt_/.test(l)).map((l) => {
  const cells = l.split(/(?<!\\)\|/).map((c) => c.trim());
  return { tool: cells[1].replace(/`/g, ''), command: (cells[2].match(/`zppt ([a-z-]+)/) || [])[1] };
});

test('Skill version is one number everywhere', () => {
  const v = read('skills/zuoyi-ppt/VERSION').trim();
  assert.match(skill, new RegExp(`version: "${v.replace(/\./g, '\\.')}"`));
  assert.match(read('skills/zuoyi-ppt/CHANGELOG.md'), new RegExp(`## ${v.replace(/\./g, '\\.')} `));
  assert.match(read('skills/zuoyi-ppt/references/setup.md'), new RegExp(`zuoyi-ppt@${v.replace(/\./g, '\\.')}`));
});

test('every MCP tool is documented, and every documented tool exists', () => {
  const documented = rows.map((r) => r.tool);
  assert.deepEqual([...registered].sort(), [...documented].sort());
});

test('every documented CLI command exists in the CLI help and dispatcher', () => {
  for (const { tool, command } of rows) {
    assert.ok(command, `${tool} has no CLI command in tools.md`);
    assert.match(help, new RegExp(`^  ${command}\\b`, 'm'), `zppt ${command} missing from HELP`);
    assert.ok(cli.includes(`case '${command}'`) || cli.includes(`cmd === '${command}'`), `zppt ${command} not dispatched`);
  }
});

test('SKILL.md links only to reference files that exist', () => {
  for (const [, f] of skill.matchAll(/\]\((references\/[a-z-]+\.md)\)/g)) assert.ok(fs.existsSync(new URL(`../skills/zuoyi-ppt/${f}`, import.meta.url)), f);
});
