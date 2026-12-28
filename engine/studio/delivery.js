import { exportName } from './export-names.js';
import { saveDownload, nativeWindow } from './save.js';
import { $, $$, S, api, esc, openSheet, toast, view } from './core.js';
import { gotoSlide } from './actions.js';
import { I } from './icons.js';

const reviews=new Map();
export async function reviewQuality({automatic=false,exportId,revision}={}){
  const project=S.projectId;
  if(!project || !view()?.slides.length)return;
  await S.store.settle();
  if(S.projectId!==project)return;
  revision??=view().revision;
  const open=async report=>{
    const {showQuality}=await import('./quality.js');
    if(project===S.projectId&&view().revision===report.revision)showQuality(report);
    else toast('文稿已变更，请重新审查。');
  };
  const key=project+'@'+revision;
  let running=reviews.get(key);
  if(!running){
    running=api('/projects/'+encodeURIComponent(project)+'/quality',{method:'POST',
      headers:{'x-zppt-client':'studio'},body:JSON.stringify({revision,exportId})});
    reviews.set(key,running);
    running.finally(()=>reviews.delete(key)).catch(()=>{});
  }
  if(!automatic)toast('正在用 PowerPoint 逐页渲染并核对导出文件…',{ms:120000});
  try{
    const report=await running;
    if(project!==S.projectId||view()?.revision!==revision)return;
    const n=report.pages.filter(p=>p.issues.length).length;
    const label=report.error?'实际渲染未完成':n?n+' 页需复核':'自动检查完成';
    const busy=$('#sheet.on');
    if(!automatic&&!busy){$('#toast').classList.remove('on');await open(report);}
    else toast('PPT 质量审查 · '+label,{ms:10000,action:{label:'查看报告',fn:()=>open(report)}});
  }catch(e){if(S.projectId===project)toast('审查未完成，'+e.message,{kind:'err'});}
}

function auditSheet(r,project,goTimeline) {
  const {pages,readback,revision,notes}=r.audit;
  const count=field=>pages.reduce((n,p)=>n+(p[field]?.effects||0),0);
  const issues=pages.filter(p=>p.issues.length);
  const {host,close}=openSheet(`<div class="audit">
    <span class="eyebrow">PPTX · r${revision}</span><h2>导出回读</h2>
    <p class="dim">已重新解析导出的文件。按页核对对象数、图片数、切换方式，以及动画类型和时间。仍需人工核对版式和播放效果。</p>
    <div class="audit-totals"><span>回读页数<b>${readback} / ${pages.length}</b></span><span>回读动画<b>${count('exported')} / ${count('current')}</b></span><span>需检查<b>${issues.length} 页</b></span></div>
    <div class="audit-line"><span>页码</span><span>原稿动画</span><span>当前动画</span><span>回读动画</span><span>对象 · 导入 / 当前 / 回读</span></div>
    <div class="audit-list">${pages.map(p=>`<button data-audit-page="${esc(p.id)}" class="audit-line ${p.issues.length?'warn':''}">
      <b>${p.page}</b><span>${p.source?.effects??'—'}</span><span>${p.current.effects}</span><span>${p.exported?.effects??'—'}</span><span>${p.source?.objects??'—'} / ${p.current.objects} / ${p.exported?.objects??'—'}　↗</span>
      ${p.issues.length?`<small>${esc(p.issues.join(' · '))}${p.source?.issues?.length?' · '+esc(p.source.issues[0].reason):''}</small>`:''}</button>`).join('')}</div>
    ${notes.length?`<details><summary>回读提示 · ${notes.length}</summary>${notes.map(n=>`<p>${esc(n.message)}</p>`).join('')}</details>`:''}
    <p class="dim">点击任意一行可定位时间线。原稿栏仅适用于本版本导入的页面。</p>
    <div class="sheet-acts"><button data-close class="btn">返回编辑</button><button class="btn primary" id="saveVerified">保存已核对的 PPTX</button></div></div>`);
  $$('[data-audit-page]',host).forEach(b=>b.onclick=()=>{
    close(); if(S.projectId!==project)return;
    gotoSlide(b.dataset.auditPage);goTimeline();
  });
  $('#saveVerified',host).onclick=async()=>{
    try {
      close(); await saveDownload(r.name,null,project);
    } catch(e) { toast(e.message,{kind:'err'}); }
  };
}

export function deliverySheet({exportDeck,goTimeline}) {
  if (!view()?.slides.length) return toast('请先添加页面。');
  const project=S.projectId;
  const options=[
    ...(view().slides.some(s=>s.elements.some(el=>el.scenario||el.link))?
      [['interaction',I.spark,'导出交互包','ZIP','含网页、PPTX 与审查结果。试算页附 Windows 放映器，解压后打开 ZuvoPlayer.exe']]:[]),
    ['quality',I.check,'PPT 质量审查','实测','用 PowerPoint 渲染，比较页面和参考图，检查图表、边界及可编辑对象'],
    ['pptx',I.download,'可编辑文稿','PPTX','文字可改，保留图形和动画。跨设备展示题字建议选「保留标题字形」'],
    ['pdf',I.type.text,'导出 PDF','PDF','每页一张，保留字体与画面。视频使用封面或首帧'],
    ['outline',I.type.text,'保留标题字形','PPTX','将支持的内置短标题转为可缩放形状，标题改字请回 Studio'],
    ['audit',I.check,'核对后导出','PPTX','对照原稿、当前页面和导出文件里的动画'],
    ['show',I.play,'PowerPoint 放映','PPSX','直接放映，支持的封面题字保留矢量字形'],
    ['text',I.type.text,'导出文稿文字','TXT','逐页提取正文和表格，不包含讲者备注'],
    ['web',I.sidebar,'离线网页放映','HTML','单文件，不含备注。浏览器近似播放部分原生动画'],
  ];
  const {host,close}=openSheet(`<div class="deliver"><span class="eyebrow">${view().slides.length} 页 · r${view().revision}</span>
    <h2>导出与放映</h2>${options.map(([id,icon,title,type,desc])=>`<button data-delivery="${id}">${icon}<strong>${title}</strong><b>${type}</b><small>${desc}</small></button>`).join('')}
    ${view().slides.some(s=>s.elements.some(e=>e.type==='video'))?'<p class="dim" data-video-note><strong>手机播放</strong>本稿含视频。手机预览可能只显示封面。建议用 720p H.264 视频，必要时另存 MP4，或用 PDF 分享静态页面。</p>':''}
    <p class="dim" role="status" id="deliveryStatus">网页使用本机字体及已打包字体，不包含本地导入的字体文件。</p>
    <div class="sheet-acts"><button class="btn" data-close>关闭</button></div></div>`);
  const status=$('#deliveryStatus',host);
  const choices=$$('[data-delivery]',host);
  const report=$('[data-delivery=interaction] small',host);
  if(report){
    const check=async()=>{
      if(!report.isConnected||!host.classList.contains('on')||project!==S.projectId)return;
      try{
        const s=await api('/projects/'+encodeURIComponent(project)+'/interaction');
        if(s.phase==='ready'&&s.revision===view().revision){
          const r=s.report;
          report.textContent=r.controls?'已核对 '+r.samples+' 组试算结果，解压后打开 ZuvoPlayer.exe 或 Show.html':'已核对 '+r.links+' 个跳转，含 PPTX 与离线网页';
        }else if(s.phase==='preparing'){
          report.textContent='正在核对交互与放映效果…';setTimeout(check,900);
        }else if(s.phase==='failed')report.textContent=s.message;
      }catch{/* Normal export remains available. */}
    };
    check();
  }
  choices.forEach(b=>b.onclick=async()=>{
    const kind=b.dataset.delivery;
    if(kind==='quality'){close();return reviewQuality();}
    if(kind==='pptx'){close();return exportDeck();}
    choices.forEach(x=>x.disabled=true);
    status.textContent=kind==='pdf'?'正在生成 PDF 并核对页数…':kind==='audit'?'正在重新打开并核对导出文件…':'正在打包本地媒体…';
    try {
      await S.store.settle();
      if(S.projectId!==project)return;
      const rev=view().revision;
      if(kind==='interaction'){
        status.textContent='正在读取当前版本的交互包，首次生成将核对两端结果…';
        const result=await api('/projects/'+encodeURIComponent(project)+'/interaction',{
          method:'POST',headers:{'x-zppt-client':'studio'},body:JSON.stringify({revision:rev})});
        if(project!==S.projectId || rev!==view().revision)throw Error('文稿已变化，请重新导出。');
        if(!status.isConnected||!host.classList.contains('on'))return;
        close();await saveDownload(result.name,null,project);return;
      }
      if(kind==='text'){
        const review=await api(`/projects/${project}/validate`);
        if (review.issues?.some(issue=>issue.blocking || issue.code==='DELIVERY_COPY')) {
          close();$('#checkBtn').click();return;
        }
        if(project!==S.projectId || rev!==view().revision)throw Error('文稿已变化，请重新导出。');
        const lines=view().slides.map((s,i)=>['第 '+(i+1)+' 页',...s.elements.flatMap(el=>el.rows?.map(row=>row.join('\t'))||[el.text||el.runs?.map(r=>r.text).join('')||''])].filter(Boolean).join('\r\n'));
        close();await saveDownload(exportName(view().title,'txt'),new Blob(['\ufeff',lines.join('\r\n\r\n')],{type:'text/plain;charset=utf-8'}),project);
        return;
      }
      const path=kind==='pdf'?(nativeWindow()?'pdf?save=1':'pdf'):kind==='outline'?'export?titles=outline':kind==='audit'?'export?audit=1':kind==='web'?'offline-show':'powerpoint-show';
      const data=await api(`/projects/${project}/${path}`,{method:'POST',body:'{}'});
      if(S.projectId!==project || !status.isConnected || !host.classList.contains('on'))return;
      close();
      if(kind==='pdf' && nativeWindow()){await saveDownload(data.name,null,project);return;}
      if(kind==='outline'){
        const count=data.outlined_titles?.length||0;
        if(await saveDownload(data.name,null,project))
          toast(count?`已将 ${count} 个标题保存为矢量形状。`:'没有符合条件的标题，已保留可编辑文字。');
        return;
      }
      if(kind==='audit')return auditSheet(data,project,goTimeline);
      await saveDownload(exportName(view().title,kind==='pdf'?'pdf':kind==='web'?'html':'ppsx'),data,project);
    }catch(e){
      if(e.info?.code==='DELIVERY_COPY'){close();$('#checkBtn').click();return;}
      if(!host.classList.contains('on'))toast(e.message,{kind:'err'});
      choices.forEach(x=>x.disabled=false);
      status.textContent=e.info?.issues?'文稿有错误，请先在历史面板运行检查。':e.message;
    }
  });
}
