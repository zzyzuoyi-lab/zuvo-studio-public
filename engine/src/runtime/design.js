// Tutorial Technique Dispatch (Task 37): every agent design task must plan, apply
// and record at least one tutorial recipe. The rules live here, in the server, so
// a client cannot skip them by not reading the Skill.
//
//   loaded    the agent fetched the full recipe body (load_token from zppt_load_recipes)
//   planned   a design plan names the recipe (zppt_design_plan)
//   applied   the agent mapped the recipe to slides/elements it changed under the plan
//   verified  the server re-checked those elements (exist, no hard layout errors, motion
//             present for motion recipes unless the plan is static)
//
// Agent writes that change design (anything other than plain text, deletes or
// reordering) are refused with DESIGN_PLAN_REQUIRED unless they carry a plan_id, or a
// job_id whose job has a plan. Humans in the Studio are never gated.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { briefFor,demonstrates } from './creative.js';
import { componentPolicy,stageRule } from './component-evidence.js';
import { RuntimeError, findElement, findSlide, validateDeck, LAYERS } from './deck.js';

export const DESIGN_TASKS = ['new_deck', 'new_slides', 'redesign', 'visual_polish', 'motion_polish', 'post_import_edit'];
const CONTENT_PROPS = new Set(['text', 'runs', 'notes', 'title', 'alt', 'name', 'locked']);
const MAX_TOUCHED = 5000;

/** Does this batch change design (layout, look or motion), as opposed to wording only? */
export function isDesignBatch(ops = []) {
  for (const o of ops) {
    switch (o?.op) {
      case 'delete_element': case 'delete_slide': case 'move_slide': break;
      case 'update_element': case 'set_slide':
        if (Object.keys(o.props || {}).some((k) => !CONTENT_PROPS.has(k)) || o.z !== undefined) return true;
        break;
      case 'set_deck': if (o.props && 'theme' in o.props) return true; break;
      default: return true; // add_slide, add_element and anything new
    }
  }
  return false;
}

// Motion Plan (APP-019, task book §9): how the deck moves, decided before building it.
//   rhythm   calm | measured | lively
//   layers   which depths move: background, structure, subject, foreground, emphasis
//   slides   [{page|slide_id, beat, layers, carry: morph|transition|none, trigger: auto|click}]
const RHYTHMS = ['calm', 'measured', 'lively'];
const CARRY = ['morph', 'transition', 'none'];
export function sanitizeMotionPlan(mp) {
  if (mp == null) return null;
  if (typeof mp !== 'object' || Array.isArray(mp)) throw new RuntimeError('INVALID', 'motion_plan must be an object {rhythm, layers, slides}');
  const layers = (v, where) => {
    const arr = Array.isArray(v) ? v : [];
    for (const l of arr) if (!LAYERS.includes(l)) throw new RuntimeError('INVALID', `${where}: layer "${l}" is not one of ${LAYERS.join('|')}`);
    return [...new Set(arr)];
  };
  if (mp.rhythm !== undefined && !RHYTHMS.includes(mp.rhythm)) throw new RuntimeError('INVALID', `motion_plan.rhythm must be ${RHYTHMS.join('|')}`);
  const slides = (Array.isArray(mp.slides) ? mp.slides : []).slice(0, 300).map((x, i) => {
    if (!x || typeof x !== 'object') throw new RuntimeError('INVALID', `motion_plan.slides[${i}] must be an object`);
    if (x.carry !== undefined && !CARRY.includes(x.carry)) throw new RuntimeError('INVALID', `motion_plan.slides[${i}].carry must be ${CARRY.join('|')}`);
    return {
      ...(x.slide_id ? { slide_id: String(x.slide_id).slice(0, 64) } : {}), ...(Number.isInteger(x.page) ? { page: x.page } : {}),
      beat: String(x.beat || '').slice(0, 300), layers: layers(x.layers, `motion_plan.slides[${i}]`), carry: x.carry || 'none',
      ...(x.trigger === 'click' || x.trigger === 'auto' ? { trigger: x.trigger } : {}),
    };
  });
  if (!slides.length) throw new RuntimeError('INVALID', 'motion_plan.slides needs one entry per page: what moves, on which layers, and how it hands over');
  return { rhythm: mp.rhythm || 'measured', layers: layers(mp.layers, 'motion_plan.layers'), total_seconds: Number.isFinite(mp.total_seconds) ? Math.max(0, Math.min(3600, mp.total_seconds)) : null, slides };
}

// A community recipe is executable only through an explicitly reviewed
// template. A plain recordUse request cannot claim an arbitrary edit as a
// template application. Hash the native output including its shape bindings.
function templateResult(deck,slideIds,elementIds) {
  const ids=new Set(elementIds);
  const data=slideIds.map(id=>{
    const s=findSlide(deck,id);
    if(!s)return null;
    return [s.id,s.background,s.transition,s.elements.filter(e=>ids.has(e.id)).map(({rev,...e})=>e)];
  });
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

export class DesignPlans {
  constructor(dir, library) {
    this.file = path.join(dir, 'design-plans.json');
    this.library = library;
    this.plans = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : [];
  }
  _save() { const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.plans, null, 1)); fs.renameSync(tmp, this.file); }
  get(id) { return this.plans.find((p) => p.id === id) || null; }

  create({ agent_id, task, brief, job_id = null, static: isStatic = false, recipes, pages = [], gaps = [], intent = '', motion_plan = null }, { job } = {}) {
    if (!agent_id) throw new RuntimeError('INVALID', 'design plans are made by an agent (agent_id missing)');
    if (!DESIGN_TASKS.includes(task)) throw new RuntimeError('INVALID', `task must be one of ${DESIGN_TASKS.join(', ')}`);
    if (!Array.isArray(recipes) || !recipes.length) {
      throw new RuntimeError('RECIPE_REQUIRED', 'a design plan needs at least one tutorial recipe (tutorial_recipe_ids). Read the tutorial-techniques INDEX, pick one or more recipes and load them with zppt_load_recipes. If nothing matches, use base.layered-page-foundation and list the missing technique in gaps.');
    }
    const seen = new Set();
    const out = [];
    for (const r of recipes) {
      const id = typeof r === 'string' ? r : r?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const rec = this.library.get(id);
      if (!rec) throw new RuntimeError('RECIPE_UNKNOWN', `recipe ${id} does not exist`);
      if (!this.library.checkToken(id, agent_id, r?.load_token)) {
        throw new RuntimeError('RECIPE_NOT_LOADED', `recipe ${id} was not loaded: call zppt_load_recipes and pass its load_token. Reading the INDEX summary is not loading the recipe.`);
      }
      out.push({ id, hash: rec.hash, sources: rec.sources || [], category: rec.category, title: rec.title });
    }
    const plan = {
      id: 'dp_' + crypto.randomBytes(5).toString('hex'),
      created_at: new Date().toISOString(),
      agent_id, task, job_id: job?.id || job_id || null, static: !!isStatic, intent: String(intent || '').slice(0, 2000),
      ...(brief&&!job&&task==='new_deck'?{brief}:{}),
      ...(task==='new_deck'?{componentIntent:job?briefFor(job).slice(0,2000):
        [brief?.purpose,brief?.media,intent].filter(Boolean).join('\n').slice(0,2000)}:{}),
      recipes: out,
      pages: Array.isArray(pages) ? pages.slice(0, 200) : [],
      gaps: (Array.isArray(gaps) ? gaps : []).map((g) => String(g).slice(0, 500)).slice(0, 50),
      motion_plan: isStatic ? null : sanitizeMotionPlan(motion_plan),
      touched: { slides: [], elements: [] },
      revisions: [],
      applications: [],
      status: 'open',
    };
    this.plans.push(plan);
    this._save();
    return plan;
  }

  /** Called by Project.apply before an agent batch: returns the plan the batch writes under. */
  gate(batch, job) {
    const agentId = batch.actor?.id;
    const planId = batch.plan_id || job?.design_plan_id || null;
    if (!planId) {
      throw new RuntimeError('DESIGN_PLAN_REQUIRED', 'agent design changes need a design plan with at least one loaded tutorial recipe: zppt_load_recipes → zppt_design_plan → pass plan_id (or a job_id that has one). Plain text, deletes and reordering are exempt.');
    }
    const plan = this.get(planId);
    if (!plan) throw new RuntimeError('NOT_FOUND', `design plan ${planId} not found`);
    if (plan.agent_id !== agentId) throw new RuntimeError('FORBIDDEN', `design plan ${planId} belongs to ${plan.agent_id}`);
    if (plan.status !== 'open') throw new RuntimeError('PLAN_CLOSED', `design plan ${planId} is ${plan.status}; make a new plan for new design work`);
    return plan;
  }
  touch(plan, res) {
    // Record only slides added through this plan. Existing and manually
    // authored slides must never acquire a new default color requirement.
    const created=plan.task==='new_deck' ? new Set(plan.created_slides) : null;
    const s = new Set(plan.touched.slides), e = new Set(plan.touched.elements);
    for (const ev of res.events) {
      if (ev.op==='add_slide')created?.add(ev.slide_id);
      if (ev.op==='delete_slide')created?.delete(ev.slide_id);
      if (ev.slide_id) s.add(ev.slide_id);
      if (ev.element_id) e.add(ev.element_id);
      if (ev.element?.id) e.add(ev.element.id);
    }
    if(created)plan.created_slides=[...created];
    plan.touched = { slides: [...s].slice(-MAX_TOUCHED), elements: [...e].slice(-MAX_TOUCHED) };
    plan.revisions.push(res.revision);
    this.invalidate(res, true);
  }

  // Human edits, undo and edits under another plan can change the same page.
  // Closed receipts are historical records, never invalidate or rewrite them.
  invalidate(res, save = false) {
    const changed = new Set(res.events.map(e => e.slide_id).filter(Boolean));
    const changedIds = new Set(res.events.map(e => e.element_id).filter(Boolean));
    const theme = res.events.some(e => e.op === 'set_deck');
    for (const plan of this.plans) {
      if (plan.status !== 'open') continue;
      for (const app of plan.applications) {
        if (!app.verify || !(theme || app.slide_ids.some(id => changed.has(id)) ||
              app.element_ids.some(id => {
                const hit = findElement(res.deck, id);
                return changedIds.has(id) || !hit || changed.has(hit.slide.id);
              }))) continue;
        app.verified = false;
        app.state = 'applied';
        delete app.verify;
        save = true;
      }
    }
    if (save) this._save();
  }

  recordUse(deck, { plan_id, recipe_id, slide_ids = [], element_ids = [], note = '', agent_id }, replayedTemplate = null) {
    const plan = this._open(plan_id, agent_id);
    if (!plan.recipes.some((r) => r.id === recipe_id)) throw new RuntimeError('RECIPE_NOT_IN_PLAN', `recipe ${recipe_id} is not in plan ${plan.id}; add it with a new plan if you used it`);
    const templateId = this.library.get(recipe_id)?.template_id;
    if (recipe_id.startsWith('community.') && (!templateId || templateId !== replayedTemplate)) {
      throw new RuntimeError('RECIPE_NOT_APPLIED', '先使用已安装的结构模板，不能手动声明已应用。');
    }
    const slides = [...new Set(slide_ids)], els = [...new Set(element_ids)];
    if (!slides.length && !els.length) throw new RuntimeError('INVALID', 'name the slides and/or elements where the recipe was applied');
    for (const s of slides) if (!findSlide(deck, s)) throw new RuntimeError('NOT_FOUND', `slide ${s} not found`);
    for (const id of els) if (!findElement(deck, id)) throw new RuntimeError('NOT_FOUND', `element ${id} not found`);
    const ts = new Set(plan.touched.slides), te = new Set(plan.touched.elements);
    const touched = els.some((id) => te.has(id)) || slides.some((s) => ts.has(s));
    if (!touched) throw new RuntimeError('RECIPE_USE_UNTOUCHED', `none of these slides/elements was changed under plan ${plan.id}; a recipe counts as applied only where this plan actually wrote`);
    const app = { recipe_id, slide_ids: slides, element_ids: els, note: String(note).slice(0, 1000), state: 'applied', verified: false, at: new Date().toISOString() };
    if (templateId) {
      app.template_id=templateId;
      app.binding=templateResult(deck,slides,els);
    }
    plan.applications.push(app);
    this._save();
    return app;
  }

  verify(deck, { plan_id, agent_id }, { assetExists, layout, persist = true } = {}) {
    const original = this.owned(plan_id, agent_id);
    const readOnly = !persist || original.status === 'closed';
    const plan = readOnly ? structuredClone(original) : original;
    const issues = (layout ?? validateDeck(deck, { assetExists }).issues).filter((i) => i.level === 'error');
    for (const app of plan.applications) {
      const reasons = [];
      if (app.recipe_id.startsWith('community.') && (!app.template_id
        || this.library.get(app.recipe_id)?.template_id!==app.template_id
        || templateResult(deck,app.slide_ids,app.element_ids)!==app.binding)) {
        reasons.push('模板版本、对象层级或参数已改变，需重新应用并检验。');
      }
      const gone = app.slide_ids.filter((id) => !findSlide(deck, id));
      if (gone.length) reasons.push(`slides gone: ${gone.join(', ')}`);
      const missing = app.element_ids.filter((id) => !findElement(deck, id));
      if (missing.length) reasons.push(`elements gone: ${missing.join(', ')}`);
      const slides = new Set([...app.slide_ids, ...app.element_ids.map((id) => findElement(deck, id)?.slide.id).filter(Boolean)]);
      const errs = issues.filter((i) => slides.has(i.slide_id));
      if (errs.length) reasons.push(`${errs.length} layout error(s): ${errs.slice(0, 3).map((i) => i.code).join(', ')}`);
      const rec = plan.recipes.find((r) => r.id === app.recipe_id);
      if (rec?.category === 'motion' && !plan.static) {
        const animated = app.element_ids.some((id) => findElement(deck, id)?.element.motion) || [...slides].some((s) => findSlide(deck, s)?.elements.some((e) => e.motion) || findSlide(deck, s)?.transition);
        if (!animated) reasons.push('motion recipe but no motion or transition on the mapped slides/elements');
      }
      if (((plan.job_id && plan.task === 'new_deck' && !plan.static) || (!plan.static && ['motion.corner-converge','motion.cloud-shoulder','transition.lens-rail'].includes(rec?.id)) || rec?.id === 'motion.ocean-video-finale' ||
           (!plan.static && (plan.job_id || deck.theme?.motion_recipe===rec?.id) && ['transition.tab-list-expand-morph','transition.pull-tab-nav','transition.pill-strips-photo-nav','transition.stand-up-stage','transition.prism-carousel-3d'].includes(rec?.id))) &&
          ['motion','transition','interaction','effect'].includes(rec?.category) &&
          !demonstrates(rec.id, slides, deck.slides)) {
        reasons.push('实际对象与所选动画不符。检查跨页对象配对、位置、方向和时序，侧栏须在左侧成列且主画面同步切换，立体转场须有主图透视变化。');
      }
      app.verified = !reasons.length;
      app.state = app.verified ? 'verified' : 'unverified';
      app.verify = { at: new Date().toISOString(), revision: deck.revision, reasons };
    }
    if (!readOnly) this._save();
    return { ...this.receipt(plan), verified_revision: deck.revision, ...(readOnly ? { read_only: true } : {}) };
  }

  /** Closing needs at least one applied recipe. Unverified uses are allowed but stay marked. */
  close(plan_id, agent_id) {
    const plan = this._open(plan_id, agent_id);
    if (!plan.applications.length) throw new RuntimeError('RECIPE_NOT_APPLIED', `plan ${plan.id} has no applied recipe: record where a recipe was used (zppt_record_recipe_use) before finishing. If a planned recipe did not fit, pick another one; zero recipes is never allowed.`);
    plan.status = 'closed';
    plan.closed_at = new Date().toISOString();
    this._save();
    return this.receipt(plan);
  }

  receipt(plan) {
    return {
      stage_rule:stageRule,
      ...(plan.task==='new_deck'?{component_policy:componentPolicy(plan.componentIntent??plan.intent)}:{}),
      ...(plan.brief?{brief:plan.brief}:{}),
      plan_id: plan.id, task: plan.task, job_id: plan.job_id, static: plan.static, status: plan.status, motion_plan: plan.motion_plan || null,
      recipes: plan.recipes.map((r) => ({
        id: r.id, title: r.title, sources: r.sources,
        loaded: true, planned: true,
        applied: plan.applications.some((a) => a.recipe_id === r.id),
        verified: plan.applications.some((a) => a.recipe_id === r.id && a.verified),
      })),
      components:(plan.components||[]).map(({kind,group,slide_id})=>({kind,group,slide_id})),
      applications: plan.applications,
      unused: plan.recipes.filter((r) => !plan.applications.some((a) => a.recipe_id === r.id)).map((r) => r.id),
      gaps: plan.gaps,
      revisions: plan.revisions,
    };
  }
  owned(plan_id, agent_id) {
    const plan = this.get(plan_id);
    if (!plan) throw new RuntimeError('NOT_FOUND', `design plan ${plan_id} not found`);
    if (!agent_id || plan.agent_id !== agent_id) throw new RuntimeError('FORBIDDEN', `design plan ${plan_id} belongs to ${plan.agent_id}`);
    return plan;
  }
  _open(plan_id, agent_id) {
    const plan = this.owned(plan_id, agent_id);
    if (plan.status !== 'open') throw new RuntimeError('PLAN_CLOSED', `design plan ${plan_id} is ${plan.status}`);
    return plan;
  }
}
