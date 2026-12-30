import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createPptMcp} from '../src/mcp.js';
import {client} from '../src/client.js';
import {startServer} from '../src/server.js';
import {encodePng} from '../src/components/png.js';
import {comparePng} from '../src/export/compare-png.js';
import {captureBrowser,settlePage,withPage} from '../src/render/print-browser.js';
import {findChrome,screenshotSlide} from '../src/render/screenshot.js';
import {launchBrowser} from './helpers/browser.js';

const chrome=findChrome();
const browserTest={skip:!chrome,timeout:45000};
const remove=dir=>fs.rm(dir,{recursive:true,force:true,maxRetries:5});
async function profile(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-render-test-'));
  t.after(()=>remove(dir));
  return dir;
}
function checkFailure(stage,match){
  return error=>{
    assert.equal(error.code,'INVALID');
    assert.equal(error.details.stage,stage);
    assert.match(error.message,match);
    assert.doesNotMatch(JSON.stringify(error.toJSON()),/private-|127\.0\.0\.1|token=|:\\/);
    return true;
  };
}

test('browser launch errors omit paths and pre-cancelled jobs do not launch',async t=>{
  const dir=await profile(t);
  const options={dir,chrome:path.join(dir,'private-browser.exe')};
  await assert.rejects(withPage(options,()=>assert.fail()),checkFailure('startup',/启动/));
  await assert.rejects(withPage({...options,signal:AbortSignal.abort()},()=>assert.fail()),{code:'CANCELLED'});
});

test('a stalled renderer shell recovers from the installed modules and captures the right slide without the desktop',browserTest,async t=>{
  let navigation=0,authorized=0,leaked=false;
  const srv=http.createServer((req,res)=>{
    if(req.url.startsWith('/render?')){
      navigation++;
      res.writeHead(200,{'content-type':'text/html'}).end('<body><div id="stage"></div></body>');
      return;
    }
    if(req.url==='/api/projects/album/slides/one/render.json'||req.url==='/api/fonts'){
      if(req.headers['x-zppt-token']!=='private-token')return res.writeHead(401).end();
      authorized++;
      return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(
        req.url==='/api/fonts'?{fonts:[]}:{theme:{colors:{background:'ffffff'},fontFace:'Arial'},slide:{id:'one',background:'22AA66',elements:[]}}));
    }
    if(req.headers['x-zppt-token'])leaked=true;
    res.writeHead(404).end();
  });
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  t.after(()=>srv.close());
  const png=await screenshotSlide({port:srv.address().port,token:'private-token',project:'album',slide:'one'});
  assert.equal(navigation,1);assert.equal(authorized,2);assert.equal(leaked,false);
  assert.ok(comparePng(encodePng(1280,720,()=>[34,170,102,255]),png).changedFraction<.005);
});

test('zppt_render_slide captures the requested page while Studio has the three-page deck open',browserTest,async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-three-pages-'));
  const server=await startServer({port:0,home,writeInfo:false});
  const studio=await launchBrowser();
  const mcp=createPptMcp({connection:client(server.info)});
  const agent=new Client({name:'render-test',version:'1.0.0'});
  t.after(async()=>{
    await agent.close();
    await mcp.close();
    await studio.close();
    await server.close();
    await remove(home);
  });
  const project=server.store.create({id:'test',title:'private-title'});
  const green=()=>[0,255,0,255];
  const src=project.addAsset('private-sample.png',encodePng(16,9,green));
  project.apply({actor:{kind:'human',id:'studio'},ops:[
    {op:'add_slide',slide_id:'red',background:'FF0000'},
    {op:'add_slide',slide_id:'green',background:{image:src}},
    {op:'add_slide',slide_id:'blue',background:'0000FF'}
  ]});
  await studio.page.goto(server.info.url+'/?project=test');
  await studio.page.front();
  await studio.page.waitFor("document.querySelectorAll('#railList .thumb').length===3",{timeout:12000});
  await studio.page.eval("document.querySelector('#railList .frame').focus()");
  await studio.page.press('ArrowDown');
  await studio.page.waitFor("document.querySelector('[data-id=green] .frame[aria-current=true]')?.getAttribute('aria-label')?.startsWith('第 2 页')");
  const [a,b]=InMemoryTransport.createLinkedPair();
  await mcp.connect(b);
  await agent.connect(a);
  const render=slide_id=>agent.callTool({name:'zppt_render_slide',arguments:{project:'test',slide_id}});
  const result=await render('green');
  const image=result.content[0];
  assert.equal(image.mimeType,'image/png');
  const png=Buffer.from(image.data,'base64');
  assert.ok(comparePng(encodePng(1280,720,green),png).changedFraction<.005);

  await fs.writeFile(project.resolveAsset(src),'private-broken-image');
  for(const [id,stage] of [['green','media'],['private-missing','project']]){
    const failure=await render(id);
    assert.equal(failure.isError,true);
    const {error}=JSON.parse(failure.content[0].text);
    assert.equal(error.stage,stage);
    assert.doesNotMatch(JSON.stringify(error),/private-|token=|127\.0\.0\.1/);
    assert.ok(!JSON.stringify(error).includes(server.info.token));
  }
});

test('stalled animation frames fall back after layout and HTTP failures only expose status',browserTest,async t=>{
  const requests=[];
  const srv=http.createServer((req,res)=>{
    requests.push({url:req.url,authorized:req.headers['x-zppt-token']==='private-token'});
    if(req.url.startsWith('/unavailable'))return res.writeHead(503).end();
    if(req.url==='/api/projects/sample')return res.writeHead(302,{location:'/other'}).end();
    if(req.url!=='/render')return res.end('ok');
    res.writeHead(200,{'content-type':'text/html'});
    res.end(`<body><div id="stage" class="zp-stage">Rendered</div><script>
      window.requestAnimationFrame=()=>0;
      fetch('/api/projects/sample').then(()=>document.body.dataset.ready='1');
    </script>`);
  });
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  t.after(()=>srv.close());
  const base='http://127.0.0.1:'+srv.address().port;
  const options={chrome,stage:true,width:640,height:360,token:'private-token'};
  const png=await captureBrowser({...options,dir:await profile(t),url:base+'/render'});
  assert.equal(png.readUInt32BE(16),640);
  assert.deepEqual(requests.filter(r=>r.authorized),[{url:'/api/projects/sample',authorized:true}]);
  assert.ok(requests.some(r=>r.url==='/other'));
  await assert.rejects(captureBrowser({...options,dir:await profile(t),url:base+'/unavailable?token=private-query'}),
    checkFailure('navigation',/HTTP 503/));
});

test('font, screenshot, frozen compositor and cancellation failures stay distinct',browserTest,async t=>{
  const controller=new AbortController();
  await assert.rejects(withPage({chrome,dir:await profile(t),signal:controller.signal},async call=>{
    await call('Runtime.evaluate',{expression:`Object.defineProperty(document,"fonts",{
      value:{ready:Promise.reject(new Error("private-font"))},configurable:true})`});
    await assert.rejects(settlePage(call),checkFailure('fonts',/字体/));
    await assert.rejects(call('Page.captureScreenshot',{format:'private-format'}),checkFailure('screenshot',/截取/));
    setTimeout(()=>controller.abort('private-reason'),50);
    await call('Runtime.evaluate',{expression:'new Promise(()=>{})',awaitPromise:true},'frame');
  }),{code:'CANCELLED'});
  await assert.rejects(withPage({chrome,dir:await profile(t)},call=>
    call('Runtime.evaluate',{expression:'new Promise(()=>{})',awaitPromise:true},'frame')),
    checkFailure('frame',/画面就绪超时/));
});
