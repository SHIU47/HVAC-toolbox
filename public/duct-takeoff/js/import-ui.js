/* Excel 匯入視窗：選檔 → 確認欄位 → 判斷結果 → 加入清單 */
const ImportUI = (() => {
    const LIB = new URL('vendor/xlsx.full.min.js', document.currentScript.src).href, SHOW = 300;
    const $ = id => document.getElementById(id);
    let X, book, cur, gKeep, only, replace, lib, mapOpen;

    function load() {
        if (window.XLSX) return Promise.resolve();
        return lib = lib || new Promise((ok, no) => {
            const s = document.createElement('script');
            s.src = LIB; s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('lib')); };
            document.head.appendChild(s);
        });
    }
    function open(ctx) {
        X = ctx; book = null; gKeep = true; only = false; replace = false;
        pick();
        $('imp').showModal();
        load().catch(() => { });                       // 先行載入，選檔時再處理錯誤
    }
    const head = right => `<div class="imp-h"><div><h2>${X.T.im.title}</h2>${book ? `<span class="fn">${X.esc(book.name)}</span>` : ''}</div><div class="row">${right}</div></div>`;

    function pick(err, busy) {
        const T = X.T.im, d = $('imp');
        d.innerHTML = head(`<button class="btn" type="button" id="iTpl">${T.tpl}</button><button class="btn" type="button" id="iClose">${X.T.bCancel}</button>`)
            + `<div class="imp-b">${err ? `<div class="imp-err" role="alert">${err}</div>` : ''}<label class="drop" id="iDrop"><span>${busy ? T.reading : T.drop}</span><small>${T.types}</small><input type="file" id="iFile" accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.txt"${busy ? ' disabled' : ''}></label></div>`;
        $('iClose').onclick = () => d.close();
        $('iTpl').onclick = template;
        $('iFile').onchange = e => e.target.files[0] && readFile(e.target.files[0]);
        const z = $('iDrop');
        d.ondragover = e => { e.preventDefault(); z.classList.add('over'); };
        d.ondragleave = () => z.classList.remove('over');
        d.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); };
    }
    async function readFile(file) {
        const T = X.T.im;
        if (file.size > 30 * 1048576) return pick(T.errBig);
        pick(null, true);
        try { await load(); } catch { return pick(T.errLib); }
        await new Promise(r => setTimeout(r, 30));     // 讓「讀取中」先顯示
        let wb;
        try {
            const buf = await file.arrayBuffer();
            if (/\.(csv|txt)$/i.test(file.name)) {
                let s;
                try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { s = new TextDecoder('big5').decode(buf); }
                wb = XLSX.read(s, { type: 'string', raw: true });
            } else wb = XLSX.read(buf, { type: 'array', cellStyles: true });
        } catch { return pick(T.errFile); }
        const sheets = wb.SheetNames.map(name => {
            const ws = wb.Sheets[name];
            if (!ws || !ws['!ref']) return null;
            const e = XLSX.utils.decode_range(ws['!ref']).e;
            const m = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: { s: { r: 0, c: 0 }, e: { r: Math.min(e.r, 20000), c: Math.min(e.c, 200) } } });
            const hidden = new Set((ws['!rows'] || []).map((r, i) => r && r.hidden ? i : -1).filter(i => i >= 0));
            return { name, m, merges: ws['!merges'] || [], hidden };
        }).filter(s => s && s.m.some(r => r.some(c => c !== null)));
        if (!sheets.length) return pick(T.errEmpty);
        sheets.forEach(s => { s.o = DuctImport.detect(s); s.res = DuctImport.parse(s, s.o, X.cfg); });
        cur = sheets.reduce((a, b) => good(b).length > good(a).length ? b : a);
        cur.on = true;
        mapOpen = innerWidth > 700;
        book = { name: file.name, sheets };
        review();
    }
    const good = s => s.res.rows.filter(r => !r.bad.length);
    /* 判斷：自動號數與 Excel 填寫的號數比較（號數越大越薄） */
    function judge(r) {
        if (r.bad.length) return null;
        const g = Duct.autoGauge(r.s, X.cfg);
        return { g, cmp: !r.g ? '' : r.g > g ? 'low' : r.g < g ? 'heavy' : 'same' };
    }
    const final = r => { const s = { ...r.s }; if (gKeep && r.g) s.g = r.g; return s; };

    function colName(c) { let s = ''; for (c++; c; c = (c - 1) / 26 | 0) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; }
    function review() {
        const T = X.T.im, d = $('imp'), S = cur, o = S.o, cols = Math.min(60, Math.max(...S.m.slice(0, 200).map(r => r.length)));
        const used = [], opt = Array.from({ length: cols }, (_, c) => { const t = o.head >= 0 ? S.m[o.head][c] : null, u = o.head > 0 && t === null ? S.m[o.head - 1][c] : null; return `${colName(c)} ${String(t ?? u ?? '').replace(/\s+/g, ' ').slice(0, 18)}`; });
        const body = d.querySelector('.imp-b'), top = body && !$('iFile') ? body.scrollTop : 0;
        const sel = (id, v, list, cls, extra = '') => `<div class="field ${cls}"><label for="${id}">${list.label}</label><select id="${id}">${list.o.map(([a, b]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${X.esc(b)}</option>`).join('')}</select>${extra}</div>`;
        const J = S.res.rows.map(judge), n = k => J.filter(j => j && j.cmp === k).length, bad = S.res.rows.filter(r => r.bad.length).length;
        const chosen = book.sheets.filter(s => s.on).flatMap(good), P = X.cfg;
        let view = S.res.rows.map((r, i) => [r, J[i]]);
        if (only) view = view.filter(([r, j]) => r.bad.length || r.notes.length || j.cmp === 'low' || j.cmp === 'heavy');
        const fLab = { ...X.T.f, w: 'W', h: 'H', w2: 'W₂', h2: 'H₂' };
        const read = s => `${X.T.kinds[s.shape]} ` + { rect: `${s.w}×${s.h}`, relbow: `${s.w}×${s.h}`, round: `ø${s.w}`, celbow: `ø${s.w}`, rred: `${s.w}×${s.h}→${s.w2}×${s.h2}`, cred: `ø${s.w}→ø${s.w2}`, sqrd: `${s.w}×${s.h}→ø${s.w2}` }[s.shape].replace(/NaN|undefined/g, '?');
        const tag = (l, t) => `<span class="tag l${l}">${t}</span>`;
        const state = (r, j) => (r.bad.includes('unsup') ? tag(2, T.unsup) : r.bad.length ? tag(2, T.miss(r.bad.map(f => fLab[f]).join('、'))) : j.cmp === 'low' ? tag(2, T.low(j.g)) : j.cmp === 'heavy' ? tag(1, T.heavy) : tag(0, j.cmp ? T.same : 'OK')) + r.notes.map(x => tag(1, T.notes[x])).join('');
        d.innerHTML = head(`<button class="btn" type="button" id="iOther">${T.other}</button><button class="btn" type="button" id="iClose">${X.T.bCancel}</button>`) + `<div class="imp-b">
            ${book.sheets.length > 1 ? `<div class="imp-sh" role="group" aria-label="${T.sheets}">${book.sheets.map((s, i) => `<div class="${s === S ? 'on' : ''}"><input type="checkbox" data-iw="${i}" aria-label="${X.esc(s.name)}"${s.on ? ' checked' : ''}><button type="button" data-is="${i}" aria-pressed="${s === S}">${X.esc(s.name)}<small>${good(s).length}</small></button></div>`).join('')}</div>` : ''}
            ${o.score ? '' : `<div class="imp-err">${T.noHead}</div>`}
            <details class="imp-d"${mapOpen || !o.score ? ' open' : ''}><summary>${T.mapT}${o.guess.d || o.guess.l ? `<span class="tag l1">${T.guess}</span>` : ''}</summary><div class="imp-map"><div class="field"><label for="iHead">${T.headRow}</label><input id="iHead" type="number" min="1" max="${S.m.length}" value="${o.head >= 0 ? o.head + 1 : ''}"></div>
                ${sel('iuD', o.unit.d, { label: T.uD, o: ['mm', 'cm', 'in'].map(u => [u, u]) }, 'used', o.guess.d ? `<span class="gs">${T.guess}</span>` : '')}${sel('iuL', o.unit.l, { label: T.uL, o: ['m', 'cm', 'mm', 'ft'].map(u => [u, u]) }, 'used', o.guess.l ? `<span class="gs">${T.guess}</span>` : '')}
                ${DuctImport.FIELDS.map(f => sel(`im-${f}`, o.map[f] ?? '', { label: T.f[f], o: [['', T.none], ...opt.map((t, c) => [c, t])] }, o.map[f] === undefined ? '' : 'used')).join('')}</div></details>
            ${o.totalLen && o.map.qty === undefined ? `<p>${T.totalLen}</p>` : ''}${S.res.over ? `<div class="imp-err">${T.over(S.res.over)}</div>` : ''}
            <p>${T.basis}：${X.T.pr[P.pressure]} ${X.T.prU[P.pressure]}，${X.T.bases[P.basis]}，${X.T.mats[P.mat]}</p>
            <div class="imp-sum">${tag(0, `${good(S).length} ${T.sOk}`)}${bad ? tag(2, `${bad} ${T.sBad}`) : ''}${n('low') ? tag(2, `${n('low')} ${T.sLow}`) : ''}${n('heavy') ? tag(1, `${n('heavy')} ${T.sHeavy}`) : ''}${S.res.skipped ? `<span class="hint">${T.sSkip} ${S.res.skipped}</span>` : ''}
                <label class="chk sp"><input type="checkbox" id="iOnly"${only ? ' checked' : ''}><span>${T.only}</span></label></div>
            <div class="imp-t"><table class="tbl"><thead><tr><th>${T.thRow}</th><th>${T.thSrc}</th><th>${T.thRead}</th><th>${T.thLen}</th><th>${T.thQty}</th><th>${T.thX}</th><th>${T.thG}</th><th>${T.thSt}</th></tr></thead><tbody>${view.slice(0, SHOW).map(([r, j]) => `<tr${r.bad.length ? ' class="x"' : ''}><td>${r.n}</td><td class="src">${X.esc(r.src)}</td><td>${r.s ? read(r.s) : '—'}</td><td>${!r.s ? '' : r.s.ang !== undefined ? `${r.s.ang}° R${r.s.rr}` : Number.isFinite(r.s.l) ? `${r.s.l} m` : '?'}</td><td>${r.s ? Number.isFinite(r.s.qty) ? r.s.qty : '?' : ''}</td><td>${r.g ? `${r.g}#` : '—'}</td><td>${j ? `<b>${j.g}#</b>` : '—'}</td><td class="st">${state(r, j)}</td></tr>`).join('')}</tbody></table></div>
            ${view.length > SHOW ? `<p>${T.more(view.length - SHOW)}</p>` : ''}</div>
            <div class="imp-f"><div class="row" style="flex-wrap:wrap">${o.map.gauge !== undefined ? `<label class="hint" for="iG">${T.gMode}</label><select id="iG" class="btn"><option value="1">${T.keep}</option><option value=""${gKeep ? '' : ' selected'}>${T.re}</option></select>` : ''}
                ${X.count ? `<label class="chk"><input type="checkbox" id="iRep"${replace ? ' checked' : ''}><span>${T.replace}</span></label>` : ''}</div><button class="btn primary" type="button" id="iGo"${chosen.length ? '' : ' disabled'}>${T.go(chosen.length)}</button></div>`;
        d.querySelector('.imp-b').scrollTop = top;
        d.ondragover = d.ondrop = d.ondragleave = null;

        d.querySelector('.imp-d').ontoggle = e => { mapOpen = e.target.open; };
        const again = () => { S.res = DuctImport.parse(S, S.o, X.cfg); review(); };
        $('iClose').onclick = () => d.close();
        $('iOther').onclick = () => { book = null; pick(); };
        d.querySelectorAll('[data-is]').forEach(b => { b.onclick = () => { cur = book.sheets[b.dataset.is]; review(); }; });
        d.querySelectorAll('[data-iw]').forEach(b => { b.onchange = () => { book.sheets[b.dataset.iw].on = b.checked; review(); }; });
        $('iHead').onchange = e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= S.m.length) { S.o = DuctImport.detect(S, v - 1); again(); } else e.target.value = o.head + 1 || ''; };
        $('iuD').onchange = e => { o.unit.d = e.target.value; o.guess.d = false; again(); };
        $('iuL').onchange = e => { o.unit.l = e.target.value; o.guess.l = false; again(); };
        DuctImport.FIELDS.forEach(f => { $(`im-${f}`).onchange = e => { if (e.target.value === '') delete o.map[f]; else o.map[f] = +e.target.value; if (f === 'size') o.span = 1; o.score = o.score || 1; again(); }; });
        $('iOnly').onchange = e => { only = e.target.checked; review(); };
        if ($('iG')) $('iG').onchange = e => { gKeep = !!e.target.value; };
        if ($('iRep')) $('iRep').onchange = e => { replace = e.target.checked; };
        $('iGo').onclick = () => { d.close(); X.done(chosen.map(final), replace); };
    }

    async function template() {
        try { await load(); } catch { return pick(X.T.im.errLib); }
        const K = X.T.kinds, y = X.T.yes, n = X.T.no;
        const ws = XLSX.utils.aoa_to_sheet([X.T.im.tplH, ['SA-01', K.rect, 600, 300, 2.4, 5, y, , , , , '24#'], ['SA-02', K.round, 300, , 3, 2, n], ['SA-03', K.relbow, 600, 300, , 2, y, , , 90, 1.5], ['SA-04', K.rred, 600, 300, 0.6, 1, n, 400, 300], ['SA-05', K.sqrd, 600, 400, 0.5, 1, n, 450]]);
        ws['!cols'] = X.T.im.tplH.map(() => ({ wch: 15 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Duct');
        XLSX.writeFile(wb, `${X.T.im.tplF}.xlsx`);
    }
    return { open };
})();
