// APP-020b / task book §7.2: theme-level type roles.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { newDeck, applyBatch, validateDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { themeFor } from '../src/components/directions.js';
import { resolveType, TYPE_PRESETS } from '../studio/fonts.js';

const A = { kind: 'human', id: 't' };
const run = (deck, ops) => applyBatch(deck, { actor: A, ops });

test('theme.type is validated, merged with the rest of the theme, and undoable', () => {
  let d = run(newDeck({ id: 'p' }), [{ op: 'add_slide', slide_id: 's1' }]).deck;
  assert.throws(() => run(d, [{ op: 'set_deck', props: { theme: { type: { title: { face: 'x' } } } } }]), /not a role/);
  assert.throws(() => run(d, [{ op: 'set_deck', props: { theme: { type: { heading: { face: 'x', weight: 333 } } } } }]), /100..900/);
  const r = run(d, [{ op: 'set_deck', props: { theme: { type: TYPE_PRESETS[0].type } } }]);
  assert.deepEqual(r.deck.theme.type.numeral, { face: 'Segoe UI', weight: 300 });
  assert.equal(r.deck.theme.colors.text, d.theme.colors.text, 'other theme fields kept');
  const back = run(r.deck, r.inverse);
  assert.equal(back.deck.theme.type, undefined);
  d = run(r.deck, [{ op: 'set_deck', props: { theme: { type: null } } }]).deck;
  assert.equal(d.theme.type, undefined, 'null clears the type system');
  assert.throws(() => run(d, [{ op: 'add_element', slide_id: 's1', element: { type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'x', textRole: 'title' } }]), /textRole/);
});

test('text roles resolve to face + weight; an explicit font still wins; export writes the named face', async () => {
  const theme = { fontFace: 'Microsoft YaHei', type: { heading: { face: 'Microsoft YaHei', weight: 300 }, numeral: { face: 'Bahnschrift', weight: 600 } } };
  assert.deepEqual([resolveType({ textRole: 'heading' }, theme).fontFace, resolveType({ textRole: 'heading' }, theme).fontWeight], ['Microsoft YaHei', 300]);
  assert.equal(resolveType({ textRole: 'heading', fontFace: 'KaiTi' }, theme).fontFace, 'KaiTi');
  assert.equal(resolveType({ textRole: 'body' }, theme).fontFace, undefined, 'a role the theme does not set changes nothing');
  let d = run(newDeck({ id: 'p' }), [{ op: 'add_slide', slide_id: 's1' }, { op: 'set_deck', props: { theme } },
    { op: 'add_element', slide_id: 's1', element: { id: 'h', type: 'text', x: 60, y: 60, w: 800, h: 90, text: '深海热泉', fontSize: 60, textRole: 'heading' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'n', type: 'text', x: 60, y: 200, w: 400, h: 90, text: '2500 m', fontSize: 60, textRole: 'numeral' } }]).deck;
  const xml = await (await JSZip.loadAsync(await exportPptx(d))).file('ppt/slides/slide1.xml').async('string');
  assert.match(xml, /typeface="Microsoft YaHei Light"/);
  assert.match(xml, /typeface="Bahnschrift SemiBold"/);
  // the font count check sees role faces
  d = run(d, [{ op: 'set_deck', props: { theme: { type: { ...theme.type, caption: { face: 'KaiTi' }, body: { face: 'Georgia' } } } } },
    { op: 'add_element', slide_id: 's1', element: { id: 'c', type: 'text', x: 60, y: 400, w: 400, h: 40, text: '注', textRole: 'caption' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'b', type: 'text', x: 60, y: 500, w: 400, h: 40, text: '正文', textRole: 'body' } }]).deck;
  assert.ok(validateDeck(d).issues.some((i) => i.code === 'TOO_MANY_FONTS'));
});

test('each art direction carries a full type system', () => {
  for (const id of ['copper-night', 'bench-white', 'deep-field']) {
    const t = themeFor(id).type;
    assert.deepEqual(Object.keys(t).sort(), ['body', 'caption', 'heading', 'numeral']);
    for (const r of Object.values(t)) assert.ok(r.face && r.weight >= 100);
  }
  assert.deepEqual(themeFor('deep-field').type.heading, { face: 'Microsoft YaHei', weight: 300 });
});
