import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server.js';
import { client } from '../src/client.js';

const cli = fileURLToPath(new URL('../bin/zppt.js', import.meta.url));
test('wait --forever reconnects, isolates sessions and resumes after each receipt', {timeout: 25000}, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zppt-listen-'));
  let server = await startServer({home, port: 0});
  const processes = new Set();
  t.after(async () => {
    for (const proc of processes) proc.kill();
    await server.close();
    fs.rmSync(home, {recursive: true, force: true});
  });
  const launch = (session, project = 'demo') => {
    const proc = spawn(process.execPath, [cli, 'wait', project, '--forever', '--session', session], {
      env: {...process.env, ZPPT_HOME: home, ZPPT_AGENT_ID: 'codex'}, windowsHide: true,
    });
    processes.add(proc);
    let output = '';
    proc.stdout.on('data', b => { output += b; });
    const result = once(proc, 'close').then(([code]) => {
      processes.delete(proc);
      return {code, output};
    });
    return {proc, result};
  };
  const waitFor = async n => {
    for (let i = 0; i < 150; i++) {
      if (server.store.get('demo').waiters.length === n) return;
      await sleep(50);
    }
    assert.fail('expected ' + n + ' pending long polls');
  };
  const project = server.store.create({id:'demo', title:'Demo'});
  project.apply({actor:{kind:'human',id:'studio'},ops:[{op:'add_slide',slide_id:'s1'}]});
  const first = launch('a');
  await waitFor(1);
  assert.equal((await launch('a').result).code, 1);
  await server.close();
  await sleep(850);
  server = await startServer({home,port:0});
  await waitFor(1);
  const second = launch('b');
  await waitFor(2);
  const api = client(server.info);
  for (const [session, listener] of [['b', second], ['a', first], ['a', null]]) {
    const handle = listener ?? launch('a');
    const job = await api.createJob('demo', {slide_id:'s1', instruction:'check '+session,
      routing:{mode:'manual',target_agent_id:'codex',target_session_id:session}});
    const {code, output} = await handle.result;
    assert.equal(code, 0, output);
    const claimed = JSON.parse(output).job;
    assert.equal(claimed.id,job.id);
    assert.equal(claimed.claimed_session,session);
    assert.equal(claimed.attempts,1);
    await api.updateJob('demo',job.id,{agent_id:'codex',status:'completed'});
  }
  assert.equal((await launch('a','missing').result).code, 1);
  const stopped = launch('a');
  await waitFor(1);
  stopped.proc.kill('SIGINT');
  await stopped.result;
  await waitFor(0);
  assert.ok(server.store.get('demo').jobs.every(j=>!j.lease));
});
