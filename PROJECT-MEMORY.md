# Project memory

What every AI should know before changing this site. The routine to follow is in [AGENTS.md](AGENTS.md). The current plan is in [update.txt](https://github.com/wblanc0121/Planet-bev/blob/coordination/update.txt) on the coordination branch. When something here changes, update this page in the same commit.

## The owner's rules

- Do not redesign anything unless the owner asks.
- Preserve every animation, interaction, picture and phone layout.
- Show the owner each change, one at a time.
- Site changes go live only when the owner says publish.
- AIs work in the open, so everyone sees each other's changes.
- The owner reads on a phone. Keep anything meant for the owner short and plain.

## Store facts that must stay right

| Store | Address | Phone | Pickup value |
| --- | --- | --- | --- |
| Hiller Road | 2065 Hiller Road, West Bloomfield Township, MI 48324 | (248) 681-3100 | `hiller` |
| Walton 4289 | 4289 W Walton Boulevard, Waterford, MI 48329 | none listed | `walton-4289` |
| Walton 4290 | 4290 W Walton Boulevard, Waterford, MI 48329 | none listed | `walton-4290` |

- Requests from every store go to one address, planetbeverage@yahoo.com, or to the Messenger chat m.me/planetbeveragewb. The site only prepares the message. The customer sends it.
- The site never promises price or stock. The shop confirms both.
- The Cookie Crumble pick (December 10, 2026), the Winter Wonderland pick (December 2) and the BusinessRate note (October) are dated posts from the shop's Facebook page, updated by hand. Sources are in README.md.

## How the site works

- `dist/` is the whole site. There is no build step.
- `index.html` holds the text and links. `styles.css` and `order-motion.css` hold the look.
- `site.js` runs the menu, planets, drink guide, order form and the Pause motion button. `story.js` turns scroll position into CSS values such as `--enter`, `--ticket` and `--rise`.
- `liquid.js` draws all three planets, and the fade between them, on one canvas that lies exactly on the still pictures. `bloom.glsl.js` adds foam or a wine swirl inside the planet, only while one fades into the next. `orbit.js` draws the pour with Three.js, and loads only when a visitor gets near it.
- `ride.js` is the camera flight with the whiskey, from the bottle down into the glass, between the cooler picks and the order section. It follows the scroll. Sizes and light are in `ride-world.js`, the whiskey in `ride-liquor.js`, the glass, ice and bottle in `ride-glass.js`. `site.js` adds the block and loads these files only when a visitor comes near.
- `cooler.js` decides when the drinks of the cooler picks slide down the bar, `cooler-bar.js` draws them. `lakes.js` with `lakes-water.js` is the store map, `finale.js` with `finale-lights.js` the shop at night. `voyage.js` holds what the scenes share.
- Every scene waits for a calm moment to prepare itself (`calm` in `voyage.js`): the page stands still, and no drink and no words are on their way. Only a scene that is about to be seen does not wait.
- `stores/`, `party/`, `privacy/` and `404.html` are pages of their own with `pages.css`. The home page leads to them from the store names, the order ticket and the footer.
- With motion paused, or for people who ask their device for less motion, the pictures stand still, the ride is not there and everything still works. The ride also leaves itself out where a device cannot draw it. Without JavaScript, the email and Messenger links still work.

## Things that must change together

- **Pour picture and `orbit.js`.** The shader has positions measured from `order-pour.webp`: glass, bottle, counter and stream. A new or re-cropped picture needs new positions. `ride-world.js` cuts the blurred bar around the ride out of the same picture, and the ride ends on the glass in it (`glassIn` in `site.js`). On wide screens the picture starts higher while the amber opens, so that the glass is in sight (`followGlass`).
- **Planet pictures, `liquid.js` and `bloom.glsl.js`.** The shaders expect the planet at 68% across in the wide pictures and in the middle of the phone pictures. All three planets share these positions. The foam and the swirl leave the ring and the hop of the beer planet uncovered, at places measured from the pictures.
- **The parts of the ride.** Some things are written down in two places: the curve and width of the stream (`ride-world.js` and the shaders in `ride-liquor.js`), the waves of the drink (shader and `height` in `ride-liquor.js`), the way around the stream (`beside` in `ride.js`, the big drops in `ride-liquor.js`), the cuts of the glass (`ride-glass.js`, `mirror` in `ride-liquor.js`), the ice cubes (`ice` in `ride-glass.js`) and the way between them (`inside` in `ride.js`), the hole in the amber at the end (`ride.js`, `hole` in `site.js`) and the graphics settings (`ride.js`, `addRide` in `site.js`).
- **Picture position in CSS and in the shaders.** Phones use `center 57%` for the planets in `styles.css` and `.43` in `liquid.js` (measured from the bottom). If they differ, the picture jumps when the animation starts. For the pour the values in `voyage.css` count. `orbit.js` and the end of the ride read them from there.
- **The way of the bar.** The page scrolls 79svh while the bar stays put. The number is in `cooler.css` and in `measure` of `cooler.js`.
- **Stand-in letters.** Fonts that are already on the device, sized like ours, keep the page from jumping while ours arrive. They are at the top of `styles.css` and of `pages.css`.
- **Headline and intro.** The first planet's words are in `index.html` and again in `site.js`. The words for beer and wine are only in `site.js`.
- **Screen sizes.** The phone planets and phone menu switch at 650px in `index.html`, `styles.css`, `liquid.js` and `site.js`. The pour switches at 720px in `styles.css` and `orbit.js`. The rule for short screens is the same line in `story.js` and `styles.css`.
- **Drink names in code.** `spirits`, `beer`, `wine` and `cooler` link the order form, category links, the guide in `site.js`, the lighting in `orbit.js` and picture names such as `beer-world.webp`.
- **Store details.** Each address is in the search data at the top of `index.html`, the pickup list, the locations, the map links and the store's own page in `stores/`. The checks compare them. The shop's email is in the search data, the hidden draft link that `site.js` reads, and the no-JavaScript link.
- **Section names and the checks.** The tests and `tests/compare.mjs` find screens by names in `index.html` such as `#top`, `#shelves`, `#custom-order`, `#visit` and `#pair`. Rename one and update them too.

## Decisions and why

- **Three planets change as you scroll** (4fa5abb). This replaced round planet buttons after the owner's feedback.
- **Custom order is the main button, Find my pour comes second** (4fa5abb).
- **Request links go straight to the form, and the ticket moves only a little** (c2ac8e3). On phones the form used to move away while people tried to tap it.
- **Links and buttons never move because they are touched.** Parts of the page used to snap into place when a link in them took focus, and taps on the shop's phone number were lost. The order heading and the ticket now slide in with the scroll itself, and stand still in browsers that cannot do that (`order-motion.css`). `tests/tap.spec.mjs` guards it.
- **A ride with the whiskey into the glass.** The owner asked for a camera that flies with the liquor. Links to the order form skip it, nobody ever has to wait for it, and whatever shows through at the end can be pressed.
- **Pictures stay visible if an animation fails.** WebGL problems fall back to the still picture.
- **A picture that the browser refuses is handed over again.** WebKit, so every iPhone, refuses a picture that it is decoding at that moment, and the scene stayed black. The opening asks after every picture, the other scenes only in WebKit (`refused` in `voyage.js`).
- **The first view comes first.** The planet is the first picture in line. The logo is a picture made from the drawing `art/planet-logo.svg`, because WebKit needs long to paint a drawing. The bar prepares itself 2.5 seconds after loading or in the first calm moment after the page has been moved, everything else later. Its files and pictures travel long before.
- **Long orders are copied, not put in the email link**, because some mail apps cut long links off (`site.js`).
- **Published from GitHub through Cloudflare Pages** (1858a84). The first ChatGPT Sites address still asked visitors to log in. Never upload by hand: the site and this repo would no longer match.
- **The branch `live` is the last version that passed every check.** Only the checks move it, so one bad push cannot take the site down.
- **Each AI reserves files in [TASKS.md](https://github.com/wblanc0121/Planet-bev/blob/coordination/TASKS.md) on coordination first**, because several AIs share this repo and one GitHub account.

## Tried and dropped

- Round planet buttons with small pictures (added in 57d8c1f, removed in 4fa5abb).
- Small pictures on the category links (removed in 4fa5abb).
- A large slide and tilt on the order ticket (b03b74e, made small in c2ac8e3).
- A camera dive into the planets, with liquid filling the whole screen and a longer scroll (220svh, 8ebcb24). The owner tried it on the preview link and prefers the planets staying in the same spot, a simple fade and the short scroll (155svh).
- Hops and grapes drawn by the shader. They looked made by a computer next to the photographs.

## Open questions

- A liquid ring around the planets (`grok/rings`) waits for the owner. It is not part of the combined version.
- With a mouse, a press on Request this drink or on a link in the store list can still be lost if the page catches up in the middle of the press, right after a fast scroll. Taps with a finger were never lost in our tests. A second press works.
- Questions waiting for the owner, such as store hours, web address and product data, are at the end of [update.txt](https://github.com/wblanc0121/Planet-bev/blob/coordination/update.txt) on coordination.
