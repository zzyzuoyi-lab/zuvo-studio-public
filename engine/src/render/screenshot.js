// Headless-Chromium snapshot of one slide, rendered by the same renderer the
// Studio uses, so the agent "sees" exactly what the human sees.
import {setTimeout as sleep} from 'node:timers/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {captureBrowser,withPage} from './print-browser.js';
import {RuntimeError} from '../runtime/deck.js';
import { chartSVG } from '../../studio/chart-render.js';

export function findChrome() {
  return browserCandidates()[0] || null;
}
function browserCandidates(){
  if (process.env.ZPPT_CHROME) return [process.env.ZPPT_CHROME];
  const candidates = process.platform === 'win32'
    ? [`${process.env['ProgramFiles']}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env['ProgramFiles']}\\Microsoft\\Edge\\Application\\msedge.exe`]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
  return candidates.filter(c=>c&&fs.existsSync(c));
}

function temporaryDirectory(prefix){
  return fs.promises.mkdtemp(path.join(os.tmpdir(),prefix)).catch(()=>{
    throw new RuntimeError('INVALID','无法创建渲染临时目录，请检查磁盘空间和权限。',{stage:'startup'});
  });
}

// Render the proposed mark geometry without touching a project, its history or any server credentials.
export async function previewChart(element) {
  const chrome = findChrome();
  if (!chrome) throw Error('No local browser for chart preview');
  const dir = await temporaryDirectory('zuvo-chart-');
  try {
    const input = path.join(dir, 'chart.html');
    const width = Math.round(Math.min(1280, Math.max(400, 600 * element.w / element.h)));
    const height = Math.round(Math.min(860, Math.max(340, width * element.h / element.w)));
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>` + chartSVG(element);
    await fs.promises.writeFile(input, html);
    return await captureBrowser({chrome,dir:path.join(dir,'profile'),url:pathToFileURL(input).href,width,height});
  } finally {
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}

// Only use trusted, fixed program files. Never map browser-provided paths to disk.
async function localRenderer(url){
  const files=['render.html','slide.css','render-page.js','render.js','fonts.js','typefaces/catalog.js',
    'cover-type.js','table-style.js','path.js','scenario.js','chart-render.js','chart-model.js'];
  const origin=new URL(url).origin;
  return new Map(await Promise.all(files.map(async name=>{
    const body=await fs.promises.readFile(new URL('../../studio/'+name,import.meta.url),'base64');
    const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html';
    return [name==='render.html'?url:origin+'/studio/'+name,{body,type:type+'; charset=utf-8'}];
  })));
}

export async function screenshotSlide({ port, token, project, slide, width = 1280, height = 720, signal }) {
  const [chrome,alternate]=browserCandidates();
  if (!chrome) throw new RuntimeError('INVALID','未找到 Chrome、Edge 或 Chromium，请检查浏览器安装或 ZPPT_CHROME。',{stage:'startup'});
  const dir = await temporaryDirectory('zppt-shot-');
  try {
    const url = `http://127.0.0.1:${port}/render?${new URLSearchParams({project,slide})}`;
    const opts={url,width,height,signal,stage:true,token};
    const start=performance.now();
    try{
      return await captureBrowser({...opts,chrome,dir:path.join(dir,'profile'),timeoutMs:22000});
    }catch(first){
      const phase=first.details?.stage;
      if(signal?.aborted||first.code!=='INVALID'||!['startup','navigation','bootstrap','modules','page','frame','screenshot'].includes(phase)||
        /HTTP (?:401|403)/.test(first.message))throw first;
      // The client allows 45 s including process shutdown and profile cleanup.
      const timeoutMs=38500-(performance.now()-start);
      if(timeoutMs<4500)throw first;
      const recovery=await localRenderer(url).catch(()=>null);
      if(!recovery)throw new RuntimeError('INVALID','本机绘图模块不完整，请修复 Studio 安装。',{stage:'modules'});
      try{
        return await captureBrowser({...opts,chrome:alternate||chrome,dir:path.join(dir,'recovery'),recovery,timeoutMs});
      }catch(second){
        if(second.code!=='INVALID')throw second;
        throw new RuntimeError('INVALID',first.message+' 已用独立进程重试，'+second.message,
          {stage:second.details?.stage,first_stage:phase,attempts:2});
      }
    }
  } finally {
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100}).catch(()=>{});
  }
}

// The review page only reads same-origin project assets. Only its compact
// result is returned, never the hydrated document, token, or Chrome stderr.
export async function reviewVisuals({port,project,slides,assets,signal}){
  const chrome=findChrome();
  if(!chrome)throw new RuntimeError('INVALID','需要本机 Chrome 或 Edge 才能进行视觉审稿。',{stage:'startup'});
  const q=new URLSearchParams({project});
  for(const slide of slides)q.append('slide',slide);
  for(const asset of assets)q.append('asset',asset);
  const dir=await temporaryDirectory('zuvo-review-');
  const url=`http://127.0.0.1:${port}/studio/review-visual.html?${q}`;
  try{
    return await withPage({chrome,dir,signal,review:true},async call=>{
      await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
      await call('Network.enable',{maxTotalBufferSize:0,maxResourceBufferSize:0});
      await call('Page.navigate',{url});
      // A data-URI background alone can exceed the former DOM dump limit.
      // Read just the report and keep the project and asset URLs off the CLI.
      for(;;){
        const result=await call('Runtime.evaluate',{
          expression:"document.getElementById('result')?.textContent",returnByValue:true
        },'review');
        const data=result.result?.value;
        if(result.exceptionDetails || data==='error')break;
        if(data)try{return JSON.parse(decodeURIComponent(data));}catch{break;}
        await sleep(50);
      }
      throw new RuntimeError('INVALID','未能完成本机画面采样，请检查项目素材。',{stage:'review'});
    });
  }finally{
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
