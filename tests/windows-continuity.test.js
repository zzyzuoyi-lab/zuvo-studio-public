import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carryShowcase } from '../desktop/windows/carry-showcase.mjs';
import { createShowcase } from '../src/showcase.js';
import { startServer } from '../src/server.js';
import { launchBrowser } from './helpers/browser.js';

const root=fileURLToPath(new URL('../', import.meta.url));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
function homes(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gallery-upgrade-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const source=path.join(dir,'existing'), target=path.join(dir,'new');
  const pack=path.join(source,'.zppt','showcase');
  fs.mkdirSync(pack,{recursive:true});
  const index={};
  for(const [id,name] of [['t011-ridge','云海之上'],['t027','潮汐之间']]){
    // Exercise discovery and ordering with synthetic copies of public test
    // data. The actual local pack is checked separately on Windows.
    for (const ext of ['jpg','json']) fs.copyFileSync(path.join(root,'previews/showcase/t009.'+ext),path.join(pack,id+'.'+ext));
    index[id.slice(0,4).toUpperCase()]=[{id,name,count:2}];
  }
  fs.writeFileSync(path.join(pack,'index.json'),JSON.stringify(index));
  fs.writeFileSync(path.join(pack,'unrelated.txt'),'not gallery data');
  return {source,target,pack};
}

test('desktop and Lite packaging preserve the service-first launcher and gallery',()=>{
  const launcher=read('desktop/windows/launch.mjs');
  const cmd=read('desktop/windows/Start Zuvo Studio.cmd');
  assert.ok(cmd.includes('%ProgramFiles%\\nodejs\\node.exe'));
  assert.ok(cmd.includes('%~dp0app\\node.exe'));
  assert.ok(cmd.includes('desktop\\windows\\launch.mjs'));
  assert.match(launcher,/digest\(process\.execPath\)===digest\(included\)/);
  assert.match(launcher,/host\.mjs.*--desktop/);
  assert.match(read('desktop/windows/host.mjs'),/--workspace-service/);
  assert.match(read('desktop/windows/host.mjs'),/fallbackToFreePort:\s*true/);
  for (const script of ['desktop/windows/build.ps1','desktop/windows/lite-build.mjs']){
    assert.match(read(script),/carry-showcase\.mjs/);
    assert.match(read(script),/previews/);
    assert.match(read(script),/'LICENSE','THIRD_PARTY_NOTICES\.md'/);
  }
  assert.match(read('desktop/windows/build.ps1'),/Start Zuvo Studio\.cmd/);
  assert.match(read('desktop/windows/lite-build.mjs'),/ZCOOL XiaoWei/);
});

test('Windows Setup checks the selected directory and leaves portable workspaces alone',()=>{
  const setup=read('desktop/windows/installer.nsi').replaceAll('\r\n','\n');
  const init=setup.slice(setup.indexOf('Function .onInit'),setup.indexOf('Function un.onInit'));
  assert.doesNotMatch(init,/CheckOpen/);
  assert.doesNotMatch(init,/F:\\Apps/);
  assert.match(init,/\\app\\desktop\\windows\\host\.mjs/);
  assert.match(setup,/MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDestination/);
  const install=setup.slice(setup.indexOf('Function CheckDestination'),setup.indexOf('Section "Uninstall"'));
  assert.match(install,/CreateDirectory "\$INSTDIR"\s+IfErrors no_write/);
  assert.match(install,/GetTempFileNameW[^]*?FileWrite[^]*?Delete "\$3"/);
  assert.match(install,/check-files\.nsh/);
  assert.match(install,/Section\s+.*\s+Call CheckDestination\s+ClearErrors\s+SetOutPath "\$INSTDIR"\s+IfErrors install_failed/);
  assert.match(setup,/AllowSkipFiles off/);
  assert.match(read('desktop/windows/build.ps1'),/check-files\.nsh/);
  for (const guard of ['runtime\\portable.host','desktop\\windows\\portable.mjs','!insertmacro CheckOpen']) {
    assert.ok(install.includes(guard) && install.indexOf(guard)<install.indexOf('File /r'));
  }
  assert.match(setup,/CreateFileW\(w "\$INSTDIR\\Zuvo Studio\.exe"/);
  assert.match(setup,/Function un\.onInit[^]*?!insertmacro CheckOpen[^]*?FunctionEnd/);
  assert.doesNotMatch(setup,/RMDir\s+\/r/i);
  assert.match(setup,/desktop\\windows\\launch\.mjs/);
});

test('a busy remembered port falls back to a free loopback port without taking over another service',async t=>{
  const {source,target}=homes(t);
  const owner=await startServer({home:source,port:0});
  const port=owner.info.port;
  try {
    await assert.rejects(startServer({home:target,port}), e=>['EADDRINUSE','EACCES'].includes(e.code));
    const next=await startServer({home:target,port,fallbackToFreePort:true});
    try {
      const saved=JSON.parse(fs.readFileSync(path.join(target,'.zppt','server.json'),'utf8'));
      assert.notEqual(saved.port,port);
      assert.equal(saved.port,next.server.address().port);
      assert.equal(next.server.address().address,'127.0.0.1');
      for (const s of [owner,next]){
        const check=await fetch(s.info.url+'/api/health');
        assert.equal((await check.json()).instance,s.info.instance);
      }
    } finally { await next.close(); }
  } finally { await owner.close(); }
});

test('Windows listen EACCES retries only once, and filesystem access errors are not port errors',async t=>{
  const {target:home}=homes(t);
  const listen=http.Server.prototype.listen;
  const calls=[];
  let syscall='listen', blockFallback=false;
  t.mock.method(http.Server.prototype,'listen',function(port,host){
    calls.push(port);
    if (!port && !blockFallback) return listen.call(this,port,host);
    const error=Object.assign(new Error('Access denied'),{code:'EACCES',syscall,address:host,port});
    process.nextTick(()=>this.emit('error',error));
    return this;
  });
  const opts={home,port:51001,fallbackToFreePort:true};
  const service=await startServer(opts);
  try { assert.deepEqual(calls.splice(0),[opts.port,0]); }
  finally { await service.close(); }
  blockFallback=true;
  await assert.rejects(startServer(opts),{code:'EACCES'});
  assert.deepEqual(calls.splice(0),[opts.port,0]);
  syscall='open';
  await assert.rejects(startServer(opts),{code:'EACCES'});
  assert.deepEqual(calls,[opts.port]);
});

test('local gallery upgrade copies referenced assets only, detects conflicts and works twice',t=>{
  const {source,target,pack}=homes(t);
  const destination=path.join(target,'.zppt','showcase');
  const result=carryShowcase(source,target,root);
  assert.equal(result.local,2);assert.equal(result.files,5);
  assert.equal(fs.existsSync(path.join(destination,'unrelated.txt')),false);
  assert.deepEqual(carryShowcase(source,target,root),result);
  assert.ok(createShowcase(root,target).catalog().get('T011').some(s=>s.id==='t011-ridge'));
  const cover=path.join(destination,'t027.jpg');
  fs.writeFileSync(cover,'local change');
  assert.throws(()=>carryShowcase(source,target,root),/differs/);
  assert.equal(fs.readFileSync(cover,'utf8'),'local change');
  fs.writeFileSync(path.join(pack,'index.json'),JSON.stringify({T011:[{id:'../file'}]}));
  assert.throws(()=>carryShowcase(source,target,root),/Invalid/);
});

test('preferred gallery opens the actual study, including the three distinct city scenes', {timeout:50000}, async t=>{
  const {source,target}=homes(t);
  carryShowcase(source,target,root);
  const server=await startServer({home:target,port:0,writeInfo:false});
  t.after(()=>server.close());
  server.store.create({id:'gallery-check',title:'Test'});
  const browser=await launchBrowser({width:1440,height:900});
  if(!browser)return t.skip('Chromium unavailable');
  try{
    const p=browser.page;
    await p.goto(server.info.url+'/?project=gallery-check&library=motion');
    await p.waitFor("document.querySelectorAll('.lib-card[data-study]').length>=15");
    const ids=await p.eval("Array.from(document.querySelectorAll('.lib-card')).slice(0,15).map(n=>n.dataset.study)");
    assert.deepEqual(ids,['t011-ridge','t027','t026','t009-tide','t010','t014','t016','t028','t035','t038','t039','t040','t041','t041','t041']);
    await p.waitFor("document.querySelectorAll('.lib-scene .zp-stage').length===3");
    for (const n of [1,2,3]){
      await p.eval(`document.querySelector('.lib-card[data-scene="${n}"]').click()`);
      await p.waitFor(`document.querySelector('.lib-detail iframe')?.style.opacity==='1' && document.querySelector('.lib-detail iframe').contentWindow.libraryPlayer.state().page===${n+1}`);
      await p.clickSel('[data-back]');
    }
    assert.equal(await p.eval("document.querySelectorAll('.lib-detail iframe').length"),0);
  } finally{await browser.close();}
});
