// Desktop and browser launchers contend for the same per-user Windows
// named pipe *before* opening a workspace or binding an HTTP port.
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';

function windowPipe(channel=''){
  const key=createHash('sha256').update(os.userInfo().homedir.toLowerCase()+'\0'+(process.env.SESSIONNAME||'')+channel).digest('hex').slice(0,24);
  if(process.platform!=='win32')return path.join(os.tmpdir(),'zuvo-'+key+'.sock');
  return '\\\\.\\pipe\\Zuvo.Studio.Window.'+key;
}
export async function claimWindow(activate,endpoint,channel=''){
  endpoint??=windowPipe(channel);
  const owner=net.createServer(socket=>{
    socket.on('error',()=>{});
    socket.setTimeout(1000,()=>socket.destroy());
    socket.end('open\n');
    activate();
  });
  // One command only: ask the first process to foreground its own window.
  // No filenames, arguments, local URLs or auth data cross this pipe.
  for(let attempt=0;attempt<5;attempt++){
    try{
      await new Promise((resolve,reject)=>{
        owner.once('error',reject);
        owner.listen(endpoint,()=>{
          owner.off('error',reject);
          resolve();
        });
      });
      return {close:()=>new Promise(r=>owner.close(r))};
    }catch(e){
      owner.removeAllListeners('listening');
      if(!['EADDRINUSE','EACCES','EBUSY'].includes(e.code))throw e;
      const found=await new Promise(resolve=>{
        const socket=net.createConnection(endpoint);
        const done=ok=>{socket.destroy();resolve(ok)};
        socket.setTimeout(850,()=>done(false));
        socket.once('data',data=>done(data.toString()==='open\n'));
        socket.once('error',()=>done(false));
        socket.once('end',()=>done(false));
      });
      if(found)return null;
      await pause(100);
    }
  }
  throw Error('Studio 正在关闭或无法获取窗口，请稍后再试。');
}

// A reload reconnects to the same Lite service. Only the UI launcher
// enables this lifecycle. CLI, headless and desktop hosts own their lifetime.
export function browserWindows(onEmpty,{grace=2000,startup=90000}={}){
  const live=new Set();
  let ended=false,timer;
  function schedule(ms){
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!ended&&!live.size){ended=true;onEmpty()}},ms);
    timer.unref();
  }
  schedule(startup);
  return {
    get count(){return live.size;},
    attach(res){
      if(ended){res.writeHead(204);res.end();return;}
      clearTimeout(timer);
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store'});
      live.add(res);
      res.once('close',()=>{
        live.delete(res);
        if(!ended && !live.size)schedule(grace);
      });
      res.write('retry: 300\n\n');
    },
    focus(){
      for(const res of live)res.write('data: focus\n\n');
    },
    close(){
      ended=true;clearTimeout(timer);
      for(const res of live)res.end();
      live.clear();
    }
  };
}
