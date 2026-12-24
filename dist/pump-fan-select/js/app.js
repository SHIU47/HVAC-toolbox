/* =========================================================================
 * 水泵／風機選型工作室 — UI
 * 水泵：PumpEngine.design(…, 'gen') 直接流量模式；風機：FanEngine.design
 * ========================================================================= */
(() => {
    const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh';
    const T = I18N_PF[lang];          // 本工具
    const PT = I18N[lang];            // chiller-pump 水泵文字
    const $ = id => document.getElementById(id);
    const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => (o[k] !== undefined ? o[k] : ''));
    const fmt = (v, d = 2) => (typeof v === 'number' && isFinite(v))
        ? (Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
    const fmtMotor = kw => fmt(kw, Number.isInteger(kw) ? 0 : (kw < 1 ? 2 : 1));
    const M3H = 3600;
    const PUMP_C = '#2563EB', FAN_C = '#0D9488';

    // ---------- 狀態 ----------
    const DEFAULT = {
        mode: 'pump',
        pump: {
            flow: 300, flowUnit: 'm3h', temp: 12, head: 30, headMargin: 5, hStatic: 5,
            pumpType: 'end_suction', duty: 2, standby: 1, rpmMode: 'auto', selPct: 95, effMode: 'auto', effManual: 78,
            vfd: true, speedMode: 'design', speedPct: 100, hours: 6000,
            suction: 'closed', zs: 0, hfs: 0.5, pSuction: 1.5, altitude: 0
        },
        fan: {
            flow: 36000, flowUnit: 'cmh', N: 1, T: 20, alt: 0, rh: 50,
            pExt: 500, pInt: 400, margin: 10, pBasis: 'std',
            type: 'af', drive: 'belt', hz: 60, selPct: 95,
            seIn: 'free', seOut: 'd100', seOutElbow: 'none', cIn: 0, cOut: 0,
            control: 'vav', pFix: 150, vfd: true, hours: 8760, price: 4.5,
            profile: [5, 10, 20, 25, 20, 12, 8, 0]
        }
    };
    const STORE = 'pumpFanStudio.v1';
    const state = (() => {
        const s = JSON.parse(JSON.stringify(DEFAULT));
        try {
            const sv = JSON.parse(localStorage.getItem(STORE) || 'null');
            if (sv) {
                if (sv.mode === 'fan') s.mode = 'fan';
                Object.assign(s.pump, sv.pump || {});
                Object.assign(s.fan, sv.fan || {});
                if (!Array.isArray(s.fan.profile) || s.fan.profile.length !== 8) s.fan.profile = DEFAULT.fan.profile.slice();
            }
        } catch (e) { /* ignore */ }
        return s;
    })();
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } };

    // ---------- 單位 ----------
    const PUMP_UNITS = { m3h: ['m³/h', 1], ls: ['L/s', 3.6], gpm: ['GPM', 1 / PumpEngine.M3H_TO_GPM] };      // → m³/h
    const FAN_UNITS = { cmh: ['CMH', 1], cfm: ['CFM', 1.69901], m3s: ['m³/s', 3600] };                         // → CMH
    const STEP = {
        pump: { flow: { m3h: 10, ls: 1, gpm: 50 }, temp: 1, head: 1, headMargin: 1, hStatic: 0.5, duty: 1, standby: 1, selPct: 1, effManual: 1, speedPct: 1, hours: 100, zs: 0.1, hfs: 0.1, pSuction: 0.1, altitude: 10 },
        fan: { flow: { cmh: 1000, cfm: 500, m3s: 0.5 }, N: 1, T: 1, alt: 10, rh: 5, pExt: 25, pInt: 25, margin: 1, selPct: 1, cIn: 0.05, cOut: 0.05, pFix: 25, hours: 100, price: 0.1 }
    };
    const MIN0 = new Set(['flow', 'head', 'headMargin', 'hStatic', 'standby', 'hours', 'hfs', 'pSuction', 'rh', 'pExt', 'pInt', 'margin', 'cIn', 'cOut', 'pFix', 'price']);
    const MIN1 = new Set(['duty', 'N']);
    const stepOf = (sc, k) => { const s = STEP[sc][k]; return typeof s === 'object' ? s[state[sc].flowUnit] : (s || 1); };

    // ---------- HTML 產生器 ----------
    const spin = (sc, k) => `<div class="spin"><button type="button" tabindex="-1" data-spin="${sc}.${k}" data-dir="1" aria-label="+"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M1 7 5 3l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" tabindex="-1" data-spin="${sc}.${k}" data-dir="-1" aria-label="−"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
    const num = (sc, k, label, unit, hint, extra = '') => `<div class="field" id="w-${sc}-${k}"><label for="f-${sc}-${k}">${label}</label>
        <div class="iw"><input id="f-${sc}-${k}" data-s="${sc}" data-k="${k}" type="number" step="any" inputmode="decimal">${unit ? `<span class="u">${unit}</span>` : ''}${spin(sc, k)}${extra}</div>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
    const sel = (sc, k, label, opts, hint) => `<div class="field" id="w-${sc}-${k}"><label for="f-${sc}-${k}">${label}</label>
        <div class="iw"><select id="f-${sc}-${k}" data-s="${sc}" data-k="${k}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
    const seg = (sc, k, opts) => `<div class="seg" data-seg="${sc}.${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;
    const toggle = (sc, k, title, sub) => `<div class="toggle" id="w-${sc}-${k}"><div><div class="tt">${title}</div><div class="ts">${sub}</div></div>
        <label class="sw"><input type="checkbox" data-s="${sc}" data-k="${k}" aria-label="${title}"><span></span></label></div>`;
    const unitSel = (sc, units) => `<select class="unit-sel" data-s="${sc}" data-k="flowUnit" aria-label="unit">${Object.keys(units).map(u => `<option value="${u}">${units[u][0]}</option>`).join('')}</select>`;
    const sec = (title, body, id) => `<div class="panel-sec"${id ? ` id="${id}"` : ''}><div class="sec-h"><span class="dot"></span><span>${title}</span></div>${body}</div>`;
    const tic = svg => `<span class="tic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svg}</svg></span>`;

    const PUMP_SVG = {
        end_suction: '<circle cx="10" cy="13" r="5"/><path d="M15 13h6M10 8V3M2 13h3"/>',
        close_coupled: '<circle cx="8" cy="14" r="4.5"/><rect x="12.5" y="10" width="9" height="8" rx="1.5"/><path d="M8 9.5V4M14.5 18v3h5v-3"/>',
        split_case: '<rect x="3" y="7" width="12" height="11" rx="2"/><path d="M3 12.5h12M15 12.5h6M9 3v4"/>',
        inline: '<path d="M2 16h6M16 16h6"/><circle cx="12" cy="16" r="4"/><rect x="9" y="3" width="6" height="8" rx="1"/>',
        multistage: '<rect x="8" y="9" width="8" height="12" rx="1"/><path d="M8 13h8M8 17h8"/><rect x="9" y="2" width="6" height="6" rx="1"/>',
        vertical_turbine: '<rect x="8" y="2" width="8" height="5" rx="1"/><path d="M12 7v11M3 10h18M9 18h6l-1 4h-4z"/>'
    };
    const FAN_SVG = {
        fc: '<path d="M12 3a9 9 0 1 0 9 9h-4"/><circle cx="12" cy="12" r="3"/><path d="M17 12V5h4"/>',
        bc: '<path d="M12 3a9 9 0 1 0 9 9h-4"/><path d="M12 7l2 5M8 10l4 2M10 16l2-4"/>',
        af: '<path d="M12 3a9 9 0 1 0 9 9h-4"/><path d="M9 9c2 0 4 1 5 3M8 14c2 1 4 1 6-1"/>',
        plug: '<rect x="3" y="3" width="18" height="18" rx="1"/><circle cx="12" cy="12" r="5"/><path d="M12 7v10M7 12h10"/>',
        tubeaxial: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M12 8v8M9 9l6 6M15 9l-6 6"/>',
        vaneaxial: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M9 8v8M9 9l4 6M13 9l-4 6M16 8v8M18 8v8"/>'
    };

    function buildPump() {
        const P = PT;
        $('panelPump').innerHTML =
            sec(T.secFlow, `
                ${num('pump', 'flow', T.flow, '', '', unitSel('pump', PUMP_UNITS))}
                <div class="f2">${num('pump', 'temp', T.temp, '°C')}${num('pump', 'head', T.head, 'm')}</div>
                <div class="f2">${num('pump', 'headMargin', T.headMargin, '%')}${num('pump', 'hStatic', T.hStatic, 'm')}</div>
                <span class="hint">${T.hStaticHint}</span>`) +
            sec(P.secPump, `
                <div class="types" id="pumpTypes">${Object.keys(PUMP_SVG).map(k => `<button type="button" class="type" data-type="${k}">${tic(PUMP_SVG[k])}<span class="tn">${P.types[k][0]}</span><span class="td">${P.types[k][1]}</span></button>`).join('')}</div>
                <div class="f2">${num('pump', 'duty', P.duty, T.unitSet)}${num('pump', 'standby', P.standby, T.unitSet)}</div>
                <div class="f2">${sel('pump', 'rpmMode', P.rpm, [['auto', P.rpmAuto], ['3500', '3500 rpm · 2P'], ['1750', '1750 rpm · 4P'], ['1160', '1160 rpm · 6P']])}${num('pump', 'selPct', P.selPct, '%')}</div>
                <div class="field"><span class="lbl">${P.effMode}</span>${seg('pump', 'effMode', [['auto', P.effAuto], ['manual', P.effManual]])}</div>
                ${num('pump', 'effManual', P.effManual, '%')}`) +
            sec(P.secOp, `
                ${toggle('pump', 'vfd', P.vfd, P.vfdHint)}
                <div class="field" id="w-pump-speedMode">${seg('pump', 'speedMode', [['design', P.spDesign], ['manual', P.spManual]])}</div>
                ${num('pump', 'speedPct', P.kVfd, '%')}
                ${num('pump', 'hours', P.hours, 'h/yr')}`) +
            sec(P.secSuction, `
                ${seg('pump', 'suction', [['open', P.sucOpen], ['closed', P.sucClosed]])}
                <div class="f2" id="w-pump-open">${num('pump', 'zs', P.zs, 'm')}${num('pump', 'hfs', P.hfs, 'm')}</div>
                ${num('pump', 'pSuction', P.pSuction, 'bar g')}
                ${num('pump', 'altitude', P.altitude, 'm')}`);
    }

    function buildFan() {
        const seInKeys = Object.keys(FanEngine.SE_IN);
        $('panelFan').innerHTML =
            sec(T.secAir, `
                ${num('fan', 'flow', T.fanFlow, '', '', unitSel('fan', FAN_UNITS))}
                <div class="f2">${num('fan', 'N', T.N, T.unitSet)}${num('fan', 'T', T.airT, '°C')}</div>
                <div class="f2">${num('fan', 'alt', T.alt, 'm')}${num('fan', 'rh', T.rh, '%')}</div>
                <span class="hint" id="rhoHint"></span>`) +
            sec(T.secPress, `
                ${num('fan', 'pExt', T.pExt, 'Pa')}
                <div class="f2">${num('fan', 'pInt', T.pInt, 'Pa')}${num('fan', 'margin', T.margin, '%')}</div>
                <div class="field"><span class="lbl">${T.pBasis}</span>${seg('fan', 'pBasis', [['std', T.pbStd], ['act', T.pbAct]])}<span class="hint">${T.pbHint}</span></div>`) +
            sec(T.secFan, `
                <div class="types" id="fanTypes">${Object.keys(FAN_SVG).map(k => `<button type="button" class="type" data-ftype="${k}">${tic(FAN_SVG[k])}<span class="tn">${T.fanTypes[k][0]}</span><span class="td">${T.fanTypes[k][1]}</span></button>`).join('')}</div>
                <div class="field"><span class="lbl">${T.drive}</span><div id="driveSeg"></div></div>
                <div class="f2">${sel('fan', 'hz', T.hz, [['60', '60 Hz'], ['50', '50 Hz']])}${num('fan', 'selPct', T.selPct, '%')}</div>`) +
            sec(T.secSE, `
                ${sel('fan', 'seIn', T.seIn, seInKeys.map(k => [k, T.seInOpt[k]]))}
                ${sel('fan', 'seOut', T.seOut, Object.keys(FanEngine.SE_OUT).filter(k => k !== 'plenum').map(k => [k, T.seOutOpt[k]]))}
                ${sel('fan', 'seOutElbow', T.seOutElbow, Object.keys(FanEngine.SE_OUT_ELBOW).map(k => [k, T.seElbOpt[k]]))}
                <div class="f2">${num('fan', 'cIn', T.cIn, '× Pv')}${num('fan', 'cOut', T.cOut, '× Pv')}</div>
                <span class="hint">${T.seHint}</span>`) +
            sec(T.secCtrl, `
                <div class="field"><span class="lbl">${T.control}</span>${seg('fan', 'control', [['vav', T.cvav], ['cv', T.ccv]])}</div>
                ${num('fan', 'pFix', T.pFix, 'Pa', T.pFixHint)}
                ${toggle('fan', 'vfd', T.vfdCv, T.vfdCvHint)}
                <div class="f2">${num('fan', 'hours', T.hours, 'h/yr')}${num('fan', 'price', T.price, 'NT$/kWh')}</div>
                <div class="field" id="w-fan-profile"><span class="lbl">${T.profile}</span>
                    <div class="prof">${FanEngine.PL_F.map((f, i) => `<label class="pc"><span>${Math.round(f * 100)}%</span><input type="number" step="1" min="0" data-prof="${i}" inputmode="numeric" aria-label="${Math.round(f * 100)}%"></label>`).join('')}</div>
                    <span class="prof-sum" id="profSum"></span></div>`);
    }

    // ---------- 繫結 ----------
    function readEl(el) {
        if (el.type === 'checkbox') return el.checked;
        if (el.tagName === 'SELECT') return el.dataset.k === 'hz' ? parseInt(el.value, 10) : el.value;
        return parseFloat(el.value);
    }
    function fillInputs() {
        document.querySelectorAll('[data-s][data-k]').forEach(el => {
            const v = state[el.dataset.s][el.dataset.k];
            if (el.type === 'checkbox') el.checked = !!v;
            else if (document.activeElement !== el) el.value = (typeof v === 'number' && !isFinite(v)) ? '' : v;
        });
        document.querySelectorAll('[data-prof]').forEach(el => { if (document.activeElement !== el) el.value = state.fan.profile[+el.dataset.prof]; });
    }
    function seDefaults() {
        const f = state.fan, t = FanEngine.TYPES[f.type];
        f.cIn = FanEngine.SE_IN[f.seIn];
        f.cOut = t.housed ? +(FanEngine.SE_OUT[f.seOut] + FanEngine.SE_OUT_ELBOW[f.seOutElbow]).toFixed(2) : 0;
    }
    function bind() {
        document.addEventListener('input', e => {
            const el = e.target;
            if (el.dataset.prof !== undefined) {
                const v = parseFloat(el.value);
                state.fan.profile[+el.dataset.prof] = isFinite(v) ? v : 0;
                return update();
            }
            if (!el.dataset.s || el.tagName === 'SELECT' || el.type === 'checkbox') return;
            state[el.dataset.s][el.dataset.k] = readEl(el);
            update();
        });
        document.addEventListener('change', e => {
            const el = e.target;
            if (!el.dataset.s || (el.tagName !== 'SELECT' && el.type !== 'checkbox')) return;
            const sc = el.dataset.s, k = el.dataset.k, v = readEl(el);
            if (k === 'flowUnit') {
                // 換單位時保留同一流量
                const U = sc === 'pump' ? PUMP_UNITS : FAN_UNITS;
                const base = state[sc].flow * U[state[sc].flowUnit][1];
                state[sc].flowUnit = v;
                state[sc].flow = +(base / U[v][1]).toPrecision(5);
                $(`f-${sc}-flow`).value = state[sc].flow;
            } else state[sc][k] = v;
            if (sc === 'fan' && ['seIn', 'seOut', 'seOutElbow'].includes(k)) { seDefaults(); fillInputs(); }
            update();
        });
        document.addEventListener('click', e => {
            const sg = e.target.closest('.seg[data-seg] button[data-v]');
            if (sg) {
                const [sc, k] = sg.closest('.seg').dataset.seg.split('.');
                state[sc][k] = sg.dataset.v;
                return update();
            }
            const pt = e.target.closest('[data-type]');
            if (pt) {
                state.pump.pumpType = pt.dataset.type;
                if (pt.dataset.type === 'vertical_turbine' && state.pump.suction === 'closed') state.pump.suction = 'open';
                return update();
            }
            const ft = e.target.closest('[data-ftype]');
            if (ft) {
                const f = state.fan;
                f.type = ft.dataset.ftype;
                const t = FanEngine.TYPES[f.type];
                if (!t.drives.includes(f.drive)) f.drive = t.drives[0];
                // 入口條件：plug 用離牆距離，其他用管路條件
                const isCl = k => k.startsWith('cl');
                if (f.type === 'plug' && !isCl(f.seIn)) f.seIn = 'cl100';
                if (f.type !== 'plug' && isCl(f.seIn)) f.seIn = 'free';
                seDefaults();
                fillInputs();
                return update();
            }
            const dv = e.target.closest('[data-drive]');
            if (dv) { state.fan.drive = dv.dataset.drive; return update(); }
            const md = e.target.closest('#modeSeg button[data-v]');
            if (md) { state.mode = md.dataset.v; fillInputs(); return update(); }
            const tb = e.target.closest('#tabB button[data-v]');
            if (tb) { tabB[state.mode] = tb.dataset.v; return update(); }
        });

        // ▲▼：長按連續、鍵盤 ↑↓（Shift ×10）
        let holdT = null;
        const stopHold = () => { clearTimeout(holdT); holdT = null; };
        document.addEventListener('pointerdown', e => {
            const b = e.target.closest('button[data-spin]');
            if (!b) return;
            e.preventDefault();
            const [sc, k] = b.dataset.spin.split('.');
            const go = () => stepField(sc, k, +b.dataset.dir);
            go();
            stopHold();
            const repeat = d => { holdT = setTimeout(() => { go(); repeat(60); }, d); };
            repeat(400);
            b.addEventListener('pointerleave', stopHold, { once: true });
        });
        ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, stopHold));
        window.addEventListener('blur', stopHold);
        document.addEventListener('keydown', e => {
            const el = e.target.closest('input[data-s][data-k]');
            if (!el || el.type !== 'number' || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            stepField(el.dataset.s, el.dataset.k, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
        });
    }
    function stepField(sc, k, dir) {
        const el = $(`f-${sc}-${k}`);
        const step = stepOf(sc, k);
        const cur = parseFloat(el.value);
        const base = isFinite(cur) ? cur : 0;
        const dec = Math.max((String(step).split('.')[1] || '').length, (String(base).split('.')[1] || '').length);
        let v = +(base + dir * step).toFixed(Math.min(dec, 4));
        if (MIN0.has(k)) v = Math.max(0, v);
        if (MIN1.has(k)) v = Math.max(1, Math.round(v));
        if (k === 'rh' || k === 'selPct' && v > 130) v = Math.min(k === 'rh' ? 100 : 130, v);
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // ---------- 3D ----------
    const pumpView = Pump3D.create($('v3dPump'));
    const fanView = Fan3D.create($('v3dFan'));
    const view = () => state.mode === 'pump' ? pumpView : fanView;
    $('btnCut').addEventListener('click', e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', on);
        [pumpView, fanView].forEach(v => v && v.setCutaway(on));
    });
    $('btnSpin').addEventListener('click', e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', on);
        [pumpView, fanView].forEach(v => v && v.setAutoRotate(on));
    });
    $('btnReset').addEventListener('click', () => view() && view().resetView());

    // ---------- 共用渲染 ----------
    const IC = {
        flow: '<path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18"/>',
        head: '<path d="M12 20V4M5 11l7-7 7 7"/>',
        speed: '<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/>',
        eta: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
        bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
        motor: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 12h5M7 7V4h5v3"/>',
        drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        dia: '<circle cx="12" cy="12" r="9"/><path d="M5.6 18.4 18.4 5.6"/>'
    };
    const kpi = (cls, icon, title, value, unit, sub) => `<div class="card kpi ${cls}">
        <div class="kh"><span class="ic ${cls === 'hl' ? '' : cls}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>${title}</div>
        <div class="kv">${value}<small>${unit}</small></div><div class="ks">${sub}</div></div>`;
    const pill = (ok, a, b, lvl = 'fail') => `<span class="pill ${ok ? 'pass' : lvl}">${ok ? a : b}</span>`;
    function legend(host, items) {
        host.innerHTML = items.map(i => {
            const style = i.kind === 'dia' ? `color:${i.color};border-color:${i.color}` : `background:${i.color};color:${i.color}`;
            return `<span><i class="${i.kind || ''}" style="${style}"></i>${i.name}</span>`;
        }).join('');
    }
    const CHK_IC = { pass: '<path d="M20 6 9 17l-5-5"/>', warn: '<path d="M12 8v5M12 16h.01"/>', fail: '<path d="M18 6 6 18M6 6l12 12"/>', info: '<path d="M12 11v6M12 7h.01"/>' };
    function renderCheckList(items) {
        const order = { fail: 0, warn: 1, info: 2, pass: 3 };
        items.sort((a, b) => order[a.lvl] - order[b.lvl]);
        $('checks').innerHTML = items.map(i => `<div class="chk ${i.lvl}">
            <span class="ci"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${CHK_IC[i.lvl]}</svg></span>
            <div><div class="ct">${i.t}</div>${i.d ? `<div class="cd">${i.d}</div>` : ''}</div></div>`).join('');
        const bad = items.filter(i => i.lvl === 'fail' || i.lvl === 'warn').length;
        $('chkSum').innerHTML = bad ? `<span class="pill warn">${fill(PT.chkFail, { n: bad })}</span>` : `<span class="pill pass">${fill(PT.chkPass, { n: items.length })}</span>`;
    }
    function renderDs(rows) {
        const groups = [];
        rows.forEach(rw => { if (rw[0] === 'g') groups.push({ title: rw[1], rows: [] }); else groups[groups.length - 1].rows.push(rw); });
        $('dsGrid').innerHTML = groups.map(g => `<div class="ds-grp"><div class="ds-h">${g.title}</div>` +
            g.rows.map(rw => `<div class="ds-r"><span>${rw[0]}</span><b>${rw[1]}</b></div>`).join('') + '</div>').join('');
    }
    function setTabs(opts, cur) {
        $('tabB').hidden = !opts;
        if (opts) $('tabB').innerHTML = opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('');
    }
    function setSum(shaft, motor, elec, annual) {
        $('sumShaft').textContent = fmt(shaft, 1);
        $('sumMotor').textContent = motor;
        $('sumElec').textContent = fmt(elec, 1);
        $('sumAnnual').textContent = fmt(annual / 1000, 1);
    }
    const tabB = { pump: 'perf', fan: 'perf' };
    let last = null;

    // ---------- 主更新 ----------
    function update() {
        save();
        const fanMode = state.mode === 'fan';
        document.body.classList.toggle('mode-fan', fanMode);
        document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === state.mode));
        $('panelPump').hidden = fanMode;
        $('panelFan').hidden = !fanMode;
        $('v3dPump').hidden = fanMode;
        $('v3dFan').hidden = !fanMode;
        $('fanRow').hidden = !fanMode;
        document.querySelectorAll('.seg[data-seg]').forEach(sg => {
            const [sc, k] = sg.dataset.seg.split('.');
            sg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', state[sc][k] === b.dataset.v));
        });
        document.querySelectorAll('.iw').forEach(w => w.classList.remove('invalid'));
        $('t3d').textContent = fanMode ? T.v3dFan : PT.v3dTitle;
        $('tCut').textContent = PT.cut;
        $('tSpin').textContent = PT.spin;
        $('tChk').textContent = PT.chkTitle;
        $('tDs').textContent = PT.dsTitle;
        $('tNotes').textContent = PT.notesTitle;
        if (fanMode) updateFan(); else updatePump();
    }
    function showInvalid(sc, keys, msg) {
        (keys || []).forEach(k => {
            const map = { qDirect: 'flow', flow: 'flow' };
            const el = $(`f-${sc}-${map[k] || k}`);
            if (el) el.closest('.iw').classList.add('invalid');
        });
        $('banner').hidden = false;
        $('banner').textContent = msg;
        $('results').hidden = true;
    }

    // =====================================================================
    // 水泵
    // =====================================================================
    function updatePump() {
        const s = state.pump;
        $('w-pump-effManual').hidden = s.effMode !== 'manual';
        $('w-pump-speedMode').hidden = !s.vfd;
        $('w-pump-speedPct').hidden = !s.vfd || s.speedMode !== 'manual';
        $('w-pump-open').hidden = s.suction !== 'open';
        $('w-pump-pSuction').hidden = s.suction !== 'closed';
        document.querySelectorAll('#pumpTypes .type').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === s.pumpType));

        const L = Object.assign({}, s, { qDirect: s.flow * PUMP_UNITS[s.flowUnit][1] });
        const r = PumpEngine.design({}, L, 'gen');
        last = { mode: 'pump', r, s };
        if (!r.ok) return showInvalid('pump', r.invalid, r.noFlow ? PT.noFlow : PT.invalid);
        $('banner').hidden = true;
        $('results').hidden = false;

        setSum(r.op.P * r.N, `${r.N}×${fmtMotor(r.motor.kw)}`, r.elecTot, r.annualKWh);
        pumpKpis(r, s);
        pumpHQ(r, s);
        setTabs([['perf', PT.tabPerf], ['npsh', 'NPSH']], tabB.pump);
        pumpPerf(r);
        if (pumpView) { pumpView.setModel(s.pumpType, { stages: r.pump.z, color: 0x3b5bdb, flow: 0x3b82f6, motor: 0x334155 }); pumpView.setSpeed(r.pump.rpm * r.r); }
        const multi = PumpEngine.TYPES[s.pumpType].multistage;
        $('v3dBadges').innerHTML = `<span class="c">${PT.types[s.pumpType][0]}</span><span>${fmt(r.pump.rpm * r.r, 0)} rpm</span>${multi ? `<span>${r.pump.z} ${PT.stage}</span>` : ''}<span>${fmt(r.op.Q * M3H, 0)} m³/h · ${fmt(r.op.H, 1)} m</span>`;
        pumpChecks(r, s);
        pumpPartLoad(r, s);
        pumpDs(r, s);
        $('notes').innerHTML = [T.pumpNote0, ...PT.notes.slice(1)].map(n => `<li><span>${n}</span></li>`).join('');
    }

    function pumpKpis(r, s) {
        const op = r.op, p = r.pump, qh = op.Q * M3H;
        const npshOk = r.npsha >= r.npshMarginReq;
        const inPor = op.x >= r.por[0] && op.x <= r.por[1];
        const multi = PumpEngine.TYPES[s.pumpType].multistage;
        $('kpis').innerHTML = [
            kpi('hl', IC.flow, PT.kFlow, fmt(qh, 1), 'm³/h', `${fmt(op.Q * 1000, 1)} L/s · ${fmt(qh * PumpEngine.M3H_TO_GPM, 0)} GPM`),
            kpi('indigo', IC.head, PT.kHead, fmt(op.H, 1), 'm', `${PT.design} ${fmt(r.Hd, 1)} m`),
            kpi('violet', IC.speed, PT.kSpeed, fmt(p.rpm * r.r, 0), 'rpm', `${fmt(r.r * 100, 1)}%${multi ? ` · ${p.z} ${PT.stage}` : ''} · nq ${fmt(r.nq, 0)}`),
            kpi('emerald', IC.eta, PT.kEta, fmt(op.eta * 100, 1), '%', `BEP ${fmt(p.etaBep * 100, 1)}% · ${pill(inPor, fmt(op.x * 100, 0) + '% BEP', fmt(op.x * 100, 0) + '% BEP')}`),
            kpi('pink', IC.bolt, PT.kShaft, fmt(op.P, 2), 'kW', `${PT.kElec} ${fmt(r.elecPer, 2)} kW`),
            kpi('orange', IC.motor, PT.kMotor, fmtMotor(r.motor.kw), 'kW', `IE3 ${fmt(r.motor.eff * 100, 1)}% · ${pill(r.motor.nonOverload, 'Non-OL', 'OL', 'warn')}`),
            kpi('sky', IC.drop, PT.kNpsh, fmt(r.npsha - op.npshr, 2), 'm', `${fmt(r.npsha, 1)} / ${fmt(op.npshr, 1)} m · ${pill(npshOk, 'OK', 'NG')}`),
            kpi('amber', IC.cal, PT.kAnnual, fmt(r.annualKWh / 1000, 1), 'MWh', `${PT.kElec} ${fmt(r.elecTot, 1)} kW × ${fmt(s.hours, 0)} h`)
        ].join('');
    }

    function pumpHQ(r, s) {
        const p = r.pump, N = r.N, rr = r.r, c = PUMP_C, pc = r.curves;
        const series = [], leg = [];
        series.push({ name: PT.sysCurve, pts: pc.sysPts.map(o => [o.q * M3H, o.h]), color: '#EA580C', width: 2.5, unit: 'm' });
        leg.push({ name: PT.sysCurve, color: '#EA580C' });
        if (Math.abs(rr - 1) > 0.005) {
            series.push({ name: `${fill(PT.pumpN, { n: N })} ${PT.at100}`, pts: pc.s100.map(o => [o.q * N * M3H, o.h]), color: '#94A3B8', dash: '6 5', unit: 'm' });
            leg.push({ name: `${fill(PT.pumpN, { n: N })} ${PT.at100}`, color: '#94A3B8', kind: 'dash' });
        }
        if (N > 1) {
            series.push({ name: `${PT.pump1} ${fill(PT.atR, { r: fmt(rr * 100, 0) })}`, pts: pc.sR.map(o => [o.q * M3H, o.h]), color: c, dash: '2 5', width: 2, unit: 'm' });
            leg.push({ name: `${PT.pump1} ${fill(PT.atR, { r: fmt(rr * 100, 0) })}`, color: c, kind: 'dash' });
        }
        const mainName = `${N > 1 ? fill(PT.pumpN, { n: N }) : PT.pump1} ${fill(PT.atR, { r: fmt(rr * 100, 0) })}`;
        series.push({ name: mainName, pts: pc.sR.map(o => [o.q * N * M3H, o.h]), color: c, width: 3.2, fill: true, unit: 'm' });
        leg.push({ name: mainName, color: c });
        const markers = [
            { x: N * rr * p.Qbep * M3H, y: rr * rr * p.Hbep, color: '#7C3AED', shape: 'ring' },
            { x: r.Qtot * M3H, y: r.Hd, color: '#0F172A', shape: 'diamond' },
            { x: r.op.Qt * M3H, y: r.op.H, color: c, label: `${fmt(r.op.Qt * M3H, 0)} m³/h · ${fmt(r.op.H, 1)} m` }
        ];
        if (r.ro && N > 1) markers.unshift({ x: r.ro.Q * M3H, y: r.ro.H, color: '#DB2777', shape: 'ring' });
        leg.push({ name: PT.opPoint, color: c, kind: 'dot' }, { name: PT.designPt, color: '#0F172A', kind: 'dia' }, { name: PT.bep, color: '#7C3AED', kind: 'dot' });
        if (r.ro && N > 1) leg.push({ name: PT.runout, color: '#DB2777', kind: 'dot' });
        leg.push({ name: PT.por, color: 'rgba(34,197,94,0.35)', kind: 'dot' });
        PumpChart.render($('chartA'), {
            xLabel: PT.xTotal, yL: { label: PT.yHead }, series, markers, xMax: pc.qSysMax * M3H,
            bands: [{ x0: r.por[0] * N * rr * p.Qbep * M3H, x1: r.por[1] * N * rr * p.Qbep * M3H, color: 'rgba(34,197,94,0.08)', label: 'POR' }],
            fmtX: (v, pr) => pr ? v.toFixed(0) : v.toLocaleString()
        });
        legend($('legA'), leg);
        $('tA').textContent = PT.chHQ;
        $('sA').textContent = fill(PT.hqSub, { n: N, s: s.standby, rpm: fmt(p.rpm * rr, 0) });
    }

    function pumpPerf(r) {
        const p = r.pump, rr = r.r, pc = r.curves;
        const xMax = pc.sR[pc.sR.length - 1].q * M3H;
        const qx = o => o.q * M3H, opQ = r.op.Q * M3H;
        const band = [{ x0: r.por[0] * rr * p.Qbep * M3H, x1: r.por[1] * rr * p.Qbep * M3H, color: 'rgba(34,197,94,0.08)', label: 'POR' }];
        let cfg, leg;
        if (tabB.pump === 'perf') {
            cfg = {
                xLabel: PT.xPer, yL: { label: PT.yPower }, yR: { label: PT.yEta, max: 100, step: 20 }, xMax, bands: band,
                series: [
                    { name: PT.eta, pts: pc.sR.map(o => [qx(o), o.eta * 100]), axis: 'R', color: '#7C3AED', width: 3, fill: true, unit: '%' },
                    { name: PT.power, pts: pc.sR.map(o => [qx(o), o.P]), color: '#DB2777', width: 3, unit: 'kW' }
                ],
                markers: [
                    { x: opQ, y: r.op.eta * 100, axis: 'R', color: '#7C3AED', label: `${fmt(r.op.eta * 100, 1)}%` },
                    { x: opQ, y: r.op.P, color: '#DB2777', label: `${fmt(r.op.P, 1)} kW` }
                ]
            };
            leg = [{ name: `${PT.eta} (%)`, color: '#7C3AED' }, { name: `${PT.power} (kW)`, color: '#DB2777' }];
        } else {
            cfg = {
                xLabel: PT.xPer, yL: { label: PT.yNpsh }, xMax, bands: band,
                series: [
                    { name: PT.npsha, pts: [[0, r.npsha], [xMax, r.npsha]], color: '#059669', width: 3, unit: 'm' },
                    { name: PT.npshreq, pts: pc.sR.map(o => [qx(o), Math.max(o.npshr * 1.1, o.npshr + 0.6)]), color: '#D97706', dash: '6 5', width: 2, unit: 'm' },
                    { name: PT.npshr, pts: pc.sR.map(o => [qx(o), o.npshr]), color: '#0284C7', width: 3, fill: true, unit: 'm' }
                ],
                markers: [{ x: opQ, y: r.op.npshr, color: '#0284C7', label: `${fmt(r.op.npshr, 2)} m` }]
            };
            leg = [{ name: PT.npsha, color: '#059669' }, { name: PT.npshreq, color: '#D97706', kind: 'dash' }, { name: PT.npshr, color: '#0284C7' }];
        }
        PumpChart.render($('chartB'), cfg);
        legend($('legB'), leg);
        $('tB').textContent = PT.chPerf;
    }

    function pumpChecks(r, s) {
        const items = [];
        const inPor = r.op.x >= r.por[0] && r.op.x <= r.por[1];
        items.push({ lvl: inPor ? 'pass' : 'fail', t: PT.chkPor, d: `${fmt(r.op.x * 100, 0)}% BEP` });
        const npOk = r.npsha >= r.npshMarginReq;
        items.push({ lvl: npOk ? 'pass' : 'fail', t: PT.chkNpsh, d: `NPSHa ${fmt(r.npsha, 2)} m ${npOk ? '≥' : '<'} ${fmt(r.npshMarginReq, 2)} m` });
        items.push({ lvl: r.motor.nonOverload ? 'pass' : 'warn', t: PT.chkMotor, d: `${fmt(r.motor.kw, 1)} kW ${r.motor.nonOverload ? '≥' : '<'} Pmax ${fmt(r.Pmax, 2)} kW` });
        const nqOk = r.nq >= r.nqRange[0] && r.nq <= r.nqRange[1];
        items.push({ lvl: nqOk ? 'pass' : 'warn', t: PT.chkNq, d: `nq ${fmt(r.nq, 1)} (${r.nqRange[0]}–${r.nqRange[1]})` });
        if (s.vfd) items.push({ lvl: r.rReq <= 1.0001 ? 'pass' : 'fail', t: PT.chkSpeed, d: `${fmt(r.rReq * 100, 1)}%` });
        const covered = { wOpPor: PT.chkPor, wNpsh: PT.chkNpsh, wOverload: PT.chkMotor, wNqLow: PT.chkNq, wNqHigh: PT.chkNq, wSpeedOver: PT.chkSpeed };
        r.warnings.forEach(w => {
            const txt = fill(PT[w.key], { v: w.v });
            const it = covered[w.key] && items.find(i => i.t === covered[w.key]);
            if (it) it.d += ` — ${txt}`; else items.push({ lvl: w.lvl, t: txt });
        });
        renderCheckList(items);
    }

    function pumpPartLoad(r, s) {
        $('plCard').hidden = !s.vfd;
        $('tPLt').textContent = PT.plTitle;
        $('sPLt').textContent = PT.plSub;
        if (!s.vfd) return;
        const near = r.partLoad.reduce((a, b) => (Math.abs(b.pct - r.r * 100) < Math.abs(a.pct - r.r * 100) ? b : a), r.partLoad[0]);
        $('plTable').innerHTML = `<thead><tr><th>${PT.plSpeed}</th><th>${PT.plQ}</th><th>${PT.plH}</th><th>${PT.plEta}</th><th>${PT.plP}</th><th>${PT.plE}</th><th>${PT.plBep}</th></tr></thead><tbody>` +
            r.partLoad.map(o => {
                if (o.none) return `<tr><td><span class="speedbar"><b style="width:${o.pct}%"></b></span>${o.pct}%</td><td colspan="6" style="text-align:center;color:var(--muted)">${PT.noFlow}</td></tr>`;
                const ok = o.x >= r.por[0] && o.x <= r.por[1];
                return `<tr class="${o === near ? 'cur' : ''}"><td><span class="speedbar"><b style="width:${o.pct}%"></b></span>${o.pct}%</td>
                    <td>${fmt(o.Qt * M3H, 1)}</td><td>${fmt(o.H, 1)}</td><td>${fmt(o.eta * 100, 1)}</td><td>${fmt(o.P, 2)}</td><td>${fmt(o.elec, 1)}</td>
                    <td><span class="pill ${ok ? 'pass' : 'warn'}">${fmt(o.x * 100, 0)}%</span></td></tr>`;
            }).join('') + '</tbody>';
    }

    function pumpDs(r, s) {
        const D = PT.ds, p = r.pump, op = r.op;
        const multi = PumpEngine.TYPES[s.pumpType].multistage;
        const q4 = q => `${fmt(q * M3H, 1)} m³/h · ${fmt(q * 1000, 2)} L/s · ${fmt(q * M3H * PumpEngine.M3H_TO_GPM, 0)} GPM`;
        renderDs([
            ['g', D.gLoad],
            [D.water, `${fmt(r.rho, 1)} kg/m³ @ ${fmt(s.temp, 1)} °C`],
            [D.qTot, q4(r.Qtot)],
            [D.qPer, q4(r.Qd)],
            ['g', D.gPump],
            [D.hd, `${fmt(r.Hd, 1)} m / ${fmt(r.Hsel, 1)} m`],
            [D.bepPt, `${fmt(p.Qbep * M3H, 1)} m³/h · ${fmt(p.Hbep, 1)} m`],
            [D.shutoff, `${fmt(p.Hbep * p.s, 1)} m`],
            [D.nq, `${fmt(r.nq, 1)} (${r.nqRange[0]}–${r.nqRange[1]})`],
            [D.rpmZ, `${p.rpm} rpm${multi ? ` · ${p.z} ${PT.stage}` : ''}`],
            [D.etaBep, `${fmt(p.etaBep * 100, 1)}% (${s.effMode === 'manual' ? D.cat : D.est})`],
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
        ]);
    }

    // =====================================================================
    // 風機
    // =====================================================================
    function updateFan() {
        const f = state.fan, t = FanEngine.TYPES[f.type];
        document.querySelectorAll('#fanTypes .type').forEach(b => b.setAttribute('aria-pressed', b.dataset.ftype === f.type));
        $('driveSeg').innerHTML = `<div class="seg">${t.drives.map(d => `<button type="button" data-drive="${d}" aria-pressed="${d === f.drive}">${T.drives[d]}</button>`).join('')}</div>`;
        $('w-fan-hz').hidden = f.drive === 'ec';
        $('w-fan-seOut').hidden = !t.housed;
        $('w-fan-seOutElbow').hidden = !t.housed;
        $('w-fan-cOut').hidden = !t.housed;
        $('w-fan-pFix').hidden = f.control !== 'vav';
        $('w-fan-profile').hidden = f.control !== 'vav';
        $('w-fan-vfd').hidden = f.control === 'vav' || f.drive === 'ec';
        const sumP = f.profile.reduce((a, b) => a + (b > 0 ? b : 0), 0);
        $('profSum').textContent = fill(T.profSum, { v: fmt(sumP, 0) });
        const den = FanEngine.airDensity(f.T, f.alt, f.rh);
        $('rhoHint').textContent = isFinite(den.rho) ? fill(T.rhoOut, { rho: fmt(den.rho, 3), r: fmt(den.rho / FanEngine.RHO_STD, 3) }) : '';

        const g = Object.assign({}, f, { flowCMH: f.flow * FAN_UNITS[f.flowUnit][1], hz: +f.hz });
        const r = FanEngine.design(g);
        last = { mode: 'fan', r, f };
        if (!r.ok) return showInvalid('fan', r.invalid, r.noFit ? T.noFit : T.invalid);
        $('banner').hidden = true;
        $('results').hidden = false;

        const annual = r.energy.base;
        setSum(r.op.P * r.N, `${r.N}×${fmtMotor(r.motor.kw)}`, r.elecTot, annual);
        fanKpis(r, f);
        fanPQ(r, f);
        setTabs(null);
        fanPower(r, f);
        fanPL(r, f);
        fanEnergy(r, f);
        if (fanView) { fanView.setModel(f.type, { drive: r.drive }); fanView.setSpeed(r.nRun); }
        $('v3dBadges').innerHTML = `<span class="c">${T.fanTypes[f.type][0]}</span><span>${T.drives[r.drive]}</span><span>Ø${fmt(r.D * 1000, 0)} mm</span><span>${fmt(r.nRun, 0)} rpm</span><span>${fmt(r.op.Q * M3H, 0)} CMH · ${fmt(r.op.p, 0)} Pa</span>`;
        fanChecks(r, f);
        fanTable(r, f);
        fanDs(r, f);
        $('notes').innerHTML = T.notesFan.map(n => `<li><span>${n}</span></li>`).join('');
    }

    function fanKpis(r, f) {
        const op = r.op, qh = op.Q * M3H;
        const stallOk = op.x >= r.curves.stall;
        const price = f.price;
        $('kpis').innerHTML = [
            kpi('hl', IC.flow, T.kFlowFan, fmt(qh, 0), 'CMH', `${fmt(qh / 1.69901, 0)} CFM · ${fmt(op.Q, 2)} m³/s`),
            kpi('indigo', IC.head, T.kPress, `${fmt(op.p, 0)}<small>/</small>${fmt(op.ps, 0)}`, 'Pa', `${r.staticBasis ? 'static basis' : 'Pv ' + fmt(op.p - op.ps, 0) + ' Pa'} · std ${fmt(r.pStd, 0)} Pa`),
            kpi('violet', IC.speed, T.kSpeedFan, fmt(r.nRun, 0), 'rpm', `${r.drive === 'belt' ? `${T.drives.belt} ${fmt(r.motorRpm, 0)}/${fmt(r.nRun, 0)} = ${fmt(r.ratio, 2)}` : r.drive === 'direct' ? `${T.drives.direct} ${fmt(r.nMax, 0)} rpm` : 'EC'}`),
            kpi('sky', IC.dia, T.kD, fmt(r.D * 1000, 0), 'mm', `tip ${fmt(r.tip, 1)} m/s${r.vOut ? ` · v ${fmt(r.vOut, 1)} m/s` : ''}`),
            kpi('emerald', IC.eta, T.kEtaFan, `${fmt(op.eta * 100, 1)}<small>/</small>${fmt(op.etaS * 100, 1)}`, '%', `${pill(stallOk, fmt(op.x * 100, 0) + '% BEP', fmt(op.x * 100, 0) + '% BEP')}`),
            kpi('pink', IC.bolt, T.kShaft, fmt(op.P, 2), 'kW', `${PT.kElec} ${fmt(r.elecTot, 2)} kW`),
            kpi('orange', IC.motor, T.kMotor, fmtMotor(r.motor.kw), 'kW', `${r.motor.ec ? 'EC' : 'IE3'} ${fmt(r.motor.eff * 100, 1)}% · ${pill(r.motor.nonOverload, 'Non-OL', 'OL', 'warn')}`),
            kpi('amber', IC.cal, T.kAnnual, fmt(r.energy.base / 1000, 1), 'MWh', lang === 'zh' ? `NT$ ${fmt(r.energy.base * price / 10000, 1)} 萬/yr` : `NT$ ${fmt(r.energy.base * price / 1000, 0)}k/yr`)
        ].join('');
    }

    function fanPQ(r, f) {
        const sp = r.curves.speeds, c = FAN_C, Q = q => q * M3H;
        const series = [], leg = [];
        const run = sp[0];
        if (r.hasVfd) sp.slice(1).forEach(o => series.push({ name: fill(T.atR, { r: fmt(o.r * 100, 0) }), pts: o.pts.filter(p => !p.stall).map(p => [Q(p.q), p.p]), color: '#CBD5E1', width: 1.4, unit: 'Pa', noTip: true }));
        series.push({ name: PT.sysCurve, pts: r.curves.sys.map(o => [Q(o.q), o.p]), color: '#EA580C', width: 2.5, unit: 'Pa' });
        series.push({ name: T.stallZone, pts: run.pts.filter((p, i) => p.stall || (i > 0 && run.pts[i - 1].stall)).map(p => [Q(p.q), p.p]), color: c, dash: '4 4', width: 2, unit: 'Pa', noTip: true });
        const stableIdx = run.pts.findIndex(p => !p.stall);
        series.push({ name: `${T.modeFan} ${fill(T.atR, { r: 100 })}`, pts: run.pts.slice(Math.max(0, stableIdx - 1)).map(p => [Q(p.q), p.p]), color: c, width: 3.2, fill: true, unit: 'Pa' });
        leg.push({ name: `${fmt(r.nRun, 0)} rpm`, color: c }, { name: T.stallZone, color: c, kind: 'dash' }, { name: PT.sysCurve, color: '#EA580C' });
        if (r.hasVfd) leg.push({ name: '90–50% rpm', color: '#CBD5E1' });
        const markers = [
            { x: Q(r.fan.Qbep), y: r.fan.pBep, color: '#7C3AED', shape: 'ring' },
            { x: Q(r.Qd), y: r.pReq, color: '#0F172A', shape: 'diamond' },
            { x: Q(r.op.Q), y: r.op.p, color: c, label: `${fmt(Q(r.op.Q), 0)} CMH · ${fmt(r.op.p, 0)} Pa` }
        ];
        leg.push({ name: PT.opPoint, color: c, kind: 'dot' }, { name: PT.designPt, color: '#0F172A', kind: 'dia' }, { name: PT.bep, color: '#7C3AED', kind: 'dot' });
        const xMax = Q(r.fan.Qbep * r.curves.xEnd);
        PumpChart.render($('chartA'), {
            xLabel: T.xFlowFan, yL: { label: T.yP + (r.staticBasis ? ' · static' : ' · total') }, series, markers, xMax,
            bands: [{ x0: 0, x1: Q(r.curves.stall * r.fan.Qbep), color: 'rgba(220,38,38,0.06)', label: T.stallZone }],
            fmtX: (v, pr) => pr ? v.toFixed(0) : v.toLocaleString()
        });
        legend($('legA'), leg);
        $('tA').textContent = T.chPQ;
        $('sA').textContent = `${r.N} × ${T.fanTypes[f.type][0]} · Ø${fmt(r.D * 1000, 0)} mm · ρ ${fmt(r.rho, 3)}`;
    }

    function fanPower(r, f) {
        const t = FanEngine.TYPES[f.type], run = r.curves.speeds[0], Q = q => q * M3H;
        const pv = q => t.housed ? r.rho / 2 * Math.pow(q / (t.aOut * r.D * r.D), 2) : 0;
        const xMax = Q(r.fan.Qbep * r.curves.xEnd);
        const pts = run.pts.filter(p => p.q > 0);
        const series = [
            { name: PT.power, pts: run.pts.map(p => [Q(p.q), p.P]), color: '#DB2777', width: 3, unit: 'kW' },
            { name: `${PT.eta} total`, pts: pts.map(p => [Q(p.q), Math.max(0, p.eta * 100)]), axis: 'R', color: '#7C3AED', width: 3, fill: true, unit: '%' }
        ];
        if (t.housed) series.push({ name: `${PT.eta} static`, pts: pts.map(p => [Q(p.q), Math.max(0, p.q * (p.p - pv(p.q)) / (p.P * 1000) * 100)]), axis: 'R', color: '#A78BFA', dash: '6 4', width: 2, unit: '%' });
        const motorLine = r.motor.kw * (r.drive === 'belt' ? r.beltEff : 1);
        series.push({ name: PT.kMotor, pts: [[0, motorLine], [xMax, motorLine]], color: '#94A3B8', dash: '3 4', width: 1.5, unit: 'kW', noTip: true });
        PumpChart.render($('chartB'), {
            xLabel: T.xFlowFan, yL: { label: T.yW }, yR: { label: T.yEta, max: 100, step: 20 }, xMax, series,
            bands: [{ x0: 0, x1: Q(r.curves.stall * r.fan.Qbep), color: 'rgba(220,38,38,0.06)', label: T.stallZone }],
            markers: [
                { x: Q(r.op.Q), y: r.op.P, color: '#DB2777', label: `${fmt(r.op.P, 2)} kW` },
                { x: Q(r.op.Q), y: r.op.eta * 100, axis: 'R', color: '#7C3AED', label: `${fmt(r.op.eta * 100, 1)}%` }
            ],
            fmtX: (v, pr) => pr ? v.toFixed(0) : v.toLocaleString()
        });
        const leg = [{ name: `${PT.power} (kW)`, color: '#DB2777' }, { name: `${PT.eta} total (%)`, color: '#7C3AED' }];
        if (t.housed) leg.push({ name: `${PT.eta} static (%)`, color: '#A78BFA', kind: 'dash' });
        leg.push({ name: `${PT.kMotor} ${fmtMotor(r.motor.kw)} kW`, color: '#94A3B8', kind: 'dash' });
        legend($('legB'), leg);
        $('tB').textContent = T.chPw;
    }

    function fanPL(r, f) {
        const t = FanEngine.TYPES[f.type];
        const pl = r.partLoad.slice().reverse();
        const pct = row => row.f * 100;
        const series = [
            { name: T.ctrlDamper, pts: pl.map(o => [pct(o), o.damper.elec]), color: '#94A3B8', width: 2.5, unit: 'kW' }
        ];
        if (t.igv) series.push({ name: T.ctrlIgv, pts: pl.map(o => [pct(o), o.igv.elec]), color: '#D97706', width: 2.5, dash: '6 4', unit: 'kW' });
        series.push({ name: T.ctrlVfd, pts: pl.filter(o => !o.vfd.none).map(o => [pct(o), o.vfd.elec]), color: FAN_C, width: 3.2, fill: true, unit: 'kW' });
        const stallV = pl.filter(o => o.vfd.stall);
        PumpChart.render($('chartPL'), {
            xLabel: T.xFlowPct, yL: { label: T.yElec }, series, xMax: 100,
            bands: stallV.length ? [{ x0: 25, x1: Math.max(...stallV.map(pct)) + 5, color: 'rgba(220,38,38,0.06)', label: T.stallZone }] : [],
            markers: [], fmtX: v => v.toFixed(0)
        });
        const leg = [{ name: T.ctrlVfd, color: FAN_C }, { name: T.ctrlDamper, color: '#94A3B8' }];
        if (t.igv) leg.push({ name: T.ctrlIgv, color: '#D97706', kind: 'dash' });
        legend($('legPL'), leg);
        $('tPL').textContent = T.chPL;
        $('sPL').textContent = T.chPLSub;
    }

    function fanEnergy(r, f) {
        const E = r.energy, t = FanEngine.TYPES[f.type];
        const rows = [[T.ctrlVfd, E.vfd, FAN_C, 'vfd'], [T.ctrlDamper, E.damper, '#94A3B8', 'damper']];
        if (t.igv) rows.push([T.ctrlIgv, E.igv, '#D97706', 'igv']);
        const max = Math.max(...rows.map(x => x[1]));
        const worst = rows.reduce((a, b) => b[1] > a[1] ? b : a);
        $('ebars').innerHTML = rows.map(([n, v, c, k]) => {
            const save = worst[1] - v;
            const sub = k === 'vfd' && save > 1 && f.control === 'vav'
                ? fill(T.saveTxt, { x: worst[0], v: fmt(save / 1000, 1), c: lang === 'zh' ? fmt(save * f.price / 10000, 1) : fmt(save * f.price / 1000, 0) })
                : `NT$ ${fmt(v * f.price / (lang === 'zh' ? 10000 : 1000), lang === 'zh' ? 1 : 0)}${lang === 'zh' ? ' 萬' : 'k'}`;
            return `<div class="ebar"><span class="nm">${n}</span><span class="tr"><b style="width:${(v / max * 100).toFixed(1)}%;background:${c}"></b></span><span class="vv">${fmt(v / 1000, 1)} MWh<small>${sub}</small></span></div>`;
        }).join('');
        $('tEn').textContent = T.enTitle;
        $('sEn').textContent = fill(T.enSub, { h: fmt(f.hours, 0), p: fmt(f.price, 2) });
        // 壓力組成
        const ext = f.pExt * (f.pBasis === 'act' ? 1 : r.rho / FanEngine.RHO_STD), int = f.pInt * (f.pBasis === 'act' ? 1 : r.rho / FanEngine.RHO_STD);
        const mar = r.psFix - ext - int;
        const parts = [[T.pcExt, ext, '#2563EB'], [T.pcInt, int, '#0891B2'], [T.pcMargin, mar, '#94A3B8'], [T.pcSeIn, r.se.in, '#D97706'], [T.pcSeOut, r.se.out, '#DC2626']];
        if (!r.staticBasis) parts.push([T.pcPv, r.pvOut, '#7C3AED']);
        const tot = parts.reduce((a, p) => a + Math.max(0, p[1]), 0);
        $('pbar').innerHTML = parts.map(p => `<i style="width:${(Math.max(0, p[1]) / tot * 100).toFixed(2)}%;background:${p[2]}" title="${p[0]}"></i>`).join('');
        $('pleg').innerHTML = parts.map(p => `<span><i style="background:${p[2]}"></i>${p[0]} <b>${fmt(p[1], 0)}</b></span>`).join('') + `<span>= <b>${fmt(tot, 0)} Pa</b></span>`;
        $('tPc').textContent = T.pcTitle;
    }

    function fanChecks(r, f) {
        const W = T.w, items = [];
        const xOk = r.xSel >= 0.8 && r.xSel <= 1.15;
        items.push({ lvl: xOk ? 'pass' : 'warn', t: T.chkBep, d: `${fmt(r.xSel * 100, 0)}% BEP` });
        const stOk = r.op.x >= r.curves.stall;
        items.push({ lvl: stOk ? 'pass' : 'fail', t: T.chkStall, d: `${fmt(r.op.x * 100, 0)}% BEP ≥ ${fmt(r.curves.stall * 100, 0)}%` });
        items.push({ lvl: r.motor.nonOverload ? 'pass' : 'warn', t: T.chkMotorFan, d: `${fmtMotor(r.motor.kw)} kW ${r.motor.nonOverload ? '≥' : '<'} Pmax ${fmt(r.Pmax, 2)} kW` });
        const tipMax = FanEngine.TYPES[f.type].tipMax;
        items.push({ lvl: r.tip <= tipMax ? 'pass' : 'warn', t: T.chkTip, d: `${fmt(r.tip, 1)} m/s (≤ ${tipMax})` });
        if (r.vOut) items.push({ lvl: r.vOut <= 12.5 ? 'pass' : 'warn', t: T.chkOutV, d: `${fmt(r.vOut, 1)} m/s (≤ 12.5)` });
        const seShare = r.se.total / r.psReq;
        items.push({ lvl: seShare <= 0.1 ? 'pass' : 'warn', t: T.chkSE, d: `${fmt(r.se.total, 0)} Pa · ${fmt(seShare * 100, 1)}%` });
        const covered = { wSelBep: T.chkBep, wOpStall: T.chkStall, wOverload: T.chkMotorFan, wTip: T.chkTip, wOutletV: T.chkOutV, wSE: T.chkSE };
        r.warnings.forEach(w => {
            const txt = fill(W[w.key], { v: w.v });
            const it = covered[w.key] && items.find(i => i.t === covered[w.key]);
            if (it) it.d += ` — ${txt}`; else items.push({ lvl: w.lvl, t: txt });
        });
        renderCheckList(items);
    }

    function fanTable(r, f) {
        const t = FanEngine.TYPES[f.type];
        $('plCard').hidden = false;
        $('tPLt').textContent = T.plTbl;
        $('sPLt').textContent = T.chPLSub;
        $('plTable').innerHTML = `<thead><tr><th>${T.plF}</th><th>${T.plQ}</th><th>${T.plPs}</th><th>${T.plSpd}</th><th>${T.plVfd}</th><th>${T.plDamp}</th>${t.igv ? `<th>${T.plIgv}</th>` : ''}<th>${T.plX}</th></tr></thead><tbody>` +
            r.partLoad.map(o => {
                const v = o.vfd;
                return `<tr class="${o.f === 1 ? 'cur' : ''}"><td><span class="speedbar"><b style="width:${o.f * 100}%"></b></span>${fmt(o.f * 100, 0)}%</td>
                    <td>${fmt(o.Qt * M3H, 0)}</td><td>${fmt(o.p, 0)}</td>
                    <td>${v.none ? '—' : fmt(v.r * 100, 1) + '%'}</td><td>${v.none ? '—' : fmt(v.elec, 2)}</td>
                    <td>${fmt(o.damper.elec, 2)}</td>${t.igv ? `<td>${fmt(o.igv.elec, 2)}</td>` : ''}
                    <td>${v.none ? '—' : `<span class="pill ${v.stall ? 'fail' : 'pass'}">${fmt(v.x * 100, 0)}%</span>`}</td></tr>`;
            }).join('') + '</tbody>';
    }

    function fanDs(r, f) {
        const D = T.ds, op = r.op, Q = q => `${fmt(q * M3H, 0)} CMH · ${fmt(q * M3H / 1.69901, 0)} CFM · ${fmt(q, 3)} m³/s`;
        renderDs([
            ['g', D.gAir],
            [D.rho, `${fmt(r.rho, 3)} kg/m³ (${fmt(r.rho / r.rhoStd, 3)} × std) · ${fmt(r.pAtm, 2)} kPa`],
            [D.qTot, Q(r.Qtot)],
            [D.qPer, `${Q(r.Qd)} × ${r.N}`],
            ['g', D.gPress],
            [D.psFix, `${fmt(r.psFix, 0)} Pa`],
            [D.se, `${fmt(r.se.in, 0)} / ${fmt(r.se.out, 0)} Pa (C ${fmt(f.cIn, 2)} / ${fmt(f.cOut, 2)})`],
            [D.pvOut, r.vOut ? `${fmt(r.pvOut, 0)} Pa · ${fmt(r.vOut, 2)} m/s` : '—'],
            [D.pReq, `${fmt(r.pReq, 0)} / ${fmt(r.psReq, 0)} Pa`],
            [D.pStd, `${fmt(r.pStd, 0)} Pa @ 1.204 kg/m³`],
            ['g', D.gFan],
            [D.type, `${T.fanTypes[f.type][0]} · ${T.drives[r.drive]}`],
            [D.D, `${fmt(r.D * 1000, 0)} mm (R20)`],
            [D.n, `${fmt(r.nRun, 0)} rpm`],
            [D.drive, r.drive === 'belt' ? `${r.motorRpm} rpm · ${fmt(r.ratio, 2)} : 1` : r.drive === 'direct' ? `${r.motorRpm} rpm` : 'EC'],
            [D.tip, `${fmt(r.tip, 1)} m/s`],
            [D.sigma, `${fmt(r.sigma, 3)} / ${fmt(r.delta, 2)}`],
            [D.bep, `${fmt(r.fan.Qbep * M3H, 0)} CMH · ${fmt(r.fan.pBep, 0)} Pa`],
            [D.etaBep, `${fmt(r.fan.etaBep * 100, 1)}%`],
            ['g', D.gOp],
            [D.op, `${fmt(op.Q * M3H, 0)} CMH · ${fmt(op.p, 0)} Pa (${fmt(op.x * 100, 0)}% BEP)`],
            [D.opEta, `${fmt(op.eta * 100, 1)}% / ${fmt(op.etaS * 100, 1)}%`],
            [D.opP, `${fmt(op.P, 2)} kW`],
            [D.pmax, `${fmt(r.Pmax, 2)} / ${fmt(r.Pshut, 2)} kW`],
            ['g', D.gMotor],
            [D.mReq, `${fmt(r.motor.req, 2)} kW (× ${fmt(r.motor.sf, 2)})`],
            [D.mSel, `${fmtMotor(r.motor.kw)} kW · ${fmt(r.motor.eff * 100, 1)}%${r.motor.ec ? ' (EC)' : ' (IE3)'}`],
            [D.belt, r.drive === 'belt' ? `${fmt(r.beltEff * 100, 0)}%` : '—'],
            [D.elec, `${fmt(op.elec, 2)} / ${fmt(r.elecTot, 2)} kW`],
            [D.w2a, `${fmt(r.wireToAir * 100, 1)}%`],
            [D.annual, `${fmt(r.energy.base, 0)} kWh`]
        ]);
    }

    // 圖表隨寬度重繪
    let rt;
    new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => last && update(), 150); }).observe($('chartA'));

    // ---------- 初始化 ----------
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW';
    document.title = T.appTitle;
    document.querySelectorAll('[data-i18n]').forEach(el => { const v = T[el.dataset.i18n]; if (typeof v === 'string') el.textContent = v; });
    buildPump();
    buildFan();
    bind();
    fillInputs();
    update();
})();
