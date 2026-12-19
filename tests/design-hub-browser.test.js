import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../src/server.js';
import {startCommunity, accounts, members} from '../src/hub/community.js';
import {client} from '../src/client.js';
import {launchBrowser} from './helpers/browser.js';
import {createExample} from '../scripts/design-hub-example.mjs';
const pause=n=>new Promise(r=>setTimeout(r,n));
const proof=process.env.ZUVO_TEST_OUTPUT;
function driver(b){
  const p=b.page;
  const js=code=>p.eval(code);
  const find=sel=>'document.querySelector('+JSON.stringify(sel)+')';
  const wait=sel=>p.waitFor('!!'+find(sel));
  const click=async sel=>{await wait(sel);await p.clickSel(sel);await pause(95);};
  const btn=k=>click('[data-hb="'+k+'"]');
  const set=async(k,v)=>{
    const sel='[data-k="'+k+'"]';await wait(sel);
    await js("(()=>{const e="+find(sel)+";e.value="+JSON.stringify(v)+";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  };
  const shot=async(name,ms=250)=>{
    if(proof){await pause(ms);await p.screenshot(path.join(proof,name+'.png'));}
  };
  const goto=async(server,id)=>{
    await p.goto(server.info.url+'/studio/style.css');
    await js("localStorage.setItem('zppt.guide.seen','1');localStorage.setItem('zppt.tour.offered','1')");
    await p.goto(server.info.url+'/?project='+id);
    await p.waitFor("(async()=>{window.S=(await import('/studio/core.js')).S;return !!S?.connected})()");
    await click('#hubBtn');
    await wait('[data-hb=builder]');
  };
  const login=async token=>{await set('token',token);await btn('login');};
  return {p,js,find,wait,click,btn,set,shot,goto,login};
}
test('two browser windows: author through the tutorial, publish sanitized version, reader stars, downloads and uses reviewed recipe', {timeout:110000},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-hub-browser-'));
  const users=accounts();
  const hub=await startCommunity({root:path.join(root,'network'),users:members(users),port:0});
  const sides=[],browsers=[];
  if(proof)fs.mkdirSync(proof,{recursive:true});
  let active;
  try{
    for(let i=0;i<2;i++){
      const srv=await startServer({home:path.join(root,'client'+i),port:0,writeInfo:false,communityUrl:hub.url});
      sides.push(srv);
      const b=await launchBrowser({width:1490,height:940});
      if(!b)return t.skip('Chrome unavailable');
      browsers.push(b);
    }
    const [one,two]=sides,[a,b]=browsers.map(driver);
    const A=client(one.info),B=client(two.info);
    await createExample(A);
    await B.create('recipient','接收项目');
    await B.apply('recipient',{actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'empty'}]});
    const original=(await A.snapshot('mountain-study')).deck;
    active=a;
    await a.goto(one,'mountain-study');
    await a.btn('tutorial');await a.set('scope','deck');await a.set('name','远山来信');await a.set('category','自然');
    await a.shot('01-builder');await a.btn('extract');await a.wait('[data-k=imgimage1]');
    await a.shot('02-privacy');
    const examples={ve3:'远山来信',ve4:'01',ve5:'沿着云海，寻找晨光落下的地方。',ve8:'雪线之上',ve9:'02',ve10:'翻过山脊时，群峰从云层中浮现。',ve13:'暮色将至',ve14:'03',ve15:'日落后，山谷渐渐安静下来。'};
    for(const [field,text]of Object.entries(examples))await a.set('example'+field,text);
    await a.click('[data-k=imgimage1]');await a.set('creditimage1','Unsplash · photo-1506905925346-21bda4d32df4');
    await a.set('licenseimage1','Unsplash License');await a.set('authorNote','使用共享图片与标题完成章节换侧。');
    await a.btn('save');await a.wait('[data-hb=publish]');
    await a.shot('03-review',450);await a.btn('publish');await a.login(users[0].token);
    await a.wait('[data-hb=confirmPublish]');
    await a.click('[data-k=rights]');await a.click('[data-k=privacy]');
    await a.shot('04-publish',350);
    await a.btn('confirmPublish');await a.wait('[data-hb=update]');
    await a.shot('05-published',350);
    active=b;
    await b.goto(two,'recipient');await b.btn('cloud');await b.login(users[1].token);
    await b.wait('[data-hb=search]');await b.set('query','远山');await b.btn('search');
    await b.wait('.hb-cover .zp-stage');
    await b.shot('06-community',350);await b.click('.hb-item');await b.wait('[data-hb=star]');
    await b.p.waitFor("document.querySelector('.hb-film')?.contentDocument?.querySelector('#stage')?.dataset.slide==='s1'");
    await b.btn('star');await b.p.waitFor("document.querySelector('[data-hb=star]')?.textContent.includes('已收藏')");
    await b.p.waitFor("document.querySelector('.hb-film')?.contentDocument?.querySelector('#stage')?.dataset.slide==='s2'");
    await b.shot('07-detail',900);
    active=a;await a.btn('back');await a.btn('tab-mine');
    await a.p.waitFor("document.querySelector('.hb-sub span')?.textContent.includes('1')");
    active=b;await b.btn('download');await b.wait('[data-hb=install]');
    await b.click('[data-k=reviewed]');await b.btn('install');
    await b.wait('.hb-ok');await b.btn('use');
    await b.set('ve3','冬日来信');await b.set('ve8','海拔两千米');await b.set('ve13','入夜');
    await b.set('tempo','1.25');
    await b.shot('08-use',320);await b.btn('apply');
    await b.p.waitFor("S.projectId!=='recipient'&&S.store.view().slides.length===3&&S.connected");
    const project=await b.js('S.projectId');
    const after=(await B.snapshot(project)).deck;
    assert.equal(after.slides[0].elements[2].text,'冬日来信');
    assert.equal(after.slides[2].transition.duration,920);
    assert.equal(after.slides[2].elements[2].motion.length,2);
    await b.shot('09-native',450);
    const plans=two.store.get(project).designPlans();
    assert.equal(plans.at(-1).recipes[0].verified,true);
    assert.deepEqual((await A.snapshot('mountain-study')).deck,original);
    if(proof){
      const exp=await B.export(project);
      fs.copyFileSync(exp.file,path.join(proof,'reused.pptx'));
      fs.writeFileSync(path.join(proof,'network.json'),JSON.stringify({source:original.revision,client:project,applications:plans.at(-1).recipes,
        native:exp.motion.native,transitions:exp.effects.transitions,skipped:exp.effects.skipped,sourceUnchanged:true},null,2));
    }
    await b.click('#hubBtn');await b.btn('cloud');await b.wait('.hb-item');await b.click('.hb-item');await b.btn('star');
    await b.p.waitFor("document.querySelector('[data-hb=star]')?.textContent.includes('☆')");
    active=a;await a.click('.hb-item');await a.btn('update');await a.click('[data-k=privacy]');await a.click('[data-k=rights]');await a.btn('confirmPublish');
    await a.p.waitFor("document.querySelector('[data-k=version]')?.value==='2'");
    await a.shot('10-version',350);
    await a.btn('withdraw');await a.wait('[data-hb=refresh]');
    active=b;await b.btn('back');await b.btn('refresh');await b.wait('.hb-empty');
    for(const browser of browsers)assert.deepEqual(browser.page.errors,[]);
  }catch(e){
    if(active){
      await active.shot('failed');
      console.error('UI error',await active.js("document.querySelector('.hb-error')?.textContent"),active.p.errors.slice(-2));
    }
    throw e;
  }finally{
    await Promise.all(browsers.map(b=>b.close()));
    await Promise.all(sides.map(s=>s.close()));
    await hub.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});
