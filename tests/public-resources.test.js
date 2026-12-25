import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {newDeck,applyBatch} from '../src/runtime/deck.js';
import {resourceChoice,resourcesForJob} from '../src/runtime/resource-choice.js';
import {composeVisual} from '../src/runtime/visual-composer.js';
import {RecipeLibrary} from '../src/runtime/recipes.js';
import {resolveBrief} from '../src/runtime/motion-brief.js';
import {demonstrates} from '../src/runtime/creative.js';
import {displayWidth} from '../src/export/display-type.js';
import {bundledFaces} from '../studio/typefaces/catalog.js';
import JSZip from 'jszip';
import {exportPptx} from '../src/export/pptx.js';
import {outlineTitles} from '../src/export/display-type.js';
import {fontPart} from '../src/export/typefaces.js';

const read=file=>fs.readFileSync(file,'utf8');
const manifest=JSON.parse(read('previews/showcase/index.json'));
const publicStudies=Object.values(manifest).flat();
const gallery=new RecipeLibrary();
const actor={kind:'human',id:'studio'};
const mock={src:'assets/photo.jpg',width:2048,height:1152,detail:23,coverage:100,text_zones:[{zone:'左上',ink:'白字',clear:99}]};

test('a public distribution covers every recipe and all referenced files, without a workspace',()=>{
  assert.equal(publicStudies.length,60);
  assert.equal(new Set(publicStudies.map(s=>s.id)).size,60);
  const entries=gallery.index().filter(r=>r.category!=='base');
  assert.equal(entries.length,57);
  const slides=[];
  const root='previews/showcase/';
  const notices=read('THIRD_PARTY_NOTICES.md');
  for(const r of entries){
    const matches=[...new Set(r.sources.map(s=>/^zuoyi-ppt@T\d{3}$/.test(s)?s.split('@')[1]:s.split('@')[0]))].flatMap(k=>manifest[k]||[]);
    assert.ok(matches.length,r.id);
    for(const entry of matches){
      const bytes=fs.readFileSync(root+entry.id+'.jpg');
      assert.equal(bytes.readUInt16BE(0),0xffd8);
      const data=read(root+entry.id+'.json');
      assert.doesNotMatch(data,/\.zppt|[A-Z]:\\\\|wxid_|\.baiduyun|[?&]token=|file:\/\/|https?:\/\//i);
      const d=JSON.parse(data);
      assert.equal(d.slides.length,entry.count);
      slides.push(...d.slides);
      for(const s of d.slides){
        for(const name of [s.background?.image,...s.elements.flatMap(e=>[e.src,e.poster,e.textFill?.type==='picture'?e.textFill.src:null])].filter(Boolean)){
          assert.match(name,/^m-[a-f0-9]{14}\.(jpg|png|webp|mp4)$/);
          assert.ok(fs.statSync(root+name).size>256);
          if(!name.endsWith('webp'))assert.ok(notices.includes(name),name);
        }
      }
      if(['t001','t002','t004','t005','t006','t008','t011','t011-ridge','t015','t024','t029','t030','t033','t034','t036','t042','t042-ocean'].includes(entry.id)){
        assert.ok(demonstrates(r.id,new Set(d.slides.map(s=>s.id)),d.slides),entry.id);
      }
    }
  }
  assert.equal(slides.length,131);
});

test('every new font has a matching original license, pinned checksum and an embeddable face',()=>{
  const notices=read('THIRD_PARTY_NOTICES.md');
  const additions=bundledFaces.filter(f=>f.lite);
  assert.equal(additions.length,10);
  for(const f of additions){
    const file=path.resolve('studio/typefaces',f.file),buf=fs.readFileSync(file);
    const license=read(path.join(path.dirname(file),'OFL.txt'));
    assert.match(license,/copyright/i);
    assert.match(license,/SIL OPEN FONT LICENSE Version 1\.1/i);
    assert.ok(notices.includes(createHash('sha256').update(buf).digest('hex')),f.face);
    assert.equal(fontPart(f).readUInt32LE(4),buf.length);
    assert.ok(displayWidth(f.script==='latin'?'Ocean 01':'山海',f.face,40)>0,f.face);
  }
});

test('automatic choices change real type and movement, prefer intact glyphs and respect user control',()=>{
  const d=newDeck({id:'qa'});
  const run=(title,plan,extra={})=>{
    const p=composeVisual(d,{title,slide_id:'first',assets:[mock.src],purpose:'cover',body:'一段新的文字',...extra},[mock],plan);
    const next=applyBatch(d,{actor,ops:p.stages.flatMap(s=>s.ops)}).deck;
    assert.ok(demonstrates(p.recipe,new Set(['first']),next.slides));
    return [p.recipe,next.theme.type.heading.face,next.theme.type.body.face];
  };
  const pan='motion.cutout-window-pan',glass='motion.parallax-glass-split';
  assert.deepEqual(run('智能制造'),[glass,'WDXL Lubrifont SC','Chocolate Classical Sans']);
  assert.deepEqual(run('非遗传承'),[pan,'Ma Shan Zheng','LXGW WenKai Lite']);
  assert.equal(run('儿童课堂')[1],'LXGW Marker Gothic');
  assert.equal(run('國畫藝術')[1],'UoqMunThenKhung');
  assert.equal(run('校園生活')[1],'Huninn');
  assert.equal(run('智能制造',{recipes:[{id:pan}]})[0],pan);
  assert.equal(resourceChoice(d,{instruction:'这次只要静态版'}).recipe_id,null);
  assert.equal(resourceChoice(d,{theme:'产品',copy:'启航\n抵达\n回望'}).study_id,'t016');
  assert.equal(resourcesForJob(d,{instruction:'修改一处错字'}),undefined);
  assert.equal(resourcesForJob(d,{instruction:'做双城对比动画',scope:{kind:'deck'}}).study_id,'t041');
  assert.notEqual(resourcesForJob(d,{instruction:'做双城对比动画',scope:{kind:'slide'}}).study_id,'t041');
  d.theme.type={heading:{face:'Custom Heading',weight:400}};
  d.theme.motion_recipe=pan;
  assert.deepEqual(run('智能制造').slice(0,2),[pan,'Custom Heading']);
  assert.equal(d.revision,0);
});

test('automatic job gets cue data without copying a single asset or locking subsequent slides',()=>{
  const d=newDeck({id:'auto'});
  const library={recipes:gallery.index().map(r=>({...r,tutorials:r.sources,studies:manifest[r.sources[0]?.split('@')[0]]||[]}))};
  const pack={file:n=>path.resolve('previews/showcase',n)};
  const ref=resolveBrief({theme:'先进制造',copy:'协作机器人'},library,pack,d);
  assert.equal(ref.suggestion.study_id,'t006');
  assert.equal(ref.recipe_id,undefined);
  assert.ok(ref.frames[0].cues.some(c=>c.effect==='move'));
  assert.doesNotMatch(JSON.stringify(ref.frames),/m-[a-z0-9]{14}|江山如画|\.jpg/);
  const manual=resolveBrief({theme:'先进制造',recipe_id:'motion.cutout-window-pan',study_id:'t011-ridge'},library,pack,d);
  const choice=resourcesForJob(d,{animation_brief:manual,instruction:'设计封面'});
  assert.equal(choice.study_id,'t011-ridge');assert.equal(choice.recipe_id,manual.recipe_id);
  assert.ok(choice.manual);
  assert.equal(d.theme.motion_recipe,undefined);
});

test('an automatic condensed heading fits a substituted Office face and retains its native title path',async()=>{
  const label='未来航运科技';
  const heading={id:'h',type:'text',x:70,y:88,w:636,h:137,fontSize:108,color:'FFFDF6',
    text:label,textRole:'heading',padding:0,letterSpacing:4,motion:{effect:'fade',duration:560}};
  const d=applyBatch(newDeck({id:'test'}),{actor,ops:[
    {op:'set_deck',props:{theme:{type:{heading:{face:'WDXL Lubrifont SC',weight:400}}}}},
    {op:'add_slide',slide_id:'s'},{op:'add_element',slide_id:'s',element:heading}
  ]}).deck;
  const xml=await (await JSZip.loadAsync(await exportPptx(d))).file('ppt/slides/slide1.xml').async('string');
  assert.match(xml,/未来航运科技/);
  assert.match(xml,/wrap="none"/);
  const points=Number(xml.match(/<a:rPr [^>]*sz="(\d+)"/)[1])/100;
  assert.ok(points/.75*label.length+4*(label.length-1)<636);
  const out=outlineTitles(d);
  assert.deepEqual(out.converted,['h']);
  assert.equal(out.deck.slides[0].elements[0].shape,'custom');
  assert.equal(out.deck.slides[0].elements[0].motion.effect,'fade');
  assert.equal(d.slides[0].elements[0].text,label);
});
