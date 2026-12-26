import { calm, clamp, urgent, whenNear } from './voyage.js';

// The store map. The list lights its shop on the board, and whiskey fills the lakes once the board is in place.
export function createLakes() {
  const section = document.querySelector('.lakes');
  const board = section.querySelector('.lakes-board');
  const rows = [...section.querySelectorAll('[data-store]')];
  const pins = [...section.querySelectorAll('[data-pin]')];
  let water = null;
  let enabled = false;
  let chosen = '';       // the row under the pointer or with the keyboard focus
  let reading = '';      // otherwise the row that the scroll has reached
  let framed = 0;        // when the section came to rest below the header, 0 before that
  let share = .5;        // how far the board has come through the window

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
  // A tap or click on the board picks the nearest shop, by its lamp or its number, and brings its line into the window. It
  // counts when the finger has left, so nothing moves below it, and a swipe over the map picks nothing.
  function nearest({ clientX, clientY }) {
    let best = 90, store = '';
    for (const pin of pins) {
      const { left, top, width, height } = pin.getBoundingClientRect();
      const away = Math.hypot(clientX - left - width / 2, clientY - top - height / 2);
      if (away < best) [best, store] = [away, pin.dataset.pin];
    }
    return store;
  }
  board.addEventListener('click', event => {
    const store = nearest(event);
    if (!store) return;
    choose(store);
    rows.find(row => row.dataset.store === store).scrollIntoView({ block: 'nearest' });
  });

  // The lakes are empty while the board slides in. Then the whiskey takes its time.
  function level() {
    // Pictures that arrive late find the full still map on the screen. It must not run dry first. But its upper edge is only wood.
    if (!water && board.getBoundingClientRect().top < innerHeight * .92) framed = -9999;
    return framed && clamp((performance.now() - framed) / 2500);
  }

  // The moving water is made ready while motion is on: its program long before, its pictures when the section comes near.
  let ahead = false;
  let fetched = false;
  let arrive;
  const near = new Promise(done => { arrive = done; });
  whenNear(section, () => { ahead = true; pour(); }, '3800px');
  whenNear(section, () => arrive(), '2400px');
  async function pour() {
    if (!ahead || !enabled || fetched) return;
    fetched = true;
    try {
      const { createWater } = await import('./lakes-water.js');
      const start = () => createWater(board, level, () => calm(urgent(board)), near);
      // The graphics chip can be taken away while the program waits for its pictures. Then it gets a second try.
      water = await start() || await near.then(start);
      if (!water) return;
      water.run(enabled);
      water.scroll(share);
      light();
    } catch (error) {
      console.warn('The store map stays still.', error);
    }
  }

  return {
    measure({ height, nav }) {
      const { top } = section.getBoundingClientRect();
      const box = board.getBoundingClientRect();
      const lines = rows.map(row => row.getBoundingClientRect());
      return { height, nav, top, box, lines };
    },
    paint({ height, nav, top, box, lines }) {
      // Nothing happens on the map before the order section has cleared the screen.
      if (top > height) framed = 0;
      else if (!framed && top < nav + height * .1) framed = performance.now();
      // The reading line runs down the list while the section passes through the screen.
      const first = lines[0], last = lines.at(-1);
      const line = height * .62;
      const next = last.bottom < line ? rows.length - 1 : lines.findIndex(row => row.bottom >= line);
      const store = !framed || first.top > height * .92 ? '' : rows[Math.max(0, next)].dataset.store;
      if (store !== reading) {
        reading = store;
        if (!chosen) light();
      }
      share = (height - box.top) / (height + box.height);
      water?.scroll(share);
    },
    enable(on) {
      enabled = on;
      water?.run(on);
      if (on) pour();
      else { reading = ''; light(); }
    },
  };
}
