// APP-019: capabilities the tutorial recipes need (T001-T008): picture
// backgrounds, slide-background fill, gradients, shadows, slide transitions
// (fade / push / morph) and emphasis / exit / path motion, in the runtime,
// the shared schedule and the native PPTX export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyBatch, newDeck, validateDeck } from '../src/runtime/deck.js';
import { exportPptx, lastMotionReport } from '../src/export/pptx.js';
import { schedule, motionClass } from '../studio/motion.js';
import { imageSize } from '../src/export/effects.js';

const agent = { kind: 'agent', id: 'a' };
// 2x1 red PNG: the background is wider than 16:9 -> cropped left/right
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAJ/wH/lJ6dFQAAAABJRU5ErkJggg==';
const ring = 'M0 0 L1 0 L1 1 L0 1 Z M0.3 0.3 L0.3 0.7 L0.7 0.7 L0.7 0.3 Z';

const build = () => applyBatch(newDeck({ id: 'cap' }), { actor: agent, ops: [
  { op: 'add_slide', slide_id: 's1', background: { image: PNG, color: '20303A' } },
  { op: 'add_element', slide_id: 's1', element: { id: 'win', type: 'shape', shape: 'ellipse', x: 100, y: 100, w: 300, h: 300, fill: 'slide-bg', morph: 'ring', shadow: { blur: 50, opacity: 0.8, distance: 0, size: 1.02 } } },
  { op: 'add_element', slide_id: 's1', element: { id: 'glass', type: 'shape', shape: 'diamond', x: 500, y: 100, w: 300, h: 300, fill: { type: 'radial', stops: [{ color: '7FB24A', pos: 0, opacity: 0 }, { color: '7FB24A', pos: 1 }] } } },
  { op: 'add_element', slide_id: 's1', element: { id: 'scrim', type: 'shape', x: 0, y: 0, w: 1280, h: 720, fill: { type: 'linear', angle: 90, stops: [{ color: '000000', pos: 0, opacity: 0.39 }, { color: '000000', pos: 1, opacity: 0.75 }] } } },
  { op: 'add_element', slide_id: 's1', element: { id: 'mask', type: 'shape', shape: 'custom', path: ring, x: 0, y: 0, w: 600, h: 600, fill: '000000', motion: [
    { effect: 'scale', scale: 8, duration: 3500 },
    { effect: 'spin', angle: 360, trigger: 'with', duration: 3500 },
    { effect: 'fade-out', trigger: 'with', delay: 1250, duration: 2250 },
  ] } },
  { op: 'add_element', slide_id: 's1', element: { id: 'pane', type: 'shape', x: 0, y: 0, w: 400, h: 720, fill: 'slide-bg', motion: { effect: 'move', direction: 'left', distance: 640, duration: 2000, trigger: 'click' } } },
  { op: 'add_slide', slide_id: 's2', background: { image: PNG }, transition: { kind: 'morph', duration: 2000 } },
  { op: 'add_element', slide_id: 's2', element: { id: 'win2', type: 'shape', shape: 'ellipse', x: 500, y: 200, w: 400, h: 400, rot: 90, fill: 'slide-bg', morph: 'ring' } },
  { op: 'add_slide', slide_id: 's3', transition: { kind: 'push', direction: 'up', duration: 600 } },
  { op: 'add_element', slide_id: 's3', element: { id: 't3', type: 'text', x: 100, y: 100, w: 400, h: 60, text: 'x' } },
] }).deck;

test('capabilities: schema accepts the tutorial fields and rejects bad values', () => {
  const d = build();
  assert.deepEqual(d.slides[0].background, { image: PNG, color: '20303A' });
  assert.equal(d.slides[1].transition.kind, 'morph');
  assert.equal(d.slides[0].elements[0].shadow.size, 1.02);
  assert.equal(d.slides[0].elements[2].fill.angle, 90);
  assert.equal(d.slides[0].elements[3].motion.length, 3);
  const bad = (ops, re) => assert.throws(() => applyBatch(newDeck({ id: 'x' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, ...ops] }), re);
  const el = (e) => [{ op: 'add_element', slide_id: 's', element: { id: 'e', type: 'shape', x: 0, y: 0, w: 10, h: 10, ...e } }];
  bad(el({ fill: { type: 'conic', stops: [{ color: '000000' }, { color: 'FFFFFF' }] } }), /fill.type/);
  bad(el({ fill: { stops: [{ color: '000000' }] } }), /2..10 stops/);
  bad(el({ shadow: { size: 3 } }), /shadow.size/);
  bad(el({ motion: { effect: 'scale', scale: 50 } }), /motion.scale/);
  bad(el({ motion: { effect: 'spin', direction: 'up' } }), /only apply to effect "drift" or "move"/);
  bad(el({ motion: { effect: 'spin', scale: 2 } }), /not allowed on effect "spin"/);
  bad(el({ motion: { effect: 'fade', scale: 2 } }), /not allowed/);
  bad([{ op: 'add_element', slide_id: 's', element: { id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'a', fill: 'slide-bg' } }], /only applies to shapes/);
  bad([{ op: 'set_slide', slide_id: 's', props: { transition: { kind: 'vortex' } } }], /transition.kind/);
  bad([{ op: 'set_slide', slide_id: 's', props: { transition: { kind: 'fade', direction: 'up' } } }], /only applies to push/);
  bad([{ op: 'set_slide', slide_id: 's', props: { layout: 'x' } }], /not allowed/);
});

test('capabilities: validator knows morph keys, slide-bg and picture backgrounds', () => {
  const d = build();
  assert.deepEqual(validateDeck(d).issues.filter((i) => i.level === 'error'), []);
  const dup = applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'glass', props: { morph: 'ring' } }] }).deck;
  assert.ok(validateDeck(dup).issues.some((i) => i.code === 'DUPLICATE_MORPH'));
  const plain = applyBatch(newDeck({ id: 'p' }), { actor: agent, ops: [{ op: 'add_slide', slide_id: 's' }, { op: 'add_element', slide_id: 's', element: { id: 'w', type: 'shape', x: 0, y: 0, w: 10, h: 10, fill: 'slide-bg' } }] }).deck;
  assert.ok(validateDeck(plain).issues.some((i) => i.code === 'SLIDE_BG_FILL_PLAIN'));
});

test('capabilities: schedule carries several motions per element with their classes', () => {
  const g = schedule(build().slides[0]);
  assert.deepEqual(g[0].items.map((i) => [i.id, i.effect, i.start]), [['mask', 'scale', 0], ['mask', 'spin', 0], ['mask', 'fade-out', 1250]]);
  assert.equal(g[0].items[0].scale, 8);
  assert.deepEqual(g[1].items.map((i) => [i.effect, i.direction, i.distance]), [['move', 'left', 640]]);
  assert.deepEqual(['fade', 'scale', 'spin', 'fade-out', 'move'].map(motionClass), ['entr', 'emph', 'emph', 'exit', 'path']);
});

test('capabilities: PPTX gets native background, bg fill, gradients, shadow, transitions and motion', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-cap-')), 'c.pptx');
  fs.writeFileSync(file, await exportPptx(build()));
  const py = 'import zipfile,sys,xml.dom.minidom as m\nz=zipfile.ZipFile(sys.argv[1])\nfor n in ["ppt/slides/slide1.xml","ppt/slides/slide2.xml","ppt/slides/slide3.xml"]:\n  x=z.read(n);m.parseString(x);print(x.decode());print("@@@")';
  const [s1, s2, s3] = execFileSync('python3', ['-I', '-X', 'utf8', '-c', py, file]).toString().split('@@@');
  // picture background, cropped to cover a 2:1 picture into 16:9
  assert.match(s1, /<p:bg><p:bgPr><a:blipFill[^>]*><a:blip r:embed="[^"]+">[\s\S]*?<\/a:blip><a:srcRect l="5556" r="5556"\/>/);
  // slide background fill + morph name + halo shadow
  assert.match(s1, /<p:sp useBgFill="1"><p:nvSpPr><p:cNvPr id="\d+" name="!!ring"/);
  assert.match(s1, /<a:outerShdw blurRad="476250" dist="0" dir="2700000" sx="102000" sy="102000" algn="ctr" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="80000"\/>/);
  // gradients: radial with a transparent centre stop, linear 90 deg
  assert.match(s1, /<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="7FB24A"><a:alpha val="0"\/><\/a:srgbClr><\/a:gs><a:gs pos="100000"><a:srgbClr val="7FB24A"><\/a:srgbClr><\/a:gs><\/a:gsLst><a:path path="circle">/);
  assert.match(s1, /<a:alpha val="39000"\/>[\s\S]*?<a:lin ang="5400000" scaled="0"\/>/);
  // motion: emphasis grow 800 %, spin 360, exit fade, custom line path half a slide left
  assert.match(s1, /presetID="6" presetClass="emph"[\s\S]*?<p:animScale>[\s\S]*?<p:by x="800000" y="800000"\/>/);
  assert.match(s1, /presetID="8" presetClass="emph"[\s\S]*?<p:animRot by="21600000">/);
  assert.match(s1, /presetID="10" presetClass="exit"[\s\S]*?<p:cond delay="1250"\/>[\s\S]*?transition="out" filter="fade"[\s\S]*?<p:strVal val="hidden"\/>/);
  assert.match(s1, /presetClass="path"[\s\S]*?<p:animMotion origin="layout" path="M 0 0 L -0.5 0 E"/);
  // p:sld order: clrMapOvr, transition, timing
  assert.match(s2, /<\/p:clrMapOvr><mc:AlternateContent[^>]*><mc:Choice xmlns:p159="[^"]+" Requires="p159"><p:transition spd="slow" [^>]*p14:dur="2000"><p159:morph option="byObject"\/><\/p:transition><\/mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade\/><\/p:transition><\/mc:Fallback><\/mc:AlternateContent><\/p:sld>/);
  assert.match(s2, /name="!!ring"/);
  assert.match(s3, /p14:dur="600"><p:push dir="u"\/>/);
  assert.deepEqual(lastMotionReport.skipped, []);
  assert.equal(lastMotionReport.effects.transitions.length, 2);
  assert.equal(lastMotionReport.effects.native.filter((n) => n.fill === 'slide-bg').length, 3);
});

test('capabilities: image sizes for cover cropping', () => {
  assert.deepEqual(imageSize(Buffer.from(PNG.split(',')[1], 'base64')), { w: 2, h: 1 });
  assert.equal(imageSize(Buffer.from('nope')), null);
});

test('capabilities: export -> import keeps picture background, slide-bg, gradients, shadows, morph keys and transitions', async () => {
  const { parsePptx } = await import('../src/import/pptx.js');
  const parsed = await parsePptx(await exportPptx(build()));
  const [p1, p2, p3] = parsed.slides;
  assert.ok(p1.backgroundMedia, 'picture background kept as the slide background');
  assert.deepEqual(p2.transition, { kind: 'morph', duration: 2000 });
  assert.deepEqual(p3.transition, { kind: 'push', duration: 600, direction: 'up' });
  const byMorph = (s, k) => s.elements.find((e) => e.morph === k);
  const win = byMorph(p1, 'ring');
  assert.equal(win.fill, 'slide-bg');
  assert.deepEqual({ ...win.shadow, blur: Math.round(win.shadow.blur) }, { color: '000000', opacity: 0.8, blur: 50, distance: 0, angle: 45, size: 1.02 });
  assert.equal(byMorph(p2, 'ring').fill, 'slide-bg');
  assert.equal(byMorph(p2, 'ring').rot, 90);
  const grads = p1.elements.filter((e) => e.fill && typeof e.fill === 'object');
  assert.deepEqual(grads.map((g) => g.fill.type).sort(), ['linear', 'radial']);
  assert.deepEqual(grads.find((g) => g.fill.type === 'linear').fill, { type: 'linear', angle: 90, stops: [{ color: '000000', pos: 0, opacity: 0.39 }, { color: '000000', pos: 1, opacity: 0.75 }] });
  assert.ok(!JSON.stringify(parsed.report).includes('渐变填充改成'), 'gradients are no longer flattened');
  assert.ok(!JSON.stringify(parsed.report).includes('切换效果没有导入'));
});

test('capabilities: motion ease (T009 平滑开始 / 结束 = 0) reaches the schedule, the HTML timing and the PPTX', async () => {
  const d = applyBatch(newDeck({ id: 'ease' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'lin', type: 'shape', x: 0, y: 0, w: 50, h: 50, fill: '000000', motion: { effect: 'move', direction: 'right', distance: 600, duration: 3000, ease: 'linear' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'smo', type: 'shape', x: 0, y: 100, w: 50, h: 50, fill: '000000', motion: { effect: 'scale', scale: 2, ease: 'smooth', trigger: 'with' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'spn', type: 'shape', x: 0, y: 200, w: 50, h: 50, fill: '000000', motion: { effect: 'spin', trigger: 'with', ease: 'linear' } } },
  ] }).deck;
  const els = d.slides[0].elements;
  assert.equal(els[0].motion.ease, 'linear');
  assert.equal(els[2].motion.ease, undefined, 'linear is the default for spin, not stored');
  const g = schedule(d.slides[0])[0].items;
  assert.deepEqual(g.map((i) => i.ease), ['linear', 'smooth', 'linear']);
  const { animationStyle } = await import('../studio/motion.js');
  assert.equal(animationStyle(g[0]).animationTimingFunction, 'linear');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-ease-')), 'e.pptx');
  fs.writeFileSync(file, await exportPptx(d));
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  assert.match(xml, /<p:cTn id="\d+" dur="3000" fill="hold"\/><p:tgtEl><p:spTgt spid="\d+"\/><\/p:tgtEl><p:attrNameLst><p:attrName>ppt_x/);
  assert.match(xml, /<p:animScale><p:cBhvr><p:cTn id="\d+" dur="500" accel="50000" decel="50000" fill="hold"\/>/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'lin', props: { motion: { effect: 'move', ease: 'bounce' } } }] }), /motion.ease must be/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'lin', props: { motion: { effect: 'fade', ease: 'linear' } } }] }), /not allowed/);
});

test('capabilities: images cut to a shape (裁剪为形状) render, export natively and import back', async () => {
  const d = applyBatch(newDeck({ id: 'clip' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'round', type: 'image', src: PNG, x: 0, y: 0, w: 200, h: 200, fit: 'cover', clip: 'ellipse', morph: 'avatar' } },
    { op: 'add_element', slide_id: 's', element: { id: 'card', type: 'image', src: PNG, x: 300, y: 0, w: 200, h: 100, fit: 'cover', clip: 'roundRect', radius: 25 } },
    { op: 'add_element', slide_id: 's', element: { id: 'notch', type: 'image', src: PNG, x: 600, y: 0, w: 300, h: 100, fit: 'cover', clip: 'custom', path: 'M 0 0 L 1000 0 C 900 300 900 700 1000 1000 L 0 1000 Z' } },
  ] }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'round', props: { clip: 'star' } }] }), /clip must be/);
  const buf = await exportPptx(d);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-clip-')), 'c.pptx');
  fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys,xml.dom.minidom as m;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml");m.parseString(x);print(x.decode())', file]).toString();
  assert.match(xml, /name="!!avatar"[\s\S]*?<a:prstGeom prst="ellipse">/);
  assert.match(xml, /name="card"[\s\S]*?<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 25000"\/>/);
  assert.match(xml, /name="notch"[\s\S]*?<a:custGeom>[\s\S]*?<a:cubicBezTo><a:pt x="900" y="300"\/>/);
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = (await parsePptx(buf)).slides[0].elements;
  assert.deepEqual(back.map((e) => e.clip), ['ellipse', 'roundRect', 'custom']);
  assert.equal(back[0].morph, 'avatar');
  assert.equal(back[1].radius, 25);
});

test('capabilities: vertical (竖排) text validates, exports as eaVert and imports back', async () => {
  const d = applyBatch(newDeck({ id: 'vert' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'poem', type: 'text', text: '人生若只如初见\n何事秋风悲画扇', vertical: true, fontSize: 40, x: 900, y: 60, w: 120, h: 600, valign: 'top' } },
  ] }).deck;
  assert.equal(d.slides[0].elements[0].vertical, true);
  // two 7-char columns of 40 px fit a 120 x 600 box: no overflow warning
  assert.ok(!validateDeck(d).warnings?.some?.((w) => w.code === 'TEXT_OVERFLOW') && !JSON.stringify(validateDeck(d)).includes('TEXT_OVERFLOW'));
  const buf = await exportPptx(d);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-vert-')), 'v.pptx');
  fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  assert.match(xml, /<a:bodyPr[^>]*vert="eaVert"/);
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = (await parsePptx(buf)).slides[0].elements[0];
  assert.equal(back.vertical, true);
});

test('capabilities: move along a custom curve (自定义路径) validates, schedules and exports as a native motion path', async () => {
  const curve = 'M 100 100 C 300 0 500 200 700 100 Q 900 0 1000 150';
  const d = applyBatch(newDeck({ id: 'curve' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'dot', type: 'shape', shape: 'ellipse', x: 0, y: 300, w: 16, h: 16, fill: 'FFFFFF', motion: { effect: 'move', path: curve, duration: 10000, ease: 'linear' } } },
  ] }).deck;
  const m = d.slides[0].elements[0].motion;
  assert.equal(m.path, curve);
  assert.equal(m.direction, undefined);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dot', props: { motion: { effect: 'move', path: curve, direction: 'left' } } }] }), /replaces/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dot', props: { motion: { effect: 'move', path: 'M 0 0 X 3' } } }] }), /motion\.path/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dot', props: { motion: { effect: 'spin', path: curve } } }] }), /not allowed/);
  const { moveOffset, easeAt } = await import('../studio/motion.js');
  assert.deepEqual(moveOffset(schedule(d.slides[0])[0].items[0]), { dx: 900, dy: 50 }); // end relative to the first point
  assert.equal(easeAt('linear', 0.3), 0.3);
  assert.ok(easeAt('decel', 0.3) > 0.5);
  const buf = await exportPptx(d);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-curve-')), 'c.pptx');
  fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys,xml.dom.minidom as m;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml");m.parseString(x);print(x.decode())', file]).toString();
  // C 300 0 ... relative to (100,100) -> 200/1280 = .1563, -100/720 = -.1389; Q raised to C; linear -> no accel/decel
  assert.match(xml, /<p:animMotion origin="layout" path="M 0 0 C 0\.1563 -0\.1389 0\.3125 0\.1389 0\.4688 0 C [^"]+ 0\.7031 0\.0694 E" pathEditMode="relative" rAng="0">/);
  assert.match(xml, /<p:cTn id="\d+" dur="10000" fill="hold"\/>/);
  assert.equal(lastMotionReport.animated[0].path, true);
});

test('capabilities: wipes reveal linearly in the presenter, like PowerPoint (T009 sync)', async () => {
  const { animationStyle } = await import('../studio/motion.js');
  assert.equal(animationStyle({ effect: 'wipe-right', start: 0, duration: 3000 }).animationTimingFunction, 'linear');
  // PowerPoint 淡化 has no easing either (distill v2 T006: opacity rises evenly)
  assert.equal(animationStyle({ effect: 'fade', start: 0, duration: 500 }).animationTimingFunction, 'linear');
  assert.equal(animationStyle({ effect: 'fade-out', start: 0, duration: 500 }).animationTimingFunction, 'linear');
});

test('capabilities: image brightness (亮度, T019) validates, exports as a:lum and imports back', async () => {
  const d = applyBatch(newDeck({ id: 'lum' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'dark', type: 'image', src: PNG, x: 0, y: 0, w: 200, h: 200, brightness: -0.5 } },
    { op: 'add_element', slide_id: 's', element: { id: 'mid', type: 'image', src: PNG, x: 300, y: 0, w: 200, h: 200, brightness: -0.25, clip: 'ellipse' } },
  ] }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dark', props: { brightness: -2 } }] }), /brightness must be/);
  const buf = await exportPptx(d);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lum-')), 'l.pptx');
  fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys,xml.dom.minidom as m;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml");m.parseString(x);print(x.decode())', file]).toString();
  assert.match(xml, /name="dark"[\s\S]*?<a:blip [^>]*><a:lum bright="-50000"\/>/);
  assert.match(xml, /name="mid"[\s\S]*?<a:lum bright="-25000"\/>[\s\S]*?prst="ellipse"/);
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = (await parsePptx(buf)).slides[0].elements;
  assert.deepEqual(back.map((e) => e.brightness), [-0.5, -0.25]);
});

test('capabilities: click-to-slide links (动作 → 超链接到幻灯片, T022) validate, export and import back', async () => {
  const d = applyBatch(newDeck({ id: 'lnk' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 'a' }, { op: 'add_slide', slide_id: 'b' },
    { op: 'add_element', slide_id: 'a', element: { id: 'dot', type: 'image', src: PNG, x: 0, y: 0, w: 100, h: 100, clip: 'ellipse', link: { slide: 'b' } } },
    { op: 'add_element', slide_id: 'a', element: { id: 'btn', type: 'shape', shape: 'ellipse', fill: 'FF0000', x: 200, y: 0, w: 100, h: 100, link: { slide: 'a' } } },
    { op: 'add_element', slide_id: 'b', element: { id: 'back', type: 'text', text: '返回', x: 0, y: 0, w: 200, h: 60, link: { slide: 'a' } } },
  ] }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dot', props: { link: 'b' } }] }), /link must be/);
  const broken = applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'dot', props: { link: { slide: 'zz' } } }] }).deck;
  assert.ok(JSON.stringify(validateDeck(broken)).includes('BROKEN_LINK'));
  assert.ok(!JSON.stringify(validateDeck(d)).includes('BROKEN_LINK'));
  const buf = await exportPptx(d);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lnk-')), 'k.pptx');
  fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  assert.equal((xml.match(/action="ppaction:\/\/hlinksldjump"/g) || []).length, 2);
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = await parsePptx(buf);
  assert.deepEqual(back.slides[0].elements.map((e) => e.linkTo), [1, 0]);
  assert.deepEqual(back.slides[1].elements.map((e) => e.linkTo), [0]);
});

test('capabilities: contrast check reads a gradient where the text sits, not the average of its stops', () => {
  const d = applyBatch(newDeck({ id: 'grad-contrast' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's', background: 'FFFFFF' },
    { op: 'add_element', slide_id: 's', element: { id: 'tint', type: 'shape', shape: 'rect', x: 0, y: 0, w: 1280, h: 600, fill: { type: 'linear', angle: 0, stops: [{ pos: 0, color: '1E4F7A', opacity: 0.95 }, { pos: 0.42, color: '1E4F7A', opacity: 0.8 }, { pos: 0.7, color: '1E4F7A', opacity: 0 }] } } },
    { op: 'add_element', slide_id: 's', element: { id: 'left', type: 'text', text: '左侧深色区的白字', color: 'FFFFFF', fontSize: 16, x: 70, y: 214, w: 440, h: 60 } },
    { op: 'add_element', slide_id: 's', element: { id: 'right', type: 'text', text: '右侧透明区的白字', color: 'FFFFFF', fontSize: 16, x: 1000, y: 214, w: 240, h: 60 } },
  ] }).deck;
  const low = validateDeck(d).issues.filter((i) => i.code === 'LOW_CONTRAST').map((i) => i.element_id);
  assert.deepEqual(low, ['right']);
});

test('capabilities: video (插入视频, 自动 / 循环 / 静音), 三维旋转, 鼠标悬停 links and 自动换片 export and import back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-vid-'));
  // a minimal MP4 container (ftyp + moov/mvhd, 8 s): enough to embed, time and read back; no video file in the repo
  const box = (type, body) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length); b.write(type, 4, 'latin1'); body.copy(b, 8); return b; };
  const mvhd = Buffer.alloc(100); mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(8000, 16); mvhd.writeUInt32BE(0x00010000, 20); mvhd.writeUInt16BE(0x0100, 24);
  [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].forEach((v, i) => mvhd.writeUInt32BE(v, 36 + i * 4)); mvhd.writeUInt32BE(2, 96);
  fs.writeFileSync(path.join(dir, 'sea.mp4'), Buffer.concat([box('ftyp', Buffer.from('isom\0\0\x02\0isommp41', 'latin1')), box('moov', box('mvhd', mvhd))]));
  const resolveAsset = (src) => (src === 'assets/sea.mp4' ? path.join(dir, 'sea.mp4') : null);
  const d = applyBatch(newDeck({ id: 'vid' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 'a', transition: { kind: 'morph', duration: 1000, advanceAfter: 2000 } }, { op: 'add_slide', slide_id: 'b' },
    { op: 'add_element', slide_id: 'a', element: { id: 'clip', type: 'video', src: 'assets/sea.mp4', poster: PNG, x: 0, y: 0, w: 640, h: 360, loop: true, fit: 'contain', videoAspect: 4 / 3 } },
    { op: 'add_element', slide_id: 'a', element: { id: 'face', type: 'image', src: PNG, x: 700, y: 0, w: 200, h: 200, rot3d: { x: 40, y: -15, perspective: 60 } } },
    { op: 'add_element', slide_id: 'a', element: { id: 'hov', type: 'shape', shape: 'rect', fill: '336699', x: 700, y: 300, w: 120, h: 60, link: { slide: 'b', on: 'hover' } } },
    // text carries the link twice (shape + run): both must be renamed, as a matching pair
    { op: 'add_element', slide_id: 'a', element: { id: 'hovt', type: 'text', text: '目录', x: 700, y: 400, w: 120, h: 50, link: { slide: 'b', on: 'hover' } } },
  ] }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'clip', props: { src: 'assets/sea.png' } }] }), /video.src must be/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'face', props: { rot3d: { z: 3 } } }] }), /rot3d must be/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'set_slide', slide_id: 'a', props: { transition: { kind: 'fade', advanceAfter: -1 } } }] }), /advanceAfter/);
  const buf = await exportPptx(d, { resolveAsset });
  assert.deepEqual(lastMotionReport.media.map((m) => [m.element, m.loop, m.muted, m.ms > 7000]), [['clip', true, true, true]]);
  const file = path.join(dir, 'v.pptx');
  fs.writeFileSync(file, buf);
  const read = (n) => execFileSync('python3', ['-I', '-X', 'utf8', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.read(sys.argv[2]).decode() if sys.argv[2] in z.namelist() else "\\n".join(z.namelist()))', file, n]).toString();
  const xml = read('ppt/slides/slide1.xml');
  assert.match(xml, /<a:videoFile r:link=/);
  assert.match(xml, /cmd="playFrom\(0\.0\)"/);
  assert.match(xml, /<p:cMediaNode vol="80000" mute="1"><p:cTn id="\d+" repeatCount="indefinite"/);
  assert.match(xml, /<a:camera prst="perspectiveFront" fov="3600000"><a:rot lat="20700000" lon="2400000" rev="0"\/>/);
  assert.match(xml, /<a:hlinkHover r:id="rId\d+"[^>]*action="ppaction:\/\/hlinksldjump"/);
  assert.match(xml, /advTm="2000"/);
  // well-formed, the run's link is hlinkMouseOver (a:rPr has no hlinkHover) and nothing is left as a click
  execFileSync('python3', ['-I', '-c', 'import sys,xml.dom.minidom as m;m.parseString(sys.stdin.buffer.read())'], { input: xml });
  assert.match(xml, /<a:rPr\b[^>]*>(?:(?!<\/a:rPr>)[\s\S])*<a:hlinkMouseOver r:id="rId\d+"/);
  assert.doesNotMatch(xml, /<a:hlinkClick[^>]*hlinksldjump/);
  assert.doesNotMatch(xml, /<a:rPr\b[^>]*u="sng"/); // linked text is not underlined unless the deck says so
  assert.ok(read('x').split(/\r?\n/).some((n) => /^ppt\/media\/.*\.mp4$/.test(n)));
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = await parsePptx(buf);
  const [v, f, h] = back.slides[0].elements;
  assert.equal(v.type, 'video'); assert.equal(v.loop, true); assert.ok(back.media.has(v.media)); assert.ok(v.posterMedia);
  assert.equal(v.fit, 'contain');
  assert.equal(v.videoAspect, 4 / 3);
  assert.match(xml, /<a:srcRect l="-16667" r="-16667"/);
  assert.deepEqual(f.rot3d, { x: 40, y: -15, perspective: 60 });
  assert.equal(h.linkTo, 1); assert.equal(h.linkOn, 'hover');
  const ht = back.slides[0].elements[3];
  assert.equal(ht.text, '目录'); assert.equal(ht.linkTo, 1); assert.equal(ht.linkOn, 'hover');
  assert.equal(back.slides[0].transition.advanceAfter, 2000);
});

test('capabilities: T031 rules — at most three typefaces per deck, paragraphs of at most five lines', () => {
  const ops = [{ op: 'add_slide', slide_id: 's' }];
  ['A', 'B', 'C', 'D'].forEach((f, i) => ops.push({ op: 'add_element', slide_id: 's', element: { id: `t${i}`, type: 'text', text: '标题', fontFace: `Font ${f}`, x: 0, y: i * 60, w: 300, h: 50 } }));
  ops.push({ op: 'add_element', slide_id: 's', element: { id: 'long', type: 'text', text: '很长的一段正文'.repeat(30), fontSize: 16, x: 400, y: 0, w: 300, h: 700 } });
  const codes = validateDeck(applyBatch(newDeck({ id: 'rules' }), { actor: agent, ops }).deck).issues.map((i) => `${i.code}:${i.element_id ?? ''}`);
  assert.ok(codes.includes('TOO_MANY_FONTS:'));
  assert.ok(codes.includes('LONG_PARAGRAPH:long'));
  assert.ok(!codes.includes('LONG_PARAGRAPH:t0'));
});

test('capabilities: text parked wholly off the slide (平滑 staging) is not a TEXT_OVERLAP', () => {
  const ops = [{ op: 'add_slide', slide_id: 's' }];
  // At the default 18 px, two labels 24 px apart can have disjoint glyphs.
  // Use real overlapping ink both on and off the slide to test staging.
  const t = (id, y) => ({ op: 'add_element', slide_id: 's', element: { id, type: 'text', text: '下一段', fontSize:32, x: 150, y, w: 380, h: 64 } });
  ops.push(t('on1', 236), t('on2', 260), t('below1', 760), t('below2', 770), t('above1', -300), t('above2', -290));
  const codes = validateDeck(applyBatch(newDeck({ id: 'stage' }), { actor: agent, ops }).deck).issues.filter((i) => i.code === 'TEXT_OVERLAP').map((i) => i.element_id);
  assert.deepEqual(codes, ['on1']);
});

test('capabilities: motion repeat (重复 / 直到幻灯片末尾) and autoReverse (自动翻转), 20 s durations (T033)', async () => {
  const ops = [{ op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'pic', type: 'shape', shape: 'rect', fill: '336699', x: 100, y: 100, w: 400, h: 400, motion: { effect: 'scale', scale: 0.9, duration: 2000, trigger: 'with', repeat: 'loop', autoReverse: true } } },
    { op: 'add_element', slide_id: 's', element: { id: 'plate', type: 'shape', shape: 'ellipse', fill: 'FFFFFF', x: 0, y: 0, w: 600, h: 600, motion: { effect: 'spin', duration: 20000, trigger: 'with', repeat: 'loop' } } },
    { op: 'add_element', slide_id: 's', element: { id: 'tw', type: 'shape', shape: 'rect', fill: '000000', x: 700, y: 0, w: 50, h: 50, motion: { effect: 'spin', angle: 90, duration: 1000, repeat: 3 } } },
  ];
  const d = applyBatch(newDeck({ id: 'rep' }), { actor: agent, ops }).deck;
  const bad = (motion) => assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'tw', props: { motion } }] }), /motion\./);
  bad({ effect: 'spin', repeat: 1 }); bad({ effect: 'spin', repeat: 'forever' }); bad({ effect: 'fade', repeat: 2 }); bad({ effect: 'spin', autoReverse: 'yes' }); bad({ effect: 'spin', duration: 61000 });
  // tw ('after', behind two endless loops) would never start in PowerPoint
  assert.deepEqual(validateDeck(d).issues.filter((i) => i.code === 'AFTER_LOOP').map((i) => i.element_id), ['tw']);
  const [g] = schedule(d.slides[0]);
  assert.deepEqual(g.items.map((it) => [it.id, it.start, it.span, it.repeat ?? null, !!it.autoReverse]), [['pic', 0, 4000, 'loop', true], ['plate', 0, 20000, 'loop', false], ['tw', 20000, 3000, 3, false]]);
  const buf = await exportPptx(d, {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-rep-'));
  const file = path.join(dir, 'r.pptx'); fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode())', file]).toString();
  assert.match(xml, /presetClass="emph" presetSubtype="0" repeatCount="indefinite" autoRev="1"/);
  assert.match(xml, /presetID="8" presetClass="emph" presetSubtype="0" repeatCount="indefinite" fill/);
  assert.match(xml, /repeatCount="3000" fill/);
  assert.match(xml, /dur="20000"/);
});

test('capabilities: softEdge (柔化边缘) on pictures and shapes, split-out exit (劈裂 中央向左右展开) (T034-T036)', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const ops = [{ op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'spot', type: 'image', src: png, fit: 'cover', clip: 'ellipse', softEdge: 53, x: 100, y: 100, w: 300, h: 400 } },
    { op: 'add_element', slide_id: 's', element: { id: 'glow', type: 'shape', shape: 'rect', fill: 'FFFFFF', softEdge: 20, shadow: { blur: 10 }, x: 500, y: 100, w: 200, h: 200 } },
    { op: 'add_element', slide_id: 's', element: { id: 'cover', type: 'shape', shape: 'rect', fill: 'slide-bg', x: 0, y: 0, w: 1280, h: 720, motion: { effect: 'split-out', duration: 3300 } } },
  ];
  const d = applyBatch(newDeck({ id: 'se' }), { actor: agent, ops }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'spot', props: { softEdge: 200 } }] }), /softEdge/);
  const buf = await exportPptx(d, {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-se-'));
  const file = path.join(dir, 'se.pptx'); fs.writeFileSync(file, buf);
  const xml = execFileSync('python3', ['-I', '-c', 'import zipfile,sys;from xml.dom import minidom;x=zipfile.ZipFile(sys.argv[1]).read("ppt/slides/slide1.xml").decode();minidom.parseString(x);print(x)', file]).toString();
  assert.match(xml, /<a:effectLst><a:softEdge rad="504825"\/><\/a:effectLst>/);
  assert.match(xml, /<\/a:outerShdw><a:softEdge rad="190500"\/><\/a:effectLst>/);
  assert.match(xml, /presetID="16" presetClass="exit" presetSubtype="37"/);
  assert.match(xml, /transition="out" filter="barn\(outVertical\)"/);
  const { parsePptx } = await import('../src/import/pptx.js');
  const back = (await parsePptx(buf)).slides[0].elements;
  assert.equal(back.find((e) => e.type === 'image').softEdge, 53);
  assert.equal(back.find((e) => e.softEdge === 20)?.type, 'shape');
});
