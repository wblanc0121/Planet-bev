// How much work does each part of the page cost a computer? Chrome without a graphics chip does all drawing on the processor, so the processor
// time of all its processes is the whole cost: scenes, blending and page. Usage: cost.mjs WIDTHxHEIGHT@RATIO NAME=DIST NAME=DIST ...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const { chromium } = createRequire(process.env.TESTS ? `${process.env.TESTS}/x.js` : import.meta.url)('@playwright/test');
const [size, ...versions] = process.argv.slice(2), [width, height, ratio] = size.split(/[x@]/).map(Number), sleep = ms => new Promise(done => setTimeout(done, ms));
const PLACES = (process.env.PLACES || 'opening,change,bar,pour,map,shop').split(','), rows = {};
let port = Number(process.env.PORT || 6400);
for (const round of Array(Number(process.env.ROUNDS || 1)).keys()) for (const one of versions) {
  const [name, dist] = one.split('='), server = spawn('python3', ['-m', 'http.server', String(++port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await sleep(700);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), system = await browser.newBrowserCDPSession();
  const time = async () => (await system.send('SystemInfo.getProcessInfo')).processInfo.reduce((sum, { cpuTime }) => sum + cpuTime, 0);
  for (const place of PLACES) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio || 1, reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      window.frames_ = []; (function look(now) { window.frames_.push(now); requestAnimationFrame(look); })(performance.now());
      window.drawn = new Map(); for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) for (const how of ['drawArrays', 'drawElements']) { const real = C.prototype[how]; C.prototype[how] = function (...all) { if (!this.getParameter(this.FRAMEBUFFER_BINDING)) { const box = this.getParameter(this.SCISSOR_TEST) ? this.getParameter(this.SCISSOR_BOX) : [0, 0, this.canvas.width, this.canvas.height]; window.drawn.set(this.canvas, (window.drawn.get(this.canvas) || 0) + Math.min(box[2], this.canvas.width) * Math.min(box[3], this.canvas.height)); } return real.apply(this, all); }; }
    });
    await page.goto(`http://127.0.0.1:${port}/`); await sleep(2500);
    // Where a visitor stands to look at this part.
    const found = await page.evaluate(place => {
      const at = (css, share) => { for (const one of css) { const e = document.querySelector(one); if (e) { const b = e.getBoundingClientRect(); return scrollY + b.top + share * Math.max(0, b.height - innerHeight); } } return null; };
      const hero = document.querySelector('.hero'), track = hero.parentElement.offsetHeight - hero.offsetHeight;
      const y = { opening: 0, change: track * .27, bar: at(['.cooler'], .35), pour: at(['.custom-order', '#custom-order'], 0), map: at(['.lakes', '#visit', '#shops', '#stores'], .4), shop: at(['.arrival', '.finale'], 1) }[place];
      if (y === null) return null;
      scrollTo({ top: Math.max(0, y - 400), behavior: 'instant' }); return y;
    }, place);
    if (found === null) { rows[`${place} ${name}`] ||= []; await page.close(); continue; }
    await sleep(600); await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), found); await sleep(Number(process.env.SETTLE || 7000));
    const measure = async (label, during) => {
      const start = await time(), from = await page.evaluate(() => { window.frames_.length = 0; window.drawn.clear(); return performance.now(); }); await during();
      const seen = await page.evaluate(from => { const f = window.frames_, gaps = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b); return { seconds: (performance.now() - from) / 1000, frames: f.length, worst: Math.round(gaps[Math.floor(gaps.length * .95)] || 0), pixels: [...window.drawn.values()].reduce((a, b) => a + b, 0) / 1e6 }; }, from), used = await time() - start;
      (rows[`${place} ${label} ${name}`] ||= []).push({ work: used / seen.seconds, perFrame: 1000 * used / seen.frames, fps: seen.frames / seen.seconds, worst: seen.worst, pixels: seen.pixels / seen.frames });
    };
    await measure('looking', () => sleep(4000));
    await page.mouse.move(width / 2, height / 2);
    await measure('scrolling', async () => { for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, i % 10 < 5 ? 40 : -40); await sleep(100); } });
    await page.close();
  }
  await browser.close(); server.kill();
}
const middle = all => all.sort((a, b) => a - b)[Math.floor(all.length / 2)];
for (const [key, all] of Object.entries(rows).sort(([a], [b]) => PLACES.indexOf(a.split(' ')[0]) - PLACES.indexOf(b.split(' ')[0]) || a.split(' ')[1].localeCompare(b.split(' ')[1]))) {
  if (!all.length) { console.log(`${size} ${key}: not there`); continue; }
  const m = what => middle(all.map(one => one[what]));
  console.log(`${size} ${key}: ${m('perFrame').toFixed(0)} ms of work per picture, ${m('fps').toFixed(0)} pictures a second, 95 of 100 within ${m('worst')} ms, ${m('pixels').toFixed(2)} million points per picture`);
}
