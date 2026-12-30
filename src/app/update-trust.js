// Only the bundled root is trusted. A single GitHub Release asset transports
// TUF's three signed metadata files. No keys or URLs come from the renderer.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Updater} from 'tuf-js';

export const manifestName='Zuvo-Update.json';
export const maxPackage=512*1024*1024;
export function assetName(version,kind){
  const suffix={installed:'Setup-x64.exe',portable:'Windows-x64.zip',lite:'Lite.zip'};
  if(!/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(version)||!Object.hasOwn(suffix,kind))throw Error('Invalid release.');
  return 'Zuvo-Studio-'+version+'-'+suffix[kind];
}
export async function verifyRelease({trust,manifest,version,name,downloadFile,output,temporary=os.tmpdir()}){
  if(manifest?.version!==version || !['installed','portable','lite'].some(k=>assetName(version,k)===name))throw Error('Release mismatch.');
  const dir=await fs.mkdtemp(path.join(temporary,'zuvo-trust-'));
  try{
    const root=trust??await fs.readFile(new URL('./update-root.json',import.meta.url));
    await fs.writeFile(path.join(dir,'root.json'),root,{flag:'wx'});
    const base='https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v'+version+'/';
    const fetcher={
      async downloadBytes(url,max){
        const role=['timestamp','snapshot','targets'].find(k=>url===base+k+'.json');
        if(!role||!manifest[role])throw Error('Missing signed metadata.');
        const data=Buffer.from(JSON.stringify(manifest[role]));
        if(data.length>Math.min(max,256*1024))throw Error('Metadata too large.');
        return data;
      },
      async downloadFile(url,length,consume){
        if(url!==base+name || !downloadFile)throw Error('Unexpected target.');
        return downloadFile(name,length,consume);
      },
    };
    // Root changes are distributed inside an update signed by the old key.
    const updater=new Updater({metadataDir:dir,metadataBaseUrl:base,targetBaseUrl:base,
      config:{maxRootRotations:0,maxDelegations:0},fetcher});
    await updater.refresh();
    const target=await updater.getTargetInfo(name);
    if(!target||!Number.isSafeInteger(target.length)||target.length<1||target.length>maxPackage||
       !/^[0-9a-f]{64}$/.test(target.hashes.sha256))throw Error('Invalid signed release asset.');
    if(output)await updater.downloadTarget(target,output);
    return target;
  }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:4});}
}
