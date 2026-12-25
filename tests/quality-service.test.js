import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {encodePng} from '../src/components/png.js';
import {qualityService} from '../src/export/quality.js';
import {example} from '../studio/chart-model.js';
import {firstDraftIssues} from '../src/runtime/creative.js';
import {assemble} from '../studio/static-parts/sets.js';
import {newDeck,applyBatch} from '../src/runtime/deck.js';

const actor={kind:'human',id:'studio'};
const png=encodePng(64,36,()=>[80,175,205,255]);
const fonts={list:()=>[]};
async function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'quality-service-'));
  const srv=await startServer({home,port:0,writeInfo:false,recipeGate:false});
  const c=client(srv.info);
  await c.create('review','Review');
  await c.apply('review',{actor,ops:[{op:'add_slide',slide_id:'s'},
    {op:'add_element',slide_id:'s',element:{...example('column'),id:'plot'}}]});
  const service=office=>qualityService({home,workspaceFonts:fonts,port:()=>0,token:'',office,snapshot:async()=>png});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:5});});
  return {c,srv,service,p:srv.store.get('review')};
}

test('one report uses the exact export, compares fresh reference bytes, rejects stale page IDs, and clears its images',async t=>{
  const {c,service,p}=await fixture(t);
  let calls=0;
  const q=service(async (file,folder)=>{
    calls++;
    assert(fs.statSync(file).size>2000);
    const target=path.join(folder,'render.png');
    fs.writeFileSync(target,png);
    return {engine:'test',files:[target]};
  });
  const revision=p.deck.revision;
  try{
    const [r,again]=await Promise.all([q.run(p,{revision}),q.run(p,{revision})]);
    assert.equal(calls,1);assert.equal(again.id,r.id);
    assert.equal(r.pages[0].chartCount,1);
    assert.equal(r.pages[0].comparison.changedFraction,0);
    const result=await q.compare(p,r.id,'1',png);
    assert.equal(result.meanError,0);
    assert.throws(()=>q.file(p,r.id,'../','office.png'));
    await assert.rejects(q.compare(p,r.id,'1',Buffer.from('bad image')));
    const f=q.file(p,r.id,'1','diff.png');
    await c.apply('review',{actor,ops:[{op:'set_deck',props:{title:'Revision two'}}]});
    assert.throws(()=>q.file(p,r.id,'1','office.png'));
    await assert.rejects(q.run(p,{revision}),e=>e.code==='STALE_REVISION');
    await q.close();
    assert(!fs.existsSync(f));
  }finally{await q.close();}
});
test('missing Office leaves the visual review explicitly incomplete and does not discard chart results',async t=>{
  const {service,p,srv}=await fixture(t);
  const q=service(async()=>{throw Error('not installed');});
  const r=await q.run(p,{revision:p.deck.revision});
  assert.equal(r.engine,null);assert(r.error);
  assert.equal(r.pages[0].chartCount,1);
  assert(r.pages[0].issues.some(i=>i.kind==='render'));
  assert.equal(r.pages[0].comparison,undefined);
  await q.close();
  const res=await fetch(srv.info.url+'/api/projects/review/quality',{method:'POST',headers:{'x-zppt-token':srv.info.token},body:'{}'});
  assert.equal(res.status,403);
});
test('competition cover keeps editable copy and choreographs genuinely different layers when requested',()=>{
  const {elements}=assemble('mix-competition-prologue','opening',{window:true,animate:true,title:'听潮',keyword:'海岸',labels:['入海','归港','听涛']});
  for(const e of elements)if(e.type==='image')e.src='assets/'+e.src;
  const {deck}=applyBatch(newDeck(),{actor,ops:[{op:'add_slide',slide_id:'s'},
    ...elements.map(element=>({op:'add_element',slide_id:'s',element}))]});
  assert(elements.some(e=>e.role==='inscription'&&e.type==='text'&&e.text==='听潮'));
  assert(elements.some(e=>e.role==='scene'&&e.clip==='custom'));
  assert(elements.some(e=>e.role==='hem'&&e.fill.stops.length>1));
  const issue=(text)=>firstDraftIssues({deck,assetsDir:os.tmpdir(),resolveAsset:()=>null},{instruction:text},null)
    .some(x=>x.code==='COMPETITION_MOTION_VARIETY');
  assert(!issue('文旅竞赛，多种动画'));
  for(const el of deck.slides[0].elements)el.motion={effect:'wipe-left',duration:600};
  assert(issue('竞赛答辩'));
  assert(!issue('竞赛答辩，静态稿'));
  assert(!issue('竞赛答辩，只用一种动画'));
});
