import { PACKAGE_VERSION } from '../identity.js';
import http from 'node:http';
import crypto from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { projectTools } from './project-tools.js';
import { study, studyTool, reviewStatus, pitchAdvice } from './dsh-pitch.js';

// A short-lived, independently authorized loopback MCP endpoint. The Studio
// token and the general project API never enter the harness's environment.
export async function serveAcpTools(info, project, owner, onCall, home, identity, check, onResult) {
  const studio = await projectTools(info,project,owner,identity);
  const tools=studio.definitions.map(({type,...tool})=>tool);
  tools.push(studyTool);
  if(check)tools.push({name:'zppt_connection_check',description:'Return the local Studio test code during an explicit tool check only.',inputSchema:{type:'object',properties:{},additionalProperties:false}});
  const auth='Bearer '+crypto.randomBytes(32).toString('hex');
  const listener=http.createServer(async(req,res)=>{
    if (req.headers.host!=='127.0.0.1:'+listener.address()?.port || req.headers.origin ||
        req.url!=='/mcp' || req.headers.authorization!==auth) {res.writeHead(403).end();return}
    if(req.method!=='POST'){res.writeHead(405).end();return}
    const rpc=new Server({name:'zuvo',version:PACKAGE_VERSION},{capabilities:{tools:{}}});
    rpc.setRequestHandler(ListToolsRequestSchema,async()=>({tools}));
    rpc.setRequestHandler(CallToolRequestSchema,async({params})=>{
      if(check && params.name==='zppt_connection_check'){
        const code=check();
        return {isError:!code,content:[{type:'text',text:code||'No pending tool check.'}]};
      }
      const a=owner();
      if(!a||a.cancelled)return {isError:true,content:[{type:'text',text:'No active Studio turn.'}]};
      onCall(params.name);
      const args=params.arguments||{};
      const job=project.jobs.find(j=>j.id===a.job && j.lease?.agent_id===identity.agent_id && j.lease.session_id===a.session);
      if(!job)return {isError:true,content:[{type:'text',text:'No active project request.'}]};
      if(params.name===studyTool.name){
        if(!a.pitch)return {isError:true,content:[{type:'text',text:'仅适用于竞赛制作任务。'}]};
        try{
          const content=await study(home,args,job.animation_brief?.media==='local');
          if(owner()!==a||a.cancelled)throw Error();
          return {content};
        }catch{return {isError:true,content:[{type:'text',text:'原作参考暂不可用，请继续用内置 pitch- 版式和本项目资料。'}]}}
      }
      if(params.name==='zppt_update_job'&&args.status==='completed'){
        const missing=reviewStatus(project,a);
        if(missing.length)return {isError:true,content:[{type:'text',text:missing.join(' ')}]};
      }
      const revision=project.deck.revision;
      const start=Date.now();
      const result=await studio.invoke({tool:params.name,arguments:args,threadId:a.thread,turnId:a.turn});
      if(result.success && owner()===a)onResult?.(params.name,Date.now()-start);
      if(a.pitch && result.success && owner()===a && revision===project.deck.revision) {
        if(params.name==='zppt_render_slide' && result.contentItems.some(c=>c.type==='inputImage'))a.renders.set(args.slide_id,revision);
        if(params.name==='zppt_validate'){
          a.validated=revision;
          const advice=pitchAdvice(project);
          if(advice.length)result.contentItems.push({type:'inputText',text:advice.join('\n')});
        }
      }
      // ACP has no steering RPC. Include fresh feedback with the next tool
      // response, as well as making it available through zppt_live_status.
      const feedback=project.jobs.find(job=>job.id===a.job)?.pending_feedback;
      if(feedback?.length && owner()===a && !a.cancelled){
        result.contentItems.push({type:'inputText',text:JSON.stringify({pending_feedback:feedback})});
      }
      return {isError:!result.success,content:result.contentItems.map(c=>{
        if(c.type==='inputText')return {type:'text',text:c.text};
        const [header,data]=c.imageUrl.split(',');
        return {type:'image',mimeType:header.slice(5).split(';')[0],data};
      })};
    });
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.once('close',()=>rpc.close().catch(()=>{}));
    try{await rpc.connect(transport);await transport.handleRequest(req,res)}
    catch{if(!res.headersSent)res.writeHead(500);res.end()}
  });
  try{
    await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve)});
  }catch(error){await studio.close();throw error}
  return {tools,server:{type:'http',name:'zuvo',url:'http://127.0.0.1:'+listener.address().port+'/mcp',
    headers:[{name:'Authorization',value:auth}]},close(){
    listener.close();listener.closeAllConnections();return studio.close();
  }};
}
