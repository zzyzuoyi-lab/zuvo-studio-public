// Each Harness session owns its own project namespace. The agent never supplies
// a filesystem root, a TCP endpoint, a shell command, or a Studio credential.
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {exportName} from '../engine/studio/export-names.js'

const timerMs = 90 * 60 * 1000
const hash = value => createHash('sha256').update(value).digest('hex')

export function homeFor(exec) {
  const id=exec.agent?.session?.id
  if(typeof id!=='string'||!id) throw Error('Use Zuvo Studio from a Harness conversation.')
  const home=process.env.DSH_HOME || path.join(os.homedir(),'.dsh')
  if(!path.isAbsolute(home))throw Error('DSH_HOME must be absolute')
  return path.join(home,'plugins-data','dsh-plugin-zuvo-studio','decks',hash(id))
}

export function hostSessions() {
  const hosts=new Map()
  let disposed=false
  async function close(key,entry) {
    clearTimeout(entry.timer)
    if(hosts.get(key)===entry) hosts.delete(key)
    await entry.tail
    await entry.runtime?.dispose()
  }
  function later(key,entry){
    clearTimeout(entry.timer)
    entry.timer=setTimeout(()=>{
      if(entry.runtime?.busy()) {later(key,entry);return}
      close(key,entry).catch(()=>{})
    },timerMs)
    entry.timer.unref()
  }
  return {
    async call(exec,operation) {
      if(disposed) throw Error('Zuvo Studio is disabled')
      exec.signal?.throwIfAborted()
      const key=homeFor(exec)
      if(!hosts.has(key)) hosts.set(key,{tail:Promise.resolve()})
      const entry=hosts.get(key)
      clearTimeout(entry.timer)
      const run=entry.tail.then(async()=>{
        exec.signal?.throwIfAborted()
        if(disposed) throw Error('Zuvo Studio is disabled')
        if(entry.runtime&&!entry.runtime.listening()){
          await entry.runtime.dispose()
          entry.runtime=null
        }
        if(!entry.runtime) {
          const {openStudio}=await import('./studio.js')
          entry.runtime=await openStudio(key)
        }
        exec.signal?.throwIfAborted()
        const result=await operation(entry.runtime)
        exec.signal?.throwIfAborted()
        return result
      })
      entry.tail=run.catch(()=>{})
      const tail=entry.tail
      try{return await run}
      finally{if(!disposed&&entry.tail===tail)later(key,entry)}
    },
    async dispose() {
      disposed=true
      await Promise.all([...hosts].map(([key,v])=>close(key,v)))
    }
  }
}

async function localFile(ctx,exec,name) {
  const cwd=ctx.workingDirectory.get(exec.agent.session)
  if(!cwd || !path.isAbsolute(cwd))throw Error('Select a local directory in Harness.')
  if(typeof name!=='string'||!name||name.length>320||/[:\x00-\x1f\\]/.test(name)||path.isAbsolute(name)||
    name.split('/').some(s=>!s||s.startsWith('.')||s.trim()!==s||s.endsWith('.')))throw Error('Use a relative path below the current working directory, with / as the separator.')
  const target=await ctx.fs.resolve(name,{cwd,signal:exec.signal})
  const relative=path.relative(cwd,target.displayPath)
  if(!path.isAbsolute(target.displayPath)||!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('The resolved file must stay in the active working directory.')
  return target
}
export async function inputFile(ctx,exec,name,type){
  if(type==='pptx'?!/\.pptx$/i.test(name):!/\.(png|jpe?g|webp)$/i.test(name))throw Error('Select a supported file type.')
  const target=await localFile(ctx,exec,name)
  return Buffer.from(await ctx.fs.readBytes(target,exec.signal,type==='pptx'?64*1024*1024:24*1024*1024))
}

export async function saveDeck(ctx,exec,source,name){
  if(typeof name!=='string'||!/^.+\.pptx$/iu.test(name)||exportName(name,'pptx')!==name.replace(/\.pptx$/i,'.pptx'))throw Error('Use a simple .pptx filename without directories.')
  // Harness 0.2.2-rc.1 accepts binary reads but not binary workspace writes.
  // Keep such exports in the plugin-owned session. A workspace denial on
  // hosts with writeBytes is always propagated, never retried via node:fs.
  if(typeof ctx.fs.writeBytes!=='function'){
    const folder=path.join(homeFor(exec),'exports')
    await fs.mkdir(folder,{recursive:true,mode:0o700})
    const file=path.join(folder,name)
    const bytes=await fs.readFile(source,{signal:exec.signal})
    await fs.writeFile(file,bytes,{flag:'wx',mode:0o600,signal:exec.signal})
    return {file,location:'plugin',hint:'Open this file locally, or use Export on the canvas to download a copy.'}
  }
  const target=await localFile(ctx,exec,name)
  const bytes=await fs.readFile(source,{signal:exec.signal})
  await ctx.fs.writeBytes(target,bytes,{kind:'createIfAbsent'},exec.signal)
  return {file:target.displayPath,location:'workspace'}
}

export async function result(ctx,payload,exec) {
  const {image,...rest}=payload
  if(image){
    const attachments=ctx.get('attachments')
    if(attachments?.saveImage){
      const attachment=await attachments.saveImage({data:image.data,mediaType:image.mediaType||'image/png',name:'zuvo-slide.png'})
      return {text:JSON.stringify(rest),image:JSON.stringify(attachment)}
    }
    // The review PNG has already been generated. Keep a session-local copy
    // on older hosts that cannot return an image attachment.
    if(exec&&rest.slide&&(!image.mediaType||image.mediaType==='image/png')){
      const folder=path.join(homeFor(exec),'previews')
      await fs.mkdir(folder,{recursive:true,mode:0o700})
      const digest=createHash('sha256').update(image.data).digest('hex')
      const file=path.join(folder,digest+'.png')
      try{await fs.writeFile(file,image.data,{flag:'wx',mode:0o600,signal:exec.signal})}
      catch(e){
        if(e.code!=='EEXIST'||!(await fs.lstat(file)).isFile()||!(await fs.readFile(file)).equals(image.data))throw e
      }
      rest.preview={file,location:'plugin',mediaType:'image/png',hint:'Use the authorized local image reader. If unavailable, report that visual review is pending. Do not operate the desktop.'}
    }else rest.preview='Image attachments are unavailable in this profile. Visual review is still pending.'
  }
  return {text:JSON.stringify(rest)}
}
