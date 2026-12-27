// The client only uploads bytes. Local file names never become server paths.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RuntimeError } from '../runtime/deck.js';
import { FAMILIES, MAX_FONT_BYTES as limit } from '../../studio/fonts.js';

const reserved = new Set(FAMILIES.flatMap(f => [f.face, ...Object.values(f.weights)]).map(s => s.toLowerCase()));
const capacity = 4 * 1024 ** 3;
const maxFaces = 512;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const validId=id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id);
function check(ok,message='无法识别此字体，请选择有效的 TTF 或 OTF 文件。'){
  if(!ok)throw new RuntimeError('UNSUPPORTED_TYPE',message);
}
export function inspectFont(data){
  check(Buffer.isBuffer(data)&&data.length>=100&&data.length<=limit);
  const metadata = readMetadata(data.length, (off,len) => data.subarray(off,off+len));
  return {...metadata, id:hash(data)};
}

// Opening a large library only needs the directory, names and metrics.
// Serve or embed the font only after verifying the full content hash in bytes().
function readMetadata(size, read){
  check(size>=100 && size<=limit);
  const header=read(0,12);
  const ttf=header.readUInt32BE(0)===0x00010000;
  check(ttf||header.toString('latin1',0,4)==='OTTO');
  const count=header.readUInt16BE(4),end=12+count*16;
  check(count>0&&count<=256&&end<=size);
  const directory=read(12,end-12);
  const tables=new Map();
  const needed=new Map([['name',2*1024*1024],['head',54],['OS/2',86],['cmap',4],['maxp',6]]);
  for(let i=0;i<directory.length;i+=16){
    const tag=directory.toString('latin1',i,i+4),off=directory.readUInt32BE(i+8),len=directory.readUInt32BE(i+12);
    check(!tables.has(tag)&&off>=end&&off+len<=size);
    tables.set(tag,needed.has(tag)?read(off,Math.min(len,needed.get(tag))):null);
  }
  const name=tables.get('name'),os=tables.get('OS/2'),head=tables.get('head');
  check(head?.length>=54&&head.readUInt32BE(12)===0x5f0f3cf5&&name?.length>=6&&
    tables.get('cmap')?.length>=4&&tables.get('maxp')?.length>=6&&tables.get('maxp').readUInt16BE(4)>0);
  check(ttf?tables.has('glyf')&&tables.has('loca'):tables.has('CFF ')||tables.has('CFF2'));
  const records=name.readUInt16BE(2),strings=name.readUInt16BE(4);
  check(records<=4096&&6+records*12<=strings&&strings<=name.length);
  const names=new Map(),chinese=new Map();
  for(let i=0;i<records;i++){
    const p=6+i*12,platform=name.readUInt16BE(p),lang=name.readUInt16BE(p+4),id=name.readUInt16BE(p+6);
    const n=name.readUInt16BE(p+8),offset=strings+name.readUInt16BE(p+10);
    check(offset+n<=name.length);
    // Older CJK fonts can repeat the same name in Unicode and legacy GBK.
    // Only decode Unicode records as UTF-16, even when the language matches.
    if(platform!==0 && !(platform===3 && [0,1,10].includes(name.readUInt16BE(p+2))))continue;
    check(n%2===0);
    if(![1,2,4,16].includes(id)||!n||n>512)continue;
    const value=Buffer.from(name.subarray(offset,offset+n)).swap16().toString('utf16le').trim();
    if(!value||value.length>128||/[\x00-\x1f\x7f<>"\\&\u202a-\u202e\u2066-\u2069]/.test(value))continue;
    if(platform===3 && (lang===0x804 || (lang===0x404 && !chinese.has(id))))chinese.set(id,value);
    const rank=platform===3&&lang===0x409?3:platform===3?2:1;
    if((names.get(id)?.rank||0)<rank)names.set(id,{rank,value});
  }
  const regular= !names.get(2)||/^(regular|normal|book|roman|常规|标准)$/i.test(names.get(2).value);
  const family=names.get(1)?.value||names.get(16)?.value;
  const face=(regular?family:names.get(4)?.value)||family||names.get(4)?.value;
  check(!!face);
  // Only regular, static TrueType faces with installable/editable flags
  // and Windows names can go through our existing editable EOT writer.
  const canEmbed=!!(ttf && regular && !tables.has('fvar') && os?.length>=86 &&
      [0,8].includes(os.readUInt16BE(8)) && names.get(1)?.rank===3 && names.get(4)?.rank===3 &&
      !(os.readUInt16BE(62)&1));
  const label=(regular?chinese.get(1):chinese.get(4))||chinese.get(4)||face;
  const version=Number((head.readInt32BE(4)/65536).toFixed(3));
  return {face,label,format:ttf?'ttf':'otf',canEmbed,size,version};
}

// Keep the first face stable. Variants get a persistent local alias, even
// when the primary is removed or the filesystem enumerates files differently.
// Office can only distinguish one font per family name in a presentation.
function variant(item){
  const suffix=item.id.slice(0,12);
  return {...item, nativeFace:item.face, face:item.face+' [zuvo-'+suffix+']',
    label:item.label+' · v'+item.version+' · '+suffix.slice(0,6),canEmbed:false};
}
const leaf=f=>f.id+(f.nativeFace?'.alt.':'.')+f.format;

export class WorkspaceFonts {
  constructor(home){
    this.dir=path.join(home,'.zppt','fonts');this.items=new Map();
    if(!fs.existsSync(this.dir))return;
    for(const file of fs.readdirSync(this.dir)){
      const match=/^([a-f0-9]{64})(\.alt)?\.(ttf|otf)$/.exec(file);
      if(!match||this.items.has(match[1]))continue;
      try{
        const item=this.inspectFile(file,match[1],!!match[2]);
        if(leaf(item)!==file)continue;
        item.embed=item.canEmbed&&fs.existsSync(this.file(item.id+'.embed'));
        this.items.set(item.id,item);
      }catch{/* A bad local font must not prevent the editor from opening. */}
    }
  }
  file(leaf){return path.join(this.dir,leaf)}
  inspectFile(file,id,alternate){
    const full=this.file(file);
    const stat=fs.lstatSync(full);
    check(stat.isFile());
    const fd=fs.openSync(full,'r');
    try{
      const meta=readMetadata(stat.size,(off,len)=>{
        const bytes=Buffer.alloc(len);
        check(fs.readSync(fd,bytes,0,len,off)===len);
        return bytes;
      });
      const item={...meta,id};
      return alternate?variant(item):item;
    }finally{fs.closeSync(fd);}
  }
  readFile(leaf){
    const f=this.file(leaf),stat=fs.lstatSync(f);
    check(stat.isFile()&&stat.size<=limit);
    return fs.readFileSync(f);
  }
  bytes(id){
    const item=validId(id)&&this.items.get(id);
    if(!item)throw new RuntimeError('NOT_FOUND','Font not found');
    const body=this.readFile(leaf(item));
    check(hash(body)===id,'字体文件已变更，请重新导入。');
    return body;
  }
  list(){return [...this.items.values()]}
  save(data){
    let item=inspectFont(data);
    if(this.items.has(item.id))return this.items.get(item.id);
    const name=item.face.toLowerCase(), fonts=this.list();
    if(reserved.has(name)||fonts.some(f=>f.face.toLowerCase()===name))item=variant(item);
    if(fonts.some(f=>f.face.toLowerCase()===item.face.toLowerCase()))
      throw new RuntimeError('EXISTS','该字体的版本标识已存在。');
    if(this.items.size>=maxFaces||fonts.reduce((n,f)=>n+f.size,0)+data.length>capacity)
      throw new RuntimeError('TOO_LARGE','字体库空间不足。');
    fs.mkdirSync(this.dir,{recursive:true});
    fs.writeFileSync(this.file(leaf(item)),data,{flag:'wx',mode:0o600});
    item.embed=false;this.items.set(item.id,item);
    return item;
  }
  sharing(id,allow){
    this.bytes(id);
    const item=this.items.get(id);
    check(typeof allow==='boolean' && (!allow||item.canEmbed),'此字体不支持可编辑嵌入。');
    const mark=this.file(id+'.embed');
    if(allow&&!fs.existsSync(mark))fs.writeFileSync(mark,'editable',{flag:'wx',mode:0o600});
    if(!allow&&fs.existsSync(mark))fs.unlinkSync(mark);
    item.embed=allow;
    return item;
  }
  async route(req,res,parts,send,readBody){
    const id=parts[2];
    if(req.method==='GET'&&parts.length===2)return send(res,200,{fonts:this.list()});
    if(req.method==='GET'&&parts.length===3){
      const body=this.bytes(id);
      return send(res,200,body,{'content-type':'font/'+this.items.get(id).format});
    }
    if (!req.headers['x-zppt-token'] || req.headers['x-zppt-client'] && req.headers['x-zppt-client']!=='studio' ||
       (req.headers.origin && req.headers.origin!=='http://'+req.headers.host))throw new RuntimeError('FORBIDDEN','Only local Studio can manage fonts.');
    if(req.method==='POST'&&parts.length===2){
      if(Number(req.headers['content-length'])>limit)throw new RuntimeError('TOO_LARGE','字体文件不能超过 128 MB。');
      return send(res,200,this.save(await readBody(req,limit)));
    }
    if(req.method==='PUT'&&parts.length===4&&parts[3]==='embed'){
      const v=(await readBody(req,32)).toString();
      check(v==='true'||v==='false');
      return send(res,200,this.sharing(id,v==='true'));
    }
    if(req.method==='DELETE'&&parts.length===3){
      this.sharing(id,false);
      const f=this.items.get(id);
      fs.unlinkSync(this.file(leaf(f)));
      this.items.delete(id);
      return send(res,200,{removed:true});
    }
    throw new RuntimeError('NOT_FOUND','Unknown font action');
  }
}
