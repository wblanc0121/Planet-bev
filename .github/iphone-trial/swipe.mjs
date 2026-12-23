// A phone visitor swipes down from the opening to the shelves: are frames held up while the page or the planets move?
//   node swipe.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5350 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'], rows = {};
// calm: reads for 1.3 s between two swipes. hasty: one swipe after the other.
const only = process.env.VISITOR || '', visitors = { 'calm, swipes 0.5 s after loading': [500, 1300], 'calm, swipes 3.5 s after loading': [3500, 1300], 'hasty, swipes 0.5 s after loading': [500, 180] };
try {
  for (let turn = 0; turn < Number(turns); turn++) for (const [who, [first, rest]] of Object.entries(visitors).filter(([who]) => who.includes(only))) for (const site of list) {
    const context = await browser.newContext({ ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage();
    await page.goto(`http://127.0.0.1:${site.port}/`, { waitUntil: 'load' }); await page.waitForTimeout(first);
    const found = await page.evaluate(rest => new Promise(done => {
      const start = performance.now(), held = []; let last = start, bar = 0, seen = 0, from = 0, swipe = 0, since = start, lastWords = '', wordsAt = -1e9;
      const long = 560, takes = 800, ease = t => 1 - (1 - t) ** 3;
      (function look() {
        const now = performance.now(), gap = now - last, words = document.querySelector('.reel [aria-hidden=false]')?.textContent || '';
        const moving = last - since < takes + 60 || last - wordsAt < 560;
        if (gap > 60) held.push({ at: Math.round(last - start), gap: Math.round(gap), moving });
        last = now; if (words !== lastWords) { lastWords = words; wordsAt = now; }
        if (!bar && document.querySelector('.has-bar')) bar = Math.round(now - start);
        if (!seen && document.querySelector('#shelves').getBoundingClientRect().top < innerHeight) seen = Math.round(now - start);
        const t = (now - since) / takes; if (t < 1) scrollTo({ top: from + long * ease(Math.max(0, t)), behavior: 'instant' }); else if (now - since > takes + rest && swipe < 4) { swipe++; from = scrollY; since = now; }
        if (now - start < 11000 && !(swipe === 4 && now - since > takes + 1500)) requestAnimationFrame(look); else done({ held, bar, seen });
      })();
    }), rest);
    const while_ = found.held.filter(entry => entry.moving), sum = list => list.reduce((total, entry) => total + entry.gap, 0);
    (rows[`${who} | ${site.name}`] ||= []).push(`${while_.length} held up while something moves, worst ${Math.max(0, ...while_.map(entry => entry.gap))} ms, together ${sum(while_)} ms; at rest ${sum(found.held) - sum(while_)} ms; shelves in sight at ${found.seen}, bar ready at ${found.bar || 'never'}`);
    await context.close();
  }
} finally { await browser.close(); servers.forEach(server => server.kill()); }
console.log(`::notice title=swipes down to the shelves in ${engine}::${Object.entries(rows).map(([key, values]) => `${key}: ${values.join(' // ')}`).join('%0A')}`);
