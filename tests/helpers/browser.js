// A real headless Chromium driven over the DevTools protocol, for Studio tests
// that need true pointer and keyboard input (trusted events through the
// browser's own input pipeline, not synthetic DOM events). No dependencies.
// Skips (returns null) when no Chrome / Edge / Chromium is installed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function findChrome() {
  if (process.env.ZPPT_CHROME) return process.env.ZPPT_CHROME;
  const c = process.platform === 'win32'
    ? [`${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
  return c.find((p) => p && fs.existsSync(p)) || null;
}

const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const KEYS = {
  Control: { code: 'ControlLeft', vk: 17 }, Meta: { code: 'MetaLeft', vk: 91 }, Shift: { code: 'ShiftLeft', vk: 16 }, Alt: { code: 'AltLeft', vk: 18 },
  Escape: { code: 'Escape', vk: 27 }, Enter: { code: 'Enter', vk: 13 }, Delete: { code: 'Delete', vk: 46 }, ' ': { code: 'Space', vk: 32 },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 }, ArrowRight: { code: 'ArrowRight', vk: 39 }, ArrowUp: { code: 'ArrowUp', vk: 38 }, ArrowDown: { code: 'ArrowDown', vk: 40 },
  '?': { code: 'Slash', vk: 191 }, '/': { code: 'Slash', vk: 191 }, '[': { code: 'BracketLeft', vk: 219 }, ']': { code: 'BracketRight', vk: 221 },
  '=': { code: 'Equal', vk: 187 }, '-': { code: 'Minus', vk: 189 }, Backspace: { code: 'Backspace', vk: 8 }, Tab: { code: 'Tab', vk: 9 },
  ...Object.fromEntries([...'0123456789'].map((d) => [d, { code: `Digit${d}`, vk: 48 + +d }])),
};

export async function launchBrowser({ width = 1440, height = 900 } = {}) {
  const exe = findChrome();
  if (!exe) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-browser-'));
  const proc = spawn(exe, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
    '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Chromium did not start')), 20000);
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//); if (m) { clearTimeout(t); resolve(+m[1]); } });
    proc.on('exit', () => { clearTimeout(t); reject(new Error(`Chromium exited: ${buf.slice(-400)}`)); });
  });
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const waiting = new Map(), listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { const { resolve, reject } = waiting.get(msg.id); waiting.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); }
    else if (msg.method) for (const l of listeners) l(msg);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  const errors = [], dialogs = [];
  // a beforeunload / alert dialog would block navigation in headless mode: note it and accept
  listeners.push((m) => { if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type); send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); } });
  listeners.push((m) => { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  let mods = 0;
  const page = {
    send, errors, dialogs,
    on(method, fn) { listeners.push((m) => { if (m.method === method) fn(m.params); }); },
    // answer the next native file chooser (input.click()) with these files
    async interceptFiles(files) {
      await send('Page.setInterceptFileChooserDialog', { enabled: true });
      listeners.push(function l(m) {
        if (m.method !== 'Page.fileChooserOpened') return;
        listeners.splice(listeners.indexOf(l), 1);
        send('DOM.setFileInputFiles', { files, backendNodeId: m.params.backendNodeId }).catch(() => {});
      });
    },
    async rightClick(x, y) { await page.mouseMove(x, y); await page.mouseDown(x, y, { button: 'right' }); await page.mouseUp(x, y, { button: 'right' }); },
    // centre of the first visible element matching selector whose text includes `text`
    async boxByText(selector, text) {
      return page.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((n) => n.offsetParent && n.textContent.includes(${JSON.stringify(text)})); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })()`);
    },
    async goto(url) {
      const loaded = new Promise((r) => listeners.push(function l(m) { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); r(); } }));
      await send('Page.navigate', { url }); await loaded;
    },
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async waitFor(expression, { timeout = 8000, what = expression } = {}) {
      const t0 = Date.now();
      for (;;) {
        const v = await page.eval(expression).catch(() => null);
        if (v) return v;
        if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${what}`);
        await new Promise((r) => setTimeout(r, 60));
      }
    },
    // a page that opened another tab (the presenter) is in the background: frames stop until it is in front again
    async front() { await send('Page.bringToFront'); },
    async resize(w, h) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); },
    // centre of a selector's box in viewport px
    async box(selector) {
      return page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })()`);
    },
    async keyDown(key) {
      const k = KEYS[key] || { code: `Key${key.toUpperCase()}`, vk: key.toUpperCase().charCodeAt(0) };
      if (key === 'Control') mods |= MODS.ctrl; if (key === 'Meta') mods |= MODS.meta; if (key === 'Shift') mods |= MODS.shift; if (key === 'Alt') mods |= MODS.alt;
      const text = key.length === 1 ? key : undefined;
      await send('Input.dispatchKeyEvent', { type: text && !(mods & (MODS.ctrl | MODS.meta)) ? 'keyDown' : 'rawKeyDown', key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: mods, text });
    },
    async keyUp(key) {
      const k = KEYS[key] || { code: `Key${key.toUpperCase()}`, vk: key.toUpperCase().charCodeAt(0) };
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: mods });
      if (key === 'Control') mods &= ~MODS.ctrl; if (key === 'Meta') mods &= ~MODS.meta; if (key === 'Shift') mods &= ~MODS.shift; if (key === 'Alt') mods &= ~MODS.alt;
    },
    async press(key, { with: held = [] } = {}) { for (const h of held) await page.keyDown(h); await page.keyDown(key); await page.keyUp(key); for (const h of held.reverse()) await page.keyUp(h); },
    async type(text) { await send('Input.insertText', { text }); },
    async mouseMove(x, y, buttons = 0) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers: mods, buttons, button: buttons ? 'left' : 'none' }); },
    async mouseDown(x, y, { clickCount = 1, button = 'left' } = {}) { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, modifiers: mods, button, buttons: button === 'left' ? 1 : 2, clickCount }); },
    async mouseUp(x, y, { clickCount = 1, button = 'left' } = {}) { await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, modifiers: mods, button, buttons: 0, clickCount }); },
    async click(x, y, opts) { await page.mouseMove(x, y); await page.mouseDown(x, y, opts); await page.mouseUp(x, y, opts); },
    async dblclick(x, y) { await page.click(x, y); await page.mouseDown(x, y, { clickCount: 2 }); await page.mouseUp(x, y, { clickCount: 2 }); },
    async clickSel(selector) { await page.eval(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'nearest' })`); const b = await page.box(selector); if (!b) throw new Error(`no ${selector}`); await page.click(b.cx, b.cy); return b; },
    // a drag in small steps, as a hand would do it; `before(x, y)` runs before release
    async drag(x0, y0, x1, y1, { steps = 8, before } = {}) {
      await page.mouseMove(x0, y0); await page.mouseDown(x0, y0);
      for (let i = 1; i <= steps; i++) { await page.mouseMove(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, 1); await new Promise((r) => setTimeout(r, 16)); }
      await new Promise((r) => setTimeout(r, 40));
      if (before) await before(x1, y1);
      await page.mouseUp(x1, y1);
      await new Promise((r) => setTimeout(r, 40));
    },
    async screenshot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
    async setFiles(selector, files) {
      const { root } = await send('DOM.getDocument');
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await send('DOM.setFileInputFiles', { nodeId, files });
    },
  };
  return {
    page,
    async close() {
      // Let Chromium release profile locks before removing our own temporary
      // directory. Killing just the browser process can leave a renderer behind.
      if (proc.exitCode === null && proc.signalCode === null) {
        const exited = new Promise(resolve => proc.once('exit', resolve));
        const deadline = setTimeout(() => proc.kill('SIGKILL'), 2500);
        try {
          send('Browser.close').catch(() => {});
          await exited;
        } finally { clearTimeout(deadline); }
      }
      try { ws.close(); } catch {}
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    },
  };
}

// Where browser tests drop their screenshots (evidence for the acceptance report). Off unless set.
export const evidenceDir = process.env.ZPPT_EVIDENCE || null;
