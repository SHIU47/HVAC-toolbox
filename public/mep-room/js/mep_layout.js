// ═══════════════════════════════════════════════════════════════════
// 機房配置 (x 東+、z 南+)；電力由西向東：變電站 → MV 盤 → SST → 800 VDC 盤 → 幹線出白區
//   A 側在北 (z<0)、B 側在南 (z>0)，中間防火玻璃隔間分離
//   高度分層：DC 幹線 3.5 / SST-A,B 進線 3.6 (x<-6) / SST 輸出 3.0 / 電池母線 2.9 / 發電機電纜 4.1
// ═══════════════════════════════════════════════════════════════════
const MepLayout = (() => {
  const { M, std, box, plate, sprite, run, CEIL } = MepKit, E = MepEquip, D = POWER.D;
  const C = { mv: '#f59e0b', gen: '#f97316', aux: '#94a3b8', bat: '#a78bfa', cap: '#e879f9', A: '#0ea5e9', B: '#22c55e' };
  const ROOM = { x0: -14, x1: 9.5, z0: -8.7, z1: 8.7 };
  const X = { mv: -10.5, sstIn: -6.1, ph: [-5.05, -3.95, -2.85], sstOut: -1.85, main: 0.9, bess: 1.8, cap: 2.6, f1: 3.4, f2: 4.2, imd: 5.0, bat0: -0.2, batP: 0.75, sc: 4.45 };
  const Z = { side: 4.3, bat: 7.6, aux: 1.5 }, MVZ = i => -3.75 + i * 0.75;

  function build(scene) {
    const root = new THREE.Group(); scene.add(root);
    const out = { root, interactables: [], gensets: [], doors: [], units: [] };
    const put = (g, x, z, rot, data) => {
      g.position.set(x, 0, z); g.rotation.y = rot; root.add(g);
      if (data) {
        const s = g.size, hit = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.y = s.h / 2; hit.userData = { front: [Math.sin(rot), Math.cos(rot)], ...data, group: g }; g.add(hit); out.interactables.push(hit);
      }
      if (g.door) out.doors.push(g); out.units.push(g);
      return g;
    };
    const item = (type, side, tag, name, rating, role, up, down, maint) => ({ type, side, tag, name, rating, role, up, down, maint });
    shell(root);
    Substation.build(root, put, item);

    // ── MV 開關設備 (正面朝東) ───────────────────────────────
    const E90 = Math.PI / 2, mvR = '24 kV · 630 A · 25 kA/1s · VCB';
    [['UA', 'A', 'in', '市電 A 進線', 'VCB 630 A', '接受主變壓器 MTR-A 二次側 22.8 kV，逆送與欠壓保護', 'MTR-A', 'MV Bus-A'],
     ['MA', 'A', 'pt', '計量 / PT A', 'MOF · 比壓器', '電度計量與保護/同步用比壓器', 'MV Bus-A', '保護電驛、電表'],
     ['SA', 'A', 'fdr', 'SST-A 饋線', 'VCB 630 A', '供應 SST-A', 'MV Bus-A', 'SST-A 輸入櫃'],
     ['XA', 'A', 'fdr', '輔助變壓器 A', 'VCB 630 A', '供應 TR-XA (冰機、泵、空調、照明)', 'MV Bus-A', 'TR-XA'],
     ['GA', 'A', 'gen', '發電機 G1 進線', 'VCB · 與市電連鎖', '市電雙路失電時投入；與市電進線電氣+機械連鎖', 'TR-G1', 'MV Bus-A'],
     ['TIE', 'N', 'tie', '母線聯絡', 'VCB · 常開 N.O.', '單路市電失電時自動投入，另一路市電帶全載', 'MV Bus-A', 'MV Bus-B'],
     ['GB', 'B', 'gen', '發電機 G2 進線', 'VCB · 與市電連鎖', '市電雙路失電時投入；與市電進線電氣+機械連鎖', 'TR-G2', 'MV Bus-B'],
     ['XB', 'B', 'fdr', '輔助變壓器 B', 'VCB 630 A', '供應 TR-XB (冰機、泵、空調、照明)', 'MV Bus-B', 'TR-XB'],
     ['SB', 'B', 'fdr', 'SST-B 饋線', 'VCB 630 A', '供應 SST-B', 'MV Bus-B', 'SST-B 輸入櫃'],
     ['MB', 'B', 'pt', '計量 / PT B', 'MOF · 比壓器', '電度計量與保護/同步用比壓器', 'MV Bus-B', '保護電驛、電表'],
     ['UB', 'B', 'in', '市電 B 進線', 'VCB 630 A', '接受主變壓器 MTR-B 二次側 22.8 kV，逆送與欠壓保護', 'MTR-B', 'MV Bus-B'],
    ].forEach(([tag, side, kind, t, sub, role, up, down], i) => put(E.mvCubicle({ title: t, sub, side, kind }), X.mv, MVZ(i), E90,
      item('MV', side, 'MV-' + tag, t, mvR, role, up, down, '斷路器年度動作特性、絕緣電阻與接觸電阻測試；電驛跳脫測試；操作前驗電接地')));
    sprite(root, ['22.8 kV 高壓開關設備', '雙市電進線 + 母聯 + 發電機進線'], X.mv, 3.15, 0, '#fbbf24', 0.8);

    ['A', 'B'].forEach(k => {
      const s = k === 'A' ? -1 : 1, z = s * Z.side, rot = k === 'A' ? 0 : Math.PI, c = C[k];
      // ── MV → SST / 輔助變壓器 ──
      const zs = s * 2.25, za = s * Z.aux;
      run(root, [[X.mv, 2.4, zs], [X.mv, 3.6, zs], [X.sstIn, 3.6, zs], [X.sstIn, 3.6, z], [X.sstIn, 2.3, z]], { group: 'sst' + k + '_mv', color: C.mv });
      run(root, [[X.mv, 2.4, za], [X.mv, 3.3, za], [-6.2, 3.3, za], [-6.2, 1.9, za]], { group: 'aux' + k, color: C.aux });
      // ── SST ──
      const sst = item('SST', k, 'SST-' + k, `固態變壓器 SST-${k}`, `${D.sstKW} kW · 22.8 kVAC → 800 VDC`, `每相 ${POWER.cells.perPhase} 級串聯 H 橋 (含 N+1)，經高頻隔離 DC/DC 並聯輸出 800 VDC；單側可帶 100% IT 負載`, 'MV-S' + k, 'DCB-' + k, '功率模組可抽換；檢查液冷接頭、冷媒流量與濾網；停機後待直流鏈電容放電完成再開門');
      put(E.sstInput(k), X.sstIn, z, rot, sst);
      // 由 -x 往 +x 依序 R/S/T (B 側自正面看為鏡像)
      X.ph.forEach((x, i) => put(E.sstPhase(k, 'RST'[i]), x, z, rot, sst));
      put(E.sstOutput(k), X.sstOut, z, rot, sst);
      sprite(root, [`SST-${k} 固態變壓器`, `22.8 kVAC → 800 VDC · ${D.sstKW} kW`], -3.6, 3.3, z, E.HEX[k], 0.85);
      run(root, [[X.sstOut, 2.3, z], [X.sstOut, 3.0, z], [X.main, 3.0, z], [X.main, 2.3, z]], { kind: 'bus', group: 'sst' + k + '_dc', color: c });
      // ── 800 VDC 盤 ──
      const dc = (tag, kind, t, sub, role, up, down) => put(E.dcCubicle({ title: t, sub, side: k, kind, w: kind === 'main' ? 0.98 : 0.78 }), X[{ M: 'main', E: 'bess', C: 'cap', F1: 'f1', F2: 'f2', I: 'imd' }[tag]], z, rot,
        item('DCB', k, `DCB-${k}-${tag}`, `800 VDC 盤 ${k} · ${t}`, sub, role, up, down, '直流無零交越，須用固態/混合式斷路器；開門前驗電並確認 L+、L− 對地皆無壓；紅外線檢查接點'));
      dc('M', 'main', '主進線', `SSCB ${D.busA} A`, 'SST 輸出主開關，固態斷路器微秒級切離故障', 'SST-' + k, '800 VDC Bus-' + k);
      dc('E', 'fdr', '電池饋線', 'SSCB 2500 A', '電池櫃雙向 DC/DC 併入母線', 'BAT-' + k, '800 VDC Bus-' + k);
      dc('C', 'fdr', '電容饋線', 'SSCB 1600 A', '吸收 GPU 同步運算的毫秒級功率脈動，避免傳到市電側', 'CAP-' + k, '800 VDC Bus-' + k);
      dc('F1', 'fdr', '白區幹線', `SSCB ${D.busA} A`, '供應白區 800 VDC 匯流排幹線', '800 VDC Bus-' + k, '白區 Busway-' + k);
      dc('F2', 'spare', '備用饋線', 'SSCB 2500 A (開路)', '未來擴充', '800 VDC Bus-' + k, '—');
      dc('I', 'imd', '絕緣監測', 'IMD · 高阻接地', '中點高阻接地，L+ / L− 對地各 ±400 V；單點接地僅告警不跳脫', '800 VDC Bus-' + k, 'BMS / EPMS');
      sprite(root, [`800 VDC 配電盤 ${k}`, `L+ / L− / PE · ±400 V 對地`], 3.2, 2.95 + 1.15, z, E.HEX[k], 0.8);
      // ── 電池、超級電容 ──
      const zb = s * Z.bat;
      for (let i = 0; i < D.batCab; i++) {
        const x = X.bat0 + i * X.batP;
        put(E.battery(k, i + 1), x, zb, rot, item('Battery', k, `BAT-${k}${i + 1}`, `鋰鐵電池櫃 BAT-${k}${i + 1}`, `${D.batCabKW} kW / ${D.batCabKWh} kWh · LFP`, `直接支撐 800 VDC 母線 (不經逆變器)；本側 ${D.batCab} 櫃 ${POWER.sideKWh} kWh`, 'DCB-' + k + '-E', '800 VDC Bus-' + k, '檢查單體壓差、溫度與 DC/DC 風扇；氣體偵測與消防連動；DC 隔離後仍帶電'));
        run(root, [[x, 2.3, zb], [x, 2.9, zb]], { kind: 'bus', group: 'bat' + k, color: C.bat, w: 0.12, h: 0.1, hang: false });
      }
      run(root, [[X.bat0, 2.9, zb], [X.bess, 2.9, zb], [X.bess, 2.9, z], [X.bess, 2.3, z]], { kind: 'bus', group: 'bat' + k, color: C.bat });
      run(root, [[X.bat0 + 5 * X.batP, 2.9, zb], [X.bess, 2.9, zb]], { kind: 'bus', group: 'bat' + k, color: C.bat });
      put(E.supercap(k), X.sc, zb, rot, item('Cap', k, 'CAP-' + k, `超級電容櫃 CAP-${k}`, `${D.capKW} kW × ${D.capSec} s`, '平抑 AI 訓練負載的快速升降載，並銜接電池與市電切換的瞬間', 'DCB-' + k + '-C', '800 VDC Bus-' + k, '量測容量衰減與 ESR；維修前完全放電並短接'));
      run(root, [[X.sc, 2.3, zb], [X.sc, 2.9, zb], [X.sc, 2.9, s * 6.2], [X.cap, 2.9, s * 6.2], [X.cap, 2.9, z], [X.cap, 2.3, z]], { kind: 'bus', group: 'cap' + k, color: C.cap, w: 0.2, h: 0.14 });
      sprite(root, [`儲能 ${k}：LFP ${D.batCab} 櫃 + 超級電容`, `${POWER.bankKW} kW / ${POWER.sideKWh} kWh`], 2.0, 3.45, zb, '#c4b5fd', 0.8);
      // ── 輔助電源 (冰機/泵仍為 AC) ──
      const ra = k === 'A' ? Math.PI : 0;
      put(E.auxTx(k), -6.2, za, ra, item('Aux', k, 'TR-X' + k, `輔助變壓器 TR-X${k}`, `${D.auxKVA} kVA · 22.8 kV / 380 V 模鑄乾式`, '供應冰水主機、泵浦、空調與照明等 AC 負載', 'MV-X' + k, 'MCC-' + k, '清潔線圈、檢查溫控與風扇、鎖緊端子'));
      put(E.acPanel(k), -4.75, za, ra, item('Aux', k, 'MCC-' + k, `低壓盤 MCC-${k}`, '380 VAC · 800 A', '冰水主機、CDU 泵、空調、照明配電', 'TR-X' + k, '冰水動力中心 / CDU / 空調', '年度紅外線與絕緣檢測'));
      run(root, [[-5.4, 1.4, za], [-5.2, 1.4, za]], { group: 'aux' + k, color: C.aux, hang: false });
      run(root, [[-4.75, 2.0, za], [-4.75, CEIL - 0.1, za]], { group: 'aux' + k, color: C.aux, hang: false });
      // ── 幹線穿牆出白區 ──
      run(root, [[X.f1, 2.3, z], [X.f1, 3.5, z], [10.6, 3.5, z]], { kind: 'bus', group: 'dc' + k, color: c });
      sprite(root, [`800 VDC 幹線 ${k}`, `${D.busA} A · 2P+PE`], 7.8, 4.05, z, E.HEX[k], 0.65);
      box(root, 0.16, 0.42, 0.56, M.dark(), ROOM.x1, 3.5, z);       // 防火填塞穿牆框
      plate(root, [`往白區 ${k} 路`, '800 VDC'], 0.9, 9.42, 2.95, z, E.HEX[k], -Math.PI / 2);
      // ── 發電機 ──
      const n = k === 'A' ? 1 : 2, zg = k === 'A' ? -13 : -17.6;
      const gs = createDetailedGenerator(); gs.size = { w: 5.4, h: 2.8, d: 2.2 };
      put(gs, -0.6, zg, Math.PI, item('Generator', k, 'EDG-0' + n, `柴油發電機 EDG-0${n}`, `${D.genKW} kW / ${D.genKVA} kVA · ${D.genV} V 60 Hz`, '雙路市電失電時啟動，經升壓變壓器供電至 MV 母線；單台即可帶全載 (N+1)', '日用油箱 + 啟動電瓶', 'TR-G' + n, '每月帶載試車；檢查油量、冷卻水、電瓶與排煙管'));
      out.gensets.push(gs);
      plate(gs.canopyAssembly, ['EDG-0' + n, `${D.genKW} kW / ${D.genKVA} kVA`], 1.3, -1.4, 1.95, -0.955, '#fdba74', Math.PI);
      put(E.stepUp(n), -6.2, zg, 0, item('Aux', k, 'TR-G' + n, `發電機升壓變壓器 TR-G${n}`, `${D.genKVA} kVA · ${D.genV} V / 22.8 kV`, '將發電機低壓升至 22.8 kV，併入 MV 母線', 'EDG-0' + n, 'MV-G' + k, '油中氣體分析、油位油溫、套管清潔'));
      run(root, [[-3.2, 0.05, zg], [-5.5, 0.05, zg]], { kind: 'floor', group: 'gen' + k, color: C.gen });
      const xg = k === 'A' ? X.mv : X.mv - 0.45;
      run(root, [[-6.2, 2.0, zg + 0.15], [-6.2, 4.1, zg + 0.15], [xg, 4.1, zg + 0.15], [xg, 4.1, s * 0.75], [xg, 2.4, s * 0.75]], { group: 'gen' + k, color: C.gen, hang: false });
      for (let zz = zg + 1.5; zz < -9; zz += 3) [-0.25, 0.25].forEach(dx => box(root, 0.06, 4.0, 0.06, M.tray(), xg + dx, 2.0, zz));
    });

    sprite(root, ['柴油發電機 N+1', `${D.genCount} × ${D.genKW} kW`], -1, 4.6, -15.3, '#fdba74', 0.9);
    out.units.forEach(MepKit.bake); MepKit.bakeLoose(root);      // 合併同材質幾何，細節增加但繪製次數下降
    MepLayout.X = X; MepLayout.Z = Z;
    return out;
  }

  function shell(root) {
    const plane = (w, d, color, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; root.add(m); };
    plane(400, 400, 0x0b1220, 0, -0.03, 0);
    plane(ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0, 0x2c3a50, (ROOM.x0 + ROOM.x1) / 2, 0, 0);          // 電氣室環氧地坪
    plane(16, 11, 0x1a2332, -3, -0.01, -15);                                                         // 發電機場
    // 絕緣墊
    ['A', 'B'].forEach((k, i) => { const s = i ? 1 : -1; plane(12.2, 0.9, 0x14532d, -0.55, 0.004, s * 3.1); plane(5.6, 0.8, 0x14532d, 2.1, 0.004, s * 6.6); });
    plane(0.9, 8.3, 0x14532d, -9.2, 0.004, 0);
    const wall = (w, h, x, y, z, ry, op = 0.16, color = 0x8fa3bd) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 })); m.position.set(x, y, z); m.rotation.y = ry; root.add(m); };
    const W = ROOM.x1 - ROOM.x0, L = ROOM.z1 - ROOM.z0, cx = (ROOM.x0 + ROOM.x1) / 2;
    wall(W, CEIL, cx, CEIL / 2, ROOM.z0, 0); wall(L, CEIL, ROOM.x0, CEIL / 2, 0, Math.PI / 2); wall(L, CEIL, ROOM.x1, CEIL / 2, 0, Math.PI / 2, 0.1);
    wall(11.5, 2.8, 3.75, 1.4, 0, 0, 0.2, 0x7dd3fc);                                                  // A/B 防火隔間
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, CEIL, L)), new THREE.LineBasicMaterial({ color: 0x64748b })); e.position.set(cx, CEIL / 2, 0); root.add(e);
    const lm = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    [-8, -3, 2, 7].forEach(x => [-5.9, 0, 5.9].forEach(z => box(root, 2, 0.04, 0.14, lm, x, CEIL - 0.03, z, false)));
    // 接地銅排
    box(root, W - 1, 0.05, 0.02, M.copper(), cx, 0.35, ROOM.z0 + 0.03); box(root, 0.02, 0.05, L - 1, M.copper(), ROOM.x0 + 0.03, 0.35, 0);
    plate(root, ['A 側電氣室'], 1.3, 8.4, 2.2, -0.02, '#38bdf8', Math.PI); plate(root, ['B 側電氣室'], 1.3, 8.4, 2.2, 0.02, '#4ade80', 0);
  }
  return { build, X, Z, ROOM };
})();
