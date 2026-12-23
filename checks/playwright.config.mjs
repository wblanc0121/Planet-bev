// Checks for the pages added beside the home page, and for the Cloudflare rules that apply to every page.
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT || 4199);
// BROWSER=webkit runs the same checks as an iPhone would: in WebKit, the engine of every iPhone browser,
// with a touch screen and a phone's way of laying pages out.
const webkit = process.env.BROWSER === 'webkit';

export default defineConfig({
  testDir: '.',
  outputDir: 'results/tests',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...(webkit ? devices['iPhone 13'] : {
      channel: 'chrome',
      launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
    }),
    baseURL: `http://127.0.0.1:${port}/`,
    viewport: { width: 390, height: 844 },
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,   // a renamed button fails in 10 seconds, not in 45
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: {
    command: 'node server.mjs',
    url: `http://127.0.0.1:${port}/`,
    env: { PORT: String(port) },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
