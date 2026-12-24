// 'The planet keeps its place and size while its colours are stirred' measured 2.6 instead of at most 2.5 pixels in WebKit once. Does the
// planet move, or does the measurement waver? The page stays at the same place of the change, only the colours go on.
import { test } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { openPaused, playUntil, picture, play, outline } from './clock.mjs';
import { playSection } from './shop.mjs';
test.use({ contextOptions: { reducedMotion: 'no-preference' } });
test('where the edge of the planet is found', async ({ page, browserName }) => {
  test.setTimeout(600_000); await openPaused(page, 1200, 640); await playUntil(page, '.hero-visual', 'has-swirl');
  await page.addStyleTag({ content: `.site-header, .hero-layout { visibility: hidden } .hero-visual::after { display: none !important } .hero-visual, .hero-art { transform: none !important; scale: none !important; translate: none !important }` });
  const go = async share => { await playSection(page, '#top', share); await play(page, 0); await playUntil(page, '.hero-visual', 'has-liquid'); }, say = text => appendFileSync(process.env.OUT, `${browserName} ${text}\n`), n = v => v.map(x => x.toFixed(1)).join(' ');
  const still = async () => { const tag = await page.addStyleTag({ content: '.hero-liquid { visibility: hidden } .hero-visual picture { visibility: visible !important }' }), shot = await picture(page); await tag.evaluate(t => t.remove()); return shot; };
  const rest = []; for (const share of [0, .5, 1]) { await go(share); rest.push(await outline(page, await still())); } say(`still pictures: ${rest.map(n).join(' | ')}`);
  for (const share of [.28, .33, .39, .6, .67, .72]) {
    await go(share); const found = [];
    for (let moment = 0; moment < 7; moment++) {
      const drawn = await outline(page, await picture(page)), [beer, wine] = await page.evaluate(() => [...document.querySelectorAll('.hero-art')].slice(1).map(f => Number(f.style.opacity))), place = rest[0].map((from, i) => from + (rest[1][i] - from) * beer + (rest[2][i] - rest[1][i]) * wine);
      found.push(drawn.map((v, i) => v - place[i])); await page.clock.fastForward(430);
    }
    const off = found.map(([x, y, r]) => Math.max(Math.hypot(x, y), Math.abs(r))); say(`${Math.round(share * 100)}%: off ${n(off)} | right ${n(found.map(f => f[0]))} | down ${n(found.map(f => f[1]))} | bigger ${n(found.map(f => f[2]))}`);
  }
});
