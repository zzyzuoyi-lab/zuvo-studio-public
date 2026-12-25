// Headless-Chromium snapshot of one slide, rendered by the same renderer the
// Studio uses, so the agent "sees" exactly what the human sees.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chartSVG } from '../../studio/chart-render.js';

export function findChrome() {
  if (process.env.ZPPT_CHROME) return process.env.ZPPT_CHROME;
  const candidates = process.platform === 'win32'
    ? [`${process.env['ProgramFiles']}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env['ProgramFiles']}\\Microsoft\\Edge\\Application\\msedge.exe`]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
  return candidates.find((c) => c && fs.existsSync(c)) || null;
}

// Render the proposed mark geometry without touching a project, its history or any server credentials.
export async function previewChart(element) {
  const chrome = findChrome();
  if (!chrome) throw Error('No local browser for chart preview');
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zuvo-chart-'));
  try {
    const input = path.join(dir, 'chart.html'), out = path.join(dir, 'chart.png');
    const width = Math.round(Math.min(1280, Math.max(400, 600 * element.w / element.h)));
    const height = Math.round(Math.min(860, Math.max(340, width * element.h / element.w)));
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>` + chartSVG(element);
    await fs.promises.writeFile(input, html);
    const args = ['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking',
      '--disable-sync','--hide-scrollbars','--user-data-dir='+path.join(dir,'profile'),'--window-size='+width+','+height,
      '--screenshot='+out,pathToFileURL(input).href];
    await new Promise((resolve,reject)=>execFile(chrome,args,{windowsHide:true,timeout:20000},err=>
      err&&!fs.existsSync(out)?reject(Error('Chart preview failed')):resolve()));
    return await fs.promises.readFile(out);
  } finally {
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}

export function screenshotSlide({ port, token, project, slide, width = 1280, height = 720, signal }) {
  const chrome = findChrome();
  if (!chrome) return Promise.reject(new Error('no Chrome/Edge/Chromium found; set ZPPT_CHROME'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-shot-'));
  const out = path.join(dir, 'slide.png');
  const url = `http://127.0.0.1:${port}/render?project=${encodeURIComponent(project)}&slide=${encodeURIComponent(slide)}&token=${encodeURIComponent(token)}`;
  const args = ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--user-data-dir=${path.join(dir, 'profile')}`, `--window-size=${width},${height}`, '--virtual-time-budget=3000', `--screenshot=${out}`, url];
  return new Promise((resolve, reject) => {
    execFile(chrome, args, { timeout: 30000, windowsHide:true, signal }, (err) => {
      try {
        if (!fs.existsSync(out)) return reject(err || new Error('screenshot failed'));
        resolve(fs.readFileSync(out));
      } finally { fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{}); }
    });
  });
}

// The review page only reads same-origin project assets. Only its compact
// result is returned, never the hydrated document, token, or Chrome stderr.
export async function reviewVisuals({port,project,slides,assets}){
  const chrome=findChrome();
  if(!chrome)throw Error('需要本机 Chrome 或 Edge 才能进行视觉审稿。');
  const q=new URLSearchParams({project});
  for(const slide of slides)q.append('slide',slide);
  for(const asset of assets)q.append('asset',asset);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zuvo-review-'));
  const args=['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking',
    '--user-data-dir='+dir,'--window-size=1280,720','--virtual-time-budget=30000','--dump-dom',
    `http://127.0.0.1:${port}/studio/review-visual.html?${q}`];
  try{
    return await new Promise((resolve,reject)=>execFile(chrome,args,{windowsHide:true,timeout:45000,maxBuffer:4000000},(err,out)=>{
      const data=out?.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
      if(!err && data)try{return resolve(JSON.parse(decodeURIComponent(data)));}catch{}
      reject(Error('未能完成本机画面采样，请检查浏览器和项目素材。'));
    }));
  }finally{
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
