// Where does the page stop when it is opened with a link to one of its parts, such as /#visit?
//   node anchors.mjs webkit|chromium NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5210 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const sizes = { phone: { ...iPhone, viewport: { width: 390, height: 664 } }, computer: { viewport: { width: 1280, height: 860 } } };
const delays = { quick: () => 0, slow: url => /\.js$/.test(url) ? 500 : /woff2?/.test(url) ? 900 : /webp|jpg|png/.test(url) ? 1500 : /css$/.test(url) ? 300 : 0 };
const watch = selector => {
  window.track = []; let last;
  const note = what => { const box = document.querySelector(selector)?.getBoundingClientRect(); track.push(`${Math.round(performance.now())}ms ${what} y${Math.round(scrollY)} part at ${box ? Math.round(box.top) : '-'}`); };
  addEventListener('load', () => note('LOAD')); document.addEventListener('DOMContentLoaded', () => note('READY'));
  (function look() { const box = document.querySelector(selector)?.getBoundingClientRect(), now = `${Math.round(scrollY)}|${box ? Math.round(box.top) : ''}`; if (now !== last && box) { last = now; if (track.length < 60) note('.'); } requestAnimationFrame(look); })();
};
const jobs = [];
for (const site of list) for (const size of Object.keys(sizes)) for (const speed of Object.keys(delays)) for (const [address, selector] of [['#visit', '#visit'], ['#custom-order', '#custom-order'], ['?pickup=hiller#pickup-request', '#pickup-request'], ['#shelves', '#shelves']]) jobs.push({ site, size, speed, address, selector });
const rows = [], details = [];
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, size, speed, address, selector } = job, context = await browser.newContext({ ...sizes[size], reducedMotion: 'no-preference' }), page = await context.newPage();
  try {
    if (speed === 'slow') await page.route('**/*', async route => { await new Promise(done => setTimeout(done, delays.slow(route.request().url()))); await route.continue(); });
    await page.addInitScript(watch, selector);
    await page.goto(`http://127.0.0.1:${site.port}/${address}`, { waitUntil: 'load', timeout: 40000 });
    await page.waitForTimeout(3500);
    const found = await page.evaluate(css => { const y = scrollY, top = document.querySelector(css).getBoundingClientRect().top; document.querySelector(css).scrollIntoView({ behavior: 'instant', block: 'start' }); return { off: Math.round(y - scrollY), top: Math.round(top), y: Math.round(y), track }; }, selector);
    rows.push({ key: `${site.name} ${size} ${speed} ${address}`, off: found.off });
    if (Math.abs(found.off) > 12) details.push(`${site.name} ${size} ${speed} ${address}: ${found.off}px off. ${found.track.slice(-9).join(' > ')}`);
  } catch (error) { rows.push({ key: `${site.name} ${size} ${speed} ${address}`, off: `failed: ${error.message.split('\n')[0].slice(0, 90)}` }); }
  await context.close();
} };
try { await Promise.all(Array.from({ length: 4 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
const text = [];
for (const site of list) for (const size of Object.keys(sizes)) for (const speed of Object.keys(delays)) text.push(`${site.name} ${size} ${speed}: ${rows.filter(row => row.key.startsWith(`${site.name} ${size} ${speed} `)).sort((a, b) => a.key < b.key ? -1 : 1).map(row => `${row.key.split(' ').pop().replace('?pickup=hiller', '')} ${row.off}`).join(', ')}`);
console.log(`::notice title=links to a part in ${engine} (pixels away from the right place)::${text.join('%0A')}`);
if (details.length) console.log(`::notice title=details in ${engine}::${details.join('%0A')}`);
