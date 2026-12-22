// The added pages, and the Cloudflare rules (headers, redirects, 404, search files) behind every page.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test as plain } from '@playwright/test';
import { test, expect, opened, pages, read, site, structuredData, webkit } from './shared.mjs';

const require = createRequire(import.meta.url);
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const added = pages.filter(page => page !== '/');
const LIVE = 'https://planet-beverage.pages.dev';
const widths = [[360, 640], [390, 844], [820, 1180], [1440, 900]];
const POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const channel = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const light = rgb => rgb.reduce((sum, v, i) => sum + channel(v) * [.2126, .7152, .0722][i], 0);
const contrast = (color, behind) => {
  const [a, b] = [light(color.match(/[\d.]+/g).slice(0, 3).map(Number)), light(behind)].sort((x, y) => y - x);
  return (a + .05) / (b + .05);
};

test('the expected pages are there', () => {
  expect(added).toEqual(expect.arrayContaining(['/party/', '/privacy/', '/stores/hiller-road/', '/stores/walton-4289/', '/stores/walton-4290/']));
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
  expect(pickups(read('party/index.html'))).toEqual(pickups(home));
  for (const [slug, value, number] of [['hiller-road', 'hiller', '2065'], ['walton-4289', 'walton-4289', '4289'], ['walton-4290', 'walton-4290', '4290']]) {
    const html = read(`stores/${slug}/index.html`);
    expect(html, slug).toContain(`<h1><span class="number">${number}</span>`);
    expect(html, slug).toContain(`href="/party/?pickup=${value}"`);
    expect(html.match(/also say which shop: ([^.]+)\./)[1], slug).toBe(value === 'hiller' ? 'Hiller Road' : `${number} W Walton`);
  }
  for (const file of [...pages.map(address => `${address}index.html`), '404.html']) {
    const html = read(file), own = slugs.findIndex(slug => file.includes(slug));
    for (const [words, link] of html.matchAll(/href="tel:([^"]*)"|\(\d{3}\) \d{3}-\d{4}/g)) expect(own < 0 ? phones : [phones[own]], `${file} phone`).toContain(link ?? `+1${words.replace(/\D/g, '')}`);
    for (const [words] of html.matchAll(/[\w.+-]+@(?![\d.]+x\.)[\w-]+\.\w+/g)) expect(words, file).toBe('planetbeverage@yahoo.com');
    for (const [, slug, words] of html.matchAll(/href="\/stores\/([\w-]+)\/">(?:<strong>)?(\d+)/g)) expect(words, `${file} link to ${slug}`).toBe(slug === 'hiller-road' ? '2065' : slug.slice(-4));
  }
});

test('a store\'s email request names that store', async ({ page }) => {
  for (const [slug, pickup] of [['hiller-road', '2065 Hiller Rd'], ['walton-4289', '4289 W Walton Blvd'], ['walton-4290', '4290 W Walton Blvd']]) {
    await page.goto(`/stores/${slug}/`);
    const mail = new URL(await page.getByRole('link', { name: 'Email a pickup request' }).getAttribute('href'));
    expect(mail.pathname).toBe('planetbeverage@yahoo.com');
    expect(mail.searchParams.get('body')).toContain(`Preferred pickup: ${pickup}`);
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
  test.use({ contextOptions: { reducedMotion: 'no-preference' }, viewport: { width: 1280, height: 860 } });
  test.skip(webkit, 'the planets are drawn with the software graphics that only the Chrome run switches on');

  test('still animates, pairs drinks and prepares requests', async ({ page }) => {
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
    }).toPass({ timeout: 20_000 });
    await page.locator('[data-order-form]').getByRole('button', { name: 'Email request' }).click();
    expect(await opened(page)).toMatch(/^mailto:planetbeverage@yahoo\.com\?/);
    await page.mouse.wheel(0, 100_000);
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
