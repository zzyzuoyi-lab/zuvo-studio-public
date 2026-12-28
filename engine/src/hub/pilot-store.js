// One SQLite file per invitation-only community. Never opened by the editor's
// document store. Only the server / optional local trial needs node:sqlite.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { hash, clean, check, unpack, raster, MAX_BYTES, ID } from './codec.js';

const random = (n=32) => crypto.randomBytes(n).toString('hex');
const derive = promisify(crypto.scrypt);
const secret = (password,salt) => derive(password,salt,32,{N:32768,r:8,p:3,maxmem:48*1024*1024});
const stamp = () => new Date().toISOString();
export const COVER_BYTES=64*1024;
export function requireHub(condition,status=400,message='请求格式不正确'){
  if(!condition) throw Object.assign(new Error(message),{http:status});
}
const allow = ok=>requireHub(ok,403,'没有此操作权限');
const conflict = (ok,msg)=>requireHub(ok,409,msg);
const visible = ok=>requireHub(ok,404,'模板或版本不可用');
const integer = (s,max,initial=1)=>Math.min(max,Math.max(1,parseInt(s,10)||initial));
const details = row=>({version:row.ver,sha:row.sha,at:row.created,bytes:row.bytes,status:row.state,
  reason:row.reason,cover:!!row.coverSize,...JSON.parse(row.info)});
const cols='ver,sha,created,bytes,state,reason,info,coverSize';
function paginate(q,total){
  const page=integer(q.get('page'),10000),limit=integer(q.get('limit'),36,12);
  return {page,limit,total};
}

export class PilotStore {
  constructor(root,{quota=5*1024**3,perUser=256*1024**2,reserve=2*1024**3}={}){
    this.root=path.resolve(root);
    for(const n of [quota,perUser,reserve])check(Number.isSafeInteger(n)&&n>=0,'存储配额无效');
    this.quota=quota;this.perUser=perUser;this.reserve=reserve;
    fs.mkdirSync(this.root,{recursive:true,mode:0o700});
    for(const f of ['projects','.zppt','community.json'])check(!fs.existsSync(path.join(this.root,f)),'请指定独立的内测社区目录');
    this.db=new DatabaseSync(path.join(this.root,'hub.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=4000;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier BLOB NOT NULL,
        admin INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS invitations (
        digest TEXT PRIMARY KEY, issuer TEXT, expires INTEGER NOT NULL, usedBy TEXT REFERENCES users(id));
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS works (
        id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users(id), hidden INTEGER DEFAULT 0,
        withdrawn INTEGER DEFAULT 0, featured INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS versions (
        id TEXT REFERENCES works(id), ver INTEGER, sha TEXT NOT NULL, created TEXT NOT NULL,
        state TEXT NOT NULL, reason TEXT DEFAULT '', bytes INTEGER NOT NULL, coverSize INTEGER NOT NULL,
        info TEXT NOT NULL, requestKey TEXT UNIQUE, PRIMARY KEY(id,ver));
      CREATE TABLE IF NOT EXISTS files (
        id TEXT,ver INTEGER,content BLOB NOT NULL,cover BLOB,
        PRIMARY KEY(id,ver), FOREIGN KEY(id,ver) REFERENCES versions(id,ver));
      CREATE TABLE IF NOT EXISTS reactions (
        id TEXT REFERENCES works(id),kind TEXT,member TEXT REFERENCES users(id),PRIMARY KEY(id,kind,member));
      CREATE TABLE IF NOT EXISTS reports (
        ticket INTEGER PRIMARY KEY,id TEXT,ver INTEGER,member TEXT,reason TEXT,created TEXT,handled TEXT,
        FOREIGN KEY(id,ver) REFERENCES versions(id,ver));
      CREATE TABLE IF NOT EXISTS events (
        actor TEXT,action TEXT,target TEXT,ver INTEGER,at TEXT,reason TEXT);
      CREATE INDEX IF NOT EXISTS work_status ON versions(id,state,ver);
      CREATE INDEX IF NOT EXISTS work_author ON works(author);
    `);
  }
  get(sql,...args){return this.db.prepare(sql).get(...args);}
  all(sql,...args){return this.db.prepare(sql).all(...args);}
  run(sql,...args){return this.db.prepare(sql).run(...args);}
  close(){this.db.close();}
  // All transactions stay synchronous. No hashing, network I/O or user
  // interaction while the write lock is held.
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{const result=fn();this.db.exec('COMMIT');return result;}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  log(by,action,target,ver=0,reason=''){
    this.run('INSERT INTO events VALUES(?,?,?,?,?,?)',by,action,target,ver,stamp(),reason);
  }
  empty(){return !this.get('SELECT 1 FROM users LIMIT 1');}
  issueInvite(actor){
    if(actor)allow(actor.admin);
    else conflict(this.empty(),'已创建管理员');
    const code=random(18),expires=Date.now()+48*3600000;
    this.run('DELETE FROM invitations WHERE usedBy IS NULL AND expires<=?',Date.now());
    if(!actor)this.run('DELETE FROM invitations WHERE issuer IS NULL AND usedBy IS NULL');
    this.run('INSERT INTO invitations(digest,issuer,expires) VALUES (?,?,?)',hash(code),actor?.id??null,expires);
    this.log(actor?.id||'system','invite',hash(code).slice(0,12));
    return {code,expires};
  }
  async authenticate({name,password,invite},register){
    const id=clean(name,24).trim().toLowerCase();
    requireHub(/^[a-z0-9_\-\u4e00-\u9fff]{2,24}$/.test(id),400,'用户名限 2–24 个汉字、字母、数字、下划线或短横线');
    requireHub(typeof password==='string'&&password.trim().length>=10&&password.length<=128,400,'密码需为 10–128 位');
    const existing=this.get('SELECT * FROM users WHERE id=?',id);
    const salt=register?random(16):existing?.salt||random(16);
    const invitation=()=>this.get('SELECT * FROM invitations WHERE digest=? AND expires>? AND usedBy IS NULL',hash(String(invite)),Date.now());
    if(register)requireHub(invitation(),403,'邀请码无效、过期或已被使用');
    const verifier=await secret(password,salt);
    return this.transaction(()=>{
      if(register){
        const ticket=invitation();
        requireHub(ticket,403,'邀请码无效、过期或已被使用');
        conflict(!this.get('SELECT id FROM users WHERE id=?',id),'用户名已被使用');
        const admin=ticket.issuer===null;
        if(admin)allow(this.empty());
        else allow(this.get('SELECT id FROM users WHERE id=? AND admin=1 AND disabled=0',ticket.issuer));
        this.run('INSERT INTO users(id,salt,verifier,admin,created) VALUES (?,?,?,?,?)',id,salt,verifier,Number(admin),stamp());
        this.run('UPDATE invitations SET usedBy=? WHERE digest=?',id,ticket.digest);
        this.log(id,'register',ticket.issuer||'bootstrap');
      }else{
        requireHub(existing&&crypto.timingSafeEqual(verifier,existing.verifier)&&
          this.get('SELECT id FROM users WHERE id=? AND disabled=0',id),401,'用户名或密码错误，或账号已停用');
      }
      const token=random(),expires=Date.now()+8*3600000;
      this.run('DELETE FROM sessions WHERE expires<=?',Date.now());
      this.run('INSERT INTO sessions VALUES(?,?,?)',hash(token),id,expires);
      return {...this.actor(token),token,expires};
    });
  }
  actor(token){
    const row=this.get('SELECT u.id,u.admin FROM sessions s JOIN users u ON u.id=s.member WHERE s.digest=? AND s.expires>? AND u.disabled=0',hash(token),Date.now());
    requireHub(row,401,'登录已过期，请重新登录');
    return {id:row.id,admin:!!row.admin,pilot:true};
  }
  logout(token){this.run('DELETE FROM sessions WHERE digest=?',hash(token));return {ok:true};}
  disable(actor,{name,disabled}){
    allow(actor.admin);
    requireHub(typeof name==='string'&&typeof disabled==='boolean');
    return this.transaction(()=>{
      allow(this.run('UPDATE users SET disabled=? WHERE id=? AND admin=0',Number(disabled),name).changes);
      if(disabled)this.run('DELETE FROM sessions WHERE member=?',name);
      this.log(actor.id,disabled?'disable':'enable',name);
      return {ok:true};
    });
  }
  used(name=null){
    return this.get(`SELECT coalesce(sum(bytes+coverSize),0) AS n FROM versions JOIN works USING(id)
      WHERE withdrawn=0 AND state!='rejected' AND (? IS NULL OR author=?)`,name,name).n;
  }
  overview(actor){
    allow(actor.admin);
    return {quota:this.quota,used:this.used(),perUser:this.perUser,
      pending:this.get("SELECT count(*) n FROM versions JOIN works USING(id) WHERE state='pending' AND withdrawn=0 AND hidden=0").n,
      members:this.all('SELECT id,admin,disabled,created FROM users ORDER BY created')};
  }
  work(actor,id){
    const row=this.get('SELECT * FROM works WHERE id=?',id);
    visible(row&&!row.withdrawn&&(!row.hidden||actor.admin||actor.id===row.author));
    return row;
  }
  // A version under review is visible only to its author and moderators.
  // A reader requesting a version by number goes through the same check.
  versions(actor,row){
    return this.all('SELECT '+cols+' FROM versions WHERE id=?'+
      (actor.admin||row.author===actor.id?'':" AND state='published'")+' ORDER BY ver',row.id).map(details);
  }
  summary(actor,row,snapshot){
    const counts=this.all('SELECT kind,count(*) n,max(member=?) mine FROM reactions WHERE id=? GROUP BY kind',actor.id,row.id);
    const likes=counts.find(x=>x.kind==='like'),stars=counts.find(x=>x.kind==='star');
    return {...snapshot,id:row.id,author:row.author,owner:row.author===actor.id,hidden:!!row.hidden,withdrawn:!!row.withdrawn,
      featured:!!row.featured,likes:likes?.n||0,liked:!!likes?.mine,starred:!!stars?.mine};
  }
  detail(actor,id,version){
    const row=this.work(actor,id);
    const full=this.versions(actor,row);
    visible(full.length);
    const versions=full.map(v=>v.version===version||v===full.at(-1)?v:
      {version:v.version,sha:v.sha,at:v.at,status:v.status});
    return {...this.summary(actor,row,full.at(-1)),versions};
  }
  list(actor,q){
    const tab=q.get('tab'),mine=tab==='mine',pending=tab==='pending',hidden=tab==='hidden';
    if(pending||hidden)allow(actor.admin);
    const cond=mine?'':pending?" AND v.state='pending'":hidden?'':" AND v.state='published'";
    const rows=this.all(`SELECT w.*,v.ver,v.sha,v.created,v.bytes,v.state,v.reason,v.info,v.coverSize,
      (SELECT count(*) FROM reactions r WHERE r.id=w.id AND kind='like') likes,
      EXISTS(SELECT 1 FROM reactions WHERE id=w.id AND kind='like' AND member=?) liked,
      EXISTS(SELECT 1 FROM reactions WHERE id=w.id AND kind='star' AND member=?) starred
      FROM works w JOIN versions v ON v.id=w.id AND v.ver=(SELECT max(v.ver) FROM versions v WHERE v.id=w.id ${cond})
      WHERE w.withdrawn=0 AND ${mine?'w.author=?':hidden?'w.hidden=1':'w.hidden=0'}`,
      actor.id,actor.id,...(mine?[actor.id]:[]));
    const query=(q.get('q')||'').trim().toLowerCase().slice(0,120),cat=q.get('category');
    const categories=new Set();
    const results=[];
    for(const r of rows){
      if(tab==='stars'&&!r.starred)continue;
      const {name,category,scope,pages,ai}=JSON.parse(r.info);
      categories.add(category);
      if(cat&&category!==cat||![name,category,r.author].join(' ').toLowerCase().includes(query))continue;
      results.push({id:r.id,name,category,scope,pages,ai,sha:r.sha,version:r.ver,bytes:r.bytes,at:r.created,
        status:r.state,cover:!!r.coverSize,author:r.author,owner:r.author===actor.id,hidden:!!r.hidden,
        featured:!!r.featured,likes:r.likes,liked:!!r.liked,starred:!!r.starred});
    }
    results.sort((a,b)=>(tab==='featured'?Number(b.featured)-Number(a.featured):0)||
      (tab==='popular'?b.likes-a.likes:0)||b.at.localeCompare(a.at)||a.id.localeCompare(b.id));
    const meta=paginate(q,results.length);
    return {...meta,items:results.slice((meta.page-1)*meta.limit,meta.page*meta.limit),categories:[...categories].sort()};
  }
  publish(actor,id,h,body){
    const sha=h['x-template-sha256'], nonce=h['idempotency-key'];
    const base=Number(h['x-base-version']||0),n=Number(h['x-cover-length']||0);
    const ai=h['x-ai-origin'];
    requireHub(ID.test(sha)&&h['x-review-confirmed']===sha&&h['x-license-confirmed']==='community-use'
      &&['yes','no'].includes(ai)&&/^[0-9a-f]{32,64}$/.test(nonce));
    requireHub(Number.isSafeInteger(n)&&n>=0&&n<=COVER_BYTES&&body.length>n);
    const bytes=body.subarray(n),cover=n?raster(body.subarray(0,n)):null;
    if(cover)requireHub(cover.type==='jpg'&&cover.w===512&&cover.h===288,400,'封面格式不正确');
    requireHub(bytes.length<=MAX_BYTES&&hash(bytes)===sha,400,'模板大小或校验不符');
    const requestKey=actor.id+':'+nonce;
    const prev=this.get('SELECT id,ver,sha,state,info FROM versions WHERE requestKey=?',requestKey);
    if(prev){
      conflict(prev.sha===sha&&(id?prev.id===id:prev.ver===1)&&prev.ver===base+1&&JSON.parse(prev.info).ai===(ai==='yes'),'提交标识已使用');
      return {id:prev.id,version:prev.ver,sha,status:prev.state};
    }
    const t=unpack(bytes,{requireV2:true}),m=t.manifest;
    const info={name:m.name,category:m.category,scope:m.scope,source:m.source,compatibility:m.compatibility,
      pages:t.scene.slides.length,fields:t.variables.filter(v=>!v.fixed).length,ai:ai==='yes',
      license:'community-use',principle:t.recipe.principle,variation:t.recipe.variation,authorNote:t.recipe.author,
      fonts:m.fonts,media:t.assets.map(a=>({credit:a.credit,license:a.license}))};
    const size=bytes.length+(cover?.bytes.length||0);
    return this.transaction(()=>{
      if(id){
        const w=this.work(actor,id);allow(!w.hidden&&w.author===actor.id);
        const current=this.get('SELECT ver,state FROM versions WHERE id=? ORDER BY ver DESC LIMIT 1',id);
        conflict(current.ver===base&&base<80&&current.state!=='pending','已有待审版本或版本已变化，请刷新');
      }else{
        requireHub(base===0);
        requireHub(this.get('SELECT count(*) n FROM works WHERE author=? AND withdrawn=0',actor.id).n<100,413,'每人最多发布 100 份作品');
        id=random(12);
        this.run('INSERT INTO works(id,author) VALUES(?,?)',id,actor.id);
      }
      requireHub(this.used()+size<=this.quota&&this.used(actor.id)+size<=this.perUser,413,'社区或个人存储额度不足');
      const disk=fs.statfsSync(this.root);
      requireHub(disk.bavail*disk.bsize>=this.reserve+size*3,507,'磁盘空间不足，已暂停投稿');
      const version=base+1;
      this.run(`INSERT INTO versions(id,ver,sha,created,state,bytes,coverSize,info,requestKey)
        VALUES(?,?,?,?,'pending',?,?,?,?)`,id,version,sha,stamp(),bytes.length,cover?.bytes.length||0,JSON.stringify(info),requestKey);
      this.run('INSERT INTO files VALUES(?,?,?,?)',id,version,bytes,cover?.bytes||null);
      this.log(actor.id,'submit',id,version);
      return {id,version,sha,status:'pending'};
    });
  }
  fetch(actor,id,ver,cover){
    const w=this.work(actor,id);visible(!w.hidden||actor.admin);
    const row=this.get('SELECT state,sha,bytes FROM versions WHERE id=? AND ver=?',id,ver);
    visible(row&&(row.state==='published'||(row.state==='pending'&&(w.author===actor.id||actor.admin))));
    const value=this.get('SELECT '+(cover?'cover':'content')+' AS data FROM files WHERE id=? AND ver=?',id,ver);
    visible(value?.data);
    const bytes=Buffer.from(value.data.buffer,value.data.byteOffset,value.data.byteLength);
    if(!cover)conflict(bytes.length===row.bytes&&hash(bytes)===row.sha,'存储文件校验失败');
    return {bytes,sha:row.sha};
  }
  react(actor,id,kind,on){
    const w=this.work(actor,id);
    allow(w.author!==actor.id);
    visible(!w.hidden&&this.get("SELECT 1 FROM versions WHERE id=? AND state='published'",id));
    if(on)this.run('INSERT OR IGNORE INTO reactions VALUES(?,?,?)',id,kind,actor.id);
    else this.run('DELETE FROM reactions WHERE id=? AND kind=? AND member=?',id,kind,actor.id);
    return this.summary(actor,w,{});
  }
  withdraw(actor,id){
    return this.transaction(()=>{
      allow(this.work(actor,id).author===actor.id);
      this.run('UPDATE works SET withdrawn=1,featured=0 WHERE id=?',id);
      this.run('DELETE FROM files WHERE id=?',id);
      this.run("UPDATE reports SET handled='withdraw' WHERE id=? AND handled IS NULL",id);
      this.log(actor.id,'withdraw',id);return {withdrawn:true};
    });
  }
  report(actor,id,{reason,version}){
    const detail=this.detail(actor,id);
    const v=version||detail.version;
    visible(!detail.hidden&&detail.versions.some(x=>x.version===v&&x.status==='published'));
    const text=clean(reason,300).trim();requireHub(text);
    if(!this.get('SELECT 1 FROM reports WHERE id=? AND ver=? AND member=? AND handled IS NULL',id,v,actor.id)){
      this.run('INSERT INTO reports(id,ver,member,reason,created) VALUES(?,?,?,?,?)',id,v,actor.id,text,stamp());
    }
    return {reported:true};
  }
  reports(actor,q){
    allow(actor.admin);
    const meta=paginate(q,this.get('SELECT count(*) n FROM reports WHERE handled IS NULL').n);
    return {...meta,items:this.all(`SELECT ticket,id,ver AS version,member AS "from",reason,created FROM reports
      WHERE handled IS NULL ORDER BY ticket LIMIT ? OFFSET ?`,meta.limit,(meta.page-1)*meta.limit)};
  }
  moderate(actor,id,{action,version,reason='',ticket}){
    allow(actor.admin);
    return this.transaction(()=>{
      const w=this.work(actor,id);
      const note=clean(reason,240).trim();
      if(action==='approve'||action==='reject'){
        requireHub(Number.isInteger(version)&&(!w.hidden));
        if(action==='reject')requireHub(note.length,400,'请填写退回原因');
        conflict(this.run("UPDATE versions SET state=?,reason=? WHERE id=? AND ver=? AND state='pending'",
          action==='approve'?'published':'rejected',note,id,version).changes,'此版本已处理，请刷新');
        if(action==='reject')this.run('DELETE FROM files WHERE id=? AND ver=?',id,version);
      }else if(action==='hide'||action==='restore'){
        this.run('UPDATE works SET hidden=? WHERE id=?',Number(action==='hide'),id);
        if(action==='hide')this.run("UPDATE reports SET handled='hide' WHERE id=? AND handled IS NULL",id);
      }else if(action==='dismiss'){
        requireHub(Number.isInteger(ticket));
        conflict(this.run("UPDATE reports SET handled='dismiss' WHERE id=? AND ticket=? AND handled IS NULL",id,ticket).changes,'该举报已处理');
      }else{
        requireHub(action==='feature'||action==='unfeature');
        this.run('UPDATE works SET featured=? WHERE id=?',Number(action==='feature'),id);
      }
      this.log(actor.id,action,id,version||0,note);
      return {ok:true};
    });
  }
}
