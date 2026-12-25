import {media} from './media.js';
import {paint as c,gradient as g,white,cyan,glow} from './draw.js';

export function patternParts(part){
 part('print','展板与压边题签',3,'077.13',240,235,'画面压住内框，底边为题签预留约一行文字的叠放量。换图时先选中内层，不必移动题签。',(p,d)=>{

  const photo=d.photo||'aa191f';
  if(!Object.hasOwn(media,photo))throw Error('图片不在本地素材清单。');
  p.rect(0,0,240,235,'FCF4DB',{shadow:glow('152E45',.28,7,3)});
  p.rect(7,7,226,221,'none',{lineColor:'AB904B',lineWidth:1.2});
  p.add({type:'image',src:media[photo],x:13,y:13,w:214,h:209,fit:'cover',role:'photo'});
  p.rect(39,178,162,43,'1E3D43',{lineWidth:1.1,lineColor:'F4DFA1'});
  p.text(d.title||'湖岸',42,179,156,41,20,'FFF1C9',true,'center',{fontFace:'STZhongsong',letterSpacing:3});
 });
 part('readout','刻度嵌入的数字窗',2,'067.19',310,116,'上沿加斜向刻度，短边用交错切口。数字用窄体对齐右沿，单位与数字共用一个基线。',(p,d,a,fg)=>{
  p.shape(0,0,308,114,'M0 0 L939 0 L1000 169 L1000 1000 L61 1000 L0 831 Z',g(90,c('1D9EC5',.38),c('104979',.12)),{lineColor:'23668E',lineWidth:1.5});
  p.text(d.title||'开门',21,33,119,63,25,fg,true,'left',{fontFace:'Smiley Sans Oblique'});
  p.text(d.value||'08',146,20,77,83,54,cyan,true,'right',{fontFace:'Bebas Neue'});
  p.text(d.unit||'时',227,48,63,42,21,fg,false);
 });
 part('pin','菱形编号与支点',2,'045.07',168,124,'扁菱形上放圆形序号，圆心与下层菱形中心同轴。叠加中心实点和短引线。',(p,d,a)=>{
  p.circ(31,0,106,106,'A02C24',{shadow:glow('953327',.31,9,4)});
  p.circ(37,6,94,94,'none',{lineColor:'F7D594',lineWidth:2});
  p.text(d.value||'03',36,10,96,83,45,'FFF2CF',true,'center',{fontFace:'Georgia'});
  p.rect(83,105,2,17,'A02C24');p.circ(81,117,6,6,'A02C24');
 },true);
 part('route','节点汇入中心的引带',0,'120.20',322,72,'节点和半透明箭带连接，箭尖指向中央说明。左右两侧成对使用，箭头渐隐端始终靠近节点。',(p,d,a,fg)=>{
   const rtl=!!d.reverse;
   p.shape(0,5,322,62,rtl?'M0 500 L195 0 L195 188 L1000 188 L1000 812 L195 812 L195 1000 Z':'M0 188 L805 188 L805 0 L1000 500 L805 1000 L805 812 L0 812 Z',g(rtl?180:0,c(a,.02),c(a,.14),c(a,.46)));
   const x=rtl?276:10;
   p.circ(x,17,38,38,'none',{lineColor:a,lineWidth:2});p.circ(x+10,27,18,18,a);
   p.text(d.title||'音响调试',rtl?69:51,7,199,59,24,fg,true,'center');
 });
 part('upright','切角竖向词条',1,'046.21',83,281,'把每个并列条件放在一条窄竖栏上，右上方切斜角，浅色边线在中部减弱。',(p,d,a,fg)=>{
  p.shape(1,2,80,276,'M0 0 L705 0 L1000 93 L1000 1000 L0 1000 Z',g(90,c('24E78B',.56),c('28EDD1',.07),c('00BBD1',.32)),{lineWidth:1.2,lineColor:'4DCAB9'});
  p.text(d.title||'采集时间',9,28,65,227,29,fg,true,'center',{fontFace:'WDXL Lubrifont SC',vertical:true,letterSpacing:3});
 });
}
