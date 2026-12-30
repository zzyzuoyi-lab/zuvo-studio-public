import fs from 'node:fs/promises'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {startServer} from '../engine/src/server.js'
import {client} from '../engine/src/client.js'
import {createPptMcp} from '../engine/src/mcp.js'
import {PACKAGE_VERSION} from '../engine/src/identity.js'
import {pitchAdvice,study} from '../engine/src/bridge/dsh-pitch.js'
import {creationQuestions,directPlan} from '../engine/src/runtime/creation-questions.js'
import {exportName} from '../engine/studio/export-names.js'
import {authoringGuidance} from '../engine/studio/agent-guidance.js'
import {competitionStudy} from '../engine/studio/competition-pages.js'
import {firstDraftIssues} from '../engine/src/runtime/creative.js'
import {mixture} from '../engine/src/runtime/component-evidence.js'
import {rows} from './example.js'
import {inputFile,saveDeck} from './host.js'

const actor={kind:'agent',id:'zuvo-harness'}
const identity={agent_id:actor.id,name:'Zuvo Studio for DeepSeek Harness',capabilities:['ppt_editing','visual_design'],adapter:{type:'mcp',version:PACKAGE_VERSION}}
const base='base.layered-page-foundation'
const libraryTools=new Set(['list_components','chart_design','visual_styles','powerpoint_effects','list_recipes','load_recipes','label_parts','compose_visual'])
const short=()=>randomUUID().slice(0,8)

function motionFor(intent){
  if(/拆解|设备|证据|实验|工艺|technical|prototype|evidence/i.test(intent))return 'motion.proof-index'
  if(/田野|文旅|摄影|photo|travel|纪实/i.test(intent))return 'motion.photo-deal'
  if(/题字|诗词|书法|非遗|古风|calligraphy|poetry/i.test(intent))return 'motion.ink-lettering'
  if(/时间|进度|历程|里程碑|timeline/i.test(intent))return 'motion.dot-trail-path-timeline'
  if(/图书|阅读|课程|书架|library|lesson/i.test(intent))return 'motion.book-spine'
  return 'motion.light-strip'
}

export async function openStudio(home) {
  await fs.mkdir(home,{recursive:true,mode:0o700})
  const srv=await startServer({home,port:0,host:'127.0.0.1',writeInfo:false,studio:{target_agent_id:actor.id,target_name:identity.name}})
  let openRequests=0
  srv.server.prependListener('request',(_req,res)=>{
    ++openRequests
    res.once('close',()=>{--openRequests})
  })
  const api=client(srv.info,{transport:'mcp'})
  const mcp=createPptMcp({connection:api,identity})
  const tools=new Client({name:'zuvo-harness',version:PACKAGE_VERSION})
  const [a,b]=InMemoryTransport.createLinkedPair()
  const dispose=async()=>{
    await Promise.allSettled([tools.close(),mcp.close()])
    await srv.close()
  }
  try{
    await api.register(identity)
    await mcp.connect(b)
    await tools.connect(a)
    const specs=(await tools.listTools()).tools
    const call=async(name,args)=>{
      const out=await tools.callTool({name:'zppt_'+name,arguments:args},undefined,{timeout:130000})
      const message=out.content.find(p=>p.type==='text')?.text||'{}'
      if(out.isError) throw Error(message.slice(0,1200))
      const png=out.content.find(p=>p.type==='image')
      const value=JSON.parse(message)
      return {value,...(png?{image:{data:Buffer.from(png.data,'base64'),mediaType:png.mimeType}}:{})}
    }
    const canvas=id=>srv.info.url+'/?project='+encodeURIComponent(id)
    const snapshot=async id=>(await api.snapshot(id)).deck
    const show=async id=>{
      const deck=await snapshot(id)
      const active=srv.store.get(id).design.plans.findLast(p=>p.agent_id===actor.id&&p.status==='open')
      return {project:id,title:deck.title,canvas:canvas(id),revision:deck.revision,competition:!!deck.theme.competition,
        plan_id:active?.id,techniques:active?.recipes.map(r=>r.id),
        slides:deck.slides.map(({id,title,elements})=>({id,title,count:elements.length}))}
    }
    const mismatch=()=>{throw Error('The canvas changed. Read the latest revision before editing again.')}
    const check=async(id,rev)=>{
      const deck=await snapshot(id)
      if(rev!==deck.revision)mismatch()
      return deck
    }

    async function plan(id,{recipes,beats,still,intent,task,brief}){
      const deck=await snapshot(id)
      if(!deck.slides.length && !brief)brief=srv.store.get(id).design.plans.findLast(p=>p.agent_id===actor.id&&p.brief)?.brief
      if(brief?.delivery==='静态 PPTX')still=true
      const preferred=deck.theme.motion_recipe
      const ids=recipes?.length?recipes:still?[base]:[base,preferred?.id||preferred?.recipe_id||(typeof preferred==='string'?preferred:motionFor(intent||deck.title))]
      const loaded=await api.loadRecipes(ids,actor)
      const motion_plan=still?undefined:{rhythm:'measured',layers:['structure','subject','emphasis'],slides:
        (beats?.length?beats:['先给判断，再展示支持它的材料']).map((beat,i)=>({page:i+1,beat,carry:'transition',layers:['subject','emphasis']}))}
      const receipt=await api.designPlan(id,{actor,task:task||(deck.slides.length?'new_slides':'new_deck'),
        brief,intent:intent||deck.title,static:!!still,recipes:loaded.recipes.map(({id,load_token})=>({id,load_token})),motion_plan})
      return {plan_id:receipt.plan_id,recipes:ids,revision:deck.revision,component_policy:receipt.component_policy,stage_rule:receipt.stage_rule}
    }

    async function apply(id,args){
      const {plan_id,revision,stage,component,ops,visual_stage}=args
      const batch={plan_id,base_revision:revision,stage:stage||'排版',wait_for_render:false}
      await check(id,revision)
      if([!!component,!!ops,!!visual_stage].filter(Boolean).length!==1)throw Error('Choose exactly one of component, ops or visual_stage.')
      const result=component?await call('add_component',{...component,...batch,project:id}):
        await call('apply_ops',{project:id,...batch,ops:ops||[],visual_stage})
      return {project:id,canvas:canvas(id),revision:result.value.revision,
        ...(component?{slide:component.slide_id,objects:result.value.elements?.length}:{}),
        ...(result.value.cover_warnings?.length?{cover_warnings:result.value.cover_warnings}:{}),
        ...(result.value.issues?.length?{issues:result.value.issues.slice(0,8)}:{})}
    }

    async function demo(id,signal){
      const cards=competitionStudy()
      const {plan_id,recipes}=await plan(id,{
        brief:{purpose:'演示内置稻尺案例',competition:true,evidence:'仅使用案例中的示例数据',length:'四页',media:'仅用内置素材',delivery:'可编辑 PPTX 和动画'},
        intent:'稻尺 · 方案和经营假设演算',recipes:[base,'motion.light-strip','motion.proof-index'],
        beats:cards.pages.map(p=>p.title)})
      let revision=0
      const edit=async input=>{
        signal?.throwIfAborted()
        const res=await apply(id,{...input,plan_id,revision})
        revision=res.revision
      }
      await edit({stage:'选择案例字体与竞赛模式',ops:[{op:'set_deck',props:{theme:{...cards.theme,competition:true}}}]})
      for(const [i,[kind,tab,,data]] of rows.entries()){
        const slide_id='s'+(i+1)
        await edit({stage:tab,component:{slide_id,kind:'jury-'+kind,id:'study'+i,add_slide:true,
          data:{...data,brand:'稻尺',theme:'blue',page:i+1,total:rows.length}}})
        if(!i) {
          await edit({stage:'副题引线',component:{slide_id,kind:'part-fading-rule',id:'rule',background:false,data:{x:52,y:507,w:488,accent:'B97722',reverse:true}}})
          await edit({stage:'稻田水纹',component:{slide_id,kind:'part-lake-ripples',id:'water',background:false,data:{x:28,y:666,w:218,accent:'FFFFFF'}}})
        }
        await edit({stage:'页面标题与转场',ops:[{op:'set_slide',slide_id,props:{title:cards.pages[i].title,...(i?{transition:{kind:i===1?'push':'fade',duration:550,...(i===1?{direction:'left'}:{})}}:{})}}]})
      }
      // The source gallery shows 4 pages of a longer pitch. Give this
      // standalone deck four live chapter links instead of five placeholders.
      for(const [i,s] of (await snapshot(id)).slides.entries()){
        if(!i)continue
        const nav=[]
        for(const e of s.elements){
          if(e.x<199||e.x>=1139||e.y>45) continue
          const slot=Math.floor((e.x-199)/188)
          if(slot===4){nav.push({op:'delete_element',element_id:e.id});continue}
          const next='s'+(slot+1)
          const targetX=199+235*slot
          const props=e.type==='text'
            ? {x:targetX+20,w:205,text:['项目封面','工单流程','设备拆解','经营测算'][slot]}
            : e.h===4?{x:targetX+7,w:209}:{x:targetX,w:245}
          if(next!==s.id&&e.h>10)props.link={slide:next}
          nav.push({op:'update_element',element_id:e.id,props})
        }
        await edit({stage:'四页案例的章节跳转',ops:nav})
      }
      const targets=[['s1','s2','s3','s4'],['s2'],['s3']]
      for(const [i,recipe_id] of recipes.entries())await api.recordRecipeUse(id,{actor,plan_id,recipe_id,slide_ids:targets[i]})
      const report=await api.verifyRecipeUse(id,{actor,plan_id})
      return {...await show(id),plan_id,recipes:report.recipes,example:'Fictional data. Replace assumptions, artwork and labels when adapting.'}
    }

    async function assess(id) {
      const check=await api.validate(id)
      const project=srv.store.get(id)
      const plans=project.design.plans.filter(p=>p.status==='open'&&p.agent_id===actor.id)
      const draft=plans.find(p=>p.task==='new_deck')
      if(!draft)return check
      const current=plans.at(-1)
      const request={first_draft:true,instruction:[...new Set([draft.intent,current.intent]),current.static?'static deck':''].join(' ')}
      const issues=firstDraftIssues(project,request,current)
      const components=plans.flatMap(p=>p.components||[])
      const evidence={...draft,components,revisions:plans.flatMap(p=>p.revisions||[])}
      if(!mixture(project.deck,evidence,project.events).ready){
        issues.push({code:'COMPONENT_PAIR',message:'同页搭配不同组件或两组结构不同的可见图文对象。可用 zuvo_library 的 list_components 查询 part- 或 mix-，再用 zuvo_edit 添加。'})
      }
      if(!current.applications.some(a=>a.verified)){
        issues.push({code:'RECIPE_REQUIRED',message:'在 zuvo_review 中传入 plan_id 和 used，将实际使用的技法对应到页面 ID，完成复核。'})
      }
      return {...check,ok:check.ok&&!issues.length,issues:[...check.issues,...issues]}
    }

    async function handle(tool,x,ctx,exec){
      const id=x.project,signal=exec.signal
      if(tool==='zuvo_deck'){
        if(x.action==='questions')return creationQuestions
        if(x.action==='create'){
          // Collect the brief before allocating a project. Use the same checks as direct MCP.
          const answers={...x.brief}
          if(x.competition!==undefined)answers.competition=x.competition
          try{
            const {brief}=directPlan({task:'new_deck',brief:answers},'mcp')
            x={...x,brief,competition:brief.competition}
          }catch(e){
            if(e.code!=='BRIEF_REQUIRED')throw e
            return {status:'needs_input',...e.details}
          }
        }
        if(x.action==='list')return {projects:(await api.projects()).projects.map(({id,title,slides,revision})=>({id,title,slides,revision}))}
        if(['create','demo','import'].includes(x.action)){
          const p=id||'deck-'+short()
          const title=x.title||(x.action==='demo'?'稻尺 · 国赛路演示例':x.action==='import'?path.basename(x.file||'').replace(/\.pptx$/i,''):'演示文稿')
          if(x.action==='import'){
            if(!x.file)throw Error('Import requires a workspace-relative .pptx file.')
            const data=await inputFile(ctx,exec,x.file,'pptx')
            await api.importPptx(path.basename(x.file),data,{id:p,title})
          }else await api.create(p,title)
          if(x.action==='demo')return demo(p,signal)
          const pg=await plan(p,{...x,...(x.action==='import'?{task:'post_import_edit'}:{})})
          if(x.competition){
            await apply(p,{...pg,stage:'国赛路演',ops:[{op:'set_deck',props:{theme:{competition:true}}}]})
          }
          return {...pg,...await show(p),next:'Use zuvo_library guidance first. Read component_policy and stage_rule. Pick photos or native chart evidence. Plan one beat per slide. After zuvo_edit use zuvo_review with slide_id to inspect each slide. Pass used only for actual recipe mappings. Report failed checks without using Computer Use.',...(x.competition?{competitionGuide:'查 jury- 八种版式。按题材选图、字体与构图。可按需用 pitch_reference 查看公开参考页的图文结构，不能照搬原文、数据和配图。流程图突出交接责任，拆解图引线指向实物，测算页保留口径和原生图表。'}:{})}
        }
        if(!id)throw Error('Specify project from zuvo_deck list.')
        if(x.action==='plan')return plan(id,x)
        if(x.action==='undo'){
          await check(id,x.revision)
          await api.undo(id,actor)
          return show(id)
        }
        if(x.slide_id) return (await call('get_deck',{project:id,slide_id:x.slide_id})).value
        return show(id)
      }
      if(tool==='zuvo_library'){
        const method=x.method
        if(method==='guidance')return {guide:authoringGuidance,competition:'用 jury- 查找八种排法。先确认评委的关键问题，把设备、方法、数据和对照贴近论据。参考页只学图文关系。'}
        if(method==='pitch_reference'){
          if(!id||!(await snapshot(id)).theme.competition||!x.online)throw Error('Public samples require a competition project and explicit online access.')
          const content=await study(null,x.args||{})
          const picture=content.find(c=>c.type==='image')
          return {guide:JSON.parse(content[0].text),...(picture?{image:{data:Buffer.from(picture.data,'base64')}}:{})}
        }
        if(!libraryTools.has(method))throw Error('Unknown library tool')
        const spec=specs.find(t=>t.name==='zppt_'+method)
        if(x.schema)return {tool:method,description:spec.description,parameters:spec.inputSchema}
        const args={...x.args}
        for(const k of ['project','job_id','actor'])delete args[k]
        if(method==='list_components'&&!args.query)args.query='jury-'
        const r=await call(method,{...args,...(id?{project:id}:{})})
        if(method==='load_recipes')for(const rec of r.value.recipes||[]) delete rec.load_token
        return r
      }
      if(tool==='zuvo_asset'){
        await snapshot(id)
        if(x.file) {
          const bytes=await inputFile(ctx,exec,x.file,'image')
          return api.addImage(id,{name:path.basename(x.file),data:bytes.toString('base64'),provenance:{kind:'user',source:'Harness workspace'}})
        }
        if(!x.online||!x.query)throw Error('Choose a local image, or enable online for an authorized photo search.')
        return (await call('pick_image',{project:id,query:x.query,source:x.source||'all',min_width:x.min_width||1200})).value
      }
      if(tool==='zuvo_edit')return apply(id,x)
      if(tool==='zuvo_review'){
        const deck=await snapshot(id)
        const out={revision:deck.revision,canvas:canvas(id)}
        if(deck.theme.competition)out.advice=pitchAdvice({deck})
        if(x.plan_id){
          for(const [recipe_id,slide_ids] of Object.entries(x.used||{})){
            await api.recordRecipeUse(id,{actor,plan_id:x.plan_id,recipe_id,slide_ids})
          }
          out.recipes=(await api.verifyRecipeUse(id,{actor,plan_id:x.plan_id})).recipes
        }
        Object.assign(out,await assess(id))
        if(x.slide_id){
          const s=deck.slides.find(s=>s.id===x.slide_id)
          if(!s)throw Error('Unknown slide')
          out.slide=x.slide_id
          out.image={data:await api.render(id,x.slide_id)}
          if(x.visual)out.visual=await api.visualReview(id,{slides:[x.slide_id]})
          if((await snapshot(id)).revision!==deck.revision)mismatch()
        }
        return out
      }
      if(tool==='zuvo_export'){
        const deck=await check(id,x.revision)
        if(!deck.slides.length)throw Error('Add content before exporting.')
        const review=await assess(id)
        if(!review.ok)return {exported:false,revision:deck.revision,issues:review.issues,canvas:canvas(id)}
        const {findChrome}=await import('../engine/src/render/screenshot.js')
        const visual=[]
        if(findChrome()){
          for(let i=0;i<deck.slides.length;i+=4){
            signal?.throwIfAborted()
            const pages=deck.slides.slice(i,i+4).map(s=>s.id)
            const report=await api.visualReview(id,{slides:pages})
            if(report.revision!==x.revision)mismatch()
            for(const page of report.pages)visual.push(...page.issues)
          }
          const blocked=visual.filter(q=>q.code==='TABLE_OVERFLOW'||q.level==='error')
          if(blocked.length)return {exported:false,issues:blocked,canvas:canvas(id)}
        }
        await check(id,x.revision)
        const out=await api.export(id,false)
        if(out.revision!==deck.revision)mismatch()
        signal?.throwIfAborted()
        const name=x.filename||exportName(deck.title,'pptx')
        const saved=await saveDeck(ctx,exec,out.file,name)
        return {exported:true,project:id,slides:deck.slides.length,...saved,bytes:out.bytes,revision:out.revision,issues:review.issues,visual:findChrome()?visual.slice(0,20):null,canvas:canvas(id)}
      }
      throw Error('Unknown command')
    }
    return {handle,dispose,listening:()=>srv.server.listening,busy:()=>openRequests>0 || [...srv.store.projects.values()].some(p=>p.jobs.some(j=>['running','claimed','queued','assigned','blocked'].includes(j.status)))}
  }catch(e){await dispose();throw e}
}
