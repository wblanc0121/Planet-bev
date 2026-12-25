// The shop at the end of the page kept slow computers busy for as long as somebody looked at it. Once its lights are on,
// next to nothing is left to draw.
import { test, expect, jump, playSection } from './shop.mjs';
import { picture, difference } from './clock.mjs';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const drawings = async (page, time) => {
  await page.evaluate(() => { window.drawings = []; });
  await page.waitForTimeout(time);
  return page.evaluate(() => window.drawings);
};

test('the shop at night draws only small parts at rest, and nothing out of sight', async ({ page }) => {
  await page.addInitScript(() => {
    const { scissor, drawArrays } = WebGL2RenderingContext.prototype;
    window.drawings = [];
    WebGL2RenderingContext.prototype.scissor = function (...box) {
      this.box = box;
      scissor.apply(this, box);
    };
    WebGL2RenderingContext.prototype.drawArrays = function (...rest) {
      if (this.canvas.closest('.arrival')) window.drawings.push(this.box[2] * this.box[3]);
      drawArrays.apply(this, rest);
    };
  });
  await page.goto('/');
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await jump(page, end);
  await expect(page.locator('.arrival')).toHaveClass(/has-lights/, { timeout: 30_000 });
  await page.waitForTimeout(3000);
  const rest = await drawings(page, 2000);
  expect(rest.length, 'the planet and the wet ground still move').toBeGreaterThan(2);
  expect(rest.length, 'drawings in two seconds').toBeLessThan(60);
  expect(Math.max(...rest), 'pixels of the largest one').toBeLessThan(400_000);

  // The drawing lies exactly on the picture that is there without it.
  const drawn = await picture(page);
  await page.getByRole('button', { name: 'Pause motion' }).evaluate(button => button.click());
  await expect(page.locator('.arrival')).not.toHaveClass(/has-lights/);
  expect(await difference(page, await picture(page), drawn)).toBeLessThan(2);
  await page.getByRole('button', { name: 'Resume motion' }).evaluate(button => button.click());
  await expect(page.locator('.arrival')).toHaveClass(/has-lights/);

  await jump(page, end - 860 * .95);   // a twentieth of the window shows the scene
  await page.waitForTimeout(500);
  expect(await drawings(page, 1000)).toEqual([]);
});

// The lights that come on are the end of the page, so nobody may miss them. An upright tablet lands with the sky above the shop
// already in sight.
for (const [width, height] of [[1280, 720], [820, 1180]]) {
  test(`the shop is still dark for whoever comes by Find a store, ${width} pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.waitForTimeout(1500);
    await page.getByRole('link', { name: 'Find a store' }).click();
    await expect(page.locator('.arrival')).toHaveClass(/has-lights/, { timeout: 30_000 });
    // The windows of the shop come to the lower edge of the screen: only now the lights begin.
    await jump(page, await page.evaluate(() => {
      const box = document.querySelector('.arrival-shop img').getBoundingClientRect();
      return scrollY + box.top + box.height * .67 - innerHeight * .92;
    }));
    await page.waitForTimeout(400);
    const dark = await picture(page);
    await page.addStyleTag({ content: '.arrival-shop canvas { opacity: 0 }' });
    expect(await difference(page, await picture(page), dark), 'dark against lit').toBeGreaterThan(1.5);
  });
}

// The canvas still held the upright picture, and a cut-off piece of it lay across the sign until the wide one had arrived.
test('a phone turned at the shop shows nothing of the upright picture any more', async ({ page }) => {
  let arrive;
  const late = new Promise(done => { arrive = done; });
  await page.route('**/finale-wide.webp', async route => { await late; await route.continue(); });
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/');
  const shop = page.locator('.arrival');
  await playSection(page, '.arrival', 1);
  await expect(shop).toHaveClass(/has-lights/, { timeout: 30_000 });
  await page.setViewportSize({ width: 780, height: 390 });
  await playSection(page, '.arrival', .4);
  await page.waitForTimeout(1500);
  await expect(shop, 'while the wide picture is on its way').not.toHaveClass(/has-lights/);
  arrive();
  await expect(shop, 'once it is there').toHaveClass(/has-lights/, { timeout: 30_000 });
});
