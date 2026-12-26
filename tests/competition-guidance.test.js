import test from 'node:test';
import assert from 'node:assert/strict';
import { creativeBrief, competitionFocus } from '../src/runtime/creative.js';
import { resourceChoice, resourcesForJob } from '../src/runtime/resource-choice.js';
import { authoringGuidance } from '../studio/agent-guidance.js';
import { designContract } from '../src/runtime/delivery.js';
import { newDeck } from '../src/runtime/deck.js';

const deck = newDeck({ id:'contest-check' });

test('pitch guidance chooses evidence from the project, not a previous theme', () => {
  const samples = [
    ['国赛 · 储能设备', '工况'],
    ['双创 · 农户水果种植', '净收益'],
    ['创新创业 · 无障碍博物馆', '器物'],
    ['社区养老路演，缺材料', '独立人数'],
    ['Software startup pitch', '正确率'],
  ];
  const results = samples.map(([instruction, evidence]) => {
    const job = { instruction, first_draft:true, scope:{kind:'deck'} };
    const hints = resourcesForJob(deck, job);
    assert.ok(hints.competition.includes(evidence));
    assert.ok(creativeBrief(job).competition.includes(hints.competition));
    assert.doesNotMatch(hints.competition, /听形|国赛精排|瓷蓝|金色|mix-/);
    return hints;
  });
  assert.equal(new Set(results.map(r=>r.competition)).size, samples.length);
  assert.ok(new Set(results.map(r=>r.style)).size > 1);
  assert.doesNotMatch(results[3].competition, /整机/);
  assert.match(results[2].competition,/现场/);
  assert.ok(designContract.includes(authoringGuidance));
  assert.match(authoringGuidance,/每个项目重新选择/);
});

test('competition advice is conditional and respects the live brief and choices', () => {
  for (const instruction of ['旅行摄影', '普通文旅宣传', '课程论文答辩','不要套用竞赛风格，设计展览手册']) {
    assert.equal(creativeBrief({instruction}).competition,undefined);
    assert.equal(resourceChoice(deck,{instruction}).competition,undefined);
  }
  const instruction = '国赛静态稿，只用一种字体，不要图片';
  const b=creativeBrief({instruction});
  assert.match(b.competition,/纯文字/);
  assert.match(b.competition,/保留静态/);
  assert.match(b.typography,/指定字体/);
  assert.equal(resourceChoice(deck,{instruction}).recipe_id,null);
  const r=resourceChoice(deck,{instruction:'非遗国赛封面',style:'editorial',recipe_id:'motion.proof-index'});
  assert.equal(r.style,'editorial');
  assert.equal(r.recipe_id,'motion.proof-index');
  assert.match(competitionFocus('整理页面','农业创新创业'),/地块/);
  const v=creativeBrief({instruction:'设计路演稿', messages:[{role:'user',acknowledged:true,text:'改成农业项目'}]});
  assert.match(v.competition,/收购/);
  assert.match(v.competition,/SVG/);
  assert.match(v.competition,/复算/);
  assert.match(v.competition,/原生可编辑对象/);
});