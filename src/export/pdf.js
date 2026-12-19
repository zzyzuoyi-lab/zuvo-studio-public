// Actual Studio DOM + installed Chromium print engine. A one-use request
// confirms that every image, video poster and used font was ready.
import {printBrowser} from '../render/print-browser.js';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {inputs} from './queue.js';
import {findChrome} from '../render/screenshot.js';
import {RuntimeError} from '../runtime/deck.js';

const invalid=msg=>new RuntimeError('INVALID',msg);
export function pdfPrinter(fonts){
  const saved=new WeakMap();
  const live=new Map();
  function session(project,id,result){
    const item=live.get(id);
    if(!item || item.project!==project)throw new RuntimeError('NOT_FOUND','打印任务已结束。');
    if(result!==undefined){
      item.resolve(result?.pages===item.deck.slides.length);return {ok:true};
    }
    const {title,theme,slides}=item.deck;
    return {title,theme,slides:slides.map(({id,background,elements})=>({id,background,elements}))};
  }
  async function print(project,port,signal){
    const deck=project.deck;
    if(!deck.slides.length)throw invalid('请先添加页面。');
    const key=JSON.stringify([inputs(project,fonts).key,fonts.list().map(f=>f.id)]);
    const cached=saved.get(project);
    if(cached?.deck===deck && key===cached.key){
      const stat=await fs.stat(cached.file).catch(()=>null);
      if(stat?.size===cached.size && stat?.ctimeMs===cached.time && project.deck===deck)
        return {name:cached.name,file:cached.file,bytes:cached.size,cached:true};
    }
    const chrome=findChrome();
    if(!chrome)throw invalid('没有找到本机 Chrome 或 Edge，无法导出 PDF。');
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-print-'));
    const id=randomUUID(),item={project,deck};
    const ready=new Promise(resolve=>{item.resolve=resolve;});
    live.set(id,item);
    try{
      const url=`http://127.0.0.1:${port}/studio/print.html?project=${encodeURIComponent(project.id)}&id=${id}`;
      const bytes=await printBrowser({chrome,dir,url,ready,signal});
      const {getDocumentProxy}=await import('unpdf');
      const pdf=await getDocumentProxy(new Uint8Array(bytes));
      try{
        if(pdf.numPages!==deck.slides.length)throw invalid('PDF 页数不符，请重新导出。');
        const {width,height}=(await pdf.getPage(1)).getViewport({scale:1});
        if(Math.abs(width-960)>1||Math.abs(height-540)>1)throw invalid('PDF 画布尺寸不符。');
      }finally{await pdf.cleanup?.();await pdf.loadingTask?.destroy?.();}
      const name=`${project.id}-r${deck.revision}.pdf`;
      const target=path.join(project.dir,'exports',name);
      await fs.mkdir(path.dirname(target),{recursive:true});
      const temporary=path.join(path.dirname(target),'.'+id+'.pdf.tmp');
      try{
        await fs.writeFile(temporary,bytes,{flag:'wx'});
        if(deck!==project.deck || key!==JSON.stringify([inputs(project,fonts).key,fonts.list().map(f=>f.id)]))
          throw new RuntimeError('STALE_REVISION','导出期间文稿、字体或图片已变化，请重试。');
        await fs.rename(temporary,target);
      }finally{await fs.rm(temporary,{force:true});}
      const stat=await fs.stat(target);
      saved.set(project,{deck,key,file:target,name,size:stat.size,time:stat.ctimeMs});
      return {name,file:target,bytes:stat.size,cached:false};
    }finally{
      live.delete(id);
      await fs.rm(dir,{recursive:true,force:true,maxRetries:4}).catch(()=>{});
    }
  }
  return {session,print};
}
