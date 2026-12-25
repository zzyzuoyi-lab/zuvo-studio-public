import {paint as c,gradient as g,white,cyan,glow,polygon,titleRuns} from './draw.js';

export function extra(part){
 part('stage','浅弧反光台面',3,'053.05',1120,144,'超宽椭圆只露上部，边缘缓慢下沉。顶端亮，向下融入背景。放在资料下边缘后方，留出短倒影。',(p,d,a)=>{
  p.shape(0,4,1120,138,'M0 194 Q500 -154 1000 194 L1000 1000 L0 1000 Z',g(90,c('E3F4FF',.93),c('ACC8FA',.47),c('7CA5EA',0)));
  p.shape(0,4,1120,138,'M0 194 Q500 -154 1000 194 L1000 202 Q500 -146 0 202 Z',g(0,c(a,0),white,c(a,0)));
 });
 part('wings','半透明折页衬板',3,'053.05',1040,321,'两侧各一层窄透光衬板，和较短的内层错开。朝中轴压低上边，在纸张后的暗区显出深度。',(p,d,a)=>{
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
   const w=i?174:245;
   const x=i?148:21;
   p.shape(j?1040-x-w:x,i?110:3,w,i?200:295,j?'M0 86 L1000 0 L1000 998 L0 918 Z':'M0 0 L1000 86 L1000 918 L0 998 Z',
    g(j?180:0,c('7DD0FF',.13),c('A3D9FF',.02)),{lineColor:'4879BD',lineWidth:1.1,opacity:i?.52:.74});
  }
 });
 part('ribbon','通栏亮带与金色重点',2,'053.05',1100,65,'先铺横贯两边的细长渐变带，再把需要对照的两个数字提亮。整行文字保持同一基线。',(p,d,a,fg)=>{
  p.rect(0,3,1100,59,g(0,'144C87','346EAA','6794BF'));
  titleRuns(p,[[d.title||'展厅开放',white],[d.value||' 12 ','FFE063'],[d.unit||'个时段，设置',white],[d.keyword||' 3 ','FFE063'],['个主题区',white]],55,4,1012,58,28);
 });
 part('vellum','描边文件与细排内页',3,'042.03',205,288,'正文缩成分组的短线，页边留出等宽空白，外框与内页被四个角标定位。',(p,d,a)=>{
  p.rect(4,4,197,278,'FFFEF8',{shadow:glow('13294B',.35,10,4)});
  p.rect(13,14,179,258,'none',{lineColor:'C2A465',lineWidth:1.5});
  p.text(d.title||'观察单',24,34,157,39,23,'28354D',true,'center',{fontFace:'STZhongsong',letterSpacing:2});
  for(let j=0;j<13;j++)p.rect(29,91+j*9,[140,131,141,98,122][j%5],2.4,j%4?'A1AFB8':'657987');
  p.rect(30,229,66,2,'8797A1');p.circ(131,213,33,33,'D9B162');p.circ(135,217,25,25,'none',{lineColor:'FFF1BD',lineWidth:1.5});
 });
 part('index','圆标引出的短注',2,'029.06',325,90,'圆标和旁边的文字栏共享一条中心线，圆与栏的连接处相互压住，序号独立。',(p,d,a,fg)=>{
  p.rect(41,20,281,52,g(0,c(a,.38),c(a,.06)),{shape:'roundRect',radius:10});
  p.circ(1,3,84,84,a);p.circ(8,10,70,70,'none',{lineColor:white,lineWidth:1.5});
  p.text(d.value||'01',4,8,79,72,29,white,true,'center',{fontFace:'Arial'});
  p.text(d.title||'导览入口',97,14,220,61,25,fg);
 },true);
 part('markline','标题贯穿的细线',2,'073.11',410,63,'短标题靠左，文字与右侧细线之间留出呼吸。节点圆心落在延长线上，连接到外部图形。',(p,d,a,fg)=>{
  p.text(d.title||'中央展廊',0,3,208,56,28,fg,true,'left',{fontFace:'STZhongsong',letterSpacing:2});
  p.rect(195,32,207,1.5,g(0,c(a,.1),a));p.circ(398,28,9,9,a);
 });
 part('shade','下沿渐暗的字幕衬垫',1,'053.05',1120,103,'将文字衬垫压在台面前沿，顶部透明，下缘逐渐压暗。给亮色标题保留清晰对比。',(p,d,a)=>{
  p.rect(0,0,1120,103,g(90,c('0F3275',0),c('0B2D64',.89),'081F4B'));
 });
 part('join','双段折线注解',0,'053.05',280,70,'引线先顺着斜面延伸，再折向水平方向。外侧原点和末端可分别改色。',(p,d,a)=>{
  p.shape(4,6,264,54,'M0 0 L483 995 L1000 995','none',{lineColor:a,lineWidth:2});
  p.circ(1,2,8,8,a);p.circ(264,56,8,8,a);
 });
}
