// Watermark screening is conservative. Never alter source pixels or infer
// permission from the absence of visible text. A flagged candidate is skipped.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function watermarkSignal(input) {
  const text = String(input || '').normalize('NFKC').toLowerCase();
  const compact = text.replace(/\s+/g,'');
  if (/shutterstock|istockphoto|gettyimages|dreamstime|depositphotos|alamy|123rf|视觉中国|图虫创意|千图网|摄图网|包图网|站酷海洛|vcg\.com|stock\.adobe\.com/.test(compact)) return 'stock-preview';
  if (/watermark(?:ed)?|带水印|样张预览|仅供预览|仅供试用|购买正版|试用样图|未授权预览|previewonly/.test(compact.replace(/(?:无水印|unwatermarked|no[-_]?watermark|watermark[-_]?free)/g,''))) return 'preview-label';
  if (/抖音号[:：]?|快手号[:：]?|小红书号|bilibili|微信公众号|关注我|扫码下载/.test(compact)) return 'platform-mark';
  return null;
}

export function visibleMark(text) {
  return watermarkSignal(text) || (/www\.|[a-z0-9_-]+\.(?:com|cn|net|org)\b|@[a-z0-9_\p{Script=Han}]{3,}|©\s*\w/iu.test(text) ? 'text-mark' : null);
}

export function windowsText(buf,pages=[]) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
      fileURLToPath(new URL('./scan-image.ps1',import.meta.url)),...(pages.length?['-Pages',pages.join(',')]:[])],
    {windowsHide:true,timeout:pages.length?90000:12000,stdio:['pipe','pipe','ignore']});
    let text = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', data => { if (text.length < (pages.length?2000000:50000)) text += data; });
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.once('close', code => code === 0 ? resolve(text) : reject(new Error('OCR unavailable')));
    child.stdin.end(buf);
  });
}

export async function screenImage(d, read = process.platform === 'win32' ? windowsText : null) {
  if (!read || !d.width || !d.height || d.width*d.height > 40000000) return { status:'unscanned', review:true };
  try {
    const reason = visibleMark(await read(d.buf));
    if (reason) return {status:'suspected',reason,review:true};
    return {status:'no_text_mark_detected',review:true};
  } catch {
    return {status:'unscanned',review:true};
  }
}
