// Motion is opt-in. Each timeline uses the live component geometry, including
// a replacement illustration, frame, recolouring or an edited line of text.
const cue=(effect,delay,duration=720,opts={})=>({effect,trigger:'with',fromStart:true,delay:Math.round(delay),duration,...opts});
const glide=(direction,distance,t,ms=900)=>cue('drift',t,ms,{direction,distance,ease:'decel'});
const wipe=(side,t,ms=820)=>cue('wipe-'+side,t,ms);
const paired=new Set(['reverse','pairs','slide-side','twoscreens','day-night','double-take','double-ring','poster-two','window-pair','forked','quadrant','echo','phone-report']);
const trail=new Set(['angles','film','index','index-row','spine','formula','pin-route','film-rise','chain','flow','triple','last-stop','visit']);
const numbers=new Set(['score','columns','concentric','tight-charts','plot-half','plate-rise','tally','compare-lens','up','side-scale','numbers','darkmap','watch']);
const wall=new Set(['stage','exhibit','file','sheet-slope','case-fold','tower','print','pinwall','seal','tilted','poster']);
export function choreography(kind){
 const k=kind.slice(4);
 if(k.startsWith('landscape-'))return k.slice(10);
 if(paired.has(k))return 'paired';
 if(trail.has(k))return 'trail';
 if(numbers.has(k))return 'measure';
 if(wall.has(k))return 'wall';
 if(['compare','rising','slip-stack','seal-step','fold','ring','archive','competition-prologue'].includes(k))return k;
 return 'focus';
}
const names={flower:'花窗破框',long:'横窗开卷',split:'云肩分题',stage:'立景展笺',mask:'字里生山',sun:'日轮归鸟',
 paired:'两翼对读',trail:'沿线递进',measure:'先尺后数',wall:'展台托举',focus:'主体与旁证',compare:'扇区联动地图',
 rising:'循坡登高','slip-stack':'相纸分展','seal-step':'印落菱台',fold:'书脊对开',ring:'环环接力',archive:'画册索引','competition-prologue':'开窗落款'};
export const movementName=kind=>names[choreography(kind)];

function landscape(profile,el,i,part,frame){
 const role=el.role, cx=el.x+el.w/2;
 if(part==='window-note'){
   if(role==='rule')return wipe(cx<frame?'left':'right',1920,570);
   if(role==='backing')return cue('fade',1650,1000);
   return glide('up',20,1830+Math.max(0,i-2)*210,780);
 }
 if(role==='branch')return glide('down-right',132,410,1250);
 if(role==='subject'&&profile==='split')return wipe('up',1050,900);
 if(role==='subject')return glide('up',56,870,1100);
 if(role==='window'||role==='rim'){
   if(profile==='flower')return cue('settle',role==='rim'?140:0,1250);
   return wipe(profile==='long'?'right':'down',role==='rim'?90:0,profile==='split'?960:1270);
 }
 if(role.startsWith('glyph')){
   const n=+role.slice(-1);
   return profile==='long'?wipe('down',650+[0,2,1,3][n]*270,810):glide(n%2?'left':'right',39,680+n*255,840);
 }
 if(role==='left'||role==='right')return glide(role==='left'?'right':'left',170,1020,1310);
 if(role==='distance')return cue('fade',0,1040);
 if(role==='plane'||role==='edge')return wipe('up',360,1000);
 if(role.startsWith('verse'))return wipe('down',1530+([2,1,0,0,1,2][+role.slice(-1)])*310,1070);
 if(role==='heading')return wipe('right',415,1150);
 if(role==='lettering')return wipe(profile==='sun'?'up':'right',290,1670);
 if(role==='shore')return glide('up',86,510,1380);
 if(role==='sky')return;
 if(role==='sun')return glide('down',140,0,1900);
 if(role==='flight')return [cue('fade',940+i*115),cue('move',930+i*115,2170,{ease:'smooth',path:'M0 0 C20 -16 38 -22 73 -31'})];
 return cue('fade',role==='rule'?270:1090,970);
}

// For dense assemblies the largest movement is the group itself. In particular,
// one certificate with dozens of editable lines must never disintegrate mid-flight.
export function conduct(kind,spec,els){
 const style=choreography(kind);
 if(style==='competition-prologue')return els; // The prologue already choreographs its parts.
 const groups=new Map();
 for(const e of els){
   if(!groups.has(e.group))groups.set(e.group,[]);
   groups.get(e.group).push(e);
 }
 const box=els.reduce((b,e)=>[Math.min(b[0],e.x),Math.max(b[1],e.x+e.w),Math.min(b[2],e.y),Math.max(b[3],e.y+e.h)],[Infinity,-Infinity,Infinity,-Infinity]);
 const middle=(box[0]+box[1])/2;
 for(const [j,group] of [...groups.values()].entries()){
   const part=spec.items[j][0].slice(5);
   const xs=group.map(e=>e.x),xe=group.map(e=>e.x+e.w);
   const cx=(Math.min(...xs)+Math.max(...xe))/2;
   const y=Math.min(...group.map(e=>e.y));
   const rel=(cx-box[0])/(box[1]-box[0]), vert=(y-box[2])/(box[3]-box[2]);
   const outward=cx<middle?'left':'right',inward=cx<middle?'right':'left';
   const delay=420+rel*1590, d=Math.abs(rel-.5);
   const block=motion=>{
     if(group.length===1){group[0].motion=motion;return;}
     // Native wipe/zoom on a group has one shared clipping or scaling origin.
     // Sequence individual clips along the same edge for reversible import.
     if(motion.effect.startsWith('wipe-')){
       const xAxis=/left|right/.test(motion.effect),reverse=/left|up/.test(motion.effect);
       const a=xAxis?'x':'y',b=xAxis?'w':'h',start=Math.min(...group.map(e=>e[a]));
       const span=Math.max(1,...group.map(e=>e[a]+e[b]-start));
       for(const e of group){
         const duration=Math.max(140,Math.round(motion.duration*e[b]/span));
         const pos=reverse?span-(e[a]-start+e[b]):e[a]-start;
         const offset=Math.max(0,Math.min(motion.duration-duration,Math.round(motion.duration*pos/span)));
         e.motion={...motion,delay:motion.delay+offset,duration};
       }
     }else if(motion.effect==='settle')group.forEach(e=>{e.motion={...motion};});
     else group[0].motion={...motion,wholeGroup:true};
   };
   if(spec.series){
     group.forEach((e,i)=>{const m=landscape(style,e,i,part,cx);if(m)e.motion=m;});
     continue;
   }
   if(['case-title','prefix','line-title','ribbon'].includes(part)){block(wipe('right',0,900));continue;}
   if(part==='case-close'){block(glide('up',20,2540,780));continue;}
   if(part==='triad'){block(cue('settle',620,680));continue;}
   const photo=group.some(e=>e.type==='image');
   switch(style){
    case 'ring':{
     const t=380+Math.floor((j-2)/3)*438;
     group.forEach(e=>{e.motion=e.role==='photo'?cue('zoom',t+220,720):e.role==='contour'?wipe('right',t,610):glide('up',24,t+340,590);});
     break;
    }
    case 'fold':
     if(part==='spread'){
       group.forEach(e=>{e.motion=wipe(e.x+e.w/2<cx?'left':'right',e.type==='image'?430:160,1180);});
     }else block(glide('right',34,1300+(j-2)*390,670));
     break;
    case 'slip-stack':
     block(part==='postcard'?(d<.08?cue('settle',260,840):glide(outward,Math.max(8,Math.round(d*1060)),530+d*1180,1270)):wipe('right',2120));
     break;
    case 'seal-step':{
     const t=335+Math.floor((j-1)/4)*590;
     block(part==='pin'?cue('settle',t+260,540):part==='diamond'?glide('down',24,t,520):photo?wipe('down',t+625,945):cue('fade',t+390,650));break;
    }
    case 'rising':block(photo?glide('up-right',46,delay,890):wipe('up',delay+350,790));break;
    case 'compare':
     if(part==='pie')group.forEach(e=>{e.motion=e.role==='slice'||e.role==='wall'?wipe('right',370,920):cue('fade',1240,620);});
     else if(part==='regions')group.forEach(e=>{e.motion=e.role==='region'?cue('fade',1370+Math.max(0,e.x-cx+300)*1.6,500):wipe('down',2040,800);});
     else block(part==='lastword'?glide('up',25,j===3?1260:2490,610):cue('fade',0,480));break;
    case 'archive':block(j===1?wipe('up',200,1070):photo?cue('settle',760+Math.floor((j-2)/2)*510,675):glide('right',52,1000+Math.floor((j-2)/2)*510,725));break;
    case 'paired':block(photo?wipe(outward,350+vert*520,1180):glide(inward,45,1100+vert*820,900));break;
    case 'measure':block(/column|chart|bar|ring|value|scale|meter/.test(part)?wipe('up',410+rel*660,1190):glide('up',28,730+vert*930,780));break;
    case 'trail':block(part==='arrow'||part==='node'?wipe('right',delay,570):photo?glide('up',50,delay,840):wipe('right',delay+vert*520,790));break;
    case 'wall':block(/stage|wings|shade|panel|base|platform/.test(part)?wipe('right',0,750):glide('up',52,480+d*1720+vert*385,960));break;
    default:block(photo?cue('settle',210+d*1830,1120):glide(inward,38,795+d*1780+vert*470,780));
   }
 }
 return els;
}
