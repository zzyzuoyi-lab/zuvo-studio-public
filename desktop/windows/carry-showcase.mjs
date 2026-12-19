// Only copy an explicitly chosen local gallery between workspaces.
// Never put the private pack in the program directory, Git or a release zip.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createShowcase } from '../../src/showcase.js';

const validFile=/^(?:index\.json|t\d{3}(?:-[a-z]+)?\.(?:json|jpg)|m-[0-9a-f]{14}\.(?:jpg|webp|mp4))$/;
function regular(file) {
  const stat=fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || !stat.size) throw Error('Missing gallery file '+path.basename(file));
}
function directory(dir){
  const stat=fs.lstatSync(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('Expected a local workspace folder');
}

export function carryShowcase(fromHome,toHome,root) {
  if (!fromHome || !toHome || !root) throw Error('Provide the previous workspace, new workspace and application directory');
  const pack=path.resolve(fromHome,'.zppt','showcase');
  const state=path.resolve(toHome,'.zppt'), dest=path.join(state,'showcase');
  directory(pack);
  regular(path.join(pack,'index.json'));
  const index=JSON.parse(fs.readFileSync(path.join(pack,'index.json'),'utf8'));
  const files=new Set(['index.json']);
  const ids=new Set();
  for (const [key,list] of Object.entries(index)) {
    if (!/^T\d{3}$/.test(key) || !Array.isArray(list)) throw Error('Invalid local gallery index');
    for (const item of list) {
      if (!/^t\d{3}(?:-[a-z]+)?$/.test(item.id) || key!==item.id.slice(0,4).toUpperCase() ||
          typeof item.name!=='string' || ids.has(item.id)) throw Error('Invalid or duplicate study ID');
      ids.add(item.id);
      const json=item.id+'.json', jpg=item.id+'.jpg';
      regular(path.join(pack,json));
      const data=JSON.parse(fs.readFileSync(path.join(pack,json),'utf8'));
      if (!data.slides?.length || item.count!==data.slides.length) throw Error('Incorrect page count for '+item.id);
      files.add(json);files.add(jpg);
      for (const slide of data.slides) {
        const media=[slide.background?.image,...slide.elements.flatMap(e=>[e.src,e.poster])].filter(Boolean);
        for (const name of media) {
          if (typeof name!=='string' || !validFile.test(name) || !name.startsWith('m-')) throw Error('Invalid media reference');
          if (fs.existsSync(path.join(pack,name))) files.add(name);
          else regular(path.join(root,'previews','showcase',name));
        }
      }
    }
  }
  if (!ids.size) throw Error('The selected gallery is empty');
  for (const file of files) regular(path.join(pack,file));
  fs.mkdirSync(state,{recursive:true}); directory(state);
  const exists=fs.existsSync(dest);
  if (exists) directory(dest);
  const target=exists ? dest : fs.mkdtempSync(path.join(state,'showcase-import-'));
  try {
    // Refuse conflicting versions before the first write. Exact duplicates
    // are harmless and a repeated import can repair missing media.
    for (const file of files) {
      const out=path.join(target,file);
      if (!fs.existsSync(out)) continue;
      regular(out);
      if (!fs.readFileSync(out).equals(fs.readFileSync(path.join(pack,file)))) throw Error('Existing gallery differs at '+file);
    }
    for (const file of files) {
      const out=path.join(target,file);
      if (!fs.existsSync(out))fs.copyFileSync(path.join(pack,file),out,fs.constants.COPYFILE_EXCL);
    }
    if(!exists) fs.renameSync(target,dest);
  } catch(e) {
    if(!exists)fs.rmSync(target,{recursive:true,force:true});
    throw e;
  }
  const gallery=createShowcase(root,toHome);
  const visible=[...gallery.catalog().values()].flat();
  for (const id of ids) if(gallery.file(id+'.json')!==path.join(dest,id+'.json')) throw Error('Inactive study '+id);
  return {local:ids.size,files:files.size,visible:visible.length,techniques:new Set(visible.map(s=>s.id.slice(0,4))).size};
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) {
  console.log(carryShowcase(process.argv[2],process.argv[3],process.argv[4]));
}
