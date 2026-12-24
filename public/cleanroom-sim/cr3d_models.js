/* ============================================================================
 * CR3D — 無塵室 3D 高細節模型庫 (Three.js r128, global THREE)
 *   - 製程機台 (依 o.model)：litho / etch / cvd / furnace / wet_bench / stocker /
 *     metrology / ate_cell / burnin / bonder_row / molding / pack_bench /
 *     workbench / storage_rack / smt_front / smt_reflow / smt_back
 *   - 基礎設施：FFU (Instanced)、T-Bar 天花與燈具、穿孔高架地板、支撐腳、華夫板、牆板
 *   - DCC 乾盤管模組 + 冰水主管 / 分歧 / 閥件 (管徑依流量選定)
 *   - 熱羽流 (依機台局部 Ri 決定上升高度)
 *   - 擺設：無塵衣人員、OHT 天車軌道與台車、區域標籤
 * 單位：mm，Y 向上，平面 (x, z)；物件資料的 o.y 對應 3D 的 z。
 * ========================================================================== */
(function () {
    'use strict';
    const T = THREE;

    // ------------------------------------------------------------------ 共用幾何
    const G = {
        box: new T.BoxGeometry(1, 1, 1),
        cyl: new T.CylinderGeometry(1, 1, 1, 24),
        cyl8: new T.CylinderGeometry(1, 1, 1, 8),
        cyl6: new T.CylinderGeometry(1, 1, 1, 6),
        sph: new T.SphereGeometry(1, 16, 12),
        plane: new T.PlaneGeometry(1, 1)
    };
    G.boxEdges = new T.EdgesGeometry(G.box);

    // ------------------------------------------------------------------ 材質
    const std = (color, rough = 0.55, metal = 0.1, extra = {}) => new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra));
    const M = {
        white: std(0xeef2f6, 0.45, 0.05),
        offwhite: std(0xdfe5ec, 0.5, 0.08),
        grey: std(0x9aa5b1, 0.45, 0.35),
        steel: std(0xc3ccd6, 0.32, 0.65),
        darkSteel: std(0x56616f, 0.4, 0.55),
        dark: std(0x2b3440, 0.6, 0.2),
        black: std(0x12161c, 0.5, 0.2),
        blueAccent: std(0x2563eb, 0.4, 0.15),
        navy: std(0x1e3a8a, 0.45, 0.2),
        orange: std(0xf97316, 0.5, 0.1),
        yellow: std(0xfacc15, 0.5, 0.1),
        teal: std(0x0f766e, 0.55, 0.1),
        green: std(0x16a34a, 0.55, 0.1),
        concrete: std(0x6b7280, 0.9, 0.0),
        pp: std(0xf1f5f9, 0.65, 0.0),                    // 聚丙烯濕檯
        glass: std(0xbfdbfe, 0.1, 0.1, { transparent: true, opacity: 0.28, depthWrite: false }),
        glassDark: std(0x1e293b, 0.15, 0.3, { transparent: true, opacity: 0.55 }),
        foup: std(0x8fa3b8, 0.3, 0.1, { transparent: true, opacity: 0.88 }),
        quartz: std(0xfde68a, 0.2, 0.0, { transparent: true, opacity: 0.45 }),
        liquid: std(0x22d3ee, 0.1, 0.0, { transparent: true, opacity: 0.55 }),
        screen: new T.MeshBasicMaterial({ color: 0x38bdf8 }),
        screen2: new T.MeshBasicMaterial({ color: 0x34d399 }),
        ledG: new T.MeshBasicMaterial({ color: 0x22c55e }),
        ledA: new T.MeshBasicMaterial({ color: 0xf59e0b }),
        ledR: new T.MeshBasicMaterial({ color: 0xef4444 }),
        ledOff: std(0x475569, 0.5, 0.1),
        hot: new T.MeshBasicMaterial({ color: 0xfb923c }),
        edge: new T.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.35 }),
        // 管路
        chws: std(0x3b82f6, 0.45, 0.15),
        chwr: std(0x14b8a6, 0.45, 0.15),
        valve: std(0x334155, 0.4, 0.6),
        valveRed: std(0xdc2626, 0.5, 0.2),
        actuator: std(0x1f2937, 0.5, 0.3),
        flange: std(0x64748b, 0.35, 0.7),
        hanger: std(0x94a3b8, 0.4, 0.6),
        // 人員
        suit: std(0xf8fafc, 0.8, 0.0),
        suitBlue: std(0x93c5fd, 0.8, 0.0),
        visor: std(0x0f172a, 0.15, 0.4),
        glove: std(0x7c3aed, 0.6, 0.0),
        boot: std(0xcbd5e1, 0.7, 0.0)
    };

    // ------------------------------------------------------------------ Canvas 貼圖
    function canvasTex(w, h, draw, repeat) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        const t = new T.CanvasTexture(c);
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.anisotropy = 4;
        if (repeat) t.repeat.set(repeat[0], repeat[1]);
        return t;
    }
    const TEX = {};
    TEX.tile = () => canvasTex(256, 256, (g, w, h) => {           // 600×600 穿孔地板 (25% 開孔)
        g.fillStyle = '#d5dce4'; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-out';
        const n = 10, s = w / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.beginPath(); g.arc(s * (i + 0.5), s * (j + 0.5), s * 0.28, 0, Math.PI * 2); g.fill(); }
        g.globalCompositeOperation = 'source-over';
        g.strokeStyle = '#7b8794'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
    });
    TEX.waffle = () => canvasTex(128, 128, (g, w, h) => {         // 華夫板 600 格、開孔 ~45%
        g.fillStyle = '#8b95a1'; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-out';
        g.fillRect(w * 0.16, h * 0.16, w * 0.68, h * 0.68);
    });
    TEX.epoxy = () => canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#3f4a56'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(250,204,21,0.55)'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
    });
    TEX.vinyl = () => canvasTex(256, 256, (g, w, h) => {          // 600×600 導電 PVC 地磚 (ESD)
        g.fillStyle = '#c9d1da'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(71,85,105,${0.08 + Math.random() * 0.12})`; g.lineWidth = 1;
            const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30); g.stroke(); }
        g.strokeStyle = '#a3afbc'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
    });
    TEX.grille = () => canvasTex(64, 64, (g, w, h) => {           // 鋁製回風百葉
        g.fillStyle = '#d7dde4'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#2b333d'; for (let j = 3; j < h; j += 8) g.fillRect(0, j, w, 4);
        g.fillStyle = '#eef2f6'; for (let j = 7; j < h; j += 8) g.fillRect(0, j, w, 1);
    });
    TEX.fin = () => canvasTex(64, 64, (g, w, h) => {              // 鋁鰭片
        g.fillStyle = '#9bd3e0'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#5aa9bd'; for (let i = 0; i < w; i += 4) g.fillRect(i, 0, 1.5, h);
    });
    TEX.flow = () => canvasTex(64, 128, (g, w, h) => {            // 管內流向箭頭
        g.clearRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.beginPath(); g.moveTo(w * 0.5, h * 0.18); g.lineTo(w * 0.85, h * 0.55); g.lineTo(w * 0.62, h * 0.55); g.lineTo(w * 0.62, h * 0.82);
        g.lineTo(w * 0.38, h * 0.82); g.lineTo(w * 0.38, h * 0.55); g.lineTo(w * 0.15, h * 0.55); g.closePath(); g.fill();
    });
    TEX.filter = () => canvasTex(64, 64, (g, w, h) => {
        g.fillStyle = '#f1f5f9'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#cbd5e1'; g.lineWidth = 1; for (let i = 0; i < w; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
    });
    TEX.vent = () => canvasTex(64, 64, (g, w, h) => {
        g.fillStyle = '#3a4350'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1b2027'; for (let j = 4; j < h; j += 8) g.fillRect(6, j, w - 12, 3);
    });

    function label(text, opt = {}) {
        const fs = opt.size || 44, pad = 18;
        const c = document.createElement('canvas'); const g = c.getContext('2d');
        g.font = `700 ${fs}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
        const tw = Math.ceil(g.measureText(text).width);
        c.width = tw + pad * 2; c.height = fs + pad * 1.6;
        g.font = `700 ${fs}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
        g.fillStyle = opt.bg || 'rgba(15,23,42,0.82)';
        const r = 14; g.beginPath(); g.moveTo(r, 0); g.lineTo(c.width - r, 0); g.quadraticCurveTo(c.width, 0, c.width, r); g.lineTo(c.width, c.height - r);
        g.quadraticCurveTo(c.width, c.height, c.width - r, c.height); g.lineTo(r, c.height); g.quadraticCurveTo(0, c.height, 0, c.height - r); g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0); g.fill();
        g.strokeStyle = opt.border || 'rgba(56,189,248,0.8)'; g.lineWidth = 3; g.stroke();
        g.fillStyle = opt.color || '#e2e8f0'; g.textBaseline = 'middle'; g.fillText(text, pad, c.height / 2 + 2);
        const tex = new T.CanvasTexture(c); tex.minFilter = T.LinearFilter;
        const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: !!opt.depthTest || !opt.onTop, transparent: true }));
        const hW = opt.height || 420;
        sp.scale.set(hW * c.width / c.height, hW, 1);
        sp.renderOrder = 10;
        return sp;
    }

    // ------------------------------------------------------------------ 建構小工具
    function kit(g) {
        const k = {
            g,
            box(w, h, d, mat, x = 0, y = 0, z = 0, edges = false) {
                const m = new T.Mesh(G.box, mat); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); g.add(m);
                if (edges) { const e = new T.LineSegments(G.boxEdges, M.edge); e.scale.copy(m.scale); e.position.copy(m.position); g.add(e); }
                return m;
            },
            cyl(r, h, mat, x = 0, y = 0, z = 0, axis = 'y', geo = G.cyl) {
                const m = new T.Mesh(geo, mat); m.scale.set(r, h, r);
                if (axis === 'x') { m.rotation.z = Math.PI / 2; m.position.set(x, y, z); }
                else if (axis === 'z') { m.rotation.x = Math.PI / 2; m.position.set(x, y, z); }
                else m.position.set(x, y + h / 2, z);
                g.add(m); return m;
            },
            plane(w, h, mat, x, y, z, rotY = 0) {
                const m = new T.Mesh(G.plane, mat); m.scale.set(w, h, 1); m.position.set(x, y, z); m.rotation.y = rotY; g.add(m); return m;
            },
            tower(x, y, z) {                                       // 三色信號燈塔
                k.cyl(14, 260, M.steel, x, y, z, 'y', G.cyl8);
                k.cyl(30, 55, M.ledOff, x, y + 260, z);
                k.cyl(30, 55, Math.random() < 0.25 ? M.ledA : M.ledOff, x, y + 318, z);
                k.cyl(30, 55, M.ledG, x, y + 376, z);
            },
            screen(w, h, x, y, z, rotY = 0, mat = M.screen) {
                k.box(w + 40, h + 40, 30, M.dark, x, y - 20, z - 16 * Math.cos(rotY));
                const s = k.plane(w, h, mat, x, y + h / 2, z + 2, rotY); return s;
            },
            loadPort(x, z, zFront) {                               // 300mm Load Port + FOUP
                k.box(460, 900, 420, M.offwhite, x, 0, z, true);
                k.box(380, 330, 330, M.foup, x, 900, z + 20);
                k.box(160, 40, 120, M.dark, x, 1230, z + 20);
                k.box(420, 8, 8, M.ledG, x, 870, zFront + 2);
            }
        };
        return k;
    }

    // 以「正面朝 +z」的區域座標建模，再依 o.face 旋轉
    function frameFor(o) {
        const face = o.face || 's';
        const swap = face === 'e' || face === 'w';
        return { W: swap ? o.d : o.w, D: swap ? o.w : o.d, rot: { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 }[face] || 0 };
    }

    // ------------------------------------------------------------------ 製程機台
    const TOOLS = {};

    TOOLS.efem = (k, W, D, h, nLP) => {                            // 前端 EFEM 與 Load Port
        const zE = D / 2 - 520 - 450;
        k.box(W * 0.92, h * 0.8, 900, M.white, 0, 0, zE, true);
        k.box(W * 0.92, 120, 900, M.grey, 0, h * 0.8, zE);       // mini-environment FFU
        k.plane(W * 0.7, h * 0.32, M.glass, 0, h * 0.5, zE + 452);
        const step = Math.min(620, (W * 0.85) / nLP);
        for (let i = 0; i < nLP; i++) k.loadPort((i - (nLP - 1) / 2) * step, D / 2 - 230, D / 2);
        return zE - 450;                                          // 後方可用起點 z
    };

    TOOLS.cluster = (k, W, D, h, opt) => {                         // 蝕刻 / CVD 群集式機台
        const zBack = TOOLS.efem(k, W, D, Math.min(h, 2300), opt.lp || 3);
        const avail = zBack + D / 2;                               // 可用深度
        const r = Math.min(W * 0.18, avail * 0.22);
        const zc = zBack - avail * 0.42;
        k.box(r * 2.2, 800, r * 2.2, M.darkSteel, 0, 0, zc);
        const tm = k.cyl(r, 650, M.steel, 0, 800, zc, 'y', G.cyl8); tm.rotation.y = Math.PI / 8;
        k.cyl(r * 0.9, 40, M.grey, 0, 1450, zc, 'y', G.cyl8);
        const n = opt.chambers || 4;
        const angs = n === 3 ? [-Math.PI / 2, 0, Math.PI / 2] : [-Math.PI * 0.62, -Math.PI * 0.2, Math.PI * 0.2, Math.PI * 0.62];
        angs.forEach(a => {
            const dx = Math.sin(a) * r * 2.05, dz = -Math.cos(a) * r * 2.05;
            const cr = r * 0.82;
            k.box(cr * 1.8, 800, cr * 1.8, M.darkSteel, dx, 0, zc + dz);
            k.cyl(cr, 700, opt.chamberMat || M.steel, dx, 800, zc + dz);
            k.cyl(cr * 0.75, 160, M.grey, dx, 1500, zc + dz);
            k.box(cr * 0.9, 380, cr * 0.9, opt.matchMat || M.navy, dx, 1660, zc + dz, true);  // RF 匹配器
            k.cyl(28, 500, M.steel, dx + cr * 0.4, 1660, zc + dz, 'y', G.cyl8);
        });
        k.box(W * 0.3, h, 700, M.offwhite, -W * 0.33, 0, -D / 2 + 360, true);   // 氣體箱
        k.plane(W * 0.22, h * 0.25, M.glassDark, -W * 0.33, h * 0.7, -D / 2 + 712);
        k.box(W * 0.3, h * 0.85, 700, M.white, W * 0.33, 0, -D / 2 + 360, true); // 電控箱
        k.tower(W * 0.42, Math.min(h, 2300) * 0.8 + 120, D / 2 - 1000);
        k.screen(380, 280, -W * 0.38, 1350, D / 2 - 520 - 10);
    };

    TOOLS.etch = (k, W, D, h) => TOOLS.cluster(k, W, D, h, { chambers: 4, lp: 3, matchMat: M.navy });
    TOOLS.cvd = (k, W, D, h) => TOOLS.cluster(k, W, D, h, { chambers: 3, lp: 3, matchMat: M.teal, chamberMat: M.offwhite });

    TOOLS.litho = (k, W, D, h) => {                                // 曝光機 + 塗佈顯影 Track
        const bw = W * 0.6, tw = W * 0.37;
        const bx = -W / 2 + bw / 2, tx = W / 2 - tw / 2;
        k.box(bw, 150, D - 200, M.dark, bx, 0, -100);
        k.box(bw, h - 150, D - 200, M.white, bx, 150, -100, true);
        for (let i = 1; i < 6; i++) k.box(20, h - 500, 10, M.offwhite, bx - bw / 2 + i * bw / 6, 300, D / 2 - 195);
        k.box(bw * 0.55, 260, (D - 200) * 0.5, M.offwhite, bx, h, -200, true);
        k.screen(420, 300, bx + bw * 0.3, 1300, D / 2 - 190);
        k.box(tw, 2300, D - 700, M.offwhite, tx, 0, -350, true);
        k.plane(tw * 0.8, 900, M.glass, tx, 1500, D / 2 - 345);
        k.box(tw * 0.8, 60, 60, M.blueAccent, tx, 2240, D / 2 - 680);
        const n = 4, step = (tw * 0.9) / n;
        for (let i = 0; i < n; i++) k.loadPort(tx - tw * 0.45 + step * (i + 0.5), D / 2 - 230, D / 2);
        k.tower(bx + bw / 2 - 150, h, D / 2 - 300);
    };

    TOOLS.furnace = (k, W, D, h) => {                              // 立式爐管
        k.box(W, h, D * 0.48, M.grey, 0, 0, -D * 0.26, true);
        for (let i = -1; i <= 1; i += 2) k.cyl(W * 0.16, h * 0.9, M.darkSteel, i * W * 0.22, 0, -D * 0.3);
        k.box(W, h * 0.82, D * 0.5, M.white, 0, 0, D * 0.24, true);
        k.plane(W * 0.55, h * 0.4, M.glass, 0, h * 0.35, D * 0.49 + 2);
        k.cyl(W * 0.12, h * 0.42, M.quartz, 0, h * 0.13, D * 0.3);
        for (let i = 0; i < 2; i++) k.loadPort((i - 0.5) * 560, D / 2 - 230, D / 2);
        k.cyl(150, 300, M.orange, 0, h, -D * 0.3);
        k.tower(W * 0.4, h * 0.82, D * 0.45);
        k.screen(300, 220, W * 0.32, 1300, D * 0.49 + 4);
    };

    TOOLS.wet_bench = (k, W, D, h) => {                            // 濕式清洗檯
        const deck = 950;
        k.box(W, deck, D, M.pp, 0, 0, 0, true);
        k.box(W, h - deck, 120, M.pp, 0, deck, -D / 2 + 60);
        k.plane(W * 0.98, (h - deck) * 0.75, M.glass, 0, deck + (h - deck) * 0.5, D / 2 - 5);
        const n = Math.max(2, Math.floor(W / 1300));
        for (let i = 0; i < n; i++) {
            const x = -W / 2 + (i + 0.5) * W / n;
            k.box(W / n * 0.7, 20, D * 0.55, M.black, x, deck, -40);
            k.box(W / n * 0.64, 12, D * 0.48, M.liquid, x, deck + 8, -40);
        }
        k.box(W * 0.96, 90, 160, M.steel, 0, h - 260, -D * 0.15);
        k.box(420, 420, 300, M.offwhite, -W * 0.2, h - 650, -D * 0.15, true);
        k.box(W, 300, D * 0.7, M.offwhite, 0, h - 300, -D * 0.15, true);
        k.cyl(140, 260, M.orange, -W * 0.3, h, -D * 0.15); k.cyl(140, 260, M.orange, W * 0.3, h, -D * 0.15);
        k.screen(360, 260, W / 2 - 400, 1250, D / 2 + 2);
        k.loadPort(-W / 2 + 350, D / 2 - 230, D / 2);
    };

    TOOLS.stocker = (k, W, D, h) => {                              // AMHS 晶圓盒倉儲
        k.box(W, h, D, M.white, 0, 0, 0, true);
        k.plane(W * 0.9, h * 0.75, M.glass, 0, h * 0.5, D / 2 + 3);
        const cols = Math.max(2, Math.floor(W * 0.85 / 520)), rows = Math.max(3, Math.floor(h * 0.7 / 460));
        const inst = new T.InstancedMesh(G.box, M.foup, cols * rows);
        const mtx = new T.Matrix4(); let n = 0;
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
            mtx.compose(new T.Vector3(-W * 0.42 + (c + 0.5) * W * 0.84 / cols, h * 0.17 + r * 460 + 165, D / 2 - 260), new T.Quaternion(), new T.Vector3(380, 330, 330));
            inst.setMatrixAt(n++, mtx);
        }
        k.g.add(inst);
        k.tower(W / 2 - 150, h, D / 2 - 150);
    };

    TOOLS.metrology = (k, W, D, h) => {
        k.box(W, h, D - 520, M.white, 0, 0, -260, true);
        k.box(W * 0.7, 200, (D - 520) * 0.6, M.offwhite, 0, h, -300);
        k.plane(W * 0.5, h * 0.3, M.glassDark, 0, h * 0.62, D / 2 - 519);
        for (let i = 0; i < 2; i++) k.loadPort((i - 0.5) * 560, D / 2 - 230, D / 2);
        k.screen(360, 260, W / 2 + 60, 1350, D / 2 - 600, -Math.PI / 6);
        k.tower(-W / 2 + 120, h, D / 2 - 640);
    };

    TOOLS.ate_cell = (k, W, D, h) => {                             // ATE 測試機 + 分選機
        const mfW = W * 0.36;
        const mf = k.box(mfW, h, D * 0.8, new T.MeshStandardMaterial({ map: TEX.vent(), roughness: 0.6, metalness: 0.3 }), -W / 2 + mfW / 2, 0, -D * 0.1, true);
        mf.material.map.repeat.set(2, 4);
        const hx = W / 2 - W * 0.24;
        k.box(W * 0.46, 1000, D, M.offwhite, hx, 0, 0, true);
        k.box(W * 0.46, h - 1000, D * 0.7, M.glass, hx, 1000, -D * 0.1);
        k.box(W * 0.44, 30, D * 0.7, M.offwhite, hx, h, -D * 0.1);
        for (let i = 0; i < 3; i++) k.box(300, 220 + i * 40, 220, M.black, hx - W * 0.15 + i * 330, 1000, D / 2 - 160);
        const thx = -W / 2 + mfW + W * 0.1;
        k.cyl(80, 1100, M.darkSteel, thx, 0, -D * 0.25);
        k.box(160, 160, D * 0.5, M.darkSteel, thx, 1000, 0);
        k.box(W * 0.2, 420, 640, M.dark, thx + W * 0.04, 1180, D * 0.05, true);   // Test Head
        k.cyl(70, W * 0.18, M.black, -W / 2 + mfW, 1500, -D * 0.25, 'x');
        k.screen(420, 300, hx + W * 0.05, 1500, D / 2 + 30);
        k.tower(W / 2 - 120, h, D / 2 - 120);
    };

    TOOLS.burnin = (k, W, D, h) => {                               // 預燒爐
        k.box(W, h, D, M.grey, 0, 0, 0, true);
        const n = Math.max(1, Math.round(W / 1100));
        for (let i = 0; i < n; i++) {
            const x = -W / 2 + (i + 0.5) * W / n;
            k.box(W / n - 80, h * 0.78, 30, M.steel, x, 120, D / 2 + 15);
            k.plane(W / n * 0.35, 220, M.glassDark, x, h * 0.55, D / 2 + 32);
            k.box(40, 360, 40, M.dark, x + W / n * 0.35, h * 0.4, D / 2 + 50);
            k.plane(200, 70, M.hot, x, h * 0.9, D / 2 + 32);
        }
        k.cyl(150, 260, M.orange, 0, h, 0);
        k.tower(W / 2 - 120, h, D / 2 - 120);
    };

    TOOLS.bonder_row = (k, W, D, h) => {                           // 黏晶 / 打線機一列
        const n = Math.max(1, Math.floor(W / 1100)), s = W / n;
        for (let i = 0; i < n; i++) {
            const x = -W / 2 + (i + 0.5) * s;
            k.box(s * 0.82, 850, D * 0.85, M.offwhite, x, 0, -D * 0.05, true);
            k.box(s * 0.62, h - 850 - 250, D * 0.6, M.glass, x, 850, -D * 0.1);
            k.box(s * 0.62, 30, D * 0.6, M.white, x, h - 250, -D * 0.1);
            k.box(160, 260, 160, M.darkSteel, x, 950, -D * 0.1);
            k.box(160, 420, 260, M.dark, x - s * 0.36, 850, -D * 0.1);
            k.screen(300, 220, x + s * 0.18, h - 300, D * 0.38);
            k.cyl(14, 200, M.steel, x + s * 0.35, h - 250, -D * 0.3);
            k.cyl(26, 40, Math.random() < 0.8 ? M.ledG : M.ledA, x + s * 0.35, h - 50, -D * 0.3);
        }
    };

    TOOLS.molding = (k, W, D, h) => {                              // 封膠成型機
        k.box(W * 0.7, 900, D, M.navy, -W * 0.15, 0, 0, true);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => k.cyl(70, h - 1100, M.steel, -W * 0.15 + a * W * 0.27, 900, b * D * 0.36));
        k.box(W * 0.62, 260, D * 0.86, M.navy, -W * 0.15, h - 300, 0, true);
        k.box(W * 0.52, 260, D * 0.7, M.darkSteel, -W * 0.15, 1250, 0);
        k.plane(W * 0.62, 800, M.glass, -W * 0.15, 1500, D / 2 + 3);
        k.box(W * 0.27, h, D * 0.8, M.offwhite, W * 0.36, 0, 0, true);
        k.screen(360, 260, W * 0.36, 1400, D * 0.4 + 2);
        k.tower(W / 2 - 100, h, D * 0.35);
    };

    function bench(k, W, D, h, matTop) {
        const top = 820;
        k.box(W, 40, D, matTop, 0, top, 0, true);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => k.box(50, top, 50, M.steel, a * (W / 2 - 60), 0, b * (D / 2 - 60)));
        k.box(W, 30, D * 0.35, M.steel, 0, h - 150, -D * 0.32);
        k.box(W * 0.95, 25, 80, new T.MeshBasicMaterial({ color: 0xf8fafc }), 0, h - 180, -D * 0.2);
        [[-1], [1]].forEach(([a]) => k.box(40, h - top, 40, M.steel, a * (W / 2 - 40), top, -D / 2 + 40));
        const n = Math.max(1, Math.floor(W / 1500));
        for (let i = 0; i < n; i++) {
            const x = -W / 2 + (i + 0.5) * W / n;
            k.screen(380, 240, x, top + 300, -D * 0.25);
            k.box(260, 180, 200, M.offwhite, x + 450, top + 40, D * 0.1);
        }
    }
    TOOLS.pack_bench = (k, W, D, h) => bench(k, W, D, h, M.offwhite);
    TOOLS.workbench = (k, W, D, h) => bench(k, W, D, h, std(0x0d9488, 0.8, 0));   // ESD 防靜電墊

    TOOLS.storage_rack = (k, W, D, h) => {                         // 防潮櫃
        const n = Math.max(1, Math.floor(W / 1250));
        for (let i = 0; i < n; i++) {
            const x = -W / 2 + (i + 0.5) * W / n;
            k.box(W / n - 60, h, D, M.steel, x, 0, 0, true);
            k.plane(W / n * 0.8, h * 0.8, M.glassDark, x, h * 0.48, D / 2 + 2);
            for (let s = 1; s < 5; s++) k.box(W / n * 0.78, 15, D * 0.8, M.grey, x, s * h * 0.18, 0);
            k.plane(140, 60, M.screen2, x, h * 0.92, D / 2 + 3);
        }
    };

    // SMT：前段 (上板/印刷/SPI/3×置件)，迴焊爐，後段 (AOI/收板)
    function smtStation(k, x, w, D, h, kind) {
        k.box(w - 60, 800, D, M.offwhite, x, 0, 0, true);
        if (kind === 'pnp') {
            k.box(w - 60, h - 800 - 200, D * 0.8, M.glass, x, 800, -D * 0.05);
            k.box(w - 60, 200, D * 0.82, M.blueAccent, x, h - 200, -D * 0.05, true);
            k.box(w * 0.7, 90, 120, M.darkSteel, x, h - 500, -D * 0.05);
            k.box(150, 220, 150, M.dark, x, h - 760, -D * 0.05);
            const nf = Math.floor((w - 160) / 70);              // 供料器 (feeder bank)
            for (let i = 0; i < nf; i++) k.box(40, 260, 420, i % 5 === 0 ? M.yellow : M.grey, x - (w - 160) / 2 + i * 70 + 35, 620, D / 2 + 150);
        } else if (kind === 'printer') {
            k.box(w - 60, h - 800 - 100, D * 0.85, M.offwhite, x, 800, 0, true);
            k.plane((w - 60) * 0.7, 380, M.glass, x, 1250, D * 0.43 + 4);
            k.box(w - 60, 100, D * 0.85, M.orange, x, h - 100, 0);
        } else if (kind === 'aoi' || kind === 'spi') {
            k.box(w - 60, h - 800, D * 0.8, M.white, x, 800, 0, true);
            k.box(w * 0.5, 160, D * 0.4, M.dark, x, h, 0);
        } else {                                                   // loader / unloader 料匣升降
            k.box(w - 60, h - 800, D * 0.6, M.steel, x, 800, 0, true);
            for (let s = 0; s < 4; s++) k.box(w * 0.6, 20, D * 0.5, M.dark, x, 900 + s * 150, 0);
        }
        k.screen(300, 220, x + w * 0.2, 1150, D / 2 + 4);
        k.tower(x + w / 2 - 120, kind === 'pnp' ? h : Math.min(h, 1600), -D / 2 + 150);
    }
    function smtConveyor(k, W, D) { k.box(W, 60, D * 0.3, M.darkSteel, 0, 900, 0); }
    TOOLS.smt_front = (k, W, D, h) => {
        smtConveyor(k, W, D);
        const parts = [['loader', 0.08], ['printer', 0.13], ['spi', 0.09], ['pnp', 0.233], ['pnp', 0.233], ['pnp', 0.234]];
        let x = -W / 2;
        parts.forEach(([kind, f]) => { const w = W * f; smtStation(k, x + w / 2, w, D, h, kind); x += w; });
    };
    TOOLS.smt_back = (k, W, D, h) => {
        smtConveyor(k, W, D);
        smtStation(k, -W / 2 + W * 0.3, W * 0.6, D, h, 'aoi');
        smtStation(k, W / 2 - W * 0.2, W * 0.4, D, h, 'loader');
    };
    TOOLS.smt_reflow = (k, W, D, h) => {                           // 迴焊爐 (10 溫區)
        k.box(W, 950, D, M.grey, 0, 0, 0, true);
        k.box(W * 0.94, h - 950, D * 0.86, M.offwhite, 0, 950, 0, true);
        const zones = 10;
        for (let i = 0; i < zones; i++) {
            const x = -W * 0.45 + (i + 0.5) * W * 0.9 / zones;
            k.plane(W * 0.9 / zones * 0.7, 90, i < 7 ? M.hot : M.screen, x, 1180, D * 0.43 + 4);
            k.box(W * 0.9 / zones * 0.9, 20, D * 0.7, M.dark, x, h, 0);
        }
        k.box(W * 0.04, 60, D * 0.3, M.darkSteel, -W / 2 - W * 0.02, 900, 0);
        k.box(W * 0.04, 60, D * 0.3, M.darkSteel, W / 2 + W * 0.02, 900, 0);
        k.cyl(140, 300, M.orange, -W * 0.3, h, 0); k.cyl(140, 300, M.orange, W * 0.3, h, 0);
        k.screen(380, 260, -W / 2 + 400, 1300, D / 2 + 2);
        k.tower(W / 2 - 150, h, D / 2 - 150);
    };

    TOOLS.generic = (k, W, D, h) => {                              // 未指定型號：通用製程機台
        k.box(W, 120, D, M.dark, 0, 0, 0);
        k.box(W, h * 0.85 - 120, D, M.white, 0, 120, 0, true);
        k.plane(W * 0.5, h * 0.25, M.glassDark, 0, h * 0.5, D / 2 + 2);
        k.cyl(Math.min(W, D) * 0.15, 200, M.grey, 0, h * 0.85, 0);
        k.screen(360, 260, W * 0.3, 1200, D / 2 + 3);
        k.tower(W / 2 - 120, h * 0.85, D / 2 - 120);
    };

    // 下夾層附屬設備：乾式真空泵 + 局部洗滌塔 + 前級管
    function subfabSupport(o, H, fr) {
        const g = new T.Group(); const k = kit(g);
        const n = o.model === 'etch' ? 3 : 2;
        for (let i = 0; i < n; i++) k.box(700, 950, 1100, M.offwhite, (i - (n - 1) / 2) * 900, 0, -fr.D * 0.15, true);
        k.box(900, 1900, 900, M.green, fr.W * 0.32, 0, fr.D * 0.15, true);
        k.cyl(110, H.s - 300, M.steel, -fr.W * 0.15, 0, -fr.D * 0.15, 'y', G.cyl8);
        k.cyl(110, H.s - 300, M.steel, fr.W * 0.05, 0, -fr.D * 0.15, 'y', G.cyl8);
        k.cyl(150, H.s - 1900 - 200, M.orange, fr.W * 0.32, 1900, fr.D * 0.15, 'y', G.cyl8);
        return g;
    }

    // 靜態合併：同材質網格烘焙成單一 BufferGeometry，降低 draw call（Sprite / Line / Shader / Instanced 不動）
    function mergeStatic(root) {
        root.updateMatrixWorld(true);
        const inv = new T.Matrix4().copy(root.matrixWorld).invert();
        const buckets = new Map(), drop = [];
        root.traverse(o => {
            if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.isShaderMaterial) return;
            const a = o.geometry.attributes; if (!a.normal || !a.uv) return;
            if (!buckets.has(o.material)) buckets.set(o.material, []);
            buckets.get(o.material).push([o.geometry, new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)]); drop.push(o);
        });
        drop.forEach(o => o.parent.remove(o));
        buckets.forEach((list, mat) => {
            const parts = list.map(([g, m]) => { const p = g.index ? g.toNonIndexed() : g.clone(); p.applyMatrix4(m); return p; });
            const n = parts.reduce((s, p) => s + p.attributes.position.count, 0);
            const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
            let i3 = 0, i2 = 0;
            parts.forEach(p => { pos.set(p.attributes.position.array, i3); nor.set(p.attributes.normal.array, i3); uv.set(p.attributes.uv.array, i2);
                i3 += p.attributes.position.count * 3; i2 += p.attributes.position.count * 2; p.dispose(); });
            const geo = new T.BufferGeometry();
            geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
            geo.computeBoundingSphere();
            root.add(new T.Mesh(geo, mat));
        });
        return root;
    }

    function buildTool(o, H) {
        const fr = frameFor(o);
        const h = o.h || 2500;
        const inner = new T.Group(); const k = kit(inner);
        (TOOLS[o.model] || TOOLS.generic)(k, fr.W, fr.D, h);
        inner.rotation.y = fr.rot;
        const room = new T.Group(); room.add(inner); room.position.set(o.x, 0, o.y);
        let sub = null;
        if ((o.model === 'etch' || o.model === 'cvd') && H.s >= 2500) {
            const si = subfabSupport(o, H, fr); si.rotation.y = fr.rot;
            sub = new T.Group(); sub.add(si); sub.position.set(o.x, -(H.f + H.s), o.y);
        }
        mergeStatic(room); if (sub) mergeStatic(sub);
        return { room, sub };
    }

    // ------------------------------------------------------------------ 基礎設施
    function buildFFUs(ffus, H) {
        const g = new T.Group();
        const n = ffus.length; if (!n) return g;
        const housing = new T.InstancedMesh(G.box, M.steel, n);
        const motor = new T.InstancedMesh(G.cyl, M.darkSteel, n);
        const filterMat = new T.MeshStandardMaterial({ map: TEX.filter(), emissive: 0xdbeafe, emissiveIntensity: 0.35, roughness: 0.9 });
        const filter = new T.InstancedMesh(G.box, filterMat, n);
        const led = new T.InstancedMesh(G.box, M.ledG, n);
        const m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3();
        ffus.forEach((o, i) => {
            m.compose(v.set(o.x, H.r + 200, o.y), q, s.set(o.w - 30, 260, o.d - 30)); housing.setMatrixAt(i, m);
            m.compose(v.set(o.x, H.r + 420, o.y), q, s.set(240, 180, 240)); motor.setMatrixAt(i, m);
            m.compose(v.set(o.x, H.r + 40, o.y), q, s.set(o.w - 80, 60, o.d - 80)); filter.setMatrixAt(i, m);
            m.compose(v.set(o.x + o.w / 2 - 90, H.r + 330, o.y + o.d / 2 - 14), q, s.set(30, 30, 6)); led.setMatrixAt(i, m);
        });
        [housing, motor, filter, led].forEach(x => { x.instanceMatrix.needsUpdate = true; g.add(x); });
        return g;
    }

    function buildCeiling(W, D, H, step = 1200) {
        const g = new T.Group();
        const pts = [];
        for (let x = -W / 2; x <= W / 2 + 1; x += step) pts.push(x, H.r - 2, -D / 2, x, H.r - 2, D / 2);
        for (let z = -D / 2; z <= D / 2 + 1; z += step) pts.push(-W / 2, H.r - 2, z, W / 2, H.r - 2, z);
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
        g.add(new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.55 })));
        // 淚滴型燈具：沿 X 向 T-Bar，每隔一條
        const lights = [];
        for (let z = -D / 2 + step; z < D / 2; z += step * 2) for (let x = -W / 2 + step / 2; x < W / 2; x += step) lights.push([x, z]);
        const lampMat = new T.MeshBasicMaterial({ color: 0xf8fafc });
        const inst = new T.InstancedMesh(G.box, lampMat, lights.length);
        const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(step * 0.8, 45, 70);
        lights.forEach(([x, z], i) => { m.compose(new T.Vector3(x, H.r - 30, z), q, s); inst.setMatrixAt(i, m); });
        inst.instanceMatrix.needsUpdate = true;
        g.add(inst); CR3D.lampMat = lampMat;
        return g;
    }

    function buildFloors(W, D, H, opt = {}) {
        const room = new T.Group(), sub = new T.Group();
        if (opt.solid) {                                           // 側牆回風：實體地坪 (導電 PVC)，無高架地板
            const vt = TEX.vinyl(); vt.repeat.set(W / 600, D / 600);
            const fl = new T.Mesh(G.plane, new T.MeshStandardMaterial({ map: vt, roughness: 0.55, metalness: 0.05 }));
            fl.scale.set(W, D, 1); fl.rotation.x = -Math.PI / 2; fl.position.y = 1; room.add(fl);
            return { room, sub };
        }
        const tileTex = TEX.tile(); tileTex.repeat.set(W / 600, D / 600);
        const tile = new T.Mesh(G.plane, new T.MeshStandardMaterial({ map: tileTex, transparent: true, depthWrite: false, roughness: 0.6, metalness: 0.25, side: T.DoubleSide }));
        tile.scale.set(W, D, 1); tile.rotation.x = -Math.PI / 2; tile.position.y = 1;
        room.add(tile);
        if (H.f >= 300) {                                          // 高架地板支撐腳 (每 1200 一支以控量)
            const st = 1200, nx = Math.floor(W / st), nz = Math.floor(D / st);
            const ped = new T.InstancedMesh(G.cyl8, M.steel, nx * nz);
            const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(22, H.f - 30, 22); let i = 0;
            for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { m.compose(new T.Vector3(-W / 2 + (a + 0.5) * st, -H.f / 2 - 15, -D / 2 + (b + 0.5) * st), q, s); ped.setMatrixAt(i++, m); }
            ped.instanceMatrix.needsUpdate = true; room.add(ped);
        }
        const wt = TEX.waffle(); wt.repeat.set(W / 600, D / 600);
        const waffle = new T.Mesh(G.plane, new T.MeshStandardMaterial({ map: wt, transparent: true, depthWrite: false, roughness: 0.95, side: T.DoubleSide }));
        waffle.scale.set(W, D, 1); waffle.rotation.x = -Math.PI / 2; waffle.position.y = -H.f;
        room.add(waffle);
        const et = TEX.epoxy(); et.repeat.set(W / 6000, D / 6000);
        const floor = new T.Mesh(G.plane, new T.MeshStandardMaterial({ map: et, roughness: 0.7, metalness: 0.05 }));
        floor.scale.set(W, D, 1); floor.rotation.x = -Math.PI / 2; floor.position.y = 2;
        sub.add(floor);
        return { room, sub };
    }

    // 側牆回風夾道：朝室內面 = 踢腳板 + 低位回風百葉 + 上段牆板（半透明以看見夾道內 DCC），頂部開口通上夾層
    const chaseWall = std(0xe2e8f0, 0.45, 0.05, { transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide });
    function buildChase(o, H, W, D, gr) {
        const g = new T.Group(); const k = kit(g);
        const alongZ = o.d >= o.w;
        const L = alongZ ? o.d : o.w, t = alongZ ? o.w : o.d;
        const c = alongZ ? o.x : o.y, lim = (alongZ ? W : D) / 2 - 50;
        const gt = TEX.grille(); gt.repeat.set(L / 300, gr.h / 300);
        const grilleMat = new T.MeshStandardMaterial({ map: gt, roughness: 0.4, metalness: 0.45 });
        // 以 local X = 長軸、local Z = 厚度建模，再依方向旋轉
        const inner = new T.Group(); const ki = kit(inner);
        [-1, 1].forEach(sg => {
            if (Math.abs(c + sg * t / 2) >= lim) return;            // 貼外牆側不開口
            const z = sg * t / 2;
            ki.box(L, gr.bot, 40, M.grey, 0, 0, z);
            ki.box(L, gr.h, 40, grilleMat, 0, gr.bot, z);
            ki.box(L, 40, 60, M.steel, 0, gr.bot + gr.h, z);
            ki.box(L, H.r - gr.bot - gr.h - 40, 30, chaseWall, 0, gr.bot + gr.h + 40, z);
            for (let x = -L / 2; x <= L / 2 + 1; x += 1200) ki.box(30, H.r - gr.bot - gr.h - 40, 50, M.grey, x, gr.bot + gr.h + 40, z);
            const lb = label('RA 低位回風口', { height: 260, border: 'rgba(148,163,184,0.9)' });
            lb.position.set(0, gr.bot + gr.h + 260, z + sg * 120); inner.add(lb);
        });
        [-1, 1].forEach(e => ki.box(40, H.r, t, chaseWall, e * L / 2, 0, 0));     // 端牆
        inner.rotation.y = alongZ ? Math.PI / 2 : 0;
        g.add(inner); g.position.set(o.x, 0, o.y);
        return mergeStatic(g);
    }

    function buildWalls(W, D, H) {                                 // 後側兩面無塵室牆板 (不擋視角)
        const g = new T.Group();
        const mat = new T.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.22, roughness: 0.4, side: T.DoubleSide, depthWrite: false });
        const wN = new T.Mesh(G.plane, mat); wN.scale.set(W, H.r, 1); wN.position.set(0, H.r / 2, -D / 2); g.add(wN);
        const wW = new T.Mesh(G.plane, mat); wW.scale.set(D, H.r, 1); wW.rotation.y = Math.PI / 2; wW.position.set(-W / 2, H.r / 2, 0); g.add(wW);
        const pts = [];
        for (let x = -W / 2; x <= W / 2; x += 1200) pts.push(x, 0, -D / 2 + 5, x, H.r, -D / 2 + 5);
        for (let z = -D / 2; z <= D / 2; z += 1200) pts.push(-W / 2 + 5, 0, z, -W / 2 + 5, H.r, z);
        pts.push(-W / 2, 150, -D / 2 + 5, W / 2, 150, -D / 2 + 5, -W / 2 + 5, 150, -D / 2, -W / 2 + 5, 150, D / 2);
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
        g.add(new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.4 })));
        return g;
    }

    // ------------------------------------------------------------------ 管路工具
    const UP = new T.Vector3(0, 1, 0);
    function pipeSeg(g, a, b, r, mat, flow) {
        const d = new T.Vector3().subVectors(b, a); const L = d.length(); if (L < 1) return;
        const m = new T.Mesh(G.cyl, mat);
        m.scale.set(r, L, r); m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(UP, d.clone().normalize()); g.add(m);
        if (flow) {                                                // 流向箭頭外套管
            const tex = TEX.flow(); tex.repeat.set(3, L / (r * 6));
            const fm = new T.Mesh(G.cyl, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 }));
            fm.scale.set(r * 1.03, L, r * 1.03); fm.position.copy(m.position); fm.quaternion.copy(m.quaternion); g.add(fm);
            CR3D.flowTex.push({ tex, speed: flow });
        }
        return m;
    }
    function elbow(g, P, d1, d2, R, r, mat) {
        const geo = new T.TorusGeometry(R, r, 10, 12, Math.PI / 2);
        const m = new T.Mesh(geo, mat);
        const X = d2.clone().multiplyScalar(-1), Y = d1.clone(), Z = new T.Vector3().crossVectors(X, Y);
        m.matrixAutoUpdate = false;
        const C = P.clone().addScaledVector(d1, -R).addScaledVector(d2, R);
        m.matrix.makeBasis(X, Y, Z).setPosition(C);
        g.add(m);
    }
    function pipeRun(g, pts, r, mat, flow) {                       // 正交折線管路，轉角為長半徑彎頭
        const P = [];
        pts.forEach(p => { const v = new T.Vector3(p[0], p[1], p[2]); if (!P.length || P[P.length - 1].distanceTo(v) > 1) P.push(v); });
        for (let i = 1; i < P.length - 1;) {                       // 去除共線點
            const a = new T.Vector3().subVectors(P[i], P[i - 1]).normalize(), b = new T.Vector3().subVectors(P[i + 1], P[i]).normalize();
            if (a.dot(b) > 0.999) P.splice(i, 1); else i++;
        }
        const trims = P.map(() => 0);
        for (let i = 1; i < P.length - 1; i++) {
            const l1 = P[i].distanceTo(P[i - 1]), l2 = P[i].distanceTo(P[i + 1]);
            trims[i] = Math.min(r * 3, l1 * 0.45, l2 * 0.45);
        }
        for (let i = 0; i < P.length - 1; i++) {
            const d = new T.Vector3().subVectors(P[i + 1], P[i]).normalize();
            pipeSeg(g, P[i].clone().addScaledVector(d, trims[i]), P[i + 1].clone().addScaledVector(d, -trims[i + 1]), r, mat, flow);
        }
        for (let i = 1; i < P.length - 1; i++) {
            const d1 = new T.Vector3().subVectors(P[i], P[i - 1]).normalize(), d2 = new T.Vector3().subVectors(P[i + 1], P[i]).normalize();
            elbow(g, P[i], d1, d2, trims[i], r, mat);
        }
    }
    function valve(g, p, dir, r, type) {                           // type: ball | control | balance
        const k = kit(g);
        const q = new T.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
        const add = (geo, mat, sx, sy, sz, off) => { const m = new T.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.quaternion.copy(q); m.position.copy(p).add(off.clone().applyQuaternion(q)); g.add(m); return m; };
        add(G.cyl, M.flange, r * 1.7, 30, r * 1.7, new T.Vector3(0, -r * 1.1, 0));
        add(G.cyl, M.flange, r * 1.7, 30, r * 1.7, new T.Vector3(0, r * 1.1, 0));
        add(G.sph, M.valve, r * 1.35, r * 1.35, r * 1.35, new T.Vector3());
        const side = Math.abs(dir.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
        const stem = p.clone().addScaledVector(side, r * 1.4);
        if (type === 'control') {
            k.box(r * 1.6, r * 1.6, r * 1.6, M.actuator, stem.x + side.x * r * 0.8, stem.y - r * 0.8 + side.y * r * 0.8, stem.z);
            k.box(30, 30, 10, M.ledG, stem.x + side.x * r * 1.6, stem.y + side.y * r * 1.6, stem.z + r * 0.81);
        } else if (type === 'balance') {
            const w = new T.Mesh(new T.TorusGeometry(r * 0.9, 12, 6, 16), M.valveRed); w.position.copy(stem.clone().addScaledVector(side, r * 0.4)); w.lookAt(w.position.clone().add(side)); g.add(w);
        } else {
            k.box(side.x ? r * 2.4 : 30, side.y ? r * 2.4 : 30, 30, M.valveRed, stem.x + side.x * r * 1.2, stem.y - (side.y ? r * 1.2 : 15) + side.y * r * 1.2, stem.z);
        }
    }
    const DN = [[50, 60.3], [65, 76.1], [80, 88.9], [100, 114.3], [125, 139.7], [150, 168.3], [200, 219.1], [250, 273.1], [300, 323.9], [350, 355.6], [400, 406.4]];
    function pickDN(m3s, v = 1.8) {
        const dReq = Math.sqrt(4 * m3s / (Math.PI * v)) * 1000;
        return DN.find(d => d[1] * 0.92 >= dReq) || DN[DN.length - 1];
    }

    // ------------------------------------------------------------------ DCC 乾盤管 + 冰水管
    function buildDCC(o, H, ctx) {
        const g = new T.Group(); const k = kit(g);
        const alongZ = o.d >= o.w;
        const L = alongZ ? o.d : o.w, t = alongZ ? o.w : o.d, h = o.h || 2400;
        const nMod = Math.max(1, Math.round(L / 2400)), mL = L / nMod;
        // 局部座標：長軸 = local X，厚度 = local Z（+Z 指向室內側 / 上游）
        const inner = new T.Group(); const ki = kit(inner);
        const finMat = new T.MeshStandardMaterial({ map: TEX.fin(), roughness: 0.5, metalness: 0.5 });
        finMat.map.repeat.set(mL / 160, 1);
        for (let i = 0; i < nMod; i++) {
            const x = -L / 2 + (i + 0.5) * mL;
            ki.box(mL - 40, 80, t, M.steel, x, h - 80, 0);
            ki.box(mL - 40, 120, t + 80, M.darkSteel, x, 0, 0);                 // 滴水盤
            ki.box(60, h, t, M.steel, x - mL / 2 + 50, 0, 0);
            ki.box(60, h, t, M.steel, x + mL / 2 - 50, 0, 0);
            ki.box(mL - 160, h - 200, t * 0.8, finMat, x, 120, 0);
        }
        // 方向：local +Z 朝室內中心
        // ctx.up：上游側（來風側）之世界方向 ±1；靜壓層安裝時上游 = 夾道側
        const toRoom = ctx.up != null ? ctx.up : (alongZ ? -Math.sign(o.x || 1) : -Math.sign(o.y || 1));
        inner.rotation.y = alongZ ? (toRoom > 0 ? Math.PI / 2 : -Math.PI / 2) : (toRoom > 0 ? 0 : Math.PI);
        g.add(inner);
        // ---- 冰水管：流量依 DCC 能力分配
        const qKW = ctx.capKW;
        const m3s = qKW / (4.186 * 5) / 1000;                     // ΔT 5 K (14 → 19 °C)
        const dnMain = pickDN(m3s), dnBr = pickDN(m3s / nMod);
        const rM = dnMain[1] / 2 + 40, rB = dnBr[1] / 2 + 30;    // 含保溫
        const P = (lx, y, lz) => {                                // local → group
            const v = new T.Vector3(lx, y, lz).applyAxisAngle(UP, inner.rotation.y); return [v.x, v.y, v.z];
        };
        const yBot = 0, yTop = h, ySlab = ctx.ySlab != null ? ctx.ySlab : H.s;   // 以 DCC 底為 0；ySlab = 上方樓板/天花
        const pl = !!ctx.plenum;                                  // 靜壓層：冰水主管並排於盤管上方、夾道側
        const overhead = pl || (ySlab - yTop) > (rM * 2 + 150) * 2;
        const yS = pl ? yTop + rM + 100 : overhead ? yTop + (ySlab - yTop) * 0.35 : rM + 160;
        const yR = pl ? yS : overhead ? yTop + (ySlab - yTop) * 0.72 : rM + 160;
        const zS = t / 2 + (pl ? 150 : ctx.chase ? 120 : 450) + rM, zR = pl ? zS + rM * 2 + 200 : overhead ? zS : zS + rM * 2 + 250;
        if (pl) ki.box(L, ySlab - yTop, 30, M.offwhite, 0, yTop, 0);      // 盤管上方擋板：回風全數穿越盤管
        const zH = t / 2 + rB + 60;
        const xEnd = -L / 2 - 900;
        pipeRun(g, [P(xEnd, yS, zS), P(L / 2 - mL / 2, yS, zS)], rM, M.chws, 1);
        pipeRun(g, [P(L / 2 - mL / 2, yR, zR), P(xEnd, yR, zR)], rM, M.chwr, 1);
        [[yS, zS, M.chws], [yR, zR, M.chwr]].forEach(([y, z, mat]) => {     // 主管端：法蘭接冰水主幹管
            const e = new T.Vector3(...P(xEnd, y, z)), d = new T.Vector3(...P(-1, 0, 0)).sub(new T.Vector3(...P(0, 0, 0))).normalize();
            const f = new T.Mesh(G.cyl, M.flange); f.scale.set(rM * 1.45, 50, rM * 1.45); f.position.copy(e); f.quaternion.setFromUnitVectors(UP, d); g.add(f);
        });
        for (let i = 0; i < nMod; i++) {
            const x0 = -L / 2 + i * mL;
            const xs = x0 + mL * 0.3, xr = x0 + mL * 0.7;
            ki.cyl(rB * 0.8, mL - 200, M.chws, x0 + mL / 2, yBot + 260, zH - 60, 'x');   // 下集管 (供水)
            ki.cyl(rB * 0.8, mL - 200, M.chwr, x0 + mL / 2, yTop - 160, zH - 60, 'x');   // 上集管 (回水)
            pipeRun(g, [P(xs, yS, zS), P(xs, yBot + 260, zS), P(xs, yBot + 260, zH - 60)], rB, M.chws);
            pipeRun(g, [P(xr, yTop - 160, zH - 60), P(xr, yTop - 160, zR), P(xr, yR, zR)], rB, M.chwr);
            if (Math.abs(yS - (yBot + 260)) > rB * 6) valve(g, new T.Vector3(...P(xs, (yS + yBot + 260) / 2, zS)), new T.Vector3(0, 1, 0), rB, 'ball');
            else valve(g, new T.Vector3(...P(xs, yBot + 260, (zS + zH - 60) / 2)), new T.Vector3(...P(0, 0, 1)).normalize(), rB, 'ball');
            if (yR - yTop > rB * 6) {
                valve(g, new T.Vector3(...P(xr, yTop + (yR - yTop) * 0.35, zR)), new T.Vector3(0, 1, 0), rB, 'control');
                valve(g, new T.Vector3(...P(xr, yTop + (yR - yTop) * 0.7, zR)), new T.Vector3(0, 1, 0), rB, 'balance');
            } else {
                const dirZ = new T.Vector3(...P(0, 0, 1)).normalize();
                valve(g, new T.Vector3(...P(xr, yTop - 160, (zH - 60 + zR) / 2)), dirZ, rB, 'control');
            }
        }
        // 吊架 / 支架
        for (let x = -L / 2; x <= L / 2; x += 3000) {
            if (pl) {                                              // 吊架：雙吊桿 + 單層橫擔 (兩管並排)
                const za = zS - rM - 80, zb = zR + rM + 80, yb = yS - rM - 60;
                [za, zb].forEach(z => { const p = P(x, 0, z); k.cyl(10, ySlab - yb, M.hanger, p[0], yb, p[2], 'y', G.cyl6); });
                const bar = P(x, 0, (za + zb) / 2); k.box(alongZ ? zb - za : 60, 40, alongZ ? 60 : zb - za, M.hanger, bar[0], yb - 40, bar[2]);
            } else if (overhead) {                                 // 吊架：雙吊桿 + 雙層橫擔
                [-1, 1].forEach(sd => { const p = P(x, 0, zS + sd * (rM + 80)); k.cyl(10, ySlab - (yS - rM - 60), M.hanger, p[0], yS - rM - 60, p[2], 'y', G.cyl6); });
                [[yS, rM], [yR, rM]].forEach(([yy]) => { const bar = P(x, 0, zS); k.box(alongZ ? rM * 2 + 240 : 60, 40, alongZ ? 60 : rM * 2 + 240, M.hanger, bar[0], yy - rM - 60, bar[2]); });
            } else {
                [zS, zR].forEach(z => { const s = P(x, 0, z); k.box(alongZ ? rM * 2.4 : 120, yS - rM, alongZ ? 120 : rM * 2.4, M.hanger, s[0], 0, s[2]); });
            }
        }
        // 標籤
        const lb = label(`${o.label || 'DCC'} · ${Math.round(qKW).toLocaleString()} kW · 主管 DN${dnMain[0]} / 支管 DN${dnBr[0]}`, { height: 380, border: 'rgba(34,211,238,0.9)' });
        lb.position.set(0, pl ? ySlab + 300 : h + 700, 0); g.add(lb);
        const ls = label('CHWS 14°C', { height: 300, border: 'rgba(59,130,246,0.9)', color: '#bfdbfe' });
        ls.position.set(...P(xEnd - 300, yS + rM + 380, zS)); g.add(ls);
        const lr = label('CHWR 19°C', { height: 300, border: 'rgba(20,184,166,0.9)', color: '#99f6e4' });
        lr.position.set(...P(xEnd - 300, yR + rM + 380, zR + (overhead ? 0 : 400))); g.add(lr);
        g.position.set(o.x, ctx.y0 != null ? ctx.y0 : -(H.f + H.s), o.y);
        return mergeStatic(g);
    }

    // ------------------------------------------------------------------ 熱羽流 (Shader)
    const plumeVS = `
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        #include <clipping_planes_pars_vertex>
        void main(){
            vUv = uv;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz);
            #include <clipping_planes_vertex>
            gl_Position = projectionMatrix * mvPosition;
        }`;
    const plumeFS = `
        uniform float uTime; uniform float uStrength; uniform vec3 uColA; uniform vec3 uColB;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        #include <clipping_planes_pars_fragment>
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
            return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
        void main(){
            #include <clipping_planes_fragment>
            vec2 p = vec2(vUv.x * 9.0, vUv.y * 3.0 - uTime * 0.55);
            float n = fbm(p + fbm(p * 1.7 + uTime * 0.1));
            float rim = pow(abs(dot(vN, vV)), 1.4);
            float a = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.08, vUv.y) * (0.25 + 0.95 * n) * rim * uStrength;
            vec3 c = mix(uColA, uColB, vUv.y + n * 0.25);
            gl_FragColor = vec4(c, min(0.5, a * 0.6));
        }`;
    function buildPlumes(machines, H, phys) {
        const g = new T.Group();
        const geo = new T.CylinderGeometry(1.35, 1, 1, 40, 6, true); geo.translate(0, 0.5, 0);
        const v = phys ? phys.ffuVel : 0.4;
        machines.forEach(mc => {
            if (!(mc.heat >= 15)) return;                                   // 工作台等低發熱不繪羽流
            let hw = mc.w, hd = mc.d, hz = mc.z;
            if (mc.heatPos === 'center') { hw /= 2; hd /= 2; }
            else if (mc.heatPos === 'rear') { hd /= 3; hz -= mc.d / 2 - hd / 2; }
            else if (mc.heatPos === 'front') { hd /= 3; hz += mc.d / 2 - hd / 2; }
            // 局部 Ri：下吹氣流流經機台頂面所吸收之溫升 ΔT = q″/(ρ·cp·v)
            const qpp = (mc.heat / 100) * (CR3D.kwPerM2 || 5) * 1000;          // W/m²
            const dT = v > 0 ? qpp / (1.2 * 1006 * v) : 0;
            const clear = Math.max(300, H.r - mc.h) / 1000;
            const Ri = v > 0 ? 9.81 / 296 * dT * clear / (v * v) : 5;
            const frac = Math.min(0.95, Ri / (1 + Ri));
            const ph = Math.max(250, clear * 1000 * frac);
            const uni = { uTime: { value: 0 }, uStrength: { value: Math.min(1.2, 0.35 + mc.heat / 100) }, uColA: { value: new T.Color(0xff5a1f) }, uColB: { value: new T.Color(0xffd166) } };
            const mat = new T.ShaderMaterial({ vertexShader: plumeVS, fragmentShader: plumeFS, uniforms: uni, transparent: true, depthWrite: false, side: T.DoubleSide, clipping: true });
            const m = new T.Mesh(geo, mat);
            m.scale.set(hw * 0.5, ph, hd * 0.5); m.position.set(mc.x, mc.h + 10, hz);
            g.add(m); CR3D.plumeUniforms.push(uni);
            const hot = new T.Mesh(G.plane, new T.MeshBasicMaterial({ color: 0xff6b2c, transparent: true, opacity: 0.10 + mc.heat / 600, depthWrite: false }));
            hot.scale.set(hw, hd, 1); hot.rotation.x = -Math.PI / 2; hot.position.set(mc.x, mc.h + 12, hz); g.add(hot);
            mc.plumeRi = Ri;
        });
        return g;
    }

    // ------------------------------------------------------------------ 人員 / OHT / 標籤
    function person(suitMat) {
        const g = new T.Group(); const k = kit(g);
        const legL = new T.Group(), legR = new T.Group();
        [legL, legR].forEach((lg, i) => {
            const kk = kit(lg); kk.cyl(70, 780, suitMat, 0, -780, 0, 'y', G.cyl8); kk.box(140, 260, 230, M.boot, 0, -800, 30);
            lg.position.set((i ? 1 : -1) * 95, 830, 0); g.add(lg);
        });
        k.cyl(185, 640, suitMat, 0, 820, 0);
        const hood = new T.Mesh(G.sph, suitMat); hood.scale.set(125, 150, 130); hood.position.set(0, 1610, 0); g.add(hood);
        const visor = new T.Mesh(G.box, M.visor); visor.scale.set(170, 80, 40); visor.position.set(0, 1630, 120); g.add(visor);
        [-1, 1].forEach(s => { const a = new T.Mesh(G.cyl8, suitMat); a.scale.set(55, 620, 55); a.position.set(s * 235, 1170, 0); a.rotation.z = s * 0.12; g.add(a);
            const h = new T.Mesh(G.sph, M.glove); h.scale.set(55, 60, 55); h.position.set(s * 270, 860, 0); g.add(h); });
        g.userData.legs = [legL, legR];
        return g;
    }

    function buildDecor(decor, H) {
        const room = new T.Group(), ceil = new T.Group();
        CR3D.walkers = []; CR3D.ohtCars = [];
        if (!decor) return { room, ceil };
        (decor.people || []).forEach(p => {
            const m = person(p.suit === 'blue' ? M.suitBlue : M.suit);
            m.position.set(p.x, 0, p.z); m.rotation.y = p.rot || 0; room.add(m);
            if (p.walk) CR3D.walkers.push({ m, a: new T.Vector3(p.walk[0], 0, p.walk[1]), b: new T.Vector3(p.walk[2], 0, p.walk[3]), s: Math.random(), v: 0.9 + Math.random() * 0.3 });
        });
        (decor.oht || []).forEach(loop => {
            const [x0, z0, x1, z1] = loop.rect; const yR = H.r - (loop.drop || 450);
            const k = kit(ceil);
            const segs = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
            segs.forEach(([ax, az, bx, bz]) => {
                const L = Math.hypot(bx - ax, bz - az);
                k.box(ax === bx ? 140 : L + 140, 90, az === bz ? 140 : L + 140, M.steel, (ax + bx) / 2, yR, (az + bz) / 2);
                for (let s = 0; s <= L; s += 2400) {
                    const t = L ? s / L : 0; k.cyl(12, H.r - yR - 90, M.hanger, ax + (bx - ax) * t, yR + 90, az + (bz - az) * t, 'y', G.cyl6);
                }
            });
            const per = 2 * (Math.abs(x1 - x0) + Math.abs(z1 - z0));
            for (let i = 0; i < (loop.cars || 3); i++) {
                const car = new T.Group(); const kc = kit(car);
                kc.box(560, 620, 880, M.white, 0, -720, 0, true);
                kc.box(580, 80, 900, M.blueAccent, 0, -160, 0);
                kc.box(420, 320, 420, M.foup, 0, -1060, 0);
                kc.box(40, 40, 40, M.ledA, 300, -400, 300);
                car.position.y = yR; ceil.add(car);
                CR3D.ohtCars.push({ car, segs, per, s: per * i / (loop.cars || 3), v: 1600 });
            }
        });
        (decor.labels || []).forEach(l => {
            const sp = label(l.text, { height: l.h || 520, border: l.border || 'rgba(56,189,248,0.85)' });
            sp.position.set(l.x, l.y != null ? l.y : H.r + 900, l.z); room.add(sp);
        });
        return { room, ceil };
    }

    function ohtPos(o) {
        let s = ((o.s % o.per) + o.per) % o.per;
        for (const [ax, az, bx, bz] of o.segs) {
            const L = Math.hypot(bx - ax, bz - az);
            if (s <= L) { const t = s / L; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, rot: Math.atan2(bx - ax, bz - az) }; }
            s -= L;
        }
        return { x: o.segs[0][0], z: o.segs[0][1], rot: 0 };
    }

    // ------------------------------------------------------------------ 公開 API
    const CR3D = window.CR3D = {
        kwPerM2: 5, plumeUniforms: [], flowTex: [], walkers: [], ohtCars: [], plumeGroup: null, lampMat: null, t0: performance.now(),
        reset() { this.plumeUniforms = []; this.flowTex = []; this.walkers = []; this.ohtCars = []; this.plumeGroup = null; this.t0 = performance.now(); },
        label, buildTool, buildChase, buildFFUs, buildCeiling, buildFloors, buildWalls, buildDCC, buildPlumes, buildDecor,
        // 室內 IBL：白色天花燈帶 + 灰牆 + 深色地板，以 PMREM 預濾波，讓金屬/烤漆材質有正確反射
        envMap(renderer) {
            const pm = new T.PMREMGenerator(renderer);
            const s = new T.Scene();
            s.add(new T.Mesh(new T.BoxGeometry(20, 8, 20), new T.MeshBasicMaterial({ color: 0x3a4556, side: T.BackSide })));
            const fl = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshBasicMaterial({ color: 0x1c2330 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -3.9; s.add(fl);
            const lm = new T.MeshBasicMaterial({ color: 0xffffff }); lm.color.multiplyScalar(1.4);
            for (let i = -4; i <= 4; i++) { const p = new T.Mesh(new T.PlaneGeometry(0.5, 18), lm); p.rotation.x = Math.PI / 2; p.position.set(i * 2, 3.9, 0); s.add(p); }
            const tex = pm.fromScene(s, 0.04).texture; pm.dispose();
            return tex;
        },
        setPlumes(on) { if (this.plumeGroup) this.plumeGroup.visible = on; },
        setYellow(on) { if (this.lampMat) this.lampMat.color.setHex(on ? 0xfbbf24 : 0xf8fafc); },
        tick(dt, timeScale) {
            const t = (performance.now() - this.t0) / 1000;
            this.plumeUniforms.forEach(u => { u.uTime.value = t * timeScale; });
            this.flowTex.forEach(f => { f.tex.offset.y -= 0.01 * f.speed * timeScale; });
            this.walkers.forEach(w => {
                w.s += dt * w.v * 0.05 * timeScale;
                const ph = (w.s % 2), f = ph < 1 ? ph : 2 - ph;
                w.m.position.lerpVectors(w.a, w.b, f);
                const dir = ph < 1 ? 1 : -1;
                w.m.rotation.y = Math.atan2((w.b.x - w.a.x) * dir, (w.b.z - w.a.z) * dir);
                const sw = Math.sin(w.s * 40) * 0.35;
                w.m.userData.legs[0].rotation.x = sw; w.m.userData.legs[1].rotation.x = -sw;
            });
            this.ohtCars.forEach(o => {
                o.s += o.v * dt * timeScale;
                const p = ohtPos(o); o.car.position.x = p.x; o.car.position.z = p.z; o.car.rotation.y = p.rot;
            });
        }
    };
})();
