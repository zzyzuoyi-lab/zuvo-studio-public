// APP-023a: repeatable PPTX import benchmark with per-phase timing.
//
//   node scripts/bench/import-bench.mjs <file.pptx> [--runs 3] [--root <projects dir>] [--json out.json]
//   node scripts/bench/import-bench.mjs --make-fixture <project id> <out.pptx>   (export an existing project as the input)
//   node scripts/bench/import-bench.mjs --synthetic <slides> <elements per slide> <out.pptx>
//
// Phases: read (file -> buffer), parse (unzip + OOXML + objects, parsePptx), assets (media
// written to the project), build (applyBatch: validation + new deck), persist (deck.json /
// events.jsonl writes), history, total. Also: peak RSS, slides, elements, assets, and an
// integrity check (imported elements == parsed elements, no failures).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { parsePptx } from '../../src/import/pptx.js';
import { exportPptx } from '../../src/export/pptx.js';
import { Store } from '../../src/runtime/store.js';
import { newDeck, applyBatch } from '../../src/runtime/deck.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

if (args[0] === '--make-fixture') {
  const [, id, out] = args;
  const store = new Store(opt('--root', path.resolve('projects')));
  const p = store.get(id);
  const buf = await exportPptx(p.deck, { resolveAsset: (s) => p.resolveAsset(s) });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  console.log(JSON.stringify({ fixture: out, from: id, slides: p.deck.slides.length, elements: p.deck.slides.reduce((n, s) => n + s.elements.length, 0), bytes: buf.length }));
  process.exit(0);
}
if (args[0] === '--synthetic') {
  const [, nS, nE, out] = args;
  const ops = [];
  for (let s = 0; s < +nS; s++) {
    ops.push({ op: 'add_slide', slide_id: `s${s + 1}` });
    for (let e = 0; e < +nE; e++) {
      const x = (e % 10) * 120 + 20, y = Math.floor(e / 10) * 60 + 20;
      ops.push({ op: 'add_element', slide_id: `s${s + 1}`, element: e % 2
        ? { type: 'shape', shape: 'roundRect', x, y, w: 100, h: 44, fill: '2E6FA7', text: `项 ${e}` }
        : { type: 'text', x, y, w: 110, h: 44, text: `文字 ${s}-${e}`, fontSize: 14 } });
    }
  }
  const deck = applyBatch(newDeck({ id: 'syn' }), { actor: { kind: 'human', id: 'bench' }, ops }, { maxOps: ops.length + 1 }).deck;
  const buf = await exportPptx(deck);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  console.log(JSON.stringify({ fixture: out, slides: +nS, elements: +nS * +nE, bytes: buf.length }));
  process.exit(0);
}

const file = args[0];
if (!file) { console.error('usage: import-bench.mjs <file.pptx> [--runs N] [--root DIR] [--json OUT]'); process.exit(2); }
const runs = +opt('--runs', 3);
const root = opt('--root', fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-bench-')));

// Phase timers: wrap the functions each phase runs through.
const T = {};
const add = (k, ms) => { T[k] = (T[k] || 0) + ms; };
function timed(obj, name, phase) {
  const orig = obj[name];
  obj[name] = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { add(phase, performance.now() - t); } };
}
const store0 = new Store(root);
const P = Object.getPrototypeOf(store0.create({ id: 'bench-probe', title: 'probe' }));
timed(P, 'addAsset', 'assets');
timed(P, '_persistDeck', 'persist');
timed(P, '_emitMany', 'persist');
const H = Object.getPrototypeOf(store0.get('bench-probe').history);
timed(H, 'append', 'history');

const results = [];
let peak = 0;
const sample = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 20);
for (let r = 0; r < runs; r++) {
  for (const k of Object.keys(T)) delete T[k];
  const store = new Store(root);
  const t0 = performance.now();
  const buf = fs.readFileSync(file);
  const t1 = performance.now();
  const parsed = await parsePptx(buf, { filename: path.basename(file) });
  const t2 = performance.now();
  const id = `bench-${Date.now().toString(36)}-${r}`;
  const project = store.create({ id, title: 'bench' });
  const tA = performance.now();
  const res = project.importParsed(parsed, { setTheme: true });
  const t3 = performance.now();
  const v = project.validate();
  const t4 = performance.now();
  const parsedEls = parsed.slides.reduce((n, s) => n + s.elements.length, 0);
  const deckEls = project.deck.slides.reduce((n, s) => n + s.elements.length, 0);
  const apply = t3 - tA;
  results.push({
    run: r + 1,
    read_ms: +(t1 - t0).toFixed(1),
    parse_ms: +(t2 - t1).toFixed(1),
    assets_ms: +(T.assets || 0).toFixed(1),
    build_ms: +(apply - (T.assets || 0) - (T.persist || 0) - (T.history || 0)).toFixed(1),
    persist_ms: +(T.persist || 0).toFixed(1),
    history_ms: +(T.history || 0).toFixed(1),
    import_ms: +apply.toFixed(1),
    validate_ms: +(t4 - t3).toFixed(1),
    total_ms: +(t4 - t0).toFixed(1),
    slides: project.deck.slides.length,
    elements: deckEls,
    parsed_elements: parsedEls,
    assets: parsed.media.size,
    failed: (res.report?.notes || []).filter((n) => n.details).reduce((n, x) => n + (x.count || 0), 0),
    integrity: deckEls === parsedEls ? 'ok' : `MISMATCH ${deckEls}/${parsedEls}`,
  });
  fs.rmSync(path.join(root, id), { recursive: true, force: true });
}
clearInterval(sample);
const med = (k) => { const xs = results.map((x) => x[k]).sort((a, b) => a - b); return xs[Math.floor(xs.length / 2)]; };
const summary = { file: path.basename(file), bytes: fs.statSync(file).size, runs, root_on: root, peak_rss_mb: Math.round(peak / 1048576), median: Object.fromEntries(['read_ms', 'parse_ms', 'assets_ms', 'build_ms', 'persist_ms', 'history_ms', 'import_ms', 'validate_ms', 'total_ms'].map((k) => [k, med(k)])), last: results[results.length - 1], node: process.version };
console.log(JSON.stringify(summary, null, 1));
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ summary, results }, null, 1));
fs.rmSync(path.join(root, 'bench-probe'), { recursive: true, force: true });
