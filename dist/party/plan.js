// Planning estimates for a party. No prices and no stock: the shop confirms both.
// The rules here are the ones written out under "How the amounts are worked out" on the page.
export const crowds = {
  easy: { first: 1, after: .5 },
  steady: { first: 2, after: 1 },
  lively: { first: 2, after: 1.5 },
};
export const mixes = {
  balanced: { beer: .5, wine: .25, spirits: .25 },
  beer: { beer: .7, wine: .15, spirits: .15 },
  wine: { beer: .2, wine: .65, spirits: .15 },
  cocktails: { beer: .2, wine: .2, spirits: .6 },
};

const whole = (value, min, max) => {
  const n = String(value).trim() ? Number(value) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
// Round up, without letting 30.000000000000004 count as 31.
const up = n => Math.ceil(n - 1e-9);

export function plan({ guests, hours, crowd = 'steady', mix = 'balanced' }) {
  const people = whole(guests, 1, 1000);
  const time = whole(hours, 1, 8);
  if (!people || !time) return null;
  const { first, after } = crowds[crowd] || crowds.steady;
  const share = mixes[mix] || mixes.balanced;
  const drinks = people * (first + after * (time - 1));
  const beers = up(drinks * share.beer);
  const loose = beers % 24;                  // what whole cases leave over
  const mixed = drinks * share.spirits;
  return {
    drinks: up(drinks),
    beer: {
      count: beers,
      cases: Math.floor(beers / 24) + (loose > 12 ? 1 : 0),
      sixPacks: loose > 12 ? 0 : up(loose / 6),
    },
    wine: up(drinks * share.wine / 5),       // 750 ml: about 5 glasses of 5 oz
    spirits: up(mixed / 16),                 // 750 ml: about 16 drinks of 1.5 oz
    ice: people,                             // pounds
    mixers: up(mixed * 5 / 33.814),          // liters, at 5 oz a drink
  };
}
