// Uses the site the way a customer would. Motion is off here; motion.spec.mjs covers it.
import { test, expect, opened, form, items, sizes, fillOrder, expectOrderEmail } from './shop.mjs';

for (const [name, [width, height]] of Object.entries(sizes)) {
  test(`everything fits and shows on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
    const damaged = await page.evaluate(async () => (await Promise.all([...document.images].map(async image => {
      image.loading = 'eager';
      return await image.decode().then(() => '', () => image.getAttribute('src'));
    }))).filter(Boolean));
    expect(damaged).toEqual([]);
    const cutOff = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3, p, address, a, button, input, select, textarea')]
      .filter(element => element.checkVisibility() && !element.closest('.skip-link, [aria-hidden=true]'))
      .filter(element => {
        const box = element.getBoundingClientRect();
        return box.width && (box.left < -1 || box.right > innerWidth + 1);
      })
      .map(element => element.textContent.trim() || element.name));
    expect(cutOff).toEqual([]);
    // Playwright counts see-through things as visible, so look at the opacity too.
    const faded = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3, main p, main a, button, input, select, textarea')]
      .filter(element => {
        if (!element.checkVisibility()) return false;
        let opacity = 1;
        for (let node = element; node; node = node.parentElement) opacity *= getComputedStyle(node).opacity;
        return opacity < .6;
      })
      .map(element => element.textContent.trim() || element.name));
    expect(faded).toEqual([]);
    for (const id of ['hero-title', 'shelves-title', 'order-title', 'visit-title']) await expect(page.locator(`#${id}`)).toBeVisible();
  });
}

test('Find my pour suggests a drink and adds it to the request', async ({ page }) => {
  await page.goto('/');
  const guide = page.getByRole('dialog');
  const open = () => page.getByRole('button', { name: 'Find my pour' }).click();
  await open();
  const found = new Set(), pictures = {};
  for (const drink of ['Spirits', 'Craft beer', 'Wine']) {
    await guide.getByLabel('Drink').selectOption(drink);
    for (const index of [0, 1, 2]) {
      await guide.getByLabel('Flavor').selectOption({ index });
      const style = await guide.locator('.result h3').innerText();
      found.add(style);
      pictures[style] = await guide.locator('.pair-photo').evaluate(photo => getComputedStyle(photo).backgroundImage.match(/assets\/([\w-]+)/)[1]);
      expect((await guide.locator('.result p').innerText()).length).toBeGreaterThan(20);
    }
  }
  expect(found.size).toBe(9);
  // A clear gin is no whiskey, a stout is not golden and a white wine is not red. A shop that sells drinks must not mix them up.
  expect(pictures).toMatchObject({ 'London dry gin': 'gin', 'Oatmeal stout': 'stout', 'Sauvignon Blanc': 'white-wine' });
  for (const name of new Set(Object.values(pictures))) expect((await page.request.get(`/assets/${name}.webp`)).ok(), name).toBe(true);
  for (const close of [
    () => page.keyboard.press('Escape'),
    () => guide.getByRole('button', { name: 'Close pairing guide' }).click(),
    () => page.mouse.click(5, 5),
  ]) {
    await close();
    await expect(guide).toBeHidden();
    await open();
  }
  await guide.getByLabel('Drink').selectOption('Craft beer');
  await guide.getByLabel('Flavor').selectOption({ index: 1 });
  const suggestion = await guide.locator('.result h3').innerText();
  await guide.getByRole('link', { name: 'Add to pickup request' }).click();
  await expect(guide).toBeHidden();
  await expect(items(page)).toHaveValue(suggestion);
  await expect(form(page).getByLabel('Category')).toHaveValue('beer');
  await expect(form(page)).toBeInViewport();
});

test('both cooler picks can be requested', async ({ page }) => {
  await page.goto('/');
  const picks = page.locator('.feature-request');
  await expect(picks).toHaveCount(2);
  for (const pick of await picks.all()) {
    await pick.click();
    await expect(form(page)).toBeInViewport();
  }
  const requested = await items(page).evaluateAll(all => all.map(input => input.value));
  expect(requested).toHaveLength(2);
  const names = await page.locator('.feature-card h3').allInnerTexts();
  names.forEach((name, index) => expect(requested[index]).toContain(name));
  await expect(form(page).getByLabel('Category')).toHaveValue('cooler');
});

test('category and store links fill in the request', async ({ page }) => {
  await page.goto('/');
  for (const [name, value] of [['Craft Beer', 'beer'], ['Wine', 'wine'], ['Spirits', 'spirits']]) {
    await page.getByRole('navigation', { name: 'Request by drink category' }).getByRole('link', { name }).click();
    await expect(form(page).getByLabel('Category')).toHaveValue(value);
  }
  const stores = [['2065 Hiller Road', /2065 Hiller/], ['4289 W Walton Boulevard', /4289 W Walton/], ['4290 W Walton Boulevard', /4290 W Walton/]];
  for (const [name, choice] of stores) {
    const store = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await store.getByRole('link', { name: `Request pickup at ${name}` }).click();
    await expect(form(page).getByLabel('Preferred pickup').locator('option:checked')).toHaveText(choice);
    await expect(form(page)).toBeInViewport();
  }
});

test('an email request reaches the shop with everything in it', async ({ page }) => {
  await page.goto('/');
  await fillOrder(page);
  await form(page).getByRole('button', { name: 'Email request' }).click();
  await expectOrderEmail(page);
});

test('Messenger copies the request and opens the shop chat', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await items(page).fill('Oatmeal stout');
  await form(page).getByRole('button', { name: 'Use Messenger' }).click();
  await expect(form(page).getByRole('status')).toContainText('Request copied');
  expect(await opened(page)).toBe('https://m.me/planetbeveragewb');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('1 × Oatmeal stout');
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await form(page).getByRole('button', { name: 'Copy request' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('1 × Oatmeal stout');
});

test('the order form handles awkward input', async ({ page }) => {
  await page.goto('/');
  const send = form(page).getByRole('button', { name: 'Email request' });
  const summary = form(page).getByLabel('Your request');
  await items(page).fill('   ');
  await send.click();
  await expect(summary).toBeHidden();
  await items(page).fill('Bourbon');
  await send.click();
  await expect(summary).toBeVisible();
  await form(page).getByRole('button', { name: 'Add another item' }).click();
  await expect(summary).toBeHidden();
  await items(page).last().fill('Tonic');
  await form(page).getByRole('button', { name: 'Remove' }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(items(page)).toHaveValue('Bourbon');
  await items(page).fill('A very long request '.repeat(120));
  await send.click();
  await expect(form(page).getByRole('status')).toContainText('Copy your complete list');
  expect(await opened(page)).not.toContain('body=');
});

test('phone, address and directions are right for every store', async ({ page }) => {
  await page.goto('/');
  const phones = await page.locator('a[href^="tel:"]').evaluateAll(all => all.map(link => [link.getAttribute('href'), link.innerText.slice(-14)]));
  expect(phones.length).toBeGreaterThan(0);
  for (const phone of phones) expect(phone).toEqual(['tel:+12486813100', '(248) 681-3100']);
  for (const [name, address, query] of [
    ['2065 Hiller Road', 'West Bloomfield Township, MI 48324', '2065 Hiller Rd West Bloomfield MI 48324'],
    ['4289 W Walton Boulevard', 'Waterford, MI 48329', '4289 W Walton Blvd Waterford MI 48329'],
    ['4290 W Walton Boulevard', 'Waterford, MI 48329', '4290 W Walton Blvd Waterford MI 48329'],
  ]) {
    const store = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await expect(store.locator('address')).toHaveText(address);
    const link = new URL(await store.getByRole('link', { name: `Directions to ${name}` }).getAttribute('href'));
    expect(link.host + link.pathname).toBe('www.google.com/maps/search/');
    expect(link.searchParams.get('query')).toBe(query);
  }
});

test('the phone menu opens, closes and navigates', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const menu = page.getByRole('button', { name: /Menu|Close/ });
  await expect(nav).toBeHidden();
  await menu.click();
  await expect(nav).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();
  await menu.click();
  await nav.getByRole('link', { name: 'Custom Orders' }).click();
  await expect(nav).toBeHidden();
  await expect(page.locator('#custom-order h2')).toBeInViewport();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('customers can still reach the shop', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Email request' })).toHaveAttribute('href', /^mailto:planetbeverage@yahoo\.com\?/);
    await expect(page.getByRole('link', { name: 'Use Messenger' })).toHaveAttribute('href', 'https://m.me/planetbeveragewb');
  });
});
