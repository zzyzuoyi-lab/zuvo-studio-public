import {RuntimeError} from './deck.js';

// Keep the brief in the external conversation. Jobs already have Studio settings and a human request.
export const creationQuestions={
  scope:'direct_new_deck',
  instruction:'在 Agent 对话里询问缺失项，优先用选择题并允许自由填写。沿用用户已回答的内容，等用户作答或明确授权代选。不要让用户挑配方。Studio 任务、导入、修改已有文稿均跳过。',
  questions:[
    {key:'purpose',question:'演示给谁看，希望听众记住什么或作出什么决定？',options:['项目评审','业务汇报','课程讲解','产品演示','作品展示']},
    {key:'competition',question:'启用国赛路演模式吗？',options:[{value:true,label:'启用，突出项目实物、论证和测算'},{value:false,label:'常规演示'}]},
    {key:'evidence',when:{competition:true},question:'参赛项目最重要的创新、实物或实测证据是什么？有哪些可引用的数字和来源？没有的数据可回答暂无。'},
    {key:'length',question:'准备讲多久，或者希望做多少页？',options:['3 分钟','5 分钟','8 分钟','自定页数','交给 Agent']},
    {key:'media',question:'图片、视频和视觉风格有哪些要求？',options:['只用提供的资料','按指定风格或品牌','可检索公开素材','交给 Agent']},
    {key:'delivery',question:'用什么方式演示，最看重哪种效果？',options:['可编辑 PPTX 和动画','静态 PPTX','实拍视频背景','互动放映包与 PPTX','交给 Agent']}
  ]
};

export function directPlan(body,transport){
  if(!['mcp','cli'].includes(transport)||body.job_id||body.task!=='new_deck')return body;
  const answers=body.brief||{},brief={},missing=[];
  for(const {key,when} of creationQuestions.questions){
    if(when&&answers.competition!==true)continue;
    const v=answers[key];
    if(key==='competition'){
      if(typeof v==='boolean')brief[key]=v;
      else missing.push(key);
    }else if(typeof v==='string'&&v.trim()&&v.length<=500)brief[key]=v.trim();
    else missing.push(key);
  }
  if(missing.length)throw new RuntimeError('BRIEF_REQUIRED',
    '请先在 Agent 对话中完成创作问答，再将用户回答放入 brief。已明确的内容不重复询问。',
    {...creationQuestions,missing});
  const summary=Object.values(brief).map(v=>typeof v==='boolean'?(v?'国赛路演':'常规演示'):v).join(' · ');
  return {...body,brief,intent:[body.intent,summary].filter(Boolean).join('\n'),static:body.static||brief.delivery==='静态 PPTX'};
}
