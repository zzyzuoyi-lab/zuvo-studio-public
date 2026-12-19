import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {client} from '../src/client.js';

export const human={kind:'human',id:'studio'};
export const agent={kind:'agent',id:'example-designer'};
export const sampleOptions={name:'山径 · 镜头与章节',source:'Zuvo Studio 公开演示',category:'旅行',
  licenses:{image1:{confirmed:true,credit:'Unsplash · photo-1506905925346-21bda4d32df4',license:'Unsplash License'}}};

export async function createExample(c,id='mountain-study'){
  await c.create(id,'山间的光');
  const {src}=await c.asset(id,'landscape.jpg',fs.readFileSync(new URL('../previews/showcase/m-0eeee9b3f3f5a6.jpg',import.meta.url)));
  const ops=[];
  for(let i=0;i<3;i++){
    const slide_id='page'+(i+1),add=element=>ops.push({op:'add_element',slide_id,element});
    const animated=i!==0;
    ops.push({op:'add_slide',slide_id,background:'101B2D',notes:'演讲者私人备注，不对外发送。',...(i===2?{transition:{kind:'morph',duration:1150}}:{})});
    const right=i!==2;
    const x=right?78:755;
    add({id:'photo'+i,type:'image',x:right?566:0,y:0,w:i===2?700:714,h:720,fit:'cover',src,layer:'subject',role:'hero_image',morph:'panorama'});
    add({id:'line'+i,type:'shape',shape:'rect',x,y:105,w:72,h:5,fill:'F3BC83',role:'rule',group:'chapter'+i,morph:'underline',layer:'structure',
      ...(animated?{motion:{effect:'wipe-right',duration:620,trigger:'after'}}:{})});
    add({id:'title'+i,type:'text',x,y:300,w:483,h:112,text:['山间的光','云海初升','沿山而行'][i],textRole:'heading',fontFace:'STZhongsong',
      fontSize:72,color:'FAF2E4',role:'title',group:'chapter'+i,morph:'headline',layer:'foreground',
      ...(animated?{motion:[{effect:'rise',duration:740,trigger:'with',delay:150},{effect:'fade',duration:520,trigger:'with'}]}:{})});
    add({id:'num'+i,type:'text',x,y:135,w:165,h:84,fontFace:'Georgia',fontSize:48,color:'F3BC83',text:'0'+(i+1),role:'number',morph:'index',link:{slide:'page'+((i+1)%3+1)}});
    add({id:'para'+i,type:'text',x,y:461,w:446,h:164,text:['穿过云层，山脊在日出前渐渐有了轮廓。','天光从东边的山口落下，照亮了远处的雪线。','沿着山脊往前走，回望来时翻过的山口。'][i],
      fontFace:'Microsoft YaHei',fontSize:24,color:'D4DEEB',textRole:'body',group:'chapter'+i,
      ...(animated?{motion:{effect:'fade',trigger:'after',duration:600}}:{})});
  }
  await c.apply(id,{actor:human,ops,summary:'初稿含私人提示词'});
  const loaded=await c.loadRecipes(['base.layered-page-foundation'],agent);
  const plan=await c.designPlan(id,{actor:agent,task:'redesign',recipes:loaded.recipes.map(({id,load_token})=>({id,load_token}))});
  await c.apply(id,{actor:agent,plan_id:plan.plan_id,ops:[{op:'update_element',element_id:'line1',props:{w:118}}],summary:'调整章节标记'});
  await c.recordRecipeUse(id,{actor:agent,plan_id:plan.plan_id,recipe_id:'base.layered-page-foundation',slide_ids:['page2']});
  await c.verifyRecipeUse(id,{actor:agent,plan_id:plan.plan_id});
  await c.closeDesignPlan(id,{actor:agent,plan_id:plan.plan_id});
  for(const x of [67,90,104,67,80,87,94,82,89,94,78,84,100]){
    await c.apply(id,{actor:human,ops:[{op:'update_element',element_id:'title1',props:{x}}]});
  }
  await c.undo(id,human);
  await c.redo(id,human);
  await c.undo(id,human);
  const {deck}=await c.snapshot(id);
  const draft=await c.buildTemplate({project:id,revision:deck.revision,...sampleOptions});
  return {id,draft};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {id,draft}=await createExample(client(),process.argv[2]);
  console.log(JSON.stringify({project:id,template:draft.id,usage:draft.usage,events:draft.workflow.events,removed:draft.workflow.removed}));
}
