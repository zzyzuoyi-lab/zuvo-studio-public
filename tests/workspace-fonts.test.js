import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import {startServer} from '../src/server.js';
import {WorkspaceFonts,inspectFont} from '../src/app/workspace-fonts.js';
import {client} from '../src/client.js';
import {launchBrowser} from './helpers/browser.js';
import {bundledFaces} from '../studio/typefaces/catalog.js';

// A local OFL test copy with an equal-length, non-reserved family name. No
// system or personal font files in the repo or in the test environment.
function fixtureBytes(restricted=false){
  const f=bundledFaces.find(f=>f.face==='Bebas Neue');
  const bytes=fs.readFileSync(path.join('studio/typefaces',f.file));
  const from=Buffer.from('Bebas Neue','utf16le').swap16();
  const to=Buffer.from('Zuvo Proof','utf16le').swap16();
  for(let pos=bytes.indexOf(from);pos!==-1;pos=bytes.indexOf(from,pos+to.length))to.copy(bytes,pos);
  if(restricted)for(let i=12;i<12+bytes.readUInt16BE(4)*16;i+=16){
    if(bytes.toString('latin1',i,i+4)==='OS/2')bytes.writeUInt16BE(2,bytes.readUInt32BE(i+8)+8);
  }
  return bytes;
}
async function setup(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-font-'));
  const server=await startServer({home,port:0,writeInfo:false});
  t.after(async()=>{await server.close();await fs.promises.rm(home,{recursive:true,force:true,maxRetries:5})});
  const request=(method,suffix='',body,headers={})=>fetch(server.info.url+'/api/fonts'+suffix,{method,body,
    headers:{'x-zppt-token':server.info.token,...headers}});
  return {home,server,request};
}
test('local font store checks input and access, persists and de-duplicates, never accepts arbitrary paths',async t=>{
  const {home,server,request}=await setup(t);
  const data=fixtureBytes(),info=inspectFont(data);
  assert.equal(info.face,'Zuvo Proof');
  assert.equal((await fetch(server.info.url+'/api/fonts')).status,401);
  assert.equal((await request('POST','',data,{origin:'https://example.org'})).status,403);
  assert.equal((await request('POST','',data,{'x-zppt-client':'bridge'})).status,403);
  assert.equal((await request('POST','',data.subarray(0,73))).status,415);
  const bad=Buffer.from(data);bad.writeUInt32BE(0xffffffff,20);
  assert.equal((await request('POST','',bad)).status,415);
  for(let i=0;i<2;i++)assert.equal((await (await request('POST','',data)).json()).id,info.id);
  assert.equal(new WorkspaceFonts(home).list().length,1);
  assert.deepEqual(Buffer.from(await (await request('GET','/'+info.id)).arrayBuffer()),data);
  assert.equal((await request('GET','/config.toml')).status,404);
  assert.equal((await request('DELETE','/'+info.id)).status,200);
  assert.equal(new WorkspaceFonts(home).list().length,0);
  const limited=await (await request('POST','',fixtureBytes(true))).json();
  assert.equal(limited.canEmbed,false);
  assert.equal((await request('PUT','/'+limited.id+'/embed','true')).status,415);
});
test('font picker previews imported type without changing the slide, applies it and honors PPTX opt-in', {timeout:60000},async t=>{
  const {home,server,request}=await setup(t);
  const c=client(server.info),id='type-demo';
  await c.create(id,'Typeface');
  await c.apply(id,{actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'s'},
    {op:'add_element',slide_id:'s',element:{id:'heading',type:'text',text:'Hello',x:80,y:90,w:640,h:120,fontSize:60}}]});
  const file=path.join(home,'测试.ttf');fs.writeFileSync(file,fixtureBytes());
  const b=await launchBrowser();if(!b)return t.skip('Chromium unavailable');
  try{
    const p=b.page;await p.goto(server.info.url+'/?project='+id);
    await p.waitFor("!!document.querySelector('#stage [data-id=heading]')");
    await p.clickSel('#stage [data-id=heading]');await p.clickSel('.tabs [data-tab=design]');
    await p.clickSel('.font-large');
    await p.setFiles('input[data-file]',[file]);
    await p.waitFor("document.querySelector('[data-name]').textContent==='Zuvo Proof'");
    await p.eval("const size=document.querySelector('.font-size input');size.value=134;size.dispatchEvent(new Event('input'))");
    assert.equal(await p.eval("getComputedStyle(document.querySelector('[data-demo]')).fontSize"),'134px');
    assert.equal((await c.snapshot(id)).deck.revision,1);
    await p.clickSel('[data-apply]');
    await p.waitFor("document.querySelector('#stage [data-id=heading]').style.fontFamily.includes('Zuvo Proof')");
    await p.eval("import('/studio/core.js').then(m=>m.S.store.settle())");
    const el=(await c.snapshot(id)).deck.slides[0].elements[0];
    assert.equal(el.fontFace,'Zuvo Proof');assert.equal(el.fontSize,60);assert.equal(el.text,'Hello');
    const first=await c.export(id,true);
    assert.deepEqual(first.embedded_fonts,[]);
    const font=(await (await request('GET')).json()).fonts[0];
    assert.equal((await request('PUT','/'+font.id+'/embed','true')).status,200);
    assert.equal(new WorkspaceFonts(home).list()[0].embed,true);
    const out=await c.export(id,true);
    assert.deepEqual(out.embedded_fonts,['Zuvo Proof']);
    const zip=await JSZip.loadAsync(fs.readFileSync(out.file));
    assert.match(await zip.file('ppt/presentation.xml').async('string'),/typeface="Zuvo Proof"/);
    assert.ok(zip.file('ppt/fonts/font1.fntdata'));
    assert.deepEqual(p.errors,[]);
  }finally{await b.close()}
});

test('same-name versions coexist across restarts, check bytes on access and export only the native name',async t=>{
  const {home,server,request}=await setup(t);
  const first=fixtureBytes(), second=fixtureBytes(true);
  const a=await (await request('POST','',first)).json();
  const b=await (await request('POST','',second)).json();
  assert.equal(a.face,'Zuvo Proof');
  assert.equal(b.nativeFace,a.face);
  assert.notEqual(b.face,a.face);
  assert.equal(b.canEmbed,false);
  const again=new WorkspaceFonts(home);
  assert.equal(again.list().length,2);
  assert.equal(again.items.get(b.id).face,b.face);
  assert.deepEqual(again.bytes(b.id),second);
  assert.equal((await (await request('POST','',second)).json()).id,b.id);
  const c=client(server.info);
  await c.create('variants','Variants');
  await c.apply('variants',{actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'s'},
    {op:'add_element',slide_id:'s',element:{type:'text',id:'t',x:10,y:60,w:640,h:100,text:'Local',fontFace:b.face,fontSize:30}}]});
  const result=await c.export('variants',true);
  assert.deepEqual(result.embedded_fonts,[]);
  const doc=await JSZip.loadAsync(fs.readFileSync(result.file));
  const xml=await doc.file('ppt/slides/slide1.xml').async('string');
  assert.match(xml,/typeface="Zuvo Proof"/);
  assert.doesNotMatch(xml,/zuvo-/);
  assert.equal((await request('DELETE','/'+a.id)).status,200);
  assert.equal(new WorkspaceFonts(home).list()[0].face,b.face);
  assert.equal((await request('DELETE','/'+b.id)).status,200);
  assert.equal(new WorkspaceFonts(home).list().length,0);
});
test('an expanded workspace still enforces file limits, identity checks and reserved font names',async t=>{
  const {home}=await setup(t);
  const store=new WorkspaceFonts(home);
  const builtIn=bundledFaces.find(f=>f.face==='Bebas Neue');
  const item=store.save(fs.readFileSync(path.join('studio/typefaces',builtIn.file)));
  assert.notEqual(item.face,builtIn.face);
  assert.equal(item.nativeFace,builtIn.face);
  const sample=fixtureBytes();
  for (let i=0;i<152;i++){
    sample.writeUInt32BE(i,8);
    const added=store.save(sample);
    assert.equal(added.embed,false);
  }
  const reopened=new WorkspaceFonts(home);
  assert.equal(reopened.list().length,153);
  const changed=store.file(item.id+'.alt.ttf');
  fs.appendFileSync(changed,Buffer.from([1]));
  assert.throws(()=>reopened.bytes(item.id),{code:'UNSUPPORTED_TYPE'});
  assert.throws(()=>store.save(Buffer.alloc(128*1024*1024+1)),{code:'UNSUPPORTED_TYPE'});
});


test('Chinese names prefer Unicode records over duplicate legacy byte encodings',()=>{
  const data=fixtureBytes();
  let base;
  for(let p=12;p<12+16*data.readUInt16BE(4);p+=16){
    if(data.toString('latin1',p,p+4)==='name')base=data.readUInt32BE(p+8);
  }
  const strings=base+data.readUInt16BE(base+4);
  for(let i=0;i<data.readUInt16BE(base+2);i++){
    const p=base+6+i*12, id=data.readUInt16BE(p+6);
    if(data.readUInt16BE(p)!==3 || ![3,5].includes(id))continue;
    const value=id===3?Buffer.from('试写','utf16le').swap16():Buffer.from('badcbed6','hex');
    data.writeUInt16BE(id===3?1:3,p+2);
    data.writeUInt16BE(0x804,p+4);
    data.writeUInt16BE(1,p+6);
    data.writeUInt16BE(value.length,p+8);
    value.copy(data,strings+data.readUInt16BE(p+10));
  }
  assert.equal(inspectFont(data).label,'试写');
  assert.equal(inspectFont(data).face,'Zuvo Proof');
});
