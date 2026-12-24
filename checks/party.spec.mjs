// The party planner: the sums, the list on screen, and what gets sent to the shop.
import { test as plain } from '@playwright/test';
import { test, expect, opened, webkit, allowClipboard, expectCopied } from './shared.mjs';

const plan = (page, input) => page.evaluate(async values => (await import('/party/plan.js')).plan(values), input);

test('the amounts follow the rules printed on the page', async ({ page }) => {
  await page.goto('/party/');
  // 40 guests for 4 hours: 2 drinks in the first hour, then 1 an hour, is 200 drinks.
  expect(await plan(page, { guests: 40, hours: 4, crowd: 'steady', mix: 'balanced' }))
    .toEqual({ drinks: 200, beer: { count: 100, cases: 4, sixPacks: 1 }, wine: 10, spirits: 4, ice: 40, mixers: 8 });
  expect(await plan(page, { guests: 10, hours: 2, crowd: 'easy', mix: 'wine' }))
    .toEqual({ drinks: 15, beer: { count: 3, cases: 0, sixPacks: 1 }, wine: 2, spirits: 1, ice: 10, mixers: 1 });
  expect(await plan(page, { guests: 100, hours: 5, crowd: 'lively', mix: 'cocktails' }))
    .toEqual({ drinks: 800, beer: { count: 160, cases: 7, sixPacks: 0 }, wine: 32, spirits: 30, ice: 100, mixers: 71 });
  for (const bad of [{ guests: 0, hours: 3 }, { guests: 1001, hours: 3 }, { guests: 2.5, hours: 3 }, { guests: 20, hours: 0 }, { guests: 20, hours: 9 }, { guests: '', hours: 3 }]) {
    expect(await plan(page, bad), JSON.stringify(bad)).toBeNull();
  }
  // The rules, the limits and the split are printed too, so the page and the sums cannot drift apart.
  const { crowds, mixes, sizes } = await page.evaluate(async () => { const { crowds, mixes, sizes } = await import('/party/plan.js'); return { crowds, mixes, sizes }; });
  const half = n => n % 1 === .5 ? `${Math.floor(n) || ''}½` : String(n);
  const rules = await page.locator('.how').textContent();
  for (const rule of [
    `easygoing is ${half(crowds.easy.first)} in the first hour and ${half(crowds.easy.after)} in each hour after.`,
    `Steady is ${half(crowds.steady.first)}, then ${half(crowds.steady.after)}.`,
    `Lively is ${half(crowds.lively.first)}, then ${half(crowds.lively.after)}.`,
    `about ${sizes.glassesPerBottle} glasses of wine or ${sizes.mixedPerBottle} mixed drinks`,
    `cases of ${sizes.perCase}, plus six-packs when ${sizes.sixPacksUpTo} or fewer are left over`,
    `Allow ${sizes.icePerGuest} lb of ice per guest who drinks and about ${sizes.mixerOz} oz of mixer per mixed drink`,
  ]) expect(rules).toContain(rule);
  for (const [name, other] of [['guests', { hours: 1 }], ['hours', { guests: 1 }]]) {
    const [min, max] = await page.locator(`[name=${name}]`).evaluate(field => [Number(field.min), Number(field.max)]);
    await page.locator(`[name=${name}]`).fill('0');   // the message names the limits too
    await expect(page.getByRole('status')).toContainText(`${min} to ${max} ${name}`);
    for (const [value, fits] of [[min - 1, false], [min, true], [max, true], [max + 1, false]]) {
      expect(Boolean(await plan(page, { ...other, [name]: value })), `${value} ${name}`).toBe(fits);
    }
  }
  const printed = await page.locator('[data-split]').textContent();
  for (const [name, { beer, wine, spirits }] of Object.entries(mixes)) {
    const choice = await page.locator(`.chips label:has([value=${name}])`).textContent();
    expect(beer + wine + spirits, name).toBeCloseTo(1);
    const [b, w, s] = [beer, wine, spirits].map(part => Math.round(part * 100));
    expect(printed, name).toContain(`${choice}: ${b} beer, ${w} wine, ${s} spirits`);
  }
});

test('the list updates as the party changes', async ({ page }) => {
  await page.goto('/party/');
  const list = page.locator('[data-list]');
  await expect(list).toContainText('cases of beer');
  await expect(page.locator('[data-fallback]')).toHaveCount(0);
  await page.getByLabel('Guests who drink').fill('40');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('4');
  await expect(list).toContainText('4 cases of beer (24 cans or bottles each)');
  await expect(list).toContainText('1 six-pack of beer');
  await expect(list).toContainText('10 bottles of wine');
  await expect(list).toContainText('4 bottles of spirits');
  await page.getByRole('radio', { name: 'Wine night' }).check();
  await expect(list).toContainText('26 bottles of wine');
  await page.getByLabel('Guests who drink').fill('');
  await expect(page.getByRole('status')).toContainText('Enter 1 to 1000 guests and 1 to 8 hours, in whole numbers');
  await expect(page.getByRole('link', { name: 'Email this list' })).toBeHidden();
  await expect(page.getByText('your list is copied for you')).toBeHidden();
});

test('a tiny party is not told to buy one of everything', async ({ page }) => {
  await page.goto('/party/');
  await page.getByLabel('Guests who drink').fill('2');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('1');
  await page.getByRole('spinbutton', { name: 'Hours' }).press('Tab');
  await expect(page.locator('[data-also]')).toContainText('any one of these is plenty');
  await expect(page.locator('[aria-live=polite]')).toContainText('Any one of these is plenty.');
  expect(new URL(await page.locator('[data-email]').getAttribute('href')).searchParams.get('body')).toContain('Any one of these is plenty.');
  await page.getByLabel('Guests who drink').fill('3');   // 6 drinks: more than a bottle of wine
  await expect(page.locator('[data-also]')).not.toContainText('any one of these');
  await expect(page.locator('[data-also]')).toContainText('An estimate');
});

test('after Back, the list matches the answers', async ({ page }) => {
  await page.goto('/party/?pickup=hiller');
  await page.getByLabel('Guests who drink').fill('100');
  await page.getByLabel('Preferred pickup').selectOption('walton-4290');
  await page.getByRole('link', { name: 'Privacy' }).click();
  await page.waitForURL('**/privacy/');
  await page.goBack();
  await expect(page.getByLabel('Guests who drink')).toHaveValue('100');
  await expect(page.locator('[data-heading]')).toHaveText('For 100 guests, 4 hours');
  expect(await page.locator('[data-email]').getAttribute('href')).toContain('4290%20W%20Walton');
});

// Found by the WebKit run: Safari puts earlier answers back into the form before the page's script runs, Chrome after it.
// The first test copies Safari's order, so Chrome guards it too.
test('a store from a link never replaces answers the browser brought back', async ({ page }) => {
  await page.addInitScript(() => new MutationObserver((changes, watcher) => {
    const pickup = document.querySelector('select[name=pickup]');
    if (pickup?.options.length !== 4) return;
    pickup.value = 'walton-4290';
    watcher.disconnect();
  }).observe(document, { childList: true, subtree: true }));
  await page.goto('/party/?pickup=hiller');
  await expect(page.getByLabel('Preferred pickup')).toHaveValue('walton-4290');
  expect(await page.locator('[data-email]').getAttribute('href')).toContain('4290%20W%20Walton');
});

test('after Back, "Any location" stays if that was the answer', async ({ page }) => {
  await page.addInitScript(() => { performance.getEntriesByType = () => [{ type: 'back_forward' }]; });
  await page.goto('/party/?pickup=hiller');
  await expect(page.getByLabel('Preferred pickup')).toHaveValue('any');
});

test('screen readers and high-contrast screens get the choices too', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/party/');
  const [chosen, other] = await page.evaluate(() => [':checked', ':not(:checked)'].map(state => getComputedStyle(document.querySelector(`.chips input${state} + span`)).color));
  expect(chosen).not.toBe(other);
  const spoken = page.locator('[aria-live=polite]');
  await expect(spoken).toBeEmpty();
  await page.getByRole('radio', { name: 'Wine night' }).check();
  await expect(spoken).toContainText('For 30 guests, 4 hours: 1 case of beer (24 cans or bottles), 1 six-pack of beer');
});

test('the list reaches the shop by email or Messenger', async ({ page, context }) => {
  await allowClipboard(context);
  await page.goto('/party/');
  await page.getByLabel('Guests who drink').fill('40');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('4');
  await page.getByLabel('Preferred pickup').selectOption('walton-4290');
  await page.getByLabel('Brands, styles or date').fill('Friday. Bourbon if you have it.');
  await page.getByRole('link', { name: 'Email this list' }).click();
  const mail = new URL(await opened(page));
  expect(mail.protocol + mail.pathname).toBe('mailto:planetbeverage@yahoo.com');
  expect(mail.searchParams.get('subject')).toContain('Party order');
  const body = mail.searchParams.get('body');
  for (const part of ['4290 W Walton Blvd', '40 guests', '4 hours', '4 cases of beer', '1 six-pack of beer', '10 bottles of wine', '4 bottles of spirits', 'Friday. Bourbon', 'price']) {
    expect(body).toContain(part);
  }
  await page.getByRole('link', { name: 'Use Messenger' }).click();
  expect(await opened(page)).toBe('https://m.me/planetbeveragewb');
  await expect(page.getByRole('status')).toContainText('Copied');
  await expectCopied(page, '4 cases of beer');
  await page.getByRole('link', { name: 'Email this list' }).click();
  await expect(page.getByRole('status')).toBeEmpty();   // no longer says to paste it into Messenger
});

test('each store page opens the planner with its own store chosen', async ({ page }) => {
  for (const [slug, value] of [['hiller-road', 'hiller'], ['walton-4289', 'walton-4289'], ['walton-4290', 'walton-4290']]) {
    await page.goto(`/stores/${slug}/`);
    await page.getByRole('link', { name: 'Planning a party?' }).click();
    await expect(page.getByLabel('Preferred pickup')).toHaveValue(value);
  }
});

test('the list can be copied, and shows itself when the phone refuses to copy', async ({ page, context }) => {
  await allowClipboard(context);
  await page.goto('/party/');
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('status')).toHaveText('Copied.');
  await expectCopied(page, 'Preferred pickup');
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('refused')); document.execCommand = () => false; });
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByLabel('Your list')).toBeVisible();
  await expect(page.getByLabel('Your list')).toHaveValue(/Preferred pickup/);
  await expect(page.getByRole('status')).toHaveText('Select and copy the list below.');   // and no longer "Copied."
});

// Browsers inside other apps: some lack the newer clipboard, some refuse it. The older way has to step in, inside the tap.
const keep = () => { window.realClipboard = navigator.clipboard; };
for (const [name, button, breakIt] of [
  ['is missing', 'Use Messenger', () => { Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }); }],
  ['only refuses once Messenger has opened, as in Android apps', 'Use Messenger', () => { delete Navigator.prototype.permissions; navigator.clipboard.writeText = () => new Promise(() => {}); }],
  ['refuses at once', 'Copy', () => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('refused', 'NotAllowedError')); }],
]) {
  test(`"${button}" still copies the list when the newer clipboard ${name}`, async ({ page, context }) => {
    await allowClipboard(context);
    await page.addInitScript(keep);
    await page.addInitScript(breakIt);
    await page.goto('/party/');
    await page.getByRole('link', { name: button }).or(page.getByRole('button', { name: button })).click();
    await expect(page.getByRole('status')).toContainText('Copied.');
    await expect(page.getByLabel('Your list')).toBeHidden();
    expect(await page.evaluate(() => Clipboard.prototype.readText.call(window.realClipboard))).toContain('3 cases of beer');
  });
}

test('the tickets have the colour of their paper before its picture is there', async ({ page }) => {
  await page.route('**/voyage-paper.webp', () => {});
  for (const [address, sheet, part] of [['/party/', '.party .ticket'], ['/', '.order-form', '::before']]) {
    await page.goto(address, { waitUntil: 'commit' });
    await expect.poll(() => page.locator(sheet).first().evaluate((ticket, part) => getComputedStyle(ticket, part).backgroundColor, part), address).toBe('rgb(245, 237, 219)');
  }
});

test('a very long note is still sent in full', async ({ page }) => {
  await page.goto('/party/');
  await page.getByLabel('Brands, styles or date').fill('Please '.repeat(80));
  const mail = await page.getByRole('link', { name: 'Email this list' }).getAttribute('href');
  expect(mail.length).toBeLessThan(2000);
  expect(new URL(mail).searchParams.get('body')).toContain('Please '.repeat(80).trim());
});

test('a note too long for a mail link is copied for the customer', async ({ page, context }) => {
  await allowClipboard(context);
  await page.goto('/party/');
  if (webkit) await page.getByLabel('Brands, styles or date').fill('é'.repeat(700));
  else {
    await page.evaluate(() => navigator.clipboard.writeText('é'.repeat(700)));
    await page.getByLabel('Brands, styles or date').press('ControlOrMeta+V');   // a real paste, which a length limit would cut
  }
  await page.getByRole('link', { name: 'Email this list' }).click();
  const mail = await opened(page);
  expect(mail).toMatch(/^mailto:planetbeverage@yahoo\.com\?subject=/);
  expect(mail.length).toBeLessThan(2000);
  await expect(page.getByRole('status')).toContainText('This list is long, so we copied it');
  await expectCopied(page, `Notes: ${'é'.repeat(700)}`);
});

plain('if the planner script does not arrive, the shop can still be reached', async ({ page }) => {
  await page.route('**/party/party.js', route => route.abort());
  await page.goto('/party/');
  await expect(page.getByRole('link', { name: 'Email the shop' })).toBeVisible({ timeout: 8000 });
});

plain('a browser that cannot build the list keeps the links to the shop', async ({ page }) => {
  await page.addInitScript(() => { delete Element.prototype.replaceChildren; });
  await page.goto('/party/');
  await expect(page.getByRole('link', { name: 'Email the shop' })).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole('link', { name: 'Email this list' })).toBeHidden();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the shop can still be reached', async ({ page }) => {
    await page.goto('/party/');
    await expect(page.getByRole('link', { name: 'Email the shop' })).toHaveAttribute('href', /^mailto:planetbeverage@yahoo\.com\?/);
  });
});
