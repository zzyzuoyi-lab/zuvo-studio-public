// zuoyi-ppt Runtime — Agent Registry and routing rules (ADR-004).
//
// One registry per server, shared by every project. Each entry keeps three
// kinds of facts apart: what the agent *declared*, what the server *observed*
// (transports it actually used, heartbeats, outcomes), and what was *verified*
// by evidence. Routing reads all three but never promotes one into another.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { RuntimeError } from './deck.js';

export const CAPABILITIES = ['ppt_editing', 'visual_design', 'research', 'coding', 'office_validation'];
export const TASK_TYPES = {
  edit: ['ppt_editing'],
  design: ['ppt_editing', 'visual_design'],
  research: ['research'],
  coding: ['coding'],
  office_validation: ['office_validation'],
};
export const AGENT_STALE_MS = 90_000;
const SESSION_STALE_MS = 90_000;
const UNHEALTHY_AFTER = 3; // consecutive failures/timeouts
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

const str = (v, n = 80) => (v === undefined || v === null ? null : String(v).slice(0, n));

/** "0.4.0" >= "0.3.12" — numeric, dot-separated; non-numeric parts compare as 0. */
export function versionGte(a, b) {
  const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return true;
}

function cleanSkills(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 32).map((s) => (typeof s === 'string'
    ? { name: str(s.split('@')[0], 64), version: str(s.split('@')[1] || null, 32) }
    : { name: str(s?.name, 64), version: str(s?.version, 32) })).filter((s) => s.name);
}
function cleanCaps(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((c) => String(c)).filter((c) => /^[a-z][a-z0-9_]{0,39}$/.test(c)))].slice(0, 32);
}
function cleanSessions(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 16).filter((s) => s && ID_RE.test(String(s.session_id || ''))).map((s) => ({
    session_id: String(s.session_id), label: str(s.label, 80),
    // Only pull is implemented. A declared push stays visibly unverified.
    delivery: s.delivery === 'push' ? 'push' : 'pull',
    note: str(s.note, 200),
  }));
}

export class AgentRegistry extends EventEmitter {
  constructor({ file = null, skillVersion = null, now = () => Date.now() } = {}) {
    super();
    this.file = file;
    this.skillVersion = skillVersion; // version of the zuoyi-ppt Skill shipped with this server
    this.now = now;
    this.agents = new Map();
    if (file && fs.existsSync(file)) {
      try {
        for (const a of JSON.parse(fs.readFileSync(file, 'utf8')).agents || []) {
          // Declared profile and verification records survive restarts; presence and health do not.
          this.agents.set(a.agent_id, { ...this._blank(a.agent_id), ...a, last_seen: 0, state: 'offline', active_jobs: [], sessions_seen: {}, health: this._blank().health });
        }
      } catch { /* corrupt registry file: start empty, it is rebuilt by the next registrations */ }
    }
  }

  _blank(agent_id = null) {
    return {
      agent_id, name: agent_id, adapter: { type: 'custom', version: null }, client: { kind: null, version: null }, platform: null,
      capabilities: { declared: [], declared_by: 'implicit', verified: {} }, skills: [], max_concurrency: 1, sessions: [],
      tools_observed: [], registered_at: null, last_seen: 0, state: 'offline', active_jobs: [], sessions_seen: {},
      health: { completed: 0, failed: 0, timeouts: 0, consecutive_failures: 0, last_error: null },
    };
  }

  _persist() {
    if (!this.file) return;
    const agents = [...this.agents.values()].map(({ last_seen, state, active_jobs, sessions_seen, health, ...keep }) => keep);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ agents }, null, 1));
    fs.renameSync(tmp, this.file);
  }

  _changed(a) { this.emit('change', this.view(a)); }

  register(body = {}) {
    const id = String(body.agent_id || '');
    if (!ID_RE.test(id)) throw new RuntimeError('INVALID', 'agent_id required: letters, digits, . _ : - (max 80)');
    const a = this.agents.get(id) || this._blank(id);
    a.name = str(body.name, 80) || a.name || id;
    if (body.adapter) a.adapter = { type: ['mcp', 'cli', 'codex-app-server', 'custom'].includes(body.adapter.type) ? body.adapter.type : 'custom', version: str(body.adapter.version, 40) };
    if (body.client) a.client = { kind: str(body.client.kind, 40), version: str(body.client.version, 40) };
    if (body.platform !== undefined) a.platform = str(body.platform, 40);
    if (body.capabilities !== undefined) a.capabilities = { ...a.capabilities, declared: cleanCaps(body.capabilities), declared_by: 'agent' };
    if (body.skills !== undefined) a.skills = cleanSkills(body.skills);
    if (body.sessions !== undefined) a.sessions = cleanSessions(body.sessions);
    if (body.max_concurrency !== undefined) a.max_concurrency = Math.max(1, Math.min(8, parseInt(body.max_concurrency, 10) || 1));
    a.registered_at ||= new Date(this.now()).toISOString();
    this.agents.set(id, a);
    this.touch(id, { state: body.state || (a.state === 'offline' ? 'idle' : a.state) });
    this._persist();
    this._changed(a);
    return this.view(a);
  }

  /**
   * Presence. Unknown agents that only speak the old long-poll protocol are
   * registered implicitly as ppt_editing (they use the editing bridge).
   */
  touch(agent_id, { name, state, session_id, transport } = {}) {
    if (!ID_RE.test(String(agent_id || ''))) throw new RuntimeError('INVALID', 'agent_id required');
    let a = this.agents.get(agent_id);
    let changed = false;
    if (!a) {
      a = this._blank(agent_id);
      a.name = str(name, 80) || agent_id;
      a.capabilities = { declared: ['ppt_editing'], declared_by: 'implicit', verified: {} };
      a.registered_at = new Date(this.now()).toISOString();
      this.agents.set(agent_id, a);
      this._persist();
      changed = true;
    } else if (name && a.name === a.agent_id) { a.name = str(name, 80); }
    const wasOnline = this.isOnline(a);
    a.last_seen = this.now();
    if (state && state !== a.state) { a.state = state; changed = true; }
    if (!wasOnline) changed = true;
    if (session_id && ID_RE.test(session_id)) {
      if (!this.isSessionOnline(a, session_id)) changed = true;
      a.sessions_seen[session_id] = this.now();
    }
    if (transport && ['mcp', 'cli', 'bridge', 'studio', 'http'].includes(transport) && !a.tools_observed.includes(transport)) {
      a.tools_observed.push(transport); changed = true; this._persist();
    }
    if (changed) this._changed(a);
    else this.emit('pulse', { agent_id, last_seen: a.last_seen, state: a.state });
    return a;
  }

  get(agent_id) { return this.agents.get(agent_id) || null; }
  isOnline(a) { return !!a && this.now() - a.last_seen < AGENT_STALE_MS; }
  isSessionOnline(a, sid) { return !!a?.sessions_seen?.[sid] && this.now() - a.sessions_seen[sid] < SESSION_STALE_MS; }

  verify(agent_id, capability, evidence, by) {
    const a = this.agents.get(agent_id);
    if (!a) throw new RuntimeError('NOT_FOUND', `agent ${agent_id} is not registered`);
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(String(capability || ''))) throw new RuntimeError('INVALID', 'capability required');
    if (typeof evidence !== 'string' || evidence.trim().length < 8) throw new RuntimeError('INVALID', 'evidence required: say what was checked and where the proof is');
    a.capabilities.verified[capability] = { at: new Date(this.now()).toISOString(), evidence: evidence.slice(0, 500), by: str(by, 80) };
    this._persist();
    this._changed(a);
    return this.view(a);
  }

  /** Runtime evidence: the agent finished a job under its own id with applied revisions. */
  recordOutcome(agent_id, outcome, { job_id, revisions = 0, error } = {}) {
    const a = this.agents.get(agent_id);
    if (!a) return;
    if (outcome === 'completed') {
      a.health.completed++; a.health.consecutive_failures = 0;
      if (revisions > 0 && !a.capabilities.verified.ppt_editing) {
        a.capabilities.verified.ppt_editing = { at: new Date(this.now()).toISOString(), evidence: `runtime: job ${job_id} completed with ${revisions} applied revision(s) under this agent id`, by: 'runtime' };
        this._persist();
      }
    } else if (outcome === 'failed' || outcome === 'timeout') {
      a.health[outcome === 'failed' ? 'failed' : 'timeouts']++;
      a.health.consecutive_failures++;
      a.health.last_error = str(error, 300);
    }
    this._changed(a);
  }

  setActive(agent_id, jobKey, on) {
    const a = this.agents.get(agent_id);
    if (!a) return;
    a.active_jobs = on ? [...new Set([...a.active_jobs, jobKey])] : a.active_jobs.filter((k) => k !== jobKey);
    a.state = a.active_jobs.length ? 'working' : (this.isOnline(a) ? 'idle' : 'offline');
    this._changed(a);
  }

  skillStatus(s) {
    if (s.name !== 'zuoyi-ppt' || !this.skillVersion || !s.version) return 'unknown';
    return versionGte(s.version, this.skillVersion) ? 'current' : 'outdated';
  }

  view(a) {
    const { sessions_seen, ...rest } = a;
    return {
      ...rest,
      online: this.isOnline(a),
      healthy: a.health.consecutive_failures < UNHEALTHY_AFTER,
      skills: a.skills.map((s) => ({ ...s, status: this.skillStatus(s) })),
      sessions: a.sessions.map((s) => ({ ...s, online: this.isSessionOnline(a, s.session_id), verified: s.delivery === 'pull' && this.isSessionOnline(a, s.session_id) })),
      sessions_seen: Object.keys(sessions_seen).filter((sid) => this.isSessionOnline(a, sid)),
    };
  }
  list() { return [...this.agents.values()].map((a) => this.view(a)); }

  // ------------------------------------------------------------ routing rules

  /** Why `a` cannot take a job with this routing, or [] if it can. */
  exclusions(a, routing, { forManual = false } = {}) {
    const why = [];
    if (!this.isOnline(a)) why.push({ code: 'TARGET_OFFLINE', text: a.last_seen ? `离线 ${Math.round((this.now() - a.last_seen) / 60000)} 分钟` : '离线（本次启动后未出现）' });
    const caps = new Set([...a.capabilities.declared, ...Object.keys(a.capabilities.verified)]);
    const missCaps = (routing.required_capabilities || []).filter((c) => !caps.has(c));
    if (missCaps.length) why.push({ code: 'MISSING_CAPABILITY', text: `缺少能力：${missCaps.join('、')}` });
    for (const need of routing.required_skills || []) {
      const have = a.skills.find((s) => s.name === need.name);
      if (!have) why.push({ code: 'MISSING_SKILL', text: `未声明 Skill ${need.name}` });
      else if (need.min_version && !versionGte(have.version, need.min_version)) why.push({ code: 'MISSING_SKILL', text: `Skill ${need.name} 版本 ${have.version || '未知'} 低于 ${need.min_version}` });
    }
    if (routing.target_session_id && !this.isSessionOnline(a, routing.target_session_id)) {
      why.push({ code: 'SESSION_UNAVAILABLE', text: `会话 ${routing.target_session_id} 当前没有在等待任务（只支持拉取：该会话需正在用 session_id 轮询）` });
    }
    // Busy is temporary, so it is listed last: a blocked job names the lasting reason first.
    if (a.active_jobs.length >= a.max_concurrency) why.push({ code: 'TARGET_BUSY', text: `已有 ${a.active_jobs.length} 个任务，达到并发上限 ${a.max_concurrency}` });
    if (!forManual && a.health.consecutive_failures >= UNHEALTHY_AFTER) why.push({ code: 'UNHEALTHY', text: `连续 ${a.health.consecutive_failures} 次失败或超时` });
    return why;
  }

  /**
   * Auto selection: hard filter, then ordered comparison (no blended score).
   * Returns {winner, reason, candidates} — winner null means "nobody fits".
   */
  selectAuto(routing, { exclude = [] } = {}) {
    const need = routing.required_capabilities || [];
    const candidates = [];
    for (const a of this.agents.values()) {
      if (exclude.includes(a.agent_id)) { candidates.push({ agent_id: a.agent_id, name: a.name, eligible: false, reasons: ['上一次分配后未按时领取'] }); continue; }
      const why = this.exclusions(a, routing);
      candidates.push({ agent_id: a.agent_id, name: a.name, eligible: !why.length, reasons: why.map((w) => w.text) });
    }
    const pool = candidates.filter((c) => c.eligible).map((c) => this.agents.get(c.agent_id));
    const keys = [
      { label: '所需能力已验证', of: (a) => (need.length && need.every((c) => a.capabilities.verified[c]) ? 1 : 0) },
      { label: '正在等待任务', of: (a) => (a.state === 'listening' ? 1 : 0) },
      { label: '进行中的任务更少', of: (a) => -a.active_jobs.length },
      { label: '近期失败更少', of: (a) => -(a.health.failed + a.health.timeouts) },
      { label: '最近心跳更新', of: (a) => a.last_seen },
    ];
    pool.sort((x, y) => { for (const k of keys) { const d = k.of(y) - k.of(x); if (d) return d; } return x.agent_id < y.agent_id ? -1 : 1; });
    const winner = pool[0] || null;
    if (!winner) return { winner: null, reason: '没有合适的 Agent', candidates };
    let decided = pool.length === 1 ? '唯一满足条件的候选' : null;
    if (!decided) for (const k of keys) { if (k.of(pool[0]) !== k.of(pool[1])) { decided = k.label; break; } }
    const facts = [
      this.isOnline(winner) ? (winner.state === 'listening' ? '在线并在等待任务' : '在线') : null,
      need.length ? `具备 ${need.map((c) => `${c}${winner.capabilities.verified[c] ? '（已验证）' : '（声明）'}`).join('、')}` : null,
      ...(routing.required_skills || []).map((s) => { const h = winner.skills.find((x) => x.name === s.name); return h ? `${h.name} ${h.version || ''}`.trim() : null; }),
      `当前 ${winner.active_jobs.length} 个任务`,
    ].filter(Boolean);
    return { winner, reason: `${decided || '按 agent_id 排序'}：${facts.join('；')}`, candidates };
  }
}
