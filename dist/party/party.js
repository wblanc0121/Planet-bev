import { plan } from './plan.js';

const form = document.querySelector('[data-party-form]');
const ticket = document.querySelector('[data-ticket]');
const list = ticket.querySelector('[data-list]');
const heading = ticket.querySelector('[data-heading]');
const also = ticket.querySelector('[data-also]');
const actions = ticket.querySelector('[data-actions]');
const status = ticket.querySelector('[role=status]');
const preview = ticket.querySelector('[data-preview]');
const email = ticket.querySelector('[data-email]');
const chat = ticket.querySelector('[data-chat]');
const address = email.getAttribute('href').replace(/^mailto:/, '').split('?')[0];
let message = '';
let revision = 0;

const many = (n, one, several = `${one}s`) => `${n} ${n === 1 ? one : several}`;

function lines(result) {
  const { beer, wine, spirits } = result;
  const beerWords = beer.packSize === 24
    ? `${beer.packs === 1 ? 'case' : 'cases'} of beer (24 cans or bottles each)`
    : `${beer.packs === 1 ? 'six-pack' : 'six-packs'} of beer`;
  return [
    [beer.packs, beerWords],
    [wine, `${wine === 1 ? 'bottle' : 'bottles'} of wine (750 ml)`],
    [spirits, `${spirits === 1 ? 'bottle' : 'bottles'} of spirits (750 ml)`],
  ];
}

function render() {
  revision++;
  preview.hidden = true;
  const data = new FormData(form);
  const result = plan(Object.fromEntries(data));
  list.hidden = also.hidden = actions.hidden = !result;
  if (!result) {
    message = '';
    heading.textContent = 'Your party list';
    status.textContent = 'Enter 1 to 1000 guests and 1 to 12 hours to see the list.';
    return;
  }
  status.textContent = '';
  const guests = many(Number(data.get('guests')), 'guest');
  const hours = many(Number(data.get('hours')), 'hour');
  heading.textContent = `For ${guests}, ${hours}`;
  const items = lines(result);
  list.replaceChildren(...items.map(([count, words]) => {
    const item = document.createElement('li');
    const number = document.createElement('b');
    number.textContent = count;
    const text = document.createElement('span');
    text.textContent = words;
    item.append(number, ' ', text);
    return item;
  }));
  also.textContent = `Rounded up to whole packs and bottles. Also plan for ${result.ice} lb of ice, ${many(result.mixers, 'liter')} of mixers, and plenty of water and soft drinks.`;

  const notes = data.get('notes').trim();
  message = [
    'Hi Planet Beverage! Could you help me with a party order?',
    `Preferred pickup: ${form.elements.pickup.selectedOptions[0].textContent}`,
    `Party: ${guests}, ${hours}`,
    ...items.map(([count, words]) => `• ${count} ${words}`),
    notes && `Notes: ${notes}`,
    'Please let me know the price and availability for pickup. Thank you!',
  ].filter(Boolean).join('\n');

  const subject = `mailto:${address}?subject=${encodeURIComponent('Party order | Planet Beverage')}`;
  const full = `${subject}&body=${encodeURIComponent(message.replaceAll('\n', '\r\n'))}`;
  // Some mail apps cut long links off, so a long list is copied instead.
  email.dataset.long = full.length > 1950 ? 'yes' : '';
  email.href = email.dataset.long ? subject : full;
}

// Start the copy inside the tap itself: iPhones refuse the clipboard and new tabs after a wait.
function copy(done, failed) {
  const current = revision;
  const written = navigator.clipboard ? navigator.clipboard.writeText(message) : Promise.reject();
  written.then(() => current === revision && (status.textContent = done), () => {
    if (current !== revision) return;
    status.textContent = failed;
    preview.value = message;
    preview.hidden = false;
    preview.select();
  });
}

form.addEventListener('input', render);
form.addEventListener('change', render);
form.addEventListener('submit', event => event.preventDefault());
email.addEventListener('click', () => {
  if (email.dataset.long) copy('This list is long, so we copied it. Paste it into the email.', 'This list is long. Copy it below and paste it into the email.');
});
chat.addEventListener('click', () => copy('Copied. Paste it into Messenger and send it.', 'Copy the list below, then paste it into Messenger.'));
ticket.querySelector('[data-copy]').addEventListener('click', () => copy('Copied.', 'Select and copy the list below.'));

// Store pages can send people here with their store already chosen.
const wanted = new URLSearchParams(location.search).get('pickup');
if ([...form.elements.pickup.options].some(option => option.value === wanted)) form.elements.pickup.value = wanted;

form.hidden = ticket.hidden = false;
document.querySelector('[data-fallback]')?.remove();
render();
