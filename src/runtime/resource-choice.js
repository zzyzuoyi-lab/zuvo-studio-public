// Match installed typefaces and study IDs locally. Never enumerate
// private font directories or include example deck content in the suggestion.
import {bundledFaces} from '../../studio/typefaces/catalog.js';
import {displayWidth} from '../export/display-type.js';
import {requestsStatic} from './creative.js';

const stock=new Map(bundledFaces.map(f=>[f.face,f]));
const pan='motion.cutout-window-pan', glass='motion.parallax-glass-split';
const timeline='motion.dot-trail-path-timeline', tabs='transition.pull-tab-nav';
const standard='Chocolate Classical Sans', book='LXGW WenKai Lite';
const themes=[
  [/非遗|非遺|文化|傳承|传承|國畫|古典|藝術|古建|戏曲|匠心|陶瓷|文物|国风|浮世绘|历史|艺术展|heritage|craft|museum/i,
    '文化与展览','ink',['Ma Shan Zheng','UoqMunThenKhung',book],book,'DM Serif Display',pan,'t011-ridge'],
  [/教育|儿童|兒童|少年|校園|校园|研学|绘本|动物|亲子|课堂|科普|school|children|learning/i,
    '教育与科普','launch',['LXGW Marker Gothic','Huninn','ZCOOL KuaiLe'],standard,'Space Mono',pan,'t011'],
  [/户外|跑步|赛事|运动|健身|极速|马拉松|体育|骑行|sport|race|fitness/i,
    '运动与赛事','launch',['Smiley Sans Oblique','LXGW Marker Gothic'],standard,'Anton',glass,'t006'],
  [/航天|工业|航运|制造|设备|机械|机械臂|动力|电源|芯片|工程|储能|硬件|机器人|chip|robot|power|machin|industrial/i,
    '工业与工程','industrial',['WDXL Lubrifont SC','Smiley Sans Oblique'],standard,'Black Ops One',glass,'t006'],
  [/医疗|健康|生物|医院|医药|药物|生命|康复|护理|medical|health|biotech/i,
    '医疗与健康','editorial',['Chocolate Classical Sans','Huninn'],standard,'Space Mono',pan,'t011'],
  [/海洋|大海|山海|山河|自然|旅|山川|风景|生态|林|季节|农业|乡村|摄影|旅行|海岸|云海|nature|travel|forest|landscape|ocean/i,
    '自然与旅行','folio',['ZCOOL XiaoWei',book,'Ma Shan Zheng'],book,'DM Serif Display',pan,'t011-ridge'],
  [/诗|散文|文学|诗词|书法|笔墨|古风|poem|poetry/i,
    '诗词与文学','ink',['Zhi Mang Xing','Ma Shan Zheng',book],book,'DM Serif Display',pan,'t011'],
  [/科技|人工智能|算法|软件|平台|互联网|编程|技术|数据|数字|网络|云计算|AI|digital|tech|data/i,
    '数字科技','industrial',['WDXL Lubrifont SC','Smiley Sans Oblique'],standard,'Space Mono',glass,'t006'],
  [/商业|财务|经营|市场|计划书|汇报|报告|融资|路演|business|sales|finance|report/i,
    '商业汇报','editorial',[standard,'Smiley Sans Oblique'],standard,'Space Mono',pan,'t011-ridge'],
];
const chinese=/[\u3400-\u9fff]/u;
function faceFor(value,candidates){
  const unique=[...new Set(value.replace(/\s/g,''))].join('');
  return candidates.find(face=>stock.has(face) && (!chinese.test(unique)||stock.get(face).script==='cjk') &&
    (!unique||displayWidth(unique,face,24)!==null));
}

export function resourceChoice(deck,{theme='',copy='',instruction='',title='',purpose,recipe_id,style,media,single=false}={}){
  const subject=theme||title||instruction||deck.title||'';
  const source=[subject,instruction,copy].join(' ');
  const rule=themes.find(([pattern])=>pattern.test(subject)) || themes.find(([pattern])=>pattern.test(source));
  const [,category,look,heads,body,numbers,opening,study]=rule||[
    null,'通用演示','editorial',['Smiley Sans Oblique',standard],standard,'Space Mono',pan,'t011-ridge'
  ];
  const roles=deck.theme?.type||{};
  const sample=title||theme||subject.slice(0,80);
  const traditional=/[國臺體學術業藝動與畫門風雲萬書灣園兒遺傳]/u.test(sample);
  const prefer=traditional && /文化|文学/.test(category)?['UoqMunThenKhung',...heads]:
    traditional && /健康|教育/.test(category)?['Huninn',...heads]:heads;
  const latin=sample && !chinese.test(sample) && /[a-z]/i.test(sample);
  const heading=roles.heading?.face||faceFor(sample,[
    ...(latin?[numbers]:[]),...prefer,standard,'Smiley Sans Oblique','ZCOOL XiaoWei'
  ])||'Microsoft YaHei';
  const chosen=recipe_id||deck.theme?.motion_recipe;
  const count=copy.split(/\r?\n/).filter(s=>s.trim()).length;
  const chronology=/时间轴|里程碑|时间线|历程|分阶段|路线|旅程|timeline|milestones|roadmap/i.test(source);
  const navigation=/分章|抽拉|侧栏|侧边栏|多页目录|sidebar|navigation/i.test(source);
  let recipe=opening,example=study;
  if(purpose==='sequence'||!purpose && navigation){recipe=tabs;example='t013';}
  else if(purpose==='timeline'||!purpose && (chronology||count===3)){recipe=timeline;example='t016';}
  else if(purpose && purpose!=='cover'){recipe=pan;example='t011';}
  else if(!purpose && /双城|对比|前后对照|并排比较|before and after|comparison/i.test(source)){
    recipe='transition.stand-up-stage';example='t041';
  }else if(!purpose && /相册|相片墙|照片墙|感谢|致谢|photo wall/i.test(source)){
    recipe='layout.heart-photo-grid';example='t014';
  }else if(!purpose && /轮播|多角度展示|画廊|carousel/i.test(source)){
    recipe='transition.prism-carousel-3d';example='t026';
  }else if(!purpose && /交互目录|章节目录|环形目录|环形导航/i.test(source)){
    recipe='transition.photo-ring-segment-rotate';example='t028';
  }else if(!purpose && /片尾|视频收尾|视频结尾|video finale/i.test(source) && media!=='local'){
    recipe='motion.ocean-video-finale';example=/海|船|ocean|sea/i.test(source)?'t042-ocean':'t042';
  }
  if(!purpose && single && recipe.startsWith('transition.')){
    recipe=opening;example=study;
  }
  const silent=requestsStatic(instruction);
  const selected=silent?null:chosen||recipe;
  const bodySample=copy.slice(0,150);
  return {category,style:style||look,
    heading,body:roles.body?.face||faceFor(bodySample,[body,standard,book].filter(face=>face!==heading))||'Microsoft YaHei',
    numeral:roles.numeral?.face||faceFor('0123456789',[numbers,'Bebas Neue'])||'Arial',
    recipe_id:selected,study_id:selected===recipe?example:null,
    manual:!!chosen,static:silent};
}

export function resourcesForJob(deck,job){
  const ref=job.animation_brief;
  const design=!!ref||job.first_draft||/设计|排版|美化|动画|动效|版式|封面|视觉|配色|配图|风格|redesign|layout|animation|cover/i.test(job.instruction);
  if(!design)return;
  const choice=resourceChoice(deck,{...ref,instruction:job.instruction,single:['slide','selection'].includes(job.scope?.kind)});
  return {...choice, study_id:ref?.study_id||choice.study_id,
    use:'Automatically use these available fonts for new content and adapt the motion to the narrative. Respect explicit user choices, existing type roles and scope. Load the selected recipe before planning. Switch to a compatible recipe for other slide purposes when the choice is automatic. Never use artwork or copy from the study.'};
}
