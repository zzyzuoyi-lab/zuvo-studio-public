// Reuse the existing tut-b1..b5 decks as read-only fixtures. No project is
// copied wholesale. Only the selected native objects and their assets are used.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../src/server.js';
import { client } from '../../../src/client.js';
import { RecipeLibrary } from '../../../src/runtime/recipes.js';

const samples = new Set([7, 9, 10, 12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 28, 32, 35, 37]);
const ms = { 10: 1623, 12: 1454, 13: 1924, 17: 1507, 18: 1293, 19: 1119, 21: 1280, 23: 1156, 32: 2154, 37: 1470 };
const idOf = n => 'T' + String(n).padStart(3, '0');
const rad = a => a * Math.PI / 180;
const byKey = (s, key) => s.elements.find(e => e.morph === key);
const center = (e, x, y) => Object.assign(e, { x: x - e.w / 2, y: y - e.h / 2 });

function adapt(n, pages) {
  // The fixture artwork is pre-rotated. Reverse the paired content as well.
  if (n === 37) pages = [pages[0], ...pages.slice(1).reverse()];
  for (const [p, s] of pages.entries()) {
    if (p && ms[n] && (n !== 19 || p === 1)) s.transition.duration = ms[n];
    if (n === 7) {
      // Keep all four stacks together. Text stays sharp above the glass.
      for (const e of s.elements) if (e.motion) {
        e.motion.trigger = e.id.endsWith('_card1') ? 'after' : 'with';
        e.motion.delay = 0;
      }
    }
    if (n === 9 && !p) {
      const dot = byKey(s, 'hero'), sub = s.elements.find(e => e.motion?.effect === 'wipe-right');
      dot.x = 340 - dot.w / 2;
      sub.x = 340;
      sub.w = dot.motion.distance = 608;
      dot.motion.duration = sub.motion.duration = 1021;
    }
    if (n === 10) {
      // A round photo alone has no unambiguous pointer. Use a full-dial
      // coordinate system with a small mark at twelve o'clock.
      const disk = byKey(s, 'dial_disc');
      s.elements.push(center({ id: s.id + '_needle', type: 'shape', shape: 'custom',
        path: 'M 500 16 L 534 90 L 466 90 Z', fill: 'FFDD86', lineColor: 'none',
        w: 760, h: 760, rot: disk.rot, morph: 'dial_needle' }, disk.x + disk.w / 2, disk.y + disk.h / 2));
    }
    if (n === 12 && !p) {
      // The yellow leading petal enters from above the upper-left corner.
      // Its unclipped start is a design choice, not a measured coordinate.
      const leading = byKey(s, 'pw0');
      leading.x = -leading.w - 12;
      leading.y = -leading.h - 12;
    }
    if (n === 13) {
      for (const e of s.elements) if (!e.morph) e.x += 172;
      byKey(s, 'slot').x = byKey(s, 'drawer').w = 220;
      for (let i = 0; i < 4; i++) {
        const tab = byKey(s, 'tab' + i), label = byKey(s, 'tabn' + i);
        tab.x = i === p ? 164 : 14;
        tab.w = 300;
        label.x = tab.x + tab.w - label.w;
        tab.y = label.y = 167 + i * 96;
      }
    }
    if (n === 14) {
      const grid = s.elements.filter(e => e.motion).sort((a, b) => a.y - b.y || a.x - b.x);
      const backs = new Map(s.elements.filter(e => /_b\d\d$/.test(e.id)).map(e => [e.id.slice(-2), e]));
      s.elements = s.elements.filter(e => !e.motion && !/_b\d\d$/.test(e.id));
      for (const [i, photo] of grid.entries()) {
        const back = backs.get(photo.id.slice(-2));
        back.motion = { ...photo.motion, trigger: i ? 'with' : 'after', delay: i ? 72 : 0 };
        Object.assign(photo.motion, { trigger: 'with', delay: 0 });
        s.elements.push(back, photo);
      }
    }
    if (n === 17) {
      // Use the tracked turn on the main gear. Smaller decorative wheels
      // counter-rotate without crossing the shortest-path 180 degree limit.
      byKey(s, 'g1').rot = p * 156;
      byKey(s, 'g2').rot = 12 - p * 164;
      byKey(s, 'g3').rot = 20 - p * 176;
    }
    if (n === 18) {
      // Replace the old ten-step bitmap with twelve editable year labels.
      const ring = byKey(s, 'ring');
      const cx = ring.x + ring.w / 2, cy = ring.y + ring.h / 2;
      const years = Array.from({ length: 12 }, (_, i) => {
        const a = 30 * (p - i);
        return center({ id: s.id + '_yr' + i, type: 'text', text: String(2024 + i), w: 74, h: 38,
          fontSize: 19, color: 'FFFFFF', bold: true, align: 'center', valign: 'middle',
          rot: a, morph: 'year' + i }, cx + 211 * Math.sin(rad(a)), cy - 211 * Math.cos(rad(a)));
      });
      s.elements.splice(s.elements.indexOf(ring), 1, ...years);
    }
    if (n === 19 && !p) {
      for (const e of s.elements) {
        const end = byKey(pages[1], e.morph);
        e.w = end.w / 6.25;
        e.h = end.h / 6.25;
        center(e, end.x + end.w / 2, end.y + end.h / 2);
      }
      byKey(s, 'w3').rot = -68;
    }
    if (n === 21) [45, 40, 50].forEach((angle, i) => {
      byKey(s, 'sq' + (i + 1)).rot = angle + (i === 1 ? -90 : 90) * p;
    });
    if (n === 23) {
      const R = (396 ** 2 + 168 ** 2) / 336, step = 2 * Math.atan2(168, 396);
      const orbit = byKey(s, 'orbit');
      orbit.w = orbit.h = 2 * R;
      center(orbit, 637, 189 + R);
      center(byKey(s, 'flower'), 637, 189 + R);
      for (const e of s.elements) {
        const m = /^o([cnts])(\d+)$/.exec(e.morph);
        if (!m) continue;
        const theta = (+m[2] - p) * step;
        const dy = { c: 0, n: 0, t: 55, s: 86 }[m[1]];
        center(e, 637 + R * Math.sin(theta), 189 + R * (1 - Math.cos(theta)) + dy);
      }
    }
    if (n === 25) {
      // The source strip ends with 0. Stack a second identical period under
      // it to roll 0 -> 0 through a complete turn with the window fixed.
      s.elements = s.elements.flatMap(e => {
        const m = /^col(\d)$/.exec(e.morph);
        if (!m) return [e];
        const row = 9 + p * [2, 10, 2, 4][+m[1]];
        e.y = 360 - (row + .5) * e.h / 10;
        return [e, { ...e, id: e.id + '_loop', morph: e.morph + '_loop', y: e.y + e.h }];
      });
      for (const e of s.elements) if (e.text) e.text = e.text.replaceAll('2026', '2024');
      s.title = s.title.replaceAll('2026', '2024');
    }
    if (n === 27) {
      const small = s.elements.find(e => e.id.endsWith('_small'));
      const frame = s.elements.find(e => e.id.endsWith('_frame'));
      Object.assign(small, { x: 256, y: 144, w: 768, h: 432 });
      Object.assign(frame, { x: 250, y: 140, w: 780, h: 440 });
    }
    if (n === 32) {
      for (let j = 0; j < pages.length; j++) center(byKey(s, 'dot' + j), 96, 100 + 164 * j);
      center(byKey(s, 'cursor'), 96, 100 + 164 * p);
      Object.assign(byKey(s, 'navline'), { y: 100, h: 164 * (pages.length - 1) });
    }
    if (n === 37) for (let i = 1; i <= 4; i++) byKey(s, 'q' + i).rot = -90 * p;
  }
  return pages;
}

const library = new RecipeLibrary();
export function recipeFor(n) {
  // The T001 source also documents the general-purpose layering fallback.
  const candidates = library.index().filter(r => r.id !== 'base.layered-page-foundation' &&
    r.sources.some(src => src.split('@')[0] === idOf(n)));
  if (candidates.length !== 1) throw new Error('Expected one dedicated recipe for ' + idOf(n));
  return candidates[0].id;
}
const actor = { kind: 'agent', id: 'distill-v2' };

async function fixtures(c, project, base) {
  const manifest = new URL('../../../docs/learning/ppt-tutorials/reproduction/manifest.json', import.meta.url);
  const groups = [], assets = new Map();
  for (const b of JSON.parse(fs.readFileSync(manifest)).runs.filter(b => /^tut-b[1-5]$/.test(b.project))) {
    const dir = path.join(base, 'projects', b.project);
    const deck = JSON.parse(fs.readFileSync(path.join(dir, 'deck.json')));
    async function upload(src) {
      if (!/^assets\/[^/\\]+$/.test(src)) throw new Error('Expected local fixture asset');
      const f = path.join(dir, src);
      if (!assets.has(f)) assets.set(f, (await c.asset(project, path.basename(f), fs.readFileSync(f))).src);
      return assets.get(f);
    }
    for (const [key, ids] of Object.entries(b.pages)) {
      const n = +key.slice(1);
      if (!samples.has(n)) continue;
      const pages = adapt(n, ids.map(id => {
        const s = deck.slides.find(s => s.id.replace(/^b\d/, '') === id);
        if (!s) throw new Error('Missing fixture ' + key + '/' + id);
        return structuredClone(s);
      }));
      for (const s of pages) {
        if (s.background?.image) s.background.image = await upload(s.background.image);
        for (const e of s.elements) {
          if (e.src) e.src = await upload(e.src);
          if (e.poster) e.poster = await upload(e.poster);
          delete e.rev;
          e.id = key + '_' + e.id;
          if (e.morph) e.morph = key + '_' + e.morph;
        }
      }
      groups.push({ n, pages });
    }
  }
  if (groups.length !== samples.size) throw new Error('Missing tutorial fixtures');
  return groups.sort((a, b) => a.n - b.n);
}

export async function build(c, home, project, numbers, make, { title, notes } = {}) {
  const recipes = (await c.loadRecipes(numbers.map(recipeFor), actor)).recipes;
  if (recipes.some(r => !r.body.includes('## 复现与迁移（v2）'))) throw new Error('Outdated recipe library');
  const original = project === 'tide' || !!notes;
  const intent = title ?? (original ? '潮汐观测站 · 数据为动画演示示意' : '教程动作对照 · 使用已有工程的替代素材');
  await c.create(project, intent);
  const groups = await make();
  const pages = groups.flatMap(g => g.pages);
  // Imported studies retain their original palettes and deliberate off-canvas
  // geometry. Newly authored examples must meet the normal new-deck checks.
  const imported = ['studies', 'mechanisms'].includes(project);
  const plan = await c.designPlan(project, { actor, task: imported ? 'post_import_edit' : 'new_deck',
    // Reproduce the specified blue-black mask and gauge in these two studies.
    intent: ['tide','ridge'].includes(project) ? intent+'。保留原稿配色。' : intent,
    recipes: recipes.map(({ id, load_token }) => ({ id, load_token })),
    motion_plan: { rhythm: 'measured', layers: ['background', 'subject'],
      slides: pages.map((s, i) => ({ page: i + 1, beat: s.title, layers: ['subject'] })) } });
  const ctx = { actor, plan_id: plan.plan_id };
  const apply = ops => c.apply(project, { ...ctx, ops });
  if (!imported) {
    const colors = project === 'ridge'
      ? { background: '122336', text: 'FCF5E9', accent: 'F4BE83' }
      : { background: '102E3D', text: 'F3F4EA', accent: '83E4CF', highlight: 'FFAE82' };
    const { TYPE_PRESETS } = await import('../../../studio/fonts.js');
    await apply([{ op: 'set_deck', props: { theme: { colors, type: TYPE_PRESETS[0].type } } }]);
  }
  // Links in the navigation examples can point forward.
  await apply(pages.map(({ id, title, background, transition }) => ({
    op: 'add_slide', slide_id: id, title, background, ...(transition ? { transition } : {}),
  })));
  for (const s of pages) {
    await apply(s.elements.map(element => ({ op: 'add_element', slide_id: s.id, element })));
  }
  for (const n of numbers) {
    const slides = original ? pages : groups.find(g => g.n === n).pages;
    await c.recordRecipeUse(project, { ...ctx, recipe_id: recipeFor(n), slide_ids: slides.map(s => s.id),
      note: original ? (notes ?? { 8: '向上展开的潮位标，底座遮住收起项', 9: '沿刻度带同步揭示', 10: '固定刻度，转动指针', 31: '比较同一组观测阶段，标题和读数区固定' })[n] : idOf(n) + ' 对照样例' });
  }
  if(!imported){
    const accent=project==='ridge'?'F4BE83':'A4E2F3';
    for(const [i,kind] of ['part-step','part-chevrons'].entries()){
      await c.addComponent(project,{...ctx,slide_id:pages[0].id,id:'edge'+i,kind,background:false,
        data:{x:946+i*168,y:654,w:i?43:164,accent}});
    }
  }
  await c.verifyRecipeUse(project, ctx);
  const result = await c.closeDesignPlan(project, ctx);
  const validation = await c.validate(project);
  const save = (name, data) => fs.writeFileSync(path.join(home, project + '-' + name + '.json'), JSON.stringify(data, null, 2));
  save('plan', result);
  save('validation', validation);
  if (result.recipes.length !== numbers.length || result.recipes.some(r => !r.verified)) throw new Error('Recipe verification incomplete for ' + project);
  if (!validation.ok) throw new Error(JSON.stringify(validation.issues.filter(x => x.level === 'error').slice(0, 3)));
  const receipt = await c.export(project);
  save('export', receipt);
  console.log(project, pages.length, 'slides, verified', result.recipes.filter(r => r.verified).length,
    'of', numbers.length, 'warnings', validation.issues.length, receipt.effects, receipt.file);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.env.ZHOME;
  if (!root) throw new Error('Set ZHOME to a local scratch directory');
  fs.mkdirSync(root, { recursive: true });
  const home = fs.mkdtempSync(path.join(root, 'run-'));
  console.log('home', home);
  const server = await startServer({ home, port: 0, writeInfo: false });
  const c = client(server.info);
  try {
    const base = process.env.ZPPT_REFERENCE_HOME;
    if (!process.argv.includes('--fixtures-only')) {
      const { tidePages } = await import('./tide.mjs');
      await build(c, home, 'tide', [8, 9, 10, 31], () => [{ pages: tidePages() }]);
    }
    if (base) await build(c, home, 'mechanisms', [...samples], () => fixtures(c, 'mechanisms', base));
    else if (process.argv.includes('--fixtures-only')) throw new Error('Set ZPPT_REFERENCE_HOME to the checkout containing the five tut-b* projects');
  } finally {
    await server.close();
  }
}
