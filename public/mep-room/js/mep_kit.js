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

  // 前開式箱體：局部 +z 為正面、底面 y=0。door: 'solid' | 'glass' | null；inner(g, zBack) 畫內部元件
  function cabinet({ w, h = 2.2, d, mat, door = 'solid', doorMat, accent, inner, vents = true, plinth = 0.1 }) {
    const g = new THREE.Group(), t = 0.03, rec = door ? 0.2 : 0;
    box(g, w, plinth, d - 0.06, M.base(), 0, plinth / 2, 0);
    box(g, w, h, d - rec, mat, 0, plinth + h / 2, -rec / 2);
    const zf = d / 2, yb = plinth;
    if (door) {
      [-1, 1].forEach(s => box(g, t, h, rec, mat, s * (w / 2 - t / 2), yb + h / 2, zf - rec / 2));
      [yb + t / 2, yb + h - t / 2].forEach(y => box(g, w, t, rec, mat, 0, y, zf - rec / 2));
      box(g, w - 2 * t, h - 2 * t, 0.006, M.dark(), 0, yb + h / 2, zf - rec + 0.005, false);
      if (inner) inner(g, zf - rec + 0.01, yb, h);
      const pv = new THREE.Group(); pv.position.set(-w / 2 + 0.01, yb + h / 2, zf + 0.012); g.add(pv);
      const dw = w - 0.03, dh = h - 0.04, dm = doorMat || mat;
      if (door === 'glass') {
        const f = 0.05;
        [-1, 1].forEach(s => { box(pv, f, dh, 0.025, dm, dw / 2 + s * (dw / 2 - f / 2), 0, 0); box(pv, dw, f, 0.025, dm, dw / 2, s * (dh / 2 - f / 2), 0); });
        const gl = box(pv, dw - 2 * f, dh - 2 * f, 0.008, M.glass(), dw / 2, 0, 0, false); gl.castShadow = false;
      } else {
        box(pv, dw, dh, 0.025, dm, dw / 2, 0, 0);
        if (vents) for (let i = 0; i < 5; i++) box(pv, dw * 0.6, 0.012, 0.006, M.rubber(), dw / 2, -dh / 2 + 0.12 + i * 0.03, 0.015, false);
      }
      box(pv, 0.025, 0.22, 0.03, M.metal(), dw - 0.05, 0, 0.025);
      g.door = pv; g.doorW = dw;
    }
    if (accent) box(g, w, 0.045, 0.012, accent, 0, yb + h - 0.05, zf + 0.032, false);
    g.size = { w, h: h + plinth, d };
    return g;
  }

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
  return { V, M, led, std, box, cyl, add, boxG, cylG, canvasTex, plate, sprite, cabinet, run, flowMat, scaleV, setFlow, animateFlow, CEIL, FONT };
})();
