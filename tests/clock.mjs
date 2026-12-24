// For checks that watch the animations: they move the site's clock by hand.
import { expect } from '@playwright/test';

// Opens the site with its clock standing still. A running clock owes a slow machine more frames than it can draw.
export async function openPaused(page, width = 800, height = 600, address = '/') {
  await page.setViewportSize({ width, height });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(address);
}

// Moves the clock on until the element has the class. Every step draws one frame at most. A scene needs many steps
// to get ready, because it lets the page move in between.
export const playUntil = (page, selector, name) => expect.poll(async () => {
  await page.clock.fastForward(200);
  return page.locator(selector).getAttribute('class');
}, { intervals: [50], timeout: 25_000 }).toContain(name);

// The browser reports scrolling, and what came into sight or left it, in its own time, not in that of the site's clock. This
// waits for the report: a newly watched element is reported together with all changes before it.
export const noticed = page => page.evaluate(() => new Promise(done => {
  new IntersectionObserver((_, watch) => {
    watch.disconnect();
    done();
  }).observe(document.body);
}));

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

// How much the first picture differs from the others on average, from 0 to 255. They are made tiny first, and the others are
// averaged: that evens out the wobble of the liquid, but not a planet that moved, grew or has the wrong color.
// Made tiny by hand, because every browser shrinks pictures in its own way, and WebKit leaves out most of the pixels.
export const difference = (page, ...pictures) => page.evaluate(async sources => {
  const [one, ...others] = await Promise.all(sources.map(async source => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const tiny = new Float64Array(40 * 30 * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const place = (Math.floor(y * 30 / height) * 40 + Math.floor(x * 40 / width)) * 3;
      for (let color = 0; color < 3; color++) tiny[place + color] += data[(y * width + x) * 4 + color] * 40 * 30 / (width * height);
    }
    return tiny;
  }));
  const average = one.map((_, index) => others.reduce((sum, other) => sum + other[index], 0) / others.length);
  return one.reduce((sum, value, index) => sum + Math.abs(value - average[index]), 0) / one.length;
}, pictures.map(picture => picture.toString('base64')));

// Where the edge of the planet is in a picture of the window: the circle that is brighter just inside than just outside, all
// around except where the ring crosses it. Colours do not matter. The whole planet has to be in sight, without words over it.
export const outline = (page, picture) => page.evaluate(async source => {
  const image = new Image();
  image.src = `data:image/png;base64,${source}`;
  await image.decode();
  const { width, height } = image, pen = new OffscreenCanvas(width, height).getContext('2d');
  pen.drawImage(image, 0, 0);
  const { data } = pen.getImageData(0, 0, width, height);
  const dot = (x, y) => {
    const place = (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4;
    return data[place] + data[place + 1] + data[place + 2];
  };
  const light = (x, y) => {
    const left = Math.floor(x), top = Math.floor(y), a = x - left, b = y - top;
    return (dot(left, top) * (1 - a) + dot(left + 1, top) * a) * (1 - b) + (dot(left, top + 1) * (1 - a) + dot(left + 1, top + 1) * a) * b;
  };
  const rays = Array.from({ length: 180 }, (_, i) => 2 * i).filter(degree => Math.abs((degree + 22) % 180 - 90) < 62)
    .map(degree => [Math.cos(degree * Math.PI / 180), Math.sin(degree * Math.PI / 180)]);
  // The root, so that a few bright rays do not outweigh all others.
  const fit = ([x, y, r]) => rays.reduce((sum, [dx, dy]) => {
    let edge = 0;
    for (let away = 1; away < 5; away++) edge += light(x + dx * (r - away), y + dy * (r - away)) - light(x + dx * (r + away), y + dy * (r + away));
    return sum + Math.sqrt(Math.max(0, edge));
  }, 0);
  // Its place in the layout for computers. Every circle up to 15 pixels from there is tried, then finer around the best.
  const box = document.querySelector('.hero-art').getBoundingClientRect(), scale = Math.max(box.width / 1672, box.height / 941);
  let best = [box.x + box.width / 2 + .177 * 1672 * scale, box.y + box.height / 2 - .006 * 941 * scale, .4087 * 941 * scale];
  for (const [steps, size] of [[11, 3], [5, 1], [5, .4]]) {
    const from = best;
    let most = 0;
    for (let i = 0; i < steps ** 3; i++) {
      const next = from.map((value, at) => value + (Math.floor(i / steps ** at) % steps - (steps - 1) / 2) * size), found = fit(next);
      if (found > most) [best, most] = [next, found];
    }
  }
  return best;
}, picture.toString('base64'));
