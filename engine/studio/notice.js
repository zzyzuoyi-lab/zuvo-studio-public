import {esc} from './core.js';

// Native dialog semantics keep the current editor intact and trap focus.
// Cancel (including Escape) always resolves without committing the operation.
export function askStudio(title,message,{label='确定',value,danger=false,limit=120}={}){
  return new Promise(resolve=>{
    const field=value!==undefined;
    const dlg=document.createElement('dialog');
    dlg.className='studio-question'+(danger?' danger':'');
    dlg.setAttribute('aria-labelledby','questionTitle');
    dlg.setAttribute('aria-describedby','questionMessage');
    dlg.innerHTML=`<form method="dialog"><span class="question-mark" aria-hidden="true">${danger?'!':field?'Aa':'?'}</span>
      <h2 id="questionTitle">${esc(title)}</h2><p id="questionMessage">${esc(message)}</p>
      ${field?'<input aria-labelledby="questionTitle" maxlength="'+limit+'" required autocomplete="off" autofocus>':''}
      <div class="sheet-acts"><button class="btn" type="button" data-dismiss ${field?'':'autofocus'}>取消</button>
      <button class="btn primary" type="submit" value="ok">${esc(label)}</button></div></form>`;
    const input=dlg.querySelector('input');
    if(input)input.value=value;
    dlg.querySelector('[data-dismiss]').onclick=()=>dlg.close();
    dlg.addEventListener('keydown',e=>e.stopPropagation());
    dlg.addEventListener('close',()=>{
      const result=dlg.returnValue==='ok'?(field?input.value.trim():true):null;
      dlg.remove();resolve(result);
    },{once:true});
    (document.querySelector('#sheet.on .sheet-card')||document.body).append(dlg);
    dlg.showModal();input?.select();
  });
}

export const issueKind=i=>i.blocking||i.code==='DELIVERY_COPY'||i.level==='error'?'error':
  ['VIDEO_HIGH_RESOLUTION','VIDEO_NO_POSTER'].includes(i.code)?'video':'review';
export function issueContent(issues,page,blocking,strict){
  const groups=[['error','需处理'],['video','手机播放'],['review','建议核对']];
  const rows=issues.map((i,k)=>({i,k,kind:issueKind(i)}));
  const summary=strict?'点击问题定位到对应页面。请修正构图，移除备注、披露和缺少依据的整条主张。':
    blocking?'下面的错误会让 PPTX 出问题。可以先修好，也可以仍然导出。':
    rows.some(r=>r.kind==='error')?'请先检查标记的页面。':issues.length?'这些是提示，不影响导出。':'没有问题。';
  const content=groups.map(([kind,label])=>{
    const group=rows.filter(r=>r.kind===kind);
    if(!group.length)return '';
    return `<section class="issue-group ${kind}"><h3><span>${label}</span><small>${group.length}</small></h3>
      <ul class="issues">${group.map(({i,k})=>{
        const target=page(i.slide_id);
        const title=i.code==='VIDEO_HIGH_RESOLUTION'?'高分辨率视频':i.code==='VIDEO_NO_POSTER'?'缺少视频封面':'';
        return `<li data-k="${k}"><button type="button" ${target?'':'disabled'}>
          ${target?'<b>'+esc(target)+'</b>':''}<span>${title?'<strong>'+title+'</strong>':''}<span>${esc(i.message)}</span></span>
          ${target?'<em aria-hidden="true">↗</em>':''}</button></li>`;
      }).join('')}</ul></section>`;
  }).join('');
  return `<div class="issue-review"><div class="eyebrow">ZUVO　/　REVIEW</div><h2>${blocking?'导出前需要处理':'检查结果'}</h2>
    <p class="dim">${summary}</p><div class="issue-scroll">${content}</div></div>`;
}
