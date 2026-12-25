import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import JSZip from 'jszip';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {offlineHtml} from '../src/export/offline.js';
import {extract} from '../src/hub/template.js';
import {sets,assemble} from '../studio/static-parts/sets.js';
import {applyBatch,newDeck,validateDeck} from '../src/runtime/deck.js';
import {launchBrowser} from './helpers/browser.js';

const human={kind:'human',id:'studio'};
async function setup(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'landscape-'));
  const server=await startServer({home,port:0,writeInfo:true,recipeGate:false});
  t.after(async()=>{
    await server.close();
    fs.rmSync(home,{recursive:true,force:true,maxRetries:5});
  });
  const c=client(server.info);
  await c.create('gallery','Gallery');
  return {c,home,server,p:server.store.get('gallery')};
}

test('landscape composition uses measured layers and validates artist replacements',()=>{
  const ids=Object.keys(sets).filter(k=>k.startsWith('mix-landscape-'));
  assert.equal(ids.length,6);
  const build=(n,d={})=>assemble(ids[n-1],'sample',d).elements;
  const stage=build(4,{title:'青山远黛',subject:'assets/bird.png',foreground:'assets/bank.jpg'});
  assert.equal(stage.filter(e=>e.vertical).length,6);
  assert.equal(stage.find(e=>e.role==='heading').text,'青山远黛');
  assert.equal(stage.find(e=>e.role==='plane').rot3d.y,-63);
  assert.equal(stage.find(e=>e.role==='plane').src,'assets/bank.jpg');
  const bird=stage.find(e=>e.role==='subject');
  assert.equal(bird.src,'assets/bird.png');
  assert.equal(bird.rot3d,undefined);
  assert.deepEqual(bird,build(4,{compare:true,subject:'assets/bird.png'}).find(e=>e.role==='subject'));
  assert.equal(build(5,{value:'SHANSHUI'}).find(e=>e.textFill).text,'SHANSHUI');
  assert.throws(()=>build(1,{title:'题名'}));
  assert.throws(()=>build(3,{landscape:'../view.png'}));
  assert.throws(()=>build(6,{value:'12345678910111213'}));
  assert.throws(()=>build(4,{items:[{},{},{labels:['不完整']}]}));
});

test('text effects reject invalid assets, preserve ordinary contrast and report missing textures',()=>{
  const make=(textFill)=>applyBatch(newDeck(),{actor:human,ops:[
    {op:'add_slide',slide_id:'s',background:'FFFFFF'},
    {op:'add_element',slide_id:'s',element:{id:'a',type:'text',text:'LIGHT',fontSize:35,role:'backing',layer:'background',
      x:0,y:0,w:400,h:80,letterSpacing:4,textFill}}
  ]}).deck;
  for(const src of ['https://example.org/a.png','assets/../a.jpg','assets/b.mp4','not-an-asset.png'])
    assert.throws(()=>make({type:'picture',src}));
  assert.throws(()=>make({type:'picture',src:'assets/a.png',crop:{l:.7,r:.6}}));
  assert.throws(()=>make({type:'stripes',color:'none'}));
  const d=make({type:'picture',src:'assets/local.png'});
  assert(validateDeck(d,{assetExists:()=>false}).issues.some(e=>e.code==='MISSING_ASSET'));
  assert(validateDeck(make({type:'stripes',color:'FEFEFE'})).issues.some(e=>e.code==='LOW_CONTRAST'));
});

test('MCP exposes the six arrangements, writes editable text and keeps image licensing and PPTX round trips intact',async t=>{
  const {c,home,p}=await setup(t);
  const m=new Client({name:'codex',version:'1'});
  await m.connect(new StdioClientTransport({command:process.execPath,
    args:[fileURLToPath(new URL('../src/mcp.js',import.meta.url))],
    env:{...process.env,ZPPT_HOME:home,ZPPT_AGENT_ID:'test-crane',ZPPT_AGENT_NAME:'Codex'},stderr:'ignore'}));
  try{
    const call=async (name,args)=>{
      const r=await m.callTool({name:'zppt_'+name,arguments:args});
      assert(!r.isError,r.content[0].text.slice(0,420));
      return JSON.parse(r.content[0].text);
    };
    const all=await call('list_components',{query:'古风'});
    assert.equal(all.kinds.filter(k=>k.startsWith('mix-')).length,6);
    assert.equal(all.kinds.filter(k=>k.startsWith('part-')).length,11);
    const detail=await call('list_components',{query:'mix-landscape-mask'});
    assert(detail.catalog['mix-landscape-mask'].fields.landscape);
    for(const [id,kind] of [['lake','mix-landscape-mask'],['sun','mix-landscape-sun']])
      await call('add_component',{project:'gallery',id,kind,slide_id:id,base_revision:p.deck.revision,add_slide:true,wait_for_render:false,data:{value:'YUNHAI'}});
    const word=deck=>deck.slides.map(s=>s.elements.find(e=>e.text==='YUNHAI'));
    const [lake,sun]=word(p.deck);
    assert.equal(lake.fontFace,'Impact');
    assert.equal(lake.textFill.type,'picture');
    assert.equal(sun.textFill.type,'stripes');
    assert(p.resolveAsset(lake.textFill.src));
    const html=offlineHtml(p.deck,src=>p.resolveAsset(src));
    assert(!String(html).includes(lake.textFill.src));
    const opts={scope:'component',slides:['lake'],elements:[lake.id],revision:p.deck.revision};
    const clean=extract(p,opts);
    assert.equal(clean.scan.unlicensed,1);
    assert.equal(clean.template.scene.slides[0].elements[0].textFill,undefined);
    assert.equal(clean.template.assets.length,0);
    const approved=extract(p,{...opts,licenses:{image1:{confirmed:true,license:'CC0',credit:'sample'}}});
    assert.equal(approved.template.assets.length,1);
    assert.equal(approved.template.scene.slides[0].elements[0].textFill.src,approved.template.assets[0].src);
    const exported=await c.export('gallery',true);
    const bytes=fs.readFileSync(exported.file);
    const z=await JSZip.loadAsync(bytes);
    const s=i=>z.file('ppt/slides/slide'+i+'.xml').async('string');
    assert.match(await s(1),/<a:blipFill rotWithShape="1"><a:blip r:embed="rTypePicture1"/);
    assert.match(await s(2),/<a:pattFill prst="dkHorz">/);
    await c.importPptx('export.pptx',bytes,{id:'check'});
    const [first,second]=word((await c.snapshot('check')).deck);
    assert.equal(first.textFill.type,'picture');
    assert.deepEqual(first.textFill.crop,lake.textFill.crop);
    assert.deepEqual(first.textFill.duotone,lake.textFill.duotone);
    assert.deepEqual(second.textFill,sun.textFill);
  }finally{await m.close();}
});

test('preview comparisons are isolated, edited words and picture fill insert in one transaction',async t=>{
  const {c,server}=await setup(t);
  await c.apply('gallery',{actor:human,ops:[{op:'add_slide',slide_id:'blank'}]});
  const browser=await launchBrowser({width:1440,height:900});
  if(!browser)return t.skip('Chromium unavailable');
  const page=browser.page;
  try{
    await page.goto(server.info.url+'/?project=gallery&library=static');
    await page.waitFor("!!document.querySelector('[data-case-filter=取景与题字]')");
    await page.clickSel('[data-case-filter=取景与题字]');
    await page.waitFor("document.querySelectorAll('[data-recipe]').length===6");
    await page.clickSel('[data-recipe=mix-landscape-mask]');
    await page.waitFor("[...document.querySelectorAll('.part-view .zp-text-inner')].some(e=>e.style.backgroundImage.includes('showcase'))");
    await page.clickSel('[data-contrast]');
    assert(await page.eval("document.querySelector('[data-use-page]').disabled"));
    await page.clickSel('[data-contrast]');
    await page.eval("(()=>{const f=document.querySelector('[data-edit=value]');f.value='SHANSHUI';f.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
    await page.clickSel('[data-use-page]');
    await page.waitFor("document.querySelectorAll('#railList .thumb').length===2");
    const {deck}=await c.snapshot('gallery');
    assert.match(deck.slides[1].elements.find(e=>e.text==='SHANSHUI').textFill.src,/^assets\/.*\.png$/);
    await page.clickSel('#undoBtn');
    await page.waitFor("document.querySelectorAll('#railList .thumb').length===1");
    assert.deepEqual(page.errors,[]);
  }finally{await browser.close();}
});
