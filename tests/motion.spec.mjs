// The site as most customers see it: with every animation running.
import { test, expect, form, items, jump, playSection, sizes, fillOrder, expectOrderEmail } from './shop.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const motion = page => page.locator('html').getAttribute('data-motion');

// Opens the site with its clock standing still. A running clock owes a slow machine more frames than it can draw.
async function openPaused(page) {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
}

// Moves the clock on until the element has the class. Every step draws one frame at most.
const playUntil = (page, selector, name) => expect.poll(async () => {
  await page.clock.fastForward(200);
  return page.locator(selector).getAttribute('class');
}).toContain(name);

// Moves the clock on and pictures every step. The first four only let the last scroll or click settle.
// Slides made in CSS follow the real clock, so they are finished before each picture.
// It pictures the whole window: one of a larger element would resize the page and restart its drawing.
const picture = page => page.screenshot({ animations: 'disabled' });
async function play(page, steps) {
  const pictures = [];
  for (let step = 0; step < 4 + steps; step++) {
    await page.clock.fastForward(200);
    pictures.push(await picture(page));
  }
  return pictures.slice(4);
}

// Does the picture keep changing while only the site's clock moves?
async function moves(page) {
  const [first, ...later] = await play(page, 3);
  return later.some(picture => !picture.equals(first));
}

// How much two pictures differ on average, from 0 to 255. They are made tiny first: that evens out the wobble of the
// liquid, but not a planet that moved, grew or has the wrong color.
const difference = (page, ...pictures) => page.evaluate(async sources => {
  const [one, two] = await Promise.all(sources.map(async source => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const context = new OffscreenCanvas(40, 30).getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, 40, 30);
    return [...context.getImageData(0, 0, 40, 30).data];
  }));
  return one.reduce((sum, value, index) => sum + Math.abs(value - two[index]), 0) / (40 * 30 * 3);
}, pictures.map(picture => picture.toString('base64')));

const scenes = [
  { share: 0, words: ['GOOD TASTE.', 'Three family-owned shops'] },
  { share: .5, words: ['CRAFT BEER.', 'Crisp pilsners'] },
  { share: .95, words: ['FINE WINE.', 'From bright whites'] },
];

for (const [name, [width, height]] of Object.entries(sizes)) {
  test(`scrolls cleanly on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
    for (const { share, words } of scenes) {
      await playSection(page, '#top', share);
      await expect(page.getByRole('heading', { level: 1, name: words[0] })).toBeVisible();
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
  await openPaused(page);
  for (const [index, share] of [.1, .5, .95].entries()) {
    await playSection(page, '#top', share);
    await playUntil(page, '.hero-visual', 'has-liquid');
    expect(await moves(page), `planet ${index + 1} moves`).toBe(true);
  }
});

// The owner's choice: planets stay in one spot at one size, also while one fades into the next, and the scroll is short.
test('the planets stay exactly on their still pictures', async ({ page }) => {
  await openPaused(page);
  await playUntil(page, '.hero-visual', 'has-liquid');
  expect(await page.evaluate(() => document.querySelector('.journey').offsetHeight / innerHeight)).toBeCloseTo(2.55, 1);
  for (const share of [0, .28, .39, .5, .6, .72, 1]) {
    await playSection(page, '#top', share);
    const [drawn] = await play(page, 1);
    const stills = await page.addStyleTag({
      content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }',
    });
    const still = await picture(page);
    await stills.evaluate(tag => tag.remove());
    expect(await difference(page, drawn, still), `${Math.round(share * 100)}% down the opening`).toBeLessThan(3.3);
  }
});

test('the words follow the planets in both directions, after a jump and when paused', async ({ page }) => {
  // The narrowest phones break the lines differently, and the buttons below must still not move.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const buttons = await page.locator('.launch').boundingBox();
  const visit = async now => {
    await playSection(page, '#top', scenes[now].share);
    for (const [index, { words }] of scenes.entries()) {
      for (const text of words) {
        const line = expect(page.locator('.hero').getByText(text));
        if (index === now) await line.toBeInViewport({ ratio: .9 });
        else await line.not.toBeInViewport();
      }
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(`${scenes[now].words[0]} In orbit.`);
    expect(await page.locator('.launch').boundingBox()).toEqual(buttons);
  };
  for (const scene of [0, 1, 2, 1, 0, 2, 0]) await visit(scene);
  await page.getByRole('button', { name: 'Pause motion' }).click();
  for (const scene of [1, 2, 0]) await visit(scene);
});

test('no words slide while the page loads', async ({ page }) => {
  await page.addInitScript(() => {
    window.slides = [];
    addEventListener('transitionrun', event => {
      if (event.target.closest('.reel')) slides.push(`${event.propertyName}: ${event.target.textContent}`);
    }, true);
  });
  await page.goto('/');
  await expect(page.locator('.hero .reel')).toHaveCount(2);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); });
  expect(await page.evaluate(() => slides)).toEqual([]);
});

test('without WebGL the still pictures fade into each other', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto('/');
  const planets = page.locator('.hero-art:has(picture)');
  for (const [index, { share }] of scenes.entries()) {
    await playSection(page, '#top', share);
    await expect(planets.nth(index)).toHaveCSS('opacity', '1');
    for (let above = index + 1; above < scenes.length; above++) await expect(planets.nth(above)).toHaveCSS('opacity', '0');
    await expect(planets.nth(index).locator('img')).toBeVisible();
  }
});

test('the planets survive when the device takes the graphics away', async ({ page }) => {
  await openPaused(page);
  await playUntil(page, '.hero-visual', 'has-liquid');
  const graphics = await page.locator('.hero-liquid').evaluateHandle(canvas => canvas.getContext('webgl').getExtension('WEBGL_lose_context'));
  await graphics.evaluate(it => it.loseContext());
  await expect(page.locator('.hero-visual')).not.toHaveClass(/has-liquid/);
  await expect(page.locator('.hero-art img').first()).toBeVisible();
  await graphics.evaluate(it => it.restoreContext());
  await playUntil(page, '.hero-visual', 'has-liquid');
  expect(await moves(page)).toBe(true);
});

test('the pour is animated', async ({ page }) => {
  await openPaused(page);
  await playSection(page, '#custom-order', 0);
  await playUntil(page, '[data-stage]', 'has-scene');
  expect(await moves(page)).toBe(true);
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
  await openPaused(page);
  await playUntil(page, '.hero-visual', 'has-liquid');
  await page.getByRole('button', { name: 'Pause motion' }).click();
  expect(await motion(page)).toBe('off');
  expect(await moves(page)).toBe(false);
  await page.reload();
  expect(await motion(page)).toBe('off');
  await page.getByRole('button', { name: 'Resume motion' }).click();
  await playUntil(page, '.hero-visual', 'has-liquid');
  expect(await moves(page)).toBe(true);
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
