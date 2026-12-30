import {S,esc,invalidate,relTime} from './core.js';
import {cliProviders,isCli} from './cli.js';

// Tab memory only. A response belongs to one project and one provider.
// Never add this transcript to a job, another request or exported data.
const history=[];
let seq=0;

export function chatOnly(input){
  const s=input.trim().replace(/[。！？!?,，、~～.\s]+$/gu,'');
  // A greeting followed by a real instruction must still go through review.
  return /^(?:\/chat(?:\s|$)|(?:问|聊天)[:：])/i.test(s) ||
    /^(?:(?:你好|您好|哈[喽啰罗]|嗨|在吗|早上好|晚上好|谢谢|多谢|hello|hi|hey|thanks|thank you)[啊呀哦吗嘛呢]*|你是谁|你能做什么|你(?:能|可以)做什么|你在吗|在不在|能收到吗|能看到吗|你能听到我吗|连接成功了吗|测试连接|测试一下连接|连接测试|ping|how are you|who are you|what can you do|are you there|hello there)(?:[👋🏻🏼🏽🏾🏿🙂😊]*)$/iu.test(s);
}

export function threadItems(){
  if(!isCli(S.provider)&&S.provider!=='agy')return [];
  return history.filter(t=>t.project===S.projectId && t.provider===S.provider);
}
export function beginTurn(input,chat){
  const turn={kind:'cli',project:S.projectId,provider:S.provider,seq:++seq,t:Date.now(),
    input,phase:'pending',reply:chat?'正在回复':'正在准备修改'};
  history.push(turn);
  if(history.length>60)history.shift();
  invalidate('feed');
  return (phase,reply)=>{
    turn.phase=phase;turn.reply=reply;turn.seq=++seq;
    invalidate('feed');
  };
}
export function turnMarkup(turn){
  const name=turn.provider==='agy'?'Antigravity CLI':cliProviders[turn.provider].name;
  return '<article class="cli-turn '+turn.phase+'"><div class="cli-question" data-user>'+esc(turn.input)+'</div>'+
    '<div class="cli-author"><span>'+esc(name)+'</span><time>'+esc(relTime(new Date(turn.t).toISOString()))+'</time></div>'+
    '<div class="cli-reply" role="status"'+(turn.phase==='answer'?' data-user':'')+'>'+esc(turn.reply)+'</div></article>';
}
