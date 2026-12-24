// The bar was black after a rest at a place where it just comes into sight. Walks past that place many times and writes down
// what the screen shows and what the scene has drawn last.      node bar.mjs webkit|chromium DIST WIDTHxHEIGHT MINUTES NAME
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium } = require('@playwright/test');
const [engine, dist, size, minutes, name] = process.argv.slice(2), [width, height] = size.split('x').map(Number), port = 5540 + Number(process.env.SLOT || 0), until = Date.now() + Number(minutes) * 60_000;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 800));
const out = []; let looks = 0, black = 0, rounds = 0;
while (Date.now() < until) {
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(), notes = []; page.on('pageerror', error => notes.push(error.message.slice(0, 90))); page.on('console', m => { if (/still|bar|WebGL|webgl/i.test(m.text())) notes.push(m.text().slice(0, 90)); });
  await page.addInitScript(() => {
    const own = HTMLCanvasElement.prototype.getContext, log = window.bar = { draws: 0, light: null, size: '', sinceSize: 0, last: 0, lost: 0 };
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const gl = own.call(this, kind, ...rest); if (!gl || this.className !== 'cooler-canvas' || gl.watched) return gl; gl.watched = true;
      const names = new Map(), canvas = this, where = gl.getUniformLocation.bind(gl), four = gl.uniform4f.bind(gl), draw = gl.drawArrays.bind(gl);
      gl.getUniformLocation = (program, name) => { const at = where(program, name); names.set(at, name); return at; };
      gl.uniform4f = (at, ...v) => { if (names.get(at) === 'uLight') log.light = v.map(n => Math.round(n * 100) / 100); return four(at, ...v); };
      gl.drawArrays = (...all) => { const size = `${canvas.width}x${canvas.height}`; if (size !== log.size) { log.size = size; log.sinceSize = 0; } log.sinceSize++; log.draws++; log.last = performance.now(); return draw(...all); };
      canvas.addEventListener('webglcontextlost', () => log.lost++); return gl;
    };
  });
  const look = async () => { const shot = await page.screenshot(); return page.evaluate(async ([source, x, y, w, h]) => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'); pen.drawImage(image, -x, -y); const { data } = pen.getImageData(0, 0, w, h); let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2]; const c = document.querySelector('.cooler'); return { light: Math.round(sum / data.length * 4 / 3), state: `drink ${c.dataset.drink}${c.classList.contains('has-bar') ? '' : ' NO BAR'}`, draws: window.bar.draws, uLight: window.bar.light, size: window.bar.size, sinceSize: window.bar.sinceSize, ago: Math.round(performance.now() - window.bar.last), lost: window.bar.lost, top: Math.round(c.getBoundingClientRect().top) }; }, [shot.toString('base64'), Math.round(width * .3), Math.round(height * .6), Math.round(width * .6), Math.round(height * .35)]); };
  const go = (y, takes) => page.evaluate(([to, takes]) => new Promise(done => { const from = scrollY, start = performance.now(); (function move() { const t = Math.min(1, (performance.now() - start) / takes); scrollTo({ top: from + (to - from) * (1 - (1 - t) ** 3), behavior: 'instant' }); if (t < 1) requestAnimationFrame(move); else done(); })(); }), [y, takes]);
  const line = one => `light ${one.light} ${one.state} uLight ${one.uLight} canvas ${one.size}, ${one.sinceSize} drawings since, last ${one.ago} ms ago, ${one.draws} in all${one.lost ? `, lost ${one.lost}` : ''}, top ${one.top}`;
  try {
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(3500); rounds++;
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight); for (let y = 0; y <= end; y += 300) { await go(y, 120); await page.waitForTimeout(500); }
    for (let k = 0; k < 6 && Date.now() < until; k++) {
      // As in both.mjs: from above, where the bar was out of sight before, and from below, with the same rests.
      for (const [how, path] of [['down', [[600, 1250], [900, 1250], [1200, 1250], [1500, 4650]]], ['up', [[2700, 1250], [2400, 4650], [2100, 4650]]]]) {
        for (const [y, rest] of path) { await go(y, 260); await page.waitForTimeout(rest); }
        await go(1800, 260); await page.waitForTimeout(4650); const one = await look(); looks++;
        if (one.light < 12) { black++; await page.waitForTimeout(1500); const later = await look(); await page.evaluate(() => scrollBy({ top: 1, behavior: 'instant' })); await page.waitForTimeout(900); const nudged = await look(); if (out.length < 9) out.push(`!! round ${rounds}.${k} ${how}: ${line(one)} | 1.5 s later ${line(later)} | after 1 px ${line(nudged)}`); }
        else if (out.filter(text => text.startsWith(how)).length < 2) out.push(`${how} ok: ${line(one)}`);
      }
    }
  } catch (error) { out.push(`error ${String(error.message).split('\n')[0].slice(0, 120)}`); }
  if (notes.length) out.push(`notes: ${[...new Set(notes)].slice(0, 3).join(' / ')}`); await browser.close();
}
server.kill(); console.log(`::notice title=the bar at the edge of the window in ${engine} ${size} ${name}::${name}: black in ${black} of ${looks} looks, ${rounds} visits%0A${out.join('%0A')}`);
