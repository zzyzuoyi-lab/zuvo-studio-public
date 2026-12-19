// Live stage status is separate from deck state. Receipts describe this
// visible tab only. A presenter window or thumbnail never confirms an edit.
import { S, $, api, esc, agentName, curSlide, slideIndex, assetUrl, invalidate, onRender, toast, openSheet } from './core.js';
import { schedule, applyAnimation } from './motion.js';

let observed = null, preview = null, background = null;
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const post = body => ({ method: 'POST', body: JSON.stringify(body) });
const jobFor = s => S.jobs.find(j => j.id === s?.job_id);

export function receiveStage(stage) {
  stopPreview();
  observed = null;
  S.live = stage && { ...stage, local: 'received' };
  const job = jobFor(stage);
  if (job) {
    job.stage = stage;
    job.revisions ||= [];
    if (!job.revisions.includes(stage.revision)) job.revisions.push(stage.revision);
  }
  invalidate('live', 'feed');
}
export function noteJob(job) {
  if (job.stage?.state === 'working' && ['claimed','running'].includes(job.status)) {
    stopPreview();
    S.live = { ...job.stage, local: 'working' };
  }
  invalidate('live');
}

export function describeJob(j) {
  const t = j.stage;
  const pending = j.pending_feedback || [];
  const review = j.quality_review;
  const warnings = review && [...new Set(review.issues.map(i => i.message))];
  const canSend = ['claimed', 'running'].includes(j.status);
  const waiting = ['assigned', 'queued', 'blocked'].includes(j.status);
  const title = (t && !waiting) ? (t.state === 'working' ? '正在处理' : '已提交') + ' · ' + esc(t.name) : waiting ? '待开始' : '准备中';
  return `<div class="live-job"><span>${esc(j.id)}${waiting || canSend ? ' · ' + title : ''}</span>
    ${canSend ? '<button class="link" data-feedback="' + esc(j.id) + '">补充要求</button>' : ''}</div>
    ${warnings?.length ? '<details class="live-note"><summary>r' + review.revision +
      ' 创作检查未通过 · ' + warnings.length + ' 类待修正</summary>' +
      warnings.map(m => '<p>' + esc(m) + '</p>').join('') + '</details>' : ''}
    ${pending.map(f => '<div class="live-note">' + (canSend ? '待确认' : '未处理') + ' · ' + esc(f.text) + '</div>').join('')}`;
}

export function feedback(id) {
  const project = S.projectId;
  const { host, close } = openSheet(`<h2>补充当前任务</h2>
    <p class="dim">保留已提交的内容。Agent 需读完并确认后，才能提交下一阶段。修改范围保持不变。</p>
    <textarea id="liveNote" aria-label="补充要求" rows="4" maxlength="2000" autofocus></textarea>
    <div class="sheet-acts"><button class="btn" data-close>取消</button><button class="btn primary" id="sendNote">发送补充</button></div>`);
  const btn = $('#sendNote', host);
  btn.onclick = async () => {
    const text = $('#liveNote', host).value.trim();
    if (!text || project !== S.projectId) return;
    btn.disabled = true;
    try {
      await api('/projects/' + encodeURIComponent(project) + '/jobs/' + encodeURIComponent(id) + '/feedback', post({ text }));
      if (host.contains(btn)) close();
    } catch (e) { btn.disabled = false; toast(e.message, { kind: 'err' }); }
  };
}

// Called only at the end of a successful keyed canvas render. Wait for assets
// and a paint opportunity, then recheck the exact document and visible slide.
export async function afterCanvas(stage, slide) {
  const live = S.live;
  if (preview && (preview.slide !== slide?.id || preview.revision !== S.store.base.revision || S.store.pending.length || S.store.draft.size)) stopPreview();
  if (!live || live.state !== 'committed' || live.local === 'rendered' || observed === live || !slide) return;
  const project = S.projectId, studio = S.studioId;
  const eligible = () => S.live === live && S.connected && !document.hidden && project === S.projectId &&
    studio === S.studioId && S.seq >= live.seq && S.store.base.revision === live.revision &&
    S.slideId === live.slide_id && stage.dataset.slideId === live.slide_id &&
    !S.store.pending.length && !S.store.draft.size && stage.getClientRects().length > 0;
  if (!eligible()) return;
  observed = live;
  try {
    const waiting = [...stage.querySelectorAll('img')].filter(img => !img.complete || !img.naturalWidth).map(img => img.decode());
    if (slide.background?.image) {
      const url = assetUrl(slide.background.image);
      if (background?.url !== url) {
        const img = new Image();
        img.src = url;
        background = { url, ready: img.decode() };
      }
      waiting.push(background.ready);
    }
    await Promise.all([...waiting, document.fonts.ready]);
    // Wait for Studio's actual entrance, not a fixed sleep. Reduced motion
    // has no entrance; unrelated and looping effects are never awaited.
    const appearing = stage.getAnimations({ subtree: true }).filter(a => a.animationName === 'zp-appear');
    await Promise.allSettled(appearing.map(a => a.finished));
    await frame();
    await frame();
    if (!eligible()) return;
    live.paintedAt = Date.now();
    live.local = 'rendered';
    invalidate('live');
    const ack = { studio_id: studio, revision: live.revision, seq: live.seq, slide_id: live.slide_id };
    const r = await api('/projects/' + encodeURIComponent(project) + '/render-ack', post(ack));
    live.confirmed = r.accepted;
  } catch (e) {
    if (eligible()) {
      if (live.local !== 'rendered') live.local = 'failed';
      live.confirmed = false;
    }
  } finally {
    if (observed === live) observed = null;
    invalidate('live');
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) invalidate('canvas'); });

function stopPreview() {
  if (!preview) return;
  const p = preview;
  preview = null;
  for (const [el, handler] of p.nodes) {
    el.removeEventListener('animationstart', handler);
    el.classList.remove('zm-run');
    for (const k of [...el.style]) if (k.startsWith('animation-') || k.startsWith('--zm-')) el.style.removeProperty(k);
  }
  invalidate('live');
}

function playMotion(live) {
  if (preview) return stopPreview();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    toast('系统已启用减少动态效果，本次未播放。'); return;
  }
  const slide = curSlide();
  if (live !== S.live || slide?.id !== live.slide_id || S.store.base.revision !== live.revision) return;
  const items = new Map();
  let start = 0;
  for (const group of schedule(slide)) {
    for (const it of group.items) for(const id of it.members || [it.id]) {
      const el = $('#stage [data-id="' + CSS.escape(id) + '"]');
      if (!el) continue;
      if (!items.has(el)) items.set(el, []);
      items.get(el).push({ ...it, start: start + it.start });
    }
    start += Math.max(0, ...group.items.map(i => i.start + (i.span ?? i.duration)));
  }
  if (!items.size) return;
  live.played = false;
  live.finished = false;
  const run = preview = { slide: slide.id, revision: live.revision, nodes: [] };
  for (const [el, tracks] of items) {
    const handler = e => {
      if (preview !== run || !e.animationName.startsWith('zm-')) return;
      live.played = true;
      invalidate('live');
    };
    run.nodes.push([el, handler]);
    el.addEventListener('animationstart', handler);
    el.classList.add('zm-run');
    applyAnimation(el, tracks);
  }
  const effects = run.nodes.flatMap(([n]) => n.getAnimations().filter(a => a.animationName.startsWith('zm-')));
  Promise.allSettled(effects.map(a => a.finished)).then(states => {
    if (preview !== run) return;
    live.finished = states.length > 0 && states.every(s => s.status === 'fulfilled');
    stopPreview();
  });
  invalidate('live');
}

onRender('live', () => {
  const host = $('#liveStage'), s = S.live;
  host.hidden = !s;
  if (!s) { host.replaceChildren(); return; }
  const j = jobFor(s), i = s.slide_id ? slideIndex(s.slide_id) : -1;
  const status = { cancelled: '已取消', failed: '任务失败', needs_input: '等待回复', completed: '任务已完成' }[j?.status];
  const stage = s.local === 'working' ? status || '执行中' : s.local === 'failed' ? '资源加载失败' :
    s.local === 'rendered' ? '本页已渲染' : !s.slide_id ? '无对应画布' : s.revision < S.store.base.revision ? '已被新修订替代' : '已接收，等待画布';
  const current = s.local === 'rendered' && s.slide_id === S.slideId && s.revision === S.store.base.revision;
  const canPlay = current && curSlide()?.elements.some(e => e.motion);
  const transition = current && i > 0 && curSlide()?.transition;
  const playback = preview && s.played ? '正在预览' : s.finished ? '动画已播放' :
    s.played ? '预览已停止' : s.motion ? '动画已写入' : '本页动画';
  host.innerHTML = `<div class="live-row"><b>${esc(agentName(s.agent_id))}</b><span>${i >= 0 ? '第 ' + (i + 1) + ' 页' : s.slide_id ? esc(s.slide_id) : '整份 PPT'}</span>
    <span class="live-tag">${status || (j?.pending_feedback?.length ? '等待确认' : stage)}</span></div>
    <strong>${esc(s.name)}</strong>
    ${j ? '<div class="live-id">' + esc(j.id) + '</div>' : ''}
    <div class="live-sub">${s.seq ? '已提交 r' + s.revision + ' · 已接收 #' + s.seq + ' · ' + stage : (status || '执行中')}${s.confirmed === false ? ' · 未回执' : ''}</div>
    ${s.motion || canPlay ? '<div class="live-row"><span>' + playback + '</span>' +
      (canPlay ? '<button class="link" id="livePreview">' + (preview ? '停止预览' : '预览本页动画') + '</button>' : '') + '</div>' : ''}
    ${transition ? '<a class="link" id="liveTransition" target="_blank" rel="noopener">从上一页预览切换 ↗</a>' : ''}`;
  if (transition) $('#liveTransition').href = '/present?' + new URLSearchParams({project:S.projectId, slide:i, to:i+1, preview:1});
  if (canPlay) $('#livePreview').onclick = () => playMotion(s);
});
