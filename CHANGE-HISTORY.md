# Planet Beverage change history

[Public storefront](https://planet-beverage.pages.dev)

The starting point was commit `20fd0eb`. It already had the amber planet, cooler picks, a pickup form and three locations. The two earlier site revisions remain in Git so the original commit hashes and diffs are preserved.

## Changes I made, in order

1. **57d8c1f — Interactive planets and pairing guide.** I added beer and wine artwork, clickable planet thumbnails and a drink finder with nine flavor and food pairings. A suggestion could prefill a pickup request. I published this version privately through ChatGPT Sites.
2. **Hosting change outside Git.** I switched Sites to public. I initially verified only the setting. After you reported a login prompt, I reproduced HTTP 401 without cookies. I published the static storefront separately on Cloudflare Pages and verified anonymous access. The original ChatGPT URL may still prompt for login.
3. **4fa5abb — Scroll-driven hero.** After your feedback on the circular controls, I replaced the thumbnails with a three-scene scroll sequence and text indicators. I restored the custom order action to primary placement and added amber currents, rising bubbles and wine swirls.
4. **b03b74e — Motion throughout the page.** I added reversible transitions for the cooler photos, pickup ticket, pour, storefront, address list and footer. I corrected the off-center mobile spirits crop to match the other two planets. The layout keeps both picks available with motion disabled.
5. **c2ac8e3 — Pickup interaction fix.** Browser tests exposed a moving target on mobile. I shortened the ticket entrance and routed product and location requests directly to the form. I published the resulting site on Cloudflare Pages and checked the changed files against the public URL.

## Inspect or restore

Run these commands in the cloned repository. The tags identify source snapshots. A checkout does not change production.

```sh
git log --reverse --oneline before-redesign..public-release
git diff --stat before-redesign public-release
git show 4fa5abb
git worktree add ../planet-before before-redesign
```

## Per-commit file changes
### 57d8c1f Add interactive drink planets and pairing guide with pickup integration


 dist/assets/beer-world-mobile.webp | Bin 0 -> 145346 bytes
 dist/assets/beer-world.webp        | Bin 0 -> 246692 bytes
 dist/assets/wine-world-mobile.webp | Bin 0 -> 95550 bytes
 dist/assets/wine-world.webp        | Bin 0 -> 166322 bytes
 dist/index.html                    |  22 +++++++++++++--
 dist/site.js                       |  56 +++++++++++++++++++++++++++++++++++++
 dist/styles.css                    |  51 +++++++++++++++++++++++++++++++++
 7 files changed, 127 insertions(+), 2 deletions(-)
### 4fa5abb Turn hero into three scroll-driven drink scenes


 dist/index.html | 17 +++++-------
 dist/liquid.js  | 38 +++++++++++++++++++++++---
 dist/site.js    | 85 ++++++++++++++++++++++++++++++++++++++++++---------------
 dist/styles.css | 58 +++++++++++++++++++++++----------------
 4 files changed, 138 insertions(+), 60 deletions(-)
### b03b74e Coordinate scroll through cooler, pour, store locations and horizon; align mobile planet crops


 dist/assets/hero-mobile.webp | Bin 98656 -> 148004 bytes
 dist/index.html              |  22 +++--
 dist/orbit.js                |   6 +-
 dist/order-motion.css        |  39 +++++++++
 dist/site.js                 |  18 +---
 dist/story.js                | 107 ++++++++++++++++++++++++
 dist/styles.css              | 191 +++++++++++++++++++++++++++++++++++++++++--
 7 files changed, 356 insertions(+), 27 deletions(-)
### c2ac8e3 Settle pickup ticket before interaction and link requests directly to it


 dist/index.html       | 22 +++++++++++-----------
 dist/order-motion.css |  6 ++++--
 dist/story.js         |  2 +-
 3 files changed, 16 insertions(+), 14 deletions(-)
