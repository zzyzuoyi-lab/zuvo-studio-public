// Selection geometry shared by the canvas marquee, Ctrl+A and the snapping
// guides. Pure (no DOM), so the rules are unit-tested in Node.
export const PAGE_W = 1280, PAGE_H = 720;

// The forced marquee (APP-026a): hold this key and drag to draw a selection
// box anywhere, even starting on an object or a full-page picture. Ctrl on
// Windows / Linux, ⌘ on a Mac (Ctrl+click is the right click there).
// Shift is taken (Shift+click adds to the selection, Shift+drag keeps a move
// on one axis), Alt turns snapping off and moves windows on Linux desktops.
export const forceMarqueeKey = (ev, mac) => (mac ? !!ev.metaKey : !!ev.ctrlKey);

// Axis-aligned box of an element, rotation included.
export function boundsOf(e) {
  const w = e.w, h = Math.max(e.h, 1);
  if (!e.rot) return { x: e.x, y: e.y, w, h };
  const a = (e.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const bw = w * c + h * s, bh = w * s + h * c;
  return { x: e.x + w / 2 - bw / 2, y: e.y + h / 2 - bh / 2, w: bw, h: bh };
}

// A backdrop is anything that covers (almost) the whole page: a full-bleed
// photo, a page-sized scrim or colour plate. A marquee never takes it just
// because it lies under the box; a plain click still selects it.
export function isBackdrop(e, W = PAGE_W, H = PAGE_H) {
  const b = boundsOf(e);
  const iw = Math.min(b.x + b.w, W) - Math.max(b.x, 0), ih = Math.min(b.y + b.h, H) - Math.max(b.y, 0);
  return iw > 0 && ih > 0 && (iw * ih) / (W * H) >= 0.9;
}

// Elements a marquee rectangle (page px) selects: everything the box touches,
// in stacking order, except backdrops and locked elements (locked ones cannot
// be moved or deleted; click one to unlock it).
export function marqueeHits(elements, r, { W = PAGE_W, H = PAGE_H } = {}) {
  return elements.filter((e) => {
    if (e.locked || e.hidden || isBackdrop(e, W, H)) return false;
    const b = boundsOf(e);
    return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
  }).map((e) => e.id);
}

// Ctrl+A: every element on the page except backdrops.
export const selectAllIds = (elements, opts) => elements.filter((e) => !isBackdrop(e, opts?.W, opts?.H)).map((e) => e.id);
