// Local reference-deck review gallery. Feedback is stored on this machine only
// (references/feedback/<batch>.json) through the zuoyi-ppt server.
const TOKEN = document.querySelector('meta[name="zppt-token"]').content;
const batch = new URLSearchParams(location.search).get('batch') || 'batch50';
const $ = (s) => document.querySelector(s);
const H = { 'x-zppt-token': TOKEN };
let data = { meta: {}, index: {}, feedback: {} }, cur = null, saveTimer = null;
const img = (deck, file) => `/api/refs/${batch}/img/${encodeURIComponent(deck)}/${file}?token=${encodeURIComponent(TOKEN)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RLABEL = { like: '喜欢', meh: '一般', no: '不要' };

async function load() {
  data = await (await fetch(`/api/refs/${batch}`, { headers: H })).json();
  render();
}
function decks() {
  return Object.keys(data.index).filter((k) => !data.index[k].error).sort((a, b) => (data.meta[a]?.n ?? 999) - (data.meta[b]?.n ?? 999));
}
function render() {
  const fs = $('#fSource').value, fr = $('#fRate').value;
  const all = decks();
  const rated = all.filter((k) => data.feedback[k]?.rating).length;
  $('#progress').textContent = `已评 ${rated} / ${all.length} 套 · ★ 页 ${all.reduce((n, k) => n + (data.feedback[k]?.pages?.length || 0), 0)}`;
  $('#grid').innerHTML = all.filter((k) => (!fs || data.meta[k]?.source === fs) && (!fr || (fr === 'none' ? !data.feedback[k]?.rating : data.feedback[k]?.rating === fr))).map((k) => {
    const m = data.meta[k] || {}, ix = data.index[k], fb = data.feedback[k] || {};
    return `<div class="card" data-k="${esc(k)}"><img loading="lazy" src="${img(k, 'cover.jpg')}" alt=""><div class="b">
      <div class="t">${esc(k)} · ${esc(m.title || ix.file)}</div>
      <div class="muted small">${esc(m.focus || '')}</div>
      <div class="badges"><span class="badge">${esc(m.source || '')}</span><span class="badge">${ix.pages} 页</span><span class="badge">${ix.image_only ? '整页图像' : '原生对象'}</span>${fb.rating ? `<span class="badge r-${fb.rating}">${RLABEL[fb.rating]}</span>` : ''}${fb.pages?.length ? `<span class="badge">★ ${fb.pages.length}</span>` : ''}</div>
    </div></div>`;
  }).join('');
  document.querySelectorAll('.card').forEach((c) => c.onclick = () => open(c.dataset.k));
}
function open(k) {
  cur = k;
  const m = data.meta[k] || {}, ix = data.index[k];
  const fb = data.feedback[k] ||= { rating: null, pages: [], note: '' };
  $('#dTitle').textContent = `${k} · ${m.title || ix.file}`;
  $('#dMeta').innerHTML = `${esc(m.source)} · ${esc(m.license)} · ${ix.pages} 页 · ${ix.image_only ? '整页图像（不可逐对象编辑）' : `原生对象 ${ix.native_objects} 个`}${ix.has_animation ? ' · 有动画' : ''}${m.url ? ` · <a href="${esc(m.url)}" target="_blank" rel="noopener" style="color:#9AA2AD">来源页</a>` : ''}`;
  $('#note').value = fb.note || '';
  $('#pages').innerHTML = Array.from({ length: ix.pages }, (_, i) => {
    const n = i + 1, f = `${String(n).padStart(2, '0')}.jpg`;
    return `<div class="page ${fb.pages.includes(n) ? 'fav' : ''}" data-n="${n}"><img loading="lazy" src="${img(k, f)}" alt="第 ${n} 页"><span class="pn">${n}</span><button>${fb.pages.includes(n) ? '★ 值得学' : '☆'}</button></div>`;
  }).join('');
  document.querySelectorAll('.page button').forEach((b) => b.onclick = (e) => {
    const n = +b.parentElement.dataset.n;
    fb.pages = fb.pages.includes(n) ? fb.pages.filter((x) => x !== n) : [...fb.pages, n].sort((a, c) => a - c);
    b.parentElement.classList.toggle('fav'); b.textContent = fb.pages.includes(n) ? '★ 值得学' : '☆';
    save(); e.stopPropagation();
  });
  paintRate();
  $('#detail').classList.add('on');
  $('#detail').scrollTop = 0;
}
function paintRate() { document.querySelectorAll('#rate button').forEach((b) => b.classList.toggle('on', data.feedback[cur]?.rating === b.dataset.r)); }
document.querySelectorAll('#rate button').forEach((b) => b.onclick = () => { const fb = data.feedback[cur]; fb.rating = fb.rating === b.dataset.r ? null : b.dataset.r; paintRate(); save(); });
$('#note').addEventListener('input', () => { data.feedback[cur].note = $('#note').value; clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); });
$('#back').onclick = () => { $('#detail').classList.remove('on'); render(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#detail').classList.contains('on')) $('#back').click(); });
$('#fSource').onchange = render; $('#fRate').onchange = render;
async function save() {
  const k = cur, fb = data.feedback[k];
  $('#saved').textContent = '保存中…';
  try {
    const r = await fetch(`/api/refs/${batch}/feedback`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ deck: k, ...fb }) });
    if (!r.ok) throw new Error((await r.json()).error?.message || r.statusText);
    $('#saved').textContent = '已保存';
  } catch (e) { $('#saved').textContent = `保存失败：${e.message}`; }
}
load();
