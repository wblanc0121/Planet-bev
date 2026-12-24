// What jumps when the real fonts arrive? Compares the height of every block with the stand-ins and with the real fonts.
//   node fonts.mjs chromium|webkit WIDTH,WIDTH... NAME=DIST...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, widths, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5870 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  for (const width of widths.split(',').map(Number)) {
    const all = {};
    for (const [kind, block] of [['real', null], ['stand-in', /woff2$/], ['only the text font late', /dm-sans\.woff2$/]]) {
      const page = await (await browser.newContext({ ...(width < 700 ? iPhone : {}), deviceScaleFactor: 1, viewport: { width, height: width < 700 ? 760 : 860 }, reducedMotion: 'no-preference' })).newPage();
      if (block) await page.route(url => block.test(url.pathname), route => route.abort()); await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(900);
      all[kind] = await page.evaluate(() => { const name = e => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`; return [...document.querySelectorAll('main *, footer, footer *')].filter(e => !e.closest('.hero-reel, .reel, dialog, svg')).map(e => { const b = e.getBoundingClientRect(); return [name(e), Math.round(b.height), Math.round(b.top + scrollY), (e.children.length ? '' : e.textContent.trim()).slice(0, 44)]; }); }); await page.context().close();
    }
    for (const kind of ['stand-in', 'only the text font late']) {
      const real = all.real, now = all[kind], moved = real.map((one, k) => [one[0], now[k]?.[1] - one[1], one[3]]).filter(([, d]) => Math.abs(d) >= 8), parts = ['#shelves', '#custom-order', '#visit'].map(id => { const k = real.findIndex(one => one[0] === id); return `${id} starts ${now[k][2] - real[k][2]} later, is ${now[k][1] - real[k][1]} higher`; });
      const leaves = moved.filter(([, , text]) => text).slice(0, 7).map(([n, d, text]) => `${n} ${d > 0 ? '+' : ''}${d} "${text}"`); lines.push(`${name} ${width} px, ${kind}: ${parts.join('; ')}${leaves.length ? `. Texts: ${leaves.join(', ')}` : ''}`);
    }
  }
  server.kill();
}
await browser.close(); console.log(`::notice title=what jumps when the fonts arrive, in ${engine}::${lines.join('%0A')}`);
