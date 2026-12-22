import path from 'node:path';
import { defineConfig } from '@playwright/test';

// SITE_DIR lets the same tests run against another copy of the site.
const site = path.resolve(process.env.SITE_DIR || '../dist');
const port = Number(process.env.PORT || 4173);

export default defineConfig({
  testDir: '.',
  outputDir: 'results/tests',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    channel: 'chrome',
    baseURL: `http://127.0.0.1:${port}/`,
    viewport: { width: 1280, height: 860 },
    screenshot: 'only-on-failure',
    // Motion is off unless a test asks for it, so the pages load fast and hold still.
    contextOptions: { reducedMotion: 'reduce' },
    // The animated liquid needs WebGL, and test machines have no graphics card.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `python3 -m http.server ${port} --bind 127.0.0.1 --directory "${site}"`,
    url: `http://127.0.0.1:${port}/`,
    stdout: 'ignore',
    stderr: 'ignore',
  },
});
