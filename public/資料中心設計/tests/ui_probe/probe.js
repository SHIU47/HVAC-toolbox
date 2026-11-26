// UI 探針：用 Edge headless 開啟 index.html，執行一段情境腳本後輸出結果與截圖。
// 不模擬滑鼠、不截全螢幕；使用獨立暫存 profile（--user-data-dir），不會讀到正式設定。
// 透過 DevTools Protocol（CDP）以真實時間執行——不用 --virtual-time-budget，
// 因為虛擬時間模式下 IndexedDB 的回呼不會執行，自動儲存會看起來「卡住」。
//
// 用法：
//   node tests/ui_probe/probe.js <情境.js> [--png 輸出.png] [--size 1600,950] [--timeout 30000]
// 情境腳本在頁面載入後執行（可用 await）；把結果寫到 window.__probe，
// 中途可呼叫 __step('說明') 回報進度（逾時時會顯示停在哪一步）。
// 範例情境：tests/ui_probe/scenarios/*.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
if (!args[0]) { console.error('用法：node tests/ui_probe/probe.js <情境.js> [--png out.png]'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(__dirname, '..', '..');
const scenario = fs.readFileSync(path.resolve(args[0]), 'utf8');
const png = opt('--png', null);
const [W, H] = opt('--size', '1600,950').split(',').map(Number);
const timeout = +opt('--timeout', '30000');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-probe-'));
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const baseHref = 'file:///' + root.replace(/\\/g, '/') + '/';
html = html.replace('<head>', `<head><base href="${baseHref}">`);
html = html.replace('</body>', `<script>
window.__done = false; window.__progress = '';
window.__step = t => { window.__progress = t; };
window.addEventListener('error', e => { (window.__errors = window.__errors || []).push(String(e.message)); });
window.addEventListener('unhandledrejection', e => { (window.__errors = window.__errors || []).push('rejection: ' + (e.reason && e.reason.message || e.reason)); });
window.addEventListener('load', () => setTimeout(async () => {
  try {
${scenario}
  } catch (e) { window.__probe = 'SCENARIO ERROR: ' + (e && e.stack || e); }
  window.__done = true;
}, 200));
</script></body>`);
const page = path.join(tmp, 'probe.html');
fs.writeFileSync(page, html);

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .find(p => fs.existsSync(p));
if (!edge) { console.error('找不到 Edge'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(edge, ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(tmp, 'profile')}`,
  `--window-size=${W},${H}`, '--allow-file-access-from-files', `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function main() {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* 等 Edge 起來 */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('連不上 Edge DevTools');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: 'file:///' + page.replace(/\\/g, '/') });
  const t0 = Date.now();
  let done = false;
  while (Date.now() - t0 < timeout) {
    await sleep(300);
    if (await evalJs('window.__done === true')) { done = true; break; }
  }
  if (!done) console.log('(情境逾時) 最後步驟：' + await evalJs('window.__progress'));
  const out = await evalJs('JSON.stringify({ result: window.__probe, errors: window.__errors || [] }, null, 2)');
  console.log(out);
  if (png) {
    await sleep(300);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.resolve(png), Buffer.from(shot.result.data, 'base64'));
    console.log('截圖：' + path.resolve(png));
  }
  ws.close();
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  proc.kill();
  setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* Edge 可能還鎖著檔案 */ } }, 1000);
});
