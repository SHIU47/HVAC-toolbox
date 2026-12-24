/* =========================================================================
 * Chiller Pump Studio — UI
 * ========================================================================= */
(() => {
    const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh';
    const T = I18N[lang];
    const $ = id => document.getElementById(id);
    const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => (o[k] !== undefined ? o[k] : ''));
    const fmt = (v, d = 2) => (typeof v === 'number' && isFinite(v))
        ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
    const M3H = 3600;
    const fmtMotor = kw => fmt(kw, Number.isInteger(kw) ? 0 : (kw < 1 ? 2 : 1));

    const CW_FACTORS = { centrifugal: 1.15, screw: 1.20, scroll: 1.25, absorption: 1.85, aircooled: 0 };
    const LOOP_COLOR = { chw: '#2563EB', cw: '#059669' };
    const LOOP_3D = {
        chw: { color: 0x3b5bdb, flow: 0x3b82f6, motor: 0x334155 },
        cw: { color: 0x0f9f7a, flow: 0x10b981, motor: 0x334155 }
    };
    const TYPE_UI = {
        end_suction: { grad: 'linear-gradient(135deg,#818CF8,#4F46E5)', svg: '<circle cx="10" cy="13" r="5"/><path d="M15 13h6M10 8V3M2 13h3"/>' },
        close_coupled: { grad: 'linear-gradient(135deg,#60A5FA,#1D4ED8)', svg: '<circle cx="8" cy="14" r="4.5"/><rect x="12.5" y="10" width="9" height="8" rx="1.5"/><path d="M8 9.5V4M14.5 18v3h5v-3"/>' },
        split_case: { grad: 'linear-gradient(135deg,#A78BFA,#6D28D9)', svg: '<rect x="3" y="7" width="12" height="11" rx="2"/><path d="M3 12.5h12M15 12.5h6M9 3v4"/>' },
        inline: { grad: 'linear-gradient(135deg,#38BDF8,#0284C7)', svg: '<path d="M2 16h6M16 16h6"/><circle cx="12" cy="16" r="4"/><rect x="9" y="3" width="6" height="8" rx="1"/>' },
        multistage: { grad: 'linear-gradient(135deg,#F472B6,#DB2777)', svg: '<rect x="8" y="9" width="8" height="12" rx="1"/><path d="M8 13h8M8 17h8"/><rect x="9" y="2" width="6" height="6" rx="1"/>' },
        vertical_turbine: { grad: 'linear-gradient(135deg,#34D399,#059669)', svg: '<rect x="8" y="2" width="8" height="5" rx="1"/><path d="M12 7v11M3 10h18M9 18h6l-1 4h-4z"/>' }
    };

    // ---------- 狀態 ----------
    const DEFAULT = {
        g: { rt: 500, chillerType: 'centrifugal', cwFactor: 1.15 },
        active: 'chw',
        loops: {
            chw: {
                dt: 5, temp: 12, head: 28, headMargin: 5, hStatic: 6,
                pumpType: 'end_suction', duty: 2, standby: 1, rpmMode: 'auto', selPct: 95, effMode: 'auto', effManual: 78,
                vfd: true, speedMode: 'design', speedPct: 100, hours: 6000,
                suction: 'closed', zs: 0, hfs: 0.5, pSuction: 1.5, altitude: 50
            },
            cw: {
                dt: 5, temp: 32, head: 26, headMargin: 5, hStatic: 4,
                pumpType: 'end_suction', duty: 2, standby: 1, rpmMode: 'auto', selPct: 95, effMode: 'auto', effManual: 80,
                vfd: true, speedMode: 'design', speedPct: 100, hours: 6000,
                suction: 'open', zs: 1.5, hfs: 0.8, pSuction: 1.0, altitude: 50
            }
        }
    };
    const STORE = 'chillerPumpStudio.v4';
    const state = (() => {
        const s = JSON.parse(JSON.stringify(DEFAULT));
        try {
            const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
            if (saved) {
                Object.assign(s.g, saved.g || {});
                if (saved.active === 'cw') s.active = 'cw';
                ['chw', 'cw'].forEach(k => Object.assign(s.loops[k], (saved.loops || {})[k] || {}));
            }
        } catch (e) { /* ignore */ }
        return s;
    })();
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } };
    const L = () => state.loops[state.active];
    let chartTab = 'perf';
    let last = {};

    // ---------- i18n ----------
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW';
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const v = T[el.getAttribute('data-i18n')];
        if (typeof v === 'string') el.textContent = v;
    });
    $('notes').innerHTML = T.notes.map(n => `<li><span>${n}</span></li>`).join('');

    // ---------- 泵型卡片 ----------
    $('types').innerHTML = Object.keys(TYPE_UI).map(k => `
        <button type="button" class="type" data-type="${k}" aria-pressed="false">
            <span class="tic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${TYPE_UI[k].svg}</svg></span>
            <span class="tn">${T.types[k][0]}</span>
            <span class="td">${T.types[k][1]}</span>
            <span class="rec" hidden>${T.recommended}</span>
        </button>`).join('');

    // ---------- 輸入繫結 ----------
    function readEl(el) {
        if (el.type === 'checkbox') return el.checked;
        if (el.tagName === 'SELECT') return el.value;
        return parseFloat(el.value);
    }
    function writeEl(el, v) {
        if (el.type === 'checkbox') el.checked = !!v;
        else if (document.activeElement !== el) el.value = (typeof v === 'number' && !isFinite(v)) ? '' : v;
    }
    function fillInputs() {
        document.querySelectorAll('[data-g]').forEach(el => writeEl(el, state.g[el.dataset.g]));
        document.querySelectorAll('[data-l]').forEach(el => writeEl(el, L()[el.dataset.l]));
        $('l-speedRange').value = L().speedPct;
    }
    document.querySelectorAll('[data-g]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        state.g[el.dataset.g] = readEl(el);
        if (el.dataset.g === 'chillerType') {
            state.g.cwFactor = CW_FACTORS[el.value];
            $('g-cwFactor').value = state.g.cwFactor.toFixed(2);
        }
        update();
    }));
    document.querySelectorAll('[data-l]').forEach(el => el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
        L()[el.dataset.l] = readEl(el);
        if (el.dataset.l === 'speedPct' && isFinite(L().speedPct)) $('l-speedRange').value = L().speedPct;
        update();
    }));
    $('l-speedRange').addEventListener('input', e => {
        L().speedPct = parseFloat(e.target.value);
        $('l-speedPct').value = L().speedPct;
        update();
    });
    document.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        L()[seg.dataset.seg] = b.dataset.v;
        update();
    }));
    $('types').addEventListener('click', e => {
        const b = e.target.closest('[data-type]');
        if (!b) return;
        L().pumpType = b.dataset.type;
        if (b.dataset.type === 'vertical_turbine' && L().suction === 'closed') L().suction = 'open';
        update();
    });
    document.querySelectorAll('.loop-btn').forEach(b => b.addEventListener('click', () => {
        state.active = b.dataset.loop;
        fillInputs();
        update();
    }));
    document.querySelector('[data-chart-tab]').addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        chartTab = b.dataset.v;
        document.querySelectorAll('[data-chart-tab] button').forEach(x => x.setAttribute('aria-pressed', x === b));
        if (last.res && last.res.ok) renderPerfChart(last.res);
    });

    // ---------- 3D ----------
    const viewer = Pump3D.create($('v3d'));
    $('btnCut').addEventListener('click', e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', on);
        viewer && viewer.setCutaway(on);
    });
    $('btnSpin').addEventListener('click', e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', on);
        viewer && viewer.setAutoRotate(on);
    });
    $('btnReset').addEventListener('click', () => viewer && viewer.resetView());

    // ---------- 建議泵型 ----------
    function recommend(res, l, loop) {
        const q = res.Qd * M3H, h = res.Hsel;
        if (loop === 'cw' && l.suction === 'open' && l.zs < 0) return 'vertical_turbine';
        if (q > 600) return 'split_case';
        if (q < 40 && h > 45) return 'multistage';
        if (q < 120 && h < 32) return 'inline';
        return 'end_suction';
    }

    // ---------- 主更新 ----------
    function update() {
        save();
        const l = L();
        document.body.classList.toggle('loop-cw', state.active === 'cw');

        // 可見性
        $('wrap-effManual').hidden = l.effMode !== 'manual';
        $('wrap-speed').hidden = !l.vfd;
        $('wrap-speedPct').hidden = l.speedMode !== 'manual';
        $('wrap-open').hidden = l.suction !== 'open';
        $('wrap-closed').hidden = l.suction !== 'closed';
        document.querySelectorAll('[data-seg]').forEach(seg => seg.querySelectorAll('button').forEach(b =>
            b.setAttribute('aria-pressed', l[seg.dataset.seg] === b.dataset.v)));
        document.querySelectorAll('.loop-btn').forEach(b => b.setAttribute('aria-selected', b.dataset.loop === state.active));
        document.querySelectorAll('.type').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === l.pumpType));

        const res = {
            chw: PumpEngine.design(state.g, state.loops.chw, 'chw'),
            cw: PumpEngine.design(state.g, state.loops.cw, 'cw')
        };
        renderSummary(res);
        const r = res[state.active];
        last.res = r;

        // 欄位錯誤
        document.querySelectorAll('.iw').forEach(w => w.classList.remove('invalid'));
        (r.invalid || []).forEach(k => {
            const el = document.querySelector(`[data-l="${k}"]`) || document.querySelector(`[data-g="${k}"]`);
            if (el) el.closest('.iw').classList.add('invalid');
        });

        // 建議標記
        const rec = r.ok && !r.disabled ? recommend(r, l, state.active) : null;
        document.querySelectorAll('.type').forEach(b => { b.querySelector('.rec').hidden = b.dataset.type !== rec; });

        $('emptyState').hidden = !r.disabled;
        $('results').hidden = !!r.disabled || !r.ok;
        $('banner').hidden = r.disabled || r.ok;
        if (!r.ok && !r.disabled) $('banner').textContent = r.noFlow ? T.noFlow : T.invalid;
        if (r.disabled || !r.ok) return;

        renderKpis(r, l);
        renderHQ(r, l);
        renderPerfChart(r);
        render3D(r, l);
        renderChecks(r, l);
        renderPartLoad(r, l);
        renderDatasheet(r, l);
    }

    function renderSummary(res) {
        const e = k => (res[k].ok && !res[k].disabled) ? res[k].elecTot : null;
        const chw = e('chw'), cw = e('cw');
        $('sumChw').textContent = chw === null ? '—' : fmt(chw, 1);
        $('sumCw').textContent = cw === null ? '—' : fmt(cw, 1);
        const tot = (chw || 0) + (cw || 0);
        $('sumTot').textContent = chw === null && cw === null ? '—' : fmt(tot, 1);
        $('sumKwRt').textContent = state.g.rt > 0 && (chw !== null || cw !== null) ? fmt(tot / state.g.rt, 3) : '—';
        ['chw', 'cw'].forEach(k => {
            const el = $(k === 'chw' ? 'lsChw' : 'lsCw');
            const btn = el.closest('.loop-btn');
            const lp = state.loops[k];
            btn.classList.toggle('na', !!res[k].disabled);
            el.textContent = res[k].disabled ? T.loopNA : `${lp.duty}+${lp.standby} · ${e(k) === null ? '—' : fmt(e(k), 1)} kW`;
        });
    }

    // ---------- KPI ----------
    function kpi(cls, icon, title, value, unit, sub) {
        return `<div class="card kpi ${cls}">
            <div class="kh"><span class="ic ${cls === 'hl' ? '' : cls}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>${title}</div>
            <div class="kv">${value}<small>${unit}</small></div>
            <div class="ks">${sub}</div></div>`;
    }
    const IC = {
        flow: '<path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18"/>',
        head: '<path d="M12 20V4M5 11l7-7 7 7"/>',
        speed: '<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/>',
        eta: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
        bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
        motor: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 12h5M7 7V4h5v3"/>',
        drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
    };
    function pill(ok, txtOk, txtBad, lvl = 'fail') {
        return `<span class="pill ${ok ? 'pass' : lvl}">${ok ? txtOk : txtBad}</span>`;
    }
    function renderKpis(r, l) {
        const op = r.op, p = r.pump;
        const qh = op.Q * M3H;
        const npshM = r.npsha - op.npshr;
        const npshOk = r.npsha >= r.npshMarginReq;
        const inPor = op.x >= r.por[0] && op.x <= r.por[1];
        const multi = PumpEngine.TYPES[l.pumpType].multistage;
        $('kpis').innerHTML = [
            kpi('hl', IC.flow, T.kFlow, fmt(qh, 1), 'm³/h', `${fmt(op.Q * 1000, 1)} L/s · ${fmt(qh * PumpEngine.M3H_TO_GPM, 0)} GPM`),
            kpi('indigo', IC.head, T.kHead, fmt(op.H, 1), 'm', `${T.design} ${fmt(r.Hd, 1)} m`),
            kpi('violet', IC.speed, T.kSpeed, fmt(p.rpm * r.r, 0), 'rpm', `${fmt(r.r * 100, 1)}%${multi ? ` · ${p.z} ${T.stage}` : ''} · nq ${fmt(r.nq, 0)}`),
            kpi('emerald', IC.eta, T.kEta, fmt(op.eta * 100, 1), '%', `BEP ${fmt(p.etaBep * 100, 1)}% · ${pill(inPor, fmt(op.x * 100, 0) + '% BEP', fmt(op.x * 100, 0) + '% BEP')}`),
            kpi('pink', IC.bolt, T.kShaft, fmt(op.P, 2), 'kW', `${T.kElec} ${fmt(r.elecPer, 2)} kW`),
            kpi('orange', IC.motor, T.kMotor, fmtMotor(r.motor.kw), 'kW', `IE3 ${fmt(r.motor.eff * 100, 1)}% · ${pill(r.motor.nonOverload, 'Non-OL', 'OL', 'warn')}`),
            kpi('sky', IC.drop, T.kNpsh, fmt(npshM, 2), 'm', `${fmt(r.npsha, 1)} / ${fmt(op.npshr, 1)} m · ${pill(npshOk, 'OK', 'NG')}`),
            kpi('amber', IC.cal, T.kAnnual, fmt(r.annualKWh / 1000, 1), 'MWh', `${T.kElec} ${fmt(r.elecTot, 1)} kW × ${fmt(l.hours, 0)} h`)
        ].join('');
    }

    // ---------- 圖表 ----------
    function legend(host, items) {
        host.innerHTML = items.map(i => {
            const style = i.kind === 'dia' ? `color:${i.color};border-color:${i.color}` : `background:${i.color};color:${i.color}`;
            return `<span><i class="${i.kind || ''}" style="${style}"></i>${i.name}</span>`;
        }).join('');
    }
    function renderHQ(r, l) {
        const p = r.pump, N = r.N, rr = r.r, c = LOOP_COLOR[state.active];
        const pc = r.curves;
        const series = [], leg = [];
        series.push({ name: T.sysCurve, pts: pc.sysPts.map(o => [o.q * M3H, o.h]), color: '#EA580C', width: 2.5, unit: 'm' });
        leg.push({ name: T.sysCurve, color: '#EA580C' });
        if (Math.abs(rr - 1) > 0.005) {
            series.push({ name: `${fill(T.pumpN, { n: N })} ${T.at100}`, pts: pc.s100.map(o => [o.q * N * M3H, o.h]), color: '#94A3B8', dash: '6 5', unit: 'm' });
            leg.push({ name: `${fill(T.pumpN, { n: N })} ${T.at100}`, color: '#94A3B8', kind: 'dash' });
        }
        if (N > 1) {
            series.push({ name: `${T.pump1} ${fill(T.atR, { r: fmt(rr * 100, 0) })}`, pts: pc.sR.map(o => [o.q * M3H, o.h]), color: c, dash: '2 5', width: 2, unit: 'm' });
            leg.push({ name: `${T.pump1} ${fill(T.atR, { r: fmt(rr * 100, 0) })}`, color: c, kind: 'dash' });
        }
        const mainName = `${N > 1 ? fill(T.pumpN, { n: N }) : T.pump1} ${fill(T.atR, { r: fmt(rr * 100, 0) })}`;
        series.push({ name: mainName, pts: pc.sR.map(o => [o.q * N * M3H, o.h]), color: c, width: 3.2, fill: true, unit: 'm' });
        leg.push({ name: mainName, color: c });

        const markers = [
            { x: N * rr * p.Qbep * M3H, y: rr * rr * p.Hbep, color: '#7C3AED', shape: 'ring' },
            { x: r.Qtot * M3H, y: r.Hd, color: '#0F172A', shape: 'diamond' },
            { x: r.op.Qt * M3H, y: r.op.H, color: c, label: `${fmt(r.op.Qt * M3H, 0)} m³/h · ${fmt(r.op.H, 1)} m` }
        ];
        if (r.ro && N > 1) markers.unshift({ x: r.ro.Q * M3H, y: r.ro.H, color: '#DB2777', shape: 'ring' });
        leg.push({ name: T.opPoint, color: c, kind: 'dot' }, { name: T.designPt, color: '#0F172A', kind: 'dia' }, { name: T.bep, color: '#7C3AED', kind: 'dot' });
        if (r.ro && N > 1) leg.push({ name: T.runout, color: '#DB2777', kind: 'dot' });
        leg.push({ name: T.por, color: 'rgba(34,197,94,0.35)', kind: 'dot' });

        PumpChart.render($('chartHQ'), {
            xLabel: T.xTotal, yL: { label: T.yHead }, series, markers,
            xMax: pc.qSysMax * M3H,
            bands: [{ x0: r.por[0] * N * rr * p.Qbep * M3H, x1: r.por[1] * N * rr * p.Qbep * M3H, color: 'rgba(34,197,94,0.08)', label: 'POR' }],
            fmtX: (v, pr) => pr ? v.toFixed(0) : v.toLocaleString()
        });
        legend($('legHQ'), leg);
        $('hqSub').textContent = fill(T.hqSub, { n: N, s: l.standby, rpm: fmt(p.rpm * rr, 0) });
    }

    function renderPerfChart(r) {
        const p = r.pump, rr = r.r, pc = r.curves;
        const xMax = pc.sR[pc.sR.length - 1].q * M3H;
        const qx = o => o.q * M3H;
        const opQ = r.op.Q * M3H;
        const band = [{ x0: r.por[0] * rr * p.Qbep * M3H, x1: r.por[1] * rr * p.Qbep * M3H, color: 'rgba(34,197,94,0.08)', label: 'POR' }];
        let cfg, leg;
        if (chartTab === 'perf') {
            cfg = {
                xLabel: T.xPer, yL: { label: T.yPower }, yR: { label: T.yEta, max: 100, step: 20 }, xMax, bands: band,
                series: [
                    { name: T.eta, pts: pc.sR.map(o => [qx(o), o.eta * 100]), axis: 'R', color: '#7C3AED', width: 3, fill: true, unit: '%' },
                    { name: T.power, pts: pc.sR.map(o => [qx(o), o.P]), color: '#DB2777', width: 3, unit: 'kW' }
                ],
                markers: [
                    { x: opQ, y: r.op.eta * 100, axis: 'R', color: '#7C3AED', label: `${fmt(r.op.eta * 100, 1)}%` },
                    { x: opQ, y: r.op.P, color: '#DB2777', label: `${fmt(r.op.P, 1)} kW` }
                ]
            };
            leg = [{ name: `${T.eta} (%)`, color: '#7C3AED' }, { name: `${T.power} (kW)`, color: '#DB2777' }];
        } else {
            const reqPts = pc.sR.map(o => [qx(o), Math.max(o.npshr * 1.1, o.npshr + 0.6)]);
            cfg = {
                xLabel: T.xPer, yL: { label: T.yNpsh }, xMax, bands: band,
                series: [
                    { name: T.npsha, pts: [[0, r.npsha], [xMax, r.npsha]], color: '#059669', width: 3, unit: 'm' },
                    { name: T.npshreq, pts: reqPts, color: '#D97706', dash: '6 5', width: 2, unit: 'm' },
                    { name: T.npshr, pts: pc.sR.map(o => [qx(o), o.npshr]), color: '#0284C7', width: 3, fill: true, unit: 'm' }
                ],
                markers: [{ x: opQ, y: r.op.npshr, color: '#0284C7', label: `${fmt(r.op.npshr, 2)} m` }]
            };
            leg = [{ name: T.npsha, color: '#059669' }, { name: T.npshreq, color: '#D97706', kind: 'dash' }, { name: T.npshr, color: '#0284C7' }];
        }
        PumpChart.render($('chartP'), cfg);
        legend($('legP'), leg);
    }

    function render3D(r, l) {
        const p = r.pump;
        if (viewer) {
            viewer.setModel(l.pumpType, Object.assign({ stages: p.z }, LOOP_3D[state.active]));
            viewer.setSpeed(p.rpm * r.r);
        }
        const multi = PumpEngine.TYPES[l.pumpType].multistage;
        $('v3dBadges').innerHTML = `<span class="c">${T.types[l.pumpType][0]}</span><span>${fmt(p.rpm * r.r, 0)} rpm</span>${multi ? `<span>${p.z} ${T.stage}</span>` : ''}<span>${fmt(r.op.Q * M3H, 0)} m³/h · ${fmt(r.op.H, 1)} m</span>`;
    }

    // ---------- 檢核 ----------
    const CHK_IC = {
        pass: '<path d="M20 6 9 17l-5-5"/>',
        warn: '<path d="M12 8v5M12 16h.01"/>',
        fail: '<path d="M18 6 6 18M6 6l12 12"/>',
        info: '<path d="M12 11v6M12 7h.01"/>'
    };
    function renderChecks(r, l) {
        const items = [];
        const inPor = r.op.x >= r.por[0] && r.op.x <= r.por[1];
        items.push({ lvl: inPor ? 'pass' : 'fail', t: T.chkPor, d: `${fmt(r.op.x * 100, 0)}% BEP` });
        const npOk = r.npsha >= r.npshMarginReq;
        items.push({ lvl: npOk ? 'pass' : 'fail', t: T.chkNpsh, d: `NPSHa ${fmt(r.npsha, 2)} m ${npOk ? '≥' : '<'} ${fmt(r.npshMarginReq, 2)} m` });
        items.push({ lvl: r.motor.nonOverload ? 'pass' : 'warn', t: T.chkMotor, d: `${fmt(r.motor.kw, 1)} kW ${r.motor.nonOverload ? '≥' : '<'} Pmax ${fmt(r.Pmax, 2)} kW` });
        const nqOk = r.nq >= r.nqRange[0] && r.nq <= r.nqRange[1];
        items.push({ lvl: nqOk ? 'pass' : 'warn', t: T.chkNq, d: `nq ${fmt(r.nq, 1)} (${r.nqRange[0]}–${r.nqRange[1]})` });
        if (l.vfd) items.push({ lvl: r.rReq <= 1.0001 ? 'pass' : 'fail', t: T.chkSpeed, d: `${fmt(r.rReq * 100, 1)}%` });
        const covered = ['wOpPor', 'wNpsh', 'wOverload', 'wNqLow', 'wNqHigh', 'wSpeedOver'];
        r.warnings.filter(w => !covered.includes(w.key)).forEach(w => items.push({ lvl: w.lvl, t: fill(T[w.key], { v: w.v }) }));
        // 涵蓋項目補上說明文字
        r.warnings.filter(w => covered.includes(w.key)).forEach(w => {
            const map = { wOpPor: T.chkPor, wNpsh: T.chkNpsh, wOverload: T.chkMotor, wNqLow: T.chkNq, wNqHigh: T.chkNq, wSpeedOver: T.chkSpeed };
            const it = items.find(i => i.t === map[w.key]);
            if (it) it.d += ` — ${fill(T[w.key], { v: w.v })}`;
        });
        const order = { fail: 0, warn: 1, info: 2, pass: 3 };
        items.sort((a, b) => order[a.lvl] - order[b.lvl]);
        $('checks').innerHTML = items.map(i => `<div class="chk ${i.lvl}">
            <span class="ci"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${CHK_IC[i.lvl]}</svg></span>
            <div><div class="ct">${i.t}</div>${i.d ? `<div class="cd">${i.d}</div>` : ''}</div></div>`).join('');
        const bad = items.filter(i => i.lvl === 'fail' || i.lvl === 'warn').length;
        $('chkSum').innerHTML = bad ? `<span class="pill warn">${fill(T.chkFail, { n: bad })}</span>` : `<span class="pill pass">${fill(T.chkPass, { n: items.length })}</span>`;
    }

    // ---------- 表格 ----------
    function renderPartLoad(r, l) {
        $('plCard').hidden = !l.vfd;
        if (!l.vfd) return;
        const near = r.partLoad.reduce((a, b) => (Math.abs(b.pct - r.r * 100) < Math.abs(a.pct - r.r * 100) ? b : a), r.partLoad[0]);
        $('plTable').innerHTML = `<thead><tr><th>${T.plSpeed}</th><th>${T.plQ}</th><th>${T.plH}</th><th>${T.plEta}</th><th>${T.plP}</th><th>${T.plE}</th><th>${T.plBep}</th></tr></thead><tbody>` +
            r.partLoad.map(o => {
                if (o.none) return `<tr><td><span class="speedbar"><b style="width:${o.pct}%"></b></span>${o.pct}%</td><td colspan="6" style="text-align:center;color:var(--muted)">${T.noFlow}</td></tr>`;
                const ok = o.x >= r.por[0] && o.x <= r.por[1];
                return `<tr class="${o === near ? 'cur' : ''}"><td><span class="speedbar"><b style="width:${o.pct}%"></b></span>${o.pct}%</td>
                    <td>${fmt(o.Qt * M3H, 1)}</td><td>${fmt(o.H, 1)}</td><td>${fmt(o.eta * 100, 1)}</td><td>${fmt(o.P, 2)}</td><td>${fmt(o.elec, 1)}</td>
                    <td><span class="pill ${ok ? 'pass' : 'warn'}">${fmt(o.x * 100, 0)}%</span></td></tr>`;
            }).join('') + '</tbody>';
    }

    function renderDatasheet(r, l) {
        const D = T.ds, p = r.pump, op = r.op;
        const multi = PumpEngine.TYPES[l.pumpType].multistage;
        const q4 = q => `${fmt(q * M3H, 1)} m³/h · ${fmt(q * 1000, 2)} L/s · ${fmt(q * 60000, 0)} LPM · ${fmt(q * M3H * PumpEngine.M3H_TO_GPM, 0)} GPM`;
        const rows = [
            ['g', D.gLoad],
            [D.heat, `${fmt(r.heatKW, 1)} kW (${fmt(r.heatKW / PumpEngine.KW_PER_RT, 1)} RT)`],
            [D.water, `${fmt(r.rho, 1)} kg/m³ · ${fmt(r.cp, 3)} kJ/kg·K @ ${fmt(l.temp, 1)} °C`],
            [D.qTot, q4(r.Qtot)],
            [D.qPer, q4(r.Qd)],
            ['g', D.gPump],
            [D.hd, `${fmt(r.Hd, 1)} m / ${fmt(r.Hsel, 1)} m`],
            [D.bepPt, `${fmt(p.Qbep * M3H, 1)} m³/h · ${fmt(p.Hbep, 1)} m`],
            [D.shutoff, `${fmt(p.Hbep * p.s, 1)} m`],
            [D.nq, `${fmt(r.nq, 1)} (${r.nqRange[0]}–${r.nqRange[1]})`],
            [D.rpmZ, `${p.rpm} rpm${multi ? ` · ${p.z} ${T.stage}` : ''}`],
            [D.etaBep, `${fmt(p.etaBep * 100, 1)}% (${l.effMode === 'manual' ? D.cat : D.est})`],
            ['g', D.gOp],
            [D.op, `${fmt(op.Q * M3H, 1)} m³/h · ${fmt(op.H, 1)} m @ ${fmt(r.r * 100, 1)}%`],
            [D.opEta, `${fmt(op.eta * 100, 1)}% · ${fmt(op.P, 2)} kW`],
            [D.op100, r.op100 ? `${fmt(r.op100.Q * M3H, 1)} m³/h · ${fmt(r.op100.H, 1)} m · ${fmt(r.op100.P, 2)} kW` : '—'],
            [D.ro, r.ro ? `${fmt(r.ro.Q * M3H, 1)} m³/h · ${fmt(r.ro.H, 1)} m · ${fmt(r.ro.P, 2)} kW` : '—'],
            [D.pmax, `${fmt(r.Pmax, 2)} kW`],
            ['g', D.gMotor],
            [D.mReq, `${fmt(r.motor.req, 2)} kW (SF ${fmt(r.motor.sf, 2)})`],
            [D.mSel, `${fmtMotor(r.motor.kw)} kW · ${fmt(r.motor.eff * 100, 1)}%`],
            [D.elec, `${fmt(r.elecPer, 2)} kW / ${fmt(r.elecTot, 1)} kW`],
            [D.w2w, `${fmt(r.wireToWater * 100, 1)}%`],
            [D.annual, `${fmt(r.annualKWh, 0)} kWh`],
            ['g', D.gNpsh],
            [D.npsha, `${fmt(r.npsha, 2)} m (${fmt(r.pAtm, 1)} kPa / ${fmt(r.pv, 2)} kPa)`],
            [D.npshr, `${fmt(op.npshr, 2)} m / ${fmt(r.npshMarginReq, 2)} m`]
        ];
        const groups = [];
        rows.forEach(rw => { if (rw[0] === 'g') groups.push({ title: rw[1], rows: [] }); else groups[groups.length - 1].rows.push(rw); });
        $('dsGrid').innerHTML = groups.map(g => `<div class="ds-grp"><div class="ds-h">${g.title}</div>` +
            g.rows.map(rw => `<div class="ds-r"><span>${rw[0]}</span><b>${rw[1]}</b></div>`).join('') + '</div>').join('');
    }

    // 圖表隨容器寬度重繪
    let rt;
    new ResizeObserver(() => {
        clearTimeout(rt);
        rt = setTimeout(() => { if (last.res && last.res.ok && !last.res.disabled) { renderHQ(last.res, L()); renderPerfChart(last.res); } }, 120);
    }).observe($('chartHQ'));

    fillInputs();
    update();
})();
