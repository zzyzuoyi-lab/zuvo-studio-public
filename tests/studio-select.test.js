// APP-026a in a real browser: Ctrl+drag draws a selection box even when a
// full-page picture covers the canvas. Real Chromium, real pointer and
// keyboard input (DevTools Input domain), real server and deck.
// Skips when no Chrome / Edge / Chromium is installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { launchBrowser, findChrome, evidenceDir } from './helpers/browser.js';

const skip = !findChrome() && 'no Chrome / Edge / Chromium on this machine';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const human = { kind: 'human', id: 'studio' };
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const shot = (page, name) => evidenceDir && page.screenshot(path.join(evidenceDir, `app026a-${name}.png`));

let home, srv, c, browser, page;
test.before(async () => {
  if (skip) return;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-select-'));
  srv = await startServer({ port: 0, home, writeInfo: false });
  c = client(srv.info);
  await c.create('sel', '框选');
  const pic = fs.readdirSync(path.join(ROOT, 'previews/tutorials/tut-b1/assets')).find((f) => f.endsWith('.jpg'));
  const { src } = await c.asset('sel', pic, fs.readFileSync(path.join(ROOT, 'previews/tutorials/tut-b1/assets', pic)));
  const add = (element) => ({ op: 'add_element', slide_id: 's1', element });
  await c.apply('sel', { actor: human, ops: [
    { op: 'add_slide', slide_id: 's1' },
    add({ id: 'bg', type: 'image', src, x: 0, y: 0, w: 1280, h: 720, fit: 'cover' }),
    add({ id: 'title', type: 'text', x: 80, y: 70, w: 640, h: 90, text: '框选测试', fontSize: 48, color: 'FFFFFF' }),
    add({ id: 'cardA', type: 'shape', shape: 'roundRect', x: 100, y: 380, w: 220, h: 180, fill: 'F2B544' }),
    add({ id: 'cardB', type: 'shape', shape: 'roundRect', x: 360, y: 380, w: 220, h: 180, fill: '8ED1C0' }),
    add({ id: 'cardC', type: 'shape', shape: 'roundRect', x: 620, y: 380, w: 220, h: 180, fill: 'E2725B' }),
    add({ id: 'logo', type: 'shape', x: 1080, y: 60, w: 120, h: 60, fill: 'FFFFFF', locked: true }),
    // a full-page picture stacked ABOVE everything: every plain press lands on it
    add({ id: 'veil', type: 'image', src, x: -20, y: -10, w: 1320, h: 740, fit: 'cover', opacity: 0.35 }),
  ] });
  browser = await launchBrowser({ width: 1440, height: 900 });
  page = browser.page;
  // first-run offers off before the Studio boots, so no welcome toast covers the hints under test
  await page.goto(`${srv.info.url}/studio/style.css`);
  await page.eval(`localStorage.setItem('zppt.guide.seen', '1'); localStorage.setItem('zppt.tour.offered', '1')`);
  await page.goto(`${srv.info.url}/?project=sel`);
  await page.waitFor(`document.querySelectorAll('#overlay .hit').length === 7`, { what: 'canvas hit boxes', timeout: 20000 });
});
test.after(async () => { await browser?.close(); await srv?.close(); if (home) fs.rmSync(home, { recursive: true, force: true }); });

// page px -> viewport px, whatever the zoom and pan
const at = (x, y) => page.eval(`(() => { const r = document.querySelector('#scaler').getBoundingClientRect(); const s = r.width / 1280; return [r.x + ${x} * s, r.y + ${y} * s]; })()`);
// read after the canvas has drawn the selection (two frames)
const selection = () => page.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => [...document.querySelectorAll('#overlay .hit.sel')].map((h) => h.dataset.id).sort())`);
const deck = async () => (await c.snapshot('sel')).deck;
const el = async (id) => (await deck()).slides[0].elements.find((e) => e.id === id);
// click the grey surround: clears the selection however focus was left
const clear = async () => { const v = await page.box('#viewport'); await page.click(v.x + 12, v.cy); await page.waitFor(`!document.querySelector('#overlay .hit.sel')`, { what: 'selection cleared' }); };
async function forceDrag(x0, y0, x1, y1, { shift = false, before } = {}) {
  const [a, b] = await at(x0, y0), [cx, cy] = await at(x1, y1);
  await page.keyDown(MOD); if (shift) await page.keyDown('Shift');
  await page.drag(a, b, cx, cy, { before });
  if (shift) await page.keyUp('Shift'); await page.keyUp(MOD);
}

test('a plain press on a full-page picture still selects the picture (old behaviour kept)', { skip }, async () => {
  const [x, y] = await at(460, 470);
  await page.click(x, y);
  assert.deepEqual(await selection(), ['veil']);
  await page.waitFor(`document.querySelector('#toast')?.textContent.includes('拖动')`, { what: 'the one-time hint about Ctrl+drag' });
  await clear();
});

test('Ctrl+drag over the cards selects the cards, not the picture on top, and moves nothing', { skip }, async () => {
  const before = await deck();
  await forceDrag(80, 360, 600, 580, { before: async () => {
    assert.ok(await page.eval(`!!document.querySelector('.marquee.force')`), 'a dashed selection box is visible while dragging');
    assert.deepEqual(await selection(), ['cardA', 'cardB'], 'live preview marks the cards');
    await shot(page, '1-dragging-over-full-page-picture');
  } });
  assert.deepEqual(await selection(), ['cardA', 'cardB']);
  await shot(page, '2-selected');
  const after = await deck();
  assert.equal(after.revision, before.revision, 'selecting is not an edit');
  assert.deepEqual(after.slides[0].elements.map((e) => [e.id, e.x, e.y]), before.slides[0].elements.map((e) => [e.id, e.x, e.y]));
});

test('Ctrl+Shift+drag adds to the selection; the locked logo and the backdrops are never taken', { skip }, async () => {
  await forceDrag(60, 50, 1260, 180, { shift: true });
  assert.deepEqual(await selection(), ['cardA', 'cardB', 'title']);
  await forceDrag(-5, -5, 1285, 725);                        // the whole page
  assert.deepEqual(await selection(), ['cardA', 'cardB', 'cardC', 'title']);
  await clear();
});

test('Esc during the drag cancels it; a Ctrl+click without moving toggles one object', { skip }, async () => {
  await forceDrag(80, 360, 600, 580);
  assert.deepEqual(await selection(), ['cardA', 'cardB']);
  await forceDrag(600, 360, 880, 580, { before: async () => { await page.press('Escape'); } });
  assert.deepEqual(await selection(), ['cardA', 'cardB'], 'Esc left the selection alone');
  assert.ok(await page.eval(`!document.querySelector('.marquee')`), 'no box left behind');
  // click without dragging: toggles the card under the pointer (the veil above it is not taken)
  const [x, y] = await at(700, 470);
  await page.keyDown(MOD); await page.click(x, y); await page.keyUp(MOD);
  assert.deepEqual(await selection(), ['cardA', 'cardB', 'veil'], 'Ctrl+click toggles what was clicked, as before');
  await page.keyDown(MOD); await page.click(x, y); await page.keyUp(MOD);
  assert.deepEqual(await selection(), ['cardA', 'cardB']);
  await clear();
});

test('holding Ctrl over the canvas shows the hint; releasing it hides the hint', { skip }, async () => {
  const [x, y] = await at(640, 300);
  await page.mouseMove(x, y);
  await page.keyDown(MOD);
  await page.waitFor(`document.querySelector('#canvas').classList.contains('force-marquee')`, { what: 'force-marquee hint' });
  assert.match(await page.eval(`document.querySelector('.force-hint').textContent`), /框选模式/);
  await shot(page, '0-hint');
  await page.keyUp(MOD);
  await page.waitFor(`!document.querySelector('#canvas').classList.contains('force-marquee')`, { what: 'hint gone' });
  // a shortcut is not a hold: the hint never shows for Ctrl+C
  await page.keyDown(MOD); await page.press('c'); await page.keyUp(MOD);
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!(await page.eval(`document.querySelector('#canvas').classList.contains('force-marquee')`)));
});

test('the selection works with the editing commands: nudge, undo, redo, delete, undo', { skip }, async () => {
  await forceDrag(80, 360, 600, 580);
  assert.deepEqual(await selection(), ['cardA', 'cardB']);
  await page.press('ArrowRight', { with: ['Shift'] });       // 10 px
  await page.press('ArrowRight'); // a distinct second keystroke, even within 320 ms
  await page.press('z', { with: [MOD] });
  await new Promise((r) => setTimeout(r, 600));
  assert.deepEqual([(await el('cardA')).x, (await el('cardB')).x, (await el('cardC')).x], [110, 370, 620]);
  await page.press('z', { with: [MOD] });
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual([(await el('cardA')).x, (await el('cardB')).x], [100, 360]);
  await page.press('z', { with: [MOD, 'Shift'] });
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual([(await el('cardA')).x, (await el('cardB')).x], [110, 370]);
  await forceDrag(80, 360, 600, 580);
  await page.press('Delete');
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await el('cardA'), undefined); assert.equal(await el('cardB'), undefined);
  assert.ok(await el('cardC'), 'only the selection was deleted');
  await page.press('z', { with: [MOD] });
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(await el('cardA')); assert.ok(await el('cardB'));
  await clear();
});

test('an instruction for the Agent is scoped to exactly the boxed objects', { skip }, async () => {
  await forceDrag(80, 360, 600, 580);
  assert.deepEqual(await selection(), ['cardA', 'cardB']);
  await page.press('/');
  await page.waitFor(`document.activeElement?.id === 'askInput'`, { what: 'the ask bar' });
  await page.type('把这两张卡片换成蓝色');
  await page.press('Enter');
  const job = await (async () => { for (let i = 0; i < 50; i++) { const { jobs } = await c.snapshot('sel'); if (jobs.length) return jobs.at(-1); await new Promise((r) => setTimeout(r, 100)); } return null; })();
  assert.ok(job, 'a job was created');
  assert.equal(job.scope.kind, 'selection');
  assert.deepEqual([...job.scope.element_ids].sort(), ['cardA', 'cardB']);
  await clear();
});

test('zoomed to 200 % and panned, the box still maps to the right objects', { skip }, async () => {
  await page.press('1', { with: [MOD] });                     // 100 %
  for (let i = 0; i < 3; i++) await page.press('=', { with: [MOD] });   // ≈ 195 %
  await new Promise((r) => setTimeout(r, 300));
  // pan with Space + drag so cardC is in view
  const vp = await page.box('#viewport');
  await page.keyDown(' ');
  await page.drag(vp.cx, vp.cy, vp.cx - 300, vp.cy - 250);
  await page.keyUp(' ');
  const [l, t] = await at(600, 360), [r, b] = await at(860, 580);
  assert.ok(l > vp.x && r < vp.x + vp.w && t > vp.y && b < vp.y + vp.h, 'cardC is on screen after panning');
  await forceDrag(600, 360, 860, 580);
  assert.deepEqual(await selection(), ['cardC']);
  await shot(page, '3-zoomed-panned');
  await page.press('0', { with: [MOD] });
  await new Promise((r) => setTimeout(r, 450));   // fit-to-window animates
  await clear();
});

test('no regressions: plain click selects, plain drag moves, Space pans, locked objects stay put', { skip }, async () => {
  // with the veil on top a plain drag moves the veil, exactly as before; undo puts it back
  const [x, y] = await at(460, 470), [x2] = await at(500, 470);
  await page.drag(x, y, x2, y);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await el('veil')).x, -20 + 40);
  await page.press('z', { with: [MOD] });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await el('veil')).x, -20);
  // send the veil to the back: plain clicks reach the title again
  await page.click(x, y);
  await page.press('[', { with: [MOD, 'Shift'] });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await deck()).slides[0].elements[0].id, 'veil');
  const [tx, ty] = await at(200, 110), [, ty2] = await at(200, 140);
  await page.click(tx, ty);
  assert.deepEqual(await selection(), ['title']);
  await page.drag(tx, ty, tx, ty2);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await el('title')).y, 100);
  // the locked logo is selected by a click but never moved
  const [lx, ly] = await at(1140, 90);
  await page.click(lx, ly);
  assert.deepEqual(await selection(), ['logo']);
  await page.drag(lx, ly, lx - 60, ly + 60);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal((await el('logo')).x, 1080);
  assert.deepEqual(page.errors, [], 'no script errors in the page');
});

test('reverting the last slide settings clears stale background and transition locally', { skip }, async () => {
  assert.equal(await page.eval(`(async () => {
    const { DeckStore } = await import('/studio/core.js');
    const original = {id:'s',elements:[],title:'Cover',transition:{kind:'fade'},background:'112233'};
    const store = new DeckStore({slides:[original],revision:1}, {});
    store.event({op:'set_slide',slide_id:'s',after:{title:'Cover',rev:2},revision:2});
    const slide = store.view().slides[0];
    return !('background' in slide) && !('transition' in slide) && slide.title==='Cover'
      && original.background==='112233' && original.transition.kind==='fade';
  })()`), true);
});
