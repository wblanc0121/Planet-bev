// Scroll geometry stays in normal document flow. Only the artwork and copy move.
import { clamp, ease, set } from './voyage.js';
import { createCooler } from './cooler.js';
import { createLakes } from './lakes.js';
import { createFinale } from './finale.js';

// A notch of a mouse wheel can move the page by a hundred points at once. What only decorates the page glides after it in a moment,
// or it would jump to the side and grow in one step as well. Never for links and buttons: they have to stay below the finger.
function createGlide() {
  const all = new Map();
  let frame = 0, last = 0;
  function step(now) {
    frame = 0;
    const share = 1 - Math.exp(-Math.min(Math.max(now - last, 0), 100) / 60);
    last = now;
    for (const [part, values] of all) for (const [name, value] of Object.entries(values)) {
      if (value.at === value.goal) continue;
      const left = value.goal - value.at;
      value.at = Math.abs(left) < .0005 ? value.goal : value.at + left * share;
      set(part, name, value.at);
      if (value.at !== value.goal) frame ||= requestAnimationFrame(step);
    }
  }
  return {
    // After a rest everything is placed anew. It must not come gliding from where it stood before.
    forget: () => all.clear(),
    // at once: nobody sees the part, or it was never placed.
    to(part, name, goal, atOnce) {
      const values = all.get(part) ?? all.set(part, {}).get(part), value = values[name];
      if (!value || atOnce) {
        values[name] = { at: goal, goal };
        set(part, name, goal);
      } else value.goal = goal;
    },
    // Called in a frame. The first step comes in the same one.
    go() {
      if (frame) return;
      last = performance.now() - 16;
      step(last + 16);
    },
  };
}

export function createStory() {
  const header = document.querySelector('.site-header');
  const planet = document.querySelector('.hero-visual'), greeting = document.querySelector('.hero-content');   // with its buttons
  const glide = createGlide();
  const cooler = document.querySelector('.cooler');
  const order = document.querySelector('.custom-order');
  const pour = order.querySelector('.order-world');
  const words = order.querySelector('.order-heading em');
  const ticket = order.querySelector('.order-body');
  // One broken part must not take the rest of the page down with it.
  const parts = [createCooler, createLakes, createFinale].map(create => {
    try { return create(); } catch (error) { console.warn('Part of the page stays still.', error); }
  }).filter(Boolean);

  function paint(on) {
    if (!on) return glide.forget();
    // Measure everything first, then write. Mixing the two makes the browser lay out the page twice.
    const view = { width: innerWidth, height: innerHeight, nav: header.offsetHeight };
    const coolerBox = cooler.getBoundingClientRect();
    const orderBox = order.getBoundingClientRect();
    const ticketTop = ticket.getBoundingClientRect().top;
    const plans = parts.map(part => part.measure(view));

    const { height } = view;
    // Only on what they move, and it stays there, see order-motion.css. Written on the whole section they make the browser paint the
    // ticket again for every step.
    const leave = ease((height - coolerBox.top) / (height * .82)), enter = ease((height - orderBox.top) / (.78 * height));
    const past = coolerBox.top <= 0, hidden = orderBox.top >= height || orderBox.bottom <= 0;
    set(greeting, '--leave', leave);
    glide.to(planet, '--leave', leave, past);
    for (const part of [pour, words]) glide.to(part, '--enter', enter, hidden);
    glide.to(pour, '--travel', clamp((height - orderBox.top) / (height + orderBox.height)), hidden);
    glide.go();
    set(order, '--ticket', ease((height - ticketTop) / Math.min(.2 * height, 90)));
    parts.forEach((part, index) => part.paint(plans[index]));
  }

  return {
    paint,
    enable(on) { parts.forEach(part => part.enable(on)); },
  };
}
