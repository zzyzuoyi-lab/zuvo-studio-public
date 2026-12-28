import { api, toast } from './core.js';
export const kitLabels={chart:'图表',cover:'封面题字',font:'字体搭配'};
export const kitLibraries={chart:'图表库',cover:'封面题字',font:'字体库'};
const write=(path,data)=>api('/templates/'+path,{method:'POST',body:JSON.stringify(data)});
export const stylesFor=async kind=>(await api('/templates/styles/'+kind)).items;
export const removeStyle=(kind,id)=>write('styles/remove',{kind,id});
export function browseStyles(kind,close){
  close();
  window.dispatchEvent(new CustomEvent('zuvo:hub',{detail:{category:kitLabels[kind]}}));
}
export async function stageStyle(kind,style,name,button,close){
  if(button.disabled)return;
  button.disabled=true;
  try{
    const packet=await write('styles/create',{kind,style,name});
    if(!button.isConnected)return;
    close();
    window.dispatchEvent(new CustomEvent('zuvo:hub',{detail:{packet}}));
  }catch(e){toast(e.message,{kind:'err'});}
  finally{button.disabled=false;}
}
