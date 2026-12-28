// Compare the visible slide in two PNG captures. Keep decoding local and
// bounded even when one of the captures comes from an external renderer.
import zlib from 'node:zlib';
import { encodePng } from '../components/png.js';

const CHANNELS = [1, 0, 3, 1, 2, 0, 4];
const PASSES = [[0,0,8,8], [4,0,8,8], [0,4,4,8], [2,0,4,4], [0,2,2,4], [1,0,2,2], [0,1,1,2]];
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_PIXELS = 12 * 1024 * 1024;
const CHANGE = 24; // Mean absolute RGB units, before normalization.

function check(ok, detail = '数据损坏或不完整') {
  if (!ok) throw new Error('PNG ' + detail);
}

// Node 20 still needs the same CRC-32 fallback as the project's PNG writer.
const crcTable = Uint32Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  return c;
});
const crc32 = zlib.crc32 ?? (bytes => {
  let c = -1;
  for (const b of bytes) c = (c >>> 8) ^ crcTable[(c ^ b) & 255];
  return (c ^ -1) >>> 0;
});

function parse(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length <= MAX_BYTES && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a', '文件无效或超过 32 MiB');
  const data = [];
  let width, height, depth, type, interlace, palette, alpha, previous;
  for (let i = 8, count = 0; i + 12 <= bytes.length; ) {
    const len = bytes.readUInt32BE(i), next = i + 12 + len;
    const tag = bytes.toString('latin1', i + 4, i + 8);
    check(++count <= 16384 && next <= bytes.length && /^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(tag));
    check(crc32(bytes.subarray(i + 4, next - 4)) === bytes.readUInt32BE(next - 4), '校验失败');
    const chunk = bytes.subarray(i + 8, next - 4);
    if (i === 8) {
      check(tag === 'IHDR' && len === 13);
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      depth = chunk[8];
      type = chunk[9];
      interlace = chunk[12];
      check(width && height && width <= 8192 && height <= 8192 && width * height <= MAX_PIXELS, '尺寸无效或过大');
      const depths = type === 0 ? [1, 2, 4, 8, 16] : type === 3 ? [1, 2, 4, 8] : [8, 16];
      check(CHANNELS[type] && depths.includes(depth) && !chunk[10] && !chunk[11] && interlace <= 1, '格式不支持');
    } else if (tag === 'PLTE') {
      check(!palette && !alpha && !data.length && type !== 0 && type !== 4 && len && len <= 768 && len % 3 === 0);
      check(type !== 3 || len <= 3 * (1 << depth));
      palette = chunk;
    } else if (tag === 'tRNS') {
      check(!alpha && !data.length && ((type === 0 && len === 2) || (type === 2 && len === 6) ||
        (type === 3 && palette && len > 0 && len <= palette.length / 3)));
      if (type !== 3) for (let k = 0; k < len; k += 2) check(chunk.readUInt16BE(k) < (1 << depth));
      alpha = chunk;
    } else if (tag === 'IDAT') {
      check((!data.length || previous === 'IDAT') && (type !== 3 || palette));
      data.push(chunk);
    } else if (tag === 'IEND') {
      check(data.length && !len && next === bytes.length);
      return { width, height, depth, type, interlace, palette, alpha, data };
    } else {
      check(/^[a-z]/.test(tag) && !['acTL', 'fcTL', 'fdAT'].includes(tag), '仅支持静态图像和标准关键数据块');
    }
    previous = tag;
    i = next;
  }
  check(false);
}

function unfilter(row, prev, stride, filter) {
  check(filter <= 4, '行过滤器无效');
  if (!filter) return;
  for (let i = 0; i < row.length; i++) {
    const a = i < stride ? 0 : row[i - stride], b = prev ? prev[i] : 0;
    if (filter === 1) row[i] += a;
    else if (filter === 2) row[i] += b;
    else if (filter === 3) row[i] += (a + b) >> 1;
    else {
      const c = prev && i >= stride ? prev[i - stride] : 0;
      const da = Math.abs(b - c), db = Math.abs(a - c), dc = Math.abs(a + b - 2 * c);
      row[i] += da <= db && da <= dc ? a : db <= dc ? b : c;
    }
  }
}

// A transparent slide is composited on white, so invisible RGB cannot produce a spurious change.
function pixels({ width, height, depth, type, interlace, palette, alpha, data }) {
  const bits = depth * CHANNELS[type], stride = Math.ceil(bits / 8), max = (1 << depth) - 1;
  const passes = (interlace ? PASSES : [[0,0,1,1]]).map(([x,y,dx,dy]) => ({
    x, y, dx, dy, size: Math.ceil(Math.ceil((width - x) / dx) * bits / 8),
  })).filter(p => p.x < width && p.y < height);
  const length = passes.reduce((n,p) => n + Math.ceil((height - p.y) / p.dy) * (1 + p.size), 0);
  const compressed = Buffer.concat(data);
  let inflated;
  try {
    inflated = zlib.inflateSync(compressed, { maxOutputLength: length, info: true });
  } catch {
    throw new Error('PNG 压缩数据损坏或超出声明尺寸');
  }
  const raw = inflated.buffer;
  check(raw.length === length && inflated.engine.bytesWritten === compressed.length);
  const rgb = Buffer.alloc(width * height * 3);
  let offset = 0;
  for (const pass of passes) {
    let prev;
    for (let y = pass.y; y < height; y += pass.dy) {
      const filter = raw[offset++];
      const row = raw.subarray(offset, offset + pass.size);
      offset += pass.size;
      unfilter(row, prev, stride, filter);
      prev = row;
      if (type === 2 && depth === 8 && !alpha && !interlace) {
        row.copy(rgb, y * width * 3);
        continue;
      }
      const sample = i => depth === 8 ? row[i] : depth === 16 ? row.readUInt16BE(i * 2)
        : (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & max;
      for (let x = pass.x, i = 0; x < width; x += pass.dx, i += CHANNELS[type]) {
        const dst = 3 * (y * width + x), first = sample(i);
        if (type === 3) {
          check(first * 3 < palette.length, '调色板索引越界');
          const opacity = (alpha?.[first] ?? 255) / 255;
          for (let c = 0; c < 3; c++) rgb[dst + c] = Math.round(255 - (255 - palette[3 * first + c]) * opacity);
        } else {
          const gray = type === 0 || type === 4;
          const green = gray ? first : sample(i + 1), blue = gray ? first : sample(i + 2);
          const transparent = alpha && first === alpha.readUInt16BE(0) &&
            (gray || (green === alpha.readUInt16BE(2) && blue === alpha.readUInt16BE(4)));
          const opacity = type >= 4 ? sample(i + CHANNELS[type] - 1) / max : transparent ? 0 : 1;
          rgb[dst] = Math.round(255 - 255 * opacity * (1 - first / max));
          rgb[dst + 1] = Math.round(255 - 255 * opacity * (1 - green / max));
          rgb[dst + 2] = Math.round(255 - 255 * opacity * (1 - blue / max));
        }
      }
    }
  }
  return rgb;
}

// Average source-pixel coverage rather than sampling a single point. A thin
// glyph in a 2x capture should still contribute at 1x regardless of its parity.
function normalize(image, w, h) {
  const src = pixels(image), sw = image.width, sh = image.height;
  if (sw === w && sh === h) return src;
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0, dst = 0; y < h; y++) {
    const top = y * sh / h, bottom = (y + 1) * sh / h;
    for (let x = 0; x < w; x++) {
      const left = x * sw / w, right = (x + 1) * sw / w;
      let r = 0, g = 0, b = 0;
      for (let sy = Math.floor(top); sy < bottom; sy++) {
        const dy = Math.min(bottom, sy + 1) - Math.max(top, sy);
        for (let sx = Math.floor(left); sx < right; sx++) {
          const weight = dy * (Math.min(right, sx + 1) - Math.max(left, sx));
          const i = (sy * sw + sx) * 3;
          r += src[i] * weight;
          g += src[i + 1] * weight;
          b += src[i + 2] * weight;
        }
      }
      const area = (right - left) * (bottom - top);
      out[dst++] = Math.round(r / area);
      out[dst++] = Math.round(g / area);
      out[dst++] = Math.round(b / area);
    }
  }
  return out;
}

// Combine neighboring dense tiles into review targets. Keep the exact extrema
// of their changed pixels, ignoring sparse, isolated antialiasing fringes.
function regions(tiles, cols, rows, w, h) {
  const groups = [];
  for (let i = 0; i < tiles.length; i++) {
    if (!tiles[i]) continue;
    let left = w, top = h, right = 0, bottom = 0, score = 0;
    const queue = [i];
    while (queue.length) {
      const n = queue.pop(), t = tiles[n];
      if (!t) continue;
      tiles[n] = null;
      left = Math.min(left, t.left); top = Math.min(top, t.top);
      right = Math.max(right, t.right); bottom = Math.max(bottom, t.bottom);
      score += t.score;
      const x = n % cols, y = Math.floor(n / cols);
      for (let yy = Math.max(0, y-1); yy <= Math.min(rows-1, y+1); yy++) {
        for (let xx = Math.max(0, x-1); xx <= Math.min(cols-1, x+1); xx++) {
          if (tiles[yy * cols + xx]) queue.push(yy * cols + xx);
        }
      }
    }
    groups.push({ score, box: { x: left / w, y: top / h, w: (right - left) / w, h: (bottom - top) / h } });
  }
  return groups.sort((a,b) => b.score - a.score).slice(0,12).map(g => g.box);
}

/** Synchronous, full-frame comparison in normalized slide coordinates.
 * meanError is the mean absolute RGB difference divided by 255, changedFraction
 * counts pixels above 24/255. Regions are in [0,1], with a top-left origin. */
export function comparePng(referenceBytes, actualBytes) {
  const ref = parse(referenceBytes), actual = parse(actualBytes);
  const width = Math.min(ref.width, actual.width), height = Math.min(ref.height, actual.height);
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  const a = normalize(ref, w, h), b = normalize(actual, w, h);
  const size = Math.ceil(Math.max(w, h) / 80), cols = Math.ceil(w / size), rows = Math.ceil(h / size);
  const tiles = Array(cols * rows).fill(null);
  let error = 0, changed = 0;
  const diff = encodePng(w, h, (x,y) => {
    const i = (y * w + x) * 3;
    const distance = Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]);
    error += distance;
    if (distance <= 3 * CHANGE) {
      const gray = 15 + Math.round((a[i] + 2*a[i+1] + a[i+2]) / 16);
      return [gray, gray + 7, gray + 12, 255];
    }
    changed++;
    const index = Math.floor(y / size) * cols + Math.floor(x / size);
    const t = tiles[index] ??= { left: x, top: y, right: x+1, bottom: y+1, count: 0, score: 0 };
    t.left = Math.min(t.left, x); t.right = Math.max(t.right, x+1);
    t.bottom = y+1; t.count++; t.score += distance;
    return [255, Math.round(187 - distance * 0.2), 32, 255];
  });
  for (let i = 0; i < tiles.length; i++) {
    const area = Math.min(size, w - i % cols * size) * Math.min(size, h - Math.floor(i / cols) * size);
    if (tiles[i] && tiles[i].count < area * 0.16) tiles[i] = null;
  }
  return { diff, meanError: error / (w * h * 765), changedFraction: changed / (w * h), regions: regions(tiles, cols, rows, w, h) };
}
/** A bounded static PNG decoder for local raster readers. */
export function decodePngRgb(bytes) {
  const image = parse(bytes);
  return {width:image.width, height:image.height, rgb:pixels(image)};
}
