// The editor stays mounted while presenting. No second WebView or editor
// session, so drafts, selection, history and model settings survive Escape.
let show;

export function presentInPlace(href){
  const url=new URL(href,location.href);
  if(url.origin!==location.origin || url.pathname!=='/present')return;
  if(show){show.focus();return;}
  const opener=document.activeElement;
  const dialog=document.createElement('dialog');
  const frame=document.createElement('iframe');
  const back=document.createElement('button');
  frame.title='放映';
  frame.allow='fullscreen';
  frame.src=url.href;
  dialog.className='presentation-window';
  back.type='button';back.textContent='返回编辑  Esc';
  const focus=()=>frame.contentWindow?.focus();
  const close=()=>{
    if(!show)return;
    removeEventListener('message',onMessage);
    if(document.fullscreenElement===frame)document.exitFullscreen().catch(()=>{});
    dialog.close();
    frame.remove();
    dialog.remove();
    show=null;
    opener?.focus({preventScroll:true});
  };
  const onMessage=e=>{
    if(e.origin===location.origin && e.source===frame.contentWindow && e.data==='zuvo:exit-show')close();
  };
  addEventListener('message',onMessage);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  back.onclick=close;
  frame.onload=focus;
  dialog.append(frame,back);
  document.body.append(dialog);
  show={focus,close};
  dialog.showModal();
  focus();
}
export function bindWindow(){
  window.zuvoPresent=presentInPlace;
  document.addEventListener('click',event=>{
    const anchor=event.target.closest?.('a[href^="/present?"]');
    if(anchor){event.preventDefault();presentInPlace(anchor.href);}
  });
  if(!document.querySelector('meta[name=zuvo-window-tracker]'))return;
  const token=document.querySelector('meta[name=zppt-token]')?.content;
  if(!token)return;
  let connection;
  const join=()=>{
    if(connection)return;
    connection=new EventSource('/api/window?token='+encodeURIComponent(token));
    connection.onmessage=e=>{if(e.data==='focus')window.focus()};
  };
  addEventListener('pagehide',()=>{connection?.close();connection=null});
  addEventListener('pageshow',join);
  join();
}
