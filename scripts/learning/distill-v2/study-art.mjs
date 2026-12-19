// The historical T006 illustration bakes the tutorial account seal into the
// calligraphy. Render just the four title glyphs from the original font when
// replaying that fixture. Do not modify the file or strip arbitrary artwork.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const signedTitles = new Set([
  'ad50e08277b73bdca83c45cc344342a9e16ec5b8f919ca7a727d688833e7fc63',
  'f2f66fdcfa12c96f22d0e3c981732c1ff7e07a0726c10e4d56996ffd71683272',
]);

export function readTitleArt(file, fonts) {
  const png = fs.readFileSync(file);
  if (!signedTitles.has(createHash('sha256').update(png).digest('hex'))) return png;
  const font = process.env.T006_BRUSH || path.join(fonts, 'MaShanZheng-Regular.ttf');
  if (!fs.existsSync(font)) throw new Error('For the legacy T006 fixture set T006_BRUSH to the brush font or T006_TITLE to the clean title PNG.');
  const script = fileURLToPath(new URL('./t006-title.py', import.meta.url));
  return execFileSync(process.env.ZPPT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
    [script, font, '-'], { windowsHide: true });
}

// Restrict this to the tutorial's own overlay. An @ in actual slide copy
// (an email address or an intended title, for example) is not a watermark.
export function studyElements(n, elements) {
  if (n !== 11) return elements;
  return elements.filter(e => !(e.id === 'at' && e.type === 'text' && e.text === '@不一样的PPT'));
}
