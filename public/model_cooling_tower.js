/**
 * 誘導抽風逆流式冷卻水塔（數位孿生用）
 * 由下而上：避震墊與集水盤、進風百葉與散熱材、FRP 外牆、風機平台、文氏風筒
 * 接管朝 -X；風扇轉子見 group.userData.fanRotator，接管座標見 group.userData.ports
 */
(function () {
    'use strict';
    const THREE = window.THREE;
    let MAT = null;
    function mats(std) {
        return MAT || (MAT = {
            basin: std(0x64748b, 0.2, 0.55), wall: std(0xe4eaf0, 0.08, 0.5), rib: std(0xcfd8e1, 0.08, 0.5), frame: std(0x475569, 0.6, 0.42), louver: std(0x718092, 0.25, 0.5),
            fill: std(0x6d8ea6, 0.05, 0.8), core: std(0x24303d, 0.05, 0.95), deck: std(0x8a97a5, 0.5, 0.55), shroud: std(0xd5dde5, 0.1, 0.48, { side: THREE.DoubleSide }),
            blade: std(0xea6a1a, 0.25, 0.4), motor: std(0x1d5fd6, 0.4, 0.36), gear: std(0x56636f, 0.5, 0.42), hot: std(0x22c55e, 0.6, 0.3), cold: std(0x15803d, 0.6, 0.3),
            water: std(0x2ba6dc, 0.1, 0.12, { transparent: true, opacity: 0.8 })
        });
    }

    // 風扇葉片：沿 +z 展長，弦長與扭角漸變的翼形截面
    function bladeGeo() {
        const st = [[0.2, 0.13, 0.62], [0.36, 0.25, 0.52], [0.6, 0.28, 0.4], [0.9, 0.25, 0.3], [1.2, 0.2, 0.22]], K = 14, pos = [], idx = [];
        st.forEach(([z, chord, tw], i) => {
            for (let j = 0; j < K; j++) {
                const a = j / K * Math.PI * 2, u = Math.cos(a) * chord / 2, v = Math.sin(a) * chord * 0.055 * (1 + 0.6 * Math.cos(a)) + chord * 0.05 * (1 - (2 * u / chord) ** 2);
                pos.push(u * Math.cos(tw) - v * Math.sin(tw), u * Math.sin(tw) + v * Math.cos(tw), z);
                if (i < st.length - 1) { const o = i * K + j, n = i * K + (j + 1) % K; idx.push(o, n, o + K, n, n + K, o + K); }
            }
        });
        const e = (st.length - 1) * K;
        for (let j = 1; j < K - 1; j++) idx.push(e, e + j, e + j + 1);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
    }

    function createCoolingTower(options = {}) {
        const { x = 0, y = 0, z = 0, rotY = 0, name = 'CT-01', capacity = '900 RT' } = options;
        const { Kit, std } = window.FabDetail, C = mats(std), Q = Math.PI / 2;
        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'CoolingTower', name: `Cooling Tower ${name} (${capacity})` };
        const k = new Kit(group);

        // 1. 鋼樑、避震墊、集水盤（盤面水位略低於盤緣）
        [-1.55, 0, 1.55].forEach(bx => { k.box(C.frame, 0.02, 0.1, 3.8, bx, 0.09, 0).box(C.frame, 0.12, 0.016, 3.8, bx, 0.142, 0).box(C.frame, 0.12, 0.016, 3.8, bx, 0.04, 0); [-1.6, 0, 1.6].forEach(bz => k.box('black', 0.2, 0.032, 0.2, bx, 0.016, bz)); });
        k.box(C.basin, 3.72, 0.34, 3.72, 0, 0.32, 0);
        k.box(C.water, 3.56, 0.02, 3.56, 0, 0.51, 0);
        // 四面共用：集水盤肋、百葉、散熱材、外牆浪板
        for (let f = 0; f < 4; f++) {
            k.at(0, 0, 0, f * Q);
            k.box(C.basin, 3.72, 0.1, 0.06, 0, 0.53, 1.83).box(C.basin, 3.8, 0.03, 0.1, 0, 0.585, 1.85);
            for (let i = 0; i < 9; i++) k.box(C.basin, 0.04, 0.38, 0.035, -1.68 + i * 0.42, 0.36, 1.87);
            k.box(C.core, 3.3, 0.74, 0.02, 0, 1.0, 1.52);
            for (let i = 0; i < 44; i++) k.box(C.fill, 0.026, 0.74, 0.05, -1.612 + i * 0.075, 1.0, 1.54, 0, 0, i % 2 ? 0.05 : -0.05);
            for (let i = 0; i < 9; i++) k.box(C.louver, 3.34, 0.014, 0.15, 0, 0.67 + i * 0.086, 1.72, 0.62);
            [-1.12, -0.56, 0, 0.56, 1.12].forEach(mx => k.box(C.frame, 0.035, 0.8, 0.17, mx, 1.0, 1.715));
            k.box(C.frame, 3.5, 0.07, 0.1, 0, 1.42, 1.735);
            k.box(C.wall, 3.4, 1.04, 0.05, 0, 1.965, 1.715);
            for (let i = 0; i < 20; i++) k.box(C.rib, 0.075, 1.0, 0.022, -1.615 + i * 0.17, 1.965, 1.748);
            k.box(C.wall, 3.3, 0.07, 0.05, 0, 1.49, 1.755).box(C.wall, 3.3, 0.07, 0.05, 0, 2.44, 1.755);
            for (let i = 0; i < 14; i++) k.cyl('bolt', 0.011, 0.011, 0.014, -1.56 + i * 0.24, 1.49, 1.785, 'z', 6).cyl('bolt', 0.011, 0.011, 0.014, -1.56 + i * 0.24, 2.44, 1.785, 'z', 6);
            k.box(C.frame, 0.14, 1.96, 0.14, 1.72, 1.53, 1.72);
            // 平台踢腳板、欄杆（爬梯那面中間留開口）
            k.box('yellow', 3.76, 0.1, 0.012, 0, 2.6, 1.88);
            const gate = f === 1;
            [2.98, 3.42].forEach(ry => gate
                ? [-1, 1].forEach(s => k.cyl('yellow', 0.018, 0.018, 1.56, s * 1.08, ry, 1.86, 'x', 10))
                : k.cyl('yellow', 0.018, 0.018, 3.72, 0, ry, 1.86, 'x', 10));
            (gate ? [-1.86, -1.08, -0.3, 0.3, 1.08] : [-1.86, -0.93, 0, 0.93]).forEach(px => k.cyl('yellow', 0.02, 0.02, 0.9, px, 2.98, 1.86, 'y', 10).box('yellow', 0.09, 0.012, 0.07, px, 2.55, 1.86));
            if (gate) k.tube('steel', 0.006, [-0.3, 3.3, 1.86], [0, 3.2, 1.86], [0.3, 3.3, 1.86]);
        }
        k.at();

        // 2. 風機平台：圓孔對齊風筒，不留空隙
        const sq = new THREE.Shape([[-1.92, -1.92], [1.92, -1.92], [1.92, 1.92], [-1.92, 1.92]].map(p => new THREE.Vector2(...p)));
        sq.holes.push(new THREE.Path().absarc(0, 0, 1.4, 0, Math.PI * 2, true));
        k.add(C.deck, new THREE.ExtrudeGeometry(sq, { depth: 0.05, bevelEnabled: false, curveSegments: 48 }), 0, 2.49, 0, -Q);
        for (let i = 0; i < 4; i++) { k.at(0, 0, 0, i * Q); for (let j = 0; j < 3; j++) k.box(C.deck, 3.0, 0.016, 0.02, 0, 2.546, 1.58 + j * 0.11); }
        k.at();

        // 3. 文氏風筒：喇叭口、分片接合肋、加勁環、固定螺栓
        k.lathe(C.shroud, [[1.45, 0], [1.38, 0.06], [1.31, 0.17], [1.28, 0.3], [1.28, 0.46], [1.31, 0.66], [1.37, 0.86]], 0, 2.54, 0, 'y', 64);
        k.lathe(C.shroud, [[1.45, 0], [1.53, 0], [1.53, 0.025], [1.44, 0.025]], 0, 2.54, 0, 'y', 64).boltRing(1.49, 32, 0.05, 0, 2.565, 0, 'y', 0.012);
        [[1.315, 2.72], [1.3, 3.0], [1.33, 3.22]].forEach(([R, ry]) => k.add(C.shroud, new THREE.TorusGeometry(R, 0.018, 8, 64), 0, ry, 0, Q));
        k.add(C.shroud, new THREE.TorusGeometry(1.375, 0.03, 10, 64), 0, 3.4, 0, Q);
        for (let i = 0; i < 8; i++) {
            const s = k.at(0, 0, 0, i / 8 * Math.PI * 2 + 0.2);
            [-0.018, 0.018].forEach(d => s.strut(C.shroud, [d, 2.74, 1.31], [d, 2.98, 1.3], 0.014, 0.07).strut(C.shroud, [d, 2.98, 1.3], [d, 3.38, 1.375], 0.014, 0.07));
            [2.8, 2.95, 3.1, 3.25].forEach(by => s.cyl('bolt', 0.009, 0.009, 0.07, 0, by, by < 3 ? 1.33 : 1.3 + (by - 2.98) * 0.18 + 0.02, 'x', 6));
        }
        k.at();

        // 4. 出風口護網
        for (let i = 0; i < 12; i++) k.box('grey', 2.74, 0.008, 0.008, 0, 3.41, 0, 0, i / 12 * Math.PI);
        [0.2, 0.42, 0.64, 0.86, 1.08, 1.28].forEach(R => k.add('grey', new THREE.TorusGeometry(R, 0.006, 6, 56), 0, 3.416, 0, Q));

        // 5. 擋水板、減速機、傳動軸、外置馬達（沿對角線）
        for (let i = 0; i < 34; i++) k.box(C.fill, 3.3, 0.13, 0.012, 0, 2.2, -1.6 + i * 0.097, i % 2 ? 0.5 : -0.5);
        k.box(C.core, 3.36, 0.01, 3.36, 0, 2.1, 0);
        k.at(0, 0, 0, -Math.PI * 0.75);
        [-0.17, 0.17].forEach(d => k.box(C.frame, 0.07, 0.1, 4.3, d, 2.41, 0));
        k.cbox(C.gear, 0.42, 0.14, 0.5, 0, 2.53, 0, 0.02).cyl(C.gear, 0.16, 0.2, 0.17, 0, 2.68, 0, 'y', 28).cyl(C.gear, 0.1, 0.12, 0.16, 0, 2.66, 0.28, 'z', 24).cyl('steel', 0.045, 0.045, 0.16, 0, 2.82, 0).boltRing(0.18, 10, 0.03, 0, 2.61, 0, 'y', 0.012);
        k.cyl('steel', 0.04, 0.04, 1.22, 0, 2.66, 0.97, 'z', 20);
        [0.38, 1.6].forEach(sz => k.cyl('dark', 0.075, 0.075, 0.03, 0, 2.66, sz, 'z', 24).cyl('steel', 0.065, 0.065, 0.02, 0, 2.66, sz + 0.03, 'z', 24));
        k.box(C.frame, 0.36, 0.03, 0.62, 0, 2.555, 1.93);
        k.cyl(C.motor, 0.105, 0.105, 0.4, 0, 2.7, 1.92, 'z', 30).fins(C.motor, 24, 0.105, 0.024, 0.36, 0, 2.7, 1.92, 'z').lathe(C.motor, [[0.04, 0], [0.09, 0.03], [0.13, 0.05], [0.13, 0.08]], 0, 2.7, 1.66, 'z', 30);
        k.lathe('dark', [[0.132, 0], [0.132, 0.09], [0.115, 0.11], [0, 0.11]], 0, 2.7, 2.1, 'z', 30).cbox(C.motor, 0.13, 0.07, 0.14, 0, 2.86, 1.92, 0.01);
        [-1, 1].forEach(s => k.box(C.motor, 0.07, 0.06, 0.3, s * 0.11, 2.6, 1.92).cyl('bolt', 0.011, 0.011, 0.03, s * 0.13, 2.64, 1.8, 'y', 6));
        k.at();

        // 6. 爬梯與護籠（+X 側）
        [-0.2, 0.2].forEach(lz => {
            k.cyl('steel', 0.016, 0.016, 3.4, 1.96, 1.72, lz, 'y', 10);
            [0.35, 1.42, 2.44].forEach(by => k.box(C.frame, 0.12, 0.02, 0.03, 1.9, by, lz));
        });
        for (let i = 0; i < 13; i++) k.cyl('steel', 0.01, 0.01, 0.4, 1.96, 0.2 + i * 0.26, 0, 'z', 8);
        for (let h = 0; h < 5; h++) k.add('steel', new THREE.TorusGeometry(0.32, 0.011, 6, 24, Math.PI), 1.96, 1.75 + h * 0.4, 0, Q, 0, Q * -1);
        [-0.26, -0.14, 0, 0.14, 0.26].forEach(lz => k.cyl('steel', 0.008, 0.008, 1.6, 1.96 + Math.sqrt(0.1024 - lz * lz), 2.55, lz, 'y', 6));

        // 7. 檢修門（+X 側）
        k.at(1.76, 1.96, 1.05, Q);
        k.box(C.frame, 0.66, 0.86, 0.02, 0, 0, 0.005).box(C.wall, 0.6, 0.8, 0.03, 0, 0, 0.018).box('steel', 0.03, 0.14, 0.035, -0.23, 0, 0.045);
        [-0.28, 0.28].forEach(d => k.cyl('steel', 0.014, 0.014, 0.09, 0.31, d, 0.03, 'y', 10));
        k.at();

        // 8. 熱水進口、冷水出口、補水管、溢流管
        k.cyl(C.hot, 0.09, 0.09, 0.34, -1.88, 2.05, -0.55, 'x', 24).flange('dark', 0.19, 0.03, -1.76, 2.05, -0.55, 'x', 10).flange('dark', 0.145, 0.036, -2.05, 2.05, -0.55, 'x', 8);
        k.cyl('steel', 0.012, 0.012, 0.1, -1.9, 2.18, -0.55).cyl('steel', 0.024, 0.024, 0.04, -1.9, 2.24, -0.55);
        k.cyl(C.cold, 0.097, 0.097, 0.34, -1.88, 0.3, 0.55, 'x', 24).flange('dark', 0.2, 0.03, -1.88, 0.3, 0.55, 'x', 10).flange('dark', 0.15, 0.036, -2.05, 0.3, 0.55, 'x', 8);
        k.pipe('steel', 0.028, [[-1.6, 0.68, 1.3], [-2.02, 0.68, 1.3], [-2.02, 0.06, 1.3]], 0.08, 12).cyl('blue', 0.045, 0.045, 0.08, -2.02, 0.4, 1.3, 'y', 16).box('blue', 0.1, 0.016, 0.02, -2.08, 0.4, 1.3);
        k.pipe('grey', 0.04, [[-1.8, 0.42, 1.55], [-2.02, 0.42, 1.55], [-2.02, 0.06, 1.55]], 0.08, 12);

        // 9. 銘牌
        k.plate(`${name}   ${capacity}`, 1.5, 0.26, 0, 1.965, 1.775);
        k.done();

        // 10. 風扇轉子
        const rotor = new THREE.Group();
        rotor.position.set(0, 2.96, 0);
        const r = new Kit(rotor), blade = bladeGeo();
        r.cyl(C.gear, 0.2, 0.2, 0.03, 0, 0.035, 0, 'y', 32).cyl(C.gear, 0.2, 0.2, 0.03, 0, -0.035, 0, 'y', 32).head(C.gear, 0.11, 0.02, 0.05, 0, 0.05, 0, 'y', 24).boltRing(0.15, 14, 0.12, 0, 0, 0, 'y', 0.011);
        for (let i = 0; i < 7; i++) r.at(0, 0, 0, i / 7 * Math.PI * 2).cyl('steel', 0.032, 0.032, 0.16, 0, 0, 0.18, 'z', 14).add(C.blade, blade.clone(), 0, 0, 0);
        r.at().done();
        group.add(rotor);
        group.userData.fanRotator = rotor;

        group.userData.ports = { hotInlet: new THREE.Vector3(-2.05, 2.05, -0.55), coldOutlet: new THREE.Vector3(-2.05, 0.3, 0.55) };
        return group;
    }
    window.createCoolingTower = createCoolingTower;
})();
