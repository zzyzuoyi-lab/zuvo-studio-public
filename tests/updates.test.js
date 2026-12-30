import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import JSZip from 'jszip';
import {signManifest,trustedRoot} from '../scripts/sign-updates.mjs';
import {verifyRelease,assetName,manifestName} from '../src/app/update-trust.js';
import {createUpdates,unpackZip,identifyPackage} from '../src/app/studio-updates.js';
import {installTransaction,programEntries} from '../src/app/update-runner.mjs';
import {releaseAsset} from '../src/app/releases.js';
import {startServer} from '../src/server.js';
import {launchBrowser} from './helpers/browser.js';

const version='1.3.9',current='1.3.8';
const sha=data=>createHash('sha256').update(data).digest('hex');
const key=()=>generateKeyPairSync('ed25519').privateKey;
async function folder(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo update '));
  t.after(()=>fs.rm(root,{recursive:true,force:true,maxRetries:5}));
  return root;
}
function packageFiles(v){
  const obj={};
  for(const name of programEntries('lite'))obj[name.includes('.')?name:name+'/sample.txt']=v;
  obj['package.json']=JSON.stringify({name:'zuoyi-ppt',version:v});
  for(const name of ['src/server.js','studio/index.html','studio/app.js','desktop/windows/portable.mjs'])obj[name]=v;
  return obj;
}
async function write(root,name,content){
  const output=path.join(root,name);
  await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,content);
}
async function fixture(t,opts={}){
  const root=await folder(t),home=path.join(root,'Workspace');
  for(const [name,data] of Object.entries(packageFiles(current)))await write(root,name,data);
  await write(home,'projects/held/document.txt','not touched');
  await write(root,'custom.txt','user document');
  const zip=new JSZip();
  const contents=packageFiles(version);
  if(opts.broken)contents['desktop/windows/portable.mjs']='process.exit(23)';
  for(const [name,data] of Object.entries(contents))zip.file('Zuvo Lite/'+name,data);
  const pkg=await zip.generateAsync({type:'nodebuffer'}),name=assetName(version,'lite');
  const privateKey=key(),trust=JSON.stringify(trustedRoot(privateKey));
  const targets={[name]:{length:pkg.length,hashes:{sha256:sha(pkg)}}};
  const manifest=signManifest(privateKey,version,targets);
  const calls=[],controller={};
  const request=async(url,options)=>{
    assert.equal(options.headers.authorization,undefined);
    assert.ok(!options.body);
    calls.push(url);
    if(url.endsWith('releases/latest'))return Response.json({
      tag_name:'v'+version,draft:false,prerelease:false,
      assets:[{name,size:pkg.length,state:'uploaded',digest:'sha256:'+sha(pkg),browser_download_url:'https://evil.invalid/file'},
        ...opts.unsigned?[]:[{name:manifestName,size:JSON.stringify(manifest).length,state:'uploaded'}]]
    });
    if(url.endsWith('/'+manifestName))return Response.json(manifest);
    assert.equal(url,'https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v'+version+'/'+name);
    if(opts.stall)return new Response(new ReadableStream({start(c){
      c.enqueue(pkg.subarray(0,200));
      options.signal.addEventListener('abort',()=>c.error(new Error('stopped')),{once:true});
      controller.finish=()=>{c.enqueue(pkg.subarray(200));c.close();};
    }}));
    return new Response(opts.corrupt?Buffer.alloc(pkg.length):pkg);
  };
  let install,committed=false;
  const updates=createUpdates({root,home,kind:'lite',current,request,trust,runner:async(dir,plan)=>{
    install={dir,plan};
    return {abort(){},commit(){committed=true;}};
  }});
  return {root,home,updates,request,calls,manifest,trust,name,targets,controller,privateKey,
    activation:()=>install,committed:()=>committed};
}
async function until(fn,ms=8000){
  for(let end=Date.now()+ms;Date.now()<end;){if(await fn())return;await wait(25);}
  throw Error('Update state did not settle');
}
async function download(f){
  const u=f.updates;
  const offer=await u.command('check');
  assert.ok(offer.verified&&offer.newer,JSON.stringify(offer));
  assert.equal((await u.command('download',{version:'0.0.1'})).problem,'stale');
  assert.equal((await u.command('download',{version})).phase,'downloading');
  await until(()=>['ready','error'].includes(u.status().phase));
}
test('TUF rejects foreign roots, expiry, mixed metadata and a renamed target',async t=>{
  const f=await fixture(t);
  const check=(data={})=>verifyRelease({trust:f.trust,manifest:f.manifest,name:f.name,version,...data});
  assert.equal((await check()).length,f.targets[f.name].length);
  await assert.rejects(check({trust:JSON.stringify(trustedRoot(key()))}));
  await assert.rejects(check({manifest:signManifest(f.privateKey,version,f.targets,Date.now()-400*86400000)}));
  const tampered=structuredClone(f.manifest);
  tampered.targets.signed.targets[f.name].length++;
  await assert.rejects(check({manifest:tampered}));
  await assert.rejects(check({version:'1.3.10',name:assetName('1.3.10','lite')}));
  await assert.rejects(check({name:assetName(version,'installed')}));
});
test('unsigned releases, unexpected redirect hosts and mismatched archives fail closed',async t=>{
  const unsigned=await fixture(t,{unsigned:true});
  assert.equal((await unsigned.updates.command('check')).error,'unsigned');
  assert.equal((await unsigned.updates.command('download',{version})).problem,'stale');
  for(const location of ['http://github.com/no','https://github.com.evil.invalid/','https://name:secret@github.com/file','https://127.0.0.1/']){
    let n=0;
    await assert.rejects(releaseAsset(version,manifestName,undefined,()=>{n++;return Response.redirect(location);}));
    assert.equal(n,1);
  }
  const f=await fixture(t,{corrupt:true});
  await download(f);
  assert.equal(f.updates.status().error,'integrity');
  assert.ok(!(await fs.readdir(f.root)).some(x=>x.startsWith('.zuvo-update-')));
  assert.equal(f.activation(),undefined);
});
test('download reports progress, supports cancellation, and never activates after an ordinary close',async t=>{
  const f=await fixture(t,{stall:true}),u=f.updates;
  await u.command('check');await u.command('download',{version});
  await until(()=>u.status().received===200);
  assert.ok(u.status().total>200);
  await u.command('cancel');
  await until(()=>u.status().error==='cancelled');
  assert.ok(!(await fs.readdir(f.root)).some(x=>x.startsWith('.zuvo-update-')));
  await u.finish(false);
  assert.ok(!f.committed());
});
test('safe install, startup rollback, partial file lock and post-verification changes preserve workspace',async t=>{
  for(const scenario of ['success','boot','lock','tamper']){
    const f=await fixture(t),u=f.updates;
    assert.equal(await identifyPackage(f.root,f.home,true),'lite');
    await download(f);
    assert.equal(u.status().phase,'ready');
    assert.equal((await u.command('apply',{version},()=>true)).problem,'busy');
    assert.equal((await u.command('apply',{version})).phase,'installing');
    assert.equal(f.committed(),false);
    await u.finish(true);assert.equal(f.committed(),true);
    const {dir,plan}=f.activation();
    if(scenario==='tamper')await write(dir,'ready/src/server.js','changed');
    const boots=[];
    const state=await installTransaction(dir,plan,{
      async launch(root,kind,report){boots.push(report);return scenario==='boot'&&report==='updated'?'failed':'ready';},
      async rename(a,b){if(scenario==='lock'&&a.endsWith(path.join('ready','studio')))throw Error('locked');await fs.rename(a,b);}
    });
    assert.equal(state,scenario==='success'?'updated':'rolled-back');
    assert.equal(boots.at(-1),state);
    for(const [name,data]of Object.entries(packageFiles(scenario==='success'?version:current)))
      assert.equal(await fs.readFile(path.join(f.root,name),'utf8'),data,scenario+' '+name);
    assert.equal(await fs.readFile(path.join(f.home,'projects/held/document.txt'),'utf8'),'not touched');
    assert.equal(await fs.readFile(path.join(f.root,'custom.txt'),'utf8'),'user document');
  }
});
test('the archive cannot write user files or traverse paths',async t=>{
  const root=await folder(t),archive=path.join(root,'bad.zip');
  for(const name of ['Zuvo Lite/../bad','Zuvo Lite/Workspace/note','Zuvo Lite/src/CON','Zuvo Lite/src/bad:stream','Zuvo Lite/src/foo\\bar']){
    const zip=new JSZip();zip.file(name,'payload');
    await fs.writeFile(archive,await zip.generateAsync({type:'nodebuffer'}));
    await assert.rejects(unpackZip(archive,path.join(root,'ready'),'lite',new AbortController().signal));
  }
  assert.deepEqual(await fs.readdir(root),['bad.zip']);
});
test('the detached updater recovers a signed release whose new host exits before the editor loads',{timeout:40000},async t=>{
  const f=await fixture(t,{broken:true});
  await write(f.root,'desktop/windows/portable.mjs',[
    "import fs from 'node:fs';",
    "fs.writeFileSync('rollback-result.txt',process.env.ZUVO_UPDATE_BOOT);",
    "process.send('editor-ready');"
  ].join('\n'));
  await download(f);
  await f.updates.command('apply',{version});
  const {dir,plan}=f.activation();
  const source=new URL('../src/app/update-runner.mjs',import.meta.url).href;
  const script="import {prepareRunner} from "+JSON.stringify(source)+";"+
    "const child=await prepareRunner(process.argv[1],JSON.parse(process.argv[2]));await child.commit();process.exit(0);";
  await promisify(execFile)(process.execPath,['--input-type=module','-e',script,dir,JSON.stringify(plan)],{windowsHide:true,timeout:18000});
  await until(()=>fs.readFile(path.join(dir,'complete'),'utf8').then(s=>s==='rolled-back',()=>false),14000);
  assert.equal(await fs.readFile(path.join(f.root,'rollback-result.txt'),'utf8'),'rolled-back');
  assert.equal(await fs.readFile(path.join(f.root,'src/server.js'),'utf8'),current);
  assert.equal(await fs.readFile(path.join(f.home,'projects/held/document.txt'),'utf8'),'not touched');
});
test('only same-origin Studio can trigger upgrades and all projects participate in the busy check',async t=>{
  const f=await fixture(t),api=await startServer({home:f.home,port:0,updates:f.updates,writeInfo:false});
  t.after(()=>api.close());
  const call=(action,extra={},input={version})=>fetch(api.info.url+'/api/updates/'+action,{method:'POST',
    headers:{origin:api.info.url,'x-zppt-token':api.info.token,'x-zppt-client':'studio',...extra},body:JSON.stringify(input)});
  for(const h of [{origin:'https://not-studio.invalid'},{'x-zppt-client':'bridge'},{'x-zppt-token':''}])
    assert.ok([401,403].includes((await call('download',h)).status));
  assert.equal((await call('apply',{}, {url:'file:///untrusted.exe'})).status,400);
  assert.equal(f.calls.length,0);
  await download(f);
  const other=api.store.create({id:'unopened',title:'Other'});
  const j=other.createJob({instruction:'pending',scope_kind:'deck'});
  assert.equal((await (await call('apply')).json()).problem,'busy');
  other.cancelJob(j.id);
  assert.equal((await (await call('apply')).json()).phase,'installing');
  assert.equal((await fetch(api.info.url+'/api/projects',{method:'POST',headers:{'x-zppt-token':api.info.token},body:'{}'})).status,409);
  await f.updates.finish(false);
  assert.equal(f.committed(),false);
});
test('real Studio UI displays signed release, preserves draft, then updates without opening an external page',{timeout:45000},async t=>{
  const browser=await launchBrowser({width:1320,height:810});
  if(!browser)return t.skip('Chromium unavailable');
  const f=await fixture(t,{stall:true}),api=await startServer({home:f.home,port:0,updates:f.updates,writeInfo:false});
  t.after(async()=>{await browser.close();await api.close();await f.updates.finish(false);});
  api.store.create({id:'deck',title:'草稿'});
  const p=browser.page;
  await p.goto(api.info.url+'/studio/style.css');
  await p.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
  await p.goto(api.info.url+'/?project=deck');
  await p.waitFor("!!document.querySelector('#checkUpdate.has-update')",{timeout:12000});
  await p.eval("document.querySelector('#composerInput').value='keep this draft'");
  await p.clickSel('#checkUpdate');
  await p.waitFor("document.querySelector('#releaseAction')?.offsetWidth");
  assert.equal(await p.eval("document.querySelector('#releaseAction').textContent"),'立即更新');
  if(process.env.ZUVO_UPDATE_EVIDENCE)await p.screenshot(path.join(process.env.ZUVO_UPDATE_EVIDENCE,'available.png'));
  await p.clickSel('#releaseAction');
  await p.waitFor("document.querySelector('#releaseProgress')?.value>0");
  if(process.env.ZUVO_UPDATE_EVIDENCE)await p.screenshot(path.join(process.env.ZUVO_UPDATE_EVIDENCE,'progress.png'));
  f.controller.finish();
  await p.waitFor("document.querySelector('#releaseState').textContent.includes('草稿')");
  assert.equal(await p.eval("document.querySelector('#composerInput').value"),'keep this draft');
  assert.equal(f.activation(),undefined);
  await p.clickSel('#releaseClose');
  await p.eval("document.querySelector('#composerInput').value=''");
  await p.clickSel('#checkUpdate');
  await p.waitFor("document.querySelector('#releaseAction')?.textContent==='安装并重启'");
  await p.clickSel('#releaseAction');
  await until(()=>f.updates.locked);
  assert.equal(f.calls.filter(l=>l.endsWith('.zip')).length,1);
  assert.deepEqual(p.errors,[]);
});
