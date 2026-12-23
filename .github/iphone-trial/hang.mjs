// After a jump into the opening: how long until the words and the planet are the ones of that chapter, and what holds up the frames?
//   node hang.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5330 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'], rows = {};
try {
  for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const rest of [300, 1700, 5000]) {
    const context = await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage();
    await page.goto(`http://127.0.0.1:${site.port}/`, { waitUntil: 'load' }); await page.locator('.hero-visual.has-liquid').waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(rest);
    const found = await page.evaluate(() => new Promise(done => {
      const start = performance.now(), gaps = []; let last = start, words = 0, bar = 0;
      scrollTo({ top: 412, behavior: 'instant' });
      const inPlace = () => [...document.querySelectorAll('.reel')].every(reel => { const now = [...reel.children].find(child => child.getAttribute('aria-hidden') === 'false'); if (!now) return false; const a = now.getBoundingClientRect(), b = reel.getBoundingClientRect(); return Math.abs(a.top - b.top) < 3 || a.bottom <= b.bottom + 3 && a.top >= b.top - 3; });
      (function look() { const t = performance.now(); if (t - last > 90) gaps.push(`${Math.round(last - start)}+${Math.round(t - last)}`); last = t; if (!words && t - start > 30 && inPlace()) words = Math.round(t - start); if (!bar && document.querySelector('.has-bar')) bar = Math.round(t - start); if (t - start < 4500) requestAnimationFrame(look); else done({ words, bar, gaps }); })();
    }));
    (rows[`${site.name}, jump ${rest} ms after the load`] ||= []).push(`words in place after ${found.words} ms, frames held up [${found.gaps.join(' ')}]${found.bar ? `, bar ready ${found.bar}` : ''}`);
    await context.close();
  }
} finally { await browser.close(); servers.forEach(server => server.kill()); }
console.log(`::notice title=after a jump in ${engine} (start+length in ms)::${Object.entries(rows).map(([key, values]) => `${key}: ${values.join(' // ')}`).join('%0A')}`);
