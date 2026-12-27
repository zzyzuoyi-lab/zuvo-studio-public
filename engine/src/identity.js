// Agent identity shared by the MCP server and the CLI (ADR-004).
// Everything here is *declared*: the server keeps it apart from what it observes
// (which entry point was used) and what it has verified (completed work, user checks).
//
//   ZPPT_AGENT_ID       stable id, e.g. claude-code, codex-win          (default per entry point)
//   ZPPT_AGENT_NAME     display name
//   ZPPT_AGENT_CAPS     comma list: ppt_editing,visual_design,research,coding,office_validation
//   ZPPT_AGENT_SKILLS   comma list of name@version, e.g. zuoyi-ppt@0.4.0
//   ZPPT_SESSION_ID     this conversation/thread, if the host can tell one apart
//   ZPPT_CLIENT_KIND    claude-code | codex | cursor | …
//   ZPPT_MAX_JOBS       concurrent jobs this agent accepts (default 1)
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PACKAGE_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
export const SKILL_VERSION = (() => { try { return fs.readFileSync(path.join(ROOT, 'skills', 'zuoyi-ppt', 'VERSION'), 'utf8').trim(); } catch { return null; } })();

const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

export function identityFromEnv(transport, defaults = {}) {
  const env = process.env;
  return {
    agent_id: env.ZPPT_AGENT_ID || defaults.agent_id,
    name: env.ZPPT_AGENT_NAME || defaults.name || env.ZPPT_AGENT_ID || defaults.agent_id,
    adapter: { type: transport, version: PACKAGE_VERSION },
    client: { kind: env.ZPPT_CLIENT_KIND || defaults.client_kind || null, version: null },
    platform: `${os.platform()}-${os.arch()}`,
    capabilities: env.ZPPT_AGENT_CAPS ? list(env.ZPPT_AGENT_CAPS) : ['ppt_editing'],
    skills: list(env.ZPPT_AGENT_SKILLS),
    max_concurrency: Number(env.ZPPT_MAX_JOBS || 1),
    sessions: env.ZPPT_SESSION_ID ? [{ session_id: env.ZPPT_SESSION_ID, label: env.ZPPT_SESSION_LABEL || null, delivery: 'pull' }] : [],
    session_id: env.ZPPT_SESSION_ID || null,
  };
}
