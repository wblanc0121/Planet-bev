// First visit, and one fast fling from the opening right into the ride: is the screen ever blank, and when does the ride fly?
//   node dive.mjs webkit|chromium DIST WIDTHxHEIGHT quick|slow
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, dist, size, speed] = process.argv.slice(2), [width, height] = size.split('x').map(Number), port = 5410 + Number(process.env.SLOT || 0), { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 800));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ ...(width < 700 ? { ...iPhone, deviceScaleFactor: 1 } : {}), viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(), errors = [];
page.on('pageerror', error => errors.push(error.message.slice(0, 120)));
if (speed === 'slow') await page.route('**/*', async route => { const { pathname } = new URL(route.request().url()); await new Promise(done => setTimeout(done, /\.css$/.test(pathname) ? 300 : /\.m?js$/.test(pathname) ? 350 : /woff2$/.test(pathname) ? 900 : /\.(webp|jpg|png)$/.test(pathname) ? 1500 : 0)); await route.continue().catch(() => {}); });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(500);
const there = await page.evaluate(() => { const ride = document.querySelector('.ride'); if (!ride) return 0; const top = ride.getBoundingClientRect().top + scrollY; return Math.round(top + ride.offsetHeight * .2); });
const lines = [];
if (!there) lines.push('there is no ride on this page');
else {
  await page.evaluate(to => { const from = scrollY, start = performance.now(); (function move() { const t = Math.min(1, (performance.now() - start) / 600); scrollTo({ top: from + (to - from) * (1 - (1 - t) ** 3), behavior: 'instant' }); if (t < 1) requestAnimationFrame(move); })(); }, there);
  const start = Date.now(), shots = []; while (Date.now() - start < 9000) { const shot = await page.screenshot(), at = Date.now() - start, state = await page.evaluate(() => ({ y: Math.round(scrollY), ride: !!document.querySelector('.has-ride'), near: !!document.querySelector('.is-near') })); shots.push({ at, shot, ...state }); await page.waitForTimeout(130); }
  // Below the header: how bright, and how much is to be seen at all. A blank screen has no detail.
  const seen = await page.evaluate(async sources => Promise.all(sources.map(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const { width: w, height: h } = image, pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'); pen.drawImage(image, 0, 0); const top = 90, { data } = pen.getImageData(0, top, w, h - top); let sum = 0, square = 0, n = 0; for (let i = 0; i < data.length; i += 16) { const light = data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; sum += light; square += light * light; n++; } const mean = sum / n; return [Math.round(mean), Math.round(Math.sqrt(square / n - mean * mean))]; })), shots.map(({ shot }) => shot.toString('base64')));
  const arrived = shots.findIndex(shot => shot.y >= there - 2), after = shots.map((shot, i) => ({ ...shot, light: seen[i][0], detail: seen[i][1] })).slice(Math.max(0, arrived)), blank = after.filter(shot => shot.detail < 6), first = after.find(shot => shot.ride);
  lines.push(`${size} ${speed}: at the ride after ${after[0]?.at} ms, ride flies after ${first ? first.at : 'never'} ms, blank pictures ${blank.length} of ${after.length}${blank.length ? ` (from ${blank[0].at} to ${blank.at(-1).at} ms)` : ''}. Light/detail over time: ${after.slice(0, 26).map(shot => `${shot.at}:${shot.light}/${shot.detail}${shot.ride ? '*' : ''}`).join(' ')}. Script errors: ${errors.join(' / ') || 'none'}`);
}
await browser.close(); server.kill();
console.log(`::notice title=a fast dive into the ride in ${engine} (* the ride is drawn)::${lines.join('%0A')}`);
