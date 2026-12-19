import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { parsePptx } from '../src/import/pptx.js';
import { exportPptx } from '../src/export/pptx.js';
import { shapeIndex, timingXml } from '../src/export/motion.js';
import { applyBatch, newDeck } from '../src/runtime/deck.js';
import { Store } from '../src/runtime/store.js';
import { schedule } from '../studio/motion.js';

const human = { kind: 'human', id: 'test' };
const theme = newDeck({ id: 'anim' });
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMKsAAAAASUVORK5CYII=';
const shape = (id, n, extra = {}) => ({ id, type: 'shape', shape: 'rect', fill: '203E79',
  x: 16 + 155 * n, y: 130, w: 142, h: 132, ...extra });
const text = (id, n, extra = {}) => ({ id, type: 'text', text: id, x: 16 + 155 * n, y: 130, w: 142, h: 132, fontSize: 22, ...extra });
const motion = (effect, order, trigger, delay, duration, extra) => ({ effect, order, trigger, delay, duration, ...extra });
const make = (...pages) => applyBatch(theme, { actor: human, ops: pages.flatMap((page, i) => {
  const slide_id = 's' + (i + 1);
  const { elements, ...options } = page;
  return [{ op: 'add_slide', slide_id, ...options }, ...elements.map(element => ({ op: 'add_element', slide_id, element }))];
}) }).deck;
const parseSchedule = slide => schedule({ ...slide, elements: slide.elements.map(e => ({ ...e, id: e.name })) });
const summary = r => [r.status, r.total, r.imported, r.unsupported, r.unresolved];
const withTiming = async (deck, change) => {
  const zip = await JSZip.loadAsync(await exportPptx(deck));
  const part = 'ppt/slides/slide1.xml';
  const xml = await zip.file(part).async('string');
  zip.file(part, change(xml.replace(/<p:timing>[\s\S]*?<\/p:timing>/, ''), shapeIndex(xml)));
  return zip.generateAsync({ type: 'nodebuffer' });
};

test('import motion: native timing from Office preserves interleaving, absolute with and relative after/click', async (t) => {
  const deck = make({ elements: [
    { id: 'photo', type: 'image', x: 24, y: 24, w: 100, h: 100, src: png }, text('caption', 0),
    shape('badge', 1), text('title', 2),
  ] });
  const sample = fs.readFileSync(new URL('./fixtures/office-main-sequence.xml', import.meta.url), 'utf8').trim();
  const map = { '4': 'photo', '5': 'caption', '6': 'badge', '7': 'title' };
  const buf = await withTiming(deck, (xml, ids) => xml.replace('</p:sld>',
    sample.replace(/spid="(\d+)"/g, (_match, id) => 'spid="' + ids.get(map[id]).id + '"') + '</p:sld>'));
  const parsed = await parsePptx(buf);
  const page = parsed.slides[0];
  assert.deepEqual(summary(parsed.report.animations), ['all', 5, 5, 0, 0]);
  assert.deepEqual(page.elements.map(e => e.name), ['photo', 'caption', 'badge', 'title'], 'z order is independent of motion order');
  const [photo, caption, badge, title] = page.elements;
  assert.deepEqual(title.motion, motion('fade', 0, 'after', 120, 550));
  assert.deepEqual(photo.motion, motion('wipe-up', 1, 'with', 80, 800));
  assert.deepEqual(badge.motion, [
    motion('spin', 2, 'click', 150, 550, { angle: 90, repeat: 2, autoReverse: true }),
    motion('fade-out', 4, 'with', 10, 500),
  ]);
  assert.deepEqual(caption.motion, motion('fade', 3, 'after', 230, 420));
  assert.deepEqual(parseSchedule(page).map(group => [group.click, group.items.map(i => [i.id, i.start])]),
    [[false, [['title', 120], ['photo', 200]]], [true, [['badge', 150], ['caption', 2580], ['badge', 2590]]]]);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-motion-import-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir);
  const created = await store.importPptx(buf, { filename: 'native.pptx' });
  const project = store.get(created.project);
  const appended = project.importParsed(parsed);
  assert.equal(appended.report.animations.imported, 5);
  assert.equal(appended.report.animations.slides[0].slide_id, appended.slide_ids[0]);
  const [first, second] = project.deck.slides;
  assert.notEqual(first.elements[2].id, second.elements[2].id);
  assert.equal(schedule(second)[1].items[0].id, second.elements[2].id);
  assert.equal(schedule(second)[1].items[2].id, second.elements[2].id);
  project.apply({ actor: human, ops: [{ op: 'update_element', element_id: second.elements[2].id, props: { x: 201 } }] });
  const reopened = new Store(dir).get(created.project);
  assert.deepEqual(reopened.deck.slides[1].elements[2].motion, badge.motion);
  const exported = await exportPptx(reopened.deck, { resolveAsset: src => reopened.resolveAsset(src) });
  const zip = await JSZip.loadAsync(exported);
  const xml = await zip.file('ppt/slides/slide2.xml').async('string');
  const badgeId = shapeIndex(xml).get(second.elements[2].id).id;
  assert.ok(xml.includes(`<p:bldP spid="${badgeId}" grpId="0"`));
  assert.ok(xml.includes(`<p:bldP spid="${badgeId}" grpId="1"`), 'second effect on badge has its own Office build group');
  assert.match(xml, /presetClass="exit"[^>]+grpId="1"[^>]+nodeType="withEffect"/);
  const back = await parsePptx(exported);
  for (const s of back.slides) {
    const again = s.elements[2];
    assert.equal(again.type, 'shape');
    assert.deepEqual(again.motion, badge.motion);
    assert.deepEqual(s.elements[1].motion, caption.motion, 'native After Previous survives re-export');
    assert.deepEqual(s.elements[0].motion, photo.motion);
  }
  assert.deepEqual(summary(back.report.animations), ['all', 10, 10, 0, 0]);
});

test('import motion: native behaviours round trip with direction, easing, repeated paths and slide transitions', async () => {
  const deck = make(
    { transition: { kind: 'push', direction: 'up', duration: 720, advanceAfter: 5000 }, elements: [
      shape('p1', 0, { motion: [motion('settle', 0, 'after', 100, 750),
        motion('scale', 2, 'with', 60, 500, { scale: 0.75, ease: 'smooth', repeat: 3, autoReverse: true }),
        motion('split-out', 7, 'click', 40, 600)] }),
      shape('p2', 1, { motion: [motion('move', 1, 'with', 80, 650, { direction: 'left', distance: 320, ease: 'linear' }),
        motion('move', 3, 'with', 95, 880, { path: 'M 0 0 C 80 45 160 -45 320 0', ease: 'smooth' })] }),
      text('p3', 2, { motion: [motion('drift', 4, 'after', 150, 600, { direction: 'down', distance: 'long' }),
        motion('zoom', 5, 'with', 130, 450)] }),
      { id: 'p4', type: 'table', x: 600, y: 80, w: 400, h: 99, rows: [['table']], motion: motion('wipe-left', 6, 'with', 90, 300) },
      { id: 'p5', type: 'chart', chartType: 'bar', categories: ['A'], series: [{ name: 'S', values: [1] }],
        x: 620, y: 360, w: 400, h: 200, motion: motion('wipe-down', 8, 'with', 80, 500) },
    ] },
    { transition: { kind: 'morph', duration: 850 }, elements: [
      text('fly', 0, { motion: motion('fly-up', 0, 'after', 0, 500) }),
      shape('spin', 1, { motion: motion('spin', 1, 'with', 0, 600, { angle: -90, repeat: 'loop' }) }),
      text('wipe', 2, { motion: motion('wipe-right', 2, 'with', 50, 430) }),
      text('rise', 3, { motion: motion('rise', 3, 'with', 50, 500) }),
    ] },
    { transition: { kind: 'fade', duration: 580 }, elements: [text('static', 0)] },
  );
  const parsed = await parsePptx(await exportPptx(deck));
  assert.deepEqual(summary(parsed.report.animations), ['all', 13, 13, 0, 0]);
  assert.deepEqual(parsed.slides.map(s => s.transition), deck.slides.map(s => s.transition));
  assert.deepEqual(parsed.slides[0].elements.find(e => e.name === 'p4').rows, [['table']]);
  const normalize = group => group.map(g => ({ ...g, items: g.items.map(i => ({
    ...i, ...(i.id === 'p3' && i.effect === 'drift' ? { distance: 180 } : {}),
  })) }));
  assert.deepEqual(normalize(parseSchedule(parsed.slides[0])), normalize(schedule(deck.slides[0])));
  assert.deepEqual(parseSchedule(parsed.slides[1]), schedule(deck.slides[1]));
  assert.equal(parsed.report.animations.slides[2].total, 0);

  // PowerPoint Save As omits the default linear/numeric attributes.
  const zip = await JSZip.loadAsync(await exportPptx(deck));
  for (const part of ['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml']) {
    zip.file(part, (await zip.file(part).async('string')).replaceAll(' calcmode="lin"', '').replaceAll(' valueType="num"', ''));
  }
  const saved = await parsePptx(await zip.generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual(summary(saved.report.animations), ['all', 13, 13, 0, 0]);
  assert.deepEqual(saved.slides.map(parseSchedule), parsed.slides.map(parseSchedule));
});

test('import motion: diagnostics separate unsupported effects and missing, duplicate and rejected targets', async (t) => {
  const unsafeName = 'unknown-filter';
  const deck = make({ elements: [
    shape('many', 0), shape(unsafeName, 1), shape('missing', 2), shape('duplicate', 3), shape('same-id', 4),
    shape('short', 5), shape('segment', 6), shape('late', 7),
  ] });
  const item = id => ({ id, effect: 'fade', duration: 450, start: 0 });
  const buf = await withTiming(deck, (xml, ids) => {
    const items = Array.from({ length: 129 }, () => item('many')).concat(
      [unsafeName, 'missing', 'duplicate', 'short', 'segment', 'late'].map(item));
    let tim = timingXml([{ click: false, items }], id => ids.get(id), { w: 1280, h: 720 });
    const target = id => 'spid="' + ids.get(id).id + '"';
    const exit = tim.lastIndexOf('<p:bldLst>');
    let effects = tim.slice(0, exit);
    const unsupported = ids.get(unsafeName).id;
    const unknownFilter = new RegExp('filter="fade"(?=><p:cBhvr><p:cTn id="\\d+" dur="450"/><p:tgtEl><p:spTgt spid="' + unsupported + '"\\s*/>)');
    effects = effects.replace(unknownFilter, 'filter="wheel(4)"');
    effects = effects.replaceAll(target('missing'), 'spid="65431"');
    effects = effects.replaceAll('<p:spTgt ' + target('segment') + '/>',
      '<p:spTgt ' + target('segment') + '><p:txEl><p:pRg st="0" end="1"/></p:txEl></p:spTgt>');
    const short = ids.get('short').id;
    effects = effects.replace(new RegExp('dur="450"(?=/><p:tgtEl><p:spTgt spid="' + short + '"/>)'), 'dur="98"');
    const late = ids.get('late').id;
    effects = effects.replace(new RegExp('delay="0"(?=/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="\\d+" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="' + late + '"/>)'), 'delay="600001"');
    tim = effects + tim.slice(exit);
    return xml.replace('id="' + ids.get('same-id').id + '" name="same-id"', 'id="' + ids.get('duplicate').id + '" name="same-id"')
      .replace('</p:sld>', tim + '</p:sld>');
  });
  const r = await parsePptx(buf);
  assert.deepEqual(summary(r.report.animations), ['partial', 135, 128, 5, 2], JSON.stringify(r.report.animations.slides[0].issues));
  const issues = r.report.animations.slides[0].issues;
  assert.deepEqual(issues.map(i => [i.targetName, i.status]), [
    ['many', 'unsupported'], [unsafeName, 'unsupported'], [null, 'unresolved'], ['same-id', 'unresolved'],
    ['short', 'unsupported'], ['segment', 'unsupported'], ['late', 'unsupported'],
  ]);
  assert.equal(issues[1].filter, 'wheel(4)');
  assert.equal(issues[2].targetId, '65431');
  assert.match(issues[0].reason, /最多/);
  assert.match(issues[3].reason, /重复/);
  assert.match(issues[4].reason, /duration/);
  assert.match(issues[5].reason, /分步/);
  assert.match(issues[6].reason, /delay/);
  const [el] = r.slides[0].elements;
  assert.equal(el.motion.length, 128);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-motion-write-fail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir);
  const p = store.create({ id: 'rejected', title: 'Rejected' });
  el.x = 'invalid-coordinate'; // applyBatch rejects the element even though timing parsed.
  const applied = p.importParsed(r);
  assert.deepEqual(summary(applied.report.animations), ['unsupported', 135, 0, 5, 130]);
  assert.deepEqual(applied.report.animations.slides[0].issues.slice(-128).map(i => i.targetName), Array(128).fill('many'));
  assert.deepEqual(summary((await parsePptx(await exportPptx(deck))).report.animations), ['none', 0, 0, 0, 0]);
});

test('import motion: object-click sequences and paragraph builds are reported', async () => {
  const deck = make({ elements: [shape('object', 0), text('by-paragraph', 1)] });
  const buf = await withTiming(deck, (xml, ids) => {
    const items = ['object', 'by-paragraph'].map(id => ({ id, effect: 'fade', duration: 450, start: 0 }));
    const base = timingXml([{ click: false, items }], id => ids.get(id), { w: 1280, h: 720 });
    const embedded = base.replace('evt="onBegin"', 'evt="onClick"')
      .replace('nodeType="mainSeq"', 'nodeType="interactiveSeq"');
    return xml.replace('</p:sld>', embedded + '</p:sld>');
  });
  const r = await parsePptx(buf);
  assert.deepEqual(summary(r.report.animations), ['unsupported', 2, 0, 2, 0]);
  assert.ok(r.report.animations.slides[0].issues.every(i => i.reason.includes('对象点击')));
  const build = await withTiming(deck, (xml, ids) => {
    const items = [{ id: 'by-paragraph', effect: 'fade', duration: 450, start: 0 }];
    const base = timingXml([{ click: false, items }], id => ids.get(id), { w: 1280, h: 720 });
    return xml.replace('</p:sld>', base.replace('animBg="1"', 'build="p"') + '</p:sld>');
  });
  const b = (await parsePptx(build)).report.animations;
  assert.deepEqual(summary(b), ['unsupported', 1, 0, 1, 0]);
  assert.equal(b.slides[0].issues[0].targetName, 'by-paragraph');
});

test('split-out uses the Office vertical-out pair and still reads old mismatched exports', async () => {
  const deck = make({ elements: [shape('cover', 0, { motion: motion('split-out', 0, 'click', 0, 3300) })] });
  const buf = await exportPptx(deck);
  const zip = await JSZip.loadAsync(buf);
  const part = 'ppt/slides/slide1.xml';
  const xml = await zip.file(part).async('string');
  assert.match(xml, /presetID="16" presetClass="exit" presetSubtype="37"/);
  assert.ok(xml.includes('transition="out" filter="barn(outVertical)"'));
  const legacy = xml.replace('barn(outVertical)', 'barn(inVertical)');
  for (const [subtype, expected] of [[37, 'split-out'], [21, 'ppt-out-16']]) {
    zip.file(part, legacy.replace('presetSubtype="37"', 'presetSubtype="' + subtype + '"'));
    const result = await parsePptx(await zip.generateAsync({ type: 'nodebuffer' }));
    assert.equal(result.report.animations.imported, 1);
    assert.equal(schedule(result.slides[0])[0].items[0].effect, expected);
    if (subtype===21) assert.equal(result.slides[0].elements[0].motion.native.tree[1].presetSubtype, '21');
  }
});
