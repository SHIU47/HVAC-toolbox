/* =========================================================================
 * 濕空氣性質引擎 — ASHRAE Handbook Fundamentals 2017, Ch.1
 * 單位：溫度 °C、壓力 kPa、含濕量 W kg/kg 乾空氣、焓 kJ/kg 乾空氣
 * ========================================================================= */
const Psy = (() => {
    const EPS = 0.621945;       // Mw / Mda
    const RDA = 0.287042;       // kJ/kg·K 乾空氣氣體常數
    const HG_STEAM = 2676;      // 100 °C 飽和蒸汽焓 kJ/kg
    const CP_W = 4.186;

    // 飽和水蒸氣壓 (Hyland–Wexler, ASHRAE eq.5/6)
    function pws(t) {
        const T = t + 273.15;
        let lnp;
        if (t >= 0) {
            lnp = -5.8002206e3 / T + 1.3914993 - 4.8640239e-2 * T + 4.1764768e-5 * T * T
                - 1.4452093e-8 * T * T * T + 6.5459673 * Math.log(T);
        } else {
            lnp = -5.6745359e3 / T + 6.3925247 - 9.677843e-3 * T + 6.2215701e-7 * T * T
                + 2.0747825e-9 * T * T * T - 9.484024e-13 * T * T * T * T + 4.1635019 * Math.log(T);
        }
        return Math.exp(lnp) / 1000;
    }
    // 標準大氣壓 (ASHRAE eq.3)
    function patm(z) { return 101.325 * Math.pow(1 - 2.25577e-5 * z, 5.2559); }

    const wFromPw = (pw, P) => EPS * pw / (P - pw);
    const pwFromW = (W, P) => P * W / (EPS + W);
    const wsat = (t, P) => wFromPw(pws(t), P);
    const enthalpy = (t, W) => 1.006 * t + W * (2501 + 1.86 * t);
    const tFromHW = (h, W) => (h - 2501 * W) / (1.006 + 1.86 * W);
    const volume = (t, W, P) => RDA * (t + 273.15) * (1 + 1.607858 * W) / P;
    const cpMoist = W => 1.006 + 1.86 * W;

    // 由濕球求 W (ASHRAE eq.33 水面 / eq.35 冰面)
    function wFromWb(t, twb, P) {
        const wsStar = wsat(twb, P);
        if (twb >= 0) return ((2501 - 2.326 * twb) * wsStar - 1.006 * (t - twb)) / (2501 + 1.86 * t - 4.186 * twb);
        return ((2830 - 0.24 * twb) * wsStar - 1.006 * (t - twb)) / (2830 + 1.86 * t - 2.1 * twb);
    }
    function bisect(f, lo, hi, n = 80) {
        let flo = f(lo);
        for (let i = 0; i < n; i++) {
            const mid = (lo + hi) / 2, fm = f(mid);
            if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid;
        }
        return (lo + hi) / 2;
    }
    // 由 W 反解濕球 (W 對 twb 單調遞增)
    function wbFromW(t, W, P) { return bisect(x => wFromWb(t, x, P) - W, -60, t); }
    // 由水蒸氣分壓反解露點
    function dpFromPw(pw) { return pw <= 0 ? -Infinity : bisect(x => pws(x) - pw, -90, 120); }
    // 給定 W 與相對濕度，求乾球溫度
    function tFromWandRH(W, rh, P) { return dpFromPw(pwFromW(W, P) / rh); }

    // 完整狀態點
    function state(t, W, P) {
        const pw = pwFromW(W, P);
        const ps = pws(t);
        const Ws = wFromPw(ps, P);
        const v = volume(t, W, P);
        return {
            t, W, P, pw,
            rh: pw / ps * 100,
            mu: W / Ws * 100,
            wb: wbFromW(t, W, P),
            dp: dpFromPw(pw),
            h: enthalpy(t, W),
            v,
            rho: (1 + W) / v,
            Ws
        };
    }

    // 由乾球 + 第二參數建立狀態。kind: rh (%) | wb (°C) | dp (°C) | w (g/kg)
    function fromInput(P, t, kind, val) {
        if (!isFinite(t) || !isFinite(val)) return { err: 'nan' };
        let W;
        if (kind === 'rh') {
            if (val < 0 || val > 100) return { err: 'rh' };
            W = wFromPw(val / 100 * pws(t), P);
        } else if (kind === 'wb') {
            if (val > t) return { err: 'wb' };
            W = wFromWb(t, val, P);
        } else if (kind === 'dp') {
            if (val > t) return { err: 'dp' };
            W = wFromPw(pws(val), P);
        } else {
            W = val / 1000;
        }
        if (!(W >= 0)) return { err: 'low' };
        if (W > wsat(t, P) * 1.0001) return { err: 'sat' };
        return state(t, W, P);
    }

    // 兩點處理 A → B：風量以 A 狀態實際比容換算乾空氣質量流量
    // 冷卻除濕時扣除冷凝水帶走的焓 (ASHRAE Ch.1 eq.45)，冷凝水溫取 B 乾球
    const KW_RT = 3.51685;
    function twoPoint(flowCMH, A, B) {
        const m = flowCMH / 3600 / A.v;
        const dW = A.W - B.W;
        const hw = dW > 0 ? CP_W * B.t : 0;
        const total = m * (A.h - B.h) - m * dW * hw;
        const sens = m * cpMoist(B.W) * (A.t - B.t);
        return {
            m, dehumid: m * dW * 3600, total, sens, latent: total - sens,
            rt: total / KW_RT, shr: Math.abs(total) > 1e-9 ? sens / total : null
        };
    }

    return { twoPoint, KW_RT, pws, patm, wFromPw, pwFromW, wsat, enthalpy, tFromHW, volume, cpMoist, wFromWb, wbFromW, dpFromPw, tFromWandRH, state, fromInput, HG_STEAM, CP_W };
})();
