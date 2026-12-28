// Static, bounded translation of the drawing records used by Office previews.
// Neither GDI nor the OLE object is invoked. Escape records, EMF+ comments,
// font files and embedded programs are never replayed or copied to the SVG.
// Layouts follow MS-WMF 2.3 and MS-EMF 2.3 (little-endian record structures).
import { encodePng } from '../components/png.js';

export const METAFILE_LIMITS = Object.freeze({
  files:512, bytes:8*1024*1024, total:64*1024*1024, output:2*1024*1024,
  outputTotal:32*1024*1024, ms:220, totalMs:4000, records:25000, points:64000, glyphs:14000,
});
const check = (ok, reason='记录损坏或超出范围') => { if(!ok)throw new Error(reason); };
const scalar = n => {
  check(Number.isFinite(n) && Math.abs(n)<1e7,'坐标超出范围');
  return Math.round(n*10000)/10000;
};
const rgb = (r,i) => { check(i+3<=r.length); return '#'+r.toString('hex',i,i+3); };
const i16 = (r,i) => r.readInt16LE(i), u16 = (r,i) => r.readUInt16LE(i);
const i32 = (r,i) => r.readInt32LE(i), u32 = (r,i) => r.readUInt32LE(i);
const identity = [1,0,0,1,0,0];
const mul = ([a,b,c,d,e,f],[g,h,i,j,k,l]) =>
  [a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f].map(scalar);
const fonts = new Map(['Times New Roman','Arial','Helvetica','Georgia','Calibri','Courier New','Cambria',
  'Cambria Math','Microsoft YaHei','SimSun','SimHei','DengXian','Tahoma','Segoe UI','Segoe UI Black',
  'Microsoft Sans Serif','STZhongsong','Malgun Gothic','Batang','MT Extra','Symbol','Webdings',
  '微软雅黑','宋体','黑体','华文中宋','等线','楷体'].map(face=>[face.toLowerCase(),face]));
const symbolCodes={
  0x22:'∀',0x24:'∃',0x27:'∋',0x2a:'∗',0x2d:'−',0x40:'≅',0x5c:'∴',0x5e:'⊥',0x7e:'∼',
  0xa2:'′',0xa3:'≤',0xa5:'∞',0xab:'↔',0xac:'←',0xad:'↑',0xae:'→',0xaf:'↓',
  0xb0:'°',0xb1:'±',0xb3:'≥',0xb4:'×',0xb5:'∝',0xb6:'∂',0xb7:'•',0xb8:'÷',0xb9:'≠',0xba:'≡',0xbb:'≈',0xbc:'…',
  0xc4:'⊗',0xc5:'⊕',0xc6:'∅',0xc7:'∩',0xc8:'∪',0xc9:'⊃',0xca:'⊇',0xcb:'⊄',0xcc:'⊂',0xcd:'⊆',0xce:'∈',0xcf:'∉',
  0xd1:'∇',0xd5:'∏',0xd6:'√',0xd7:'⋅',0xd9:'∧',0xda:'∨',0xdb:'⇔',0xdc:'⇐',0xde:'⇒',0xe5:'∑',
  0xe6:'⎛',0xe7:'⎜',0xe8:'⎝',0xe9:'⎡',0xea:'⎢',0xeb:'⎣',0xec:'⎧',0xed:'⎨',0xee:'⎩',0xef:'⎪',
  0xf2:'∫',0xf3:'⌠',0xf4:'⎮',0xf5:'⌡',0xf6:'⎞',0xf7:'⎟',0xf8:'⎠',0xf9:'⎤',0xfa:'⎥',0xfb:'⎦',0xfc:'⎫',0xfd:'⎬',0xfe:'⎭',
};
function symbol(code) {
  if(code>=65&&code<=90)return 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'[code-65];
  if(code>=97&&code<=122)return 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'[code-97];
  return symbolCodes[code] || String.fromCharCode(code<128?code:0xf000+code);
}
const decoders = new Map();
function decode(bytes,charset) {
  const encoding=({128:'shift_jis',129:'euc-kr',134:'gb18030',136:'big5',161:'windows-1253',204:'windows-1251'})[charset]||'windows-1252';
  if(!decoders.has(encoding))decoders.set(encoding,new TextDecoder(encoding));
  return decoders.get(encoding).decode(bytes);
}
const xml = s => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/gu,'')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

export function metafilePreview(data,kind,{deadline=performance.now()+METAFILE_LIMITS.ms,signal}={}) {
  const lim=METAFILE_LIMITS,wmf=kind==='wmf';
  check(wmf||kind==='emf');
  check(Buffer.isBuffer(data)&&data.length>=24&&data.length<=lim.bytes,'文件大小超出范围');
  let frame=null,pos=0,end=data.length;
  if(wmf) {
    if (u32(data,0)===0x9ac6cdd7) {
      frame=[i16(data,6),i16(data,8),i16(data,10)-i16(data,6),i16(data,12)-i16(data,8)];
      pos=22;
    }
    check([1,2].includes(u16(data,pos))&&u16(data,pos+2)===9,'WMF 文件头无效');
    end=pos+2*u32(data,pos+6);
    check(end<=data.length);
    pos+=18;
  } else {
    check(data.length>=88&&u32(data,0)===1&&u32(data,4)>=88&&u32(data,40)===0x464d4520,'EMF 文件头无效');
    end=u32(data,48);
    check(end<=data.length);
    frame=[i32(data,8),i32(data,12),i32(data,16)-i32(data,8)+1,i32(data,20)-i32(data,12)+1];
  }
  let dc={x:0,y:0,wx:0,wy:0,ww:1,wh:1,vx:0,vy:0,vw:null,vh:null,world:identity,align:0,color:'#000000',
    pen:{type:'pen',color:'#000000',width:1},brush:{type:'brush',color:'#ffffff'},font:{type:'font',face:'Arial',size:12}};
  const objects=new Map(),saved=[],parts=[];
  let records=0,points=0,glyphs=0,pixels=0,output=0,partial=false,done=false,building=false,path='';
  const guard=()=>{
    check(!signal?.aborted&&performance.now()<=deadline,'转换超时或已取消');
    check(points<=lim.points&&glyphs<=lim.glyphs&&records<=lim.records,'图形过于复杂');
  };
  function emit(tag) {
    output+=Buffer.byteLength(tag);
    check(output<=lim.output && parts.length<12000,'预览大小超出范围');
    parts.push(tag);
  }
  function transform() {
    if(wmf)return '';
    // Window extents without a viewport set the origin but leave pixel
    // scale at 1. Treating a missing viewport as 1×1 hides the whole image.
    const sx=(dc.vw??dc.ww)/dc.ww,sy=(dc.vh??dc.wh)/dc.wh;
    const m=mul([sx,0,0,sy,dc.vx-dc.wx*sx,dc.vy-dc.wy*sy],dc.world);
    return m.every((n,i)=>n===identity[i])?'':' transform="matrix('+m.join(' ')+')"';
  }
  function define(id,obj) {
    if(wmf) {id=0;while(objects.has(id))id++;}
    check(id<2048,'对象数量超出范围');
    objects.set(id,obj);
  }
  function select(id) {
    if(id & (wmf?0x8000:0x80000000)) {
      const stock=id&0x7fff;
      if(stock<=5)dc.brush={color:['#ffffff','#c0c0c0','#808080','#404040','#000000','none'][stock]};
      else if(stock<=8)dc.pen={color:['#ffffff','#000000','none'][stock-6],width:1};
      return;
    }
    const obj=objects.get(id);
    if(obj)dc[obj.type]=obj;
  }
  function font(r,id,offset) {
    const get=wmf?i16:i32,step=wmf?2:4;
    const size=Math.abs(get(r,offset)),angle=get(r,offset+step*2)/-10,weight=get(r,offset+step*4);
    const at=offset+5*step,charset=r[at+3];
    const bytes=r.subarray(at+8,at+8+(wmf?32:64));
    const name=(wmf?decode(bytes,charset):bytes.toString('utf16le')).split('\0')[0].trim().toLowerCase();
    const face=fonts.get(name)||'Arial';
    if(!fonts.has(name)&&name!=='system')partial=true;
    define(id,{type:'font',size:size||12,angle,bold:weight>=600,italic:!!r[at],charset,face});
  }
  function drawText(r,n,x,y,flags,start,dx,wide) {
    glyphs+=n;guard();
    if(flags&0x10){partial=true;return;} // font-specific glyph indices
    check(start>=0&&start+n*(wide?2:1)<=r.length);
    if(dc.align&1){x=dc.x;y=dc.y;}
    const f=dc.font,bytes=r.subarray(start,start+n*(wide?2:1));
    check(f.size<=100000);
    let text=wide?bytes.toString('utf16le'):decode(bytes,f.charset);
    if(f.face==='Symbol')text=Array.from(wide?text:bytes,c=>{
      const code=typeof c==='number'?c:c.codePointAt(0);
      return code<=255||(code>=0xf000&&code<=0xf0ff)?symbol(code&255):c;
    }).join('');
    if(['MT Extra','Webdings'].includes(f.face)){
      text=Array.from(wide?text:bytes,c=>{
        const code=typeof c==='number'?c:c.codePointAt(0);
        return code<=255?String.fromCharCode(0xf000+code):c;
      }).join('');
      partial=true;
    }
    const face=f.face==='Symbol'?'Cambria Math':f.face;
    const step=(wmf?2:4)*(flags&0x2000?2:1);
    const positioned=dx>0&&dx+n*step<=r.length&&text.length===n;
    const xs=[];
    let len=0;
    for(let i=0;i<text.length;i++) {
      if(positioned)xs.push(len);
      len+=positioned?(wmf?i16:i32)(r,dx+i*step):f.size*(text.charCodeAt(i)>255?1:.55);
    }
    if((dc.align&6)===6)x-=len/2;
    else if(dc.align&2)x-=len;
    if((dc.align&24)!==24)y+=f.size*(dc.align&8?-.2:.82);
    if(dc.align&1)dc.x+=len;
    const rotation=f.angle?' transform="rotate('+[f.angle,x,y].map(scalar).join(' ')+')"':'';
    const positions=xs.length?xs.map(p=>scalar(x+p)).join(' '):scalar(x);
    // Font family is allowlisted. Strings appear only as escaped text nodes.
    if(text.trim())emit('<g'+transform()+'><text xml:space="preserve" x="'+positions+'" y="'+scalar(y)+'" font-family="'+face+', serif" font-size="'+f.size+'" fill="'+dc.color+'"'+
      (f.bold?' font-weight="bold"':'')+(f.italic?' font-style="italic"':'')+rotation+'>'+xml(text)+'</text></g>');
  }
  function paint(fill,stroke) {
    const pen=dc.pen;
    return ' fill="'+(fill?dc.brush.color:'none')+'" stroke="'+(stroke?pen.color:'none')+'" stroke-width="'+scalar(Math.max(1,pen.width))+'"'+transform();
  }
  function draw(d,fill=false,stroke=true) {
    if(building){check(path.length+d.length<lim.output,'路径过长');path+=d;return;}
    if(d && ((fill&&dc.brush.color!=='none')||(stroke&&dc.pen.color!=='none')))emit('<path d="'+d+'"'+paint(fill,stroke)+'/>' );
  }
  function poly(r,n,at,step,kind) {
    points+=n;guard();
    check(n>0&&at+n*step*2<=r.length);
    const get=step===2?i16:i32;
    const curve=kind===2||kind===5,cont=kind===5||kind===6;
    const commands=[];
    if(cont&&!path)commands.push('M'+dc.x+' '+dc.y);
    let x,y;
    for(let i=0;i<n;i++,at+=2*step) {
      x=scalar(get(r,at));y=scalar(get(r,at+step));
      commands.push((!i&&!cont?'M':curve?(i-(cont?0:1))%3?' ':'C':'L')+x+' '+y);
    }
    if(cont){dc.x=x;dc.y=y;}
    if(kind===3)commands.push('Z');
    draw(commands.join(''),kind===3);
  }
  function point(x,y,line) {
    x=scalar(x);y=scalar(y);
    if(line)draw((building&&path?'':'M'+dc.x+' '+dc.y)+'L'+x+' '+y);
    else if(building)draw('M'+x+' '+y);
    dc.x=x;dc.y=y;
  }
  function box(x,y,right,bottom,oval) {
    const w=Math.abs(right-x),h=Math.abs(bottom-y);
    x=Math.min(x,right);y=Math.min(y,bottom);
    const tag=oval?'<ellipse cx="'+scalar(x+w/2)+'" cy="'+scalar(y+h/2)+'" rx="'+scalar(w/2)+'" ry="'+scalar(h/2)+'"':
      '<rect x="'+scalar(x)+'" y="'+scalar(y)+'" width="'+scalar(w)+'" height="'+scalar(h)+'"';
    if(w&&h)emit(tag+paint(true,true)+'/>' );
  }
  // Only uncompressed RGB source-copy bitmaps. Never pass an embedded file
  // to an external decoder, even when its header claims it is a PNG or JPEG.
  function bitmap(r,bmi,bits,x,y,w,h) {
    const size=u32(r,bmi),width=i32(r,bmi+4),height=Math.abs(i32(r,bmi+8)),depth=u16(r,bmi+14);
    if(size<40 || ![8,24,32].includes(depth)||u32(r,bmi+16)!==0||u16(r,bmi+12)!==1) {
      partial=true;
      return;
    }
    pixels+=width*height;
    check(width>0&&height>0&&width<=4096&&height<=4096&&pixels<=1000000,'位图尺寸超出范围');
    const palette=depth===8?(u32(r,bmi+32)||256):0;
    check(palette<=256);
    const offset=bmi+size+4*palette,stride=Math.ceil(width*depth/32)*4;
    bits??=offset;
    check(bits>=offset&&bits+stride*height<=r.length);
    const top=i32(r,bmi+8)<0;
    const png=encodePng(width,height,(col,row)=>{
      if(!col && row%32===0)guard();
      const p=bits+(top?row:height-row-1)*stride+col*depth/8;
      if(depth===8)check(r[p]<palette);
      const i=depth===8?bmi+size+r[p]*4:p;
      return [r[i+2],r[i+1],r[i],255];
    });
    guard();
    if(w<0||h<0)partial=true;
    emit('<image x="'+scalar(Math.min(x,x+w))+'" y="'+scalar(Math.min(y,y+h))+
      '" width="'+scalar(Math.abs(w))+'" height="'+scalar(Math.abs(h))+
      '" preserveAspectRatio="none"'+transform()+' href="data:image/png;base64,'+png.toString('base64')+'"/>');
  }
  function save(){check(saved.length<64);saved.push({...dc});}
  function restore(n){
    const at=n<0?saved.length+n:n-1;
    if(at>=0&&at<saved.length){dc=saved[at];saved.length=at;}else partial=true;
  }
  function wmfRecord(k,r) {
    const a=i=>i16(r,i),u=i=>u16(r,i);
    switch(k) {
      case 0:done=true;break;
      case 0x20b:dc.wx=a(8);dc.wy=a(6);break;
      case 0x20c:frame=[dc.wx,dc.wy,a(8),a(6)];break;
      case 0x1e:save();break;
      case 0x127:restore(a(6));break;
      case 0x12e:dc.align=u(6);break;
      case 0x209:dc.color=rgb(r,6);break;
      case 0x2fb:font(r,null,6);break;
      case 0x2fa:define(null,{type:'pen',width:Math.abs(a(8)),color:(u(6)&15)===5?'none':rgb(r,12)});break;
      case 0x2fc:define(null,{type:'brush',color:u(6)===1?'none':rgb(r,8)});break;
      case 0x142:case 0xf7:define(null,{type:'brush',color:'none'});partial=true;break;
      case 0x12d:select(u(6));break;
      case 0x1f0:objects.delete(u(6));break;
      case 0x214:case 0x213:point(a(8),a(6),k===0x213);break;
      case 0x324:case 0x325:poly(r,u(6),8,2,k===0x324?3:4);break;
      case 0x538:{
        const count=u(6);check(count<=2048);
        let at=8+count*2;
        for(let i=0;i<count;i++){const n=u(8+2*i);poly(r,n,at,2,3);at+=n*4;}
        break;
      }
      case 0x418:case 0x41b:box(a(12),a(10),a(8),a(6),k===0x418);break;
      case 0xa32:{
        const n=u(10),flags=u(12),start=flags&6?22:14;
        drawText(r,n,a(8),a(6),flags,start,start+n+(n&1),false);break;
      }
      case 0x521:{
        const n=u(6),at=8+n+(n&1);
        drawText(r,n,a(at+2),a(at),0,8,0,false);break;
      }
      case 0xb41:
        if(u32(r,6)===0x00cc0020)bitmap(r,26,null,a(24),a(22),a(20),a(18));
        else partial=true;
        break;
      case 0x626:if(u(6)!==15)partial=true;break; // never replay META_ESCAPE
      case 0x102:case 0x103:case 0x104:case 0x106:case 0x107:case 0x201:break;
      default:partial=true;
    }
  }
  function emfRecord(k,r) {
    const a=i=>i32(r,i),u=i=>u32(r,i);
    switch(k) {
      case 1:case 13:case 17:case 18:case 19:case 20:case 21:case 25:case 57:case 58:case 70:case 98:break;
      case 14:done=true;break;
      case 9:dc.ww=a(8)||1;dc.wh=a(12)||1;break;
      case 10:dc.wx=a(8);dc.wy=a(12);break;
      case 11:dc.vw=a(8)||1;dc.vh=a(12)||1;break;
      case 12:dc.vx=a(8);dc.vy=a(12);break;
      case 22:dc.align=u(8);break;
      case 24:dc.color=rgb(r,8);break;
      case 27:case 54:point(a(8),a(12),k===54);break;
      case 33:save();break;
      case 34:restore(a(8));break;
      case 35:case 36:{
        const m=Array.from({length:6},(_,i)=>scalar(r.readFloatLE(8+i*4)));
        const mode=k===35?4:u(32);
        dc.world=mode===1?identity:mode===2?mul(dc.world,m):mode===3?mul(m,dc.world):m;
        break;
      }
      case 37:select(u(8));break;
      case 38:case 95:{
        const off=k===38?12:28;
        define(u(8),{type:'pen',width:Math.abs(a(off+4)),color:(u(off)&15)===5?'none':rgb(r,off+12)});break;
      }
      case 39:define(u(8),{type:'brush',color:u(12)===1?'none':rgb(r,16)});break;
      case 40:objects.delete(u(8));break;
      case 42:case 43:box(a(8),a(12),a(16),a(20),k===42);break;
      case 59:building=true;path='';break;
      case 60:building=false;break;
      case 61:if(building)draw('Z');break;
      case 62:case 63:case 64:building=false;draw(path,k!==64,k!==62);path='';break;
      case 67:case 68:building=false;path='';if(k===67)partial=true;break;
      case 76:if(u(40)!==0xaa0029)partial=true;break;
      case 81:
        if(u(68)===0x00cc0020)bitmap(r,u(48),u(56),a(24),a(28),a(72),a(76));
        else partial=true;
        break;
      case 82:font(r,u(8),12);break;
      case 83:case 84:drawText(r,u(44),a(36),a(40),u(52),u(48),u(72),k===84);break;
      case 2:case 3:case 4:case 5:case 6:case 85:case 86:case 87:case 88:case 89:
        poly(r,u(24),28,k>=85?2:4,k>=85?k-83:k);break;
      case 7:case 8:case 90:case 91:{
        const count=u(24),step=k>=90?2:4;check(count<=2048);
        let at=32+4*count;
        for(let i=0;i<count;i++){
          const n=u(32+4*i);
          poly(r,n,at,step,k===8||k===91?3:4);at+=n*step*2;
        }
        break;
      }
      default:partial=true;
    }
  }
  while(!done&&pos<end){
    records++;guard();
    const bytes=wmf?u32(data,pos)*2:u32(data,pos+4);
    check(bytes>=(wmf?6:8)&&bytes%(wmf?2:4)===0&&pos+bytes<=end);
    const r=data.subarray(pos,pos+bytes);
    if(wmf)wmfRecord(u16(r,4),r);else emfRecord(u32(r,0),r);
    pos+=bytes;
  }
  guard();
  check(done&&frame&&parts.length,'没有可安全显示的绘图记录');
  const [x,y,w,h]=frame.map(scalar);
  check(w&&h&&Math.max(Math.abs(w),Math.abs(h))<=1000000,'图像尺寸无效');
  const scale=Math.min(1,2048/Math.max(Math.abs(w),Math.abs(h)));
  const flip=w<0||h<0;
  const view=[x,y,Math.abs(w),Math.abs(h)].map(scalar);
  const open='<svg xmlns="http://www.w3.org/2000/svg" width="'+Math.max(1,Math.round(Math.abs(w)*scale))+
    '" height="'+Math.max(1,Math.round(Math.abs(h)*scale))+'" viewBox="'+view.join(' ')+'" preserveAspectRatio="none">';
  const svg=open+(flip?'<g transform="matrix('+(w<0?-1:1)+' 0 0 '+(h<0?-1:1)+' '+(w<0?2*x:0)+' '+(h<0?2*y:0)+')">':'')+parts.join('')+(flip?'</g>':'')+'</svg>';
  check(Buffer.byteLength(svg)<=lim.output,'预览大小超出范围');
  guard();
  return {bytes:Buffer.from(svg),partial};
}
