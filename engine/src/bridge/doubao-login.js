import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {doubaoAuthStatus} from './doubao-status.js';
import {decodePngRgb} from '../export/compare-png.js';
import {encodePng} from '../components/png.js';

// Only export black/white modules. Metadata and arbitrary pixels from the
// native CLI's temporary PNG must never reach the Studio renderer.
function qrImage(bytes) {
  if (bytes.length < 33 || bytes[24]!==8 || bytes[25]!==0) return;
  const w=bytes.readUInt32BE(16);
  if (w<87 || w>1024 || bytes.readUInt32BE(20)!==w) return;
  const {rgb}=decodePngRgb(bytes);
  const first=rgb.indexOf(0)/3;
  if(!Number.isInteger(first)||first<=0)return;
  const margin=first%w;
  if(margin!==Math.floor(first/w)||margin%4)return;
  const step=margin/4, side=w/step-8;
  if(!Number.isInteger(side)||side<21||side>177||(side-21)%4)return;
  const at=(x,y)=>rgb[((y+4)*step*w+(x+4)*step)*3];
  for(const [left,top] of [[0,0],[side-7,0],[0,side-7]]){
    for(let y=0;y<7;y++)for(let x=0;x<7;x++){
      const edge=Math.min(x,y,6-x,6-y);
      if(at(left+x,top+y)!==(edge===1?255:0))return;
    }
  }
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const value=rgb[(y*w+x)*3];
    const border=Math.min(x,y,w-1-x,w-1-y)<margin;
    if((value!==0&&value!==255)||value!==(border?255:at(Math.floor(x/step)-4,Math.floor(y/step)-4)))return;
  }
  const png=encodePng(w,w,(x,y)=>{
    const value=rgb[(y*w+x)*3];
    return [value,value,value,255];
  });
  return 'data:image/png;base64,'+png.toString('base64');
}

function readQr(dir) {
  // Never use arbitrary paths from command output. Only inspect new children
  // of this request's private temporary directory, one level deep.
  for(const d of fs.readdirSync(dir,{withFileTypes:true})){
    if(!d.isDirectory()||!/^scoped_dir[\w.-]+$/.test(d.name))continue;
    const file=path.join(dir,d.name,'qrcode.png');
    if(!fs.existsSync(file))continue;
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.nlink!==1||stat.size>512*1024||fs.realpathSync.native(file)!==file)return;
    const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    try{
      const opened=fs.fstatSync(fd);
      if(!opened.isFile()||opened.nlink!==1||opened.dev!==stat.dev||opened.ino!==stat.ino||opened.size!==stat.size)return;
      const bytes=Buffer.alloc(opened.size);
      if(fs.readSync(fd,bytes)!==bytes.length)return;
      return qrImage(bytes);
    }finally{fs.closeSync(fd);}
  }
}

// Login may run under a shared service. Never send its diagnostics or file
// paths to a client. Report only categories the user can act on.
function reasonFor(code,text) {
  if(/net_error\s*=\s*-[1-9]\d*|ECONNRESET|ERR_CONNECTION_|ERR_INTERNET_DISCONNECTED|网络.{0,5}(?:异常|中断|断开|超时|失败)|连接.{0,5}(?:断开|中断|重置|关闭|失败)|connection (?:reset|closed|failed)/i.test(text))return 'login_network';
  if(code===7||/登录正在进行|正在登录|login (?:already )?in progress/i.test(text))return 'login_busy';
  return 'login_failed';
}

// Each login runs in its own QR directory. All profile variables stay the
// same on login and verification, including a portable installation's HOME.
function run(found,env,dir,{signal,timeout,onQr,qrTimeout=18000}) {
  return new Promise(resolve=>{
    const login=!!onQr;
    const args=login?['login','--qr=png']:['auth','status','--verify'];
    const child=spawn(found.file,[...found.args,...args],{
      env:login?{...env,TMPDIR:dir,TEMP:dir,TMP:dir}:env,cwd:os.tmpdir(),
      windowsHide:true,shell:false,stdio:['ignore','pipe','pipe'],
    });
    let bytes=0,stdout='',stderr='',settled=false,presented=false,drain;
    const final=(reason,kill=false)=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);clearTimeout(drain);clearInterval(watch);
      signal?.removeEventListener('abort',abort);
      // Let the foreground command release its temporary PNG before removing
      // the directory. A resident service must not keep this request alive.
      const running=kill&&child.pid&&child.exitCode===null&&child.signalCode===null;
      if(running){
        const grace=setTimeout(()=>resolve(reason),750);
        child.once('exit',()=>{clearTimeout(grace);resolve(reason);});
        child.kill('SIGKILL');
      }
      child.stdout.destroy();child.stderr.destroy();
      if(!running)resolve(reason);
    };
    const abort=()=>final('cancelled',true);
    const timer=setTimeout(()=>final('timeout',true),timeout);
    const started=Date.now();
    const show=()=>{
      if(settled||presented)return;
      // Some Windows releases print the pathname before closing the PNG.
      // Others buffer stdout, use stderr, or shorten a non-ASCII path.
      let qr;
      try{qr=readQr(dir);}catch{/* A pending write may not be readable yet. */}
      if(qr){
        presented=true;
        clearInterval(watch);
        try{onQr(qr);}catch{final('login_failed',true);}
      }else if(Date.now()-started>=qrTimeout){
        const text=stdout+'\n'+stderr;
        const error=reasonFor(null,text);
        final(error!=='login_failed'?error:/qrcode\.png/i.test(text)?'login_failed':'qr_timeout',true);
      }
    };
    const watch=login?setInterval(show,180):null;
    const done=code=>{
      if(settled)return;
      if(login)show();
      const text=stdout+'\n'+stderr;
      if(login){
        if(code!==0 || (!presented&&/qrcode\.png/i.test(text))){
          const reason=reasonFor(code,text);
          // The native QR request also has a ~15 s deadline. Some versions
          // exit early with only a generic failure when that deadline fires.
          if(!presented && reason==='login_failed' && Date.now()-started>=15000
              && !/qrcode\.png/i.test(text))return final('qr_timeout');
          return final(reason);
        }
        return final();
      }
      const auth=doubaoAuthStatus(code,text);
      if(auth==='signed_in')return final();
      if(auth==='signed_out')return final('signed_out');
      final(reasonFor(code,text));
    };
    signal?.addEventListener('abort',abort,{once:true});
    child.once('error',()=>final('login_failed',true));
    // A shared service can inherit pipe handles. Prefer close to drain the
    // last chunk, but never wait minutes after the foreground command exited.
    child.once('exit',code=>{if(!settled)drain=setTimeout(()=>done(code),250);});
    child.once('close',done);
    for(const stream of [child.stdout,child.stderr]){
      stream.on('error',()=>final('login_failed',true));
      stream.setEncoding('utf8').on('data',chunk=>{
        if(settled)return;
        if((bytes+=Buffer.byteLength(chunk))>256*1024)return final('login_failed',true);
        if(stream===child.stderr)stderr+=chunk;else stdout+=chunk;
        if(login&&!presented&&(stdout+stderr).includes('qrcode.png'))show();
      });
    }
    if(signal?.aborted)abort();
  });
}

export async function doubaoLogin(found,env,state,{signal,onQr,onVerifying,timeout=180000,qrTimeout=18000}) {
  const failed=reason=>({...state,auth:'signed_out',reason});
  if(signal?.aborted)return failed('cancelled');
  if(!found?.file||typeof onQr!=='function')return failed('login_failed');
  let dir;
  try{
    dir=await fs.promises.mkdtemp(path.join(fs.realpathSync.native(os.tmpdir()),'zuvo-qr-'));
    let presented=false;
    const reason=await run(found,env,dir,{signal,timeout,onQr:qr=>{presented=true;onQr(qr);},qrTimeout});
    if(signal?.aborted)return failed('cancelled');
    // Some builds close the QR process before the shared service confirms
    // the login. Check for an accepted account before reporting a late error.
    if(reason && (!presented || reason==='timeout' || reason==='cancelled'))return failed(reason);
    onVerifying?.();
    // Verification can lag the QR command while the shared service commits
    // its account. Only retry the read, never restart an accepted login.
    const until=Date.now()+15000;
    let status;
    for(const wait of [0,400,1000]){
      if(wait)await delay(wait,undefined,{signal});
      if(signal?.aborted)return failed('cancelled');
      if(Date.now()>=until)return failed('timeout');
      status=await run(found,env,dir,{signal,timeout:until-Date.now()});
      if(!status)return {...state,auth:'signed_in',reason:undefined};
      if(!['signed_out','login_busy'].includes(status))break;
    }
    return failed(status==='signed_out' ? reason||'login_unconfirmed' : status);
  }catch{
    return failed(signal?.aborted?'cancelled':'login_failed');
  }finally{
    if(dir)await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
