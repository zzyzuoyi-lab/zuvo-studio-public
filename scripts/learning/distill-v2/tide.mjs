// Transfer example: a dial (T010), occluded vertical tabs (T008) and a
// progress reveal (T009). All marks are native editable shapes and text.
const stops = [
  { name: '涨潮', level: '1.8 m', note: '水面升高，潮水向岸边推进。' },
  { name: '高潮', level: '3.2 m', note: '水位到达这一轮潮汐的高点。' },
  { name: '落潮', level: '1.1 m', note: '潮水退去，靠岸的滩涂逐渐露出。' },
];
const ink = '102E3D', sea = '164456', paper = 'F3F4EA', mint = '83E4CF', coral = 'FFAE82';
export function tidePages(items = stops) {
  if (items.length < 2 || items.length > 5) throw new RangeError('Use two to five short stage labels');
  const step = 120 / (items.length - 1), gap = 14;
  const cx = 300, cy = 366, baseY = 532;
  const pitch = 594 / items.length;
  const angle = i => -60 + i * step;
  return items.map(({ name, note }, p) => {
    const id = 'stage' + p, elements = [];
    const put = (key, e) => elements.push({ id: id + '_' + key, morph: key, ...e });
    function box(key, x, y, w, h, fill, more = {}) {
      put(key, { type: 'shape', shape: 'rect', x, y, w, h, fill, lineColor: 'none', ...more });
    }
    function text(key, str, x, y, w, h, fontSize, color = paper, more = {}) {
      put(key, { type: 'text', x, y, w, h, text: str,
        textRole: key === 'title' || key.startsWith('phase') ? 'heading'
          : /^(index|level|marker)/.test(key) ? 'numeral' : key === 'key' ? 'caption' : 'body',
        fontSize, color, valign: 'middle', ...more });
    }
    const middle = { align: 'center', bold: true };
    text('title', '潮汐观测站', 68, 40, 400, 72, 44, paper, { bold: true });
    text('key', '近岸观测    /    示意数据', 790, 52, 414, 46, 20, mint, { align: 'right' });
    box('rule', 70, 134, 1134, 2, '416272');
    for (let j = 0; j <= 40; j++) {
      const a = (j * 3 - 60) * Math.PI / 180;
      const d = j % 5 ? 5 : 10;
      box('tick' + j, cx + Math.sin(a) * 150 - d / 2, cy - Math.cos(a) * 150 - d / 2,
        d, d, j % 5 ? '638995' : mint, { shape: 'ellipse' });
    }
    text('phase' + p, name, 100, 405, 400, 65, 40, paper, middle);
    // A transparent bounding box puts the needle's pivot at the dial hub.
    box('needle', cx - 140, cy - 140, 280, 280, coral, { shape: 'custom',
      path: 'M 500 6 L 532 500 L 468 500 Z', rot: angle(p) });
    box('hub', cx - 13, cy - 13, 26, 26, coral, { shape: 'ellipse' });
    for (const [i, item] of items.entries()) {
      const on = p === i, x = 618 + i * pitch, w = pitch - gap;
      const top = baseY - (on ? 310 : 84);
      const a = angle(i) * Math.PI / 180;
      text('marker' + i, String(i + 1), cx + Math.sin(a) * 182 - 19,
        cy - Math.cos(a) * 182 - 18, 38, 36, 19, on ? coral : paper, middle);
      // Grow upward. Closed label (top+101) sits under the opaque base,
      // while the index (top+16) remains visible throughout the handover.
      box('probe' + i, x, top, w, baseY + 26 - top, on ? mint : sea, { shape: 'roundRect', radius: 25 });
      text('index' + i, '0' + (i + 1), x, top + 16, w, 48, 23, on ? ink : paper, middle);
      text('name' + i, item.name, x, top + 101, w, 50, 26, on ? ink : paper, middle);
      text('level' + i, item.level, x, top + 167, w, 58, Math.min(36, Math.floor(w / 3.3)), on ? ink : paper, middle);
    }
    box('base', 0, baseY, 1280, 720 - baseY, paper);
    text('note' + p, note, 69, 573, 570, 72, 27, ink, { bold: true });
    const x0 = 619, span = 563, duration = 1500;
    box('track', x0, 636, span, 3, 'B2CFC6');
    text('readout' + p, '本次观测     /     ' + name + '      ' + items[p].level, x0, 566, span, 48, 23, ink,
      { motion: { effect: 'wipe-right', duration, trigger: 'after' } });
    box('tip' + p, x0 - 9, 629, 18, 18, '147862', { shape: 'ellipse',
      motion: { effect: 'move', direction: 'right', distance: span, duration, ease: 'linear', trigger: 'with' } });
    return { id, title: name, background: ink, elements, ...(p ? { transition: { kind: 'morph', duration: 845 } } : {}) };
  });
}
