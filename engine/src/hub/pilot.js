// Only the community API listens here. The Studio editor, Agent transports
// and workspace filesystem never share this HTTP router.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PilotStore, COVER_BYTES, requireHub } from './pilot-store.js';
import { bodyBytes } from './community.js';
import { MAX_BYTES } from './codec.js';

export async function startPilot({root,port=0,...limits}){
  const store=new PilotStore(root,limits);
  const rates=new Map();
  let authenticating=0,uploads=0,downloads=0;
  const limit=(id,kind,max)=>{
    const key=id+'/'+kind,now=Date.now();
    const e=rates.get(key);
    if(!e||now>=e.until)rates.set(key,{until:now+60000,n:1});
    else requireHub(++e.n<=max,429,'请求频繁，请稍后重试');
  };
  async function handle(req,res){
    const {method,headers:h}=req;
    const reply=(data,status=200)=>{res.writeHead(status,{'content-type':'application/json;charset=utf-8'});res.end(JSON.stringify(data));};
    const read=async()=>JSON.parse((await bodyBytes(req,4096)).toString('utf8'));
    requireHub(!h.origin,403,'请通过 Studio 访问');
    const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost');
    if((p==='/v1/login'||p==='/v1/register')&&method==='POST'){
      limit('server','login',60);
      const data=await read();
      requireHub(authenticating<2,429,'登录请求较多，请稍后再试');
      authenticating++;
      try{return reply(await store.authenticate(data,p==='/v1/register'));}
      finally{authenticating--;}
    }
    if(method==='GET'&&p==='/v1/capabilities')return reply({templateBytes:MAX_BYTES,coverBytes:COVER_BYTES,scenario:true,shortcut:true});
    const token=/^Bearer ([a-f0-9]{64})$/.exec(h.authorization||'')?.[1]||'';
    const me=()=>store.actor(token);
    const actor=me(),id=actor.id;
    limit(id,'all',300);
    if(method==='GET'){
      if(p==='/v1/me')return reply(actor);
      if(p==='/v1/admin')return reply(store.overview(actor));
      if(p==='/v1/reports')return reply(store.reports(actor,q));
      if(p==='/v1/templates')return reply(store.list(actor,q));
    }
    if(method==='POST'){
      if(p==='/v1/logout')return reply(store.logout(token));
      if(p==='/v1/invites'){limit(id,'invite',40);return reply(store.issueInvite(actor));}
      if(p==='/v1/members'){const b=await read();return reply(store.disable(me(),b));}
    }
    const match=/^\/v1\/templates(?:\/([a-f0-9]{24})(?:\/(download|cover|like|star|moderate|report))?)?$/.exec(p);
    requireHub(match,404,'未知地址');
    const [,work,action]=match;
    if(method==='POST'&&!action){
      limit(id,'submit',8);
      requireHub(uploads<1,429,'上传繁忙，请稍后再试');
      uploads++;
      try{
        const bytes=await bodyBytes(req,MAX_BYTES+COVER_BYTES);
        return reply(store.publish(me(),work,h,bytes),201);
      }finally{uploads--;}
    }
    requireHub(work,405);
    if(method==='GET'&&!action)return reply(store.detail(actor,work,Number(q.get('version'))));
    if(method==='DELETE'&&!action)return reply(store.withdraw(actor,work));
    if(method==='GET'&&(action==='download'||action==='cover')){
      const cover=action==='cover',ver=Number(q.get('version'));
      requireHub(Number.isSafeInteger(ver)&&ver>0);
      if(!cover){
        limit(id,'download',24);
        requireHub(downloads<4,429,'下载队列繁忙，请稍后重试');
      }
      const {bytes,sha}=store.fetch(actor,work,ver,cover);
      if(!cover){downloads++;res.once('close',()=>{downloads--;});}
      res.writeHead(200,{'content-type':cover?'image/jpeg':'application/octet-stream','content-length':bytes.length,'x-template-sha256':sha});
      return res.end(bytes);
    }
    if(['star','like'].includes(action)&&['PUT','DELETE'].includes(method)){
      limit(id,action,45);return reply(store.react(actor,work,action,method==='PUT'));
    }
    if(action==='moderate'&&method==='POST'){
      const b=await read();return reply(store.moderate(me(),work,b));
    }
    if(action==='report'&&method==='POST'){
      limit(id,'report',8);const b=await read();return reply(store.report(me(),work,b));
    }
    requireHub(false,405);
  }
  const server=http.createServer({requestTimeout:360000,headersTimeout:12000,maxHeaderSize:8192},(req,res)=>{
    res.setHeader('cache-control','no-store');
    res.setHeader('x-content-type-options','nosniff');
    res.setHeader('content-security-policy',"default-src 'none'");
    handle(req,res).catch(err=>{
      if(res.headersSent)return res.destroy();
      const incompatible=['INVALID_OP','VALIDATION_FAILED','INVALID_DECK'].includes(err.code);
      const invalid=err.code==='INVALID'||err instanceof SyntaxError;
      const status=err.http||(incompatible?422:invalid?400:500);
      const reason=incompatible?'模板使用了社区暂不支持的对象或动画，请检查社区和桌面版本。':invalid?'请求或模板未通过校验':'社区内部错误';
      if(status===500)console.error('Design Hub request failed',req.method,err.code||err.name);
      res.writeHead(status,{'content-type':'application/json;charset=utf-8'});
      res.end(JSON.stringify({error:err.http?err.message:reason}));
    });
  });
  server.maxConnections=48;
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  }catch(e){store.close();throw e;}
  return {
    url:'http://127.0.0.1:'+server.address().port,
    needsOwner:()=>store.empty(),
    ownerCode:()=>store.issueInvite(null).code,
    close:()=>new Promise(resolve=>{
      server.close(()=>{store.close();resolve();});
      server.closeAllConnections();
    })
  };
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
  const root=process.env.ZUVO_HUB_DATA;
  if(!root||!path.isAbsolute(root))throw Error('请将 ZUVO_HUB_DATA 设为独立的绝对路径');
  process.umask(0o077);
  if(process.argv.includes('--init')){
    const store=new PilotStore(root);
    try{console.log('管理员邀请码（48 小时内使用一次）：'+store.issueInvite(null).code);}
    finally{store.close();}
  }else{
    const hub=await startPilot({root,port:Number(process.env.ZUVO_HUB_PORT||4718),
      quota:Number(process.env.ZUVO_HUB_MIB||5120)*1024**2,perUser:Number(process.env.ZUVO_HUB_USER_MIB||256)*1024**2});
    console.log('Zuvo Design Hub · '+hub.url);
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>hub.close());
  }
}
