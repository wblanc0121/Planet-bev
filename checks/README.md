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
Where the network allows, `npx playwright install webkit` gets the engine. In WebKit a test cannot read the clipboard back,
so those lines only check what the page says, and the home page check and the live-check tests are skipped.

A new page needs only its `index.html` and a line in `sitemap.xml`; the checks find it by themselves.
Store facts on the new pages are compared with the home page, so change them in both places.
The shop's email address and the security policy are written out in the checks. If one changes, change the checks with it.
`health.spec.mjs` tests the live check described below.

The home page is opened once under the security policy. That check walks through it by these names:
`html[data-motion=on]`, `.has-liquid`, the "Find my pour" button, the "Drink" list in its dialog with the choice "Wine",
the "Add to pickup request" link, `#custom-order`, `[data-stage].has-scene` (skipped if there is no stage),
and the "Email request" button inside `[data-order-form]`. If you rename any of them, update `pages.spec.mjs` in the same change.
Every link on every page has to lead somewhere, so keep the ids `#pickup-request` and `#visit`, or change the short links with them.

After a publish, and once a day, `.github/health.py` compares the live site with the branch `live`.
GitHub stops the daily run after 60 days without activity in the repository. Turn it on again under Actions.
