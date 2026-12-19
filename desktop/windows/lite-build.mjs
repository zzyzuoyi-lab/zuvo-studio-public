import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root=fileURLToPath(new URL('../../',import.meta.url));
if(!process.argv[2])throw Error('Provide a new output folder.');
const out=path.resolve(process.argv[2]);
if (fs.existsSync(out))throw Error('Choose an unused output folder.');
fs.mkdirSync(out,{recursive:true});
for (const part of ['src','bin','studio','previews/showcase','skills/zuoyi-ppt','package.json','package-lock.json','LICENSE','THIRD_PARTY_NOTICES.md',
  'desktop/windows/portable.mjs','desktop/windows/carry-showcase.mjs','docs/learning/ppt-tutorials/reproduction/manifest.json']) {
  const src=path.join(root,part);
  fs.cpSync(src,path.join(out,part),{recursive:true,filter:f=>!['.git','.env','.zppt','projects','__pycache__','typefaces'].includes(path.basename(f))});
}
const dir=path.join(out,'studio/typefaces');
fs.mkdirSync(dir,{recursive:true});
// The selected studies use these families for their original typography.
// Copy the font together with its OFL. Do not fall back to platform defaults.
const {bundledFaces}=await import('../../studio/typefaces/catalog.js');
const galleryFonts=new Set(['Bangers','Bebas Neue','Monoton','Ma Shan Zheng','ZCOOL XiaoWei','Smiley Sans Oblique','Zhi Mang Xing','ZCOOL QingKe HuangYou']);
for(const f of bundledFaces)if(f.lite)galleryFonts.add(f.face);
const faces=bundledFaces.filter(f=>galleryFonts.has(f.face));
if (faces.length!==galleryFonts.size) throw Error('Missing gallery typefaces');
for (const face of faces) {
  const folder=path.dirname(face.file);
  fs.cpSync(path.join(root,'studio/typefaces',folder),path.join(dir,folder),{recursive:true});
}
fs.writeFileSync(path.join(dir,'catalog.js'),'export const bundledFaces='+JSON.stringify(faces)+';\n');
// Only installed production dependencies. Neither project data nor SDK build sources are shipped.
const {packages}=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json')));
for(const [key,meta] of Object.entries(packages)){
  if(!key.startsWith('node_modules/')||meta.dev)continue;
  const folder=path.join(root,key);
  if(!fs.existsSync(folder)){if(meta.optional)continue;throw Error(key+' is missing');}
  fs.cpSync(folder,path.join(out,key),{recursive:true,filter:f=>{
    const name=path.basename(f);
    if (fs.lstatSync(f).isSymbolicLink())throw Error('Unexpected symlink: '+f);
    return !['node_modules','.git','.bin','__tests__','.env'].includes(name) && !/\.map$|\.d\.[cm]?ts$/i.test(name);
  }});
}
for(const [file,cmd] of [['Start Zuvo.cmd','start'],['Stop Zuvo.cmd','stop']]){
  const lines=['@echo off','setlocal','cd /d "%~dp0"','set "NODE_OPTIONS="','set "NODE_PATH="','set "NODE_COMPILE_CACHE="',
    `node.exe -e "process.exit(parseInt(process.versions.node,10) >= 20 ? 0 : 1)"`,
    'if errorlevel 1 (echo Zuvo Lite requires Node.js 20 or later. & pause & exit /b 1)',
    'node.exe desktop\\windows\\portable.mjs '+cmd,'if errorlevel 1 pause','endlocal',''];
  fs.writeFileSync(path.join(out,file),lines.join('\r\n'));
}
