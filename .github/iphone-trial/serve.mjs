// Serves a copy of the site the way Cloudflare does: HTTP/2, brotli for text, one connection. And plays a slow line itself, because
// Chrome's own slow line shares itself among all downloads, whatever the server sends first.
//   node serve.mjs DIST PORT CERT_DIR      KBIT=1600 RTT=150 make it slow. ORDER=1 sends what the browser calls urgent first, otherwise all take turns.
import { createSecureServer } from 'node:http2';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { join, extname, normalize } from 'node:path';
const [dist, port, cert] = process.argv.slice(2), rate = Number(process.env.KBIT || 0) * 128 / 1000, rtt = Number(process.env.RTT || 0), order = !!process.env.ORDER, PART = 2920;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' }, kept = new Map();
const late = Object.fromEntries((process.env.LATE || '').split(',').filter(Boolean).map(one => { const [end, ms] = one.split(':'); return [`.${end}`, Number(ms)]; }));   // LATE=css:500,js:300 holds back every file of a kind
const line = []; let free = 0, awake = false;
function next() {
  if (!line.length) { awake = false; return; }
  awake = true; const now = performance.now(); if (now < free - 1) return setTimeout(next, free - now);
  // By urgency, then in turns for pictures, which the browser can show bit by bit, and one after the other for everything else.
  if (order) line.sort((a, b) => a.urgency - b.urgency || a.turn - b.turn);
  const one = line.shift(), part = one.body.subarray(one.sent, one.sent + PART); one.sent += part.length; free = Math.max(free, now) + part.length / rate;
  if (one.sent >= one.body.length) one.response.end(part); else { one.response.write(part); if (!order || one.steps) { one.turn = turns++; } line.push(one); }
  setImmediate(next);
}
let turns = 0;
function send(request, response, body) {
  if (!rate) return response.end(body);
  const wish = request.headers.priority || '', urgency = Number(/u=(\d)/.exec(wish)?.[1] ?? 3); line.push({ response, body, sent: 0, urgency, steps: /\bi\b/.test(wish), turn: turns++ }); if (!awake) next();
}
createSecureServer({ key: readFileSync(join(cert, 'key.pem')), cert: readFileSync(join(cert, 'cert.pem')), allowHTTP1: true }, (request, response) => {
  let path = normalize(decodeURIComponent(new URL(request.url, 'https://x').pathname)); if (path.endsWith('/')) path += 'index.html'; const file = join(dist, path);
  if (!existsSync(file) || !statSync(file).isFile()) { response.writeHead(404); return response.end(); }
  const type = types[extname(file)] || 'application/octet-stream', text = /text|javascript|json|svg|xml/.test(type); if (!kept.has(file)) { const raw = readFileSync(file); kept.set(file, text ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : raw); }
  const body = kept.get(file), answer = () => { response.writeHead(200, { 'content-type': type, 'content-length': body.length, ...(text ? { 'content-encoding': 'br' } : {}), 'cache-control': 'public, max-age=0, must-revalidate' }); send(request, response, body); };
  const wait = rtt + (late[extname(file)] || 0); if (wait) setTimeout(answer, wait); else answer();
}).listen(Number(port), '127.0.0.1');
