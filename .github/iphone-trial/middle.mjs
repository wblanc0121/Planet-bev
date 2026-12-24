// The worst moment for a first swipe: the bar's program has just been translated, and its first, expensive drawing comes next.
// The swipe begins at that very moment. How long do words and planet stand still?      node middle.mjs webkit|chromium NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5500 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' })).newPage();
  // Tells when the bar's canvas has linked its second program, the big one, and how long its first drawing takes.
  await page.addInitScript(() => {
    const own = HTMLCanvasElement.prototype.getContext; let links = 0;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const gl = own.call(this, kind, ...rest);
      if (gl && this.className === 'cooler-canvas' && !gl.watched) {
        gl.watched = true; const use = gl.useProgram.bind(gl), draw = gl.drawArrays.bind(gl); let drawn = 0;
        gl.useProgram = program => { use(program); if (program && ++links === 2) { window.linked = performance.now(); window.onlinked?.(); } };
        gl.drawArrays = (...all) => { const from = performance.now(); draw(...all); if (drawn++ < 3) (window.draws ||= []).push([Math.round(from), Math.round(performance.now() - from)]); };
      }
      return gl;
    };
  });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  const result = await page.evaluate(() => new Promise(done => {
    const swipe = why => {
      const start = performance.now(), seen = [];
      scrollTo({ top: 515, behavior: 'instant' });
      (function move() {
        const now = performance.now() - start, ways = document.getAnimations().filter(one => one instanceof CSSTransition && one.effect.target.closest('.hero')).length;
        seen.push([Math.round(now), ways, document.querySelector('.hero').dataset.world]);
        if (now < 4500) requestAnimationFrame(move); else done({ why, start: Math.round(start), seen, draws: (window.draws || []).map(([at, took]) => [Math.round(at - start), took]) });
      })();
    };
    window.onlinked = () => { window.onlinked = null; queueMicrotask(() => swipe('at the link')); };
    if (window.linked) swipe('late'); setTimeout(() => { if (window.onlinked) { window.onlinked = null; swipe('without a link'); } }, 15000);
  }));
  const { seen } = result, off = seen.find(([, , world]) => world !== 'spirits'), set = off && seen.find(([at, ways]) => at >= off[0] && !ways), gaps = seen.slice(1).map(([at], k) => [at - seen[k][0], seen[k][0]]).filter(([gap]) => gap > 250).map(([gap, at]) => `${gap} ms from ${at} on`);
  lines.push(`${name}: swipe ${result.why}, ${result.start} ms after opening. The first picture with the new words after ${off?.[0]} ms (${off?.[1]} of them still moving), all in place after ${set?.[0]} ms. Pauses: ${gaps.join(', ') || 'none'}. First drawings of the bar (start, ms): ${result.draws.map(one => one.join('/')).join(' ')}`);
  await browser.close(); server.kill();
}
console.log(`::notice title=a swipe at the worst moment in ${engine}::${lines.join('%0A')}`);
