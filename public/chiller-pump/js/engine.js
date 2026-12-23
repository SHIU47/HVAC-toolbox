/* =========================================================================
 * Chiller Pump Studio — 計算引擎
 * 流量：Q = 熱量 / (ρ·cp·ΔT)，水物性隨溫度
 * 泵曲線：以 BEP 為基準的無因次模型 + 相似定律 (Affinity Laws)
 * 系統曲線：H = H_st + k·Q²
 * NPSHr：由吸入比轉速 Nss 推估；NPSHa 依開放水池 / 密閉系統計算
 * ========================================================================= */
const PumpEngine = (() => {
    const G = 9.80665;
    const KW_PER_RT = 3.51685;          // 1 USRT = 12,000 BTU/h = 3024 kcal/h
    const M3H_TO_GPM = 4.402868;
    const M_TO_FT = 3.280840;
    const CURVE_END_X = 1.4;            // 型錄曲線末端 ≈ 140% BEP
    const POR = [0.70, 1.20];           // ANSI/HI 9.6.3 優先運轉區 (Preferred Operating Region)
    const VFD_EFF = 0.97;

    // ---------- 水物性 ----------
    // 密度 (kg/m³)，Tanaka et al. 經驗式，0–100 °C
    function waterRho(T) {
        return 1000 * (1 - (T + 288.9414) / (508929.2 * (T + 68.12963)) * Math.pow(T - 3.9863, 2));
    }
    // 比熱 (kJ/kg·K)，表列內插
    const CP_T = [0, 10, 20, 30, 40, 50, 60, 70, 80];
    const CP_V = [4.217, 4.192, 4.182, 4.178, 4.179, 4.181, 4.185, 4.190, 4.197];
    function waterCp(T) {
        if (T <= CP_T[0]) return CP_V[0];
        for (let i = 1; i < CP_T.length; i++) {
            if (T <= CP_T[i]) {
                const f = (T - CP_T[i - 1]) / (CP_T[i] - CP_T[i - 1]);
                return CP_V[i - 1] + f * (CP_V[i] - CP_V[i - 1]);
            }
        }
        return CP_V[CP_V.length - 1];
    }
    // 飽和蒸氣壓 (kPa)，Magnus 式
    function waterPv(T) { return 0.61094 * Math.exp(17.625 * T / (T + 243.04)); }
    // 大氣壓 (kPa)，ISA 標準大氣
    function atmPressure(altM) { return 101.325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588); }

    // ---------- 泵型資料 ----------
    // shutoff：關斷揚程 / BEP 揚程；etaMax：大流量時 BEP 效率上限；qRef：達上限的每吸入口流量 (m³/h)
    // nq：建議比轉速範圍 (metric, rpm·√(m³/s)/m^0.75, 每段每吸入口)；nss：吸入比轉速 (US units)
    const TYPES = {
        end_suction: {
            shutoff: 1.22, etaMax: 0.86, qRef: 450, nq: [12, 60], suction: 1, multistage: false,
            nss: 8500, rpmPref: [1750, 3500, 1160], zMax: 1
        },
        split_case: {
            shutoff: 1.15, etaMax: 0.91, qRef: 1500, nq: [18, 80], suction: 2, multistage: false,
            nss: 9500, rpmPref: [1750, 1160, 3500], zMax: 1
        },
        inline: {
            shutoff: 1.18, etaMax: 0.83, qRef: 300, nq: [10, 55], suction: 1, multistage: false,
            nss: 8500, rpmPref: [1750, 3500, 1160], zMax: 1
        },
        multistage: {
            shutoff: 1.32, etaMax: 0.78, qRef: 80, nq: [8, 40], suction: 1, multistage: true,
            nss: 8000, rpmPref: [3500, 1750], zMax: 16
        },
        vertical_turbine: {
            shutoff: 1.45, etaMax: 0.87, qRef: 900, nq: [25, 120], suction: 1, multistage: true,
            nss: 8000, rpmPref: [1750, 1160, 3500], zMax: 8
        }
    };

    // IEC 標準馬達容量 (kW)
    const MOTOR_KW = [0.75, 1.1, 1.5, 2.2, 3.7, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315, 355, 400];
    // IE3 / NEMA Premium 4P 60Hz 滿載效率 (參考值)
    const MOTOR_EFF = [0.855, 0.865, 0.865, 0.895, 0.895, 0.917, 0.917, 0.924, 0.930, 0.936, 0.936, 0.941, 0.945, 0.950, 0.954, 0.954, 0.954, 0.958, 0.962, 0.962, 0.962, 0.962, 0.962, 0.962, 0.962];

    // ---------- 曲線模型 ----------
    // H(Q, r) = Hbep·[s·r² − (s−1)·(Q/Qbep)²]
    function headAt(p, Q, r) { return p.Hbep * (p.s * r * r - (p.s - 1) * Math.pow(Q / p.Qbep, 2)); }
    // 相對效率 (以 BEP 效率為 1)，x = Q / (r·Qbep)
    function relEff(x) {
        if (x <= 0) return 0;
        if (x <= 1) return x * (2 - x);
        return Math.max(0, 1 - Math.pow(x - 1, 2));
    }
    function effAt(p, Q, r) { return p.etaBep * relEff(Q / (r * p.Qbep)); }
    // NPSHr ∝ n²，隨流量上升
    function npshrAt(p, Q, r) {
        const x = Q / (r * p.Qbep);
        return p.npshrBep * r * r * (0.35 + 0.65 * x * x);
    }
    // 軸功率 kW
    function shaftKW(p, Q, H, r, rho) {
        const eta = effAt(p, Q, r);
        if (eta <= 0.01) {
            // 關斷極限：Q→0 時 ρgQH/η → r³·Pbep·s/2（與曲線連續）
            return p.Pbep * Math.pow(r, 3) * p.s / 2;
        }
        return rho * G * Q * H / eta / 1000;
    }

    function nqOf(rpm, Q, Hstage, eyes) { return rpm * Math.sqrt(Q / eyes) / Math.pow(Hstage, 0.75); }

    function estimateEta(t, Qbep_m3h, nq) {
        const qEye = Qbep_m3h / t.suction;
        let eta = t.etaMax;
        if (qEye < t.qRef) eta -= 0.045 * Math.log(t.qRef / qEye);
        if (nq < 25) eta -= 0.0006 * Math.pow(25 - nq, 2);
        if (nq > 90) eta -= 0.0002 * Math.pow(nq - 90, 2);
        return Math.min(t.etaMax, Math.max(0.35, eta));
    }

    function pickMotor(kw) {
        for (let i = 0; i < MOTOR_KW.length; i++) {
            if (MOTOR_KW[i] >= kw - 1e-9) return { kw: MOTOR_KW[i], eff: MOTOR_EFF[i] };
        }
        return { kw: Math.ceil(kw / 10) * 10, eff: 0.962, oversize: true };
    }
    function motorSF(kw) { return kw <= 7.5 ? 1.25 : kw <= 22 ? 1.15 : 1.10; }

    // 系統曲線與並聯泵交點：N 台同轉速 r
    function solveOperating(p, sys, N, r) {
        const num = p.Hbep * p.s * r * r - sys.Hst;
        if (num <= 0) return null;
        const den = sys.k + p.Hbep * (p.s - 1) / Math.pow(N * p.Qbep, 2);
        const Qt = Math.sqrt(num / den);
        return { Qt, Q: Qt / N, H: sys.Hst + sys.k * Qt * Qt };
    }

    // ---------- 主計算 ----------
    function design(g, L, loopKey) {
        const res = { loop: loopKey, warnings: [], ok: true };
        if (loopKey === 'cw' && g.chillerType === 'aircooled') {
            res.disabled = true;
            return res;
        }
        const t = TYPES[L.pumpType];
        const T = L.temp;
        const rho = waterRho(T), cp = waterCp(T);
        // 直接流量模式 (通用選型)：L.qDirect m³/h，不經冷凍噸換算
        const direct = L.qDirect !== undefined;
        const factor = loopKey === 'cw' ? g.cwFactor : 1;
        const heatKW = direct ? null : g.rt * factor * KW_PER_RT;

        const bad = [];
        if (direct) { if (!(L.qDirect > 0)) bad.push('qDirect'); }
        else {
            if (!(g.rt > 0)) bad.push('rt');
            if (!(L.dt > 0)) bad.push('dt');
        }
        if (!(L.head > 0)) bad.push('head');
        if (!(L.duty >= 1)) bad.push('duty');
        if (!(L.hStatic >= 0) || L.hStatic >= L.head) bad.push('hStatic');
        if (!(L.selPct >= 50 && L.selPct <= 130)) bad.push('selPct');
        if (L.effMode === 'manual' && !(L.effManual > 10 && L.effManual <= 95)) bad.push('effManual');
        if (!direct && loopKey === 'cw' && !(factor > 0)) bad.push('cwFactor');
        if (bad.length) { res.ok = false; res.invalid = bad; return res; }

        // 1) 流量
        const Qtot = direct ? L.qDirect / 3600 : heatKW / (rho * cp * L.dt);      // m³/s
        const N = Math.round(L.duty);
        const Qd = Qtot / N;
        const Hd = L.head;
        const Hsel = Hd * (1 + L.headMargin / 100);

        // 2) 轉速 / 段數 / 比轉速
        const choose = rpm => {
            let z = 1;
            if (t.multistage) {
                const nqT = t.nq[0] * 1.6;
                const HstT = Math.pow(rpm * Math.sqrt(Qd / t.suction) / nqT, 4 / 3);
                z = Math.min(t.zMax, Math.max(1, Math.ceil(Hsel / HstT)));
            }
            const nq = nqOf(rpm, Qd / (L.selPct / 100), Hsel / z, t.suction);
            return { rpm, z, nq, inRange: nq >= t.nq[0] && nq <= t.nq[1] };
        };
        let sel;
        if (L.rpmMode === 'auto') {
            const cands = t.rpmPref.map(choose);
            sel = cands.find(c => c.inRange) || cands.reduce((a, b) => {
                const d = c => c.nq < t.nq[0] ? t.nq[0] / c.nq : c.nq / t.nq[1];
                return d(a) <= d(b) ? a : b;
            });
        } else {
            sel = choose(parseInt(L.rpmMode, 10));
        }
        if (!sel.inRange) res.warnings.push({ lvl: 'warn', key: sel.nq < t.nq[0] ? 'wNqLow' : 'wNqHigh', v: sel.nq.toFixed(0) });

        // 3) BEP 與曲線參數 (100% 轉速)
        const xd = L.selPct / 100;
        const Qbep = Qd / xd;
        const s = t.shutoff;
        const Hbep = Hsel / (s - (s - 1) * xd * xd);
        const etaEst = estimateEta(t, Qbep * 3600, sel.nq);
        const etaBep = L.effMode === 'manual' ? L.effManual / 100 : etaEst;
        const QeyeGpm = Qbep * 3600 / t.suction * M3H_TO_GPM;
        const npshrBep = Math.pow(sel.rpm * Math.sqrt(QeyeGpm) / t.nss, 4 / 3) / M_TO_FT;
        const p = { Qbep, Hbep, s, etaBep, npshrBep, rpm: sel.rpm, z: sel.z };
        p.Pbep = rho * G * Qbep * Hbep / etaBep / 1000;

        // 4) 系統曲線
        const sys = { Hst: L.hStatic, k: (Hd - L.hStatic) / (Qtot * Qtot) };

        // 5) 設計點所需轉速
        const rReq = Math.sqrt((Hd + (s - 1) * Hbep * Math.pow(Qd / Qbep, 2)) / (s * Hbep));
        let r;
        if (!L.vfd) r = 1;
        else if (L.speedMode === 'design') r = rReq;
        else r = L.speedPct / 100;

        const op = solveOperating(p, sys, N, r);
        const op100 = solveOperating(p, sys, N, 1);
        if (!op) { res.ok = false; res.noFlow = true; return res; }
        op.eta = effAt(p, op.Q, r);
        op.P = shaftKW(p, op.Q, op.H, r, rho);
        op.npshr = npshrAt(p, op.Q, r);
        op.x = op.Q / (r * Qbep);
        if (op100) { op100.P = shaftKW(p, op100.Q, op100.H, 1, rho); op100.x = op100.Q / Qbep; }

        // 6) 單台運轉 run-out (100% 轉速，其他台停機)
        const ro = solveOperating(p, sys, 1, 1);
        const QendCurve = CURVE_END_X * Qbep;
        let roBeyond = false;
        if (ro && ro.Q > QendCurve) roBeyond = true;
        const Qscan = ro ? Math.min(ro.Q, QendCurve) : QendCurve;
        let Pmax = 0;
        for (let i = 1; i <= 120; i++) {
            const q = Qscan * i / 120;
            const P = shaftKW(p, q, headAt(p, q, 1), 1, rho);
            if (P > Pmax) Pmax = P;
        }
        if (ro) { ro.P = shaftKW(p, ro.Q, ro.H, 1, rho); ro.npshr = npshrAt(p, ro.Q, 1); ro.x = ro.Q / Qbep; }

        // 7) 馬達選定：100% 轉速運轉點 × 服務係數，並檢查全曲線不過載
        const Pref = op100 ? op100.P : p.Pbep;
        const motorReq = Pref * motorSF(Pref);
        const motor = pickMotor(motorReq);
        motor.req = motorReq;
        motor.sf = motorSF(Pref);
        motor.nonOverload = motor.kw >= Pmax;
        const vfdEff = L.vfd ? VFD_EFF : 1;
        const elecPer = op.P / motor.eff / vfdEff;
        const elecTot = elecPer * N;
        const hydKW = rho * G * op.Qt * op.H / 1000;

        // 8) NPSH
        const pAtm = atmPressure(L.altitude);
        const pv = waterPv(T);
        const toHead = kPa => kPa * 1000 / (rho * G);
        let npsha;
        if (L.suction === 'open') {
            npsha = toHead(pAtm) + L.zs - L.hfs - toHead(pv);
        } else {
            npsha = toHead(L.pSuction * 100 + pAtm) - toHead(pv);
        }
        const npshReqd = op.npshr;
        const npshMarginReq = Math.max(npshReqd * 1.1, npshReqd + 0.6);
        const npshRoReq = ro ? Math.max(ro.npshr * 1.1, ro.npshr + 0.6) : 0;

        // 9) 部分負載 (VFD) 表：沿系統曲線
        const partLoad = [];
        if (L.vfd) {
            [100, 90, 80, 70, 60, 50, 40].forEach(pct => {
                const rr = pct / 100;
                const o = solveOperating(p, sys, N, rr);
                if (!o) { partLoad.push({ pct, none: true }); return; }
                const eta = effAt(p, o.Q, rr);
                const P = shaftKW(p, o.Q, o.H, rr, rho);
                partLoad.push({ pct, Qt: o.Qt, H: o.H, eta, P, elec: P / motor.eff / VFD_EFF * N, x: o.Q / (rr * Qbep) });
            });
        }

        // 10) 警告
        if (xd < POR[0] + 0.1 || xd > 1.1) res.warnings.push({ lvl: 'warn', key: 'wSelBep', v: (xd * 100).toFixed(0) });
        if (op.x < POR[0] || op.x > POR[1]) res.warnings.push({ lvl: 'fail', key: 'wOpPor', v: (op.x * 100).toFixed(0) });
        if (L.vfd && L.speedMode === 'design' && rReq > 1.0001) res.warnings.push({ lvl: 'fail', key: 'wSpeedOver', v: (rReq * 100).toFixed(1) });
        if (L.vfd && r < 0.3) res.warnings.push({ lvl: 'warn', key: 'wSpeedLow', v: (r * 100).toFixed(0) });
        if (!L.vfd && op.Qt > Qtot * 1.05) res.warnings.push({ lvl: 'warn', key: 'wOverflow', v: ((op.Qt / Qtot - 1) * 100).toFixed(1) });
        if (!motor.nonOverload) res.warnings.push({ lvl: 'warn', key: 'wOverload', v: Pmax.toFixed(1) });
        if (npsha < npshMarginReq) res.warnings.push({ lvl: 'fail', key: 'wNpsh', v: (npsha - npshReqd).toFixed(2) });
        else if (ro && npsha < npshRoReq) res.warnings.push({ lvl: 'warn', key: 'wNpshRo' });
        if (roBeyond) res.warnings.push({ lvl: 'warn', key: 'wRunout', v: (ro.Q / Qbep * 100).toFixed(0) });
        if (L.pumpType === 'vertical_turbine' && L.suction === 'closed') res.warnings.push({ lvl: 'info', key: 'wVtClosed' });
        if (motor.oversize) res.warnings.push({ lvl: 'warn', key: 'wMotorBig' });

        // 11) 曲線取樣 (給圖表)
        const curves = sampleCurves(p, sys, N, r, rho, Qtot);

        Object.assign(res, {
            heatKW, rho, cp, Qtot, N, Qd, Hd, Hsel, pump: p, nq: sel.nq, nqRange: t.nq, etaEst,
            sys, rReq, r, op, op100, ro, Pmax, motor, elecPer, elecTot, hydKW,
            wireToWater: hydKW / elecTot,
            npsha, npshMarginReq, pAtm, pv,
            annualKWh: elecTot * L.hours,
            partLoad, curves, por: POR
        });
        return res;
    }

    function sampleCurves(p, sys, N, r, rho, Qtot) {
        const n = 80;
        const single = (rr) => {
            const pts = [];
            const qEnd = CURVE_END_X * p.Qbep * rr;
            for (let i = 0; i <= n; i++) {
                const q = qEnd * i / n;
                pts.push({ q, h: headAt(p, q, rr), eta: effAt(p, q, rr), P: shaftKW(p, q, headAt(p, q, rr), rr, rho), npshr: npshrAt(p, q, rr) });
            }
            return pts;
        };
        const s100 = single(1);
        const sR = single(r);
        const qSysMax = Math.max(N * CURVE_END_X * p.Qbep, Qtot * 1.3);
        const sysPts = [];
        for (let i = 0; i <= n; i++) {
            const q = qSysMax * i / n;
            sysPts.push({ q, h: sys.Hst + sys.k * q * q });
        }
        return { s100, sR, sysPts, qSysMax };
    }

    return {
        design, headAt, TYPES, waterRho, waterCp, waterPv, atmPressure,
        MOTOR_KW, MOTOR_EFF, pickMotor, motorSF, VFD_EFF, POR, CURVE_END_X, KW_PER_RT, M3H_TO_GPM
    };
})();
