// The web presenter eases motion with PowerPoint's own accel / decel model, so a deck
// moves the same in the browser preview and in the exported PPTX (distill v2, T006).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pptProgress, easeAt, EASE_PPT, animationStyle } from '../studio/motion.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('easing: PowerPoint accel / decel progress curves', () => {
  // decel 100 %: speed falls linearly to zero -> 1 - (1 - t)^2
  for (const t of [0, 0.1, 0.3, 0.5, 0.8, 1]) near(easeAt('decel', t), 1 - (1 - t) ** 2);
  // accel 50 % + decel 50 % (motion-path default): 2t^2, then mirrored; half the trip at half the time
  for (const t of [0, 0.1, 0.25, 0.4]) near(easeAt('smooth', t), 2 * t * t);
  for (const t of [0.6, 0.75, 0.9, 1]) near(easeAt('smooth', t), 1 - 2 * (1 - t) ** 2);
  near(easeAt('smooth', 0.5), 0.5);
  for (const t of [0, 0.37, 1]) near(easeAt('linear', t), t);
  // a general pair keeps the trip at 1 and stays continuous where the phases meet
  near(pptProgress(0.2, 0.3, 1), 1);
  near(pptProgress(0.2, 0.3, 0.2), pptProgress(0.2, 0.3, 0.2 + 1e-12), 1e-9);
  near(pptProgress(0.2, 0.3, 0.7), pptProgress(0.2, 0.3, 0.7 - 1e-12), 1e-9);
  assert.deepEqual(Object.keys(EASE_PPT).sort(), ['decel', 'linear', 'smooth']);
});

test('easing: measured T006 footage (default motion path) fits the smooth curve', () => {
  // first panel, displacement / 320 px every 0.2 s of a 2.0 s move (60 fps source, block matching)
  const measured = [[0.2, 0.05], [0.3, 0.15], [0.4, 0.30], [0.5, 0.49], [0.6, 0.69], [0.7, 0.84], [0.8, 0.95], [0.9, 0.99]];
  for (const [t, p] of measured) assert.ok(Math.abs(easeAt('smooth', t) - p) <= 0.04, `t=${t}: model ${easeAt('smooth', t)} vs measured ${p}`);
  // the old ease-out would be far off by mid-trip
  assert.ok(easeAt('decel', 0.3) - 0.15 > 0.3);
});

test('easing: fades are linear, split entrances fade linearly and travel with decel', () => {
  for (const effect of ['fade', 'fade-out', 'wipe-up', 'split-out']) assert.equal(animationStyle({ effect, start: 0, duration: 500 }).animationTimingFunction, 'linear');
  const rise = animationStyle({ effect: 'rise', start: 0, duration: 1000 });
  assert.equal(rise.timings.length, rise.animationName.split(',').length);
  assert.equal(rise.timings[0], 'linear');
  const move = animationStyle({ effect: 'move', start: 0, duration: 2000, ease: 'smooth', direction: 'left', distance: 320 });
  assert.ok(move.animationTimingFunction === 'linear' || /^(linear\(|cubic-bezier)/.test(move.animationTimingFunction));
});
