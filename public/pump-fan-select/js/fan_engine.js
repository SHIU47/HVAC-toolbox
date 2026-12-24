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
    // psi/phi: BEP 壓力 / 流量係數；eta: BEP 效率；stall: 失速 (surge) 區上限 x
    const TYPES = {
        fc: {
            x: [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8],
            p: [0.95, 0.92, 1.00, 1.07, 1.06, 1.00, 0.88, 0.70, 0.47, 0.20],
            w: [0.35, 0.42, 0.55, 0.71, 0.86, 1.00, 1.10, 1.15, 1.14, 1.03],
            psi: 2.2, phi: 0.60, eta: 0.65, stall: 0.6, tipMax: 32, housed: true, aOut: 0.75, aIn: 2 * 0.785 * 0.75 * 0.75,
            drives: ['belt', 'direct'], igv: true
        },
        bc: {
            x: [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6],
            p: [1.25, 1.27, 1.27, 1.22, 1.13, 1.00, 0.82, 0.58, 0.28],
            w: [0.40, 0.50, 0.63, 0.77, 0.92, 1.00, 1.04, 1.02, 0.90],
            psi: 1.0, phi: 0.25, eta: 0.80, stall: 0.4, tipMax: 65, housed: true, aOut: 0.55, aIn: 0.785 * 0.7 * 0.7,
            drives: ['belt', 'direct'], igv: true
        },
        af: {
            x: [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6],
            p: [1.18, 1.24, 1.33, 1.27, 1.15, 1.00, 0.80, 0.55, 0.25],
            w: [0.38, 0.47, 0.62, 0.78, 0.93, 1.00, 1.02, 0.97, 0.84],
            psi: 1.0, phi: 0.22, eta: 0.86, stall: 0.45, tipMax: 70, housed: true, aOut: 0.55, aIn: 0.785 * 0.7 * 0.7,
            drives: ['belt', 'direct'], igv: true
        },
        plug: {
            x: [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8],
            p: [1.30, 1.31, 1.29, 1.22, 1.12, 1.00, 0.84, 0.64, 0.40, 0.12],
            w: [0.35, 0.45, 0.58, 0.75, 0.91, 1.00, 1.08, 1.12, 1.10, 1.00],
            psi: 0.95, phi: 0.20, eta: 0.72, stall: 0.4, tipMax: 65, housed: false, staticBasis: true, aIn: 0.785 * 0.7 * 0.7,
            drives: ['ec', 'direct', 'belt'], igv: false
        },
        tubeaxial: {
            x: [0, 0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0, 1.2, 1.4, 1.5],
            p: [2.00, 1.70, 1.35, 1.22, 1.25, 1.24, 1.18, 1.00, 0.72, 0.38, 0.18],
            w: [1.60, 1.45, 1.25, 1.12, 1.08, 1.06, 1.04, 1.00, 0.92, 0.80, 0.73],
            psi: 0.22, phi: 0.30, eta: 0.68, stall: 0.7, tipMax: 90, housed: true, hub: 0.4,
            drives: ['direct', 'belt'], igv: false, axial: true
        },
        vaneaxial: {
            x: [0, 0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0, 1.2, 1.4, 1.5],
            p: [2.30, 1.90, 1.50, 1.30, 1.30, 1.27, 1.19, 1.00, 0.70, 0.34, 0.15],
            w: [1.75, 1.55, 1.30, 1.12, 1.07, 1.05, 1.03, 1.00, 0.90, 0.76, 0.70],
            psi: 0.30, phi: 0.28, eta: 0.82, stall: 0.7, tipMax: 90, housed: true, hub: 0.5,
            drives: ['direct', 'belt'], igv: false, axial: true
        }
    };
    for (const k in TYPES) {
        const t = TYPES[k];
        t.xEnd = t.x[t.x.length - 1];
        t.mp = slopes(t.x, t.p);
        t.mw = slopes(t.x, t.w);
        if (t.axial) { t.aOut = 0.785 * (1 - t.hub * t.hub); t.aIn = t.aOut; }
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
        [iUp - 1, iUp, iUp + 1].forEach(i => {
            if (i < 0 || i >= R20.length) return;
            const Dm = R20[i] / 1000;
            // 尺寸改變 → 動壓與 system effect 重算
            const pvO = t.housed ? pvAt(Qd, t.aOut, Dm) : 0, pvI = pvAt(Qd, t.aIn, Dm);
            const sI = g.cIn * pvI, sO = t.housed ? g.cOut * pvO : 0;
            const ps = psFix + sI + sO, p = t.staticBasis ? ps : ps + pvO;
            const u = solveU(t, Dm, rho, Qd, p);
            if (!u) return;
            const b = bep(t, Dm, u, rho, etaFor(Dm));
            cands.push({ D: Dm, u, b, x: Qd / b.Qbep, pvO, pvI, sI, sO, ps, p });
        });
        if (!cands.length) { res.ok = false; res.noFit = true; return res; }
        const score = c => Math.abs(c.x - xd) + (c.x < t.stall + 0.15 ? 1 : 0) + (c.x > Math.min(1.25, t.xEnd - 0.15) ? 1 : 0);
        const sel = cands.reduce((a, c) => score(c) < score(a) ? c : a);
        D = sel.D; pvOut = sel.pvO; pvIn = sel.pvI; seIn = sel.sI; seOut = sel.sO; psReq = sel.ps; pReq = sel.p;
        const etaBep = etaFor(D);
        const uReq = sel.u;
        const nReq = 60 * uReq / (Math.PI * D);

        // 3) 傳動與轉速
        let nMax = nReq, motorRpm = null, ratio = null;
        if (drive === 'direct') {
            const poles = POLE_RPM[g.hz] || POLE_RPM[60];
            const ok = poles.filter(n => n >= nReq * 0.999).sort((a, b) => a - b);
            nMax = ok.length ? ok[0] : poles[0];
            motorRpm = nMax;
            if (!ok.length) res.warnings.push({ lvl: 'fail', key: 'wDirectSlow', v: nReq.toFixed(0) });
        } else if (drive === 'belt') {
            motorRpm = g.hz == 50 ? 1450 : 1750;
            ratio = motorRpm / nReq;
        } else {
            // EC：連續調速，上限取 3000 rpm 或葉尖速度上限
            nMax = Math.min(3000, 60 * t.tipMax / (Math.PI * D));
            if (nReq > nMax) res.warnings.push({ lvl: 'fail', key: 'wEcSpeed', v: nReq.toFixed(0) });
        }
        const hasVfd = g.control === 'vav' || drive === 'ec' || g.vfd;
        const nRun = (drive === 'direct' && !hasVfd) ? nMax : nReq;
        // 馬達選定轉速：有 VFD / EC 時以設計轉速為上限
        const nTop = hasVfd ? nReq : Math.max(nMax, nReq);
        const uRun = Math.PI * D * nRun / 60, uMax = Math.PI * D * nTop / 60;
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
        if (drive === 'direct' && nReq / nMax < 0.75) W.push({ lvl: hasVfd ? 'info' : 'warn', key: 'wDirectMismatch', v: (nReq / nMax * 100).toFixed(0) });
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
            pStd: pReq * RHO_STD / rho, D, nReq, nMax, nRun, nTop, motorRpm, ratio, tip, vOut, sigma, delta,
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
