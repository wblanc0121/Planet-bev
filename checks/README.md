# Page checks

Checks for what sits beside the home page: the store pages, party planner, privacy page, "not found" page,
short links, search files and security headers. `tests/` covers the home page itself.

`server.mjs` copies the parts of Cloudflare Pages that the plain Python server ignores
(`_headers`, `_redirects`, clean addresses and `404.html`), so the checks see what visitors will.

```sh
cd checks
npm ci
npx playwright test
```

GitHub runs these checks twice: in Chrome, and as an iPhone would (`BROWSER=webkit npx playwright test`:
WebKit, the engine of every iPhone browser, with a touch screen). The first iPhone run found a bug Chrome could not show.
Where the network allows, `npx playwright install webkit` gets the engine. Playwright's WebKit knows a permission for reading
the clipboard only; writing needs none. The live-check tests need no browser and run only once.
The home page's own tests run in WebKit too, with `iphone-home.config.mjs`. That run only reports and never stops a publish.

A new page needs its `index.html` with the head, header and footer of the pages here, a line in `sitemap.xml` and a line in
`share.mjs`. Then run `node share.mjs`, which draws its picture. The checks find the page by themselves.
A new store page must also be on the home page and in the list in `pages.spec.mjs`, or the checks stop it.
Some things are written out more than once. The checks compare the copies, so change all of them together:
- store facts: on the home page and on the store pages
- the header and footer: in every page here and in `404.html`
- the planner's rules: in `party/plan.js`, under "How the amounts are worked out", and in the worked examples in `party.spec.mjs`.
  Its limits (1000 guests, 8 hours) are also in the form and in the message in `party/party.js`
- "The shop confirms price, stock, and pickup.": on the planner, on the store pages and in the checks
- the shop's email address and the security policy: in the checks themselves

Each page has a share picture, `share.jpg`, for Facebook, Messenger and text messages. `node share.mjs` draws them from the pages.
Run it after changing a page's heading or address, the logo or a photo, then look at the pictures.
`privacy.spec.mjs` holds the site to the privacy page: one saved setting, a half-written request that stays in its browser tab,
and nothing a customer types in the planner or in the home page's order form is sent anywhere.
If the site has to do more, change the privacy page first (the owner approves its words), then that check.
`health.spec.mjs` tests the live check described below.
`home.spec.mjs` holds the home page to what once went wrong there on phones: jumping while it loads, an answer below the screen,
fields that make iPhones zoom in, copying, the store from a link (`/?pickup=walton-4289#pickup-request`), pictures a phone does not need at the start,
the drink guide's button on the smallest phones, and the planet when a phone is turned sideways.

The home page is opened once under the security policy. That check walks through it by these names:
`html[data-motion=on]`, `.has-liquid`, the "Find my pour" button, the "Drink" list in its dialog with the choice "Wine",
the "Add to pickup request" link, `#custom-order`, `[data-stage].has-scene` (skipped if there is no stage),
the first `[name=item]` field and the "Email request" button inside `[data-order-form]`. If you rename any of them, update `pages.spec.mjs` in the same change.
Every link on every page has to lead somewhere, so keep the ids `#pickup-request` and `#visit`, or change the short links with them.

After a publish, and once a day, `.github/health.py` compares the live site with the branch `live`.
GitHub stops the daily run after 60 days without activity in the repository. Turn it on again under Actions.
