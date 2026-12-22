/* Homepage additions that do not edit reserved site files.
   No store hours, no Walton phone, no star rating. */

const PRODUCTION = "https://planet-beverage.pages.dev/";

const graph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://planet-beverage.pages.dev/#organization",
      name: "Planet Beverage",
      url: PRODUCTION,
      email: "planetbeverage@yahoo.com",
      logo: "https://planet-beverage.pages.dev/assets/planet-logo.webp",
      sameAs: ["https://www.facebook.com/planetbeveragewb/"],
    },
    {
      "@type": "LiquorStore",
      "@id": "https://planet-beverage.pages.dev/#hiller",
      name: "Planet Beverage – Hiller Road",
      parentOrganization: { "@id": "https://planet-beverage.pages.dev/#organization" },
      url: PRODUCTION,
      image: "https://planet-beverage.pages.dev/assets/storefront.webp",
      telephone: "+1-248-681-3100",
      email: "planetbeverage@yahoo.com",
      address: {
        "@type": "PostalAddress",
        streetAddress: "2065 Hiller Road",
        addressLocality: "West Bloomfield Township",
        addressRegion: "MI",
        postalCode: "48324",
        addressCountry: "US",
      },
      hasMap: "https://www.google.com/maps/search/?api=1&query=2065+Hiller+Rd+West+Bloomfield+MI+48324",
    },
    {
      "@type": "LiquorStore",
      "@id": "https://planet-beverage.pages.dev/#walton-4289",
      name: "Planet Beverage – Walton 4289",
      parentOrganization: { "@id": "https://planet-beverage.pages.dev/#organization" },
      url: PRODUCTION,
      address: {
        "@type": "PostalAddress",
        streetAddress: "4289 W Walton Boulevard",
        addressLocality: "Waterford",
        addressRegion: "MI",
        postalCode: "48329",
        addressCountry: "US",
      },
      hasMap: "https://www.google.com/maps/search/?api=1&query=4289+W+Walton+Blvd+Waterford+MI+48329",
    },
    {
      "@type": "LiquorStore",
      "@id": "https://planet-beverage.pages.dev/#walton-4290",
      name: "Planet Beverage – Walton 4290",
      parentOrganization: { "@id": "https://planet-beverage.pages.dev/#organization" },
      url: PRODUCTION,
      address: {
        "@type": "PostalAddress",
        streetAddress: "4290 W Walton Boulevard",
        addressLocality: "Waterford",
        addressRegion: "MI",
        postalCode: "48329",
        addressCountry: "US",
      },
      hasMap: "https://www.google.com/maps/search/?api=1&query=4290+W+Walton+Blvd+Waterford+MI+48329",
    },
  ],
};

const headExtra = `<link rel="canonical" href="${PRODUCTION}">
<script type="application/ld+json" id="shop-graph">${JSON.stringify(graph)}</script>
<link rel="stylesheet" href="./record.css">`;

const recordBlock = `<template id="shop-record-source">
  <section class="shop-record" id="shop-record" aria-labelledby="shop-record-title">
    <div class="wrap">
      <div class="shop-record-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="52" height="52">
          <circle cx="32" cy="32" r="29" fill="#163e66"/>
          <ellipse cx="32" cy="32" rx="13" ry="29" fill="none" stroke="#d5e4f2" stroke-width="1.3"/>
          <path d="M4 32h56M8 20h48M8 44h48" fill="none" stroke="#d5e4f2" stroke-width="1.15"/>
          <circle cx="32" cy="32" r="29" fill="none" stroke="#f3e6d6" stroke-width="2.4"/>
        </svg>
      </div>
      <p class="eyebrow shop-record-kicker"><span></span> From the shop’s Facebook</p>
      <h2 id="shop-record-title">ON THE <em>record.</em></h2>
      <p class="shop-record-lead">What the Hiller Road shop has shared lately.</p>
      <ul class="shop-record-list">
        <li>
          <time datetime="2026-10">October 2026</time>
          <p>The Hiller Road shop shared its 2026 BusinessRate recognition as West Bloomfield Township’s #1 liquor store. <a href="https://www.facebook.com/planetbeveragewb/" target="_blank" rel="noopener noreferrer">Planet Beverage on Facebook</a></p>
        </li>
        <li>
          <time datetime="2026-12-10">December 10, 2026</time>
          <p>Cookie Crumble, poured over ice at the Hiller Road counter. <a href="https://www.facebook.com/reel/4604757259777248/" target="_blank" rel="noopener noreferrer">Watch the shop’s reel</a></p>
        </li>
        <li>
          <time datetime="2026-12-02">December 2, 2026</time>
          <p>Alani Nu Winter Wonderland, on display at the shop. Ask about a full case. <a href="https://www.facebook.com/planetbeveragewb/" target="_blank" rel="noopener noreferrer">See the post</a></p>
        </li>
      </ul>
      <p class="shop-record-hours">Hours are not listed here until the shop confirms them. Call Hiller Road at <a href="tel:+12486813100">(248) 681-3100</a>. The Walton shops do not list a separate phone number.</p>
      <p class="shop-record-age">You must be 21 to buy alcohol in Michigan. Please drink responsibly.</p>
    </div>
  </section>
</template>
<script>
(() => {
  const source = document.getElementById("shop-record-source");
  if (!source) return;
  if (document.getElementById("shop-record")) {
    source.remove();
    return;
  }
  source.replaceWith(source.content);
})();
</script>`;

export function inject(html) {
  if (!html.includes("</head>")) return html;
  let next = html;
  if (!/rel=["']canonical["']/i.test(next) && !next.includes('id="shop-graph"')) {
    next = next.replace("</head>", `${headExtra}\n</head>`);
  } else if (!next.includes('id="shop-graph"')) {
    next = next.replace("</head>", `<script type="application/ld+json" id="shop-graph">${JSON.stringify(graph)}</script>\n<link rel="stylesheet" href="./record.css">\n</head>`);
  }
  if (!next.includes('id="shop-record"') && !next.includes('id="shop-record-source"')) {
    if (next.includes("</main>")) next = next.replace("</main>", `${recordBlock}\n</main>`);
    else next = next.replace("</body>", `${recordBlock}\n</body>`);
  }
  return next;
}
