// One disposable browser process, using anonymous pipes rather than a
// debugging port. Print only after Studio confirms fonts and media are ready.
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {RuntimeError} from '../runtime/deck.js';
const failure=msg=>new RuntimeError('INVALID',msg);
export async function printBrowser({chrome,dir,url,ready,signal}){
  const browser=spawn(chrome,['--headless=new','--remote-debugging-pipe','--disable-extensions',
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  const [input,output]=browser.stdio.slice(3);
  const pending=new Map();
  let seq=0,partial='',closed=false,abort;
  const interrupted=new Promise((_,reject)=>{abort=reject;});
  const exit=new Promise(resolve=>browser.once('close',resolve));
  const lost=()=>{closed=true;abort(failure('本机打印进程已退出。'));};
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
      if(message.error)waiting.reject(failure('浏览器未能完成 PDF 打印。'));
      else waiting.resolve(message.result);
    }
  });
  const cancel=()=>abort(failure('已取消 PDF 导出。'));
  const timeout=setTimeout(()=>abort(failure('PDF 生成超时，请检查视频与图片。')),120000);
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
  }finally{
    clearTimeout(timeout);
    signal?.removeEventListener('abort',cancel);
    if(!closed)send('Browser.close').catch(()=>{});
    await Promise.race([exit,sleep(2200,undefined,{ref:false})]);
    if(!closed)browser.kill();
  }
}
