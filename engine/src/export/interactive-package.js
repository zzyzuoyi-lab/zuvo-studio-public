import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify,isDeepStrictEqual} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import JSZip from 'jszip';
import {RuntimeError} from '../runtime/deck.js';
import {inputs,prepareExport} from './queue.js';
import {findChrome} from '../render/screenshot.js';
import {withPage} from '../render/print-browser.js';
import {interactionPlan,hash,checkpoints,probe,hasInteraction} from './interaction.js';
import {scenarioRuntime} from '../../studio/scenario.js';
import {randomUUID} from 'node:crypto';

const player=fileURLToPath(new URL('../../desktop/windows/player/',import.meta.url));
const winFiles=['ZuvoPlayer.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll',
  'WebView2Loader.dll','NOTICE-WebView2.txt','LICENSE-WebView2.txt'];
const fail=message=>{throw new RuntimeError('INVALID',message)};
const equal=(a,b,message)=>{if(!isDeepStrictEqual(a,b))fail(message)};
const blocked=()=>fail('文稿已变化，请使用当前版本的交互包。');
const stamp=file=>{
  const s=fs.lstatSync(file,{bigint:true,throwIfNoEntry:false});
  return s?.isFile()?[s.size,s.mtimeNs,s.ctimeNs,s.ino].join('/'):'';
};
const nameFor=project=>project.id+'-interactive-r'+project.deck.revision+'.zip';
// Exported geometry and the offline player can change between Studio builds.
const fingerprint=(project,key)=>hash(JSON.stringify(['picture-frame-3',project.deck.slides,project.deck.theme,
  project.deck.title,project.deck.revision,scenarioRuntime(),probe,key,stamp(path.join(player,'ZuvoPlayer.exe'))]));
const attr=(tag,key)=>tag.match(new RegExp(' '+key+'="([^"]+)"'))?.[1];

// Read back the exported PPTX, including actual slide relationships. Checking
// the proposed link map alone would miss a broken export or a reordered page.
export async function inspectInteraction(pptx,html,deck){
  const zip=await JSZip.loadAsync(pptx);
  const plan=interactionPlan(deck);
  const payload=await zip.file('ppt/zuvo/interaction.xml')?.async('string');
  if(!payload)fail('PowerPoint 文件缺少交互包。');
  const fromPart=tag=>Buffer.from(payload.split('<'+tag+'>')[1].split('</'+tag+'>')[0],'base64').toString('utf8');
  equal(JSON.parse(fromPart('data')),plan,'PowerPoint 交互参数与当前文稿不一致。');
  equal(fromPart('runtime'),scenarioRuntime(),'交互运行代码版本不一致。');
  const saved=JSON.parse(html.toString('utf8').match(/id="offlineDeck">([^<]+)<\/script>/)?.[1]||'null');
  if(!saved)fail('网页放映文件缺少页面数据。');
  equal(interactionPlan(saved),plan,'网页与 PowerPoint 的交互对象或跳转不同。');
  for (const page of new Set(plan.links.map(x=>x.page))){
    const xml=await zip.file('ppt/slides/slide'+page+'.xml').async('string');
    const rel=await zip.file('ppt/slides/_rels/slide'+page+'.xml.rels').async('string');
    const relations=new Map((rel.match(/<Relationship\s[^>]*>/g)||[]).map(tag=>[attr(tag,'Id'),attr(tag,'Target')]));
    for(const link of plan.links.filter(x=>x.page===page)){
      const s=deck.slides[page-1], index=s.elements.findIndex(e=>e.id===link.id);
      const shapes=xml.match(/<p:(sp|pic|graphicFrame|cxnSp)\b[\s\S]*?<\/p:\1>/g)||[];
      const shape=shapes[index]||'';
      const tag=shape.match(link.on==='hover'?/<a:hlinkHover\b[^>]*>/ : /<a:hlinkClick\b[^>]*>/)?.[0]||'';
      const to=relations.get(attr(tag,'r:id'));
      if(!to || path.posix.basename(to)!=='slide'+link.to+'.xml')fail('第 '+page+' 页跳转未正确写入 PowerPoint。');
    }
  }
  return plan;
}

async function webCheck(dir,widgets,signal) {
  const chrome=findChrome();
  if(!chrome)fail('未找到可用于对照审查的本地浏览器。');
  return withPage({chrome,dir:path.join(dir,'browser'),signal},async call=>{
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
    await call('Page.navigate',{url:pathToFileURL(path.join(dir,'Show.html')).href});
    for(let n=0;n<130;n++){
      await wait(65,undefined,{signal});
      const loaded=await call('Runtime.evaluate',{expression:"!!document.querySelector('#stage .zp-stage')"});
      if(loaded.result?.value)break;
    }
    // Advance the real offline presenter and exercise its actual inputs.
    const result=await call('Runtime.evaluate',{returnByValue:true,expression:`(()=>{
      const page=()=>parseInt(document.querySelector('#pos').textContent,10);
      return ${JSON.stringify(widgets)}.map(w=>{
        for(let i=0;page()<w.page&&i<4096;i++)
          window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
        if(page()!==w.page)throw Error('Wrong page');
        const item=[...document.querySelectorAll('#stage [data-id]')].find(el=>el.dataset.id===w.id);
        const panel=item.querySelector('[data-scenario]');
        const r=panel.getBoundingClientRect();
        if(panel.inert||[r.x-w.x,r.y-w.y,r.width-w.w,r.height-w.h].some(n=>Math.abs(n)>1))
          throw Error('Incorrect control frame');
        return ${probe}(panel);
      });
    })()`});
    if(result.exceptionDetails || result.result?.value?.length!==widgets.length)fail('网页滑块或计算结果无法读取。');
    return result.result.value;
  });
}
async function officeCheck(dir,signal){
  try{
    await promisify(execFile)(path.join(player,'ZuvoPlayer.exe'),['--review'],{
      cwd:dir,timeout:65000,windowsHide:true,signal,env:{...process.env,TEMP:dir,TMP:dir}
    });
    return JSON.parse(await fs.promises.readFile(path.join(dir,'review.json'),'utf8'));
  }catch(e){
    if(signal.aborted)blocked();
    const detail=await fs.promises.readFile(path.join(dir,'failure.txt'),'utf8').catch(()=>'');
    if(detail.includes('位置不匹配'))fail('PowerPoint 中的试算区位置与网页不同。');
    if(detail.includes('未检测到'))fail('对照审查需要桌面 PowerPoint。');
    fail('PowerPoint 交互回读未完成，请检查 PowerPoint 和 WebView2。');
  }
}
const title='Zuvo Studio 交互放映';
async function assemble(project,fonts,signal){
  const deck=project.deck;
  const plan=interactionPlan(deck);
  if(!hasInteraction(deck))fail('请先插入试算组件或页面跳转。');
  const notices=project.deliveryIssues();
  if(notices.length)fail(notices[0].message);
  const controls=plan.widgets.length, buttons=plan.links.filter(x=>x.caption);
  const hosted=controls>0||buttons.length>0;
  if(hosted && (!fs.existsSync(path.join(player,'ZuvoPlayer.exe'))||process.platform!=='win32'))
    fail('本版本未配备 Windows 交互放映器，仍可单独导出网页。');
  const current=()=>{if(signal.aborted || project.trashed || project.deck!==deck)blocked()};
  const pptx=await prepareExport(project,fonts,'interactive');
  current();
  const html=await prepareExport(project,fonts,'web');
  current();
  await inspectInteraction(pptx,html,deck);
  const output=new JSZip();
  const report={revision:deck.revision,slides:deck.slides.length,links:plan.links.length,controls,
    runtime:hash(scenarioRuntime()),powerpoint:hash(pptx),html:hash(html),samples:0};
  output.file('Presentation.pptx',pptx,{compression:'STORE'});
  output.file('Show.html',html);
  if(hosted){
    const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'zuvo-compare-'));
    try {
      await fs.promises.writeFile(path.join(dir,'Presentation.pptx'),pptx);
      await fs.promises.writeFile(path.join(dir,'Show.html'),html);
      const expected=plan.widgets.map(checkpoints);
      const web=await webCheck(dir,plan.widgets,signal);current();
      equal(web,expected,'网页滑块与试算结果不一致。');
      const office=await officeCheck(dir,signal);current();
      equal(office.samples,web,'PowerPoint 放映器与网页的试算结果不一致。');
      equal(office.buttons,buttons.map(({page,to})=>({page,to})),'PowerPoint 放映器的导航目标与网页不同。');
      report.animatedButtons=buttons.length;
      report.samples=web.flat().length;
      report.verified='PowerPoint COM geometry, WebView2 and offline HTML input/reset results';
      for(const name of winFiles)output.file(name,await fs.promises.readFile(path.join(player,name)));
    } finally {
      await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:150}).catch(()=>{});
    }
  }else report.verified='PowerPoint slide relationships and offline HTML targets';
  output.file('review.json',JSON.stringify(report,null,2));
  output.file('打开说明.txt','\uFEFF'+title+'\r\n\r\n请先完整解压。\r\n'+
    (hosted?'在装有桌面 PowerPoint 和 WebView2 的 Windows 电脑上，双击 ZuvoPlayer.exe。直接打开 PPTX 可查看初始值和使用原生跳转。拖动滑块可试算，单击数值可精确输入，RESET 回到初始值。\r\n':'双击 Presentation.pptx，在放映模式中使用页内链接。\r\n')+
    (deck.slides.some(s=>s.elements.some(e=>e.link?.key))?
      '双击 Show.html 可离线放映。点击画面选项，或按放映栏显示的快捷键。PowerPoint 放映使用鼠标点击选项。\r\n':
      '双击 Show.html 可离线放映。使用方向键翻页，Esc 退出放映。\r\n')+
    '此包只对应本次导出。请在 Studio 更改参数后重新导出，勿混用不同版本的放映器和文稿。');
  const bytes=await output.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:1}});
  current();
  return {bytes,report};
}

// Build after editing settles, once per source revision. The export button
// reads the verified file. A more recent edit poisons any in-flight result.
export function interactivePackages(fonts) {
  const tasks=new Map(),watched=new WeakSet();
  function forget(project){
    const state=tasks.get(project);
    if(!state)return;
    state.controller.abort();clearTimeout(state.timer);
    tasks.delete(project);
  }
  function prepare(project,delay=0){
    const revision=project.deck.revision;
    const old=tasks.get(project);
    if(old?.revision===revision && old.phase!=='failed'){
      if(!delay && old.timer){clearTimeout(old.timer);old.start();}
      return old;
    }
    forget(project);
    const controller=new AbortController(),{signal}=controller;
    const state={revision,phase:'preparing',controller};
    tasks.set(project,state);
    state.start=()=>{
      state.timer=null;
      state.promise=(async()=>{
        const key=inputs(project,fonts).key;
        const {bytes,report}=await assemble(project,fonts,signal);
        if(signal.aborted||revision!==project.deck.revision||key!==inputs(project,fonts).key)blocked();
        const name=nameFor(project);
        const folder=path.join(project.dir,'exports');
        await fs.promises.mkdir(folder,{recursive:true});
        const file=path.join(folder,name);
        const tmp=path.join(folder,'.'+randomUUID()+'.tmp');
        try{
          await fs.promises.writeFile(tmp,bytes,{flag:'wx'});
          if(signal.aborted||revision!==project.deck.revision)blocked();
          fs.renameSync(tmp,file);
        }finally{await fs.promises.unlink(tmp).catch(()=>{});}
        const record={identity:fingerprint(project,key),digest:hash(bytes),report};
        const receipt=file+'.json';
        try{
          fs.writeFileSync(tmp,JSON.stringify(record),{flag:'wx'});
          fs.renameSync(tmp,receipt);
        }finally{await fs.promises.unlink(tmp).catch(()=>{});}
        Object.assign(state,{phase:'ready',file,name,key,report,stamp:stamp(file)});
      })().catch(error=>{
        state.phase='failed';
        state.message=error instanceof RuntimeError?error.message:'交互包生成失败，请检查素材或重试。';
      });
    };
    if(delay){state.timer=setTimeout(state.start,delay);state.timer.unref();}
    else state.start();
    return state;
  }
  function watch(project){
    if(watched.has(project))return;
    watched.add(project);
    if(hasInteraction(project.deck)){
      const name=nameFor(project),file=path.join(project.dir,'exports',name);
      try{
        const record=JSON.parse(fs.readFileSync(file+'.json','utf8'));
        const key=inputs(project,fonts).key;
        if(stamp(file)&&record.report?.revision===project.deck.revision&&
           record.identity===fingerprint(project,key)&&record.digest===hash(fs.readFileSync(file))){
          tasks.set(project,{revision:project.deck.revision,controller:new AbortController(),
            phase:'ready',file,name,key,report:record.report,stamp:stamp(file)});
        }
      }catch{/* No reusable artifact for this revision. */}
    }
    project.on('event',e=>{
      if(!Number.isInteger(e.revision)||tasks.get(project)?.revision===project.deck.revision)return;
      forget(project);
      if(hasInteraction(project.deck))prepare(project,1100);
    });
    project.on('trashed',()=>forget(project));
  }
  function status(project){
    const s=tasks.get(project);
    if(!s||s.revision!==project.deck.revision)return {phase:'idle',revision:project.deck.revision};
    if(s.phase==='ready'&&(stamp(s.file)!==s.stamp||s.key!==inputs(project,fonts).key)){forget(project);return {phase:'idle',revision:project.deck.revision}}
    return {phase:s.phase,revision:s.revision,message:s.message,report:s.report,name:s.name};
  }
  async function ready(project,revision){
    if(revision!==project.deck.revision)blocked();
    const s=status(project);
    if(s.phase==='ready')return s;
    const task=prepare(project);
    await task.promise;
    const result=status(project);
    if(result.phase==='failed')fail(result.message);
    if(result.phase!=='ready'||result.revision!==revision)blocked();
    return result;
  }
  return {watch,ready,status,close(){for(const project of tasks.keys())forget(project)}};
}
