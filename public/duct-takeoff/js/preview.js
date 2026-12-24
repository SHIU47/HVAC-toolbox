/* 管段外形預覽：等角投影 SVG，依輸入尺寸比例繪製 */
const DuctPreview = (() => {
    const N = 32, TAU = Math.PI * 2;
    const rect = (w, h) => {               // 以方位角取樣並含四角，供方轉圓對應
        const pts = [], ca = Math.atan2(h, w), cs = [ca, Math.PI - ca, Math.PI + ca, TAU - ca];
        for (let i = 0; i < N; i++) {
            const q = Math.floor(i / 8), f = (i % 8) / 8, a = cs[q], b = q === 3 ? cs[0] + TAU : cs[q + 1];
            const P = t => [Math.cos(t) * (w / 2) / Math.cos(ca), Math.sin(t) * (h / 2) / Math.sin(ca)];
            const p = P(a), r = P(b);
            pts.push([p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]);
        }
        return pts;
    };
    const circ = (d, w, h) => {
        const ca = Math.atan2(h, w), cs = [ca, Math.PI - ca, Math.PI + ca, TAU - ca, ca + TAU];
        return Array.from({ length: N }, (_, i) => { const q = Math.floor(i / 8), a = cs[q] + (cs[q + 1] - cs[q]) * (i % 8) / 8; return [Math.cos(a) * d / 2, Math.sin(a) * d / 2]; });
    };
    // 每個 ring：剖面點 (u 橫向, v 高向) 放到 3D
    function rings(s) {
        const k = s.shape, big = Math.max(s.w, s.h || 0, s.w2 || 0, s.h2 || 0), L = Math.min(Math.max(s.l * 1000 || 0, big * 0.7), big * 2.6);
        const at = (prof, x) => prof.map(p => [x, p[1], p[0]]);
        if (k === 'relbow' || k === 'celbow') {
            const prof = k === 'relbow' ? rect(s.w, s.h) : circ(s.w, 1, 1), R = s.rr * s.w, th = Math.min(s.ang, 180) * Math.PI / 180, n = 14;
            return Array.from({ length: n + 1 }, (_, i) => { const a = th * i / n; return prof.map(p => [Math.sin(a) * (R + p[0]), p[1], (R + p[0]) * Math.cos(a) - R]); });
        }
        const a = Duct.isRound(k) ? circ(s.w, 1, 1) : rect(s.w, s.h);
        const b = k === 'rred' ? rect(s.w2, s.h2) : k === 'cred' ? circ(s.w2, 1, 1) : k === 'sqrd' ? circ(s.w2, s.w, s.h) : a;
        return [at(a, 0), at(b, L)];
    }
    const yaw = -0.62, pit = 0.42, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    const proj = ([x, y, z]) => { const X = x * cy - z * sy, Z = x * sy + z * cy; return [X, -(y * cp - Z * sp), Z * cp + y * sp]; };

    function svg(s, labels) {
        const W = 300, H = 158, R = rings(s), P = R.map(r => r.map(proj)), all = P.flat();
        const x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
        const k = Math.min((W - 110) / (x1 - x0), (H - 48) / (y1 - y0)), ox = W / 2 - k * (x0 + x1) / 2, oy = H / 2 - k * (y0 + y1) / 2;
        const S = p => [ox + k * p[0], oy + k * p[1]], f = p => S(p).map(v => v.toFixed(1)).join(',');
        const q = [];
        for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < N; j++) {
            const m = (j + 1) % N, v = [P[i][j], P[i][m], P[i + 1][m], P[i + 1][j]], A = R[i][j], B = R[i][m], C = R[i + 1][j];
            const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
            const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
            const sh = Math.abs(n[1] / l) * 0.55 + Math.abs(n[2] / l) * 0.2 + Math.abs(n[0] / l) * 0.05;
            q.push([(v[0][2] + v[1][2] + v[2][2] + v[3][2]) / 4, v, sh]);
        }
        q.sort((a, b) => a[0] - b[0]);
        const poly = r => r.map(f).join(' ');
        let out = q.map(([, v, sh]) => { const c = `hsl(214 ${18 + sh * 10}% ${54 + sh * 48}%)`; return `<polygon points="${poly(v)}" fill="${c}" stroke="${c}" stroke-width=".7"/>`; }).join('');
        const end = r => `<polygon points="${poly(r)}" class="ring"/>`, near = r => r.reduce((t, p) => t + p[2], 0);
        const last = P[P.length - 1], front = near(P[0]) > near(last) ? P[0] : last, back = front === P[0] ? last : P[0];
        out += `<polygon points="${poly(back)}" class="ring far"/><polygon points="${poly(front)}" class="mouth"/>` + end(front);
        // 尺寸標註：放在兩端外框最外側
        const T = (p, t, a, dx, dy) => { const c = S(p); return `<text x="${(c[0] + dx).toFixed(1)}" y="${(c[1] + dy).toFixed(1)}" text-anchor="${a}">${t}</text>`; };
        const ext = (r, i, m) => r.reduce((b, p) => (p[i] - b[i]) * m > 0 ? p : b);
        out += T(ext(P[0], 0, -1), labels.a, 'end', -7, 4);
        if (labels.b) out += T(ext(last, 0, 1), labels.b, 'start', 7, 4);
        return `<svg viewBox="0 0 ${W} ${H}" class="pv" role="img" aria-label="${labels.a}">${out}</svg>`;
    }
    return { svg };
})();
