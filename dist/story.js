// Scroll geometry stays in normal document flow. Only the artwork and copy move.
const clamp = n => Math.max(0, Math.min(1, n));
function ease(n) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
function set(el, key, value) {
  const v = value.toFixed(4);
  if (el.style.getPropertyValue(key) !== v) el.style.setProperty(key, v);
}

export function createStory() {
  const shelves = document.querySelector('.shelves');
  const shelfStage = shelves.querySelector('.shelf-stage');
  const picks = [...shelves.querySelectorAll('.feature-card')];
  const counter = shelves.querySelector('.edition span');
  const order = document.querySelector('.custom-order');
  const ticket = order.querySelector('.order-body');
  const visit = document.querySelector('.visit');
  const visitStage = visit.querySelector('.visit-stage');
  const locations = [...visit.querySelectorAll('.location-list li')];
  const footer = document.querySelector('.site-footer');
  const hero = document.querySelector('.hero');
  const header = document.querySelector('.site-header');
  const short = matchMedia('(max-height:609px), (max-width:720px) and (max-height:665px)');
  let showing = -1;
  let enabled = false;

  function showPick(index) {
    if (index === showing) return;
    showing = index;
    counter.textContent = index === 1 ? '02' : '01';
    picks.forEach((pick,i) => {
      const active = i === index || index === -1;
      pick.inert = !active;
      pick.toggleAttribute('data-current', active);
    });
  }

  function layout() {
    shelves.classList.toggle('sequence', enabled && !short.matches);
    if (!shelves.classList.contains('sequence')) showPick(-1);
  }
  short.addEventListener('change', layout);
  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) {
      // A tall stage can finish scrolling before it sticks on short screens.
      const offset = Math.min(header.offsetHeight, innerHeight - target.offsetHeight);
      target.style.setProperty('--hold', offset+'px');
    }
  });
  [shelfStage,visitStage].forEach(el=>observer.observe(el));

  function paint(on) {
    if (!on) return;
    const height = innerHeight;
    const nav = header.offsetHeight;
    const shelfBox = shelves.getBoundingClientRect();
    const orderBox = order.getBoundingClientRect();
    const visitBox = visit.getBoundingClientRect();
    const footerBox = footer.getBoundingClientRect();
    const ticketTop = ticket.getBoundingClientRect().top;
    const rows = locations.map(li=>li.getBoundingClientRect().top);
    const stacked = !shelves.classList.contains('sequence');
    const cards = stacked ? picks.map(el=>el.getBoundingClientRect().top) : [];
    const shelfRun = shelfBox.height - shelfStage.offsetHeight;
    const visitRun = visitBox.height - visitStage.offsetHeight;
    const pinnedProgress = (rect,run) => clamp((Math.min(nav,height-(rect.height-run))-rect.top)/Math.max(1,run));

    const enter = ease((height-shelfBox.top)/(height*.82));
    set(hero,'--leave',enter);
    set(shelves,'--enter',enter);
    if(stacked){
      picks.forEach((pick,i)=>set(pick,'--slide',ease((height-cards[i])/(height*.37))));
    }else{
      const p = pinnedProgress(shelfBox,shelfRun);
      set(shelves,'--track',p);
      set(shelves,'--wipe',ease((p-.31)/.38));
      set(shelves,'--out',ease((p-.53)/.16));
      set(shelves,'--in',ease((p-.32)/.13));
      showPick(p<.5?0:1);
    }
    set(shelves,'--leave',ease((height-orderBox.top)/height));
    set(order,'--enter',ease((height-orderBox.top)/(.78*height)));
    set(order,'--travel',clamp((height-orderBox.top)/(height+orderBox.height)));
    set(order,'--ticket',ease((height-ticketTop)/Math.min(.2*height,90)));

    const arrival = ease((height-visitBox.top)/(.88*height));
    const p = pinnedProgress(visitBox,visitRun);
    set(visit,'--enter',arrival);
    set(visit,'--route',p);
    set(visit,'--leave',ease((height-footerBox.top)/height));
    locations.forEach((li,i)=>{
      set(li,'--row',ease((height-rows[i])/(height*.28)));
      set(li,'--highlight',ease(1-Math.abs(2*p-i)));
    });
    const end = clamp((height-footerBox.top)/Math.min(height,footerBox.height));
    set(footer,'--rise',end);
  }
  return {
    paint,
    enable(on) {
      enabled = on;
      layout();
    }
  };
}
