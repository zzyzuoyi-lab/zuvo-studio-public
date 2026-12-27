import {media} from './media.js';
import {pen,gradient as g,paint as c,glow,white,ink} from './draw.js';
const serif='STZhongsong',sans='Microsoft YaHei',digits='Bebas Neue';
export function photoParts(part){
 const names={
  'case-photo':['影像裁窗',3,'012.10',410,265,'按主体选择矩形、圆窗或削角裁切，正文不要穿过细节密集区。'],
  'case-title':['主副题与卷首标记',2,'021.02',720,115,'窄色条确定基线，副题补充范围。中文题名保留力度，说明拉开行距。'],
  'case-label':['坐标注解',2,'022.12',310,58,'短线引出数字，再把说明与图片边缘对齐。'],
  'case-feature':['单图与两行说明',3,'005.17',345,410,'图像占上段，下段放标题和两行说明。相邻图窗等高，图文保持各自的对齐线。'],
  'case-orbit':['圆窗与断弧指针',1,'073.11',222,235,'完整圆窗上方叠一段开口弧线，编号落在下缘，形成开口、焦点、读序三层。'],
  'case-item':['序号侧栏与双层短注',2,'006.05',475,103,'将序号独立放大，标题和短注共用左缘，末尾以细线和下一层分隔。'],
  'case-corner':['折角照片与说明带',3,'005.06',400,291,'将照片切去对角，在下缘留出一条由深至透明的渐变，短句落在暗部。'],
  'case-film':['双排齿孔胶片',3,'017.02',860,173,'两列等距齿孔夹紧连续照片，窄黑边分隔画格。整体倾斜时，同步转动照片和边带。'],
  'case-share':['占比圆环与外标',4,'023.20',309,300,'用完整灰环交代总量，局部亮环标注占比，数量置于环心。'],
  'case-close':['横向双端收束',2,'021.10',1140,58,'页脚从两边向中心收束，短结论与上下图片区分层。'],
  'case-device':['竖屏取景器与照片',3,'003.21',221,395,'深色轮廓、细描边和横向听筒界定手机屏幕，主体图在屏内单独替换。'],
  'case-box':['明暗对比底板',1,'009.21',430,230,'半透明切角框容纳对比项，边缘比中部更亮。'],
  'case-pillar':['柱顶读数与分区底线',4,'021.19',510,320,'同一基线起柱，柱顶直接读数，分类放在对应底边。']
 };
 function photograph(p,src,x,y,w,h,opts={}){
  if(!Object.hasOwn(media,src))throw Error('请选择本地素材目录中的图片。');
  return p.add({type:'image',src:media[src],x,y,w,h,fit:'cover',role:'photo',layer:'subject',...opts});
 }
 for(const [key,[name,section,page,w,h,usage]]of Object.entries(names)){
  part(key,name,section,page,w,h,usage,(p,d,a,fg)=>{
   const paper=d.bg||'0D2A4D',source=d.photo||'092966',face=d.serif?serif:sans;
   const title=d.title||'山谷的第一束光',line=d.line||'从针叶林边缘望向日出的山口';
   const words=(s,x,y,width,height,size,fill=fg,bold=true,align='left',more={})=>p.text(String(s),x,y,width,height,size,fill,bold,align,{...more});
   switch(key){
    case 'case-photo':{
     const opts={};
     if(d.clip==='circle')opts.clip='ellipse';
     if(d.clip==='round'){opts.clip='roundRect';opts.radius=18;}
     if(d.clip==='slope'){opts.clip='custom';opts.path='M150 0 L1000 0 L850 1000 L0 1000 Z';}
     if(d.clip==='arch'){opts.clip='custom';opts.path='M0 1000 L0 424 C0 -140 1000 -140 1000 424 L1000 1000 Z';}
     if(d.flip)opts.flipH=true;
     if(d.opacity!=null)opts.opacity=d.opacity;
     if(d.rot)opts.rot=d.rot;
     if(d.gray)opts.grayscale=true;
     const rh=d.h??265;
     photograph(p,source,0,0,410,rh,opts);
     // A crop and its edge treatment travel together. Shadowing follows the
     // actual aperture, including slanted and arched silhouettes.
     const form=opts.path?{shape:'custom',path:opts.path}:opts.clip==='ellipse'?{shape:'ellipse'}:
       opts.clip==='roundRect'?{shape:'roundRect',radius:opts.radius}:{};
     const rim=d.frame!==false;
     const wash=g(90,c('061727',.18),c('061727',0),c('061727',.24));
     p.rect(0,0,410,rh,rim?'none':wash,{...form,role:'photoEdge',
       ...(rim?{lineWidth:d.frameWidth??3,lineColor:a}:{}),...(d.rot?{rot:d.rot}:{})});
     break;
    }
    case 'case-title':
     p.rect(0,10,7,88,a);
     words(title,28,0,692,68,Math.min(46,Math.floor(661/title.length)),fg,true,'left',{fontFace:face,letterSpacing:1});
     words(line,31,72,684,38,21,d.muted||fg,false);
     break;
    case 'case-label':
     p.rect(0,5,5,45,a);
     words(title,18,0,291,54,Math.min(27,Math.floor(278/title.length)),fg,true,'left',{fontFace:face});
     break;
    case 'case-feature':
     p.rect(2,2,341,402,paper,{shadow:glow('0A142C',.18,9,5)});
     photograph(p,source,2,2,341,219);
     p.rect(25,244,42,4,a);
     words(title,24,258,294,46,26,fg,true,'left',{fontFace:face});
     words(line,25,312,296,77,19,d.muted||fg,false,'left',{valign:'top',lineHeight:1.47});
     break;
    case 'case-orbit':
     p.circ(12,14,198,198,'none',{lineColor:a,lineWidth:1.3});
     p.shape(3,4,216,216,'M7 504 C9 -161 994 -161 994 504 L966 504 C965 -123 34 -123 34 504 Z',a);
     photograph(p,source,20,22,182,182,{clip:'ellipse'});
     p.circ(85,178,51,51,a,{lineColor:paper,lineWidth:4});
     words(d.value||'01',86,183,49,41,25,ink(a),true,'center',{fontFace:digits});
     break;
    case 'case-item':
     words(d.value||'01',0,2,70,88,50,a,true,'center',{fontFace:digits});
     p.rect(84,11,2,64,a);
     words(title,105,1,366,41,25,fg,true,'left',{fontFace:face});
     words(line,106,42,362,45,18,d.muted||fg,false);
     p.rect(0,96,470,1,a,{opacity:.44});
     break;
    case 'case-corner':
     photograph(p,source,2,2,396,286,{clip:'custom',path:'M68 0 L1000 0 L1000 910 L932 1000 L0 1000 L0 90 Z'});
     p.shape(2,136,396,152,'M0 0 L1000 0 L1000 830 L932 1000 L0 1000 Z',g(90,c('071628',0),c('06172A',.8),'05172B'));
     p.rect(21,223,5,38,a);
     words(title,37,207,341,65,26,white,true,'left',{fontFace:face});
     break;
    case 'case-film':{
     p.rect(0,0,860,173,paper);
     for(let i=0;i<42;i++)for(let y of [6,157])p.rect(6+i*20.35,y,13,9,a,{shape:'roundRect',radius:1.2});
     const photos=d.photos??['5392d0','092966','62d6e9','26461d','0eeee9'];
     for(let i=0;i<5;i++)photograph(p,photos[i],7+i*170,21,165,130);
     if(d.rot)for(const e of p.els){
      const r=d.rot*Math.PI/180,dx=e.x+e.w*.5-430,dy=e.y+e.h*.5-86.5;
      e.x=430+dx*Math.cos(r)-dy*Math.sin(r)-e.w*.5;
      e.y=86.5+dx*Math.sin(r)+dy*Math.cos(r)-e.h*.5;e.rot=d.rot;
     }
     break;
    }
    case 'case-share':{
     const v=Number(d.value??68);
     if(!Number.isFinite(v)||v<1||v>99)throw Error('占比必须介于 1 和 99 之间。');
     const arc=(r,rev)=>Array.from({length:64},(_,j)=>{const t=2*Math.PI*v/100*(rev?1-j/63:j/63);return [500+r*Math.sin(t),500-r*Math.cos(t)];});
     p.circ(16,11,276,276,a,{opacity:.19});p.circ(42,37,224,224,paper);
     const path=[...arc(499,false),...arc(405,true)].map(([x,y],j)=>(j?'L':'M')+Math.round(x)+' '+Math.round(y)).join(' ')+' Z';
     p.shape(16,11,276,276,path,g(70,d.alt||a,a));
     p.circ(43,38,222,222,paper);
     words(v+'%',62,79,186,89,59,fg,true,'center',{fontFace:digits});
     words(d.title||'白天时段',58,168,194,51,21,fg,false,'center');
     break;
    }
    case 'case-close':
     p.rect(0,28,171,2,g(0,c(a,0),a));p.rect(970,28,169,2,g(0,a,c(a,0)));
     p.rect(173,23,11,11,a,{rot:45});p.rect(955,23,11,11,a,{rot:45});
     words(title,192,0,755,56,Math.min(26,Math.floor(715/title.length)),fg,true,'center',{fontFace:face});
     break;
    case 'case-device':
     p.rect(2,2,217,391,'0B1221',{shape:'roundRect',radius:27,lineColor:a,lineWidth:2.4,shadow:glow('0A172D',.29,8,5)});
     photograph(p,source,10,11,201,372,{clip:'roundRect',radius:21});
     p.rect(74,17,73,13,'101523',{shape:'roundRect',radius:6});
     p.rect(79,365,63,4,white,{shape:'roundRect',radius:2});
     break;
    case 'case-box':
     p.shape(1,1,428,228,'M0 0 L946 0 L1000 96 L1000 1000 L54 1000 L0 906 Z',g(110,c(a,.2),c(a,.03),c(a,.11)),{lineColor:a,lineWidth:1,opacity:.8});
     p.rect(1,1,84,4,a);p.rect(346,226,83,4,a);
     break;
    case 'case-pillar':{
     const labels=d.labels||['一月','二月','三月','四月'],v=d.values||[18,32,46,54];
     if(!Array.isArray(v)||v.length!==4||v.some(n=>!Number.isFinite(n)||n<=0))throw Error('需要四个正数。');
     p.rect(5,265,497,2,a);
     for(let i=0;i<4;i++){
      const h=v[i]/Math.max(...v)*201;
      p.rect(36+i*125,265-h,62,h,g(90,c(a,1),c(a,.31)));
      words(v[i],4+i*125,210-h,123,52,29,fg,true,'center',{fontFace:digits});
      words(labels[i],4+i*125,272,123,42,20,fg,false,'center');
     }
     break;
    }
   }
  });
 }
}
