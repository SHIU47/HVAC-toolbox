// ═══════════════════════════════════════════════════════════════════
// 管路/配件幾何工具 (THREE r128)
// - 直管 + 長半徑彎頭 (1.5D)，法蘭含螺栓 (InstancedMesh)
// - 蝶閥(手動/電動)、止回閥、Y 型過濾器、防震軟管、同心/偏心大小頭
// - 吊架/落地支架自動配置，管線干涉檢查
// ═══════════════════════════════════════════════════════════════════
const PlantKit = (() => {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V3(0, 1, 0);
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
      this.runSeq = 0;
      this.PIPE = PLANT_SPEC.PIPE;
      this._initMats();
    }

    // ── 材質 ───────────────────────────────────────────────
    _initMats() {
      const M = (k, o) => (this.mats[k] = new THREE.MeshStandardMaterial(o));
      M('steel', { color: 0x334155, metalness: 0.8, roughness: 0.4 });
      M('galv', { color: 0x9ca3af, metalness: 0.85, roughness: 0.35 });
      M('flange', { color: 0x64748b, metalness: 0.85, roughness: 0.3 });
      M('bolt', { color: 0xcbd5e1, metalness: 0.9, roughness: 0.25 });
      M('castIron', { color: 0x475569, metalness: 0.6, roughness: 0.45 });
      M('valveBlue', { color: 0x1e40af, metalness: 0.5, roughness: 0.45 });
      M('actuator', { color: 0xea580c, metalness: 0.4, roughness: 0.45 });
      M('handwheel', { color: 0xdc2626, metalness: 0.4, roughness: 0.4 });
      M('gearbox', { color: 0x1f2937, metalness: 0.5, roughness: 0.5 });
      M('rubber', { color: 0x111111, metalness: 0.05, roughness: 0.9 });
      M('yellow', { color: 0xfacc15, metalness: 0.3, roughness: 0.5 });
      M('green', { color: 0x16a34a, metalness: 0.4, roughness: 0.5 });
      M('gaugeFace', { color: 0xffffff, roughness: 0.3 });
      M('brass', { color: 0xb08d57, metalness: 0.7, roughness: 0.35 });
      M('concrete', { color: 0x6b7280, roughness: 0.95 });
      M('support', { color: 0xb45309, metalness: 0.5, roughness: 0.55 }); // 支架 (防鏽漆)
      M('sleeve', { color: 0x9ca3af, metalness: 0.6, roughness: 0.5 });
      this._arrowTex = {};
      Object.entries(SERVICES).forEach(([k, s]) => {
        this.mats['solid_' + k] = new THREE.MeshStandardMaterial({ color: s.color, metalness: 0.35, roughness: 0.45 });
      });
    }
    _arrowCanvas(color) {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 64, 256);
      g.fillStyle = 'rgba(255,255,255,0.38)';
      g.beginPath();
      g.moveTo(32, 20); g.lineTo(60, 100); g.lineTo(40, 100); g.lineTo(40, 220);
      g.lineTo(24, 220); g.lineTo(24, 100); g.lineTo(4, 100); g.fill();
      return c;
    }
    // 每個 (服務, 流動群組) 一個材質，動畫時移動貼圖 offset
    flowMat(svc, group = 'main') {
      const key = 'flow_' + svc + '_' + group;
      if (this.mats[key]) return this.mats[key];
      if (!this._arrowTex[svc]) this._arrowTex[svc] = this._arrowCanvas(SERVICES[svc].color);
      const tex = new THREE.CanvasTexture(this._arrowTex[svc]);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const m = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.3, roughness: 0.45 });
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
          const g = new THREE.CylinderGeometry(r, r, len, 20, 1, true);
          const uv = g.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * len * 0.8);
          const m = new THREE.Mesh(g, mat);
          this.place(m, s.clone().add(e).multiplyScalar(0.5), d);
          this.add(m, grp);
          this.segs.push({ a: s, b: e, r, run });
        }
      }
      for (let i = 1; i < n - 1; i++) this._elbow(Q[i - 1], Q[i], Q[i + 1], trimIn[i], r, solid, grp, run);
      this.root.add(grp);
      return { run, pts: Q, r, dn, svc, group: grp };
    }
    _elbow(p0, p, p1, R, r, mat, parent, run) {
      const a = p.clone().sub(p0).normalize(), b = p1.clone().sub(p).normalize();
      const S = p.clone().addScaledVector(a, -R), E = p.clone().addScaledVector(b, R);
      const C = S.clone().addScaledVector(b, R);
      const X = S.clone().sub(C).normalize(), Y = E.clone().sub(C).normalize();
      const Z = X.clone().cross(Y);
      const g = new THREE.TorusGeometry(R, r, 14, 12, Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.matrix.makeBasis(X, Y, Z).setPosition(C);
      this.add(m, parent);
      const mid = C.clone().addScaledVector(X.clone().add(Y).normalize(), R);
      this.segs.push({ a: S, b: mid, r, run }, { a: mid, b: E, r, run });
    }
    link(runA, runB) { this.links.add(runA + '|' + runB); this.links.add(runB + '|' + runA); }

    // 主管接支管處的補強圈 (焊接三通)
    tee(p, dir, header, branchDn) {
      const rb = this.PIPE[branchDn].od / 2;
      const m = new THREE.Mesh(this.geo('tee' + branchDn, () => new THREE.CylinderGeometry(rb * 1.12, rb * 1.25, 0.08, 18)), this.mats['solid_' + header.svc]);
      this.place(m, toV(p).addScaledVector(dir, header.r), dir);
      this.add(m);
    }

    // ── 法蘭 / 配件 ────────────────────────────────────────
    flange(p, d, dn, opt = {}) {
      const P = this.PIPE[dn];
      const t = opt.thick || 0.03;
      const m = new THREE.Mesh(this.geo('fl' + dn + t, () => new THREE.CylinderGeometry(P.fl / 2, P.fl / 2, t, 28)), this.mats.flange);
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
    }
    _cyl(r1, r2, h, seg = 20) { return new THREE.CylinderGeometry(r1, r2, h, seg); }

    // 蝶閥 (對夾式)：motor=true 為電動閥
    butterfly(p, d, dn, opt = {}) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const g = new THREE.Group();
      this.flange(pc.clone().addScaledVector(dd, -0.075), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, 0.075), dd, dn);
      const body = new THREE.Mesh(this.geo('bfb' + dn, () => this._cyl(P.fl / 2 * 0.98, P.fl / 2 * 0.98, 0.11, 24)), opt.motor ? this.mats.castIron : this.mats.valveBlue);
      this.place(body, pc, dd); this.add(body, g);
      const up = opt.stem ? toV(opt.stem).normalize() : this.perpUp(dd);
      const neckL = P.fl / 2 + 0.08;
      const neck = new THREE.Mesh(this.geo('bfn' + dn, () => this._cyl(0.035, 0.045, neckL, 10)), this.mats.castIron);
      this.place(neck, pc.clone().addScaledVector(up, neckL / 2 + P.fl / 4), up); this.add(neck, g);
      const top = pc.clone().addScaledVector(up, P.fl / 4 + neckL);
      if (opt.motor) {
        const act = new THREE.Mesh(this.geo('act', () => new THREE.BoxGeometry(0.26, 0.2, 0.2)), this.mats.actuator);
        this.place(act, top.clone().addScaledVector(up, 0.1), up); this.add(act, g);
        const ind = new THREE.Mesh(this.geo('actInd', () => new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12)), this.mats.yellow);
        this.place(ind, top.clone().addScaledVector(up, 0.225), up); this.add(ind, g);
      } else {
        const gb = new THREE.Mesh(this.geo('gb', () => new THREE.BoxGeometry(0.14, 0.12, 0.14)), this.mats.gearbox);
        this.place(gb, top.clone().addScaledVector(up, 0.06), up); this.add(gb, g);
        // 手輪：垂直於管軸
        const hw = new THREE.Mesh(this.geo('hw', () => new THREE.TorusGeometry(0.11, 0.012, 8, 24)), this.mats.handwheel);
        hw.position.copy(top.clone().addScaledVector(up, 0.06).addScaledVector(dd, 0.13));
        hw.quaternion.setFromUnitVectors(V3(0, 0, 1), dd);
        this.add(hw, g);
      }
      this.root.add(g);
      return g;
    }
    // 靜音式止回閥
    check(p, d, dn) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const L = Math.max(0.22, P.od * 0.9);
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      const body = new THREE.Mesh(this.geo('ck' + dn, () => this._cyl(P.fl / 2 * 0.8, P.fl / 2 * 0.8, L - 0.04, 24)), this.mats.castIron);
      this.place(body, pc, dd); this.add(body);
      const band = new THREE.Mesh(this.geo('ckb' + dn, () => this._cyl(P.fl / 2 * 0.82, P.fl / 2 * 0.82, 0.04, 24)), this.mats.green);
      this.place(band, pc, dd); this.add(band);
    }
    // Y 型過濾器 (濾網腳順流向下 45°)；垂直管段以 side 指定濾網腳朝向
    strainer(p, d, dn, side) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const L = P.od * 2.2;
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      const body = new THREE.Mesh(this.geo('stb' + dn, () => this._cyl(P.od * 0.62, P.od * 0.62, L - 0.05, 24)), this.mats.castIron);
      this.place(body, pc, dd); this.add(body);
      const legDir = dd.clone().add(side ? toV(side).normalize() : V3(0, -1, 0)).normalize();
      const legL = P.od * 1.15, root = pc.clone().addScaledVector(dd, -L * 0.2);
      const at = t => root.clone().addScaledVector(legDir, t);
      const leg = new THREE.Mesh(this.geo('stl' + dn, () => this._cyl(P.od * 0.5, P.od * 0.5, legL, 20)), this.mats.castIron);
      this.place(leg, at(legL / 2 + P.od * 0.2), legDir); this.add(leg);
      const cap = new THREE.Mesh(this.geo('stc' + dn, () => this._cyl(P.od * 0.62, P.od * 0.62, 0.05, 20)), this.mats.flange);
      this.place(cap, at(legL + P.od * 0.2), legDir); this.add(cap);
      const bd = new THREE.Mesh(this.geo('stbd', () => this._cyl(0.02, 0.02, 0.12, 8)), this.mats.brass);
      this.place(bd, at(legL + P.od * 0.2 + 0.07), legDir); this.add(bd);
    }
    // 吸入擴散過濾器 (suction diffuser)：頂部進水、水平出水直接鎖於泵吸入口，
    // 內含導流片 + 濾筒，尾端盲蓋可抽出濾網。p=出口法蘭面，d=出水方向；回傳進口法蘭中心
    suctionDiffuser(p, d, dnIn, dnOut, run) {
      const pc = toV(p), dd = toV(d).normalize(), A = this.PIPE[dnIn], B = this.PIPE[dnOut];
      const rb = A.od * 0.62, cone = 0.14, a = cone + A.fl / 2 + 0.02, h = rb + 0.2, end = a + rb + 0.06;
      const at = t => pc.clone().addScaledVector(dd, -t);
      const M = this.mats.castIron, put = (g, c, dir, m = M) => { const o = new THREE.Mesh(g, m); this.place(o, c, dir); this.add(o); };
      this.flange(at(0.015), dd, dnOut);
      put(this._cyl(B.od / 2, rb, cone, 28), at(cone / 2 + 0.01), dd);                 // 出口漸縮段
      put(this._cyl(rb, rb, end - cone, 28), at((end + cone) / 2), dd);                // 濾筒本體
      put(this._cyl(A.od / 2, A.od / 2, h, 24), at(a).addScaledVector(UP, h / 2), UP); // 頂部進口
      [0.35, 0.65].forEach(k => put(this._cyl(rb + 0.012, rb + 0.012, 0.02, 28), at(cone + (end - cone) * k), dd));
      this.flange(at(a).addScaledVector(UP, h - 0.015), UP, dnIn);
      this.blind(at(end), dd.clone().negate(), dnIn);                                  // 尾端檢修蓋
      const hd = new THREE.Mesh(this.geo('sdh', () => new THREE.TorusGeometry(0.07, 0.011, 8, 18, Math.PI)), this.mats.bolt);
      hd.position.copy(at(end + 0.05)); hd.quaternion.setFromUnitVectors(V3(0, 0, 1), V3(0, 0, 1)); hd.rotation.z = Math.PI / 2 * Math.sign(dd.x || 1); this.add(hd);
      put(this.geo('stbd', () => this._cyl(0.02, 0.02, 0.12, 8)), at(end - 0.12).addScaledVector(UP, -rb - 0.04), UP, this.mats.brass);   // 排污
      this.segs.push({ a: at(rb), b: at(end), r: rb, run });
      this.stand(at(a), dd, rb, run);                                                  // 本體支撐腳
      return { inlet: at(a).addScaledVector(UP, h), rb, a };
    }
    // 防震軟管 (雙球型橡膠伸縮接頭 + 限位桿)
    flex(p, d, dn) {
      const pc = toV(p), dd = toV(d).normalize(), P = this.PIPE[dn];
      const L = 0.3;
      this.flange(pc.clone().addScaledVector(dd, -L / 2), dd, dn);
      this.flange(pc.clone().addScaledVector(dd, L / 2), dd, dn);
      [-0.055, 0.055].forEach(o => {
        const t = new THREE.Mesh(this.geo('flx' + dn, () => new THREE.TorusGeometry(P.od / 2 * 0.98, P.od * 0.13, 10, 28)), this.mats.rubber);
        t.position.copy(pc.clone().addScaledVector(dd, o));
        t.quaternion.setFromUnitVectors(V3(0, 0, 1), dd);
        this.add(t);
      });
      const core = new THREE.Mesh(this.geo('flc' + dn, () => this._cyl(P.od / 2 * 1.02, P.od / 2 * 1.02, L - 0.04, 20)), this.mats.rubber);
      this.place(core, pc, dd); this.add(core);
      const q = this.quatFor(dd);
      [0, 1, 2, 3].forEach(i => { // 限位桿
        const ang = i / 4 * Math.PI * 2 + Math.PI / 4;
        const off = V3(Math.cos(ang) * P.fl / 2 * 0.92, 0, Math.sin(ang) * P.fl / 2 * 0.92).applyQuaternion(q);
        const rod = new THREE.Mesh(this.geo('flr', () => this._cyl(0.009, 0.009, L + 0.08, 6)), this.mats.bolt);
        this.place(rod, pc.clone().add(off), dd); this.add(rod);
      });
    }
    // 大小頭：沿 d 方向由 dn1 → dn2；eccentric=true 時頂部平齊 (泵吸入口)
    reducer(p, d, dn1, dn2, len, svc, eccentric) {
      const pc = toV(p), dd = toV(d).normalize();
      const r1 = this.rad(dn1, svc), r2 = this.rad(dn2, svc);
      const g = new THREE.CylinderGeometry(r2, r1, len, 24, 4);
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
    // 壓力錶 (dir: 錶桿方向)
    gauge(p, dir, face) {
      const pc = toV(p), dd = toV(dir).normalize();
      const stem = new THREE.Mesh(this.geo('gst', () => this._cyl(0.008, 0.008, 0.12, 6)), this.mats.brass);
      this.place(stem, pc.clone().addScaledVector(dd, 0.06), dd); this.add(stem);
      const fd = toV(face || V3(0, 0, 1)).normalize();
      const dial = new THREE.Mesh(this.geo('gdl', () => this._cyl(0.045, 0.045, 0.03, 16)), this.mats.gaugeFace);
      this.place(dial, pc.clone().addScaledVector(dd, 0.16), fd); this.add(dial);
      const rim = new THREE.Mesh(this.geo('grm', () => new THREE.TorusGeometry(0.045, 0.006, 6, 16)), this.mats.flange);
      rim.position.copy(pc.clone().addScaledVector(dd, 0.16).addScaledVector(fd, 0.016));
      rim.quaternion.setFromUnitVectors(V3(0, 0, 1), fd); this.add(rim);
    }
    // 穿牆套管
    sleeve(p, d, r) {
      const m = new THREE.Mesh(this._cyl(r + 0.06, r + 0.06, 0.32, 24), this.mats.sleeve);
      this.place(m, toV(p), toV(d)); this.add(m);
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
      const c = toV(p), top = this.ceilingY, y0 = c.y + r + 0.012;
      const len = top - y0;
      const rod = new THREE.Mesh(this.geo('rod', () => this._cyl(0.012, 0.012, 1, 6)), this.mats.galv);
      rod.scale.y = len; rod.position.set(c.x, y0 + len / 2, c.z); this.add(rod);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.014, 0.012, 6, 18, Math.PI), this.mats.galv);
      const ax = toV(axis).normalize(), X = V3(1, 0, 0);
      // 弧在 XY 平面 (+y 側)，翻成下半圈並使其平面垂直於管軸
      const Zp = ax, Yp = V3(0, -1, 0), Xp = Yp.clone().cross(Zp).normalize();
      ring.matrixAutoUpdate = false;
      ring.matrix.makeBasis(Xp, Yp, Zp).setPosition(c);
      this.add(ring);
      const base = new THREE.Mesh(this.geo('rodBase', () => new THREE.BoxGeometry(0.16, 0.02, 0.16)), this.mats.galv);
      base.position.set(c.x, top - 0.01, c.z); this.add(base);
      this.segs.push({ a: V3(c.x, y0, c.z), b: V3(c.x, top, c.z), r: 0.012, run: 'sup:' + run });
      void X;
    }
    // 落地支架 (方管立柱 + 鞍座)
    stand(p, axis, r, run) {
      const c = toV(p), h = c.y - r - 0.02;
      if (h < 0.08) return;
      const post = new THREE.Mesh(this.geo('post', () => new THREE.BoxGeometry(0.1, 1, 0.1)), this.mats.support);
      post.scale.y = h; post.position.set(c.x, h / 2, c.z); this.add(post);
      const ax = toV(axis).normalize();
      const along = Math.abs(ax.x) > 0.5;
      const saddle = new THREE.Mesh(this.geo('sad', () => new THREE.BoxGeometry(0.22, 0.03, 0.22)), this.mats.support);
      saddle.scale.set(along ? 1.2 : r * 2.6 / 0.22, 1, along ? r * 2.6 / 0.22 : 1.2);
      saddle.position.set(c.x, h + 0.015, c.z); this.add(saddle);
      const bp = new THREE.Mesh(this.geo('bp', () => new THREE.BoxGeometry(0.26, 0.02, 0.26)), this.mats.support);
      bp.position.set(c.x, 0.01, c.z); this.add(bp);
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
              if (this._clearOf(V3(c.x, 0.02, c.z), V3(c.x, h, c.z), 0.07, res.run)) { this.stand(c, d, res.r, res.run); break; }
            } else {
              const y0 = c.y + res.r + 0.02;
              if (this._clearOf(V3(c.x, y0, c.z), V3(c.x, this.ceilingY, c.z), 0.03, res.run)) { this.hanger(c, d, res.r, res.run); break; }
              const h = c.y - res.r - 0.02;
              if (this._clearOf(V3(c.x, 0.02, c.z), V3(c.x, h, c.z), 0.07, res.run)) { this.stand(c, d, res.r, res.run); break; }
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
      if (this.bolts.length) {
        const g = new THREE.CylinderGeometry(0.011, 0.011, 0.085, 6);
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
