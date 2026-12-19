// APP-018: visual material pipeline — search open-licence images, fetch them into the
// project with provenance, and report honestly what image tools exist on this machine.
//
// Search sources need no key: Openverse (openverse.org, CC-licensed and public-domain
// works from many collections) and Wikimedia Commons. Provenance (URL, author, licence,
// time, sha256, use) is kept with the asset and on the element; it is never drawn on the
// slide (task book §10).
import crypto from 'node:crypto';
import { libraryFetch } from './library-fetch.js';
import { screenImage, watermarkSignal } from './watermark.js';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from '../export/effects.js';
import { PACKAGE_VERSION } from '../identity.js';

const UA = `zuoyi-ppt/${PACKAGE_VERSION} (local desktop app)`;
const MAX_BYTES = 20 * 1024 * 1024;
const OPEN = /^(cc0|pdm|public ?domain|cc[- ]by(-sa)?([- ][\d.]+)?)$/i; // reusable commercially with attribution at most
const MIME_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg' };
const noUtm = (u) => { try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (k.startsWith('utm_')) x.searchParams.delete(k); return x.href; } catch { return u; } };
const stripHtml = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);

export class ImageError extends Error { constructor(code, message) { super(message); this.code = code; } }

async function getJson(url, { fetchImpl = libraryFetch, timeout = 15000 } = {}) {
  const r = await fetchImpl(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new ImageError('SOURCE_FAILED', `${new URL(url).host} answered ${r.status}`);
  return r.json();
}

async function openverse(q, { license, limit, fetchImpl }) {
  const u = new URL('https://api.openverse.org/v1/images/');
  u.searchParams.set('q', q);
  u.searchParams.set('page_size', String(Math.min(20, limit))); // anonymous clients: at most 20 a page (more answers 401)
  if (license === 'commercial') u.searchParams.set('license_type', 'commercial');
  const j = await getJson(u.href, { fetchImpl });
  return (j.results || []).map((x) => ({
    id: `openverse:${x.id}`, source: 'openverse', provider: x.provider || x.source || null, title: stripHtml(x.title) || null,
    url: x.url, thumb: x.thumbnail || x.url, landing: x.foreign_landing_url || null,
    width: x.width || null, height: x.height || null, mime: x.filetype ? `image/${x.filetype === 'jpg' ? 'jpeg' : x.filetype}` : null,
    creator: stripHtml(x.creator) || null,
    license: x.license ? (['cc0', 'pdm'].includes(x.license) ? (x.license === 'pdm' ? 'Public domain' : 'CC0') : `CC ${x.license.toUpperCase()}${x.license_version ? ` ${x.license_version}` : ''}`) : null,
    license_url: x.license_url || null,
    attribution_required: !['cc0', 'pdm'].includes(String(x.license || '').toLowerCase()),
  }));
}

async function wikimedia(q, { license, limit, fetchImpl }) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k, v] of Object.entries({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: String(Math.min(40, limit)), prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '640' })) u.searchParams.set(k, v);
  const j = await getJson(u.href, { fetchImpl });
  const pages = Object.values(j.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return pages.map((p) => {
    const ii = p.imageinfo?.[0];
    if (!ii) return null;
    const md = ii.extmetadata || {};
    const lic = md.LicenseShortName?.value || null;
    return {
      id: `wikimedia:${p.pageid}`, source: 'wikimedia', provider: 'Wikimedia Commons', title: stripHtml(md.ObjectName?.value || p.title.replace(/^File:/, '')),
      // very large originals: Commons' cached 1920 px rendition is plenty for a slide and kinder to the servers
      ...(ii.width > 2400 && ii.thumburl && /\/\d+px-/.test(ii.thumburl) && !/\.(svg|tiff?)/i.test(ii.url)
        ? { url: ii.thumburl.replace(/\/\d+px-/, '/1920px-').replace(/\?.*$/, ''), original: noUtm(ii.url), width: 1920, height: Math.round(ii.height * 1920 / ii.width) }
        : { url: noUtm(ii.url), width: ii.width || null, height: ii.height || null }),
      thumb: noUtm(ii.thumburl || ii.url), landing: ii.descriptionurl || null, mime: ii.mime || null,
      creator: stripHtml(md.Artist?.value) || null, license: lic, license_url: md.LicenseUrl?.value || null,
      attribution_required: md.AttributionRequired?.value === 'true',
    };
  }).filter(Boolean).filter((x) => license !== 'commercial' || (x.license && OPEN.test(x.license.trim())));
}

/**
 * Search open-licence images. Results are candidates: the caller still judges relevance,
 * authenticity and crop space before using one.
 */
export async function searchImages(q, { source = 'all', license = 'commercial', min_width = 1000, limit = 20, fetchImpl = libraryFetch } = {}) {
  q = String(q || '').trim().slice(0, 200);
  if (!q) throw new ImageError('INVALID', 'q (what to look for) is required');
  const want = source === 'all' ? ['openverse', 'wikimedia'] : [source];
  const run = { openverse, wikimedia };
  const errors = [];
  const lists = await Promise.all(want.map(async (s) => {
    if (!run[s]) { errors.push({ source: s, message: 'unknown source' }); return []; }
    try { return await run[s](q, { license, limit, fetchImpl }); } catch (e) { errors.push({ source: s, message: e.message }); return []; }
  }));
  // interleave sources, drop small and duplicate files
  const out = [], seen = new Set();
  let filtered = 0;
  for (let i = 0; out.length < limit && lists.some((l) => l[i]); i++) {
    for (const l of lists) {
      const x = l[i];
      if (!x || !x.url || seen.has(x.url)) continue;
      if (x.width && x.width < min_width) continue;
      if (watermarkSignal([x.title,x.url,x.provider].join(' '))) { filtered++; continue; }
      seen.add(x.url); out.push(x);
      if (out.length >= limit) break;
    }
  }
  return { query: q, license, min_width, results: out, errors, filtered };
}

// Commons throttles direct downloads of original files hard (429) but serves its cached
// renditions freely: /commons/a/ab/F.jpg -> /commons/thumb/a/ab/F.jpg/1920px-F.jpg.
export function commonsRendition(href, width = 1920) {
  const m = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+\.(?:jpe?g|png|webp|tiff?))$/i.exec(String(href).split('?')[0]);
  if (!m) return null;
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${m[3]}/${width}px-${m[3]}${/\.tiff?$/i.test(m[3]) ? '.jpg' : ''}`;
}

/** Download an image over HTTPS: bytes, type, size, sha256. */
export async function downloadImage(url, { fetchImpl = libraryFetch, timeout = 30000 } = {}) {
  let u;
  try { u = new URL(url); } catch { throw new ImageError('INVALID', 'url is not a URL'); }
  if (u.protocol !== 'https:') throw new ImageError('INVALID', 'only https:// image URLs are fetched');
  let r;
  for (let attempt = 0; ; attempt++) { // a busy source (429/503) gets two short, polite retries
    r = await fetchImpl(u.href, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
    if (!(r.status === 429 || r.status === 503) || attempt >= 2) break;
    const wait = Math.min(5, Number(r.headers.get('retry-after')) || 1 + attempt * 2);
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
  const rendition = r.status === 429 ? commonsRendition(u.href) : null;
  if (rendition) { // the original is throttled; Commons' 1920 px rendition of the same file is not
    r = await fetchImpl(rendition, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  }
  if (r.status === 429) throw new ImageError('RATE_LIMITED', `${u.host} is limiting requests right now; try again in a minute`);
  if (!r.ok) throw new ImageError('FETCH_FAILED', `${u.host} answered ${r.status}`);
  const mime = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!MIME_EXT[mime]) throw new ImageError('UNSUPPORTED_TYPE', `not an image this app can place (${mime || 'no content-type'})`);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new ImageError('TOO_LARGE', 'image is larger than 20 MB');
  const chunks = [];
  let received = 0;
  for await (const chunk of r.body) {
    received += chunk.byteLength;
    if (received > MAX_BYTES) throw new ImageError('TOO_LARGE', 'image is larger than 20 MB');
    chunks.push(chunk);
  }
  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new ImageError('UNSUPPORTED_TYPE','empty image');
  const size = mime === 'image/svg+xml' ? null : imageSize(buf);
  return { buf, mime, ext: MIME_EXT[mime], width: size?.w || null, height: size?.h || null, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

// Thumbnails for the Studio search grid come through the local server (the Studio's CSP
// allows images from itself only), and only from the search sources' own image hosts.
const THUMB_HOSTS = /^(api\.openverse\.org|upload\.wikimedia\.org|thumb\.wikimedia\.org|[a-z0-9-]+\.staticflickr\.com|live\.staticflickr\.com)$/;
export async function fetchThumb(url, { fetchImpl = libraryFetch } = {}) {
  let u;
  try { u = new URL(url); } catch { throw new ImageError('INVALID', 'bad thumbnail url'); }
  if (u.protocol !== 'https:' || !THUMB_HOSTS.test(u.hostname)) throw new ImageError('FORBIDDEN', 'thumbnails only from the search sources');
  const d = await downloadImage(u.href, { fetchImpl, timeout: 15000 });
  if (d.buf.length > 4 * 1024 * 1024) throw new ImageError('TOO_LARGE', 'thumbnail too large');
  return d;
}

/** Provenance for an asset: required fields by kind, filled with what the fetch measured. */
export function assetProvenance(p = {}, measured = {}) {
  const out = { ...p };
  if (measured.sha256) out.sha256 = measured.sha256;
  if (measured.url && !out.url) out.url = measured.url;
  if (!out.retrieved) out.retrieved = new Date().toISOString();
  if (out.kind === 'generated' && (!out.tool || !out.prompt)) throw new ImageError('INVALID', 'a generated image needs provenance.tool (model / tool) and provenance.prompt');
  if (out.kind === 'photo' && !out.url && !out.source) throw new ImageError('INVALID', 'a photo needs provenance.url or provenance.source');
  return out;
}

/** Append to the project's asset provenance log (assets/provenance.jsonl). */
export function recordAssetProvenance(assetsDir, src, provenance) {
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.appendFileSync(path.join(assetsDir, 'provenance.jsonl'), JSON.stringify({ asset: src, ...provenance }) + '\n');
}

// What this machine can really do. Generation is reported per tool with the reason it is
// or is not available; nothing here pretends a generator exists.
export const PROCESSING = ['blur', 'crop', 'fit', 'clip (ellipse / roundRect / custom path)', 'radius', 'opacity', 'brightness', 'contrast', 'grayscale', 'duotone', 'transparentColor (one colour keyed out)', 'softEdge', 'shadow', 'layer + motion (parallax)'];
export async function imageCapabilities({ fetchImpl = libraryFetch, env = process.env, probe = true } = {}) {
  const ping = async (url) => {
    if (!probe) return { ok: null };
    const t = Date.now();
    try { const r = await fetchImpl(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(6000) }); return { ok: r.ok, ms: Date.now() - t }; } catch (e) { return { ok: false, error: e.message }; }
  };
  const [ov, wm] = await Promise.all([
    ping('https://api.openverse.org/v1/images/?q=sea&page_size=1'),
    ping('https://commons.wikimedia.org/w/api.php?action=query&format=json&meta=siteinfo'),
  ]);
  const gen = [
    { id: 'openai-images', name: 'OpenAI Images (gpt-image)', available: false, reason: env.OPENAI_API_KEY ? 'OPENAI_API_KEY is set, but no adapter is built or verified in this version' : 'no OPENAI_API_KEY on this machine' },
    { id: 'gemini-image', name: 'Google Gemini image', available: false, reason: env.GEMINI_API_KEY || env.GOOGLE_API_KEY ? 'a Google key is set, but no adapter is built or verified in this version' : 'no GEMINI_API_KEY / GOOGLE_API_KEY on this machine' },
  ];
  return {
    search: [{ id: 'openverse', name: 'Openverse', ...ov }, { id: 'wikimedia', name: 'Wikimedia Commons', ...wm }],
    watermark_screening: { metadata:true, local_ocr:process.platform==='win32' ? 'attempted_on_fetch' : 'unavailable',
      action:'skip suspected sources and try the next licensed candidate. Check the final crop yourself.' },
    generate: gen,
    generate_available: gen.some((g) => g.available),
    agent_tools: 'An agent may have its own image generator (for example a Codex or ChatGPT image tool). The server cannot see it. If you have one, generate the file there and bring it in with zppt_add_image, provenance {kind: "generated", tool, prompt}.',
    process: PROCESSING,
    not_available: [
      'background removal / subject cut-out (needs a segmentation model; none is installed). transparentColor removes one flat colour only.',
      'AI upscaling and inpainting',
    ],
    rules: 'Real evidence (people, labs, hardware, places, news) needs a real source, not a generated image. Never generate charts, data, text or logos. Keep provenance off the slide.',
  };
}

// Input order is the agent's relevance ranking. No rejected files are stored.
export async function pickCandidate(candidates, { download = downloadImage, screen = screenImage, minWidth = 0 } = {}) {
  const skipped = [];
  const deadline = Date.now() + 36000;
  for (const [i, item] of candidates.slice(0, 5).entries()) {
    if (Date.now() >= deadline) break;
    if (!item?.url) { skipped.push({ index:i, reason:'missing_url' }); continue; }
    const reason = watermarkSignal([item.title, item.url, item.provider].join(' '));
    if (reason) { skipped.push({ index:i, reason }); continue; }
    try {
      const image = await download(item.url, { timeout: candidates.length > 1 ? 8000 : 30000 });
      if (minWidth && (!image.width || image.width < minWidth)) {
        skipped.push({index:i,reason:'too_small'}); continue;
      }
      const scan = await screen(image);
      if (scan.status === 'suspected') { skipped.push({index:i,reason:scan.reason}); continue; }
      return { item, image, scan, skipped };
    } catch (error) {
      if (candidates.length === 1) throw error;
      skipped.push({index:i,reason:error.code || 'fetch_failed'});
    }
  }
  throw new ImageError('NO_SUITABLE_IMAGE', 'No usable image. Search again or generate a clean alternative. ' +
    skipped.map(s => s.index + '=' + s.reason).join(', '));
}
