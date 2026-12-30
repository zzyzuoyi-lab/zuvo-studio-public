// Project-local, ephemeral render rendezvous. Only the final *document*
// event of a commit can be acknowledged. ACKs never add events or revisions.
import { RuntimeError } from './deck.js';

// A font migration is a single reversible operation. Keep all normal plan,
// lock, revision, job scope and copy checks in Project.apply.
function sameFontChange(ops) {
  const font=ops[0]?.props?.fontFace;
  if(font!==null && (typeof font!=='string'||!font.trim()))return false;
  return ops.every(op=>op.op==='update_element'&&op.z===undefined&&
    op.props?.fontFace===font&&Object.keys(op.props).length===1);
}

export function describeStage(batch, result) {
  if (batch.stage === undefined) return null;
  const name = batch.stage;
  if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new RuntimeError('INVALID', 'stage must be 1–100 characters');
  const ids = new Set(result.events.map(e => e.slide_id).filter(Boolean));
  if (ids.size>1&&!sameFontChange(batch.ops))throw new RuntimeError('STAGE_SCOPE',
    '跨页批量操作仅允许统一设置或清除 fontFace。文字、位置及版式修改请按页分批提交。',{slide_ids:[...ids]});
  if (!batch.job_id && batch.base_revision == null && batch.ops.some(op =>
    ['update_element','delete_element','set_slide','delete_slide','move_slide'].includes(op.op))) {
    throw new RuntimeError('INVALID_BATCH', 'Read the project and pass base_revision when editing an existing slide outside a job');
  }
  const last = result.events.at(-1);
  if (!last) throw new RuntimeError('INVALID_BATCH', 'A stage needs at least one change');
  const slide = ids.size===1 ? [...ids][0] : null;
  return {
    name: name.trim(), state: 'committed', revision: result.revision, seq: last.seq,
    job_id: batch.job_id || null, agent_id: batch.actor.id,
    slide_id: result.deck.slides.some(s => s.id === slide) ? slide : null,
    ...(ids.size>1?{slide_ids:[...ids],batch_kind:'fontFace'}:{}),
    element_ids: [...new Set(result.events.map(e => e.element_id).filter(Boolean))],
    motion: batch.ops.some(op => !!(op.element?.motion || op.props?.motion || op.transition || op.props?.transition)),
  };
}

export class LiveCanvas {
  constructor() {
    this.sessions = new Map();
    this.waiters = new Map();
    this.latest = null;
  }
  // Studio membership is bound to the lifetime of its project SSE connection.
  connect(id) {
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) return () => {};
    const instance = {};
    this.sessions.set(id, instance);
    return () => {
      if (this.sessions.get(id) !== instance) return;
      this.sessions.delete(id);
      if (!this.sessions.size) for (const w of this.waiters.values()) w.finish('no_studio');
    };
  }
  check(actor) {
    if (actor?.kind === 'agent' && this.waiters.has(actor.id)) {
      throw new RuntimeError('STAGE_IN_FLIGHT', 'Await the previous stage receipt before writing again');
    }
  }
  advance(stage) {
    // A later commit supersedes the exact frame. Never acknowledge rN from rN+1.
    for (const w of this.waiters.values()) w.finish('superseded');
    this.latest = stage;
  }
  cancel(id) {
    for (const w of this.waiters.values()) if (w.stage.job_id === id) w.finish('cancelled');
  }
  wait(stage, timeout, signal) {
    const t = Date.now();
    return new Promise(resolve => {
      const abort = () => finish('disconnected');
      let timer;
      const finish = (status, studio_id) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        this.waiters.delete(stage.agent_id);
        resolve({ status, revision: stage.revision, seq: stage.seq, slide_id: stage.slide_id,
          waited_ms: Date.now() - t, ...(studio_id ? { studio_id, policy: 'first_visible' } : {}) });
      };
      if (!this.sessions.size) return finish('no_studio');
      if (signal?.aborted) return abort();
      if (!stage.slide_id) return finish('no_canvas');
      if (this.latest !== stage) return finish('superseded');
      this.waiters.set(stage.agent_id, { stage, finish });
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => finish('timed_out'), timeout);
    });
  }
  acknowledge({ studio_id, seq, revision, slide_id }) {
    const s = this.latest;
    if (!s?.slide_id || !this.sessions.has(studio_id) || s.seq !== seq || s.revision !== revision || s.slide_id !== slide_id) return { accepted: false };
    const waiter = this.waiters.get(s.agent_id);
    if (waiter?.stage === s) waiter.finish('rendered', studio_id);
    return { accepted: true };
  }
}

// A render timeout is a successful commit with an unconfirmed frame. It
// must never look like a rejected write that the caller should repeat.
export async function commitStage(project, batch, options, signal) {
  const { stage, wait_for_render = stage !== undefined, render_timeout_ms = 3000 } = options;
  if (typeof wait_for_render !== 'boolean' || !Number.isInteger(render_timeout_ms) || render_timeout_ms < 1 || render_timeout_ms > 15000) {
    throw new RuntimeError('INVALID', 'Expected wait_for_render boolean and render_timeout_ms in 1..15000');
  }
  if ((stage !== undefined || wait_for_render) && batch.actor?.kind !== 'agent') throw new RuntimeError('INVALID', 'Stages require an agent');
  const name = stage === undefined && wait_for_render ? batch.summary || '更新页面' : stage;
  const receipt = project.apply({ ...batch, stage: name });
  if (wait_for_render) receipt.render = await project.live.wait(receipt.stage, render_timeout_ms, signal);
  if (receipt.stage && batch.job_id) {
    const job = project.jobs.find(j => j.id === batch.job_id);
    receipt.job_status = job.status;
    receipt.selected_recipe = job.animation_brief?.recipe_id || project.deck.theme.motion_recipe || null;
    receipt.pending_feedback = job.pending_feedback || [];
  }
  return receipt;
}
