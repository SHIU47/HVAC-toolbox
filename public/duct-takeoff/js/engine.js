/* 風管鐵皮備料計算引擎（無 DOM 相依，可於 Node 測試）
 * 尺寸單位 mm、直管長度 m、面積 m²、重量 kg */
const Duct = (() => {
    const GAUGES = [26, 24, 22, 20, 18, 16];                 // 由薄到厚
    const TH_DEFAULT = { 26: 0.5, 24: 0.6, 22: 0.8, 20: 1.0, 18: 1.2, 16: 1.6 };
    const RHO = { G: 7.85, SUS: 7.93, SUS316: 7.98 };        // kg/(m²·mm)
    const ZINC = { Z12: 0.183, Z18: 0.244, Z22: 0.305, Z27: 0.381 };  // JIS G 3302 鍍層質量常數（兩面合計）kg/m²
    const SHEET = { s37: 0.9144 * 2.1336, s48: 1.2192 * 2.4384 };
    const CAI = 0.09290304;                                  // 1 才 = 1 ft²
    const TW_DEFAULT = [300, 750, 1500, 2100];               // 慣用表 26/24/22/20 上限，超過為 18

    const JP = { low: [[450, 26], [750, 24], [1500, 22], [2200, 20], [Infinity, 18]], high: [[450, 22], [1200, 20], [Infinity, 18]] };
    const ROUND = [[300, 26], [700, 24], [900, 22], [1300, 20], [1600, 18]];

    /* 依 SMACNA 2005 編製之公制表（法蘭 T-25a / 35 級）。每列：長邊上限, [補強間距 1800,1500,1200,900,750,600 之最小號數]；0 = 該間距無此構造 */
    const SPACING = [1800, 1500, 1200, 900, 750, 600];
    const SM = {
        low: [[450, [26, 26, 26, 26, 26, 26]], [650, [24, 26, 26, 26, 26, 26]], [750, [22, 24, 26, 26, 26, 26]], [900, [22, 24, 24, 24, 26, 26]],
            [1200, [22, 24, 24, 24, 26, 26]], [1500, [22, 22, 22, 24, 26, 26]], [1800, [16, 16, 18, 22, 24, 26]], [2100, [0, 0, 0, 20, 22, 24]], [2700, [0, 0, 0, 20, 22, 22]]],
        mid: [[400, [24, 24, 24, 26, 26, 26]], [750, [20, 22, 22, 24, 26, 26]], [900, [0, 20, 20, 22, 24, 26]], [1200, [0, 0, 0, 22, 24, 26]],
            [1500, [0, 0, 0, 20, 22, 24]], [2700, [0, 0, 0, 18, 20, 20]]],
        high: [[450, [20, 20, 20, 24, 26, 26]], [750, [18, 20, 20, 24, 26, 26]], [900, [0, 0, 0, 22, 24, 26]], [1300, [0, 0, 0, 20, 22, 24]],
            [1500, [0, 0, 0, 20, 22, 22]], [2100, [0, 0, 0, 18, 20, 20]], [2700, [0, 0, 0, 16, 18, 20]]]
    };
    /* 角鐵法蘭（長邊上限, 規格, 肢長 mm, kg/m） */
    const ANGLE = [[750, 'L25×25×3', 25, 1.12], [1500, 'L30×30×3', 30, 1.36], [2200, 'L40×40×3', 40, 1.83], [Infinity, 'L40×40×5', 40, 2.95]];

    const KINDS = ['rect', 'round', 'relbow', 'rred', 'sqrd', 'celbow', 'cred'];
    const FIELDS = {
        rect: ['w', 'h', 'l'], round: ['w', 'l'], relbow: ['w', 'h', 'ang', 'rr'], rred: ['w', 'h', 'w2', 'h2', 'l'],
        sqrd: ['w', 'h', 'w2', 'l'], celbow: ['w', 'ang', 'rr'], cred: ['w', 'w2', 'l']
    };
    const LIMIT = { w: [50, 6000], h: [50, 6000], w2: [50, 6000], h2: [50, 6000], l: [0.05, 1000], ang: [5, 180], rr: [0.5, 5], qty: [1, 9999] };

    const DEFAULTS = {
        projName: '', pressure: 'low', mat: 'G', coat: 'Z27', basis: 'tw', waste: 1.15, wasteFit: 1.25,
        flange: 'tdc', flangeMm: 50, seamMm: 35, secL: 1200, stockL: 2438, spiral: 14, roundL: 3, hanger: 2, insT: 25, insWaste: 1.1,
        th: { ...TH_DEFAULT }, tw: [...TW_DEFAULT]
    };

    const isRound = k => k === 'round' || k === 'celbow' || k === 'cred';
    const isFit = k => k !== 'rect' && k !== 'round';
    const bump = (g, n) => GAUGES[Math.min(GAUGES.length - 1, GAUGES.indexOf(g) + n)];
    const longSide = s => Math.max(...['w', 'h', 'w2', 'h2'].filter(f => FIELDS[s.shape].includes(f)).map(f => s[f]));
    const unitWeight = (g, c) => c.th[g] * RHO[c.mat] + (c.mat === 'G' ? ZINC[c.coat] : 0);

    /* 圓四分之一斜錐面：頂點 (a,b,0)、底圓 r 於 z = L，面積 = ½∫|(P−V)×P'|dφ（Simpson） */
    function quarterCone(a, b, r, L) {
        const n = 64, f = p => {
            const c = Math.cos(p), s = Math.sin(p), X = r * c - a, Y = r * s - b, tx = -r * s, ty = r * c;
            return 0.5 * Math.hypot(-L * ty, L * tx, X * ty - Y * tx);
        };
        let sum = f(0) + f(Math.PI / 2);
        for (let i = 1; i < n; i++) sum += f(i * Math.PI / 2 / n) * (i % 2 ? 4 : 2);
        return sum * Math.PI / 2 / n / 3;
    }

    /* 單件幾何：展開淨面積、兩端周長、中心線長。t = 外加厚度 mm（保溫外周用） */
    function geom(s, t = 0) {
        const w = (s.w + 2 * t) / 1000, h = ((s.h || 0) + 2 * t) / 1000, w2 = ((s.w2 || 0) + 2 * t) / 1000, h2 = ((s.h2 || 0) + 2 * t) / 1000;
        const L = s.l, th = (s.ang || 0) * Math.PI / 180, R = (s.rr || 0) * s.w / 1000;
        switch (s.shape) {
            case 'rect': return { net: 2 * (w + h) * L, p1: 2 * (w + h), p2: 2 * (w + h), len: L };
            case 'round': return { net: Math.PI * w * L, p1: Math.PI * w, p2: Math.PI * w, len: L };
            case 'relbow': return { net: 2 * (w + h) * R * th, p1: 2 * (w + h), p2: 2 * (w + h), len: R * th };
            case 'celbow': return { net: Math.PI * w * R * th, p1: Math.PI * w, p2: Math.PI * w, len: R * th };
            case 'rred': return { net: (w + w2) * Math.hypot(L, (h - h2) / 2) + (h + h2) * Math.hypot(L, (w - w2) / 2), p1: 2 * (w + h), p2: 2 * (w2 + h2), len: L };
            case 'cred': return { net: Math.PI * (w + w2) / 2 * Math.hypot(L, (w - w2) / 2), p1: Math.PI * w, p2: Math.PI * w2, len: L };
            case 'sqrd': {
                const r = w2 / 2;
                return { net: w * Math.hypot(L, h / 2 - r) + h * Math.hypot(L, w / 2 - r) + 4 * quarterCone(w / 2, h / 2, r, L), p1: 2 * (w + h), p2: Math.PI * w2, len: L };
            }
        }
    }

    /* SMACNA：某長邊、壓力、節長下的最小號數 {un: 無中間補強, mid: 節中央加一道補強}；超出表列回傳 null */
    function smacna(D, pressure, spacing) {
        const row = SM[pressure].find(r => D <= r[0]);
        if (!row) return null;
        const col = L => { for (let i = SPACING.length - 1; i >= 0; i--) if (L <= SPACING[i]) return row[1][i]; return 0; };
        return { un: col(spacing), mid: col(spacing / 2) };
    }

    function autoGauge(s, c) {
        const D = longSide(s), hit = t => (t.find(r => D <= r[0]) || [0, 18])[1];
        if (isRound(s.shape)) {
            const g = hit(ROUND);
            return s.shape !== 'round' && c.pressure !== 'low' ? bump(g, 2) : g;   // 15810 §2.3.8
        }
        if (c.basis === 'jp') return hit(JP[c.pressure === 'low' ? 'low' : 'high']);
        if (c.basis === 'sm') {
            const q = smacna(D, c.pressure, spacingOf(s, c));
            return q ? q.un || q.mid : 16;
        }
        const i = c.tw.findIndex(v => D <= v);
        return bump(GAUGES[i < 0 ? 4 : i], { low: 0, mid: 1, high: 2 }[c.pressure]);
    }
    const spacingOf = (s, c) => Math.min(c.secL, geom(s).len * 1000);

    function calc(s, c) {
        const g = geom(s), fit = isFit(s.shape), rd = isRound(s.shape), D = longSide(s);
        const gauge = s.g ? +s.g : autoGauge(s, c), ku = unitWeight(gauge, c);
        const sec = s.shape === 'rect' ? Math.ceil(g.len * 1000 / c.secL - 1e-9) : 1;

        // 折縫 / 咬縫餘量（m²）
        const a = c.seamMm / 1000;
        let seams = 0, seam = 0;
        if (s.shape === 'rect') {
            const st = c.stockL / 1000;
            seams = g.p1 + a <= st ? 1 : g.p1 / 2 + a <= st ? 2 : 4;
            seam = seams * g.len * a;
        } else if (s.shape === 'relbow' || s.shape === 'rred') seam = (seams = 4) * g.len * a;
        else if (s.shape === 'sqrd') seam = (seams = 2) * g.len * a;
        else if (s.shape === 'cred') seam = (seams = 1) * g.len * a;
        else if (s.shape === 'round') seam = g.net * c.spiral / 100;
        else { seams = Math.max(1, Math.round(s.ang / 22.5)); seam = seams * g.p1 * a; }         // 蝦節環向縫
        // 法蘭折邊：矩形端每端 flangeMm
        const e = c.flange === 'none' ? 0 : c.flangeMm / 1000;
        const ends = rd ? 0 : s.shape === 'sqrd' ? g.p1 : sec * (g.p1 + g.p2);                   // 矩形端周長合計
        const cut = g.net + seam + ends * e;

        // 角鐵法蘭
        let angle = null;
        if (c.flange === 'angle' && ends) {
            const r = ANGLE.find(x => D <= x[0]), rings = s.shape === 'sqrd' ? 1 : sec * 2;
            const m = ends + rings * 4 * r[2] / 1000;
            angle = { spec: r[1], m: m * s.qty, kg: m * r[3] * s.qty };
        }
        const warn = [], au = s.g ? autoGauge(s, c) : gauge;
        if (gauge > au && (rd || c.basis !== 'sm')) warn.push({ k: 'low', lv: 2, v: au });      // 指定號數比所選依據薄（SMACNA 由下方補強檢核判定）
        // 補強檢核
        let reinf = 0;
        if (!rd) {
            const q = smacna(D, c.pressure, spacingOf(s, c)), ok = x => x && gauge <= x;
            if (!q) warn.push({ k: 'over', lv: 2 });
            else if (!ok(q.un)) {
                if (ok(q.mid)) { reinf = sec * s.qty; warn.push({ k: 'reinf', lv: 1 }); }
                else warn.push({ k: 'thin', lv: 2, v: q.mid || 0 });
            }
        } else if (D > 1600) warn.push({ k: 'overR', lv: 2 });
        if (s.shape === 'relbow' && s.rr < 1.5) warn.push({ k: 'vane', lv: 1 });
        if (s.shape === 'rred' || s.shape === 'cred' || s.shape === 'sqrd') {
            const dw = Math.abs(s.w - s.w2), dh = s.shape === 'rred' ? Math.abs(s.h - s.h2) : s.shape === 'sqrd' ? Math.abs(s.h - s.w2) : 0;
            const an = Math.atan(Math.max(dw, dh) / 2000 / s.l) * 180 / Math.PI;
            if (an > 15.05) warn.push({ k: 'taper', lv: an > 30.05 ? 2 : 1, v: an });
        }

        const wf = fit ? c.wasteFit : c.waste, q = s.qty;
        return {
            gauge, ku, sec: sec * q, seams, warn, reinf, angle, D,
            net: g.net * q, cut: cut * q, gross: cut * wf * q, kgGross: cut * wf * ku * q, kgNet: cut * ku * q + (angle ? angle.kg : 0),
            insul: s.isInsul ? geom(s, c.insT).net * q : 0,
            rings: rd ? 0 : (s.shape === 'sqrd' ? 1 : sec * 2) * q, gasket: ends / 2 * q,
            bolts: rd || c.flange === 'none' ? 0 : c.flange === 'tdc' ? 4 * (s.shape === 'sqrd' ? 0.5 : sec) * q : (s.shape === 'sqrd' ? Math.ceil(g.p1 * 10) / 2 : sec * (Math.ceil(g.p1 * 10) + Math.ceil(g.p2 * 10)) / 2) * q,
            hangers: (fit ? 1 : Math.ceil(g.len / c.hanger - 1e-9)) * q,
            coupling: s.shape === 'round' ? Math.ceil(g.len / c.roundL - 1e-9) * q : 0
        };
    }

    function total(segs, c) {
        const rows = segs.map(s => calc(s, c)), sum = f => rows.reduce((t, r) => t + f(r), 0);
        const bom = GAUGES.map(g => {
            const r = rows.filter(x => x.gauge === g), S = f => r.reduce((t, x) => t + f(x), 0), gross = S(x => x.gross);
            return { g, n: r.length, cut: S(x => x.cut), gross, kg: S(x => x.kgGross), s37: gross / SHEET.s37, s48: gross / SHEET.s48 };
        }).filter(b => b.n);
        const ang = {};
        rows.forEach(r => { if (r.angle) { const o = ang[r.angle.spec] = ang[r.angle.spec] || { m: 0, kg: 0 }; o.m += r.angle.m; o.kg += r.angle.kg; } });
        return {
            rows, bom, angles: Object.entries(ang).map(([spec, o]) => ({ spec, ...o })),
            pcs: segs.reduce((t, s) => t + s.qty, 0), net: sum(r => r.net), cut: sum(r => r.cut), gross: sum(r => r.gross), kgGross: sum(r => r.kgGross), kgNet: sum(r => r.kgNet),
            insul: sum(r => r.insul), insulGross: sum(r => r.insul) * c.insWaste, insPcs: segs.reduce((t, s) => t + (s.isInsul ? s.qty : 0), 0),
            s37: bom.reduce((t, b) => t + ceil(b.s37), 0), s48: bom.reduce((t, b) => t + ceil(b.s48), 0),
            reinf: sum(r => r.reinf), gasket: sum(r => r.gasket), rings: sum(r => r.rings), bolts: Math.ceil(sum(r => r.bolts)), hangers: sum(r => r.hangers), coupling: sum(r => r.coupling),
            sections: sum(r => r.sec)
        };
    }
    const ceil = x => Math.ceil(x - 1e-9);

    /* 檢查一筆管段，回傳錯誤欄位陣列 */
    function check(s) {
        const bad = FIELDS[s.shape].filter(f => !(Number.isFinite(s[f]) && s[f] >= LIMIT[f][0] && s[f] <= LIMIT[f][1]));
        if (!(Number.isInteger(s.qty) && s.qty >= 1 && s.qty <= LIMIT.qty[1])) bad.push('qty');
        return bad;
    }

    const ALIAS = [
        ['sqrd', /^(sqrd|sq2rd|方轉圓|天圓地方|方圓)/i], ['celbow', /^(celbow|round ?elbow|圓(管)?彎)/i], ['cred', /^(cred|round ?reducer|圓(管)?(大小頭|漸|異))/i],
        ['relbow', /^(relbow|rect ?elbow|elbow|(矩形|方)?(管)?彎)/i], ['rred', /^(rred|rect ?reducer|reducer|(矩形|方)?(管)?(大小頭|漸|異))/i],
        ['round', /^(round|圓|spiral|螺旋|ø|φ)/i], ['rect', /^(rect|矩|方|直管)/i]
    ];
    /* 批次貼上：類型,W,H,L,數量,保溫[,W2,H2,角度,R/W]。回傳 {ok, bad:[{n,line,f}]} */
    function parseBatch(text) {
        const ok = [], bad = [];
        text.split(/\r?\n/).forEach((line, i) => {
            if (!line.trim()) return;
            const c = line.split(/[\t,，]/).map(x => x.trim().replace(/^"|"$/g, ''));
            const num = j => c[j] === undefined || c[j] === '' ? NaN : Number(c[j]);
            if (!c.slice(1).some(x => x !== '' && Number.isFinite(Number(x)))) { if (ok.length || bad.length) bad.push({ n: i + 1, line, f: ['type'] }); return; }   // 表頭列
            const k = (ALIAS.find(a => a[1].test(c[0])) || [])[0];
            if (!k) { bad.push({ n: i + 1, line, f: ['type'] }); return; }
            const s = { shape: k, w: num(1), h: num(2), l: num(3), qty: c[4] ? num(4) : 1, isInsul: /^(y|yes|是|true|1|v|✓)/i.test(c[5] || '') };
            if (FIELDS[k].includes('w2')) s.w2 = num(6);
            if (FIELDS[k].includes('h2')) s.h2 = num(7);
            if (FIELDS[k].includes('ang')) { s.ang = c[8] ? num(8) : 90; s.rr = c[9] ? num(9) : 1.5; }
            clean(s);
            const f = check(s);
            f.length ? bad.push({ n: i + 1, line, f }) : ok.push(s);
        });
        return { ok, bad };
    }
    /* 去掉該類型用不到的欄位（NaN 不寫進存檔） */
    function clean(s) { ['w', 'h', 'l', 'w2', 'h2', 'ang', 'rr'].forEach(f => { if (!FIELDS[s.shape].includes(f)) delete s[f]; }); return s; }

    /* 讀取存檔（含 V4.0 舊格式），不合理的值退回預設 */
    function migrate(d) {
        const c = JSON.parse(JSON.stringify(DEFAULTS)), out = { cfg: c, segments: [], dropped: 0 };
        if (!d || typeof d !== 'object') return out;
        const pick = (k, set) => { if (set.includes(d[k])) c[k] = d[k]; };
        c.projName = String(d.projName || '');
        pick('pressure', ['low', 'mid', 'high']); pick('mat', Object.keys(RHO)); pick('coat', Object.keys(ZINC)); pick('basis', ['tw', 'jp', 'sm']);
        if (typeof d.flange === 'boolean') c.flange = d.flange ? 'tdc' : 'none'; else pick('flange', ['tdc', 'angle', 'none']);
        Object.keys(CFG_LIMIT).forEach(k => { const v = Number(d[k]); if (d[k] != null && d[k] !== '' && v >= CFG_LIMIT[k][0] && v <= CFG_LIMIT[k][1]) c[k] = v; });
        if (d.th) GAUGES.forEach(g => { const v = Number(d.th[g]); if (v >= 0.2 && v <= 5) c.th[g] = v; });
        if (Array.isArray(d.tw) && d.tw.length === 4 && d.tw.every((v, i) => v > 0 && (!i || v > d.tw[i - 1]))) c.tw = d.tw.map(Number);
        (Array.isArray(d.segments) ? d.segments : []).forEach(o => {
            const s = { shape: KINDS.includes(o.shape) ? o.shape : 'rect', qty: Number(o.qty), isInsul: !!o.isInsul };
            FIELDS[s.shape].forEach(f => { s[f] = Number(o[f]); });
            if (GAUGES.includes(+o.g)) s.g = +o.g;
            if (o.note) s.note = String(o.note).slice(0, 40);
            check(s).length ? out.dropped++ : out.segments.push(s);
        });
        return out;
    }
    const CFG_LIMIT = { waste: [1, 2], wasteFit: [1, 3], flangeMm: [0, 150], seamMm: [0, 100], secL: [300, 1800], stockL: [1000, 6000], spiral: [0, 40], roundL: [0.5, 12], hanger: [0.5, 6], insT: [0, 200], insWaste: [1, 2] };

    return { GAUGES, TH_DEFAULT, TW_DEFAULT, RHO, ZINC, SHEET, CAI, ROUND, KINDS, FIELDS, LIMIT, CFG_LIMIT, DEFAULTS, isRound, isFit, geom, smacna, autoGauge, unitWeight, calc, total, check, clean, parseBatch, migrate, ceil };
})();
if (typeof module !== 'undefined') module.exports = Duct;
