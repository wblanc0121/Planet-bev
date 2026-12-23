// The home page's own tests (tests/), in the engine every iPhone browser uses. Run it from tests/:
//   npx playwright test --config ../checks/iphone-home.config.mjs
import base from '../tests/playwright.config.mjs';

const { channel, launchOptions, ...use } = base.use;   // these two are Chrome's

export default { ...base, testDir: '../tests', outputDir: '../tests/results/iphone', use: { ...use, browserName: 'webkit' } };
