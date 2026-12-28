import {conduct} from './choreography.js';
import {landscapeSets,studies} from './landscape.js';
import {competitionSet} from './competition.js';
import {reviewCases} from './review-cases.js';
import {casebook} from './casebook.js';
import {buildPart,parts} from './kit.js';
import {pen,place,partScale,gradient as g,paint as c,cyan,white,navy,glow,ink,fit} from './draw.js';

const layouts={};
function set(key,name,source,bg,usage,items,light=false){
 const kind='mix-'+key;
 return layouts[kind]={kind,name,source,bg,light,usage,items,w:1280,h:720,family:'组合技法'};
}
const item=(k,x,y,w,title,opts)=>['part-'+k,{x,y,w,...(title?{title}:{}),...opts}];
set('stage','双翼陈列与弧面倒影','053.05','08276A','先放两组透明衬板，再铺浅弧台面。侧列前缘逐级降低，倒影沿纸底延伸，中央两张平放。最后用上下两行说明锁住视线。',[
 item('ribbon',0,48,1280,'巡回展开放',{value:' 12 ',unit:'个时段，入选',keyword:' 3 '}),
 item('wings',100,206,1080),item('stage',0,502,1280),
 item('certificate',31,138,1218),
 item('shade',0,602,1280),item('check',184,637,394,'现场登记',{prefix:'完成'}),item('check',727,637,394,'资料校核',{prefix:'完成'})
]);
set('compare','上方结论与饼图地图对读','087.02','F9FDFF','上方先交代整体数量，下面共用一个底板。左侧看三组占比，右侧看分区和五档图例。两个醒目的尾字分别提炼数量与范围。',[
 item('band',0,174,1280),
 item('prefix',57,31,593,'展览预约分布',{value:'08',ink:'08649B',accent:'009CD8'}),
 item('triad',877,42,326,null,{value:'100',unit:' 人预约',ink:'1F4B5A',accent:'0B70A9'}),
 item('lastword',88,214,484,'晨间预约人数',{keyword:'多'}),
 item('lastword',687,214,455,'活动区域覆盖',{keyword:'广'}),
 item('pie',67,283,472),item('regions',661,267,567,'开放场次')
],true);
set('exhibit','四角定位的图文展列','042.03','162B37','每件材料先定一圈短角标，再把文件缩进角标内。下方留一小段空白后再承托名称，让多栏共用基线。',[
 item('line-title',69,20,436,'四组观察档案'),
 ...['月面','晨光','云影','日落'].flatMap((title,i)=>[
  item('crop',67+295*i,146,251),
  item('vellum',93+295*i,158,198,title+'录'),
  item('tray',60+295*i,481,266,title+'观察组')
 ]),
 item('case-close',70,608,1140,'按观察时段归档，照片与手记使用同一个组号。')
]);
const helpers=casebook(set,item);
reviewCases(helpers);
landscapeSets(set,item);
competitionSet(set,item);
// Keep the reviewed studies at the start independent of module load order.
const featured=['competition-prologue',...studies.map(([id])=>'landscape-'+id),'chain','stage','compare','ring','index-row','angles','seal-step','film','fold','print','columns','pairs','file','verify','index','exhibit','seal','score','gather'].map(key=>'mix-'+key);
export const sets=Object.freeze(Object.fromEntries([...new Set([...featured,...Object.keys(layouts)])].map(key=>[key,layouts[key]])));
export function assemble(kind,group,data={}){
 const spec=sets[kind];
 if(typeof group!=='string'||!Object.hasOwn(sets,kind)||!/^[A-Za-z][A-Za-z0-9_-]{0,28}$/.test(group))throw Error('组合名称或编号无效。');
 if(!data||typeof data!=='object'||data.items!=null&&!Array.isArray(data.items))throw Error('组合参数应为 items 数组。');
 const scale=partScale(data,1280,720);
 if(!Number.isFinite(scale)||scale<.36||scale>1)throw Error('整组宽度应为 461 至 1280 像素。');
 const all=[],members=[];
 for(const [i,[k,defaults]]of spec.items.entries()){
   const local=data.items?.[i]||{};
   const id=group+'g'+i;
   const opt={...defaults,...local};
   const custom=['accent','ink','accentInk','accent2','onAccent','bg','surface','muted'];
   for(const key of custom)if(data[key]!=null && local[key]==null)opt[key]=data[key];
   if(spec.competition){
     for(const key of ['landscape','inscription','title','line','keyword','labels','animate','window'])
       if(data[key]!=null && local[key]==null)opt[key]=data[key];
   }
   if(spec.series){
     if(data.title!=null && spec.heading && defaults.title===spec.heading)opt.title=data.title;
     if(data.value!=null && defaults.value===spec.word && spec.word)opt.value=data.value;
     for(const key of ['subject','landscape','foreground'])if(data[key]&&!opt[key])opt[key]=data[key];
     if(data.compare===true){
       opt.compare=true;
       if(kind==='mix-landscape-long'&&k==='part-brush-block')Object.assign(opt,{x:732,y:40,w:484});
       if(kind==='mix-landscape-long'&&k==='part-window-note')Object.assign(opt,{x:680,y:490});
     }
   }
   const x=(data.x??0)+opt.x*scale,y=(data.y??0)+opt.y*scale;
   const els=buildPart(k,id,{...opt,x,y,w:opt.w*scale},!custom.some(key=>data[key]!=null||local[key]!=null));
   all.push(...els);if(parts[k])members.push({kind:k,group:id});
 }
 if(data.animate===true)conduct(kind,spec,all);
 return {elements:all,members};
}
export function backdrop(bg,tech=false){
 const p=pen();
 const dark=ink(bg)===white;
 if(!dark)p.rect(0,0,1280,720,g(105,'FFFFFF',bg));
 else if(tech){
  p.rect(0,0,1280,720,g(102,'041532','06254B','001638'));
  p.halo(21,563,1208,154,'146BB5',.18);
  for(let i=0;i<17;i++)p.shape(0,0,1280,720,'M500 488 L'+(i*95-259)+' 1000','none',{lineColor:'103453',opacity:.19,lineWidth:1});
  for(let i=0;i<9;i++)p.rect(0,256+i*i*7,1280,1,'2192D4',{opacity:.13});
  for(let i=0;i<8;i++)p.shape(0,165+i*19,1279,223,'M0 770 Q432 740 1000 76','none',{lineColor:'0A365A',lineWidth:i%3===0?1.7:1,opacity:.13});
 }else p.rect(0,0,1280,720,g(100,bg,bg==='08276A'?'0E2557':'071935'));
 return place(p.els,'underlay',0,0);
}
export function exhibit(spec,opts={}){
 const base=spec.series||spec.competition?[]:backdrop(spec.bg,['063.02','007.15'].includes(spec.source));
 let content;
 if(spec.items)content=assemble(spec.kind,'show',opts).elements;
 else {
  const k=Math.min(4,1056/spec.w,552/spec.h);
  content=buildPart(spec.kind,'one',{...opts,w:k*spec.w});
 }
 return {id:'stage',background:spec.bg,elements:[...base,...content]};
}
