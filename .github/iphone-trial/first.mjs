// The first view on a slow phone line, cold: when does the first planet stand, when does it live, what has it cost, does anything jump?
//   node first.mjs WIDTHxHEIGHT KBIT RTT CPU ROUNDS NAME=DIST...      Chrome only, because only there the line can be made slow exactly.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { chromium, devices } = require('@playwright/test');
const [size, kbit, rtt, cpu, rounds, ...sites] = process.argv.slice(2), [width, height] = size.split('x').map(Number), { defaultBrowserType, ...iPhone } = devices['iPhone 13'], lines = [], median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5590 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, dist, String(port), process.env.CERT], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const all = [];
  for (let k = 0; k < Number(rounds); k++) {
    const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await (await browser.newContext({ ignoreHTTPSErrors: true, ...(width < 700 ? iPhone : {}), deviceScaleFactor: 1, viewport: { width, height }, reducedMotion: 'no-preference' })).newPage(), cdp = await page.context().newCDPSession(page); let kb = 0; const at = [], began = Date.now();
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: Number(rtt), downloadThroughput: Number(kbit) * 128, uploadThroughput: 750 * 128 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
    cdp.on('Network.loadingFinished', e => { kb += e.encodedDataLength / 1024; at.push([Date.now() - began, kb]); });
    await page.addInitScript(() => { window.seen = { shift: 0 }; new PerformanceObserver(l => { for (const e of l.getEntries()) seen.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) seen.fcp ??= Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) seen.shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); let long = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) { long += e.duration - 50; seen.blocked = Math.round(long); } }).observe({ type: 'longtask', buffered: true });
      const look = () => { const v = document.querySelector('.hero-visual'), one = document.querySelector('.hero-art img'); if (one?.complete && one.naturalWidth) seen.planet ??= Math.round(performance.now()); if (v?.classList.contains('has-liquid')) { seen.moves ??= Math.round(performance.now()); } if (!seen.moves) requestAnimationFrame(look); }; requestAnimationFrame(look); });
    await page.goto(`https://127.0.0.1:${port}/`, { waitUntil: 'commit' }); const start = Date.now(); while (Date.now() - start < 11000) { await page.waitForTimeout(250); }
    const seen = await page.evaluate(() => seen), by = t => Math.round((at.filter(([when]) => when <= t).at(-1) || [0, 0])[1]); all.push({ ...seen, kbPlanet: by(seen.lcp || 0), kb11: Math.round(kb) }); await browser.close();
  }
  const m = key => median(all.map(one => one[key] ?? 99999)); lines.push(`${name}: first picture ${m('fcp')} ms, biggest ${m('lcp')} ms, planet there ${m('planet')} ms, planet moves ${m('moves')} ms, held up ${m('blocked')} ms, shift ${all.map(one => one.shift.toFixed(3)).join('/')}, ${m('kbPlanet')} KB until the biggest picture, ${m('kb11')} KB after 11 s`); server.kill();
}
console.log(`::notice title=first view ${size} at ${kbit} kbit::${lines.join('%0A')}`);
