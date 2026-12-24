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
    const seen = { before: 0, painted: 0, example: '' };
    for (let turn = 0; turn < 12; turn++) {
      await page.goto('about:blank'); await page.goto(home + (turn % 2 ? '?pickup=hiller#pickup-request' : '#custom-order')); await page.waitForTimeout(1300);
      const now = await page.evaluate(() => window.seen); seen.before += now.before.length; seen.painted += now.after.length; seen.example ||= now.after[0] || now.before[0] || '';
    }
    lines.push(`${name}: in 12 loads the ride was visible ${seen.before} times before the page's own work in a frame and ${seen.painted} times when it was painted; ride files loaded ${loaded.length} ${seen.example}`);
    await context.close();
  }
} finally { await browser.close(); server.kill(); }
console.log(`::notice title=ride in ${engine}::${lines.join('%0A')}`);
