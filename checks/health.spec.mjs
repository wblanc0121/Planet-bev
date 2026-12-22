// The live check (.github/health.py) has to notice when customers get something else, and say so.
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { site, webkit } from './shared.mjs';

test.skip(webkit, 'no browser is involved, so the Chrome run covers it');

const here = import.meta.dirname;
const health = (folder, address) => new Promise(done => execFile('python3', [path.join(here, '../.github/health.py'), '--site', address, '--ref', 'HEAD'],
  { cwd: folder, env: { ...process.env, NO_PROXY: '127.0.0.1' } }, (error, words) => done({ code: error?.code ?? 0, words })));
const listen = server => new Promise(done => server.listen(0, '127.0.0.1', () => done(server.address().port)));

test('the live check passes the tested site and reports anything else', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'live-check-'));
  const served = path.join(folder, 'served');
  const free = http.createServer();
  const port = await listen(free);
  await new Promise(done => free.close(done));
  fs.cpSync(site, path.join(folder, 'dist'), { recursive: true });
  fs.cpSync(site, served, { recursive: true });
  // Names that need care: a space, an accent, and a short link to a site's bare address.
  for (const copy of [path.join(folder, 'dist'), served]) {
    fs.writeFileSync(path.join(copy, 'assets', 'new sign é.txt'), 'hello');
    fs.appendFileSync(path.join(copy, '_redirects'), '/elsewhere https://example.com 302\n');
  }
  for (const command of ['init -q', 'add dist', '-c user.name=check -c user.email=check@example.invalid commit -qm tested']) execFileSync('git', command.split(' '), { cwd: folder });
  const server = spawn(process.execPath, [path.join(here, 'server.mjs')], { env: { ...process.env, SITE_DIR: served, PORT: String(port) }, stdio: 'ignore' });
  const address = `http://127.0.0.1:${port}`;
  try {
    await expect(async () => { expect((await fetch(address)).status).toBe(200); }).toPass({ timeout: 10_000 });
    const files = fs.readdirSync(served, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile() && !entry.name.startsWith('_')).length;
    const good = await health(folder, address);
    expect(good.words).toContain(`All ${files} files`);
    expect(good.code).toBe(0);

    const change = (name, edit) => fs.writeFileSync(path.join(served, name), edit(fs.readFileSync(path.join(served, name), 'utf8')));
    change('robots.txt', text => `${text}# changed\n`);
    change('_headers', text => text.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"));
    change('_redirects', text => text.replace('/stores/hiller-road/', '/stores/nowhere/').replace(/^\/4289.*$/m, ''));
    fs.rmSync(path.join(served, '404.html'));
    const bad = await health(folder, address);
    expect(bad.code).toBe(1);
    for (const problem of ['/robots.txt is not the tested', 'content-security-policy header', 'short link /hiller', 'short link /4289', 'missing page answers 200']) expect(bad.words).toContain(problem);
    expect(bad.words).not.toContain('/4290');
  } finally {
    server.kill();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('the live check says so when a download is cut off', async () => {
  const cut = http.createServer((request, response) => { response.writeHead(200, { 'content-length': 1000 }); response.write('half'); setTimeout(() => response.destroy(), 50); });
  const port = await listen(cut);
  const { code, words } = await health(path.join(here, '..'), `http://127.0.0.1:${port}`);
  cut.close();
  expect(words).toContain('could not be checked');
  expect(code).toBe(2);
});
