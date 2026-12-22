import { clamp, set, whenNear } from './voyage.js';

// The store map. The list lights its shop on the board, and whiskey fills the lakes as the board arrives.
export function createLakes() {
  const section = document.querySelector('.lakes');
  const board = section.querySelector('.lakes-board');
  const rows = [...section.querySelectorAll('[data-store]')];
  const pins = [...section.querySelectorAll('[data-pin]')];
  let water = null;
  let enabled = false;
  let chosen = '';       // the row under the pointer or with the keyboard focus
  let reading = '';      // otherwise the row that the scroll has reached
  let level = 1;

  function light() {
    const store = chosen || reading;
    rows.forEach(row => row.toggleAttribute('data-lit', row.dataset.store === store));
    pins.forEach(pin => pin.toggleAttribute('data-lit', pin.dataset.pin === store));
    water?.light(store);
  }
  function choose(store) {
    if (store === chosen) return;
    chosen = store;
    light();
  }
  rows.forEach(row => {
    const { store } = row.dataset;
    row.addEventListener('pointerenter', () => choose(store));
    row.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') choose(''); });
    row.addEventListener('focusin', () => choose(store));
    row.addEventListener('focusout', () => choose(''));
  });
  // A tap on the board picks the nearest shop.
  board.addEventListener('pointerdown', event => {
    let best = 90, store = '';
    for (const pin of pins) {
      const box = pin.getBoundingClientRect();
      const away = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
      if (away < best) [best, store] = [away, pin.dataset.pin];
    }
    if (store) choose(store);
  }, { passive: true });

  // The moving water is fetched once, when the section comes near and motion is on.
  let near = false;
  let fetched = false;
  whenNear(section, () => { near = true; pour(); });
  async function pour() {
    if (!near || !enabled || fetched) return;
    fetched = true;
    try {
      const { createWater } = await import('./lakes-water.js');
      water = await createWater(board, () => level);
      if (!water) return;
      water.run(enabled);
      light();
    } catch (error) {
      console.warn('The store map stays still.', error);
    }
  }

  return {
    measure({ height }) {
      const box = board.getBoundingClientRect();
      const lines = rows.map(row => row.getBoundingClientRect());
      return { height, box, lines };
    },
    paint({ height, box, lines }) {
      // Empty until Cass Lake comes into sight, full soon after.
      const start = Math.max(height - box.height * .74, height * .42);
      level = clamp((start - box.top) / (height * .36));
      set(section, '--level', level);
      // The reading line runs down the list while the section passes through the screen.
      const first = lines[0], last = lines.at(-1);
      const line = height * .62;
      const next = last.bottom < line ? rows.length - 1 : lines.findIndex(row => row.bottom >= line);
      const store = first.top > height * .92 ? '' : rows[Math.max(0, next)].dataset.store;
      if (store !== reading) {
        reading = store;
        if (!chosen) light();
      }
      water?.scroll((height - box.top) / (height + box.height));
    },
    enable(on) {
      enabled = on;
      water?.run(on);
      if (on) pour();
      else { level = 1; reading = ''; light(); }
    },
  };
}
