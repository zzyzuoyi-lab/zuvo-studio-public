// Studio first drafts: check real slide evidence, not an agent's self-rating.
// These checks are deliberately separate from ordinary editing and PPTX import.
import fs from 'node:fs';
import {directionReview} from '../../studio/visual-review.js';
import { compositionIssues, covered, designContract, draftPalette } from './delivery.js';
import path from 'node:path';
import { driftOffset, motionsOf, schedule } from '../../studio/motion.js';
import { componentPolicy,stageRule } from './component-evidence.js';
import { resolveType } from '../../studio/fonts.js';
import { imageSize } from '../export/effects.js';

export function briefFor(job) {
  const user = [job.instruction, ...(job.messages || []).filter(m => m.role === 'user' && m.acknowledged).map(m => m.text)];
  return user.join('\n');
}

export function requestsStatic(text) {
  const request = text.replace(/(?:不想要|不要|不用|拒绝|取消|不做|别做|非)\s*静态|\b(?:not|no)\s+static\b/gi, '');
  return /(?:静态(?:纯?画报|摄影集|艺术海报|版|稿|演示|幻灯片|课件|\s*ppt|[，。\s]|$)|(?:无|不加|不需要|不要|不用|禁用|取消|去掉|移除|别加)(?:任何|所有|全部|添加|使用|加|做|的|入场|对象|页面|过渡|\s){0,4}(?:动画|动效)|\b(?:no (?:animations?|motion)|without (?:any )?animations?|static(?: slides?| deck| ppt)?\b))/i.test(request);
}

export const noPictures = text => /纯文字|纯文本|纯排版|仅文字|只用文字|纯色块|只用(?:原生)?(?:形状|图形|图表)|(?:不要|不配|不需要|不用|禁止|不加|无须)(?:任何|使用|添加|加|\s)*(?:图片|配图|插图|插画|图像)|\b(?:text[- ]only|no (?:images?|pictures?)|without (?:images?|pictures?))\b/i.test(text.replace(/(?:不要|不用|拒绝|别做|非)\s*(?:纯文字|纯文本|纯排版|纯色块|只用文字|只用图形)/g, ''));
const oneFace = text => /只用一种字体|统一(?:用|使用).{1,16}(?:字体|体)|单一字体|只用.{0,8}体|\bone font\b/i.test(text);

// Select examples from the current brief, never from another project's score or artwork.
const contest = /国赛|竞赛|创赛|双创|创新创业|创新大赛|挑战杯|大创|创业大赛|商业计划书|路演|\b(?:pitch deck|startup pitch|business plan competition|innovation competition)\b/i;
const evidenceExamples = [
  [/设备|工业|制造|机器人|硬件|新材料|机械|储能|电源|hardware|manufacturing|robotics/i,
    '工程项目可把整机、局部、结构变化与同工况实测配对。让引线落到具体零件，注明基线、单位和改进值。'],
  [/农业|助农|种植|乡村|农村|农户|农机|田间|水稻|稻田|果园|养殖|agricultur|farming|paddy|rice field/i,
    '农业项目可沿种植、加工、收购定位损耗。用同季同面积的产量、投入和净收益对照，交代地块与样本差异。'],
  [/非遗|文化|博物馆|文物|陶瓷|工艺美术|文旅|文创|heritage|museum|craft/i,
    '文化项目可从器物的真实形态、工序或场景提取字形与边饰。把来源实物、改变的细节与观众体验放在一起。'],
  [/公益|无障碍|助残|教育|社区|养老|服务对象|志愿|accessibility|community|education/i,
    '服务项目可从受益人遇到的具体障碍切入，把现场、干预动作、可观察结果与跟踪记录对应起来，区分服务人次和独立人数。'],
  [/软件|算法|平台|数字化|小程序|人工智能|software|algorithm|platform/i,
    '数字产品可沿一次真实任务展示界面、输入、关键操作和输出。比较同一任务的时间、正确率或留存，说明样本与统计周期。'],
];

export function competitionFocus(instruction, subject = '', enabled = false) {
  // A thesis defense or a travel brief alone should not activate pitch guidance.
  if (/(?:不要|不用|拒绝|取消|去掉|不做|不按|不套用|非)\s*(?:套用|采用|使用)?\s*(?:国赛|双创|竞赛|创赛|路演)(?:风格|风|稿|模板|版式|排版)?/i.test(instruction)) return;
  const task = instruction + ' ' + subject;
  if (/\b(?:no|without|avoid|skip|do not use) (?:a |the )?(?:competition|pitch)(?: style| mode| deck)?\b/i.test(instruction)) return;
  if (!enabled && !contest.test(task)) return;
  const examples = evidenceExamples.filter(([match]) => match.test(task)).slice(0, 2);
  return examples.map(([, advice]) => advice).join('') ||
    '先找到叙事中能被核对的变化。以同一对象的前后状态、用户任务或对照数据说明价值，区分交付、意向与预测。';
}

export function creativeBrief(job, choice, theme) {
  const text = briefFor(job);
  const focus = competitionFocus(text, job.animation_brief?.theme, theme?.competition === true);
  return {
    requirements:designContract,components:componentPolicy(text).message,stage_rule:stageRule,
    ...(focus ? {competition:[
      '先读赛道要求、已有证据和听众问题，区分主讲与备查。按问题组织页序，保留项目特有的叙事。选题变化时，从实际对象与材料重新构思，比较不同构图，不能只换色换字。用户指定的模板、字体和动效优先。',
      '封面先确定最能说明价值的动作或关系，短题名有力度，副题说清为谁解决什么。试排真实字形，缩小看轮廓，放大查字距和主体遮挡。按题材搭配字重与数字，装饰用于标出归属、方向、层次或差值。避免固定书法、色板、栏位和图数。',
      '内页先让评委读懂结论，再沿对齐关系核对证据。将原物和特写、步骤和结果、基线和差值或预算与算式就近排放。避免靠缩小字号、重复照片、堆字和分屏凑页。保持全稿的字阶与对齐，随论证任务变换画面。缺材料按用户要求留可编辑空位，绝不虚构试验、凭证、团队和订单。',
      '区分整稿识别和单页论证。全稿可以有稳定的项目标志、章节导航、双色分题和与题材相关的边饰。调整重复版式时保留这些层次，改变的是证据主体及阅读路径。制作国赛整稿时可用 jury- 组件。优先试排封面、关键技术页和测算页，再铺开整稿。封面呈现项目交付物，放大图的引线落在对应部位，表内数据与图中差值互相核对。只需正文的微调不触发整套重排。',
      '评委应能在缩略图上看出本页要回答的问题。页内保留一个最突出的判断，整稿只在需要定位时保留简短章节导航。可把同类材料裁成同尺度并排，图注贴近各自对象。跨页沿用颜色含义，遇到关键差异再用强调色。核验页把样本、对照条件、结果和原始凭据放在同一视野，经营页分清单价、用量、成本和回款周期。只选与这页问题相关的材料。',
      '选一个有代表性的密集内页先试读。标题讲判断，正文选择清楚的中文正文字体，数字与单位按实际字高配对。验证条件可直接贴着材料，跨行比较用原生 table，tableStyle 选 rules 横线表、bands 隔行底色或 comparison 重点列，emphasisColumn 从 0 计。投屏检查换行、字重、列宽、图底透字。收尾可以留给实物、原始凭据、算例或行动，不固定加底条。',
      noPictures(text) ? '按纯文字或无图约束，用字阶与对齐呈现依据。' : focus,
      '条件允许时可先用 SVG 试排复杂图文，再将文字、图表、表格、照片和路径分别转为原生可编辑对象。特殊题字可按需保留矢量轮廓并交代编辑边界。不可整页贴图。没有 SVG 工具可直接原生排版。',
      requestsStatic(text) ? '按要求保留静态。' : '让动效跟随论证，按材料需要选择局部揭示、同尺度对比、过程推进等不同机制，停留画面也要完整可读。',
      '用实际 PPTX 渲染核对缩略图、投屏字阶、证据对应、引线落点、边界与编辑性。有设计稿时逐页对照，复算关键数字，单独复查字体、装饰、重点和叙事。条件不足时说明未验证项。'
    ].join('')} : {}),
    cover:'从内容提炼首页创意，先定镜头与主次，确认缩略图中标题清晰。遮住小装饰仍应一眼看懂主题。交互封面把画面里的动作变成观众的第一步，主次入口分别试用。2–12 字短标题可用 title_art。gold 为鎏金榜书，snow 为白墨，ember 为赤金行草，ink 为深墨，silver 为银锋，horizon 为居中科技题名。让笔势与大幅主图共同构图，较长的解释单独放在副标题。',
    composition:'可用 zppt_compose_visual 将本项目的主图和文案排成可编辑页面。按题材选字体，标明主体位置，用实测留白构图。数据页给出已核实数值和单位，部件说明用实图引线，连续章节可用横向进度或分层揭幕，只有明确指定时才采用抽拉侧栏，里程碑按路程安排入场。逐步写入、看图、复查，保留用户选定的字体与动画。',
    visual_review:'先用 zppt_visual_review 比较候选主图的纹理与文字落点。完成构图后按页检查真实字体边界、局部对比度、景别重复及动画焦点，随后逐页看渲染。每批最多 8 项。',
    visuals: noPictures(text) ? '尊重用户的无图要求' : job.animation_brief?.media === 'local' ?
      '仅用用户允许的项目素材、文件和附件。实景使用对应实拍，不联网、不生图。缺少所需实拍时说明缺口。' :
      '视频按指定素材、内置片库、授权扩展搜索的顺序选片，查看 resources.footage 或 zppt_visual_styles。只在需要静态照片时用 zppt_search_images 联网比较实拍候选，按来源、授权和可核实的摄影奖项或入选记录筛选，再用 zppt_fetch_image 导入。创意插画可生图后 image-add。检查裁切并实际放入页面。数据图表用 zppt_chart_design 核对单位。',
    typography: oneFace(text) ? '保持用户指定字体，以字重和字号区分层级。' :
      '主题先设 heading/body/numeral/caption。让实际文字使用 2–3 种相配字体，区分标题、正文、数字或注释。',
    animation: requestsStatic(text) ? '用户明确要求静态。' :
      '读取指定或自选动画 Recipe，保持原作空间位置和节奏，编排真实对象。页面级切换须改变主画面，不能缩成角标。禁止自行设 static 或只给文字套淡入浮入。CLI plan 支持 --motion-plan @file。写回 recipe-use 并检查实际播放。',
    selected_recipe: choice || null,
    styles: '先用 zppt_visual_styles 或 CLI visual-styles 选字体搭配、标题和材质。手写体、倾斜体、描边和鎏金只点明主标题。按读者需要选用，不要每页堆满效果。',
    workflow: '按页分阶段提交，完成前检查 validate 中的 creation，逐项解决。检查未通过不要宣称完成。',
  };
}

function visible(e) {
  const w = Math.max(0, Math.min(1280, e.x + e.w) - Math.max(0, e.x));
  const h = Math.max(0, Math.min(720, e.y + e.h) - Math.max(0, e.y));
  return (e.opacity ?? 1) > 0 ? w * h : 0;
}

export function mediaEvidence(project) {
  const log = path.join(project.assetsDir, 'provenance.jsonl');
  const provenance = new Map();
  if (fs.existsSync(log)) {
    for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const p = JSON.parse(line);
        provenance.set(p.asset, p);
      } catch { /* Truncated provenance is not evidence. */ }
    }
  }
  const checked = new Map();
  const available = (src,type='image',el) => {
    if (!src) return false;
    const file = project.resolveAsset(src);
    if (type==='video') return !!file && fs.existsSync(file) && fs.statSync(file).size>32;
    if (checked.has(src)) return checked.get(src);
    const p = provenance.get(src);
    let ok = false;
    if (file && p && ((p.kind === 'generated' && p.tool && p.prompt) ||
        (p.kind === 'photo' && (p.url || p.source)) || p.kind === 'user')) {
      try {
        const size = imageSize(fs.readFileSync(file));
        ok = !!size && Math.max(size.w,size.h)>=960 && Math.min(size.w,size.h)>=480 && {aspect:size.w/size.h,width:size.w,height:size.h};
      } catch { /* A missing or malformed file cannot count as a visual. */ }
    }
    checked.set(src, ok);
    return ok;
  };
  available.origin=src=>provenance.get(src)?.kind;
  return available;
}

// Validate motion and spatial roles separately so a corner decoration cannot impersonate a page change.
export function demonstrates(recipe, selected, all) {
  const pages = all.filter(s => selected.has(s.id));
  const objects = pages.flatMap(s => s.elements.filter(visible));
  const effects = objects.flatMap(el => motionsOf(el).map(m => ({ el, m })));
  const has = effect => effects.some(x => x.m.effect === effect);
  const together = (a,b) => pages.some(s => schedule(s).some(group =>
    group.items.some(left => left.effect === a && group.items.some(right =>
      right.effect === b && left.start === right.start && right.duration === left.duration))));
  const changes = [];
  for (let i = 1; i < all.length; i++) {
    const cur = all[i], prev = all[i - 1];
    if (cur.transition?.kind !== 'morph' || (!selected.has(cur.id) && !selected.has(prev.id))) continue;
    const from = new Map(prev.elements.filter(e => e.morph).map(e => [e.morph, e]));
    for (const e of cur.elements) {
      const a = from.get(e.morph);
      if (!a || !(visible(a) || visible(e))) continue;
      const turn = (e.rot || 0) - (a.rot || 0);
      const resize = e.w !== a.w || e.h !== a.h;
      const shift = a.x !== e.x || a.y !== e.y;
      const tilt = JSON.stringify(a.rot3d) !== JSON.stringify(e.rot3d);
      if (turn || resize || shift || tilt) changes.push({ turn, resize, shift, tilt, a, e, cur, prev });
    }
  }
  if(recipe==='motion.corner-converge')return pages.some(s=>{
    const corners=new Set();
    for(const e of s.elements.filter(e=>visible(e)>2400)){
      for(const m of motionsOf(e))if(m.effect==='drift'){
        const {dx,dy}=driftOffset(m);
        if(dx && dy && (e.x+e.w+dx<=0 || e.x+dx>=1280) && (e.y+e.h+dy<=0 || e.y+dy>=720))
          corners.add(Math.sign(dx)+','+Math.sign(dy));
      }
    }
    return corners.size===4;
  });
  if(recipe==='motion.cloud-shoulder')return pages.some(s=>{
    const sides=s.elements.filter(e=>e.text&&visible(e)>1800).flatMap(e=>motionsOf(e)
      .filter(m=>m.effect==='drift' && (e.x+e.w/2<640?m.direction==='right':m.direction==='left')).map(m=>m.direction));
    return new Set(sides).size===2 && s.elements.some(e=>e.type==='image'&&e.clip==='custom'&&visible(e)>90000);
  });
  if(recipe==='transition.lens-rail')return pages.length>=2 && pages.every(s=>
    s.transition?.kind==='morph' && s.elements.some(e=>e.type==='image' && visible(e)>90000) &&
    pages.every(t=>t===s || s.elements.some(e=>e.link?.slide===t.id && visible(e)>0)) &&
    changes.some(c=>(c.cur===s||c.prev===s)&&Math.abs(c.e.x-c.a.x)>24 && c.e.shape==='ellipse'));
  if(recipe==='transition.pill-strips-photo-nav') {
    const pane=e=>e.h>=140 && e.w<170 && e.x>=500;
    return pages.length>=2 && pages.every(s=>s.elements.filter(pane).length>=3) &&
      changes.some(({a,e,resize,shift})=>pane(a) && pane(e) && (resize||shift)) &&
      changes.some(({a,e,resize,shift})=>a.type==='image' && e.x<540 && (resize||shift));
  }
  if (['transition.tab-list-expand-morph','transition.pull-tab-nav'].includes(recipe)) {
    const pagesToCheck=all.slice(1).filter((s,i)=>selected.has(s.id)&&selected.has(all[i].id));
    if(!pagesToCheck.length)return false;
    return pagesToCheck.every(cur=>{
      const pair=changes.filter(c=>c.cur===cur);
      if (!pair.length) return false;
      const prev=pair[0].prev;
      const left=e=>visible(e)>800 && e.x+e.w/2<560 && e.h>18 && e.h<225;
      const column=s=> {
        const ys=s.elements.filter(left).map(e=>e.y+e.h/2).sort((a,b)=>a-b);
        const rows=[];
        for(const y of ys)if(!rows.length || y-rows.at(-1)>45)rows.push(y);
        return rows.length>=3 && rows.at(-1)-rows[0]>=155;
      };
      const changed=pair.some(({a,e})=>left(a) && left(e) &&
        (Math.abs(a.w-e.w)>=28 || Math.abs(a.x-e.x)>=28 || Math.abs(a.h-e.h)>=28));
      // Ignore a label changing in a corner, a new fill, and sub-pixel jiggles.
      const main=s=>JSON.stringify([s.background?.image,s.elements.filter(e=>visible(e)>=36000 &&
        e.x+e.w/2>=560 && (e.src || e.text?.trim() || e.runs?.length))
        .map(e=>[e.src,e.text,e.runs?.map(r=>r.text).join('')])]);
      return column(prev)&&column(cur)&&changed&&main(prev)!==main(cur);
    });
  }
  switch (recipe) {
    case 'motion.ocean-video-finale':
      // The footage carries the motion. A still poster with fades cannot stand in for it.
      return pages.length > 0 && pages.every(page => {
        const movie = page.elements.findIndex((e,i) => e.type==='video' && !!e.src &&
          visible(e)>=1280*720*.85 && (e.opacity ?? 1)>=.5 && !covered(page,i));
        if (movie<0) return false;
        const text = new Set(page.elements.slice(movie+1).filter(e =>
          e.type==='text' && (e.text?.trim() || e.runs?.some(r=>r.text?.trim())) && visible(e)).map(e=>e.id));
        const group=schedule(page)[0];
        if (!group || group.click) return false;
        const fades = group.items.filter(it=>it.effect==='fade' && text.has(it.id));
        return fades.some(a=>fades.some(b=>a.id!==b.id && b.start>=a.start+600 && b.start>=1000));
      });
    case 'motion.progress-bar-open':
      return ['left','right','up','down'].some(d => together('move','wipe-'+d));
    case 'motion.mask-hole-zoom-reveal':
    case 'motion.phone-frame-zoom-through':
    case 'motion.rotating-mask-window':
      return has('scale') && has('spin');
    case 'motion.scroll-unroll-video': return has('split-out') && has('move');
    case 'motion.text-stencil-cinema-open': return has('fade-out') && has('move');
    case 'motion.dot-trail-path-timeline': return effects.some(x => x.m.effect === 'move' && x.m.path);
    case 'motion.parallax-glass-split':
    case 'motion.poem-wall-parallax':
      return new Set(effects.filter(x => x.m.effect === 'move').map(x => x.el.id)).size >= 2;
    case 'motion.cutout-window-pan': return effects.some(x => x.el.type === 'image' && x.m.effect === 'move');
    case 'transition.dial-pointer-nav':
      // A dial needs a real rotation, with an independent fixed reference.
      return (changes.some(x => x.turn) || has('spin')) && pages.some(s => s.elements.some(e =>
        e.type !== 'text' && visible(e) && !motionsOf(e).some(m => m.effect === 'spin')));
    case 'transition.gear-window-morph':
    case 'transition.timeline-ring-rotate':
    case 'transition.ring-window-morph':
    case 'transition.diamond-glass-morph':
    case 'transition.diamond-stack-counter-rotate':
    case 'transition.quarter-ring-blur-morph':
      return changes.some(x => x.turn) || has('spin');
    case 'transition.stand-up-stage': return changes.some(x => x.tilt && x.resize &&
      ['image','video'].includes(x.e.type) && Math.max(visible(x.a),visible(x.e))>90000);
    case 'transition.prism-carousel-3d': return changes.some(x => x.tilt && (x.resize||x.shift) &&
      x.e.type==='image' && Math.max(visible(x.a),visible(x.e))>80000);
    default:
      if (recipe.startsWith('transition.')) return changes.length > 0;
      if (recipe.startsWith('interaction.')) return objects.some(e => e.link?.slide && all.some(s => s.id === e.link.slide));
      if (recipe === 'effect.spotlight-soft-edge') return changes.some(x => x.shift) && objects.some(e => e.softEdge);
      return effects.some(x => !['rise','fade','fade-out'].includes(x.m.effect)) || changes.length > 0;
  }
}

export function firstDraftIssues(project, job, plan, deck = project.deck) {
  const issues = [];
  const issue = (code, message, slide_id = null) => issues.push({ code, message, slide_id, element_id:null, level:'quality' });
  const text = briefFor(job);
  const statik = requestsStatic(text);
  if (!deck.slides.length) {
    issue('EMPTY_DRAFT', '尚未创建可见页面。');
    return issues;
  }
  const hasMedia = mediaEvidence(project);
  let textCount = 0;
  const faces = new Set();
  for (const slide of deck.slides) {
    const elements = slide.elements.filter(visible);
    const graphic = elements.some(e => ['chart','table'].includes(e.type) && visible(e) >= 1280*720*.1 && !covered(slide,slide.elements.indexOf(e)));
    // Count an actual subject occupying at least 5% of the stage, not icons,
    // hidden assets, remote URL strings or files merely present on disk.
    const picture = (slide.background?.image && hasMedia(slide.background.image) && !covered(slide,-1)) || elements.some(e =>
      ['image','video'].includes(e.type) && visible(e) >= 1280*720*.05 && (e.opacity ?? 1) >= .15 && !covered(slide,slide.elements.indexOf(e)) &&
      ((e.type === 'image' && hasMedia(e.src)) || (e.type === 'video' && project.resolveAsset(e.src))));
    if (!picture && !graphic && !noPictures(text)) issue('SUBJECT_IMAGE_MISSING',
      job.animation_brief?.media === 'local' ?
        '请在本页放入用户允许的本地素材，实景用对应实拍。缺图时说明缺口，不联网、不生图。' :
        '实景按权限优先联网检索有授权的实拍并 image-fetch，不能用生成图替代。创意插画可生图后 image-add。请将素材放到本页主视觉或背景，色块、图形和搜索记录不能代替主图。', slide.id);
    for (const e of elements) {
      if (!e.text?.trim() && !e.runs?.length) continue;
      textCount++;
      const face = resolveType(e, deck.theme).fontFace || deck.theme.fontFace;
      const runs = e.runs?.length ? e.runs : [{text:e.text}];
      for (const r of runs) if (r.text?.trim()) faces.add((r.fontFace || face).toLowerCase());
    }
  }
  issues.push(...compositionIssues(deck,hasMedia,{
    intent:text, palette:draftPalette(text,job.first_draft || plan?.task==='new_deck',plan), noImagery:noPictures(text),
  }));
  if (textCount >= 2 && faces.size < 2 && !oneFace(text)) issue('TYPE_VARIETY',
    '当前可见文字只用了一个字体家族。按主题分配标题、正文、数字或注释，实际使用 2–3 种相配字体。');
  for(const page of directionReview(deck)){
    for(const item of page.issues){
      if(['DISPLAY_BODY','CJK_FALLBACK'].includes(item.code) ||
        (!statik && ['PAN_EDGE','EMPTY_MORPH','CORNER_MOTION'].includes(item.code)))issues.push({...item,level:'quality'});
    }
  }
  if (statik) return issues;
  // Count distinct visual mechanisms, not the directions of a single wipe.
  const pitch = competitionFocus(text, job.animation_brief?.theme, deck.theme?.competition === true);
  if ((pitch || /(大赛|答辩|多种(?:的)?(?:动画|动效)|不同(?:的)?(?:动画|动效))/.test(text)) &&
      !/(?:仅|只)(?:用|使用|要|做)?(?:一种|一个|淡入|平滑)|统一用|不要多种/.test(text)){
    const effects=new Set();
    for(const slide of deck.slides){
      for(const el of slide.elements.filter(visible)){
        for(const m of motionsOf(el))effects.add(m.effect.replace(/^(wipe|fly|drift|fade)-.*$/,'$1'));
      }
      if(slide.transition?.kind && slide.transition.kind!=='none' && deck.slides.length>1)
        effects.add(slide.transition.kind);
    }
    if(effects.size<2)issue('COMPETITION_MOTION_VARIETY','竞赛稿请结合不同对象安排两种以上动效。例如主体显现后，沿引线揭示数据，避免整稿复用一种入场。');
  }
  if (plan?.static) issue('STATIC_NOT_REQUESTED', '用户没有要求静态。重新提交含动画配方和逐页 motion_plan 的设计计划。');
  if (plan?.motion_plan) {
    const timeline = plan.motion_plan.slides;
    deck.slides.forEach((s,i) => {
      if (!timeline.some(p => (p.slide_id ? p.slide_id === s.id : p.page === i+1) && p.beat.trim() && p.layers.length))
        issue('MOTION_PLAN_PAGE', '动画计划缺少本页的动作目的或对象层次。',s.id);
    });
  }
  if (deck.slides.length <= 2 && deck.slides.every(s => !s.transition || ['fade','none'].includes(s.transition.kind))) {
    const moves = deck.slides.flatMap(s => s.elements.filter(visible).flatMap(motionsOf));
    if (moves.length && moves.every(m => ['rise','fade','fade-out','appear'].includes(m.effect))) {
      issue('BASIC_ENTRANCES_ONLY','整稿只有常规浮入或淡入。请选择一个与叙事相关的主动作，按所选配方或变体重构。');
    }
  }
  const chosen = job.animation_brief?.recipe_id || deck.theme.motion_recipe;
  const mapped = (plan?.applications || []).filter(a => chosen ? a.recipe_id === chosen :
    /^(motion|transition|interaction|effect)\./.test(a.recipe_id));
  if (!mapped.length) issue('MOTION_RECIPE_UNUSED', chosen ?
    '当前指定动画为 '+chosen+'。请读取并应用该配方，记录作用页面或对象；不要只修改主题字段。' :
    '请应用并记录一项具体的动画配方或基于它的变体。两条基础排版配方不能代替动画。');
  else if (!mapped.some(a => {
    const ids = new Set(a.slide_ids);
    for (const s of deck.slides) if (s.elements.some(e => a.element_ids.includes(e.id))) ids.add(s.id);
    return demonstrates(a.recipe_id, ids, deck.slides);
  })) issue('MOTION_MECHANISM_MISSING', '所记录的动画与实际对象不符。请按配方原理建立真实位移、遮罩或跨页对象变化，不能只加浮入和淡入。');
  if (mapped.length && !mapped.some(a => a.verified)) issue('MOTION_RECIPE_UNVERIFIED',
    '动画配方还未核验，请先执行 recipe-verify 并解决对象或版式问题。');
  return issues;
}
