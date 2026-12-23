// For checks that watch the animations: they move the site's clock by hand.
import { expect } from '@playwright/test';

// Opens the site with its clock standing still. A running clock owes a slow machine more frames than it can draw.
export async function openPaused(page, width = 800, height = 600) {
  await page.setViewportSize({ width, height });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
}

// Moves the clock on until the element has the class. Every step draws one frame at most. The ride needs many steps
// to get ready, because it lets the page move in between.
export const playUntil = (page, selector, name) => expect.poll(async () => {
  await page.clock.fastForward(200);
  return page.locator(selector).getAttribute('class');
}, { intervals: [50], timeout: 25_000 }).toContain(name);

// Moves the clock on and pictures every step. The first four only let the last scroll or click settle.
// Slides made in CSS follow the real clock, so they are finished before each picture.
// It pictures the whole window: one of a larger element would resize the page and restart its drawing.
export const picture = page => page.screenshot({ animations: 'disabled' });
export async function play(page, steps) {
  const pictures = [];
  for (let step = 0; step < 4 + steps; step++) {
    await page.clock.fastForward(200);
    pictures.push(await picture(page));
  }
  return pictures.slice(4);
}

// Does the picture keep changing while only the site's clock moves?
export async function moves(page) {
  const [first, ...later] = await play(page, 3);
  return later.some(picture => !picture.equals(first));
}

// How much two pictures differ on average, from 0 to 255. They are made tiny first: that evens out the wobble of the
// liquid, but not a planet that moved, grew or has the wrong color.
export const difference = (page, ...pictures) => page.evaluate(async sources => {
  const [one, two] = await Promise.all(sources.map(async source => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const context = new OffscreenCanvas(40, 30).getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, 40, 30);
    return [...context.getImageData(0, 0, 40, 30).data];
  }));
  return one.reduce((sum, value, index) => sum + Math.abs(value - two[index]), 0) / (40 * 30 * 3);
}, pictures.map(picture => picture.toString('base64')));
