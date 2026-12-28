import fs from 'node:fs';
import path from 'node:path';

// As in hub/codec.js, read the coded dimensions in a visual sample entry.
// A project movie may also contain audio and a trailing moov. Skip mdat by
// offset, never copy the movie or scan arbitrary bytes for FourCC strings.
const boxes=['moov','trak','mdia','minf','stbl','stsd'];
const videoTypes=new Set(['avc1','avc3','hvc1','hev1','vp09','av01','mp4v']);

function dimensions(fd,size,budget){
  const buf=Buffer.alloc(8);
  let left=128;
  function read(at){
    return --left>=0 && --budget.reads>=0 && fs.readSync(fd,buf,0,8,at)===8;
  }
  function scan(start,end,depth){
    for(let at=start;at+8<=end;){
      if(!read(at))return;
      const type=buf.toString('latin1',4,8);
      let length=buf.readUInt32BE(0),data=at+8;
      if(length===1){
        if(data+8>end || !read(data))return;
        length=Number(buf.readBigUInt64BE(0));
        data+=8;
      }else if(length===0)length=end-at;
      const next=at+length;
      if(next<data || next>end)return;
      if(depth===boxes.length && videoTypes.has(type) && data+78<=next){
        if(!read(data+24))return;
        const width=buf.readUInt16BE(0),height=buf.readUInt16BE(2);
        if(width && height)return {width,height};
      }else if(type===boxes[depth]){
        if(type==='stsd'){
          if(data+8>next || !read(data) || !buf.readUInt32BE(4))return;
          data+=8;
        }
        const result=scan(data,next,depth+1);
        if(result)return result;
      }
      at=next;
    }
  }
  return scan(0,size,0);
}

function inspect(project,src,budget){
  let fd;
  try{
    if(!/^assets\/[\w.-]+\.(mp4|mov|m4v)$/i.test(src))return;
    const file=project.resolveAsset(src);
    if(!file || !fs.lstatSync(file).isFile())return;
    const real=fs.realpathSync.native(file);
    if(real!==path.join(fs.realpathSync.native(project.dir),src))return;
    fd=fs.openSync(real,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat=fs.fstatSync(fd);
    if(stat.isFile())return dimensions(fd,stat.size,budget);
  }catch{
    // Optional diagnostics must not block validation of missing or damaged media.
  }finally{
    if(fd!==undefined)fs.closeSync(fd);
  }
}

export function videoWarnings(project){
  const issues=[],cache=new Map(),budget={reads:2048};
  for(const slide of project.deck.slides)for(const el of slide.elements){
    if(el.type!=='video')continue;
    const warn=(code,message)=>issues.push({level:'warning',code,slide_id:slide.id,element_id:el.id,message});
    if(!el.poster)warn('VIDEO_NO_POSTER','视频未设置封面。手机无法播放或仅预览文稿时可能显示空白，建议选一帧作为封面。');
    if(!cache.has(el.src) && cache.size<64 && budget.reads>0)
      cache.set(el.src,inspect(project,el.src,budget));
    const size=cache.get(el.src);
    if(size && Math.max(size.width,size.height)>=3840 && Math.min(size.width,size.height)>=2160)
      warn('VIDEO_HIGH_RESOLUTION',`视频为 ${size.width}×${size.height}，部分手机播放 4K 视频时可能卡顿或打不开文稿。建议另存一份使用 720p 或 1080p H.264 视频的手机版。`);
  }
  return issues;
}
