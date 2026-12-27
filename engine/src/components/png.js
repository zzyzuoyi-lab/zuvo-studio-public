// Tiny PNG encoder for generated scrims (gradient overlays that keep text
// readable on photographs). No dependencies; output is a data: URI that the
// deck accepts as an image src and the PPTX exporter embeds as a picture.
import zlib from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePng(w, h, rgbaAt) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = rgbaAt(x, y);
      raw.set([r, g, b, a], y * (w * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const smooth = (t) => t * t * (3 - 2 * t);
/**
 * Gradient scrim as a data URI. `to` = the side that is fully covered
 * ('left' | 'right' | 'top' | 'bottom'); alpha eases from `a1` there to `a0`
 * on the opposite side, with a smoothstep so no band is visible.
 */
export function scrim(hex, to = 'left', a1 = 0.92, a0 = 0) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const horiz = to === 'left' || to === 'right';
  const N = 256, w = horiz ? N : 4, h = horiz ? 4 : N;
  const png = encodePng(w, h, (x, y) => {
    const p = (horiz ? x : y) / (N - 1);
    const t = to === 'left' || to === 'top' ? 1 - p : p;
    return [r, g, b, Math.round(255 * (a0 + (a1 - a0) * smooth(t)))];
  });
  return `data:image/png;base64,${png.toString('base64')}`;
}
