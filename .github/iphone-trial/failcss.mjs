// What the page does in Chrome when a style file really fails (connection cut, or 404).
import { createRequire } from 'node:module'; const { chromium, webkit } = createRequire(`${process.cwd()}/`)('@playwright/test');
import { spawn } from 'node:child_process';
const server = spawn('python3', ['-m', 'http.server', '6611', '--bind', '127.0.0.1', '--directory', process.argv[2]], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 700));
const engine = process.argv[3] || 'webkit', lines = [], browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
for (const [how, act] of [['connection cut', route => route.abort()], ['404', route => route.fulfill({ status: 404, body: '' })], ['late but fine', async route => { await new Promise(done => setTimeout(done, 1500)); await route.continue(); }]]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); await page.route('**/finale.css', act); const start = Date.now(); await page.goto('http://127.0.0.1:6611/', { waitUntil: 'commit' });
  await page.locator('[data-order-form]').waitFor({ state: 'visible', timeout: 20000 }).then(() => lines.push(`${how}: the order form is there after ${Date.now() - start} ms`), () => lines.push(`${how}: NO ORDER FORM`)); await page.close();
}
await browser.close(); server.kill(); console.log(`::notice title=a style file fails in ${engine}::${lines.join('%0A')}`);
