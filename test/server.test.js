import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { demoRows, demoSnapshot } from '../demo.js';
import { GET } from '../api/usage.js';
import { createServer } from '../server.js';

async function start(t, file) {
  const server = createServer(file).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
}

test('serves the app and its read-only JSON contract on loopback', async t => {
  const url = await start(t);
  assert.match(await (await fetch(url)).text(), /Service health/);
  const res = await fetch(url + '/api/usage');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const data = await res.json();
  assert.equal(data.included, 239);
  assert.equal(data.services[0].days.at(-1).p95_ms, 839);
  assert.equal((await fetch(url + '/api/usage', { method: 'POST' })).status, 405);
  assert.equal((await fetch(url + '/server.js')).status, 404);
});

test('missing, malformed or empty data fails visibly and recovers after repair', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'service-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'usage.json');
  const url = await start(t, file) + '/api/usage';
  for (const content of [null, 'bad json', '[]', '{}', '[{}]']) {
    if (content != null) await writeFile(file, content);
    const res = await fetch(url);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'Usage snapshot unavailable' });
  }
  await writeFile(file, JSON.stringify(demoRows()));
  assert.equal((await fetch(url)).status, 200);
});

test('a local snapshot cannot be selected from the hosted endpoint', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'local-snapshot-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'snapshot.json');
  const rows = demoRows();
  rows[0].requests = 999999;
  await writeFile(file, JSON.stringify(rows));
  const url = await start(t, file);
  const local = await (await fetch(url + '/api/usage')).json();
  assert.equal(local.demo, false);
  assert.equal(local.services[0].days[0].requests, 999999);
  assert.equal((await fetch(url + '/data/service-usage.json')).status, 404);
  const hosted = await GET(new Request(url + '/api/usage?source=local'));
  assert.deepEqual(await hosted.json(), demoSnapshot());
  assert.equal(hosted.headers.get('cache-control'), 'no-store');
});
