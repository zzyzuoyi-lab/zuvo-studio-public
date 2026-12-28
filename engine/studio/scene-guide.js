import {esc, openSheet} from './core.js';
import {footageSources, licencePages, footageRules, interactionRules} from './scene-sources.js';

export function openSceneGuide(section='sources'){
  const en=document.documentElement.lang==='en';
  const t=(zh,english)=>en?english:zh;
  const tabs=[
    ['sources',t('实拍片源','Footage')],
    ['edit',t('选片与剪辑','Review & edit')],
    ['interactive',t('交互设计','Interaction')]
  ];
  const {host}=openSheet(`<section class="sc-guide">
    <span class="eyebrow">ZUVO STUDIO</span>
    <h2>${t('实拍与交互指引','Footage & interaction guide')}</h2>
    <div class="sc-topics">${tabs.map(([k,v])=>`<button class="btn" data-topic="${k}">${v}</button>`).join('')}</div>
    <div class="sc-body"></div>
    <div class="sheet-acts">
    <button class="btn primary" data-close>${t('完成','Done')}</button></div>
    </section>`);
  const body=host.querySelector('.sc-body');
  const link=(url,content)=>`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank" referrerpolicy="no-referrer">${content}</a>`;
  function show(k){
    host.querySelectorAll('[data-topic]').forEach(b=>b.setAttribute('aria-pressed',String(k===b.dataset.topic)));
    if(k==='sources'){
      body.innerHTML=`<p>${t('Agent 优先采用你指定的素材。没有指定时先查下列片库，找不到合适的镜头再按权限扩大搜索。你也可以点击分类查看原站。','Your sources take priority. Otherwise the agent starts here and broadens its search only when needed and permitted. Open any collection to explore it.')}</p>
      <div class="sc-collections">${footageSources.map(([zh,name,site,url,phrase])=>link(url,`<strong>${esc(t(zh,name))}<span aria-hidden="true">↗</span></strong><small>${esc(site)}</small><em>${esc(phrase)}</em>`)).join('')}</div>
      <div class="sc-rights">${t('每条素材单独核对许可','Check each clip’s terms')}
        ${licencePages.map(([site,url])=>link(url,esc(site))).join(' ')}</div>`;
    }else{
      const list=k==='interactive'?interactionRules:footageRules;
      body.innerHTML=list.map(([zh,name,copy,english],i)=>`<div class="sc-entry"><span>0${i+1}</span><div><strong>${esc(t(zh,name))}</strong><p>${esc(t(copy,english))}</p></div></div>`).join('');
    }
    body.scrollTop=0;
  }
  host.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>show(b.dataset.topic));
  show(section);
}
