// A small stand-in for Cloudflare Pages, so the checks see what visitors get:
// _headers, _redirects, clean URLs and 404.html. The plain Python server ignores all four.
// Only the parts of Cloudflare's rules that this site uses are copied.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const site = path.resolve(process.env.SITE_DIR || '../dist');
const port = Number(process.env.PORT || 4199);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

const read = name => {
  try { return fs.readFileSync(path.join(site, name), 'utf8'); } catch { return ''; }
};
const lines = text => text.split('\n').map(line => line.replace(/\r$/, '')).filter(line => line.trim() && !line.trim().startsWith('#'));
const escape = text => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
const matcher = pattern => new RegExp(`^${escape(pattern).replace(/\*/g, '.*').replace(/:[a-z]\w*/gi, '[^/]+')}$`);

export function headerRules(text) {
  const rules = [];
  for (const line of lines(text)) {
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), set: [], remove: [] });
      continue;
    }
    const rule = rules.at(-1);
    const entry = line.trim();
    if (!rule) throw new Error(`_headers: a header comes before any path: ${entry}`);
    if (entry.startsWith('! ')) { rule.remove.push(entry.slice(2).trim().toLowerCase()); continue; }
    const colon = entry.indexOf(':');
    if (colon < 1) throw new Error(`_headers: not "Name: value": ${entry}`);
    rule.set.push([entry.slice(0, colon).trim().toLowerCase(), entry.slice(colon + 1).trim()]);
  }
  return rules;
}

export function redirectRules(text) {
  return lines(text).map(line => {
    const [from, to, status = '302'] = line.trim().split(/\s+/);
    if (!to || !/^(301|302|303|307|308)$/.test(status)) throw new Error(`_redirects: cannot read "${line}"`);
    return { from, to, status: Number(status) };
  });
}

function headersFor(pathname) {
  const headers = {};
  for (const rule of headerRules(read('_headers'))) {
    if (!matcher(rule.pattern).test(pathname)) continue;
    for (const name of rule.remove) delete headers[name];
    for (const [name, value] of rule.set) headers[name] = name in headers ? `${headers[name]}, ${value}` : value;
  }
  return headers;
}

const isFile = name => fs.statSync(path.join(site, name), { throwIfNoEntry: false })?.isFile() ?? false;

// Returns {file, status} or {redirect, status}.
function find(pathname) {
  const redirect = redirectRules(read('_redirects')).find(rule => matcher(rule.from).test(pathname));
  if (redirect) return { redirect: redirect.to, status: redirect.status };
  if (/^\/_(headers|redirects)$/.test(pathname)) return missing(pathname);
  if (pathname.endsWith('.html') && isFile(pathname)) {
    return { redirect: pathname.replace(/(index)?\.html$/, ''), status: 308 };
  }
  if (pathname.endsWith('/')) return isFile(`${pathname}index.html`) ? { file: `${pathname}index.html`, status: 200 } : missing(pathname);
  if (isFile(pathname)) return { file: pathname, status: 200 };
  if (isFile(`${pathname}.html`)) return { file: `${pathname}.html`, status: 200 };
  if (isFile(`${pathname}/index.html`)) return { redirect: `${pathname}/`, status: 308 };
  return missing(pathname);
}

// Cloudflare uses the nearest 404.html. A site without one is treated as a single-page app.
function missing(pathname) {
  for (let folder = path.posix.dirname(pathname); ; folder = path.posix.dirname(folder)) {
    const page = path.posix.join(folder, '404.html');
    if (isFile(page)) return { file: page, status: 404 };
    if (folder === '/') return { file: '/index.html', status: 200 };
  }
}

export function start() {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let pathname;
    try { pathname = path.posix.normalize(decodeURIComponent(url.pathname)); } catch { pathname = '/'; }
    const found = find(pathname);
    if (found.redirect) {
      // Facebook and others add ?tracking=words to links. Cloudflare keeps them, in front of the #place.
      const to = new URL(found.redirect, url);
      response.writeHead(found.status, { ...headersFor(pathname), location: `${to.origin === url.origin ? '' : to.origin}${to.pathname}${to.search || url.search}${to.hash}` });
      response.end();
      return;
    }
    response.writeHead(found.status, {
      'content-type': types[path.extname(found.file)] || 'application/octet-stream',
      'cache-control': 'no-store',
      ...headersFor(pathname),
    });
    fs.createReadStream(path.join(site, found.file)).pipe(response);
  }).listen(port, '127.0.0.1');
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) start();
