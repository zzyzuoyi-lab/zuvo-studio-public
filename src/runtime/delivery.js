import { authoringGuidance } from '../../studio/agent-guidance.js';
import {componentRule,stageRule} from './component-evidence.js';
import { parsePath, PATH_BOX } from '../../studio/path.js';

// Shared contract for Codex, DSH, MCP and API proposals. The UI can always
// edit a work in progress. Automated writes and final delivery have stricter checks.
export const designContract = [
  componentRule,stageRule,
  '先验素材，再做构图，再做字形与动画，最后逐页渲染检查。写入前对照以下硬性验收条件。',
  '交付稿中严禁自行添加防御性标注。不要解释图片如何制作、是否实拍、内容是否仅供参考。任何页面都不得讲解 AI 生成技术、生成原理、模型、提示词、操作步骤或制作流程，正文也不例外。禁止在标题、正文、图片角落、脚注、图注、图表、替代文本或讲者备注中写入 AI 生成、生成图、非实拍、非历史影像、概念示意等标签，无论中英文、字号和位置。生图提示中要求画面无字、无标签。题名优先用原生文字。若有可用的独立透明题字素材，标记 role 为 inscription，逐字核对并在交付时说明编辑范围。来源及生成方式仅记入本机素材记录。不要虚构事实或将生成图称作实拍。材料有疑问仅在会话中处理。',
  authoringGuidance,
  '国赛路演模式的对照、验证和测算页可以用有实际内容的大幅原生表格作为主视觉。表格应清晰可读，至少三行两列，占页面至少 28%。空白表格、重复内容、小角标或遮住的表格不算。其他影像页仍需核对实拍与构图。',
  '主视觉必须大面积参与构图，建议约半页或更大。可用异形开窗、曲线叠层、通栏影像、景深、图内留白和局部特写。影像页使用任何颜色的纯色底板都不合格，尤其禁止左右或上下直切的纯色矩形配图，也不能用换色、渐变底板、移到另一侧或小装饰绕过。先安排主体轮廓和阅读动线，再围绕画面排字。',
  '标题使用契合行业气质的展示字体，正文使用易读字体，数字有独立层级。保留用户已选字体。技术页优先用二维爆炸图、拆解图或清晰的设备照片。主体居中或按轮廓布置，在部件位置用可编辑直线引出名称与说明。无须建模、倾斜整页或凭空编造设备规格。',
  '用图片自身的亮暗和留白承载文字。对比远景、局部、剖面和人的尺度，让不同页面回答不同问题。发布页选与题材匹配的展示体，数字和单位要区分层级，正文用易读字体，不把西文数字字体套给中文。选中素材后检查纹理、分辨率和裁切；按实际字形复查换行、局部对比与遮挡。',
  '为关键主张安排一个明确的主动作。图解先出现部件再引出标签，对比用同尺度变化，里程碑沿时间轴依次到达。移动前预留边缘，检查开场、中间和停留三种画面。不要让全部标题齐刷刷飘入。',
  '严格遵守所选设计库作品的空间位置、导航方向、跨页对象配对和主画面变化。侧栏必须在原侧边成列，切换时主图、详情和活动项共同更新。禁止用角落装饰动作代替整页叙事。三维转场要有实际角度和尺寸变化。',
  '禁止把待核实、需确认、内部校对、估算口径、填空线、占位符等放在观众画面，尤其四角、页眉页脚、表格和图表。不得删掉限定词使不确定事实变成断言。删除未经证实的整条主张和关联数字，缺证据只在对话中提问。禁止写入任何讲者备注、页内备注、正常分析披露、风险提示、免责声明或假设口径，所有位置均适用。需依赖这些说明才能成立的结论不放入稿件。保留真实单位。素材必须满足交付条件，无法满足时更换素材。',
].join('\n');

const normalize=s=>String(s||'').normalize('NFKC').replace(/[\s\u200b-\u200f\u2060\ufeff]/g,'');
const pending=/(?:尚未|仍未|暂未|未能|未经|还未|未|有待|尚待|待|需(?:要)?|仍需|还需|请)(?:进一步|最终|后续|客户|财务|业务|团队|本人|人工|再次|另行|向.{1,10}方)?(?:核实|核验|查证|核对|审定|审核|审阅|复查|确认|补充|补齐|复核|校验|填写|填入|替换|定稿)|(?:数据|数值|数字|结果|具体情况|实际情况|信息|参数|金额|来源|价格|指标)(?:尚未|未|待|有待|仍需)(?:验证|确定|披露|提供|更新|完善)|(?:仅供|仅作)(?:内部|初步|讨论|比较|测算|参考|示意|占位)|(?:以(?:实际|最终|后续|正式|合同|实测|官方|现场|披露).{0,8}为准|准确性有待|数据可能有误|此处插入|待补数据|待完善|未核实|待核实|待补充|待定稿)|_{3,}|[□]{3,}|(?:unverified|tobeverified|tobeconfirmed|pendingverification|forreferenceonly)/i;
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
// Keep the creator's rights ledger intact. These checks concern text on the
// slide, including credits marked as "attribution" and split text boxes.
const creditMessage='画面含许可编号、授权状态或裁切说明。只保留简短署名，完整许可和改动记录请保存在素材清单。若授权要求在画面展示，请换用合适素材。';
const licenseCode=/(?:\bcc\s*[-‐‑–—]?\s*(?:by(?:\s*[-‐‑–—]?\s*(?:nc|nd|sa)){0,2}(?:\s*v?\d(?:\.\d)?)?|0(?:\s*1\.0)?)\b|creativecommons\.org\/(?:licenses|publicdomain)|creative\s+commons\s+(?:attribution|zero|by)|(?:许可|授权)协议[：:]?\s*(?:CC|知识共享))/iu;
const usageNote=/(?:素材|此图|本图|图片|配图|照片|摄影作品|图像|图源|影像|画面|原图|视频)(?:均|仅|可|为|已|经|允许|适用|需|须|未|按比例|按版面|进行|过|了|[:：，,、·]){0,9}(?:裁[切剪]|剪裁|调色|商用|公用|免费使用|自由使用|公开使用|公开传播|获得授权|获授权|获许可|取得许可|许可协议|授权范围|须署名|需署名)|(?:^|[（(【·，,|/])(?:已(?:按版面|按比例|作|经)?(?:裁[切剪]|剪裁|调色)|可(?:免费)?商用|仅限内部评审|授权情况|授权状态|授权范围|版权许可|许可编号|使用许可)(?:$|[)）、】。·，,|/:：])|(?:photograph|photo|image|artwork)(?:was|hasbeen|is)?(?:cropped|adaptedfor|licensedunder|freeforcommercialuse)|(?:pexels|unsplash)(?:license|许可)/iu;
function creditNote(raw){
  const line=String(raw||'').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu,'');
  const compact=normalize(line);
  // Explicit teaching copy is not a credit line. A bare license ID still is.
  if(/(?:如何|为什么|学习|什么是|区别|意味着|要求使用者|操作步骤|裁切工具|裁切技巧|许可条款解析|授权协议对比|使用者必须|许可证规定|如何署名|whatdoes|howto|requiresattribution)/i.test(compact) &&
     !/摄影[:：]?|图源[:：]|《.+》|(?:图片|画面)已裁/.test(compact))return false;
  return licenseCode.test(line)||licenseCode.test(compact)||usageNote.test(compact);
}
export function visibleLabels(e,includeMetadata=true){
  return [e.runs?.map(r=>r.text).join(''),e.text,...(includeMetadata?[e.alt,e.name]:[]), ...e.rows?.flat()||[], ...e.categories||[],
    ...e.series?.map(s=>s.name)||[], ...(e.type==='chart'?[e.title]:[])].filter(v=>typeof v==='string' && v.trim());
}
export function copyProblem(e) {
  const marginal=e.y<94 || e.y+e.h>=610;
  const size=Math.min(e.fontSize||18,...(e.runs||[]).map(r=>r.fontSize||e.fontSize||18));
  if(visibleLabels(e,false).some(creditNote))return creditMessage;
  for (const text of visibleLabels(e)) {
    const s=normalize(text);
    if(artworkProblem(s))return artworkMessage;
    if(disclosure.test(s))return '含备注、分析披露或风险声明。移除说明及依赖该说明的结论，不能把有条件的结论改写为无条件承诺。';
    if (pending.test(s) || /\b(?:TBD|TODO|FIXME|TBC)\b/i.test(text) ||
        /^(?:待审|待定|待补|待验证|未验证|待填写|[xX]{2,}(?:万|元|%|年|月)?)$/.test(s))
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
      const line=ordered.map(v=>v.text).join('');
      if(changed && creditNote(line) && !ordered.some(v=>creditNote(v.text)))block(s,changed.e,creditMessage);
      if(changed && artworkProblem(line) &&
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
const tone=color=>typeof color==='string' && /^[\da-f]{6}$/i.test(color)
  ? [0,2,4].reduce((s,i)=>s+parseInt(color.slice(i,i+2),16)*[.2126,.7152,.0722][i/2],0) : 255;

// Only a user's design direction can override the default. A dark heading,
// a night photo or the agent's own plan is not a request for a dark deck.
export function requestedPalette(text=''){
  let choice;
  for(const part of text.split(/[，。！？、；,;!?\n]/)){
    if(/(?:沿用|套用|指定|遵循|照搬|保留|按|使用|采用|依照|照着).{0,12}(?:模板|母版|原稿配色)|\b(?:use|follow|preserve|keep)\b.{0,24}\b(?:template|master|original palette)\b/i.test(part)
       && !/(?:不|别|拒绝|禁用|无须).{0,6}(?:模板|母版)|\b(?:no|not|avoid|without)\b/i.test(part))choice='preserve';
    const direction=part.replace(/(?:局部|小面积)(?:用|使用)?(?:深色|暗色)|(?:深色|暗色|浅色)(?:的)?(?:字|标题|线|图标|图案|照片|图片|点缀|元素|边框|装饰|文字|按钮|阴影)|\b(?:dark|light)\s+(?:text|headings?|titles?|icons?|photos?)\b/gi,'');
    for(const match of direction.matchAll(/(?:浅色|浅底|明亮|亮色|白底|亮底|白色背景|深色|暗色|黑底|暗底|深底|暗黑风|黑金风|夜间模式|(?:深蓝|墨黑|黑色|藏蓝)(?:色)?(?:为底|为主色|底|背景|风格|主题)|\b(?:dark|light|bright)\b)/gi)){
      const negative=/(?:不要|不喜欢|不想|不用|拒绝|禁止|取消|避免|别|不做|不允许|去掉|不需要|不能|不再|不希望|禁用|并非|\bno\b|\bnot\b|\bavoid\b|\bwithout\b)[^，。]{0,9}$/i.test(direction.slice(0,match.index));
      const light=/浅|亮|白|light|bright/i.test(match[0]);
      if(!negative||!light)choice=negative||light?'light':'dark';
    }
  }
  return choice;
}

// Only slides from a replayed template inherit its colors. A recipe chosen
// merely for motion does not exempt the rest of the presentation.
export function draftPalette(text, firstDraft, plan){
  const request=requestedPalette(text);
  const templates=new Set((plan?.applications||[]).filter(a=>a.template_id && a.binding).flatMap(a=>a.slide_ids));
  return id=>templates.has(id)?'preserve':request || (firstDraft?'light':undefined);
}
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
// A shape's bounding box can be much larger than the painted region.
// Test one sample using the same even-odd rule as the full slide above.
export function paintAt(element,x,y){
  const {w,h}=element;
  if(w<=0||h<=0)return false;
  const dx=x-element.x-w/2,dy=y-element.y-h/2;
  const angle=(element.rot||0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const u=(dx*cos+dy*sin)/w,v=(dy*cos-dx*sin)/h;
  if(Math.abs(u)>.5||Math.abs(v)>.5)return false;
  const shape=element.shape||element.clip;
  if(shape==='ellipse')return u*u+v*v<=.25;
  if(shape==='diamond')return Math.abs(u)+Math.abs(v)<=.5;
  if(shape==='triangle')return Math.abs(u)*2<=v+.5;
  if(shape==='custom'&&element.path){
    return !!pathMask(element.path,1,1,(a,b)=>[a-u+.5,b-v+.5])[0];
  }
  if(shape==='roundRect'&&element.radius>0){
    const r=Math.min(element.radius,w/2,h/2);
    return Math.hypot(Math.max(0,Math.abs(u*w)-w/2+r),Math.max(0,Math.abs(v*h)-h/2+r))<=r;
  }
  return true;
}
export function visualFootprint(slide,theme={},usable=()=>true) {
  const cols=64,rows=36,n=cols*rows;
  const pixels=new Float32Array(n),shade=new Float32Array(n);
  const bg=slide.background||theme.colors?.background;
  const validBackground=!!bg?.image && !!usable(bg.image,'image');
  const backgroundTone=validBackground?255:tone(bg?.color||bg);
  if(validBackground)pixels.fill(1);
  else if(backgroundTone<100)shade.fill(1);
  let large=validBackground,mask=false;
  for(const e of slide.elements){
    const photo=['image','video'].includes(e.type);
    const panel=(e.type==='shape' && ['rect','roundRect','custom','ellipse'].includes(e.shape||'rect') || e.type==='text') &&
      e.fill && e.fill!=='none' && ![e.motion].flat().some(m=>/out$/.test(m?.effect||''));
    if(!photo&&!panel)continue;
    const restoresBackground=panel && e.fill==='slide-bg';
    const details=photo?usable(e.src,e.type,e):restoresBackground && validBackground;
    if(photo && !details)continue;
    let {x,y,w,h}=e;
    if(!(w>0&&h>0))continue;
    const ox=x+w/2,oy=y+h/2;
    const aspect=details?.aspect||e.videoAspect;
    if(photo && (e.fit==='contain'||!e.fit&&e.type==='image') && !e.crop && aspect>0){w=Math.min(w,h*aspect);h=w/aspect;}
    if((e.opacity??1)<=0)continue;
    const stops=panel && e.fill?.stops?.map((st,i,arr)=>({...st,tone:tone(st.color),pos:st.pos??i/Math.max(1,arr.length-1)})).sort((a,b)=>a.pos-b.pos);
    const theta=(e.fill?.angle??90)*Math.PI/180, gx=Math.cos(theta), gy=Math.sin(theta);
    const scale=Math.abs(gx*w)+Math.abs(gy*h);
    const baseTone=restoresBackground?backgroundTone:panel?tone(e.fill):255;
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
      let opacity=e.opacity??1,brightness=baseTone;
      if(stops){
        const f=e.fill.type==='radial'?2*Math.hypot(u*w,v*h)/Math.hypot(w,h):.5+(gx*u*w+gy*v*h)/scale;
        let j=stops.findIndex(s=>s.pos>=f);
        if(j<0)j=stops.length-1;
        const b=stops[j],a=stops[Math.max(j-1,0)];
        const t=Math.min(1,Math.max(0,(f-a.pos)/(b.pos-a.pos||1)));
        opacity*=((1-t)*(a.opacity??1)+t*(b.opacity??1));
        brightness=(1-t)*a.tone+t*b.tone;
      }
      hits++;
      pixels[k]=(details?opacity:0)+pixels[k]*(1-opacity);
      // Photos cover any earlier fill. Only deliberate darkening counts,
      // never the colors of an image itself or ink in a text box.
      const density=photo?Math.max(0,-(e.brightness||0)):brightness<100?1:0;
      shade[k]=density*opacity+shade[k]*(1-opacity);
    }
    if(details&&hits/n>.24)large=true;
    if(outline && (e.opacity??1)>.5 && hits/n>.20 && hits*400<w*h*.96)mask=true;
  }
  let area=0,black=0,shadeSum=0,shaded=0,x=0,y=0;
  for(let i=0;i<n;i++){
    // Count the area where the image is legible. A half-transparent vignette
    // keeps the photo visible. Stacked almost-opaque panels still obscure it.
    const w=Math.max(0,Math.min(1,(pixels[i]-.09)/.25));
    area+=w;
    if(pixels[i]<.12)black+=shade[i];
    shadeSum+=shade[i];
    if(shade[i]>=Math.fround(.32))shaded++;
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
  return {slab,mask,share:area/n,dark:black/n,shade:shadeSum/n,shaded:shaded/n,large,layout:area/n>.72?'immersive':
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

// In a pitch, a full comparison or calculation table is itself the visual.
// Use the same decision for flat-slide checks, first drafts and delivery.
export function pitchTable(slide, theme) {
  if (theme?.competition !== true) return false;
  return slide.elements.some((el,i) => {
    if (el.type !== 'table' || (el.opacity ?? 1) < .8 || (el.fontSize ?? 18) < 14 ||
        !Array.isArray(el.rows) || el.rows.length < 3 || covered(slide,i)) return false;
    const w = Math.max(0, Math.min(1280,el.x+el.w)-Math.max(0,el.x));
    const h = Math.max(0, Math.min(720,el.y+el.h)-Math.max(0,el.y));
    if (w*h < .28*1280*720 || w*h < .90*el.w*el.h) return false;
    const filled = row => Array.isArray(row) && row.filter(cell=>typeof cell==='string' && cell.trim()).length >= 2;
    const rows = el.rows.filter(filled);
    return rows.length >= Math.max(3, el.rows.length*.75) &&
      new Set(rows.map(row=>row.map(cell=>cell.trim()).join('\n'))).size >= 3;
  });
}

// Multiple aligned evidence photos can carry a comparison without a
// full-bleed scenic background. Insist on distinct usable sources, aligned
// labels and enough area remaining visible after masks and overlays.
function evidenceRow(slide,theme,fp,usable) {
  if (!theme?.competition || fp.share<.25) return false;
  const visibleWidth=e=>Math.max(0,Math.min(1280,e.x+e.w)-Math.max(0,e.x));
  const visibleHeight=e=>Math.max(0,Math.min(720,e.y+e.h)-Math.max(0,e.y));
  const pictures=slide.elements.filter((e,i)=>e.type==='image' && (e.opacity??1)>.7 &&
    visibleWidth(e)*visibleHeight(e)>72000 && e.w<740 && !covered(slide,i) &&
    (!usable||usable(e.src,e.type,e)));
  return pictures.some(a=>{
    const row=pictures.filter(e=>Math.abs(e.y-a.y)<50 && Math.abs(e.h-a.h)<75 &&
      slide.elements.some(t=>t.type==='text' && t.text?.trim() && t.fontSize>=18 && (t.opacity??1)>.6 &&
        t.x+t.w/2>e.x && t.x+t.w/2<e.x+e.w && t.y>=e.y && t.y<=e.y+e.h+110));
    return new Set(row.map(e=>e.src)).size>=2 && row.some(e=>e.x>=a.x+a.w*.95);
  });
}

// Provenance can tell us a scene was generated. Never infer that a photo
// is genuine or prize-winning from its pixels, or block a calligraphic title.
export function compositionIssues(deck,usable,{intent='', palette, noImagery=false}={}) {
  const realScene=/(?:文旅|旅游推介|景区宣传|风景名胜|实景摄影|地标实拍|旅游宣传|旅游攻略|tourism|travel photography)/i.test(intent) &&
    !/(?:插画风|插画版|绘本|手绘风|幻想世界|虚构场景|水墨画风|illustrated|fictional)/i.test(intent);
  const issues=[];
  let previous='',previousPage=null;
  for (const slide of deck.slides) {
    const add=(code,message)=>issues.push({level:'quality',code,message,slide_id:slide.id,element_id:null});
    const mode=palette?.(slide.id);
    const fp=visualFootprint(slide,deck.theme,usable);
    // A dominant dark surface, or a significant veil across nearly the whole
    // canvas. A small night scene and a localized readability gradient are fine.
    const dim=mode==='light' && (fp.shade>=.50 || fp.shaded>=.75);
    if(dim)add('LIGHT_CANVAS_REQUIRED','新稿默认使用浅亮画面。请换成浅底或减少整页深色遮罩，保留原图细节，文字处可局部衬色。');
    if(realScene && usable?.origin){
      const generated=src=>usable.origin(src)==='generated';
      const major=slide.elements.some((e,i)=>e.type==='image'&&e.role!=='inscription' &&
        (e.opacity??1)>.35 && e.w*e.h>=.32*1280*720 && generated(e.src) && !covered(slide,i));
      if(major || (slide.background?.image && generated(slide.background.image) && !covered(slide,-1)))
        add('PHOTO_SCENE_REQUIRED','实景主图的素材记录表明它是生成图。请替换为对应地点的优质实拍并保留来源。');
    }
    if(noImagery)continue;
    // A substantial data plot is itself the subject. Small decorations cannot exempt a page.
    if(pitchTable(slide,deck.theme) || evidenceRow(slide,deck.theme,fp,usable) || slide.elements.some((e,i)=>e.type==='chart' && e.chartTheme && (e.opacity??1)>.5 && e.series?.some(s=>s.values?.length) &&
      !covered(slide,i) &&
      Math.max(0,Math.min(e.x+e.w,1280)-Math.max(e.x,0))*Math.max(0,Math.min(e.y+e.h,720)-Math.max(e.y,0))>=1280*720*.28)){
      previous=false;previousPage=slide;continue;
    }
    if(fp.share<.38 || (!fp.large && fp.share<.55))
      add('VISUAL_TOO_SMALL',`可见影像约 ${Math.round(fp.share*100)}%。请用清晰主图、异形开窗或视频组织大面积构图，允许浅色留白。`);
    if(fp.slab) add('SOLID_SPLIT','大块纯色矩形或纯色底板占据画面。请围绕主图轮廓构图，采用曲线分割、叠层、图内留白或全幅影像。仅更换色相无效。');
    if(!dim && mode!=='dark' && mode!=='preserve' && fp.dark>=.32) add('DARK_SOLID_CANVAS','深色纯色底板占比过大，请用有质感的图片、真实视频或浅色留白替换。');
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
