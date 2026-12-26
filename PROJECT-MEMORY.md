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
- What the store pages say each shop sells: Hiller Road craft beer, wine and spirits. Walton 4290 beer, wine and spirits. Walton 4289 beer and wine. This follows the public [licence register of the Michigan Liquor Control Commission](https://customers.mlcc.michigan.gov/SoM_ActiveEscrowLicenseList), read on December 24, 2026, and `checks/pages.spec.mjs` holds the pages to it. Look there and ask the owner before changing it.
- The site never promises price or stock. The shop confirms both.
- The Cookie Crumble pick (December 10, 2026), the Winter Wonderland pick (December 2) and the BusinessRate note (October) are dated posts from the shop's Facebook page, updated by hand. Sources are in README.md.

## How the site works

- `dist/` is the whole site. There is no build step.
- `index.html` holds the text and links. `styles.css` and `order-motion.css` hold the look.
- `site.js` runs the menu, planets, drink guide, order form and the Pause motion button. `story.js` turns scroll position into CSS values such as `--enter`, `--ticket` and `--rise`.
- `liquid.js` draws all three planets on one canvas that lies exactly on the still pictures. While one turns into the next, the next drink runs once around the planet on its ring, with a head of foam in front, the ring sags into the globe, and what falls off it is stirred into the drink below (`bloom.glsl.js`). The flow is a real one, computed beforehand by `art/planet-swirl/stir.py` and kept in `assets/planet-swirl.webp`. It loads after the first planet stands. Until then, and where a device cannot draw it, one planet simply fades into the next. At rest the liquid moves by place, never by colour, and the bubbles that rise in the beer are cut out of its photograph.
- `orbit.js` draws the pour in plain WebGL 2, on a net that is bent like the glass, the bottle and the counter, and gets ready while visitors still look at the bar. While the page stands still, only the whiskey is drawn again.
- `flight.js` flies the camera through that pour on the way to the form: from the mouth of the bottle down along the whiskey, past the ice, and out to the view beside the form. It follows the scroll, takes 3.2 seconds at least, adds no scrolling, and ends exactly on the still picture. It never comes closer than three times, because beyond that the picture looks painted (an independent look, December 24). No scenery is modelled for it: it is the picture of the pour itself in two layers, the bar behind and the glass in front, with a close-up that was enlarged beforehand. It is not loaded for less motion or less data, and until it is there the still picture simply stays. It never starts before somebody's eyes: only who comes from above, after the part was out of sight, sees it.
- `cooler.js` decides when the drinks of the cooler picks slide down the bar, `cooler-bar.js` draws them. `lakes.js` with `lakes-water.js` is the store map, `finale.js` with `finale-lights.js` the shop at night. `voyage.js` holds what the scenes share.
- The canvas of the shop at night lies above the finished picture. It covers what is not lit yet, moves the liquid and the wet ground a few times a second, and stays empty everywhere else. With all lights on there is next to nothing to draw.
- Every scene waits for a calm moment to prepare itself (`calm` in `voyage.js`): the page stands still, and no drink and no words are on their way. Only a scene that is about to be seen does not wait (`urgent`), and neither does the stirring of the planets as long as a change is still ahead: whoever swipes right after opening the page has to see it. A part that a link glides past on the way to its goal is not meant by that, and neither is what lies below the goal, until the visitor goes on. An edge that shows beside a scene at work does not count either.
- `stores/`, `privacy/` and `404.html` are pages of their own with `pages.css`. The home page leads to them from the store names and the footer.
- With motion paused, or for people who ask their device for less motion, the pictures stand still and everything still works. Without JavaScript, the email and Messenger links still work.

## Things that must change together

- **Pour picture and `orbit.js`.** The shader has positions measured from `order-pour.webp`: glass, bottle, counter and stream. A new or re-cropped picture needs new positions. Those of the drink and the stream are there twice: in `whiskey`, which draws them, and in `isWet`, which says what has to be drawn again and again. What ripples and what is solid is painted in `order-pour-maps.webp` (made by `art/pour/cut.py`): only the whiskey moves, never the glass or the ice.
- **The flight and the pour picture.** `flight.js` and `art/pour/cut.py` hold where glass, stream, bottle, ice and whiskey lie in `order-pour.webp`, and from where it was taken. The parts of `order-pour-maps.webp` lie where `pack` in `orbit.js` looks for them, those of `order-pour-behind.webp` where `behind` in `flight.js` does. A new picture needs new places in both, and a new run of `cut.py`.
- **The shade over the pour.** It is written in the styles, on `.order-world::after`. `orbit.js` reads it there and draws it along with the picture. It understands a gradient from top to bottom and, below that, one with `90deg`, with their places in percent.
- **Planet pictures, `liquid.js` and `bloom.glsl.js`.** The shaders expect the planet at 68% across in the wide pictures and in the middle of the phone pictures. All three planets share these positions. The exact middle and radius of each are in `discs` in `liquid.js` and again in `art/planet-swirl/stir.py`, where the outlines of the rings, the hops and the grapes are traced by hand. The boxes of the hops and grapes are also in `floating` in `liquid.js`. New pictures need new numbers, new outlines and a new bake. Where the picture lies in the window is only in `styles.css` (`object-position`), also for upright tablets. `liquid.js` reads it there.
- **The stirred glass.** What lies where in `planet-swirl.webp` is written down in `stir.py` and in `glass`, `unpack`, `slopes`, `bare`, `rings` and `cutout` in `bloom.glsl.js`. `liquid.js` relies on `ring`, `vertexRound` and the cut-out hop there, and on the six steps of a change (`untried`). After a new bake, copy the two numbers that `stir.py` prints into `glass`. The way of the ring, how fast the new drink runs along it and how deep it sags (`ring`, `across`, `sag`) are in `stir.py`, `liquid.js` and `bloom.glsl.js`, because the flow was computed for exactly that way.
- **The store map.** `art/lakes/fill.py` makes its pictures: it carves the real shores into the old render of the board (`art/lakes/render`), sets the lamps and pours the whiskey. The formula of the whiskey stands in `pour` there and again in `lakes-water.js`. The canvas is clear and lets the still picture show, except on the lakes and in the light of the lamps. The empty lakes are a second picture below it (`.lakes-dry`). How the board lies in the pictures and how far the lamps light the wood are numbers in `views`. The places of lamps, house numbers and lake names are in `lakes.css`, and there the canvas begins at 27% of the wide board, because no lake moves left of that. The two Walton shops face each other across the road. On the board they stand side by side, or one lamp would cover the other.
- **The two pictures of the shop at night and `finale-lights.js`.** `FRAMES` holds their edges, the place of the planet and the part that changes, measured from the pictures. The edge of that part must not cut a drop in two. `art/pictures/finale.py` holds the same places. Bright things have to stay above the roof, because the canvas darkens everything below it while the lights are off.
- **Picture position in CSS and in the shaders.** `liquid.js` reads the place of the planets from `styles.css`, and `orbit.js` that of the pour from `voyage.css`. If a picture and its drawing differ, it jumps when the animation starts.
- **The way of the bar.** The page scrolls 79svh while the bar stays put. The number is in `cooler.css` and in `measure` of `cooler.js`.
- **Stand-in letters.** Fonts that are already on the device, sized like ours, keep the page from jumping while ours arrive. They are at the top of `styles.css` and of `pages.css`.
- **Headline and intro.** The first planet's words are in `index.html` and again in `site.js`. The words for beer and wine are only in `site.js`.
- **Screen sizes.** The phone planets and phone menu switch at 650px in `index.html`, `styles.css`, `liquid.js` and `site.js`. The pour switches at 720px in `styles.css` and `orbit.js`. The rule for short screens is the same line in `story.js` and `styles.css`.
- **Drink names in code.** `spirits`, `beer`, `wine` and `cooler` link the order form, category links, the guide in `site.js`, the lighting in `orbit.js` and picture names such as `beer-world.webp`.
- **Store details.** Each address is in the search data at the top of `index.html`, the pickup list, the locations, the map links and the store's own page in `stores/`. The checks compare them. The shop's email is in the search data, the hidden draft link that `site.js` reads, and the no-JavaScript link.
- **Section names and the checks.** The tests and `tests/compare.mjs` find screens by names in `index.html` such as `#top`, `#shelves`, `#custom-order`, `#visit` and `#pair`. Rename one and update them too.

## Decisions and why

- **Three planets change as you scroll** (4fa5abb). This replaced round planet buttons after the owner's feedback.
- **The colours of two planets are stirred into each other.** The owner asked for a real fusion of colours in the swirl. Where two drinks meet, the dark one is a thin layer that beer shines through, from brown over copper to amber. Whole pictures never fade through each other, and hops and grapes stay solid and come and go behind the planet. The same place in the scroll always shows the same swirl, from above and from below. Only a slow drift moves by itself. The test compares the edge of the planet there, not its colours: it may not move or grow.
- **Custom order is the main button, Find my pour comes second** (4fa5abb).
- **Request links go straight to the form, and the ticket moves only a little** (c2ac8e3). On phones the form used to move away while people tried to tap it.
- **Links and buttons never move because they are touched.** Parts of the page used to snap into place when a link in them took focus, and taps on the shop's phone number were lost. The order heading and the ticket now slide in with the scroll itself, and stand still in browsers that cannot do that (`order-motion.css`). `tests/tap.spec.mjs` guards it.
- **A half-written request waits for the customer** (December 24, the owner's wish). It stays in that one browser tab until it is handed over to the mail app or Messenger, or the tab is closed (`keepRequest` in `site.js`). The privacy page names it, and `checks/privacy.spec.mjs` holds the site to those words. A request that was handed over never comes back, so nobody orders twice.
- **Nothing on the page may lag** (December 24). The owner found an earlier version laggy on his computer. The header is solid, because a blur behind it has to be worked out again for every frame of the moving picture below it. Every scene draws only what moves and can be seen, and a test holds each to its amount of pixels. Cheaper never means weaker: the owner wants the look at full strength, so a saving has to be invisible.
- **Smooth on fast and slow computers** (December 26). The owner: "Needs to be smoother". `machine` in `voyage.js` learns from the time between pictures how fast a computer is, once for all scenes. A fast one gets every picture. A slow one gets fewer dots while something moves and all of them at rest. Nothing of this is stored. The planets, the pour picture and the word "orders." glide a tenth of a second behind the scroll, so a notch of the mouse wheel is no jump. The page itself is never slowed or held. Large pictures are unpacked beside the page (`unpack` in `voyage.js`), except in WebKit. What moves over a picture has a layer of its own, or the browser paints the window anew for every frame. `tests/smooth.spec.mjs` holds all this.
- **No video files.** Cloudflare Pages answers a request for a part of a file with all of it, and iPhones do not play such an MP4 (looked up on December 24). A film has to be a series of pictures.
- **Every answer of the drink guide shows its own drink** (December 24). Gin was shown as whiskey, stout as golden beer and white wine as red. The picture is named in `guide` in `site.js`.
- **What is solid never bends** (December 24). Fresh eyes saw the cut glass and the ice wobble like jelly, the wine's grapes torn and flat circles on the beer. Moving things are cut out of the photographs or painted into a mask, and `tests/motion.spec.mjs` checks the glass.
- **The award plaques are not shown.** The picture the shop shared carries the words “Sample, do not copy”. The sentence stays. A clean picture from the shop can come back.
- **Pictures stay visible if an animation fails.** WebGL problems fall back to the still picture.
- **The pour is drawn without a library.** The owner found the page laggy. The library was 750 KB for one picture, and all of the picture was drawn again for every step.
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
- Hops and grapes drawn by the shader. They looked made by a computer next to the photographs. Those that move now are cut out of the photographs.
- A party planner that works out how much to get (`dist/party`, last in 6ae3069, taken out on December 24). The owner wants it only if the shop really offers something for parties. No public source shows that. Single Facebook posts could not be read, so the shop itself can still say yes.
- A camera flight down the whiskey pour, drawn live with three.js (`ride.js`, last in 543e9a3, taken out on December 24). The owner does not like it: "it needs real life graphics if im gonna approve the implementation". It also cost 212 KB of script and two screens of scrolling before the order form. A path traced pour with a simulated liquid looked real, but plainer than the picture the page already has. So the new flight (`flight.js`) moves through that picture. It was generated for the site and is no photograph of the shop, which the owner should know. **It waits for the owner's word. Until then only the address with `?drone` shows it.** If he says yes, the line with `drone` in `site.js` goes, and with it the address in `tests/flight.spec.mjs` and `tests/motion.spec.mjs`. If he says no, `flight.js`, the pictures `order-pour-close*` and `order-pour-behind`, their part of `art/pour/cut.py` and what `orbit.js` does with `flight` go. `order-pour-maps.webp` stays, the pour needs it.
- A head of foam and a painted whirl over a plain fade between the planets. The colours themselves did not mix.

## Open questions

- A liquid ring around the planets (`grok/rings`) waits for the owner. It is not part of the combined version.
- With a mouse, a press on Request this drink or on a link in the store list can still be lost if the page catches up in the middle of the press, right after a fast scroll. Taps with a finger were never lost in our tests. A second press works.
- Questions waiting for the owner, such as store hours, web address and product data, are at the end of [update.txt](https://github.com/wblanc0121/Planet-bev/blob/coordination/update.txt) on coordination.
