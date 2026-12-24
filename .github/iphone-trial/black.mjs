// The top of the shelves was black when it first came into sight. When, for how long, and in which version?
//   node black.mjs webkit|chromium WIDTHxHEIGHT NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, size, ...sites] = process.argv.slice(2), [width, height] = size.split('x').map(Number), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) for (const rest of [1700, 700]) {
  const [name, dist] = entry.split('='), port = 5430 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width, height }, reducedMotion: 'no-preference' })).newPage();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(rest);
  // Stops on the way down, until the top third of the shelves is in the window.
  const goal = await page.evaluate(() => Math.round(document.querySelector('#shelves').getBoundingClientRect().top + scrollY - innerHeight * .66)), seen = [];
  for (let k = 1; k <= 3; k++) { await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), Math.round(goal * k / 3)); if (k < 3) await page.waitForTimeout(rest); }
  const start = Date.now(); while (Date.now() - start < 6500) {
    const shot = await page.screenshot(), at = Date.now() - start, now = await page.evaluate(async source => {
      const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const { width: w, height: h } = image, pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'); pen.drawImage(image, 0, 0);
      const top = Math.round(h * .9), { data } = pen.getImageData(0, top, w, h - top); let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2]; const cooler = document.querySelector('.cooler'), canvas = document.querySelector('.cooler-canvas');
      return { light: Math.round(sum / (data.length / 4 * 3)), bar: cooler.classList.contains('has-bar'), drink: cooler.dataset.drink, canvas: canvas ? `${canvas.width}x${canvas.height}` : 'none', still: [...document.querySelectorAll('.cooler .bar img')].slice(0, 2).map(one => `${getComputedStyle(one).opacity}${one.complete && one.naturalWidth ? '' : '!'}`).join('/') };
    }, shot.toString('base64')); seen.push([at, now]); await page.waitForTimeout(220);
  }
  const text = []; let last = ''; for (const [at, now] of seen) { const key = JSON.stringify({ ...now, light: Math.round(now.light / 4) }); if (key !== last) text.push(`${at}: light ${now.light}${now.bar ? ' bar' : ''} drink ${now.drink} canvas ${now.canvas} still ${now.still}`); last = key; }
  lines.push(`${name}, ${rest} ms per stop: ${text.slice(0, 9).join(' | ')}`); await browser.close(); server.kill();
}
console.log(`::notice title=the top of the shelves in ${engine} ${size}::${lines.join('%0A')}`);
