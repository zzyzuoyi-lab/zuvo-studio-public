import {api,$,openSheet,toast} from './core.js';
import {translate as tr} from './locale.js';

const releases='https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest';
const t=(cn,en)=>document.documentElement.lang==='en'?en:cn;
const post=(action,version)=>api('/updates/'+action,{method:'POST',headers:{'x-zppt-client':'studio'},
  ...(version?{body:JSON.stringify({version})}:{}),cache:'no-store'});
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
const running=s=>['downloading','verifying','preparing'].includes(s.phase);

function message(code){
  const text={
    limit:['GitHub 暂时限制了检查次数，请稍后再试。','GitHub is rate limiting requests. Try again later.'],
    unsigned:['这次发布没有配套的签名更新包。请在 GitHub 查看发布说明。','No signed update package is available for this edition. See the release notes.'],
    signature:['更新清单签名无效或已过期，已停止更新。','The update signature is invalid or expired. Update stopped.'],
    integrity:['下载文件与签名清单不符，已丢弃。','The download did not match the signed manifest and was discarded.'],
    cancelled:['已取消更新，当前版本可以继续使用。','Update cancelled. You can keep working.'],
    busy:['请先完成当前任务、保存编辑并关闭其他编辑窗口，再重试。','Finish active tasks, save edits and close other editor windows before retrying.'],
    draft:['输入框或附件区还有草稿。请先处理草稿，安装包会暂时保留。','Finish your draft or attachments first. The update will stay ready.'],
    space:['应用所在磁盘空间不足，请清理后重试。','Free up space on the application drive and try again.'],
    launch:['暂时无法启动更新程序，当前版本未改变。','Could not start the updater. Your current version is unchanged.'],
    access:['无法写入应用目录。请检查目录权限或文件占用。','Check installation folder permissions and open files.'],
    package:['无法准备这个版本的安装包，已保留当前版本。','Could not prepare the package. Your current version is unchanged.'],
    network:['下载中断，请检查网络后重试。','Download interrupted. Check the network and retry.'],
    stale:['版本信息已变化，请重新检查。','Release information changed. Check again.'],
  };
  return text[code]?t(...text[code]):tr('暂时无法连接 GitHub，可以手动查看下载页。');
}

export function setupReleaseCheck(safe){
  const entry=$('#checkUpdate');
  let current='',kind,cache,modal=false;
  const showBadge=s=>{
    if(!s)return;
    cache=s;
    const available=!!s.newer;
    entry.classList.toggle('has-update',available);
    $('span',entry).textContent=available?t('有新版本','Update available'):tr('检查更新');
    entry.title='Zuvo Studio v'+current+' · '+(available?tr('发现新版本')+' v'+s.latest:tr('检查更新'));
  };
  const health=api('/health').then(h=>{
    current=h.version;kind=h.updates;
    $('b',entry).textContent='v'+current;
    showBadge({current});
  }).catch(()=>{});
  const background=async()=>{
    if(!kind||modal||document.hidden||running(cache)||cache?.phase==='ready')return;
    const data=await post('check').catch(()=>null);
    if(!modal && data && (!data.error||data.newer))showBadge(data);
  };
  entry.onclick=async()=>{
    if(modal)return;
    modal=true;
    let active=true,autoApply=false,timer,locked=false;
    const {host,close}=openSheet(`<div class="release-pane">
      <div class="release-head"><span class="release-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10a9 9 0 0 0-16-4L3 9m0-6v6h6M3 14a9 9 0 0 0 16 4l2-3m0 6v-6h-6"/></svg></span>
      <div><span class="eyebrow">ZUVO STUDIO　/　GITHUB</span><h2 id="releaseTitle"></h2></div></div>
      <div class="release-versions"><span id="releaseCurrent"></span><b id="releaseLatest"></b></div>
      <div id="releaseMeter" hidden><progress max="100" id="releaseProgress"></progress><div><span id="releaseBytes"></span><b id="releasePercent"></b></div></div>
      <p role="status" id="releaseState" aria-live="polite"></p>
      <div class="sheet-acts"><a class="release-link" target="_blank" rel="noopener noreferrer" href="${releases}">GitHub ↗</a>
      <button type="button" class="btn ghost" id="releaseCancel" hidden></button>
      <button class="btn" id="releaseClose" type="button" data-close>关闭</button>
      <button type="button" class="btn primary" id="releaseAction" hidden></button></div>
    </div>`,{onClose(){active=modal=autoApply=false;clearTimeout(timer);},onEscape:()=>locked});
    const box=$('.release-pane',host),el=id=>$('#release'+id,box);
    const live=()=>active&&box.isConnected;
    const outside=host.onpointerdown;
    host.onpointerdown=e=>{if(!locked)outside(e);};
    const schedule=(fn,ms=400)=>{clearTimeout(timer);timer=setTimeout(()=>{if(live())fn();},ms);};
    const checking=()=>paint({current,phase:'checking'});
    async function run(action,latest){
      if(!live())return;
      clearTimeout(timer);
      if(action==='check')checking();
      if(action==='cancel')autoApply=false;
      if(action==='download')autoApply=true;
      if(action==='apply'){
        autoApply=false;
        if(!safe())return paint({...cache,problem:'draft'});
        locked=true;
        el('Close').disabled=true;
      }
      el('Action').disabled=el('Cancel').disabled=true;
      try{
        const data=await post(action,latest);
        if(!live())return;
        paint(data);
        if(running(data))schedule(()=>run('status'));
        if(data.phase==='ready'&&autoApply&&!data.problem)await run('apply',data.latest);
        if(data.phase==='installing' && kind!=='lite')schedule(()=>run('status'),20500);
      }catch{
        if(live())paint({current,phase:'error',error:action==='check'?'unavailable':'network'});
      }
    }
    function paint(data){
      const {phase,latest,error,problem,newer}=data;
      if(phase!=='checking')showBadge(data);
      locked=phase==='installing';
      box.dataset.phase=phase||'current';
      const title=el('Title'),status=el('State'),primary=el('Action'),cancel=el('Cancel');
      el('Current').textContent=tr('当前版本')+'  v'+(data.current||current||'…');
      el('Latest').textContent=latest?'GitHub   v'+latest:'';
      el('Close').disabled=locked;
      el('Close').textContent=running(data)?t('后台下载','In background'):tr('关闭');
      primary.hidden=true;primary.disabled=cancel.disabled=false;
      cancel.hidden=!(running(data)||phase==='ready');
      cancel.textContent=t('取消更新','Cancel update');
      el('Meter').hidden=!running(data);
      status.classList.toggle('warning',!!(error||problem)&&error!=='cancelled');
      const action=(label,verb)=>{primary.hidden=false;primary.textContent=label;primary.onclick=()=>run(verb,latest);};
      cancel.onclick=()=>run('cancel');
      if(phase==='checking'){
        title.textContent=tr('检查更新');status.textContent=tr('正在检查 GitHub 最新版本…');
      }else if(error){
        title.textContent=error==='cancelled'?t('已取消','Cancelled'):t('更新暂停','Update paused');
        status.textContent=message(error);action(t('重新检查','Check again'),'check');
      }else if(locked){
        title.textContent=t('正在安装更新','Installing update');
        status.textContent=kind==='lite'?t('服务将重新启动。请在新标签页继续。','Studio will restart and open a new tab.'):t('Studio 即将自动重启，请稍候。','Studio will restart shortly.');
      }else if(running(data)){
        const n=data.received||0,pct=Math.floor(n*100/data.total);
        title.textContent=phase==='downloading'?t('正在下载更新','Downloading update'):phase==='verifying'?t('正在校验安装包','Verifying package'):t('正在准备安装','Preparing update');
        el('Progress').value=pct;el('Progress').setAttribute('aria-label',title.textContent);
        el('Bytes').textContent=size(n)+' / '+size(data.total);
        el('Percent').textContent=pct+'%';
        status.textContent=t('已验证发布签名。保持此窗口打开，完成后自动安装并重启。','Signature verified. Keep this dialog open to install and restart automatically.');
      }else if(phase==='ready'){
        title.textContent=t('更新已就绪','Ready to install');
        status.textContent=problem?message(problem):t('安装包验证通过。重启将保留工作区、文稿和本地模板。','Package verified. Your workspace, decks and templates will be preserved.');
        action(t('安装并重启','Install and restart'),'apply');
      }else if(newer){
        title.textContent=tr('发现新版本')+'  v'+latest;
        status.textContent=data.verified?size(data.total)+'  ·  '+t('签名已验证。下载完成后自动重启，保留文稿和设置。','Signature verified. Studio will restart and preserve your work and settings.'):t('请到 GitHub 下载适用的版本。','Download the appropriate release on GitHub.');
        if(data.verified)action(t('立即更新','Update now'),'download');
      }else{
        title.textContent=latest && latest!==current?t('本机版本高于公开版','Ahead of the public release'):t('已是最新版本','Up to date');
        status.textContent=tr('没有更高的正式版本。');
      }
    }
    checking();
    await health;
    await run('check');
  };
  return async()=>{
    await health;
    if(!kind)return;
    const data=await post('started').catch(()=>null);
    if(data?.result==='updated')toast(t('Studio 已更新至','Studio updated to')+' v'+current,{kind:'ok'});
    if(data?.result==='rolled-back')toast(t('新版未能启动，已恢复之前的版本。','The update failed. Your previous version has been restored.'),{kind:'err',ms:12000});
    setTimeout(background,3500);
    setInterval(background,6*60*60*1000);
  };
}
