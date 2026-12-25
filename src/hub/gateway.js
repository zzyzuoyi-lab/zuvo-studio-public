import crypto from 'node:crypto';
import {check,clean,hash,json,issue,MAX_BYTES,sourceId,unpack} from './codec.js';

// A Studio account is scoped to a browser tab. HTTP origins are operator-configured,
// never read from third-party packages, request bodies, or community responses.
export class CommunityClient {
  constructor(lib,origin='http://127.0.0.1:4718'){
    this.lib=lib;
    this.origin=origin;
    this.accounts=new Map();
    this.prepared=new Map();
  }
  async request(token,endpoint,{method='GET',headers={},body,download=false,retry=true}={}){
    const url=new URL(this.origin);
    check(!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&
      (url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)),'社区地址无效，远程服务必须使用 HTTPS');
    check(/^[a-zA-Z0-9._-]{24,180}$/.test(token),'请填写有效的社区密钥');
    let r;
    try{r=await fetch(url.origin+'/v1/'+endpoint,{method,headers:{authorization:'Bearer '+token,...headers},body,
      redirect:'error',signal:AbortSignal.timeout(14000)});}
    catch{
      if(retry)return this.request(token,endpoint,{method,headers,body,download,retry:false});
      issue('社区服务不可用，已重试。本地模板仍可使用。');
    }
    const max=download?MAX_BYTES:2*1024*1024;
    if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();issue('响应超过限制');}
    let n=0;const pieces=[];
    for await(const chunk of r.body){
      if((n+=chunk.length)>max) issue('响应超过限制');
      pieces.push(chunk);
    }
    const data=Buffer.concat(pieces);
    if(!r.ok){
      if(retry&&[502,503,504].includes(r.status))return this.request(token,endpoint,{method,headers,body,download,retry:false});
      const desc={401:'社区登录已失效',403:'没有该操作的权限',404:'模板或版本不可用',409:'版本或文件校验冲突，请刷新重试',413:'超过社区文件限制',429:'请求太频繁，请稍后再试'};
      issue(desc[r.status]||'社区拒绝了请求，请检查模板及配置。');
    }
    if(download){
      check(hash(data)===r.headers.get('x-template-sha256'),'社区响应摘要错误');
      return data;
    }
    try{return JSON.parse(data.toString('utf8'));}catch{issue('社区响应不完整');}
  }
  async handle(action,b,key) {
    const now=Date.now();
    for(const [id,session] of this.accounts)if(session.expires<now)this.accounts.delete(id);
    for(const [id,r]of this.prepared)if(r.expires<now)this.prepared.delete(id);
    if(action==='login'){
      const me=await this.request(b.token,'me');
      check(typeof me.id==='string');
      check(this.accounts.size<100,'登录会话过多');
      const session=crypto.randomBytes(32).toString('hex');
      this.accounts.set(session,{token:b.token,expires:now+8*3600*1000});
      return {session,user:me.id,admin:!!me.admin};
    }
    if(action==='logout'){this.accounts.delete(key);return {ok:true};}
    const credential=this.accounts.get(key);
    check(!!credential,'请先登录社区');
    const call=(...args)=>this.request(credential.token,...args);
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
      const result=await call('templates'+(review.parent?'/'+review.parent:''),{method:'POST',body:bytes,
        headers:{'content-type':'application/octet-stream','idempotency-key':b.challenge,'x-base-version':String(review.version),
          'x-template-sha256':review.sha,'x-review-confirmed':review.sha}});
      check(result.sha===review.sha,'上传回执与待发布包不符');
      this.prepared.delete(b.challenge);
      return result;
    }
    check(typeof b.id==='string'&&/^[a-f0-9]{24}$/.test(b.id),'模板编号无效');
    const endpoint='templates/'+b.id;
    if(action==='detail')return call(endpoint);
    if(action==='star')return call(endpoint+'/star',{method:b.on?'PUT':'DELETE'});
    if(action==='withdraw'){check(b.confirm===b.id);return call(endpoint,{method:'DELETE'});}
    if(action==='report')return call(endpoint+'/report',{method:'POST',body:json({reason:clean(b.reason,300)})});
    if(action==='moderate')return call(endpoint+'/moderate',{method:'POST',body:json({action:b.operation})});
    if(['preview','download','cover'].includes(action)){
      check(Number.isInteger(b.version)&&b.version>=1);
      const expected=sourceId(b.sha);
      const bytes=await call(endpoint+'/download?version='+b.version,{download:true});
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
