// Rendert de animatie naar MP4: node render.mjs [breedte] [hoogte] [fps] [workers]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
const [W = 1920, H = 1080, FPS = 30, N = 3] = process.argv.slice(2).map(Number);
const dir = new URL('./frames/', import.meta.url).pathname;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const url = 'file://' + new URL('./dist/index.html', import.meta.url).pathname + `?render&w=${W}&h=${H}`;
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
async function worker(k, total) {
  const b = await chromium.launch({ args });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(url);
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  for (let i = k; i < total; i += N) {
    await p.evaluate((t) => window.__renderAt(t), i / FPS);
    await p.screenshot({ path: `${dir}f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93 });
    if (k === 0 && i % 150 === 0) console.log(`frame ${i}/${total}`);
  }
  await b.close();
}
const b0 = await chromium.launch({ args }); const p0 = await b0.newPage(); await p0.goto(url);
await p0.waitForFunction(() => window.__ready === true); const dur = await p0.evaluate(() => window.__duration); await b0.close();
const total = Math.round(dur * FPS);
await Promise.all(Array.from({ length: N }, (_, k) => worker(k, total)));
execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${dir}f%05d.jpg -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart robotlasinstallatie-animatie.mp4`);
console.log('klaar: robotlasinstallatie-animatie.mp4');
