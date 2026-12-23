// A scene that gets ready while the page stands still has to look right without another scroll.
// A first visit goes straight to a place and rests there. Then the page moves by 2 pixels and back. What looks different now was stuck before.
//   node still.mjs webkit|chromium WIDTHxHEIGHT REST_MS NAME=DIST PLACE...      a place is SELECTOR@SHARE, where the top of it stands in the window
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, size, rest, site, ...places] = process.argv.slice(2), [width, height] = size.split('x').map(Number), [name, dist] = site.split('='), { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const port = 5450 + Math.floor(Number(process.env.SLOT || 0)), server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
const lines = [];
for (const place of places) {
  const [selector, share] = place.split('@'), errors = [];
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...(width < 1100 ? { ...iPhone, deviceScaleFactor: 1 } : {}), viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(); page.on('pageerror', error => errors.push(error.message.slice(0, 120)));
  const look = async () => { const shot = await page.screenshot(); return page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const w = 16, h = 24, { width: W, height: H } = image, pen = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'); pen.drawImage(image, 0, 0); const { data } = pen.getImageData(0, 0, W, H), tiny = new Array(w * h * 3).fill(0); for (let i = 0; i < W * H; i++) { const at = 3 * (Math.floor(Math.floor(i / W) * h / H) * w + Math.floor(i % W * w / W)); for (let c = 0; c < 3; c++) tiny[at + c] += data[i * 4 + c] * w * h / (W * H); } return tiny; }, shot.toString('base64')); };
  const apart = (a, b) => { const rows = new Array(24).fill(0); a.forEach((value, i) => { rows[Math.floor(i / 48)] += Math.abs(value - b[i]) / 48; }); return [a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length, Math.max(...rows)].map(n => Math.round(n * 10) / 10); };
  try {
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(selector => document.querySelector(selector), selector); await page.waitForTimeout(250);
    const to = () => page.evaluate(([selector, share]) => { const top = Math.round(document.querySelector(selector).getBoundingClientRect().top + scrollY - innerHeight * share); scrollTo({ top, behavior: 'instant' }); return top; }, [selector, Number(share)]);
    let y = await to(); await page.waitForTimeout(500); y = await to();
    await page.waitForTimeout(Number(rest));
    // First everything that comes by itself, however slow this machine is: until two looks in a row are alike.
    let still = await look(), later = still, drift = [99, 99]; const from = Date.now();
    for (let calm = 0; calm < 2 && Date.now() - from < 14000;) { await page.waitForTimeout(700); later = await look(); drift = apart(still, later); calm = drift[1] < 4 ? calm + 1 : 0; still = later; }
    const took = Date.now() - from;
    await page.evaluate(() => scrollBy({ top: 2, behavior: 'instant' })); await page.waitForTimeout(200); await page.evaluate(() => scrollBy({ top: -2, behavior: 'instant' })); await page.waitForTimeout(2600); const nudged = await look();
    const jump = apart(later, nudged), state = await page.evaluate(() => [...document.querySelectorAll('.has-bar, .has-lights, .has-scene, .is-live, .has-ride')].map(one => [...one.classList].find(name => /^(has-|is-live)/.test(name))).join(' '));
    lines.push(`${jump[1] > Math.max(8, drift[1] * 2.5) ? '!! ' : ''}${place} (y${y}): the nudge changes ${jump[0]}, worst strip ${jump[1]}; without it ${drift[0]}, ${drift[1]}, at rest after ${took + Number(rest)} ms [${state}]${errors.length ? ` ERRORS ${errors.join(' / ')}` : ''}`);
  } catch (error) { lines.push(`!! ${place}: ${String(error.message).split('\n')[0].slice(0, 140)}`); }
  await browser.close();
}
server.kill(); console.log(`::notice title=standing still in ${engine} ${size} ${name}::${lines.join('%0A')}`);
