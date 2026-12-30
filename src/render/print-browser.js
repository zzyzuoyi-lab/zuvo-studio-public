// A disposable browser and anonymous DevTools pipes. Only report known phases,
// HTTP status codes and a small set of browser errors. CDP messages, URLs,
// stderr and exceptions in the page can all contain confidential material.
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {RuntimeError} from '../runtime/deck.js';

const stages={
  startup:['启动本机浏览器',12000],
  navigation:['打开本机预览',9000],
  bootstrap:['启动独立预览页',5500],
  modules:['加载绘图模块',8500],
  project:['读取文稿',9000],
  page:['绘制页面',10000],
  media:['加载图片或视频',12000],
  fonts:['加载字体',9000],
  frame:['等待画面就绪',3000],
  screenshot:['截取画面',9000],
  review:['采样页面和素材',45000],
  printReady:['准备 PDF 页面',120000],
  print:['生成 PDF',120000]
};
const failure=(stage,reason)=>new RuntimeError('INVALID',stages[stage][0]+reason,{stage});
const httpStatus=value=>/^[45]\d\d$/.test(value)?'（HTTP '+value+'）':'';
const cancelled=printing=>new RuntimeError('CANCELLED',printing?'已取消 PDF 导出。':'已取消画面渲染。');
function launchError(error){
  const reason=error.code==='ENOENT'?'，找不到可执行文件，请检查 ZPPT_CHROME'
    :['EACCES','EPERM'].includes(error.code)?'，浏览器没有执行权限':'，请检查浏览器安装和临时目录权限';
  return failure('startup','失败'+reason+'。');
}

export async function withPage({chrome,dir,signal,auth,review=false,recovery,timeoutMs},work,printing=false){
  if(signal?.aborted)throw cancelled(printing);
  // Keep Chromium scratch files in the disposable profile, including on abort.
  try{mkdirSync(dir,{recursive:true,mode:0o700});}
  catch{throw failure('startup','失败，无法创建浏览器临时目录。');}
  let browser;
  try{
    browser=spawn(chrome,['--headless=new','--remote-debugging-pipe','--disable-extensions',
      '--no-first-run','--no-default-browser-check','--disable-background-networking','--mute-audio',
      '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
      ...(recovery?['--disable-gpu']:[]),'--user-data-dir='+dir,'--no-startup-window'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe'],
        env:{...process.env,TEMP:dir,TMP:dir,TMPDIR:dir}});
  }catch(error){throw launchError(error);}
  const [input,output]=browser.stdio.slice(3);
  const exit=new Promise(resolve=>browser.once('close',resolve));
  const pending=new Map();
  let seq=0,stopped,abort,timer,stage;
  const interrupted=new Promise((_,reject)=>{abort=reject;});
  const race=task=>Promise.race([interrupted,task]);
  const stop=error=>{
    if(stopped)return;
    stopped=error;
    abort(error);
    for(const {reject} of pending.values())reject(error);
    pending.clear();
  };
  // Polling and repeated CDP reads must never extend the task deadline.
  const deadline=performance.now()+Math.min(timeoutMs??Infinity,printing?120000:review?45000:30000);
  function enter(next){
    if(!next || next===stage || stopped)return;
    stage=next;
    clearTimeout(timer);
    timer=setTimeout(()=>stop(failure(stage,'超时。')),Math.min(stages[stage][1],deadline-performance.now()));
  }
  enter('startup');
  const cancel=()=>stop(cancelled(printing));
  signal?.addEventListener('abort',cancel,{once:true});
  browser.once('error',error=>stop(launchError(error)));
  browser.once('exit',()=>stop(failure(stage,'时浏览器意外退出。')));
  const disconnected=()=>stop(failure(stage,'时浏览器连接中断。'));
  input?.on('error',disconnected);
  output?.on('error',disconnected);
  output?.on('end',disconnected);
  output?.setEncoding('utf8');
  const fragments=[];
  output?.on('data',chunk=>{
    // Large PNG/PDF responses span many reads. Only scan new bytes for the
    // delimiter, instead of copying and rescanning the growing message.
    const messages=chunk.split('\0');
    const tail=messages.pop();
    for(const part of messages){
      fragments.push(part);
      const text=fragments.length===1?part:fragments.join('');
      fragments.length=0;
      let message;
      try{message=JSON.parse(text);}catch{disconnected();return;}
      if(message.method==='Inspector.targetCrashed' || message.method==='Target.detachedFromTarget'){
        stop(failure(stage,'时浏览器页面已关闭或崩溃。'));
        return;
      }
      if(message.method==='Fetch.requestPaused' && auth){
        // CDP applies overrides to this one request, never its redirect.
        const {request,requestId}=message.params;
        // Retry can serve the exact built-in renderer from the installed app.
        // Project, font and media access still goes through the authenticated server.
        const local=request.method==='GET'&&recovery?.get(request.url);
        if(local){
          send('Fetch.fulfillRequest',{requestId,responseCode:200,body:local.body,
            responseHeaders:[{name:'Content-Type',value:local.type},{name:'Cache-Control',value:'no-store'}]},
            message.sessionId).catch(stop);
          continue;
        }
        const params={requestId};
        if(request.method==='GET' && (request.url.startsWith(auth.base) || request.url===auth.fonts ||
          (request.url.startsWith(auth.fonts+'/') && /^[a-f0-9]{64}$/.test(request.url.slice(auth.fonts.length+1))))){
          params.headers=Object.entries(request.headers).map(([name,value])=>({name,value}));
          params.headers.push({name:'x-zppt-token',value:auth.token});
        }
        send('Fetch.continueRequest',params,message.sessionId).catch(stop);
        continue;
      }
      if(message.method==='Network.responseReceived'){
        const {type,response}=message.params;
        if(response.status>=400 && ['Document','Stylesheet','Script'].includes(type)){
          stop(failure(type==='Document'?'navigation':'page','失败'+httpStatus(response.status)+'。'));
          return;
        }
        if(printing && type==='Fetch' && response.status>=400 && response.url.includes('/print-session/')){
          stop(failure('printReady','失败'+httpStatus(response.status)+'。'));
          return;
        }
      }
      const waiting=pending.get(message.id);
      if(!waiting)continue;
      pending.delete(message.id);
      if(message.error)waiting.reject(failure(stage,'失败，浏览器拒绝了渲染命令。'));
      else waiting.resolve(message.result);
    }
    if(tail)fragments.push(tail);
  });
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    if(stopped)return reject(stopped);
    const id=++seq;
    pending.set(id,{resolve,reject});
    try{input.write(JSON.stringify({id,method,params,sessionId})+'\0');}
    catch{disconnected();}
  });
  async function run(){
    const {targetId}=await send('Target.createTarget',{url:'about:blank',background:false});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const call=async(method,params,phase)=>{
      enter(phase || ({'Page.navigate':'navigation','Page.captureScreenshot':'screenshot','Page.printToPDF':'print'})[method]);
      const result=await send(method,params,sessionId);
      if(method==='Page.navigate' && result.errorText){
        const code=/^net::ERR_(CONNECTION_REFUSED|CONNECTION_RESET|TIMED_OUT|FILE_NOT_FOUND|ACCESS_DENIED|ABORTED|BLOCKED_BY_CLIENT)$/.test(result.errorText)
          ?'（'+result.errorText+'）':'';
        throw failure('navigation','失败'+code+'，请检查本机预览服务。');
      }
      if(method==='Page.navigate')enter(printing?'printReady':auth?'bootstrap':'page');
      return result;
    };
    await call('Page.bringToFront');
    enter(printing?'printReady':'page');
    return work(call,race);
  }
  try{
    return await race(run());
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener('abort',cancel);
    // A broken pipe does not imply that the process has exited. Try a clean
    // shutdown first, then reap this child even after a transport error.
    stopped ||= cancelled(printing);
    const running=()=>browser.pid && browser.exitCode===null && browser.signalCode===null;
    if(running()){
      if(input?.writable){
        input.write(JSON.stringify({id:++seq,method:'Browser.close'})+'\0');
        await Promise.race([exit,sleep(1500,undefined,{ref:false})]);
      }
      if(running()){
        browser.kill('SIGKILL');
        await Promise.race([exit,sleep(1000,undefined,{ref:false})]);
      }
    }
    input?.destroy();
    output?.destroy();
  }
}

// The window manager can suspend animation frames for an occluded tab even
// with headless Chromium. Wait for layout and fonts, then allow two frames or
// force layout on a short timer. The CDP deadline also bounds a frozen page.
export async function settlePage(call){
  const check=async(stage,expression)=>{
    const result=await call('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression},stage);
    if(result.exceptionDetails || result.result?.value!==true)throw failure(stage,'失败。');
  };
  await check('fonts',`(async()=>{
    void document.body.offsetHeight;
    await document.fonts.ready;
    return ![...document.fonts].some(font=>font.status==='error');
  })()`);
  await check('frame',`new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);void document.body.offsetHeight;resolve(true);};
    const timer=setTimeout(done,250);
    requestAnimationFrame(()=>requestAnimationFrame(done));
  })`);
}

async function waitForPage(call,stage){
  const expression=stage?`(()=>{
    const state=document.body?.dataset;
    return {phase:state?.phase,error:state?.error,status:state?.status,
      ready:state?.ready==='1' && !!document.querySelector('#stage.zp-stage')};
  })()`:`({ready:location.protocol==='file:' && document.readyState==='complete' && !!document.querySelector('svg')})`;
  let phase=stage?'bootstrap':'page';
  for(;;){
    const result=await call('Runtime.evaluate',{expression,returnByValue:true},phase);
    const state=result.result?.value;
    if(result.exceptionDetails || !state)throw failure('page','失败，预览脚本未能执行。');
    if(state.error==='slide')throw failure('project','失败，文稿中没有指定的页面。');
    if(state.error==='project')throw failure('project','失败'+httpStatus(state.status)+'，请检查项目和访问权限。');
    if(state.error==='fonts')throw failure('fonts','失败，请检查工作区字体库。');
    if(state.error==='modules')throw failure('modules','失败，请检查 Studio 程序文件。');
    if(state.error==='media')throw failure('media','失败，请检查图片、视频首帧或封面。');
    if(state.error)throw failure('page','失败，请检查预览脚本和页面内容。');
    if(state.ready)return;
    if(['media','fonts','project','modules','page'].includes(state.phase))phase=state.phase;
    await sleep(50);
  }
}

// Capture a CSS viewport independently of desktop scaling and monitor size.
export function captureBrowser({chrome,dir,url,width,height,signal,stage=false,token,recovery,timeoutMs}){
  const origin=stage && token && new URL(url).origin;
  const auth=origin && /^http:\/\/127\.0\.0\.1(?::\d+)?$/.test(origin)
    ? {base:origin+'/api/projects/',fonts:origin+'/api/fonts',token} : null;
  return withPage({chrome,dir,signal,auth,recovery,timeoutMs},async call=>{
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await call('Emulation.setScrollbarsHidden',{hidden:true});
    if(stage){
      await call('Network.enable',{maxTotalBufferSize:0,maxResourceBufferSize:0});
      if(auth)await call('Fetch.enable',{patterns:[{urlPattern:auth.base+'*'},{urlPattern:auth.fonts+'*'},
        ...(recovery?[{urlPattern:origin+'/render*'},{urlPattern:origin+'/studio/*'}]:[])]});
    }
    await call('Page.navigate',{url});
    await waitForPage(call,stage);
    await settlePage(call);
    const {data}=await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:true,
      clip:{x:0,y:0,width,height,scale:1}});
    if(!data)throw failure('screenshot','失败，浏览器未返回 PNG。');
    return Buffer.from(data,'base64');
  });
}

export function printBrowser({chrome,dir,url,ready,signal}){
  return withPage({chrome,dir,signal},async(call,race)=>{
    await call('Network.enable',{maxTotalBufferSize:0,maxResourceBufferSize:0});
    await call('Page.navigate',{url});
    if(!await race(ready))throw failure('printReady','失败，请检查图片、字体和视频封面。');
    const {stream}=await call('Page.printToPDF',{printBackground:true,displayHeaderFooter:false,
      preferCSSPageSize:true,marginLeft:0,marginTop:0,marginRight:0,marginBottom:0,
      transferMode:'ReturnAsStream'});
    const chunks=[];
    for(;;){
      const {data,base64Encoded,eof}=await call('IO.read',{handle:stream,size:1024*1024});
      chunks.push(Buffer.from(data,base64Encoded?'base64':'utf8'));
      if(eof)break;
    }
    return Buffer.concat(chunks);
  },true);
}
