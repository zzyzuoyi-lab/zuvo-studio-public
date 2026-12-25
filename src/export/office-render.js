// Render only Studio-generated packages. Never give COM the path of a user's
// open presentation: PowerPoint may share its application across callers.
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, open, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const script = fileURLToPath(new URL('./office-render.ps1', import.meta.url));
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function cancelled() {
  return Object.assign(new Error('已取消 PowerPoint 逐页渲染。'), {name:'AbortError', code:'ABORT_ERR'});
}

async function packagePages(file) {
  const zip = await JSZip.loadAsync(await readFile(file));
  const types = await zip.file('[Content_Types].xml')?.async('text');
  const names = Object.keys(zip.files);
  if (!types?.includes('application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml')
      || !zip.file('ppt/presentation.xml') || /macroEnabled|vbaProject|activeX/i.test(types)
      || names.some(name => /(^|\/)(vbaProject|vbaData|activeX)([./]|$)/i.test(name))) {
    throw Error('PowerPoint 渲染仅接受 Studio 导出的无宏 PPTX。');
  }
  const pages = names.filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).length;
  if (!pages) throw Error('PPTX 中没有可渲染的页面。');
  return pages;
}

function runPowerPoint(dir, width, height, pages, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = spawn(shell, ['-NoProfile', '-NoLogo', '-NonInteractive', '-STA',
      '-File', script, dir, String(width), String(height), String(pages)], {
      cwd:dir, windowsHide:true, stdio:['ignore','ignore','pipe'],
      env:{...process.env, TEMP:dir, TMP:dir},
    });
    let error, detail = '', hardStop;
    // Let the helper close its own read-only copy on cancellation. If a COM
    // call hangs, stop only our PowerShell helper, never POWERPNT or its tree.
    function stop(reason) {
      if (error) return;
      error = reason;
      writeFile(path.join(dir,'cancel'), '', {flag:'wx'}).catch(()=>{});
      hardStop = setTimeout(()=>child.kill(), 2500);
    }
    const abort = () => stop(cancelled());
    signal?.addEventListener('abort', abort, {once:true});
    const timeout = setTimeout(()=>stop(Object.assign(new Error('PowerPoint 逐页渲染超时。'), {code:'ETIMEDOUT'})), timeoutMs);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { detail = (detail + chunk).slice(-1600); });
    child.on('error', err => { error ??= err; });
    child.once('close', code => {
      clearTimeout(timeout);
      clearTimeout(hardStop);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else if (code !== 0) reject(Error('PowerPoint 无法渲染该文稿。' + detail.trim()));
      else resolve();
    });
  });
}

async function verifyPng(file, width, height) {
  const fd = await open(file, 'r');
  try {
    const head = Buffer.alloc(24);
    const {bytesRead} = await fd.read(head, 0, head.length, 0);
    if (bytesRead !== head.length || !head.subarray(0,8).equals(png) ||
        head.readUInt32BE(16) !== width || head.readUInt32BE(20) !== height) {
      throw Error('PowerPoint 生成的 PNG 文件或尺寸异常。');
    }
  } finally { await fd.close(); }
}

export async function renderOffice(pptxAbsolutePath, outputDir, {
  width=1280, height=720, signal, timeoutMs=120000,
}={}) {
  if (signal?.aborted) throw cancelled();
  if (process.platform !== 'win32') throw Error('本机实拍渲染需要 Windows 和桌面版 PowerPoint。');
  if (!path.isAbsolute(pptxAbsolutePath) || path.extname(pptxAbsolutePath).toLowerCase() !== '.pptx') {
    throw Error('需要 PPTX 文件的绝对路径。');
  }
  if (![width,height,timeoutMs].every(n => Number.isSafeInteger(n) && n > 0 && n <= 2147483647)) {
    throw Error('渲染尺寸和超时时间必须为正整数。');
  }
  const out = path.resolve(outputDir);
  await mkdir(out, {recursive:true});
  const dir = await mkdtemp(path.join(out,'ppt-'));
  const copy = path.join(dir,'source.pptx');
  try {
    await copyFile(pptxAbsolutePath, copy);
    const pages = await packagePages(copy);
    await runPowerPoint(dir, width, height, pages, signal, timeoutMs);
    await unlink(copy);
    const files = [];
    for (let page=1; page<=pages; page++) {
      if (signal?.aborted) throw cancelled();
      const file = path.join(dir, 'slide-' + String(page).padStart(4,'0') + '.png');
      await verifyPng(file, width, height);
      files.push(file);
    }
    return {files, engine:'PowerPoint', width, height};
  } catch (err) {
    // dir comes from mkdtemp, never a caller-supplied directory.
    await rm(dir, {recursive:true, force:true, maxRetries:3}).catch(()=>{});
    throw err;
  }
}
