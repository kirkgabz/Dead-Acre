// Renders tools/icon.html in headless Chrome and writes the PNG app icons into icons/.
// Start the dev server first (node tools/serve.mjs 5173), then: node tools/icons.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const port = 9800 + Math.floor(Math.random() * 100);
const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'da-ic-'))}`, `http://localhost:${process.env.PORT || 5173}/tools/icon.html`], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let list = [];
for (let i = 0; i < 60 && !list.length; i++) { try { list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page'); } catch {} await sleep(150); }
await sleep(800);
const ws = new WebSocket(list[0].webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result.result.value); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'makeIcons()' } })); });
for (const [name, url] of Object.entries(JSON.parse(res))) {
  const out = name === 'preview.png' ? join(tmpdir(), 'da-icon-preview.png') : join(root, 'icons', name);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); console.log('wrote', out);
}
ws.close(); ch.kill();
