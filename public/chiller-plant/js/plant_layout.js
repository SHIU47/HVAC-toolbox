// ═══════════════════════════════════════════════════════════════════
// 機房配置與配管路由
//
// 座標：x 東(+)、z 南(+)、y 上；樓板 y=0，天花 y=7.0
// 機房 x∈[-17.8, 10]、z∈[-11, 11]；北牆外為乾冷器場 (x≈-31~-2)；南牆外為資料中心
//
// 水路 (流向)：
//  冰水：資料中心回水 → CHWR 主管 ─[FC-HX 串聯/旁通閥]→ 泵吸入集管 → CHWP
//        → CHWP 吐出集管 → 冰機蒸發器 → CHWS 集管 → 資料中心
//        蓄冷槽 TES-01~03 (並聯、逆回式) 位於 CHWS/CHWR 之間 (解耦位置)：冷水口(底)↔CHWS、溫水口(頂)↔CHWR 泵吸入集管
//        板換 PHX-01 為製程冷卻水負載 (CHWS→PHX→CHWR)
//  冷卻水 (密閉)：乾冷器出水 → CWS 主管 → 泵吸入集管 → CWP → 吐出集管
//        → 冰機冷凝器 / FC-HX (並聯) → CWR 集管 → 乾冷器
//
// 管架分層 (避免交錯)：z 向集管各佔一層，x 向支管在自己集管的高度接入
//   CHWD 3.5 (x=-5.7) │ CWD 4.2 (x=-6.4) │ CHWS 4.9 (x=-5.0) │ CWR 5.6 (x=-7.1)
//   泵吸入：CHWR 3.5 / CWS 4.2 (x=-13.6)；CWS 引入 6.3 (x=-17.0)
// ═══════════════════════════════════════════════════════════════════
const PlantLayout = (() => {
  const { V3 } = PlantKit;

  const ROOM = { x0: -17.8, x1: 10.0, z0: -11.0, z1: 11.0, h: 7.0 };
  const Y = { CHWD: 3.5, CWD: 4.2, CHWS: 4.9, CWR: 5.6, CHWR: 3.5, CWSS: 4.2, CWS_IN: 6.3 };
  const X = { CHWS: -5.0, CHWD: -5.7, CWD: -6.4, CWR: -7.1, SUC: -13.6, PUMP: -10.0, PD_RISER: -8.1, CH_OUT: -3.7, CH_IN: -4.5 };
  const PUMPS = {
    CHWP: [['CHWP-01', -8.9], ['CHWP-02', -6.5], ['CHWP-03', -4.1]],
    CWP: [['CWP-01', -0.7], ['CWP-02', 1.7], ['CWP-03', 4.1]],
  };
  const CHILLERS = [['CH-01', -2.7], ['CH-02', 4.2]];
  const DC = { rows: [-15.0, -20.4, -25.8, -31.2], xWest: -24.7, xEast: -8.3, mainCWR: -16.0, mainCWS: -17.0, yIn: 2.25, yOut: 1.05 };
  const FC = { x: -16.14, z: 6.0 };
  const TES = { x: -22.2, z: [8.2, 4.0, -0.2], dn: 250, xHdr: -19.5, zCold: 9.4 };   // 室外 (西牆外)
  const PHX = { x: -2.6, z: 8.76 };

  function build(app) {
    const S = PLANT_SPEC, d = S.design();
    const kit = new PlantKit.Kit(app.scene, {
      ceilingY: ROOM.h,
      indoor: p => p.z > ROOM.z0 + 0.05 && p.z < ROOM.z1 && p.x > ROOM.x0,
    });
    const out = { kit, interactables: [], rotors: [], chillerLeds: [], chillers: {}, pumps: {}, nz: {} };
    const reg = r => { out.interactables.push(r.select); return r; };

    // ── 設備 ──────────────────────────────────────────────
    CHILLERS.forEach(([id, z]) => {
      const r = reg(EquipMain.chiller(kit, { id, pos: [0, 0, z], screenTex: app.textures.chillerScreen }));
      out.chillers[id] = r; out.chillerLeds.push(r.leds);
    });
    PUMPS.CHWP.forEach(([id, z]) => { out.pumps[id] = reg(EquipMain.verticalSplitCasePump(kit, { id, pos: [X.PUMP, 0, z], dnS: 300, dnD: 250, motorKW: d.chwp.motorKW, color: 0x2563eb })); });
    PUMPS.CWP.forEach(([id, z]) => { out.pumps[id] = reg(EquipMain.verticalSplitCasePump(kit, { id, pos: [X.PUMP, 0, z], dnS: 350, dnD: 300, motorKW: d.cwp.motorKW, color: 0x059669 })); });
    const fchx = reg(EquipVessels.plateHX(kit, {
      id: 'FC-HX-01', pos: [FC.x, 0, FC.z], rotY: Math.PI / 2, W: 1.9, H: 2.45, Lp: 1.6, pw: 0.6, yLo: 0.55, yHi: 2.0,
      dnA: 400, dnB: 400, type: 'FreeCoolingHX', name: 'FC-HX-01 自然冷卻板式熱交換器 (串聯式水側經濟器)',
    }));
    const phx = reg(EquipVessels.plateHX(kit, {
      id: 'PHX-01', pos: [PHX.x, 0, PHX.z], rotY: 0, W: 1.2, H: 1.9, Lp: 1.0, pw: 0.4, yLo: 0.45, yHi: 1.5,
      dnA: 200, dnB: 200, type: 'PHX', name: 'PHX-01 製程冷卻水板式熱交換器',
    }));
    const tes = TES.z.slice(0, S.D.tes.count).map((z, i) => reg(EquipVessels.tes(kit, { id: `TES-0${i + 1}`, pos: [TES.x, 0, z], dia: S.D.tes.dia, straight: S.D.tes.straight, dn: TES.dn })));
    const expCHW = reg(EquipVessels.expansionTank(kit, { id: 'ET-CHW', pos: [-15.6, 0, -8.5], name: 'ET-CHW 冰水系統膨脹槽 (接泵吸入側)', color: 0xb91c1c }));
    const expCW = reg(EquipVessels.expansionTank(kit, { id: 'ET-CW', pos: [-15.6, 0, 0.8], name: 'ET-CW 冷卻水系統膨脹槽 (接泵吸入側)', color: 0x15803d }));
    let dcN = 0;
    DC.rows.forEach(z => {
      [[DC.xWest, 0, 0], [DC.xEast, Math.PI, -0.8]].forEach(([x, rot, dz]) => {   // 東西兩台錯開，避免四通
        if (dcN >= d.dcCount) return;
        const id = 'DC-' + String(++dcN).padStart(2, '0');
        const r = reg(EquipMain.dryCooler(kit, { id, pos: [x, 0, z + dz], rotY: rot, fans: S.D.dcFans }));
        out.rotors.push(...r.rotors);
        out.nz[id] = r.nozzles;
      });
    });

    // ── 工具 ──────────────────────────────────────────────
    const P = (svc, dn, pts, group, sup = true) => {
      const r = kit.pipe(pts, { svc, dn, group });
      if (sup) kit.autoSupport(r);
      return r;
    };
    const teeInto = (branch, header, at, dir) => { kit.link(branch.run, header.run); kit.tee(at, dir, header, branch.dn); };
    const ex = (v, dx, dy, dz) => V3(v.x + dx, v.y + dy, v.z + dz);

    // ── 集管 (z 向) ───────────────────────────────────────
    const hCHWS = P('CHWS', 400, [[X.CHWS, Y.CHWS, -4.0], [X.CHWS, Y.CHWS, ROOM.z1 + 0.6]]);
    const hCHWD = P('CHWR', 400, [[X.CHWD, Y.CHWD, -9.6], [X.CHWD, Y.CHWD, 4.0]]);
    const hCWD = P('CWS', 450, [[X.CWD, Y.CWD, -2.8], [X.CWD, Y.CWD, 7.0]]);
    const hCWR = P('CWR', 450, [[X.CWR, Y.CWR, 5.8], [X.CWR, Y.CWR, -10.3], [DC.mainCWR, Y.CWR, -10.3],
      [DC.mainCWR, Y.CWR, -12.2], [DC.mainCWR, DC.yIn, -12.2], [DC.mainCWR, DC.yIn, -31.6]]);
    // CHWR 主管 (南牆進) ─ FC-HX 旁通段 ─ 泵吸入集管
    const hCHWR_S = P('CHWR', 400, [[X.SUC, Y.CHWR, ROOM.z1 + 0.6], [X.SUC, Y.CHWR, 6.6]]);
    const hCHWR_BP = P('CHWR', 400, [[X.SUC, Y.CHWR, 6.6], [X.SUC, Y.CHWR, 5.4]], 'fcbp', false);
    const hCHWR_N = P('CHWR', 400, [[X.SUC, Y.CHWR, 5.4], [X.SUC, Y.CHWR, -9.6]]);
    kit.link(hCHWR_S.run, hCHWR_BP.run); kit.link(hCHWR_BP.run, hCHWR_N.run);
    const hCWSS = P('CWS', 450, [[X.SUC, Y.CWSS, -2.8], [X.SUC, Y.CWSS, 4.8]]);
    // CWS 由乾冷器場引入 (北牆高位穿入 → 西側管廊 → 下降接泵吸入集管)
    const hCWSin = P('CWS', 450, [[DC.mainCWS, DC.yOut, -31.6], [DC.mainCWS, DC.yOut, -11.8], [DC.mainCWS, Y.CWS_IN, -11.8],
      [DC.mainCWS, Y.CWS_IN, -2.4], [DC.mainCWS, Y.CWSS, -2.4], [X.SUC, Y.CWSS, -2.4]]);
    teeInto(hCWSin, hCWSS, [X.SUC, Y.CWSS, -2.4], V3(-1, 0, 0));
    // 集管端蓋
    [[hCHWS, [X.CHWS, Y.CHWS, -4.0], V3(0, 0, -1), 400], [hCHWD, [X.CHWD, Y.CHWD, -9.6], V3(0, 0, -1), 400], [hCHWD, [X.CHWD, Y.CHWD, 4.0], V3(0, 0, 1), 400],
      [hCWD, [X.CWD, Y.CWD, -2.8], V3(0, 0, -1), 450], [hCWD, [X.CWD, Y.CWD, 7.0], V3(0, 0, 1), 450],
      [hCWR, [X.CWR, Y.CWR, 5.8], V3(0, 0, 1), 450], [hCWR, [DC.mainCWR, DC.yIn, -31.6], V3(0, 0, -1), 450],
      [hCHWR_N, [X.SUC, Y.CHWR, -9.6], V3(0, 0, -1), 400], [hCWSS, [X.SUC, Y.CWSS, -2.8], V3(0, 0, -1), 450], [hCWSS, [X.SUC, Y.CWSS, 4.8], V3(0, 0, 1), 450],
      [hCWSin, [DC.mainCWS, DC.yOut, -31.6], V3(0, 0, -1), 450],
    ].forEach(([h, p, dir, dn]) => kit.blind(V3(...p).addScaledVector(dir, kit.rad(dn, h.svc) * 0 + 0.02), dir, dn));

    // ── 冰機配管 ─────────────────────────────────────────
    // 進水 (下)：集管 → 立管下降 → 手動蝶閥(閥桿側向) → 防震軟管 → 接管
    // 出水 (上)：接管 → 防震軟管 → 電動蝶閥 → 立管上升 → 集管
    CHILLERS.forEach(([id]) => {
      const n = out.chillers[id].nozzles;
      const inTrain = (noz, dn, side) => {
        const f = ex(noz.p, -0.15, 0, 0), v = ex(noz.p, -0.375, 0, 0);
        kit.flex(f, V3(1, 0, 0), dn);
        kit.butterfly(v, V3(1, 0, 0), dn, { stem: V3(0, 0, side) });
        return ex(noz.p, -0.45, 0, 0);
      };
      const outTrain = (noz, dn) => {
        kit.flex(ex(noz.p, -0.15, 0, 0), V3(-1, 0, 0), dn);
        kit.butterfly(ex(noz.p, -0.375, 0, 0), V3(-1, 0, 0), dn, { motor: true });
        return ex(noz.p, -0.45, 0, 0);
      };
      // 蒸發器
      const eIn = inTrain(n.CHW_In, 300, -1);
      const bEin = P('CHWR', 300, [[X.CHWD, Y.CHWD, eIn.z], [X.CH_IN, Y.CHWD, eIn.z], [X.CH_IN, eIn.y, eIn.z], eIn]);
      teeInto(bEin, hCHWD, [X.CHWD, Y.CHWD, eIn.z], V3(1, 0, 0));
      const eOut = outTrain(n.CHW_Out, 300);
      const bEout = P('CHWS', 300, [eOut, [X.CH_OUT, eOut.y, eOut.z], [X.CH_OUT, Y.CHWS, eOut.z], [X.CHWS, Y.CHWS, eOut.z]]);
      teeInto(bEout, hCHWS, [X.CHWS, Y.CHWS, eOut.z], V3(1, 0, 0));
      // 冷凝器 (FC 模式時關閉)
      const cIn = inTrain(n.CW_In, 350, 1);
      const bCin = P('CWS', 350, [[X.CWD, Y.CWD, cIn.z], [X.CH_IN, Y.CWD, cIn.z], [X.CH_IN, cIn.y, cIn.z], cIn], 'cond');
      teeInto(bCin, hCWD, [X.CWD, Y.CWD, cIn.z], V3(1, 0, 0));
      const cOut = outTrain(n.CW_Out, 350);
      const bCout = P('CWR', 350, [cOut, [X.CH_OUT, cOut.y, cOut.z], [X.CH_OUT, Y.CWR, cOut.z], [X.CWR, Y.CWR, cOut.z]], 'cond');
      teeInto(bCout, hCWR, [X.CWR, Y.CWR, cOut.z], V3(1, 0, 0));
      // 溫度/壓力錶 (立管底部)
      [[eOut, 1], [cOut, 1]].forEach(([p]) => kit.gauge(ex(p, -0.1, 0.2, 0), V3(0, 1, 0), V3(1, 0, 0)));
    });

    // ── 泵配管 ───────────────────────────────────────────
    // 吸入：集管 → 水平支管(蝶閥) → 立管下降：Y 型過濾器 → 防震軟管 → 吸入擴散過濾器 (90° 轉向 + 縮徑) → 水平直管 → 泵
    // 吐出：泵 → 同心漸擴管 → 水平直管 → 彎頭 → 立管上升：防震軟管 → 止回閥 → 水平支管(蝶閥) → 吐出集管
    const S_SPOOL = 0.5; // 泵吸入口與擴散過濾器間水平直管長
    const BV = 0.75;   // 隔離蝶閥裝於水平支管，距集管中心 (留直管短節鎖螺栓、閥板開啟)
    const pumpTrains = (list, cfg) => list.forEach(([id]) => {
      const n = out.pumps[id].nozzles, s = n.Suction.p, dq = n.Discharge.p;
      const dnP = cfg.dnPipeS, dnS = cfg.dnS, dnD = cfg.dnD, dnPD = cfg.dnPipeD;
      // 吸入側 (由泵往上排列)：擴散過濾器 → 防震軟管 → Y 型過濾器 → 立管 → 支管蝶閥 → 集管
      const sdRun = 'sd' + id, down = V3(0, -1, 0), west = V3(-1, 0, 0);
      const sIn = ex(s, -S_SPOOL, 0, 0);       // 泵吸入口前水平直管
      const spool = P(cfg.svcS, dnS, [sIn, s], 'main', false), end = kit.segs[kit.segs.length - 1];
      end.b.x -= spool.r;                      // 干涉檢查線段為圓頭，端點內縮一個半徑
      kit.flange(ex(s, -0.015, 0, 0), V3(1, 0, 0), dnS);
      kit.flange(ex(sIn, 0.015, 0, 0), V3(1, 0, 0), dnS);
      const sd = kit.suctionDiffuser(sIn, V3(1, 0, 0), dnP, dnS, sdRun);
      kit.link(sdRun, spool.run);
      const xr = sd.inlet.x, stL = kit.PIPE[dnP].od * 2.2;
      const yFx = sd.inlet.y + 0.15, ySt = sd.inlet.y + 0.3 + stL / 2, yTop = sd.inlet.y + 0.3 + stL;
      kit.flex(V3(xr, yFx, s.z), down, dnP);
      kit.strainer(V3(xr, ySt, s.z), down, dnP, west);
      const bS = P(cfg.svcS, dnP, [[X.SUC, cfg.yS, s.z], [xr, cfg.yS, s.z], [xr, yTop, s.z]]);
      teeInto(bS, cfg.hS, [X.SUC, cfg.yS, s.z], V3(1, 0, 0));
      kit.segs.push({ a: V3(xr, sd.inlet.y, s.z), b: V3(xr, yTop, s.z), r: kit.PIPE[dnP].od * 0.62, run: bS.run });
      kit.link(sdRun, bS.run);
      kit.butterfly(V3(X.SUC + BV, cfg.yS, s.z), V3(1, 0, 0), dnP, { stem: V3(0, 0, 1) });
      kit.gauge(V3(xr, ySt + stL * 0.36, s.z + kit.PIPE[dnP].od * 0.62), V3(0, 0, 1), west);   // 過濾器前
      kit.gauge(V3(xr, s.y, s.z + sd.rb), V3(0, 0, 1), west);                                   // 泵吸入
      // 吐出側
      const inc = ex(dq, 0.15, 0, 0);
      kit.reducer(inc, V3(1, 0, 0), dnD, dnPD, 0.3, cfg.svcD, false);
      const dStart = ex(dq, 0.3, 0, 0);
      const bD = P(cfg.svcD, dnPD, [dStart, [X.PD_RISER, dq.y, dq.z], [X.PD_RISER, cfg.yD, dq.z], [cfg.xD, cfg.yD, dq.z]], 'main', false);
      kit.autoSupport(bD, { minLen: 2.0 });
      teeInto(bD, cfg.hD, [cfg.xD, cfg.yD, dq.z], V3(-1, 0, 0));
      const ODd = kit.PIPE[dnPD].od, yE = dq.y + 1.5 * ODd + 0.02, Lc = ODd * 0.9;   // 立管：軟管 → 止回閥
      kit.flex(V3(X.PD_RISER, yE + 0.15, dq.z), V3(0, 1, 0), dnPD);
      kit.check(V3(X.PD_RISER, yE + 0.33 + Lc / 2, dq.z), V3(0, 1, 0), dnPD);
      kit.butterfly(V3(cfg.xD - BV, cfg.yD, dq.z), V3(1, 0, 0), dnPD, { stem: V3(0, 0, 1) });
      kit.gauge(ex(inc, 0, kit.rad(dnPD, cfg.svcD), 0), V3(0, 1, 0), V3(0, 0, 1));
      // 立管底部彎頭支撐 (duckfoot)
      const duckfoot = (xr, y, z, dn, svc, leg, side, run) => {   // 支於彎頭 45° 處管底
        const r = kit.rad(dn, svc), R = Math.min(1.5 * kit.PIPE[dn].od, leg * 0.95), dx = R * Math.SQRT1_2;
        const bottom = y + R - Math.sqrt((R + r) ** 2 - dx ** 2);
        kit.stand(V3(xr + side * (R - dx), bottom + r + 0.015, z), V3(1, 0, 0), r, run);
      };
      duckfoot(X.PD_RISER, dq.y, dq.z, dnPD, cfg.svcD, X.PD_RISER - dStart.x, -1, bD.run);
    });
    pumpTrains(PUMPS.CHWP, { dnPipeS: 350, dnS: 300, dnD: 250, dnPipeD: 300, svcS: 'CHWR', svcD: 'CHWR', yS: Y.CHWR, yD: Y.CHWD, xD: X.CHWD, hS: hCHWR_N, hD: hCHWD });
    pumpTrains(PUMPS.CWP, { dnPipeS: 400, dnS: 350, dnD: 300, dnPipeD: 350, svcS: 'CWS', svcD: 'CWS', yS: Y.CWSS, yD: Y.CWD, xD: X.CWD, hS: hCWSS, hD: hCWD });

    // ── FC-HX 自然冷卻 (冰水側串聯於 CHWR、冷卻水側與冷凝器並聯) ──
    {
      const n = fchx.nozzles; // A=z 6.6 欄、B=z 5.4 欄
      const chwIn = P('CHWR', 400, [[X.SUC, Y.CHWR, n.A_hi.p.z], [-14.2, Y.CHWR, n.A_hi.p.z], [-14.2, n.A_hi.p.y, n.A_hi.p.z], n.A_hi.p], 'fc', false);
      teeInto(chwIn, hCHWR_S, [X.SUC, Y.CHWR, n.A_hi.p.z], V3(-1, 0, 0));
      kit.link(chwIn.run, hCHWR_BP.run);
      const chwOut = P('CHWR', 400, [n.B_lo.p, [X.SUC, n.B_lo.p.y, n.B_lo.p.z], [X.SUC, Y.CHWR, n.B_lo.p.z]], 'fc', false);
      teeInto(chwOut, hCHWR_N, [X.SUC, Y.CHWR, n.B_lo.p.z], V3(0, -1, 0));
      kit.link(chwOut.run, hCHWR_BP.run);
      kit.butterfly(ex(n.B_lo.p, 0.55, 0, 0), V3(1, 0, 0), 400, { motor: true });
      kit.butterfly(V3(X.SUC, Y.CHWR, 6.0), V3(0, 0, -1), 400, { motor: true, stem: V3(1, 0, 0) });   // 經濟器旁通閥
      const cwIn = P('CWS', 400, [[X.CWD, Y.CWD, n.A_lo.p.z], [-12.4, Y.CWD, n.A_lo.p.z], [-12.4, n.A_lo.p.y, n.A_lo.p.z], n.A_lo.p], 'fc');
      teeInto(cwIn, hCWD, [X.CWD, Y.CWD, n.A_lo.p.z], V3(-1, 0, 0));
      kit.butterfly(ex(n.A_lo.p, 0.7, 0, 0), V3(-1, 0, 0), 400, { motor: true });
      const cwOut = P('CWR', 400, [n.B_hi.p, [-14.2, n.B_hi.p.y, n.B_hi.p.z], [-14.2, Y.CWR, n.B_hi.p.z], [X.CWR, Y.CWR, n.B_hi.p.z]], 'fc');
      teeInto(cwOut, hCWR, [X.CWR, Y.CWR, n.B_hi.p.z], V3(-1, 0, 0));
      kit.butterfly(V3(-14.2, 3.4, n.B_hi.p.z), V3(0, 1, 0), 400, { stem: V3(1, 0, 0) });
      [[-14.2, n.A_hi.p.z], [X.SUC, n.B_lo.p.z], [-12.4, n.A_lo.p.z], [-14.2, n.B_hi.p.z]].forEach(([x, z]) => kit.stand(V3(x, 0.55, z), V3(1, 0, 0), 0.25, 'fc'));
    }

    // ── TES 蓄冷槽 ×3 (室外並聯，解耦位置) ─────────────────────────
    // 逆回式 (reverse return)：冷水集管由南端進、溫水集管由北端出並直接穿牆接泵吸入集管，三槽路徑等長 → 流量自然均分
    {
      const hx = TES.xHdr, zS = TES.z[0], zN = TES.z[TES.z.length - 1], zDrop = zN - 1.2;
      const yC = tes[0].nozzles.Cold.p.y, yW = tes[0].nozzles.Warm.p.y;
      // 冷水：CHWS 集管 → 穿西牆 → 室外立管下降 → 底部集管
      const cold = P('CHWS', 300, [[X.CHWS, Y.CHWS, TES.zCold], [hx, Y.CHWS, TES.zCold], [hx, yC, TES.zCold], [hx, yC, zN - 0.5]], 'main', false);
      kit.autoSupport({ pts: cold.pts.slice(0, 2), r: cold.r, run: cold.run });
      teeInto(cold, hCHWS, [X.CHWS, Y.CHWS, TES.zCold], V3(-1, 0, 0));
      kit.blind(V3(hx, yC, zN - 0.52), V3(0, 0, -1), 300);
      // 溫水：頂部集管 → 北端立管下降 → 穿西牆 → CHWR 泵吸入集管 (全部 CHWP 上游)
      const warm = P('CHWR', 300, [[hx, yW, zS + 0.5], [hx, yW, zDrop], [hx, Y.CHWR, zDrop], [X.SUC, Y.CHWR, zDrop]]);
      teeInto(warm, hCHWR_N, [X.SUC, Y.CHWR, zDrop], V3(-1, 0, 0));
      kit.blind(V3(hx, yW, zS + 0.52), V3(0, 0, 1), 300);
      // 各槽支管：槽 ─ 防震軟管 ─ 隔離閥 (底部電動/頂部手動) ─ 集管
      tes.forEach(t => {
        const c = t.nozzles.Cold.p, w = t.nozzles.Warm.p;
        const bc = P('CHWS', TES.dn, [[hx, yC, c.z], c], 'main', false);
        teeInto(bc, cold, [hx, yC, c.z], V3(-1, 0, 0));
        kit.flex(ex(c, 0.15, 0, 0), V3(-1, 0, 0), TES.dn);
        kit.butterfly(ex(c, 0.42, 0, 0), V3(-1, 0, 0), TES.dn, { motor: true });
        const bw = P('CHWR', TES.dn, [w, [hx, yW, w.z]], 'main', false);
        teeInto(bw, warm, [hx, yW, w.z], V3(-1, 0, 0));
        kit.flex(ex(w, 0.15, 0, 0), V3(1, 0, 0), TES.dn);
        kit.butterfly(ex(w, 0.42, 0, 0), V3(1, 0, 0), TES.dn, {});
      });
      // 管架：槽間門型架，上層承托溫水集管、下層承托冷水集管
      const rw = kit.rad(300, 'CHWR'), bar = (x, y, z, sx, sy, sz) => {
        const m = new THREE.Mesh(PlantParts.rboxG(sx, sy, sz, 0.004), kit.mats.support); m.position.set(x, y, z); kit.add(m);
      };
      [(zS + TES.z[1]) / 2, (TES.z[1] + zN) / 2, zN - 0.65].forEach((z, i) => {
        const top = yW - rw;
        [-0.4, 0.4].forEach(dx => { bar(hx + dx, top / 2, z, 0.1, top, 0.1); bar(hx + dx, 0.01, z, 0.26, 0.02, 0.26); });
        (i < 2 ? [top, yC - rw] : [top]).forEach(y => bar(hx, y - 0.05, z, 0.9, 0.1, 0.1));
      });
      const Rc = 1.5 * kit.PIPE[300].od, dz = Rc * Math.SQRT1_2;   // 冷水立管底部彎頭支撐
      kit.stand(V3(hx, yC + Rc - Math.sqrt((Rc + rw) ** 2 - dz ** 2) + rw + 0.015, TES.zCold - (Rc - dz)), V3(0, 0, 1), rw, cold.run);
      kit.sleeve([ROOM.x0, Y.CHWS, TES.zCold], [1, 0, 0], kit.rad(300, 'CHWS'));
      kit.sleeve([ROOM.x0, Y.CHWR, zDrop], [1, 0, 0], kit.rad(300, 'CHWR'));
      kit.label([`TES-01~0${tes.length} 室外蓄冷槽`, `${tes.length} × ${d.tesUnitVol.toFixed(0)} m³ · ${d.tesKWh.toFixed(0)} kWh`], [TES.x, 8.6, TES.z[1]], '#38bdf8', 0.9);
    }

    // ── PHX-01 製程冷卻水 ───────────────────────────────────
    {
      const n = phx.nozzles; // A=一次側(冰水) x=-3.0，B=二次側(PCW) x=-2.2
      const pin = P('CHWS', 200, [[X.CHWS, Y.CHWS, 10.0], [n.A_hi.p.x, Y.CHWS, 10.0], [n.A_hi.p.x, n.A_hi.p.y, 10.0], n.A_hi.p]);
      teeInto(pin, hCHWS, [X.CHWS, Y.CHWS, 10.0], V3(1, 0, 0));
      kit.butterfly(V3(n.A_hi.p.x, 2.7, 10.0), V3(0, -1, 0), 200, { stem: V3(1, 0, 0) });
      const pout = P('CHWR', 200, [n.A_lo.p, [n.A_lo.p.x, n.A_lo.p.y, 10.65], [n.A_lo.p.x, Y.CHWR, 10.65], [X.SUC, Y.CHWR, 10.65]]);
      teeInto(pout, hCHWR_S, [X.SUC, Y.CHWR, 10.65], V3(1, 0, 0));
      kit.butterfly(V3(n.A_lo.p.x, 2.0, 10.65), V3(0, 1, 0), 200, { stem: V3(1, 0, 0) });
      P('PCWS', 200, [n.B_hi.p, [n.B_hi.p.x, n.B_hi.p.y, ROOM.z1 + 0.6]]);
      P('PCWR', 200, [[n.B_lo.p.x, n.B_lo.p.y, ROOM.z1 + 0.6], n.B_lo.p]);
    }

    // ── 膨脹槽 (接泵吸入側集管) ─────────────────────────────
    [[expCHW, 'CHWR', Y.CHWR, hCHWR_N], [expCW, 'CWS', Y.CWSS, hCWSS]].forEach(([t, svc, y, h]) => {
      const p = t.nozzles.Sys.p;
      const l = P(svc, 50, [p, [-14.9, p.y, p.z], [-14.9, y, p.z], [X.SUC, y, p.z]], 'main', false);
      teeInto(l, h, [X.SUC, y, p.z], V3(-1, 0, 0));
      kit.butterfly(V3(-14.9, 1.2, p.z), V3(0, 1, 0), 50, { stem: V3(1, 0, 0) });
    });

    // ── 乾冷器場配管 (直接回水，各台進出口隔離閥) ─────────
    Object.entries(out.nz).forEach(([id, n]) => {
      const west = n.In.p.x < DC.mainCWS;
      const bi = P('CWR', 150, [[DC.mainCWR, DC.yIn, n.In.p.z], n.In.p], 'main', false);
      teeInto(bi, hCWR, [DC.mainCWR, DC.yIn, n.In.p.z], V3(west ? -1 : 1, 0, 0));
      const bo = P('CWS', 150, [n.Out.p, [DC.mainCWS, DC.yOut, n.Out.p.z]], 'main', false);
      teeInto(bo, hCWSin, [DC.mainCWS, DC.yOut, n.Out.p.z], V3(west ? -1 : 1, 0, 0));
      const s = west ? 1 : -1;
      kit.butterfly(ex(n.In.p, s * 0.35, 0, 0), V3(s, 0, 0), 150, {});
      kit.butterfly(ex(n.Out.p, s * 0.35, 0, 0), V3(s, 0, 0), 150, {});
      void id;
    });

    // ── 穿牆套管 / 標示 ───────────────────────────────────
    kit.sleeve([DC.mainCWR, Y.CWR, ROOM.z0], [0, 0, 1], kit.rad(450, 'CWR'));
    kit.sleeve([DC.mainCWS, Y.CWS_IN, ROOM.z0], [0, 0, 1], kit.rad(450, 'CWS'));
    kit.sleeve([X.CHWS, Y.CHWS, ROOM.z1], [0, 0, 1], kit.rad(400, 'CHWS'));
    kit.sleeve([X.SUC, Y.CHWR, ROOM.z1], [0, 0, 1], kit.rad(400, 'CHWR'));
    kit.sleeve([-2.2, 1.5, ROOM.z1], [0, 0, 1], kit.rad(200, 'PCWS'));
    kit.sleeve([-2.2, 0.45, ROOM.z1], [0, 0, 1], kit.rad(200, 'PCWR'));
    kit.label(['CHWS 冰水供水 → 資料中心', `${S.D.chws.toFixed(1)}°C · DN400`], [X.CHWS, 6.2, ROOM.z1 + 0.6], '#0ea5e9', 0.9);
    kit.label(['CHWR 冰水回水 ← 資料中心', `${S.D.chwr.toFixed(1)}°C · DN400`], [X.SUC, 4.8, ROOM.z1 + 0.6], '#ef4444', 0.9);
    kit.label(['PCW 製程冷卻水 ↔ 製程區', 'PHX-01 二次側'], [-2.2, 2.6, ROOM.z1 + 0.6], '#a855f7', 0.8);
    kit.label(['CWR → 乾冷器', `${S.D.cwr.toFixed(1)}°C`], [DC.mainCWR + 0.4, 6.6, -12.4], '#14b8a6', 0.8);
    kit.label(['CWS ← 乾冷器', `${S.D.cws.toFixed(1)}°C`], [DC.mainCWS - 0.6, 7.4, -11.9], '#22c55e', 0.8);
    out.fcLabelPos = V3(FC.x + 0.3, 3.4, FC.z);

    // ── 建築：牆、天花、樓板、乾冷器場 ─────────────────────
    buildShell(app, kit);
    kit.finalize();
    out.clashes = kit.clashReport();
    return out;
  }

  function buildShell(app, kit) {
    const sc = app.scene;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0), new THREE.MeshStandardMaterial({ color: 0x1b2433, metalness: 0.2, roughness: 0.75 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set((ROOM.x0 + ROOM.x1) / 2, 0.001, (ROOM.z0 + ROOM.z1) / 2);
    floor.receiveShadow = true; sc.add(floor);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(-10, -0.01, -10); ground.receiveShadow = true; sc.add(ground);
    const yard = new THREE.Mesh(new THREE.BoxGeometry(31, 0.12, 22.5), new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.95 }));
    yard.position.set(-16.6, -0.05, -22.6); yard.receiveShadow = true; sc.add(yard);
    // 走道標線
    const lineM = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.45 });
    [[-7.0, 0, 0.08, 20.5], [-1.0 + 2.6, 0, 0.08, 20.5]].forEach(([x, , w, l]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.005, 0); sc.add(m);
    });
    const wallM = new THREE.MeshStandardMaterial({ color: 0x334155, transparent: true, opacity: 0.28, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const wN = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.h), wallM);
    wN.position.set((ROOM.x0 + ROOM.x1) / 2, ROOM.h / 2, ROOM.z0); sc.add(wN);
    const wW = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.z1 - ROOM.z0, ROOM.h), wallM);
    wW.rotation.y = Math.PI / 2; wW.position.set(ROOM.x0, ROOM.h / 2, (ROOM.z0 + ROOM.z1) / 2); sc.add(wW);
    const edgeM = new THREE.LineBasicMaterial({ color: 0x475569 });
    const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(ROOM.x1 - ROOM.x0, ROOM.h, ROOM.z1 - ROOM.z0));
    const edges = new THREE.LineSegments(eg, edgeM); edges.position.set((ROOM.x0 + ROOM.x1) / 2, ROOM.h / 2, (ROOM.z0 + ROOM.z1) / 2); sc.add(edges);
    // 天花 (僅從下方可見)
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set((ROOM.x0 + ROOM.x1) / 2, ROOM.h, (ROOM.z0 + ROOM.z1) / 2); sc.add(ceil);
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9 });
    [[-11, -6], [-11, 3], [-3, -6], [-3, 3], [5, -3], [5, 6], [-11, 9], [-3, 9]].forEach(([x, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.2), lampM); m.position.set(x, ROOM.h - 0.05, z); sc.add(m);
    });
    void kit;
  }

  return { build, ROOM, X, Y, PUMPS, CHILLERS, DC, FC, TES, PHX };
})();
