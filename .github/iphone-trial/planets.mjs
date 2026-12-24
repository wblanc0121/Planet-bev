// The planet test's number in WebKit: with the browser's own way to shrink a picture, and averaged by hand.
//   node planets.mjs DIST [webkit|chromium]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);   // run it from tests/, where Playwright is installed
const { webkit, chromium } = require('@playwright/test');
const [dist, engine = 'webkit'] = process.argv.slice(2), port = 5201;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 800));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const picture = page => page.screenshot({ animations: 'disabled' });
// Both numbers for two pictures. change does something to the second one first, as a planted mistake.
const measure = (page, one, two, change = '') => page.evaluate(async ([sources, change]) => {
  const pixels = async (source, change) => {
    const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height), pen = canvas.getContext('2d'), { width: w, height: h } = canvas;
    pen.drawImage(image, 0, 0);
    if (change === 'moved 6px') pen.drawImage(image, 6, 0);
    if (change === 'moved 12px') pen.drawImage(image, 12, 0);
    if (change === 'grown 3%') pen.drawImage(image, -w * .015, -h * .015, w * 1.03, h * 1.03);
    if (change === 'grown 6%') pen.drawImage(image, -w * .03, -h * .03, w * 1.06, h * 1.06);
    if (change === '10% darker') { pen.fillStyle = 'rgba(0,0,0,.1)'; pen.fillRect(0, 0, w, h); }
    if (change === 'redder') { pen.globalCompositeOperation = 'multiply'; pen.fillStyle = 'rgb(255,225,225)'; pen.fillRect(0, 0, w, h); }
    return canvas;
  };
  const canvases = [await pixels(sources[0]), await pixels(sources[1], change)];
  const own = canvases.map(canvas => { const pen = new OffscreenCanvas(40, 30).getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.drawImage(canvas, 0, 0, 40, 30); return [...pen.getImageData(0, 0, 40, 30).data].filter((_, i) => i % 4 < 3); });
  const hand = canvases.map(canvas => {
    const { width, height } = canvas, { data } = canvas.getContext('2d').getImageData(0, 0, width, height), tiny = new Float64Array(3600);
    for (let i = 0; i < width * height; i++) { const at = 3 * (Math.floor(Math.floor(i / width) * 30 / height) * 40 + Math.floor(i % width * 40 / width)); for (let c = 0; c < 3; c++) tiny[at + c] += data[i * 4 + c] * 1200 / (width * height); }
    return [...tiny];
  });
  return [own, hand].map(([a, b]) => (a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / 3600).toFixed(2));
}, [[one, two].map(shot => shot.toString('base64')), change]);
const lines = [];
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000); await page.goto(`http://127.0.0.1:${port}/`);
  const part = share => page.evaluate(part => { const s = document.querySelector('#top'); scrollTo({ top: s.getBoundingClientRect().top + scrollY + (s.offsetHeight - innerHeight) * part, behavior: 'instant' }); }, share);
  for (let i = 0; i < 80 && !(await page.locator('.hero-visual.has-liquid').count()); i++) { await page.clock.fastForward(200); await page.waitForTimeout(80); }
  let still;
  for (const share of [0, .28, .39, .5, .6, .72, 1]) {
    await part(share); for (let i = 0; i < 5; i++) { await page.clock.fastForward(200); await picture(page); }
    const drawn = await picture(page), tag = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' });
    const now = await picture(page); await tag.evaluate(t => t.remove());
    if (!share) still = now;
    const [own, hand] = await measure(page, drawn, now); lines.push(`${Math.round(share * 100)}% down: the browser's way ${own}, by hand ${hand}`);
  }
  for (const change of ['', 'moved 6px', 'moved 12px', 'grown 3%', 'grown 6%', '10% darker', 'redder']) { const [own, hand] = await measure(page, still, still, change); lines.push(`planted mistake, ${change || 'none'}: the browser's way ${own}, by hand ${hand}`); }
} finally { await browser.close(); server.kill(); }
console.log(`::notice title=planets in ${engine}::${lines.join('%0A')}`);
