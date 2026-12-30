#!/usr/bin/env node
// zuoyi-ppt server: Runtime + live event stream + agent bridge + Studio.
// Binds 127.0.0.1 only. Every /api call needs the per-install token, which the
// Studio page receives same-origin and CLI/MCP clients read from .zppt/server.json.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {chartWorkbook} from './runtime/extract.js';
import {pdfPrinter} from './export/pdf.js';
import {videoWarnings} from './export/video-profile.js';
import {prepareExport} from './export/queue.js';
import {qualityService} from './export/quality.js';
import { commitStage } from './runtime/live.js';
import { Store, parsePptxChecked, PREVIEW_MARK } from './runtime/store.js';
import { importLimits } from './import/pptx.js';
import { AgentRegistry, CAPABILITIES, TASK_TYPES } from './runtime/agents.js';
import { RuntimeError } from './runtime/deck.js';
import { searchImages, imageCapabilities, fetchThumb, ImageError } from './assets/images.js';
import {composeVisual,visualInput} from './runtime/visual-composer.js';
import { screenshotSlide, reviewVisuals } from './render/screenshot.js';
import { serverInfoPath, defaultHome, homeId } from './config.js';
import { directPlan } from './runtime/creation-questions.js';
import { checkRelease } from './app/releases.js';
import { PACKAGE_VERSION } from './identity.js';
import { bindingsFor,catalogOps,visualCatalog,nativePart } from './components/parts.js';
import { builtComponent } from './runtime/component-evidence.js';
import { CATALOG, KINDS, build } from './components/catalog.js';
import { samples, CATALOG_ZH } from './components/samples.js';
import { DIRECTIONS, themeFor } from './components/directions.js';
import { attachmentLimits, ACCEPT } from './runtime/attachments.js';
import { templateRoutes } from './hub/routes.js';
import { resourceChoice } from './runtime/resource-choice.js';
import { resolveBrief } from './runtime/motion-brief.js';
import { createShowcase } from './showcase.js';
import { wakeCodex } from './app/codex-wake.js';
import { attachmentName } from '../studio/export-names.js';
import { saveCopy } from './app/save-copy.js';
import { ApiAgent } from './bridge/api-agent.js';
import { cliWriter } from './bridge/cli-agent.js';
import { prepareJobImages } from './bridge/image-generation.js';
import { interactivePackages } from './export/interactive-package.js';
import { StudioDsh, dshState } from './bridge/studio-dsh.js';
import { StudioAntigravity } from './bridge/antigravity.js';
import { findCli } from './bridge/cli-discovery.js';
import { WorkspaceFonts } from './app/workspace-fonts.js';
import { StudioCodex, codexState } from './bridge/studio-codex.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO = path.join(ROOT, 'studio');
const MIME = { '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.json': 'application/json', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

// The Studio's one agent (0.1 Beta: Codex). ZPPT_STUDIO_TARGET=any brings back the agent picker.
// Use native backpressure and HTTP byte ranges for seeking through local video.
// ETags are evaluated only after the same project/asset access checks as a full read.
export function sendFile(req, res, file, mime, extra={}) {
  const { size,mtimeMs } = fs.statSync(file);
  const etag = '"' + size.toString(16) + '-' + mtimeMs.toString(16) + '"';
  const headers = { 'content-type':mime, 'cache-control':'private, no-cache', 'accept-ranges':'bytes',
    'x-content-type-options':'nosniff', etag, ...extra };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304,headers); res.end(); return;
  }
  const raw = req.headers.range;
  const range = raw && (!req.headers['if-range'] || req.headers['if-range'] === etag) &&
    /^bytes=(\d*)-(\d*)$/.exec(raw.trim());
  let start=0, end=size-1;
  if (range) {
    if (range[1]) {
      start=Number(range[1]);
      if (range[2]) end=Math.min(end,Number(range[2]));
    } else start=Math.max(0,size-Number(range[2]));
    if (!size || !Number.isSafeInteger(start) || start>end) {
      res.writeHead(416, { ...headers, 'content-range':'bytes */'+size });
      res.end(); return;
    }
    headers['content-range']=`bytes ${start}-${end}/${size}`;
  }
  res.writeHead(range ? 206 : 200, { ...headers,'content-length':end-start+1 });
  if (!size) {res.end();return;}
  const stream=fs.createReadStream(file,{start,end});
  res.once('close',()=>stream.destroy());
  stream.once('error',err=>res.destroy(err));
  stream.pipe(res);
}

export function studioConfig(env = process.env) {
  const t = env.ZPPT_STUDIO_TARGET === undefined ? 'codex' : String(env.ZPPT_STUDIO_TARGET).trim();
  if (!t || t === 'any') return { target_agent_id: null, target_name: null };
  return { target_agent_id: t, target_name: env.ZPPT_STUDIO_TARGET_NAME || ({ codex: 'Codex', 'deepseek-harness': 'DeepSeek Harness' }[t] || t) };
}

export function startServer({ port = 4317, home = defaultHome(), projectsDir, host = '127.0.0.1', fallbackToFreePort = false, windowTracker = null, chooseSave, writeInfo = true, onShutdown = null, studio = studioConfig(), pinned = false, recipeGate = true, communityUrl = process.env.ZUVO_HUB_URL, createCodex, createDsh, createAgy, updates, editorReady } = {}) {
  const instance = crypto.randomUUID();
  let reviewing=false;
  async function inspectVisuals(project,slides,assets){
    if(reviewing)throw new RuntimeError('INVALID','正在审稿，请等待本次完成。');
    const baseRevision=project.deck.revision;
    reviewing=true;
    try{
      const data=await reviewVisuals({port:server.address().port,project:project.id,slides,assets});
      if(data.revision!==project.deck.revision || data.revision!==baseRevision)
        throw new RuntimeError('STALE_REVISION','页面发生变化，请重新审稿。');
      return data;
    }finally{reviewing=false;}
  }
  const apiAgent = new ApiAgent(undefined,async(project,assets)=>(await inspectVisuals(project,[],assets)).assets);
  const codex = new StudioCodex(home, () => info, createCodex);
  const workspaceFonts = new WorkspaceFonts(home);
  const interactions = interactivePackages(workspaceFonts);
  const printer=pdfPrinter(workspaceFonts);
  const dsh = new StudioDsh(home, () => info, createDsh);
  const agy = new StudioAntigravity(home,()=>info,createAgy,projectsDir||path.join(home,'projects'));
  const builtins = ['codex','deepseek-harness'].includes(studio.target_agent_id);
  const hid = homeId(home);
  let skillVersion = null;
  try { skillVersion = fs.readFileSync(path.join(ROOT, 'skills', 'zuoyi-ppt', 'VERSION'), 'utf8').trim(); } catch { /* skill not shipped */ }
  const registry = new AgentRegistry({ file: path.join(home, '.zppt', 'agents.json'), skillVersion });
  const store = new Store(projectsDir || path.join(home, 'projects'), { registry, recipeGate, workspaceFonts });
  const sweeper = setInterval(() => { try { store.sweep(); } catch (e) { console.error('sweep', e); } }, 5000);
  sweeper.unref();
  // Reuse the previous token so open Studio tabs and agents reconnect after a restart.
  let token = null;
  try { if (writeInfo) token = JSON.parse(fs.readFileSync(serverInfoPath(home), 'utf8')).token; } catch { /* first start */ }
  if (typeof token !== 'string' || token.length < 20) token = crypto.randomBytes(18).toString('base64url');

  const send = (res, code, body, headers = {}) => {
    const isBuf = Buffer.isBuffer(body);
    res.writeHead(code, { 'content-type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    res.end(isBuf ? body : JSON.stringify(body));
  };
  const sendErr = (res, err) => {
    if (err instanceof RuntimeError) {
      const code = { DELIVERY_COPY: 422, STAGE_IN_FLIGHT: 409, FEEDBACK_PENDING: 409, NOT_FOUND: 404, STALE_REVISION: 409, UNDO_CONFLICT: 409, REVERT_CONFLICT: 409, JOB_ACTIVE: 409, BRIEF_REQUIRED: 428, DESIGN_PLAN_REQUIRED: 428, RECIPE_REQUIRED: 428, RECIPE_NOT_LOADED: 428, RECIPE_NOT_APPLIED: 409, PLAN_CLOSED: 409, SCOPE_VIOLATION: 403, LOCKED: 423, JOB_CLOSED: 409, JOB_CLAIMED: 409, JOB_NOT_CLAIMED: 409, JOB_NOT_YOURS: 403, LEASE_LOST: 409, FORBIDDEN: 403, EXISTS: 409, NOTHING_TO_UNDO: 409, NOTHING_TO_REDO: 409, TOO_LARGE: 413, TOO_MANY: 413, UNSUPPORTED_TYPE: 415, RATE_LIMITED: 429, CANCELLED: 499, FETCH_FAILED: 502, SOURCE_FAILED: 502, TYPE_MISMATCH: 415, ATTACHMENT_IN_USE: 409, CORRUPT: 500 }[err.code] || 400;
      return send(res, code, { error: err.toJSON() });
    }
    console.error(err);
    send(res, 500, { error: { code: 'INTERNAL', message: String(err.message || err) } });
  };
  const readBody = (req, limit = 25 * 1024 * 1024) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    // Over the limit: stop keeping data but drain the rest, so the client still gets the error response.
    let over = false;
    req.on('data', (c) => { n += c.length; if (over) return; if (n > limit) { over = true; chunks.length = 0; reject(new RuntimeError('INVALID', 'body too large')); } else chunks.push(c); });
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
  // Raw-body upload with the file name in x-zppt-filename (URI-encoded); size checked before reading.
  const readUpload = async (req, limit, what) => {
    let name;
    try { name = decodeURIComponent(String(req.headers['x-zppt-filename'] || '')); } catch { throw new RuntimeError('INVALID', 'bad x-zppt-filename'); }
    const tooBig = () => new RuntimeError('TOO_LARGE', `${what}超过上限 ${Math.round(limit / 1048576)} MB`);
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) { req.resume(); throw tooBig(); }
    try { return { name, body: await readBody(req, limit) }; } catch (e) { if (e.code === 'INVALID') throw tooBig(); throw e; }
  };
  // The tutorial reproduction decks ship in previews/tutorials/ (scripts/pack_tutorial_previews.mjs).
  // They are installed as hidden projects (tut-b1 → tut-preview-b1) the first time the library opens,
  // and again whenever the pack changes; they never show in the project list.
  const PACK = path.join(ROOT, 'previews', 'tutorials');
  const previewId = (project) => project.replace(/^tut-/, 'tut-preview-');
  const installPreviews = () => {
    let pack;
    try { pack = JSON.parse(fs.readFileSync(path.join(PACK, 'pack.json'), 'utf8')); } catch { return new Set(); }
    const ready = new Set();
    for (const { id } of pack.projects || []) {
      const pid = previewId(id), dir = path.join(store.root, pid), mark = path.join(dir, PREVIEW_MARK);
      try {
        if (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8').trim() === pack.version) { ready.add(id); continue; }
        // Never replace a user project whose id happens to match a new preview.
        if (fs.existsSync(dir) && !fs.existsSync(mark)) continue;
        store.projects.delete(pid);
        fs.rmSync(dir, { recursive: true, force: true });
        fs.cpSync(path.join(PACK, id), dir, { recursive: true });
        fs.writeFileSync(mark, pack.version);
        ready.add(id);
      } catch { /* one broken deck must not take the library down */ }
    }
    return ready;
  };
  // Only a directory marked by this endpoint may be reset. An existing user
  // project can have the same slug, including one imported from a PPTX.
  const PRACTICE = 'tutorial-practice';
  const PRACTICE_MARK = '.tutorial-practice';
  const pathInfo = (file) => fs.lstatSync(file, { throwIfNoEntry: false });
  const isPractice = (dir) => pathInfo(dir)?.isDirectory() && pathInfo(path.join(dir, PRACTICE_MARK))?.isFile();
  const practiceProject = () => {
    let id = PRACTICE, dir = path.join(store.root, id);
    for (let suffix = 2; pathInfo(dir) && !isPractice(dir); suffix++) {
      id = `${PRACTICE}-${suffix}`;
      dir = path.join(store.root, id);
    }
    if (isPractice(dir)) {
      store.projects.delete(id);
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const p = store.create({ id, title: '教程练习' });
    fs.writeFileSync(path.join(dir, PRACTICE_MARK), '', { flag: 'wx' });
    const pic = (proj, prefix) => {
      const d = path.join(PACK, proj, 'assets'), f = fs.readdirSync(d).find((x) => x.startsWith(prefix));
      return p.addAsset(f.replace(/-[0-9a-f]{8}(\.\w+)$/, '$1'), fs.readFileSync(path.join(d, f)));
    };
    const bg = pic('tut-b1', 'bg-dusk'), photo = pic('tut-b2', 'forest5');
    const add = (element) => ({ op: 'add_element', slide_id: 'tp_s1', element });
    const card = (id, x, fill, text) => add({ id, type: 'shape', shape: 'roundRect', x, y: 400, w: 240, h: 170, radius: 18, fill, text, fontSize: 30, bold: true, color: '1B1B1B', align: 'center', valign: 'middle' });
    p.apply({ actor: { kind: 'human', id: 'studio' }, summary: '教程练习项目', ops: [
      { op: 'set_deck', props: { title: '教程练习' } },
      { op: 'add_slide', slide_id: 'tp_s1' },
      add({ id: 'tp_bg', type: 'image', src: bg, x: 0, y: 0, w: 1280, h: 720, fit: 'cover', alt: '暮色中的山与湖面' }),
      add({ id: 'tp_title', type: 'text', x: 80, y: 64, w: 760, h: 80, text: '跟着点一遍', fontSize: 56, bold: true, color: 'FFFFFF' }),
      add({ id: 'tp_sub', type: 'text', x: 80, y: 152, w: 760, h: 40, text: '这是练习用的项目，随便改，不影响你的作品。', fontSize: 22, color: 'E8ECF2' }),
      card('tp_card1', 80, 'F2B544', '选择'), card('tp_card2', 360, '8ED1C0', '编辑'), card('tp_card3', 640, 'E2725B', '动画'),
      add({ id: 'tp_photo', type: 'image', src: photo, x: 960, y: 360, w: 240, h: 240, fit: 'cover', radius: 20, alt: '林间风景' }),
    ] });
    p.undoStack = []; p.redoStack = [];
    return { project: id, slide_id: 'tp_s1' };
  };
  // Finished studies are immutable, shared across workspaces and never installed as projects.
  const gallery = createShowcase(ROOT, home);
  const motionLibrary = () => {
    const examples = gallery.catalog();
    let runs = [];
    try { runs = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/learning/ppt-tutorials/reproduction/manifest.json'), 'utf8')).runs || []; } catch { /* no reproductions here */ }
    const have = installPreviews();
    const previewOf = (tutorials) => {
      for (const t of tutorials) for (const run of runs) {
        const ids = run.pages?.[t];
        if (!ids?.length || !have.has(run.project)) continue;
        const project = previewId(run.project), slides = store.get(project).deck.slides;
        // the manifest names slides s01…; batch projects prefix them (b2s01)
        const at = ids.filter((id) => /^[a-z]{1,3}\d{2}$/.test(id)).map((id) => slides.findIndex((s) => s.id === id || new RegExp(`^b\\d${id}$`).test(s.id))).filter((i) => i >= 0);
        if (at.length) return { project, slide: Math.min(...at) + 1, to: Math.max(...at) + 1, tutorial: t };
      }
      return null;
    };
    const recipes = store.recipes.index().filter((r) => r.category !== 'base' && r.category !== 'community').map((r) => {
      const tutorials = [...new Set((r.sources || []).map((s) => /^zuoyi-ppt@T\d{3}$/.test(s)?s.split('@')[1]:String(s).split('@')[0]).filter((s) => /^T\d{3}$/.test(s)))];
      const studies = tutorials.flatMap(t => examples.get(t) || []);
      return { id: r.id, title: r.title, category: r.category, summary: r.summary, page_types: r.page_types, status: r.status, tutorials, studies, preview: previewOf(tutorials) };
    });
    return { recipes, previews: recipes.filter((r) => r.preview || r.studies.length).length };
  };
  // The client went away (cancel button, closed tab) before we answered: stop long work.
  const abortOn = (req, res) => {
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort(); });
    return ac.signal;
  };
  const readJson = async (req, limit) => {
    const b = await readBody(req, limit);
    if (!b.length) return {};
    try { return JSON.parse(b.toString('utf8')); } catch { throw new RuntimeError('INVALID', 'body is not valid JSON'); }
  };
  // The presenter may be framed by the Studio itself (设计库 → 动画 previews); nothing else frames anything.
  const hub = templateRoutes({home,store,send,readBody,readJson,communityUrl});
  const serveStatic = (res, file, { frameSelf = false } = {}) => {
    if (!file.startsWith(STUDIO + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: { code: 'NOT_FOUND', message: 'not found' } });
    let body = fs.readFileSync(file);
    if (file.endsWith('.html')){
      let html=body.toString('utf8').replace('__ZPPT_TOKEN__',token);
      if(windowTracker && path.basename(file)==='index.html')
        html=html.replace('</head>','<meta name="zuvo-window-tracker" content="lite"></head>');
      body=Buffer.from(html);
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': file.endsWith('.ttf') ? 'private, max-age=86400' : 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors ${frameSelf ? "'self'" : "'none'"}` });
    res.end(body);
  };

  const quality=qualityService({home,workspaceFonts,token,port:()=>server.address().port});
  let pendingWrites=0;
  function updateBusy(){
    if(pendingWrites || reviewing || windowTracker?.count>1 || [...apiAgent.pending.values()].some(p=>p.expires>Date.now()))return true;
    store.list();
    for(const p of store.projects.values()){
      if(p.jobs.some(j=>['queued','blocked','assigned','claimed','running'].includes(j.status)))return true;
      if([p.codex,p.dsh,p.agy].some(s=>s && !s.closed && (s.active||s.changing||s.greeting||['working','connecting'].includes(s.phase))))return true;
    }
    return false;
  }
  const server = http.createServer(async (req, res) => {
    try {
      // DNS-rebinding guard: only answer requests addressed to loopback.
      const hostHeader = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostHeader)) return send(res, 421, { error: { code: 'BAD_HOST', message: 'loopback only' } });
      const url = new URL(req.url, `http://${req.headers.host}`);
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return serveStatic(res, path.join(STUDIO, 'index.html'));
      if (req.method === 'GET' && url.pathname === '/render') return serveStatic(res, path.join(STUDIO, 'render.html'));
      if (req.method === 'GET' && url.pathname === '/present') return serveStatic(res, path.join(STUDIO, 'present.html'), { frameSelf: true });
      if (req.method === 'GET' && url.pathname === '/refs') return serveStatic(res, path.join(STUDIO, 'refs.html'));
      if (req.method === 'GET' && url.pathname === '/showcase') return serveStatic(res, path.join(STUDIO, 'showcase.html'));
      if (req.method === 'GET' && parts[0] === 'studio') return serveStatic(res, path.resolve(STUDIO, ...parts.slice(1)));
      if (parts[0] !== 'api') return send(res, 404, { error: { code: 'NOT_FOUND', message: 'not found' } });
      // /api/health needs no token: the launcher uses it to tell this install's server
      // (same home_id, pid and instance as .zppt/server.json) from anything else on the port.
      if (parts[1] === 'health' && parts.length === 2 && req.method === 'GET') return send(res, 200, { ok: true, app: 'zuoyi-ppt', version: PACKAGE_VERSION, api: 1, pid: process.pid, instance, home_id: hid, ...(updates?{updates:updates.status().kind}:{}) });

      const given = req.headers['x-zppt-token'] || url.searchParams.get('token');
      if (!given || given.length !== token.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token))) {
        return send(res, 401, { error: { code: 'UNAUTHORIZED', message: 'missing or bad x-zppt-token' } });
      }

      if(parts[1]==='updates'){
        if(parts.length!==3 || req.method!=='POST' || req.headers['x-zppt-client']!=='studio' ||
           !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host)
          return send(res,403,{error:{code:'FORBIDDEN',message:'请在本机 Studio 中检查更新。'}});
        const action=parts[2];
        if(action==='started')return send(res,200,{result:editorReady?.()});
        if(!updates && action==='check')return send(res,200,await checkRelease(PACKAGE_VERSION));
        if(!updates || !['check','status','download','cancel','apply'].includes(action))
          return send(res,404,{error:{code:'NOT_FOUND',message:'该版本请通过下载页升级。'}});
        const body=['download','apply'].includes(action)?await readJson(req,512):{};
        // No client-supplied URL, path, command line or verification key.
        if(!body || Object.keys(body).some(key=>key!=='version'))
          return send(res,400,{error:{code:'INVALID',message:'请重新检查版本。'}});
        return send(res,200,await updates.command(action,body,updateBusy));
      }
      if(updates && !['HEAD','GET'].includes(req.method)){
        if(updates.locked)return send(res,409,{error:{code:'BUSY',message:'正在重启更新，请稍后重试。'}});
        pendingWrites++;
        res.once('close',()=>{pendingWrites--;});
      }
      if(windowTracker && parts.length===2 && parts[1]==='window' && req.method==='GET')
        return windowTracker.attach(res);
      if(parts[1]==='chart-workbook'&&parts.length===2&&req.method==='POST'){
        try{return send(res,200,{sheets:await chartWorkbook(await readBody(req,8*1024*1024))})}
        catch(err){return send(res,400,{error:{code:'INVALID',message:'读取工作簿失败。'+err.message}})}
      }
      if (parts[1] === 'fonts') return await workspaceFonts.route(req,res,parts,send,readBody);
      // /api/refs/<batch>: local-only reference review (licensed previews never leave this machine)
      if (parts[1] === 'refs') {
        const batch = parts[2] || '';
        if (!/^[a-z0-9-]{1,40}$/.test(batch)) throw new RuntimeError('INVALID', 'bad batch');
        const rdir = path.join(home, 'references', 'renders', batch);
        const fbFile = path.join(home, 'references', 'feedback', `${batch}.json`);
        const readJsonFile = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
        if (!parts[3] && req.method === 'GET') return send(res, 200, { meta: readJsonFile(path.join(rdir, 'meta.json'), {}), index: readJsonFile(path.join(rdir, 'index.json'), {}), feedback: readJsonFile(fbFile, {}) });
        if (parts[3] === 'img' && req.method === 'GET') {
          if (!/^[A-Za-z0-9_-]{1,40}$/.test(parts[4] || '') || !/^(cover|sheet|\d{2})\.(jpg|png)$/.test(parts[5] || '')) throw new RuntimeError('NOT_FOUND', 'no such image');
          const f = path.join(rdir, parts[4], parts[5]);
          if (!f.startsWith(rdir + path.sep) || !fs.existsSync(f)) throw new RuntimeError('NOT_FOUND', 'no such image');
          return send(res, 200, fs.readFileSync(f), { 'content-type': parts[5].endsWith('.png')?'image/png':'image/jpeg', 'cache-control': 'private, max-age=3600' });
        }
        if (parts[3] === 'feedback' && req.method === 'POST') {
          const b = await readJson(req);
          if (!/^[A-Za-z0-9_-]{1,40}$/.test(b.deck || '')) throw new RuntimeError('INVALID', 'bad deck');
          if (b.rating != null && !['like', 'meh', 'no'].includes(b.rating)) throw new RuntimeError('INVALID', 'bad rating');
          const pages = Array.isArray(b.pages) ? b.pages.filter((n) => Number.isInteger(n) && n > 0 && n < 200) : [];
          const all = readJsonFile(fbFile, {});
          all[b.deck] = { rating: b.rating ?? null, pages, note: String(b.note || '').slice(0, 4000), updated_at: new Date().toISOString() };
          fs.mkdirSync(path.dirname(fbFile), { recursive: true });
          fs.writeFileSync(fbFile + '.tmp', JSON.stringify(all, null, 1)); fs.renameSync(fbFile + '.tmp', fbFile);
          return send(res, 200, { ok: true });
        }
        throw new RuntimeError('NOT_FOUND', 'unknown refs route');
      }
      // /api/shutdown: graceful stop, for the Stop launcher (token required)
      if (parts[1] === 'shutdown' && req.method === 'POST') {
        send(res, 202, { ok: true, pid: process.pid, instance });
        setImmediate(() => shutdown('api'));
        return;
      }
      // /api/components: the component catalog and art directions (read-only)
      // Design library previews (task book §7.1): every component built with sample content
      // in one direction, so the Studio can render real pages to choose from.
      if (parts[1] === 'components' && parts[2] === 'preview' && req.method === 'GET') {
        const dir = DIRECTIONS[url.searchParams.get('direction')] ? url.searchParams.get('direction') : 'deep-field';
        const want = (url.searchParams.get('kinds') || '').split(',').filter((k) => KINDS.includes(k) || Object.hasOwn(visualCatalog,k));
        const S = samples(dir);
        const pages = (want.length ? want : KINDS).map((kind) => {
          if(Object.hasOwn(visualCatalog,kind)){
            const item=visualCatalog[kind];
            if(kind.startsWith('pitch-')||kind.startsWith('jury-'))return {kind,name:item.name,relation:item.relation,slots:item.slots,background:item.background,elements:[]};
            const elements=nativePart(kind,'pv',kind==='part-study'?{key:url.searchParams.get('key')||'063.02'}:{});
            return {kind,name:item.name,relation:item.relation,background:item.background||'071D40',elements};
          }
          const els = build(kind, { id: 'pv', direction: dir, data: S[kind] });
          return { kind, name: CATALOG[kind].name, relation: CATALOG[kind].relation, avoid: CATALOG[kind].avoid, use_zh: CATALOG_ZH[kind]?.[0], avoid_zh: CATALOG_ZH[kind]?.[1], background: DIRECTIONS[dir].c.bg, elements: els };
        });
        return send(res, 200, { direction: dir, theme: themeFor(dir), pages });
      }
      if (parts[1] === 'components' && req.method === 'GET') {
        return send(res, 200, { kinds: [...KINDS,...Object.keys(visualCatalog)], catalog:{...CATALOG,...visualCatalog}, directions: Object.fromEntries(Object.entries(DIRECTIONS).map(([k, d]) => [k, { ...d, theme: themeFor(k) }])) });
      }
      // Which agent-facing entry point made this call (observed, not declared).
      const transport = ['mcp', 'cli', 'bridge', 'studio'].includes(req.headers['x-zppt-client']) ? req.headers['x-zppt-client'] : 'http';
      // /api/agents: the server-wide Agent Registry (ADR-004)
      // Tutorial technique library (Task 37): INDEX for routing, full bodies with proof of loading.
      // 设计库 → 动画: every tutorial technique, with the in-app reproduction slides that play it
      // (built by docs/learning/ppt-tutorials/reproduction; local projects, not shipped).
      if (parts[1] === 'templates') return await hub.handle(req,res,url,parts,transport);
      if (parts[1] === 'showcase' && req.method === 'GET' && parts.length === 3) {
        const name = parts[2];
        if (/^(?:t\d{3}(?:-[a-z]+)?\.(?:json|jpg)|m-[0-9a-f]{14}\.(?:jpg|png|webp|mp4))$/.test(name)) {
          const file = gallery.file(name);
          if (fs.existsSync(file)) return sendFile(req, res, file, MIME[path.extname(file)]);
        }
        return send(res, 404, { error: { code: 'NOT_FOUND', message: 'unknown study' } });
      }
      if (parts[1] === 'motion-library' && req.method === 'GET') return send(res, 200, motionLibrary());
      if (parts[1] === 'tutorial' && parts[2] === 'practice' && req.method === 'POST') return send(res, 201, practiceProject());
      if (parts[1] === 'recipes') {
        if (parts.length === 2 && req.method === 'GET') { if (url.searchParams.get('reload')) store.recipes.reload(); return send(res, 200, { recipes: store.recipes.index() }); }
        if (parts[2] === 'load' && req.method === 'POST') {
          const b = await readJson(req);
          const actor = b.actor || {};
          if (actor.kind !== 'agent' || !actor.id) throw new RuntimeError('INVALID', 'recipes are loaded by an agent (actor.kind = agent)');
          registry.touch(actor.id, { transport });
          return send(res, 200, { recipes: store.recipes.load(b.ids, actor.id) });
        }
      }
      if (parts[1] === 'agents') {
        if (parts.length === 2 && req.method === 'GET') return send(res, 200, { agents: registry.list(), skill: { name: 'zuoyi-ppt', version: skillVersion }, capabilities: CAPABILITIES, task_types: TASK_TYPES });
        if (parts[2] === 'register' && req.method === 'POST') {
          const b = await readJson(req);
          const v = registry.register(b);
          registry.touch(v.agent_id, { transport, session_id: b.session_id });
          return send(res, 200, registry.view(registry.get(v.agent_id)));
        }
        if (parts[2] && parts[3] === 'heartbeat' && req.method === 'POST') {
          const b = await readJson(req);
          registry.touch(parts[2], { name: b.name, state: b.state, session_id: b.session_id, transport });
          return send(res, 200, registry.view(registry.get(parts[2])));
        }
        if (parts[2] && parts[3] === 'verify' && req.method === 'POST') {
          const b = await readJson(req);
          if (b.actor?.kind !== 'human') throw new RuntimeError('FORBIDDEN', 'only the user records a verified capability (actor.kind must be "human")');
          return send(res, 200, registry.verify(parts[2], b.capability, b.evidence, b.actor.id));
        }
        if (parts[2] && parts.length === 3 && req.method === 'GET') {
          const a = registry.get(parts[2]);
          if (!a) throw new RuntimeError('NOT_FOUND', `agent ${parts[2]} is not registered`);
          return send(res, 200, registry.view(a));
        }
        throw new RuntimeError('NOT_FOUND', 'unknown agents route');
      }
      // The creation sheet can check an installation before any project exists.
      // Only locate files here. Running a CLI requires a separate Studio action.
      if (url.pathname==='/api/cli-agent/status' && req.method==='POST') {
        if (!builtins || !req.headers['x-zppt-token'] || transport!=='studio' ||
            req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请在本机 Studio 中检测助手。');
        const input=await readJson(req,8192);
        if(input.provider==='agy'){
          res.setHeader('Cache-Control','no-store');
          return send(res,200,{installed:!!findCli('agy')});
        }
        const cli=cliWriter(input.provider,{token,path:input.path,home,projectsDir:store.root,refresh:input.refresh===true});
        res.setHeader('Cache-Control','no-store');
        return send(res,200,await cli.status);
      }
      // /api/import/pptx: a new project from a PowerPoint file (ADR-008).
      // APP-018 image pipeline: capabilities and open-licence search (no project needed)
      if (parts[1] === 'images' && parts[2] === 'capabilities' && req.method === 'GET') return send(res, 200, await imageCapabilities());
      if (parts[1] === 'images' && parts[2] === 'thumb' && req.method === 'GET') {
        try { const d = await fetchThumb(url.searchParams.get('url')); return send(res, 200, d.buf, { 'content-type': d.mime, 'cache-control': 'private, max-age=600', 'content-security-policy': "default-src 'none'; sandbox" }); }
        catch (e) { if (e instanceof ImageError) throw new RuntimeError(e.code, e.message); throw e; }
      }
      if (parts[1] === 'images' && parts[2] === 'search' && req.method === 'GET') {
        const q = url.searchParams;
        try { return send(res, 200, await searchImages(q.get('q'), { source: q.get('source') || 'all', license: q.get('license') || 'commercial', min_width: Number(q.get('min_width')) || 1000, limit: Math.min(40, Number(q.get('limit')) || 20) })); }
        catch (e) { if (e instanceof ImageError) throw new RuntimeError(e.code, e.message); throw e; }
      }
      if(url.pathname==='/api/import/html'&&req.method==='POST'){
        if(transport!=='studio'||!req.headers['x-zppt-token']||req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('INVALID','请在 Studio 中导入 HTML。');
        const body=await readJson(req,128*1024*1024);
        if(req.aborted||res.destroyed)return;
        return send(res,201,store.importHtml(body));
      }
      if (parts[1] === 'import' && parts[2] === 'pptx' && !parts[3] && req.method === 'POST') {
        const signal = abortOn(req, res);
        const { name, body } = await readUpload(req, importLimits().file_bytes, '文件');
        const r = await store.importPptx(body, { filename: name, id: url.searchParams.get('id') || undefined, title: url.searchParams.get('title') || undefined, signal });
        return send(res, 201, r);
      }
      // /api/projects
      if (parts[1] !== 'projects') return send(res, 404, { error: { code: 'NOT_FOUND', message: 'unknown endpoint' } });
      if (parts.length === 2) {
        if (req.method === 'GET') return send(res, 200, { projects: store.list(),
          ...(transport==='studio' && url.searchParams.get('trash')==='1'?{trash:store.trashed(),...(pinned?{pinned:true}:{})}:{}) });
        if (req.method === 'POST') { const b = await readJson(req); const p = store.create(b); return send(res, 201, p.snapshot()); }
      }
      if(parts.length===4&&parts[2]==='trash'&&parts[3]==='purge-all'&&req.method==='POST'){
        if(transport!=='studio'||!req.headers['x-zppt-token']||req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请从本机 Studio 的项目菜单操作。');
        const b=await readJson(req,1024*1024);
        if(b?.permanent!==true)throw new RuntimeError('INVALID','请确认清空最近删除。');
        return send(res,200,store.emptyTrash(b.records));
      }
      if(parts.length===4 && ['trash','restore','purge'].includes(parts[3]) && req.method==='POST'){
        if(transport!=='studio'||!req.headers['x-zppt-token']||req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请从本机 Studio 的项目菜单操作。');
        const b=await readJson(req,1024);
        if(b?.confirm!==parts[2])throw new RuntimeError('INVALID','请核对文稿。');
        if(parts[3]==='purge'){
          if(b.permanent!==true)throw new RuntimeError('INVALID','请确认彻底删除。');
          return send(res,200,store.purge(parts[2],b.key));
        }
        return send(res,200,parts[3]==='trash'?store.trash(parts[2],b.revision):store.restore(parts[2],b.key));
      }
      const project = store.get(parts[2]);
      interactions.watch(project);
      const sub = parts[3];
      const m = req.method;
      if (sub==='interaction' && parts.length===4) {
        if (m==='GET')return send(res,200,interactions.status(project));
        if (m!=='POST'||transport!=='studio'||!req.headers['x-zppt-token']||req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请在 Studio 内导出交互包。');
        const {revision}=await readJson(req,2048);
        return send(res,200,await interactions.ready(project,revision));
      }

      if (!sub && m === 'GET') return send(res, 200, { ...project.snapshot(), codex: codexState(project), dsh: dshState(project), agy:builtins?agy.state(project):undefined, materials:project.materials.publicInfo(), practice: !!isPractice(project.dir), studio: { ...studio, attachments: { limits: project.attachments.limits, accept: ACCEPT } } });

      if(sub==='quality'){
        if(m==='GET' && parts.length===7 && ['office.png','studio.png','diff.png'].includes(parts[6]))
          return sendFile(req,res,quality.file(project,parts[4],parts[5],parts[6]),'image/png',{'cache-control':'no-store'});
        if(m!=='POST'||transport!=='studio'||!req.headers['x-zppt-token']||req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请从本机 Studio 发起审查。');
        if(parts.length===4){
          const input=await readJson(req,2048);
          return send(res,200,await quality.run(project,input,abortOn(req,res)));
        }
        if(parts.length===7 && parts[6]==='compare'){
          const reference=await readBody(req,32*1024*1024);
          return send(res,200,await quality.compare(project,parts[4],parts[5],reference));
        }
        throw new RuntimeError('NOT_FOUND','未找到审查记录。');
      }
      if(sub==='resource-choice' && parts.length===4 && m==='POST'){
        const b=await readJson(req,32768);
        const field=k=>typeof b?.[k]==='string'?b[k].slice(0,3000):'';
        return send(res,200,resourceChoice(project.deck,{theme:field('theme'),instruction:field('instruction'),
          copy:field('copy'),media:field('media'),single:b?.single===true}));
      }
      if(sub==='materials' && parts.length===4 && m==='POST'){
        if(transport!=='studio' || !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请从本机 Studio 选择素材目录。');
        const b=await readJson(req,16384), dir=project.materials;
        if(b.action==='detach'){dir.detach();return send(res,200,{source:null});}
        if(b.action==='bind')await dir.bind(b.dir);
        else if(b.action==='refresh'){dir.ensure(b.ref);await dir.bind(dir.binding.dir,true);}
        else if(b.action==='attach'||b.action==='asset'){
          const {item,bytes,type}=await dir.fileData(b.ref,b.file_id,project.attachments.limits.file_bytes);
          return send(res,201,b.action==='asset'?project.importMedia(item.name,bytes,type):await project.attachments.add(bytes,item.name));
        }else if (b.action!=='list')throw new RuntimeError('INVALID','未知素材操作');
        const source=dir.info();
        const list=source?await dir.list(source.ref,b):{items:[],total:0};
        return send(res,200,{...list,source:dir.info()});
      }
      if(sub==='save-copy' && parts.length===4 && m==='POST'){
        if (transport!=='studio' || !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','只能由本机 Studio 的保存窗口选择文件位置。');
        const signal=abortOn(req,res);
        const existing=req.headers['x-zuvo-export']==='existing';
        const issues=existing||/\.(?:txt|pptx|ppsx|pdf|html)$/i.test(req.headers['x-zppt-filename']||'')?project.deliveryIssues():[];
        if(issues.length)throw new RuntimeError('DELIVERY_COPY',issues[0].message,{issues});
        const {name,body}=await readUpload(req,existing?1:640*1024*1024,'导出文件');
        return send(res,200,await saveCopy({home,project,name,bytes:existing?null:body,choose:chooseSave,signal}));
      }
      if ((sub === 'api-agent' || sub === 'cli-agent') && parts.length === 4 && m === 'POST') {
        if (!builtins || !req.headers['x-zppt-token'] || transport !== 'studio' ||
            req.headers.origin !== 'http://' + req.headers.host)
          throw new RuntimeError('FORBIDDEN', '请在本机 Studio 中使用 API。');
        const signal = abortOn(req,res);
        const input = await readJson(req, 32768);
        if (input.action==='propose' && input.animation_brief)
          input.animation_brief=resolveBrief(input.animation_brief,motionLibrary(),gallery,project.deck,input.instruction,['slide','selection'].includes(input.scope?.kind));
        const cli = sub === 'cli-agent' ? cliWriter(input.provider,{token,path:input.path,refresh:input.refresh===true,home,projectDir:project.dir,projectsDir:store.root}) : null;
        res.setHeader('Cache-Control','no-store');
        if(cli && input.action==='login' && input.interactive===true && input.provider==='doubao'){
          // Only the requesting, authenticated Studio window receives the temporary QR.
          res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','x-content-type-options':'nosniff'});
          const emit=value=>{if(!signal.aborted&&!res.destroyed)res.write(JSON.stringify(value)+'\n');};
          try{
            emit({phase:'starting'});
            const state=await cli.connect(signal,true,undefined,qr=>emit({qr}),()=>emit({phase:'verifying'}));
            emit({state});
          }catch{emit({state:{reason:'login_failed'}});}
          return res.end();
        }
        const result = await apiAgent.handle(project, input, signal, cli);
        return send(res, 200, result);
      }
      if(sub==='agy-session' && parts.length===4 && m==='POST'){
        if(!builtins || transport!=='studio' || !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host)
          throw new RuntimeError('FORBIDDEN','请在本机 Studio 中连接 Agent。');
        const {action,selection,path:chosen,from,confirm,chat}=await readJson(req,24576);
        res.setHeader('Cache-Control','no-store');
        if(action==='chat'){
          if(typeof chat!=='string'||!chat.trim()||chat.length>6000||chat.includes(token))
            throw new RuntimeError('INVALID','请检查对话内容。');
          if(!project.agy || project.agy.closed)throw new RuntimeError('INVALID','请先连接 Antigravity。');
          const reply=await project.agy.utilityTurn(chat);
          if(!reply)throw new RuntimeError('INVALID','Antigravity 未返回有效回复，请检查连接及额度。');
          return send(res,200,{reply});
        }
        if(action==='disconnect')return send(res,200,agy.disconnect(project));
        if(action==='select-model'||action==='refresh-models')return send(res,200,await agy.models(project,action,selection));
        if(action==='quota'||action==='check-tools' && confirm===true)return send(res,200,await agy.diagnose(project,action));
        if(!['connect','login','inherit','restore'].includes(action))throw new RuntimeError('INVALID','请确认操作。');
        if(action==='inherit' && (typeof from!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(from)||from===project.id))
          throw new RuntimeError('INVALID','请指定原作品。');
        return send(res,200,agy.connect(project,{action,from,path:['connect','login'].includes(action)?chosen:undefined,login:action==='login'}));
      }
      if ((sub === 'codex-session' || sub === 'dsh-session') && parts.length === 4 && m === 'POST') {
        const agent = sub === 'dsh-session' ? dsh : codex;
        if (!builtins || !req.headers['x-zppt-token'] ||
            (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) {
          return send(res, 403, { error: { code: 'FORBIDDEN', message: '请在本机 Studio 中连接 Agent。' } });
        }
        const { action, selection, verify, from } = await readJson(req, 4096);
        if(action==='inherit' || action==='restore'){
          if(transport!=='studio' || req.headers.origin!=='http://'+req.headers.host)
            throw new RuntimeError('FORBIDDEN','请从本机 Studio 切换连接。');
          if(action==='inherit' && (typeof from!=='string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(from) || from===project.id))
            throw new RuntimeError('INVALID','请指定原作品。');
          const options={action,from};
          return send(res,200,agent===codex?codex.connect(project,false,false,options):dsh.connect(project,options));
        }
        const greet = agent===codex && verify===true && transport==='studio' && req.headers.origin==='http://'+req.headers.host;
        if (action==='login' && agent===codex && transport!=='bridge' && transport!=='mcp' && transport!=='cli')
          return send(res,200,codex.connect(project,true,greet));
        if (action === 'refresh-models' || action === 'select-model') return send(res, 200, await agent.models(project, action, selection));
        if (action === 'disconnect') return send(res, 200, agent.disconnect(project));
        if (action !== 'connect') throw new RuntimeError('INVALID', 'Unknown session action');
        return send(res, 200, agent===codex ? codex.connect(project,false,greet) : agent.connect(project));
      }

      // Codex Quick Wake (ADR-006): open Codex Desktop on a new chat with the wait prompt prefilled.
      if (sub === 'codex-wake' && m === 'POST') {
        const b = await readJson(req);
        return send(res, 200, await wakeCodex({ projectId: project.id, workspace: home, force: b.force === true }));
      }

      // Attachments (ADR-007). Upload: raw body, file name in x-zppt-filename (URI-encoded).
      if (sub === 'attachments') {
        const att = project.attachments;
        if (!parts[4] && m === 'POST') {
          let name;
          try { name = decodeURIComponent(String(req.headers['x-zppt-filename'] || '')); } catch { throw new RuntimeError('INVALID', 'bad x-zppt-filename'); }
          const declared = Number(req.headers['content-length']);
          if (Number.isFinite(declared) && declared > att.limits.file_bytes) { req.resume(); throw new RuntimeError('TOO_LARGE', `文件超过单个上限 ${Math.round(att.limits.file_bytes / 1048576)} MB`); }
          let body;
          try { body = await readBody(req, att.limits.file_bytes); } catch (e) { if (e.code === 'INVALID') throw new RuntimeError('TOO_LARGE', `文件超过单个上限 ${Math.round(att.limits.file_bytes / 1048576)} MB`); throw e; }
          return send(res, 201, await att.add(body, name, { declaredMime: req.headers['content-type'] }));
        }
        if (!parts[4] && m === 'GET') return send(res, 200, { attachments: att.list(), limits: att.limits });
        if (parts[4] && !parts[5] && m === 'GET') return send(res, 200, att.get(parts[4]));
        if (parts[4] && !parts[5] && m === 'DELETE') return send(res, 200, att.remove(parts[4]));
        if (parts[4] && parts[5] === 'recognition' && m==='GET') {
          const meta=att.get(parts[4]);
          const result=await att.extraction(meta.id);
          return send(res,200,{status:result.status,sections:result.sections.length,chars:result.chars||0,
            notes:result.notes?.slice(0,3),sample:result.sections[0]?.text?.slice(0,400)});
        }
        if (parts[4] && parts[5] === 'content' && m === 'GET') {
          const { meta, buf } = att.content(parts[4]);
          const inline = meta.kind === 'image';
          return send(res, 200, buf, { 'content-type': meta.mime, 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(meta.name)}`, 'cache-control': 'private, no-store' });
        }
        throw new RuntimeError('NOT_FOUND', 'unknown attachments route');
      }

      if (sub === 'render-ack' && m === 'POST') {
        return send(res, 200, project.live.acknowledge(await readJson(req)));
      }
      if (sub === 'events' && m === 'GET') {
        const disconnect = project.live.connect(url.searchParams.get('studio'));
        // Server-sent events with a replay cursor: ?since=<seq> or Last-Event-ID.
        const since = Number(req.headers['last-event-id'] ?? url.searchParams.get('since') ?? project.deck.seq);
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.write(': open\n\n'); // flush headers now so the client sees the stream as open
        const write = (e) => res.write(`id: ${e.seq}\nevent: change\ndata: ${JSON.stringify(e)}\n\n`);
        const backlog = project.eventsSince(Number.isFinite(since) ? since : project.deck.seq);
        if (backlog === null) res.write(`event: resync\ndata: {"seq":${project.deck.seq}}\n\n`);
        else backlog.forEach(write);
        // Transient refreshes have no event id and do not change the SSE cursor.
        const pulse = agent => res.write(`event: presence\ndata: ${JSON.stringify(agent)}\n\n`);
        for (const a of project.agentList()) if (a.online) pulse({ agent_id: a.agent_id, last_seen: a.last_seen, state: a.state });
        project.on('pulse', pulse);
        const session = () => res.write('event: codex-session\ndata: ' + JSON.stringify(codexState(project)) + '\n\n');
        const dshUpdate = () => res.write('event: dsh-session\ndata: ' + JSON.stringify(dshState(project)) + '\n\n');
        const agyUpdate=()=>res.write('event: agy-session\ndata: '+JSON.stringify(agy.state(project))+'\n\n');
        if (builtins) {
          project.on('agy-session',agyUpdate);
          project.on('codex-session', session);
          project.on('dsh-session', dshUpdate);
          session(); dshUpdate(); agyUpdate();
        }
        const ping = setInterval(() => res.write(`: ping\n\n`), 15000);
        const trashed=()=>res.end('event: trashed\ndata: {}\n\n');
        project.once('trashed',trashed);
        res.once('close',()=>project.off('trashed',trashed));
        project.on('event', write);
        res.on('close', () => { disconnect(); clearInterval(ping); project.off('codex-session', session); project.off('dsh-session', dshUpdate); project.off('agy-session',agyUpdate); project.off('pulse', pulse); project.off('event', write); });
        return;
      }

      if (sub === 'ops' && m === 'POST') {
        const b = await readJson(req);
        if(b.exact_revision && b.base_revision!==project.deck.revision)
          throw new RuntimeError('STALE_REVISION','页面已变化，请查看当前文稿后重新构图。');
        const actor = b.actor || { kind: 'human', id: 'studio' };
        if(b.visual_recipe){
          const job=project.jobs.find(j=>j.id===b.job_id);
          const plan=project.design.gate({plan_id:b.plan_id,actor},job);
          if((job&&job.design_plan_id!==plan.id) || (b.visual_plan && b.visual_plan!==plan.id))
            throw new RuntimeError('STALE_PLAN','设计计划已变更，重新生成建议后再写入。');
          if(!plan.recipes.some(r=>r.id===b.visual_recipe) && b.visual_recipe!=='base.layered-page-foundation')
            throw new RuntimeError('RECIPE_NOT_IN_PLAN','先将 '+b.visual_recipe+' 加入当前计划，或按计划重新构图。');
        }
        if (actor.kind === 'agent' && actor.id) registry.touch(actor.id, { transport });
        return send(res, 200, await commitStage(project, { actor, ops: b.ops, base_revision: b.base_revision, job_id: b.job_id, plan_id: b.plan_id, summary: b.summary }, b, abortOn(req, res)));
      }
      // Build a component and apply it as one batch (same validation, scope and revision rules as /ops).
      if (sub === 'components' && m === 'POST') {
        const b = await readJson(req);
        const actor = b.actor || { kind: 'human', id: 'studio' };
        if (actor.kind === 'agent' && actor.id) registry.touch(actor.id, { transport });
        let ops;
        const direction = b.direction || (Object.hasOwn(DIRECTIONS, project.deck.theme.direction) ? project.deck.theme.direction : 'deep-field');
        try { ops = catalogOps(b.slide_id, b.kind, { id: b.id, project, newSlide:b.add_slide, inherit:actor.kind==='agent', direction, theme:b.direction?themeFor(direction):undefined, data: b.data || (b.sample ? samples(direction)[b.kind] : {}), background: b.background }); }
        catch (e) { throw new RuntimeError('INVALID_OP', e.message); }
        const gatePlan=actor.kind==='agent'&&project.design.get(b.plan_id||project.jobs.find(j=>j.id===b.job_id)?.design_plan_id);
        if(gatePlan?.task==='new_deck' && Object.hasOwn(visualCatalog,b.kind) &&
           (!b.job_id||project.jobs.some(j=>j.id===b.job_id&&j.scope.kind==='deck'))){
          // Register the actual accent inks without replacing any chosen
          // theme colour. Keep the change in the same undoable transaction.
          const colors={...project.deck.theme.colors},known=new Set(Object.values(colors));
          for(const {element:e}of ops){
            if(!e?.text&&!e?.runs)continue;
            for(const color of [e.color,...(e.runs||[]).map(r=>r.color)]){
              if(/^[A-F0-9]{6}$/i.test(color) && !known.has(color)&&!Object.hasOwn(colors,'ink'+color))
                colors['ink'+color]=color;
            }
          }
          if(Object.keys(colors).length>Object.keys(project.deck.theme.colors).length)
            ops.unshift({op:'set_deck',props:{theme:{colors}}});
        }
        if (b.add_slide) ops.unshift({ op: 'add_slide', slide_id: b.slide_id, index: b.index });
        const r = await commitStage(project, { [builtComponent]:bindingsFor(b.kind,b.id,b.slide_id), actor, ops, base_revision: b.base_revision, job_id: b.job_id, plan_id: b.plan_id, summary: b.summary || `component ${b.kind}` }, b, abortOn(req, res));
        return send(res, 200, { ...r, elements: ops.filter((o) => o.op === 'add_element').map((o) => ({ id: o.element.id, role: o.element.role, type: o.element.type })) });
      }
      if (sub === 'design') {
        if (!parts[4] && m === 'GET') return send(res, 200, { plans: project.designPlans() });
        const b = await readJson(req);
        const actor = b.actor || { kind: 'human', id: 'studio' };
        if (actor.kind === 'agent' && actor.id) registry.touch(actor.id, { transport });
        if (parts[4] === 'plan' && m === 'POST') return send(res, 200, project.designPlan(directPlan(b,transport), actor));
        if (parts[4] === 'use' && m === 'POST') return send(res, 200, project.recordRecipeUse(b, actor));
        if (parts[4] === 'verify' && m === 'POST') return send(res, 200, project.verifyRecipeUse(b, actor));
        if (parts[4] === 'close' && m === 'POST') return send(res, 200, project.closeDesignPlan(b, actor));
        throw new RuntimeError('NOT_FOUND', 'unknown design route');
      }
      if (sub === 'undo' && m === 'POST') { const b = await readJson(req); return send(res, 200, project.undo(b.actor || { kind: 'human', id: 'studio' },{single:b.single===true})); }
      // Operation history and selective rollback (ADR-009).
      if (sub === 'history' && !parts[4] && m === 'GET') return send(res, 200, project.historyList({ limit: Math.min(1000, Math.max(1, Number(url.searchParams.get('limit')) || 300)) }));
      if (sub === 'history' && parts[4] === 'preview' && m === 'POST') { const b = await readJson(req); return send(res, 200, project.previewRevert({ tx_ids: b.tx_ids, job_id: b.job_id })); }
      if (sub === 'history' && parts[4] === 'revert' && m === 'POST') { const b = await readJson(req); return send(res, 200, project.revert({ tx_ids: b.tx_ids, job_id: b.job_id, base_revision: b.base_revision, actor: b.actor || { kind: 'human', id: 'studio' } })); }
      if (sub === 'redo' && m === 'POST') { const b = await readJson(req); return send(res, 200, project.redo(b.actor || { kind: 'human', id: 'studio' })); }
      if((sub==='visual-review'||sub==='compose-visual') && m==='POST'){
        const input=await readJson(req,16384);
        const {job_id,plan_id,actor,...payload}=input;
        const brief=sub==='compose-visual'?visualInput(payload):null;
        let plan=null,job=null;
        if(brief && (job_id||plan_id)){
          job=job_id?project.jobs.find(j=>j.id===job_id):null;
          if(job_id && !job)throw new RuntimeError('NOT_FOUND','当前任务不存在。');
          if(job && !['claimed','running'].includes(job.status))
            throw new RuntimeError('JOB_CLOSED','只能在进行中的任务下构图。');
          if(job && !['deck','slides'].includes(job.scope.kind))
            throw new RuntimeError('SCOPE_VIOLATION','当前选区不允许新建页面。');
          if(plan_id||job?.design_plan_id){
            plan=project.design.gate({plan_id,actor},job);
            if(plan.job_id!==(job?.id||null) || job && job.design_plan_id!==plan.id)
              throw new RuntimeError('STALE_PLAN','请使用当前任务的设计计划。');
          }
        }
        const {slides=[],assets=[]}=brief||input;
        if(!Array.isArray(slides)||!Array.isArray(assets)||!slides.length&&!assets.length||
          slides.length+assets.length>8 || !slides.every(id=>project.deck.slides.some(s=>s.id===id)) ||
          !assets.every(src=>typeof src==='string' && /\.(png|jpe?g|webp|gif)$/i.test(src) && project.resolveAsset(src)))
          throw new RuntimeError('INVALID','一次请选择 1–8 个项目页面或本地图片。');
        const data=await inspectVisuals(project,slides,assets);
        if(!brief)return send(res,200,data);
        if(plan && (plan.status!=='open'||job && job.design_plan_id!==plan.id))
          throw new RuntimeError('STALE_PLAN','设计计划已变化，请重新构图。');
        return send(res,200,{...composeVisual(project.deck,brief,data.assets,plan,job?.animation_brief,job?.instruction),plan_id:plan?.id});
      }
      if (sub === 'validate' && m === 'GET') {
        const review=project.validate({review:true});
        for(const warning of videoWarnings(project))review.issues.push(warning);
        if(project.deck.slides.some(s=>s.elements.some(e=>e.scenario||e.link))){
          const revision=project.deck.revision;
          const current=interactions.status(project);
          try {
            review.interaction=current.phase==='preparing'?await interactions.ready(project,revision):current;
          } catch { review.interaction=interactions.status(project); }
          if(revision!==project.deck.revision)throw new RuntimeError('STALE_REVISION','文稿已变化，请重新检查。');
          if(review.interaction.phase==='failed'){
            review.issues.push({level:'error',code:'INTERACTION_MISMATCH',message:review.interaction.message});
            review.ok=false;
          }
        }
        return send(res,200,review);
      }

      // Append the slides of a PowerPoint file to this project (?index= puts them at a position).
      if (sub === 'import-pptx' && m === 'POST') {
        const signal = abortOn(req, res);
        const { name, body } = await readUpload(req, importLimits().file_bytes, '文件');
        const parsed = await parsePptxChecked(body, { filename: name, signal });
        if (signal.aborted) throw new RuntimeError('CANCELLED', '导入已取消'); // checked right before the one atomic commit
        const at = url.searchParams.get('index');
        const r = project.importParsed(parsed, { index: at === null || at === '' ? null : Number(at), actor: { kind: 'human', id: 'studio' } });
        return send(res, 200, { project: project.id, title: parsed.title, ...r });
      }
      if(sub==='print-session' && parts[4] && ['GET','POST'].includes(m)){
        const result=m==='GET'?undefined:await readJson(req,512);
        return send(res,200,printer.session(project,parts[4],result),{'cache-control':'no-store'});
      }
      if(m==='POST' && ['export','offline-show','powerpoint-show','pdf'].includes(sub)){
        const issues=project.deliveryIssues();
        if(issues.length)return send(res,422,{error:{code:'DELIVERY_COPY',message:issues[0].message,issues}});
      }
      if(sub==='pdf' && m==='POST'){
        const pdf=await printer.print(project,server.address().port,abortOn(req,res));
        if(url.searchParams.get('save')==='1')return send(res,200,pdf);
        return sendFile(req,res,pdf.file,'application/pdf',{'cache-control':'no-store',
          'content-disposition':attachmentName(project.deck.title,'pdf')});
      }
      if (sub === 'offline-show' && m === 'POST') {
        const html = await prepareExport(project,workspaceFonts,'web');
        return send(res, 200, html, { 'content-type':'text/html; charset=utf-8',
          'content-disposition':attachmentName(project.deck.title,'html'), 'cache-control':'no-store' });
      }
      if (sub === 'powerpoint-show' && m === 'POST') {
        const deck = project.deck;
        if (!deck.slides.length) throw new RuntimeError('INVALID','请先添加页面。');
        const data=await prepareExport(project,workspaceFonts,'show');
        return send(res,200,data,{'content-type':'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
          'content-disposition':attachmentName(deck.title,'ppsx')});
      }
      if (sub === 'export' && m === 'POST') {
        const v = project.validate();
        v.issues.push(...videoWarnings(project));
        const force = url.searchParams.get('force') === '1';
        if (!v.ok && !force) return send(res, 422, { error: { code: 'VALIDATION_FAILED', message: 'fix validation errors before export', issues: v.issues } });
        const mode=url.searchParams.get('titles')==='outline'?'outline':'pptx';
        const result=await prepareExport(project,workspaceFonts,mode,{audit:url.searchParams.get('audit')==='1'});
        return send(res,200,{...result,issues:v.issues});
      }
      if (sub === 'exports' && m === 'GET' && parts[4]) {
        const file = path.join(project.dir, 'exports', path.basename(parts[4]));
        if (!fs.existsSync(file)) return send(res, 404, { error: { code: 'NOT_FOUND', message: 'no such export' } });
        const mime=file.endsWith('.json')?'application/json':file.endsWith('.pdf')?'application/pdf':file.endsWith('.zip')?'application/zip':'application/vnd.openxmlformats-officedocument.presentationml.presentation';
        return sendFile(req,res,file,mime,{'content-disposition':attachmentName(project.deck.title,path.extname(file)),'cache-control':'no-store'});
      }

      if (sub === 'slides' && parts.length===6 && ['render.png','render.json'].includes(parts[5]) && m === 'GET') {
        const {revision,theme,slides}=project.deck;
        const slide=slides.find(s=>s.id===parts[4]);
        if(!slide)throw new RuntimeError('NOT_FOUND','文稿中没有指定的页面。',{stage:'project'});
        // A screenshot only needs one page. Exclude notes, jobs and unrelated slides.
        if(parts[5]==='render.json'){
          const {id,background,elements}=slide;
          return send(res,200,{revision,theme,slide:{id,background,elements}});
        }
        const png = await screenshotSlide({ port: server.address().port, token, project: project.id, slide: parts[4], signal: abortOn(req,res) });
        if(revision!==project.deck.revision)throw new RuntimeError('STALE_REVISION','截图期间文稿已经修改，请重新渲染当前页。');
        return send(res, 200, png, { 'content-type': 'image/png','cache-control':'no-store' });
      }

      if (sub === 'images' && parts[4] === 'fetch' && m === 'POST') { const b = await readJson(req); return send(res, 201, await project.fetchImage(b)); }
      if (sub === 'images' && parts[4] === 'add' && m === 'POST') { const b = await readJson(req, 40 * 1024 * 1024); return send(res, 201, project.addImage(b)); }
      if (sub === 'assets') {
        if (m === 'GET' && parts[4]) {
          const file = project.resolveAsset(`assets/${parts[4]}`);
          if (!file) return send(res, 404, { error: { code: 'NOT_FOUND', message: 'asset not found' } });
          // SVG served as an image only; CSP sandbox blocks script if opened directly.
          return sendFile(req,res,file,MIME[path.extname(file)]||'application/octet-stream',
            {'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"});
        }
        if (m === 'POST') { const name = url.searchParams.get('name') || 'asset.png'; const src = project.addAsset(name, await readBody(req, /\.(mp4|m4v|webm|mov)$/i.test(name) ? 200 * 1024 * 1024 : undefined)); return send(res, 201, { src }); }
      }

      if (sub === 'agents' && parts[4] === 'heartbeat' && m === 'POST') return send(res, 200, project.heartbeat(await readJson(req), transport));
      if (sub === 'agents' && !parts[4] && m === 'GET') return send(res, 200, { agents: project.agentList() });
      if (sub === 'messages' && m === 'POST') return send(res, 201, project.postMessage(await readJson(req)));

      if (sub === 'jobs') {
        if (!parts[4] && m === 'POST') {
          const request=await readJson(req);
          if (request.material_ref && (transport!=='studio' || !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host))
            throw new RuntimeError('FORBIDDEN','素材目录需要从 Studio 授权。');
          if(request.animation_brief){
            if(transport!=='studio' || !req.headers['x-zppt-token'] || req.headers.origin!=='http://'+req.headers.host)
              throw new RuntimeError('FORBIDDEN','请在 Studio 里选择动画。');
            request.animation_brief=resolveBrief(request.animation_brief,motionLibrary(),gallery,project.deck,request.instruction,!['deck','slides'].includes(request.scope_kind));
          }
          const {image_generation, ...jobInput} = request;
          if (image_generation && (!builtins || transport!=='studio' || !req.headers['x-zppt-token'] ||
              req.headers.origin!=='http://'+req.headers.host))
            throw new RuntimeError('FORBIDDEN','请在本机 Studio 中设置生图模型。');
          const bindImages = prepareJobImages(project,jobInput,image_generation);
          const job = project.createJob(jobInput,{studio:transport==='studio'});
          bindImages?.(job);
          return send(res,201,project.publicJob(job));
        }
        if(parts[4] && parts[5]==='materials' && parts.length===6 && m==='POST'){
          const job=project.jobs.find(j=>j.id===parts[4]);
          return send(res,200,await project.materials.forJob(project,job,await readJson(req,16384)));
        }
        if (!parts[4] && m === 'GET') return send(res, 200, { jobs: project.jobs.slice(-100).map((j) => project.publicJob(j)) });
        if (parts[4] === 'next' && m === 'GET') {
          // Long-poll: the agent-side half of the bridge. Returns 204 on timeout.
          const agentId = url.searchParams.get('agent_id') || 'agent';
          const sessionId = url.searchParams.get('session_id') || null;
          const wait = Math.min(Math.max(Number(url.searchParams.get('wait') || 25), 0), 120) * 1000;
          project.heartbeat({ agent_id: agentId, name: url.searchParams.get('name') || undefined, state: 'listening', session_id: sessionId }, transport);
          const ac = new AbortController();
          req.on('close', () => ac.abort());
          const got = await project.waitForJob(agentId, wait, ac.signal, sessionId);
          if (ac.signal.aborted) return;
          if (!got) { const a = registry.get(agentId); if (a && !a.active_jobs.length) project.heartbeat({ agent_id: agentId, state: 'idle' }); return send(res, 204, {}); }
          return send(res, 200, got);
        }
        if (parts[4] && parts[5] === 'feedback' && m === 'POST') return send(res, 201, project.addFeedback(parts[4], (await readJson(req)).text));
        if (parts[4] && parts[5] === 'cancel' && m === 'POST') return send(res, 200, project.cancelJob(parts[4]));
        if (parts[4] && parts[5] === 'attachments' && parts[6] && parts[7] === 'asset' && m === 'POST') {
          const agentId = url.searchParams.get('agent_id') || null;
          return send(res, 201, project.attachmentToAsset(parts[4], parts[6], { agent_id: agentId }));
        }
        // An agent reads one of the job's attachments: text sections, or the image itself.
        if (parts[4] && parts[5] === 'attachments' && parts[6] && m === 'GET') {
          const agentId = url.searchParams.get('agent_id') || null;
          if (agentId) registry.touch(agentId, { transport });
          return send(res, 200, await project.readAttachment(parts[4], parts[6], { agent_id: agentId, section: url.searchParams.has('section') ? Number(url.searchParams.get('section')) : null, offset: url.searchParams.get('offset'), max_chars: url.searchParams.get('max_chars') }));
        }
        if (parts[4] && parts[5] === 'route' && m === 'POST') { const b = await readJson(req); return send(res, 200, project.rerouteJob(parts[4], b.routing, b.actor,{studio:transport==='studio'})); }
        if (parts[4] && !parts[5] && m === 'GET') {
          const job = project.jobs.find((j) => j.id === parts[4]);
          if (!job) throw new RuntimeError('NOT_FOUND', `job ${parts[4]} not found in project ${project.id}`);
          return send(res, 200, { job: project.publicJob(job), context: project.buildContext(job) });
        }
        if (parts[4] && !parts[5] && m === 'POST') { const b = await readJson(req); if (b.agent_id) registry.touch(b.agent_id, { transport }); return send(res, 200, project.updateJob(parts[4], b)); }
      }
      send(res, 404, { error: { code: 'NOT_FOUND', message: `no route ${m} ${url.pathname}` } });
    } catch (err) { sendErr(res, err); }
  });

  server.requestTimeout = 0; // long-polls and SSE
  let info = null;
  let closing = null;
  // Stop accepting work, end long-polls, and mark server.json as stopped (the token is
  // kept so Studio tabs and agents reconnect after the next start). Deck and job writes
  // are synchronous and atomic, so there is nothing left to flush.
  const close = () => (closing ||= new Promise((r) => {
    clearInterval(sweeper);
    interactions.close();
    const cleaning=Promise.all([quality.close(),hub.close()]);
    codex.close();
    dsh.close();
    agy.close();
    windowTracker?.close();
    server.close(() => {
      if (writeInfo && info) {
        try {
          const cur = JSON.parse(fs.readFileSync(serverInfoPath(home), 'utf8'));
          if (cur.instance === instance) fs.writeFileSync(serverInfoPath(home), JSON.stringify({ ...cur, pid: null, stopped_at: new Date().toISOString() }, null, 1), { mode: 0o600 });
        } catch { /* info file gone */ }
      }
      cleaning.then(r,r);
    });
    server.closeAllConnections?.();
  }));
  const shutdown = (why) => close().then(() => onShutdown?.(why));
  return new Promise((resolve, reject) => {
    // Windows may report EACCES when an outbound socket owns the saved
    // port. Retry only a failed loopback listen, once, on the same server.
    let canRetry = fallbackToFreePort && host === '127.0.0.1' && port > 0;
    const failed = error => {
      if (canRetry && error.syscall === 'listen' && error.address === host && error.port === port &&
          (error.code === 'EADDRINUSE' || error.code === 'EACCES')) {
        canRetry = false;
        server.listen(0, host);
        return;
      }
      server.off('error', failed);
      close().then(() => reject(error), reject);
    };
    server.on('error', failed);
    server.once('listening', () => {
      server.off('error', failed);
      info = { url: `http://127.0.0.1:${server.address().port}`, port: server.address().port, token, pid: process.pid, instance, home_id: hid, version: PACKAGE_VERSION, started_at: new Date().toISOString() };
      if (writeInfo) {
        fs.mkdirSync(path.dirname(serverInfoPath(home)), { recursive: true });
        fs.writeFileSync(serverInfoPath(home), JSON.stringify(info, null, 1), { mode: 0o600 });
      }
      resolve({ server, store, registry, token, info, close, shutdown });
    });
    server.listen(port, host);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = Number(process.env.ZPPT_PORT || 4317);
  const exit = (why) => { console.log(`zuoyi-ppt stopped (${why}) ${new Date().toISOString()}`); process.exit(0); };
  startServer({ port, onShutdown: exit }).then(({ info, shutdown }) => {
    console.log(`zuoyi-ppt studio: ${info.url}  pid ${info.pid}  home ${defaultHome()}  ${info.started_at}`);
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => shutdown(sig));
  }, (e) => {
    console.error(e.code === 'EADDRINUSE' ? `port ${port} is already in use; zuoyi-ppt did not start` : `zuoyi-ppt failed to start: ${e.message}`);
    process.exit(1);
  });
}
