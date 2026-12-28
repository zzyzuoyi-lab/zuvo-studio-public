// Read-only page proposals. All accepted stages still go through apply_ops,
// including its normal plan, scope, lease, revision and undo checks.
import {z} from 'zod';
import {shortChinese,coverProperties} from '../../studio/cover-type.js';
import {TYPE_PRESETS} from '../../studio/fonts.js';
import {leaderParts,straightLine} from '../../studio/leader-lines.js';
import {resourceChoice} from './resource-choice.js';
import {displayWidth} from '../export/display-type.js';
import {applyBatch,RuntimeError,validateDeck} from './deck.js';
import {copyIssues,compositionIssues,requestedPalette} from './delivery.js';

const label=max=>z.string().trim().min(1).max(max);
const anchor=z.object({
  x:z.number().min(18).max(1262),y:z.number().min(18).max(702),
  end_x:z.number().min(150).max(1130),end_y:z.number().min(150).max(600),
  title:label(18),description:label(48).optional(),
}).strict();
export const visualFields={
  slide_id:z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
  assets:z.array(z.string().regex(/^assets\/[\w.-]+\.(png|jpe?g|webp)$/i)).min(1).max(8),
  purpose:z.enum(['cover','feature','metric','parts','sequence','timeline','closing']),
  title:label(50),kicker:label(42).optional(),body:label(110).optional(),
  title_art:z.enum(['gold','snow','ember','ink','silver','horizon','plain']).optional(),
  style:z.enum(['industrial','launch','folio','ink','editorial']).optional(),
  focus:z.object({x:z.number().min(0).max(1280),y:z.number().min(0).max(720)}).strict().optional()
    .describe('Important subject position in the 1280 by 720 center-cropped photograph. Use a single asset when setting this.'),
  value:label(12).optional(),unit:label(8).optional(),
  parts:z.array(anchor).min(1).max(5).optional(),
  tabs:z.array(label(5)).min(3).max(5).optional(),active:z.number().int().min(1).max(5).optional(),
  steps:z.array(z.object({label:label(12),detail:label(22)}).strict()).length(3).optional(),
  recipe_id:label(96).optional().describe('Use the exact planned recipe when a plan includes more than one compatible animation.'),
  static:z.boolean().optional(),
};
const invalid=(msg,code='INVALID')=>{throw new RuntimeError(code,msg);};
export function visualInput(input){
  const r=z.object(visualFields).strict().safeParse(input);
  if(!r.success)invalid('请检查页面参数 '+r.error.issues[0].path.join('.')+' · '+r.error.issues[0].message);
  const b=r.data;
  if(b.title.split('\n').length>2 || b.body?.split('\n').length>4 || [b.kicker,b.unit,...(b.tabs||[])].some(s=>s?.includes('\n')))
    invalid('请将标题控制在两行以内，说明控制在四行以内，标签每项一行。','COPY_TOO_LONG');
  if(b.focus && b.assets.length>1)invalid('指定主体位置时，每次只传入一张图片。');
  if(b.purpose==='metric' && !/^[+\-−~≈<>≤≥]?\d+(?:,\d{3})*(?:\.\d+)?(?:[–−\-:]\d+(?:\.\d+)?)?[%％]?$/.test(b.value||''))invalid('数据页需要已有依据的数值，单位请单独填写。');
  if(b.purpose==='timeline' && !b.steps)invalid('时间轴请提供三个真实节点。');
  if(b.purpose==='parts' && (!b.parts||b.assets.length!==1))invalid('标注需要一张已核对的图和部件位置。');
  if(b.purpose==='sequence' && (!b.tabs||!b.active||b.active>b.tabs.length))invalid('连续章节需要 3–5 个标签和从 1 开始的当前项。');
  if((b.parts&&b.purpose!=='parts') || (b.steps&&b.purpose!=='timeline') ||
     ((b.tabs||b.active)&&b.purpose!=='sequence') || ((b.value||b.unit)&&b.purpose!=='metric'))
    invalid('所提供的内容与页面用途不符。');
  return b;
}
const glass='motion.parallax-glass-split', pan='motion.cutout-window-pan';
const drawer='transition.pull-tab-nav', expand='transition.tab-list-expand-morph', trail='motion.dot-trail-path-timeline';
const neutral='base.layered-page-foundation';
const ink='181B22',light='FFFDF6';
const colors={
  industrial:['A83713','FFD0A9'],launch:['942510','FFE1B0'],folio:['873E2A','F6D399'],
  ink:['A93822','FFE4AB'],editorial:['66361F','F7DCB7'],
};
const zones={'左上':[.25,.25],'右上':[.75,.25],'左下':[.25,.75],'右下':[.75,.75],'中间':[.5,.5]};
function choose(assets,b,deck,bright){
  const recent=deck.slides.slice(-2);
  const previous=recent.at(-1)?.elements.find(e=>e.textRole==='heading');
  const picks=[];
  for(const a of assets){
    if(!b.assets.includes(a.src)||a.unavailable||a.flat||a.width<960||a.height<540||a.coverage<85)continue;
    const candidates=a.text_zones?.length?a.text_zones:[{zone:'左下',ink:'白字',clear:0}];
    const used=recent.some(s=>s.background?.image===a.src||s.elements.some(e=>e.src===a.src));
    const crop=Math.min(a.width/a.height*9/16,16/9*a.height/a.width);
    for(const z of candidates){
      let [x,y]=zones[z.zone]||[.25,.75];
      if(b.focus && Math.abs(b.focus.x/1280-x)<.31 && Math.abs(b.focus.y/720-y)<.38){
        if(Math.abs(b.focus.x-640)<132)y=b.focus.y<360?.75:.25;
        x=b.focus.x<640?.75:.25;
      }
      const repeated=previous && Math.abs((previous.x+previous.w/2)/1280-x)<.22 &&
        Math.abs((previous.y+previous.h/2)/720-y)<.3;
      const daylight=bright?((z.ink==='深字'?18:0)-(a.dark_field?52:0)):0;
      const score=daylight+(used?-110:0)+crop*23+Math.min(a.detail||0,22)*.45+z.clear*.55-(repeated?26:0);
      picks.push({asset:a,x,y,zone:z.zone,score,lightText:z.ink!=='深字',used});
    }
  }
  if(!picks.length)invalid('候选图片过小、过于平坦、透明区域过大或无法读取。请换一张与本页内容直接相关的清晰主图。','VISUAL_ASSET_REQUIRED');
  return picks.sort((a,b)=>b.score-a.score)[0];
}
const approx=(s,size)=>[...s].reduce((sum,c)=>sum+(c.codePointAt(0)<128?.63:1.04)*size,0);
function fit(text,face,width,desired,min,spacing=0){
  for(let size=desired;size>=min;size--){
    if(text.split('\n').every(s=>(displayWidth(s,face,size,spacing)??approx(s,size)+spacing*s.length)<width*.96))return size;
  }
  invalid('文案超出可读范围，请压缩文字或拆页。','COPY_TOO_LONG');
}
const shape=(x,y,w,h,fill,extra={})=>({type:'shape',shape:'rect',x,y,w,h,fill,layer:'structure',...extra});
const wash=(color,angle,alpha)=>shape(0,0,1280,720,{type:'linear',angle,stops:[
  {color,pos:0,opacity:alpha},{color,pos:.33,opacity:alpha*.8},{color,pos:.78,opacity:.02},{color,pos:1,opacity:0},
]},{layer:'background'});
const motion=(effect,delay,duration,opts={})=>({effect,trigger:'with',fromStart:true,delay,duration,...opts});
const fade=d=>motion('fade',d,560);
const lift=d=>motion('drift',d,610,{direction:'up',distance:22,ease:'decel'});
const wipe=d=>motion('wipe-right',d,700);
const txt=(text,x,y,w,h,size,color,textRole,extra={})=>({
  type:'text',text,x,y,w,h,fontSize:size,color,textRole,padding:0,lineHeight:1.16,
  valign:'middle',layer:textRole==='heading'?'subject':'foreground',...extra,
});
function header(text,x,y,w,size,c,type,extra={}){
  const space=extra.letterSpacing||0;
  const px=fit(text,type.heading.face,w,size,34,space);
  return txt(text,x,y,w,Math.ceil(px*1.26)*text.split('\n').length,px,c,'heading',extra);
}
function glassOpening(){
  const panes=[];
  for(let i=0;i<3;i++)for(const left of [true,false]){
    const edge=525-107*i;
    const path=left?`M 0 0 L ${edge+126} 0 L ${edge-50} 1000 L 0 1000 Z`:
      `M ${1050-edge} 0 L 1000 0 L 1000 1000 L ${874-edge} 1000 Z`;
    panes.push(shape(0,0,1280,720,'slide-bg',{shape:'custom',path,
      shadow:{color:'0C1118',distance:3,angle:0,opacity:.42,blur:16},
      motion:motion('move',170*i,1740,{direction:left?'left':'right',distance:320,ease:'smooth'})}));
  }
  return panes;
}
function windowPan(pick,right,focus,organic){
  const path=organic
    ?(right?'M 820 0 Q 480 405 770 1000 L 1000 1000 L 1000 0 Z':'M 0 0 L 180 0 Q 520 405 230 1000 L 0 1000 Z')
    :(right?'M 780 0 L 1000 0 L 1000 1000 L 580 1000 Z':'M 0 0 L 420 0 L 220 1000 L 0 1000 Z');
  const {src,width,height}=pick.asset;
  const image={type:'image',src,x:right?-96:0,y:-27,w:1376,h:774,fit:'cover',layer:'background',
    motion:motion('move',0,5000,{direction:right?'right':'left',distance:96,ease:'linear'})};
  if(pick.used && focus){
    // Convert a point on the original cover crop to source coordinates.
    // Cap the zoom to keep at least 0.8 source pixels per canvas pixel.
    const k=Math.min(width/1280,height/720);
    const density=Math.max(.8,k/1.44);
    const axis=(size,extent,f,target)=>{
      const span=extent*density/size;
      const leading=Math.max(0,Math.min(1-span,.5+f*k/size-target*span));
      return [leading,Math.max(0,1-leading-span)];
    };
    if(density*1376<=width && density*774<=height){
      const [l,r]=axis(width,1376,focus.x-640,right?.35:.65);
      const [t,b]=axis(height,774,focus.y-360,.51);
      image.crop={l,r,t,b};
    }
  }
  return [image,shape(0,0,1280,720,'slide-bg',{shape:'custom',path,shadow:{color:ink,blur:18,opacity:.46,distance:2}})];
}
function navigation(b,accent,dark,expanded){
  const elements=[wash(dark?ink:light,180,.86)];
  const start=360-(b.tabs.length-1)*51;
  for(const [i,label] of b.tabs.entries()){
    const active=i+1===b.active,x=expanded?60:active?144:0,y=start+i*102;
    const color=active||dark?light:ink;
    elements.push(shape(x,y-36,expanded?(active?346:242):312,72,active?accent:dark?ink:light,
      {shape:'roundRect',radius:36,opacity:active?.98:.81,morph:'rail'+i}),
      txt(label,x+(expanded?79:80),y-22,146,44,23,color,'caption',{bold:true,morph:'section'+i}),
      txt(String(i+1).padStart(2,'0'),x+(expanded?8:230),y-25,65,50,32,color,'numeral',{align:'center',morph:'index'+i}));
  }
  if(expanded)elements.push(shape(39,start+(b.active-1)*102-30,4,60,accent,{morph:'expandRail'}));
  else elements.push(shape(0,0,204,720,'slide-bg',{morph:'drawer',shadow:{blur:18,distance:6,angle:0,color:ink,opacity:.5}}));
  return elements;
}

// Native editable markers travel between chapters. The motion recipe
// controls the main image independently of this navigation layer.
function progressTrack(b,accent,dark){
  const pitch=1100/b.tabs.length, y=602;
  const inkColor=dark?light:ink, paper=dark?ink:light;
  const at=i=>90+pitch*(i+.5);
  const parts=[shape(0,0,1280,720,{type:'linear',angle:90,stops:[
    {pos:0,color:paper,opacity:0},{pos:.70,color:paper,opacity:0},
    {pos:.84,color:paper,opacity:.81},{pos:1,color:paper,opacity:.85}
  ]},{layer:'background'}),shape(at(0),y,1100-pitch,2,inkColor,{opacity:.42,morph:'track'})];
  b.tabs.forEach((label,i)=>{
    const x=at(i), active=i===b.active-1;
    parts.push(shape(x-5,y-4,10,10,inkColor,{shape:'ellipse',morph:'checkpoint'+i}),
      txt(label,x-pitch/2,y+18,pitch,46,active?26:21,active?accent:inkColor,'caption',
        {align:'center',bold:active,morph:'section'+i}));
  });
  parts.push(shape(at(b.active-1)-12,y-11,24,24,accent,
    {shape:'ellipse',lineColor:paper,lineWidth:3,layer:'emphasis',morph:'progressHead'}));
  return parts;
}
// Keep the anchors where the image was inspected. Resolve collisions by
// relocating the entire title block, never by moving a pin off the subject.
function placeHeading(copy){
  const labels=copy.filter(e=>e.role?.startsWith('callout_'));
  const text=copy.filter(e=>!labels.includes(e));
  const h=Math.max(...text.map(e=>e.y+e.h))-text[0].y;
  const sourceTop=text[0].y;
  for(const y of [48,672-h]){
    const blocked=labels.filter(e=>e.y<y+h+10 && e.y+e.h>y-10);
    let left=60;
    const intervals=[];
    for(const e of blocked.sort((a,b)=>a.x-b.x)){
      intervals.push([left,e.x-24]);
      left=Math.max(left,e.x+e.w+24);
    }
    intervals.push([left,1220]);
    for(const [x,right] of intervals.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))){
      const width=right-x;
      if(width<300 || text.some(e=>e.text.split('\n').some(s=>approx(s,e.fontSize)+(e.letterSpacing||0)*s.length>width*.96)))continue;
      for(const e of text){
        e.x=x;e.w=width;e.y+=y-sourceTop;
        if(x>300)e.align='right';
      }
      return;
    }
  }
  invalid('标题与标注位置冲突，请缩短标题或调整引线终点。','LABEL_COLLISION');
}
// One quadratic describes the visible rail and the moving particles.
// It is symmetrical, so the middle marker is exactly halfway in arc length.
function roadmap(steps,accent,still,band,textColor){
  const result=[], duration=4080, left=175, span=930, rise=42;
  const floor=band ? Math.min(447,Math.max(396,band[1]+24)) : 398;
  const y=x=>floor+rise*((x-640)/(span/2))**2;
  const startY=y(left);
  const track=`M 0 0 Q ${span/2} ${-2*rise} ${span} 0`;
  const luminous={type:'linear',angle:0,stops:[
    {pos:0,color:accent,opacity:0},{pos:.15,color:accent,opacity:.83},
    {pos:.48,color:'FFFFFF',opacity:.98},{pos:.84,color:accent,opacity:.86},
    {pos:1,color:accent,opacity:0}
  ]};
  const height=2*(y(0)-floor);
  // Taper both ends into the image, with a very fine illuminated centre.
  const ribbon=thickness=>shape(0,floor-height/2,1280,height,luminous,{
    shape:'custom',layer:'foreground',
    path:`M 0 1000 Q 500 0 1000 1000 Q 500 ${2000*thickness/height} 0 1000 Z`,
  });
  result.push(ribbon(1.9));
  for(const x of [left,left+span/2,left+span]){
    const yy=y(x);
    result.push(shape(x-1,yy+8,2,40,{type:'linear',angle:90,stops:[
      {pos:0,color:accent,opacity:.7},{pos:1,color:accent,opacity:0}
    ]},{layer:'foreground'}));
  }
  if(!still)for(let j=0;j<20;j++){
    const size=j===0?8:Math.max(1,5-j*.19);
    result.push(shape(left-size/2,startY-size/2,size,size,j===0?'FFFFFF':accent,{
      shape:'ellipse',opacity:1-j*.049,layer:'emphasis',
      motion:motion('move',16*j,duration,{path:track,ease:'linear'}),
      ...(j?{}:{shadow:{blur:11,color:accent,angle:90,distance:0,opacity:1}})
    }));
  }
  for(const [i,{label,detail}] of steps.entries()){
    const x=left+i*span/2,yy=y(x),delay=duration*i/2;
    const marker={layer:'emphasis',motion:motion('zoom',delay,450)};
    result.push(...(!still?[shape(x-13,yy-13,26,26,'none',{...marker,shape:'ellipse',lineWidth:1.2,lineColor:accent,opacity:.83})]:[]),
      shape(x-4,yy-4,8,8,'FFFFFF',{...marker,shape:'ellipse',shadow:{color:accent,distance:0,angle:0,blur:9,opacity:1}}),
      txt(label,x-167,yy+45,334,52,fit(label,null,334,34,21,3),accent,'caption',
        {align:'center',letterSpacing:3,bold:true,motion:lift(delay)}),
      txt(detail,x-166,yy+105,332,72,21,textColor,'body',{align:'center',valign:'top',lineHeight:1.28,motion:fade(delay+185)}));
  }
  return result;
}

// The plan is resolved on the server, never inferred from the chosen font.
// An explicit user selection wins. Fail before a single stage is written
// if the agent must use a different composer or prepare a new plan.
function selectRecipe(deck,b,plan,organic,suggestion){
  const planned=plan?.recipes.map(r=>r.id);
  if(plan && b.static && !plan.static)
    invalid('当前计划需要动画，不能将页面改成静态。','STATIC_NOT_REQUESTED');
  if(b.static || b.purpose==='parts')return neutral;
  const chosen=deck.theme.motion_recipe;
  const options=b.purpose==='sequence'?[pan,glass,drawer,expand]:b.purpose==='timeline'?[trail]:
    b.purpose==='cover' ? (organic?[pan,glass]:[glass,pan]) : [pan];
  if(chosen && (!options.includes(chosen)||b.recipe_id && b.recipe_id!==chosen))
    invalid('请保留当前指定动画 '+chosen+'，读取原配方并根据该页内容自行编排。','MOTION_RECIPE_CHANGED');
  const recommended=options.includes(suggestion) && (!planned||planned.includes(suggestion)) ? suggestion : null;
  const selected=chosen||b.recipe_id||recommended||options.find(id=>!planned||planned.includes(id));
  if(!options.includes(selected)||planned && !planned.includes(selected))
    invalid('本页可用配方为 '+options.join('、')+'。请按当前计划手工编排，或将匹配的配方加入计划后重新构图。','RECIPE_NOT_IN_PLAN');
  return selected;
}

export function composeVisual(deck,input,assets,plan=null,reference=null,instruction=''){
  const b=visualInput(input),id=b.slide_id;
  const chosen=reference?.recipe_id;
  if(chosen && chosen!==b.recipe_id && b.recipe_id)
    invalid('请按本次参考使用 '+chosen+'，或使用原生对象手工编排。','RECIPE_NOT_IN_PLAN');
  if(plan?.static)b.static=true;
  if(deck.slides.some(s=>s.id===id))invalid('请使用新的页面 ID。');
  const previous=deck.slides.at(-1),sequence=b.purpose==='sequence';
  const direction=instruction || (!plan?.job_id && plan?.intent) || '';
  const existing=previous && plan?.task!=='new_deck';
  const paletteMode=requestedPalette(direction) || (existing && !previous.elements.some(e=>e.morph==='progressHead')?'preserve':'light');
  const eligible=reference?assets.filter(a=>a.width>=1280 && a.height>=720):assets;
  const pick=choose(eligible,b,deck,paletteMode==='light'),src=pick.asset.src;
  const previousNav=sequence && previous?.elements.find(e=>['drawer','expandRail','progressHead'].includes(e.morph));
  const continuing=!!previousNav;
  const lastLabel=previousNav && previous.elements.find(e=>e.morph==='section'+(b.active-1));
  const lastRail=previousNav && previous.elements.find(e=>e.morph==='rail'+(b.active-1));
  if(continuing && (b.tabs.some((t,i)=>!previous.elements.some(e=>e.morph==='section'+i&&e.text===t)) ||
      previous.elements.filter(e=>/^section\d+$/.test(e.morph)).length!==b.tabs.length ||
      (previousNav.morph==='drawer'?lastRail?.x>0:previousNav.morph==='expandRail'?lastRail?.w>300:lastLabel?.bold) ||
      previous.background?.image===src))
    invalid('连续章节须保持相同栏目，切换当前项并更新主图。');
  const isCover=b.purpose==='cover',timeline=b.purpose==='timeline',parts=b.purpose==='parts';
  const inherited=TYPE_PRESETS.find(p=>colors[p.id] && p.type.heading.face===deck.theme.type?.heading?.face);
  const auto=resourceChoice(deck,{...reference,title:b.title,purpose:b.purpose,copy:b.body||reference?.copy, instruction:direction});
  if(auto.static && !plan)b.static=true;
  const style=inherited?.id||b.style||auto.style,preset=TYPE_PRESETS.find(p=>p.id===style);
  const useAuto=!b.style || (auto.category!=='通用演示' && auto.style===b.style);
  const type={...preset.type,...deck.theme.type};
  if(useAuto)for(const role of ['heading','body','caption','numeral']){
    if(!deck.theme.type?.[role])type[role]={face:auto[role==='caption'?'body':role],weight:400};
  }
  const darkBackdrop=paletteMode==='dark' || paletteMode==='preserve' && pick.lightText;
  const artStyle=(isCover||timeline&&b.title_art)&&shortChinese(b.title)&&!deck.theme.type?.heading?.face?
    (b.title_art||((style==='ink'||style==='folio')?(darkBackdrop?'gold':'ink'):style==='launch'&&darkBackdrop?'snow':'plain')):'plain';
  const lettering=artStyle!=='plain';
  const titleWidth=lettering?(timeline?642:Math.min(1130,Math.max(735,b.title.length*188))):0;
  const titleHeight=timeline?150:artStyle==='horizon'?195:248;
  const treatment=lettering?coverProperties(artStyle,b.title,titleWidth,titleHeight):null;
  if(treatment){
    if(useAuto && !b.title_art)treatment.fontFace=type.heading.face;
    type.heading={face:treatment.fontFace,weight:400};
  }
  const [accent,tint]=colors[style],dark=lettering?artStyle!=='ink':darkBackdrop;
  const color=dark?light:ink,highlight=dark?tint:accent;
  const palette=Object.fromEntries([ink,light,accent,tint].map(c=>['photo'+c,c]));
  if(lettering)palette.titleInk=treatment.color;
  if(!previous && paletteMode!=='preserve' && deck.theme.colors.background==='FFFFFF')
    Object.assign(palette,paletteMode==='dark'
      ? {background:ink,bg:ink,text:light,ink:light,accent:tint,accentInk:tint,onAccent:ink,muted:'C5CBD1',surface:'292C33',scrim:ink}
      : {background:style==='industrial'?'F2F7FA':'FFFCF5',text:ink,ink,accent,accentInk:accent,onAccent:light,muted:'515C65',surface:'FFFFFF'});
  if(palette.background)palette.bg=palette.background;
  const theme={...deck.theme,type,colors:{...deck.theme.colors,...palette}};
  const organic=style==='ink'||style==='folio';
  const recipe=selectRecipe(chosen?{theme:{motion_recipe:chosen}}:deck,b,plan,organic,useAuto||sequence?auto.recipe_id:null);
  const tabs=sequence && (recipe===drawer || recipe===expand);
  const horizontal=sequence && !tabs;
  const art=[],copy=[];
  const right=artStyle!=='horizon' && pick.x>.6;
  const center=artStyle==='horizon'||(!tabs&&!timeline&&!parts && pick.x===.5);
  const photoAngle=center?90:right?180:0;
  const x=tabs?506:right?574:70;
  const width=tabs?702:center?1140:636;
  const align=right?'right':center?'center':'left';
  const textAlign=timeline && b.focus?.x<520?'right':tabs||timeline||parts?'left':align;
  const start=timeline&&lettering&&textAlign==='right'?568:timeline||parts?70:lettering?(right?1210-titleWidth:center?(1280-titleWidth)/2:70):x;
  const span=timeline&&lettering?titleWidth:timeline||parts?1126:lettering?titleWidth:width;
  const metric=b.purpose==='metric', hue=dark?ink:'FFFAF2';
  const protectedBand=timeline && (b.focus?[b.focus.y-75,b.focus.y+158]:pick.asset.light_band);
  if(tabs)art.push(...navigation(b,accent,dark,recipe===expand));
  else{
    if(!b.static && recipe===glass)art.push(...glassOpening());
    if(!b.static && recipe===pan)art.push(...windowPan(pick,right,b.focus,organic));
    if(parts||timeline){
      if(timeline){
        art.push(shape(0,0,1280,720,{type:'linear',angle:90,stops:[
          {color:hue,pos:0,opacity:dark&&pick.asset.dark_field?.04:.68},
          {color:hue,pos:.51,opacity:0},{color:hue,pos:.65,opacity:.2},
          {color:hue,pos:.76,opacity:.76},{color:hue,pos:1,opacity:.80}
        ]},{layer:'background'}));
      }
      else art.push(wash(hue,0,.70),wash(hue,180,.70));
    }else{
      art.push(wash(hue,photoAngle,!dark&&pick.lightText?.86:.72));
      if(center && !horizontal)art.push(wash(hue,270,.35));
    }
  }
  if(horizontal)art.push(...progressTrack(b,highlight,dark));
  const upper=pick.y<.4;
  let y=parts||timeline?55:tabs?182:horizontal?(upper?90:174):metric?125:upper?88:center?197:338;
  if(lettering)y=timeline?(b.body?48:98):artStyle==='horizon'?72:Math.min(y,210);
  const delay=isCover?860:120;
  if(b.kicker){
    const size=fit(b.kicker,type.caption.face,span,18,15,2);
    copy.push(txt(b.kicker,start,y,span,34,size,highlight,'caption',{align:textAlign,letterSpacing:2,bold:true,motion:fade(80)}));
    y+=54;
  }
  const title=lettering?{...treatment,x:start,y,w:span,h:titleHeight,align:textAlign,layer:'subject',motion:fade(delay,730)}:header(b.title,start,y,span,isCover?108:metric?49:parts||timeline?56:68,color,type,{
    align:textAlign,letterSpacing:isCover?4:1,motion:isCover?fade(delay):lift(delay),
  });
  copy.push(title);
  y+=title.h+23;
  if(metric){
    // Keep units after the value on either side of the image. A right-aligned
    // composition moves the entire pair, without reversing reading order.
    const unitSize=b.unit?fit(b.unit,type.body.face,174,35,17):0;
    const unitWidth=b.unit?Math.ceil(approx(b.unit,unitSize))+14:0;
    const w=width-unitWidth-(b.unit?18:0);
    const size=fit(b.value,type.numeral.face,w,156,52);
    const valueWidth=Math.min(w,Math.ceil((displayWidth(b.value,type.numeral.face,size)??approx(b.value,size))*1.08+12));
    const pairWidth=valueWidth+(b.unit?18+unitWidth:0);
    const at=x+Math.round((width-pairWidth)*(right?1:center?.5:0));
    copy.push(txt(b.value,at,y,valueWidth,192,size,highlight,'numeral',{motion:wipe(375),layer:'emphasis'}));
    if(b.unit)copy.push(txt(b.unit,at+valueWidth+18,y+48+size*.30,unitWidth,65,unitSize,color,'caption',{motion:fade(880),bold:true}));
    y+=204;
  }
  if(!parts && !timeline && artStyle!=='horizon'){
    const left=align==='right'&&!tabs?start+span-86:align==='center'&&!tabs?597:start;
    copy.push(straightLine(left,y,left+86,y,highlight,3.5));
    copy.at(-1).motion=wipe(delay+190);
    y+=23;
  }
  if(b.body){
    const available=Math.min((horizontal?565:660)-y,parts?182-y:timeline?330-y:178);
    const px=fit(b.body,type.body.face,span,26,20);
    const h=Math.ceil(px*1.4*b.body.split('\n').length)+5;
    if(h>available)invalid('当前图文组合放不下说明，请压缩文字或拆页。','COPY_TOO_LONG');
    copy.push(txt(b.body,start,y,span,h,px,color,'body',{align:textAlign,lineHeight:1.34,motion:fade(delay+475)}));
  }
  if(timeline)copy.push(...roadmap(b.steps,highlight,b.static,protectedBand,color));
  if(parts)for(const [i,p] of b.parts.entries()){
    const at=350+i*410;
    for(const e of leaderParts({...p,ax:p.x,ay:p.y,bx:p.end_x,by:p.end_y,numbered:true,color:accent,light:dark,size:26},i)){
      delete e.fontFace;
      if(e.type==='line'){e.color=highlight;e.width=2.1;}
      if(e.text){
        e.textRole=e.role==='callout_pin'?'numeral':'caption';
        e.color=e.role==='callout_pin'?light:color;
      }
      e.motion=e.type==='line'?motion(p.x<p.end_x?'wipe-right':'wipe-left',at,440):fade(at+(e.role==='callout_pin'?0:300));
      copy.push(e);
    }
  }
  if(parts){
    placeHeading(copy);
    const upper=title.y<360;
    art.push(shape(0,0,1280,720,{type:'linear',angle:upper?90:270,stops:[
      {color:hue,pos:0,opacity:.65},{color:hue,pos:.36,opacity:0},
    ]},{layer:'background'}));
  }
  if(copy.some(e=>e.y<0||e.y+e.h>710||e.x<0||e.x+e.w>1280))
    invalid('图文超出安全区域，请缩短说明或调整引线终点。','COPY_TOO_LONG');
  const create={op:'add_slide',slide_id:id,title:b.title,background:{image:src},
    ...(!b.static&&previous?{transition:continuing?{kind:'morph',duration:1120}:{kind:'fade',duration:590}}:{})};
  let seq=0;
  const add=element=>{
    // No deck-wide theme changes when adding to an existing presentation.
    const role=element.textRole;
    if(previous && role && !element.fontFace && !deck.theme.type?.[role]){
      element.fontFace=type[role].face;
      if(!element.bold)element.fontWeight=type[role].weight;
    }
    element.id=id+'_v'+(++seq);
    if(b.static)delete element.motion;
    if(element.motion)element.motion.order=element.motion.delay*1000+seq;
    return {op:'add_element',slide_id:id,element};
  };
  const stages=[];
  if(!previous)
    stages.push({stage:'字体与色彩',ops:[{op:'set_deck',props:{theme:{type,colors:theme.colors,
      ...(!deck.theme.type?{fontFace:type.body.face}:{})}}}]});
  stages.push({stage:'主图与构图',ops:[create,...art.map(add)]},{stage:'正文与动画',ops:copy.map(add)});
  const result=applyBatch(deck,{actor:{kind:'agent',id:'composer'},ops:stages.flatMap(s=>s.ops)}).deck;
  const slide=result.slides.at(-1);
  const issues=[...copyIssues({slides:[slide]}),...compositionIssues({theme:result.theme,slides:result.slides.slice(-2)},undefined,{palette:()=>paletteMode}).filter(i=>i.slide_id===id)];
  if(issues.length)throw new RuntimeError('QUALITY_GATE',issues[0].message,{issues});
  const warnings=validateDeck({theme:result.theme,slides:[slide]}).issues.filter(i=>['TEXT_OVERFLOW','TEXT_OVERLAP','OUT_OF_BOUNDS'].includes(i.code));
  if(parts && warnings.some(i=>i.code==='TEXT_OVERLAP'))
    invalid('标注互相遮挡，请把引线终点分散到不同的空白处。','LABEL_COLLISION');
  return {revision:deck.revision,slide_id:id,src,recipe,placement:{side:title.align,top:title.y,heading:type.heading.face,
    text_zone:pick.zone,used_recently:pick.used,detail_crop:art.some(e=>!!e.crop)},stages,warnings};
}
