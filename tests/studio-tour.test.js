// APP-026b in a real browser: the interactive tutorials highlight the live
// control, wait for the person to really do the thing (true pointer and
// keyboard input through Chromium's DevTools Input domain), check the real
// state, and only then move on. Skips without Chrome / Edge / Chromium.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { schedule } from '../studio/motion.js';
import { launchBrowser, findChrome, evidenceDir } from './helpers/browser.js';

const skip = !findChrome() && 'no Chrome / Edge / Chromium on this machine';
const human = { kind: 'human', id: 'studio' };
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => evidenceDir && page.screenshot(path.join(evidenceDir, `app026b-${name}.png`));

let home, srv, c, browser, page, mineRevision;
test.before(async () => {
  if (skip) return;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-tour-'));
  srv = await startServer({ port: 0, home, writeInfo: false });
  c = client(srv.info);
  // the person's own deck: tutorials must not touch it unless they say so
  await c.create('mine', '我的作品');
  await c.apply('mine', { actor: human, ops: [
    { op: 'add_slide', slide_id: 'm1' },
    { op: 'add_element', slide_id: 'm1', element: { id: 'm_title', type: 'text', x: 80, y: 80, w: 600, h: 80, text: '我的标题', fontSize: 44 } },
    { op: 'add_element', slide_id: 'm1', element: { id: 'm_box', type: 'shape', x: 100, y: 300, w: 200, h: 150, fill: '3D8BFF' } },
    { op: 'add_element', slide_id: 'm1', element: { id: 'm_box2', type: 'shape', x: 400, y: 300, w: 200, h: 150, fill: 'E8B04B' } },
  ] });
  mineRevision = (await c.snapshot('mine')).deck.revision;
  browser = await launchBrowser({ width: 1440, height: 900 });
  page = browser.page;
  await page.goto(`${srv.info.url}/studio/style.css`);
  await page.eval(`localStorage.clear(); localStorage.setItem('zppt.guide.seen', '1')`);
  await page.goto(`${srv.info.url}/?project=mine`);
  await page.waitFor(`document.querySelectorAll('#overlay .hit').length === 3`, { what: 'Studio ready', timeout: 20000 });
});
test.after(async () => { await browser?.close(); await srv?.close(); if (home) fs.rmSync(home, { recursive: true, force: true }); });

const prog = () => page.eval(`document.querySelector('.tour-card.on .tour-prog')?.textContent || ''`);
const step = async (n, total) => page.waitFor(`document.querySelector('.tour-card.on .tour-prog')?.textContent === '${n} / ${total}'`, { what: `step ${n}/${total}`, timeout: 10000 });
const done = () => page.waitFor(`!!document.querySelector('.tour-card.on.done')`, { what: 'tutorial finished', timeout: 10000 });
const closeCard = async () => { await page.clickSel('.tour-card.on [data-t="exit"]'); await page.waitFor(`!document.querySelector('.tour-card.on')`); };
const at = (x, y) => page.eval(`(() => { const r = document.querySelector('#scaler').getBoundingClientRect(); const s = r.width / 1280; return [r.x + ${x} * s, r.y + ${y} * s]; })()`);
const hitBox = (id) => page.box(`#overlay .hit[data-id="${id}"]`);
const project = () => page.eval(`new URLSearchParams(location.search).get('project')`);
const deckOf = async (p) => (await c.snapshot(p)).deck;
const elOf = async (p, id) => (await deckOf(p)).slides[0].elements.find((e) => e.id === id);
// the highlight sits on the target (6 px padding)
// (the highlight glides over 160 ms, so give it a moment to arrive)
async function spotOn(rectOf) {
  let s = null, rect = null;
  for (let i = 0; i < 25; i++) {
    rect = typeof rectOf === 'function' ? await rectOf() : rectOf;
    s = await page.box('.tour-spot.on');
    if (s && [[s.x, rect.x - 6], [s.y, rect.y - 6], [s.w, rect.w + 12], [s.h, rect.h + 12]].every(([a, b]) => Math.abs(a - b) < 3)) return;
    await sleep(80);
  }
  assert.fail(`spotlight ${JSON.stringify(s)} vs target ${JSON.stringify(rect)}`);
}
async function openTour(id, where) {
  await page.press('?', { with: ['Shift'] });
  // from the first step: 开始 / 再做一遍 / 重来 (a paused tutorial also offers 继续)
  await page.waitFor(`!!document.querySelector('#sheet.on [data-tour="${id}"][data-from="0"]')`, { what: 'tutorial list in the help sheet' });
  const start = `#sheet.on [data-tour="${id}"][data-from="0"]`;
  await page.eval(`document.querySelector(${JSON.stringify(start)}).scrollIntoView({block:'center',behavior:'instant'})`);
  await page.clickSel(start);
  // the choice appears only outside the practice project
  await page.waitFor(`!!document.querySelector('.tour-card.on [data-w], .tour-card.on .tour-prog')`, { what: 'tutorial card' });
  if (where && await page.eval(`!!document.querySelector('.tour-card.on [data-w]')`)) await page.clickSel(`.tour-card.on [data-w="${where}"]`);
}
async function cardsUnion() {
  return page.eval(`(() => { const r = ['tp_card1','tp_card2','tp_card3'].map((id) => document.querySelector('#overlay .hit[data-id="' + id + '"]').getBoundingClientRect()); const x = Math.min(...r.map((b) => b.x)), y = Math.min(...r.map((b) => b.y)); return { x, y, w: Math.max(...r.map((b) => b.right)) - x, h: Math.max(...r.map((b) => b.bottom)) - y }; })()`);
}

test('the help entry (? key) lists the tutorials; a content tutorial asks where to practise', { skip }, async () => {
  await page.press('?', { with: ['Shift'] });
  await page.waitFor(`document.querySelectorAll('#sheet.on .tour-item').length === 9`, { what: '9 tutorials listed' });
  const names = await page.eval(`[...document.querySelectorAll('#sheet.on .tour-item b')].map((b) => b.textContent)`);
  assert.deepEqual(names, ['创建 PPT 和页面', '选择、强制框选和多选', '改文字', '形状和图片', '图层顺序', '添加动画', '撤销和重做', '视频背景和播放', '导出和导入 PPTX']);
  await shot(page, '0-help-list');
  await page.press('Escape');
  await openTour('select');
  assert.match(await page.eval(`document.querySelector('.tour-card.on').textContent`), /在练习项目里做（推荐）.*在当前项目里做/s);
  await closeCard();
});

test('select tour in the practice project: highlight → real click / Ctrl+drag / Shift+click / Esc → advance', { skip }, async () => {
  await openTour('select', 'practice');
  await page.waitFor(`new URLSearchParams(location.search).get('project') === 'tutorial-practice' && document.querySelectorAll('#overlay .hit').length === 7`, { what: 'practice deck open' });
  await step(1, 4);
  await spotOn(() => hitBox('tp_title'));
  assert.equal(await page.eval(`document.querySelector('.tour-card').dataset.target`), 'hit:tp_title');
  await shot(page, '1-step-highlight');
  // nothing happens without the action: no "next" button, the step stays
  assert.equal(await page.eval(`!!document.querySelector('.tour-card.on [data-t="next"], .tour-card.on [data-t="cont"]')`), false);
  await sleep(500); assert.equal(await prog(), '1 / 4');
  const t = await hitBox('tp_title');
  await page.click(t.cx, t.cy);
  await page.waitFor(`document.querySelector('.tour-card.on h3')?.textContent.startsWith('✓')`, { what: 'step marked done' });
  await shot(page, '2-step-detected');
  await step(2, 4);
  await spotOn(cardsUnion);
  await shot(page, '3-next-step');
  // a plain drag would move the picture; the step only counts a forced marquee
  const [a, b] = await at(60, 380), [x, y] = await at(900, 590);
  await page.keyDown(MOD); await page.drag(a, b, x, y); await page.keyUp(MOD);
  await step(3, 4);
  const tt = await hitBox('tp_title');
  await page.keyDown('Shift'); await page.click(tt.cx, tt.cy); await page.keyUp('Shift');
  await step(4, 4);
  await page.press('Escape');
  await done();
  await shot(page, '4-done');
  assert.equal(await page.eval(`JSON.parse(localStorage.getItem('zppt.tours')).select.done`), true);
  await closeCard();
});

test('the highlight follows the control: window resize, panel collapse, canvas zoom', { skip }, async () => {
  await openTour('select', 'here');           // already in the practice project: "here" keeps it
  await step(1, 4);
  await page.clickSel('.tour-card.on [data-t="skip"]');
  await step(2, 4);
  await spotOn(cardsUnion);
  await page.resize(1180, 760); await sleep(400);
  await spotOn(cardsUnion);
  await page.press('\\', { with: [MOD] }); await sleep(500);         // collapse the right panel
  await spotOn(cardsUnion);
  await page.press('=', { with: [MOD] }); await sleep(500);          // zoom the canvas
  await spotOn(cardsUnion);
  await shot(page, '5-follows-after-resize-zoom');
  await page.press('0', { with: [MOD] }); await page.press('\\', { with: [MOD] }); await page.resize(1440, 900); await sleep(500);
  await spotOn(cardsUnion);
  await closeCard();
});

test('back, skip, later and resume from the help entry; a state that already holds offers 继续', { skip }, async () => {
  await openTour('layers', 'here');
  await step(1, 2);
  const c1 = await hitBox('tp_card1');
  await page.click(c1.cx, c1.cy);
  await step(2, 2);
  await page.clickSel('.tour-card.on [data-t="back"]');
  await step(1, 2);
  // back on a "select" step: the old selection is dropped, so it waits for a new click
  await sleep(400); assert.equal(await prog(), '1 / 2');
  assert.equal(await page.eval(`document.querySelectorAll('#overlay .hit.sel').length`), 0);
  const c1again = await hitBox('tp_card1');
  await page.click(c1again.cx, c1again.cy);
  await step(2, 2);
  await page.clickSel('.tour-card.on [data-t="later"]');
  await page.waitFor(`!document.querySelector('.tour-card.on')`);
  assert.equal(await page.eval(`JSON.parse(localStorage.getItem('zppt.tours')).layers.step`), 1);
  // resume from the help sheet
  await page.press('?', { with: ['Shift'] });
  await page.waitFor(`document.querySelector('#sheet.on [data-tour="layers"][data-from="1"]')?.textContent === '继续'`, { what: 'resume button' });
  assert.match(await page.eval(`[...document.querySelectorAll('#sheet.on .tour-item')].find((i) => i.textContent.includes('图层顺序')).textContent`), /做到第 2 步/);
  await page.clickSel('#sheet.on [data-tour="layers"][data-from="1"]');
  await step(2, 2);
  // right click → 置于顶层 on the real menu
  const c1b = await hitBox('tp_card1');
  await page.rightClick(c1b.cx, c1b.cy);
  const front = await page.boxByText('#menu.on button, #menu.on .menu-item, #menu.on [role="menuitem"]', '置于顶层');
  assert.ok(front, 'context menu shows 置于顶层');
  await page.click(front.cx, front.cy);
  await done();
  assert.equal((await deckOf('tutorial-practice')).slides[0].elements.at(-1).id, 'tp_card1');
  await closeCard();
});

test('a postcondition that already holds is not counted as a new action: 继续 is offered instead', { skip }, async () => {
  await openTour('select', 'here');
  await step(1, 4);
  for (const n of [2, 3, 4]) { await page.clickSel('.tour-card.on [data-t="skip"]'); await step(n, 4); }
  // step 4 is "nothing selected", which is already true: no auto-advance
  await page.waitFor(`!!document.querySelector('.tour-card.on [data-t="cont"]')`, { what: '继续 offered' });
  await sleep(500); assert.equal(await prog(), '4 / 4');
  assert.match(await page.eval(`document.querySelector('.tour-card.on').textContent`), /已经是这个状态了/);
  await page.clickSel('.tour-card.on [data-t="cont"]');
  await done();
  // skipped steps are recorded as skipped, not learned
  assert.deepEqual(await page.eval(`JSON.parse(localStorage.getItem('zppt.tours')).select.skipped`), [0, 1, 2]);
  assert.match(await page.eval(`document.querySelector('.tour-card.on').textContent`), /跳过了 3 步/);
  await closeCard();
});

test('text, shapes and pictures, motion: real double-click, typing, menu, drag, inspector', { skip }, async () => {
  // text
  await openTour('text', 'practice');
  await page.waitFor(`document.querySelectorAll('#overlay .hit').length === 7`, { what: 'fresh practice deck' });
  await step(1, 2);
  const t = await hitBox('tp_title');
  await page.dblclick(t.cx, t.cy);
  await step(2, 2);
  await page.type('我学会了改字');
  await page.press('Enter', { with: [MOD] });
  await done();
  assert.equal((await elOf('tutorial-practice', 'tp_title')).text, '我学会了改字');
  await closeCard();
  // shapes and pictures
  await openTour('objects', 'here');
  await step(1, 4);
  await page.clickSel('[data-ins="shape"]');
  await step(2, 4);
  const item = await page.boxByText('#menu.on *', '圆角矩形');
  await page.click(item.cx, item.cy);
  await step(3, 4);
  const shapes = (await deckOf('tutorial-practice')).slides[0].elements.filter((e) => e.type === 'shape');
  const fresh = shapes.at(-1);
  const sb = await hitBox(fresh.id);
  await page.drag(sb.cx, sb.cy, sb.cx - 120, sb.cy - 90);
  await step(4, 4);
  const ph = await hitBox('tp_photo');
  await page.click(ph.cx, ph.cy);
  await page.waitFor(`document.querySelector('.tour-card').dataset.target === 'tab:design' || document.querySelector('.tour-card').dataset.target === 'area'`, { what: 'points at the design tab or the opacity field' });
  if (await page.eval(`document.querySelector('.tour-card').dataset.target === 'tab:design'`)) await page.clickSel('[data-tab="design"]');
  const op = await page.waitFor(`(() => { const f = [...document.querySelectorAll('#inspector .f')].find((f) => f.offsetParent && f.querySelector('.f-l')?.textContent.trim() === '不透明'); if (!f) return null; const r = f.querySelector('input').getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })()`, { what: 'opacity field' });
  await page.click(op.cx, op.cy);
  await page.press('a', { with: [MOD] });
  await page.type('60');
  await done();
  assert.equal((await elOf('tutorial-practice', 'tp_photo')).opacity, 0.6);
  await closeCard();
  // motion
  await openTour('motion', 'here');
  await step(1, 3);
  const c2 = await hitBox('tp_card2');
  await page.click(c2.cx, c2.cy);
  await step(2, 3);
  if (!(await page.eval(`document.querySelector('[data-tab="design"]').classList.contains('on')`))) await page.clickSel('[data-tab="design"]');
  // the effect <select>: focus it, then real arrow keys change it (as on Windows / Linux)
  await page.waitFor(`!!document.querySelector('#inspector .f.sel select')`);
  await page.eval(`[...document.querySelectorAll('#inspector .f')].find((f) => f.querySelector('.f-l')?.textContent.trim() === '动画').querySelector('select').focus()`);
  await page.press('ArrowDown');
  await step(3, 3);
  assert.equal((await elOf('tutorial-practice', 'tp_card2')).motion.effect, 'fade');
  await page.clickSel('#presentBtn');
  await done();
  await page.waitFor("!!document.querySelector('.presentation-window iframe')?.contentDocument?.querySelector('#stage .zp-el')");
  await page.press('Escape');
  await page.waitFor("!document.querySelector('.presentation-window')");
  await closeCard();
});

test('undo / redo tour in the current project when asked: real edits, really undone', { skip }, async () => {
  await page.goto(`${srv.info.url}/?project=mine`);
  await page.waitFor(`document.querySelectorAll('#overlay .hit').length === 3`, { what: 'own deck open' });
  await openTour('undo', 'here');
  assert.equal(await project(), 'mine', 'stayed in the current project as chosen');
  await step(1, 3);
  const b = await hitBox('m_box');
  await page.click(b.cx, b.cy);
  await page.press('ArrowRight', { with: ['Shift'] });
  await step(2, 3);
  assert.equal((await elOf('mine', 'm_box')).x, 110);
  await page.clickSel('#undoBtn');
  await step(3, 3);
  assert.equal((await elOf('mine', 'm_box')).x, 100);
  await page.clickSel('#redoBtn');
  await done();
  assert.equal((await elOf('mine', 'm_box')).x, 110);
  await closeCard();
  // put it back as it was (one more real undo) so the deck ends where it started
  await page.clickSel('#undoBtn');
  await sleep(500);
  assert.equal((await elOf('mine', 'm_box')).x, 100);
});

test('create tour: real 创建 PPT form and 新页面 button', { skip }, async () => {
  await openTour('create');
  await step(1, 3);
  await spotOn(() => page.box('#newDeck'));
  await page.clickSel('#newDeck');
  await step(2, 3);
  await page.clickSel('#sheet.on #npGo');
  await step(3, 3);
  const created = await project();
  assert.match(created, /^ppt-/);
  await page.clickSel('#addSlide');
  await done();
  assert.equal((await deckOf(created)).slides.length, 1);
  await closeCard();
});

test('export / import tour: server-confirmed export, then the exported file imported back', { skip }, async () => {
  await page.goto(`${srv.info.url}/?project=tutorial-practice`);
  await page.waitFor(`document.querySelectorAll('#overlay .hit').length >= 7`, { what: 'practice deck' });
  const practice = 'tutorial-practice';
  await c.apply(practice, { actor: human, ops: [
    { op: 'update_element', element_id: 'tp_card2', props: { motion: { effect: 'wipe-right', trigger: 'with', delay: 100, duration: 600, order: 1 } } },
    { op: 'update_element', element_id: 'tp_card3', props: { motion: { effect: 'fade', trigger: 'after', delay: 80, duration: 400, order: 0 } } },
    { op: 'set_slide', slide_id: 'tp_s1', props: { transition: { kind: 'fade', duration: 600 } } },
  ] });
  const original = (await deckOf(practice)).slides[0];
  const expected = schedule(original);
  assert.deepEqual(expected[0].items.map(e => [e.id, e.start]), [['tp_card3', 80], ['tp_card2', 180]]);
  await openTour('io');
  await step(1, 3);
  await page.clickSel('#exportBtn');
  await step(2, 3);
  const dir = path.join(home, 'projects', 'tutorial-practice', 'exports');
  const file = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.pptx')).map((f) => path.join(dir, f))[0] : null;
  const exported = file || (() => { for (const root of [home]) { const stack = [root]; while (stack.length) { const d = stack.pop(); for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) stack.push(p); else if (p.endsWith('.pptx') && p.includes('tutorial-practice')) return p; } } } return null; })();
  assert.ok(exported, 'the export wrote a .pptx on the server');
  await page.interceptFiles([exported]);
  await page.clickSel('#newDeck');
  await page.waitFor(`!!document.querySelector('#sheet.on #npImport')`);
  await page.clickSel('#sheet.on #npImport');
  await step(3, 3);
  await page.waitFor(`!!document.querySelector('#sheet.on #impGo')`, { what: 'import sheet with the chosen file' });
  await page.clickSel('#sheet.on #impGo');
  await page.waitFor(`!!document.querySelector('#sheet.on #impResult')`, { what: 'import report' });
  const imported = await project();
  assert.notEqual(imported, 'tutorial-practice');
  const importedDeck = await deckOf(imported);
  assert.equal(importedDeck.slides.length, 1);
  assert.deepEqual(schedule(importedDeck.slides[0]), expected);
  assert.deepEqual(importedDeck.slides[0].transition, original.transition);
  assert.match(await page.eval(`document.querySelector('#sheet.on').textContent`), /全部导入：保留 2 \/ 2 个对象动画/);
  assert.equal(await page.eval(`getComputedStyle(document.querySelector('.tour-card')).display`), 'none');
  await shot(page, '6-pptx-motion-report');
  await page.clickSel('#sheet.on [data-close]');
  await done();
  await page.waitFor(`getComputedStyle(document.querySelector('.tour-card.on.done')).display !== 'none'`);
  await closeCard();
});

test('the person’s own deck was never touched by the practice tutorials', { skip }, async () => {
  const d = await deckOf('mine');
  // only the undo tour ran there (by choice), and its edits were undone; every element is where it began
  assert.deepEqual(d.slides[0].elements.map((e) => [e.id, e.x, e.y, e.text ?? null]), [['m_title', 80, 80, '我的标题'], ['m_box', 100, 300, null], ['m_box2', 400, 300, null]]);
  assert.ok(d.revision >= mineRevision);
  assert.deepEqual(page.errors, [], 'no script errors in the page');
});

test('practice resets only the project it generated and preserves a same-name user project', async () => {
  const id = 'tutorial-practice-2';
  // An existing unrelated directory can also occupy the fallback slug.
  // Simulate a separate server so the other tutorial tests keep their fixture.
  const another = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-practice-collision-'));
  const instance = await startServer({ port: 0, home: another, writeInfo: false });
  try {
    const api = client(instance.info);
    await api.create('tutorial-practice', '用户原稿');
    await api.create(id, '另一个项目');
    const original = (await api.snapshot('tutorial-practice')).deck;
    const generated = async () => (await fetch(instance.info.url + '/api/tutorial/practice', {
      method: 'POST', headers: { 'x-zppt-token': instance.info.token },
    })).json();
    const created = await generated();
    assert.equal(created.project, 'tutorial-practice-3');
    assert.equal((await api.snapshot(created.project)).practice, true);
    assert.equal((await api.snapshot('tutorial-practice')).practice, false);
    assert.deepEqual((await generated()).project, created.project, 'reset reuses the generated project');
    assert.deepEqual((await api.snapshot('tutorial-practice')).deck, original);
    assert.equal((await api.snapshot(id)).deck.title, '另一个项目');
  } finally {
    await instance.close();
    fs.rmSync(another, { recursive: true, force: true });
  }
});
