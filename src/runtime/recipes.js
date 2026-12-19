// Tutorial technique library (Task 37). Recipes are Markdown files with a small
// front matter under skills/zuoyi-ppt/references/tutorial-techniques/. The server
// reads them so it can (1) hand an agent the full body of a recipe and (2) prove
// later that the body was actually fetched: every load returns a load_token bound
// to the agent, the recipe id and the body hash. Reading INDEX.md gives no token.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeError } from './deck.js';

export const DEFAULT_RECIPE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../skills/zuoyi-ppt/references/tutorial-techniques');
export const RECIPE_ID_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;
const LIST_KEYS = new Set(['page_types', 'tasks', 'sources', 'needs', 'tags']);
export const RECIPE_STATUSES = ['manual-only', 'documented', 'prototype', 'implemented', 'verified'];

// Tiny front-matter reader: `key: value` and `key: [a, b]` lines only.
export function parseRecipe(text, file = '') {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    let v = kv[2].trim();
    if (LIST_KEYS.has(kv[1])) v = v.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else v = v.replace(/^["']|["']$/g, '');
    meta[kv[1]] = v;
  }
  if (!meta.id || !RECIPE_ID_RE.test(meta.id)) throw new Error(`${file}: bad recipe id ${meta.id}`);
  if (!meta.title) throw new Error(`${file}: recipe ${meta.id} has no title`);
  if (meta.status && !RECIPE_STATUSES.includes(meta.status)) throw new Error(`${file}: bad status ${meta.status}`);
  const body = m[2].trim();
  return { ...meta, category: meta.category || meta.id.split('.')[0], body, hash: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16), file };
}

export class RecipeLibrary {
  constructor(dir = DEFAULT_RECIPE_DIR, { secretFile } = {}) {
    this.dir = dir;
    this.secretFile = secretFile || null;
    this._secret = null;
    this.reload();
  }
  reload() {
    const out = new Map();
    const walk = (d) => {
      if (!fs.existsSync(d)) return;
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, ent.name);
        if (ent.isDirectory()) walk(p);
        else if (ent.name.endsWith('.md') && ent.name !== 'INDEX.md' && ent.name !== 'README.md') {
          const r = parseRecipe(fs.readFileSync(p, 'utf8'), path.relative(this.dir, p));
          if (out.has(r.id)) throw new Error(`duplicate recipe id ${r.id} (${r.file}, ${out.get(r.id).file})`);
          out.set(r.id, r);
        }
      }
    };
    walk(this.dir);
    this.recipes = out;
    this.loadedAt = Date.now();
    return this;
  }
  get secret() {
    if (this._secret) return this._secret;
    if (this.secretFile && fs.existsSync(this.secretFile)) this._secret = fs.readFileSync(this.secretFile, 'utf8').trim();
    if (!this._secret) {
      this._secret = crypto.randomBytes(24).toString('hex');
      if (this.secretFile) { fs.mkdirSync(path.dirname(this.secretFile), { recursive: true }); fs.writeFileSync(this.secretFile, this._secret); }
    }
    return this._secret;
  }
  has(id) { return this.recipes.has(id); }
  get(id) { return this.recipes.get(id) || null; }
  /** The routing table: ids and summaries only. Loading this gives no load_token. */
  index() {
    return [...this.recipes.values()].sort((a, b) => a.id.localeCompare(b.id)).map((r) => ({
      id: r.id, title: r.title, category: r.category, summary: r.summary || '', page_types: r.page_types || [], tasks: r.tasks || [],
      sources: r.sources || [], status: r.status || 'documented', needs: r.needs || [],
    }));
  }
  token(id, agentId) {
    const r = this.get(id);
    if (!r) return null;
    return crypto.createHmac('sha256', this.secret).update(`${agentId || ''}|${id}|${r.hash}`).digest('hex').slice(0, 24);
  }
  /** Full bodies plus proof of loading. */
  load(ids, agentId) {
    if (!Array.isArray(ids) || !ids.length) throw new RuntimeError('INVALID', 'ids is required');
    return ids.slice(0, 20).map((id) => {
      const r = this.get(id);
      if (!r) throw new RuntimeError('RECIPE_UNKNOWN', `recipe ${id} does not exist; pick one from the tutorial-techniques INDEX`);
      const { body, file, ...meta } = r;
      return { ...meta, body, load_token: this.token(id, agentId) };
    });
  }
  checkToken(id, agentId, token) { return !!token && token === this.token(id, agentId); }
}
