// Why does the drawn planet differ from its still picture in WebKit? Measures one thing at a time and prints the numbers.
//   node planets.mjs DIST [webkit|chromium]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);   // run it from tests/, where Playwright is installed
const { webkit, chromium } = require('@playwright/test');
const [dist, engine = 'webkit'] = process.argv.slice(2), port = 5201;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 800));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const picture = page => page.screenshot({ animations: 'disabled' });
const plain = ['gl_FragColor = vec4(color, 1.);', 'gl_FragColor = vec4(texture2D(uBefore, uv).rgb, 1.);'];
const variants = {
  'as it is': [],
  'picture only, no effects': [plain],
  'picture only, no color conversion': [plain, ['gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);', 'gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);']],
  'picture only, RGBA': [plain, ['gl.RGB, gl.RGB, gl.UNSIGNED_BYTE', 'gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE']],
  'one flat color': [['gl_FragColor = vec4(color, 1.);', 'gl_FragColor = vec4(200./255., 120./255., 60./255., 1.);']],
};
// The test's own number, then: how much brighter or darker in red, green, blue, where the still picture is bright, and the best shift in pixels.
const compare = (page, drawn, still) => page.evaluate(async sources => {
  const at = async (source, width, height) => {
    const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
    const pen = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
    pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, width, height);
    return pen.getImageData(0, 0, width, height).data;
  };
  const [a, b] = await Promise.all(sources.map(source => at(source, 40, 30)));
  const test = a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / 3600;
  const [A, B] = await Promise.all(sources.map(source => at(source, 400, 300)));
  const signed = [0, 0, 0], bright = [0, 0, 0], base = [0, 0, 0]; let count = 0;
  for (let i = 0; i < A.length; i += 4) {
    const lit = B[i] + B[i + 1] + B[i + 2] > 240; count += lit;
    for (let c = 0; c < 3; c++) { signed[c] += (A[i + c] - B[i + c]) / 120000; if (lit) { bright[c] += A[i + c]; base[c] += B[i + c]; } }
  }
  const off = (dx, dy) => { let sum = 0, n = 0; for (let y = 60; y < 240; y += 2) for (let x = 180; x < 380; x += 2) { sum += Math.abs(A[(y * 400 + x) * 4] - B[((y + dy) * 400 + x + dx) * 4]); n++; } return sum / n; };
  let best = [0, 0, off(0, 0)]; const here = best[2];
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const v = off(dx, dy); if (v < best[2]) best = [dx, dy, v]; }
  const round = n => Math.round(n * 100) / 100;
  return `test ${round(test)} | drawn minus still, whole picture ${signed.map(round)} | bright part (${Math.round(count / 1200)}%) still ${base.map(v => Math.round(v / count))} drawn ${bright.map(v => Math.round(v / count))} | best shift ${best[0]},${best[1]} brings red ${round(here)} to ${round(best[2])}`;
}, [drawn, still].map(shot => shot.toString('base64')));
const small = (page, shot, width = 240) => page.evaluate(async ([source, width]) => {
  const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * image.height / image.width) });
  const pen = canvas.getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .72).split(',')[1];
}, [shot.toString('base64'), width]);
const lines = [], pictures = [];
try {
  for (const [name, changes] of Object.entries(variants)) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'no-preference' });
    if (changes.length) await page.route('**/liquid.js', async route => {
      let body = await (await route.fetch()).text();
      for (const [old, next] of changes) { if (!body.includes(old)) throw new Error(`not found: ${old}`); body = body.replace(old, next); }
      await route.fulfill({ contentType: 'text/javascript', body });
    });
    await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000); await page.goto(`http://127.0.0.1:${port}/`);
    let ticks = 0;
    for (; ticks < 80 && !(await page.locator('.hero-visual.has-liquid').count()); ticks++) { await page.clock.fastForward(200); await page.waitForTimeout(100); }
    for (let step = 0; step < 5; step++) { await page.clock.fastForward(200); await page.waitForTimeout(30); }
    const drawn = await picture(page);
    const about = await page.evaluate(() => { const c = document.querySelector('.hero-liquid'), i = document.querySelector('.hero-visual img'), r = i.getBoundingClientRect(), k = c.getBoundingClientRect(), s = getComputedStyle(i); return `canvas ${c.width}x${c.height} at ${[k.x, k.y, k.width, k.height].map(Math.round)}, still ${i.currentSrc.split('/').pop()} ${i.naturalWidth}x${i.naturalHeight} at ${[r.x, r.y, r.width, r.height].map(Math.round)} ${s.objectFit} ${s.objectPosition}, dpr ${devicePixelRatio}, class "${document.querySelector('.hero-visual').className}"`; });
    const style = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' });
    const still = await picture(page); await style.evaluate(tag => tag.remove());
    if (name === 'one flat color') {
      await page.addStyleTag({ content: '.hero-visual::after { display: none !important } .hero-visual { filter: none !important } .site-header, .hero-layout { visibility: hidden !important }' });
      const flat = await picture(page);
      lines.push(`one flat color: asked for 200,120,60, the screen shows ${await page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const pen = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d'); pen.drawImage(image, 0, 0); return [[400, 300], [600, 250], [700, 400]].map(([x, y]) => [...pen.getImageData(x, y, 1, 1).data].slice(0, 3).join()).join(' and '); }, flat.toString('base64'))}`);
    } else lines.push(`${name}: ${await compare(page, drawn, still)}`);
    if (name === 'as it is') { lines.push(`setup: ${about}, ${ticks} ticks`); pictures.push(['drawn', await small(page, drawn)], ['still', await small(page, still)]); }
    if (name === 'picture only, no effects') {
      pictures.push(['plain', await small(page, drawn)]);
      // The same picture through both ways of decoding: into a drawing (2D) and into a texture (WebGL).
      lines.push(`decoding: ${await page.evaluate(async () => {
        const image = document.querySelector('.hero-visual img'), w = image.naturalWidth, h = image.naturalHeight, make = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
        const pen = make().getContext('2d'); pen.drawImage(image, 0, 0); const flat = pen.getImageData(0, 0, w, h).data;
        const read = none => { const gl = make().getContext('webgl'), texture = gl.createTexture(), frame = gl.createFramebuffer(), out = new Uint8Array(w * h * 4);
          if (none) gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
          const sum = [0, 0, 0]; let most = 0; for (let i = 0; i < out.length; i += 4) for (let c = 0; c < 3; c++) { const d = out[i + c] - flat[i + c]; sum[c] += d; most = Math.max(most, Math.abs(d)); }
          return `texture minus 2D ${sum.map(v => (v / (w * h)).toFixed(2))}, at most ${most}`; };
        return `${read(false)}; without conversion ${read(true)}`;
      })}`);
    }
    await page.close();
  }
} finally { await browser.close(); server.kill(); }
console.log(`::notice title=planets in ${engine}::${lines.join('%0A')}`);
for (const [name, data] of pictures) console.log(`::notice title=picture ${name}::${data}`);
