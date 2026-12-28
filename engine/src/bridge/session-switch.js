// Only live embedded sessions can authorize a switch. The shared object holds
// the account route, never an RPC, conversation, tool server or project data.
export class ProjectSessions extends Set {
  constructor(provider,eligible){
    super();
    this.provider=provider;
    this.eligible=eligible;
    this.disconnected=new WeakSet();
  }

  attach(project,session,{action,from}={}){
    const automatic=action==='inherit'||action==='restore';
    if(automatic && this.disconnected.has(project))return false;
    if(action==='inherit'){
      const source=[...this].find(s=>s.project.id===from && !s.closed && !s.project.trashed);
      if(!source?.link.route || source.link.revoked)return false;
      session.link=source.link;
    }else{
      this.disconnected.delete(project);
      session.link={};
    }
    session.project=project;
    session.automatic=automatic;
    // Snapshot the IDs before the asynchronous handshake. An old queued task
    // remains parked even when registration events reassign it. An explicit
    // reroute or a genuinely new submission can start work in the new session.
    const held=new Map(automatic?project.jobs.map(j=>[j.id,j.reroutes?.length||0]):[]);
    session.accepts=j=>this.eligible(j) && held.get(j.id)!==(j.reroutes?.length||0);
    session.parked=()=>held.size?project.jobs.filter(j=>this.eligible(j)&&!session.accepts(j)).length:0;
    session.onTrash=()=>this.release(session);
    project.once('trashed',session.onTrash);
    project[this.provider]=session;
    this.add(session);
    this.trim(session);
    return true;
  }

  delete(session){
    session.project.off('trashed',session.onTrash);
    return super.delete(session);
  }

  release(session){
    // The project store is long-lived. Do not retain the old tool catalog,
    // model list or a closed subprocess through an evicted session.
    if(session.project[this.provider]===session)session.project[this.provider]=null;
    session.close();
  }

  disconnect(project){
    this.disconnected.add(project);
    const current=project[this.provider];
    if(!current)return;
    current.link.revoked=true;
    for(const s of this){
      if(s===current || (s.link===current.link && this.idle(s) && !s.project.listenerCount(this.provider+'-session')))this.release(s);
    }
  }

  idle(s){
    // claimNext emits synchronously before the bridge sets its active field.
    return !s.active && !s.changing && !s.loginProcess && !s.greeting &&
      !s.project.jobs.some(j=>s.accepts(j) || j.lease?.session_id===s.session);
  }

  // Keep the current and most recent idle project per provider. Never evict
  // running work or already submitted jobs waiting for the provider's slot.
  trim(current){
    const idle=[];
    for(const s of this)if(this.idle(s)){
      if(s.link.revoked && !s.project.listenerCount(this.provider+'-session'))this.release(s);
      else idle.push(s);
    }
    while(idle.length>2){
      const other=idle.find(s=>s!==current&&!s.project.listenerCount(this.provider+'-session')) ||
        idle.find(s=>s!==current);
      idle.splice(idle.indexOf(other),1);
      this.release(other);
    }
  }
}

export function switchState(s){
  if(!s?.link || s.closed)return {};
  const parked=s.parked();
  return {...(s.link.route&&!s.link.revoked?{switchable:true}:{}),...(parked?{parked}:{})};
}
