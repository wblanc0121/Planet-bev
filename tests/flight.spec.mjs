// The camera flies through the pour on the way to the order form. The owner wants it to look like real life, so it moves through
// the photograph itself, and it has to end exactly on it. Until he has approved it only the address with ?drone shows it.
import { test, expect, jump, playSection, form, items, fillOrder } from './shop.mjs';
import { openPaused, playUntil, picture, noticed, difference } from './clock.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });
test.setTimeout(100_000);   // without a graphics chip every picture of the flight takes a while

// In steps of a tenth of a second, the longest that the page counts for one picture.
const wait = async (page, seconds) => {
  for (let step = 0; step < seconds * 10; step++) await page.clock.fastForward(100);
};
// Goes to where the middle of the pour stands at a share of the window's height.
const goTo = async (page, share) => {
  await page.evaluate(part => {
    const { top } = document.querySelector('.custom-order').getBoundingClientRect();
    scrollTo({ top: scrollY + top + innerHeight * (.5 - part), behavior: 'instant' });
  }, share);
  await noticed(page);
};
// Counts the pictures of the flight. Only in flight the glass lies as a layer over the bar behind it.
const watchLayers = page => page.evaluate(() => {
  const { enable } = WebGL2RenderingContext.prototype;
  window.layers = 0;
  WebGL2RenderingContext.prototype.enable = function (what) {
    if (what === this.BLEND && this.canvas.id === 'order-canvas') window.layers++;
    enable.call(this, what);
  };
});
async function getReady(page) {
  await openPaused(page, 1040, 600, '/?drone');
  await watchLayers(page);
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
  await wait(page, .4);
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
  await wait(page, 1.4);
  // A fresh drawing of everything shows whether something still stood where an earlier drawing had left it.
  const stands = await rim(page);
  await form(page).getByLabel('Category').selectOption('spirits');
  await wait(page, .2);
  const fresh = await rim(page), off = stands.filter((value, i) => Math.abs(value - fresh[i]) > 24).length;
  expect(off / stands.length, 'share of the rim that moved').toBeLessThan(.002);
  // In the middle of the window the picture lies as it is on the page without any drawing.
  await goTo(page, .5);
  await wait(page, .3);
  expect(await difference(page, await picture(page), await photograph(page)), 'it ends on the photograph').toBeLessThan(3);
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

// All of these were found by a tester on December 24. Beside the form the glass has to stand at rest, whatever came before.
test('the camera never flies for people who paused motion, nor by itself in front of their eyes', async ({ page }) => {
  await getReady(page);
  const toggle = name => page.getByRole('button', { name }).evaluate(button => button.click());
  const flown = () => page.evaluate(() => { const { layers } = window; window.layers = 0; return layers; });
  // Paused above the pour, then to the form, up past the pour and down again.
  await toggle('Pause motion');
  for (const share of [.5, 1.8, .5]) {
    await goTo(page, share);
    await wait(page, .5);
  }
  expect(await flown(), 'with motion paused').toBe(0);
  // Resumed in the opening, where the button is, and a link that leads right past the pour to the map.
  await jump(page, 0);
  await noticed(page);
  await toggle('Resume motion');
  await noticed(page);
  await jump(page, await page.evaluate(() => document.querySelector('#visit').getBoundingClientRect().top + scrollY));
  await noticed(page);
  await wait(page, .3);
  await flown();
  // From there up to the form.
  for (const share of [.1, .5]) {
    await goTo(page, share);
    await wait(page, .6);
  }
  expect(await flown(), 'from below').toBe(0);
  // Whoever comes from above gets the flight, and only then.
  await goTo(page, 1.8);
  await wait(page, .3);
  await goTo(page, .5);
  await wait(page, 1);
  expect(await flown(), 'from above').toBeGreaterThan(5);
});

test('a flight that gets ready in front of somebody waits for the next visit', async ({ page }) => {
  let arrive;
  const late = new Promise(done => { arrive = done; });
  await page.route('**/order-pour-close*', async route => { await late; await route.continue(); });
  await openPaused(page, 1040, 600, '/?drone');
  await watchLayers(page);
  await goTo(page, .8);
  await playUntil(page, '[data-stage]', 'has-scene');
  arrive();
  await playUntil(page, '[data-stage]', 'has-flight');
  await wait(page, 2);
  expect(await page.evaluate(() => window.layers)).toBe(0);
});

test('the button in the opening leads into the flight', async ({ page }) => {
  await page.goto('/?drone');
  // A long look at the opening is enough to get everything ready.
  await expect(page.locator('[data-stage]')).toHaveClass(/has-flight/, { timeout: 45_000 });
  await watchLayers(page);
  // The bar and the map lie on the way or just below. Their pictures must not arrive on the graphics chip while the camera flies.
  await page.evaluate(() => {
    const { texImage2D } = WebGL2RenderingContext.prototype;
    window.unpacked = [];
    addEventListener('click', () => { unpacked.length = 0; }, { capture: true, once: true });   // before it, the bar may get its own
    WebGL2RenderingContext.prototype.texImage2D = function (...all) {
      const picture = all.at(-1);
      if ((picture instanceof HTMLImageElement || picture instanceof ImageBitmap) && this.canvas.id !== 'order-canvas') window.unpacked.push(picture.src || `${picture.width} x ${picture.height}`);
      return texImage2D.apply(this, all);
    };
  });
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  await expect.poll(() => page.evaluate(() => window.layers), { timeout: 20_000 }).toBeGreaterThan(5);
  expect(await page.evaluate(() => window.unpacked)).toEqual([]);
});

test('the close-up is only for those who can use it', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000);   // four visits, and on a slow machine the pour takes its time in each
  // The files of the flight that a page asks for until the pour moves.
  const loads = async (page, address, change) => {
    const names = [];
    page.on('request', request => names.push(request.url().split('/').at(-1)));
    await change?.(page);
    await page.goto(address);
    await playSection(page, '#shelves', .9);
    await expect(page.locator('[data-stage]')).toHaveClass(/has-scene/, { timeout: 90_000 });
    return () => names.filter(name => /flight|order-pour-/.test(name)).sort();
  };
  await expect.poll(await loads(page, '/?drone')).toEqual(['flight.js', 'order-pour-behind.webp', 'order-pour-close.webp', 'order-pour-maps.webp']);
  await page.goto('about:blank');   // while this page went on drawing, a slow machine never got to the next one
  // Where the whiskey ripples belongs to the pour itself, not to the flight.
  for (const [who, address, reducedMotion, files, change] of [
    ['less motion', '/?drone', 'reduce', []], ['not approved yet', '/', 'no-preference', ['order-pour-maps.webp']],
    ['less data', '/?drone', 'no-preference', ['order-pour-maps.webp'],
      page => page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))],
  ]) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1040, height: 600 }, reducedMotion }), visitor = await context.newPage();
    const asked = await loads(visitor, address, change);
    await expect.poll(asked, who).toEqual(files);
    await visitor.waitForTimeout(500);   // and nothing comes later
    expect(asked(), who).toEqual(files);
    await context.close();
  }
});

for (const [what, files] of [['the close-up', 'order-pour-close*'], ['the picture of the places', 'order-pour-maps*']]) {
  test(`if ${what} is broken the photograph stays and an order can be written`, async ({ page }) => {
    await page.route(`**/${files}`, route => route.fulfill({ contentType: 'image/webp', body: 'no picture' }));
    await page.goto('/?drone');
    await playSection(page, '#custom-order', 0);
    await expect(page.locator('[data-stage]')).toHaveClass(/has-scene/, { timeout: 30_000 });
    await page.waitForTimeout(1000);
    await expect(page.locator('[data-stage]')).not.toHaveClass(/has-flight/);
    await fillOrder(page);
    await expect(items(page)).toHaveCount(2);
  });
}
