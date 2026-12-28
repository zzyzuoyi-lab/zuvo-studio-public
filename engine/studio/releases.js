import {api,$,openSheet} from './core.js';
import {translate as tr} from './locale.js';

const releases='https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest';
export function setupReleaseCheck(){
  const entry=$('#checkUpdate');
  let current='';
  api('/health').then(({version})=>{
    current=version;
    $('b',entry).textContent='v'+version;
    entry.title='Zuvo Studio v'+version+' · '+tr('检查更新');
  }).catch(()=>{});
  entry.onclick=async()=>{
    let closed=false;
    const {host}=openSheet(`<h2>Zuvo Studio</h2><p class="dim" id="releaseCurrent"></p>
      <p role="status" id="releaseState">正在检查 GitHub 最新版本…</p>
      <div class="sheet-acts"><a class="btn" target="_blank" rel="noopener noreferrer" href="${releases}">打开 GitHub 下载页 ↗</a>
      <button type="button" class="btn primary" data-close>关闭</button></div>`,{onClose(){closed=true;}});
    const state=$('#releaseState',host),label=$('#releaseCurrent',host);
    if(current)label.textContent=tr('当前版本')+'  v'+current;
    const r=await api('/updates/check',{method:'POST',headers:{'x-zppt-client':'studio'}}).catch(()=>({error:'unavailable'}));
    if(closed||!state.isConnected)return;
    if(r.current)label.textContent=tr('当前版本')+'  v'+r.current;
    if(r.error){
      state.textContent=tr(r.error==='limit'?'GitHub 暂时限制了检查次数，请稍后再试。':'暂时无法连接 GitHub，可以手动查看下载页。');
      return;
    }
    if(!r.newer){
      state.textContent=tr('没有更高的正式版本。')+' GitHub · v'+r.latest;
      return;
    }
    state.textContent=tr('发现新版本')+' v'+r.latest+' · '+tr('已请求打开下载页，不会自动安装。');
    if(window.chrome?.webview?.postMessage)window.chrome.webview.postMessage('open-latest-release');
    else window.open(releases,'_blank','noopener,noreferrer');
  };
}
