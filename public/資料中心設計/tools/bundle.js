// 產生自帶所有前端檔案的 standalone_server.js（給 Node SEA 單檔 exe 用）。
// 自動收集 index.html、style.css、js/、vendor/、assets/ 底下所有檔案，
// 以 base64 內嵌（字型等二進位檔才不會壞），不再手動維護清單。
// 完整流程：npm run build:sea（bundle → SEA blob → 注入 node.exe）
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const INCLUDE_FILES = ['index.html', 'style.css'];
const INCLUDE_DIRS = ['js', 'vendor', 'assets'];

function walk(dir, out) {
  for (const name of fs.readdirSync(path.join(root, dir))) {
    const rel = dir + '/' + name;
    if (fs.statSync(path.join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const files = [...INCLUDE_FILES, ...INCLUDE_DIRS.flatMap(d => walk(d, []))];
const virtualFiles = {};
let totalBytes = 0;
files.forEach(rel => {
  const buf = fs.readFileSync(path.join(root, rel));
  virtualFiles['/' + rel] = buf.toString('base64');
  totalBytes += buf.length;
});
console.log(`Bundled ${files.length} files (${(totalBytes / 1024 / 1024).toFixed(1)} MB)`);

const serverCode = `const http = require('http');
const path = require('path');
const { exec } = require('child_process');

const port = 8791;

const virtualFiles = ${JSON.stringify(virtualFiles)};

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';

  if (virtualFiles[p] !== undefined) {
    res.writeHead(200, { 'Content-Type': mime[path.extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(Buffer.from(virtualFiles[p], 'base64'));
  } else {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(port, () => {
  console.log("=================================================");
  console.log("  資料中心設計平台已啟動！");
  console.log("  啟動網址: http://localhost:" + port + "/index.html");
  console.log("  正在自動為您開啟瀏覽器...");
  console.log("  提示: 使用完畢後，關閉此黑框視窗即可退出。");
  console.log("=================================================");

  if (!process.env.NO_BROWSER) {
    exec('start http://localhost:' + port + '/index.html', (err) => {
      if (err) {
        console.log("無法自動開啟瀏覽器，請手動複製此網址貼至瀏覽器列: http://localhost:" + port + "/index.html");
      }
    });
  }
});
`;

fs.writeFileSync(path.join(root, 'standalone_server.js'), serverCode, 'utf8');
console.log('Successfully created self-contained standalone_server.js!');
