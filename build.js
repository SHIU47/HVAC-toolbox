/**
 * HVAC Pro — 自動化混淆建置腳本
 * 執行方式：node build.js
 * 效果：將 public/ 的 HTML 內嵌腳本與自寫 .js 檔混淆後輸出到 dist/，並排除內部文件
 * 測試用：node build.js <輸出目錄>
 */

const fs   = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const JavaScriptObfuscator = require('javascript-obfuscator');

const SRC_DIR  = path.join(__dirname, 'public');
const DIST_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'dist');

// 不可對外公開的內部檔案（計畫書、測試、建置工具、原始備份）
const EXCLUDE_DIRS = ['ZIP檔', '舊版備份檔案', '舊備份檔案', '資料中心研究清單 (Research Targets)',
  'tools', 'tests', 'docs', 'archive', '_archive', '_original', 'node_modules'];
const EXCLUDE_FILES = /(\.(md|map|bat|epw)|^\..*|^build.*\.js|^server\.js|^electron-main\.js|^sea-config\.json|^package(-lock)?\.json|^robot\.txt|^_unmapped\.json|使用說明\.txt)$/i;

// 第三方函式庫與大型資料表：直接複製，不混淆
const COPY_ONLY_JS = /(^|\/)vendor\/|\.min\.js$|(^|\/)(weather_builtin|weather_data|device_catalog_builtin)\.js$/;

function isExcluded(rel) {
  const parts = rel.split(path.sep);
  const name = parts.pop();
  return EXCLUDE_DIRS.includes(name) || EXCLUDE_FILES.test(name) || parts.some(p => EXCLUDE_DIRS.includes(p));
}

// 混淆強度設定（安全穩定且效能優化版本，確保 3D/2D 渲染流暢，且不導致 iframe 沙盒崩潰）
const OBFUSCATOR_OPTIONS = {
  compact: true,
  controlFlowFlattening: false,       // 關閉控制流平坦化，避免 3D 與 60fps 畫布動畫卡死
  controlFlowFlatteningThreshold: 0,
  deadCodeInjection: false,
  deadCodeInjectionThreshold: 0,
  debugProtection: false,             // 關閉 debugger 陷阱，避免 iframe 沙盒崩潰
  debugProtectionInterval: 0,
  disableConsoleOutput: false,        // 不關閉 console，以維護跨 frame 事件通訊
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: false,        // 關閉數字轉表達式，確保極速數值與座標運算
  renameGlobals: false,               // 不改全域名稱，確保 API/DOM 交互正常
  selfDefending: false,               // 關閉自我防禦，避免 iframe 格式化檢測崩潰
  simplify: true,
  splitStrings: false,                // 不拆分字串，維持 DOM 操作與 CSS 性能
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayEncoding: [],            // 關閉 Base64/RC4 編碼以獲得最穩定的相容性與載入速度
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 2,
  stringArrayWrappersType: 'variable',
  stringArrayThreshold: 0.75,
  transformObjectKeys: false,         // 不轉換物件 key，確保物件成員正確調用
  unicodeEscapeSequence: false,
};

// 輕量版：只改名、去註解、壓成一行，不搬字串，避免拖慢 3D 動畫與逐時模擬的迴圈
const LIGHT_OPTIONS = { ...OBFUSCATOR_OPTIONS, stringArray: false };
const HOT_CODE = /\bTHREE\b|requestAnimationFrame|getContext\(|8760/;

// 網域鎖：程式碼被搬到其他網站時不會執行。換自訂網域時記得加進來
const ALLOWED_DOMAINS = ['hvac-pro-shiu.web.app', 'hvac-pro-shiu.firebaseapp.com', 'localhost', '127.0.0.1'];
// 這些工具會把自己匯出成離線 HTML，上鎖會讓使用者存下來的檔案打不開
const NO_DOMAIN_LOCK = /^(cleanroom-master[\\/]|冰水管路計算\.html$)/;

let fileSeq = 0;
function obfuscateJS(code, rel, { forceLight = false, isModule = false } = {}) {
  const base = forceLight || HOT_CODE.test(code) ? LIGHT_OPTIONS : OBFUSCATOR_OPTIONS;
  return JavaScriptObfuscator.obfuscate(code, {
    ...base,
    domainLock: NO_DOMAIN_LOCK.test(rel) ? [] : ALLOWED_DOMAINS,
    sourceType: isModule ? 'module' : 'script',
    identifiersPrefix: 'h' + (fileSeq++).toString(36), // 同頁多個腳本共用全域，前綴避免撞名
  }).getObfuscatedCode();
}

// JSX 先編譯好，瀏覽器就不必下載 Babel，也不會收到原始碼
function compileJSX(code) {
  const js = esbuild.transformSync(code, { loader: 'jsx', jsx: 'transform', target: 'es2019', charset: 'utf8' }).code;
  return `document.addEventListener('DOMContentLoaded', function () {\n${js}\n});`;
}

// 不應混淆的 script type（資料，不是程式）
const SKIP_TYPES = ['application/json', 'application/ld+json', 'importmap'];

// 短的框架設定腳本 → 跳過；超過長度代表含有自己的邏輯，仍要混淆
const CONFIG_PATTERNS = ['tailwind.config', 'window.MathJax'];
const CONFIG_MAX_LENGTH = 6000;

function shouldSkipScript(scriptContent, scriptTag) {
  // 1. 跳過有特殊 type 的腳本
  for (const t of SKIP_TYPES) {
    if (scriptTag.includes(`type="${t}"`) || scriptTag.includes(`type='${t}'`)) return true;
  }
  // 2. 跳過太短的腳本（行內設定）
  if (scriptContent.trim().length < 120) return true;
  // 3. 跳過框架設定
  return scriptContent.length < CONFIG_MAX_LENGTH && CONFIG_PATTERNS.some(p => scriptContent.includes(p));
}

// 壓縮 CSS：移除註解、多餘空白、換行
function minifyCSS(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')     // 移除 /* 多行註解 */（CSS 標準唯一的註解形式）
    // 注意：不移除 // 因為 CSS URL 如 https:// 也含有 //
    .replace(/\s*\{\s*/g, '{')            // { 前後空白
    .replace(/\s*\}\s*/g, '}')            // } 前後空白
    .replace(/\s*:\s*/g, ':')             // : 前後空白（屬性冒號）
    .replace(/\s*;\s*/g, ';')             // ; 前後空白
    .replace(/\s*,\s*/g, ',')             // , 前後空白
    .replace(/;\s*}/g, '}')              // 移除最後一個分號
    .replace(/\n+/g, ' ')                // 換行合併
    .replace(/  +/g, ' ')               // 多餘空格
    .trim();
}

// 注入到每個 HTML <head> 的防護腳本
const ANTI_DEVTOOLS_SCRIPT = `<script>
(function(){
  // 禁用右鍵選單
  document.addEventListener('contextmenu',function(e){e.preventDefault();});
  // 禁用 F12、Ctrl+Shift+I/J/C/K、Ctrl+U、Ctrl+S
  document.addEventListener('keydown',function(e){
    if(
      e.key==='F12'||
      (e.ctrlKey&&e.shiftKey&&['i','I','j','J','c','C','k','K'].includes(e.key))||
      (e.ctrlKey&&['u','U','s','S'].includes(e.key))
    ){e.preventDefault();e.stopPropagation();return false;}
  });
})();
<\/script>`;

// 不需登入的頁面：404，以及首頁嵌入的 3D 展廳（首頁本身自行引用閘門）
const PUBLIC_PAGES = ['404.html', 'hvac_digital_twin_3d_animation_workbench (3).html'];

const failures = [];

function obfuscateHTML(htmlContent, filename) {
  let modifiedHTML = htmlContent;
  let count = 0;

  // 0. 注入防 DevTools 與登入閘門腳本到 <head> 最前面
  const gate = htmlContent.includes('auth-gate.js') || PUBLIC_PAGES.includes(filename) ? '' : '\n<script src="/auth-gate.js"></script>';
  modifiedHTML = modifiedHTML.replace(/(<head[^>]*>)/i, (m) => m + '\n' + ANTI_DEVTOOLS_SCRIPT + gate);

  // 1. 移除 HTML 註解（保留 IE conditional comments）
  modifiedHTML = modifiedHTML.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');

  // 2. 壓縮 <style>...</style> 區塊
  modifiedHTML = modifiedHTML.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (full, open, css, close) => {
    return open + minifyCSS(css) + close;
  });

  // 3. 混淆 <script>...</script> 區塊（排除有 src 屬性的外部腳本）
  const scriptRegex = /(<script(?![^>]*\bsrc\b)([^>]*)>)([\s\S]*?)(<\/script>)/gi;

  modifiedHTML = modifiedHTML.replace(scriptRegex, (fullMatch, openTag, attrs, scriptContent, closeTag) => {
    if (shouldSkipScript(scriptContent, openTag)) {
      return fullMatch; // 保留原本
    }
    try {
      const isJSX = /text\/(babel|jsx)/.test(attrs);
      const isModule = /type=["']module["']/.test(attrs);
      const code = isJSX ? compileJSX(scriptContent) : scriptContent;
      // 避免字串裡的 </script> 提前結束區塊
      const obfuscated = obfuscateJS(code, filename, { isModule }).replace(/<\/script/gi, '<\\/script');
      count++;
      return (isJSX ? '<script>' : openTag) + '\n' + obfuscated + '\n' + closeTag;
    } catch (e) {
      failures.push(`${filename}: ${e.message.substring(0, 120)}`);
      return fullMatch;
    }
  });

  // 4. JSX 已編譯，移除瀏覽器端 Babel
  if (!/type=["']text\/(babel|jsx)/.test(modifiedHTML)) {
    modifiedHTML = modifiedHTML.replace(/<script[^>]*\bsrc="[^"]*babel[^"]*"[^>]*><\/script>/gi, '');
  }

  return { html: modifiedHTML, count };
}

function copyFileSync(src, dest) {
  const destDir = path.dirname(dest);
  if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
  if (fs.existsSync(dest)) { try { fs.unlinkSync(dest); } catch (_) {} }
  fs.copyFileSync(src, dest);
}

function cleanDistDir() {
  if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
    return;
  }
  function cleanOrphans(dir, relDir = '') {
    for (const entry of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, entry);
      const relPath = path.join(relDir, entry);
      const srcPath = path.join(SRC_DIR, relPath);
      if (!fs.existsSync(srcPath) || isExcluded(relPath)) {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            fs.rmSync(fullPath, { recursive: true, force: true });
            console.log(`  🗑 移除過期目錄：${relPath}`);
          } else {
            fs.unlinkSync(fullPath);
            console.log(`  🗑 移除過期孤兒檔案：${relPath}`);
          }
        } catch (e) {
          console.warn(`  ⚠ 無法刪除孤兒項目 ${relPath}: ${e.message}`);
        }
      } else if (fs.statSync(fullPath).isDirectory()) {
        cleanOrphans(fullPath, relPath);
      }
    }
  }
  cleanOrphans(DIST_DIR);
}

function buildAll() {
  console.log('🔐 HVAC Pro — JavaScript 混淆建置開始\n');

  // 建置前清理 dist 目錄，避免殘留歷史刪除的孤兒檔案
  cleanDistDir();

  // 複製 public/ 全部內容到 dist/
  const allFiles = getAllFiles(SRC_DIR);
  let htmlCount = 0, jsCount = 0, otherCount = 0;

  for (const file of allFiles) {
    const rel  = path.relative(SRC_DIR, file);
    const dest = path.join(DIST_DIR, rel);

    if (path.extname(file).toLowerCase() === '.html') {
      const raw = fs.readFileSync(file, 'utf8');
      const { html, count } = obfuscateHTML(raw, rel);
      const destDir = path.dirname(dest);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      if (fs.existsSync(dest)) { try { fs.unlinkSync(dest); } catch (_) {} }
      fs.writeFileSync(dest, html, 'utf8');
      console.log(`  ✅ ${rel} — ${count} 個腳本區塊已混淆`);
      htmlCount++;
    } else if (path.extname(file).toLowerCase() === '.js' && !COPY_ONLY_JS.test(rel.split(path.sep).join('/'))) {
      const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      let out = raw;
      try {
        out = obfuscateJS(raw, rel, { forceLight: /i18n/.test(rel) });
        jsCount++;
      } catch (e) {
        failures.push(`${rel}: ${e.message.substring(0, 120)}`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, out, 'utf8');
    } else {
      copyFileSync(file, dest);
      otherCount++;
    }
  }

  console.log(`\n✅ 完成！共處理 ${htmlCount} 個 HTML、混淆 ${jsCount} 個 JS，複製 ${otherCount} 個其他檔案`);
  console.log(`📁 輸出目錄：${DIST_DIR}`);
  if (failures.length) {
    console.error('\n❌ 以下檔案混淆失敗，輸出的是原始碼，請勿部署：');
    failures.forEach(f => console.error('   ' + f));
    process.exitCode = 1;
  }
  console.log('\n📋 下一步：');
  console.log('   1. 確認 firebase.json 的 hosting.public 改成 "dist"');
  console.log('   2. 執行：firebase deploy --only hosting --project hvac-pro-shiu');
}

function getAllFiles(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (isExcluded(path.relative(SRC_DIR, full))) continue;
    if (fs.statSync(full).isDirectory()) {
      results = results.concat(getAllFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

buildAll();
