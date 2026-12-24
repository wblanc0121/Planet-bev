// Opened with a # on a slow phone, the page ended 125px off in WebKit. What moves it: a part that grows, or a script that scrolls?
//   node whomoves.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5310 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
const watch = selector => {
  window.log = []; const note = line => { if (log.length < 900) log.push(`${Math.round(performance.now())} ${line}`); };
  const by = () => new Error().stack.split('\n').slice(2, 4).map(line => line.replace(/https?:\/\/[^/]+\//, '').trim()).join(' < ');
  for (const name of ['scrollTo', 'scrollBy', 'scroll']) { const real = window[name]; window[name] = function (...rest) { note(`SCRIPT ${name} ${JSON.stringify(rest[0])} ${by()}`); return real.apply(this, rest); }; }
  const into = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...rest) { note(`SCRIPT scrollIntoView ${this.id || this.className} ${by()}`); return into.apply(this, rest); };
  addEventListener('load', () => note('LOAD')); document.addEventListener('DOMContentLoaded', () => { window.bare = [...document.querySelectorAll('link[rel=stylesheet]')].filter(link => !link.sheet).length; note(`READY, ${bare} style files missing`); document.fonts.addEventListener('loadingdone', event => note(`FONTS ${event.fontfaces.map(face => `${face.family} ${face.weight} ${face.style}`).join(', ')}`)); });
  const heights = window.heights = new Map(); let last = '';
  (function look() {
    for (const part of document.querySelectorAll('.site-header, main > *, main > * > *, main > * > * > *, main > * > * > * > *')) { const h = Math.round(part.getBoundingClientRect().height); if (heights.has(part) && heights.get(part) !== h) note(`grows ${part.id ? '#' + part.id : '.' + part.className.toString().split(' ')[0]} ${heights.get(part)}>${h}`); heights.set(part, h); }
    const box = document.querySelector(selector)?.getBoundingClientRect(), now = box ? `y${Math.round(scrollY)} part at ${Math.round(box.top)}` : ''; if (now && now !== last) { last = now; note(now); }
    requestAnimationFrame(look);
  })();
};
const jobs = []; for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const [address, selector] of [['#visit', '#visit'], ['?pickup=hiller#pickup-request', '#pickup-request']]) jobs.push({ site, address, selector });
const rows = {}, details = [];
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, address, selector } = job, context = await browser.newContext({ ...iPhone, viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' }), page = await context.newPage();
  let arrive; const late = new Promise(done => { arrive = done; });
  // A name that ends in - gets the page without its early loading of scripts.
  if (site.name.endsWith('-')) await page.route(url => url.pathname === '/', async route => { const answer = await route.fetch(); await route.fulfill({ contentType: 'text/html', body: (await answer.text()).replace(/ *<link rel="modulepreload"[^>]*>\n/g, '') }); });
  await page.route(url => url.pathname !== '/', async route => { const { pathname } = new URL(route.request().url()); if (/\.(webp|jpg|png)$/.test(pathname)) await late; else await new Promise(done => setTimeout(done, /\.css$/.test(pathname) ? 500 : /\.js$/.test(pathname) ? 300 : /woff2$/.test(pathname) ? 1200 : 0)); await route.continue(); });
  await page.addInitScript(watch, selector); await page.goto(`http://127.0.0.1:${site.port}/${address}`, { waitUntil: 'commit' });
  await page.locator('html[data-motion=on]').waitFor({ timeout: 20000 }); await page.waitForTimeout(1500); arrive(); await page.waitForLoadState('load'); await page.waitForTimeout(700);
  const log = await page.evaluate(() => window.log.slice()), found = await page.evaluate(css => {
    // Everything that has another height now than in the last frame that was drawn, and what the jump to the part finds.
    const name = e => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className.toString().split(' ')[0]}`, top = () => Math.round(document.querySelector(css).getBoundingClientRect().top), parts = () => [...document.querySelectorAll('body *')].map(e => [e, e.getBoundingClientRect()]).map(([e, b]) => [e, Math.round(b.height), Math.round(b.top + scrollY)]);
    const here = scrollY, before = top(), was = parts(), old = [...heights].filter(([e, h]) => Math.round(e.getBoundingClientRect().height) !== h).map(([e, h]) => `${name(e)} ${h}>${Math.round(e.getBoundingClientRect().height)}`);
    document.querySelector(css).scrollIntoView({ behavior: 'instant' }); const now = parts(), after = top(), moved = now.map(([e, h, t], i) => [e, was[i][1], h, was[i][2], t]).filter(([, a, b, c, d]) => a !== b || c !== d).slice(0, 12).map(([e, a, b, c, d]) => `${name(e)} high ${a}>${b} at ${c}>${d}`);
    const html = getComputedStyle(document.documentElement), part = getComputedStyle(document.querySelector(css)), nav = document.querySelector('.site-header').getBoundingClientRect();
    return { off: Math.round(here - scrollY), text: `AT THE END y${here} part at ${before}; changed since the last frame: ${old.join(', ') || 'nothing'}; after the jump y${scrollY} part at ${after}; changed by it: ${moved.join(', ') || 'nothing'}; padding ${html.scrollPaddingTop}, margin ${part.scrollMarginTop}, header ${Math.round(nav.height)} at ${Math.round(nav.top)}, page ${document.documentElement.scrollHeight}, window ${innerWidth}x${innerHeight}` };
  }, selector), off = found.off;
  const bare = await page.evaluate(() => window.bare); (rows[`${site.name} ${selector}`] ||= []).push(`${off}${bare ? '*' : ''}`);
  if (Math.abs(off) > 12) details.push(`${site.name} ${selector} ${off}px off: ${log.slice(-24).join(' | ') + ' || ' + found.text}`);
  await context.close();
} };
try { await Promise.all(Array.from({ length: 3 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
console.log(`::notice title=who moves the page in ${engine} (* the scripts ran before the styles were there)::${Object.entries(rows).map(([key, values]) => `${key}: ${values.filter(value => Math.abs(parseInt(value)) > 12).length} of ${values.length} wrong (${values.join(' ')})`).join('%0A')}`);
for (const [i, line] of details.slice(0, 5).entries()) console.log(`::notice title=who moves the page ${i}::${line.slice(0, 3900)}`);
