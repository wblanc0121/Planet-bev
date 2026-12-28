// The added pages, and the Cloudflare rules (headers, redirects, 404, search files) behind every page.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test as plain } from '@playwright/test';
import { test, expect, opened, pages, read, site, structuredData, webkit } from './shared.mjs';
import { cards, drawnFrom } from './share.mjs';

const require = createRequire(import.meta.url);
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const added = pages.filter(page => page !== '/');
const LIVE = 'https://planet-beverage.pages.dev';
const widths = [[360, 640], [390, 844], [820, 1180], [1440, 900]];
const POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const meta = (html, name) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))[1];

const channel = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const light = rgb => rgb.reduce((sum, v, i) => sum + channel(v) * [.2126, .7152, .0722][i], 0);
const contrast = (color, behind) => {
  const [a, b] = [light(color.match(/[\d.]+/g).slice(0, 3).map(Number)), light(behind)].sort((x, y) => y - x);
  return (a + .05) / (b + .05);
};

test('the expected pages are there', () => {
  expect(added).toEqual(expect.arrayContaining(['/privacy/', '/stores/hiller-road/', '/stores/walton-4289/', '/stores/walton-4290/']));
});

for (const address of added) {
  test.describe(address, () => {
    test('has its own name and description, and fits every screen', async ({ page }) => {
      await page.goto(address);
      await expect(page).toHaveTitle(/Planet Beverage/);
      await expect(page.locator('h1')).toHaveCount(1);
      expect((await page.locator('meta[name=description]').getAttribute('content')).length).toBeGreaterThan(50);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', LIVE + address);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', LIVE + address);
      await expect(page.locator('meta[name=robots]')).toHaveCount(0);
      const picture = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(fs.existsSync(path.join(site, picture.replace(LIVE, ''))), picture).toBe(true);
      for (const [width, height] of widths) {
        await page.setViewportSize({ width, height });
        const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(spill, `sideways overflow at ${width}px`).toBe(0);
        const damaged = await page.evaluate(async () => (await Promise.all([...document.images].map(async image => {
          image.loading = 'eager';
          return await image.decode().catch(() => image.decode()).then(() => '', () => image.getAttribute('src'));   // a <picture> may change files in the middle of the first try
        }))).filter(Boolean));
        expect(damaged).toEqual([]);
      }
    });

    test('has room for large text and for zooming in', async ({ page }) => {
      await page.goto(address);
      await page.evaluate(async () => { document.body.offsetWidth; await document.fonts.ready; });   // measure in the page's own fonts
      for (const [width, size] of [[320, 24], [320, 32], [390, 32], [195, 16]]) {
        await page.setViewportSize({ width, height: 700 });
        const past = await page.evaluate(px => {
          document.documentElement.style.fontSize = `${px}px`;
          const words = [...document.querySelectorAll('main *')].filter(el => [...el.childNodes].some(node => node.nodeType === 3 && node.data.trim())).map(el => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return Math.round(range.getBoundingClientRect().right - (el.closest('.ticket') || document.documentElement).getBoundingClientRect().right);
          });
          return Math.max(document.documentElement.scrollWidth - innerWidth, ...words);   // clipped words do not scroll, so measure them too
        }, size);
        expect(past, `past the edge at ${width}px with ${size}px text`).toBeLessThanOrEqual(0);
      }
    });

    test.describe(() => {
      test.use({ bypassCSP: true });   // only so the test tool below can be injected
      test('passes the accessibility rules', async ({ page }) => {
        for (const [width, height] of [widths[1], widths[3]]) {
          await page.setViewportSize({ width, height });
          await page.goto(address);
          await page.addScriptTag({ content: axe });
          const found = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
          expect(found.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
        }
      });
    });
  });
}

// A ring can pass the rules engine and still be dark on dark, so look at every keyboard stop.
for (const address of [...added, '/nowhere']) {
  plain(`${address} shows where the keyboard is`, async ({ page }) => {
    await page.goto(address);
    const faint = [];
    let stops = 0;
    while (stops < 60) {
      await page.keyboard.press('Tab');
      const ring = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el.dataset.seen) return null;
        el.dataset.seen = '1';
        const ringed = el.matches('.chips input') ? el.nextElementSibling : el;
        const shown = getComputedStyle(ringed), box = ringed.getBoundingClientRect(), reach = parseFloat(shown.outlineOffset) + parseFloat(shown.outlineWidth);
        let cut = false;
        for (let around = ringed.parentElement; around; around = around.parentElement) {
          const edge = around.getBoundingClientRect();
          if (getComputedStyle(around).overflowX !== 'visible') cut ||= box.left - reach < edge.left || box.right + reach > edge.right;
        }
        return { name: (el.textContent || el.name || el.tagName).trim().slice(0, 40), color: shown.outlineColor, style: shown.outlineStyle, paper: !!el.closest('.ticket'), cut };
      });
      if (!ring) break;
      stops++;
      const ratio = contrast(ring.color, ring.paper ? [243, 222, 191] : [16, 13, 11]);   // the ticket's paper, or the night
      if (ring.style === 'none' || ring.cut || ratio < 3) faint.push(`${ring.name}: ${ring.cut ? 'cut off' : ratio.toFixed(1)}`);
    }
    expect(stops).toBeGreaterThan(3);
    expect(faint).toEqual([]);
  });
}

// Facebook, Messenger, iMessage and WhatsApp show this picture beside a shared link.
test('each page has a share picture every app can show', async ({ page, request }) => {
  for (const address of added) {
    await page.goto(address);
    const tag = name => page.locator(`meta[property="og:image${name}"]`).getAttribute('content');
    const picture = (await tag('')).replace(LIVE, '');
    expect(picture, address).toBe(`${address}share.jpg`);
    const response = await request.get(picture);
    expect(response.headers()['content-type'], picture).toBe('image/jpeg');
    expect(await tag(':type'), picture).toBe('image/jpeg');
    expect((await response.body()).length, `${picture} in bytes`).toBeLessThan(300_000);
    const size = await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, picture);
    expect(size, picture).toBe('1200x630');
    expect(`${await tag(':width')}x${await tag(':height')}`, picture).toBe(size);
    const heading = (await page.locator('h1').textContent()).trim().replace(/\.$/, '');
    expect((await tag(':alt')).toLowerCase(), `${address} says what its picture shows`).toContain(heading.toLowerCase());
  }
});

// A picture repeats its page's heading and address. If those change, the picture must be drawn again.
test('share pictures were drawn from the pages as they are now', () => {
  const drawn = JSON.parse(fs.readFileSync(new URL('./share.json', import.meta.url), 'utf8'));
  const now = cards();
  expect(Object.keys(now).map(name => `/${name}/`).sort(), 'every page needs a line in share.mjs').toEqual(added);
  expect(Object.keys(now).filter(name => drawn[name] !== drawnFrom(now[name])), 'these pictures are older than their pages: run "node share.mjs" in checks, then look at them').toEqual([]);
});

test('every link on every page leads somewhere', async ({ page, request }) => {
  const checked = new Map();
  for (const address of [...pages, '/404']) {
    await page.goto(address);
    const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => new URL(a.href, location.href)).filter(url => url.origin === location.origin).map(url => url.pathname + url.hash));
    for (const link of links) {
      const [pathname, id] = link.split('#');
      if (!checked.has(pathname)) {
        const response = await request.get(pathname);
        checked.set(pathname, response.ok() ? await response.text() : null);
      }
      expect(checked.get(pathname), `${address} links to ${link}`).not.toBeNull();
      if (id) expect(checked.get(pathname), `${address} links to ${link}`).toContain(`id="${id}"`);
    }
  }
});

test('no two pages share a name or description', () => {
  const heads = pages.map(address => read(`${address}index.html`)).map(html => [html.match(/<title>([^<]*)/)[1], html.match(/name="description" content="([^"]*)/)[1]]);
  for (const part of [0, 1]) expect(new Set(heads.map(head => head[part])).size).toBe(pages.length);
  // The checks open only index.html files. Google's file for proving who owns the site is no page.
  expect(fs.readdirSync(site, { recursive: true }).filter(name => name.endsWith('.html') && !/(^|\/)index\.html$|^google\w+\.html$/.test(name))).toEqual(['404.html']);
});

// The header, the footer and the words a shared link shows are written out in every page.
test('the pages share one header and footer, and a shared link says what its page says', () => {
  const files = [...added.map(address => `${address}index.html`), '404.html'];
  const frame = html => [/<body[^>]*>([\s\S]*?<\/header>)/, /(<footer[\s\S]*?<\/footer>)/].map(part => html.match(part)?.[1].replace(' aria-current="page"', '').replace(/\/\?pickup=[\w-]+#/, '/#') ?? 'missing');   // a store page sends its store along, see below
  for (const file of files) {
    const html = read(file);
    expect(frame(html), `${file} has another header or footer than 404.html. They are one text in all ${files.length} files.`).toEqual(frame(read('404.html')));
    if (file === '404.html') continue;
    expect(meta(html, 'og:title'), file).toBe(html.match(/<title>([^<]*)/)[1]);
    expect(meta(html, 'og:description'), file).toBe(meta(html, 'description'));
  }
});

// The owner's rule: the site never promises price or stock. Every page that starts a request says who decides.
test('every page that starts a request says the shop confirms price and stock', () => {
  for (const address of added.filter(address => address.startsWith('/stores/'))) {
    expect(read(`${address}index.html`), address).toContain('The shop confirms price, stock, and pickup.');
  }
});

// What each store sells follows the licence register of the Michigan Liquor Control Commission, read on December 24, 2026:
// https://customers.mlcc.michigan.gov/SoM_ActiveEscrowLicenseList
test('each store page says what that store sells', () => {
  for (const [slug, sells] of [['hiller-road', 'Craft beer, wine and spirits.'], ['walton-4289', 'Beer and wine.'], ['walton-4290', 'Beer, wine and spirits.']]) {
    const html = read(`stores/${slug}/index.html`);
    expect(meta(html, 'description'), slug).toContain(` ${sells} `);
    if (!/spirits/.test(sells)) expect(html, slug).not.toMatch(/spirits|liquor(?!Store)|whisk|bourbon|vodka/i);
  }
});

test('links to other sites go only to the shop\'s own pages or to maps', () => {
  const known = /^https:\/\/(www\.facebook\.com\/(planetbeveragewb\/|reel\/\d+\/)$|m\.me\/planetbeveragewb$|www\.google\.com\/maps\/search\/\?)/;
  for (const address of added) {
    const outside = [...read(`${address}index.html`).matchAll(/<a\s[^>]*href="(https?:[^"]+)"/g)].map(match => match[1]);
    expect(outside.filter(link => !known.test(link)), address).toEqual([]);
  }
});

test('store pages agree with the home page', () => {
  const home = structuredData(read('index.html'))[0].location;
  const slugs = ['hiller-road', 'walton-4289', 'walton-4290'];
  expect(pages.filter(address => address.startsWith('/stores/'))).toEqual(slugs.map(slug => `/stores/${slug}/`));
  for (const [index, slug] of slugs.entries()) {
    const html = read(`stores/${slug}/index.html`);
    const store = structuredData(html).find(entry => entry.address);
    const { address, telephone, name } = home[index];
    expect(store.name).toBe(name);
    expect(store.address).toEqual(address);
    expect(store.telephone).toBe(telephone);
    expect(store.url).toBe(`${LIVE}/stores/${slug}/`);
    expect(html).toContain(`<span class="street">${address.streetAddress.replace(/^\d+ /, '')}</span></h1>`);
    expect(html).toContain(`<p class="town">${address.addressLocality}, ${address.addressRegion} ${address.postalCode}</p>`);
    const map = read('index.html').match(new RegExp(`href="(https://www\\.google\\.com/maps/search/\\?[^"]*${address.streetAddress.split(' ')[0]}[^"]*)"`))[1];
    expect(html, `${slug} directions`).toContain(`href="${map}"`);
    expect(store.hasMap, `${slug} map in the search data`).toBe(map.replaceAll('&amp;', '&'));
    // "Our other shops" names the other two, each with its town.
    const others = [...html.match(/<div class="others">[\s\S]*?<\/div>/)[0].matchAll(/<a href="\/stores\/([\w-]+)\/"><strong>([^<]*)<\/strong><span>([^<]*)<\/span>/g)].map(([, to, street, town]) => [to, street, town]);
    expect(others, `${slug} other shops`).toEqual(slugs.map((to, i) => [to, home[i].address.streetAddress, home[i].address.addressLocality]).filter(([to]) => to !== slug));
    expect(html).toContain('mailto:planetbeverage@yahoo.com?');
    expect(html).toContain('href="https://m.me/planetbeveragewb"');
    expect(html.includes('tel:')).toBe(Boolean(telephone));
  }
});

// A wrong number here would send a customer to the wrong shop, so compare every place that repeats one.
test('phone numbers, shop names and pickup choices match the home page', () => {
  const home = read('index.html');
  const pickups = html => [...html.match(/<select[^>]*name="pickup"[^>]*>([\s\S]*?)<\/select>/)[1].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)</g)].map(([, value, words]) => [value, words]);
  const phones = structuredData(home)[0].location.map(store => store.telephone?.replaceAll('-', ''));   // +12486813100
  const slugs = ['hiller-road', 'walton-4289', 'walton-4290'];
  expect(pickups(home).map(([value]) => value)).toEqual(['any', 'hiller', 'walton-4289', 'walton-4290']);
  for (const [slug, value, number] of [['hiller-road', 'hiller', '2065'], ['walton-4289', 'walton-4289', '4289'], ['walton-4290', 'walton-4290', '4290']]) {
    const html = read(`stores/${slug}/index.html`);
    expect(html, slug).toContain(`<h1><span class="number">${number}</span>`);
    const orders = [...html.matchAll(/href="(\/[^"]*#pickup-request)"/g)].map(match => match[1]);
    expect(orders, `${slug}: the header and the main button send this store along`).toEqual(Array(2).fill(`/?pickup=${value}#pickup-request`));
    expect(html.match(/say which shop: ([^.]+)\./)[1], slug).toBe(value === 'hiller' ? 'Hiller Road' : `${number} W Walton`);
  }
  for (const file of [...pages.map(address => `${address}index.html`), '404.html']) {
    const html = read(file), own = slugs.findIndex(slug => file.includes(slug));
    for (const [words, link] of html.matchAll(/href="tel:([^"]*)"|\(\d{3}\) \d{3}-\d{4}/g)) expect(own < 0 ? phones : [phones[own]], `${file} phone`).toContain(link ?? `+1${words.replace(/\D/g, '')}`);
    for (const [words] of html.matchAll(/[\w.+-]+@(?![\d.]+x\.)[\w-]+\.\w+/g)) expect(words, file).toBe('planetbeverage@yahoo.com');
    for (const [, slug, words] of html.matchAll(/href="\/stores\/([\w-]+)\/">(?:<strong>)?(\d+)/g)) expect(words, `${file} link to ${slug}`).toBe(slug === 'hiller-road' ? '2065' : slug.slice(-4));
  }
});

test('a store\'s email request names that store', async ({ page }) => {
  // The home page's own words for each store, from its pickup list. Apart from that line, the three emails are one text.
  // The list shows the town above its shops, the request names both.
  const labels = [...read('index.html').matchAll(/<optgroup label="([^"]*)">([\s\S]*?)<\/optgroup>/g)].flatMap(([, town, shops]) => [...shops.matchAll(/<option[^>]*>([^<]*)</g)].map(match => `${match[1]} · ${town}`));
  expect(labels).toEqual(['2065 Hiller Rd · West Bloomfield', '4289 W Walton · Waterford', '4290 W Walton · Waterford']);
  const rest = new Set();
  for (const [index, slug] of ['hiller-road', 'walton-4289', 'walton-4290'].entries()) {
    await page.goto(`/stores/${slug}/`);
    const mail = new URL(await page.getByRole('link', { name: 'planetbeverage@yahoo.com' }).getAttribute('href'));
    expect(mail.pathname).toBe('planetbeverage@yahoo.com');
    expect(mail.searchParams.get('body').split('\r\n'), slug).toContain(`Preferred pickup: ${labels[index]}`);
    rest.add(mail.search.replace(encodeURIComponent(labels[index]), ''));
  }
  expect(rest.size, 'the three emails differ in more than the store').toBe(1);
});

// The main button of a store page leads to the form, with that store chosen and named in what is sent.
for (const [slug, value, words] of [['hiller-road', 'hiller', '2065 Hiller Rd · West Bloomfield'], ['walton-4289', 'walton-4289', '4289 W Walton · Waterford'], ['walton-4290', 'walton-4290', '4290 W Walton · Waterford']]) {
  test(`Start a custom order at ${slug} opens the form for that store`, async ({ page }) => {
    await page.goto(`/stores/${slug}/`);
    await page.getByRole('main').getByRole('link', { name: 'Start a custom order' }).click();
    const form = page.locator('[data-order-form]');
    await expect(form.locator('[name=pickup]')).toHaveValue(value);
    await expect(form).toBeInViewport();
    await form.locator('[name=item]').fill('Riesling');
    await form.getByRole('button', { name: 'Email request' }).click();
    expect(new URL(await opened(page)).searchParams.get('body')).toContain(`Preferred pickup: ${words}`);
  });
}

// The first screen of a store page: the scenery of the home page from edge to edge, everything to press in sight, and words that stay
// readable on the picture.
test('a store page opens with its scenery, its buttons and readable words', async ({ page }) => {
  test.slow();
  for (const [width, height] of [[360, 640], [390, 664], [412, 915], [667, 375], [820, 1180], [1024, 768], [1100, 1000], [1180, 820], [1280, 800], [1440, 900], [1920, 1080]]) for (const address of added.filter(address => address.startsWith('/stores/'))) {
    const where = `${address} at ${width}x${height}`;
    await page.setViewportSize({ width, height });
    await page.goto(address);
    await page.evaluate(async () => { await document.fonts.ready; await document.querySelector('.scene img').decode(); });
    const seen = await page.evaluate(() => {
      const scene = document.querySelector('.scene').getBoundingClientRect(), lamp = document.querySelector('.board [data-lit]')?.getBoundingClientRect();
      const words = [...document.querySelectorAll('.top nav a, .top .pill, .sign h1 span, .town, .actions a')].filter(el => el.offsetParent).map(el => {
        const range = document.createRange(), shown = getComputedStyle(el);
        range.selectNodeContents(el);
        const { left, right } = range.getBoundingClientRect(), { top, bottom } = el.getBoundingClientRect();
        return { name: el.textContent, color: shown.color, large: parseFloat(shown.fontSize) >= 24, box: [left, top, right, bottom].map(Math.round) };
      });
      return { words, wide: scene.left === 0 && scene.right === innerWidth, starts: scene.top / innerHeight, button: Math.max(...[...document.querySelectorAll('.actions a')].map(el => el.getBoundingClientRect().bottom)) / innerHeight, lamp: lamp && [(lamp.left + lamp.width / 2) / innerWidth, (lamp.top + lamp.height / 2) / innerHeight] };
    });
    expect(seen.wide, `${where}: edge to edge`).toBe(true);
    expect(seen.starts, `${where}: the scenery begins on the first screen`).toBeLessThan(.6);
    expect(seen.button, `${where}: every button is in sight`).toBeLessThan(1);
    if (seen.lamp) {
      expect(seen.lamp[0], `${where}: its lamp is in the middle of the free side`).toBeCloseTo(width > height ? .68 : .5, 1);
      expect(seen.lamp[1], `${where}: its lamp is in sight`).toBeLessThan(.95);
    }
    await page.addStyleTag({ content: '.top *, .sign * { color: transparent !important } .number::before { display: none !important }' });
    const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
    const behind = await page.evaluate(async ([picture, words]) => {
      const image = new Image(), pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      pen.canvas.width = image.width; pen.canvas.height = image.height;
      pen.drawImage(image, 0, 0);
      // The brightest spot behind the words of the size of a stroke, or behind dark words the darkest.
      return words.map(({ box: [left, top, right, bottom], color }) => {
        const { data, width, height } = pen.getImageData(left, top, right - left, bottom - top), dark = parseInt(color.match(/\d+/)[0]) < 128;
        let worst, most = dark ? 1e9 : -1;
        for (let y = 0; y + 2 < height; y += 2) for (let x = 0; x + 2 < width; x += 2) {
          const sum = [0, 0, 0];
          for (const dy of [0, 1]) for (const dx of [0, 1]) for (const c of [0, 1, 2]) sum[c] += data[4 * ((y + dy) * width + x + dx) + c] / 4;
          const light = sum[0] * .3 + sum[1] * .6 + sum[2] * .1;
          if (dark ? light < most : light > most) { most = light; worst = sum; }
        }
        return worst;
      });
    }, [picture, seen.words]);
    const faint = seen.words.map((word, i) => [word.name, contrast(word.color, behind[i]), word.large ? 3 : 4.5]).filter(([, ratio, least]) => ratio < least).map(([name, ratio]) => `${name}: ${ratio.toFixed(1)}`);
    expect(faint, `${where}: words too faint on the picture`).toEqual([]);
  }
});

// The two Walton pages show the same board, each with its own lamp and number, and never the front of the Hiller Road shop.
test('each store page shows its own shop', () => {
  for (const number of ['4289', '4290']) {
    const html = read(`stores/walton-${number}/index.html`);
    expect(html.match(/<i data-lamp="(\d+)" data-lit>/)[1]).toBe(number);
    expect(html.match(/<b>(\d+)<\/b>/)[1]).toBe(number);
    expect(html).not.toMatch(/<(img|source)[^>]*(finale|storefront)/);
  }
  expect(read('stores/hiller-road/index.html')).toContain('/assets/finale-wide.webp');
  // Where the lamps stand is written in lakes.css and again in pages.css.
  const lamps = [...read('pages.css').matchAll(/\[data-lamp="(\d+)"\] \{(?: --size: [\d.]+;)? left: ([\d.]+)%; top: ([\d.]+)%/g)].map(([, shop, left, top]) => `${shop} ${left} ${top}`).sort();
  const pins = [...read('lakes.css').matchAll(/ *i\[data-pin=(?:walton-)?(\w+)\] \{ left: ([\d.]+)%; top: ([\d.]+)%/g)].map(([, shop, left, top]) => `${shop.replace('hiller', '2065')} ${left} ${top}`).sort();
  expect(pins).toHaveLength(6);
  expect(lamps).toEqual(pins);
});

// "Find a store" has to end with something to press in sight: Call and Directions of the first shop.
test('Find a store lands with Call and Directions in sight', async ({ page }) => {
  test.slow();
  for (const [width, height] of [[320, 568], [360, 640], [360, 740], [390, 664], [412, 785], [768, 600], [844, 390], [880, 900], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const from of ['/', '/stores/walton-4289/']) {
      await page.goto(from);
      await page.locator('header').getByRole('link', { name: 'Find a store' }).click();
      await expect(async () => {
        const [head, name, phone] = await page.evaluate(() => [document.querySelector('.site-header'), document.querySelector('.location-list h3'), document.querySelector('.branch-phone')].map(el => el.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]));
        expect(name[0], 'the name of the shop is not under the header').toBeGreaterThan(head[1]);
        expect(phone[1], 'and the phone number is above the edge').toBeLessThanOrEqual(height - 8);
      }, `from ${from} at ${width}x${height}`).toPass({ timeout: 8000 });
    }
  }
});

// The chosen shop and drink are read in full.
test('no choice in the order form is cut off', async ({ page }) => {
  for (const width of [320, 360, 390, 412, 480, 768, 880, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#pickup-request');
    const cut = await page.evaluate(async () => {
      await document.fonts.ready;
      const pen = document.createElement('canvas').getContext('2d');
      return [...document.querySelectorAll('.order-selects select')].flatMap(select => {
        const shown = getComputedStyle(select), room = select.clientWidth - parseFloat(shown.paddingLeft) - parseFloat(shown.paddingRight);
        pen.font = `${shown.fontWeight} ${shown.fontSize} ${shown.fontFamily}`;
        return [...select.options].map(option => option.textContent).filter(words => pen.measureText(words).width > room);
      });
    });
    expect(cut, `${width}px`).toEqual([]);
  }
});

test('every page gets the security headers', async ({ request }) => {
  for (const address of [...pages, '/site.js', '/assets/favicon.png']) {
    const headers = (await request.get(address)).headers();
    expect(headers['content-security-policy'], address).toBe(POLICY);
    expect(headers['x-content-type-options'], address).toBe('nosniff');
    expect(headers['referrer-policy'], address).toBe('strict-origin-when-cross-origin');
    expect(headers['strict-transport-security'], address).toContain('max-age=');
    expect(headers['permissions-policy'], address).toContain('camera=()');
  }
});

// The policy must not stop anything on the home page, with every animation running.
test.describe('the home page under the security policy', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' }, viewport: webkit ? { width: 390, height: 844 } : { width: 1280, height: 860 } });

  test('still animates, pairs drinks and prepares requests', async ({ page }) => {
    test.setTimeout(120_000);   // GitHub's machines have no graphics card: a heavy scene needed more than 20 seconds there
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
    await expect(page.locator('.has-liquid').first()).toBeAttached();   // the planets are drawing
    await page.getByRole('button', { name: 'Find my pour' }).click();
    await page.getByRole('dialog').getByLabel('Drink').selectOption('Wine');
    await page.getByRole('link', { name: 'Add to pickup request' }).click();
    // The link's smooth scroll may still be moving, so go there until the pour scene starts.
    await expect(async () => {
      await page.locator('#custom-order').evaluate(section => section.scrollIntoView({ behavior: 'instant' }));
      if (await page.locator('[data-stage]').count()) await expect(page.locator('[data-stage]')).toHaveClass(/has-scene/, { timeout: 1000 });
    }).toPass({ timeout: 60_000 });
    await page.locator('[data-order-form]').getByRole('button', { name: 'Email request' }).click();
    expect(await opened(page)).toMatch(/^mailto:planetbeverage@yahoo\.com\?/);
    await page.evaluate(() => { scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); return new Promise(done => setTimeout(done, 500)); });   // and let the last scene start
  });
});

test('unknown addresses get a real "not found" page', async ({ page, request }) => {
  for (const address of ['/robots.txt.bak', '/stores/nowhere', '/a/b/c']) {
    const response = await request.get(address);
    expect(response.status(), address).toBe(404);
    expect(await response.text(), address).toContain('<title>Page not found | Planet Beverage</title>');
  }
  const bare = await page.context().newPage();
  await bare.goto('/a/b/c');
  await expect(bare.getByRole('heading', { level: 1 })).toContainText('Lost in orbit.', { ignoreCase: true });
  for (const [width, height] of [widths[1], widths[3]]) {   // phones and computers get different pictures
    await bare.setViewportSize({ width, height });
    const broken = await bare.evaluate(async () => (await Promise.all([...document.images].map(image => image.decode().catch(() => image.decode()).then(() => '', () => image.src)))).filter(Boolean));
    expect(broken).toEqual([]);
  }
  expect(await bare.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(16, 13, 11)');
  await bare.close();
});

test('search engines can find every page', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toContain(`Sitemap: ${LIVE}/sitemap.xml`);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]).sort();
  expect(listed).toEqual(pages.map(address => LIVE + address).sort());
  expect(fs.existsSync(path.join(site, '404.html'))).toBe(true);
});

test('short links for signs and messages work', async ({ request }) => {
  const expected = {
    '/order': '/#pickup-request',
    '/order?fbclid=x': '/?fbclid=x#pickup-request',   // as Facebook sends people
    '/stores': '/#visit',
    '/stores/': '/#visit',
    '/hiller': '/stores/hiller-road/',
    '/4289': '/stores/walton-4289/',
    '/4290': '/stores/walton-4290/',
    '/facebook': 'https://www.facebook.com/planetbeveragewb/',
    '/messenger': 'https://m.me/planetbeveragewb',
  };
  for (const [from, to] of Object.entries(expected)) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(302);
    expect(response.headers().location, from).toBe(to);
  }
});
