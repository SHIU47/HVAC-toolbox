/* 數位孿生 — 冰水系統穩態計算（不碰畫面）
 * 冰機：AHRI 雙二次曲線，係數與「資料中心計算器」centrifugal_higheff 相同，以本案設計點 7/12、32/37°C 歸一
 * 水塔：Braun ε-NTU（ASHRAE HVAC Systems & Equipment），以 800 RT @ 37/32/28°C 反求 NTU 常數
 */
(function (root) {
    'use strict';
    const CP = 4.186, RT = 3.517;
    const D = {
        racks: 12, rackKw: 132,          // GB200 NVL72 運算櫃
        liquid: 0.80,                    // 冷板帶走的比例，其餘走機房空氣側
        cduKw: 1300, tcsS: 32, tcsLps: 24.5, tcsRho: 1.02, tcsCp: 3.9,   // PG25，一直保持定流量
        fabKw: 1000,                     // 製程 + FFU 顯熱（DCC）
        oaKgs: 40000 * 1.2 / 3600,       // MAU 外氣 40,000 CMH
        coilApp: 3,                      // MAU 盤管出風露點 = 供水溫 + 3
        roomT: 22, rhLo: 40, rhHi: 50,
        chRt: 1200, cop: 6.10, chws: 7, cws: 32,
        chwLps: 1200 * RT / (CP * 5), chwH: 35,
        cwLps: 1200 * RT * (1 + 1 / 6.1) / (CP * 5), cwH: 25,
        pumpEff: 0.80 * 0.93,
        ctRt: 800, ctKw: 4.535, ctLpsPerRt: 13 / 60, ctLG: 1.3, ctWb: 28, fanKw: 22, ctApp: 4, cwsMin: 18,
        loopM3: 40,                      // 冰水系統水量
        distLoss: 0.08                   // UPS／配電／照明，佔 IT
    };
    const CAPFT = [1.364, 0.028, -0.019], EIRFT = [0.376, -0.022, 0.021], FPLR = [0.030, 0.500, 0.470];
    const lin = (c, t, w) => c[0] + c[1] * t + c[2] * w;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const pws = t => 0.61094 * Math.exp(17.625 * t / (t + 243.04));                 // kPa
    const hs = t => { const p = pws(t), w = 0.62198 * p / (101.325 - p); return 1.006 * t + w * (2501 + 1.86 * t); };

    const capFT = (t, w) => lin(CAPFT, clamp(t, 4, 14), clamp(w, 16, 40)) / lin(CAPFT, D.chws, D.cws);
    const eirFT = (t, w) => lin(EIRFT, clamp(t, 4, 14), clamp(w, 16, 40)) / lin(EIRFT, D.chws, D.cws);
    function chiller(q, chws, cws) {
        const cap = D.chRt * RT * capFT(chws, cws);
        const plr = q / cap, p = clamp(plr, 0.1, 1.05);
        const kw = cap / D.cop * eirFT(chws, cws) * (FPLR[0] + FPLR[1] * p + FPLR[2] * p * p);
        return { cap, plr, kw, cop: q / kw };
    }

    // 單座水塔：進水溫、水量、風量 → 出水溫
    function towerOut(twi, mw, ma, wb, c) {
        let two = twi - 3;
        for (let i = 0; i < 25; i++) {
            const cs = Math.max(1.5, (hs(twi) - hs(two)) / Math.max(0.05, twi - two));
            const m = ma * cs / (mw * CP), ntu = c * Math.pow(mw / ma, 0.4);
            const e = Math.abs(1 - m) < 1e-4 ? ntu / (1 + ntu) : (1 - Math.exp(-ntu * (1 - m))) / (1 - m * Math.exp(-ntu * (1 - m)));
            const next = twi - e * ma * (hs(twi) - hs(wb)) / (mw * CP);
            if (Math.abs(next - two) < 1e-4) return next;
            two = 0.5 * two + 0.5 * next;
        }
        return two;
    }
    const bisect = (f, a, b, n = 40) => { for (let i = 0; i < n; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } return (a + b) / 2; };
    const mwN = D.ctRt * D.ctLpsPerRt, maN = mwN / D.ctLG;
    const ctRise = D.ctRt * D.ctKw / (mwN * CP);
    const CT_C = bisect(c => towerOut(32 + ctRise, mwN, maN, D.ctWb, c) - 32, 0.2, 8);

    /* s: { it 0–1, wb °C, chws °C, chwp 運轉台數 0/1, cwp 0/1, cells 0–2 } */
    function solve(s) {
        const it = D.racks * D.rackKw * s.it;
        const liquid = it * D.liquid;
        const tcsR = D.tcsS + liquid / (D.tcsLps * D.tcsRho * D.tcsCp);
        const stop = !s.chwp ? 'chw' : !s.cwp ? 'cw' : !s.cells ? 'ct' : null;

        const loadAt = t => {
            const mau = Math.max(0, D.oaKgs * (hs(s.wb) - hs(t + D.coilApp)));
            const base = it + D.fabKw + mau;
            const flow = D.chwLps * clamp(base / (D.chRt * RT), 0.4, 1.1), r = flow / D.chwLps;
            const pumpKw = 9.81 * flow * D.chwH * (0.4 + 0.6 * r * r) / D.pumpEff / 1000;
            return { mau, flow, pumpKw, q: base + pumpKw * 0.93 };   // 馬達損失不進水
        };
        const cwKw = 9.81 * D.cwLps * D.cwH / D.pumpEff / 1000;

        // 給定供水溫與風機轉速，求冷卻水平衡溫度
        const balance = (chws, q, spd) => {
            const mw = D.cwLps / s.cells;
            return bisect(cws => {
                const rej = q + chiller(q, chws, cws).kw;
                return towerOut(cws + rej / (D.cwLps * CP), mw, maN * spd, s.wb, CT_C) - cws;
            }, s.wb, s.wb + 25, 30);
        };
        const at = chws => {
            const L = loadAt(chws), sp = Math.max(D.cwsMin, s.wb + D.ctApp);
            let spd = 1, cws = balance(chws, L.q, 1);
            if (cws < sp) {
                spd = bisect(v => balance(chws, L.q, v) - sp, 0.2, 1, 16);
                cws = spd < 0.205 ? balance(chws, L.q, 0.2) : sp;
            }
            return { L, cws, spd, ch: chiller(L.q, chws, cws) };
        };

        const dew = t => t + D.coilApp;
        const rhOf = t => 100 * pws(dew(t)) / pws(D.roomT);
        if (stop) {
            const L = loadAt(s.chws);
            const chw = stop === 'chw' ? 0 : L.pumpKw, cw = s.cwp ? cwKw : 0;
            return { stop, it, liquid, tcsR, fab: D.fabKw, mau: L.mau, q: L.q, plr: 0, cop: null, chKw: 0, chwKw: chw, cwKw: cw, fanKw: 0,
                fan: 0, plantKw: chw + cw, chws: s.chws, chwr: null, cws: null, cwr: null, chwLpm: s.chwp ? L.flow * 60 : 0, cwLpm: s.cwp ? D.cwLps * 60 : 0,
                kwRt: null, pue: null, rh: null, rise: stop === 'chw' ? null : L.q / (D.loopM3 * 1000 * CP) * 60, tcsLpm: D.tcsLps * 60 };
        }

        // 主機能力不足時，供水溫度會往上飄到平衡為止
        let chws = s.chws, r = at(chws), short = false;
        if (r.ch.plr > 1) {
            short = true;
            chws = bisect(t => at(t).ch.plr - 1, s.chws, s.chws + 10, 14);
            r = at(chws);
        }
        const { L, cws, spd, ch } = r;
        const fanKw = s.cells * D.fanKw * Math.pow(spd, 3);
        const plantKw = ch.kw + L.pumpKw + cwKw + fanKw;
        return {
            stop: null, short, it, liquid, tcsR, fab: D.fabKw, mau: L.mau, q: L.q, plr: ch.plr, cop: ch.cop,
            chKw: ch.kw, chwKw: L.pumpKw, cwKw, fanKw, fan: spd, plantKw, chws, chwr: chws + L.q / (L.flow * CP),
            cws, cwr: cws + (L.q + ch.kw) / (D.cwLps * CP), rej: L.q + ch.kw,
            chwLpm: L.flow * 60, cwLpm: D.cwLps * 60, tcsLpm: D.tcsLps * 60,
            kwRt: plantKw / (L.q / RT), rh: rhOf(chws), dew: dew(chws),
            pue: 1 + D.distLoss + plantKw * (it / L.q) / it, rise: null
        };
    }
    const api = { solve, D, RT, _t: { towerOut, CT_C, hs, pws, chiller, mwN, maN, ctRise } };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TwinPlant = api;
})(typeof window !== 'undefined' ? window : globalThis);
