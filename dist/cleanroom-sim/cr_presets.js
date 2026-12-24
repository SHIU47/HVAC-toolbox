/* 顧問設計範本：ISO 5 晶圓廠 / ISO 6 封裝測試 / ISO 7 SMT 電子組裝
 * 座標：CAD x → 3D x，CAD y → 3D z，單位 mm。
 * 依賴：App、CAD（無塵室氣流模擬.html）
 */
(function () {
    'use strict';
    let _id = 0;
    const nid = () => Date.now() * 10 + (_id++);

    const shaft = (x, d, w = 2000) => ({ id: nid(), type: 'shaft', layer: 'subfab', x, y: 0, w, d, col: '#64748b' });
    const dcc = (x, d, h) => ({ id: nid(), type: 'dcc', layer: 'subfab', x, y: 0, w: 800, d, h, col: '#06b6d4', dccLoc: 'subfab' });
    // 側牆回風：DCC 立於上夾層 (靜壓層)、回風夾道頂部出口之室內側邊緣；回風自夾道上升後橫向穿越盤管，
    // 位置落在夾道投影範圍內，不與 FFU 重疊；盤管上方以擋板封閉
    const dccC = (x, d, h, t = 400) => ({ id: nid(), type: 'dcc', layer: 'subfab', x, y: 0, w: t, d, h, col: '#06b6d4', dccLoc: 'chase' });
    const pillar = (x, y) => ({ id: nid(), type: 'pillar', layer: 'room', x, y, w: 800, d: 800, col: '#94a3b8', label: 'COL', h: 0 });
    const tool = (model, label, x, y, w, d, h, heat, face) =>
        ({ id: nid(), type: 'mach', layer: 'room', x, y, w, d, h, col: '#22c55e', heat, heatPos: 'whole', model, face, label });
    const mau = (x, y, w, d, cmh, ductH) => ({ id: nid(), type: 'mau', layer: 'ceiling', x, y, w, d, col: '#f97316', label: 'MAU', h: 0, dccLoc: null,
        mauCMH: cmh, outletW: 600, outletD: 600, outletDir: 'down', spacingMode: 'auto', spacing: 2000, ductH, ductType: 'main', hasOutlets: false });
    const exh = (x, y, w, d, cmh, ductH, extra) => Object.assign({ id: nid(), type: 'exhaust', layer: 'subfab', x, y, w, d, col: '#10b981', label: 'EXH', h: 0, dccLoc: null,
        exhCMH: cmh, inletW: 600, inletD: 600, inletDir: 'up', spacingMode: 'auto', spacing: 2000, ductH, ductType: 'main', hasOutlets: false }, extra || {});

    // FFU 分區佈置：weight(x,y) 為相對需求，縮放至目標覆蓋率後以誤差擴散決定性擺放
    function placeFFU(W, D, objs, weight, targetCov) {
        const f = 1200, cols = Math.floor(W / f), rows = Math.floor(D / f);
        const x0 = -(cols * f) / 2 + f / 2, y0 = -(rows * f) / 2 + f / 2;
        const excl = objs.filter(o => o.type === 'shaft' || o.type === 'pillar');
        const cells = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const cx = x0 + c * f, cy = y0 + r * f;
            const hit = excl.some(s => cx - f / 2 < s.x + s.w / 2 && cx + f / 2 > s.x - s.w / 2 && cy - f / 2 < s.y + s.d / 2 && cy + f / 2 > s.y - s.d / 2);
            if (!hit) cells.push({ r, c, cx, cy, w: weight(cx, cy) });
        }
        const want = targetCov / 100 * cols * rows;
        let lo = 0, hi = 50;
        for (let i = 0; i < 40; i++) {
            const s = (lo + hi) / 2;
            if (cells.reduce((a, e) => a + Math.min(1, s * e.w), 0) < want) lo = s; else hi = s;
        }
        const s = (lo + hi) / 2; let acc = 0, lastR = -1;
        cells.forEach(e => {
            if (e.r !== lastR) { acc = (e.r % 2) * 0.5; lastR = e.r; }
            acc += Math.min(1, s * e.w);
            if (acc >= 1 - 1e-9) { acc -= 1; objs.push({ id: nid(), type: 'ffu', layer: 'ceiling', x: e.cx, y: e.cy, w: f, d: f, col: '#60a5fa' }); }
        });
    }

    // ---------------------------------------------------------------- ISO 5 · 12 吋晶圓廠
    function fab5() {
        const W = 42000, D = 30000, H = { u: 3000, r: 4000, f: 900, s: 4500 };
        const o = [shaft(-20000, 26000), shaft(20000, 26000), dcc(-18600, 26000, 3400), dcc(18600, 26000, 3400)];
        [-6300, 6300].forEach(x => [-7200, 7200].forEach(y => o.push(pillar(x, y))));
        const B = [-12600, 0, 12600], rowW = 3400, off = 3200;
        // Bay 1 黃光區
        [[-9600, 4400], [-3600, 4400], [2400, 4400]].forEach(([y, d], i) => o.push(tool('litho', `曝光機 L${i + 1}`, B[0] - off, y, rowW, d, 2800, 30, 'e')));
        o.push(tool('metrology', '量測 M1', B[0] - off, 8400, rowW, 3000, 2000, 20, 'e'));
        [[-7200, 4400], [0, 4400]].forEach(([y, d], i) => o.push(tool('litho', `曝光機 L${i + 4}`, B[0] + off, y, rowW, d, 2800, 30, 'w')));
        o.push(tool('metrology', '量測 M2', B[0] + off, 7200, rowW, 3000, 2000, 20, 'w'));
        // Bay 2 蝕刻 / 薄膜
        [-8400, -2800, 2800, 8400].forEach((y, i) => {
            o.push(tool('etch', `蝕刻 E${i + 1}`, B[1] - off, y, rowW, 4600, 2900, 35, 'e'));
            o.push(tool('cvd', `CVD C${i + 1}`, B[1] + off, y, rowW, 4600, 2900, 35, 'w'));
        });
        // Bay 3 擴散 / 濕製程
        [-9600, -5400, -1200].forEach((y, i) => o.push(tool('furnace', `爐管 F${i + 1}`, B[2] - off, y, rowW, 3600, 3300, 50, 'e')));
        o.push(tool('metrology', '量測 M3', B[2] - off, 3600, rowW, 3000, 2000, 20, 'e'));
        o.push(tool('furnace', '爐管 F4', B[2] - off, 8800, rowW, 3600, 3300, 50, 'e'));
        o.push(tool('wet_bench', '濕式清洗 W1', B[2] + off, -8400, rowW, 6000, 2400, 20, 'w'));
        o.push(tool('wet_bench', '濕式清洗 W2', B[2] + off, -1200, rowW, 6000, 2400, 20, 'w'));
        o.push(tool('stocker', 'Stocker', B[2] + off, 7800, rowW, 5000, 3800, 8, 'w'));
        const inBay = x => B.some(b => Math.abs(x - b) < off + rowW / 2);
        placeFFU(W, D, o, (x) => inBay(x) ? 1.0 : 0.25, 75);
        o.push(mau(0, -13800, 34000, 1600, 30000, 900));
        o.push(exh(0, 13800, 34000, 1000, 25000, 700));
        const people = [];
        B.forEach((b, i) => {
            people.push({ x: b, z: -6000 + i * 2500, walk: [b - 300, -11000, b + 300, 11000] });
            people.push({ x: b - 900, z: 3000 - i * 2000, rot: -Math.PI / 2 });
        });
        people.push({ x: -4800 + 900, z: -12800, walk: [-15000, -12800, 15000, -12800] }, { x: 9000, z: 12800, rot: Math.PI });
        const decor = {
            people,
            oht: [
                ...B.map(b => ({ rect: [b - 1000, -12200, b + 1000, 12200], drop: 450, cars: 3 })),
                { rect: [-14600, -13900, 14600, -13100], drop: 450, cars: 4 }
            ],
            labels: [
                { text: 'BAY 1 · 黃光 LITHO', x: B[0], y: 3500, z: 13200 },
                { text: 'BAY 2 · 蝕刻 / 薄膜 ETCH·CVD', x: B[1], y: 3500, z: 13200 },
                { text: 'BAY 3 · 擴散 / 濕製程 DIFF·WET', x: B[2], y: 3500, z: 13200 }
            ]
        };
        return { W, D, H, objs: o, vel: 0.45, ratio: 25, decor, cutY: 0, name: 'ISO 5 · 12 吋晶圓廠' };
    }

    // ---------------------------------------------------------------- ISO 6 · 封裝測試廠
    function test6() {
        // 無高架地板：側牆低位回風。房寬 36 m，兩側夾道 + 中央回風夾道（測試區/封裝區分界）控制回風距離 ≤ 9 m
        const W = 36000, D = 24000, H = { u: 2200, r: 3600, f: 0, s: 0 };
        const o = [shaft(-17000, 20000), shaft(17000, 20000), shaft(0, 16000, 2400),
            dccC(-16200, 18000, 1200), dccC(16200, 18000, 1200), dccC(-1050, 14000, 1200, 300), dccC(1050, 14000, 1200, 300)];
        // 西側測試區：ATE 測試機 + 分選機（主體 PCW 水冷，散入室內顯熱約 22%）
        let n = 1;
        [[-8400, 's'], [-4200, 'n'], [1200, 's'], [5400, 'n']].forEach(([y, face]) =>
            [-13300, -10100, -6900, -3700].forEach(x => o.push(tool('ate_cell', `ATE T${n++}`, x, y, 2800, 1800, 1900, 22, face))));
        // 回風口前保留 ≥ 1.2 m 淨空
        [-13300, -10100, -6900, -3700].forEach((x, i) => o.push(tool('burnin', `預燒爐 B${i + 1}`, x, 10600, 2800, 1600, 2000, 35, 'n')));
        // 東側封裝區
        [[5300, -9600, 's'], [5300, -6400, 'n'], [11700, -9600, 's'], [11700, -6400, 'n']].forEach(([x, y, face], i) =>
            o.push(tool('bonder_row', `打線 WB${i + 1}`, x, y, 6000, 1200, 1800, 25, face)));
        [3700, 6900, 10100, 13300].forEach((x, i) => o.push(tool('molding', `封膠 MD${i + 1}`, x, -1500, 3000, 1800, 2100, 35, 'n')));
        [3600, 6800, 10000, 13200].forEach((x, i) => {
            o.push(tool('pack_bench', `包裝 P${i * 2 + 1}`, x, 3500, 2400, 900, 900, 10, 's'));
            o.push(tool('pack_bench', `包裝 P${i * 2 + 2}`, x, 6000, 2400, 900, 900, 10, 'n'));
        });
        [4000, 7000, 10000, 13000].forEach((x, i) => o.push(tool('storage_rack', `防潮櫃 S${i + 1}`, x, 10600, 1800, 700, 2000, 0, 'n')));
        // 人員走道 70%、機台上方 30%
        const aisle = (x, y) => (x < 0 && ((y > -7500 && y < -5100) || (y > -3300 && y < 300) || (y > 2100 && y < 4500)))
            || (x > 0 && ((y > -9000 && y < -7000) || (y > -0.5 && y < 2700) || (y > -5800 && y < -2400)));
        placeFFU(W, D, o, (x, y) => aisle(x, y) ? 0.7 : 0.3, 37);
        o.push(mau(0, -11000, 30000, 1200, 15000, 700));
        o.push(exh(0, 11000, 30000, 1200, 11000, 700, { layer: 'ceiling', inletDir: 'down' }));
        const decor = {
            people: [
                { x: -12200, z: -6300, walk: [-15000, -6300, -2000, -6300] },
                { x: -8600, z: 3300, walk: [-2000, 3300, -15000, 3300] },
                { x: -5000, z: -6300, rot: Math.PI },
                { x: -10400, z: -11000, walk: [-15000, -11000, 15000, -11000] },
                { x: 5000, z: -8000, rot: Math.PI },
                { x: 11500, z: -8000, walk: [2500, -8000, 14500, -8000] },
                { x: 6800, z: 4750, rot: 0 },
                { x: 10000, z: 4750, rot: Math.PI },
                { x: 7000, z: 9500, rot: 0 }
            ],
            labels: [
                { text: 'FINAL TEST · ATE 測試區', x: -8600, y: 3000, z: -11000 },
                { text: 'ASSEMBLY · 封裝 / 包裝區', x: 8500, y: 3000, z: -11000 }
            ]
        };
        return { W, D, H, objs: o, vel: 0.45, ratio: 20, decor, cutY: -1500, side: true, name: 'ISO 6 · 封裝測試廠' };
    }

    // ---------------------------------------------------------------- ISO 7 · SMT 電子組裝廠
    function smt7() {
        // 無高架地板：兩側夾道低位回風（回風距離 ≤ 18 m，ISO 7 非單向流可接受）
        const W = 40000, D = 24000, H = { u: 1500, r: 3200, f: 0, s: 0 };
        const o = [shaft(-19000, 20000), shaft(19000, 20000), dccC(-18200, 18000, 1000), dccC(18200, 18000, 1000)];
        const lines = [-7000, 0, 7000];
        lines.forEach((y, i) => {
            const L = String.fromCharCode(65 + i);
            o.push(tool('smt_front', `SMT-${L} 印刷/SPI/置件`, -10500, y, 11000, 1600, 1600, 15, 's'));
            o.push(tool('smt_reflow', `SMT-${L} 迴焊爐`, -1550, y, 6500, 1600, 1500, 50, 's'));
            o.push(tool('smt_back', `SMT-${L} AOI/收板`, 3500, y, 3000, 1600, 1500, 15, 's'));
            // 迴焊爐排氣罩：室內層分支風管，吸口朝下
            o.push(exh(-1550, y, 5000, 400, 2500, 400, { layer: 'room', elev: 2400, ductType: 'branch', hasOutlets: true, inletDir: 'down', inletW: 300, inletD: 300, spacing: 1500 }));
        });
        let n = 1;
        [[-8500, 's'], [-6700, 'n'], [-2500, 's'], [-700, 'n'], [3500, 's'], [5300, 'n']].forEach(([y, face]) =>
            [8500, 10700, 12900, 15100].forEach(x => o.push(tool('workbench', `ESD 工作站 ${n++}`, x, y, 1800, 750, 900, 10, face))));
        [9000, 12000, 15000].forEach((x, i) => o.push(tool('storage_rack', `物料櫃 R${i + 1}`, x, 10200, 1800, 700, 2000, 0, 'n')));
        placeFFU(W, D, o, (x, y) => lines.some(l => Math.abs(y - l) < 1600) && x < 5500 ? 0.45 : 0.18, 18);
        o.push(mau(0, -11000, 34000, 1000, 10000, 600));
        const decor = {
            people: [
                { x: -12000, z: -5800, suit: 'blue', rot: Math.PI },
                { x: -6500, z: 1200, suit: 'blue', walk: [-15000, 1200, 5000, 1200] },
                { x: -1500, z: 8200, suit: 'blue', rot: Math.PI },
                { x: 4500, z: -3500, suit: 'blue', walk: [-15000, -3500, 6000, -3500] },
                { x: 8500, z: -7600, suit: 'blue', rot: 0 },
                { x: 12900, z: -1600, suit: 'blue', rot: Math.PI },
                { x: 15100, z: 4400, suit: 'blue', rot: 0 },
                { x: 11000, z: 8000, suit: 'blue', walk: [7500, 8000, 16000, 8000] }
            ],
            labels: [
                { text: 'SMT LINE A', x: -16800, y: 2300, z: -7000, h: 380 },
                { text: 'SMT LINE B', x: -16800, y: 2300, z: 0, h: 380 },
                { text: 'SMT LINE C', x: -16800, y: 2300, z: 7000, h: 380 },
                { text: 'ESD 組裝 / 重工區', x: 11800, y: 2400, z: -10500 }
            ]
        };
        return { W, D, H, objs: o, vel: 0.45, ratio: 15, decor, cutY: 0, side: true, name: 'ISO 7 · SMT 電子組裝廠' };
    }

    const BUILDERS = { fab5, test6, smt7 };

    window.CR_PRESETS = {
        has: type => !!BUILDERS[type],
        apply(type) {
            const p = BUILDERS[type]();
            App.data.w = p.W; App.data.d = p.D; App.data.heights = p.H;
            App.data.objs = p.objs; App.data.decor = p.decor;
            App.data.returnMode = p.side ? 'sidewall' : 'raised';
            App.data.sim.ratio = p.ratio;
            App.data.cut = { p1: { x: -p.W / 2, y: p.cutY }, p2: { x: p.W / 2, y: p.cutY } };
            const ffuN = p.objs.filter(o => o.type === 'ffu').length;
            document.getElementById('room_w').value = p.W / 1000;
            document.getElementById('room_d').value = p.D / 1000;
            document.getElementById('ffu_cov').value = Math.round(ffuN * 1.44e6 / (p.W * p.D) * 100);
            document.getElementById('ffu_vel').value = p.vel;
            App.ui.activeLayer = 'ceiling';
            return p.name;
        }
    };
})();
