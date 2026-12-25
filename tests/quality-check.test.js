import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { newDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { inspectPackage } from '../src/export/quality-check.js';
import { example, order } from '../studio/chart-model.js';

const deckOf = (...pages) => ({
  ...newDeck({ id: 'quality' }),
  slides: pages.map((elements, i) => ({ id: 's' + i, elements })),
});
const plot = (type, id = 'graph') => ({ ...example(type), id });
const image = {
  type: 'image', id: 'photo', x: 0, y: 0, w: 1280, h: 720,
  src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
};
const title = { id: 'heading', type: 'text', text: '河畔与春风', x: 24, y: 12, w: 240, h: 48, morph: 'title' };
const buffer = zip => zip.generateAsync({ type: 'nodebuffer' });
const chartParts = zip => zip.file(/^ppt\/charts\/chart\d+\.xml$/).map(f => f.name)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const workbookFor = chart => chart.replace(/^ppt\/charts\/chart(\d+)\.xml$/, 'ppt/embeddings/Microsoft_Excel_Worksheet$1.xlsx');
async function alter(zip, name, regex, replacement) {
  const xml = await zip.file(name).async('string');
  const updated = xml.replace(regex, replacement);
  assert.notEqual(xml, updated, '修改测试样本 ' + name);
  zip.file(name, updated);
}

test('逐页回读原生文字、带字形状、线条和表格，不把背景图加文本当作整页贴图', async () => {
  const card = { id: 'box', type: 'shape', shape: 'rect', text: '区域', x: 10, y: 50, w: 120, h: 50 };
  const table = { id: 'data', type: 'table', rows: [['名称', '数量'], ['春', '0']], x: 20, y: 200, w: 300, h: 140 };
  const rule = { id: 'rule', type: 'line', x: 40, y: 120, w: 500, h: 0 };
  const deck = deckOf([image, title], [card, table, rule], [image], []);
  deck.slides[3].background = { image: image.src };
  const bytes = await exportPptx(deck);
  const { pages } = await inspectPackage(bytes, deck);
  assert.deepEqual(pages[0], { page: 1, chartCount: 0, editableTextCount: 1, imageCount: 1, shapeCount: 0, issues: [] });
  assert.deepEqual(pages[1], { page: 2, chartCount: 0, editableTextCount: 5, imageCount: 0, shapeCount: 2, issues: [] });
  for (const page of pages.slice(2)) {
    assert.equal(page.chartCount, 0);
    assert.equal(page.issues[0].kind, 'editable');
    assert.equal(page.issues[0].level, 'warning');
    assert.match(page.issues[0].message, /整页贴图/);
  }
});

test('内嵌工作簿、图表缓存和源数据在每种原生图表上对应，包含气泡、散点与瀑布', async () => {
  const deck = deckOf(...order.map(type => [plot(type)]));
  const bytes = await exportPptx(deck);
  const { pages } = await inspectPackage(bytes, deck);
  assert.equal(pages.length, order.length);
  for (const p of pages) {
    assert.equal(p.chartCount, 1);
    assert.deepEqual(p.issues, [], order[p.page - 1]);
  }
});

test('同页多图分别追踪缓存、引用范围与工作簿，数值零不能当空白', async () => {
  const a = { ...plot('column', 'left'), series: [{ name: '甲', values: [91, 0] }], categories: ['上', '下'] };
  const b = { ...plot('column', 'right'), series: [{ name: '乙', values: [47, 22] }], categories: ['左', '右'] };
  const deck = deckOf([title], [a, b]);
  const bytes = await exportPptx(deck);
  assert.deepEqual((await inspectPackage(bytes, deck)).pages[1].issues, []);
  const zip = await JSZip.loadAsync(bytes);
  const [first, second] = chartParts(zip);
  await alter(zip, first, '<c:v>91</c:v>', '<c:v>93</c:v>');
  const sheet = workbookFor(second);
  const book = await JSZip.loadAsync(await zip.file(sheet).async('nodebuffer'));
  await alter(book, 'xl/worksheets/sheet1.xml', '<v>47</v>', '<v>48</v>');
  zip.file(sheet, await buffer(book));
  const { pages } = await inspectPackage(await buffer(zip), deck);
  assert.deepEqual(pages[0].issues, []);
  assert.equal(pages[1].chartCount, 2);
  assert.equal(pages[1].issues.length, 2);
  assert.ok(pages[1].issues.every(i => i.kind === 'chart' && i.level === 'error'));
  assert.match(pages[1].issues[0].message, /left.*缓存.*91.*93/);
  assert.match(pages[1].issues[1].message, /right.*工作簿.*47.*48/);
  await alter(zip, first, 'Sheet1!$B$2:$B$3', 'Sheet1!$D$2:$D$3');
  const incorrect = (await inspectPackage(await buffer(zip), deck)).pages[1];
  assert.ok(incorrect.issues.some(i => /left.*引用无效/.test(i.message)));
});

test('工作簿丢失时仍校验缓存点的索引与序列，原生图表丢失时不误报为零图通过', async () => {
  const deck = deckOf([plot('bubble')], [plot('line')]);
  const zip = await JSZip.loadAsync(await exportPptx(deck));
  const [first] = chartParts(zip);
  zip.remove(workbookFor(first));
  await alter(zip, first, /(<c:bubbleSize>[\s\S]*?<c:pt idx=")0"/, (_, prefix) => prefix + '1"');
  await alter(zip, 'ppt/slides/slide2.xml', /<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/, '');
  const { pages } = await inspectPackage(await buffer(zip), deck);
  assert.ok(pages[0].issues.some(i => /缺少.*工作簿/.test(i.message)));
  assert.ok(pages[0].issues.some(i => /气泡大小.*索引/.test(i.message)));
  assert.equal(pages[1].chartCount, 0);
  assert.ok(pages[1].issues.some(i => i.kind === 'chart' && /缺少.*原生图表/.test(i.message)));
});

test('实际 XML 越界、旋转越界、丢字、贴图取代标题和缺页都定位到受影响的页', async () => {
  const rotated = { ...title, id: 'tilted', x: 50, y: 2, rot: 45 };
  const deck = deckOf([title], [rotated], [title], [title]);
  const zip = await JSZip.loadAsync(await exportPptx(deck));
  await alter(zip, 'ppt/slides/slide1.xml', /<a:off x="\d+" y="\d+"\/>(?=<a:ext cx="[1-9])/, '<a:off x="-95250" y="0"/>');
  await alter(zip, 'ppt/slides/slide1.xml', title.text, '无');
  const other = await JSZip.loadAsync(await exportPptx(deckOf([image])));
  zip.file('ppt/slides/slide3.xml', await other.file('ppt/slides/slide1.xml').async('string'));
  zip.remove('ppt/slides/slide4.xml');
  const { pages } = await inspectPackage(await buffer(zip), deck);
  assert.ok(pages[0].issues.some(i => i.kind === 'bounds' && /heading.*左边/.test(i.message)));
  assert.ok(pages[0].issues.some(i => i.kind === 'editable' && /文字/.test(i.message)));
  assert.ok(pages[1].issues.some(i => i.kind === 'bounds' && /tilted.*上边/.test(i.message)));
  assert.ok(pages[2].issues.some(i => i.kind === 'editable' && i.level === 'error' && /heading/.test(i.message)));
  assert.ok(pages[2].issues.some(i => /整页贴图/.test(i.message)));
  assert.ok(pages[3].issues.some(i => i.level === 'error' && /缺少这一页/.test(i.message)));
});
