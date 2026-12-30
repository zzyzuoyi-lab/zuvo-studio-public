import {$,S,api,esc,openSheet,invalidate,toast} from './core.js';
import {bindPathPicker} from './picker.js';
import {translate as t} from './locale.js';

const storage='zuvo.cli.agy.path';
export const agyPath=()=>{try{return localStorage.getItem(storage)||'';}catch{return '';}};
const seconds=v=>Number.isFinite(v)?(v/1000).toFixed(2)+' s':'—';
const quota=v=>v===null?t('暂不可查'):Number.isFinite(v)?(v*100).toFixed(1)+'%':'—';
const health=m=>m?.checking?'正在验证工具…':m?.verified?'工具已验证':m?.error?'工具验证未通过':'会话就绪';
export function agyLabel(s){
  return [t(health(s.metrics)),seconds(s.elapsed)].join(' · ');
}

export function agySettings(connect){
  const project=S.projectId, state=S.connection, ready=state.phase==='ready';
  const m=state.metrics||{};
  const stats=[['加载会话',seconds(state.elapsed)],['首次工具调用',seconds(m.firstToolMs)],['首次回复',seconds(m.firstReplyMs)],
    ['最近渲染',seconds(m.renderMs)],['最近生图',seconds(m.imageMs)],['工具成功次数',m.tools??'—']];
  const {host,close}=openSheet(`<div id="cliHelp" class="agy-sheet">
    <span class="eyebrow">GOOGLE　/　GEMINI</span><h2>Antigravity CLI ${esc(m.version||'')}</h2>
    ${ready?`<div class="cli-check"><strong id="agyHealth">${t(health(m))}</strong><button class="btn sm" id="agyQuota">查询额度</button></div>
    <div class="agy-stats">${stats.map(([name,value])=>`<div><small>${t(name)}</small><b>${value}</b></div>`).join('')}</div>
    <p class="dim">显示本次连接和最近一次任务的实测数据。工具测试会消耗少量模型额度，只读取随机校验值，不发送文稿。</p>
    <p class="dim">多页制稿和反复渲染可能较快消耗额度。未实测的项目显示为「—」。</p>`:
    `<p>自动查找 agy。未登录时，点击连接会打开 Google 官方授权页。</p>
    <a href="https://antigravity.google/docs/cli/" target="_blank" rel="noopener noreferrer">安装 Antigravity CLI ↗</a>
    <label>Antigravity CLI 安装路径<span class="agy-path"><input id="agyPath" placeholder="自动查找 agy" value="${esc(agyPath())}"></span></label>`}
    <p role="status" id="agyResult">${ready&&m.quota!==undefined?t('Gemini 剩余额度')+' '+quota(m.quota):''}</p>
    <div class="sheet-acts">
    ${ready?'<button class="btn ghost" id="agyOff">断开连接</button>':''}
    <button class="btn" data-close>关闭</button><button class="btn primary" id="agyRun">${ready?'测试工具':'连接 Antigravity'}</button></div></div>`);
  const active=()=>S.projectId===project&&S.provider==='agy'&&host.classList.contains('on')&&run.isConnected;
  const run=$('#agyRun',host),result=$('#agyResult',host),usage=$('#agyQuota',host);
  const path=$('#agyPath',host);
  if(path)bindPathPicker(path,'choose-cli');
  let exhausted=m.quota===0;
  if(ready){
    run.disabled=exhausted;
    $('#agyOff',host).onclick=()=>{if(active()){close();connect('disconnect')}};
  }
  async function request(action){
    if(!active())return;
    run.disabled=usage.disabled=true;
    result.textContent=t(action==='quota'?'正在查询额度…':'正在验证工具…');
    try{
      const after=await api('/projects/'+encodeURIComponent(project)+'/agy-session',{method:'POST',
        headers:{'x-zppt-client':'studio'},body:JSON.stringify({action,confirm:action==='check-tools'})});
      if(S.projectId!==project)return;
      if(S.sessions.agy===state)S.sessions.agy=after;
      invalidate('route','composer');
      if(!active())return;
      if(action==='quota'){
        exhausted=after.metrics?.quota===0;
        result.textContent=t('Gemini 剩余额度')+' '+quota(after.metrics?.quota);
      }
      else {
        const q=after.metrics;
        $('#agyHealth',host).textContent=t(health(q));
        const values=[after.elapsed,q?.firstToolMs,q?.firstReplyMs,q?.renderMs,q?.imageMs];
        host.querySelectorAll('.agy-stats b').forEach((b,i)=>b.textContent=i===5?q?.tools??0:seconds(values[i]));
        result.textContent=q?.verified?t('校验通过，总用时')+' '+seconds(q.totalMs):t('未收到有效的工具回执，请检查连接。');
      }
    }catch(e){if(active())result.textContent=e.message;}
    finally{run.disabled=exhausted;usage.disabled=false;}
  }
  if(ready)usage.onclick=()=>request('quota');
  run.onclick=()=>{
    if(!active())return;
    if(ready)return request('check-tools');
    const value=path.value.trim();
    try{if(value)localStorage.setItem(storage,value);else localStorage.removeItem(storage);}
    catch{toast('本机无法记住安装路径。',{kind:'err'});return;}
    close();connect('login');
  };
}
