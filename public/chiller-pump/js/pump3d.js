/* =========================================================================
 * Pump3D — Three.js r128 程序化水泵模型
 * 類型：end_suction / split_case / inline / multistage / vertical_turbine
 * 葉輪依轉速旋轉；剖視模式讓殼體半透明可看到葉輪
 * ========================================================================= */
const Pump3D = (() => {
    const PI = Math.PI;

    function create(container) {
        if (typeof THREE === 'undefined') {
            container.innerHTML = '<div class="v3d-fallback">Three.js 無法載入</div>';
            return null;
        }
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputEncoding = THREE.sRGBEncoding;
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
        camera.position.set(4, 3, 5);
        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.8;
        controls.minDistance = 1.5;
        controls.maxDistance = 20;

        scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.85));
        const key = new THREE.DirectionalLight(0xffffff, 0.9);
        key.position.set(4, 8, 5);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xa5b4fc, 0.45);
        rim.position.set(-5, 3, -4);
        scene.add(rim);

        // 地面陰影 (徑向漸層貼圖)
        const shadowTex = (() => {
            const c = document.createElement('canvas');
            c.width = c.height = 128;
            const g = c.getContext('2d');
            const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
            grd.addColorStop(0, 'rgba(30,41,59,0.35)');
            grd.addColorStop(1, 'rgba(30,41,59,0)');
            g.fillStyle = grd;
            g.fillRect(0, 0, 128, 128);
            return new THREE.CanvasTexture(c);
        })();

        let model = null, rotors = [], casingMats = [], arrows = [], key3d = '';
        let spinRate = 0, cutaway = false;
        const clock = new THREE.Clock();

        // ---------- 材質與幾何工具 ----------
        const M = {
            std: (color, metal = 0.35, rough = 0.45) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough }),
        };
        function mesh(geo, mat, parent, pos, rot) {
            const m = new THREE.Mesh(geo, mat);
            if (pos) m.position.set(pos[0], pos[1], pos[2]);
            if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
            parent.add(m);
            return m;
        }
        // 沿軸向圓柱：axis 'x' | 'y' | 'z'
        function cyl(parent, mat, r, len, pos, axis = 'y', seg = 40, rb) {
            const g = new THREE.CylinderGeometry(r, rb === undefined ? r : rb, len, seg);
            const rot = axis === 'x' ? [0, 0, PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0];
            return mesh(g, mat, parent, pos, rot);
        }
        function flange(parent, mat, r, pos, axis) {
            cyl(parent, mat, r * 1.55, r * 0.28, pos, axis, 40);
            // 螺栓
            const n = 8, br = r * 1.3;
            const bm = M.std(0x94a3b8, 0.8, 0.3);
            for (let i = 0; i < n; i++) {
                const a = i / n * PI * 2;
                const off = [0, 0, 0];
                if (axis === 'x') { off[1] = Math.cos(a) * br; off[2] = Math.sin(a) * br; }
                else if (axis === 'z') { off[0] = Math.cos(a) * br; off[1] = Math.sin(a) * br; }
                else { off[0] = Math.cos(a) * br; off[2] = Math.sin(a) * br; }
                cyl(parent, bm, r * 0.08, r * 0.36, [pos[0] + off[0], pos[1] + off[1], pos[2] + off[2]], axis, 8);
            }
        }
        // 葉輪：於本地 XZ 平面，繞本地 Y 旋轉
        function impeller(parent, r, pos, axis, opts = {}) {
            const pivot = new THREE.Group();
            pivot.position.set(pos[0], pos[1], pos[2]);
            if (axis === 'x') pivot.rotation.z = PI / 2;
            if (axis === 'z') pivot.rotation.x = PI / 2;
            parent.add(pivot);
            const rotor = new THREE.Group();
            pivot.add(rotor);
            const bronze = M.std(opts.color || 0xd4a24c, 0.75, 0.28);
            const w = r * 0.32;
            cyl(rotor, bronze, r, r * 0.05, [0, -w / 2, 0], 'y', 48);                  // 後蓋板
            if (opts.double) cyl(rotor, bronze, r, r * 0.05, [0, w / 2, 0], 'y', 48);
            else {
                const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.42, r, 48), bronze);
                ring.material.side = THREE.DoubleSide;
                ring.rotation.x = -PI / 2;
                ring.position.y = w / 2;
                ring.material = bronze.clone();
                ring.material.side = THREE.DoubleSide;
                rotor.add(ring);
            }
            cyl(rotor, M.std(0x64748b, 0.8, 0.3), r * 0.22, w * 1.6, [0, 0, 0], 'y', 24); // 輪轂
            const nb = opts.blades || 6;
            for (let i = 0; i < nb; i++) {
                // 後彎葉片：由兩段組成
                const a = i / nb * PI * 2;
                for (let k = 0; k < 2; k++) {
                    const rr = r * (0.42 + k * 0.3);
                    const len = r * 0.36;
                    const b = mesh(new THREE.BoxGeometry(len, w * 0.95, r * 0.05), bronze, rotor);
                    const aa = a - k * 0.35;
                    b.position.set(Math.cos(aa) * rr, 0, Math.sin(aa) * rr);
                    b.rotation.y = -aa - PI / 2 + 0.55 + k * 0.35;
                }
            }
            rotors.push(rotor);
            return rotor;
        }
        function motor(parent, pos, axis, r, len, color) {
            // 以垂直 (Y) 建模，水平時旋轉
            const g = new THREE.Group();
            g.position.set(pos[0], pos[1], pos[2]);
            if (axis === 'x') g.rotation.z = -PI / 2;
            parent.add(g);
            const body = M.std(color, 0.4, 0.5);
            cyl(g, body, r, len, [0, 0, 0], 'y', 48);
            const finM = M.std(color, 0.4, 0.55);
            for (let i = 0; i < 20; i++) {
                const a = i / 20 * PI * 2;
                const f = mesh(new THREE.BoxGeometry(r * 0.12, len * 0.92, r * 0.035), finM, g);
                f.position.set(Math.cos(a) * r * 1.03, 0, Math.sin(a) * r * 1.03);
                f.rotation.y = -a;
            }
            // 風扇罩 (遠端)
            const cover = M.std(0x1e293b, 0.3, 0.6);
            cyl(g, cover, r * 0.96, len * 0.22, [0, len / 2 + len * 0.11, 0], 'y', 48);
            cyl(g, M.std(0x0f172a, 0.2, 0.8), r * 0.7, 0.02, [0, len / 2 + len * 0.225, 0], 'y', 32);
            // 端蓋 (驅動端)
            cyl(g, body, r * 0.92, len * 0.08, [0, -len / 2 - len * 0.04, 0], 'y', 48);
            // 接線盒
            mesh(new THREE.BoxGeometry(r * 0.6, len * 0.3, r * 0.5), M.std(0x334155, 0.3, 0.6), g, [r * 1.1, 0.05 * len, 0]);
            // 銘牌色帶
            cyl(g, M.std(0xffffff, 0.1, 0.4), r * 1.005, len * 0.05, [0, -len * 0.2, 0], 'y', 48);
            return g;
        }
        function coupling(parent, pos, axis, r) {
            const pivot = new THREE.Group();
            pivot.position.set(pos[0], pos[1], pos[2]);
            if (axis === 'x') pivot.rotation.z = PI / 2;
            parent.add(pivot);
            const rotor = new THREE.Group();
            pivot.add(rotor);
            const m = M.std(0x475569, 0.85, 0.25);
            cyl(rotor, m, r, r * 0.6, [0, -r * 0.35, 0], 'y', 24);
            cyl(rotor, m, r, r * 0.6, [0, r * 0.35, 0], 'y', 24);
            mesh(new THREE.BoxGeometry(r * 0.25, r * 1.4, r * 0.25), M.std(0xf59f00, 0.2, 0.5), rotor, [r * 0.9, 0, 0]);
            rotors.push(rotor);
            // 聯軸器護罩
            const guard = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, r * 2.6, 24, 1, true, 0, PI),
                new THREE.MeshStandardMaterial({ color: 0xf59f00, metalness: 0.2, roughness: 0.5, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
            guard.rotation.y = PI / 2;
            pivot.add(guard);
        }
        function arrow(parent, pos, dir, color) {
            const g = new THREE.Group();
            g.position.set(pos[0], pos[1], pos[2]);
            const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, metalness: 0.1, roughness: 0.4 });
            const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 12), m);
            shaft.position.y = -0.17;
            g.add(shaft);
            const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 16), m);
            head.position.y = 0.1;
            g.add(head);
            g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
            g.userData = { base: g.position.clone(), dir: new THREE.Vector3(dir[0], dir[1], dir[2]).normalize() };
            parent.add(g);
            arrows.push(g);
        }
        function casingMat(color) {
            const m = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.42 });
            casingMats.push(m);
            return m;
        }

        // ---------- 各泵型 ----------
        const BUILD = {
            end_suction(root, c) {
                const hc = 0.75, base = M.std(0x1e293b, 0.4, 0.6);
                mesh(new THREE.BoxGeometry(3.3, 0.12, 1.0), base, root, [0.05, 0.06, 0]);
                const cm = casingMat(c.color);
                cyl(root, cm, 0.5, 0.38, [-1.0, hc, 0], 'x', 48);
                const vol = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.14, 20, 48), cm);
                vol.rotation.y = PI / 2; vol.position.set(-1.0, hc, 0); root.add(vol);
                cyl(root, cm, 0.2, 0.5, [-1.42, hc, 0], 'x');                        // 吸入口
                flange(root, cm, 0.2, [-1.68, hc, 0], 'x');
                cyl(root, cm, 0.17, 0.55, [-1.0, hc + 0.75, 0], 'y');                // 吐出口
                flange(root, cm, 0.17, [-1.0, hc + 1.04, 0], 'y');
                mesh(new THREE.BoxGeometry(0.35, hc - 0.3, 0.5), cm, root, [-1.0, 0.12 + (hc - 0.3) / 2, 0]);
                impeller(root, 0.4, [-1.0, hc, 0], 'x', { blades: 6 });
                const fr = M.std(c.color, 0.3, 0.5);
                cyl(root, fr, 0.17, 0.75, [-0.45, hc, 0], 'x');                       // 軸承架
                mesh(new THREE.BoxGeometry(0.3, hc - 0.2, 0.4), fr, root, [-0.35, 0.12 + (hc - 0.2) / 2, 0]);
                cyl(root, M.std(0x94a3b8, 0.9, 0.2), 0.05, 0.4, [-0.0, hc, 0], 'x');
                coupling(root, [0.15, hc, 0], 'x', 0.13);
                motor(root, [0.95, hc, 0], 'x', 0.38, 1.05, c.motor);
                mesh(new THREE.BoxGeometry(0.9, hc - 0.38, 0.6), base, root, [0.9, 0.12 + (hc - 0.38) / 2, 0]);
                arrow(root, [-2.15, hc, 0], [1, 0, 0], c.flow);
                arrow(root, [-1.0, hc + 1.5, 0], [0, 1, 0], c.flow);
            },
            split_case(root, c) {
                const hc = 0.8, base = M.std(0x1e293b, 0.4, 0.6);
                mesh(new THREE.BoxGeometry(3.6, 0.12, 1.5), base, root, [0, 0.06, 0]);
                const cm = casingMat(c.color);
                cyl(root, cm, 0.58, 0.95, [-0.9, hc, 0], 'x', 48);
                const vol = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.16, 20, 48), cm);
                vol.rotation.y = PI / 2; vol.position.set(-0.9, hc, 0); root.add(vol);
                mesh(new THREE.BoxGeometry(1.15, 0.06, 1.5), cm, root, [-0.9, hc, 0]);   // 中開法蘭面
                cyl(root, cm, 0.26, 0.55, [-0.9, hc - 0.2, -0.85], 'z');                 // 吸入 (側)
                flange(root, cm, 0.26, [-0.9, hc - 0.2, -1.14], 'z');
                cyl(root, cm, 0.22, 0.55, [-0.9, hc - 0.2, 0.85], 'z');                  // 吐出 (側)
                flange(root, cm, 0.22, [-0.9, hc - 0.2, 1.14], 'z');
                mesh(new THREE.BoxGeometry(1.0, hc - 0.45, 0.9), cm, root, [-0.9, 0.12 + (hc - 0.45) / 2, 0]);
                const brg = M.std(c.color, 0.3, 0.5);
                cyl(root, brg, 0.16, 0.3, [-1.62, hc, 0], 'x');
                cyl(root, brg, 0.16, 0.3, [-0.18, hc, 0], 'x');
                impeller(root, 0.42, [-0.9, hc, 0], 'x', { blades: 7, double: true });
                cyl(root, M.std(0x94a3b8, 0.9, 0.2), 0.05, 0.4, [0.1, hc, 0], 'x');
                coupling(root, [0.25, hc, 0], 'x', 0.14);
                motor(root, [1.1, hc, 0], 'x', 0.45, 1.2, c.motor);
                mesh(new THREE.BoxGeometry(1.0, hc - 0.45, 0.7), base, root, [1.1, 0.12 + (hc - 0.45) / 2, 0]);
                arrow(root, [-0.9, hc - 0.2, -1.6], [0, 0, 1], c.flow);
                arrow(root, [-0.9, hc - 0.2, 1.6], [0, 0, 1], c.flow);
            },
            inline(root, c) {
                const yc = 0.55;
                const cm = casingMat(c.color);
                cyl(root, M.std(0x1e293b, 0.4, 0.6), 0.42, 0.1, [0, 0.05, 0], 'y');
                cyl(root, cm, 0.2, 0.35, [0, 0.25, 0], 'y');
                cyl(root, cm, 0.45, 0.42, [0, yc, 0], 'y', 48);
                const vol = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.12, 20, 48), cm);
                vol.rotation.x = PI / 2; vol.position.set(0, yc, 0); root.add(vol);
                cyl(root, cm, 0.18, 0.55, [-0.72, yc - 0.05, 0], 'x');
                flange(root, cm, 0.18, [-1.0, yc - 0.05, 0], 'x');
                cyl(root, cm, 0.18, 0.55, [0.72, yc - 0.05, 0], 'x');
                flange(root, cm, 0.18, [1.0, yc - 0.05, 0], 'x');
                impeller(root, 0.36, [0, yc, 0], 'y', { blades: 6 });
                // 馬達支架 (燈籠架)
                const br = M.std(c.color, 0.3, 0.5);
                cyl(root, br, 0.32, 0.06, [0, yc + 0.26, 0], 'y');
                for (let i = 0; i < 4; i++) {
                    const a = i / 4 * PI * 2 + PI / 4;
                    cyl(root, br, 0.04, 0.32, [Math.cos(a) * 0.25, yc + 0.45, Math.sin(a) * 0.25], 'y', 10);
                }
                cyl(root, br, 0.34, 0.06, [0, yc + 0.63, 0], 'y');
                coupling(root, [0, yc + 0.45, 0], 'y', 0.09);
                motor(root, [0, yc + 1.18, 0], 'y', 0.36, 1.0, c.motor);
                arrow(root, [-1.45, yc - 0.05, 0], [1, 0, 0], c.flow);
                arrow(root, [1.45, yc - 0.05, 0], [1, 0, 0], c.flow);
            },
            multistage(root, c) {
                const z = Math.max(1, Math.min(c.stages, 10));
                const steel = casingMat(0xdde3ec);
                steel.metalness = 0.45; steel.roughness = 0.28;
                const cm = casingMat(c.color);
                mesh(new THREE.BoxGeometry(1.1, 0.1, 0.8), M.std(0x1e293b, 0.4, 0.6), root, [0, 0.05, 0]);
                mesh(new THREE.BoxGeometry(0.72, 0.36, 0.5), cm, root, [0, 0.28, 0]);
                cyl(root, cm, 0.13, 0.35, [-0.52, 0.3, 0], 'x'); flange(root, cm, 0.13, [-0.72, 0.3, 0], 'x');
                cyl(root, cm, 0.13, 0.35, [0.52, 0.3, 0], 'x'); flange(root, cm, 0.13, [0.72, 0.3, 0], 'x');
                const h = 0.22 * z + 0.2, y0 = 0.46;
                cyl(root, steel, 0.24, h, [0, y0 + h / 2, 0], 'y', 48);
                for (let i = 0; i < 4; i++) {
                    const a = i / 4 * PI * 2 + PI / 4;
                    cyl(root, M.std(0x94a3b8, 0.9, 0.25), 0.025, h + 0.1, [Math.cos(a) * 0.33, y0 + h / 2, Math.sin(a) * 0.33], 'y', 8);
                }
                for (let k = 0; k < z; k++) {
                    impeller(root, 0.19, [0, y0 + 0.2 + k * 0.22, 0], 'y', { blades: 7 });
                    cyl(root, M.std(0x94a3b8, 0.6, 0.4), 0.2, 0.015, [0, y0 + 0.31 + k * 0.22, 0], 'y', 32);
                }
                const top = y0 + h;
                cyl(root, cm, 0.36, 0.12, [0, top + 0.06, 0], 'y', 40);
                const br = M.std(c.color, 0.3, 0.5);
                for (let i = 0; i < 2; i++) {
                    mesh(new THREE.BoxGeometry(0.08, 0.32, 0.4), br, root, [i ? 0.24 : -0.24, top + 0.28, 0]);
                }
                coupling(root, [0, top + 0.28, 0], 'y', 0.08);
                motor(root, [0, top + 0.94, 0], 'y', 0.32, 0.95, c.motor);
                arrow(root, [-1.15, 0.3, 0], [1, 0, 0], c.flow);
                arrow(root, [1.15, 0.3, 0], [1, 0, 0], c.flow);
            },
            vertical_turbine(root, c) {
                const z = Math.max(1, Math.min(c.stages, 5));
                const concrete = M.std(0x94a3b8, 0.05, 0.9);
                mesh(new THREE.BoxGeometry(1.6, 0.1, 1.6), concrete, root, [0, -0.05, 0]);
                const water = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 3.2),
                    new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, roughness: 0.1, metalness: 0, depthWrite: false }));
                water.position.set(0, -1.9 - 0.4, 0); root.add(water);
                const surf = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2),
                    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
                surf.rotation.x = -PI / 2; surf.position.y = -1.0; root.add(surf);
                const cm = casingMat(c.color);
                cyl(root, cm, 0.4, 0.7, [0, 0.35, 0], 'y', 48, 0.48);                      // 吐出頭
                cyl(root, cm, 0.2, 0.6, [0.62, 0.42, 0], 'x'); flange(root, cm, 0.2, [0.92, 0.42, 0], 'x');
                cyl(root, cm, 0.42, 0.06, [0, 0.73, 0], 'y', 48);
                motor(root, [0, 1.33, 0], 'y', 0.46, 1.1, c.motor);
                const steel = casingMat(c.color);
                cyl(root, steel, 0.16, 2.0, [0, -1.0, 0], 'y', 32);                           // 揚水管
                const yb = -2.0;
                for (let k = 0; k < z; k++) {
                    const y = yb - 0.15 - k * 0.32;
                    cyl(root, cm, 0.28, 0.3, [0, y, 0], 'y', 40, 0.32);
                    impeller(root, 0.22, [0, y, 0], 'y', { blades: 5 });
                }
                const yBell = yb - 0.15 - z * 0.32 - 0.05;
                const bellPts = [];
                for (let i = 0; i <= 10; i++) { const t = i / 10; bellPts.push(new THREE.Vector2(0.3 + 0.22 * t * t, -t * 0.3)); }
                const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 40), cm);
                bell.position.y = yBell; root.add(bell);
                cm.side = THREE.DoubleSide;
                arrow(root, [0, yBell - 0.6, 0], [0, 1, 0], c.flow);
                arrow(root, [1.35, 0.42, 0], [1, 0, 0], c.flow);
            }
        };

        function disposeModel() {
            if (!model) return;
            model.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
            });
            scene.remove(model);
            model = null; rotors = []; casingMats = []; arrows = [];
        }

        function setModel(type, opts) {
            const k = `${type}|${opts.stages}|${opts.color}|${opts.motor}`;
            if (k === key3d) return;
            key3d = k;
            disposeModel();
            model = new THREE.Group();
            BUILD[type](model, opts);
            // 接地陰影
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
            sh.rotation.x = -PI / 2;
            sh.position.set((box.min.x + box.max.x) / 2, 0.002, (box.min.z + box.max.z) / 2);
            sh.scale.set(size.x * 1.4, size.z * 1.6, 1);
            if (type !== 'vertical_turbine') model.add(sh);
            scene.add(model);
            applyCutaway();
            fit(box);
        }
        function fit(box) {
            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            const r = size.length() / 2;
            const dist = r / Math.sin(camera.fov * PI / 360) * 0.95;
            const dir = new THREE.Vector3(1, 0.55, 1.15).normalize();
            camera.position.copy(center).addScaledVector(dir, dist);
            controls.target.copy(center);
            controls.update();
        }
        function applyCutaway() {
            casingMats.forEach(m => {
                m.transparent = cutaway;
                m.opacity = cutaway ? 0.16 : 1;
                m.depthWrite = !cutaway;
                m.needsUpdate = true;
            });
        }
        function resize() {
            const w = container.clientWidth, h = container.clientHeight;
            if (!w || !h) return;
            renderer.setSize(w, h, false);
            renderer.domElement.style.width = '100%';
            renderer.domElement.style.height = '100%';
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        }
        new ResizeObserver(resize).observe(container);
        resize();

        let t = 0;
        (function loop() {
            requestAnimationFrame(loop);
            const dt = Math.min(clock.getDelta(), 0.05);
            t += dt;
            rotors.forEach(r => { r.rotation.y += spinRate * dt; });
            arrows.forEach((a, i) => {
                const s = Math.sin(t * 3 + i) * 0.06;
                a.position.copy(a.userData.base).addScaledVector(a.userData.dir, s);
            });
            controls.update();
            renderer.render(scene, camera);
        })();

        return {
            setModel,
            // 視覺轉速：實際 rpm 會產生頻閃，等比例縮放
            setSpeed(rpm) { spinRate = rpm / 1750 * PI * 2 * 0.9; },
            setCutaway(b) { cutaway = b; applyCutaway(); },
            setAutoRotate(b) { controls.autoRotate = b; },
            resetView() { if (model) fit(new THREE.Box3().setFromObject(model)); }
        };
    }
    return { create };
})();
