// Pictures that arrive late, as on a phone: which upload into a drawing fails in WebKit, what helps, and what does the visitor see?
//   node uploads.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5230 + i, loads: 0, uploads: 0, bad: [], hero: [] }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const watch = () => {
  window.uploads = { count: 0, bad: [] };
  let probe;
  // Tries the same picture in a drawing of its own, so the page's drawings stay as they are.
  const attempt = source => {
    probe ||= document.createElement('canvas').getContext('webgl');
    probe.bindTexture(probe.TEXTURE_2D, probe.createTexture());
    for (let i = 0; i < 8 && probe.getError(); i++);
    probe.texImage2D(probe.TEXTURE_2D, 0, probe.RGBA, probe.RGBA, probe.UNSIGNED_BYTE, source);
    return probe.getError() ? 'fails' : 'works';
  };
  for (const kind of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!kind) continue;
    const real = kind.prototype.texImage2D;
    kind.prototype.texImage2D = function (...rest) {
      const source = rest.at(-1);
      if (!(source instanceof HTMLImageElement) || this === probe) return real.apply(this, rest);
      uploads.count++;
      for (let i = 0; i < 8 && this.getError(); i++);
      real.apply(this, rest);
      if (!this.getError()) return;
      const note = { canvas: this.canvas.className || this.canvas.id || this.canvas.parentElement?.className || 'no name', file: source.currentSrc.split('/').pop(), complete: source.complete, size: `${source.naturalWidth}x${source.naturalHeight}`, at: Math.round(performance.now()), from: new Error().stack.split('\n').slice(1, 3).map(line => line.replace(/https?:\/\/[^/]+\//, '')).join(' < ') };
      uploads.bad.push(note);
      note.atOnce = attempt(source);
      requestAnimationFrame(() => { note.nextFrame = attempt(source); });
      setTimeout(() => { note.after100ms = attempt(source); }, 100);
      setTimeout(() => { note.after1s = attempt(source); }, 1000);
      source.decode().then(() => { note.afterDecode = attempt(source); }, error => { note.afterDecode = `decode: ${error.message}`; });
    };
  }
};
const average = (page, shot) => page.evaluate(async source => {
  const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
  const w = 195, h = 332, pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'); pen.drawImage(image, 0, 0, w, h);
  const { data } = pen.getImageData(0, 90, w, 220), sum = [0, 0, 0]; for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
  return sum.map(value => Math.round(value * 4 / data.length)).join();
}, shot.toString('base64'));
const small = (page, shot) => page.evaluate(async source => {
  const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 130, height: 221 }); canvas.getContext('2d').drawImage(image, 0, 0, 130, 221);
  return canvas.toDataURL('image/jpeg', .5).split(',')[1];
}, shot.toString('base64'));
const jobs = []; for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const address of ['', '#visit', '#shelves', '?pickup=hiller#pickup-request']) jobs.push({ site, turn, address });
const pictures = {};
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, turn, address } = job, context = await browser.newContext({ ...iPhone, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage();
  try {
    let arrive; const late = new Promise(done => { arrive = done; });
    await page.route('**/*', async route => { const { pathname } = new URL(route.request().url()); if (/\.(webp|jpg|png)$/.test(pathname)) { await late; await new Promise(done => setTimeout(done, turn % 3 * 60 * Math.random())); } else await new Promise(done => setTimeout(done, /\.css$/.test(pathname) ? 200 : /\.js$/.test(pathname) ? 150 : 0)); await route.continue(); });
    await page.addInitScript(watch); await page.goto(`http://127.0.0.1:${site.port}/${address}`, { waitUntil: 'commit' });
    await page.locator('html[data-motion=on]').waitFor(); await page.waitForTimeout(1200); arrive();
    await page.waitForLoadState('load'); await page.waitForTimeout(1800);
    if (!address) {
      const seen = await page.screenshot(), look = await page.locator('.hero-visual').getAttribute('class');
      const tag = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' }), still = await page.screenshot(); await tag.evaluate(t => t.remove());
      const drawn = await average(page, seen); site.hero.push(`${/has-liquid/.test(look) ? 'moving' : 'still'} ${drawn} (picture ${await average(page, still)})`);
      if (!pictures[site.name] || (/^\d,/.test(drawn) && !pictures[`${site.name} dark`])) pictures[/^\d,/.test(drawn) ? `${site.name} dark` : site.name] = await small(page, seen);
    }
    const found = await page.evaluate(() => window.uploads); site.loads++; site.uploads += found.count; site.bad.push(...found.bad.map(note => ({ page: `/${address}`, ...note })));
  } catch (error) { site.hero.push(`stopped: ${error.message.split('\n')[0].slice(0, 120)}`); }
  await context.close();
} };
try { await Promise.all(Array.from({ length: 3 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
const text = [];
for (const site of list) {
  text.push(`${site.name}: ${site.bad.length} of ${site.uploads} pictures failed in ${site.loads} loads. Opening: ${site.hero.join(' | ')}`);
  const kinds = {}; for (const { page, at, size, ...note } of site.bad) { const key = JSON.stringify(note); (kinds[key] ||= []).push(`${page} ${at}ms`); }
  for (const [key, where] of Object.entries(kinds).slice(0, 14)) text.push(`   ${where.length}x ${key} at ${where.slice(0, 3).join(', ')}`);
}
console.log(`::notice title=late pictures in ${engine}::${text.join('%0A').replaceAll('\n', ' ')}`);
// A note on GitHub holds 4096 letters, so a picture goes in pieces.
for (const [name, data] of Object.entries(pictures).slice(0, 3)) for (let at = 0; at < data.length; at += 4000) console.log(`::notice title=picture ${name} ${at / 4000}::${data.slice(at, at + 4000)}`);
