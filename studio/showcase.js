// Component showcase: renders the showcase-* projects with the same renderer
// as the Studio and replays each slide's motion on the presenter's schedule.
import { renderSlide } from './render.js';
import { schedule, applyAnimation, motionClass } from './motion.js';

const TOKEN = document.querySelector('meta[name="zppt-token"]').content;
const H = { 'x-zppt-token': TOKEN };
const PROJECTS = [['showcase-copper', 'copper-night'], ['showcase-bench', 'bench-white'], ['showcase-field', 'deep-field']];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const get = (u) => fetch(u, { headers: H }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${u}: ${r.status}`))));

// Play every motion group in order; a click group waits a beat instead of a click.
function play(stage, slide) {
  const timers = stage._timers || []; timers.forEach(clearTimeout); stage._timers = [];
  const groups = schedule(slide).map(g => ({ ...g, items: g.items.flatMap(it => it.members?.map(id => ({ ...it, id })) || [it]) }));
  const nodes = (it) => stage.querySelector(`[data-id="${CSS.escape(it.id)}"]`);
  for (const g of groups) for (const it of g.items) { const n = nodes(it); if (n) { n.className = n.className.replace(/\bzm-\S+/g, '').trim(); n.style.animation = ''; if (motionClass(it.effect) === 'entr') n.classList.add('zm-wait'); } }
  if (reduce) { stage.querySelectorAll('.zm-wait').forEach((n) => n.classList.remove('zm-wait')); return; }
  let t = 250;
  groups.forEach((g) => {
    if (g.click) t += 650;
    stage._timers.push(setTimeout(() => {
      const per = new Map();
      for (const it of g.items) { const n = nodes(it); if (n) { if (!per.has(n)) per.set(n, []); per.get(n).push(it); } }
      for (const [n, items] of per) {
        n.classList.remove('zm-wait'); void n.offsetWidth;
        n.classList.add('zm-run');
        applyAnimation(n, items);
      }
    }, t));
    t += Math.max(0, ...g.items.map((it) => it.start + it.duration));
  });
}

function fit(frame, stage) {
  const s = frame.clientWidth / 1280;
  stage.style.transform = `scale(${s})`;
}

async function main() {
  const cat = await get('/api/components');
  const decks = [];
  for (const [pid, dir] of PROJECTS) {
    try { decks.push({ pid, dir, deck: (await get(`/api/projects/${pid}`)).deck }); } catch { /* not built yet */ }
  }
  const facts = $('#facts');
  for (const [v, l] of [[cat.kinds.length, '个组件'], [Object.keys(cat.directions).length, '个美术方向'], [decks.reduce((n, d) => n + d.deck.slides.length, 0), '页样例']]) {
    const d = h('div'); d.append(h('b', null, String(v)), h('span', null, l)); facts.append(d);
  }
  if (!decks.length) $('#dirs').append(h('p', 'dim', '还没有样例项目。运行 node scripts/build_showcase.mjs 生成。'));

  const frames = [];
  for (const { pid, dir, deck } of decks) {
    const D = cat.directions[dir];
    const sec = h('section', 'dir'); sec.id = dir;
    const head = h('div', 'dir-head');
    const l = h('div');
    l.append(h('h2', null, D.name), h('p', null, D.summary));
    const sw = h('div', 'swatches');
    for (const k of ['bg', 'surface', 'ink', 'muted', 'accent', 'accent2']) { const i = h('i'); i.style.background = `#${D.c[k]}`; i.title = `${k} #${D.c[k]}`; sw.append(i); }
    l.append(sw, h('div', 'faces', `标题 ${D.f.display} / ${D.f.displayCJK} · 正文 ${D.f.text} · 数字 ${D.f.numeral}`));
    const acts = h('div', 'acts');
    const pres = h('a', 'btn', '演示'); pres.href = `/present?project=${pid}`;
    const studio = h('a', 'btn', '在 Studio 打开'); studio.href = `/?project=${pid}`;
    acts.append(pres, studio);
    head.append(l, acts);
    const grid = h('div', 'grid');
    for (const slide of deck.slides) {
      const kind = ((slide.title || '').match(/组件 (\S+)/) || [])[1] || '';
      const fig = h('figure');
      const frame = h('div', 'frame'); frame.tabIndex = 0; frame.setAttribute('role', 'button'); frame.setAttribute('aria-label', `重播 ${cat.catalog[kind]?.name || kind} 的动效`);
      const stage = renderSlide(slide, deck.theme, { assetUrl: (src) => `/api/projects/${pid}/${src}?token=${encodeURIComponent(TOKEN)}` });
      frame.append(stage, h('span', 'replay', '重播'));
      const cap = h('figcaption');
      cap.append(h('b', null, cat.catalog[kind]?.name || kind), h('span', null, kind));
      fig.append(frame, cap); grid.append(fig);
      frames.push({ frame, stage, slide });
      const go = () => play(stage, slide);
      frame.addEventListener('click', go);
      frame.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    }
    sec.append(head, grid); $('#dirs').append(sec);
    const a = h('a', null, D.name); a.href = `#${dir}`; $('#nav').append(a);
  }
  const resize = () => frames.forEach(({ frame, stage }) => fit(frame, stage));
  resize(); addEventListener('resize', resize);
  // Each slide plays once, the first time it scrolls into view.
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const f = frames.find((x) => x.frame === e.target); io.unobserve(e.target); play(f.stage, f.slide);
  }), { threshold: 0.6 });
  frames.forEach(({ frame, stage, slide }) => { if (!reduce) for (const n of stage.querySelectorAll('[data-id]')) { const mo = slide.elements.find((el) => el.id === n.dataset.id)?.motion; if (mo && motionClass((Array.isArray(mo) ? mo[0] : mo).effect) === 'entr') n.classList.add('zm-wait'); } io.observe(frame); });

  const tb = $('#cat');
  for (const k of cat.kinds) {
    const c = cat.catalog[k], tr = h('tr');
    const td0 = h('td'); td0.append(h('b', null, c.name), h('br'), Object.assign(h('code'), { textContent: k }));
    tr.append(td0, h('td', null, c.relation), h('td', null, c.slots), h('td', null, c.avoid), h('td', 'ev', c.evidence.map((e) => `${e.source}：${e.note}`).join('；') || '原创（无参考来源）'));
    tb.append(tr);
  }
}
main().catch((e) => { document.body.append(h('pre', null, String(e))); });
