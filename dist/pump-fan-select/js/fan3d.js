/* =========================================================================
 * Fan3D — Three.js r128 程序化風機模型（使用 ../chiller-pump/js/studio3d.js 展示台）
 * 類型：fc / bc / af（蝸殼離心）、plug、tubeaxial、vaneaxial
 * 傳動：belt（V 型皮帶輪 + 閉合皮帶 + 沖孔護罩 + 滑軌馬達座）、direct（直結）、ec（EC 外轉子）
 *  · 蝸殼：螺旋側板 + 捲邊、進風喇叭口、出口法蘭 + 帆布軟接、檢修門
 *  · 葉輪：前傾多翼 / 後傾彎板 / 中空翼型；軸流：扭曲葉片 + 整流罩 + 導葉
 *  · 彈簧避震基座；剖視：剖切平面；流動粒子：進風 → 葉輪 → 蝸殼 → 出口
 * ========================================================================= */
const Fan3D = (() => {
    const PI = Math.PI;

    function create(container) {
        if (typeof Studio3D === 'undefined') { container.innerHTML = '<div class="v3d-fallback">Studio3D 未載入</div>'; return null; }
        const S = Studio3D.create(container);
        if (!S) return null;
        const MAT = Studio3D.MAT, V3 = Studio3D.V3;
        const rnd = (a, b) => a + Math.random() * (b - a);
        const Box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
        const C = { housing: 0x8796a5, frame: 0x2b3442, motor: 0x2c5f7c, flow: 0x0ea5e9, guard: 0xf5b400 };
        let key3d = '';

        // ---------- 共用零件 ----------
        function fanBase(root, x0, x1, z0, z1) {
            const t = Studio3D.tex('concrete').clone();
            t.needsUpdate = true;
            t.repeat.set(1.5, 1.5);
            S.mesh(Box(x1 - x0 + 0.3, 0.1, z1 - z0 + 0.3), new THREE.MeshStandardMaterial({ color: Studio3D.lin(0xa9aeb4), map: t, roughness: 0.95 }), root, [(x0 + x1) / 2, 0.05, (z0 + z1) / 2]);
            const s = 0.07;
            [[x0 + 0.1, z0 + 0.1], [x1 - 0.1, z0 + 0.1], [x0 + 0.1, z1 - 0.1], [x1 - 0.1, z1 - 0.1]].forEach(([x, z]) => S.isolator(root, [x, 0.1, z], s));
            const yf = 0.1 + s * 2.6, ch = 0.12;
            const st = MAT.paint(C.frame, { clearcoat: 0.3 });
            [z0 + 0.1, z1 - 0.1].forEach(z => S.mesh(Box(x1 - x0, ch, 0.08), st, root, [(x0 + x1) / 2, yf + ch / 2, z]));
            [x0 + 0.1, x1 - 0.1, (x0 + x1) / 2].forEach(x => S.mesh(Box(0.08, ch, z1 - z0 - 0.2), st, root, [x, yf + ch / 2, (z0 + z1) / 2]));
            return yf + ch;
        }
        function concretePad(root, w, d, h) {
            const t = Studio3D.tex('concrete').clone();
            t.needsUpdate = true;
            t.repeat.set(w * 1.5, d * 1.5);
            S.mesh(Box(w, h, d), new THREE.MeshStandardMaterial({ color: Studio3D.lin(0xa9aeb4), map: t, roughness: 0.95 }), root, [0, h / 2, 0]);
            return h;
        }
        // 軸承座（軸沿 z）
        function pillow(parent, x, y, z, r = 0.04) {
            const m = MAT.paint(0x3f4a5a);
            S.cyl(parent, m, r * 1.75, r * 1.7, [x, y, z], 'z', 32);
            S.mesh(Box(r * 2.4, r * 1.5, r * 1.5), m, parent, [x, y - r * 1.0, z]);
            S.mesh(Box(r * 5.2, r * 0.5, r * 1.6), m, parent, [x, y - r * 1.8, z]);
            const nut = MAT.metal(0xb8bec6, 0.3);
            [-1, 1].forEach(s => S.cyl(parent, nut, r * 0.3, r * 0.32, [x + s * r * 2.0, y - r * 1.45, z], 'y', 6));
            S.cyl(parent, MAT.metal(0xd4a24c, 0.3), r * 0.16, r * 0.5, [x, y + r * 1.95, z], 'y', 8);
            return y - r * 2.05;
        }
        // V 型皮帶輪
        function sheave(parent, pos, r, axis, ratio, grooves = 2) {
            const rot = S.rotor(parent, pos, axis, -1, ratio);
            const m = MAT.metal(0x7b8491, 0.32);
            const gw = 0.032, w = grooves * gw + 0.02;
            const pts = [[0.03, -w / 2], [r, -w / 2]];
            for (let i = 0; i < grooves; i++) {
                const y0 = -w / 2 + 0.01 + i * gw;
                pts.push([r, y0], [r - 0.028, y0 + gw * 0.38], [r - 0.028, y0 + gw * 0.62], [r, y0 + gw]);
            }
            pts.push([r, w / 2], [0.03, w / 2]);
            S.lathe(rot, m, pts, [0, 0, 0], 'y', 56);
            S.cyl(rot, m, r * 0.9, w * 0.25, [0, 0, 0], 'y', 48);
            S.cyl(rot, MAT.metal(0x5b6470, 0.4), r * 0.3, w * 1.25, [0, 0, 0], 'y', 32);
            if (r > 0.1) for (let i = 0; i < 5; i++) {
                const a = i / 5 * PI * 2;
                [-1, 1].forEach(s => S.cyl(rot, MAT.rubber(0x0b1220), r * 0.14, 0.004, [Math.cos(a) * r * 0.6, s * w * 0.13, Math.sin(a) * r * 0.6], 'y', 16));
            }
            return { rot, w, gw };
        }
        // 兩圓外公切閉合迴圈（2D），回傳點列
        function loop2D(c1, r1, c2, r2, nArc = 36) {
            const dx = c2.x - c1.x, dy = c2.y - c1.y, d = Math.hypot(dx, dy);
            const phi = Math.atan2(dy, dx), al = Math.acos(Math.max(-1, Math.min(1, (r1 - r2) / d)));
            const out = [];
            const arc = (c, r, a0, a1) => {
                const n = Math.max(6, Math.ceil(nArc * Math.abs(a1 - a0) / (PI * 2)));
                for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push(new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r)); }
            };
            const line = (p, q) => { for (let i = 1; i < 6; i++) out.push(p.clone().lerp(q, i / 6)); };
            const P = (c, r, a) => new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
            arc(c1, r1, phi + al, phi - al + PI * 2);
            line(P(c1, r1, phi - al), P(c2, r2, phi - al));
            arc(c2, r2, phi - al, phi + al);
            line(P(c2, r2, phi + al), P(c1, r1, phi + al));
            return out;
        }
        // 皮帶傳動：c1/c2 為 2D 中心，map(u, v, off) → 3D；guardZ 有值時加沖孔護罩（z 軸傳動）
        function beltDrive(root, c1, r1, c2, r2, axis, map, guardZ) {
            const s1 = sheave(root, map(c1.x, c1.y, 0).toArray(), r1, axis, 1);
            sheave(root, map(c2.x, c2.y, 0).toArray(), r2, axis, r1 / r2);
            const belt = MAT.rubber(0x111827, { roughness: 0.7 });
            for (let i = 0; i < 2; i++) {
                const off = -s1.w / 2 + 0.01 + (i + 0.5) * s1.gw;
                const pts = loop2D(c1, r1 - 0.014, c2, r2 - 0.014).map(p => map(p.x, p.y, off));
                S.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 200, 0.012, 6, true), belt, root);
            }
            if (guardZ !== undefined) {
                const hull = loop2D(c1, r1 + 0.07, c2, r2 + 0.07);
                const pf = Studio3D.tex('perf').clone();
                pf.needsUpdate = true;
                pf.repeat.set(7, 7);
                const gm = S.clip(MAT.paint(C.guard, { alphaMap: pf, alphaTest: 0.5, clearcoat: 0.3 }));
                S.mesh(new THREE.ExtrudeGeometry(new THREE.Shape(hull), { depth: 0.17, bevelEnabled: false, curveSegments: 4 }), gm, root, [0, 0, guardZ - 0.085]);
                const rim = S.clip(MAT.paint(C.guard));
                [-0.085, 0.085].forEach(dz => S.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hull.map(p => V3(p.x, p.y, guardZ + dz)), true), 160, 0.008, 5, true), rim, root));
            }
        }

        // ---------- 離心葉輪：本地 Y 為軸，進風側 +Y ----------
        function wheel(rot, kind, R, w) {
            const fc = kind === 'fc', af = kind === 'af';
            const m = MAT.paint(fc ? 0x5d6d80 : af ? 0x2f6fb5 : 0x41556e, { side: THREE.DoubleSide, metalness: 0.35 });
            if (fc) {
                S.cyl(rot, m, R, 0.012, [0, 0, 0], 'y', 64);
                [1, -1].forEach(s => S.mesh(new THREE.TorusGeometry(R * 0.965, 0.014, 8, 72), m, rot, [0, s * w / 2, 0], [PI / 2, 0, 0]));
                const geo = S.bladeGeo(R * 0.8, R * 0.985, 0, 0.55, 0.011, w, false, 6);
                for (let i = 0; i < 44; i++) S.mesh(geo, m, rot, [0, 0, 0], [0, i / 44 * PI * 2, 0]);
            } else {
                const eye = R * 0.72;
                S.cyl(rot, m, R, 0.014, [0, -w / 2, 0], 'y', 72);
                S.lathe(rot, m, [[eye * 0.98, w / 2 + w * 0.34], [eye * 1.02, w / 2 + w * 0.2], [eye * 1.16, w / 2 + w * 0.07], [R * 0.82, w / 2 + w * 0.01], [R, w / 2]], [0, 0, 0], 'y', 72);
                const n = af ? 10 : kind === 'plug' ? 10 : 12;
                const geo = af ? S.bladeGeo(eye * 0.78, R * 0.985, 0, -0.5, R * 0.05, w, true, 22) : S.bladeGeo(eye * 0.78, R * 0.985, 0, -0.55, 0.013, w, false, 16);
                for (let i = 0; i < n; i++) S.mesh(geo, m, rot, [0, 0, 0], [0, i / n * PI * 2, 0]);
            }
            const hm = MAT.metal(0x9aa3ad, 0.3);
            S.cyl(rot, hm, R * 0.13, w * 0.95, [0, 0, 0], 'y', 32);
            S.lathe(rot, hm, [[R * 0.13, -w / 2 + 0.01], [R * 0.3, -w / 2 + 0.01], [R * 0.3, -w / 2 + 0.03], [R * 0.13, -w / 2 + 0.06]], [0, 0, 0], 'y', 40);
        }

        // ---------- 軸流葉片（參數曲面）：本地 Y 為軸，弦於 (切向, 軸向) 平面 ----------
        function axialBlade(rh, rt, c0, phiR, phiT, camber, ni = 12, nj = 9) {
            const pos = [], idx = [], W = ni + 1;
            const grid = (sg) => {
                const base = pos.length / 3;
                for (let j = 0; j <= nj; j++) {
                    const f = j / nj, r = rh + (rt - rh) * f, c = c0 * (1.05 - 0.3 * f), ph = phiR + (phiT - phiR) * f;
                    const d = [Math.cos(ph), -Math.sin(ph)], n = [Math.sin(ph), Math.cos(ph)];
                    for (let i = 0; i <= ni; i++) {
                        const s = i / ni - 0.5, q = Math.max(0, 1 - 4 * s * s);
                        const h = camber * c * q, t = 0.05 * c * Math.pow(q, 0.6) * sg + 0.002 * sg;
                        const a = s * c * d[0] + (h + t) * n[0], y = s * c * d[1] + (h + t) * n[1];
                        const th = a / r;
                        pos.push(r * Math.cos(th), y, r * Math.sin(th));
                    }
                }
                return base;
            };
            const b0 = grid(1), b1 = grid(-1);
            for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
                const a = j * W + i;
                idx.push(b0 + a, b0 + a + W, b0 + a + 1, b0 + a + W, b0 + a + W + 1, b0 + a + 1);
                idx.push(b1 + a, b1 + a + 1, b1 + a + W, b1 + a + W, b1 + a + 1, b1 + a + W + 1);
            }
            for (let i = 0; i < ni; i++) {
                const u = b0 + nj * W + i, l = b1 + nj * W + i;
                idx.push(u, l, u + 1, l, l + 1, u + 1);
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            return geo;
        }

        // ---------- 蝸殼離心風機（軸沿 z，進風 +z） ----------
        function centrifugal(root, o, kind) {
            const fc = kind === 'fc', belt = o.drive !== 'direct';
            const R = 0.5, R0 = 0.6, W = fc ? 0.85 : 0.52, w = fc ? W * 0.86 : W * 0.6;
            const cc = R0 * 0.115, outLen = 0.75, rEnd = R0 + cc * PI * 2;
            const zS = fc ? -W / 2 - 0.42 : -W / 2 - 0.8;
            const zEnd = belt ? zS - 0.14 : -W / 2 - (fc ? 1.2 : 1.0);
            const top = fanBase(root, -1.05, belt ? 1.2 : 0.95, zEnd, W / 2 + 0.2);
            const yC = top + R0 + cc * PI + 0.08;
            const g = S.frame(root, [0, yC, 0], 'y');
            const hm = S.clip(MAT.paint(C.housing));
            const fm = S.clip(MAT.paint(0x5d6b79));
            const steel = MAT.metal(0xd6dbe1, 0.22);
            // 蝸殼（側板 + 包板）
            const outline = [];
            for (let i = 0; i <= 96; i++) {
                const a = i / 96 * PI * 2, r = R0 + cc * a;
                outline.push(new THREE.Vector2(r * Math.sin(a), r * Math.cos(a)));
            }
            const sh = new THREE.Shape(outline.slice());
            sh.lineTo(outLen, rEnd); sh.lineTo(outLen, R0); sh.lineTo(0, R0);
            const hole = new THREE.Path();
            hole.absarc(0, 0, R * 0.74, 0, PI * 2, true);
            sh.holes.push(hole);
            const sg = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false, curveSegments: 48 });
            sg.translate(0, 0, -W / 2);
            S.mesh(sg, hm, g);
            if (!fc) S.mesh(new THREE.CircleGeometry(R * 0.75, 48), hm, g, [0, 0, -W / 2 - 0.002], [0, PI, 0]);
            // 捲邊
            const seam = outline.map(p => V3(p.x, p.y, 0)).concat([V3(outLen, rEnd, 0)]);
            [W / 2, -W / 2].forEach(z => S.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam.map(p => V3(p.x, p.y, z))), 200, 0.013, 6), fm, g));
            // 出口法蘭框 + 帆布軟接
            const oc = (R0 + rEnd) / 2, oh = rEnd - R0;
            const frameAt = (x) => {
                S.mesh(Box(0.045, 0.045, W + 0.12), fm, g, [x, rEnd + 0.03, 0]);
                S.mesh(Box(0.045, 0.045, W + 0.12), fm, g, [x, R0 - 0.03, 0]);
                [-1, 1].forEach(s => S.mesh(Box(0.045, oh + 0.105, 0.045), fm, g, [x, oc, s * (W / 2 + 0.035)]));
            };
            frameAt(outLen);
            frameAt(outLen + 0.18);
            const cv = S.clip(MAT.rubber(0x3a4350, { roughness: 0.92 }));
            S.mesh(Box(0.14, 0.012, W + 0.07), cv, g, [outLen + 0.09, rEnd + 0.035, 0]);
            S.mesh(Box(0.14, 0.012, W + 0.07), cv, g, [outLen + 0.09, R0 - 0.035, 0]);
            [-1, 1].forEach(s => S.mesh(Box(0.14, oh + 0.07, 0.012), cv, g, [outLen + 0.09, oc, s * (W / 2 + 0.035)]));
            // 進風喇叭口
            const ri = R * 0.72, galv = S.clip(MAT.galv());
            const bell = (s) => S.lathe(g, galv, [[ri * 0.96, s * (W / 2 - 0.07)], [ri, s * W / 2], [ri * 1.1, s * (W / 2 + 0.045)], [ri * 1.3, s * (W / 2 + 0.075)], [ri * 1.42, s * (W / 2 + 0.078)]], [0, 0, 0], 'z', 64);
            bell(1);
            if (fc) bell(-1);
            // 檢修門、排水、銘牌
            S.mesh(Box(0.26, 0.18, 0.012), fm, g, [-0.52, -0.36, W / 2 + 0.006]);
            [-1, 1].forEach(s => S.mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 16, PI), S.clip(MAT.metal(0xb8bec6, 0.3)), g, [-0.52 + s * 0.07, -0.36, W / 2 + 0.013]));
            S.cyl(g, fm, 0.025, 0.06, [-0.1, -(R0 + cc * PI) - 0.02, 0.1], 'y', 12);
            S.plate(g, [0.36, -0.55, W / 2 + 0.003], [0, 0, 0], 0.16, 0.1);
            // 蝸殼支腳
            [[-0.5, -0.66], [0.5, -0.55]].forEach(([x, yTop]) => {
                const h = yC + yTop - top;
                S.mesh(Box(0.07, h, W + 0.12), MAT.paint(C.frame, { clearcoat: 0.3 }), root, [x, top + h / 2, 0]);
            });
            // 葉輪
            const rot = S.rotor(g, [0, 0, fc ? 0 : 0.02], 'z', -1);
            wheel(rot, kind, R, w);
            // 軸、軸承、傳動
            const zShaftF = fc ? W / 2 + 0.32 : 0.1;
            if (belt) {
                const zA = zEnd + 0.08;
                S.cyl(g, steel, 0.04, zShaftF - zA, [0, 0, (zShaftF + zA) / 2], 'z', 16);
                const st = MAT.paint(C.frame, { clearcoat: 0.3 });
                if (fc) {
                    [1, -1].forEach(s => {
                        const z = s * (W / 2 + 0.2);
                        S.mesh(Box(ri * 2.9, 0.05, 0.08), st, g, [0, -0.115, z]);
                        [-1, 1].forEach(t => S.mesh(Box(0.05, 0.06, Math.abs(z) - W / 2 + 0.05), st, g, [t * ri * 1.4, -0.115, s * (W / 2 + 0.1)]));
                        pillow(g, 0, 0, z);
                    });
                } else {
                    const zB1 = -W / 2 - 0.2, zB2 = -W / 2 - 0.55;
                    const yb = pillow(g, 0, 0, zB1);
                    pillow(g, 0, 0, zB2);
                    const h = yC + yb - top;
                    S.mesh(Box(0.36, h, zB1 - zB2 + 0.22), st, root, [0, top + h / 2, (zB1 + zB2) / 2]);
                }
                // 馬達（滑軌座）+ 皮帶
                const rM = 0.2, lM = 0.52, xM = 0.86;
                const yM = top + 0.06 + rM * 1.16;
                const zDE = zS + 0.11;
                S.motor(root, V3(xM, yM, zDE), V3(0, 0, 1), rM, lM, { feet: true, color: C.motor });
                [-1, 1].forEach(s => S.mesh(Box(0.5, 0.04, 0.05), st, root, [xM, top + 0.02, zDE + lM * 0.5 + s * lM * 0.3]));
                S.cyl(root, MAT.metal(0xb8bec6, 0.3), 0.012, 0.56, [xM, top + 0.05, zDE + lM * 0.5], 'x', 8);
                beltDrive(root, new THREE.Vector2(0, yC), 0.23, new THREE.Vector2(xM, yM), 0.11, 'z', (u, v, off) => V3(u, v, zS + off), zS);
            } else {
                const zDE = -W / 2 - (fc ? 0.3 : 0.1);
                S.cyl(g, steel, 0.04, zShaftF - zDE + 0.05, [0, 0, (zShaftF + zDE) / 2], 'z', 16);
                const mo = S.motor(root, V3(0, yC, zDE), V3(0, 0, -1), 0.27, 0.75, { feet: true, color: C.motor });
                const h = yC + mo.footY - top;
                S.mesh(Box(0.62, h, 0.66), MAT.paint(C.frame, { clearcoat: 0.3 }), root, [0, top + h / 2, zDE - 0.4]);
            }
            // 流線
            const paths = [], sides = fc ? [1, -1] : [1];
            const P = (r, a, z) => V3(r * Math.sin(a), r * Math.cos(a), z);
            for (let k = 0; k < 18; k++) {
                const s = sides[k % sides.length];
                const ak = 0.15 + (PI * 2 - 0.8) * ((k * 0.618) % 1), zj = rnd(-0.35, 0.35) * w;
                const jr = rnd(0.04, ri * 0.75), ps = rnd(0, PI * 2);
                const pts = [V3(Math.cos(ps) * jr, Math.sin(ps) * jr, s * (W / 2 + 1.1)), V3(Math.cos(ps) * jr * 0.85, Math.sin(ps) * jr * 0.85, s * (W / 2 + 0.2)),
                    P(ri * 0.55, ak - 0.9, s * w * 0.3), P(R * 0.8, ak - 0.35, zj * 0.5), P(R * 1.05, ak, zj)];
                for (let a = ak + 0.3; a < PI * 2; a += 0.3) pts.push(P((R * 1.06 + R0 + cc * a) / 2, a, zj));
                const ym = oc + rnd(-0.3, 0.3) * oh;
                pts.push(V3(0.25, ym, zj), V3(outLen + 1.1, ym, zj));
                paths.push(pts);
            }
            S.flow(g, paths, C.flow, 24, 0.055);
            return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
        }

        const BUILD = {
            fc: (root, o) => centrifugal(root, o, 'fc'),
            bc: (root, o) => centrifugal(root, o, 'bc'),
            af: (root, o) => centrifugal(root, o, 'af'),

            plug(root, o) {
                const R = 0.55, w = 0.34, H = 0.95, zP = 0.5, zw = 0.06, zBack = -1.05;
                const top = fanBase(root, -1.02, 1.02, zBack - 0.06, zP + 0.12);
                const yC = top + H + 0.02;
                const galv = S.clip(MAT.galv());
                const fr = MAT.paint(C.frame, { clearcoat: 0.3 });
                const steel = MAT.metal(0xd6dbe1, 0.22);
                // 進風隔板 + 喇叭口
                const ri = R * 0.7;
                const sh = new THREE.Shape();
                sh.moveTo(-H, -H); sh.lineTo(H, -H); sh.lineTo(H, H); sh.lineTo(-H, H); sh.lineTo(-H, -H);
                const hole = new THREE.Path(); hole.absarc(0, 0, ri * 1.02, 0, PI * 2, true); sh.holes.push(hole);
                S.mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false, curveSegments: 56 }), galv, root, [0, yC, zP]);
                S.lathe(root, galv, [[ri * 1.34, zP + 0.02], [ri * 1.13, zP], [ri * 1.02, zP - 0.045], [ri * 0.98, zP - 0.13], [ri * 0.97, zP - 0.2]], [0, yC, 0], 'z', 64);
                // 方管框架
                const t = 0.06;
                [[-H, -H], [H, -H], [-H, H], [H, H]].forEach(([x, y]) => S.mesh(Box(t, t, zP - zBack), fr, root, [x, yC + y, (zP + zBack) / 2]));
                [-H, H].forEach(y => S.mesh(Box(2 * H + t, t, t), fr, root, [0, yC + y, zBack]));
                [-H, H].forEach(x => S.mesh(Box(t, 2 * H, t), fr, root, [x, yC, zBack]));
                [-H, H].forEach(y => S.mesh(Box(2 * H + t, t, t), fr, root, [0, yC + y, zP - 0.03]));
                // 葉輪
                const rot = S.rotor(root, [0, yC, zw], 'z', -1);
                wheel(rot, 'plug', R, w);
                const zM = zw - w / 2;
                if (o.drive === 'ec') {
                    const can = MAT.paint(0x1f2937, { metalness: 0.5 });
                    S.cyl(rot, can, 0.2, 0.2, [0, -w / 2 - 0.1, 0], 'y', 48);
                    for (let i = 0; i < 24; i++) {
                        const a = i / 24 * PI * 2;
                        S.mesh(Box(0.012, 0.18, 0.03), can, rot, [Math.cos(a) * 0.205, -w / 2 - 0.1, Math.sin(a) * 0.205], [0, -a, 0]);
                    }
                    [PI / 4, -PI / 4].forEach(r => S.mesh(Box(2 * H * Math.SQRT2, 0.06, 0.06), fr, root, [0, yC, zM - 0.27], [0, 0, r]));
                    S.cyl(root, MAT.metal(0x9aa3ad, 0.3), 0.06, 0.1, [0, yC, zM - 0.2], 'z', 24);
                    const eb = MAT.paint(0x111827, { clearcoat: 0.2 });
                    S.mesh(Box(0.3, 0.22, 0.1), eb, root, [0, yC + 0.17, zM - 0.36]);
                    for (let i = 0; i < 9; i++) S.mesh(Box(0.008, 0.2, 0.06), MAT.metal(0x9aa3ad, 0.4), root, [-0.13 + i * 0.0325, yC + 0.17, zM - 0.44]);
                    S.mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false }), root, [0.11, yC + 0.25, zM - 0.308]);
                    S.tube(root, MAT.rubber(0x111827), [[0.15, yC + 0.2, zM - 0.36], [0.55, yC + 0.4, zM - 0.4], [H, yC + 0.5, zM - 0.4]], 0.015, 24);
                } else if (o.drive === 'belt') {
                    const zS = zM - 0.6;
                    S.cyl(root, steel, 0.04, zM - zS + 0.1, [0, yC, (zM + zS) / 2], 'z', 16);
                    const zB1 = zM - 0.15, zB2 = zM - 0.42;
                    let yb = 0;
                    [zB1, zB2].forEach(z => { yb = pillow(root, 0, yC, z); });
                    S.mesh(Box(0.36, yb - top, zB1 - zB2 + 0.22), fr, root, [0, (yb + top) / 2, (zB1 + zB2) / 2]);
                    const rM = 0.18, lM = 0.48, xM = 0.58, yM = top + 0.06 + rM * 1.16, zDE = zS + 0.11;
                    S.motor(root, V3(xM, yM, zDE), V3(0, 0, 1), rM, lM, { feet: true, color: C.motor });
                    beltDrive(root, new THREE.Vector2(0, yC), 0.2, new THREE.Vector2(xM, yM), 0.1, 'z', (u, v, off) => V3(u, v, zS + off), zS);
                } else {
                    const zDE = zM - 0.1;
                    S.cyl(root, steel, 0.035, 0.16, [0, yC, zM - 0.05], 'z', 16);
                    const mo = S.motor(root, V3(0, yC, zDE), V3(0, 0, -1), 0.25, 0.62, { feet: true, color: C.motor });
                    const h = yC + mo.footY - top;
                    S.mesh(Box(0.6, h, 0.62), fr, root, [0, top + h / 2, zDE - 0.33]);
                }
                // 流線：軸向吸入 → 徑向 360° 吐出至靜壓箱
                const paths = [];
                for (let k = 0; k < 20; k++) {
                    const ps = rnd(0, PI * 2), jr = rnd(0.04, ri * 0.75), b = k / 20 * PI * 2 + rnd(0, 0.2);
                    const Q = (r, a, z) => V3(Math.cos(a) * r, yC + Math.sin(a) * r, z);
                    paths.push([Q(jr, ps, zP + 1.1), Q(jr * 0.85, ps, zP - 0.05), Q(ri * 0.5, b + 0.8, zw + w * 0.3), Q(R * 0.8, b + 0.3, zw), Q(R * 1.03, b, zw),
                        Q(1.3, b - 0.25, zw - 0.12), Q(1.9, b - 0.35, zw - 0.35)]);
                }
                S.flow(root, paths, C.flow, 22, 0.055);
                return { cut: { n: [0, 0, -1], at: [0, 0, zP - 0.25] } };
            },

            tubeaxial: (root, o) => axial(root, o, false),
            vaneaxial: (root, o) => axial(root, o, true)
        };

        // ---------- 軸流（軸沿 x，氣流 +x） ----------
        function axial(root, o, vane) {
            const R = 0.55, L = 1.3, hub = vane ? 0.5 : 0.4, rh = R * hub, belt = o.drive === 'belt';
            const pad = concretePad(root, L + 0.6, 1.35, 0.1);
            const yC = pad + R + 0.3;
            const galv = S.clip(MAT.galv());
            const bolt = S.clip(MAT.metal(0xa8b0ba, 0.35));
            S.cyl(root, galv, R + 0.012, L, [0, yC, 0], 'x', 72, undefined, true);
            [-1, 1].forEach(s => {
                const x = s * L / 2 - (s > 0 ? 0.035 : 0);
                S.lathe(root, galv, [[R + 0.012, 0], [R + 0.1, 0], [R + 0.1, 0.035], [R + 0.012, 0.035]], [x, yC, 0], 'x', 72);
                for (let i = 0; i < 16; i++) {
                    const a = (i + 0.5) / 16 * PI * 2;
                    S.cyl(root, bolt, 0.013, 0.07, [x + 0.017, yC + Math.cos(a) * (R + 0.065), Math.sin(a) * (R + 0.065)], 'x', 6);
                }
            });
            [-0.34, 0.34].forEach(x => S.mesh(new THREE.TorusGeometry(R + 0.014, 0.011, 6, 72), galv, root, [x, yC, 0], [0, PI / 2, 0]));
            // 鞍座
            const fr = MAT.paint(C.frame, { clearcoat: 0.3 });
            [-0.4, 0.4].forEach(x => {
                const h = yC - R * 0.72 - pad;
                S.mesh(Box(0.1, h, 0.84), fr, root, [x, pad + h / 2, 0]);
                S.mesh(new THREE.TorusGeometry(R + 0.03, 0.025, 8, 48, PI), fr, root, [x, yC, 0], [0, PI / 2, PI]);
                S.mesh(Box(0.22, 0.03, 1.0), fr, root, [x, pad + 0.015, 0]);
            });
            // 轉子：輪轂 + 整流錐 + 扭曲葉片
            const xr = -0.22;
            const rot = S.rotor(root, [xr, yC, 0], 'x', -1);
            const hm = MAT.metal(0xaab2bc, 0.3);
            S.cyl(rot, hm, rh, 0.26, [0, 0, 0], 'y', 48);
            S.lathe(rot, hm, [[0.002, -0.5], [rh * 0.35, -0.47], [rh * 0.7, -0.38], [rh * 0.92, -0.25], [rh, -0.13]], [0, 0, 0], 'y', 48);
            const bm = MAT.paint(0x2f6fb5, { side: THREE.DoubleSide, metalness: 0.35 });
            const nb = vane ? 10 : 8;
            const bg = axialBlade(rh - 0.005, R - 0.014, vane ? 0.17 : 0.2, 0.85, 0.42, 0.05);
            for (let i = 0; i < nb; i++) S.mesh(bg, bm, rot, [0, 0, 0], [0, i / nb * PI * 2, 0]);
            // 下游：馬達（直結）或軸承筒（皮帶）+ 尾錐
            const body = MAT.paint(belt ? 0x4b5563 : C.motor);
            const x0 = xr + 0.15, rb = rh * 0.86;
            S.cyl(root, body, rb, 0.5, [x0 + 0.25, yC, 0], 'x', 48);
            const bf = S.frame(root, [x0 + 0.25, yC, 0], 'x');
            for (let i = 0; i < 18; i++) {
                const a = i / 18 * PI * 2;
                S.mesh(Box(0.012, 0.44, 0.03), body, bf, [Math.cos(a) * rb * 1.04, 0, Math.sin(a) * rb * 1.04], [0, -a, 0]);
            }
            S.lathe(root, body, [[rb, 0], [rb * 0.8, 0.16], [rb * 0.4, 0.31], [0.002, 0.36]], [x0 + 0.5, yC, 0], 'x', 40);
            if (vane) {
                const vg = axialBlade(rb, R - 0.012, 0.26, 1.32, 1.42, 0.09, 10, 6);
                const vf = S.frame(root, [x0 + 0.27, yC, 0], 'x');
                const vm = MAT.galv();
                for (let i = 0; i < 11; i++) S.mesh(vg, vm, vf, [0, 0, 0], [0, i / 11 * PI * 2, 0]);
            } else {
                const sm = MAT.galv();
                for (let i = 0; i < 4; i++) {
                    const a = (i + 0.5) / 4 * PI * 2, rm = (R + rb) / 2;
                    S.mesh(Box(R - rb, 0.1, 0.016), sm, bf, [Math.cos(a) * rm, 0, Math.sin(a) * rm], [0, -a, 0]);
                }
            }
            if (belt) {
                const xS = x0 + 0.08, rF = 0.1, rMs = 0.07, rM = 0.16, lM = 0.42;
                const plateY = yC + R + 0.12;
                S.mesh(Box(0.62, 0.03, 0.42), fr, root, [xS + 0.3, plateY - 0.015, 0]);
                [-1, 1].forEach(s => S.mesh(Box(0.05, 0.13, 0.05), fr, root, [xS + 0.3 + s * 0.25, yC + R + 0.04, 0]));
                const yM = plateY + rM * 1.16;
                S.motor(root, V3(xS + 0.11, yM, 0), V3(1, 0, 0), rM, lM, { feet: true, color: C.motor });
                beltDrive(root, new THREE.Vector2(yC, 0), rF, new THREE.Vector2(yM, 0), rMs, 'x', (u, v, off) => V3(xS + off, u, v));
                const ft = S.clip(MAT.galv());
                const fy0 = yC + rb * 0.9, fy1 = yM + 0.1;
                S.mesh(Box(0.14, fy1 - fy0, 0.27), ft, root, [xS, (fy0 + fy1) / 2, 0]);
            } else {
                const tb = MAT.paint(C.motor);
                S.mesh(Box(0.2, 0.13, 0.16), tb, root, [x0 + 0.25, yC + R + 0.08, 0]);
                S.mesh(Box(0.22, 0.02, 0.18), tb, root, [x0 + 0.25, yC + R + 0.155, 0]);
                S.tube(root, MAT.metal(0x9ca3af, 0.35), [[x0 + 0.36, yC + R + 0.06, 0], [x0 + 0.6, yC + R + 0.06, 0.05], [L / 2 + 0.2, yC + R + 0.12, 0.1]], 0.018, 24);
            }
            // 流線：管道軸向，轉子後產生旋流（導葉整流）
            const paths = [];
            for (let k = 0; k < 18; k++) {
                const r = rh + (R - rh) * rnd(0.15, 0.85), a0 = rnd(0, PI * 2);
                const pts = [];
                for (let x = -L / 2 - 1.0; x <= L / 2 + 1.0001; x += 0.12) {
                    const xa = x - xr;
                    const a = xa <= 0 ? a0 : a0 - (vane ? Math.min(xa, 0.45) * 1.5 : xa * 1.2);
                    pts.push(V3(x, yC + r * Math.cos(a), r * Math.sin(a)));
                }
                paths.push(pts);
            }
            S.flow(root, paths, C.flow, 24, 0.05);
            return { cut: { n: [0, 0, -1], at: [0, 0, 0] } };
        }

        return {
            setModel(type, opts = {}) {
                const k = `${type}|${opts.drive}`;
                if (k === key3d) return;
                key3d = k;
                S.build(root => (BUILD[type] || BUILD.bc)(root, opts));
            },
            setSpeed(rpm) { S.spin = Math.min(rpm || 0, 1800) / 1750 * PI * 2 * 0.9; },
            setCutaway(b) { S.setCut(b); },
            setAutoRotate(b) { S.controls.autoRotate = b; },
            resetView() { S.fit(); }
        };
    }
    return { create };
})();
