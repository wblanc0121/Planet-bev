// The shop at the end of the page kept slow computers busy for as long as somebody looked at it. Once its lights are on,
// next to nothing is left to draw.
import { test, expect, jump } from './shop.mjs';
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
