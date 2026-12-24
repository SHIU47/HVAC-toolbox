// 產生 js/icons.js：從本機 Phosphor 字型（vendor/phosphor，MIT）抽出程式實際用到的
// 圖示外框，轉成 SVG path 內嵌，取代 icon font。
//
// 為什麼不用外部 SVG 檔：file:// 下 <use href="外部.svg"> 會被瀏覽器擋，且雙擊
// index.html 不能 fetch，所以 path 直接寫進 classic script（window.Icons）。
// 只用 regular 字重：介面風格採 VS Code 式細線圖示，ph-bold / ph-fill 都畫成 regular。
//
// 用法：node tools/build_icons.js   （改了任何 ph-xxx 圖示名稱後重跑）
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(__dirname, '..');
const FONT = path.join(root, 'vendor/phosphor/regular/Phosphor.woff');
const CSS = path.join(root, 'vendor/phosphor/regular/style.css');
const OUT = path.join(root, 'js/icons.js');

// ── 1. 解 WOFF → 各 table ──
function readWoff(buf) {
  if (buf.toString('ascii', 0, 4) !== 'wOFF') throw new Error('不是 WOFF 檔');
  const n = buf.readUInt16BE(12);
  const tables = {};
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    const tag = buf.toString('ascii', o, o + 4);
    const off = buf.readUInt32BE(o + 4), comp = buf.readUInt32BE(o + 8), orig = buf.readUInt32BE(o + 12);
    const raw = buf.subarray(off, off + comp);
    tables[tag] = comp < orig ? zlib.inflateSync(raw) : raw;
  }
  return tables;
}

// ── 2. cmap：codepoint → glyph id（format 4 / 12）──
function parseCmap(t) {
  const n = t.readUInt16BE(2);
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const off = t.readUInt32BE(4 + i * 8 + 4);
    const fmt = t.readUInt16BE(off);
    if (fmt === 4) {
      const segX2 = t.readUInt16BE(off + 6);
      const ends = off + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = t.readUInt16BE(ends + s * 2), start = t.readUInt16BE(starts + s * 2);
        const delta = t.readInt16BE(deltas + s * 2), ro = t.readUInt16BE(ranges + s * 2);
        for (let c = start; c <= end && c !== 0xFFFF; c++) {
          let g;
          if (ro === 0) g = (c + delta) & 0xFFFF;
          else {
            const gi = ranges + s * 2 + ro + (c - start) * 2;
            g = t.readUInt16BE(gi); if (g) g = (g + delta) & 0xFFFF;
          }
          if (!map.has(c)) map.set(c, g);
        }
      }
    } else if (fmt === 12) {
      const groups = t.readUInt32BE(off + 12);
      for (let g = 0; g < groups; g++) {
        const o = off + 16 + g * 12;
        const sc = t.readUInt32BE(o), ec = t.readUInt32BE(o + 4), sg = t.readUInt32BE(o + 8);
        for (let c = sc; c <= ec; c++) if (!map.has(c)) map.set(c, sg + c - sc);
      }
    }
  }
  return map;
}

// ── 3. glyf：簡單字形 → 輪廓點 ──
function glyphContours(tables, gid) {
  const head = tables.head, loca = tables.loca, glyf = tables.glyf;
  const longLoca = head.readInt16BE(50) === 1;
  const at = i => longLoca ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2;
  const start = at(gid), end = at(gid + 1);
  if (end <= start) return [];
  const g = glyf.subarray(start, end);
  const nContours = g.readInt16BE(0);
  if (nContours < 0) throw new Error(`glyph ${gid} 是複合字形，未支援`);
  let p = 10;
  const endPts = [];
  for (let i = 0; i < nContours; i++) { endPts.push(g.readUInt16BE(p)); p += 2; }
  const nPts = endPts[nContours - 1] + 1;
  p += 2 + g.readUInt16BE(p); // 跳過指令
  const flags = [];
  while (flags.length < nPts) {
    const f = g[p++]; flags.push(f);
    if (f & 8) { let r = g[p++]; while (r--) flags.push(f); }
  }
  const xs = [], ys = [];
  let v = 0;
  for (const f of flags) {
    if (f & 2) { const d = g[p++]; v += (f & 16) ? d : -d; }
    else if (!(f & 16)) { v += g.readInt16BE(p); p += 2; }
    xs.push(v);
  }
  v = 0;
  for (const f of flags) {
    if (f & 4) { const d = g[p++]; v += (f & 32) ? d : -d; }
    else if (!(f & 32)) { v += g.readInt16BE(p); p += 2; }
    ys.push(v);
  }
  const contours = [];
  let s = 0;
  for (const e of endPts) {
    const pts = [];
    for (let i = s; i <= e; i++) pts.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) });
    contours.push(pts); s = e + 1;
  }
  return contours;
}

// TrueType 二次曲線輪廓 → SVG path（y 軸翻轉）
function contoursToPath(contours) {
  const f = n => Math.round(n * 10) / 10;
  let d = '';
  for (const pts of contours) {
    if (!pts.length) continue;
    // 找起點：第一個 on-curve；全是 off-curve 時取前兩點中點
    let startIdx = pts.findIndex(q => q.on);
    let first;
    if (startIdx < 0) { first = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2, on: true }; startIdx = 0; }
    else first = pts[startIdx];
    const seq = [];
    for (let i = 1; i <= pts.length; i++) seq.push(pts[(startIdx + i) % pts.length]);
    if (pts[startIdx] !== first) seq.unshift(pts[0]);
    d += `M${f(first.x)} ${f(-first.y)}`;
    let ctrl = null;
    for (const q of seq) {
      if (q.on) {
        d += ctrl ? `Q${f(ctrl.x)} ${f(-ctrl.y)} ${f(q.x)} ${f(-q.y)}` : `L${f(q.x)} ${f(-q.y)}`;
        ctrl = null;
      } else {
        if (ctrl) {
          const mx = (ctrl.x + q.x) / 2, my = (ctrl.y + q.y) / 2;
          d += `Q${f(ctrl.x)} ${f(-ctrl.y)} ${f(mx)} ${f(-my)}`;
        }
        ctrl = q;
      }
    }
    if (ctrl) d += `Q${f(ctrl.x)} ${f(-ctrl.y)} ${f(first.x)} ${f(-first.y)}`;
    d += 'Z';
  }
  return d;
}

// ── 4. 程式裡用到的圖示名稱 ──
function usedNames() {
  const files = ['index.html', ...fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js') && f !== 'icons.js').map(f => 'js/' + f)];
  const set = new Set();
  const skip = new Set(['bold', 'fill', 'light', 'thin', 'duotone']);
  for (const f of files) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of s.matchAll(/\bph-([a-z0-9]+(?:-[a-z0-9]+)*)/g)) if (!skip.has(m[1])) set.add(m[1]);
  }
  return [...set].sort();
}

const tables = readWoff(fs.readFileSync(FONT));
const upm = tables.head.readUInt16BE(18);
const asc = tables.hhea.readInt16BE(4), desc = tables.hhea.readInt16BE(6);
const cmap = parseCmap(tables.cmap);
const css = fs.readFileSync(CSS, 'utf8');
const cpOf = {};
for (const m of css.matchAll(/\.ph\.ph-([a-z0-9-]+):before\s*\{\s*content:\s*"\\([0-9a-f]+)"/g)) cpOf[m[1]] = parseInt(m[2], 16);

const names = usedNames();
const out = {};
const missing = [];
for (const n of names) {
  const cp = cpOf[n];
  if (cp == null || !cmap.has(cp)) { missing.push(n); continue; }
  out[n] = contoursToPath(glyphContours(tables, cmap.get(cp)));
}

const js = `// ── SVG 圖示（自動產生，請勿手改）─────────────────────────────────────
// 由 tools/build_icons.js 從 vendor/phosphor（Phosphor Icons 2.1.2，MIT）抽出，
// 只收程式用到的 ${Object.keys(out).length} 個圖示。改用新圖示名稱後重跑該工具。
//
// 用法：
//   Icons.svg('house')            → '<svg …>' 字串
//   <i class="ph ph-house"></i>   → 頁面上既有的寫法照用，載入後會自動換成內嵌 SVG
//                                   （ph-bold / ph-fill 一律畫成細線 regular）
const Icons = (() => {
  const VIEW = '0 ${-asc} ${upm} ${asc - desc}';
  const P = ${JSON.stringify(out)};

  function svg(name, cls = '') {
    const d = P[name];
    if (!d) return '';
    return \`<svg class="icon\${cls ? ' ' + cls : ''}" viewBox="\${VIEW}" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="\${d}"/></svg>\`;
  }

  // 把 <i class="ph ph-xxx"> 轉成內嵌 SVG：保留 <i> 本身（CSS 的 i 選擇器、font-size 照常生效）
  const FONT_CLASSES = ['ph', 'ph-bold', 'ph-fill'];
  function _nameOf(el) {
    for (const c of el.classList) {
      if (c.startsWith('ph-') && !FONT_CLASSES.includes(c)) return c.slice(3);
    }
    return null;
  }
  function upgrade(el) {
    const name = _nameOf(el);
    if (!name || el.dataset.icon === name) return;
    el.dataset.icon = name;
    el.classList.add('icon-host');
    el.innerHTML = svg(name);
  }
  function upgradeAll(root) {
    if (root.nodeType !== 1) return;
    if (root.matches && root.matches('i.ph, i.ph-bold, i.ph-fill')) upgrade(root);
    root.querySelectorAll && root.querySelectorAll('i.ph, i.ph-bold, i.ph-fill').forEach(upgrade);
  }
  function _start() {
    upgradeAll(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'attributes') upgradeAll(m.target);
        else m.addedNodes.forEach(upgradeAll);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _start);
  else _start();

  return { svg, upgradeAll, has: n => !!P[n] };
})();
`;
fs.writeFileSync(OUT, js);
console.log(`寫入 ${path.relative(root, OUT)}：${Object.keys(out).length} 個圖示，${(js.length / 1024).toFixed(0)} KB`);
if (missing.length) console.log('字型裡找不到（請改用其他名稱）：' + missing.join(', '));
