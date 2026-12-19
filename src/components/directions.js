import { parseFace } from '../../studio/fonts.js';
// Art directions: one token set per direction. Components read only these
// tokens, so the same component (and the same element ids) restyles by
// switching direction. Faces are Windows faces so the PPTX opens with the
// intended type; the HTML renderer maps them to the closest local faces.
//
// Use a single set of tokens for type, colors and motion in each visual direction.
export const DIRECTIONS = {
  'copper-night': {
    id: 'copper-night',
    zh: '暖色深底，带笔画粗细对比的衬线标题，照片像夜里的工作间。铜色是唯一强调色，铜绿用于数据。',
    name: '铜夜 Copper Night',
    summary: 'Warm dark field, a serif with real stroke contrast, photographs lit like a workshop at night. Copper is the one accent; patina green is the quiet second colour for data.',
    c: { bg: '15120F', surface: '211C17', ink: 'F1ECE3', muted: 'A89F92', faint: '6F675C', line: '3B342C', accent: 'D08A4E', accentInk: 'E2A672', accent2: '7FA7A0', onAccent: '15120F', scrim: '15120F' },
    f: { display: 'Century Schoolbook', displayCJK: 'STZhongsong', text: 'Microsoft YaHei', numeral: 'Century Schoolbook' },
    displayBold: false,
    size: { display: 76, h1: 46, h2: 30, lead: 24, body: 20, small: 15, numeral: 132 },
    motion: { enter: 'rise', hero: 'settle', reveal: 'wipe-right', dur: 700, heroDur: 1600, stagger: 140 },
    radius: 0,
  },
  'bench-white': {
    id: 'bench-white',
    zh: '浅灰工作台底色，方正的技术感无衬线字体，细线和精确间距。探针黄只标最重要的一处，从不用作文字颜色。',
    name: '白台 Bench White',
    summary: 'Light bench-paper grey, a squared technical sans, hairlines and measured spacing. Probe yellow marks the one thing that matters and is never used for text; cyan is the second channel.',
    c: { bg: 'EEF0EE', surface: 'FFFFFF', ink: '15181C', muted: '59616B', faint: '8C939B', line: 'CDD2D4', accent: 'E8B500', accentInk: '7A5E00', accent2: '0B8FAD', onAccent: '15181C', scrim: 'EEF0EE' },
    f: { display: 'Bahnschrift', displayCJK: 'Microsoft YaHei', text: 'Microsoft YaHei', numeral: 'Bahnschrift' },
    displayBold: true,
    size: { display: 72, h1: 42, h2: 28, lead: 23, body: 19, small: 15, numeral: 128 },
    motion: { enter: 'fade', hero: 'wipe-right', reveal: 'wipe-right', dur: 450, heroDur: 700, stagger: 90 },
    radius: 2,
  },
  'deep-field': {
    id: 'deep-field',
    zh: '近黑的蓝灰纵深，大号细体字，照片向暗处退去。只有一个冷色发光强调色，层次靠明暗区分，不靠方框。',
    name: '深场 Deep Field',
    summary: 'Near-black blue-grey depth, large light-weight type, photographs that fall away into darkness. One cold luminous accent; layers separate by light, not by boxes.',
    c: { bg: '070B12', surface: '0F1622', ink: 'EEF3FA', muted: '8D99AB', faint: '55617A', line: '1E2939', accent: '8FD3FF', accentInk: '8FD3FF', accent2: '6F8FB0', onAccent: '070B12', scrim: '070B12' },
    f: { display: 'Segoe UI Light', displayCJK: 'Microsoft YaHei Light', text: 'Microsoft YaHei', numeral: 'Segoe UI Light' },
    displayBold: false,
    size: { display: 84, h1: 48, h2: 30, lead: 24, body: 20, small: 15, numeral: 150 },
    motion: { enter: 'rise', hero: 'settle', reveal: 'wipe-up', dur: 900, heroDur: 2200, stagger: 160 },
    radius: 0,
  },
};

// Keep type scale and motion coherent with the three original component families.
function variant(base, id, name, zh, palette, displayCJK, numeral, text = 'DengXian') {
  const [bg, surface, ink, muted, faint, line, accent, accentInk, accent2, onAccent] = palette.split(' ');
  return { ...base, id, name, zh, summary: zh,
    c: { bg, surface, ink, muted, faint, line, accent, accentInk, accent2, onAccent, scrim: bg },
    f: { display: numeral, displayCJK, numeral, text }, displayBold: false };
}
const day = DIRECTIONS['bench-white'], dusk = DIRECTIONS['copper-night'], night = DIRECTIONS['deep-field'];
for (const d of [
  variant(day, 'ink-scroll', '秋山 Ink Scroll', '适合书画与人文。题字竖排，朱印收笔，正文沿画外的留白展开。',
    'F4EBDD FFF8E9 33271F 67574A 94816B CCC0AB A13A29 8F2C1C 586247 FFF8E9', 'STXingkai', 'Georgia', 'SimSun'),
  variant(night, 'track', '竞速 On Track', '适合赛事与发布会。斜体字沿着人物运动的方向前倾，用荧光黄标出节拍。',
    '081623 102337 F8FCFF ADC2D0 7893A6 264056 D6FB42 D6FB42 62A7F6 081623', 'Microsoft YaHei', 'Bebas Neue'),
  variant(dusk, 'alpine', '暮峰 Alpine', '适合旅行与自然影像。让山脊线贯穿整页，把题名和小号地名放在天空与暗部。',
    '1D2336 343C52 FFF8EA C8C1BE 8D8A95 485269 F4B697 F4B697 94C9D0 1D2336', 'STZhongsong', 'Georgia'),
  variant(day, 'botanic', '青枝 Botanic', '适合植物、生活方式与品牌画册。大片留白托住细节，以墨绿文字呼应叶脉。',
    'F5F5F0 FFFFFF 153D2B 4B6754 76917F C6D2C4 307651 225B3D 976428 FFFFFF', 'FangSong', 'Georgia'),
  variant(night, 'neon-city', '夜行 Neon City', '适合音乐与城市故事。用冷色街景衬托暖色标题，西文压窄，保留夜景的纵深。',
    '100D24 211E39 FFF4EE D2C4DE 967FA9 392D5A FF6859 FF887D 66DDED 100D24', 'SimHei', 'Bebas Neue'),
  variant(day, 'ochre', '赤砂 Ochre', '适合专题报道与地理志。用宽幅地景划分段落，醒目的衬线数字标记行程。',
    'F2E2CF FFF3DF 412616 77503C A88164 D7B698 A83C1A 943014 58664D FFF3DF', 'STZhongsong', 'Georgia'),
]) DIRECTIONS[d.id] = d;
// Match the faces verified in Office for these styles. User-selected fonts remain untouched.
DIRECTIONS.track.displayBold = true;
DIRECTIONS.track.displayItalic = true;
DIRECTIONS['neon-city'].displayBold = true;

export function direction(id) {
  const d = DIRECTIONS[id || 'deep-field'];
  if (!d) throw new Error(`unknown art direction ${id}; use one of ${Object.keys(DIRECTIONS).join(', ')}`);
  return d;
}

/** Deck theme (set_deck) for a direction. */
export function themeFor(id) {
  const d = direction(id);
  // the direction's type system as theme roles (named faces such as "Segoe UI Light" become family + weight)
  const role = (name, bold) => { const p = parseFace(name, bold); return { face: p.fontFace, weight: p.fontWeight || (bold ? 700 : 400) }; };
  const type = { heading: role(d.f.displayCJK, d.displayBold), body: role(d.f.text), numeral: role(d.f.numeral, d.displayBold), caption: role(d.f.text) };
  return { fontFace: d.f.text, type, colors: { primary: d.c.accent2, accent: d.c.accent, text: d.c.ink, muted: d.c.muted, background: d.c.bg } };
}
