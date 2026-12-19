// Generates the timing XML for every pre-drift effect with the given checkout.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = pathToFileURL(path.resolve(process.argv[2]) + path.sep);
const { applyBatch, newDeck } = await import(new URL('src/runtime/deck.js', root).href);
const { schedule } = await import(new URL('studio/motion.js', root).href);
const { timingXml } = await import(new URL('src/export/motion.js', root).href);
const effects = ['fade', 'rise', 'fly-up', 'settle', 'wipe-right', 'wipe-left', 'wipe-up', 'wipe-down', 'zoom'];
const triggers = ['after', 'with', 'with', 'click', 'after', 'with', 'with', 'after', 'with'];
const ops = [{ op: 'add_slide', slide_id: 's' }];
effects.forEach((e, i) => ops.push({ op: 'add_element', slide_id: 's', element: { id: `e${i}`, type: 'shape', x: 10 + i * 100, y: 100, w: 80, h: 80, fill: '333333', motion: { effect: e, trigger: triggers[i], delay: i * 40, duration: 400 + i * 100 } } }));
const deck = applyBatch(newDeck({ id: 'legacy' }), { actor: { kind: 'agent', id: 'a' }, ops }).deck;
const shapeOf = (id) => ({ id: String(10 + +id.slice(1)), kind: 'sp' });
process.stdout.write(JSON.stringify({ motion: deck.slides[0].elements.map((e) => e.motion), schedule: schedule(deck.slides[0]), timing: timingXml(schedule(deck.slides[0]), shapeOf) }, null, 1));
