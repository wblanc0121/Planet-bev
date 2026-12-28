import {createStory} from './story.js';
import {calm, whenNear} from './voyage.js';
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
let handedOver = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const mobileMenu = matchMedia('(max-width: 650px)');

let savedMotion;
try { savedMotion = localStorage.getItem('planet-motion'); } catch {}
let moving;
let selected = 'spirits';
let scene;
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
  scene?.setMotion(enabled);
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
    liquidBackdrop?.hold(pair.open);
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

// The complete request has left this page, in a link to the mail app or copied. Then the browser need not remember it for this page
// either: after Back, or when the phone has dropped the page, it would fill it in again as if nobody had sent it.
function handOver(done) {
  handedOver = done;
  orderForm.autocomplete = done ? 'off' : 'on';
  if (done) keepRequest();
}

function invalidateOrder() {
  orderRevision++;
  handOver(false);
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
  const store = pickup.selectedOptions[0], town = store.closest('optgroup')?.label;   // the list shows the town above its shops
  return [
    'Hi Planet Beverage! Could you help me with a custom order?',
    `Preferred pickup: ${[store.textContent, town].filter(Boolean).join(' · ')}`,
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
  handOver(false);
  if (email) {
    const subject = encodeURIComponent('Custom pickup request | Planet Beverage');
    const body = encodeURIComponent(message.replaceAll('\n', '\r\n'));
    const subjectLink = `mailto:${emailAddress}?subject=${subject}`;
    const fullLink = `${subjectLink}&body=${body}`;
    // Long mailto URLs get truncated by some mail apps. Keep the complete request available to copy.
    const longOrder = fullLink.length > 1950;
    orderEmail.href = longOrder ? subjectLink : fullLink;
    handOver(!longOrder);
    orderStatus.textContent = longOrder
      ? `Copy your complete list below and paste it into an email to ${emailAddress}.`
      : `Send the draft from your mail app. You can also copy this request and email it to ${emailAddress}.`;
    showAnswer();
    orderEmail.click();
    return;
  }
  const copied = await copyRequest();
  if (revision !== orderRevision) return;
  handOver(copied);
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
  if (copied) handOver(true);
  orderStatus.textContent = copied ? 'Request copied.' : 'Select and copy your request below.';
  if (!copied) selectRequestText();
});
// Or by hand, all of it.
orderPreview.addEventListener('copy', () => {
  if (orderPreview.selectionEnd - orderPreview.selectionStart === orderPreview.value.length) handOver(true);
});
// The store pages lead away from here and back, and a phone may drop the page while somebody looks something up. A request
// that is written but not handed over yet waits in this tab and nowhere else, as the privacy page says.
let kept = null;   // what this page has left there or found there
function keepRequest() {
  try {
    const fields = [...new FormData(orderForm)];
    const written = fields.some(([name, value]) => (name === 'item' || name === 'notes') && value.trim());
    if (written && !handedOver) sessionStorage.setItem('planet-order', JSON.stringify(fields));
    else sessionStorage.removeItem('planet-order');
    kept = sessionStorage.getItem('planet-order');
  } catch {}
}
addEventListener('pagehide', event => {
  keepRequest();
  // Safari would show the page again with an empty form. Chrome does not, and has to go on leaving the form out.
  if (event.persisted && !navigator.userAgentData) orderForm.autocomplete = 'on';
});
// The last thing a phone tells a page that it drops. In sight again, the page may be older than what waits.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepRequest(); });
// Puts into the form what waits there, and nothing else. What is right already stays as it is, with the keyboard in it.
function bringRequest() {
  try {
    const answers = {};
    for (const [name, value] of JSON.parse(kept) || []) (answers[name] ||= []).push(value);
    const rows = answers.item?.length || 1;
    while (orderItems.children.length > rows) orderItems.lastElementChild.remove();
    while (orderItems.children.length < rows) addItem(false);
    invalidateOrder();
    for (const field of orderForm.querySelectorAll('[name]:not(button)')) {
      const value = answers[field.name]?.shift() ?? field.defaultValue ?? field.value;   // a list without an answer keeps its choice
      if (field.value !== value) field.value = value;
      if (field.name === 'item') validateItem({ target: field });
      if (field.selectedIndex < 0) field.selectedIndex = 0;   // the page has changed since, and no longer has this answer
    }
    selectCategory(orderCategory.value);
  } catch {}
}
const untouched = !pickup.selectedIndex;
// If nothing waits, the form stays as it is. A phone that closes the whole browser in the background forgets what waits in its tabs, and
// what the browser fills in by itself is then all that is left. Only if Chrome says why it did not keep this page, it was open all the
// time. Then the request was handed over or given up, and what it fills in is old.
try { kept = sessionStorage.getItem('planet-order'); } catch {}
if (kept) bringRequest();
// A store page sends its customers here with their store chosen: /?pickup=walton-4289#pickup-request
// That is only a start. After Back, the customer's own choice counts. Safari has put it in the form by now, Chrome does it later.
const wanted = new URLSearchParams(location.search).get('pickup');
const { type: arrival, notRestoredReasons: stayedOpen } = performance.getEntriesByType?.('navigation')[0] || {};
const cameBack = arrival === 'back_forward' || arrival === 'reload' && (kept || pickup.selectedIndex);
if (untouched && !cameBack && [...pickup.options].some(option => option.value === wanted)) pickup.value = wanted;
// After Back a browser may show the page just as it was left. The request has gone on without it since then: it is newer by now, or it was
// sent, and nothing waits any more. Chrome can get to know that a moment later than the page is in sight.
function renewRequest() {
  let waits;
  try { waits = sessionStorage.getItem('planet-order'); } catch { return; }
  if (waits === kept) return;
  kept = waits;
  bringRequest();
}
addEventListener('storage', renewRequest);
// Or it loads the page anew, and Chrome fills in its own older answers: soon after this script, or at the latest when all pictures are
// here. What somebody has typed in the meantime stays.
let filled = orderRevision;
function correctRequest() {
  if (!kept && !stayedOpen || arrival !== 'back_forward' || orderRevision !== filled || JSON.stringify([...new FormData(orderForm)]) === kept) return;
  bringRequest();
  filled = orderRevision;
}
document.addEventListener('DOMContentLoaded', () => setTimeout(() => setTimeout(correctRequest)));
addEventListener('pageshow', event => {
  if (!event.persisted) return correctRequest();
  handOver(handedOver);
  renewRequest();
});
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

// Opened at one of its parts, as in /#visit, the page still grows while it loads. A glide aims at where the part was at first,
// and Safari takes it for a scroll by hand and lets go of the part, up to a screen away. So nothing glides until all is loaded:
// then the browser holds the part in its place by itself, until the visitor moves on.
if (location.hash) {
  root.style.scrollBehavior = 'auto';
  addEventListener('load', () => { root.style.scrollBehavior = ''; }, { once: true });
}

// The camera flies through the pour, but not for visitors who want no motion or have no data to spare. It waits for the owner's
// word: until then only the address with ?drone shows it.
async function loadWay() {
  if (!new URLSearchParams(location.search).has('drone')) return;
  if (!moving || navigator.connection?.saveData) return;
  try {
    const { loadFlight } = await import('./flight.js');
    return await loadFlight(innerWidth <= 720);
  } catch (error) {
    console.warn('The camera stays in front of the glass.', error);
  }
}
// The pour gets ready while people still look at the bar, or the camera could not take off when they come. With the flight it also
// gets ready during a long quiet look at the opening, and as soon as somebody reaches for a link that leads to it.
let begun = false;
async function preparePour() {
  if (begun) return;
  begun = true;
  const way = loadWay();
  try {
    const { startOrbit } = await import('./orbit.js');
    await calm();
    scene = startOrbit({ stage, canvas: document.getElementById('order-canvas'), category: selected, moving });
    scene?.setFlight(await way);
  } catch (error) {
    console.warn('Planet Beverage is using the static order backdrop.', error);
  }
}
whenNear(stage, preparePour, '250%');
if (new URLSearchParams(location.search).has('drone')) {
  calm(() => begun, 4000).then(preparePour);
  for (const link of document.querySelectorAll('a[href="#pickup-request"], a[href="#custom-order"]')) {
    for (const sign of ['pointerenter', 'pointerdown', 'focus']) link.addEventListener(sign, preparePour, { once: true, passive: true });
  }
}

// Style suggestions only. Inventory and prices are confirmed by the shop. After the words comes the picture, and where it needs one a
// colour of its own.
const guide = {
  spirits: ['Spirits', '#ffc28c', 'hero-wide', [
    ['London dry gin','Juniper and citrus cut through the richness of smoked salmon. Try it with tonic and a twist of lemon.','gin','#b4dfe6'],
    ['Aged rum','Look for banana and vanilla notes. Grilled pineapple brings out the caramel in the rum.','spirits'],
    ['Bourbon','Toasted oak and brown sugar play well with smoky ribs. Try a splash of water to soften the finish.','spirits']
  ]],
  beer: ['Craft beer','#ffdc75','beer-world',[
    ['German pilsner','A snappy hop finish and lively bubbles refresh your palate between bites of fried perch.','craft-beer'],
    ['Hazy IPA','Mango and peach aromas echo the sweetness of barbecue chicken. Look for a softer, low-bitterness IPA.','craft-beer'],
    ['Oatmeal stout','A silky texture and roasted malt make a good match for a warm brownie or a slice of chocolate cake.','stout','#ecbf94']
  ]],
  wine: ['Wine','#ff9cae','wine-world',[
    ['Sauvignon Blanc','Lime and fresh herb notes brighten a goat cheese salad. Serve chilled alongside a lemon vinaigrette.','white-wine','#dfe496'],
    ['Gamay','Look for a juicy, cherry-forward Beaujolais. Serve slightly cool with a Detroit-style pepperoni pizza.','wine'],
    ['Malbec','Dark plum and firm tannins balance the richness of grilled steak. Add chimichurri for a fresh herbal contrast.','wine']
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
  const [style,notes,photo,tone = color] = styles[flavor.selectedIndex];
  pair.querySelector('.result h3').textContent = style;
  pair.querySelector('.result p').textContent = notes;
  pair.style.setProperty('--accent',tone);
  const glass = pair.querySelector('.pair-photo');
  glass.style.backgroundImage = `url("./assets/${photo}.webp")`;
  glass.classList.toggle('is-tall',!['gin','spirits'].includes(photo));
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
  const blend = (edge,progress)=>{
    if(!moving) return Number(progress>=edge);
    // Slow at both ends, but without a rush through the middle, where the two liquids look best.
    const t = Math.min(1,Math.max(0,(progress-edge)*4+.5));
    return t*(.4+.6*t*(3-2*t));
  };
  const beer = blend(1/3,progress), wine = blend(2/3,progress);
  frames[1].style.opacity = beer;
  frames[2].style.opacity = wine;
  liquidBackdrop?.setScroll(progress,blend);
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
finder.onclick=()=>{drink.value=keys[chapter];recommend();pair.showModal();liquidBackdrop?.hold(true)};
pair.addEventListener('close',()=>liquidBackdrop?.hold(false));
drink.onchange=flavor.onchange=recommend;
pair.querySelector('#dismiss').onclick=()=>pair.close();
request.onclick=()=>pair.close();
pair.onclick=e=>{if(e.target===pair)pair.close()};
