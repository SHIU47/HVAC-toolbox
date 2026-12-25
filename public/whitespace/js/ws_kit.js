// ═══════════════════════════════════════════════════════════════════
// 共用幾何工具：依材質合併網格、圓角掃掠管、管件、貼圖
// ═══════════════════════════════════════════════════════════════════
const WSKit = (() => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const cache = {};
  const memo = (k, f) => cache[k] || (cache[k] = f());
  const FONT = '"Segoe UI","Microsoft JhengHei",sans-serif';

  // 材質一律進 DTC.materials 快取（CLAUDE.md 第 7 條）
  function mat(key, color, metalness, roughness, extra) {
    const M = DTC.materials;
    return M[key] || (M[key] = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra }));
  }
  function initMats() {
    mat('wsSteel', 0xb9c0c8, 0.85, 0.32); mat('wsZinc', 0x9aa4ae, 0.7, 0.45); mat('wsCast', 0x35506e, 0.35, 0.5);
    mat('wsTray', 0x59626c, 0.6, 0.5, { envMapIntensity: 0.6 }); mat('wsBlack', 0x15181d, 0.3, 0.6); mat('wsDark', 0x2a2f37, 0.55, 0.45); mat('wsFrame', 0x1b1e23, 0.6, 0.42);
    mat('wsRubber', 0x121417, 0.0, 0.85); mat('wsShell', 0x3d4855, 0.25, 0.45); mat('wsCopper', 0xc07840, 0.95, 0.28);
    mat('wsGold', 0xb7a27c, 0.55, 0.42); mat('wsPcb', 0x14472f, 0.1, 0.7); mat('wsBrass', 0xc9a24a, 0.85, 0.3);
    mat('wsBlue', 0x1769c2, 0.25, 0.4); mat('wsRed', 0xc22f2a, 0.25, 0.4); mat('wsGreen', 0x2f8f4e, 0.25, 0.45);
    mat('wsFwsS', 0x1f9a8a, 0.25, 0.4); mat('wsFwsR', 0xd2762a, 0.25, 0.4);
    mat('wsOrange', 0xf06a12, 0.15, 0.45); mat('wsYellow', 0xe6c21c, 0.05, 0.5); mat('wsWhite', 0xeef0f2, 0.1, 0.5);
    mat('wsPaint', 0x2d6f9e, 0.3, 0.45); mat('wsHoseB', 0x1b2a3d, 0.05, 0.7); mat('wsHoseR', 0x3a1f20, 0.05, 0.7);
    mat('wsAqua', 0x18a5b5, 0.05, 0.5); mat('wsDuct', 0xe0b414, 0.02, 0.5); mat('wsLoom', 0xd9a90f, 0.0, 0.62); mat('wsCatB', 0x2a5a8c, 0.0, 0.55); mat('wsCatG', 0x9aa1a9, 0.0, 0.55); mat('wsCatK', 0x1c1f24, 0.0, 0.6);
    // 純色材質合併用：顏色與 (金屬度, 粗糙度, 環境反射) 存在頂點，多種材質只需一次繪製
    if (!DTC.materials.wsUber) mat('wsUber', 0xffffff, 0, 1, { vertexColors: true }).onBeforeCompile = s => {
      s.vertexShader = 'attribute vec3 mre; varying vec3 vMre;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMre = mre;');
      s.fragmentShader = 'varying vec3 vMre;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMre.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMre.x;')
        .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/envMapIntensity/g, 'vMre.z'));
    };
    mat('wsClear', 0xdfeaf2, 0.0, 0.05, { transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
    // 錶盤：0–10 bar 刻度 + 指針
    texMat('wsDial', 256, 256, (g, w) => {
      g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, w, w); g.translate(w / 2, w / 2); g.lineCap = 'butt';
      for (let i = 0; i <= 50; i++) { const a = Math.PI * (0.75 + i / 50 * 1.5), R = i % 5 ? 98 : 88; g.strokeStyle = '#111827'; g.lineWidth = i % 5 ? 2 : 5; g.beginPath(); g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a) * 110, Math.sin(a) * 110); g.stroke(); }
      g.strokeStyle = '#16a34a'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 115, Math.PI * 1.05, Math.PI * 1.65); g.stroke(); g.fillStyle = '#111827'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 24px ${FONT}`;
      for (let i = 0; i <= 10; i += 2) { const a = Math.PI * (0.75 + i / 10 * 1.5); g.fillText(i, Math.cos(a) * 68, Math.sin(a) * 68); } g.fillText('bar', 0, 62);
      g.rotate(Math.PI * 1.35); g.fillStyle = '#dc2626'; g.beginPath(); g.moveTo(-22, -4); g.lineTo(92, -1.5); g.lineTo(92, 1.5); g.lineTo(-22, 4); g.fill(); g.fillStyle = '#111827'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill();
    });
    // 原本在 createRack() 內建立、其他函式仍會引用的共用材質
    mat('copperTube', 0xc47e4a, 0.85, 0.25); mat('copperDetail', 0xd27d2d, 0.9, 0.15); mat('darkMetal', 0x0f1115, 0.7, 0.5); mat('leakSensor', 0x22d3ee, 0.4, 0.5);
    if (!DTC.materials.ledGreen) DTC.materials.ledGreen = new THREE.MeshBasicMaterial({ color: 0x76b900 });
    if (!DTC.materials.wsLed) {
      DTC.materials.wsLed = new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
      // 管面流向箭頭：透明底，只畫白色 chevron，沿管長捲動
      const t = canvasTex(128, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round';
        [0, 64].forEach(dx => { g.beginPath(); g.moveTo(18 + dx, 88); g.lineTo(32 + dx, 62); g.lineTo(46 + dx, 88); g.stroke(); });
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.x = 2; DTC.textures.wsFlow = t;
      DTC.materials.wsFlow = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.75, depthWrite: false });
    }
  }
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
  }
  const texMat = (key, w, h, draw, std) => DTC.materials[key] || (DTC.materials[key] = std
    ? new THREE.MeshStandardMaterial({ map: canvasTex(w, h, draw), metalness: 0.35, roughness: 0.5, ...std })
    : new THREE.MeshBasicMaterial({ map: canvasTex(w, h, draw), toneMapped: false }));

  // ── 細部形體 ──
  const dk = a => a.map(v => +v.toFixed(4)).join();
  function geom(P, N, U, I) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; }
  // 倒角方塊：6 面 + 12 條 45° 邊 + 8 個角
  const rboxG = (w, h, d, b) => memo('rb' + dk([w, h, d, b]), () => {
    const H = [w / 2, h / 2, d / 2], P = [], N = [], U = [], I = [], S = [-1, 1], q = Math.SQRT1_2;
    const pt = (a, x, u, y, v, z) => { const r = [0, 0, 0]; r[a] = x; r[u] = y; r[v] = z; return r; };
    const poly = (L, n) => {
      const o = P.length / 3, e = L[1].map((v, i) => v - L[0][i]), f = L[2].map((v, i) => v - L[0][i]), c = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
      L.forEach((p, i) => { P.push(...p); N.push(...n); U.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0); });
      for (let i = 1; i < L.length - 1; i++) c > 0 ? I.push(o, o + i, o + i + 1) : I.push(o, o + i + 1, o + i);
    };
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3, A = H[a] - b, B = H[u] - b, C = H[v] - b;
      S.forEach(s => poly([[-B, -C], [B, -C], [B, C], [-B, C]].map(([y, z]) => pt(a, s * H[a], u, y, v, z)), pt(a, s, u, 0, v, 0)));
      S.forEach(y => S.forEach(z => poly([[-A, 0], [A, 0], [A, 1], [-A, 1]].map(([x, k]) => pt(a, x, u, y * (k ? B : H[u]), v, z * (k ? H[v] : C))), pt(a, 0, u, y * q, v, z * q))));
    }
    S.forEach(x => S.forEach(y => S.forEach(z => poly([[x * H[0], y * (H[1] - b), z * (H[2] - b)], [x * (H[0] - b), y * H[1], z * (H[2] - b)], [x * (H[0] - b), y * (H[1] - b), z * H[2]]], [x, y, z].map(k => k / Math.sqrt(3))))));
    return geom(P, N, U, I);
  });
  // 車削件：pts = [[半徑, 高度]…] 由下往上；轉角 > 37° 保留硬邊
  const latheG = (pts, seg = 32) => memo('la' + seg + ',' + dk(pts.flat()), () => {
    const E = [], P = [], N = [], U = [], I = [], n = pts.length - 1;
    for (let i = 0; i < n; i++) { const a = pts[i + 1][0] - pts[i][0], b = pts[i + 1][1] - pts[i][1], l = Math.hypot(a, b) || 1; E.push([b / l, -a / l]); }
    const nm = (i, j) => { const a = E[i], b = E[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.8) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    for (let i = 0; i < n; i++) {
      const o = P.length / 3;
      [0, 1].forEach(e => { const q = nm(i, e ? i + 1 : i - 1), [r, y] = pts[i + e]; for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2, S = Math.sin(a), C = Math.cos(a); P.push(r * S, y, r * C); N.push(q[0] * S, q[1], q[0] * C); U.push(s / seg, e); } });
      for (let s = 0; s < seg; s++) { const a = o + s, b = a + 1, c = a + seg + 1, d = c + 1; if (pts[i][0] > 1e-6) I.push(a, b, d); if (pts[i + 1][0] > 1e-6) I.push(a, d, c); }
    }
    return geom(P, N, U, I);
  });

  const UBER = new Set('Steel Zinc Cast Tray Black Dark Frame Rubber Shell Copper Gold Pcb Brass Blue Red Green FwsS FwsR Orange Yellow White Paint HoseB HoseR Aqua Duct Loom CatB CatG CatK'.split(' ').map(k => 'ws' + k));
  // ── 合併批次：同材質的零件合成一個 mesh，壓低 draw call ──
  class Batch {
    constructor() { this.g = {}; this.base = null; }
    put(mk, geo, m) {
      const mm = this.base ? this.base.clone().multiply(m) : m;
      (this.g[mk] = this.g[mk] || []).push([geo, mm]); return this;
    }
    at(m, fn) { const old = this.base; this.base = old ? old.clone().multiply(m) : m; fn(this); this.base = old; return this; }
    box(mk, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
      const s = Math.min(w, h, d); if (s >= 0.012) return this.put(mk, rboxG(w, h, d, Math.min(0.004, s * 0.16)), tf(x, y, z, rx, ry, rz));      // 12 mm 以上的零件一律倒角
      return this.put(mk, memo('box', () => new THREE.BoxGeometry(1, 1, 1)), tf(x, y, z, rx, ry, rz, w, h, d));
    }
    cyl(mk, r, h, x, y, z, axis = 'y', seg = 16, r2 = r) {
      if (r2 === r && seg >= 12 && r >= 0.014 && h >= 0.008) { const b = Math.min(0.003, h * 0.25, r * 0.15); return this.lathe(mk, [[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [r, h / 2 - b], [r - b, h / 2], [0, h / 2]], x, y, z, axis, Math.max(seg, r > 0.045 ? 36 : 20)); }
      const geo = memo(`cyl${(r2 / r).toFixed(3)},${seg}`, () => new THREE.CylinderGeometry(r2 / r, 1, 1, seg));
      return this.put(mk, geo, tf(x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0, r, h, r));
    }
    lathe(mk, pts, x = 0, y = 0, z = 0, axis = 'y', seg = 32) { return this.put(mk, latheG(pts, seg), tf(x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0)); }
    hex(mk, r, h, x, y, z, axis = 'y') { return this.cyl(mk, r, h, x, y, z, axis, 6); }
    // 圓周螺栓：雙頭牙條 + 兩側螺帽，t = 被鎖板厚
    studs(n, R, r, t, axis = 'y') {
      for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2, c = Math.cos(a) * R, s = Math.sin(a) * R, p = v => (axis === 'y' ? [c, v, s] : [c, s, v]); this.cyl('wsZinc', r * 0.5, t + r * 3.6, ...p(0), axis, 6); [-1, 1].forEach(k => this.hex('wsZinc', r, r * 1.1, ...p(k * (t / 2 + r * 0.55)), axis)); }
      return this;
    }
    face(mk, r, x, y, z, rz = 0) { return this.put(mk, memo('disc', () => new THREE.CircleGeometry(1, 28)), tf(x, y, z, 0, 0, rz, r, r, 1)); }
    sph(mk, r, x, y, z, sy = 1) { return this.put(mk, memo('sph', () => new THREE.SphereGeometry(1, 28, 18)), tf(x, y, z, 0, 0, 0, r, r * sy, r)); }
    tor(mk, r, t, x, y, z, axis = 'y', arc = Math.PI * 2, seg = 32) {
      const geo = memo(`tor${(t / r).toFixed(3)},${arc.toFixed(2)},${seg}`, () => new THREE.TorusGeometry(1, t / r, 8, seg, arc));
      return this.put(mk, geo, tf(x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0, r, r, r));
    }
    plane(mk, w, h, x, y, z, ry = 0, rx = 0) { return this.put(mk, memo('pl', () => new THREE.PlaneGeometry(1, 1)), tf(x, y, z, rx, ry, 0, w, h, 1)); }
    geo(mk, g) { return this.put(mk, g, new THREE.Matrix4()); }
    pipe(mk, pts, r, opt) { opt = { seg: r > 0.03 ? 28 : 12, steps: r > 0.03 ? 14 : 8, ...opt }; const g = sweep(pts, r, opt); this.geo(mk, g); if (opt && opt.flow) this.geo('wsFlow', sweep(pts, r + 0.003, opt)); return this; }
    geos(uber = true) {
      const o = {}, U = []; Object.keys(this.g).forEach(k => { if (uber && UBER.has(k)) this.g[k].forEach(([g, m]) => U.push([g, m, k])); else o[k] = merge(this.g[k]); });
      if (U.length) {
        const g = o.wsUber = merge(U), n = g.attributes.position.count, C = new Float32Array(n * 3), M = new Float32Array(n * 3); let i = 0;
        U.forEach(([q, , k]) => { const m = DTC.materials[k], c = m.color.clone().convertSRGBToLinear(), e = i + q.attributes.position.count; for (; i < e; i++) { c.toArray(C, i * 3); M[i * 3] = m.metalness; M[i * 3 + 1] = m.roughness; M[i * 3 + 2] = m.envMapIntensity; } });
        g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('mre', new THREE.BufferAttribute(M, 3)); g.deleteAttribute('uv');
      }
      return o;
    }
    build(parent, { shadow = true, uber = true } = {}) {
      const out = {};
      Object.entries(this.geos(uber)).forEach(([k, g]) => {
        const m = new THREE.Mesh(g, DTC.materials[k]); m.castShadow = shadow && !DTC.materials[k].transparent; m.receiveShadow = shadow; parent.add(m); out[k] = m;
      });
      return out;
    }
  }
  function tf(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    return new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
  }
  // 以 pos 為原點、局部 +Y 指向 dir、局部 +Z 盡量指向 face 的座標框
  function frame(pos, dir, face) {
    const y = dir.clone().normalize(); let z = (face || (Math.abs(y.y) > 0.9 ? V(0, 0, 1) : UP)).clone(); z.addScaledVector(y, -z.dot(y)).normalize();
    const x = y.clone().cross(z); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(pos);
  }
  function merge(list) {
    let nv = 0, ni = 0; list.forEach(([g]) => { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni), v = V(0, 0, 0), nm = new THREE.Matrix3();
    let o = 0, q = 0;
    list.forEach(([g, m]) => {
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, flip = m.determinant() < 0; nm.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P[(o + i) * 3] = v.x; P[(o + i) * 3 + 1] = v.y; P[(o + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N[(o + i) * 3] = v.x; N[(o + i) * 3 + 1] = v.y; N[(o + i) * 3 + 2] = v.z;
        if (u) { U[(o + i) * 2] = u.getX(i); U[(o + i) * 2 + 1] = u.getY(i); }
      }
      const c = g.index ? g.index.count : p.count, ix = i => (g.index ? g.index.getX(i) : i);
      for (let i = 0; i < c; i += 3) { I[q++] = o + ix(i); I[q++] = o + ix(i + (flip ? 2 : 1)); I[q++] = o + ix(i + (flip ? 1 : 2)); }
      o += p.count;
    });
    const r = new THREE.BufferGeometry();
    r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 3)); r.setAttribute('uv', new THREE.BufferAttribute(U, 2)); r.setIndex(new THREE.BufferAttribute(I, 1));
    return r;
  }

  // 折線 → 轉角圓弧化的中心線 [{p,t,s}]
  function centerline(pts, bend, steps = 8) {
    const P = pts.map(p => (p.isVector3 ? p : V(...p))), out = []; let s = 0;
    const add = (p, t) => { if (out.length) s += p.distanceTo(out[out.length - 1].p); out.push({ p, t, s }); };
    add(P[0], P[1].clone().sub(P[0]).normalize());
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i].clone().sub(P[i - 1]), b = P[i + 1].clone().sub(P[i]), la = a.length(), lb = b.length(); a.normalize(); b.normalize();
      const th = a.angleTo(b); if (th < 1e-3) continue;
      const d = Math.min(bend * Math.tan(th / 2), la * 0.499, lb * 0.499), R = d / Math.tan(th / 2);
      const s0 = P[i].clone().addScaledVector(a, -d), nrm = b.clone().addScaledVector(a, -b.dot(a)).normalize(), c = s0.clone().addScaledVector(nrm, R);
      for (let k = 0; k <= steps; k++) { const f = th * k / steps; add(c.clone().addScaledVector(nrm, -R * Math.cos(f)).addScaledVector(a, R * Math.sin(f)), a.clone().multiplyScalar(Math.cos(f)).addScaledVector(nrm, Math.sin(f))); }
    }
    const e = P.length - 1; add(P[e], P[e].clone().sub(P[e - 1]).normalize());
    return out;
  }
  // uv.x = 圓周、uv.y = 沿程公尺/0.5 → 箭頭大小與管長無關，方向一定跟著 pts 走
  function sweep(pts, r, { bend = r * 2.7, seg = 18, steps = 8, curve = null } = {}) {
    let L;
    if (curve) { const n = curve.n || 20, c = curve.c || curve; let s = 0, prev; L = []; for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n); if (prev) s += p.distanceTo(prev); prev = p; L.push({ p, t: c.getTangentAt(i / n), s }); } } else L = centerline(pts, bend, steps);
    const n = L.length, P = [], N = [], U = [], I = [];
    let ref = Math.abs(L[0].t.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0);
    L.forEach((q, i) => {
      ref = ref.clone().addScaledVector(q.t, -ref.dot(q.t)).normalize(); const bi = q.t.clone().cross(ref);
      for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, nx = ref.clone().multiplyScalar(Math.cos(a)).addScaledVector(bi, Math.sin(a)); P.push(q.p.x + nx.x * r, q.p.y + nx.y * r, q.p.z + nx.z * r); N.push(nx.x, nx.y, nx.z); U.push(k / seg + 0.125, q.s / 0.5); }
      if (i < n - 1) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    return g;
  }

  // ── 管件（局部 +Y 為管軸，+Z 為操作側）──
  const disc = (B, r, t, y = 0) => B.lathe('wsSteel', [[r * 0.98, y - t / 2], [r * 1.68, y - t / 2], [r * 1.72, y - t / 2 + 0.002], [r * 1.72, y + t / 2 - 0.002], [r * 1.68, y + t / 2], [r * 0.98, y + t / 2]], 0, 0, 0, 'y', 40);
  const neck = (B, r, y, s) => { const p = [[r * 1.3, y], [r * 1.26, y + s * r * 0.1], [r * 1.08, y + s * r * 0.42], [r * 1.0, y + s * r * 0.5]]; B.lathe('wsSteel', s > 0 ? p : p.reverse(), 0, 0, 0, 'y', 36); };      // 焊頸
  // 閥件兩端的對接法蘭：閥側盤 + 墊片 + 管側焊頸盤 + 螺栓；y = 接合面、s = 管側方向
  const joint = (B, r, y, s, t = 0.013) => B.at(tf(0, y, 0), b => { disc(b, r, t, -s * (t / 2 + 0.001)); disc(b, r, t, s * (t / 2 + 0.001)); b.cyl('wsBlack', r * 1.5, 0.003, 0, 0, 0, 'y', 24); neck(b, r, s * (t + 0.001), s); b.studs(8, r * 1.43, r * 0.13, t * 2 + 0.002); });
  // 錶盤保持直立：把世界的「上」換算到管件局部座標
  const upright = B => { if (!B.base) return 0; const u = UP.clone().transformDirection(B.base.clone().invert()); return Math.hypot(u.x, u.y) < 0.3 ? 0 : Math.atan2(-u.x, u.y); };
  const lever = (B, mk, r, L, z) => B.box('wsZinc', r * 0.42, L * 0.5, 0.005, 0, L * 0.22, z).box(mk, r * 0.62, L * 0.62, 0.012, 0, L * 0.68, z + 0.003).hex('wsZinc', r * 0.3, 0.012, 0, 0, z + 0.006, 'z');
  const fit = {
    flange(B, r, t = 0.018) { const h = Math.max(0.009, t / 2); [-1, 1].forEach(s => { disc(B, r, h, s * (h / 2 + 0.001)); neck(B, r, s * (h + 0.001), s); }); B.cyl('wsBlack', r * 1.5, 0.003, 0, 0, 0, 'y', 24).studs(8, r * 1.43, r * 0.13, h * 2 + 0.002); },
    // 溝槽式接頭：兩半鑄殼 + 端唇 + 螺栓耳
    coupling(B, r) {
      const h = r * 0.38; B.lathe('wsCast', [[r, -h], [r * 1.13, -h], [r * 1.16, -h * 0.72], [r * 1.24, -h * 0.55], [r * 1.24, h * 0.55], [r * 1.16, h * 0.72], [r * 1.13, h], [r, h]], 0, 0, 0, 'y', 40);
      [-1, 1].forEach(s => { [-1, 1].forEach(q => B.box('wsCast', r * 0.42, h * 1.5, r * 0.2, s * r * 1.36, 0, q * r * 0.13)); B.cyl('wsZinc', r * 0.075, r * 0.95, s * r * 1.4, 0, 0, 'z', 8); [-1, 1].forEach(q => B.hex('wsZinc', r * 0.15, r * 0.12, s * r * 1.4, 0, q * r * 0.3, 'z')); });
    },
    butterfly(B, r, gear = true) {
      [-1, 1].forEach(s => { B.at(tf(0, s * 0.037, 0), b => { disc(b, r, 0.016); neck(b, r, s * 0.008, s); }); });
      B.studs(8, r * 1.43, r * 0.13, 0.09).lathe('wsCast', [[r, -0.028], [r * 1.3, -0.028], [r * 1.36, -0.02], [r * 1.36, 0.02], [r * 1.3, 0.028], [r, 0.028]], 0, 0, 0, 'y', 36);
      B.lathe('wsCast', [[0, r * 1.2], [r * 0.34, r * 1.2], [r * 0.24, r * 1.5], [r * 0.24, r * 2.1], [r * 0.46, r * 2.2], [r * 0.46, r * 2.38], [0, r * 2.38]], 0, 0, 0, 'z', 20);
      if (gear) {      // 蝸輪減速機 + 手輪 + 開度指示
        const z = r * 2.75, xw = r * 1.45; B.box('wsDark', r * 1.05, r * 0.95, r * 0.6, 0, 0, z).cyl('wsDark', r * 0.42, r * 0.16, 0, 0, z + r * 0.36, 'z', 20).cyl('wsYellow', r * 0.3, 0.004, 0, 0, z + r * 0.45, 'z', 18).box('wsBlack', r * 0.09, r * 0.5, 0.004, 0, 0, z + r * 0.48);
        [-1, 1].forEach(a => [-1, 1].forEach(b => B.hex('wsZinc', r * 0.07, 0.006, a * r * 0.42, b * r * 0.37, z + r * 0.32, 'z')));
        B.lathe('wsDark', [[0, r * 0.45], [r * 0.24, r * 0.45], [r * 0.24, r * 0.75], [r * 0.13, r * 0.82], [r * 0.13, r * 1.45], [0, r * 1.45]], 0, 0, z, 'x', 16).tor('wsRed', r * 1.0, r * 0.085, xw, 0, z, 'x', Math.PI * 2, 36).cyl('wsRed', r * 0.22, r * 0.22, xw, 0, z, 'x', 16).hex('wsZinc', r * 0.1, r * 0.3, xw, 0, z, 'x');
        [0, 1, 2].forEach(i => { const a = i * Math.PI * 2 / 3; B.at(tf(xw, 0, z, a, 0, 0), b => b.cyl('wsRed', r * 0.065, r * 0.95, 0, r * 0.5, 0, 'y', 10)); });
        B.cyl('wsBlack', r * 0.07, r * 0.42, xw + r * 0.22, r * 0.95, z, 'x', 10);
      } else {         // 齒盤 + 鎖定手柄
        B.cyl('wsZinc', r * 0.75, 0.005, 0, 0, r * 2.42, 'z', 24).box('wsRed', r * 0.3, r * 1.5, 0.007, 0, r * 0.6, r * 2.62).box('wsRed', r * 0.42, r * 1.7, 0.014, 0, r * 2.0, r * 2.66).box('wsZinc', r * 0.16, r * 0.9, 0.005, 0, r * 1.5, r * 2.86).hex('wsZinc', r * 0.2, 0.012, 0, 0, r * 2.7, 'z');
      }
    },
    ball(B, r) {       // 三片式球閥
      B.lathe('wsSteel', [[r, -r * 0.8], [r * 1.42, -r * 0.8], [r * 1.52, -r * 0.4], [r * 1.52, r * 0.4], [r * 1.42, r * 0.8], [r, r * 0.8]], 0, 0, 0, 'y', 28);
      [-1, 1].forEach(s => B.hex('wsSteel', r * 1.65, r * 0.42, 0, s * r * 1.25, 0).cyl('wsSteel', r * 1.62, r * 0.16, 0, s * r * 0.86, 0, 'y', 24)); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; B.cyl('wsZinc', r * 0.14, r * 2.1, Math.cos(a) * r * 1.46, 0, Math.sin(a) * r * 1.46, 'y', 6); }
      B.lathe('wsSteel', [[0, r * 1.3], [r * 0.6, r * 1.3], [r * 0.6, r * 1.75], [r * 0.34, r * 1.85], [r * 0.34, r * 2.3], [0, r * 2.3]], 0, 0, 0, 'z', 16); lever(B, 'wsRed', r, r * 3.6, r * 2.35);
    },
    gauge(B, r) {      // 盤管 + 針閥 + 充油壓力錶
      const z = r + 0.08; B.cyl('wsSteel', 0.006, 0.07, 0, 0, r + 0.035, 'z', 10).hex('wsBrass', 0.012, 0.014, 0, 0, r + 0.02, 'z').lathe('wsBrass', [[0, r + 0.034], [0.012, r + 0.034], [0.012, r + 0.054], [0, r + 0.054]], 0, 0, 0, 'z', 16).cyl('wsBrass', 0.004, 0.03, 0.017, 0, r + 0.044, 'x', 8).box('wsBlack', 0.005, 0.024, 0.007, 0.032, 0, r + 0.044);
      B.lathe('wsSteel', [[0, z - 0.012], [0.032, z - 0.012], [0.036, z - 0.008], [0.036, z + 0.006], [0.0385, z + 0.008], [0.0385, z + 0.013], [0.036, z + 0.0155], [0.0325, z + 0.0155], [0.0325, z + 0.012], [0, z + 0.012]], 0, 0, 0, 'z', 32).face('wsDial', 0.0322, 0, 0, z + 0.0128, upright(B));
    },
    sensor(B, r) {     // 熱套管 + 接線頭 + 出線
      B.lathe('wsSteel', [[0.013, r * 0.98], [0.013, r + 0.012], [0.008, r + 0.014], [0.008, r + 0.044], [0, r + 0.044]], 0, 0, 0, 'z', 16).hex('wsSteel', 0.0125, 0.01, 0, 0, r + 0.022, 'z');
      B.lathe('wsDark', [[0, r + 0.042], [0.014, r + 0.042], [0.021, r + 0.05], [0.021, r + 0.074], [0, r + 0.074]], 0, 0, 0, 'z', 24).lathe('wsSteel', [[0, r + 0.075], [0.0225, r + 0.075], [0.0225, r + 0.086], [0.019, r + 0.092], [0, r + 0.092]], 0, 0, 0, 'z', 24);
      B.hex('wsZinc', 0.008, 0.012, 0.026, 0, r + 0.061, 'x').cyl('wsBlack', 0.0065, 0.014, 0.038, 0, r + 0.061, 'x', 10);
    },
    flowmeter(B, r) {  // 電磁流量計：分體外殼 + 雙腔轉換器 + 顯示窗
      [-1, 1].forEach(s => joint(B, r, s * 0.09, s, 0.012)); B.lathe('wsPaint', [[r, -0.076], [r * 1.32, -0.076], [r * 1.46, -0.056], [r * 1.46, 0.056], [r * 1.32, 0.076], [r, 0.076]], 0, 0, 0, 'y', 36); [-1, 1].forEach(s => B.tor('wsPaint', r * 1.46, 0.003, 0, s * 0.03, 0));
      const z = r * 1.45; B.cyl('wsPaint', 0.018, 0.05, 0, 0, z + 0.02, 'z', 16).box('wsPaint', 0.05, 0.05, 0.012, 0, 0, z + 0.036).cyl('wsShell', 0.044, 0.08, 0, 0, z + 0.075, 'z', 32).cyl('wsShell', 0.048, 0.016, 0, 0, z + 0.112, 'z', 32).cyl('wsBlack', 0.039, 0.003, 0, 0, z + 0.1205, 'z', 28);
      const a = upright(B); B.at(tf(0, 0, z + 0.1225, 0, 0, a), b => b.box('wsLed', 0.04, 0.003, 0.001, 0, 0.008, 0).box('wsLed', 0.028, 0.003, 0.001, -0.006, -0.002, 0)); [-1, 1].forEach(s => B.hex('wsZinc', 0.01, 0.014, s * 0.05, 0, z + 0.06, 'x').cyl('wsBlack', 0.008, 0.014, s * 0.062, 0, z + 0.06, 'x', 10));
    },
    strainer(B, r) {   // Y 型過濾器
      [-1, 1].forEach(s => joint(B, r, s * 0.11, s, 0.012)); B.lathe('wsCast', [[r, -0.098], [r * 1.3, -0.098], [r * 1.18, -0.075], [r * 1.36, 0], [r * 1.18, 0.075], [r * 1.3, 0.098], [r, 0.098]], 0, 0, 0, 'y', 36);
      B.at(tf(0, -0.03, r * 1.2, Math.PI / 4), b => { b.lathe('wsCast', [[r * 0.98, -0.08], [r * 0.98, 0.058], [r * 1.22, 0.064], [r * 1.22, 0.077], [0, 0.077]], 0, 0, 0, 'z', 32).lathe('wsCast', [[0, 0.079], [r * 1.22, 0.079], [r * 1.22, 0.09], [r * 0.7, 0.096], [0, 0.098]], 0, 0, 0, 'z', 32); b.at(tf(0, 0, 0.078), q => q.studs(6, r * 1.08, r * 0.1, 0.026, 'z')); b.hex('wsBrass', 0.013, 0.014, 0, 0, 0.104, 'z').cyl('wsBrass', 0.008, 0.03, 0, 0, 0.12, 'z', 12); });
    },
    control(B, r) {    // 電動二通閥：球形閥體 + 軛架 + 執行器
      [-1, 1].forEach(s => joint(B, r, s * 0.1, s, 0.012)); B.lathe('wsCast', [[r, -0.088], [r * 1.25, -0.088], [r * 1.2, -0.07], [r * 1.45, -0.035], [r * 1.52, 0], [r * 1.45, 0.035], [r * 1.2, 0.07], [r * 1.25, 0.088], [r, 0.088]], 0, 0, 0, 'y', 36);
      const z = r * 1.5; B.lathe('wsCast', [[0, z - 0.03], [r * 0.7, z - 0.03], [r * 0.7, z + 0.012], [r * 0.95, z + 0.014], [r * 0.95, z + 0.026], [r * 0.35, z + 0.03], [r * 0.35, z + 0.044], [0, z + 0.044]], 0, 0, 0, 'z', 28); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; B.hex('wsZinc', r * 0.1, 0.008, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, z + 0.029, 'z'); }
      B.cyl('wsSteel', 0.007, 0.07, 0, 0, z + 0.07, 'z', 12); [-1, 1].forEach(s => B.box('wsZinc', 0.008, 0.02, 0.08, s * 0.032, 0, z + 0.068)); B.box('wsZinc', 0.076, 0.024, 0.006, 0, 0, z + 0.103);
      B.box('wsOrange', 0.1, 0.12, 0.074, 0, 0, z + 0.143).box('wsBlack', 0.088, 0.108, 0.014, 0, 0, z + 0.185).cyl('wsWhite', 0.018, 0.004, 0, 0.026, z + 0.194, 'z', 20).box('wsRed', 0.004, 0.016, 0.003, 0, 0.032, z + 0.197).cyl('wsDark', 0.009, 0.01, -0.026, -0.03, z + 0.196, 'z', 14); B.box('wsLed', 0.006, 0.006, 0.002, 0.028, -0.03, z + 0.193);
      [-1, 1].forEach(a => [-1, 1].forEach(b => B.cyl('wsZinc', 0.0035, 0.003, a * 0.037, b * 0.047, z + 0.193, 'z', 8))); B.hex('wsZinc', 0.009, 0.014, 0.03, -0.066, z + 0.14, 'y').cyl('wsBlack', 0.007, 0.016, 0.03, -0.08, z + 0.14, 'y', 10);
    },
    aav(B, r) {        // 自動排氣閥
      B.cyl('wsSteel', 0.009, 0.03, 0, 0, r + 0.01, 'z', 12).hex('wsBrass', 0.014, 0.014, 0, 0, r + 0.03, 'z').box('wsRed', 0.006, 0.03, 0.006, 0, 0.018, r + 0.044).cyl('wsBrass', 0.009, 0.02, 0, 0, r + 0.046, 'z', 12);
      B.lathe('wsBrass', [[0, r + 0.054], [0.014, r + 0.054], [0.022, r + 0.062], [0.022, r + 0.092], [0.024, r + 0.094], [0.024, r + 0.102], [0.015, r + 0.116], [0, r + 0.118]], 0, 0, 0, 'z', 24).cyl('wsBlack', 0.007, 0.02, 0, 0, r + 0.126, 'z', 12);
    },
    ubolt(B, r) { [-0.012, 0.012].forEach(y => B.tor('wsZinc', r + 0.005, 0.005, 0, y, 0, 'y')); B.lathe('wsRubber', [[r, -0.024], [r + 0.004, -0.024], [r + 0.004, 0.024], [r, 0.024]], 0, 0, 0, 'y', 28); },
    // 立式管道泵：蝸殼 + 聯軸段 + 變頻馬達；原點 = 管中心，局部 X 為管向、+Z 為接線盒側
    pump(B, r) {
      B.lathe('wsCast', [[0, -0.082], [0.046, -0.082], [0.07, -0.066], [0.088, -0.034], [0.09, 0.012], [0.08, 0.044], [0.08, 0.052], [0.094, 0.054], [0.094, 0.07], [0.05, 0.072], [0.05, 0.1], [0, 0.1]], 0, 0, 0, 'y', 44).cyl('wsCast', r * 1.18, 0.19, 0, 0, 0, 'x', 28); B.at(tf(0, 0.062, 0), b => b.studs(8, 0.087, 0.0055, 0.018));
      B.lathe('wsCast', [[0.045, -0.13], [0.062, -0.13], [0.062, -0.118], [0.042, -0.108], [0.042, -0.075]], 0, 0, 0, 'y', 28).hex('wsBrass', 0.007, 0.012, 0, -0.03, 0.09, 'z');
      for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; B.box('wsCast', 0.026, 0.13, 0.009, Math.cos(a) * 0.064, 0.158, Math.sin(a) * 0.064, 0, -a + Math.PI / 2); }
      B.cyl('wsSteel', 0.012, 0.13, 0, 0.16, 0, 'y', 16).cyl('wsSteel', 0.026, 0.05, 0, 0.165, 0, 'y', 24); [-1, 1].forEach(s => B.hex('wsZinc', 0.004, 0.056, s * 0.016, 0.165, 0.012));
      B.lathe('wsPaint', [[0, 0.222], [0.1, 0.222], [0.1, 0.24], [0.086, 0.25], [0.082, 0.26], [0.082, 0.535], [0.088, 0.54], [0.088, 0.552], [0, 0.552]], 0, 0, 0, 'y', 40); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; B.hex('wsZinc', 0.0055, 0.008, Math.cos(a) * 0.092, 0.245, Math.sin(a) * 0.092); }
      for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2; if (Math.sin(a) > 0.86) continue; B.box('wsPaint', 0.02, 0.265, 0.003, Math.cos(a) * 0.09, 0.4, Math.sin(a) * 0.09, 0, -a); }
      B.lathe('wsDark', [[0.099, 0.525], [0.101, 0.527], [0.101, 0.6], [0.092, 0.618], [0.07, 0.624], [0, 0.624]], 0, 0, 0, 'y', 40); [0.02, 0.036, 0.052, 0.068].forEach(R => B.tor('wsBlack', R, 0.0025, 0, 0.6245, 0));
      B.box('wsDark', 0.085, 0.1, 0.05, 0, 0.42, 0.112).box('wsDark', 0.092, 0.108, 0.012, 0, 0.42, 0.143); [-1, 1].forEach(a => { [-1, 1].forEach(b => B.cyl('wsZinc', 0.004, 0.004, a * 0.039, 0.42 + b * 0.047, 0.15, 'z', 8)); B.hex('wsZinc', 0.01, 0.014, a * 0.02, 0.363, 0.115).cyl('wsBlack', 0.008, 0.016, a * 0.02, 0.35, 0.115, 'y', 10); });
    },
  };
  const put = (B, type, pos, dir, r, face, ...a) => B.at(frame(V(...pos), V(...dir), face && V(...face)), b => fit[type](b, r, ...a));

  // 文字牌：w 公尺寬，px 高由行數決定
  function plate(parent, key, lines, w, pos, ry, { bg = '#f4f6f8', fg = '#111827', accent = null, px = 512, rx = 0 } = {}) {
    const H = 26 + lines.length * 62;
    const m = texMat('wsPlate_' + key, px, H, (g, W) => {
      g.fillStyle = bg; g.fillRect(0, 0, W, H); if (accent) { g.fillStyle = accent; g.fillRect(0, 0, 18, H); }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
      lines.forEach((t, i) => { g.font = `${i ? 600 : 800} ${i ? 38 : 48}px ${FONT}`; g.fillText(t, W / 2 + (accent ? 9 : 0), 13 + 31 + i * 62, W - 50); });
    });
    const o = new THREE.Mesh(memo('pl', () => new THREE.PlaneGeometry(1, 1)), m); o.scale.set(w, w * H / px, 1); o.position.set(...pos); o.rotation.set(rx, ry, 0); parent.add(o); return o;
  }
  return { V, UP, FONT, mat, initMats, canvasTex, texMat, Batch, rboxG, latheG, tf, frame, merge, sweep, centerline, fit, put, plate };
})();
