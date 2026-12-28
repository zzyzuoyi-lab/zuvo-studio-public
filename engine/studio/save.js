import {exportName} from './export-names.js';
import {api,S,openSheet,esc,toast,view} from './core.js';

export const nativeWindow=()=>!!window.chrome?.webview;
export async function saveDownload(name,blob,project=S.projectId) {
  const output=blob?name:exportName(view()?.title,name.split('.').at(-1));
  if(!nativeWindow()){
    const data=blob||await api(`/projects/${project}/exports/${encodeURIComponent(name)}`);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(data);a.download=output;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    return true;
  }
  const result=await api(`/projects/${encodeURIComponent(project)}/save-copy`,{
    method:'POST',headers:{'x-zppt-client':'studio','x-zppt-filename':encodeURIComponent(name),
      'content-type':'application/octet-stream',...(blob?{}:{'x-zuvo-export':'existing'})},
    body:blob||'',
  });
  if (result.cancelled){
    toast('已取消保存',{ms:1800});
    return false;
  }
  if(result.fallback){
    openSheet(`<h2>已另存到工作区</h2><p>未能写入所选位置，已保留一份经过校验的副本。请检查目标文件是否已打开。</p><code style="overflow-wrap:anywhere">${esc(result.file)}</code><div class="sheet-acts"><button class="btn primary" data-close>完成</button></div>`);
  } else toast(`已保存到 ${result.file}`,{kind:'ok',ms:7000});
  return true;
}
