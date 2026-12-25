/**
 * 水冷離心式冰機（數位孿生用）
 * 蒸發器在 -Z、冷凝器在 +Z；冰水接管在 -X 端、冷卻水接管在 +X 端
 * 零件用 digital-twin/fab_detail.js 的 Kit 依材質合併，接管座標見 group.userData.ports
 */
(function () {
    'use strict';
    const THREE = window.THREE;
    let MAT = null;
    function mats(std) {
        return MAT || (MAT = {
            evap: std(0x0f5580, 0.12, 0.62), cond: std(0x0b6b4f, 0.12, 0.62), box: std(0x0284c7, 0.45, 0.34), cast: std(0x56636f, 0.5, 0.42),
            frame: std(0x2c3848, 0.5, 0.48), motor: std(0x2f3f86, 0.5, 0.36), tank: std(0x3b4757, 0.5, 0.4), brass: std(0xc9a24a, 0.85, 0.3),
            chwS: std(0x1d4ed8, 0.6, 0.3), chwR: std(0x38bdf8, 0.6, 0.3), cwS: std(0x15803d, 0.6, 0.3), cwR: std(0x22c55e, 0.6, 0.3)
        });
    }

    function createWaterCooledChiller(options = {}) {
        const { x = 0, y = 0, z = 0, rotY = 0, name = 'CH-01 (800 RT)', cop = 6.2, load = 75.5, chws = 7, chwr = 12, cws = 32, cwr = 37 } = options;
        const { Kit, std } = window.FabDetail, C = mats(std);
        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'Chiller', name };
        const k = new Kit(group);

        // 1. 底座：H 型鋼、橫樑、防振墊與地腳螺栓
        [-0.54, 0.54].forEach(bz => {
            k.box(C.frame, 3.0, 0.09, 0.02, 0, 0.1, bz).box(C.frame, 3.0, 0.018, 0.12, 0, 0.152, bz).box(C.frame, 3.0, 0.018, 0.12, 0, 0.05, bz);
            [-1.4, -0.48, 0.48, 1.4].forEach(bx => {
                k.box('black', 0.2, 0.026, 0.2, bx, 0.013, bz).box('steel', 0.18, 0.014, 0.18, bx, 0.033, bz);
                [-0.07, 0.07].forEach(d => k.cyl('bolt', 0.013, 0.013, 0.05, bx + d, 0.06, bz + Math.sign(bz) * 0.075, 'y', 6));
                k.box(C.frame, 0.014, 0.09, 0.11, bx, 0.1, bz);
            });
        });
        [-1.3, -0.45, 0.45, 1.3].forEach(bx => k.box(C.frame, 0.08, 0.09, 1.06, bx, 0.1, 0));

        // 2. 殼管式熱交換器：保溫筒身、管板、水室、螺栓、鞍座
        const vessel = (vy, vz, R, mat) => {
            const out = Math.sign(vz);
            k.cyl(mat, R, R, 2.46, 0, vy, vz, 'x', 48);
            [-1.1, -0.55, 0, 0.55, 1.1].forEach(s => k.cyl('steel', R + 0.004, R + 0.004, 0.022, s, vy, vz, 'x', 48));
            k.box('steel', 2.4, 0.02, 0.006, 0, vy, vz + out * (R + 0.002));
            [-0.82, 0.82].forEach(s => {
                k.cyl(C.frame, R + 0.012, R + 0.012, 0.13, s, vy, vz, 'x', 48);
                k.box(C.frame, 0.1, 0.18, 0.56, s, 0.24, vz);
                [-0.22, 0, 0.22].forEach(d => k.box(C.frame, 0.2, 0.16, 0.016, s, 0.23, vz + d));
            });
            [-1, 1].forEach(e => {
                const ax = e > 0 ? 'x' : '-x';
                k.cyl(C.frame, R + 0.07, R + 0.07, 0.05, e * 1.255, vy, vz, 'x', 48);
                k.cyl('gap', R + 0.05, R + 0.05, 0.012, e * 1.286, vy, vz, 'x', 48);
                k.cyl(C.box, R + 0.07, R + 0.07, 0.045, e * 1.314, vy, vz, 'x', 48);
                k.boltRing(R + 0.04, 26, 0.17, e * 1.285, vy, vz, 'x', 0.013);
                k.head(C.box, R, 0.09, 0.15, e * 1.334, vy, vz, ax, 44);
                k.box(C.frame, 0.05, 0.3, 0.5, e * 1.255, 0.28, vz);
                // 水室開門鉸鏈、吊環、排氣與排水閥
                [-0.13, 0.13].forEach(d => k.box(C.frame, 0.1, 0.05, 0.05, e * 1.29, vy + d, vz + out * (R + 0.085)));
                k.cyl('steel', 0.014, 0.014, 0.38, e * 1.29, vy, vz + out * (R + 0.1));
                k.ring('steel', 0.032, 0.009, e * 1.39, vy + R + 0.03, vz, 'z');
                k.cyl(C.brass, 0.014, 0.014, 0.09, e * 1.4, vy - R - 0.03, vz).box('yellow', 0.07, 0.01, 0.018, e * 1.42, vy - R - 0.04, vz + 0.03);
            });
        };
        vessel(0.57, -0.45, 0.39, C.evap);
        vessel(0.62, 0.45, 0.44, C.cond);

        // 3. 接管短管與法蘭
        [[-1, 0.42, -0.45, C.chwR, 1.82], [-1, 0.72, -0.45, C.chwS, 1.82], [1, 0.44, 0.45, C.cwS, 1.85], [1, 0.8, 0.45, C.cwR, 1.85]].forEach(([e, ny, nz, mat, end]) => {
            k.cyl(mat, 0.095, 0.095, end - 1.42, e * (end + 1.42) / 2, ny, nz, 'x', 24);
            k.ring(mat, 0.1, 0.014, e * 1.555, ny, nz, 'x');
            k.flange('dark', 0.16, 0.04, e * end, ny, nz, 'x', 8, 0.013);
            k.cyl('steel', 0.01, 0.01, 0.09, e * 1.68, ny + 0.13, nz).cyl('dark', 0.022, 0.022, 0.05, e * 1.68, ny + 0.19, nz);   // 溫度感測器
        });

        // 4. 安全閥、視窗、冷媒充填閥
        [[0.92, 1.06, 0.45], [0.74, 1.06, 0.45], [0.86, 0.96, -0.45]].forEach(([vx, vy, vz]) => {
            k.cyl(C.brass, 0.018, 0.018, 0.08, vx, vy + 0.03, vz).cyl(C.brass, 0.03, 0.024, 0.07, vx, vy + 0.1, vz).cyl('red', 0.02, 0.026, 0.04, vx, vy + 0.155, vz);
            k.cyl('steel', 0.014, 0.014, 0.08, vx + 0.05, vy + 0.1, vz, 'x');
        });
        [0.6, 0.85].forEach(sx => k.cyl('steel', 0.05, 0.05, 0.05, sx, 0.72, 0.89, 'z').cyl('glass', 0.034, 0.034, 0.012, sx, 0.72, 0.922, 'z').boltRing(0.041, 6, 0.012, sx, 0.72, 0.918, 'z', 0.005));
        k.cyl(C.brass, 0.016, 0.016, 0.1, 0.4, 0.5, 0.9, 'z').cyl('red', 0.026, 0.026, 0.02, 0.4, 0.5, 0.955, 'z');

        // 5. 驅動列機架：由兩個筒身斜撐
        [-0.17, 0.17].forEach(rz => {
            k.box(C.frame, 2.15, 0.07, 0.014, 0.36, 1.3, rz).box(C.frame, 2.15, 0.014, 0.08, 0.36, 1.336, rz).box(C.frame, 2.15, 0.014, 0.08, 0.36, 1.264, rz);
            [-0.66, 0.35, 1.12].forEach(lx => {
                const s = Math.sign(rz), top = s > 0 ? 1.06 : 0.96;
                k.strut(C.frame, [lx, top, s * 0.44], [lx, 1.27, s * 0.18], 0.09, 0.05).box(C.frame, 0.2, 0.025, 0.2, lx, top + 0.01, s * 0.44);
            });
        });
        [-0.66, 0.35, 0.8, 1.38].forEach(lx => k.box(C.frame, 0.07, 0.06, 0.34, lx, 1.3, 0));

        // 6. 經濟器（中間壓力閃氣筒）與冷媒液管
        k.cyl(C.tank, 0.13, 0.13, 1.1, 0.42, 1.08, 0, 'x', 32).head(C.tank, 0.13, 0.01, 0.05, 0.97, 1.08, 0, 'x').head(C.tank, 0.13, 0.01, 0.05, -0.13, 1.08, 0, '-x');
        [0.05, 0.8].forEach(sx => k.cyl('steel', 0.134, 0.134, 0.03, sx, 1.08, 0, 'x', 32).cyl('steel', 0.01, 0.01, 0.1, sx, 1.25, 0));
        k.pipe('copper', 0.03, [[-0.15, 1.08, 0], [-0.5, 1.08, 0], [-0.5, 1.08, 0.2], [-0.5, 0.95, 0.2]], 0.07, 12).pipe('copper', 0.03, [[0.98, 1.08, 0], [1.13, 1.08, 0], [1.13, 1.08, -0.2], [1.13, 0.85, -0.2]], 0.07, 12);
        k.cbox(C.brass, 0.08, 0.08, 0.08, -0.3, 1.08, 0, 0.015).cyl('blue', 0.035, 0.035, 0.09, -0.3, 1.165, 0);   // 電子膨脹閥
        k.pipe('copper', 0.024, [[0.22, 1.2, 0], [0.22, 1.42, 0]], 0.05, 10);

        // 7. 吸氣彎管 → 進口導葉 → 蝸殼 → 排氣管
        k.pipe(C.cast, 0.135, [[-1.0, 0.92, -0.45], [-1.0, 1.65, -0.45], [-1.0, 1.65, 0], [-0.7, 1.65, 0]], 0.2, 28);
        k.flange('grey', 0.21, 0.04, -1.0, 0.985, -0.45, 'y', 12).flange('grey', 0.21, 0.035, -1.0, 1.4, -0.45, 'y', 12).flange('grey', 0.21, 0.04, -0.74, 1.65, 0, 'x', 12);
        k.lathe(C.cast, [[0.165, 0], [0.165, 0.13], [0.21, 0.19], [0.29, 0.25], [0.29, 0.3], [0.2, 0.34]], -0.72, 1.65, 0, 'x', 40);
        k.boltRing(0.262, 14, 0.03, -0.462, 1.65, 0, 'x', 0.012);
        k.cbox(C.motor, 0.13, 0.12, 0.13, -0.64, 1.88, 0.0, 0.015).cyl('steel', 0.016, 0.016, 0.08, -0.64, 1.82, 0).strut('steel', [-0.64, 1.86, 0.08], [-0.6, 1.7, 0.17], 0.014);
        k.scroll(C.cast, 0.2, 0.05, 0.1, Math.PI / 2, 5.9, -0.34, 1.65, 0, 'x');
        k.pipe(C.cast, 0.1, [[-0.34, 1.95, -0.02], [-0.34, 1.95, 0.45], [-0.34, 1.35, 0.45]], 0.18, 26);
        k.flange('grey', 0.155, 0.045, -0.34, 1.95, 0.14, 'z', 10).lathe(C.cast, [[0.175, 0], [0.165, 0.05], [0.1, 0.28]], -0.34, 1.08, 0.45, 'y', 32);
        k.flange('grey', 0.16, 0.035, -0.34, 1.4, 0.45, 'y', 10).flange('grey', 0.235, 0.04, -0.34, 1.085, 0.45, 'y', 14);

        // 8. 增速齒輪箱：鑄件加強肋、油槽、軸承蓋
        k.lathe(C.cast, [[0.29, 0], [0.29, 0.05], [0.25, 0.07], [0.25, 0.34], [0.285, 0.36], [0.285, 0.4], [0.16, 0.44], [0.12, 0.5]], -0.29, 1.65, 0, 'x', 40);
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.box(C.cast, 0.28, 0.03, 0.018, -0.08, 1.65 + Math.cos(a) * 0.258, Math.sin(a) * 0.258, a, 0, 0); }
        k.boltRing(0.268, 16, 0.07, 0.09, 1.65, 0, 'x', 0.011);
        k.cbox(C.cast, 0.36, 0.16, 0.42, -0.08, 1.42, 0, 0.02).cyl('steel', 0.035, 0.035, 0.02, -0.02, 1.43, 0.218, 'z').cyl('amber', 0.025, 0.025, 0.012, -0.02, 1.43, 0.228, 'z');
        // 聯軸器護罩
        k.cyl('yellow', 0.135, 0.135, 0.19, 0.29, 1.65, 0, 'x', 28).ring('yellow', 0.137, 0.008, 0.215, 1.65, 0, 'x').ring('yellow', 0.137, 0.008, 0.375, 1.65, 0, 'x');

        // 9. 高壓馬達
        k.cyl(C.motor, 0.205, 0.205, 0.92, 0.88, 1.65, 0, 'x', 40).fins(C.motor, 34, 0.205, 0.036, 0.84, 0.88, 1.65, 0, 'x');
        k.lathe(C.motor, [[0.12, 0], [0.2, 0.03], [0.245, 0.04], [0.245, 0.09], [0.2, 0.1]], 0.37, 1.65, 0, 'x', 36);
        k.lathe(C.motor, [[0.2, 0], [0.245, 0.01], [0.245, 0.06], [0.2, 0.08]], 1.3, 1.65, 0, 'x', 36);
        k.lathe('dark', [[0.235, 0], [0.235, 0.1], [0.21, 0.125], [0, 0.125]], 1.37, 1.65, 0, 'x', 36);
        [0.05, 0.095, 0.14, 0.185].forEach(R => k.ring('steel', R, 0.005, 1.5, 1.65, 0, 'x'));
        for (let i = 0; i < 6; i++) k.box('steel', 0.006, 0.38, 0.008, 1.5, 1.65, 0, i * Math.PI / 6, 0, 0);
        k.boltRing(0.225, 8, 0.02, 0.36, 1.65, 0, 'x', 0.011);
        [0.56, 1.2].forEach(fx => [-1, 1].forEach(s => {
            k.box(C.motor, 0.16, 0.16, 0.05, fx, 1.44, s * 0.16).box(C.motor, 0.18, 0.025, 0.12, fx, 1.357, s * 0.18);
            k.cyl('bolt', 0.014, 0.014, 0.04, fx - 0.06, 1.38, s * 0.21, 'y', 6).cyl('bolt', 0.014, 0.014, 0.04, fx + 0.06, 1.38, s * 0.21, 'y', 6);
        }));
        [0.55, 1.22].forEach(ex => k.ring('steel', 0.035, 0.01, ex, 1.925, 0, 'x').cyl('steel', 0.016, 0.016, 0.03, ex, 1.885, 0));
        k.cbox('grey', 0.32, 0.17, 0.22, 0.88, 1.96, 0, 0.02).box('dark', 0.34, 0.014, 0.24, 0.88, 2.05, 0);
        [[-0.13, -0.08], [0.13, -0.08], [-0.13, 0.08], [0.13, 0.08]].forEach(([a, b]) => k.cyl('bolt', 0.01, 0.01, 0.02, 0.88 + a, 2.06, b, 'y', 6));
        [0.8, 0.95].forEach(cx => k.cyl('steel', 0.03, 0.03, 0.04, cx, 1.96, 0.125, 'z').pipe('black', 0.02, [[cx, 1.96, 0.12], [cx, 1.96, 0.72], [cx, 1.05, 0.72], [cx - 0.82, 1.05, 0.72], [cx - 0.82, 1.05, 0.92]], 0.09, 10));

        // 10. 油系統：油槽、油泵、過濾器、板式油冷卻器與銅管
        k.cyl(C.tank, 0.14, 0.14, 0.56, -0.35, 0.66, -1.05, 'y', 32).head(C.tank, 0.14, 0.02, 0.06, -0.35, 0.94, -1.05, 'y').head(C.tank, 0.14, 0.02, 0.06, -0.35, 0.38, -1.05, '-y');
        [0.48, 0.84].forEach(ty => k.cyl('steel', 0.145, 0.145, 0.03, -0.35, ty, -1.05, 'y', 32).box(C.frame, 0.12, 0.04, 0.22, -0.35, ty, -0.88));
        k.cyl(C.motor, 0.07, 0.07, 0.17, -0.35, 1.1, -1.05, 'y', 24).cyl('dark', 0.074, 0.074, 0.05, -0.35, 1.2, -1.05, 'y', 24).ring('steel', 0.075, 0.008, -0.35, 1.03, -1.05);
        k.cyl('glass', 0.012, 0.012, 0.3, -0.35, 0.66, -1.215).cyl('steel', 0.02, 0.02, 0.04, -0.35, 0.82, -1.21).cyl('steel', 0.02, 0.02, 0.04, -0.35, 0.5, -1.21);
        k.cyl('blue', 0.055, 0.055, 0.24, 0.0, 0.78, -1.02, 'y', 24).cyl('steel', 0.06, 0.06, 0.04, 0.0, 0.92, -1.02, 'y', 24).box(C.frame, 0.07, 0.05, 0.16, 0.0, 0.92, -0.92);
        for (let i = 0; i < 9; i++) k.box(i % 8 ? 'grey' : 'dark', i % 8 ? 0.014 : 0.022, 0.38, 0.13, 0.28 + i * 0.019, 0.62, -0.99);
        k.box(C.frame, 0.12, 0.04, 0.16, 0.355, 0.7, -0.9);
        k.pipe('copper', 0.016, [[-0.21, 0.6, -1.05], [-0.1, 0.6, -1.05], [-0.1, 0.92, -1.05], [0.0, 0.92, -1.05]], 0.04, 10).pipe('copper', 0.016, [[0.05, 0.92, -1.02], [0.2, 0.92, -1.02], [0.2, 0.76, -1.02], [0.29, 0.76, -1.02]], 0.04, 10);
        k.pipe('copper', 0.018, [[0.43, 0.76, -1.0], [0.55, 0.76, -1.0], [0.55, 1.45, -1.0], [-0.02, 1.45, -1.0], [-0.02, 1.45, -0.2]], 0.07, 10).pipe('copper', 0.018, [[-0.16, 1.4, -0.2], [-0.16, 1.4, -0.95], [-0.16, 0.8, -0.95], [-0.22, 0.8, -1.02]], 0.05, 10);

        // 11. 控制盤
        k.cbox('dark', 0.72, 0.84, 0.15, -0.3, 1.0, 0.975, 0.02).box('gap', 0.66, 0.78, 0.006, -0.3, 1.0, 1.052).box('dark', 0.645, 0.765, 0.012, -0.3, 1.0, 1.055);
        k.box('black', 0.49, 0.28, 0.014, -0.3, 1.11, 1.064).box('steel', 0.02, 0.15, 0.025, -0.02, 0.82, 1.07);
        [1.25, 0.75].forEach(hy => k.cyl('steel', 0.012, 0.012, 0.08, -0.662, hy, 1.045));
        k.vent(-0.3, 0.74, 0.34, 0.16, 1.062).cyl('yellow', 0.042, 0.042, 0.008, -0.1, 1.32, 1.066, 'z').cyl('red', 0.026, 0.03, 0.035, -0.1, 1.32, 1.085, 'z');
        [-0.55, -0.05].forEach(bx => k.box(C.frame, 0.05, 0.05, 0.16, bx, 0.78, 0.86).box(C.frame, 0.045, 0.55, 0.045, bx, 0.33, 0.95).box(C.frame, 0.12, 0.018, 0.4, bx, 0.06, 0.77));
        k.cbox('dark', 0.44, 0.3, 0.12, -0.3, 0.38, 0.965, 0.015).vent(-0.3, 0.38, 0.34, 0.2, 1.03);
        k.plate(name.toUpperCase(), 0.9, 0.12, 0.6, 0.33, 0.925).box('steel', 0.94, 0.15, 0.012, 0.6, 0.33, 0.915);
        [0.25, 0.95].forEach(bx => k.box('steel', 0.03, 0.03, 0.14, bx, 0.33, 0.85));
        k.done();

        // 螢幕：experience.js 以 512×256 的畫布尺寸辨識並即時更新
        const cv = document.createElement('canvas');
        cv.width = 512; cv.height = 256;
        const g = cv.getContext('2d');
        g.fillStyle = '#04101f'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#0c4a6e'; g.fillRect(0, 0, 512, 44);
        g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.fillText('CHILLER CONTROL', 16, 30);
        g.font = 'bold 28px monospace'; g.fillStyle = '#38bdf8'; g.fillText(`CHW  ${chws.toFixed(1)} / ${chwr.toFixed(1)}°C`, 20, 95);
        g.fillStyle = '#4ade80'; g.fillText(`CW   ${cws.toFixed(1)} / ${cwr.toFixed(1)}°C`, 20, 142);
        g.fillStyle = '#e2e8f0'; g.fillText(`COP ${cop.toFixed(2)}   ${load.toFixed(0)}%`, 20, 190);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.24), new THREE.MeshBasicMaterial({ map: tex }));
        screen.position.set(-0.3, 1.11, 1.073);
        group.add(screen);
        const led = new THREE.SphereGeometry(0.014, 10, 8);
        [[-0.52, 0x22c55e], [-0.44, 0x22c55e], [-0.36, 0xfbbf24], [-0.28, 0x22c55e]].forEach(([lx, c]) => {
            const m = new THREE.Mesh(led, new THREE.MeshBasicMaterial({ color: c }));
            m.position.set(lx, 1.32, 1.064);
            group.add(m);
        });

        group.userData.ports = {
            chwReturn: new THREE.Vector3(-1.82, 0.42, -0.45), chwSupply: new THREE.Vector3(-1.82, 0.72, -0.45),
            cwSupply: new THREE.Vector3(1.85, 0.44, 0.45), cwReturn: new THREE.Vector3(1.85, 0.8, 0.45)
        };
        return group;
    }
    window.createWaterCooledChiller = createWaterCooledChiller;
})();
