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
    mat('wsRubber', 0x121417, 0.0, 0.85); mat('wsShell', 0xd5d9dd, 0.25, 0.45); mat('wsCopper', 0xc07840, 0.95, 0.28);
    mat('wsGold', 0xb7a27c, 0.55, 0.42); mat('wsPcb', 0x14472f, 0.1, 0.7); mat('wsBrass', 0xc9a24a, 0.85, 0.3);
    mat('wsBlue', 0x1769c2, 0.25, 0.4); mat('wsRed', 0xc22f2a, 0.25, 0.4); mat('wsGreen', 0x2f8f4e, 0.25, 0.45);
    mat('wsFwsS', 0x1f9a8a, 0.25, 0.4); mat('wsFwsR', 0xd2762a, 0.25, 0.4);
    mat('wsOrange', 0xf06a12, 0.15, 0.45); mat('wsYellow', 0xe6c21c, 0.05, 0.5); mat('wsWhite', 0xeef0f2, 0.1, 0.5);
    mat('wsPaint', 0x2d6f9e, 0.3, 0.45); mat('wsHoseB', 0x1b2a3d, 0.05, 0.7); mat('wsHoseR', 0x3a1f20, 0.05, 0.7);
    mat('wsClear', 0xdfeaf2, 0.0, 0.05, { transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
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

  // ── 合併批次：同材質的零件合成一個 mesh，壓低 draw call ──
  class Batch {
    constructor() { this.g = {}; this.base = null; }
    put(mk, geo, m) {
      const mm = this.base ? this.base.clone().multiply(m) : m;
      (this.g[mk] = this.g[mk] || []).push([geo, mm]); return this;
    }
    at(m, fn) { const old = this.base; this.base = old ? old.clone().multiply(m) : m; fn(this); this.base = old; return this; }
    box(mk, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.put(mk, memo('box', () => new THREE.BoxGeometry(1, 1, 1)), tf(x, y, z, rx, ry, rz, w, h, d)); }
    cyl(mk, r, h, x, y, z, axis = 'y', seg = 16, r2 = r) {
      const geo = memo(`cyl${(r2 / r).toFixed(3)},${seg}`, () => new THREE.CylinderGeometry(r2 / r, 1, 1, seg));
      return this.put(mk, geo, tf(x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0, r, h, r));
    }
    sph(mk, r, x, y, z, sy = 1) { return this.put(mk, memo('sph', () => new THREE.SphereGeometry(1, 16, 10)), tf(x, y, z, 0, 0, 0, r, r * sy, r)); }
    tor(mk, r, t, x, y, z, axis = 'y', arc = Math.PI * 2, seg = 24) {
      const geo = memo(`tor${(t / r).toFixed(3)},${arc.toFixed(2)},${seg}`, () => new THREE.TorusGeometry(1, t / r, 8, seg, arc));
      return this.put(mk, geo, tf(x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0, r, r, r));
    }
    plane(mk, w, h, x, y, z, ry = 0, rx = 0) { return this.put(mk, memo('pl', () => new THREE.PlaneGeometry(1, 1)), tf(x, y, z, rx, ry, 0, w, h, 1)); }
    geo(mk, g) { return this.put(mk, g, new THREE.Matrix4()); }
    pipe(mk, pts, r, opt) { const g = sweep(pts, r, opt); this.geo(mk, g); if (opt && opt.flow) this.geo('wsFlow', sweep(pts, r + 0.003, opt)); return this; }
    geos() { const o = {}; Object.keys(this.g).forEach(k => { o[k] = merge(this.g[k]); }); return o; }
    build(parent, { shadow = true } = {}) {
      const out = {};
      Object.entries(this.geos()).forEach(([k, g]) => {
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
  const fit = {
    flange(B, r, t = 0.018) { B.cyl('wsSteel', r * 1.72, t, 0, 0, 0, 'y', 28); for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; B.cyl('wsZinc', r * 0.13, t + 0.022, Math.cos(a) * r * 1.42, 0, Math.sin(a) * r * 1.42, 'y', 6); } },
    coupling(B, r) { B.cyl('wsCast', r * 1.2, r * 0.75, 0, 0, 0, 'y', 22); [-1, 1].forEach(s => B.box('wsCast', r * 0.35, r * 0.45, r * 0.5, s * r * 1.3, 0, 0).cyl('wsZinc', r * 0.1, r * 0.75, s * r * 1.32, 0, 0, 'z', 6)); },
    butterfly(B, r, gear = true) {
      [-1, 1].forEach(s => B.at(tf(0, s * 0.037, 0), b => fit.flange(b, r, 0.018)));
      B.cyl('wsCast', r * 1.42, 0.054, 0, 0, 0, 'y', 26).cyl('wsCast', r * 0.3, r * 1.3, 0, 0, r * 1.9, 'z', 12);
      if (gear) { B.box('wsDark', r * 1.1, r * 0.95, r * 0.7, 0, 0, r * 2.75).cyl('wsDark', r * 0.14, r * 1.0, r * 0.95, 0, r * 2.75, 'x', 8).tor('wsRed', r * 1.0, r * 0.1, r * 1.45, 0, r * 2.75, 'x'); [0, 1].forEach(i => B.box('wsRed', r * 0.1, i ? r * 1.9 : r * 0.12, i ? r * 0.12 : r * 1.9, r * 1.45, 0, r * 2.75)); }
      else B.box('wsRed', r * 0.3, r * 3.2, 0.01, 0, r * 1.1, r * 2.6);
    },
    ball(B, r) { B.cyl('wsSteel', r * 1.45, r * 2.1, 0, 0, 0, 'y', 14); [-1, 1].forEach(s => B.cyl('wsSteel', r * 1.65, r * 0.45, 0, s * r * 1.25, 0, 'y', 6)); B.cyl('wsZinc', r * 0.35, r * 1.2, 0, 0, r * 1.8, 'z', 8).box('wsRed', r * 0.6, r * 3.6, r * 0.18, 0, r * 1.3, r * 2.35); },
    gauge(B, r) { B.cyl('wsSteel', 0.006, 0.07, 0, 0, r + 0.035, 'z', 8).cyl('wsBrass', 0.011, 0.03, 0, 0, r + 0.045, 'z', 6).cyl('wsDark', 0.036, 0.022, 0, 0, r + 0.08, 'z', 22).cyl('wsWhite', 0.031, 0.004, 0, 0, r + 0.0925, 'z', 22).box('wsRed', 0.003, 0.026, 0.002, 0.004, 0.008, r + 0.0955, 0, 0, -0.5); },
    sensor(B, r) { B.cyl('wsSteel', 0.009, 0.05, 0, 0, r + 0.02, 'z', 8).cyl('wsDark', 0.02, 0.05, 0, 0, r + 0.06, 'z', 12).cyl('wsSteel', 0.022, 0.012, 0, 0, r + 0.088, 'z', 12); },
    flowmeter(B, r) { [-1, 1].forEach(s => B.at(tf(0, s * 0.09, 0), b => fit.flange(b, r, 0.016))); B.cyl('wsPaint', r * 1.45, 0.15, 0, 0, 0, 'y', 24).cyl('wsPaint', 0.02, 0.06, 0, 0, r * 1.45 + 0.02, 'z', 10).box('wsShell', 0.09, 0.09, 0.06, 0, 0, r * 1.45 + 0.07).box('wsBlack', 0.06, 0.035, 0.004, 0, 0.012, r * 1.45 + 0.101); },
    strainer(B, r) { [-1, 1].forEach(s => B.at(tf(0, s * 0.11, 0), b => fit.flange(b, r, 0.016))); B.cyl('wsCast', r * 1.25, 0.2, 0, 0, 0, 'y', 20); B.at(tf(0, -0.03, r * 1.2, Math.PI / 4), b => { b.cyl('wsCast', r * 0.95, 0.16, 0, 0, 0.0, 'z', 18).cyl('wsCast', r * 1.2, 0.018, 0, 0, 0.085, 'z', 18); b.cyl('wsBrass', 0.01, 0.04, 0, 0, 0.11, 'z', 8); }); },
    control(B, r) { [-1, 1].forEach(s => B.at(tf(0, s * 0.1, 0), b => fit.flange(b, r, 0.016))); B.sph('wsCast', r * 1.45, 0, 0, 0, 1.05).cyl('wsCast', r * 0.75, 0.07, 0, 0, r * 1.5, 'z', 16).cyl('wsSteel', 0.01, 0.07, 0, 0, r * 1.5 + 0.06, 'z', 8); [-1, 1].forEach(s => B.box('wsZinc', 0.01, 0.014, 0.08, s * 0.03, 0, r * 1.5 + 0.07)); B.box('wsOrange', 0.1, 0.12, 0.09, 0, 0, r * 1.5 + 0.15).box('wsBlack', 0.102, 0.02, 0.092, 0, 0.03, r * 1.5 + 0.15); },
    aav(B, r) { B.cyl('wsSteel', 0.009, 0.05, 0, 0, r + 0.02, 'z', 8); B.box('wsBrass', 0.022, 0.022, 0.03, 0, 0, r + 0.05).cyl('wsBrass', 0.022, 0.06, 0, 0, r + 0.09, 'z', 14).cyl('wsBlack', 0.008, 0.02, 0, 0, r + 0.128, 'z', 8); },
    ubolt(B, r) { B.tor('wsZinc', r + 0.006, 0.006, 0, 0, 0, 'y'); },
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
  return { V, UP, FONT, mat, initMats, canvasTex, texMat, Batch, tf, frame, merge, sweep, centerline, fit, put, plate };
})();
