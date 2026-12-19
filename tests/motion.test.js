import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyBatch, newDeck } from '../src/runtime/deck.js';
import { exportPptx, lastMotionReport } from '../src/export/pptx.js';
import { schedule } from '../studio/motion.js';

const agent = { kind: 'agent', id: 'a' };
const deck = () => applyBatch(newDeck({ id: 'm' }), { actor: agent, ops: [
  { op: 'add_slide', slide_id: 's' },
  { op: 'add_element', slide_id: 's', element: { id: 'title', type: 'text', x: 0, y: 0, w: 600, h: 60, text: 'T', motion: { effect: 'fade' } } },
  { op: 'add_element', slide_id: 's', element: { id: 'bar1', type: 'shape', x: 0, y: 100, w: 60, h: 300, fill: '1F4E79', motion: { effect: 'wipe-up', duration: 600 } } },
  { op: 'add_element', slide_id: 's', element: { id: 'bar2', type: 'shape', x: 80, y: 100, w: 60, h: 300, fill: '1F4E79', motion: { effect: 'wipe-up', trigger: 'with', delay: 150, duration: 600 } } },
  { op: 'add_element', slide_id: 's', element: { id: 'hero', type: 'text', x: 700, y: 100, w: 300, h: 100, text: '694 W', motion: { effect: 'zoom', trigger: 'click' } } },
  { op: 'add_element', slide_id: 's', element: { id: 'step', type: 'shape', x: 700, y: 300, w: 300, h: 80, text: 'step', motion: { effect: 'fly-up', trigger: 'after' } } },
  { op: 'add_element', slide_id: 's', element: { id: 'chart', type: 'chart', chartType: 'column', x: 0, y: 450, w: 400, h: 200, categories: ['a'], series: [{ name: 's', values: [1] }], motion: { effect: 'fade' } } },
] }).deck;

test('motion: invalid values are rejected', () => {
  const bad = (motion, re) => assert.throws(() => applyBatch(newDeck({ id: 'x' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, { op: 'add_element', slide_id: 's', element: { id: 'e', type: 'text', x: 0, y: 0, w: 1, h: 1, text: 'x', motion } }] }), re);
  bad({ effect: 'wobble' }, /effect must be/);
  bad({ effect: 'fade', trigger: 'hover' }, /trigger must be/);
  bad({ effect: 'fade', duration: 50 }, /duration/);
  bad({ effect: 'fade', onclick: 1 }, /not allowed/);
});

test('motion: schedule chains after / with / click', () => {
  const g = schedule(deck().slides[0]);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].items.map((i) => [i.id, i.start]), [['title', 0], ['bar1', 500], ['bar2', 650]]);
  assert.equal(g[1].click, true);
  assert.deepEqual(g[1].items.map((i) => [i.id, i.start]), [['hero', 0], ['step', 500], ['chart', 1000]]);
});

test('motion: export writes native timing for shapes and reports the rest', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-mo-')), 'm.pptx');
  fs.writeFileSync(file, await exportPptx(deck()));
  const py = 'import zipfile,sys,xml.dom.minidom as m;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml");m.parseString(x);print(x.decode())';
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', py, file]).toString(); // parse proves well-formed XML
  const spid = (name) => xml.match(new RegExp(`<p:cNvPr id="(\\d+)" name="${name}"`))[1];
  assert.match(xml, /<\/p:clrMapOvr><p:timing>/);
  for (const [name, preset] of [['title', 10], ['bar1', 22], ['bar2', 22], ['hero', 53], ['step', 2]]) {
    assert.match(xml, new RegExp(`presetID="${preset}"[^>]*>(?:(?!presetID).)*?spid="${spid(name)}"`, 's'), `${name} animated with preset ${preset}`);
  }
  assert.match(xml, /evt="onBegin"/);
  assert.match(xml, /nodeType="clickEffect"/);
  assert.match(xml, /<p:cond delay="650"\/>/);
  // charts are native graphic frames now: animated as one object
  assert.match(xml, new RegExp(`<p:bldGraphic spid="${spid('chart')}" grpId="0"><p:bldAsOne/></p:bldGraphic>`));
  assert.deepEqual(lastMotionReport.skipped, []);
  assert.equal(lastMotionReport.animated.length, 6);
  assert.equal(lastMotionReport.animated.find((a) => a.element === 'chart').object, 'chart');
});

test('motion: rise, settle and directional wipes export with PowerPoint presets', async () => {
  const d = applyBatch(newDeck({ id: 'm2' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'a', type: 'text', x: 0, y: 0, w: 300, h: 60, text: 'a', motion: { effect: 'rise' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'b', type: 'shape', x: 0, y: 100, w: 300, h: 60, fill: '112233', motion: { effect: 'settle', trigger: 'with' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'c', type: 'shape', x: 0, y: 200, w: 300, h: 60, fill: '112233', motion: { effect: 'wipe-left' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'e', type: 'shape', x: 0, y: 300, w: 300, h: 60, fill: '112233', motion: { effect: 'wipe-down' } } },
  ] }).deck;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-mo-')), 'm2.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const py = 'import zipfile,sys,xml.dom.minidom as m;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml");m.parseString(x);print(x.decode())';
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', py, file]).toString();
  assert.match(xml, /presetID="42"[^>]*>(?:(?!presetID).)*?#ppt_y\+\.033/s);
  assert.match(xml, /presetID="53"[^>]*>(?:(?!presetID).)*?#ppt_w\*1\.08/s);
  assert.match(xml, /presetID="22" presetClass="entr" presetSubtype="2"(?:(?!presetID).)*?filter="wipe\(right\)"/s);
  assert.match(xml, /presetID="22" presetClass="entr" presetSubtype="1"(?:(?!presetID).)*?filter="wipe\(up\)"/s);
});

test('export: every shape id on a slide is unique (tables / charts included)', async () => {
  const d = applyBatch(newDeck({ id: 'u' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 't1', type: 'text', x: 0, y: 0, w: 300, h: 40, text: 'a' } },
    { op: 'add_element', slide_id: 's', element: { id: 't2', type: 'text', x: 0, y: 50, w: 300, h: 40, text: 'b', motion: { effect: 'fade' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'tb', type: 'table', x: 0, y: 100, w: 600, h: 120, rows: [['a', 'b'], ['1', '2']], motion: { effect: 'fade' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'ch', type: 'chart', chartType: 'column', x: 0, y: 300, w: 600, h: 300, categories: ['x', 'y'], series: [{ name: 's', values: [1, 2] }], motion: { effect: 'wipe-up' } } },
  ] }).deck;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-id-')), 'u.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const py = 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())';
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', py, file]).toString();
  const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)];
  assert.equal(new Set(ids.map((m) => m[1])).size, ids.length, 'duplicate cNvPr ids');
  const idOf = (n) => ids.find((m) => m[2] === n)[1];
  for (const n of ['t2', 'tb', 'ch']) assert.match(xml, new RegExp(`<p:spTgt spid="${idOf(n)}"/>`), `${n} animated by its own id`);
});

test('motion: rise / settle are opaque early and decelerate (HTML and PPTX agree)', async () => {
  const { animationStyle, FADE_SHARE, EASE_CSS } = await import('../studio/motion.js');
  assert.deepEqual(animationStyle({ effect: 'rise', duration: 1000, start: 200 }), { animationName: 'zm-fade, zm-rise', animationDuration: `${1000 * FADE_SHARE}ms, 1000ms`, animationDelay: '200ms, 200ms', timings: ['linear', EASE_CSS.decel] });
  assert.equal(animationStyle({ effect: 'wipe-up', duration: 600, start: 0 }).animationName, 'zm-wipe-up');
  const d = applyBatch(newDeck({ id: 'r' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'a', type: 'text', x: 0, y: 0, w: 300, h: 60, text: 'a', motion: { effect: 'rise', duration: 1000 } } },
    { op: 'add_element', slide_id: 's', element: { id: 'b', type: 'shape', x: 0, y: 100, w: 300, h: 60, fill: '333333', motion: { effect: 'settle', duration: 1200, trigger: 'with' } } },
  ] }).deck;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-r-')), 'r.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const py = 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())';
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', py, file]).toString();
  const fades = [...xml.matchAll(/<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="\d+" dur="(\d+)"/g)].map((m) => +m[1]);
  assert.deepEqual(fades, [450, 540]);
  const travel = [...xml.matchAll(/<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="\d+" dur="(\d+)" decel="100000"/g)].map((m) => +m[1]);
  assert.deepEqual(travel, [1000, 1000, 1200, 1200]);
});
