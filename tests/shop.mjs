// What every browser check shares.
import { test as base, expect } from '@playwright/test';

export { expect };

// Any script error, missing file, file from another site or animation that gives up fails the test.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const problems = [];
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL)) problems.push(`loads from another site: ${request.url()}`);
    });
    page.on('pageerror', error => problems.push(`script error: ${error.message}`));
    page.on('console', message => {
      const gaveUp = message.type() === 'warning' && /static hero|static order|shader could not|leaving out the ride/.test(message.text());
      if (message.type() === 'error' || gaveUp) problems.push(`console: ${message.text()}`);
    });
    page.on('response', response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
    // Record links that would leave the site (mail app, Messenger) instead of opening them.
    await page.addInitScript(() => {
      window.opened = [];
      document.addEventListener('click', event => {
        const link = event.target.closest?.('a[href^="mailto:"], a[href*="m.me/"]');
        if (link) { window.opened.push(link.href); event.preventDefault(); }
      }, true);
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

export const opened = page => page.evaluate(() => window.opened.at(-1));
export const form = page => page.locator('[data-order-form]');
export const items = page => form(page).locator('[data-order-items] [name=item]');
export const jump = (page, y) => page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y);

// Scrolls a share of the way through a section that stays pinned while it plays.
export const playSection = (page, selector, share) => page.evaluate(([css, part]) => {
  const section = document.querySelector(css);
  const top = section.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + (section.offsetHeight - innerHeight) * part, behavior: 'instant' });
}, [selector, share]);

export const sizes = {
  desktop: [1440, 900], 'short laptop': [1280, 600], tablet: [820, 1180],
  phone: [390, 844], 'small phone': [360, 640], 'phone on its side': [844, 390],
};

export async function fillOrder(page) {
  await form(page).getByLabel('Preferred pickup').selectOption('walton-4290');
  await form(page).getByLabel('Category').selectOption('wine');
  await items(page).fill('Malbec');
  await form(page).getByLabel('Qty').fill('6');
  await form(page).getByRole('button', { name: 'Add another item' }).click();
  await expect(items(page).last()).toBeFocused();
  await items(page).last().fill('Gamay');
  await form(page).getByLabel('Pickup date or notes').fill('Friday');
}

export async function expectOrderEmail(page) {
  const link = new URL(await opened(page));
  expect(link.protocol + link.pathname).toBe('mailto:planetbeverage@yahoo.com');
  expect(link.searchParams.get('subject')).toContain('Custom pickup request');
  const body = link.searchParams.get('body');
  for (const part of ['4290 W Walton', 'Category: Wine', '6 × Malbec', '1 × Gamay', 'Notes: Friday']) expect(body).toContain(part);
}
