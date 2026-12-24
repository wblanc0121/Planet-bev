// Shows what a change does to the look of the site.
//   node compare.mjs BEFORE_DIR AFTER_DIR [OUT_DIR]
// Saves a before/after picture of every screen that changed, and summary.md.
// The exit code is 0 whatever changed. Anything else means the comparison could not be made.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const SIZES = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
const SCREENS = [
  { name: 'Whiskey planet', needs: '.hero', section: '#top', share: 0 },
  { name: 'Beer planet', needs: '.hero', section: '#top', share: .5 },
  { name: 'Wine planet', needs: '.hero', section: '#top', share: 1 },
  { name: 'Drink guide', needs: '#pair', section: '#top', share: 0, press: '.finder' },
  { name: 'Menu', needs: '.site-nav', section: '#top', share: 0, press: '.menu-toggle', only: 'phone' },
  { name: 'First cooler pick', needs: '.feature-card:nth-of-type(1)', section: '#shelves', share: .2 },
  { name: 'Second cooler pick', needs: '.feature-card:nth-of-type(2)', section: '#shelves', share: .9 },
  { name: 'Ride, falling', needs: '.ride canvas', section: '.ride', share: .15 },
  { name: 'Ride, in the glass', needs: '.ride canvas', section: '.ride', share: .7 },
  { name: 'Order form', needs: '[data-order-form]', section: '#custom-order', whole: true },
  { name: 'Locations', needs: '.location-list', section: '#visit', whole: true },
  { name: 'Ending', needs: '.site-footer', section: '.site-footer', share: 1 },
];
const ORIGIN = 'http://planet.test/';
const START = Date.UTC(2026, 0, 1);
// Differences this small, out of 255, cannot be seen.
const TOLERANCE = 3;

async function openSite(browser, dir, [width, height]) {
  const context = await browser.newContext({ viewport: { width, height } });
  let loading = 0;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = path.join(dir, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (url.href.startsWith(ORIGIN) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) await route.fulfill({ path: file });
    else await route.abort();
  });
  // The page's clock stands still except when tick() moves it. Real frames are still needed for layout.
  await context.addInitScript(() => { window.realFrame = requestAnimationFrame.bind(window); });
  const page = await context.newPage();
  let broken = false;
  page.on('pageerror', () => { broken = true; });
  page.on('request', () => loading++);
  for (const over of ['requestfinished', 'requestfailed']) page.on(over, () => loading--);
  await page.clock.install({ time: START });
  await page.clock.pauseAt(START + 1000);

  const settle = async () => {
    do {
      await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(realFrame); });
    } while (loading > 0);
  };
  let shown = 0;
  let now = START + 1000;
  const tick = async () => {
    await settle();
    // Errors in the site's own animation code surface here. A broken copy still gets its picture taken.
    await page.clock.pauseAt(now += 1000).catch(() => { broken = true; });
  };
  // Goes a share of the way through a section.
  const goTo = (selector, share) => page.evaluate(([selector, share]) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (box?.height) window.scrollTo({ top: box.top + scrollY + Math.max(0, box.height - innerHeight) * share, behavior: 'instant' });
  }, [selector, share]);
  // Goes to one screenful of a section, below the fixed header. Returns false when it was the last one.
  const goToPart = (selector, part) => page.evaluate(([selector, part]) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (!box?.height) return false;
    const header = document.querySelector('.site-header')?.offsetHeight || 0;
    const room = innerHeight - header;
    const last = Math.max(0, box.height - room);
    window.scrollTo({ top: box.top + scrollY - header + Math.min(last, part * room), behavior: 'instant' });
    return part * room < last;
  }, [selector, part]);
  const picture = async () => {
    // One tick to react to the scroll, one to start the liquid, one to draw it.
    for (let i = 0; i < 3; i++) await tick();
    await settle();
    return page.screenshot({ animations: 'disabled' });
  };

  await page.goto(ORIGIN);
  await page.addStyleTag({ content: '*, ::before, ::after { transition: none !important; animation: none !important; }' });
  await page.evaluate(() => Promise.allSettled([document.fonts.ready, ...Array.from(document.images, image => {
    image.loading = 'eager';
    image.decoding = 'sync';
    return image.decode();
  })]));
  // Both scenes load when they are first needed. Stop at their first frame, so their animation always starts the same.
  for (const [section, drawn] of [['.ride', '.has-ride'], ['#custom-order', '[data-stage].has-scene']]) {
    if (!await page.locator(section).count()) continue;
    await goTo(section, .5);
    for (let i = 0; i < 40 && !await page.locator(drawn).count(); i++) await tick();
  }

  return {
    close: () => context.close(),
    isBroken: () => broken,
    async show({ needs, section, share, whole, press }) {
      now = START + 100_000 * ++shown;
      if (!await page.locator(needs).count() || press && !await page.locator(press).count()) return null;
      if (!whole) await goTo(section, share);
      if (press) {
        await tick();
        await page.locator(press).evaluate(button => button.click());
      }
      const parts = [];
      let more = whole;
      do {
        if (whole) more = await goToPart(section, parts.length);
        parts.push(await picture());
      } while (more && parts.length < 8);
      if (press) {
        await page.keyboard.press('Escape');
        await page.evaluate(() => document.activeElement.blur());
      }
      return parts;
    },
  };
}

// Runs in the browser. Returns null when the pictures look the same.
async function drawComparison({ title, before, after, tolerance }) {
  const SEAM = 34;
  const load = async parts => {
    const images = await Promise.all((parts || []).map(async part => {
      const image = new Image();
      image.src = `data:image/png;base64,${part}`;
      await image.decode();
      return image;
    }));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, ...images.map(image => image.width));
    canvas.height = Math.max(1, images.reduce((sum, image) => sum + image.height + SEAM, -SEAM));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#111';
    context.font = '20px sans-serif';
    let top = 0;
    for (const image of images) {
      if (top) context.fillText('Further down:', 0, top - 10);
      context.drawImage(image, 0, top);
      top += image.height + SEAM;
    }
    return canvas;
  };
  const sides = [await load(before), await load(after)];
  const width = Math.max(...sides.map(side => side.width));
  const height = Math.max(...sides.map(side => side.height));

  // Mark the changed pixels on a coarse grid, then draw one box around each group of neighbours.
  const CELL = 24, columns = Math.ceil(width / CELL), rows = Math.ceil(height / CELL);
  const boxes = [];
  let changed = 0;
  if (before && after) {
    const [a, b] = sides.map(side => side.getContext('2d').getImageData(0, 0, width, height).data);
    const dirty = new Uint8Array(columns * rows);
    for (let i = 0; i < a.length; i += 4) {
      if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3])) <= tolerance) continue;
      changed++;
      const pixel = i / 4;
      dirty[Math.floor(pixel / width / CELL) * columns + Math.floor(pixel % width / CELL)] = 1;
    }
    if (!changed) return null;
    for (let start = 0; start < dirty.length; start++) {
      if (!dirty[start]) continue;
      const box = { left: columns, top: rows, right: 0, bottom: 0 };
      const queue = [start];
      dirty[start] = 0;
      while (queue.length) {
        const cell = queue.pop(), x = cell % columns, y = Math.floor(cell / columns);
        Object.assign(box, { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x + 1), bottom: Math.max(box.bottom, y + 1) });
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const next = (y + dy) * columns + x + dx;
          if (x + dx >= 0 && x + dx < columns && y + dy >= 0 && y + dy < rows && dirty[next]) { dirty[next] = 0; queue.push(next); }
        }
      }
      boxes.push(box);
    }
  }

  const GAP = 20, HEAD = 84;
  const column = Math.max(340, Math.min(900, width));
  const scale = Math.min(1, column / width);
  // Repeat the largest change underneath, enlarged, unless it already fills much of the picture.
  const size = box => (box.right - box.left) * (box.bottom - box.top);
  const main = boxes.sort((a, b) => size(b) - size(a))[0];
  let closeUp;
  if (main && size(main) < columns * rows / 4) {
    const left = Math.max(0, (main.left - 1) * CELL), top = Math.max(0, (main.top - 1) * CELL);
    closeUp = { left, top, width: Math.min(width, (main.right + 1) * CELL) - left, height: Math.min(height, (main.bottom + 1) * CELL) - top };
    closeUp.scale = Math.min(2, column / closeUp.width);
  }
  const closeTop = HEAD + height * scale + 44;
  const sheet = document.createElement('canvas');
  sheet.width = 2 * column + 3 * GAP;
  sheet.height = closeUp ? closeTop + closeUp.height * closeUp.scale + GAP : HEAD + height * scale + GAP;
  const context = sheet.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, sheet.width, sheet.height);
  context.fillStyle = '#111';
  context.font = 'bold 24px sans-serif';
  context.fillText(title, GAP, 34);
  if (closeUp) context.fillText('A closer look', GAP, closeTop - 14);
  sides.forEach((side, index) => {
    const left = GAP + index * (column + GAP);
    const there = index ? after : before;
    context.fillStyle = '#111';
    context.fillText(`${index ? 'AFTER' : 'BEFORE'}${there ? '' : ': not there'}`, left, 70);
    context.fillStyle = '#ddd';
    context.fillRect(left, HEAD, width * scale, height * scale);
    if (!there) return;
    context.drawImage(side, left, HEAD, side.width * scale, side.height * scale);
    context.strokeStyle = '#ff2d2d';
    context.lineWidth = 4;
    for (const box of boxes) {
      const x = box.left * CELL, y = box.top * CELL;
      context.strokeRect(left + x * scale, HEAD + y * scale,
        (Math.min(width, box.right * CELL) - x) * scale, (Math.min(height, box.bottom * CELL) - y) * scale);
    }
    if (closeUp) context.drawImage(side, closeUp.left, closeUp.top, closeUp.width, closeUp.height,
      left, closeTop, closeUp.width * closeUp.scale, closeUp.height * closeUp.scale);
  });
  return { share: changed / (width * height), jpeg: sheet.toDataURL('image/jpeg', .85).split(',')[1] };
}

const [before, after, out = 'results/compare'] = process.argv.slice(2);
if (!before || !after) throw new Error('Usage: node compare.mjs BEFORE_DIR AFTER_DIR [OUT_DIR]');
for (const dir of [before, after]) {
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`No index.html in ${dir}`);
}
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const lines = [];
const lost = [];
let total = 0;
let broken = false;
try {
  const table = await browser.newPage();
  for (const [device, size] of Object.entries(SIZES)) {
    const sites = await Promise.all([before, after].map(dir => openSite(browser, dir, size)));
    for (const screen of SCREENS.filter(({ only }) => !only || only === device)) {
      const [a, b] = await Promise.all(sites.map(site => site.show(screen)));
      const title = `${screen.name}, ${device}`;
      const file = `${title.toLowerCase().replace(/\W+/g, '-')}.jpg`;
      fs.rmSync(path.join(out, file), { force: true });
      total++;
      if (!a && !b) lost.push(title);
      if (!a && !b || a && b && a.length === b.length && a.every((part, i) => part.equals(b[i]))) continue;
      const encode = parts => parts?.map(part => part.toString('base64'));
      const result = await table.evaluate(drawComparison, { title, before: encode(a), after: encode(b), tolerance: TOLERANCE });
      if (!result) continue;
      fs.writeFileSync(path.join(out, file), Buffer.from(result.jpeg, 'base64'));
      const what = !a ? 'is new' : !b ? 'is gone'
        : result.share < .01 ? 'changed in a small area' : `changed (${Math.round(result.share * 100)}% of the picture)`;
      lines.push(`- ${title}: ${what}. Picture: ${file}`);
    }
    broken ||= sites[1].isBroken();
    await Promise.all(sites.map(site => site.close()));
  }
} finally {
  await browser.close();
}
const summary = [
  `${lines.length || 'None'} of ${total} screens changed.`,
  ...(broken ? ['', 'The new version has a programming error, so parts of it may not move or work.'] : []),
  ...(lines.length ? ['', ...lines] : []),
  ...(lost.length ? ['', `In neither version, so not compared: ${lost.join('; ')}. If a part was renamed, update SCREENS in tests/compare.mjs.`] : []),
].join('\n') + '\n';
fs.writeFileSync(path.join(out, 'summary.md'), summary);
console.log(summary);
