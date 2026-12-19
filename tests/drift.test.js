// drift: direction + distance (T-030). Covers the schema, the shared
// geometry, the HTML animation style, the native PPTX timing for four
// directions x three distances (+ a number), and non-regression of every
// effect that existed before drift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { applyBatch, newDeck, sanitizeMotion } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { driftOffset, driftPx, driftDuration, animationStyle, schedule, FADE_SHARE, EASE_CSS } from '../studio/motion.js';

const agent = { kind: 'agent', id: 'a' };
const here = path.dirname(fileURLToPath(import.meta.url));
const DIRS = ['up', 'down', 'left', 'right'];
const DISTS = ['short', 'medium', 'long', 100];

test('drift: defaults equal rise (up, 24 px, 500 ms) and are written out', () => {
  assert.deepEqual(sanitizeMotion({ effect: 'drift' }), { effect: 'drift', direction: 'up', distance: 'short', trigger: 'after', delay: 0, duration: 500 });
  assert.deepEqual(driftOffset({ effect: 'drift' }), { dx: 0, dy: 24 });
});

test('drift: distance keywords, axis-aware long, numbers, default durations', () => {
  const px = (direction, distance) => driftPx({ direction, distance });
  assert.deepEqual(DIRS.map((d) => px(d, 'short')), [24, 24, 24, 24]);
  assert.deepEqual(DIRS.map((d) => px(d, 'medium')), [72, 72, 72, 72]);
  assert.deepEqual(DIRS.map((d) => px(d, 'long')), [180, 180, 320, 320], 'long = 25 % of the axis');
  assert.equal(px('left', 100), 100);
  assert.deepEqual([24, 72, 180, 320, 640].map(driftDuration), [500, 600, 750, 1000, 1000]);
  assert.equal(sanitizeMotion({ effect: 'drift', direction: 'right', distance: 'long' }).duration, 1000);
  assert.equal(sanitizeMotion({ effect: 'drift', direction: 'right', distance: 'long', duration: 1500 }).duration, 1500, 'explicit duration wins');
  assert.equal(sanitizeMotion({ effect: 'drift', distance: 99.6 }).distance, 100);
});

test('drift: offsets start opposite to the travel', () => {
  const o = (direction, distance) => driftOffset({ direction, distance });
  assert.deepEqual(o('up', 'medium'), { dx: 0, dy: 72 });
  assert.deepEqual(o('down', 'medium'), { dx: 0, dy: -72 });
  assert.deepEqual(o('left', 'long'), { dx: 320, dy: 0 });
  assert.deepEqual(o('right', 'long'), { dx: -320, dy: 0 });
});

test('drift: bad input is rejected with a clear message', () => {
  const bad = (m, re) => assert.throws(() => sanitizeMotion(m), re);
  bad({ effect: 'drift', direction: 'north' }, /direction must be one of up\|down\|left\|right/);
  bad({ effect: 'drift', distance: 'far' }, /distance must be short\|medium\|long or 8\.\.640 px/);
  bad({ effect: 'drift', distance: 4 }, /8\.\.640/);
  bad({ effect: 'drift', distance: 900 }, /8\.\.640/);
  bad({ effect: 'fade', direction: 'up' }, /only apply to effect "drift"/);
  bad({ effect: 'rise', distance: 'long' }, /only apply to effect "drift"/);
});

test('drift: schedule carries direction/distance; HTML style sets the offset', () => {
  const d = applyBatch(newDeck({ id: 'h' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'a', type: 'text', x: 0, y: 0, w: 300, h: 60, text: 'a', motion: { effect: 'drift', direction: 'left', distance: 'long', duration: 1000 } } },
    { op: 'add_element', slide_id: 's', element: { id: 'b', type: 'text', x: 0, y: 100, w: 300, h: 60, text: 'b', motion: { effect: 'fade' } } },
  ] }).deck;
  const [g] = schedule(d.slides[0]);
  assert.deepEqual(g.items[0], { id: 'a', effect: 'drift', start: 0, duration: 1000, direction: 'left', distance: 'long' });
  assert.deepEqual(Object.keys(g.items[1]).sort(), ['duration', 'effect', 'id', 'start'], 'other effects unchanged');
  assert.deepEqual(animationStyle(g.items[0]), { animationName: 'zm-fade, zm-drift', animationDuration: `${1000 * FADE_SHARE}ms, 1000ms`, animationDelay: '0ms, 0ms', timings: ['linear', EASE_CSS.decel], '--zm-dx': '320px', '--zm-dy': '0px' });
  const css = fs.readFileSync(path.join(here, '../studio/slide.css'), 'utf8');
  assert.match(css, /@keyframes zm-drift \{ from \{ translate: var\(--zm-dx, 0px\) var\(--zm-dy, 24px\) \}/);
});

test('drift: PPTX exports 4 directions x 3 distances (+ px) as native, eased entrances', async () => {
  const ops = [{ op: 'add_slide', slide_id: 's' }];
  const cases = [];
  DIRS.forEach((direction, di) => DISTS.forEach((distance, ki) => {
    const id = `d_${direction}_${distance}`;
    cases.push({ id, direction, distance });
    ops.push({ op: 'add_element', slide_id: 's', element: { id, type: 'shape', x: 360 + ki * 130, y: 120 + di * 130, w: 100, h: 100, fill: '335577', motion: { effect: 'drift', direction, distance, trigger: 'with', duration: 1000 } } });
  }));
  const d = applyBatch(newDeck({ id: 'x' }), { actor: agent, ops }).deck;
  const zip = await JSZip.loadAsync(await exportPptx(d));
  const xml = await zip.file('ppt/slides/slide1.xml').async('string');
  const idOf = new Map([...xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)].map((m) => [m[2], m[1]]));
  const effects = [...xml.matchAll(/<p:par><p:cTn id="\d+" presetID="(\d+)" presetClass="entr" presetSubtype="(\d+)"[\s\S]*?<\/p:childTnLst><\/p:cTn><\/p:par>/g)];
  assert.equal(effects.length, cases.length, 'one native effect per element');
  const preset = { up: ['42', '0'], down: ['47', '0'], left: ['2', '2'], right: ['2', '8'] };
  const expectFrom = { up: ['#ppt_x', '#ppt_y+'], down: ['#ppt_x', '#ppt_y-'], left: ['#ppt_x+', '#ppt_y'], right: ['#ppt_x-', '#ppt_y'] };
  for (const c of cases) {
    const e = effects.find((m) => m[0].includes(`<p:spTgt spid="${idOf.get(c.id)}"/>`));
    assert.ok(e, `${c.id} animated`);
    assert.deepEqual([e[1], e[2]], preset[c.direction], `${c.id} preset`);
    assert.match(e[0], /<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="\d+" dur="450"\/>/, `${c.id} fades over 45 %`);
    const anims = [...e[0].matchAll(/<p:cTn id="\d+" dur="(\d+)" decel="100000" fill="hold"\/>[\s\S]*?<p:attrName>(ppt_[xy])<\/p:attrName>[\s\S]*?<p:strVal val="([^"]*)"\/>/g)];
    assert.deepEqual(anims.map((a) => [a[1], a[2]]), [['1000', 'ppt_x'], ['1000', 'ppt_y']], `${c.id} travels the full time, decelerating`);
    const [fx, fy] = anims.map((a) => a[3]);
    const [ex, ey] = expectFrom[c.direction];
    assert.ok(ex.endsWith('+') || ex.endsWith('-') ? fx.startsWith(ex) : fx === ex, `${c.id} x from ${fx}`);
    assert.ok(ey.endsWith('+') || ey.endsWith('-') ? fy.startsWith(ey) : fy === ey, `${c.id} y from ${fy}`);
    // the moving axis carries the distance as a fraction of the slide
    const horiz = c.direction === 'left' || c.direction === 'right';
    const frac = +(horiz ? fx : fy).replace(/^#ppt_[xy][+-]/, '');
    assert.ok(Math.abs(frac - driftPx(c) / (horiz ? 1280 : 720)) < 1e-4, `${c.id} distance ${frac}`);
  }
});

test('drift: legacy effects preserve timing except for the OOXML calcmode spelling', () => {
  // tests/fixtures/legacy-motion.json was produced by the pre-drift code
  // (be12a1b + T-029 merge) with tests/fixtures/legacy-motion.mjs.
  const now = execFileSync(process.execPath, [path.join(here, 'fixtures/legacy-motion.mjs'), path.join(here, '..')]).toString();
  // Office writes lowercase calcmode. Normalize that spelling and Git line endings only.
  const expected = fs.readFileSync(path.join(here, 'fixtures/legacy-motion.json'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(now, expected.replaceAll(' calcMode=', ' calcmode='));
});
