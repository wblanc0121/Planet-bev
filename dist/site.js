import {createStory} from './story.js';
import {alone, calm} from './voyage.js';
const root = document.documentElement;
const header = document.querySelector('[data-header]');
const menu = document.querySelector('.menu-toggle');
const hero = document.querySelector('.hero');
const motionToggle = document.querySelector('[data-motion-toggle]');
const progressLine = document.querySelector('.scroll-progress');
const sceneSection = document.querySelector('.custom-order');
const stage = document.querySelector('[data-stage]');
const orderForm = document.querySelector('[data-order-form]');
const orderItems = orderForm.querySelector('[data-order-items]');
const orderCategory = orderForm.elements.category;
const itemTemplate = orderForm.querySelector('[data-item-template]');
const orderSummary = orderForm.querySelector('[data-order-summary]');
const orderPreview = orderForm.querySelector('[data-order-preview]');
const orderStatus = orderForm.querySelector('[data-order-status]');
const orderChat = orderForm.querySelector('[data-order-chat]');
const orderEmail = orderForm.querySelector('[data-order-email]');
const emailAddress = orderEmail.href.slice('mailto:'.length);
const pickup = orderForm.elements.pickup;
let orderRevision = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const mobileMenu = matchMedia('(max-width: 650px)');

let savedMotion;
try { savedMotion = localStorage.getItem('planet-motion'); } catch {}
let moving;
let selected = 'spirits';
let scene;
let sceneStarted = false;
let sceneWaits = false;    // the ride has not arrived at the order scene yet
let sceneAsleep = false;   // the ride covers the order scene completely
let ride;
let rideAsked = false;
let rideLoading = false;
let rideFlying = false;
let passing = 0;           // the page is on its way past the ride, to a link or to what the Tab key found
let tabbed = false;        // it was the Tab key
let liquidBackdrop;
let loadingBackdrop = false;
let heroFrame = 0;
let progressFrame = 0;
let heroHeight = hero.offsetHeight;
const pointer = { x: 0, y: 0 };
const renderedPointer = { x: 0, y: 0 };

const story = createStory();
function paintProgress() {
  progressFrame = 0;
  const scroll = Math.max(0, window.scrollY);
  const range = Math.max(1, root.scrollHeight - innerHeight);
  progressLine.style.setProperty('--page-progress', Math.min(1, scroll / range));
  header.classList.toggle('is-scrolled', scroll > 22);
  story.paint(moving);
  paintJourney(scroll);
  paintRide();
}

function animateHero() {
  heroFrame = 0;
  const scroll = Math.max(0, window.scrollY);
  if (!moving || scroll > journey.offsetHeight) return;
  renderedPointer.x += (pointer.x - renderedPointer.x) * .12;
  renderedPointer.y += (pointer.y - renderedPointer.y) * .12;
  const depth = Math.sin(Math.PI * scroll / journey.offsetHeight);
  hero.style.setProperty('--hero-x', `${renderedPointer.x * 18}px`);
  hero.style.setProperty('--hero-y', `${renderedPointer.y * 13 + depth * 9}px`);
  hero.style.setProperty('--hero-tilt-x', `${renderedPointer.y * -1.5}deg`);
  hero.style.setProperty('--hero-tilt-y', `${renderedPointer.x * 2.3}deg`);
  hero.style.setProperty('--hero-scale', 1 + depth * .035);
  if (Math.abs(pointer.x - renderedPointer.x) + Math.abs(pointer.y - renderedPointer.y) > .006) queueHero();
}

function queueHero() {
  if (moving && !heroFrame) heroFrame = requestAnimationFrame(animateHero);
}

function updateScroll() {
  if (!progressFrame) progressFrame = requestAnimationFrame(paintProgress);
  queueHero();
}

function setMotion(enabled) {
  moving = enabled;
  story.enable(enabled);
  updateScroll();
  root.dataset.motion = enabled ? 'on' : 'off';
  motionToggle.removeAttribute('aria-pressed');   // the words on the button say it
  motionToggle.lastElementChild.textContent = enabled ? 'Pause motion' : 'Resume motion';
  scene?.setMotion(enabled && !sceneAsleep);
  liquidBackdrop?.setMotion(enabled);
  if (enabled) {
    queueHero();
    loadLiquidBackdrop();
  }
}

async function loadLiquidBackdrop() {
  if (loadingBackdrop || liquidBackdrop || !moving) return;
  loadingBackdrop = true;
  try {
    const { startPlanets } = await import('./liquid.js');
    const images = frames.map(frame => frame.querySelector('img'));
    liquidBackdrop = startPlanets({ visual: hero.querySelector('.hero-visual'), canvas, images, moving });
    updateScroll();
  } catch (error) {
    console.warn('Planet Beverage is using the static hero illustration.', error);
  }
}
 
function setMenu(open) {
  header.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close' : 'Menu';
}

function selectCategory(category) {
  selected = category || 'spirits';
  sceneSection.dataset.theme = selected;
  scene?.setCategory(selected);
}

function addItem(focus = true) {
  const row = itemTemplate.content.firstElementChild.cloneNode(true);
  const item = row.querySelector('[name="item"]');
  row.querySelector('[data-remove-item]').addEventListener('click', () => {
    const previous = row.previousElementSibling.querySelector('[name="item"]');
    row.remove();
    invalidateOrder();
    previous.focus();
  });
  item.addEventListener('input', validateItem);
  orderItems.append(row);
  invalidateOrder();
  if (focus) item.focus();
  return item;
}

function validateItem(event) {
  const input = event.target;
  input.setCustomValidity(input.value && !input.value.trim() ? 'Enter the name of an item.' : '');
}

function invalidateOrder() {
  orderRevision++;
  orderSummary.hidden = true;
}

function requestText() {
  const items = Array.from(orderItems.children, row => {
    const name = row.querySelector('[name="item"]').value.trim();
    const quantity = row.querySelector('[name="quantity"]').valueAsNumber;
    return `• ${quantity} × ${name}`;
  });
  const category = orderCategory.value && orderCategory.selectedOptions[0].textContent;
  const notes = orderForm.elements.notes.value.trim();
  return [
    'Hi Planet Beverage! Could you help me with a custom order?',
    `Preferred pickup: ${pickup.selectedOptions[0].textContent}`,
    category && `Category: ${category}`,
    ...items,
    notes && `Notes: ${notes}`,
    'Please let me know the price and availability for pickup. Thank you!',
  ].filter(Boolean).join('\n');
}

async function copyRequest() {
  try {
    await navigator.clipboard.writeText(orderPreview.value);
    return true;
  } catch {
    return oldCopy();
  }
}

// Browsers inside Android apps can refuse the newer way to copy, so the older one is the second try.
function oldCopy() {
  const before = document.activeElement;
  selectRequestText();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  if (copied) before?.focus({ preventScroll: true });
  return copied;
}

function selectRequestText() {
  orderPreview.focus({ preventScroll: true });
  orderPreview.select();
}

// The mail app or Messenger opens over the page. Whoever comes back finds what to do next on the screen.
function showAnswer() {
  orderSummary.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

async function handoffOrder(event) {
  event.preventDefault();
  const revision = ++orderRevision;
  const message = requestText();
  const email = event.submitter?.value !== 'messenger';
  orderPreview.value = message;
  orderEmail.hidden = !email;
  orderChat.hidden = email;
  orderSummary.hidden = false;
  if (email) {
    const subject = encodeURIComponent('Custom pickup request | Planet Beverage');
    const body = encodeURIComponent(message.replaceAll('\n', '\r\n'));
    const subjectLink = `mailto:${emailAddress}?subject=${subject}`;
    const fullLink = `${subjectLink}&body=${body}`;
    // Long mailto URLs get truncated by some mail apps. Keep the complete request available to copy.
    const longOrder = fullLink.length > 1950;
    orderEmail.href = longOrder ? subjectLink : fullLink;
    orderStatus.textContent = longOrder
      ? `Copy your complete list below and paste it into an email to ${emailAddress}.`
      : `Send the draft from your mail app. You can also copy this request and email it to ${emailAddress}.`;
    showAnswer();
    orderEmail.click();
    return;
  }
  const copied = await copyRequest();
  if (revision !== orderRevision) return;
  orderStatus.textContent = copied
    ? 'Request copied. Paste it into Messenger and send it to the shop.'
    : 'Copy the request below, then paste it into Messenger and send it to the shop.';
  showAnswer();
  if (copied) orderChat.click();
  else selectRequestText();
}

root.classList.add('enhanced');
motionToggle.hidden = false;
setMotion(savedMotion ? savedMotion === 'on' : !reducedMotion.matches);
// WebKit runs this file as soon as it is here, even before the style sheets, and measures a page without styles then. So
// everything takes its measures again the moment they have arrived. That has to be before the load event: until then Safari
// holds a part that the address names, as in /#visit, in its place while the bar above it takes its height.
const unstyled = [...document.querySelectorAll('link[rel=stylesheet]')].filter(link => !link.sheet);
if (unstyled.length) Promise.all(unstyled.map(link => new Promise(done => {
  for (const end of ['load', 'error']) link.addEventListener(end, done, { once: true });
  addEventListener('load', done, { once: true });   // for one that has failed before this line
}))).then(() => setMotion(moving));
reducedMotion.addEventListener('change', () => {
  if (!savedMotion) setMotion(!reducedMotion.matches);
});
motionToggle.addEventListener('click', () => {
  savedMotion = moving ? 'off' : 'on';
  try { localStorage.setItem('planet-motion', savedMotion); } catch {}
  setMotion(savedMotion === 'on');
});

menu.addEventListener('click', event => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  setMenu(open);
  // The links stand before the button in the page. A keyboard, which clicks without a pointer, would pass them by.
  if (open && !event.detail) header.querySelector('.site-nav a').focus();
});
mobileMenu.addEventListener('change', () => setMenu(false));
header.addEventListener('click', event => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

orderCategory.addEventListener('change', () => selectCategory(orderCategory.value));
orderForm.querySelector('[data-add-item]').addEventListener('click', () => addItem());
orderForm.querySelector('[name="item"]').addEventListener('input', validateItem);
orderForm.addEventListener('input', invalidateOrder);
orderForm.addEventListener('submit', handoffOrder);
orderForm.querySelector('[data-copy-request]').addEventListener('click', async () => {
  const revision = orderRevision;
  const copied = await copyRequest();
  if (revision !== orderRevision) return;
  orderStatus.textContent = copied ? 'Request copied.' : 'Select and copy your request below.';
  if (!copied) selectRequestText();
});
// A store page sends its customers here with their store chosen: /?pickup=walton-4289#pickup-request
// That is only a start. After Back, the customer's own choice counts. Safari has put it in the form by now, Chrome does it later.
const wanted = new URLSearchParams(location.search).get('pickup');
const cameBack = performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward';
if (!cameBack && !pickup.selectedIndex && [...pickup.options].some(option => option.value === wanted)) pickup.value = wanted;
// Only now: shown before it can send, a script that stops half-way would leave a form that loses the customer's words.
orderForm.hidden = false;
for (const link of document.querySelectorAll('a[data-category], a[data-pickup]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    invalidateOrder();
    if (link.dataset.pickup) {
      pickup.value = link.dataset.pickup;
      return;
    }
    const product = link.dataset.product;
    let category = link.dataset.category;
    if (product) {
      const items = [...orderItems.querySelectorAll('input[name="item"]')];
      if (items.some(input => input.value.trim()) && orderCategory.value !== category) category = '';
      if (!items.some(input => input.value.trim() === product)) {
        const item = items.find(input => !input.value.trim()) || addItem(false);
        item.value = product;
        item.setCustomValidity('');
      }
    }
    orderCategory.value = category;
    selectCategory(category);
  });
}

hero.addEventListener('pointermove', event => {
  if (!finePointer.matches || !moving || event.pointerType === 'touch') return;
  pointer.x = 2 * event.clientX / innerWidth - 1;
  pointer.y = 2 * event.clientY / innerHeight - 1;
  queueHero();
  liquidBackdrop?.setPointer(pointer.x, pointer.y);
});
hero.addEventListener('pointerleave', () => {
  pointer.x = 0;
  pointer.y = 0;
  liquidBackdrop?.setPointer(0, 0);
  queueHero();
});
addEventListener('scroll', updateScroll, { passive: true });
new ResizeObserver(() => {
  heroHeight = hero.offsetHeight;
  updateScroll();
}).observe(document.body);
updateScroll();

// The ride down the pour, between the cooler and the order section. CSS shows it only while motion is on.
const rideBlock = document.createElement('div');
rideBlock.className = 'ride';
rideBlock.setAttribute('aria-hidden', 'true');
rideBlock.innerHTML = '<div class="ride-stage"><canvas></canvas></div>';
const rideStage = rideBlock.firstElementChild;
rideStage.style.visibility = 'hidden';   // until paintRide knows where the page stands. A link may lead right past it.
const rideCanvas = rideStage.firstElementChild;
const poster = stage.querySelector('img');

// The ride needs WebGL 2 and the CSS unit lvh. It asks once, as soon as motion is on, on the canvas and with the
// settings that ride.js uses. Where the answer is no there never is a ride, so nothing on the page shifts later.
function addRide() {
  if (rideAsked || !moving) return;
  rideAsked = true;
  const settings = { alpha: true, antialias: false, powerPreference: 'high-performance' };
  if (CSS.supports('height', '1lvh') && rideCanvas.getContext('webgl2', settings)) sceneSection.before(rideBlock);
}
addRide();

// The files travel at once. All work that would hold up the page waits for calm moments, or until the ride is almost there.
async function loadRide() {
  rideLoading = true;
  rideBlock.classList.add('is-near');
  const pause = () => calm(() => rideBlock.getBoundingClientRect().top < innerHeight * 1.4);
  for (const file of ['ride', 'ride-world', 'ride-liquor', 'ride-glass', 'assets/vendor/three.module.min', 'assets/vendor/three.core.min']) {
    fetch(`./${file}.js`, { priority: 'low' }).catch(() => {});
  }
  try {
    await pause();
    const { startRide } = await import('./ride.js');
    ride = await startRide({ stage: rideStage, canvas: rideCanvas, pause, alone, cut });
  } catch (error) {
    console.warn('Planet Beverage is leaving out the ride down the pour.', error);
  }
  if (!ride) {
    removeRide();
    return;
  }
  ride.setMotion(rideFlying);
  updateScroll();
}

function removeRide() {
  const start = rideBlock.getBoundingClientRect().top;
  const end = sceneSection.getBoundingClientRect().top;
  root.style.overflowAnchor = 'none';
  rideBlock.remove();
  // Whatever stands above the ride stays where it is on the screen. Someone inside the ride arrives at the order section,
  // at the place where a link to it leads.
  if (start <= 0) {
    const place = Math.min(end, header.offsetHeight + parseFloat(getComputedStyle(sceneSection).scrollMarginTop));
    scrollBy({ top: sceneSection.getBoundingClientRect().top - place, behavior: 'instant' });
  }
  root.style.overflowAnchor = '';
  updateScroll();
}

// The middle of the glass in the picture of the pour, when the picture has this box.
function glassIn(box) {
  // The picture fills its box and is cut off at the sides or at the top and bottom, as object-fit: cover does.
  const ratio = (poster.naturalWidth || 1900) / (poster.naturalHeight || 828);
  const width = Math.max(box.width, box.height * ratio);
  const height = width / ratio;
  const across = parseFloat(getComputedStyle(poster).objectPosition) / 100;
  return [box.left + (box.width - width) * across + width * .355, box.top + (box.height - height) / 2 + height * .58];
}

// The same as a share of the ride's stage. The amber opens there.
function findGlass() {
  const [left, top] = glassIn(poster.getBoundingClientRect());
  const view = rideStage.getBoundingClientRect();
  return [(left - view.left) / view.width, (top - view.top) / view.height];
}

// The picture behind the ride starts close to the glass and moves back as the amber opens.
const zoom = open => 1 + .9 * (1 - open) ** 2;

// It comes from the glass, wherever that stands in the picture. The stage by itself would grow from its .36, the
// transform-origin in order-motion.css.
// On wide screens the glass would still be below the window when the amber begins to open. So the picture starts as much
// higher as it takes to see the glass, which holds its place for a moment and then goes along with the page. On phones
// it would slide under the words, and there it is in sight anyway. way is how far the page scrolls while the amber opens.
function followGlass(open, way) {
  const { offsetWidth: width, offsetHeight: height, offsetTop } = stage;
  const [across, down] = glassIn({ left: 0, top: 0, width, height });
  let lift = 0;
  if (open && innerWidth > 720) {
    const middle = sceneSection.getBoundingClientRect().top + offsetTop + height / 2, glass = down - height / 2;
    // Where it stands on the screen at the beginning and at the end of the opening.
    const last = middle - (1 - open) * way + glass, first = Math.max(.78 * innerHeight, last);
    lift = Math.max(0, middle + glass * zoom(open) - first - (last - first) * open ** 2);
  }
  return `translate(${(1 - zoom(open)) * (across - .36 * width)}px, ${-lift}px) scale(${zoom(open)})`;
}

function paintRide() {
  addRide();
  const shown = moving && rideBlock.isConnected;
  const start = shown ? rideBlock.getBoundingClientRect().top : 0;
  const end = shown ? sceneSection.getBoundingClientRect().top - header.offsetHeight : 0;
  // One tenth is flown when the stage locks in place. It is over when the order section has arrived.
  const lead = (end - start) / 9;
  const trip = shown ? Math.min(1, Math.max(0, (lead - start) / (lead + end - start))) : 1;
  const open = Math.min(1, Math.max(0, (trip - .82) / .16));
  const flying = shown && open < 1 && !passing;
  if (flying && start < innerHeight * 3.2 && !rideLoading) loadRide();
  rideStage.style.visibility = flying ? '' : 'hidden';
  stage.style.transform = flying ? followGlass(open, (lead + end - start) * .16) : '';
  sceneSection.style.setProperty('--veil', flying ? 1 - open : 0);
  sceneSection.toggleAttribute('data-veiled', flying && open < .67);   // on wide screens the ticket is still coming in, see voyage.css
  const opening = flying && open > 0;
  const glass = opening ? findGlass() : [.5, .5];
  if (!ride?.cuts) cut(glass, opening ? open : 0);
  // A phone never prepares or draws two scenes at once.
  const waits = shown && start < 0 && open < 1;
  if (waits !== sceneWaits) {
    sceneWaits = waits;
    if (!sceneStarted) sceneObserver[waits ? 'unobserve' : 'observe'](stage);
  }
  const asleep = waits && open === 0;
  if (asleep !== sceneAsleep) {
    sceneAsleep = asleep;
    scene?.setMotion(moving && !asleep);
  }
  if (flying !== rideFlying) {
    rideFlying = flying;
    ride?.setMotion(flying);
  }
  if (!passing) ride?.setTrip(trip, open, ...glass);
}

// The hole in the amber is cut out of the stage: what shows through can be pressed, and nothing else.
function cut(glass, open) {
  rideStage.style.clipPath = open ? hole(glass, open) : '';
}

// Everything but the hole in the amber. Its edge has the same waves as in ride.js, without the last trembling 2%.
function hole([x, y], open) {
  const { clientWidth: width, clientHeight: height } = rideStage;
  const reach = open * 1.55 * Math.hypot(width, height) / 2;
  const edge = Array.from({ length: 73 }, (_, step) => {
    const turn = step * Math.PI / 36;
    const radius = reach * (.98 + .08 * Math.sin(turn * 3 + open * 6) + .05 * Math.sin(turn * 5 - open * 9));
    return `${x * width + radius * Math.cos(turn)}px ${y * height - radius * Math.sin(turn)}px`;
  });
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${edge.join()}, 0 0)`;
}

// Links to places on this page and the Tab key go past the ride, so it stays dark until the page has stood still for a
// dozen frames. A slow phone has slow frames and waits longer by itself. Scrolling by hand ends it at once.
function watchJump() {
  let place = scrollY;
  let still = 0;
  cancelAnimationFrame(passing);
  passing = requestAnimationFrame(function watch() {
    // While the page loads, the browser may still be on its way to a # in the address.
    still = scrollY === place && document.readyState === 'complete' ? still + 1 : 0;
    place = scrollY;
    if (still < 12) {
      passing = requestAnimationFrame(watch);
      return;
    }
    // The browser moves a link that gets the focus to the middle of the window. Held upright, the ride still covers a part.
    const covers = moving && rideBlock.isConnected && sceneSection.getBoundingClientRect().top > header.offsetHeight + 1;
    if (tabbed && covers && sceneSection.contains(document.activeElement)) sceneSection.scrollIntoView({ behavior: 'instant' });
    stopPassing();
  });
}
function stopPassing() {
  cancelAnimationFrame(passing);
  passing = 0;
  tabbed = false;
  updateScroll();
}
// Dark from the moment of the tap. On a slow phone the next frame may already stand in the middle of the ride.
function jumpPast(focused = false) {
  tabbed = focused;
  watchJump();
  paintRide();
}
document.addEventListener('click', event => {
  if (event.target.closest?.('a[href^="#"]')) jumpPast();
});
addEventListener('popstate', () => jumpPast());
for (const byHand of ['wheel', 'touchmove']) addEventListener(byHand, () => { if (passing) stopPassing(); }, { passive: true });
if (location.hash) watchJump();

// Opened at one of its parts, as in /#visit, the page still grows while it loads. A glide aims at where the part was at first,
// and Safari takes it for a scroll by hand and lets go of the part, up to a screen away. So nothing glides until all is loaded:
// then the browser holds the part in its place by itself, until the visitor moves on.
if (location.hash) {
  root.style.scrollBehavior = 'auto';
  addEventListener('load', () => { root.style.scrollBehavior = ''; }, { once: true });
}

// The Tab key never ends up on something the ride is covering.
let tabKey = false;
document.addEventListener('keydown', event => {
  tabKey = event.key === 'Tab';
  if (passing && /^( |Arrow|Page|Home|End)/.test(event.key)) stopPassing();
});
// Coming back to the window gives the same link its focus again. That is not the Tab key.
for (const over of ['keyup', 'pointerdown']) document.addEventListener(over, () => { tabKey = false; });
document.addEventListener('focusin', event => {
  if (tabKey && (sceneSection.contains(event.target) || sceneSection.contains(event.relatedTarget))) jumpPast(true);
});

const sceneObserver = new IntersectionObserver(async entries => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  sceneStarted = true;
  sceneObserver.disconnect();
  try {
    const { startOrbit } = await import('./orbit.js');
    const canvas = document.getElementById('order-canvas');
    await calm();
    if (!canvas.getContext('webgl2', { alpha: true, antialias: true })) return;
    scene = startOrbit({ stage, canvas, category: selected, moving: moving && !sceneAsleep });
    canvas.addEventListener('webglcontextlost', () => stage.classList.remove('has-scene'));
  } catch (error) {
    console.warn('Planet Beverage is using the static order backdrop.', error);
  }
}, { rootMargin: '340px' });
sceneObserver.observe(stage);

// Style suggestions only. Inventory and prices are confirmed by the shop.
const guide = {
  spirits: ['Spirits', '#ffc28c', 'hero-wide', [
    ['London dry gin','Juniper and citrus cut through the richness of smoked salmon. Try it with tonic and a twist of lemon.'],
    ['Aged rum','Look for banana and vanilla notes. Grilled pineapple brings out the caramel in the rum.'],
    ['Bourbon','Toasted oak and brown sugar play well with smoky ribs. Try a splash of water to soften the finish.']
  ]],
  beer: ['Craft beer','#ffdc75','beer-world',[
    ['German pilsner','A snappy hop finish and lively bubbles refresh your palate between bites of fried perch.'],
    ['Hazy IPA','Mango and peach aromas echo the sweetness of barbecue chicken. Look for a softer, low-bitterness IPA.'],
    ['Oatmeal stout','A silky texture and roasted malt make a good match for a warm brownie or a slice of chocolate cake.']
  ]],
  wine: ['Wine','#ff9cae','wine-world',[
    ['Sauvignon Blanc','Lime and fresh herb notes brighten a goat cheese salad. Serve chilled alongside a lemon vinaigrette.'],
    ['Gamay','Look for a juicy, cherry-forward Beaujolais. Serve slightly cool with a Detroit-style pepperoni pizza.'],
    ['Malbec','Dark plum and firm tannins balance the richness of grilled steak. Add chimichurri for a fresh herbal contrast.']
  ]]
};
const pair = document.querySelector('#pair');
const drink = pair.querySelector('#drink');
const flavor = pair.querySelector('#flavor');
const request = pair.querySelector('#request');
const finder = hero.querySelector('.finder');
const journey = hero.parentElement;
function recommend(){
  const [name,color,,styles] = guide[drink.value];
  const [style,notes] = styles[flavor.selectedIndex];
  pair.querySelector('.result h3').textContent = style;
  pair.querySelector('.result p').textContent = notes;
  pair.style.setProperty('--accent',color);
  pair.querySelector('.pair-photo').style.backgroundImage = 'url("./assets/'+(drink.value==='beer'?'craft-beer':drink.value)+'.webp")';
  request.dataset.category = drink.value;
  request.dataset.product = style;
}

const keys = Object.keys(guide);
const chapters = hero.querySelector('.chapters');
const frames = [hero.querySelector('.hero-art')];
const canvas = frames[0].querySelector('canvas');
canvas.remove();
// Copied in a document of its own, a planet does not fetch the wide picture on a phone. The two that are
// not on the screen yet wait until the first one is there.
const workshop = document.implementation.createHTMLDocument('');
const firstPlanet = frames[0].querySelector('img');
// Not with decode(): while WebKit decodes a picture it refuses to hand it to the drawing.
const firstIsHere = new Promise(done => {
  if (firstPlanet.complete) done();
  else for (const end of ['load', 'error']) firstPlanet.addEventListener(end, done, { once: true });
});
for (const key of keys.slice(1)){
  const layer = workshop.importNode(frames[0], true);
  const [wide, tall] = [layer.querySelector('img'), layer.querySelector('source')];
  for (const name of ['src', 'fetchpriority']) wide.removeAttribute(name);
  tall.removeAttribute('srcset');
  firstIsHere.then(() => {
    tall.srcset = './assets/'+key+'-world-mobile.webp';
    wide.src = './assets/'+key+'-world.webp';
  });
  layer.style.opacity = 0;
  frames[0].parentElement.append(layer);
  frames.push(layer);
}
// One canvas draws all three planets, exactly on top of the still pictures.
const liquid = document.createElement('div');
liquid.className = 'hero-art';
liquid.append(canvas);
frames[0].parentElement.append(liquid);

// All three versions of the words share one place, and CSS slides the current one in.
function stack(parent, versions) {
  const reel = document.createElement('span');
  reel.className = 'reel';
  reel.append(...versions.map(html => {
    const words = document.createElement('span');
    words.innerHTML = html;
    return words;
  }));
  parent.prepend(reel);
  return [...reel.children];
}
const title = hero.querySelector('h1');
title.firstChild.remove();
title.querySelector('br').remove();
const intro = hero.querySelector('.hero-intro');
intro.replaceChildren();
const reels = [
  stack(title, ['GOOD TASTE.', 'CRAFT BEER.', 'FINE WINE.']),
  stack(intro, [
    'Craft beer, wine &amp; spirits.<br>Three family-owned shops in Oakland County.',
    'Crisp pilsners, hazy IPAs and dark stouts.<br>Ask us for a six-pack or a full case.',
    'From bright whites to full-bodied reds.<br>Find a bottle to pair with dinner.',
  ]),
];
function showWords(step) {
  for (const reel of reels) reel.forEach((words, i) => {
    words.style.setProperty('--away', Math.sign(i - step));
    words.setAttribute('aria-hidden', String(i !== step));
  });
}
// Everything has its place before the first picture, or all versions show at once and slide apart while the page loads.
showWords(0);
let chapter = -1;
function paintJourney(scroll){
  const extent = Math.max(1,journey.offsetHeight-hero.offsetHeight);
  const progress = Math.min(1,Math.max(0,scroll/extent));
  const step = Math.min(2,Math.floor(progress*3));
  const blend = edge=>{
    if(!moving) return Number(progress>=edge);
    const t = Math.min(1,Math.max(0,(progress-edge)*5+.5));
    return t*t*(3-2*t);
  };
  const beer = blend(1/3), wine = blend(2/3);
  frames[1].style.opacity = beer;
  frames[2].style.opacity = wine;
  liquidBackdrop?.setScroll(progress,beer,wine);
  chapters.style.setProperty('--progress',(progress*100)+'%');
  if(chapter===step)return;
  chapter = step;
  const key=keys[step];
  const [name,color]=guide[key];
  if(!pair.open)drink.value=key;
  hero.style.setProperty('--accent',color);
  hero.dataset.world=key;
  [...chapters.children].forEach((item,i)=>item.toggleAttribute('data-active',i===step));
  showWords(step);
}
finder.hidden=chapters.hidden=false;
journey.classList.add('ready');
paintJourney(window.scrollY);
finder.onclick=()=>{drink.value=keys[chapter];recommend();pair.showModal()};
drink.onchange=flavor.onchange=recommend;
pair.querySelector('#dismiss').onclick=()=>pair.close();
request.onclick=()=>pair.close();
pair.onclick=e=>{if(e.target===pair)pair.close()};
