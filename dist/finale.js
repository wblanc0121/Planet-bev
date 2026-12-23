// The shop at night. The picture is finished without this file; here its lights follow the scroll.
import { clamp, whenNear } from './voyage.js';

export function createFinale() {
  const section = document.querySelector('.arrival');
  const photo = section.querySelector('.arrival-shop img');
  let lights, near = false, asked = false, on = false, share = 1;

  async function start() {
    if (asked || !near || !on) return;
    asked = true;
    try {
      const { startLights } = await import('./finale-lights.js');
      lights = await startLights(section, photo);
      lights?.aim(share);
      lights?.run(on);
    } catch (error) {
      console.warn('The shop stays lit without its light show.', error);
    }
  }
  whenNear(section, () => { near = true; start(); }, '1600px');

  return {
    measure({ height }) {
      const box = photo.getBoundingClientRect();
      // The windows are two thirds down the picture.
      return { height, windows: box.top + box.height * .67, left: document.documentElement.scrollHeight - innerHeight - scrollY };
    },
    paint({ height, windows, left }) {
      // Everything is lit once the windows reach the middle of the screen, or just before the page ends.
      const lit = Math.max(height * .5, windows - left + height * .04);
      const dark = Math.max(lit + height * .25, height * .93);
      share = left < 2 ? 1 : clamp((dark - windows) / (dark - lit));
      lights?.aim(share);
    },
    enable(next) {
      on = next;
      if (lights) lights.run(on);
      else start();
    },
  };
}
