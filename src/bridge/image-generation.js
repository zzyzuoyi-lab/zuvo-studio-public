import dns from 'node:dns/promises';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { RuntimeError } from '../runtime/deck.js';
import { sniff } from '../runtime/attachments.js';
import { noPictures } from '../runtime/creative.js';
import { fetchProvider, limitedBytes, providerJson, validateProvider } from './provider.js';
import { codexImage } from './codex-images.js';

const maxBytes = 20 * 1024 * 1024;
const fail = message => { throw new RuntimeError('INVALID',message); };
const invalid = '生图服务未返回有效的 PNG、JPEG 或 WebP 图片。';
const tooLarge = '生成的图片超过 20 MB，请降低分辨率。';

// Signed CDN links are untrusted. Pin a public address for this download,
// keep TLS hostname verification, and never forward a bearer key or redirect.
const privateIPs = new BlockList();
for (const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],
  ['224.0.0.0',3]]) privateIPs.addSubnet(ip,bits);
async function download(link, origin, signal, fetcher) {
  try {
    const url = new URL(link, origin);
    if (url.username || url.password || url.hash) fail(invalid);
    const headers = {accept:'image/png,image/jpeg,image/webp'};
    if (url.origin === origin.origin) {
      const r = await fetcher(url,{method:'GET',headers,redirect:'error',signal});
      if (!r.ok) { await r.body?.cancel(); fail(invalid); }
      return await limitedBytes(r,maxBytes,tooLarge);
    }
    if (url.protocol !== 'https:' || url.port || isIP(url.hostname.replace(/^\[|\]$/g,''))) fail(invalid);
    const {address} = await dns.lookup(url.hostname,{family:4});
    if (privateIPs.check(address)) fail(invalid);
    const response = await new Promise((resolve,reject) => {
      https.get(url,{headers,signal,agent:false,family:4,lookup:(_host,_options,done)=>done(null,address,4)},resolve)
        .on('error',reject);
    });
    if (response.statusCode !== 200) { response.destroy(); fail(invalid); }
    return await limitedBytes({body:response},maxBytes,tooLarge);
  } catch (e) {
    if (e instanceof RuntimeError) throw e;
    fail('无法下载生成的图片，请检查服务商记录或使用 Base64 返回格式。');
  }
}

export function allowImages(instruction, brief, scope) {
  return brief?.media !== 'local' && scope?.kind !== 'selection' && !scope?.region &&
    !noPictures(instruction || '') &&
    !/(?:不要|禁止|不用|无需|不许|不|别)(?:使用|用|让)?(?:AI|模型|Agent)?\s*(?:生图|生成图|生成插画)|仅用本地|只用已有素材|no image generation|local only/i.test(instruction || '');
}

export function imageGenerator(project, config, target, signal, fetcher = fetchProvider) {
  const native = config?.source === 'codex';
  if (native && (target !== 'codex' || !['ready','working'].includes(project.codex?.phase) || project.codex?.closed))
    fail('请先在 Studio 内连接 Codex。');
  if (native && !project.codex.nativeImageGen) fail('当前 Codex 服务不支持原生 ImageGen。');
  if (!native && config?.source !== 'api') fail('请选择生图模型。');
  const url = native ? null : validateProvider(config,true);
  const model = native ? 'Codex ImageGen' : config.model.trim();
  const session = native ? project.codex : null;
  const memo = new Map();
  const check = () => {
    if (signal.aborted || project.trashed || (native && (session.closed || project.codex !== session))) fail('生图已取消。');
  };
  async function generate(prompt) {
    check();
    const deadline = AbortSignal.any([signal,AbortSignal.timeout(180000)]);
    let encoded, bytes;
    if (native) {
      encoded = await codexImage(session,prompt,deadline);
    } else {
      const response = await providerJson(config,{model,prompt,n:1},deadline,fetcher,true);
      const entry = response?.data?.[0];
      encoded = entry?.b64_json;
      if (!encoded && typeof entry?.url === 'string') {
        if (/^data:image\//i.test(entry.url)) encoded = entry.url;
        else {
          if (config.key.length >= 8 && entry.url.includes(config.key)) fail(invalid);
          bytes = await download(entry.url,url,deadline,fetcher);
        }
      }
    }
    check();
    if (!bytes) {
      if (typeof encoded !== 'string') fail(invalid);
      const raw = encoded.replace(/^data:image\/(?:png|jpe?g|webp);base64,/i,'').replace(/\s/g,'');
      if (raw.length > 4*Math.ceil(maxBytes/3)) fail(tooLarge);
      if (/[^a-zA-Z0-9+/=]/.test(raw) || raw.length%4 === 1) fail(invalid);
      bytes = Buffer.from(raw,'base64');
    }
    if (bytes.length > maxBytes) fail(tooLarge);
    const type = await sniff(bytes,'illustration.png').catch(()=>null);
    const ext = type?.info.real_format || type?.ext;
    const {width,height} = type?.info || {};
    if (!['png','jpg','webp'].includes(ext) || !width || !height || width*height > 64000000 ||
        (ext === 'png' && (bytes.toString('ascii',12,16) !== 'IHDR' || !bytes.includes('IEND'))) ||
        (ext === 'jpg' && bytes.readUInt16BE(bytes.length-2)!==0xffd9) ||
        (ext === 'webp' && bytes.readUInt32LE(4)+8 > bytes.length)) fail(invalid);
    if (!native && config.key.length >= 8 && bytes.includes(config.key)) fail('响应包含凭据，已丢弃。');
    check();
    return project.addImage({data:bytes.toString('base64'),name:'illustration.'+ext,
      provenance:{kind:'generated',tool:model,prompt,source:native?'Codex':url.host}});
  }
  return {
    model,
    render(value) {
      check();
      const prompt = typeof value === 'string' && value.trim();
      if (!prompt || prompt.length>2000 || (!native && config.key.length >= 8 && prompt.includes(config.key)))
        fail('请填写 1 至 2000 字的画面描述，不要包含密钥。');
      // Reuse the same request on concurrent calls and edit validation retries.
      if (memo.has(prompt)) return memo.get(prompt);
      const result = generate(prompt);
      memo.set(prompt,result);
      return result;
    },
  };
}

// Authorization belongs to a single embedded session and job. The durable
// job, its public copy and the language model never receive provider secrets.
const grants = new WeakMap();
export function prepareJobImages(project, request, config) {
  if (!config || !allowImages(request.instruction,request.animation_brief,
    {kind:request.element_ids?.length?'selection':request.scope_kind,region:request.region})) return;
  const target = request.routing?.target_agent_id;
  const session = target === 'codex' ? project.codex : target === 'deepseek-harness' ? project.dsh : target==='antigravity'?project.agy:null;
  if (request.routing?.mode !== 'manual' || request.routing.target_session_id || session?.closed ||
      !['ready','working'].includes(session?.phase)) fail('请先在 Studio 内连接所选 Agent，或关闭任务生图。');
  const controller = new AbortController();
  const images = imageGenerator(project,config,target,controller.signal);
  return job => {
    const revoke = () => {
      controller.abort();
      clearTimeout(timer);
      grants.delete(job);
      project.off('event',changed);
      project.off('trashed',revoke);
      project.off(event,disconnected);
    };
    const event = target === 'codex' ? 'codex-session' : target==='antigravity'?'agy-session':'dsh-session';
    const disconnected = () => { if (session.closed) revoke(); };
    const changed = e => {
      if (e.op !== 'job' || e.job.id !== job.id) return;
      if (!['queued','assigned','blocked','claimed','running'].includes(job.status) ||
          job.routing?.target_agent_id !== target || (job.lease && job.lease.session_id !== session.session) ||
          (job.attempts && !job.lease)) revoke();
    };
    const timer = setTimeout(revoke, 30*60000);
    timer.unref();
    grants.set(job,{images,session});
    project.on('event',changed);
    project.once('trashed',revoke);
    project.on(event,disconnected);
  };
}

export function jobImages(project, job, session) {
  const grant = grants.get(project.jobs.find(j => j.id === job.id));
  if (grant && grant.session.session === session && !grant.session.closed &&
      allowImages(job.instruction,job.animation_brief,job.scope)) return grant.images;
}
