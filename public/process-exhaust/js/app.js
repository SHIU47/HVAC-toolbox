(() => {
    const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh', T = I18N[lang], KEY = 'exhaust_system_v5', E = Exhaust;
    const XLSX_SRC = new URL('../../duct-takeoff/js/vendor/xlsx.full.min.js', document.currentScript.src).href;
    const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const nf = (v, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 私密模式 */ } } };
    const parse = k => { try { return JSON.parse(store.get(k)); } catch { return null; } };

    const sv = parse(KEY), old = sv ? null : parse('exhaust_system_v4'), isV4 = !!(old && Array.isArray(old.segments) && old.segments.length);
    const first = E.load(sv || (isV4 ? E.fromV4(old) : null));
    let p = first.p, last, sel = p.segs.length ? p.segs[0].id : null, tab = p.segs.length ? 'seg' : 'sys';
    const cur = () => p.segs.find(s => s.id === sel);
    const nextId = () => Math.max(0, ...p.segs.map(s => s.id)) + 1;
    const bad = new Set();

    // ---------- 元件 ----------
    const arrow = d => `<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const spin = k => `<div class="spin"><button type="button" tabindex="-1" data-spin="${k}" data-dir="1" aria-label="+">${arrow('M1 7 5 3l4 4')}</button><button type="button" tabindex="-1" data-spin="${k}" data-dir="-1" aria-label="−">${arrow('M1 3l4 4 4-4')}</button></div>`;
    const num = (k, label, unit, v) => `<div class="field"><label for="f-${k}">${label}</label><div class="iw"><input id="f-${k}" data-k="${k}" type="number" step="any" inputmode="decimal" value="${v}">${unit ? `<span class="u">${unit}</span>` : ''}${spin(k)}</div></div>`;
    const seg = (k, opts, cur, label) => `<div class="field"><span class="lbl">${label}</span><div class="seg" data-seg="${k}" role="group" aria-label="${label}">${Object.entries(opts).map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div></div>`;
    const icon = d => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const IC = { del: icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), copy: icon('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V4h12"/>'), edit: icon('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>') };
    const UNIT = { T: '°C', alt: 'm', rough: 'mm', vMin: 'm/s', vMax: 'm/s', vT: 'm/s', sf: '%', vOut: 'm/s', eta: '%' };
    const STEP = { T: 1, alt: 100, rough: 0.005, vMin: 0.5, vMax: 0.5, vT: 0.5, sf: 1, vOut: 0.5, eta: 1, q: 100, D: 50, W: 50, H: 50, L: 1, kx: 0.1, ps: 50, pd: 10 };
    const eqName = e => e.name !== undefined ? e.name : T.eqN[e.id] || e.id || T.eqCustom;

    // ---------- 左側面板：管段 / 系統條件 / 設備與風機 ----------
    const sysCards = () => `<div class="sysg" role="group" aria-label="${T.secSys}">${Object.keys(E.SYS).map(k => `<button type="button" data-sys="${k}" aria-pressed="${k === p.sys}"><b>${k}</b><span>${T.sys[k]}</span><small>${T.mats[E.SYS[k].mat]}</small></button>`).join('')}</div>`;
    function panel() {
        const P = k => num(`p.${k}`, T[k], UNIT[k], p[k]);
        const body = {
            seg: segPanel,
            sys: () => `<div class="grp"><div class="sec-h">${T.secSys}</div>${sysCards()}<div class="f2">${P('vMin')}${P('vMax')}</div>${P('vT')}</div>
                <div class="grp"><div class="sec-h">${T.secAir}</div>${seg('basis', T.bases, p.basis, T.basis)}<div class="f2">${P('T')}${P('alt')}</div>${P('rough')}<p class="hint mono" id="airTx"></p></div>
                <div class="grp"><div class="field"><label for="projName">${T.proj}</label><div class="iw"><input id="projName" class="txt" type="text" maxlength="80" placeholder="${T.projPh}" value="${esc(p.name)}"></div></div></div>`,
            fan: () => `<div class="grp" id="eqBox">${equip()}</div><div class="grp"><div class="sec-h">${T.secFan}</div><div class="f2">${P('sf')}${P('vOut')}</div>${P('eta')}<a class="btn" href="../pump-fan-select/index.html${lang === 'en' ? '?lang=en' : ''}">${T.toFan}</a></div>`
        };
        $('panel').innerHTML = `<div class="tabs" role="tablist">${Object.entries(T.tabs).map(([k, v]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}">${v}</button>`).join('')}</div><div class="pbody">${body[tab]()}</div>`;
    }
    function segPanel() {
        const s = cur();
        if (!s) return `<div class="empty"><p>${T.pickSeg}</p></div>`;
        const leaf = !p.segs.some(x => x.to === s.id), N = (f, lab, u) => num(`r.${s.id}.${f}`, lab, u, s[f]), items = Object.keys(E.FIT).filter(k => s.items[k]);
        return `<div class="grp"><div class="iw big"><input id="iName" class="txt" type="text" maxlength="40" aria-label="${T.name}" value="${esc(s.name)}"></div>
                <div class="res"><div><small>${T.thV}</small><b id="iV"></b></div><div><small>${T.thP}</small><b id="iP"></b></div><div><small>${T.thCum}</small><b id="iU"></b></div></div>
                <div class="vbar"><div class="tr"><span class="ok" id="vOk"></span><span class="nd" id="vNd"></span></div><small id="vTx"></small></div><div id="iMsg"></div></div>
            <div class="grp"><div class="f2">${leaf ? N('q', T.q, 'CMH') : `<div class="field"><span class="lbl">${T.sumQ}</span><div class="ro"><b id="iQ"></b><small>CMH</small></div></div>`}${N('L', T.L, 'm')}</div>
                ${seg('shape', T.shapes, s.shape, T.shape)}${seg('size', T.sizes, s.auto ? 'a' : 'm', T.sizeM)}
                ${s.shape === 'rect' ? `<div class="f2">${N('W', T.W, 'mm')}${N('H', T.H, 'mm')}</div>` : N('D', T.D, 'mm')}
                <div class="field"><label for="iTo">${T.to}</label><div class="iw"><select id="iTo"></select></div></div></div>
            <div class="grp"><div class="sec-h sp">${T.fits}<span class="mono" id="iK"></span></div>${items.length ? items.map(k => `<div class="fit"><span>${T.fit[k]}<small>K ${E.FIT[k]}</small></span><button type="button" data-fit="${k}" data-n="-1" aria-label="${T.fit[k]} −">−</button><output>${s.items[k]}</output><button type="button" data-fit="${k}" data-n="1" aria-label="${T.fit[k]} +">+</button></div>`).join('') : `<p class="hint">${T.noFit}</p>`}
                <div class="iw"><select id="fitAdd" aria-label="${T.fitAdd}"><option value="">＋ ${T.fitAdd}…</option>${Object.entries(E.FIT).filter(([k]) => !s.items[k]).map(([k, v]) => `<option value="${k}">${T.fit[k]}（K ${v}）</option>`).join('')}</select></div>${N('kx', T.kx, '')}</div>
            ${leaf || s.q > 0 ? `<div class="grp"><div class="sec-h">${T.inlet}</div>${leaf ? '' : N('q', T.ownQ, 'CMH')}${N('ps', T.ps, 'Pa')}<p class="hint">${T.dPs}</p></div>` : `<details class="grp"><summary>${T.more}</summary>${N('q', T.ownQ, 'CMH')}</details>`}
            <div class="grp acts"><button class="btn" type="button" data-plus="${s.id}">＋ ${T.up}</button><button class="btn" type="button" id="btnSib">＋ ${T.sib}</button><button class="btn" type="button" id="btnCopy">${IC.copy}${T.copy}</button><button class="btn dg" type="button" id="btnDel">${IC.del}${T.del}</button></div>`;
    }
    /* 只更新數值，不重建輸入欄 */
    function segOut() {
        const s = cur(), r = s && last.by.get(s.id);
        if (tab !== 'seg' || !r || !$('iV')) return;
        const mx = Math.max(p.vMax * 1.5, 1), pc = v => `${Math.min(100, v / mx * 100).toFixed(1)}%`, b = balText(r), manual = !s.auto && r.warn.some(w => w.k === 'slow' || w.k === 'fast' || w.k === 'ar');
        $('iV').textContent = nf(r.V); $('iV').className = r.warn.some(w => w.k === 'fast') ? 'bad' : r.warn.some(w => w.k === 'slow') ? 'wrn' : '';
        $('iP').textContent = nf(r.dP, 0); $('iU').textContent = nf(r.up, 0);
        $('vOk').style.cssText = `left:${pc(p.vMin)};width:${Math.max(0, p.vMax - p.vMin) / mx * 100}%`; $('vNd').style.left = pc(r.V);
        $('vTx').textContent = T.flowS(p.vMin, p.vMax);
        if ($('iQ')) $('iQ').textContent = nf(r.Q, 0);
        $('iK').textContent = `ΣK ${nf(r.K, 2)} = ${nf(r.fit, 0)} Pa`;
        const msg = [...r.warn.map(w => [w.lv, warnText(w), '']), ...(b ? [[r.bal === 'big' ? 2 : 1, b, `<button class="btn" type="button" id="fixD">${T.fixD}</button>`]] : [])];
        if (manual) msg.find(m => m[0])[2] = `<button class="btn" type="button" id="fixA">${T.fixA}</button>`;
        const h = msg.length ? msg.map(([lv, x, btn]) => `<div class="msg l${lv}"><span>${x}</span>${btn}</div>`).join('') : `<div class="msg ${r.crit ? 'cr' : 'l0'}">${r.crit ? T.critMsg : T.okMsg}</div>`;
        if ($('iMsg').innerHTML !== h) $('iMsg').innerHTML = h;
        options($('iTo'), s.to, E.upstream(p.segs, s.id));
        const z = document.querySelector('[data-seg=size]');
        if (z) z.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === (s.auto ? 'a' : 'm')));
    }

    // ---------- 清單（快速批次修改） ----------
    const cell = (s, f, w, lab) => `<input data-id="${s.id}" data-f="${f}" class="ci ${w}" type="number" step="any" inputmode="decimal" aria-label="${esc(s.name)} ${lab}" value="${s[f]}">`;
    function list() {
        $('listCard').hidden = $('lossCard').hidden = !p.segs.length;
        $('listCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.list}</h2><div class="row no-print"><button class="btn" id="btnResize" type="button">${T.resize}</button><button class="btn" id="btnClear" type="button">${T.clear}</button></div></div>
            <div class="tbl-wrap"><table class="tbl list"><thead><tr><th>${T.thName}</th><th>${T.thQ}</th><th>${T.thSize}</th><th>${T.thL}</th><th>${T.thK}</th><th>${T.thV}</th><th>${T.thP}</th><th>${T.thCum}</th><th>${T.thSt}</th></tr></thead><tbody id="rows">
            ${p.segs.map(s => `<tr data-row="${s.id}"><td class="c-name"><button type="button" data-go="${s.id}"><b data-o="nm"></b><small data-o="to"></small></button></td>
                <td class="c-q" data-l="CMH">${cell(s, 'q', 'lg', T.q)}<small data-o="Q"></small></td>
                <td class="c-size"><div class="dims">${s.shape === 'rect' ? `${cell(s, 'W', '', T.W)}<i>×</i>${cell(s, 'H', '', T.H)}` : `<i>ø</i>${cell(s, 'D', '', T.D)}`}<small data-o="au"></small></div></td>
                <td class="c-l" data-l="m">${cell(s, 'L', 'sm', T.L)}</td><td class="c-k" data-o="K"></td>
                <td data-o="V" data-l="m/s"></td><td data-o="dP" data-l="Pa"></td><td data-o="up" data-l="Pa Σ"></td><td class="c-st" data-o="st"></td></tr>`).join('')}</tbody></table></div>`;
    }
    const warnText = w => typeof T.w[w.k] === 'function' ? T.w[w.k](nf(w.v)) : T.w[w.k];
    const balText = r => r.bal && r.bal !== 'ok' && r.Q > 0 ? T.bal[r.bal](nf(r.gap, 0), nf(r.gapK, r.gapK < 10 ? 1 : 0)) : '';
    const sizeOf = g => g.shape === 'rect' ? `${g.W}×${g.H}` : `ø${g.D}`;
    function options(sel, cur, skip) {
        const o = `<option value="">${T.fan}</option>` + p.segs.filter(s => !skip.has(s.id)).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
        if (sel.dataset.sig !== o) { sel.innerHTML = o; sel.dataset.sig = o; }
        sel.value = cur === null ? '' : cur;
    }

    // ---------- 計算與輸出 ----------
    function update() {
        const t = last = E.calc(p), trs = p.segs.length ? $('rows').children : [], act = document.activeElement;
        p.segs.forEach((s, i) => {
            const r = t.rows[i], tr = trs[i], O = k => tr.querySelector(`[data-o=${k}]`);
            if (s.auto) { s.D = r.seg.D; s.W = r.seg.W; }
            tr.classList.toggle('crit', !!r.crit); tr.classList.toggle('on', s.id === sel);
            O('nm').textContent = s.name; O('to').textContent = `→ ${(p.segs.find(x => x.id === s.to) || { name: T.fan }).name}`; O('au').textContent = s.auto ? T.auto : '';
            O('Q').textContent = `Σ ${nf(r.Q, 0)}`; O('K').textContent = nf(r.K, 2); O('V').textContent = nf(r.V); O('dP').textContent = nf(r.dP); O('up').textContent = nf(r.up);
            O('V').className = r.warn.some(w => w.k === 'fast') ? 'bad' : r.warn.some(w => w.k === 'slow') ? 'wrn' : '';
            const b = balText(r);
            O('st').innerHTML = (r.crit ? `<span class="tag cr">${T.crit}</span>` : '') + r.warn.map(w => `<span class="tag l${w.lv}">${warnText(w)}</span>`).join('') + (b ? `<span class="tag l${r.bal === 'big' ? 2 : 1}">${b}</span>` : '') + (!r.warn.length && !b && !r.crit ? `<span class="tag l0">${T.ok}</span>` : '');
        });
        // 左側與清單顯示同一筆資料，互相同步
        document.querySelectorAll('.ci, [data-k^="r."]').forEach(e => { const k = keyOf(e); if (e === act || bad.has(k)) return; const [o, f] = slot(k); if (o && e.value !== String(o[f])) e.value = o[f]; });
        const vs = t.rows.filter(r => r.Q > 0).map(r => r.V), any = p.segs.length > 0, n = issues().length;
        $('kpis').hidden = $('panel').hidden = !any;
        document.querySelector('.shell').classList.toggle('blank', !any);
        $('kpis').innerHTML = `<div class="card kpi hero"><div class="kh">${T.kSP}</div><div class="kv">${nf(t.FSP, 0)}<small>Pa</small></div><div class="ks">${T.kSPs(nf(t.FSP / 9.80665), nf(t.FSP / 249.089, 2))}</div></div>
            <div class="card kpi"><div class="kh">${T.kQ}</div><div class="kv">${nf(t.Q, 0)}<small>CMH</small></div><div class="ks">${nf(t.Q / 3600, 2)} m³/s</div></div>
            <div class="card kpi"><div class="kh">${T.motor}</div><div class="kv">${t.motor}<small>kW</small></div><div class="ks">${T.kKW} ${nf(t.shaft, 2)} kW</div></div>
            <div class="card kpi ${n ? 'warnk' : 'okk'}"><div class="kh">${T.kChk}</div><div class="kv t">${T.kChkV(n)}</div><div class="ks">${n ? `<button type="button" class="lnk" id="btnNext">${T.next} →</button>` : vs.length ? T.kChkS(nf(Math.min(...vs)), nf(Math.max(...vs))) : T.none0}</div></div>`;

        const nc = $('netCard'), sc = nc.querySelector('.net-wrap'), at = sc ? [sc.scrollLeft, sc.scrollTop] : null, fk = act && act.closest('#netCard') ? ['go', 'plus', 'tab'].map(k => act.dataset[k] ? `[data-${k}="${act.dataset[k]}"]` : '').join('') : '';
        nc.innerHTML = any ? `<div class="card-head"><h2 class="card-title">${T.net}</h2><span class="card-sub no-print">${T.netSub}</span></div><div class="net-wrap">${Network.svg(t, { esc, nf, T, sel, plus: T.plus })}</div>`
            : `<div class="start"><h2>${T.start}</h2><ol><li><b>${T.st1}</b>${sysCards()}</li><li><b>${T.st2}</b><button class="btn primary lg" type="button" data-plus="0">${T.stGo}</button></li><li><b>${T.st3}</b><span>${T.st3s}</span></li></ol><button class="btn" id="btnDemo" type="button">${T.demo}</button></div>`;
        if (any && at) { const w = nc.querySelector('.net-wrap'); w.scrollLeft = at[0]; w.scrollTop = at[1]; }
        if (fk) { const e = nc.querySelector(fk); if (e) e.focus({ preventScroll: true }); }
        segOut();

        const part = [['end', T.lEnd, t.end, '#0891B2'], ['fric', T.lFric, t.fric, '#2563EB'], ['fit', T.lFit, t.fit, '#7C3AED'], ['eq', T.lEq, t.equip, '#EA580C'], ['sf', T.lSf, t.margin, '#94A3B8']];
        $('lossCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.loss}</h2><span class="card-sub">${esc(t.crit.map(r => r.seg.name).join(' → '))}</span></div><div class="stack" aria-hidden="true">${part.filter(x => x[2] > 0).map(x => `<span style="flex:${x[2]};background:${x[3]}"></span>`).join('')}</div>
            <table class="tbl"><thead><tr><th>${T.item}</th><th>Pa</th><th>${T.share}</th></tr></thead><tbody>${part.map(x => `<tr><td class="nm"><i class="dot" style="background:${x[3]}"></i>${x[1]}</td><td>${nf(x[2])}</td><td>${t.FSP > 0 ? nf(x[2] / t.FSP * 100, 0) : 0}%</td></tr>`).join('')}
            <tr class="sum"><td class="nm">${T.total}</td><td>${nf(t.FSP)}</td><td></td></tr><tr><td class="nm">${T.lOut}</td><td>${nf(t.pOut)}</td><td></td></tr><tr class="sum"><td class="nm">${T.totalT}</td><td>${nf(t.FTP)}</td><td></td></tr></tbody></table>`;
        const es = $('eqSum'); if (es) es.textContent = `${nf(t.equip, 0)} Pa`;
        if ($('airTx')) $('airTx').textContent = `ρ ${t.air.rho.toFixed(3)} kg/m³   μ ${(t.air.mu * 1e5).toFixed(3)}×10⁻⁵ Pa·s`;
        $('printHead').innerHTML = `<h2>${esc(p.name || T.projPh)}</h2><p>${today()}　${p.sys} ${T.sys[p.sys]}　${p.T} °C　${p.alt} m　ε ${p.rough} mm　${T.sf} ${p.sf}%</p>`;
        store.set(KEY, JSON.stringify({ v: 5, ...p }));
        flags();
    }
    const today = () => new Date().toLocaleDateString('en-CA');
    const issues = () => last.rows.filter(r => r.warn.length || balText(r));
    function equip() {
        const lib = [...E.EQUIP[p.sys], ...E.EQUIP.COMMON];
        return `<div class="sec-h sp">${T.eq}<span class="mono" id="eqSum"></span></div>${p.equip.length ? p.equip.map((e, i) => `<div class="eqr">${e.id ? `<span class="nm">${esc(eqName(e))}</span>` : `<input type="text" class="nmi" maxlength="60" data-eq="${i}" aria-label="${T.eqCustom}" value="${esc(eqName(e))}">`}<input class="ci lg" type="number" step="any" inputmode="decimal" data-id="${i}" data-f="pd" aria-label="${esc(eqName(e))} Pa" value="${e.pd}"><i>Pa</i><button type="button" class="ib dg" data-eqdel="${i}" title="${T.del}" aria-label="${T.del}">${IC.del}</button></div>`).join('') : `<p class="hint">${T.eqNone}</p>`}
            <div class="iw"><select id="eqAdd" aria-label="${T.eqAdd}"><option value="">＋ ${T.eqAdd}…</option>${lib.map(([id, pd]) => `<option value="${id}">${T.eqN[id]}　${pd} Pa</option>`).join('')}<option value="custom">${T.eqCustom}</option></select></div>`;
    }
    const redraw = () => { if (!cur()) sel = p.segs.length ? p.segs[0].id : null; panel(); list(); update(); };
    const wide = matchMedia('(min-width: 981px)');
    function choose(id, jump) {
        sel = id; tab = 'seg'; dropFlags(); panel(); update();
        $('panel').scrollTop = 0;
        if (jump && !wide.matches) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function show(k) { tab = k; bad.clear(); panel(); update(); if (!wide.matches) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

    // ---------- 輸入檢查 ----------
    function nameOf(k) {
        const [a, b, c] = k.split('.');
        return a === 'r' ? `${esc((p.segs.find(s => s.id === +b) || {}).name || '')} ${T[c]}` : a === 'e' ? esc(eqName(p.equip[b])) : T[b];
    }
    const limitOf = k => { const x = k.split('.'); return E.LIMIT[x[x.length - 1]]; };
    function flags() {
        const L = [...bad], order = p.vMin >= p.vMax;
        $('banner').hidden = !L.length && !order;
        $('banner').innerHTML = L.length ? T.invalid(L.map(k => `${nameOf(k)} (${limitOf(k).join('–')})`).join('、')) : T.vOrder;
        document.querySelectorAll('[data-k]').forEach(e => { const b = bad.has(e.dataset.k); e.closest('.iw').classList.toggle('invalid', b); e.setAttribute('aria-invalid', b); });
        document.querySelectorAll('.ci').forEach(e => { const b = bad.has(rowKey(e)); e.classList.toggle('invalid', b); e.setAttribute('aria-invalid', b); });
    }
    const rowKey = e => `${e.dataset.f === 'pd' ? 'e' : 'r'}.${e.dataset.id}.${e.dataset.f}`;
    const keyOf = e => e.dataset.k || (e.dataset.f ? rowKey(e) : '');
    /* 鍵值對應的物件與欄位 */
    function slot(k) {
        const [a, b, c] = k.split('.');
        return a === 'p' ? [p, b] : a === 'e' ? [p.equip[b], 'pd'] : [p.segs.find(s => s.id === +b), c];
    }
    function onNum(el) {
        const k = keyOf(el), v = el.value === '' ? NaN : Number(el.value), [a, b] = limitOf(k), [o, f] = slot(k);
        if (Number.isFinite(v) && v >= a && v <= b) {
            bad.delete(k); o[f] = v;
            if (k.startsWith('r.') && (f === 'D' || f === 'W')) o.auto = false;            // 手動改尺寸即取消自動
        } else bad.add(k);
        update();
    }
    function step(el, dir) {
        const k = keyOf(el), f = k.split('.').pop(), st = STEP[f], cur = parseFloat(el.value) || 0, dec = Math.max(...[st, cur].map(x => (String(x).split('.')[1] || '').length)), [a, b] = limitOf(k);
        el.value = Math.min(b, Math.max(a, +(cur + dir * st).toFixed(Math.min(dec, 4))));
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // ---------- 動作 ----------
    let toastT;
    function toast(msg, undo) {
        const e = $('toast');
        e.innerHTML = `<span>${msg}</span>${undo ? `<button type="button">${T.undo}</button>` : ''}`;
        if (undo) e.querySelector('button').onclick = () => { ({ p, sel, tab } = JSON.parse(undo)); bad.clear(); e.classList.remove('show'); redraw(); };
        e.classList.add('show');
        clearTimeout(toastT);
        toastT = setTimeout(() => e.classList.remove('show'), undo || msg.length > 14 ? 7000 : 1800);
    }
    const snap = () => JSON.stringify({ p, sel, tab });
    const dropFlags = () => [...bad].filter(k => /^[re]\./.test(k)).forEach(k => bad.delete(k));
    /* 在 to 的上游加一段（0 = 接風機）。末端管段首次接支管時，進風量與端點靜壓移到新支管 */
    function add(to) {
        const id = nextId(), par = p.segs.find(s => s.id === to), first = par && !p.segs.some(s => s.to === to), n = p.segs.length;
        const s = { id, name: `${T.tool} ${id}`, to: par ? par.id : null, q: first && par.q > 0 ? par.q : 1000, shape: par ? par.shape : 'round', auto: true, D: 400, W: 500, H: par ? par.H : 400, L: 10, items: par ? { br45: 1 } : {}, kx: 0, ps: 0 };
        const u = snap();
        if (first) { s.ps = par.ps; par.q = 0; par.ps = 0; Object.keys(par.items).filter(k => k.startsWith('hood')).forEach(k => { s.items[k] = par.items[k]; delete par.items[k]; }); }
        p.segs.push(s); sel = id; tab = 'seg'; bad.clear(); redraw(); toast(T.added, u);
        if (wide.matches) { const e = $('iName'); e.focus(); e.select(); } else if (n) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function remove() {
        const u = snap(), s = cur();
        p.segs.forEach(x => { if (x.to === s.id) x.to = s.to; }); p.segs = p.segs.filter(x => x !== s);
        sel = s.to; bad.clear(); if (!p.segs.length) tab = 'sys'; redraw(); toast(T.removed, u);
    }
    function setSys(k) {
        const a = E.SYS[k], eq0 = E.EQUIP[p.sys][0];
        // 設備仍是該系統的預設值時才跟著換，避免蓋掉已選設備
        if (p.equip.length === 1 && p.equip[0].id === eq0[0] && p.equip[0].pd === eq0[1]) p.equip = [{ id: E.EQUIP[k][0][0], pd: E.EQUIP[k][0][1] }];
        Object.assign(p, { sys: k, rough: a.rough, vMin: a.vMin, vMax: a.vMax, vT: (a.vMin + a.vMax) / 2 });
        bad.clear(); redraw();
    }
    function demo() {
        const N = T.demoN, S = (id, to, q, L, items, ps = 0) => ({ id, name: N[id - 1], to, q, shape: 'round', auto: true, D: 400, W: 500, H: 400, L, items, kx: 0, ps });
        p.segs = [S(1, 5, 1200, 8, { elbow90: 2, vcd: 1, br45: 1 }, 250), S(2, 5, 1500, 5, { elbow90: 1, vcd: 1, br45: 1 }, 250), S(3, 6, 2000, 12, { elbow90: 3, vcd: 1, br45: 1 }, 250), S(4, 6, 1000, 6, { elbow90: 1, vcd: 1, br45: 1 }, 250), S(5, 7, 0, 15, { elbow90: 1, br45: 1 }), S(6, 7, 0, 25, { elbow90: 2, br45: 1 }), S(7, null, 0, 30, { elbow90: 3 })];
        sel = 4; tab = 'seg'; redraw();
    }
    function download(blob, ext) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${T.file}_${(p.name || p.sys).replace(/[\\/:*?"<>|\s]+/g, '_')}_${today()}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    async function openFile(f) {
        let d;
        try { d = JSON.parse(await f.text()); } catch { return toast(T.badFile); }
        const v4 = d && Array.isArray(d.segments);
        if (!v4 && !(d && Array.isArray(d.segs))) return toast(T.badFile);
        const undo = snap(), r = E.load(v4 ? E.fromV4(d) : d);
        p = r.p; bad.clear(); redraw();
        toast(r.dropped ? T.dropped(r.dropped) : v4 ? T.v4 : T.loaded, undo);
    }
    async function xls() {
        if (!window.XLSX) {
            try { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = XLSX_SRC; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); } catch { return toast(T.errLib); }
        }
        const t = last, r2 = (v, d = 2) => +v.toFixed(d), nm = id => (p.segs.find(s => s.id === id) || { name: T.fan }).name;
        const A = [[T.appTitle], [T.proj, p.name || T.projPh], [T.date, today()], [], [T.secSys, `${p.sys} ${T.sys[p.sys]}`], [T.T, p.T, '°C'], [T.alt, p.alt, 'm'], [T.basis, T.bases[p.basis]], [T.rho, r2(t.air.rho, 4), 'kg/m³'], [T.mu, +t.air.mu.toExponential(4), 'Pa·s'], [T.rough, p.rough, 'mm'], [T.vMin, p.vMin, 'm/s'], [T.vMax, p.vMax, 'm/s'], [T.vT, p.vT, 'm/s'], [],
            [T.kQ, r2(t.Q, 0), 'CMH'], [T.kSP, r2(t.FSP, 1), 'Pa'], [T.kTP, r2(t.FTP, 1), 'Pa'], [T.eta, p.eta, '%'], [T.kKW, r2(t.shaft), 'kW'], [T.motor, t.motor, 'kW'], [T.kPath, t.crit.map(r => r.seg.name).join(' → ')]];
        const B = [T.xH, ...t.rows.map(r => [r.seg.name, nm(r.seg.to), r.seg.q, r2(r.Q, 0), T.shapes[r.seg.shape], sizeOf(r.seg), r2(r.De, 0), r.seg.L, r2(r.K, 3), Object.entries(r.seg.items).map(([k, n]) => `${T.fit[k]} ×${n}`).join('、'), r.seg.ps, r2(r.V), r2(r.Pd, 1), r2(r.Re, 0), r2(r.f, 5), r2(r.dpm, 3), r2(r.fric), r2(r.fit), r2(r.dP), r2(r.up), r.gap === undefined ? '' : r2(r.gap), r.crit ? T.yes : '', [...r.warn.map(warnText), balText(r)].filter(Boolean).join('；') || T.ok])];
        const C = [[T.item, 'Pa'], [T.lEnd, r2(t.end)], [T.lFric, r2(t.fric)], [T.lFit, r2(t.fit)], [T.lEq, r2(t.equip)], [`${T.lSf} ${p.sf}%`, r2(t.margin)], [T.total, r2(t.FSP)], [T.lOut, r2(t.pOut)], [T.totalT, r2(t.FTP)], [], [T.eq, 'Pa'], ...p.equip.map(e => [eqName(e), e.pd])];
        const wb = XLSX.utils.book_new();
        [[A, [18, 26, 10]], [B, T.xH.map((h, i) => i === 9 || i === 22 ? 34 : 13)], [C, [28, 12]]].forEach(([m, w], i) => { const ws = XLSX.utils.aoa_to_sheet(m); ws['!cols'] = w.map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, T.xS[i]); });
        download(new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'xlsx');
    }
    function theme(t) { document.documentElement.dataset.theme = t; $('btnTheme').textContent = t === 'dark' ? T.light : T.dark; }
    // ---------- 事件 ----------
    document.addEventListener('input', e => {
        const el = e.target, D = el.dataset;
        if (el.id === 'projName') { p.name = el.value; update(); }
        else if (el.id === 'iName') { cur().name = el.value; update(); }
        else if (D.k || D.f) onNum(el);
        else if (D.eq) { p.equip[D.eq].name = el.value; update(); }
    });
    document.addEventListener('change', e => {
        const el = e.target, D = el.dataset;
        if (el.id === 'iTo') { cur().to = el.value === '' ? null : +el.value; panel(); update(); }
        else if (el.id === 'fitAdd' && el.value) { cur().items[el.value] = 1; panel(); update(); }
        else if (el.id === 'eqAdd' && el.value) {
            const L = [...E.EQUIP[p.sys], ...E.EQUIP.COMMON].find(x => x[0] === el.value);
            p.equip.push(L ? { id: L[0], pd: L[1] } : { name: T.eqCustom, pd: 100 }); panel(); update();
        } else if (el.id === 'file' && el.files[0]) { openFile(el.files[0]); el.value = ''; }
    });
    document.addEventListener('focusout', e => {                    // 離開欄位時還原成計算採用的值
        const el = e.target, k = el.dataset && keyOf(el);
        if (!k || !bad.has(k)) return;
        const [o, f] = slot(k);
        if (o) el.value = o[f];
        bad.delete(k); flags();
    });
    document.addEventListener('click', e => {
        const g = e.target.closest('[data-go], [data-plus], [data-tab]');
        if (g) { const G = g.dataset; return G.go ? choose(+G.go, true) : G.plus ? add(+G.plus) : show(G.tab); }
        const tr = e.target.closest('#rows tr');
        if (tr && +tr.dataset.row !== sel && !e.target.closest('button')) { choose(+tr.dataset.row); return; }
        const b = e.target.closest('button');
        if (!b) return;
        const D = b.dataset;
        if (D.v) {
            const k = b.closest('.seg').dataset.seg;
            b.closest('.seg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
            if (k === 'shape') { const s = cur(); s.shape = D.v; s.auto = true; bad.clear(); panel(); list(); update(); }
            else if (k === 'size') { cur().auto = D.v === 'a'; dropFlags(); update(); }
            else { p[k] = D.v; update(); }
        } else if (D.sys) { if (D.sys !== p.sys) setSys(D.sys); }
        else if (D.fit) { const s = cur(), n = Math.min(99, (s.items[D.fit] || 0) + +D.n), K = `[data-fit="${D.fit}"][data-n="${D.n}"]`; if (n > 0) s.items[D.fit] = n; else delete s.items[D.fit]; panel(); update(); const f = document.querySelector(K); if (f) f.focus({ preventScroll: true }); }
        else if (b.id === 'btnNext') { const L = issues().map(r => r.id); choose(L[(L.indexOf(sel) + 1) % L.length], true); }
        else if (b.id === 'fixD') { const u = snap(), s = cur(); s.kx = Math.floor((s.kx + last.by.get(s.id).gapK) * 100) / 100; panel(); update(); toast(T.fixD, u); }
        else if (b.id === 'fixA') { cur().auto = true; dropFlags(); update(); }
        else if (b.id === 'btnSib') add(cur().to || 0);
        else if (b.id === 'btnCopy') { const s = cur(), id = nextId(), u = snap(); p.segs.push({ ...s, items: { ...s.items }, id, name: `${s.name} (2)`.slice(0, 40), q: s.q || last.by.get(s.id).Q / last.qf }); sel = id; redraw(); toast(T.added, u); }
        else if (b.id === 'btnDel') remove();
        else if (D.eqdel) { const u = snap(); dropFlags(); p.equip.splice(+D.eqdel, 1); panel(); update(); toast(T.eq + ' ' + T.del, u); }
        else if (b.id === 'btnDemo') demo();
        else if (b.id === 'btnResize') { const u = snap(); p.segs.forEach(s => { s.auto = true; }); dropFlags(); update(); toast(T.resize, u); }
        else if (b.id === 'btnClear') { const u = snap(); dropFlags(); p.segs = []; tab = 'sys'; redraw(); toast(T.cleared, u); }
        else if (b.id === 'btnXls') xls();
        else if (b.id === 'btnSave') download(new Blob([JSON.stringify({ v: 5, ...p }, null, 2)], { type: 'application/json' }), 'json');
        else if (b.id === 'btnOpen') $('file').click();
        else if (b.id === 'btnPrint') window.print();
        else if (b.id === 'btnTheme') { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; theme(t); store.set('theme', t); }
    });
    document.addEventListener('keydown', e => {
        const g = e.target.closest('g[data-go], g[data-plus], g[data-tab]');
        if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return g.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
        const el = e.target.closest('input');
        if (!el) return;
        if (el.type === 'number' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); step(el, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
    });
    let hold = null;                                                // 上下箭頭：長按連續
    const stop = () => { clearTimeout(hold); hold = null; };
    document.addEventListener('pointerdown', e => {
        const b = e.target.closest('button[data-spin]');
        if (!b) return;
        e.preventDefault();
        const go = () => step($(`f-${b.dataset.spin}`), +b.dataset.dir), rep = d => { hold = setTimeout(() => { go(); rep(60); }, d); };
        stop(); go(); rep(400);
        b.addEventListener('pointerleave', stop, { once: true });
    });
    ['pointerup', 'pointercancel'].forEach(v => document.addEventListener(v, stop));
    window.addEventListener('blur', stop);

    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW';
    document.title = T.appTitle;
    document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = T[e.dataset.i18n]; });
    theme(store.get('theme') === 'dark' ? 'dark' : 'light');
    $('notesCard').innerHTML = `<div class="card-head"><h2 class="card-title">${T.notes}</h2></div><ul class="notes">${T.noteList.map(n => `<li><span>${n}</span></li>`).join('')}</ul>`;
    redraw();
    if (first.dropped) toast(T.dropped(first.dropped)); else if (isV4) toast(T.v4);
})();
