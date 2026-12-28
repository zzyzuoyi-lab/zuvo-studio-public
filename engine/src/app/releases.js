const endpoint='https://api.github.com/repos/zzyzuoyi-lab/zuvo-studio-public/releases/latest';

function parts(input){
  const m=/^v?(\d{1,8})\.(\d{1,8})\.(\d{1,8})$/.exec(String(input));
  return m?.slice(1).map(Number);
}
export async function checkRelease(current,request=fetch){
  try{
    const res=await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'User-Agent':'Zuvo-Studio','Accept':'application/vnd.github+json'}});
    if(res.status===403||res.status===429)return {current,error:'limit'};
    if(!res.ok)return {current,error:'unavailable'};
    const data=await res.json(),a=parts(current),b=parts(data.tag_name);
    if(!a||!b||data.draft||data.prerelease)return {current,error:'unavailable'};
    const delta=b.map((n,i)=>n-a[i]).find(d=>d!==0)||0;
    return {current,latest:b.join('.'),newer:delta>0};
  }catch{return {current,error:'unavailable'};}
}
