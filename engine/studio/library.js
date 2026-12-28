// Art direction and motion are independent. Study slides are read-only and play
// in the real presenter. Only an explicit "insert" copies artwork to the deck.
import { S, $, $$, TOKEN, api, esc, view, toast, openSheet, reduceMotion, uid, slideIndex } from './core.js';
import {presentInPlace} from './window.js';
import { selectStudy, scopeCaption } from './story.js';
import { staticView } from './static-parts/panel.js';
import { gotoSlide } from './actions.js';
import { translate } from './locale.js';
import { renderSlide } from './render.js';
import { familyOf } from './fonts.js';
import { competitionStudy } from './competition-pages.js';
import { directionOrder, directionPages } from './direction-pages.js';

const categories = [
  ['all', '全部'], ['new', '新作试映'], ['motion', '开场与收尾'], ['transition', '平滑转场'],
  ['effect', '光影与材质'], ['layout', '构图与排版'], ['interaction', '交互导航'],
];
// Cover, hover and detail use the very same study. These are study IDs,
// not tutorial numbers: T009 and T011 both have multiple interpretations.
const addedStudies=['t124-dawn','t124','t117','t118','t119','t120','t121','t122','t123'];
const premieres=['t101','t102','t116','t023','t013','t105','t109','t107','t111','t104','t108','t106','t103','t112','t113','t114','t115','t110'];
const featuredStudies = [
  't011-ridge','t027','t026','t009-tide','t010','t014','t016',
  't028','t035','t038','t039','t040','t041',...addedStudies,
];
const cityScenes = [
  {page:1,label:'双城舞台 · 放平'},
  {page:2,label:'双城舞台 · 日落'},
  {page:3,label:'双城舞台 · 入夜'},
];
const typeOnly = new Set(['layout.expressive-title', 'layout.text-as-subject', 'layout.type-pairing']);
const captions = [
  '', '旋转开孔', '切分圆环', '错落光窗', '圆环变焦', '菱形玻璃窗', '玻璃视差', '毛玻璃卡片', '标签展开',
  '进度开场', '指针转盘', '开窗慢移', '折纸聚合', '抽拉导航', '像素照片墙', '双层视差', '路径光点',
  '齿轮镂空', '环形时间轴', '花环景深', '多层剪影', '反向旋转', '缩略图导航', '圆周目录', '波浪光窗',
  '滚动数字', '六面转盘', '视频画中画', '分段圆环', '字形镂空', '手机穿屏', '', '叠放切换', '动态遮罩',
  '聚光灯', '点击缩放', '卷轴展开', '扇形转场', '斜势标题', '虚实叠字', '中西文搭配', '透视立起', '视频题字',
];
const uses = { cards: '卡片', chapter: '章节', closing: '结尾', comparison: '对比', content: '正文', cover: '封面',
  data: '数据', ending: '结尾', gallery: '画廊', 'image-text': '图文', list: '列表', overview: '总览',
  process: '流程', profile: '人物', summary: '总结', timeline: '时间轴', toc: '目录' };
const title = r => r.title.split('（')[0];
// A study can adapt a tutorial without changing what the original lesson taught.
const studyNotes = {
  t008:['名录展开','逐项展开名录，标题和右侧插图同步变化。适合独立条目。要按行程推进，可用旅途站点。'],
  t013:['抽屉票签','编号票签从实景边缘抽出，上一站收回。四站各有时间和拍摄任务，进度线随选站前进或退回。'],
  t023:['圆周目录','点选花朵周围的编号，当前步骤转到左侧。依次试试选花、修枝、定高、搭配和入瓶。'],
  't011-ridge': ['山景开窗', '固定四扇错落的长窗，云海在窗后横移。让底色承接照片里的晨光，用远山和飞鸟衬托题字。'],
  t027: ['视频画中画', '两层视频同步播放，主画面占画布宽度的八成。压暗外围，只用取景线和小刻度点明边界。'],
  t026: ['立体转盘', '六张照片依次转到正面。正面大图平视，两侧逐层缩小和后退，背景随主图换色。'],
  't009-tide': ['潮位进度', '把读数叠在海面实景上，转动表针切换潮汐阶段。进度点和亮线同步到达对应刻度。'],
  t010: ['指针转盘', '指针对准哪一站，就放大那张圆图，右侧同步切换风景与地名。'],
  t016: ['徒步时间轴', '两名背包客沿山路一前一后迈步，每走到一个路标，再亮起对应的时刻和地点。'],
  t028: ['环形目录', '从右侧选章节或点对应的扇形照片。圆环转向当前章节，背景随目的地切换，点目录返回。'],
  t035: ['点击缩放', '五张圆角照片由中间向两侧错落展开。单击照片放大，再点画面返回总览。'],
  t038: ['斜势标题', '用跑者剪影确定方向，让斜体标题与速度线顺着同一角度延伸，给人物留出空间。'],
  t039: ['虚实叠字', '用实字读出标题，放大的轮廓字与耳机、声波形成呼应。'],
  t040: ['中西文搭配', '让窄体数字和中文书名体形成主次，用旅行照片和纸质相框表现手记的质感。'],
  t041: ['透视立起', '先把两张城市照片随舞台放平，再依次立起放大。背景灯光从日落暖色转至午夜冷色。'],
};
const coverUrl = src => `/api/showcase/${encodeURIComponent(src)}?token=${encodeURIComponent(TOKEN)}`;
const playUrl = (r, study, manual = false, scene) => {
  if (!study && !r.preview) return '';
  const { project, slide, to } = r.preview || {};
  const params = study ? { study: study.id, to: study.count } : { project, slide, to };
  if (scene) params.scene = scene.page;
  if (!manual) params.preview = '1';
  return '/present?' + new URLSearchParams(params);
};
const featuredIndex = r => featuredStudies.findIndex(id=>r.studies.some(s=>s.id===id));
const rank = r => {
  const i = featuredIndex(r);
  if(i>=0)return i;
  return (r.studies.length ? 1000 : 2000) + Number(r.tutorials[0]?.slice(1));
};
const current = () => view()?.theme || {};
const icon = (path) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

const glyph = {
  play: 'M7 4l12 8-12 8z', pause:'M8 5v14M16 5v14',
  restart:'M3 11a9 9 0 1 1 2 7M3 4v7h7', expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  exit: 'M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5',
  prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', external:'M13 4h7v7m0-7L9 15m0-10H4v15h15v-5',
};
const tool = (key, label, symbol = key) => `<button type="button" class="lib-icon" data-${key} aria-label="${label}" title="${label}">${icon(glyph[symbol])}</button>`;
const transport = `<div class="lib-transport" hidden>
  ${tool('toggle', '暂停', 'pause')}${tool('restart','从头播放')}
  <span class="lib-time"></span>
  <div class="lib-track">
    <input type="range" min="0" value="0" step="10" aria-label="预览进度">
    <span class="lib-marks" aria-hidden="true"></span><span class="lib-tip" aria-hidden="true" hidden></span>
  </div>
  <span class="lib-pages"></span>
  <select aria-label="播放速度" title="播放速度">${[0.5,0.75,1,1.25,1.5,2].map(rate =>
    `<option value="${rate}">${rate}×</option>`).join('')}</select>
  ${tool('expand','全屏预览')}${tool('big', '单独放映', 'external')}
</div>`;
const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');

function bindPlayer(viewer, player, playback) {
  const bar = $('.lib-transport', viewer), timeline = $('input', bar), time = $('.lib-time', bar);
  const toggle = $('[data-toggle]', bar), restart = $('[data-restart]', bar), pages = $('.lib-pages', bar);
  const track = $('.lib-track', bar), speed = $('select', bar), tip = $('.lib-tip', bar);
  const { duration, manual, still, count } = player.state();
  toggle.hidden = restart.hidden = track.hidden = speed.hidden = still || manual;
  timeline.max = duration;
  bar.hidden = false;
  pages.hidden = count < 2;
  if (manual) {
    time.textContent = '点击画面中的选项试用';
    pages.innerHTML = Array.from({length:count}, (_, i) =>
      `<button data-page="${i}" aria-label="第 ${i+1} 页">${i+1}</button>`).join('');
    pages.onclick = e => {
      const button = e.target.closest('button');
      if (button) player.jump(+button.dataset.page + player.first);
    };
  } else if (still) time.textContent = '静态排版';
  else {
    speed.value = String(playback.rate);
    player.setRate(playback.rate);
    speed.onchange = () => {
      playback.rate = Number(speed.value);
      player.setRate(playback.rate);
      viewer.focus({ preventScroll:true });
    };
    const screen = $('.lib-art', viewer);
    screen.classList.add('can-play');
    screen.onclick = () => { player.toggle(); viewer.focus({ preventScroll:true }); };
    screen.ondblclick = () => $('[data-expand]', bar).click();
    $('.lib-marks', track).innerHTML = player.pageStarts.slice(1).map(ms =>
      `<i style="left:${ms / duration * 100}%"></i>`).join('');
    timeline.onpointermove = e => {
      const rect = timeline.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const ms = duration * x / rect.width;
      const page = player.pageStarts.filter(start => start <= ms).length;
      tip.textContent = (count > 1 ? `第 ${page} 页 · ` : '') + clock(ms);
      tip.style.left = `clamp(52px, ${x}px, 100% - 52px)`;
      tip.hidden = false;
    };
    timeline.onpointerleave = () => { tip.hidden = true; };
  }
  let wasPaused;
  function update() {
    if (!bar.isConnected) return;
    const { elapsed, paused, page } = player.state();
    if (!manual && !still) {
      if (paused !== wasPaused) {
        wasPaused = paused;
        toggle.innerHTML = icon(paused ? glyph.play : glyph.pause);
        toggle.title = paused ? '继续播放' : '暂停';
        toggle.setAttribute('aria-label', toggle.title);
      }
      timeline.value = elapsed;
      timeline.style.setProperty('--progress', elapsed / duration * 100 + '%');
      time.textContent = clock(elapsed) + ' / ' + clock(duration);
      timeline.setAttribute('aria-valuetext', time.textContent);
    }
    if (pages.dataset.page !== String(page)) {
      pages.dataset.page = page;
      if (manual) $$('button', pages).forEach((btn, i) => btn.setAttribute('aria-pressed', String(i + 1 === page)));
      else pages.textContent = page + ' / ' + count + ' 页';
    }
    setTimeout(update, paused || manual || still ? 150 : 45);
  }
  toggle.onclick = player.toggle;
  restart.onclick = () => { player.seek(0); if (player.state().paused) player.toggle(); };
  let resume = false;
  timeline.onpointerdown = () => {
    resume = !player.state().paused;
    if (resume) player.toggle();
  };
  timeline.oninput = () => player.seek(+timeline.value);
  timeline.onpointerup = timeline.onpointercancel = timeline.onblur = e => {
    if (resume && player.state().paused) player.toggle();
    resume = false;
    if (e.type === 'pointerup') viewer.focus({ preventScroll:true });
  };
  update();
}

function frame(box, url, { manual = false, viewer, playback } = {}) {
  const f = document.createElement('iframe');
  f.title = manual ? '交互演示' : '动画预览';
  if (!manual) { f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); }
  const params = new URL(url, location.href);
  params.searchParams.set('library','1');
  if (manual) params.searchParams.set('manual','1');
  f.style.opacity = '0';
  f.src = params.href;
  box.append(f);
  const start = performance.now();
  const check = () => {
    if (!f.isConnected) return;
    const player = f.contentWindow?.libraryPlayer;
    const stage = f.contentDocument?.querySelector('#stage .zp-stage');
    const assets = stage && [...stage.querySelectorAll('img, video')];
    const loaded = assets?.every(el => el.tagName === 'IMG' ? el.naturalWidth : el.readyState >= 2);
    const delay = performance.now() - start;
    if (player && loaded) {
      const part=Number(params.searchParams.get('scene'));
      if (part>0 && player.sceneTime!=null) player.seek(player.sceneTime);
      else if (delay > 220) player.seek(0);
      f.style.opacity = '1';
      box.classList.remove('loading');
      if (viewer) bindPlayer(viewer, player, playback);
      else if (!player.state().still) {
        const progress = document.createElement('span');
        progress.className = 'lib-sweep';
        box.append(progress);
        const tick = () => {
          if (!f.isConnected) { progress.remove(); return; }
          const state = player.state();
          progress.style.transform = 'scaleX(' + state.elapsed / state.duration + ')';
          setTimeout(tick, 60);
        };
        tick();
      }
      return;
    }
    if (delay > 6000 || assets?.some(el => el.error || (el.complete && !el.naturalWidth))) {
      f.remove();
      box.classList.remove('loading');
      if (viewer) {
        const retry = document.createElement('button');
        retry.className = 'btn lib-retry';
        retry.textContent = '预览加载失败，点击重试';
        retry.onclick = () => { retry.remove(); frame(box, url, { manual, viewer, playback }); };
        box.append(retry);
      }
      return;
    }
    if (delay > 250) box.classList.add('loading');
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
  return f;
}

async function insertPage(page, button, close) {
  const project = S.projectId, store = S.store, after = S.slideId;
  const slide = uid('s'), elements = structuredClone(page.elements);
  const imported = new Map();
  button.disabled = true;
  try {
    for (const el of elements) {
      if (el.type !== 'image') continue;
      if(imported.has(el.src)){el.src=imported.get(el.src);continue;}
      const data = await api('/showcase/' + el.src);
      if (!button.isConnected || button.closest('[hidden]') || S.store !== store) return;
      const saved = await api(`/projects/${project}/assets?name=${el.src}`, {
        method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: data,
      });
      imported.set(el.src,saved.src);
      el.src = saved.src;
    }
    if (!button.isConnected || S.store !== store || S.slideId !== after) return;
    store.commit([
      { op: 'add_slide', slide_id: slide, index: slideIndex() + 1, title: page.title, background: page.background },
      ...elements.map(el => ({ op: 'add_element', slide_id: slide, element: { ...el, id: slide + '_' + el.id, ...(el.group?{group:slide+'_'+el.group}:{}) } })),
    ], '插入示例页 · ' + page.title);
    gotoSlide(slide);
    close();
  } catch (e) { toast('插入失败，' + e.message, { kind: 'err' }); }
  finally { button.disabled = false; }
}

const favKey='zuvo.library.favorites';
const favoriteIcon=icon('M12 3l2.77 5.6L21 9.5l-4.5 4.4 1.06 6.2L12 17.2l-5.56 2.9 1.06-6.2L3 9.5l6.23-.9Z');
function favorites(){
  try{return new Set(JSON.parse(localStorage.getItem(favKey)||'[]'))}catch{return new Set()}
}

export function togglePitchMode() {
  if (!S.store) return;
  const enabled = !current().competition;
  S.store.commit([{op:'set_deck', props:{theme:{competition:enabled || null}}}],
    enabled ? '启用国赛路演' : '关闭国赛路演');
  toast(enabled ? '国赛路演已启用，仅对当前文稿生效。' : '已关闭国赛路演。', {kind:'ok'});
}

export function openLibrary(tab = 'motion', {draft, query:initialQuery=''} = {}) {
  const liked=favorites();
  let onlyLiked=false, accepted=false;
  const story=reference=>window.dispatchEvent(new CustomEvent('zuvo:story',{detail:reference}));
  const studyKey=(item,sample,part)=>[item.id,sample?.id||'',part?.page||0].join('/');
  function useReference(item,sample,part){
    const {theme,copy,media,note,target}=draft||S.animationBrief||{};
    accepted=true; close();
    story({theme,copy,media,note,target,...selectStudy(item,sample,part)});
  }
  let reference;
  let cat = 'all', hover, timer, recipes, directions, selected, variant = 0, scrollTop = 0;
  let order = [], scene, cityDeck;
  // Render the three existing stages from the original editable deck. A
  // thumbnail never substitutes another animation or a different template.
  async function cityCover(box, study, part) {
    try {
      cityDeck ||= api('/showcase/'+study.id+'.json');
      const deck = await cityDeck;
      if (!box.isConnected || !deck.slides[part.page]) return;
      const layer=document.createElement('div');
      layer.className='lib-scene';
      box.prepend(layer);
      pageIn(layer,deck.slides[part.page],deck);
    } catch { cityDeck=null; }
  }
  const playback = { rate:1 };
  const opener = document.activeElement;
  const { host, close } = openSheet(`<div class="lib">
    <header class="lib-top">
      <h2>设计库</h2>
      <nav class="lib-tabs" aria-label="设计库分类">
        <button data-tab="motion">动画技法</button><button data-tab="static">静态技法</button><button data-tab="dirs">风格方向</button><button data-tab="hub">模板与社区</button>
      </nav>
      <label class="lib-search">${icon('M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0')}
        <input type="search" aria-label="搜索设计库" placeholder="搜索作品、技法或编号"></label>
      <button data-close aria-label="关闭设计库">${icon('M5 5l14 14M5 19L19 5')}</button>
    </header>
    <div class="lib-filters"></div>
    <div id="libBody" class="lib-body"><p class="dim">正在载入示例…</p></div>
    <div class="lib-detail" hidden></div>
  </div>`, {
    onEscape: () => shortcut('Escape'),
    onClose() {
      stop(); collection.leave(); observer.disconnect(); host.replaceChildren();
      window.removeEventListener('message', receiveKey);
      opener?.focus({ preventScroll:true });
      if(draft&&!accepted)queueMicrotask(()=>story(draft));
    },
  });
  $('.sheet-card', host).classList.add('library-sheet');
  const lib = $('.lib', host), body = $('#libBody', lib), detail = $('.lib-detail', lib);
  const filters = $('.lib-filters', lib), search = $('input', lib);
  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (target.firstChild && contentRect.width) target.firstChild.style.transform = 'scale(' + contentRect.width / 1280 + ')';
    }
  });
  function pageIn(box, page, d, local) {
    const node = renderSlide(page, d.theme, { assetUrl: src => local?.get(src)?.url || coverUrl(src) });
    box.classList.add('lib-page');
    box.replaceChildren(node);
    observer.observe(box);
  }
  const collection = staticView({filters,body,search,observer,pageIn,close,active:()=>tab==='static' && lib.isConnected});
  function stop() {
    clearTimeout(timer);
    hover?.parentElement?.classList.remove('loading');
    hover?.remove();
    hover = null;
  }
  // Keep the fullscreen element mounted while replacing its player and controls.
  const enlarged = () => document.fullscreenElement === detail || detail.classList.contains('expanded');
  function syncSize() {
    const expand = $('[data-expand]', detail);
    const full = enlarged();
    $('[data-back]', detail)?.setAttribute('aria-label', full ? '退出全屏' : '返回设计库');
    if (!expand) return;
    expand.title = full ? '退出全屏' : '全屏预览';
    expand.setAttribute('aria-label', expand.title);
    expand.innerHTML = icon(full ? glyph.exit : glyph.expand);
  }
  detail.onfullscreenchange = syncSize;
  async function toggleSize() {
    if (detail.classList.contains('expanded')) detail.classList.remove('expanded');
    else if (document.fullscreenElement === detail) await document.exitFullscreen();
    else {
      try { await detail.requestFullscreen(); }
      catch { if (detail.isConnected && !detail.hidden) detail.classList.add('expanded'); }
    }
    syncSize();
    $('.lib-viewer', detail)?.focus({ preventScroll:true });
  }
  const currentIndex = () => order.findIndex(entry => entry.item === selected &&
    (tab !== 'motion' || entry.variant === variant && entry.scene === scene));
  function move(delta) {
    if(selected?.localReference){
      const next=variant+delta;
      if(selected.pages[next]){variant=next;showDetail();}
      return;
    }
    const entry = order[currentIndex() + delta];
    if (!entry) return;
    selected = entry.item;
    variant = entry.variant; scene=entry.scene;
    showDetail();
  }
  function matchVariant(item) {
    const query = search.value.trim().toLowerCase();
    if (!query && item.studies?.length) {
      const choice=featuredStudies[featuredIndex(item)];
      return Math.max(0,item.studies.findIndex(s=>s.id===choice));
    }
    return Math.max(0, item.studies?.findIndex(s =>
      s.name.toLowerCase().includes(query) || translate(s.name).toLowerCase().includes(query) ||
      studyNotes[s.id]?.[0].includes(query)) ?? 0);
  }
  function shortcut(key) {
    if(tab==='static')return collection.key(key);
    if (!selected) return false;
    if (key === 'Escape' && enlarged()) toggleSize();
    else if (key === 'Escape') back();
    else if (key === 'ArrowLeft') move(-1);
    else if (key === 'ArrowRight') move(1);
    else if (key === ' ') $('[data-toggle]:not([hidden])', detail)?.click();
    else if (key.toLowerCase() === 'f') $('[data-expand]', detail)?.click();
    else return false;
    return true;
  }
  function receiveKey(e) {
    if (e.origin === location.origin && e.source === $('iframe',detail)?.contentWindow &&
        e.data?.action === 'library-key' && typeof e.data.key === 'string') shortcut(e.data.key);
  }
  window.addEventListener('message', receiveKey);
  lib.onkeydown = e => {
    if (e.target.matches('input[type=search],input[type=number],select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
    if (e.key === ' ' && e.target.matches('button:focus-visible')) return;
    if (shortcut(e.key)) e.preventDefault();
  };
  function back() {
    if (enlarged()) toggleSize();
    const art = $('.lib-page', detail);
    if (art) observer.unobserve(art);
    detail.hidden = true;
    detail.replaceChildren();
    body.hidden = filters.hidden = false;
    body.scrollTop = scrollTop;
    search.parentElement.hidden = false;
    const cards=$$('[data-key]', body);
    const target = cards.find(b=>b.dataset.key===selected?.id && b.dataset.scene===String(scene?.page)) ||
      cards.find(b=>b.dataset.key===selected?.id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({block:'nearest'});
    selected = null;
  }
  function toggleCompetition() {
    togglePitchMode();
    refresh();
  }
  function refresh() {
    if (!lib.isConnected) return;
    const top = body.scrollTop;
    draw();
    if (!selected) { body.scrollTop = top; return; }
    const pick = $('[data-pick]', detail), use = $('[data-use]', detail);
    if (pick) pick.textContent = selected.id === current().motion_recipe ? '取消默认动画' : '设为默认动画';
    if (selected.id === 'competition') {
      const toggle = $('[data-contest]', detail);
      toggle.textContent = current().competition ? '关闭国赛路演' : '启用国赛路演';
      toggle.setAttribute('aria-pressed', !!current().competition);
    }
    if (use) { use.textContent = '正在使用'; use.disabled = true; }
    const art = $('.lib-page', detail);
    if (art) observer.observe(art);
  }
  function setMotion(id) {
    S.store.commit([{ op: 'set_deck', props: { theme: { motion_recipe: id } } }], id ? '默认动画 ' + id : '清除默认动画');
    refresh();
  }
  function draw() {
    stop(); observer.disconnect();
    if(tab==='static'){collection.draw();return;}
    const motion = tab === 'motion', chosen = recipes.find(r => r.id === current().motion_recipe);
    const query = search.value.trim().toLowerCase();
    const hits = motion ? recipes.filter(r => (cat === 'all' || cat === r.category || cat==='new' && r.studies.some(s=>premieres.includes(s.id))) &&
      [r.title,translate(r.title),r.id,r.summary,...r.tutorials,...(r.page_types||[]).map(k=>uses[k]||k), ...(r.studies.some(s=>s.id==='t041')?cityScenes.map(x=>x.label):[]), ...(r.studies || []).flatMap(v => [v.name, translate(v.name), studyNotes[v.id]?.[0]]), captions[+r.tutorials[0]?.slice(1)]].join(' ').toLowerCase().includes(query))
      : directions.filter(d => [d.name, d.id, d.zh, ...(d.id === 'competition' ? ['创新赛 竞赛 创赛 大创 互联网+ 商业计划书 startup challenge cup'] : []), ...Object.values(d.f).flatMap(f => [f, familyOf(f)?.label])].join(' ').toLowerCase().includes(query));
    let cards = hits.flatMap(item=>{
      const variant=motion?matchVariant(item):0;
      const sample=item.studies?.[variant];
      if (sample?.id==='t041' && sample.count>=4) {
        const scenes=cityScenes.filter(s=>s.label.includes(query));
        return (scenes.length?scenes:cityScenes).map(scene=>({item,variant,scene}));
      }
      return [{item,variant}];
    });
    if(motion && cat==='new')cards.sort((a,b)=>premieres.indexOf(a.item.studies[0].id)-premieres.indexOf(b.item.studies[0].id));
    if(onlyLiked && motion){
      cards=hits.flatMap(item=>(item.studies.length?item.studies:[null]).flatMap((sample,variant)=>{
        const variants=sample?.id==='t041'?cityScenes:[undefined];
        return variants.filter(part=>liked.has(studyKey(item,sample,part)) && (!part || !query ||
          !cityScenes.some(c=>c.label.includes(query))||part.label.includes(query))).map(scene=>({item,variant,scene}));
      }));
    }
    order = onlyLiked && motion ? cards : motion && !query ? [...cards, ...hits.flatMap(item=>item.studies.flatMap((s,i)=>
      i===matchVariant(item)?[]:[{item,variant:i}]))] : hits.flatMap(item => motion && item.studies.length
      ? item.studies.flatMap((s,i)=>s.id==='t041' ? cards.filter(c=>c.item===item) : [{item,variant:i}])
      : [{item,variant:0}]);
    filters.innerHTML = motion ?
      `<div class="anim-cats">${categories.map(([k, label]) => `<button data-cat="${k}" aria-pressed="${k === cat}">${label}</button>`).join('')}</div>
       ${chosen ? `<button class="lib-reset" data-clear title="取消默认动画">默认 · ${esc(title(chosen))} ×</button>` : ''}` :
      '<button type="button" class="lib-saved" data-contest>国赛路演</button><span>可与任意风格搭配，启用后按项目材料编排。</span>';
    if (!motion) {
      const toggle = $('[data-contest]', filters);
      toggle.textContent = current().competition ? '国赛路演已开启' : '启用国赛路演';
      toggle.setAttribute('aria-pressed', !!current().competition);
      if(reference){
        const open=document.createElement('button');
        open.className='lib-saved';
        open.type='button';open.dataset.original='';
        open.textContent='原作参考 · '+reference.title+' · '+reference.pages.length;
        open.onclick=()=>{scrollTop=body.scrollTop; selected=reference;variant=0;showDetail();};
        toggle.after(open);
      }
      toggle.onclick = () => { toggleCompetition(); $('[data-contest]', filters).focus(); };
    }
    const count = motion ? hits.reduce((total, r) => total + r.studies.length, 0) : 0;
    const basic = motion ? hits.filter(r => !r.studies.length).length : 0;
    if(motion){
      filters.insertAdjacentHTML('afterbegin',`<button class="lib-saved" data-liked aria-pressed="${onlyLiked}">${favoriteIcon}<span>收藏</span></button>`);
      $('[data-liked]',filters).onclick=()=>{onlyLiked=!onlyLiked;draw();};
    }
    const totals = motion && onlyLiked ? cards.length+' 个作品' : motion ? `${hits.length} 项技法 · ${count} 个作品${basic ? ' · ' + basic + ' 项基础演示' : ''}` : hits.length + ' 个方向';
    filters.insertAdjacentHTML('beforeend', `<span class="lib-count" aria-live="polite">${totals}</span>`);
    $$('[data-cat]', filters).forEach(b => b.onclick = () => { cat = b.dataset.cat; draw(); });
    if (chosen && motion) $('[data-clear]', filters).onclick = () => setMotion(null);
    const grid = document.createElement('div');
    grid.className = 'lib-grid';
    body.replaceChildren(grid);
    body.scrollTop = 0;
    if (!cards.length) {
      grid.innerHTML=onlyLiked?'<p class="dim">还没有匹配的收藏，点击作品右上角的星标即可收藏。</p>':'<p class="dim">没有匹配的示例，试试其他关键词。</p>';
      return;
    }
    for (const {item,variant:choice,scene:part} of cards) {
      const t = item.tutorials?.[0], first = item.studies?.[choice];
      const name = motion ? part?.label || first?.name || title(item) : item.name.split(' ')[0];
      const on = item.id === 'competition' ? !!current().competition : item.id === (motion ? current().motion_recipe : current().direction);
      const card = document.createElement('button');
      card.className = 'lib-card' + (on ? ' on' : '');
      card.dataset.key = item.id;
      if (first) card.dataset.study=first.id;
      if (part) card.dataset.scene=String(part.page);
      const curated=motion && !query && featuredStudies.includes(first?.id);
      if (curated) card.classList.add('lib-featured');
      const sub = motion ? studyNotes[first?.id]?.[0] || captions[+t?.slice(1)] || title(item) : item.id === 'competition' ? '稻尺 · 四张示例页' : item.name.split(' ').slice(1).join(' ');
      card.innerHTML = `<div class="lib-art"></div>
        <div class="lib-cap"><b>${esc(name)}</b><span>${esc(sub)}</span>
        ${on ? '<small>已选</small>' : motion ? `<small>${esc(t)}</small>` :
          `<i>${[item.c.bg, item.c.accent, item.c.ink].map(c => `<i style="background:#${c}"></i>`).join('')}</i>`}</div>`;
      const box = $('.lib-art', card);
      if (motion) {
        const src = playUrl(item, first, false, part);
        const badge = item.studies.length > 1 ? item.studies.length + ' 个作品'
          : !first ? '基础演示' : first.interactive ? '可交互' : '';
        if (badge && !curated) box.insertAdjacentHTML('beforeend', `<span class="lib-badge">${badge}</span>`);
        const fallback = () => { box.textContent = title(item); };
        if (first || t) {
          const img = document.createElement('img');
          img.loading = 'lazy'; img.alt = ''; img.onerror = fallback; img.src = coverUrl((first?.id || t.toLowerCase() + '-base') + '.jpg');
          box.append(img);
          if (part) cityCover(box,first,part);
        } else fallback();
        if (src && !typeOnly.has(item.id)) {
          const preview = e => {
            if (e.pointerType === 'touch' || reduceMotion.matches) return;
            stop(); timer = setTimeout(() => { hover = frame(box, src); }, 130);
          };
          card.onpointerenter = preview;
          card.onpointerleave = stop;
          card.onfocus = e => { if (card.matches(':focus-visible')) preview(e); };
          card.onblur = stop;
        }
      } else pageIn(box, item.pages[0], item);
      card.onclick = () => { scrollTop = body.scrollTop; selected = item; variant = choice; scene=part; showDetail(); };
      if(!motion){grid.append(card);continue;}
      const wrap=document.createElement('div');
      wrap.className='study-tile';
      const key=studyKey(item,first,part);
      const star=document.createElement('button');
      star.className='study-star';star.type='button';star.title='收藏';star.setAttribute('aria-label','收藏 '+name);
      star.setAttribute('aria-pressed',String(liked.has(key)));star.innerHTML=favoriteIcon;
      star.onclick=()=>{
        if(liked.has(key))liked.delete(key);else liked.add(key);
        try{localStorage.setItem(favKey,JSON.stringify([...liked]))}catch{}
        star.setAttribute('aria-pressed',String(liked.has(key)));
        if(onlyLiked)draw();
      };
      const apply=document.createElement('button');
      apply.className='study-send';apply.type='button';apply.innerHTML=icon(glyph.play)+'<span>用我的内容</span>';
      apply.onclick=()=>useReference(item,first,part);
      wrap.append(card,star,apply);
      grid.append(wrap);
    }
  }
  function showDetail() {
    stop();
    const item = selected, motion = tab === 'motion';
    if(item.localReference){
      body.hidden=filters.hidden=search.parentElement.hidden=true;
      detail.hidden=false;
      const current=item.pages[variant];
      detail.innerHTML=`<div class="lib-tools">
        <button class="btn" data-back>${icon(glyph.prev)}<span>返回设计库</span><span>退出全屏</span></button>
        <b class="lib-now" data-user>${esc(item.title)}</b>
        <div class="lib-nav">${tool('prev','上一页')}<select data-reference-page aria-label="原作页码">
        ${item.pages.map((name,i)=>`<option value="${i}" ${i===variant?'selected':''}>${i+1} / ${item.pages.length}　${esc(name)}</option>`).join('')}
        </select>${tool('next','下一页')}</div></div>
        <div class="lib-viewer" tabindex="-1"><div class="lib-screen"><div class="lib-art"><img src="/api/refs/pitch/img/original/${String(variant+1).padStart(2,'0')}.png?token=${encodeURIComponent(TOKEN)}" alt="${esc(current)}"></div></div></div>
        <div class="lib-meta"><section><h3 data-user>${esc(current)}</h3><p>本机原作 · 仅供视觉参考</p></section></div>`;
      $('[data-back]',detail).onclick=()=>shortcut('Escape');
      $('[data-prev]',detail).disabled=variant===0;
      $('[data-next]',detail).disabled=variant===item.pages.length-1;
      $('[data-prev]',detail).onclick=()=>move(-1);
      $('[data-next]',detail).onclick=()=>move(1);
      $('[data-reference-page]',detail).onchange=e=>{variant=Number(e.target.value);showDetail();};
      $('.lib-viewer',detail).focus({preventScroll:true});
      return;
    }
    const prior = $('.lib-art', detail);
    if (prior) observer.unobserve(prior);
    body.hidden = filters.hidden = search.parentElement.hidden = true;
    detail.hidden = false;
    const choices = motion ? item.studies || [] : item.pages;
    const sample = choices[variant];
    const on = item.id === 'competition' ? !!current().competition : item.id === (motion ? current().motion_recipe : current().direction);
    const isType = typeOnly.has(item.id);
    const note = studyNotes[sample?.id];
    const desc = motion ? note?.[1] || ({
      't042': '让东京的天空先动起来。等视线落到天际线，再淡入题名和旁白，留出读完最后一句的时间。',
    }[sample?.id] || item.summary) : item.zh;
    const src = motion && playUrl(item, sample,false,scene);
    const fonts = item.id === 'competition' ? '示例页可单独插入。开启或关闭都不会改写已有页面。' : motion ? '' : ['heading', 'body', 'numeral'].map((role, i) => {
      const face = item.theme.type[role].face;
      return ['标题', '正文', '数字'][i] + '　' + (familyOf(face)?.label || face);
    }).join('　 · 　');
    const at = currentIndex();
    detail.innerHTML = `<div class="lib-tools"><button class="btn" data-back>${icon(glyph.prev)}<span>返回设计库</span><span>退出全屏</span></button>
        ${motion && choices.length < 2 ? `<b class="lib-now">${esc(scene?.label || sample?.name || title(item))}</b>` : ''}
        <div class="lib-variants">${choices.length > 1 ? choices.map((s,i) =>
          `<button aria-pressed="${variant === i}" data-variant="${i}">${esc(motion ? s.name : s.tab || (i ? '内容页' : '封面'))}</button>`).join('') : ''}</div>
        <div class="lib-nav">${tool('prev','上一个作品')}<span>${at + 1} / ${order.length}</span>${tool('next','下一个作品')}</div>
      </div>
      <div class="lib-viewer" tabindex="-1"><div class="lib-screen"><div class="lib-art"></div></div>${src ? transport : ''}</div>
      <div class="lib-meta"><section>
        <h3>${motion ? esc(scene?.label || sample?.name || title(item)) : esc(item.name)}${motion ? `<small>${esc(item.tutorials.join(' / '))}　${esc(note?.[0] || item.title)}</small>` : ''}</h3>
        <p>${esc(desc)}</p>
        <p class="dim">${esc(motion ? [...new Set((item.page_types || []).map(k => uses[k] || k))].join('　·　') : fonts)}</p>
      </section><div class="lib-actions">${motion ?
        `${isType ? '' : `<button class="btn" data-pick>${on ? '取消默认动画' : '设为默认动画'}</button>`}<button class="btn primary" data-ask>用我的内容编排</button>` :
        item.id === 'competition' ? `<button class="btn" data-insert>插入此页</button><button class="btn primary" data-contest aria-pressed="${on}">${on?'关闭国赛路演':'启用国赛路演'}</button>` :
        `<button class="btn" data-insert>插入此页</button><button class="btn primary" data-use ${on ? 'disabled' : ''}>${on ? '正在使用' : '应用此方向'}</button>`}
      </div></div>`;
    const box = $('.lib-art', detail);
    const prev = $('[data-prev]', detail), next = $('[data-next]', detail);
    $('.lib-nav', detail).hidden = order.length < 2;
    prev.disabled = at === 0; next.disabled = at === order.length - 1;
    prev.onclick = () => move(-1); next.onclick = () => move(1);
    $('[data-back]', detail).onclick = () => shortcut('Escape');
    syncSize();
    const viewer = $('.lib-viewer', detail);
    viewer.focus({ preventScroll:true });
    $$('[data-variant]', detail).forEach(b => b.onclick = () => { variant = Number(b.dataset.variant);scene=undefined; showDetail(); });
    if (motion) {
      if(premieres.includes(sample?.id) || addedStudies.includes(sample?.id)){
        const label=document.createElement('label');
        label.className='study-score';
        const n=document.createElement('input');
        n.type='number';n.min='0';n.max='100';n.step='1';n.placeholder='—';n.setAttribute('aria-label','作品评分，满分一百');
        const key='zuvo.motion.score.'+sample.id;
        try{n.value=localStorage.getItem(key)??'';}catch{}
        label.append('评分 ',n,' / 100');
        label.title='仅保存在此设备当前 Studio 窗口的本地存储中';
        n.onkeydown=e=>e.stopPropagation();
        n.oninput=()=>{if(!n.validity.valid)return;try{if(n.value)localStorage.setItem(key,n.value);else localStorage.removeItem(key);}catch{label.title='当前无法保存评分';}};
        $('.lib-actions',detail).prepend(label);
      }
      if (src) {
        const manual = item.category === 'interaction' || sample?.interactive;
        const poster = document.createElement('img');
        poster.alt = ''; poster.src = coverUrl((sample?.id || item.tutorials[0].toLowerCase() + '-base') + '.jpg');
        box.append(poster);
        $('[data-expand]', detail).onclick = toggleSize;
        frame(box, src, { manual, viewer, playback });
        $('[data-big]', detail).onclick = () => presentInPlace(playUrl(item,sample,manual,scene));
      } else box.textContent = '本机没有此技法的展示页';
      if (!isType) $('[data-pick]', detail).onclick = () => setMotion(current().motion_recipe === item.id ? null : item.id);
      $('[data-ask]', detail).onclick = () => useReference(item,sample,scene);
    } else {
      pageIn(box, sample, item);
      const insert = $('[data-insert]', detail);
      insert.onclick = () => insertPage(sample, insert, close);
      if (item.id === 'competition') {
        $('[data-contest]', detail).onclick = toggleCompetition;
        return;
      }
      $('[data-use]', detail).onclick = () => {
        S.store.commit([{ op: 'set_deck', props: { theme: { ...item.theme, direction: item.id } } }], '切换风格 · ' + item.name);
        toast('已更新主题配色和字体，单独设置过的元素保留原样。', { kind: 'ok' });
        refresh();
      };
    }
  }
  function show(key) {
    if (key === 'hub') { accepted=true;close(); $('#hubBtn').click(); return; }
    if (selected) back();
    if (tab==='static')collection.leave();
    tab = key; cat = 'all'; search.value = '';
    search.placeholder = key === 'dirs' ? '搜索风格或字体' : '搜索作品、技法或编号';
    $$('.lib-tabs button', lib).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    if (recipes && directions) draw();
  }
  $$('.lib-tabs button', lib).forEach(b => b.onclick = () => show(b.dataset.tab));
  search.oninput = () => { if(tab==='static')collection.search();else if(recipes && directions)draw(); };
  search.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) $('.lib-card', body)?.click();
  };
  body.onscroll = stop;
  show(tab);
  if(draft){
    $$('.lib-tabs [data-tab]',lib).filter(b=>b.dataset.tab!=='motion').forEach(b=>b.hidden=true);
    $('.lib-top h2',lib).textContent='为'+scopeCaption()+'选动画';
  }
  search.value=initialQuery;
  async function load() {
    try {
      const [list, catalog] = await Promise.all([api('/motion-library'), api('/components')]);
      if (!lib.isConnected) return;
      recipes = list.recipes.sort((a,b) => rank(a) - rank(b));
      directions = directionOrder.map(id => catalog.directions[id]).filter(Boolean)
        .map(d => ({ ...d, pages: directionPages(d) }));
      directions.unshift(competitionStudy());
      const local=await api('/refs/pitch').catch(()=>null);
      if(!lib.isConnected)return;
      const meta=local?.meta;
      if(typeof meta?.title==='string'&&Array.isArray(meta.pages)&&meta.pages.length&&
         meta.pages.length<100&&meta.pages.every(name=>typeof name==='string')){
        reference={localReference:true,title:meta.title,pages:meta.pages};
      }
      draw();
    } catch (e) {
      body.innerHTML = `<p class="dim">${esc(e.message)}</p><button class="btn">重新加载</button>`;
      $('button',body).onclick = load;
    }
  }
  load();
}
