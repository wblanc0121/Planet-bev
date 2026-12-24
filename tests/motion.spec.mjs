// The site as most customers see it: with every animation running.
import { test, expect, form, items, jump, playSection, sizes, fillOrder, expectOrderEmail } from './shop.mjs';
import { openPaused, playUntil, picture, play, moves, noticed, difference, outline } from './clock.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const motion = page => page.locator('html').getAttribute('data-motion');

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

// The owner's choice: planets stay in one spot at one size, also while one turns into the next, and the scroll is short.
const still = async page => {
  const stills = await page.addStyleTag({
    content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }',
  });
  const shot = await picture(page);
  await stills.evaluate(tag => tag.remove());
  return shot;
};

test('planets at rest stay exactly on their still pictures', async ({ page }) => {
  await openPaused(page);
  await playUntil(page, '.hero-visual', 'has-liquid');
  expect(await page.evaluate(() => document.querySelector('.journey').offsetHeight / innerHeight)).toBeCloseTo(2.55, 1);
  for (const share of [0, .5, 1]) {
    await playSection(page, '#top', share);
    await play(page, 0);   // the jump settles first, and the bar, which prepares itself after it, lets go of the graphics chip
    await playUntil(page, '.hero-visual', 'has-liquid');   // until its photograph is decoded, a planet is not drawn
    // Four moments of one whole swing of the wine, the slowest movement. A single one would hang on when it is taken.
    const drawn = [];
    for (let moment = 0; moment < 4; moment++) {
      await page.clock.fastForward(940);
      drawn.push(await picture(page));
    }
    expect(await difference(page, await still(page), ...drawn), `${Math.round(share * 100)}% down the opening`).toBeLessThan(2.5);
  }
});

// In between, the colours are stirred into each other, so only the edge of the planet can tell whether it stays where it is. In
// the pictures the planets lie up to three pixels apart, so it has to be on the way from the one place to the next.
test('the planet keeps its place and size while its colours are stirred', async ({ page }) => {
  test.slow();
  await openPaused(page, 1200, 640);   // the whole planet is in sight
  await playUntil(page, '.hero-visual', 'has-swirl');
  // Without the words, and without the slow growth of the whole opening on the way down.
  await page.addStyleTag({ content: `.site-header, .hero-layout { visibility: hidden } .hero-visual::after { display: none !important }
    .hero-visual, .hero-art { transform: none !important; scale: none !important; translate: none !important }` });
  const go = async share => {
    await playSection(page, '#top', share);
    await play(page, 0);
    await playUntil(page, '.hero-visual', 'has-liquid');
  };
  const rest = [];
  for (const share of [0, .5, 1]) {
    await go(share);
    rest.push(await outline(page, await still(page)));
  }
  const off = async () => {
    const drawn = await outline(page, await picture(page));
    const [beer, wine] = await page.evaluate(() => [...document.querySelectorAll('.hero-art')].slice(1).map(frame => Number(frame.style.opacity)));
    const place = rest[0].map((from, i) => from + (rest[1][i] - from) * beer + (rest[2][i] - rest[1][i]) * wine);
    return Math.max(Math.hypot(drawn[0] - place[0], drawn[1] - place[1]), Math.abs(drawn[2] - place[2]));
  };
  for (const share of [.28, .33, .39, .6, .67, .72]) {
    await go(share);
    expect(await off(), `pixels off, ${Math.round(share * 100)}% down the opening`).toBeLessThan(2.5);
  }
  // Would it notice? A planet that is 4 pixels off, and one that is 1.5 % bigger.
  for (const mistake of ['translate: 4px', 'translate: 0 -4px', 'scale: 1.015; transform-origin: 67.7% 49.5%']) {
    const tag = await page.addStyleTag({ content: `.hero-liquid { ${mistake} }` });
    expect(await off(), mistake).toBeGreaterThan(3);
    await tag.evaluate(style => style.remove());
  }
});

// A preparation holds up the page for a moment. In the middle of a change everybody would see it.
test('no scene prepares itself while words are on their way', async ({ page }) => {
  await page.goto('/');
  const waited = await page.evaluate(async () => {
    const { calm } = await import('./voyage.js');
    const word = document.body.appendChild(document.createElement('i'));
    word.style.cssText = 'position: fixed; opacity: 0; transition: opacity 1.5s';
    word.offsetWidth;   // the browser has to see it at 0 first
    word.style.opacity = 1;
    const from = performance.now();
    await calm(() => false, 0);
    return performance.now() - from;
  });
  expect(waited).toBeGreaterThan(1400);
});

// The first swipe already comes close to the bar. Words and planet stood still for a second and more while it prepared itself.
test('after the first swipe on a phone the words change before the bar begins', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/');
  const changing = await page.evaluate(() => new Promise(done => {
    const stage = document.querySelector('.cooler-stage');
    new MutationObserver((changes, watch) => {
      if (!stage.querySelector('.cooler-canvas')) return;
      watch.disconnect();
      done(document.getAnimations().filter(one => one instanceof CSSTransition && one.effect.target.closest('.hero')).length);
    }).observe(stage, { childList: true });
    scrollTo({ top: 515, behavior: 'instant' });
  }));
  expect(changing, 'words on their way when the bar begins').toBe(0);
  await expect(page.getByRole('heading', { level: 1, name: scenes[1].words[0] })).toBeInViewport();
});

// The bar was told where the page stands only while it moved. Whoever stopped before the scene was ready looked at a dark bar.
test('the bar is lit for somebody who stops where only its top is in sight', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => scrollTo({ top: document.querySelector('#shelves').getBoundingClientRect().top + scrollY - innerHeight * .4, behavior: 'instant' }));
  await expect(page.locator('.cooler')).toHaveClass(/has-bar/, { timeout: 30_000 });
  const light = async () => page.evaluate(async shot => {
    const image = new Image();
    image.src = `data:image/png;base64,${shot}`;
    await image.decode();
    // The coolers at the far end of the bar shine in this strip.
    const pen = new OffscreenCanvas(innerWidth, 100).getContext('2d');
    pen.drawImage(image, 0, -document.querySelector('#shelves').getBoundingClientRect().top - 215);
    const { data } = pen.getImageData(0, 0, innerWidth, 100);
    return data.reduce((sum, value, i) => i % 4 < 3 ? sum + value : sum, 0) / data.length * 4 / 3;
  }, (await page.screenshot()).toString('base64'));
  await expect.poll(light, { timeout: 15_000 }).toBeGreaterThan(30);
});

// The browser translates the program of the bar beside the page. Its first drawing after that holds the page up, so by then
// somebody may be swiping. Here the program is ready in the very moment of a swipe.
test('a swipe does not wait for the first drawing of the bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    const READY = 0x91B1, own = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...all) {
      const gl = own.apply(this, all);
      if (!gl || this.className !== 'cooler-canvas' || gl.held) return gl;
      const { getExtension, getProgramParameter, drawArrays } = gl;
      gl.held = true;
      gl.getExtension = name => name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: READY } : getExtension.call(gl, name);
      gl.getProgramParameter = (program, what) => {
        if (what !== READY) return getProgramParameter.call(gl, program, what);
        window.asked = true;
        return !!window.swiped;
      };
      gl.drawArrays = (...rest) => {
        window.drawn ??= { world: document.querySelector('.hero').dataset.world,
          ways: document.getAnimations().filter(one => one instanceof CSSTransition && one.effect.target.closest('.hero')).length };
        drawArrays.apply(gl, rest);
      };
      return gl;
    };
  });
  await page.goto('/');
  await page.waitForFunction(() => window.asked, null, { timeout: 30_000 });
  await page.evaluate(() => { window.swiped = true; scrollTo({ top: 515, behavior: 'instant' }); });
  await page.waitForFunction(() => window.drawn, null, { timeout: 30_000 });
  expect(await page.evaluate(() => window.drawn), 'the opening when the bar draws for the first time').toEqual({ world: 'beer', ways: 0 });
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

// Fresh eyes saw it on December 24: the cut glass and the ice bent like jelly, and the stream was a zigzag. Glass does not wobble.
test('in the pour only the whiskey moves, not the glass or the ice', async ({ page }) => {
  await openPaused(page, 1040, 600);
  await playSection(page, '#custom-order', 0);
  await playUntil(page, '[data-stage]', 'has-scene');
  await page.addStyleTag({ content: '.order-layout, .site-header { visibility: hidden }' });
  await play(page, 6);   // the picture that says where the whiskey is comes after the photograph
  const moments = [];
  for (let moment = 0; moment < 4; moment++) moments.push(...await play(page, 1));
  // How many pixels of a part change between the moments, in percent. The parts are measured in the photograph.
  const changes = part => page.evaluate(async ([sources, [left, top, right, bottom]]) => {
    const photo = document.querySelector('[data-stage] img'), box = photo.getBoundingClientRect();
    const scale = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight), anchor = parseFloat(getComputedStyle(photo).objectPosition) / 100;
    const from = [box.x + (box.width - photo.naturalWidth * scale) * anchor, box.y + (box.height - photo.naturalHeight * scale) / 2];
    const area = [from[0] + left * scale, from[1] + top * scale, (right - left) * scale, (bottom - top) * scale].map(Math.round);
    const seen = await Promise.all(sources.map(async source => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
      pen.drawImage(image, 0, 0);
      return pen.getImageData(...area).data;
    }));
    let moved = 0;
    for (let i = 0; i < seen[0].length; i += 4) {
      const values = seen.map(data => data[i] + data[i + 1] + data[i + 2]);
      if (Math.max(...values) - Math.min(...values) > 36) moved++;
    }
    return moved / (seen[0].length / 4) * 100;
  }, [moments.map(picture => picture.toString('base64')), part]);
  expect(await changes([655, 110, 720, 210]), 'the stream').toBeGreaterThan(15);
  expect(await changes([720, 330, 820, 420]), 'the ice').toBeLessThan(2);
  expect(await changes([448, 430, 474, 600]), 'the cut glass').toBeLessThan(2);
});

// The owner found an earlier version laggy on his computer. Scenes were drawn again and again where nothing moved or where
// nobody could see them. So each has a limit for a second in which nobody scrolls, and out of sight none draws at all.
const limits = {
  '.hero-liquid': 34, '.cooler canvas': 34, '#order-canvas': 34, '.lakes-board canvas': 23, '.arrival-shop canvas': 14,
};
for (const [version, address, pour] of [
  ['', '/', 'has-scene'], [', also with the camera flight', '/?drone', 'has-flight'],
]) test(`at rest every scene draws little, and not where nobody sees it${version}`, async ({ page }) => {
  test.slow();   // it visits every part of the page and lets it come to rest
  await page.addInitScript(() => {
    window.drawings = new Map();
    for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) for (const name of ['drawArrays', 'drawElements']) {
      const draw = prototype[name];
      prototype[name] = function (...all) {
        if (!drawings.has(this.canvas)) drawings.set(this.canvas, new Set());
        drawings.get(this.canvas).add(performance.now());
        draw.apply(this, all);
      };
    }
  });
  await openPaused(page, 1000, 640, address);
  await playUntil(page, '.hero-visual', 'has-swirl');
  const seen = {};
  for (const [place, section, share, scene, ready] of [
    // The flight gets ready during a long look at the opening.
    ['whiskey', '#top', 0, version && '[data-stage]', pour], ['the change to beer', '#top', .335], ['wine', '#top', .95, '[data-stage]', pour],
    ['the bar', '#shelves', .1, '.cooler', 'has-bar'],
    ['the way to the order form', '#custom-order', -.45, '[data-stage]', pour], ['the order form', '#custom-order', .5, '[data-stage]', pour],
    ['the map', '#visit', 0, '.lakes-board', 'is-live'], ['the shop at night', '.arrival', 1, '.arrival', 'has-lights'],
  ]) {
    await playSection(page, section, share);
    await noticed(page);
    if (scene) await playUntil(page, scene, ready);
    // Lights, lamps and drinks come to rest, and the camera lands. Each step counts as a tenth of a second at most.
    // Only the bar gets every frame: long ones look like a slow computer to it, and there it rests altogether in the end.
    for (let step = 0; step < (section === '#custom-order' ? 45 : 20); step++) await page.clock[section === '#shelves' ? 'runFor' : 'fastForward'](200);
    await page.evaluate(() => drawings.clear());
    await page.clock.runFor(1000);
    const counted = await page.evaluate(names => names.map(name => {
      const canvas = document.querySelector(name), box = canvas?.getBoundingClientRect();
      const rows = box ? Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top)) / innerHeight : 0;
      return [name, drawings.get(canvas)?.size ?? 0, rows];
    }), Object.keys(limits));
    for (const [name, times, rows] of counted) {
      if (rows === 0) expect(times, `${place}: ${name} is out of sight`).toBeLessThan(3);   // one that gets ready there draws once
      else expect(times, `${place}: drawings of ${name} in a second`).toBeLessThanOrEqual(limits[name]);
      if (times) seen[name] = Math.max(times, seen[name] ?? 0);
    }
  }
  expect(Object.keys(seen).sort(), 'every scene has drawn something').toEqual(Object.keys(limits).sort());
});

test('the planet follows the mouse', async ({ page }) => {
  await page.goto('/');
  const shift = () => page.locator('.hero').evaluate(hero => parseFloat(hero.style.getPropertyValue('--hero-x')) || 0);
  await page.mouse.move(1150, 300);
  await expect.poll(shift).toBeGreaterThan(5);
  await page.mouse.move(100, 300);
  await expect.poll(shift).toBeLessThan(-5);
});

test('the planets rest while the drink guide is open', async ({ page }) => {
  await openPaused(page);
  await playUntil(page, '.hero-visual', 'has-liquid');
  await page.getByRole('button', { name: 'Find my pour' }).click();
  await play(page, 2);
  expect(await moves(page), 'behind the guide').toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pair')).toBeHidden();
  expect(await moves(page), 'after it').toBe(true);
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
