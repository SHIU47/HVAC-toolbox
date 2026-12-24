/* =========================================================================
 * 空氣線圖 (ASHRAE 型式：橫軸乾球、右縱軸含濕量) — SVG
 * 依實際大氣壓繪製飽和線、等 RH、等焓、等比容線，標出 A / B 狀態點
 * ========================================================================= */
const PsyChart = (() => {
    const NS = 'http://www.w3.org/2000/svg';
    const M = { l: 18, r: 58, t: 16, b: 42 };

    function create(host, opts) {
        const L = opts.labels;
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'psy');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', L.aria);
        host.appendChild(svg);
        const ro = document.createElement('div');
        ro.className = 'readout';
        ro.hidden = true;
        host.appendChild(ro);

        let cfg = null, geo = null;

        function render(c) {
            cfg = c || cfg;
            if (!cfg) return;
            const W = Math.max(240, host.clientWidth - (host.clientWidth < 480 ? 4 : 20));
            const H = Math.round(Math.min(620, Math.max(340, W * 0.56)));
            svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
            svg.setAttribute('height', H);
            geo = layout(cfg, W, H);
            svg.innerHTML = draw(cfg, geo, L);
        }

        // 游標讀值
        svg.addEventListener('pointermove', e => {
            if (!geo) return;
            const r = svg.getBoundingClientRect();
            const sx = geo.W / r.width;
            const x = (e.clientX - r.left) * sx, y = (e.clientY - r.top) * sx;
            const t = geo.tx(x), Wg = geo.wy(y);
            const cross = svg.querySelector('.cross-g');
            if (t < geo.t0 || t > geo.t1 || Wg < 0 || Wg > geo.wMax || Wg / 1000 > Psy.wsat(t, cfg.P)) {
                ro.hidden = true;
                if (cross) cross.setAttribute('visibility', 'hidden');
                return;
            }
            const s = Psy.state(t, Wg / 1000, cfg.P);
            if (cross) {
                cross.setAttribute('visibility', 'visible');
                cross.children[0].setAttribute('x1', x); cross.children[0].setAttribute('x2', x);
                cross.children[0].setAttribute('y1', y); cross.children[0].setAttribute('y2', geo.y1);
                cross.children[1].setAttribute('x1', x); cross.children[1].setAttribute('x2', geo.x1);
                cross.children[1].setAttribute('y1', y); cross.children[1].setAttribute('y2', y);
            }
            const f = (v, d) => v.toFixed(d);
            ro.innerHTML = `${L.db} <b>${f(s.t, 1)}</b> °C · ${L.rh} <b>${f(s.rh, 1)}</b> %<br>` +
                `${L.w} <b>${f(s.W * 1000, 2)}</b> g/kg · ${L.h} <b>${f(s.h, 1)}</b> kJ/kg<br>` +
                `${L.wb} <b>${f(s.wb, 1)}</b> °C · ${L.dp} <b>${f(s.dp, 1)}</b> °C · v <b>${f(s.v, 3)}</b>`;
            ro.hidden = false;
            const px = (e.clientX - host.getBoundingClientRect().left);
            const py = (e.clientY - host.getBoundingClientRect().top);
            const flip = px > host.clientWidth - 260;
            ro.style.left = px + 'px';
            ro.style.top = py + 'px';
            ro.style.transform = flip ? 'translate(calc(-100% - 12px), -50%)' : 'translate(12px, -50%)';
        });
        svg.addEventListener('pointerleave', () => {
            ro.hidden = true;
            const cross = svg.querySelector('.cross-g');
            if (cross) cross.setAttribute('visibility', 'hidden');
        });

        new ResizeObserver(() => render()).observe(host);
        return { render };
    }

    // ---------- 座標範圍 ----------
    function layout(cfg, W, H) {
        const pts = cfg.points.map(p => p.st);
        const ceil5 = v => Math.ceil(v / 5) * 5, floor5 = v => Math.floor(v / 5) * 5;
        const t0 = Math.max(-30, Math.min(-10, ...pts.map(s => floor5(Math.min(s.t, s.dp) - 3))));
        const t1 = Math.min(70, Math.max(50, ...pts.map(s => ceil5(s.t + 3))));
        const wMax = Math.min(120, Math.max(30, ...pts.map(s => ceil5(s.W * 1000 + 3))));
        const x0 = M.l, x1 = W - M.r, y0 = M.t, y1 = H - M.b;
        const X = t => x0 + (t - t0) / (t1 - t0) * (x1 - x0);
        const Y = w => y1 - w / wMax * (y1 - y0);
        return {
            W, H, t0, t1, wMax, x0, x1, y0, y1, X, Y,
            tx: x => t0 + (x - x0) / (x1 - x0) * (t1 - t0),
            wy: y => (y1 - y) / (y1 - y0) * wMax
        };
    }

    // 二分法：f 在 [lo, hi] 單調
    function solve(f, lo, hi) {
        let flo = f(lo);
        for (let i = 0; i < 60; i++) {
            const mid = (lo + hi) / 2, fm = f(mid);
            if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid;
        }
        return (lo + hi) / 2;
    }

    // ---------- 繪製 ----------
    function draw(cfg, g, L) {
        const P = cfg.P;
        const { X, Y, t0, t1, wMax, x0, x1, y0, y1 } = g;
        const ws = t => Psy.wsat(t, P) * 1000;
        const path = arr => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
        // 飽和線與頂邊交點
        const tTop = ws(t1) > wMax ? solve(t => ws(t) - wMax, t0, t1) : t1;
        const out = [];
        const slim = g.W < 560;                       // 窄螢幕：標籤減半，避免互疊

        // 格線
        const wStep = wMax > 60 ? 10 : wMax > 30 ? 5 : 2;
        let grid = '';
        for (let t = Math.ceil(t0 / 5) * 5; t <= t1; t += 5) grid += `<line class="g" x1="${X(t)}" x2="${X(t)}" y1="${y0}" y2="${y1}"/>`;
        for (let w = wStep; w <= wMax; w += wStep) grid += `<line class="g" x1="${x0}" x2="${x1}" y1="${Y(w)}" y2="${Y(w)}"/>`;
        out.push(grid);

        // 飽和線以上區域
        const sat = [];
        for (let t = t0; t < tTop; t += 0.25) sat.push([t, ws(t)]);
        sat.push([tTop, Math.min(ws(tTop), wMax)]);
        out.push(`<path class="out" d="${path(sat)}L${X(tTop)},${y0}L${x0},${y0}Z"/>`);

        // 等比容線
        const RDA = 0.287042;
        let vl = '';
        for (let v = 0.70; v <= 1.20; v = Math.round((v + 0.02) * 100) / 100) {
            const tv = W => v * P / (RDA * (1 + 1.607858 * W / 1000)) - 273.15;
            if (tv(0) < t0 || tv(0) > t1) continue;
            // 與飽和線 / 頂邊交點
            let wEnd = solve(W => ws(tv(W)) - W, 0, wMax * 1.5);
            wEnd = Math.min(wEnd, wMax);
            const seg = [];
            for (let i = 0; i <= 8; i++) { const W = wEnd * i / 8; seg.push([tv(W), W]); }
            vl += `<path class="v" d="${path(seg)}"/>`;
            if (X(tv(0)) < x1 - 20 && !(slim && Math.round(v * 100) % 4)) vl += `<text class="v-l" x="${X(tv(0)) - 4}" y="${y1 - 16}">${v.toFixed(2)}</text>`;
        }
        out.push(vl);

        // 等焓線
        let hl = '';
        const hMin = Math.ceil(Psy.enthalpy(t0, 0) / 10) * 10;
        const hMax = Psy.enthalpy(t1, wMax / 1000);
        const tAtHW = (h, W) => (h - 2501 * W / 1000) / (1.006 + 1.86 * W / 1000);
        for (let h = hMin; h <= hMax; h += 10) {
            // 上端：飽和線或頂邊
            let tS = solve(t => Psy.enthalpy(t, ws(t) / 1000) - h, t0 - 40, t1 + 10);
            let wS = ws(tS);
            if (wS > wMax) { wS = wMax; tS = tAtHW(h, wMax); }
            // 下端：W = 0 或右邊界
            let wE = 0;
            if (tAtHW(h, 0) > t1) wE = (h - 1.006 * t1) / (2501 + 1.86 * t1) * 1000;
            if (wE >= wS || tS > t1) continue;
            const seg = [];
            for (let i = 0; i <= 6; i++) { const W = wS + (wE - wS) * i / 6; seg.push([tAtHW(h, W), W]); }
            const vis = seg.filter(p => p[0] >= t0);
            if (vis.length < 2) continue;
            hl += `<path class="h" d="${path(vis)}"/>`;
            if (tS >= t0 && wS < wMax - 0.5 && !(slim && h % 20)) hl += `<text class="h-l" x="${X(tS) - 4}" y="${Y(wS) - 4}" text-anchor="end">${h}</text>`;
        }
        out.push(hl);

        // 等 RH 線
        let rl = '', lastTopX = Infinity;
        for (let rh = 10; rh <= 90; rh += 10) {
            const wr = t => Psy.wFromPw(rh / 100 * Psy.pws(t), P) * 1000;
            const tEnd = wr(t1) > wMax ? solve(t => wr(t) - wMax, t0, t1) : t1;
            const seg = [];
            for (let t = t0; t < tEnd; t += 0.5) seg.push([t, wr(t)]);
            seg.push([tEnd, Math.min(wr(tEnd), wMax)]);
            rl += `<path class="rh" d="${path(seg)}"/>`;
            const lx = X(tEnd), ly = Y(Math.min(wr(tEnd), wMax));
            if (tEnd < t1 && lastTopX - lx < 26 && lastTopX > lx) continue;          // 頂邊標籤太擠就略過
            if (tEnd < t1) lastTopX = lx;
            rl += tEnd < t1
                ? `<text class="rh-l" x="${lx + 2}" y="${ly + 11}">${rh}%</text>`
                : `<text class="rh-l" x="${lx - 3}" y="${ly - 3}" text-anchor="end">${rh}%</text>`;
        }
        out.push(rl);
        out.push(`<path class="sat" d="${path(sat)}"/>`);

        // 軸
        let ax = `<g class="ax"><line x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}" stroke="#94A3B8"/><line x1="${x1}" x2="${x1}" y1="${y0}" y2="${y1}" stroke="#94A3B8"/>`;
        for (let t = Math.ceil(t0 / 5) * 5; t <= t1; t += 5) ax += `<line x1="${X(t)}" x2="${X(t)}" y1="${y1}" y2="${y1 + 4}" stroke="#94A3B8"/>` + (slim && t % 10 ? '' : `<text x="${X(t)}" y="${y1 + 15}" text-anchor="middle">${t}</text>`);
        for (let w = 0; w <= wMax; w += wStep) ax += `<line x1="${x1}" x2="${x1 + 4}" y1="${Y(w)}" y2="${Y(w)}" stroke="#94A3B8"/><text x="${x1 + 7}" y="${Y(w) + 3.5}">${w}</text>`;
        ax += `</g><text class="ax-t" x="${(x0 + x1) / 2}" y="${g.H - 6}" text-anchor="middle">${L.axT}</text>`;
        ax += `<text class="ax-t" transform="translate(${g.W - 8},${(y0 + y1) / 2}) rotate(90)" text-anchor="middle">${L.axW}</text>`;
        ax += `<text x="${x0 + 6}" y="${y0 + 14}" style="font-size:10.5px;fill:#334155">P = ${P.toFixed(3)} kPa</text>`;
        out.push(ax);

        // 狀態點投影
        let pj = '';
        cfg.points.forEach(p => {
            const s = p.st, c = p.color, px = X(s.t), py = Y(s.W * 1000);
            const dpx = X(s.dp), wbx = X(s.wb), wby = Y(ws(s.wb));
            pj += `<g stroke="${c}"><line class="proj" x1="${px}" x2="${px}" y1="${py}" y2="${y1}"/>` +
                `<line class="proj" x1="${px}" x2="${x1}" y1="${py}" y2="${py}"/>` +
                (s.dp >= t0 ? `<line class="proj" x1="${px}" x2="${dpx}" y1="${py}" y2="${py}"/>` : '') +
                `<line class="proj" x1="${px}" x2="${wbx}" y1="${py}" y2="${wby}"/></g>`;
            if (s.dp >= t0) pj += `<circle cx="${dpx}" cy="${py}" r="3" fill="#fff" stroke="${c}" stroke-width="1.5"/><text class="tag" x="${dpx - 5}" y="${py + 12}" text-anchor="end" fill="${c}">${L.dp} ${s.dp.toFixed(1)}</text>`;
            pj += `<rect x="${wbx - 3}" y="${wby - 3}" width="6" height="6" fill="#fff" stroke="${c}" stroke-width="1.5"/><text class="tag" x="${wbx - 6}" y="${wby - 6}" text-anchor="end" fill="${c}">${L.wb} ${s.wb.toFixed(1)}</text>`;
            pj += `<text class="tag" x="${px}" y="${y1 - 4}" text-anchor="middle" fill="${c}" style="paint-order:stroke;stroke:#fff;stroke-width:3px">${s.t.toFixed(1)}</text>`;
            pj += `<text class="tag" x="${x1 - 4}" y="${py - 4}" text-anchor="end" fill="${c}" style="paint-order:stroke;stroke:#fff;stroke-width:3px">${(s.W * 1000).toFixed(2)}</text>`;
        });
        out.push(pj);

        // 處理線 A → B
        const [A, B] = cfg.points;
        const ax1 = X(A.st.t), ay1 = Y(A.st.W * 1000), bx = X(B.st.t), by = Y(B.st.W * 1000);
        const len = Math.hypot(bx - ax1, by - ay1);
        out.push(`<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#0F172A"/></marker></defs>`);
        if (len > 16) {
            const k = (len - 9) / len;
            out.push(`<line class="proc" x1="${ax1}" y1="${ay1}" x2="${ax1 + (bx - ax1) * k}" y2="${ay1 + (by - ay1) * k}" marker-end="url(#arr)"/>`);
        }
        cfg.points.forEach(p => {
            const px = X(p.st.t), py = Y(p.st.W * 1000);
            out.push(`<circle cx="${px}" cy="${py}" r="6.5" fill="${p.color}" stroke="#fff" stroke-width="2.5"/>` +
                `<text class="pt-lbl" x="${px + 9}" y="${py - 9}" fill="${p.color}" style="paint-order:stroke;stroke:#fff;stroke-width:3.5px">${p.key}</text>`);
        });

        out.push(`<g class="cross-g" visibility="hidden"><line class="cross"/><line class="cross"/></g>`);
        return out.join('');
    }

    return { create };
})();
