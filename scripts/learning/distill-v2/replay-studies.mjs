// Replay the original 15 v2 studies from local fixtures without writing to them.
// Run with ZPPT_REPLICA_HOME pointing to the home containing tNNN-replica,
// and ZHOME pointing to a scratch parent. No source-video frames are required.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../src/server.js';
import { client } from '../../../src/client.js';
import { readTitleArt, studyElements } from './study-art.mjs';
import { build } from './replay.mjs';

const studies = [1, 2, 3, 4, 5, 6, 11, 15, 20, 24, 29, 30, 33, 34, 36];
const actor = { kind: 'agent', id: 'distill-v2' };

async function loadStudies(c, base) {
  const groups = [];
  for (const n of studies) {
    const tag = 'T' + String(n).padStart(3, '0');
    const folder = path.join(base, 'projects', tag.toLowerCase() + '-replica');
    const deck = JSON.parse(fs.readFileSync(path.join(folder, 'deck.json'), 'utf8'));
    const assets = new Map();
    async function asset(src) {
      if (!/^assets\/[^/\\]+$/.test(src)) throw new Error('Expected a local study asset for ' + tag);
      if (!assets.has(src)) {
        const result = await c.asset('studies', path.basename(src), fs.readFileSync(path.join(folder, src)));
        assets.set(src, result.src);
      }
      return assets.get(src);
    }
    for (const s of deck.slides) {
      s.id = tag + '_' + s.id;
      s.title = tag + ' · ' + (s.title || deck.title);
      if (s.background?.image) s.background.image = await asset(s.background.image);
      s.elements = studyElements(n, s.elements);
      for (const e of s.elements) {
        e.id = tag + '_' + e.id;
        if (e.morph) e.morph = tag + '_' + e.morph;
        if (e.link?.slide) e.link.slide = tag + '_' + e.link.slide;
        if (n === 6 && e.id === 'T006_title' && e.type === 'image') {
          if (!/^assets\/[^/\\]+$/.test(e.src)) throw new Error('Expected local title artwork');
          const art = readTitleArt(process.env.T006_TITLE || path.join(folder, e.src), path.resolve(base, '../fonts'));
          e.src = (await c.asset('studies', 'title-brush.png', art)).src;
          e.name = '江山如画';
        } else if (e.src) e.src = await asset(e.src);
        if (e.poster) e.poster = await asset(e.poster);
        delete e.rev;
        // The old example applied a relative 80 ms delay to each caption
        // separately. All captions should rise together after one 80 ms wait.
        if (n === 20 && e.id === 'T020_desc') e.motion[0].delay = 0;
      }
    }
    groups.push({ n, pages: deck.slides });
  }
  return groups;
}

// T003 + T011 + T020. The photo moves behind a fixed row of equal windows.
// Vary the number of windows and pan length without exposing a blank edge.
export function ridgePage(src, count = 4, distance = 420) {
  if (!Number.isInteger(count) || count < 3 || count > 6 || !Number.isFinite(distance) ||
      distance <= 0 || distance > 580) throw new RangeError('Use 3–6 windows and a pan in (0,580] px');
  const ink = '122336', ivory = 'FCF5E9', gold = 'F4BE83';
  const left = 606, right = 1216, gap = 16, h = 486;
  const width = (right - left - gap * (count - 1)) / count;
  const elements = [];
  const u = x => +(1000 * x / 1280).toFixed(3);
  const v = y => +(1000 * y / 720).toFixed(3);
  const holes = [];
  for (let i = 0; i < count; i++) {
    const x = left + i * (width + gap);
    const y = 118 - 59 * Math.sin(2 * Math.PI * i / count);
    const r = width / 2;
    holes.push('M ' + u(x) + ' ' + v(y + r) +
      ' C ' + [x,y-.3333*r,x+width,y-.3333*r,x+width,y+r].map((z,j)=> j%2?v(z):u(z)).join(' ') +
      ' L ' + u(x + width) + ' ' + v(y + h - r) +
      ' C ' + [x+width,y+h+.3333*r,x,y+h+.3333*r,x,y+h-r].map((z,j)=> j%2?v(z):u(z)).join(' ') + ' Z');
  }
  elements.push({ id: 'landscape', type: 'image', src, x: 0, y: 0, w: 1280, h: 720, fit: 'cover',
    motion: { effect: 'move', direction: 'right', distance, duration: distance * 10,
      trigger: 'after', ease: 'linear', order: 0 } });
  elements.push({ id: 'windows', type: 'shape', shape: 'custom', fill: ink, lineColor: 'none',
    x: 0, y: 0, w: 1280, h: 720, path: 'M 0 0 L 1000 0 L 1000 1000 L 0 1000 Z ' + holes.join(' ') });
  const text = (id, x, y, w, h, text, fontSize, color, props = {}) => elements.push({
    id, type: 'text', x, y, w, h, text, fontSize, textRole: id === 'name' ? 'heading' : id === 'guide' ? 'body' : 'caption', color, valign: 'middle', ...props });
  const rise = order => [
    { effect: 'fade', duration: 500, trigger: 'with', order, delay: order === 1 ? 80 : 0 },
    { effect: 'move', direction: 'up', distance: 72, duration: 500, ease: 'linear', trigger: 'with', order: order + 1 }
  ];
  text('series', 78, 64, 480, 48, '山间气象笔记      /      01', 22, gold, { bold: true });
  text('name', 74, 274, 516, 132, '云海之上', 94, ivory, { bold: true, motion: rise(1) });
  text('guide', 81, 424, 496, 108, '沿着山脊看过去，\n远处的山峰一层比一层浅。', 29, ivory, { lineHeight: 1.45, motion: rise(3) });
  text('location', 80, 596, 474, 52, '昆阳    /    KUNYANG', 19, gold);
  return { id: 'ridge', title: '云海之上', elements, background: ink };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ZHOME, ZPPT_REPLICA_HOME: base, ZPPT_RIDGE_IMAGE: picture } = process.env;
  if (!ZHOME || !(base || picture)) throw new Error('Set ZHOME and ZPPT_REPLICA_HOME or ZPPT_RIDGE_IMAGE');
  fs.mkdirSync(ZHOME, { recursive: true });
  const home = fs.mkdtempSync(path.join(ZHOME, 'studies-'));
  console.log('home', home);
  const server = await startServer({ home, port: 0, writeInfo: false });
  const c = client(server.info);
  try {
    const index = (await c.recipes()).recipes;
    const loaded = [];
    for (let i = 0; i < index.length; i += 20) {
      const ids = index.slice(i, i + 20).map(r => r.id);
      const result = await c.loadRecipes(ids, actor);
      for (const r of result.recipes) {
        if (!r.load_token || !r.body.includes('## 复现与迁移（v2）')) throw new Error('Incomplete recipe ' + r.id);
        loaded.push({ id: r.id, sources: r.sources, hash: r.hash });
      }
    }
    if (loaded.length !== index.length) throw new Error('Recipe loading truncated');
    fs.writeFileSync(path.join(home, 'loaded.json'), JSON.stringify(loaded, null, 2));
    console.log('Loaded', loaded.length, 'recipes');
    if (base) await build(c, home, 'studies', studies, () => loadStudies(c, base), { title: '教程实测参数复放' });
    // Reuse the T006 landscape (Kunyang cloud sea, Yuriy kosygin, CC BY-SA 4.0).
    const photo = picture || path.join(base, 'projects/t006-replica/assets/bg-kunyang-bf019a6a.jpg');
    await build(c, home, 'ridge', [3, 11, 20], async () => {
      const { src } = await c.asset('ridge', path.basename(photo), fs.readFileSync(photo));
      return [{ pages: [ridgePage(src)] }];
    }, { title: '云海之上', notes: { 3: '固定四窗，只错开高度', 11: '景物匀速向右，窗口不动', 20: '标题与说明共用一次起步' } });
  } finally {
    await server.close();
  }
}
