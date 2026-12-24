/**
 * NVIDIA Vera Rubin NVL72 白區模擬 — 極致擬真工業級 Fanwall 模組
 * DTC.buildFanWalls() V5：4×4 cell 插入式 EC 風機陣列 + 整片式冰水盤管/濾網 + 保溫冰水立管閥組
 * * * 參考設計：
 * - Vertiv CRAH Fan Wall (Chilled Water)
 * - STULZ CyberAir 3PRO Fanwall
 * - Ziehl-Abegg ZAvblue / ebm-papst RadiPac EC Fan
 */
DTC.buildFanWalls = function() {
    const FW = this.VR_LAYOUT.fanwall;
    const fwGroup = this.layers.fanwall;

    // 1. 初始化工業標準色卡與材料特性 (RAL 7035 / RAL 7021 / 國標銅 / 不鏽鋼)
    if (!this.materials.fanwallCasing) {
        // 與機櫃骨架 (rackFrame) 一致的深色烤漆材質 (Vera Rubin 標誌性機櫃外殼)
        this.materials.fanwallCasing = new THREE.MeshStandardMaterial({ 
            color: 0x1e293b, 
            metalness: 0.8, 
            roughness: 0.4 
        });
        // 鈑金面板也改為與機櫃一致
        this.materials.fanwallPanel = this.materials.fanwallCasing;
        // 鍍鋅鋼板 / 鋁合金骨架 (Galvanized / Alum Frame)
        this.materials.fanwallTrim = new THREE.MeshStandardMaterial({ 
            color: 0x90a4ae, 
            metalness: 0.8, 
            roughness: 0.3 
        });
        // 鋼絲防護網 (Grille Guard 鋼絲)
        this.materials.fanwallGrille = new THREE.MeshStandardMaterial({ 
            color: 0x475569, 
            metalness: 0.9, 
            roughness: 0.15 
        });
        // Ziehl-Abegg 標誌性 EC 藍色外轉子電機 Hub/Rotor 殼體
        this.materials.ecFanBlue = new THREE.MeshStandardMaterial({
            color: 0x005b94, 
            metalness: 0.75, 
            roughness: 0.25
        });
        // 仿生葉片高剛性碳黑複合塑膠 (Composite Matte Black)
        this.materials.fanwallBlade = new THREE.MeshStandardMaterial({ 
            color: 0x1e293b, 
            metalness: 0.25, 
            roughness: 0.45 
        });
        // 不鏽鋼冷凍水管路 (Stainless steel pipes)
        this.materials.pipeStainless = new THREE.MeshStandardMaterial({
            color: 0xf2f4f4, 
            metalness: 0.95, 
            roughness: 0.12
        });
        // 銅管 / U型彎頭與激磁繞組 (Pure Copper)
        this.materials.fanwallCopper = new THREE.MeshStandardMaterial({ 
            color: 0xe67e22, 
            emissive: 0x2d1100,
            metalness: 0.95, 
            roughness: 0.18 
        });
        // 鍍鋅冷卻翅片群 (Coil Fin Core)
        this.materials.coilFinMat = new THREE.MeshStandardMaterial({
            color: 0x78909c, 
            metalness: 0.75, 
            roughness: 0.35
        });
        // Belimo 亮橙色閥門執行器 (Belimo Orange Actuator)
        this.materials.belimoOrange = new THREE.MeshStandardMaterial({
            color: 0xff5500, 
            metalness: 0.2, 
            roughness: 0.45
        });
        // 閥體黃銅與接頭 (Industrial Brass)
        this.materials.brassMat = new THREE.MeshStandardMaterial({
            color: 0xd4af37, 
            metalness: 0.85, 
            roughness: 0.25
        });
        // 防震黑色橡膠軟接頭 (Rubber Bellows)
        this.materials.rubberBellows = new THREE.MeshStandardMaterial({
            color: 0x11161b, 
            metalness: 0.0, 
            roughness: 0.9
        });
        // 亮鋅高強度緊固螺栓 (Galvanized Bolt Fasteners)
        this.materials.boltMat = new THREE.MeshStandardMaterial({
            color: 0xbdc3c7, 
            metalness: 0.95, 
            roughness: 0.1
        });
        
        this.materials.fanwallLed = new THREE.MeshBasicMaterial({ color: 0x22c55e });

        // 【防呆補強】定義原本缺漏的 materials.fanFrame，避免 runtime 拋 undefined 錯誤
        this.materials.fanFrame = this.materials.fanwallCasing;

        // 【防呆補強】定義進風過濾網框材質，防範 V4.1 中漏掉導致的 runtime 拋 undefined 錯誤
        this.materials.filterFrameMat = new THREE.MeshStandardMaterial({
            color: 0xe2e8f0, 
            metalness: 0.95,
            roughness: 0.1
        });

        // 建立高密度冷卻翅片法線貼圖 (Procedural Normal Map for Super-Dense Fins)
        const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#8080ff'; ctx.fillRect(0, 0, 128, 128); // 基準藍
        ctx.fillStyle = '#a080ff'; // 斜向受光模擬
        for (let x = 0; x < 128; x += 4) {
            ctx.fillRect(x, 0, 2, 128);
        }
        this.textures.coilFinNormal = new THREE.CanvasTexture(canvas);
        this.textures.coilFinNormal.wrapS = THREE.RepeatWrapping;
        this.textures.coilFinNormal.wrapT = THREE.RepeatWrapping;
        this.textures.coilFinNormal.repeat.set(24, 1);
        this.materials.coilFinMat.normalMap = this.textures.coilFinNormal;
        this.materials.coilFinMat.normalScale = new THREE.Vector2(0.8, 0.8);

        // 側面小狀態螢幕紋理 (保留既有控制螢幕設定)
        const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256;
        const sctx = sc.getContext('2d');
        sctx.fillStyle = '#020617'; sctx.fillRect(0, 0, 512, 256);
        sctx.fillStyle = '#76b900'; sctx.fillRect(0, 0, 512, 30);
        sctx.fillStyle = '#000'; sctx.font = 'bold 18px monospace'; sctx.fillText('FANWALL UNIT CONTROL', 10, 22);
        sctx.fillStyle = '#fff'; sctx.font = 'bold 34px monospace'; sctx.fillText('96 kW', 20, 100);
        sctx.fillStyle = '#0ea5e9'; sctx.font = 'bold 26px monospace'; sctx.fillText('MODE: AUTO', 20, 150);
        sctx.fillStyle = '#22c55e'; sctx.font = 'bold 16px monospace'; sctx.fillText('● ALL SYSTEMS NOMINAL', 20, 230);
        this.textures.fanwallScreen = new THREE.CanvasTexture(sc);
        this.materials.fanwallScreen = new THREE.MeshBasicMaterial({ map: this.textures.fanwallScreen });

        // 預留擴充位 Canvas 紋理
        const rc = document.createElement('canvas'); rc.width = 1024; rc.height = 264;
        const rctx = rc.getContext('2d');
        rctx.fillStyle = '#facc15';
        rctx.font = 'bold 60px Arial, sans-serif';
        rctx.textAlign = 'center'; rctx.textBaseline = 'middle';
        rctx.fillText('RESERVED • FANWALL N+1', 512, 132);
        this.textures.fanwallReserved = new THREE.CanvasTexture(rc);
        this.materials.fanwallReserved = new THREE.MeshBasicMaterial({ map: this.textures.fanwallReserved, transparent: true, depthWrite: false });
    }

    // 3. 輔助導航與材質建立
    if (!this.materials.filterFiberMat) {
        // 【優化】將原本 Wireframe 虛擬濾網重構為「灰白灰白」高物理實體阻光濾芯
        this.materials.filterFiberMat = new THREE.MeshStandardMaterial({
            color: 0xdfe4ea,          // 工業灰白防塵纖維色 (RAL 9003 / RAL 7035 相似度調校)
            roughness: 0.85,          // 纖維紙質漫反射
            metalness: 0.05,          // 非金屬高分子聚合物
            transparent: true,
            opacity: 0.92,            // 92% 高遮光率，大幅阻隔前後直接通透的空洞視感
            side: THREE.DoubleSide,   // 雙面渲染確保折疊百葉面不受背向剔除影響
            depthWrite: true
        });
    } else {
        // 若外部已建立，直接覆寫關鍵屬性確保即時套用
        this.materials.filterFiberMat.wireframe = false;
        this.materials.filterFiberMat.color.setHex(0xdfe4ea);
        this.materials.filterFiberMat.roughness = 0.85;
        this.materials.filterFiberMat.metalness = 0.05;
        this.materials.filterFiberMat.transparent = true;
        this.materials.filterFiberMat.opacity = 0.92;
        this.materials.filterFiberMat.side = THREE.DoubleSide;
        this.materials.filterFiberMat.depthWrite = true;
    }

    // ---- V5 補充材質：葉輪雙面材質、鍍鋅雙面板、EC 馬達壓鑄殼、冰水管保溫、遠景 LOD 貼圖 ----
    if (!this.materials.fanwallHub) {
        // 外轉子馬達鐘形轉子殼 (從進風眼可見的銀色 hub)
        this.materials.fanwallHub = new THREE.MeshStandardMaterial({ color: 0xc5ccd3, metalness: 0.9, roughness: 0.25 });
        // 複合材料葉輪 (前盤/葉片為薄殼，需雙面渲染)
        this.materials.ecFanBlueDS = new THREE.MeshStandardMaterial({ color: 0x0a6aa8, metalness: 0.35, roughness: 0.4, side: THREE.DoubleSide });
        // 鍍鋅鋼板 (隔板/進風板/集風圈為薄板，需雙面渲染)
        this.materials.fanwallTrimDS = new THREE.MeshStandardMaterial({ color: 0xa7b4bd, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide });
        // EC 馬達電子殼 (壓鑄鋁黑灰烤漆)
        this.materials.fanwallMotor = new THREE.MeshStandardMaterial({ color: 0x2b333c, metalness: 0.6, roughness: 0.45 });
        // 冰水管閉孔發泡保溫 (Armaflex 黑)
        this.materials.pipeInsulation = new THREE.MeshStandardMaterial({ color: 0x15181c, metalness: 0.0, roughness: 0.95 });
        // 球閥手柄
        this.materials.valveLever = new THREE.MeshStandardMaterial({ color: 0xc81e1e, metalness: 0.2, roughness: 0.5 });

        // 遠景 LOD：出風面 4×4 風扇陣列貼圖 / 回風面濾網陣列貼圖
        const drawGridFace = (drawCell) => {
            const cv = document.createElement('canvas'); cv.width = 512; cv.height = 470;
            const c = cv.getContext('2d');
            c.fillStyle = '#1e293b'; c.fillRect(0, 0, 512, 470);
            const gx0 = 4, gx1 = 508, gy0 = 9, gy1 = 449;
            const cw = (gx1 - gx0) / 4, chh = (gy1 - gy0) / 4;
            c.fillStyle = '#8a979f'; c.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
            for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
                drawCell(c, gx0 + cw * i + 3, gy0 + chh * j + 3, cw - 6, chh - 6);
            }
            const tex = new THREE.CanvasTexture(cv);
            tex.anisotropy = 4;
            return tex;
        };
        this.textures.fanwallFaceLow = drawGridFace((c, x, y, w, h) => {
            const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) * 0.40;
            c.fillStyle = '#0b1118'; c.fillRect(x, y, w, h);
            c.fillStyle = '#0a5f96'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#06121c'; c.beginPath(); c.arc(cx, cy, r * 0.66, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#2b333c'; c.beginPath(); c.arc(cx, cy, r * 0.36, 0, Math.PI * 2); c.fill();
            c.strokeStyle = '#9aa5ad'; c.lineWidth = 1;
            for (let k = 1; k <= 6; k++) { c.beginPath(); c.arc(cx, cy, r * 1.15 * k / 6, 0, Math.PI * 2); c.stroke(); }
            c.strokeStyle = '#7d8a93'; c.lineWidth = 2;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y + h); c.moveTo(x + w, y); c.lineTo(x, y + h); c.stroke();
        });
        this.textures.fanwallFilterLow = drawGridFace((c, x, y, w, h) => {
            c.fillStyle = '#d9dee3'; c.fillRect(x, y, w, h);
            c.fillStyle = '#b9c0c7';
            for (let px = x + 2; px < x + w; px += 5) c.fillRect(px, y, 2, h);
        });
        this.materials.fanwallFaceLow = new THREE.MeshStandardMaterial({ map: this.textures.fanwallFaceLow, metalness: 0.4, roughness: 0.5 });
        this.materials.fanwallFilterLow = new THREE.MeshStandardMaterial({ map: this.textures.fanwallFilterLow, metalness: 0.1, roughness: 0.8 });
    }

    // ==========================================================================
    // V5 幾何配置：參考 Huntair FanWall / ebm-papst FanGrid / STULZ CyberWall
    //   氣流 +X(回風/熱側) → 濾網 → 冰水盤管 → 進風隔板(bulkhead) → 插入式 EC 離心風機 → -X 出風面(朝機櫃)
    //   出風面為 4×4 鍍鋅隔板 cell 陣列，每個 cell 一台 plug fan：集風圈 + 後彎葉輪 + 背置 EC 馬達 + 四臂支架 + 同心護網
    // ==========================================================================
    const NC = 4, NR = 4;
    const arrZ0 = -FW.d / 2 + 0.02, arrZ1 = FW.d / 2 - 0.02;   // 側板內緣
    const arrY0 = -FW.h / 2 + 0.10, arrY1 = FW.h / 2 - 0.04;   // 底座之上、頂板之下
    const cellW = (arrZ1 - arrZ0) / NC;
    const cellH = (arrY1 - arrY0) / NR;
    const cellZs = Array.from({ length: NC }, (_, i) => arrZ0 + cellW * (i + 0.5));
    const cellYs = Array.from({ length: NR }, (_, j) => arrY1 - cellH * (j + 0.5));

    // 葉輪 / 集風圈尺寸 (以 cell 短邊比例決定，維持 plug fan 典型 wheel/cell ≈ 0.78)
    const fanRadius = Math.min(cellW, cellH) * 0.39;     // 葉輪外徑 R
    const eyeR = fanRadius * 0.65;                       // 進風眼半徑
    const coneOuterR = fanRadius * 0.82;                 // 集風圈喇叭口外緣 (= 隔板開孔)
    const coneThroatR = eyeR - 0.006;                    // 集風圈喉部 (插入葉輪進風眼內)
    const eyeX = fanRadius * 0.475;                      // 前盤進風眼離後盤的軸向高度
    const outletB2 = fanRadius * 0.25;                   // 葉輪出口寬度 b2
    const guardR = Math.min(cellW, cellH) / 2 - 0.02;    // 護網外徑

    // 軸向 (X) 站位
    const xFace = -FW.w / 2 + 0.02;      // 出風面 (隔板終止)
    const xBulk = 0.03;                  // 進風隔板
    const xRotor = xBulk - 0.13;         // 葉輪後盤
    const xMotor = xRotor - 0.05;        // EC 馬達中心
    const xArm = xRotor - 0.10;          // 四臂支架
    const xGuard = xFace + 0.008;        // 護網

    // 盤管 / 濾網站位
    const coilX0 = 0.20, coilX1 = 0.32;
    const coilZ0 = -1.10, coilZ1 = 0.95;
    const coilY0 = -0.93, coilY1 = 1.02;
    const tubePitch = 0.075;
    const filterX = FW.w / 2 - 0.05;
    const filterDepth = 0.045;
    const hdrZ = 1.06, hdrSupplyX = 0.20, hdrReturnX = 0.32, hdrR = 0.026, insulR = 0.048;
    const ceilLocalY = this.VR_LAYOUT.room.ceilingY - FW.h / 2;

    // ---- 後彎式葉片組 (7 片薄殼葉片合併為單一幾何，位於後盤與前盤之間) ----
    const shroudX = (r) => {
        if (r <= eyeR) return eyeX;
        const t = (r - eyeR) / (fanRadius - eyeR);
        return outletB2 + (eyeX - outletB2) * Math.pow(1 - t, 1.8);
    };
    const buildAerofoilBladeGeo = () => {
        const pos = [], idx = [];
        const count = 7, N = 10, beta = 0.8;          // beta：入口→出口的後彎包角 (rad)
        const rIn = fanRadius * 0.42;
        for (let b = 0; b < count; b++) {
            const phi0 = (b / count) * Math.PI * 2;
            const base = pos.length / 3;
            for (let i = 0; i <= N; i++) {
                const t = i / N;
                const r = rIn + (fanRadius - rIn) * t;
                // 後彎：葉尖相對旋轉方向 (+X 右手) 落後於葉根
                const phi = phi0 - beta * Math.pow(t, 1.15);
                const y = r * Math.cos(phi), z = r * Math.sin(phi);
                pos.push(0.002, y, z, shroudX(r) - 0.002, y, z);
            }
            for (let i = 0; i < N; i++) {
                const a = base + i * 2;
                idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
    };

    // ---- 集風圈 (Inlet Cone / Bellmouth)：隔板上的喇叭口，喉部插入葉輪進風眼 ----
    const buildVenturiNozzleGeo = () => {
        const pts = [new THREE.Vector2(coneOuterR + 0.012, 0.0)];
        for (let i = 0; i <= 10; i++) {
            const a = (i / 10) * Math.PI / 2;
            pts.push(new THREE.Vector2(
                coneThroatR + (coneOuterR - coneThroatR) * (1 - Math.sin(a)),
                -0.05 * (1 - Math.cos(a))
            ));
        }
        pts.push(new THREE.Vector2(coneThroatR, -0.065));
        return new THREE.LatheGeometry(pts, 40).rotateZ(-Math.PI / 2); // lathe 軸 (Y) → +X
    };

    // ---- 馬達四臂支架 (扁鋼)：由馬達背蓋放射至 cell 四角隔板 ----
    const buildSpiderArmGeo = () => new THREE.BoxGeometry(0.006, 0.028, 1);

    // ---- 真實褶形過濾網 (Pleated Filter) 幾何生成 ----
    const buildPleatedFilterGeo = (width, height, depth) => {
        const geo = new THREE.BufferGeometry();
        const vertices = [];
        const indices = [];
        const uvs = [];

        const pleatCount = 24; // 24褶
        const pleatWidth = width / pleatCount;

        for (let i = 0; i <= pleatCount; i++) {
            const z = -width / 2 + i * pleatWidth;
            const x = (i % 2 === 0) ? -depth / 2 : depth / 2; // Z字形鋸齒褶皺

            vertices.push(x, height / 2, z);
            uvs.push(i / pleatCount, 1);
            vertices.push(x, -height / 2, z);
            uvs.push(i / pleatCount, 0);
        }

        for (let i = 0; i < pleatCount; i++) {
            const v0 = i * 2;
            const v1 = i * 2 + 1;
            const v2 = (i + 1) * 2;
            const v3 = (i + 1) * 2 + 1;
            indices.push(v0, v1, v2);
            indices.push(v1, v3, v2);
        }

        geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        return geo;
    };

    // ---- 進風隔板 (Inlet Bulkhead)：每 cell 一塊開圓孔的鍍鋅板 ----
    const bulkShape = new THREE.Shape();
    bulkShape.moveTo(-cellW / 2, -cellH / 2);
    bulkShape.lineTo(cellW / 2, -cellH / 2);
    bulkShape.lineTo(cellW / 2, cellH / 2);
    bulkShape.lineTo(-cellW / 2, cellH / 2);
    bulkShape.lineTo(-cellW / 2, -cellH / 2);
    const bulkHole = new THREE.Path();
    bulkHole.absarc(0, 0, coneOuterR, 0, Math.PI * 2, true);
    bulkShape.holes.push(bulkHole);
    const bulkheadGeo = new THREE.ShapeGeometry(bulkShape, 32).rotateY(Math.PI / 2);

    // 2. 共用幾何
    const box1 = new THREE.BoxGeometry(1, 1, 1);
    const bladeGeo = buildAerofoilBladeGeo();
    const venturiGeo = buildVenturiNozzleGeo();
    const spiderArmGeo = buildSpiderArmGeo();

    // 葉輪：後盤、前盤 (曲面 lathe)、外轉子鐘形殼、鼻錐
    const backplateGeo = new THREE.CylinderGeometry(fanRadius, fanRadius, 0.004, 40).rotateZ(-Math.PI / 2);
    const shroudPts = [
        new THREE.Vector2(eyeR - 0.004, eyeX + 0.014),
        new THREE.Vector2(eyeR, eyeX + 0.012),
        new THREE.Vector2(eyeR, eyeX)
    ];
    for (let i = 1; i <= 10; i++) {
        const r = eyeR + (fanRadius - eyeR) * (i / 10);
        shroudPts.push(new THREE.Vector2(r, shroudX(r)));
    }
    const shroudGeo = new THREE.LatheGeometry(shroudPts, 40).rotateZ(-Math.PI / 2);
    const rotorBellGeo = new THREE.CylinderGeometry(fanRadius * 0.30, fanRadius * 0.36, 0.07, 24).rotateZ(-Math.PI / 2);
    const noseGeo = new THREE.SphereGeometry(fanRadius * 0.30, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2);

    // EC 馬達電子殼細部
    const motorR = fanRadius * 0.35;
    const motorBodyGeo = new THREE.CylinderGeometry(motorR, motorR, 0.08, 24).rotateZ(-Math.PI / 2);
    const motorRearCoverGeo = new THREE.CylinderGeometry(motorR + 0.004, motorR + 0.004, 0.01, 24).rotateZ(-Math.PI / 2);
    const motorFinGeo = new THREE.BoxGeometry(0.07, 0.016, 0.004); // 軸向散熱鰭片 (徑向朝外)
    const terminalBoxGeo = new THREE.BoxGeometry(0.05, 0.03, 0.05);
    const cableGlandGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.014, 8);

    // 同心護網：每個半徑一組 torus (避免縮放造成線徑消失)，加 8 根徑向輻條與中心板
    const guardRingRadii = [0.18, 0.34, 0.50, 0.66, 0.82, 1.0].map(k => guardR * k);
    const guardRingGeos = guardRingRadii.map(r => new THREE.TorusGeometry(r, 0.0022, 4, 48).rotateY(Math.PI / 2));
    const guardSpokeGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 1, 6);  // 沿 Y，實例化時繞 X 旋轉成徑向
    const guardHubGeo = new THREE.CylinderGeometry(guardR * 0.18, guardR * 0.18, 0.004, 20).rotateZ(-Math.PI / 2);

    // 緊固件 / 吊耳 / LED
    const washerGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.0018, 12);
    const eyeGeo = new THREE.TorusGeometry(0.025, 0.006, 6, 12);
    const ledIndicatorGeo = new THREE.SphereGeometry(0.007, 8, 8);

    // 盤管：U 型回彎 (連接上下相鄰兩管，凸出 -Z 端管板外)、集管支管
    const uBendGeo = new THREE.TorusGeometry(tubePitch / 2, 0.0055, 6, 10, Math.PI)
        .rotateZ(Math.PI / 2).rotateY(-Math.PI / 2);
    const headerStubGeo = new THREE.CylinderGeometry(0.007, 0.007, 1, 8).rotateX(Math.PI / 2);

    // 冰水管路 / 閥件
    const pipeGeoVert = new THREE.CylinderGeometry(hdrR, hdrR, 1.0, 16);
    const insulGeo = new THREE.CylinderGeometry(insulR, insulR, 1.0, 20);
    const flangeGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.014, 16);
    const ballValveGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.07, 12);
    const valveActuatorGeo = new THREE.BoxGeometry(0.07, 0.06, 0.06);
    const PICVBodyGeo = new THREE.BoxGeometry(0.075, 0.09, 0.07);
    const strainerGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.10, 10);
    const transmitterBoxGeo = new THREE.BoxGeometry(0.06, 0.08, 0.025);

    const pushLocalMatrix = (arr, px, py, pz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
        const dummy = new THREE.Object3D();
        dummy.position.set(px, py, pz);
        dummy.scale.set(sx, sy, sz);
        dummy.rotation.set(rx, ry, rz);
        dummy.updateMatrix();
        arr.push(dummy.matrix.clone());
    };

    const addLocalInstancedMesh = (parent, geo, mat, matrices, castShadow = true) => {
        if (!matrices.length) return;
        const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
        matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        parent.add(mesh);
    };

    const reservedGroup = new THREE.Group();
    const lowBodyMats = [
        this.materials.fanwallFilterLow,   // +X 回風面
        this.materials.fanwallFaceLow,     // -X 出風面
        this.materials.fanwallCasing, this.materials.fanwallCasing,
        this.materials.fanwallCasing, this.materials.fanwallCasing
    ];

    // ---- 【葉輪轉子模組】EC 後彎式插入離心葉輪 (Plug Fan Impeller)，繞局部 X 軸旋轉 ----
    const buildIndustrialRotor = () => {
        const rotor = new THREE.Group();
        const parts = [
            [backplateGeo, this.materials.ecFanBlue, -0.002],
            [shroudGeo, this.materials.ecFanBlueDS, 0],
            [bladeGeo, this.materials.ecFanBlueDS, 0],
            [rotorBellGeo, this.materials.fanwallHub, 0.035],
            [noseGeo, this.materials.fanwallHub, 0.07]
        ];
        parts.forEach(([geo, mat, x]) => {
            const m = new THREE.Mesh(geo, mat);
            m.position.x = x;
            m.castShadow = true;
            m.receiveShadow = true;
            rotor.add(m);
        });
        return rotor;
    };

    // 4. 針對每一組 Slot 進行風牆單元建造
    FW.slotZs.forEach((cz, slotIdx) => {
        const isInstalled = FW.installed.includes(slotIdx);

        if (isInstalled) {
            const unitGroup = new THREE.Group();
            unitGroup.position.set(FW.x, FW.h / 2, cz);
            const fwUnitIndex = FW.installed.indexOf(slotIdx) + 1;
            unitGroup.userData = { type: 'Fanwall', name: `FanWall-${String(fwUnitIndex).padStart(2, '0')}` };

            // LOD：近景完整建模 / 18 m 外切換為貼圖箱體
            const unitLOD = new THREE.LOD();
            const highDetailGroup = new THREE.Group();
            const lowDetailGroup = new THREE.Group();
            unitLOD.addLevel(highDetailGroup, 0);
            unitLOD.addLevel(lowDetailGroup, 18);

            // 爆炸拆解：沿氣流軸 (X) 分層展開，+X 背側緊鄰牆面故大部分往 -X (室內) 展開。
            //   頂板 ↑、兩側板 ±Z、濾網 +X 少量、盤管+集管不動 (與冰水立管保持相連)、
            //   風機 cell 框 → 葉輪/馬達 → 護網 依序往 -X 拉開，形成 AHU 分解圖
            const makeShell = (dx, dy, dz) => {
                const g = new THREE.Group();
                g.userData = { isShell: true, origPos: new THREE.Vector3(0, 0, 0), explodeDir: new THREE.Vector3(dx, dy, dz) };
                this.explodeShells.push(g);
                highDetailGroup.add(g);
                return g;
            };
            const topShell = makeShell(0, 0.9, 0);
            const sidePosShell = makeShell(0, 0, 0.6);
            const sideNegShell = makeShell(0, 0, -0.6);
            const filterShell = makeShell(0.35, 0, 0);
            const coilGroup = highDetailGroup;
            const cellShell = makeShell(-0.5, 0, 0);
            const rotorShell = makeShell(-0.95, 0, 0);
            const guardShell = makeShell(-1.35, 0, 0);

            // ==========================================
            // A. 低細節 (Low LOD)：貼圖箱體 + 保溫立管
            // ==========================================
            lowDetailGroup.add(new THREE.Mesh(new THREE.BoxGeometry(FW.w, FW.h, FW.d), lowBodyMats));
            [hdrSupplyX, hdrReturnX].forEach(px => {
                const riser = new THREE.Mesh(insulGeo, this.materials.pipeInsulation);
                riser.position.set(px, (FW.h / 2 + ceilLocalY) / 2, hdrZ);
                riser.scale.y = ceilLocalY - FW.h / 2;
                lowDetailGroup.add(riser);
            });

            // ==========================================
            // B. 高細節 (High LOD)
            // ==========================================
            const frameMat = this.materials.fanwallCasing;
            const panelMat = this.materials.fanwallPanel;

            // B1. 機殼：頂板、兩側板、底座、出風面/回風面外框
            const topSkid = new THREE.Mesh(new THREE.BoxGeometry(FW.w, 0.03, FW.d), panelMat);
            topSkid.position.y = FW.h / 2 - 0.015;
            topShell.add(topSkid);

            const endCapL = new THREE.Mesh(new THREE.BoxGeometry(FW.w, FW.h - 0.03, 0.02), panelMat);
            endCapL.position.set(0, -0.015, FW.d / 2 - 0.01);
            sidePosShell.add(endCapL);
            const endCapR = endCapL.clone();
            endCapR.position.z = -FW.d / 2 + 0.01;
            sideNegShell.add(endCapR);

            const kickRail = new THREE.Mesh(new THREE.BoxGeometry(FW.w, 0.08, FW.d - 0.04), frameMat);
            kickRail.position.y = -FW.h / 2 + 0.04;
            highDetailGroup.add(kickRail);

            const faceFrameMatrices = [];
            [xFace - 0.005, FW.w / 2 - 0.015].forEach(fx => {
                pushLocalMatrix(faceFrameMatrices, fx, FW.h / 2 - 0.02, 0, 0.03, 0.04, FW.d);                 // 上橫框
                pushLocalMatrix(faceFrameMatrices, fx, -FW.h / 2 + 0.05, 0, 0.03, 0.10, FW.d);                // 下踢腳板
                pushLocalMatrix(faceFrameMatrices, fx, 0, FW.d / 2 - 0.015, 0.03, FW.h, 0.03);                // 左立框
                pushLocalMatrix(faceFrameMatrices, fx, 0, -FW.d / 2 + 0.015, 0.03, FW.h, 0.03);               // 右立框
            });
            addLocalInstancedMesh(highDetailGroup, box1, frameMat, faceFrameMatrices);

            // B2. 四角吊裝耳 + 底座螺栓
            const eyeMatrices = [];
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
                this.pushInstMatrix(eyeMatrices, sx * (FW.w / 2 - 0.06), FW.h / 2 + 0.02, sz * (FW.d / 2 - 0.08));
            });
            const eyeMesh = new THREE.InstancedMesh(eyeGeo, this.materials.fanwallTrim, eyeMatrices.length);
            const eyeRotFix = new THREE.Matrix4().makeRotationX(Math.PI / 2);
            eyeMatrices.forEach((m, i) => eyeMesh.setMatrixAt(i, m.clone().multiply(eyeRotFix)));
            eyeMesh.instanceMatrix.needsUpdate = true;
            topShell.add(eyeMesh);

            const boltMatrices = [];
            for (let k = 0; k < 6; k++) {
                const bz = -FW.d / 2 + 0.08 + k * (FW.d - 0.16) / 5;
                pushLocalMatrix(boltMatrices, -FW.w / 2 + 0.06, -FW.h / 2 + 0.081, bz);
                pushLocalMatrix(boltMatrices, FW.w / 2 - 0.06, -FW.h / 2 + 0.081, bz);
            }
            addLocalInstancedMesh(highDetailGroup, washerGeo, this.materials.boltMat, boltMatrices, false);

            // ==========================================
            // B3. 風機陣列模組 (-X)：4×4 cell
            // ==========================================
            const partitionMatrices = [];
            const partLen = xBulk - xFace;
            const partCx = (xBulk + xFace) / 2;
            for (let i = 0; i <= NC; i++) {
                pushLocalMatrix(partitionMatrices, partCx, (arrY0 + arrY1) / 2, arrZ0 + cellW * i, partLen, arrY1 - arrY0, 0.005);
            }
            for (let j = 0; j <= NR; j++) {
                pushLocalMatrix(partitionMatrices, partCx, arrY0 + cellH * j, (arrZ0 + arrZ1) / 2, partLen, 0.005, arrZ1 - arrZ0);
            }

            const bulkheadMatrices = [];
            const venturiMatrices = [];
            const motorBodyMatrices = [];
            const motorRearMatrices = [];
            const motorFinMatrices = [];
            const terminalBoxMatrices = [];
            const cableGlandMatrices = [];
            const spiderArmMatrices = [];
            const ledIndicatorMatrices = [];
            const guardRingMatrices = guardRingGeos.map(() => []);
            const guardSpokeMatrices = [];
            const guardHubMatrices = [];

            cellYs.forEach(fy => {
                cellZs.forEach(fz => {
                    // 葉輪 (動態，加入全域轉子陣列由 animate() 自旋)
                    const rotor = buildIndustrialRotor();
                    rotor.position.set(xRotor, fy, fz);
                    rotorShell.add(rotor);
                    this.fanRotors.push(rotor);

                    pushLocalMatrix(bulkheadMatrices, xBulk, fy, fz);
                    pushLocalMatrix(venturiMatrices, xBulk, fy, fz);

                    // EC 馬達 (葉輪背側)
                    pushLocalMatrix(motorBodyMatrices, xMotor, fy, fz);
                    pushLocalMatrix(motorRearMatrices, xMotor - 0.045, fy, fz);
                    for (let f = 0; f < 12; f++) {
                        const a = (f / 12) * Math.PI * 2;
                        pushLocalMatrix(motorFinMatrices, xMotor, fy + Math.cos(a) * (motorR + 0.006), fz + Math.sin(a) * (motorR + 0.006), 1, 1, 1, a, 0, 0);
                    }
                    pushLocalMatrix(terminalBoxMatrices, xMotor, fy + motorR + 0.02, fz);
                    pushLocalMatrix(cableGlandMatrices, xMotor - 0.012, fy + motorR + 0.041, fz);
                    pushLocalMatrix(ledIndicatorMatrices, xMotor - 0.051, fy + motorR * 0.55, fz + motorR * 0.55);

                    // 四臂支架：馬達背蓋 → cell 四角
                    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sy, sz]) => {
                        const dy = sy * (cellH / 2 - 0.01), dz = sz * (cellW / 2 - 0.01);
                        const L = Math.hypot(dy, dz);
                        pushLocalMatrix(spiderArmMatrices, xArm, fy + dy / 2, fz + dz / 2, 1, 1, L, Math.atan2(-dy, dz), 0, 0);
                    });

                    // 同心護網 (出風面)
                    guardRingMatrices.forEach(arr => pushLocalMatrix(arr, xGuard, fy, fz));
                    const spokeR0 = guardR * 0.18, spokeL = guardR - spokeR0;
                    for (let s = 0; s < 8; s++) {
                        const a = (s / 8) * Math.PI * 2 + Math.PI / 8;
                        const rm = spokeR0 + spokeL / 2;
                        pushLocalMatrix(guardSpokeMatrices, xGuard, fy + Math.cos(a) * rm, fz + Math.sin(a) * rm, 1, spokeL, 1, a, 0, 0);
                    }
                    pushLocalMatrix(guardHubMatrices, xGuard, fy, fz);
                });
            });

            addLocalInstancedMesh(cellShell, box1, this.materials.fanwallTrim, partitionMatrices);
            addLocalInstancedMesh(cellShell, bulkheadGeo, this.materials.fanwallTrimDS, bulkheadMatrices);
            addLocalInstancedMesh(cellShell, venturiGeo, this.materials.fanwallTrimDS, venturiMatrices);
            addLocalInstancedMesh(rotorShell, motorBodyGeo, this.materials.fanwallMotor, motorBodyMatrices);
            addLocalInstancedMesh(rotorShell, motorRearCoverGeo, this.materials.fanwallMotor, motorRearMatrices);
            addLocalInstancedMesh(rotorShell, motorFinGeo, this.materials.fanwallMotor, motorFinMatrices, false);
            addLocalInstancedMesh(rotorShell, terminalBoxGeo, this.materials.fanwallMotor, terminalBoxMatrices);
            addLocalInstancedMesh(rotorShell, cableGlandGeo, this.materials.brassMat, cableGlandMatrices, false);
            addLocalInstancedMesh(rotorShell, ledIndicatorGeo, this.materials.fanwallLed, ledIndicatorMatrices, false);
            addLocalInstancedMesh(rotorShell, spiderArmGeo, this.materials.fanwallTrim, spiderArmMatrices);
            guardRingGeos.forEach((geo, k) => addLocalInstancedMesh(guardShell, geo, this.materials.fanwallGrille, guardRingMatrices[k], false));
            addLocalInstancedMesh(guardShell, guardSpokeGeo, this.materials.fanwallGrille, guardSpokeMatrices, false);
            addLocalInstancedMesh(guardShell, guardHubGeo, this.materials.fanwallGrille, guardHubMatrices, false);

            // ==========================================
            // B4. 濾網 + 盤管模組 (+X)
            // ==========================================
            // 濾網框格 (與風機 cell 對位的 4×4 濾網，鍍鋅框架)
            const filterFrameMatrices = [];
            for (let i = 0; i <= NC; i++) {
                pushLocalMatrix(filterFrameMatrices, filterX, (arrY0 + arrY1) / 2, arrZ0 + cellW * i, filterDepth + 0.01, arrY1 - arrY0, 0.02);
            }
            for (let j = 0; j <= NR; j++) {
                pushLocalMatrix(filterFrameMatrices, filterX, arrY0 + cellH * j, (arrZ0 + arrZ1) / 2, filterDepth + 0.01, 0.02, arrZ1 - arrZ0);
            }
            addLocalInstancedMesh(filterShell, box1, this.materials.fanwallTrim, filterFrameMatrices);

            const pleatGeo = buildPleatedFilterGeo(cellW - 0.024, cellH - 0.024, filterDepth);
            const pleatMatrices = [];
            cellYs.forEach(fy => cellZs.forEach(fz => pushLocalMatrix(pleatMatrices, filterX, fy, fz)));
            addLocalInstancedMesh(filterShell, pleatGeo, this.materials.filterFiberMat, pleatMatrices);

            // 盤管鰭片本體 (整片式，法線貼圖鰭片)
            const coilFin = new THREE.Mesh(box1, this.materials.coilFinMat);
            coilFin.position.set((coilX0 + coilX1) / 2, (coilY0 + coilY1) / 2, (coilZ0 + coilZ1) / 2);
            coilFin.scale.set(coilX1 - coilX0, coilY1 - coilY0, coilZ1 - coilZ0);
            coilFin.castShadow = true;
            coilFin.receiveShadow = true;
            coilGroup.add(coilFin);

            // 盤管外框：兩端管板 + 上下槽鋼
            const coilCasingMatrices = [];
            const coilCx = (coilX0 + coilX1) / 2, coilDx = coilX1 - coilX0 + 0.02;
            [coilZ0 - 0.006, coilZ1 + 0.006].forEach(tz => {
                pushLocalMatrix(coilCasingMatrices, coilCx, (coilY0 + coilY1) / 2, tz, coilDx, coilY1 - coilY0 + 0.06, 0.012);
            });
            [coilY0 - 0.015, coilY1 + 0.015].forEach(ty => {
                pushLocalMatrix(coilCasingMatrices, coilCx, ty, (coilZ0 + coilZ1) / 2, coilDx, 0.03, coilZ1 - coilZ0 + 0.024);
            });
            addLocalInstancedMesh(coilGroup, box1, this.materials.fanwallTrim, coilCasingMatrices);

            // -Z 端銅 U 型回彎 (4 排管、相鄰排交錯半節距)
            const coilUBendMatrices = [];
            const tubeXs = [0.215, 0.245, 0.275, 0.305];
            tubeXs.forEach((tx, d) => {
                const off = (d % 2) * tubePitch / 2;
                for (let y = coilY0 + tubePitch / 2 + off + tubePitch / 2; y + tubePitch / 2 < coilY1; y += tubePitch * 2) {
                    pushLocalMatrix(coilUBendMatrices, tx, y, coilZ0 - 0.012);
                }
            });
            addLocalInstancedMesh(coilGroup, uBendGeo, this.materials.fanwallCopper, coilUBendMatrices);

            // +Z 端供/回水集管 (逆流：供水接出風側管排、回水接進風側管排) + 分路支管
            const headerMatrices = [];
            const headerStubMatrices = [];
            const hdrY0 = coilY0 + 0.03, hdrY1 = FW.h / 2;
            const stubLen = hdrZ - hdrR - coilZ1;
            [hdrSupplyX, hdrReturnX].forEach(hx => {
                pushLocalMatrix(headerMatrices, hx, (hdrY0 + hdrY1) / 2, hdrZ, 1, hdrY1 - hdrY0, 1);
                for (let y = coilY0 + tubePitch; y < coilY1 - tubePitch / 2; y += tubePitch * 2) {
                    pushLocalMatrix(headerStubMatrices, hx, y, coilZ1 + stubLen / 2, 1, 1, stubLen);
                }
            });
            addLocalInstancedMesh(coilGroup, pipeGeoVert, this.materials.fanwallCopper, headerMatrices);
            addLocalInstancedMesh(coilGroup, headerStubGeo, this.materials.fanwallCopper, headerStubMatrices);

            // 不鏽鋼滴水盤 + 排水管
            const drainPan = new THREE.Mesh(new THREE.BoxGeometry(coilX1 - coilX0 + 0.08, 0.03, coilZ1 - coilZ0 + 0.10), this.materials.pipeStainless);
            drainPan.position.set(coilCx, coilY0 - 0.045, (coilZ0 + coilZ1) / 2 + 0.03);
            coilGroup.add(drainPan);
            const drainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 10), this.materials.pipeStainless);
            drainPipe.position.set(coilCx, coilY0 - 0.09, coilZ1 + 0.05);
            coilGroup.add(drainPipe);

            // ==========================================
            // B5. 冰水立管 (靜態)：機頂閥組 + 保溫立管至天花板
            // ==========================================
            const bareTop = FW.h / 2 + 0.62;   // 閥組區頂 (以上為保溫)
            const riserBareMatrices = [];
            const insulMatrices = [];
            const flangeMatrices = [];
            const ballValveMatrices = [];
            const valveLeverMatrices = [];
            const picvMatrices = [];
            const actuatorMatrices = [];
            const strainerMatrices = [];
            const transmitterMatrices = [];

            [hdrSupplyX, hdrReturnX].forEach((hx, k) => {
                pushLocalMatrix(riserBareMatrices, hx, (FW.h / 2 + bareTop) / 2, hdrZ, 1, bareTop - FW.h / 2, 1);
                pushLocalMatrix(insulMatrices, hx, (bareTop + ceilLocalY) / 2, hdrZ, 1, ceilLocalY - bareTop, 1);
                pushLocalMatrix(insulMatrices, hx, ceilLocalY - 0.01, hdrZ, 1.6, 0.02, 1.6);   // 天花板固定座

                // 隔離球閥 + 紅色手柄
                const yBV = FW.h / 2 + 0.12;
                pushLocalMatrix(ballValveMatrices, hx, yBV, hdrZ);
                pushLocalMatrix(flangeMatrices, hx, yBV - 0.042, hdrZ);
                pushLocalMatrix(flangeMatrices, hx, yBV + 0.042, hdrZ);
                pushLocalMatrix(valveLeverMatrices, hx, yBV + 0.045, hdrZ - 0.06, 0.02, 0.012, 0.12);

                if (k === 0) {
                    // 供水：Y 型過濾器
                    pushLocalMatrix(strainerMatrices, hx, FW.h / 2 + 0.34, hdrZ - 0.03, 1, 1, 1, Math.PI / 4, 0, 0);
                } else {
                    // 回水：PICV 動態平衡電動閥 + Belimo 執行器
                    pushLocalMatrix(picvMatrices, hx, FW.h / 2 + 0.34, hdrZ);
                    pushLocalMatrix(actuatorMatrices, hx, FW.h / 2 + 0.34, hdrZ - 0.065);
                }
                pushLocalMatrix(flangeMatrices, hx, FW.h / 2 + 0.27, hdrZ);
                pushLocalMatrix(flangeMatrices, hx, FW.h / 2 + 0.41, hdrZ);
                // 供/回水溫度感測器
                pushLocalMatrix(transmitterMatrices, hx, FW.h / 2 + 0.52, hdrZ - 0.04);
            });

            addLocalInstancedMesh(highDetailGroup, pipeGeoVert, this.materials.pipeStainless, riserBareMatrices);
            addLocalInstancedMesh(highDetailGroup, insulGeo, this.materials.pipeInsulation, insulMatrices);
            addLocalInstancedMesh(highDetailGroup, flangeGeo, this.materials.pipeStainless, flangeMatrices);
            addLocalInstancedMesh(highDetailGroup, ballValveGeo, this.materials.brassMat, ballValveMatrices);
            addLocalInstancedMesh(highDetailGroup, box1, this.materials.valveLever, valveLeverMatrices);
            addLocalInstancedMesh(highDetailGroup, strainerGeo, this.materials.pipeStainless, strainerMatrices);
            addLocalInstancedMesh(highDetailGroup, PICVBodyGeo, this.materials.fanwallMotor, picvMatrices);
            addLocalInstancedMesh(highDetailGroup, valveActuatorGeo, this.materials.belimoOrange, actuatorMatrices);
            addLocalInstancedMesh(highDetailGroup, transmitterBoxGeo, this.materials.fanwallCasing, transmitterMatrices);

            // B6. 側面液晶控制螢幕 (Bezel & Glass)
            const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.31, 0.01), this.materials.fanwallTrim);
            screenBezel.position.set(-0.08, 0.35, FW.d / 2 + 0.005);
            sidePosShell.add(screenBezel);

            const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.28), this.materials.fanwallScreen);
            screen.position.set(-0.08, 0.35, FW.d / 2 + 0.011);
            sidePosShell.add(screen);

            // 側板差壓計 (濾網壓損監測)，隨 +Z 側板移動
            const dpMatrices = [];
            pushLocalMatrix(dpMatrices, FW.w / 2 - 0.12, 0.35, FW.d / 2 + 0.013);
            addLocalInstancedMesh(sidePosShell, transmitterBoxGeo, this.materials.fanwallCasing, dpMatrices);

            // 頂部電源/控制線垂直導管
            const ductH = this.VR_LAYOUT.room.ceilingY - FW.h;
            const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 12), this.materials.fanwallTrim);
            flange.position.set(-0.20, FW.h / 2 + 0.008, 0);
            highDetailGroup.add(flange);

            const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, ductH, 12), this.materials.fanwallTrim);
            pipe.position.set(-0.20, FW.h / 2 + ductH / 2, 0);
            highDetailGroup.add(pipe);

            // 互動判定框 (HitBox) —— 讓風牆單元可被滑鼠 hover/click 選取，跳出右側設備資訊面板
            const hitBox = new THREE.Mesh(new THREE.BoxGeometry(FW.w, FW.h, FW.d), new THREE.MeshBasicMaterial({ visible: false }));
            hitBox.userData = unitGroup.userData;
            unitGroup.add(hitBox);
            this.interactables.push(hitBox);

            unitGroup.add(unitLOD);
            fwGroup.add(unitGroup);
        } else {
            // 預留擴充位文字牌 (N+1 Reserved Plate)
            const label = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.22), this.materials.fanwallReserved);
            label.rotation.x = -Math.PI / 2;
            label.position.set(FW.x, 0.011, cz);
            reservedGroup.add(label);
        }
    });
    fwGroup.add(reservedGroup);
};
