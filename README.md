# Planet Beverage

A static site for the Planet Beverage bottle shop in West Bloomfield Township, Michigan.

## Local preview

From this directory, run `python3 -m http.server 8080 --directory dist` and open http://localhost:8080. The site uses native JavaScript modules and needs an HTTP server. There is no dependency install or build step.

- `dist/index.html` contains the store copy, navigation and contact links.
- `dist/styles.css` defines the responsive layout, typography and motion.
- `dist/site.js` handles navigation, custom-order requests and motion preferences.
- `dist/liquid.js` animates the liquid in the hero backdrop.
- `dist/orbit.js` implements the interactive Three.js scene and liquid shaders.

## Custom orders

Visitors can prepare a multi-item request with quantities and pickup notes. The form copies the request and opens the store’s Messenger conversation. The customer sends the message from Messenger. The shop’s listed phone number provides another route.

## Sources

- The [Planet Beverage Facebook page](https://www.facebook.com/planetbeveragewb/) provides the storefront photo. The globe logo was extracted from the sign in that photo.
- The [business listing](https://www.yellowpages.com/west-bloomfield-mi/mip/planet-beverage-505249502) lists the address and phone.
- The amber planet and drink illustrations were generated for this site. They depict the drink categories.
- [Santioni Spirits on Awwwards](https://www.awwwards.com/sites/santioni-spirits) was the reference for scroll-led beverage storytelling and playful liquid interactions.
- Three.js r184 is distributed under the MIT license. Barlow Condensed, DM Sans and Instrument Serif are distributed under the SIL Open Font License. Copies of the licenses are in `dist/assets/vendor`.
