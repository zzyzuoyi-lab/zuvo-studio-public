import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { newDeck,applyBatch,sanitizeMotion } from '../src/runtime/deck.js';
import { Store } from '../src/runtime/store.js';
import { parsePptx } from '../src/import/pptx.js';
import { exportPptx } from '../src/export/pptx.js';
import { verifyPackage } from '../src/export/verify.js';
import { timingXml } from '../src/export/motion.js';
import { transitionXml } from '../src/export/effects.js';
import { offlineHtml } from '../src/export/offline.js';
import { officePresets } from '../studio/office-presets.js';
import { transitions } from '../studio/office-transitions.js';
import { schedule } from '../studio/motion.js';
import { pageCommand } from '../studio/page-command.js';
import { ApiAgent,endpoint } from '../src/bridge/api-agent.js';
import { requestFailure } from '../src/bridge/studio-codex.js';
const actor={kind:'human',id:'studio'};
const slides=[
  {op:'add_slide',slide_id:'s1',notes:'private notes'},
  {op:'add_element',slide_id:'s1',element:{type:'text',id:'one',x:20,y:20,w:460,h:90,text:'A'}},
  {op:'add_element',slide_id:'s1',element:{type:'text',id:'two',x:20,y:220,w:460,h:90,text:'other text',locked:true}},
  {op:'add_slide',slide_id:'s2'},
  {op:'add_element',slide_id:'s2',element:{type:'text',id:'three',x:20,y:20,w:460,h:90,text:'private page'}},
];
function make(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'studio-next-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const p=new Store(home).create({id:'test',title:'deck'});
  p.apply({actor,ops:slides});
  p.deck.slides[0].notes=slides[0].notes; // A legacy workspace may still contain private notes.
  return p;
}
test('exact page shortcuts distinguish explicit ordinals from arbitrary instructions',()=>{
  for(const [q,page] of [['删除第二页',2],['帮我删除第１２页',12],['请删除第十九页。',19],['删除这一页','current'],['删除第九十九页',99],['删除最后一页','last']])
    assert.deepEqual(pageCommand(q),{action:'delete',page});
  for (const q of ['不要删除第二页','“删除第二页”','删除第2页的标题','删除第二页并改下一页','删除第2至4页','这是删除这一页的说明'])
    assert.equal(pageCommand(q),null);
});
test('API validation, selection minimization, correction, approval and revision checks',async t=>{
  const p=make(t);
  const key='test-only-secret';
  const body={action:'propose',base:'https://example.invalid/v1',model:'mock',key,instruction:'shorten',
    scope:{kind:'selection',slide_id:'s1',element_ids:['one']},revision:p.deck.revision};
  let calls=0;
  const session=new ApiAgent(async(url,options)=>{
    assert.equal(url.pathname,'/v1/chat/completions');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.authorization,'Bearer '+key);
    assert.doesNotMatch(options.body,/other text|private page|private notes|test-only-secret/);
    const ops=[{op:'update_element',element_id:++calls===1?'three':'one',props:{text:'B'}}];
    return Response.json({choices:[{message:{tool_calls:[{function:{name:'propose_edits',arguments:JSON.stringify({summary:'shorter',ops})}}]}}]});
  });
  const proposal=await session.handle(p,body);
  assert.equal(calls,2);
  assert.equal(proposal.slides[0].elements[0].text,'B');
  assert.equal(p.deck.slides[0].elements[0].text,'A');
  assert.ok(!JSON.stringify(proposal).includes(key));
  await session.handle(p,{action:'apply',id:proposal.id,ops:[{op:'delete_slide',slide_id:'s1'}]});
  assert.equal(p.deck.slides[0].elements[0].text,'B');
  await assert.rejects(session.handle(p,{action:'apply',id:proposal.id}),/失效/);
  p.undo(actor);
  assert.equal(p.deck.slides[0].elements[0].text,'A');
  const stale=await session.handle(p,{...body,revision:p.deck.revision});
  p.apply({actor,ops:[{op:'set_slide',slide_id:'s1',props:{title:'human edit'}}]});
  await assert.rejects(session.handle(p,{action:'apply',id:stale.id}),/变化/);
  for (const f of ['deck.json','events.jsonl','history.jsonl'])assert.doesNotMatch(fs.readFileSync(path.join(p.dir,f),'utf8'),/test-only-secret/);
});
test('API rejects remote HTTP, URL credentials, unauthorized writes and unsafe tool output',async t=>{
  const p=make(t);
  for (const base of ['http://example.com','https://key@demo.invalid','https://demo.invalid?key=x','file:///x'])assert.throws(()=>endpoint(base));
  assert.equal(endpoint('http://localhost:9880/api/v1/').pathname,'/api/v1/chat/completions');
  const input={action:'propose',base:'https://demo.invalid',key:'test-only-secret',model:'m',scope:{kind:'slide',slide_id:'s1'},instruction:'edit',revision:p.deck.revision};
  for(const op of [{op:'delete_slide',slide_id:'s1'},{op:'delete_element',element_id:'two'},
    {op:'update_element',element_id:'two',props:{locked:false,text:'bad'}},{op:'_restore_slide',slide:{id:'s3'}}]){
    const session=new ApiAgent(async()=>Response.json({choices:[{message:{content:JSON.stringify({summary:'test',ops:[op]})}}]}));
    await assert.rejects(session.handle(p,input),/没有写入/);
  }
  assert.match(requestFailure({message:'429: rate limit sk-do-not-echo'}),/限制/);
  assert.doesNotMatch(requestFailure({message:'request failed sk-do-not-echo'}),/echo/);
});
test('PowerPoint catalog has all 154 non-custom COM IDs, plus exits. Every preset emits a native timing tree.',()=>{
  assert.equal(officePresets.length,207);
  assert.equal(new Set(officePresets.map(p=>p.effect)).size,207);
  const ids=new Set(officePresets.map(p=>p.effect));
  for(let i=1;i<=154;i++)assert.ok(ids.has('ppt-'+i));
  for(const p of officePresets) {
    const motion=sanitizeMotion({effect:p.effect,trigger:'click',duration:750});
    const scheduled=schedule({elements:[{id:'item',motion}]});
    const xml=timingXml(scheduled,()=>({id:'91',kind:'sp'}));
    assert.ok(xml.includes(`presetID="${p.id}"`) && xml.includes(`presetClass="${p.kind}"`));
    assert.match(xml,/spTgt spid="91"/);
    if(p.kind==='path')assert.ok(scheduled[0].items[0].path.startsWith('M '));
    assert.doesNotMatch(xml,/NaN|undefined/);
  }
  assert.equal(transitions.length,149);
  for (const t of transitions)assert.ok(transitionXml({kind:t.kind,duration:900}).includes('<'+t.tag));
  assert.throws(()=>sanitizeMotion({effect:'ppt-3',native:{ms:500,tree:['cTn',{presetID:'3',presetClass:'entr'},['cmd',{type:'call',cmd:'open(x)'}]]}}));
});
test('group, custom timing, exit wipes, pattern and path survive editable PPTX round-trip',async()=>{
  const ops=[{op:'add_slide',slide_id:'s',transition:{kind:'office-3938',duration:900}}];
  const shape=(id,opts)=>ops.push({op:'add_element',slide_id:'s',element:{id,type:'shape',x:100*ops.length,y:60,w:86,h:110,fill:'333333',...opts}});
  shape('a',{group:'g',motion:{effect:'fly-right',wholeGroup:true,order:0,duration:1000},pattern:{preset:'pct70',background:'EFEFEF'}});
  shape('b',{group:'g'});
  shape('c',{motion:[{effect:'wipe-left-out',trigger:'with',order:1,delay:1800},{effect:'blink',trigger:'with',order:2,duration:125,repeat:2,delay:1100},
    {effect:'ppt-94',order:3,trigger:'with',duration:10000,fromStart:true,delay:2250}]});
  const deck=applyBatch(newDeck({id:'test'}),{actor,ops}).deck;
  const buf=await exportPptx(deck);
  const z=await JSZip.loadAsync(buf);
  const xml=await z.file('ppt/slides/slide1.xml').async('string');
  assert.match(xml,/<p:grpSp>/);
  assert.match(xml,/pattFill prst="pct70"/);
  const after=await parsePptx(buf);
  assert.equal(after.report.animations.imported,4);
  assert.deepEqual(schedule(after.slides[0])[0].items.map(i=>i.start),[0,1800,2900,2250]);
  assert.equal(after.slides[0].transition.kind,'office-3938');
  const audit=await verifyPackage(buf,deck,[]);
  assert.deepEqual(audit.pages[0].issues,[]);
});
test('offline show excludes private notes, tokens, provenance and script injection',()=>{
  const deck=applyBatch(newDeck({id:'local'}),{actor,ops:slides}).deck;
  deck.slides[0].elements[0].text='</script><script>alert(123)</script>';
  deck.slides[0].elements[0].provenance={title:'private material'};
  const html=offlineHtml(deck,()=>null);
  assert.match(html,/id="offlineDeck"/);
  assert.doesNotMatch(html,/private notes|private material|__ZPPT_TOKEN__|<script>alert/);
});

test('paragraphs and object-click sequences remain independent and resolve on repeated import', async t=>{
  const p=make(t);
  const target=p.deck.slides[0].elements[0];
  p.apply({actor,ops:[{op:'update_element',element_id:target.id,props:{text:'a\nb\nc',
    motion:[0,1,2].map(paragraph=>({paragraph,effect:'fade',trigger:'click',duration:500})).concat([
      {effect:'ppt-94',trigger:'click',clickTarget:'two',duration:750}])}}]});
  const parsed=await parsePptx(await exportPptx(p.deck));
  assert.equal(parsed.report.animations.imported,4);
  const read=parsed.slides[0].elements[0].motion;
  assert.deepEqual(read.map(m=>m.paragraph),[0,1,2,undefined]);
  for(let i=0;i<2;i++){
    const result=p.importParsed(parsed);
    const slide=p.deck.slides.find(s=>s.id===result.slide_ids[0]);
    const groups=schedule(slide);
    assert.equal(groups.length,4);
    assert.equal(groups[3].clickTarget,slide.elements[1].id);
    assert.ok(groups[3].clickTarget);
  }
});
