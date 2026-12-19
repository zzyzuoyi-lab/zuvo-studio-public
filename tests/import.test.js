// PPTX import (ADR-008): export -> import round trip, custom paths, store integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportPptx } from '../src/export/pptx.js';
import { parsePptx } from '../src/import/pptx.js';
import { presetPath, custGeomPath, flipPath } from '../src/import/geometry.js';
import { parseXml } from '../src/runtime/extract.js';
import { newDeck, applyBatch } from '../src/runtime/deck.js';
import { parsePath } from '../studio/path.js';
import { Store, slugFromName } from '../src/runtime/store.js';

const A = { kind: 'human', id: 't' };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function sampleDeck() {
  return applyBatch(newDeck({ id: 't', title: '往返测试' }), { actor: A, ops: [
    { op: 'add_slide', slide_id: 's1', notes: '讲稿第一行\n第二行', background: 'F5F1E8' },
    { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 80, y: 60, w: 800, h: 90, text: '季度经营复盘', fontSize: 48, bold: true, color: '1F4E79' } },
    { op: 'add_element', slide_id: 's1', element: { id: 't2', type: 'text', x: 80, y: 180, w: 600, h: 200, runs: [{ text: '收入 ' }, { text: '+21%', bold: true, color: 'E07A1F' }, { text: '\n第二段' }], fontSize: 24, bullets: true } },
    { op: 'add_element', slide_id: 's1', element: { id: 'sh1', type: 'shape', shape: 'roundRect', x: 900, y: 80, w: 300, h: 160, fill: '1F4E79', text: '卡片', color: 'FFFFFF', fontSize: 28, radius: 16 } },
    { op: 'add_element', slide_id: 's1', element: { id: 'cu1', type: 'shape', shape: 'custom', path: 'M 0 1000 C 300 0 700 0 1000 1000 Z', x: 900, y: 300, w: 300, h: 100, fill: '2E8B57' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'l1', type: 'line', x: 80, y: 420, w: 500, h: 0, color: 'E07A1F', width: 3, arrowEnd: true, dash: 'dash' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'im1', type: 'image', x: 700, y: 400, w: 200, h: 200, src: 'data:image/png;base64,' + PNG, alt: '小图', fit: 'stretch' } },
    { op: 'add_slide', slide_id: 's2' },
    { op: 'add_element', slide_id: 's2', element: { id: 'tb1', type: 'table', x: 60, y: 60, w: 600, h: 200, rows: [['城市', '销量'], ['杭州', '120']], header: true, headerFill: '2E8B57', fontSize: 18, colW: [300, 300] } },
    { op: 'add_element', slide_id: 's2', element: { id: 'c1', type: 'chart', chartType: 'column', x: 680, y: 60, w: 560, h: 400, categories: ['Q1', 'Q2', 'Q3'], series: [{ name: '收入', values: [10, 12.5, 15] }], title: '季度', showValues: true } },
    { op: 'add_element', slide_id: 's2', element: { id: 'c2', type: 'chart', chartType: 'pie', x: 60, y: 300, w: 400, h: 400, categories: ['A', 'B'], series: [{ name: '占比', values: [60, 40] }] } },
  ] }).deck;
}

test('import: an exported deck comes back as the same editable elements', async () => {
  const r = await parsePptx(await exportPptx(sampleDeck()), { filename: 'rt.pptx' });
  assert.equal(r.slides.length, 2);
  const [s1, s2] = r.slides;
  assert.equal(s1.background, 'F5F1E8');
  assert.equal(s1.notes, '', 'delivery omits speaker notes even from older projects');
  assert.equal(s1.title, '季度经营复盘');
  const by = (s, n) => s.elements.find((e) => e.name === n);
  const t1 = by(s1, 't1');
  assert.deepEqual([t1.type, t1.x, t1.y, t1.w, t1.h, t1.fontSize, t1.bold, t1.color, t1.text], ['text', 80, 60, 800, 90, 48, true, '1F4E79', '季度经营复盘']);
  const t2 = by(s1, 't2');
  assert.equal(t2.text, '收入 +21%\n第二段');
  assert.ok(t2.bullets);
  assert.deepEqual(t2.runs.find((x) => x.text === '+21%'), { text: '+21%', color: 'E07A1F', bold: true });
  const sh = by(s1, 'sh1');
  assert.deepEqual([sh.shape, sh.fill, sh.text, sh.color, sh.radius], ['roundRect', '1F4E79', '卡片', 'FFFFFF', 16]);
  const cu = by(s1, 'cu1');
  assert.equal(cu.shape, 'custom');
  assert.equal(cu.fill, '2E8B57');
  assert.deepEqual(parsePath(cu.path).map((c) => c.cmd), ['M', 'C', 'Z']);
  const l1 = by(s1, 'l1');
  assert.deepEqual([l1.type, l1.color, l1.width, l1.dash, l1.arrowEnd], ['line', 'E07A1F', 3, 'dash', true]);
  const im = by(s1, 'im1');
  assert.equal(im.alt, '小图');
  assert.ok(r.media.has(im.media));
  const tb = by(s2, 'tb1');
  assert.deepEqual(tb.rows, [['城市', '销量'], ['杭州', '120']]);
  assert.deepEqual([tb.header, tb.headerFill, tb.colW], [true, '2E8B57', [300, 300]]);
  const c1 = by(s2, 'c1');
  assert.deepEqual([c1.chartType, c1.categories, c1.series, c1.title, c1.showValues], ['column', ['Q1', 'Q2', 'Q3'], [{ name: '收入', values: [10, 12.5, 15] }], '季度', true]);
  assert.equal(by(s2, 'c2').showValues, false);
  assert.deepEqual(r.report.notes, []);
});

test('import: bad input is refused with a reason, nothing parsed', async () => {
  await assert.rejects(parsePptx(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), (e) => e.code === 'UNSUPPORTED_TYPE');
  await assert.rejects(parsePptx(Buffer.from('hello world')), (e) => e.code === 'UNSUPPORTED_TYPE');
  await assert.rejects(parsePptx(Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0])), (e) => e.code === 'INVALID');
});

test('geometry: freeforms, presets and flips become valid custom paths', () => {
  const cg = parseXml('<a:custGeom xmlns:a="x"><a:pathLst><a:path w="100" h="50"><a:moveTo><a:pt x="0" y="50"/></a:moveTo><a:lnTo><a:pt x="50" y="0"/></a:lnTo><a:arcTo wR="25" hR="25" stAng="10800000" swAng="10800000"/><a:close/></a:path></a:pathLst></a:custGeom>').children[0];
  const out = custGeomPath(cg, 0, 0);
  assert.ok(out.filled);
  assert.doesNotThrow(() => parsePath(out.d));
  assert.match(out.d, /^M 0 1000 L 500 0 C/);
  for (const prst of ['upArrow', 'trapezoid', 'star5', 'teardrop', 'donut', 'wedgeRectCallout', 'rightBrace', 'mathMultiply', 'can', 'pie']) {
    const d = presetPath(prst, null, 300, 200);
    assert.ok(d, prst);
    assert.doesNotThrow(() => parsePath(d), prst);
  }
  assert.equal(flipPath('M 0 0 L 1000 250', true, false), 'M 1000 0 L 0 250');
  assert.throws(() => parsePath('M 0 0 A 1 1 0 0 1 5 5'));
  assert.throws(() => applyBatch(newDeck({ id: 'x' }), { actor: A, ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: { type: 'shape', shape: 'custom', path: 'L 1 2', x: 0, y: 0, w: 1, h: 1 } }] }));
});

test('store: importing creates a project with assets, theme and no undo history; append adds slides', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-imp-'));
  const store = new Store(root);
  const buf = await exportPptx(sampleDeck());
  const r = await store.importPptx(buf, { filename: 'Q4 Review.pptx' });
  assert.equal(r.project, 'q4-review');
  const p = store.get(r.project);
  assert.equal(p.deck.slides.length, 2);
  assert.equal(r.slide_ids.length, 2);
  const img = p.deck.slides[0].elements.find((e) => e.type === 'image');
  assert.match(img.src, /^assets\/image-1-1-[0-9a-f]{8}\.png$/);
  assert.ok(fs.existsSync(path.join(p.dir, img.src)));
  assert.equal(p.undoStack.length, 0);
  // Same name again: a free id, never an overwrite.
  assert.equal((await store.importPptx(buf, { filename: 'Q4 Review.pptx' })).project, 'q4-review-2');
  // Append to the existing project at a position.
  const res = p.importParsed(await parsePptx(buf), { index: 1 });
  assert.equal(p.deck.slides.length, 4);
  assert.deepEqual(p.deck.slides.slice(1, 3).map((s) => s.id), res.slide_ids);
  // A file that cannot be read leaves no project behind.
  await assert.rejects(store.importPptx(Buffer.from('nope'), { filename: 'bad.pptx' }));
  assert.ok(!fs.existsSync(path.join(root, 'bad')));
  assert.match(slugFromName('季度汇报.pptx'), /^import-\d{8}-\d{4}$/);
});

test('HTTP: import creates a project, append adds slides as one undo step, bad files are 4xx', async () => {
  const { startServer } = await import('../src/server.js');
  const { client } = await import('../src/client.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-imp-http-'));
  const srv = await startServer({ port: 0, home, writeInfo: false });
  try {
    const c = client(srv.info);
    const buf = await exportPptx(sampleDeck());
    const r = await c.importPptx('季度复盘.pptx', buf, { id: 'imp-a', title: '复盘' });
    assert.equal(r.project, 'imp-a');
    assert.equal(r.title, '复盘');
    assert.equal(r.slide_ids.length, 2);
    await c.create('imp-b', 'B');
    await c.apply('imp-b', { actor: A, ops: [{ op: 'add_slide', slide_id: 'keep' }] });
    const a = await c.appendPptx('imp-b', 'x.pptx', buf, { index: 0 });
    assert.equal(a.slide_ids.length, 2);
    let deck = (await c.snapshot('imp-b')).deck;
    assert.deepEqual(deck.slides.map((s) => s.id), [...a.slide_ids, 'keep']);
    await c.undo('imp-b', A);
    deck = (await c.snapshot('imp-b')).deck;
    assert.deepEqual(deck.slides.map((s) => s.id), ['keep']);
    await assert.rejects(c.importPptx('a.pptx', Buffer.from('not a pptx')), (e) => e.status === 415);
    await assert.rejects(c.importPptx('a.pptx', Buffer.from([0x50, 0x4b, 3, 4, 1, 2])), (e) => e.status === 400);
    await assert.rejects(c.importPptx('dup.pptx', buf, { id: 'imp-a' }), (e) => e.status === 409);
    const noTok = await fetch(`${srv.info.url}/api/import/pptx`, { method: 'POST', body: buf });
    assert.equal(noTok.status, 401);
  } finally { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('store: bulk import writes deck.json once, and a failed import leaves memory and disk as they were', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-bulk-'));
  const store = new Store(root);
  const parsed = await parsePptx(await exportPptx(sampleDeck()), { filename: 'bulk.pptx' });
  const p = store.create({ id: 'bulk', title: '批量' });
  let writes = 0;
  const persist = p._persistDeck.bind(p);
  p._persistDeck = () => { writes += 1; persist(); };
  p.importParsed(parsed, { setTheme: true });
  assert.equal(writes, 1, 'one deck write for the whole import');
  const onDisk = JSON.parse(fs.readFileSync(path.join(root, 'bulk', 'deck.json'), 'utf8'));
  assert.equal(onDisk.revision, p.deck.revision);
  assert.equal(onDisk.slides.length, 2);

  // Failure late in the import (history write): nothing of this import stays.
  const before = JSON.stringify(p.deck);
  const diskBefore = fs.readFileSync(path.join(root, 'bulk', 'deck.json'), 'utf8');
  const append = p.history.append;
  const undoDepth = p.undoStack.length;
  const seen = [];
  p.on('event', (e) => seen.push(e));
  p.history.append = () => { throw new Error('disk full'); };
  assert.throws(() => p.importParsed(parsed), /disk full/);
  assert.equal(seen.length, 0, 'clients never saw the rolled-back slides');
  assert.equal(p.undoStack.length, undoDepth);
  p.history.append = append;
  assert.equal(JSON.stringify(p.deck), before);
  assert.equal(fs.readFileSync(path.join(root, 'bulk', 'deck.json'), 'utf8'), diskBefore);
  assert.equal(p._bulk, null);
  // and the project still takes normal edits, persisted as usual
  p.apply({ actor: A, ops: [{ op: 'add_slide', slide_id: 'after' }] });
  assert.ok(JSON.parse(fs.readFileSync(path.join(root, 'bulk', 'deck.json'), 'utf8')).slides.some((s) => s.id === 'after'));
});
