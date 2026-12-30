/** Offline release signing. Only public metadata goes in the repository/release.
 * The private key is wrapped by Windows DPAPI. Never pass it as CLI text.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,sign} from 'node:crypto';
import {canonicalize} from '@tufjs/canonical-json';
import {assetName,manifestName,verifyRelease} from '../src/app/update-trust.js';

const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const pin=path.join(root,'src','app','update-root.json');
const hash=data=>createHash('sha256').update(data).digest('hex');
const bytes=value=>Buffer.from(JSON.stringify(value));
const expiry=(now,days)=>new Date(now+days*86400000).toISOString().replace(/\.\d+Z$/,'Z');
const describe=data=>({length:data.length,hashes:{sha256:hash(data)}});
function publicInfo(key){
  const raw=Buffer.from(createPublicKey(key).export({format:'jwk'}).x,'base64url');
  const entry={keytype:'ed25519',scheme:'ed25519',keyval:{public:raw.toString('hex')}};
  return {entry,keyid:hash(canonicalize(entry)),fingerprint:hash(raw)};
}
function signedMetadata(key,kind,version,expires,content){
  const {keyid}=publicInfo(key);
  const signed={_type:kind,spec_version:'1.0.31',version,expires,...content};
  const sig=sign(null,Buffer.from(canonicalize(signed)),key).toString('hex');
  return {signed,signatures:[{keyid,sig}]};
}

export function trustedRoot(key,now=Date.now()){
  const {entry,keyid}=publicInfo(key);
  const role={keyids:[keyid],threshold:1};
  return signedMetadata(key,'root',1,expiry(now,3650),{
    consistent_snapshot:false,keys:{[keyid]:entry},roles:{root:role,timestamp:role,snapshot:role,targets:role}
  });
}

export function signManifest(key,version,assets,now=Date.now()){
  const seq=Math.floor(now/1000);
  const targets=signedMetadata(key,'targets',seq,expiry(now,365),{targets:assets});
  const snapshot=signedMetadata(key,'snapshot',seq,expiry(now,365),
    {meta:{'targets.json':{version:seq,...describe(bytes(targets))}}});
  const timestamp=signedMetadata(key,'timestamp',seq,expiry(now,365),
    {meta:{'snapshot.json':{version:seq,...describe(bytes(snapshot))}}});
  return {version,targets,snapshot,timestamp};
}

function dpapi(input,encrypt){
  if(process.platform!=='win32')throw Error('Use the Windows signing account.');
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; "+
    "$in=[Console]::OpenStandardInput();$m=New-Object IO.MemoryStream;$in.CopyTo($m);"+
    "$context=[Text.Encoding]::UTF8.GetBytes('Zuvo Studio update publisher v1');"+
    "$data=[Security.Cryptography.ProtectedData]::"+(encrypt?'Protect':'Unprotect')+
    "($m.ToArray(),$context,[Security.Cryptography.DataProtectionScope]::CurrentUser);"+
    "[Console]::OpenStandardOutput().Write($data,0,$data.Length)";
  const r=spawnSync(shell,['-NoProfile','-NonInteractive','-Command',script],
    {input,windowsHide:true,timeout:15000,maxBuffer:16384});
  if(r.status!==0||!r.stdout?.length)throw Error('Windows key protection unavailable. Check the signing account.');
  return r.stdout;
}
function readKey(file){
  const der=dpapi(fs.readFileSync(file),false);
  try{return createPrivateKey({key:der,type:'pkcs8',format:'der'});}
  finally{der.fill(0);}
}

async function main(){
  const [action,dir]=process.argv.slice(2);
  const file=process.env.ZUVO_UPDATE_KEY_FILE;
  if(!file||!path.isAbsolute(file)||!file.endsWith('.dpapi'))throw Error('Specify ZUVO_UPDATE_KEY_FILE outside the checkout.');
  const actual=path.join(fs.realpathSync(path.dirname(file)),path.basename(file));
  const rel=path.relative(fs.realpathSync(root),actual);
  if(!path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep))throw Error('Keep the private key outside the checkout.');
  if(action==='init'){
    if(fs.existsSync(pin)||fs.existsSync(file))throw Error('Refusing to replace an existing key or trust root.');
    const {privateKey}=generateKeyPairSync('ed25519');
    const der=privateKey.export({type:'pkcs8',format:'der'});
    try{fs.writeFileSync(file,dpapi(der,true),{flag:'wx',mode:0o600});}finally{der.fill(0);}
    const recovered=readKey(file);
    if(publicInfo(recovered).keyid!==publicInfo(privateKey).keyid)throw Error('Key round-trip failed.');
    fs.writeFileSync(pin,JSON.stringify(trustedRoot(recovered),null,2)+'\n',{flag:'wx'});
  }
  const key=readKey(file),trust=fs.readFileSync(pin),info=publicInfo(key);
  if(!JSON.parse(trust).signed.keys[info.keyid])throw Error('This key does not match the application.');
  console.log('Ed25519 public key SHA-256',info.fingerprint);
  if(action==='init'||action==='check')return;
  if(action!=='sign'||!dir)throw Error('Usage: node scripts/sign-updates.mjs init | check | sign RELEASE_DIR');
  const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version;
  const files={};
  for(const kind of ['installed','portable','lite']){
    const name=assetName(version,kind),input=path.join(dir,name);
    if(!fs.lstatSync(input).isFile())throw Error('Missing regular release asset: '+name);
    const h=createHash('sha256');
    for await(const chunk of fs.createReadStream(input))h.update(chunk);
    files[name]={length:fs.statSync(input).size,hashes:{sha256:h.digest('hex')}};
  }
  const manifest=signManifest(key,version,files);
  for(const [name,info]of Object.entries(files)){
    const target=await verifyRelease({trust,manifest,version,name});
    if(target.length!==info.length||target.hashes.sha256!==info.hashes.sha256)throw Error('Signature check failed.');
  }
  const body=bytes(manifest);
  fs.writeFileSync(path.join(dir,manifestName),body,{flag:'wx'});
  const lines=Object.entries(files).map(([name,f])=>f.hashes.sha256+'  '+name);
  lines.push(hash(body)+'  '+manifestName);
  const sums=path.join(dir,'SHA256SUMS.txt');
  if(fs.existsSync(sums)&&!fs.lstatSync(sums).isFile())throw Error('Unexpected checksum path.');
  fs.writeFileSync(sums,lines.sort().join('\n')+'\n');
  console.log('Verified signed targets:',Object.keys(files).join(', '));
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
