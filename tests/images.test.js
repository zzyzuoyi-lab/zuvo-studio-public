// APP-018: image search, fetch with provenance, honest capability report, picture adjustments.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { searchImages, downloadImage, assetProvenance, imageCapabilities } from '../src/assets/images.js';
import { Store } from '../src/runtime/store.js';
import { newDeck, applyBatch } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';
import { parsePptx } from '../src/import/pptx.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const json = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
// Recorded response shapes of the two public APIs (fields this code reads).
const OPENVERSE = { results: [
  { id: 'ov1', title: 'Anglerfish', url: 'https://live.example/ov1.jpg', thumbnail: 'https://api/thumb/ov1', foreign_landing_url: 'https://flickr/ov1', width: 3000, height: 2000, filetype: 'jpg', creator: 'NOAA Photo Library', license: 'by', license_version: '2.0', license_url: 'https://creativecommons.org/licenses/by/2.0/', provider: 'flickr' },
  { id: 'ov2', title: 'tiny', url: 'https://live.example/ov2.jpg', width: 300, height: 200, license: 'cc0' },
] };
const COMMONS = { query: { pages: {
  11: { pageid: 11, index: 1, title: 'File:Melanocetus.jpg', imageinfo: [{ url: 'https://upload.wikimedia.org/m.jpg', thumburl: 'https://upload.wikimedia.org/t.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Melanocetus.jpg', width: 1483, height: 887, mime: 'image/jpeg', extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: '<a href="x">R. Mintern</a>' }, AttributionRequired: { value: 'false' } } }] },
  12: { pageid: 12, index: 2, title: 'File:NC.jpg', imageinfo: [{ url: 'https://upload.wikimedia.org/nc.jpg', width: 4000, height: 3000, mime: 'image/jpeg', extmetadata: { LicenseShortName: { value: 'CC BY-NC 4.0' } } }] },
} } };
const fakeFetch = async (url) => {
  const u = String(url);
  if (u.startsWith('https://api.openverse.org/')) return json(OPENVERSE);
  if (u.startsWith('https://commons.wikimedia.org/')) return json(COMMONS);
  if (u === 'https://img.example/a.png') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
  if (u === 'https://img.example/page.html') return new Response('<html>', { headers: { 'content-type': 'text/html' } });
  return new Response('no', { status: 404 });
};

test('search: both sources, licence filter, size filter, normalised fields', async () => {
  const r = await searchImages('anglerfish', { fetchImpl: fakeFetch });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.results.map((x) => x.id), ['openverse:ov1', 'wikimedia:11'], 'small files and non-commercial licences are dropped');
  const [a, b] = r.results;
  assert.equal(a.license, 'CC BY 2.0');
  assert.equal(a.creator, 'NOAA Photo Library');
  assert.equal(b.creator, 'R. Mintern', 'HTML stripped from Commons artist');
  assert.equal(b.attribution_required, false);
  const any = await searchImages('anglerfish', { fetchImpl: fakeFetch, license: 'any' });
  assert.ok(any.results.some((x) => x.id === 'wikimedia:12'));
  const broken = await searchImages('x', { fetchImpl: async () => new Response('down', { status: 503 }) });
  assert.equal(broken.results.length, 0);
  assert.equal(broken.errors.length, 2, 'a source that fails is reported, not hidden');
});

test('fetch: https images only, measured, provenance enforced', async () => {
  await assert.rejects(downloadImage('http://img.example/a.png', { fetchImpl: fakeFetch }), /only https/);
  await assert.rejects(downloadImage('https://img.example/page.html', { fetchImpl: fakeFetch }), /not an image/);
  const d = await downloadImage('https://img.example/a.png', { fetchImpl: fakeFetch });
  assert.equal(d.width, 1);
  assert.equal(d.sha256.length, 64);
  assert.throws(() => assetProvenance({ kind: 'generated', tool: 'x' }), /needs provenance.tool .* and provenance.prompt/);
  assert.throws(() => assetProvenance({ kind: 'photo' }), /needs provenance.url/);
  const p = assetProvenance({ kind: 'photo', author: 'NOAA', license: 'CC BY 2.0' }, { sha256: d.sha256, url: 'https://img.example/a.png' });
  assert.equal(p.url, 'https://img.example/a.png');
  assert.ok(p.retrieved);
});

test('capabilities: generators are reported unavailable with a reason, never assumed', async () => {
  const c = await imageCapabilities({ fetchImpl: fakeFetch, env: {}, probe: true });
  assert.equal(c.generate_available, false);
  assert.ok(c.generate.every((g) => g.available === false && g.reason));
  assert.ok(c.not_available.some((x) => /background removal/.test(x)));
  assert.ok(c.search.every((s) => s.ok === true));
  const withKey = await imageCapabilities({ fetchImpl: fakeFetch, env: { OPENAI_API_KEY: 'x' }, probe: false });
  assert.equal(withKey.generate_available, false, 'a key alone is not a working, verified adapter');
});

test('project: added image goes to assets with sha256 and a provenance log entry', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-img-'));
  const p = new Store(root).create({ id: 'img', title: 'img' });
  const r = p.addImage({ data: PNG.toString('base64'), name: 'texture.png', provenance: { kind: 'generated', tool: 'test-generator', prompt: '深海微光纹理' } });
  assert.match(r.src, /^assets\/texture-[0-9a-f]{8}\.png$/);
  assert.equal(r.provenance.kind, 'generated');
  const log = fs.readFileSync(path.join(root, 'img', 'assets', 'provenance.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(log[0].asset, r.src);
  assert.equal(log[0].sha256, r.sha256);
  assert.throws(() => p.addImage({ data: PNG.toString('base64'), provenance: { kind: 'generated' } }), /tool/);
});

test('picture adjustments: validated, exported natively, imported back', async () => {
  const A = { kind: 'human', id: 't' };
  const el = { id: 'im', type: 'image', x: 0, y: 0, w: 400, h: 300, src: 'data:image/png;base64,' + PNG.toString('base64'), crop: { l: 0.1, r: 0.2, t: 0.05 }, contrast: 0.3, brightness: -0.2, grayscale: true, transparentColor: 'ffffff', duotone: ['0b2740', 'a8d8ff'] };
  const deck = applyBatch(newDeck({ id: 'p' }), { actor: A, ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: el }] }).deck;
  assert.throws(() => applyBatch(deck, { actor: A, ops: [{ op: 'update_element', element_id: 'im', props: { crop: { l: 0.6, r: 0.5 } } }] }), /less than 0\.5 %/);
  assert.throws(() => applyBatch(deck, { actor: A, ops: [{ op: 'update_element', element_id: 'im', props: { contrast: 2 } }] }), /contrast/);
  const buf = await exportPptx(deck);
  const xml = await (await JSZip.loadAsync(buf)).file('ppt/slides/slide1.xml').async('string');
  assert.match(xml, /<a:srcRect l="10000" t="5000" r="20000" b="0"\/>/);
  assert.match(xml, /<a:lum bright="-20000" contrast="30000"\/>/);
  assert.match(xml, /<a:grayscl\/>/);
  assert.match(xml, /<a:duotone><a:srgbClr val="0B2740"\/><a:srgbClr val="A8D8FF"\/><\/a:duotone>/);
  assert.match(xml, /<a:clrChange><a:clrFrom><a:srgbClr val="FFFFFF"\/>/);
  const back = (await parsePptx(buf)).slides[0].elements.find((e) => e.type === 'image');
  assert.deepEqual(back.crop, { l: 0.1, t: 0.05, r: 0.2 });
  assert.equal(back.contrast, 0.3);
  assert.equal(back.grayscale, true);
  assert.deepEqual(back.duotone, ['0B2740', 'A8D8FF']);
  assert.equal(back.transparentColor, 'FFFFFF');
});

test('a throttled Commons original falls back to its cached 1920 px rendition', async () => {
  const { downloadImage, commonsRendition } = await import('../src/assets/images.js');
  const orig = 'https://upload.wikimedia.org/wikipedia/commons/f/f6/Riftia_tube_worm_colony_Galapagos_2011.jpg';
  assert.equal(commonsRendition(orig), 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Riftia_tube_worm_colony_Galapagos_2011.jpg/1920px-Riftia_tube_worm_colony_Galapagos_2011.jpg');
  assert.equal(commonsRendition('https://example.org/a.jpg'), null);
  const seen = [];
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  const fetchImpl = async (u) => { seen.push(u); return u.includes('/thumb/') ? new Response(png, { status: 200, headers: { 'content-type': 'image/png' } }) : new Response('slow down', { status: 429, headers: { 'retry-after': '0' } }); };
  const d = await downloadImage(orig, { fetchImpl });
  assert.equal(d.mime, 'image/png');
  assert.ok(seen.at(-1).includes('/thumb/f/f6/'), 'fetched the rendition');
});

test('client and CLI reach the image routes (no doubled /api prefix)', async () => {
  const { startServer } = await import('../src/server.js');
  const { client } = await import('../src/client.js');
  const os = await import('node:os'); const fsm = await import('node:fs'); const pathm = await import('node:path');
  const home = fsm.mkdtempSync(pathm.join(os.tmpdir(), 'zppt-imgcli-'));
  const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false });
  try {
    const c = client({ url: `http://127.0.0.1:${srv.server.address().port}`, token: srv.token });
    const caps = await c.imageCapabilities();
    assert.ok(caps.search, 'capabilities answered');
    await assert.rejects(c.searchImages(''), (e) => !/unknown endpoint/.test(e.message));
  } finally { await srv.close(); }
});
