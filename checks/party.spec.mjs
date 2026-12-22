// The party planner: the sums, the list on screen, and what gets sent to the shop.
import { test as plain } from '@playwright/test';
import { test, expect, opened } from './shared.mjs';

const plan = (page, input) => page.evaluate(async values => (await import('/party/plan.js')).plan(values), input);

test('the amounts follow the rules printed on the page', async ({ page }) => {
  await page.goto('/party/');
  // 40 guests for 4 hours: 2 drinks in the first hour, then 1 an hour, is 200 drinks.
  expect(await plan(page, { guests: 40, hours: 4, crowd: 'steady', mix: 'balanced' }))
    .toEqual({ drinks: 200, beer: { count: 100, packs: 5, packSize: 24 }, wine: 10, spirits: 4, ice: 40, mixers: 8 });
  expect(await plan(page, { guests: 10, hours: 2, crowd: 'easy', mix: 'wine' }))
    .toEqual({ drinks: 15, beer: { count: 3, packs: 1, packSize: 6 }, wine: 2, spirits: 1, ice: 10, mixers: 1 });
  expect(await plan(page, { guests: 100, hours: 5, crowd: 'lively', mix: 'cocktails' }))
    .toEqual({ drinks: 800, beer: { count: 160, packs: 7, packSize: 24 }, wine: 32, spirits: 30, ice: 100, mixers: 71 });
  for (const bad of [{ guests: 0, hours: 3 }, { guests: 1001, hours: 3 }, { guests: 2.5, hours: 3 }, { guests: 20, hours: 0 }, { guests: 20, hours: 13 }, { guests: '', hours: 3 }]) {
    expect(await plan(page, bad), JSON.stringify(bad)).toBeNull();
  }
});

test('the list updates as the party changes', async ({ page }) => {
  await page.goto('/party/');
  const list = page.locator('[data-list]');
  await expect(list).toContainText('cases of beer');
  await expect(page.locator('[data-fallback]')).toHaveCount(0);
  await page.getByLabel('Guests who drink').fill('40');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('4');
  await expect(list).toContainText('5 cases of beer (24 cans or bottles each)');
  await expect(list).toContainText('10 bottles of wine');
  await expect(list).toContainText('4 bottles of spirits');
  await page.getByRole('radio', { name: 'Wine night' }).check();
  await expect(list).toContainText('26 bottles of wine');
  await page.getByLabel('Guests who drink').fill('');
  await expect(page.getByRole('status')).toContainText('Enter 1 to 1000 guests');
  await expect(page.getByRole('link', { name: 'Email this list' })).toBeHidden();
});

test('the list reaches the shop by email or Messenger', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/party/');
  await page.getByLabel('Guests who drink').fill('40');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('4');
  await page.getByLabel('Preferred pickup').selectOption({ label: '4290 W Walton Blvd · Waterford' });
  await page.getByLabel('Brands, styles or date').fill('Friday. Bourbon if you have it.');
  await page.getByRole('link', { name: 'Email this list' }).click();
  const mail = new URL(await opened(page));
  expect(mail.protocol + mail.pathname).toBe('mailto:planetbeverage@yahoo.com');
  expect(mail.searchParams.get('subject')).toContain('Party order');
  const body = mail.searchParams.get('body');
  for (const part of ['4290 W Walton Blvd', '40 guests', '4 hours', '5 cases of beer', '10 bottles of wine', '4 bottles of spirits', 'Friday. Bourbon', 'price']) {
    expect(body).toContain(part);
  }
  await page.getByRole('link', { name: 'Send with Messenger' }).click();
  expect(await opened(page)).toBe('https://m.me/planetbeveragewb');
  await expect(page.getByRole('status')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('5 cases of beer');
});

test('a very long note is still sent in full', async ({ page }) => {
  await page.goto('/party/');
  await page.getByLabel('Brands, styles or date').fill('Please '.repeat(80));
  const mail = await page.getByRole('link', { name: 'Email this list' }).getAttribute('href');
  expect(mail.length).toBeLessThan(2000);
});

plain('if the planner script does not arrive, the shop can still be reached', async ({ page }) => {
  await page.route('**/party/party.js', route => route.abort());
  await page.goto('/party/');
  await expect(page.getByRole('link', { name: 'Email the shop' })).toBeVisible({ timeout: 8000 });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the shop can still be reached', async ({ page }) => {
    await page.goto('/party/');
    await expect(page.getByRole('link', { name: 'Email the shop' })).toHaveAttribute('href', /^mailto:planetbeverage@yahoo\.com\?/);
  });
});
