/**
 * 端吸式離心水泵（數位孿生用，CHWP / CWP）
 * 馬達在 -Z、吸入口朝 +Z、吐出口朝上，軸心高 0.40
 * 零件用 digital-twin/fab_detail.js 的 Kit 依材質合併，接管座標見 group.userData.ports
 */
(function () {
    'use strict';
    const THREE = window.THREE;
    let MAT = null;
    function mats(std) {
        return MAT || (MAT = {
            chw: std(0x1d5fd6, 0.4, 0.36), cw: std(0x0b7a55, 0.4, 0.36), cast: std(0x4b5866, 0.5, 0.42), frame: std(0x2c3848, 0.5, 0.48),
            conc: std(0x828d99, 0.02, 0.9), brass: std(0xc9a24a, 0.85, 0.3)
        });
    }

    // 壓力表錶面
    function dial(ratio) {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d'), at = v => Math.PI * (0.75 + v * 1.5);
        g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
        g.lineWidth = 9; g.strokeStyle = '#22c55e'; g.beginPath(); g.arc(64, 64, 50, at(0.2), at(0.8)); g.stroke();
        g.strokeStyle = '#dc2626'; g.beginPath(); g.arc(64, 64, 50, at(0.85), at(1)); g.stroke();
        g.strokeStyle = '#0f172a';
        for (let i = 0; i <= 20; i++) {
            const a = at(i / 20), r = i % 5 ? 47 : 40;
            g.lineWidth = i % 5 ? 1.5 : 3; g.beginPath(); g.moveTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); g.stroke();
        }
        const a = at(ratio);
        g.lineWidth = 4; g.beginPath(); g.moveTo(64 - Math.cos(a) * 10, 64 - Math.sin(a) * 10); g.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); g.stroke();
        g.fillStyle = '#0f172a'; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill();
        g.font = '700 13px Arial'; g.textAlign = 'center'; g.fillText('bar', 64, 100);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshBasicMaterial({ map: t });
    }

    function createCentrifugalPump(options = {}) {
        const { x = 0, y = 0, z = 0, rotY = 0, name = 'CHWP-01', type = 'chwp', suctionPressureRatio = 0.35, dischargePressureRatio = 0.72 } = options;
        const { Kit, std } = window.FabDetail, C = mats(std), paint = type.toLowerCase().includes('chw') ? C.chw : C.cw;
        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'Pump', name, pumpType: type };
        const k = new Kit(group), H = 0.4;

        // 1. 混凝土慣性基座、彈簧避震器、槽鋼底架
        k.cbox(C.conc, 0.76, 0.085, 1.72, 0, 0.0675, -0.09, 0.012).box(C.frame, 0.78, 0.03, 1.74, 0, 0.045, -0.09);
        [-0.72, 0.54].forEach(sz => [-1, 1].forEach(s => {
            const sx = s * 0.46;
            k.box(C.frame, 0.12, 0.014, 0.16, sx, 0.007, sz).box(C.frame, 0.13, 0.014, 0.1, sx - s * 0.02, 0.128, sz).box(C.frame, 0.014, 0.09, 0.1, s * 0.392, 0.085, sz);
            for (let i = 0; i < 6; i++) k.ring('yellow', 0.034, 0.007, sx, 0.024 + i * 0.018, sz);
            k.cyl('bolt', 0.01, 0.01, 0.07, sx, 0.15, sz).cyl('bolt', 0.018, 0.018, 0.014, sx, 0.142, sz, 'y', 6);
            [-0.06, 0.06].forEach(d => k.cyl('bolt', 0.009, 0.009, 0.02, sx, 0.02, sz + d, 'y', 6));
        }));
        [-0.22, 0.22].forEach(bx => k.box('grey', 0.012, 0.05, 1.5, bx, 0.135, -0.1).box('grey', 0.08, 0.01, 1.5, bx, 0.155, -0.1));
        [-0.82, -0.2, 0.42, 0.62].forEach(bz => k.box('grey', 0.44, 0.04, 0.05, 0, 0.13, bz));
        [-0.8, -0.15, 0.6].forEach(bz => [-0.29, 0.29].forEach(bx => k.box('grey', 0.07, 0.01, 0.06, bx, 0.115, bz).cyl('bolt', 0.012, 0.012, 0.035, bx + Math.sign(bx) * 0.008, 0.13, bz, 'y', 6)));

        // 2. 全閉外扇馬達：縱向鰭片、端蓋、風罩、接線盒
        k.cyl(paint, 0.135, 0.135, 0.46, 0, H, -0.505, 'z', 36).fins(paint, 30, 0.135, 0.03, 0.42, 0, H, -0.505, 'z');
        k.lathe(paint, [[0.14, 0], [0.168, 0.005], [0.168, 0.035], [0.13, 0.045], [0.075, 0.07], [0.05, 0.075], [0.028, 0.075]], 0, H, -0.295, 'z', 36);
        k.boltRing(0.153, 8, 0.02, 0, H, -0.258, 'z', 0.008);
        k.lathe('dark', [[0.17, 0], [0.17, 0.1], [0.155, 0.125], [0.13, 0.13], [0, 0.13]], 0, H, -0.725, '-z', 36);
        [0.03, 0.055, 0.08, 0.105, 0.128].forEach(R => k.ring('grey', R, 0.0035, 0, H, -0.858, 'z'));
        for (let i = 0; i < 4; i++) k.box('grey', 0.26, 0.006, 0.006, 0, H, -0.858, 0, 0, i * Math.PI / 4);
        [-0.66, -0.36].forEach(fz => [-1, 1].forEach(s => {
            k.strut(paint, [s * 0.09, 0.31, fz], [s * 0.15, 0.17, fz], 0.05, 0.08).box(paint, 0.11, 0.02, 0.1, s * 0.18, 0.172, fz).cyl('bolt', 0.012, 0.012, 0.03, s * 0.21, 0.19, fz, 'y', 6);
        }));
        k.cbox(paint, 0.17, 0.09, 0.18, 0, 0.6, -0.54, 0.012).box('grey', 0.18, 0.012, 0.19, 0, 0.65, -0.54);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => k.cyl('bolt', 0.007, 0.007, 0.016, a * 0.075, 0.658, -0.54 + b * 0.08, 'y', 6));
        k.cyl('steel', 0.02, 0.02, 0.03, 0.1, 0.595, -0.54, 'x').pipe('black', 0.013, [[0.1, 0.595, -0.54], [0.31, 0.595, -0.54], [0.31, 0.115, -0.54]], 0.07, 10);
        k.ring('steel', 0.024, 0.007, 0, 0.6, -0.36, 'x').cyl('steel', 0.01, 0.01, 0.02, 0, 0.572, -0.36);
        k.box('steel', 0.004, 0.06, 0.1, 0.168, H, -0.48).box('steel', 0.004, 0.06, 0.1, -0.168, H, -0.48);

        // 3. 軸、聯軸器與網狀護罩
        k.cyl('steel', 0.022, 0.022, 0.22, 0, H, -0.15, 'z').cyl('dark', 0.048, 0.048, 0.045, 0, H, -0.182, 'z', 24).cyl('dark', 0.048, 0.048, 0.045, 0, H, -0.126, 'z', 24).cyl('red', 0.044, 0.044, 0.012, 0, H, -0.154, 'z', 24);
        [-0.222, -0.188, -0.154, -0.12, -0.086].forEach(gz => k.ring('yellow', 0.078, 0.0045, 0, H, gz, 'z'));
        for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; k.cyl('yellow', 0.0035, 0.0035, 0.14, Math.cos(a) * 0.078, H + Math.sin(a) * 0.078, -0.154, 'z', 5); }
        [-1, 1].forEach(s => k.box('yellow', 0.012, 0.18, 0.1, s * 0.07, 0.25, -0.154).box('yellow', 0.05, 0.01, 0.1, s * 0.09, 0.166, -0.154));

        // 4. 軸承座：加強肋、油位鏡、加油蓋
        k.lathe(C.cast, [[0.024, 0], [0.066, 0], [0.076, 0.012], [0.076, 0.15], [0.09, 0.18], [0.165, 0.225], [0.165, 0.255]], 0, H, -0.075, 'z', 36);
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; k.box(C.cast, 0.012, 0.05, 0.16, -Math.sin(a) * 0.095, H + Math.cos(a) * 0.095, 0.05, 0, 0, a); }
        k.boltRing(0.054, 6, 0.014, 0, H, -0.077, 'z', 0.006).cyl('steel', 0.02, 0.02, 0.016, 0.078, H - 0.012, 0.0, 'x').cyl('amber', 0.014, 0.014, 0.01, 0.087, H - 0.012, 0.0, 'x').cyl(C.brass, 0.013, 0.013, 0.03, 0, H + 0.085, 0.0);
        k.box(C.cast, 0.07, 0.17, 0.05, 0, 0.245, -0.03).box(C.cast, 0.2, 0.016, 0.08, 0, 0.168, -0.03);

        // 5. 蝸殼：截面漸擴、前後蓋、支腳、排水塞；出口彎回中心線
        k.scroll(C.cast, 0.09, 0.042, 0.07, 0, 5.9, 0, H, 0.27, 'z').cyl(C.cast, 0.15, 0.15, 0.13, 0, H, 0.27, 'z', 40);
        k.cyl(C.cast, 0.175, 0.175, 0.022, 0, H, 0.192, 'z', 40).boltRing(0.16, 12, 0.03, 0, H, 0.186, 'z', 0.008);
        k.cyl(C.cast, 0.155, 0.155, 0.022, 0, H, 0.342, 'z', 40).boltRing(0.138, 12, 0.03, 0, H, 0.35, 'z', 0.008);
        k.lathe(C.cast, [[0.12, 0], [0.105, 0.02], [0.086, 0.06], [0.084, 0.17]], 0, H, 0.352, 'z', 32);
        const neck = new THREE.CatmullRomCurve3([[0.16, 0.38], [0.16, 0.44], [0.115, 0.54], [0.03, 0.625], [0, 0.67], [0, 0.71]].map(p => new THREE.Vector3(p[0], p[1], 0.27)));
        k.add(C.cast, new THREE.TubeGeometry(neck, 26, 0.071, 22, false), 0, 0, 0);
        [-1, 1].forEach(s => k.strut(C.cast, [s * 0.09, 0.27, 0.27], [s * 0.15, 0.17, 0.27], 0.05, 0.1).box(C.cast, 0.11, 0.02, 0.13, s * 0.18, 0.172, 0.27).cyl('bolt', 0.012, 0.012, 0.03, s * 0.21, 0.19, 0.27, 'y', 6));
        k.cyl(C.brass, 0.013, 0.013, 0.04, 0, 0.17, 0.3).cyl(C.brass, 0.011, 0.011, 0.03, -0.1, 0.59, 0.27);

        // 6. 吸入 / 吐出漸擴短管與法蘭
        k.flange('grey', 0.125, 0.022, 0, H, 0.519, 'z', 8, 0.01).flange('grey', 0.128, 0.022, 0, H, 0.542, 'z', 8, 0.01).lathe(C.cast, [[0.084, 0], [0.102, 0.08]], 0, H, 0.55, 'z', 32).flange('grey', 0.14, 0.036, 0, H, 0.652, 'z', 8, 0.012);
        k.flange('grey', 0.115, 0.022, 0, 0.712, 0.27, 'y', 8, 0.01).flange('grey', 0.118, 0.022, 0, 0.735, 0.27, 'y', 8, 0.01).lathe(C.cast, [[0.073, 0], [0.073, 0.05], [0.098, 0.18]], 0, 0.745, 0.27, 'y', 32).flange('grey', 0.135, 0.036, 0, 0.942, 0.27, 'y', 8, 0.012);

        // 7. 壓力表：考克閥、虹吸環、錶頭（朝走道側）
        [[-0.1, H, 0.6, -1, suctionPressureRatio], [-0.085, 0.84, 0.27, -1, dischargePressureRatio]].forEach(([gx, gy, gz, s, ratio]) => {
            k.cyl(C.brass, 0.008, 0.008, 0.08, gx + s * 0.03, gy, gz, 'x', 10).cyl(C.brass, 0.008, 0.008, 0.09, gx + s * 0.07, gy + 0.04, gz, 'y', 10).cyl(C.brass, 0.014, 0.014, 0.024, gx + s * 0.07, gy + 0.025, gz).box('red', 0.008, 0.008, 0.045, gx + s * 0.07, gy + 0.03, gz - 0.02);
            k.cyl('steel', 0.048, 0.048, 0.026, gx + s * 0.07, gy + 0.125, gz, 'z', 28).ring('steel', 0.046, 0.005, gx + s * 0.07, gy + 0.125, gz - 0.014, 'z');
            const face = new THREE.Mesh(new THREE.CircleGeometry(0.043, 28), dial(ratio));
            face.position.set(gx + s * 0.07, gy + 0.125, gz - 0.0145);
            face.rotation.y = Math.PI;
            group.add(face);
        });

        // 8. 設備編號牌
        [-1, 1].forEach(s => k.at(s * 0.393, 0.075, -0.1, s * Math.PI / 2).plate(name, 0.34, 0.06, 0, 0, 0));
        k.at().done();

        group.userData.ports = { suction: new THREE.Vector3(0, H, 0.67), discharge: new THREE.Vector3(0, 0.96, 0.27) };
        return group;
    }
    window.createCentrifugalPump = createCentrifugalPump;
})();
