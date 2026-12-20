import http from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { demoSnapshot } from './demo.js';
import { prepareUsage } from './usage.js';

const localFile = new URL('./data/service-usage.json', import.meta.url);

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/filters.js', ['filters.js', 'text/javascript']],
  ['/chart.js', ['chart.js', 'text/javascript']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']],
]);

export function createServer(file = null) {
  return http.createServer(async (req, res) => {
    const route = req.url.split('?')[0];
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    if (route === '/api/usage') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        const snapshot = file
          ? { ...prepareUsage(JSON.parse(await readFile(file, 'utf8'))), demo: false }
          : demoSnapshot();
        res.end(JSON.stringify(snapshot));
      } catch {
        res.writeHead(503).end(JSON.stringify({ error: 'Usage snapshot unavailable' }));
      }
      return;
    }
    if (!assets.has(route)) {
      res.writeHead(404).end('Not found');
      return;
    }
    const [name, type] = assets.get(route);
    try {
      const body = await readFile(new URL('./public/' + name, import.meta.url));
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(body);
    } catch {
      res.writeHead(500).end('Page asset unavailable');
    }
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 4173);
  // Select once on startup. An unreadable local file must never turn into demo data mid-session.
  const file = process.env.USAGE_FILE || (existsSync(localFile) ? localFile : null);
  const server = createServer(file);
  console.log(file ? 'Using local snapshot' : 'Using synthetic demo data');
  server.listen(port, '127.0.0.1', () => {
    console.log('Service dashboard running at http://127.0.0.1:' + server.address().port);
  });
}
