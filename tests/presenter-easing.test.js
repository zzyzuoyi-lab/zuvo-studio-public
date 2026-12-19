// In a real browser, the presenter's motion follows PowerPoint's curves: linear fades,
// accel / decel moves (exact, via CSS linear()), Zoom from nothing, Fly In from below the
// slide. Values are read from getComputedStyle at set times on the main thread (a screenshot
// of a paused compositor animation can lag). Skips without Chrome / Edge / Chromium.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { launchBrowser, findChrome } from './helpers/browser.js';
// PowerPoint's curves, written out independently of studio/motion.js
const SMOOTH = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);   // accel 50 % + decel 50 %
const DECEL = (t) => 1 - (1 - t) ** 2;                                 // decel 100 %

const skip = !findChrome() && 'no Chrome / Edge / Chromium on this machine';
let home, srv, browser, page;
test.before(async () => {
  if (skip) return;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-ease-'));
  srv = await startServer({ port: 0, home, writeInfo: false });
  const c = client(srv.info);
  await c.create('ease', 'easing');
  const el = (id, x, y, motion) => ({ op: 'add_element', slide_id: 's', element: { id, type: 'shape', x, y, w: 100, h: 100, fill: '3D8BFF', motion } });
  await c.apply('ease', { actor: { kind: 'human', id: 't' }, ops: [
    { op: 'add_slide', slide_id: 's' },
    el('fade', 40, 40, { effect: 'fade', trigger: 'after', duration: 1000 }),
    el('smooth', 200, 40, { effect: 'move', trigger: 'with', duration: 2000, direction: 'right', distance: 320, ease: 'smooth' }),
    el('decel', 200, 200, { effect: 'move', trigger: 'with', duration: 2000, direction: 'right', distance: 320 }),
    el('zoom', 40, 400, { effect: 'zoom', trigger: 'with', duration: 1000 }),
    el('fly', 600, 400, { effect: 'fly-up', trigger: 'with', duration: 1000 }),
  ] });
  browser = await launchBrowser({ width: 1280, height: 720 });
  page = browser.page;
  await page.goto(`${srv.info.url}/studio/present.html?project=ease&slide=1`);
  await page.waitFor(`document.getAnimations().length >= 5`, { what: 'animations running', timeout: 15000 });
  await page.eval(`document.getAnimations().forEach((a) => a.pause())`);
});
test.after(async () => {
  try { await browser?.close(); }
  finally {
    await srv?.close();
    if (home) fs.rmSync(home, { recursive: true, force: true });
  }
});

// computed state of one element when every animation is at time t (ms)
const at = (id, t) => page.eval(`(() => {
  document.getAnimations().forEach((a) => { a.currentTime = ${t}; });
  const cs = getComputedStyle(document.querySelector('[data-id="${id}"]'));
  const tr = cs.translate === 'none' ? [0, 0] : cs.translate.split(' ').map(parseFloat);
  return { opacity: +cs.opacity, x: tr[0] || 0, y: tr[1] || 0, scale: cs.scale === 'none' ? 1 : parseFloat(cs.scale) };
})()`);

test('presenter: fade-in opacity rises linearly (PowerPoint 淡化)', { skip }, async () => {
  for (const f of [0.25, 0.5, 0.75]) assert.ok(Math.abs((await at('fade', f * 1000)).opacity - f) < 0.03, `fade at ${f}`);
});

test('presenter: smooth move follows accel 50 % / decel 50 %, default move decel 100 %', { skip }, async () => {
  for (const f of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    assert.ok(Math.abs((await at('smooth', f * 2000)).x - 320 * SMOOTH(f)) < 4, `smooth at ${f}`);
    assert.ok(Math.abs((await at('decel', f * 2000)).x - 320 * DECEL(f)) < 4, `decel at ${f}`);
  }
  // half way in time = half the distance for the motion-path default
  assert.ok(Math.abs((await at('smooth', 1000)).x - 160) < 3);
});

test('presenter: Zoom grows from nothing, Fly In starts below the slide without fading', { skip }, async () => {
  assert.ok((await at('zoom', 0)).scale < 0.02, 'zoom starts at scale 0');
  const fly0 = await at('fly', 0), flyEnd = await at('fly', 1000);
  assert.equal(fly0.y, 720 - 400, 'top edge starts at the slide bottom');
  assert.equal(fly0.opacity, 1, 'Fly In does not fade');
  assert.equal(flyEnd.y, 0);
  assert.deepEqual(page.errors, []);
});
