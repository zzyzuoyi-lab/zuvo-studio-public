// Only a native Studio window can disclose a selected absolute path. Browser
// clients keep the paste field. Picking a folder does not itself link it.
export function bindPathPicker(input,kind){
  const bridge=window.chrome?.webview;
  if(!bridge?.postMessage||!bridge.addEventListener)return;
  const button=document.createElement('button');
  button.type='button';button.className='btn browse-path';
  button.textContent='浏览…';
  input.after(button);
  button.onclick=()=>{
    if(button.disabled)return;
    button.disabled=true;
    const stop=()=>{clearTimeout(timer);bridge.removeEventListener('message',accept);button.disabled=false;};
    const accept=event=>{
      if(typeof event.data!=='string'||!event.data.startsWith(kind+':'))return;
      stop();
      if(!input.isConnected||!input.closest('#sheet.on')||input.disabled)return;
      const path=event.data.slice(kind.length+1);
      if(path){input.value=path;input.dispatchEvent(new Event('input',{bubbles:true}));}
      input.focus();
    };
    const timer=setTimeout(stop,120000);
    bridge.addEventListener('message',accept);
    try{bridge.postMessage(kind);}catch{stop();}
  };
}
