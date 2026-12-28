import {askStudio} from './notice.js';
// Design inspector. The panel is rebuilt only when *what* is selected changes;
// otherwise each field syncs its value in place, so typing, scrubbing and the
// agent's live edits never fight over the same input.
import { tableStyles } from './table-style.js';
import { scenarioEditor } from './live-insert.js';
import { transitions } from './office-transitions.js';
import { nativeWindow,saveDownload } from './save.js';
import { officeByKey } from './office-presets.js';
import { openOfficeLibrary, officeCategories } from './office-library.js';
import { MAX_MOTIONS, MAX_DELAY, driftPx, driftDuration } from './motion.js';
import { S, $, $$, api, openSheet, esc, uid, toast, view, curSlide, slideIndex, labelOf, typeLabel, onRender, invalidate, MOD } from './core.js';
import { I } from './icons.js';
import { FAMILIES, WEIGHT_NAMES, familyOf, cssWeight, TEXT_ROLES, ROLE_NAMES, TYPE_PRESETS, resolveType } from './fonts.js';
import { fontStack } from './render.js';
import { fontLauncher,openFonts } from './font-browser.js';
import * as A from './actions.js';
import { lettering, surfaces, frostedWindow } from './materials.js';

import {openCharts} from './chart-panel.js';
import {themes,styles,chartThemeAction} from './chart-model.js';
function changeCharts(theme,charts){
  const ops=charts.filter(e=>e.type==='chart'&&!e.locked).map(e=>({op:'update_element',element_id:e.id,
    props:{chartTheme:theme,colors:null,chartBackground:null,barRatio:null,holeSize:null,lineWidth:null}}));
  if(!ops.length)return toast('没有可修改的图表');
  S.store.commit(ops,chartThemeAction);
}
const box = $('#inspector');
let structKey = '', syncers = [];
window.addEventListener('zuvo-fonts',()=>{structKey='';invalidate('panel','canvas','rail')});
const motionPick = new Map(); // element id -> index of the motion being edited
export function focusMotion(id,index) {
  motionPick.set(id,index); structKey=''; invalidate('panel');
  requestAnimationFrame(()=>$('.motion-acts')?.closest('.sec')?.scrollIntoView({block:'nearest'}));
}
const motionSig = (e) => { const l = !e.motion ? [] : Array.isArray(e.motion) ? e.motion : [e.motion]; return `${l.map((m) => `${m.effect}/${typeof m.distance}/${m.path ? 'p' : ''}`).join(',')}@${motionPick.get(e.id) ?? 0}`; };

onRender('panel', () => {
  const slide = curSlide();
  const sel = slide ? slide.elements.filter((e) => S.selection.includes(e.id)) : [];
  const key = !slide ? 'none' : !sel.length ? `slide:${slide.id}:${slide.transition?.kind}:${JSON.stringify(view().theme.type || null)}` : sel.length === 1 ? `el:${sel[0].id}:${sel[0].type}:${sel[0].fontFace || ''}:${!!(sel[0].text || sel[0].runs)}:${sel[0].shape}:${motionSig(sel[0])}:${sel[0].layer || ''}:${!!sel[0].textOutline}:${!!sel[0].depth}:${!!sel[0].duotone}:${sel[0].textRole || ''}` : `multi:${sel.map((e) => e.id).join()}`;
  if (key !== structKey) {
    structKey = key; syncers = [];
    const nodes=!slide ? [emptyNode()] : !sel.length ? slidePanel(slide) : sel.length === 1 ? elementPanel(sel[0].id) : multiPanel(sel.length);
    if(slide){
      const quick=h('div','design-quick');
      const action=(name,icon,fn)=>{
        const b=h('button','',icon+'<span>'+name+'</span>');
        b.type='button';b.onclick=fn;quick.appendChild(b);
      };
      action('动画编排',I.play,()=>window.dispatchEvent(new CustomEvent('zuvo:story')));
      action('设计库',I.book,()=>$('[data-ins=library]').click());
      if(!sel.length||sel.some(e=>e.type==='text'||e.text))action('字体库','<b>Aa</b>',()=>openFonts());
      else action('动画',I.type.slide,()=>openOfficeLibrary(sel[0].id));
      nodes.unshift(quick);
    }
    box.replaceChildren(...nodes);
  }
  for (const f of syncers) f();
});

// ---------------------------------------------------------------- tiny DOM kit
const h = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const section = (title, ...kids) => { const s = h('section', 'sec'); if (title) s.appendChild(h('h3', null, esc(title))); kids.flat().filter(Boolean).forEach((k) => s.appendChild(k)); return s; };
const row = (...kids) => { const r = h('div', 'row'); kids.filter(Boolean).forEach((k) => r.appendChild(k)); return r; };
const live = (input, get) => syncers.push(() => { if (document.activeElement !== input) { const v = get(); input.value = v ?? ''; } });

function num(label, get, set, { step = 1, min = -Infinity, max = Infinity, unit = '', scale = 1 } = {}) {
  const f = h('label', 'f num'); const l = h('span', 'f-l', esc(label)); const inp = h('input'); inp.inputMode = 'decimal'; inp.spellcheck = false;
  f.append(l, inp); if (unit) f.appendChild(h('span', 'f-u', esc(unit)));
  const read = () => { const v = get(); return v == null ? '' : +(v * scale).toFixed(2); };
  const write = (v) => { if (Number.isFinite(v)) set(Math.min(max, Math.max(min, v)) / scale); };
  live(inp, read);
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) write(v); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const v = (parseFloat(inp.value) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); inp.value = +v.toFixed(2); write(v); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === 'Escape') inp.blur();
    e.stopPropagation();
  });
  inp.addEventListener('focus', () => inp.select());
  // Scrub: drag the label sideways.
  l.addEventListener('pointerdown', (e) => {
    e.preventDefault(); const x0 = e.clientX; const v0 = parseFloat(inp.value) || 0; l.setPointerCapture(e.pointerId); document.body.classList.add('scrubbing');
    const mv = (m) => { const v = v0 + Math.round((m.clientX - x0) / 2) * step * (m.shiftKey ? 10 : 1); inp.value = +v.toFixed(2); write(v); };
    const up = () => { l.removeEventListener('pointermove', mv); l.removeEventListener('pointerup', up); document.body.classList.remove('scrubbing'); S.store.flush(); };
    l.addEventListener('pointermove', mv); l.addEventListener('pointerup', up);
  });
  return f;
}
function color(label, get, set, { allowNone = false } = {}) {
  const f = h('div', 'f color'); f.appendChild(h('span', 'f-l', esc(label)));
  const sw = h('label', 'swatch'); const picker = h('input'); picker.type = 'color'; sw.appendChild(picker);
  const hex = h('input', 'hex'); hex.spellcheck = false; hex.maxLength = 7;
  f.append(sw, hex);
  let none = null;
  if (allowNone) { none = h('button', 'mini-btn', '无'); none.type = 'button'; none.title = '去掉颜色'; none.onclick = () => set(null); f.appendChild(none); }
  syncers.push(() => {
    const v = get(); const empty = !v || v === 'none';
    sw.classList.toggle('empty', empty); sw.style.setProperty('--c', empty ? 'transparent' : `#${v}`);
    if (!empty) picker.value = `#${v}`.toLowerCase();
    if (document.activeElement !== hex) hex.value = empty ? '' : v;
    hex.placeholder = empty ? '无' : '';
    none?.classList.toggle('on', empty);
  });
  picker.addEventListener('input', () => set(picker.value.slice(1).toUpperCase()));
  picker.addEventListener('change', () => S.store.flush());
  hex.addEventListener('input', () => { const v = hex.value.replace('#', ''); if (/^[0-9a-f]{6}$/i.test(v)) set(v.toUpperCase()); });
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') hex.blur(); e.stopPropagation(); });
  return f;
}
function seg(options, get, set, { label } = {}) {
  const f = h('div', 'f seg-f'); if (label) f.appendChild(h('span', 'f-l', esc(label)));
  const g = h('div', 'seg');
  const bs = options.map((o) => { const b = h('button', 'seg-b', o.icon || esc(o.text)); b.type = 'button'; b.title = o.title || o.text || ''; b.onclick = () => { set(o.v === get() && o.toggle ? (o.off ?? null) : o.v); S.store.flush(); }; g.appendChild(b); return b; });
  f.appendChild(g);
  syncers.push(() => { const v = get(); bs.forEach((b, i) => b.classList.toggle('on', options[i].v === v)); });
  return f;
}
function select(label, options, get, set) {
  const f = h('label', 'f sel'); f.appendChild(h('span', 'f-l', esc(label)));
  const s = h('select'); s.innerHTML = options.map((o) => `<option value="${esc(o.v)}">${esc(o.text)}</option>`).join('');
  f.appendChild(s);
  syncers.push(() => { if (document.activeElement !== s) s.value = get() ?? ''; });
  s.onchange = () => { set(s.value); S.store.flush(); };
  return f;
}
const bgBtn = (label, fn) => { const b = h('button', 'btn sm', esc(label)); b.type = 'button'; b.onclick = fn; return b; };
function iconBtn(icon, title, fn, { danger = false } = {}) { const b = h('button', `icon-btn${danger ? ' danger' : ''}`, icon); b.type = 'button'; b.title = title; b.onclick = fn; return b; }

// Family + weight (APP-020). Weights other than regular / bold export as the family's
// named faces (微软雅黑 Light, Segoe UI Semibold), so the list shows only what the family has.
function fontFields(e0, theme) {
  const id = e0.id;
  const el = () => curSlide()?.elements.find((e) => e.id === id) || e0;
  const set = (props) => S.store.stage(id, props, 'inspector');
  const r0 = resolveType(e0, theme);
  const face = r0.fontFace || theme.fontFace;
  const known = FAMILIES.some((f) => f.face === e0.fontFace);
  const inherited = r0.fontFace && !e0.fontFace ? r0.fontFace : theme.fontFace;
  const faces = [{ v: '', text: `跟随${e0.textRole && theme.type?.[e0.textRole] ? `「${ROLE_NAMES[e0.textRole]}」` : '主题'}（${familyOf(inherited)?.label || inherited}）` },
    ...FAMILIES.map((f) => ({ v: f.face, text: `${f.label}${f.local ? ' · 已导入' : f.bundled ? ' · 内置' : f.office ? '' : '（需安装）'}` })),
    ...(e0.fontFace && !known ? [{ v: e0.fontFace, text: e0.fontFace }] : [])];
  const fam = familyOf(face);
  const ws = fam ? Object.keys(fam.weights).map(Number) : [400, 700];
  const weights = ws.map((w) => ({ v: String(w), text: `${WEIGHT_NAMES[w] || w} ${w}` }));
  const roles = [{ v: '', text: '不指定' }, ...TEXT_ROLES.map((r) => ({ v: r, text: `${ROLE_NAMES[r]}${theme.type?.[r] ? `（${familyOf(theme.type[r].face)?.label || theme.type[r].face} ${theme.type[r].weight || 400}）` : ''}` }))];
  return [
    select('字体角色', roles, () => el().textRole || '', (v) => set({ textRole: v || null, ...(v ? { fontFace: null, fontWeight: null } : {}) })),
    select('字体', faces, () => el().fontFace || '', (v) => set({ fontFace: v || null, fontWeight: null })),
    select('字重', weights, () => { const r = resolveType(el(), theme); return String(cssWeight(r.fontFace || theme.fontFace, r.fontWeight, r.bold)); }, (v) => {
      const w = +v;
      set(w >= 700 && fam?.weights[w] === '' ? { bold: true, fontWeight: null } : w === 700 && !fam ? { bold: true, fontWeight: null } : { bold: false, fontWeight: w === 400 ? null : w });
    }),
  ];
}

// ---------------------------------------------------------------- panels
function emptyNode() {
  const node=h('div', 'insp-empty', '<p>还没有页面。</p><p class="dim">在左侧点"新页面"，或在 Agent 面板里让它从头做一份。</p>');
  node.appendChild(fontLauncher({face:view()?.theme?.fontFace||'Microsoft YaHei'}));
  return node;
}

function chooseTransition(slide,setSlide) {
  const project=S.projectId;
  const {host,close}=openSheet(`<div class="transition-picker"><span class="eyebrow">PowerPoint · ${transitions.length} 项</span>
    <h2>页面切换</h2><p class="dim">选择后应用到当前页，保留自动换片设置。网页预览为近似效果。</p>
    <input type="search" placeholder="搜索名称或方向" autofocus><div class="office-grid"></div>
    <div class="sheet-acts"><button class="btn" data-close>取消</button></div></div>`);
  const field=$('input',host), grid=$('.office-grid',host);
  const refresh=()=>{
    const term=field.value.toLowerCase().trim();
    const items=transitions.filter(t=>(t.name+' '+t.english).toLowerCase().includes(term));
    grid.innerHTML=items.map(t=>`<button aria-pressed="${slide.transition?.kind===t.kind}"><span>${esc(t.name)}</span><small>${esc(t.english)}</small></button>`).join('');
    $$('button',grid).forEach((b,i)=>b.onclick=()=>{
      close();
      if(S.projectId!==project || curSlide()?.id!==slide.id || curSlide().rev!==slide.rev) return toast('页面已变化，请重新选择。');
      const {direction,...timing}=slide.transition||{};
      const preset=items[i];
      const common={'p:fade':'fade','p:push':'push','p:wipe':'wipe','p:cover':'cover','p:pull':'pull','p:cut':'cut','p14:flash':'flash'};
      const dir=({l:'left',r:'right',u:'up',d:'down'})[preset.attrs.dir||'l'];
      const kind=!preset.attrs.thruBlk && dir && common[preset.tag] || preset.kind;
      setSlide({transition:{ ...timing, kind, duration:kind==='cut'?0:Math.max(100, timing.duration||1000),
        ...(['push','wipe','cover','pull'].includes(kind)?{direction:dir}:{}) }});
    });
  };
  field.oninput=refresh;refresh();
}
function slidePanel(slide) {
  const id = slide.id;
  const cur = () => view().slides.find((s) => s.id === id);
  const setSlide = (props) => S.store.commit([{ op: 'set_slide', slide_id: id, props }], 'slide');
  let bgTimer = 0;
  const setBgSoon = (v) => { clearTimeout(bgTimer); bgTimer = setTimeout(() => setSlide({ background: v }), 120); };
  const head = h('header', 'insp-head', `${I.type.slide}<div><b>第 ${slideIndex(id) + 1} 页</b><span class="dim">${cur().elements.length} 个元素</span></div>`);
  const theme = view().theme;
  return [
    head,
    typeSection(theme),
    section('背景', color('颜色', () => { const b = cur()?.background || theme.colors.background; return typeof b === 'string' ? b : b.color || '808080'; }, setBgSoon, {}),
      typeof cur()?.background === 'object' ? h('p', 'insp-tip', '背景是图片（图片或纹理填充）。在这里选颜色会换成纯色背景。') : null,
      row(bgBtn('背景图片…', A.setBackgroundImage), typeof cur()?.background === 'object' ? bgBtn('去掉图片', A.clearBackgroundImage) : h('span')),
    ),
    section('页面切换',
      bgBtn('PowerPoint 切换库 · '+transitions.length+' 项',()=>chooseTransition(cur(),setSlide)),
      select('效果', [...Object.entries({ '': '无', cut: '直接切换', fade: '淡化', flash: '闪光', morph: '平滑', push: '推入', wipe: '擦除', cover: '覆盖', pull: '揭开' }).map(([v,text]) => ({ v, text })),
        ...transitions.filter(t=>t.kind!=='morph'&&t.kind===cur()?.transition?.kind).map(t=>({v:t.kind,text:t.name}))],
        () => cur()?.transition?.kind || '', kind => {
          const prev = cur().transition || {};
          const { direction, ...keep } = prev;
          setSlide({ transition: kind ? { ...keep, kind, duration: kind === 'cut' ? 0 : Math.max(100, prev.duration || 600),
            ...(['push', 'wipe', 'cover', 'pull'].includes(kind) ? { direction: direction || 'left' } : {}) } : null });
        }),
      cur()?.transition?.direction ? select('方向', Object.entries({ left: '向左', right: '向右', up: '向上', down: '向下' }).map(([v,text]) => ({ v,text })),
        () => cur().transition.direction, direction => setSlide({ transition: { ...cur().transition, direction } })) : null,
      cur()?.transition && cur().transition.kind !== 'cut' ? num('时长', () => cur().transition.duration, duration => setSlide({ transition: { ...cur().transition, duration: Math.max(100, Math.min(10000,duration)) } }), { min: 100, step: 50, unit: 'ms' }) : null,
      cur()?.transition ? seg([{ v:'yes',text:'可单击换片' }, { v:'no',text:'仅计时或键盘' }], () => cur().transition.advanceClick === false ? 'no' : 'yes',
        v => setSlide({ transition: { ...cur().transition, advanceClick: v === 'yes' } }), { label:'换片方式' }) : null,
      // 换片方式 → 设置自动换片时间 (needs a transition to carry it)
      cur()?.transition ? num('自动换片', () => (cur().transition.advanceAfter ?? 0) / 1000, (v) => { const { advanceAfter, ...t } = cur().transition; setSlide({ transition: v > 0 ? { ...t, advanceAfter: Math.round(Math.min(600, v) * 1000) } : t }); }, { unit: ' 秒', step: 0.5, min: 0 }) : null),
    h('p', 'insp-tip', `选中元素后可以在这里调整；双击文字直接改；在空白处拖出一个区域，可以只让 Agent 处理那一块。`),
  ];
}

// 字体系统 (APP-020b, task book §7.2): one face + weight per role for the whole deck.
// Elements with a textRole follow it; a font set on an element still wins.
function typeSection(theme) {
  const t = theme.type || {};
  const setType = (type) => S.store.commit([{ op: 'set_deck', props: { theme: { type } } }], 'type system');
  const presetOf = () => TYPE_PRESETS.find((p) => JSON.stringify(p.type) === JSON.stringify(t))?.id || '';
  const presets = [{ v: '', text: Object.keys(t).length ? '自定义' : '未设置（各元素自己定）' }, ...TYPE_PRESETS.map((p) => ({ v: p.id, text: `${p.name} · ${p.note}` }))];
  const kids = [select('搭配', presets, presetOf, (v) => { const p = TYPE_PRESETS.find((x) => x.id === v); if (p) setType(p.type); })];
  kids.unshift(fontLauncher({face:t.heading?.face||theme.fontFace,role:true,apply:(face,role)=>{
    setType({ ...view().theme.type,[role]:{face,weight:400} });
  }}));
  for (const role of TEXT_ROLES) {
    const r = t[role] || {};
    const fam = familyOf(r.face || theme.fontFace);
    const ws = fam ? Object.keys(fam.weights).map(Number) : [400, 700];
    kids.push(row(
      select(ROLE_NAMES[role], FAMILIES.map((f) => ({ v: f.face, text: `${f.label}${f.local ? ' · 已导入' : f.bundled ? ' · 内置' : f.office ? '' : '（需安装）'}` })), () => r.face || theme.fontFace,
        (v) => setType({ ...t, [role]: { face: v, weight: familyOf(v)?.weights[r.weight || 400] !== undefined ? (r.weight || 400) : 400 } })),
      select('字重', ws.map((w) => ({ v: String(w), text: `${WEIGHT_NAMES[w] || w}` })), () => String(r.weight || 400),
        (v) => setType({ ...t, [role]: { face: r.face || theme.fontFace, weight: +v } })),
    ));
  }
  // specimen: the roles set in their own face and weight
  const spec = h('div', 'type-specimen');
  const line = (role, text, size) => { const r = t[role] || {}; const d = h('div'); d.textContent = text; Object.assign(d.style, { fontFamily: fontStack(r.face || theme.fontFace), fontWeight: String(r.weight || 400), fontSize: `${size}px` }); return d; };
  spec.append(line('heading', '深海热泉的生命', 32), line('body', '在没有阳光的海底，细菌靠化学能养活整个群落。', 18), line('numeral', '2 500 m · 400 °C', 26), line('caption', '数据：NOAA 2023 航次', 15));
  kids.push(spec, h('p', 'insp-tip', '设了字体角色的文字跟着这里变；导出 PPTX 时写入对应字体和字重。整份最多用三种字体。'));
  const fonts = h('details', 'typeface-files');
  fonts.append(h('summary', null, '内置字体与 PowerPoint 安装包'));
  fonts.append(h('p','insp-tip','Studio 离线可用，导出会嵌入使用的内置字体。若播放软件替换字形，可点击字体名称下载并安装。'));
  for (const f of FAMILIES.filter(f => f.bundled)) {
    const item = h('div', 'insp-tip');
    const anchor = h('a', 'link', esc(f.label));
    anchor.href = '/studio/typefaces/' + f.file;
    anchor.download = f.file.split('/').pop();
    anchor.title = f.face;
    if (nativeWindow()) anchor.onclick=async ev=>{
      ev.preventDefault();
      try{
        const res=await fetch(anchor.href);
        if(!res.ok)throw Error('字体文件不可用');
        await saveDownload(anchor.download,await res.blob());
      }catch(e){toast(e.message,{kind:'err'});}
    };
    const license = h('a', 'link', 'OFL');
    license.href = '/studio/typefaces/' + f.file.split('/')[0] + '/OFL.txt';
    license.target = '_blank';
    license.rel = 'noopener';
    item.append(anchor, ' · ', license, h('div', 'dim', esc(f.use)));
    fonts.append(item);
  }
  const details=h('details','font-advanced','<summary>标题、正文与数字搭配</summary>');
  const sample=kids.shift();
  details.append(...kids,fonts);
  return section('全稿字体',sample,details);
}

function stylePicker(title, presets, apply, reset) {
  const options = [{v:'',text:'选择样式…'}, ...Object.entries(presets).map(([v,p]) => ({v,text:p.label})), {v:'clear',text:'清除特效'}];
  return select(title, options, () => '', value => {
    if (value === 'clear') reset();
    else if (presets[value]) apply(presets[value].props);
  });
}

function elementPanel(id) {
  const el = () => curSlide()?.elements.find((e) => e.id === id) || {};
  const set = (props) => S.store.stage(id, props, 'inspector');
  const e0 = el();
  const out = [];

  const head = h('header', 'insp-head', `${I.type[e0.type] || ''}`);
  const nameWrap = h('div'); const name = h('input', 'name-input'); name.spellcheck = false;
  name.placeholder = labelOf({ ...e0, name: '' }); live(name, () => el().name || '');
  name.addEventListener('change', () => S.store.commit([{ op: 'update_element', element_id: id, props: { name: name.value.trim() || null } }], 'rename'));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); e.stopPropagation(); });
  // role / group come from the component that built the element; the agent addresses elements by them
  nameWrap.append(name, h('span', 'dim', [typeLabel(e0.type), e0.role && `角色 ${e0.role}`, e0.group && `组件 ${e0.group}`, e0.locked && '已锁定'].filter(Boolean).join(' · ')));
  head.appendChild(nameWrap);
  out.push(head);

  if(e0.scenario){
    const b=h('button','btn sm','编辑参数与试算');
    b.disabled=!!e0.locked;b.onclick=()=>scenarioEditor(el());
    const status=h('p','insp-tip');
    const project=S.projectId;
    let version=-1;
    async function review(){
      if(!status.isConnected || project!==S.projectId)return;
      try{
        const r=await api('/projects/'+encodeURIComponent(project)+'/interaction');
        if(!status.isConnected || project!==S.projectId)return;
        if(r.phase==='ready'&&r.revision===view().revision)
          status.textContent='已比对网页与放映器的 '+r.report.samples+' 组结果，可直接导出交互包。';
        else if(r.phase==='preparing'){
          status.textContent='正在核对网页与 PowerPoint 试算结果…';
          setTimeout(review,1200);
        }else status.textContent=r.message||'放映时可拖动滑块，单击数值可精确输入。';
      }catch{status.textContent='暂时无法确认交互审查状态。'}
    }
    syncers.push(()=>{if(version!==view().revision){version=view().revision;setTimeout(review,450)}});
    out.push(section('交互演示',b,status));
  }

  if(e0.type==='table'){
    const change = props => { if(!el().locked)set(props); };
    const cols = e0.rows[0].map((label,i)=>({v:String(i),text:(i+1)+' · '+label.slice(0,18)}));
    out.push(section('表格',
      select('表格样式',Object.entries(tableStyles).map(([v,text])=>({v,text})),
        ()=>el().tableStyle||'grid',v=>change({tableStyle:v})),
      select('强调列',cols,()=>String(el().emphasisColumn??cols.length-1),v=>change({tableStyle:'comparison',emphasisColumn:Number(v)})),
      color('表格主色',()=>el().headerFill||view().theme.colors.primary,v=>change({headerFill:v})),
      num('字号',()=>el().fontSize||16,v=>change({fontSize:v}),{min:4,max:400})
    ));
  }
  if(e0.type==='chart'){
    const edit=bgBtn('编辑图表与数据',()=>openCharts(el()));
    syncers.push(()=>{edit.disabled=!!el().locked});
    const axis=h('label','ins-chart-height','<span>图表高度</span><output></output><input aria-label="图表高度" type="range" min="60" max="720" step="1">');
    const slider=axis.querySelector('input'),output=axis.querySelector('output');
    slider.oninput=()=>{
      if(el().locked)return;
      const height=Number(slider.value);
      set({h:height});output.textContent=height+' px';
    };
    slider.onchange=()=>S.store.flush();
    syncers.push(()=>{
      slider.disabled=!!el().locked;
      slider.value=el().h;output.textContent=Math.round(el().h)+' px';
    });
    out.push(section('图表',edit,axis,select('视觉主题',styles.map(v=>({v,text:themes[v].name})),()=>el().chartTheme||'',v=>{
      if(!el().locked)changeCharts(v,[el()]);
    }),bgBtn('将此主题应用至全稿图表',async()=>{
      const charts=view().slides.flatMap(s=>s.elements).filter(e=>e.type==='chart'&&!e.locked);
      if(charts.length&&await askStudio('将此主题应用至全稿图表','将统一 '+charts.length+' 个图表的配色和图形样式。自选字体将保留，可撤销。'))changeCharts(el().chartTheme||'consulting',charts);
    })));
  }
  out.push(section('位置和大小',
    row(num('X', () => el().x, (v) => set({ x: Math.round(v) })), num('Y', () => el().y, (v) => set({ y: Math.round(v) }))),
    row(num('宽', () => el().w, (v) => set({ w: Math.max(0, Math.round(v)) }), { min: 0 }), num('高', () => el().h, (v) => set({ h: Math.max(0, Math.round(v)) }), { min: 0 })),
    e0.scenario?null:row(num('旋转', () => el().rot || 0, (v) => set({ rot: v || null }), { unit: '°' }), h('span')),
  ));
  if(e0.scenario)return out;

  const hasText = e0.type === 'text' || (e0.type === 'shape' && (e0.text || e0.runs));
  if (hasText) {
    const theme = view().theme;
    const position=out.pop();
    out.push(section('文字',
      row(num('字号', () => el().fontSize || 18, (v) => set({ fontSize: v }), { min: 4, max: 400 }), num('行距', () => el().lineHeight || 1.25, (v) => set({ lineHeight: v }), { step: 0.05, min: 0.6, max: 4 })),
      num('字间距', () => el().letterSpacing || 0, v => set({letterSpacing:v || null}), {min:-12,max:100,step:.5,unit:'px'}),
      ...fontFields(e0, theme),
      fontLauncher({face:resolveType(e0,theme).fontFace||theme.fontFace,text:e0.text,apply:face=>{
        if(el().locked||!el().id){toast('这个元素被锁定了',{kind:'err'});return}
        const props={fontFace:face,fontWeight:null};
        if(el().runs)props.runs=el().runs.map(({fontFace,fontWeight,...run})=>run);
        S.store.commit([{op:'update_element',element_id:id,props}],'应用字体');
      }}),
      stylePicker('字效', lettering,
        props => set({ ...(e0.titleArt?{titleArt:null}:{}),textFill:null, textOutline:null, ...props }),
        () => set({ ...(e0.titleArt?{titleArt:null}:{}),textFill:null, textOutline:null })),
      row(h('button','btn sm picture-lettering','图片填字…'), h('button','btn sm stripe-lettering','透底横纹')),
      e0.textOutline ? color('字边颜色', () => el().textOutline?.color || 'FFFFFF',
        v => set({textOutline:{...el().textOutline,color:v}})) : null,
      e0.textOutline ? num('字边宽度', () => el().textOutline?.width || 1,
        v => set({textOutline:{...el().textOutline,width:v}}), {min:.1,max:24,step:.1}) : null,
      color('颜色', () => el().color || theme.colors.text, (v) => set({ color: v,
        ...(el().textFill?.type==='stripes'?{textFill:{type:'stripes',color:v}}:{}) })),
      row(
        seg([{ v: true, icon: '<b>B</b>', title: `加粗 ${MOD}+B`, toggle: true, off: false }], () => !!el().bold, (v) => set({ bold: v })),
        seg([{ v: true, icon: '<i>I</i>', title: '斜体', toggle: true, off: false }], () => !!el().italic, (v) => set({ italic: v })),
        seg([{ v: true, icon: '<u>U</u>', title: '下划线', toggle: true, off: false }], () => !!el().underline, (v) => set({ underline: v })),
      ),
      row(
        seg([{ v: 'left', icon: I.textL, title: '左对齐' }, { v: 'center', icon: I.textC, title: '居中' }, { v: 'right', icon: I.textR, title: '右对齐' }], () => el().align || (el().type === 'shape' ? 'center' : 'left'), (v) => set({ align: v })),
        seg([{ v: 'top', icon: I.vTop, title: '顶端' }, { v: 'middle', icon: I.vMid, title: '居中' }, { v: 'bottom', icon: I.vBot, title: '底端' }], () => el().valign || (el().type === 'shape' ? 'middle' : 'top'), (v) => set({ valign: v })),
      ),
      e0.runs ? h('p', 'insp-tip', '这段文字里有单独设置样式的部分，局部样式优先。双击画布上的文字可逐字修改。') : null,
    ));
    out.at(-1).querySelector('.picture-lettering').onclick=()=>A.pictureLettering(id);
    out.at(-1).querySelector('.stripe-lettering').onclick=()=>set({titleArt:null,textOutline:null,
      textFill:{type:'stripes',color:el().color||theme.colors.text}});
    if(e0.type==='text'){
      const title=bgBtn('标题样式与字体',()=>$('[data-ins=cover]').click());
      out.at(-1).querySelector('.font-launcher')?.after(title);
    }
    out.push(position);
  }
  if (e0.type === 'text' || (e0.type === 'shape' && !e0.scenario)) {
    const plain = (f) => typeof f === 'string' && f !== 'slide-bg';
    const kids = [color('填充', () => (plain(el().fill) ? el().fill : undefined), (v) => set({ fill: v }), { allowNone: true })];
    if (e0.fill && !plain(e0.fill)) kids.push(h('p', 'insp-tip', e0.fill === 'slide-bg' ? '填充：幻灯片背景填充（形状里显示页面背景）。选颜色会换成纯色。' : `填充：${e0.fill.type === 'radial' ? '射线' : '线性'}渐变（${e0.fill.stops.length} 个光圈）。选颜色会换成纯色。`));
    if (e0.shadow) kids.push(h('p', 'insp-tip', `阴影：模糊 ${e0.shadow.blur}px，距离 ${e0.shadow.distance}px，不透明 ${Math.round(e0.shadow.opacity * 100)}%，大小 ${Math.round(e0.shadow.size * 100)}%`));
    if (e0.type === 'shape') {
      const clearFx = { depth:null, rot3d:null, shadow:null, opacity:null };
      kids.push(stylePicker('材质', surfaces,
        props => set({ ...clearFx, path:null, radius:null, ...props }),
        () => set({ ...clearFx, fill:view().theme.colors.primary, lineColor:'none' })));
      kids.push(row(num('厚度', () => el().depth || 0, v => set({depth:v || null}), {min:0,max:100}),
        num('透视角', () => el().rot3d?.perspective ?? 45, v => set({rot3d:{...el().rot3d,perspective:v}}),{min:1,max:120})));
      kids.push(row(...['x','y'].map(axis => num(axis === 'x' ? '左右转' : '俯仰', () => el().rot3d?.[axis] || 0,
        v => set({rot3d:{...el().rot3d,[axis]:v}}),{min:-85,max:85,unit:'°'}))));
      kids.push(color('描边', () => el().lineColor, (v) => set({ lineColor: v }), { allowNone: true }));
      kids.push(row(num('描边粗细', () => el().lineWidth ?? 1, (v) => set({ lineWidth: Math.max(0, v) }), { step: 0.5, min: 0 }), num('不透明', () => el().opacity ?? 1, (v) => set({ opacity: v }), { scale: 100, unit: '%', min: 0, max: 100 })));
      if (e0.shape === 'roundRect') kids.push(row(num('圆角', () => el().radius ?? 12, (v) => set({ radius: Math.max(0, Math.round(v)) }), { min: 0 }), h('span')));
    }
    out.push(section('外观', ...kids));
  }
  if (e0.type === 'line') {
    out.push(section('线条',
      color('颜色', () => el().color || view().theme.colors.text, (v) => set({ color: v })),
      row(num('粗细', () => el().width || 2, (v) => set({ width: Math.max(0.25, v) }), { step: 0.5, min: 0.25 }), h('span')),
      seg([{ v: 'solid', text: '实线' }, { v: 'dash', text: '虚线' }, { v: 'dot', text: '点线' }], () => el().dash || 'solid', (v) => set({ dash: v }), { label: '样式' }),
    ));
  }
  const setCrop = (k, v) => {
    const c = { ...(el().crop || {}) };
    const n = Math.max(0, Math.min(0.995, v || 0));
    if (n) c[k] = Math.round(n * 1000) / 1000; else delete c[k];
    if ((c.l || 0) + (c.r || 0) > 0.995 || (c.t || 0) + (c.b || 0) > 0.995) return;
    set({ crop: Object.keys(c).length ? c : null });
  };
  if (e0.type === 'image') {
    const glass = bgBtn('添加毛玻璃窗', () => {
      const photo = el(), slide = curSlide();
      const img = document.querySelector('#stage [data-id="' + CSS.escape(id) + '"] img');
      try {
        const pair = frostedWindow(photo, img?.naturalWidth / img?.naturalHeight, uid('frost'));
        const index = slide.elements.findIndex(e => e.id === id) + 1;
        S.store.commit(pair.map((element,i) => ({op:'add_element',slide_id:slide.id,index:index+i,element})), '添加毛玻璃窗');
        A.select(pair.map(e => e.id));
      } catch (error) { toast(error.message,{kind:'err'}); }
    });
    out.push(section('图片', glass,
      num('虚化半径', () => el().blur ?? 0, v => set({blur:v || null}), {min:0,max:100}),
      seg([{ v: 'cover', text: '填满' }, { v: 'contain', text: '完整显示' }, { v: 'stretch', text: '拉伸' }], () => el().fit || 'contain', (v) => set({ fit: v }), { label: '适配' }),
      num('亮度', () => el().brightness ?? 0, (v) => set({ brightness: v ? Math.max(-1, Math.min(1, v)) : null }), { scale: 100, unit: '%', min: -100, max: 100, step: 5 }),
      num('对比度', () => el().contrast ?? 0, (v) => set({ contrast: v ? Math.max(-1, Math.min(1, v)) : null }), { scale: 100, unit: '%', min: -100, max: 100, step: 5 }),
      num('不透明', () => el().opacity ?? 1, (v) => set({ opacity: v >= 1 ? null : Math.max(0, Math.min(1, v)) }), { scale: 100, unit: '%', min: 0, max: 100, step: 5 }),
      seg([{ v: 'none', text: '原色' }, { v: 'gray', text: '灰度' }, { v: 'duo', text: '双色' }], () => (el().duotone ? 'duo' : el().grayscale ? 'gray' : 'none'),
        (v) => set(v === 'gray' ? { grayscale: true, duotone: null } : v === 'duo' ? { grayscale: null, duotone: el().duotone || [(view()?.theme?.colors?.text || '1F2328').replace('#', ''), (view()?.theme?.colors?.accent || 'E07A1F').replace('#', '')] } : { grayscale: null, duotone: null }), { label: '颜色' }),
      e0.duotone ? row(color('暗部', () => el().duotone?.[0], (v) => set({ duotone: [v, el().duotone?.[1] || 'FFFFFF'] })), color('亮部', () => el().duotone?.[1], (v) => set({ duotone: [el().duotone?.[0] || '000000', v] }))) : null,
      seg([{ v: '', text: '无' }, { v: 'FFFFFF', text: '白色' }, { v: '000000', text: '黑色' }], () => el().transparentColor || '', (v) => set({ transparentColor: v || null }), { label: '透明色' }),
      row(...['flipH','flipV'].map((k,i) => bgBtn(i ? '上下翻转' : '左右翻转', () => set({ [k]: !el()[k] })))),
      row(num('裁左', () => el().crop?.l ?? 0, (v) => setCrop('l', v), { scale: 100, unit: '%', min: 0, max: 99.5, step: 1 }), num('裁右', () => el().crop?.r ?? 0, (v) => setCrop('r', v), { scale: 100, unit: '%', min: 0, max: 99.5, step: 1 })),
      row(num('裁上', () => el().crop?.t ?? 0, (v) => setCrop('t', v), { scale: 100, unit: '%', min: 0, max: 99.5, step: 1 }), num('裁下', () => el().crop?.b ?? 0, (v) => setCrop('b', v), { scale: 100, unit: '%', min: 0, max: 99.5, step: 1 })),
      h('p', 'insp-tip', '这些调整在 PowerPoint 里同样生效（图片校正、颜色、裁剪），可以继续修改。透明色只去掉一种纯色，复杂背景的抠图需要专门的抠图工具。'),
      row(h('button', 'btn sm img-replace', '替换图片…'), h('button', 'btn sm img-find', '找图替换…'))));
    out[out.length - 1].querySelector('.img-replace').addEventListener('click', () => A.replaceImage(id));
    out[out.length - 1].querySelector('.img-find').addEventListener('click', () => A.findImage({ replace: id }));
  }
  if (e0.type === 'video') {
    // 插入 → 视频: plays by itself with the slide (开始: 自动)
    const videoButton = (label, cls, onClick) => {
      const b = h('button', 'btn sm ' + cls, label);
      b.onclick = onClick;
      return b;
    };
    const controls = section('视频',
      row(videoButton('替换视频…', 'video-replace', () => A.insertVideo({replace:id})),
        videoButton('选择封面…', 'video-poster', () => A.insertVideo({replace:id, poster:true}))),
      videoButton('铺满并置底', 'video-back', () => A.videoToBack(id)),
      h('p', 'insp-tip', '推荐 MP4（H.264 / AAC），上限 200 MB。播放依赖浏览器和 Office 解码器。网页按适配选项显示，PowerPoint 按对象框播放，建议使用同宽高比素材。'),
      seg([{ v: 'cover', text: '填满' }, { v: 'contain', text: '完整显示' }], () => el().fit || 'cover', (v) => set({ fit: v }), { label: '适配' }),
      seg([{ v: 'loop', text: '循环播放' }, { v: 'once', text: '播放一次' }], () => (el().loop ? 'loop' : 'once'), (v) => set({ loop: v === 'loop' ? true : null }), { label: '播放' }),
      seg([{ v: 'mute', text: '静音' }, { v: 'sound', text: '有声' }], () => (el().muted === false ? 'sound' : 'mute'), (v) => set({ muted: v === 'sound' ? false : null }), { label: '声音' }));
    controls.classList.add('video-controls');
    out.push(controls);
  }
  // 三维旋转 + 透视: X 旋转 turns left / right, Y 旋转 tilts; 0 / 0 removes it
  const r3 = () => el().rot3d || {};
  const set3d = (patch) => { const n = { ...r3(), ...patch }; set({ rot3d: n.x || n.y ? n : null }); };
  out.push(section('三维旋转', row(num('X 旋转', () => r3().x || 0, (v) => set3d({ x: Math.max(-360, Math.min(360, v)) }), { unit: '°', step: 5 }),
    num('Y 旋转', () => r3().y || 0, (v) => set3d({ y: Math.max(-360, Math.min(360, v)) }), { unit: '°', step: 5 }))));

  // 动作 → 超链接到幻灯片: clicking the element while presenting jumps to that slide
  const slideOpts = [{ v: '', text: '无（单击翻到下一步）' }, ...(view()?.slides || []).map((sl, i) => ({ v: sl.id, text: `第 ${i + 1} 页${sl.title ? `：${sl.title}` : ''}` }))];
  out.push(section('单击跳转', select('放映时单击', slideOpts, () => el().link?.slide || '', (v) => set({ link: v ? { slide: v, ...(el().link?.on === 'hover' ? { on: 'hover' } : {}) } : null })),
    el().link ? seg([{ v: 'click', text: '单击鼠标' }, { v: 'hover', text: '鼠标悬停' }], () => el().link?.on || 'click', (v) => set({ link: { slide: el().link.slide, ...(v === 'hover' ? { on: 'hover' } : {}) } }), { label: '触发' }) : null));

  const effects = [{ v: '', text: '无' }, { v: 'fade', text: '淡入' }, { v: 'rise', text: '浮入' }, { v: 'drift', text: '滑入（方向 / 距离）' }, { v: 'settle', text: '落定（微缩放）' }, { v: 'fly-up', text: '向上飞入' }, { v:'fly-down',text:'向下飞入' }, { v:'fly-left',text:'向左飞入' }, { v:'fly-right',text:'向右飞入' },
    { v:'blink', text:'强调 · 闪烁' }, { v:'drift-out',text:'滑出并淡化' },
    ...['right','left','up','down'].map((v,i) => ({ v:'wipe-' + v + '-out', text:'退出 · 向' + '右左上下'[i] + '擦除' })), { v: 'wipe-right', text: '向右擦除' }, { v: 'wipe-left', text: '向左擦除' }, { v: 'wipe-up', text: '向上擦除' }, { v: 'wipe-down', text: '向下擦除' }, { v: 'zoom', text: '放大' }, { v: 'scale', text: '强调：放大/缩小' }, { v: 'spin', text: '强调：陀螺旋' }, { v: 'fade-out', text: '退出：淡化' }, { v: 'split-out', text: '退出：劈裂（中央向左右展开）' }, { v: 'move', text: '路径：直线移动' }];
  // Motion list (APP-019/022c): an element can carry several motions (entrance, emphasis,
  // path, exit). Pick one to edit; add or delete motions. Each change is one undoable edit.
  for (const mo of (e0.motion ? [e0.motion].flat() : [])) {
    const spec=officeByKey.get(mo.effect);
    if (spec && !effects.some(f=>f.v===mo.effect)) effects.push({v:mo.effect,text:officeCategories[spec.kind]+' · '+spec.name});
  }
  const names = Object.fromEntries(effects.map((e) => [e.v, e.text]));
  const list = () => (!el().motion ? [] : Array.isArray(el().motion) ? el().motion : [el().motion]);
  const store = (arr) => set({ motion: !arr.length ? null : arr.length === 1 ? arr[0] : arr });
  const idx = Math.min(motionPick.get(e0.id) ?? 0, Math.max(0, list().length - 1));
  const m = () => list()[idx] || null;
  const setM = (patch) => {
    const arr = list().slice();
    if (patch === null) { arr.splice(idx, 1); motionPick.set(e0.id, Math.max(0, idx - 1)); return store(arr); }
    const cur = arr[idx] || null;
    const next = { trigger: 'after', duration: 500, delay: 0, ...(cur || {}), ...patch };
    if (next.effect !== cur?.effect) delete next.native;
    if (next.trigger !== 'with') delete next.fromStart;
    if (next.effect !== 'drift') delete next.fullFade;
    if (next.effect !== 'move') delete next.path;
    if (next.effect === 'drift' || next.effect === 'drift-out') {
      // entering drift: default direction / distance, and the distance's default duration
      if (cur?.effect !== next.effect) { next.direction = patch.direction || 'up'; next.distance = patch.distance || 'short'; }
      if (patch.distance !== undefined || cur?.effect !== next.effect) next.duration = driftDuration(driftPx(next));
    } else if (next.effect === 'move') {
      if (cur?.effect !== 'move') { next.direction = patch.direction || 'right'; next.distance = patch.distance || 'long'; next.duration = 1000; }
    } else { delete next.direction; delete next.distance; delete next.path; }
    if (next.effect !== 'scale') delete next.scale; else if (next.scale === undefined) next.scale = 1.5;
    if (next.effect !== 'spin') delete next.angle; else if (next.angle === undefined) next.angle = 360;
    if (!['move', 'scale', 'spin'].includes(next.effect)) {
      if (!next.effect.startsWith('fly-') && !next.effect.startsWith('drift')) delete next.ease;
      if (next.effect !== 'blink' && !officeByKey.has(next.effect)) delete next.repeat;
      if (!officeByKey.has(next.effect)) delete next.autoReverse;
    }
    if (next.wholeGroup && !officeByKey.has(next.effect) && !['move','fade','fade-out','blink','drift','drift-out'].includes(next.effect) && !next.effect.startsWith('fly-')) delete next.wholeGroup;
    if (arr.length) arr[idx] = next; else arr.push(next);
    store(arr);
  };
  const ml = list();
  const cur0 = ml[idx] || null;
  const trigName = { after: '上一项后', with: '同时', click: '单击' };
  const motionKids = [bgBtn('PowerPoint 原生动画库…',()=>openOfficeLibrary(e0.id))];
  if (officeByKey.has(cur0?.effect)) motionKids.push(h('p','insp-tip','网页显示示意效果，准确播放请导出 PowerPoint 放映文件。'));
  if (ml.length > 1) {
    const chips = h('div', 'motion-list');
    ml.forEach((x, i) => {
      const b = h('button', `motion-chip${i === idx ? ' on' : ''}`, `${i + 1}. ${esc(names[x.effect] || x.effect)}<small>${esc(trigName[x.trigger || 'after'])}</small>`);
      b.type = 'button';
      b.addEventListener('click', () => { motionPick.set(e0.id, i); structKey = ''; invalidate('panel'); });
      chips.appendChild(b);
    });
    motionKids.push(chips);
  }
  motionKids.push(select(ml.length > 1 ? `第 ${idx + 1} 个动画` : '动画', effects, () => m()?.effect || '', (v) => setM(v ? { effect: v } : null)));
  if (cur0?.effect === 'scale') motionKids.push(row(num('倍数', () => m()?.scale ?? 1.5, (v) => setM({ scale: Math.min(20, Math.max(0.05, v)) }), { step: 0.1, min: 0.05, max: 20 }), h('span')));
  if (cur0?.effect === 'spin') motionKids.push(row(num('角度', () => m()?.angle ?? 360, (v) => setM({ angle: v || 360 }), { step: 15, unit: '°' }), h('span')));
  if (cur0?.effect === 'move' && cur0.path) motionKids.push(h('p', 'insp-tip', '沿自定义曲线路径移动（由 Agent 设置；PPTX 导出为原生自定义路径）。'));
  else if (cur0?.effect === 'move') {
    motionKids.push(seg([{ v: 'up', text: '↑ 上' }, { v: 'down', text: '↓ 下' }, { v: 'left', text: '← 左' }, { v: 'right', text: '→ 右' }], () => m()?.direction || 'right', (v) => setM({ direction: v }), { label: '方向' }));
    motionKids.push(row(num('距离', () => (typeof m()?.distance === 'number' ? m().distance : 320), (v) => setM({ distance: Math.round(Math.min(1600, Math.max(8, v))) }), { step: 8, unit: 'px', min: 8, max: 1600 }), h('span')));
  }
  if (cur0?.wholeGroup) motionKids.push(h('p', 'insp-tip', '组合动画 · 同组对象一起播放'));
  if (cur0?.fromStart) motionKids.push(h('p', 'insp-tip', '延迟从本次单击组的起点计算'));
  if (cur0?.effect === 'drift') motionKids.push(seg([{ v:'early',text:'提前淡入' }, { v:'full',text:'全程淡入' }], () => m().fullFade ? 'full' : 'early', v => setM({ fullFade:v === 'full' }), { label:'淡入时长' }));
  if (['move', 'scale', 'spin', 'drift','drift-out'].includes(cur0?.effect) || cur0?.effect.startsWith('fly-')) {
    motionKids.push(seg([{ v: 'decel', text: '减速' }, { v: 'linear', text: '匀速' }, { v: 'smooth', text: '平滑起止' }], () => m()?.ease || (m()?.effect === 'spin' ? 'linear' : 'decel'), (v) => setM({ ease: v }), { label: '速度' }));
  }
  if (['move', 'scale', 'spin','blink'].includes(cur0?.effect) || officeByKey.has(cur0?.effect)) {
    // 计时 → 重复 / 效果选项 → 自动翻转 (T033: 陀螺旋 20 s 直到幻灯片末尾; 放大 90 % 自动翻转)
    motionKids.push(seg([{ v: '1', text: '一次' }, { v: '2', text: '2 次' }, { v: '3', text: '3 次' }, { v: 'loop', text: '直到本页结束' }], () => String(m()?.repeat ?? 1), (v) => setM({ repeat: v === '1' ? undefined : v === 'loop' ? 'loop' : Number(v) }), { label: '重复' }));
    if (cur0.effect !== 'blink') motionKids.push(seg([{ v: 'off', text: '不翻转' }, { v: 'on', text: '自动翻转' }], () => (m()?.autoReverse ? 'on' : 'off'), (v) => setM({ autoReverse: v === 'on' ? true : undefined }), { label: '往返' }));
  }
  if (cur0) {
    if (cur0.effect === 'drift' || cur0.effect === 'drift-out') {
      motionKids.push(seg([{ v: 'up', text: '↑ 上' }, { v: 'down', text: '↓ 下' }, { v: 'left', text: '← 左' }, { v: 'right', text: '→ 右' }], () => m()?.direction || 'up', (v) => setM({ direction: v }), { label: '方向' }));
      motionKids.push(seg([{v:'up-left',text:'↖ 左上'},{v:'up-right',text:'↗ 右上'},{v:'down-left',text:'↙ 左下'},{v:'down-right',text:'↘ 右下'}],()=>m()?.direction,v=>setM({direction:v}),{label:'斜向'}));
      const distLabel = () => { const d = m()?.distance; return typeof d === 'number' ? 'custom' : (d || 'short'); };
      motionKids.push(seg([{ v: 'short', text: '短' }, { v: 'medium', text: '中' }, { v: 'long', text: '长' }, { v: 'custom', text: '自定义' }], distLabel, (v) => setM({ distance: v === 'custom' ? driftPx(m() || {}) : v }), { label: '距离' }));
      if (typeof cur0.distance === 'number') motionKids.push(row(num('位移', () => (typeof m()?.distance === 'number' ? m().distance : driftPx(m() || {})), (v) => setM({ distance: Math.round(Math.min(640, Math.max(8, v))) }), { step: 8, unit: 'px', min: 8, max: 640 }), h('span')));
      motionKids.push(h('p', 'insp-tip', '方向是元素移动的方向：“上”= 从下方滑上来落位。短 24 px，中 72 px，长 = 页面该方向的 1/4。改距离会重设默认时长。'));
    }
    if (!cur0.wholeGroup && e0.text) {
      const parts=e0.text.split('\n');
      motionKids.push(select('作用段落',[{v:'',text:'整个对象'}, ...parts.map((t,i)=>({v:String(i),text:`第 ${i+1} 段 · ${t.slice(0,20)}`}))],
        ()=>m().paragraph===undefined?'':String(m().paragraph),v=>setM({paragraph:v===''?undefined:Number(v),textOnly:undefined})));
    }
    motionKids.push(select('单击触发',[{v:'',text:'按页面顺序'}, ...curSlide().elements.filter(e=>e.id!==e0.id).map(e=>({v:e.id,text:e.name || labelOf(e)}))],
      ()=>m().clickTarget||'',v=>setM({clickTarget:v||undefined,trigger:'click'})));
    motionKids.push(seg([{ v: 'after', text: '上一项后' }, { v: 'with', text: '同时' }, { v: 'click', text: '单击时' }], () => m()?.trigger || 'after', (v) => setM({ trigger: v }), { label: '开始' }));
    motionKids.push(row(num('时长', () => m()?.duration ?? 500, (v) => setM({ duration: Math.round(Math.min(60000, Math.max(100, v))) }), { step: 50, unit: 'ms', min: 100, max: 60000 }), num('延迟', () => m()?.delay ?? 0, (v) => setM({ delay: Math.round(Math.min(MAX_DELAY, Math.max(0, v))) }), { step: 50, unit: 'ms', min: 0, max: 10000 })));
  }
  const acts = h('div', 'motion-acts');
  if (ml.length && ml.length < MAX_MOTIONS) {
    const add = h('button', 'btn sm', '添加动画');
    add.type = 'button';
    add.addEventListener('click', () => { const arr = list().slice(); arr.push({ effect: 'fade', trigger: 'after', duration: 500, delay: 0 }); motionPick.set(e0.id, arr.length - 1); store(arr); });
    acts.appendChild(add);
  }
  if (ml.length) {
    const del = h('button', 'btn sm', ml.length > 1 ? '删除这个动画' : '删除动画');
    del.type = 'button';
    del.addEventListener('click', () => setM(null));
    acts.appendChild(del);
  }
  if (acts.children.length) motionKids.push(acts);
  // Depth layer: what the multi-layer motion checks and the Motion Plan talk about.
  motionKids.push(select('图层', [{ v: '', text: '自动判断' }, { v: 'background', text: '背景' }, { v: 'structure', text: '结构' }, { v: 'subject', text: '主体' }, { v: 'foreground', text: '前景装饰' }, { v: 'emphasis', text: '强调' }], () => el().layer || '', (v) => set({ layer: v || null })));
  if (ml.length) motionKids.push(h('p', 'insp-tip', '网页演示和导出的 PPTX 用同一份动画数据；这些效果导出为 PowerPoint 原生动画，可在 PowerPoint 里继续编辑。'));
  out.push(section('动画', ...motionKids));

  const lockBtn = iconBtn(I.lock, `锁定：Agent 不会改它（${MOD}+L）`, A.toggleLock);
  syncers.push(() => { lockBtn.classList.toggle('on', !!el().locked); lockBtn.innerHTML = el().locked ? I.lock : I.unlock; });
  out.push(section('排列', h('div', 'btn-row'),
  ));
  const br = out[out.length - 1].querySelector('.btn-row');
  br.append(
    iconBtn(I.front, '置于顶层', () => A.setZ('front')), iconBtn(I.up, '上移一层', () => A.setZ('forward')),
    iconBtn(I.down, '下移一层', () => A.setZ('backward')), iconBtn(I.back, '置于底层', () => A.setZ('back')),
    h('span', 'grow'), lockBtn, iconBtn(I.trash, '删除', A.deleteSelection, { danger: true }),
  );
  return out;
}

function multiPanel(n) {
  const head = h('header', 'insp-head', `${I.type.shape}<div><b>已选 ${n} 个元素</b><span class="dim">按住 Shift 点击可增减</span></div>`);
  const al = h('div', 'btn-row');
  al.append(
    iconBtn(I.alignL, '左对齐', () => A.align('left')), iconBtn(I.alignC, '水平居中', () => A.align('center')), iconBtn(I.alignR, '右对齐', () => A.align('right')),
    h('span', 'gap'),
    iconBtn(I.alignT, '顶端对齐', () => A.align('top')), iconBtn(I.alignM, '垂直居中', () => A.align('middle')), iconBtn(I.alignB, '底端对齐', () => A.align('bottom')),
  );
  const dist = h('div', 'btn-row');
  const dh = iconBtn(I.distH, '水平等距', () => A.distribute('h')), dv = iconBtn(I.distV, '垂直等距', () => A.distribute('v'));
  dh.disabled = dv.disabled = n < 3; dist.append(dh, dv);
  const ar = h('div', 'btn-row');
  ar.append(iconBtn(I.front, '置于顶层', () => A.setZ('front')), iconBtn(I.back, '置于底层', () => A.setZ('back')), h('span', 'grow'), iconBtn(I.lock, '锁定 / 解锁', A.toggleLock), iconBtn(I.trash, '删除', A.deleteSelection, { danger: true }));
  return [head, section('对齐', al), section('分布', dist, n < 3 ? h('p', 'insp-tip', '选中 3 个或更多元素才能等距分布。') : null), section('排列', ar)];
}
