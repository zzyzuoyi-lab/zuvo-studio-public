import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {parsePptx} from '../src/import/pptx.js';
import {saveCopy} from '../src/app/save-copy.js';
import {startServer} from '../src/server.js';
import {projectTools} from '../src/bridge/project-tools.js';
import {ApiAgent} from '../src/bridge/api-agent.js';
import {attachmentLimits} from '../src/runtime/attachments.js';
import {compositionIssues,copyProblem,visualFootprint} from '../src/runtime/delivery.js';
import {demonstrates,mediaEvidence} from '../src/runtime/creative.js';
import {leaderParts,separateParts} from '../studio/leader-lines.js';

const actor={kind:'human',id:'studio'};
const agent={kind:'agent',id:'codex'};
const photo=fs.readFileSync(new URL('../previews/tutorials/tut-b1/assets/bg-dusk-ec9d8d21.jpg',import.meta.url));
const element={id:'label',type:'text',x:90,y:620,w:400,h:50,fontSize:16,text:'额定效率'};
const add=el=>({op:'add_element',slide_id:'s1',element:el});
const edit=text=>({op:'update_element',element_id:'label',props:{text}});
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-delivery-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  return dir;
}
async function setup(t){
  const home=temp(t);
  const srv=await startServer({port:0,home,writeInfo:false});
  t.after(()=>srv.close());
  const p=srv.store.create({id:'test',title:'Test'});
  p.apply({actor,ops:[{op:'add_slide',slide_id:'s1'},add(element)]});
  const post=(route,body={},headers={})=>fetch(srv.info.url+'/api/projects/test/'+route,{
    method:'POST',headers:{'x-zppt-client':'studio','x-zppt-token':srv.info.token,origin:srv.info.url,
      'content-type':'application/json',...headers},body:JSON.stringify(body),
  });
  return {p,srv,home,post};
}

test('save a verified Unicode copy, preserve a cancelled destination, recover denied destinations and reject paths',async t=>{
  const home=temp(t), bytes=Buffer.from('演示文稿');
  const name='交付.txt', file=path.join(home,name);
  const save=choose=>saveCopy({home,name,bytes,choose});
  const saved=await save(()=>file);
  assert.equal(saved.bytes,bytes.length);
  assert.deepEqual(fs.readFileSync(file),bytes);
  assert.equal((await save(()=>null)).cancelled,true);
  const alt=await save(()=>path.join(home,'no-such-folder',name));
  assert.ok(alt.fallback);
  assert.equal(path.dirname(alt.file),path.join(home,'Exports'));
  assert.deepEqual(fs.readFileSync(alt.file),bytes);
  assert.ok((await save(()=>{throw Error('no dialog');})).fallback);
  for(const unsafe of ['../x.txt','demo.exe','CON.txt','x:stream.txt','.txt']){
    await assert.rejects(saveCopy({home,name:unsafe,bytes,choose:()=>file}),/文件名/);
  }
  await assert.rejects(save(()=>path.join(home,'bad.cmd')),/扩展名/);
  const project={dir:home};
  fs.mkdirSync(path.join(home,'exports'),{recursive:true});
  fs.writeFileSync(path.join(home,'exports','test-r2.pptx'),bytes);
  const pptx=await saveCopy({home,project,name:'test-r2.pptx',choose:()=>path.join(home,'测试.pptx')});
  assert.deepEqual(fs.readFileSync(pptx.file),bytes);
});

test('audience copy excludes licensing and crop notices while retaining attribution and asset records',async t=>{
  const {p,post}=await setup(t);
  for(const text of ['《湖畔》 摄影甲 CC BY 2.0，画面已裁切','CC-BY-NC-SA 4.0','图片可商用','creativecommons.org/licenses/by/2.0/',
    '画面已裁剪','照片已按版面裁切','需复查','待审','素材可公用','已裁切','photo cropped']){
    assert.ok(copyProblem({...element,text,role:'attribution',y:300,fontSize:26}),text);
  }
  assert.ok(copyProblem({...element,runs:[{text:'ＣＣ '},{text:'BY 2.0'}]}));
  assert.ok(copyProblem({...element,rows:[['图片已裁切']]}));
  assert.ok(copyProblem({...element,categories:['图片已裁切']}));
  for(const text of ['摄影 甲《断桥》','如何给 CC BY 2.0 作品署名','剪裁与构图','湖光山色','设备已授权'])
    assert.equal(copyProblem({...element,text,provenance:{license:'CC BY 2.0',note:'画面已裁切'}}),null,text);
  assert.throws(()=>p.apply({actor:agent,ops:[edit('《湖畔》　摄影 甲　CC BY 2.0，画面已裁切')]}),{code:'QUALITY_GATE'});
  p.apply({actor,ops:[edit('《湖畔》　摄影　甲　CC BY 2.0')]});
  assert.equal(p.validate().issues[0].element_id,'label');
  for(const route of ['export?force=1','offline-show','powerpoint-show','pdf'])assert.equal((await post(route)).status,422);
  p.apply({actor,ops:[edit('甲《湖畔》')]});
  assert.equal(p.deliveryIssues().length,0);
});

test('pending claims are blocked for agents, in rich text and tables, and on forced delivery',async t=>{
  const {p,post}=await setup(t);
  for(const props of [{text:'具体情况待核实'},{text:'存在汇率波动风险'},{text:'分析披露：本页按情景估算',role:'reference'},
    {text:'备注：已按整机测算'},{text:'风险提示',y:220,fontSize:36},{text:'本文件不构成投资建议'},{text:'Disclaimer'},{runs:[{text:'数据未'},{text:'核 实'}]},
    {rows:[['费用','TBD']]},{categories:['未确认']},{series:[{name:'___'}]},{text:'仅供内部参考',role:'citation'}]){
    assert.ok(copyProblem({...element,...props}));
  }
  for(const text of ['保密文件','效率为设计目标','18.5 kA','风险控制系统'])assert.equal(copyProblem({...element,text}),null);
  assert.equal(copyProblem({...element,text:'来源：某年报',role:'citation'}),null);
  assert.equal(p.deliveryIssues().length,0);
  assert.throws(()=>p.apply({actor:agent,ops:[edit('数据未核实')]}),{code:'QUALITY_GATE'});
  assert.equal(p.deck.slides[0].elements[0].text,element.text);
  p.apply({actor,ops:[edit('金额待确认')]});
  assert.equal(p.validate().issues[0].element_id,'label');
  for(const route of ['export?force=1','offline-show','powerpoint-show']){
    const r=await post(route);
    assert.equal(r.status,422);
    assert.equal((await r.json()).error.issues[0].code,'DELIVERY_COPY');
  }
  p.undo(actor);
  assert.equal((await post('export')).status,200);
});

test('no speaker notes in new jobs, snapshot, exported Office packages, web shows or undo companions',async t=>{
  const {p,post}=await setup(t);
  const notes='do not deliver this note';
  assert.throws(()=>p.apply({actor:agent,ops:[{op:'set_slide',slide_id:'s1',props:{notes}}]}),{code:'QUALITY_GATE'});
  assert.throws(()=>p.apply({actor:agent,ops:[{op:'add_slide',slide_id:'s2',notes}]}),{code:'QUALITY_GATE'});
  p.apply({actor,ops:[{op:'add_slide',slide_id:'s2',notes}]});
  assert.ok(!p.deck.slides[1].notes);
  assert.ok(!JSON.stringify(p.events).includes(notes));
  p.deck.slides[0].notes=notes;
  assert.ok(!p.snapshot().deck.slides[0].notes);
  p.apply({actor,ops:[edit('风险披露：仅供参考')]});
  p.apply({actor,summary:'去掉风险披露',ops:[edit('实测效率')]});
  const r=await (await post('export?audit=1')).json();
  assert.ok(!fs.readFileSync(r.companion,'utf8').includes('风险披露'));
  for(const bytes of [fs.readFileSync(r.file),Buffer.from(await (await post('powerpoint-show')).arrayBuffer())]){
    const zip=await JSZip.loadAsync(bytes);
    assert.ok(!Object.keys(zip.files).some(n=>/^ppt\/notes/.test(n)));
    for(const f of Object.values(zip.files)){
      if(!/\.(xml|rels)$/.test(f.name))continue;
      assert.doesNotMatch(await f.async('string'),/notesSlide|notesMaster|do not deliver this note|风险披露/);
    }
    assert.equal((await parsePptx(bytes)).slides[0].notes,'');
  }
  const html=await (await post('offline-show')).text();
  assert.doesNotMatch(html,/do not deliver this note|N 讲者备注|id="notes"/);
  assert.equal(p.deck.slides[0].notes,notes);
  assert.equal(p.buildContext({scope:{kind:'slides',slide_ids:['s1']}}).slides[0].notes,'');
});

test('large curved photo masks pass while straight solid panels, hidden photos and repeated inset layouts fail',()=>{
  const img={type:'image',src:'photo',x:0,y:0,w:1280,h:720};
  const page=(...elements)=>({id:'s1',elements});
  const codes=(...slides)=>compositionIssues({slides}).map(i=>i.code);
  for(const fill of ['036F75','0B1F39','E5E7F1','FFFFFF',{stops:[{color:'309999'},{color:'508585'}]}]){
    const rect={type:'shape',shape:'rect',x:0,y:0,w:490,h:720,fill};
    assert.ok(codes(page(img,rect)).includes('SOLID_SPLIT'));
    assert.ok(codes(page(img,{...rect,w:1280})).includes('VISUAL_TOO_SMALL'));
  }
  assert.ok(codes(page({...img,x:600,w:500,h:400})).includes('VISUAL_TOO_SMALL'));
  assert.ok(codes(page({...img,x:650,w:630},element),page({...img,w:640},element)).includes('REPEATED_SPLIT'));
  const art=page(img,{type:'shape',shape:'custom',x:0,y:0,w:1280,h:720,fill:'B1E797',
    path:'M 1000 0 L 540 0 Q 800 460 470 1000 L 1000 1000 Z'});
  const fp=visualFootprint(art);
  assert.ok(fp.mask && fp.share>.54 && fp.share<.65);
  assert.deepEqual(codes(art),[]);
  assert.deepEqual(codes(page({...img,type:'video'})),[]);
  assert.ok(visualFootprint(page({...img,clip:'custom',path:'M0 0 L230 0 L230 1000 L0 1000 Z'})).share<.25);
  assert.ok(visualFootprint(page({...img,fit:'contain'}),{},()=>({aspect:.45})).share<.27);
});

test('sidebar morph needs the left navigation and changing main content on every selected pair',()=>{
  const slide=(id,x,w,src)=>({id,transition:{kind:'morph'},elements:[
    ...[100,300,500].map((y,i)=>({type:'shape',x,y,w,h:66,morph:'item'+i})),
    {type:'image',x:530,y:110,w:680,h:480,src},
    {type:'text',x:1170,y:22,w:83,h:24,text:id},
  ]});
  const passes=ss=>demonstrates('transition.pull-tab-nav',new Set(ss.map(s=>s.id)),ss);
  const a=slide('a',30,200,'a'),b=slide('b',30,280,'b');
  assert.ok(passes([a,b]));
  assert.ok(!passes([a,slide('b',30,280,'a')]));
  assert.ok(!passes([a,b,slide('c',30,200,'b')]));
  assert.ok(!passes([slide('a',960,200,'a'),slide('b',960,280,'b')]));
});

test('2D labels and guide lines remain editable, repeated undo/redo respects versions on the same photo',async t=>{
  const {p}=await setup(t);
  const parts=leaderParts({ax:520,ay:320,bx:280,by:380,title:'模块',description:'外壳',numbered:true});
  assert.deepEqual(parts.map(e=>e.type),['line','shape','text','text']);
  assert.equal(parts[0].flipV,true);
  assert.equal(parts[1].text,'01');
  const src=p.addAsset('image.jpg',photo);
  const images=[{id:'top',type:'image',x:400,y:210,w:340,h:200,src},{id:'base',type:'image',x:400,y:290,w:340,h:200,src}];
  p.apply({actor,ops:images.map(add)});
  const {moves,guides}=separateParts(images,200,'vertical');
  assert.deepEqual(moves.map(e=>e.y),[110,390]);
  assert.equal(guides.length,2);
  p.apply({actor,ops:[...moves.map(({id,y})=>({op:'update_element',element_id:id,props:{y}})),...guides.map(add),...parts.map(add)]});
  p.undo(actor);assert.equal(p.deck.slides[0].elements[1].y,210);
  p.undo(actor);assert.equal(p.deck.slides[0].elements.length,1);
  p.redo(actor);p.redo(actor);assert.equal(p.deck.slides[0].elements[1].y,110);
  p.deck.slides[0].elements[1].rev+=1;
  assert.throws(()=>p.undo(actor),{code:'UNDO_CONFLICT'});
});

test('only a claimed job can read the bound folder, no path traversal, no silent rebinding or stale files',async t=>{
  const {p,home,srv,post}=await setup(t);
  const dir=path.join(home,'素材'), sub=path.join(dir,'资料');
  fs.mkdirSync(sub,{recursive:true});
  const file=path.join(sub,'brief.md');
  fs.writeFileSync(file,'实测数据');
  fs.writeFileSync(path.join(dir,'picture.jpg'),photo);
  for(const n of ['auth.json','token.txt','.private.txt','run.cmd'])fs.writeFileSync(path.join(dir,n),'hidden');
  assert.equal((await post('materials',{action:'bind',dir},{'x-zppt-client':'mcp'})).status,403);
  assert.equal((await post('save-copy',{},{origin:'https://example.invalid'})).status,403);
  const result=await (await post('materials',{action:'bind',dir})).json();
  const ref=result.source.ref;
  assert.equal(result.total,2);
  const item=result.items.find(i=>i.name==='brief.md');
  assert.equal(item.relative,'资料/brief.md');
  p.heartbeat({agent_id:'codex',state:'idle',session_id:'unit'},'bridge');
  const j=p.createJob({instruction:'读取素材',slide_id:'s1',routing:{mode:'manual',target_agent_id:'codex'},material_ref:ref});
  assert.ok(!JSON.stringify(j).includes(home));
  const call=(action,extra)=>p.materials.forJob(p,j,{action,agent_id:'codex',...extra});
  await assert.rejects(call('list'),{code:'FORBIDDEN'});
  const got=p.claimNext('codex','unit');
  assert.equal(got.context.materials.ref,ref);
  await assert.rejects(call('list',{agent_id:'another'}),{code:'FORBIDDEN'});
  assert.equal((await call('list',{query:'资料'})).total,1);
  assert.equal((await call('read',{file_id:item.id})).text,'实测数据');
  await assert.rejects(call('read',{file_id:'../brief.md'}),{code:'NOT_FOUND'});
  const asset=await call('asset',{file_id:result.items.find(i=>i.kind==='image').id});
  assert.ok(mediaEvidence(p)(asset.src));
  const tools=await projectTools(srv.info,p,()=>({job:j.id,thread:'t',turn:'turn',session:'unit'}));
  try {
    const invoke=(tool,args)=>tools.invoke({tool,arguments:args,threadId:'t',turnId:'turn'});
    const r=await invoke('zppt_workspace_files',{action:'read',file_id:item.id});
    assert.ok(r.success);assert.match(r.contentItems[0].text,/实测数据/);
    const prepared=await invoke('zppt_label_parts',{slide_id:'s1',labels:[{title:'接口',ax:550,ay:400,bx:270,by:180}]});
    assert.ok(prepared.success);
    assert.equal(JSON.parse(prepared.contentItems[0].text).ops.length,3);
  }finally{await tools.close();}
  fs.appendFileSync(file,'changed');
  await assert.rejects(call('read',{file_id:item.id}),{code:'NOT_FOUND'});
  await p.materials.bind(dir);
  await assert.rejects(call('list'),{code:'FORBIDDEN'});
  p.materials.detach();assert.equal(p.materials.info(),null);
});

test('batch accepts 100 documents, API shares excerpts only after consent, inserts only explicitly attached media',async t=>{
  const {p}=await setup(t);
  const limits=attachmentLimits({});
  assert.equal(limits.job_count,100);
  const ids=[];
  for(let i=0;i<100;i++)ids.push((await p.attachments.add(Buffer.from('引言内容 '+i),i+'.txt')).id);
  assert.equal(p.attachments.forJob(ids).length,100);
  const pic=await p.attachments.add(photo,'test.jpg');
  assert.throws(()=>p.attachments.forJob([...ids,pic.id]),{code:'TOO_MANY'});
  let calls=0;
  const a=new ApiAgent(async(url,options)=>{
    calls++;
    const sent=JSON.parse(options.body).messages;
    assert.match(sent[1].content,/引言内容/);
    assert.ok(!sent[1].content.includes(photo.subarray(0,60).toString('base64')));
    const ops=[{op:'add_slide',slide_id:'s2'},{op:'add_element',slide_id:'s2',element:{
      type:'image',x:0,y:0,w:1280,h:720,src:pic.id,fit:'cover'}}];
    return Response.json({choices:[{message:{content:JSON.stringify({summary:'添加主图',ops})}}]});
  });
  const input={action:'propose',base:'https://example.invalid/v1',model:'mock',key:'test-only-secret',
    revision:p.deck.revision,scope:{kind:'deck'},instruction:'增加一页',attachments:[ids[0],pic.id]};
  await assert.rejects(a.handle(p,input),/接收方/);assert.equal(calls,0);
  const plan=await a.handle(p,{...input,share:true});
  assert.equal(p.deck.slides.length,1);
  await a.handle(p,{action:'apply',id:plan.id});
  assert.equal(p.deck.slides.length,2);
  assert.deepEqual(fs.readFileSync(p.resolveAsset(p.deck.slides[1].elements[0].src)),photo);
  await Promise.all(ids.map(id=>p.attachments.extraction(id)));
});
