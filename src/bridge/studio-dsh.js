import crypto from 'node:crypto';
import path from 'node:path';
import { DSH, Acp, catalog, findHarness, harnessOptions, isAccountModel, useAccount } from './dsh-acp.js';
import { serveAcpTools } from './dsh-tools.js';
import { pitchInstructions, reviewStatus } from './dsh-pitch.js';
import { prompt } from './studio-codex.js';
import { jobImages } from './image-generation.js';
import { followDefault, supports } from './codex-models.js';
import { RuntimeError } from '../runtime/deck.js';
import { ProjectSessions, switchState } from './session-switch.js';

const eligible = id=>j=>j.routing?.mode==='manual' && j.routing.target_agent_id===id &&
  !j.routing.target_session_id && ['queued','assigned','blocked'].includes(j.status);
const reason=e=>e?.code==='DSH_ACCOUNT'?'account':e?.code==='ENOENT'?'missing':/401|403|credential|unauthorized|login|api.key|余额|insufficient/i.test(e?.message)?'login':
  /unsupported|method not found|invalid params/i.test(e?.message)?'version':/timed out/i.test(e?.message)?'timeout':'unavailable';
const notify=(p,key)=>p.emit(key+'-session');
const owns=(s,j)=>j?.lease?.agent_id===s.agent.id&&j.lease.session_id===s.session;
const ready=s=>s&&!s.closed&&['ready','working'].includes(s.phase);

export function acpState(p,key) {
  const s=p[key];
  return {phase:s?.phase||'off',step:s?.step||null,error:s?.error||null,
    // An external listener cannot confirm Studio's billing route.
    listening:false,...switchState(s),...(s?.metrics?{metrics:{...s.metrics}}:{}),
    ...(ready(s)?{models:{...s.models,selection:s.selection,defaults:s.defaults},elapsed:s.elapsed}: {})};
}
export const dshState=p=>acpState(p,'dsh');

// The ACP transport, job leases, cancellation and quality gates are shared.
// Providers supply their own authentication and model verification.
export class StudioAcp {
  constructor(home,info,create,agent){
    this.home=home;this.info=info;this.create=create;this.agent=agent;
    this.sessions=new ProjectSessions(agent.key,eligible(agent.id));
  }
  state(p){return acpState(p,this.agent.key)}
  connect(p,options){
    const current=p[this.agent.key];
    if(current&&!current.closed||p.jobs.some(j=>j.lease?.agent_id===this.agent.id))return this.state(p);
    const s=new Session(this,p);
    if(!this.sessions.attach(p,s,options))return this.state(p);
    notify(p,this.agent.key);
    s.start(options).catch(e=>s.close(this.agent.reason(e)));
    return this.state(p);
  }
  disconnect(p){
    if(p[this.agent.key]?.active)throw new RuntimeError('JOB_ACTIVE','请先取消正在执行的任务，或等它完成。');
    this.sessions.disconnect(p);p[this.agent.key]=null;notify(p,this.agent.key);return this.state(p);
  }
  async models(p,action,choice){
    const s=p[this.agent.key];
    if(!ready(s)||s.changing || (this.agent.check && s.active))throw new RuntimeError('INVALID','请等待助手空闲后再切换模型。');
    s.changing=true;
    try {
      await s.configure(action,choice);
      return this.state(p);
    } catch(e) {
      if(e instanceof RuntimeError)throw e;
      if (this.agent.reason(e)==='account') {
        if(!s.active)s.close('account');
        throw new RuntimeError('INVALID',this.agent.key==='agy'?'该会话没有可用的 Gemini 模型，请检查 Antigravity 账号。':'桌面账号模型不可用，请检查 DeepSeek Harness 登录状态后重连。');
      }
      throw new RuntimeError('INVALID','无法读取模型选项，请刷新或重新连接。');
    } finally {s.changing=false;this.sessions.trim(s);notify(p,this.agent.key);s.schedule()}
  }
  close(){for(const s of this.sessions)s.close()}
}

export class StudioDsh extends StudioAcp {
  constructor(home,info,create){
    super(home,info,create|| (async dir=>{
      const executable=await findHarness();
      if(!executable)throw Object.assign(Error('DSH not found'),{code:'ENOENT'});
      return new Acp(harnessOptions(dir,executable));
    }),{id:DSH,key:'dsh',name:'DeepSeek Harness',route:'deepseek-account',valid:isAccountModel,
        catalog:r=>catalog(r.configOptions),use:useAccount,reason,toolHint:'The session tools have the prefix mcp__zuvo__.'});
  }
}

class Session {
  constructor(manager,p){
    this.manager=manager; this.p=p; this.agent=manager.agent;
    this.controller=new AbortController();
    this.session='studio-'+this.agent.key+'-'+crypto.randomUUID();
    this.phase='connecting';this.step='start';this.selection=followDefault;this.sessionsStarted=0;this.toolsGeneration=0;
    this.onEvent=e=>{
      if(e.op!=='job'&&e.op!=='agent')return;
      if(this.active && e.job?.id===this.active.job){
        if(e.job.status==='cancelled')this.cancel();
        else if(e.job.pending_feedback?.length)this.progress('feedback');
        else if(e.job.stage||e.job.revisions?.length)this.progress('editing');
      }
      if(e.op==='job'&&!this.active)this.manager.sessions.trim();
      this.schedule();
    };
  }
  progress(step){if(!this.closed&&step!==this.step){this.step=step;notify(this.p,this.agent.key)}}
  async start(options={}){
    const since=Date.now();
    this.timer=setTimeout(()=>this.close('timeout'),options.login?180000:45000);
    const dir=path.join(this.manager.home,'.zppt','studio-'+this.agent.key,crypto.createHash('sha256').update(this.p.id).digest('hex').slice(0,22));
    const rpc=await this.manager.create(dir,{...options,link:this.link,signal:this.controller.signal,progress:s=>this.progress(s)});
    if(this.agent.check)this.metrics={version:rpc.version,tools:0};
    if(this.closed)return rpc.close();
    this.rpc=rpc;
    rpc.on('denied',()=>{if(this.metrics)this.metrics.denied=(this.metrics.denied||0)+1;});
    rpc.authorize=tool=>!this.closed && (tool==='zppt_connection_check'?!!this.checking?.challenge:!!this.active?.thread&&!this.active.cancelled);
    rpc.once('closed',e=>this.close(this.agent.reason(e)));
    rpc.on('update',u=>{
      const a=this.checking||this.active;
      if(!a || a.cancelled)return;
      if(this.metrics && u.sessionUpdate==='agent_message_chunk' && !this.metrics.firstReplyMs)
        this.metrics.firstReplyMs=Date.now()-a.started;
      if(u.sessionUpdate==='agent_message_chunk' && u.content?.type==='text')a.final=(a.final+u.content.text).slice(-3000);
      if(u.sessionUpdate==='agent_thought_chunk'||u.sessionUpdate==='agent_message_chunk')this.progress('thinking');
      if(u.sessionUpdate==='tool_call')this.progress('reading');
    });
    await rpc.init();
    if(this.closed)return;
    this.progress('tools');
    const tools=await this.newTools();
    if(this.closed)return tools.close();
    this.tools=tools;
    const c=await this.agent.use(await rpc.open(tools.server,tools.tools),(key,value)=>rpc.select(key,value));
    if(this.closed)return;
    if(this.p.jobs.some(j=>j.lease?.agent_id===this.agent.id))return this.close();
    clearTimeout(this.timer);
    this.defaults={model:c.model,effort:c.effort};this.initial=c;
    this.models={status:c.items.length?'ready':'empty',items:c.items};
    this.link.route=this.agent.route;
    this.elapsed=Date.now()-since;this.phase='ready';this.step=null;
    this.manager.sessions.trim(this);
    this.p.on('event',this.onEvent);notify(this.p,this.agent.key);this.schedule();
  }

  newTools(){
    const generation=++this.toolsGeneration;
    return serveAcpTools(this.manager.info(),this.p,()=>this.toolsGeneration===generation && this.active?.thread ? this.active:null,name=>{
      this.progress(/apply_ops|add_component/.test(name)?'editing':/validate|render_slide/.test(name)?'checking':'reading');
    },this.manager.home,{agent_id:this.agent.id,name:this.agent.name},this.agent.check?()=>{
      if(generation!==this.toolsGeneration || !this.checking?.challenge || this.closed)return;
      this.checking.called=true;
      this.metrics.firstToolMs??=Date.now()-this.checking.started;
      return this.checking.challenge;
    }:null,(tool,ms)=>{
      if(!this.metrics || this.closed || !this.active)return;
      this.metrics.tools++;
      this.metrics.firstToolMs??=Date.now()-this.active.started;
      if(tool==='zppt_render_slide')this.metrics.renderMs=ms;
      if(tool==='zppt_generate_image')this.metrics.imageMs=ms;
      this.metrics.verified=true;
      notify(this.p,this.agent.key);
    });
  }

  async nextThread(turn){
    if(!this.sessionsStarted++)return this.initial;
    await this.rpc.release();
    if(this.closed||turn.cancelled)return;
    await this.tools.close();
    if(this.closed||turn.cancelled)return;
    const tools=await this.newTools();
    if(this.closed||turn.cancelled)return tools.close();
    this.tools=tools;
    return this.rpc.open(tools.server,tools.tools);
  }

  // A successful handshake or a model saying "OK" does not prove tool access.
  // Utility turns never have a job lease. Chats have no challenge either.
  async utilityTurn(chat){
    if(!this.agent.check || this.changing || this.active || this.phase!=='ready')throw new RuntimeError('BUSY','请在助手空闲时测试。');
    const check=this.checking={challenge:chat?null:crypto.randomBytes(5).toString('hex'),started:Date.now(),final:''};
    const previous=this.metrics;
    this.metrics={version:this.rpc.version,quota:previous.quota,tools:0,checking:!chat,chat:!!chat};
    this.changing=true;this.phase='working';this.progress('waiting');
    try{
      const current=await this.nextThread(check);
      if(this.closed)return;
      const selected=this.selection.mode==='manual'?this.selection:this.defaults;
      await this.agent.use(current,(k,v)=>this.rpc.select(k,v),selected);
      if(this.closed)return;
      const reply=await this.rpc.prompt(chat?
        'Reply briefly in the same language to the message below. No presentation is attached. Do not use tools, edit, browse or run commands.\n\n'+chat:
        'Call the zuvo MCP tool zppt_connection_check exactly once with {}. Reply with only its returned string. No other tools, files, commands, or network. If unavailable, reply UNAVAILABLE.',90000);
      if(chat){
        if(!this.closed && reply.stopReason==='end_turn' && check.final.trim())return check.final.trim();
        throw Error('No reply');
      }
      this.metrics.tools=check.called?1:0;
      this.metrics.verified=!!check.called && reply.stopReason==='end_turn' && check.final.trim().includes(check.challenge);
      if(!this.metrics.verified)this.metrics.error='tools';
    }catch(e){
      const error=this.agent.reason(e);
      this.metrics.error=error;
      if(!this.closed && ['login','timeout','quota','account'].includes(error))this.close(error);
    }finally{
      if(chat)this.metrics={...previous,firstReplyMs:this.metrics.firstReplyMs};
      this.metrics.totalMs=Date.now()-check.started;
      this.metrics.checking=false;this.checking=null;this.changing=false;
      if(!this.closed){this.phase='ready';this.step=null;this.schedule();}
      notify(this.p,this.agent.key);
    }
  }

  async configure(action,choice){
    if(action==='select-model'&&choice?.mode==='default'){
      this.selection=followDefault;
      this.models={items:this.initial.items,status:this.initial.items.length?'ready':'empty'};
      return;
    }
    const refresh=action==='refresh-models';
    if(!refresh && (choice?.mode!=='manual'||!this.agent.valid(choice.model)||!this.models.items.some(x=>x.model===choice.model)))
      throw new RuntimeError('INVALID','此模型不可用，请刷新模型列表。');
    // Query on a separate, tool-free ACP session. Changing an ACP option in a
    // live session can otherwise affect the very next step of the current job.
    const r=await this.rpc.request('session/new',{cwd:this.rpc.cwd,mcpServers:[]});
    try {
      const select=async(configId,value)=>{
        const changed=await this.rpc.request('session/set_config_option',{sessionId:r.sessionId,configId,value});
        return this.agent.catalog(changed);
      };
      let c=await this.agent.use(this.agent.catalog(r),select);
      if(refresh){
        this.initial=c;
        this.defaults={model:c.model,effort:c.effort};
      }
      const selected=refresh?this.selection:choice;
      const model=selected.mode==='manual'?selected.model:c.model;
      const reset=selected.mode==='manual'&&!c.items.some(x=>x.model===model);
      if(!reset&&model&&c.model!==model) c=await this.agent.use(c,select,{model});
      let selection=reset?followDefault:selected;
      if(selection.mode==='manual'){
        selection={mode:'manual',model,effort:selected.effort??c.effort};
        if(!supports(c.items,selection)){
          if(!refresh)throw new RuntimeError('INVALID','该模型不支持此推理强度。');
          selection=followDefault;
        }
      }
      this.selection=selection;this.models={items:c.items,status:c.items.length?'ready':'empty',reset};
    } finally {await this.rpc.request('session/close',{sessionId:r.sessionId},3000).catch(()=>{})}
  }

  schedule(){
    if(this.closed||this.active||this.scheduled||this.changing||this.phase!=='ready')return;
    this.scheduled=true;
    queueMicrotask(()=>{
      this.scheduled=false;
      if(!this.closed&&!this.active&&!this.changing)this.dispatch().catch(e=>this.close(this.agent.reason(e)));
    });
  }
  async dispatch(){
    const p=this.p;
    if(!p.jobs.some(this.accepts))return;
    if(p.registry.get(this.agent.id)?.active_jobs.length){
      clearTimeout(this.retry);
      this.retry=setTimeout(()=>this.schedule(),1200);
      return;
    }
    p.heartbeat({agent_id:this.agent.id,name:this.agent.name,state:'idle',session_id:this.session},'bridge');
    const next=p.claimNext(this.agent.id,this.session,this.accepts);
    if(!next)return;
    const {job,context}=next;
    // The resolved project brief already handles negation and edit scope.
    // Do not require the user to repeat design keywords on follow-up turns.
    const pitch=!!(context.creation?.competition || context.resources?.competition);
    const a=this.active={started:Date.now(),job:job.id,session:this.session,turn:crypto.randomUUID(),thread:null,final:'',pitch,renders:new Map()};
    if(this.metrics)this.metrics={version:this.rpc.version,quota:this.metrics.quota,tools:0};
    this.phase='working';this.progress('waiting');
    p.updateJob(job.id,{agent_id:this.agent.id,status:'running'});
    this.keepAlive=setInterval(()=>{
      if(owns(this,job))try{p.heartbeat({agent_id:this.agent.id,state:'working',session_id:this.session,job_id:job.id},'bridge')}catch{this.close('unavailable')}
    },Math.min(20000,(job.routing?.lease_sec||300)*400));
    const requested=job[this.agent.key+'_model']?.requested||followDefault;
    try {
      // Use a fresh thread per job, so switching providers cannot disclose another
      // provider's history. A single harness process remains warm for the project.
      let c=await this.nextThread(a);
      if(this.closed||a.cancelled)return;
      // Do not run old queued API-key jobs on a different wallet.
      const target=requested.mode==='manual'?requested:this.defaults;
      if (!this.agent.valid(target?.model)) throw Object.assign(Error('Invalid billing route'),{code:'DSH_ACCOUNT'});
      c=await this.agent.use(c,(key,value)=>this.rpc.select(key,value),target);
      if (requested.mode==='manual' && !supports(c.items,requested)) throw Error('unsupported effort');
      if(this.closed||a.cancelled||!owns(this,job))return;
      a.thread=this.rpc.sessionId;
      p.recordAcpModel(job.id,this.session,this.agent.key,{requested,configured:{model:c.model,effort:c.effort},actual:null});
      this.slow=setTimeout(()=>{if(this.step==='waiting')this.progress('slow')},15000);
      const images=jobImages(p,job,this.session);
      if(images)context.image_generation={model:images.model};
      const data={project:p.id,job_id:job.id,instruction:job.instruction,scope:job.scope,base_revision:job.base_revision,attachments:job.attachments,context};
      const reply=await this.rpc.prompt(prompt+(pitch?'\n'+pitchInstructions:'')+'\n'+this.agent.toolHint+' Use them to perform the edit and check zppt_live_status before finishing. Read component_policy and stage_rule before designing. Inspect slides with zppt_render_slide. If a retry fails, report the exact error. Never use Computer Use to work around a failed review. Never change a different project or use other tools.\n'+JSON.stringify(data));
      if(!a.cancelled&&owns(this,job)){
        const ok=reply.stopReason==='end_turn';
        const noReply=this.metrics && !job.revisions?.length && !a.final.trim() && !this.metrics.tools;
        if(noReply)this.metrics.error='tools';
        this.finish(noReply || !ok?'failed':job.revisions?.length?'completed':'needs_input',noReply?'Antigravity 没有返回内容或成功调用 Studio 工具，请在工具检测中重试。':ok?a.final:this.agent.name+' 未能完成本次任务。');
      }
    }catch(e){
      if(!a.cancelled&&!this.closed){
        const kind=this.agent.reason(e);
        if(kind==='timeout'||this.rpc.ended)return this.close(kind);
        if(kind==='account'){
          this.finish('failed',this.agent.key==='agy'?'该会话没有可用的 Gemini 模型，请检查 Antigravity 账号。':'桌面账号模型不可用，未发送请求。请检查 DeepSeek Harness 登录状态，重新选择模型后再试。');
          return this.close('account');
        }
        if(kind==='quota'){this.finish('failed','Antigravity 额度不足，请稍后重试。');return this.close('quota');}
        this.finish('failed',kind==='login'?'请检查 '+this.agent.name+' 账号、权限和余额。':this.agent.name+' 请求失败，请检查所选模型和网络后重试。');
        if(kind==='login')return this.close('login');
      }
    }finally{
      clearInterval(this.keepAlive);clearTimeout(this.cancelTimer);clearTimeout(this.slow);
      if(this.metrics)this.metrics.totalMs=Date.now()-a.started;
      this.active=null;
      if(!this.closed){this.step=null;this.phase='ready';this.manager.sessions.trim(this);notify(p,this.agent.key);this.schedule()}
    }
  }
  finish(status,message){
    const a=this.active,j=a&&this.p.jobs.find(j=>j.id===a.job);
    if(!owns(this,j))return;
    const update=(status,message)=>this.p.updateJob(j.id,{agent_id:this.agent.id,status,message});
    const missing=status==='completed'?reviewStatus(this.p,a):[];
    try{if(missing.length)update('needs_input',missing.join(' '));else update(status,message||'请补充具体修改要求。')}
    catch{if(owns(this,j))update('failed','修改未通过验收，已保留当前进度。')}
  }
  cancel(){
    if(!this.active||this.active.cancelled)return;
    this.active.cancelled=true;
    if(this.active.thread)this.rpc.cancel();
    this.cancelTimer=setTimeout(()=>this.close('timeout'),8000);
  }
  close(error=null){
    if(this.closed)return;
    this.closed=true;this.controller.abort();this.manager.sessions.delete(this);this.p.off('event',this.onEvent);
    clearTimeout(this.retry);clearTimeout(this.timer);clearTimeout(this.cancelTimer);clearInterval(this.keepAlive);clearTimeout(this.slow);
    try{this.finish('failed',this.agent.name+' 已断开，已保留已提交的修改。')}catch{}
    this.tools?.close();
    const rpc=this.rpc;
    if(rpc){if(this.active||this.checking)rpc.cancel();rpc.release().catch(()=>{}).finally(()=>rpc.close())}
    this.phase=error?'error':'off';this.step=null;this.error=error;notify(this.p,this.agent.key);
  }
}
