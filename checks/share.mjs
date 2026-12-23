// The pictures that Facebook, Messenger, iMessage and WhatsApp show beside a shared link: 1200 x 630, one per page.
// They are drawn from the pages themselves: same stylesheet, fonts, logo and photo, and the address is read
// from each store page, so a picture cannot say something its page does not.
//
//   node share.mjs      redraws every dist/<page>/share.jpg and writes share.json
//
// share.json remembers the words each picture was drawn from. If a page's heading or address changes,
// the page checks fail until this is run again. Run it by hand after a new logo or photo.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(process.env.SITE_DIR || path.join(here, '../dist'));
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const pick = (html, pattern) => html.match(pattern)[1];

const frame = (inner, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/pages.css">
<style>
  html { font-size: 20px; }
  body { display: block; width: 1200px; height: 630px; min-height: 0; overflow: hidden; position: relative; }
  .card { position: absolute; inset: 0; z-index: 1; display: grid; grid-template: auto 1fr / minmax(0, 1fr) auto; column-gap: 56px; padding: 46px 72px 50px; }
  .brand { position: relative; z-index: 2; grid-column: 1 / -1; display: flex; align-items: center; gap: 18px; font: 700 34px/1 "DM Sans", system-ui, sans-serif; }
  .brand img { width: 112px; height: auto; }
  .words { align-self: end; }
  .store { padding: 0; }
  .store .number { font-size: 292px; margin-top: 0; }
  .store .street { font-size: 92px; }
  .town { margin: 14px 0 0; font-size: 38px; line-height: 1.2; }
  .sub { margin: 36px 0 0; max-width: 640px; font-size: 42px; line-height: 1.2; }
  .photo { align-self: end; margin: 0; width: 478px; max-width: none; padding: 11px; }
  .photo figcaption { font-size: 22px; padding: 10px 4px 2px; }
  ${extra}
</style></head><body>
<div class="card">
<div class="brand"><img src="/assets/planet-logo.webp" width="254" height="201" alt=""><span>Planet Beverage</span></div>
${inner}
</div>
</body></html>`;

// The amber planet from the "not found" page, to the right of the words.
const planet = `
  body::before { content: ""; position: absolute; inset: 0; background: url(/assets/hero-wide.webp) 150px 44% / 1200px auto no-repeat; }
  body::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, #100d0b 150px, #100d0bd9 40%, #100d0b59 62%, #100d0b00 82%), linear-gradient(#100d0b00 70%, #100d0b99); }
  .store .number::before { box-shadow: none; }`;

// A store's card repeats the top of its page. A page with a photo shows the photo; the others show the planet.
function store(page) {
  const html = read(`${page}/index.html`);
  const heading = pick(html, /(<h1>[\s\S]*?<\/h1>)/), town = pick(html, /(<p class="town">[^<]*<\/p>)/);
  const photo = html.match(/<figure class="photo">[\s\S]*?<\/figure>/)?.[0].replace(/ alt="[^"]*"/, ' alt=""') || '';
  return frame(`<section class="store words">${heading}${town}</section>${photo}`, photo ? '' : planet);
}

// The other pages show their own heading and one line about them.
function titled(page, line) {
  const html = read(`${page}/index.html`), heading = pick(html, /(<h1>[\s\S]*?<\/h1>)/).replace(' <em>', '<br><em>');
  if (!pick(html, /<main([\s\S]*)<\/main>/).toLowerCase().includes(line.toLowerCase().slice(0, -1))) throw new Error(`The ${page} page no longer says "${line}" Change that line in share.mjs, then run "node share.mjs".`);
  return frame(`<div class="words">${heading}<p class="sub">${line}</p></div>`, `h1 { font-size: 168px; }${planet}`);
}

export const cards = () => ({
  'stores/hiller-road': store('stores/hiller-road'),
  'stores/walton-4289': store('stores/walton-4289'),
  'stores/walton-4290': store('stores/walton-4290'),
  party: titled('party', 'Work out how much to get.'),
  privacy: titled('privacy', 'What this website does with your information.'),
});

// What a picture was drawn from: its words and its layout. The logo and photos are other AIs' files and are
// left out on purpose, so a change of theirs never fails their checks because of these pictures.
export const drawnFrom = card => crypto.createHash('sha256').update(card).digest('hex').slice(0, 16);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.env.PORT ||= '4198';
  const [{ start }, { chromium }] = [await import('./server.mjs'), await import('@playwright/test')];
  const server = start(), origin = `http://127.0.0.1:${process.env.PORT}`;
  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const all = cards(), record = {};
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const card = url.pathname.startsWith('/share-card/') && all[url.pathname.slice('/share-card/'.length)];
    return card ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: card }) : route.continue();
  });
  const page = await context.newPage();
  for (const [name, card] of Object.entries(all)) {
    await page.goto(`${origin}/share-card/${name}`);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
    await page.screenshot({ path: path.join(site, name, 'share.jpg'), type: 'jpeg', quality: 82 });
    record[name] = drawnFrom(card);
    console.log(`${name}/share.jpg  ${fs.statSync(path.join(site, name, 'share.jpg')).size} bytes`);
  }
  fs.writeFileSync(path.join(here, 'share.json'), `${JSON.stringify(record, null, 2)}\n`);
  await browser.close();
  server.close();
}
