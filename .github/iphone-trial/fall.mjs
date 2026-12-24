// What travels before the first planet stands, on a slow phone line?     node fall.mjs KBIT RTT CPU UNTIL_MS NAME=DIST...    (CERT=folder)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(`${process.cwd()}/`);
const { chromium, devices } = require('@playwright/test');
const [kbit, rtt, cpu, until, ...sites] = process.argv.slice(2), { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
for (const [i, entry] of sites.entries()) {
  const [name, dist] = entry.split('='), port = 5630 + 10 * Number(process.env.SLOT || 0) + i, server = spawn('node', [new URL('./serve.mjs', import.meta.url).pathname, dist, String(port), process.env.CERT], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, ...iPhone, deviceScaleFactor: 1, viewport: { width: 390, height: 664 }, reducedMotion: 'no-preference' })).newPage(), cdp = await page.context().newCDPSession(page), all = new Map(); let zero = 0;
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: Number(rtt), downloadThroughput: Number(kbit) * 128, uploadThroughput: 750 * 128 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
  cdp.on('Network.requestWillBeSent', e => { zero ||= e.timestamp; all.set(e.requestId, { url: new URL(e.request.url).pathname.split('/').pop() || 'index', from: e.timestamp - zero, prio: e.request.initialPriority }); }); cdp.on('Network.dataReceived', e => { const one = all.get(e.requestId); if (one) { one.first ??= e.timestamp - zero; } }); cdp.on('Network.loadingFinished', e => { const one = all.get(e.requestId); if (one) { one.to = e.timestamp - zero; one.kb = e.encodedDataLength / 1024; } }); cdp.on('Network.resourceChangedPriority', e => { const one = all.get(e.requestId); if (one) one.prio += `>${e.newPriority}`; });
  await page.goto(`https://127.0.0.1:${port}/`, { waitUntil: 'commit' }); await page.waitForTimeout(Number(until)); const planet = [...all.values()].find(one => /hero-mobile/.test(one.url));
  console.log(`== ${name}: hero-mobile.webp asked at ${Math.round(planet.from * 1000)}, there at ${Math.round(planet.to * 1000)} ms`);
  for (const one of [...all.values()].sort((a, b) => a.from - b.from)) if (one.from < planet.to) console.log(`${String(Math.round(one.from * 1000)).padStart(5)} ${String(Math.round((one.first || 0) * 1000)).padStart(5)} ${String(Math.round((one.to || 0) * 1000)).padStart(5)} ${(one.kb || 0).toFixed(0).padStart(4)} KB ${one.prio.padEnd(16)} ${one.url}`);
  await browser.close(); server.kill();
}
