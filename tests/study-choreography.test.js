import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {assemble,sets} from '../studio/static-parts/sets.js';
import {mediaLayers} from '../studio/static-parts/media.js';
import {schedule,driftOffset} from '../studio/motion.js';
import {applyBatch,newDeck,validateDeck} from '../src/runtime/deck.js';
import {demonstrates} from '../src/runtime/creative.js';
import {compositionIssues,copyIssues} from '../src/runtime/delivery.js';
import {resourceChoice,resourcesForJob} from '../src/runtime/resource-choice.js';
import {RecipeLibrary} from '../src/runtime/recipes.js';
import {exportPptx} from '../src/export/pptx.js';
import {verifyPackage} from '../src/export/verify.js';
import {inspectPackage} from '../src/export/quality-check.js';
import {parsePptx} from '../src/import/pptx.js';

const asset=src=>path.resolve('previews/showcase',path.basename(src));
const study=n=>JSON.parse(fs.readFileSync(asset('t'+n+'.json'),'utf8'));
test('all current combinations accept an animated edition without changing their static version',()=>{
  for(const key of Object.keys(sets)){
    const still=assemble(key,'part');
    const page=assemble(key,'part',{animate:true});
    assert(!still.elements.some(e=>e.motion),key);
    const effects=schedule(page).flatMap(g=>g.items);
    assert(new Set(effects.map(e=>e.effect)).size>=2,key);
    assert(effects.every(e=>e.start>=0&&e.start+e.duration<=6000),key);
    assert.deepEqual(page.members,still.members);
    assert.deepEqual(page.elements.map(({motion,...e})=>e),still.elements,key);
    for(const m of mediaLayers(page.elements))m.src='assets/'+m.src;
    const {deck}=applyBatch(newDeck(),{actor:{kind:'human',id:'studio'},ops:[
      {op:'add_slide',slide_id:'s',background:sets[key].bg},
      ...page.elements.map(element=>({op:'add_element',slide_id:'s',element}))]});
    assert.deepEqual(validateDeck(deck).issues.filter(i=>i.level!=='quality'),[],key);
  }
  const other=assemble('mix-landscape-split','edited',{title:'日照山河',animate:true});
  assert(other.elements.some(e=>e.text==='日照' && e.motion.direction==='right'));
});
test('new studies resolve to actual mechanisms, including diagonals and a return to the first state',async()=>{
  const lib=new RecipeLibrary();
  for(let n=101;n<=116;n++){
    const deck=study(n);
    const recipe=lib.index().find(r=>r.sources.includes('zuoyi-ppt@T'+n));
    assert.ok(recipe);
    const check=()=>demonstrates(recipe.id,new Set(deck.slides.map(s=>s.id)),deck.slides);
    assert.ok(check(),n+' has its own choreography');
    const bytes=await exportPptx(deck,{resolveAsset:asset});
    const result=await verifyPackage(bytes,deck,[]);
    assert.deepEqual(result.pages.flatMap(p=>p.issues),[],String(n));
    if(n===101){
      const back=(await parsePptx(bytes)).slides[0];
      const offsets=s=>schedule(s).flatMap(g=>g.items).filter(m=>m.effect==='drift').map(drift=>driftOffset(drift));
      assert.deepEqual(offsets(back),offsets(deck.slides[0]));
      deck.slides[0].elements.find(e=>e.role==='twig').motion.distance=20;
      assert(!check());
    }
    if(n===102){
      deck.slides[0].elements.find(e=>e.role==='left').motion.direction='left';
      assert(!check());
    }
    if(n===116){
      deck.slides[0].transition.kind='fade';
      assert(!check());
    }
  }
});
test('the same agent considers different page relationships without imposing an example or a previous selection',()=>{
  const deck=newDeck({title:'同一主题'});
  const resources=instruction=>resourcesForJob(deck,{first_draft:true,instruction,scope:{kind:'deck'}});
  const cases=[['四角入画，中央保持不动','t101'],['用云肩分题','t102'],['同一地标切换不同光线','t116'],
    ['两组画册对开','t109'],['占比与地图','t110'],['沿海拔逐步登高','t114']];
  for(const [text,id] of cases){
    const resource=resources(text);
    assert.equal(resource.study_id,id);
    assert(resource.options[0].when);
    assert.equal(resource.manual,false);
  }
  assert.equal(resources('静态版，云肩分题').recipe_id,null);
  assert.notEqual(resourceChoice(deck,{instruction:'移环换景',single:true}).study_id,'t116');
  assert.equal(resourceChoice(deck,{instruction:'云肩分题',recipe_id:'transition.pull-tab-nav'}).study_id,'t013');
  assert.deepEqual(deck.slides,[]);
});
test('quality audit locates production captions even on pages without charts',async()=>{
  const deck=study(102);
  const item=deck.slides[0].elements.find(e=>e.type==='text');
  item.text='摄影 甲　CC BY 2.0，画面已裁切';
  const bytes=await exportPptx(deck,{resolveAsset:asset});
  const {pages}=await inspectPackage(bytes,deck);
  assert(pages[0].issues.some(issue=>issue.kind==='copy' && issue.level==='error' && issue.message.includes(item.id)));
});
test('the scenery rule uses the asset record, respects creative illustration, and does not scan a private ledger as a caption',()=>{
  const pic={type:'image',src:'assets/image.png',x:0,y:0,w:1280,h:720,alt:'CC BY 2.0',provenance:{license:'CC BY 2.0'}};
  const deck={slides:[{id:'one',elements:[pic]}]};
  const check=(intent,kind)=>compositionIssues(deck,Object.assign(()=>true,{origin:()=>kind}),{intent}).some(i=>i.code==='PHOTO_SCENE_REQUIRED');
  assert(check('城市文旅宣传','generated'));
  assert(!check('城市文旅宣传','photo'));
  assert(!check('城市文旅宣传插画版','generated'));
  assert(!check('诗词课件','generated'));
  assert.deepEqual(copyIssues(deck),[]);
  const texts=['CC','BY 2.0'].map((text,i)=>({id:'e'+i,type:'text',x:50+i*50,y:430,w:50,h:27,text}));
  assert.equal(copyIssues({slides:[{id:'one',elements:texts}]}).length,1);
});
