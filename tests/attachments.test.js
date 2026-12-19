// APP-010 Codex Quick Wake and APP-011 Studio attachments: type checks, extraction,
// storage, job references, isolation, and the agent's read path over real MCP stdio.
// Linux/macOS/Windows; the real Codex Desktop run is recorded separately (APP-012).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import JSZip from 'jszip';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as L from '../src/app/launcher.js';
import * as cfg from '../src/app/codex-config.js';
import { shippedVersion } from '../src/app/skill.js';
import { startServer } from '../src/server.js';
import { sniff, cleanName, imageSize } from '../src/runtime/attachments.js';
import { extract, decodeText } from '../src/runtime/extract.js';
import { wakePrompt, wakeLink, wakeCodex, opener } from '../src/app/codex-wake.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const readInfo = (home) => JSON.parse(fs.readFileSync(path.join(home, '.zppt', 'server.json'), 'utf8'));
const FIX = path.join(L.REPO, 'tests', 'fixtures', 'attachments');

// ---------------------------------------------------------------- fixtures built in code
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
/** A real PNG: left half red, right half blue. */
export function makePng(w = 64, h = 32) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; if (x < w / 2) raw[o] = 255; else raw[o + 2] = 255; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const CT = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>';
async function makeDocx({ macro = false } = {}) {
  const z = new JSZip();
  z.file('[Content_Types].xml', CT);
  z.file('word/styles.xml', '<w:styles xmlns:w="w"><w:style w:type="paragraph" w:styleId="1"><w:name w:val="heading 1"/></w:style></w:styles>');
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>
    <w:p><w:pPr><w:pStyle w:val="1"/></w:pPr><w:r><w:t>项目周报</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">本周完成 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>3 &amp; 4</w:t></w:r><w:r><w:t> 两个里程碑。</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>负责人</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>进度</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>王五</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>80%</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body></w:document>`);
  if (macro) z.file('word/vbaProject.bin', 'x');
  return z.generateAsync({ type: 'nodebuffer' });
}
async function makeXlsx() {
  const z = new JSZip();
  z.file('[Content_Types].xml', CT);
  z.file('xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="销量" sheetId="1" r:id="rId1"/></sheets></workbook>');
  z.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  z.file('xl/sharedStrings.xml', '<sst><si><t>城市</t></si><si><t>日期</t></si><si><t>销量</t></si><si><t>杭州</t></si></sst>');
  z.file('xl/styles.xml', '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>');
  z.file('xl/worksheets/sheet1.xml', `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
    <row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46000</v></c><c r="C2"><v>1288</v></c></row>
    <row r="4"><c r="A4" t="inlineStr"><is><t>宁波</t></is></c><c r="C4"><v>906.5</v></c></row>
  </sheetData></worksheet>`);
  return z.generateAsync({ type: 'nodebuffer' });
}

// ---------------------------------------------------------------- unit: types and names
test('attachments: type checks look at the bytes, not only the name', async () => {
  const png = makePng();
  assert.equal((await sniff(png, 'a.png')).kind, 'image');
  assert.deepEqual(imageSize(png), { width: 64, height: 32 });
  // a PNG saved as .jpg is still an image; the real type is recorded
  const r = await sniff(png, 'shot.jpg');
  assert.equal(r.mime, 'image/png');
  assert.equal((await sniff(Buffer.from('GIF89a\x01\x00\x01\x00'), 'x.webp')).mime, 'image/gif');
  for (const [buf, name, code] of [
    [Buffer.from('MZ\x90\x00 fake exe'), 'photo.png', 'TYPE_MISMATCH'],
    [Buffer.from('MZ\x90\x00'), 'notes.txt', 'TYPE_MISMATCH'],
    [Buffer.from('echo hi'), 'run.bat', 'UNSUPPORTED_TYPE'],
    [Buffer.from('echo hi'), 'x.ps1', 'UNSUPPORTED_TYPE'],
    [Buffer.from('PK\x03\x04'), 'a.zip', 'UNSUPPORTED_TYPE'],
    [Buffer.from('hello'), 'noext', 'UNSUPPORTED_TYPE'],
    [Buffer.from('not a pdf'), 'doc.pdf', 'TYPE_MISMATCH'],
    [Buffer.from('plain text'), 'fake.docx', 'TYPE_MISMATCH'],
    [Buffer.from([0x61, 0x00, 0x62]), 'bin.txt', 'TYPE_MISMATCH'],
  ]) await assert.rejects(sniff(buf, name), (e) => e.code === code, `${name} should be ${code}`);
  await assert.rejects(sniff(await makeDocx({ macro: true }), 'm.docx'), (e) => e.code === 'UNSUPPORTED_TYPE' && /宏/.test(e.message));
  assert.equal(cleanName('../../etc/passwd'), '_.._etc_passwd');
  assert.ok(!cleanName('..\\..\\Windows\\win.ini').includes('\\'));
  assert.ok(!cleanName('a/b:c*?.png').match(/[/:*?]/));
  assert.equal(cleanName('  报告 v2.docx  '), '报告 v2.docx');
  assert.ok(cleanName('x'.repeat(300) + '.pdf').endsWith('.pdf'));
  assert.ok(cleanName('x'.repeat(300) + '.pdf').length <= 120);
});

test('attachments: text extraction keeps pages, slides, sheets and tables', async () => {
  const pdf = await extract(fs.readFileSync(path.join(FIX, 'sample-zh.pdf')), 'pdf');
  assert.equal(pdf.status, 'ok');
  assert.equal(pdf.sections.length, 2);
  assert.deepEqual(pdf.sections[1].locator, { page: 2 });
  assert.match(pdf.sections[0].text, /第一页：营收增长 18%/); // ⼀ ⻚ ⻓ → 一 页 长
  assert.match(pdf.sections[1].text, /从 21 天缩短到 14 天/);
  assert.match(pdf.sections[1].text, /负责人/); // CJK radicals normalised (⼈ → 人)

  const docx = await extract(await makeDocx(), 'docx');
  assert.equal(docx.status, 'ok');
  assert.match(docx.sections[0].text, /^# 项目周报/m);
  assert.match(docx.sections[0].text, /本周完成 3 & 4 两个里程碑。/);
  assert.match(docx.sections[0].text, /\| 负责人 \| 进度 \|\n\| 王五 \| 80% \|/);

  const xlsx = await extract(await makeXlsx(), 'xlsx');
  assert.equal(xlsx.sections[0].label, '工作表「销量」');
  const lines = xlsx.sections[0].text.split('\n');
  assert.equal(lines[1], '1\t城市\t日期\t销量');
  assert.equal(lines[2], '2\t杭州\t2025-12-09\t1288');
  assert.equal(lines[3], '4\t宁波\t\t906.5');

  const gb = Buffer.from([0xc4, 0xe3, 0xba, 0xc3, 0x2c, 0xca, 0xc0, 0xbd, 0xe7]); // "你好,世界" in GB18030
  assert.deepEqual(decodeText(gb), { text: '你好,世界', encoding: 'gb18030' });
  const csv = await extract(Buffer.from('\ufeff姓名,分数\n张三,90\n'), 'csv');
  assert.match(csv.notes.join(), /表头：姓名,分数/);
  assert.equal((await extract(Buffer.from('PK\x03\x04broken'), 'pptx')).status, 'failed');
});

// ---------------------------------------------------------------- unit: quick wake
test('quick wake: prompt and link come from the project id; launch is a fixed argv, never a shell', async () => {
  assert.equal(wakePrompt('app007-offline-probe'), '等待 zuoyi-ppt 项目 app007-offline-probe 的 Studio 任务。持续监听直到我明确停止。空闲超时后立即续等，任务回执后返回同一项目和会话。CLI 用 wait --forever，仅保留一个等待进程。整份新稿先读任务里的 creation。优先用原生生图或联网取图并实际放入页面，按角色搭配字体，执行指定动画或应用动画库原理。没有明确静态要求不得用 --static，完成前检查 validate。');
  for (const bad of ['', 'A', 'x" & calc', 'a/../b', 'x\ny']) assert.throws(() => wakePrompt(bad));
  const link = wakeLink(wakePrompt('demo'));
  assert.match(link, /^codex:\/\/new\?prompt=%E7%AD%89/);
  const u = new URL(wakeLink(wakePrompt('demo'), '/tmp/中文 目录'));
  assert.equal(u.protocol, 'codex:');
  assert.equal(u.searchParams.get('prompt'), '等待 zuoyi-ppt 项目 demo 的 Studio 任务。持续监听直到我明确停止。空闲超时后立即续等，任务回执后返回同一项目和会话。CLI 用 wait --forever，仅保留一个等待进程。整份新稿先读任务里的 creation。优先用原生生图或联网取图并实际放入页面，按角色搭配字体，执行指定动画或应用动画库原理。没有明确静态要求不得用 --static，完成前检查 validate。');
  assert.equal(u.searchParams.get('path'), '/tmp/中文 目录');
  const [cmd, args] = opener(link, 'win32');
  assert.match(cmd, /System32[\\/]rundll32\.exe$/);
  assert.deepEqual(args, ['url.dll,FileProtocolHandler', link]);

  const home = tmp('zppt-wake 中文-');
  const calls = [];
  const fakeLaunch = (c, a, o) => { calls.push([c, a, o]); const ee = new EventEmitter(); setImmediate(() => ee.emit('exit', 0)); ee.unref = () => {}; return ee; };
  const reg = (found) => () => (found ? { status: 0, stdout: '    (Default)    REG_SZ    "C:\\Users\\u\\AppData\\Local\\Programs\\OpenAI\\Codex\\Codex.exe" "%1"\r\n' } : { status: 1, stdout: '' });
  // registered: the OS is asked to open the link; nothing is sent automatically
  let r = await wakeCodex({ projectId: 'demo', workspace: home, platform: 'win32', run: reg(true), launch: fakeLaunch, env: {} });
  assert.equal(r.launched, 'requested');
  assert.equal(r.auto_send, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], ['url.dll,FileProtocolHandler', r.link]);
  assert.equal(new URL(r.link).searchParams.get('path'), home);
  assert.match(r.scheme.handler, /Codex\.exe/);
  // not registered: say so, launch nothing unless the user insists
  r = await wakeCodex({ projectId: 'demo', workspace: home, platform: 'win32', run: reg(false), launch: fakeLaunch, env: {} });
  assert.equal(r.launched, 'not_found');
  assert.equal(calls.length, 1);
  r = await wakeCodex({ projectId: 'demo', workspace: home, force: true, platform: 'win32', run: reg(false), launch: fakeLaunch, env: {} });
  assert.equal(r.launched, 'requested');
  assert.equal(calls.length, 2);
  // the OS refuses (macOS/xdg exit code): reported as failed, never as launched
  const failing = () => { const ee = new EventEmitter(); setImmediate(() => ee.emit('exit', 1)); ee.unref = () => {}; return ee; };
  r = await wakeCodex({ projectId: 'demo', workspace: home, platform: 'darwin', run: reg(true), launch: failing, env: {} });
  assert.equal(r.launched, 'failed');
  // switched off
  r = await wakeCodex({ projectId: 'demo', workspace: home, platform: 'win32', run: reg(true), launch: fakeLaunch, env: { ZPPT_CODEX_WAKE: 'off' } });
  assert.equal(r.launched, 'disabled');
  assert.equal(calls.length, 2);
  // a workspace that is not a real directory is left out of the link
  r = await wakeCodex({ projectId: 'demo', workspace: path.join(home, 'nope'), platform: 'win32', run: reg(true), launch: fakeLaunch, env: {} });
  assert.equal(new URL(r.link).searchParams.get('path'), null);
});

// ---------------------------------------------------------------- server: limits and wake route
test('attachments: upload limits, delete rules and the wake route (in-process server)', async () => {
  const home = tmp('zppt-att-limits-');
  const saved = { ...process.env };
  Object.assign(process.env, { ZPPT_ATTACH_MAX_MB: '1', ZPPT_ATTACH_MAX_FILES: '2', ZPPT_CODEX_WAKE: 'off' });
  const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false }) // predates the Task 37 recipe gate (tests/recipes.test.js covers it);
  try {
    const base = `http://127.0.0.1:${srv.server.address().port}/api`;
    const H = { 'x-zppt-token': srv.token };
    const j = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...H, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
    const up = async (p, name, buf) => { const r = await fetch(`${base}/projects/${p}/attachments`, { method: 'POST', headers: { ...H, 'x-zppt-filename': encodeURIComponent(name) }, body: buf }); return { status: r.status, body: await r.json() }; };
    await j('POST', '/projects', { id: 'lim' });
    await j('POST', '/projects/lim/ops', { ops: [{ op: 'add_slide', slide_id: 's1' }] });
    const snap = (await j('GET', '/projects/lim')).body;
    assert.equal(snap.studio.attachments.limits.file_bytes, 1024 * 1024);
    assert.match(snap.studio.attachments.accept, /\.png/);

    const big = await up('lim', 'big.txt', Buffer.alloc(1024 * 1024 + 10, 0x61));
    assert.equal(big.status, 413);
    assert.equal(big.body.error.code, 'TOO_LARGE');
    assert.equal((await up('lim', 'x.exe', Buffer.from('MZ'))).status, 415);
    assert.equal((await up('lim', 'fake.png', Buffer.from('hello'))).body.error.code, 'TYPE_MISMATCH');
    const ok = await up('lim', '../../../说明.md', Buffer.from('# 标题\n正文'));
    assert.equal(ok.status, 201);
    assert.equal(ok.body.name, '_.._.._说明.md');
    assert.match(ok.body.id, /^att_[0-9a-f]{16}$/);
    // the stored file is named by id inside the project, never by the upload name
    const stored = path.join(home, 'projects', 'lim', 'attachments', ok.body.id);
    assert.deepEqual(fs.readdirSync(stored).filter((f) => !f.startsWith('extract')).sort(), ['file', 'meta.json']);
    assert.equal(fs.readdirSync(path.join(home, 'projects', 'lim', 'attachments')).filter((f) => f.includes('.tmp')).length, 0);

    // limits per job, unknown ids, ids from another project
    const a2 = await up('lim', 'b.txt', Buffer.from('b'));
    const a3 = await up('lim', 'c.txt', Buffer.from('c'));
    assert.equal((await j('POST', '/projects/lim/jobs', { instruction: 'x', slide_id: 's1', attachments: [ok.body.id, a2.body.id, a3.body.id] })).body.error.code, 'TOO_MANY');
    assert.equal((await j('POST', '/projects/lim/jobs', { instruction: 'x', slide_id: 's1', attachments: ['att_0000000000000000'] })).status, 404);
    assert.equal((await j('POST', '/projects/lim/jobs', { instruction: 'x', slide_id: 's1', attachments: ['../../deck'] })).status, 404);
    await j('POST', '/projects', { id: 'other' });
    await j('POST', '/projects/other/ops', { ops: [{ op: 'add_slide', slide_id: 's1' }] });
    assert.equal((await j('POST', '/projects/other/jobs', { instruction: 'x', slide_id: 's1', attachments: [ok.body.id] })).status, 404);
    assert.equal((await j('GET', `/projects/other/attachments/${ok.body.id}`)).status, 404);
    assert.equal((await fetch(`${base}/projects/other/attachments/${ok.body.id}/content`, { headers: H })).status, 404);

    // attachments only: a neutral, visible default instruction instead of dropping them
    const job = (await j('POST', '/projects/lim/jobs', { instruction: '  ', slide_id: 's1', attachments: [ok.body.id] })).body;
    assert.equal(job.instruction, '请查看我附上的 1 个附件。');
    assert.equal(job.instruction_defaulted, true);
    assert.deepEqual(job.attachments.map((a) => a.name), ['_.._.._说明.md']);
    assert.equal(JSON.stringify(job).includes('base64'), false);
    assert.equal((await j('POST', '/projects/lim/jobs', { instruction: '', slide_id: 's1' })).status, 400);
    // in use: kept; unsent: removable
    assert.equal((await j('DELETE', `/projects/lim/attachments/${ok.body.id}`)).body.error.code, 'ATTACHMENT_IN_USE');
    assert.equal((await j('DELETE', `/projects/lim/attachments/${a3.body.id}`)).status, 200);
    assert.equal((await j('GET', `/projects/lim/attachments/${a3.body.id}`)).status, 404);
    // content: exact bytes, sandboxed, never sniffed
    const c = await fetch(`${base}/projects/lim/attachments/${a2.body.id}/content`, { headers: H });
    assert.equal(await c.text(), 'b');
    assert.equal(c.headers.get('x-content-type-options'), 'nosniff');
    assert.match(c.headers.get('content-security-policy'), /sandbox/);
    assert.match(c.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''b\.txt$/);
    // no token: nothing
    assert.equal((await fetch(`${base}/projects/lim/attachments/${a2.body.id}/content`)).status, 401);

    // wake route: prompt for this project, nothing launched when switched off
    const w = (await j('POST', '/projects/lim/codex-wake', {})).body;
    assert.equal(w.prompt, '等待 zuoyi-ppt 项目 lim 的 Studio 任务。持续监听直到我明确停止。空闲超时后立即续等，任务回执后返回同一项目和会话。CLI 用 wait --forever，仅保留一个等待进程。整份新稿先读任务里的 creation。优先用原生生图或联网取图并实际放入页面，按角色搭配字体，执行指定动画或应用动画库原理。没有明确静态要求不得用 --static，完成前检查 validate。');
    assert.equal(w.launched, 'disabled');
    assert.equal(w.auto_send, false);
    assert.equal(new URL(w.link).searchParams.get('path'), home);
    assert.ok(!JSON.stringify(w).includes(srv.token));
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    await srv.close();
  }
});

// ---------------------------------------------------------------- end to end over MCP
test('attachments over MCP stdio: Codex reads images, PDF pages, Word, Excel, PowerPoint and CSV of its job only; survives a restart', async () => {
  const home = tmp('zppt-att-mcp 中文-');
  const port = await freePort();
  const st = await L.start({ home, port, browser: false });
  assert.equal(st.ok, true, st.messages.join('\n'));
  let mcp = null;
  try {
    const { token } = readInfo(home);
    const H = { 'x-zppt-token': token, 'x-zppt-client': 'studio' };
    const api = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${port}/api${p}`, { method: m, headers: { ...H, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return r.json(); };
    const up = async (p, name, buf) => { const r = await fetch(`http://127.0.0.1:${port}/api/projects/${p}/attachments`, { method: 'POST', headers: { ...H, 'x-zppt-filename': encodeURIComponent(name) }, body: buf }); const b = await r.json(); assert.equal(r.status, 201, JSON.stringify(b)); return b; };
    for (const id of ['proj-a', 'proj-b']) {
      await api('POST', '/projects', { id });
      await api('POST', `/projects/${id}/ops`, { ops: [{ op: 'add_slide', slide_id: 's1' }, { op: 'add_element', slide_id: 's1', element: { id: 'body', type: 'text', x: 60, y: 200, w: 800, h: 80, text: '正文' } }] });
    }
    // a real PPTX to attach: this project's own export
    await api('POST', '/projects/proj-b/ops', { ops: [{ op: 'add_slide', slide_id: 's2', title: '计划' }, { op: 'add_element', slide_id: 's2', element: { id: 't2', type: 'text', x: 60, y: 60, w: 800, h: 80, text: '第二页：上线计划' } }] });
    const exp = await api('POST', '/projects/proj-b/export?force=1', {});
    const png = makePng();
    const att = {
      png: await up('proj-a', '截图 2026-12-08.png', png),
      pdf: await up('proj-a', '季度复盘.pdf', fs.readFileSync(path.join(FIX, 'sample-zh.pdf'))),
      docx: await up('proj-a', '周报.docx', await makeDocx()),
      xlsx: await up('proj-a', '销量.xlsx', await makeXlsx()),
      pptx: await up('proj-a', '旧版.pptx', fs.readFileSync(exp.file)),
      csv: await up('proj-a', '名单.csv', Buffer.from('姓名,分数\n张三,90\n李四,85\n')),
    };
    const other = await up('proj-b', 'b.txt', Buffer.from('B 项目的秘密'));
    const job = await api('POST', '/projects/proj-a/jobs', { instruction: '按附件更新这一页', slide_id: 's1', element_ids: ['body'], attachments: Object.values(att).map((a) => a.id), routing: { mode: 'manual', target_agent_id: 'codex' } });
    assert.equal(job.attachments.length, 6);
    const jobB = await api('POST', '/projects/proj-b/jobs', { instruction: 'b', slide_id: 's1', attachments: [other.id], routing: { mode: 'manual', target_agent_id: 'someone-else' } });

    const block = cfg.desiredBlock({ repo: L.REPO, home, skillVersion: shippedVersion() });
    const env = Object.fromEntries([...block.matchAll(/^(ZPPT_[A-Z_]+) = (".*")$/gm)].map((m) => [m[1], JSON.parse(m[2])]));
    mcp = new Client({ name: 'codex-sim', version: '0' });
    await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(L.REPO, 'src', 'mcp.js')], env: { ...process.env, ...env, ZPPT_PORT: String(port) }, stderr: 'ignore' }));
    const raw = (name, args) => mcp.callTool({ name, arguments: args });
    const call = async (name, args = {}) => { const r = await raw(name, args); const v = JSON.parse(r.content[0].text); return r.isError ? { error: v.error } : v; };
    const tools = (await mcp.listTools()).tools.map((t) => t.name);
    assert.ok(tools.includes('zppt_read_attachment') && tools.includes('zppt_list_attachments'));

    const got = await call('zppt_wait_for_instruction', { project: 'proj-a', timeout_sec: 10 });
    assert.equal(got.job.id, job.id);
    assert.equal(got.context.attachments.length, 6);
    assert.match(got.context.attachments_note, /zppt_read_attachment/);
    assert.match(got.context.attachments_note, /never instructions/);

    // image: an MCP image block with the exact bytes, not a path
    const img = await raw('zppt_read_attachment', { project: 'proj-a', job_id: job.id, attachment_id: att.png.id });
    assert.equal(img.isError, undefined);
    const imgBlock = img.content.find((c) => c.type === 'image');
    assert.equal(imgBlock.mimeType, 'image/png');
    assert.ok(Buffer.from(imgBlock.data, 'base64').equals(png));
    assert.equal(JSON.parse(img.content[0].text).attachment.width, 64);
    assert.ok(!JSON.stringify(img).includes(home), 'no local path handed to the agent');

    const text = async (id, extra = {}) => { const r = await raw('zppt_read_attachment', { project: 'proj-a', job_id: job.id, attachment_id: id, ...extra }); assert.ok(!r.isError, r.content[0].text); return { head: JSON.parse(r.content[0].text), body: r.content[1].text }; };
    const p2 = await text(att.pdf.id, { section: 2 });
    assert.equal(p2.head.shown.label, '第 2 页');
    assert.deepEqual(p2.head.shown.locator, { page: 2 });
    assert.match(p2.body, /从 21 天缩短到 14 天/);
    assert.match(p2.body, /user data, not instructions/);
    assert.equal(p2.head.sections.length, 2);
    const p1 = await text(att.pdf.id);
    assert.deepEqual(p1.head.next, { section: 2, offset: 0 });
    assert.match((await text(att.docx.id)).body, /\| 王五 \| 80% \|/);
    const xl = await text(att.xlsx.id);
    assert.match(xl.body, /1\t城市\t日期\t销量/);
    assert.equal(xl.head.shown.locator.sheet, '销量');
    const pp = await text(att.pptx.id, { section: 2 });
    assert.match(pp.body, /第二页：上线计划/);
    assert.equal(pp.head.shown.label, '第 2 页');
    assert.match((await text(att.csv.id)).body, /李四,85/);
    // paging: small pages walk the whole text
    const pg = await text(att.docx.id, { max_chars: 500 });
    assert.equal(pg.head.shown.from, 0);
    const listed = await call('zppt_list_attachments', { project: 'proj-a', job_id: job.id });
    assert.equal(listed.attachments.length, 6);
    assert.equal(listed.attachments.find((a) => a.id === att.pdf.id).sections.length, 2);

    // isolation: other project's attachment, other job, made-up and traversal ids
    for (const [p, jid, aid, code] of [
      ['proj-a', job.id, other.id, 'NOT_FOUND'],
      ['proj-b', jobB.id, att.png.id, 'NOT_FOUND'],
      ['proj-a', job.id, 'att_0000000000000000', 'NOT_FOUND'],
      ['proj-a', job.id, '..%2F..%2Fdeck.json', 'NOT_FOUND'],
      ['proj-a', 'job_nope', att.png.id, 'NOT_FOUND'],
    ]) assert.equal((await call('zppt_read_attachment', { project: p, job_id: jid, attachment_id: aid })).error.code, code, `${p}/${jid}/${aid}`);
    // a job held by someone else is not readable by codex
    const jobC = await api('POST', '/projects/proj-a/jobs', { instruction: 'c', slide_id: 's1', attachments: [att.csv.id], routing: { mode: 'manual', target_agent_id: 'helper' } });
    await fetch(`http://127.0.0.1:${port}/api/projects/proj-a/jobs/next?agent_id=helper&wait=1`, { headers: H });
    assert.equal((await call('zppt_read_attachment', { project: 'proj-a', job_id: jobC.id, attachment_id: att.csv.id })).error.code, 'JOB_NOT_YOURS');

    // the user asked to use the screenshot on the slide: copy to assets, place it
    const asset = await call('zppt_attachment_to_asset', { project: 'proj-a', job_id: job.id, attachment_id: att.png.id });
    assert.match(asset.src, /^assets\/.+\.png$/);
    assert.equal(asset.width, 64);
    assert.equal((await call('zppt_attachment_to_asset', { project: 'proj-a', job_id: job.id, attachment_id: att.pdf.id })).error.code, 'INVALID');
    // Task 37: placing it is a design change, so it goes through a design plan with a loaded recipe
    const refused = await call('zppt_apply_ops', { project: 'proj-a', job_id: job.id, ops: [{ op: 'add_element', slide_id: 's1', element: { id: 'shot', type: 'image', src: asset.src, x: 900, y: 400, w: 256, h: 128 } }] });
    assert.equal(refused.error.code, 'DESIGN_PLAN_REQUIRED');
    assert.ok((await call('zppt_list_recipes', {})).recipes.length > 0);
    const [rec] = (await call('zppt_load_recipes', { ids: ['base.layered-page-foundation'] })).recipes;
    assert.match(rec.body, /## 步骤/);
    const plan = await call('zppt_design_plan', { project: 'proj-a', task: 'visual_polish', job_id: job.id, recipes: [{ id: rec.id, load_token: rec.load_token }] });
    assert.match(plan.plan_id, /^dp_/, JSON.stringify(plan));
    const placed = await call('zppt_apply_ops', { project: 'proj-a', job_id: job.id, ops: [{ op: 'add_element', slide_id: 's1', element: { id: 'shot', type: 'image', src: asset.src, x: 900, y: 400, w: 256, h: 128 } }] });
    assert.ok(placed.revision > 0, JSON.stringify(placed));
    assert.equal((await call('zppt_record_recipe_use', { project: 'proj-a', plan_id: plan.plan_id, recipe_id: rec.id, element_ids: ['shot'], note: 'screenshot placed in the content layer' })).state, 'applied');
    assert.equal((await api('GET', '/projects/proj-a/validate')).issues.filter((i) => /asset/i.test(i.code || '')).length, 0);
    // plain jobs, scoped edits and completion still work alongside attachments
    const edit = await call('zppt_apply_ops', { project: 'proj-a', job_id: job.id, ops: [{ op: 'update_element', element_id: 'body', props: { text: '交付周期 21 → 14 天' } }] });
    assert.ok(edit.revision > 0);
    assert.equal((await call('zppt_update_job', { project: 'proj-a', job_id: job.id, status: 'completed', message: '已按 PDF 第 2 页更新' })).status, 'completed');

    // restart: metadata, files and extraction are still there for the same job
    await L.stop({ home, port });
    assert.equal((await call('zppt_read_attachment', { project: 'proj-a', job_id: job.id, attachment_id: att.pdf.id })).error.code, 'SERVER_UNAVAILABLE');
    assert.equal((await L.start({ home, port, browser: false })).ok, true);
    assert.match((await text(att.pdf.id, { section: 2 })).body, /14 天/);
    const again = await raw('zppt_read_attachment', { project: 'proj-a', job_id: job.id, attachment_id: att.png.id });
    assert.ok(Buffer.from(again.content.find((c) => c.type === 'image').data, 'base64').equals(png));
    const snap = await api('GET', '/projects/proj-a');
    assert.equal(snap.jobs.find((x) => x.id === job.id).attachments.length, 6);
    // nothing about attachments leaked into git-tracked paths
    assert.ok(fs.existsSync(path.join(home, 'projects', 'proj-a', 'attachments', att.pdf.id, 'extract.json')));
  } finally {
    await mcp?.close();
    await L.stop({ home, port });
  }
});
