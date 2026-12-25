// ═══════════════════════════════════════════════════════════════════
// 管路/配件幾何工具 (THREE r128)
// - 直管 + 長半徑彎頭 (1.5D)，法蘭含螺栓 (InstancedMesh)
// - 配件由 PlantParts 建模、同規格共用範本；finalize() 將管路合併成少數網格
// - 蝶閥(手動/電動)、止回閥、Y 型過濾器、防震軟管、同心/偏心大小頭
// - 吊架/落地支架自動配置，管線干涉檢查
// ═══════════════════════════════════════════════════════════════════
const PlantKit = (() => {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V3(0, 1, 0);
  const K = PlantParts;
  const toV = p => (p && p.isVector3 ? p.clone() : V3(p[0], p[1], p[2]));

  const SERVICES = {
    CHWS: { color: '#0ea5e9', insul: 0.05, name: '冰水供水 CHWS' },
    CHWR: { color: '#ef4444', insul: 0.05, name: '冰水回水 CHWR' },
    CWS: { color: '#22c55e', insul: 0, name: '冷卻水供水 CWS (乾冷器→冰機)' },
    CWR: { color: '#0d9488', insul: 0, name: '冷卻水回水 CWR (冰機→乾冷器)' },
    PCWS: { color: '#a855f7', insul: 0.04, name: '製程冷卻水供水 PCWS' },
    PCWR: { color: '#7c3aed', insul: 0.04, name: '製程冷卻水回水 PCWR' },
  };

  // 兩線段最近距離
  function segSegDist(p1, q1, p2, q2) {
    const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
    const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
    let s, t;
    if (a <= 1e-9 && e <= 1e-9) return p1.distanceTo(p2);
    if (a <= 1e-9) { s = 0; t = THREE.MathUtils.clamp(f / e, 0, 1); }
    else {
      const c = d1.dot(r);
      if (e <= 1e-9) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
      else {
        const b = d1.dot(d2), den = a * e - b * b;
        s = den > 1e-9 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
        else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
      }
    }
    const c1 = p1.clone().add(d1.multiplyScalar(s)), c2 = p2.clone().add(d2.multiplyScalar(t));
    return c1.distanceTo(c2);
  }
  function segBoxDist(p, q, box) {
    // 取樣近似 (足夠用於干涉檢查)
    let best = Infinity;
    const n = Math.max(2, Math.ceil(p.distanceTo(q) / 0.05));
    const v = V3(0, 0, 0);
    for (let i = 0; i <= n; i++) {
      v.lerpVectors(p, q, i / n);
      best = Math.min(best, box.distanceToPoint(v));
    }
    return best;
  }

  // 螺栓：螺桿 + 兩端六角螺帽，合成一個幾何供 InstancedMesh 使用
  function mergeSimple(grp) {
    const p = [], n = [], uv = [], ix = [], v = V3(0, 0, 0);
    grp.children.forEach(c => { c.updateMatrix(); const q = c.geometry.attributes, o = p.length / 3; for (let i = 0; i < q.position.count; i++) { p.push(...v.fromBufferAttribute(q.position, i).applyMatrix4(c.matrix).toArray()); n.push(q.normal.getX(i), q.normal.getY(i), q.normal.getZ(i)); uv.push(0, 0); } ix.push(...Array.from(c.geometry.index.array, i => i + o)); });
    return K.geom(p, n, uv, ix);
  }

  class Kit {
    constructor(scene, opt = {}) {
      this.scene = scene;
      this.root = new THREE.Group();
      this.root.name = 'plant';
      scene.add(this.root);
      this.ceilingY = opt.ceilingY || 7.0;
      this.indoor = opt.indoor || (() => true);
      this.mats = {};
      this.geoCache = {};
      this.flowMats = [];
      this.segs = [];        // {a,b,r,run}
      this.boxes = [];       // {box, name}
      this.links = new Set();
      this.bolts = [];
      this.spools = [];      // 直管段，finalize 時建立
      this.cuts = [];
      this.runSeq = 0;
      this.PIPE = PLANT_SPEC.PIPE;
      this._initMats();
    }

    // ── 材質 ───────────────────────────────────────────────
    _initMats() {
      const M = (k, o) => (this.mats[k] = new THREE.MeshStandardMaterial(o));
      M('steel', { color: 0x334155, metalness: 0.8, roughness: 0.4 });
      M('sealant', { color: 0xa33a2a, metalness: 0, roughness: 0.9 });
      M('galv', { color: 0xaab2bc, metalness: 0.85, roughness: 0.35 });
      M('flange', { color: 0x64748b, metalness: 0.85, roughness: 0.3 });
      M('bolt', { color: 0xc2cad4, metalness: 0.85, roughness: 0.32 });
      M('castIron', { color: 0x4a5a70, metalness: 0.45, roughness: 0.48 });
      M('valveBlue', { color: 0x2f55a0, metalness: 0.5, roughness: 0.45 });
      M('actuator', { color: 0xea580c, metalness: 0.4, roughness: 0.45 });
      M('handwheel', { color: 0xdc2626, metalness: 0.4, roughness: 0.4 });
      M('gearbox', { color: 0x1f2937, metalness: 0.5, roughness: 0.5 });
      M('rubber', { color: 0x111111, metalness: 0.05, roughness: 0.9 });
      M('yellow', { color: 0xfacc15, metalness: 0.3, roughness: 0.5 });
      M('green', { color: 0x16a34a, metalness: 0.4, roughness: 0.5 });
      M('gaugeFace', { color: 0xffffff, roughness: 0.3 });
      M('brass', { color: 0xc09a4a, metalness: 0.85, roughness: 0.35 });
      M('concrete', { color: 0x6b7280, roughness: 0.95 });
      M('support', { color: 0xb45309, metalness: 0.5, roughness: 0.55 }); // 支架 (防鏽漆)
      M('sleeve', { color: 0x9ca3af, metalness: 0.6, roughness: 0.5 });
      this._arrowTex = {};
      this.tone = {};
      Object.entries(SERVICES).forEach(([k, s]) => {
        const col = this.tone[k] = '#' + new THREE.Color(s.color).offsetHSL(0, -0.22, -0.03).getHexString();   // 3D 內略降彩度
        this.mats['solid_' + k] = new THREE.MeshStandardMaterial({ color: col, metalness: 0.2, roughness: 0.42 });
      });
    }
    _arrowCanvas(color) {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 64, 256);
      g.fillStyle = 'rgba(255,255,255,0.62)';
      g.beginPath();
      g.moveTo(32, 70); g.lineTo(48, 116); g.lineTo(37, 116); g.lineTo(37, 190);
      g.lineTo(27, 190); g.lineTo(27, 116); g.lineTo(16, 116); g.fill();
      return c;
    }
    // 每個 (服務, 流動群組) 一個材質，動畫時移動貼圖 offset
    flowMat(svc, group = 'main') {
      const key = 'flow_' + svc + '_' + group;
      if (this.mats[key]) return this.mats[key];
      if (!this._arrowTex[svc]) this._arrowTex[svc] = this._arrowCanvas(this.tone[svc]);
      const tex = new THREE.CanvasTexture(this._arrowTex[svc]);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
      const m = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.2, roughness: 0.42 });
      m.userData = { flowGroup: group, svc };
      this.mats[key] = m;
      this.flowMats.push(m);
      return m;
    }
    geo(key, make) { return this.geoCache[key] || (this.geoCache[key] = make()); }
    add(mesh, parent) { mesh.castShadow = true; (parent || this.root).add(mesh); return mesh; }

    // 以 d 方向為局部 +Y 的旋轉
    quatFor(d) { return new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()); }
    place(mesh, p, d) { mesh.position.copy(p); mesh.quaternion.copy(this.quatFor(d)); return mesh; }
    // 任一與 d 垂直的「向上」方向 (d 為垂直時取 +x)
    perpUp(d) { return Math.abs(d.y) > 0.9 ? V3(1, 0, 0) : UP.clone(); }

    rad(dn, svc) { return this.PIPE[dn].od / 2 + (svc ? SERVICES[svc].insul : 0); }

    // ── 管段 ───────────────────────────────────────────────
    // pts: 流向順序的折點；opt: {svc, dn, group, run, bend}
    pipe(pts, opt) {
      const svc = opt.svc, dn = opt.dn, group = opt.group || 'main';
      const r = this.rad(dn, svc);
      const run = opt.run || ('run' + (++this.runSeq));
      const P = pts.map(toV);
      // 去除重複/共線點
      const Q = [P[0]];
      for (let i = 1; i < P.length; i++) if (P[i].distanceTo(Q[Q.length - 1]) > 1e-4) Q.push(P[i]);
      for (let i = 1; i < Q.length - 1;) {
        const a = Q[i].clone().sub(Q[i - 1]).normalize(), b = Q[i + 1].clone().sub(Q[i]).normalize();
        if (a.dot(b) > 0.9999) Q.splice(i, 1); else i++;
      }
      const n = Q.length;
      const Rnom = opt.bend || 1.5 * this.PIPE[dn].od;
      const trimIn = new Array(n).fill(0);   // 每個角點的彎頭半徑
      for (let i = 1; i < n - 1; i++) {
        const l0 = Q[i].distanceTo(Q[i - 1]), l1 = Q[i + 1].distanceTo(Q[i]);
        const f0 = i - 1 === 0 ? 0.95 : 0.48, f1 = i + 1 === n - 1 ? 0.95 : 0.48;
        trimIn[i] = Math.min(Rnom, l0 * f0, l1 * f1);
      }
      const mat = this.flowMat(svc, group), solid = this.mats['solid_' + svc];
      const grp = new THREE.Group();
      for (let i = 0; i < n - 1; i++) {
        const a = Q[i], b = Q[i + 1];
        const d = b.clone().sub(a).normalize();
        const s = a.clone().addScaledVector(d, trimIn[i]);
        const e = b.clone().addScaledVector(d, -trimIn[i + 1]);
        const len = s.distanceTo(e);
        if (len > 1e-3) {
          this.spools.push({ s, d, len, r, mat, svc, grp, wa: i > 0, wb: i < n - 2 });
          this.segs.push({ a: s, b: e, r, run });
        }
      }
      for (let i = 1; i < n - 1; i++) this._elbow(Q[i - 1], Q[i], Q[i + 1], trimIn[i], r, solid, grp, run);
      this.root.add(grp);
      return { run, pts: Q, r, dn, svc, group: grp };
    }
    // 管段實體：扣除 cuts (閥件、軟管等內部不該有管) 後分段建立
    _spool({ s, d, len, r, mat, svc, grp, wa, wb }) {
      const v = V3(0, 0, 0), hit = [];
      this.cuts.forEach(c => { v.copy(c.p).sub(s); const t = v.dot(d); if (Math.abs(c.d.dot(d)) > 0.99 && t > -c.h && t < len + c.h && v.addScaledVector(d, -t).length() < 0.02) hit.push([t - c.h, t + c.h]); });
      hit.sort((a, b) => a[0] - b[0]);
      const part = (a, b) => {
        const L = b - a; if (L < 0.004) return;
        const g = new THREE.CylinderGeometry(r, r, L, 36, 1, true), uv = g.attributes.uv, nu = Math.max(2, Math.round(r * Math.PI * 2 / 0.42));   // nu：圓周上的箭頭數
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * nu, (a + uv.getY(k) * L) * 0.8);
        const m = new THREE.Mesh(g, mat); this.place(m, s.clone().addScaledVector(d, (a + b) / 2), d); this.add(m, grp);
        [a, b].forEach((t, i) => { const c = new THREE.Mesh(this.geo('cap' + r, () => new THREE.CircleGeometry(r, 36)), this.mats['solid_' + svc]); c.position.copy(s).addScaledVector(d, t); c.quaternion.setFromUnitVectors(V3(0, 0, 1), i ? d : d.clone().negate()); grp.add(c); });
        this._joints(s.clone().addScaledVector(d, a), d, L, r, svc, grp, wa && a === 0, wb && b === len);
      };
      let a = 0; hit.forEach(([x, y]) => { if (x > a) part(a, x); a = Math.max(a, y); }); if (a < len) part(a, len);
    }
    cut(p, d, h) { this.cuts.push({ p: p.clone(), d: d.clone(), h }); }
    // 保溫管：外覆金屬皮束帶；裸管：焊道
    _joints(s, d, len, r, svc, grp, wa, wb) {
      const ins = SERVICES[svc].insul > 0, m = ins ? this.mats.galv : this.mats['solid_' + svc], w = ins ? 0.012 : 0.006, e = ins ? 0.003 : 0.004;
      const ring = t => { const o = new THREE.Mesh(K.latheG([[r, -w], [r + e, -w * 0.6], [r + e, w * 0.6], [r, w]], 36), m); this.place(o, s.clone().addScaledVector(d, t), d); grp.add(o); };
      if (ins) for (let i = 0, k = Math.max(1, Math.round(len / 1.0)); i <= k; i++) { const t = Math.min(len - 0.02, Math.max(0.02, i / k * len)); if (len > 0.3) ring(t); }
      else { if (wa) ring(0); if (wb) ring(len); }
    }
    _elbow(p0, p, p1, R, r, mat, parent, run) {
      const a = p.clone().sub(p0).normalize(), b = p1.clone().sub(p).normalize();
      const S = p.clone().addScaledVector(a, -R), E = p.clone().addScaledVector(b, R);
      const C = S.clone().addScaledVector(b, R);
      const X = S.clone().sub(C).normalize(), Y = E.clone().sub(C).normalize();
      const Z = X.clone().cross(Y);
      const g = new THREE.TorusGeometry(R, r, 36, 18, Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.matrix.makeBasis(X, Y, Z).setPosition(C);
      this.add(m, parent);
      if (r > 0.1) for (let i = 1; i < 4; i++) {              // 蝦米節接縫
        const a = i / 4 * Math.PI / 2, x = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)), o = new THREE.Mesh(this.geo('sm' + r, () => new THREE.TorusGeometry(r, 0.0035, 5, 36)), mat);
        o.position.copy(C).addScaledVector(x, R); o.quaternion.setFromUnitVectors(V3(0, 0, 1), Z.clone().cross(x)); parent.add(o);
      }
      const mid = C.clone().addScaledVector(X.clone().add(Y).normalize(), R);
      this.segs.push({ a: S, b: mid, r, run }, { a: mid, b: E, r, run });
    }
    link(runA, runB) { this.links.add(runA + '|' + runB); this.links.add(runB + '|' + runA); }

    // 主管接支管處的補強圈 (焊接三通)
    tee(p, dir, header, branchDn) {
      const rb = this.PIPE[branchDn].od / 2;
      const e = SERVICES[header.svc].insul;
      const m = new THREE.Mesh(K.latheG([[rb * 1.3 + e, -0.05], [rb * 1.18 + e, -0.005], [rb * 1.06 + e, 0.03], [rb + e, 0.045]], 32), this.mats['solid_' + header.svc]);
      this.place(m, toV(p).addScaledVector(dir, header.r), dir);
      this.add(m);
    }

    // ── 法蘭 / 配件 ────────────────────────────────────────
    // 配件範本：局部 +y = 流向 d、+z = 閥桿/朝上方向；同規格只建一次
    _basis(d, up) { const Y = d.clone().normalize(), Z = up.clone().addScaledVector(Y, -up.dot(Y)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Y.clone().cross(Z), Y, Z)); }
    fit(key, p, d, up, build) {
      const o = K.template(key, build); o.userData.raw = false;
      o.position.copy(toV(p)); o.quaternion.copy(this._basis(d, up)); this.root.add(o); return o;
    }
    flange(p, d, dn, opt = {}) {
      const P = this.PIPE[dn];
      const t = opt.thick || 0.03;
      const R = P.fl / 2, ri = P.od / 2 + 0.012;
      const m = new THREE.Mesh(K.latheG([[0, -t / 2], [ri, -t / 2], [R - 0.004, -t / 2], [R, -t / 2 + 0.004], [R, t / 2 - 0.004], [R - 0.004, t / 2], [0, t / 2]], 40), this.mats.flange);
      this.place(m, toV(p), d);
      this.add(m);
      // 螺栓
      const q = this.quatFor(d), pc = toV(p);
      for (let i = 0; i < P.nb; i++) {
        const ang = (i + 0.5) / P.nb * Math.PI * 2;
        const off = V3(Math.cos(ang) * P.pcd / 2, 0, Math.sin(ang) * P.pcd / 2).applyQuaternion(q);
        this.bolts.push({ p: pc.clone().add(off), q, s: Math.max(0.6, P.od / 0.32) });
      }
      return m;
    }
    flangePair(p, d, dn) {
      const pc = toV(p), dd = toV(d).normalize();
      this.flange(pc.clone().addScaledVector(dd, -0.017), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, 0.017), dd, dn);
    }
    blind(p, d, dn) { // 盲板 (管端)
      const pc = toV(p), dd = toV(d).normalize();
      this.flange(pc, dd, dn);
      this.flange(pc.clone().addScaledVector(dd, 0.034), dd, dn);
      this.fit('blind' + dn, pc.addScaledVector(dd, 0.049), dd, this.perpUp(dd), g => { K.torus(g, 0.035, 0.008, this.mats.bolt, 0, 0.005, 0, 'x', 16); K.drum(g, this.PIPE[dn].od * 0.36, 0.008, this.mats.flange, 0, 0.004, 0, null, { sh: false }); });
    }

    // 蝶閥 (對夾式)：motor=true 為電動閥
    butterfly(p, d, dn, opt = {}) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn], M = this.mats;
      this.flange(pc.clone().addScaledVector(dd, -0.075), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, 0.075), dd, dn);
      const up = opt.stem ? toV(opt.stem).normalize() : this.perpUp(dd);
      this.cut(pc, dd, 0.075);
      return this.fit(`bf${dn}${opt.motor ? 'm' : ''}`, pc, dd, up, g => {
        const R = P.fl / 2, k = Math.min(1, 0.62 + P.od), body = opt.motor ? M.castIron : M.valveBlue, zt = P.fl / 4 + R + 0.08;
        K.lathe(g, [[0, -0.055], [R * 0.8, -0.055], [R * 0.9, -0.048], [R * 0.9, -0.03], [R * 0.84, -0.022], [R * 0.84, 0.022], [R * 0.9, 0.03], [R * 0.9, 0.048], [R * 0.8, 0.055], [0, 0.055]], body, 0, 0, 0, null, 40);
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; K.drum(g, 0.026 * k + 0.004, 0.1, body, Math.cos(a) * P.pcd / 2, 0, Math.sin(a) * P.pcd / 2, null, { s: 14, sh: false }); }  // 對位耳
        K.rbox(g, 0.07 * k, 0.07, 0.05, body, 0, 0, -R * 0.9, 0.01, false); K.bolt(g, 0, 0, -R * 0.9 - 0.028, 'z', 0.012);   // 下軸承蓋
        // 閥頸 + ISO 5211 安裝座
        K.lathe(g, [[0.055 * k, 0], [0.036 * k, R * 0.35], [0.034 * k, zt - R * 0.85 - 0.03], [0.05 * k, zt - R * 0.85 - 0.012]], body, 0, 0, R * 0.85, 'z', 18);
        K.drum(g, 0.066 * k, 0.018, body, 0, 0, zt - 0.009, 'z', { s: 20 }); K.boltRing(g, 0, 0, zt - 0.021, 0.052 * k, 4, 'z', 0.008);
        if (opt.motor) {        // 電動執行器：機殼 + 上蓋 + 位置指示罩 + 手動輪 + 電纜接頭
          K.rbox(g, 0.13, 0.13, 0.03, M.gearbox, 0, 0, zt + 0.015, 0.008); K.rbox(g, 0.24, 0.18, 0.1, M.actuator, 0, 0, zt + 0.08, 0.02); K.rbox(g, 0.255, 0.195, 0.012, M.gearbox, 0, 0, zt + 0.133, 0.004, false);
          K.rbox(g, 0.24, 0.18, 0.065, M.actuator, 0, 0, zt + 0.17, 0.022); [-1, 1].forEach(a => [-1, 1].forEach(b => { K.cyl(g, 0.011, 0.045, M.actuator, a * 0.115, b * 0.085, zt + 0.15, 'z', 10); K.bolt(g, a * 0.115, b * 0.085, zt + 0.176, 'z', 0.008); }));
          K.drum(g, 0.05, 0.014, M.gearbox, 0, 0, zt + 0.209, 'z', { sh: false }); K.lathe(g, [[0.042, 0], [0.042, 0.02], [0.03, 0.034], [0, 0.038]], M.yellow, 0, 0, zt + 0.215, 'z', 20, false); K.box(g, 0.075, 0.014, 0.012, M.gearbox, 0, 0, zt + 0.247, false);
          K.cyl(g, 0.012, 0.06, M.bolt, 0.145, 0, zt + 0.08, 'x', 10); K.wheel(g, 0.062, 0.007, M.gearbox, 0.178, 0, zt + 0.08, 'x');
          [-0.04, 0.04].forEach(y => { K.drum(g, 0.017, 0.03, M.brass, -0.133, y, zt + 0.08, 'x', { s: 12, sh: false }); K.hose(g, [[-0.148, y, zt + 0.08], [-0.2, y, zt + 0.07], [-0.2, y * 0.6, zt - 0.05], [-0.09 * k, y * 0.4, zt - R * 0.35]], 0.007, M.rubber, 16); });
          [1, -1].forEach(s => K.label(g, 'MOV\n24V 4–20mA', 0.12, 0.06, 0, s * 0.0905, zt + 0.08, { bg: '#1f2937', fg: '#ffffff', sub: '#fbbf24' }).rotation.x = -s * Math.PI / 2);
        } else {                // 蝸輪箱 + 手輪 (手輪面垂直管軸)
          K.rbox(g, 0.1, 0.1, 0.02, M.gearbox, 0, 0, zt + 0.01, 0.005); K.drum(g, 0.075, 0.07, M.gearbox, 0, -0.012, zt + 0.055, 'z', { s: 28 }); K.drum(g, 0.05, 0.012, M.gearbox, 0, -0.012, zt + 0.095, 'z', { s: 20, sh: false }); K.boltRing(g, 0, -0.012, zt + 0.092, 0.063, 6, 'z', 0.006);
          K.box(g, 0.012, 0.05, 0.006, M.yellow, 0, 0, zt + 0.104, false); K.drum(g, 0.028, 0.17, M.gearbox, 0.055, 0.02, zt + 0.052, null, { s: 16 }); K.cyl(g, 0.01, 0.09, M.bolt, 0.055, 0.14, zt + 0.052, null, 10);
          K.wheel(g, 0.11, 0.011, M.handwheel, 0.055, 0.17, zt + 0.052, 'y');
        }
      });
    }
    // 靜音式止回閥
    check(p, d, dn) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const L = Math.max(0.22, P.od * 0.9), R = P.fl / 2, M = this.mats, ri = P.od / 2 + 0.01;
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      this.cut(pc, dd, L / 2);
      this.fit('ck' + dn, pc, dd, this.perpUp(dd), g => {
        const h = L / 2 - 0.015; K.lathe(g, [[ri, -h], [ri + 0.006, -h * 0.7], [R * 0.84, -h * 0.25], [R * 0.86, 0], [R * 0.84, h * 0.25], [ri + 0.006, h * 0.7], [ri, h]], M.castIron, 0, 0, 0, null, 40);
        K.drum(g, R * 0.875, 0.035, M.green, 0, 0, 0, null, { sh: false }); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, o = K.rbox(g, 0.016, L * 0.62, 0.03, M.castIron, Math.sin(a) * R * 0.8, 0, Math.cos(a) * R * 0.8, 0.004, false); o.rotation.y = a; }
        [1, -1].forEach(s => { K.slab(g, [[-0.014, -0.05], [0.014, -0.05], [0.014, 0.005], [0.034, 0.005], [0, 0.05], [-0.034, 0.005], [-0.014, 0.005]], 0.012, M.yellow, 0, 0, s * (R * 0.875 + 0.004), false); });   // 流向箭頭
      });
    }
    // Y 型過濾器 (濾網腳順流向下 45°)；垂直管段以 side 指定濾網腳朝向
    strainer(p, d, dn, side) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const L = P.od * 2.2, M = this.mats;
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      this.fit('st' + dn, pc, dd, side ? toV(side) : V3(0, -1, 0), g => {
        const o = P.od, h = L / 2 - 0.015, leg = new THREE.Group(); leg.position.y = -L * 0.2; leg.rotation.x = Math.PI / 4; g.add(leg);   // 腳朝 +y+z
        K.lathe(g, [[o * 0.51, -h], [o * 0.53, -h * 0.8], [o * 0.62, -h * 0.5], [o * 0.62, h * 0.5], [o * 0.53, h * 0.8], [o * 0.51, h]], M.castIron, 0, 0, 0, null, 40);
        const e = o * 1.35; K.lathe(leg, [[o * 0.5, 0], [o * 0.5, e - 0.06], [o * 0.62, e - 0.045], [o * 0.62, e - 0.025]], M.castIron, 0, 0, 0, null, 32);
        K.drum(leg, o * 0.62, 0.028, M.flange, 0, e - 0.008, 0); K.boltRing(leg, 0, e + 0.012, 0, o * 0.55, 10, 'y', 0.012); K.drum(leg, o * 0.36, 0.014, M.flange, 0, e + 0.012, 0, null, { sh: false });
        K.cyl(leg, 0.018, 0.06, M.brass, 0, e + 0.05, 0); K.drum(leg, 0.026, 0.04, M.brass, 0, e + 0.085, 0, null, { s: 12, sh: false }); K.box(leg, 0.09, 0.008, 0.016, M.handwheel, 0.03, e + 0.085, 0.03, false); K.cyl(leg, 0.02, 0.025, M.brass, 0, e + 0.118, 0, null, 6);   // 排污球閥
        [1, -1].forEach(s => K.slab(g, [[-0.016, -0.06], [0.016, -0.06], [0.016, 0.005], [0.04, 0.005], [0, 0.06], [-0.04, 0.005], [-0.016, 0.005]], 0.012, M.castIron, s * (o * 0.62 + 0.003), 0.02, 0, false).rotation.y = Math.PI / 2);
      });
    }
    // 吸入擴散過濾器 (suction diffuser)：頂部進水、水平出水直接鎖於泵吸入口，
    // 內含導流片 + 濾筒，尾端盲蓋可抽出濾網。p=出口法蘭面，d=出水方向；回傳進口法蘭中心
    suctionDiffuser(p, d, dnIn, dnOut, run) {
      const pc = toV(p), dd = toV(d).normalize(), A = this.PIPE[dnIn], B = this.PIPE[dnOut], M = this.mats;
      const rb = A.od * 0.62, cone = 0.14, a = cone + A.fl / 2 + 0.02, h = rb + 0.2, end = a + rb + 0.06;
      const at = t => pc.clone().addScaledVector(dd, -t);
      this.flange(at(0.015), dd, dnOut);
      this.fit(`sd${dnIn}_${dnOut}`, pc, dd, UP, g => {      // 局部 -y 為往尾端
        K.lathe(g, [[rb * 0.9, -end], [rb, -end + 0.03], [rb, -cone - 0.03], [rb * 0.985, -cone], [B.od / 2 + 0.012, -0.04], [B.od / 2 + 0.008, -0.01]], M.castIron, 0, 0, 0, null, 40);
        K.lathe(g, [[A.od / 2 + 0.03, rb * 0.72], [A.od / 2 + 0.008, rb + 0.03], [A.od / 2 + 0.004, h]], M.castIron, 0, -a, 0, 'z', 32);
        [0.35, 0.65].forEach(k => K.lathe(g, [[rb, -0.012], [rb + 0.012, -0.008], [rb + 0.012, 0.008], [rb, 0.012]], M.castIron, 0, -(cone + (end - cone) * k), 0, null, 40, false));
        for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + Math.PI / 4, o = K.rbox(g, 0.014, 0.12, 0.05, M.castIron, Math.sin(t) * (rb - 0.012), -cone * 0.62, Math.cos(t) * (rb - 0.012), 0.004, false); o.rotation.y = t; }
        K.torus(g, 0.07, 0.011, M.bolt, 0, -end - 0.05, 0, 'x', 20, Math.PI).rotation.z = Math.PI;                                                    // 拉把
        K.cyl(g, 0.016, 0.07, M.brass, 0, -end + 0.12, -rb - 0.03, 'z', 10); K.drum(g, 0.024, 0.036, M.brass, 0, -end + 0.12, -rb - 0.075, 'z', { s: 12, sh: false }); K.box(g, 0.08, 0.014, 0.007, M.handwheel, 0.03, -end + 0.145, -rb - 0.075, false);   // 排污
        [1, -1].forEach(s => K.label(g, 'SUCTION DIFFUSER', 0.24, 0.04, s * (rb + 0.002), -(cone + end) / 2, 0, { bg: '#d9dee5' }).rotation.set(s * Math.PI / 2, s * Math.PI / 2, 0, 'YXZ'));
      });
      this.flange(at(a).addScaledVector(UP, h - 0.015), UP, dnIn);
      this.blind(at(end), dd.clone().negate(), dnIn);                                  // 尾端檢修蓋
      this.segs.push({ a: at(rb), b: at(end), r: rb, run });
      this.stand(at(a), dd, rb, run);                                                  // 本體支撐腳
      return { inlet: at(a).addScaledVector(UP, h), rb, a };
    }
    // 防震軟管 (雙球型橡膠伸縮接頭 + 限位桿)
    flex(p, d, dn) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn], M = this.mats;
      const L = 0.3;
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      this.cut(pc, dd, L / 2);
      this.fit('fx' + dn, pc, dd, this.perpUp(dd), g => {
        const r = P.od / 2, b = P.od * 0.13, pts = []; pts.push([P.pcd / 2 - 0.02, -0.134], [P.pcd / 2 - 0.02, -0.122], [r * 1.04, -0.11]);
        [-0.055, 0.055].forEach(c => { for (let i = 0; i <= 8; i++) { const t = -Math.PI / 2 + i / 8 * Math.PI; pts.push([r * 1.02 + b * Math.cos(t), c + 0.05 * Math.sin(t)]); } });
        pts.push([r * 1.04, 0.11], [P.pcd / 2 - 0.02, 0.122], [P.pcd / 2 - 0.02, 0.134]);
        K.lathe(g, pts, M.rubber, 0, 0, 0, null, 40); K.drum(g, r * 1.05, 0.02, M.galv, 0, 0, 0, null, { sh: false });
        for (let i = 0; i < 4; i++) {   // 限位桿 + 耳板
          const t = i / 4 * Math.PI * 2 + Math.PI / 4, q = P.fl / 2 + 0.022, x = Math.cos(t) * q, z = Math.sin(t) * q; K.cyl(g, 0.009, L + 0.12, M.bolt, x, 0, z, null, 10);
          [-1, 1].forEach(s => { K.rbox(g, 0.075, 0.014, 0.05, M.flange, Math.cos(t) * (q - 0.018), s * (L / 2 + 0.022), Math.sin(t) * (q - 0.018), 0.003, false).rotation.y = -t; K.cyl(g, 0.017, 0.014, M.bolt, x, s * (L / 2 + 0.037), z, null, 6); K.cyl(g, 0.016, 0.012, M.rubber, x, s * (L / 2 + 0.008), z, null, 10); });
        }
      });
    }
    // 大小頭：沿 d 方向由 dn1 → dn2；eccentric=true 時頂部平齊 (泵吸入口)
    reducer(p, d, dn1, dn2, len, svc, eccentric) {
      const pc = toV(p), dd = toV(d).normalize();
      const r1 = this.rad(dn1, svc), r2 = this.rad(dn2, svc);
      const N = 8, pts = []; for (let i = 0; i <= N; i++) { const t = i / N, s = t * t * (3 - 2 * t); pts.push([r1 + (r2 - r1) * s, (t - 0.5) * len]); }
      const g = K.latheG(pts, 32).clone();
      if (eccentric) {
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          const rr = r1 + (r2 - r1) * (y + len / 2) / len;
          pos.setZ(i, pos.getZ(i) + (r1 - rr));
        }
        g.computeVertexNormals();
      }
      const m = new THREE.Mesh(g, this.mats['solid_' + svc]);
      m.position.copy(pc);
      if (eccentric) {
        const Z = UP.clone(), Y = dd, X = Y.clone().cross(Z).normalize();
        m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      } else m.quaternion.copy(this.quatFor(dd));
      this.add(m);
      this.flange(pc.clone().addScaledVector(dd, -len / 2), dd, dn1);
      this.flange(pc.clone().addScaledVector(dd, len / 2), dd, dn2);
    }
    // 壓力錶 (dir: 錶桿方向)：管座 + 考克 + 錶頭
    gauge(p, dir, face) {
      const dd = toV(dir).normalize(), M = this.mats;
      this.fit('gauge', toV(p), dd, toV(face || V3(0, 0, 1)), g => {
        K.drum(g, 0.017, 0.03, M.flange, 0, 0.01, 0, null, { s: 14, sh: false }); K.cyl(g, 0.008, 0.13, M.brass, 0, 0.07, 0, null, 10); K.drum(g, 0.015, 0.034, M.brass, 0, 0.055, 0, null, { s: 6, sh: false }); K.box(g, 0.05, 0.01, 0.006, M.handwheel, 0.018, 0.055, 0.02, false);
        K.cyl(g, 0.012, 0.016, M.brass, 0, 0.108, 0, null, 6); K.dial(g, 0.052, 0, 0.165, 0);
      });
    }
    // 穿牆套管 (兩側壓板 + 防火填塞)
    sleeve(p, d, r) {
      const c = toV(p), dd = toV(d).normalize(), g = new THREE.Group(), M = this.mats; this.place(g, c, dd); this.root.add(g);
      K.lathe(g, [[r + 0.058, -0.16], [r + 0.066, -0.15], [r + 0.066, 0.15], [r + 0.058, 0.16]], M.sleeve, 0, 0, 0, null, 40);
      [-1, 1].forEach(s => { K.drum(g, r + 0.057, 0.02, M.sealant, 0, s * 0.146, 0, null, { sh: false }); K.drum(g, r + 0.14, 0.01, M.sleeve, 0, s * 0.06, 0, null, { sh: false }); K.boltRing(g, 0, s * 0.068, 0, r + 0.105, 8, 'y', 0.012); });
    }

    // ── 支撐 ───────────────────────────────────────────────
    _clearOf(a, b, r, ignoreRun) {
      for (const s of this.segs) {
        if (s.run === ignoreRun) continue;
        if (segSegDist(a, b, s.a, s.b) < r + s.r + 0.03) return false;
      }
      for (const o of this.boxes) if (segBoxDist(a, b, o.box) < r + 0.02) return false;
      return true;
    }
    // 吊桿 + U 型吊環
    hanger(p, axis, r, run) {
      const c = toV(p), top = this.ceilingY, y0 = c.y + r + 0.012, M = this.mats;
      const len = top - y0;
      this.fit('hg' + r.toFixed(4), c, UP, toV(axis).normalize(), g => {   // 局部 z = 管軸
        const R = r + 0.004, b = new THREE.Group(); b.rotation.x = Math.PI / 2; g.add(b);
        K.lathe(b, [[R, -0.022], [R + 0.007, -0.022], [R + 0.007, 0.022], [R, 0.022]], M.galv, 0, 0, 0, null, 40, false);   // 管夾
        [-1, 1].forEach(s => { K.rbox(g, 0.007, 0.075, 0.044, M.galv, s * 0.016, r + 0.036, 0, 0.002, false); });
        K.cyl(g, 0.008, 0.07, M.bolt, 0, r + 0.05, 0, 'x', 8); [-1, 1].forEach(s => K.cyl(g, 0.014, 0.01, M.bolt, s * 0.028, r + 0.05, 0, 'x', 6)); K.cyl(g, 0.017, 0.016, M.bolt, 0, r + 0.085, 0, null, 6);
      });
      const rod = new THREE.Mesh(this.geo('rod', () => new THREE.CylinderGeometry(0.009, 0.009, 1, 8)), this.mats.galv);
      rod.scale.y = len; rod.position.set(c.x, y0 + len / 2, c.z); this.add(rod);
      this.fit('hgTop', V3(c.x, top, c.z), UP, V3(0, 0, 1), g => { K.rbox(g, 0.16, 0.012, 0.16, M.galv, 0, -0.006, 0, 0.003, false); [-1, 1].forEach(a => [-1, 1].forEach(b => K.bolt(g, a * 0.055, -0.018, b * 0.055, null, 0.01))); K.cyl(g, 0.018, 0.018, M.bolt, 0, -0.022, 0, null, 6); });
      this.segs.push({ a: V3(c.x, y0, c.z), b: V3(c.x, top, c.z), r: 0.012, run: 'sup:' + run });
    }
    // 落地支架 (H 型鋼立柱 + 鞍座 + 底板錨栓)
    // clamp：直管用 U 型螺栓固定；彎頭/設備下方只做托座
    stand(p, axis, r, run, clamp) {
      const c = toV(p), h = c.y - r - 0.02, M = this.mats;
      if (h < 0.08) return;
      const ax = toV(axis).normalize();
      const along = Math.abs(ax.x) > 0.5, w = r * 2.6;
      this.fit(`sp${h.toFixed(3)}_${r.toFixed(3)}${clamp ? 'c' : ''}`, V3(c.x, 0, c.z), UP, along ? V3(1, 0, 0) : V3(0, 0, 1), g => {      // 局部 z = 管軸
        [-1, 1].forEach(s => K.box(g, 0.1, h, 0.009, M.support, 0, h / 2, s * 0.0455)); K.box(g, 0.007, h, 0.084, M.support, 0, h / 2, 0);
        K.rbox(g, 0.26, 0.018, 0.26, M.support, 0, 0.012, 0, 0.004); K.box(g, 0.24, 0.006, 0.24, M.concrete, 0, 0.002, 0, false);
        [-1, 1].forEach(a => [-1, 1].forEach(b => { K.cyl(g, 0.007, 0.05, M.bolt, a * 0.1, 0.04, b * 0.1, null, 8); K.cyl(g, 0.014, 0.012, M.bolt, a * 0.1, 0.028, b * 0.1, null, 6); }));
        if (h > 0.3) [-1, 1].forEach(s => { K.slab(g, [[0, 0], [0.065, 0], [0, 0.11]], 0.009, M.support, 0.003, 0.02, 0, false).rotation.y = s > 0 ? 0 : Math.PI; });
        K.rbox(g, w, 0.02, 0.22, M.support, 0, h - 0.005, 0, 0.004);                                                        // 鞍座
        if (clamp) [-1, 1].forEach(s => { const o = K.box(g, 0.01, r * 0.42, 0.16, M.support, s * r * 0.8, h + r * 0.2, 0, false); o.rotation.z = -s * 0.32; });
        K.box(g, r * 1.1, 0.012, 0.16, M.rubber, 0, h + 0.011, 0, false);
        if (!clamp) return;
        K.torus(g, r + 0.006, 0.007, M.bolt, 0, c.y, 0, 'z', 24, Math.PI); [-1, 1].forEach(s => { K.cyl(g, 0.007, r + 0.03, M.bolt, s * (r + 0.006), c.y - r / 2 - 0.01, 0, null, 8); K.cyl(g, 0.013, 0.012, M.bolt, s * (r + 0.006), h + 0.012, 0, null, 6); });   // U 型螺栓
      });
      this.segs.push({ a: V3(c.x, 0, c.z), b: V3(c.x, h, c.z), r: 0.06, run: 'sup:' + run });
    }
    // 依管段自動配置支撐 (水平段最大間距 spacing)
    autoSupport(res, opt = {}) {
      const spacing = opt.spacing || 4.0;
      const Q = res.pts;
      for (let i = 0; i < Q.length - 1; i++) {
        const a = Q[i], b = Q[i + 1];
        const d = b.clone().sub(a); const L = d.length(); d.normalize();
        if (Math.abs(d.y) > 0.5 || L < (opt.minLen || 1.6)) continue;
        const nSup = Math.max(1, Math.ceil((L - 1.0) / spacing));
        for (let k = 1; k <= nSup; k++) {
          const t0 = k / (nSup + 1) * L;
          for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
            const t = t0 + off;
            if (t < 0.5 || t > L - 0.5) continue;
            const c = a.clone().addScaledVector(d, t);
            const useStand = !this.indoor(c) || c.y < 2.4 || opt.stand;
            if (useStand) {
              const h = c.y - res.r - 0.02;
              if (this._clearOf(V3(c.x, 0.02, c.z), V3(c.x, h, c.z), 0.07, res.run)) { this.stand(c, d, res.r, res.run, true); break; }
            } else {
              const y0 = c.y + res.r + 0.02;
              if (this._clearOf(V3(c.x, y0, c.z), V3(c.x, this.ceilingY, c.z), 0.03, res.run)) { this.hanger(c, d, res.r, res.run); break; }
              const h = c.y - res.r - 0.02;
              if (this._clearOf(V3(c.x, 0.02, c.z), V3(c.x, h, c.z), 0.07, res.run)) { this.stand(c, d, res.r, res.run, true); break; }
            }
          }
        }
      }
    }

    // ── 標示 ───────────────────────────────────────────────
    label(lines, pos, color = '#38bdf8', scale = 1) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(8,12,20,0.86)';
      g.beginPath(); g.roundRect(4, 4, 504, 120, 16); g.fill();
      g.strokeStyle = color; g.lineWidth = 4; g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.font = 'bold 34px "Segoe UI", "Microsoft JhengHei", sans-serif';
      g.fillText(lines[0], 256, lines[1] ? 46 : 64);
      if (lines[1]) { g.fillStyle = color; g.font = '26px "Segoe UI", "Microsoft JhengHei", sans-serif'; g.fillText(lines[1], 256, 92); }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: true }));
      sp.position.copy(toV(pos));
      sp.scale.set(2.6 * scale, 0.65 * scale, 1);
      this.root.add(sp);
      return sp;
    }

    // ── 障礙物 / 干涉檢查 ─────────────────────────────────
    keepout(min, max, name) { this.boxes.push({ box: new THREE.Box3(toV(min), toV(max)), name }); }
    clashReport(tol = 0.01) {
      const out = [];
      const S = this.segs.filter(s => !s.run.startsWith('sup:'));
      for (let i = 0; i < S.length; i++) {
        for (let j = i + 1; j < S.length; j++) {
          const A = S[i], B = S[j];
          if (A.run === B.run || this.links.has(A.run + '|' + B.run)) continue;
          const d = segSegDist(A.a, A.b, B.a, B.b);
          if (d < A.r + B.r - tol) out.push(`PIPE ${A.run} × ${B.run}  gap=${(d - A.r - B.r).toFixed(3)} @ ${A.a.toArray().map(v => v.toFixed(2))}`);
        }
        for (const o of this.boxes) {
          const d = segBoxDist(S[i].a, S[i].b, o.box);
          if (d < S[i].r - tol) out.push(`EQUIP ${S[i].run} × ${o.name} pen=${(S[i].r - d).toFixed(3)} @ ${S[i].a.toArray().map(v => v.toFixed(2))}`);
        }
      }
      return out;
    }

    finalize() {
      this.spools.forEach(o => this._spool(o));
      K.bake(this.root);
      if (this.bolts.length) {
        const g0 = new THREE.Group(), u = this.mats.bolt; K.cyl(g0, 0.0085, 0.085, u, 0, 0, 0, null, 8); [-1, 1].forEach(s => K.cyl(g0, 0.0165, 0.014, u, 0, s * 0.0235, 0, null, 6));
        const g = mergeSimple(g0);
        const im = new THREE.InstancedMesh(g, this.mats.bolt, this.bolts.length);
        const m4 = new THREE.Matrix4();
        this.bolts.forEach((b, i) => { m4.compose(b.p, b.q, V3(b.s, 1, b.s)); im.setMatrixAt(i, m4); });
        im.instanceMatrix.needsUpdate = true;
        this.root.add(im);
      }
    }
  }

  return { Kit, SERVICES, V3, toV, segSegDist };
})();
