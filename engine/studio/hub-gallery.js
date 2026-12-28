import {esc} from './core.js';
const paths={
 import:'M12 3v12M7 10l5 5 5-5M3 16v5h18v-5',
 export:'M12 16V3M7 8l5-5 5 5M3 16v5h18v-5',
 pages:'M3 6h15v14H3zM6 3h15v14M7 10h7M7 14h4',
 deck:'M3 4h18v13H3zM12 17v4M8 21h8',
 component:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 technique:'M4 5l12 7-12 7zM19 5v14',
 play:'M7 4l12 8-12 8z',
 prev:'M15 5l-7 7 7 7',
 next:'M9 5l7 7-7 7',
 check:'M4 12l5 5L20 6',
 discover:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2.4 5.6L8 16l2.4-5.6Z',
 stars:'M6 3h12v18l-6-4-6 4Z',
 mine:'M4 15v5h16v-5M12 3v12M7 8l5-5 5 5',
 pending:'M5 5h14v16H5zM9 5V3h6v2M8 13l3 3 5-6',
 hidden:'M3 3l18 18M5 6q-2 2-3 6 10 14 19 1M9 5q8-2 13 6M9 10q-2 5 5 5',
 reports:'M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
 admin:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 20q0-5 7-5t7 5M19 7v6M16 10h6',
 logout:'M10 4H4v16h6M9 12h12M16 7l5 5-5 5',
 bars:'M4 19h16M6 15V9M12 15V4M18 15v-4',
 pen:'M3 21l6-2 12-12-4-4L5 15zM14 6l4 4M5 15l4 4',
 type:'M4 20L11 4l7 16M7 14h8M16 13h6M19 13v7',
 search:'M16 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM14 14l7 7',
 refresh:'M20 9a8 8 0 1 0-.6 8M20 4v6h-6',
 heart:'M12 20C2 14 1 10 3 6q4-5 9 1 5-6 9-1c2 4 1 8-9 14Z',
 plus:'M4 12h16M12 4v16',
 box:'M4 5h16v13H4zM4 14l4-5 5 5 3-3 4 4M8 21h8'
};
export const icon=(key,filled=false)=>`<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" fill="${filled?'currentColor':'none'}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
const nav=(key,label,active,ico=key)=>`<button type="button" data-hb="${key}" class="hb-side-link" aria-pressed="${active}">${icon(ico)}${label}</button>`;
const sections=[['stars','我的收藏'],['mine','我的发布'],['pending','待审核'],['hidden','已隐藏']];
export function gallery({data,login,filter,query,cat,options,button,cards}){
  const personal=sections.find(([k])=>filter===k);
  const discover=!personal;
  const pageCount=Math.ceil(data.total/data.limit);
  const categories=[...new Set([...(cat?[cat]:[]),...data.categories])];
  const empty=query||cat?'没有找到匹配的作品':({mine:'你还没有发布模板',stars:'还没有收藏的作品',hidden:'没有隐藏的作品',pending:'待审核的作品已处理完毕'})[filter]||'这里还没有模板';
  const note=query||cat?'换个关键词，或试试其他分类。':({mine:'从当前文稿提取，或选择已有的本地模板。',stars:'点击作品旁的书签，下次就能在这里找到。',pending:'新的投稿会自动出现在这里。',hidden:'暂停展示的作品可以在这里恢复。'})[filter]||'从本地模板分享你的第一份作品。';
  const section=([k,label])=>nav('tab-'+k,label,filter===k,k);
  return `<div class="hb-gallery">
    <aside class="hb-rail">
      <div class="hb-profile"><span class="hb-avatar">${esc([...login.user][0])}</span><div><b>${esc(login.user)}</b><small>${login.official?'云端社区':'自定义社区'}${login.admin?' · 管理员':''}</small></div></div>
      <div class="hb-section">${nav('discover','发现模板',discover&&!cat)}</div>
      <div class="hb-section"><small>设计资源</small>
        ${nav('catalog-chart','图表',discover&&cat==='图表','bars')}
        ${nav('catalog-cover','封面题字',discover&&cat==='封面题字','pen')}
        ${nav('catalog-font','字体搭配',discover&&cat==='字体搭配','type')}</div>
      <div class="hb-section"><small>我的空间</small>${sections.slice(0,2).map(section).join('')}</div>
      ${login.admin?`<div class="hb-section"><small>社区管理</small>${login.pilot?sections.slice(2).map(section).join('')+nav('admin','成员与邀请',false):''}${nav('reports','举报处理',false)}</div>`:''}
      <div class="hb-session">${nav('logout','退出登录',false)}</div>
    </aside>
    <main class="hb-discover">
      <header class="hb-fixed-head">
        <div class="hb-gallery-title"><h2>${esc(personal?.[1]||cat||'发现模板')}</h2>
          <div class="hb-query">${icon('search')}<input data-k="query" type="search" value="${esc(query)}" placeholder="搜索作品或作者" aria-label="搜索作品或作者">${button('search','搜索','plain')}</div>
          ${button('mine',icon('plus')+'发布模板','gold')}
        </div>
        <div class="hb-sort">${discover?`<div class="hb-order">${[['featured','精选'],['popular','热门'],['latest','最新']].map(([k,v])=>button('tab-'+k,v,filter===k?'current':'plain')).join('')}</div>`:''}
          <small>${Number(data.total)} 份作品</small>
          <select aria-label="分类" data-k="category">${options([['','全部分类'],...categories.map(c=>[c,c])],cat)}</select>
          <button type="button" aria-label="刷新" title="刷新" data-hb="refresh" class="hb-btn plain">${icon('refresh')}</button>
        </div>
      </header>
      <div class="hb-results">${data.items.length?cards(data.items,true):
        `<div class="hb-empty">${icon('box')}<h3>${empty}</h3><p>${note}</p>${query||cat?button('reset','清除筛选'):filter==='stars'?button('browse','浏览模板'):''}</div>`}</div>
      ${pageCount>1?`<div class="hb-pages">${button('prev','‹ 上一页','plain')}<b>${data.page}</b><small>/　${pageCount}</small>${button('next','下一页 ›','plain')}</div>`:''}
    </main></div>`;
}

export function quickActions(r,i){
  return `<div class="hb-quick">
    ${r.owner?`<span class="hb-like-total">${icon('heart')}${Number(r.likes)}</span>`:
      `<button type="button" data-hb="like${i}" title="点赞" aria-label="点赞" aria-pressed="${!!r.liked}">${icon('heart',r.liked)}${Number(r.likes)}</button>
      <button type="button" data-hb="star${i}" title="收藏" aria-label="收藏" aria-pressed="${!!r.starred}">${icon('stars',r.starred)}</button>`}
    <button type="button" data-hb="use${i}" class="hb-reuse">套用</button></div>`;
}
