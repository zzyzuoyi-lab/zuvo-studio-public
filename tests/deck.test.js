import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBatch, newDeck, validateDeck } from '../src/runtime/deck.js';

const human = { kind: 'human', id: 'studio' };
const agent = { kind: 'agent', id: 'a1' };
const base = () => applyBatch(newDeck({ id: 't' }), {
  actor: agent,
  ops: [
    { op: 'add_slide', slide_id: 's1' },
    { op: 'add_slide', slide_id: 's2' },
    { op: 'add_element', slide_id: 's1', element: { id: 'title', type: 'text', x: 10, y: 10, w: 400, h: 60, text: 'Hello' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'body', type: 'text', x: 10, y: 100, w: 400, h: 60, text: 'Body' } },
    { op: 'add_element', slide_id: 's2', element: { id: 'other', type: 'shape', x: 10, y: 10, w: 100, h: 60 } },
  ],
}).deck;

test('batch is atomic: one bad op leaves the deck untouched', () => {
  const d = base();
  assert.throws(() => applyBatch(d, { actor: agent, ops: [
    { op: 'update_element', element_id: 'title', props: { text: 'changed' } },
    { op: 'update_element', element_id: 'nope', props: { text: 'x' } },
  ] }), /NOT_FOUND|not found/);
  assert.equal(d.slides[0].elements[0].text, 'Hello');
  assert.equal(d.revision, 1);
});

test('one revision per batch, one event per op, events carry post-images', () => {
  const r = applyBatch(base(), { actor: agent, ops: [
    { op: 'update_element', element_id: 'title', props: { bold: true } },
    { op: 'update_element', element_id: 'body', props: { x: 20 } },
  ] });
  assert.equal(r.revision, 2);
  assert.equal(r.events.length, 2);
  assert.equal(r.events[0].after.bold, true);
  assert.deepEqual(r.events.map((e) => e.seq), [6, 7]);
});

test('stale plan is rejected when its target changed after base_revision', () => {
  let d = base(); // r1
  d = applyBatch(d, { actor: human, ops: [{ op: 'update_element', element_id: 'title', props: { x: 50 } }] }).deck; // r2: human moves title
  assert.throws(
    () => applyBatch(d, { actor: agent, base_revision: 1, ops: [{ op: 'update_element', element_id: 'title', props: { text: 'Hi' } }] }),
    (e) => e.code === 'STALE_REVISION' && e.details.target_revision === 2,
  );
  // an element untouched since base is still editable with the old base
  const ok = applyBatch(d, { actor: agent, base_revision: 1, ops: [{ op: 'update_element', element_id: 'body', props: { text: 'B2' } }] });
  assert.equal(ok.revision, 3);
});

test('selection scope: only selected elements, same-slide adds allowed', () => {
  const d = base();
  const scope = { kind: 'selection', slide_id: 's1', element_ids: ['title'] };
  assert.throws(() => applyBatch(d, { actor: agent, scope, ops: [{ op: 'update_element', element_id: 'body', props: { text: 'x' } }] }), (e) => e.code === 'SCOPE_VIOLATION');
  assert.throws(() => applyBatch(d, { actor: agent, scope, ops: [{ op: 'update_element', element_id: 'other', props: { x: 1 } }] }), (e) => e.code === 'SCOPE_VIOLATION');
  assert.throws(() => applyBatch(d, { actor: agent, scope, ops: [{ op: 'add_slide' }] }), (e) => e.code === 'SCOPE_VIOLATION');
  const r = applyBatch(d, { actor: agent, scope, ops: [
    { op: 'update_element', element_id: 'title', props: { text: 'Hi', bold: true } },
    { op: 'add_element', slide_id: 's1', element: { id: 'sub', type: 'text', x: 10, y: 70, w: 300, h: 30, text: 'sub' } },
    { op: 'update_element', element_id: 'sub', props: { color: '#ff0000' } }, // created in this batch → in scope
  ] });
  assert.equal(r.deck.slides[0].elements.find((e) => e.id === 'sub').color, 'FF0000');
});

test('locked elements cannot be changed by agents', () => {
  let d = applyBatch(base(), { actor: human, ops: [{ op: 'update_element', element_id: 'title', props: { locked: true } }] }).deck;
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'title', props: { text: 'x' } }] }), (e) => e.code === 'LOCKED');
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'delete_element', element_id: 'title' }] }), (e) => e.code === 'LOCKED');
  d = applyBatch(d, { actor: human, ops: [{ op: 'update_element', element_id: 'title', props: { text: 'human ok' } }] }).deck;
  assert.equal(d.slides[0].elements[0].text, 'human ok');
});

test('inverse batch restores the previous state (undo)', () => {
  const d0 = base();
  const r = applyBatch(d0, { actor: agent, ops: [
    { op: 'update_element', element_id: 'title', props: { text: 'X', bold: true } },
    { op: 'delete_element', element_id: 'body' },
    { op: 'add_element', slide_id: 's1', element: { id: 'n', type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'n' } },
  ] });
  const back = applyBatch(r.deck, { actor: human, ops: r.inverse }).deck;
  const strip = (d) => d.slides.map((s) => s.elements.map(({ rev, ...e }) => e));
  assert.deepEqual(strip(back), strip(d0));
});

test('unknown fields and bad values are rejected (no smuggled markup)', () => {
  const d = base();
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'title', props: { onclick: 'alert(1)' } }] }), /not allowed/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'title', props: { x: NaN } }] }), /finite/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'add_element', slide_id: 's1', element: { type: 'image', x: 0, y: 0, w: 1, h: 1, src: '../../etc/passwd' } }] }), /data: URI or assets/);
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'add_element', slide_id: 's1', element: { id: 'title', type: 'text', x: 0, y: 0, w: 1, h: 1 } }] }), (e) => e.code === 'DUPLICATE_ID');
});

test('ignore empty transparent margins and full-bleed photos but retain overlapping copy and real text clipping',()=>{
 const d=base(), slide=d.slides[0];
 const label={type:'text',x:20,y:60,w:640,h:70,padding:0,fontSize:42,align:'left',text:'标题'};
 slide.elements=[{...label,id:'l'},{...label,id:'r',align:'right',text:'图注'},
    {...label,id:'hidden',opacity:0},{id:'photo',type:'image',x:-10,y:-8,w:1300,h:736,fit:'cover'},
    {...label,id:'display',x:25,y:240,w:450,h:70,fontFace:'Missing Decorative Typeface',fontSize:68,valign:'middle',text:'ART'}];
 const warnings=()=>validateDeck(d).issues.filter(i=>['TEXT_OVERLAP','OUT_OF_BOUNDS','TEXT_OVERFLOW'].includes(i.code));
 assert.deepEqual(warnings(),[]);
 slide.elements[1].align='left';slide.elements[3].x=50;slide.elements[4].h=35;
 for(const code of ['TEXT_OVERLAP','OUT_OF_BOUNDS','TEXT_OVERFLOW'])assert.ok(warnings().some(i=>i.code===code),code);
});

test('validateDeck flags overflow and out-of-bounds', () => {
  const d = applyBatch(base(), { actor: agent, ops: [
    { op: 'update_element', element_id: 'title', props: { text: '很长的标题'.repeat(20), fontSize: 40 } },
    { op: 'update_element', element_id: 'body', props: { x: 1200 } },
  ] }).deck;
  const codes = validateDeck(d).issues.map((i) => i.code);
  assert.ok(codes.includes('TEXT_OVERFLOW'));
  assert.ok(codes.includes('OUT_OF_BOUNDS'));
});

test('validateDeck flags low contrast against the real backdrop, and text overlap', () => {
  let d = applyBatch(newDeck({ id: 'c' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's1' },
    { op: 'add_element', slide_id: 's1', element: { id: 'panel', type: 'shape', x: 0, y: 0, w: 600, h: 400, fill: 'F3F6FA' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'ghost', type: 'text', x: 20, y: 20, w: 300, h: 40, text: 'white on light', color: 'FFFFFF', fontSize: 18 } },
    { op: 'add_element', slide_id: 's1', element: { id: 'ok', type: 'text', x: 20, y: 200, w: 300, h: 40, text: 'ink on light', color: '1F2328', fontSize: 18 } },
    { op: 'add_element', slide_id: 's1', element: { id: 'card', type: 'shape', x: 700, y: 0, w: 300, h: 200, fill: '1F4E79', color: 'FFFFFF', text: 'white on navy' } },
    { op: 'add_element', slide_id: 's1', element: { id: 'clash', type: 'text', x: 30, y: 210, w: 300, h: 40, text: 'on top of ok', color: '1F2328' } },
  ] }).deck;
  const issues = validateDeck(d).issues;
  const contrast = issues.filter((i) => i.code === 'LOW_CONTRAST').map((i) => i.element_id);
  assert.deepEqual(contrast, ['ghost']);
  assert.ok(issues.some((i) => i.code === 'TEXT_OVERLAP' && i.element_id === 'ok'));
});

test('scene graph: group and role are ids, kept on update', () => {
  const agent = { kind: 'agent', id: 't' };
  let d = applyBatch(newDeck({ id: 'g' }), { actor: agent, ops: [
    { op: 'add_slide', slide_id: 's' },
    { op: 'add_element', slide_id: 's', element: { id: 'k1_value', type: 'text', x: 0, y: 0, w: 100, h: 40, text: '42', group: 'k1', role: 'kpi_value' } },
  ] }).deck;
  assert.equal(d.slides[0].elements[0].group, 'k1');
  assert.equal(d.slides[0].elements[0].role, 'kpi_value');
  d = applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'k1_value', props: { text: '43' } }] }).deck;
  assert.equal(d.slides[0].elements[0].group, 'k1');
  assert.throws(() => applyBatch(d, { actor: agent, ops: [{ op: 'update_element', element_id: 'k1_value', props: { group: 'not an id' } }] }), /group must be an id/);
});
