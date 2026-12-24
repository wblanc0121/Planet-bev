// Everyday roughness: the device takes the graphics away in every scene and gives them back, the phone is turned and turned back,
// motion is paused and goes on. After each the screen has to look as before.      node rough.mjs webkit|chromium DIST lose|turn|pause [WIDTHxHEIGHT]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, dist, what, size = '390x664'] = process.argv.slice(2), [width, height] = size.split('x').map(Number), port = 5910 + Number(process.env.SLOT || 0), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [], notes = new Set();
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ ...(width < 1100 ? { ...iPhone, deviceScaleFactor: 1 } : {}), viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(); page.on('pageerror', e => notes.add(e.message.slice(0, 120)));
const tiny = async () => { const shot = await page.screenshot(); return page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const w = 16, h = 24, { width: W, height: H } = image, pen = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'); pen.drawImage(image, 0, 0); const { data } = pen.getImageData(0, 0, W, H), out = new Array(w * h * 3).fill(0); for (let i = 0; i < W * H; i++) { const at = 3 * (Math.floor(Math.floor(i / W) * h / H) * w + Math.floor(i % W * w / W)); for (let c = 0; c < 3; c++) out[at + c] += data[i * 4 + c] * w * h / (W * H); } return out; }, shot.toString('base64')); };
const apart = (a, b) => { const rows = new Array(24).fill(0); a.forEach((v, i) => { rows[Math.floor(i / 48)] += Math.abs(v - b[i]) / 48; }); return `${(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length).toFixed(1)}/${Math.max(...rows).toFixed(0)}`; };
const go = async (selector, share) => { await page.evaluate(([s, share]) => { const e = document.querySelector(s), top = e.getBoundingClientRect().top + scrollY; scrollTo({ top: Math.round(top + (e.offsetHeight - innerHeight) * share), behavior: 'instant' }); }, [selector, share]); };
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(3000);
const stops = [['whiskey', '#top', 0, '.hero-liquid', 900], ['beer', '#top', .5, '.hero-liquid', 1600], ['the bar', '#shelves', .2, '.cooler canvas', 4500], ['the pour', '#custom-order', .05, '#order-canvas', 2600], ['the map', '#visit', .1, '.lakes-board canvas', 4500], ['the shop', '.arrival', 1, '.arrival canvas', 3500]];
for (const [name, selector, share, canvas, rest] of stops) {
  await go(selector, share); await page.waitForTimeout(rest); const before = await tiny(), noise = apart(before, await tiny());
  if (what === 'lose') {
    const could = await page.evaluate(css => { const c = document.querySelector(css), gl = c && (c.getContext('webgl2') || c.getContext('webgl')); window.taken = gl?.getExtension('WEBGL_lose_context'); taken?.loseContext(); return !!taken; }, canvas); await page.waitForTimeout(1300); const gone = await tiny(); await page.evaluate(() => taken?.restoreContext()); await page.waitForTimeout(3800); const back = await tiny();
    lines.push(`${name}: ${could ? '' : 'NO DRAWING THERE, '}noise ${noise}, taken away ${apart(before, gone)}, given back ${apart(before, back)}`);
  } else if (what === 'turn') {
    await page.setViewportSize({ width: height, height: width }); await page.waitForTimeout(1600); const side = await page.evaluate(() => { const parts = [...document.querySelectorAll('.hero, #shelves, #custom-order, #visit, .arrival')].filter(e => { const b = e.getBoundingClientRect(); return b.top < innerHeight * .5 && b.bottom > innerHeight * .5; }); return parts.map(e => e.id || e.className.split(' ')[0]).join('+'); });
    await page.setViewportSize({ width, height }); await page.waitForTimeout(1200); const where = await page.evaluate(() => { const parts = [...document.querySelectorAll('.hero, #shelves, #custom-order, #visit, .arrival')].filter(e => { const b = e.getBoundingClientRect(); return b.top < innerHeight * .5 && b.bottom > innerHeight * .5; }); return parts.map(e => e.id || e.className.split(' ')[0]).join('+'); });
    await go(selector, share); await page.waitForTimeout(rest); lines.push(`${name}: noise ${noise}, held sideways one stands at ${side}, turned back at ${where}, back at the same place ${apart(before, await tiny())}`);
  } else {
    await page.evaluate(() => document.querySelector('.motion-toggle, [data-motion-toggle], button[aria-pressed], .hero-bottom button')?.click()); await page.waitForTimeout(1500); const off = await page.evaluate(() => document.documentElement.dataset.motion); await go(selector, share); await page.waitForTimeout(900); const still = await tiny(), quiet = apart(still, await tiny()); await page.evaluate(() => document.querySelector('.motion-toggle, [data-motion-toggle], button[aria-pressed], .hero-bottom button')?.click()); await page.waitForTimeout(1200); await go(selector, share); await page.waitForTimeout(rest);
    lines.push(`${name}: noise ${noise}, paused (${off}) ${apart(before, still)}, moves then ${quiet}, going on ${apart(before, await tiny())}`);
  }
}
await browser.close(); server.kill(); console.log(`::notice title=${what} in ${engine} ${size}::${lines.join('%0A')}%0AErrors: ${[...notes].join(' / ') || 'none'}`);
