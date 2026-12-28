import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {check,clean,hash,json,issue,MAX_BYTES,sourceId,unpack,pack,raster} from './codec.js';

// A Studio account is scoped to a browser tab. HTTP origins are operator-configured,
// never read from third-party packages, request bodies, or community responses.
export class CommunityClient {
  constructor(lib,origin){
    this.lib=lib;
    this.origin=origin||null;
    this.pilotRoot=path.join(lib.root,'../hub-pilot');
    this.accounts=new Map();
    this.prepared=new Map();
  }
  async local(){
    if(!this.localServer){
      this.localServer=import('./pilot.js').then(m=>m.startPilot({root:this.pilotRoot})).catch(e=>{
        this.localServer=null;
        if(e.code==='ERR_UNKNOWN_BUILTIN_MODULE')issue('本机试用请使用 Node.js 22.13+ 或新版桌面包');
        issue('无法打开试用数据库，请检查工作区写入权限和磁盘空间');
      });
    }
    return this.localServer;
  }
  async close(){
    this.accounts.clear();this.prepared.clear();
    if(this.localServer)await (await this.localServer).close();
  }
  async request(origin,token,endpoint,{method='GET',headers={},body,download=false,cover=false,retry=method==='GET'}={}){
    check(URL.canParse(origin),'社区地址无效');
    const url=new URL(origin);
    check(!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&
      (url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)),'社区地址无效，远程服务必须使用 HTTPS');
    if(token!==null)check(/^[a-zA-Z0-9._-]{24,180}$/.test(token),'请填写有效的社区密钥');
    const again=()=>this.request(origin,token,endpoint,{method,headers,body,download,cover,retry:false});
    const max=download?MAX_BYTES:cover?65536:2*1024*1024;
    let r,data;
    try{
      r=await fetch(url.origin+'/v1/'+endpoint,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...headers},body,
        redirect:'error',signal:AbortSignal.timeout(download||headers['x-template-sha256']?360000:16000)});
      if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();issue('响应超过限制');}
      let n=0;const pieces=[];
      for await(const chunk of r.body){
        if((n+=chunk.length)>max)issue('响应超过限制');
        pieces.push(chunk);
      }
      data=Buffer.concat(pieces,n);
    }catch(e){
      if(e.code==='INVALID')throw e;
      if(retry)return again();
      issue('社区服务不可用，请稍后重试。本地模板仍可使用。');
    }
    if(!r.ok){
      if(retry&&[502,503,504].includes(r.status))return again();
      if(r.status===401&&token!==null&&endpoint!=='me')issue('社区登录已失效，请重新登录','HUB_AUTH');
      let message;
      try{message=JSON.parse(data.toString()).error;}catch{}
      if(r.status===413&&(!message||message==='请求体过大'))
        issue('上传被社区或代理拦截，请管理员核对模板包上限和代理请求体限制。');
      if(r.status===500&&headers['x-template-sha256'])
        issue('社区未能保存模板。请管理员检查服务端版本、模板兼容性与存储空间。本地模板仍在。');
      issue(typeof message==='string'&&message.length<160?message:'社区拒绝了请求，请检查模板及配置。');
    }
    if(download){
      check(hash(data)===r.headers.get('x-template-sha256'),'社区响应摘要错误');
      return data;
    }
    if(cover){
      const img=raster(data);
      check(img.w===512&&img.h===288&&img.type==='jpg'&&img.bytes.equals(data),'无效封面');
      return {sha:r.headers.get('x-template-sha256'),image:'data:image/jpeg;base64,'+data.toString('base64')};
    }
    try{return JSON.parse(data.toString('utf8'));}catch{issue('社区响应不完整');}
  }
  forget(key){
    this.accounts.delete(key);
    for(const [id,r] of this.prepared)if(r.key===key)this.prepared.delete(id);
    // Full previews are workspace-local, not part of a saved template library.
    this.lib.transient.clear();
  }
  async handle(action,b,key) {
    const now=Date.now();
    for(const [id,session] of this.accounts)if(session.expires<now)this.forget(id);
    for(const [id,r]of this.prepared)if(r.expires<now)this.prepared.delete(id);
    if(action==='status'){
      const configured=!!this.origin;
      return {local:!configured,host:configured&&URL.canParse(this.origin)?new URL(this.origin).host:'',initialized:configured||fs.existsSync(path.join(this.pilotRoot,'hub.sqlite'))&&!(await this.local()).needsOwner()};
    }
    if(['login','register','setup'].includes(action)){
      const legacy=action==='login'&&typeof b.token==='string';
      check(action!=='setup'||!this.origin,'远端社区需管理员邀请码');
      check(this.accounts.size<100,'登录会话过多');
      const local=!legacy&&!this.origin?await this.local():null;
      const origin=this.origin||local?.url||'http://127.0.0.1:4718';
      if(action==='setup')check(local.needsOwner(),'已创建管理员，请登录');
      const me=legacy?await this.request(origin,b.token,'me'):
        await this.request(origin,null,action==='login'?'login':'register',{method:'POST',
          body:json({name:b.name,password:b.password,invite:action==='setup'?local.ownerCode():b.invite})});
      const token=legacy?b.token:me.token;
      check(typeof me.id==='string'&&typeof token==='string');
      const session=crypto.randomBytes(32).toString('hex');
      this.accounts.set(session,{token,origin,pilot:!!me.pilot,expires:now+8*3600*1000});
      return {session,user:me.id,admin:!!me.admin,pilot:!!me.pilot,local:!!local};
    }
    const credential=this.accounts.get(key);
    if(action==='logout'){
      this.forget(key);
      if(credential?.pilot)await this.request(credential.origin,credential.token,'logout',{method:'POST'});
      return {ok:true};
    }
    if(!credential)issue('请先登录社区','HUB_AUTH');
    const call=async(...args)=>{
      try{
        const result=await this.request(credential.origin,credential.token,...args);
        if(!this.accounts.has(key))issue('请重新登录','HUB_AUTH');
        return result;
      }catch(e){
        if(e.code==='HUB_AUTH')this.forget(key);
        throw e;
      }
    };
    if(action==='admin')return call('admin');
    if(action==='invite')return call('invites',{method:'POST'});
    if(action==='member')return call('members',{method:'POST',body:json({name:b.name,disabled:b.disabled})});
    if(action==='list'||action==='reports'){
      const q=new URLSearchParams();
      for(const k of ['q','category','tab','page','limit'])if(b[k]!==undefined)q.set(k,String(b[k]).slice(0,128));
      return call((action==='list'?'templates':'reports')+'?'+q);
    }
    if(action==='review'){
      const packet=this.lib.detail(b.template);
      const challenge=crypto.randomBytes(20).toString('hex');
      check(!b.id||/^[a-f0-9]{24}$/.test(b.id));
      check(this.prepared.size<150,'待确认操作过多');
      this.prepared.set(challenge,{key,sha:packet.id,parent:b.id||'',version:b.version||0,expires:now+10*60000});
      return {challenge,packet};
    }
    if(action==='publish'){
      const review=this.prepared.get(b.challenge);
      check(review&&review.key===key&&review.sha===b.confirm&&b.rights===true&&b.privacy===true,'须核对本次上传文件、隐私和授权');
      const bytes=this.lib.bytes(review.sha);
      let cover=Buffer.alloc(0);
      const extra={};
      if(credential.pilot){
        check(b.grant===true&&typeof b.ai==='boolean','请确认复用许可和 AI 声明');
        if(b.cover){
          check(typeof b.cover==='string'&&b.cover.startsWith('data:image/jpeg;base64,'),'封面格式错误');
          cover=Buffer.from(b.cover.slice(23),'base64');
          check(cover.length<=65536,'封面过大');
        }
        Object.assign(extra,{'x-cover-length':String(cover.length),'x-ai-origin':b.ai?'yes':'no','x-license-confirmed':'community-use'});
      }
      const result=await call('templates'+(review.parent?'/'+review.parent:''),{method:'POST',retry:true,body:cover.length?Buffer.concat([cover,bytes]):bytes,
        headers:{...extra,'content-type':'application/octet-stream','idempotency-key':b.challenge,'x-base-version':String(review.version),
          'x-template-sha256':review.sha,'x-review-confirmed':review.sha}});
      check(result.sha===review.sha,'上传回执与待发布包不符');
      this.prepared.delete(b.challenge);
      return result;
    }
    check(typeof b.id==='string'&&/^[a-f0-9]{24}$/.test(b.id),'模板编号无效');
    const endpoint='templates/'+b.id;
    if(action==='detail')return call(endpoint+(Number.isInteger(b.version)?'?version='+b.version:''));
    if(action==='like')return call(endpoint+'/like',{method:b.on?'PUT':'DELETE'});
    if(action==='star')return call(endpoint+'/star',{method:b.on?'PUT':'DELETE'});
    if(action==='withdraw'){check(b.confirm===b.id);return call(endpoint,{method:'DELETE'});}
    if(action==='report')return call(endpoint+'/report',{method:'POST',body:json({reason:clean(b.reason,300),version:b.version})});
    if(action==='moderate')return call(endpoint+'/moderate',{method:'POST',body:json({action:b.operation,reason:b.reason,version:b.version,ticket:b.ticket})});
    if(['preview','download','cover'].includes(action)){
      check(Number.isInteger(b.version)&&b.version>=1);
      const expected=sourceId(b.sha);
      if(action==='cover'&&credential.pilot){
        const result=await call(endpoint+'/cover?version='+b.version,{cover:true});
        check(result.sha===expected,'封面与版本不符');
        return result;
      }
      let bytes;
      if(credential.pilot&&this.lib.transient.has(expected)){
        // Reauthorize cached previews against the current account and version
        // before importing. No second transfer of a large package.
        const detail=await call(endpoint);
        check(!detail.hidden&&detail.versions.some(v=>v.sha===expected&&v.version===b.version&&v.status!=='rejected'),'该版本已不可用');
        const cached=pack(this.lib.transient.get(expected));
        if(hash(cached)===expected)bytes=cached;
      }
      bytes??=await call(endpoint+'/download?version='+b.version,{download:true});
      check(hash(bytes)===expected,'下载版本和详情页不匹配');
      if(action==='download')return this.lib.import(bytes,'community');
      const t=unpack(bytes);
      if(action==='cover'){
        const scene=t.scene.slides[0],refs=new Set([scene.background?.image,...scene.elements.flatMap(e=>[e.src,e.poster,e.textFill?.src])]);
        const media={};
        for(const a of t.assets)if(refs.has(a.src))media[a.src]='data:'+(a.src.endsWith('.mp4')?'video/mp4':a.src.endsWith('.jpg')?'image/jpeg':'image/png')+';base64,'+a.data;
        return {slides:[scene],theme:t.scene.theme,media};
      }
      if(this.lib.transient.size>=3)this.lib.transient.delete(this.lib.transient.keys().next().value);
      this.lib.transient.set(expected,t);
      return {id:expected,manifest:t.manifest,recipe:t.recipe,variables:t.variables,pages:t.scene.slides.length};
    }
    issue('未知社区操作');
  }
}
