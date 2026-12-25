// Review a single export revision. Chosen references live only in this sheet.
// No editor operation or approval is recorded when a user compares an image.
import { $, $$, S, TOKEN, api, esc, openSheet, view } from './core.js';
import { gotoSlide } from './actions.js';
import { I } from './icons.js';

const kinds = { copy: '画面文字', chart: '图表', bounds: '边界', editable: '可编辑性', visual: '画面', motion: '动画', render: '渲染' };
const encode = encodeURIComponent;
const percentage = n => Number.isFinite(n) ? (n > 0 && n < .0001 ? '<0.01%' : (n * 100).toFixed(2) + '%') : '—';
const button = (action, label, icon) => '<button class="btn" data-q="' + action + '">' + (icon || '') + label + '</button>';

async function asPng(file) {
  const prefix = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (!(prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) &&
      ![137,80,78,71,13,10,26,10].every((v,i) => prefix[i] === v)) throw Error('请选择 PNG 或 JPEG 图片。');
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('无法读取这张图片，请检查文件是否完整。'); });
  const canvas = document.createElement('canvas');
  try {
    // Limit the encoded image to a size accepted by the local decoder.
    const scale = Math.min(1, 8192 / Math.max(bitmap.width,bitmap.height),
      Math.sqrt(12 * 1024 * 1024 / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
    canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png || png.size > 32 * 1024 * 1024) throw Error('图片转换后过大，请选用较小的准稿。');
    return png;
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export function showQuality(report) {
  const pages = report.pages || [], references = new Map();
  const office = p => report.engine === 'PowerPoint' && p.office;
  const risk = p => p.issues.some(i => i.level === 'error') ? 'error' :
    p.issues.length ? 'warning' : !office(p) || !p.studio || !p.comparison ? 'missing' : 'clear';
  const levels = pages.map(risk);
  const count = level => levels.filter(l => l === level).length;
  const flagged = levels.flatMap((level,i) => level === 'clear' ? [] : [i]);
  const root = '/projects/' + encode(report.project) + '/quality/' + encode(report.id) + '/';
  const oldFocus = document.activeElement;
  let index = Math.max(0, flagged[0] ?? 0), active = -1, region = -1, enlarged = false;
  let request, frames = [], regions = [], closed = false, returnFocus;
  const { host, close } = openSheet(`
    <section class="quality" aria-labelledby="qualityTitle">
      <header class="q-head">
        <div><h2 id="qualityTitle">导出质量审查</h2><small>版本 ${esc(report.revision)}　·　共 ${pages.length} 页</small></div>
        <div class="q-summary"><span>错误 <b>${count('error')}</b> 页</span><span>待复核 <b>${count('warning') + count('missing')}</b> 页</span>
          <span>已对照 <b>${pages.filter(p => office(p) && p.comparison && p.studio).length}</b> 页</span></div>
        <button class="q-icon" data-close aria-label="关闭审查" autofocus>${I.close}</button>
      </header>
      <div class="q-body">
        ${!report.engine || report.error ? `<div class="q-alert" role="status">${!report.engine && !report.error ? 'PowerPoint 渲染不可用，导出画面尚未核验。' : ''}${esc(report.error)}</div>` : ''}
        ${pages.length ? `<div class="q-nav">
          <button class="q-icon q-prev" data-q="prev" aria-label="上一页">${I.chevron}</button>
          <div class="q-pages" aria-label="选择页面">${pages.map((p,i) =>
            `<button data-page="${i}" class="q-${levels[i]}" aria-label="第 ${esc(p.page)} 页，${({error:'有错误',warning:'待复核',missing:'缺少对照',clear:'未见提示'})[levels[i]]}"><i></i>${esc(p.page)}</button>`).join('')}</div>
          <button class="q-icon q-next" data-q="next" aria-label="下一页">${I.chevron}</button>
          ${flagged.length > 1 ? button('risk','下一风险页') : ''}
        </div>` : '<div class="q-missing">本次没有可审查的页面。</div>'}
        <div class="q-detail"></div>
      </div>
      <div class="q-zoom" hidden></div>
    </section>`, {
    onEscape() { if (active < 0) return false; exitZoom(); return true; },
    onClose() {
      closed = true;
      request?.abort();
      for (const v of references.values()) URL.revokeObjectURL(v.url);
      references.clear();
      frames = [];
      panel.remove();
      oldFocus?.focus({ preventScroll: true });
    },
  });
  const panel = $('.quality',host), detail = $('.q-detail',panel), zoom = $('.q-zoom',panel);
  panel.parentElement.setAttribute('aria-labelledby','qualityTitle');
  const current = () => pages[index];
  const visible = () => !closed && panel.isConnected && host.classList.contains('on');
  function clearRef(key) {
    const prior = references.get(key);
    if (prior) URL.revokeObjectURL(prior.url);
    references.delete(key);
  }
  function loadImages(container) {
    $$('img[data-image]',container).forEach(img => {
      img.onerror = () => {
        if (!img.isConnected) return;
        const tile = img.closest('.q-frame');
        tile.textContent = '画面读取失败，请重新审查。';
        tile.classList.add('q-missing');
        if (tile.tagName === 'BUTTON') tile.disabled = true;
      };
      img.src = frames[Number(img.dataset.image)].url;
    });
  }
  function draw() {
    const p = current();
    if (!p) return;
    const local = references.get(index), hasOffice = office(p);
    const comparison = hasOffice ? local?.comparison || (p.studio && p.comparison) : null;
    const url = kind => '/api' + root + encode(p.page) + '/' + kind + '.png?token=' + encode(TOKEN);
    frames = [
      local ? { label: '临时准稿', url: local.url } : { label: 'Studio 预览', url: p.studio && url('studio') },
      { label: 'PowerPoint 实际渲染', url: hasOffice && url('office') },
      { label: '差异热图', url: comparison && (local ? comparison.diff : url('diff')) },
    ];
    regions = comparison?.regions || [];
    $$('.q-pages button',panel).forEach((el,i) => el.setAttribute('aria-current', i === index ? 'page' : 'false'));
    $('[data-q=prev]',panel).disabled = !index;
    $('[data-q=next]',panel).disabled = index === pages.length - 1;
    $('.q-pages [aria-current=page]',panel).scrollIntoView({ inline:'nearest', block:'nearest' });
    const counts = [['可编辑文字',p.editableTextCount],['图表',p.chartCount],['形状',p.shapeCount],['图片',p.imageCount],['动画',p.animationCount]];
    detail.innerHTML = `
      <div class="q-pagehead"><strong aria-live="polite">第 ${esc(p.page)} 页</strong>
        <div class="q-counts">${counts.map(([k,n]) => `<span>${k} <b>${esc(n ?? '—')}</b></span>`).join('')}</div>
        ${button('locate','在编辑器中查看',I.type.slide)}
      </div>
      <div class="q-triptych">${frames.map((f,i) => `<div>
        <div class="q-caption">${f.label}${f.url ? I.fit : ''}</div>
        ${f.url ? `<button class="q-frame" data-open="${i}" aria-label="放大${f.label}"><img data-image="${i}" alt="${f.label}" draggable="false"></button>` :
          `<div class="q-frame q-missing">${['未生成 Studio 预览','未取得 PowerPoint 渲染图','缺少对照图，无法计算差异'][i]}</div>`}
      </div>`).join('')}</div>
      <div class="q-metrics">${comparison ?
        `<span>平均 RGB 误差 <b>${esc(percentage(comparison.meanError))}</b></span><span>变化像素占比 <b>${esc(percentage(comparison.changedFraction))}</b></span>
         <span class="q-key">橙红色标出差异，字体渲染也会影响数值。</span>
         ${regions.length ? `<button class="q-link" data-region="0">定位 ${regions.length} 处差异 ${I.fit}</button>` : ''}` :
        '<span class="q-warning">本页尚未完成画面对照。</span>'}</div>
      <div class="q-lower">
        <section class="q-risks"><h3>本页自动审查 <span>${p.issues.length}</span></h3><div class="q-note">${local ? '提示仍来自导出时的自动检查。' : '此处仅对照静态画面。'}动画顺序、遮挡与转场效果请在 PowerPoint 放映中确认。</div>
          ${p.issues.map(issue => `<div class="q-item q-${issue.level === 'error' ? 'error':'warning'}">
           <b>${issue.level === 'error' ? '错误':'复核'} · ${esc(kinds[issue.kind] || '其他')}</b><span>${esc(issue.message)}</span>
          </div>`).join('') || '<div class="q-empty">自动检查未列出其他问题。</div>'}
        </section>
        <section class="q-reference"><h3>对照准稿</h3>
          <div class="q-source">${local ? esc(local.name) : hasOffice ? '任选一张 PNG 或 JPEG，与本页 PowerPoint 渲染图比较。' : '需要本页的 PowerPoint 渲染图才能对照。'}</div>
          <div class="q-actions"><input type="file" hidden accept="image/png,image/jpeg,.png,.jpg,.jpeg" aria-label="选择对照准稿">
            <button class="btn" data-q="choose" ${hasOffice ? '' : 'disabled'}>${I.upload}${local ? '更换准稿':'选择准稿'}</button>
            ${local ? button('clear','移除准稿') : ''}
          </div>
          <div class="q-note" role="status">仅供本次对照。关闭后清除准稿和结果，不会自动认可。</div>
        </section>
      </div>`;
    loadImages(detail);
  }
  function turn(next) {
    if (next === index || !pages[next]) return;
    request?.abort();
    index = next;
    $('.q-body',panel).scrollTop = 0;
    draw();
  }
  async function compare(file) {
    request?.abort();
    const controller = request = new AbortController(), target = index;
    const p = current(), status = $('.q-reference .q-note',detail), choose = $('[data-q=choose]',detail);
    if (!office(p)) return;
    status.textContent = '正在对照本页…';
    choose.disabled = true;
    try {
      const png = await asPng(file);
      if (!visible() || controller.signal.aborted) return;
      const comparison = await api(root + encode(p.page) + '/compare', {
        method: 'POST', headers: { 'content-type':'image/png', 'x-zppt-client':'studio' }, body: png, signal: controller.signal,
      });
      if (!visible() || controller.signal.aborted || index !== target) return;
      if (!comparison?.diff?.startsWith('data:image/png;base64,')) throw Error('未返回有效的差异图。');
      clearRef(target);
      references.set(target,{ comparison, name:file.name, url:URL.createObjectURL(png) });
      if (active >= 0) exitZoom();
      draw();
      $('[data-q=choose]',detail).focus({preventScroll:true});
    } catch (err) {
      if (controller.signal.aborted || !visible()) return;
      status.textContent = '对照未完成。' + err.message;
      status.classList.add('q-warning');
    } finally {
      if (choose.isConnected) choose.disabled = false;
    }
  }
  function exitZoom() {
    active = -1;
    zoom.replaceChildren();
    zoom.hidden = true;
    $('.q-body',panel).inert = false;
    $('.q-head',panel).inert = false;
    returnFocus?.focus({preventScroll:true});
  }
  function inspect(i, area = -1, bigger = false) {
    if (!frames[i]?.url) return;
    if (active < 0) returnFocus = document.activeElement;
    active = i; region = area; enlarged = bigger;
    $('.q-body',panel).inert = true;
    $('.q-head',panel).inert = true;
    const box = regions[area];
    zoom.hidden = false;
    zoom.innerHTML = `<div class="q-viewbar"><strong>第 ${esc(current().page)} 页</strong>
      <div class="q-switch">${frames.map((f,k)=>`<button data-swap="${k}" aria-pressed="${k===active}" ${f.url?'':'disabled'}>${f.label}</button>`).join('')}</div>
      ${button('size',enlarged?'适合窗口':'放大 2 倍',enlarged?I.fit:I.plus)}
      <button class="q-icon" data-q="back" aria-label="关闭放大图">${I.close}</button></div>
      <div class="q-stage ${enlarged?'q-big':''}"><div class="q-frame">
        <img data-image="${active}" alt="${frames[active].label}">
        ${box ? '<i class="q-box"></i>' : ''}
      </div></div>
      <div class="q-regions">${regions.length ? `<span>定位差异</span>
        <button data-region="-1" aria-pressed="${!box}">全图</button>
        ${regions.map((_,k)=>`<button data-region="${k}" aria-pressed="${k===area}">${k+1}</button>`).join('')}` : '按 Esc 返回逐页审查'}</div>`;
    const img = $('img',zoom), stage = $('.q-stage',zoom);
    img.onload = () => {
      if (!img.isConnected) return;
      const fit = Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight);
      img.parentElement.style.width = img.naturalWidth * fit * (bigger ? 2 : 1) + 'px';
      if (box) {
        const mark = $('.q-box',zoom);
        for (const [prop,value] of Object.entries({left:box.x,top:box.y,width:box.w,height:box.h})) mark.style[prop] = value * 100 + '%';
        mark.scrollIntoView({block:'center',inline:'center'});
      } else if (bigger) {
        stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
        stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
      }
    };
    loadImages(zoom);
    $('[data-q=back]',zoom).focus({preventScroll:true});
  }
  panel.onchange = e => {
    const file = e.target.files?.[0];
    if (file) { e.target.value = ''; compare(file); }
  };
  panel.onclick = e => {
    const el = e.target.closest('button');
    if (!el || el.disabled) return;
    const d = el.dataset;
    if ('page' in d) turn(+d.page);
    if ('open' in d) inspect(+d.open);
    if ('swap' in d) inspect(+d.swap, region, enlarged);
    if ('region' in d) inspect(active < 0 ? 2 : active, +d.region, +d.region >= 0);
    switch (d.q) {
      case 'prev': turn(index-1); break;
      case 'next': turn(index+1); break;
      case 'risk': turn(flagged.find(i => i > index) ?? flagged[0]); break;
      case 'choose': $('input[type=file]',panel).click(); break;
      case 'clear':
        request?.abort(); clearRef(index); draw();
        $('[data-q=choose]',detail).focus({preventScroll:true});
        break;
      case 'locate':
        if (S.projectId !== report.project || !view()?.slides.some(s => s.id === current().slideId)) {
          $('.q-risks .q-note',panel).textContent = '当前文稿已改变，无法定位这一页。';
          return;
        }
        close(); gotoSlide(current().slideId); break;
      case 'size': inspect(active,region,!enlarged); break;
      case 'back': exitZoom(); break;
    }
  };
  panel.onkeydown = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -1 : 1;
      if (active < 0) turn(index + delta);
      else inspect((active + delta + frames.length) % frames.length,region,enlarged);
    }
    if (e.key === 'Tab') {
      const buttons = $$('button:not(:disabled)',active >= 0 ? zoom : panel).filter(el => el.offsetWidth);
      const first = buttons[0], last = buttons.at(-1);
      if (e.shiftKey && e.target === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && e.target === last) { e.preventDefault(); first?.focus(); }
    }
    e.stopPropagation();
  };
  draw();
  return { host, close };
}
