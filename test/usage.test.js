import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareUsage } from '../usage.js';
import { demoRows } from '../demo.js';

const raw = demoRows();
const snapshot = prepareUsage(raw);
const service = name => snapshot.services.find(item => item.name === name);
const day = (name, date) => service(name).days[date - 1];

test('reconciles the snapshot and does not modify the input', () => {
  const copy = structuredClone(raw);
  prepareUsage(copy);
  assert.deepEqual(copy, raw);
  assert.equal(snapshot.received, 241);
  assert.equal(snapshot.services.length, 8);
  assert.equal(snapshot.dates.length, 30);
  assert.equal(snapshot.included, 239);
  assert.equal(snapshot.services.flatMap(s => s.days).filter(Boolean).length, 239);
  assert.equal(snapshot.issues.length, 6);
});

test('counts the repeated orders row once, regardless of input order', () => {
  assert.equal(day('orders-api', 10).requests, 44743);
  assert.equal(day('orders-api', 10).errors, 142);
  assert.deepEqual(prepareUsage(raw.toReversed()).services, snapshot.services);
  assert.equal(snapshot.issues.filter(i => i.kind === 'Duplicate').length, 1);
});

test('quarantines the mixed-case row without merging or guessing the missing service', () => {
  const issue = snapshot.issues.find(i => i.kind === 'Quarantined');
  assert.equal(issue.service, 'Catalog-API');
  assert.equal(raw[issue.row - 1].requests, 171758);
  assert.equal(day('edge-cache', 17), null);
  const catalog = day('catalog-api', 17);
  assert.equal(catalog.requests, 79899);
  assert.equal(catalog.errors, 385);
  assert.equal(catalog.p95_ms, 192);
  assert.equal(catalog.errorRate.toFixed(2), '0.48');
});

test('missing latency and negative spend affect only their own fields', () => {
  for (const row of [day('previews', 3), day('sign-in', 14)]) {
    assert.equal(row.p95_ms, null);
    assert.ok(row.errorRate > 0);
    assert.ok(row.cost_usd > 0);
  }
  const row = day('exports', 6);
  assert.equal(row.cost_usd, null);
  assert.equal(row.p95_ms, 484);
  assert.equal(row.errorRate.toFixed(2), '0.82');
  assert.equal(raw.find(r => r.service === 'exports' && r.date === row.date).cost_usd, -11.25);
});

test('ranks by percentage-point change and compares the reported daily P95s', () => {
  const first = snapshot.services[0];
  assert.equal(first.name, 'catalog-api');
  assert.equal(day('catalog-api', 30).errorRate.toFixed(2), '2.45');
  assert.equal(day('catalog-api', 23).errorRate.toFixed(2), '0.88');
  assert.ok(Math.abs(first.errorChange - 1.5626241129) < 1e-9);
  assert.equal(day('catalog-api', 30).p95_ms, 839);
  assert.equal(day('catalog-api', 23).p95_ms, 352);
  assert.equal(first.latencyChange, 487);
  assert.equal(snapshot.services.at(-1).name, 'mailbox');
});

test('a missing comparison day cannot silently shift the baseline', () => {
  const missing = prepareUsage(raw.filter(r => r.service !== 'catalog-api' || r.date !== '2026-09-23'));
  const catalog = missing.services.find(s => s.name === 'catalog-api');
  assert.equal(catalog.errorChange, null);
  assert.equal(catalog.latencyChange, null);
  assert.equal(catalog.days.at(-1).requests, 80085);
});

test('distinguishes true zero, zero traffic and impossible counts', () => {
  const input = structuredClone(raw);
  Object.assign(input[0], { errors: 0, p95_ms: 0, cost_usd: 0 });
  Object.assign(input[1], { requests: 0, errors: 0 });
  input[2].errors = input[2].requests + 1;
  const view = prepareUsage(input);
  const first = name => view.services.find(s => s.name === name).days[0];
  assert.equal(first('catalog-api').errorRate, 0);
  assert.equal(first('catalog-api').p95_ms, 0);
  assert.equal(first('catalog-api').cost_usd, 0);
  assert.equal(first('orders-api').errorRate, null);
  assert.equal(first('sign-in').errorRate, null);
  assert.equal(first('sign-in').p95_ms, input[2].p95_ms);
});

test('a conflicting service-day is withheld instead of using the first value', () => {
  const conflict = { ...raw[0], errors: 800 };
  const result = prepareUsage([...raw, conflict]);
  assert.equal(result.included, 238);
  assert.equal(result.services.find(s => s.name === 'catalog-api').days[0], null);
  assert.ok(result.issues.some(i => i.kind === 'Conflict'));
});

test('plot scales ignore gaps and keep every measured point in range', async () => {
  const { axisStep } = await import('../public/chart.js');
  assert.equal(axisStep([49, undefined, 52, null]), 15);
  assert.ok(axisStep([null, undefined]) > 0);
  for (const s of snapshot.services) {
    for (const field of ['errorRate', 'p95_ms']) {
      for (const window of [7, 14, 30]) {
        const values = s.days.slice(-window).map(day => day?.[field]);
        const ceiling = 4 * axisStep(values);
        const maximum = Math.max(...values.filter(Number.isFinite));
        assert.ok(maximum <= ceiling && ceiling <= 1.5 * maximum, s.name + ' ' + field);
      }
    }
  }
});

test('a day absent everywhere remains visible and aliases cannot manufacture a service', () => {
  const rows = raw.filter(r => r.date !== '2026-09-01');
  const rogue = { ...rows[0], service: 'unknown' };
  const data = prepareUsage([...rows, ...Array(40).fill(rogue)]);
  assert.ok(data.services.every(s => s.days[0] === null));
  assert.equal(data.services.length, 8);
  assert.ok(!data.services.some(s => s.name === rogue.service));
  assert.throws(() => prepareUsage(rows.filter(r => r.service !== 'exports')), /stable services/);
});

test('chart hit testing maps every day to the full width of narrow and wide plots', async () => {
  const { dayAt } = await import('../public/chart.js');
  for (const width of [232.39, 245.3, 284.39, 297.3, 644.16]) {
    const bounds = { left: 42.25, width };
    for (const n of [7, 14, 30]) {
      for (let i = 0; i < n; i++) {
        const tap = Math.round(bounds.left + i * width / (n - 1));
        assert.equal(dayAt(tap, bounds, n), i);
      }
      assert.equal(dayAt(-1, bounds, n), 0);
      assert.equal(dayAt(900, bounds, n), n - 1);
    }
  }
});
