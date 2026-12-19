import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {
  chartProblem,
  styles,
  templateList,
  example,
  bridgeData,
  recommend,
  chartAdvice,
} from '../studio/chart-model.js';
import { chartScene, chartSVG, percentLabels, chartRange, scaleFor } from '../studio/chart-render.js';
import { parseTable, dataFromGrid, gridOf } from '../studio/chart-data.js';
import { applyBatch, newDeck } from '../src/runtime/deck.js';
import { Store } from '../src/runtime/store.js';
import { chartThemeAction } from '../studio/chart-model.js';
import { compositionIssues } from '../src/runtime/delivery.js';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { projectTools } from '../src/bridge/project-tools.js';
import { exportPptx } from '../src/export/pptx.js';
import { parsePptx } from '../src/import/pptx.js';
import { chartWorkbook } from '../src/runtime/extract.js';
import { offlineHtml } from '../src/export/offline.js';
const person = { kind: 'human', id: 'studio' };
const base = (element) =>
  applyBatch(newDeck({ id: 'sample' }), {
    actor: person,
    ops: [
      { op: 'add_slide', slide_id: 's' },
      { op: 'add_element', slide_id: 's', element: { ...element, id: 'chart' } },
    ],
  }).deck;
const key = (d) => d.slides[0].elements[0];

test('Charts: 60 unique combinations, distinct geometry and responsive vector output', () => {
  const all = templateList();
  assert.equal(all.length, 60);
  assert.equal(new Set(all.map((x) => x.id)).size, 60);
  const geometry = new Set();
  for (const { chartType, chartTheme } of all) {
    const el = example(chartType, chartTheme);
    assert.equal(chartProblem(el), '');
    assert.deepEqual(dataFromGrid(gridOf(el), el), el);
    if (chartType === 'bar')
      geometry.add(JSON.stringify(chartScene(el).marks.map(({ tag, x, y, r, width }) => [tag, x, y, r, width])));
    for (const [w, h] of [
      [900, 520],
      [480, 400],
      [1130, 340],
    ]) {
      const svg = chartSVG({ ...el, w, h });
      assert.match(svg, /^<svg /);
      assert.doesNotMatch(svg, /<image|NaN|undefined|Infinity/);
      assert.equal(key(base({ ...el, w, h })).chartTheme, chartTheme);
    }
  }
  assert.equal(geometry.size, styles.length);
  const html = offlineHtml(base(example('line')), () => null);
  assert.match(html, /zuvo\/chart-render.js/);
  assert.match(html, /zuvo\/chart-model.js/);
});

test('Charts: exact proportions, independent sign stacks, numeric X positions and proportional bubbles', () => {
  assert.deepEqual(percentLabels([1, 1, 1]), ['33.4%', '33.3%', '33.3%']);
  assert.equal(
    chartProblem({ ...example('pie'), series: [{ name: 'a', values: [0, 0, 0, 0] }] }).length > 0,
    true,
  );
  assert.match(chartProblem({ ...example('doughnut'), series: [{ name: 'x', values: [-1, 3, 4, 2] }] }), /非负/);
  const full = chartScene({ ...example('pie'), categories: ['A'], series: [{ name: 'x', values: [5] }] });
  assert.ok(full.marks.some((m) => m.tag === 'circle' && m.r > 80));
  const e = {
    ...example('stacked'),
    categories: ['a', 'b'],
    series: [
      { name: 'a', values: [50, -50] },
      { name: 'b', values: [80, -40] },
      { name: 'c', values: [-7, 2] },
    ],
  };
  const r = chartRange(e);
  assert.ok(r.lo <= -90 && r.hi >= 130);
  assert.ok(scaleFor([-6, -3]).hi >= 0);
  assert.equal(scaleFor([0, 0]).at(0), 0);
  assert.match(chartProblem({ ...example('column'), yMin: 1 }), /零基线/);
  const xy = {
    ...example('bubble'),
    categories: ['0', '1', '10'],
    series: [{ name: 'y', values: [0, 1, 2], sizes: [1, 4, 9] }],
  };
  assert.equal(chartScene(xy).marks.filter((x) => x.tag === 'circle').length, 5);
  const circles = chartScene({ ...xy, showLegend: false })
    .marks.filter((x) => x.tag === 'circle')
    .sort((a, b) => a.x - b.x);
  assert.equal(circles.length, 3);
  assert.ok(Math.abs((circles[1].x - circles[0].x) / (circles[2].x - circles[0].x) - 0.1) < 1e-8);
  assert.ok(Math.abs((circles[2].r / circles[0].r) ** 2 - 9) < 1e-8);
  assert.deepEqual(
    bridgeData(example('waterfall')).map((x) => x.to),
    [1000, 1340, 1120, 1200, 1140, 1140],
  );
  const zero = { ...example('line'), categories: ['a', 'b'], series: [{ name: 'x', values: [0, 0] }] };
  assert.doesNotMatch(chartSVG(zero), /NaN|Infinity/);
});
test('Charts: import quoted CSV, TSV and pasted Excel values safely', () => {
  const items = parseTable('\uFEFF分部,营业额\r\n"华南,华东",12.5\r\n"A""B",-0.1\r\n');
  assert.deepEqual(items, [
    ['分部', '营业额'],
    ['华南,华东', '12.5'],
    ['A"B', '-0.1'],
  ]);
  const data = dataFromGrid(items, example('column'));
  assert.deepEqual(data.series[0].values, [12.5, -0.1]);
  assert.throws(() => dataFromGrid(parseTable('x\ty\nA\t\nB\t1'), example('column')), /数字/);
  assert.throws(() => dataFromGrid(parseTable('x,y\nA,=2+3'), example('column')), /数字/);
  assert.throws(() => parseTable('x,y\n"数据,1'), /闭合/);
  assert.doesNotMatch(chartSVG({ ...example('bar'), title: '<script>alert(1)</script>' }), /<script>/);
  assert.throws(
    () =>
      dataFromGrid(
        [
          ['x', 'a'],
          ['A', '1'],
        ],
        example('scatter'),
      ),
    /数值 X/,
  );
  assert.throws(
    () =>
      dataFromGrid(
        [
          ['x', 'a', 'size'],
          ['1', '1', '0'],
        ],
        example('bubble'),
      ),
    /正数/,
  );
});
test('Charts: invalid edits are atomic, style changes retain original motion and allow undo', () => {
  const original = base({ ...example('bar'), motion: { effect: 'fade' } });
  const edit = (props) =>
    applyBatch(original, { actor: person, ops: [{ op: 'update_element', element_id: 'chart', props }] });
  for (const p of [
    { categories: ['too short'] },
    { chartTheme: '__proto__' },
    { barRatio: 999 },
    { holeSize: 0 },
    { highlight: 10 },
    { series: [] },
    { chartBackground: 'invalid' },
  ])
    assert.throws(() => edit(p));
  const change = edit({ chartTheme: 'future' });
  assert.equal(key(change.deck).chartTheme, 'future');
  assert.deepEqual(key(change.deck).motion, key(original).motion);
  const undone = applyBatch(change.deck, { actor: person, ops: change.inverse }).deck;
  assert.equal(key(undone).chartTheme, 'consulting');
  assert.deepEqual(key(undone).series, key(original).series);
});
test('Charts: native chart, separately editable workbook and round-trip for all 60 presets', async () => {
  const inputs = templateList().map(({ chartType, chartTheme }, i) => ({
    ...example(chartType, chartTheme),
    id: 'plot' + i,
    motion: { effect: 'fade' },
  }));
  const d = {
    ...newDeck({ id: 'proof' }),
    slides: inputs.map((element, i) => ({ id: 'page' + i, elements: [element] })),
  };
  const bytes = await exportPptx(d);
  const z = await JSZip.loadAsync(bytes);
  const back = await parsePptx(bytes);
  const charts = z.file(/^ppt\/charts\/chart\d+\.xml$/);
  assert.equal(charts.length, 60);
  assert.equal(z.file(/\.xlsx$/).length, 60);
  for (const [i, e] of inputs.entries()) {
    const el = back.slides[i].elements[0];
    assert.equal(el.type, 'chart');
    assert.equal(el.chartTheme, e.chartTheme);
    assert.equal(el.chartType, e.chartType);
    assert.deepEqual(el.series, e.series);
    assert.deepEqual(el.categories, e.categories);
    assert.equal(el.title, e.title);
    assert.equal(el.unit, e.unit);
    assert.equal(el.sizeTitle, e.sizeTitle);
    assert.ok(el.motion);
    const xml = await charts[i].async('string');
    if (e.chartTheme === 'consulting' && ['column', 'bar', 'grouped'].includes(e.chartType))
      assert.match(xml, /<a:gradFill/);
    assert.doesNotMatch(xml, /NaN|Infinity|<c:size val="\d+\.\d+"/);
  }
  const edited = await chartWorkbook(await z.file(/\.xlsx$/)[0].async('nodebuffer'));
  assert.equal(edited[0].rows[1][1], '440');
});
test('Charts: MCP design proposal and scoped native edit in a running Studio session', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'charts-mcp-'));
  const srv = await startServer({ port: 0, home, writeInfo: false });
  t.after(async () => {
    await srv.close();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 4 });
  });
  const api = client(srv.info),
    actor = { kind: 'agent', id: 'codex' },
    id = 'chart-demo';
  await api.create(id, 'Charts');
  const el = { ...example('bar'), id: 'rank', motion: { effect: 'wipe-right' } };
  await api.apply(id, {
    actor: person,
    ops: [
      { op: 'add_slide', slide_id: 's' },
      { op: 'add_element', slide_id: 's', element: el },
      {
        op: 'add_element',
        slide_id: 's',
        element: { id: 'other', type: 'text', text: '2024', x: 90, y: 30, w: 320, h: 40 },
      },
    ],
  });
  const project = srv.store.get(id);
  project.heartbeat({ agent_id: 'codex', state: 'idle', session_id: 'chart-test' }, 'bridge');
  const j = project.createJob({
    instruction: '保留原始数据，改用现代编辑主题',
    slide_id: 's',
    element_ids: ['rank'],
    routing: { mode: 'manual', target_agent_id: 'codex' },
  });
  const claim = project.claimNext('codex', 'chart-test');
  assert.match(claim.context.chart_design, /zppt_chart_design/);
  const tools = await projectTools(srv.info, project, () => ({
    job: j.id,
    thread: 't',
    turn: 'turn',
    session: 'chart-test',
  }));
  t.after(() => tools.close());
  const call = async (tool, args) => {
    const r = await tools.invoke({ tool: 'zppt_' + tool, arguments: args, threadId: 't', turnId: 'turn' });
    assert(r.success, r.contentItems[0].text);
    return JSON.parse(r.contentItems[0].text);
  };
  const catalog = await call('chart_design', { query: '条形' });
  assert.equal(catalog.templates.length, 5);
  const plan = await call('chart_design', {
    intent: 'rank',
    chartTheme: 'editorial',
    categories: el.categories,
    series: el.series,
    title: el.title,
    unit: el.unit,
  });
  assert.equal(plan.template, 'bar-editorial');
  assert.equal(plan.element.chartType, 'bar');
  const loaded = await api.loadRecipes(['base.layered-page-foundation'], actor);
  const { plan_id } = await api.designPlan(id, {
    actor,
    job_id: j.id,
    task: 'visual_polish',
    recipes: loaded.recipes.map(({ id, load_token }) => ({ id, load_token })),
  });
  await call('apply_ops', {
    plan_id,
    stage: '更新条形图视觉主题',
    wait_for_render: false,
    ops: [{ op: 'update_element', element_id: 'rank', props: { chartTheme: plan.element.chartTheme } }],
  });
  const { deck } = await api.snapshot(id);
  assert.equal(key(deck).chartTheme, 'editorial');
  assert.deepEqual(key(deck).series, el.series);
  assert.equal(key(deck).motion.effect, 'wipe-right');
  const denied = await tools.invoke({
    tool: 'zppt_apply_ops',
    arguments: { plan_id, ops: [{ op: 'update_element', element_id: 'other', props: { text: 'invalid' } }] },
    threadId: 't',
    turnId: 'turn',
  });
  assert(!denied.success);
  await api.recordRecipeUse(id, {
    actor,
    plan_id,
    recipe_id: 'base.layered-page-foundation',
    element_ids: ['rank'],
  });
  const result = await api.verifyRecipeUse(id, { actor, plan_id });
  assert.ok(result.recipes[0].verified);
  await api.updateJob(id, j.id, { agent_id: 'codex', status: 'completed', message: '图表已更新' });
  assert.equal((await api.job(id, j.id)).job.status, 'completed');
  assert.equal(
    recommend({ intent: 'compare', categories: el.categories, series: el.series }).element.chartType,
    'column',
  );
  assert(chartAdvice(example('waterfall')).some((x) => x.includes('堆叠')));
});

test('Charts: zeros survive in editable sheets, signed waterfall and paired bubble data', async () => {
  const line = {
    ...example('line'),
    title: 'A < B & growth',
    categories: ['1月', '2月', '3月'],
    series: [
      { name: 'X & Y', values: [0, 0.052, -0.04] },
      { name: 'B', values: [1, 0, 0] },
    ],
  };
  const crossing = {
    ...example('waterfall'),
    categories: ['期初', '支出', '回款', '下调'],
    series: [{ name: '变动', values: [7, -11, 9, -10] }],
  };
  const bubble = {
    ...example('bubble'),
    categories: ['0', '5', '9'],
    series: [
      { name: 'A', values: [0, -5, 2], sizes: [1, 3, 5] },
      { name: 'B', values: [1, 0, -4], sizes: [9, 4, 7] },
    ],
  };
  const items = [line, crossing, bubble];
  const slides = items.map((e, i) => ({ id: 's' + i, elements: [{ ...e, id: 'item' + i }] }));
  const buf = await exportPptx({ ...newDeck({ id: 'mixed' }), slides });
  const zip = await JSZip.loadAsync(buf);
  const result = await parsePptx(buf);
  for (const [i, item] of items.entries()) {
    const re = result.slides[i].elements[0];
    assert.deepEqual(re.series, item.series);
    assert.deepEqual(re.categories, item.categories);
    assert.equal(re.title, item.title);
    const [sheet] = await chartWorkbook(await zip.file(/\.xlsx$/)[i].async('nodebuffer'));
    assert.ok(sheet.rows.slice(1).every((row) => row.every((cell) => cell !== '')));
    if (i === 0) assert.deepEqual(sheet.rows[1], ['1月', '0', '1']);
    if (i === 1) assert.deepEqual(sheet.rows.at(-1), ['合计', '0', '-5', '0', '0', '0', '0']);
    if (i === 2) assert.deepEqual(sheet.rows[1], ['0', '0', '1', '1', '9']);
  }
  assert.equal(chartScene(crossing).marks.filter((m) => m.t === '合计').length, 2);
});

test('Charts: distinguish a visible primary plot from a hidden plot or small decoration', () => {
  const deck = base(example('bar'));
  assert.deepEqual(compositionIssues(deck), []);
  const slide = deck.slides[0];
  const el = key(deck);
  for (const patch of [{ opacity: 0 }, { x: 1280 }, { w: 100, h: 100 }]) {
    const candidate = { ...deck, slides: [{ ...slide, elements: [{ ...el, ...patch }] }] };
    assert(compositionIssues(candidate).some((x) => x.code === 'VISUAL_TOO_SMALL'));
  }
  slide.elements.push({ type: 'shape', shape: 'rect', x: 0, y: 0, w: 1280, h: 720, fill: 'FFFFFF' });
  assert(compositionIssues(deck).some((x) => x.code === 'VISUAL_TOO_SMALL'));
});

test('Charts: changing axis and data together is validated on the completed transaction', () => {
  const deck = base(example('column'));
  const set = (props) => ({ op: 'update_element', element_id: 'chart', props });
  const series = [{ name: '收入', values: [0, 5, 4] }];
  const edited = applyBatch(deck, {
    actor: person,
    ops: [set({ categories: ['三月', '四月', '五月'] }), set({ series, yMin: 0, yMax: 5 })],
  });
  assert.deepEqual(key(edited.deck).series, series);
  assert.throws(() => applyBatch(edited.deck, { actor: person, ops: [set({ yMax: 4 })] }), /轴范围/);
  assert.deepEqual(
    key(applyBatch(edited.deck, { actor: person, ops: edited.inverse }).deck).series,
    key(deck).series,
  );
});

test('Charts: a deck-wide theme action is one undo/redo gesture across pages', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'chart-theme-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 4 }));
  const p = new Store(home).create({ id: 'theme', title: 'Theme test' });
  const initial = ['consulting', 'future', 'academic'];
  p.apply({
    actor: person,
    ops: initial.flatMap((theme, i) => [
      { op: 'add_slide', slide_id: 's' + i },
      { op: 'add_element', slide_id: 's' + i, element: { ...example('bar', theme), id: 'plot' + i } },
    ]),
  });
  p.apply({
    actor: person,
    summary: chartThemeAction,
    ops: initial.map((_, i) => ({
      op: 'update_element',
      element_id: 'plot' + i,
      props: { chartTheme: 'editorial' },
    })),
  });
  const themes = () => p.deck.slides.map((s) => s.elements[0].chartTheme);
  p.undo(person, { single: true });
  assert.deepEqual(themes(), initial);
  p.redo(person);
  assert.deepEqual(
    themes(),
    initial.map(() => 'editorial'),
  );
});
