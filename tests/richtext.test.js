import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyBatch, newDeck, validateDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';

const agent = { kind: 'agent', id: 'a' };
const human = { kind: 'human', id: 'h' };
const deckWith = (element) => applyBatch(newDeck({ id: 't' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, { op: 'add_element', slide_id: 's', element }] }).deck;
const el0 = (d) => d.slides[0].elements[0];

test('runs: text is derived, adjacent same-style runs merge, empty runs drop', () => {
  const d = deckWith({ id: 'c', type: 'text', x: 0, y: 0, w: 300, h: 100, runs: [{ text: 'Head', bold: true }, { text: '' }, { text: '\nBody' }, { text: ' tail' }] });
  assert.equal(el0(d).text, 'Head\nBody tail');
  assert.deepEqual(el0(d).runs, [{ text: 'Head', bold: true }, { text: '\nBody tail' }]);
});

test('runs: plain text update drops formatting; runs update re-derives text', () => {
  let d = deckWith({ id: 'c', type: 'shape', x: 0, y: 0, w: 300, h: 100, runs: [{ text: 'A', bold: true }] });
  d = applyBatch(d, { actor: human, ops: [{ op: 'update_element', element_id: 'c', props: { text: 'plain' } }] }).deck;
  assert.equal(el0(d).runs, undefined);
  assert.equal(el0(d).text, 'plain');
  d = applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'c', props: { runs: [{ text: 'X', color: '#e07a1f' }, { text: 'Y' }] } }] }).deck;
  assert.equal(el0(d).text, 'XY');
  assert.equal(el0(d).runs[0].color, 'E07A1F');
});

test('runs: style-only change via inverse batch restores the old runs (undo)', () => {
  const d0 = deckWith({ id: 'c', type: 'text', x: 0, y: 0, w: 300, h: 100, runs: [{ text: 'A', bold: true }, { text: 'B' }] });
  const r = applyBatch(d0, { actor: agent, ops: [{ op: 'update_element', element_id: 'c', props: { text: 'flat' } }] });
  const back = applyBatch(r.deck, { actor: human, ops: r.inverse }).deck;
  assert.deepEqual(el0(back).runs, el0(d0).runs);
  assert.equal(el0(back).text, 'AB');
});

test('runs: bad shapes are rejected', () => {
  const bad = (runs, re) => assert.throws(() => deckWith({ id: 'c', type: 'text', x: 0, y: 0, w: 1, h: 1, runs }), re);
  bad('nope', /array/);
  bad([{ text: 'a', onclick: 'x' }], /not allowed/);
  bad([{ bold: true }], /text is required/);
  bad([{ text: 'a', fontSize: 1 }], /out of range/);
  bad([{ text: 'a', color: 'red' }], /hex color/);
  assert.throws(() => deckWith({ id: 'c', type: 'text', x: 0, y: 0, w: 1, h: 1, text: 'x', runs: [{ text: 'y' }] }), /disagree/);
  assert.throws(() => deckWith({ id: 'c', type: 'image', x: 0, y: 0, w: 1, h: 1, src: 'assets/a.png', runs: [{ text: 'y' }] }), /not allowed on image/);
});

test('runs: overflow check uses the largest run size', () => {
  const d = deckWith({ id: 'c', type: 'text', x: 0, y: 0, w: 200, h: 40, fontSize: 16, runs: [{ text: '很大的标题', fontSize: 60 }] });
  assert.ok(validateDeck(d).issues.some((i) => i.code === 'TEXT_OVERFLOW'));
});

test('export: runs become one paragraph per line with per-run properties', async () => {
  const d = deckWith({ id: 'card', type: 'shape', x: 0, y: 0, w: 300, h: 200, fill: '1F4E79', color: 'FFFFFF', runs: [{ text: '标题', bold: true, fontSize: 32 }, { text: '\n正文 ' }, { text: '强调', color: 'E07A1F', italic: true }] });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-rt-')), 'rt.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  const paras = xml.split('<a:p>').slice(1);
  assert.equal(paras.length, 2);
  const head = paras[0].match(/<a:rPr([^>]*)>.*?<a:t>标题<\/a:t>/s);
  assert.ok(head && / b="1"/.test(head[1]) && / sz="2400"/.test(head[1]) && / lang="zh-CN"/.test(head[1]), 'heading run is bold 24pt zh-CN');
  assert.match(paras[1], /<a:t>正文 <\/a:t>/);
  assert.match(paras[1], /<a:rPr[^>]* i="1"[^>]*>\s*<a:solidFill><a:srgbClr val="E07A1F"/s);
});

test('export: bullets with runs keep one bullet per paragraph', async () => {
  const d = deckWith({ id: 'l', type: 'text', x: 0, y: 0, w: 500, h: 200, bullets: true, runs: [{ text: 'A ', bold: true }, { text: 'one\nB two' }] });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-rt-')), 'b.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  const paras = xml.split('<a:p>').slice(1);
  assert.equal(paras.length, 2);
  assert.equal(paras.filter((p) => p.includes('<a:buChar')).length, 2);
  assert.equal((paras[0].match(/<a:r>/g) || []).length, 2);
});

test('validate: runs with their own colors and mixed sizes do not raise false alarms', () => {
  const d = applyBatch(newDeck({ id: 't' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's', background: '0F2A44' },
    { op: 'add_element', slide_id: 's', element: { id: 'hook', type: 'text', x: 0, y: 0, w: 1000, h: 100, runs: [{ text: 'light text ', color: 'A9C1D9', fontSize: 30 }, { text: '833 A', color: 'E07A1F', bold: true, fontSize: 30 }] } },
    { op: 'add_element', slide_id: 's', element: { id: 'kpi', type: 'text', x: 0, y: 200, w: 360, h: 300, lineHeight: 1.3, runs: [{ text: '833 A', bold: true, fontSize: 104, color: 'FFFFFF' }, { text: '\ncaption one\ncaption two', fontSize: 24, color: 'FFFFFF' }] } },
  ] }).deck;
  // first-draft design checks (level 'quality': motion, layers) are not text false alarms
  const codes = validateDeck(d).issues.filter((i) => i.level !== 'quality').map((i) => `${i.code}:${i.element_id}`);
  assert.deepEqual(codes, []);
});

test('export: chart data labels keep the data precision', async () => {
  const d = applyBatch(newDeck({ id: 't' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, { op: 'add_element', slide_id: 's', element: { id: 'c', type: 'chart', chartType: 'line', x: 0, y: 0, w: 600, h: 400, categories: ['a', 'b'], series: [{ name: 's', values: [95.1, 86] }], showValues: true } }] }).deck;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-rt-')), 'c.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print("".join(z.read(n).decode() for n in z.namelist() if n.startswith("ppt/charts/chart")))', file]).toString();
  assert.match(xml, /<c:dLbls>.*?formatCode="#,##0\.0"/s);
});

test('export: each series keeps its own label precision (T-019: 694.4 next to 0.006)', async () => {
  const d = applyBatch(newDeck({ id: 't' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, { op: 'add_element', slide_id: 's', element: { id: 'c', type: 'chart', chartType: 'column', x: 0, y: 0, w: 600, h: 400, categories: ['a', 'b', 'c'], series: [{ name: '48V', values: [1.7, 173.6, 694.4] }, { name: '800V', values: [0.006, 0.63, 2.5] }, { name: 'n', values: [3, 40, 1200] }], showValues: true } }] }).deck;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-rt-')), 'c2.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print("".join(z.read(n).decode() for n in z.namelist() if n.startswith("ppt/charts/chart")))', file]).toString();
  const codes = [...xml.matchAll(/<c:ser>[\s\S]*?<c:dLbls>\s*<c:numFmt formatCode="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(codes, ['#,##0.0', '#,##0.000', '#,##0']);
});

test('html: chart labels use the same per-series precision', async () => {
  const { decimalsOf, labelFormat } = await import('../studio/render.js');
  assert.equal(decimalsOf([1.7, 173.6, 694.4]), 1);
  assert.equal(decimalsOf([0.006, 2.5]), 3);
  assert.equal(decimalsOf([3, 1200]), 0);
  assert.equal(decimalsOf([1e-7]), 3);
  assert.equal(labelFormat(2), '#,##0.00');
});
