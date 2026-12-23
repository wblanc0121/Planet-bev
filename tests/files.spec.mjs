// Checks the site's files without opening a browser.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const site = path.resolve(process.env.SITE_DIR || '../dist');
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const html = read('index.html');

test('every file the site points to exists', () => {
  const sources = fs.readdirSync(site).filter(name => /\.(html|css|js)$/.test(name));
  const missing = sources.flatMap(name =>
    [...read(name).matchAll(/["'(](\.\/[\w./-]+\.\w+)["')]/g)]
      .map(match => match[1])
      .filter(file => !fs.existsSync(path.join(site, file)))
      .map(file => `${name} points to ${file}`));
  expect(missing).toEqual([]);
});

test('no picture is cut short', () => {
  const pictures = fs.readdirSync(path.join(site, 'assets')).filter(name => /\.(webp|png)$/.test(name));
  expect(pictures.length).toBeGreaterThan(0);
  // A WebP states its own length, and a PNG ends with IEND. Browsers show half a picture without complaint.
  expect(pictures.filter(name => {
    const data = fs.readFileSync(path.join(site, 'assets', name));
    return name.endsWith('.png') ? data.toString('latin1', data.length - 8, data.length - 4) !== 'IEND'
      : data.length < 12 || data.readUInt32LE(4) + 8 !== data.length;
  })).toEqual([]);
});

// WebKit paints a drawing itself, in the middle of the first picture of the page. The small logo alone cost it 0.8 s here.
test('pictures in the page are no drawings', () => {
  expect([...html.matchAll(/<img[^>]+src="([^"]+\.svg)"/g)].map(match => match[1])).toEqual([]);
});

test('links within the page lead somewhere', () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]));
  const dead = [...html.matchAll(/href="#([^"]+)"/g)].map(match => match[1]).filter(id => !ids.has(id));
  expect(dead).toEqual([]);
});

test('links to other sites go to the shop\'s own pages or to maps', () => {
  const outside = [...html.matchAll(/href="(https?:[^"]+)"/g)].map(match => match[1]);
  const known = /^https:\/\/(www\.facebook\.com\/(planetbeveragewb\/|reel\/\d+\/)$|m\.me\/planetbeveragewb$|www\.google\.com\/maps\/search\/\?)/;
  expect(outside.length).toBeGreaterThan(0);
  expect(outside.filter(link => !known.test(link))).toEqual([]);
});

test('the site can be found, shared and read on phones', () => {
  expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
  expect(html).toMatch(/<title>[^<]*Planet Beverage[^<]*<\/title>/);
  expect(html).toMatch(/<meta name="description" content="[^"]{50,}">/);
  expect(html).not.toMatch(/noindex/);
  const picture = html.match(/property="og:image" content="https:\/\/[^/]+\/([^"]+)"/)[1];
  expect(fs.existsSync(path.join(site, picture))).toBe(true);
});

// These come from the owner's sources in README.md. A typo here sends customers to the wrong place.
test('search engines get the right store details', () => {
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const stores = data.location.map(({ address, telephone, email }) =>
    [address.streetAddress, address.addressLocality, address.addressRegion, address.postalCode, telephone, email]);
  expect(stores).toEqual([
    ['2065 Hiller Road', 'West Bloomfield Township', 'MI', '48324', '+1-248-681-3100', 'planetbeverage@yahoo.com'],
    ['4289 W Walton Boulevard', 'Waterford', 'MI', '48329', undefined, undefined],
    ['4290 W Walton Boulevard', 'Waterford', 'MI', '48329', undefined, undefined],
  ]);
  expect(data.location[0].sameAs).toEqual(['https://www.facebook.com/planetbeveragewb/']);
});
