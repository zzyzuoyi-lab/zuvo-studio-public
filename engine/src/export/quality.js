// Local review of the actual export. Images live only in a private temporary
// directory belonging to this server. A review is never an aesthetic approval.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {pitchReview} from '../../studio/visual-review.js';
import {RuntimeError} from '../runtime/deck.js';
import {screenshotSlide} from '../render/screenshot.js';
import {prepareExport} from './queue.js';
import {renderOffice} from './office-render.js';
import {inspectPackage} from './quality-check.js';
import {comparePng} from './compare-png.js';
import {verifyPackage} from './verify.js';

const fail=(code,msg)=>{throw new RuntimeError(code,msg);};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const absent=()=>fail('NOT_FOUND','审查记录已失效，请重新检查。');
export function qualityService({home,workspaceFonts,port,token,office=renderOffice,snapshot=screenshotSlide}){
  // One report per project. Do not take file names or disk locations from the client.
  const sessions=new Map(),pending=new Map(),stop=new AbortController();
  const root=path.join(home,'Temp');
  const cleanup=dir=>fs.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  const current=(project,deck,signal)=>{
    if(signal.aborted)fail('CANCELLED','已取消本次检查。');
    if(project.trashed||project.deck!==deck)fail('STALE_REVISION','文稿已变化，请重新审查。');
  };
  async function build(project,deck,signal,expected){
    const exported=await prepareExport(project,workspaceFonts,'pptx');
    current(project,deck,signal);
    if(expected && exported.export_id!==expected)fail('STALE_REVISION','导出版本已变化，请重新审查。');
    const bytes=await fs.readFile(exported.file);
    const sha256=hash(bytes);
    const old=sessions.get(project.id);
    if(old?.report.sha256===sha256 && old.report.pages.every(p=>p.comparison))return old.report;
    const {pages}=await inspectPackage(bytes,deck);
    const pitch=pitchReview(deck);
    const history=await verifyPackage(bytes,deck,project.history.items);
    await fs.mkdir(root,{recursive:true});
    const dir=await fs.mkdtemp(path.join(root,'quality-'));
    const report={id:randomUUID(),project:project.id,revision:deck.revision,sha256,pages,engine:null};
    const images=new Map();
    try{
      const input=path.join(dir,'deck.pptx');
      // Render exactly the same bytes inspected above, even if the export is later replaced.
      await fs.writeFile(input,bytes,{flag:'wx'});
      let rendered;
      try{
        rendered=await office(input,dir,{signal,width:1280,height:720});
        report.engine=rendered.engine;
      }catch(e){
        current(project,deck,signal);
        report.error='未完成 PowerPoint 实际渲染，请检查本机 PowerPoint 是否可用。文件结构检查仍可查看。';
      }finally{await fs.unlink(input).catch(()=>{});}
      for(const p of pages){
        current(project,deck,signal);
        const i=p.page-1,source=deck.slides[i],entry=history.pages[i];
        const problem=(kind,message)=>p.issues.push({kind,message,level:'warning'});
        p.slideId=source?.id;
        p.animationCount=entry?.exported?.effects??0;
        p.effects=[...new Set((source?.elements||[]).flatMap(e=>[e.motion].flat().filter(Boolean).map(m=>m.effect)))];
        for(const message of entry?.issues||[])problem('motion',message);
        for(const note of pitch)if(note.slide_id===source?.id)problem('visual',note.message);
        for(const e of source?.elements||[]){
          if(e.type==='image'&&e.role==='inscription')
            problem('editable','主标题使用独立书法图片，可整体替换。如需逐字编辑，请使用原生题名。');
        }
        p.office=!!rendered?.files[i];p.studio=false;
        if(!p.office){
          problem('render','未获取此页的 PowerPoint 实际画面，无法比较像素。');continue;
        }
        images.set(p.page+'/office.png',rendered.files[i]);
        if(!source)continue;
        try{
          const reference=await snapshot({port:port(),token,project:project.id,slide:source.id,signal});
          const actual=await fs.readFile(rendered.files[i]);
          const {diff,...metrics}=comparePng(reference,actual);
          for(const [type,data] of [['studio',reference],['diff',diff]]){
            const file=path.join(dir,p.page+'-'+type+'.png');
            await fs.writeFile(file,data);images.set(p.page+'/'+type+'.png',file);
          }
          p.studio=true;p.comparison=metrics;
          // Review hints only. The user has not set a visual pass threshold.
          if(metrics.meanError>.03||metrics.changedFraction>.08)
            problem('visual','渲染差异较明显。请核对差异图中的字体、裁剪与图层位置。');
        }catch{
          current(project,deck,signal);
          problem('render','未能生成 Studio 对照图或差异图，无法确认画面一致性。');
        }
      }
      current(project,deck,signal);
      if(old)await cleanup(old.dir);
      sessions.set(project.id,{dir,report,images});
      return report;
    }catch(e){await cleanup(dir);throw e;}
  }
  return {
    async run(project,{revision,exportId}={},signal){
      if(!project.deck.slides.length)fail('INVALID','请先添加页面。');
      if(revision!==project.deck.revision)fail('STALE_REVISION','请重新加载当前文稿。');
      const other=pending.get(project.id);
      if(other){
        if(other.deck===project.deck&&(!exportId||other.expected===exportId))return other.work;
        fail('JOB_ACTIVE','上一版文稿还在检查，稍后可重新审查。');
      }
      const combined=signal?AbortSignal.any([signal,stop.signal]):stop.signal;
      const work=build(project,project.deck,combined,exportId);
      pending.set(project.id,{deck:project.deck,work,expected:exportId});
      try{return await work;}finally{pending.delete(project.id);}
    },
    file(project,id,page,name){
      const s=sessions.get(project.id);
      if(!s||s.report.id!==id||s.report.revision!==project.deck.revision)return absent();
      return s.images.get(page+'/'+name)||absent();
    },
    async compare(project,id,page,reference){
      const actual=await fs.readFile(this.file(project,id,page,'office.png'));
      try{
        const {diff,...metrics}=comparePng(reference,actual);
        return {...metrics,diff:'data:image/png;base64,'+diff.toString('base64')};
      }catch{fail('INVALID','请选择可读取的 PNG 或 JPG 参考图。');}
    },
    async close(){
      stop.abort();await Promise.allSettled([...pending.values()].map(j=>j.work));
      await Promise.all([...sessions.values()].map(v=>cleanup(v.dir)));sessions.clear();
    }
  };
}
