import { resolveType } from '../../studio/fonts.js';
import { textMetrics } from '../export/display-type.js';

// Measure advances in stage pixels. Missing glyphs degrade individually so a
// Chinese unit following a condensed Latin numeral does not widen the numeral.
function glyphMetrics(font, face, ch, size) {
  if (font) {
    try {
      const id = font.glyph(ch);
      if (id && id < font.glyphCount) {
        return { width: font.advance(id) * size / font.em, bounds: font.bounds(id) };
      }
    } catch { /* Incomplete local font tables cannot prevent validation. */ }
  }
  const em = /[\p{M}\u200B-\u200D\uFEFF]/u.test(ch) ? 0 : /[⺀-￿]|\p{Extended_Pictographic}/u.test(ch) ? 1 :
    face === 'Impact' ? ('MW'.includes(ch) ? .79 : 'IJ1 '.includes(ch) ? .32 : .54) : .55;
  return { width: size * em };
}

export function textLayout(source, theme, workspaceFonts) {
  const el = resolveType(source, theme);
  const base = el.fontSize || 18, lead = el.lineHeight || 1.25;
  const pad = el.padding ?? (el.type === 'shape' ? 8 : 4);
  const along = Math.max(1, (el.vertical ? el.h : el.w) - 2 * pad);
  const spacing = el.letterSpacing || 0;
  let minSize = Infinity, longest = 0, height = 0, lines = 0;
  let top = Infinity, bottom = -Infinity, measured = true, largest = 0, tooWide = false;
  const empty = () => ({ width: 0, count: 0, size: 0, ascent: 0, descent: 0, upper: -Infinity, lower: Infinity });
  let row = empty();
  function flush() {
    if (row.upper !== -Infinity) {
      top = Math.min(top, height + row.ascent - row.upper);
      bottom = Math.max(bottom, height + row.ascent - row.lower);
    }
    height += row.size ? row.ascent + row.descent : base * lead;
    longest = Math.max(longest, ++lines);
    row = empty();
  }
  for (const run of el.runs?.length ? el.runs : [{ text: el.text }]) {
    const size = run.fontSize || base, face = run.fontFace || el.fontFace || theme.fontFace;
    const weight = run.fontWeight ?? (run.bold === false ? 400 : (run.bold || el.bold ? 700 : el.fontWeight));
    const font = el.vertical ? null : textMetrics(face, weight, workspaceFonts);
    const baseline = size * (font?.baseline ?? .35);
    if (run.text.trim()) minSize = Math.min(minSize, size);
    for (const ch of run.text) {
      if (ch === '\n') { flush(); lines = 0; continue; }
      const { width, bounds } = glyphMetrics(font, face, ch, size);
      if (row.count && row.width + spacing + width > along + .5) flush();
      if (width > along + .5) tooWide = true;
      row.width += width + (row.count++ ? spacing : 0);
      row.size = Math.max(row.size, size);
      row.ascent = Math.max(row.ascent, size * lead / 2 + baseline);
      row.descent = Math.max(row.descent, size * lead / 2 - baseline);
      largest = Math.max(largest, size);
      if (bounds) {
        row.upper = Math.max(row.upper, bounds.top * size);
        row.lower = Math.min(row.lower, bounds.bottom * size);
      } else if (ch.trim()) measured = false;
    }
  }
  flush();
  // A display line's CSS leading can extend beyond the frame while the
  // actual glyphs still fit. Preserve interior leading, trim only the unused
  // outside space, and respect the way the renderer anchors the paragraph.
  if (measured && largest >= 36 && top !== Infinity && !el.bullets) {
    const align = el.valign || (el.type === 'shape' ? 'middle' : 'top');
    const before = Math.max(0, top), after = Math.max(0, height - bottom);
    height -= align === 'middle' ? 2 * Math.min(before, after) : align === 'bottom' ? before : after;
  }
  return { need: height + 2 * pad, minSize, longest, tooWide };
}
