import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {createExample,human} from '../scripts/design-hub-example.mjs';
import {hash,unpack,blank,raster} from '../src/hub/codec.js';
import {launchBrowser} from './helpers/browser.js';

test('mixed media keeps each photo permission attached to the selected asset and plays the approved movie', {timeout:45000}, async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-video-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  const c=client(srv.info);
  let browser;
  try {
    const project='mixed';
    await c.create(project,'视频与两张照片');
    const add=async file=>{
      const bytes=fs.readFileSync(file);
      return (await c.asset(project,path.basename(file),bytes)).src;
    };
    const src=await add('previews/tutorials/tut-b7/assets/tide.mp4');
    const poster=await add('previews/tutorials/tut-b7/assets/tide.jpg');
    const photo='previews/showcase/m-0eeee9b3f3f5a6.jpg';
    const first=await add(photo);
    const second=await add('previews/tutorials/tut-b2/assets/forest5-b6aff505.jpg');
    const place=element=>({op:'add_element',slide_id:'intro',element});
    await c.apply(project,{actor:human,ops:[
      {op:'add_slide',slide_id:'intro'},
      place({id:'film',type:'video',src,poster,x:0,y:0,w:1280,h:720,muted:true,loop:true,fit:'cover'}),
      place({id:'left',type:'image',src:first,x:50,y:50,w:240,h:160,fit:'cover'}),
      place({id:'right',type:'image',src:second,x:990,y:50,w:240,h:160,fit:'cover'}),
    ]});
    const options={project,revision:1};
    const preview=await c.buildTemplate(options);
    const approved=preview.images.find(m=>m.preview===first);
    const draft=await c.buildTemplate({...options,licenses:{
      video1:{confirmed:true,credit:'Zuvo',license:'自制'},
      [approved.key]:{confirmed:true,credit:'Unsplash · photo-1506905925346-21bda4d32df4',license:'Unsplash License'},
    }});
    const pkg=unpack(await c.downloadTemplate(draft.id));
    const [,left,right]=pkg.scene.slides[0].elements;
    assert.ok(left.src.includes(hash(raster(fs.readFileSync(photo)).bytes)));
    assert.ok(right.src.includes(hash(blank)));
    browser=await launchBrowser({width:960,height:540});
    if(!browser)return t.skip('Chromium unavailable');
    const page=browser.page;
    await page.goto(srv.info.url+'/present?template='+draft.id+'&preview=1');
    const video="document.querySelector('#stage video')";
    await page.waitFor(video+'?.readyState >= 2');
    const from=await page.eval(video+'.currentTime');
    const to=await page.waitFor('(()=>{const v='+video+';return v?.muted && v.loop && !v.paused && v.currentTime > '+(from+0.35)+' && v.currentTime})()');
    assert.deepEqual(page.errors,[]);
    if(process.env.ZUVO_TEST_OUTPUT){
      const dir=process.env.ZUVO_TEST_OUTPUT;
      await page.screenshot(path.join(dir,'video.png'));
      fs.writeFileSync(path.join(dir,'video.json'),JSON.stringify({from,to,muted:true,loop:true}));
    }
  }finally{
    await browser?.close();
    await srv.close();
    fs.rmSync(home,{recursive:true,force:true,maxRetries:6});
  }
});

test('Chromium renders all sanitized slides identically from the scene and sandbox workflow', {timeout:45000}, async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-render-'));
  const srv=await startServer({home,port:0,writeInfo:false});
  const b=await launchBrowser({width:960,height:540});
  try{
    if(!b)return t.skip('Chromium unavailable');
    const p=b.page;
    const {draft}=await createExample(client(srv.info));
    const shots=[];
    await p.goto(srv.info.url+'/studio/style.css');
    await p.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    for(const mode of ['scene','replay']){
      const pixels=[];
      for(let i=1;i<=draft.pages;i++){
        await p.goto(srv.info.url+'/present?template='+draft.id+'&mode='+mode+'&slide='+i+'&preview=1');
        await p.waitFor("document.querySelector('#stage')?.dataset.slide==='s"+i+"'");
        await p.eval("(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,a=>a.decode()));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true})()");
        const {data}=await p.send('Page.captureScreenshot',{format:'png'});
        const png=Buffer.from(data,'base64');
        assert.ok(png.length>35000);
        if(process.env.ZUVO_TEST_OUTPUT){
          fs.mkdirSync(process.env.ZUVO_TEST_OUTPUT,{recursive:true});
          fs.writeFileSync(path.join(process.env.ZUVO_TEST_OUTPUT,mode+'-'+i+'.png'),png);
        }
        pixels.push(hash(png));
      }
      shots.push(pixels);
    }
    assert.deepEqual(shots[0],shots[1]);
    assert.equal(new Set(shots[0]).size,draft.pages);
    assert.deepEqual(p.errors,[]);
    if(process.env.ZUVO_TEST_OUTPUT)fs.writeFileSync(path.join(process.env.ZUVO_TEST_OUTPUT,'render-hashes.json'),JSON.stringify(shots,null,2));
  }finally{
    await b?.close();await srv.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:6});
  }
});
