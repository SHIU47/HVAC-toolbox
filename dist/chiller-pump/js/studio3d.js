/* =========================================================================
 * Studio3D — Pump3D / Fan3D 共用的 Three.js r128 展示台
 *  · PMREM 程序化攝影棚環境（金屬反射）、ACES 色調映射、PCF 軟陰影
 *  · 淡出地坪格線 + 接觸陰影；剖切平面（clipping）剖視
 *  · 流動粒子（依轉速）、旋轉件、共用零件：馬達、聯軸器、法蘭、彈簧避震器、壓力錶
 * ========================================================================= */
const Studio3D = (() => {
    const PI = Math.PI;
    const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

    // ---------- 共用貼圖（延遲建立、全域共用，不 dispose） ----------
    const TEX = {};
    function canvasTex(w, h, draw, srgb = true) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        const t = new THREE.CanvasTexture(c);
        if (srgb) t.encoding = THREE.sRGBEncoding;
        t.__shared = true;
        return t;
    }
    function tex(name) {
        if (TEX[name]) return TEX[name];
        let t;
        if (name === 'dot') {
            t = canvasTex(64, 64, (g) => {
                const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
                grd.addColorStop(0, 'rgba(255,255,255,1)');
                grd.addColorStop(0.4, 'rgba(255,255,255,0.85)');
                grd.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
            });
        } else if (name === 'contact') {
            t = canvasTex(128, 128, (g) => {
                const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
                grd.addColorStop(0, 'rgba(15,23,42,0.45)');
                grd.addColorStop(0.5, 'rgba(15,23,42,0.18)');
                grd.addColorStop(1, 'rgba(15,23,42,0)');
                g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
            });
        } else if (name === 'floor') {
            t = canvasTex(1024, 1024, (g, w, h) => {
                const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
                grd.addColorStop(0, 'rgba(214,221,231,1)');
                grd.addColorStop(1, 'rgba(214,221,231,1)');
                g.fillStyle = grd; g.fillRect(0, 0, w, h);
                for (let i = 0; i <= w; i += 32) {
                    g.strokeStyle = i % 128 ? 'rgba(100,116,139,0.16)' : 'rgba(100,116,139,0.32)';
                    g.lineWidth = i % 128 ? 1 : 1.5;
                    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
                    g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
                }
                g.globalCompositeOperation = 'destination-in';
                const m = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
                m.addColorStop(0, 'rgba(0,0,0,0.9)');
                m.addColorStop(0.55, 'rgba(0,0,0,0.55)');
                m.addColorStop(1, 'rgba(0,0,0,0)');
                g.fillStyle = m; g.fillRect(0, 0, w, h);
            });
            t.anisotropy = 4;
        } else if (name === 'concrete') {
            t = canvasTex(256, 256, (g, w, h) => {
                g.fillStyle = '#b9bec4'; g.fillRect(0, 0, w, h);
                for (let i = 0; i < 2600; i++) {
                    const v = 150 + Math.random() * 70 | 0;
                    g.fillStyle = `rgba(${v},${v + 3},${v + 6},${0.25 + Math.random() * 0.4})`;
                    const s = Math.random() * 2.2 + 0.4;
                    g.fillRect(Math.random() * w, Math.random() * h, s, s);
                }
            });
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
        } else if (name === 'perf') {
            // 沖孔板 alpha：白 = 實體、黑 = 孔
            t = canvasTex(128, 128, (g, w, h) => {
                g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
                g.fillStyle = '#000';
                const p = 16;
                for (let y = 0; y < h + p; y += p * 0.866) {
                    const row = Math.round(y / (p * 0.866));
                    for (let x = (row % 2) * p / 2; x < w + p; x += p) {
                        g.beginPath(); g.arc(x, y, p * 0.33, 0, PI * 2); g.fill();
                    }
                }
            }, false);
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
        } else if (name === 'dial') {
            t = canvasTex(128, 128, (g) => {
                g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(64, 64, 62, 0, PI * 2); g.fill();
                g.strokeStyle = '#0f172a'; g.lineWidth = 2;
                for (let i = 0; i <= 20; i++) {
                    const a = PI * 0.75 + i / 20 * PI * 1.5, r0 = i % 5 ? 50 : 44;
                    g.beginPath(); g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
                    g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); g.stroke();
                }
                g.strokeStyle = '#16a34a'; g.lineWidth = 5;
                g.beginPath(); g.arc(64, 64, 53, PI * 1.35, PI * 1.85); g.stroke();
                g.strokeStyle = '#dc2626'; g.lineWidth = 3;
                const a = PI * 1.62;
                g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.stroke();
                g.fillStyle = '#0f172a'; g.beginPath(); g.arc(64, 64, 5, 0, PI * 2); g.fill();
            });
        } else if (name === 'plate') {
            t = canvasTex(256, 160, (g, w, h) => {
                g.fillStyle = '#e5e7eb'; g.fillRect(0, 0, w, h);
                g.fillStyle = '#1e3a8a'; g.fillRect(0, 0, w, 34);
                g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.fillText('HVAC PRO', 12, 24);
                g.fillStyle = '#334155';
                for (let i = 0; i < 5; i++) { g.fillRect(12, 50 + i * 21, 90 + (i * 37 % 60), 6); g.fillRect(150, 50 + i * 21, 80, 6); }
            });
        }
        TEX[name] = t;
        return t;
    }

    // ---------- 材質（sRGB hex → 線性色彩空間） ----------
    const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    const MAT = {
        paint: (color, o = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color: lin(color), metalness: 0.08, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3, envMapIntensity: 0.8 }, o)),
        metal: (color = 0xcdd3da, rough = 0.28, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(color), metalness: 1, roughness: rough }, o)),
        galv: (o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(0xc7cfd8), metalness: 0.92, roughness: 0.36 }, o)),
        rubber: (color = 0x1f2937, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(color), metalness: 0, roughness: 0.85 }, o)),
        concrete: () => {
            const t = tex('concrete');
            return new THREE.MeshStandardMaterial({ color: lin(0xa9aeb4), map: t, metalness: 0, roughness: 0.95 });
        },
        bronze: () => new THREE.MeshStandardMaterial({ color: lin(0xc9a06a), metalness: 1, roughness: 0.3, side: THREE.DoubleSide })
    };

    // ---------- 環境：程序化攝影棚（柔光箱） ----------
    function envScene() {
        const s = new THREE.Scene();
        const sky = canvasTex(4, 256, (g, w, h) => {
            const grd = g.createLinearGradient(0, 0, 0, h);
            grd.addColorStop(0, '#ffffff');
            grd.addColorStop(0.42, '#e2e8f0');
            grd.addColorStop(0.52, '#8b98aa');
            grd.addColorStop(1, '#2b3646');
            g.fillStyle = grd; g.fillRect(0, 0, w, h);
        });
        s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })));
        const box = (w, h, pos, k, color = 0xffffff) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
            m.material.color.multiplyScalar(k);
            m.position.set(pos[0], pos[1], pos[2]);
            m.lookAt(0, 0, 0);
            s.add(m);
        };
        box(16, 9, [0, 19, 3], 3.2);
        box(4, 14, [-17, 6, 7], 2.4);
        box(4, 14, [17, 6, -5], 2.0);
        box(16, 3, [0, 3, -19], 1.6, 0xdbe7ff);
        box(9, 5, [7, 5, 17], 1.4);
        return { scene: s, sky };
    }

    // 螺旋線（彈簧）
    class Helix extends THREE.Curve {
        constructor(r, h, turns) { super(); this.r = r; this.h = h; this.turns = turns; }
        getPoint(u, target = new THREE.Vector3()) {
            const a = u * this.turns * PI * 2;
            return target.set(Math.cos(a) * this.r, u * this.h, Math.sin(a) * this.r);
        }
    }

    // 局部座標 Y 軸 → 指定軸向
    const AXIS_ROT = { y: [0, 0, 0], '-y': [PI, 0, 0], x: [0, 0, -PI / 2], '-x': [0, 0, PI / 2], z: [PI / 2, 0, 0], '-z': [-PI / 2, 0, 0] };

    /**
     * 葉片 2D 斷面（於本地 XZ 平面），回傳沿 Y 擠出、以 Y=0 置中的幾何
     * r1→r2 半徑，th1 起始角，wrap 包角（+ 往 θ 增加方向），t 厚度，airfoil 翼型厚度分佈
     */
    function bladeGeo(r1, r2, th1, wrap, t, width, airfoil = false, n = 18) {
        const P = [];
        for (let i = 0; i <= n; i++) {
            const s = i / n, r = r1 + (r2 - r1) * s, th = th1 + wrap * s;
            P.push(new THREE.Vector2(r * Math.cos(th), r * Math.sin(th)));
        }
        const up = [], lo = [];
        for (let i = 0; i <= n; i++) {
            const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)];
            const d = b.clone().sub(a).normalize();
            const nrm = new THREE.Vector2(-d.y, d.x);
            const s = i / n;
            const h = airfoil
                ? t * 5 * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4)
                : t / 2;
            const camber = airfoil ? t * 0.6 * Math.sin(PI * s) : 0;
            up.push(P[i].clone().addScaledVector(nrm, camber + Math.max(h, t * 0.04)));
            lo.push(P[i].clone().addScaledVector(nrm, camber - Math.max(h, t * 0.04)));
        }
        const sh = new THREE.Shape(up.concat(lo.reverse()));
        const geo = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false, curveSegments: 4 });
        geo.rotateX(PI / 2);
        geo.translate(0, width / 2, 0);
        return geo;
    }

    function create(container) {
        if (typeof THREE === 'undefined') {
            container.innerHTML = '<div class="v3d-fallback">Three.js 無法載入</div>';
            return null;
        }
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.92;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.localClippingEnabled = true;
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const env = envScene();
        scene.environment = pmrem.fromScene(env.scene, 0.03).texture;
        env.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        env.sky.dispose();
        pmrem.dispose();

        const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.7;
        controls.minDistance = 1.2;
        controls.maxDistance = 30;
        controls.maxPolarAngle = PI * 0.495;

        scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 0.35));
        const key = new THREE.DirectionalLight(0xffffff, 1.5);
        key.castShadow = true;
        key.shadow.mapSize.set(2048, 2048);
        key.shadow.bias = -0.0005;
        key.shadow.normalBias = 0.02;
        scene.add(key, key.target);
        const fill = new THREE.DirectionalLight(0xdbe7ff, 0.3);
        scene.add(fill);

        // 地坪
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex('floor'), transparent: true, depthWrite: false, toneMapped: false }));
        floor.rotation.x = -PI / 2;
        floor.renderOrder = -2;
        const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.22 }));
        catcher.rotation.x = -PI / 2;
        catcher.receiveShadow = true;
        const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex('contact'), transparent: true, depthWrite: false, toneMapped: false }));
        contact.rotation.x = -PI / 2;
        scene.add(floor, catcher, contact);

        const clipPlane = new THREE.Plane(V3(0, 0, -1), 0);
        const S = {
            scene, camera, controls, renderer,
            rotors: [], clipMats: [], flows: [],
            model: null, spin: 0, cut: false, cutSpec: null
        };

        // ---------- 幾何工具 ----------
        S.mesh = (geo, mat, parent, pos, rot) => {
            const m = new THREE.Mesh(geo, mat);
            if (pos) m.position.set(pos[0], pos[1], pos[2]);
            if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
            parent.add(m);
            return m;
        };
        S.cyl = (parent, mat, r, len, pos, axis = 'y', seg = 40, rb, open) =>
            S.mesh(new THREE.CylinderGeometry(r, rb === undefined ? r : rb, len, seg, 1, !!open), mat, parent, pos, AXIS_ROT[axis]);
        S.lathe = (parent, mat, pts, pos = [0, 0, 0], axis = 'y', seg = 48) =>
            S.mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), mat, parent, pos, AXIS_ROT[axis]);
        S.frame = (parent, pos, axis = 'y') => {
            const g = new THREE.Group();
            g.position.set(pos[0], pos[1], pos[2]);
            const r = AXIS_ROT[axis];
            g.rotation.set(r[0], r[1], r[2]);
            parent.add(g);
            return g;
        };
        S.tube = (parent, mat, pts, radius, seg = 48, closed = false, radial = 16) => {
            const c = new THREE.CatmullRomCurve3(pts.map(p => Array.isArray(p) ? V3(p[0], p[1], p[2]) : p), closed);
            return S.mesh(new THREE.TubeGeometry(c, seg, radius, radial, closed), mat, parent);
        };
        S.clip = (mat) => { mat.side = THREE.DoubleSide; S.clipMats.push(mat); return mat; };
        // 旋轉件：本地 Y 為旋轉軸；dir = ±1，ratio = 相對轉速
        S.rotor = (parent, pos, axis = 'y', dir = 1, ratio = 1) => {
            const pivot = S.frame(parent, pos, axis);
            const rotor = new THREE.Group();
            rotor.userData = { dir, ratio };
            pivot.add(rotor);
            S.rotors.push(rotor);
            return rotor;
        };
        S.bladeGeo = bladeGeo;

        // 法蘭（含螺栓與螺帽），軸向 axis
        S.flange = (parent, mat, r, pos, axis = 'y', nb = 8) => {
            const f = S.frame(parent, pos, axis);
            S.cyl(f, mat, r * 1.6, r * 0.22, [0, 0, 0], 'y', 48);
            S.cyl(f, mat, r * 1.12, r * 0.12, [0, -r * 0.16, 0], 'y', 40);
            const bm = S.clip(MAT.metal(0xa8b0ba, 0.35));
            const br = r * 1.36;
            for (let i = 0; i < nb; i++) {
                const a = (i + 0.5) / nb * PI * 2;
                S.cyl(f, bm, r * 0.07, r * 0.5, [Math.cos(a) * br, 0, Math.sin(a) * br], 'y', 8);
                S.cyl(f, bm, r * 0.12, r * 0.09, [Math.cos(a) * br, r * 0.15, Math.sin(a) * br], 'y', 6);
                S.cyl(f, bm, r * 0.12, r * 0.09, [Math.cos(a) * br, -r * 0.15, Math.sin(a) * br], 'y', 6);
            }
            return f;
        };

        /**
         * IEC 全閉外扇型馬達。axis：驅動端 → 風扇罩方向（parent 座標）
         * opts: color, feet(底腳), flange(凸緣安裝)。回傳 { group, footY }（footY 相對於軸心）
         */
        S.motor = (parent, pos, axis, r, len, o = {}) => {
            const a = axis.clone().normalize();
            const up = Math.abs(a.y) > 0.9 ? V3(0, 0, -1) : V3(0, 1, 0);
            const side = V3().crossVectors(up, a);
            const g = new THREE.Group();
            g.position.copy(pos);
            g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, a));
            parent.add(g);
            const paint = MAT.paint(o.color === undefined ? 0x334155 : o.color);
            const dark = MAT.paint(0x1e293b, { roughness: 0.5, clearcoat: 0.25 });
            const steel = MAT.metal(0xd6dbe1, 0.22);
            const L0 = len * 0.07, L1 = len * 0.78, L2 = len;
            // 驅動端端蓋
            S.lathe(g, paint, [[0, 0], [r * 0.3, 0], [r * 0.34, L0 * 0.25], [r * 0.7, L0 * 0.45], [r * 0.95, L0 * 0.9], [r * 0.96, L0]], [0, 0, 0], 'z', 48);
            // 機座 + 散熱鰭片
            S.cyl(g, paint, r, L1 - L0, [0, 0, (L0 + L1) / 2], 'z', 56);
            const nf = 30;
            const finG = new THREE.BoxGeometry(r * 0.035, r * 0.15, (L1 - L0) * 0.94);
            for (let i = 0; i < nf; i++) {
                const ang = i / nf * PI * 2;
                if (ang < 0.42 || ang > PI * 2 - 0.42) continue;           // 接線盒
                if (o.feet && Math.abs(ang - PI) < 0.55) continue;           // 底腳
                const f = S.mesh(finG, paint, g, [Math.sin(ang) * r * 1.06, Math.cos(ang) * r * 1.06, (L0 + L1) / 2]);
                f.rotation.z = -ang;
            }
            S.cyl(g, paint, r * 1.04, len * 0.025, [0, 0, L1 - len * 0.0125], 'z', 56);
            // 風扇罩 + 格柵
            S.cyl(g, dark, r * 0.95, L2 - L1, [0, 0, (L1 + L2) / 2], 'z', 56, r * 0.99);
            for (let i = 0; i < 8; i++) {
                const ang = i / 8 * PI * 2;
                const rib = S.mesh(new THREE.BoxGeometry(r * 0.04, r * 0.05, (L2 - L1) * 0.9), dark, g, [Math.sin(ang) * r * 0.985, Math.cos(ang) * r * 0.985, (L1 + L2) / 2]);
                rib.rotation.z = -ang;
            }
            S.mesh(new THREE.CircleGeometry(r * 0.92, 48), MAT.rubber(0x0b1220), g, [0, 0, L2 + 0.002]);
            const gr = MAT.metal(0x64748b, 0.45);
            for (let k = 1; k <= 5; k++) S.mesh(new THREE.TorusGeometry(r * 0.165 * k, r * 0.02, 6, 48), gr, g, [0, 0, L2 + 0.006]);
            for (let k = 0; k < 6; k++) S.mesh(new THREE.BoxGeometry(r * 0.035, r * 1.8, r * 0.03), gr, g, [0, 0, L2 + 0.006], [0, 0, k * PI / 6]);
            // 軸伸
            S.cyl(g, steel, r * 0.15, len * 0.17, [0, 0, -len * 0.085], 'z', 24);
            S.mesh(new THREE.BoxGeometry(r * 0.05, r * 0.06, len * 0.12), MAT.metal(0x94a3b8, 0.3), g, [0, r * 0.15, -len * 0.08]);
            // 接線盒
            const zT = L0 + (L1 - L0) * 0.42;
            S.mesh(new THREE.BoxGeometry(r * 0.62, r * 0.32, r * 0.7), paint, g, [0, r * 1.1, zT]);
            S.mesh(new THREE.BoxGeometry(r * 0.7, r * 0.05, r * 0.78), paint, g, [0, r * 1.285, zT]);
            [-1, 1].forEach(s => [-1, 1].forEach(t => S.cyl(g, steel, r * 0.03, r * 0.03, [s * r * 0.29, r * 1.32, zT + t * r * 0.33], 'y', 8)));
            S.cyl(g, MAT.metal(0x9ca3af, 0.35), r * 0.08, r * 0.16, [r * 0.38, r * 1.06, zT], 'x', 16);
            S.cyl(g, MAT.rubber(), r * 0.05, r * 0.22, [r * 0.5, r * 1.06, zT], 'x', 12);
            // 吊環
            const zE = L0 + (L1 - L0) * 0.1;
            S.cyl(g, steel, r * 0.04, r * 0.18, [0, r * 1.06, zE], 'y', 10);
            S.mesh(new THREE.TorusGeometry(r * 0.1, r * 0.03, 8, 24), steel, g, [0, r * 1.24, zE], [0, PI / 2, 0]);
            // 銘牌
            S.mesh(new THREE.PlaneGeometry(r * 0.52, r * 0.24), new THREE.MeshStandardMaterial({ map: tex('plate'), metalness: 0.4, roughness: 0.4 }), g, [-r * 0.312, r * 1.1, zT], [0, -PI / 2, 0]);
            let footY = 0;
            if (o.feet) {
                footY = -r * 1.16;
                [0.2, 0.78].forEach(t => {
                    const z = L0 + (L1 - L0) * t;
                    S.mesh(new THREE.BoxGeometry(r * 1.75, r * 0.1, r * 0.4), paint, g, [0, footY + r * 0.05, z]);
                    S.mesh(new THREE.BoxGeometry(r * 1.05, r * 0.3, r * 0.3), paint, g, [0, footY + r * 0.24, z]);
                    [-1, 1].forEach(s => S.cyl(g, steel, r * 0.06, r * 0.08, [s * r * 0.72, footY + r * 0.13, z], 'y', 6));
                });
            }
            if (o.flange) {
                S.cyl(g, paint, r * 1.25, len * 0.04, [0, 0, len * 0.02], 'z', 48);
                for (let i = 0; i < 8; i++) {
                    const ang = i / 8 * PI * 2;
                    S.cyl(g, steel, r * 0.06, len * 0.06, [Math.cos(ang) * r * 1.12, Math.sin(ang) * r * 1.12, len * 0.02], 'z', 6);
                }
            }
            return { group: g, footY };
        };

        // 聯軸器（梅花型）+ 沖孔護罩（上半）
        S.coupling = (parent, pos, axis, r, guard = true) => {
            const rot = S.rotor(parent, pos, axis, 1);
            const hub = MAT.metal(0x8a929c, 0.3);
            S.cyl(rot, hub, r, r * 0.7, [0, -r * 0.5, 0], 'y', 32);
            S.cyl(rot, hub, r, r * 0.7, [0, r * 0.5, 0], 'y', 32);
            S.cyl(rot, MAT.rubber(0xf59e0b, { roughness: 0.6 }), r * 0.9, r * 0.3, [0, 0, 0], 'y', 12);
            for (let i = 0; i < 4; i++) {
                const a = i / 4 * PI * 2;
                S.cyl(rot, MAT.metal(0x475569, 0.3), r * 0.08, r * 0.12, [Math.cos(a) * r * 0.65, -r * 0.88, Math.sin(a) * r * 0.65], 'y', 6);
            }
            if (guard) {
                const pf = tex('perf').clone();
                pf.needsUpdate = true;
                pf.repeat.set(5, 2.5);
                const gm = S.clip(MAT.paint(0xf5b400, { alphaMap: pf, alphaTest: 0.5, clearcoat: 0.3 }));
                const f = S.frame(parent, pos, axis);
                S.mesh(new THREE.CylinderGeometry(r * 1.75, r * 1.75, r * 3.2, 40, 1, true, -PI, PI), gm, f);
                const ring = S.clip(MAT.paint(0xf5b400));
                [-1, 1].forEach(s => S.mesh(new THREE.TorusGeometry(r * 1.75, r * 0.06, 6, 40, PI), ring, f, [0, s * r * 1.6, 0], [PI / 2, 0, PI / 2]));
            }
            return rot;
        };

        // 彈簧避震器
        S.isolator = (parent, pos, s = 0.1, color = 0x2f855a) => {
            const g = S.frame(parent, pos, 'y');
            const plate = MAT.paint(0x3f4a5a);
            S.cyl(g, plate, s * 1.55, s * 0.22, [0, s * 0.11, 0], 'y', 24);
            S.mesh(new THREE.TubeGeometry(new Helix(s, s * 2.1, 4.5), 120, s * 0.12, 8), MAT.paint(color, { metalness: 0.4 }), g, [0, s * 0.22, 0]);
            S.cyl(g, plate, s * 1.3, s * 0.18, [0, s * 2.41, 0], 'y', 24);
            S.cyl(g, MAT.metal(0xb8bec6, 0.3), s * 0.16, s * 0.5, [0, s * 2.6, 0], 'y', 6);
            return s * 2.5;
        };
        // 壓力錶：stem 方向 dir，錶面朝 face
        S.gauge = (parent, pos, dir, face, sc = 1) => {
            const g = new THREE.Group();
            g.position.copy(pos);
            parent.add(g);
            const d = dir.clone().normalize();
            const steel = MAT.metal(0xc0c6cd, 0.25);
            const stem = S.mesh(new THREE.CylinderGeometry(0.012 * sc, 0.012 * sc, 0.14 * sc, 10), steel, g);
            stem.quaternion.setFromUnitVectors(V3(0, 1, 0), d);
            stem.position.copy(d.clone().multiplyScalar(0.07 * sc));
            S.mesh(new THREE.CylinderGeometry(0.022 * sc, 0.022 * sc, 0.03 * sc, 6), MAT.metal(0xd4a24c, 0.3), g, [d.x * 0.1 * sc, d.y * 0.1 * sc, d.z * 0.1 * sc]);
            const dial = new THREE.Group();
            dial.position.copy(d.clone().multiplyScalar(0.19 * sc));
            dial.quaternion.setFromUnitVectors(V3(0, 0, 1), face.clone().normalize());
            g.add(dial);
            S.mesh(new THREE.CylinderGeometry(0.075 * sc, 0.075 * sc, 0.04 * sc, 32), steel, dial, [0, 0, 0], [PI / 2, 0, 0]);
            S.mesh(new THREE.CircleGeometry(0.066 * sc, 32), new THREE.MeshStandardMaterial({ map: tex('dial'), roughness: 0.3, metalness: 0 }), dial, [0, 0, 0.021 * sc]);
            S.mesh(new THREE.CircleGeometry(0.066 * sc, 32), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, metalness: 0, clearcoat: 1 }), dial, [0, 0, 0.024 * sc]);
            return g;
        };
        // 銘牌
        S.plate = (parent, pos, rot, w = 0.16, h = 0.1) =>
            S.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex('plate'), metalness: 0.4, roughness: 0.4 }), parent, pos, rot);
        // 混凝土慣性基座 + 彈簧避震器；回傳基座頂面高度
        S.inertiaBase = (parent, x0, x1, z0, z1, h = 0.26, s = 0.085) => {
            const t = tex('concrete').clone();
            t.needsUpdate = true;
            t.repeat.set((x1 - x0) * 1.5, h * 1.5);
            const conc = new THREE.MeshStandardMaterial({ color: lin(0xa9aeb4), map: t, roughness: 0.95, metalness: 0 });
            const hs = s * 2.5 + s * 0.35;
            const frame = MAT.paint(0x3f4a5a);
            S.mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), conc, parent, [(x0 + x1) / 2, hs + h / 2, (z0 + z1) / 2]);
            S.mesh(new THREE.BoxGeometry(x1 - x0 + 0.02, 0.05, z1 - z0 + 0.02), frame, parent, [(x0 + x1) / 2, hs + h - 0.025, (z0 + z1) / 2]);
            [[x0 + 0.12, z0 - 0.06], [x1 - 0.12, z0 - 0.06], [x0 + 0.12, z1 + 0.06], [x1 - 0.12, z1 + 0.06]].forEach(([x, z]) => {
                S.isolator(parent, [x, 0, z], s);
                S.mesh(new THREE.BoxGeometry(0.16, 0.04, 0.14), frame, parent, [x, s * 2.62, z + (z < (z0 + z1) / 2 ? 0.05 : -0.05)]);
            });
            return hs + h;
        };

        // ---------- 流動粒子 ----------
        S.flow = (parent, curves, color = 0x0ea5e9, per = 22, size = 0.055) => {
            const cs = curves.map(c => c.getPoint ? c : new THREE.CatmullRomCurve3(c.map(p => Array.isArray(p) ? V3(p[0], p[1], p[2]) : p)));
            const n = cs.length * per;
            const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const mat = new THREE.PointsMaterial({ size, map: tex('dot'), vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
            const pts = new THREE.Points(geo, mat);
            pts.frustumCulled = false;
            pts.userData.noFit = true;
            parent.add(pts);
            const lens = cs.map(c => c.getLength());
            const phase = new Float32Array(n);
            for (let i = 0; i < n; i++) phase[i] = (i % per) / per + Math.random() / per;
            const base = lin(color), bg = lin(0xeef2f7), c = new THREE.Color(), p = V3();
            const f = {
                update(dt, speed) {
                    for (let i = 0; i < n; i++) {
                        const k = (i / per) | 0;
                        phase[i] = (phase[i] + dt * speed / lens[k]) % 1;
                        cs[k].getPointAt(phase[i], p);
                        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
                        const u = phase[i], fade = Math.min(1, u * 8, (1 - u) * 6);
                        c.copy(bg).lerp(base, fade);
                        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
                    }
                    geo.attributes.position.needsUpdate = true;
                    geo.attributes.color.needsUpdate = true;
                }
            };
            S.flows.push(f);
            f.update(0, 0);
            return f;
        };

        // ---------- 模型管理 ----------
        function dispose() {
            if (!S.model) return;
            S.model.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
                    ['map', 'alphaMap'].forEach(k => { if (m[k] && !m[k].__shared) m[k].dispose(); });
                    m.dispose();
                });
            });
            scene.remove(S.model);
            S.model = null; S.rotors = []; S.clipMats = []; S.flows = [];
        }
        function bounds() {
            const box = new THREE.Box3();
            S.model.updateMatrixWorld(true);
            S.model.traverse(o => { if (o.isMesh && !o.userData.noFit) box.expandByObject(o); });
            return box;
        }
        // build(fn)：fn(root) 建模並回傳 { cut: { n:[x,y,z], at:[x,y,z] }, floor: bool }
        S.build = (fn) => {
            dispose();
            S.model = new THREE.Group();
            scene.add(S.model);
            const spec = fn(S.model) || {};
            S.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
            S.cutSpec = spec.cut || { n: [0, 0, -1], at: null };
            const box = bounds();
            const onFloor = spec.floor !== false;
            floor.visible = catcher.visible = contact.visible = onFloor;
            controls.maxPolarAngle = onFloor ? PI * 0.495 : PI * 0.8;
            stage(box);
            S.fit(box);
            S.setCut(S.cut);
        };
        function stage(box) {
            const c = box.getCenter(V3()), s = box.getSize(V3());
            const R = Math.max(s.x, s.z, 1);
            floor.position.set(c.x, 0, c.z); floor.scale.setScalar(R * 3.4);
            catcher.position.set(c.x, 0.001, c.z); catcher.scale.setScalar(R * 3);
            contact.position.set(c.x, 0.002, c.z); contact.scale.set(s.x * 1.3, s.z * 1.4, 1);
            const r = s.length() / 2;
            key.position.set(c.x + r * 1.1, c.y + r * 2.6, c.z + r * 1.5);
            key.target.position.copy(c);
            const sc = key.shadow.camera;
            sc.left = -r * 1.4; sc.right = r * 1.4; sc.top = r * 1.4; sc.bottom = -r * 1.4;
            sc.near = 0.1; sc.far = r * 8;
            sc.updateProjectionMatrix();
            fill.position.set(c.x - r * 2, c.y + r, c.z - r * 1.5);
        }
        S.fit = (box) => {
            box = box || bounds();
            const center = box.getCenter(V3()), size = box.getSize(V3());
            const r = size.length() / 2;
            const vF = camera.fov * PI / 180, hF = 2 * Math.atan(Math.tan(vF / 2) * camera.aspect);
            const dist = r / Math.sin(Math.min(vF, hF) / 2) * 0.92;
            const dir = V3(1, 0.5, 1.2).normalize();
            camera.position.copy(center).addScaledVector(dir, dist);
            camera.near = dist / 60; camera.far = dist * 12;
            camera.updateProjectionMatrix();
            controls.target.copy(center);
            controls.update();
        };
        S.setCut = (on) => {
            S.cut = on;
            if (!S.model) return;
            const sp = S.cutSpec, n = V3(sp.n[0], sp.n[1], sp.n[2]).normalize();
            const at = sp.at ? V3(sp.at[0], sp.at[1], sp.at[2]) : bounds().getCenter(V3());
            clipPlane.setFromNormalAndCoplanarPoint(n, at);
            S.clipMats.forEach(m => {
                m.clippingPlanes = on ? [clipPlane] : [];
                m.clipShadows = true;
                m.needsUpdate = true;
            });
        };

        function resize() {
            const w = container.clientWidth, h = container.clientHeight;
            if (!w || !h) return;
            renderer.setSize(w, h, false);
            renderer.domElement.style.width = '100%';
            renderer.domElement.style.height = '100%';
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            if (S.model) S.fit();
        }
        new ResizeObserver(resize).observe(container);
        resize();

        const clock = new THREE.Clock();
        (function loop() {
            requestAnimationFrame(loop);
            const dt = Math.min(clock.getDelta(), 0.05);
            if (!container.clientWidth) return;                 // 隱藏時不渲染
            S.rotors.forEach(r => { r.rotation.y += S.spin * dt * r.userData.dir * r.userData.ratio; });
            const sp = 0.25 + S.spin * 0.16;
            S.flows.forEach(f => f.update(dt, sp));
            controls.update();
            renderer.render(scene, camera);
        })();

        return S;
    }

    return { create, MAT, tex, V3, lin };
})();
