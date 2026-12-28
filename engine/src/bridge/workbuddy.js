// WorkBuddy's desktop installer ships a Node CLI inside the application.
// Launch that entry directly. Passing -p to the Electron GUI opens a window.
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const editions=[
  {exe:'WorkBuddy.exe', name:'WorkBuddy', folder:'.workbuddy'},
  {exe:'WorkBuddyAI.exe', name:'WorkBuddy AI', folder:'.workbuddy-ai'},
];
const fileExists=file=>{
  try { return fs.statSync(file).isFile(); } catch { return false; }
};
const json=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const cliRoot=path.join('resources','app.asar.unpacked','cli');
const editionOf=file=>{
  const name=path.basename(file).toLowerCase().replace(/\.(?:app|exe)$/,'').replace(/[ -]/g,'');
  return editions.find(e=>e.name.toLowerCase().replace(' ','')===name);
};

export function desktopWorkBuddy(file,env) {
  if(!file || !path.isAbsolute(file) || /^[\\/]{2}/.test(file))return null;
  const mac=/\.app$/i.test(file);
  if(!fileExists(mac?path.join(file,'Contents','Info.plist'):file))return null;
  const edition=editionOf(file);
  if(!edition)return null;
  const dir=mac?path.join(file,'Contents','Resources','app.asar.unpacked','cli'):path.join(path.dirname(file),cliRoot);
  const productFile=path.join(dir,'product.json');
  const desktop={source:'desktop',product:edition.name};
  try {
    const product=json(productFile), pkg=json(path.join(dir,'package.json'));
    const entry=path.join(dir,'bin','codebuddy');
    const profile=process.platform==='win32'?env.USERPROFILE||env.HOME:env.HOME;
    if (!profile || !path.isAbsolute(profile) || product.productName!==edition.name ||
        product.dataFolderName!==edition.folder || !['@genie/agent-cli','@tencent-ai/codebuddy-code'].includes(pkg.name) ||
        !fileExists(entry) || !fileExists(path.join(dir,'dist','codebuddy-headless.js')))
      return {desktop,reason:'incomplete'};
    if(/^\d+(?:\.\d+){1,3}$/.test(product.genieVersion))desktop.version=product.genieVersion;
    // The desktop installation supplies the binary only. Launch exactly
    // like the standalone CLI so its own login and refresh flow stay in use.
    // Pointing it at the desktop sidecar profile can yield a stale HTTP 401.
    return {file:process.execPath,args:[entry],desktop,appPath:file,env:{
      CODEBUDDY_DISABLE_AUTO_MEMORY:'1',CODEBUDDY_DISABLE_EXTENDED_PLUGIN_HOOKS:'1',
      CODEBUDDY_DISABLE_SESSION_HISTORY_CLEANUP:'1',
    }};
  } catch {return {desktop,reason:'incomplete'};}
}

// An explicit override may name the app itself or its extensionless Node entry.
export function configuredWorkBuddy(file,env) {
  file=path.normalize(file);
  if(editionOf(file))return desktopWorkBuddy(file,env);
  if(!file.toLowerCase().endsWith(path.sep+path.join(cliRoot,'bin','codebuddy')))return null;
  const root=file.slice(0,-path.join(cliRoot,'bin','codebuddy').length);
  if(process.platform==='darwin')return desktopWorkBuddy(path.dirname(path.normalize(root)),env);
  for(const {exe} of editions){
    const entry=desktopWorkBuddy(path.join(root,exe),env);
    if(entry)return entry;
  }
  return null;
}

// Read fixed keys only, without interpreting command strings from registry
// values. Localized installation paths are returned as UTF-8. Neither the
// query nor the paths depend on data received over HTTP.
const installedApps=String.raw`
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$roots=@('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
         'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
         'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')
foreach($path in $roots) {
  $key=Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
  if (!$key) {continue}
  foreach($name in $key.GetSubKeyNames()) {
    $app=$key.OpenSubKey($name)
    if (!$app) {continue}
    try {
      $product=$app.GetValue('DisplayName')
      if ($product -notmatch '^WorkBuddy(?: ?AI)?(?:\s+\d.*)?$') {continue}
      $app.GetValue('DisplayIcon')
      $dir=$app.GetValue('InstallLocation')
      if ($dir) {
        $exe=if ($product -match '^WorkBuddy ?AI') {'WorkBuddyAI.exe'} else {'WorkBuddy.exe'}
        [IO.Path]::Combine($dir,$exe)
      }
    } finally {$app.Close()}
  }
}
Get-Process -Name WorkBuddy,WorkBuddyAI -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Path
exit 0
`;

let recent;
export async function findDesktopWorkBuddy(env,refresh=false) {
  if(process.platform!=='win32'){
    if(!env.HOME)return null;
    const dirs=process.platform==='darwin'?['/Applications',path.join(env.HOME,'Applications')]:
      ['/opt','/usr/lib',path.join(env.HOME,'.local','share')];
    const candidates=dirs.flatMap(dir=>editions.flatMap(({name})=>{
      if(process.platform==='darwin')return [path.join(dir,name+'.app')];
      const slug=name.toLowerCase().replace(' ','-');
      return [path.join(dir,name,name),path.join(dir,slug,slug)];
    }));
    return pickDesktopWorkBuddy(candidates,env);
  }
  if(!env.USERPROFILE)return null;
  if(refresh && env===process.env)recent=null;
  if (env===process.env && recent?.until>Date.now()) {
    const candidate=desktopWorkBuddy(recent.file,env);
    if(candidate?.file)return candidate;
  }
  const candidates=[];
  for(const dir of [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs'),env.LOCALAPPDATA,env.ProgramFiles,env['ProgramFiles(x86)']]){
    if(!dir || !path.isAbsolute(dir))continue;
    for(const {exe,name} of editions)candidates.push(path.join(dir,name,exe),path.join(dir,name.replaceAll(' ',''),exe));
  }
  const system=env.SystemRoot || env.SYSTEMROOT;
  if(system && path.isAbsolute(system)){
    const shell=path.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe');
    try {
      const {stdout}=await promisify(execFile)(shell,['-NoLogo','-NoProfile','-NonInteractive','-Command',installedApps],
        {windowsHide:true,encoding:'utf8',timeout:4500,maxBuffer:64*1024});
      candidates.unshift(...stdout.split(/\r?\n/).map(s=>s.trim().replace(/,\s*-?\d+\s*$/,'').replace(/^"|"$/g,'')));
    } catch { /* Some managed Windows environments disable PowerShell. */ }
  }
  const found=pickDesktopWorkBuddy(candidates,env);
  if(env===process.env && found?.file)recent={file:found.appPath,until:Date.now()+30000};
  return found;
}

export function pickDesktopWorkBuddy(candidates,env){
  for(const edition of editions){
    let incomplete;
    for(const file of new Set(candidates)){
      if(!file || editionOf(file)!==edition)continue;
      const found=desktopWorkBuddy(file,env);
      if(found?.file)return found;
      if(found)incomplete=found;
    }
    // A different edition can belong to a different account.
    if(incomplete)return incomplete;
  }
  return null;
}
