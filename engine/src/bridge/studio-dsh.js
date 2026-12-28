import crypto from 'node:crypto';
import path from 'node:path';
import { DSH, Acp, catalog, findHarness, harnessOptions, isAccountModel, useAccount } from './dsh-acp.js';
import { serveDshTools } from './dsh-tools.js';
import { pitchInstructions, reviewStatus } from './dsh-pitch.js';
import { prompt } from './studio-codex.js';
import { jobImages } from './image-generation.js';
import { followDefault, supports } from './codex-models.js';
import { RuntimeError } from '../runtime/deck.js';
import { ProjectSessions, switchState } from './session-switch.js';

const eligible = j=>j.routing?.mode==='manual' && j.routing.target_agent_id===DSH &&
  !j.routing.target_session_id && ['queued','assigned','blocked'].includes(j.status);
const reason=e=>e?.code==='DSH_ACCOUNT'?'account':e?.code==='ENOENT'?'missing':/401|403|credential|unauthorized|login|api.key|余额|insufficient/i.test(e?.message)?'login':
  /unsupported|method not found|invalid params/i.test(e?.message)?'version':/timed out/i.test(e?.message)?'timeout':'unavailable';
const notify=p=>p.emit('dsh-session');
const owns=(s,j)=>j?.lease?.agent_id===DSH&&j.lease.session_id===s.session;
const ready=s=>s&&!s.closed&&['ready','working'].includes(s.phase);

export function dshState(p) {
  const s=p.dsh;
  return {phase:s?.phase||'off',step:s?.step||null,error:s?.error||null,
    // An external listener cannot confirm Studio's billing route.
    listening:false,...switchState(s),
    ...(ready(s)?{models:{...s.models,selection:s.selection,defaults:s.defaults},elapsed:s.elapsed}: {})};
}
export class StudioDsh {
  constructor(home,info,create){
    this.home=home;this.info=info;this.sessions=new ProjectSessions('dsh',eligible);
    this.create=create|| (async dir=>{
      const executable=await findHarness();
      if(!executable)throw Object.assign(Error('DSH not found'),{code:'ENOENT'});
      return new Acp(harnessOptions(dir,executable));
    });
  }
  connect(p,options){
    if(p.dsh&&!p.dsh.closed||p.jobs.some(j=>j.lease?.agent_id===DSH))return dshState(p);
    const s=new Session(this,p);
    if(!this.sessions.attach(p,s,options))return dshState(p);
    notify(p);
    s.start().catch(e=>s.close(reason(e)));
    return dshState(p);
  }
  disconnect(p){
    if(p.dsh?.active)throw new RuntimeError('JOB_ACTIVE','请先取消正在执行的任务，或等它完成。');
    this.sessions.disconnect(p);p.dsh=null;notify(p);return dshState(p);
  }
  async models(p,action,choice){
    const s=p.dsh;
    if(!ready(s)||s.changing)throw new RuntimeError('INVALID','请等待 DeepSeek Harness 连接完成。');
    s.changing=true;
    try {
      await s.configure(action,choice);
      return dshState(p);
    } catch(e) {
      if(e instanceof RuntimeError)throw e;
      if (e.code==='DSH_ACCOUNT') {
        if(!s.active)s.close('account');
        throw new RuntimeError('INVALID','桌面账号模型不可用，请检查 DeepSeek Harness 登录状态后重连。');
      }
      throw new RuntimeError('INVALID','无法读取模型选项，请刷新或重新连接。');
    } finally {s.changing=false;this.sessions.trim(s);notify(p);s.schedule()}
  }
  close(){for(const s of this.sessions)s.close()}
}

class Session {
  constructor(manager,p){
    this.manager=manager; this.p=p; this.session='studio-dsh-'+crypto.randomUUID();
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
  progress(step){if(!this.closed&&step!==this.step){this.step=step;notify(this.p)}}
  async start(){
    const since=Date.now();
    this.timer=setTimeout(()=>this.close('timeout'),45000);
    const dir=path.join(this.manager.home,'.zppt','studio-dsh',crypto.createHash('sha256').update(this.p.id).digest('hex').slice(0,22));
    const rpc=await this.manager.create(dir);
    if(this.closed)return rpc.close();
    this.rpc=rpc;
    rpc.once('closed',e=>this.close(reason(e)));
    rpc.on('update',u=>{
      const a=this.active;
      if(!a || a.cancelled)return;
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
    const c=await useAccount(await rpc.open(tools.server,tools.tools),(key,value)=>rpc.select(key,value));
    if(this.closed)return;
    if(this.p.jobs.some(j=>j.lease?.agent_id===DSH))return this.close();
    clearTimeout(this.timer);
    this.defaults={model:c.model,effort:c.effort};this.initial=c;
    this.models={status:c.items.length?'ready':'empty',items:c.items};
    this.link.route='deepseek-account';
    this.elapsed=Date.now()-since;this.phase='ready';this.step=null;
    this.manager.sessions.trim(this);
    this.p.on('event',this.onEvent);notify(this.p);this.schedule();
  }

  newTools(){
    const generation=++this.toolsGeneration;
    return serveDshTools(this.manager.info(),this.p,()=>this.toolsGeneration===generation && this.active?.thread ? this.active:null,name=>{
      this.progress(/apply_ops|add_component/.test(name)?'editing':/validate|render_slide/.test(name)?'checking':'reading');
    },this.manager.home);
  }

  async configure(action,choice){
    if(action==='select-model'&&choice?.mode==='default'){
      this.selection=followDefault;
      this.models={items:this.initial.items,status:this.initial.items.length?'ready':'empty'};
      return;
    }
    const refresh=action==='refresh-models';
    if(!refresh && (choice?.mode!=='manual'||!isAccountModel(choice.model)||!this.models.items.some(x=>x.model===choice.model)))
      throw new RuntimeError('INVALID','此模型不可用，请刷新模型列表。');
    // Query on a separate, tool-free ACP session. Changing an ACP option in a
    // live session can otherwise affect the very next step of the current job.
    const r=await this.rpc.request('session/new',{cwd:this.rpc.cwd,mcpServers:[]});
    try {
      const select=async(configId,value)=>{
        const changed=await this.rpc.request('session/set_config_option',{sessionId:r.sessionId,configId,value});
        return catalog(changed.configOptions);
      };
      let c=await useAccount(catalog(r.configOptions),select);
      if(refresh){
        this.initial=c;
        this.defaults={model:c.model,effort:c.effort};
      }
      const selected=refresh?this.selection:choice;
      const model=selected.mode==='manual'?selected.model:c.model;
      const reset=selected.mode==='manual'&&!c.items.some(x=>x.model===model);
      if(!reset&&model&&c.model!==model) c=await useAccount(c,select,{model});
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
      if(!this.closed&&!this.active&&!this.changing)this.dispatch().catch(e=>this.close(reason(e)));
    });
  }
  async dispatch(){
    const p=this.p;
    if(!p.jobs.some(this.accepts))return;
    if(p.registry.get(DSH)?.active_jobs.length){
      clearTimeout(this.retry);
      this.retry=setTimeout(()=>this.schedule(),1200);
      return;
    }
    p.heartbeat({agent_id:DSH,name:'DeepSeek Harness',state:'idle',session_id:this.session},'bridge');
    const next=p.claimNext(DSH,this.session,this.accepts);
    if(!next)return;
    const {job,context}=next;
    // The resolved project brief already handles negation and edit scope.
    // Do not require the user to repeat design keywords on follow-up turns.
    const pitch=!!(context.creation?.competition || context.resources?.competition);
    const a=this.active={job:job.id,session:this.session,turn:crypto.randomUUID(),thread:null,final:'',pitch,renders:new Map()};
    this.phase='working';this.progress('waiting');
    p.updateJob(job.id,{agent_id:DSH,status:'running'});
    this.keepAlive=setInterval(()=>{
      if(owns(this,job))try{p.heartbeat({agent_id:DSH,state:'working',session_id:this.session,job_id:job.id},'bridge')}catch{this.close('unavailable')}
    },Math.min(20000,(job.routing?.lease_sec||300)*400));
    const requested=job.dsh_model?.requested||followDefault;
    try {
      // Use a fresh thread per job, so switching providers cannot disclose another
      // provider's history. A single harness process remains warm for the project.
      let c=this.initial;
      if(this.sessionsStarted++){
        await this.rpc.release();
        if(this.closed||a.cancelled)return;
        await this.tools.close();
        if(this.closed)return;
        const tools=await this.newTools();
        if(this.closed)return tools.close();
        this.tools=tools;
        c=await this.rpc.open(tools.server,tools.tools);
      }
      if(this.closed||a.cancelled)return;
      // Do not run old queued API-key jobs on a different wallet.
      const target=requested.mode==='manual'?requested:this.defaults;
      if (!isAccountModel(target?.model)) throw Object.assign(Error('Invalid billing route'),{code:'DSH_ACCOUNT'});
      c=await useAccount(c,(key,value)=>this.rpc.select(key,value),target);
      if (requested.mode==='manual' && !supports(c.items,requested)) throw Error('unsupported effort');
      if(this.closed||a.cancelled||!owns(this,job))return;
      a.thread=this.rpc.sessionId;
      p.recordDshModel(job.id,this.session,{requested,configured:{model:c.model,effort:c.effort},actual:null});
      this.slow=setTimeout(()=>{if(this.step==='waiting')this.progress('slow')},15000);
      const images=jobImages(p,job,this.session);
      if(images)context.image_generation={model:images.model};
      const data={project:p.id,job_id:job.id,instruction:job.instruction,scope:job.scope,base_revision:job.base_revision,attachments:job.attachments,context};
      const reply=await this.rpc.prompt(prompt+(pitch?'\n'+pitchInstructions:'')+'\nThe session tools have the prefix mcp__zuvo__. Use them to perform the edit and check zppt_live_status before finishing. Never change a different project or use other tools.\n'+JSON.stringify(data));
      if(!a.cancelled&&owns(this,job)){
        const ok=reply.stopReason==='end_turn';
        this.finish(ok?(job.revisions?.length?'completed':'needs_input'):'failed',ok?a.final:'DeepSeek Harness 未能完成本次任务。');
      }
    }catch(e){
      if(!a.cancelled&&!this.closed){
        const kind=reason(e);
        if(kind==='timeout'||this.rpc.ended)return this.close(kind);
        if(kind==='account'){
          this.finish('failed','桌面账号模型不可用，未发送请求。请检查 DeepSeek Harness 登录状态，重新选择模型后再试。');
          return this.close('account');
        }
        this.finish('failed',kind==='login'?'请检查 DeepSeek 账号、权限和余额。':'DeepSeek 请求失败，请检查所选模型和网络后重试。');
        if(kind==='login')return this.close('login');
      }
    }finally{
      clearInterval(this.keepAlive);clearTimeout(this.cancelTimer);clearTimeout(this.slow);
      this.active=null;
      if(!this.closed){this.step=null;this.phase='ready';this.manager.sessions.trim(this);notify(p);this.schedule()}
    }
  }
  finish(status,message){
    const a=this.active,j=a&&this.p.jobs.find(j=>j.id===a.job);
    if(!owns(this,j))return;
    const update=(status,message)=>this.p.updateJob(j.id,{agent_id:DSH,status,message});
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
    this.closed=true;this.manager.sessions.delete(this);this.p.off('event',this.onEvent);
    clearTimeout(this.retry);clearTimeout(this.timer);clearTimeout(this.cancelTimer);clearInterval(this.keepAlive);clearTimeout(this.slow);
    try{this.finish('failed','DeepSeek Harness 已断开，已保留已提交的修改。')}catch{}
    this.tools?.close();
    const rpc=this.rpc;
    if(rpc){if(this.active)rpc.cancel();rpc.release().catch(()=>{}).finally(()=>rpc.close())}
    this.phase=error?'error':'off';this.step=null;this.error=error;notify(this.p);
  }
}
