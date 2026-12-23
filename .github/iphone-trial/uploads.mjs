// Which picture fails to go into which drawing in WebKit ("texImage2D: bad image data"), how often, and does a second try help?
//   node uploads.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5230 + i, loads: 0, uploads: 0, bad: [], other: [] }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const watch = () => {
  window.uploads = { count: 0, bad: [] };
  for (const kind of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!kind) continue;
    const real = kind.prototype.texImage2D;
    kind.prototype.texImage2D = function (...rest) {
      const source = rest.at(-1);
      if (!(source instanceof HTMLImageElement)) return real.apply(this, rest);
      uploads.count++;
      for (let i = 0; i < 8 && this.getError(); i++);
      real.apply(this, rest);
      const error = this.getError();
      if (!error) return;
      const note = { error, canvas: `${this.canvas.className || this.canvas.id || 'no name'} in ${this.canvas.parentElement?.className || 'no parent'}`, file: source.currentSrc.split('/').pop(), complete: source.complete, size: `${source.naturalWidth}x${source.naturalHeight}`, inPage: source.isConnected, at: Math.round(performance.now()), lost: this.isContextLost(), from: new Error().stack.split('\n').slice(1, 4).map(line => line.replace(/https?:\/\/[^/]+\//, '')).join(' < ') };
      const next = []; for (let i = 0; i < 3; i++) { real.apply(this, rest); next.push(this.getError() || 'ok'); }
      note.again = next.join(' ');
      uploads.bad.push(note);
    };
  }
};
const sizes = [[820, 1180], [390, 844], [1440, 900]];
const jobs = []; for (let turn = 0; turn < Number(turns); turn++) for (const site of list) jobs.push({ site, size: sizes[turn % 4 === 3 ? 1 : turn % 7 === 5 ? 2 : 0] });
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, size: [width, height] } = job, context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' }), page = await context.newPage();
  page.on('console', message => { if (/error|warning/.test(message.type())) site.other.push(message.text().slice(0, 150)); });
  try {
    await page.addInitScript(watch); await page.goto(`http://127.0.0.1:${site.port}/`);
    const y = (top) => page.evaluate(top => scrollTo({ top, behavior: 'instant' }), top);
    for (const part of [0, .5, .95]) { await page.evaluate(part => { const s = document.querySelector('#top'); scrollTo({ top: (s.offsetHeight - innerHeight) * part, behavior: 'instant' }); }, part); await page.waitForTimeout(150); }
    await y(0); const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let step = 0; step <= 10; step++) { await y(end * step / 10); await page.waitForTimeout(120); }
    await page.waitForTimeout(1500);
    const found = await page.evaluate(() => window.uploads); site.loads++; site.uploads += found.count; site.bad.push(...found.bad.map(note => ({ ...note, page: `${width}x${height}` })));
  } catch (error) { site.other.push(`stopped: ${error.message.split('\n')[0].slice(0, 120)}`); }
  await context.close();
} };
try { await Promise.all(Array.from({ length: 4 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
const text = [];
for (const site of list) { const other = {}; for (const line of site.other) other[line] = (other[line] || 0) + 1; text.push(`${site.name}: ${site.bad.length} bad of ${site.uploads} pictures in ${site.loads} loads`); for (const note of site.bad.slice(0, 8)) text.push(`   ${JSON.stringify(note)}`); for (const [line, count] of Object.entries(other).slice(0, 6)) text.push(`   console ${count}x: ${line}`); }
console.log(`::notice title=pictures into drawings in ${engine}::${text.join('%0A').replaceAll('\n', ' ')}`);
