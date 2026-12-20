import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSnapshot } from '../demo.js';
import { filterUsage, presetRange, rangeError } from '../public/filters.js';

const snapshot = demoSnapshot();
const view = params => filterUsage(snapshot, new URLSearchParams(params));

test('search matches names or regions without changing the source dataset', () => {
  assert.deepEqual(view({ q: '  ApI  ' }).matches, ['catalog-api', 'orders-api']);
  assert.deepEqual(view({ q: 'EU-NORTH' }).matches, ['exports']);
  assert.equal(view({ q: 'eu-central-1' }).services.length, 3);
  assert.equal(view({ q: '   ' }).services.length, 8);
  assert.deepEqual(view({ q: 'unknown' }).services, []);
  assert.equal(view({ q: '.*' }).services.length, 0);
  assert.equal(snapshot.services.length, 8);
});

test('date, search and service selection work together without reviving quarantined data', () => {
  const filtered = view({ from: '2026-09-16', to: '2026-09-17', q: 'API', service: 'orders-api' });
  assert.equal(filtered.selected, 'orders-api');
  assert.deepEqual(filtered.dates, ['2026-09-16', '2026-09-17']);
  assert.equal(filtered.services.length, 1);
  const [order] = filtered.services;
  assert.deepEqual(order.days.map(d => d.requests), [45642, 43170]);
  assert.equal(order.latencyChange, 136 - 140);
  assert.equal(filtered.priorDate, '2026-09-10');
  assert.equal(view({ q: 'Catalog-API' }).services.length, 1);
});

test('single-day window compares to the exact prior weekday, even outside the window', () => {
  const filtered = view({ from: '2026-09-23', to: '2026-09-23', service: 'catalog-api' });
  assert.equal(filtered.dates.length, 1);
  assert.equal(filtered.priorDate, '2026-09-16');
  const [catalog] = filtered.services;
  assert.equal(catalog.days.length, 1);
  assert.equal(catalog.days[0].p95_ms, 352);
  assert.equal(catalog.latencyChange, 352 - 180);
  assert.equal(catalog.errorChange, (782 * 100 / 88384) - (424 * 100 / 90987));
});

test('the first week falls back to end-date error rates without wrapping the baseline', () => {
  const result = view({ to: '2026-09-05' });
  assert.equal(result.canCompare, false);
  assert.equal(result.priorDate, undefined);
  assert.ok(result.services.every(s => s.errorChange === null && s.latencyChange === null));
  const rates = result.services.map(s => s.days.at(-1).errorRate);
  assert.deepEqual(rates, rates.toSorted((a, b) => b - a));
  assert.equal(view({ to: '2026-09-08' }).priorDate, '2026-09-01');
});

test('missing day stays empty and missing latency does not invalidate the error rate', () => {
  const gap = view({ service: 'edge-cache', from: '2026-09-17', to: '2026-09-17' });
  assert.deepEqual(gap.services[0].days, [null]);
  const priorGap = view({ service: 'edge-cache', to: '2026-09-24' }).services[0];
  assert.equal(priorGap.errorChange, null);
  assert.equal(priorGap.latencyChange, null);
  const auth = view({ service: 'sign-in', to: '2026-09-14' }).services[0];
  assert.equal(auth.latencyChange, null);
  assert.ok(Number.isFinite(auth.errorChange));
});

test('a new end date changes the top service and both comparison values', () => {
  const ranked = view({ to: '2026-09-14' }).services;
  assert.notEqual(ranked[0].name, snapshot.services[0].name);
  for (const item of ranked) {
    const original = snapshot.services.find(s => s.name === item.name);
    assert.equal(item.days.length, 14);
    assert.equal(item.errorChange, original.days[13].errorRate - original.days[6].errorRate);
  }
});

test('invalid date entries return useful feedback and bad URL dates fall back to the snapshot', () => {
  const dates = snapshot.dates;
  assert.match(rangeError(dates, '', dates[0]), /both/);
  assert.match(rangeError(dates, dates[1], dates[0]), /before/);
  assert.match(rangeError(dates, dates[1], '2026-09-31'), /between/);
  assert.equal(rangeError(dates, dates[0], dates[0]), '');
  assert.deepEqual(view({ from: dates[2], to: dates[1] }).dates, dates);
  assert.deepEqual(view({ to: 'not-a-date' }).dates, dates);
});

test('presets respect a custom end date, guard short histories and allow reset', () => {
  const { dates } = snapshot;
  assert.deepEqual(presetRange(dates, dates[18], 7), [dates[12], dates[18]]);
  assert.deepEqual(presetRange(dates, dates[18], 14), [dates[5], dates[18]]);
  assert.equal(presetRange(dates, dates[5], 7), null);
  assert.deepEqual(presetRange(dates, dates[6], 7), [dates[0], dates[6]]);
  assert.deepEqual(presetRange(dates, dates[5], 0), [dates[0], dates[29]]);
});
