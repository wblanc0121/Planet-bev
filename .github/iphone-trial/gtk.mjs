// Drives the WebKit of Ubuntu (WebKitWebDriver and MiniBrowser) by hand, for quick looks on this machine.
import { spawn } from 'node:child_process';
export async function openWebKit({ width = 844, height = 390, port = 5990 } = {}) {
  const display = `:${90 + port % 10}`, screen = spawn('Xvfb', [display, '-screen', '0', `${Math.max(width, 500) + 40}x${Math.max(height, 500) + 160}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' }); await new Promise(done => setTimeout(done, 900));
  const driver = spawn('WebKitWebDriver', [`--port=${port}`], { stdio: 'ignore', env: { ...process.env, DISPLAY: display, WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', LIBGL_ALWAYS_SOFTWARE: '1', ...(process.env.FIRST ? { MESA_SHADER_CACHE_DISABLE: 'true' } : {}), GDK_BACKEND: 'x11', no_proxy: '*', NO_PROXY: '*' } }); await new Promise(done => setTimeout(done, 700));
  const call = async (method, path, body) => { const answer = await fetch(`http://127.0.0.1:${port}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), { value } = await answer.json(); if (value?.error) throw new Error(`${value.error}: ${value.message}`); return value; };
  const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: { acceptInsecureCerts: true, 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } }), s = `/session/${sessionId}`;
  const run = (script, ...args) => call('POST', `${s}/execute/async`, { script: `const done = arguments[arguments.length - 1], args = [...arguments].slice(0, -1); (async () => (${script})(...args))().then(done, error => done('ERROR ' + error.message))`, args });
  await call('POST', `${s}/timeouts`, { script: 60000, pageLoad: 60000 });
  // The window gets the size at which the page itself has the wanted one.
  await call('POST', `${s}/window/rect`, { width, height: height + 80 }); const [w, h] = await run('() => [innerWidth, innerHeight]'); await call('POST', `${s}/window/rect`, { width: width + (width - w), height: height + 80 + (height - h) });
  return { run, goto: url => call('POST', `${s}/url`, { url }), shot: () => call('GET', `${s}/screenshot`), close: async () => { await call('DELETE', s).catch(() => {}); driver.kill(); screen.kill(); } };
}
