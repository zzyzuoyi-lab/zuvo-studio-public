import {attachmentName} from '../../studio/export-names.js';
import { CommunityClient } from './gateway.js';
import { Distiller } from './distill.js';
import { TemplateLibrary } from './library.js';
import { check,issue,MAX_BYTES } from './codec.js';
import { RuntimeError } from '../runtime/deck.js';

export function templateRoutes({home,store,send,readBody,readJson,communityUrl}) {
  const library=new TemplateLibrary(home,store);
  const distill=new Distiller(library);
  const community=new CommunityClient(library,communityUrl);
  async function handle(req,res,url,parts,transport){
    const [, ,route,id,sub]=parts, post=req.method==='POST', get=req.method==='GET';
    if(post){
      check(req.headers['x-zppt-token'] && (!req.headers.origin||req.headers.origin==='http://'+req.headers.host),'仅允许来自当前 Studio 的操作');
    }
    if(route==='community'&&post){
      check(!['mcp','cli','bridge'].includes(transport),'社区操作需在 Studio 从本人账号发起');
      const input=await readJson(req,id==='publish'?110000:20000);
      const session=req.headers['x-hub-session'];
      // Only the interactive client requests a stream. Preserve the JSON API
      // for older clients and send no credentials or raw package bytes here.
      if(id==='preview'&&req.headers.accept==='application/x-ndjson'){
        const abort=new AbortController();
        const emit=event=>{if(!res.destroyed)res.write(JSON.stringify(event)+'\n');};
        res.once('close',()=>abort.abort());
        res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store'});
        try{
          const result=await community.handle(id,input,session,{signal:abort.signal,progress:progress=>emit({progress})});
          emit({result});
        }catch(e){
          emit({error:e instanceof RuntimeError?{code:e.code,message:e.message}:{message:'无法读取模板，请重试。'}});
        }finally{res.end();}
        return;
      }
      const result=await community.handle(id,input,session);
      return send(res,200,result);
    }
    if(route==='distill'){
      if(get)return send(res,200,distill.status(id));
      check(post);
      const body=await readJson(req,32000);
      if(id==='claim'||id==='submit'){
        check(['mcp','cli'].includes(transport)&&body.actor?.kind==='agent'&&body.actor.id);
        const a=store.registry.get(body.actor.id);
        check(a&&store.registry.isOnline(a),'请先注册及连接 Agent');
        return send(res,200,id==='claim'?distill.claim(body.actor.id):distill.submit(body.actor.id,body));
      }
      check(!['mcp','cli','bridge'].includes(transport),'须由用户主动确认');
      if(body.provider==='dsh-local'){
        const s=store.get(body.project).dsh;
        check(s&&!s.closed&&!s.changing&&['ready','working'].includes(s.phase),'请先连接 DeepSeek Harness');
        const {model,effort}=s.selection.mode==='manual'?s.selection:s.defaults;
        check(model&&model===body.selection?.model&&effort===body.selection?.effort,'模型设置已变化，请重新核对。');
        body.selection={model,effort};
      }
      if(id==='estimate')return send(res,200,distill.estimate(body.id,body.provider,body.refresh,body.selection));
      if(id==='start')return send(res,202,distill.start(body.id,body));
      if(id==='cancel')return send(res,200,distill.cancel(body.ticket));
      issue('未知提炼请求');
    }
    if(route==='local'&&get&&!id)return send(res,200,{templates:library.list()});
    if(route==='styles'){
      check(!['mcp','bridge','cli'].includes(transport),'请在 Studio 内管理样式库');
      if(get)return send(res,200,{items:library.listStyles(id)});
      if(post&&id==='create')return send(res,201,library.makePreset(await readJson(req,24000)));
      if(post&&id==='remove'){
        const b=await readJson(req,1024);
        return send(res,200,library.forgetStyle(b.id,b.kind));
      }
    }
    if(route==='inspect'&&post){
      check(!['mcp','bridge','cli'].includes(transport),'仅限 Studio 本机预览');
      const b=await readJson(req,320000);
      return send(res,200,library.inspect(b.project,b));
    }
    if(route==='build'&&post){
      const b=await readJson(req,['mcp','bridge','cli'].includes(transport)?320000:MAX_BYTES+512000);
      return send(res,200,library.build(b.project,b));
    }
    if(route==='import'&&post)return send(res,201,library.import(await readBody(req,MAX_BYTES)));
    if(route==='local'&&id){
      if(get&&!sub)return send(res,200,library.detail(id));
      if(get&&sub==='download')return send(res,200,library.bytes(id),{'content-type':'application/octet-stream','content-disposition':attachmentName(library.index[id].name,'ztemplate')});
      if(get&&sub==='browse')return send(res,200,library.organize(id));
      if(post&&sub==='styles'){
        check(!['mcp','bridge','cli'].includes(transport),'请在 Studio 内确认导入');
        const b=await readJson(req,1024);
        return send(res,200,library.importStyles(id,b.kind));
      }
      if(post&&sub==='remove'){
        check(transport==='studio'&&req.headers.origin==='http://'+req.headers.host&&parts.length===5,'请在本地模板中确认删除。');
        const confirmation=await readJson(req,1024);
        check(!distill.running.has(id),'该模板正在提炼中，请稍后再试。');
        const result=library.remove(id,confirmation);
        for(const [key,item] of community.prepared)if(item.sha===id)community.prepared.delete(key);
        return send(res,200,result);
      }
      if(post&&sub==='organize'){
        check(!['mcp','bridge','cli'].includes(transport),'请在本地模板中确认。');
        return send(res,201,library.organize(id,true));
      }
      if(get&&sub==='preview')return send(res,200,library.preview(id,url.searchParams.get('mode')));
      if(get&&sub==='assets'&&parts.length===6){
        const {data,type}=library.media(id,parts[5]);
        return send(res,200,data,{'content-type':type,'cache-control':'private, max-age=3600','content-security-policy':"default-src 'none'; sandbox"});
      }
      if(post&&sub==='review')return send(res,200,library.edit(id,await readJson(req,12000)));
      if(post&&sub==='install'){
        check(!['mcp','bridge','cli'].includes(transport),'请在 Studio 中审阅并安装');
        return send(res,200,library.install(id,await readJson(req,2000)));
      }
      if(post&&sub==='use'){
        const body=await readJson(req,MAX_BYTES);
        const fromAgent=['mcp','bridge','cli'].includes(transport);
        if(fromAgent)check(body.actor?.kind==='agent'&&body.actor.id,'Agent 需要声明身份');
        return send(res,200,library.use(id,body,fromAgent?body.actor:null));
      }
    }
    issue('未找到设计库操作','NOT_FOUND');
  }
  return {handle,library,close:()=>{distill.close();return community.close();}};
}
