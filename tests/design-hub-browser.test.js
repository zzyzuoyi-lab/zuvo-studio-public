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
    assert.equal(await a.js("document.querySelector('[data-hb=keepText]').getAttribute('aria-pressed')"),'true');
    assert.equal(await a.js("document.querySelector('[data-k=exampleve3]').placeholder"),'山间的光');
    await a.btn('words');await a.btn('demoText');
    assert.notEqual(await a.js("document.querySelector('[data-k=exampleve3]').placeholder"),'山间的光');
    await a.btn('keepText');await a.btn('materials');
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
    await b.click('.hb-controls details:has([data-k=reviewed]) > summary');await b.click('[data-k=reviewed]');await b.btn('install');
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
    await a.btn('withdraw');
    await a.wait('dialog.studio-question[open]');
    await a.p.press('Escape');
    await a.p.waitFor("!document.querySelector('.studio-question') && !!document.querySelector('#sheet.on [data-hb=withdraw]')");
    await a.btn('withdraw');
    await a.click('dialog.studio-question[open] button[type=submit]');
    await a.wait('[data-hb=refresh]');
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

test('invited Studio trial: create, invite, submit, check cover, approve, like and apply without recipe installation', {timeout:100000},async t=>{
  if(!process.getBuiltinModule?.('node:sqlite'))return t.skip('Local pilot needs node:sqlite');
  const browser=await launchBrowser({width:1490,height:960});
  if(!browser)return t.skip('Chrome unavailable');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-hub-trial-'));
  const {startPilot}=await import('../src/hub/pilot.js');
  const pilot=await startPilot({root:path.join(home,'test-service')});
  const srv=await startServer({home,port:0,writeInfo:false,communityUrl:pilot.url});
  if(proof)fs.mkdirSync(proof,{recursive:true});
  const ui=driver(browser), c=client(srv.info);
  const password=crypto.randomUUID();
  const auth=async(name,invite)=>{
    if(invite){await ui.btn('register');await ui.set('invite',invite);}
    await ui.set('account',name);await ui.set('password',password);
    if(await ui.js("!!document.querySelector('[data-k=repeat]')"))await ui.set('repeat',password);
    await ui.btn('enter');await ui.wait('[data-hb=logout]');
  };
  const out=async()=>{await ui.btn('logout');await ui.wait('[data-k=account]');};
  try{
    const {id}=await createExample(c);
    await ui.goto(srv,id);
    await ui.btn('cloud');await ui.wait('[data-k=account]');await ui.shot('pilot-01');
    await auth('审稿人',pilot.ownerCode());
    await ui.btn('admin');await ui.shot('pilot-02');await ui.btn('generate');await ui.wait('[data-k=code]');
    const invite=await ui.js("document.querySelector('[data-k=code]').value");
    await ui.btn('generate');await ui.wait('[data-k=code]');
    const other=await ui.js("document.querySelector('[data-k=code]').value");
    assert.ok(other&&invite&&other!==invite);
    await ui.btn('return');await out();await auth('山野',invite);
    assert.equal(await ui.js("!!document.querySelector('[data-hb=admin]')"),false);
    await ui.btn('mine');await ui.click('.hb-item');await ui.wait('[data-k=ai]');
    await ui.wait('[data-hb=confirmPublish]:not(:disabled)');
    await ui.set('ai','no');
    await ui.click('[data-k=grant]');await ui.wait('[data-k=grant]:checked');await ui.shot('pilot-publish');
    await ui.btn('confirmPublish');await ui.wait('.hb-receipt');
    await ui.btn('back');await out();await auth('审稿人');
    await ui.btn('admin');await ui.wait('.hb-roster');await ui.shot('pilot-members');
    await ui.set('memberSearch','山野');
    assert.equal(await ui.js("document.querySelectorAll('[data-person]:not([hidden])').length"),1);
    await ui.set('memberFilter','admin');await ui.wait('.hb-no-members:not([hidden])');
    await ui.btn('reviewQueue');await ui.wait('.hb-item');
    await ui.wait('.hb-cover .hb-jpeg');
    await ui.shot('pilot-03');await ui.click('.hb-item');await ui.wait('[data-hb=play]');
    await ui.wait('[data-hb=approve]:disabled');await ui.wait('[data-k=inspected]:disabled');
    await ui.btn('play');await ui.wait('.hb-review-nav:not([hidden])');
    await ui.wait('[data-k=inspected]:enabled');await ui.wait('[data-hb=approve]:disabled');
    assert.match(await ui.js("document.querySelector('.hb-sidenote').textContent"),/本地同版/);
    await ui.btn('page1');await ui.wait('[data-hb=page1][aria-pressed=true]');
    await ui.btn('motionPreview');await ui.wait('.hb-film');
    await ui.btn('motionPreview');await ui.wait('.hb-view .zp-stage');
    await ui.click('[data-k=inspected]');await ui.wait('[data-hb=approve]:enabled');
    await ui.click('[data-k=inspected]');await ui.wait('[data-hb=approve]:disabled');
    await ui.click('[data-k=inspected]');
    await ui.shot('pilot-04');await ui.btn('approve');await ui.wait('.hb-empty');await ui.btn('discover');await ui.btn('tab-latest');
    await ui.wait('.hb-quick');assert.equal(await ui.js("!!document.querySelector('.hb-pages')"),false);
    await ui.btn('like0');await ui.p.waitFor("document.querySelector('[data-hb=like0]').getAttribute('aria-pressed')==='true'");
    await ui.btn('like0');await ui.btn('star0');await ui.btn('tab-stars');await ui.wait('.hb-item');await ui.btn('star0');await ui.wait('.hb-empty');await ui.btn('discover');
    await ui.shot('pilot-gallery');
    await ui.click('.hb-item');await ui.wait('[data-hb=like]');
    await ui.btn('like');await ui.wait('.hearted');await ui.btn('star');await ui.wait('[data-hb=star].current');
    await ui.shot('pilot-05');await ui.btn('useOnline');await ui.wait('[data-k=ve3]');
    await ui.set('ve3','归途');await ui.btn('apply');
    await ui.p.waitFor("S.projectId!=='mountain-study'&&S.store.view().slides.length===3&&S.connected");
    const applied=await c.snapshot(await ui.js('S.projectId'));
    assert.equal(applied.deck.slides[0].elements[2].text,'归途');
    assert.equal((await c.snapshot(id)).deck.slides[0].elements[2].text,'山间的光');
    assert.deepEqual(browser.page.errors,[]);
  }catch(e){
    console.error('trial view',await ui.js("document.querySelector('.hb-error')?.textContent"),browser.page.errors.slice(-2));
    throw e;
  }finally{
    await browser.close();await srv.close();await pilot.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});
  }
});
