import { prepareUsage } from './usage.js';

// Fictional workloads. Fixed inputs make the public demo and tests reproducible.
const workloads = [
  // Service, region, daily traffic, errors per 10,000 requests, latency in ms
  ['catalog-api', 'eu-central-1', 84000, 42, 190],
  ['orders-api', 'us-west-2', 43000, 26, 125],
  ['sign-in', 'eu-central-1', 76000, 15, 85],
  ['mailbox', 'us-west-2', 52000, 32, 70],
  ['exports', 'eu-north-1', 8700, 83, 510],
  ['previews', 'us-east-2', 26500, 65, 280],
  ['edge-cache', 'eu-central-1', 182000, 12, 45],
  ['journal', 'us-west-2', 34000, 23, 140],
];

export function demoRows() {
  const rows = [];
  let seed = 457;
  const noise = () => ((seed = seed * 16807 % 2147483647) / 2147483647) - 0.5;
  for (let day = 1; day <= 30; day++) {
    const date = '2026-09-' + String(day).padStart(2, '0');
    for (const [service, region, volume, rate, latency] of workloads) {
      const weekend = [0, 6].includes(new Date(date).getUTCDay());
      const requests = Math.round(volume * ((weekend ? 0.68 : 1) + noise() * 0.18));
      const slowdown = service === 'catalog-api' ? Math.max(0, day - 21) : 0;
      const row = {
        date, service, region, requests,
        errors: Math.round(requests * (rate + noise() * 14 + slowdown * 22) / 10000),
        p95_ms: Math.round(latency * (1 + noise() * 0.28) + slowdown * 72),
        cost_usd: Math.round(requests * 0.04) / 100,
      };

      // Exercise the same review paths as an imperfect local snapshot.
      if (service === 'previews' && day === 3) row.p95_ms = null;
      if (service === 'sign-in' && day === 14) row.p95_ms = null;
      if (service === 'exports' && day === 6) row.cost_usd = -11.25;
      if (service === 'edge-cache' && day === 17) row.service = 'Catalog-API';
      rows.push(row);
      if (service === 'orders-api' && day === 10) rows.push({ ...row });
    }
  }
  return rows;
}

export function demoSnapshot() {
  return { ...prepareUsage(demoRows()), demo: true };
}
