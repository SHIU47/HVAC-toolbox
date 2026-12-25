/* 製程排氣管網計算引擎（無 DOM 相依，可於 Node 測試）
 * 管段以「接至」形成樹狀管網，根部接風機。風量 CMH、尺寸 mm、長度 m、壓力 Pa
 * 以全壓法計算：風機靜壓 = 最不利路徑損失 × 餘裕，風機全壓再加出口動壓 */
const Exhaust = (() => {
    const SYS = {
        AEX: { mat: 'PP', rough: 0.0015, vMin: 8, vMax: 15 }, SOX: { mat: 'SUS304', rough: 0.045, vMin: 6, vMax: 12 },
        SEX: { mat: 'FRP', rough: 0.005, vMin: 8, vMax: 12 }, GEX: { mat: 'Galv.', rough: 0.15, vMin: 5, vMax: 10 }
    };
    /* 配件局部損失係數，以所在管段的實際動壓計 */
    const FIT = {
        hood_plain: 0.93, hood_flange: 0.49, hood_bell: 0.04, elbow90: 0.25, elbow45: 0.15, br30: 0.18, br45: 0.28, tee_br: 1.2, tee_st: 0.1,
        red: 0.1, flex: 0.1, blast: 0.2, vcd: 0.5, pneu: 0.5, check: 2.5
    };
    const EQUIP = {
        AEX: [['aex_wet_scrubber', 350], ['aex_venturi', 800], ['aex_filter', 100], ['aex_hepa', 250]],
        SOX: [['sox_rto', 800], ['sox_to', 600], ['sox_carbon', 500], ['sox_zeolite', 400], ['sox_condenser', 200]],
        SEX: [['sex_scrubber', 400], ['sex_packed_tower', 350], ['sex_baghouse', 300]],
        GEX: [['gex_silencer', 150], ['gex_damper', 50], ['gex_heater', 100]],
        COMMON: [['common_flex', 20], ['common_vcd', 50], ['common_stack', 30]]
    };
    const SIZES = [100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000];
    const MOTOR = [0.75, 1.5, 2.2, 3.7, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315];
    const LIMIT = {
        T: [-20, 400], alt: [0, 4000], rough: [0, 5], vMin: [1, 30], vMax: [2, 40], vT: [1, 40], sf: [0, 100], vOut: [0, 40], eta: [10, 95],
        q: [0, 1000000], D: [50, 5000], W: [50, 6000], H: [50, 6000], L: [0, 2000], kx: [0, 100], ps: [0, 5000], pd: [0, 10000]
    };
    const DEFAULTS = { name: '', sys: 'AEX', T: 20, alt: 0, basis: 'act', rough: 0.0015, vMin: 8, vMax: 15, vT: 11.5, sf: 10, vOut: 15, eta: 65, segs: [], equip: [{ id: 'aex_wet_scrubber', pd: 350 }] };

    const RHO_STD = 1.204;                                                            // 20 °C、1 atm
    function air(T, alt) {
        const TK = T + 273.15, P = 101325 * Math.pow(1 - 2.25577e-5 * alt, 5.2559);
        return { rho: P / (287.055 * TK), mu: 1.716e-5 * Math.pow(TK / 273.15, 1.5) * (273.15 + 110.4) / (TK + 110.4), P };
    }
    /* Darcy 摩擦因子：層流 64/Re、過渡區線性內插、紊流 Haaland */
    function friction(Re, eD) {
        if (Re <= 0) return 0;
        if (Re < 2300) return 64 / Re;
        const turb = r => Math.pow(-1.8 * Math.log10(Math.pow(eD / 3.7, 1.11) + 6.9 / r), -2);
        if (Re < 4000) { const a = 64 / 2300; return a + (Re - 2300) / 1700 * (turb(4000) - a); }
        return turb(Re);
    }
    const huebscher = (w, h) => 1.3 * Math.pow(w * h, 0.625) / Math.pow(w + h, 0.25);
    const area = s => s.shape === 'rect' ? s.W * s.H / 1e6 : Math.PI * s.D * s.D / 4e6;

    /* 依目標流速選標準尺寸：上下兩級取流速比最接近者 */
    function pick(target, list, areaOf) {
        const up = list.findIndex(d => areaOf(d) >= target);
        if (up <= 0) return up < 0 ? list[list.length - 1] : list[0];
        return areaOf(list[up]) / target <= target / areaOf(list[up - 1]) ? list[up] : list[up - 1];
    }
    function autoSize(s, Q, vT) {
        const A = Q / 3600 / vT;
        if (s.shape === 'rect') { const w = A * 1e6 / s.H, L = [Math.floor(w / 50) * 50, Math.ceil(w / 50) * 50].map(x => Math.min(6000, Math.max(100, x))); return { W: pick(A, L, x => x * s.H / 1e6) }; }
        const list = [...SIZES];
        for (let d = 1100; d <= 5000; d += 100) list.push(d);
        return { D: pick(A, list, d => Math.PI * d * d / 4e6) };
    }
    const kOf = s => Object.entries(s.items || {}).reduce((t, [k, n]) => t + (FIT[k] || 0) * n, 0) + (s.kx || 0);

    /* 某管段的所有上游（含自己），供「接至」選單排除循環 */
    function upstream(segs, id) {
        const out = new Set([id]);
        for (let grew = true; grew;) { grew = false; segs.forEach(s => { if (out.has(s.to) && !out.has(s.id)) { out.add(s.id); grew = true; } }); }
        return out;
    }

    function calc(p) {
        const A = air(p.T, p.alt), qf = p.basis === 'std' ? RHO_STD / A.rho : 1, kids = new Map(), by = new Map(p.segs.map(s => [s.id, s])), R = new Map();
        p.segs.forEach(s => { const k = by.has(s.to) ? s.to : null; kids.set(k, [...(kids.get(k) || []), s]); });
        const solve = s => {
            const ch = kids.get(s.id) || [], cr = ch.map(solve), own = s.q * qf, Q = own + cr.reduce((t, r) => t + r.Q, 0);
            const g = { ...s, ...(s.auto && Q > 0 ? autoSize(s, Q, p.vT) : {}) };
            const a = area(g), V = Q / 3600 / a, Pd = A.rho * V * V / 2, De = g.shape === 'rect' ? huebscher(g.W, g.H) : g.D;
            // 矩形摩擦：同風量通過等效圓管（Huebscher 定義）；配件損失用實際流速
            const Ve = Q / 3600 / (Math.PI * De * De / 4e6), Re = A.rho * Ve * De / 1000 / A.mu, f = friction(Re, p.rough / De);
            const dpm = f / (De / 1000) * A.rho * Ve * Ve / 2, fric = dpm * s.L, K = kOf(s), fit = K * Pd;
            const base0 = Math.max(0, (s.ps || 0) - Pd);                              // 端點靜壓需求換算為全壓損失
            const low = cr.length ? Math.max(...cr.map(r => r.up)) : 0, ends = !cr.length || s.q > 0 ? base0 : 0, start = Math.max(low, ends);
            const r = { id: s.id, seg: g, leaf: !cr.length, own, Q, V, Pd, De, Re, f, dpm, fric, K, fit, dP: fric + fit, start, up: start + fric + fit, endLoss: ends, from: cr.length && low >= ends ? cr.find(x => x.up === low).id : null, kids: ch.map(c => c.id), warn: [] };
            level(cr);
            if (Q <= 0) r.warn.push({ k: 'noQ', lv: 2 });
            else {
                if (V < p.vMin) r.warn.push({ k: 'slow', lv: 1 }); else if (V > p.vMax) r.warn.push({ k: 'fast', lv: 2 });
                if (Re < 4000) r.warn.push({ k: 'trans', lv: 1 });
            }
            const ar = g.shape === 'rect' ? Math.max(g.W / g.H, g.H / g.W) : 1;
            if (ar > 4.0001) r.warn.push({ k: 'ar', lv: 1, v: ar });
            R.set(s.id, r);
            return r;
        };
        /* 同一匯流點各支路須等壓，損失較小者以風門補足 */
        const level = rs => { if (rs.length < 2) return; const m = Math.max(...rs.map(r => r.up)); rs.forEach(r => { r.gap = m - r.up; r.gapPct = m > 0 ? r.gap / m : 0; r.bal = r.gapPct <= 0.05 ? 'ok' : r.gapPct <= 0.2 ? 'damp' : 'big'; r.gapK = r.Pd > 0 ? r.gap / r.Pd : 0; }); };
        const roots = (kids.get(null) || []).map(solve);
        level(roots);
        const crit = [];
        if (roots.length) for (let r = roots.reduce((a, b) => b.up > a.up ? b : a); r; r = r.from !== null ? R.get(r.from) : null) { r.crit = true; crit.unshift(r); }
        const rows = p.segs.map(s => R.get(s.id)), sum = f => crit.reduce((t, r) => t + f(r), 0);
        const equip = p.equip.reduce((t, e) => t + e.pd, 0), end = crit.length ? crit[0].endLoss : 0, fric = sum(r => r.fric), fit = sum(r => r.fit), raw = end + fric + fit + equip;
        const margin = raw * p.sf / 100, FSP = raw + margin, pOut = A.rho * p.vOut * p.vOut / 2, FTP = FSP + pOut, Q = roots.reduce((t, r) => t + r.Q, 0);
        const shaft = Q / 3600 * FTP / 1000 / (p.eta / 100), need = shaft * 1.15;
        return { air: A, qf, rows, by: R, roots, crit, equip, end, fric, fit, raw, margin, FSP, FTP, pOut, Q, shaft, motor: shaft > 0 ? MOTOR.find(m => m >= need) || Math.ceil(need / 5) * 5 : 0 };
    }

    /* ---------- 存檔 ---------- */
    const okNum = (v, k) => v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= LIMIT[k][0] && Number(v) <= LIMIT[k][1];
    function load(d) {
        const p = JSON.parse(JSON.stringify(DEFAULTS));
        if (!d || typeof d !== 'object') return { p, dropped: 0 };
        if (SYS[d.sys]) { p.sys = d.sys; const S = SYS[p.sys]; Object.assign(p, { rough: S.rough, vMin: S.vMin, vMax: S.vMax, vT: (S.vMin + S.vMax) / 2 }); }
        p.name = String(d.name || '').slice(0, 80);
        if (['act', 'std'].includes(d.basis)) p.basis = d.basis;
        ['T', 'alt', 'rough', 'vMin', 'vMax', 'vT', 'sf', 'vOut', 'eta'].forEach(k => { if (okNum(d[k], k)) p[k] = Number(d[k]); });
        if (Array.isArray(d.equip)) p.equip = d.equip.filter(e => e && okNum(e.pd, 'pd')).map(e => ({ id: e.id ? String(e.id) : undefined, name: e.name ? String(e.name).slice(0, 60) : undefined, pd: Number(e.pd) }));
        let dropped = 0;
        const seen = new Set();
        (Array.isArray(d.segs) ? d.segs : []).forEach(o => {
            const s = { id: Number(o && o.id), name: String((o && o.name) || '').slice(0, 40), to: o && o.to != null ? Number(o.to) : null, shape: o && o.shape === 'rect' ? 'rect' : 'round', auto: !!(o && o.auto), items: {} };
            const bad = !o || !Number.isInteger(s.id) || seen.has(s.id) || !okNum(o.q, 'q') || !okNum(o.L, 'L') || (s.shape === 'rect' ? !okNum(o.W, 'W') || !okNum(o.H, 'H') : !okNum(o.D, 'D'));
            if (bad) { dropped++; return; }
            seen.add(s.id);
            s.q = Number(o.q); s.L = Number(o.L); s.D = okNum(o.D, 'D') ? Number(o.D) : 400; s.W = okNum(o.W, 'W') ? Number(o.W) : 500; s.H = okNum(o.H, 'H') ? Number(o.H) : 400;
            s.kx = okNum(o.kx, 'kx') ? Number(o.kx) : 0; s.ps = okNum(o.ps, 'ps') ? Number(o.ps) : 0;
            Object.keys(FIT).forEach(k => { const n = Number(o.items && o.items[k]); if (Number.isInteger(n) && n > 0 && n <= 99) s.items[k] = n; });
            p.segs.push(s);
        });
        p.segs.forEach(s => { if (!seen.has(s.to) || upstream(p.segs, s.id).has(s.to)) s.to = null; });       // 斷鏈或循環改接風機
        return { p, dropped };
    }
    /* V4.0：各管段為獨立風量、全部串聯相加。依風量由小到大串接，差額列為該段進風，風量與串聯總損失不變 */
    function fromV4(d) {
        const S = SYS[d.currentSys] ? d.currentSys : 'AEX', src = (d.segments || []).map((s, i) => ({ s, id: i + 1 })), ord = [...src].sort((a, b) => a.s.Q - b.s.Q);
        const segs = src.map(({ s, id }) => {
            const i = ord.findIndex(o => o.id === id), items = {}; let k = 0;
            Object.entries(s.items || {}).forEach(([f, n]) => { if (FIT[f] && n > 0) { items[f] = Math.round(n); k += FIT[f] * Math.round(n); } });
            const rest = Math.round(((Number(s.K) || 0) - k) * 1000) / 1000;
            return { id, name: s.name, to: i < ord.length - 1 ? ord[i + 1].id : null, q: Math.max(0, i ? s.Q - ord[i - 1].s.Q : s.Q), shape: s.shape === 'rect' ? 'rect' : 'round', D: Math.round(s.D), W: s.W || 500, H: s.H || 400, L: s.L, items: rest < 0 ? {} : items, kx: rest < 0 ? Number(s.K) || 0 : rest };
        });
        const eq = [...(d.selectedEquipment || []).filter(e => e.type !== 'custom').map(e => ({ id: e.id, pd: e.pd })), ...(d.selectedEquipment || []).filter(e => e.type === 'custom').map(e => ({ name: e.name, pd: e.pd }))];
        return { sys: S, T: d.temp, rough: d.rough, sf: d.sfChecked === false ? 0 : 10, segs, equip: eq };
    }

    return { SYS, FIT, EQUIP, LIMIT, DEFAULTS, RHO_STD, air, friction, huebscher, area, autoSize, kOf, upstream, calc, load, fromV4 };
})();
if (typeof module !== 'undefined') module.exports = Exhaust;
