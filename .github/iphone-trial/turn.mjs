// One jump from one drink to the next: when does the planet have the color of the words?
//   node turn.mjs webkit|chromium WIDTHxHEIGHT FROM_SHARE>TO_SHARE,... REST_MS NAME=DIST...      shares of the way through the opening
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, size, ways, rest, ...sites] = process.argv.slice(2), [width, height] = size.split('x').map(Number), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5740 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  for (const way of ways.split(',')) {
    const [from, to] = way.split('>').map(Number), browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await (await browser.newContext({ ...(width < 1100 ? { ...iPhone, deviceScaleFactor: 1 } : {}), viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(), errors = []; page.on('pageerror', e => errors.push(e.message.slice(0, 100)));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.locator('.hero-visual.has-liquid').waitFor({ timeout: 25000 }).catch(() => {}); await page.waitForTimeout(1700);
    const extent = await page.evaluate(() => { const hero = document.querySelector('.hero'); return hero.parentElement.offsetHeight - hero.offsetHeight; }), jump = share => page.evaluate(top => scrollTo({ top, behavior: 'instant' }), Math.round(extent * share));
    if (from > 0) { await jump(from); await page.waitForTimeout(Number(rest)); } await jump(to);
    // The mean color of the middle of the planet, and how many pictures the page itself drew.
    const start = Date.now(), seen = []; await page.evaluate(() => { window.frames2 = 0; (function f() { frames2++; requestAnimationFrame(f); })(); });
    while (Date.now() - start < 7000) { const shot = await page.screenshot(), at = Date.now() - start; seen.push([at, ...await page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const v = document.querySelector('.hero-visual').getBoundingClientRect(), wide = innerWidth > 650, cx = wide ? v.left + v.width * .68 : v.left + v.width * .5, cy = v.top + v.height * (wide ? .5 : .57), r = 42, pen = Object.assign(document.createElement('canvas'), { width: 2 * r, height: 2 * r }).getContext('2d'); pen.drawImage(image, -(cx - r), -(cy - r)); const { data } = pen.getImageData(0, 0, 2 * r, 2 * r); let R = 0, G = 0, B = 0; for (let i = 0; i < data.length; i += 4) { R += data[i]; G += data[i + 1]; B += data[i + 2]; } const n = data.length / 4; return [Math.round(R / n), Math.round(G / n), Math.round(B / n), document.querySelector('.hero').dataset.world, frames2]; }, shot.toString('base64'))]); await page.waitForTimeout(150); }
    const last = seen.at(-1), apart = one => Math.abs(one[1] - last[1]) + Math.abs(one[2] - last[2]) + Math.abs(one[3] - last[3]); let k = seen.length; while (k > 0 && apart(seen[k - 1]) < 26) k--;
    lines.push(`${name} ${way}: planet has its color after ${seen[k]?.[0] ?? '?'} ms, words after ${seen.find(one => one[4] === last[4])?.[0]} ms (${last[4]}). Colors: ${seen.filter((_, j) => j < 14 || j === seen.length - 1).map(one => `${one[0]}:${one.slice(1, 4).join(',')}/${one[5]}`).join(' ')}${errors.length ? ` ERRORS ${errors[0]}` : ''}`); await browser.close();
  }
  server.kill();
}
console.log(`::notice title=from drink to drink in ${engine} ${size}::${lines.join('%0A')}`);
