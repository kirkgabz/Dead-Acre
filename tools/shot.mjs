// Headless Chrome via the DevTools protocol: load a page, run steps, screenshot, report console errors.
// node tools/shot.mjs <url> <out.png> [--w 1600] [--h 900] [--wait 1500] [--eval "js"]... [--shot2 out2.png --eval ...]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = process.argv.slice(2);
const url = args[0];
const steps = []; let w = 1600, h = 900, wait = 1500, mobile = false;
steps.push({ shot: args[1] });
for (let i = 2; i < args.length; i++) {
  const a = args[i];
  if (a === '--w') w = +args[++i]; else if (a === '--h') h = +args[++i]; else if (a === '--wait') steps.at(-1).wait = +args[++i];
  else if (a === '--eval') (steps.at(-1).evals ||= []).push(args[++i]);
  else if (a === '--then') steps.push({ shot: args[++i] });
  else if (a === '--touch') mobile = true;
}
const port = 9300 + Math.floor(Math.random() * 500);
const prof = mkdtempSync(join(tmpdir(), 'da-chrome-'));
const ch = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, `--window-size=${w},${h}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver;
for (let i = 0; i < 50; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (ver.length) break; } catch {} await sleep(150); }
const page = ver.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = []; const logs = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  if (d.method === 'Runtime.consoleAPICalled') { const t = d.params.args.map((a) => a.value ?? a.description).join(' '); if (d.params.type === 'error' || d.params.type === 'warning') errors.push(d.params.type.toUpperCase() + ' ' + t); else logs.push(t); }
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push('LOG ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url });
await sleep(steps[0].wait ?? wait);
for (const s of steps) {
  if (s !== steps[0]) await sleep(s.wait ?? 400);
  for (const e of s.evals || []) {
    const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) errors.push('EVAL ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    else if (r.result?.result?.value !== undefined) logs.push('=> ' + JSON.stringify(r.result.result.value).slice(0, 2000));
    await sleep(120);
  }
  if (s.evals?.length) await sleep(250);
  if (s.shot && s.shot !== '-') { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(s.shot, Buffer.from(r.result.data, 'base64')); }
}
console.log(logs.join('\n'));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
ws.close(); ch.kill();
process.exit(0);
