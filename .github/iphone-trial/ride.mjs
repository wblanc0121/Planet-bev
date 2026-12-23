// Does the ride show for a frame when a link goes past it, in WebKit? Looks at every frame before the page's own work and after it was painted.
//   node ride.mjs DIST [webkit|chromium]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium } = require('@playwright/test');
const [dist, engine = 'webkit'] = process.argv.slice(2), port = 5202, home = `http://127.0.0.1:${port}/`;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 800));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const variants = {
  'as it is': [],
  'hidden until the page says otherwise': [['<div class="ride-stage">', '<div class="ride-stage" style="visibility:hidden">']],
};
const watch = () => {
  window.seen = { before: [], after: [] };
  const note = when => {
    const stage = document.querySelector('.ride-stage'), box = stage?.getBoundingClientRect();
    if (box && box.top < innerHeight && box.bottom > 0 && getComputedStyle(stage).visibility === 'visible') seen[when].push(`${Math.round(performance.now())}ms y${Math.round(scrollY)} stage ${Math.round(box.top)}..${Math.round(box.bottom)} style "${stage.style.visibility}" ${document.readyState}`);
  };
  (function look() {
    note('before');
    const after = new MessageChannel(); after.port1.onmessage = () => note('after'); after.port2.postMessage(0);
    requestAnimationFrame(look);
  })();
};
const lines = [];
try {
  for (const [name, changes] of Object.entries(variants)) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'no-preference' });
    const page = await context.newPage(), loaded = [];
    page.on('request', request => { if (/ride/.test(request.url())) loaded.push(request.url().split('/').pop()); });
    if (changes.length) await page.route('**/site.js', async route => {
      let body = await (await route.fetch()).text();
      for (const [old, next] of changes) { if (!body.includes(old)) throw new Error(`not found: ${old}`); body = body.replace(old, next); }
      await route.fulfill({ contentType: 'text/javascript', body });
    });
    await page.addInitScript(watch);
    const stands = async () => { for (let same = 0, y = -1, i = 0; same < 3 && i < 40; i++) { await page.waitForTimeout(200); const now = await page.evaluate(() => scrollY); same = now === y ? same + 1 : 0; y = now; } };
    const report = async what => {
      await stands();
      const seen = await page.evaluate(() => { const s = window.seen; window.seen = { before: [], after: [] }; return { ...s, y: Math.round(scrollY), ride: !!document.querySelector('.ride') }; });
      lines.push(`${name}, ${what}: before ${seen.before.length} [${seen.before.slice(0, 3).join('; ')}] painted ${seen.after.length} [${seen.after.slice(0, 3).join('; ')}] stands at ${seen.y}, ride in page ${seen.ride}, loaded ${loaded.length}`);
      loaded.length = 0;
    };
    for (const [what, address] of [['load /#custom-order', '#custom-order'], ['load it again', '#custom-order'], ['load a store link', '?pickup=hiller#pickup-request'], ['load /#visit', '#visit']]) {
      await page.goto('about:blank'); await page.goto(home + address); await report(what);
    }
    await page.goto('about:blank'); await page.goto(home); await report('load /');
    await page.getByRole('link', { name: 'Start a custom order' }).click(); await report('tap Start a custom order');
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await report('back to the top');
    await page.getByRole('link', { name: 'Start a custom order' }).click(); await page.waitForTimeout(150);
    await page.getByRole('link', { name: 'Find a store' }).first().click(); await report('second tap during the first jump');
    await page.goBack(); await report('Back'); await page.goForward(); await report('Forward');
    await context.close();
  }
} finally { await browser.close(); server.kill(); }
console.log(`::notice title=ride in ${engine}::${lines.join('%0A')}`);
