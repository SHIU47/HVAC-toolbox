/* =========================================================================
 * Fan3D — Three.js r128 程序化風機模型（架構比照 chiller-pump/js/pump3d.js）
 * 類型：fc / bc / af（蝸殼離心）、plug、tubeaxial、vaneaxial
 * 傳動：belt（皮帶輪 + 皮帶）、direct（直結）、ec（EC 外轉子）
 * ========================================================================= */
const Fan3D = (() => {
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

        // ---------- 工具 ----------
        const std = (color, metal = 0.35, rough = 0.45) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, side: THREE.DoubleSide });
        const C = { housing: 0xaab4c0, wheel: 0x3f4f66, wheelAf: 0x2f6fb5, frame: 0x334155, motor: 0x1d4ed8, shaft: 0x94a3b8, belt: 0x111827, guard: 0xf59f00, flow: 0x0ea5e9, ec: 0x0f172a };
        function mesh(geo, mat, parent, pos, rot) {
            const m = new THREE.Mesh(geo, mat);
            if (pos) m.position.set(pos[0], pos[1], pos[2]);
            if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
            parent.add(m);
            return m;
        }
        function cyl(parent, mat, r, len, pos, axis = 'y', seg = 40, rb, open) {
            const g = new THREE.CylinderGeometry(r, rb === undefined ? r : rb, len, seg, 1, !!open);
            const rot = axis === 'x' ? [0, 0, PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0];
            return mesh(g, mat, parent, pos, rot);
        }
        function casingMat(color, metal = 0.55, rough = 0.38) {
            const m = std(color, metal, rough);
            casingMats.push(m);
            return m;
        }
        // 旋轉體：本地 Y 為軸；axis 指定世界軸向
        function rotorGroup(parent, pos, axis) {
            const pivot = new THREE.Group();
            pivot.position.set(pos[0], pos[1], pos[2]);
            if (axis === 'x') pivot.rotation.z = -PI / 2;
            if (axis === 'z') pivot.rotation.x = PI / 2;
            parent.add(pivot);
            const rotor = new THREE.Group();
            pivot.add(rotor);
            rotors.push(rotor);
            return rotor;
        }
        function motor(parent, pos, axis, r, len, color = C.motor) {
            const g = new THREE.Group();
            g.position.set(pos[0], pos[1], pos[2]);
            if (axis === 'x') g.rotation.z = -PI / 2;
            if (axis === 'z') g.rotation.x = PI / 2;
            parent.add(g);
            const body = std(color, 0.4, 0.5);
            cyl(g, body, r, len, [0, 0, 0], 'y', 40);
            for (let i = 0; i < 18; i++) {
                const a = i / 18 * PI * 2;
                const f = mesh(new THREE.BoxGeometry(r * 0.12, len * 0.9, r * 0.035), body, g);
                f.position.set(Math.cos(a) * r * 1.03, 0, Math.sin(a) * r * 1.03);
                f.rotation.y = -a;
            }
            cyl(g, std(0x1e293b, 0.3, 0.6), r * 0.96, len * 0.2, [0, len / 2 + len * 0.1, 0], 'y', 40);
            mesh(new THREE.BoxGeometry(r * 0.55, len * 0.28, r * 0.5), std(0x334155, 0.3, 0.6), g, [r * 1.1, 0, 0]);
            return g;
        }
        function arrow(parent, pos, dir, color = C.flow) {
            const g = new THREE.Group();
            g.position.set(pos[0], pos[1], pos[2]);
            const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, metalness: 0.1, roughness: 0.4 });
            const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 12), m);
            shaft.position.y = -0.17;
            g.add(shaft);
            const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 16), m);
            head.position.y = 0.1;
            g.add(head);
            const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
            g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
            g.userData = { base: g.position.clone(), dir: d };
            parent.add(g);
            arrows.push(g);
        }
        function rail(parent, x0, x1, z, y = 0.04) {
            mesh(new THREE.BoxGeometry(x1 - x0, 0.08, 0.1), std(C.frame, 0.5, 0.5), parent, [(x0 + x1) / 2, y, z]);
        }

        // ---------- 葉輪（本地 XZ 平面，Y 為軸，寬度 w 沿 Y） ----------
        function wheel(rotor, kind, R, w) {
            const mat = std(kind === 'af' ? C.wheelAf : C.wheel, 0.6, 0.35);
            cyl(rotor, mat, R, 0.02, [0, -w / 2, 0], 'y', 48);                                       // 背板
            const shroud = new THREE.Mesh(new THREE.RingGeometry(R * (kind === 'fc' ? 0.82 : 0.6), R, 48), mat);
            shroud.rotation.x = -PI / 2;
            shroud.position.y = w / 2;
            rotor.add(shroud);
            cyl(rotor, std(C.shaft, 0.8, 0.3), R * 0.12, w * 1.3, [0, 0, 0], 'y', 20);              // 輪轂
            if (kind === 'fc') {
                // 前傾：多片短葉片，靠近外緣
                const n = 40;
                for (let i = 0; i < n; i++) {
                    const a = i / n * PI * 2, rr = R * 0.91;
                    const b = mesh(new THREE.BoxGeometry(R * 0.17, w * 0.96, R * 0.018), mat, rotor);
                    b.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
                    b.rotation.y = -a - PI / 2 - 0.9;
                }
            } else if (kind === 'af') {
                // 翼型：擠出翼形斷面
                const sh = new THREE.Shape();
                const L = R * 0.58, tk = R * 0.07;
                sh.moveTo(0, 0);
                sh.bezierCurveTo(L * 0.15, tk, L * 0.6, tk * 0.8, L, 0);
                sh.bezierCurveTo(L * 0.6, -tk * 0.15, L * 0.15, -tk * 0.25, 0, 0);
                const geo = new THREE.ExtrudeGeometry(sh, { depth: w * 0.96, bevelEnabled: false });
                geo.translate(0, 0, -w * 0.48);
                const n = 10;
                for (let i = 0; i < n; i++) {
                    const a = i / n * PI * 2;
                    const b = mesh(geo, mat, rotor);
                    b.rotation.x = PI / 2;
                    const g = new THREE.Group();
                    g.add(b);
                    b.position.set(0, 0, 0);
                    g.position.set(Math.cos(a) * R * 0.38, 0, Math.sin(a) * R * 0.38);
                    g.rotation.y = -a + 0.65;
                    rotor.add(g);
                }
            } else {
                // 後傾 / plug：平直後傾葉片
                const n = kind === 'plug' ? 9 : 12;
                for (let i = 0; i < n; i++) {
                    const a = i / n * PI * 2;
                    const g = new THREE.Group();
                    mesh(new THREE.BoxGeometry(R * 0.56, w * 0.96, R * 0.025), mat, g, [R * 0.28, 0, 0]);
                    g.position.set(Math.cos(a) * R * 0.4, 0, Math.sin(a) * R * 0.4);
                    g.rotation.y = -a + 0.6;
                    rotor.add(g);
                }
            }
        }

        // ---------- 蝸殼（XY 平面，軸沿 Z） ----------
        function scroll(parent, R0, W, outLen) {
            const sh = new THREE.Shape();
            const c = R0 * 0.115, n = 72;
            for (let i = 0; i <= n; i++) {
                const a = i / n * PI * 2;                        // 從頂部順時針
                const r = R0 + c * a;
                const x = r * Math.sin(a), y = r * Math.cos(a);
                i === 0 ? sh.moveTo(x, y) : sh.lineTo(x, y);
            }
            const rEnd = R0 + c * PI * 2;
            sh.lineTo(outLen, rEnd);
            sh.lineTo(outLen, R0);
            sh.lineTo(0, R0);
            const hole = new THREE.Path();
            hole.absarc(0, 0, R0 * 0.62, 0, PI * 2, true);
            sh.holes.push(hole);
            const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false, curveSegments: 48 });
            geo.translate(0, 0, -W / 2);
            const m = casingMat(C.housing);
            mesh(geo, m, parent);
            // 出口法蘭框
            const fr = std(0x7b8794, 0.5, 0.45);
            const fw = rEnd - R0;
            mesh(new THREE.BoxGeometry(0.04, fw + 0.12, W + 0.12), fr, parent, [outLen, (rEnd + R0) / 2, 0]);
            return { rEnd, fw };
        }
        function inletBell(parent, r, z, dir) {
            const g = new THREE.TorusGeometry(r, r * 0.12, 12, 40);
            const m = mesh(g, casingMat(0x8a96a3), parent, [0, 0, z]);
            const cone = cyl(parent, casingMat(0x8a96a3), r * 0.92, r * 0.5, [0, 0, z - dir * r * 0.2], 'z', 40, r * 1.15, true);
            return m && cone;
        }

        // ---------- 機型 ----------
        const BUILD = {};
        function centrifugal(root, opts, kind) {
            const fc = kind === 'fc';
            const R = 0.5, R0 = 0.6, W = fc ? 0.9 : 0.55;
            const yC = 1.25;
            const g = new THREE.Group();
            g.position.y = yC;
            root.add(g);
            const sc = scroll(g, R0, W, 0.75);
            const rot = rotorGroup(g, [0, 0, 0], 'z');
            wheel(rot, kind, R, W * 0.85);
            inletBell(g, R0 * 0.62, W / 2, 1);
            if (fc) inletBell(g, R0 * 0.62, -W / 2, -1);
            else mesh(new THREE.CircleGeometry(R0 * 0.63, 40), casingMat(C.housing), g, [0, 0, -W / 2 + 0.002], [0, PI, 0]);
            // 支架與底座
            const fr = std(C.frame, 0.5, 0.5);
            [-1, 1].forEach(s => mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), fr, root, [0.1, 0.06, s * (W / 2 + 0.25)]));
            mesh(new THREE.BoxGeometry(0.12, yC - 0.55, W + 0.5), fr, root, [-0.55, (yC - 0.55) / 2 + 0.06, 0]);
            mesh(new THREE.BoxGeometry(0.12, yC - 0.55, W + 0.5), fr, root, [0.6, (yC - 0.55) / 2 + 0.06, 0]);
            // 軸與軸承
            const zB = -(W / 2 + 0.35);
            cyl(g, std(C.shaft, 0.85, 0.25), 0.045, (fc ? W : W / 2) + 0.9, [0, 0, -0.3], 'z', 16);
            [zB + 0.1, fc ? W / 2 + 0.2 : -W / 2 - 0.12].forEach(z => mesh(new THREE.BoxGeometry(0.2, 0.16, 0.12), std(0x475569, 0.6, 0.4), g, [0, -0.08, z]));
            if (opts.drive === 'direct') {
                motor(root, [0, yC, zB - 0.35], 'z', 0.24, 0.6);
                mesh(new THREE.BoxGeometry(0.6, yC - 0.24, 0.5), fr, root, [0, (yC - 0.24) / 2, zB - 0.35]);
            } else {
                // 皮帶傳動：馬達置於側下方
                const pz = zB - 0.05;
                const pr = rotorGroup(g, [0, 0, pz], 'z');
                cyl(pr, std(0x64748b, 0.8, 0.3), 0.2, 0.1, [0, 0, 0], 'y', 32);
                const mx = 0, my = 0.42;
                motor(root, [mx + 0.85, my, pz - 0.3], 'z', 0.2, 0.5);
                const mp = rotorGroup(root, [mx + 0.85, my, pz], 'z');
                cyl(mp, std(0x64748b, 0.8, 0.3), 0.1, 0.1, [0, 0, 0], 'y', 24);
                // 皮帶（兩段直線）
                const a = new THREE.Vector3(0, yC, pz), b = new THREE.Vector3(mx + 0.85, my, pz);
                const len = a.distanceTo(b), ang = Math.atan2(b.y - a.y, b.x - a.x);
                [0.19, -0.19].forEach((o, i) => {
                    const off = new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0).multiplyScalar(i ? -0.1 : 0.15);
                    const m = mesh(new THREE.BoxGeometry(len, 0.03, 0.06), std(C.belt, 0.1, 0.8), root);
                    m.position.copy(a.clone().add(b).multiplyScalar(0.5)).add(off);
                    m.rotation.z = ang;
                });
                mesh(new THREE.BoxGeometry(0.5, 0.1, 0.9), std(C.frame, 0.5, 0.5), root, [mx + 0.85, 0.15, pz - 0.2]);
            }
            arrow(root, [0, yC, W / 2 + 0.55], [0, 0, -1]);
            if (fc) arrow(root, [0, yC, -W / 2 - 0.55], [0, 0, 1]);
            arrow(g, [1.0, (sc.rEnd + R0) / 2, 0], [1, 0, 0]);
        }
        BUILD.fc = (root, o) => centrifugal(root, o, 'fc');
        BUILD.bc = (root, o) => centrifugal(root, o, 'bc');
        BUILD.af = (root, o) => centrifugal(root, o, 'af');

        BUILD.plug = (root, opts) => {
            const R = 0.55, yC = 1.0, W = 0.4;
            // 入口板（含進風錐）
            const panel = new THREE.Shape();
            panel.moveTo(-0.9, -0.9); panel.lineTo(0.9, -0.9); panel.lineTo(0.9, 0.9); panel.lineTo(-0.9, 0.9); panel.lineTo(-0.9, -0.9);
            const h = new THREE.Path(); h.absarc(0, 0, R * 0.68, 0, PI * 2, true); panel.holes.push(h);
            const pg = new THREE.ExtrudeGeometry(panel, { depth: 0.03, bevelEnabled: false, curveSegments: 40 });
            mesh(pg, casingMat(C.housing), root, [0, yC, 0.45]);
            cyl(root, casingMat(0x8a96a3), R * 0.66, 0.28, [0, yC, 0.33], 'z', 40, R * 0.95, true);
            // 機架
            const fr = std(C.frame, 0.5, 0.5);
            [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].forEach(([x, y]) => mesh(new THREE.BoxGeometry(0.06, 0.06, 1.4), fr, root, [x, yC + y, -0.22]));
            [-0.9, 0.9].forEach(y => mesh(new THREE.BoxGeometry(1.86, 0.06, 0.06), fr, root, [0, yC + y, -0.9]));
            [-0.9, 0.9].forEach(x => mesh(new THREE.BoxGeometry(0.06, 1.86, 0.06), fr, root, [x, yC, -0.9]));
            const rot = rotorGroup(root, [0, yC, 0.02], 'z');
            wheel(rot, 'plug', R, W);
            if (opts.drive === 'ec') {
                // EC 外轉子馬達：嵌在葉輪背側
                const er = rotorGroup(root, [0, yC, -0.28], 'z');
                cyl(er, std(C.ec, 0.4, 0.5), 0.26, 0.22, [0, 0, 0], 'y', 40);
                for (let i = 0; i < 12; i++) {
                    const a = i / 12 * PI * 2;
                    mesh(new THREE.BoxGeometry(0.03, 0.2, 0.06), std(0x334155, 0.4, 0.5), er, [Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27]);
                }
                mesh(new THREE.BoxGeometry(0.3, 0.12, 0.2), std(0x16a34a, 0.2, 0.6), root, [0.5, yC + 0.55, -0.75]);
                [-1, 1].forEach(s => mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), fr, root, [s * 0.45, yC, -0.6]));
            } else {
                motor(root, [0, yC, -0.62], 'z', 0.24, 0.5);
                cyl(root, std(C.shaft, 0.85, 0.25), 0.04, 0.5, [0, yC, -0.2], 'z', 16);
                mesh(new THREE.BoxGeometry(0.5, yC - 0.26, 0.5), fr, root, [0, (yC - 0.26) / 2, -0.62]);
            }
            arrow(root, [0, yC, 1.0], [0, 0, -1]);
            arrow(root, [1.25, yC, -0.1], [1, 0, 0]);
            arrow(root, [-1.25, yC, -0.1], [-1, 0, 0]);
        };

        function axial(root, opts, vane) {
            const R = 0.55, L = 1.3, yC = 0.85;
            const casing = casingMat(C.housing);
            cyl(root, casing, R + 0.02, L, [0, yC, 0], 'x', 56, undefined, true);
            [-L / 2, L / 2].forEach(x => {
                const ring = new THREE.Mesh(new THREE.RingGeometry(R, R + 0.12, 56), casingMat(0x7b8794, 0.5, 0.45));
                ring.rotation.y = PI / 2;
                ring.position.set(x, yC, 0);
                root.add(ring);
            });
            const fr = std(C.frame, 0.5, 0.5);
            [-0.4, 0.4].forEach(x => {
                mesh(new THREE.BoxGeometry(0.08, yC - R + 0.05, 0.9), fr, root, [x, (yC - R) / 2, 0]);
                mesh(new THREE.BoxGeometry(0.3, 0.06, 1.1), fr, root, [x, 0.03, 0]);
            });
            const hub = vane ? 0.5 : 0.4;
            const rot = rotorGroup(root, [-0.25, yC, 0], 'x');
            const bm = std(C.wheelAf, 0.6, 0.35);
            cyl(rot, std(C.shaft, 0.7, 0.3), R * hub, 0.24, [0, 0, 0], 'y', 32);
            const hubCone = new THREE.Mesh(new THREE.SphereGeometry(R * hub, 24, 12, 0, PI * 2, 0, PI / 2), std(C.shaft, 0.7, 0.3));
            hubCone.position.y = -0.12;
            hubCone.rotation.x = PI;
            rot.add(hubCone);
            const nb = vane ? 9 : 7, span = R * (1 - hub) - 0.02;
            for (let i = 0; i < nb; i++) {
                const a = i / nb * PI * 2;
                const g = new THREE.Group();
                g.rotation.y = a;
                rot.add(g);
                // 兩段扭曲：根部攻角大、葉尖小
                [[0.25, 0.75], [0.75, 0.5]].forEach(([fr0, pitch], k) => {
                    const b = mesh(new THREE.BoxGeometry(span * 0.52, 0.02, R * (0.42 - k * 0.08)), bm, g);
                    b.position.x = R * hub + span * (k ? 0.74 : 0.26);
                    b.rotation.x = pitch;
                });
            }
            // 馬達（管內，下游）
            const mot = std(C.motor, 0.4, 0.5);
            cyl(root, mot, R * hub * 0.8, 0.5, [0.15, yC, 0], 'x', 32);
            // 馬達支撐 / 導葉
            const nv = vane ? 11 : 3;
            for (let i = 0; i < nv; i++) {
                const a = i / nv * PI * 2 + PI / 2;
                const v = mesh(new THREE.BoxGeometry(vane ? 0.28 : 0.08, R * (1 - hub * 0.8), 0.02), casingMat(0x7b8794, 0.5, 0.45), root);
                const rr = R * (1 + hub * 0.8) / 2;
                v.position.set(0.25, yC + Math.cos(a) * rr, Math.sin(a) * rr);
                v.rotation.x = -a;
                if (vane) v.rotation.y = 0.25;
            }
            if (opts.drive === 'belt') {
                motor(root, [0.15, yC + R + 0.3, 0], 'x', 0.18, 0.45);
                mesh(new THREE.BoxGeometry(0.2, 0.3, 0.14), std(C.guard, 0.2, 0.5), root, [-0.25, yC + R + 0.1, 0]);
            }
            arrow(root, [-L / 2 - 0.45, yC, 0], [1, 0, 0]);
            arrow(root, [L / 2 + 0.45, yC, 0], [1, 0, 0]);
        }
        BUILD.tubeaxial = (root, o) => axial(root, o, false);
        BUILD.vaneaxial = (root, o) => axial(root, o, true);

        function disposeModel() {
            if (!model) return;
            model.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
            });
            scene.remove(model);
            model = null; rotors = []; casingMats = []; arrows = [];
        }
        function setModel(type, opts = {}) {
            const k = `${type}|${opts.drive}`;
            if (k === key3d) return;
            key3d = k;
            disposeModel();
            model = new THREE.Group();
            (BUILD[type] || BUILD.bc)(model, opts);
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
            sh.rotation.x = -PI / 2;
            sh.position.set((box.min.x + box.max.x) / 2, 0.002, (box.min.z + box.max.z) / 2);
            sh.scale.set(size.x * 1.4, size.z * 1.6, 1);
            model.add(sh);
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
            setSpeed(rpm) { spinRate = Math.min(rpm, 1800) / 1750 * PI * 2 * 0.9; },
            setCutaway(b) { cutaway = b; applyCutaway(); },
            setAutoRotate(b) { controls.autoRotate = b; },
            resetView() { if (model) fit(new THREE.Box3().setFromObject(model)); }
        };
    }
    return { create };
})();
