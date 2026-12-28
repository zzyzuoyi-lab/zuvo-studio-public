import {parentPort,workerData} from 'node:worker_threads';
import {exportPptx} from './pptx.js';
import {stampMemory} from './identity.js';
import {outlineTitles} from './display-type.js';
import {verifyPackage} from './verify.js';
import {deliveryHistory} from '../runtime/delivery.js';
import {makeCompanion} from '../runtime/lineage.js';
import {offlineHtml} from './offline.js';

const {deck,mode,files,fonts,history,audit}=workerData;
const resolveAsset=src=>files.get(src);
const workspaceFonts={list:()=>fonts.map(({font})=>font),bytes:id=>Buffer.from(fonts.find(row=>row.font.id===id).bytes)};
async function build(){
  if(mode==='web')return {buffer:Buffer.from(offlineHtml(deck,resolveAsset))};
  const output = mode === 'outline' || mode === 'show' || mode === 'interactive'
    ? outlineTitles(deck)
    : {deck, converted: []};
  const {zip,report}=await exportPptx(output.deck,{resolveAsset,workspaceFonts,asPackage:true});
  if(mode==='interactive')return {buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})};
  if(mode==='show'){
    const types=await zip.file('[Content_Types].xml').async('string');
    if(!types.includes('presentationml.presentation.main+xml'))throw Error('无法创建放映文件。');
    zip.file('[Content_Types].xml',types.replace('presentationml.presentation.main+xml','presentationml.slideshow.main+xml'));
    return {buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})};
  }
  const records=mode==='outline'?[]:deliveryHistory(history);
  const {buffer,memory}=await stampMemory(zip,output.deck,{project:deck.id,history:records});
  const result={buffer,memory,companion:JSON.stringify(makeCompanion(memory,records)),
    converted:output.converted,motion:{native:report.animated.length,html_only:report.skipped},
    fonts:report.embeddedFonts||[],effects:{native:report.effects.native.length,transitions:report.effects.transitions.length,skipped:report.effects.skipped}};
  if(audit)result.audit=await verifyPackage(buffer,deck,history);
  return result;
}
try{
  const result=await build();
  const bytes=result.buffer;
  if(bytes.byteOffset || bytes.byteLength!==bytes.buffer.byteLength)result.buffer=Uint8Array.from(bytes);
  parentPort.postMessage(result,[result.buffer.buffer]);
}catch(err){parentPort.postMessage({failure:err.message,code:err.code});}
