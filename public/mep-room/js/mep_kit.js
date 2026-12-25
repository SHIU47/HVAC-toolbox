// ═══════════════════════════════════════════════════════════════════
// 共用幾何工具：材質、銘牌、箱體、帶流向動畫的電纜/匯流排
// ═══════════════════════════════════════════════════════════════════
const MepKit = (() => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const mats = {}, geos = {};
  const std = (k, color, metalness = 0.4, roughness = 0.5, extra = {}) => mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra }));
  const led = (k, color) => mats['led' + k] || (mats['led' + k] = new THREE.MeshBasicMaterial({ color }));
  const M = {
    shell: () => std('shell', 0xc3c9d1, 0.25, 0.55), dark: () => std('dark', 0x2f3b4f, 0.6, 0.45), sst: () => std('sst', 0x465469, 0.6, 0.4),
    base: () => std('base', 0x0f1623, 0.6, 0.5), metal: () => std('metal', 0xb8c2cf, 0.8, 0.3), tray: () => std('tray', 0x6b7789, 0.75, 0.4),
    copper: () => std('copper', 0xb87333, 0.95, 0.22), rubber: () => std('rubber', 0x0a0d13, 0.1, 0.85), bus: () => std('bus', 0x8792a3, 0.7, 0.35),
    resin: () => std('resin', 0x9b2c2c, 0.15, 0.5), core: () => std('core', 0x4b5563, 0.7, 0.5), warn: () => std('warn', 0xf59e0b, 0.2, 0.5),
    glass: () => std('glass', 0x8fb8d8, 0.1, 0.08, { transparent: true, opacity: 0.2, depthWrite: false }),
    red: () => std('red', 0xdc2626, 0.3, 0.4), green: () => std('green', 0x15803d, 0.3, 0.55), white: () => std('white', 0xe5e7eb, 0.2, 0.5),
  };
  const boxG = (w, h, d) => { const k = `b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`; return geos[k] || (geos[k] = new THREE.BoxGeometry(w, h, d)); };
  const cylG = (r, h, s = 14) => { const k = `c${r},${h.toFixed(3)},${s}`; return geos[k] || (geos[k] = new THREE.CylinderGeometry(r, r, h, s)); };
  function add(parent, geo, mat, x, y, z, shadow = true) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = shadow; parent.add(m); return m;
  }
  const box = (p, w, h, d, mat, x, y, z, sh) => add(p, boxG(w, h, d), mat, x, y, z, sh);
  // 倒角方塊：邊緣會吃到高光，鈑金才不像紙盒
  function rboxG(w, h, d, b) {
    const k = `r${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${b}`; if (geos[k]) return geos[k];
    const H = [w / 2, h / 2, d / 2], pos = [], nor = [], uv = [], idx = [];
    const poly = (pts, n) => {
      const o = pos.length / 3, e = (i, j) => pts[i].map((v, a) => v - pts[j][a]), p = e(1, 0), q = e(2, 0), c = (p[1] * q[2] - p[2] * q[1]) * n[0] + (p[2] * q[0] - p[0] * q[2]) * n[1] + (p[0] * q[1] - p[1] * q[0]) * n[2];
      pts.forEach((t, i) => { pos.push(...t); nor.push(...n); uv.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0); });
      for (let i = 1; i < pts.length - 1; i++) c > 0 ? idx.push(o, o + i, o + i + 1) : idx.push(o, o + i + 1, o + i);
    };
    const S = [-1, 1], pt = (a, x, u, y, v, z) => { const r = [0, 0, 0]; r[a] = x; r[u] = y; r[v] = z; return r; };
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3, A = H[a] - b, U = H[u] - b, W = H[v] - b;
      S.forEach(s => poly([[-U, -W], [U, -W], [U, W], [-U, W]].map(([y, z]) => pt(a, s * H[a], u, y, v, z)), pt(a, s, u, 0, v, 0)));
      S.forEach(y => S.forEach(z => poly([[-A, 0], [A, 0], [A, 1], [-A, 1]].map(([x, t]) => pt(a, x, u, y * (t ? U : H[u]), v, z * (t ? H[v] : W))), pt(a, 0, u, y * Math.SQRT1_2, v, z * Math.SQRT1_2))));
    }
    S.forEach(x => S.forEach(y => S.forEach(z => poly([[x * H[0], y * (H[1] - b), z * (H[2] - b)], [x * (H[0] - b), y * H[1], z * (H[2] - b)], [x * (H[0] - b), y * (H[1] - b), z * H[2]]], [x, y, z].map(v => v / Math.sqrt(3))))));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return (geos[k] = g);
  }
  const rbox = (p, w, h, d, mat, x, y, z, b = 0.008, sh) => add(p, rboxG(w, h, d, Math.min(b, w * 0.4, h * 0.4, d * 0.4)), mat, x, y, z, sh);
  const cyl = (p, r, h, mat, x, y, z, axis, s) => { const m = add(p, cylG(r, h, s), mat, x, y, z); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; return m; };

  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  const FONT = '"Segoe UI","Microsoft JhengHei",sans-serif';
  // 設備銘牌 (貼在面板上)
  function plate(parent, lines, w, x, y, z, color = '#e2e8f0', rotY = 0) {
    const hpx = 34 + lines.length * 58;
    const tex = canvasTex(512, hpx, (g, W, H) => {
      g.fillStyle = '#0b1220'; g.fillRect(0, 0, W, H); g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((t, i) => { g.fillStyle = i ? '#cbd5e1' : color; g.font = `${i ? 600 : 800} ${i ? 38 : 48}px ${FONT}`; g.fillText(t, W / 2, 17 + 29 + i * 58, W - 30); });
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * hpx / 512), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x, y, z); m.rotation.y = rotY; parent.add(m); return m;
  }
  // 懸浮標籤
  function sprite(parent, lines, x, y, z, color = '#38bdf8', scale = 1) {
    const tex = canvasTex(640, 150, g => {
      g.fillStyle = 'rgba(8,12,20,0.88)'; g.beginPath(); g.roundRect(4, 4, 632, 142, 18); g.fill(); g.strokeStyle = color; g.lineWidth = 4; g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `bold 42px ${FONT}`; g.fillText(lines[0], 320, lines[1] ? 52 : 75, 610);
      if (lines[1]) { g.fillStyle = color; g.font = `32px ${FONT}`; g.fillText(lines[1], 320, 106, 610); }
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    s.position.set(x, y, z); s.scale.set(2.6 * scale, 0.61 * scale, 1); parent.add(s); return s;
  }

  // 前開式箱體：局部 +z 為正面、底面 y=0。door: 'solid' | 'glass'；inner(g, zBack, yb, h) 畫內部元件 (深度約 rec)
  //   roof: 頂部進線蓋板 'gland' | 排風罩 'fan'；門與箱體五金在此統一處理
  function cabinet({ w, h = 2.2, d, mat, door = 'solid', doorMat, accent, inner, vents = true, plinth = 0.1, rec = 0.34, roof = 'gland' }) {
    const g = new THREE.Group(), t = 0.025, K = MepParts, zf = d / 2, yb = plinth, top = yb + h, dm = doorMat || mat;
    rbox(g, w - 0.02, plinth, d - 0.08, M.base(), 0, plinth / 2, -0.01); [-1, 1].forEach(s => K.bolt(g, s * (w / 2 - 0.08), plinth / 2, zf - 0.047, 'z', 0.012));
    rbox(g, w, h, d - rec, mat, 0, yb + h / 2, -rec / 2, 0.01);
    [-1, 1].forEach(s => rbox(g, t, h, rec + 0.01, mat, s * (w / 2 - t / 2), yb + h / 2, zf - rec / 2 - 0.005, 0.004));
    [yb + t / 2, top - t / 2].forEach(y => rbox(g, w, t, rec + 0.01, mat, 0, y, zf - rec / 2 - 0.005, 0.004));
    // 盤內：鍍鋅底板、門框膠條
    const zi = zf - rec; box(g, w - 2 * t, h - 2 * t, 0.006, K.m.zinc(), 0, yb + h / 2, zi + 0.004, false);
    [-1, 1].forEach(s => { box(g, 0.008, h - 0.03, 0.01, M.rubber(), s * (w / 2 - 0.012), yb + h / 2, zf - 0.002, false); box(g, w - 0.03, 0.008, 0.01, M.rubber(), 0, yb + h / 2 + s * (h / 2 - 0.012), zf - 0.002, false); });
    if (inner) inner(g, zi + 0.008, yb, h);
    // 背板：上下兩片可拆封板 + 百葉
    const bk = new THREE.Group(); bk.position.set(0, 0, -zf); bk.rotation.y = Math.PI; g.add(bk);
    [[0.27, 0.5], [0.75, 0.46]].forEach(([c, f]) => { const ph = h * f - 0.03, y = yb + h * c; rbox(bk, w - 0.05, ph, 0.014, dm, 0, y, 0.006, 0.004); K.corners(bk, w - 0.1, ph - 0.05, 0, y, 0.015, 0.008); if (vents) K.louver(bk, w * 0.6, 0.2, 0, y + (c < 0.5 ? -ph / 2 + 0.18 : ph / 2 - 0.18), 0.013, { mat: dm }); [-1, 1].forEach(s => K.bolt(bk, s * (w / 2 - 0.05), y, 0.015, 'z', 0.008)); });
    // 頂板
    rbox(g, w - 0.03, 0.02, d - 0.05, mat, 0, top + 0.008, 0, 0.005); [-1, 1].forEach(a => [-1, 1].forEach(b => K.eyebolt(g, a * (w / 2 - 0.06), top + 0.018, b * (zf - 0.08))));
    if (roof === 'gland') { rbox(g, Math.min(0.42, w - 0.2), 0.03, 0.34, K.m.zinc(), 0, top + 0.03, 0, 0.005); [-1, 1].forEach(a => [-1, 0, 1].forEach(b => K.bolt(g, a * (Math.min(0.42, w - 0.2) / 2 - 0.02), top + 0.048, b * 0.14, null, 0.007))); }
    if (roof === 'fan') { rbox(g, w * 0.76, 0.14, d * 0.5, mat, 0, top + 0.085, -d * 0.12, 0.01); K.louver(g, w * 0.66, 0.08, 0, top + 0.09, d * 0.13, { mat }); }
    // 門
    const pv = new THREE.Group(); pv.position.set(-w / 2 + 0.01, yb + h / 2, zf + 0.012); pv.userData.live = true; g.add(pv);
    const dw = w - 0.03, dh = h - 0.04, cx = dw / 2;
    if (door === 'glass') {
      const f = 0.055;
      [-1, 1].forEach(s => { rbox(pv, f, dh, 0.028, dm, cx + s * (cx - f / 2), 0, 0, 0.005); rbox(pv, dw - 2 * f, f, 0.028, dm, cx, s * (dh / 2 - f / 2), 0, 0.005); box(pv, 0.008, dh - 2 * f, 0.012, M.rubber(), cx + s * (cx - f - 0.004), 0, 0.006, false); box(pv, dw - 2 * f, 0.008, 0.012, M.rubber(), cx, s * (dh / 2 - f - 0.004), 0.006, false); });
      const gl = box(pv, dw - 2 * f, dh - 2 * f, 0.008, M.glass(), cx, 0, 0, false); gl.castShadow = false;
    } else {
      rbox(pv, dw, dh, 0.025, dm, cx, 0, 0, 0.006);
      if (vents) K.louver(pv, dw * 0.62, 0.16, cx, -dh / 2 + 0.18, 0.0125, { mat: dm, n: 6 });
      // 門內側：補強框、圖袋、線束
      [-1, 1].forEach(s => { box(pv, 0.03, dh - 0.12, 0.018, dm, cx + s * (cx - 0.045), 0, -0.02, false); box(pv, dw - 0.12, 0.03, 0.018, dm, cx, s * (dh / 2 - 0.075), -0.02, false); });
      rbox(pv, Math.min(0.32, dw * 0.6), 0.24, 0.03, K.m.duct(), cx, -0.32, -0.028, 0.004, false); K.duct(pv, 0.04, dh * 0.42, 0.09, 0.55, -0.058);
    }
    K.handle(pv, dw - 0.045, 0, 0.0125); [-0.4, 0, 0.4].forEach(k => K.hinge(pv, 0.002, dh * k, 0.016));
    g.door = pv; g.doorW = dw;
    if (accent) box(g, w, 0.045, 0.012, accent, 0, top - 0.05, zf + 0.032, false);
    g.size = { w, h: h + plinth, d };
    return g;
  }

  // ── 幾何合併：同一可動單元內，同材質合成一個網格 ─────────────────
  // 標記 userData.live 的子群組會獨立合併 (門、刀臂、風扇)；userData.dyn 的網格保留不合併 (燈號、旋鈕)
  // 純色材質再進一步合成一個：顏色存頂點色、金屬度/粗糙度存頂點屬性 mr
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
  function mergeInto(parent, items) {
    const by = new Map(); items.forEach(it => { const k = (plain(it.o.material) ? 'uber' : it.o.material.uuid) + it.o.castShadow + it.o.receiveShadow; if (!by.has(k)) by.set(k, []); by.get(k).push(it); });
    const v = V(0, 0, 0), nm = new THREE.Matrix3();
    by.forEach(L => {
      let nv = 0, ni = 0; L.forEach(({ o }) => { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; });
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), ub = plain(L[0].o.material), CO = ub && new Float32Array(nv * 3), MR = ub && new Float32Array(nv * 2), I = new Uint32Array(ni); let a = 0, b = 0;
      L.forEach(({ o, mx }) => {
        const q = o.geometry.attributes, n = q.position.count, ix = o.geometry.index.array; nm.getNormalMatrix(mx);
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(q.position, i).applyMatrix4(mx).toArray(P, (a + i) * 3); v.fromBufferAttribute(q.normal, i).applyMatrix3(nm).normalize().toArray(N, (a + i) * 3); U[(a + i) * 2] = q.uv.getX(i); U[(a + i) * 2 + 1] = q.uv.getY(i); }
        if (ub) { const c = o.material.color.clone().convertSRGBToLinear(); for (let i = a; i < a + n; i++) { c.toArray(CO, i * 3); MR[i * 2] = o.material.metalness; MR[i * 2 + 1] = o.material.roughness; } }
        for (let i = 0; i < ix.length; i++) I[b + i] = ix[i] + a; a += n; b += ix.length; o.parent.remove(o);
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
      if (ub) { g.setAttribute('color', new THREE.BufferAttribute(CO, 3)); g.setAttribute('mr', new THREE.BufferAttribute(MR, 2)); }
      const s = L[0].o, m = new THREE.Mesh(g, ub ? uber() : s.material); m.castShadow = s.castShadow; m.receiveShadow = s.receiveShadow; parent.add(m);
    });
  }
  const mergeable = o => o.isMesh && !o.isInstancedMesh && !o.userData.dyn && o.material.visible && o.geometry.index && o.children.length === 0;
  function bake(g) {
    const items = [], live = [];
    const walk = (o, mx) => o.children.forEach(c => {
      c.updateMatrix(); const m = mx.clone().multiply(c.matrix);
      if (c.userData.live) return live.push(c); if (mergeable(c)) return items.push({ o: c, mx: m }); walk(c, m);
    });
    walk(g, new THREE.Matrix4()); mergeInto(g, items); live.forEach(c => { if (!c.userData.raw) bake(c); });
  }
  // 只合併直接掛在 root 上的不透明網格 (線路、吊架)
  function bakeLoose(root) { const items = []; root.children.forEach(c => { if (mergeable(c) && !c.material.transparent) { c.updateMatrix(); items.push({ o: c, mx: c.matrix.clone() }); } }); mergeInto(root, items); }

  // ── 流向動畫線路 ──────────────────────────────────────
  const GROUPS = {};      // group → {mat, tex, color}
  function flowMat(group, color, wire) {       // wire：細導線只畫短亮段，不畫箭頭
    if (GROUPS[group]) return GROUPS[group].mat;
    const tex = canvasTex(64, 128, g => {
      g.fillStyle = color; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(255,255,255,0.9)'; if (wire) return g.fillRect(0, 54, 64, 14);
      g.beginPath(); g.moveTo(32, 22); g.lineTo(58, 62); g.lineTo(42, 62); g.lineTo(42, 100); g.lineTo(22, 100); g.lineTo(22, 62); g.lineTo(6, 62); g.fill();
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.5 });
    GROUPS[group] = { mat, tex, color, dir: 1 };
    return mat;
  }
  function setFlow(state) {
    Object.entries(GROUPS).forEach(([k, g]) => {
      const v = state[k] || 0; g.dir = v;
      g.mat.map = v ? g.tex : null; g.mat.emissiveMap = g.mat.map; g.mat.needsUpdate = true;   // 停電或待命時整段轉灰
      g.mat.color.setHex(v ? 0x666666 : 0x0d1119); g.mat.emissiveIntensity = v ? 0.5 : 0;
    });
  }
  function animateFlow(dt) { Object.values(GROUPS).forEach(g => { if (g.dir) g.tex.offset.y -= g.dir * dt * 0.9; }); }
  function scaleV(geo, len, k) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * k); return geo; }

  // kind: 'cable' (三芯電纜 + 線架) | 'bus' (封閉式匯流排) | 'floor' (地面電纜溝)
  const CEIL = 5.2;
  function run(parent, pts, { kind = 'cable', group, color, w = 0.26, h = 0.16, hang = true }) {
    const P = pts.map(p => V(...p)), mat = flowMat(group, color);
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], d = b.clone().sub(a), L = d.length(); d.normalize();
      const vert = Math.abs(d.y) > 0.5, alongX = Math.abs(d.x) > 0.5, q = new THREE.Quaternion().setFromUnitVectors(UP, d), mid = a.clone().add(b).multiplyScalar(0.5);
      const put = (geo, m, off) => { const o = new THREE.Mesh(geo, m); o.position.copy(mid); if (off) o.position.add(off); o.quaternion.copy(q); o.castShadow = true; parent.add(o); return o; };
      if (kind === 'bus') {
        const e = w;   // 轉角補滿
        const dims = (ww, hh, len) => (vert ? [ww, len, hh] : alongX ? [hh, len, ww] : [ww, len, hh]);
        put(new THREE.BoxGeometry(...dims(w, h, L + (vert ? h : e))), M.bus());
        put(scaleV(new THREE.BoxGeometry(...dims(w + 0.012, h * 0.42, L)), L, 1.6), mat);
        put(scaleV(new THREE.BoxGeometry(...dims(w * 0.42, h + 0.012, L)), L, 1.6), mat);
        for (let t = 1.5; t < L - 0.5; t += 1.5) {                       // 接頭盒
          const j = new THREE.Mesh(new THREE.BoxGeometry(...dims(w + 0.04, h + 0.04, 0.12)), M.dark()); j.position.copy(a).addScaledVector(d, t); j.quaternion.copy(q); parent.add(j);
        }
      } else if (kind === 'floor') {
        put(new THREE.BoxGeometry(...(alongX ? [0.03, L + 0.42, 0.42] : [0.42, L + 0.42, 0.03])), M.tray());
        put(scaleV(new THREE.BoxGeometry(...(alongX ? [0.04, L, 0.16] : [0.16, L, 0.04])), L, 1.2), mat);
      } else {
        const s = vert ? V(1, 0, 0) : d.clone().cross(UP).normalize();
        const g = scaleV(new THREE.CylinderGeometry(0.036, 0.036, L, 10, 1), L, 1.6);
        [-0.09, 0, 0.09].forEach(o => put(g, mat, s.clone().multiplyScalar(o)));
        if (!vert) {
          const below = V(0, -0.055, 0);
          put(new THREE.BoxGeometry(...(alongX ? [0.012, L, 0.36] : [0.36, L, 0.012])), M.tray(), below);
          [-0.18, 0.18].forEach(o => put(new THREE.BoxGeometry(...(alongX ? [0.09, L, 0.012] : [0.012, L, 0.09])), M.tray(), s.clone().multiplyScalar(o).add(V(0, -0.02, 0))));
        }
        if (i > 0) [-0.09, 0, 0.09].forEach(o => { const k = new THREE.Mesh(geos.joint || (geos.joint = new THREE.SphereGeometry(0.037, 10, 8)), mat); k.position.copy(a).addScaledVector(s, o); parent.add(k); });
      }
      if (hang && !vert && kind !== 'floor') for (let t = Math.min(0.6, L / 2); t < L; t += 2.2) {   // 吊架
        const p = a.clone().addScaledVector(d, t), s = alongX ? V(0, 0, 1) : V(1, 0, 0), r = kind === 'bus' ? w / 2 + 0.05 : 0.22, yb = p.y - (kind === 'bus' ? h / 2 + 0.02 : 0.08);
        [-1, 1].forEach(k => { const o = p.clone().addScaledVector(s, k * r); cyl(parent, 0.008, CEIL - yb, M.metal(), o.x, (CEIL + yb) / 2, o.z, null, 6); });
        box(parent, alongX ? 0.04 : r * 2 + 0.06, 0.03, alongX ? r * 2 + 0.06 : 0.04, M.metal(), p.x, yb, p.z);
      }
    }
  }
  return { V, M, led, std, box, rbox, rboxG, bake, bakeLoose, cyl, add, boxG, cylG, canvasTex, plate, sprite, cabinet, run, flowMat, scaleV, setFlow, animateFlow, CEIL, FONT };
})();
