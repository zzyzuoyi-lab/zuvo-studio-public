// One disposable browser process, using anonymous pipes rather than a
// debugging port. Print only after Studio confirms fonts and media are ready.
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {RuntimeError} from '../runtime/deck.js';
const failure=msg=>new RuntimeError('INVALID',msg);
export async function withPage({chrome,dir,signal},work,printing=false){
  const browser=spawn(chrome,['--headless=new','--remote-debugging-pipe','--disable-extensions',
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  const [input,output]=browser.stdio.slice(3);
  const pending=new Map();
  let seq=0,partial='',closed=false,abort;
  const interrupted=new Promise((_,reject)=>{abort=reject;});
  const exit=new Promise(resolve=>browser.once('close',resolve));
  const lost=()=>{closed=true;abort(failure('本机渲染进程已退出。'));};
  browser.once('error',lost);browser.once('exit',lost);
  input.on('error',lost);output.on('error',lost);
  output.setEncoding('utf8');
  output.on('data',chunk=>{
    const messages=(partial+chunk).split('\0');
    partial=messages.pop();
    for(const text of messages){
      let message;
      try{message=JSON.parse(text);}catch{lost();return;}
      const waiting=pending.get(message.id);
      if(!waiting)continue;
      pending.delete(message.id);
      if(message.error)waiting.reject(failure(printing?'浏览器未能完成 PDF 打印。':'浏览器未能完成画面渲染。'));
      else waiting.resolve(message.result);
    }
  });
  const cancel=()=>abort(failure(printing?'已取消 PDF 导出。':'已取消画面渲染。'));
  const timeout=setTimeout(()=>abort(failure(printing?'PDF 生成超时，请检查视频与图片。':'页面渲染超时。')),printing?120000:30000);
  signal?.addEventListener('abort',cancel,{once:true});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    const id=++seq;
    pending.set(id,{resolve,reject});
    input.write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
  const race=request=>Promise.race([interrupted,request]);
  try{
    if(signal?.aborted)cancel();
    const {targetId}=await race(send('Target.createTarget',{url:'about:blank'}));
    const {sessionId}=await race(send('Target.attachToTarget',{targetId,flatten:true}));
    const call=(method,params)=>race(send(method,params,sessionId));
    return await race(work(call,race));
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',cancel);
    if(!closed)send('Browser.close').catch(()=>{});
    await Promise.race([exit,sleep(2200,undefined,{ref:false})]);
    if(!closed)browser.kill();
  }
}

// A maximized window, desktop scaling or a small monitor can clip a CLI
// screenshot. Capture a CSS viewport independently of the host monitor.
export function captureBrowser({chrome,dir,url,width,height,signal,stage=false}){
  return withPage({chrome,dir,signal},async call=>{
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await call('Emulation.setScrollbarsHidden',{hidden:true});
    const nav=await call('Page.navigate',{url});
    if(nav.errorText)throw failure('无法加载本机预览。');
    const expression=stage
      ? "document.body?.dataset.ready==='1' && !!document.querySelector('#stage.zp-stage')"
      : "location.protocol==='file:' && document.readyState==='complete' && !!document.querySelector('svg')";
    for(let i=0;;i++){
      const s=await call('Runtime.evaluate',{expression,returnByValue:true});
      if(s.result.value)break;
      if(i>=350)throw failure('本机预览没有及时加载。');
      await sleep(50);
    }
    const ready=await call('Runtime.evaluate',{awaitPromise:true,returnByValue:true,
      expression:`(async()=>{await document.fonts.ready; await Promise.all(Array.from(document.images,im=>im.decode()));
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));return true;})()`});
    if(ready.exceptionDetails||ready.result?.value!==true)throw failure('预览图片或字体未能加载。');
    const {data}=await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:true,
      clip:{x:0,y:0,width,height,scale:1}});
    return Buffer.from(data,'base64');
  });
}

export function printBrowser({chrome,dir,url,ready,signal}){
  return withPage({chrome,dir,signal},async(call,race)=>{
    await call('Page.navigate',{url});
    if(!await race(ready))throw failure('图片、字体或视频未能加载完整。请检查素材并为视频指定封面。');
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
