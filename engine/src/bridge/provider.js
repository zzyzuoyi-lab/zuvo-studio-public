import https from 'node:https';
import { Readable } from 'node:stream';
import { proxyAgent } from '../assets/library-fetch.js';
import { RuntimeError } from '../runtime/deck.js';

const fail = message => { throw new RuntimeError('INVALID', message); };

export function endpoint(value, images = false) {
  let url;
  try { url = new URL(value); } catch { fail('请输入完整的 API 地址。'); }
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname))))
    fail('远程服务须使用 HTTPS，地址中不能带密钥或查询参数。本机模型可使用回环 HTTP。');
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|images\/generations)$/, '');
  url.pathname = base + (images ? '/images/generations' : '/chat/completions');
  return url;
}

export function validateProvider({base,key,model}, images = false) {
  const url = endpoint(base, images);
  if (typeof key !== 'string' || !/^[!-~]{1,2048}$/.test(key)) fail('请填写有效的 API Key。');
  if (typeof model !== 'string' || !model.trim() || model.length > 150 || /[\x00-\x1f\x7f]/.test(model) ||
      model === key || (key.length >= 8 && (model.includes(key) || url.href.includes(key)))) fail('请填写有效的模型名称。');
  return url;
}

export async function limitedBytes(response, limit, message) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) fail(message);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Catalog discovery never sends a model request or document content.
export async function providerJson({base, key}, body, signal, fetcher, images = false) {
  const listing = body === undefined;
  const url = endpoint(base, images);
  if (listing) url.pathname = url.pathname.replace(/\/chat\/completions$/, '/models');
  if (typeof key !== 'string' || !/^[!-~]{1,2048}$/.test(key)) fail('请填写有效的 API Key。');
  const timeout = AbortSignal.timeout(listing ? 12000 : images ? 180000 : 60000);
  try {
    const response = await fetcher(url, { redirect:'error', signal:AbortSignal.any([signal, timeout]),
      headers: { accept:'application/json', authorization:'Bearer ' + key, ...(!listing && {'content-type':'application/json'}) },
      ...(listing ? {method:'GET'} : {method:'POST', body:JSON.stringify(body)}) });
    if (!response.ok) {
      await response.body?.cancel();
      if (listing && ![401,429].includes(response.status)) fail('无法获取模型列表，请检查服务地址或手动输入模型 ID。');
      if (images && [400,404,422].includes(response.status)) fail('请检查生图模型、提示词和 Images API 地址。');
      fail(({401:'API Key 无效或已过期。', 403:'该账号无权使用此模型。', 404:'请核对 API 地址和模型名称。',429:'请求受限，请稍后重试或检查额度。',400:'请核对模型名称和工具调用支持。'})[response.status] || '模型服务返回错误 ' + response.status);
    }
    const raw = (await limitedBytes(response, (images ? 28 : 1) * 1024 * 1024,
      listing ? '模型列表过大，请手动输入模型 ID。' : images ? '生图响应过大，请降低分辨率。' : '模型响应过大，请缩小编辑范围。')).toString('utf8');
    if (key.length >= 8 && raw.includes(key)) fail('响应包含凭据，已丢弃。');
    return JSON.parse(raw);
  } catch (e) {
    if (e instanceof RuntimeError) throw e;
    if (listing) fail(timeout.aborted ? '读取模型列表超时，请刷新或手动输入。' : '无法获取模型列表，请检查服务地址或手动输入模型 ID。');
    if (images) fail(timeout.aborted ? '生图超时，请先检查服务商的生成记录。' : '无法读取生图响应，请核对网络和 Images API 地址。');
    fail(timeout.aborted ? '模型在 60 秒内没有响应。' : '无法读取模型响应，请核对网络和 Chat Completions 地址。');
  }
}

export async function listModels(input, signal, fetcher) {
  const json = await providerJson(input, undefined, signal, fetcher);
  const rows = Array.isArray(json) ? json : json?.data ?? json?.models;
  const models = new Set();
  if (Array.isArray(rows)) for (const entry of rows) {
    const id = typeof entry === 'string' ? entry : entry?.id;
    if (typeof id !== 'string' || !id.trim() || id.length > 150 || /[\x00-\x1f\x7f]/.test(id)) continue;
    if (id === input.key || (input.key.length >= 8 && id.includes(input.key))) fail('响应包含凭据，已丢弃。');
    models.add(id.trim());
  }
  if (!models.size) fail('服务没有返回模型，请手动输入模型 ID。');
  return { models:[...models].sort() };
}

// The standard fetch path is used for loopback. A remote HTTPS request
// can follow the same system proxy as the image library, without redirects.
export function fetchProvider(url, options) {
  const agent = url.protocol === 'https:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname) && proxyAgent();
  if (!agent) return fetch(url, options);
  return new Promise((resolve,reject)=>{
    const req = https.request(url, {agent,method:options.method,headers:options.headers,signal:options.signal}, res=>{
      if (res.statusCode !== 200) {
        res.resume();
        resolve(new Response(null,{status:res.statusCode}));
      } else resolve(new Response(Readable.toWeb(res)));
    });
    req.on('error',reject);
    req.end(options.body);
  });
}
