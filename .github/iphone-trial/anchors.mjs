// How often does the page stop in the wrong place when a slow phone opens it with a link such as /#visit?
//   node anchors.mjs webkit|chromium TURNS NAME=DIST...     (a name that ends in + never glides before the page has loaded, also without a # in the address)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5210 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
// Every turn has other delays, the same ones for every version, so they can be compared.
const plans = [[300, 500, 900, 1500], [100, 700, 300, 900], [500, 300, 1200, 600], [200, 1200, 400, 2000], [600, 600, 600, 600], [50, 250, 1600, 800], [300, 900, 900, 300], [400, 200, 700, 2200]];
const watch = selector => {
  window.track = []; window.moves = []; let last;
  const note = what => { const box = document.querySelector(selector)?.getBoundingClientRect(); track.push(`${Math.round(performance.now())} ${what} y${Math.round(scrollY)} at ${box ? Math.round(box.top) : '-'}`); };
  addEventListener('load', () => note('LOAD')); document.addEventListener('DOMContentLoaded', () => note('READY'));
  (function look() { const box = document.querySelector(selector)?.getBoundingClientRect(), now = `${Math.round(scrollY)}|${box ? Math.round(box.top) : ''}`; if (now !== last && box) { last = now; moves.push([performance.now(), box.top]); if (track.length < 90) note('.'); } requestAnimationFrame(look); })();
};
const jobs = [];
for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const [address, selector] of [['#visit', '#visit'], ['?pickup=hiller#pickup-request', '#pickup-request'], ['tap', '#visit']]) jobs.push({ site, turn, address, selector });
const rows = [], details = [];
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, turn, address, selector } = job, context = await browser.newContext({ ...iPhone, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage(), [css, js, font, image] = plans[turn % plans.length];
  let off;
  try {
    await page.route('**/*', async route => {
      const url = route.request().url(), wait = /\.css$/.test(url) ? css : /\.js$/.test(url) ? js : /woff2?$/.test(url) ? font : /(webp|jpg|png)$/.test(url) ? image : 0;
      await new Promise(done => setTimeout(done, wait));
      if (site.name.endsWith('+') && /\/site\.js$/.test(url)) { const answer = await route.fetch(); await route.fulfill({ contentType: 'text/javascript', body: (await answer.text()).replace('if (location.hash) {\n  root.style.scrollBehavior', 'if (true) {\n  root.style.scrollBehavior') }); }
      else await route.continue();
    });
    await page.addInitScript(watch, selector);
    if (address === 'tap') {
      // Opened at the top, and 'Find a store' is tapped while the page still loads.
      await page.goto(`http://127.0.0.1:${site.port}/`, { waitUntil: 'commit' });
      await page.locator('html[data-motion=on]').waitFor(); await page.waitForTimeout(150);
      await page.getByRole('link', { name: 'Find a store' }).first().click();
      await page.waitForLoadState('load', { timeout: 40000 });
    } else await page.goto(`http://127.0.0.1:${site.port}/${address}`, { waitUntil: 'load', timeout: 40000 });
    await page.waitForTimeout(1500);
    const found = await page.evaluate(css => { const y = scrollY, top = document.querySelector(css).getBoundingClientRect().top; document.querySelector(css).scrollIntoView({ behavior: 'instant', block: 'start' }); const right = document.querySelector(css).getBoundingClientRect().top, wrong = moves.filter(([, at]) => Math.abs(at - right) > 12); return { off: Math.round(y - scrollY), track, settled: Math.round((moves[moves.indexOf(wrong.at(-1)) + 1] || moves.at(-1))[0]), loaded: Math.round(performance.getEntriesByType('navigation')[0].loadEventStart), first: Math.round((moves.find(([, at]) => Math.abs(at - right) <= 12) || [0])[0]) }; }, selector);
    off = found.off; Object.assign(job, found);
    if (Math.abs(off) > 12 && details.length < 12) details.push(`${site.name} ${selector} plan ${turn}: ${off}px off. ${found.track.slice(-8).join(' > ')}`);
  } catch (error) { off = `failed ${error.message.split('\n')[0].slice(0, 60)}`; }
  rows.push({ name: site.name, selector: address === 'tap' ? 'tapped' : selector, turn, off, settled: job.settled, loaded: job.loaded, first: job.first });
  await context.close();
} };
try { await Promise.all(Array.from({ length: 4 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
const text = [], middle = values => values.filter(Number.isFinite).sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const { name } of list) for (const selector of ['#visit', '#pickup-request', 'tapped']) { const mine = rows.filter(row => row.name === name && row.selector === selector).sort((a, b) => a.turn - b.turn); text.push(`${name} ${selector}: ${mine.filter(row => !(Math.abs(row.off) <= 12)).length} of ${mine.length} wrong (${mine.map(row => row.off).join(' ')}); in place for good after ${middle(mine.map(row => row.settled))} ms, first there after ${middle(mine.map(row => row.first))} ms, loaded after ${middle(mine.map(row => row.loaded))} ms`); }
console.log(`::notice title=links to a part on a slow phone in ${engine} (pixels away from the right place)::${text.join('%0A')}`);
if (details.length) console.log(`::notice title=details in ${engine}::${details.join('%0A')}`);
