// The ride down the pour, between the cooler picks and the order section.
import { test, expect, form, jump } from './shop.mjs';
import { openPaused, playUntil, picture, play, moves, difference } from './clock.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const block = page => page.locator('.ride');
const stage = page => page.locator('.ride-stage');
const callShop = page => page.locator('#custom-order').getByRole('link', { name: 'Call Hiller Road' });
const pageHeight = page => page.evaluate(() => document.documentElement.scrollHeight);

// Scrolls a share of the way from the moment the ride locks in place to the arrival of the order section.
const rideTo = (page, share) => page.evaluate(part => {
  const top = selector => document.querySelector(selector).getBoundingClientRect().top + scrollY;
  const from = top('.ride'), to = top('#custom-order') - document.querySelector('.site-header').offsetHeight;
  scrollTo({ top: from + (to - from) * part, behavior: 'instant' });
}, share);

// Would a press in the middle of the link reach it, right where the page stands now?
const answers = link => link.evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
});

const standsBelowHeader = (page, section) => expect.poll(() => page.evaluate(selector =>
  Math.round(document.querySelector(selector).getBoundingClientRect().top - document.querySelector('.site-header').offsetHeight), section),
`${section} stands right below the header`).toBeCloseTo(0, -1);

const hasArrived = async page => {
  await expect(stage(page)).toBeHidden();
  await standsBelowHeader(page, '#custom-order');
  expect(await answers(callShop(page))).toBe(true);
};

// A ride that is there but draws nothing, for checks of the page around it.
const emptyRide = page => page.route('**/ride.js', route => route.fulfill({
  contentType: 'text/javascript', body: 'export const startRide = () => ({ setTrip() {}, setMotion() {} });',
}));

// Counts the frames in which the ride can be seen.
const countFramesWithRide = page => page.addInitScript(() => {
  window.framesWithRide = 0;
  (function look() {
    const stage = document.querySelector('.ride-stage');
    const box = stage?.getBoundingClientRect();
    if (box && box.top < innerHeight && box.bottom > 0 && getComputedStyle(stage).visibility === 'visible') framesWithRide++;
    requestAnimationFrame(look);
  })();
});

// Found by its place, not by its name: whatever comes last, the Tab key goes from there into the order section.
const lastInCooler = page => page.locator('#shelves').getByRole('link').last();

// From the last link of the cooler into the order section, with the key held for some time.
async function tabIntoOrder(page, delay) {
  await rideTo(page, -.1);
  await lastInCooler(page).focus();
  // The start of the ride may be on the screen already. It has to go dark when the focus moves.
  await page.evaluate(() => addEventListener('focusin', () => { framesWithRide = 0; }, { once: true }));
  await page.keyboard.press('Tab', { delay });
  await expect(callShop(page)).toBeFocused();
  await hasArrived(page);
  expect(await page.evaluate(() => framesWithRide)).toBe(0);
}

test('the ride flies into the glass, back up again, and arrives at the order form', async ({ page }) => {
  await openPaused(page, 480, 640);
  await rideTo(page, .1);
  await playUntil(page, '.ride-stage', 'has-ride');
  await rideTo(page, .55);
  const [below] = await play(page, 1);
  await expect(page.locator('[data-stage]'), 'the pour behind the ride sleeps').not.toHaveClass(/has-scene/);
  await rideTo(page, .1);
  const [above] = await play(page, 1);
  expect(await difference(page, above, below)).toBeGreaterThan(20);
  // A jump this far lands at once. So whatever still moves now is the whiskey, not the flight.
  expect(await moves(page), 'the whiskey flows while nobody scrolls').toBe(true);
  await rideTo(page, .55);
  const [again] = await play(page, 1);
  expect(await difference(page, below, again)).toBeLessThan(12);
  await rideTo(page, 1);
  await playUntil(page, '[data-stage]', 'has-scene');
  await hasArrived(page);
});

// On a first visit one fast swipe is here before the picture of the pour. The ride itself needs that picture as well.
test('the ride is never an empty screen, even before its picture has arrived', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.route('**/order-pour.webp', () => {});
  await page.goto('/');
  await rideTo(page, .2);
  await expect(stage(page)).toBeVisible();
  // The lightest and the darkest of 24 fields below the header. An empty screen has one color.
  const range = async () => page.evaluate(async shot => {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    const { width, height } = image, pen = new OffscreenCanvas(width, height).getContext('2d'), fields = [];
    pen.drawImage(image, 0, 0);
    for (let i = 0; i < 24; i++) {
      const { data } = pen.getImageData(i % 4 * width / 4, 100 + Math.floor(i / 4) * (height - 100) / 6, width / 4, (height - 100) / 6);
      fields.push(data.reduce((sum, value, at) => at % 4 < 3 ? sum + value : sum, 0) / data.length * 4 / 3);
    }
    return Math.max(...fields) - Math.min(...fields);
  }, (await page.screenshot()).toString('base64'));
  await expect.poll(range).toBeGreaterThan(30);
});

test('what shows through the ride can be pressed, and nothing else', async ({ page }) => {
  test.setTimeout(90_000);
  await openPaused(page, 390, 844);
  await rideTo(page, .3);
  await playUntil(page, '.ride-stage', 'has-ride');
  for (const share of [.3, .7, .84, .87, .9, .94]) {
    await rideTo(page, share);
    await play(page, 0);
    // The same moment with and without the ride. Where both look the same, the page behind can be seen.
    const withRide = await picture(page);
    const tag = await page.addStyleTag({ content: '.ride-stage { opacity: 0 }' });
    const without = await picture(page);
    await tag.evaluate(element => element.remove());
    const count = await page.evaluate(async sources => {
      const [one, two] = await Promise.all(sources.map(async source => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const context = new OffscreenCanvas(innerWidth, innerHeight).getContext('2d');
        context.drawImage(image, 0, 0);
        return (x, y) => context.getImageData(x, y, 1, 1).data;
      }));
      const count = { points: 0, seen: 0, seenButDead: 0, hiddenButAlive: 0 };
      for (let x = 7; x < innerWidth; x += 13) {
        for (let y = document.querySelector('.site-header').offsetHeight + 5; y < innerHeight; y += 13) {
          const [a, b] = [one(x, y), two(x, y)];
          const apart = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
          const ride = !!document.elementFromPoint(x, y).closest('.ride');
          count.points++;
          if (apart < 6) count.seen++;
          if (apart < 6 && ride) count.seenButDead++;
          if (apart > 60 && !ride) count.hiddenButAlive++;
        }
      }
      return count;
    }, [withRide, without].map(shot => shot.toString('base64')));
    const where = `${share * 100}% down the ride`;
    // The edge of the hole trembles a little, so the last few points right on it may go either way.
    expect(count.seenButDead / count.points, `seen but dead, ${where}`).toBeLessThan(.02);
    expect(count.hiddenButAlive, `hidden but alive, ${where}`).toBe(0);
    // While it is closed, a dark corner may match the dark page behind it by chance.
    if (share < .8) expect(count.seen / count.points, where).toBeLessThan(.01);
    if (share > .88) expect(count.seen, where).toBeGreaterThan(count.points / 2);
  }
});

test('the amber opens right on the glass in the picture', async ({ page }) => {
  // A stand-in picture with a dot in the middle of the glass. The ride and the pour behind it, which has a camera of
  // its own and normally wakes up after the arrival, draw nothing here.
  await page.route('**/order-pour.webp', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1900" height="828"><rect width="1900" height="828"/><circle cx="674" cy="480" r="22" fill="#f0f"/></svg>',
  }));
  await emptyRide(page);
  await page.route('**/orbit.js', route => route.fulfill({ contentType: 'text/javascript', body: 'export const startOrbit = () => null;' }));
  await openPaused(page);
  for (const [width, height] of [[1440, 900], [820, 1180], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await rideTo(page, .84);
    // The picture loads only when it comes near.
    await expect.poll(() => page.locator('[data-stage] img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    await play(page, 0);
    // Nothing else in the picture may be pink. The logo has a few such dots, where its red meets its blue.
    const bare = await page.addStyleTag({ content: '.ride-stage { opacity: 0 } .order-layout, .site-header { visibility: hidden }' });
    const shot = await picture(page);
    await bare.evaluate(tag => tag.remove());
    const apart = await page.evaluate(async source => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const context = new OffscreenCanvas(innerWidth, innerHeight).getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, innerWidth, innerHeight);
      const dot = { x: 0, y: 0, size: 0 };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 60 || data[i + 2] < 60 || data[i + 1] * 3 > data[i]) continue;
        dot.x += i / 4 % innerWidth;
        dot.y += Math.floor(i / 4 / innerWidth);
        dot.size++;
      }
      // The waves of the edge cancel out all the way around, so its middle is the middle of the hole.
      const edge = document.querySelector('.ride-stage').style.clipPath.match(/-?[\d.]+px -?[\d.]+px/g).slice(-73, -1);
      const middle = [0, 1].map(axis => edge.reduce((sum, point) => sum + parseFloat(point.split(' ')[axis]), 0) / edge.length);
      return Math.hypot(dot.x / dot.size - middle[0], dot.y / dot.size - middle[1]);
    }, shot.toString('base64'));
    expect(apart, `pixels between the hole and the glass at ${width}x${height}`).toBeLessThan(5);
  }
});

// On wide screens the ticket lies over the glass. It comes in only after the glass has been seen alone.
test('on a computer the order ticket takes no click before it can be seen', async ({ page }) => {
  await emptyRide(page);
  await openPaused(page, 1440, 900);
  const seen = [];
  for (const share of [.84, .86, .88, .9, .94, 1]) {
    await rideTo(page, share);
    await play(page, 0);
    const ticket = await page.locator('.order-body').evaluate(body => {
      const { left, top, width } = body.getBoundingClientRect();
      const points = Array.from({ length: 90 }, (_, i) => [left + width * (i % 9 + .5) / 9, top + 30 * Math.floor(i / 9) + 15]);
      return { shade: Number(getComputedStyle(body).opacity), alive: points.some(([x, y]) => body.contains(document.elementFromPoint(x, y))) };
    });
    seen.push(ticket.shade);
    if (ticket.shade < .3) expect(ticket.alive, `invisible but alive, ${share * 100}% down the ride`).toBe(false);
    if (ticket.shade > .9) expect(ticket.alive, `visible but dead, ${share * 100}% down the ride`).toBe(true);
  }
  expect(seen[0], 'the glass is alone at first').toBe(0);
  expect(seen.at(-1), 'then the ticket is there').toBe(1);
  // On paper there is no ride, wherever somebody stands when printing.
  await jump(page, 0);
  await play(page, 0);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.order-body')).toHaveCSS('opacity', '1');
});

test('links to the order form skip the ride and do not even load it', async ({ page }) => {
  const loaded = [];
  page.on('request', request => { if (/ride/.test(request.url())) loaded.push(request.url()); });
  await countFramesWithRide(page);
  const stood = async () => {
    await expect(async () => {
      const before = await page.evaluate(() => scrollY);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => scrollY)).toBe(before);
    }).toPass();
    expect(await page.evaluate(() => framesWithRide)).toBe(0);
    expect(loaded).toEqual([]);
  };
  await page.goto('/#custom-order');
  await expect(page.locator('#custom-order h2')).toBeInViewport();
  await stood();
  await hasArrived(page);
  await page.goto('about:blank');
  await page.goto('/');
  // Asked in the very moment of the tap: on a slow phone the next frame may already stand in the ride.
  expect(await page.getByRole('link', { name: 'Start a custom order' }).evaluate(link => {
    link.click();
    return getComputedStyle(document.querySelector('.ride-stage')).visibility;
  })).toBe('hidden');
  await expect(form(page)).toBeInViewport({ ratio: .5 });
  await stood();
  // A second tap while the first jump is still running.
  await jump(page, 0);
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  await page.waitForTimeout(150);
  await page.getByRole('link', { name: 'Find a store' }).click();
  await standsBelowHeader(page, '#visit');
  await stood();
  // From the bottom of the page into the ride, and out of it with a link in the header.
  await jump(page, await pageHeight(page));
  await expect(page.locator('.site-footer')).toBeInViewport();
  await rideTo(page, .3);
  await expect(stage(page)).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Custom Orders' }).click();
  await expect(page.locator('#custom-order h2')).toBeInViewport();
  await hasArrived(page);
});

test('the Tab key never lands on something the ride is covering', async ({ page }) => {
  // On a phone or tablet held upright, the browser's own scroll to the link would stop while the ride is half open.
  await page.setViewportSize({ width: 390, height: 844 });
  await emptyRide(page);
  await countFramesWithRide(page);
  await page.goto('/');
  for (const delay of [0, 120, 300]) await tabIntoOrder(page, delay);
  // And back again before the page stands still. It has to stay with the link in the cooler.
  await rideTo(page, -.1);
  await lastInCooler(page).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(lastInCooler(page)).toBeFocused();
  await page.waitForTimeout(1500);
  await expect(lastInCooler(page)).toBeInViewport({ ratio: 1 });
});

test('on a slow phone, quick taps and the Tab key arrive without a glimpse of the ride', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await emptyRide(page);
  await countFramesWithRide(page);
  await page.goto('/');
  // Keeps the page busy between any two frames, so every machine draws only a few pictures a second here.
  await page.evaluate(() => {
    (function busy() {
      const end = performance.now() + 150;
      while (performance.now() < end);
      requestAnimationFrame(busy);
    })();
  });
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  await page.getByRole('link', { name: 'Find a store' }).click();
  await standsBelowHeader(page, '#visit');
  expect(await page.evaluate(() => framesWithRide)).toBe(0);
  await tabIntoOrder(page, 300);
});

test('pausing takes the ride out of the page, resuming puts it back', async ({ page }) => {
  await page.goto('/');
  const withRide = await pageHeight(page);
  await expect(block(page)).toBeVisible();
  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect(block(page)).toBeHidden();
  expect(await page.evaluate(() => Math.round(document.querySelector('#custom-order').getBoundingClientRect().top
    - document.querySelector('#shelves').getBoundingClientRect().bottom)), 'the order section follows the cooler').toBe(0);
  await page.getByRole('button', { name: 'Resume motion' }).click();
  await expect(block(page)).toBeVisible();
  expect(await pageHeight(page)).toBe(withRide);
});

for (const [what, isOld] of [['WebGL 2', false], ['the CSS unit lvh', true]]) {
  test(`without ${what} there never is a ride`, async ({ page }) => {
    await page.addInitScript(old => {
      if (old) {
        const real = CSS.supports;
        CSS.supports = (...query) => !/lvh/.test(query) && real.apply(CSS, query);
      } else {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); };
      }
      // Looks at every change of the page, so a ride that comes and goes is seen too.
      window.hadRide = false;
      new MutationObserver(() => { hadRide ||= !!document.querySelector('.ride'); }).observe(document, { childList: true, subtree: true });
    }, isOld);
    await page.goto('/');
    await page.locator('#custom-order').scrollIntoViewIfNeeded();
    await expect(callShop(page)).toBeInViewport();
    expect(await page.evaluate(() => hadRide)).toBe(false);
  });
}

for (const [where, share, ...size] of [['at the cooler', -.2], ['at the cooler on a phone', -.2, 390, 844], ['inside the ride', .5]]) {
  test(`a ride that cannot start steps aside ${where}`, async ({ page }) => {
    await page.route('**/ride.js', route => route.fulfill({ contentType: 'text/javascript', body: 'export const startRide = () => null;' }));
    await openPaused(page, ...size);
    // The answer may come before we look, so the place is noted in the page, right where the scroll ends.
    await rideTo(page, share);
    const cooler = () => page.evaluate(() => Math.round(document.querySelector('#shelves').getBoundingClientRect().bottom));
    const before = await cooler();
    await expect(block(page)).toHaveCount(1);
    await expect.poll(async () => { await page.clock.fastForward(200); return block(page).count(); }).toBe(0);
    if (share < 0) expect(await cooler(), 'the cooler stays where it was').toBe(before);
    else await hasArrived(page);
  });
}

test('the ride survives when the device takes the graphics away', async ({ page }) => {
  await openPaused(page, 480, 640);
  await rideTo(page, .3);
  await playUntil(page, '.ride-stage', 'has-ride');
  // The wood at the top of the picture was drawn by the graphics card itself, so it does not come back on its own.
  const wood = async () => {
    await play(page, 0);
    return page.screenshot({ clip: { x: 0, y: 90, width: 480, height: 120 } });
  };
  const before = await wood();
  const graphics = await stage(page).locator('canvas').evaluateHandle(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context'));
  await graphics.evaluate(it => it.loseContext());
  await expect(stage(page)).not.toHaveClass(/has-ride/);
  // Scrolling on must not swap the still picture for an empty one.
  await rideTo(page, .35);
  await play(page, 0);
  await expect(stage(page)).not.toHaveClass(/has-ride/);
  await graphics.evaluate(it => it.restoreContext());
  await playUntil(page, '.ride-stage', 'has-ride');
  expect(await moves(page)).toBe(true);
  // Far away and back: a jump this far lands at once.
  await rideTo(page, .8);
  await play(page, 0);
  await rideTo(page, .3);
  expect(await difference(page, before, await wood())).toBeLessThan(8);
});
