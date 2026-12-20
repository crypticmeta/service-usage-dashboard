import { isDeepStrictEqual } from 'node:util';
import { filterUsage } from './public/filters.js';

// A snapshot covers the first 30 days of one month. Keep empty calendar slots.
// Require a stable service-region pair on a majority of distinct days so an
// isolated spelling or duplicated row cannot silently create a new service.
function snapshotScope(rows) {
  const months = new Map();
  for (const row of rows) {
    if (typeof row?.date !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|30)$/.test(row.date)) continue;
    const month = row.date.slice(0, 7);
    if (!months.has(month)) months.set(month, new Set());
    months.get(month).add(row.date);
  }
  const candidates = [...months].filter(([, days]) => days.size > 15);
  if (candidates.length !== 1) throw new Error('Expected one reporting month');
  const month = candidates[0][0];
  const dates = Array.from({ length: 30 }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
  if (new Date(dates.at(-1)).toISOString().slice(0, 10) !== dates.at(-1)) {
    throw new Error('Reporting month must contain 30 days');
  }
  const pairs = new Map();
  for (const row of rows) {
    const { service, region, date } = row ?? {};
    if (!dates.includes(date) || typeof service !== 'string' || !service.trim() ||
        typeof region !== 'string' || !region.trim()) continue;
    const key = JSON.stringify([service, region]);
    if (!pairs.has(key)) pairs.set(key, new Set());
    pairs.get(key).add(date);
  }
  const stable = [...pairs].filter(([, days]) => days.size > 15).map(([key]) => JSON.parse(key));
  const regions = new Map(stable);
  if (stable.length !== 8 || regions.size !== 8) throw new Error('Expected eight stable services');
  return { dates, regions };
}

export function prepareUsage(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty snapshot');

  const { dates, regions } = snapshotScope(rows);
  const issues = [];
  const groups = new Map();
  for (const [index, row] of rows.entries()) {
    const { date, service, region } = row ?? {};
    const source = { date, service, row: index + 1 };
    if (!dates.includes(date) || !regions.has(service) || regions.get(service) !== region) {
      const alias = typeof service === 'string' && [...regions.keys()].find(name =>
        name !== service && name.toLowerCase() === service.toLowerCase());
      const detail = alias
        ? 'The spelling conflicts with ' + alias + '. Excluded from all metrics pending review.'
        : 'Unrecognized service, region or date. Excluded from all metrics.';
      issues.push({ ...source, kind: 'Quarantined', detail });
      continue;
    }
    const key = service + '/' + date;
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    const duplicate = group.find(entry => isDeepStrictEqual(entry.record, row));
    if (duplicate) {
      issues.push({ ...source, kind: 'Duplicate', detail:
        'Matches record ' + duplicate.source.row + ' exactly. Counted once.' });
    } else {
      group.push({ source, record: row });
    }
  }

  let included = 0;
  const services = [];
  for (const [name, region] of regions) {
    const days = dates.map(date => {
      const group = groups.get(name + '/' + date);
      if (!group) {
        issues.push({ date, service: name, kind: 'Missing day', detail:
          'No record for this service. Both charts show a gap.' });
        return null;
      }
      if (group.length > 1) {
        issues.push({ date, service: name, kind: 'Conflict', detail:
          'Different records for the same day. All held for review.' });
        return null;
      }
      const { source, record } = group[0];
      const { requests, errors, p95_ms, cost_usd } = record;
      const validCounts = Number.isSafeInteger(requests) && requests > 0 &&
        Number.isSafeInteger(errors) && errors >= 0 && errors <= requests;
      const validLatency = Number.isFinite(p95_ms) && p95_ms >= 0;
      const validCost = Number.isFinite(cost_usd) && cost_usd >= 0;

      if (!validCounts) issues.push({ ...source, kind: 'Invalid counts', detail:
        'Cannot calculate an error rate for this day.' });
      if (!validLatency) issues.push({ ...source, kind: 'Unavailable P95', detail:
        'The chart shows a gap. The error rate is calculated independently.' });
      if (!validCost) issues.push({ ...source, kind: 'Cost excluded', detail:
        (Number.isFinite(cost_usd) ? cost_usd + ' USD' : 'Invalid amount') +
        ' excluded from cost calculations. Other valid fields are retained.' });

      included++;
      return {
        date, requests: validCounts ? requests : null, errors: validCounts ? errors : null,
        errorRate: validCounts ? 100 * errors / requests : null,
        p95_ms: validLatency ? p95_ms : null,
        cost_usd: validCost ? cost_usd : null,
      };
    });
    services.push({ name, region, days });
  }
  if (!included) throw new Error('No matching records');
  const ranked = filterUsage({ dates, services }).services;
  issues.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return { dates, services: ranked, issues, received: rows.length, included };
}
