// ═══════════════════════════════════════════════════════════════════
// 主設備模型：水冷離心冰機、立式中開雙吸泵、V 型乾冷器
// 每個建構函式回傳 { group, nozzles:{名稱:{p,d,dn}}, select }
// ═══════════════════════════════════════════════════════════════════
const EquipMain = (() => {
  const { V3 } = PlantKit;
  const M = (o) => new THREE.MeshStandardMaterial(o);
  const mats = {};
  const mat = (k, o) => mats[k] || (mats[k] = M(o));

  function mesh(geo, m, parent, pos, rot) {
    const o = new THREE.Mesh(geo, m);
    if (pos) o.position.set(pos[0], pos[1], pos[2]);
    if (rot) o.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    o.castShadow = true; o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  // 局部座標折線管 (含彎頭)，用於設備內部冷媒管
  function tube(parent, pts, r, m, Rb) {
    const Q = pts.map(p => V3(...p));
    const n = Q.length, trim = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) trim[i] = Math.min(Rb, Q[i].distanceTo(Q[i - 1]) * 0.48, Q[i + 1].distanceTo(Q[i]) * 0.48);
    for (let i = 0; i < n - 1; i++) {
      const d = Q[i + 1].clone().sub(Q[i]).normalize();
      const s = Q[i].clone().addScaledVector(d, trim[i]), e = Q[i + 1].clone().addScaledVector(d, -trim[i + 1]);
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, s.distanceTo(e), 18), m);
      o.position.copy(s).add(e).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(V3(0, 1, 0), d);
      o.castShadow = true; parent.add(o);
    }
    for (let i = 1; i < n - 1; i++) {
      const a = Q[i].clone().sub(Q[i - 1]).normalize(), b = Q[i + 1].clone().sub(Q[i]).normalize(), R = trim[i];
      const S = Q[i].clone().addScaledVector(a, -R), E = Q[i].clone().addScaledVector(b, R), C = S.clone().addScaledVector(b, R);
      const X = S.clone().sub(C).normalize(), Y = E.clone().sub(C).normalize();
      const o = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, 12, Math.PI / 2), m);
      o.matrixAutoUpdate = false; o.matrix.makeBasis(X, Y, X.clone().cross(Y)).setPosition(C);
      parent.add(o);
    }
  }
  const cylX = (r, l, s = 28) => new THREE.CylinderGeometry(r, r, l, s).rotateZ(Math.PI / 2);
  const cylZ = (r, l, s = 28) => new THREE.CylinderGeometry(r, r, l, s).rotateX(Math.PI / 2);
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

  function finish(kit, group, nozzlesLocal, selectSize, selectPos, userData) {
    kit.root.add(group);
    group.updateMatrixWorld(true);
    const nozzles = {};
    const q = new THREE.Quaternion(); group.getWorldQuaternion(q);
    Object.entries(nozzlesLocal).forEach(([k, n]) => {
      nozzles[k] = {
        p: group.localToWorld(V3(...n.p)),
        d: V3(...n.d).applyQuaternion(q).normalize(),
        dn: n.dn,
      };
    });
    const sel = new THREE.Mesh(box(...selectSize), new THREE.MeshBasicMaterial({ visible: false }));
    sel.position.set(...selectPos);
    sel.userData = userData;
    group.add(sel);
    group.updateMatrixWorld(true);
    return { group, nozzles, select: sel };
  }
  function worldBox(group, min, max) {
    const b = new THREE.Box3(V3(...min), V3(...max));
    return b.applyMatrix4(group.matrixWorld);
  }

  // ────────────────────────────────────────────────────────────────
  // 水冷離心式冰機 (800 RT)：蒸發器/冷凝器並列，壓縮機+馬達置頂
  // 局部座標：殼管軸向 = x，水室/接管在 -x 端 (2-pass)，蒸發器在 -z 側
  // ────────────────────────────────────────────────────────────────
  function chiller(kit, { id, pos, screenTex }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const paint = mat('chPaint', { color: 0xc7ccd3, metalness: 0.45, roughness: 0.45 });
    const insul = mat('chInsul', { color: 0x1c2330, metalness: 0.05, roughness: 0.92 });
    const wbox = mat('chWB', { color: 0x5b6b80, metalness: 0.6, roughness: 0.4 });
    const dark = mat('chDark', { color: 0x1f2937, metalness: 0.7, roughness: 0.4 });
    const comp = mat('chComp', { color: 0x3f4c5f, metalness: 0.75, roughness: 0.32 });
    const motor = mat('chMotor', { color: 0x27408b, metalness: 0.6, roughness: 0.35 });
    const copper = mat('copper', { color: 0xb87333, metalness: 0.9, roughness: 0.25 });
    const cab = mat('cab', { color: 0xd1d5db, metalness: 0.3, roughness: 0.55 });

    const L = 4.0, R = 0.55, YC = 0.95, ZE = -0.6, ZC = 0.6;
    // 殼體
    mesh(cylX(R + 0.04, L), insul, g, [0, YC, ZE]);                 // 蒸發器 (保溫)
    mesh(cylX(R, L), paint, g, [0, YC, ZC]);                        // 冷凝器
    for (let i = 0; i < 6; i++) mesh(cylX(R + 0.047, 0.03), mat('band', { color: 0x9ca3af, metalness: 0.8, roughness: 0.3 }), g, [-1.7 + i * 0.68, YC, ZE]);
    // 管板 + 水室
    [ZE, ZC].forEach(z => {
      [-L / 2, L / 2].forEach(x => mesh(cylX(R + 0.07, 0.06), dark, g, [x, YC, z]));
      mesh(cylX(R + 0.02, 0.32), wbox, g, [-L / 2 - 0.16, YC, z]);      // 西側水室 (接管側)
      mesh(cylX(R + 0.07, 0.05), dark, g, [-L / 2 - 0.345, YC, z]);     // 水室蓋板
      const dome = mesh(new THREE.SphereGeometry(R + 0.02, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), wbox, g, [L / 2 + 0.06, YC, z]);
      dome.scale.set(1, 0.38, 1); dome.rotation.z = -Math.PI / 2;      // 東側回流水室 (碟形)
      for (let b = 0; b < 16; b++) {
        const a = b / 16 * Math.PI * 2;
        mesh(cylX(0.016, 0.07, 6), mat('boltCh', { color: 0xcbd5e1, metalness: 0.9, roughness: 0.25 }), g, [-L / 2 - 0.345, YC + Math.cos(a) * (R + 0.035), z + Math.sin(a) * (R + 0.035)]);
      }
      // 洩壓閥 (殼頂)
      [-0.9, 0.9].forEach(x => {
        mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 10), copper, g, [x, YC + R + 0.11, z]);
        mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), mat('relief', { color: 0xdc2626, metalness: 0.4, roughness: 0.4 }), g, [x, YC + R + 0.26, z]);
      });
    });
    // 管板支腳 + 底座
    [-L / 2 + 0.12, L / 2 - 0.12].forEach(x => {
      mesh(box(0.28, YC - R + 0.05, 2.5), dark, g, [x, (YC - R + 0.05) / 2, 0]);
      [ZE, ZC].forEach(z => mesh(box(0.3, 0.06, 0.5), mat('pad', { color: 0x111111, roughness: 0.95 }), g, [x, 0.03, z]));
    });
    mesh(box(L - 0.4, 0.12, 0.14), dark, g, [0, 0.36, 0]);
    // 液管 + 膨脹裝置 (冷凝器底 → 蒸發器)
    mesh(cylZ(0.045, 1.2, 12), copper, g, [0.9, 0.33, 0]);
    mesh(box(0.16, 0.16, 0.2), mat('exv', { color: 0x6b7280, metalness: 0.6, roughness: 0.4 }), g, [0.9, 0.33, 0]);
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 12), copper, g, [0.9, 0.48, ZC]);
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 12), copper, g, [0.9, 0.48, ZE]);

    // 壓縮機/馬達底座 (跨兩殼)
    mesh(box(2.1, 0.14, 0.8), dark, g, [-0.25, YC + R + 0.12, 0]);
    const CY = 2.15;
    // IGV 入口導葉箱 + 壓縮機蝸殼 + 齒輪箱 + 半密閉馬達 (軸向 x)
    mesh(cylX(0.27, 0.22), comp, g, [-1.12, CY, 0]);
    mesh(box(0.12, 0.16, 0.12), mat('igvAct', { color: 0xf59e0b, metalness: 0.4, roughness: 0.4 }), g, [-1.12, CY + 0.33, 0.12]);
    mesh(cylX(0.5, 0.3), comp, g, [-0.86, CY, 0]);       // 蝸殼
    mesh(cylX(0.36, 0.24), comp, g, [-0.6, CY, 0]);      // 齒輪箱
    mesh(cylX(0.37, 1.05), motor, g, [0.1, CY, 0]);      // 馬達
    for (let i = 0; i < 9; i++) mesh(cylX(0.385, 0.03), mat('rib', { color: 0x1e3a8a, metalness: 0.6, roughness: 0.35 }), g, [-0.32 + i * 0.105, CY, 0]);
    mesh(cylX(0.32, 0.08), dark, g, [0.66, CY, 0]);
    mesh(box(0.3, 0.2, 0.24), dark, g, [0.1, CY + 0.46, 0]);   // 馬達接線盒
    mesh(box(0.5, 0.35, 0.5), dark, g, [-0.62, YC + R + 0.37, 0]); // 油槽/油泵
    // 吸氣管：蒸發器頂 → 上升 → 轉 +z → 轉 +x 進 IGV
    const suc = mat('suc', { color: 0x3f4c5f, metalness: 0.7, roughness: 0.35 });
    tube(g, [[-1.65, YC + R, ZE], [-1.65, CY, ZE], [-1.65, CY, 0], [-1.23, CY, 0]], 0.17, suc, 0.25);
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 20), dark, g, [-1.65, YC + R + 0.02, ZE]);
    // 排氣管：蝸殼頂 → 上升 → 轉 +z → 下降進冷凝器頂
    tube(g, [[-0.86, CY + 0.45, 0], [-0.86, 2.95, 0], [-0.86, 2.95, 0.7], [-0.86, YC + R - 0.02, 0.7]], 0.14, suc, 0.25);
    mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 20), dark, g, [-0.86, YC + R + 0.01, 0.7]);
    // 啟動/變頻盤 (機組型，裝在冷凝器側)
    mesh(box(1.3, 1.7, 0.5), cab, g, [0.7, 1.05, ZC + R + 0.33]);
    mesh(box(1.26, 0.03, 0.02), dark, g, [0.7, 1.4, ZC + R + 0.59]);
    for (let i = 0; i < 6; i++) mesh(box(0.5, 0.02, 0.01), dark, g, [0.95, 0.4 + i * 0.07, ZC + R + 0.585]);
    // HMI 控制面板 (蒸發器側)
    mesh(box(0.7, 0.9, 0.14), mat('hmi', { color: 0x0f172a, roughness: 0.7 }), g, [0.3, 1.55, ZE - R - 0.16]);
    mesh(box(0.06, 0.9, 0.06), dark, g, [0.3, 1.0, ZE - R - 0.08]);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.3), new THREE.MeshBasicMaterial({ map: screenTex }));
    scr.position.set(0.3, 1.66, ZE - R - 0.235); scr.rotation.y = Math.PI; g.add(scr);
    const leds = [];
    [[0.1, 0x22c55e], [0.18, 0x22c55e], [0.26, 0xfbbf24], [0.34, 0x22c55e]].forEach(([x, c]) => {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: c }));
      l.position.set(x + 0.1, 1.38, ZE - R - 0.235); g.add(l); leds.push(l);
    });
    // 銘牌
    const npc = document.createElement('canvas'); npc.width = 512; npc.height = 128;
    const c2 = npc.getContext('2d');
    c2.fillStyle = '#0f172a'; c2.fillRect(0, 0, 512, 128);
    c2.strokeStyle = '#38bdf8'; c2.lineWidth = 4; c2.strokeRect(3, 3, 506, 122);
    c2.textAlign = 'center'; c2.fillStyle = '#38bdf8'; c2.font = 'bold 34px monospace'; c2.fillText(id, 256, 52);
    c2.fillStyle = '#cbd5e1'; c2.font = '20px monospace'; c2.fillText('CENTRIFUGAL 800 RT · R-134a · VSD', 256, 96);
    const np = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(npc) }));
    np.position.set(-1.0, 0.62, ZE - R - 0.045); np.rotation.y = Math.PI; g.add(np);

    // 接管 (西側水室蓋板, 2-pass：下進上出)
    const wbFace = -L / 2 - 0.37;
    const noz = (dn, y, z) => {
      const r = PLANT_SPEC.PIPE[dn].od / 2, l = 0.28;
      mesh(cylX(r, l, 20), wbox, g, [wbFace - l / 2, y, z]);
      return wbFace - l;
    };
    const ex = noz(300, 0.66, ZE); noz(300, 1.24, ZE);
    noz(350, 0.66, ZC); noz(350, 1.24, ZC);
    const nozzles = {
      CHW_In: { p: [ex, 0.66, ZE], d: [-1, 0, 0], dn: 300 },
      CHW_Out: { p: [ex, 1.24, ZE], d: [-1, 0, 0], dn: 300 },
      CW_In: { p: [ex, 0.66, ZC], d: [-1, 0, 0], dn: 350 },
      CW_Out: { p: [ex, 1.24, ZC], d: [-1, 0, 0], dn: 350 },
    };
    const res = finish(kit, g, nozzles, [5.0, 2.9, 2.6], [0, 1.45, 0.15], { type: 'Chiller', id, name: `${id} 水冷離心冰機 (800 RT)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    res.leds = leds;
    const kb = worldBox(g, [-L / 2 - 0.4, 0, -1.25], [L / 2 + 0.3, 2.95, ZC + R + 0.6]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 立式中開雙吸離心泵 (Vertical split-case, double suction)
  // 局部：泵軸 = y (馬達直立於上方)，吸入口 -x、吐出口 +x 同一中心線 (z=0)
  //       泵軸相對接管中心線偏 +z；中開面為含軸心的垂直面，前半殼朝 +z 拆卸，管路與馬達不動
  // ────────────────────────────────────────────────────────────────
  function verticalSplitCasePump(kit, { id, pos, dnS, dnD, motorKW, color }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const casing = mat('pCase', { color: 0x1e3a8a, metalness: 0.55, roughness: 0.4 });
    const motorM = mat('pMotor' + color, { color, metalness: 0.5, roughness: 0.4 });
    const dark = mat('pDark', { color: 0x1f2937, metalness: 0.7, roughness: 0.4 });
    const guard = mat('pGuard', { color: 0xf59e0b, metalness: 0.3, roughness: 0.5 });
    const conc = mat('conc', { color: 0x6b7280, roughness: 0.95 });
    const boltM = mat('pBolt', { color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 });
    const copper = mat('copper', { color: 0xb87333, metalness: 0.9, roughness: 0.25 });
    const PS = PLANT_SPEC.PIPE[dnS], PD = PLANT_SPEC.PIPE[dnD];
    const cylY = (r, l, s = 32) => new THREE.CylinderGeometry(r, r, l, s);
    const NY = 1.0, SZ = 0.24;         // 接管中心高度、泵軸偏心
    const CH = 0.33;                   // 泵殼半高

    // 基礎台 + 底板 + 四腳泵座 (泵殼下方留空，可檢修下軸承)
    mesh(box(1.3, 0.15, 1.35), conc, g, [0, 0.075, SZ]);
    mesh(box(1.0, 0.05, 1.05), dark, g, [0, 0.175, SZ]);
    const yTop = NY - CH;              // 泵殼底面
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => {
      mesh(box(0.12, yTop - 0.22, 0.12), casing, g, [sx * 0.3, (yTop + 0.18) / 2, SZ + sz * 0.27]);
      mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 6), boltM, g, [sx * 0.43, 0.225, SZ + sz * 0.45]);
    }));
    mesh(box(0.78, 0.04, 0.72), casing, g, [0, yTop - 0.02, SZ]);

    // 泵殼：中央蝸殼 + 上下兩側吸入室 (葉輪雙面進水)
    mesh(cylY(0.45, 0.24, 40), casing, g, [0, NY, SZ]);
    [-1, 1].forEach(s => {
      mesh(new THREE.CylinderGeometry(s > 0 ? 0.3 : 0.39, s > 0 ? 0.39 : 0.3, CH - 0.12, 36), casing, g, [0, NY + s * (0.12 + (CH - 0.12) / 2), SZ]);
      tube(g, [[-0.4, NY, 0], [-0.3, NY + s * 0.2, 0.06], [-0.12, NY + s * 0.2, SZ - 0.06]], 0.13, casing, 0.1);   // 吸入流道分流至上下
    });
    const sL = 0.36, dL = 0.32;
    mesh(cylX(PS.od / 2, sL + 0.12), casing, g, [-0.3 - sL / 2 + 0.06, NY, 0]);   // 吸入口
    mesh(cylX(PD.od / 2, dL + 0.2), casing, g, [0.3 + dL / 2 - 0.1, NY, 0]);      // 吐出口
    // 垂直中開法蘭面 + 螺栓 (朝 +z)
    mesh(box(1.04, 0.3, 0.06), dark, g, [0, NY, SZ]);
    mesh(box(0.86, CH * 2, 0.06), dark, g, [0, NY, SZ]);
    [-1, 1].forEach(sx => {
      [-0.1, 0.1].forEach(y => mesh(cylZ(0.018, 0.1, 6), boltM, g, [sx * 0.485, NY + y, SZ]));
      [-0.28, -0.21, 0.21, 0.28].forEach(y => mesh(cylZ(0.016, 0.1, 6), boltM, g, [sx * 0.4, NY + y, SZ]));
    });
    mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), dark, g, [0, NY + 0.1, SZ + 0.47]);   // 前半殼吊耳

    // 下軸承座、上軸封/軸承座
    mesh(cylY(0.13, 0.2, 20), dark, g, [0, yTop - 0.13, SZ]);
    mesh(cylY(0.17, 0.03, 20), dark, g, [0, yTop - 0.05, SZ]);
    const yC = NY + CH;                // 泵殼頂面
    mesh(cylY(0.2, 0.05, 24), dark, g, [0, yC + 0.025, SZ]);
    mesh(cylY(0.12, 0.16, 20), dark, g, [0, yC + 0.12, SZ]);
    // 軸封沖洗管：蝸殼高壓側 → 上軸封 (立式泵防止軸封積氣)
    tube(g, [[0.36, NY + 0.1, SZ + 0.16], [0.36, yC + 0.13, SZ + 0.16], [0.1, yC + 0.13, SZ + 0.04]], 0.009, copper, 0.04);

    // 馬達座 (四柱) + 聯軸器 + 護罩
    const mr = 0.2 + motorKW / 900, ml = 0.75 + motorKW / 300;
    const yM = yC + 0.46;              // 馬達法蘭面
    mesh(cylY(mr + 0.05, 0.04, 32), casing, g, [0, yC + 0.02, SZ]);
    mesh(cylY(mr + 0.05, 0.04, 32), casing, g, [0, yM - 0.02, SZ]);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4, r = mr + 0.005;
      mesh(box(0.07, 0.42, 0.07), casing, g, [Math.cos(a) * r, yC + 0.23, SZ + Math.sin(a) * r], [0, -a, 0]);
    }
    mesh(cylY(0.035, 0.46, 14), boltM, g, [0, yC + 0.23, SZ]);
    mesh(cylY(0.145, 0.22, 24), guard, g, [0, yC + 0.31, SZ]);

    // 立式法蘭馬達 (TEFC, IM V1)
    const my = yM + 0.04 + ml / 2;
    mesh(cylY(mr + 0.05, 0.04, 32), motorM, g, [0, yM + 0.02, SZ]);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.12, 6), boltM, g, [Math.cos(a) * (mr + 0.032), yM, SZ + Math.sin(a) * (mr + 0.032)]);
    }
    mesh(cylY(mr, ml), motorM, g, [0, my, SZ]);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      mesh(box(0.05, ml * 0.88, 0.016), motorM, g, [Math.cos(a) * (mr + 0.02), my + 0.02, SZ + Math.sin(a) * (mr + 0.02)], [0, -a, 0]);
    }
    const yF = my + ml / 2;
    mesh(cylY(mr + 0.03, 0.18), dark, g, [0, yF + 0.09, SZ]);              // 風扇罩
    mesh(new THREE.CylinderGeometry(mr + 0.05, mr + 0.06, 0.025, 32), dark, g, [0, yF + 0.235, SZ]);   // 防護頂蓋
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      mesh(cylY(0.01, 0.05, 6), dark, g, [Math.cos(a) * mr, yF + 0.2, SZ + Math.sin(a) * mr]);
    }
    mesh(box(0.22, 0.28, 0.26), motorM, g, [mr + 0.12, my - 0.05, SZ]);     // 接線盒
    [-1, 1].forEach(s => mesh(new THREE.TorusGeometry(0.035, 0.011, 8, 16), dark, g, [s * (mr + 0.04) * 0.707, yF - 0.04, SZ - s * (mr + 0.04) * 0.707], [0, Math.PI / 4, 0]));

    // 銘牌 (馬達前後兩面)
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 96;
    const lg = lc.getContext('2d');
    lg.fillStyle = '#0f172a'; lg.fillRect(0, 0, 256, 96);
    lg.fillStyle = '#fff'; lg.font = 'bold 42px monospace'; lg.textAlign = 'center'; lg.fillText(id, 128, 46);
    lg.fillStyle = '#94a3b8'; lg.font = '24px monospace'; lg.fillText(`${motorKW} kW · VFD`, 128, 80);
    const lm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lc) });
    [1, -1].forEach(s => {
      const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), lm);
      lb.position.set(0, my + 0.1, SZ + s * (mr + 0.055)); if (s < 0) lb.rotation.y = Math.PI; g.add(lb);
    });

    const nozzles = {
      Suction: { p: [-0.3 - sL, NY, 0], d: [-1, 0, 0], dn: dnS },
      Discharge: { p: [0.3 + dL, NY, 0], d: [1, 0, 0], dn: dnD },
    };
    const top = yF + 0.25;
    const res = finish(kit, g, nozzles, [1.4, top, 1.4], [0, top / 2, SZ], { type: 'Pump', id, name: `${id} 立式中開雙吸泵 (${motorKW} kW)` });
    const kb = worldBox(g, [-0.62, 0, SZ - 0.5], [0.62, top, SZ + 0.5]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // V 型乾冷器：兩片傾斜盤管呈 V 型，頂部 2×6 風扇上吹
  // 局部：長軸 = x，配管端在 +x (上進下出)
  // ────────────────────────────────────────────────────────────────
  let _fin, _guard, _blades, guardGeo;
  function finMat() {
    if (_fin) return _fin;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#9aa6b2'; g.fillRect(0, 0, 256, 128);
    for (let x = 0; x < 256; x += 3) { g.fillStyle = x % 6 ? '#7b8794' : '#b8c2cc'; g.fillRect(x, 0, 1, 128); }
    for (let y = 8; y < 128; y += 16) for (let x = 6; x < 256; x += 22) { g.fillStyle = 'rgba(184,115,51,0.55)'; g.fillRect(x, y, 4, 2); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1);
    _fin = M({ map: t, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide });
    return _fin;
  }
  function guardMat() {
    if (_guard) return _guard;
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 3;
    for (let r = 18; r < 128; r += 14) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 126, 128 + Math.sin(a) * 126); g.stroke(); }
    _guard = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
    return _guard;
  }
  function bladeGeo(R) {
    if (_blades) return _blades;
    const shapes = [];
    for (let b = 0; b < 6; b++) {
      const a0 = b / 6 * Math.PI * 2, s = new THREE.Shape();
      const pt = (rr, aa) => [Math.cos(a0 + aa) * rr, Math.sin(a0 + aa) * rr];
      s.moveTo(...pt(0.1, -0.18)); s.lineTo(...pt(R * 0.97, -0.08)); s.lineTo(...pt(R * 0.97, 0.16)); s.lineTo(...pt(0.1, 0.2)); s.closePath();
      shapes.push(s);
    }
    _blades = new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2);
    return _blades;
  }

  function dryCooler(kit, { id, pos, rotY, fans }) {
    const g = new THREE.Group();
    g.position.set(...pos); g.rotation.y = rotY || 0;
    const frame = mat('dcFrame', { color: 0xd6dbe0, metalness: 0.45, roughness: 0.5 });
    const dark = mat('dcDark', { color: 0x374151, metalness: 0.6, roughness: 0.45 });
    const bladeM = mat('dcBlade', { color: 0x1f2937, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide });
    const hdr = mat('dcHdr', { color: 0xb87333, metalness: 0.8, roughness: 0.3 });
    const L = 12.6, W = 2.3, YB = 0.9, YT = 2.5, ZB = 0.32;
    const zt = W / 2;
    // V 型盤管
    const slant = Math.hypot(zt - ZB, YT - YB), ang = Math.atan2(zt - ZB, YT - YB);
    [1, -1].forEach(s => {
      const c = mesh(box(L - 0.12, slant, 0.14), finMat(), g, [0, (YB + YT) / 2, s * (zt + ZB) / 2]);
      c.rotation.x = s * ang;
    });
    // 端板/隔板 (V 形)
    const sh = new THREE.Shape();
    sh.moveTo(-ZB - 0.05, YB - 0.05); sh.lineTo(ZB + 0.05, YB - 0.05); sh.lineTo(zt + 0.02, YT); sh.lineTo(-zt - 0.02, YT); sh.closePath();
    const endGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }).rotateY(Math.PI / 2);
    const nSec = fans / 2;
    for (let i = 0; i <= nSec; i++) mesh(endGeo, i === 0 || i === nSec ? frame : dark, g, [-L / 2 + i * L / nSec - 0.025, 0, 0]);
    // 頂部風扇甲板 + 底部集水盤
    mesh(box(L + 0.06, 0.06, W + 0.04), frame, g, [0, YT + 0.03, 0]);
    mesh(box(L, 0.05, ZB * 2 + 0.1), dark, g, [0, YB - 0.04, 0]);
    // 立柱 + 縱樑 + 斜撐
    for (let i = 0; i <= nSec; i++) {
      const x = -L / 2 + i * L / nSec;
      [-zt + 0.06, zt - 0.06].forEach(z => mesh(box(0.1, YT, 0.1), frame, g, [x, YT / 2, z]));
      mesh(box(0.08, 0.08, W - 0.1), frame, g, [x, 0.3, 0]);
    }
    [-zt + 0.06, zt - 0.06].forEach(z => { mesh(box(L, 0.08, 0.08), frame, g, [0, YB - 0.1, z]); mesh(box(L, 0.08, 0.08), frame, g, [0, 0.3, z]); });
    // 風扇 (2 列)
    const fanR = 0.5, fanY = YT + 0.06;
    const shroud = new THREE.CylinderGeometry(fanR + 0.04, fanR + 0.04, 0.32, 32, 1, true);
    const rotors = [];
    for (let i = 0; i < nSec; i++) {
      const x = -L / 2 + (i + 0.5) * L / nSec;
      [-0.57, 0.57].forEach(z => {
        mesh(shroud, mat('dcShroud', { color: 0x4b5563, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }), g, [x, fanY + 0.16, z]);
        const bl = mesh(bladeGeo(fanR), bladeM, g, [x, fanY + 0.12, z]);
        rotors.push(bl);
        mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 14), dark, g, [x, fanY + 0.08, z]);
        const gd = new THREE.Mesh(guardGeo || (guardGeo = new THREE.CircleGeometry(fanR + 0.04, 32).rotateX(-Math.PI / 2)), guardMat());
        gd.position.set(x, fanY + 0.32, z); g.add(gd);
      });
    }
    // 盤管集管 (配管端 +x)：上=進水、下=出水
    const hx = L / 2 + 0.16;
    [1, -1].forEach(s => {
      const p0 = V3(hx, YB + 0.06, s * (ZB + 0.04)), p1 = V3(hx, YT - 0.1, s * (zt - 0.06));
      const len = p0.distanceTo(p1);
      const m = mesh(new THREE.CylinderGeometry(0.065, 0.065, len, 14), hdr, g, [(p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2]);
      m.rotation.x = Math.atan2(p1.z - p0.z, p1.y - p0.y);
    });
    const YI = 2.25, YO = 1.05;
    const zIn = (YI - YB) / (YT - YB) * (zt - ZB) + ZB, zOut = (YO - YB) / (YT - YB) * (zt - ZB) + ZB;
    mesh(cylZ(0.08, zIn * 2, 16), hdr, g, [hx, YI, 0]);
    mesh(cylZ(0.08, zOut * 2, 16), hdr, g, [hx, YO, 0]);
    const stub = 0.3;
    mesh(cylX(0.084, stub, 16), hdr, g, [hx + stub / 2, YI, 0]);
    mesh(cylX(0.084, stub, 16), hdr, g, [hx + stub / 2, YO, 0]);
    // 電源隔離開關箱
    mesh(box(0.12, 0.5, 0.4), mat('dcBox', { color: 0x9ca3af, metalness: 0.4, roughness: 0.5 }), g, [L / 2 + 0.1, 1.55, -0.8]);
    // 銘牌
    const lc = document.createElement('canvas'); lc.width = 512; lc.height = 96;
    const lg = lc.getContext('2d');
    lg.fillStyle = '#0f172a'; lg.fillRect(0, 0, 512, 96);
    lg.fillStyle = '#e2e8f0'; lg.font = 'bold 32px monospace'; lg.textAlign = 'center'; lg.fillText(id + '  V-TYPE DRY COOLER', 256, 40);
    lg.fillStyle = '#94a3b8'; lg.font = '22px monospace'; lg.fillText(`${PLANT_SPEC.D.dcUnitKW} kW · ${fans}×Ø910 EC FAN`, 256, 78);
    const lb = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lc), side: THREE.DoubleSide }));
    lb.position.set(L / 2 + 0.03, 2.25, 0.65); lb.rotation.y = Math.PI / 2; g.add(lb);

    const nozzles = {
      In: { p: [hx + stub, YI, 0], d: [1, 0, 0], dn: 150 },
      Out: { p: [hx + stub, YO, 0], d: [1, 0, 0], dn: 150 },
    };
    const res = finish(kit, g, nozzles, [L + 0.6, 2.9, W + 0.1], [0.2, 1.45, 0], { type: 'DryCooler', id, name: `${id} V 型乾冷器 (${PLANT_SPEC.D.dcUnitKW} kW)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, 150));
    res.rotors = rotors;
    const kb = worldBox(g, [-L / 2 - 0.05, 0, -zt - 0.02], [hx + 0.1, YT + 0.4, zt + 0.02]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  return { chiller, verticalSplitCasePump, dryCooler, mesh, mat, finish, worldBox };
})();
