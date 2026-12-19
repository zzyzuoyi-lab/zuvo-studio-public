// APP-020: font family + weight. PowerPoint has only bold on/off, so weights travel
// as the family's named faces (微软雅黑 Light, Segoe UI Semibold) and come back on import.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { exportPptx } from '../src/export/pptx.js';
import { parsePptx } from '../src/import/pptx.js';
import { newDeck, applyBatch } from '../src/runtime/deck.js';
import { exportFace, parseFace, cssWeight, nearestWeight } from '../studio/fonts.js';

const agent = { kind: 'agent', id: 't' };

test('weights map to the faces Windows installs, and back', () => {
  assert.deepEqual(exportFace('Microsoft YaHei', 300, false), { fontFace: 'Microsoft YaHei Light', bold: false });
  assert.deepEqual(exportFace('Microsoft YaHei', 700, false), { fontFace: 'Microsoft YaHei', bold: true });
  assert.deepEqual(exportFace('Microsoft YaHei', 300, true), { fontFace: 'Microsoft YaHei', bold: true }, 'bold wins over a light weight');
  assert.deepEqual(exportFace('Segoe UI', 600, false), { fontFace: 'Segoe UI Semibold', bold: false });
  assert.deepEqual(exportFace('Segoe UI', 900, false), { fontFace: 'Segoe UI Black', bold: false });
  assert.deepEqual(exportFace('Source Han Sans SC', 500, false), { fontFace: 'Source Han Sans SC Medium', bold: false });
  assert.deepEqual(exportFace('Some Unknown Face', 600, false), { fontFace: 'Some Unknown Face', bold: true }, 'unknown families fall back to the bold flag');
  assert.equal(nearestWeight('Microsoft YaHei', 500), 400, 'ties go lighter');
  assert.deepEqual(parseFace('Microsoft YaHei Light'), { fontFace: 'Microsoft YaHei', fontWeight: 300 });
  assert.deepEqual(parseFace('Segoe UI Semibold'), { fontFace: 'Segoe UI', fontWeight: 600 });
  assert.deepEqual(parseFace('微软雅黑'), { fontFace: 'Microsoft YaHei' });
  assert.deepEqual(parseFace('Calibri'), { fontFace: 'Calibri' });
  assert.equal(cssWeight('Microsoft YaHei Light'), '300', 'legacy decks that name the light face still render light');
  assert.equal(cssWeight('Segoe UI', 600, false), '600');
});

test('schema accepts 100..900 in steps of 50 on elements and runs', () => {
  const ok = applyBatch(newDeck({ id: 'f' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'a', type: 'text', x: 0, y: 0, w: 400, h: 80, text: 'x', fontWeight: 350 } },
    { op: 'add_element', slide_id: 's', element: { id: 'b', type: 'text', x: 0, y: 100, w: 400, h: 80, runs: [{ text: 'light ', fontWeight: 300 }, { text: 'bold', bold: true }] } },
  ] });
  assert.equal(ok.deck.slides[0].elements[0].fontWeight, 350);
  for (const bad of [450.5, 50, 1000, '300', 333]) {
    assert.throws(() => applyBatch(ok.deck, { actor: agent, ops: [{ op: 'update_element', element_id: 'a', props: { fontWeight: bad } }] }), /fontWeight/);
  }
});

test('export writes the weighted face; import restores family + weight', async () => {
  const deck = applyBatch(newDeck({ id: 'f' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'light', type: 'text', x: 0, y: 0, w: 900, h: 90, text: '深海一万米', fontFace: 'Microsoft YaHei', fontWeight: 300, fontSize: 60 } },
    { op: 'add_element', slide_id: 's', element: { id: 'semi', type: 'text', x: 0, y: 120, w: 900, h: 60, text: 'Mariana Trench', fontFace: 'Segoe UI', fontWeight: 600 } },
    { op: 'add_element', slide_id: 's', element: { id: 'mix', type: 'text', x: 0, y: 220, w: 900, h: 60, fontFace: 'Microsoft YaHei', fontWeight: 300, runs: [{ text: '压力 ' }, { text: '1100 atm', bold: true }] } },
  ] }).deck;
  const buf = await exportPptx(deck);
  const xml = await (await JSZip.loadAsync(buf)).file('ppt/slides/slide1.xml').async('string');
  assert.match(xml, /typeface="Microsoft YaHei Light"/);
  assert.match(xml, /typeface="Segoe UI Semibold"/);
  const parsed = await parsePptx(buf);
  const light = parsed.slides[0].elements.find((e) => e.text === '深海一万米');
  assert.equal(light.fontFace, 'Microsoft YaHei');
  assert.equal(light.fontWeight, 300);
  const semi = parsed.slides[0].elements.find((e) => e.text === 'Mariana Trench');
  assert.equal(semi.fontFace, 'Segoe UI');
  assert.equal(semi.fontWeight, 600);
  const mix = parsed.slides[0].elements.find((e) => e.runs?.some((r) => r.text.includes('1100')));
  assert.ok(mix);
  // which run becomes the element style is the importer's choice; what each run looks like is not
  const eff = (r) => ((r.bold ?? mix.bold) ? 700 : r.fontWeight ?? mix.fontWeight ?? 400);
  assert.equal(eff(mix.runs.find((r) => r.text.includes('压力'))), 300);
  assert.equal(eff(mix.runs.find((r) => r.text.includes('1100'))), 700);
});
