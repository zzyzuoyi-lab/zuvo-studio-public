import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {clean,hash,check,unpack,MAX_BYTES,ID,json} from './codec.js';
import {read,save} from './library.js';

function deny(code,message){throw Object.assign(Error(message),{http:code});}
function authCheck(ok){if(!ok)deny(403,'该账号没有操作权限');}
const stamp=()=>new Date().toISOString();
const uid=()=>crypto.randomBytes(12).toString('hex');
export function accounts(){
  return ['artist','reader','moderator'].map(id=>({id,token:crypto.randomBytes(32).toString('hex'),admin:id==='moderator'}));
}
export function members(raw){
  return raw.map(({id,token,admin})=>({id,tokenHash:hash(token),admin:!!admin}));
}
export async function bodyBytes(req,limit=MAX_BYTES){
  if(Number(req.headers['content-length'])>limit){req.resume();deny(413,'请求体过大');}
  const length=Number(req.headers['content-length']);
  // When the transport declares its size, avoid holding two full copies.
  const target=Number.isSafeInteger(length)&&length>0 ? Buffer.alloc(length) : null;
  const data=[];let bytes=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    if(bytes+chunk.length>limit){req.resume();deny(413,'请求体过大');}
    if(target){
      if(bytes+chunk.length>length)deny(400,'请求长度不符');
      target.set(chunk,bytes);
    }else data.push(chunk);
    bytes+=chunk.length;
  }
  if(target&&bytes!==length)deny(400,'请求未完整接收');
  return target||Buffer.concat(data,bytes);
}
const exists=(dir,name)=>fs.existsSync(path.join(dir,name));
function page(rows,q){
  const p=Math.max(1,Math.min(10000,parseInt(q.get('page'),10)||1));
  const limit=Math.max(1,Math.min(36,parseInt(q.get('limit'),10)||12));
  return {items:rows.slice((p-1)*limit,p*limit),page:p,limit,total:rows.length};
}
export async function startCommunity({root,users,port=4718,quota=512*1024*1024}={}){
  const dir=path.resolve(root);
  fs.mkdirSync(dir,{recursive:true});
  check(!exists(dir,'projects')&&!exists(dir,'.zppt'),'社区数据必须单独存储');
  const file=path.join(dir,'community.json'),rates=new Map();
  let db=read(file,{listings:[],reports:[],requests:{}});
  check(users?.length&&users.every(u=>/^[a-z0-9_-]{1,40}$/.test(u.id)&&ID.test(u.tokenHash))&&
    new Set(users.map(a=>a.id)).size===users.length&&new Set(users.map(a=>a.tokenHash)).size===users.length);
  const update=fn=>{
    const next=structuredClone(db);
    const value=fn(next);
    save(file,json(next));db=next;
    return value;
  };
  function limit(id,name,n){
    const key=id+'/'+name, now=Date.now();
    const times=(rates.get(key)||[]).filter(t=>t>now-60000);
    if(times.length>=n)deny(429,'请求过于频繁，请稍后再试');
    times.push(now);rates.set(key,times);
  }
  const blob=sha=>{check(ID.test(sha));return path.join(dir,'packages',sha+'.ztemplate');};
  async function handle(req,res) {
    function send(status,body,headers={}){
      const b=Buffer.isBuffer(body)?body:Buffer.from(json(body));
      res.writeHead(status,{'cache-control':'no-store','content-type':'application/json;charset=utf-8',
        'x-content-type-options':'nosniff','content-length':b.length,'content-security-policy':"default-src 'none'",...headers});
      res.end(b);
    }
    if(req.headers.origin)deny(403,'请通过本地 Studio 访问社区');
    const url=new URL(req.url,'http://localhost');
    const q=url.searchParams;
    const key=/^Bearer ([a-zA-Z0-9._-]{24,180})$/.exec(req.headers.authorization||'');
    const actor=key&&users.find(u=>crypto.timingSafeEqual(Buffer.from(hash(key[1])),Buffer.from(u.tokenHash)));
    if(!actor)deny(401,'登录凭证无效');
    limit(actor.id,'all',360);
    const me=actor.id,method=req.method;
    if(url.pathname==='/v1/me'&&method==='GET')return send(200,{id:me,admin:actor.admin});
    if(url.pathname==='/v1/reports'&&method==='GET'){
      authCheck(actor.admin);return send(200,page(db.reports.slice().reverse(),q));
    }
    const parts=/^\/v1\/templates(?:\/([0-9a-f]{24})(?:\/(download|star|report|moderate))?)?$/.exec(url.pathname);
    if(!parts)deny(404,'未知地址');
    const [,id,action]=parts;
    const find=state=>state.listings.find(r=>r.id===id);
    const summary=row=>({id:row.id,...row.versions.at(-1),author:row.author,stars:row.stars.length,starred:row.stars.includes(me),
      owner:row.author===me,withdrawn:!!row.withdrawn,hidden:!!row.hidden,featured:!!row.featured});
    const available=r=>!r.hidden&&!r.withdrawn;
    if(!id&&method==='GET'){
      const query=(q.get('q')||'').toLowerCase().slice(0,120),kind=q.get('tab'),cat=q.get('category');
      const items=db.listings.filter(r=>kind==='mine'?r.author===me:available(r)).map(summary)
        .filter(r=>kind!=='stars'||r.starred).filter(r=>!cat||r.category===cat)
        .filter(r=>[r.name,r.author,r.category].join(' ').toLowerCase().includes(query));
      items.sort((a,b)=>(kind==='featured'?Number(b.featured)-Number(a.featured):0)
        ||(['popular','featured'].includes(kind)?b.stars-a.stars:0)||b.at.localeCompare(a.at)||a.id.localeCompare(b.id));
      return send(200,{...page(items,q),categories:[...new Set(db.listings.filter(available).map(x=>x.versions.at(-1).category))]});
    }
    if(method==='POST'&&!action){
      limit(me,'publish',12);
      const sha=req.headers['x-template-sha256'];
      check(ID.test(sha)&&req.headers['x-review-confirmed']===sha,'确认上传清单、字体和素材许可后才能发布');
      if(id)authCheck(find(db)?.author===me);
      const bytes=await bodyBytes(req);
      check(hash(bytes)===sha,'上传文件校验失败');
      const expected=Number(req.headers['x-base-version']||0);
      const nonce=req.headers['idempotency-key'];
      check(typeof nonce==='string'&&/^[a-f0-9]{32,64}$/.test(nonce));
      const tx=me+'-'+nonce;
      const old=db.requests[tx];
      if(old){
        if(old.sha!==sha||old.parent!==(id||''))deny(409,'不可重复使用请求标识');
        return send(200,old);
      }
      const row=find(db);
      if(id){authCheck(row?.author===me&&available(row));if(row.versions.length!==expected)deny(409,'已有更新版本，请刷新后再提交');}
      const published=db.listings.filter(r=>r.author===me);
      if((!id&&published.length>=100)||(row&&row.versions.length>=80)||
        published.flatMap(r=>r.versions).reduce((n,r)=>n+r.bytes,bytes.length)>quota)deny(413,'已达到本地社区存储限额');
      const t=unpack(bytes);
      check(t.version===2 && JSON.parse(bytes.toString()).template.version===2,'请先用 Studio 升级旧包');
      const info=t.manifest;
      const ver={version:(row?.versions.length||0)+1,sha,name:info.name,category:info.category,
        pages:t.scene.slides.length,compatibility:info.compatibility,at:stamp(),bytes:bytes.length,source:info.source};
      const dataPath=blob(sha);
      if(!fs.existsSync(dataPath))save(dataPath,bytes);
      check(hash(fs.readFileSync(dataPath))===sha,'已存储的文件损坏');
      const result=update(state=>{
        const r=id?find(state):{id:uid(),author:me,versions:[],stars:[]};
        if(!id)state.listings.push(r);
        r.versions.push(ver);
        return state.requests[tx]={id:r.id,parent:id||'',version:ver.version,sha};
      });
      return send(201,result);
    }
    const row=find(db);
    if(!row)deny(404,'模板不存在');
    if(action==='moderate'&&method==='POST'){
      authCheck(actor.admin);
      const b=JSON.parse(await bodyBytes(req,4096));
      check(['hide','restore','feature','unfeature'].includes(b.action));
      return send(200,update(state=>{
        const item=find(state);
        if(b.action==='hide'||b.action==='restore')item.hidden=b.action==='hide';
        else item.featured=b.action==='feature';
        for(const report of state.reports)if(report.id===id&&!report.handled)report.handled={by:me,action:b.action,at:stamp()};
        return summary(item);
      }));
    }
    if(!action&&method==='DELETE'){
      authCheck(row.author===me);
      return send(200,update(state=>{find(state).withdrawn=true;return {id,withdrawn:true};}));
    }
    if(!available(row))deny(404,'模板已撤回或暂停展示');
    if(!action&&method==='GET')return send(200,{...summary(row),versions:row.versions});
    if(action==='download'&&method==='GET'){
      const v=q.has('version')?row.versions.find(x=>x.version===Number(q.get('version'))):row.versions.at(-1);
      if(!v)deny(404,'版本不存在');
      const data=fs.readFileSync(blob(v.sha));
      if(hash(data)!==v.sha)deny(409,'服务器文件校验失败');
      return send(200,data,{'content-type':'application/octet-stream','x-template-sha256':v.sha});
    }
    if(action==='star'&&['PUT','DELETE'].includes(method)){
      authCheck(row.author!==me);limit(me,'star',45);
      const set=new Set(row.stars);
      if(set.has(me)===(method==='PUT'))return send(200,summary(row));
      if(method==='PUT')set.add(me);else set.delete(me);
      return send(200,update(state=>{find(state).stars=[...set];return summary(find(state));}));
    }
    if(action==='report'&&method==='POST'){
      limit(me,'report',8);
      const report=JSON.parse(await bodyBytes(req,4096));
      const reason=clean(report.reason,300);check(reason.trim());
      return send(201,update(state=>{
        const item=find(state);authCheck(available(item));
        if(!state.reports.some(r=>r.id===id&&r.from===me&&!r.handled))state.reports.push({id,from:me,reason,at:stamp(),version:item.versions.length});
        return {reported:true};
      }));
    }
    deny(405,'操作不支持');
  }
  const server=http.createServer({maxHeaderSize:12288,requestTimeout:25000,headersTimeout:10000},(req,res)=>{
    handle(req,res).catch(e=>{
      if(res.headersSent)return res.destroy();
      const status=e.http||400;
      res.writeHead(status,{'content-type':'application/json;charset=utf-8','cache-control':'no-store'});
      res.end(json({error:e.http||e.code==='INVALID'?e.message:'无效的模板包或请求'}));
    });
  });
  server.maxConnections=48;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(done=>{server.close(done);server.closeAllConnections?.();})};
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
  const root=path.resolve(process.env.ZUVO_HUB_DATA||'.zppt/community-reference');
  const config=path.join(root,'members.json');
  if(process.argv.includes('--init')){
    check(!fs.existsSync(config)&&!exists(root,'projects')&&!exists(root,'.zppt'),'请选择空的独立社区目录');
    const rows=accounts();
    const credentials=path.join(root,'first-login.json');
    check(!fs.existsSync(credentials),'登录文件已存在');
    save(config,json(members(rows)));save(credentials,JSON.stringify(rows,null,2));
    console.log('已初始化。请将账号密钥分别交给使用者并安全保管，初始登录信息位于 '+credentials);
  }else{
    const service=await startCommunity({root,users:read(config,[]),port:Number(process.env.ZUVO_HUB_PORT||4718)});
    console.log('Zuvo Design Hub '+service.url);
  }
}
