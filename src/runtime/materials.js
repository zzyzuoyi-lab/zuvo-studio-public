// Project-bound read-only source. Local paths never enter the deck or a job.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {RuntimeError} from './deck.js';
import {TYPES,sniff} from './attachments.js';
import {extract} from './extract.js';

const error=(code,msg)=>{throw new RuntimeError(code,msg);};
const denied=/^(?:\.|~\$|node_modules$|__pycache__$|credentials?(?:\.|$)|auth\.json$|id_rsa|secrets?(?:\.|$)|passwords?(?:\.|$)|cookies?(?:\.|$)|token[s]?(?:\.|$)|desktop\.ini$)/i;
const supported=n=>Object.hasOwn(TYPES,path.extname(n).slice(1).toLowerCase());
const inside=(root,file)=>{
  const rel=path.relative(root,file);
  return !!rel && !path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep);
};
const MAX_ITEMS=25000,MAX_VISITS=100000;
function rootPath(dir){
  if(typeof dir!=='string'||!path.isAbsolute(dir)||/^\\\\[?.]\\/.test(dir))
    error('INVALID','请输入素材文件夹的绝对路径。');
  try{
    const real=fs.realpathSync.native(dir);
    if(!fs.statSync(real).isDirectory() || real===path.parse(real).root)throw Error();
    return real;
  }catch{error('INVALID','无法读取该文件夹。请指定可访问的素材目录，不能选择整个磁盘。');}
}
function metaOf(rel,stat,ref) {
  const ext=path.extname(rel).slice(1).toLowerCase();
  const id=crypto.createHash('sha256').update(ref+'\0'+rel+'\0'+stat.size+'\0'+stat.mtimeMs).digest('hex').slice(0,24);
  return {id,name:path.basename(rel),relative:rel.split(path.sep).join('/'),size:stat.size,kind:TYPES[ext][0]};
}
export class Materials {
  constructor(dir){
    this.file=path.join(dir,'.zuvo-materials.json');
    this.entries=new Map();
    try { const saved=JSON.parse(fs.readFileSync(this.file,'utf8'));
      if(typeof saved.dir==='string' && typeof saved.ref==='string')this.binding=saved;
    } catch {}
  }
  publicInfo(){
    if(!this.binding)return null;
    return {ref:this.binding.ref,name:path.basename(this.binding.dir),count:this.binding.count,
      skipped:this.binding.skipped,limited:this.binding.limited};
  }
  info(){
    return this.binding ? {...this.publicInfo(),dir:this.binding.dir} : null;
  }
  detach(){
    fs.rmSync(this.file,{force:true});
    this.binding=null;this.entries.clear();this.scanned=false;
  }
  async bind(dir,refresh=false){
    const prior=this.binding;
    const root=rootPath(dir);
    if(refresh && prior?.dir!==root)error('INVALID','素材目录已更改，请重新授权。');
    const ref=refresh?prior.ref:crypto.randomUUID();
    const stack=[root],entries=new Map();
    let skipped=0,visited=0,limited=false;
    while(stack.length){
      const current=stack.pop();
      let list;
      try{
        const real=await fs.promises.realpath(current);
        if(real!==current || current!==root && !inside(root,real))throw Error();
        list=await fs.promises.readdir(real,{withFileTypes:true});
      }catch{
        if(current===root)error('INVALID','目录不可访问。');
        skipped++;continue;
      }
      for(const child of list){
        if(++visited>MAX_VISITS||entries.size>=MAX_ITEMS){limited=true;break;}
        if(denied.test(child.name)||child.isSymbolicLink()){skipped++;continue;}
        const file=path.join(current,child.name);
        if(child.isDirectory()){stack.push(file);continue;}
        if(!child.isFile()||!supported(child.name)){skipped++;continue;}
        try{
          const stat=await fs.promises.lstat(file);
          if(!stat.isFile() || !stat.size || stat.nlink>1){skipped++;continue;}
          const item=metaOf(path.relative(root,file),stat,ref);
          entries.set(item.id,item);
        }catch{skipped++;}
      }
      if(limited)break;
    }
    if(prior!==this.binding)error('INVALID','素材目录已改变，请重试。');
    const record={dir:root,ref,count:entries.size,skipped,limited};
    const tmp=this.file+'.'+crypto.randomUUID();
    fs.writeFileSync(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,this.file);
    this.binding=record;this.entries=entries;this.scanned=true;
    return this.info();
  }
  ensure(ref){
    if(!ref||this.binding?.ref!==ref)error('FORBIDDEN','工作区未授权、已断开或已换目录，请重新发送任务。');
  }
  async list(ref,{query='',offset=0,limit=50,kind}={}){
    this.ensure(ref);
    if(!this.scanned)await this.bind(this.binding.dir,true);
    this.ensure(ref);
    const q=String(query).trim().toLowerCase();
    const start=Math.max(0,Math.floor(Number(offset)||0));
    const n=Math.max(1,Math.min(100,Math.floor(Number(limit)||50)));
    const all=[...this.entries.values()].filter(e=>(!kind||e.kind===kind)&&e.relative.toLowerCase().includes(q));
    return {source:this.publicInfo(),total:all.length,items:all.slice(start,start+n),
      next:start+n<all.length?start+n:null};
  }
  async fileData(ref,id,limit) {
    this.ensure(ref);
    if(!this.scanned)await this.bind(this.binding.dir,true);
    this.ensure(ref);
    const item=this.entries.get(id);
    if(!item)error('NOT_FOUND','素材不存在，请刷新目录。');
    const root=this.binding.dir, file=path.join(root,item.relative);
    if(!inside(root,file))error('FORBIDDEN','超出授权范围。');
    let bytes;
    try {
      const resolved=await fs.promises.realpath(file);
      if(resolved!==file || !inside(root,resolved))throw Error();
      const handle=await fs.promises.open(resolved,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
      try{
        const stat=await handle.stat(), checked=await fs.promises.lstat(file);
        if(!stat.isFile()||stat.nlink>1||!checked.isFile()||checked.ino!==stat.ino||
            (await fs.promises.realpath(file))!==resolved||metaOf(path.relative(root,file),stat,ref).id!==id)throw Error();
        if(stat.size>limit)error('TOO_LARGE',`单个素材超过 ${Math.round(limit/1048576)} MB。`);
        bytes=await handle.readFile();
        if(bytes.length!==stat.size)throw Error();
      }finally{await handle.close();}
    }catch(e){if(e instanceof RuntimeError)throw e;error('NOT_FOUND','素材文件已变化或不可读，请刷新目录。');}
    const type=await sniff(bytes,item.name);
    this.ensure(ref);
    return {item,bytes,type};
  }
  async forJob(project,job,body){
    const ref=job?.material_scope?.ref;
    const verify=()=>{
      this.ensure(ref);
      if(!job?.lease || job.lease.agent_id!==body.agent_id || !['running','claimed'].includes(job.status) ||
          Date.parse(job.lease.expires_at)<=project.registry.now())error('FORBIDDEN','仅当前持有任务的 Agent 可读取素材。');
    };
    verify();
    if(body.action==='list'){
      const result=await this.list(ref,body);verify();return result;
    }
    if(!['read','asset'].includes(body.action))error('INVALID','不支持该素材操作。');
    const data=await this.fileData(ref,body.file_id,project.attachments.limits.file_bytes);
    verify();
    const {item,bytes,type}=data;
    if(body.action==='asset')return project.importMedia(item.name,bytes,type);
    if(type.kind==='image'){
      if(bytes.length>project.attachments.limits.image_read_bytes)return {item,info:type.info,note:'大图可用 asset 按原始分辨率置入，再通过 render_slide 检查。'};
      return {item,info:type.info,image:{mime:type.mime,base64:bytes.toString('base64')}};
    }
    if(type.kind==='video')return {item,info:type.info,note:'使用 asset 导入原视频。'};
    const x=await extract(bytes,type.kind);
    verify();
    const section=Math.max(1,Math.floor(Number(body.section)||1)),offset=Math.max(0,Math.floor(Number(body.offset)||0));
    const text=x.sections[section-1]?.text||'';
    const end=Math.min(text.length,offset+16000);
    return {item,status:x.status,notes:x.notes,sections:x.sections.length,section,offset,text:text.slice(offset,end),
      next:end<text.length?{section,offset:end}:section<x.sections.length?{section:section+1,offset:0}:null};
  }
}
