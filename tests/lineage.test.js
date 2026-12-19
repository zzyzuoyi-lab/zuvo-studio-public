// APP-023c: edit memory travels with an exported PPTX and comes back on re-import.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { exportPptx } from '../src/export/pptx.js';
import { stampMemory } from '../src/export/identity.js';
import { parsePptx } from '../src/import/pptx.js';
import { Store } from '../src/runtime/store.js';

const A = { kind: 'human', id: 't' };

function project(root) {
  const store = new Store(root, { recipeGate: false });
  const p = store.create({ id: 'src', title: '季度复盘 <终稿> & 附录' });
  p.apply({ actor: A, summary: '封面', ops: [
    { op: 'add_slide', slide_id: 'cover' },
    { op: 'add_element', slide_id: 'cover', element: { id: 'title', type: 'text', x: 80, y: 60, w: 800, h: 90, text: '季度经营复盘', fontSize: 48 } },
  ] });
  p.apply({ actor: { kind: 'agent', id: 'codex' }, summary: '数据页', ops: [
    { op: 'add_slide', slide_id: 'data' },
    { op: 'add_element', slide_id: 'data', element: { id: 'kpi', type: 'shape', shape: 'roundRect', x: 100, y: 100, w: 300, h: 160, fill: '1F4E79', text: '+21%' } },
  ] });
  p.apply({ actor: A, summary: '结尾', ops: [{ op: 'add_slide', slide_id: 'end' }, { op: 'add_element', slide_id: 'end', element: { id: 'bye', type: 'text', x: 80, y: 300, w: 600, h: 80, text: '谢谢' } }] });
  return { store, p };
}
async function exported(p) {
  return (await stampMemory(await exportPptx(p.deck), p.deck, { project: p.id, history: p.history.items })).buffer;
}
async function edit(buf, fn) {
  const zip = await JSZip.loadAsync(buf);
  await fn(zip);
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('lineage: an untouched export comes back with the same ids, history and "no change outside"', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-'));
  const { store, p } = project(root);
  const buf = await exported(p);
  const parsed = await parsePptx(buf);
  assert.equal(parsed.memory.project, 'src');
  assert.equal(parsed.memory.title, '季度复盘 <终稿> & 附录', 'JSON inside CDATA survives > and &');
  assert.deepEqual(parsed.slides.map((s) => s.zid), ['cover', 'data', 'end']);
  assert.deepEqual(parsed.slides.map((s) => s.fp), parsed.memory.slides.map((s) => s.fp));

  const r = await store.importPptx(buf, { filename: 'back.pptx' });
  const q = store.get(r.project);
  assert.deepEqual(q.deck.slides.map((s) => s.id), ['cover', 'data', 'end']);
  assert.ok(q.deck.slides[0].elements.some((e) => e.id === 'title'), 'element ids come back from shape names');
  assert.deepEqual(r.lineage.changed, []);
  assert.match(r.lineage.desc, /没有在外部改动/);
  const h = q.historyList().items;
  assert.equal(h[0].kind, 'import');
  assert.match(h[0].desc, /来自「季度复盘/);
  const inherited = h.filter((i) => i.kind === 'inherited');
  assert.equal(inherited.length, 3);
  assert.ok(inherited.every((i) => i.status === 'view_only'), 'earlier steps are shown, not offered for undo');
  assert.ok(inherited.some((i) => i.actor?.id === 'codex'));
  // the inherited step points at a slide that exists again
  assert.deepEqual(inherited.find((i) => i.actor?.id === 'codex').slides, [2]);
});

test('lineage: changes made outside are reported per slide; added, deleted and reordered slides too', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-'));
  const { store, p } = project(root);
  const buf = await exported(p);
  // "PowerPoint": change the KPI text on slide 2, delete slide 3's object, move slide 3 before slide 1
  const changed = await edit(buf, async (zip) => {
    const s2 = await zip.file('ppt/slides/slide2.xml').async('string');
    zip.file('ppt/slides/slide2.xml', s2.replace('+21%', '+25%'));
    const pres = await zip.file('ppt/presentation.xml').async('string');
    const ids = [...pres.matchAll(/<p:sldId [^>]*\/>/g)].map((m) => m[0]);
    zip.file('ppt/presentation.xml', pres.replace(ids.join(''), [ids[2], ids[0], ids[1]].join('')));
  });
  const r = await store.importPptx(changed, { filename: 'edited.pptx' });
  assert.deepEqual(r.lineage.changed, [3], 'slide "data" is now page 3 and its text changed');
  assert.equal(r.lineage.same, 2);
  assert.equal(r.lineage.reordered, true);
  assert.match(r.lineage.desc, /改了第 3 页/);
  assert.match(r.lineage.desc, /调整了页面顺序/);
  assert.deepEqual(store.get(r.project).deck.slides.map((s) => s.id), ['end', 'cover', 'data']);

  // ids that already exist in the target deck are not reused (append into the source project)
  const parsed = await parsePptx(changed);
  const res = p.importParsed(parsed);
  assert.equal(new Set(p.deck.slides.map((s) => s.id)).size, p.deck.slides.length);
  assert.equal(res.slide_ids.length, 3);
  assert.ok(res.slide_ids.every((id) => !['cover', 'data', 'end'].includes(id)));
});

test('lineage: a third-party file gets one inferred entry from its properties, never fake steps', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-'));
  const { store, p } = project(root);
  // plain export, no memory; give it the properties PowerPoint writes
  const plain = await edit(await exportPptx(p.deck), async (zip) => {
    const core = await zip.file('docProps/core.xml').async('string');
    zip.file('docProps/core.xml', core.replace(/<dc:creator>[^<]*<\/dc:creator>/, '<dc:creator>王老师</dc:creator>').replace(/<cp:revision>\d+<\/cp:revision>/, '<cp:revision>37</cp:revision>'));
    const app = await zip.file('docProps/app.xml').async('string');
    zip.file('docProps/app.xml', app.replace(/<TotalTime>\d*<\/TotalTime>|<\/Properties>/, (m) => (m.startsWith('<TotalTime') ? '<TotalTime>725</TotalTime>' : `<TotalTime>725</TotalTime>${m}`)));
  });
  const parsed = await parsePptx(plain);
  assert.equal(parsed.memory, null);
  assert.equal(parsed.slides[0].zid, undefined);
  const r = await store.importPptx(plain, { filename: 'third.pptx' });
  assert.equal(r.lineage, undefined);
  const h = store.get(r.project).historyList().items;
  assert.equal(h[0].kind, 'import');
  const inf = h.filter((i) => i.kind === 'inferred');
  assert.equal(inf.length, 1, 'exactly one inferred entry');
  assert.ok(!h.some((i) => i.kind === 'inherited'));
  assert.match(inf[0].desc, /外部文件，没有逐步编辑记录/);
  assert.match(inf[0].desc, /王老师/);
  assert.match(inf[0].desc, /保存过 37 次/);
  assert.match(inf[0].desc, /约 12 小时/);
  assert.equal(inf[0].status, 'view_only');
});

test('lineage: the stamped file is a valid package (rels, content types, custom properties)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-'));
  const { p } = project(root);
  const zip = await JSZip.loadAsync(await exported(p));
  const ct = await zip.file('[Content_Types].xml').async('string');
  assert.match(ct, /PartName="\/docProps\/custom.xml"/);
  assert.match(ct, /PartName="\/customXml\/itemProps1.xml"/);
  assert.match(await zip.file('_rels/.rels').async('string'), /Target="docProps\/custom.xml"/);
  assert.match(await zip.file('ppt/_rels/presentation.xml.rels').async('string'), /Target="..\/customXml\/item1.xml"/);
  const custom = await zip.file('docProps/custom.xml').async('string');
  assert.match(custom, /name="zppt.project"><vt:lpwstr>src</);
  for (const v of custom.match(/<vt:lpwstr>[^<]*<\/vt:lpwstr>/g)) assert.ok(v.length < 255 + 23, 'Office keeps at most 255 characters per property');
  assert.match(await zip.file('ppt/slides/slide1.xml').async('string'), /<p:cSld name="zppt:cover"/);
  assert.ok(!(await zip.file('customXml/item1.xml').async('string')).includes(']]>]]>'));
});

test('lineage HTTP: new deck -> alternating edits -> export -> restart -> re-import -> preview and undo an earlier step', async () => {
  const { startServer } = await import('../src/server.js');
  const { client } = await import('../src/client.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-http-'));
  let srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false });
  let file, companionPath;
  try {
    const c = client(srv.info);
    await c.create('loop', '闭环');
    await c.apply('loop', { actor: A, ops: [{ op: 'add_slide', slide_id: 'p1' }, { op: 'add_element', slide_id: 'p1', element: { id: 'h1', type: 'text', x: 80, y: 80, w: 800, h: 90, text: '初稿标题' } }] });
    await c.apply('loop', { actor: { kind: 'agent', id: 'codex' }, ops: [{ op: 'update_element', element_id: 'h1', props: { text: 'Agent 改的标题' } }] });
    await c.apply('loop', { actor: A, ops: [{ op: 'add_slide', slide_id: 'p2' }, { op: 'add_element', slide_id: 'p2', element: { id: 'b2', type: 'text', x: 80, y: 80, w: 600, h: 90, text: '第二页' } }] });
    await c.apply('loop', { actor: A, ops: [{ op: 'update_element', element_id: 'b2', props: { text: '第二页（用户改）' } }] });
    const e = await c.export('loop', true);
    assert.ok(e.export_id && fs.existsSync(e.companion));
    file = e.file; companionPath = e.companion;
  } finally { await srv.close(); }

  // "close the project / restart the service"
  srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false });
  try {
    const c = client(srv.info);
    // page 2 is edited outside before re-import
    const edited = await edit(fs.readFileSync(file), async (zip) => {
      const s2 = await zip.file('ppt/slides/slide2.xml').async('string');
      zip.file('ppt/slides/slide2.xml', s2.replace('第二页（用户改）', '第二页（PowerPoint 改）'));
    });
    const r = await c.importPptx('loop.pptx', edited, { id: 'loop-back' });
    assert.equal(r.lineage.companion, 'matched');
    assert.deepEqual(r.lineage.changed, [2]);
    const items = (await c.history('loop-back')).items.filter((i) => i.kind === 'inherited');
    const agentStep = items.find((i) => i.actor?.id === 'codex');
    const page2Step = items.find((i) => /第二页（用户改）|b2/.test(JSON.stringify(i)) && i.actor?.kind === 'human' && i.slides.includes(2));
    assert.equal(agentStep.status, 'undoable', 'page 1 came back unchanged, so its steps can be undone');
    assert.equal(page2Step.status, 'view_only');
    assert.match(page2Step.undo_note, /导出后被改动/);

    const pv = await c.previewRevert('loop-back', { tx_ids: [agentStep.tx] });
    assert.equal(pv.ok, true, JSON.stringify(pv.problems || pv.conflicts));
    assert.ok(pv.changes.some((l) => /改回原来的样子/.test(l.text)));
    await c.revert('loop-back', { tx_ids: [agentStep.tx], base_revision: pv.base_revision });
    const deck = (await c.snapshot('loop-back')).deck;
    assert.equal(deck.slides[0].elements.find((x) => x.id === 'h1').text, '初稿标题');
    assert.equal(deck.slides[1].elements.find((x) => x.id === 'b2').text, '第二页（PowerPoint 改）', 'the unrelated outside edit stays');
    const after = (await c.history('loop-back')).items;
    assert.equal(after[0].kind, 'revert');
    assert.equal(after.find((i) => i.tx === agentStep.tx).status, 'reverted', 'the original record is kept');
  } finally { await srv.close(); }

  // a companion from another export is refused, and steps stay view-only
  const store = new Store(path.join(home, 'projects'));
  const wrong = JSON.parse(fs.readFileSync(companionPath, 'utf8'));
  wrong.export_id = 'not-this-one';
  const r2 = await store.importPptx(fs.readFileSync(file), { id: 'loop-wrong', companion: wrong });
  assert.equal(r2.lineage.companion, 'rejected');
  assert.match(r2.lineage.desc, /不是同一次导出/);
  assert.ok(store.get('loop-wrong').historyList().items.filter((i) => i.kind === 'inherited').every((i) => i.status === 'view_only'));
});

test('lineage: if an editor drops the custom XML part but keeps custom properties, the companion still links it', async () => {
  const { startServer } = await import('../src/server.js');
  const { client } = await import('../src/client.js');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-lin-drop-'));
  const srv = await startServer({ port: 0, home, writeInfo: false, recipeGate: false });
  try {
    const c = client(srv.info);
    await c.create('drop', '丢部件');
    await c.apply('drop', { actor: A, ops: [{ op: 'add_slide', slide_id: 'only' }, { op: 'add_element', slide_id: 'only', element: { id: 'x1', type: 'text', x: 80, y: 80, w: 500, h: 80, text: '一' } }] });
    await c.apply('drop', { actor: A, ops: [{ op: 'update_element', element_id: 'x1', props: { text: '二' } }] });
    const e = await c.export('drop', true);
    const stripped = await edit(fs.readFileSync(e.file), async (zip) => {
      for (const n of Object.keys(zip.files)) if (n.startsWith('customXml/')) zip.remove(n);
      const rels = await zip.file('ppt/_rels/presentation.xml.rels').async('string');
      zip.file('ppt/_rels/presentation.xml.rels', rels.replace(/<Relationship [^>]*customXml[^>]*\/>/, ''));
    });
    const parsed = await parsePptx(stripped);
    assert.equal(parsed.memory, null);
    assert.equal(parsed.identity.export_id, e.export_id);
    const r = await c.importPptx('drop.pptx', stripped, { id: 'drop-back' });
    assert.equal(r.lineage.companion, 'matched');
    assert.ok(r.report.notes.some((n) => /按文件属性里的导出编号/.test(n.message)));
    const inh = (await c.history('drop-back')).items.filter((i) => i.kind === 'inherited');
    assert.equal(inh.length, 2);
    assert.deepEqual(inh.map((i) => i.status), ['undoable', 'conflict'], 'newest step undoable; the older one is blocked by it, as in the original project');
  } finally { await srv.close(); }
});
