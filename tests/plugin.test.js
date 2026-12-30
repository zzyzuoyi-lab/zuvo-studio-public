import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import JSZip from 'jszip'
import {apply} from '../index.js'
import {homeFor} from '../lib/host.js'
import {findChrome} from '../engine/src/render/screenshot.js'

const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'zuvo-plugin-'))
process.env.DSH_HOME=path.join(tmp,'harness')
async function mount(t,legacy=false) {
  const folder=await fs.mkdtemp(path.join(tmp,'user-'))
  const set=new Map(),saved=[]
  const ctx={
    tools:{register(t){assert(!set.has(t.name)); set.set(t.name,t)}},
    on(event,fn){if(event==='dispose')this.end=fn},
    get(k){if(k==='attachments')return {saveImage:async({data,mediaType})=>{
      saved.push(data);return {attachmentId:'img'+saved.length,mediaType,bytes:data.length}
    }}},
    workingDirectory:{get(){return folder}},
    fs:{
      async resolve(p,{cwd}){return {displayPath:path.resolve(cwd,p)}},
      async readBytes(p){return fs.readFile(p.displayPath)},
      ...(legacy?{}:{async writeBytes(p,data,intent){
        assert.equal(intent.kind,'createIfAbsent')
        await fs.writeFile(p.displayPath,data,{flag:'wx'})
      }})
    }
  }
  apply(ctx)
  t.after(async()=>await ctx.end())
  assert.equal(set.size,6)
  const session={id:path.basename(folder)}
  const call=async(tool,args,id=session.id,signal=new AbortController().signal)=>{
    const t=set.get('zuvo_'+tool)
    const val=await t.execute(args,{agent:{session:{id}},signal})
    assert.equal(t.output.render(args,val)[0].type,'text')
    return JSON.parse(val.text)
  }
  return {folder,set,ctx,call,saved}
}

test('the plugin is lazy and rejects unsupported fields and paths',async t=>{
  const {call}=await mount(t)
  await assert.rejects(call('deck',{action:'list',token:'unsafe'}),/Unexpected/)
  await assert.rejects(call('deck',{action:'read',project:'..'}),/ID/)
  await assert.rejects(call('deck',{action:'list'},'session',AbortSignal.abort()),{name:'AbortError'})
  assert.throws(()=>homeFor({agent:{}}))
  assert.notEqual(homeFor({agent:{session:{id:'one'}}}),homeFor({agent:{session:{id:'two'}}}))
  await assert.rejects(call('asset',{project:'p',file:'../photo.jpg'}))
  await assert.rejects(call('deck',{action:'import',file:'../p.pptx'}),/relative/)
  await assert.rejects(call('library',{method:'pitch_reference'}),/competition/)
})

test('new projects use native plans, revision guards and live quality checks',async t=>{
  const {call}=await mount(t)
  const questions=await call('deck',{action:'questions'})
  assert.ok(questions.questions.some(q=>q.key==='competition'))
  const brief={purpose:'观察报告',competition:true,length:'一页',media:'本地',delivery:'可编辑 PPTX'}
  const ask=await call('deck',{action:'create',title:'观察报告',brief})
  assert.equal(ask.status,'needs_input')
  assert.deepEqual(ask.missing,['evidence'])
  assert.deepEqual((await call('deck',{action:'list'})).projects,[])
  brief.evidence='暂无'
  const {project,plan_id,revision}=await call('deck',{action:'create',title:'观察报告',brief,beats:['报表']})
  const methods=await call('library',{method:'chart_design',args:{categories:['春','夏'],series:[{name:'频次',values:[4,7]}],intent:'compare'}})
  assert.equal(methods.value.element.type,'chart')
  const lookup=await call('library',{method:'list_components',args:{query:'jury-'}})
  assert.equal(lookup.value.kinds.length,8)
  const r=await call('edit',{project,plan_id,revision,ops:[{op:'add_slide',slide_id:'entry',title:'观察报告'}]})
  assert.equal(r.revision,revision+1)
  await assert.rejects(call('edit',{project,plan_id,revision,ops:[{op:'delete_slide',slide_id:'entry'}]}),/changed/)
  assert.equal((await call('deck',{action:'list'},'another-session')).projects.length,0)
  const res=await call('export',{project,revision:r.revision})
  assert.equal(res.exported,false)
  assert(res.issues.some(e=>e.code==='COMPONENT_PAIR'))
  assert(res.issues.some(e=>e.code==='SUBJECT_IMAGE_MISSING'))
  assert(res.issues.some(e=>e.code==='RECIPE_REQUIRED'))
  const undone=await call('deck',{action:'undo',project,revision:r.revision})
  assert.equal(undone.slides.length,0)
})

test('photo collections announce the exemption and keep a local PNG when attachments are unavailable',async t=>{
  const {call,ctx,folder}=await mount(t)
  const brief={purpose:'摄影集',competition:false,length:'一页',media:'本地',delivery:'静态 PPTX'}
  const plan=await call('deck',{action:'create',title:'摄影集',brief})
  assert.equal(plan.component_policy.required,false)
  assert.match(plan.stage_rule,/fontFace/)
  assert.ok(!plan.next.includes('combine two visible built-in components'))
  const {project,plan_id,revision}=plan
  await call('edit',{project,plan_id,revision,ops:[{op:'add_slide',slide_id:'s1',background:'22AA66'}]})
  if(!findChrome())return t.skip('Chromium required for review')
  ctx.get=()=>undefined
  const report=await call('review',{project,slide_id:'s1'})
  assert.ok(!report.issues.some(x=>['COMPONENT_PAIR','COMPONENT_COMBINATION_REQUIRED'].includes(x.code)))
  assert.equal(report.preview.location,'plugin')
  const data=await fs.readFile(report.preview.file)
  assert.equal(data.readUInt32BE(16),1280)
  assert.equal(path.dirname(report.preview.file),path.join(homeFor({agent:{session:{id:path.basename(folder)}}}),'previews'))
  const repeated=await call('review',{project,slide_id:'s1'})
  assert.equal(repeated.preview.file,report.preview.file)
})

test('four-page live example, native edit, rendered preview, Office export and reimport',async t=>{
  const {call,saved,folder}=await mount(t)
  const demo=await call('deck',{action:'demo',project:'rice'})
  assert.equal(demo.slides.length,4)
  for(const {id} of demo.slides.slice(1)){
    const {slide}=await call('deck',{project:demo.project,action:'read',slide_id:id})
    assert.deepEqual(new Set(slide.elements.flatMap(e=>e.link?[e.link.slide]:[])),new Set(demo.slides.map(s=>s.id).filter(key=>key!==id)))
  }
  assert(demo.recipes.every(r=>r.verified))
  const {project,revision,plan_id}=demo
  const html=await (await fetch(demo.canvas)).text()
  assert(html.includes('Zuvo Studio'))
  const s=await call('deck',{project,action:'read',slide_id:'s1'})
  const title=s.slide.elements.find(e=>e.type==='text'&&e.text.includes('一场风雨'))
  const edited=await call('edit',{project,revision,plan_id,ops:[{op:'update_element',element_id:title.id,props:{text:'雨停之后，哪块田先收？'}}]})
  const report=await call('review',{project,plan_id,...(findChrome()?{slide_id:'s1',visual:true}:{})})
  assert.equal(report.ok,true,JSON.stringify(report.issues))
  if(findChrome())assert.equal(saved[0].subarray(1,4).toString(),'PNG')
  const filename='路演.pptx'
  const delivery=await call('export',{project,revision:edited.revision,filename})
  assert.equal(delivery.file,path.join(folder,filename))
  const bytes=await fs.readFile(delivery.file),z=await JSZip.loadAsync(bytes)
  assert((await z.file('ppt/slides/slide1.xml').async('text')).includes('雨停之后'))
  assert((await z.file('ppt/slides/slide4.xml').async('text')).includes('<a:tbl>'))
  assert(z.file(/ppt\/charts\/chart\d+\.xml$/).length)
  assert(z.file(/ppt\/embeddings\/.*\.xlsx$/).length)
  assert((await z.file('ppt/slides/slide2.xml').async('text')).includes('p:timing'))
  await assert.rejects(call('export',{project,revision:edited.revision,filename}),/EEXIST/)
  assert.deepEqual(await fs.readFile(delivery.file),bytes)
  const second=await call('deck',{action:'import',project:'roundtrip',file:filename})
  assert.equal(second.slides.length,4)
})

test('a host without writeBytes delivers to its plugin session only',async t=>{
  const {call,folder}=await mount(t,true)
  const {project,revision}=await call('deck',{action:'demo'})
  await assert.rejects(call('export',{project,revision,filename:'../oops.pptx'}),/filename/)
  const delivered=await call('export',{project,revision})
  assert.equal(delivered.location,'plugin')
  assert.equal(path.basename(delivered.file),'稻尺 · 国赛路演示例.pptx')
  assert((await fs.stat(delivered.file)).size>100000)
  assert.deepEqual(await fs.readdir(folder),[])
})
