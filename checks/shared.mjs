import fs from 'node:fs';
import path from 'node:path';
import { test as base, expect } from '@playwright/test';

export { expect };

export const site = path.resolve(process.env.SITE_DIR || '../dist');
export const read = name => fs.readFileSync(path.join(site, name), 'utf8');

// Every index.html in the site is a public page: "stores/walton-4289/index.html" is /stores/walton-4289/.
export const pages = fs.readdirSync(site, { recursive: true })
  .map(name => `/${name.split(path.sep).join('/')}`)
  .filter(name => name.endsWith('/index.html'))
  .map(name => name.slice(0, -'index.html'.length))
  .sort();

// Fails a test on any script error, missing file, file from another site or blocked resource.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const problems = [];
    const origin = new URL(baseURL).origin;
    await page.exposeFunction('reportViolation', text => problems.push(`blocked by the security policy: ${text}`));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => window.reportViolation(`${event.violatedDirective} ${event.blockedURI}`));
      // Record links that would leave the site instead of opening them.
      window.opened = [];
      document.addEventListener('click', event => {
        const link = event.target.closest?.('a[href^="mailto:"], a[href^="tel:"], a[href*="m.me/"], a[href*="google.com/maps"], a[href*="facebook.com/"]');
        if (link) { window.opened.push(link.href); event.preventDefault(); }
      });
    });
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) problems.push(`loads from another site: ${request.url()}`);
    });
    page.on('pageerror', error => problems.push(`script error: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });
    page.on('response', response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
    await use(page);
    expect(problems).toEqual([]);
  },
});

// BROWSER=webkit runs the checks in the engine iPhones use. See playwright.config.mjs.
export const webkit = process.env.BROWSER === 'webkit';

// Both engines let a test read the clipboard back. Playwright's WebKit knows "clipboard-read" only:
// there a tap may write without asking, as on an iPhone.
export const allowClipboard = context => context.grantPermissions(webkit ? ['clipboard-read'] : ['clipboard-read', 'clipboard-write']);
export async function expectCopied(page, part) {
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(part);
}

export const opened = page => page.evaluate(() => window.opened.at(-1));
export const structuredData = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map(match => JSON.parse(match[1]));
