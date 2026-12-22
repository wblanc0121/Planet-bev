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

The home page is opened once under the security policy. That check looks for `.has-liquid`,
`[data-stage].has-scene` (skipped if there is no stage), the "Find my pour" button and the "Email request" button; if you rename any of them,
update `pages.spec.mjs` in the same change.

After a publish, and once a day, `.github/health.py` compares the live site with the branch `live`.
