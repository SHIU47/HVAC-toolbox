(() => {
    const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh', T = I18N[lang], KEY = 'ductEstimatorData';
    const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const nf = (v, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 私密模式 */ } } };

    let saved = null;
    try { saved = JSON.parse(store.get(KEY)); } catch { /* 存檔損壞時用預設 */ }
    const init = Duct.migrate(saved), cfg = init.cfg;
    let segs = init.segments, uid = 1, lastTotal;
    segs.forEach(s => { s.id = uid++; });
    // 新增區的輸入（各類型共用）
    const draft = { shape: 'rect', w: 600, h: 300, l: 2.4, w2: 400, h2: 300, ang: 90, rr: 1.5, qty: 1, isInsul: false };
    const bad = new Set();

    // ---------- 元件 ----------
    const arrow = d => `<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const spin = k => `<div class="spin"><button type="button" tabindex="-1" data-spin="${k}" data-dir="1" aria-label="+">${arrow('M1 7 5 3l4 4')}</button><button type="button" tabindex="-1" data-spin="${k}" data-dir="-1" aria-label="−">${arrow('M1 3l4 4 4-4')}</button></div>`;
    const num = (k, label, unit, v) => `<div class="field"><label for="f-${k}">${label}</label><div class="iw"><input id="f-${k}" data-k="${k}" type="number" step="any" inputmode="decimal" value="${v}">${unit ? `<span class="u">${unit}</span>` : ''}${spin(k)}</div></div>`;
    const seg = (k, opts, cur, label) => `<div class="field"><span class="lbl">${label}</span><div class="seg" data-seg="${k}" role="group" aria-label="${label}">${Object.entries(opts).map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div></div>`;
    const sel = (k, opts, cur, label) => `<div class="field"><label for="f-${k}">${label}</label><div class="iw"><select id="f-${k}" data-sel="${k}">${Object.entries(opts).map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>`;
    const icon = d => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const IC = { xls: icon('<path d="M14 3H6v18h12V7zM14 3v4h4M9 12l6 6M15 12l-6 6"/>'), del: icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), copy: icon('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V4h12"/>'), grip: icon('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>') };

    const UNIT = { w: 'mm', h: 'mm', w2: 'mm', h2: 'mm', l: 'm', ang: '°', rr: '', qty: '' };
    const label = (f, k) => Duct.isRound(k) && f === 'w' ? T.f.d : (k === 'cred' || k === 'sqrd') && f === 'w2' ? T.f.d2 : k === 'celbow' && f === 'rr' ? T.f.rd : T.f[f];
    const STEP = { w: 50, h: 50, w2: 50, h2: 50, l: 0.1, ang: 15, rr: 0.25, qty: 1, waste: 0.01, wasteFit: 0.01, insWaste: 0.01, flangeMm: 5, seamMm: 5, secL: 50, stockL: 50, spiral: 1, roundL: 0.5, hanger: 0.1, insT: 5, th: 0.1, tw: 50 };

    // ---------- 左側面板 ----------
    function panel() {
        $('panel').innerHTML = `
        <section class="card panel-sec">
            <div class="sec-h">${T.secAdd}</div>
            ${sel('shape', T.kinds, draft.shape, T.kind)}
            <div id="pv" class="pv-wrap"></div>
            <div id="dims" class="f2"></div>
            <div class="chips" id="chips"></div>
            <div class="f2 end">${num('d.qty', T.f.qty, T.pcs, draft.qty)}<label class="chk"><input type="checkbox" id="dIns"${draft.isInsul ? ' checked' : ''}><span>${T.insul}</span></label></div>
            <div class="row"><button class="btn primary grow" id="btnAdd" type="button">${T.add}</button><button class="btn" id="btnBatch" type="button">${T.batch}</button></div>
        </section>
        <section class="card panel-sec">
            <div class="sec-h">${T.secSys}</div>
            <div class="field"><label for="projName">${T.proj}</label><div class="iw"><input id="projName" class="txt" type="text" maxlength="80" placeholder="${T.projPh}" value="${esc(cfg.projName)}"></div></div>
            ${seg('pressure', T.pr, cfg.pressure, T.pressure)}<p class="hint" id="prU"></p>
            ${seg('basis', T.bases, cfg.basis, T.basis)}<p class="hint" id="basisHint"></p>
            <div class="f2">${sel('mat', T.mats, cfg.mat, T.mat)}<div id="coatBox">${sel('coat', Object.fromEntries(Object.keys(Duct.ZINC).map(k => [k, k])), cfg.coat, T.coat)}</div></div>
        </section>
        <details class="card" id="detMat"><summary>${T.secMat}</summary><div class="panel-sec">
            ${seg('flange', T.fl, cfg.flange, T.flange)}
            <div class="f2">${[['waste', '×'], ['wasteFit', '×'], ['flangeMm', 'mm'], ['seamMm', 'mm'], ['secL', 'mm'], ['stockL', 'mm'], ['spiral', '%'], ['roundL', 'm'], ['insT', 'mm'], ['insWaste', '×'], ['hanger', 'm']].map(([k, u]) => num(`c.${k}`, T[k], u, cfg[k])).join('')}</div>
        </div></details>
        <details class="card" id="detG"><summary>${T.secG}</summary><div class="panel-sec">
            <table class="gt"><thead><tr><th>${T.gNo}</th><th>${T.gT}</th><th>${T.gTw}</th><th>${T.gKg}</th></tr></thead><tbody>${Duct.GAUGES.map((g, i) => `<tr><td>${g}#</td>
                <td><div class="iw"><input data-k="th.${g}" id="f-th.${g}" aria-label="${g}# ${T.gT}" type="number" step="any" inputmode="decimal" value="${cfg.th[g]}">${spin(`th.${g}`)}</div></td>
                <td>${i < 4 ? `<div class="iw"><input data-k="tw.${i}" id="f-tw.${i}" aria-label="${g}# ${T.gTw}" type="number" step="any" inputmode="decimal" value="${cfg.tw[i]}">${spin(`tw.${i}`)}</div>` : i === 4 ? '<span class="mono" id="twMax"></span>' : '—'}</td>
                <td class="mono" id="ku${g}"></td></tr>`).join('')}</tbody></table>
            <button class="btn" id="btnReset" type="button">${T.reset}</button>
        </div></details>`;
        dims();
    }
    function dims() {
        const F = Duct.FIELDS[draft.shape];
        [...bad].filter(k => k.startsWith('d.') && k !== 'd.qty').forEach(k => bad.delete(k));
        $('dims').innerHTML = F.map(f => num(`d.${f}`, label(f, draft.shape), UNIT[f], draft[f])).join('');
        const q = Duct.isRound(draft.shape) ? [150, 200, 300, 450, 600] : [[300, 300], [600, 300], [800, 400], [1200, 600]];
        $('chips').innerHTML = `<span class="hint">${T.quick}</span>` + q.map(v => Array.isArray(v) ? `<button type="button" data-q="${v}">${v.join('×')}</button>` : `<button type="button" data-q="${v}">ø${v}</button>`).join('');
        preview();
    }
    function preview() {
        const s = Duct.clean({ ...draft });
        if (Duct.check(s).some(f => f !== 'qty')) return;
        const rd = Duct.isRound(s.shape), a = rd ? `ø${s.w}` : `${s.w}×${s.h}`;
        const b = s.shape === 'rred' ? `${s.w2}×${s.h2}` : s.shape === 'cred' || s.shape === 'sqrd' ? `ø${s.w2}` : s.ang ? `${s.ang}°` : `${s.l} m`;
        $('pv').innerHTML = DuctPreview.svg(s, { a, b });
    }

    // ---------- 清單 ----------
    const cell = (s, f, w) => `<input data-id="${s.id}" data-f="${f}" class="ci ${w || ''}" type="number" step="any" inputmode="decimal" aria-label="${label(f, s.shape)}" value="${s[f]}">`;
    function list() {
        const size = s => {
            const x = '<i>×</i>', to = '<i>→</i>', o = '<i>ø</i>';
            return { rect: () => cell(s, 'w') + x + cell(s, 'h'), round: () => o + cell(s, 'w'), relbow: () => cell(s, 'w') + x + cell(s, 'h'), celbow: () => o + cell(s, 'w'),
                rred: () => cell(s, 'w') + x + cell(s, 'h') + to + cell(s, 'w2') + x + cell(s, 'h2'), sqrd: () => cell(s, 'w') + x + cell(s, 'h') + to + o + cell(s, 'w2'), cred: () => o + cell(s, 'w') + to + o + cell(s, 'w2') }[s.shape]();
        };
        $('listCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.list}</h2>${segs.length ? `<button class="btn no-print" id="btnClear" type="button">${T.clear}</button>` : ''}</div>` + (segs.length ? `
            <div class="tbl-wrap"><table class="tbl list"><thead><tr><th class="no-print"></th><th>${T.thKind}</th><th>${T.thSize}</th><th>${T.thLen}</th><th>${T.thQty}</th><th>${T.thIns}</th><th>${T.thG}</th><th>${T.thArea}</th><th>${T.thKg}</th><th>${T.thSt}</th><th class="no-print"></th></tr></thead>
            <tbody id="rows">${segs.map((s, i) => `<tr data-row="${s.id}">
                <td class="c-grip no-print"><button type="button" class="ib grip" data-grip="${s.id}" title="${T.drag}" aria-label="${T.drag}">${IC.grip}</button></td>
                <td class="c-kind"><b>${i + 1}</b> ${T.kinds[s.shape]}${s.note ? `<small>${esc(s.note)}</small>` : ''}</td><td class="c-size"><div class="dims">${size(s)}</div></td>
                <td class="c-len"><div class="dims">${s.ang !== undefined ? cell(s, 'ang', 'sm') + '<i>°</i><i>R</i>' + cell(s, 'rr', 'sm') : cell(s, 'l', 'sm') + '<i>m</i>'}</div></td>
                <td class="c-qty"><div class="dims">${cell(s, 'qty', 'sm')}</div></td>
                <td class="c-ins"><label class="ck"><input type="checkbox" data-id="${s.id}" data-f="isInsul"${s.isInsul ? ' checked' : ''} aria-label="${T.insul}"><span>${T.insul}</span></label></td>
                <td class="c-g"><select data-id="${s.id}" data-f="g" aria-label="${T.thG}"></select></td>
                <td class="c-a" data-o="a"></td><td class="c-kg" data-o="kg"></td><td class="c-st" data-o="st"></td>
                <td class="c-act no-print"><button type="button" class="ib" data-copy="${s.id}" title="${T.copyRow}" aria-label="${T.copyRow}">${IC.copy}</button><button type="button" class="ib dg" data-del="${s.id}" title="${T.del}" aria-label="${T.del}">${IC.del}</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty"><p>${T.empty}</p><button class="btn xl" id="btnXls2" type="button">${IC.xls}${T.im.btn}</button></div>`);
    }
    const warnText = w => typeof T.w[w.k] === 'function' ? T.w[w.k](w.k === 'taper' ? Math.round(w.v) : w.v) : T.w[w.k];

    // ---------- 計算與輸出 ----------
    function update() {
        const t = lastTotal = Duct.total(segs, cfg);
        const trs = segs.length ? $('rows').children : [];
        segs.forEach((s, i) => {
            const tr = trs[i], r = t.rows[i];
            tr.querySelector('[data-o=a]').textContent = nf(r.gross, 2);
            tr.querySelector('[data-o=kg]').textContent = nf(r.kgGross);
            tr.querySelector('[data-o=st]').innerHTML = r.warn.length ? r.warn.map(w => `<span class="tag l${w.lv}">${warnText(w)}</span>`).join('') : `<span class="tag l0">${T.ok}</span>`;
            const o = `<option value="">${s.g ? T.auto : `${T.auto} ${r.gauge}#`}</option>` + Duct.GAUGES.map(g => `<option value="${g}">${g}#</option>`).join(''), se = tr.querySelector('select');
            if (se.dataset.sig !== o) { se.innerHTML = o; se.dataset.sig = o; }
            se.value = s.g || '';
        });
        const kpi = (c, l, v, u, sub) => `<div class="card kpi" style="--kc:${c}"><div class="kh">${l}</div><div class="kv">${v}<small>${u}</small></div><div class="ks">${sub}</div></div>`;
        $('kpis').innerHTML = kpi('#2563EB', T.kGross, nf(t.kgGross), 'kg', T.kGrossS) + kpi('#0891B2', T.kNet, nf(t.kgNet), 'kg', T.kNetS) + kpi('#7C3AED', T.kArea, nf(t.gross), 'm²', `${nf(t.gross / Duct.CAI, 0)} ${T.cai}`)
            + kpi('#EA580C', T.kIns, nf(t.insulGross), 'm²', T.kInsS(t.insPcs)) + kpi('#16A34A', T.kSheet, nf(t.s48, 0), T.bomS, T.kSheetS(nf(t.s37, 0))) + kpi('#64748B', T.kPcs, nf(t.pcs, 0), T.pcs, T.kPcsS(segs.length));

        const max = Math.max(1, ...t.bom.map(b => b.kg));
        $('bomCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.bom}</h2><span class="card-sub">${T.sheetNote}</span></div><div class="tbl-wrap"><table class="tbl bom"><thead><tr><th>${T.bomG}</th><th>${T.bomT}</th><th>${T.bomA}<small>m²</small></th><th>3′×7′<small>${T.bomS}</small></th><th>4′×8′<small>${T.bomS}</small></th><th>${T.bomKg}<small>kg</small></th></tr></thead><tbody>`
            + t.bom.map(b => `<tr><td><b>${b.g}#</b></td><td>${cfg.th[b.g]}</td><td>${nf(b.gross)}</td><td>${Duct.ceil(b.s37)} <small>(${nf(b.s37)})</small></td><td>${Duct.ceil(b.s48)} <small>(${nf(b.s48)})</small></td><td class="barc"><span class="bar" style="width:${(b.kg / max * 100).toFixed(1)}%"></span><span>${nf(b.kg)}</span></td></tr>`).join('')
            + `<tr class="sum"><td>${T.sum}</td><td></td><td>${nf(t.gross)}</td><td>${t.s37}</td><td>${t.s48}</td><td>${nf(t.kgGross)}</td></tr></tbody></table></div>`;

        $('accCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.acc}</h2></div>` + (acc(t).length ? `<table class="tbl"><thead><tr><th>${T.accI}</th><th>${T.accQ}</th></tr></thead><tbody>${acc(t).map(a => `<tr><td class="nm">${a[0]}</td><td>${a[1]}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${T.accNone}</p>`);

        $('prU').textContent = T.prU[cfg.pressure];
        $('basisHint').textContent = T.basisHint[cfg.basis];
        $('coatBox').hidden = cfg.mat !== 'G';
        $('twMax').textContent = `> ${cfg.tw[3]}`;
        Duct.GAUGES.forEach(g => { $(`ku${g}`).textContent = Duct.unitWeight(g, cfg).toFixed(2); });
        const P = $('printHead');
        P.innerHTML = `<h2>${esc(cfg.projName || T.projPh)}</h2><p>${new Date().toLocaleDateString(lang === 'en' ? 'en-CA' : 'zh-TW')}　${T.pressure} ${T.pr[cfg.pressure]} (${T.prU[cfg.pressure]})　${T.mats[cfg.mat]}${cfg.mat === 'G' ? ' ' + cfg.coat : ''}　${T.basis} ${T.bases[cfg.basis]}</p>`;
        store.set(KEY, JSON.stringify({ v: 5, ...cfg, segments: segs.map(({ id, ...s }) => s) }));
        flags();
    }
    function acc(t) {
        const u = T.u, a = [];
        t.angles.forEach(x => a.push([`${T.a.angle} ${x.spec}`, `${nf(x.m)} m / ${nf(x.kg)} kg`]));
        if (t.rings) a.push([T.a.sec, `${nf(t.sections - segs.reduce((n, s, i) => n + (Duct.isRound(s.shape) ? t.rows[i].sec : 0), 0), 0)} ${u.sec}`]);
        if (cfg.flange === 'tdc' && t.rings) a.push([T.a.corner, `${nf(t.rings * 4, 0)} ${u.pc}`]);
        if (t.bolts) a.push([T.a.bolt, `${nf(t.bolts, 0)} ${u.set}`]);
        if (cfg.flange !== 'none' && t.gasket) a.push([T.a.gasket, `${nf(t.gasket)} m`]);
        if (t.reinf) a.push([T.a.reinf, `${nf(t.reinf, 0)} ${u.way}`]);
        if (t.coupling) a.push([T.a.coup, `${nf(t.coupling, 0)} ${u.pc}`]);
        if (t.hangers) a.push([T.a.hang, `${nf(t.hangers, 0)} ${u.set}`]);
        if (t.insulGross) a.push([`${T.a.ins} ${cfg.insT} mm`, `${nf(t.insulGross)} m²`]);
        return a;
    }
    function nameOf(k) {
        const [a, b, c] = k.split('.');
        if (a === 'd') return label(b, draft.shape);
        if (a === 'c') return T[b];
        if (a === 'r') { const i = segs.findIndex(s => s.id === +b); return `#${i + 1} ${label(c, segs[i].shape)}`; }
        return a === 'th' ? `${b}# ${T.gT}` : `${Duct.GAUGES[b]}# ${T.gTw}`;
    }
    function limitOf(k) {
        const [a, b, c] = k.split('.');
        return a === 'c' ? Duct.CFG_LIMIT[b] : a === 'th' ? [0.2, 5] : a === 'tw' ? [b > 0 ? cfg.tw[b - 1] + 1 : 50, b < 3 ? cfg.tw[+b + 1] - 1 : 6000] : Duct.LIMIT[a === 'r' ? c : b];
    }
    function flags() {
        const list = [...bad];
        $('banner').hidden = !list.length;
        if (list.length) $('banner').textContent = T.invalid(list.map(k => `${nameOf(k)} (${T.range(...limitOf(k))})`).join('、'));
        document.querySelectorAll('[data-k]').forEach(e => { const b = bad.has(e.dataset.k); e.closest('.iw').classList.toggle('invalid', b); e.setAttribute('aria-invalid', b); });
        document.querySelectorAll('.ci').forEach(e => { const b = bad.has(`r.${e.dataset.id}.${e.dataset.f}`); e.classList.toggle('invalid', b); e.setAttribute('aria-invalid', b); });
        $('btnAdd').disabled = list.some(k => k.startsWith('d.'));
    }
    /* 讀值；超出範圍時保留上一個有效值並標示 */
    function read(k, raw, set, int) {
        const v = raw === '' ? NaN : Number(raw), [a, b] = limitOf(k), ok = Number.isFinite(v) && v >= a && v <= b && (!int || Number.isInteger(v));
        if (ok) { bad.delete(k); set(v); } else bad.add(k);
        return ok;
    }

    // ---------- 動作 ----------
    let toastT;
    function toast(msg, undo) {
        const e = $('toast');
        e.innerHTML = `<span>${msg}</span>${undo ? `<button type="button">${T.undo}</button>` : ''}`;
        if (undo) e.querySelector('button').onclick = () => { segs = undo; e.classList.remove('show'); list(); update(); };
        e.classList.add('show');
        clearTimeout(toastT);
        toastT = setTimeout(() => e.classList.remove('show'), undo ? 6000 : 1600);
    }
    const dropFlags = () => [...bad].filter(k => k.startsWith('r.')).forEach(k => bad.delete(k));
    function add() {
        const s = Duct.clean({ ...draft });
        if (Duct.check(s).length || $('btnAdd').disabled) return;
        segs.push({ ...s, id: uid++ });
        list(); update(); toast(T.added);
        const f = $('f-d.w'); if (matchMedia('(hover: hover)').matches) { f.focus(); f.select(); }
    }
    function openBatch() {
        const d = $('batch');
        d.innerHTML = `<h2>${T.bTitle}</h2><p>${T.bHint}</p><textarea id="bTxt" spellcheck="false" aria-label="${T.bTitle}" placeholder="矩形,600,300,2.4,5,Y&#10;圓管,300,,3,2,N&#10;彎頭,600,300,,2,Y,,,90,1.5&#10;大小頭,600,300,0.6,1,N,400,300&#10;方轉圓,600,400,0.5,1,N,450"></textarea><div id="bErr" class="b-err" role="alert"></div><div class="row r"><button class="btn" type="button" id="bCancel">${T.bCancel}</button><button class="btn primary" type="button" id="bGo">${T.bGo}</button></div>`;
        $('bCancel').onclick = () => d.close();
        $('bGo').onclick = () => {
            const r = Duct.parseBatch($('bTxt').value);
            r.ok.forEach(s => segs.push({ ...s, id: uid++ }));
            if (r.ok.length) { list(); update(); toast(`${T.added} ${r.ok.length}`); }
            if (!r.bad.length && r.ok.length) return d.close();
            $('bTxt').value = r.bad.map(b => b.line).join('\n');
            $('bErr').innerHTML = r.bad.length ? `<b>${T.bBad}</b>` + r.bad.slice(0, 8).map(b => `<span>${T.bLine(b.n, b.f.map(f => T.f[f]).join('、'))}</span>`).join('') + (r.bad.length > 8 ? `<span>… +${r.bad.length - 8}</span>` : '') : T.bEmpty;
        };
        d.showModal();
    }
    function importRows(rows, replace) {
        const old = [...segs];
        dropFlags();
        if (replace) segs = [];
        rows.forEach(s => segs.push({ ...s, id: uid++ }));
        list(); update();
        const n = lastTotal.rows.slice(-rows.length).filter(r => r.warn.some(w => w.lv === 2)).length;
        toast(T.im.done(rows.length, n), old);
    }
    function csv() {
        const t = lastTotal, q = v => { v = v === undefined || v === null ? '' : String(v); if (/^[=+\-@]/.test(v) && isNaN(v)) v = `'${v}`; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
        const L = [[T.proj, cfg.projName || T.projPh], [T.date, new Date().toLocaleDateString('en-CA')], [T.pressure, `${T.pr[cfg.pressure]} ${T.prU[cfg.pressure]}`], [T.mat, T.mats[cfg.mat] + (cfg.mat === 'G' ? ` ${cfg.coat}` : '')], [T.basis, T.bases[cfg.basis]], [T.waste, cfg.waste], [T.wasteFit, cfg.wasteFit], [T.flange, T.fl[cfg.flange]], [], T.csvH,
            ...segs.map((s, i) => { const r = t.rows[i]; return [i + 1, T.kinds[s.shape], s.w, s.h, s.l, s.w2, s.h2, s.ang, s.rr, s.qty, s.isInsul ? T.yes : T.no, `${r.gauge}#`, cfg.th[r.gauge], r.net.toFixed(3), r.gross.toFixed(3), r.kgGross.toFixed(2), r.insul.toFixed(3), r.warn.map(warnText).join('；') || T.ok, s.note]; }),
            [], [T.bomG, `${T.bomT} (mm)`, `${T.bomA} (m²)`, `3'×7' ${T.bomS}`, `4'×8' ${T.bomS}`, `${T.bomKg} (kg)`], ...t.bom.map(b => [`${b.g}#`, cfg.th[b.g], b.gross.toFixed(2), Duct.ceil(b.s37), Duct.ceil(b.s48), b.kg.toFixed(1)]),
            [T.sum, '', t.gross.toFixed(2), t.s37, t.s48, t.kgGross.toFixed(1)], [T.kNet, '', '', '', '', t.kgNet.toFixed(1)], [], [T.accI, T.accQ], ...acc(t)];
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + L.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = `${T.file}_${(cfg.projName || T.projPh).replace(/[\\/:*?"<>|\s]+/g, '_')}_${new Date().toLocaleDateString('en-CA')}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    function theme(t) {
        document.documentElement.dataset.theme = t;
        $('btnTheme').textContent = t === 'dark' ? T.light : T.dark;
    }

    // ---------- 事件 ----------
    function onNum(el) {
        const k = el.dataset.k, [a, b] = k.split('.');
        if (a === 'd') { read(k, el.value, v => { draft[b] = v; }, b === 'qty'); preview(); flags(); return; }
        read(k, el.value, v => { a === 'c' ? cfg[b] = v : a === 'th' ? cfg.th[b] = v : cfg.tw[b] = v; });
        if (a === 'tw') cfg.tw.forEach((_, i) => { const e = $(`f-tw.${i}`); if (e !== el && bad.has(`tw.${i}`)) read(`tw.${i}`, e.value, v => { cfg.tw[i] = v; }); });
        update();
    }
    function onRow(el) {
        const s = segs.find(x => x.id === +el.dataset.id), f = el.dataset.f;
        if (f === 'isInsul') s.isInsul = el.checked;
        else if (f === 'g') { if (el.value) s.g = +el.value; else delete s.g; }
        else read(`r.${s.id}.${f}`, el.value, v => { s[f] = v; }, f === 'qty');
        update();
    }
    function step(el, dir) {
        const k = el.dataset.k || `r.${el.dataset.id}.${el.dataset.f}`, p = k.split('.'), st = STEP[p[0] === 'th' || p[0] === 'tw' ? p[0] : p[p.length - 1]];
        const cur = parseFloat(el.value) || 0, dec = Math.max(...[st, cur].map(x => (String(x).split('.')[1] || '').length)), [a, b] = limitOf(k);
        el.value = Math.min(b, Math.max(a, +(cur + dir * st).toFixed(Math.min(dec, 4))));
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function bind() {
        document.addEventListener('input', e => {
            const el = e.target;
            if (el.id === 'projName') { cfg.projName = el.value; update(); }
            else if (el.id === 'dIns') draft.isInsul = el.checked;
            else if (el.dataset.k) onNum(el);
            else if (el.dataset.f) onRow(el);
        });
        document.addEventListener('change', e => {
            const k = e.target.dataset.sel;
            if (!k) return;
            if (k === 'shape') { draft.shape = e.target.value; dims(); flags(); } else { cfg[k] = e.target.value; update(); }
        });
        document.addEventListener('focusout', e => {        // 離開欄位時把無效輸入還原成計算採用的值
            const el = e.target, key = el.dataset && (el.dataset.k || (el.dataset.f && el.type === 'number' ? `r.${el.dataset.id}.${el.dataset.f}` : ''));
            if (!key || !bad.has(key)) return;
            const [a, b, c] = key.split('.'), row = a === 'r' && segs.find(s => s.id === +b);
            if (a === 'r' && !row) return;
            el.value = a === 'd' ? draft[b] : a === 'c' ? cfg[b] : a === 'th' ? cfg.th[b] : a === 'tw' ? cfg.tw[b] : row[c];
            bad.delete(key); flags();
        });
        document.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            const D = b.dataset;
            if (D.v) {
                const k = b.closest('.seg').dataset.seg;
                cfg[k] = D.v;
                b.closest('.seg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
                if (k === 'flange' && D.v !== 'none') { cfg.flangeMm = D.v === 'angle' ? 10 : 50; $('f-c.flangeMm').value = cfg.flangeMm; bad.delete('c.flangeMm'); }
                update();
            } else if (D.q) {
                const v = D.q.split(',').map(Number);
                ['w', 'h'].forEach((f, i) => { if (v[i]) { draft[f] = v[i]; $(`f-d.${f}`).value = v[i]; bad.delete(`d.${f}`); } });
                preview(); flags();
            } else if (D.del) { const old = [...segs]; dropFlags(); segs = segs.filter(s => s.id !== +D.del); list(); update(); toast(T.removed, old); }
            else if (D.copy) { const i = segs.findIndex(s => s.id === +D.copy); segs.splice(i + 1, 0, { ...segs[i], id: uid++ }); list(); update(); }
            else if (b.id === 'btnAdd') add();
            else if (b.id === 'btnBatch') openBatch();
            else if (b.id === 'btnXlsTop' || b.id === 'btnXls2') ImportUI.open({ T, cfg, esc, count: segs.length, done: importRows });
            else if (b.id === 'btnClear') { const old = segs; dropFlags(); segs = []; list(); update(); toast(T.cleared, old); }
            else if (b.id === 'btnCsv') csv();
            else if (b.id === 'btnPrint') window.print();
            else if (b.id === 'btnTheme') { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; theme(t); store.set('theme', t); }
            else if (b.id === 'btnReset') {
                cfg.th = { ...Duct.TH_DEFAULT }; cfg.tw = [...Duct.TW_DEFAULT];
                document.querySelectorAll('.gt [data-k]').forEach(el => { const [a, i] = el.dataset.k.split('.'); el.value = cfg[a][i]; bad.delete(el.dataset.k); });
                update();
            }
        });
        document.addEventListener('keydown', e => {
            const el = e.target.closest('input[type=number]');
            if (!el) return;
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(el, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
            else if (e.key === 'Enter' && (el.dataset.k || '').startsWith('d.')) add();
        });
        // 上下箭頭：長按連續
        let hold = null;
        const stop = () => { clearTimeout(hold); hold = null; };
        document.addEventListener('pointerdown', e => {
            const b = e.target.closest('button[data-spin]');
            if (b) {
                e.preventDefault();
                const go = () => step($(`f-${b.dataset.spin}`), +b.dataset.dir), rep = d => { hold = setTimeout(() => { go(); rep(60); }, d); };
                stop(); go(); rep(400);
                b.addEventListener('pointerleave', stop, { once: true });
                return;
            }
            const g = e.target.closest('[data-grip]');
            if (g) drag(e, g);
        });
        ['pointerup', 'pointercancel'].forEach(v => document.addEventListener(v, stop));
        window.addEventListener('blur', stop);
    }
    /* 拖曳排序（滑鼠與觸控共用）；鍵盤：在把手上按 ↑↓ */
    function drag(e, g) {
        e.preventDefault();
        const tr = g.closest('tr'), body = tr.parentNode;
        tr.classList.add('dragging');
        const move = ev => {
            const o = document.elementFromPoint(ev.clientX, ev.clientY), to = o && o.closest('#rows tr');
            if (!to || to === tr) return;
            const r = to.getBoundingClientRect();
            body.insertBefore(tr, ev.clientY > r.top + r.height / 2 ? to.nextSibling : to);
        };
        const up = () => {
            document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
            const order = [...body.children].map(r => +r.dataset.row);
            segs = order.map(id => segs.find(s => s.id === id));
            list(); update();
        };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    }
    document.addEventListener('keydown', e => {
        const g = e.target.closest('[data-grip]');
        if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const i = segs.findIndex(s => s.id === +g.dataset.grip), j = i + (e.key === 'ArrowUp' ? -1 : 1);
        if (j < 0 || j >= segs.length) return;
        [segs[i], segs[j]] = [segs[j], segs[i]];
        list(); update();
        document.querySelector(`[data-grip="${segs[j].id}"]`).focus();
    });

    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW';
    document.title = T.appTitle;
    document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = T[e.dataset.i18n]; });
    $('btnXlsTop').innerHTML = IC.xls + T.im.btn;
    theme(store.get('theme') === 'dark' ? 'dark' : 'light');
    $('notesCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.notes}</h2></div><ul class="notes">${T.noteList.map(n => `<li><span>${n}</span></li>`).join('')}</ul>`;
    panel(); list(); bind(); update();
    if (init.dropped) toast(T.dropped(init.dropped));
})();
