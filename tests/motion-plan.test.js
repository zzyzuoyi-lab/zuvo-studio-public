// APP-019: first drafts move on several layers, with a plan, a sane length and continuity.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newDeck, applyBatch, qualityIssues, slideTimeline, layerOf } from '../src/runtime/deck.js';
import { sanitizeMotionPlan } from '../src/runtime/design.js';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

const A = { kind: 'human', id: 't' };
const codes = (deck) => qualityIssues(deck).map((i) => i.code);
const bg = (s, more = {}) => ({ op: 'add_element', slide_id: s, element: { id: `${s}_bg`, type: 'shape', x: 0, y: 0, w: 1280, h: 720, fill: { type: 'radial', stops: [{ pos: 0, color: '1D5C7A' }, { pos: 1, color: '06121E' }] }, ...more } });
const txt = (s, motion, more = {}) => ({ op: 'add_element', slide_id: s, element: { id: `${s}_t`, type: 'text', x: 80, y: 300, w: 800, h: 80, text: s, fontSize: 28, color: 'FFFFFF', ...(motion ? { motion } : {}), ...more } });
function deckOf(slides) {
  const ops = [];
  slides.forEach(({ id, bgMotion, textMotion, transition, morph }) => {
    ops.push({ op: 'add_slide', slide_id: id, ...(transition ? { transition } : {}) });
    ops.push(bg(id, bgMotion ? { motion: bgMotion } : {}));
    ops.push(txt(id, textMotion, morph ? { morph } : {}));
  });
  return applyBatch(newDeck({ id: 'm' }), { actor: A, ops }).deck;
}

test('motion checks: one layer, same everywhere, no continuity', () => {
  const rise = { effect: 'rise' };
  const flat = deckOf(['a', 'b', 'c', 'd'].map((id) => ({ id, textMotion: rise })));
  const c = codes(flat);
  assert.ok(c.includes('MOTION_SAME_EVERYWHERE'));
  assert.ok(c.includes('MOTION_ONE_LAYER'));
  assert.ok(c.includes('NO_CONTINUITY'));
  const three = deckOf(['a', 'b', 'c'].map((id) => ({ id, textMotion: rise })));
  assert.ok(!codes(three).includes('NO_CONTINUITY') && !codes(three).includes('MOTION_SAME_EVERYWHERE'), 'short decks are not judged on deck-wide variety');

  const good = deckOf([
    { id: 'a', bgMotion: { effect: 'scale', scale: 1.08, duration: 6000 }, textMotion: { effect: 'rise' }, morph: 'title' },
    { id: 'b', textMotion: { effect: 'wipe-right' }, morph: 'title' },
    { id: 'c', bgMotion: { effect: 'drift', direction: 'left', distance: 'short' }, textMotion: { effect: 'zoom' }, transition: { kind: 'push' } },
    { id: 'd', textMotion: { effect: 'settle' } },
  ]);
  const g = codes(good);
  for (const k of ['MOTION_ONE_LAYER', 'MOTION_SAME_EVERYWHERE', 'NO_CONTINUITY', 'MOTION_TOO_LONG', 'FADE_ONLY', 'NO_MOTION']) assert.ok(!g.includes(k), `${k} should not fire on a varied, layered deck`);
});

test('motion checks: automatic running time and single long moves', () => {
  const slow = deckOf([{ id: 'a', bgMotion: { effect: 'fade', duration: 9000 }, textMotion: { effect: 'rise', duration: 8000 } }]);
  assert.equal(slideTimeline(slow.slides[0]).auto, 17000);
  assert.ok(codes(slow).includes('MOTION_TOO_LONG'));
  // the same, but the text waits for a click and the background loops: fine
  const paced = deckOf([{ id: 'a', bgMotion: { effect: 'scale', scale: 1.05, duration: 20000, repeat: 'loop' }, textMotion: { effect: 'rise', duration: 800, trigger: 'click' } }]);
  assert.deepEqual(slideTimeline(paced.slides[0]), { auto: 0, longest: 800, longestEl: paced.slides[0].elements[1] });
  assert.ok(!codes(paced).includes('MOTION_TOO_LONG'));
  const one = deckOf([{ id: 'a', textMotion: { effect: 'move', direction: 'right', distance: 200, duration: 12000, trigger: 'click' } }]);
  assert.ok(qualityIssues(one).some((i) => i.code === 'MOTION_TOO_LONG' && i.element_id === 'a_t'));
});

test('layers: explicit field validated, otherwise inferred', () => {
  const d = deckOf([{ id: 'a' }]);
  const [b, t] = d.slides[0].elements;
  assert.equal(layerOf(b, d.slides[0]), 'background');
  assert.equal(layerOf(t, d.slides[0]), 'subject');
  const d2 = applyBatch(d, { actor: A, ops: [{ op: 'update_element', element_id: 'a_t', props: { layer: 'foreground' } }] }).deck;
  assert.equal(layerOf(d2.slides[0].elements[1], d2.slides[0]), 'foreground');
  assert.throws(() => applyBatch(d, { actor: A, ops: [{ op: 'update_element', element_id: 'a_t', props: { layer: 'middle' } }] }), /layer must be one of/);
});

test('motion plan: shape is checked', () => {
  assert.equal(sanitizeMotionPlan(null), null);
  assert.throws(() => sanitizeMotionPlan({ slides: [] }), /one entry per page/);
  assert.throws(() => sanitizeMotionPlan({ slides: [{ page: 1, beat: 'x', layers: ['sky'] }] }), /not one of/);
  assert.throws(() => sanitizeMotionPlan({ rhythm: 'frantic', slides: [{ page: 1, beat: 'x', layers: [] }] }), /rhythm/);
  const mp = sanitizeMotionPlan({ rhythm: 'calm', layers: ['background', 'subject'], slides: [{ page: 1, beat: '海面下沉', layers: ['background', 'subject'], carry: 'morph' }] });
  assert.equal(mp.slides[0].carry, 'morph');
});

test('completion gate: a whole-deck first draft needs a Motion Plan (recipe gate on)', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-mplan-'));
  const srv = await startServer({ port: 0, home, writeInfo: false });
  try {
    const c = client(srv.info, { transport: 'cli' });
    const bot = { kind: 'agent', id: 'mp-bot' };
    await c.register({ agent_id: 'mp-bot', name: 'mp-bot', capabilities: ['ppt_editing'] });
    await c.create('mp', 'mp');
    const load = async (ids) => (await c.loadRecipes(ids, bot)).recipes.map((r) => ({ id: r.id, load_token: r.load_token }));
    const job = await c.createJob('mp', { instruction: '做一份三页 PPT', scope_kind: 'deck', routing: { mode: 'manual', target_agent_id: 'mp-bot' } });
    await c.next('mp', 'mp-bot', 'mp-bot', 1);
    const recipes = await load(['base.layered-page-foundation', 'motion.mask-hole-zoom-reveal']);
    await c.designPlan('mp', { actor: bot, task: 'new_deck', job_id: job.id, recipes });
    const ops = [];
    ['p1', 'p2', 'p3'].forEach((id, i) => {
      ops.push({ op: 'add_slide', slide_id: id }, bg(id, i === 0 ? { motion: { effect: 'scale', scale: 1.06, duration: 5000 } } : {}), txt(id, [{ effect: 'rise' }, { effect: 'wipe-right' }, { effect: 'zoom' }][i]));
    });
    await c.apply('mp', { actor: bot, job_id: job.id, ops });
    const done = () => c.updateJob('mp', job.id, { agent_id: 'mp-bot', status: 'completed', message: 'done' });
    await assert.rejects(done(), (e) => e.info?.code === 'QUALITY_GATE' && e.info.issues.some((i) => i.code === 'MOTION_PLAN_MISSING'));
    // a bad plan is refused with a reason
    await assert.rejects(c.designPlan('mp', { actor: bot, task: 'new_deck', job_id: job.id, recipes, motion_plan: { slides: [] } }), /one entry per page/);
    const plan = await c.designPlan('mp', { actor: bot, task: 'new_deck', job_id: job.id, recipes, motion_plan: {
      rhythm: 'measured', layers: ['background', 'subject'],
      slides: [{ page: 1, beat: '背景缓慢推近，标题浮起', layers: ['background', 'subject'] }, { page: 2, beat: '要点自左擦出', layers: ['subject'] }, { page: 3, beat: '结论放大落定', layers: ['subject'], carry: 'transition' }],
    } });
    assert.equal(plan.motion_plan.slides.length, 3);
    await c.apply('mp', { actor: bot, plan_id: plan.plan_id, job_id: job.id, ops: [{ op: 'update_element', element_id: 'p2_t', props: { layer: 'emphasis' } }] });
    await c.recordRecipeUse('mp', { actor: bot, plan_id: plan.plan_id, recipe_id: 'base.layered-page-foundation', element_ids: ['p2_t'], note: '层次' });
    // The plan now exists, but the draft still only has placeholders and
    // the general fallback. Supply evidence for the independent visual checks.
    await assert.rejects(done(), e => e.info?.issues?.some(i=>i.code==='MOTION_RECIPE_UNUSED'));
    const file = path.resolve('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg');
    const {src} = await c.addImage('mp',{path:file, provenance:{kind:'user'}});
    await c.apply('mp',{actor:bot,job_id:job.id,ops:['p1','p2','p3'].flatMap((id,i)=>[
      {op:'add_element',slide_id:id,index:0,element:{id:id+'_visual',type:'image',src,x:0,y:0,w:1280,h:720,fit:'cover'}},
      {op:'update_element',element_id:id+'_bg',props:{opacity:.22}},
      {op:'update_element',element_id:id+'_t',props:{textRole:i?'heading':'numeral'}},
      ...(i?[]:[{op:'update_element',element_id:'p1_bg',props:{motion:[
        {effect:'scale',scale:1.06,duration:5000},{effect:'spin',angle:90,trigger:'with',duration:3000}
      ]}}]),
    ])});
    for(const [j,kind] of ['part-step','part-chevrons'].entries())await c.addComponent('mp',{actor:bot,job_id:job.id,plan_id:plan.plan_id,
      id:'pair'+j,slide_id:'p1',kind,data:{x:660+j*330,y:610},background:false});
    await c.recordRecipeUse('mp',{actor:bot,plan_id:plan.plan_id,recipe_id:'motion.mask-hole-zoom-reveal',slide_ids:['p1']});
    await c.verifyRecipeUse('mp',{actor:bot,plan_id:plan.plan_id});
    const r = await done();
    assert.equal(r.status ?? r.job?.status, 'completed');
  } finally { await srv.close(); }
});
