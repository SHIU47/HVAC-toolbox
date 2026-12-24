/* 無塵室 — 質量守恆流場 + 粒子追蹤引擎 (側牆回風 / 高架地板回風)
 *
 * 流場：各區以有限體積法解勢流 ∇·(K∇φ) = 0 (PCG 收斂至 1e-8)，速度 u = K∇φ；粒子以 Pollock 面速度內插追蹤
 *   - 無塵室：上 = FFU 出風；回風 = 側牆低位回風口 或 有孔地板；機台/柱/夾道為實體；K_y = 3 模擬 FFU 下吹動量
 *             製程排氣 = 機台頂部體積匯；正壓滲漏 (MAU − EXH) = 圍護均勻外洩
 *   - 地板下/Sub-Fab (高架)：地板入流 → DCC (擋板封閉，僅盤管可通過) → 豎井下部進風口
 *   - 回風夾道/豎井：各自 3D 勢流
 *   - 靜壓層：夾道頂 (或頂部 DCC) 出風 + MAU 新風 → FFU 吸入口
 * 粒子：u = u_場 + u_浮力 (機台局部 Ri) + u'_紊流 (Ornstein-Uhlenbeck，區域均勻 σ)
 * 單位：輸入 mm，內部 m、m/s
 */
(function () {
    'use strict';
    const SPEED = 4;                       // 視覺時間加速 (模擬秒 / 實際秒)
    const TAU = 0.8;                       // 紊流時間尺度 s

    function domain(x0, y0, z0, Lx, Ly, Lz, dxT, dyT, ky) {
        const nx = Math.max(4, Math.round(Lx / dxT)), nz = Math.max(4, Math.round(Lz / dxT)), ny = Math.max(3, Math.round(Ly / dyT));
        const n = nx * ny * nz;
        return { x0, y0, z0, nx, ny, nz, n, dx: Lx / nx, dy: Ly / ny, dz: Lz / nz, ky: ky || 1,
            solid: new Uint8Array(n), tag: new Int16Array(n).fill(-1), S: new Float64Array(n), bf: new Float32Array(n * 6),
            phi: new Float64Array(n), fv: new Float32Array(n * 6) };
    }
    const id = (d, i, j, k) => (k * d.ny + j) * d.nx + i;
    const cx = (d, i) => d.x0 + (i + 0.5) * d.dx, cy = (d, j) => d.y0 + (j + 0.5) * d.dy, cz = (d, k) => d.z0 + (k + 0.5) * d.dz;
    const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    const cellAt = (d, x, y, z) => {
        const i = Math.floor((x - d.x0) / d.dx), j = Math.floor((y - d.y0) / d.dy), k = Math.floor((z - d.z0) / d.dz);
        if (i < 0 || j < 0 || k < 0 || i >= d.nx || j >= d.ny || k >= d.nz) return -1;
        return id(d, i, j, k);
    };
    function markBox(d, x0, x1, y0, y1, z0, z1, tag) {       // 以格心判定
        for (let k = 0; k < d.nz; k++) { const z = cz(d, k); if (z < z0 || z > z1) continue;
            for (let j = 0; j < d.ny; j++) { const y = cy(d, j); if (y < y0 || y > y1) continue;
                for (let i = 0; i < d.nx; i++) { const x = cx(d, i); if (x < x0 || x > x1) continue;
                    const c = id(d, i, j, k); d.solid[c] = 1; if (tag != null) d.tag[c] = tag; } } }
    }
    // 邊界面速度 (沿軸向帶號) → 源項
    function buildSources(d, vol) {
        const Ax = d.dy * d.dz, Ay = d.dx * d.dz, Az = d.dx * d.dy, bf = d.bf;
        for (let c = 0; c < d.n; c++) {
            if (d.solid[c]) { d.S[c] = 0; continue; }
            const b = c * 6;
            d.S[c] = (bf[b] - bf[b + 1]) * Ax + (bf[b + 2] - bf[b + 3]) * Ay + (bf[b + 4] - bf[b + 5]) * Az + (vol ? vol[c] : 0);
        }
    }
    // MIC(0) 預條件共軛梯度：Σ a(φ − φ_nb) = −S (對稱半正定、Neumann 相容)，收斂至相對殘差 tol
    function solve(d, maxIt, tol) {
        const { nx, ny, nz, n, phi, S, solid } = d;
        const ax = d.dy * d.dz / d.dx, ay = d.ky * d.dx * d.dz / d.dy, az = d.dx * d.dy / d.dz;
        const sx = 1, sy = nx, sz = nx * ny;
        const diag = new Float64Array(n), pi = new Float64Array(n), pj = new Float64Array(n), pk = new Float64Array(n);   // pi/pj/pk = A(c, c+1/+nx/+nxny) (≤0)
        for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const c = (k * ny + j) * nx + i; if (solid[c]) continue; let a = 0;
            if (i > 0 && !solid[c - sx]) a += ax; if (i < nx - 1 && !solid[c + sx]) { a += ax; pi[c] = -ax; }
            if (j > 0 && !solid[c - sy]) a += ay; if (j < ny - 1 && !solid[c + sy]) { a += ay; pj[c] = -ay; }
            if (k > 0 && !solid[c - sz]) a += az; if (k < nz - 1 && !solid[c + sz]) { a += az; pk[c] = -az; }
            diag[c] = a;
        }
        // MIC(0) 因子 (Bridson, τ = 0.97)
        const pc = new Float64Array(n), TAU_M = 0.97, SIG = 0.25;
        for (let c = 0; c < n; c++) { if (!diag[c]) continue;
            const i = c % nx, j = ((c / nx) | 0) % ny, k = (c / sz) | 0;
            let e = diag[c];
            if (i > 0 && diag[c - sx]) { const m = c - sx, t = pi[m] * pc[m]; e -= t * t + TAU_M * pi[m] * (pj[m] + pk[m]) * pc[m] * pc[m]; }
            if (j > 0 && diag[c - sy]) { const m = c - sy, t = pj[m] * pc[m]; e -= t * t + TAU_M * pj[m] * (pi[m] + pk[m]) * pc[m] * pc[m]; }
            if (k > 0 && diag[c - sz]) { const m = c - sz, t = pk[m] * pc[m]; e -= t * t + TAU_M * pk[m] * (pi[m] + pj[m]) * pc[m] * pc[m]; }
            if (e < SIG * diag[c]) e = diag[c];
            pc[c] = 1 / Math.sqrt(e);
        }
        const qq = new Float64Array(n);
        const precon = (r, z) => {
            for (let c = 0; c < n; c++) { if (!diag[c]) { qq[c] = 0; continue; }
                let t = r[c];
                if (c >= sx && diag[c - sx] && c % nx) t -= pi[c - sx] * pc[c - sx] * qq[c - sx];
                if (c >= sy && diag[c - sy] && ((c / nx) | 0) % ny) t -= pj[c - sy] * pc[c - sy] * qq[c - sy];
                if (c >= sz && diag[c - sz]) t -= pk[c - sz] * pc[c - sz] * qq[c - sz];
                qq[c] = t * pc[c]; }
            for (let c = n - 1; c >= 0; c--) { if (!diag[c]) { z[c] = 0; continue; }
                let t = qq[c];
                if (pi[c]) t -= pi[c] * pc[c] * z[c + sx];
                if (pj[c]) t -= pj[c] * pc[c] * z[c + sy];
                if (pk[c]) t -= pk[c] * pc[c] * z[c + sz];
                z[c] = t * pc[c]; }
        };
        const Amul = (x, out) => { for (let c = 0; c < n; c++) { if (!diag[c]) { out[c] = 0; continue; }
            let s2 = diag[c] * x[c];
            if (pi[c]) s2 += pi[c] * x[c + sx]; if (c >= sx && pi[c - sx]) s2 += pi[c - sx] * x[c - sx];
            if (pj[c]) s2 += pj[c] * x[c + sy]; if (c >= sy && pj[c - sy]) s2 += pj[c - sy] * x[c - sy];
            if (pk[c]) s2 += pk[c] * x[c + sz]; if (c >= sz && pk[c - sz]) s2 += pk[c - sz] * x[c - sz];
            out[c] = s2; } };
        // 相容性：Neumann 問題需 ΣS = 0，殘餘量平均扣除 (僅數值誤差)
        let sm = 0, nf = 0; for (let c = 0; c < n; c++) if (diag[c]) { sm += S[c]; nf++; }
        if (nf) { sm /= nf; for (let c = 0; c < n; c++) if (diag[c]) S[c] -= sm; }
        const r = new Float64Array(n), z = new Float64Array(n), pv = new Float64Array(n), q = new Float64Array(n);
        let bn = 0; for (let c = 0; c < n; c++) { const b = diag[c] ? -S[c] : 0; bn += b * b; }
        bn = Math.sqrt(bn) || 1;
        Amul(phi, q);
        for (let c = 0; c < n; c++) r[c] = diag[c] ? -S[c] - q[c] : 0;
        precon(r, z); let rz = 0; for (let c = 0; c < n; c++) { pv[c] = z[c]; rz += r[c] * z[c]; }
        let it = 0;
        for (; it < maxIt; it++) {
            Amul(pv, q); let pq = 0; for (let c = 0; c < n; c++) pq += pv[c] * q[c]; if (!pq) break;
            const al = rz / pq; let rn = 0;
            for (let c = 0; c < n; c++) { phi[c] += al * pv[c]; r[c] -= al * q[c]; rn += r[c] * r[c]; }
            if (Math.sqrt(rn) / bn < tol) break;
            precon(r, z); let rz2 = 0; for (let c = 0; c < n; c++) rz2 += r[c] * z[c];
            const be = rz2 / rz; rz = rz2; for (let c = 0; c < n; c++) pv[c] = z[c] + be * pv[c];
        }
        d.iters = it;
    }
    function velocities(d) {
        const { nx, ny, nz, phi, solid, bf } = d, sx = 1, sy = nx, sz = nx * ny;
        for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const c = (k * ny + j) * nx + i, b = c * 6; if (solid[c]) continue;
            const uw = (i > 0 && !solid[c - sx]) ? (phi[c] - phi[c - sx]) / d.dx : bf[b];
            const ue = (i < nx - 1 && !solid[c + sx]) ? (phi[c + sx] - phi[c]) / d.dx : bf[b + 1];
            const vs = (j > 0 && !solid[c - sy]) ? d.ky * (phi[c] - phi[c - sy]) / d.dy : bf[b + 2];
            const vn = (j < ny - 1 && !solid[c + sy]) ? d.ky * (phi[c + sy] - phi[c]) / d.dy : bf[b + 3];
            const wb = (k > 0 && !solid[c - sz]) ? (phi[c] - phi[c - sz]) / d.dz : bf[b + 4];
            const wf = (k < nz - 1 && !solid[c + sz]) ? (phi[c + sz] - phi[c]) / d.dz : bf[b + 5];
            const fv = d.fv; fv[b] = uw; fv[b + 1] = ue; fv[b + 2] = vs; fv[b + 3] = vn; fv[b + 4] = wb; fv[b + 5] = wf;
        }
    }
    // 面速度內插 (Pollock)：格內各分量沿自身軸線性變化 → 離散無散度、壁面法向速度 = 0
    function sample(d, x, y, z, out) {
        let fx = (x - d.x0) / d.dx, fy = (y - d.y0) / d.dy, fz = (z - d.z0) / d.dz;
        const i = Math.max(0, Math.min(d.nx - 1, Math.floor(fx))), j = Math.max(0, Math.min(d.ny - 1, Math.floor(fy))), k = Math.max(0, Math.min(d.nz - 1, Math.floor(fz)));
        const c = id(d, i, j, k);
        if (d.solid[c]) { out[0] = out[1] = out[2] = 0; return; }
        const tx = Math.max(0, Math.min(1, fx - i)), ty = Math.max(0, Math.min(1, fy - j)), tz = Math.max(0, Math.min(1, fz - k)), b = c * 6, f = d.fv;
        out[0] = f[b] + (f[b + 1] - f[b]) * tx; out[1] = f[b + 2] + (f[b + 3] - f[b + 2]) * ty; out[2] = f[b + 4] + (f[b + 5] - f[b + 4]) * tz;
    }
    // 連續方程殘差 (檢核用)：max |Σ通量 − 源| / 單格 FFU 流量
    function residual(d, vol) {
        const Ax = d.dy * d.dz, Ay = d.dx * d.dz, Az = d.dx * d.dy; let mx = 0, ref = 0;
        for (let c = 0; c < d.n; c++) { if (d.solid[c]) continue; const b = c * 6, f = d.fv;
            const r = (f[b + 1] - f[b]) * Ax + (f[b + 3] - f[b + 2]) * Ay + (f[b + 5] - f[b + 4]) * Az - (vol ? vol[c] : 0);
            mx = Math.max(mx, Math.abs(r)); ref = Math.max(ref, Math.abs(f[b + 3]) * Ay, Math.abs(f[b + 1]) * Ax); }
        return ref > 0 ? mx / ref : 0;
    }
    // 標準常態亂數查表 (Box–Muller 預先產生)
    const GN = new Float32Array(8192); for (let i = 0; i < GN.length; i++) { let u = 0; while (u === 0) u = Math.random(); GN[i] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
    const gauss = () => GN[(Math.random() * 8192) | 0];


    // 盤管平面：盤管本體可通過，其上方 (至 yTop) 與 [a0,a1] 範圍內其餘部分為擋板
    function coilPlane(d, cl, a0, a1, yTop, onOpen) {
        const alongZ = cl.d >= cl.w;
        const c0 = alongZ ? cl.z - cl.d / 2 : cl.x - cl.w / 2, c1 = alongZ ? cl.z + cl.d / 2 : cl.x + cl.w / 2;
        const pi = alongZ ? Math.floor((cl.x - d.x0) / d.dx) : Math.floor((cl.z - d.z0) / d.dz);
        if (pi < 0 || pi >= (alongZ ? d.nx : d.nz)) return;
        const m = alongZ ? d.nz : d.nx;
        for (let j = 0; j < d.ny; j++) { const y = cy(d, j); if (y > yTop) continue;
            for (let q = 0; q < m; q++) {
                const a = alongZ ? cz(d, q) : cx(d, q); if (a < a0 || a > a1) continue;
                const c = alongZ ? id(d, pi, j, q) : id(d, q, j, pi);
                if (a > c0 && a < c1 && y > cl.bot && y < cl.top) { d.solid[c] = 0; d.tag[c] = -9; if (onOpen) onOpen(c, j); }   // 盤管本體
                else { d.solid[c] = 1; d.tag[c] = -8; }                                                                         // 擋板
            }
        }
    }
    // 區域 d 與實體 (tag ≥ 0 = 夾道/豎井) 相鄰之側面開口，高度帶 [yb, yt]
    function sideOpenings(d, yb, yt, band) {
        const out = [], Ax = d.dy * d.dz, Az = d.dx * d.dy, sx = 1, sz = d.nx * d.ny;
        for (let k = 0; k < d.nz; k++) for (let j = 0; j < d.ny; j++) {
            const y0 = d.y0 + j * d.dy;
            for (let i = 0; i < d.nx; i++) {
                const c = id(d, i, j, k); if (d.solid[c]) continue;
                [[i > 0, c - sx, 0, -1, Ax], [i < d.nx - 1, c + sx, 1, 1, Ax], [k > 0, c - sz, 4, -1, Az], [k < d.nz - 1, c + sz, 5, 1, Az]].forEach(([ok, nb, f, sg, A]) => {
                    if (!ok || !d.solid[nb] || d.tag[nb] < 0) return;
                    const t = d.tag[nb], b = band(t, c); if (!b) return; const fr = ov(y0, y0 + d.dy, b[0], b[1]) / d.dy;
                    if (fr > 0) out.push({ c, f, sg, a: fr * A, t });
                });
            }
        }
        return out;
    }

    function build(cfg) {
        const mm = v => v / 1000;
        const raised = cfg.mode === 'raised'; const tm = {}, t0 = performance.now(), lap = k => { tm[k] = Math.round(performance.now() - t0); };
        const W = mm(cfg.W), D = mm(cfg.D), Hr = mm(cfg.H.r), Hu = mm(cfg.H.u), vF = cfg.vFFU;
        const Hf = raised ? mm((cfg.H.f || 0) + (cfg.H.s || 0)) : 0, yU = -Hf;
        if (raised && Hf < 0.5) return null;
        const gBot = mm(cfg.grille.bot), gTop = mm(cfg.grille.bot + cfg.grille.h);
        const chases = cfg.chases.map(o => ({ x0: mm(o.x - o.w / 2), x1: mm(o.x + o.w / 2), z0: mm(o.y - o.d / 2), z1: mm(o.y + o.d / 2), Q: 0, A: mm(o.w) * mm(o.d), V: 0, inTop: 0, ucoil: false }));
        if (!chases.length || !cfg.ffus.length) return null;
        const dxT = Math.max(0.5, Math.max(W, D) / 110);
        const inCh = (ch, x, z, e) => x > ch.x0 - e && x < ch.x1 + e && z > ch.z0 - e && z < ch.z1 + e;

        // ================= 無塵室
        const R = domain(-W / 2, 0, -D / 2, W, Hr, D, dxT, 0.45, 3);
        chases.forEach((c, t) => markBox(R, c.x0, c.x1, -1, Hr + 1, c.z0, c.z1, t));
        (cfg.pillars || []).forEach(p => markBox(R, mm(p.x - p.w / 2), mm(p.x + p.w / 2), -1, Hr + 1, mm(p.z - p.d / 2), mm(p.z + p.d / 2), -2));
        cfg.machines.forEach(m => markBox(R, mm(m.x - m.w / 2), mm(m.x + m.w / 2), -1, mm(m.h), mm(m.z - m.d / 2), mm(m.z + m.d / 2), -3));
        const AyR = R.dx * R.dz, AxR = R.dy * R.dz, AzR = R.dx * R.dy;
        let Qffu = 0;
        const ffuR = cfg.ffus.map(f => [mm(f.x - f.w / 2), mm(f.x + f.w / 2), mm(f.y - f.d / 2), mm(f.y + f.d / 2)]);
        for (let k = 0; k < R.nz; k++) for (let i = 0; i < R.nx; i++) {
            const c = id(R, i, R.ny - 1, k); if (R.solid[c]) continue;
            const x0 = R.x0 + i * R.dx, z0 = R.z0 + k * R.dz; let a = 0;
            ffuR.forEach(r => { a += ov(x0, x0 + R.dx, r[0], r[1]) * ov(z0, z0 + R.dz, r[2], r[3]); });
            if (a > 0) { const fr = Math.min(1, a / AyR); R.bf[c * 6 + 3] = -vF * fr; Qffu += vF * fr * AyR; }
        }
        // 製程排氣 (機台抽氣)：體積匯
        const volR = new Float64Array(R.n), sinks = [];
        let Qsink = 0;
        (cfg.roomSinks || []).forEach(s => {
            const c = cellAt(R, mm(s.x), mm(s.y), mm(s.z)); if (c < 0 || R.solid[c]) return;
            volR[c] -= s.q; Qsink += s.q; sinks.push({ c, q: s.q });
        });
        // 正壓滲漏：MAU − EXH 由圍護 (門縫、壁板接縫) 均勻外洩
        const Qleak = Math.max(0, Math.min(0.3 * Qffu, (cfg.Qmau || 0) - Qsink));
        const perim = [];
        for (let k = 0; k < R.nz; k++) for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) {
            const c = id(R, i, j, k); if (R.solid[c]) continue;
            if (i === 0) perim.push([c, 0, -1, AxR]); if (i === R.nx - 1) perim.push([c, 1, 1, AxR]);
            if (k === 0) perim.push([c, 4, -1, AzR]); if (k === R.nz - 1) perim.push([c, 5, 1, AzR]);
        }
        const aLeak = perim.reduce((s, p) => s + p[3], 0), vLeak = aLeak > 0 ? Qleak / aLeak : 0;
        const leakCell = new Float32Array(R.n);                       // 每格外洩率 1/s (= v·A / V)
        perim.forEach(([c, f, sg]) => { R.bf[c * 6 + f] = sg * vLeak; leakCell[c] += vLeak / (f < 2 ? R.dx : R.dz); });
        const G = Math.max(0, Qffu - Qsink - Qleak);

        // 高架：先建立地板下幾何，僅與豎井進風口連通之區域其上方地板為回風開口
        let U = null, uReach = null, uOp = null;
        if (raised) {
            U = domain(-W / 2, yU, -D / 2, W, Hf, D, dxT, 0.45, 1);
            chases.forEach((c, t) => markBox(U, c.x0, c.x1, yU - 1, 1, c.z0, c.z1, t));
            (cfg.pillars || []).forEach(p => markBox(U, mm(p.x - p.w / 2), mm(p.x + p.w / 2), yU - 1, 1, mm(p.z - p.d / 2), mm(p.z + p.d / 2), -2));
            (cfg.subCoils || []).forEach(o => {
                const cl = { x: mm(o.x), z: mm(o.y), w: Math.max(mm(o.w), 0.3), d: Math.max(mm(o.d), 0.3), bot: mm(o.y0), top: mm(o.y0 + o.h) };
                const alongZ = cl.d >= cl.w;
                // 盤管後方 (下游) 之豎井
                let best = null, bd = 1e9;
                chases.forEach(ch => {
                    const ovl = alongZ ? ov(ch.z0, ch.z1, cl.z - cl.d / 2, cl.z + cl.d / 2) : ov(ch.x0, ch.x1, cl.x - cl.w / 2, cl.x + cl.w / 2); if (ovl <= 0) return;
                    const dd = alongZ ? Math.min(Math.abs(ch.x0 - cl.x), Math.abs(ch.x1 - cl.x)) : Math.min(Math.abs(ch.z0 - cl.z), Math.abs(ch.z1 - cl.z));
                    if (dd < bd) { bd = dd; best = ch; }
                });
                if (!best || bd > 3) return;
                best.ucoil = true; best.inTop = Math.max(best.inTop || yU, cl.top);
                // 盤管下游區 (盤管 → 豎井面)：唯一可進入豎井之範圍
                const ex = U.dx / 2 + 0.01, ez = U.dz / 2 + 0.01, e = 0.01; (best.down = best.down || []).push(alongZ ? { x0: Math.min(cl.x, best.x0, best.x1) - ex, x1: Math.max(cl.x, best.x0, best.x1) + ex, z0: cl.z - cl.d / 2 - e, z1: cl.z + cl.d / 2 + e } : { x0: cl.x - cl.w / 2 - e, x1: cl.x + cl.w / 2 + e, z0: Math.min(cl.z, best.z0, best.z1) - ez, z1: Math.max(cl.z, best.z0, best.z1) + ez });
                // 擋板沿盤管平面延伸至建築邊界，回風只能穿越盤管
                coilPlane(U, cl, alongZ ? -D / 2 - 1 : -W / 2 - 1, alongZ ? D / 2 + 1 : W / 2 + 1, 1);
            });
            chases.forEach(ch => { if (!ch.ucoil) ch.inTop = 0; });
            uOp = sideOpenings(U, yU, 0, (t, c) => { const ch = chases[t]; if (ch.down) { const x = cx(U, c % U.nx), z = cz(U, Math.floor(c / (U.nx * U.ny))); if (!ch.down.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) return null; } return [yU, ch.inTop]; });
            uReach = new Uint8Array(U.n); const qq = [];
            uOp.forEach(g => { if (!uReach[g.c]) { uReach[g.c] = 1; qq.push(g.c); } });
            const sx = 1, sy = U.nx, sz = U.nx * U.ny;
            while (qq.length) { const c = qq.pop(), i = c % U.nx, j = Math.floor(c / U.nx) % U.ny, k = Math.floor(c / sz);
                [[i > 0, c - sx], [i < U.nx - 1, c + sx], [j > 0, c - sy], [j < U.ny - 1, c + sy], [k > 0, c - sz], [k < U.nz - 1, c + sz]].forEach(([ok, nb]) => { if (ok && !U.solid[nb] && !uReach[nb]) { uReach[nb] = 1; qq.push(nb); } }); }
        }
        // 回風出口
        const floorOpen = new Uint8Array(R.nx * R.nz);
        let vg = 0, vFloor = 0;
        if (!raised) {                                                // 側牆低位回風口
            const gr = sideOpenings(R, 0, Hr, () => [gBot, gTop]), gA = gr.reduce((s, g) => s + g.a, 0);
            if (gA <= 0) return null;
            vg = G / gA;
            gr.forEach(g => { R.bf[g.c * 6 + g.f] = g.sg * vg * g.a / (g.f < 2 ? AxR : AzR); chases[g.t].Q += vg * g.a; });
        } else {                                                      // 高架地板 (有孔地板)
            let aF = 0;
            for (let k = 0; k < R.nz; k++) for (let i = 0; i < R.nx; i++) { const c = id(R, i, 0, k); if (!R.solid[c] && uReach[id(U, i, U.ny - 1, k)]) { floorOpen[k * R.nx + i] = 1; aF += AyR; } }
            if (aF <= 0) return null;
            vFloor = G / aF;
            for (let k = 0; k < R.nz; k++) for (let i = 0; i < R.nx; i++) if (floorOpen[k * R.nx + i]) R.bf[id(R, i, 0, k) * 6 + 2] = -vFloor;
        }
        buildSources(R, volR);
        solve(R, 3000, 1e-8);
        velocities(R);

        lap('room');
        // ================= 高架地板下 + Sub-Fab (回風 → DCC → 豎井)
        if (raised) {
            // 上邊界：有孔地板入流 (與無塵室同網格，通量逐格相等)
            for (let k = 0; k < U.nz; k++) for (let i = 0; i < U.nx; i++) if (floorOpen[k * R.nx + i]) { const c = id(U, i, U.ny - 1, k); if (!U.solid[c]) U.bf[c * 6 + 3] = -vFloor; }
            const op = uOp, oA = op.reduce((s, g) => s + g.a, 0);
            if (oA <= 0) return null;
            let qIn = 0; for (let c = 0; c < U.n; c++) if (!U.solid[c] && U.bf[c * 6 + 3] < 0) qIn -= U.bf[c * 6 + 3] * AyR;
            const vo = qIn / oA;
            const AxU = U.dy * U.dz, AzU = U.dx * U.dy;
            op.forEach(g => { U.bf[g.c * 6 + g.f] = g.sg * vo * g.a / (g.f < 2 ? AxU : AzU); chases[g.t].Q += vo * g.a; });
            buildSources(U, null);
            solve(U, 3000, 1e-8);
            velocities(U);
        }
        chases.forEach(c => { c.V = c.A > 0 ? c.Q / c.A : 0; }); lap('under');

        // ================= 回風夾道 / 豎井：各自 3D 勢流
        const coils = (cfg.coils || []).map(o => ({ x: mm(o.x), z: mm(o.y), w: mm(o.w), d: mm(o.d), bot: mm(o.y0), top: mm(o.y0 + o.h) }));
        const yC = raised ? yU : 0;
        chases.forEach(ch => {
            const C = ch.dom = domain(ch.x0, yC, ch.z0, ch.x1 - ch.x0, Hr - yC, ch.z1 - ch.z0, 0.25, 0.3, 1);
            const Ax = C.dy * C.dz, Ay = C.dx * C.dz, Az = C.dx * C.dy, e = 0.02;
            const src = raised ? U : R, b0 = raised ? yU : gBot, b1 = raised ? ch.inTop : gTop;
            const open = [];
            for (let k = 0; k < C.nz; k++) for (let j = 0; j < C.ny; j++) {
                const y0 = C.y0 + j * C.dy, fr = ov(y0, y0 + C.dy, b0, b1) / C.dy; if (fr <= 0) continue;
                const y = Math.max(src.y0 + 0.01, cy(C, j));
                for (let i = 0; i < C.nx; i++) {
                    const c = id(C, i, j, k), x = cx(C, i), z = cz(C, k);
                    const fl = (xx, zz) => { const q = cellAt(src, xx, y, zz); return q >= 0 && !src.solid[q]; };
                    if (i === 0 && fl(ch.x0 - e, z)) open.push([c, 0, 1, fr * Ax]);
                    if (i === C.nx - 1 && fl(ch.x1 + e, z)) open.push([c, 1, -1, fr * Ax]);
                    if (k === 0 && fl(x, ch.z0 - e)) open.push([c, 4, 1, fr * Az]);
                    if (k === C.nz - 1 && fl(x, ch.z1 + e)) open.push([c, 5, -1, fr * Az]);
                }
            }
            const oa = open.reduce((s, o) => s + o[3], 0);
            open.forEach(([c, f, sg, a]) => { C.bf[c * 6 + f] = sg * ch.Q / oa * a / (f < 2 ? Ax : Az); });
            const mine = coils.filter(cl => inCh(ch, cl.x, cl.z, 0.1));
            const top = [];
            for (let k = 0; k < C.nz; k++) for (let i = 0; i < C.nx; i++) {
                const x0 = C.x0 + i * C.dx, z0 = C.z0 + k * C.dz;
                if (!mine.length || mine.some(cl => ov(x0, x0 + C.dx, cl.x - Math.max(cl.w, 0.3) / 2, cl.x + Math.max(cl.w, 0.3) / 2) > 0 && ov(z0, z0 + C.dz, cl.z - Math.max(cl.d, 0.3) / 2, cl.z + Math.max(cl.d, 0.3) / 2) > 0)) top.push(id(C, i, C.ny - 1, k));
            }
            top.forEach(c => { C.bf[c * 6 + 3] = oa > 0 ? ch.Q / (top.length * Ay) : 0; });
            buildSources(C, null);
            solve(C, 3000, 1e-8);
            velocities(C);
        });

        lap('chase');
        // 機台熱羽流 (局部 Ri)：每個地面格存 [熱強度, 機台頂, 羽流高, 浮升速度]
        const heatCol = new Float32Array(R.nx * R.nz * 4);
        cfg.machines.forEach(m => {
            if (!(m.heat > 0)) return;
            let hw = m.w, hd = m.d, hz = m.z;
            if (m.heatPos === 'center') { hw /= 2; hd /= 2; } else if (m.heatPos === 'rear') { hd /= 3; hz -= m.d / 2 - hd / 2; } else if (m.heatPos === 'front') { hd /= 3; hz += m.d / 2 - hd / 2; }
            const qpp = m.heat / 100 * (cfg.kwPerM2 || 5) * 1000, dT = qpp / (1.2 * 1006 * vF);
            const clear = Math.max(0.3, Hr - mm(m.h)), Ri = 9.81 / 296 * dT * clear / (vF * vF);
            const ph = clear * Math.min(0.95, Ri / (1 + Ri)), wb = vF * (0.6 + 1.6 * Ri / (1 + Ri));
            for (let k = 0; k < R.nz; k++) { const z = cz(R, k); if (Math.abs(z - mm(hz)) > mm(hd) / 2) continue;
                for (let i = 0; i < R.nx; i++) { const x = cx(R, i); if (Math.abs(x - mm(m.x)) > mm(hw) / 2) continue;
                    const b = (k * R.nx + i) * 4; heatCol[b] = m.heat / 100; heatCol[b + 1] = mm(m.h); heatCol[b + 2] = Math.max(0.25, ph); heatCol[b + 3] = wb; } }
        });

        // ================= 上夾層（靜壓層）
        const P = domain(-W / 2, Hr, -D / 2, W, Hu, D, dxT, 0.4, 1);
        chases.forEach(ch => { ch.src = []; ch.coil = coils.some(cl => inCh(ch, cl.x, cl.z, 0.1)); if (ch.coil) markBox(P, ch.x0, ch.x1, Hr - 1, Hr + Hu + 1, ch.z0, ch.z1, null); });
        coils.forEach(cl => {                                         // 夾道頂部 DCC：上方擋板封閉
            const alongZ = cl.d >= cl.w, ch = chases.find(c => inCh(c, cl.x, cl.z, 0.1));
            const a0 = alongZ ? (ch ? ch.z0 : cl.z - cl.d / 2) : (ch ? ch.x0 : cl.x - cl.w / 2), a1 = alongZ ? (ch ? ch.z1 : cl.z + cl.d / 2) : (ch ? ch.x1 : cl.x + cl.w / 2);
            coilPlane(P, cl, a0, a1, Hr + Hu + 1, (c, j) => { if (j === 0 && ch) ch.src.push(c); });
        });
        const AyP = P.dx * P.dz;
        const chaseCells = chases.map(() => []);
        for (let k = 0; k < P.nz; k++) for (let i = 0; i < P.nx; i++) {
            const c = id(P, i, 0, k); if (P.solid[c] || P.tag[c] === -9) continue;
            const x = cx(P, i), z = cz(P, k);
            const t = chases.findIndex(ch => inCh(ch, x, z, 0));
            if (t >= 0) { chaseCells[t].push(c); continue; }
            const x0 = P.x0 + i * P.dx, z0 = P.z0 + k * P.dz; let a = 0;
            ffuR.forEach(r => { a += ov(x0, x0 + P.dx, r[0], r[1]) * ov(z0, z0 + P.dz, r[2], r[3]); });
            if (a > 0 && R.bf[id(R, i, R.ny - 1, k) * 6 + 3] < 0) P.bf[c * 6 + 2] = -vF * Math.min(1, a / AyP);   // 僅對應無塵室實際出風之 FFU
        }
        chases.forEach((ch, t) => { if (ch.src.length) chaseCells[t] = ch.src; else ch.src = chaseCells[t]; });
        chaseCells.forEach((cells, t) => { const v = cells.length ? chases[t].Q / (cells.length * AyP) : 0; cells.forEach(c => { P.bf[c * 6 + 2] = v; }); });
        // MAU 新風：風管底部所在層 (體積源 = 排氣 + 滲漏)
        const volP = new Float64Array(P.n), mauCells = [], Qmau = Qsink + Qleak;
        let mauY = Hr + Hu - 0.15;
        (cfg.mau || []).forEach(r => {
            const yb = r.yb != null ? Math.max(Hr + 0.05, Math.min(Hr + Hu - 0.05, mm(r.yb) - 0.05)) : Hr + Hu - 0.15; mauY = yb;
            const j = Math.max(0, Math.min(P.ny - 1, Math.floor((yb - P.y0) / P.dy)));
            for (let k = 0; k < P.nz; k++) for (let i = 0; i < P.nx; i++) {
                const x = cx(P, i), z = cz(P, k);
                if (Math.abs(x - mm(r.x)) <= Math.max(P.dx / 2, mm(r.w) / 2) && Math.abs(z - mm(r.y)) <= Math.max(P.dz / 2, mm(r.d) / 2)) { const c = id(P, i, j, k); if (!P.solid[c]) mauCells.push(c); }
            }
        });
        if (mauCells.length && Qmau > 0) mauCells.forEach(c => { volP[c] += Qmau / mauCells.length; });
        else { const sc = G > 0 ? Qffu / G : 1; chaseCells.forEach(cells => cells.forEach(c => { P.bf[c * 6 + 2] *= sc; })); }
        // 以靜壓層網格實際 FFU 吸風量校正入流 (兩網格離散面積差)
        let qOut = 0, qIn = 0;
        for (let c = 0; c < P.n; c++) { if (P.solid[c]) continue; const v = P.bf[c * 6 + 2]; if (v < 0) qOut -= v * AyP; else qIn += v * AyP; qIn += volP[c]; }
        if (qIn > 0) { const sc = qOut / qIn; for (let c = 0; c < P.n; c++) { if (P.solid[c]) continue; if (P.bf[c * 6 + 2] > 0) P.bf[c * 6 + 2] *= sc; volP[c] *= sc; } }
        buildSources(P, volP);
        solve(P, 3000, 1e-8);
        velocities(P);

        lap('plenum');
        // ================= 排氣捕集區：純平流下最終被製程排氣抽走之機率 (上游傳遞，Gauss-Seidel)
        const cap = new Float32Array(R.n);
        if (sinks.length) {
            const Ax = AxR, Ay = AyR, Az = AzR, sk = new Float64Array(R.n);
            sinks.forEach(s => { sk[s.c] += s.q; });
            const sx = 1, sy = R.nx, sz = R.nx * R.ny, f = R.fv;
            const upd = c => {
                if (R.solid[c]) return; const b = c * 6, i = c % R.nx, j = Math.floor(c / R.nx) % R.ny, k = Math.floor(c / sz);
                let out = sk[c], acc = sk[c];
                const o = (v, A, ok, nb) => { if (v <= 0) return; const q = v * A; out += q; if (ok && !R.solid[nb]) acc += q * cap[nb]; };
                o(-f[b], Ax, i > 0, c - sx); o(f[b + 1], Ax, i < R.nx - 1, c + sx);
                o(-f[b + 2], Ay, j > 0, c - sy); o(f[b + 3], Ay, j < R.ny - 1, c + sy);
                o(-f[b + 4], Az, k > 0, c - sz); o(f[b + 5], Az, k < R.nz - 1, c + sz);
                cap[c] = out > 0 ? acc / out : 0;
            };
            for (let it = 0; it < 30; it++) {
                for (let c = 0; c < R.n; c++) upd(c);
                for (let c = R.n - 1; c >= 0; c--) upd(c);
            }
        }

        const exhSeeds = [], exhW = [];
        for (let k = 0; k < R.nz; k++) for (let i = 0; i < R.nx; i++) { const c = id(R, i, R.ny - 1, k); if (R.solid[c] || cap[c] <= 0.5 || R.bf[c * 6 + 3] >= 0) continue; exhSeeds.push(c); exhW.push((exhW.length ? exhW[exhW.length - 1] : 0) + cap[c] * -R.bf[c * 6 + 3]); }
        lap('cap');
        const doms = [R, P, ...chases.map(c => c.dom)].concat(U ? [U] : []);
        const res = { tm, it: doms.map(d => d.iters), room: residual(R, volR), plenum: residual(P, volP), under: U ? residual(U, null) : 0, chase: Math.max(0, ...chases.map(c => residual(c.dom, null))) };
        return { SPEED, res, raised, R, P, U, chases, sinks, leakCell, cap, exhSeeds, exhW, mauCells, mauY, heatCol, Hr, Hu, Hf, yU, W, D, gBot, gTop, vF, Qffu, G, vg, vFloor, Qsink, Qleak, coils };
    }

    // ---------------------------------------------------------------- 粒子
    // reg：0 無塵室 · 1 夾道/豎井 · 2 靜壓層 · 3 地板下/Sub-Fab · 9 MAU 示蹤粒子待發射
    function placeIn(d, st, p, yLo, yHi) {
        for (let tries = 0; tries < 40; tries++) {
            st.x[p] = d.x0 + Math.random() * d.nx * d.dx; st.y[p] = yLo + Math.random() * (yHi - yLo); st.z[p] = d.z0 + Math.random() * d.nz * d.dz;
            const c = cellAt(d, st.x[p], st.y[p], st.z[p]); if (c >= 0 && !d.solid[c]) return;
        }
    }
    function createParticles(F, n, nTr) {
        nTr = nTr || 0; const N = n + nTr;
        const st = { n: N, nMain: n, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), reg: new Uint8Array(N), ch: new Int16Array(N),
            tx: new Float32Array(N), ty: new Float32Array(N), tz: new Float32Array(N), heat: new Float32Array(N), cooled: new Uint8Array(N),
            fresh: new Float32Array(N), tr: new Uint8Array(N), wait: new Float32Array(N), spd: 0 };
        const hC = F.Hr - (F.raised ? F.yU : 0);
        const vR = F.W * F.D * F.Hr, vC = F.chases.reduce((s, c) => s + c.A, 0) * hC, vP = F.W * F.D * F.Hu, vU = F.raised ? F.W * F.D * F.Hf : 0, vt = vR + vC + vP + vU;
        for (let p = 0; p < n; p++) {
            const r = Math.random() * vt;
            if (r < vR) { placeIn(F.R, st, p, 0.02, F.Hr - 0.03); st.reg[p] = 0; }
            else if (r < vR + vC) {
                let a = Math.random() * F.chases.reduce((s, c) => s + c.A, 0), t = 0;
                while (t < F.chases.length - 1 && a > F.chases[t].A) { a -= F.chases[t].A; t++; }
                const c = F.chases[t];
                st.x[p] = c.x0 + Math.random() * (c.x1 - c.x0); st.z[p] = c.z0 + Math.random() * (c.z1 - c.z0); st.y[p] = c.dom.y0 + Math.random() * hC;
                st.reg[p] = 1; st.ch[p] = t; st.cooled[p] = c.ucoil ? 1 : 0;
            } else if (r < vR + vC + vP) { placeIn(F.P, st, p, F.Hr + 0.02, F.Hr + F.Hu - 0.03); st.reg[p] = 2; st.cooled[p] = 1; }
            else { placeIn(F.U, st, p, F.yU + 0.02, -0.03); st.reg[p] = 3; }
        }
        // MAU 示蹤粒子：依序發射 (一個循環 ≈ 靜壓層 + 無塵室滯留時間)
        const cyc = (vP + vR) / Math.max(1e-6, F.Qffu);
        const nE = F.exhSeeds.length ? Math.round(nTr * 0.5) : 0, cycE = F.Hr / Math.max(0.05, F.vF);
        for (let p = n; p < N; p++) { const e = p >= N - nE; st.tr[p] = e ? 2 : 1; st.reg[p] = 9; st.wait[p] = Math.random() * (e ? cycE : cyc); }
        return st;
    }

    function respawnMAU(F, st, p) {
        if (F.mauCells.length) {
            const c = F.mauCells[Math.floor(Math.random() * F.mauCells.length)], P = F.P;
            const i = c % P.nx, k = Math.floor(c / (P.nx * P.ny));
            st.x[p] = P.x0 + (i + Math.random()) * P.dx; st.z[p] = P.z0 + (k + Math.random()) * P.dz; st.y[p] = F.mauY;
        } else { st.y[p] = F.Hr + F.Hu * 0.5; st.x[p] = (Math.random() - 0.5) * F.W; st.z[p] = (Math.random() - 0.5) * F.D; }
        st.reg[p] = 2; st.fresh[p] = 1; st.cooled[p] = 1; st.heat[p] = 0; st.tx[p] = st.ty[p] = st.tz[p] = 0;
    }
    // 排氣示蹤：由捕集區上方 FFU 出風面發射
    function spawnExh(F, st, p) {
        const R = F.R, W = F.exhW, r = Math.random() * W[W.length - 1];
        let lo = 0, hi = W.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (W[m] < r) lo = m + 1; else hi = m; }
        const c = F.exhSeeds[lo], i = c % R.nx, k = Math.floor(c / (R.nx * R.ny));
        st.x[p] = R.x0 + (i + Math.random()) * R.dx; st.z[p] = R.z0 + (k + Math.random()) * R.dz; st.y[p] = F.Hr - EPS;
        st.reg[p] = 0; st.fresh[p] = 0; st.cooled[p] = 1; st.heat[p] = 0; st.tx[p] = st.ty[p] = st.tz[p] = 0;
    }
    // 離開無塵室 (排氣/滲漏/回風)：一般粒子與 MAU 示蹤回到 MAU 發射；排氣示蹤回到捕集區上方
    const retire = (F, st, p) => { if (st.tr[p] === 2) spawnExh(F, st, p); else respawnMAU(F, st, p); };

    const U3 = [0, 0, 0], DX = [0, 0, 0], UA = [0, 0, 0], UB = [0, 0, 0], EPS = 0.004;
    // 平流位移：RK2 (中點法)，依 CFL 自動細分子步 → 彎曲流線不外甩
    function advect(d, x, y, z, dt, U, out) {
        sample(d, x, y, z, U);
        const h = Math.min(d.dx, d.dy, d.dz), sp = Math.hypot(U[0], U[1], U[2]);
        const n = Math.min(10, Math.max(1, Math.ceil(sp * dt / (0.3 * h)))), hs = dt / n;
        let px = x, py = y, pz = z;
        for (let k = 0; k < n; k++) {
            if (k) sample(d, px, py, pz, UA); else { UA[0] = U[0]; UA[1] = U[1]; UA[2] = U[2]; }
            sample(d, px + UA[0] * hs / 2, py + UA[1] * hs / 2, pz + UA[2] * hs / 2, UB);
            px += UB[0] * hs; py += UB[1] * hs; pz += UB[2] * hs;
        }
        out[0] = px - x; out[1] = py - y; out[2] = pz - z;
    }   // 區界注入/判定距離：須遠小於格距，否則貼界面轉向之流線會缺粒子
    // 鏡面反射邊界 (紊流擾動於牆面反彈，避免夾限造成貼牆堆積)
    const refl = (v, a, b) => v < a ? Math.min(b, 2 * a - v) : v > b ? Math.max(a, 2 * b - v) : v;
    const reflT = (v, t, p, a, b) => { if (v < a || v > b) t[p] = -t[p]; return refl(v, a, b); };
    // 逐軸移動 (撞牆只取消該分量 = 沿牆滑移)；回傳第一個撞到之實體格
    const MV = [0, 0, 0];
    function slide(d, st, p, x, y, z, nx, ny, nz) {
        let hit = -1, c;
        c = cellAt(d, nx, y, z); if (c >= 0 && d.solid[c]) { hit = c; st.tx[p] *= -0.5; nx = x; }
        c = cellAt(d, nx, ny, z); if (c >= 0 && d.solid[c]) { if (hit < 0) hit = c; st.ty[p] *= -0.5; ny = y; }
        c = cellAt(d, nx, ny, nz); if (c >= 0 && d.solid[c]) { if (hit < 0) hit = c; st.tz[p] *= -0.5; nz = z; }
        MV[0] = nx; MV[1] = ny; MV[2] = nz; return hit;
    }
    function enterChase(F, st, p, t, nx, ny, nz, cooled) {
        const ch = F.chases[t];
        st.reg[p] = 1; st.ch[p] = t; st.cooled[p] = cooled;
        MV[0] = Math.max(ch.x0 + EPS, Math.min(ch.x1 - EPS, nx)); MV[2] = Math.max(ch.z0 + EPS, Math.min(ch.z1 - EPS, nz)); MV[1] = ny;
    }

    function step(F, st, opt) {
        const dt = (1 / 60) * SPEED * (opt.timeScale || 1);
        const TI = Math.max(0.05, Math.min(0.5, (opt.TI || 20) / 100));
        const R = F.R, P = F.P, Ud = F.U, Vc = R.dx * R.dy * R.dz, eT = Math.exp(-dt / TAU), kT = Math.sqrt(1 - eT * eT), heatDecay = Math.exp(-dt / 2.5);
        // 全域均勻 σ：各區不同 σ 會使粒子往低 σ 區漂移 (違反 well-mixed 條件)
        const sig = TI * F.vF;
        let spdSum = 0, nS = 0;
        for (let p = 0; p < st.n; p++) {
            if (st.reg[p] === 9) { st.wait[p] -= dt; if (st.wait[p] <= 0) retire(F, st, p); continue; }
            let x = st.x[p], y = st.y[p], z = st.z[p];
            const reg = st.reg[p], U = U3;
            const d = reg === 0 ? R : reg === 1 ? F.chases[st.ch[p]].dom : reg === 3 ? Ud : P;
            advect(d, x, y, z, dt, U, DX);                              // RK2 + 子步 (CFL ≤ 0.3)
            let bu = 0;
            if (reg === 0) {                                            // 機台熱羽流浮升
                const ci = Math.floor((x - R.x0) / R.dx), ck = Math.floor((z - R.z0) / R.dz);
                if (ci >= 0 && ck >= 0 && ci < R.nx && ck < R.nz) {
                    const b = (ck * R.nx + ci) * 4, hq = F.heatCol[b];
                    if (hq > 0) {
                        const top = F.heatCol[b + 1], ph = F.heatCol[b + 2];
                        if (y >= top - 0.05 && y < top + ph) { bu = F.heatCol[b + 3] * (1 - (y - top) / ph); if (st.heat[p] < hq) st.heat[p] = hq; }
                    }
                }
            }
            st.tx[p] = st.tx[p] * eT + sig * kT * gauss(); st.ty[p] = st.ty[p] * eT + sig * kT * gauss() * 0.6; st.tz[p] = st.tz[p] * eT + sig * kT * gauss();
            if (p < st.nMain) { spdSum += Math.hypot(U[0], U[1], U[2]); nS++; }
            let nx = x + DX[0] + st.tx[p] * dt, ny = y + DX[1] + (bu + st.ty[p]) * dt, nz = z + DX[2] + st.tz[p] * dt;
            const rx = nx, rz = nz;

            if (reg === 0) {
                nx = reflT(nx, st.tx, p, -F.W / 2 + 0.02, F.W / 2 - 0.02); nz = reflT(nz, st.tz, p, -F.D / 2 + 0.02, F.D / 2 - 0.02);
                if (F.raised && ny < EPS) {                               // 穿越有孔地板 (雙向：地板下亦可擾動回到室內)
                    const ci = Math.floor((nx - R.x0) / R.dx), ck = Math.floor((nz - R.z0) / R.dz);
                    const c0 = (ci >= 0 && ck >= 0 && ci < R.nx && ck < R.nz) ? id(R, ci, 0, ck) : -1;
                    if (c0 >= 0 && R.bf[c0 * 6 + 2] < 0 && cellAt(Ud, nx, -EPS, nz) >= 0 && !Ud.solid[cellAt(Ud, nx, -EPS, nz)]) {
                        st.reg[p] = 3; st.x[p] = nx; st.y[p] = Math.max(F.yU + EPS, -EPS + ny); st.z[p] = nz;
                        if (st.tr[p]) retire(F, st, p);
                        continue;
                    }
                }
                ny = reflT(ny, st.ty, p, EPS, F.Hr - EPS);
                const hit = slide(R, st, p, x, y, z, nx, ny, nz); nx = MV[0]; ny = MV[1]; nz = MV[2];
                if (!F.raised && hit >= 0 && R.tag[hit] >= 0 && ny < F.gTop + 0.1) {   // 低位回風口 → 夾道
                    if (st.tr[p]) { retire(F, st, p); continue; }
                    enterChase(F, st, p, R.tag[hit], rx, Math.max(F.gBot, Math.min(F.gTop, ny)), rz, 0);
                    nx = MV[0]; ny = MV[1]; nz = MV[2];
                }
                if (st.reg[p] === 0) {
                    const cc = cellAt(R, nx, ny, nz);
                    if (cc >= 0) {
                        if (F.leakCell[cc] > 0 && Math.random() < F.leakCell[cc] * dt) { retire(F, st, p); continue; }   // 正壓滲漏
                        if (F.sinks.length && F.cap[cc] > 0.02) {
                            for (let s = 0; s < F.sinks.length; s++) { const k = F.sinks[s];
                                if (k.c === cc && Math.random() < k.q * dt / Vc) { retire(F, st, p); nx = NaN; break; } }
                            if (nx !== nx) continue;
                        }
                    }
                }
            } else if (reg === 3) {
                nx = reflT(nx, st.tx, p, -F.W / 2 + 0.02, F.W / 2 - 0.02); nz = reflT(nz, st.tz, p, -F.D / 2 + 0.02, F.D / 2 - 0.02);
                if (ny > -EPS && !st.tr[p]) {                            // 紊流擾動穿回有孔地板 (與室內側對稱)
                    const ci = Math.floor((nx - R.x0) / R.dx), ck = Math.floor((nz - R.z0) / R.dz);
                    const c0 = (ci >= 0 && ck >= 0 && ci < R.nx && ck < R.nz) ? id(R, ci, 0, ck) : -1;
                    if (c0 >= 0 && R.bf[c0 * 6 + 2] < 0) { st.reg[p] = 0; st.x[p] = nx; st.y[p] = Math.min(F.Hr - EPS, EPS + ny); st.z[p] = nz; continue; }
                }
                ny = reflT(ny, st.ty, p, F.yU + EPS, -EPS);
                const hit = slide(Ud, st, p, x, y, z, nx, ny, nz); nx = MV[0]; ny = MV[1]; nz = MV[2];
                if (hit >= 0 && Ud.tag[hit] >= 0) {                           // 豎井下部進風口 (DCC 下游)
                    const ch = F.chases[Ud.tag[hit]];
                    if (ny < ch.inTop + 0.1) { enterChase(F, st, p, Ud.tag[hit], rx, ny, rz, ch.ucoil ? 1 : 0); nx = MV[0]; ny = MV[1]; nz = MV[2]; }
                }
            } else if (reg === 1) {
                const ch = F.chases[st.ch[p]];
                nx = reflT(nx, st.tx, p, ch.x0 + EPS, ch.x1 - EPS); nz = reflT(nz, st.tz, p, ch.z0 + EPS, ch.z1 - EPS);
                if (ny >= F.Hr) {                                       // 夾道/豎井頂 → 靜壓層
                    st.reg[p] = 2; ny = F.Hr + EPS;
                    if (ch.src.length) {
                        let c = ch.src[0], best = 1e9;
                        for (let q = 0; q < ch.src.length; q++) { const s = ch.src[q], dd = Math.abs(cx(P, s % P.nx) - nx) + Math.abs(cz(P, Math.floor(s / (P.nx * P.ny))) - nz); if (dd < best) { best = dd; c = s; } }
                        const i = c % P.nx, k = Math.floor(c / (P.nx * P.ny));
                        nx = P.x0 + (i + 0.001 + 0.998 * Math.random()) * P.dx; nz = P.z0 + (k + 0.001 + 0.998 * Math.random()) * P.dz;
                    }
                    if (ch.coil) st.cooled[p] = 1; st.tx[p] = st.tz[p] = 0;
                }
                const yb = ch.dom.y0 + EPS; if (ny < yb) ny = 2 * yb - ny;
            } else {
                nx = reflT(nx, st.tx, p, -F.W / 2 + 0.02, F.W / 2 - 0.02); nz = reflT(nz, st.tz, p, -F.D / 2 + 0.02, F.D / 2 - 0.02);
                if (ny > F.Hr + F.Hu - 0.03) ny = Math.max(F.Hr + 0.05, 2 * (F.Hr + F.Hu - 0.03) - ny);
                const yl = Math.max(F.Hr + 0.001, y);
                slide(P, st, p, x, yl, z, nx, Math.max(F.Hr + 0.001, ny), nz); nx = MV[0]; nz = MV[2]; ny = MV[1] <= F.Hr + 0.001 ? Math.min(ny, F.Hr + 0.001) : MV[1];
                if (ny < F.Hr + EPS) {
                    const cb = cellAt(P, nx, F.Hr + 0.01, nz);
                    const cr = cellAt(R, nx, F.Hr - EPS, nz);
                    if (cb >= 0 && P.bf[cb * 6 + 2] < 0 && cr >= 0 && !R.solid[cr]) {   // 經 FFU 送入無塵室
                        st.reg[p] = 0; ny = Math.max(EPS, F.Hr - EPS - (F.Hr + EPS - ny)); st.heat[p] = 0;
                    } else { ny = Math.min(F.Hr + F.Hu - 0.05, 2 * (F.Hr + EPS) - ny); st.ty[p] = Math.abs(st.ty[p]); }   // 非 FFU 區：天花板面反射
                }
            }
            st.heat[p] *= heatDecay;
            if (!st.tr[p] && st.fresh[p] > 0) st.fresh[p] = Math.max(0, st.fresh[p] - dt * 0.08);
            st.x[p] = nx; st.y[p] = ny; st.z[p] = nz;
        }
        st.spd = nS ? spdSum / nS : 0;
    }

    // 寫入 Three.js 緩衝 (mm) 與顏色
    function render(F, st, pa, ca, mode) {
        const R = F.R;
        for (let p = 0; p < st.n; p++) {
            const reg = st.reg[p];
            if (reg === 9) { pa[p * 3] = 0; pa[p * 3 + 1] = -999999; pa[p * 3 + 2] = 0; continue; }
            const x = st.x[p] * 1000, y = st.y[p] * 1000, z = st.z[p] * 1000;
            let r = 0.2, g = 0.5, b = 1.0;
            const h = st.heat[p], fr = st.fresh[p], tr = st.tr[p];
            let capd = false;
            if (reg === 0 && F.sinks.length) { const c = cellAt(R, st.x[p], st.y[p], st.z[p]); capd = c >= 0 && F.cap[c] > 0.5; }
            if (mode === 'thermal') {
                let T = reg === 1 || reg === 3 ? (st.cooled[p] ? 0.2 : 0.6) : reg === 2 ? (st.cooled[p] ? 0.2 : 0.55) : 0.35;
                if (fr > 0.05) T = 0.1;
                T = Math.min(1, T + h);
                if (T < 0.25) { r = 0; g = T * 4; b = 1; } else if (T < 0.5) { r = 0; g = 1; b = 1 - (T - 0.25) * 4; } else if (T < 0.75) { r = (T - 0.5) * 4; g = 1; b = 0; } else { r = 1; g = 1 - (T - 0.75) * 4; b = 0; }
            } else if (mode === 'slice') {
                if (Math.abs(x) > 2000 && reg !== 1) { pa[p * 3] = 0; pa[p * 3 + 1] = -999999; pa[p * 3 + 2] = 0; continue; }
                const s = Math.hypot(st.tx[p], st.ty[p], st.tz[p]);
                r = Math.min(1, 0.2 + h); g = Math.max(0, 0.9 - s * 2); b = Math.max(0, 0.9 - h);
            } else {
                if (tr === 1) { r = 1.0; g = 0.55; b = 0.0; }                            // MAU 新風示蹤
                else if (tr === 2) { r = 0.1; g = 0.95; b = 0.35; }                        // 製程排氣示蹤
                else if (capd) { r = 0.1; g = 0.95; b = 0.35; }                           // 製程排氣捕集區
                else if (h > 0.05) { r = 1.0; g = 0.6 - h * 0.4; b = 0.1; }
                else if (fr > 0.05) { r = 1.0; g = 0.7; b = 0.2; }
                else if (st.cooled[p] && (reg === 2 || reg === 1)) { r = 0.05; g = 0.85; b = 1.0; }
                else if (reg === 1 || reg === 3) { r = 0.45; g = 0.5; b = 0.95; }
                else if (reg === 0) { r = 0.55; g = 0.8; b = 1.0; }
            }
            pa[p * 3] = x; pa[p * 3 + 1] = y; pa[p * 3 + 2] = z;
            ca[p * 3] = r; ca[p * 3 + 1] = g; ca[p * 3 + 2] = b;
        }
    }

    // 煙霧筆：以同一流場平流 + 紊流擴散
    function smokeVel(F, xm, ym, zm, out, TI) {
        const x = xm / 1000, y = ym / 1000, z = zm / 1000;
        const t = F.chases.findIndex(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);
        if (t >= 0 && y < F.Hr) sample(F.chases[t].dom, x, y, z, out);
        else if (y > F.Hr) sample(F.P, x, y, z, out);
        else if (y < 0 && F.U) sample(F.U, x, y, z, out);
        else sample(F.R, x, y, z, out);
        const s = (TI || 0.2) * Math.hypot(out[0], out[1], out[2]) + 0.03;
        out[0] += s * gauss(); out[1] += s * gauss() * 0.6; out[2] += s * gauss();
        return out;
    }

    window.CRFlow = { SPEED, build, createParticles, step, render, smokeVel };
})();
