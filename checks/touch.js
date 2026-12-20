// Optional real-browser regression. The standard test suite requires only Node.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createServer } from '../server.js';

const browser = await chromium.launch();
const server = createServer().listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const url = process.argv[2] || 'http://127.0.0.1:' + server.address().port;
  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage({
      viewport: { width, height: 910 }, hasTouch: true, isMobile: width < 800,
      deviceScaleFactor: 2, reducedMotion: 'reduce',
    });
    await page.goto(url);
    await page.getByRole('button', { name: 'View catalog-api' }).waitFor({ timeout: 8000 });
    for (const days of [30, 14, 7]) {
      if (days < 30) await page.getByRole('button', { name: days + ' days' }).tap();
      const graphs = await page.locator('.graph').all();
      assert.equal(graphs.length, 2);
      for (const graph of graphs) {
        const { x, y, width: span, height } = await graph.boundingBox();
        for (let i = 0; i < days; i++) {
          const offset = Math.max(1, Math.min(span - 1, span * i / (days - 1)));
          await page.touchscreen.tap(x + offset, y + height / 2);
          // Hidden output retains its previous text after a focus loss.
          const tips = await page.locator('output:visible').allInnerTexts();
          const date = 'Sep ' + (31 - days + i);
          assert.equal(tips.length, 2, width + 'px expected two visible tooltips on ' + date);
          for (const tip of tips) assert.equal(tip.split(' · ')[0], date);
        }
      }
    }
    console.log('Passed 102 taps at ' + width + 'px');
    await page.close();
  }
} finally {
  server.close();
  await browser.close();
}
