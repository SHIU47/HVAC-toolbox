// ═══════════════════════════════════════════════════════════════════
// 細部零件庫 + 幾何合併 (設備與管路配件共用)
// - 倒角方塊、車削件、蝸殼、折線管、六角螺栓、百葉、錶、標籤圖集
// - bake()：同材質合成單一網格；純色材質再合成一個 (顏色/金屬度/粗糙度存頂點屬性)
// 小零件不投影，避免拖慢陰影計算
// ═══════════════════════════════════════════════════════════════════
const PlantParts = (() => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2;
  const geos = {}, mats = {}, G = (k, f) => geos[k] || (geos[k] = f());
  const std = (k, color, metalness = 0.4, roughness = 0.5, extra = {}) => mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra }));
  const m = {
    bolt: () => std('bolt', 0xc2cad4, 0.85, 0.32), steel: () => std('steel', 0x59626e, 0.75, 0.42), dark: () => std('dark', 0x2b3646, 0.55, 0.45), black: () => std('black', 0x16191f, 0.15, 0.55),
    hole: () => std('hole', 0x05070a, 0, 1), alu: () => std('alu', 0xc9d0d8, 0.85, 0.32), copper: () => std('copper', 0xc0713a, 0.92, 0.28), brass: () => std('brass', 0xc09a4a, 0.85, 0.3),
    rubber: () => std('rubber', 0x101216, 0.05, 0.8), foam: () => std('foam', 0x1b1e24, 0, 0.92), red: () => std('red', 0xd02a2a, 0.25, 0.4), yellow: () => std('yellow', 0xf5b81c, 0.2, 0.45),
    orange: () => std('orange', 0xe2661a, 0.2, 0.42), green: () => std('green', 0x16904a, 0.25, 0.45), blue: () => std('blue', 0x1f56c4, 0.35, 0.4), cab: () => std('cab', 0xcfd4da, 0.25, 0.5),
    cast: () => std('cast', 0x55606f, 0.5, 0.52), conc: () => std('conc', 0x858c96, 0, 0.95), zinc: () => std('zinc', 0xaeb6c0, 0.6, 0.42), glass: () => std('glass', 0x2f6f86, 0.6, 0.08), tag: () => std('tag', 0xdfe5ec, 0.7, 0.35),
  };

  // ── 基本體 ─────────────────────────────────────────────
  function add(p, geo, mat, x = 0, y = 0, z = 0, sh = true) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = sh; o.receiveShadow = true; p.add(o); return o; }
  const turn = (o, axis) => { if (axis === 'x') o.rotation.z = -Math.PI / 2; if (axis === 'z') o.rotation.x = Math.PI / 2; return o; };   // 局部 +y → 指定軸
  const K = (...a) => a.map(v => (typeof v === 'number' ? +v.toFixed(4) : v)).join();
  const box = (p, w, h, d, mat, x, y, z, sh) => add(p, G('b' + K(w, h, d), () => new THREE.BoxGeometry(w, h, d)), mat, x, y, z, sh);
  // 倒角方塊
  function rboxG(w, h, d, b) {
    return G('r' + K(w, h, d, b), () => {
      const H = [w / 2, h / 2, d / 2], pos = [], nor = [], uv = [], idx = [], S = [-1, 1];
      const poly = (pts, n) => {
        const o = pos.length / 3, e = (i, j) => pts[i].map((v, a) => v - pts[j][a]), p = e(1, 0), q = e(2, 0), c = (p[1] * q[2] - p[2] * q[1]) * n[0] + (p[2] * q[0] - p[0] * q[2]) * n[1] + (p[0] * q[1] - p[1] * q[0]) * n[2];
        pts.forEach((t, i) => { pos.push(...t); nor.push(...n); uv.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0); });
        for (let i = 1; i < pts.length - 1; i++) c > 0 ? idx.push(o, o + i, o + i + 1) : idx.push(o, o + i + 1, o + i);
      };
      const pt = (a, x, u, y, v, z) => { const r = [0, 0, 0]; r[a] = x; r[u] = y; r[v] = z; return r; };
      for (let a = 0; a < 3; a++) {
        const u = (a + 1) % 3, v = (a + 2) % 3, A = H[a] - b, U = H[u] - b, W = H[v] - b;
        S.forEach(s => poly([[-U, -W], [U, -W], [U, W], [-U, W]].map(([y, z]) => pt(a, s * H[a], u, y, v, z)), pt(a, s, u, 0, v, 0)));
        S.forEach(y => S.forEach(z => poly([[-A, 0], [A, 0], [A, 1], [-A, 1]].map(([x, t]) => pt(a, x, u, y * (t ? U : H[u]), v, z * (t ? H[v] : W))), pt(a, 0, u, y * Math.SQRT1_2, v, z * Math.SQRT1_2))));
      }
      S.forEach(x => S.forEach(y => S.forEach(z => poly([[x * H[0], y * (H[1] - b), z * (H[2] - b)], [x * (H[0] - b), y * H[1], z * (H[2] - b)], [x * (H[0] - b), y * (H[1] - b), z * H[2]]], [x, y, z].map(v => v / Math.sqrt(3))))));
      return geom(pos, nor, uv, idx);
    });
  }
  function geom(pos, nor, uv, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; }
  const rbox = (p, w, h, d, mat, x, y, z, b = 0.008, sh) => add(p, rboxG(w, h, d, Math.min(b, w * 0.4, h * 0.4, d * 0.4)), mat, x, y, z, sh);
  // 車削件：pts = [[半徑, 高度]…]，由下往上走外側；轉角 > 37° 保留硬邊
  function latheG(pts, seg = 32) {
    return G('l' + seg + K(...pts.flat()), () => {
      const N = [], pos = [], nor = [], uv = [], idx = [], n = pts.length - 1;
      for (let i = 0; i < n; i++) { const a = pts[i + 1][0] - pts[i][0], b = pts[i + 1][1] - pts[i][1], l = Math.hypot(a, b) || 1; N.push([b / l, -a / l]); }
      const nm = (i, j) => { const a = N[i], b = N[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.8) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
      for (let i = 0; i < n; i++) {
        const o = pos.length / 3;
        [0, 1].forEach(e => { const q = nm(i, e ? i + 1 : i - 1), [r, y] = pts[i + e]; for (let s = 0; s <= seg; s++) { const a = s / seg * TAU, S = Math.sin(a), C = Math.cos(a); pos.push(r * S, y, r * C); nor.push(q[0] * S, q[1], q[0] * C); uv.push(s / seg, e); } });
        for (let s = 0; s < seg; s++) { const a = o + s, b = a + 1, c = a + seg + 1, d = c + 1; if (pts[i][0] > 1e-6) idx.push(a, b, d); if (pts[i + 1][0] > 1e-6) idx.push(a, d, c); }
      }
      return geom(pos, nor, uv, idx);
    });
  }
  const lathe = (p, pts, mat, x, y, z, axis, seg, sh) => turn(add(p, latheG(pts, seg), mat, x, y, z, sh), axis);
  // 倒角圓柱 (以中心定位)
  const drum = (p, r, h, mat, x, y, z, axis, { b = Math.min(0.006, r * 0.2, h * 0.3), s = r > 0.25 ? 48 : r > 0.08 ? 32 : 18, sh } = {}) => lathe(p, [[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [r, h / 2 - b], [r - b, h / 2], [0, h / 2]], mat, x, y, z, axis, s, sh);
  const cyl = (p, r, h, mat, x, y, z, axis, s = 12, sh = false) => turn(add(p, G('c' + K(r, h, s), () => new THREE.CylinderGeometry(r, r, h, s)), mat, x, y, z, sh), axis);
  const torus = (p, R, r, mat, x, y, z, axis = 'z', s = 32, arc = TAU) => { const t = add(p, G('t' + K(R, r, s, arc), () => new THREE.TorusGeometry(R, r, 6, s, arc)), mat, x, y, z, false); if (axis === 'y') t.rotation.x = Math.PI / 2; if (axis === 'x') t.rotation.y = Math.PI / 2; return t; };
  // 蝸殼：截面半徑沿周向 r0→r1 漸增，終點在 e1 方向、切線朝 e2；軸 = e1×e2
  function scroll(p, Rc, r0, r1, mat, c, e1, e2, span = TAU * 0.97) {
    const g = G('s' + K(Rc, r0, r1, span), () => {
      const pos = [], nor = [], uv = [], idx = [], A = 56, B = 20;
      for (let i = 0; i <= A; i++) { const t = i / A, f = (t - 1) * span, r = r0 + (r1 - r0) * t, C = Math.cos(f), S = Math.sin(f); for (let j = 0; j <= B; j++) { const b = j / B * TAU, k = Math.cos(b), z = Math.sin(b); pos.push(C * (Rc + r * k), S * (Rc + r * k), r * z); nor.push(C * k, S * k, z); uv.push(t, j / B); } }
      for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + B + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      return geom(pos, nor, uv, idx);
    });
    const o = add(p, g, mat), X = V(...e1), Y = V(...e2); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y))); o.position.set(...c); return o;
  }
  // 折線管 (含長半徑彎頭)
  function tube(p, pts, r, mat, Rb = r * 3, sh = r > 0.03) {
    const Q = pts.map(q => V(...q)), n = Q.length, trim = new Array(n).fill(0), rs = r > 0.1 ? 28 : r > 0.03 ? 16 : 8;
    for (let i = 1; i < n - 1; i++) trim[i] = Math.min(Rb, Q[i].distanceTo(Q[i - 1]) * 0.48, Q[i + 1].distanceTo(Q[i]) * 0.48);
    for (let i = 0; i < n - 1; i++) {
      const d = Q[i + 1].clone().sub(Q[i]).normalize(), s = Q[i].clone().addScaledVector(d, trim[i]), e = Q[i + 1].clone().addScaledVector(d, -trim[i + 1]);
      const o = add(p, new THREE.CylinderGeometry(r, r, s.distanceTo(e), rs), mat, 0, 0, 0, sh); o.position.copy(s).add(e).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(UP, d);
    }
    for (let i = 1; i < n - 1; i++) {
      const a = Q[i].clone().sub(Q[i - 1]).normalize(), b = Q[i + 1].clone().sub(Q[i]).normalize(), th = a.angleTo(b); if (th < 0.02) continue;
      const R = trim[i] / Math.tan(th / 2), inward = b.clone().addScaledVector(a, -a.dot(b)).normalize(), S = Q[i].clone().addScaledVector(a, -trim[i]), C = S.clone().addScaledVector(inward, R), X = inward.clone().negate(), Z = X.clone().cross(a);
      const o = add(p, new THREE.TorusGeometry(R, r, rs, r > 0.1 ? 16 : 8, th), mat, 0, 0, 0, sh); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, a, Z)); o.position.copy(C);
    }
  }
  // 平滑曲線管 (軟管、電纜)
  const hose = (p, pts, r, mat, seg = 20) => add(p, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q)), false, 'catmullrom', 0.4), seg, r, 8), mat, 0, 0, 0, false);
  // 平板輪廓擠出 (XY 平面，厚度沿 z 置中)
  const slab = (p, pts, t, mat, x, y, z, sh) => add(p, G('p' + K(t, ...pts.flat()), () => { const s = new THREE.Shape(); pts.forEach((q, i) => (i ? s.lineTo(...q) : s.moveTo(...q))); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: t - 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }).translate(0, 0, -t / 2 + 0.004); }), mat, x, y, z, sh);

  // ── 五金 ───────────────────────────────────────────────
  const bolt = (p, x, y, z, axis = 'z', r = 0.01, mat = m.bolt()) => cyl(p, r, r * 1.3, mat, x, y, z, axis, 6);
  function boltRing(p, x, y, z, R, n, axis = 'y', r = 0.012, off = 0.5, mat) {
    for (let i = 0; i < n; i++) { const a = (i + off) / n * TAU, c = Math.cos(a) * R, s = Math.sin(a) * R; bolt(p, x + (axis === 'x' ? 0 : c), y + (axis === 'y' ? 0 : s), z + (axis === 'z' ? 0 : axis === 'x' ? c : s), axis, r, mat); }
  }
  const corners = (p, w, h, x, y, z, r) => [-1, 1].forEach(a => [-1, 1].forEach(b => bolt(p, x + a * w / 2, y + b * h / 2, z, 'z', r)));
  function louver(p, w, h, x, y, z, mat, n = Math.max(3, Math.round(h / 0.035))) {
    box(p, w, h, 0.002, m.hole(), x, y, z + 0.001, false);
    for (let i = 0; i < n; i++) box(p, w - 0.01, h / n * 0.85, 0.003, mat, x, y + h / 2 - (i + 0.5) * h / n, z + 0.008, false).rotation.x = -0.6;
    [-1, 1].forEach(s => { box(p, 0.012, h + 0.024, 0.014, mat, x + s * (w / 2 + 0.006), y, z + 0.006, false); box(p, w, 0.012, 0.014, mat, x, y + s * (h / 2 + 0.006), z + 0.006, false); });
  }
  function handle(p, x, y, z) { rbox(p, 0.036, 0.25, 0.014, m.black(), x, y, z + 0.007, 0.005, false); rbox(p, 0.022, 0.17, 0.016, m.alu(), x, y - 0.02, z + 0.026, 0.005, false); cyl(p, 0.009, 0.012, m.alu(), x, y + 0.095, z + 0.018, 'z', 10); }
  const hinge = (p, x, y, z) => cyl(p, 0.01, 0.09, m.steel(), x, y, z, null, 8);
  function eyebolt(p, x, y, z, R = 0.03, mat = m.steel(), axis = 'z') { cyl(p, R * 0.75, R * 0.5, mat, x, y + R * 0.25, z, null, 12); torus(p, R, R * 0.3, mat, x, y + R * 1.5, z, axis, 16); }
  function wheel(p, R, r, mat, x, y, z, axis = 'z') {      // 手輪 (輪圈 + 輻條 + 輪轂)
    const g = new THREE.Group(); g.position.set(x, y, z); if (axis === 'y') g.rotation.x = -Math.PI / 2; if (axis === 'x') g.rotation.y = Math.PI / 2; p.add(g);
    torus(g, R, r, mat, 0, 0, 0, 'z', 28); [0, 1, 2].forEach(i => { const a = i * TAU / 3 + Math.PI / 2, o = cyl(g, r * 0.7, R, mat, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, null, 8); o.rotation.z = a - Math.PI / 2; }); drum(g, R * 0.2, r * 3, mat, 0, 0, 0, 'z', { s: 14, sh: false }); bolt(g, 0, 0, r * 1.7, 'z', R * 0.1); return g;
  }
  const basic = (k, w, h, draw) => mats[k] || (mats[k] = new THREE.MeshBasicMaterial({ map: canvasTex(w, h, draw) }));
  function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; }
  // 指針錶：錶面朝局部 +z
  function dial(p, r, x, y, z) {
    const mat = basic('dial', 128, 128, g => { g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#111'; g.lineWidth = 3; for (let i = 0; i <= 10; i++) { const a = 2.36 + i * 0.471; g.beginPath(); g.moveTo(64 + 52 * Math.cos(a), 64 + 52 * Math.sin(a)); g.lineTo(64 + 40 * Math.cos(a), 64 + 40 * Math.sin(a)); g.stroke(); } g.strokeStyle = '#dc2626'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(88, 34); g.stroke(); g.fillStyle = '#111'; g.beginPath(); g.arc(64, 64, 7, 0, 7); g.fill(); });
    drum(p, r, 0.03, m.alu(), x, y, z, 'z', { s: 24, sh: false }); torus(p, r * 0.96, r * 0.1, m.alu(), x, y, z + 0.015, 'z', 24); add(p, G('cg' + r, () => new THREE.CircleGeometry(r * 0.9, 24)), mat, x, y, z + 0.0165, false);
  }
  // 標籤：全部畫在同一張圖集；px = 每行像素高，curve = 貼附圓筒半徑
  const atlas = { N: 2048, x: 0, y: 0, row: 0, g: null };
  const FONT = '"Segoe UI","Microsoft JhengHei",sans-serif';
  function label(p, text, w, h, x, y, z, { bg = '#f1f5f9', fg = '#0f172a', rotY = 0, px = 48, curve = 0, sub } = {}) {
    const mat = mats.atlas || (mats.atlas = new THREE.MeshBasicMaterial({ map: canvasTex(atlas.N, atlas.N, g => { atlas.g = g; }) }));
    const geo = G(['L', text, w, h, bg, fg, curve].join('|'), () => {
      const L = text.split('\n'), H = px * L.length, W = Math.min(900, Math.round(H * w / h)), N = atlas.N, g = atlas.g;
      if (atlas.x + W > N) { atlas.x = 0; atlas.y += atlas.row + 4; atlas.row = 0; } const ox = atlas.x, oy = atlas.y; atlas.x += W + 4; atlas.row = Math.max(atlas.row, H);
      if (oy + H > N) console.error('標籤圖集已滿', text);
      g.fillStyle = bg; g.fillRect(ox, oy, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
      L.forEach((s, i) => { g.fillStyle = i && sub ? sub : fg; g.font = `bold ${px * (i ? 0.56 : 0.72)}px ${FONT}`; g.fillText(s, ox + W / 2, oy + px * (i + 0.54), W - 14); });
      const o = new THREE.PlaneGeometry(w, h, curve ? 16 : 1, 1), uv = o.attributes.uv, q = o.attributes.position;
      for (let i = 0; i < uv.count; i++) { uv.setXY(i, (ox + 1 + uv.getX(i) * (W - 2)) / N, 1 - (oy + 1 + (1 - uv.getY(i)) * (H - 2)) / N); if (curve) { const a = q.getX(i) / curve; q.setX(i, curve * Math.sin(a)); q.setZ(i, curve * Math.cos(a) - curve); } }
      return o;
    });
    const o = add(p, geo, mat, x, y, z, false); o.rotation.y = rotY; return o;
  }

  // ── 幾何合併 ───────────────────────────────────────────
  // userData.dyn 網格保留 (燈號、螢幕、風扇轉子)；userData.raw 群組已處理，不再走訪
  const plain = q => q.isMeshStandardMaterial && !q.map && !q.transparent && q.side === THREE.FrontSide && q.emissive.getHex() === 0;
  function uber() {
    if (mats.uber) return mats.uber;
    const u = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
    u.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec2 mr; varying vec2 vMR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMR = mr;');
      s.fragmentShader = 'varying vec2 vMR;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x;')
        .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/envMapIntensity/g, '(0.3 + 0.7 * vMR.x)'));
    };
    return (mats.uber = u);
  }
  const mergeable = o => o.isMesh && !o.isInstancedMesh && !o.userData.dyn && o.material.visible && !o.material.transparent && o.children.length === 0;
  function bake(root) {
    const items = [], v = V(0, 0, 0), nm = new THREE.Matrix3(), by = new Map();
    (function walk(o, mx) {
      [...o.children].forEach(c => { if (c.userData.raw) return; if (c.matrixAutoUpdate) c.updateMatrix(); const q = mx.clone().multiply(c.matrix); if (mergeable(c)) items.push({ o: c, mx: q }); else walk(c, q); });
    })(root, new THREE.Matrix4());
    items.forEach(it => { const q = it.o.material, k = (plain(q) ? 'uber' : q.uuid) + it.o.castShadow; if (!by.has(k)) by.set(k, []); by.get(k).push(it); });
    by.forEach(L => {
      const ub = plain(L[0].o.material); let nv = 0, ni = 0;
      L.forEach(({ o }) => { const n = o.geometry.attributes.position.count; nv += n; ni += o.geometry.index ? o.geometry.index.count : n; });
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = ub ? null : new Float32Array(nv * 2), CO = ub && new Float32Array(nv * 3), MR = ub && new Float32Array(nv * 2), I = new Uint32Array(ni); let a = 0, b = 0;
      L.forEach(({ o, mx }) => {
        const q = o.geometry.attributes, n = q.position.count, ix = o.geometry.index; nm.getNormalMatrix(mx);
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(q.position, i).applyMatrix4(mx).toArray(P, (a + i) * 3); v.fromBufferAttribute(q.normal, i).applyMatrix3(nm).normalize().toArray(N, (a + i) * 3); if (U) { U[(a + i) * 2] = q.uv.getX(i); U[(a + i) * 2 + 1] = q.uv.getY(i); } }
        if (ub) {
          if (o.material === mats.uber) { CO.set(q.color.array, a * 3); MR.set(q.mr.array, a * 2); }       // 已合併過的範本
          else { const c = o.material.color.clone().convertSRGBToLinear(); for (let i = a; i < a + n; i++) { c.toArray(CO, i * 3); MR[i * 2] = o.material.metalness; MR[i * 2 + 1] = o.material.roughness; } }
        }
        const cnt = ix ? ix.count : n; for (let i = 0; i < cnt; i++) I[b + i] = (ix ? ix.array[i] : i) + a; a += n; b += cnt; o.parent.remove(o);
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
      if (ub) { g.setAttribute('color', new THREE.BufferAttribute(CO, 3)); g.setAttribute('mr', new THREE.BufferAttribute(MR, 2)); } else g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      const o = new THREE.Mesh(g, ub ? uber() : L[0].o.material); o.castShadow = L[0].o.castShadow; o.receiveShadow = true; root.add(o);
    });
    (function prune(o) { [...o.children].forEach(c => { if (c.userData.raw) return; prune(c); if (c.type === 'Group' && !c.children.length) o.remove(c); }); })(root);
    return root;
  }
  // 範本：同規格設備只建一次，其餘共用幾何
  const tpl = {};
  const template = (key, build) => { if (!tpl[key]) { const g = new THREE.Group(); build(g); tpl[key] = bake(g); } const c = tpl[key].clone(); c.userData.raw = true; return c; };

  // 攝影棚式反射環境 (程序產生，不需外部圖檔)
  function makeEnv(r) {
    const s = new THREE.Scene(), b = (w, h, d, c, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); o.position.set(x, y, z); s.add(o); };
    const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.23, 0.28), side: THREE.BackSide })); room.position.y = 3; s.add(room);
    b(20, 0.1, 20, [0.09, 0.11, 0.15], 0, -2.9, 0); [-6, 0, 6].forEach(x => b(2, 0.1, 14, [5, 5.2, 5.6], x, 8.8, 0));
    b(0.1, 4, 8, [2.2, 2.4, 2.8], -9.8, 3, 0); b(0.1, 4, 8, [1.8, 1.8, 1.8], 9.8, 3, 0); b(8, 3, 0.1, [1.6, 1.6, 1.7], 0, 3, 9.8); b(8, 3, 0.1, [1.3, 1.4, 1.6], 0, 3, -9.8);
    const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
  }
  return { V, m, std, G, geom, add, box, rbox, rboxG, latheG, lathe, drum, cyl, torus, scroll, tube, hose, slab, bolt, boltRing, corners, louver, handle, hinge, eyebolt, wheel, dial, canvasTex, label, bake, template, makeEnv };
})();
