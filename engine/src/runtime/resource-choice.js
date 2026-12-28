// Match installed typefaces and study IDs locally. Never enumerate
// private font directories or include example deck content in the suggestion.
import {bundledFaces} from '../../studio/typefaces/catalog.js';
import {displayWidth} from '../export/display-type.js';
import {briefFor, requestsStatic, noPictures, competitionFocus} from './creative.js';
import {requestedPalette} from './delivery.js';
import {sceneBrief} from '../../studio/scene-sources.js';

const stock=new Map(bundledFaces.map(f=>[f.face,f]));
const pan='motion.cutout-window-pan', glass='motion.parallax-glass-split';
const timeline='motion.dot-trail-path-timeline', tabs='transition.pull-tab-nav', expand='transition.tab-list-expand-morph';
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
  [/农业|农机|稻田|水稻|植保|果园|种植|agricultur|farming|paddy|rice field/i,
    '农业与生产','folio',['Smiley Sans Oblique','ZCOOL XiaoWei',standard],standard,'Bebas Neue',pan,'t011-ridge'],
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

// These are optional mechanisms, not themes. Match what changes and what
// must stay fixed. A previous study is never a new deck's default.
const structures=[
  [/飘带|丝带折返|winding ribbon/i,'t117','layout.winding-ribbon','曲线切成相邻正反面，折角连起来。'],
  [/多图排版|照片墙横移|图片太多|超多图片|斜向影廊|drifting gallery/i,'t118','motion.drifting-gallery','照片先统一比例，旋转图与路径，相邻行反向。'],
  [/曲面卷轴|五折长卷|folded scroll/i,'t119','motion.folded-scroll','五片交错弧面和轴杆跟随同一条时间线。'],
  [/人物.*(?:背景太乱|斜窗)|斜窗聚焦|portrait aperture/i,'t120','effect.portrait-aperture','同图双层对齐，压暗背景，斜窗显示原色。'],
  [/窄图|图片.{0,4}窄|折角延展|narrow photo/i,'t121','layout.folded-extension','保持原图比例，用同源虚化拓展画面。'],
  [/人物破图|越过切线|subject breakout/i,'t122','layout.subject-breakout','沿真实轮廓裁出跨过斜边的主体。'],
  [/撕纸|torn paper/i,'t123','motion.torn-paper-reveal','两侧遮片共用一条不规则纸边，分离露出人物。'],
  [/互动游戏|分支剧情|限时连击|限时答题|quick.?time event|branching game/i,'t124','interaction.branching-encounter','点击与按键共用目标，超时接失败页，验证失败后能重试。'],
  [/四角(?:入画|合拢|向内)|四个角|四周.*画外|four corners/i,'t101','motion.corner-converge','有四组可分离近景、中央需保持稳定时，沿四条对角线减速入场。'],
  [/云肩|分题|左右题字|题字.*中轴|主体.*穿字/,'t102','motion.cloud-shoulder','题名能拆成可读的两组且主体可独立时才从两侧合题。'],
  [/花窗|破框/,'t103','motion.flower-reveal','主体有清晰轮廓，保留脚下接触点，越过窗沿。'],
  [/横卷|横窗|横幅.*题字/,'t104','motion.frieze-reading','宽幅图适合先展景，再沿竖列读题。'],
  [/两翼|两侧竖排|对联|竖文|立景/,'t105','motion.terrace-couplet','主体居中且左右有并列短句可读时，先立景再分列。'],
  [/字腔|字形蒙版|图片填字/,'t106','motion.ink-lettering','粗笔画能容纳连续图景时用。'],
  [/日轮|归鸟|鸟群|飞鸟/,'t107','motion.sundial-flight','独立远景与飞鸟分速运动。'],
  [/站点|停靠点|路线图/,'t108','motion.orbit-relay','多个同级站点落在同一路径，逐站显影。'],
  [/对开|画册|跨页|双页|两种画法/,'t109','motion.book-spine','同尺度并读两图，从中缝向外揭示。'],
  [/占比.{0,15}(?:地区|区域|地图|分布)|地图.{0,15}(?:比例|饼图)|饼图.{0,10}地图/,'t110','motion.slice-territory','有可核验的结构数据和空间数据，先揭示份额再看分布。'],
  [/局部|旁证|拆解图|证据链/,'t111','motion.proof-index','主图旁有多处局部证据，逐处配对讲解。'],
  [/时序|多个时段|分时|光线变化|日夜变化/,'t112','motion.light-strip','一系列图按时间依次出现。'],
  [/相纸|相片.*摊开|照片.*展开|照片.*分展/,'t113','motion.photo-deal','同级照片从中轴逐一分展。'],
  [/海拔|攀升|登高|登山|爬坡/,'t114','motion.ridge-climb','沿上升方向排有明确先后的站点。'],
  [/编号.*(图片|作品)|盖印|落印/,'t115','motion.stamp-platform','先认编号，再沿同一轴看到对应图像。'],
  [/移环换景|圆窗.*切换|切换.*圆窗|同一(?:地点|地标|主体|场景).{0,12}(?:切换|时刻|季节|光线)|多景切换/,'t116','transition.lens-rail','同一主体多种状态并允许跳转时，图窗固定，选框移动。所有方向都需平滑。'],
];
const openingRequest=/首页|首屏|封面|开场|第\s*[一1]\s*[页张]|\b(?:cover|title slide|opening slide|first slide)\b/i;
const interactionRequest=/交互|互动|导航|拖动|试算|选关|闯关|小游戏|分支剧情|限时答题|能玩的|interactive|slider|simulator|branching game/i;
const removeInteraction=/(?:不做|不需要|不要|不用|禁止|去掉|移除|取消|禁用|无)(?:任何|添加|所有|的|式|可|\s)*(?:互动|交互|导航|跳转)|\b(?:non[- ]?interactive|(?:no|without|remove) (?:any )?(?:interaction|interactivity|interactive|navigation))\b/i;
const copyOnly=/(?:只|仅)(?:需要|要|需|帮我)?(?:修改|改|换|调整|更正|替换|纠正).{0,6}(?:措辞|文字|文案|错字|错别字|数字|日期|人名)|\b(?:text edits? only|fix (?:a )?typo)\b/i;

// A follow-up can just say “美化首页”. Only use structure from the page being designed.
function interactiveRequest(deck,scope,instruction,source,purpose){
  if(removeInteraction.test(instruction)||copyOnly.test(instruction)||scope?.kind==='selection')return false;
  if(interactionRequest.test(source))return true;
  const first=deck.slides?.[0];
  if(!first||(purpose&&purpose!=='cover'))return false;
  const explicit=openingRequest.test(instruction)||purpose==='cover';
  const current=scope?.kind==='slide'?scope.slide_id===first.id:
    scope?.kind==='slides'?scope.slide_ids?.includes(first.id):explicit;
  return current&&(explicit||/设计|重做|排版|构图|美化|美观|视觉|redesign|layout/i.test(instruction))&&
    first.elements?.some(e=>e.link?.slide||e.scenario);
}

export function resourceChoice(deck,{theme='',copy='',instruction='',title='',purpose,recipe_id,style,media,single=false,scope}={}){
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
  // A chapter title or generic navigation request must not silently opt
  // the user into one particular sidebar study. Explicit selections win.
  const named=/^\s*T0?(?:13|08)\s*$/i.test(instruction)?instruction:instruction.split(/[。！？,，;\n]/).reverse().find(s=>
    /(?:用|指定|按|复刻|保留|选择|照搬|切换到|改成|\buse\b|\bkeep\b).{0,12}(?:T0?13\b|T0?08\b|旅途站点|城市来客)/i.test(s) &&
    !/(?:不|别|禁止|避免|去掉|拒绝|重复|太多|\bnot\b|\bavoid\b|\bwithout\b)/i.test(s));
  const chosen=recipe_id||deck.theme?.motion_recipe||
    (named?(/T0?08\b|城市来客/i.test(named)?expand:tabs):null);
  const count=copy.split(/\r?\n/).filter(s=>s.trim()).length;
  const chronology=/时间轴|里程碑|时间线|历程|分阶段|路线|旅程|timeline|milestones|roadmap/i.test(source);
  const navigation=/分章|抽拉|侧栏|侧边栏|多页目录|系列介绍|sidebar|navigation/i.test(source);
  const previous=deck.slides?.at(-1);
  const existingRail=previous?.elements.find(e=>e.morph==='drawer'||e.morph==='expandRail');
  const wasPan=previous?.elements.some(e=>e.type==='image' && [e.motion].flat().some(m=>m?.effect==='move'));
  const wasGlass=previous?.elements.filter(e=>e.fill==='slide-bg' && [e.motion].flat().some(m=>m?.effect==='move')).length>=2;
  let recipe=opening,example=study;
  if(purpose==='sequence'||!purpose && navigation){
    if(existingRail)recipe=existingRail.morph==='drawer'?tabs:expand;
    else if(wasPan||wasGlass)recipe=wasPan?glass:pan;
    else if(/工业|科技|赛事|商业/.test(category))recipe=glass;
    example=recipe===glass?'t006':'t011-ridge';
  }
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
  const interactive=!silent&&interactiveRequest(deck,scope,instruction,source,purpose);
  const options=silent||chosen||noPictures(instruction)||purpose ? [] : structures
    .filter(([match,id])=>match.test(source)&&!(single&&id==='t116')&&(id!=='t124'||interactive)).slice(0,3)
    .map(([,study_id,recipe_id,when])=>({recipe_id,study_id,when}));
  const selected=silent?null:chosen||options[0]?.recipe_id||recipe;
  const selectedStudy=options[0]?.study_id || structures.find(([,id,r])=>r===selected)?.[1] ||
    (selected===tabs?'t013':selected===expand?'t008':selected===recipe?example:null);
  const bodySample=copy.slice(0,150);
  const focus = competitionFocus(instruction, subject, deck.theme?.competition === true);
  const footage=!silent&&!purpose&&!noPictures(instruction)&&media!=='local'&&
    !/(?:不要|禁用|不用|禁止|不使用|不允许|不可|不)\s*(?:视频|联网|网络|上网)|(?:仅|只)(?:限|使用|用)?(?:本地|附件|已有|上传)|local.only|no (?:video|web|internet)|offline only|only (?:local|attached|uploaded)/i.test(instruction)&&
    /视频|实拍|航拍|镜头|风景|文旅|古镇|西湖|滑雪|航天|装配|footage|cinematic|video|timelapse|landscape|drone/i.test(source);
  return {category,style:style||look,
    ...(footage ? {footage:sceneBrief('sources')} : {}),
    ...(interactive ? {interaction:noPictures(instruction)
      ? '遵守无图要求。让题字、留白和主次入口建立层次，按要求保留跳转，试点、返回和重置。'
      : sceneBrief('interactive')} : {}),
    ...(focus ? {competition:noPictures(instruction) ? '按纯文字或无图约束，用字阶与对齐呈现依据。' : focus} : {}),
    palette:requestedPalette(instruction) || (deck.slides?.length?'preserve':'light'),
    heading,body:roles.body?.face||faceFor(bodySample,[body,standard,book].filter(face=>face!==heading))||'Microsoft YaHei',
    numeral:roles.numeral?.face||faceFor('0123456789',[numbers,'Bebas Neue'])||'Arial',
    recipe_id:selected,study_id:selectedStudy,
    ...(options.length?{options}:{}),
    manual:!!chosen,static:silent};
}

export function resourcesForJob(deck,job){
  const ref=job.animation_brief;
  const instruction=briefFor(job);
  const design=!!ref||job.first_draft||deck.theme?.competition === true ||
    openingRequest.test(instruction)||interactionRequest.test(instruction)||
    /视频|实拍|航拍|footage|video|设计|重做|排版|美化|美观|构图|动画|动效|版式|视觉|配色|配图|风格|redesign|layout|animation/i.test(instruction);
  if(!design)return;
  const choice=resourceChoice(deck,{...ref,instruction,scope:job.scope,single:['slide','selection'].includes(job.scope?.kind)});
  return {...choice, study_id:ref?.study_id||choice.study_id,
    use:'Use a bright palette for new work unless the user specifies otherwise. Choose by spatial relationship and narrative. Automatic resources and options are suggestions, never a required template. Consider the actual assets, what stays fixed and what changes, then adapt or choose another mechanism. Use the sidebar studies only on request or to continue the existing layout. Automatically use these available fonts for new content and adapt the motion to the narrative. Respect explicit user choices, existing type roles and scope. Load the selected recipe before planning. Switch to a compatible recipe for other slide purposes when the choice is automatic. Never use artwork or copy from the study.'};
}
