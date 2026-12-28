// Interactive tutorials (APP-026b): short walkthroughs on the real Studio
// controls. Each step highlights a live control, says why and what to do, and
// moves on only when the real state shows it was done (a selection, a deck
// change, a server-confirmed export or import). "Skip" is explicit and is
// recorded as skipped, never as done. Content-changing tutorials run in a
// practice project unless the person chooses the current one (then every
// step is an ordinary undoable edit). Progress lives in localStorage only.
import { S, $, esc, MOD, view, curSlide, api, toast } from './core.js';
import * as A from './actions.js';
import { isBackdrop } from './select.js';
import { onboardingItem, startOnboarding } from './onboarding.js';

const KEY = 'zppt.tours';
const hooks = { switchProject: null, setTab: null };
export function setupTours(h) { Object.assign(hooks, h); }

// ---------------------------------------------------------------- state helpers
const els = () => curSlide()?.elements || [];
const byId = (id) => els().find((e) => e.id === id);
const content = () => els().filter((e) => !isBackdrop(e) && !e.locked);
const inPractice = () => S.practice;
const sel = () => S.selection;
const q = (s) => document.querySelector(s);
const hit = (id) => (id ? q(`#overlay .hit[data-id="${CSS.escape(id)}"]`) : null);
const field = (label) => [...document.querySelectorAll('#inspector .f')].find((f) => f.offsetParent && f.querySelector('.f-l')?.textContent.trim() === label) || null;
const designOpen = () => q('[data-tab="design"]')?.classList.contains('on') && !q('#panel')?.classList.contains('collapsed');
const pos = (ids) => Object.fromEntries(ids.map((id) => [id, byId(id) ? `${byId(id).x},${byId(id).y}` : null]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// one picked element of the practice deck, or the first fitting one in the person's own deck
const pick = (practiceId, pred = () => true) => (inPractice() && byId(practiceId) ? practiceId : content().find(pred)?.id || null);
const textId = () => pick('tp_title', (e) => e.type === 'text');
const cardIds = () => (inPractice() ? ['tp_card1', 'tp_card2', 'tp_card3'].filter(byId) : []);
const union = (nodes) => {
  const r = nodes.filter(Boolean).map((n) => n.getBoundingClientRect()).filter((b) => b.width);
  if (!r.length) return null;
  const x = Math.min(...r.map((b) => b.x)), y = Math.min(...r.map((b) => b.y));
  const right = Math.max(...r.map((b) => b.right)), bottom = Math.max(...r.map((b) => b.bottom));
  return { x, y, left: x, top: y, right, bottom, width: right - x, height: bottom - y };
};
const canvasTarget = () => q('#viewport');
const selectedNode = () => (sel().length === 1 ? hit(sel()[0]) : union(sel().map(hit)));

// ---------------------------------------------------------------- the tutorials
// step: { title, why, do, target(ctx) -> Element | rect | null, enter?(ctx), check(ctx) -> bool, lost?, fresh? }
// fresh: the step asks for a new selection, so a leftover one is dropped when it starts (no content changes).
export const TOURS = [
  {
    id: 'create', name: '创建 PPT 和页面', practice: false,
    steps: [
      { title: '新建一份演示文稿', why: '所有内容都放在一个项目里，导出时就是一份 .pptx。', do: '点左上角的「创建 PPT」。',
        target: () => q('#newDeck'), check: () => !!q('#sheet.on #npForm') },
      { title: '起名并创建', why: '名字会出现在网址和导出的文件名里，可以直接用默认的。', do: '点「创建空白 PPT」。（写了要求的话会交给 Agent 生成整份。）',
        target: () => q('#sheet.on #npGo') || q('#newDeck'), enter: (c) => { c.project = S.projectId; },
        check: (c) => !!S.projectId && S.projectId !== c.project && !q('#sheet.on'), lost: '创建窗口关掉了。点「创建 PPT」重新打开。' },
      { title: '加一页', why: '空项目没有页面，先加一页才能放内容。', do: '点左下角的「新页面」（或按 ' + MOD + ' Enter）。',
        target: () => q('#addSlide'), enter: (c) => { c.slides = view()?.slides.length || 0; }, check: (c) => (view()?.slides.length || 0) > c.slides },
    ],
  },
  {
    id: 'select', name: '选择、强制框选和多选', practice: true,
    steps: [
      { fresh: true, title: '单击选中一个对象', why: '先选中，才能移动、修改或交给 Agent 改。', do: '在画布上单击标题文字。',
        target: () => hit(textId()) || canvasTarget(), check: () => sel().length === 1 && (!inPractice() || sel()[0] === 'tp_title') },
      { title: '压在图片上也能框选', why: '整页铺满图片时，普通拖动会拖走图片。按住 ' + MOD + ' 再拖，就一定是框选，背景图不会被框进来。', do: `按住 ${MOD}，从图片上拖一个框，框住下面的卡片，再松开。`,
        target: () => union(cardIds().map(hit)) || canvasTarget(), enter: (c) => { c.since = Date.now(); },
        check: (c) => c.saw('marquee', (d) => d.force && d.ids.length >= 2) && sel().length >= 2 },
      { title: '加选和减选', why: '在已选的基础上加一个或去掉一个，不用重新框。', do: '按住 Shift，单击标题，把它加进来。',
        target: () => hit(textId()) || canvasTarget(), enter: (c) => { c.before = [...sel()]; },
        check: (c) => sel().length === c.before.length + 1 && c.before.every((id) => sel().includes(id)) },
      { title: '取消选择', why: '什么都不选时，Agent 改的是整页。', do: '按 Esc，或单击画布外面的灰色区域。',
        target: () => canvasTarget(), check: () => sel().length === 0 },
    ],
  },
  {
    id: 'text', name: '改文字', practice: true,
    steps: [
      { title: '进入文字编辑', why: '文字直接在页面上改，看到的就是最终效果。', do: '双击标题文字。',
        target: () => hit(textId()) || canvasTarget(), enter: (c) => { c.id = textId(); c.text = byId(c.id)?.text; }, check: () => !!q('.inline-editor') },
      { title: '改几个字', why: '改完会马上保存，按 ' + MOD + ' Z 可以撤销。', do: `随便改几个字，然后单击画布外面或按 ${MOD} Enter 完成。`,
        target: () => q('.inline-editor') || hit(textId()), check: (c) => !q('.inline-editor') && byId(c.id) && byId(c.id).text !== c.text,
        lost: '编辑框关掉了，文字没变。双击标题再试一次。' },
    ],
  },
  {
    id: 'objects', name: '形状和图片', practice: true,
    steps: [
      { fresh: true, title: '选中已有形状', why: '导入或生成的形状可以直接编辑。', do: '单击画布上的一个形状。',
        target: () => hit(pick('tp_card2', e => e.type === 'shape')) || canvasTarget(),
        check: () => sel().length === 1 && byId(sel()[0])?.type === 'shape' },
      { title: '再制这个形状', why: '副本会保留原来的颜色和大小。', do: '右键单击形状，选择「再制」。',
        target: () => q('#menu.on') || selectedNode() || canvasTarget(), enter: (c) => { c.shapes = els().filter((e) => e.type === 'shape').map((e) => e.id); },
        check: (c) => els().some((e) => e.type === 'shape' && !c.shapes.includes(e.id)), lost: '请先选中一个形状。' },
      { title: '拖到合适的位置', why: '拖动时会自动吸附到页面中线和其他对象的边上（按住 Alt 不吸附）。', do: '把副本拖到别的地方。',
        target: (c) => hit(c.shape) || canvasTarget(), enter: (c) => { c.shape = els().filter((e) => e.type === 'shape').at(-1)?.id; c.at = pos([c.shape]); },
        check: (c) => !!byId(c.shape) && !same(pos([c.shape]), c.at) },
      { title: '调整图片', why: '图片的不透明度、亮度、裁剪、圆角都在右侧「设计」面板里。', do: '单击选中右边的照片，在「设计」里把「不透明」改小（比如 60）。',
        target: (c) => (sel()[0] !== c.photo ? hit(c.photo) || canvasTarget() : !designOpen() ? q('[data-tab="design"]') : field('不透明') || q('#inspector')),
        enter: (c) => { c.photo = pick('tp_photo', (e) => e.type === 'image'); c.op = byId(c.photo)?.opacity ?? 1; },
        check: (c) => (byId(c.photo)?.opacity ?? 1) < c.op, lost: '这一页没有图片。用工具条的「图片」插入一张，再试一次。' },
    ],
  },
  {
    id: 'layers', name: '图层顺序', practice: true,
    steps: [
      { fresh: true, title: '选中一个被挡住的对象', why: '后放的对象在上面。图层顺序决定谁挡住谁。', do: '单击选中最左边的黄色卡片。',
        target: () => hit(pick('tp_card1')) || canvasTarget(), check: () => sel().length === 1 && (!inPractice() || sel()[0] === 'tp_card1') },
      { title: '置于顶层', why: '置于顶层后它会盖住其他对象；动画也按这个顺序播放。', do: `右键它，选「置于顶层」（或按 ${MOD} Shift ]）。`,
        target: () => q('#menu.on') || selectedNode() || canvasTarget(), enter: (c) => { c.order = els().map((e) => e.id).join(); },
        check: (c) => sel().length === 1 && els().at(-1)?.id === sel()[0] && els().map((e) => e.id).join() !== c.order },
    ],
  },
  {
    id: 'motion', name: '添加动画', practice: true,
    steps: [
      { fresh: true, title: '选中要动的对象', why: '动画加在对象上：进入、强调、路径、退出都可以叠加。', do: '单击选中一张卡片。',
        target: () => union(cardIds().map(hit)) || canvasTarget(), check: () => sel().length === 1 },
      { title: '选一个动画效果', why: '这里设置的动画在网页演示和导出的 PPTX 里是同一条时间线。', do: '在右侧「设计」→「动画」里选一个效果，比如「浮入」。',
        target: () => (!designOpen() ? q('[data-tab="design"]') : field('动画') || field('第 1 个动画') || q('#inspector')),
        enter: (c) => { c.id = sel()[0]; c.m = JSON.stringify(byId(c.id)?.motion || null); },
        check: (c) => !!byId(c.id)?.motion && JSON.stringify(byId(c.id).motion) !== c.m, lost: '先选中一张卡片。' },
      { title: '播放看看', why: '演示会在新窗口里播放这一页的动画。', do: '点右上角的「演示」（或按 F5）。',
        target: () => q('#presentBtn'), enter: (c) => { c.since = Date.now(); }, check: (c) => c.saw('present') },
    ],
  },
  {
    id: 'undo', name: '撤销和重做', practice: true,
    steps: [
      { fresh: true, title: '先改一下', why: '每一步修改都会记下来，可以撤销，也可以重做。', do: '选中一张卡片，按方向键移动它（Shift + 方向键一次 10 px）。',
        target: () => union(cardIds().map(hit)) || canvasTarget(), enter: (c) => { c.ids = content().map((e) => e.id); c.at0 = pos(c.ids); },
        check: (c) => !same(pos(c.ids), c.at0) && !S.store?.draft?.size && !S.store?.pending?.length },
      { title: '撤销', why: '撤销会回到上一步，Agent 的修改也一样能撤销。', do: `点顶栏的「撤销」（或按 ${MOD} Z）。`,
        target: () => q('#undoBtn'), enter: (c) => { c.at1 = pos(c.ids); }, check: (c) => same(pos(c.ids), c.at0) },
      { title: '重做', why: '撤销过头了，用重做找回来。', do: `点「重做」（或按 ${MOD} Shift Z）。`,
        target: () => q('#redoBtn'), check: (c) => same(pos(c.ids), c.at1) },
    ],
  },
  {
    id: 'video', name: '视频背景和播放', practice: true,
    steps: [
      { title: '导入背景视频', why: '本地视频最多 200 MB，推荐 H.264 / AAC MP4。标题和遮罩仍可独立编辑。', do: '点视频按钮，选「导入背景视频」，再选本地文件。',
        target: () => q('[data-ins="video"]'), enter: c => { c.previous = els().map(e => e.id); },
        check: c => els()[0]?.type === 'video' && els()[0].layer === 'background' && !c.previous.includes(els()[0].id) },
      { title: '调整画面', why: '填满会裁去边缘，完整显示保留整幅画面。', do: '在设计面板的视频设置里点「完整显示」。',
        target: () => designOpen() ? q('.video-controls') : q('[data-tab="design"]'),
        check: () => els()[0]?.type === 'video' && els()[0].fit === 'contain' },
      { title: '选择封面', why: '封面在播放前显示。播放选项可切换静音和循环。', do: '点「选择封面」，选一张 PNG 或 JPG。',
        target: () => designOpen() ? q('.video-poster') : q('[data-tab="design"]'), check: () => !!els()[0]?.poster },
      { title: '预览背景', why: '可在视频上叠加半透明矩形与标题。浏览器可能限制有声自动播放。', do: '点「演示」查看播放。完成后可用「导出」在 PowerPoint 检查。',
        target: () => q('#presentBtn'), check: c => c.saw('present') },
    ],
  },
  {
    id: 'io', name: '导出和导入 PPTX', practice: false,
    steps: [
      { title: '导出 PPTX', why: '导出的文件在 PowerPoint 里每一页都能继续编辑，动画是 PowerPoint 原生动画。', do: `点右上角的「导出」（或按 ${MOD} E）。文件会下载到你的电脑。`,
        target: () => q('#exportBtn'), enter: (c) => { c.since = Date.now(); }, check: (c) => c.saw('exported'), lost: '这个项目还没有页面。先加一页再导出。' },
      { title: '打开导入', why: '已有的 .pptx 导入后会还原成可以编辑的文字、形状、图片、表格和图表，原文件不变。', do: '点「创建 PPT」，再点「已有 PPT？导入 .pptx」。也可以把文件直接拖到画布上。',
        target: () => q('#sheet.on #npImport') || q('#newDeck'), enter: (c) => { c.since = Date.now(); }, check: (c) => c.saw('pick-pptx') || !!q('#sheet.on #impGo') },
      { title: '选文件并导入', why: '可以就用刚才导出的那份试试：导入后编辑记录也会恢复。', do: '选一个 .pptx，然后点「导入」。',
        target: () => q('#sheet.on #impGo') || q('#newDeck'), check: (c) => c.saw('imported'), lost: '还没选文件。点「创建 PPT」→「已有 PPT？导入 .pptx」。' },
    ],
  },
];

// ---------------------------------------------------------------- progress (localStorage only)
export function progress() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function saveProgress(id, patch) {
  const all = progress(); all[id] = { ...(all[id] || {}), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
}
export function tourStatus(id) {
  const p = progress()[id];
  if (!p) return { label: '没做过', kind: 'new' };
  if (p.done) return { label: p.skipped?.length ? `做完了（跳过 ${p.skipped.length} 步）` : '做完了', kind: 'done' };
  return { label: `做到第 ${(p.step || 0) + 1} 步`, kind: 'paused', step: p.step || 0 };
}

// ---------------------------------------------------------------- engine
let run = null, intro = null;
const events = [];
const note = (kind, detail = {}) => { events.push({ kind, detail, at: Date.now() }); if (events.length > 50) events.shift(); };
addEventListener('zppt:marquee', (e) => note('marquee', e.detail));
addEventListener('zppt:exported', (e) => note('exported', e.detail));
addEventListener('zppt:imported', (e) => note('imported', e.detail));
addEventListener('zppt:pick-pptx', () => note('pick-pptx'));
document.addEventListener('click', (e) => { if (e.target.closest?.('#presentBtn')) note('present'); }, true);
addEventListener('keydown', (e) => { if (e.key === 'F5') note('present'); }, true);

const spot = document.createElement('div'); spot.className = 'tour-spot';
const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite');
document.body.append(spot, card);

export const activeTour = () => intro?.status() || (run ? { id: run.tour.id, step: run.i, total: run.tour.steps.length } : null);

export async function startTour(id, { fromStep = 0, where = null, automatic = false } = {}) {
  if (id === 'onboarding') {
    if (!S.store) return;
    stopTour({keep:true});
    intro = startOnboarding({card,spot,fromStep,automatic,placeTarget,setTab:hooks.setTab,stop:stopTour,
      saved:progress().onboarding,save:patch=>saveProgress('onboarding',patch)});
    return;
  }
  const tour = TOURS.find((t) => t.id === id); if (!tour) return;
  stopTour({ keep: true });
  if (tour.practice && !inPractice() && where == null) return askWhere(tour, fromStep);
  if (tour.practice && where === 'practice') {
    try {
      const { project } = await api('/tutorial/practice', { method: 'POST', body: '{}' });
      await hooks.switchProject?.(project);
    }
    catch (e) { toast(`练习项目没建好：${e.message}`, { kind: 'err' }); return; }
  }
  run = { tour, i: Math.min(fromStep, tour.steps.length - 1), ctx: null, skipped: new Set(fromStep ? progress()[id]?.skipped || [] : []), okAt: 0 };
  enter();
  tick();
}

function askWhere(tour, fromStep) {
  spot.classList.remove('on');
  card.className = 'tour-card on center';
  card.innerHTML = `<div class="tour-top"><span class="tour-name">${esc(tour.name)}</span></div>
    <h3>在哪里练习？</h3><p>这个教程会改页面内容。</p>
    <div class="tour-choice">
      <button class="btn primary" data-w="practice">在练习项目里做（推荐）<small>一份示例页面，随便改，不影响你的作品</small></button>
      ${S.projectId ? '<button class="btn" data-w="here">在当前项目里做<small>每一步都是普通修改，可以撤销</small></button>' : ''}
    </div>
    <div class="tour-acts"><span class="sp"></span><button class="btn ghost sm" data-t="exit">取消</button></div>`;
  card.querySelectorAll('[data-w]').forEach((b) => b.onclick = () => startTour(tour.id, { fromStep, where: b.dataset.w }));
  card.querySelector('[data-t="exit"]').onclick = () => stopTour();
}

function enter() {
  const step = run.tour.steps[run.i];
  const ctx = run.ctx || {};
  ctx.since = Date.now();
  ctx.saw = (kind, pred = () => true) => events.some((e) => e.kind === kind && e.at >= ctx.since && pred(e.detail));
  run.ctx = ctx;
  if (step.fresh && S.selection.length) A.select([]);
  step.enter?.(ctx);
  // A postcondition that already holds is not a new action: offer "继续" instead of auto-advancing.
  run.already = safeCheck(step);
  run.okAt = 0;
  saveProgress(run.tour.id, { step: run.i, done: false, skipped: [...run.skipped] });
  draw();
}

function safeCheck(step) { try { return !!step.check(run.ctx); } catch { return false; } }

function tick() {
  if (!run) return;
  const step = run.tour.steps[run.i];
  const ok = safeCheck(step);
  if (ok && !run.already && !run.okAt) { run.okAt = Date.now(); draw(); }
  if (!ok && run.already) { run.already = false; draw(); }
  if (run.okAt && Date.now() - run.okAt > 650) { next(); }
  place();
  run && (run.timer = setTimeout(tick, 120));
}

function next() {
  if (!run) return;
  if (run.i + 1 >= run.tour.steps.length) return finish();
  run.i += 1; enter();
}
function back() { if (run && run.i > 0) { run.i -= 1; enter(); } }
function skip() { if (!run) return; run.skipped.add(run.i); next(); }
function later() { if (!run) return; saveProgress(run.tour.id, { step: run.i, done: false, skipped: [...run.skipped] }); toast(`「${run.tour.name}」先停在第 ${run.i + 1} 步。按 ? 打开使用指南可以继续。`, { ms: 5000 }); stopTour({ keep: true }); }

function finish() {
  const t = run.tour;
  saveProgress(t.id, { step: 0, done: true, skipped: [...run.skipped] });
  const nextTour = TOURS[TOURS.indexOf(t) + 1];
  clearTimeout(run.timer); run = null;
  spot.classList.remove('on');
  card.className = 'tour-card on center done';
  card.innerHTML = `<div class="tour-top"><span class="tour-name">${esc(t.name)}</span><span class="tour-prog">完成</span></div>
    <h3>✓ 做完了</h3><p>${progress()[t.id]?.skipped?.length ? `跳过了 ${progress()[t.id].skipped.length} 步，随时可以从使用指南里重新做。` : '这些操作你都亲手做过一遍了。'}</p>
    <div class="tour-acts"><span class="sp"></span>${nextTour ? `<button class="btn primary sm" data-t="next">下一个：${esc(nextTour.name)}</button>` : ''}<button class="btn ghost sm" data-t="exit">关闭</button></div>`;
  card.querySelector('[data-t="next"]')?.addEventListener('click', () => startTour(nextTour.id));
  card.querySelector('[data-t="exit"]').onclick = () => stopTour();
}

export function stopTour({ keep = false } = {}) {
  if (intro) { intro.destroy(); intro=null; }
  if (run) { clearTimeout(run.timer); if (!keep) saveProgress(run.tour.id, { step: run.i, done: false, skipped: [...run.skipped] }); }
  run = null;
  spot.classList.remove('on'); card.className = 'tour-card'; card.innerHTML = '';
}

function draw() {
  const t = run.tour, step = t.steps[run.i], n = t.steps.length;
  const done = !!run.okAt;
  card.className = `tour-card on${done ? ' ok' : ''}`;
  card.innerHTML = `<div class="tour-top"><span class="tour-name">${esc(t.name)}</span><span class="tour-prog">${run.i + 1} / ${n}</span></div>
    <div class="tour-bar"><i style="width:${((run.i + (done ? 1 : 0)) / n) * 100}%"></i></div>
    <h3>${done ? '✓ ' : ''}${esc(step.title)}</h3>
    <p class="tour-why">${esc(step.why)}</p>
    <p class="tour-do">${esc(step.do)}</p>
    <p class="tour-lost" hidden></p>
    ${run.already ? '<p class="tour-already">已经是这个状态了。可以再做一遍，或者直接继续。</p>' : ''}
    <div class="tour-acts">
      ${run.i > 0 ? '<button class="btn ghost sm" data-t="back">上一步</button>' : ''}
      ${run.already ? '<button class="btn primary sm" data-t="cont">继续</button>' : '<button class="btn ghost sm" data-t="skip">跳过这一步</button>'}
      <span class="sp"></span>
      <button class="btn ghost sm" data-t="later">稍后继续</button>
      <button class="btn ghost sm" data-t="exit">退出</button>
    </div>`;
  const on = (k, fn) => card.querySelector(`[data-t="${k}"]`)?.addEventListener('click', fn);
  on('back', back); on('skip', skip); on('later', later); on('exit', () => stopTour()); on('cont', next);
  place();
}

// Follow the live control every tick: window resize, scrolling, panel toggles and canvas zoom/pan.
function place() {
  if (intro) { intro.place(); return; }
  if (!run || !card.classList.contains('on') || card.classList.contains('center')) return;
  const step = run.tour.steps[run.i];
  let t = null; try { t = step.target(run.ctx); } catch { t = null; }
  placeTarget(t,step.lost);
}

function placeTarget(t,lostMessage) {
  const r = !t ? null : t.getBoundingClientRect ? t.getBoundingClientRect() : t;
  const visible = r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const lost = card.querySelector('.tour-lost');
  if (!visible) {
    spot.classList.remove('on');
    if (lost) { lost.hidden = false; lost.textContent = lostMessage || (q('#panel')?.classList.contains('collapsed') ? `要用的控件在右侧面板里。按 ${MOD} \\ 展开面板。` : '要找的控件现在不在屏幕上。'); }
    Object.assign(card.style, { left: `${Math.round(innerWidth / 2 - card.offsetWidth / 2)}px`, top: `${Math.round(innerHeight / 2 - card.offsetHeight / 2)}px` });
    card.dataset.target = '';
    return;
  }
  if (lost) lost.hidden = true;
  const pad = 6, x = Math.max(2, r.x - pad), y = Math.max(2, r.y - pad);
  const w = Math.min(innerWidth - x - 2, r.width + pad * 2), h = Math.min(innerHeight - y - 2, r.height + pad * 2);
  spot.classList.add('on');
  Object.assign(spot.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  // card beside the target: below, above, right, left; never on top of it
  const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14;
  const fits = [
    [x + w / 2 - cw / 2, y + h + gap, y + h + gap + ch < innerHeight],
    [x + w / 2 - cw / 2, y - gap - ch, y - gap - ch > 0],
    [x + w + gap, y + h / 2 - ch / 2, x + w + gap + cw < innerWidth],
    [x - gap - cw, y + h / 2 - ch / 2, x - gap - cw > 0],
  ];
  const [cx, cy] = fits.find((f) => f[2]) || [innerWidth - cw - 16, innerHeight - ch - 16];
  Object.assign(card.style, { left: `${Math.round(Math.min(Math.max(8, cx), innerWidth - cw - 8))}px`, top: `${Math.round(Math.min(Math.max(8, cy), innerHeight - ch - 8))}px` });
  card.dataset.target = t.id ? `#${t.id}` : t.dataset?.id ? `hit:${t.dataset.id}` : t.dataset?.ins ? `ins:${t.dataset.ins}` : t.dataset?.tab ? `tab:${t.dataset.tab}` : 'area';
}
addEventListener('resize', () => place());

// Tutorial list for the help sheet.
export function toursHtml() {
  return onboardingItem(tourStatus('onboarding')) + `<div class="tour-list">${TOURS.map((t) => {
    const st = tourStatus(t.id);
    const act = st.kind === 'paused' ? `<button class="btn sm" data-tour="${t.id}" data-from="${st.step}">继续</button><button class="btn ghost sm" data-tour="${t.id}" data-from="0">重来</button>`
      : `<button class="btn sm" data-tour="${t.id}" data-from="0">${st.kind === 'done' ? '再做一遍' : '开始'}</button>`;
    return `<div class="tour-item"><span><b>${esc(t.name)}</b><small class="dim">${t.steps.length} 步 · ${esc(st.label)}${t.practice ? ' · 可在练习项目里做' : ''}</small></span><span class="tour-item-acts">${act}</span></div>`;
  }).join('')}</div>`;
}
export function bindTourList(host, close) {
  host.querySelectorAll('[data-tour]').forEach((b) => b.onclick = () => { close(); startTour(b.dataset.tour, { fromStep: +b.dataset.from || 0 }); });
}
