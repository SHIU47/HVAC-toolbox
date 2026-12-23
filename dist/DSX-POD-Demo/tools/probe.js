// 畫面驗證：Edge headless 開啟頁面，（可選）執行一段 JS，截圖並列出 console 錯誤
// 用法：node tools/probe.js <html 檔> <輸出 png> [額外 JS，例：DSXViewer.setExplode(1)]
// 會用獨立暫存 profile（--user-data-dir），不影響正式瀏覽器設定。
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const [, , htmlArg, outArg, extraJs] = process.argv;
if (!htmlArg || !outArg) { console.log('usage: node tools/probe.js <html> <out.png> [js]'); process.exit(1); }
const [htmlPath, query] = htmlArg.split('?');   // 可帶查詢字串，例：tools/pod_sheet.html?focus=0
const html = path.resolve(htmlPath), out = path.resolve(outArg);
fs.mkdirSync(path.dirname(out), { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dsx-probe-'));
const port = 9300 + Math.floor(Math.random() * 500);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--window-size=1600,760', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); target = list.find(t => t.type === 'page'); } catch { }
    if (!target) await sleep(200);
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result || m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.type + ' ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.navigate', { url: 'file:///' + html.replace(/\\/g, '/') + (query ? '?' + query : '') });
  await sleep(4000);
  if (extraJs) { await send('Runtime.evaluate', { expression: extraJs }); await sleep(2500); }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(errors.length ? errors.join('\n') : 'no console errors');
  ws.close(); edge.kill();
  await sleep(500); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
})();
