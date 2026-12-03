// node shots.cjs out-dir w h t1 t2 ...
const { chromium } = require('playwright');
(async () => {
  const [out, w, h, ...ts] = process.argv.slice(2);
  const extra = process.env.Q || '';
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[console]', m.text()); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto('file://' + __dirname + `/dist/index.html?render&w=${w}&h=${h}${extra}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  for (const t of ts) {
    const t0 = Date.now();
    await page.evaluate((t) => window.__renderAt(+t), t);
    await page.evaluate((t) => window.__renderAt(+t), t);
    await page.screenshot({ path: `${out}/t${String(t).padStart(6, '0')}.png` });
    console.log('t', t, (Date.now() - t0) + 'ms');
  }
  await browser.close();
})();
