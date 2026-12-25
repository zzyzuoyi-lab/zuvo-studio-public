import { parsePath, PATH_BOX } from '../../studio/path.js';

// Shared contract for Codex, DSH, MCP and API proposals. The UI can always
// edit a work in progress. Automated writes and final delivery have stricter checks.
export const designContract = [
  'Agent 制作新稿，必须在至少一页实际搭配两种不同内置组件，保留可见的组成对象。组件核验与主图、动画核验分别执行。',
  '先验素材，再做构图，再做字形与动画，最后逐页渲染检查。写入前对照以下硬性验收条件。',
  '交付稿中严禁自行添加防御性标注。不要解释图片如何制作、是否实拍、内容是否仅供参考。任何页面都不得讲解 AI 生成技术、生成原理、模型、提示词、操作步骤或制作流程，正文也不例外。禁止在标题、正文、图片角落、脚注、图注、图表、替代文本或讲者备注中写入 AI 生成、生成图、非实拍、非历史影像、概念示意等标签，无论中英文、字号和位置。生图提示中要求画面无字、无标签。来源及生成方式仅记入本机素材记录。不要虚构事实或将生成图称作实拍。材料有疑问仅在会话中处理。',
  '数据主导的页面优先使用可编辑的原生图表，保持图表周围留白，无需额外配图。其他视觉页以高质量题材照片、设计图、渲染图或动态视频为主视觉。先查授权素材目录、附件，再按任务权限检索可用图片或调用可用的原生生图工具。核实主体、清晰度、授权、水印和裁切，不能虚构图片或生图结果。缺素材时提出具体缺口。',
  '主视觉必须大面积参与构图，建议约半页或更大。可用异形开窗、曲线叠层、通栏影像、景深、图内留白和局部特写。影像页使用任何颜色的纯色底板都不合格，尤其禁止左右或上下直切的纯色矩形配图，也不能用换色、渐变底板、移到另一侧或小装饰绕过。先安排主体轮廓和阅读动线，再围绕画面排字。',
  '标题使用契合行业气质的展示字体，正文使用易读字体，数字有独立层级。保留用户已选字体。技术页优先用二维爆炸图、拆解图或清晰的设备照片。主体居中或按轮廓布置，在部件位置用可编辑直线引出名称与说明。无须建模、倾斜整页或凭空编造设备规格。',
  '用图片自身的亮暗和留白承载文字。对比远景、局部、剖面和人的尺度，让不同页面回答不同问题。发布页选与题材匹配的展示体，数字和单位要区分层级，正文用易读字体，不把西文数字字体套给中文。选中素材后检查纹理、分辨率和裁切；按实际字形复查换行、局部对比与遮挡。',
  '为关键主张安排一个明确的主动作。图解先出现部件再引出标签，对比用同尺度变化，里程碑沿时间轴依次到达。移动前预留边缘，检查开场、中间和停留三种画面。不要让全部标题齐刷刷飘入。',
  '严格遵守所选设计库作品的空间位置、导航方向、跨页对象配对和主画面变化。侧栏必须在原侧边成列，切换时主图、详情和活动项共同更新。禁止用角落装饰动作代替整页叙事。三维转场要有实际角度和尺寸变化。',
  '禁止把待核实、需确认、内部校对、估算口径、填空线、占位符等放在观众画面，尤其四角、页眉页脚、表格和图表。不得删掉限定词使不确定事实变成断言。删除未经证实的整条主张和关联数字，缺证据只在对话中提问。禁止写入任何讲者备注、页内备注、正常分析披露、风险提示、免责声明或假设口径，所有位置均适用。需依赖这些说明才能成立的结论不放入稿件。保留真实单位。素材必须满足交付条件，无法满足时更换素材。',
].join('\n');

const normalize=s=>String(s||'').normalize('NFKC').replace(/[\s\u200b-\u200f\u2060\ufeff]/g,'');
const pending=/(?:尚未|仍未|暂未|未能|未经|还未|未|有待|尚待|待|需(?:要)?|仍需|还需|请)(?:进一步|最终|后续|客户|财务|业务|团队|本人|人工|再次|另行|向.{1,10}方)?(?:核实|核验|查证|核对|审定|确认|补充|补齐|复核|校验|填写|填入|替换|定稿)|(?:数据|数值|数字|结果|具体情况|实际情况|信息|参数|金额|来源|价格|指标)(?:尚未|未|待|有待|仍需)(?:验证|确定|披露|提供|更新|完善)|(?:仅供|仅作)(?:内部|初步|讨论|比较|测算|参考|示意|占位)|(?:以(?:实际|最终|后续|正式|合同|实测|官方|现场|披露).{0,8}为准|准确性有待|数据可能有误|此处插入|待补数据|待完善|未核实|待核实|待补充|待定稿)|_{3,}|[□]{3,}|(?:unverified|tobeverified|tobeconfirmed|pendingverification|forreferenceonly)/i;
const disclosure=/(?:^|[。；;·*（(])(?:注(?:释|意事项)?\d*|附注|备注|说明|提示|口径|附记|备注说明|讲者备注|演讲者备注|演讲稿|讲稿|数据说明|分析说明|测算说明|特别说明|风险)[:：]|(?:讲者|演讲者|演示者|讲师)备注|^(?:备注|附注|脚注|讲稿|分析说明|分析口径|分析假设|假设条件|重要提示|法律声明|风险因素|主要风险|潜在风险|风险与挑战|风险分析)$|(?:分析|信息|数据|风险|假设|利益冲突|合规|法律)披露|(?:风险|免责|合规|分析|估算|测算|计算|数据)(?:提示|声明|说明|口径)|免责声明|不构成.{0,12}(?:建议|承诺|要约|保证)|(?:存在|面临|可能有|具有|须注意|警惕|请注意|需关注).{0,24}风险|需谨慎|投资有风险|前瞻性(?:陈述|声明)|不(?:作|做|予|提供|代表|能保证).{0,12}(?:保证|承诺|担保|实际结果)|(?:实际|最终)(?:结果|表现|情况).{0,10}(?:差异|不同|偏差)|(?:riskdisclosures?|riskwarnings?|disclaimers?|forward[-‐]?lookingstatements?|not(?:financial|investment|legal)advice|speakernotes?:)|^notes?:/i;
const edgeNote=/^(?:图源(?:[:：]|[A-Za-z])|来源[:：]|资料来源[:：]|数据来源[:：]|内部说明|计算说明|假设口径|口径说明|source:|credit:)|估算方法|按.{0,12}填列|示意值|初稿.{0,5}讨论|不代表实际|仅为示例/i;
// Technical explanations and defensive captions share the same hard gate.
// Never scan the private asset ledger as audience copy.
const artworkMessage='交付稿包含制作过程或防御性标注，请移除整段。';
const generationTopic=/(?:生成式(?:AI|人工智能|模型|大模型|对抗网络)|(?:AI|人工智能|大模型|AIGC)(?:如何|辅助|自动|图像|视频|图片|内容|文本|绘画|文字|智能|技术|绘图|图形|音频|动画|创意|驱动的|大模型){0,3}(?:生成|生图|绘图|绘画|作画|创作|合成|制图|文生图|图生图)|AIGC|文生图|图生图|文生视频|图生视频|扩散模型|生图(?:技术|原理|教程|提示词|过程|工具|工作流)|(?:图像|图片|视频|文本|音频|视觉内容)(?:智能)?生成(?:模型|算法|原理|流程|教程|技术|工具|方法)|提示词(?:工程|设计|写法|模板|生成|技巧|如下)|(?:输入|撰写|编写|优化|调整|使用|构造)提示词|(?:stable)?diffusionmodel|stablediffusion|generativeai|generativeartificialintelligence|aigenerat(?:e|ion)|ai(?:image|video|text|art)generat|texttoimage|imagetovideo|promptengineering|midjourney|dalle[23]?生图)/iu;
const sourceClaim=/(?:本页|此页|本作品|图片?|图像|配图|画面|素材|影像|插画|照片|场景|背景|视频|内容)(?:均|仅|系|为|是|使用|采用|来自|经|由|通过|来源|制作|说明|:){1,5}(?:(?:AI|人工智能|AIGC|模型|大模型|生成式AI|生成式人工智能|电脑|计算机|数字|[a-z0-9.]{2,20})(?:所|辅助|工具|技术|模型)?(?:生成|绘制|合成|创作|制作|模拟)|(?:概念|艺术|情景|场景|模拟|虚拟|设计|合成|生成|渲染|示意)(?:图片|配图|图像|画面|演绎|还原|重构|展示|效果|示意|插画|图))/iu;
const qualification=/(?:并非|绝非|不属于|不是|非|不代表|不作为|不等于)(?:真实|现场|实际|历史|原始|当时|实物|实景|原版){0,3}(?:实拍|拍摄|影像|照片|记录|档案|图片|原图|史料|画面|摄影|镜头|还原|产品图|史实|真实场景)|(?:仅为|仅作|只作|仅供|用作|纯属|只用于|仅用于)(?:视觉|概念|创意|情景|艺术|画面|效果|设计|模拟|辅助|氛围)?(?:表达|呈现|说明|展示|演示|模拟|示意|演绎|想象)/u;
const englishNote=/(?:notan?)(?:actual|authentic|real|original|historical|archival|documentary){0,3}(?:photo|image|footage|record)|forillustrat(?:ion|ive)(?:purposes)?only|artist['’]?s?impression|conceptualrendering|simulatedimagery|generatedby(?:ai|artificialintelligence)|(?:image|photo|illustration|artwork|visual)(?:is|was)?(?:created|generated)withai/iu;
const artworkTag=/^(?:(?:本|此|该|全部|部分|背景|封面|本页|文中|配|插)?(?:素材|图片|图像|图|配图|照片|画面|影像|视频|插画|内容|图源|说明|图注|标注|来源|visuals?|image|photo|artwork|illustration)(?:均|为|系|使用|采用|is|was)?)?(?:(?:由|经)?(?:ai|人工智能|aigc|电脑|计算机|大模型|生成式ai|模型)(?:辅助)?(?:生成|创作|合成|绘制|制作)(?:的)?(?:内容|图像|图片|图|画面|插画|配图|影像|素材|照片|示意图)?|(?:生成|概念|艺术|创意|模拟|虚拟|示例|渲染|合成|示意)(?:图|图像|插图|图片|画面|示意图|配图|演绎)|aigc|(?:ai|digitally|computer)generated(?:image|illustration|artwork|photo|content|visuals?)?)$/iu;
function artworkProblem(text){
  if(!text)return false;
  const s=normalize(text);
  const joined=s.replace(/[\p{P}\p{Z}\p{Cf}]/gu,'');
  if(generationTopic.test(joined)||sourceClaim.test(s)||qualification.test(s)||englishNote.test(s))return true;
  return s.split(/[·•…*#【】\[\]（）()《》「」“”‘’：:，,。.!！/\\|;；—]/u).some(part=>
    !!part && artworkTag.test(part.replace(/[_‐‑–\-]/g,'')));
}
export function visibleLabels(e){
  return [e.runs?.map(r=>r.text).join(''),e.text,e.alt,e.name, ...e.rows?.flat()||[], ...e.categories||[],
    ...e.series?.map(s=>s.name)||[], ...(e.type==='chart'?[e.title]:[])].filter(v=>typeof v==='string' && v.trim());
}
export function copyProblem(e) {
  const marginal=e.y<94 || e.y+e.h>=610;
  const size=Math.min(e.fontSize||18,...(e.runs||[]).map(r=>r.fontSize||e.fontSize||18));
  for (const text of visibleLabels(e)) {
    const s=normalize(text);
    if(artworkProblem(s))return artworkMessage;
    if(disclosure.test(s))return '含备注、分析披露或风险声明。移除说明及依赖该说明的结论，不能把有条件的结论改写为无条件承诺。';
    if (pending.test(s) || /\b(?:TBD|TODO|FIXME|TBC)\b/i.test(text) ||
        /^(?:待定|待补|待验证|未验证|待填写|[xX]{2,}(?:万|元|%|年|月)?)$/.test(s))
      return '含待核实内容或未填项。请核对原始依据，无法确认时移除整条主张和相关数字，仅在对话中提问。';
    if (marginal && size<=21 && !/reference|citation|attribution|bibliograph/i.test(e.role||'') && edgeNote.test(s))
      return '页边小字含内部说明或来源标注。删除工作说明，保留必要的权属信息。';
  }
  return null;
}
export function copyIssues(deck,ids) {
  const issues=[];
  const block=(s,e,message)=>issues.push({level:'error',blocking:true,code:'DELIVERY_COPY',slide_id:s?.id||null,element_id:e?.id||null,message});
  if((!ids||ids.has('@deck')) && artworkProblem(deck.title))block(null,null,artworkMessage);
  for (const s of deck.slides) {
    if((!ids||ids.has(s.id)) && artworkProblem(s.title))block(s,null,artworkMessage);
    const fragments=[];
    for(const e of s.elements) {
      const changed=!ids||ids.has(e.id);
      const reason=changed && copyProblem(e);
      if(reason)block(s,e,reason);
      const text=normalize(e.runs?.map(r=>r.text).join('')||e.text);
      if(text && text.length<=32)fragments.push({e,text,changed});
    }
    // Catch adjacent fragments across separately editable runs on one line.
    fragments.sort((a,b)=>a.e.y-b.e.y||a.e.x-b.e.x);
    for(let i=0;i<fragments.length;i++){
      const row=fragments[i],near=[];
      for(let j=i+1;j<fragments.length && fragments[j].e.y-row.e.y<=8;j++){
        const b=fragments[j];
        if(b.e.x<=row.e.x+row.e.w+36 && b.e.x+b.e.w>=row.e.x-36)near.push(b);
        if(near.length>=6)break;
      }
      if(!near.length)continue;
      const ordered=[row,...near].sort((a,b)=>a.e.x-b.e.x);
      const changed=ordered.find(v=>v.changed);
      if(changed && artworkProblem(ordered.map(v=>v.text).join('')) &&
          !ordered.some(v=>artworkProblem(v.text)))block(s,changed.e,artworkMessage);
    }
  }
  return issues;
}
export function checkNotes(ops,ErrorType) {
  for(const op of ops) {
    if((op?.op==='add_slide' && op.notes) || (op?.op==='set_slide' && op.props?.notes)){
      const message='不允许写入讲者备注。问题请仅在对话中提出。';
      throw new ErrorType('QUALITY_GATE',message,{issues:[{level:'error',code:'DELIVERY_COPY',slide_id:op.slide_id,message}]});
    }
  }
}

// A deleted disclaimer can still occur in an undo payload or an old stage
// description. Keep the original history local and omit those transactions
// from exported memory and its companion file.
export function deliveryHistory(records) {
  return records.filter(record=>{
    const blocked=text=>typeof text==='string' && copyProblem({text,x:0,y:0,w:1,h:1});
    if(blocked(record.summary)||blocked(record.desc))return false;
    const unsafe=value=>{
      if(!value || typeof value!=='object')return blocked(value);
      if(Array.isArray(value.runs) && blocked(value.runs.map(r=>r?.text).join('')))return true;
      return Object.entries(value).some(([key,v])=>((key==='notes'||key==='provenance') && !!v) || unsafe(v));
    };
    return !(record.inverse||[]).some(unsafe);
  });
}
export function checkCopy(deck,events,ErrorType,{artworkOnly=false}={}) {
  const affected=new Set(events.map(e=>e.element_id||e.slide_id||'@deck'));
  const issues=copyIssues(deck,affected).filter(i=>!artworkOnly || i.message===artworkMessage);
  if(issues.length)throw new ErrorType('QUALITY_GATE',issues[0].message,{issues});
}

// Estimate the *visible* area by painting the stack in order. Transparent
// overlays attenuate pictures. Repeated and overlapping assets never double-count.
const dark=color=>typeof color==='string' && /^[\da-f]{6}$/i.test(color) &&
  [0,2,4].reduce((s,i)=>s+parseInt(color.slice(i,i+2),16)*[.2126,.7152,.0722][i/2],0)<90;
// Rasterise the same even-odd outline as the editor. Work in slide space
// so rotated masks, separate subpaths and a photo's custom crop all use the
// same sample centres. Closing an open subpath matches the SVG fill rule.
function pathMask(d, cols, rows, project) {
  const crossings=Array.from({length:rows},()=>[]);
  let x,y,start;
  const line=([u,v])=>{
    if(y!==v) {
      const begin=Math.max(0,Math.ceil(Math.min(y,v)-.5));
      const end=Math.min(rows,Math.ceil(Math.max(y,v)-.5));
      for(let r=begin;r<end;r++)crossings[r].push(x+(u-x)*(r+.5-y)/(v-y));
    }
    x=u;y=v;
  };
  for(const {cmd,args} of parsePath(d)){
    const pt=i=>project(args[i]/PATH_BOX-.5,args[i+1]/PATH_BOX-.5);
    if(cmd==='M'){if(start)line(start);start=pt(0);[x,y]=start;}
    else if(cmd==='Z')line(start);
    else if(cmd==='L')line(pt(0));
    else {
      const a=[x,y],b=pt(0),c=pt(2),e=cmd==='C'?pt(4):null;
      for(let i=1;i<=12;i++){
        const t=i/12,s=1-t;
        line(a.map((u,k)=>e?s*s*s*u+3*s*s*t*b[k]+3*s*t*t*c[k]+t*t*t*e[k]:s*s*u+2*s*t*b[k]+t*t*c[k]));
      }
    }
  }
  if(start)line(start);
  const mask=new Uint8Array(cols*rows);
  crossings.forEach((xs,r)=>{
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2){
      const from=Math.max(0,Math.ceil(xs[i-1]-.5)),to=Math.min(cols,Math.ceil(xs[i]-.5));
      if(from<to)mask.fill(1,r*cols+from,r*cols+to);
    }
  });
  return mask;
}
export function visualFootprint(slide,theme={},usable=()=>true) {
  const cols=64,rows=36,n=cols*rows;
  const pixels=new Float32Array(n),shade=new Float32Array(n);
  const bg=slide.background||theme.colors?.background;
  const validBackground=!!bg?.image && !!usable(bg.image,'image');
  if(validBackground)pixels.fill(1);
  else if(dark(bg?.color||bg))shade.fill(1);
  let large=validBackground,mask=false;
  for(const e of slide.elements){
    const photo=['image','video'].includes(e.type);
    const panel=(e.type==='shape' && ['rect','roundRect','custom','ellipse'].includes(e.shape||'rect') || e.type==='text') &&
      e.fill && e.fill!=='none' && e.fill!=='slide-bg' && ![e.motion].flat().some(m=>/out$/.test(m?.effect||''));
    if(!photo&&!panel)continue;
    const details=photo?usable(e.src,e.type,e):null;
    let {x,y,w,h}=e;
    if(!(w>0&&h>0))continue;
    const ox=x+w/2,oy=y+h/2;
    const aspect=details?.aspect||e.videoAspect;
    if(photo && (e.fit==='contain'||!e.fit&&e.type==='image') && !e.crop && aspect>0){w=Math.min(w,h*aspect);h=w/aspect;}
    if((e.opacity??1)<=0)continue;
    const stops=panel && e.fill?.stops?.map((st,i,arr)=>({...st,pos:st.pos??i/Math.max(1,arr.length-1)})).sort((a,b)=>a.pos-b.pos);
    const theta=(e.fill?.angle??90)*Math.PI/180, gx=Math.cos(theta), gy=Math.sin(theta);
    const scale=Math.abs(gx*w)+Math.abs(gy*h);
    const isDark=panel && (dark(e.fill)||e.fill.stops?.every(s=>dark(s.color)));
    const a=(e.rot||0)*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
    const custom=(e.shape==='custom'||e.clip==='custom') && e.path;
    const outline=custom?pathMask(e.path,cols,rows,(u,v)=>[
      (ox+u*w*cos-v*h*sin)/20,(oy+u*w*sin+v*h*cos)/20,
    ]):null;
    let hits=0;
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      const dx=c*20+10-ox,dy=r*20+10-oy;
      const u=(dx*cos+dy*sin)/w,v=(-dx*sin+dy*cos)/h;
      const k=r*cols+c;
      if(outline?!outline[k]:Math.abs(u)>.5||Math.abs(v)>.5||
          ((e.shape==='ellipse'||e.clip==='ellipse')&&u*u+v*v>.25))continue;
      let opacity=e.opacity??1;
      if(stops){
        const f=e.fill.type==='radial'?2*Math.hypot(u*w,v*h)/Math.hypot(w,h):.5+(gx*u*w+gy*v*h)/scale;
        let j=stops.findIndex(s=>s.pos>=f);
        if(j<0)j=stops.length-1;
        const b=stops[j],a=stops[Math.max(j-1,0)];
        const t=Math.min(1,Math.max(0,(f-a.pos)/(b.pos-a.pos||1)));
        opacity*=((1-t)*(a.opacity??1)+t*(b.opacity??1));
      }
      hits++;
      pixels[k]=(details?opacity:0)+pixels[k]*(1-opacity);
      shade[k]=(isDark?opacity:0)+shade[k]*(1-opacity);
    }
    if(details&&hits/n>.24)large=true;
    if(outline && (e.opacity??1)>.5 && hits/n>.20 && hits*400<w*h*.96)mask=true;
  }
  let area=0,black=0,x=0,y=0;
  for(let i=0;i<n;i++){
    // Count the area where the image is legible. A half-transparent vignette
    // keeps the photo visible. Stacked almost-opaque panels still obscure it.
    const w=Math.max(0,Math.min(1,(pixels[i]-.09)/.25));
    area+=w;
    if(pixels[i]<.12)black+=shade[i];
    x+=w*(i%cols+.5)/cols; y+=w*(Math.floor(i/cols)+.5)/rows;
  }
  // A straight slab occupying a side, even if white or pastel, is a
  // different composition from a landscape framed by a curved silhouette.
  // Judge the actual border, not just the presence of a custom path.
  // A rectangular overlay cannot bypass this check by adding a decorative curve.
  const straight=(length,span,at)=>{
    const edges=[];
    for(let j=0;j<span;j++){
      let i=0;
      while(i<length && pixels[at(i,j)]<.12)i++;
      edges.push(i);
    }
    edges.sort((a,b)=>a-b);
    const lo=edges[Math.floor(span*.1)], hi=edges[Math.floor(span*.89)];
    return lo/length>=.245 && (!mask || hi-lo<Math.max(2,length*.055));
  };
  const slab=area/n<.04 || straight(cols,rows,(i,j)=>j*cols+i) || straight(cols,rows,(i,j)=>j*cols+cols-i-1)
    || straight(rows,cols,(i,j)=>i*cols+j) || straight(rows,cols,(i,j)=>(rows-1-i)*cols+j);
  return {slab,mask,share:area/n,dark:black/n,large,layout:area/n>.72?'immersive':
    y/area>.66?'bottom':x/area<.38?'left':x/area>.62?'right':'center'};
}

// Ignore a subject fully covered by a static, opaque rectangular panel.
export function covered(slide, index) {
  const subject = slide.elements[index] || {x:0,y:0,w:1280,h:720};
  return slide.elements.slice(index + 1).some(e =>
    e.type === 'shape' && e.shape === 'rect' && !e.rot && !e.rot3d && !e.motion &&
    (e.opacity ?? 1) === 1 && typeof e.fill === 'string' && /^[A-F0-9]{6}$/i.test(e.fill) &&
    e.x <= Math.max(0,subject.x) && e.y <= Math.max(0,subject.y) &&
    e.x + e.w >= Math.min(1280, subject.x + subject.w) && e.y + e.h >= Math.min(720, subject.y + subject.h));
}

export function compositionIssues(deck,usable) {
  const issues=[];
  let previous='',previousPage=null;
  for (const slide of deck.slides) {
    // A substantial data plot is itself the subject. Small decorations cannot exempt a page.
    if(slide.elements.some((e,i)=>e.type==='chart' && e.chartTheme && (e.opacity??1)>.5 && e.series?.some(s=>s.values?.length) &&
      !covered(slide,i) &&
      Math.max(0,Math.min(e.x+e.w,1280)-Math.max(e.x,0))*Math.max(0,Math.min(e.y+e.h,720)-Math.max(e.y,0))>=1280*720*.28)){
      previous=false;previousPage=slide;continue;
    }
    const fp=visualFootprint(slide,deck.theme,usable);
    const add=(code,message)=>issues.push({level:'quality',code,message,slide_id:slide.id,element_id:null});
    if(fp.share<.38 || (!fp.large && fp.share<.55))
      add('VISUAL_TOO_SMALL',`可见影像约 ${Math.round(fp.share*100)}%。请用清晰主图、异形开窗或视频组织大面积构图，允许浅色留白。`);
    if(fp.slab) add('SOLID_SPLIT','大块纯色矩形或纯色底板占据画面。请围绕主图轮廓构图，采用曲线分割、叠层、图内留白或全幅影像。仅更换色相无效。');
    if(fp.dark>=.32) add('DARK_SOLID_CANVAS','深色纯色底板占比过大，请用有质感的图片、真实视频或浅色留白替换。');
    const split=['left','right','bottom'].includes(fp.layout) && !fp.mask
      && slide.elements.some(e=>e.text?.trim());
    const continuation=previousPage && slide.transition?.kind==='morph' && slide.elements.some(e=>e.morph && previousPage.elements.some(a=>
      a.morph===e.morph && Math.max(a.w*a.h,e.w*e.h)>92000 && (Math.abs(a.x-e.x)>40||Math.abs(a.w-e.w)>64||Math.abs(a.y-e.y)>40||a.src!==e.src)));
    if(split && previous && !continuation)
      add('REPEATED_SPLIT','与上一页重复文字加侧图或底图。请改变景别、图文关系或构图，不要重复贴示例图。');
    previous=split?fp.layout:'';previousPage=slide;
  }
  return issues;
}
