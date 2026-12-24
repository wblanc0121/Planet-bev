// The privacy page promises that the site keeps one setting and a request that is not finished yet, and sends nothing.
// These fail if a later change breaks that.
// If the site ever has to do more, the privacy page changes first, and the owner approves its words.
import fs from 'node:fs';
import { test, expect, opened, pages, read, site, allowClipboard } from './shared.mjs';

// Everything a browser can keep for a site.
const kept = page => page.evaluate(async () => ({
  settings: { ...localStorage }, forThisVisit: { ...sessionStorage }, cookies: document.cookie,
  databases: (await indexedDB.databases()).map(db => db.name), caches: await globalThis.caches?.keys() ?? [],
  workers: (await navigator.serviceWorker?.getRegistrations() ?? []).length,
}));
const nothing = { settings: {}, forThisVisit: {}, cookies: '', databases: [], caches: [], workers: 0 };

test('opening the pages keeps nothing, and no script keeps more than the privacy page names', async ({ page }) => {
  for (const address of [...pages, '/404']) {
    await page.goto(address);
    expect(await kept(page), `${address} keeps something`).toEqual(nothing);
  }
  for (const name of fs.readdirSync(site, { recursive: true }).filter(name => /\.m?js$/.test(name))) {
    const code = read(name);
    // sendBeacon and keepalive can send while a page closes, and no test sees that.
    const uses = [...code.matchAll(/sessionStorage|indexedDB|document\.cookie|cookieStore|\bcaches\.(open|keys|match)|serviceWorker\.register|sendBeacon|keepalive|localStorage/g)].map(use => code.slice(use.index, use.index + 50).split('\n')[0]);
    const named = /^(localStorage\.(get|set|remove)Item\('planet-motion'|sessionStorage\.(get|set|remove)Item\('planet-order')/;
    expect(uses.filter(use => !named.test(use)), `${name} keeps or sends something the privacy page does not name`).toEqual([]);
  }
});

test('what a customer types in the planner reaches nobody until they send it', async ({ page, context }) => {
  const typed = 'Zebra7731', sent = [];
  context.on('request', request => sent.push(`${request.url()} ${Object.values(request.headers()).join(' ')} ${request.postData() ?? ''}`));
  await allowClipboard(context);
  await page.goto('/party/?pickup=hiller');
  await page.getByLabel('Brands, styles or date').fill(`${typed} bourbon`);
  await page.getByRole('spinbutton', { name: 'Hours' }).press('Enter');
  await page.getByRole('link', { name: 'Email this list' }).click();
  expect(new URL(await opened(page)).searchParams.get('body')).toContain(typed);
  await page.getByRole('link', { name: 'Use Messenger' }).click();
  expect(await opened(page)).toBe('https://m.me/planetbeveragewb');
  await page.getByRole('button', { name: 'Copy' }).click();
  expect(page.url(), 'in the address').not.toContain(typed);
  expect(await kept(page), 'in the browser').toEqual(nothing);
  await page.getByRole('link', { name: 'Privacy' }).click();
  await page.waitForURL('**/privacy/');
  expect(sent.length).toBeGreaterThan(3);
  expect(sent.filter(text => text.includes(typed)), 'sent over the network').toEqual([]);
});

test('what a customer types in the home page\'s order form reaches nobody until they send it', async ({ page, context }) => {
  const typed = 'Zebra7731', sent = [];
  context.on('request', request => sent.push(`${request.url()} ${Object.values(request.headers()).join(' ')} ${request.postData() ?? ''}`));
  await page.goto('/');
  const form = page.locator('[data-order-form]');
  await form.locator('[name=pickup]').selectOption('hiller');
  await page.goto('/privacy/');
  expect(await kept(page), 'nothing is written yet').toEqual(nothing);
  await page.goto('/');
  await form.locator('[name=item]').first().fill(`${typed} bourbon`);
  await page.goto('/privacy/');
  expect(await kept(page), 'a started request stays in this tab').toEqual({ ...nothing, forThisVisit: { 'planet-order': expect.stringContaining(typed) } });
  await page.goto('/');
  await form.getByRole('button', { name: 'Email request' }).click();
  expect(await opened(page)).toContain(typed);
  expect(page.url(), 'in the address').not.toContain(typed);
  await page.goto('/privacy/');
  expect(await kept(page), 'handed over, so nothing stays').toEqual(nothing);
  expect(sent.length).toBeGreaterThan(3);
  expect(sent.filter(text => text.includes(typed)), 'sent over the network').toEqual([]);
});
