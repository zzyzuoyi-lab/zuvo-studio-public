import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../src/runtime/store.js';
import {applyBatch} from '../src/runtime/deck.js';

const actor={kind:'human',id:'studio'};
const add=(id,s='s')=>({op:'add_element',slide_id:s,element:{id,type:'text',x:10,y:100,w:300,h:40,text:id}});
const edit=(element_id,text)=>({op:'update_element',element_id,props:{text}});
const ids=p=>p.deck.slides.flatMap(s=>s.elements.map(e=>e.id));
const undo=p=>p.undo(actor,{single:true});
const partial=(p,tx)=>p.revert({tx_ids:[tx]});
function setup(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-steps-'));
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:5}));
 const p=new Store(home).create({id:'case',title:'Step test'});
 p.apply({actor,ops:[{op:'add_slide',slide_id:'s'}]});
 p.apply({actor,ops:['time','title','line','body'].map(id=>add(id))});
 return {p,reload:()=>new Store(home).get(p.id)};
}
test('the visual history picker reverts just one of four objects, including old records and after restart',t=>{
 const {p,reload}=setup(t);
 const preview=p.previewRevert({tx_ids:['r2']});
 assert.deepEqual(preview.parts.map(i=>i.element_id),['body','line','title','time']);
 assert.ok(!preview.inverse_ops);
 const {tx}=partial(p,preview.parts[1].tx);
 assert.deepEqual(ids(p),['time','title','body']);
 const q=reload();
 const parts=q.previewRevert({tx_ids:['r2']}).parts;
 assert.equal(parts[1].restore,tx);
 assert.equal(q.historyList().items.find(i=>i.tx==='r2').remaining,3);
 assert.throws(()=>partial(q,'r2~1'),{code:'REVERT_CONFLICT'});
 partial(q,tx);
 assert.deepEqual(ids(q),['time','title','line','body']);
 assert.throws(()=>partial(q,'r2~7'),{code:'REVERT_CONFLICT'});
});
test('keyboard undo and redo visit each action in reverse and forward order and resume after reopening',t=>{
 const {p,reload}=setup(t);
 for(let i=3;i>=0;i--){undo(p);assert.equal(ids(p).length,i);}
 assert.equal(p.historyList().items.find(i=>i.tx==='r2').status,'reverted');
 for(let i=1;i<=4;i++){p.redo(actor);assert.equal(ids(p).length,i);}
 assert.deepEqual(ids(p),['time','title','line','body']);
 undo(p);assert.deepEqual(ids(p),['time','title','line']);
 const q=reload();undo(q);assert.deepEqual(ids(q),['time','title']);
 undo(q);undo(q);assert.deepEqual(ids(q),[]);
 undo(q);assert.equal(q.deck.slides.length,0);
});
test('later edits conflict only with their object and unselected objects remain intact',t=>{
 const {p}=setup(t);
 p.apply({actor,ops:[edit('line','human')]});
 assert.throws(()=>partial(p,'r2~1'),{code:'REVERT_CONFLICT'});
 const r=partial(p,'r2~2');
 assert.deepEqual(ids(p),['time','line','body']);
 assert.equal(p.deck.slides[0].elements[1].text,'human');
 partial(p,r.tx);assert.equal(p.deck.slides[0].elements[2].text,'human');
});
test('a slide cannot be removed under remaining objects, nor can an older change overwrite a newer one',t=>{
 const {p}=setup(t);
 p.apply({actor,ops:[{op:'add_slide',slide_id:'z'},add('name','z'),edit('name','changed')]});
 assert.throws(()=>partial(p,'r3~2'),{code:'REVERT_CONFLICT'});
 assert.throws(()=>partial(p,'r3~1'),{code:'REVERT_CONFLICT'});
 undo(p);assert.equal(p.deck.slides[1].elements[0].text,'name');
 undo(p);assert.equal(p.deck.slides[1].elements.length,0);
 undo(p);assert.equal(p.deck.slides.length,1);
 p.redo(actor);p.redo(actor);p.redo(actor);
 assert.equal(p.deck.slides[1].elements[0].text,'changed');
});
test('partial edits never mutate a prior snapshot and a failed batch is atomic',t=>{
 const {p}=setup(t);
 p.apply({actor,ops:[{op:'add_slide',slide_id:'u'},add('unrelated','u')]});
 const before=p.deck,copy=structuredClone(before);
 assert.throws(()=>applyBatch(before,{actor,ops:[edit('time','new'),{op:'delete_element',element_id:'title'},edit('missing','x')]}));
 assert.deepEqual(before,copy);
 p.apply({actor,ops:[edit('time','new')]});
 assert.deepEqual(before,copy);
 assert.equal(p.deck.slides[1],before.slides[1]);
 assert.equal(p.deck.slides[0].elements[2],before.slides[0].elements[2]);
 assert.notEqual(p.deck.slides[0].elements[0],before.slides[0].elements[0]);
});
