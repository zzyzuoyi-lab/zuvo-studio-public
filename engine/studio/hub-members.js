import {askStudio} from './notice.js';
import {$,$$,esc,toast} from './core.js';
import {icon} from './hub-gallery.js';
import {translate as tr} from './locale.js';

const mib=n=>(n/1048576).toLocaleString(undefined,{maximumFractionDigits:1})+' MiB';
const stamp=(date,time=false)=>{
  const t=new Date(date);
  return Number.isNaN(+t)?'—':t.toLocaleDateString(undefined,{year:'numeric',month:'2-digit',day:'2-digit'})+
    (time?' '+t.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',hour12:false}):'');
};
const ticket=`<svg class="hb-pass" viewBox="0 0 172 112" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="1.2">
  <circle cx="98" cy="57" r="49" opacity=".24"/><circle cx="98" cy="57" r="36" opacity=".12"/>
  <path d="M10 76Q128 120 166 20" opacity=".4" stroke-dasharray="4 5"/>
  <g transform="rotate(-14 92 52)"><path d="M41 26H136Q142 26 142 33V46A8 8 0 0 0 142 62V76Q142 82 136 82H41Q35 82 35 76V62A8 8 0 0 0 35 46V33Q35 26 41 26Z" fill="#f8c679" stroke="#ffe4ae" stroke-width="2"/>
  <path d="M107 27V81" stroke="#75552d" stroke-dasharray="3 4"/><path fill="#5a3921" stroke="none" d="M53 41H88V48L63 63H88V69H53V62L78 47H53Z"/>
  <path d="M120 43V65M124 43V65M131 43V65" stroke="#634524" stroke-width="2.3"/>
  </g><path d="M32 9V23M25 16H39M146 83V99M138 91H154" stroke-width="2"/></g></svg>`;

export function renderMembers({body,render,act,button,data,login,community,back,refresh,review}){
  const rows=data.members;
  const total=rows.length;
  const disabled=rows.filter(m=>m.disabled).length;
  const used=Number(data.used)||0,quota=Number(data.quota)||0;
  const pct=quota?Math.min(100,Math.round(1000*used/quota)/10):0;
  const pending=Number(data.pending)||0;
  const actions=button('return',icon('prev')+'返回社区','plain');
  render(`<section class="hb-members">
    <header><div><h2>成员与邀请</h2>
      <span class="hb-endpoint"><i></i>${login.official?'Zuvo 云端社区':'自定义社区'} · ${esc(login.host)}</span></div>
      <div class="hb-bar">${actions}</div>
    </header>
    <div class="hb-overview">
      <article class="hb-invite">${ticket}
        <h3>邀请新成员</h3><p>每个邀请码可用一次，48 小时内有效。</p>
        <div class="hb-invite-action">${button('generate',icon('plus')+'生成邀请码','gold')}</div>
        <div class="hb-issued" aria-live="polite"></div>
      </article>
      <article class="hb-space"><div><h3>存储空间</h3><b>${pct}%</b></div>
        <p><strong>${mib(used)}</strong> / ${mib(quota)}</p>
        <progress aria-label="已用存储空间" max="${Math.max(1,quota)}" value="${used}"></progress>
        <small>每人上限 ${mib(data.perUser)} · 含历史版本</small>
      </article>
      <article class="hb-moderation"><h3>待审核模板</h3><strong>${pending}</strong>
        ${button('reviewQueue','查看待审核'+icon('next'),'plain')}
      </article>
    </div>
    <section class="hb-roster">
      <div class="hb-roster-bar">
        <h3>社区成员 <span>${total}</span></h3>
        <label class="hb-member-find">${icon('search')}<input data-k="memberSearch" type="search" placeholder="搜索成员" aria-label="搜索成员" autocomplete="off"></label>
        <select data-k="memberFilter" aria-label="筛选成员"><option value="all">全部成员</option><option value="active">正常使用 (${total-disabled})</option><option value="admin">管理员</option><option value="disabled">已停用 (${disabled})</option></select>
      </div>
      <div class="hb-table-clip"><table><thead><tr><th>成员</th><th>角色</th><th>状态</th><th>加入时间</th><th>操作</th></tr></thead>
      <tbody>${rows.map((u,i)=>`<tr data-person="${i}" ${u.disabled?'class="is-disabled"':''}>
        <td><div class="hb-member-id"><span class="hb-initial tone-${i%4}">${esc([...u.id][0]?.toUpperCase())}</span>
          <b data-user>${esc(u.id)}</b>${u.id===login.user?'<small>我</small>':''}</div></td>
        <td><span class="${u.admin?'hb-admin-role':''}">${u.admin?'管理员':'成员'}</span></td>
        <td><span class="hb-availability"><i></i>${u.disabled?'已停用':'正常'}</span></td>
        <td>${esc(stamp(u.created))}</td><td>${u.admin?'—':button('member'+i,u.disabled?'恢复账号':'停用账号',u.disabled?'plain':'plain danger')}</td>
        </tr>`).join('')}</tbody></table>
        <p class="hb-no-members" hidden>未找到匹配的成员</p>
      </div>
    </section>
  </section>`);
  const panel=$('.hb-members',body);
  const search=$('[data-k=memberSearch]',panel),filter=$('[data-k=memberFilter]',panel);
  const entries=$$('[data-person]',panel);
  const refine=()=>{
    const term=search.value.trim().toLowerCase();
    let found=0;
    for(const row of entries){
      const m=rows[+row.dataset.person];
      const ok=filter.value==='all'||(filter.value==='admin'?m.admin:filter.value==='disabled'?m.disabled:!m.disabled);
      row.hidden=!ok||!m.id.toLowerCase().includes(term);
      if(!row.hidden)found++;
    }
    $('.hb-no-members',panel).hidden=!!found;
  };
  search.oninput=refine;filter.onchange=refine;
  act('return',back);act('reviewQueue',review);
  act('generate',async()=>{
    const {code,expires}=await community('invite');
    if(!panel.isConnected)return;
    const issued=$('.hb-issued',panel);
    issued.innerHTML=`<div class="hb-invite-value"><input aria-label="一次性邀请码" data-k="code" spellcheck="false" autocomplete="off" readonly>${button('copy','复制邀请码')}</div><small>${esc(stamp(expires,true))} ${tr('到期')} · ${tr('离开此页后不再显示。新码不会使旧码失效。')}</small>`;
    const input=$('[data-k=code]',issued);
    input.value=code;
    $('[data-hb=generate]',panel).textContent=tr('再生成一个');
    act('copy',async()=>{
      input.select();
      try{await navigator.clipboard.writeText(code);toast(tr('邀请码已复制'),{kind:'ok'});}
      catch{throw Error(tr('已选中邀请码，请按 Ctrl+C 复制。'));}
    });
  });
  rows.forEach((u,i)=>{
    if(u.admin)return;
    const control=$('[data-hb=member'+i+']',panel);
    control.setAttribute('aria-label',tr(u.disabled?'恢复账号':'停用账号')+' '+u.id);
    act('member'+i,async()=>{
      if(!u.disabled&&!await askStudio('停用账号','停用 '+u.id+' 并注销其全部会话？已发布作品仍保留。',{danger:true,label:'停用'}))return;
      const value=search.value,kind=filter.value;
      await community('member',{name:u.id,disabled:!u.disabled});
      if(!panel.isConnected)return;
      await refresh();
      const current=$('.hb-members',body);
      if(!current)return;
      $('[data-k=memberSearch]',current).value=value;
      const status=$('[data-k=memberFilter]',current);
      status.value=kind;status.dispatchEvent(new Event('change'));
    });
  });
}
