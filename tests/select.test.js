// APP-026a: the geometry behind the forced marquee, Ctrl+A and snapping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forceMarqueeKey, isBackdrop, marqueeHits, selectAllIds, boundsOf } from '../studio/select.js';

const bg = { id: 'bg', type: 'image', x: 0, y: 0, w: 1280, h: 720 };
const bleed = { id: 'bleed', type: 'image', x: -40, y: -20, w: 1360, h: 760 };       // over-sized full-bleed
const scrim = { id: 'scrim', type: 'shape', x: 0, y: 30, w: 1280, h: 660 };         // 91.7 % of the page
const half = { id: 'half', type: 'image', x: 0, y: 0, w: 640, h: 720 };             // a real picture, not a backdrop
const title = { id: 'title', type: 'text', x: 80, y: 80, w: 600, h: 90 };
const cardA = { id: 'cardA', type: 'shape', x: 100, y: 400, w: 200, h: 160 };
const cardB = { id: 'cardB', type: 'shape', x: 340, y: 400, w: 200, h: 160 };
const locked = { id: 'logo', type: 'image', x: 1100, y: 40, w: 120, h: 60, locked: true };
const rule = { id: 'rule', type: 'shape', shape: 'line', x: 80, y: 200, w: 500, h: 0 };

test('backdrops: full-page, over-sized and near-full-page layers; not half-page pictures', () => {
  assert.ok(isBackdrop(bg));
  assert.ok(isBackdrop(bleed));
  assert.ok(isBackdrop(scrim));
  assert.ok(!isBackdrop(half));
  assert.ok(!isBackdrop(title));
  // a page-sized picture pushed mostly off the page is not a backdrop any more
  assert.ok(!isBackdrop({ ...bg, x: 900 }));
  // rotated by 90° a 1280×720 box no longer covers the page
  assert.ok(!isBackdrop({ ...bg, rot: 90 }));
});

test('a box drawn over a full-page picture takes what lies on it, never the picture', () => {
  const els = [bg, title, cardA, cardB, locked];
  // box around the two cards only
  assert.deepEqual(marqueeHits(els, { x: 80, y: 380, w: 480, h: 200 }), ['cardA', 'cardB']);
  // box over the whole page: everything except the backdrop and the locked logo
  assert.deepEqual(marqueeHits(els, { x: -10, y: -10, w: 1300, h: 740 }), ['title', 'cardA', 'cardB']);
  // box over only the picture: nothing (the canvas turns that into a region for the Agent)
  assert.deepEqual(marqueeHits(els, { x: 900, y: 300, w: 200, h: 200 }), []);
});

test('overlapping layers: touching is enough, stacking order is kept, backdrops above content are skipped too', () => {
  const top = { ...bleed, id: 'topBleed' };                // a full-page picture stacked on top of everything
  const els = [half, cardA, cardB, top];
  assert.deepEqual(marqueeHits(els, { x: 290, y: 450, w: 60, h: 20 }), ['half', 'cardA', 'cardB']);
  assert.deepEqual(marqueeHits(els, { x: 700, y: 20, w: 10, h: 10 }), []);
});

test('zero-height lines and rotated elements are hit by their real extent', () => {
  assert.deepEqual(marqueeHits([rule], { x: 300, y: 195, w: 10, h: 10 }), ['rule']);
  const tilted = { id: 't', type: 'shape', x: 600, y: 300, w: 200, h: 20, rot: 90 };   // now a 20×200 bar centred at (700, 310)
  assert.deepEqual(marqueeHits([tilted], { x: 690, y: 215, w: 20, h: 10 }), ['t']);
  assert.deepEqual(marqueeHits([tilted], { x: 610, y: 300, w: 20, h: 20 }), []);
  const b = boundsOf(tilted);
  assert.equal(Math.round(b.w), 20); assert.equal(Math.round(b.h), 200);
});

test('select-all leaves the backdrop out', () => {
  assert.deepEqual(selectAllIds([bg, title, cardA, scrim]), ['title', 'cardA']);
});

test('the forced-marquee key is Ctrl, ⌘ on a Mac; Shift and Alt never trigger it', () => {
  assert.equal(forceMarqueeKey({ ctrlKey: true }, false), true);
  assert.equal(forceMarqueeKey({ metaKey: true }, false), false);
  assert.equal(forceMarqueeKey({ metaKey: true }, true), true);
  assert.equal(forceMarqueeKey({ ctrlKey: true }, true), false);   // Ctrl+click is the right click on a Mac
  assert.equal(forceMarqueeKey({ shiftKey: true }, false), false);
  assert.equal(forceMarqueeKey({ altKey: true }, false), false);
});
