import https from 'node:https';
import {Readable} from 'node:stream';
import {proxyAgent} from '../assets/library-fetch.js';
export const repository='zzyzuoyi-lab/zuvo-studio-public';
const endpoint='https://api.github.com/repos/'+repository+'/releases/latest';
const releaseHosts=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com']);
let agent;
export function githubRequest(url,{headers,signal}){
  agent??=proxyAgent()||false;
  return new Promise((resolve,reject)=>{
    const request=https.get(url,{headers,signal,agent},res=>{
      const status=res.statusCode;
      if(status!==200)res.resume();
      resolve(new Response(status===200?Readable.toWeb(res):null,{status,headers:res.headers}));
    });
    request.on('error',reject);
  });
}
export async function releaseAsset(version,name,signal,request=githubRequest){
  if(!parts(version)||!/^[A-Za-z0-9._-]+$/.test(name)||name.startsWith('.'))throw Error('Bad asset name.');
  let url=new URL('https://github.com/'+repository+'/releases/download/v'+version+'/'+name);
  for(let i=0;i<5;i++){
    if(url.protocol!=='https:'||url.username||url.password||url.port||!releaseHosts.has(url.hostname))throw Error('Unexpected download origin.');
    const response=await request(url.href,{signal,redirect:'manual',headers:{'User-Agent':'Zuvo-Studio',Accept:'application/octet-stream'}});
    if(response.status===200)return response;
    await response.body?.cancel();
    const dest=response.headers.get('location');
    if(!dest||![301,302,303,307,308].includes(response.status))throw Error('Asset unavailable.');
    url=new URL(dest,url);
  }
  throw Error('Too many redirects.');
}
export async function readJsonLimited(res,limit){
  const chunks=[];
  let n=0;
  for await(const chunk of res.body){
    n+=chunk.length;
    if(n>limit)throw Error('Metadata too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function parts(input){
  if(typeof input!=='string')return;
  const m=/^v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.exec(input);
  return m?.slice(1).map(Number);
}
export async function checkRelease(current,request=githubRequest,includeAssets=false){
  try{
    const res=await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'User-Agent':'Zuvo-Studio','Accept':'application/vnd.github+json'}});
    if(res.status===403||res.status===429)return {current,error:'limit'};
    if(!res.ok)return {current,error:'unavailable'};
    const data=await readJsonLimited(res,1024*1024),a=parts(current),b=parts(data.tag_name);
    if(!a||!b||data.draft||data.prerelease)return {current,error:'unavailable'};
    const delta=b.map((n,i)=>n-a[i]).find(d=>d!==0)||0;
    const result={current,latest:b.join('.'),newer:delta>0};
    if(includeAssets && delta>0){
      result.assets=data.tag_name==='v'+result.latest && data.draft===false && data.prerelease===false && Array.isArray(data.assets)?
        data.assets.filter(a=>a?.state==='uploaded').map(({name,size,digest})=>({name,size,digest})):[];
    }
    return result;
  }catch{return {current,error:'unavailable'};}
}
