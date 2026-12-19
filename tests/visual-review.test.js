import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import {visualFootprint,compositionIssues} from '../src/runtime/delivery.js';
import {imageProfile,textContrast,directionReview} from '../studio/visual-review.js';
import {displayWidth,outlineTitles} from '../src/export/display-type.js';
import {newDeck,validateDeck} from '../src/runtime/deck.js';
import {TYPE_PRESETS} from '../studio/fonts.js';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {findChrome,launchBrowser} from './helpers/browser.js';

const theme={...newDeck({id:'x'}).theme,type:TYPE_PRESETS.find(p=>p.id==='industrial').type};
const frame={x:0,y:0,w:1280,h:720};
const heading={type:'text',textRole:'heading',text:'向山而行',id:'h',x:50,y:130,w:720,h:135,fontSize:80,color:'FFFFFF',
  motion:{effect:'wipe-right',duration:850}};
const photo={...frame,id:'photo',type:'image',fit:'cover',src:'assets/test.jpg'};
const make=elements=>({id:'main',elements});
test('texture, clear text regions and foreground/background contrast are measured independently',()=>{
  const data=new Uint8ClampedArray(48*27*4).fill(255);
  const pix={data,width:48,height:27};
  assert.equal(imageProfile(pix).flat,true);
  assert.equal(textContrast(pix,[frame],'FFFFFF'),1);
  assert.equal(textContrast(pix,[frame],'000000'),21);
  for(let i=0;i<data.length;i+=4){
    if((i/4)%48<24)data[i]=data[i+1]=data[i+2]=10;
  }
  const p=imageProfile(pix);
  assert.equal(p.flat,false);assert.equal(p.coverage,100);
  assert.ok(p.text_zones.some(z=>z.ink==='白字' && z.zone.startsWith('左')));
  assert.ok(textContrast(pix,[{...frame,w:636}],'FFFFFF')>18);
  for(let i=3;i<data.length;i+=4)data[i]=0;
  assert.equal(imageProfile(pix).coverage,0);
  assert.deepEqual(imageProfile(pix).text_zones,[]);
});

test('vignettes retain the photograph but a nearly opaque slab cannot exploit one transparent stop',()=>{
  const mask=stops=>make([photo,{type:'shape',shape:'rect',...frame,fill:{type:'linear',angle:0,stops:stops.map(([pos,opacity])=>({pos,opacity,color:'090C12'}))}}]);
  const good=mask([[0,.72],[.58,.43],[1,.01]]);
  assert.deepEqual(compositionIssues({theme,slides:[good]}),[]);
  const bad=mask([[0,1],[.86,.98],[1,0]]);
  assert.ok(visualFootprint(bad).slab);
  assert.ok(compositionIssues({theme,slides:[bad]}).some(i=>i.code==='DARK_SOLID_CANVAS'));
  assert.ok(visualFootprint(make([{...photo,fit:undefined}]),theme,()=>({aspect:.4})).share<.27);
});

test('art direction separates typography errors, minor decoration, composition repeats and motion overscan',()=>{
  const bad={...heading,textRole:'body',fontFace:'Smiley Sans Oblique',motion:undefined};
  const corner={type:'shape',id:'dot',x:1160,y:40,w:30,h:30,motion:{effect:'fade'}};
  const scene=[photo,{...heading,fontFace:'Bebas Neue',motion:undefined},corner];
  const report=directionReview({theme,slides:[make([bad]),make(scene),make(scene),make(scene),
    {...make([photo]),transition:{kind:'morph'}},make([{...photo,motion:{effect:'move',direction:'left',distance:60}}])]});
  const has=(page,code)=>report[page].issues.some(i=>i.code===code);
  assert.ok(has(0,'DISPLAY_BODY'));
  assert.ok(has(1,'CJK_FALLBACK')&&has(1,'CORNER_MOTION'));
  assert.ok(has(2,'REUSED_HERO')&&has(3,'REPEATED_FRAME'));
  assert.ok(has(4,'EMPTY_MORPH')&&has(5,'PAN_EDGE'));
  const slide=make([{...photo,x:-130,w:1410,motion:{effect:'move',direction:'right',distance:120}}]);
  assert.ok(!validateDeck({theme,slides:[slide]}).issues.some(i=>i.code==='OUT_OF_BOUNDS'));
  assert.ok(!directionReview({theme,slides:[slide]})[0].issues.some(i=>i.code==='PAN_EDGE'));
});

test('font metrics and optional native outlines preserve layout and motion, never mutate the editable original',()=>{
  assert.equal(displayWidth('12','Bebas Neue',100),80);
  assert.equal(displayWidth('山','Bebas Neue',50),null);
  assert.equal(displayWidth('字','../secrets',18),null);
  const d={theme,slides:[make([heading,{...heading,id:'body',textRole:'body'},{...heading,id:'runs',runs:[{text:'向山而行'}]},
    {...heading,id:'wrapped',w:10},{...heading,id:'native',motion:{effect:'fade',paragraph:0}}])]};
  const {deck,converted}=outlineTitles(d);
  assert.deepEqual(converted,['h']);
  const h=deck.slides[0].elements[0];
  assert.equal(h.shape,'custom');assert.match(h.path,/^M /);assert.ok(h.path.includes('Z'));
  assert.equal(h.text,undefined);assert.deepEqual(h.motion,heading.motion);
  assert.equal(heading.type,'text');
  const num={...heading,text:'240',textRole:'numeral',fontSize:180,h:208,w:260,lineHeight:1};
  assert.ok(!validateDeck({theme,slides:[make([num])]}).issues.some(i=>i.code==='TEXT_OVERFLOW'));
});

test('local review and outline export round-trip native effects, reuse picture bytes, keep ordinary exports editable',{timeout:70000},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'review-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});});
  const project=srv.store.create({id:'art',title:'demo'});
  const c=client(srv.info);
  const asset=fs.readFileSync('previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg');
  const src=project.addAsset('landscape.jpg',asset);
  project.apply({actor:{kind:'human',id:'test'},ops:[{op:'set_deck',props:{theme}},
    {op:'add_slide',slide_id:'s1',background:{image:src}},
    ...[{...photo,src},heading].map(element=>({op:'add_element',slide_id:'s1',element})),
    {op:'add_slide',slide_id:'s2',background:{image:src}},
    {op:'add_element',slide_id:'s2',element:{...heading,id:'body',textRole:'body'}}]});
  for(const params of [{},{slides:['absent']},{assets:['../file.png']},{slides:Array(9).fill('s1')}])
    await assert.rejects(c.visualReview('art',params),e=>e.info.code==='INVALID');
  if(findChrome()){
    const r=await c.visualReview('art',{slides:['s1'],assets:[src]});
    assert.equal(r.revision,1);
    assert.equal(r.pages[0].motion.entrance_ms,850);
    assert.equal(r.pages[0].visible_pct,100);
    assert.ok(r.assets[0].width>950&&!r.assets[0].flat);
  }
  const plain=await c.export('art',false);
  const out=await (await fetch(srv.info.url+'/api/projects/art/export?titles=outline&audit=1',{method:'POST',headers:{'x-zppt-token':srv.info.token}})).json();
  assert.notEqual(out.name,plain.name);
  assert.deepEqual(out.outlined_titles,['h']);
  assert.equal(out.motion.native,2);
  assert.deepEqual(out.audit.pages.map(p=>p.issues),[[],[]]);
  for(const info of [plain,out]){
    const z=await JSZip.loadAsync(fs.readFileSync(info.file));
    const media=Object.values(z.files).filter(f=>!f.dir&&f.name.startsWith('ppt/media/'));
    assert.equal(media.length,1);assert.deepEqual(await media[0].async('nodebuffer'),asset);
    const xml=await z.file('ppt/slides/slide1.xml').async('string');
    assert.equal(xml.includes('向山而行'),info===plain);
    assert.equal(xml.includes('<a:custGeom'),info===out);
    assert.ok((await z.file('ppt/slides/slide2.xml').async('string')).includes('向山而行'));
  }
  assert.equal(project.deck.slides[0].elements[1].text,'向山而行');
});

test('morph respects an incoming delayed build and never displays two titles on top of each other',{skip:!findChrome(),timeout:30000},async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'morph-read-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  let browser;
  t.after(async()=>{try{await browser?.close();}finally{await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});}});
  const p=srv.store.create({id:'show',title:'Test'});
  const {motion,...still}=heading;
  p.apply({actor:{kind:'human',id:'test'},ops:[
    {op:'add_slide',slide_id:'s1'},
    {op:'add_element',slide_id:'s1',element:{...still,id:'before'}},
    {op:'add_slide',slide_id:'s2',transition:{kind:'morph',duration:3400}},
    {op:'add_element',slide_id:'s2',element:{...heading,id:'after',text:'另一页',motion:{effect:'fade',duration:600}}},
  ]});
  browser=await launchBrowser({width:1280,height:720});
  const page=browser.page;
  await page.goto(srv.info.url+'/present?project=show');
  await page.waitFor("document.querySelector('#stage [data-id=before]')");
  const result=await page.eval(`(()=>{
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    const a=document.querySelector('#stage [data-id=after]'),b=document.querySelector('#stage [data-id=before]');
    if(!a||!b)return [];
    const at=t=>{for(const effect of document.getAnimations()){effect.pause();effect.currentTime=t;}
      return [Number(getComputedStyle(a).opacity),Number(getComputedStyle(b).opacity)];};
    return [at(1600),at(3050),at(4200)];
  })()`);
  assert.equal(result.length,3);
  assert.ok(result[0][0]<.01 && result[1][0]<.01 && result[1][1]<.01);
  assert.ok(result[2][0]>.99 && result[2][1]<.01);
});
