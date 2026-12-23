import { plan } from './plan.js';

const form = document.querySelector('[data-party-form]');
const ticket = document.querySelector('[data-ticket]');
const list = ticket.querySelector('[data-list]');
const heading = ticket.querySelector('[data-heading]');
const also = ticket.querySelector('[data-also]');
const actions = ticket.querySelector('[data-actions]');
const status = ticket.querySelector('[role=status]');
const spoken = ticket.querySelector('[data-spoken]');
const preview = ticket.querySelector('[data-preview]');
const hint = ticket.querySelector('[data-hint]');
const email = ticket.querySelector('[data-email]');
const chat = ticket.querySelector('[data-chat]');
const address = email.getAttribute('href').replace(/^mailto:/, '').split('?')[0];
let message = '';
let summary = '';
let revision = 0;
let shown = '';

const answers = () => new URLSearchParams(new FormData(form)).toString();
const word = (n, one) => n === 1 ? one : `${one}s`;
const many = (n, one) => `${n} ${word(n, one)}`;
const lines = ({ beer, wine, spirits }) => [
  [beer.cases, `${word(beer.cases, 'case')} of beer (24 cans or bottles${beer.cases === 1 ? '' : ' each'})`],
  [beer.sixPacks, `${word(beer.sixPacks, 'six-pack')} of beer`],
  [wine, `${word(wine, 'bottle')} of wine (750 ml)`],
  [spirits, `${word(spirits, 'bottle')} of spirits (750 ml)`],
].filter(([count]) => count);

function render() {
  revision++;
  shown = answers();
  preview.hidden = true;
  const data = new FormData(form);
  const result = plan(Object.fromEntries(data));
  list.hidden = also.hidden = actions.hidden = hint.hidden = !result;
  if (!result) {
    message = summary = '';
    heading.textContent = 'Your party list';
    status.textContent = 'Enter 1 to 1000 guests and 1 to 8 hours, in whole numbers, to see the list. For a bigger or longer party, use Custom order at the top of the page.';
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
  const few = result.drinks <= 5;
  summary = `${heading.textContent}: ${items.map(([count, words]) => `${count} ${words}`).join(', ')}.${few ? ' Any one of these is plenty.' : ''}`;
  also.textContent = [
    'An estimate, rounded up to whole packs and bottles.',
    few && 'For so few drinks, any one of these is plenty.',
    `Also plan for ${result.ice} lb of ice, ${many(result.mixers, 'liter')} of mixers, and plenty of water and soft drinks.`,
  ].filter(Boolean).join(' ');

  const notes = data.get('notes').trim();
  message = [
    'Hi Planet Beverage! Could you help me with a party order?',
    `Preferred pickup: ${form.elements.pickup.selectedOptions[0].textContent}`,
    `Party: ${guests}, ${hours}`,
    ...items.map(([count, words]) => `• ${count} ${words}`),
    few && 'Any one of these is plenty.',
    notes && `Notes: ${notes}`,
    'Please let me know the price and availability for pickup. Thank you!',
  ].filter(Boolean).join('\n');

  const subject = `mailto:${address}?subject=${encodeURIComponent('Party order | Planet Beverage')}`;
  const full = `${subject}&body=${encodeURIComponent(message.replaceAll('\n', '\r\n'))}`;
  // Some mail apps cut long links off, so a long list is copied instead.
  email.dataset.long = full.length > 1950 ? 'yes' : '';
  email.href = email.dataset.long ? subject : full;
}

// The older way to copy. A browser inside another app may lack the newer way, or refuse it.
// If this fails too, the list stays on the page, selected, to be copied by hand.
function oldCopy() {
  const before = document.activeElement;
  preview.value = message;
  preview.hidden = false;
  preview.select();
  preview.setSelectionRange(0, message.length);   // iPhones select only this way
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  preview.hidden = copied;
  if (copied) before?.focus();
  return copied;
}

// Start the copy inside the tap itself: iPhones refuse the clipboard and new tabs after a wait.
function copy(done, failed) {
  const current = ++revision;
  const say = copied => {
    status.textContent = copied ? done : failed;
    preview.hidden = copied;
    (copied ? status : preview).scrollIntoView({ block: 'nearest' });
  };
  // A refusal comes after the tap, when a link has already used it up. Browsers inside Android apps, the likely
  // ones to refuse, do not know "permissions", so there the older way goes first.
  if (!(navigator.clipboard && navigator.permissions) && oldCopy()) return say(true);
  if (!navigator.clipboard) return say(false);
  navigator.clipboard.writeText(message).then(() => current === revision && say(true), () => current === revision && say(oldCopy()));
}

form.addEventListener('input', render);
form.addEventListener('change', () => {
  render();
  // Screen readers hear the new list once a choice is made, not at every key.
  if (spoken.textContent !== summary) spoken.textContent = summary;
});
form.addEventListener('submit', event => event.preventDefault());
email.addEventListener('click', () => {
  if (email.dataset.long) copy('This list is long, so we copied it. Paste it into the email.', 'This list is long. Copy it below and paste it into the email.');
  else { revision++; status.textContent = ''; }   // no longer about Messenger
});
chat.addEventListener('click', () => copy('Copied. Paste it into Messenger and send it.', 'Copy the list below, then paste it into Messenger.'));
ticket.querySelector('[data-copy]').addEventListener('click', () => copy('Copied.', 'Select and copy the list below.'));

// Store pages can send people here with their store already chosen. That is only a starting value:
// answers the browser brings back (after Back, a reload, a reopened tab) win. Safari has put them
// in the form before this script runs, Chrome does it afterwards.
const wanted = new URLSearchParams(location.search).get('pickup');
const cameBack = performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward';
const untouched = [...form.elements].every(field => field.options
  ? field.selectedIndex === Math.max(0, [...field.options].findIndex(option => option.defaultSelected))
  : field.type === 'radio' ? field.checked === field.defaultChecked : field.value === field.defaultValue);
if (!cameBack && untouched && [...form.elements.pickup.options].some(option => option.value === wanted)) form.elements.pickup.value = wanted;

// Build the first list before showing the planner: a browser that cannot build it keeps the contact links.
render();
form.hidden = ticket.hidden = false;
document.querySelector('[data-fallback]')?.remove();
// After Back, browsers put the earlier answers in the form later, and without saying so.
window.addEventListener('pageshow', () => { if (answers() !== shown) render(); });
