import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Store} from '../src/runtime/store.js';
const dir=process.argv[2],store=new Store(fs.mkdtempSync(path.join(os.tmpdir(),'z17-readback-')));
const buf=fs.readFileSync(path.join(dir,'office-edit.pptx'));
const result=await store.importPptx(buf,{id:'roundtrip',filename:'office-edit.pptx',companion:null});
const deck=store.get('roundtrip').deck;
const summary={pages:deck.slides.length,editableText:deck.slides.flatMap(s=>s.elements).filter(e=>e.type==='text').length,
  title:deck.slides[0].elements.find(e=>e.text==='云端来信')?.text,objects:deck.slides.map(s=>s.elements.length),
  images:deck.slides.flatMap(s=>s.elements).filter(e=>e.type==='image').length,
  effects:deck.slides.map(s=>s.elements.reduce((n,e)=>n+[e.motion||[]].flat().length,0)),
  morph:deck.slides.at(-1).transition,paired:deck.slides.at(-1).elements.filter(e=>e.morph&&deck.slides[1].elements.some(f=>f.morph===e.morph)).length};
console.log(JSON.stringify(summary));
fs.writeFileSync(path.join(dir,'roundtrip.json'),JSON.stringify(summary,null,2));
assert.equal(summary.pages,3);
assert.equal(summary.title,'云端来信');
assert.deepEqual(summary.effects,[0,4,4]);
assert.equal(summary.morph?.kind,'morph');
assert.equal(summary.images,3);
