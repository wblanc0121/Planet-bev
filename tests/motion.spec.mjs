// The site as most customers see it: with every animation running.
import { test, expect, form, items, jump, playSection, sizes, fillOrder, expectOrderEmail } from './shop.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const motion = page => page.locator('html').getAttribute('data-motion');

async function changesOverTime(locator, ms = 8000) {
  const first = await locator.screenshot();
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!first.equals(await locator.screenshot())) return true;
  }
  return false;
}

for (const [name, [width, height]] of Object.entries(sizes)) {
  test(`scrolls cleanly on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
    const title = page.getByRole('heading', { level: 1 });
    for (const [share, words] of [[0, 'GOOD TASTE.'], [.5, 'CRAFT BEER.'], [.95, 'FINE WINE.']]) {
      await playSection(page, '#top', share);
      await expect(title).toContainText(words);
    }
    await jump(page, 0);
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY), 'the page scrolls by hand').toBeGreaterThan(100);
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let step = 0; step <= 10; step++) {
      await jump(page, end * step / 10);
      const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(spill, `sideways overflow ${step * 10}% down the page`).toBe(0);
    }
  });
}

test('all three planets are animated', async ({ page }) => {
  await page.goto('/');
  for (const [index, share] of [.1, .5, .95].entries()) {
    await playSection(page, '#top', share);
    await expect(page.locator('.hero-art').nth(index)).toHaveClass(/has-liquid/);
    expect(await changesOverTime(page.locator('.hero-visual')), `planet ${index + 1} moves`).toBe(true);
  }
});

test('the pour is animated', async ({ page }) => {
  await page.goto('/');
  await page.locator('#custom-order').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-stage]')).toHaveClass(/has-scene/);
  expect(await changesOverTime(page.locator('.order-world'))).toBe(true);
});

test('the planet follows the mouse', async ({ page }) => {
  await page.goto('/');
  const shift = () => page.locator('.hero').evaluate(hero => parseFloat(hero.style.getPropertyValue('--hero-x')) || 0);
  await page.mouse.move(1150, 300);
  await expect.poll(shift).toBeGreaterThan(5);
  await page.mouse.move(100, 300);
  await expect.poll(shift).toBeLessThan(-5);
});

test('pause motion stops everything and is remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pause motion' }).click();
  expect(await motion(page)).toBe('off');
  await expect.poll(() => changesOverTime(page.locator('.hero-visual'), 1000)).toBe(false);
  await page.reload();
  expect(await motion(page)).toBe('off');
  await page.getByRole('button', { name: 'Resume motion' }).click();
  expect(await changesOverTime(page.locator('.hero-visual'))).toBe(true);
});

test('scrolling moves from the first cooler pick to the second', async ({ page }) => {
  await page.goto('/');
  const picks = page.locator('.feature-request');
  for (const [index, share] of [.1, .9].entries()) {
    await playSection(page, '#shelves', share);
    await expect(picks.nth(index)).toBeVisible();
    await expect(picks.nth(1 - index)).toBeHidden();
    await picks.nth(index).click();
    await expect(form(page)).toBeInViewport();
  }
  const products = await picks.evaluateAll(all => all.map(link => link.dataset.product));
  expect(await items(page).evaluateAll(all => all.map(input => input.value))).toEqual(products);
});

test('a phone customer can send a complete order while everything moves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  await expect(form(page)).toBeInViewport();
  // The ticket slides in as it arrives, and jumps into place when touched. Wait until it has landed, as a person would.
  await expect(page.locator('#custom-order')).toHaveAttribute('style', /--ticket: ?1\.0000/);
  await fillOrder(page);
  await form(page).getByRole('button', { name: 'Email request' }).click();
  await expectOrderEmail(page);
});
