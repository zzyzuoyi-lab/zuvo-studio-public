import { PACKAGE_VERSION } from '../identity.js';
import http from 'node:http';
import crypto from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { projectTools } from './project-tools.js';
import { DSH } from './dsh-acp.js';

// A short-lived, independently authorized loopback MCP endpoint. The Studio
// token and the general project API never enter the harness's environment.
export async function serveDshTools(info, project, owner, onCall) {
  const studio = await projectTools(info,project,owner,{agent_id:DSH,name:'DeepSeek Harness'});
  const tools=studio.definitions.map(({type,...tool})=>tool);
  const auth='Bearer '+crypto.randomBytes(32).toString('hex');
  const listener=http.createServer(async(req,res)=>{
    if (req.headers.host!=='127.0.0.1:'+listener.address()?.port || req.headers.origin ||
        req.url!=='/mcp' || req.headers.authorization!==auth) {res.writeHead(403).end();return}
    if(req.method!=='POST'){res.writeHead(405).end();return}
    const rpc=new Server({name:'zuvo',version:PACKAGE_VERSION},{capabilities:{tools:{}}});
    rpc.setRequestHandler(ListToolsRequestSchema,async()=>({tools}));
    rpc.setRequestHandler(CallToolRequestSchema,async({params})=>{
      const a=owner();
      if(!a||a.cancelled)return {isError:true,content:[{type:'text',text:'No active Studio turn.'}]};
      onCall(params.name);
      const result=await studio.invoke({tool:params.name,arguments:params.arguments||{},threadId:a.thread,turnId:a.turn});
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
