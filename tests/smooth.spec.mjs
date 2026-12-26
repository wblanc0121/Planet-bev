import { expect, test } from '@playwright/test';

// The owner found the page not smooth enough on his computer. What made it stop or stutter is held here.
test.use({ contextOptions: { reducedMotion: 'no-preference' }, viewport: { width: 1200, height: 800 } });
test.describe.configure({ timeout: 90_000 });

// Drawing costs nothing here: no test machine has a graphics chip, and only the work of the page counts.
const freeDrawing = page => page.addInitScript(() => {
  window.drawings = new Map();
  let frame = 0;
  requestAnimationFrame(function next(now) { frame = now; requestAnimationFrame(next); });
  for (const name of ['drawArrays', 'drawElements']) WebGL2RenderingContext.prototype[name] = function () {
    if (!drawings.has(this.canvas)) drawings.set(this.canvas, new Set());
    drawings.get(this.canvas).add(frame);
  };
});
const goTo = (page, place) => page.evaluate(place => scrollTo({ top: document.querySelector(place).getBoundingClientRect().top + scrollY, behavior: 'instant' }), place);

// An image element is unpacked on the page's own time when it is handed over, also after decode(). For a large one that is longer
// than a frame, in the middle of the scroll.
test('the bar, the pour, the map and the shop at night get their pictures already unpacked', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit keeps the image elements on purpose, see unpack in voyage.js');
  await page.addInitScript(() => {
    window.handed = [];
    const { texImage2D } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.texImage2D = function (...all) {
      const picture = all.at(-1);
      if (picture instanceof HTMLImageElement || picture instanceof ImageBitmap) handed.push([picture.constructor.name, picture.src?.split('/').at(-1) ?? picture.width]);
      return texImage2D.apply(this, all);
    };
  });
  await page.goto('/');
  for (const [place, scene, ready] of [['#shelves', '#shelves', /has-bar/], ['#custom-order', '[data-stage]', /has-scene/], ['#visit', '.lakes-board', /is-live/], ['.arrival', '.arrival', /has-lights/]]) {
    await goTo(page, place);
    await expect(page.locator(scene)).toHaveClass(ready, { timeout: 30_000 });
  }
  // Where the whiskey is comes a little after the picture of it.
  await expect.poll(() => page.evaluate(() => handed.filter(([kind]) => kind === 'ImageBitmap').length), { message: 'pictures of the four scenes', timeout: 20_000 }).toBeGreaterThanOrEqual(12);
  const handed = await page.evaluate(() => window.handed);
  expect(handed.filter(([kind, name]) => kind === 'HTMLImageElement' && /^(cooler-|order-pour|lakes-|finale-)/.test(name))).toEqual([]);
});

// The shade over the planet, the words and the night above the bar were painted anew for every frame, each as large as the window.
test('scrolling through the opening paints next to nothing again', async ({ page, browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chrome counts what it paints');
  await freeDrawing(page);
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-liquid/, { timeout: 30_000 });
  await page.waitForTimeout(2500);
  const session = await browser.newBrowserCDPSession();
  let tiles = 0;
  session.on('Tracing.dataCollected', ({ value }) => { tiles += value.filter(({ name }) => name === 'RasterTask').length; });
  await session.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] }, transferMode: 'ReportEvents' });
  await page.evaluate(async () => {
    const end = document.querySelector('.journey').offsetHeight - innerHeight * .5;
    for (let y = 0; y < end; y += 18) {
      await new Promise(requestAnimationFrame);
      scrollTo({ top: y, behavior: 'instant' });
    }
  });
  const over = new Promise(done => session.once('Tracing.tracingComplete', done));
  await session.send('Tracing.end');
  await over;
  // It was more than a thousand. What comes into the window for the first time has to be painted once.
  expect(tiles).toBeLessThan(450);
});

for (const [kind, scene, place, ready] of [['the pour', '#order-canvas', '#custom-order', ['[data-stage]', /has-scene/]], ['the map', '.lakes-board canvas', '#visit', ['.lakes-board', /is-live/]], ['the shop', '.arrival-shop canvas', '.arrival', ['.arrival', /has-lights/]]]) {
  test(`${kind} gets every picture on a quick computer, and fewer dots on a slow one while something moves`, async ({ page }) => {
    await freeDrawing(page);
    await page.goto('/');
    await goTo(page, place);
    await expect(page.locator(ready[0])).toHaveClass(ready[1], { timeout: 30_000 });
    await page.waitForTimeout(kind === 'the shop' ? 3500 : 4500);   // the lakes are full, the lights are on
    const look = (quick, slow, moves) => page.evaluate(async ([scene, quick, slow, moves]) => {
      const { machine } = await import('./voyage.js'), canvas = document.querySelector(scene), from = scrollY, begin = performance.now();
      Object.assign(machine, { quick, slow, tell() {} });
      drawings.clear();
      let frames = 0, wide = 0;
      while (performance.now() - begin < 1000) {
        await new Promise(requestAnimationFrame);
        frames++;
        if (moves) scrollTo({ top: from - 40 + 40 * Math.cos(performance.now() / 200), behavior: 'instant' });
        wide = canvas.width;
      }
      scrollTo({ top: from, behavior: 'instant' });
      return { share: (drawings.get(canvas)?.size ?? 0) / frames, wide };
    }, [scene, quick, slow, moves]);
    const [usual, quick] = [await look(false, false, false), await look(true, false, false)];
    expect(usual.share, 'of the frames, before the computer has proven itself').toBeLessThan(.7);
    expect(quick.share, 'of the frames, on a quick one').toBeGreaterThan(.85);
    if (kind === 'the shop') return;   // nothing is drawn there for a scroll once all lights are on
    expect((await look(false, true, true)).wide, 'dots in a row on a slow one, while the page moves').toBeLessThan(usual.wide * .8);
    expect((await look(false, true, false)).wide, 'and at rest').toBe(usual.wide);
  });
}

// Not every computer turns a notch of the mouse wheel into a glide. The page then jumps, and what only decorates it jumped along: the
// slanted word 48 points to the side, and the picture of the pour grew by 43.
test('a notch of the wheel lets the pour and its slanted word glide', async ({ page }) => {
  await freeDrawing(page);
  await page.goto('/');
  const steps = await page.evaluate(async () => {
    const order = document.querySelector('#custom-order'), word = order.querySelector('.order-heading em'), pour = order.querySelector('.order-world');
    const frame = () => new Promise(requestAnimationFrame), seen = [];
    const begin = order.getBoundingClientRect().top + scrollY - innerHeight * .7;
    scrollTo({ top: begin, behavior: 'instant' });
    for (let i = 0; i < 60; i++) await frame();
    for (let i = 0; i < 60; i++) {
      if (i === 1) scrollTo({ top: begin + 100, behavior: 'instant' });
      await frame();
      seen.push([word.getBoundingClientRect().left, pour.getBoundingClientRect().width]);
    }
    return [0, 1].map(k => ({ all: Math.abs(seen.at(-1)[k] - seen[0][k]), largest: Math.max(...seen.slice(1).map((one, i) => Math.abs(one[k] - seen[i][k]))) }));
  });
  for (const { all, largest } of steps) {
    expect(all, 'the whole way').toBeGreaterThan(15);
    expect(largest / all, 'its largest step').toBeLessThan(.6);
  }
});

// The camera waits half-way as long as nobody scrolls on. On a slow computer it stood there with the few dots of the flight.
test('a slow computer gets all its dots back where the camera stops on its way', async ({ page }) => {
  await freeDrawing(page);
  await page.goto('/?drone');
  const at = share => page.evaluate(share => scrollTo({ top: document.querySelector('#custom-order').getBoundingClientRect().top + scrollY - innerHeight * share, behavior: 'instant' }), share);
  await at(1.5);
  await expect(page.locator('[data-stage]')).toHaveClass(/has-flight/, { timeout: 45_000 });
  await page.evaluate(async () => Object.assign((await import('./voyage.js')).machine, { quick: false, slow: true, tell() {} }));
  const dots = () => page.locator('#order-canvas').evaluate(canvas => canvas.width), whole = await dots();
  await page.waitForTimeout(500);
  await at(.42);
  await expect.poll(dots, { message: 'dots in flight', intervals: [50] }).toBeLessThan(whole * .7);
  await expect.poll(dots, { message: 'dots where it waits', timeout: 15_000 }).toBe(whole);
});
