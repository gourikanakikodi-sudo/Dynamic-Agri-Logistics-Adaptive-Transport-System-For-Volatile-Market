'use strict';
const { spawn } = require('child_process');
const http      = require('http');
const path      = require('path');
const ROOT = path.resolve(__dirname, '..');

const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT, env: { ...process.env, NODE_ENV: 'test' }, stdio: 'inherit',
});
server.on('error', (e) => { console.error('[launcher]', e.message); process.exit(1); });

function poll(res, rej, elapsed = 0) {
  http.get('http://localhost:5000/health', (r) => {
    if (r.statusCode === 200) res(); else retry(res, rej, elapsed);
    r.resume();
  }).on('error', () => retry(res, rej, elapsed));
}
function retry(res, rej, elapsed) {
  if (elapsed + 300 >= 15000) rej(new Error('Server not ready'));
  else setTimeout(() => poll(res, rej, elapsed + 300), 300);
}

new Promise((res, rej) => setTimeout(() => poll(res, rej), 300))
  .then(() => {
    console.log('[launcher] Server ready — running test-invoice-analytics.js\n');
    const t = spawn(process.execPath, [path.join(__dirname, 'test-invoice-analytics.js')], {
      cwd: ROOT, env: { ...process.env, NODE_ENV: 'test' }, stdio: 'inherit',
    });
    t.on('exit', (code) => cleanup(code ?? 1));
    t.on('error', (e) => { console.error('[launcher]', e.message); cleanup(1); });
  })
  .catch((e) => { console.error('[launcher]', e.message); cleanup(1); });

let done = false;
function cleanup(code) {
  if (done) return; done = true;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill('SIGTERM');
  } catch (_) {}
  process.exit(code);
}
process.on('SIGINT', () => cleanup(130));
process.on('SIGTERM', () => cleanup(143));
