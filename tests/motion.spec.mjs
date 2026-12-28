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
  // WebKit unpacks a picture only when it is shown, and until then the planet below shows through.
  await page.evaluate(() => Promise.all([...document.querySelectorAll('.hero-visual img')].map(image => image.decode())));
  await noticed(page);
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

// The beer came as a blunt white stump, as thick as the ring. Now golden tongues run ahead, and the foam follows on the upper side.
test('beer runs into the whiskey ahead of its foam, the same from above and from below', async ({ page }) => {
  test.slow();
  await openPaused(page, 1200, 640);
  await playUntil(page, '.hero-visual', 'has-swirl');
  await page.addStyleTag({ content: `.site-header, .hero-layout { visibility: hidden } .hero-visual::after { display: none !important }
    .hero-visual, .hero-art { transform: none !important; scale: none !important; translate: none !important }` });
  const go = async share => {
    await playSection(page, '#top', share);
    await play(page, 0);
    await playUntil(page, '.hero-visual', 'has-liquid');
    // Around the front, how much of the thickness of the ring is white at most, and how much is golden.
    return page.evaluate(async shot => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const pen = new OffscreenCanvas(innerWidth, innerHeight).getContext('2d');
      pen.drawImage(image, 0, 0);
      const box = document.querySelector('.hero-liquid').getBoundingClientRect(), art = document.querySelectorAll('.hero-art img')[1];
      const fade = Number(document.querySelectorAll('.hero-art')[1].style.opacity), wide = art.naturalWidth, high = art.naturalHeight;
      const scale = Math.max(box.width / wide, box.height / high), [left, top] = getComputedStyle(art).objectPosition.split(' ').map(part => parseFloat(part) / 100);
      const x0 = box.left + (box.width - wide * scale) * left + .6787 * wide * scale, y0 = box.top + (box.height - high * scale) * top + (1 - .5058) * high * scale, r = .4087 * high * scale;
      const t = Math.min(1, Math.max(0, (fade - .08) / .28)), sag = .3 * t * t * (3 - 2 * t), front = 1.05 - 2.1 * (fade - .1) / .32;
      let white = 0, gold = 0;
      for (let off = -.12; off < .2; off += .01) {
        const x = front + off, y = -.13 + .36 * x + .045 * x * x - sag * Math.exp(-(((x - .22) / .5) ** 2)) * Math.max(0, 1 - x * x);
        const { data } = pen.getImageData(Math.round(x0 + x * r), Math.round(y0 - (y + .11) * r), 1, Math.round(.2 * r)), all = data.length / 4;
        let pale = 0, golden = 0;
        for (let i = 0; i < data.length; i += 4) {
          pale += Math.min(data[i], data[i + 1], data[i + 2]) > 150;
          golden += data[i] > 130 && data[i + 1] > .55 * data[i] && data[i + 2] < .5 * data[i];
        }
        white = Math.max(white, pale / all);
        gold = Math.max(gold, golden / all);
      }
      return { fade, white, gold };
    }, (await picture(page)).toString('base64'));
  };
  const down = [];
  for (const share of [.28, .295, .31]) {
    const seen = await go(share);
    down.push(seen);
    expect(seen.fade, 'the front is on the planet').toBeGreaterThan(.14);
    expect(seen.fade, 'the front is on the planet').toBeLessThan(.4);
    expect(seen.white, `white across the ring, ${Math.round(seen.fade * 100)}% into the change`).toBeLessThan(.5);
    expect(seen.gold, 'golden across the ring').toBeGreaterThan(.4);
  }
  await go(.5);
  const again = await go(.295);
  expect(again.fade).toBe(down[1].fade);
  expect(Math.abs(again.white - down[1].white), 'from below').toBeLessThan(.08);
});

// A preparation holds up the page for a moment. In the middle of a change everybody would see it.
// Unless they are out of sight: after a glide the pour waited until the headline of the opening, a page above, had faded in.
test('no scene prepares itself while words are on their way', async ({ page }) => {
  await page.goto('/');
  const waited = (place, seconds) => page.evaluate(async ([place, seconds]) => {
    const { calm } = await import('./voyage.js');
    const word = document.body.appendChild(document.createElement('i'));
    word.textContent = 'In orbit.';
    word.style.cssText = `position: fixed; left: 0; ${place}; opacity: 0; transition: opacity ${seconds}s`;
    word.offsetWidth;   // the browser has to see it at 0 first
    word.style.opacity = 1;
    const from = performance.now();
    await calm(() => false, 0);
    const time = performance.now() - from;
    word.remove();
    return time;
  }, [place, seconds]);
  expect(await waited('top: 40%', 1.5), 'in sight').toBeGreaterThan(1400);
  expect(await waited('bottom: 101%', 9), 'above the window').toBeLessThan(7000);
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

// Unpacking a picture for the graphics chip holds up the page. In a glide everybody sees that, and while somebody types the letters come
// late. What the page passes, and what lies below the end of the glide, has time.
test('nothing is unpacked out of sight while the page glides to the order form, nor while somebody types there', async ({ page }) => {
  test.slow();   // two scenes get ready first
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-swirl/, { timeout: 30_000 });
  await page.evaluate(() => {
    window.unpacked = [];
    for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const { texImage2D } = prototype;
      prototype.texImage2D = function (...all) {
        const picture = all.at(-1);
        if ((picture instanceof HTMLImageElement || picture instanceof ImageBitmap) && this.canvas.id !== 'order-canvas') unpacked.push(picture.src?.split('/').at(-1) || `${picture.width} x ${picture.height}`);
        return texImage2D.apply(this, all);
      };
    }
    // The bar gets its pictures in the first calm moments of the opening. What counts here comes after the click.
    addEventListener('click', () => { unpacked.length = 0; }, { capture: true, once: true });
  });
  const link = page.getByRole('link', { name: 'Start a custom order' }), goal = await link.getAttribute('href');
  await link.click();
  // It has landed once it stands still for five pictures at the goal.
  const onTheWay = await page.evaluate(goal => new Promise(done => {
    let still = 0, last = scrollY, found = [];
    (function look() {
      const there = Math.abs(document.querySelector(goal).getBoundingClientRect().top) < innerHeight / 3;
      still = there && scrollY === last ? still + 1 : 0;
      if (!still) found = [...unpacked];
      last = scrollY;
      if (still < 5) requestAnimationFrame(look); else done(found);
    })();
  }), goal);
  expect(onTheWay, 'on the way').toEqual([]);
  const whileTyping = await page.evaluate(() => new Promise(done => {
    const field = document.querySelector('[data-order-form] [name=item]'), before = unpacked.length;
    let letters = 0;
    field.focus({ preventScroll: true });
    (function type() {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      if (++letters < 40) setTimeout(type, 50); else done(unpacked.slice(before));
    })();
  }));
  expect(whileTyping, 'while somebody types').toEqual([]);
});

// The map had waited for a calm moment, and then for its pictures. Whoever began to type in between got them in the middle of a word.
test('a picture that is ready while somebody types waits until they pause', async ({ page }) => {
  test.slow();
  await page.addInitScript(() => {
    const { decode } = HTMLImageElement.prototype, { texImage2D } = WebGL2RenderingContext.prototype;
    window.unpacks = 0;
    HTMLImageElement.prototype.decode = async function () {
      const slow = /lakes-/.test(this.src);
      if (slow) window.unpacks++;
      await decode.call(this);
      if (slow) await new Promise(done => setTimeout(done, 800));   // as on a slow phone
    };
    // The same where the browser unpacks the map's pictures beside the page.
    const { fetch, createImageBitmap } = window, maps = new WeakSet();
    window.fetch = async (...all) => {
      const answer = await fetch(...all), { blob } = answer;
      if (/lakes-/.test(all[0])) answer.blob = async () => { const file = await blob.call(answer); maps.add(file); return file; };
      return answer;
    };
    window.createImageBitmap = async (file, ...rest) => {
      if (maps.has(file)) window.unpacks++;
      const picture = await createImageBitmap(file, ...rest);
      if (maps.has(file)) await new Promise(done => setTimeout(done, 800));
      return picture;
    };
    WebGL2RenderingContext.prototype.texImage2D = function (...all) {
      const picture = all.at(-1);
      if (window.typing && (picture instanceof HTMLImageElement || picture instanceof ImageBitmap)) window.typing.push(picture.src?.split('/').at(-1) || `${picture.width} x ${picture.height}`);
      return texImage2D.apply(this, all);
    };
  });
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-swirl/, { timeout: 30_000 });
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  // It went wrong while its two pictures were unpacked once more. Without that, after a look at the form.
  await page.waitForFunction(() => window.unpacks > 2, null, { timeout: 4000 }).catch(() => {});
  const disturbed = await page.evaluate(() => new Promise(done => {
    const field = document.querySelector('[data-order-form] [name=item]');
    let letters = 0;
    window.typing = [];
    field.focus({ preventScroll: true });
    (function type() {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      if (++letters < 50) return setTimeout(type, 50);
      done(window.typing);
      window.typing = null;
    })();
  }));
  expect(disturbed).toEqual([]);
  await expect(page.locator('.lakes-board'), 'afterwards the map gets ready').toHaveClass(/is-live/, { timeout: 30_000 });
});

// A very slow computer needs longer for one picture than the pause after which the page counts as landed. It took the middle of the
// glide for its end, and the bar, which was in sight just then, unpacked its pictures on the way.
// On the way up it took the last step for somebody who moves away, and the page froze for up to a second right before the form.
for (const [way, from, link, slow] of [['down, also on a very slow computer', '#top', '.launch a', 380], ['up', '#visit', '.lakes a[href="#pickup-request"]', 0]]) test(`a glide ends where the link leads, ${way}`, async ({ page }) => {
  test.slow();
  await page.goto('/');
  await playSection(page, from, 0);
  await noticed(page);
  await page.evaluate(async slow => {
    const { calm, glidesTo } = await import('./voyage.js'), seen = [];
    const hold = () => { for (const end = performance.now() + slow; performance.now() < end;); requestAnimationFrame(hold); };
    if (slow) hold();
    // Like the scenes on the way it waits for a calm moment, and is asked again and again whether it is in a hurry. And at every step.
    const look = () => { seen.push([glidesTo(), Math.round(scrollY)]); return false; };
    window.early = new Promise(done => addEventListener('click', done, { once: true }))
      .then(() => { addEventListener('scroll', look); return calm(look); })
      .then(() => seen.filter(([goal, at]) => !goal && Math.abs(at - scrollY) > 2).map(([, at]) => at));
  }, slow);
  await page.locator(link).first().click();
  expect(await page.evaluate(() => window.early), 'counts as landed at').toEqual([]);
  await expect(page.locator('#pickup-request')).toBeInViewport();
});

// The map lies just below the order form. On these windows its wooden edge is already in sight there. It gets ready after the glide, and
// has to begin with empty lakes, or nobody would see the whiskey run into them.
for (const [width, height] of [[1440, 900], [412, 839]]) test(`the lakes still fill for whoever comes by Start a custom order, ${width} pixels wide`, async ({ page }) => {
  test.slow();   // three scenes get ready one after the other
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveClass(/has-swirl/, { timeout: 30_000 });
  await page.getByRole('link', { name: 'Start a custom order' }).click();
  const board = page.locator('.lakes-board');
  await expect(board).toHaveClass(/is-live/, { timeout: 30_000 });
  expect(await board.evaluate(map => innerHeight - map.getBoundingClientRect().top), 'its edge is in sight').toBeGreaterThan(0);
  await expect(board).toHaveClass(/is-dry/);
  await playSection(page, '#visit', 0);
  await expect(board, 'full after a while').not.toHaveClass(/is-dry/, { timeout: 20_000 });
});

test('a glide that stalls half-way has not landed', async ({ page }) => {
  await page.goto('/');
  const told = await page.evaluate(async () => {
    const { calm, glidesTo } = await import('./voyage.js'), link = document.querySelector('.launch a'), goal = document.querySelector(link.hash);
    const pause = time => new Promise(done => setTimeout(done, time)), go = share => scrollBy({ top: (goal.getBoundingClientRect().top - lands) * share, behavior: 'instant' });
    const lands = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + parseFloat(getComputedStyle(goal).scrollMarginTop);
    // The test glides itself: half of the way, a stall, and the rest.
    link.addEventListener('click', event => event.preventDefault(), { once: true });
    link.click();
    calm();
    const from = performance.now();
    let lost = 0;
    go(.5);
    // By the time that has really passed, because every pause can take longer.
    for (let time = 0; time < 1300; time = performance.now() - from) {
      if (glidesTo() !== goal) lost++;
      await pause(20);
    }
    go(1);
    // A busy machine needs seconds for the few frames in which nothing moves any more.
    for (const end = performance.now() + 20_000; performance.now() < end && glidesTo() === goal;) await pause(50);
    return { lost, end: glidesTo() === goal };
  });
  expect(told).toEqual({ lost: 0, end: false });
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
  test.setTimeout(480_000);   // it visits every part of the page and lets it come to rest: more than three minutes on GitHub's slower machines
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
    await expect(picks.nth(1 - index)).toBeHidden({ timeout: 30_000 });   // it slides out first, slowly on a busy machine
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

// Writes down every picture of the planets: how far the change is, and how many dots it is drawn with.
const watched = async page => {
  await page.addInitScript(() => {
    window.seen = [];
    const { uniform1f, getUniformLocation, viewport } = WebGLRenderingContext.prototype, names = new WeakMap();
    const ours = gl => gl.canvas.className === 'hero-liquid';
    let fade = 0, width = 0;
    Object.assign(WebGLRenderingContext.prototype, {
      getUniformLocation(program, name) {
        const place = getUniformLocation.call(this, program, name);
        if (place) names.set(place, name);
        return place;
      },
      uniform1f(place, value) {
        if (ours(this) && names.get(place) === 'uFade') fade = value;
        uniform1f.call(this, place, value);
      },
      viewport(x, y, wide, high) {
        if (ours(this)) width = wide;
        viewport.call(this, x, y, wide, high);
      },
      drawArrays() {
        const now = performance.now();
        if (ours(this)) {
          if (seen.at(-1)?.now !== now) seen.push({ now, fade, share: 1 });
          Object.assign(seen.at(-1), { fade, share: Math.min(seen.at(-1).share, width / this.canvas.width) });
        }
        // Nothing is drawn: only what is asked for counts here, and without a graphics chip the dots took most of the time.
      },
    });
  });
  await page.addInitScript(() => { WebGL2RenderingContext.prototype.drawArrays = () => {}; });   // the other scenes
  await openPaused(page, 1000, 700);
  await playUntil(page, '.hero-visual', 'has-swirl');
  await play(page, 0);
};
// Scrolls at once to this share of the opening, and gives all pictures of the time after it.
const after = async (page, share, time = 1000) => {
  await playSection(page, '#top', share);
  await noticed(page);
  await page.evaluate(() => { seen.length = 0; });
  await page.clock.runFor(time);
  return page.evaluate(() => seen);
};

test('the swirl follows the scroll softly and arrives at the same place from above and from below', async ({ page }) => {
  await watched(page);
  const goal = async share => (await after(page, share)).at(-1).fade, jumps = all => all.slice(1).map((one, i) => one.fade - all[i].fade);
  await goal(0);
  const start = await goal(.31), seen = await after(page, .36), end = seen.at(-1).fade;
  expect(end - start, 'a notch turns the mouse wheel on').toBeGreaterThan(.1);
  expect(Math.max(...jumps(seen)), 'no jerk').toBeLessThan((end - start) * .2);
  expect(Math.min(...jumps(seen)), 'never back').toBeGreaterThan(-1e-6);
  await goal(.41);
  expect(await goal(.36), 'from below').toBe(end);
  await goal(1);
  const far = await after(page, .36);
  expect(far.at(-1).fade, 'after a jump').toBe(end);
  expect(far[1].fade, 'a jump does not play the whole journey').toBe(end);
});

test('after the window has changed its size the swirl is at its new place at once', async ({ page }) => {
  await watched(page);
  await after(page, .4, 3000);
  await page.evaluate(() => { seen.length = 0; });
  await page.setViewportSize({ width: 700, height: 1000 });
  await noticed(page);
  await page.clock.runFor(1000);
  const seen = await page.evaluate(() => window.seen), end = seen.at(-1).fade;
  expect(end, 'the same scroll is another place now').toBeLessThan(.3);
  expect(seen.filter(({ fade }) => fade > end + .001 && fade < .7).length, 'it does not play the way').toBe(0);
});

test('a fast computer sees every picture of the planets, a slow one fewer dots while they change', async ({ page }) => {
  await watched(page);
  const is = (quick, slow) => page.evaluate(async state => Object.assign((await import('./voyage.js')).machine, state, { tell() {} }), { quick, slow });
  await is(true, false);
  await after(page, 0, 3000);
  expect((await after(page, 0)).length, 'at rest').toBeGreaterThan(55);
  await after(page, .335, 3000);
  const quick = await after(page, .335);
  expect(quick.length, 'the drift in a change').toBeGreaterThan(55);
  expect(Math.min(...quick.map(({ share }) => share)), 'always sharp').toBe(1);
  await is(false, true);
  const slow = await after(page, .36, 3000);
  expect(Math.min(...slow.map(({ share }) => share)), 'fewer dots on the way').toBeLessThan(.8);
  expect(slow.at(-1).share, 'sharp again').toBe(1);
  expect((await after(page, .36)).length, 'few pictures at rest').toBeLessThanOrEqual(34);
  await after(page, 0, 3000);
  expect(Math.min(...(await after(page, .1)).map(({ share }) => share)), 'a planet at rest').toBe(1);
});

// The glints of the stream used to tremble in place. In a real pour they travel down with it.
test('the whiskey falls', async ({ page }) => {
  test.slow();   // these pictures are really drawn
  await openPaused(page, 1100, 700);
  await playSection(page, '#custom-order', 0);
  await playUntil(page, '[data-stage]', 'has-scene');
  const upper = () => page.locator('#order-canvas').evaluate(canvas => {
    const width = 720, height = Math.round(width * canvas.height / canvas.width), pen = new OffscreenCanvas(width, height).getContext('2d');
    pen.drawImage(canvas, 0, 0, width, height);
    const { data } = pen.getImageData(0, 0, width, Math.round(height * .45));
    return { width, light: Array.from({ length: data.length / 4 }, (_, i) => data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) };
  });
  // The whiskey moves a moment later than the rest, when the scene knows where it is, and it begins gently.
  await expect.poll(async () => {
    const { light } = await upper();
    await page.clock.fastForward(100);
    const { light: later } = await upper();
    return later.filter((value, i) => value !== light[i]).length;
  }, { message: 'dots that change', intervals: [20], timeout: 30_000 }).toBeGreaterThan(3000);
  for (let i = 0; i < 20; i++) await page.clock.fastForward(100);
  const seen = [];
  for (let i = 0; i < 16; i++) {
    seen.push(await upper());
    await page.clock.fastForward(70);
  }
  // Only what changes counts, not the light that stays. How far down, and a little aside, does it lie in the next picture?
  const { width } = seen[0], mean = seen[0].light.map((_, i) => seen.reduce((sum, { light }) => sum + light[i], 0) / seen.length);
  const moving = mean.flatMap((value, i) => seen.some(({ light }) => Math.abs(light[i] - value) > 24) ? [i] : []);
  expect(moving.length, 'dots of the stream that change').toBeGreaterThan(300);
  let best = [0];
  for (let down = -14; down <= 14; down++) for (let aside = -3; aside <= 3; aside++) {
    let both = 0, one = 0, other = 0;
    for (let k = 1; k < seen.length; k++) for (const i of moving) {
      const from = i - down * width - aside;
      if (from < 0 || from >= mean.length) continue;
      const now = seen[k].light[i] - mean[i], before = seen[k - 1].light[from] - mean[from];
      both += now * before;
      one += now * now;
      other += before * before;
    }
    const alike = both / Math.sqrt(one * other);
    if (alike > best[0]) best = [alike, down];
  }
  expect(best[0], 'how alike the two are').toBeGreaterThan(.6);
  expect(best[1], 'dots further down in the next picture').toBeGreaterThan(1);
});
