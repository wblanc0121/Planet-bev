import { expect, test } from '@playwright/test';
import { noticed, openPaused } from './clock.mjs';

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

// A chip gets a program ready when it is first used, and once more for each kind of picture that it draws into. That stopped the page
// for 130 ms in the middle of the first change, on slow computers, and again when the first drink had just come to rest.
test('every program of the planets and of the bar has run before anybody scrolls', async ({ page }) => {
  await page.addInitScript(() => {
    window.first = [];
    const seen = new Map(), ids = new Map();
    for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) prototype.drawArrays = function () {
      const name = this.canvas.className, program = this.getParameter(this.CURRENT_PROGRAM);
      if (!/hero-liquid|cooler-canvas/.test(name)) return;
      if (!ids.has(program)) ids.set(program, ids.size);
      const way = [name, ids.get(program), this.getParameter(this.FRAMEBUFFER_BINDING) ? 'picture' : 'canvas'].join(' ');
      if (!seen.has(way)) first.push([way, Math.round(scrollY)]);
      seen.set(way, true);
    };
    const { texImage2D } = WebGL2RenderingContext.prototype;
    window.handed = [];
    WebGL2RenderingContext.prototype.texImage2D = function (...all) {
      if (this.canvas.className === 'cooler-canvas' && all.length === 6) handed.push(Math.round(scrollY));
      return texImage2D.apply(this, all);
    };
  });
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-swirl/, { timeout: 30_000 });
  // Mist and mixer into pictures of their own, clouds, and the three programs of the scene.
  await expect.poll(() => page.evaluate(() => first.filter(([way]) => /cooler/.test(way)).length), { message: 'programs of the bar', timeout: 30_000 }).toBeGreaterThanOrEqual(6);
  // Its pictures are there as well: two of the bar, and four of each drink.
  await expect.poll(() => page.evaluate(() => handed.length), { message: 'pictures of the bar', timeout: 30_000 }).toBe(10);
  await page.evaluate(async () => Object.assign((await import('./voyage.js')).machine, { quick: false, slow: true, tell() {} }));
  await page.evaluate(async () => {
    const end = document.querySelector('#shelves').getBoundingClientRect().top + 40;
    for (let y = 0; y < end; y += 25) {
      await new Promise(requestAnimationFrame);
      scrollTo({ top: y, behavior: 'instant' });
    }
  });
  await page.waitForTimeout(3500);
  expect(await page.evaluate(() => first.filter(([, y]) => y > 0))).toEqual([]);
});

test('whoever saves data gets the pictures of the bar only on the way there', async ({ page }) => {
  await freeDrawing(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  const asked = [];
  page.on('request', request => { if (/bar-(wide|tall)|cooler-(glass|can)/.test(request.url())) asked.push(request.url()); });
  await page.goto('/');
  await expect(page.locator('.cooler-canvas')).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  const early = asked.length;
  await goTo(page, '#shelves');
  await expect(page.locator('.cooler')).toHaveClass(/has-bar/, { timeout: 30_000 });
  expect(asked.length, 'files on the way there').toBeGreaterThan(early);
});

// A link lands exactly on an edge. What it leaves still touched the window, or lay behind the solid header, and drew on at full rate.
test('no scene draws behind the header or beyond the edge where a link lands', async ({ page }) => {
  await freeDrawing(page);
  await page.addInitScript(() => {
    WebGLRenderingContext.prototype.drawArrays = WebGL2RenderingContext.prototype.drawArrays;
  });
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-swirl/, { timeout: 30_000 });
  for (const [link, left, stays] of [['#shelves', '.hero-liquid', '.cooler-canvas'], ['#custom-order', '.cooler-canvas']]) {
    await page.evaluate(link => document.querySelector(`a[href="${link}"]`).click(), link);
    if (stays) await expect(page.locator('.cooler')).toHaveClass(/has-bar/, { timeout: 30_000 });
    await page.waitForTimeout(4000);
    const drawn = await page.evaluate(async names => {
      drawings.clear();
      await new Promise(done => setTimeout(done, 1500));
      return names.map(name => name ? drawings.get(document.querySelector(name))?.size ?? 0 : 1);
    }, [left, stays]);
    expect(drawn[0], `${left} after ${link}`).toBe(0);
    expect(drawn[1], `${stays} after ${link}`).toBeGreaterThan(0);
  }
});

// Until somebody scrolled, every computer got 30 pictures a second of the first planet, however fast it was.
test('a fast computer has proven itself before anybody scrolls', async ({ page }) => {
  await openPaused(page);
  await expect.poll(async () => {
    await page.clock.runFor(100);
    return page.locator('.hero-visual').getAttribute('class');
  }, { intervals: [20], timeout: 45_000 }).toContain('has-swirl');
  await page.clock.runFor(3000);
  expect(await page.evaluate(async () => [(await import('./voyage.js')).machine.quick, scrollY])).toEqual([true, 0]);
});

// The owner: the can comes in too late. But whoever scrolls on at once still sees the first drink arrive and stand for a moment.
test('the can follows a quick scroller soon, but not before the first drink has stood there', async ({ page }) => {
  await freeDrawing(page);
  await openPaused(page, 1200, 800);
  await expect.poll(async () => {
    await page.clock.runFor(100);
    return page.locator('.cooler').getAttribute('class');
  }, { intervals: [20], timeout: 45_000 }).toContain('has-bar');
  const to = share => page.evaluate(share => scrollTo({ top: document.querySelector('#shelves').getBoundingClientRect().top + scrollY + innerHeight * share, behavior: 'instant' }), share);
  await to(-.5);   // the lamps go on
  await noticed(page);
  await page.clock.runFor(800);
  await to(.01);
  await noticed(page);
  await page.clock.runFor(300);
  await to(.45);
  await noticed(page);
  let waited = 300;
  for (; waited < 3000 && await page.locator('.feature-card').nth(1).evaluate(card => card.inert); waited += 50) await page.clock.runFor(50);
  // It slides for 1.15 seconds. This was 1.65.
  expect(waited).toBeGreaterThanOrEqual(1350);
  expect(waited).toBeLessThanOrEqual(1500);
});
