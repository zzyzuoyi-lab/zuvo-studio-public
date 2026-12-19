import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {startCommunity,accounts,members} from '../src/hub/community.js';
import {hash,unpack,pack,digest} from '../src/hub/codec.js';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {createExample, sampleOptions} from '../scripts/design-hub-example.mjs';

const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'z17-net-'));
async function environment(t){
  const root=temp(),users=accounts();
  let hub=await startCommunity({root,users:members(users),port:0});
  const url=hub.url;
  const servers=[];
  const open=async name=>{
    const home=temp();
    const s=await startServer({home,port:0,writeInfo:false,communityUrl:url});
    servers.push({s,home});
    const c=client(s.info);let session;
    const call=async(op,body={})=>{
      const res=await fetch(s.info.url+'/api/templates/community/'+op,{method:'POST',
        headers:{'x-zppt-token':s.info.token,'x-hub-session':session||''},body:JSON.stringify(body)});
      const r=await res.json();
      if(!res.ok)throw Error(r.error.message);
      return r;
    };
    const login=await call('login',{token:users.find(a=>a.id===name).token});
    assert.equal(login.user,name);
    session=login.session;
    return {call,c,s,home};
  };
  t.after(async()=>{
    if(hub)await hub.close();
    for(const {s,home} of servers){await s.close();fs.rmSync(home,{recursive:true,force:true,maxRetries:4});}
    fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
  });
  const A=await open('artist'), B=await open('reader');
  const {draft,id}=await createExample(A.c);
  const publish=async(actor,d=draft,listing={})=>{
    const {challenge,packet}=await actor.call('review',{template:d.id,...listing});
    assert.equal(packet.id,d.id);assert.equal(packet.inventory.media.length,1);
    return actor.call('publish',{challenge,confirm:d.id,rights:true,privacy:true});
  };
  return {A,B,draft,id,root,users,url,open,publish,async stop(){await hub.close();hub=null;},
    async restart(){await this.stop();hub=await startCommunity({root,users:members(users),port:Number(new URL(url).port)});}};
}

test('real HTTP two Studios: publish, search, preview, star, restart, download, edit, version, withdraw and offline',async t=>{
  const e=await environment(t);
  const {A,B,publish,draft}=e;
  const {challenge}=await A.call('review',{template:draft.id});
  await assert.rejects(A.call('publish',{challenge,confirm:draft.id,privacy:true}));
  await assert.rejects(B.call('publish',{challenge,confirm:draft.id,privacy:true,rights:true}));
  assert.equal((await B.call('list')).total,0);
  const v1=await publish(A);
  const first=await B.call('list',{tab:'latest',q:'山径',category:'旅行',page:1,limit:1});
  assert.equal(first.total,1);
  const row=first.items[0];
  assert.equal(row.author,'artist');assert.equal(row.sha,draft.id);
  assert.equal((await B.call('list',{page:2,limit:1})).items.length,0);
  const info=await B.call('detail',row);
  assert.equal(info.versions.length,1);
  const preview=await B.call('preview',row);
  assert.equal(preview.pages,3);
  assert.equal((await B.c.templates()).templates.length,0);
  await Promise.all(Array.from({length:5},()=>B.call('star',{id:v1.id,on:true})));
  assert.equal((await A.call('list',{tab:'mine'})).items[0].stars,1);
  assert.equal((await B.call('list',{tab:'stars'})).total,1);
  await assert.rejects(A.call('star',{id:v1.id,on:true}));
  await e.restart();
  assert.equal((await A.call('detail',row)).stars,1);
  const down=await B.call('download',row);assert.equal(down.id,row.sha);
  const used=await B.c.applyTemplate(down.id,{create:true,values:{ve3:'新的主题'}});
  assert.equal((await B.c.snapshot(used.project)).deck.slides[0].elements[2].text,'新的主题');
  await B.c.apply(used.project,{actor:{kind:'human',id:'studio'},ops:[{op:'update_element',
    element_id:(await B.c.snapshot(used.project)).deck.slides[0].elements[2].id,props:{text:'还能编辑'}}]});
  assert.equal((await B.call('star',{id:row.id,on:false})).stars,0);
  assert.equal((await B.call('star',{id:row.id,on:false})).stars,0);
  await assert.rejects(B.call('withdraw',{id:v1.id,confirm:v1.id}));
  await assert.rejects(publish(B,down,v1));
  const next=await A.c.buildTemplate({project:e.id,revision:draft.revision,...sampleOptions,name:'山径第二版'});
  assert.equal((await publish(A,next,v1)).version,2);
  await assert.rejects(publish(A,next,v1));
  assert.equal((await B.call('detail',v1)).versions.length,2);
  assert.equal((await B.call('download',v1)).id,draft.id);
  await assert.rejects(B.call('download',{...v1,sha:'a'.repeat(64)}));
  await B.call('report',{id:v1.id,reason:'署名需要核实'});
  const admin=await e.open('moderator');
  assert.equal((await admin.call('reports')).total,1);
  await assert.rejects(A.call('moderate',{id:v1.id,operation:'hide'}));
  await admin.call('moderate',{id:v1.id,operation:'hide'});
  await assert.rejects(B.call('download',v1));
  await admin.call('moderate',{id:v1.id,operation:'restore'});
  await A.call('withdraw',{id:v1.id,confirm:v1.id});
  assert.equal((await B.call('list')).total,0);
  await assert.rejects(B.call('download',v1));
  await e.stop();
  await assert.rejects(B.call('list'),/社区服务不可用/);
  assert.equal((await B.c.templates()).templates.length,1);
});
test('community checks authorship, upload integrity, replay, request idempotency, basic rate limits and limits',async t=>{
  const {A,B,users,url,draft,root}=await environment(t);
  const bytes=await A.c.downloadTemplate(draft.id);
  const req=(suffix,opt={})=>fetch(url+'/v1/templates'+suffix,opt);
  assert.equal((await req('')).status,401);
  const auth={authorization:'Bearer '+users[0].token};
  const key=crypto.randomBytes(16).toString('hex');
  const upload=(buf,sha=hash(buf))=>req('',{method:'POST',headers:{...auth,'x-review-confirmed':sha,'x-template-sha256':sha,'idempotency-key':key},body:buf});
  assert.equal((await upload(bytes,'a'.repeat(64))).status,400);
  const poisoned=unpack(bytes);
  poisoned.scene.slides[0].elements[0].src='http://127.0.0.1/';
  poisoned.preview.digest=digest(poisoned.scene);
  assert.equal((await upload(pack(poisoned))).status,400);
  assert.equal((await upload(bytes)).status,201);
  const receipt=await (await upload(bytes)).json();
  assert.equal((await B.call('list')).total,1);
  const endpoint='/'+receipt.id;
  assert.equal((await req(endpoint+'/download')).status,401);
  assert.equal((await req(endpoint+'/download?version=55',{headers:auth})).status,404);
  assert.equal((await req(endpoint+'/star',{method:'PUT',headers:auth})).status,403);
  for(let i=0;i<45;i++)await req(endpoint+'/star',{method:'PUT',headers:{authorization:'Bearer '+users[1].token}});
  assert.equal((await req(endpoint+'/star',{method:'PUT',headers:{authorization:'Bearer '+users[1].token}})).status,429);
  assert.equal((await A.call('detail',receipt)).stars,1);
  fs.appendFileSync(path.join(root,'packages',receipt.sha+'.ztemplate'),'x');
  await assert.rejects(B.call('download',receipt));
});
