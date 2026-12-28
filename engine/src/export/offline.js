// Share the live presenter and renderers without a server, sign-in or service token.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RuntimeError } from '../runtime/deck.js';
import { bundledFaces } from '../../studio/typefaces/catalog.js';

const files = ['table-style.js','chart-model.js','chart-render.js','cover-type.js','path.js','office-presets.js','office-preview.js','office-transitions.js','motion.js','scenario.js','render.js','fonts.js','locale.js','en.js','cli-en.js','typefaces/catalog.js','present.js'];
const mime = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',webp:'image/webp',gif:'image/gif',
  mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime'};
const resource = name => new URL('../../studio/'+name,import.meta.url);
const read = name => fs.readFileSync(resource(name),'utf8');
const json = data => JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('&','\\u0026');
const asModule = src => 'data:text/javascript;base64,'+Buffer.from(src).toString('base64');

export function offlineHtml(source, resolve) {
  if (!source.slides.length) throw new RuntimeError('INVALID','请先添加页面。');
  const media = new Map(), seen = new Map(), aliases = new Map();
  const embed = src => {
    if (!src || src.startsWith('data:')) return src;
    if (aliases.has(src)) return aliases.get(src);
    const file = resolve(src);
    const type = mime[path.extname(src).slice(1).toLowerCase()];
    if (!file || !type) throw new RuntimeError('INVALID','存在丢失或不支持的媒体，请先检查项目素材。');
    const bytes=fs.readFileSync(file);
    const hash=crypto.createHash('sha256').update(bytes).digest('hex');
    if (!seen.has(hash)) {
      const id = 'asset-'+media.size;
      media.set(id,`<script type="application/octet-stream" id="${id}" data-mime="${type}">${bytes.toString('base64')}</script>`);
      seen.set(hash,id);
    }
    aliases.set(src,seen.get(hash));
    return seen.get(hash);
  };
  const deck = {size:source.size,theme:structuredClone(source.theme),slides:source.slides.map(slide=>{
    const {id,background,transition,elements}=structuredClone(slide);
    if (background?.image) background.image=embed(background.image);
    for (const el of elements) {
      delete el.provenance; delete el.model3d; delete el.rev; delete el.name;
      if (el.src) el.src=embed(el.src);
      if (el.textFill?.type==='picture') el.textFill.src=embed(el.textFill.src);
      if (el.poster) el.poster=embed(el.poster);
    }
    return {id,background,transition,elements};
  })};
  // Do not include project history, notes, original paths, workspace fonts or credentials.
  const imports = {};
  const deckText=json(deck);
  const faces = bundledFaces.filter(f=>deckText.includes(JSON.stringify(f.face))).map(f=>({
    ...f, file:'data:font/ttf;base64,'+fs.readFileSync(resource('typefaces/'+f.file)).toString('base64'),
    license:read('typefaces/'+path.posix.dirname(f.file)+'/OFL.txt'),
  }));
  for (const name of files) {
    const src = name === 'typefaces/catalog.js' ? 'export const bundledFaces = '+json(faces)+';'
      : read(name).replace(/from (['"])\.\//g,'from $1zuvo/');
    imports['zuvo/'+name] = asModule(src);
  }
  const shell = read('present.html')
    .replace('<meta name="zppt-token" content="__ZPPT_TOKEN__">',`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'">`)
    .replace('<link rel="stylesheet" href="/studio/slide.css">',()=>'<style>'+read('slide.css')+'</style>')
    .replace(' · Esc 退出','');
  return shell.replace('<script type="module" src="/studio/present.js"></script>', () =>
    `<script type="application/json" id="offlineDeck">${deckText}</script>${[...media.values()].join('')}
    <script type="importmap">${json({imports})}</script><script type="module">import 'zuvo/present.js';</script>`);
}
