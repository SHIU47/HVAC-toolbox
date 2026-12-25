/* 無塵室機台細節：面板分割、視窗、百葉、法蘭螺栓、管線、FOUP 與螢幕
 * 同材質的零件合併成一個網格，細節增加但繪製次數只多幾十次
 */
(function () {
    'use strict';
    const THREE = window.THREE;
    const std = (color, metalness, roughness, o) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });
    const M = {
        white: std(0xf3f6f9, 0.15, 0.38), grey: std(0xb9c4d0, 0.35, 0.42), dark: std(0x2b3646, 0.45, 0.5), gap: std(0x5d6a7b, 0.3, 0.7),
        steel: std(0xd3dae2, 0.92, 0.24), bolt: std(0x8793a3, 0.9, 0.3), copper: std(0xc9824a, 0.9, 0.28), black: std(0x151b24, 0.2, 0.75),
        yellow: std(0xf2b705, 0.1, 0.5), blue: std(0x1f6fd1, 0.3, 0.4), red: std(0xd12d22, 0.2, 0.45), ceramic: std(0xf5efe2, 0.05, 0.55),
        glass: std(0x7fc4e8, 0.2, 0.08, { transparent: true, opacity: 0.38 }), amber: std(0xf5a524, 0.15, 0.1, { transparent: true, opacity: 0.55 }),
        green: new THREE.MeshBasicMaterial({ color: 0x22c55e }), plasma: new THREE.MeshBasicMaterial({ color: 0xc084fc })
    };
    const NO_SHADOW = new Set(['glass', 'amber', 'green', 'plasma', 'bolt']);

    function merge(list) {
        let n = 0;
        list.forEach(g => { n += g.attributes.position.count; });
        const out = new THREE.BufferGeometry();
        [['position', 3], ['normal', 3], ['uv', 2]].forEach(([k, s]) => {
            const a = new Float32Array(n * s);
            let at = 0;
            list.forEach(g => { a.set(g.attributes[k].array, at); at += g.attributes[k].array.length; });
            out.setAttribute(k, new THREE.BufferAttribute(a, s));
        });
        list.forEach(g => g.dispose());
        return out;
    }
    // 倒角方塊：四個直角邊切斜，近看不會是銳利方塊
    function chamferBox(w, h, d, c) {
        const s = new THREE.Shape(), x = w / 2, y = h / 2;
        s.moveTo(-x + c, -y); s.lineTo(x - c, -y); s.lineTo(x, -y + c); s.lineTo(x, y - c); s.lineTo(x - c, y); s.lineTo(-x + c, y); s.lineTo(-x, y - c); s.lineTo(-x, -y + c);
        const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: 0.0001, bevelSegments: 1, curveSegments: 1 });
        g.translate(0, 0, -d / 2 + c);
        return g;
    }

    class Kit {
        constructor(group) { this.group = group; this.parts = new Map(); this.base = new THREE.Matrix4(); }
        // 切換到某個面：原點、繞 Y 角度；之後 +z 為朝外
        at(x = 0, y = 0, z = 0, ry = 0) { this.base.makeRotationY(ry).setPosition(x, y, z); return this; }
        add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
            const g = geo.index ? geo.toNonIndexed() : geo;
            const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
            g.applyMatrix4(m.premultiply(this.base));
            if (!this.parts.has(mat)) this.parts.set(mat, []);
            this.parts.get(mat).push(g);
            return this;
        }
        box(mat, w, h, d, x, y, z, rx, ry, rz) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
        cbox(mat, w, h, d, x, y, z, c = 0.03) { return this.add(mat, chamferBox(w, h, d, c), x, y, z); }
        cyl(mat, r1, r2, h, x, y, z, axis = 'y', seg = 20) { return this.add(mat, new THREE.CylinderGeometry(r1, r2, h, seg), x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0); }
        ring(mat, R, r, x, y, z, axis = 'y') { return this.add(mat, new THREE.TorusGeometry(R, r, 8, 28), x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0); }
        tube(mat, r, ...pts) { return this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.15), pts.length * 7, r, 8, false), 0, 0, 0); }
        bolts(R, n, x, y, z, r = 0.018, off = 0) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + off; this.cyl('bolt', r, r, 0.03, x + Math.cos(a) * R, y, z + Math.sin(a) * R, 'y', 6); } return this; }
        // 面板分割：深色底板露出縫隙，每片面板可再加細節
        panels(w, h, cols, rows, fn) {
            const gap = 0.02, pw = (w - gap * (cols + 1)) / cols, ph = (h - gap * (rows + 1)) / rows;
            this.box('gap', w, h, 0.012, 0, 0, 0.006);
            for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
                const x = -w / 2 + gap + pw / 2 + c * (pw + gap), y = -h / 2 + gap + ph / 2 + r * (ph + gap);
                this.box('white', pw, ph, 0.03, x, y, 0.022);
                if (fn) fn(c, r, x, y, pw, ph);
            }
            return this;
        }
        vent(x, y, w, h, z = 0.038) {
            this.box('dark', w, h, 0.012, x, y, z);
            for (let i = 0, n = Math.max(3, Math.round(h / 0.05)); i < n; i++) this.box('grey', w - 0.03, 0.016, 0.022, x, y - h / 2 + (i + 0.5) * h / n, z + 0.008, 0.5);
            return this;
        }
        latch(x, y, z = 0.04) { return this.box('dark', 0.035, 0.12, 0.02, x, y, z).cyl('steel', 0.012, 0.012, 0.012, x, y + 0.03, z + 0.012, 'z', 8); }
        window(x, y, w, h, mat = 'amber', z = 0.038) {
            const t = 0.035;
            this.box('dark', w + t * 2, t, 0.03, x, y + h / 2 + t / 2, z).box('dark', w + t * 2, t, 0.03, x, y - h / 2 - t / 2, z)
                .box('dark', t, h, 0.03, x - w / 2 - t / 2, y, z).box('dark', t, h, 0.03, x + w / 2 + t / 2, y, z);
            return this.box('black', w, h, 0.006, x, y, z - 0.008).box(mat, w, h, 0.008, x, y, z + 0.006);
        }
        // FOUP 對接框：門框、狀態燈條
        dock(x, y, z = 0.03) {
            const w = 0.8, h = 0.74, t = 0.06;
            this.box('dark', w, t, 0.05, x, y + h / 2, z).box('dark', w, t, 0.05, x, y - h / 2, z).box('dark', t, h, 0.05, x - w / 2 + t / 2, y, z).box('dark', t, h, 0.05, x + w / 2 - t / 2, y, z);
            return this.box('green', 0.16, 0.018, 0.012, x - 0.2, y + h / 2, z + 0.03).box('blue', 0.08, 0.018, 0.012, x + 0.02, y + h / 2, z + 0.03);
        }
        fan(x, y, z, r) {
            this.cyl('dark', r, r, 0.02, x, y, z).ring('steel', r, 0.018, x, y + 0.015, z).ring('steel', r * 0.62, 0.008, x, y + 0.02, z).ring('steel', r * 0.3, 0.008, x, y + 0.02, z);
            for (let i = 0; i < 4; i++) this.box('steel', r * 2, 0.008, 0.012, x, y + 0.022, z, 0, i * Math.PI / 4);
            return this;
        }
        plate(text, w, h, x, y, z) {
            const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
            const g = c.getContext('2d');
            g.fillStyle = '#1b2738'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff';
            g.font = `700 ${Math.round(c.height * 0.52)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, c.height / 2 + 2, 480);
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
            m.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, z).premultiply(this.base));
            this.group.add(m);
            return this;
        }
        // 以下幾個把沿 +y 建好的零件轉到指定軸向
        put(mat, geo, x, y, z, axis = 'y') {
            const [rx, rz] = { y: [0, 0], '-y': [Math.PI, 0], x: [0, -Math.PI / 2], '-x': [0, Math.PI / 2], z: [Math.PI / 2, 0], '-z': [-Math.PI / 2, 0] }[axis];
            return this.add(mat, geo, x, y, z, rx, 0, rz);
        }
        // 車削件：profile = [[半徑, 高度]…]，轉折大的地方拆開，稜線才銳利
        lathe(mat, profile, x, y, z, axis = 'y', seg = 32) {
            const p = profile.map(q => new THREE.Vector2(q[0], q[1]));
            const cut = run => { if (run.length > 1) this.put(mat, new THREE.LatheGeometry(run, seg), x, y, z, axis); };
            let run = [p[0]];
            for (let i = 1; i < p.length; i++) {
                run.push(p[i]);
                if (i === p.length - 1) break;
                const a = p[i].clone().sub(p[i - 1]), b = p[i + 1].clone().sub(p[i]);
                if (Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.dot(b))) > 0.5) { cut(run); run = [p[i]]; }
            }
            cut(run);
            return this;
        }
        // 封頭：半徑 R、直段 s、拱高 h
        head(mat, R, s, h, x, y, z, axis, seg = 36) {
            const p = [[R, 0], [R, s]];
            for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; p.push([Math.max(0.0001, R * Math.cos(a)), s + h * Math.sin(a)]); }
            return this.lathe(mat, p, x, y, z, axis, seg);
        }
        boltRing(R, n, len, x, y, z, axis = 'y', r = 0.012) {
            for (let i = 0; i < n; i++) {
                const a = (i + 0.5) / n * Math.PI * 2, c = Math.cos(a) * R, s = Math.sin(a) * R;
                const [dx, dy, dz] = axis === 'x' ? [0, c, s] : axis === 'z' ? [c, s, 0] : [c, 0, s];
                this.put('bolt', new THREE.CylinderGeometry(r, r, len, 6), x + dx, y + dy, z + dz, axis);
            }
            return this;
        }
        flange(mat, R, t, x, y, z, axis = 'y', n = 8, r = 0.012) {
            return this.put(mat, new THREE.CylinderGeometry(R, R, t, 32), x, y, z, axis).boltRing(R * 0.82, n, t + 0.03, x, y, z, axis, r);
        }
        // 直管＋彎頭：依折點走，轉角半徑 fillet
        pipe(mat, r, pts, fillet = 0.1, seg = 16) {
            const p = pts.map(q => new THREE.Vector3(...q));
            const go = (c, n) => this.add(mat, new THREE.TubeGeometry(c, n, r, seg, false), 0, 0, 0);
            let from = p[0];
            for (let i = 1; i < p.length; i++) {
                if (i === p.length - 1) { go(new THREE.LineCurve3(from, p[i]), 1); break; }
                const a = p[i].clone().add(p[i - 1].clone().sub(p[i]).setLength(fillet)), b = p[i].clone().add(p[i + 1].clone().sub(p[i]).setLength(fillet));
                if (from.distanceTo(a) > 1e-4) go(new THREE.LineCurve3(from, a), 1);
                go(new THREE.QuadraticBezierCurve3(a, p[i], b), 10);
                from = b;
            }
            return this;
        }
        strut(mat, a, b, w, d = w) {
            const A = new THREE.Vector3(...a), v = new THREE.Vector3(...b).sub(A), len = v.length();
            const g = flat(new THREE.BoxGeometry(w, len, d));
            g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
            return this.add(mat, g, A.x + v.x / 2, A.y + v.y / 2, A.z + v.z / 2);
        }
        // 蝸殼：截面由 r0 漸增到 r1，出口在 end 角度（軸向 z；axis = 'x' 時轉向）
        scroll(mat, R, r0, r1, end, sweep, x, y, z, axis = 'z') {
            const N = 56, K = 18, pos = [], nor = [], idx = [];
            for (let i = 0; i <= N; i++) {
                const t = i / N, a = end - sweep * (1 - t), r = r0 + (r1 - r0) * t, c = Math.cos(a), s = Math.sin(a);
                for (let j = 0; j <= K; j++) {
                    const b = j / K * Math.PI * 2, q = R + r + r * Math.cos(b);
                    pos.push(q * c, q * s, r * Math.sin(b)); nor.push(Math.cos(b) * c, Math.cos(b) * s, Math.sin(b));
                    if (i < N && j < K) { const o = i * (K + 1) + j, u = o + K + 1; idx.push(o, u, o + 1, u, u + 1, o + 1); }
                }
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
            return this.add(mat, g, x, y, z, 0, axis === 'x' ? Math.PI / 2 : 0, 0);
        }
        // 馬達縱向散熱鰭片（axis = 'x' 或 'z'）
        fins(mat, n, R, h, len, x, y, z, axis) {
            for (let i = 0; i < n; i++) {
                const a = (i + 0.5) / n * Math.PI * 2, q = R + h / 2 - 0.004;
                if (axis === 'x') this.box(mat, len, h, 0.009, x, y + Math.cos(a) * q, z + Math.sin(a) * q, a, 0, 0);
                else this.box(mat, 0.009, h, len, x - Math.sin(a) * q, y + Math.cos(a) * q, z, 0, 0, a);
            }
            return this;
        }
        done() {
            this.parts.forEach((list, k) => {
                const m = new THREE.Mesh(merge(list), M[k] || k);
                m.castShadow = !NO_SHADOW.has(k) && !k.transparent; m.receiveShadow = m.castShadow;
                this.group.add(m);
            });
        }
    }
    const HALF = Math.PI / 2;

    // ---------------------------------------------------------------- 共用：FOUP、晶圓、螢幕
    const flat = g => g.index ? g.toNonIndexed() : g;
    function foupGeo(w = 0.68, h = 0.6, d = 0.64) {
        const parts = [chamferBox(w, h, d, 0.05)];
        const add = (a, b, c, x, y, z) => { const g = flat(new THREE.BoxGeometry(a, b, c)); g.translate(x, y, z); parts.push(g); };
        [-1, 1].forEach(s => { [-0.3, 0, 0.3].forEach(k => add(0.025, h * 0.72, 0.035, s * w * 0.51, 0, k * d)); add(0.05, 0.05, d * 0.55, s * w * 0.53, h * 0.12, 0); });
        add(w * 0.98, 0.04, 0.04, 0, h * 0.46, d * 0.49); add(w * 0.98, 0.04, 0.04, 0, -h * 0.46, d * 0.49);
        return merge(parts);
    }
    function waferGeo() {
        const parts = [];
        for (let i = 0; i < 11; i++) { const g = flat(new THREE.CylinderGeometry(0.27, 0.27, 0.008, 28)); g.translate(0, -0.2 + i * 0.04, 0); parts.push(g); }
        return merge(parts);
    }
    function handleGeo() {
        const a = flat(new THREE.BoxGeometry(0.26, 0.025, 0.26)), b = flat(new THREE.CylinderGeometry(0.05, 0.07, 0.06, 12));
        a.translate(0, 0.045, 0);
        return merge([a, b]);
    }
    let scr = null;
    function screenMat() {
        if (scr) return scr;
        const c = document.createElement('canvas'); c.width = 512; c.height = 314;
        const g = c.getContext('2d');
        g.fillStyle = '#0b1a2c'; g.fillRect(0, 0, 512, 314); g.fillStyle = '#12507f'; g.fillRect(0, 0, 512, 40);
        g.fillStyle = '#fff'; g.font = '700 22px Arial'; g.fillText('PROCESS RUN', 16, 28); g.fillStyle = '#4ade80'; g.fillText('AUTO', 436, 28);
        g.strokeStyle = '#25405c'; g.lineWidth = 1;
        for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(16, 70 + i * 24); g.lineTo(330, 70 + i * 24); g.stroke(); }
        [['#38bdf8', 0.6, 0], ['#fbbf24', 0.35, 2]].forEach(([col, k, o]) => {
            g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
            for (let x = 0; x <= 314; x += 6) { const y = 190 - Math.min(1, x / 90) * 110 * k - Math.sin(x / 16 + o) * 6; x ? g.lineTo(16 + x, y) : g.moveTo(16, y); }
            g.stroke();
        });
        g.font = '600 18px Arial';
        [['TEMP', 0.82], ['PRES', 0.45], ['FLOW', 0.66], ['RF', 0.58]].forEach(([t, v], i) => {
            const y = 66 + i * 34; g.fillStyle = '#93a8bf'; g.fillText(t, 350, y + 14); g.fillStyle = '#1d3550'; g.fillRect(412, y, 84, 16); g.fillStyle = '#38bdf8'; g.fillRect(412, y, 84 * v, 16);
        });
        for (let i = 0; i < 25; i++) { g.fillStyle = i < 14 ? '#22c55e' : i === 14 ? '#fbbf24' : '#28415c'; g.fillRect(16 + i * 19.4, 226, 15, 34); }
        g.fillStyle = '#93a8bf'; g.font = '600 17px Arial'; g.fillText('WAFER 15 / 25', 16, 292);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        scr = new THREE.MeshBasicMaterial({ map: t });
        return scr;
    }

    // ---------------------------------------------------------------- 曝光機 + 塗佈顯影
    function litho(G) {
        const k = new Kit(G);
        // 左側、背面
        k.at(-2.2, -0.66, 0.05, -HALF).panels(2.6, 2.44, 4, 3, (c, r, x, y, w, h) => { if (r === 0) k.vent(x, y - 0.1, w * 0.7, 0.34); else k.latch(x + w * 0.36, y); if (r === 2 && c === 1) k.window(x, y + 0.04, w * 0.6, h * 0.45, 'glass'); });
        k.plate('LITHO SCANNER', 0.95, 0.15, -0.35, 0.02, 0.05);
        k.at(-0.75, -0.66, -1.25, Math.PI).panels(2.9, 2.44, 4, 2, (c, r, x, y, w) => { if (r === 0) k.vent(x, y - 0.32, w * 0.75, 0.3); k.latch(x + w * 0.38, y + 0.2); });
        // 頂部溫控箱：兩個模組、側面百葉、頂部風扇
        k.at(-0.75, 0.98, 0.05);
        [-0.68, 0.68].forEach(x => {
            k.cbox('white', 1.3, 0.72, 2.28, x, 0, 0, 0.04).fan(x, 0.37, -0.55, 0.36).fan(x, 0.37, 0.45, 0.36);
            k.vent(x, 0.02, 1.02, 0.42, 1.145);
            [[-0.52, -1.0], [0.52, -1.0], [-0.52, 1.0], [0.52, 1.0]].forEach(([a, b]) => k.ring('steel', 0.045, 0.012, x + a, 0.4, b, 'z'));
        });
        k.box('dark', 0.05, 0.6, 2.1, 0, 0, 0);
        k.at(-2.08, 0.98, 0.05, -HALF); [-0.55, 0.55].forEach(x => k.vent(x, 0, 0.86, 0.42, 0.01));
        // 觀測艙內：線性導軌、感測頭、晶圓
        k.at(-0.75, -0.47, 0.78);
        [-0.3, 0.3].forEach(z => k.box('steel', 1.9, 0.05, 0.07, 0, -0.025, z));
        k.cyl('steel', 0.3, 0.3, 0.012, 0, 0.06, 0, 'y', 32);
        [-0.62, 0.62].forEach(x => { k.cbox('grey', 0.3, 0.5, 0.42, x, 0.3, 0.05, 0.03).box('blue', 0.2, 0.05, 0.01, x, 0.42, 0.265).cyl('dark', 0.05, 0.05, 0.16, x * 0.68, 0.24, 0.05, 'x', 14); });
        k.tube('copper', 0.018, [-0.35, 0.5, 0.2], [-0.42, 0.62, 0.25], [-0.62, 0.6, 0.2]).tube('copper', 0.018, [0.35, 0.5, 0.2], [0.42, 0.62, 0.25], [0.62, 0.6, 0.2]);
        // 視窗框
        k.at(-0.75, -0.06, 1.35); k.box('dark', 2.13, 0.045, 0.04, 0, 0.48, 0.01).box('dark', 2.13, 0.045, 0.04, 0, -0.48, 0.01);
        [-1.045, 0, 1.045].forEach(x => k.box('dark', x ? 0.045 : 0.03, 0.96, 0.04, x, 0, 0.01));
        k.at(-0.75, 0, 1.35); [-0.75, 0, 0.75].forEach(x => k.dock(x, -0.95));
        // 塗佈顯影：製程模組視窗、上方化學供應管
        k.at(1.4, -0.75, 1.25).panels(1.6, 2.35, 2, 4, (c, r, x, y, w, h) => { if (r === 3) k.window(x, y, w * 0.72, h * 0.5); else if (r === 2) k.window(x, y, w * 0.72, h * 0.5, 'glass'); else if (r === 0) k.vent(x, y, w * 0.7, h * 0.6); else k.latch(x + w * 0.36, y); });
        k.at(2.2, -0.75, 0.05, HALF).panels(2.4, 2.35, 4, 4, (c, r, x, y, w, h) => { if (r > 1) k.window(x, y, w * 0.62, h * 0.48, r === 3 ? 'amber' : 'glass'); else if (r === 0) k.vent(x, y, w * 0.7, h * 0.6); else k.latch(x + w * 0.34, y); });
        k.plate('COATER / DEVELOPER', 1.2, 0.13, 0, 1.24, 0.03);
        k.at(1.4, -0.75, -1.15, Math.PI).panels(1.6, 2.35, 2, 3, (c, r, x, y, w) => { k.latch(x + w * 0.38, y); if (!r) k.vent(x, y - 0.12, w * 0.7, 0.32); });
        k.at(1.4, 0.425, 0.05);
        [-0.72, 0.0].forEach(z => k.cbox('grey', 1.36, 0.16, 0.62, 0, 0.09, z, 0.02).fan(-0.33, 0.18, z, 0.22).fan(0.33, 0.18, z, 0.22));
        [-0.5, -0.36, -0.22].forEach((x, i) => k.tube(['blue', 'steel', 'yellow'][i], 0.022, [x, 0.02, 0.42], [x, 0.2, 0.42], [x, 0.22, 0.6], [x, 0.22, 0.85], [x, 0.02, 0.92]));
        k.cyl('steel', 0.14, 0.14, 0.34, 0.35, 0.17, 0.72).ring('dark', 0.15, 0.018, 0.35, 0.3, 0.72);
        k.done();
    }

    // ---------------------------------------------------------------- 蝕刻機
    function etch(G) {
        const k = new Kit(G);
        k.at(0, -0.95, 2.0).panels(2.6, 1.95, 2, 2, (c, r, x, y, w, h) => { if (r === 1) { k.window(x, y + 0.08, w * 0.7, h * 0.4, 'glass'); } });
        k.at(0, 0, 2.03); [-0.65, 0.65].forEach(x => k.dock(x, -0.95));
        k.at(0, 0, 2.0).plate('PLASMA ETCH', 0.9, 0.13, 0, -0.07, 0.045);
        [[1.3, HALF], [-1.3, -HALF]].forEach(([x, a]) => k.at(x, -0.95, 1.35, a).panels(1.3, 1.95, 2, 2, (c, r, px, y, w) => { if (!r) k.vent(px, y - 0.1, w * 0.72, 0.4); k.latch(px + w * 0.36, y + 0.3); }));
        k.at(0, 0.025, 1.35); [-0.62, 0.2].forEach(x => k.cbox('grey', 0.74, 0.18, 0.9, x, 0.1, -0.08, 0.025).fan(x, 0.2, -0.08, 0.3));
        // 傳輸腔上蓋：螺栓圈、視窗法蘭、吊把、機械手臂
        k.at(0, -0.24, -0.35);
        k.cyl('steel', 1.12, 1.16, 0.05, 0, 0.025, 0, 'y', 8).bolts(1.0, 24, 0, 0.06, 0, 0.022, 0.13).bolts(0.45, 12, 0, 0.085, 0, 0.014);
        [[-0.72, 0.1], [0.72, 0.1]].forEach(([x, z]) => k.tube('steel', 0.018, [x, 0.04, z - 0.14], [x, 0.14, z - 0.12], [x, 0.14, z + 0.12], [x, 0.04, z + 0.14]));
        // 4 座反應腔
        [-0.82, -0.61, -0.39, -0.18].forEach((q, i) => {
            const a = q * Math.PI, c = Math.cos(a), s = Math.sin(a), x = c * 1.62, z = -0.35 + s * 1.62;
            k.at(x, 0, z, -a + HALF);   // 局部 +z 朝外
            k.cyl('steel', 0.5, 0.5, 0.05, 0, -0.62, 0, 'y', 32).cyl('steel', 0.5, 0.5, 0.05, 0, -0.14, 0, 'y', 32).bolts(0.475, 16, 0, -0.105, 0, 0.016);
            k.cyl('ceramic', 0.38, 0.42, 0.14, 0, -0.05, 0, 'y', 32);
            [0.34, 0.27, 0.2].forEach((R, j) => k.ring('copper', R, 0.018, 0, 0.04 + j * 0.022, 0));
            [0, 1, 2].forEach(j => { const b = j * 2.094 + 0.5; k.cyl('steel', 0.018, 0.018, 0.26, Math.cos(b) * 0.36, 0.13, Math.sin(b) * 0.36, 'y', 8); });
            k.cbox('grey', 0.6, 0.22, 0.56, 0, 0.36, 0, 0.025).vent(0, 0.36, 0.4, 0.12, 0.285).box('red', 0.05, 0.03, 0.01, 0.22, 0.44, 0.285);
            k.fan(0, 0.475, 0, 0.17);
            k.ring('steel', 0.14, 0.028, 0, -0.42, 0.47, 'z').cyl('plasma', 0.115, 0.115, 0.02, 0, -0.42, 0.475, 'z').box('dark', 0.24, 0.05, 0.03, 0, -0.24, 0.47);
            // 射頻同軸、氣體管、渦輪泵與前級管
            k.tube('black', 0.028, [0.24, 0.36, -0.26], [0.3, 0.42, -0.42], [0.28, 0.1, -0.52], [0.24, -0.2, -0.5]);
            [0.05, 0.11].forEach(o => k.tube(o < 0.1 ? 'steel' : 'yellow', 0.013, [-0.3 - o, -0.1, 0.2], [-0.38 - o, -0.3, 0.26], [-0.38 - o, -1.2, 0.26], [-0.3 - o, -1.83, 0.2]));
            k.cyl('steel', 0.36, 0.36, 0.05, 0, -1.08, 0).cyl('grey', 0.31, 0.31, 0.3, 0, -1.26, 0, 'y', 24).cyl('steel', 0.36, 0.36, 0.05, 0, -1.43, 0);
            [-1.2, -1.26, -1.32].forEach(y => k.ring('dark', 0.312, 0.01, 0, y, 0));
            k.tube('steel', 0.055, [0, -1.36, 0.28], [0, -1.38, 0.46], [0, -1.55, 0.53], [0, -1.86, 0.53]).cyl('steel', 0.085, 0.085, 0.03, 0, -1.6, 0.53);
            k.plate('PM' + (i + 1), 0.2, 0.09, 0, -0.76, 0.468);
        });
        k.done();
    }

    // ---------------------------------------------------------------- 立式爐管
    function furnace(G) {
        const k = new Kit(G);
        k.at(0, -0.75, 1.5).panels(3.4, 2.35, 4, 3, (c, r, x, y, w, h) => { if (r === 2) k.window(x, y, w * 0.68, h * 0.5, c % 3 ? 'amber' : 'glass'); else if (r === 0) k.vent(x, y - 0.1, w * 0.7, h * 0.4); });
        k.at(0, 0, 1.53); [-0.65, 0.65].forEach(x => k.dock(x, -0.95));
        k.at(0, 0, 1.5).plate('VERTICAL FURNACE', 1.2, 0.13, 0, 0.33, 0.045);
        [[1.7, HALF], [-1.7, -HALF]].forEach(([x, a]) => k.at(x, -0.75, 0, a).panels(3.0, 2.35, 4, 2, (c, r, px, y, w) => { if (!r) k.vent(px, y - 0.25, w * 0.72, 0.42); k.latch(px + w * 0.38, y + 0.2); if (r && c === 1) k.box('yellow', 0.13, 0.13, 0.006, px, y + 0.1, 0.04, 0, 0, HALF / 2); }));
        k.at(0, -0.75, -1.5, Math.PI).panels(3.4, 2.35, 5, 2, (c, r, x, y, w) => { if (!r) k.vent(x, y - 0.25, w * 0.75, 0.42); k.latch(x + w * 0.38, y + 0.2); });
        // 爐體：底法蘭、加熱區外殼、上蓋、熱電偶、排氣
        [-0.72, 0.72].forEach(rx => {
            k.at(rx, 0, 0.35);
            k.cyl('steel', 0.56, 0.56, 0.06, 0, 0.455, 0, 'y', 36).bolts(0.51, 18, 0, 0.5, 0, 0.018).cyl('ceramic', 0.47, 0.47, 0.08, 0, 0.53, 0, 'y', 36);
            for (let i = 0; i < 5; i++) { const y = 0.7 + i * 0.235; k.cyl('grey', 0.475, 0.475, 0.205, 0, y, 0, 'y', 36).ring('dark', 0.476, 0.01, 0, y + 0.117, 0).box('dark', 0.16, 0.1, 0.05, 0, y, 0.48).cyl('copper', 0.016, 0.016, 0.08, 0.04, y, 0.52, 'z', 8); }
            k.cyl('steel', 0.4, 0.475, 0.09, 0, 1.8, 0, 'y', 36).cyl('steel', 0.13, 0.13, 0.14, 0, 1.9, 0).ring('dark', 0.135, 0.018, 0, 1.94, 0);
            k.tube('steel', 0.085, [0, 1.92, 0], [0, 2.1, -0.06], [0, 2.14, -0.5], [0, 2.14, -1.05], [0, 1.9, -1.16], [0, 1.36, -1.16]);
            k.tube('black', 0.022, [0.09, 0.65, 0.52], [0.13, 1.1, 0.58], [0.1, 1.62, 0.52]);
        });
        // 氣體櫃：前後門、視窗、管排
        k.at(0, 0.88, -0.85).cbox('white', 2.84, 0.98, 1.09, 0, 0, 0, 0.03);
        [[0, 1], [Math.PI, -1]].forEach(([a, s]) => { k.at(0, 0.88, -0.85 + s * 0.545, a); for (let i = 0; i < 4; i++) { const x = -1.05 + i * 0.7; k.box('gap', 0.67, 0.86, 0.008, x, 0, 0.004).box('white', 0.64, 0.83, 0.024, x, 0, 0.014).window(x, 0.12, 0.36, 0.36, 'glass', 0.03).latch(x + 0.27, -0.12, 0.032).vent(x, -0.3, 0.4, 0.1, 0.028); } });
        k.at(0, 0, -0.85); for (let i = 0; i < 6; i++) { const x = -0.3 + i * 0.12; k.tube(['steel', 'yellow', 'steel', 'blue', 'steel', 'copper'][i], 0.016, [x, 1.36, 0.2], [x, 1.5, 0.22], [x, 1.52, 0.5], [x, 0.9, 0.78], [x, 0.44, 0.8]); }
        k.done();
    }

    // ---------------------------------------------------------------- 倉儲
    function stocker(G) {
        const k = new Kit(G);
        k.at(0, 0, 0).box('white', 3.06, 0.3, 2.66, 0, -2.05, 0).box('dark', 3.08, 0.05, 2.68, 0, -1.88, 0).cbox('white', 3.06, 0.24, 2.66, 0, 1.7, 0, 0.04);
        [-0.95, 0, 0.95].forEach(x => k.fan(x, 1.83, 0, 0.36));
        // 每層改為開放式托架
        [-1.3, -0.6, 0.1, 0.8].forEach(y => {
            [-1.15, 1.15].forEach(z => k.box('steel', 2.86, 0.05, 0.05, 0, y - 0.01, z));
            [-1.4, -0.45, 0.45, 1.4].forEach(x => k.box('steel', 0.05, 0.05, 2.3, x, y - 0.01, 0));
            [-0.75, 0.75].forEach(x => [-0.55, 0.55].forEach(z => { [-0.2, 0.2].forEach(o => k.box('grey', 0.06, 0.03, 0.5, x + o, y + 0.015, z)); k.box('green', 0.05, 0.02, 0.012, x + (x > 0 ? -0.28 : 0.28), y + 0.03, z); }));
        });
        // 對角斜撐與橫桿
        const L = Math.hypot(2.4, 1.8), an = Math.atan2(1.8, 2.4);
        [[1.32, 0], [-1.32, 0]].forEach(([x]) => [1, -1].forEach(s => k.box('steel', 0.022, 0.022, L, x * 1.1, -0.2, 0, s * an)));
        [-1.25, 1.25].forEach(z => [-0.95, 0.45].forEach(y => k.box('steel', 2.9, 0.045, 0.045, 0, y, z)));
        k.at(0, 0, 1.3).dock(0, -0.95, 0.02).plate('WAFER STOCKER', 1.1, 0.14, 0, 1.7, 0.045);
        k.at(1.5, 1.7, 0, HALF).vent(-0.6, 0, 0.8, 0.13, 0.04).vent(0.6, 0, 0.8, 0.13, 0.04);
        // 起重機立柱（升降台另外做動畫）
        k.at(0, 0, 0); [-0.17, 0.17].forEach(x => k.box('steel', 0.07, 3.4, 0.09, x, -0.18, -0.1)); k.cbox('dark', 0.6, 0.16, 0.5, 0, -1.78, -0.05, 0.02);
        k.done();
        const car = new THREE.Group(), c = new Kit(car);
        c.at(0, 0, 0).cbox('yellow', 0.5, 0.16, 0.2, 0, 0, 0.02, 0.02).box('steel', 0.36, 0.025, 0.5, 0, -0.05, 0.3).box('dark', 0.08, 0.05, 0.4, -0.12, -0.02, 0.28).box('dark', 0.08, 0.05, 0.4, 0.12, -0.02, 0.28).box('green', 0.06, 0.03, 0.01, 0.18, 0.02, 0.125);
        c.done(); G.add(car);
        return car;
    }

    // 檢驗桌：顯微鏡與晶圓盒
    function bench(G) {
        const k = new Kit(G);
        k.at(0.35, 0.89, 0).cbox('white', 0.3, 0.05, 0.36, 0, 0.025, 0, 0.012).box('white', 0.09, 0.36, 0.1, 0, 0.22, -0.12).cbox('white', 0.14, 0.12, 0.3, 0, 0.4, 0.0, 0.02).box('dark', 0.2, 0.02, 0.18, 0, 0.14, 0.04).cyl('steel', 0.03, 0.022, 0.14, 0, 0.27, 0.06, 'y', 12);
        [-0.03, 0.03].forEach(x => k.add('dark', new THREE.CylinderGeometry(0.018, 0.018, 0.12, 10), x, 0.49, 0.1, 0.7));
        k.at(0, 0, 0).box('steel', 1.44, 0.03, 0.72, 0, 0.3, 0).box('grey', 0.4, 0.28, 0.4, 0.42, 0.46, 0);
        k.done();
    }

    window.FabDetail = { Kit, std, foupGeo, waferGeo, handleGeo, screenMat, build: g => { litho(g.litho); etch(g.etch); furnace(g.furnace); bench(g.bench); return { crane: stocker(g.stocker) }; } };
})();
