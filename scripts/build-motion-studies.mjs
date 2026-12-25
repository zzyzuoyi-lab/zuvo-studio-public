// Generate portable editable showcase decks from the same compositions as the
// editor. The IDs are Studio study numbers, outside the T001–T042 source index.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {exhibit,sets} from '../studio/static-parts/sets.js';
import {pen,place,gradient as g,paint as c} from '../studio/static-parts/draw.js';
import {media} from '../studio/static-parts/media.js';
import {buildPart} from '../studio/static-parts/kit.js';
const dir=fileURLToPath(new URL('../previews/showcase/',import.meta.url));
const recipes=fileURLToPath(new URL('../skills/zuoyi-ppt/references/tutorial-techniques/',import.meta.url));
const index=JSON.parse(fs.readFileSync(dir+'index.json','utf8'));
const theme={fontFace:'Microsoft YaHei',colors:{primary:'12483E',accent:'A03E29',text:'17342F',background:'FAF5E8',muted:'635747'}};
const ink='133E38',red='9D3523',gold='A8773D',paper='FBF5E9';
const fx=(effect,delay,duration=840,extra={})=>({motion:{effect,delay,duration,trigger:'with',fromStart:true,...extra}});
const flight=(direction,distance,t,duration)=>fx('drift',t,duration,{direction,distance,ease:'decel'});
function garden(){
 const p=pen();
 const crop=(l,t,r,b)=>({l:l/1254,t:t/1254,r:1-r/1254,b:1-b/1254});
 const picture=(x,y,w,h,role,more)=>p.add({type:'image',src:media.shore,x,y,w,h,role,fit:'stretch',...more});
 p.rect(0,0,1280,720,g(92,'FBF5E8','FFF9EB','EFE3C9'));
 p.add({type:'image',x:0,y:0,w:1280,h:720,src:media.landscape,fit:'cover',opacity:.25,role:'background'});
 p.rect(0,0,1280,720,g(90,c('FFFAEE',.14),c('FFF9EA',.64),c('FFF9EA',0)));
 p.circ(398,60,484,484,g(90,'FFF5D1','F8D297','E79367'),{lineColor:'B9854D',lineWidth:1.4,role:'sun',...fx('fade',0,1180)});
 p.circ(387,49,506,506,'none',{lineColor:'B9854D',lineWidth:1.1,role:'rim',...fx('wipe-down',60,1230)});
 p.add({type:'image',x:398,y:60,w:484,h:484,src:media.landscape,fit:'stretch',role:'distance',clip:'ellipse',
   opacity:.62,...fx('fade',50,1060)});
 p.circ(398,60,484,484,g(90,c('FFF3D5',1),c('FFDEAD',.93),c('F8DAAA',.68),c('F6C986',.08)),{role:'haze',...fx('fade',0,920)});
 // The water is still. Only the two banks, branch and flying foreground are
 // entering from outside. Their starting rectangles clear both stage edges.
 picture(0,313,1280,407,'water',{crop:crop(0,855,1254,1254),clip:'custom',
   path:'M300 0 L710 0 L710 504 Q850 590 1000 772 L1000 1000 L0 1000 L0 880 Q150 655 300 520 Z',...fx('wipe-up',130,870)});
 picture(0,0,518,176,'twig',{crop:crop(0,0,1254,426),...flight('down-right',532,220,1590)});
 picture(926,41,310,156,'bird',{crop:crop(442,542,831,738),...flight('down-left',390,360,1730)});
 picture(0,313,458,407,'bankLeft',{crop:crop(0,855,448.7,1254),clip:'custom',path:'M0 0 L1000 0 L1000 548 C520 672 936 790 572 1000 L0 1000 Z',...flight('up-right',480,470,1530)});
 picture(821,313,459,407,'bankRight',{crop:crop(804.3,855,1254,1254),clip:'custom',path:'M0 0 L1000 0 L1000 1000 L270 1000 C405 827 13 690 0 534 Z',...flight('up-left',470,620,1490)});
 p.text('节　气　绘　卷',430,136,420,48,26,red,true,'center',{fontFace:'STZhongsong',...fx('wipe-right',850,960)});
 for(const [i,word] of ['春','水','初','生'].entries())
   p.text(word,300+165*i,186+(i%2?26:0),167,213,156,ink,false,'center',{fontFace:'STXingkai',lineHeight:1,role:'verse',...fx(i<2?'wipe-right':'wipe-left',1330+[0,330,330,0][i],1000)});
 p.rect(975,243,43,75,red,{shape:'roundRect',radius:6,lineColor:'FED7A3',lineWidth:2,...fx('settle',2500,475)});
 p.text('江南',978,246,37,68,25,'FFF2CD',false,'center',{vertical:true,fontFace:'STXingkai',...fx('settle',2500,475)});
 p.text('春水浮新绿，清风入浅滩。',362,455,556,58,31,ink,false,'center',{fontFace:'STZhongsong',letterSpacing:3,...flight('up',22,2230,850)});
 return [{id:'opening',background:paper,elements:place(p.els,'spring',0,0)}];
}

function lenses(){
 const data=[['林间','林隙里的光','把视线放在近处的树干，','看晨光从枝叶间落下。','13e782'],
   ['湖上','风经过湖面','沿着树影看向湖心，','细波把倒影一层层分开。','2c62c3'],
   ['雪峰','雪线之上','抬头看向山脊，','雪峰在云层间露出轮廓。','0eeee9']];
 return data.map(([name,head,a,b,key],i)=>{
  const p=pen();
  const face='STZhongsong';
  const line=(t,x,y,w,h,fs,col,extra={})=>p.text(t,x,y,w,h,fs,col,false,'left',{fontFace:face,...extra});
  p.rect(0,0,1280,720,g(112,'FFFDF3','FBF7EB','DEE9DF'),{morph:'paper'});
  p.add({type:'image',src:media[key],fit:'cover',x:472,y:57,w:762,h:606,role:'hero',clip:'custom',
    path:'M105 0 L1000 0 L1000 1000 L105 1000 C105 899 32 876 32 788 L32 212 C32 124 105 101 105 0 Z'});
  p.shape(466,50,775,620,'M105 0 L1000 0 L1000 1000 L105 1000 C105 899 32 876 32 788 L32 212 C32 124 105 101 105 0 Z','none',{morph:'rim',lineWidth:1.5,lineColor:gold});
  line('山野观察手记',55,65,390,53,23,red,{letterSpacing:6,morph:'imprint'});
  line('循光入山',46,124,447,110,87,ink,{fontFace:'STXingkai',morph:'title'});
  for(let j=0;j<3;j++){
    const cx=115+139*j;
    p.add({type:'image',src:media[data[j][4]],x:cx-46,y:276,w:92,h:92,fit:'cover',clip:'ellipse',morph:'lens'+j,link:{slide:'lens'+j}});
    line(data[j][0],cx-54,389,108,44,28,i===j?red:ink,{align:'center',letterSpacing:4,morph:'tag'+j});
  }
  p.circ(60+139*i,267,110,110,'none',{morph:'selection',lineColor:red,lineWidth:3});
  p.circ(110+139*i,372,10,10,gold,{morph:'needle'});
  line(head,50,460,424,69,44,ink,{fontFace:'STXingkai'});
  for(const [n,t] of [a,b].entries())line(t,56,535+n*43,427,45,25,'395453');
  p.els.push(...buildPart('part-lake-ripples','shore',{x:0,y:634,w:454}));
  for(const j of [0,1,2])p.rect(54+j*139,261,121,176,'FFFFFF',{opacity:.001,link:{slide:'lens'+j},role:'hit',morph:'hit'+j});
  return {id:'lens'+i,title:name,background:paper,transition:{kind:'morph',duration:940},elements:place(p.els,'frame'+i,0,0)};
 });
}
const catalog=[
 ['corner-converge','四角入画','春水初生','保持画心稳定。梅枝、飞鸟和两岸芦苇从四个画外角落错时斜入，两侧题字从外向内显露，印章最后落下。',garden],
 ['cloud-shoulder','云肩分题','水天一色','云肩自上而下打开。主体先立住，两组题字从左右往中轴收，尖角下的题注和两根细线由中间向外铺开。','landscape-split'],
 ['flower-reveal','花窗破框','鹤归汀洲','花窗由近到远收定，枝梢斜入。前景越过上沿，四字按错落位置交替落笔。','landscape-flower'],
 ['frieze-reading','横窗展读','隔岸闻声','先横向展景，再沿竖列落题。把主体、横窗和下方小题绑在一条局部中线上。','landscape-long'],
 ['terrace-couplet','立景展笺','山水之间','由下往上铺开透视台，主体保持直立。两边各三列竖文从内向外成对展开，避开主体轮廓。','landscape-stage'],
 ['ink-lettering','字里生山','汀洲鹤影','沿字腔横扫连续山色，前景从底边升起，主体最后压住少量笔画。','landscape-mask'],
 ['sundial-flight','日轮归鸟','落日长汀','圆日从高处缓落，横纹大字随水岸升起，三只鸟沿弧线错时滑行。','landscape-sun'],
 ['orbit-relay','开环接力','五站山行','开口弧从左到右接力，圆窗照片随后放大，站点名称停在圆的下沿。','ring'],
 ['book-spine','书脊对开','一河两岸','从书脊往两边展开两张画页，注解逐行跟进。先见近岸，再见远岸。','fold'],
 ['slice-territory','扇面与分区','展览预约分布','左侧先揭开扇区再亮出比例，右侧分区按水平位置依次点亮，末尾再给出图例与结论。','compare'],
 ['proof-index','局部接读','版画里的树与船','主图先定，三幅细节从上到下依次接入。对应的讲解与局部图配对出现。','archive'],
 ['light-strip','逐格追光','山谷的一天','按时间从左至右显出四张摄影画面。节点与时刻跟随照片落定，收束到末行。','index-row'],
 ['photo-deal','相纸分展','山中手札','中间相纸先落稳，两侧相纸由中心向外滑开。内层比外层早到，图与边框同速。','slip-stack'],
 ['ridge-climb','循坡登高','从湖畔到雪线','每张照片朝右上方前进一步，沿斜坡依次停住，站名随后向上擦出。','rising'],
 ['stamp-platform','印落菱台','木版画里的山水','先铺菱台，再压下编号印章，画面沿印章中轴向下展开，三栏错时接力。','seal-step'],
 ['lens-rail','移环换景','循光入山','三幅小景固定在同一基线上，点任一景，描边圆环沿图窗滑动，大图和题注同步换景。首景也设置平滑，支持来回点选。',lenses]
];
for(const [i,[key,title,name,summary,source]] of catalog.entries()){
 const id='t'+(101+i), code=id.toUpperCase();
 const built=typeof source==='string',kind='mix-'+source;
 const slides=built?[exhibit(sets[kind],{animate:true})]:source();
 const category=source===lenses?'transition':'motion';
 const route=category+'.'+key;
 const page=i<=6?'cover, chapter':source===lenses?'gallery, chapter':'content, process';
 index[code]=[{id,name,count:slides.length}];
 fs.writeFileSync(dir+id+'.json',JSON.stringify({id,title:name,size:{w:1280,h:720},theme,slides})+'\n');
 const details=built?'使用组合 '+kind+' 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。':
  source===lenses?'同一组每一张都用 940 毫秒 morph。小图固定位置，给活动描边和指针分别设置跨页相同的 morph 键，各目的地铺独立可点击区域。主图之间交叉溶解，首张不叠进入动画。实测三组目标的双向跳转。':
  '在画布内先排好终态。四角各用一个独立 drift，方向依次为 down-right、down-left、up-right、up-left。距离按横纵两轴分别计算，在 8 至 640 像素内保证起点完全越过画布边缘。220 至 620 毫秒错峰起步，约 1.5 秒减速入画。固定中景，文字分为两半对向擦除显现。';
 fs.writeFileSync(recipes+category+'/'+route+'.md',[
  '---','id: '+route,'title: '+title,'category: '+category,'page_types: ['+page+']','tasks: [new_deck, new_slides, motion_polish]',
  'sources: [zuoyi-ppt@'+code+']','status: implemented','summary: '+summary,'---','',
  '# '+title,'','## 复现与迁移（v2）','','### zuoyi-ppt 观察','',summary,'',
  '### 设计规则','',details,'',...(built?[sets[kind].usage,'']:[]),'### 换题自检','',
  '按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。',''
 ].join('\n'));
}
fs.writeFileSync(dir+'index.json',JSON.stringify(index,null,2)+'\n');
