// 设计库 → 动画 (task book §7.1, user feedback 2026-12-11): the tutorial animations are what a
// person chooses; one is the deck's default (theme.motion_recipe) and agent plans must use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-motion-default-'));
const srv = await startServer({ port: 0, home, writeInfo: false });
const c = client(srv.info);
test.after(async () => { await srv.close(); fs.rmSync(home, { recursive: true, force: true }); });
const human = { kind: 'human', id: 'studio' };
const agent = { kind: 'agent', id: 'designer' };
const code = (k) => (e) => e.info?.code === k;
const load = async (ids) => (await c.loadRecipes(ids, agent)).recipes.map((r) => ({ id: r.id, load_token: r.load_token }));
const BASE = 'base.layered-page-foundation', MASK = 'motion.mask-hole-zoom-reveal', TAB = 'transition.pull-tab-nav';

test('theme.motion_recipe: set by the user, checked, undone back to unset', async () => {
  await c.create('m1', 'm1');
  await assert.rejects(c.apply('m1', { actor: human, ops: [{ op: 'set_deck', props: { theme: { motion_recipe: 'not a recipe' } } }] }), code('INVALID_OP'));
  await c.apply('m1', { actor: human, ops: [{ op: 'set_deck', props: { theme: { motion_recipe: MASK } } }] });
  assert.equal((await c.snapshot('m1')).deck.theme.motion_recipe, MASK);
  await c.undo('m1', human);
  assert.equal('motion_recipe' in (await c.snapshot('m1')).deck.theme, false);
});

test('plans: the user-chosen animation must be in the plan; a new deck needs one motion recipe', async () => {
  await c.create('m2', 'm2');
  // no choice yet: a new deck with only the base recipe is refused, unless static
  await assert.rejects(c.designPlan('m2', { actor: agent, task: 'new_deck', recipes: await load([BASE]) }), code('MOTION_RECIPE_MISSING'));
  await c.designPlan('m2', { actor: agent, task: 'new_deck', static: true, recipes: await load([BASE]) });
  await c.designPlan('m2', { actor: agent, task: 'new_deck', recipes: await load([BASE, TAB]) });
  // the user picks one: plans that make or restyle pages must carry it
  await c.apply('m2', { actor: human, ops: [{ op: 'set_deck', props: { theme: { motion_recipe: MASK } } }] });
  await assert.rejects(c.designPlan('m2', { actor: agent, task: 'new_slides', recipes: await load([BASE, TAB]) }), (e) => e.info?.code === 'MOTION_RECIPE_MISSING' && e.message.includes(MASK));
  await c.designPlan('m2', { actor: agent, task: 'new_slides', recipes: await load([BASE, MASK]) });
  // tasks that do not restyle pages are not affected
  await c.designPlan('m2', { actor: agent, task: 'post_import_edit', recipes: await load([BASE]) });
});

test('GET /motion-library lists every tutorial technique (no base) with its tutorials', async () => {
  const r = await (await fetch(`${srv.info.url}/api/motion-library`, { headers: { 'x-zppt-token': srv.info.token } })).json();
  assert.ok(r.recipes.length >= 40, `${r.recipes.length} techniques`);
  assert.ok(r.recipes.every((x) => x.category !== 'base'));
  const mask = r.recipes.find((x) => x.id === MASK);
  assert.deepEqual(mask.tutorials, ['T001']);
  // a fresh home gets the shipped preview pack: every technique plays, from hidden projects
  assert.equal(r.previews, r.recipes.length, `${r.previews}/${r.recipes.length} previews`);
  assert.deepEqual({ ...mask.preview }, { project: 'tut-preview-b1', slide: 1, to: 1, tutorial: 'T001' });
  const stage = r.recipes.find(item => item.id === 'transition.stand-up-stage');
  assert.deepEqual(stage.preview,{project:'tut-preview-b6',slide:4,to:7,tutorial:'T041'});
  const finale = r.recipes.find(item => item.id === 'motion.ocean-video-finale');
  assert.deepEqual(finale.preview,{project:'tut-preview-b7',slide:1,to:4,tutorial:'T042'});
  const study=(await c.snapshot(finale.preview.project)).deck;
  assert.equal(study.slides.length,4);
  assert.ok(study.slides.every(s=>s.elements[0].type==='video' && s.elements[0].src.endsWith('.mp4')));
  const listed = (await c.projects()).projects.map((p) => p.id);
  assert.ok(!listed.some((id) => id.startsWith('tut-preview-')), 'preview decks stay out of the project list');
  const deck = (await c.snapshot('tut-preview-b4')).deck;
  assert.ok(deck.slides.every((s) => s.elements.every((e) => e.type !== 'video')), 'videos ship as poster frames');
  const asset = deck.slides.flatMap((s) => s.elements).find((e) => e.type === 'image').src;
  const img = await fetch(`${srv.info.url}/api/projects/tut-preview-b4/${asset}`, { headers: { 'x-zppt-token': srv.info.token } });
  assert.equal(img.status, 200);
  // a second open reuses the installed decks (same pack version)
  const again = await (await fetch(`${srv.info.url}/api/motion-library`, { headers: { 'x-zppt-token': srv.info.token } })).json();
  assert.equal(again.previews, r.previews);
});

test('provenance is accepted on any element (facts on text, charts, tables), and never drawn', async () => {
  await c.create('m3', 'm3');
  const prov = { kind: 'data', source: 'NOAA Ocean Service', claims: ['photic zone ≈ 200 m'] };
  await c.apply('m3', { actor: human, ops: [{ op: 'add_slide', slide_id: 's1' },
    { op: 'add_element', slide_id: 's1', element: { id: 't1', type: 'text', x: 80, y: 80, w: 600, h: 80, text: '200 m', provenance: prov } },
    { op: 'add_element', slide_id: 's1', element: { id: 'c1', type: 'chart', x: 80, y: 200, w: 600, h: 300, chartType: 'bar', categories: ['a'], series: [{ name: 'n', values: [1] }], provenance: prov } }] });
  const d = (await c.snapshot('m3')).deck;
  assert.deepEqual(d.slides[0].elements.find((e) => e.id === 't1').provenance.claims, prov.claims);
  await assert.rejects(c.apply('m3', { actor: human, ops: [{ op: 'update_element', element_id: 't1', props: { provenance: { colour: 'x' } } }] }), code('INVALID_OP'));
});

test('only the presenter may be framed, and only by the Studio itself', async () => {
  const csp = async (p) => (await fetch(`${srv.info.url}${p}`)).headers.get('content-security-policy');
  assert.match(await csp('/present?project=x&preview=1'), /frame-ancestors 'self'/);
  assert.match(await csp('/'), /frame-ancestors 'none'/);
});
