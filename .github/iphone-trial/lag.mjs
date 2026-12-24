// After the first swipe into the opening: when does the screen show the words and the planet of that chapter? Judged by pictures of the screen.
//   node lag.mjs webkit|chromium WAIT_MS NAME=DIST...     every version gets a browser of its own, so nothing is prepared before
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, waits, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) for (const wait of waits.split(',').map(Number)) {
  const [name, dist] = entry.split('='), port = 5370 + 20 * Number(process.env.SLOT || 0) + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
  await new Promise(done => setTimeout(done, 700));
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' })).newPage();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.locator('.hero-visual.has-liquid').waitFor({ timeout: 25000 }).catch(() => {}); await page.waitForTimeout(wait);
  // One swipe of 0.7 s to the middle of the second chapter.
  await page.evaluate(() => { const start = performance.now(); (function move() { const t = Math.min(1, (performance.now() - start) / 700); scrollTo({ top: 515 * (1 - (1 - t) ** 3), behavior: 'instant' }); if (t < 1) requestAnimationFrame(move); })(); });
  const start = Date.now(), shots = []; while (Date.now() - start < 6500) { const shot = await page.screenshot(); shots.push([Date.now() - start, shot]); await page.waitForTimeout(120); }
  await page.waitForTimeout(2500); const end = await page.screenshot();
  // The words (upper part) and the planet (lower part), each made tiny and compared with how they look in the end.
  const apart = await page.evaluate(async sources => {
    const tiny = await Promise.all(sources.map(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const { width: w, height: h } = image, pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'); pen.drawImage(image, 0, 0); return [[80, 290], [330, 610]].map(([top, bottom]) => { const { data } = pen.getImageData(0, top, w, bottom - top), out = new Float64Array(13 * 10 * 3), high = bottom - top; for (let i = 0; i < w * high; i++) { const at = 3 * (Math.floor(Math.floor(i / w) * 10 / high) * 13 + Math.floor(i % w * 13 / w)); for (let c = 0; c < 3; c++) out[at + c] += data[i * 4 + c] * 130 / (w * high); } return out; }); }));
    const last = tiny.at(-1); return tiny.slice(0, -1).map(parts => parts.map((part, k) => part.reduce((sum, v, i) => sum + Math.abs(v - last[k][i]), 0) / part.length));
  }, [...shots.map(([, shot]) => shot), end].map(shot => shot.toString('base64')));
  const right = (k, limit) => { let i = apart.length; while (i > 0 && apart[i - 1][k] < limit) i--; return i < apart.length ? shots[i][0] : 'later'; };
  lines.push(`${name}, swipe ${wait} ms after loading: words right after ${right(0, 2.2)} ms, planet right after ${right(1, 7)} ms (words ${apart.map(a => a[0].toFixed(1)).slice(0, 14).join(' ')} | planet ${apart.map(a => a[1].toFixed(0)).slice(0, 14).join(' ')} | at ${shots.slice(0, 14).map(([t]) => t).join(' ')})`);
  await browser.close(); server.kill();
}
console.log(`::notice title=what the screen shows after the first swipe in ${engine}::${lines.join('%0A')}`);
