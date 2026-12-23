// The planet test's number (averaged by hand) at the end of the opening, over 12 seconds of the swirling wine.
//   node wine.mjs DIST [webkit|chromium]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium } = require('@playwright/test');
const [dist, engine = 'webkit'] = process.argv.slice(2), port = 5203;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 800));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const picture = page => page.screenshot({ animations: 'disabled' });
const byHand = (page, one, two) => page.evaluate(async sources => {
  const [a, b] = await Promise.all(sources.map(async source => {
    const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
    const { width, height } = image, pen = new OffscreenCanvas(width, height).getContext('2d'); pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, width, height), tiny = new Float64Array(3600);
    for (let i = 0; i < width * height; i++) { const at = 3 * (Math.floor(Math.floor(i / width) * 30 / height) * 40 + Math.floor(i % width * 40 / width)); for (let c = 0; c < 3; c++) tiny[at + c] += data[i * 4 + c] * 1200 / (width * height); }
    return tiny;
  }));
  const rows = Array.from({ length: 30 }, (_, y) => a.slice(y * 120, y * 120 + 120).reduce((sum, v, i) => sum + Math.abs(v - b[y * 120 + i]), 0) / 120);
  return { all: a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / 3600, rows: rows.map(v => Math.round(v)).join(' '), signed: [0, 1, 2].map(c => (a.reduce((sum, v, i) => i % 3 === c ? sum + v - b[i] : sum, 0) / 1200).toFixed(1)).join() };
}, [one, two].map(shot => shot.toString('base64')));
const lines = [];
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'no-preference' });
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000); await page.goto(`http://127.0.0.1:${port}/`);
  for (let i = 0; i < 80 && !(await page.locator('.hero-visual.has-liquid').count()); i++) { await page.clock.fastForward(200); await page.waitForTimeout(80); }
  for (const share of [1, .5]) {
    await page.evaluate(part => { const s = document.querySelector('#top'); scrollTo({ top: s.getBoundingClientRect().top + scrollY + (s.offsetHeight - innerHeight) * part, behavior: 'instant' }); }, share);
    for (let i = 0; i < 4; i++) { await page.clock.fastForward(200); await picture(page); }
    const tag = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' });
    const still = await picture(page); await tag.evaluate(t => t.remove());
    const row = []; let first;
    for (let k = 0; k < 40; k++) { await page.clock.fastForward(300); const now = await byHand(page, await picture(page), still); first ||= now; row.push(now.all.toFixed(2)); }
    lines.push(`${share * 100}% down, every 0.3 s: ${row.join(' ')} | lowest ${Math.min(...row)} highest ${Math.max(...row)} | first one by rows ${first.rows} | brighter or darker ${first.signed}`);
  }
} finally { await browser.close(); server.kill(); }
console.log(`::notice title=wine in ${engine}::${lines.join('%0A')}`);
