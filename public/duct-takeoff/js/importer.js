/* Excel 清單判讀（無 DOM 相依，可於 Node 測試）
 * 輸入 sheet = { m: 二維陣列（第 0 列 = Excel 第 1 列）, merges: [{s:{r,c},e:{r,c}}], hidden: Set<列索引> } */
const DuctImport = (() => {
    const D = typeof Duct !== 'undefined' ? Duct : require('./engine.js');
    const FIELDS = ['type', 'size', 'size2', 'w', 'h', 'd', 'w2', 'h2', 'l', 'qty', 'ins', 'gauge', 'ang', 'rr', 'mat', 'note'];
    const DIM = { mm: 1, cm: 10, in: 25.4 }, LEN = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048 };
    const MAX_ROWS = 5000;

    const norm = v => v === null || v === undefined ? '' : String(v).normalize('NFKC').replace(/[ϕΦ∅⌀Ø]/g, 'φ').replace(/ø/g, 'φ').trim();
    const key = v => norm(v).toLowerCase().replace(/[(\[].*?[)\]]/g, '').replace(/[\s_:.]+/g, '');

    /* ---------- 表頭 ---------- */
    const IGNORE = /面積|重量|area|weight|kg|m2|才數|單價|金額|總價|複價|price|cost|風量|cmh|cmm|cfm|airflow|風速|velocity|壓損|壓力|pressure|標高|高程|樓高|elev|法蘭|flange|檢核|check|張數/;
    const SECOND = /小端|出口|終端|末端|變後|小頭|另一端|outlet|end2|2$|2\//;
    const RULES = [
        ['ins', /保溫|insul|被覆/], ['qty', /數量|件數|支數|節數|個數|qty|quantity|pcs|^(件|支|只|組)$/],
        ['gauge', /號數|gauge|^ga$|番手|板厚|厚度|thk|thick/], ['ang', /角度|angle|度數|^deg/], ['rr', /r\/w|r\/d|半徑|radius|^r$/],
        ['type', /類型|種類|型式|形式|管件|品名|名稱|項目|構件|形狀|type|item|description|shape/], ['mat', /材質|材料|material/],
        ['size', /尺寸|規格|斷面|size|dimension|(w|寬|長邊)度?[x*×](h|高|短邊)/], ['w', /^w$|^a$|^w\/d$|寬|長邊|width/], ['h', /^h$|^b$|高|短邊|height|depth/],
        ['d', /直徑|管徑|口徑|diameter|^(d|dia|φ|od)$/], ['l', /長度|總長|管長|length|^(l|長|len)$/],
        ['note', /編號|系統|位置|樓層|區域|^tag|^mark|system|zone|location|floor/]
    ];
    function fieldOf(low, top) {
        const a = key(low), b = key(top), both = b + a;
        if (!both || IGNORE.test(a || b)) return null;
        const hit = t => (RULES.find(r => r[1].test(t)) || [])[0] || null;
        let f = (a && hit(a)) || hit(b);
        if (SECOND.test(a) || (b && SECOND.test(b))) f = { w: 'w2', d: 'w2', h: 'h2', size: 'size2' }[f] || f;
        return f;
    }
    function unitOf(text) {
        const t = norm(text).toLowerCase(), m = t.match(/[(\[/]\s*(mm|cm|m|in|inch|ft|"|吋|英吋|公厘|公分|公尺|米)\s*[)\]]?/) || t.match(/(mm|cm|公厘|公分|公尺|吋|米)$/) || t.match(/(?:^|\s|長度|長|[^\x00-\x7f])(m|in|ft|")$/);
        return m ? canon(m[1]) : null;
    }
    const canon = u => ({ '"': 'in', "''": 'in', inch: 'in', '吋': 'in', '英吋': 'in', '公厘': 'mm', '公分': 'cm', '公尺': 'm', '米': 'm', "'": 'ft', '呎': 'ft' }[u] || u);

    /* 取儲存格；合併儲存格回傳左上角的值 */
    function reader(sheet) {
        const at = new Map();
        (sheet.merges || []).forEach(g => { for (let r = g.s.r; r <= Math.min(g.e.r, g.s.r + MAX_ROWS); r++) for (let c = g.s.c; c <= Math.min(g.e.c, g.s.c + 100); c++) at.set(r * 1000 + c, g.s); });
        return {
            raw: (r, c) => (sheet.m[r] || [])[c],
            fill: (r, c) => { const s = at.get(r * 1000 + c) || { r, c }; return (sheet.m[s.r] || [])[s.c]; }
        };
    }
    function readHead(sheet, R, i, two) {
        const map = {}, texts = {}, width = Math.min(100, Math.max(0, ...[i - 1, i].map(r => (sheet.m[r] || []).length)));
        for (let c = 0; c < width; c++) {
            const low = R.fill(i, c), top = two ? R.fill(i - 1, c) : '', f = fieldOf(low, top);
            if (!f) continue;
            if (map[f] === undefined) { map[f] = c; texts[f] = `${norm(top)} ${norm(low)}`; }
            else if (f === 'gauge' && !/號數|gauge/i.test(texts.gauge) && /號數|gauge/i.test(norm(low))) { map.gauge = c; texts.gauge = norm(low); }
        }
        // 尺寸表頭橫跨數欄（600 | × | 300）
        let span = 1;
        if (map.size !== undefined) while (span < 5 && norm(R.fill(i, map.size + span)) === norm(R.fill(i, map.size)) && !Object.values(map).includes(map.size + span)) span++;
        const n = Object.keys(map).length, dim = ['size', 'w', 'd'].some(f => map[f] !== undefined);
        return { map, texts, span, score: dim || (map.type !== undefined && map.l !== undefined) ? n : 0 };
    }
    /* 找表頭與欄位；row 指定時只看該列（0 起算） */
    function detect(sheet, row) {
        const R = reader(sheet);
        let best = null;
        const from = row === undefined ? 0 : row, to = row === undefined ? Math.min(sheet.m.length, 40) : row + 1;
        for (let i = from; i < to; i++) {
            const cells = (sheet.m[i] || []).map(norm).filter(Boolean);
            if (row === undefined && cells.filter(x => /^[\d.,]+$/.test(x)).length > cells.length / 2) continue;
            const opts = [readHead(sheet, R, i, false)];
            if (i > 0 && new Set((sheet.m[i - 1] || []).map(norm).filter(Boolean)).size > 1) opts.push(readHead(sheet, R, i, true));
            opts.forEach(o => { if (o.score >= 2 && (!best || o.score > best.score)) best = { ...o, head: i }; });
        }
        if (!best) {
            // 沒有表頭：第一欄是管件類型時，依批次貼上的欄位順序
            const first = sheet.m.findIndex(r => r && kindOf(norm(r[0])).k && r.slice(1).some(x => Number.isFinite(num(x).v)));
            best = { head: -1, start: Math.max(0, first), score: 0, span: 1, texts: {}, map: first < 0 || row !== undefined ? {} : { type: 0, w: 1, h: 2, l: 3, qty: 4, ins: 5, w2: 6, h2: 7, ang: 8, rr: 9 } };
            if (row !== undefined) { best.head = row; best.start = row + 1; }
        } else {
            best.start = best.head + 1;
            const u = (sheet.m[best.start] || []).map(norm);            // 表頭下方的單位列
            if (u.some(Boolean) && u.every(x => !x || /^[(\[]?(mm|cm|m|in|kg|m2|ft|公厘|公分|公尺|pcs|支|件|只|°|度|#)[)\]]?$/i.test(x))) {
                Object.keys(best.map).forEach(f => { if (u[best.map[f]]) best.texts[f] += ` (${u[best.map[f]].replace(/[()\[\]]/g, '')})`; });
                best.start++;
            }
        }
        // 「總長」已含數量，不再乘數量
        best.totalLen = /總長|total/i.test(best.texts.l || '');
        if (best.totalLen) delete best.map.qty;
        return { ...best, ...units(sheet, best) };
    }
    /* 單位：表頭寫明 > 由數值大小推測 */
    function units(sheet, h) {
        const dims = [], lens = [], M = h.map, vals = f => M[f] === undefined ? null : f;
        for (let r = h.start; r < sheet.m.length && r < h.start + MAX_ROWS; r++) {
            const row = sheet.m[r] || [], a = [];
            ['w', 'h', 'd'].forEach(f => { if (vals(f)) { const x = num(row[M[f]]); if (x.v > 0 && !x.u) a.push(x.v); } });
            const sz = M.size !== undefined ? row[M.size] : M.w === undefined && M.d === undefined && M.type !== undefined ? row[M.type] : null;
            if (sz !== null) ends(sz).forEach(e => { if (!e.u) a.push(...e.n.slice(0, 2)); });
            if (a.length) dims.push(Math.max(...a));
            if (vals('l')) { const x = num(row[M.l]); if (x.v > 0 && !x.u) lens.push(x.v); }
        }
        const med = a => a.sort((x, y) => x - y)[a.length >> 1];
        const hd = ['w', 'size', 'd', 'h'].map(f => unitOf(h.texts[f] || '')).find(Boolean), hl = unitOf(h.texts.l || '');
        return {
            unit: { d: DIM[hd] ? hd : dims.length && med(dims) < 100 ? 'cm' : 'mm', l: LEN[hl] ? hl : lens.length && med(lens) > 100 ? 'mm' : 'm' },
            guess: { d: !DIM[hd] && dims.length > 0, l: !LEN[hl] && lens.length > 0 }
        };
    }

    /* ---------- 儲存格 ---------- */
    function num(v) {
        if (typeof v === 'number') return { v };
        const m = norm(v).toLowerCase().replace(/(\d),(?=\d{3}(\D|$))/g, '$1').match(/^(-?\d*\.?\d+)\s*(mm|cm|m|in|inch|"|''|吋|公厘|公分|公尺|米|ft|呎)?$/);
        return m ? { v: Number(m[1]), u: m[2] && canon(m[2]) } : { v: NaN };
    }
    const count = v => typeof v === 'number' ? v : Number((norm(v).replace(/,/g, '').match(/^(\d*\.?\d+)\s*(件|支|只|個|組|節|pcs?|sets?|ea)?\.?$/i) || [])[1]);
    /* "600×300→φ450" → [{n:[600,300]},{n:[450],rd}] */
    function ends(v) {
        let t = norm(v).toLowerCase().replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/#\s*\d{2}(?!\d)|\d{2}\s*#/g, ' ').replace(/\d+\s*(°|度|deg)/g, ' ');
        if (typeof v === 'number') return [{ n: [v] }];
        if (!/\d\s*(mm|cm|"|'')?\s*[wh]?\s*[x*×]\s*[wh]?\s*\d|φ|(^|[^a-z])d(ia)?\s*\d|直徑|^[\d.\s]+(mm|cm|"|吋)?$/.test(t)) return [];
        t = t.replace(/[(\[][^)\]]*[)\]]/g, x => /[x*×φ]/.test(x) ? x.replace(/[()\[\]]/g, ' ') : ' ');
        return t.split(/→|=?-*>|\/|~|轉|變為|\bto\b|-/).map(p => {
            const n = (p.match(/\d*\.?\d+/g) || []).map(Number), u = (p.match(/mm|cm|"|''|吋/) || [])[0];
            return { n, rd: n.length === 1 && /φ|(^|[^a-z])d(ia)?\s*\d|直徑/.test(p), u: u && canon(u) };
        }).filter(e => e.n.length);
    }
    const UNSUP = /三通|四通|叉管|y管|t管|\btee\b|cross|風門|閘門|damper|散流|風口|百葉|格柵|diffuser|grille|louver|軟管|軟接|flex|帆布|canvas|消音|silencer|attenuator|風箱|靜壓箱|plenum|s彎|乙字|來回彎|offset|盲板|端蓋|end ?cap|\bvav\b|檢修門|access door|吊架|角鐵|法蘭|螺栓/;
    /* 類型文字 → {k:'elbow'|'red'|'duct'|'sqrd', rd:true|false|undefined} */
    function kindOf(text) {
        const t = norm(text).toLowerCase();
        if (!t) return {};
        if (UNSUP.test(t)) return { un: true };
        if (/方[轉變]圓|圓[轉變]方|天圓地方|方圓|sq(uare)?.?(to|2).?r|sqrd/.test(t)) return { k: 'sqrd' };
        const rd = /圓|螺旋|spiral|round|φ|celbow|cred/.test(t) ? true : /矩|方|角管|rect|square/.test(t) ? false : undefined;
        if (/彎|肘|elbow|bend/.test(t)) return { k: 'elbow', rd };
        if (/大小頭|大小管|漸[縮擴變]|異徑|變徑|縮管|reducer|taper|transition|cred|rred/.test(t)) return { k: 'red', rd };
        if (rd !== undefined || /風管|直管|duct|straight/.test(t)) return { k: 'duct', rd };
        return {};
    }
    function gaugeOf(v, th) {
        const t = norm(v).toLowerCase(), m = t.match(/^#?\s*(\d*\.?\d+)\s*(#|ga|mm|t|號|番)?\.?$/);
        if (!m) return t && !/^[-—無]+$/.test(t) ? null : undefined;
        const x = Number(m[1]);
        if (x >= 10) return D.GAUGES.includes(x) ? x : null;
        const g = D.GAUGES.reduce((a, b) => Math.abs(th[b] - x) < Math.abs(th[a] - x) ? b : a);
        return Math.abs(th[g] - x) <= 0.051 ? g : null;
    }
    const insOf = v => { const t = norm(v).toLowerCase(); return t !== '' && !/^(n|no|否|無|不|x|-|—|0|false|免|不保溫|無保溫)/.test(t); };
    const matOf = v => { const t = norm(v).toLowerCase(); return /316/.test(t) ? 'SUS316' : /sus|304|不銹|不鏽|白鐵|stainless/.test(t) ? 'SUS' : /鍍鋅|galv|sgcc|^gi/.test(t) ? 'G' : null; };

    /* ---------- 逐列判讀 ----------
     * o = {start, map, span, unit}, cfg = 目前設定（板厚、材質）
     * 回傳 {rows:[{n, src, s, bad, notes, g}], skipped, over}；g = Excel 填寫的號數 */
    function parse(sheet, o, cfg) {
        const R = reader(sheet), M = o.map, has = f => M[f] !== undefined && M[f] !== null, rows = [];
        let skipped = 0;
        const rd1 = x => Math.round(x * 10) / 10, rd4 = x => Math.round(x * 1e4) / 1e4;
        const dim = (v, u) => rd1(v * (DIM[u] || (u === 'm' ? 1000 : DIM[o.unit.d]))), len = (v, u) => rd4(v * (u === 'in' ? 0.0254 : LEN[u] || LEN[o.unit.l]));
        const end = Math.min(sheet.m.length, o.start + MAX_ROWS);
        for (let r = o.start; r < end; r++) {
            const cells = (sheet.m[r] || []).map(norm);
            if (!cells.some(Boolean)) continue;
            const v = f => has(f) ? R.raw(r, M[f]) : undefined, vf = f => has(f) ? R.fill(r, M[f]) : undefined;     // 類別類欄位沿用合併儲存格
            if (cells.some(x => /^(總|合|小|共)\s*計|^(sub|grand)?\s*-?total\b|^sum$/i.test(x)) || /^\d{2}#$/.test(cells.find(Boolean))) { skipped++; continue; }

            const typeText = norm(vf('type')), K = kindOf(typeText), notes = [];
            let e1 = [];
            const sizeText = has('size') ? Array.from({ length: o.span || 1 }, (_, i) => norm(R.raw(r, M.size + i))).filter(x => x && !/^[x*×]$/i.test(x)).join('x') : '';
            if (sizeText) e1 = ends(sizeText);
            else if (has('w') && !Number.isFinite(num(v('w')).v)) e1 = ends(v('w'));
            if (!e1.length && !has('size') && !has('w') && !has('d')) e1 = ends(typeText);
            if (has('size2') && e1.length) e1 = [e1[0], ...ends(v('size2'))];
            const N = f => { const x = num(v(f)); return Number.isFinite(x.v) && x.v !== 0 ? dim(x.v, x.u) : NaN; };
            let A = { w: N('w'), h: N('h') }, B = { w: N('w2'), h: N('h2') }, L3 = NaN;
            const dia = N('d');
            const E = e => ({ w: dim(e.n[0], e.u), h: e.n.length > 1 ? dim(e.n[1], e.u) : NaN, rd: e.rd });
            if (e1.length) {
                A = E(e1[0]);
                if (e1[1]) B = E(e1[1]);
                else if (e1[0].n.length === 4) B = { w: dim(e1[0].n[2], e1[0].u), h: dim(e1[0].n[3], e1[0].u) };
                else if (e1[0].n.length === 3) L3 = dim(e1[0].n[2], e1[0].u) / 1000;                                 // W×H×L
            }
            const okA = Number.isFinite(A.w), okB = Number.isFinite(B.w);
            if (!okA && !Number.isFinite(dia) && !Number.isFinite(num(v('l')).v)) { skipped++; continue; }              // 標題、備註、重複表頭
            if (K.un) { rows.push({ n: r + 1, src: typeText, s: null, bad: ['unsup'], notes }); continue; }

            // 類型：文字優先，不足時由尺寸推定
            const isRd = K.rd !== undefined ? K.rd : !!A.rd || (!okA && Number.isFinite(dia)), mix = okB && !!B.rd !== !!A.rd && (A.rd || B.rd) && K.k !== 'elbow';
            let k = K.k;
            if (!k) {
                k = mix ? 'sqrd' : okB ? (!A.rd && Number.isFinite(A.h) && !Number.isFinite(B.h) ? 'sqrd' : 'red') : norm(v('ang')) ? 'elbow' : 'duct';
                notes.push('infer');
            }
            else if (k === 'red' && mix) k = 'sqrd';
            const shape = k === 'sqrd' ? 'sqrd' : k === 'elbow' ? (isRd ? 'celbow' : 'relbow') : k === 'red' ? (isRd ? 'cred' : 'rred') : isRd ? 'round' : 'rect';
            if (shape === 'sqrd' && A.rd && okB) [A, B] = [B, A];                                                      // 圓轉方
            const s = { shape, w: A.w, h: A.h, l: NaN, w2: B.w, h2: B.h, qty: 1, isInsul: insOf(vf('ins')) };
            const extra = [];
            if (D.isRound(shape)) {
                if (Number.isFinite(dia)) { if (shape === 'cred' && okA && !okB && A.w !== dia) { s.w2 = Math.min(A.w, dia); s.w = Math.max(A.w, dia); } else s.w = dia; }
                else if (Number.isFinite(A.h) && A.h !== A.w) extra.push('h');                                          // 圓管卻有不同的寬高
            } else if (shape === 'sqrd' && !okB) s.w2 = dia;
            const l = num(v('l'));
            s.l = Number.isFinite(l.v) && l.v > 0 ? len(l.v, l.u) : L3;
            if (has('qty')) { s.qty = count(v('qty')); }
            if (D.FIELDS[shape].includes('ang')) {
                const a = norm(v('ang')).match(/^(\d*\.?\d+)\s*(°|度|deg)?$/i) || typeText.match(/(\d{2,3})\s*(?:°|度|deg)/i) || typeText.match(/(?:^|\D)(90|60|45|30)(?=\D|$)/), q = num(v('rr'));
                s.ang = a ? Number(a[1]) : 90;
                s.rr = q.v > 0 ? q.v > 10 || q.u ? Math.round(dim(q.v, q.u) / s.w * 1000) / 1000 : q.v : 1.5;              // 半徑可填倍數或尺寸
                if (!a) notes.push('ang90');
                if (!(q.v > 0)) notes.push('rr15');
            }
            D.clean(s);
            const note = norm(vf('note')).slice(0, 40);
            if (note) s.note = note;
            const g = has('gauge') ? gaugeOf(vf('gauge'), cfg.th) : undefined;
            if (g === null) notes.push('gx');
            const mt = has('mat') ? matOf(vf('mat')) : null;
            if (mt && mt !== cfg.mat) notes.push('mat');
            if (sheet.hidden && sheet.hidden.has(r)) notes.push('hid');
            rows.push({ n: r + 1, src: [typeText, sizeText || [v('w'), v('h')].map(norm).filter(Boolean).join('×') || norm(v('d'))].filter(Boolean).join(' '), s, bad: [...new Set([...extra, ...D.check(s)])], notes, g: g || undefined });
        }
        return { rows, skipped, over: Math.max(0, sheet.m.length - end) };
    }

    return { FIELDS, DIM, LEN, MAX_ROWS, detect, parse, kindOf, ends, gaugeOf, unitOf };
})();
if (typeof module !== 'undefined') module.exports = DuctImport;
