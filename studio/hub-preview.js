import { TOKEN } from './core.js';

// This stream runs only between the tab and its local Studio. The package
// stays on the server, which checks the selected version and renders its assets.
export async function readPreview(params,session,signal,progress){
  const response=await fetch('/api/templates/community/preview',{
    method:'POST',signal,
    headers:{'content-type':'application/json','accept':'application/x-ndjson','x-zppt-token':TOKEN,'x-hub-session':session},
    body:JSON.stringify(params)
  });
  function fail(info){
    const error=Error(info?.message||'未收到完整的预览信息，请重试。');
    error.info=info;
    throw error;
  }
  // Support a tab reloaded before the local service restarts.
  if(!response.headers.get('content-type')?.includes('application/x-ndjson')){
    const body=await response.json();
    if(!response.ok)fail(body.error);
    return body;
  }
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let rest='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      rest+=decoder.decode(value,{stream:true});
      const records=rest.split('\n');
      rest=records.pop();
      for(const line of records){
        if(!line)continue;
        const message=JSON.parse(line);
        if(message.error)fail(message.error);
        if(message.progress)progress(message.progress);
        if(message.result)return message.result;
      }
    }
  }finally{reader.releaseLock();}
  fail();
}

export async function readyForReview(view,signal){
  // A successful transfer alone does not mean the first slide can be seen.
  const stage=view.querySelector('.zp-stage');
  if(!stage)throw Error('首屏未能绘制，请重试。');
  let timer,cancel;
  if(signal.aborted)throw Error('读取已取消');
  const timeout=new Promise((_,reject)=>{
    cancel=()=>reject(Error('读取已取消'));
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>reject(Error('预览素材载入超时，请重试。')),18000);
  });
  try{
    const images=Array.from(stage.querySelectorAll('img'),img=>
      img.decode().catch(()=>{throw Error('预览图片载入失败，请重试。')}));
    await Promise.race([Promise.all([...images,document.fonts.ready]),timeout]);
  }finally{signal.removeEventListener('abort',cancel);clearTimeout(timer);}
  if(!view.contains(stage)||signal.aborted)throw Error('读取已取消');
}
