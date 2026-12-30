// The isolated browser sends the Studio header. Keep credentials out of URLs.
// Only fixed stage/error names cross the boundary back to the renderer.
const state = document.body.dataset;
const query = new URLSearchParams(location.search);
const base = '/api/projects/' + encodeURIComponent(query.get('project'));
const assetUrl = src => src.startsWith('data:') ? src : base + '/' + src;

async function decode(image) {
  // A transparent-colour adjustment may replace the source during decode.
  const original = image.src;
  try { await image.decode(); }
  catch (error) {
    if (image.src === original) throw error;
    await image.decode();
  }
}

function firstFrame(video) {
  video.autoplay = false;
  video.muted = true;
  video.pause();
  video.preload = 'auto';
  if (video.error) return Promise.reject();
  if (video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', resolve, {once:true});
    video.addEventListener('error', reject, {once:true});
  });
}

async function render() {
  state.phase = 'project';
  const id = query.get('slide');
  const response = await fetch(base + '/slides/' + encodeURIComponent(id) + '/render.json');
  if (!response.ok) {
    state.status = response.status;
    state.error = 'project';
    return;
  }
  const {slide, theme} = await response.json();
  if (!slide || slide.id !== id) {
    state.error = 'slide';
    return;
  }
  state.phase = 'modules';
  const [{renderSlide},{refreshWorkspaceFonts}] = await Promise.all([import('./render.js'),import('./fonts.js')]);
  state.phase = 'fonts';
  await refreshWorkspaceFonts({render:true});
  state.phase = 'page';
  // A still uses the supplied poster, just like PDF export. Without a poster
  // stop the video at its first decoded frame instead of racing autoplay.
  const elements = slide.elements.map(e => e.type === 'video' && e.poster ? {...e, type:'image', src:e.poster} : e);
  const stage = renderSlide({...slide, elements}, theme, {container:document.getElementById('stage'), assetUrl});
  state.phase = 'media';
  const images = Array.from(document.images);
  // CSS backgrounds do not appear in document.images.
  const backgrounds = new Set([slide.background?.image]);
  for (const e of elements) if (e.textFill?.type === 'picture') backgrounds.add(e.textFill.src);
  for (const src of backgrounds) if (src) {
    const image = new Image();
    image.src = assetUrl(src);
    images.push(image);
  }
  await Promise.all([...images.map(decode), ...Array.from(stage.querySelectorAll('video'), firstFrame)]);
  state.ready = '1';
}

render().catch(() => { state.error = state.phase; });
