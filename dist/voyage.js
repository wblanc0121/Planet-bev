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
// A slow computer reports a movement late, together with its next frame, so some frames have to pass in quiet as well.
let touched = 0, frames = 0, moved = 0, taken = 0;   // the time and the frame of the last movement, and the frame of the last step
let waiting = 0, counting = false;
for (const sign of ['load', 'scroll', 'wheel', 'touchmove', 'pointerdown', 'keydown']) {
  addEventListener(sign, () => { [touched, moved] = [performance.now(), frames]; }, { passive: true, capture: true });
}
function count() {
  frames++;
  counting = waiting > 0;
  if (counting) requestAnimationFrame(count);
}
const scenes = new Set();   // the scenes that are at work beside the one that prepares itself
// Words and colors on their way from one planet or drink to the next, as CSS moves them.
const changing = () => !!document.getAnimations?.().some(one => one instanceof CSSTransition);
export const addScene = scene => { scenes.add(scene); };

// Each calm moment belongs to one step of one scene, with a frame in between.
// hurry: this scene cannot wait any longer. It is told whether another one is at work right now.
export async function calm(hurry = () => false, still = 350) {
  const breath = () => new Promise(done => setTimeout(done, 16)), busy = () => [...scenes].some(scene => scene.busy);
  const wait = () => frames < Math.max(moved + 3, taken + 1) || performance.now() < touched + still || busy() || changing();
  waiting++;
  if (!counting) {
    counting = true;
    requestAnimationFrame(count);
  }
  do await breath(); while (!hurry(busy()) && wait());
  waiting--;
  taken = frames;
}

// A link glides past other parts of the page on the way to its goal, until the visitor moves the page in another way.
let goal = null, until = 0, left = Infinity;   // where to, how long at most, and how far it still is
addEventListener('click', event => {
  const link = event.target.closest?.('a[href^="#"]');
  if (link) [goal, until, left] = [document.getElementById(link.hash.slice(1)), performance.now() + 1000, Infinity];
}, { passive: true, capture: true });
addEventListener('scroll', () => {
  const now = performance.now();
  if (now >= until || !goal) return;
  const far = Math.abs(goal.getBoundingClientRect().top);
  until = far > left ? 0 : Math.max(until, now + 300);   // away from the goal goes only the visitor, by the scroll bar for example
  left = far;
}, { passive: true });
for (const sign of ['wheel', 'touchmove', 'keydown']) addEventListener(sign, () => { until = 0; }, { passive: true, capture: true });

export const glidesTo = () => performance.now() < until ? goal : null;

// Whoever is about to see something cannot wait for a calm moment. During a glide that is what stands at its end or right below, not
// what the page only passes on the way. And beside a scene at work it has to be well inside the window.
export const urgent = element => atWork => {
  const target = glidesTo(), ahead = target ? target.getBoundingClientRect().top : 0, inside = innerHeight / 4;
  const { top, bottom } = element.getBoundingClientRect();
  return top - ahead < innerHeight + (atWork ? -inside : 250) && bottom - ahead > (atWork || target ? inside : -250);
};

// WebKit, the engine of every iPhone browser, refuses a picture that it is decoding at that moment, also for the page
// itself, and the scene would stay black there. So a refused picture is handed over again a little later. Only WebKit is
// asked, because the question holds up the page.
const picky = /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)/.test(navigator.userAgent);
export function refused(gl) {
  let answer = false;
  if (picky) for (let error = gl.getError(); error && error !== gl.CONTEXT_LOST_WEBGL; error = gl.getError()) answer ||= error === gl.INVALID_VALUE;
  return answer;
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
