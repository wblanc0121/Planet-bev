// The first swipe on a phone: how far were words and colors on their way when the page stood still for the first time, and for how long did it?
//   node laststep.mjs webkit|chromium NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5470 + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' })).newPage();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.locator('.hero-visual.has-liquid').waitFor({ timeout: 25000 }).catch(() => {}); await page.waitForTimeout(500);
  const frames = await page.evaluate(() => new Promise(done => {
    const start = performance.now(), seen = [];
    (function move() {
      const now = performance.now() - start, t = Math.min(1, now / 700); if (now < 900) scrollTo({ top: 515 * (1 - (1 - t) ** 3), behavior: 'instant' });
      const ways = document.getAnimations().filter(one => one instanceof CSSTransition && one.effect.target.closest('.hero')).map(one => one.effect.getComputedTiming().progress ?? 1);
      // Where the new words really stand in this frame, in pixels from their place.
      const words = document.querySelector('.reel [aria-hidden=false]') || document.querySelector('.hero h1 [aria-hidden=false]'), style = words && getComputedStyle(words), place = style ? `${Number(style.opacity).toFixed(2)}` : '-';
      seen.push([Math.round(now), ways.length ? Math.round(Math.min(...ways) * 100) : -1, place, document.querySelector('.hero').dataset.world]);
      if (now < 5000) requestAnimationFrame(move); else done(seen);
    })();
  }));
  const gaps = frames.slice(1).map((frame, k) => [frame[0] - frames[k][0], k]).filter(([gap]) => gap > 350).map(([gap, k]) => `${gap} ms from ${frames[k][0]} on, words then ${frames[k][1] < 0 ? 'in place' : `${frames[k][1]}% there`} (opacity ${frames[k][2]}, ${frames[k][3]})`);
  const first = frames.find(frame => frame[3] !== 'spirits' && frame[3] !== frames[0][3]), placed = frames.find((frame, k) => first && frame[0] > first[0] && frame[1] < 0);
  lines.push(`${name}: ${frames.length} frames in 5 s; the words set off after ${first?.[0]} ms, in place after ${placed?.[0]} ms. Pauses over 350 ms: ${gaps.join(' | ') || 'none'}`);
  await browser.close(); server.kill();
}
console.log(`::notice title=the last step of the words in ${engine}::${lines.join('%0A')}`);
