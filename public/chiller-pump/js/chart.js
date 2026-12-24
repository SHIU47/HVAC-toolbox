/* =========================================================================
 * 輕量 SVG 雙軸折線圖（含 hover 十字線與 tooltip）
 * PumpChart.render(host, cfg)
 *   cfg = { xLabel, yL:{label,min?}, yR?:{label}, xMax?, series:[{name,pts:[[x,y]],axis,color,width,dash,fill}],
 *           markers:[{x,y,axis,color,label,shape}], bands:[{x0,x1,color}], fmtX, fmtL, fmtR }
 * ========================================================================= */
const PumpChart = (() => {
    const NS = 'http://www.w3.org/2000/svg';
    const M = { l: 52, r: 52, t: 14, b: 40 };

    function niceStep(range, target) {
        const raw = range / target;
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const n = raw / mag;
        return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
    }
    function niceMax(v, target) {
        if (!(v > 0)) return { max: 1, step: 0.2 };
        const step = niceStep(v, target);
        return { max: Math.ceil(v / step) * step, step };
    }
    function el(tag, attrs, parent) {
        const e = document.createElementNS(NS, tag);
        for (const k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }
    function interp(pts, x) {
        if (!pts.length || x < pts[0][0] || x > pts[pts.length - 1][0]) return null;
        for (let i = 1; i < pts.length; i++) {
            if (x <= pts[i][0]) {
                const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
                return x1 === x0 ? y0 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
            }
        }
        return null;
    }

    function render(host, cfg) {
        host.innerHTML = '';
        host.style.position = 'relative';
        const W = Math.max(240, host.clientWidth), H = Math.max(200, host.clientHeight);
        const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': cfg.aria || '' }, host);
        const pw = W - M.l - (cfg.yR ? M.r : 16), ph = H - M.t - M.b;

        let xMaxRaw = cfg.xMax || 0, lMax = 0, rMax = 0;
        cfg.series.forEach(s => s.pts.forEach(([x, y]) => {
            if (!cfg.xMax) xMaxRaw = Math.max(xMaxRaw, x);
            if (s.axis === 'R') rMax = Math.max(rMax, y); else lMax = Math.max(lMax, y);
        }));
        (cfg.markers || []).forEach(m => { if (m.axis === 'R') rMax = Math.max(rMax, m.y); else lMax = Math.max(lMax, m.y); });
        const xs = niceMax(xMaxRaw, 6), ls = niceMax(lMax * 1.05, 5), rs = niceMax(rMax * 1.05, 5);
        if (cfg.yR && cfg.yR.max) { rs.max = cfg.yR.max; rs.step = cfg.yR.step; }
        const X = x => M.l + x / xs.max * pw;
        const YL = y => M.t + ph - y / ls.max * ph;
        const YR = y => M.t + ph - y / rs.max * ph;

        const defs = el('defs', {}, svg);
        const clip = el('clipPath', { id: 'clip-' + host.id }, defs);
        el('rect', { x: M.l, y: M.t, width: pw, height: ph }, clip);

        // bands
        (cfg.bands || []).forEach(b => {
            el('rect', { x: X(b.x0), y: M.t, width: Math.max(0, X(Math.min(b.x1, xs.max)) - X(b.x0)), height: ph, fill: b.color }, svg);
            if (b.label) {
                const tx = el('text', { x: X(b.x0) + 6, y: M.t + 14, class: 'ch-band' }, svg);
                tx.textContent = b.label;
            }
        });

        // grid & axes
        for (let v = 0; v <= ls.max + 1e-9; v += ls.step) {
            el('line', { x1: M.l, x2: M.l + pw, y1: YL(v), y2: YL(v), class: 'ch-grid' }, svg);
            const t = el('text', { x: M.l - 8, y: YL(v) + 4, class: 'ch-tick', 'text-anchor': 'end' }, svg);
            t.textContent = (cfg.fmtL || fmtTick)(v);
        }
        if (cfg.yR) {
            for (let v = 0; v <= rs.max + 1e-9; v += rs.step) {
                const t = el('text', { x: M.l + pw + 8, y: YR(v) + 4, class: 'ch-tick', 'text-anchor': 'start' }, svg);
                t.textContent = (cfg.fmtR || fmtTick)(v);
            }
        }
        // 窄螢幕時刻度文字會互疊，依最長標籤寬度跳格標示
        const xLblW = (cfg.fmtX || fmtTick)(xs.max).length * 6.4 + 10, xSkip = Math.max(1, Math.ceil(xLblW / (xs.step / xs.max * pw)));
        for (let v = 0, i = 0; v <= xs.max + 1e-9; v += xs.step, i++) {
            el('line', { x1: X(v), x2: X(v), y1: M.t, y2: M.t + ph, class: 'ch-grid ch-grid-v' }, svg);
            if (i % xSkip) continue;
            const t = el('text', { x: X(v), y: M.t + ph + 16, class: 'ch-tick', 'text-anchor': 'middle' }, svg);
            t.textContent = (cfg.fmtX || fmtTick)(v);
        }
        el('line', { x1: M.l, x2: M.l + pw, y1: M.t + ph, y2: M.t + ph, class: 'ch-axis' }, svg);
        const xl = el('text', { x: M.l + pw / 2, y: H - 6, class: 'ch-label', 'text-anchor': 'middle' }, svg);
        xl.textContent = cfg.xLabel;
        const yl = el('text', { x: 12, y: M.t + ph / 2, class: 'ch-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${M.t + ph / 2})` }, svg);
        yl.textContent = cfg.yL.label;
        if (cfg.yR) {
            const yr = el('text', { x: W - 10, y: M.t + ph / 2, class: 'ch-label', 'text-anchor': 'middle', transform: `rotate(90 ${W - 10} ${M.t + ph / 2})` }, svg);
            yr.textContent = cfg.yR.label;
        }

        // series
        const g = el('g', { 'clip-path': `url(#clip-${host.id})` }, svg);
        cfg.series.forEach((s, i) => {
            const Y = s.axis === 'R' ? YR : YL;
            const d = s.pts.map(([x, y], j) => `${j ? 'L' : 'M'}${X(x).toFixed(1)},${Y(Math.max(0, y)).toFixed(1)}`).join('');
            if (s.fill) {
                const gid = `grad-${host.id}-${i}`;
                const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
                el('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.22 }, lg);
                el('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }, lg);
                const last = s.pts[s.pts.length - 1], first = s.pts[0];
                el('path', { d: `${d}L${X(last[0])},${M.t + ph}L${X(first[0])},${M.t + ph}Z`, fill: `url(#${gid})` }, g);
            }
            el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2, 'stroke-dasharray': s.dash || '', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        });

        // markers
        (cfg.markers || []).forEach(m => {
            const Y = m.axis === 'R' ? YR : YL;
            const cx = X(m.x), cy = Y(m.y);
            if (cx < M.l - 1 || cx > M.l + pw + 1) return;
            if (m.shape === 'diamond') {
                el('path', { d: `M${cx},${cy - 7}L${cx + 7},${cy}L${cx},${cy + 7}L${cx - 7},${cy}Z`, fill: '#fff', stroke: m.color, 'stroke-width': 2.5 }, svg);
            } else if (m.shape === 'ring') {
                el('circle', { cx, cy, r: 6, fill: '#fff', stroke: m.color, 'stroke-width': 2.5 }, svg);
            } else {
                el('circle', { cx, cy, r: 10, fill: m.color, opacity: 0.18 }, svg);
                el('circle', { cx, cy, r: 5.5, fill: m.color, stroke: '#fff', 'stroke-width': 2 }, svg);
            }
            if (m.label) {
                const right = cx < M.l + pw - 90;
                const t = el('text', { x: cx + (right ? 12 : -12), y: cy - 10, class: 'ch-mlabel', 'text-anchor': right ? 'start' : 'end', fill: m.color }, svg);
                t.textContent = m.label;
            }
        });

        // hover
        if (cfg.hover !== false) {
            const vline = el('line', { y1: M.t, y2: M.t + ph, class: 'ch-hover', visibility: 'hidden' }, svg);
            const tip = document.createElement('div');
            tip.className = 'ch-tip';
            tip.hidden = true;
            host.appendChild(tip);
            const overlay = el('rect', { x: M.l, y: M.t, width: pw, height: ph, fill: 'transparent' }, svg);
            const move = ev => {
                const rect = svg.getBoundingClientRect();
                const px = ev.clientX - rect.left;
                const xv = (px - M.l) / pw * xs.max;
                vline.setAttribute('x1', px); vline.setAttribute('x2', px);
                vline.setAttribute('visibility', 'visible');
                const rows = cfg.series.filter(s => !s.noTip).map(s => {
                    const y = interp(s.pts, xv);
                    if (y === null) return '';
                    const f = s.axis === 'R' ? (cfg.fmtR || fmtTick) : (cfg.fmtL || fmtTick);
                    return `<div><i style="background:${s.color}"></i>${s.name}<b>${f(y, true)}${s.unit ? ' ' + s.unit : ''}</b></div>`;
                }).join('');
                tip.innerHTML = `<div class="ch-tip-h">${cfg.xLabel.split('(')[0].trim()} ${(cfg.fmtX || fmtTick)(xv, true)}</div>${rows}`;
                tip.hidden = false;
                const tw = tip.offsetWidth;
                tip.style.left = (px + 14 + tw > W ? px - 14 - tw : px + 14) + 'px';
                tip.style.top = (M.t + 6) + 'px';
            };
            overlay.addEventListener('pointermove', move);
            overlay.addEventListener('pointerleave', () => { vline.setAttribute('visibility', 'hidden'); tip.hidden = true; });
        }
    }

    function fmtTick(v, precise) {
        const a = Math.abs(v);
        if (precise) return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
        return a >= 1000 ? v.toLocaleString() : (Math.round(v * 1000) / 1000).toString();
    }

    return { render };
})();
