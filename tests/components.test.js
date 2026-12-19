import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBatch, newDeck, validateDeck } from '../src/runtime/deck.js';
import { build, componentOps, KINDS, CATALOG } from '../src/components/catalog.js';
import { DIRECTIONS } from '../src/components/directions.js';

const agent = { kind: 'agent', id: 'comp' };
const img = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const chart = { type: 'line', categories: ['a', 'b', 'c'], series: [{ name: 's', values: [3, 2, 1] }] };
const SAMPLE = {
  'hero-cover': { title: 'Title\nsecond line', subtitle: 'Sub', meta: 'Meta', image: img },
  'type-cover': { title: 'Title', subtitle: 'Sub', meta: 'Meta', image: img },
  chapter: { number: '02', title: 'Chapter', summary: 'Summary', image: img },
  agenda: { title: 'Contents', current: 1, image: img, items: [{ title: 'One', note: 'n' }, { title: 'Two' }, { title: 'Three' }] },
  statement: { text: 'A claim.', attribution: 'Someone', context: 'Why it matters.' },
  'kpi-hero': { value: '42', unit: '%', label: 'Label', context: 'Context', source: 'Source' },
  'kpi-cards': { title: 'KPIs', focus: 1, items: [{ value: '1', unit: 'x', label: 'a', note: 'n' }, { value: '2', label: 'b' }, { value: '3', label: 'c' }] },
  'compare-pair': { title: 'A vs B', left: { label: 'A', value: '10', unit: 'A' }, right: { label: 'B', value: '5', unit: 'A' }, focus: 'right', reveal: 'click', verdict: 'B wins.' },
  'comparison-matrix': { title: 'Matrix', highlight: 2, columns: ['', 'A', 'B'], rows: [['x', '1', '2'], ['y', '3', '4']] },
  'financial-table': { title: 'Table', unit: 'MB', header: ['k', 'v'], rows: [['a', '1'], ['b', '2']], totals: ['sum', '3'] },
  'editorial-split': { title: 'Title', body: 'Body', chart, takeaway: 'So what.' },
  'image-mosaic': { title: 'Mosaic', images: [{ src: img, caption: 'a' }, { src: img, caption: 'b' }, { src: img, caption: 'c' }, { src: img, caption: 'd' }] },
  'image-strip': { title: 'Strip', items: [{ src: img, title: 'a', note: 'n' }, { src: img, title: 'b' }, { src: img, title: 'c' }] },
  'product-spec-hero': { title: 'Thing', image: img, specs: [{ label: 'Out', value: '48', unit: 'V' }, { label: 'Power', value: '3', unit: 'kW' }], note: 'Note' },
  'dashboard-grid': { title: 'Dash', kpis: [{ value: '1', label: 'a' }, { value: '2', label: 'b' }], chart, side: { title: 'Side', rows: [['a', '1'], ['b', '2']] } },
  'process-flow': { title: 'Flow', active: 1, note: 'Here.', steps: [{ value: '1', label: 'a' }, { value: '2', label: 'b' }, { value: '3', label: 'c' }] },
  pyramid: { title: 'Pyramid', layers: [{ title: 'Top', note: 'n' }, { title: 'Mid' }, { title: 'Base', note: 'n' }] },
  'strategy-house': { title: 'House', goal: 'Goal', base: 'Base', pillars: [{ title: 'A', note: 'n' }, { title: 'B' }, { title: 'C' }] },
  funnel: { title: 'Funnel', unit: 'k', stages: [{ label: 'a', value: 100 }, { label: 'b', value: 60 }, { label: 'c', value: 20 }] },
  cycle: { title: 'Cycle', center: 'Core', steps: [{ title: 'a', note: 'n' }, { title: 'b' }, { title: 'c' }, { title: 'd' }] },
  roadmap: { title: 'Road', milestones: [{ date: '1', title: 'a', done: true }, { date: '2', title: 'b' }, { date: '3', title: 'c' }] },
  gantt: { title: 'Gantt', from: '2026-01-01', to: '2026-03-01', ticks: [{ date: '2026-02-01', label: 'Feb' }], tasks: [{ label: 'a', start: '2026-01-01', end: '2026-01-20', state: 'done' }, { label: 'b', start: '2026-01-15', end: '2026-02-20', state: 'active' }], today: '2026-02-10' },
  'tile-map': { title: 'Map', cols: 3, rows: 2, legend: 'on', tiles: [{ label: 'a', col: 0, row: 0, on: true }, { label: 'b', col: 1, row: 1 }] },
  'team-grid': { title: 'Team', people: [{ name: 'Ann', role: 'Lead', note: 'n' }, { name: 'Bo', role: 'Eng', mark: 'B' }] },
  fishbone: { title: 'Fish', effect: 'Effect', categories: [{ title: 'a', causes: ['x', 'y'] }, { title: 'b', causes: ['z'] }, { title: 'c' }] },
};

test('components: every kind has a catalog entry and sample data', () => {
  assert.ok(KINDS.length >= 20);
  for (const k of KINDS) { assert.ok(CATALOG[k], `catalog ${k}`); assert.ok(SAMPLE[k], `sample ${k}`); }
});

test('components: every kind × direction applies cleanly, with ids, group and role', () => {
  for (const dir of Object.keys(DIRECTIONS)) {
    let deck = newDeck({ id: `c-${dir}` });
    KINDS.forEach((kind, i) => {
      const sid = `s${i}`, id = `c${i}`;
      deck = applyBatch(deck, { actor: agent, ops: [{ op: 'add_slide', slide_id: sid }, ...componentOps(sid, kind, { id, direction: dir, data: SAMPLE[kind] })] }).deck;
      const els = deck.slides[i].elements;
      assert.ok(els.length >= 2, `${kind} builds elements`);
      for (const e of els) {
        assert.equal(e.group, id, `${kind}: ${e.id} grouped`);
        assert.ok(e.role, `${kind}: ${e.id} has a role`);
        assert.ok(e.id.startsWith(`${id}_`), `${kind}: ${e.id} prefixed`);
        assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= 1280 && e.y + e.h <= 720, `${kind}: ${e.id} inside the slide`);
      }
      assert.ok(els.some((e) => e.motion), `${kind} has motion`);
    });
    const errors = validateDeck(deck).issues.filter((x) => x.level === 'error');
    assert.deepEqual(errors, [], `${dir}: no validation errors`);
  }
});

test('components: same data, same ids in every direction (restyle keeps selections)', () => {
  const ids = (dir) => build('kpi-cards', { id: 'k', direction: dir, data: SAMPLE['kpi-cards'] }).map((e) => e.id);
  assert.deepEqual(ids('copper-night'), ids('deep-field'));
  assert.deepEqual(ids('bench-white'), ids('deep-field'));
});

test('components: missing required slots and unknown kinds fail clearly', () => {
  assert.throws(() => build('funnel', { id: 'f', data: {} }), /data.stages is required/);
  assert.throws(() => build('nope', { id: 'f', data: {} }), /unknown component/);
  assert.throws(() => build('statement', { id: '1bad', data: { text: 'x' } }), /component id/);
});
