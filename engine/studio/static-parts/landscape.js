// All three illustrations were created for this study. Keep the subject, frame,
// setting and lettering independent so their depth and alignment survive edits.
import {media} from './media.js';
import {gradient,paint} from './draw.js';

export const series='取景与题字';
export const slots={subject:'主体',landscape:'景图',foreground:'近景',inscription:'题字图'};
const photos={
  'flower-window':['subject','landscape'],'long-window':['subject','landscape'],
  'cloud-window':['landscape'],'split-heading':['subject'],'mountain-title':['landscape'],
  'perspective-base':['subject','foreground'],'picture-type':['landscape'],'shore-subject':['subject','foreground'],
};
const paper='F9F3E6', rust='842F19', dark='463729', brush='STXingkai';
const flower='M500 0 C666 0 742 25 746 254 C974 258 1000 334 1000 500 C1000 666 974 742 746 746 C742 975 666 1000 500 1000 C334 1000 258 975 254 746 C26 742 0 666 0 500 C0 334 26 258 254 254 C258 25 334 0 500 0 Z';
const wide='M118 0 L882 0 L915 86 L915 160 C1028 285 1028 715 915 840 L915 914 L882 1000 L118 1000 L85 914 L85 840 C-28 715 -28 285 85 160 L85 86 Z';
const shoulder='M0 0 L1000 0 L1000 468 C1000 499 974 523 934 523 L934 597 C934 654 913 717 882 719 L882 749 C882 814 861 872 818 872 L559 872 C530 872 506 904 500 1000 C494 904 470 872 441 872 L182 872 C139 872 118 814 118 749 L118 719 C87 717 66 654 66 597 L66 523 C26 523 0 499 0 468 Z';

function asset(src,fallback) {
  if(src==null)return fallback;
  if(typeof src!=='string'||!/^assets\/[\w.-]+\.(?:png|jpe?g)$/i.test(src))throw Error('请使用当前项目中的 PNG 或 JPG 素材。');
  return src;
}
function photo(p,src,role,x,y,w,h,props={}){
  return p.add({type:'image',src,role,x,y,w,h,fit:'stretch',...props});
}
function crop(l,t,r,b,width=1254,height=1254){
  return {l:l/width,t:t/height,r:1-r/width,b:1-b/height};
}
function subject(p,d,cx,y,h){
  const file=asset(d.subject,media.crane);
  photo(p,file,'subject',cx-h/3,y,h*2/3,h,{fit:'contain',alt:'独立主体，换图时保持脚下接触点'});
}
function windowImage(p,d,path,rect,area){
  photo(p,asset(d.landscape,media.landscape),'window',...rect,{clip:'custom',path,
    ...(d.landscape?{fit:'cover'}:{crop:crop(...area,1672,941)})});
  p.shape(...rect,path,'none',{role:'rim',lineColor:d.accent||'B19063',lineWidth:1.8});
}
function text(p,str,x,y,w,h,fs,color=dark,face='SimSun',extra={}){
  return p.text(str,x,y,w,h,fs,color,false,'center',{fontFace:face,lineHeight:1.08,...extra});
}
function four(d,fallback){
  const chars=Array.from(String(d.title??fallback).trim());
  if(chars.length!==4||chars.some(c=>/\s/.test(c)))throw Error('请输入四字题名。');
  return chars;
}
function lettering(p,d,y,striped){
  const word=String(d.value??'TINGZHOU').trim().toUpperCase();
  if(!/^[A-Z0-9 ]{2,14}$/.test(word))throw Error('衬字请用 2 至 14 位字母或数字。');
  const ink=d.ink||(striped?'FFF3D8':'185473');
  const fill=striped?{type:'stripes',color:ink}:
    {type:'picture',src:asset(d.landscape,media.landscape),...(d.landscape?{}:{crop:{t:.247,b:.285},duotone:['063443','A9D6D9']})};
  // Impact is condensed. Give user-entered words room for wide M/W glyphs.
  const units=[...word].reduce((n,c)=>n+('MW'.includes(c)?.79:'IJ1 '.includes(c)?.32:.54),0);
  const fs=word==='TINGZHOU'?(striped?274:284):Math.min(284,1150/units,2230/word.length);
  text(p,word,10,y,1260,379,fs,ink,'Impact',{role:'lettering',letterSpacing:striped&&word==='TINGZHOU'?8.9:0,
    ...(!d.compare?{textFill:fill}:{})});
}
function rules(p,x,y,distance){
  for(const sign of [-1,1])p.rect(x+sign*distance-28,y,56,1.8,'A65D3C',{role:'rule'});
}
const shortLines=['一阵湖风起','吹低岸上芦','石边停白鹤','收翅向青山','长鸣随水去','余响落松间'];
export function landscapeParts(part) {
  function add(id,name,source,w,h,usage,draw) {
    const record=part(id,name,5,source,w,h,usage,draw,true);
    Object.assign(record,{series,pictures:photos[id]||[],bg:paper});
  }
  add('flower-window','四瓣花窗与破框主体','G01',632,660,'沿底部固定主体，只放大前景。图框、细描边、探入画面的枝条和主体独立。',(p,d)=>{
    windowImage(p,d,flower,[88,122,536,536],[373,0,1314,941]);
    photo(p,media.shore,'branch',0,8,213,72,{crop:crop(0,0,1254,426)});
    subject(p,d,375,d.compare?156:46,d.compare?453:560);
  });
  add('long-window','横窗圆肩与出檐取景','G02',752,441,'斜角转到圆肩，保留两侧环境。主体压过横窗上沿，落脚点保留在窗内。',(p,d)=>{
    windowImage(p,d,wide,[68,158,680,280],[0,116,1672,804]);
    photo(p,media.shore,'branch',0,38,277,94,{crop:crop(0,0,1254,426)});
    subject(p,d,421,68,352);
  });
  add('brush-block','错落题字与拼音衬底','G01',600,430,'四字沿两列错开，首尾加重。横向衬字要让位给书法。主标题占满一侧时可把衬字移到图注后。',(p,d)=>{
    const chars=four(d,'鹤归汀洲');
    if(!d.tall){
      const value=String(d.value??'HE GUI TING ZHOU').trim().toUpperCase();
      if(!/^[A-Z0-9 ]{1,18}$/.test(value))throw Error('拼音衬字请用 1 至 18 位字母或数字。');
      text(p,value,0,223,600,88,46,'E1D1B9','SimSun',{layer:'background',role:'backing',letterSpacing:Math.min(10,570/value.length-23)});
    }
    const pts=d.tall?[[224,104,169],[379,178,138],[227,268,148],[377,341,169]]:
      [[212,118,159],[363,188,131],[216,278,135],[358,351,148]];
    pts.forEach(([cx,cy,s],i)=>{
      const w=s+2;
      text(p,chars[i],cx-w/2,Math.min(430-w,cy-w/2),w,w,s,d.ink||['714629',rust,'A16B46','623B2D'][i],brush,{lineHeight:1,role:'glyph'+i});
    });
  });
  add('window-note','夹线题注','G02',580,178,'题注随图片移动，图文共用局部中线。',(p,d)=>{
    if(d.value){
      const value=String(d.value).trim().toUpperCase();
      if(!/^[A-Z0-9 ]{1,14}$/.test(value))throw Error('拼音衬字请用 1 至 14 位字母或数字。');
      text(p,value,15,0,550,61,52,'E3D3B9','SimSun',{layer:'background',role:'backing',letterSpacing:Math.min(15,528/value.length-26)});
    }
    rules(p,290,61,129);
    text(p,d.title||'芦花初白',167,35,246,55,33,rust,'SimSun',{bold:true});
    for(const [i,t] of [d.line,d.keyword].entries())if(t)text(p,t,2,99+i*39,576,39,25);
  });
  add('cloud-window','云肩下缘与中心尖角','G03',1280,496,'背景铺满上边和两侧，底边曲线收到中轴。下方小标题跟随正中尖角。',(p,d)=>{
    windowImage(p,d,shoulder,[0,0,1280,496],[0,195,1672,843]);
  });
  add('split-heading','分题穿插与主体避让','G03',828,430,'拆成两个能独立读懂的词。先留出主体的空间，让颈线轻压笔画，再看四个字是否读全。',(p,d)=>{
    const chars=four(d,'水天一色'),gap=d.compare?75:0;
    for(const j of [0,1])text(p,chars.slice(j*2,j*2+2).join(''),j?414+gap:72-gap*.9,82,336,184,140,d.ink||'173B38',brush,{role:j?'right':'left'});
    subject(p,d,434,12,422);
  });
  add('mountain-title','山谷留白与横向题字','G04',1280,720,'两侧山体抬高，中间让给主体。大题和疏排的小字落在山谷上方，保持同一中线。',(p,d)=>{
    photo(p,asset(d.landscape,media.landscape),'distance',0,0,1280,720,{fit:'cover'});
    text(p,d.keyword||'汀洲观鹤记',330,29,680,47,28,'5A3B2A','SimSun',{letterSpacing:60,bold:true});
    text(p,four(d,'山水之间').join(''),281,79,742,179,150,d.ink||'743921',brush,{letterSpacing:23.6,role:'heading'});
  });
  add('perspective-base','透视台面与直立主体','G04',1080,560,'先找接触点。只让底图近宽远窄，主体与石头保持原比例。可单独修改台面的三维旋转。',(p,d)=>{
    const tilt=d.compare?{}:{rot3d:{x:0,y:-63,perspective:105}};
    const y=d.compare?354:300,h=d.compare?166:245;
    p.rect(141,y-3,798,h+6,'FFFBEF',{role:'edge',...tilt});
    photo(p,asset(d.foreground,media.shore),'plane',144,y,792,h,{...tilt,...(!d.foreground?{crop:crop(0,1094,1254,1254)}:{})});
    subject(p,d,557,4,456);
  });
  add('mist-lines','渐隐笺底与对称竖文','G04',928,248,'左右各三列。按从右向左的顺序排短句，纸色在两端渐隐，中部托住文字。',(p,d)=>{
    const words=d.labels??shortLines;
    if(!Array.isArray(words)||words.length!==6||words.some(t=>typeof t!=='string'||!t.trim()||[...t].length>6))throw Error('请从右至左提供六列短句，每列一至六字。');
    const ink=d.ink||'332E21';
    const wash=gradient(90,...[0,.88,.92,0].map(o=>paint('FFF9E8',o)));
    words.forEach((t,i)=>p.rect([867,746,625,263,142,21][i],2+[2,1,0,0,1,2][i]*20,40,202,wash,
      {text:t,fontFace:'SimSun',vertical:true,letterSpacing:t.length>5?4:8.4,lineHeight:1.05,padding:0,align:'center',valign:'middle',fontSize:24,color:ink,role:'verse'+i}));
  });
  add('picture-type','连续图景填字与小题','G05',1280,600,'一行字共用一幅景。字腔露出纸色，主体和岸线放在大字前。选中文字后可在文字属性里换图。',(p,d)=>{
    text(p,four(d,'汀洲鹤影').join(''),460,28,360,74,52,rust,'SimSun',{bold:true,role:'heading'});
    rules(p,640,63,170);
    text(p,d.line||'云层散开，青山的颜色一点点浮出水面。',200,104,880,40,24,'583F2B');
    lettering(p,d,216,false);
  });
  add('shore-subject','水岸压字与近景落脚','G05',1280,620,'芦苇挡住大字下沿，飞羽留在字前。岸线与主体可独立更换。',(p,d)=>{
    const y=d.sun?219:201;
    photo(p,asset(d.foreground,media.shore),'shore',0,y,1280,620-y,d.foreground?{}:{crop:crop(0,855,1254,1254)});
    subject(p,d,d.sun?658:653,d.sun?8:65,d.sun?576:514);
  });
  add('sun-stripes','日轮聚焦与透底横纹','G06',1280,720,'上深下浅的天空承托圆日。暖白细横纹透出底色，三只飞鸟疏密错开，中央留给主体。',(p,d)=>{
    p.rect(0,0,1280,720,gradient(90,'CD5429','F49148','FFD58D','FADD9B'),{role:'sky'});
    p.circ(318,68,644,644,gradient(90,d.accent||'CB2D0E','E54B0D','FFA620'),{role:'sun'});
    lettering(p,d,235,true);
    for(const [x,y,w,l,t,r,b]of [[368,104,56,65,488,327,738],[818,174,84,451,550,818,718],[934,133,65,910,540,1184,738]])
      photo(p,media.shore,'flight',x,y,w,w*(b-t)/(r-l),{crop:crop(l,t,r,b)});
  });
}

export const studies=[
  ['flower','花窗破框与错落题字','以窗收景，脚下石头留在框中。鹤冠越过窗沿，枝条指向长喙。浅色拼音后退，四字书法分两列错开。','主体收进窗内','鹤归汀洲','HE GUI TING ZHOU'],
  ['long','横窗分组与竖排题名','先把横窗与题注沿同一中线排好，再放大另一侧书法。看对照，题注移走以后，左图失去了说明。','图注移到右边','隔岸闻声','LU HUA'],
  ['split','云肩分题与中轴对齐','图上沿铺满，两组词向内靠近。让少量笔画藏进主体后方，保留识别所需的主笔。下方说明对准尖角。','拉开标题间距','水天一色','SHUI TIAN'],
  ['stage','透视立景与两翼竖文','分开主体和脚下地面。近景向后收，白鹤保持直立。山谷留白，书法在鹤后，左右各三列竖文避开羽缘。','平铺近景','山水之间'],
  ['mask','山水蒙版与前景压字','把连续山水装进整行拼音，纸色从字腔露出。近景压住文字下缘，上方只留短题和一行说明。','实色填充','汀洲鹤影','TINGZHOU'],
  ['sun','日落渐变与横纹减重','日轮提供焦点，浅色大字用横纹减轻分量。岸线遮住日轮和文字底边，飞鸟分散到两侧。','实心白字',null,'TINGZHOU']
];
export function landscapeSets(set,item) {
  const caption=(x,y,title,value,line,keyword)=>item('window-note',x,y,580,title,{value,line,keyword});
  const rows=[
    [item('flower-window',0,0,632),item('brush-block',649,0,600,'鹤归汀洲',{value:'HE GUI TING ZHOU'}),
      caption(642,450,'芦花初白',null,'风从湖心吹来，芦花低下了头。','浅滩上，白鹤守着一块石头。')],
    [item('long-window',0,0,752),item('brush-block',664,50,600,'隔岸闻声',{tall:true}),
      caption(118,444,'风动芦花','LU HUA','一声长鸣从对岸传来。','芦苇深处，露出一点朱红。')],
    [item('cloud-window',0,0,1280),item('split-heading',226,5,828,'水天一色'),
      caption(350,492,'远山如黛','SHUI TIAN','隔着薄雾望去，远山只剩一层淡青。','白鹤的长喙，指向水天相接的地方。')],
    [item('mountain-title',0,0,1280,'山水之间',{keyword:'汀洲观鹤记'}),item('perspective-base',100,155,1080),
      item('mist-lines',176,258,928,null,{labels:shortLines})],
    [item('picture-type',0,0,1280,'汀洲鹤影',{value:'TINGZHOU',line:'云层散开，青山的颜色一点点浮出水面。'}),item('shore-subject',0,100,1280)],
    [item('sun-stripes',0,0,1280,null,{value:'TINGZHOU'}),item('shore-subject',0,100,1280,null,{sun:true})],
  ];
  studies.forEach(([id,title,usage,compare,heading,word],i)=>{
    const spec=set('landscape-'+id,title,'G0'+(i+1),paper,usage,rows[i],true);
    const pictures=[...new Set(rows[i].flatMap(([kind])=>photos[kind.slice(5)]||[]))];
    Object.assign(spec,{series,compare,heading,word,pictures});
  });
}
