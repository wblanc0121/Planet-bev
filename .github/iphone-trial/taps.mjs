// A link on the page is tapped, such as 'Find a store': does the page get there, while it still loads and later?
//   node taps.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5270 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
// Counted in the page's own frames, so a machine that is busy does not look like a page that stands still.
const stand = page => page.evaluate(() => new Promise(done => {
  let last = scrollY, same = 0, frames = 0, since = performance.now(); const start = since;
  (function look() { frames++; if (Math.abs(scrollY - last) < 1) same++; else { same = 0; since = performance.now(); } last = scrollY; if ((same > 40 && performance.now() - since > 1200) || performance.now() - start > 15000) done({ y: Math.round(scrollY), took: Math.round(since - start), frames }); else requestAnimationFrame(look); })();
}));
const jobs = []; for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const when of ['while it loads', 'when it has loaded']) jobs.push({ site, turn, when });
const rows = {}, details = [];
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, turn, when } = job, context = await browser.newContext({ ...iPhone, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage(), notes = [];
  page.on('console', message => { if (/warning|error/.test(message.type()) && !/preload/.test(message.text())) notes.push(message.text().slice(0, 110)); });
  try {
    await page.route('**/*', async route => { const { pathname } = new URL(route.request().url()); await new Promise(done => setTimeout(done, turn % 2 ? 0 : /\.css$/.test(pathname) ? 300 : /\.js$/.test(pathname) ? 200 : /woff2$/.test(pathname) ? 700 : /(webp|jpg|png)$/.test(pathname) ? 500 : 0)); await route.continue(); });
    await page.goto(`http://127.0.0.1:${site.port}/`, { waitUntil: when === 'while it loads' ? 'commit' : 'load', timeout: 40000 });
    await page.locator('html[data-motion=on]').waitFor(); await page.waitForTimeout(when === 'while it loads' ? 150 : 1500);
    for (const [label, part] of when === 'while it loads' ? [['Find a store', '#visit']] : [['Start a custom order', '#pickup-request'], ['Find a store', '#visit']]) {
      if (label === 'Start a custom order') await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.getByRole('link', { name: label }).first().click(); await page.waitForTimeout(100);
      const { y, took, frames } = await stand(page), off = await page.evaluate(css => { const here = scrollY; document.querySelector(css).scrollIntoView({ behavior: 'instant', block: 'start' }); const there = scrollY; scrollTo({ top: here, behavior: 'instant' }); return Math.round(here - there); }, part);
      (rows[`${site.name}, ${label}, ${when}`] ||= []).push(off);
      if (Math.abs(off) > 12) details.push(`${site.name}, ${label}, ${when}, turn ${turn}: ${off}px off at y${y} after ${took} ms and ${frames} frames ${notes.slice(0, 2).join(' / ')}`);
    }
  } catch (error) { (rows[`${site.name}, stopped, ${when}`] ||= []).push(error.message.split('\n')[0].slice(0, 80)); }
  await context.close();
} };
try { await Promise.all(Array.from({ length: 2 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
console.log(`::notice title=tapped links in ${engine} (pixels away from the right place)::${Object.entries(rows).map(([key, values]) => `${key}: ${values.filter(value => !(Math.abs(value) <= 12)).length} of ${values.length} wrong (${values.join(' ')})`).join('%0A')}`);
if (details.length) console.log(`::notice title=details of tapped links::${details.slice(0, 14).join('%0A')}`);
