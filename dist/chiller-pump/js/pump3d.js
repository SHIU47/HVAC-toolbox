/* =========================================================================
 * Pump3D — Three.js r128 程序化水泵模型（使用 Studio3D 展示台）
 * 類型：end_suction / close_coupled / split_case / inline / multistage / vertical_turbine
 *  · 螺旋蝸殼（漸擴斷面 + 切線吐出）、閉式葉輪（彎曲葉片 + 前後蓋板）
 *  · IEC 馬達、梅花聯軸器 + 沖孔護罩、壓力錶、混凝土慣性基座 + 彈簧避震器
 *  · 剖視：剖切平面切開殼體；流動粒子依轉速流經吸入 → 葉輪 → 蝸殼 → 吐出
 * ========================================================================= */
const Pump3D = (() => {
    const PI = Math.PI;

    function create(container) {
        if (typeof Studio3D === 'undefined') { container.innerHTML = '<div class="v3d-fallback">Studio3D 未載入</div>'; return null; }
        const S = Studio3D.create(container);
        if (!S) return null;
        const MAT = Studio3D.MAT, V3 = Studio3D.V3;
        const rnd = (a, b) => a + Math.random() * (b - a);
        let key3d = '';

        // ---------- 螺旋蝸殼：本地 Y 為軸，螺旋在 XZ 平面 ----------
        // p: Rb 基圓, rho0/rho1 斷面半徑, th0 起始角, hand ±1 旋向, ay 軸向扁率, dLen 吐出段長, dRho 吐出口半徑
        function volute(parent, mat, p) {
            const nTh = 84, nPhi = 26;
            const ringAt = (s) => {
                const th = p.th0 + p.hand * s * PI * 2;
                const rho = p.rho0 + (p.rho1 - p.rho0) * s;
                const Rc = p.Rb + rho * 0.72;
                const u = V3(Math.cos(th), 0, Math.sin(th));
                return { c: u.clone().multiplyScalar(Rc), u, rho, th, ay: p.ay };
            };
            const rings = [];
            for (let i = 0; i <= nTh; i++) rings.push(ringAt(i / nTh));
            const last = rings[nTh];
            const t = V3(-Math.sin(last.th), 0, Math.cos(last.th)).multiplyScalar(p.hand);
            const nD = 12;
            for (let j = 1; j <= nD; j++) {
                const f = j / nD, g = Math.min(1, f * 1.5);
                rings.push({ c: last.c.clone().addScaledVector(t, p.dLen * f), u: last.u, rho: p.rho1 + (p.dRho - p.rho1) * g, ay: p.ay + (1 - p.ay) * g });
            }
            const pos = [];
            rings.forEach(r => {
                for (let k = 0; k <= nPhi; k++) {
                    const ph = k / nPhi * PI * 2;
                    pos.push(r.c.x + r.u.x * Math.cos(ph) * r.rho, r.c.y + Math.sin(ph) * r.rho * r.ay, r.c.z + r.u.z * Math.cos(ph) * r.rho);
                }
            });
            const idx = [], W = nPhi + 1;
            for (let i = 0; i < rings.length - 1; i++) {
                for (let k = 0; k < nPhi; k++) {
                    const a = i * W + k, b = a + W;
                    idx.push(a, b, a + 1, b, b + 1, a + 1);
                }
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            S.mesh(geo, mat, parent);
            return { ringAt, end: rings[rings.length - 1], t, p };
        }
        // 蝸殼內流線（本地座標）：自葉輪出口角 s0 沿螺旋到吐出口，再延伸 ext
        function volPath(vol, s0, j, ext) {
            const pts = [];
            for (let s = s0; s < 1; s += 0.07) {
                const r = vol.ringAt(s);
                pts.push(r.c.clone().addScaledVector(r.u, j.x * r.rho * 0.5).add(V3(0, j.y * r.rho * 0.45 * r.ay, 0)));
            }
            const e = vol.end;
            const endP = e.c.clone().addScaledVector(e.u, j.x * e.rho * 0.5).add(V3(0, j.y * e.rho * 0.45, 0));
            pts.push(endP.clone().addScaledVector(vol.t, -vol.p.dLen * 0.5), endP);
            if (ext) pts.push(endP.clone().addScaledVector(vol.t, ext));
            return pts;
        }
        // 葉輪入口 → 出口（本地座標）
        function impPath(R, w, thK, hand, eye, jr) {
            const a0 = thK - hand * 1.1;
            const P = (r, a, y) => V3(Math.cos(a) * r, y, Math.sin(a) * r);
            return [P(R * 0.1 + jr, a0 - hand * 0.3, eye * w * 1.8), P(R * 0.32, a0, eye * w * 0.45), P(R * 0.68, (a0 + thK) / 2, eye * w * 0.08), P(R * 1.03, thK, 0)];
        }
        const toWorld = (F, pts) => { F.updateWorldMatrix(true, false); return pts.map(p => p.clone().applyMatrix4(F.matrixWorld)); };

        // ---------- 閉式葉輪：本地 Y 為軸 ----------
        function impeller(parent, R, w, o) {
            const rot = S.rotor(parent, [0, 0, 0], 'y', -o.hand);
            const m = MAT.bronze();
            const eyeR = R * 0.46, t = R * 0.032, hubR = R * 0.2;
            const sides = o.double ? [1, -1] : [o.eye];
            S.cyl(rot, m, R, t, [0, o.double ? 0 : -o.eye * (w / 2 + t / 2), 0], 'y', 64);
            sides.forEach(e => {
                S.lathe(rot, m, [[eyeR, e * (w / 2 + w * 0.6)], [eyeR * 1.04, e * (w / 2 + w * 0.36)], [eyeR * 1.25, e * (w / 2 + w * 0.13)], [R * 0.72, e * (w / 2 + w * 0.015)], [R, e * w / 2]], [0, 0, 0], 'y', 64);
                S.cyl(rot, m, eyeR, w * 0.3, [0, e * (w / 2 + w * 0.74), 0], 'y', 48, undefined, true);
            });
            const nb = o.blades || 6;
            const geo = S.bladeGeo(eyeR * 0.78, R * 0.985, 0, -o.hand * 1.15, t * 1.3, w * 0.98, false, 16);
            for (let i = 0; i < nb; i++) S.mesh(geo, m, rot, [0, 0, 0], [0, i / nb * PI * 2, 0]);
            S.cyl(rot, m, hubR, w * 1.15, [0, 0, 0], 'y', 32);
            if (!o.double) S.cyl(rot, MAT.metal(0xb8bec6, 0.3), hubR * 0.62, w * 0.34, [0, o.eye * w * 0.78, 0], 'y', 6);
            return rot;
        }

        // 鋼製底座（含滴水緣、地腳螺栓）；回傳頂面
        function deck(root, x0, x1, z0, z1, y) {
            const m = MAT.paint(0x2b3442, { clearcoat: 0.3 });
            S.mesh(new THREE.BoxGeometry(x1 - x0, 0.08, z1 - z0), m, root, [(x0 + x1) / 2, y + 0.04, (z0 + z1) / 2]);
            [z0, z1].forEach(z => S.mesh(new THREE.BoxGeometry(x1 - x0, 0.035, 0.03), m, root, [(x0 + x1) / 2, y + 0.097, z]));
            [x0, x1].forEach(x => S.mesh(new THREE.BoxGeometry(0.03, 0.035, z1 - z0), m, root, [x, y + 0.097, (z0 + z1) / 2]));
            const nut = MAT.metal(0xb8bec6, 0.3);
            for (let i = 0; i < 4; i++) {
                const x = x0 + 0.15 + (x1 - x0 - 0.3) * i / 3;
                [z0 + 0.08, z1 - 0.08].forEach(z => S.cyl(root, nut, 0.025, 0.03, [x, y + 0.095, z], 'y', 6));
            }
            return y + 0.08;
        }
        function concretePad(root, w, d, h, x = 0, z = 0) {
            const t = Studio3D.tex('concrete').clone();
            t.needsUpdate = true;
            t.repeat.set(w * 1.5, d * 1.5);
            S.mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: Studio3D.lin(0xa9aeb4), map: t, roughness: 0.95 }), root, [x, h / 2, z]);
            return h;
        }

        // ---------- 各泵型 ----------
        const BUILD = {
            end_suction(root, c) {
                const cm = S.clip(MAT.paint(c.color));
                const fr = MAT.paint(c.color);
                const steel = MAT.metal(0xd6dbe1, 0.22);
                const yb = deck(root, -1.75, 1.45, -0.42, 0.42, S.inertiaBase(root, -1.85, 1.55, -0.5, 0.5));
                const hc = yb + 0.6, xv = -1.0;
                const F = S.frame(root, [xv, hc, 0], 'x');           // 本地 Y → 世界 +X
                const R = 0.28, w = 0.1, Rb = R * 1.08;
                const vol = volute(F, cm, { Rb, rho0: 0.025, rho1: 0.125, th0: -PI / 2, hand: -1, ay: 0.9, dLen: 0.4, dRho: 0.105 });
                S.cyl(F, cm, Rb + 0.012, 0.2, [0, 0, 0], 'y', 64);
                S.lathe(F, cm, [[Rb + 0.012, -0.1], [Rb * 0.92, -0.13], [0.2, -0.17], [0.13, -0.2], [0.12, -0.25], [0.12, -0.46]], [0, 0, 0], 'y', 56);
                S.flange(F, cm, 0.12, [0, -0.47, 0], '-y', 8);
                const e = vol.end;
                S.flange(F, cm, 0.105, [e.c.x, 0, e.c.z], '-x', 8);
                S.lathe(F, cm, [[0.15, 0.33], [0.2, 0.22], [Rb * 0.9, 0.13], [Rb + 0.012, 0.1]], [0, 0, 0], 'y', 56);
                S.mesh(new THREE.BoxGeometry(0.2, hc - 0.3 - yb, 0.4), cm, root, [xv, yb + (hc - 0.3 - yb) / 2, 0]);
                S.cyl(root, MAT.metal(0xb8bec6, 0.3), 0.022, 0.03, [xv + 0.05, hc - 0.48, 0.12], 'y', 6);
                impeller(F, R, w, { hand: -1, blades: 6, eye: -1 });
                // 軸承架
                S.cyl(F, fr, 0.15, 0.6, [0, 0.62, 0], 'y', 48);
                for (let i = 0; i < 4; i++) {
                    const a = (i + 0.5) / 4 * PI * 2;
                    S.mesh(new THREE.BoxGeometry(0.045, 0.52, 0.03), fr, F, [Math.cos(a) * 0.16, 0.62, Math.sin(a) * 0.16], [0, -a, 0]);
                }
                S.cyl(F, fr, 0.17, 0.07, [0, 0.36, 0], 'y', 48);
                S.cyl(F, fr, 0.17, 0.07, [0, 0.94, 0], 'y', 48);
                S.cyl(F, steel, 0.045, 0.03, [0, 0.99, 0], 'y', 32);
                S.cyl(F, MAT.metal(0xc0c6cd, 0.3), 0.042, 0.03, [0, 0.72, 0.16], 'z', 24);
                S.mesh(new THREE.CircleGeometry(0.032, 24), new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, emissive: 0x7c2d12, emissiveIntensity: 0.2, roughness: 0.05, clearcoat: 1 }), F, [0, 0.72, 0.176]);
                S.plate(F, [0, 0.52, 0.152], [0, 0, PI / 2], 0.15, 0.085);
                S.cyl(F, steel, 0.035, 0.3, [0, 1.1, 0], 'y', 20);
                S.mesh(new THREE.BoxGeometry(0.14, hc - 0.15 - yb, 0.36), fr, root, [xv + 0.8, yb + (hc - 0.15 - yb) / 2, 0]);
                S.coupling(root, [0.27, hc, 0], 'x', 0.095);
                const mo = S.motor(root, V3(0.47, hc, 0), V3(1, 0, 0), 0.29, 0.95, { feet: true, color: c.motor });
                const hp = hc + mo.footY - yb;
                S.mesh(new THREE.BoxGeometry(0.66, hp, 0.6), MAT.paint(0x2b3442, { clearcoat: 0.3 }), root, [0.86, yb + hp / 2, 0]);
                S.gauge(root, V3(xv - 0.36, hc + 0.12, 0), V3(0, 1, 0), V3(0.35, 0, 1));
                S.gauge(root, V3(xv + 0.1, hc + 0.27, e.c.z), V3(1, 0, 0), V3(0.5, 0, 1));
                // 流線
                const paths = [];
                for (let k = 0; k < 14; k++) {
                    const sK = 0.06 + 0.82 * k / 13, ps = rnd(0, PI * 2), rr = rnd(0.02, 0.08);
                    const j = { x: rnd(-0.8, 0.8), y: rnd(-0.8, 0.8) };
                    const thK = vol.ringAt(sK).th;
                    paths.push([V3(Math.cos(ps) * rr, -1.3, Math.sin(ps) * rr), V3(Math.cos(ps) * rr, -0.55, Math.sin(ps) * rr)]
                        .concat(impPath(R, w, thK, -1, -1, rr * 0.4), volPath(vol, sK + 0.05, j, 0.45)));
                }
                S.flow(F, paths, c.flow, 16);
                return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
            },

            // 直結式：葉輪直接裝在馬達軸伸上，蝸殼經馬達連接座 (adapter) 以 C 型法蘭鎖在馬達端蓋，無軸承架、無聯軸器
            close_coupled(root, c) {
                const cm = S.clip(MAT.paint(c.color));
                const br = MAT.paint(c.color);
                const steel = MAT.metal(0xd6dbe1, 0.22);
                const yb = deck(root, -1.2, 0.95, -0.4, 0.4, S.inertiaBase(root, -1.3, 1.05, -0.48, 0.48));
                const hc = yb + 0.58, xv = -0.62;
                const F = S.frame(root, [xv, hc, 0], 'x');
                const R = 0.26, w = 0.1, Rb = R * 1.08;
                const vol = volute(F, cm, { Rb, rho0: 0.025, rho1: 0.12, th0: -PI / 2, hand: -1, ay: 0.9, dLen: 0.38, dRho: 0.1 });
                S.cyl(F, cm, Rb + 0.012, 0.19, [0, 0, 0], 'y', 64);
                S.lathe(F, cm, [[Rb + 0.012, -0.095], [Rb * 0.92, -0.125], [0.19, -0.16], [0.12, -0.19], [0.11, -0.24], [0.11, -0.42]], [0, 0, 0], 'y', 56);
                S.flange(F, cm, 0.11, [0, -0.43, 0], '-y', 8);
                const e = vol.end;
                S.flange(F, cm, 0.1, [e.c.x, 0, e.c.z], '-x', 8);
                // 後蓋板
                S.lathe(F, cm, [[0.14, 0.15], [0.19, 0.12], [Rb * 0.9, 0.11], [Rb + 0.012, 0.095]], [0, 0, 0], 'y', 56);
                impeller(F, R, w, { hand: -1, blades: 6, eye: -1 });
                // 馬達連接座：兩環 + 側肋（開窗可見機械軸封）
                S.cyl(F, br, 0.2, 0.04, [0, 0.17, 0], 'y', 48);
                S.cyl(F, br, 0.25, 0.045, [0, 0.43, 0], 'y', 48);
                [0, 1, 2, 3].forEach(i => {
                    const a = (i + 0.5) / 4 * PI * 2;
                    S.mesh(new THREE.BoxGeometry(0.06, 0.24, 0.035), br, F, [Math.cos(a) * 0.205, 0.3, Math.sin(a) * 0.205], [0, -a, 0]);
                });
                S.cyl(F, steel, 0.032, 0.3, [0, 0.3, 0], 'y', 20);                                      // 馬達軸伸（葉輪直裝）
                S.cyl(F, MAT.metal(0xb8bec6, 0.25), 0.06, 0.05, [0, 0.215, 0], 'y', 32);               // 機械軸封
                S.cyl(F, MAT.rubber(), 0.052, 0.012, [0, 0.245, 0], 'y', 32);
                for (let i = 0; i < 8; i++) {
                    const a = i / 8 * PI * 2;
                    S.cyl(F, steel, 0.012, 0.06, [Math.cos(a) * 0.225, 0.43, Math.sin(a) * 0.225], 'y', 6);
                }
                // 蝸殼支腳 + 馬達
                S.mesh(new THREE.BoxGeometry(0.18, hc - 0.29 - yb, 0.36), cm, root, [xv, yb + (hc - 0.29 - yb) / 2, 0]);
                S.mesh(new THREE.BoxGeometry(0.26, 0.03, 0.42), cm, root, [xv, yb + 0.015, 0]);
                const mo = S.motor(root, V3(xv + 0.455, hc, 0), V3(1, 0, 0), 0.27, 0.9, { feet: true, color: c.motor });
                const hp = hc + mo.footY - yb;
                S.mesh(new THREE.BoxGeometry(0.7, hp, 0.56), MAT.paint(0x2b3442, { clearcoat: 0.3 }), root, [xv + 0.86, yb + hp / 2, 0]);
                S.gauge(root, V3(xv - 0.34, hc + 0.12, 0), V3(0, 1, 0), V3(0.35, 0, 1));
                S.gauge(root, V3(xv + 0.1, hc + 0.26, e.c.z), V3(1, 0, 0), V3(0.5, 0, 1));
                const paths = [];
                for (let k = 0; k < 14; k++) {
                    const sK = 0.06 + 0.82 * k / 13, ps = rnd(0, PI * 2), rr = rnd(0.02, 0.08);
                    const j = { x: rnd(-0.8, 0.8), y: rnd(-0.8, 0.8) };
                    const thK = vol.ringAt(sK).th;
                    paths.push([V3(Math.cos(ps) * rr, -1.2, Math.sin(ps) * rr), V3(Math.cos(ps) * rr, -0.5, Math.sin(ps) * rr)]
                        .concat(impPath(R, w, thK, -1, -1, rr * 0.4), volPath(vol, sK + 0.05, j, 0.42)));
                }
                S.flow(F, paths, c.flow, 16);
                return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
            },

            split_case(root, c) {
                const cm = S.clip(MAT.paint(c.color));
                const fr = MAT.paint(c.color);
                const steel = MAT.metal(0xd6dbe1, 0.22);
                const yb = deck(root, -1.55, 1.75, -0.68, 0.68, S.inertiaBase(root, -1.65, 1.85, -0.78, 0.78));
                const hc = yb + 0.72, xc = -0.75;
                const F = S.frame(root, [xc, hc, 0], 'x');
                const R = 0.32, w = 0.2, Rb = R * 1.08;
                const vol = volute(F, cm, { Rb, rho0: 0.03, rho1: 0.16, th0: 0, hand: 1, ay: 1.05, dLen: 0.45, dRho: 0.14 });
                S.cyl(F, cm, Rb + 0.012, 0.36, [0, 0, 0], 'y', 64);
                [1, -1].forEach(s => S.lathe(F, cm, [[Rb + 0.012, s * 0.18], [Rb * 0.82, s * 0.22], [0.17, s * 0.3], [0.12, s * 0.36]], [0, 0, 0], 'y', 56));
                const e = vol.end;
                S.flange(F, cm, 0.14, [e.c.x, 0, e.c.z], 'z', 10);
                // 吸入：側向水平管 → 雙側分流至兩葉輪眼
                const ys = hc - e.c.x;
                S.cyl(root, cm, 0.145, 0.34, [xc, ys, -0.78], 'z', 48);
                S.flange(root, cm, 0.145, [xc, ys, -0.96], '-z', 10);
                [1, -1].forEach(s => S.tube(root, cm, [[xc, ys, -0.62], [xc, ys + 0.02, -0.4], [xc + s * 0.17, hc - 0.26, -0.16], [xc + s * 0.26, hc - 0.06, -0.02], [xc + s * 0.22, hc, 0]], 0.125, 40));
                impeller(F, R, w, { hand: 1, blades: 7, double: true });
                // 中開法蘭 + 螺栓 + 吊耳
                S.mesh(new THREE.BoxGeometry(0.74, 0.045, 1.22), cm, root, [xc, hc, 0]);
                const bolt = S.clip(MAT.metal(0xb8bec6, 0.3));
                for (let i = 0; i < 7; i++) [-1, 1].forEach(s => {
                    S.cyl(root, bolt, 0.028, 0.035, [xc + s * 0.31, hc + 0.04, -0.54 + i * 0.18], 'y', 6);
                });
                [-1, 1].forEach(s => S.cyl(root, bolt, 0.028, 0.035, [xc, hc + 0.04, s * 0.56], 'y', 6));
                const lug = S.clip(MAT.paint(c.color));
                [-1, 1].forEach(s => S.mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 20), lug, root, [xc + s * 0.12, hc + 0.55, 0], [0, PI / 2, 0]));
                // 兩端軸承
                [-1, 1].forEach(s => {
                    S.cyl(F, fr, 0.12, 0.2, [0, s * 0.62, 0], 'y', 40);
                    S.cyl(F, fr, 0.135, 0.04, [0, s * 0.74, 0], 'y', 40);
                    S.mesh(new THREE.BoxGeometry(0.18, hc - yb - 0.05, 0.42), fr, root, [xc + s * 0.62, yb + (hc - yb - 0.05) / 2, 0]);
                });
                S.cyl(F, steel, 0.045, 1.6, [0, 0.02, 0], 'y', 20);
                S.coupling(root, [0.16, hc, 0], 'x', 0.11);
                const mo = S.motor(root, V3(0.4, hc, 0), V3(1, 0, 0), 0.36, 1.15, { feet: true, color: c.motor });
                const hp = hc + mo.footY - yb;
                S.mesh(new THREE.BoxGeometry(0.78, hp, 0.72), MAT.paint(0x2b3442, { clearcoat: 0.3 }), root, [0.87, yb + hp / 2, 0]);
                S.gauge(root, V3(xc, ys + 0.145, -0.78), V3(0, 1, 0), V3(0.4, 0, 1));
                S.gauge(root, V3(xc, ys + 0.14, 0.3), V3(0, 1, 0), V3(0.6, 0, 1));
                S.plate(root, [xc + 0.62, hc + 0.02, 0.122], [0, 0, 0], 0.13, 0.08);
                const paths = [];
                for (let k = 0; k < 16; k++) {
                    const s = k % 2 ? 1 : -1, sK = 0.05 + 0.85 * (k >> 1) / 7;
                    const j = { x: rnd(-0.8, 0.8), y: rnd(-0.8, 0.8) };
                    const thK = vol.ringAt(sK).th;
                    const pre = [V3(xc + rnd(-0.07, 0.07), ys + rnd(-0.07, 0.07), -1.35), V3(xc, ys, -0.6), V3(xc + s * 0.16, hc - 0.25, -0.15), V3(xc + s * 0.24, hc - 0.05, -0.02)];
                    const loc = impPath(R, w * 0.5, thK, 1, s, 0.02).concat(volPath(vol, sK + 0.05, j, 0.5));
                    paths.push(pre.concat(toWorld(F, loc)));
                }
                S.flow(root, paths, c.flow, 16);
                return { cut: { n: [0, -1, 0], at: [0, hc, 0] } };
            },

            inline(root, c) {
                const cm = S.clip(MAT.paint(c.color));
                const steel = MAT.metal(0xd6dbe1, 0.22);
                const ytop = concretePad(root, 1.15, 0.8, 0.1);
                const yp = ytop + 0.5, yc = yp + 0.26;
                S.cyl(root, cm, 0.26, 0.04, [0, ytop + 0.02, 0], 'y', 40);
                S.lathe(root, cm, [[0.24, ytop + 0.04], [0.14, ytop + 0.1], [0.1, ytop + 0.2], [0.1, yp - 0.08]], [0, 0, 0], 'y', 40);
                const F = S.frame(root, [0, yc, 0], 'y');
                const R = 0.26, w = 0.1, Rb = R * 1.08;
                const vol = volute(F, cm, { Rb, rho0: 0.025, rho1: 0.12, th0: -PI / 2, hand: 1, ay: 0.9, dLen: 0.22, dRho: 0.11 });
                S.cyl(F, cm, Rb + 0.012, 0.19, [0, 0, 0], 'y', 64);
                S.lathe(F, cm, [[Rb + 0.012, -0.095], [Rb * 0.8, -0.12], [0.12, -0.16]], [0, 0, 0], 'y', 56);
                S.lathe(F, cm, [[0.17, 0.2], [0.2, 0.17], [Rb * 0.85, 0.12], [Rb + 0.012, 0.095]], [0, 0, 0], 'y', 56);
                const e = vol.end;
                const dis = [[e.c.x - 0.02, yc, e.c.z], [0.42, yc - 0.04, -0.3], [0.6, yp + 0.05, -0.1], [0.72, yp, 0], [0.8, yp, 0]];
                S.tube(root, cm, dis, 0.105, 40);
                S.cyl(root, cm, 0.11, 0.24, [0.88, yp, 0], 'x', 48);
                S.flange(root, cm, 0.11, [1.0, yp, 0], 'x', 8);
                const suc = [[-0.8, yp, 0], [-0.6, yp, 0], [-0.3, yp + 0.01, 0], [-0.07, yp + 0.08, 0], [0, yc - 0.17, 0], [0, yc - 0.08, 0]];
                S.tube(root, cm, suc, 0.105, 40);
                S.cyl(root, cm, 0.11, 0.24, [-0.88, yp, 0], 'x', 48);
                S.flange(root, cm, 0.11, [-1.0, yp, 0], '-x', 8);
                impeller(F, R, w, { hand: 1, blades: 6, eye: -1 });
                // 燈籠架（開窗可見聯軸器）
                const br = MAT.paint(c.color);
                const y1 = yc + 0.2, y2 = yc + 0.64;
                S.cyl(root, br, 0.2, 0.045, [0, y1 + 0.02, 0], 'y', 48);
                S.cyl(root, br, 0.24, 0.045, [0, y2 - 0.02, 0], 'y', 48);
                [-1, 1].forEach(s => S.mesh(new THREE.BoxGeometry(0.07, y2 - y1, 0.22), br, root, [s * 0.19, (y1 + y2) / 2, 0]));
                S.cyl(root, steel, 0.032, 0.25, [0, y1 + 0.1, 0], 'y', 20);
                S.coupling(root, [0, (y1 + y2) / 2 + 0.03, 0], 'y', 0.075, false);
                S.motor(root, V3(0, y2 + 0.02, 0), V3(0, 1, 0), 0.27, 0.85, { flange: true, color: c.motor });
                S.gauge(root, V3(-0.86, yp + 0.11, 0), V3(0, 1, 0), V3(0.35, 0, 1));
                S.gauge(root, V3(0.86, yp + 0.11, 0), V3(0, 1, 0), V3(0.35, 0, 1));
                const paths = [];
                for (let k = 0; k < 14; k++) {
                    const sK = 0.06 + 0.82 * k / 13, jz = rnd(-0.06, 0.06), jy = rnd(-0.06, 0.06);
                    const j = { x: rnd(-0.8, 0.8), y: rnd(-0.8, 0.8) };
                    const thK = vol.ringAt(sK).th;
                    const pre = [V3(-1.45, yp + jy, jz), V3(-0.7, yp + jy, jz), V3(-0.3, yp + 0.01 + jy * 0.5, jz * 0.5), V3(-0.06, yp + 0.09, 0), V3(0, yc - 0.17, 0)];
                    const loc = impPath(R, w, thK, 1, -1, 0.01).concat(volPath(vol, sK + 0.05, j, 0));
                    const post = [V3(0.42, yc - 0.04 + jy * 0.5, -0.3 + jz), V3(0.6, yp + 0.05 + jy * 0.5, -0.1), V3(0.78, yp + jy, jz), V3(1.45, yp + jy, jz)];
                    paths.push(pre.concat(toWorld(F, loc), post));
                }
                S.flow(root, paths, c.flow, 18);
                return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
            },

            multistage(root, c) {
                const z = Math.max(1, Math.min(c.stages || 4, 10));
                const cm = S.clip(MAT.paint(c.color));
                const ss = S.clip(MAT.metal(0xdde2e8, 0.2));
                const diff = S.clip(MAT.metal(0xaeb6c0, 0.35));
                const steel = MAT.metal(0xd6dbe1, 0.22);
                const ytop = concretePad(root, 1.35, 0.95, 0.1);
                const yP = ytop + 0.2;
                S.mesh(new THREE.BoxGeometry(1.0, 0.05, 0.62), cm, root, [0, ytop + 0.025, 0]);
                S.lathe(root, cm, [[0.36, ytop + 0.05], [0.36, ytop + 0.1], [0.3, ytop + 0.16], [0.28, yP + 0.12], [0.3, yP + 0.17], [0.3, yP + 0.2]], [0, 0, 0], 'y', 48);
                [-1, 1].forEach(s => {
                    S.cyl(root, cm, 0.1, 0.32, [s * 0.44, yP, 0], 'x', 40);
                    S.flange(root, cm, 0.1, [s * 0.62, yP, 0], s > 0 ? 'x' : '-x', 8);
                });
                const st = 0.19, y0 = yP + 0.2, h = st * z + 0.12;
                S.cyl(root, ss, 0.23, h, [0, y0 + h / 2, 0], 'y', 64);
                for (let k = 0; k < z; k++) {
                    const yk = y0 + 0.11 + k * st;
                    S.lathe(root, diff, [[0.06, yk - 0.075], [0.18, yk - 0.065], [0.2, yk - 0.025], [0.2, yk + 0.06], [0.08, yk + 0.085]], [0, 0, 0], 'y', 48);
                    impeller(S.frame(root, [0, yk, 0], 'y'), 0.16, 0.04, { hand: 1, blades: 7, eye: -1 });
                }
                S.cyl(root, steel, 0.025, h + 0.5, [0, y0 + h / 2 + 0.2, 0], 'y', 16);
                const top = y0 + h;
                S.lathe(root, cm, [[0.3, top], [0.31, top + 0.06], [0.22, top + 0.12], [0.12, top + 0.14]], [0, 0, 0], 'y', 48);
                S.cyl(root, MAT.metal(0xb8bec6, 0.3), 0.03, 0.04, [0.18, top + 0.12, 0.08], 'y', 6);
                const rod = MAT.metal(0xc9ced4, 0.25);
                for (let i = 0; i < 4; i++) {
                    const a = (i + 0.5) / 4 * PI * 2, x = Math.cos(a) * 0.29, zz = Math.sin(a) * 0.29;
                    S.cyl(root, rod, 0.018, top - y0 + 0.12, [x, (top + y0) / 2 + 0.02, zz], 'y', 10);
                    [y0 - 0.02, top + 0.07].forEach(y => S.cyl(root, rod, 0.034, 0.04, [x, y, zz], 'y', 6));
                }
                const y1 = top + 0.14, y2 = y1 + 0.36;
                const br = MAT.paint(c.color);
                S.cyl(root, br, 0.21, 0.04, [0, y2 - 0.02, 0], 'y', 48);
                [-1, 1].forEach(s => S.mesh(new THREE.BoxGeometry(0.07, y2 - y1, 0.2), br, root, [s * 0.17, (y1 + y2) / 2, 0]));
                S.coupling(root, [0, (y1 + y2) / 2, 0], 'y', 0.065, false);
                S.motor(root, V3(0, y2, 0), V3(0, 1, 0), 0.25, 0.8, { flange: true, color: c.motor });
                S.gauge(root, V3(-0.44, yP + 0.1, 0), V3(0, 1, 0), V3(0.35, 0, 1), 0.85);
                S.gauge(root, V3(0.44, yP + 0.1, 0), V3(0, 1, 0), V3(0.35, 0, 1), 0.85);
                const paths = [];
                for (let k = 0; k < 12; k++) {
                    const jz = rnd(-0.05, 0.05), jy = rnd(-0.05, 0.05);
                    let a = rnd(0, PI * 2);
                    const pts = [V3(-1.1, yP + jy, jz), V3(-0.5, yP + jy, jz), V3(-0.12, yP + 0.05, 0), V3(0.04, y0 - 0.02, 0)];
                    for (let s = 0; s < z; s++) {
                        const yk = y0 + 0.11 + s * st;
                        pts.push(V3(Math.cos(a) * 0.05, yk - 0.05, Math.sin(a) * 0.05));
                        a += 1.1;
                        pts.push(V3(Math.cos(a) * 0.17, yk, Math.sin(a) * 0.17));
                        a += 0.6;
                        pts.push(V3(Math.cos(a) * 0.09, yk + 0.07, Math.sin(a) * 0.09));
                    }
                    pts.push(V3(Math.cos(a) * 0.15, top - 0.03, Math.sin(a) * 0.15), V3(Math.cos(a + 0.4) * 0.215, top - 0.1, Math.sin(a + 0.4) * 0.215));
                    const aD = Math.atan2(0, 1);
                    pts.push(V3(Math.cos(a + 0.8) * 0.215, (top + y0) / 2, Math.sin(a + 0.8) * 0.215), V3(Math.cos(aD) * 0.2, y0 + 0.02, jz), V3(0.3, yP + jy * 0.5, jz), V3(1.1, yP + jy, jz));
                    paths.push(pts);
                }
                S.flow(root, paths, c.flow, 20, 0.045);
                return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
            },

            vertical_turbine(root, c) {
                const z = Math.max(1, Math.min(c.stages || 3, 5));
                const cm = S.clip(MAT.paint(c.color));
                const bowl = S.clip(MAT.paint(c.color));
                const steel = MAT.metal(0xd6dbe1, 0.22);
                // 樓板（含開孔）
                const sh = new THREE.Shape();
                sh.moveTo(-0.85, -0.85); sh.lineTo(0.85, -0.85); sh.lineTo(0.85, 0.85); sh.lineTo(-0.85, 0.85); sh.lineTo(-0.85, -0.85);
                const hole = new THREE.Path(); hole.absarc(0, 0, 0.22, 0, PI * 2, true); sh.holes.push(hole);
                const t = Studio3D.tex('concrete').clone(); t.needsUpdate = true; t.repeat.set(1.2, 1.2);
                const slab = S.mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: false, curveSegments: 32 }), new THREE.MeshStandardMaterial({ color: Studio3D.lin(0xa9aeb4), map: t, roughness: 0.95 }), root, [0, -0.25, 0], [-PI / 2, 0, 0]);
                slab.material.map.repeat.set(0.6, 0.6);
                const ws = -0.85;
                const water = S.mesh(new THREE.BoxGeometry(2.4, 2.1, 2.4), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, depthWrite: false }), root, [0, ws - 1.05, 0]);
                water.userData.noFit = true;
                const surf = S.mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.25, roughness: 0.02, metalness: 0, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }), root, [0, ws, 0], [-PI / 2, 0, 0]);
                surf.userData.noFit = true;
                // 吐出頭
                S.mesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), cm, root, [0, 0.03, 0]);
                S.lathe(root, cm, [[0.36, 0.06], [0.34, 0.1], [0.27, 0.16], [0.25, 0.56], [0.3, 0.62], [0.34, 0.66], [0.34, 0.7]], [0, 0, 0], 'y', 56);
                S.cyl(root, cm, 0.16, 0.42, [0.42, 0.36, 0], 'x', 48);
                S.flange(root, cm, 0.16, [0.64, 0.36, 0], 'x', 10);
                S.motor(root, V3(0, 0.7, 0), V3(0, 1, 0), 0.4, 1.0, { flange: true, color: c.motor });
                S.gauge(root, V3(0.48, 0.52, 0), V3(0, 1, 0), V3(0.5, 0, 1));
                // 揚水管 + 線軸
                const yb = -1.95;
                S.cyl(root, cm, 0.13, -yb + 0.06, [0, yb / 2 + 0.03, 0], 'y', 48);
                S.flange(root, cm, 0.13, [0, -1.0, 0], 'y', 8);
                S.cyl(root, steel, 0.022, -yb + 0.7, [0, yb / 2 + 0.35, 0], 'y', 16);
                const st = 0.3;
                for (let k = 0; k < z; k++) {
                    const y = yb - 0.16 - k * st;
                    S.lathe(root, bowl, [[0.13, y + 0.15], [0.24, y + 0.09], [0.27, y], [0.26, y - 0.08], [0.14, y - 0.15]], [0, 0, 0], 'y', 48);
                    S.cyl(root, bowl, 0.27, 0.025, [0, y + 0.15, 0], 'y', 48);
                    impeller(S.frame(root, [0, y, 0], 'y'), 0.18, 0.05, { hand: 1, blades: 5, eye: -1 });
                }
                const yB = yb - 0.16 - (z - 1) * st - 0.15;
                S.lathe(root, bowl, [[0.14, yB], [0.18, yB - 0.08], [0.28, yB - 0.18], [0.36, yB - 0.24]], [0, 0, 0], 'y', 48);
                // 濾網籠
                const rod = MAT.metal(0x94a3b8, 0.4);
                const top = V3(0, yB - 0.24, 0), r0 = 0.36, r1 = 0.14, dy = 0.34;
                for (let i = 0; i < 14; i++) {
                    const a = i / 14 * PI * 2;
                    const p0 = V3(Math.cos(a) * r0, top.y, Math.sin(a) * r0), p1 = V3(Math.cos(a) * r1, top.y - dy, Math.sin(a) * r1);
                    const m = S.mesh(new THREE.CylinderGeometry(0.008, 0.008, p0.distanceTo(p1), 6), rod, root);
                    m.position.copy(p0).add(p1).multiplyScalar(0.5);
                    m.quaternion.setFromUnitVectors(V3(0, 1, 0), p0.clone().sub(p1).normalize());
                }
                S.mesh(new THREE.TorusGeometry(r0, 0.012, 6, 40), rod, root, [0, top.y, 0], [PI / 2, 0, 0]);
                S.cyl(root, rod, r1, 0.015, [0, top.y - dy, 0], 'y', 32);
                const paths = [];
                for (let k = 0; k < 12; k++) {
                    let a = rnd(0, PI * 2);
                    const rr = rnd(0.02, 0.07);
                    const pts = [V3(Math.cos(a) * 0.5, yB - 0.7, Math.sin(a) * 0.5), V3(Math.cos(a) * 0.2, yB - 0.35, Math.sin(a) * 0.2), V3(Math.cos(a) * 0.08, yB - 0.05, Math.sin(a) * 0.08)];
                    for (let s = z - 1; s >= 0; s--) {
                        const y = yb - 0.16 - s * st;
                        a += 0.9;
                        pts.push(V3(Math.cos(a) * 0.2, y, Math.sin(a) * 0.2));
                        a += 0.5;
                        pts.push(V3(Math.cos(a) * 0.1, y + 0.13, Math.sin(a) * 0.1));
                    }
                    pts.push(V3(Math.cos(a) * rr, -1.0, Math.sin(a) * rr), V3(Math.cos(a) * rr, 0.1, Math.sin(a) * rr), V3(0.1, 0.33, 0), V3(0.45, 0.36 + rr * 0.5, rr), V3(1.2, 0.36, rr));
                    paths.push(pts);
                }
                S.flow(root, paths, c.flow, 26, 0.05);
                return { cut: { n: [0, 0, -1], at: [0, 0, 0] }, floor: false };
            }
        };

        return {
            setModel(type, opts = {}) {
                const k = `${type}|${opts.stages}|${opts.color}|${opts.motor}|${opts.flow}`;
                if (k === key3d) return;
                key3d = k;
                const o = Object.assign({ color: 0x3b5bdb, motor: 0x334155, flow: 0x3b82f6, stages: 1 }, opts);
                S.build(root => (BUILD[type] || BUILD.end_suction)(root, o));
            },
            // 視覺轉速：實際 rpm 會產生頻閃，等比例縮放
            setSpeed(rpm) { S.spin = (rpm || 0) / 1750 * PI * 2 * 0.9; },
            setCutaway(b) { S.setCut(b); },
            setAutoRotate(b) { S.controls.autoRotate = b; },
            resetView() { S.fit(); }
        };
    }
    return { create };
})();
