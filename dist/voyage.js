// Small tools shared by the parts of the page that move with the scroll.
export const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
export function ease(n) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
// Where n lies between two marks, eased: 0 before the first, 1 after the second.
export const between = (n, from, to) => ease((n - from) / (to - from));

// Writes a number to a CSS variable, only when it changed.
export function set(element, name, value) {
  const text = value.toFixed(4);
  if (element.style.getPropertyValue(name) !== text) element.style.setProperty(name, text);
}

// Runs a drawing loop only while its canvas is on screen, the tab is open and motion is on.
export function createLoop(target, draw) {
  let frame = 0, last = 0, seen = false, running = false;
  function tick(now) {
    frame = 0;
    const step = last ? Math.min((now - last) / 1000, .1) : 0;
    last = now;
    if (draw(step, now / 1000) !== false && running) queue();
  }
  function queue() {
    if (!frame && seen && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }
  const watch = new IntersectionObserver(entries => {
    seen = entries.at(-1).isIntersecting;
    if (seen) queue();
    else stop();
  });
  watch.observe(target);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : queue());
  return {
    queue,
    run(on) { running = on; queue(); },
    get visible() { return seen; },
  };
}

// The first use of a scene holds up the page: its program, its pictures, its first frame. So these preparations wait for
// a calm moment, in which nobody scrolls, taps or types and nothing on the screen is on its way.
let touched = 0, last = 0;
for (const sign of ['load', 'scroll', 'wheel', 'touchmove', 'pointerdown', 'keydown']) {
  addEventListener(sign, () => { touched = performance.now(); }, { passive: true, capture: true });
}
const scenes = new Set();   // the scenes that are at work beside the one that prepares itself
export const addScene = scene => { scenes.add(scene); };

// Each calm moment belongs to one step of one scene, with a breath in between.
// hurry: this scene is about to be seen, so it cannot wait any longer.
export async function calm(hurry = () => false, still = 350) {
  const wait = () => performance.now() - Math.max(touched + still, last + 40) < 0 || [...scenes].some(scene => scene.busy);
  while (!hurry() && wait()) await new Promise(done => setTimeout(done, 40));
  last = performance.now();
}

// One scene has the graphics chip to itself, to find out how fast it is. The others stand still until then, or until
// somebody scrolls.
export async function alone(work) {
  const pause = on => scenes.forEach(scene => scene.pause(on)), free = () => pause(false);
  pause(true);
  addEventListener('scroll', free, { once: true, passive: true });
  try { return await work(); } finally { removeEventListener('scroll', free); free(); }
}

// Loads something heavy once its section comes close.
export function whenNear(target, load, margin = '900px') {
  const watch = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    watch.disconnect();
    load();
  }, { rootMargin: `${margin} 0px` });
  watch.observe(target);
}
