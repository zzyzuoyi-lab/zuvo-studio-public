import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { newDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { verifyPackage } from '../src/export/verify.js';
import { linkedMorphSlides, isLinkedMorph, orbitOffsets } from '../studio/office-transitions.js';

function tabs({ fixed = false } = {}) {
  const deck = newDeck({ id: 'tab-show' });
  deck.slides = ['red', 'blue', 'green'].map((id, i, keys) => ({
    id,
    transition: i || fixed ? { kind:'morph', duration:1050 } : { kind:'fade', duration:690, advanceClick:false },
    elements: [
      ...keys.map((key, j) => ({
        type:'shape', shape:'rect', id:id + '-' + key, morph:'button-' + key, link:{ slide:key },
        x:fixed || j !== i ? 20 : 100, y:100 + j*100, w:250, h:75,
        fill:j === i ? 'B38860' : '32895D', text:key,
      })),
      { type:'shape', shape:'ellipse', id:id + '-marker', morph:'marker', x:410 + i*125, y:40, w:45, h:45, fill:'CC7711' },
      { type:'shape', shape:'rect', id:id + '-hero', x:450, y:120, w:540, h:420, fill:'E0F9EB',
        motion:{effect:'wipe-right', trigger:'with', duration:1500} },
      { type:'text', id:id + '-note', x:500, y:150, w:350, h:50, text:'Click to reveal',
        motion:{effect:'fade', trigger:'click', duration:300} },
    ],
  }));
  return deck;
}

test('linked tabs supply the missing reverse destination without changing authored slides or the advance settings', () => {
  const { slides } = tabs();
  const copy = structuredClone(slides);
  const resolved = linkedMorphSlides(slides);
  assert.deepEqual(slides, copy);
  assert.deepEqual(resolved[0].transition, { kind:'morph', duration:1050, advanceClick:false });
  assert.equal(resolved[1], slides[1]);
  assert.deepEqual(linkedMorphSlides(resolved), resolved);
  delete slides[0].transition;
  assert.equal(linkedMorphSlides(slides)[0].transition.kind, 'morph');
  for (const kind of ['cut','wipe','push','morph-word']) {
    slides[0].transition = {kind, duration:800};
    assert.equal(linkedMorphSlides(slides)[0], slides[0]);
  }
});

test('unpaired links, fixed menus and static badges retain ordinary slide transitions', () => {
  const { slides } = tabs();
  for (const slide of slides.slice(1)) delete slide.elements[0].link;
  assert.equal(linkedMorphSlides(slides)[0], slides[0]);
  const fixed = tabs({ fixed:true }).slides;
  assert.ok(isLinkedMorph(fixed[1],fixed[0]));
  fixed[0].transition = {kind:'fade',duration:700};
  assert.equal(linkedMorphSlides(fixed)[0], fixed[0]);
  assert.ok(!isLinkedMorph(fixed[1],fixed[0]));
  fixed[0].transition.kind = 'morph';
  fixed[0].elements[3].x = fixed[1].elements[3].x;
  assert.ok(!isLinkedMorph(fixed[1],fixed[0]));
});

test('PPTX keeps all editable states, real links and animations with Morph on every tab destination', async () => {
  const deck = tabs();
  const bytes = await exportPptx(deck);
  const zip = await JSZip.loadAsync(bytes);
  assert.equal(zip.file(/^ppt\/slides\/slide\d+\.xml$/).length, 3);
  for (let n = 1; n <= 3; n++) {
    const xml = await zip.file('ppt/slides/slide' + n + '.xml').async('string');
    assert.match(xml, /p14:dur="1050"[^>]*><p159:morph option="byObject"/);
    assert.match(xml, /<mc:Fallback><p:transition [^>]+><p:fade\/>/);
    if (n === 1) assert.match(xml, /advClick="0"/);
    assert.match(xml, /name="!!button-red"/);
    assert.match(xml, /<p:timing>/);
    const rels = await zip.file('ppt/slides/_rels/slide' + n + '.xml.rels').async('string');
    for (let target = 1; target <= 3; target++) assert.ok(rels.includes('Target="slide' + target + '.xml"'));
  }
  const check = await verifyPackage(bytes, deck, []);
  assert.deepEqual(check.pages.map(p=>p.issues), [[],[],[]]);
  assert.equal(check.pages[0].current.transition, 'fade');
  assert.equal(check.pages[0].effectiveTransition.kind, 'morph');
  assert.equal(check.pages[0].exported.transition, 'morph');
  assert.equal(deck.slides[0].transition.kind, 'fade');
});

test('moving tabs and fixed linked controls both recognise a reverse Morph, ordinary menus do not', () => {
  for (const fixed of [true, false]) {
    const states = linkedMorphSlides(tabs({fixed}).slides);
    for (const from of states) for (const to of states) assert.equal(isLinkedMorph(from,to),from !== to);
    const target = structuredClone(states[0]);
    for (const e of target.elements) delete e.link;
    assert.equal(isLinkedMorph(states[2],target), false);
  }
});

test('circular Morph follows the shorter arc in both directions and ignores unrelated objects', () => {
  const n = 5, turn = 2*Math.PI/n, radius = 245;
  const wheel = phase => Array.from({length:n}, (_,i) => {
    const angle = (i-phase)*turn, r = i === phase ? 43 : 32;
    return {morph:'orbit-wheel-'+i, x:600 + radius*Math.cos(angle)-r, y:320 + radius*Math.sin(angle)-r, w:r*2, h:r*2};
  });
  const from = wheel(0);
  const prior = new Map(from.map(e => [e.morph,e]));
  for (const phase of [-2,-1,1,2]) {
    const to = wheel(phase);
    const offsets = orbitOffsets(prior,[...to, {morph:'orbit-wheel-2-caption'}, {morph:'title'}]);
    assert.equal(offsets.size,n);
    for (let i=0; i<n; i++) {
      const path = offsets.get(from[i].morph);
      assert.ok(path.length > 10);
      for (const {offset:t,dx,dy} of path) {
        const x=(from[i].x+from[i].w/2)*(1-t)+(to[i].x+to[i].w/2)*t+dx;
        const y=(from[i].y+from[i].h/2)*(1-t)+(to[i].y+to[i].h/2)*t+dy;
        const angle=(i-phase*t)*turn;
        assert.ok(Math.abs(x-600-radius*Math.cos(angle)) < 1e-6);
        assert.ok(Math.abs(y-320-radius*Math.sin(angle)) < 1e-6);
      }
    }
  }
  const invalid=wheel(1);
  invalid[2].x+=20;
  assert.equal(orbitOffsets(prior,invalid).size,0);
  assert.equal(orbitOffsets(prior,from).size,0);
  assert.equal(orbitOffsets(prior,wheel(1).slice(0,2)).size,0);
});
