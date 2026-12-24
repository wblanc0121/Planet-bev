// Opened as /#visit: is someone who scrolls by hand, reloads or comes Back left where they were?
//   node moves.mjs webkit|chromium TURNS NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium } = require('@playwright/test');
const [engine, turns, ...sites] = process.argv.slice(2);
const list = sites.map((entry, i) => { const [name, dist] = entry.split('='); return { name, dist, port: 5250 + i }; });
const servers = list.map(site => spawn('python3', ['-m', 'http.server', String(site.port), '--bind', '127.0.0.1', '--directory', site.dist], { stdio: 'ignore' }));
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const jobs = []; for (let turn = 0; turn < Number(turns); turn++) for (const site of list) for (const what of ['scrolls while it loads', 'reload', 'Back']) for (const speed of ['quick', 'slow']) jobs.push({ site, turn, what, speed });
const rows = {};
const work = async () => { for (let job; (job = jobs.shift());) {
  const { site, what, speed } = job, context = await browser.newContext({ viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' }), page = await context.newPage(), y = () => page.evaluate(() => Math.round(scrollY));
  let result;
  try {
    let arrive, hold = what === 'scrolls while it loads'; const late = new Promise(done => { arrive = done; });
    await page.route('**/*', async route => { const { pathname } = new URL(route.request().url()), slow = speed === 'slow'; if (/\.(webp|jpg|png)$/.test(pathname)) { if (hold) await late; else await new Promise(done => setTimeout(done, slow ? 600 : 0)); } else await new Promise(done => setTimeout(done, !slow ? 0 : /\.css$/.test(pathname) ? 500 : /\.js$/.test(pathname) ? 300 : /woff2$/.test(pathname) ? 900 : 0)); await route.continue(); });
    const still = async () => { for (let same = 0, last = -1, i = 0; same < 3 && i < 30; i++) { await page.waitForTimeout(150); const now = await y(); same = now === last ? same + 1 : 0; last = now; } return y(); };
    await page.goto(`http://127.0.0.1:${site.port}/#visit`, { waitUntil: hold ? 'commit' : 'load' });
    await page.locator('html[data-motion=on]').waitFor(); await page.waitForTimeout(hold ? 1500 : 900);
    await page.mouse.move(200, 400); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(60); }
    const chosen = await still();
    if (hold) { arrive(); await page.waitForLoadState('load'); }
    if (what === 'reload') await page.reload();
    if (what === 'Back') { await page.goto(`http://127.0.0.1:${site.port}/privacy/`).catch(() => page.goto('about:blank')); await page.goBack(); }
    await page.waitForTimeout(900); result = `${chosen}>${await still()}`;
  } catch (error) { result = `stopped ${error.message.split('\n')[0].slice(0, 60)}`; }
  (rows[`${site.name}, ${what}, ${speed}`] ||= []).push(result);
  await context.close();
} };
try { await Promise.all(Array.from({ length: 3 }, work)); } finally { await browser.close(); servers.forEach(server => server.kill()); }
console.log(`::notice title=moving by hand in ${engine} (chosen place > place in the end)::${Object.entries(rows).sort(([a], [b]) => a.split(', ').reverse().join() < b.split(', ').reverse().join() ? -1 : 1).map(([key, values]) => `${key}: ${values.join('  ')}`).join('%0A')}`);
