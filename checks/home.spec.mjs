// What the home page has to do on a phone. Each check stands for something that once went wrong there.
import { test as plain } from '@playwright/test';
import { test, expect, opened, allowClipboard, expectCopied } from './shared.mjs';

const form = page => page.locator('[data-order-form]');
const status = page => page.locator('[data-order-status]');
const button = (page, name) => form(page).getByRole('button', { name });
const item = page => form(page).locator('[name=item]').first();

// The scroll space of the opening came with the script: on a slow phone everything below it jumped, and photos far down loaded at once.
for (const [width, height] of [[390, 844], [820, 1180], [1440, 900], [844, 390]]) {
  plain(`nothing jumps at ${width}x${height} when the script arrives late`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let arrive;
    const late = new Promise(done => { arrive = done; });
    await page.route('**/site.js', async route => { await late; await route.continue(); });
    await page.goto('/', { waitUntil: 'commit' });
    await page.locator('#visit').waitFor({ state: 'attached' });
    // Not document.fonts.ready: WebKit keeps that waiting until the page, and so the late script, has loaded.
    await page.evaluate(() => Promise.all(['800 1em "Barlow Condensed"', 'italic 1em "Instrument Serif"', '1em "DM Sans"'].map(font => document.fonts.load(font))));
    const places = () => page.evaluate(() => Object.fromEntries(['.hero', '#shelves'].map(name => {
      const box = document.querySelector(name).getBoundingClientRect();
      return [name, { top: Math.round(box.top), height: name === '.hero' ? Math.round(box.height) : 0 }];
    })));
    const before = await places();
    arrive();
    await page.locator('.journey.ready').waitFor({ state: 'attached' });
    const after = await places();
    for (const name of Object.keys(before)) {
      expect(Math.abs(after[name].top - before[name].top), `${name} moves`).toBeLessThanOrEqual(2);
      expect(Math.abs(after[name].height - before[name].height), `${name} grows`).toBeLessThanOrEqual(2);
    }
  });
}

// Messenger opens at once. "Paste it" was written below the screen.
for (const [name, words] of [['Email request', 'Send the draft from your mail app'], ['Use Messenger', 'Paste it into Messenger']]) {
  test(`after "${name}" the answer is on the screen`, async ({ page, context }) => {
    await allowClipboard(context);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/#pickup-request');
    await item(page).fill('Rye');
    await button(page, name).evaluate(el => scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight + 12, behavior: 'instant' }));
    await button(page, name).click();
    await expect(status(page)).toContainText(words);
    await expect(status(page)).toBeInViewport({ ratio: 1 });
  });
}

test('no field is so small that an iPhone zooms in on it', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter(field => parseFloat(getComputedStyle(field).fontSize) < 16).map(field => field.name || field.id))).toEqual([]);
  // Bigger words must still fit their fields, with 20px for the arrow, also on the smallest phones.
  for (const width of [320, 344, 360, 390]) {
    await page.setViewportSize({ width, height: 640 });
    const cut = await page.evaluate(async () => {
      const dialog = document.querySelector('#pair');
      if (!dialog.open) dialog.showModal();
      await document.fonts.ready;
      return [...dialog.querySelectorAll('select')].map(select => {
        const shown = getComputedStyle(select), pen = document.createElement('canvas').getContext('2d');
        pen.font = `${shown.fontWeight} ${shown.fontSize} ${shown.fontFamily}`;
        const words = Math.max(...[...select.options].map(option => pen.measureText(option.textContent).width));
        const room = select.clientWidth - parseFloat(shown.paddingLeft) - parseFloat(shown.paddingRight) - 20;
        return words > room + 1 ? `${select.id} needs ${Math.ceil(words)}px and has ${Math.floor(room)}px` : '';
      }).filter(Boolean);
    });
    expect(cut, `at ${width}px`).toEqual([]);
  }
});

// Files come late here, as on a slow phone.
const comeLate = (page, waits) => page.route('**/*', async route => {
  const { pathname } = new URL(route.request().url());
  const [, wait = 0] = waits.find(([files]) => files.test(pathname)) || [];
  await (wait instanceof Promise ? wait : new Promise(done => setTimeout(done, wait)));
  await route.continue();
});
// Waits until the page has not moved for three looks in a row.
const standsStill = async page => {
  // On a busy machine WebKit pauses before the last notch of a wheel, once for half a second.
  for (let same = 0, last = NaN; same < 6;) {
    await page.waitForTimeout(150);
    const now = await page.evaluate(() => scrollY);
    same = now === last ? same + 1 : 0;
    last = now;
  }
};
const offBy = page => page.evaluate(() => {
  const here = scrollY;
  document.querySelector(':target').scrollIntoView({ behavior: 'instant' });
  return Math.abs(scrollY - here);
});
// A page opened at one of its parts still grows while it loads. In WebKit it glided to where the part was at first and stopped
// there, up to a screen away.
test.describe('opened at one of its parts, with motion on', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });
  const behavior = page => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  for (const address of ['/#visit', '/?pickup=hiller#pickup-request', '/#shelves']) {
    test(`a slow phone stops in the right place for ${address}`, async ({ page }) => {
      let arrive;
      const late = new Promise(done => { arrive = done; });
      await comeLate(page, [[/\.css$/, 500], [/\.js$/, 300], [/\.woff2$/, 1200], [/\.(webp|jpg|png)$/, late]]);
      await page.goto(address, { waitUntil: 'commit' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
      expect(await behavior(page), 'while it loads it jumps').toBe('auto');
      await page.waitForTimeout(1500);
      arrive();
      await page.waitForLoadState('load');
      await page.waitForTimeout(700);
      expect(await behavior(page), 'then links glide again').toBe('smooth');
      expect(await offBy(page), 'pixels away from the right place').toBeLessThan(13);
    });
  }
  test.describe('and scrolled by hand', () => {
    test.use({ isMobile: false, hasTouch: false });   // on a phone WebKit's test browser has no wheel
    test('whoever has moved on is left alone', async ({ page }) => {
      let arrive;
      const late = new Promise(done => { arrive = done; });
      await comeLate(page, [[/\.(webp|jpg|png)$/, late]]);
      await page.goto('/#visit', { waitUntil: 'commit' });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1000);
      await standsStill(page);
      await page.mouse.move(200, 400);
      await page.mouse.wheel(0, -1500);
      await standsStill(page);
      const chosen = await page.evaluate(() => scrollY);
      expect(await page.evaluate(() => document.querySelector('#visit').getBoundingClientRect().top)).toBeGreaterThan(900);
      arrive();
      await page.waitForLoadState('load');
      await standsStill(page);
      expect(Math.abs(await page.evaluate(() => scrollY) - chosen), 'pixels moved when the page had loaded').toBeLessThan(80);
    });
  });
});

// WebKit runs the scripts before the style sheets are here. The script waits for them, but never for one that has failed.
// The plain test, because a file that fails is reported in the console, and ours takes that for a fault.
plain('a style sheet that fails does not take the order form with it', async ({ page }) => {
  // It has failed long before the script asks for it, in a browser that keeps nothing of a sheet that failed.
  await comeLate(page, [[/\.js$/, 400]]);
  await page.addInitScript(() => {
    const { get } = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'sheet');
    Object.defineProperty(HTMLLinkElement.prototype, 'sheet', { get() { return /finale|lakes/.test(this.href) ? null : get.call(this); } });
  });
  await page.route(/\/(finale|lakes)\.css$/, route => route.abort());
  await page.goto('/');
  await expect(page.locator('[data-order-form]')).toBeVisible();
});

// The bigger fields stand under each other on the narrowest phones. The guide must still end with its button, not with its advice.
test('the drink guide shows its button on the smallest phones', async ({ page }) => {
  await page.goto('/');
  for (const width of [343, 320]) {
    await page.setViewportSize({ width, height: 545 });
    if (width === 343) await page.getByRole('button', { name: 'Find my pour' }).click();
    for (const drink of ['spirits', 'beer', 'wine']) for (const flavor of [0, 1, 2]) {
      await page.locator('#drink').selectOption(drink);
      await page.locator('#flavor').selectOption({ index: flavor });
      await expect(page.getByRole('link', { name: 'Add to pickup request' }), `${drink}, flavor ${flavor} at ${width}px`).toBeInViewport({ ratio: .95 });
    }
  }
});

test.describe('with the planets moving', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });
  // How bright the opening is below its words, as a share of the still picture. Black where a planet is missing.
  const brightness = async page => {
    const seen = await page.screenshot();
    const tag = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' });
    const still = await page.screenshot();
    await tag.evaluate(style => style.remove());
    return page.evaluate(async shots => {
      const [drawn, picture] = await Promise.all(shots.map(async shot => {
        const image = new Image();
        image.src = `data:image/png;base64,${shot}`;
        await image.decode();
        const { width, height } = image, pen = new OffscreenCanvas(width, height).getContext('2d');
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, height * .35, width, height * .55).data.reduce((sum, value, i) => i % 4 < 3 ? sum + value : sum, 0);
      }));
      return drawn / picture;
    }, [seen, still].map(shot => shot.toString('base64')));
  };
  // WebKit refuses a picture that it is decoding at that moment. The opening stayed black then, on slow phones nearly always.
  test('pictures that arrive late still get into the planet', async ({ page }) => {
    await comeLate(page, [[/\.(webp|jpg|png)$/, 1200]]);
    await page.goto('/');
    await expect(page.locator('.hero-visual')).toHaveClass(/has-liquid/, { timeout: 30_000 });
    await page.waitForTimeout(300);
    expect(await brightness(page)).toBeGreaterThan(.8);
  });
  test('a picture the browser refuses at first gets into the planet with a later try', async ({ page }) => {
    await page.addInitScript(() => {
      const { texImage2D, getError } = WebGLRenderingContext.prototype, refused = new Set();
      let error = 0;
      WebGLRenderingContext.prototype.texImage2D = function (...rest) {
        const { currentSrc } = rest.at(-1) || {};
        if (!currentSrc || refused.has(currentSrc)) return texImage2D.apply(this, rest);
        refused.add(currentSrc);
        error = this.INVALID_VALUE;
      };
      WebGLRenderingContext.prototype.getError = function () {
        const first = error || getError.call(this);
        error = 0;
        return first;
      };
    });
    await page.goto('/');
    await expect(page.locator('.hero-visual')).toHaveClass(/has-liquid/, { timeout: 30_000 });
    await page.waitForTimeout(300);
    expect(await brightness(page)).toBeGreaterThan(.8);
  });
  test.describe('in the engine of every iPhone browser', () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    test('the bar, the order scene, the map and the shop lights get every refused picture with a later try', async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript(() => {
        // Every scene refuses each of its pictures once.
        const { getError } = WebGL2RenderingContext.prototype, errors = new WeakMap();
        window.waiting = new Set();
        window.taken = new Set();
        for (const name of ['texImage2D', 'texSubImage2D']) {
          const real = WebGL2RenderingContext.prototype[name];
          WebGL2RenderingContext.prototype[name] = function (...rest) {
            const picture = rest.at(-1);
            if (!(picture instanceof HTMLImageElement)) return real.apply(this, rest);
            const key = `${this.canvas.className || this.canvas.id || this.canvas.parentElement?.className} ${picture.currentSrc.split('/').pop()}`;
            if (taken.has(key) || waiting.has(key)) {
              waiting.delete(key);
              taken.add(key);
              return real.apply(this, rest);
            }
            waiting.add(key);
            errors.set(this, this.INVALID_VALUE);
          };
        }
        WebGL2RenderingContext.prototype.getError = function () {
          const first = errors.get(this) || getError.call(this);
          errors.delete(this);
          return first;
        };
      });
      await page.goto('/');
      // The shop at the end of the page, where all is lit: half lit, its lights never take over while somebody looks.
      for (const [section, ready] of [['#shelves', '.cooler.has-bar'], ['#custom-order', '.order-world.has-scene'], ['#visit', '.lakes-board.is-live'], ['footer', '.arrival.has-lights']]) {
        await page.locator(section).evaluate(part => part.scrollIntoView({ behavior: 'instant' }));
        await expect(page.locator(ready), `${section} has its scene`).toHaveCount(1, { timeout: 30_000 });
      }
      await expect.poll(() => page.evaluate(() => [...waiting]), 'pictures that never arrived').toEqual([]);
      expect(await page.evaluate(() => taken.size), 'pictures handed over with the second try').toBeGreaterThan(12);
    });
  });
  // The drawing kept the upright picture until the wide one had arrived, and pulled it into an egg.
  test('a phone turned sideways shows a still planet until the wide picture is there', async ({ page }) => {
    test.setTimeout(90_000);
    let arrive;
    const late = new Promise(done => { arrive = done; });
    await page.route('**/hero-wide.webp', async route => { await late; await route.continue(); });
    await page.goto('/');
    const planet = page.locator('.hero-visual');
    await expect(planet).toHaveClass(/has-liquid/, { timeout: 30_000 });
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(planet).not.toHaveClass(/has-liquid/);
    arrive();
    await expect(planet).toHaveClass(/has-liquid/, { timeout: 30_000 });
  });
});

for (const [name, breakIt] of [
  ['is missing', () => { Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }); }],
  ['refuses, as in browsers inside Android apps', () => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('refused', 'NotAllowedError')); }],
]) {
  test(`the order is still copied for Messenger when the newer clipboard ${name}`, async ({ page, context }) => {
    await allowClipboard(context);
    await page.addInitScript(() => { window.realClipboard = navigator.clipboard; });
    await page.addInitScript(breakIt);
    await page.goto('/');
    await item(page).fill('Zebra rye');
    await button(page, 'Use Messenger').click();
    await expect(status(page)).toContainText('Request copied');
    expect(await opened(page)).toBe('https://m.me/planetbeveragewb');
    expect(await page.evaluate(() => Clipboard.prototype.readText.call(window.realClipboard))).toContain('Zebra rye');
  });
}

test('when nothing can copy, the request is there to copy by hand', async ({ page }) => {
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('refused', 'NotAllowedError')); document.execCommand = () => false; });
  await page.goto('/');
  await item(page).fill('Zebra rye');
  await button(page, 'Use Messenger').click();
  await expect(status(page)).toContainText('Copy the request below');
  await expect(form(page).locator('[data-order-preview]')).toBeFocused();
  expect(await opened(page)).toBeUndefined();
});

test('a store from a link is chosen, and never replaces what the customer chose', async ({ page }) => {
  const pickup = form(page).locator('[name=pickup]');
  for (const [address, store] of [['/?pickup=walton-4289#pickup-request', 'walton-4289'], ['/?pickup=hiller&fbclid=x#pickup-request', 'hiller'], ['/?pickup=elsewhere#pickup-request', 'any'], ['/#pickup-request', 'any']]) {
    await page.goto('about:blank');
    await page.goto(address);
    await expect(pickup, address).toHaveValue(store);
  }
  // Safari puts a customer's earlier answers back before the script runs, Chrome does it afterwards. This copies Safari.
  await page.addInitScript(() => new MutationObserver((changes, watcher) => {
    const field = document.querySelector('[data-order-form] [name=pickup]');
    if (field?.options.length !== 4) return;
    field.value = 'walton-4290';
    watcher.disconnect();
  }).observe(document, { childList: true, subtree: true }));
  await page.goto('/?pickup=hiller#pickup-request');
  await expect(pickup).toHaveValue('walton-4290');
});

test('a half-written request waits for the customer, a finished one does not come back', async ({ page }) => {
  const order = () => form(page).evaluate(form => [...new FormData(form)].map(([name, value]) => `${name}=${value}`).join(' | '));
  await page.goto('/#pickup-request');
  await form(page).locator('[name=item]').fill('Bourbon, small batch');
  await form(page).locator('[name=quantity]').fill('2');
  await form(page).getByRole('button', { name: 'Add another item' }).click();
  await form(page).locator('[name=item]').nth(1).fill('Riesling');
  await form(page).locator('[name=quantity]').nth(1).fill('6');
  await form(page).locator('[name=category]').selectOption('wine');
  await form(page).locator('[name=pickup]').selectOption('hiller');
  await form(page).locator('[name=notes]').fill('For Friday\nplease');
  const written = store => `pickup=${store} | category=wine | item=Bourbon, small batch | quantity=2 | item=Riesling | quantity=6 | notes=For Friday\nplease`;
  expect((await order()).replaceAll('\r', '')).toBe(written('hiller'));

  await page.goto('/privacy/');
  await page.goto('/');
  expect((await order()).replaceAll('\r', ''), 'after a look at another page').toBe(written('hiller'));
  await page.goto('/privacy/');
  await page.goBack();
  expect((await order()).replaceAll('\r', ''), 'after Back').toBe(written('hiller'));
  await page.reload();
  expect((await order()).replaceAll('\r', ''), 'after loading the page again').toBe(written('hiller'));
  await page.goto('/stores/walton-4289/');
  await page.goto('/?pickup=walton-4289#pickup-request');
  expect((await order()).replaceAll('\r', ''), 'the store of the link counts, it was chosen last').toBe(written('walton-4289'));
  await expect(page.locator('#custom-order'), 'the light of the category').toHaveAttribute('data-theme', 'wine');

  await form(page).getByRole('button', { name: 'Email request' }).click();
  expect(await opened(page)).toContain('Riesling');
  await page.goto('/privacy/');
  await page.goto('/');
  expect(await order(), 'handed over, so nobody orders twice').toBe('pickup=any | category= | item= | quantity=1 | notes=');
});

test('a phone that drops the page in the background keeps the request', async ({ page }) => {
  await page.goto('/#pickup-request');
  await form(page).locator('[name=item]').fill('Bourbon');
  // Phones drop a page that is out of sight without telling it. The last thing it hears is that it is out of sight.
  const kept = await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    return sessionStorage.getItem('planet-order');
  });
  expect(kept).toContain('Bourbon');
});

test('the order form shows only once it can send', async ({ page }) => {
  // If the script stops half-way, a visible form would put the customer's words in the page address and send nothing.
  await page.addInitScript(() => {
    const listen = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      if (type === 'submit' && this.matches?.('[data-order-form]')) window.hiddenUntilThen = this.hidden;
      return listen.call(this, type, ...rest);
    };
  });
  await page.goto('/');
  await expect(form(page)).toBeVisible();
  expect(await page.evaluate(() => window.hiddenUntilThen)).toBe(true);
});

// The ring took the color of the button's own words, which on these buttons is the color of what lies behind them.
test('the keyboard ring shows on the amber and dark buttons', async ({ page }) => {
  await page.goto('/');
  const ring = async (target, behind) => {
    await page.keyboard.press('Shift');   // so the browser knows that a keyboard is in use
    await target.focus();
    const ratio = await target.evaluate((el, behind) => {
      const light = color => color.match(/[\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
      const shown = getComputedStyle(el), [a, b] = [light(shown.outlineColor), light(behind)].sort((x, y) => y - x);
      return shown.outlineStyle === 'none' ? 0 : (a + .05) / (b + .05);
    }, behind);
    expect(ratio).toBeGreaterThan(3);
  };
  await ring(page.getByRole('link', { name: 'Start a custom order' }), 'rgb(16, 13, 11)');
  await ring(button(page, 'Email request'), 'rgb(255, 246, 230)');
  await page.getByRole('button', { name: 'Find my pour' }).click();
  await ring(page.getByRole('link', { name: 'Add to pickup request' }), 'rgb(25, 19, 17)');
});

test('a phone loads its own planets, and the first one before the others', async ({ page }) => {
  const loads = [];
  page.on('requestfinished', request => { if (/-(mobile|wide|world)\.webp$/.test(request.url())) loads.push([request.url().split('/').pop(), request.timing()]); });
  await page.goto('/', { waitUntil: 'load' });
  await expect.poll(() => loads.length).toBeGreaterThanOrEqual(3);
  await page.waitForTimeout(500);
  expect(loads.map(([name]) => name).sort()).toEqual(['beer-world-mobile.webp', 'hero-mobile.webp', 'wine-world-mobile.webp']);
  const started = Object.fromEntries(loads.map(([name, timing]) => [name, timing.startTime]));
  const first = loads.find(([name]) => name === 'hero-mobile.webp')[1];
  for (const name of ['beer-world-mobile.webp', 'wine-world-mobile.webp']) expect(started[name], name).toBeGreaterThanOrEqual(first.startTime + Math.max(0, first.responseEnd) - 2);
});

test('the menu opened by keyboard leads into its own links', async ({ page }) => {
  await page.goto('/');
  await page.locator('.menu-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => Boolean(document.activeElement.closest('.site-nav')))).toBe(true);
});
