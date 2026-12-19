// Install the zuoyi-ppt Skill folder where a client looks for skills. Builtins only.
//
// Locations (official docs, re-checked 2026-12-08):
//   Claude Code: ~/.claude/skills/<name>/ (personal), .claude/skills/<name>/ (project)
//   Codex:       ~/.agents/skills/<name>/ (user). Earlier Codex builds read
//                $CODEX_HOME/skills; that copy is reported as "legacy" and never removed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultHome } from '../config.js';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SKILL_DIR = path.join(REPO, 'skills', 'zuoyi-ppt');
export const shippedVersion = () => { try { return fs.readFileSync(path.join(SKILL_DIR, 'VERSION'), 'utf8').trim(); } catch { return null; } };

export const TARGETS = {
  'claude-user': () => path.join(os.homedir(), '.claude', 'skills', 'zuoyi-ppt'),
  'claude-project': () => path.join(process.cwd(), '.claude', 'skills', 'zuoyi-ppt'),
  codex: () => path.join(os.homedir(), '.agents', 'skills', 'zuoyi-ppt'),
  'codex-legacy': () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills', 'zuoyi-ppt'),
};

// What is at a target: {dir, state: missing|zppt|foreign, version}
export function inspect(dir) {
  if (!fs.existsSync(path.join(dir, 'SKILL.md')) && !fs.existsSync(dir)) return { dir, state: 'missing', version: null };
  try { const m = JSON.parse(fs.readFileSync(path.join(dir, '.zppt-skill.json'), 'utf8')); return { dir, state: 'zppt', version: m.version || null, installed_at: m.installed_at || null }; }
  catch { return { dir, state: fs.existsSync(path.join(dir, 'SKILL.md')) ? 'foreign' : 'missing', version: null }; }
}

function gitCommit() {
  try {
    let c = fs.readFileSync(path.join(REPO, '.git', 'HEAD'), 'utf8').trim();
    if (c.startsWith('ref: ')) c = fs.readFileSync(path.join(REPO, '.git', c.slice(5)), 'utf8').trim();
    return c;
  } catch { return null; }
}

// Copy the Skill to dest. A folder not installed by zppt needs force. Whatever was there
// is copied to <ZPPT_HOME>/.zppt/skill-backups/ first, not deleted. The backup must not
// sit next to dest: clients scan that folder and would load it as a second Skill.
export function installSkill(dest, { force = false, target = null, now = new Date(), backupRoot = path.join(defaultHome(), '.zppt', 'skill-backups') } = {}) {
  const before = inspect(dest);
  if (before.state === 'foreign' && !force) throw Object.assign(new Error(`${dest} exists and was not installed by zppt; pass --force to replace it`), { code: 'EXISTS' });
  let backup = null;
  if (before.state !== 'missing' && fs.existsSync(dest)) {
    backup = path.join(backupRoot, `${target || 'dir'}-${now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}`);
    fs.mkdirSync(backupRoot, { recursive: true });
    fs.cpSync(dest, backup, { recursive: true });
    fs.rmSync(dest, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(SKILL_DIR, dest, { recursive: true });
  const info = { name: 'zuoyi-ppt', version: shippedVersion(), source: SKILL_DIR, source_commit: gitCommit(), installed_at: now.toISOString(), target };
  fs.writeFileSync(path.join(dest, '.zppt-skill.json'), JSON.stringify(info, null, 1));
  return { installed: dest, previous: before.state === 'missing' ? null : { state: before.state, version: before.version, moved_to: backup }, ...info };
}
