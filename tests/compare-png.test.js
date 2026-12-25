import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodePng } from '../src/components/png.js';
import { comparePng } from '../src/export/compare-png.js';

const black = [0, 0, 0, 255], white = [255, 255, 255, 255];
const solid = (width, height, color) => encodePng(width, height, () => color);

// Generate small independent fixtures, including the RGB and multi-IDAT
// layout of real Office exports. The project writer normally emits RGBA.
function chunk(tag, content = []) {
  const b = Buffer.concat([Buffer.alloc(4), Buffer.from(tag), Buffer.from(content), Buffer.alloc(4)]);
  b.writeUInt32BE(content.length, 0);
  let crc = -1;
  for (const byte of b.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  b.writeUInt32BE((crc ^ -1) >>> 0, b.length - 4);
  return b;
}

function png(width, height, raw, { type = 2, depth = 8, interlace = 0, before = [], between = [] } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([depth, type, 0, 0, interlace], 8);
  const data = zlib.deflateSync(Buffer.from(raw));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), ...before,
    chunk('IDAT', data.subarray(0, 4)), ...between, chunk('IDAT', data.subarray(4)), chunk('IEND')]);
}

function identical(a, b) {
  const result = comparePng(a, b);
  assert.equal(result.meanError, 0);
  assert.equal(result.changedFraction, 0);
  assert.deepEqual(result.regions, []);
  return result.diff;
}

test('matches Office RGB captures to RGBA with ancillary metadata, split data and all five PNG filters', () => {
  const office = png(2, 5, [
    0, 10, 20, 30, 60, 70, 80,
    1, 10, 20, 30, 50, 50, 50,
    2,  0,  0,  0,  0,  0,  0,
    3,  5, 10, 15, 25, 25, 25,
    4,  0,  0,  0,  0,  0,  0,
  ], { before: [chunk('sRGB', [0]), chunk('gAMA', [0,0,177,143]), chunk('pHYs', [0,0,14,196,0,0,14,196,1])] });
  const rgba = encodePng(2, 5, x => x ? [60,70,80,255] : [10,20,30,255]);
  const before = Buffer.from(office);
  const heatmap = identical(office, rgba);
  assert.deepEqual(office, before);
  assert.ok(Buffer.isBuffer(heatmap));
  identical(heatmap, heatmap);
});

test('averages actual pixel coverage on a shared grid without upscaling, symmetric at unequal resolutions', () => {
  const checker = encodePng(8, 4, (x,y) => (x + y) % 2 ? white : black);
  const mid = solid(4, 2, [128,128,128,255]);
  const diff = identical(checker, mid);
  assert.equal(diff.readUInt32BE(16), 4);
  assert.equal(diff.readUInt32BE(20), 2);
  assert.deepEqual(identical(mid, checker), diff);
  const cap = identical(solid(2560, 2, white), solid(1600, 2, white));
  assert.equal(cap.readUInt32BE(16), 1280);
  assert.equal(cap.readUInt32BE(20), 2);
});

test('exact metric endpoints and tolerance separate muted variation from strong visible changes', () => {
  const dark = solid(20, 10, black);
  const all = comparePng(dark, solid(20, 10, white));
  assert.equal(all.meanError, 1);
  assert.equal(all.changedFraction, 1);
  assert.deepEqual(all.regions, [{ x: 0, y: 0, w: 1, h: 1 }]);
  const slight = comparePng(dark, solid(20, 10, [24,24,24,255]));
  assert.equal(slight.meanError, 24 / 255);
  assert.equal(slight.changedFraction, 0);
  assert.deepEqual(slight.regions, []);
  assert.notDeepEqual(slight.diff, all.diff);
  assert.equal(comparePng(dark, solid(20, 10, [255,0,0,255])).meanError, 1 / 3);
});

test('reports separate normalized boxes ranked by change, leaves single-pixel noise out of regions', () => {
  const original = solid(320, 160, white);
  const changed = encodePng(320, 160, (x,y) => (x < 40 && y < 40) ||
    (x >= 240 && y >= 80) || (x === 151 && y === 84) ? black : white);
  const result = comparePng(original, changed);
  assert.equal(result.meanError, (40 * 40 + 80 * 80 + 1) / (320 * 160));
  assert.equal(result.changedFraction, result.meanError);
  assert.deepEqual(result.regions, [
    { x: .75, y: .5, w: .25, h: .5 }, { x: 0, y: 0, w: .125, h: .25 },
  ]);
  const many = encodePng(320, 160, (x,y) => x % 16 < 8 && y < 8 ? black : white);
  assert.equal(comparePng(original, many).regions.length, 12);
});

test('handles transparency on white, packed palette and grayscale data, 16-bit grayscale and Adam7', () => {
  identical(solid(1, 1, [87,34,255,0]), solid(1, 1, white));
  identical(png(1, 1, [0,60,20,30], { before: [chunk('tRNS', [0,60,0,20,0,30])] }), solid(1, 1, white));
  identical(png(1, 1, [0,0,128], { type: 4 }), solid(1, 1, [127,127,127,255]));
  identical(png(1, 1, [0,128,128], { type: 0, depth: 16 }), solid(1, 1, [128,128,128,255]));
  const bw = encodePng(5, 1, x => x % 2 ? black : white);
  identical(png(5, 1, [0,0b10101000], { type: 0, depth: 1 }), bw);
  identical(png(5, 1, [0,0b10101000], { type: 3, depth: 1,
    before: [chunk('PLTE', [0,0,0,0,22,88]), chunk('tRNS', [255,0])] }), bw);
  const adam = png(3, 3, [0,1, 0,3, 0,7,9, 0,2, 0,8, 0,4,5,6], { type: 0, interlace: 1 });
  identical(adam, encodePng(3, 3, (x,y) => { const v = y * 3 + x + 1; return [v,v,v,255]; }));
});

test('rejects corrupt chunks, non-PNG input and compressed data inconsistent with bounded dimensions', () => {
  const good = solid(1, 1, white);
  const broken = Buffer.from(good);
  broken[broken.length - 1] ^= 1;
  for (const bad of [
    null, Buffer.from('not png'), broken, good.subarray(0,-1), Buffer.concat([good,good]),
    png(0,1,[]), png(8193,1,[]), png(8192,8192,[]), png(1,1,[5,0,0,0]),
    png(1,1,[0,0,0]), png(1,1,Buffer.alloc(100000)), png(1,1,[0,0,0,0],{ depth: 3 }),
    png(1,1,[0,0,0,0],{ before: [chunk('FAKE')] }), png(1,1,[0,0,0,0],{ before: [chunk('acTL')] }),
    png(1,1,[0,0,0,0],{ between: [chunk('tEXt')] }), png(1,1,[0,1],{ type: 3 }),
    png(1,1,[0,1],{ type: 3, before: [chunk('PLTE', [0,0,0])] }),
  ]) {
    assert.throws(() => comparePng(good, bad), /PNG/);
    assert.throws(() => comparePng(bad, good), /PNG/);
  }
});
