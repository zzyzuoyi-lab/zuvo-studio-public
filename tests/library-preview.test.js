import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.js';
import { launchBrowser } from './helpers/browser.js';

// Use a shipped deck as the optional local variant. No private media required in CI.
async function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zuvo-preview-'));
  const pack = path.join(home, '.zppt', 'showcase');
  fs.mkdirSync(pack, { recursive: true });
  const id = 't009-local';
  for (const ext of ['json','jpg']) {
    fs.copyFileSync('previews/showcase/t009.' + ext, path.join(pack, id + '.' + ext));
  }
  const file = path.join(pack, id + '.json');
  const variant = JSON.parse(fs.readFileSync(file, 'utf8'));
  variant.slides[1].transition = { kind:'fade', duration:400 };
  fs.writeFileSync(file, JSON.stringify(variant));
  fs.writeFileSync(path.join(pack, 'index.json'), JSON.stringify({ T009: [{ id, name:'本机潮汐', count:2 }] }));
  const server = await startServer({ home, port:0, writeInfo:false });
  t.after(async () => {
    await server.close();
    fs.rmSync(home, { recursive:true, force:true, maxRetries:5 });
  });
  const get = url => fetch(server.info.url + '/api/' + url, { headers:{ 'x-zppt-token':server.info.token } });
  return { server, get, pack, id };
}

test('workspace studies coexist with installed variants and a missing video only disables its own study', async t => {
  const { get, pack, id } = await fixture(t);
  async function list() {
    const { recipes } = await (await get('motion-library')).json();
    assert.ok(recipes.length >= 41);
    return recipes.find(r => r.tutorials.includes('T009')).studies.map(s => s.id);
  }
  const all = await list();
  assert.equal(all[0], id);
  assert.ok(all.includes('t009') && all.includes('t009-tide'));
  const deck = await (await get('showcase/' + id + '.json')).json();
  deck.slides[1].elements.push({ type:'video', src:'m-00000000000000.mp4' });
  fs.writeFileSync(path.join(pack, id + '.json'), JSON.stringify(deck));
  assert.deepEqual(await list(), all.slice(1));
  assert.equal((await get('showcase/' + id + '.jpg')).status, 404);
});

test('every shipped study stays in the library even without the private collection', async t => {
  const { get } = await fixture(t);
  const index = JSON.parse(fs.readFileSync('previews/showcase/index.json', 'utf8'));
  const shipped = Object.values(index).flat();
  assert.equal(shipped.length,60);
  const { recipes } = await (await get('motion-library')).json();
  const visible = new Map(recipes.flatMap(r => r.studies.map(s => [s.id, s.count])));
  for (const study of shipped) assert.equal(visible.get(study.id), study.count, study.id);
});

test('preview navigates every variant in place and preserves speed, shortcuts and the search result', { timeout:60000 }, async t => {
  const { server } = await fixture(t);
  const project = server.store.create({ id:'variants', title:'Preview only' });
  const revision = project.deck.revision;
  const browser = await launchBrowser();
  if (!browser) return t.skip('Chromium unavailable');
  try {
    const p = browser.page;
    const frame = "document.querySelector('.lib-detail iframe')";
    const ready = frame + "?.style.opacity === '1'";
    const state = frame + ".contentWindow.libraryPlayer.state()";
    const study = id => `${ready} && new URL(${frame}.src).searchParams.get('study') === '${id}'`;
    await p.goto(server.info.url + '/?project=variants&library=motion');
    await p.waitFor("document.querySelector('.lib-card')");
    await p.clickSel('.lib-search input');
    await p.type('T009');
    assert.equal(await p.eval("document.querySelector('.lib-badge').textContent"), '3 个作品');
    await p.press('Enter');
    await p.waitFor(study('t009-local'));
    await p.press(' ');
    await p.waitFor(state + '.paused');
    const layers = await p.eval(`(() => {
      const win = ${frame}.contentWindow, player = win.libraryPlayer;
      return [100, 550, 200, 700].map(offset => {
        player.seek(player.pageStarts[1] + offset);
        return win.document.querySelectorAll('#stage .zp-stage').length;
      });
    })()`);
    assert.deepEqual(layers, [2, 1, 2, 1]);
    // Exercise the in-window fallback deterministically even with native fullscreen available.
    await p.eval("document.querySelector('.lib-detail').requestFullscreen = () => Promise.reject(new Error('denied'))");
    await p.press('f');
    await p.waitFor("document.querySelector('.lib-detail.expanded')");
    await p.press('ArrowRight');
    await p.waitFor(study('t009'));
    await p.eval("const rate = document.querySelector('.lib-transport select'); rate.value = '0.5'; rate.dispatchEvent(new Event('change'))");
    await p.clickSel('.lib-nav [data-next]');
    await p.waitFor(study('t009-tide'));
    assert.equal(await p.eval(state + '.rate'), 0.5);
    assert.equal(await p.eval("document.querySelectorAll('.lib-marks i').length"), 2);
    assert.equal(await p.eval("document.querySelector('.lib-viewer').offsetWidth"), 1440);
    await p.clickSel('.lib-screen .lib-art');
    await p.waitFor(state + '.paused');
    const r = await p.box('.lib-track input');
    await p.drag(r.x + 5, r.cy, r.x + r.w * 0.88, r.cy);
    await p.waitFor(state + '.page === 3 && ' + state + '.paused');
    await p.press(' ');
    await p.waitFor('!' + state + '.paused');
    await p.press('f');
    await p.waitFor("!document.querySelector('.lib-detail.expanded')");
    await p.press('ArrowLeft');
    await p.waitFor(study('t009'));
    await p.resize(320,568);
    const fits = "Array.from(document.querySelectorAll('.lib-transport,.lib-tools,.lib-detail')).every(el => el.scrollWidth <= el.clientWidth)";
    await p.waitFor(fits);
    assert.ok((await p.box('.lib-track input')).w > 200);
    await p.press('Escape');
    assert.equal(await p.eval("document.querySelector('.lib-search input').value"), 'T009');
    assert.equal(await p.eval("document.querySelectorAll('.lib-detail iframe').length"), 0);
    assert.equal(project.deck.revision, revision);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('interactive study routes real clicks into the slide and returns to the same grid', { timeout:60000 }, async t => {
  const { server } = await fixture(t);
  const project = server.store.create({ id:'links', title:'Interactive preview' });
  const revision = project.deck.revision;
  const browser = await launchBrowser();
  if (!browser) return t.skip('Chromium unavailable');
  try {
    const p = browser.page;
    await p.goto(server.info.url + '/?project=links&library=motion');
    await p.waitFor("!!document.querySelector('.lib-card')");
    await p.clickSel('.lib-search input');
    await p.type('五种风景');
    await p.press('Enter');
    await p.waitFor("document.querySelector('.lib-detail iframe')?.style.opacity === '1'");
    const state = "document.querySelector('.lib-detail iframe').contentWindow.libraryPlayer.state()";
    assert.equal(await p.eval(state + '.manual'), true);
    const art = await p.box('.lib-detail iframe');
    await p.click(art.x + art.w * 0.67, art.cy);
    await p.waitFor(state + '.page === 5');
    await p.waitFor("document.querySelector('.lib-detail iframe').contentDocument.getAnimations().every(a => a.playState !== 'running')");
    await p.click(art.cx, art.cy);
    await p.waitFor(state + '.page === 1');
    await p.resize(320,568);
    await p.waitFor("document.querySelector('.lib-transport').scrollWidth <= document.querySelector('.lib-transport').clientWidth");
    await p.press('Escape');
    await p.waitFor("document.querySelector('.lib-detail').hidden");
    assert.equal(await p.eval("document.querySelector('.lib-search input').value"), '五种风景');
    assert.equal(project.deck.revision, revision);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('the ring routes clicks through the visible wedges and the dial visits all four scenes', { timeout:60000 }, async t => {
  const { server, get } = await fixture(t);
  const { recipes } = await (await get('motion-library')).json();
  const studies = recipes.flatMap(r => r.studies);
  assert.equal(studies.find(s => s.id === 't010').count, 4);
  const browser = await launchBrowser({width:1280,height:720});
  if (!browser) return t.skip('Chromium unavailable');
  try {
    const p = browser.page;
    await p.goto(server.info.url + '/present?study=t028&to=4&preview=1&library=1&manual=1');
    await p.waitFor('!!window.libraryPlayer');
    const settled = "document.getAnimations().every(a => a.playState !== 'running')";
    await p.click(20,20);
    assert.equal(await p.eval('libraryPlayer.state().page'), 1);
    for (const i of [1, 2, 0]) {
      await p.waitFor(settled);
      const angle = (i + 0.5) * 2 * Math.PI / 7;
      await p.click(640 + 235 * Math.cos(angle), 360 + 235 * Math.sin(angle));
      await p.waitFor('libraryPlayer.state().page === ' + (i + 2));
      await p.waitFor(settled);
      await p.click(810,635);
      await p.waitFor('libraryPlayer.state().page === 1');
    }
    await p.goto(server.info.url + '/present?study=t010&to=4&preview=1&library=1');
    await p.waitFor('!!window.libraryPlayer');
    const checks = await p.eval(`(() => {
      const player = window.libraryPlayer;
      if (!player.state().paused) player.toggle();
      return player.pageStarts.map((start, i) => {
        player.seek(start + 730);
        const visible = [...document.querySelectorAll('#stage .zp-text-body')]
          .filter(e => /^(海岸|山谷|极光|夜街)$/.test(e.textContent) && Number(getComputedStyle(e).opacity) > 0.01);
        player.seek(start + 1680);
        const photos = [...document.querySelectorAll('#stage .zp-image')].filter(e => e.dataset.id.includes('_photo'));
        return [player.state().page, visible.length, photos[i].offsetWidth > Math.max(...photos.filter((_,j) => j!==i).map(e => e.offsetWidth))];
      });
    })()`);
    assert.deepEqual(checks, [1,2,3,4].map(n => [n,1,true]));
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('Studio library plays a real study, seeks, returns to search, toggles the default and opens the Hub', {timeout:60000}, async t => {
  const { server } = await fixture(t);
  const project = server.store.create({id:'browse', title:'Library test'});
  const revision = project.deck.revision;
  const browser = await launchBrowser();
  if (!browser) return t.skip('Chromium unavailable');
  try {
    const p = browser.page;
    const ready = "document.querySelector('.lib-detail iframe')?.style.opacity === '1'";
    const state = "document.querySelector('.lib-detail iframe').contentWindow.libraryPlayer.state()";
    await p.goto(server.info.url + '/?project=browse');
    await p.waitFor("document.querySelector('.canvas.is-empty [data-ins=library]')?.offsetWidth");
    await p.clickSel('[data-ins=library]');
    await p.waitFor("document.querySelectorAll('.lib-card').length >= 41");
    await p.clickSel('.lib-search input');
    await p.type('潮汐观测站');
    await p.press('Enter');
    await p.waitFor(ready);
    assert.equal(await p.eval(state + '.count'), 3);
    await p.press(' ');
    await p.waitFor(state + '.paused');
    const range = await p.box('.lib-transport input');
    await p.click(range.x + range.w * 0.88, range.cy);
    await p.waitFor(state + '.page === 3 && ' + state + '.paused');
    const at = await p.eval(state + '.elapsed');
    await new Promise(resolve => setTimeout(resolve,150));
    assert.equal(await p.eval(state + '.elapsed'), at);
    await p.clickSel('.lib-transport [data-restart]');
    await p.waitFor(state + '.page === 1 && !' + state + '.paused');
    await p.clickSel('.lib-transport [data-expand]');
    await p.waitFor("document.querySelector('.lib-viewer').offsetWidth >= innerWidth - 1");
    await p.clickSel('.lib-transport [data-expand]');
    await p.waitFor("document.querySelector('.lib-viewer').offsetWidth < innerWidth - 1");
    assert.equal(project.deck.revision, revision);
    await p.clickSel('.lib-actions [data-pick]');
    await p.waitFor("!!document.querySelector('.lib-card.on')");
    await p.clickSel('.lib-actions [data-pick]');
    await p.waitFor("!document.querySelector('.lib-card.on')");
    await p.press('Escape');
    assert.equal(await p.eval("document.querySelector('.lib-search input').value"), '潮汐观测站');
    await p.clickSel('.lib-tabs [data-tab=dirs]');
    assert.equal(await p.eval("document.querySelectorAll('.lib-card').length"),9);
    await p.clickSel('.lib-tabs [data-tab=hub]');
    await p.waitFor("!!document.querySelector('[data-hb=builder]')");
    await p.clickSel('[data-hb=library]');
    await p.waitFor("document.querySelectorAll('.lib-card').length >= 41");
    await p.press('Escape');
    assert.equal(await p.eval("document.querySelectorAll('#sheet iframe').length"),0);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
