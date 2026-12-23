/* Cleanroom Master Pro — 3D section view (three.js, lazy-loaded) with live airflow particles */

const V3D = {
  mode: '2d',
  loading: null,
  renderer: null, scene: null, camera: null, controls: null,
  group: null, particles: null, paths: [], sig: '',
  running: false, last: 0, ro: null, speed: 1,
  cut: true, clip: null
};

const THREE_SRC = [
  'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'
];

function loadThree() {
  if (window.THREE && THREE.OrbitControls) return Promise.resolve();
  if (V3D.loading) return V3D.loading;
  const load = src => new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error(src));
    document.head.appendChild(s);
  });
  V3D.loading = load(THREE_SRC[0]).then(() => load(THREE_SRC[1]));
  V3D.loading.catch(() => { V3D.loading = null; });
  return V3D.loading;
}

/* ---------- View switch (2D SVG / 3D) ---------- */
function setSchematicView(mode) {
  V3D.mode = mode === '3d' ? '3d' : '2d';
  try { localStorage.setItem('crm.sectionView', V3D.mode); } catch (e) {}
  document.querySelectorAll('#viewSeg button').forEach(b => b.classList.toggle('active', b.dataset.v === V3D.mode));
  const card = $('roomSchematic')?.closest('.ov-card');
  if (card) card.dataset.view = V3D.mode;
  if (V3D.mode === '3d') {
    $('room3d')?.classList.add('is-loading');
    loadThree().then(() => {
      $('room3d')?.classList.remove('is-loading');
      const r = getRoom();
      if (r) renderRoom3D(r, calcRoom(r));
    }).catch(() => {
      $('room3d')?.classList.remove('is-loading');
      showToast('3D 元件載入失敗（需要網路），已切回 2D 剖面');
      setSchematicView('2d');
    });
  } else {
    stopLoop3D();
  }
}

/* ---------- Scene ---------- */
function init3D(host) {
  if (V3D.renderer) return true;
  try {
    V3D.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    showToast('此瀏覽器不支援 WebGL，已切回 2D 剖面');
    setSchematicView('2d');
    return false;
  }
  V3D.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  V3D.renderer.outputEncoding = THREE.sRGBEncoding;
  V3D.renderer.localClippingEnabled = true;
  V3D.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  host.querySelector('.v3d-canvas').appendChild(V3D.renderer.domElement);

  V3D.scene = new THREE.Scene();
  V3D.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 500);
  V3D.controls = new THREE.OrbitControls(V3D.camera, V3D.renderer.domElement);
  V3D.controls.enableDamping = true;
  V3D.controls.dampingFactor = 0.08;
  V3D.controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  V3D.controls.autoRotateSpeed = 0.5;
  V3D.controls.maxPolarAngle = Math.PI * 0.49;
  V3D.controls.addEventListener('start', () => { V3D.controls.autoRotate = false; });

  V3D.scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe5ee, 0.95));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55);
  sun.position.set(12, 30, 18);
  V3D.scene.add(sun);

  const resize = () => {
    const w = host.clientWidth;
    if (!w) return;
    const h = Math.round(w * 0.58);
    V3D.renderer.setSize(w, h);
    V3D.camera.aspect = w / h;
    V3D.camera.updateProjectionMatrix();
  };
  V3D.ro = new ResizeObserver(resize);
  V3D.ro.observe(host);
  resize();
  return true;
}

function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}

function textSprite(text, color, scale) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const fs = 56;
  ctx.font = '600 ' + fs + 'px "IBM Plex Sans", "Noto Sans TC", sans-serif';
  const w = Math.ceil(ctx.measureText(text).width) + 36;
  cv.width = w; cv.height = fs + 30;
  ctx.font = '600 ' + fs + 'px "IBM Plex Sans", "Noto Sans TC", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const rr = 14;
  ctx.beginPath();
  ctx.moveTo(rr, 0); ctx.arcTo(w, 0, w, cv.height, rr); ctx.arcTo(w, cv.height, 0, cv.height, rr);
  ctx.arcTo(0, cv.height, 0, 0, rr); ctx.arcTo(0, 0, w, 0, rr); ctx.fill();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 18, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.encoding = THREE.sRGBEncoding;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const s = scale || 0.9;
  sp.scale.set(s * w / cv.height, s, 1);
  sp.renderOrder = 10;
  return sp;
}

function roomGeometry3D(r, c) {
  const A = Math.max(num(r.area, 0), 4);
  const L = Math.sqrt(A * 1.6), W = A / L;
  const H = Math.max(num(r.height, 3), 2);
  const lay = roomLayout(r);
  const cell = { '1.44': [1.2, 1.2], '2.16': [1.8, 1.2], '0.72': [1.2, 0.6], '0.36': [0.6, 0.6] }[r.ffu?.size ?? r.ffuSize ?? '1.44'] || [1.2, 1.2];
  return {
    A, L, W, H, lay, cell,
    plH: 1.2, subH: lay.ret === 'floor' ? 0.9 : 0, chW: 0.9,
    isUdf: r.flowRegime === 'UDF',
    ffuQty: Math.max(0, Math.round(num(r.ffu?.qty ?? r.ffuQty, 0))),
    tools: (r.tools || []).reduce((n, t) => n + Math.max(0, Math.round(num(t.qty, 1))), 0)
  };
}

function build3D(r, c) {
  const g = roomGeometry3D(r, c);
  const { L, W, H, plH, subH, chW, lay, cell } = g;
  const sides = lay.ret === 'ceiling' ? [] : (lay.sides === 'both' ? [1, -1] : [1]);
  const grp = new THREE.Group();

  const mat = (color, opacity, extra) => new THREE.MeshStandardMaterial(Object.assign({
    color, transparent: opacity < 1, opacity, roughness: 0.85, metalness: 0.0,
    side: THREE.DoubleSide, depthWrite: opacity >= 1
  }, extra || {}));
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x2a3242, transparent: true, opacity: 0.55 });
  const boxAt = (w, h, d, x, y, z, m, edges) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    grp.add(mesh);
    if (edges) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      e.position.copy(mesh.position);
      grp.add(e);
    }
    return mesh;
  };

  // Envelope pieces
  const xMinOuter = -L / 2 - (sides.includes(-1) ? chW : 0);
  const xMaxOuter = L / 2 + (sides.includes(1) ? chW : 0);
  boxAt(L, H, W, 0, H / 2, 0, mat(0xdde6f6, 0.07), true);                                  // room air
  boxAt(xMaxOuter - xMinOuter, plH, W, (xMaxOuter + xMinOuter) / 2, H + plH / 2, 0, mat(0xbfd0f2, 0.16), true); // plenum
  if (subH) boxAt(xMaxOuter - xMinOuter, subH, W, (xMaxOuter + xMinOuter) / 2, -subH / 2, 0, mat(0xf3d9b4, 0.22), true);
  sides.forEach(s => boxAt(chW, H, W, s * (L / 2 + chW / 2), H / 2, 0, mat(0xf2dcc0, 0.2), true));

  // Floor: perforated raised floor or slab
  const floorMat = subH
    ? new THREE.MeshStandardMaterial({ color: 0xcfd5de, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    : new THREE.MeshStandardMaterial({ color: 0xe6e9ee, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  grp.add(floor);
  const grid = new THREE.GridHelper(Math.max(L, W), Math.round(Math.max(L, W) / 0.6), 0x9aa6b8, 0xc6ccd6);
  grid.scale.set(L / Math.max(L, W), 1, W / Math.max(L, W));
  grid.position.y = 0.01;
  grid.material.transparent = true; grid.material.opacity = subH ? 0.6 : 0.3;
  grp.add(grid);

  // Ceiling grid cells → FFUs spread evenly to match coverage (+ return grilles for ceiling return)
  const nx = Math.max(1, Math.floor(L / cell[0])), nz = Math.max(1, Math.floor(W / cell[1]));
  const N = nx * nz;
  const nF = Math.min(N, g.ffuQty);
  const ffuCells = [], grilleCells = [];
  let k = 0;
  for (let i = 0; i < N; i++) {
    const take = Math.floor((i + 1) * nF / N) > Math.floor(i * nF / N);
    const cx = -L / 2 + (L - nx * cell[0]) / 2 + (i % nx + 0.5) * cell[0];
    const cz = -W / 2 + (W - nz * cell[1]) / 2 + (Math.floor(i / nx) + 0.5) * cell[1];
    if (take) ffuCells.push([cx, cz]);
    else if (lay.ret === 'ceiling' && (k++ % 2 === 0)) grilleCells.push([cx, cz]);
  }
  if (lay.ret === 'ceiling' && !grilleCells.length && ffuCells.length > 4) {
    for (let i = 3; i < ffuCells.length; i += 4) grilleCells.push(ffuCells.splice(i, 1)[0]);
  }
  const ffuGeo = new THREE.BoxGeometry(cell[0] * 0.92, 0.12, cell[1] * 0.92);
  const ffuMesh = new THREE.InstancedMesh(ffuGeo, new THREE.MeshStandardMaterial({ color: 0x22335e, emissive: 0x1b3a8a, emissiveIntensity: 0.25, roughness: 0.6 }), Math.max(1, ffuCells.length));
  const m4 = new THREE.Matrix4();
  ffuCells.forEach(([x, z], i) => { m4.makeTranslation(x, H - 0.03, z); ffuMesh.setMatrixAt(i, m4); });
  ffuMesh.count = ffuCells.length;
  grp.add(ffuMesh);
  if (grilleCells.length) {
    const gm = new THREE.InstancedMesh(new THREE.BoxGeometry(cell[0] * 0.9, 0.05, cell[1] * 0.9),
      new THREE.MeshStandardMaterial({ color: 0xc7741a, transparent: true, opacity: 0.55 }), grilleCells.length);
    grilleCells.forEach(([x, z], i) => { m4.makeTranslation(x, H - 0.01, z); gm.setMatrixAt(i, m4); });
    grp.add(gm);
  }
  // Wall return grilles
  if (lay.ret === 'wall') sides.forEach(s => {
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, 0.6), new THREE.MeshStandardMaterial({ color: 0xc7741a, transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
    gr.rotation.y = Math.PI / 2;
    gr.position.set(s * L / 2, 0.4, 0);
    grp.add(gr);
  });

  // Process tools (count capped for readability)
  const nT = Math.min(g.tools, 24);
  if (nT) {
    const tm = new THREE.MeshStandardMaterial({ color: 0xb9c0cb, roughness: 0.7, emissive: 0xc7741a, emissiveIntensity: 0.06 });
    const cols = Math.ceil(Math.sqrt(nT * L / W)), rows = Math.ceil(nT / cols);
    for (let i = 0; i < nT; i++) {
      const tx = -L / 2 + (L / (cols + 1)) * (i % cols + 1);
      const tz = -W / 2 + (W / (rows + 1)) * (Math.floor(i / cols) + 1);
      boxAt(Math.min(1.6, L / cols * 0.5), 1.5, Math.min(1.1, W / rows * 0.5), tx, 0.75, tz, tm, false);
    }
  }

  // DCC coils
  const coilTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const x = cv.getContext('2d'); x.fillStyle = '#d8efeb'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#0e8a7e'; for (let i = 0; i < 64; i += 6) x.fillRect(i, 0, 2, 64);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 2); return t;
  })();
  const coilOk = c.dtCoilOk && c.approachOk && !c.chwsCondense;
  const coilMat = new THREE.MeshStandardMaterial({ map: coilTex, emissive: coilOk ? 0x0e8a7e : 0xb86a0c, emissiveIntensity: 0.18 });
  const coils = [];
  if (lay.dcc === 'chase') sides.forEach(s => coils.push(boxAt(chW * 0.7, 1.0, W * 0.9, s * (L / 2 + chW / 2), H * 0.62, 0, coilMat, true)));
  if (lay.dcc === 'subfloor') sides.forEach(s => coils.push(boxAt(0.35, subH * 0.8, W * 0.9, s * (L / 2 - 0.35), -subH / 2, 0, coilMat, true)));
  if (lay.dcc === 'plenum') {
    if (sides.length) sides.forEach(s => coils.push(boxAt(0.35, plH * 0.8, W * 0.9, s * (L / 2 - 0.4), H + plH / 2, 0, coilMat, true)));
    else coils.push(boxAt(L * 0.35, 0.3, W * 0.85, 0, H + plH * 0.6, 0, coilMat, true));
  }

  // MAU and exhaust ducts
  const duct = (color, from, to, rad) => {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    cyl.position.copy(from).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    grp.add(cyl);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad * 1.8, rad * 3, 20), new THREE.MeshStandardMaterial({ color }));
    cone.position.copy(to);
    cone.quaternion.copy(cyl.quaternion);
    grp.add(cone);
  };
  const mauX = -L * 0.25;
  duct(0x3f7d4e, new THREE.Vector3(mauX, H + plH + 2.2, -W * 0.25), new THREE.Vector3(mauX, H + plH + 0.15, -W * 0.25), 0.28);
  const exhX = -L / 2 - (sides.includes(-1) ? chW : 0);
  duct(0x6b6a66, new THREE.Vector3(exhX + 0.05, H * 0.55, W * 0.2), new THREE.Vector3(exhX - 2.2, H * 0.55, W * 0.2), 0.22);

  // Labels
  const lab = (t, col, x, y, z, s) => { const sp = textSprite(t, col, s); sp.position.set(x, y, z); grp.add(sp); };
  const span = Math.max(L, W);
  const ls = Math.max(0.5, span * 0.034);
  lab('MAU ' + fmtD(c.mau, 'airflow', 0) + ' ' + u('airflow'), '#3f7d4e', mauX, H + plH + 2.6, -W * 0.25, ls);
  lab('EXH ' + fmtD(c.toolExhaust + c.baseExhaust, 'airflow', 0), '#55534e', exhX - 2.4, H * 0.55 + 0.7, W * 0.2, ls);
  lab('FFU × ' + g.ffuQty + ' · ' + fmtD(num(r.ffu?.v ?? r.ffuV, 0.4), 'vel', 2) + ' ' + u('vel'), '#2f5fd0', -L * 0.12, H + plH + 0.55, 0, ls);
  if (coils[0]) {
    const cp = coils[0].position;
    const lx = Math.abs(cp.x) < 0.5 ? L * 0.3 : cp.x * 0.72;          // centre plenum coil: keep clear of the FFU label
    lab('DCC · ' + DCC_LOCS[lay.dcc] + ' · ΔT ' + fmtD(c.dtCoil, 'dt', 1), coilOk ? '#0e7c72' : '#9a5806', lx, cp.y + 1.1, 0, ls);
  }
  lab(fmtD(c.totalHeat, 'heat', 0) + ' ' + u('heat'), '#131821', 0, H * 0.55, 0, ls * 1.3);

  return { grp, g, sides, ffuCells, grilleCells };
}

/* ---------- Particle loop paths ---------- */
function buildPaths3D(b) {
  const { g, sides, ffuCells, grilleCells } = b;
  const { L, W, H, plH, subH, chW, lay } = g;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rnd = (a, z) => a + Math.random() * (z - a);
  const paths = [];
  const nP = Math.min(1600, Math.max(400, ffuCells.length * 10));
  const yPl = H + plH * 0.55;
  for (let i = 0; i < nP && ffuCells.length; i++) {
    const [fx, fz] = ffuCells[i % ffuCells.length];
    const x0 = fx + rnd(-0.4, 0.4), z0 = fz + rnd(-0.4, 0.4);
    const pts = [V(x0, H - 0.1, z0)];
    // supply into the room
    let x1 = x0, z1 = z0;
    if (!g.isUdf) {
      x1 = Math.max(-L / 2 + 0.3, Math.min(L / 2 - 0.3, x0 + rnd(-2.5, 2.5)));
      z1 = Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, z0 + rnd(-2.5, 2.5)));
      pts.push(V((x0 + x1) / 2 + rnd(-0.6, 0.6), H * 0.55, (z0 + z1) / 2));
    }
    const roomEnd = pts.length;
    const side = sides.length ? (sides.length === 2 ? (x1 >= 0 ? 1 : -1) : sides[0]) : 0;
    const wallX = side * L / 2, chX = side * (L / 2 + chW / 2);
    let coilIdx = -1;
    if (lay.ret === 'floor') {
      pts.push(V(x1, 0.25, z1), V(x1, -subH * 0.5, z1));
      if (lay.dcc === 'subfloor') { pts.push(V(side * (L / 2 - 0.35), -subH * 0.5, z1)); coilIdx = pts.length - 1; }
      pts.push(V(chX, -subH * 0.5, z1));
    } else if (lay.ret === 'wall') {
      pts.push(V(x1, 0.5, z1), V(wallX, 0.4, z1), V(chX, 0.4, z1));
    } else {
      const [gx, gz] = grilleCells.length ? grilleCells[i % grilleCells.length] : [0, 0];
      pts.push(V(x1, 0.6, z1), V(gx, H * 0.45, gz), V(gx, H, gz), V(gx, yPl, gz));
      if (lay.dcc === 'plenum') { pts.push(V(0, yPl, gz)); coilIdx = pts.length - 1; }
    }
    if (side) {
      if (lay.dcc === 'chase') { pts.push(V(chX, H * 0.62, z1)); coilIdx = pts.length - 1; }
      pts.push(V(chX, yPl, z1));
      if (lay.dcc === 'plenum') { pts.push(V(side * (L / 2 - 0.4), yPl, z1)); coilIdx = pts.length - 1; }
    }
    pts.push(V(x0, yPl, z0), V(x0, H - 0.1, z0));
    // cumulative lengths
    const cum = [0];
    for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + pts[j].distanceTo(pts[j - 1]));
    paths.push({ pts, cum, len: cum[cum.length - 1], u: Math.random(), roomEnd, coilIdx: coilIdx < 0 ? roomEnd + 1 : coilIdx });
  }
  return paths;
}

const C_SUP = [0.184, 0.373, 0.816], C_WARM = [0.78, 0.455, 0.102];
function stepParticles3D(dt) {
  const P = V3D.particles;
  if (!P) return;
  const pos = P.geometry.attributes.position.array;
  const col = P.geometry.attributes.color.array;
  V3D.paths.forEach((p, i) => {
    p.u = (p.u + dt * V3D.speed / p.len) % 1;
    const s = p.u * p.len;
    let j = 1;
    while (j < p.cum.length - 1 && p.cum[j] < s) j++;
    const a = p.pts[j - 1], b = p.pts[j];
    const f = (s - p.cum[j - 1]) / Math.max(1e-6, p.cum[j] - p.cum[j - 1]);
    pos[i * 3] = a.x + (b.x - a.x) * f;
    pos[i * 3 + 1] = a.y + (b.y - a.y) * f;
    pos[i * 3 + 2] = a.z + (b.z - a.z) * f;
    // colour: supply warms through the room, return is warm, cooled again after the coil
    let w;
    if (j <= p.roomEnd) w = 0.9 * s / Math.max(1e-6, p.cum[p.roomEnd]);
    else w = j <= p.coilIdx ? 1 : 0;
    col[i * 3] = C_SUP[0] + (C_WARM[0] - C_SUP[0]) * w;
    col[i * 3 + 1] = C_SUP[1] + (C_WARM[1] - C_SUP[1]) * w;
    col[i * 3 + 2] = C_SUP[2] + (C_WARM[2] - C_SUP[2]) * w;
  });
  P.geometry.attributes.position.needsUpdate = true;
  P.geometry.attributes.color.needsUpdate = true;
}

/* ---------- Entry point (called from refreshRoomUI) ---------- */
function renderRoom3D(r, c) {
  if (V3D.mode !== '3d' || !window.THREE || !THREE.OrbitControls) return;
  const host = $('room3d');
  if (!host || !init3D(host)) return;

  const g = roomGeometry3D(r, c);
  const sig = JSON.stringify([r.id, g.A, g.H, g.cell, g.isUdf, g.lay, g.ffuQty, g.tools, c.dtCoilOk && c.approachOk && !c.chwsCondense,
    Math.round(c.mau), Math.round(c.totalHeat), Math.round(c.dtCoil * 10), currentUnitSystem]);
  if (sig !== V3D.sig) {
    const firstForRoom = !V3D.sig || JSON.parse(V3D.sig)[0] !== r.id;
    V3D.sig = sig;
    if (V3D.group) { V3D.scene.remove(V3D.group); disposeGroup(V3D.group); }
    const built = build3D(r, c);
    V3D.group = built.grp;
    V3D.paths = buildPaths3D(built);
    const n = V3D.paths.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const dot = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 32;
      const x = cv.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(cv);
    })();
    V3D.particles = new THREE.Points(geo, new THREE.PointsMaterial({
      size: Math.max(0.16, Math.min(0.42, Math.max(g.L, g.W) * 0.018)), map: dot, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false
    }));
    V3D.group.add(V3D.particles);
    V3D.scene.add(V3D.group);
    V3D.clip.constant = g.W * 0.08;          // keep the back part of the room: z <= 0.08·W
    applyCut3D();
    // Visual speed scales with the FFU face velocity
    V3D.speed = 1.6 * Math.max(0.3, num(r.ffu?.v ?? r.ffuV, 0.4)) / 0.45;
    stepParticles3D(0);
    if (firstForRoom) {
      const span = Math.max(g.L, g.W);
      // Look at the cut face almost horizontally from mid-height; distance fits sub-floor + room + plenum
      const secH = g.H + g.plH + g.subH;
      const dist = Math.max(secH * 2.3, (g.L + 2 * g.chW) * 0.86);
      V3D.camera.position.set(dist * 0.1, g.H * 0.55 + dist * 0.13, g.W * 0.08 + dist);
      V3D.controls.target.set(0, (g.H + g.plH - g.subH) / 2 * 0.85, -g.W * 0.12);
      V3D.controls.update();
    }
  }

  const info = $('v3dInfo');
  if (info) info.innerHTML =
    '<span>ISO ' + esc(String(r.isoGrade)) + ' · ' + (g.isUdf ? 'UDF' : 'NUDF') + '</span>' +
    '<span>' + fmtD(g.A, 'area', 0) + ' ' + u('area') + ' · H ' + fmtD(g.H, 'len', 1) + ' ' + u('len') + '</span>' +
    '<span class="v3d-sup">T<sub>SA</sub> ' + fmtD(c.t_supply_calc, 'temp', 1) + '</span>' +
    '<span class="v3d-ret">T<sub>RA</sub> ' + fmtD(c.tReturn, 'temp', 1) + '</span>';
  startLoop3D();
}

// Section cut: clip away the front of the building so the airflow inside is visible
function applyCut3D() {
  if (!V3D.group) return;
  V3D.group.traverse(o => {
    if (!o.material || o.isSprite) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      m.clippingPlanes = V3D.cut ? [V3D.clip] : [];
      m.needsUpdate = true;
    });
  });
  document.querySelectorAll('#v3dCut').forEach(b => b.classList.toggle('active', V3D.cut));
}

function toggleCut3D() {
  V3D.cut = !V3D.cut;
  applyCut3D();
}

function startLoop3D() {
  if (V3D.running) return;
  V3D.running = true;
  V3D.last = performance.now();
  const tick = now => {
    if (!V3D.running) return;
    const host = $('room3d');
    const visible = V3D.mode === '3d' && host && host.offsetParent !== null && !document.hidden;
    if (!visible) { V3D.running = false; return; }
    const dt = Math.min(0.05, (now - V3D.last) / 1000);
    V3D.last = now;
    stepParticles3D(dt);
    V3D.controls.update();
    V3D.renderer.render(V3D.scene, V3D.camera);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function stopLoop3D() { V3D.running = false; }

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && V3D.mode === '3d' && V3D.renderer) startLoop3D();
});

// Restore the last chosen view
(function initView3D() {
  let saved = '3d';
  try { saved = localStorage.getItem('crm.sectionView') || '3d'; } catch (e) {}
  window.addEventListener('load', () => setTimeout(() => setSchematicView(saved), 0));
})();
