// Keyed slide rendering: reuse each element's DOM node across renders.
// Only x / y / rot changed -> move the node. Anything else -> re-render that
// one element. Images therefore never reload because a neighbour changed.
import { renderElement, paintBackground, transformOf } from './render.js';

// slide-bg shapes show the background at their own position: they redraw when moved.
const contentKey = (el, bgKey) => { if (el.fill === 'slide-bg') return JSON.stringify(el) + bgKey; const { x, y, rot, rot3d, rev, motion, name, locked, ...rest } = el; return JSON.stringify(rest); };

export function placeNode(node, el, extra = '') {
  node.style.left = `${el.x}px`; node.style.top = `${el.y}px`;
  node.style.width = `${el.w}px`; node.style.height = `${el.h}px`;
  node.style.transform = `${extra} ${transformOf(el)}`.trim();
}

export function newCache() { return { slideId: null, theme: '', map: new Map() }; }

export function reconcile(stage, slide, theme, cache, { assetUrl } = {}) {
  const themeKey = JSON.stringify(theme);
  if (cache.slideId !== slide.id || cache.theme !== themeKey) {
    stage.replaceChildren(); cache.map.clear(); cache.slideId = slide.id; cache.theme = themeKey;
  }
  stage.classList.add('zp-stage');
  const bg = slide.background || theme.colors.background;
  const bgKey = JSON.stringify([bg, bg?.image ? assetUrl?.(bg.image) : null]);
  // A project switch may reuse slide and asset IDs. Do not reuse another project's image URL.
  if (cache.bgKey !== bgKey || cache.bgStage !== stage) {
    paintBackground(stage, slide, theme, assetUrl);
    cache.bgKey = bgKey;
    cache.bgStage = stage;
  }
  stage.dataset.slideId = slide.id;
  const seen = new Set();
  const added = [];
  let prev = null;
  for (const el of slide.elements) {
    seen.add(el.id);
    let ent = cache.map.get(el.id);
    const src=el.src && assetUrl ? assetUrl(el.src) : '';
    const key=ent?.value===el && ent.bg===bgKey && ent.src===src ? ent.key : contentKey(el,bgKey)+src;
    if (!ent || ent.key !== key) {
      const node = renderElement(el, theme, { assetUrl, background: bg });
      for (const img of node.querySelectorAll('img')) img.decoding = 'async';
      if (ent) ent.node.replaceWith(node); else added.push(el.id);
      ent = { node, key };
      cache.map.set(el.id, ent);
    }
    ent.value=el;ent.src=src;ent.bg=bgKey;
    placeNode(ent.node, el);
    const want = prev ? prev.nextSibling : stage.firstChild;
    if (ent.node !== want) stage.insertBefore(ent.node, want);
    prev = ent.node;
  }
  for (const [id, ent] of cache.map) if (!seen.has(id)) { ent.node.remove(); cache.map.delete(id); }
  return added;
}
