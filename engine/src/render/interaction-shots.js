import {promises as fs} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {findChrome} from './screenshot.js';
import {withPage} from './print-browser.js';
import {scenarioRuntime, scenarioConfig,isDeparture} from '../../studio/scenario.js';

// Flatten only the initial face of the instrument for ordinary PowerPoint.
// Its live parameters and the same drawing code travel separately in the PPTX.
export async function controlShots(deck) {
  const items=deck.slides.flatMap(s=>s.elements.filter(e=>e.scenario||isDeparture(e)));
  const images=new Map();
  if(!items.length)return images;
  const chrome=findChrome();
  if(!chrome)return images;
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-control-'));
  try{
    await withPage({chrome,dir},async call=>{
      await call('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:0}});
      for(const el of items){
        const width=Math.ceil(el.w),height=Math.ceil(el.h);
        if(width<1||height<1||width>1280||height>720)continue;
        await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1.5,mobile:false});
        const init=el.scenario?'renderScenario':'renderDeparture';
        const arg=el.scenario?scenarioConfig(el.scenario):el.text;
        const r=await call('Runtime.evaluate',{awaitPromise:true,expression:`(async()=>{
          document.body.style.cssText="margin:0;width:100vw;height:100vh;overflow:hidden";
          ${scenarioRuntime()}
          ${init}(document.body,${JSON.stringify(arg)},false);
          await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        })()`});
        if(r.exceptionDetails)throw Error('交互组件封面未能绘制。');
        const {data}=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
        images.set(el.id,'image/png;base64,'+data);
      }
    });
    return images;
  }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:4}).catch(()=>{})}
}
