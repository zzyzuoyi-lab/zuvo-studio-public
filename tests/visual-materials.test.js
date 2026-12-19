import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { applyBatch, newDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { parsePptx } from '../src/import/pptx.js';
import { FAMILIES, TYPE_PRESETS } from '../studio/fonts.js';
import { lettering, surfaces, frostedWindow } from '../studio/materials.js';
import { pickCandidate, searchImages } from '../src/assets/images.js';
import { watermarkSignal, visibleMark, screenImage } from '../src/assets/watermark.js';
const deck = elements => applyBatch(newDeck({id:'art'}), {actor:{kind:'human',id:'test'},ops:[
  {op:'add_slide',slide_id:'s'}, ...elements.map(element=>({op:'add_element',slide_id:'s',element}))
]}).deck;
const title = {id:'title',x:60,y:120,w:540,h:100,type:'text',fontSize:54,letterSpacing:3.5,fontFace:'Ma Shan Zheng',text:'山海'};
const card = {id:'card',x:75,y:310,w:420,h:230,type:'shape'};
test('bundled typefaces have original OFL notices and pairings use declared faces',()=>{
  const fonts=FAMILIES.filter(f=>f.bundled);
  assert.equal(fonts.length,24);
  for(const f of fonts){
    const file=path.resolve('studio/typefaces',f.file);
    assert.equal(fs.readFileSync(file).readUInt32BE(),65536);
    assert.match(fs.readFileSync(path.join(path.dirname(file),'OFL.txt'),'utf8'),/SIL OPEN FONT LICENSE/i);
  }
  for (const p of TYPE_PRESETS.slice(4)) {
    const faces=Object.values(p.type).map(x=>x.face);
    assert.ok(new Set(faces).size<=3);
    assert.ok(faces.every(face=>FAMILIES.some(f=>f.face===face)));
  }
});

test('editable gradient and hollow text, extruded rounded shape and blurred photo survive PPTX round trip',async()=>{
  const photo={id:'photo',type:'image',src:'assets/sample.jpg',x:0,y:0,w:1280,h:720,fit:'cover'};
  const [blur,tint]=frostedWindow(photo,4/3,'glass');
  const data=deck([photo,blur,tint,{...card,...surfaces.prism.props},
    {...title,...lettering.bright.props},{...title,...lettering.outline.props,id:'hollow',y:390}]);
  const buf=await exportPptx(data,{resolveAsset:()=>path.resolve('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg')});
  const zip=await JSZip.loadAsync(buf);
  const xml=await zip.file('ppt/slides/slide1.xml').async('string');
  const presentation = await zip.file('ppt/presentation.xml').async('string');
  assert.ok(presentation.includes('<p:font typeface="Ma Shan Zheng"'));
  const parts=Object.keys(zip.files).filter(name=>name.endsWith('.fntdata'));
  assert.equal(parts.length,1);
  const font=await zip.file(parts[0]).async('nodebuffer');
  assert.equal(font.readUInt32LE(0),font.length);
  assert.equal(font.readUInt16LE(34),0x504c);
  assert.equal(font.readUInt32LE(4),fs.statSync('studio/typefaces/mashanzheng/MaShanZheng-Regular.ttf').size);
  assert.ok(xml.includes('<a:sp3d extrusionH="180975"'));
  assert.ok(xml.includes('<a:blur rad="133350"'));
  assert.match(xml,/<a:rPr[^>]*><a:ln [^>]*>.*?<\/a:ln><a:gradFill/);
  assert.match(xml,/<a:rPr[^>]*><a:ln [^>]*>.*?<\/a:ln><a:noFill\/>/);
  const back=await parsePptx(buf);
  const elements=back.slides[0].elements;
  const gold=elements.find(e=>e.name==='title');
  assert.equal(gold.text,'山海');
  assert.equal(gold.type,'text');
  assert.equal(gold.letterSpacing,3.5);
  assert.equal(gold.textFill.stops.length,7);
  assert.equal(gold.textOutline.width,.6);
  const hollow=elements.find(e=>e.name==='hollow');
  assert.equal(hollow.textFill,'none');
  assert.equal(hollow.textOutline.width,1.8);
  assert.ok(elements.some(e=>e.blur===14 && e.clip==='roundRect'));
  assert.ok(elements.some(e=>e.depth===19 && e.rot3d?.x===24));
});
test('text and surface validation rejects malformed effects',()=>{
  for(const props of [{textFill:'slide-bg'},{textOutline:{color:'none',width:2}},{textOutline:{width:-1,color:'ffffff'}},{textFill:{stops:[]}}])
    assert.throws(()=>deck([{...title,...props}]),e=>e.code==='INVALID_OP');
  assert.throws(()=>deck([{...card,depth:101}]),e=>e.code==='INVALID_OP');
  assert.throws(()=>frostedWindow({type:'image',src:'other',rot:20},1,'g'));
});
test('screening skips metadata and OCR hits; failed detection stays explicit',async()=>{
  assert.equal((await screenImage({buf:Buffer.alloc(0),width:2,height:2},null)).status,'unscanned');
  assert.equal((await screenImage({buf:Buffer.alloc(0),width:2,height:2},async()=> 'WWW.EXAMPLE.COM')).status,'suspected');
  assert.equal(watermarkSignal('flower.jpg'),null);
  assert.equal(visibleMark('sample www.example.cn'),'text-mark');
  assert.equal(visibleMark('小 红 书 号 123456'),'platform-mark');
  const seen=[];
  const deps={download:async url=>{seen.push(url);return{buf:url,width:1600,height:900}},
    screen:async d=>d.buf==='a'?{status:'suspected',reason:'stock-preview'}:{status:'no_text_mark_detected'}};
  const pick=await pickCandidate([{url:'watermarked.jpg'},{url:'a'},{url:'b'}],deps);
  assert.deepEqual(seen,['a','b']);
  assert.equal(pick.item.url,'b');
  assert.equal(pick.skipped.length,2);
  await assert.rejects(pickCandidate([{url:'a'}],deps),e=>e.code==='NO_SUITABLE_IMAGE');
  const data=await searchImages('nature',{source:'openverse',fetchImpl:async()=>new Response(JSON.stringify({
    results:[{title:'shutterstock preview',url:'a',license:'cc0'},{title:'nature',url:'b',license:'cc0'}]}))});
  assert.equal(data.filtered,1);assert.equal(data.results[0].url,'b');
});
