/* =========================================================================
 * FanEngine — 風機選型計算
 * 無因次性能曲線（x = Q/Q_bep）× 相似定律：
 *   ψ = Δp/(ρu²/2)、φ = Q/(πD²/4 · u)、u = πDn/60
 * 曲線形狀為典型型錄值（AMCA 210 測試曲線的常見形狀），正式選型以廠商型錄為準
 * 需載入：../chiller-pump/js/engine.js（PumpEngine.pickMotor / motorSF）
 * ========================================================================= */
const FanEngine = (() => {
    const RHO_STD = 1.204;                 // AMCA 標準空氣 20 °C、101.325 kPa、50% RH
    const R_DA = 0.287042;
    const VFD_EFF = 0.97;
    const EC_EFF = 0.90;                    // EC 馬達 + 控制器
    const EC_MAX_KW = 12;
    const R20 = [250, 280, 315, 355, 400, 450, 500, 560, 630, 710, 800, 900, 1000, 1120, 1250, 1400, 1600, 1800, 2000];
    const POLE_RPM = { 50: [2900, 1450, 970, 730], 60: [3500, 1750, 1160, 870] };
    const PL_F = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];

    // x: Q/Q_bep；p: Δp/Δp_bep（全壓，Plug 為靜壓）；w: 軸功率/P_bep
    // psi/phi: BEP 壓力 / 流量係數；eta: BEP 效率；stall: 失速 (surge) 區上限 x（≈ 壓力峰值，左側 dp/dQ>0 不穩定）
    // p、w 依同一 x 網格製表，使隱含效率 η/η_bep = x·p/w 在 x=1 單峰；FC 軸功率隨風量持續上升（overloading）
    // 對照峰緯 (Feng Wei) 型錄校正（AMCA 210 / CNS 7778）：
    //   FBD #4 雙吸多翼 D=0.65 m、400 rpm：266–408 m³/min、靜壓 25→6 mmAq → φ_bep≈1.0、ψt≈2.6、ηt≈0.68；出口 0.52 m² (1.23·D²)
    //   FAS #5 後傾單吸 D=0.75 m、900 rpm：BEP ≈220 m³/min、67.9 mmAq、3.15 kW → φ≈0.235、ψt≈0.93、ηt≈0.81；出口 0.495 m² (0.88·D²)
    //   FVA 24" 直結軸流 1750 rpm：272 CMM @ 22.8 mmAq → φ≈0.28、ψt≈0.20
    // aOut / aIn：出口 / 入口面積 ÷ D²（AMCA 以風機出口全面積計算動壓；軸流取外殼全斷面）
    const TYPES = {
        fc: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.50, 1.60, 1.70, 1.80],
            p: [0.95, 0.945, 0.935, 0.92, 0.905, 0.90, 0.93, 0.99, 1.035, 1.03, 1.00, 0.93, 0.85, 0.73, 0.60, 0.47, 0.33, 0.20, 0.08],
            w: [0.40, 0.43, 0.465, 0.51, 0.555, 0.60, 0.665, 0.76, 0.86, 0.935, 1.00, 1.06, 1.12, 1.17, 1.22, 1.27, 1.31, 1.35, 1.39],
            psi: 2.6, phi: 1.0, eta: 0.67, stall: 0.8, tipMax: 32, housed: true, aOut: 1.18, aIn: 1.62, rAdjMin: 0.8,
            drives: ['belt', 'direct'], igv: true
        },
        bc: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.50, 1.60],
            p: [1.00, 0.99, 0.985, 0.99, 1.015, 1.06, 1.105, 1.125, 1.11, 1.065, 1.00, 0.91, 0.785, 0.635, 0.46, 0.27, 0.08],
            w: [0.32, 0.365, 0.41, 0.46, 0.525, 0.61, 0.715, 0.82, 0.91, 0.97, 1.00, 1.015, 1.015, 0.955, 0.83, 0.655, 0.37],
            psi: 0.95, phi: 0.24, eta: 0.81, stall: 0.7, tipMax: 65, housed: true, aOut: 0.86, aIn: 0.89, rAdjMin: 0.8,
            drives: ['belt', 'direct'], igv: true
        },
        af: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.50, 1.60],
            p: [0.97, 0.96, 0.955, 0.96, 0.985, 1.035, 1.095, 1.13, 1.12, 1.07, 1.00, 0.90, 0.77, 0.62, 0.45, 0.26, 0.07],
            w: [0.30, 0.35, 0.40, 0.45, 0.52, 0.61, 0.72, 0.83, 0.915, 0.97, 1.00, 1.005, 0.995, 0.93, 0.81, 0.64, 0.355],
            psi: 1.0, phi: 0.22, eta: 0.86, stall: 0.7, tipMax: 70, housed: true, aOut: 0.86, aIn: 0.89, rAdjMin: 0.8,
            drives: ['belt', 'direct'], igv: true
        },
        plug: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.50, 1.60, 1.70, 1.80],
            p: [1.06, 1.06, 1.06, 1.07, 1.09, 1.11, 1.13, 1.13, 1.11, 1.065, 1.00, 0.92, 0.82, 0.71, 0.58, 0.45, 0.31, 0.17, 0.03],
            w: [0.35, 0.40, 0.45, 0.51, 0.58, 0.655, 0.74, 0.82, 0.90, 0.96, 1.00, 1.025, 1.035, 1.035, 1.025, 1.005, 0.98, 0.955, 0.93],
            psi: 0.95, phi: 0.20, eta: 0.72, stall: 0.65, tipMax: 65, housed: false, staticBasis: true, aIn: 0.785 * 0.7 * 0.7, rAdjMin: 0.8,
            drives: ['ec', 'direct', 'belt'], igv: false
        },
        tubeaxial: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.55, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.45],
            p: [1.90, 1.72, 1.52, 1.33, 1.18, 1.10, 1.08, 1.09, 1.13, 1.12, 1.075, 1.00, 0.885, 0.73, 0.54, 0.32, 0.20],
            w: [1.55, 1.45, 1.34, 1.24, 1.15, 1.08, 1.06, 1.04, 1.02, 1.01, 1.005, 1.00, 0.985, 0.95, 0.89, 0.82, 0.78],
            psi: 0.22, phi: 0.30, eta: 0.68, stall: 0.72, tipMax: 90, housed: true, hub: 0.4, rAdjMin: 0.6,
            drives: ['direct', 'belt'], igv: false, axial: true
        },
        vaneaxial: {
            x: [0.00, 0.10, 0.20, 0.30, 0.40, 0.50, 0.55, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10, 1.20, 1.30, 1.40, 1.47],
            p: [2.15, 1.92, 1.68, 1.46, 1.28, 1.16, 1.12, 1.13, 1.17, 1.15, 1.09, 1.00, 0.88, 0.73, 0.55, 0.34, 0.20],
            w: [1.65, 1.52, 1.39, 1.27, 1.17, 1.09, 1.065, 1.045, 1.025, 1.012, 1.004, 1.00, 0.985, 0.95, 0.895, 0.82, 0.77],
            psi: 0.30, phi: 0.28, eta: 0.82, stall: 0.72, tipMax: 90, housed: true, hub: 0.5, rAdjMin: 0.6,
            drives: ['direct', 'belt'], igv: false, axial: true
        }
    };
    for (const k in TYPES) {
        const t = TYPES[k];
        t.xEnd = t.x[t.x.length - 1];
        t.mp = slopes(t.x, t.p);
        t.mw = slopes(t.x, t.w);
        if (t.axial) { t.aOut = 0.785; t.aIn = 0.785; }
    }

    // AMCA 201 system effect 預設 loss coefficient（× 該處動壓）— 近似值，可覆寫
    const SE_OUT = { d100: 0, d50: 0.12, d25: 0.32, d12: 0.55, d0: 0.85, plenum: 0 };
    const SE_OUT_ELBOW = { none: 0, e25: 0.45, e0: 0.9 };
    const SE_IN = { free: 0, elbow3: 0.25, elbow1: 0.65, elbow0: 1.2, box: 0.5, cl100: 0, cl75: 0.15, cl50: 0.4, cl30: 0.8 };

    // ---------- 單調三次插值 (Fritsch–Carlson) ----------
    function slopes(x, y) {
        const n = x.length, d = [], m = new Array(n);
        for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
        for (let i = 0; i < n - 1; i++) {
            if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
            const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
            if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
        }
        return m;
    }
    function hermite(x, y, m, xv) {
        const n = x.length;
        if (xv <= x[0]) return y[0] + m[0] * (xv - x[0]);
        if (xv >= x[n - 1]) return y[n - 1] + m[n - 1] * (xv - x[n - 1]);
        let i = 0;
        while (xv > x[i + 1]) i++;
        const h = x[i + 1] - x[i], s = (xv - x[i]) / h;
        const h00 = (1 + 2 * s) * (1 - s) * (1 - s), h10 = s * (1 - s) * (1 - s), h01 = s * s * (3 - 2 * s), h11 = s * s * (s - 1);
        return h00 * y[i] + h10 * h * m[i] + h01 * y[i + 1] + h11 * h * m[i + 1];
    }
    const pRel = (t, x) => hermite(t.x, t.p, t.mp, x);
    const wRel = (t, x) => hermite(t.x, t.w, t.mw, x);

    function bisect(f, lo, hi, n = 70) {
        let flo = f(lo);
        for (let i = 0; i < n; i++) {
            const mid = (lo + hi) / 2, fm = f(mid);
            if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid;
        }
        return (lo + hi) / 2;
    }

    // ---------- 空氣密度 ----------
    function airDensity(T, altM, rh) {
        const P = 101.325 * Math.pow(1 - 2.25577e-5 * altM, 5.2559);
        const pws = 0.61094 * Math.exp(17.625 * T / (T + 243.04));
        const pw = Math.min(rh / 100, 1) * pws;
        const W = 0.621945 * pw / (P - pw);
        const v = R_DA * (T + 273.15) * (1 + 1.607858 * W) / P;
        return { rho: (1 + W) / v, P };
    }

    // ---------- 風機模型 (D, u 已知) ----------
    // 回傳該轉速下的 BEP 參數
    function bep(t, D, u, rho, etaBep) {
        const A = Math.PI / 4 * D * D;
        const Qbep = t.phi * A * u;
        const pBep = t.psi * rho * u * u / 2;
        return { Qbep, pBep, Pbep: Qbep * pBep / etaBep / 1000 };
    }
    const fanP = (t, b, Q) => b.pBep * pRel(t, Q / b.Qbep);             // Pa（曲線基準壓力）
    const fanW = (t, b, Q) => b.Pbep * wRel(t, Q / b.Qbep);             // kW 軸功率

    // 給定 D 與點 (Q, p)，求使曲線通過該點的葉尖速度 u（穩定區內）
    function solveU(t, D, rho, Q, p) {
        const A = Math.PI / 4 * D * D;
        const uAt = x => Q / (t.phi * A * x);
        const f = u => t.psi * rho * u * u / 2 * pRel(t, Q / (t.phi * A * u)) - p;
        const uLo = uAt(t.xEnd), uHi = uAt(Math.max(t.stall, 0.05));
        if (f(uLo) > 0 || f(uHi) < 0) return null;
        return bisect(f, uLo, uHi);
    }

    // 系統曲線與風機曲線交點
    function intersect(t, b, sys) {
        const g = Q => fanP(t, b, Q) - (sys.pFix + sys.k * Q * Q);
        const qMax = b.Qbep * t.xEnd;
        if (g(qMax) > 0) return { Q: qMax, beyond: true };
        // 由右往左找第一個變號（穩定區優先）
        const n = 60;
        let prev = qMax;
        for (let i = n - 1; i >= 0; i--) {
            const q = qMax * i / n;
            if (g(q) > 0) return { Q: bisect(g, q, prev) };
            prev = q;
        }
        return null;
    }

    function sizeEff(t, D) { return Math.min(1.02, Math.max(0.85, 1 - 0.06 * Math.log(1000 / (D * 1000)))); }
    function beltEff(kw) { return kw < 1 ? 0.88 : kw < 3.7 ? 0.92 : kw < 15 ? 0.95 : kw < 75 ? 0.96 : 0.97; }   // AMCA 203 Fig.L-1 近似
    function motorPartEff(lf) {          // 馬達部分負載效率修正 (NEMA / DOE 典型)
        const X = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.25], Y = [0.5, 0.80, 0.94, 0.99, 1.0, 1.0, 0.99];
        for (let i = 0; i < X.length - 1; i++) if (lf <= X[i + 1]) return Y[i] + (Y[i + 1] - Y[i]) * (lf - X[i]) / (X[i + 1] - X[i]);
        return 0.99;
    }
    function vfdPartEff(r) { return r >= 0.75 ? VFD_EFF : r >= 0.5 ? 0.96 : r >= 0.25 ? 0.94 : 0.90; }
    const IGV_FPLR = f => 0.58435 - 0.57851 * f + 0.99416 * f * f;          // DOE-2 inlet vane 曲線

    // ---------- 主計算 ----------
    // g: { flowCMH, N, pExt, pInt, margin, T, alt, rh, type, drive, hz, selPct, control('vav'|'cv'), pFix,
    //      seIn, seOut, seOutElbow, cIn, cOut, hours, profile[8], price }
    function design(g) {
        const res = { ok: true, warnings: [] };
        const t = TYPES[g.type];
        const bad = [];
        if (!(g.flowCMH > 0)) bad.push('flow');
        if (!(g.N >= 1)) bad.push('N');
        if (!(g.pExt >= 0)) bad.push('pExt');
        if (!(g.pInt >= 0)) bad.push('pInt');
        if (!(g.pExt + g.pInt > 0)) bad.push('pExt');
        if (!(g.margin >= 0 && g.margin <= 50)) bad.push('margin');
        if (!(g.T > -40 && g.T < 200)) bad.push('T');
        if (!(g.alt >= -400 && g.alt < 5000)) bad.push('alt');
        if (!(g.rh >= 0 && g.rh <= 100)) bad.push('rh');
        if (!(g.selPct >= 60 && g.selPct <= 130)) bad.push('selPct');
        if (!(g.cIn >= 0)) bad.push('cIn');
        if (!(g.cOut >= 0)) bad.push('cOut');
        if (g.control === 'vav' && !(g.pFix >= 0)) bad.push('pFix');
        if (!(g.hours >= 0 && g.hours <= 8760)) bad.push('hours');
        if (bad.length) { res.ok = false; res.invalid = [...new Set(bad)]; return res; }
        const drive = t.drives.includes(g.drive) ? g.drive : t.drives[0];

        const { rho, P: pAtm } = airDensity(g.T, g.alt, g.rh);
        const N = Math.round(g.N);
        const Qtot = g.flowCMH / 3600;
        const Qd = Qtot / N;
        const xd = g.selPct / 100;
        const pvAt = (Q, a, D) => rho / 2 * Math.pow(Q / (a * D * D), 2);

        // 1) 尺寸：反覆求解（出口動壓、system effect 依尺寸而變）
        let D = 0, pReq = 0, psReq = 0, pvOut = 0, pvIn = 0, seIn = 0, seOut = 0;
        // 壓損輸入基準：std = 以標準空氣計算的壓損，換算到實際密度
        const psFix = (g.pExt + g.pInt) * (1 + g.margin / 100) * (g.pBasis === 'act' ? 1 : rho / RHO_STD);
        let Dexact = Math.sqrt(4 * (Qd / xd) / (Math.PI * t.phi * Math.sqrt(2 * psFix / (rho * t.psi))));
        for (let it = 0; it < 6; it++) {
            pvOut = t.housed ? pvAt(Qd, t.aOut, Dexact) : 0;
            pvIn = pvAt(Qd, t.aIn, Dexact);
            seIn = g.cIn * pvIn;
            seOut = t.housed ? g.cOut * pvOut : 0;
            psReq = psFix + seIn + seOut;
            pReq = t.staticBasis ? psReq : psReq + pvOut;
            const pBep = pReq / pRel(t, xd);
            const u0 = Math.sqrt(2 * pBep / (rho * t.psi));
            Dexact = Math.sqrt(4 * (Qd / xd) / (Math.PI * t.phi * u0));
        }

        // 2) 取 R20 標準尺寸（相鄰兩個中取設計點最接近目標 x 者）
        const etaFor = Dm => t.eta * sizeEff(t, Dm);
        const cands = [];
        let iUp = R20.findIndex(d => d / 1000 >= Dexact);
        if (iUp < 0) iUp = R20.length - 1;
        // 直結：需讓設計轉速貼近馬達極數轉速 → 擴大尺寸搜尋範圍，以葉片角度（軸流）或葉輪寬度（離心）微調匹配
        const poles = POLE_RPM[g.hz] || POLE_RPM[60];
        const span = drive === 'direct' ? [-4, -3, -2, -1, 0, 1, 2, 3, 4] : [-1, 0, 1];
        span.map(k => iUp + k).forEach(i => {
            if (i < 0 || i >= R20.length) return;
            const Dm = R20[i] / 1000;
            // 尺寸改變 → 動壓與 system effect 重算
            const pvO = t.housed ? pvAt(Qd, t.aOut, Dm) : 0, pvI = pvAt(Qd, t.aIn, Dm);
            const sI = g.cIn * pvI, sO = t.housed ? g.cOut * pvO : 0;
            const ps = psFix + sI + sO, p = t.staticBasis ? ps : ps + pvO;
            const u = solveU(t, Dm, rho, Qd, p);
            if (!u) return;
            const b = bep(t, Dm, u, rho, etaFor(Dm));
            const nC = 60 * u / (Math.PI * Dm);
            const kMax = t.axial ? 1.1 : 1;                 // 軸流可加大葉片角度 ≈ +10%
            const nP = poles.filter(n => n >= nC / kMax * 0.999).sort((a, b) => a - b)[0] || null;
            const tipC = Math.PI * Dm * (drive === 'direct' && nP ? nP : nC) / 60;
            cands.push({ D: Dm, u, b, x: Qd / b.Qbep, pvO, pvI, sI, sO, ps, p, nP, rN: nP ? nC / nP : 0, tip: tipC, eta: etaFor(Dm) });
        });
        if (!cands.length) { res.ok = false; res.noFit = true; return res; }
        const score = c => Math.abs(c.x - xd) + (c.x < t.stall + 0.15 ? 1 : 0) + (c.x > Math.min(1.25, t.xEnd - 0.15) ? 1 : 0)
            + (drive === 'direct' ? (c.nP ? 1.5 * Math.abs(1 - c.rN) + (c.rN < t.rAdjMin ? 3 : 0) : 6) : 0)
            + Math.max(0, c.tip / t.tipMax - 0.85) * 2 + (1 - c.eta / t.eta);     // 葉尖速度（噪音）與尺寸效率
        const sel = cands.reduce((a, c) => score(c) < score(a) ? c : a);
        D = sel.D; pvOut = sel.pvO; pvIn = sel.pvI; seIn = sel.sI; seOut = sel.sO; psReq = sel.ps; pReq = sel.p;
        // 直結匹配係數 kAdj = 設計轉速 / 極數轉速（以葉片角度 / 葉輪寬度達成，效率略降）
        const kAdj = drive === 'direct' && sel.nP ? Math.min(t.axial ? 1.1 : 1, Math.max(t.rAdjMin, sel.rN)) : 1;
        const etaBep = etaFor(D) * (1 - 0.4 * Math.abs(1 - kAdj));
        const uReq = sel.u;
        const nReq = 60 * uReq / (Math.PI * D);

        // 3) 傳動與轉速
        let nMax = nReq, motorRpm = null, ratio = null;
        if (drive === 'direct') {
            nMax = sel.nP || Math.max(...poles);
            motorRpm = nMax;
            if (!sel.nP) res.warnings.push({ lvl: 'fail', key: 'wDirectSlow', v: nReq.toFixed(0) });
        } else if (drive === 'belt') {
            motorRpm = g.hz == 50 ? 1450 : 1750;
            ratio = motorRpm / nReq;
        } else {
            // EC：連續調速，上限取 3000 rpm 或葉尖速度上限
            nMax = Math.min(3000, 60 * t.tipMax / (Math.PI * D));
            if (nReq > nMax) res.warnings.push({ lvl: 'fail', key: 'wEcSpeed', v: nReq.toFixed(0) });
        }
        const hasVfd = g.control === 'vav' || drive === 'ec' || g.vfd;
        // 直結：馬達以極數轉速運轉，葉片角度 / 寬度調整後的等效葉尖速度 = 實際 × kAdj
        const nRun = drive === 'direct' ? (hasVfd ? nReq / kAdj : nMax) : nReq;
        // 馬達選定轉速：有 VFD / EC 時以設計轉速為上限
        const nTop = drive === 'direct' ? nMax : hasVfd ? nReq : Math.max(nMax, nReq);
        const uRun = Math.PI * D * nRun / 60 * kAdj, uMax = Math.PI * D * nTop / 60 * kAdj;
        const bRun = bep(t, D, uRun, rho, etaBep);
        const bMax = bep(t, D, uMax, rho, etaBep);

        // 4) 系統曲線（曲線基準壓力）與運轉點
        const pFix = g.control === 'vav' ? Math.min(g.pFix, pReq * 0.9) : 0;
        const sys = { pFix, k: (pReq - pFix) / (Qd * Qd) };
        const opI = intersect(t, bRun, sys);
        const opQ = opI ? opI.Q : Qd;
        const pvOp = t.housed ? pvAt(opQ, t.aOut, D) : 0;
        const op = { Q: opQ, p: fanP(t, bRun, opQ), x: opQ / bRun.Qbep, P: fanW(t, bRun, opQ) };
                op.ps = t.staticBasis ? op.p : op.p - pvOp;
        op.eta = op.Q * op.p / (op.P * 1000);
        op.etaS = op.Q * op.ps / (op.P * 1000);
        op.Qt = op.Q * N;

        // 5) 最大功率（全曲線，最高轉速）→ 馬達
        let Pmax = 0, Pshut = fanW(t, bMax, 0);
        for (let i = 0; i <= 100; i++) { const q = bMax.Qbep * t.xEnd * i / 100; Pmax = Math.max(Pmax, fanW(t, bMax, q)); }
        const Pdesign = fanW(t, bMax, Math.min(intersect(t, bMax, sys)?.Q || Qd, bMax.Qbep * t.xEnd));
        const bEff = drive === 'belt' ? beltEff(Pdesign) : 1;
        let motor;
        if (drive === 'ec') {
            const req = Pdesign * 1.1;
            motor = { kw: Math.ceil(req * 2) / 2, eff: EC_EFF, req, sf: 1.1, ec: true };
            motor.nonOverload = motor.kw >= Pmax;
            if (motor.kw > EC_MAX_KW) res.warnings.push({ lvl: 'warn', key: 'wEcBig', v: motor.kw.toFixed(1) });
        } else {
            const shaft = Pdesign / bEff;
            const sf = PumpEngine.motorSF(shaft);
            motor = PumpEngine.pickMotor(shaft * sf);
            motor.req = shaft * sf;
            motor.sf = sf;
            motor.nonOverload = motor.kw >= Pmax / bEff;
        }

        // 6) 電功率
        const elecOf = (Pshaft, r, useVfd) => {
            const be = drive === 'belt' ? beltEff(Pshaft) : 1;
            const Pm = Pshaft / be;
            const lf = Pm / motor.kw;
            const em = motor.ec ? EC_EFF * motorPartEff(Math.max(lf, 0.25)) : motor.eff * motorPartEff(lf);
            const ev = (useVfd && !motor.ec) ? vfdPartEff(r) : 1;
            return Pm / em / ev;
        };
        const rRun = nRun / Math.max(nMax, nReq);
        op.elec = elecOf(op.P, rRun, hasVfd);
        const elecTot = op.elec * N;
        const airKW = op.Qt * op.p / 1000;

        // 7) 部分負載：VFD / 出口風門 / IGV
        const P100 = op.P;
        const partLoad = PL_F.map(f => {
            const Q = Qd * f, pS = sys.pFix + sys.k * Q * Q;
            const row = { f, Qt: Q * N, p: pS };
            // VFD / EC
            const u = solveU(t, D, rho, Q, pS);
            if (u) {
                const b = bep(t, D, u, rho, etaBep);
                const P = fanW(t, b, Q), r = u / uMax;
                row.vfd = { P, r, x: Q / b.Qbep, elec: elecOf(P, r, true) * N, stall: Q / b.Qbep < t.stall };
            } else row.vfd = { none: true };
            // 出口風門：全速沿風機曲線（設計轉速）
            const xD = Q / bRun.Qbep;
            const Pd = fanW(t, bRun, Q);
            row.damper = { P: Pd, x: xD, p: fanP(t, bRun, Q), elec: elecOf(Pd, rRun, hasVfd && drive !== 'ec') * N, stall: xD < t.stall };
            // IGV（DOE-2）
            if (t.igv) {
                const Pi = P100 * IGV_FPLR(f);
                row.igv = { P: Pi, elec: elecOf(Pi, 1, false) * N };
            }
            return row;
        });

        // 8) 年耗電
        const H = g.hours;
        const prof = g.control === 'vav' ? normProfile(g.profile) : PL_F.map((f, i) => i === 0 ? 1 : 0);
        const sumE = key => partLoad.reduce((s, row, i) => s + (row[key] && !row[key].none ? row[key].elec * H * prof[i] : 0), 0);
        const energy = {
            prof,
            vfd: g.control === 'vav' ? sumE('vfd') : elecTot * H,
            damper: g.control === 'vav' ? sumE('damper') : elecTot * H,
            igv: t.igv ? (g.control === 'vav' ? sumE('igv') : elecTot * H) : null,
            price: g.price
        };
        energy.base = drive === 'ec' || g.control === 'vav' ? energy.vfd : energy.damper;

        // 9) 曲線取樣（每台；不同轉速）
        const speeds = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5].map(r => {
            const b = bep(t, D, uMax * r, rho, etaBep);
            const pts = [];
            for (let i = 0; i <= 70; i++) {
                const q = b.Qbep * t.xEnd * i / 70;
                const pc = fanP(t, b, q), P = fanW(t, b, q);
                pts.push({ q, p: pc, P, eta: q * pc / (P * 1000), stall: q / b.Qbep < t.stall });
            }
            return { r, pts };
        });
        const sysPts = [];
        const qSysMax = Math.max(bMax.Qbep * t.xEnd, Qd * 1.3);
        for (let i = 0; i <= 50; i++) { const q = qSysMax * i / 50; sysPts.push({ q, p: sys.pFix + sys.k * q * q }); }

        // 10) 比轉速 / 比直徑 (Cordier)
        const gH = pReq / rho;
        const sigma = (2 * Math.PI * nReq / 60) * Math.sqrt(Qd) / Math.pow(gH, 0.75);
        const delta = D * Math.pow(gH, 0.25) / Math.sqrt(Qd);
        const tip = Math.PI * D * nTop / 60;
        const vOut = t.housed ? Qd / (t.aOut * D * D) : null;

        // 11) 警告
        const W = res.warnings;
        if (sel.x < 0.8 || sel.x > 1.15) W.push({ lvl: 'warn', key: 'wSelBep', v: (sel.x * 100).toFixed(0) });
        if (op.x < t.stall) W.push({ lvl: 'fail', key: 'wOpStall', v: (op.x * 100).toFixed(0) });
        if (opI && opI.beyond) W.push({ lvl: 'warn', key: 'wRunout' });
        if (drive === 'direct' && !hasVfd && op.Qt > Qtot * 1.05) W.push({ lvl: 'warn', key: 'wOverflow', v: ((op.Qt / Qtot - 1) * 100).toFixed(0) });
        if (drive === 'direct' && sel.rN < t.rAdjMin) W.push({ lvl: hasVfd ? 'info' : 'warn', key: 'wDirectMismatch', v: (sel.rN * 100).toFixed(0) });
        if (!motor.nonOverload) W.push({ lvl: 'warn', key: 'wOverload', v: Pmax.toFixed(1) });
        if (t.axial && Pshut > motor.kw * (motor.ec ? 1 : motor.eff) * 0.98) W.push({ lvl: 'warn', key: 'wAxialShut', v: Pshut.toFixed(1) });
        if (tip > t.tipMax) W.push({ lvl: 'warn', key: 'wTip', v: tip.toFixed(0) });
        if (vOut && vOut > 12.5) W.push({ lvl: 'warn', key: 'wOutletV', v: vOut.toFixed(1) });
        if ((seIn + seOut) > psReq * 0.10) W.push({ lvl: 'warn', key: 'wSE', v: ((seIn + seOut) / psReq * 100).toFixed(0) });
        const plStall = partLoad.find(r => r.vfd && r.vfd.stall);
        if (g.control === 'vav' && plStall) W.push({ lvl: 'warn', key: 'wPlStall', v: (plStall.f * 100).toFixed(0) });
        const dStall = partLoad.find(r => r.damper.stall);
        if (g.control === 'vav' && dStall) W.push({ lvl: 'info', key: 'wDamperStall', v: (dStall.f * 100).toFixed(0) });
        if (motor.oversize) W.push({ lvl: 'warn', key: 'wMotorBig' });
        if (Math.abs(rho / RHO_STD - 1) > 0.05) W.push({ lvl: 'info', key: 'wDensity', v: (rho / RHO_STD).toFixed(3) });
        if (g.type === 'fc' && pReq > 1250) W.push({ lvl: 'warn', key: 'wFcHigh' });

        Object.assign(res, {
            type: g.type, drive, rho, rhoStd: RHO_STD, pAtm, Qtot, N, Qd, xd, xSel: sel.x,
            pReq, psReq, psFix, pvOut, pvIn, se: { in: seIn, out: seOut, total: seIn + seOut },
            pStd: pReq * RHO_STD / rho, D, nReq, nMax, nRun, nTop, kAdj, motorRpm, ratio, tip, vOut, sigma, delta,
            fan: { Qbep: bRun.Qbep, pBep: bRun.pBep, Pbep: bRun.Pbep, etaBep },
            op, Pmax, Pshut, Pdesign, beltEff: bEff, motor, elecTot, airKW, wireToAir: airKW / elecTot,
            hasVfd, sys, partLoad, energy,
            curves: { speeds, sys: sysPts, stall: t.stall, xEnd: t.xEnd },
            staticBasis: !!t.staticBasis
        });
        return res;
    }
    function normProfile(p) {
        const s = p.reduce((a, b) => a + (b > 0 ? b : 0), 0);
        return s > 0 ? p.map(v => (v > 0 ? v : 0) / s) : PL_F.map((f, i) => i === 0 ? 1 : 0);
    }

    return { design, TYPES, SE_IN, SE_OUT, SE_OUT_ELBOW, PL_F, R20, RHO_STD, airDensity, IGV_FPLR, pRel, wRel };
})();
