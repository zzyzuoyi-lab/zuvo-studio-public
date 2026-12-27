import {media} from './media.js';
import {gradient as g, paint as c} from './draw.js';

const gold='FFE3A3',milk='FFF3D1';
const bg='072D33';
const asset=(src,fallback)=>{
  if(src==null)return fallback;
  if(typeof src!=='string'||!/^assets\/[\w.-]+\.(png|jpe?g)$/i.test(src))throw Error('请先将图片导入项目。');
  return src;
};
const wording=(str,max)=>{
  if(typeof str!=='string'||!str.trim()||/[\n\r]/.test(str)||Array.from(str.trim()).length>max)
    throw Error('请使用不超过 '+max+' 字的单行文案。');
  return str.trim();
};
const cue=(enabled,effect,delay,duration,extra={})=>enabled?
  {motion:{effect,trigger:'with',fromStart:true,delay,duration,...extra}}:{};
const fade=angle=>g(angle,c(gold,0),c(gold,.72),c(gold,1));
function tapered(p,x,y,w,flipped,fx){
  p.rect(x,y,w,1.4,fade(flipped?180:0),{role:'rule',...fx});
  p.shape(x+(flipped?0:w)-3.5,y-2.8,7,7,'M500 0 L1000 500 L500 1000 L0 500 Z',gold,{role:'diamond',...fx});
}

export function competitionParts(part){
  const register=(key,name,w,h,help,build,pictures=[])=>{
    const record=part(key,name,6,'C01',w,h,help,build);
    Object.assign(record,{competition:true,bg,pictures});
  };
  register('horizon','满幅主图与渐隐题区',1280,720,'主体落在右侧，左侧加一层横向渐隐的深色，远山和水面的明暗仍然贯通。',(p,d)=>{
    const src=asset(d.landscape,media.landscape);
    const arc='M665 0 C474 135 634 266 540 481 C461 663 537 901 740 1000 L1000 1000 L1000 0 Z';
    if(d.window)p.rect(0,0,1280,720,g(117,'041329','082E40','0B383D'),{role:'silk'});
    p.add({type:'image',role:'scene',layer:'background',src,alt:'全景主图',x:0,y:0,w:1280,h:720,fit:'cover',
      ...(d.window?{clip:'custom',path:arc}:{}),...(!d.landscape?{duotone:['00242E','ADC5B9']}:{}),...cue(d.animate,'fade',0,880)});
    const strength=d.landscape ? 0.22 : 0.92;
    p.rect(0,0,1280,720,g(0,c(bg,strength),c(bg,strength*.89),c(bg,strength*.5),c(bg,0),c(bg,0)),{role:'shade',layer:'structure'});
    p.rect(0,454,1280,266,g(90,c('001E27',0),c('001924',.18),c('00151B',.62)),{role:'depth',layer:'structure'});
    if(d.window){
      const outline=arc.split(' L1000')[0];
      for(const inset of [0,9])
        p.shape(0,0,1280-inset,720,outline,'none',{role:'selvedge',lineColor:inset?'BD874B':gold,lineWidth:inset?1.2:3,
          ...cue(d.animate,'wipe-down',180,1020)});
      const wave='M0 340 C180 -340 307 905 546 508 C767 108 827 850 1000 101 L1000 1000 L0 1000 Z';
      p.shape(0,642,1280,78,wave,g(0,'741512','A5371A','511921'),{role:'hem',lineWidth:2,lineColor:gold,
        ...cue(d.animate,'rise',470,870)});
      for(const y of [653,660,670])p.shape(0,y,1280,50,wave.split(' L1000')[0],'none',
        {role:'embroidery',lineColor:'E6B46B',lineWidth:1.2,opacity:.62,...cue(d.animate,'wipe-right',680,1740)});
    }
  },['landscape']);

  register('gold-inscription','主标题与朱文印章',656,414,'题字落在暗面，朱印贴近末字上缘。可直接改题名，也可独立换入透明书法题字。',(p,d)=>{
    const title=wording(d.title??'湖山',6);
    const mark=wording(d.keyword??'江南',2);
    const fx=cue(d.animate,'wipe-right',450,1320);
    if(d.inscription){
      p.add({type:'image',role:'inscription',layer:'subject',src:asset(d.inscription),alt:'书法题字 · '+title,
        x:8,y:20,w:616,h:342,fit:'contain',...fx});
    }else{
      const size=Math.min(255,557/Array.from(title).length);
      p.text(title,0,48,548,297,size,gold,false,'center',{
        fontFace:'STXingkai',role:'inscription',layer:'subject',lineHeight:1.06,
        textFill:g(78,'F7D69A','FFF4CD','FFE0A1','E7AF54','FFF0C0'),
        ...fx});
    }
    const seal=cue(d.animate,'settle',1580,490);
    p.rect(568,56,40,73,'AF2919',{shape:'roundRect',radius:5,role:'seal',lineColor:'E37F4D',lineWidth:1.3,...seal});
    p.rect(571,59,34,67,'none',{shape:'roundRect',radius:3,lineColor:'FFD3A3',lineWidth:1.2,role:'seal-line',...seal});
    p.text(mark,573,62,30,61,24,'FFEBC1',false,'center',{vertical:true,fontFace:'STXingkai',role:'seal-text',lineHeight:1,...seal});
    const sub=wording(d.line??'湖光山色入画来',15);
    const letter=Math.min(9,Math.max(2,500/[...sub].length-31));
    const width=Math.min(525,Math.max(180,[...sub].length*(31+letter)));
    const start=318-width/2,end=318+width/2;
    const line=cue(d.animate,'rise',1840,680);
    p.text(sub,start-5,356,width+10,54,30,milk,false,'center',{fontFace:'STZhongsong',letterSpacing:letter,role:'subtitle',layer:'emphasis',...line});
    tapered(p,16,381,start-32,false,cue(d.animate,'wipe-right',1950,600));
    tapered(p,end+16,381,624-end,true,cue(d.animate,'wipe-left',1950,600));
  },['inscription']);

  register('route-thread','渐变游线与双环地标',530,70,'三个节点共用等距游线，圆环、亮点和地名依次显现。按阅读顺序组织路线或答辩线索。',(p,d)=>{
    const labels=d.labels||['山门','湖心','古渡'];
    if(!Array.isArray(labels)||labels.length!==3)throw Error('游线需要三个地名。');
    const fx=cue(d.animate,'wipe-right',2460,1180);
    p.rect(14,7,502,1.2,g(0,c(gold,0),c(gold,.78),c(gold,.5),c(gold,.78),c(gold,0)),{role:'route',...fx});
    labels.forEach((word,k)=>{
      const x=85+180*k;
      const anim=cue(d.animate,'zoom',2580+k*360,480);
      p.circ(x-6,1.5,12,12,'none',{role:'marker',lineColor:'FFD790',lineWidth:1.15,...anim});
      p.circ(x-2.8,4.7,5.6,5.6,'FFE7AD',{role:'point',...anim});
      p.text(wording(word,6),x-78,21,156,38,19,'FFEBCF',false,'center',{fontFace:'STZhongsong',letterSpacing:3,role:'place'+k,
        ...cue(d.animate,'drift',2710+k*360,640,{direction:'up',distance:18})});
    });
  });

  register('sky-flock','高低错落的引导线',418,116,'借三只大小不同的飞鸟由低到高引出主视觉，文字信息避开飞行路径。',(p,d)=>{
    const rects=[[0,50,62,65,488,327,738],[101,40,87,451,550,818,718],[210,6,59,910,540,1184,738]];
    rects.forEach(([x,y,w,l,t,r,b],i)=>{
      const delay=650+i*200;
      const motion=d.animate?[{effect:'fade',trigger:'with',fromStart:true,delay,duration:720},
        {effect:'move',path:'M0 0 C18 -18 43 -24 68 -25',trigger:'with',fromStart:true,delay,duration:3620,ease:'smooth'}]:null;
      photoBird(p,{x:x+48,y:y+2,w,h:w*(b-t)/(r-l),crop:{l:l/1254,t:t/1254,r:1-r/1254,b:1-b/1254},motion});
    });
  });
}
function photoBird(p,{motion,...geo}){
  p.add({type:'image',role:'bird',layer:'foreground',src:media.shore,fit:'stretch',alt:'飞鸟',
    duotone:['E1BB7B','FFFEF1'],...geo,...(motion?{motion}:{})});
}

export function competitionSet(set,item){
  const page=set('competition-prologue','竞赛开篇 · 山水与题字','C01',bg,
    '景物靠右，题字落在暗面。可选金线弧窗和织纹下缘。先铺远景，再落题、盖印，沿引线点亮节点。可用 PNG 书法或可编辑题名。',[
      item('horizon',0,0,1280),item('gold-inscription',28,100,656,'湖山',{keyword:'江南',line:'湖光山色入画来'}),
      item('route-thread',81,562,530,null,{labels:['山门','湖心','古渡']}),item('sky-flock',607,222,302)
    ]);
  Object.assign(page,{competition:true,pictures:['landscape','inscription'],heading:'湖山'});
}
