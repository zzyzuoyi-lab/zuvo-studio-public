import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {getDocumentProxy,extractText} from 'unpdf';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {coverStyles,coverProperties,titleLayout} from '../studio/cover-type.js';
import {outlineTitles} from '../src/export/display-type.js';
import {findChrome} from './helpers/browser.js';

const actor={kind:'human',id:'studio'};
async function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-export-'));
  const server=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await server.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});});
  const p=server.store.create({id:'demo',title:'Export'});
  const original=fs.readFileSync('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg');
  const src=p.addAsset('sky.jpg',original);
  const add=(s,e)=>({op:'add_element',slide_id:s,element:e});
  const title={id:'heading',x:50,y:90,w:850,h:249,...coverProperties('gold','气吞山河',850,249),motion:{effect:'fade',duration:780}};
  p.apply({actor,ops:[{op:'add_slide',slide_id:'s',background:{image:src}},add('s',title),
    {op:'add_slide',slide_id:'t'},add('t',{type:'image',x:0,y:0,w:1280,h:720,fit:'cover',src}),
    add('t',{id:'t1',type:'text',x:58,y:89,w:600,h:70,text:'演示文稿测试',fontSize:36,color:'FFFFFF'})]});
  return {p,c:client(server.info),original,src,server};
}
test('all cover styles keep title content and motion, with native vector shapes for delivery',async t=>{
  const {p,c}=await fixture(t);
  assert.equal(Object.keys(coverStyles).length,6);
  for(const name of Object.keys(coverStyles)){
    const item={...p.deck.slides[0].elements[0],...coverProperties(name,'山河入画',850,249)};
    const layout=titleLayout(item);
    assert.equal(layout.length,4);
    assert.ok(layout.every(g=>g.cx>0&&g.cx<850&&g.cy>0&&g.cy<249));
    const {deck,converted}=outlineTitles({theme:p.deck.theme,slides:[{elements:[item]}]});
    assert.deepEqual(converted,['heading']);
    const vector=deck.slides[0].elements[0];
    assert.equal(vector.shape,'custom');
    assert.equal(vector.fill.type,'linear');
    assert.deepEqual(vector.motion,item.motion);
    assert.equal(item.text,'山河入画');
  }
  const r=await c.export('demo',false);
  const doc=await JSZip.loadAsync(fs.readFileSync(r.file));
  const xml=await doc.file('ppt/slides/slide1.xml').async('string');
  assert.match(xml,/气吞山河/);assert.match(xml,/a:gradFill/);
  assert.equal(r.motion.native,1);
});
test('condensed cover lettering stays on one editable line with full-width fallback and is vector in PPSX',async t=>{
  const {p,c,server}=await fixture(t);
  const {type,...props}=coverProperties('silver','光速之城',752,248);
  p.apply({actor,ops:[{op:'update_element',element_id:'heading',props:{...props,w:752,h:248}}]});
  const r=await c.export('demo',false);
  const doc=await JSZip.loadAsync(fs.readFileSync(r.file));
  const xml=await doc.file('ppt/slides/slide1.xml').async('string');
  assert.match(xml,/wrap="none"/);
  assert.ok(Number(xml.match(/<a:rPr [^>]*sz="(\d+)"/)[1]) * 4 / 75 < 752);
  assert.match(xml,/光速之城/);
  const res=await fetch(server.info.url+'/api/projects/demo/powerpoint-show',{method:'POST',headers:{'x-zppt-token':server.info.token}});
  assert.equal(res.status,200);
  const show=await JSZip.loadAsync(await res.arrayBuffer());
  const cover=await show.file('ppt/slides/slide1.xml').async('string');
  assert.match(cover,/<a:custGeom>/);
  assert.match(cover,/<p:timing>/);
  assert.match(await show.file('ppt/slides/slide2.xml').async('string'),/演示文稿测试/);
});
test('background export deduplicates identical builds and invalidates modified output and source bytes',async t=>{
  const {p,c,original,src}=await fixture(t);
  const [a,b]=await Promise.all([c.export('demo'),c.export('demo')]);
  assert.equal(a.export_id,b.export_id);assert.notEqual(a.cached,b.cached);
  const z=await JSZip.loadAsync(fs.readFileSync(a.file));
  const pictures=z.file(/^ppt\/media\/.+/);
  assert.equal(pictures.length,1);
  assert.deepEqual(await pictures[0].async('nodebuffer'),original);
  fs.writeFileSync(a.file,'broken');
  const r=await c.export('demo');assert.equal(r.cached,false);
  assert.notEqual(r.export_id,b.export_id);
  assert.deepEqual(fs.readFileSync(r.file).subarray(0,2),Buffer.from('PK'));
  const replacement=fs.readFileSync('previews/showcase/m-0eeee9b3f3f5a6.jpg');
  fs.writeFileSync(p.resolveAsset(src),replacement);
  const changed=await c.export('demo');
  assert.equal(changed.cached,false);
  const media=(await JSZip.loadAsync(fs.readFileSync(changed.file))).file(/^ppt\/media\/.+/);
  assert.deepEqual(await media[0].async('nodebuffer'),replacement);
  p.apply({actor,ops:[{op:'update_element',element_id:'t1',props:{text:'已改'}}]});
  const update=await c.export('demo');assert.equal(update.cached,false);
  assert.notEqual(update.file,changed.file);
});
test('PDF uses one 16:9 page per slide, keeps selectable Chinese, excludes notes and refuses blocked copy',{skip:!findChrome(),timeout:70000},async t=>{
  const {p,c,server}=await fixture(t);
  p.deck.slides[0].notes='private speaker notes';
  const data=await c.pdf('demo');
  assert.equal(data.toString('ascii',0,5),'%PDF-');
  const pdf=await getDocumentProxy(new Uint8Array(data));
  try{
    assert.equal(pdf.numPages,2);
    const size=(await pdf.getPage(2)).getViewport({scale:1});
    assert.equal(size.width,960);assert.equal(size.height,540);
    const {text}=await extractText(pdf,{mergePages:true});
    assert.match(text.replace(/\s+/g,''),/演示文稿测试/);
    assert.doesNotMatch(text,/private speaker notes|127\.0\.0\.1/);
  }finally{await pdf.cleanup?.();await pdf.loadingTask?.destroy?.();}
  const res=await fetch(server.info.url+'/api/projects/demo/pdf?save=1',{method:'POST',headers:{'x-zppt-token':server.info.token}});
  const saved=await res.json();
  assert.ok(saved.cached);
  assert.deepEqual(data,fs.readFileSync(saved.file));
  p.apply({actor,ops:[{op:'update_element',element_id:'t1',props:{text:'金额待核实'}}]});
  await assert.rejects(c.pdf('demo'),e=>e.info.code==='DELIVERY_COPY');
});
