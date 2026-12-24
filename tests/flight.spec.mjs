// The camera flies through the pour on the way to the order form. The owner wants it to look like real life, so it moves through
// the photograph itself, and it has to end exactly on it. Until he has approved it only the address with ?drone shows it.
import { test, expect, jump, playSection, form, items, fillOrder } from './shop.mjs';
import { openPaused, playUntil, picture, difference } from './clock.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const wait = async (page, seconds) => {
  for (let time = 0; time < seconds; time += .05) await page.clock.fastForward(50);
};
// Goes to where the middle of the pour stands at a share of the window's height.
const goTo = (page, share) => page.evaluate(part => {
  const { top } = document.querySelector('.custom-order').getBoundingClientRect();
  scrollTo({ top: scrollY + top + innerHeight * (.5 - part), behavior: 'instant' });
}, share);
async function getReady(page) {
  // Only in flight the glass lies as a layer over the bar behind it.
  await page.addInitScript(() => {
    const { enable } = WebGL2RenderingContext.prototype;
    window.layers = 0;
    WebGL2RenderingContext.prototype.enable = function (what) {
      if (what === this.BLEND && this.canvas.id === 'order-canvas') window.layers++;
      enable.call(this, what);
    };
  });
  await openPaused(page, 1280, 720, '/?drone');
  // Only the pour counts here. The second line takes the drawing away, and the photograph below it shows, in the same place.
  await page.addStyleTag({ content: `.order-layout { opacity: 0; }
    .plain #order-canvas { opacity: 0 !important; } .plain .order-world *, .plain .order-world::after { visibility: visible !important; transition: none !important; }` });
  await playSection(page, '#shelves', .9);
  await playUntil(page, '[data-stage]', 'has-flight');
}
async function photograph(page) {
  const plain = on => page.evaluate(value => document.documentElement.classList.toggle('plain', value), on);
  await plain(true);
  const seen = await picture(page);
  await plain(false);
  return seen;
}

// The rim of the glass to the right of the stream. At rest it is not drawn again, only the whiskey is.
const rim = page => page.locator('#order-canvas').evaluate(canvas => {
  const { width, height } = canvas, pen = new OffscreenCanvas(width, height).getContext('2d');
  pen.drawImage(canvas, 0, 0);
  const { data } = pen.getImageData(Math.round(width * .5), Math.round(height * .2), Math.round(width * .12), Math.round(height * .2));
  return Array.from(data).filter((_, i) => i % 4 === 0);
});

test('the camera flies through the pour and lands exactly on the photograph', async ({ page }) => {
  await getReady(page);
  await goTo(page, .58);
  await wait(page, .3);
  expect(await difference(page, await picture(page), await photograph(page)), 'it begins close up').toBeGreaterThan(12);
  // The last picture of the flight and the first at rest are drawn in two ways, and nobody may see that.
  let last, flown = 0, jump;
  for (let step = 0; step < 60 && jump === undefined; step++) {
    await wait(page, .1);
    const now = await picture(page), layers = await page.evaluate(() => window.layers);
    if (last && layers === flown) jump = await difference(page, last, now);
    [last, flown] = [now, layers];
  }
  expect(flown, 'pictures of the flight').toBeGreaterThan(20);
  expect(jump, 'it lands without a jump').toBeLessThan(1.5);
  await wait(page, 1.5);
  expect(await difference(page, await picture(page), await photograph(page)), 'it ends on the photograph').toBeLessThan(3);
  // A fresh drawing of everything shows whether something still stood where an earlier drawing had left it.
  const stands = await rim(page);
  await form(page).getByLabel('Category').selectOption('spirits');
  await wait(page, .2);
  const fresh = await rim(page), off = stands.filter((value, i) => Math.abs(value - fresh[i]) > 24).length;
  expect(off / stands.length, 'share of the rim that moved').toBeLessThan(.002);
  // More items make the form longer, and the picture with it. The camera must not fly off again.
  await page.evaluate(() => { window.layers = 0; });
  const height = await page.locator('.custom-order').evaluate(section => section.offsetHeight);
  for (let item = 0; item < 6; item++) await form(page).getByRole('button', { name: 'Add another item' }).evaluate(button => button.click());
  await goTo(page, .5);
  await wait(page, 1);
  expect(await page.locator('.custom-order').evaluate(section => section.offsetHeight)).toBeGreaterThan(height + 200);
  expect(await page.evaluate(() => window.layers), 'it stays there while the form grows').toBe(0);
});

test('the flight follows the scroll, down and up again', async ({ page }) => {
  await getReady(page);
  const at = async share => {
    await goTo(page, share);
    await wait(page, 3.2);
    return picture(page);
  };
  const down = await at(.86);
  expect(await difference(page, down, await photograph(page)), 'halfway in, the camera is still on its way').toBeGreaterThan(8);
  const further = await at(.74);
  await at(.5);
  const up = await at(.86);
  const same = await difference(page, down, up), other = await difference(page, down, further);
  expect(same * 4, `${same} against ${other}`).toBeLessThan(other);
});

test('the close-up is only for those who can use it', async ({ page, browser, baseURL }) => {
  const loads = async (page, change = () => {}, address = '/?drone') => {
    const names = [];
    page.on('request', request => names.push(request.url().split('/').at(-1)));
    await change();
    await page.goto(address);
    await playSection(page, '#shelves', .9);
    await expect.poll(() => names).toContain('orbit.js');
    await page.waitForTimeout(700);
    return names.filter(name => /flight|order-pour-/.test(name)).sort();
  };
  expect(await loads(page)).toEqual(['flight.js', 'order-pour-behind.webp', 'order-pour-close.webp', 'order-pour-maps.webp']);
  for (const [what, options, change, address] of [
    ['less motion', { reducedMotion: 'reduce' }],
    ['not approved yet', { reducedMotion: 'no-preference' }, undefined, '/'],
    ['less data', { reducedMotion: 'no-preference' }, page => page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))],
  ]) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1000, height: 640 }, ...options }), other = await context.newPage();
    expect(await loads(other, () => change?.(other), address), what).toEqual([]);
    await context.close();
  }
});

test('if the close-up is broken the photograph stays and an order can be written', async ({ page }) => {
  await page.route('**/order-pour-close*', route => route.fulfill({ contentType: 'image/webp', body: 'no picture' }));
  await page.goto('/?drone');
  await playSection(page, '#custom-order', 0);
  await expect(page.locator('[data-stage]')).toHaveClass(/has-scene/, { timeout: 30_000 });
  await page.waitForTimeout(1000);
  await expect(page.locator('[data-stage]')).not.toHaveClass(/has-flight/);
  await fillOrder(page);
  await expect(items(page)).toHaveCount(2);
});
