import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {startServer} from '../src/server.js';
import {client} from '../src/client.js';
import {createExample,sampleOptions} from '../scripts/design-hub-example.mjs';
import {hash} from '../src/hub/codec.js';

const trial=process.getBuiltinModule?.('node:sqlite')?test:test.skip;
async function fixture(t,limits={}){
  const {startPilot}=await import('../src/hub/pilot.js');
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-trial-'));
  const root=path.join(base,'hub');
  const studios=[];
  let pilot=await startPilot({root,...limits});
  t.after(async()=>{
    for(const s of studios)await s.close();
    await pilot?.close();
    fs.rmSync(base,{recursive:true,force:true,maxRetries:4});
  });
  async function studio(name,invite){
    const s=await startServer({home:path.join(base,name),communityUrl:pilot.url,port:0,writeInfo:false});
    studios.push(s);
    let session;
    const call=async(op,b={})=>{
      const res=await fetch(s.info.url+'/api/templates/community/'+op,{method:'POST',
        headers:{'x-zppt-token':s.info.token,'x-hub-session':session||''},body:JSON.stringify(b)});
      const data=await res.json();
      if(!res.ok)throw Error(data.error.message);
      if(data.session)session=data.session;
      return data;
    };
    const login={name,password:randomUUID()};
    const signup=await call('register',{...login,invite});
    assert.ok(signup.pilot&&!signup.token);
    const stream=async params=>{
      const res=await fetch(s.info.url+'/api/templates/community/preview',{method:'POST',
        headers:{'x-zppt-token':s.info.token,'x-hub-session':session,accept:'application/x-ndjson'},body:JSON.stringify(params)});
      assert.match(res.headers.get('content-type'),/application\/x-ndjson/);
      return (await res.text()).trim().split('\n').map(line=>JSON.parse(line));
    };
    return {call,stream,c:client(s.info),login,admin:signup.admin};
  }
  const owner=await studio('owner',pilot.ownerCode());
  const author=await studio('author',(await owner.call('invite')).code);
  const reader=await studio('reader',(await owner.call('invite')).code);
  const {id,draft}=await createExample(author.c);
  const submit=async (d=draft,base={})=>{
    const {challenge}=await author.call('review',{template:d.id,id:base.id,version:base.version});
    return author.call('publish',{challenge,confirm:d.id,privacy:true,rights:true,grant:true,ai:false});
  };
  const raw=async(route,opts={})=>fetch(pilot.url+'/v1/'+route,{...opts,method:opts.method||'POST'});
  return {owner,author,reader,submit,id,draft,raw,root,async restart(){
    const port=Number(new URL(pilot.url).port);
    await pilot.close();pilot=null;pilot=await startPilot({root,port,...limits});
  }};
}

trial('trial account boundaries, single-use invites, concurrent redemption, disable, logout and persistence',async t=>{
  const {owner,reader,author,raw,restart}=await fixture(t);
  assert.equal(owner.admin,true);
  assert.equal(reader.admin,false);
  await assert.rejects(author.call('admin'));
  await assert.rejects(reader.call('invite'));
  await assert.rejects(reader.call('setup',reader.login));
  await assert.rejects(reader.call('member',{name:'owner',disabled:true}));
  await assert.rejects(owner.call('member',{name:'owner',disabled:true}));
  const {code}=await owner.call('invite');
  const redeem=name=>raw('register',{body:JSON.stringify({name,password:randomUUID(),invite:code})});
  const responses=await Promise.all([redeem('user1'),redeem('user2')]);
  assert.deepEqual(responses.map(x=>x.status).sort(),[200,403]);
  assert.equal((await redeem('user3')).status,403);
  assert.equal((await raw('templates',{method:'GET'})).status,401);
  assert.equal((await raw('login',{body:JSON.stringify(reader.login),headers:{origin:'https://invalid.example'}})).status,403);
  await owner.call('member',{name:'reader',disabled:true});
  await assert.rejects(reader.call('list'));
  await assert.rejects(reader.call('login',reader.login));
  await owner.call('member',{name:'reader',disabled:false});
  await assert.rejects(reader.call('list'));
  await reader.call('login',reader.login);
  await reader.call('logout');await assert.rejects(reader.call('list'));
  await restart();
  const data=await owner.call('admin');
  assert.equal(data.members.length,4);
  assert.ok(data.members.every(m=>!('verifier' in m)&&!('salt' in m)));
});

trial('full preview reports verified download progress only for an authorized version',async t=>{
  const {owner,reader,submit,draft}=await fixture(t);
  const submitted=await submit();
  const denied=await reader.stream(submitted);
  assert.ok(denied.at(-1).error&&!denied.some(e=>e.result||e.progress?.received));
  const events=await owner.stream(submitted);
  const chunks=events.filter(e=>e.progress?.phase==='receiving'&&e.progress.received);
  assert.equal(chunks.at(-1).progress.received,draft.bytes);
  assert.equal(chunks.at(-1).progress.total,draft.bytes);
  assert.equal(events.at(-2).progress.phase,'verifying');
  assert.equal(events.at(-1).result.id,draft.id);
  assert.equal(events.at(-1).result.source,'remote');
  const cached=await owner.stream(submitted);
  assert.equal(cached.at(-1).result.source,'cache');
  assert.ok(!cached.some(e=>e.progress?.phase==='receiving'));
});

trial('trial publishing, independent likes and private saves, cached preview reauthorization, updates, withdrawal',async t=>{
  const {owner,reader,author,submit,id,draft,restart}=await fixture(t);
  const v1=await submit();
  const review=(v,operation,reason)=>owner.call('moderate',{...v,operation,reason});
  assert.equal(v1.status,'pending');
  // All three workspaces have different roles. The author's local package
  // must not make a pending preview visible to an unrelated member.
  assert.equal((await author.call('preview',v1)).source,'local');
  assert.equal((await owner.call('preview',v1)).source,'remote');
  assert.equal((await owner.call('preview',v1)).source,'cache');
  await assert.rejects(author.call('preview',{...v1,version:10}));
  assert.equal((await reader.call('list')).total,0);
  assert.equal((await owner.call('list',{tab:'pending'})).total,1);
  for(const op of ['preview','download','detail','cover'])await assert.rejects(reader.call(op,v1));
  await assert.rejects(reader.call('list',{tab:'hidden'}));
  await assert.rejects(reader.call('moderate',{...v1,operation:'approve'}));
  await assert.rejects(reader.call('withdraw',{...v1,confirm:v1.id}));
  await assert.rejects(submit(draft,v1));
  await review(v1,'approve');
  await assert.rejects(review(v1,'approve'));
  await assert.rejects(author.call('like',{...v1,on:true}));
  await Promise.all(Array.from({length:5},()=>reader.call('like',{...v1,on:true})));
  await reader.call('star',{...v1,on:true});
  const seen=await author.call('detail',v1);
  assert.equal(seen.likes,1);
  assert.equal(seen.starred,false);
  assert.equal(seen.stars,undefined);
  assert.equal((await reader.call('list',{tab:'stars'})).total,1);
  await reader.call('star',{...v1,on:false});
  assert.equal((await reader.call('detail',v1)).likes,1);
  const v2draft=await author.c.buildTemplate({project:id,revision:draft.revision,...sampleOptions,name:'新版未通过'});
  const v2=await submit(v2draft,v1);
  assert.equal((await reader.call('list',{q:'新版未通过'})).total,0);
  assert.equal((await reader.call('detail',v2)).versions.length,1);
  await assert.rejects(reader.call('download',v2));
  await review(v2,'reject','请修订素材署名');
  await assert.rejects(author.call('preview',v2));
  assert.equal((await author.call('detail',v2)).reason,'请修订素材署名');
  assert.equal((await owner.call('admin')).used,draft.bytes);
  const v3=await submit(draft,v2);await review(v3,'approve');
  await restart();
  assert.equal((await reader.call('list')).items[0].version,3);
  assert.equal((await reader.call('detail',v3)).likes,1);
  assert.equal((await reader.call('like',{...v3,on:false})).likes,0);
  assert.equal((await reader.call('preview',v1)).pages,3);
  await reader.call('report',{...v1,reason:'图片来源'});
  await review(v3,'feature');
  assert.equal((await owner.call('reports')).total,1);
  await review(v3,'hide');
  await assert.rejects(reader.call('preview',v1));
  await assert.rejects(reader.call('download',v1));
  assert.equal((await owner.call('list',{tab:'hidden'})).total,1);
  await review(v3,'restore');
  const local=await reader.call('download',v1);
  await author.call('withdraw',{...v1,confirm:v1.id});
  await assert.rejects(author.call('preview',v1));
  await assert.rejects(reader.call('preview',v1));
  await assert.rejects(reader.call('download',v1));
  assert.equal((await owner.call('admin')).used,0);
  const used=await reader.c.applyTemplate(local.id,{create:true,values:{ve3:'可编辑'}});
  assert.equal((await reader.c.snapshot(used.project)).deck.slides[0].elements[2].text,'可编辑');
});

trial('pilot rejects unconfirmed and damaged uploads, deduplicates retries and rolls back over quota',async t=>{
  const {author,raw,draft,owner}=await fixture(t,{quota:300000});
  const auth=await (await raw('login',{body:JSON.stringify(author.login)})).json();
  const bytes=await author.c.downloadTemplate(draft.id);
  const headers={authorization:'Bearer '+auth.token,'x-ai-origin':'no','x-license-confirmed':'community-use',
    'x-template-sha256':hash(bytes),'x-review-confirmed':hash(bytes),'idempotency-key':randomUUID().replaceAll('-','')};
  const post=(body,override)=>raw('templates',{body,headers:{...headers,...override}});
  assert.equal((await post(bytes,{'x-license-confirmed':''})).status,400);
  assert.equal((await post(bytes,{'x-ai-origin':''})).status,400);
  assert.equal((await post(bytes.subarray(1))).status,400);
  const v1=await (await post(bytes)).json();
  assert.equal(v1.status,'pending');
  assert.deepEqual(await (await post(bytes)).json(),v1);
  assert.equal((await post(bytes,{'idempotency-key':'f'.repeat(40)})).status,413);
  assert.equal((await owner.call('admin')).used,bytes.length);
  assert.equal((await owner.call('admin')).pending,1);
});
