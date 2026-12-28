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

// Tells whether anything of an element can be seen. What only touches the edge of the window cannot, and neither can what lies behind
// the header, which is solid. A link lands exactly there, and the scene that it left drew on for nobody.
export function watchSight(target, tell) {
  const header = document.querySelector('.header-inner');
  let watch, covered = -1;
  function aim() {
    const high = header?.offsetHeight ?? 0;
    if (high === covered) return;
    covered = high;
    watch?.disconnect();
    watch = new IntersectionObserver(entries => tell(entries.at(-1).isIntersecting), { rootMargin: `${-high - 2}px 0px -1px` });
    watch.observe(target);
  }
  aim();
  addEventListener('resize', aim, { passive: true });
}

// Runs a drawing loop only while its canvas is on screen, the tab is open and motion is on. watch: what tells that it is on screen.
// The pour counts on every edge, also one that lies behind the header: that is where its camera lands.
const touches = (target, tell) => new IntersectionObserver(entries => tell(entries.at(-1).isIntersecting)).observe(target);
export function createLoop(target, draw, watch = touches) {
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
  watch(target, sight => {
    seen = sight;
    if (seen) queue();
    else stop();
  });
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : queue());
  return {
    queue,
    run(on) { running = on; queue(); },
    get visible() { return seen; },
  };
}

// How fast this computer draws, learned by all scenes together, so that the second one need not find out anew. A scene tells the
// milliseconds between two pictures while it draws every one of them, never across a pause or a rest.
// quick: proven by a second without delay, so whatever moves may have every picture. slow: fewer dots while something moves.
// Neither holds until it is shown, and both can change.
const gaps = [];
let calmFrom = Infinity, told = 0;
const loaded = () => { calmFrom = performance.now() + 1500; };
if (document.readyState === 'complete') loaded(); else addEventListener('load', loaded, { once: true });
export const machine = {
  quick: false,
  slow: false,
  // Right after loading it is not known yet. For about a second the first scene draws every picture then, so that a fast computer has
  // proven itself before anybody scrolls.
  get learning() { return !this.quick && !this.slow && told < 70 && performance.now() >= calmFrom; },
  tell(gap) {
    // While the page is still loading, every computer is late.
    if (!(gap > 0 && gap < 400) || performance.now() < calmFrom) return;
    told++;
    gaps.push(gap);
    if (gaps.length > 60) gaps.shift();
    const lately = gaps.slice(-12), late = lately.filter(one => one > 24).length;
    if (late > 4) this.quick = false;
    if (lately.length === 12 && late > 8) this.slow = true;
    if (gaps.length === 60 && gaps.filter(one => one > 19).length < 4) [this.quick, this.slow] = [true, false];
  },
};

// A picture for the graphics chip, unpacked beside the page. An image element is unpacked once more, on the page's own time, when it
// is handed over, also after decode(). For a large picture that takes longer than a frame. A bitmap only has to be copied. The dots are
// the same. WebKit keeps the way that was tried on real phones. shown: the element that shows it already, if there is one.
// alpha: 'premultiply' for a picture whose clear places the drawing program expects to be dark.
const beside = globalThis.createImageBitmap && !(/AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)/.test(navigator.userAgent));
export async function unpack(address, shown, alpha = 'none') {
  if (beside) try {
    const answer = await fetch(address, { cache: 'force-cache' });
    if (answer.ok) return await createImageBitmap(await answer.blob(), { premultiplyAlpha: alpha, colorSpaceConversion: 'none' });
  } catch {}
  if (shown) return shown;
  const image = new Image();
  image.src = address;
  await image.decode();
  return image;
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
  counting = waiting > 0 || glides();
  if (counting) requestAnimationFrame(count);
}
function countOn() {
  if (counting) return;
  counting = true;
  requestAnimationFrame(count);
}
const scenes = new Set();   // the scenes that are at work beside the one that prepares itself
// Words and colors on their way from one planet or drink to the next, as CSS moves them. What nobody sees holds up nothing.
const inSight = element => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
};
const changing = () => !!document.getAnimations?.().some(one => one instanceof CSSTransition && inSight(one.effect.target));
export const addScene = scene => { scenes.add(scene); };

// Each calm moment belongs to one step of one scene, with a frame in between.
// A glide counts from the click on: a slow computer may need a second before the page moves.
// hurry: this scene cannot wait any longer. It is told whether another one is at work right now.
export async function calm(hurry = () => false, still = 350) {
  const breath = () => new Promise(done => setTimeout(done, 16)), busy = () => [...scenes].some(scene => scene.busy);
  const wait = () => frames < Math.max(moved + 3, taken + 1) || performance.now() < touched + still || glides() || busy() || changing();
  waiting++;
  countOn();
  do await breath(); while (!hurry(busy()) && wait());
  waiting--;
  taken = frames;
}

// A link glides past other parts of the page on the way to its goal. It has landed once nothing moves any more, for a while and for some
// frames: a slow computer needs longer than that while for a single one, and more than a second to begin. It stays the goal until the
// visitor moves on.
let goal = null, until = 0, left = Infinity;   // where to, how long without a movement, and how far it still is
let lands = 0, step = -3;                      // how far below the upper edge of the window it comes to rest, and the frame of its last step
const glides = () => performance.now() < until || frames < step + 3;
addEventListener('click', event => {
  const link = event.target.closest?.('a[href^="#"]');
  if (!link) return;
  goal = document.getElementById(link.hash.slice(1));
  if (!goal) return;
  [until, left, step] = [performance.now() + 3000, Infinity, frames];
  lands = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + parseFloat(getComputedStyle(goal).scrollMarginTop);
  countOn();
}, { passive: true, capture: true });
addEventListener('scroll', () => {
  if (!goal) return;
  const far = Math.abs(goal.getBoundingClientRect().top - lands);
  // Later, or away from it, only the visitor moves the page, by the scroll bar for example.
  if (!glides() || far > left) goal = null;
  // Where it is not there yet, it only stalls.
  else [until, left, step] = [performance.now() + (far > 2 ? 1500 : 300), far, frames];
}, { passive: true });
for (const sign of ['wheel', 'touchmove', 'keydown']) addEventListener(sign, ({ type, target }) => {
  if (type !== 'keydown' || !target.matches?.('input, textarea, select')) goal = null;   // whoever types stays there
}, { passive: true, capture: true });

export const glidesTo = () => glides() ? goal : null;

// Whoever is about to see something cannot wait for a calm moment. For somebody who follows a link that is only what will be in sight at
// its goal, not what the page passes on the way, and not what lies below: that has time until the visitor goes on.
// And beside a scene at work it has to be well inside the window.
export const urgent = element => atWork => {
  const ahead = glidesTo() ? goal.getBoundingClientRect().top - lands : 0, inside = innerHeight / 4;
  const { top, bottom } = element.getBoundingClientRect();
  return top - ahead < innerHeight + (atWork ? -inside : goal ? -innerHeight * .08 : 250) && bottom - ahead > (atWork || goal ? inside : -250);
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
