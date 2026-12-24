// How much graphics memory does a visit from top to bottom take on a phone with 3x pixels? Counts every texture, buffer and canvas.
//   node memory.mjs webkit|chromium WIDTHxHEIGHT SCALE NAME=DIST[?query]...
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, size, scale, ...sites] = process.argv.slice(2), [width, height] = size.split('x').map(Number), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [];
for (const [i, entry] of sites.entries()) {
  const [name, where] = [entry.slice(0, entry.indexOf('=')), entry.slice(entry.indexOf('=') + 1)], [dist, query = ''] = where.split('?'), port = 5560 + 10 * Number(process.env.SLOT || 0) + i;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ...(width < 1100 ? iPhone : {}), deviceScaleFactor: Number(scale), viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(), errors = []; page.on('pageerror', e => errors.push(e.message.slice(0, 100)));
  await page.addInitScript(() => {
    const all = window.gpu = new Map(), MB = 2 ** 20, bytes = (format, type) => ({ 0x1909: 1, 0x1906: 1, 0x190A: 2, 0x1903: 1, 0x8229: 1, 0x8227: 2, 0x822B: 2, 0x1907: 4, 0x8051: 4, 0x8C3A: 4, 0x881A: 8, 0x8814: 16, 0x822D: 2, 0x822F: 4 }[format] || 4) * ({ 0x1406: 4, 0x140B: 2, 0x8D61: 2 }[type] && ![0x881A, 0x8814, 0x822D, 0x822F].includes(format) ? { 0x1406: 4, 0x140B: 2, 0x8D61: 2 }[type] : 1);
    const own = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      const gl = own.apply(this, arguments); if (!gl || all.has(this) || !/webgl/.test(kind)) return gl;
      const here = { gl, canvas: this, options, textures: new Map(), buffers: new Map(), render: new Map(), biggest: '' }; all.set(this, here); let unit = 0; const bound = {}, buf = {}; let rb = null;
      const wrap = (call, before) => { if (!gl[call]) return; const real = gl[call].bind(gl); gl[call] = (...a) => { try { before(a); } catch {} return real(...a); }; };
      wrap('activeTexture', a => { unit = a[0]; }); wrap('bindTexture', a => { bound[`${unit}:${a[0]}`] = a[1]; }); wrap('bindBuffer', a => { buf[a[0]] = a[1]; }); wrap('bindRenderbuffer', a => { rb = a[1]; });
      const put = (target, w, h, b, levels) => { const t = bound[`${unit}:${target}`]; if (!t) return; const n = w * h * b * (levels > 1 ? 4 / 3 : 1); here.textures.set(t, { n, w, h, b }); };
      wrap('texImage2D', a => { if (a[1]) return; if (a.length === 6) { const s = a[5]; put(a[0], s.naturalWidth || s.videoWidth || s.width, s.naturalHeight || s.videoHeight || s.height, bytes(a[2], a[4])); } else put(a[0], a[3], a[4], bytes(a[2], a[7])); });
      wrap('texStorage2D', a => put(a[0], a[3], a[4], bytes(a[2]), a[1])); wrap('generateMipmap', a => { const t = here.textures.get(bound[`${unit}:${a[0]}`]); if (t && !t.mips) { t.mips = true; t.n *= 4 / 3; } }); wrap('deleteTexture', a => here.textures.delete(a[0]));
      wrap('bufferData', a => { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength || 0; if (buf[a[0]]) here.buffers.set(buf[a[0]], n); }); wrap('deleteBuffer', a => here.buffers.delete(a[0]));
      wrap('renderbufferStorage', a => { if (rb) here.render.set(rb, a[2] * a[3] * 4); }); wrap('renderbufferStorageMultisample', a => { if (rb) here.render.set(rb, a[1] * a[3] * a[4] * 4); }); wrap('deleteRenderbuffer', a => here.render.delete(a[0]));
      return gl;
    };
    window.gpuNow = () => { const parts = []; let total = 0; for (const { gl, canvas, options, textures, buffers, render } of all.values()) { const lost = gl.isContextLost(), sum = m => [...m.values()].reduce((s, v) => s + (v.n ?? v), 0), at = gl.getContextAttributes?.() || {}, screen = lost ? 0 : canvas.width * canvas.height * 4 * (2 + (at.antialias ? 4 : 0) + (at.depth || at.stencil ? (at.antialias ? 4 : 1) : 0)), n = lost ? 0 : sum(textures) + sum(buffers) + sum(render) + screen; total += n;
      const big = [...textures.values()].sort((a, b) => b.n - a.n).slice(0, 3).map(t => `${t.w}x${t.h}`).join('+'); parts.push({ name: canvas.className || canvas.closest('[class]')?.className.split(' ')[0] || 'canvas', mb: Math.round(n / MB * 10) / 10, size: `${canvas.width}x${canvas.height}${at.antialias ? ' aa' : ''}${canvas.isConnected ? '' : ' (not in the page)'}`, big, textures: textures.size }); }
      const pictures = [...document.images].filter(one => one.complete && one.naturalWidth).reduce((s, one) => s + one.naturalWidth * one.naturalHeight * 4, 0) / MB; return { total: total / MB, parts, contexts: all.size, pictures }; };
  });
  await page.goto(`http://127.0.0.1:${port}/${query ? `?${query}` : ''}`, { waitUntil: 'load' }); await page.waitForTimeout(3500);
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight); let peak = { total: 0 }, at = 0; const course = [];
  for (let y = 0; y <= end + 1; y += height * .5) { await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), Math.min(y, end)); await page.waitForTimeout(750); const now = await page.evaluate(() => gpuNow()); course.push(Math.round(now.total)); if (now.total > peak.total) { peak = now; at = Math.round(Math.min(y, end)); } }
  await page.waitForTimeout(1500); const last = await page.evaluate(() => gpuNow()); if (last.total > peak.total) { peak = last; at = end; }
  lines.push(`${name}: at most ${Math.round(peak.total)} MB in ${peak.contexts} drawings (at y${at}), plus up to ${Math.round(peak.pictures)} MB of decoded pictures. On the way: ${course.join(' ')}${errors.length ? ` ERRORS ${errors.join(' / ')}` : ''}`); for (const p of peak.parts.sort((a, b) => b.mb - a.mb)) lines.push(`      ${String(p.mb).padStart(6)} MB  ${p.name}  ${p.size}, ${p.textures} textures, biggest ${p.big}`);
  await browser.close(); server.kill();
}
console.log(`::notice title=graphics memory in ${engine} ${size}@${scale}::${lines.join('%0A')}`);
