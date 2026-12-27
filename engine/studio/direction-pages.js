// Actual 1280 × 720 pages shared by the direction picker and native insertion.
// Media is resolved against the read-only gallery until inserted into a project.
const photos = {
  "space": "m-2c7d5ea736fd21.jpg",
  "mont": "m-26461d444087d1.jpg",
  "museum": "m-4926a109384f52.jpg",
  "sound": "m-07112571220a46.jpg",
  "ink": "m-0748c50c9ef68f.jpg",
  "peak": "m-0eeee9b3f3f5a6.jpg",
  "alps": "m-62d6e9518b6d61.jpg",
  "tokyo": "m-c3eaba0bb1c59b.jpg",
  "city": "m-42a5838e34716e.jpg",
  "sprint": "m-668aff24a7ab67.jpg",
  "leaf": "m-3f666d7c1270e2.jpg",
  "forest": "m-13e782f0870f25.jpg",
  "sand2": "m-ac609dca9e297e.jpg",
  "tokyo2": "m-d4567475706224.jpg"
};
export const directionOrder = ['ink-scroll', 'track', 'bench-white', 'deep-field', 'alpine', 'botanic', 'copper-night', 'neon-city', 'ochre'];

function canvas(d, title) {
  const page = { title, background: d.c.bg, elements: [] };
  const add = (type, x, y, w, h, options) => {
    const el = { id: 'p' + page.elements.length, type, x, y, w, h, ...options };
    page.elements.push(el);
    return el;
  };
  const photo = (name, x, y, w, h) => add('image', x, y, w, h, { src: photos[name], alt: title, fit: 'cover' });
  const box = (x, y, w, h, fill) => add('shape', x, y, w, h, { shape: 'rect', fill });
  const label = (text, x, y, w, fontSize, color = d.c.ink, options = {}) =>
    add('text', x, y, w, Math.ceil(fontSize * 1.2), { text, fontFace: d.f.text, color, fontSize, padding: 0, lineHeight: 1.1, valign: 'middle', ...options });
  const heading = (text, x, y, w, size, options) => label(text, x, y, w, size, d.c.ink,
    { fontFace: d.theme.type.heading.face, fontWeight: d.theme.type.heading.weight, italic: !!d.displayItalic, ...options });
  const latin = (text, x, y, w, size, color, options) => label(text, x, y, w, size, color,
    { fontFace: d.f.numeral, ...options });
  const fade = (angle, from, to, color = d.c.bg) =>
    ({ type: 'linear', angle, stops: [{ pos: 0, color, opacity: from }, { pos: 1, color, opacity: to }] });
  return { page, photo, box, heading, label, latin, fade };
}

function cover(d) {
  const { c } = d;
  const { page, photo, box, heading, label, latin, fade } = canvas(d, d.name.split(' ')[0] + ' · 封面');
  switch (d.id) {
    case 'ink-scroll':
      photo('ink', 0, 0, 885, 720);
      box(780, 0, 160, 720, fade(0, 0, 1));
      // Keep the glyphs upright in Office even on systems without vertical font metrics.
      for (const [i, ch] of [...'秋山行旅'].entries()) {
        heading(ch, 965, 67 + 126 * i, 159, 113, { h: 126, align: 'center' });
      }
      box(959, 87, 2, 452, 'B7A285');
      label('山 水 画 札 记', 919, 609, 274, 25, c.muted, { align: 'center' });
      box(1144, 504, 52, 52, c.accent);
      label('秋', 1144, 505, 52, 34, c.bg, { align: 'center', fontFace: d.f.displayCJK });
      break;
    case 'track':
      photo('sprint', 0, 0, 1280, 720);
      box(0, 0, 1280, 720, fade(90, 0, .65));
      latin('RUN    /    05:30', 70, 41, 640, 40, c.accent, { letterSpacing: 3 });
      label('城市晨跑计划', 822, 50, 381, 24, c.ink, { align: 'right', letterSpacing: 4 });
      heading('抢在日出前', 46, 359, 1072, 162, { color: c.accent, rot: -5 });
      box(73, 636, 330, 5, c.accent);
      latin('BEFORE SUNRISE', 734, 593, 471, 46, c.ink, { align: 'right', letterSpacing: 4 });
      break;
    case 'bench-white':
      photo('museum', 475, 0, 805, 720);
      box(72, 70, 86, 12, c.accent);
      latin('ARCHITECTURE   /   01', 71, 99, 390, 23, c.muted, { letterSpacing: 2 });
      heading('空间的', 61, 211, 405, 107);
      heading('尺度', 61, 343, 400, 107);
      label('从入口到展厅的光线变化', 73, 605, 392, 24);
      break;
    case 'deep-field':
      photo('space', 90, 0, 1190, 720);
      box(0, 0, 870, 720, fade(0, 1, 0));
      latin('DEEP FIELD     /     01', 86, 68, 560, 22, c.accent, { letterSpacing: 5 });
      heading('星云深处', 74, 270, 829, 122, { letterSpacing: 11 });
      label('在恒星诞生的地方', 87, 456, 650, 32, c.ink, { letterSpacing: 8 });
      box(89, 623, 105, 3, c.accent);
      latin('DUST   AND   LIGHT', 216, 608, 450, 21, c.accent, { letterSpacing: 4 });
      break;
    case 'alpine':
      photo('peak', 0, 0, 1280, 720);
      box(0, 0, 1280, 365, fade(90, .58, 0));
      box(0, 480, 1280, 240, fade(90, 0, .8));
      latin('A L P I N E     J O U R N A L', 0, 59, 1280, 24, c.ink, { align: 'center' });
      heading('群峰之上', 0, 92, 1280, 120, { letterSpacing: 24, align: 'center' });
      label('日落时分，最后一束光离开山脊。', 72, 614, 860, 27);
      latin('18:42', 900, 599, 311, 42, c.accent, { align: 'right' });
      break;
    case 'botanic':
      photo('leaf', 463, 0, 817, 720);
      box(446, 0, 246, 720, fade(0, 1, 0));
      latin('BOTANICA', 82, 70, 450, 31, c.accent, { letterSpacing: 8 });
      label('四季观察手册', 83, 121, 420, 21, c.muted, { letterSpacing: 4 });
      heading('一叶知春', 78, 260, 636, 121);
      box(82, 458, 72, 3, c.accent);
      label('橡皮树的新叶从哪里长出来？', 82, 499, 574, 28);
      latin('Ficus elastica', 83, 601, 496, 30, c.muted, { italic: true });
      break;
    case 'copper-night':
      photo('sound', 342, 0, 938, 720);
      box(340, 0, 530, 720, fade(0, 1, 0));
      latin('LISTENING ROOM', 76, 83, 565, 25, c.accentInk, { letterSpacing: 5 });
      heading('听见', 69, 189, 485, 123);
      heading('弦外之音', 68, 340, 765, 120, { textFill: { type: 'linear', angle: 90,
        stops: ['FFE6AC','BD7843','FFECBE'].map((color, i) => ({ pos: i / 2, color })) } });
      label('头戴式耳机试听笔记', 81, 595, 525, 27, c.ink, { letterSpacing: 4 });
      break;
    case 'neon-city':
      photo('tokyo', 0, 0, 1280, 720);
      box(0, 0, 1280, 720, fade(0, .66, .05));
      latin('FM    98.6', 76, 33, 660, 64, c.accent2, { letterSpacing: 4 });
      latin('MIDNIGHT', 58, 132, 1120, 190, c.ink, { textFill: 'none', textOutline: { color: 'FBE6ED', width: 2 } });
      heading('午夜频率', 65, 363, 1000, 148, { color: c.accent, letterSpacing: 9 });
      label('听见末班车之后的城市', 82, 600, 760, 25, c.ink, { letterSpacing: 5 });
      break;
    case 'ochre':
      photo('sand2', 0, 221, 1280, 499);
      latin('01', 63, 23, 198, 127, c.accentInk);
      box(271, 54, 2, 104, c.faint);
      heading('风的刻痕', 331, 43, 501, 100, { letterSpacing: 9 });
      latin('DESERT', 907, 71, 302, 32, c.ink, { align: 'right', letterSpacing: 4 });
      label('沙漠地貌考察笔记', 869, 126, 340, 23, c.muted, { align: 'right' });
      break;
  }
  return page;
}

const readings = {
  'ink-scroll': ['ink', '藏在山脚的屋舍', '山石占去大半画幅。顺着坡脚的一道浅色小径，才看见林间屋顶和一角院墙。', '近看屋舍，远看山势', 'AUTUMN'],
  track: ['sprint', '最后一公里', '前半程把呼吸稳下来。到了最后一个路口，抬头望向终点，逐步加快脚下的节奏。', '城市晨跑计划', '05:50'],
  'bench-white': ['museum', '进入展厅之前', '入口处的低檐让人放慢脚步。走进挑高的中庭，沿屋顶落下的光线把视线引向第一件展品。', '空间观察   /   入口', '02'],
  'deep-field': ['mont', '暗处也有星尘', '银河中几道暗色的裂隙，看起来像没有恒星的空白。那里聚集的尘埃遮住了远处的星光。', '夜空观察手记', '02'],
  alpine: ['alps', '沿着山脊下山', '谷底先暗下来。回望来路，草坡上只剩一条窄窄的金边，正好标出我们走过的山脊。', '山地日记   /   返程', '19:10'],
  botanic: ['forest', '从林下看光', '树冠把光筛成大小不一的斑点。沿小径往前，试着找出叶面最亮与最暗的两处。', '四季观察手册', 'II'],
  'copper-night': ['sound', '听一根弦的余音', '从指尖触弦到最后一丝振动消失，留意声音怎样变轻，再听一遍琴身带出的共鸣。', '试听笔记   /   原声吉他', '02'],
  'neon-city': ['tokyo2', '穿过十字路口', '绿灯亮了。鞋底、车铃、远处的电车，在这条斑马线上短暂交汇，又散向不同的街道。', '夜行录音   /   涩谷', '23:50'],
  ochre: ['sand2', '读一座沙丘', '先找到坡顶那条清楚的棱线。沿着两侧的明暗变化，可以分辨风从哪一边吹来。', '地貌考察笔记', '02'],
};

function interior(d) {
  const [src, title, text, kicker, num] = readings[d.id];
  const { c } = d;
  const { page, photo, box, heading, label, latin, fade } = canvas(d, title);
  const body = (x, y, w, color) => label(text, x, y, w, 29, color, { lineHeight: 1.55, h: 192, valign: 'top' });
  if (['alpine', 'track', 'neon-city'].includes(d.id)) {
    photo(src, 0, 0, 1280, 720);
    box(0, 0, 1280, 720, fade(0, .98, .06));
    latin(num, 70, 49, 600, 86, c.accent);
    label(kicker, 76, 177, 620, 23, c.ink, { letterSpacing: 3 });
    heading(title, 69, 297, 730, 85);
    body(76, 461, 550, c.ink);
  } else if (['ink-scroll', 'botanic', 'bench-white'].includes(d.id)) {
    photo(src, 63, 61, 555, 598);
    label(kicker, 683, 69, 472, 22, c.muted, { letterSpacing: 3 });
    box(685, 132, 520, 2, c.line);
    heading(title, 677, 223, 576, 73);
    body(686, 359, 510, c.ink);
    latin(num, 678, 552, 516, 67, c.accentInk, { align: 'right' });
  } else {
    photo(src, 652, 0, 628, 720);
    latin(num, 68, 39, 390, 111, c.accentInk);
    box(74, 234, 112, 5, c.accent);
    heading(title, 67, 264, 570, 74);
    body(75, 414, 492, c.ink);
    label(kicker, 76, 621, 540, 22, c.muted, { letterSpacing: 3 });
  }
  return page;
}

export function directionPages(d) {
  if (!readings[d.id]) return [];
  const pages = [cover(d), interior(d)];
  for (const p of pages) {
    let n = 0;
    for (const el of p.elements) {
      if (el.type !== 'text') continue;
      const hero = el.fontSize >= 70;
      el.motion = { effect: hero ? d.motion.hero : d.motion.enter, trigger: n ? 'with' : 'after',
        delay: n++ ? d.motion.stagger : 0, duration: hero ? d.motion.heroDur : d.motion.dur };
    }
  }
  return pages;
}
