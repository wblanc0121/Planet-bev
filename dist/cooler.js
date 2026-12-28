// The cooler picks. The bar stays put while the shop slides one drink after the other down to the visitor.
// cooler.css says where everything is, cooler-bar.js draws the scene, and this file says what happens when.
import { addScene, calm, clamp, ease, set, urgent, whenNear } from './voyage.js';

const NUDGE = .1;         // the second drink comes once the visitor has looked at the first one and scrolls on by this much
const NEXT = .48;         // or this far down the section at the latest
const BACK = .46;         // and goes back a little higher up, or above the place where it came, so that a small move does not send it to and fro
const STAY = 1400;        // a big swipe does not skip the first drink: it has this long to slide in and stand for a moment
const QUICK = 1250;       // and this long when the visitor is on the way out of the section,
const STAND = .2;         // seconds that it stands at least. It sets off later where the lamps were still dark
const LATEST = 1900;      // but nobody waits longer than this for that
const HURRY = .6;         // which means moving, this far down it
const RETURN = 1000;      // and this long when it comes back
const PAUSE = 150;        // the visitor looks when the page has moved for this long
const STILL = 10;         // by no more than this many pixels: a swipe on a phone creeps on for seconds
const PATIENCE = 2500;    // the empty bar waits this long for its scene, then the still drink steps in

export function createCooler() {
  const section = document.querySelector('.cooler'), hurry = urgent(section);
  const stage = section.querySelector('.cooler-stage');
  const picks = [...section.querySelectorAll('.feature-card')];
  // Its box holds the three measures of cooler.css. It is as high as the window with the browser's toolbar.
  const probe = document.createElement('i');
  probe.className = 'cooler-probe';
  stage.append(probe);

  let enabled = false, held = false, near = false, quiet = false, asked = false, lettered = false, queued = 0, laid = '';
  let bar = null, drawn = false, hope = true, waiting = 0;
  let tries = 3;          // for the scene, because the graphics chip can be taken away while it loads
  let come = null;        // tells the scene that its pictures are needed
  const wanted = new Promise(done => { come = done; });
  let drink = 0;          // what stands on the bar: nothing, the first or the second drink
  let along = 0, touched = 0, later = 0;    // how far the section has come, what holds a change back, and when to look again
  let began = 0, rested = 1, back = BACK;   // when the drink set off, where the visitor stopped to look at it, where the second one leaves again
  let seen = 0, moved = 0, pause = 0;       // where the page was last, since when, and when the visitor looks
  let sight = [0, 0];     // how far the section has come into sight and along, and which part of the stage is in the window, also for a scene that gets ready while the page stands still
  let whole = false;      // all words are in the window, so the visitor can read them
  let close = false;      // most of the place where the first drink stops is in the window, but not the whole ring
  let fresh = true;       // out of sight since the last visit, so the first drink comes down the bar again

  // The words change together with the drink. Those of the first one also belong to the empty bar.
  function serve(next, now = false) {
    const shown = picks[Number(next === 2)], other = picks[Number(next !== 2)];
    const focus = !now && other.contains(document.activeElement);
    began = performance.now() - (drink === 2 ? QUICK - RETURN : 0);
    rested = 1;
    back = now ? BACK : Math.min(BACK, Math.max(along, NUDGE) - .04);
    section.classList.toggle('is-swap', !now && drink > 0 && next > 0);
    drink = next;
    clearTimeout(later);
    shown.toggleAttribute('inert', false);
    other.toggleAttribute('inert', true);
    if (focus) shown.querySelector('a').focus({ preventScroll: true });
    bar?.show(drink, { now });
    still();
  }

  // Changes the drinks where the section says so. Without the scene nothing moves, so nothing has to wait.
  const onward = () => drawn && along >= rested + NUDGE;
  const due = () => drink === 1 ? onward() || along >= NEXT : along < back;
  function turn() {
    clearTimeout(later);
    if (fresh || !due()) return;
    const now = performance.now(), stay = along >= HURRY && now - moved < PAUSE ? QUICK : STAY;
    let wait = Math.max(drink === 1 && drawn ? began + stay : 0, touched) - now;
    if (wait <= 0 && drink === 1 && drawn && stay === STAY && now < began + LATEST && bar.stood < STAND) wait = 50;
    if (wait > 0) later = setTimeout(turn, wait);
    else serve(3 - drink);
  }
  // The page is as good as still, or a finger takes hold of it. From here on a move down means: go on.
  // Whoever stops before the ring is in sight would look at an empty bar, so then the first drink sets off as well.
  function rest() {
    if (close && held) begin();
    if (drink === 1 && !fresh && whole) rested = Math.min(rested, along);
  }

  // The first drink sets off. Who comes from below finds the second one standing there.
  function begin() {
    close = fresh = false;
    if (along < NEXT && drink) serve(0, true);
    serve(along < NEXT ? 1 : 2, along >= NEXT);
  }

  // The scene covers the still bar as soon as it can draw what stands there. Until then it rests.
  // Words that already stand there stay where they are.
  function cover() {
    section.classList.toggle('has-bar', drawn);
    section.classList.remove('is-swap');
    run();
  }
  function run() {
    bar?.run(held && drawn);
  }

  // The still drinks. The first one lets the scene go first for a moment, otherwise nobody would see it slide.
  function still() {
    const wait = hope && drink === 1;
    section.dataset.drink = wait ? 0 : drink;
    if (wait) waiting ||= setTimeout(() => { hope = false; still(); }, PATIENCE);
  }

  // Someone may have made the letters bigger or wider than planned. Then lines run into each other or out of the window.
  function crowded() {
    const edge = section.clientWidth - 8, foot = section.querySelector('.cooler-foot');
    const box = element => element.getBoundingClientRect(), head = ['h2', '.cooler-head p'].map(name => box(section.querySelector(name)));
    if (head[0].right > edge || foot.scrollWidth > foot.clientWidth + 1) return true;
    return picks.some((pick, index) => {
      const lines = [...pick.querySelectorAll('time, h3, p, .feature-actions')].map(box);
      if (held || !index) lines.unshift(...head);
      return [...pick.querySelectorAll('h3, a')].some(word => box(word).right > edge) || lines.some((line, i) => i && line.top < lines[i - 1].bottom - 3);
    });
  }

  function layout() {
    const able = enabled && probe.offsetHeight >= 540, was = held, y = scrollY;
    held = able;
    section.classList.remove('is-loose', 'is-swap');
    section.classList.toggle('is-held', held);
    if (lettered && crowded()) {
      held = false;
      section.classList.remove('is-held');
      section.classList.add('is-loose');
      // While it was measured the page was shorter, and near its end the window went up with it.
      if (scrollY !== y) scrollTo({ top: y, behavior: 'instant' });
    }
    if (held !== was) {
      fresh = true;
      if (held) serve(0, true);
      else picks.forEach(pick => pick.toggleAttribute('inert', false));
      cover();
    }
    if (held && (near || quiet)) load();
    if (held && near) calm(hurry).then(come);
    place();
  }
  const isTall = () => Number(getComputedStyle(probe).getPropertyValue('--tall')) === 1;
  function place() {
    if (!bar || !held) return;
    const area = stage.getBoundingClientRect(), mark = probe.getBoundingClientRect();
    const { width: wide, height: high } = area;
    const next = {
      wide, high: high - 1, dpr: Math.min(devicePixelRatio || 1, 3),
      x: mark.right - area.left, y: mark.top - area.top, s: mark.width, tall: isTall(),
    };
    const key = JSON.stringify(next);
    if (key === laid) return;
    laid = key;
    bar.place(next);
  }

  async function load() {
    if (asked || !tries) return;
    asked = true;
    tries -= 1;
    const canvas = document.createElement('canvas');
    canvas.className = 'cooler-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.prepend(canvas);
    try {
      const { startBar } = await import('./cooler-bar.js');
      bar = await startBar({
        canvas, tall: isTall, wanted, pause: () => calm(hurry),
        lost: () => { drawn = false; cover(); },
        ready: () => { drawn = true; cover(); },
      });
    } catch (error) {
      console.warn('The bar stays still.', error);
    }
    if (bar) {
      // It starts with what the pictures show, so nobody sees the change. A drink still awaited slides in now.
      const shown = Number(section.dataset.drink);
      place();
      bar.enter(...sight);
      bar.show(shown, { now: true });
      if (drink !== shown) bar.show(drink, { now: false });
      clearTimeout(waiting);
    } else {
      canvas.remove();
      asked = false;
      const unseen = !near;
      calm(hurry).then(() => { if (held) load(); });
      // Nobody has seen the bar yet, so its first drink may still slide in.
      if (unseen) return;
    }
    // Behind the scene the still drink takes its place only once nobody can see it.
    setTimeout(() => { hope = false; still(); }, bar ? 500 : 0);
  }

  // Nothing changes under a finger. The buttons of both drinks share one place, and a tap means the drink that was there.
  stage.addEventListener('pointerdown', () => { touched = performance.now() + 4000; rest(); }, { passive: true });
  addEventListener('pointerup', () => { touched = Math.min(touched, performance.now() + 60); turn(); }, { passive: true });
  addEventListener('pointercancel', () => { touched = 0; turn(); }, { passive: true });
  stage.addEventListener('click', event => {
    if (!bar || !held || event.target.closest('a')) return;
    const area = stage.getBoundingClientRect();
    bar.tap(event.clientX - area.left, event.clientY - area.top);
  });
  stage.addEventListener('pointermove', event => {
    if (held && event.pointerType !== 'touch') bar?.point(2 * event.clientX / innerWidth - 1);
  }, { passive: true });
  stage.addEventListener('pointerleave', () => bar?.point(null), { passive: true });

  // With the keyboard: the section comes into its place first, from below with the second drink. Tab goes on from one
  // pick to the other. A pick that is about to leave stays when it gets the focus.
  let focused = null;     // coming back to the window gives the same link its focus again. The page stays where it is then.
  document.addEventListener('focusin', event => { if (!stage.contains(event.target)) focused = null; });
  document.addEventListener('pointerdown', () => { focused = null; }, { passive: true });
  stage.addEventListener('focusin', event => {
    const again = event.target === focused;
    focused = event.target;
    if (again || !held || !event.target.matches(':focus-visible')) return;
    const { top, bottom } = section.getBoundingClientRect();
    if (fresh || top > 0 || bottom < innerHeight - 1) section.scrollIntoView({ block: drink === 2 ? 'end' : 'start' });
    else if (drink === 1 && due() && picks[0].contains(event.target)) {
      rested = 1;
      reach(0);
    }
  });
  function reach(index) {
    const box = section.getBoundingClientRect();
    scrollTo({ top: scrollY + box.top + (box.height - stage.offsetHeight) * (index ? .6 : .3), behavior: 'instant' });
  }
  function go(index, goal) {
    reach(index);
    serve(index + 1);
    goal.focus({ preventScroll: true });
  }
  stage.addEventListener('keydown', event => {
    if (!held || event.key !== 'Tab') return;
    const ends = picks.map(pick => { const links = pick.querySelectorAll('a'); return [links[0], links[links.length - 1]]; });
    const to = event.shiftKey && event.target === ends[1][0] ? 0 : !event.shiftKey && event.target === ends[0][1] ? 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    go(to, ends[to][1 - to]);
  });
  // A screen reader does not find the pick that waits for its turn, so each one offers the way to the name of the other.
  picks.forEach((pick, index) => {
    const name = picks[1 - index].querySelector('h3'), pass = document.createElement('button');
    name.tabIndex = -1;
    pass.className = 'cooler-pass';
    pass.type = 'button';
    pass.tabIndex = -1;
    pass.textContent = (index ? 'Previous' : 'Next') + ' cooler pick: ' + name.textContent;
    pass.addEventListener('click', () => go(1 - index, name));
    pick.querySelector('.feature-copy').append(pass);
  });

  // A picture that does not arrive leaves its place empty. It may have failed before this file was here.
  section.querySelectorAll('.bar img').forEach(image => {
    const gone = () => { image.style.visibility = 'hidden'; };
    if (image.complete && image.currentSrc && !image.naturalWidth) gone();
    else image.addEventListener('error', gone);
  });

  const resized = new ResizeObserver(() => {
    queued ||= requestAnimationFrame(() => { queued = 0; layout(); });
  });
  [probe, ...section.querySelectorAll('h2, h3, .category-link')].forEach(element => resized.observe(element));
  // The program of the scene is made ready long before the bar comes near: in the first calm moment after the page has
  // been moved, or after a long look at the opening. It must not slow down the first view.
  const ready = still => calm(hurry, still).then(() => {
    if (quiet) return;
    quiet = true;
    if (!held) return;
    load();
    // Its pictures are handed over while the visitor still looks at the opening. On the way to the bar that would stop the page.
    // Whoever saves data gets them only there.
    if (!navigator.connection?.saveData) calm(hurry).then(come);
  });
  addEventListener('scroll', () => ready(250), { once: true, passive: true });
  if (document.readyState === 'complete') ready(2500);
  else addEventListener('load', () => ready(2500), { once: true });
  addScene({
    get busy() { return !!bar?.busy; },
  });
  // From here on the file and the pictures travel. The scene still waits for a calm moment: on a phone the first swipe
  // already comes this close, and words and planet of the opening would stand still. Only right before the bar it cannot
  // wait any longer.
  whenNear(section, () => {
    if (!held) return;
    import('./cooler-bar.js').then(({ travel }) => travel(isTall())).catch(() => {});
    calm(hurry).then(come);
  });
  whenNear(section, () => {
    near = true;
    layout();
  }, '250px');
  document.fonts.ready.then(() => {
    lettered = true;
    layout();
  });

  return {
    measure({ height }) {
      const { top, bottom } = section.getBoundingClientRect(), mark = probe.getBoundingClientRect();
      return {
        height, top, bottom,
        // The way is 79svh long, see cooler.css. On phones the bar stays put a little longer than that.
        run: Math.max(1, .79 * mark.height),
        ring: mark.top + 1.148 * mark.width,
        most: mark.top + .75 * mark.width,
        words: top + mark.height,
      };
    },
    paint({ height, top, bottom, run, ring, most, words }) {
      const enter = clamp(1 - top / height), track = clamp(-top / run);
      along = track;
      whole = words < 1.06 * height;
      if (along > NEXT) back = BACK;
      if (Math.abs(top - seen) > STILL) {
        seen = top;
        moved = performance.now();
        clearTimeout(pause);
        pause = setTimeout(rest, PAUSE);
      }
      set(section, '--rise', ease(enter / .6));
      close = false;
      if (!held) return;
      // The scene draws only this part, and a little more, because the page may be ahead of it.
      const above = -(top > 0 ? top : Math.min(0, bottom - height)) / height;
      sight = [enter, innerWidth > 720 ? track : 0, above - .15, above + 1.15];
      bar?.enter(...sight);
      if (top >= height || bottom <= 0) {
        // Out of sight. Who comes back from below finds the second drink standing there.
        const rest = top > 0 ? 0 : 2;
        if (!fresh || drink !== rest) serve(rest, true);
        fresh = true;
      } else if (!fresh) {
        turn();
      } else if (top <= 0 || ring <= height) {
        // While the page moves, the first drink sets off as soon as the whole ring where it stops is in sight.
        begin();
      } else {
        close = most <= height;
        if (drink) serve(0, true);
      }
    },
    enable(on) {
      enabled = on;
      if (!on) section.style.removeProperty('--rise');
      layout();
    },
  };
}
