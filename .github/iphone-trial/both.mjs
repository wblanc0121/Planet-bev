// The same place on the page, reached from above and from below, slowly and in a fling: does the visitor see the same?
//   node both.mjs webkit|chromium DIST WIDTHxHEIGHT STEP
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { webkit, chromium, devices } = require('@playwright/test');
const [engine, dist, size, step] = process.argv.slice(2), [width, height] = size.split('x').map(Number), port = 5390, STEP = Number(step);
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dist], { stdio: 'ignore' });
await new Promise(done => setTimeout(done, 900));
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'], options = width < 700 ? { ...iPhone, deviceScaleFactor: 1 } : {}, errors = new Set();
const page = await (await browser.newContext({ ...options, viewport: { width, height }, reducedMotion: 'no-preference' })).newPage();
page.on('pageerror', error => errors.add(error.message.slice(0, 140)));
// What stands on the screen, as a tiny picture, and what the page says about itself.
const look = async () => {
  const shot = await page.screenshot();
  return { shot, ...await page.evaluate(async source => {
    const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode();
    const w = 20, h = 30, { width: W, height: H } = image, pen = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'); pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, W, H), tiny = new Float64Array(w * h * 3);
    for (let i = 0; i < W * H; i++) { const at = 3 * (Math.floor(Math.floor(i / W) * h / H) * w + Math.floor(i % W * w / W)); for (let c = 0; c < 3; c++) tiny[at + c] += data[i * 4 + c] * w * h / (W * H); }
    const part = [...document.querySelectorAll('section, .ride, footer')].filter(one => { const box = one.getBoundingClientRect(); return box.top < innerHeight * .5 && box.bottom > innerHeight * .5; }).map(one => one.id || one.className.split(' ')[0]).pop();
    const drink = document.querySelector('.cooler')?.dataset.drink, words = document.querySelector('.reel [aria-hidden=false]')?.textContent.trim().slice(0, 12), ride = document.querySelector('.ride-stage'), state = [words, `drink ${drink}`, document.querySelector('.cooler')?.classList.contains('has-bar') ? 'bar' : 'no bar', ride && ride.style.visibility !== 'hidden' ? 'ride shows' : 'ride hidden', ...[...document.querySelectorAll('.has-lights, .has-scene, .is-live, .has-ride')].map(one => [...one.classList].find(name => /^(has-|is-live)/.test(name)))].join(', ');
    return { tiny: [...tiny], part, state };
  }, shot.toString('base64')) };
};
const go = (y, takes = 260) => page.evaluate(([to, takes]) => new Promise(done => { const from = scrollY, start = performance.now(); (function move() { const t = Math.min(1, (performance.now() - start) / takes); scrollTo({ top: from + (to - from) * (1 - (1 - t) ** 3), behavior: 'instant' }); if (t < 1) requestAnimationFrame(move); else done(); })(); }), [y, takes]);
const apart = (a, b) => a.tiny.reduce((sum, value, i) => sum + Math.abs(value - b.tiny[i]), 0) / a.tiny.length, REST = 1250;
// The drinks on the shelves change by the clock: the first one stands for at least 1.65 s, and a change takes 1.5 s. So there the look comes later.
const rest = async () => { await page.waitForTimeout(REST); if (await page.evaluate(() => { const box = document.querySelector('.cooler')?.getBoundingClientRect(); return !!box && box.top < innerHeight * .8 && box.bottom > innerHeight * .2; })) await page.waitForTimeout(3400); };
const small = async shot => page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const canvas = Object.assign(document.createElement('canvas'), { width: 120, height: Math.round(120 * image.height / image.width) }); canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/jpeg', .5).split(',')[1]; }, shot.toString('base64'));
const lines = [], pictures = [];
try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' }); await page.waitForTimeout(3500);
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), places = []; for (let y = 0; y < end; y += STEP) places.push(y); places.push(end);
  // Once through first, so that every scene is there and only the direction can make a difference.
  for (const y of places) { await go(y, 120); await page.waitForTimeout(500); }
  const passes = { up1: {}, down1: {}, up2: {}, down2: {} };
  for (const [pass, seen] of Object.entries(passes)) for (const y of pass.startsWith('up') ? [...places].reverse() : places) { await go(y); await rest(); seen[y] = await look(); }
  const odd = [];
  for (const y of places) {
    const { up1, down1, up2, down2 } = Object.fromEntries(Object.entries(passes).map(([name, seen]) => [name, seen[y]])), gap = Math.min(apart(up1, down1), apart(up2, down2), apart(up1, down2), apart(up2, down1)), noise = Math.max(apart(up1, up2), apart(down1, down2)), states = up1.state !== down1.state && up2.state !== down2.state;
    if (gap > Math.max(5, noise * 1.3) || states) { odd.push(y); lines.push(`!! y${y} ${down1.part}: down and up differ by ${gap.toFixed(1)} (same direction ${noise.toFixed(1)})${states ? ` | down: ${down1.state} | up: ${up1.state}` : ''}`); if (gap > Math.max(5, noise * 1.3)) pictures.push([gap, y, down1.shot, up1.shot]); }
  }
  lines.unshift(`${size}, ${places.length} places every ${STEP}px, each twice from above and twice from below: ${places.length - odd.length} alike, ${odd.length} not`);
  // Flings from far away, and a turn halfway. After a rest it has to look as it did when somebody came slowly, from above or below.
  let flings = 0, wrong = 0; const sample = places.filter((_, i) => i % 2 === 1);
  for (const y of sample) for (const [how, path] of [['fling down', [[Math.max(0, y - 1800), 60], [y, 220]]], ['fling up', [[Math.min(end, y + 1800), 60], [y, 220]]], ['turned halfway', [[Math.max(0, y - 700), 60], [Math.min(end, y + 420), 260], [y, 200]]]]) {
    for (const [to, takes] of path) await go(to, takes);
    await rest(); await page.waitForTimeout(500); const now = await look(), known = Object.values(passes).map(seen => seen[y]), gap = Math.min(...known.map(one => apart(one, now))), noise = Math.max(apart(known[0], known[2]), apart(known[1], known[3])); flings++;
    if (gap > Math.max(6, noise * 1.6)) { wrong++; if (lines.length < 40) lines.push(`!! ${how} to y${y} ${now.part}: differs by ${gap.toFixed(1)} from every slow visit (noise ${noise.toFixed(1)}) | ${now.state}`); pictures.push([gap - 100, y, known[1].shot, now.shot]); }
  }
  lines.push(`${flings} flings and turns: ${flings - wrong} end as they should, ${wrong} not. Script errors: ${[...errors].join(' / ') || 'none'}`);
  for (const [, y, a, b] of pictures.sort((a, b) => b[0] - a[0]).slice(0, 2)) for (const [name, shot] of [['down', a], ['up', b]]) { const data = await small(shot); for (let at = 0; at < data.length; at += 4000) console.log(`::notice title=picture ${size} y${y} ${name} ${at / 4000}::${data.slice(at, at + 4000)}`); }
} finally { await browser.close(); server.kill(); }
const text = lines.join('%0A').replaceAll('\n', ' '); for (let at = 0; at < text.length; at += 3900) console.log(`::notice title=both directions in ${engine} ${at / 3900}::${text.slice(at, at + 3900)}`);
