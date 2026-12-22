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
export function createLoop(target, draw, margin = '0px') {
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
  }, { rootMargin: margin });
  watch.observe(target);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : queue());
  return {
    queue,
    run(on) { running = on; queue(); },
    end() { running = false; stop(); watch.disconnect(); },
    get visible() { return seen; },
  };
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
