const root = document.documentElement;
const header = document.querySelector('[data-header]');
const menu = document.querySelector('.menu-toggle');
const hero = document.querySelector('.hero');
const motionToggle = document.querySelector('[data-motion-toggle]');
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
let liquidBackdrop;
let loadingBackdrop = false;
let heroFrame = 0;
let progressFrame = 0;
let heroHeight = hero.offsetHeight;
const pointer = { x: 0, y: 0 };
const renderedPointer = { x: 0, y: 0 };

function paintProgress() {
  progressFrame = 0;
  const scroll = Math.max(0, window.scrollY);
  const range = Math.max(1, root.scrollHeight - innerHeight);
  root.style.setProperty('--page-progress', Math.min(1, scroll / range));
  header.classList.toggle('is-scrolled', scroll > 22);
  liquidBackdrop?.setScroll(Math.min(scroll / heroHeight, 1));
}

function animateHero() {
  heroFrame = 0;
  const scroll = Math.max(0, window.scrollY);
  if (!moving || scroll > heroHeight) return;
  renderedPointer.x += (pointer.x - renderedPointer.x) * .12;
  renderedPointer.y += (pointer.y - renderedPointer.y) * .12;
  const depth = Math.min(scroll / heroHeight, 1);
  hero.style.setProperty('--hero-x', `${renderedPointer.x * 18}px`);
  hero.style.setProperty('--hero-y', `${renderedPointer.y * 13 + depth * 74}px`);
  hero.style.setProperty('--hero-tilt-x', `${renderedPointer.y * -1.5}deg`);
  hero.style.setProperty('--hero-tilt-y', `${renderedPointer.x * 2.3}deg`);
  hero.style.setProperty('--hero-scale', 1 + depth * .105);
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
  root.dataset.motion = enabled ? 'on' : 'off';
  motionToggle.setAttribute('aria-pressed', String(!enabled));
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
    const { startLiquidBackdrop } = await import('./liquid.js');
    liquidBackdrop = startLiquidBackdrop(hero, moving);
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
    return false;
  }
}

function selectRequestText() {
  orderPreview.focus();
  orderPreview.select();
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
    orderEmail.click();
    return;
  }
  const copied = await copyRequest();
  if (revision !== orderRevision) return;
  orderStatus.textContent = copied
    ? 'Request copied. Paste it into Messenger and send it to the shop.'
    : 'Copy the request below, then paste it into Messenger and send it to the shop.';
  if (copied) orderChat.click();
  else selectRequestText();
}

root.classList.add('enhanced');
motionToggle.hidden = false;
setMotion(savedMotion ? savedMotion === 'on' : !reducedMotion.matches);
reducedMotion.addEventListener('change', () => {
  if (!savedMotion) setMotion(!reducedMotion.matches);
});
motionToggle.addEventListener('click', () => {
  savedMotion = moving ? 'off' : 'on';
  try { localStorage.setItem('planet-motion', savedMotion); } catch {}
  setMotion(savedMotion === 'on');
});

menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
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

orderForm.hidden = false;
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

const revealObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.remove('will-reveal');
    revealObserver.unobserve(entry.target);
  }
}, { threshold: .07 });

for (const item of document.querySelectorAll('.reveal')) {
  if (item.getBoundingClientRect().top > innerHeight + 35) item.classList.add('will-reveal');
  item.addEventListener('focusin', () => item.classList.remove('will-reveal'), { once: true });
  revealObserver.observe(item);
}

const sceneObserver = new IntersectionObserver(async entries => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  sceneObserver.disconnect();
  try {
    const { startOrbit } = await import('./orbit.js');
    const canvas = document.getElementById('order-canvas');
    if (!canvas.getContext('webgl2', { alpha: true, antialias: true })) return;
    scene = startOrbit({ stage, canvas, category: selected, moving });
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
const worldButtons = hero.querySelectorAll('[data-world]');
const photo = hero.querySelector('picture img');
const mobileSource = hero.querySelector('source');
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
function changeWorld(key){
  const [name,color,file] = guide[key];
  drink.value = key;
  hero.style.setProperty('--accent',color);
  hero.dataset.world = key;
  worldButtons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.world===key));
  mobileSource.srcset = './assets/'+(key==='spirits'?'hero-mobile':file+'-mobile')+'.webp';
  photo.src = './assets/'+file+'.webp';
  hero.querySelector('h1').firstChild.textContent = name.toUpperCase()+'.';
  finder.firstChild.textContent = 'Find my '+(key==='spirits'?'spirit':key)+' ';
  if(moving) hero.querySelector('.hero-visual').animate([{opacity:.4},{opacity:1}],{duration:550});
}
finder.hidden = hero.querySelector('.worlds').hidden = false;
worldButtons.forEach(b=>b.onclick=()=>changeWorld(b.dataset.world));
finder.onclick=()=>{recommend();pair.showModal()};
drink.onchange=flavor.onchange=recommend;
pair.querySelector('#dismiss').onclick=()=>pair.close();
request.onclick=()=>pair.close();
pair.onclick=e=>{if(e.target===pair)pair.close()};
