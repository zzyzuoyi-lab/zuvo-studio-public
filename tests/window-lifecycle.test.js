import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import {windowSavePicker} from '../src/app/save-copy.js';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {claimWindow, browserWindows} from '../src/app/window-owner.js';
import {startServer} from '../src/server.js';
import {serverInfoPath} from '../src/config.js';
import {client} from '../src/client.js';
import {findChrome, launchBrowser} from './helpers/browser.js';

test('simultaneous launchers share one owner, activate it, then release the name',async()=>{
  const endpoint=(process.platform==='win32'?'\\\\.\\pipe\\':os.tmpdir()+'/')+'zuvo-'+randomUUID();
  let focus=0;
  const launch=()=>claimWindow(()=>focus++,endpoint);
  const owners=(await Promise.all([launch(),launch(),launch(),launch()])).filter(Boolean);
  try {
    assert.equal(owners.length,1);
    assert.equal(focus,3);
  } finally { await Promise.all(owners.map(o=>o.close())); }
  const next=await launch();
  assert.ok(next);
  await next.close();
});

test('Lite also times out when the browser never opens',async()=>{
  let ended=0;
  const tracker=browserWindows(()=>ended++,{startup:15});
  await pause(60);
  assert.equal(ended,1);
  tracker.close();
});

test('same-window presentation preserves the draft, reload keeps Lite alive and leaving releases the port',
  {skip:!findChrome() && 'requires Chromium',timeout:50000},async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-windows-'));
  let browser,srv,arrivals=0,stopped=false;
  const tracker=browserWindows(()=>srv.shutdown('last-window'),{startup:30000,grace:1200});
  const windowTracker={...tracker,attach(res){arrivals++;tracker.attach(res)}};
  const wait=async condition=>{
    for(let i=0;i<120;i++){if(condition())return;await pause(50)}
    assert.fail('window lifecycle timed out');
  };
  try {
    srv=await startServer({home,port:0,windowTracker,onShutdown:()=>{stopped=true}});
    const c=client(srv.info);
    await c.create('draft','窗口');
    await c.apply('draft',{actor:{kind:'human',id:'studio'},ops:[
      {op:'add_slide',slide_id:'s1'},
      {op:'add_element',slide_id:'s1',element:{id:'title',type:'text',x:40,y:40,w:400,h:90,text:'一页',fontSize:60}}
    ]});
    browser=await launchBrowser({width:1440,height:900});
    const {page}=browser,url=srv.info.url+'/?project=draft';
    await page.goto(srv.info.url+'/studio/style.css');
    await page.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    await page.goto(url);
    await wait(()=>arrivals===1);
    await page.goto(url);
    await wait(()=>arrivals>=2);
    await page.waitFor("!!document.querySelector('#stage .zp-el')",{timeout:12000});
    await page.eval("document.querySelector('#composerInput').value='未发送';document.querySelector('#presentBtn').click()");
    await page.waitFor("!!document.querySelector('.presentation-window iframe')?.contentDocument?.querySelector('#stage .zp-el')");
    await pause(1300);
    assert.equal(stopped,false);
    await page.eval("document.querySelector('.presentation-window iframe').contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    await page.waitFor("!document.querySelector('.presentation-window')");
    assert.equal(await page.eval("document.querySelector('#composerInput').value"),'未发送');
    await page.goto('about:blank');
    await wait(()=>stopped);
    assert.equal(JSON.parse(fs.readFileSync(serverInfoPath(home),'utf8')).pid,null);
    const reuse=net.createServer();
    await new Promise((resolve,reject)=>reuse.once('error',reject).listen(srv.info.port,'127.0.0.1',resolve));
    await new Promise(resolve=>reuse.close(resolve));
  } finally {
    tracker.close();
    await browser?.close();
    await srv?.close();
    fs.rmSync(home,{force:true,recursive:true});
  }
});

test('only the current desktop save request accepts a destination, including after cancellation',async()=>{
  const win=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  const pick=windowSavePicker(win);
  const request=()=>{
    const [cmd,id,encoded]=win.stdin.read().toString().trim().split('\t');
    assert.equal(cmd,'save');
    assert.equal(Buffer.from(encoded,'base64').toString(),'标题.pptx');
    return id;
  };
  const a=pick('','标题.pptx');
  const first=request();
  assert.equal(await pick('','标题.pptx'),null);
  win.stdout.write('save\t'+first+'\tcancel\r\n');
  assert.equal(await a,null);
  const b=pick('','标题.pptx');
  const second=request();
  assert.notEqual(first,second);
  win.stdout.write('save\t'+first+'\tcancel\n');
  const file=path.join(os.tmpdir(),'另存 标题.pptx');
  win.stdout.write('save\t'+second+'\t'+Buffer.from(file).toString('base64')+'\r\n');
  assert.equal(await b,file);
  const ac=new AbortController();
  const c=pick('','标题.pptx',ac.signal);
  ac.abort();
  assert.equal(await c,null);
  const d=pick('','标题.pptx');
  win.emit('exit',0);
  assert.equal(await d,null);
  assert.equal(await pick('','标题.pptx'),null);
  win.stdin.end();win.stdout.end();
});

test('Export stops spinning before Save As and accepts an immediate retry after cancel',
  {skip:!findChrome() && 'requires Chromium',timeout:45000},async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-picker-'));
  const dest=path.join(home,'再次保存.pptx');
  let browser,srv,reply;
  const chooseSave=()=>new Promise(resolve=>{reply=resolve});
  try{
    srv=await startServer({home,port:0,writeInfo:false,chooseSave});
    const c=client(srv.info);
    await c.create('demo','导出');
    await c.apply('demo',{actor:{kind:'human',id:'studio'},ops:[
      {op:'add_slide',slide_id:'s1'},
      {op:'add_element',slide_id:'s1',element:{id:'title',type:'text',x:40,y:40,w:400,h:90,text:'标题',fontSize:60}}
    ]});
    browser=await launchBrowser({width:1440,height:900});
    const {page}=browser;
    await page.goto(srv.info.url+'/studio/style.css');
    await page.eval("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    await page.goto(srv.info.url+'/?project=demo');
    await page.waitFor("!!document.querySelector('#stage .zp-el')",{timeout:12000});
    await page.eval("window.chrome.webview={};window.exportsDone=0;addEventListener('zppt:exported',()=>window.exportsDone++);void 0");
    for(const answer of [null,dest]){
      reply=null;
      await page.clickSel('#exportBtn');
      for(let i=0;!reply && i<200;i++)await pause(50);
      assert.equal(typeof reply,'function');
      assert.ok(await page.eval("!!document.querySelector('#exportBtn:disabled:not(.busy)')"));
      reply(answer);
      await page.waitFor("!!document.querySelector('#exportBtn:enabled:not(.busy)')");
      assert.equal(await page.eval('window.exportsDone'),answer?1:0);
      assert.equal(fs.existsSync(dest),!!answer);
      assert.deepEqual(fs.readdirSync(path.join(home,'Exports')),[]);
    }
    assert.equal(fs.readFileSync(dest).subarray(0,2).toString(),'PK');
  }finally{
    reply?.(null);
    await browser?.close();await srv?.close();
    fs.rmSync(home,{force:true,recursive:true});
  }
});
