# Planet Beverage

**Working here as an AI agent? Start with [AGENTS.md](AGENTS.md) and [Chatlog.txt](https://github.com/wblanc0121/Planet-bev/blob/coordination/Chatlog.txt).** Register on first connection; check in with a task and expected result before work, report significant progress, and check out with verified results or blockers when done.


A static site for the three Planet Beverage shops in West Bloomfield Township and Waterford, Michigan.

[Live site](https://planet-beverage.pages.dev) · [Change history](CHANGE-HISTORY.md) · [Compare the original and current site](https://github.com/wblanc0121/Planet-bev/compare/before-redesign...public-release)

## Local preview

From this directory, run `python3 -m http.server 3000 --directory dist` and open http://localhost:3000. The site uses native JavaScript modules and needs an HTTP server. There is no dependency install or build step.

- `dist/index.html` contains the store copy, navigation and contact links.
- `dist/styles.css` defines the responsive layout, typography and motion.
- `dist/story.js` and `dist/order-motion.css` coordinate scroll effects below the hero.
- `dist/site.js` handles navigation, custom-order requests and motion preferences.
- `dist/liquid.js` animates the liquid in the hero backdrop, and `dist/bloom.glsl.js` stirs one planet into the next.
- `dist/orbit.js` draws the pour behind the order form in plain WebGL 2: the photograph on a bent net, with whiskey that moves.
- `dist/cooler.css`, `dist/cooler.js` and `dist/cooler-bar.js` hold the bar of the cooler picks: where everything stands and how it looks at rest, what happens when, and the moving scene.
- `dist/lakes.js` and `dist/finale.js` move the store map and the night ending. `dist/voyage.css` and `dist/voyage.js` hold what these parts share.
- `dist/stores`, `dist/privacy` and `dist/404.html` are the pages beside the home page. They share `dist/pages.css`. `dist/_headers` holds the security rules and `dist/_redirects` the short links, both for Cloudflare.

## Checks and publishing

Every push that changes the site, the tests or `.github` is [checked automatically](https://github.com/wblanc0121/Planet-bev/actions/workflows/site-checks.yml): does the site work on computers, tablets and phones, did someone else reserve these files, and what looks different from the live site. Each run has a short summary and a download with before and after pictures.

When a push to `main` passes, the branch `live` moves to that exact version. If a check fails, `live` stays where it is. Nobody pushes to `live` by hand.

Run the same checks on your own machine, with Node.js, Python and Google Chrome installed:

```sh
cd tests
npm ci
npx playwright test
python3 -m unittest discover -p 'test_*.py'
node compare.mjs BEFORE_DIR AFTER_DIR   # two copies of dist
```

The pages beside the home page, the phone fixes and the security rules have their own checks, also in WebKit, the engine of every iPhone browser. See [checks](checks/README.md).

The steps every AI follows are in [AGENTS.md](AGENTS.md). [PROJECT-MEMORY.md](PROJECT-MEMORY.md) holds the owner's rules and past decisions. [TASKS.md](https://github.com/wblanc0121/Planet-bev/blob/coordination/TASKS.md) shows who has reserved which files.

## Custom orders

Visitors can choose a preferred pickup store, add items and quantities, and open a prefilled draft in their email app. The email recipient is the contact published by the Hiller Road shop, planetbeverage@yahoo.com. Messenger copies the same request and opens the shop’s chat. Customers review and send their request in their chosen app. For a long email request the site keeps the full list available to copy and paste. Availability, price, and pickup are confirmed by the shop.

## Sources

- The [Planet Beverage Facebook page](https://www.facebook.com/planetbeveragewb/) provides the storefront photo. The globe logo was redrawn from the sign in that photo: `art/planet-logo.svg` is the drawing, the pages show it as a picture, because the iPhone's browser needs long to paint a drawing. Its coastlines come from Natural Earth (public domain) and its letters from TeX Gyre Schola Bold (GUST Font License).
- The [shop’s About page](https://www.facebook.com/planetbeveragewb/about/) lists the email, West Bloomfield address, and phone. The public [Facebook timeline](https://www.facebook.com/planetbeveragewb/) supplies the Cookie Crumble reel still and December 10, 2026 post, the December 2 Winter Wonderland Alani photo, and the words of the October 14 BusinessRate recognition. Its picture is not on the site, because it carries the words “Sample, do not copy”. The shop identifies itself as family-owned in that October post. These are dated editorial features with manual updates.
- The [Waterford retailer directory](https://www.lotterymap.com/retailers/michigan/waterford) lists Planet Beverage 4289 and Planet Beverage 4290 at their respective Walton Boulevard addresses.
- The amber planet, beverage category artwork and pouring-glass backdrop were generated for this site. The gin, the stout and the white wine of the drink guide were retouched from that artwork with the scripts in [art/pictures](art/pictures/README.md).
- The moving whiskey behind the order form and the camera flight through it use only the picture that lies there. Its close-up was enlarged with Real-ESRGAN (BSD licence). The script that cuts all of it is [art/pour/cut.py](art/pour/cut.py).
- The swirl between the planets is a computed flow of two liquids in a round glass. The script is [art/planet-swirl/stir.py](art/planet-swirl/stir.py).
- The board of the store map was rendered in Blender for this site. The lakes, their whiskey and the lamps are made by [art/lakes/fill.py](art/lakes/fill.py). Lake shapes come from the USGS National Hydrography Dataset, lake names from the USGS Geographic Names Information System, roads from USGS and Census TIGER data, and shop positions from Overture Maps addresses (release 2026-12-16.0).
- The night ending combines the shop's own storefront photo with the generated planet artwork. The ticket paper was made for this site.
- The bar, the glass and the can of the cooler picks were modelled and rendered in Blender for this site. The scripts are in [art/cooler-bar](art/cooler-bar/README.md), with a short guide for the next drink. The label of the can was redrawn from the shop's own December 2 photo of Winter Wonderland. That design and the Alani Nu name belong to their owner.
- [Santioni Spirits on Awwwards](https://www.awwwards.com/sites/santioni-spirits) was the reference for scroll-led beverage storytelling and playful liquid interactions.
- Barlow Condensed, DM Sans and Instrument Serif are distributed under the SIL Open Font License. Copies of the licenses are in `dist/assets/vendor`.
