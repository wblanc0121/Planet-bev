// The shop at night. The picture is finished without this file; here its lights follow the scroll.
import { calm, clamp, whenNear } from './voyage.js';

export function createFinale() {
  const section = document.querySelector('.arrival');
  const photo = section.querySelector('.arrival-shop img');
  let lights, ahead = false, asked = false, on = false, share = 1, view, arrive;
  const near = new Promise(done => { arrive = done; });

  // The program of the lights is made ready long before, their pictures when the section comes near.
  async function start() {
    if (asked || !ahead || !on) return;
    asked = true;
    try {
      const { startLights } = await import('./finale-lights.js');
      const begin = () => startLights(section, photo, () => calm(() => photo.getBoundingClientRect().top < innerHeight + 250), near);
      // The graphics chip can be taken away while the program waits for its pictures. Then it gets a second try.
      lights = await begin() || await near.then(begin);
      if (view) lights?.aim(share, view);
      lights?.run(on);
    } catch (error) {
      console.warn('The shop stays lit without its light show.', error);
    }
  }
  whenNear(section, () => {
    document.documentElement.classList.add('near-end');
    ahead = true;
    start();
  }, '3800px');
  whenNear(section, () => arrive(), '1600px');

  return {
    measure({ height }) {
      const box = photo.getBoundingClientRect();
      // The windows are two thirds down the picture.
      return { height, top: box.top, bottom: box.bottom, windows: box.top + box.height * .67, left: document.documentElement.scrollHeight - innerHeight - scrollY };
    },
    paint({ height, top, bottom, windows, left }) {
      // Everything is lit once the windows reach the middle of the screen, or just before the page ends.
      const lit = Math.max(height * .5, windows - left + height * .04);
      const dark = Math.max(lit + height * .25, height * .93);
      share = left < 2 ? 1 : clamp((dark - windows) / (dark - lit));
      view = { top, bottom, height };
      lights?.aim(share, view);
    },
    enable(next) {
      on = next;
      if (lights) lights.run(on);
      else start();
    },
  };
}
