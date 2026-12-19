// Task 37: Tutorial Technique Dispatch. Every agent design task must load, plan,
// apply and record at least one tutorial recipe; the server refuses otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';
import { RecipeLibrary, parseRecipe, DEFAULT_RECIPE_DIR } from '../src/runtime/recipes.js';
import { isDesignBatch } from '../src/runtime/design.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-recipes-'));
const srv = await startServer({ port: 0, home, writeInfo: false });
const c = client(srv.info);
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });

const agent = { kind: 'agent', id: 'designer' };
const other = { kind: 'agent', id: 'someone-else' };
const code = (k) => (e) => e.info?.code === k;
const BASE = 'base.layered-page-foundation';
const MOTION = 'motion.mask-hole-zoom-reveal';
const load = async (ids, who = agent) => (await c.loadRecipes(ids, who)).recipes.map((r) => ({ id: r.id, load_token: r.load_token }));
const slideOps = (sid, eid) => [
  { op: 'add_slide', slide_id: sid },
  { op: 'add_element', slide_id: sid, element: { id: eid, type: 'text', x: 80, y: 80, w: 600, h: 80, text: 'Title' } },
];

await c.create('deck1', 'Deck 1');

test('a new deck request without a design plan is refused', async () => {
  await assert.rejects(c.apply('deck1', { actor: agent, ops: slideOps('s0', 's0_t') }), (e) => e.status === 428 && e.info.code === 'DESIGN_PLAN_REQUIRED');
  await assert.rejects(c.addComponent('deck1', { actor: agent, slide_id: 's0', kind: 'statement', id: 'p0', add_slide: true, data: { text: 'x' } }), code('DESIGN_PLAN_REQUIRED'));
});

test('a plan with no recipe ids fails, also when the request is static', async () => {
  await assert.rejects(c.designPlan('deck1', { actor: agent, task: 'new_deck', recipes: [] }), code('RECIPE_REQUIRED'));
  await assert.rejects(c.designPlan('deck1', { actor: agent, task: 'new_deck', static: true, recipes: [] }), code('RECIPE_REQUIRED'));
});

test('an unknown recipe id fails, both at load and at plan time', async () => {
  await assert.rejects(c.loadRecipes(['motion.does-not-exist'], agent), code('RECIPE_UNKNOWN'));
  await assert.rejects(c.designPlan('deck1', { actor: agent, task: 'new_deck', recipes: [{ id: 'motion.does-not-exist', load_token: 'x' }] }), code('RECIPE_UNKNOWN'));
});

test('reading only the INDEX (no full body loaded) fails', async () => {
  const index = await c.recipes();
  assert.ok(index.recipes.some((r) => r.id === BASE));
  assert.ok(index.recipes.every((r) => !('body' in r) && !('load_token' in r)), 'the index carries no bodies and no tokens');
  await assert.rejects(c.designPlan('deck1', { actor: agent, task: 'new_deck', recipes: [{ id: BASE, load_token: '' }] }), code('RECIPE_NOT_LOADED'));
  // a token loaded by another agent does not count for this one
  const [theirs] = await load([BASE], other);
  await assert.rejects(c.designPlan('deck1', { actor: agent, task: 'new_deck', recipes: [theirs] }), code('RECIPE_NOT_LOADED'));
  // the load returns the whole recipe text
  const [full] = (await c.loadRecipes([BASE], agent)).recipes;
  assert.match(full.body, /## 步骤/);
});

test('planned but never applied: the plan cannot be closed', async () => {
  const plan = await c.designPlan('deck1', { actor: agent, task: 'new_slides', recipes: await load([BASE]) });
  assert.equal(plan.recipes[0].planned, true);
  assert.equal(plan.recipes[0].applied, false);
  await c.apply('deck1', { actor: agent, plan_id: plan.plan_id, ops: slideOps('s1', 's1_t') });
  await assert.rejects(c.closeDesignPlan('deck1', { actor: agent, plan_id: plan.plan_id }), (e) => e.status === 409 && e.info.code === 'RECIPE_NOT_APPLIED');
  // a use can only point at what this plan wrote
  await assert.rejects(c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: BASE, element_ids: [] }), code('INVALID'));
  await assert.rejects(c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: MOTION, element_ids: ['s1_t'] }), code('RECIPE_NOT_IN_PLAN'));
  // another agent cannot write under this plan
  await assert.rejects(c.apply('deck1', { actor: other, plan_id: plan.plan_id, ops: slideOps('s9', 's9_t') }), code('FORBIDDEN'));
});

test('applied but not verified stays marked unverified; verification flips it', async () => {
  const plan = await c.designPlan('deck1', { actor: agent, task: 'new_slides', recipes: await load([BASE, MOTION]), gaps: ['视频背景'] });
  await c.apply('deck1', { actor: agent, plan_id: plan.plan_id, ops: slideOps('s2', 's2_t') });
  await assert.rejects(c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: BASE, element_ids: ['s1_t'] }), code('RECIPE_USE_UNTOUCHED'));
  const use = await c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: MOTION, element_ids: ['s2_t'], note: 'title fade' });
  assert.equal(use.state, 'applied');
  assert.equal(use.verified, false);
  // a motion recipe with no motion on the mapped element does not verify
  let r = await c.verifyRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id });
  assert.equal(r.applications[0].state, 'unverified');
  assert.match(r.applications[0].verify.reasons.join(' '), /motion/);
  await c.apply('deck1', { actor: agent, plan_id: plan.plan_id, ops: [{ op: 'update_element', element_id: 's2_t', props: { motion: { effect: 'fade', trigger: 'with', duration: 2250, delay: 1250 } } }] });
  r = await c.verifyRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id });
  assert.equal(r.applications[0].state, 'verified');
  const receipt = await c.closeDesignPlan('deck1', { actor: agent, plan_id: plan.plan_id });
  assert.equal(receipt.status, 'closed');
  assert.deepEqual(receipt.recipes.map((x) => [x.id, x.applied, x.verified]), [[BASE, false, false], [MOTION, true, true]]);
  assert.deepEqual(receipt.unused, [BASE]);
  assert.deepEqual(receipt.gaps, ['视频背景']);
  assert.deepEqual(receipt.recipes[1].sources, ['T001@0:15-1:22']);
  // a closed plan takes no more writes
  await assert.rejects(c.apply('deck1', { actor: agent, plan_id: plan.plan_id, ops: slideOps('s3', 's3_t') }), code('PLAN_CLOSED'));
});

test('static requests skip motion checks but still need a recipe', async () => {
  const plan = await c.designPlan('deck1', { actor: agent, task: 'visual_polish', static: true, recipes: await load([MOTION]) });
  await c.apply('deck1', { actor: agent, plan_id: plan.plan_id, ops: [{ op: 'update_element', element_id: 's1_t', props: { color: '222222' } }] });
  await c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: MOTION, element_ids: ['s1_t'] });
  const r = await c.verifyRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id });
  assert.equal(r.applications[0].state, 'verified');
  await c.closeDesignPlan('deck1', { actor: agent, plan_id: plan.plan_id });
});

test('a recipe can be reused, but every task records its own use', async () => {
  const p1 = await c.designPlan('deck1', { actor: agent, task: 'redesign', recipes: await load([BASE]) });
  await c.apply('deck1', { actor: agent, plan_id: p1.plan_id, ops: [{ op: 'update_element', element_id: 's1_t', props: { x: 90 } }] });
  await assert.rejects(c.closeDesignPlan('deck1', { actor: agent, plan_id: p1.plan_id }), code('RECIPE_NOT_APPLIED'));
  await c.recordRecipeUse('deck1', { actor: agent, plan_id: p1.plan_id, recipe_id: BASE, slide_ids: ['s1'], element_ids: ['s1_t'] });
  await c.closeDesignPlan('deck1', { actor: agent, plan_id: p1.plan_id });
  const p2 = await c.designPlan('deck1', { actor: agent, task: 'redesign', recipes: await load([BASE]) });
  await c.apply('deck1', { actor: agent, plan_id: p2.plan_id, ops: [{ op: 'update_element', element_id: 's1_t', props: { x: 100 } }] });
  await assert.rejects(c.closeDesignPlan('deck1', { actor: agent, plan_id: p2.plan_id }), code('RECIPE_NOT_APPLIED'));
  const all = await c.designPlans('deck1');
  assert.ok(all.plans.filter((p) => p.recipes.some((r) => r.id === BASE)).length >= 2);
});

test('a Studio job with a plan completes only after a recorded recipe use', async () => {
  const waiting = c.next('deck1', 'designer', 'Designer', 10);
  await new Promise((r) => setTimeout(r, 100));
  await fetch(`${srv.info.url}/api/projects/deck1/jobs`, {
    method: 'POST', headers: { 'x-zppt-token': srv.token, 'content-type': 'application/json' },
    body: JSON.stringify({ instruction: '把标题做得更有层次', slide_id: 's1', element_ids: ['s1_t'] }),
  });
  const got = await waiting;
  // design change under the job without a plan: refused
  await assert.rejects(c.apply('deck1', { actor: agent, job_id: got.job.id, ops: [{ op: 'update_element', element_id: 's1_t', props: { fontSize: 44 } }] }), code('DESIGN_PLAN_REQUIRED'));
  // wording-only change: allowed without a plan
  await c.apply('deck1', { actor: agent, job_id: got.job.id, ops: [{ op: 'update_element', element_id: 's1_t', props: { text: '更短的标题' } }] });
  const plan = await c.designPlan('deck1', { actor: agent, task: 'visual_polish', job_id: got.job.id, recipes: await load([BASE]) });
  const rev = (await c.snapshot('deck1')).deck.revision;
  await c.apply('deck1', { actor: agent, job_id: got.job.id, base_revision: rev, ops: [{ op: 'update_element', element_id: 's1_t', props: { fontSize: 44 } }] });
  await assert.rejects(c.updateJob('deck1', got.job.id, { status: 'completed', agent_id: 'designer' }), code('RECIPE_NOT_APPLIED'));
  await assert.rejects(c.closeDesignPlan('deck1', { actor: agent, plan_id: plan.plan_id }), code('INVALID'));
  await c.recordRecipeUse('deck1', { actor: agent, plan_id: plan.plan_id, recipe_id: BASE, element_ids: ['s1_t'] });
  const done = await c.updateJob('deck1', got.job.id, { status: 'completed', message: 'ok', agent_id: 'designer' });
  assert.equal(done.status, 'completed');
  const { job } = await c.job('deck1', got.job.id);
  assert.equal(job.design_plan_id, plan.plan_id);
  assert.equal(job.design_receipt.recipes[0].applied, true);
});

test('humans in the Studio and undo are never gated', async () => {
  await c.apply('deck1', { actor: { kind: 'human', id: 'studio' }, ops: slideOps('h1', 'h1_t') });
  await c.undo('deck1', { kind: 'human', id: 'studio' });
});

test('what counts as a design change', () => {
  assert.equal(isDesignBatch([{ op: 'update_element', element_id: 'a', props: { text: 'x', runs: [] } }]), false);
  assert.equal(isDesignBatch([{ op: 'delete_element', element_id: 'a' }, { op: 'move_slide', slide_id: 's', index: 0 }]), false);
  assert.equal(isDesignBatch([{ op: 'set_slide', slide_id: 's', props: { notes: 'n' } }]), false);
  assert.equal(isDesignBatch([{ op: 'update_element', element_id: 'a', props: { text: 'x', color: 'FF0000' } }]), true);
  assert.equal(isDesignBatch([{ op: 'update_element', element_id: 'a', props: { motion: { effect: 'fade' } } }]), true);
  assert.equal(isDesignBatch([{ op: 'set_slide', slide_id: 's', props: { background: '000000' } }]), true);
  assert.equal(isDesignBatch([{ op: 'add_element', slide_id: 's', element: {} }]), true);
});

test('recipe library: every file parses, ids are unique, INDEX.md is in sync, sources point at the inventory', () => {
  const lib = new RecipeLibrary(DEFAULT_RECIPE_DIR);
  assert.ok(lib.has(BASE), 'the fallback recipe exists');
  const inv = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'docs/learning/ppt-tutorials/inventory.json'), 'utf8'));
  assert.equal(inv.count, 42);
  assert.equal(inv.items.at(-1).id, 'T042');
  assert.ok(lib.has('motion.ocean-video-finale'));
  assert.equal(inv.items.length, inv.count);
  const known = new Set(inv.items.map((x) => x.id));
  for (const r of lib.index()) {
    assert.ok(r.sources.length, `${r.id} has sources`);
    for (const s of r.sources) assert.ok(known.has(s.split('@')[0]) || s.startsWith('zuoyi-ppt'), `${r.id}: source ${s} is not a tutorial id`);
  }
  execFileSync(process.execPath, ['scripts/learning/build-recipe-index.mjs', '--check']);
  assert.throws(() => parseRecipe('---\nid: Bad Id\ntitle: x\n---\nbody'), /bad recipe id/);
});
