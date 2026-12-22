// The cooler picks. The glass holds still while the first drink fogs over and the second is wiped clear.
import { clamp, between, ease, set, whenNear } from './voyage.js';

export function createCooler() {
  const section = document.querySelector('.cooler');
  const stage = section.querySelector('.cooler-stage');
  const picks = [...section.querySelectorAll('.feature-card')];
  const photos = picks.map(pick => pick.querySelector('.feature-photo img'));
  const words = [...section.querySelectorAll('.cooler-head, .feature-copy, .cooler-foot')];
  let enabled = false, held = false, near = false, showing = -1, glass = null, asked = false, laid = '', queued = 0;
  let view = { pass: 0, fog: 0, second: 0, grow: 0 };

  // Only one pick at a time can be seen and reached. -1 shows both.
  function show(index) {
    if (index === showing) return;
    showing = index;
    picks.forEach((pick, i) => { pick.inert = index !== -1 && i !== index; });
  }

  // The height without the browser's toolbar. It stays the same while the toolbar comes and goes.
  function shortest() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:100vh;height:100svh';
    section.append(probe);
    const height = probe.offsetHeight;
    probe.remove();
    return height;
  }
  function layout() {
    held = enabled && shortest() >= 600;
    section.classList.toggle('is-held', held);
    if (!held) show(-1);
    glass?.run(held);
    if (held && near) load();
    refresh();
  }

  // Where the photos and the words are on the glass.
  function place() {
    const area = stage.getBoundingClientRect();
    const rect = element => {
      const box = element.getBoundingClientRect();
      return [box.left - area.left, box.top - area.top, box.right - area.left, box.bottom - area.top].map(Math.round);
    };
    const panes = photos.map(photo => rect(photo.parentElement));
    const places = photos.map((photo, i) => {
      const [l, t, r, b] = rect(photo), w = photo.naturalWidth, h = photo.naturalHeight, scale = Math.max((r - l) / w, (b - t) / h);
      const [x, y] = getComputedStyle(photo).objectPosition.split(' ').map(part => parseFloat(part) / 100);
      return [l + (r - l - w * scale) * x, t + (b - t - h * scale) * y, w * scale, h * scale];
    });
    const [head, first, second, foot] = words.map(rect), [l, t, r, b] = panes[0];
    // The heading is as wide as its words, and the tail of the p hangs out of its box.
    const end = section.querySelector('h2 em');
    head[2] = rect(end)[2] + 6;
    head[3] += Math.round(end.offsetHeight * .2);
    const copy = [0, 1].map(n => Math.min(first[n], second[n])).concat([2, 3].map(n => Math.max(first[n], second[n])));
    return {
      wide: Math.round(area.width), high: Math.round(area.height),
      // Sharp enough for the eye, and never more than five million points.
      dpr: Math.min(devicePixelRatio || 1, area.width < 721 ? 2 : 1.5, Math.sqrt(5e6 / area.width / area.height)),
      window: { x: l, y: t, wide: r - l, high: b - t }, quiet: [head, copy, foot], places,
    };
  }
  function refresh() {
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      if (!glass || !held) return;
      const next = place(), key = JSON.stringify(next);
      if (key === laid) return;
      laid = key;
      glass.resize(next);
    });
  }

  function drawn(on) {
    section.classList.toggle('has-glass', on);
    section.classList.toggle('no-glass', !on);
  }
  async function load() {
    if (asked) return;
    asked = true;
    const canvas = document.createElement('canvas');
    canvas.className = 'cooler-glass';
    canvas.setAttribute('aria-hidden', 'true');
    stage.prepend(canvas);
    // On a slow line the still picture steps in until the glass is there.
    setTimeout(() => section.classList.contains('has-glass') || drawn(false), 4000);
    try {
      const { startGlass } = await import('./cooler-glass.js');
      glass = await startGlass({
        canvas, photos,
        lost: () => drawn(false),
        ready: () => drawn(true),
      });
    } catch (error) {
      console.warn('The cooler glass stays still.', error);
    }
    if (!glass) {
      canvas.remove();
      return drawn(false);
    }
    glass.set(view);
    glass.run(held);
    refresh();
  }

  // A finger wipes the glass, also while it scrolls the page. A mouse wipes as it moves.
  function wipe(x, y, id, half) {
    if (!glass || !held) return;
    const box = stage.getBoundingClientRect();
    glass.touch(x - box.left, y - box.top, id, half);
  }
  const passive = { passive: true };
  for (const name of ['touchstart', 'touchmove']) stage.addEventListener(name, event => {
    for (const point of event.changedTouches) wipe(point.clientX, point.clientY, point.identifier, 25);
  }, passive);
  for (const name of ['touchend', 'touchcancel']) stage.addEventListener(name, event => {
    for (const point of event.changedTouches) glass?.lift(point.identifier);
  }, passive);
  stage.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') wipe(event.clientX, event.clientY, 'mouse', 42);
  }, passive);
  stage.addEventListener('pointerleave', () => glass?.lift('mouse'), passive);

  let width = innerWidth;
  addEventListener('resize', () => {
    // On a phone the height changes with the toolbar. Only a new width is a new layout.
    if (innerWidth === width && matchMedia('(pointer: coarse)').matches) return;
    width = innerWidth;
    layout();
  }, passive);
  const watch = new ResizeObserver(refresh);
  [stage, ...words].forEach(element => watch.observe(element));
  whenNear(section, () => {
    near = true;
    if (held) load();
  });

  return {
    measure({ width, height }) {
      const box = section.getBoundingClientRect();
      return { height, narrow: width < 721, top: box.top, run: box.height - stage.offsetHeight };
    },
    paint({ height, narrow, top, run }) {
      const enter = clamp((height - top) / height);
      // The ice above the glass grows late. On a phone the buttons of the opening have to be gone first.
      set(section, '--rise', ease(narrow ? (enter - .74) / .2 : (enter - .42) / .5));
      if (!held) return;
      const track = clamp(-top / Math.max(1, run)), first = track < .5;
      show(first ? 0 : 1);
      view = {
        pass: first ? clamp((enter - .4) / .6) : clamp((track - .5) / .14),
        fog: first ? clamp((track - .36) / .11) : 0,
        second: between(track, .46, .54),
        grow: .4 + .6 * enter,
      };
      glass?.set(view);
    },
    enable(on) { enabled = on; layout(); },
  };
}
