// Heldvideo met cirkelende camera: node render-hero.mjs [breedte] [hoogte] [sec] [workers] [extra-query]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
const a = process.argv.slice(2);
const [W, H, SEC, N] = [+a[0] || 1920, +a[1] || 1080, +a[2] || 30, +a[3] || 4];
const extra = a[4] || '', FPS = 30;
const dir = new URL('./frames-hero/', import.meta.url).pathname;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const url = 'file://' + new URL('./dist/index.html', import.meta.url).pathname + `?render&orbit&T=${SEC}&w=${W}&h=${H}${extra}`;
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const total = SEC * FPS;
await Promise.all(Array.from({ length: N }, async (_, k) => {
  const b = await chromium.launch({ args });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto(url);
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  for (let i = k; i < total; i += N) {
    await p.evaluate((t) => window.__renderAt(t), i / FPS);
    await p.screenshot({ path: `${dir}f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
    if (k === 0 && i % 120 === 0) console.log(`frame ${i}/${total}`);
  }
  await b.close();
}));
execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${dir}f%05d.jpg -vf "eq=brightness=-0.05:contrast=1.1:saturation=0.45,vignette=PI/4.2" -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -movflags +faststart hero.mp4`);
console.log('klaar: hero.mp4');
