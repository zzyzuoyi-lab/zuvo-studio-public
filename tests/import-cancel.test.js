// APP-023b: cancelling an import changes nothing — not on the parser, not in the store,
// not over HTTP while the server is still parsing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { parsePptx } from '../src/import/pptx.js';
import { Store } from '../src/runtime/store.js';
import { startServer } from '../src/server.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let big = null;
const bigFile = () => {
  if (big) return big;
  const dir = tmp('zppt-cancel-');
  big = path.join(dir, 'big.pptx');
  execFileSync(process.execPath, [path.join(REPO, 'scripts', 'bench', 'import-bench.mjs'), '--synthetic', '400', '30', big], { stdio: 'ignore' });
  return big;
};

test('parser and store stop on an aborted signal and leave nothing behind', async () => {
  const buf = fs.readFileSync(bigFile());
  const ac = new AbortController(); ac.abort();
  await assert.rejects(parsePptx(buf, { signal: ac.signal }), (e) => e.code === 'CANCELLED');
  const root = tmp('zppt-cancel-store-');
  const store = new Store(root);
  await assert.rejects(store.importPptx(buf, { filename: 'big.pptx', signal: ac.signal }), (e) => e.code === 'CANCELLED');
  assert.deepEqual(fs.readdirSync(root).filter((f) => !f.startsWith('.')), [], 'no project folder created');
  assert.equal(store.list().length, 0);
});

test('HTTP: closing the request while the server parses cancels the import (new project and append)', async () => {
  const home = tmp('zppt-cancel-http-');
  const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false });
  const port = srv.server.address().port;
  const token = srv.token;
  const buf = fs.readFileSync(bigFile());
  const send = (p) => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: `/api${p}`, method: 'POST', headers: { 'x-zppt-token': token, 'x-zppt-filename': 'big.pptx', 'content-type': 'application/octet-stream', 'content-length': buf.length } });
    req.on('error', () => resolve('aborted'));
    req.on('response', (r) => { r.resume(); resolve(r.statusCode); });
    req.end(buf, () => setTimeout(() => req.destroy(), 60)); // the upload is done; the server is parsing
  });
  const api = async (m, p, b) => (await fetch(`http://127.0.0.1:${port}/api${p}`, { method: m, headers: { 'x-zppt-token': token, 'content-type': 'application/json' }, body: b && JSON.stringify(b) })).json();
  try {
    assert.equal(await send('/import/pptx?title=big'), 'aborted');
    await new Promise((r) => setTimeout(r, 1500)); // let the server reach its check
    assert.equal((await api('GET', '/projects')).projects.length, 0, 'no project was created');

    await api('POST', '/projects', { id: 'keep', title: 'keep' });
    await api('POST', '/projects/keep/ops', { actor: { kind: 'human', id: 't' }, ops: [{ op: 'add_slide', slide_id: 's1' }] });
    const before = await api('GET', '/projects/keep');
    assert.equal(await send('/projects/keep/import-pptx?index=1'), 'aborted');
    await new Promise((r) => setTimeout(r, 1500));
    const after = await api('GET', '/projects/keep');
    assert.equal(after.deck.slides.length, 1, 'nothing appended');
    assert.equal(after.deck.revision, before.deck.revision);
  } finally { await srv.close(); }
});
