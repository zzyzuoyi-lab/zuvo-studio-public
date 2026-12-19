// Layout in slide pixels, shared by the canvas, presenter, print view and
// editable PowerPoint freeform export. Keep the content a single text object.
const gradient=(colors,angle=86)=>({type:'linear',angle,stops:colors.map(([pos,color])=>({pos,color}))});
export const coverStyles={
  gold:{name:'鎏金榜书',face:'Ma Shan Zheng',ink:'FFDEA2',stroke:'FFE6AE',weight:.009,
    fill:gradient([[0,'F5CC83'],[.25,'FFF4CD'],[.46,'FFE6A9'],[.60,'FFEFC8'],[.73,'E3A757'],[1,'FFE5A8']],72)},
  snow:{name:'破空白墨',face:'Ma Shan Zheng',ink:'FFFFFF',stroke:'FFFDF3',weight:.019,
    fill:gradient([[0,'FFFFFF'],[.75,'FFFFFF'],[1,'E3E6F7']])},
  ember:{name:'赤金行草',face:'Zhi Mang Xing',ink:'FFD29B',stroke:'FFD398',weight:.008,
    fill:gradient([[0,'F9B158'],[.33,'FFF0C4'],[.55,'FFBD6C'],[.80,'ED7835'],[1,'AF3C1F']],63)},
  ink:{name:'浓墨题签',face:'Ma Shan Zheng',ink:'251F1A',stroke:'201B19',weight:.011,
    fill:gradient([[0,'463022'],[.55,'251D17'],[1,'110F0C']])},
  horizon:{name:'天幕科技',face:'ZCOOL QingKe HuangYou',ink:'ECF6FF',stroke:'E4F6FF',weight:.007,
    fill:gradient([[0,'E4F4FF'],[.33,'FFFFFF'],[.55,'DBEFFF'],[.80,'96C4FA'],[1,'EDF7FF']])},
  silver:{name:'银锋竞速',face:'Smiley Sans Oblique',ink:'EDF7FF',stroke:'DEF1FF',weight:.006,
    fill:gradient([[0,'DBECFF'],[.38,'FFFFFF'],[.68,'C9DEF8'],[1,'EBF6FF']])},
};
export const shortChinese=s=>typeof s==='string' && /^[\u3400-\u9FFF]{2,12}$/u.test(s);
export function titleLayout(el){
  if(!el.titleArt||!Object.hasOwn(coverStyles,el.titleArt)||!shortChinese(el.text)||el.runs?.length||el.vertical||el.bullets)return null;
  const chars=[...el.text],last=chars.length-1;
  const speed=el.titleArt==='silver'||el.titleArt==='horizon';
  const rhythm=chars.map((ch,i)=>{
    const ratio=speed?1:i===0?1.21:i===last?1.10:('之的与在'.includes(ch)?.71:[.99,.89,1.03,.94][(i-1)%4]);
    return {ch,ratio,advance:ratio*(el.titleArt==='horizon'?1.06:speed?.85:.92),angle:speed?0:[-5,2,-2,3,-3,2][i%6],
      rise:speed?0:[.035,-.032,.039,-.021,.035,-.02][i%6]};
  });
  const pad=el.padding??0,emWidth=rhythm.reduce((s,g)=>s+g.advance,0);
  const size=Math.max(1,Math.min(el.fontSize||148,(el.w-2*pad)/(emWidth+.19),(el.h-2*pad)/(speed?1.18:1.41)));
  const width=size*emWidth;
  let x=el.align==='right'?el.w-pad-width-.09*size:el.align==='center'?(el.w-width)/2:pad+.09*size;
  return rhythm.map(g=>{
    const cx=x+g.advance*size/2;
    x+=g.advance*size;
    return {char:g.ch,size:g.ratio*size,angle:g.angle,cx,cy:el.h/2+g.rise*size};
  });
}
export function coverProperties(style,text,w,h,align='left'){
  const preset=coverStyles[style];
  if(!preset||!shortChinese(text))throw Error('请输入 2 至 12 个汉字，较长的说明请放在副标题。');
  const layout=titleLayout({titleArt:style,text,w,h,align,fontSize:250});
  const px=Math.floor(layout[0].size/(['silver','horizon'].includes(style)?1:1.21));
  return {type:'text',text,titleArt:style,textRole:'heading',fontSize:px,fontFace:preset.face,fontWeight:400,
    color:preset.ink,textFill:preset.fill,textOutline:{color:preset.stroke,width:Math.max(.4,px*preset.weight)},
    align,valign:'middle',padding:0,lineHeight:1.05};
}
let paint=0;
// Fine tapered lines are part of the title and stay with its vector export.
export function titleFlourish(el,layout){
  const first=layout[0],last=layout.at(-1);
  const tail=last.cx+last.size*.46,start=first.cx-first.size*.46;
  const marks=[];
  if(el.titleArt==='horizon'){
    const y=Math.min(el.h-8,el.h*.5+first.size*.52),cx=(start+tail)/2;
    const w=(tail-start)*.47;
    for(const side of [-1,1]){
      const at=d=>cx+side*d*w;
      marks.push([[at(.04),y],[at(.18),y-1],[at(.24),y-6],[at(1),y-6],[at(.24),y-4],[at(.18),y+2]]);
    }
    marks.push([[cx-8,y],[cx,y-4],[cx+8,y],[cx,y+4]]);
  }
  if(el.titleArt==='gold'||el.titleArt==='ember'){
    const g=layout[Math.min(1,layout.length-1)];
    const cx=g.cx-g.size*.32,cy=g.cy-g.size*.34;
    const radius=g.size*.135;
    marks.push([[0,-1],[.085,-.11],[.87,0],[.085,.09],[0,.9],[-.085,.09],[-.88,0],[-.085,-.11]]
      .map(([x,y])=>[cx+radius*x,cy+radius*y]));
  }
  return marks;
}
export function renderCover(el,layout){
  const ns='http://www.w3.org/2000/svg';
  const make=(tag,attrs,parent)=>{
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    parent?.append(node);return node;
  };
  const id='coverPaint'+(++paint),svg=make('svg',{width:'100%',height:'100%',viewBox:`0 0 ${el.w} ${el.h}`,role:'img','aria-label':el.text});
  const defs=make('defs',{},svg),preset=coverStyles[el.titleArt];
  const fill=el.textFill?.stops?el.textFill:preset.fill;
  const grad=make('linearGradient',{id,gradientTransform:`rotate(${fill.angle??90} .5 .5)`},defs);
  for(const stop of fill.stops)make('stop',{offset:stop.pos,'stop-color':'#'+stop.color,'stop-opacity':stop.opacity??1},grad);
  const group=make('g',{'font-family':el.fontFace||preset.face,'text-anchor':'middle',
    fill:`url(#${id})`,stroke:'#'+(el.textOutline?.color||preset.stroke),'stroke-linejoin':'round',
    'stroke-width':el.textOutline?.width??0,'paint-order':'stroke fill'},svg);
  for(const g of layout){
    const text=make('text',{x:g.cx,y:g.cy+g.size*.352,'font-size':g.size,
      transform:`rotate(${g.angle} ${g.cx} ${g.cy})`},group);
    text.textContent=g.char;
  }
  for(const pts of titleFlourish(el,layout))make('polygon',{
    points:pts.map(p=>p.join(',')).join(' '),fill:el.titleArt==='horizon'?'#BCDFFF':'#FFFEF0',
  },svg);
  svg.style.filter=el.titleArt==='ink'?'none':'drop-shadow(0 4px 6px #16090070)';
  return svg;
}