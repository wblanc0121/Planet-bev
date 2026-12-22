// A press must reach what it was aimed at. Parts of the page slide into place as it scrolls, and they
// used to jump the moment one of their links took focus. The finger then met something else.
import { test, expect, playSection } from './shop.mjs';

test.use({
  contextOptions: { reducedMotion: 'no-preference' },
  viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Leaves out everything drawn with WebGL. It holds nothing to press and slows down every frame.
    delete window.WebGL2RenderingContext;
    HTMLCanvasElement.prototype.getContext = () => null;
    const draw = requestAnimationFrame.bind(window);
    const waiting = [];
    window.requestAnimationFrame = frame => window.behind ? waiting.push(frame) : draw(frame);
    window.catchUp = () => { window.behind = false; waiting.splice(0).forEach(frame => frame(performance.now())); };
    window.settle = async () => { for (let i = 0; i < 3; i++) await new Promise(draw); };
    document.addEventListener('click', event => {
      window.pressed = event.target.closest('a, button') || 'nothing';
      event.preventDefault();
      event.stopPropagation();
    }, true);
  });
  await page.goto('/');
});

// Scrolls until the element stands at this height of the window, 0 is the top and 1 the bottom.
const bringTo = (element, height) => element.evaluate(async (node, height) => {
  for (let i = 0; i < 2; i++) {
    scrollBy({ top: node.getBoundingClientRect().top - innerHeight * height, behavior: 'instant' });
    await settle();
  }
}, height);

// Where to press, a share of the way across the element.
const spotOn = (element, share) => element.evaluate((node, share) => {
  document.activeElement.blur();
  window.pressed = null;
  const box = node.getBoundingClientRect();
  return [box.left + box.width * share, box.top + box.height / 2];
}, share);

const arrived = element => element.evaluate(async node => {
  for (let i = 0; i < 20 && !window.pressed; i++) await settle();
  return window.pressed === node;
});

test('a tap on a phone number, directions or pickup link always arrives', async ({ page }) => {
  const links = await page.locator('a[href^="tel:"], a[href*="/maps/"], a[data-pickup]').all();
  expect(links.length).toBeGreaterThanOrEqual(8);
  const lost = [];
  for (const link of links) {
    for (const height of [.94, .85, .75, .5]) {
      await bringTo(link, height);
      for (const share of [.08, .5, .92]) {
        await page.touchscreen.tap(...await spotOn(link, share));
        if (!await arrived(link)) lost.push(`${await link.innerText()}, ${height * 100}% down the window, ${share * 100}% across`);
      }
    }
  }
  expect(lost).toEqual([]);
});

test('a tap on a cooler pick arrives while the picks change places', async ({ page }) => {
  const picks = page.locator('#shelves [data-product]');
  for (const [index, scrolled, share] of [[0, .45, .04], [1, .52, .96]]) {
    await playSection(page, '#shelves', scrolled);
    await page.evaluate(() => settle());
    await page.touchscreen.tap(...await spotOn(picks.nth(index), share));
    expect(await arrived(picks.nth(index)), `pick ${index + 1}`).toBe(true);
  }
});

test('a press in the order section counts when the page is a moment behind', async ({ page }) => {
  const buttons = await page.locator('#custom-order a[href^="tel:"], [data-order-form] button').filter({ visible: true }).all();
  expect(buttons.length).toBeGreaterThanOrEqual(4);
  const lost = [];
  for (const button of buttons) {
    await bringTo(button, .6);
    // Jump here from further up, and let the script catch up only between press and release.
    await page.evaluate(async () => {
      const goal = scrollY;
      scrollTo({ top: goal - 1500, behavior: 'instant' });
      await settle();
      window.behind = true;
      scrollTo({ top: goal, behavior: 'instant' });
      await settle();
    });
    await page.mouse.move(...await spotOn(button, .5));
    await page.mouse.down();
    await page.evaluate(async () => { catchUp(); await settle(); });
    await page.mouse.up();
    if (!await arrived(button)) lost.push(await button.innerText());
  }
  expect(lost).toEqual([]);
});
