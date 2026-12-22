// Scroll geometry stays in normal document flow. Only the artwork and copy move.
import { clamp, ease, set } from './voyage.js';
import { createCooler } from './cooler.js';
import { createLakes } from './lakes.js';
import { createFinale } from './finale.js';

export function createStory() {
  const header = document.querySelector('.site-header');
  const hero = document.querySelector('.hero');
  const cooler = document.querySelector('.cooler');
  const order = document.querySelector('.custom-order');
  const ticket = order.querySelector('.order-body');
  // One broken part must not take the rest of the page down with it.
  const parts = [createCooler, createLakes, createFinale].map(create => {
    try { return create(); } catch (error) { console.warn('Part of the page stays still.', error); }
  }).filter(Boolean);

  function paint(on) {
    // Measure everything first, then write. Mixing the two makes the browser lay out the page twice.
    const view = { width: innerWidth, height: innerHeight, nav: header.offsetHeight, on };
    const coolerBox = cooler.getBoundingClientRect();
    header.toggleAttribute('data-on-ice', coolerBox.top < view.nav * .55 && coolerBox.bottom > view.nav * .55);
    if (!on) return;
    const orderBox = order.getBoundingClientRect();
    const ticketTop = ticket.getBoundingClientRect().top;
    const plans = parts.map(part => part.measure(view));

    const { height } = view;
    set(hero, '--leave', ease((height - coolerBox.top) / (height * .82)));
    set(order, '--enter', ease((height - orderBox.top) / (.78 * height)));
    set(order, '--travel', clamp((height - orderBox.top) / (height + orderBox.height)));
    set(order, '--ticket', ease((height - ticketTop) / Math.min(.2 * height, 90)));
    parts.forEach((part, index) => part.paint(plans[index]));
  }

  return {
    paint,
    enable(on) { parts.forEach(part => part.enable(on)); },
  };
}
