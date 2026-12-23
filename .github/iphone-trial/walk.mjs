// Down the whole page on a phone, once with quick files and once with every file late: does the visitor see the same?
//   node walk.mjs webkit|chromium DIST [WIDTHxHEIGHT...]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, dist, ...sizes] = process.argv.slice(2), port = 5290;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const late = path => /\.css$/.test(path) ? 300 : /\.m?js$/.test(path) ? 350 : /woff2$/.test(path) ? 900 : /\.(webp|jpg|png)$/.test(path) ? 1500 : 0;
async function walk(width, height, slow) {
  const context = await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width, height }, reducedMotion: 'no-preference' }), page = await context.newPage(), notes = new Map(), stops = [];
  let open = 0, lastDone = Date.now();
  page.on('request', () => { open++; }); for (const end of ['requestfinished', 'requestfailed']) page.on(end, () => { open--; lastDone = Date.now(); });
  page.on('console', message => { if (/warning|error/.test(message.type()) && !/preload/.test(message.text())) notes.set(message.text().slice(0, 140), 1); }); page.on('pageerror', error => notes.set(`script error: ${error.message.slice(0, 140)}`, 1));
  if (slow) await page.route('**/*', async route => { await new Promise(done => setTimeout(done, late(new URL(route.request().url()).pathname))); await route.continue().catch(() => {}); });
  const quiet = async () => { const start = Date.now(); while ((open > 0 || Date.now() - lastDone < 400) && Date.now() - start < 9000) await page.waitForTimeout(80); await page.waitForTimeout(1300); };
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 60000 }); await quiet();
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), step = Math.round(height * .62);
  for (let y = 0; ; y = Math.min(end, y + step)) {
    await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y); await quiet();
    const shot = await page.screenshot(), state = await page.evaluate(async source => {
      const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
      const w = 26, h = 44, { width, height } = image, pen = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d'); pen.drawImage(image, 0, 0);
      const { data } = pen.getImageData(0, 0, width, height), tiny = new Float64Array(w * h * 3);
      for (let i = 0; i < width * height; i++) { const at = 3 * (Math.floor(Math.floor(i / width) * h / height) * w + Math.floor(i % width * w / width)); for (let c = 0; c < 3; c++) tiny[at + c] += data[i * 4 + c] * w * h / (width * height); }
      const seen = [...document.querySelectorAll('[class*=has-], [class*=is-]')].flatMap(element => [...element.classList].filter(name => /^(has|is)-/.test(name))), broken = [...document.images].filter(image => { const box = image.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0 && box.width && getComputedStyle(image).visibility === 'visible' && !(image.complete && image.naturalWidth); }).map(image => image.currentSrc.split('/').pop() || 'no source');
      const near = [...document.querySelectorAll('section, .ride, footer')].filter(part => { const box = part.getBoundingClientRect(); return box.top < innerHeight * .5 && box.bottom > innerHeight * .5; }).map(part => part.id || part.className.split(' ')[0]).pop();
      return { tiny: [...tiny].map(Math.round), seen: [...new Set(seen)].sort().join(' '), broken, near };
    }, shot.toString('base64'));
    stops.push({ y, shot, ...state }); if (y >= end) break;
  }
  await context.close(); return { stops, notes: [...notes.keys()], end };
}
const small = async shot => { const page = await browser.newPage(); const data = await page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const canvas = Object.assign(document.createElement('canvas'), { width: 150, height: Math.round(150 * image.height / image.width) }); canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/jpeg', .5).split(',')[1]; }, shot.toString('base64')); await page.close(); return data; };
const apart = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length, light = a => a.reduce((sum, value) => sum + value, 0) / a.length;
const lines = [], pictures = [];
try {
  for (const size of sizes.length ? sizes : ['390x664']) {
    const [width, height] = size.split('x').map(Number), [one, two, slow] = await Promise.all([walk(width, height, false), walk(width, height, false), walk(width, height, true)]);
    lines.push(`${size}: page ${one.end}px quick, ${two.end}px quick again, ${slow.end}px slow. Notes quick: ${one.notes.join(' / ') || 'none'}. Notes slow: ${slow.notes.join(' / ') || 'none'}`);
    const rows = one.stops.map((stop, i) => { const again = two.stops[i], other = slow.stops[i]; if (!again || !other) return null; return { stop, other, noise: apart(stop.tiny, again.tiny), gap: apart(stop.tiny, other.tiny), share: light(other.tiny) / Math.max(1, light(stop.tiny)) }; }).filter(Boolean);
    for (const { stop, other, noise, gap, share } of rows) { const odd = gap > Math.max(12, noise * 2.2) || share < .7 || other.broken.length || stop.seen !== other.seen; lines.push(`${odd ? '!!' : '  '} y${stop.y} ${stop.near}: apart ${gap.toFixed(1)} (two quick walks ${noise.toFixed(1)}), light ${Math.round(share * 100)}%${other.broken.length ? `, pictures missing: ${other.broken.join(' ')}` : ''}${stop.seen !== other.seen ? `, quick has [${stop.seen}] slow has [${other.seen}]` : ''}`); }
    const worst = rows.filter(row => row.gap > Math.max(12, row.noise * 2.2) || row.share < .7).sort((a, b) => b.gap - a.gap)[0];
    if (worst && pictures.length < 2) pictures.push([`${size} y${worst.stop.y} quick`, await small(worst.stop.shot)], [`${size} y${worst.stop.y} slow`, await small(worst.other.shot)]);
  }
} finally { await browser.close(); server.kill(); }
const text = lines.join('%0A').replaceAll('\n', ' '); for (let at = 0; at < text.length; at += 3900) console.log(`::notice title=walk in ${engine} ${at / 3900}::${text.slice(at, at + 3900)}`);
for (const [name, data] of pictures) for (let at = 0; at < data.length; at += 4000) console.log(`::notice title=picture ${name} ${at / 4000}::${data.slice(at, at + 4000)}`);
