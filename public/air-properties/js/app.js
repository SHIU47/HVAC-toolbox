/* =========================================================================
 * 空氣性質分析 — 兩點分析 A → B + 空氣線圖
 * ========================================================================= */
(() => {
    const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh';
    const T = I18N[lang];
    const $ = id => document.getElementById(id);
    const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => (o[k] !== undefined ? o[k] : ''));
    const fmt = (v, d = 1) => (typeof v === 'number' && isFinite(v))
        ? (Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
    const CFM_TO_CMH = 1.69901;
    const KIND_UNIT = { wb: '°C', rh: '%', dp: '°C', w: 'g/kg' };
    const COLOR = { A: '#EA580C', B: '#2563EB' };
    const IC = {
        drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
        snow: '<path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
        cloud: '<path d="M7 16a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A3.5 3.5 0 0 1 17 16"/><path d="M8 19v1M12 18v2M16 19v1"/>',
        ratio: '<path d="M4 20 20 4M6 8h4M8 6v4M14 17h4"/>',
        h: '<path d="M4 20h16M6 16l4-8 4 5 4-9"/>',
        chart: '<path d="M3 3v18h18"/><path d="M7 15c4-1 7-4 9-9"/><circle cx="16" cy="6" r="1.5"/>',
        copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'
    };
    const svg = (k, s = 13) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;

    // ---------- 狀態 ----------
    const DEFAULT = {
        g: { altitude: 0, P: 101.325, flow: 10000, unit: 'cmh' },
        A: { db: 35, kind: 'wb', val: 28 },
        B: { db: 15, kind: 'wb', val: 14.5 }
    };
    const STORE = 'airProperties.tp.v1';
    const state = (() => {
        const s = JSON.parse(JSON.stringify(DEFAULT));
        try {
            const sv = JSON.parse(localStorage.getItem(STORE) || 'null');
            if (sv) for (const k in s) Object.assign(s[k], sv[k] || {});
        } catch (e) { /* ignore */ }
        return s;
    })();
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } };
    const getP = path => path.split('.').reduce((o, k) => o[k], state);
    const setP = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], state)[last] = v; };

    // ---------- HTML ----------
    const spin = path => `<div class="spin"><button type="button" tabindex="-1" data-spin="${path}" data-dir="1" aria-label="+"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M1 7 5 3l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" tabindex="-1" data-spin="${path}" data-dir="-1" aria-label="−"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
    const num = (path, label, unit) =>
        `<div class="field"><label for="f-${path}">${label}</label><div class="iw"><input id="f-${path}" data-k="${path}" type="number" step="any" inputmode="decimal"><span class="u" data-unit="${path}">${unit}</span>${spin(path)}</div></div>`;
    // 各欄位步進量
    const KIND_STEP = { wb: 0.5, rh: 1, dp: 0.5, w: 0.1 };
    const stepOf = path => {
        if (path === 'g.altitude') return 10;
        if (path === 'g.P') return 0.1;
        if (path === 'g.flow') return 100;
        if (path.endsWith('.val')) return KIND_STEP[state[path[0]].kind];
        return 0.5;
    };
    const seg = (path, opts) => `<div class="seg" data-seg="${path}">${opts.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;
    const stateIn = (k, title, sub) => `<div class="state-in" style="--sc:${COLOR[k]}">
            <div class="sh"><span>${title}</span><span style="color:var(--muted);font-weight:600;font-size:11px">${sub}</span></div>
            ${seg(k + '.kind', ['wb', 'rh', 'dp', 'w'].map(x => [x, T.kinds[x]]))}
            <div class="f2">${num(k + '.db', T.db, '°C')}${num(k + '.val', T.kinds[state[k].kind], KIND_UNIT[state[k].kind])}</div>
        </div>`;

    function build() {
        $('panel').innerHTML = `
        <div class="panel-sec">
            <div class="sec-h"><span class="dot" style="background:var(--ink-2)"></span>${T.secSys}</div>
            <div class="f2">${num('g.altitude', T.altitude, 'm')}${num('g.P', T.pressure, 'kPa')}</div>
            <div class="field"><label for="f-g.flow">${T.airflow}</label>
                <div class="iw"><input id="f-g.flow" data-k="g.flow" type="number" step="any" inputmode="decimal">${spin('g.flow')}
                <select data-k="g.unit" style="flex:none;width:84px;font-family:var(--mono);font-weight:600;color:var(--muted)" aria-label="unit"><option value="cmh">CMH</option><option value="cfm">CFM</option></select></div>
                <span class="hint">${T.flowHint}</span>
            </div>
        </div>
        <div class="panel-sec">${stateIn('A', T.pA, T.pAs)}${stateIn('B', T.pB, T.pBs)}</div>`;

        const lg = (c, t, dash) => `<span><i style="border-color:${c};${dash ? 'border-top-style:dashed' : ''}"></i>${t}</span>`;
        $('view').innerHTML = `
            <section class="card">
                <div class="card-head"><div class="card-title">${T.resTitle}</div>
                    <button type="button" class="btn" id="btnCopy">${svg('copy', 14)}${T.copy}</button></div>
                <div class="kpis" id="kpis"></div>
                <div class="hint" style="padding:0 16px 14px">${T.tpNote}</div>
            </section>
            <section class="card">
                <div class="card-head"><div class="card-title"><span class="ic">${svg('chart', 15)}</span>${T.chartTitle}</div><span class="card-sub">${T.chartSub}</span></div>
                <div class="chart-wrap" id="chart"></div>
                <div class="legend">${lg('#0F172A', T.legend.sat)}${lg('#8DA2C0', T.legend.rh)}${lg('#D6A77A', T.legend.h)}${lg('#9CC7B4', T.legend.v, true)}${lg('#0F172A', T.legend.proc)}${lg('#94A3B8', T.legend.proj, true)}</div>
            </section>
            <section class="card"><div class="card-head"><div class="card-title">${T.ptTitle}</div><span class="card-sub">${T.ptSub}</span></div><div class="tbl-wrap"><table class="tbl" id="ptTbl"></table></div></section>
            <section class="card"><div class="card-head"><div class="card-title">${T.notesTitle}</div></div><ul class="notes">${T.notes.map(n => `<li><span>${n}</span></li>`).join('')}</ul></section>`;
    }

    // ---------- 繫結 ----------
    function fillInputs() {
        document.querySelectorAll('[data-k]').forEach(el => {
            const v = getP(el.dataset.k);
            el.value = (typeof v === 'number' && !isFinite(v)) ? '' : v;
        });
    }
    function bind() {
        document.addEventListener('input', e => {
            const el = e.target.closest('input[data-k]');
            if (!el) return;
            const v = parseFloat(el.value);
            setP(el.dataset.k, v);
            if (el.dataset.k === 'g.altitude' && isFinite(v)) {
                state.g.P = +Psy.patm(v).toFixed(3);
                $('f-g.P').value = state.g.P;
            }
            update();
        });
        document.addEventListener('change', e => {
            const el = e.target.closest('select[data-k]');
            if (!el) return;
            setP(el.dataset.k, el.value);
            update();
        });
        document.addEventListener('click', e => {
            const b = e.target.closest('.seg[data-seg] button[data-v]');
            if (!b) return;
            convertKind(b.closest('.seg').dataset.seg.split('.')[0], b.dataset.v);
            update();
        });
        $('btnCopy').addEventListener('click', copyReport);

        // 上下箭頭：按鈕（長按連續）與鍵盤 ↑↓（Shift ×10）
        let holdT = null;
        const stopHold = () => { clearTimeout(holdT); holdT = null; };
        document.addEventListener('pointerdown', e => {
            const b = e.target.closest('button[data-spin]');
            if (!b) return;
            e.preventDefault();
            const go = () => stepField(b.dataset.spin, +b.dataset.dir);
            go();
            const repeat = d => { holdT = setTimeout(() => { go(); repeat(60); }, d); };
            stopHold();
            repeat(400);
            b.addEventListener('pointerleave', stopHold, { once: true });
        });
        ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, stopHold));
        window.addEventListener('blur', stopHold);
        document.addEventListener('keydown', e => {
            const el = e.target.closest('input[data-k]');
            if (!el || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            stepField(el.dataset.k, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
        });    }
    function stepField(path, dir) {
        const el = $(`f-${path}`);
        const step = stepOf(path);
        const cur = parseFloat(el.value);
        const dec = Math.max((String(step).split('.')[1] || '').length, (String(isFinite(cur) ? cur : 0).split('.')[1] || '').length);
        let v = +((isFinite(cur) ? cur : 0) + dir * step).toFixed(Math.min(dec, 4));
        if (path === 'g.flow' || path.endsWith('.val') && state[path[0]].kind !== 'wb' && state[path[0]].kind !== 'dp') v = Math.max(0, v);
        if (path.endsWith('.val') && state[path[0]].kind === 'rh') v = Math.min(100, v);
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // 切換第二參數時保留同一狀態點
    function convertKind(k, kind) {
        const o = state[k];
        const s = Psy.fromInput(state.g.P, o.db, o.kind, o.val);
        if (!s.err) {
            const map = { wb: s.wb, rh: s.rh, dp: s.dp, w: s.W * 1000 };
            o.val = +map[kind].toFixed(kind === 'w' ? 2 : 1);
        }
        o.kind = kind;
        document.querySelector(`label[for="f-${k}.val"]`).textContent = T.kinds[kind];
        document.querySelector(`[data-unit="${k}.val"]`).textContent = KIND_UNIT[kind];
        $(`f-${k}.val`).value = o.val;
    }

    // ---------- 計算與渲染 ----------
    let chart, last = null;
    const flowCMH = () => state.g.unit === 'cfm' ? state.g.flow * CFM_TO_CMH : state.g.flow;

    function update() {
        save();
        document.querySelectorAll('.seg[data-seg]').forEach(sg => {
            const v = getP(sg.dataset.seg);
            sg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
        });
        document.querySelectorAll('.iw').forEach(w => w.classList.remove('invalid'));
        const errs = [];
        const mark = (path, msg, name) => {
            const el = $(`f-${path}`);
            if (el) el.closest('.iw').classList.add('invalid');
            errs.push(`${name} — ${msg}`);
        };
        const P = state.g.P;
        const pOk = P > 50 && P < 110;
        if (!pOk) mark('g.P', '50–110 kPa', T.pressure);
        if (!(flowCMH() > 0)) mark('g.flow', '> 0', T.airflow);
        const read = (k, name) => {
            if (!pOk) return null;
            const o = state[k];
            const s = Psy.fromInput(P, o.db, o.kind, o.val);
            if (s.err) { mark(`${k}.${s.err === 'nan' && !isFinite(o.db) ? 'db' : 'val'}`, T.err[s.err], name); return null; }
            return s;
        };
        const A = read('A', T.pA), B = read('B', T.pB);
        $('banner').hidden = !errs.length;
        if (errs.length) { $('banner').textContent = fill(T.invalid, { f: errs.join('；') }); return; }

        const r = Psy.twoPoint(flowCMH(), A, B);
        last = { A, B, r };
        renderKpis(A, B, r);
        renderTable(A, B);
        chart.render({ P, points: [{ key: 'A', st: A, color: COLOR.A }, { key: 'B', st: B, color: COLOR.B }] });
    }

    const kpi = (color, ic, title, value, unit, sub) => `<div class="kpi" style="--kc:${color}">
            <div class="kh"><span class="ic">${svg(ic)}</span>${title}</div>
            <div class="kv">${value}<small>${unit}</small></div><div class="ks">${sub}</div></div>`;

    function renderKpis(A, B, r) {
        $('kpis').innerHTML = [
            kpi('#2563EB', 'snow', T.tTotal, fmt(r.total, 2), 'kW', `<b>${fmt(r.rt, 2)}</b> RT · ṁ ${fmt(r.m * 3600, 0)} kg/h`),
            kpi('#EA580C', 'sun', T.tSens, fmt(r.sens, 2), 'kW', `Δt ${fmt(A.t - B.t, 1)} K`),
            kpi('#0D9488', 'cloud', T.tLat, fmt(r.latent, 2), 'kW', `ΔW ${fmt((A.W - B.W) * 1000, 2)} g/kg`),
            kpi('#0891B2', 'drop', T.tDehum, fmt(r.dehumid, 2), 'kg/h', `${fmt(r.dehumid * 24, 0)} ${T.perDay}`),
            kpi('#7C3AED', 'ratio', T.tShr, r.shr === null ? '—' : fmt(r.shr, 3), '', `${fmt(r.sens, 1)} / ${fmt(r.total, 1)} kW`),
            kpi('#B45309', 'h', T.tDh, fmt(A.h - B.h, 2), 'kJ/kg', `${fmt(A.h, 1)} → ${fmt(B.h, 1)}`)
        ].join('');
    }

    function renderTable(A, B) {
        const row = (name, color, s) => `<tr><td class="nm"><i style="--rc:${color}"></i>${name}</td><td>${fmt(s.t, 2)}</td><td>${fmt(s.wb, 2)}</td><td>${fmt(s.dp, 2)}</td><td>${fmt(s.rh, 1)}</td><td>${fmt(s.W * 1000, 3)}</td><td>${fmt(s.h, 2)}</td><td>${fmt(s.v, 4)}</td><td>${fmt(s.rho, 4)}</td><td>${fmt(s.pw, 3)}</td><td>${fmt(s.mu, 1)}</td></tr>`;
        const d = (k, m = 1) => A[k] * m - B[k] * m;
        const delta = `<tr class="sum"><td class="nm"><i style="--rc:#64748B"></i>${T.thDelta}</td><td>${fmt(d('t'), 2)}</td><td>${fmt(d('wb'), 2)}</td><td>${fmt(d('dp'), 2)}</td><td>${fmt(d('rh'), 1)}</td><td>${fmt(d('W', 1000), 3)}</td><td>${fmt(d('h'), 2)}</td><td>${fmt(d('v'), 4)}</td><td>${fmt(d('rho'), 4)}</td><td>${fmt(d('pw'), 3)}</td><td>${fmt(d('mu'), 1)}</td></tr>`;
        $('ptTbl').innerHTML = `<thead><tr><th>${T.thPt}</th><th>${T.thDb}<small>°C</small></th><th>${T.thWb}<small>°C</small></th><th>${T.thDp}<small>°C</small></th><th>${T.thRh}<small>%</small></th><th>${T.thW}<small>g/kg</small></th><th>${T.thH}<small>kJ/kg</small></th><th>${T.thV}<small>m³/kg</small></th><th>${T.thRho}<small>kg/m³</small></th><th>${T.thPw}<small>kPa</small></th><th>${T.thMu}<small>%</small></th></tr></thead>
            <tbody>${row(T.pA, COLOR.A, A)}${row(T.pB, COLOR.B, B)}${delta}</tbody>`;
    }

    function copyReport() {
        if (!last) return;
        const { A, B, r } = last;
        const line = (n, s) => `${n}: DB ${fmt(s.t, 2)} °C | WB ${fmt(s.wb, 2)} °C | DP ${fmt(s.dp, 2)} °C | RH ${fmt(s.rh, 1)} % | W ${fmt(s.W * 1000, 3)} g/kg | h ${fmt(s.h, 2)} kJ/kg | v ${fmt(s.v, 4)} m³/kg`;
        const txt = [
            `[${T.appTitle}]`,
            `${T.airflow}: ${state.g.flow} ${state.g.unit.toUpperCase()} | ${T.pressure}: ${fmt(state.g.P, 3)} kPa`,
            line(T.pA, A), line(T.pB, B), '---',
            `${T.tTotal}: ${fmt(r.total, 2)} kW (${fmt(r.rt, 2)} RT)`,
            `${T.tSens}: ${fmt(r.sens, 2)} kW | ${T.tLat}: ${fmt(r.latent, 2)} kW | ${T.tShr}: ${r.shr === null ? '—' : fmt(r.shr, 3)}`,
            `${T.tDehum}: ${fmt(r.dehumid, 2)} kg/h`
        ].join('\n');
        navigator.clipboard.writeText(txt).then(() => {
            const t = $('toast');
            t.textContent = T.copied;
            t.classList.add('show');
            setTimeout(() => t.classList.remove('show'), 2000);
        });
    }

    // ---------- 初始化 ----------
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW';
    document.title = T.appTitle;
    document.querySelectorAll('[data-i18n]').forEach(el => { const v = T[el.dataset.i18n]; if (typeof v === 'string') el.textContent = v; });
    build();
    chart = PsyChart.create($('chart'), { labels: T.chart });
    bind();
    fillInputs();
    update();
})();
