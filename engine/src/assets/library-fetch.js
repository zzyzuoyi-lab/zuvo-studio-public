// Shared by the asset library and explicitly connected providers. Read the
// existing settings without changing global state or weakening TLS.
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';

export function systemHttpsProxy() {
  let proxy = process.env.https_proxy || process.env.HTTPS_PROXY;
  if (!proxy && process.platform === 'win32') {
    try {
      const settings = execFileSync('reg.exe', ['query',
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      {encoding:'utf8', windowsHide:true, timeout:2000});
      if (/ProxyEnable\s+REG_DWORD\s+0x1\s/i.test(settings)) {
        const server = settings.match(/ProxyServer\s+REG_SZ\s+((?:127\.0\.0\.1|localhost):\d+)\s/i);
        if (server) proxy = 'http://' + server[1];
      }
    } catch { /* Ordinary fetch remains available. */ }
  }
  return proxy;
}
export function proxyAgent() {
  const [major,minor] = process.versions.node.split('.').map(Number);
  if (!(major >= 25 || major === 24 && minor >= 5 || major === 22 && minor >= 21)) return;
  const proxy = systemHttpsProxy();
  if (proxy) return new https.Agent({proxyEnv:{HTTPS_PROXY:proxy,
    NO_PROXY:process.env.NO_PROXY || process.env.no_proxy || 'localhost,127.0.0.1,::1'}});
}
let agent;
export function libraryFetch(url, options, remaining = 4) {
  agent ??= proxyAgent() || false;
  if (!agent) return fetch(url, options);
  return new Promise((resolve,reject) => {
    const request = https.get(url, {agent, headers:options.headers, signal:options.signal}, res => {
      const status = res.statusCode;
      if ([301,302,303,307,308].includes(status) && res.headers.location) {
        res.resume();
        try {
          const target = new URL(res.headers.location,url);
          if (target.protocol !== 'https:' || !remaining) throw new Error('Invalid image redirect');
          resolve(libraryFetch(target,options,remaining-1));
        } catch (error) { reject(error); }
        return;
      }
      if (status < 200 || status >= 300) res.resume();
      resolve(new Response(status >= 200 && status < 300 && status !== 204 ? Readable.toWeb(res) : null,
        { status, headers:res.headers }));
    });
    request.on('error',reject);
  });
}
