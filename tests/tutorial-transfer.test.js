import assert from 'node:assert/strict';
import test from 'node:test';
import { RecipeLibrary } from '../src/runtime/recipes.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { build, recipeFor } from '../scripts/learning/distill-v2/replay.mjs';
import { ridgePage } from '../scripts/learning/distill-v2/replay-studies.mjs';
import { schedule } from '../studio/motion.js';
import { studyElements } from '../scripts/learning/distill-v2/study-art.mjs';
import { tidePages } from '../scripts/learning/distill-v2/tide.mjs';
import { fillParagraphs } from '../studio/render.js';
import { cssWeight } from '../studio/fonts.js';
import { demonstrates } from '../src/runtime/creative.js';

test('T042: require playing footage underneath two timed text groups, with the second delayed',async()=>{
  const deck=JSON.parse(fs.readFileSync('previews/tutorials/tut-b7/deck.json','utf8'));
  const check=s=>demonstrates(recipeFor(42),new Set([s.id]),[s]);
  for(const [i,s] of deck.slides.entries()) {
    assert.equal(check(s),true);
    const timing=schedule(s);
    assert.equal(timing.length,1);
    assert.equal(timing[0].click,false);
    const item=part=>timing[0].items.find(e=>e.id==='sea'+(i+1)+'_'+part);
    const early=item('imprint'),title=item('title'),line=item('subtitle');
    assert.ok(early.start>=400 && early.start<=750);
    assert.ok(title.start>=2400 && title.start<=2550);
    assert.ok(line.start-title.start>=80 && line.start-title.start<=120);
    assert.ok(line.start+line.duration<=4200);
    const change=fn=>{ const copy=structuredClone(s);fn(copy.elements);return check(copy); };
    assert.equal(change(els=>{els[0].type='image';els[0].src=els[0].poster;}),false);
    assert.equal(change(els=>{els[0].w=300;}),false);
    assert.equal(change(els=>els.push(els.shift())),false);
    assert.equal(change(els=>els.forEach(e=>{if(e.motion)e.motion.delay=0;})),false);
  }
  assert.ok(fs.existsSync('previews/tutorials/tut-b7/'+deck.slides[0].elements[0].src));
});

test('rich text with a bold run and no explicit face inherits the slide theme', t => {
  // This is the exact rich-text input that stopped presentation of T008.
  const node = () => ({ style: {}, children: [], appendChild(c) { this.children.push(c); } });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: node } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const inner = node();
  fillParagraphs(inner, { runs: [{ text: '图鉴', bold: true }] }, { fontFace: 'Microsoft YaHei' });
  const run = inner.children[0].children[0];
  assert.equal(run.style.fontWeight, cssWeight('Microsoft YaHei', undefined, true));
  assert.equal(run.textContent, '图鉴');
});

test('every tutorial loads its own v2 technique and the T001 fallback stays separate', () => {
  const library = new RecipeLibrary();
  const inventory = JSON.parse(fs.readFileSync('docs/learning/ppt-tutorials/inventory.json','utf8'));
  const ids = inventory.items.map(item => recipeFor(item.no));
  assert.equal(new Set(ids).size, inventory.count);
  assert.equal(ids[0], 'motion.mask-hole-zoom-reveal');
  assert.ok(!ids.includes('base.layered-page-foundation'));
  for (const recipe of library.index()) {
    const key = recipe.sources[0].split('@')[0];
    const [loaded] = library.load([recipe.id], 'transfer');
    assert.ok(library.checkToken(recipe.id, 'transfer', loaded.load_token));
    for (const phrase of ['## 复现与迁移（v2）', key + ' 观察', '设计规则', '换题自检']) {
      assert.ok(loaded.body.includes(phrase), recipe.id + ' missing ' + phrase);
    }
  }
});

test('a new window count or pan distance preserves coverage and synchronized captions', () => {
  for (const count of [3, 4, 6]) for (const distance of [180, 420, 580]) {
    const slide = ridgePage('assets/mountain.jpg', count, distance);
    const [photo, mask] = slide.elements;
    const starts = [...mask.path.matchAll(/M ([\d.]+) ([\d.]+)/g)].slice(1);
    assert.equal(starts.length, count);
    const left = +starts[0][1] * 1280 / 1000;
    const pitch = (+starts[1][1] - +starts[0][1]) * 1280 / 1000;
    const right = +starts.at(-1)[1] * 1280 / 1000 + pitch - 16;
    assert.ok(photo.x + distance <= left && photo.x + photo.w >= right);
    assert.ok(Math.abs(right - 1216) < .01);
    const [group] = schedule(slide);
    assert.equal(group.items[0].duration, distance * 10);
    assert.deepEqual(group.items.slice(1).map(m => [m.effect, m.start, m.duration]),
      [['fade',80,500],['move',80,500],['fade',80,500],['move',80,500]]);
  }
  assert.throws(() => ridgePage('a.jpg', 4, 700), RangeError);
});

test('changing the number of stops preserves the pointer, occlusion and reveal constraints', () => {
  for (const count of [2, 3, 5]) {
    const pages = tidePages(Array.from({ length: count }, (_, i) => ({ name: '测点', level: i + ' m', note: '示意' })));
    assert.equal(pages.length, count);
    for (const [p, slide] of pages.entries()) {
      const get = key => slide.elements.find(e => e.morph === key);
      const bottom = get('base').y;
      const ids = slide.elements.map(e => e.id);
      assert.equal(ids.length, new Set(ids).size);
      const tick = get('marker' + p);
      const bearing = Math.atan2(tick.x + tick.w / 2 - 300, 366 - tick.y - tick.h / 2) * 180 / Math.PI;
      assert.ok(Math.abs(get('needle').rot - bearing) < .001);
      for (let i = 0; i < count; i++) {
        const index = get('index' + i);
        assert.ok(index.y + index.h < bottom);
        for (const key of ['name', 'level']) {
          const label = get(key + i);
          assert.ok(slide.elements.indexOf(label) < slide.elements.indexOf(get('base')));
          assert.ok(p === i ? label.y + label.h < bottom : label.y >= bottom);
        }
      }
      const tip = get('tip' + p), text = get('readout' + p);
      assert.equal(tip.x + tip.w / 2, text.x);
      assert.equal(tip.motion.distance, text.w);
      assert.equal(tip.motion.duration, text.motion.duration);
      assert.equal(tip.motion.ease, 'linear');
      assert.equal(tip.motion.trigger, 'with');
    }
  }
});

test('tutorial account overlay is excluded without stripping legitimate copy or changing the reference', () => {
  const credit = { id: 'at', type: 'text', text: '@不一样的PPT' };
  const title = { id: 'title', type: 'text', text: 'PPT' };
  const email = { id: 'at', type: 'text', text: 'slides@example.org' };
  const ref = [credit, title];
  assert.deepEqual(studyElements(11, ref), [title]);
  assert.deepEqual(studyElements(11, [email, title]), [email, title]);
  assert.deepEqual(studyElements(6, ref), [credit, title]);
  assert.deepEqual(ref, [credit, title]);
});

test('both newly authored examples close under the same typography gate as other new decks', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-replay-'));
  const srv = await startServer({ home, port: 0, writeInfo: false });
  try {
    const c = client(srv.info);
    await build(c, home, 'tide', [8,9,10,31], () => [{ pages: tidePages() }]);
    await build(c, home, 'ridge', [3,11,20], async () => {
      const { src } = await c.asset('ridge', 'fixture.png', Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMKsAAAAASUVORK5CYII=', 'base64'));
      return [{ pages: [ridgePage(src)] }];
    }, { title: '云海之上', notes: { 3: '窗口', 11: '移动', 20: '浮入' } });
    for (const p of ['tide', 'ridge']) {
      const plan = JSON.parse(fs.readFileSync(path.join(home, p + '-plan.json')));
      assert.equal(plan.task, 'new_deck');
      assert.equal(plan.status, 'closed');
      assert.ok(plan.recipes.every(r => r.verified));
    }
  } finally {
    await srv.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
