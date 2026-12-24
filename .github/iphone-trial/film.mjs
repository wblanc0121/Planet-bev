// When is the first planet really on the screen? Films the start on a slow phone line and compares every picture with the last one.
//   node film.mjs KBIT RTT CPU ROUNDS NAME=DIST...    (CERT=folder, ORDER=1: the server sends by the priority the browser asks for)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { chromium, devices } = require('@playwright/test');
const [kbit, rtt, cpu, rounds, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)], got = {};
const servers = sites.map((entry, i) => { const port = 5660 + 10 * Number(process.env.SLOT || 0) + i; return { name: entry.split('=')[0], port, server: spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, entry.split('=')[1], String(port), process.env.CERT], { stdio: 'ignore', env: { ...process.env, KBIT: kbit, RTT: rtt } }) }; }); await new Promise(done => setTimeout(done, 900));
// Turn by turn, so that a slow minute of this machine meets every version.
for (let k = 0; k < Number(rounds); k++) for (const { name, port } of servers) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' })).newPage(), cdp = await page.context().newCDPSession(page), film = []; let zero = 0, kb = 0;
  await cdp.send('Network.enable'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
  cdp.on('Network.requestWillBeSent', e => { zero ||= e.wallTime; }); cdp.on('Page.screencastFrame', e => { film.push([e.metadata.timestamp, e.data]); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); }); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 195, maxHeight: 332, everyNthFrame: 1 });
  await page.goto(`https://127.0.0.1:${port}/`, { waitUntil: 'commit' }); await page.waitForTimeout(6500); await cdp.send('Page.stopScreencast'); const still = await page.evaluate(() => new Promise(done => { const out = performance.getEntriesByType('resource').filter(one => /hero-mobile/.test(one.name)).map(one => Math.round(one.responseEnd)); done(out[0]); }));
  // The place of the planet, below the buttons. It moves a little all the time, so nearly the same is enough.
  const apart = await page.evaluate(async all => { const tiny = await Promise.all(all.map(async data => { const image = new Image(); image.src = `data:image/jpeg;base64,${data}`; await image.decode(); const pen = Object.assign(document.createElement('canvas'), { width: 20, height: 34 }).getContext('2d', { willReadFrequently: true }); pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, 20, 34); return [...pen.getImageData(0, 17, 20, 13).data]; })), last = tiny.at(-1), far = one => one.reduce((s, v, i) => s + Math.abs(v - last[i]), 0) / one.length; return tiny.map(far); }, film.map(([, data]) => data));
  // Without the planet the dark page is about 25 away from the end, with it below 9.
  let at = film.length; while (at > 0 && apart[at - 1] < 9) at--; const when = at >= film.length ? 9999 : Math.round((film[at][0] - zero) * 1000);
  if (process.env.SHOW && k === 0) { console.log(name, film.map(([t], i) => `${Math.round((t - zero) * 1000)}:${apart[i].toFixed(0)}`).join(' ')); const { writeFileSync } = await import('node:fs'); for (const [i, [t, data]] of film.entries()) if (i % Math.ceil(film.length / 14) === 0 || i === at) writeFileSync(`${process.env.SHOW}/${name}-${String(Math.round((t - zero) * 1000)).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64')); } (got[name] ||= []).push([when, still]); await browser.close();
}
for (const { server } of servers) server.kill();
console.log(`::notice title=the first planet on the screen at ${kbit} kbit${process.env.ORDER ? ', sent by priority' : ''}::${Object.entries(got).map(([name, all]) => `${name}: on the screen after ${median(all.map(one => one[0]))} ms (${all.map(one => one[0]).join(' ')}), its picture arrived after ${median(all.map(one => one[1]))} ms`).join('%0A')}`);
