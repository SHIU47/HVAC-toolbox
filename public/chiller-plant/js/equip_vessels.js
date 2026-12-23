// ═══════════════════════════════════════════════════════════════════
// 容器/換熱器：板式熱交換器、立式分層蓄冷槽 (TES)、隔膜式膨脹槽
// ═══════════════════════════════════════════════════════════════════
const EquipVessels = (() => {
  const { V3 } = PlantKit;
  const { mesh, mat, finish, worldBox } = EquipMain;
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const cylZ = (r, l, s = 24) => new THREE.CylinderGeometry(r, r, l, s).rotateX(Math.PI / 2);

  // ────────────────────────────────────────────────────────────────
  // 板式熱交換器：固定壓板在局部 +z，接管朝 +z
  // ports: A=局部 x=-pw 欄, B=x=+pw 欄；hi/lo 高低
  // ────────────────────────────────────────────────────────────────
  function plateHX(kit, { id, pos, rotY, W, H, Lp, pw, yLo, yHi, dnA, dnB, type, name }) {
    const g = new THREE.Group();
    g.position.set(...pos); g.rotation.y = rotY || 0;
    const frameM = mat('phxFrame', { color: 0x1e3a8a, metalness: 0.5, roughness: 0.45 });
    const plateM = mat('phxPlate', { color: 0xb6c2cf, metalness: 0.85, roughness: 0.3 });
    const dark = mat('phxDark', { color: 0x1f2937, metalness: 0.7, roughness: 0.4 });
    const bolt = mat('phxBolt', { color: 0xd1d5db, metalness: 0.9, roughness: 0.2 });
    const z0 = Lp / 2, yMid = H / 2 + 0.1;
    mesh(box(W, H, 0.1), frameM, g, [0, yMid, z0]);                // 固定壓板
    mesh(box(W * 0.94, H * 0.94, 0.1), frameM, g, [0, yMid, -z0]);  // 活動壓板
    const nP = Math.round(Lp / 0.03);
    for (let i = 0; i < nP; i++) mesh(box(W * 0.86, H * 0.86, 0.012), plateM, g, [0, yMid, -z0 + 0.06 + i * (Lp - 0.12) / (nP - 1)]);
    // 上導桿/下導桿 + 後支柱
    mesh(cylZ(0.05, Lp + 0.5), dark, g, [0, H + 0.12, -0.25]);
    mesh(cylZ(0.04, Lp + 0.5), dark, g, [0, 0.12, -0.25]);
    mesh(box(0.18, H + 0.2, 0.18), frameM, g, [0, (H + 0.2) / 2, -z0 - 0.42]);
    // 夾緊螺桿 (兩側)
    [-1, 1].forEach(s => [0.25, 0.5, 0.75].forEach(f => {
      mesh(cylZ(0.022, Lp + 0.3), bolt, g, [s * (W / 2 + 0.03), 0.1 + H * f, 0]);
      [z0 + 0.08, -z0 - 0.08].forEach(z => mesh(box(0.06, 0.06, 0.04), dark, g, [s * (W / 2 + 0.03), 0.1 + H * f, z]));
    }));
    mesh(box(W + 0.1, 0.06, 0.3), dark, g, [0, 0.03, z0]);          // 底腳
    // 接管
    const nozzles = {};
    const stub = 0.3;
    [['A', -pw, dnA], ['B', pw, dnB]].forEach(([k, x, dn]) => {
      [['hi', yHi], ['lo', yLo]].forEach(([h, y]) => {
        const r = PLANT_SPEC.PIPE[dn].od / 2;
        mesh(cylZ(r, stub), frameM, g, [x, y, z0 + 0.05 + stub / 2]);
        nozzles[k + '_' + h] = { p: [x, y, z0 + 0.05 + stub], d: [0, 0, 1], dn };
      });
    });
    // 銘牌
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 64;
    const lg = lc.getContext('2d');
    lg.fillStyle = '#0f172a'; lg.fillRect(0, 0, 256, 64);
    lg.fillStyle = '#fff'; lg.font = 'bold 26px monospace'; lg.textAlign = 'center'; lg.fillText(id, 128, 40);
    const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lc) }));
    lb.position.set(0, H - 0.05, z0 + 0.052); g.add(lb);
    const res = finish(kit, g, nozzles, [W + 0.3, H + 0.3, Lp + 1.3], [0, (H + 0.3) / 2, 0.05], { type, id, name });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    const kb = worldBox(g, [-W / 2 - 0.08, 0, -z0 - 0.52], [W / 2 + 0.08, H + 0.2, z0 + 0.1]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 立式分層蓄冷槽：冷水口在底部 (擴散器)、溫水口在頂部
  // ────────────────────────────────────────────────────────────────
  function tes(kit, { id, pos, dia, straight, dn }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const R = dia / 2, y0 = 0.3, hh = dia / 4;   // 2:1 橢圓封頭高度 = D/4
    const clad = mat('tesClad', { color: 0xc9d1d9, metalness: 0.75, roughness: 0.35 });
    const band = mat('tesBand', { color: 0x94a3b8, metalness: 0.85, roughness: 0.3 });
    const dark = mat('tesDark', { color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const nozM = mat('tesNoz', { color: 0x64748b, metalness: 0.8, roughness: 0.3 });
    const yS = y0 + hh, yE = yS + straight;
    mesh(new THREE.CylinderGeometry(R + 0.45, R + 0.5, 0.2, 40), mat('conc', { color: 0x6b7280, roughness: 0.95 }), g, [0, 0.1, 0]);   // 環形基礎
    mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.02, y0 + 0.2, 40, 1, true), dark, g, [0, (y0 + 0.2) / 2, 0]);   // 裙座
    mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, straight, 48), clad, g, [0, (yS + yE) / 2, 0]);
    const hb = mesh(new THREE.SphereGeometry(R + 0.06, 40, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), clad, g, [0, yS, 0]); hb.scale.y = hh / R;
    const ht = mesh(new THREE.SphereGeometry(R + 0.06, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), clad, g, [0, yE, 0]); ht.scale.y = hh / R;
    for (let i = 0; i <= 5; i++) mesh(new THREE.CylinderGeometry(R + 0.075, R + 0.075, 0.04, 48), band, g, [0, yS + 0.1 + i * (straight - 0.2) / 5, 0]);
    // 分層溫度感測器陣列 (南側)
    for (let i = 0; i < 9; i++) {
      const y = yS + 0.3 + i * (straight - 0.6) / 8;
      mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 8).rotateX(Math.PI / 2), nozM, g, [0.45, y, R + 0.14]);
      mesh(box(0.06, 0.08, 0.06), mat('tesTT', { color: 0x0ea5e9, metalness: 0.3, roughness: 0.5 }), g, [0.45, y, R + 0.25]);
    }
    // 爬梯 (北側)
    [-0.22, 0.22].forEach(x => mesh(box(0.04, yE + hh - 0.2, 0.04), band, g, [x, (yE + hh) / 2, -R - 0.22]));
    for (let y = 0.4; y < yE + hh - 0.2; y += 0.3) mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 6).rotateZ(Math.PI / 2), band, g, [0, y, -R - 0.22]);
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10), nozM, g, [0, yE + hh + 0.1, 0]);   // 頂部排氣
    // 接管：皆朝 +x (機房側)。冷水口在底部 (z=0)、溫水口在頂部
    const yCold = yS + 0.3, yWarm = yE - 0.3, stub = 0.3;
    const r = PLANT_SPEC.PIPE[dn].od / 2;
    const xTip = R + stub;
    [yCold, yWarm].forEach(y => {
      const x0 = R - 0.05, L = xTip - x0;
      mesh(new THREE.CylinderGeometry(r, r, L, 20).rotateZ(Math.PI / 2), nozM, g, [x0 + L / 2, y, 0]);
    });
    const nozzles = {
      Cold: { p: [xTip, yCold, 0], d: [1, 0, 0], dn },
      Warm: { p: [xTip, yWarm, 0], d: [1, 0, 0], dn },
    };
    const res = finish(kit, g, nozzles, [dia + 0.6, yE + hh + 0.4, dia + 0.6], [0, (yE + hh + 0.4) / 2, 0],
      { type: 'TESTank', id, name: `${id} 室外立式分層蓄冷槽 (${PLANT_SPEC.design().tesUnitVol.toFixed(0)} m³)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    kit.keepout(V3(pos[0] - R - 0.08, 0, pos[2] - R - 0.26), V3(pos[0] + R + 0.08, yE + hh + 0.25, pos[2] + R + 0.08), id);
    res.levels = { yCold: pos[1] + yCold, yWarm: pos[1] + yWarm };
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 隔膜式膨脹槽 (系統接口在底側, 朝 +x)
  // ────────────────────────────────────────────────────────────────
  function expansionTank(kit, { id, pos, name, color }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const shell = mat('exp' + color, { color, metalness: 0.5, roughness: 0.4 });
    const dark = mat('expDark', { color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const R = 0.38, H = 1.3, yb = 0.35;
    mesh(new THREE.CylinderGeometry(R, R, H, 32), shell, g, [0, yb + H / 2, 0]);
    const t = mesh(new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), shell, g, [0, yb + H, 0]); t.scale.y = 0.45;
    const b = mesh(new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shell, g, [0, yb, 0]); b.scale.y = 0.45;
    mesh(new THREE.CylinderGeometry(R + 0.01, R + 0.01, 0.05, 32), dark, g, [0, yb + H * 0.55, 0]);   // 隔膜法蘭
    [0, 1, 2].forEach(i => { const a = i / 3 * Math.PI * 2; mesh(box(0.05, yb, 0.05), dark, g, [Math.cos(a) * R * 0.8, yb / 2, Math.sin(a) * R * 0.8]); });
    mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 8), mat('brassE', { color: 0xb08d57, metalness: 0.7, roughness: 0.35 }), g, [0, yb + H + R * 0.45 + 0.04, 0]); // 充氣閥
    // 系統接口 DN50 (底部 → 側出 +x)
    const r = PLANT_SPEC.PIPE[50].od / 2;
    mesh(new THREE.CylinderGeometry(r, r, 0.2, 12), dark, g, [0, yb - R * 0.45 - 0.02, 0]);
    mesh(new THREE.CylinderGeometry(r, r, 0.5, 12).rotateZ(Math.PI / 2), dark, g, [0.25, 0.14, 0]);
    const nozzles = { Sys: { p: [0.5, 0.14, 0], d: [1, 0, 0], dn: 50 } };
    const res = finish(kit, g, nozzles, [1.0, 2.2, 1.0], [0, 1.1, 0], { type: 'ExpansionTank', id, name });
    kit.flange(res.nozzles.Sys.p.clone().addScaledVector(res.nozzles.Sys.d, -0.01), res.nozzles.Sys.d, 50);
    kit.keepout(V3(pos[0] - R, 0.2, pos[2] - R), V3(pos[0] + R, yb + H + 0.2, pos[2] + R), id);
    return res;
  }

  return { plateHX, tes, expansionTank };
})();
