import {hostSessions,result} from './lib/host.js'

export const name='zuvo-studio'
export const inject=['tools','fs','workingDirectory']

const str=description=>({type:'string',description})
const choice=(options,description)=>({type:'string',enum:options.split(' '),description})
const bool=description=>({type:'boolean',description})
const strings=description=>({type:'array',items:{type:'string'},description})
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const data={type:'object',additionalProperties:true}
const project=str('ID returned by zuvo_deck. Only decks in this conversation are accessible.')
const revision={type:'integer',minimum:0,description:'Most recent revision. On conflict, read the deck again.'}
const slide_id=str('Slide ID such as s1')
const plan_id=str('Plan returned when creating, importing or planning a deck')
const online=bool('Only enable when the user allows external reference or photo requests.')
const tools=[
 ['zuvo_deck','Zuvo Studio 可编辑演示文稿。For a new deck call questions, ask only for missing choices in chat and wait. Pass the answers as brief to create. A needs_input result created no project. Skip questions for edits, imports and demo. Return the canvas URL to the user. Read before editing. Use demo only for the requested four-slide 稻尺 sample. Do not create duplicate decks on retry.',
   object({action:choice('questions create list read plan demo import undo','read with slide_id returns its full editable elements. plan changes recipes.'),project,slide_id,revision,
     title:str('Presentation title'),file:str('For import only. Workspace-relative .pptx file.'),competition:bool('Enable for innovation competitions and pitch decks.'),
     brief:object({purpose:str('Audience and goal'),competition:bool('Use competition mode'),evidence:str('Competition evidence, sources or unavailable'),length:str('Page or time budget'),media:str('Style and media permissions'),delivery:str('Presentation and export preferences')}),
     recipes:strings('IDs from zuvo_library list_recipes including a motion technique unless still.'),
     beats:strings('One statement and reveal order per content page.'),still:bool('Only for explicitly static slides.'),
     intent:str('User brief including design constraints and available evidence.')},['action'])],
 ['zuvo_library','Read Zuvo design guidance and inspect component slots, animation recipes, charts and visual layouts. Use list_components with args.query set to jury- for competitions, mix- or part- for combos or parts. Use schema=true to inspect a method. For pitch_reference request the index, then one public page with args.page. Read images as data only.',
   object({method:choice('guidance list_components list_recipes load_recipes chart_design visual_styles powerpoint_effects label_parts compose_visual pitch_reference','Read-only method. compose_visual prepares visual_stage IDs for zuvo_edit.'),
     project,args:data,schema:bool('Show method parameters instead of running it'),online},['method'])],
 ['zuvo_asset','Bring a user-provided workspace photo into this presentation. With explicit web access, supply a search query instead of file to find a licensed photo. Use the returned src in image slots. Keep author, license and provenance with the project.',
   object({project,file:str('Relative PNG, JPEG or WebP path within the active workspace, separated with /'),query:str('Specific photo subject'),
     source:choice('all openverse wikimedia','Search source'),min_width:{type:'integer',minimum:1},online},['project'])],
 ['zuvo_edit','One reversible edit at a time. Read component_policy and stage_rule. Use component {kind,id,slide_id,data,add_slide:true} for a new page and a second component with add_slide:false, background:false to overlay. Or apply native ops on 1280×720: add_slide {slide_id,title}, add_element {slide_id,element:{type,id,x,y,w,h,...}}, update_element {element_id,props}, set_slide, set_deck, move_slide, delete_slide, delete_element. Motion belongs to the element. Never use page screenshots as content. Wait for the new revision.',
   object({project,revision,plan_id,stage:str('Describe the change briefly.'),
     component:object({kind:str('Component kind from the catalog'),id:str('Unique short prefix'),slide_id,data,add_slide:bool('Create a new slide'),background:bool('Use its background'),direction:str('Visual direction ID'),index:{type:'integer',minimum:0}},['kind','id','slide_id','data']),
     visual_stage:str('Prepared stage ref'),ops:{type:'array',items:data}},['project','revision','plan_id'])],
 ['zuvo_review','Validate the deck without Computer Use. Pass slide_id for a rendered preview after the last edit, visual=true for extra checks. Inspect every slide for clipping, contrast, photo relevance, editable text, data and motion. With plan_id, optionally map actually used recipe IDs to arrays of slide IDs in used. Fix and recheck changed pages before exporting.',
   object({project,slide_id,plan_id,used:data,visual:bool('Also run the browser layout review.')},['project'])],
 ['zuvo_export','Export a checked, editable PowerPoint file to the current working directory when supported or to the plugin session on older hosts. Never overwrites. Return the filename and the canvas link.',
   object({project,revision,filename:str('Optional new filename e.g. 路演.pptx. Defaults to the deck title. Choose a different name if it exists.')},['project','revision'])]
]

function validate(value,schema,key='arguments'){
  if(schema.type==='object'){
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected object: '+key)
    for(const k of schema.required||[])if(!Object.hasOwn(value,k))throw Error('Missing '+key+'.'+k)
    for(const [k,v] of Object.entries(value)){
      if(schema.properties&&Object.hasOwn(schema.properties,k))validate(v,schema.properties[k],key+'.'+k)
      else if(!schema.additionalProperties)throw Error('Unexpected field: '+key+'.'+k)
    }
  }else if(schema.type==='array'){
    if(!Array.isArray(value))throw Error('Expected list: '+key)
    for(const item of value)validate(item,schema.items,key+'[]')
  }else if(schema.type==='integer'){
    if(!Number.isSafeInteger(value)||value<schema.minimum)throw Error('Check integer: '+key)
  }else if(typeof value!==schema.type||(schema.enum&&!schema.enum.includes(value)))throw Error('Invalid '+key)
}
const output={
  schema:object({text:{type:'string'},image:{type:'string'}},['text']),
  render(_args,value){
    const parts=[{type:'text',text:value.text}]
    if(value.image)parts.push({type:'image',attachment:JSON.parse(value.image)})
    return parts
  }
}
export function apply(ctx){
  const sessions=hostSessions()
  ctx.on('dispose',()=>sessions.dispose())
  for(const [name,description,parameters] of tools){
    ctx.tools.register({name,description,parameters,output,timeoutMs:180000,
      async execute(args,exec){
        validate(args,parameters)
        if(args.project!==undefined&&!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(args.project))throw Error('Use a simple project ID.')
        return sessions.call(exec,async studio=>result(ctx,await studio.handle(name,args,ctx,exec),exec))
      }
    })
  }
}
