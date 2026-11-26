// ── 快速配置產生器 (Layout Engine / Template Library) ──────────────────
// 依「範本類型 + Rows/Columns/Spacing/Rotation/Offset/Clearance」等參數，
// 一次算出一整組物件的世界座標並插入畫布。純運算的產生函式（generate）
// 不碰 DOM；Modal UI 與套用到畫布的部分放在同一檔案，比照 sim.js 的慣例。
//
// 產生出來的物件會共用同一個 groupId（沿用既有的群組機制），使用者可以
// 立刻把整組範本當一個單位拖曳/旋轉/刪除，事後也能 App.ungroupSelected()
// 拆開個別調整。

const Templates = (() => {

  // ── 各範本類型的預設參數 ──────────────────────────
  const GENERATORS = {
    rackRow:      { label: 'Rack Row 整排機架',       defaults: { rows: 1, columns: 8, spacingX: 0,   spacingY: 1200, clearance: 1200 } },
    aiPod:        { label: 'AI POD',                   defaults: { rows: 1, columns: 6, spacingX: 0,   spacingY: 2000, clearance: 1200 } },
    cduZone:      { label: 'CDU Zone 液冷分配區',      defaults: { rows: 1, columns: 4, spacingX: 300, spacingY: 300,  clearance: 1200 } },
    upsRoom:      { label: 'UPS Room',                 defaults: { rows: 2, columns: 3, spacingX: 400, spacingY: 800,  clearance: 1200 } },
    batteryRoom:  { label: 'Battery Room 電池室',      defaults: { rows: 2, columns: 6, spacingX: 100, spacingY: 600,  clearance: 1200 } },
    pipeCorridor: { label: 'Pipe Corridor 管路走廊',   defaults: { rows: 1, columns: 6, spacingX: 0,   spacingY: 600,  clearance: 1200 } },
    aisle:        { label: 'Hot/Cold Aisle 通道隔間',  defaults: { rows: 1, columns: 8, spacingX: 620, spacingY: 0,    clearance: 1200 } },
    fanwallRow:   { label: 'Fanwall Row 沿牆整排',     defaults: { rows: 1, columns: 4, spacingX: 200, spacingY: 300,  clearance: 1200 } },
    nvl72Pod:     { label: 'NVL72 POD 液冷雙排',       defaults: { rows: 1, columns: 6, spacingX: 0,   spacingY: 2000, clearance: 1800 } },
    electricalRoom: { label: '電力室 Room（房間+UPS+電池+變壓器）', defaults: { rows: 1, columns: 4, spacingX: 400, spacingY: 1800, clearance: 1200 } },
    whitespaceHall: { label: '白區 Hall（房間+NVL72 POD）',        defaults: { rows: 1, columns: 6, spacingX: 0,   spacingY: 2000, clearance: 1200 } },
    // ── V1.3 新增 ──
    hacLiquidPod: { label: '液冷 POD（熱通道封閉＋CDU＋TCS 主管）', defaults: { rows: 1, columns: 8, spacingX: 0, spacingY: 2400, clearance: 1200 },
      hint: '列數＝POD 數；行數＝每排機櫃數；縱向間距＝POD 之間的冷通道寬；通道淨距＝熱通道寬。機櫃用 GB200 NVL72 preset，背面（液冷接頭）朝熱通道。CDU 台數＝液冷負載 ÷ 單台 CDU 額定容量（物件預設值）向上取整＋1（N+1），輪流放在兩端排尾。熱通道上方畫 TCS 供回水主管（離地 2.5 m、Ø150，可在屬性修改）。' },
    containerLiquid: { label: '液冷貨櫃模組（40 呎）', defaults: { rows: 1, columns: 8, spacingX: 0, spacingY: 3000, clearance: 1200 },
      hint: '列數＝貨櫃數；行數＝每櫃機櫃數（放不下會自動減少）；縱向間距＝貨櫃之間距離。機櫃單排靠一側牆、正面朝維修走道；CDU 放櫃尾，台數同樣依液冷負載＋1。櫃內 TCS 主管離地 2.15 m、Ø80（示意，可修改）。' },
    cacAirHall: { label: '空冷白區（冷通道封閉＋沿牆 CRAH）', defaults: { rows: 2, columns: 10, spacingX: 0, spacingY: 1200, clearance: 1200 },
      hint: '列數＝POD 數；行數＝每排機櫃數；通道淨距＝冷通道寬；縱向間距＝POD 之間的熱通道寬。機櫃用通用氣冷 preset，正面朝冷通道。CRAH 台數＝空冷負載 ÷ 單台 CRAH 容量（物件預設值）向上取整＋1，沿左側牆排列、出風朝機櫃區；外圍自動加房間。' },
    fanwallHall: { label: 'Fanwall 白區（熱通道封閉＋沿牆 Fanwall）', defaults: { rows: 2, columns: 10, spacingX: 0, spacingY: 1200, clearance: 1200 },
      hint: '列數＝POD 數；行數＝每排機櫃數；通道淨距＝熱通道寬；縱向間距＝POD 之間的冷通道寬。機櫃用高密度氣冷 preset，背面朝熱通道。Fanwall 台數＝空冷負載 ÷ 單台容量（物件預設值）向上取整＋1，沿左側牆排列；外圍自動加房間。' },
    chillerPlant: { label: '一次側冰水機房（冰機＋泵＋水塔＋板換）', defaults: { rows: 1, columns: 3, spacingX: 1500, spacingY: 0, clearance: 1200 },
      hint: '行數＝冰機台數 N；橫向間距＝冰機間距。冰水泵、冷卻水泵各一組（N＋1 台，含一台備用）；冷卻水塔 N 台放室外；另配板換（自然冷卻）與緩衝槽。總管離地 3.0／3.3 m，管徑為示意值，請依水力計算修改。' },
    drycoolerYard: { label: '屋頂乾冷器區', defaults: { rows: 2, columns: 4, spacingX: 1500, spacingY: 3000, clearance: 1200 },
      hint: '列數 × 行數＝乾冷器陣列；橫向／縱向間距＝設備間距。左側供回水總管，每排一組支管（離地 0.6 m，管徑為示意值）。' },
  };

  // ── R2-4 房間快速範本共用：算出一組 local 座標 specs 的外接框，供房間
  // 尺寸自動包住裡面的設備用（含淨空邊界另外加）───────
  function _localBBox(specs) {
    let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
    specs.forEach(s => {
      const def = getObjDef(s.type);
      const w = s.overrides?.w ?? def.defaultW, d = s.overrides?.d ?? def.defaultD;
      x1 = Math.min(x1, s.localX - w / 2); x2 = Math.max(x2, s.localX + w / 2);
      y1 = Math.min(y1, s.localY - d / 2); y2 = Math.max(y2, s.localY + d / 2);
    });
    return { x1, x2, y1, y2 };
  }

  // ── 幾何輔助 ──────────────────────────────────────
  function _rotatePoint(x, y, deg) {
    const rad = deg * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  }

  // 標籤流水號：延續場景中同型物件目前最大編號（共用邏輯見 objects.js 的 nextLabelCounter）
  const _makeCounter = nextLabelCounter;

  // ── 通用網格產生器：rows x columns 個同類型物件 ────
  function _genGrid(type, params, extraOverrides) {
    const def = getObjDef(type);
    const rows = Math.max(1, params.rows || 1);
    const cols = Math.max(1, params.columns || 1);
    const spacingX = Math.max(0, params.spacingX ?? 300);
    const spacingY = Math.max(0, params.spacingY ?? 300);
    const w = def.defaultW, d = def.defaultD;
    const totalW = cols * w + (cols - 1) * spacingX;
    const totalD = rows * d + (rows - 1) * spacingY;
    const startX = -totalW / 2 + w / 2;
    const startY = -totalD / 2 + d / 2;
    const counter = _makeCounter(type);
    const specs = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        specs.push({
          type, localRot: 0,
          localX: startX + c * (w + spacingX),
          localY: startY + r * (d + spacingY),
          overrides: { ...extraOverrides, label: counter.next() },
        });
      }
    }
    return specs;
  }

  // ── Hot/Cold Aisle：單一通道隔間，寬度依 columns x spacingX 估算 ──
  function _genAisle(params) {
    const cols = Math.max(1, params.columns || 4);
    const spacingX = Math.max(50, params.spacingX || 620);
    const clearance = Math.max(200, params.clearance || 1200);
    const width = cols * spacingX;
    const counter = _makeCounter('hot_contain');
    return [{
      type: 'hot_contain', localX: 0, localY: 0, localRot: 0,
      overrides: { w: width, d: clearance, c_type: params.cType || 'cold', label: counter.next() },
    }];
  }

  // ── AI POD：兩排面對面機架 + 中間冷通道 + 兩端 CDU，rows 可重複多個 POD ──
  function _genAiPod(params) {
    const rackDef = getObjDef('rack');
    const cols = Math.max(1, params.columns || 6);
    const podCount = Math.max(1, params.rows || 1);
    const spacingX = Math.max(0, params.spacingX ?? 0);
    const spacingY = Math.max(0, params.spacingY ?? 2000); // POD 與 POD 之間的間距
    const aisleW = Math.max(600, params.clearance || 1200);
    const rackW = rackDef.defaultW, rackD = rackDef.defaultD;
    const totalRowW = cols * rackW + (cols - 1) * spacingX;
    const podPitchY = rackD * 2 + aisleW + spacingY;

    const rackCounter = _makeCounter('rack');
    const cduCounter = _makeCounter('cdu');
    const hcCounter = _makeCounter('hot_contain');
    const specs = [];

    for (let p = 0; p < podCount; p++) {
      const podCenterY = (p - (podCount - 1) / 2) * podPitchY;
      const topY = podCenterY - (aisleW / 2 + rackD / 2);
      const botY = podCenterY + (aisleW / 2 + rackD / 2);
      const startX = -totalRowW / 2 + rackW / 2;

      for (let c = 0; c < cols; c++) {
        const x = startX + c * (rackW + spacingX);
        // 上排面朝下（rot=180）、下排面朝上（rot=0），兩排都朝中間的冷通道送風
        specs.push({ type: 'rack', localX: x, localY: topY, localRot: 180, overrides: { label: rackCounter.next(), cooling: 'liquid' } });
        specs.push({ type: 'rack', localX: x, localY: botY, localRot: 0,   overrides: { label: rackCounter.next(), cooling: 'liquid' } });
      }

      specs.push({
        type: 'hot_contain', localX: 0, localY: podCenterY, localRot: 0,
        overrides: { w: totalRowW, d: aisleW, c_type: 'cold', label: hcCounter.next() },
      });

      specs.push({ type: 'cdu', localX: -totalRowW / 2 - 600, localY: podCenterY, localRot: 0, overrides: { label: cduCounter.next() } });
      specs.push({ type: 'cdu', localX:  totalRowW / 2 + 600, localY: podCenterY, localRot: 0, overrides: { label: cduCounter.next() } });
    }
    return specs;
  }

  // ── NVL72 POD：雙排 GB200 NVL72 液冷機架 + 中間冷通道 + 兩端 CDU。
  // 跟 _genAiPod 幾何邏輯相同，差別是機架尺寸/功率/冷卻方式直接引用
  // presets.js 的 gb200_nvl72 規格，並在 preset 欄位標記，讓屬性面板
  // 正確顯示「GB200 NVL72」而不是「自訂」。
  function _genNvl72Pod(params) {
    const specs = [];
    const rackD = 1200;
    // 熱通道寬度：原本寫死 1200，快速配置對話框裡的「間距」欄位改了完全沒作用
    // （其他 POD 範本如 _genAiPod 都有讀 params.clearance），這裡補上同樣的邏輯。
    const aisleW = Math.max(600, params.clearance || 1200);
    const podCenterY = 0;
    const topY = podCenterY - (aisleW / 2 + rackD / 2);
    const botY = podCenterY + (aisleW / 2 + rackD / 2);

    // ── 1. Left Pod: Compute HAC ──
    const leftPodCenterX = -3200;
    const computeRowW = 8 * 600;
    const computeStartX = leftPodCenterX - computeRowW / 2 + 300;

    for (let c = 0; c < 8; c++) {
      const x = computeStartX + c * 600;
      const isGhost = (c === 7);
      const labelText = isGhost ? 'Ghost Crossover' : `GPU Rack ${c + 1}`;
      const rackColor = isGhost ? '#4b5563' : '#166534';
      const kw = isGhost ? 0 : 132;
      const cooling = 'liquid';

      // Top row
      specs.push({
        type: 'rack',
        localX: x,
        localY: topY,
        localRot: 0,   // 熱通道在下方：上排背面朝下（V1.3 修正，原本正面朝熱通道）
        overrides: {
          preset: 'gb200_nvl72',
          label: labelText,
          color: rackColor,
          kw: kw,
          cooling: cooling,
          w: 600,
          d: 1200
        }
      });

      // Bottom row
      const botLabelText = isGhost ? 'Ghost Crossover' : `GPU Rack ${c + 8}`;
      specs.push({
        type: 'rack',
        localX: x,
        localY: botY,
        localRot: 180, // 下排背面朝上，供回水 QDC 都在熱通道側
        overrides: {
          preset: 'gb200_nvl72',
          label: botLabelText,
          color: rackColor,
          kw: kw,
          cooling: cooling,
          w: 600,
          d: 1200
        }
      });
    }

    // Compute HAC Containment
    specs.push({
      type: 'hot_contain',
      localX: leftPodCenterX,
      localY: podCenterY,
      localRot: 0,
      overrides: {
        w: computeRowW,
        d: aisleW,
        c_type: 'hot',
        label: 'Compute HAC'
      }
    });

    // ── 2. Cable Tray ──
    specs.push({
      type: 'busduct',
      localX: 0,
      localY: 0,
      localRot: 90,
      overrides: {
        c_type: 'cable',
        w: 3600,
        d: 400,
        label: 'Cable Tray'
      }
    });

    // ── 3. Right Pod: Support HAC ──
    const rightPodCenterX = 3200;
    const supportRowW = 6150;
    const supportStartX = rightPodCenterX - supportRowW / 2;

    const slots = [
      { isVcm: true, w: 150 },
      { label: 'CIN Rack', w: 600, color: '#166534', cooling: 'liquid', kw: 40 },
      { isVcm: true, w: 150 },
      { label: 'CIN Rack (Spare)', w: 600, color: '#86efac', cooling: 'liquid', kw: 40 },
      { isVcm: true, w: 150 },
      { label: 'CIN Rack (Spare)', w: 600, color: '#86efac', cooling: 'liquid', kw: 40 },
      { isVcm: true, w: 150 },
      { label: 'CIN Rack (Spare)', w: 600, color: '#86efac', cooling: 'liquid', kw: 40 },
      { isVcm: true, w: 150 },
      { topLabel: 'N/S Network', botLabel: 'CIN Rack (Spare)', w: 600, topColor: '#b45309', botColor: '#86efac', cooling: 'liquid', kw: 15, botKw: 40 },
      { isVcm: true, w: 150 },
      { label: 'SMN Network', w: 600, color: '#b45309', cooling: 'air', kw: 15 },
      { isVcm: true, w: 150 },
      { label: 'CME Nodes', w: 600, color: '#b45309', cooling: 'air', kw: 35 },
      { isVcm: true, w: 150 },
      { label: 'CME Nodes (Spare)', w: 600, color: '#fef08a', cooling: 'air', kw: 35 },
      { isVcm: true, w: 150 }
    ];

    let currentX = supportStartX;
    slots.forEach(slot => {
      const halfW = slot.w / 2;
      const x = currentX + halfW;
      currentX += slot.w;

      if (slot.isVcm) {
        specs.push({
          type: 'rack',
          localX: x,
          localY: topY,
          localRot: 0,   // 熱通道在下方：上排背面朝下（V1.3 修正，原本正面朝熱通道）
          overrides: {
            label: 'VCM',
            color: '#1f2937',
            kw: 0,
            cooling: 'air',
            w: slot.w,
            d: 1200
          }
        });
        specs.push({
          type: 'rack',
          localX: x,
          localY: botY,
          localRot: 180, // 下排背面朝上，供回水 QDC 都在熱通道側
          overrides: {
            label: 'VCM',
            color: '#1f2937',
            kw: 0,
            cooling: 'air',
            w: slot.w,
            d: 1200
          }
        });
      } else {
        const topLabel = slot.topLabel || slot.label;
        const topColor = slot.topColor || slot.color;
        const topCooling = slot.cooling;
        specs.push({
          type: 'rack',
          localX: x,
          localY: topY,
          localRot: 0,   // 熱通道在下方：上排背面朝下（V1.3 修正，原本正面朝熱通道）
          overrides: {
            label: topLabel,
            color: topColor,
            kw: slot.kw,
            cooling: topCooling,
            w: slot.w,
            d: 1200
          }
        });

        const botLabel = slot.botLabel || slot.label;
        const botColor = slot.botColor || slot.color;
        const botCooling = slot.botLabel ? 'liquid' : slot.cooling;
        const botKw = slot.botKw || slot.kw;
        specs.push({
          type: 'rack',
          localX: x,
          localY: botY,
          localRot: 180, // 下排背面朝上，供回水 QDC 都在熱通道側
          overrides: {
            label: botLabel,
            color: botColor,
            kw: botKw,
            cooling: botCooling,
            w: slot.w,
            d: 1200
          }
        });
      }
    });

    // Support HAC Containment
    specs.push({
      type: 'hot_contain',
      localX: rightPodCenterX,
      localY: podCenterY,
      localRot: 0,
      overrides: {
        w: supportRowW,
        d: aisleW,
        c_type: 'hot',
        label: 'Support HAC'
      }
    });

    return specs;
  }

  // ══════════════════════════════════════════════════════════════════
  // V1.3 新增範本
  // 共同規則：
  //   - 機櫃正面＝本地 -y。熱通道封閉（HAC）：兩排背面朝通道；冷通道封閉（CAC）：兩排正面朝通道。
  //   - 台數只依「物件預設容量」與 N+1 計算，算法寫在 hint；不寫死任何廠牌規格。
  //   - 管線用 spec.points（本地座標），generate() 會一起旋轉、平移。
  // ══════════════════════════════════════════════════════════════════
  // 工程慣用代號流水號（延續場景中同代號的最大編號），例如 HAC-01、CH-02
  function _pfx(prefix) {
    let n = 0;
    const re = new RegExp('^' + prefix + '-(\\d+)');
    state.objects.forEach(o => { const m = (o.label || '').match(re); if (m) n = Math.max(n, +m[1]); });
    return { next: () => `${prefix}-${String(++n).padStart(2, '0')}` };
  }
  const _defKw = type => getObjDef(type).props.find(p => p.key === 'kw')?.default || 0;
  const _nPlus1 = (loadKw, unitKw) => (unitKw > 0 ? Math.ceil(loadKw / unitKw) : 0) + 1;
  const _pipe = (pts, pipeType, diamMm, elevation, label) =>
    ({ type: 'pipe', localX: 0, localY: 0, localRot: 0, points: pts, overrides: { pipeType, diamMm, elevation, label } });
  const _room = (specs, name, roomType, margin = 1500) => {
    const box = _localBBox(specs.filter(s => s.type !== 'pipe'));
    return {
      type: 'room', localX: (box.x1 + box.x2) / 2, localY: (box.y1 + box.y2) / 2, localRot: 0,
      overrides: { name, roomType, w: (box.x2 - box.x1) + margin * 2, d: (box.y2 - box.y1) + margin * 2 },
    };
  };

  // 雙排機櫃＋通道封閉（hot：背面朝通道；cold：正面朝通道）
  function _rowPair(specs, { cols, rackW, rackD, gapX, aisle, cy, hot, rackOv, counter, hcCounter, hcLabel }) {
    const rowW = cols * rackW + (cols - 1) * gapX;
    const x0 = -rowW / 2 + rackW / 2;
    const topY = cy - aisle / 2 - rackD / 2, botY = cy + aisle / 2 + rackD / 2;
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * (rackW + gapX);
      specs.push({ type: 'rack', localX: x, localY: topY, localRot: hot ? 0 : 180, overrides: { ...rackOv, label: counter.next() } });
      specs.push({ type: 'rack', localX: x, localY: botY, localRot: hot ? 180 : 0, overrides: { ...rackOv, label: counter.next() } });
    }
    specs.push({ type: 'hot_contain', localX: 0, localY: cy, localRot: 0,
      overrides: { w: rowW, d: aisle, c_type: hot ? 'hot' : 'cold', label: hcLabel || hcCounter.next() } });
    return rowW;
  }

  // 1. 液冷 POD（熱通道封閉）
  function _genHacLiquidPod(params) {
    const pods = Math.max(1, params.rows || 1), cols = Math.max(1, params.columns || 8);
    const aisle = Math.max(900, params.clearance || 1200), coldW = Math.max(900, params.spacingY || 2400);
    const gapX = Math.max(0, params.spacingX || 0);
    const preset = getRackPreset('gb200_nvl72');
    const rackW = preset.w, rackD = preset.d;
    const rackOv = { preset: preset.key, kw: preset.kw, cooling: 'liquid', w: rackW, d: rackD };
    const cduKw = _defKw('cdu'), cduDef = getObjDef('cdu');
    const specs = [];
    const rc = _makeCounter('rack'), cc = _makeCounter('cdu'), hc = _pfx('HAC');
    const pitch = rackD * 2 + aisle + coldW;
    for (let p = 0; p < pods; p++) {
      const cy = (p - (pods - 1) / 2) * pitch;
      const rowW = _rowPair(specs, { cols, rackW, rackD, gapX, aisle, cy, hot: true, rackOv, counter: rc, hcCounter: hc });
      const liquidKw = cols * 2 * preset.kw * defaultLiquidPct('liquid') / 100;
      const n = _nPlus1(liquidKw, cduKw);
      // CDU 輪流放兩端排尾（沿通道方向排開）
      let xL = -rowW / 2 - 400, xR = rowW / 2 + 400;
      const cdus = [];
      for (let k = 0; k < n; k++) {
        const left = k % 2 === 0;
        const x = left ? xL - cduDef.defaultW / 2 : xR + cduDef.defaultW / 2;
        if (left) xL -= cduDef.defaultW + 300; else xR += cduDef.defaultW + 300;
        cdus.push(x);
        specs.push({ type: 'cdu', localX: x, localY: cy, localRot: 0, overrides: { label: cc.next() } });
      }
      const xa = Math.min(...cdus), xb = Math.max(...cdus);
      specs.push(_pipe([{ x: xa, y: cy - 150 }, { x: xb, y: cy - 150 }], 'chws', 150, 2500, 'TCS 供水'));
      specs.push(_pipe([{ x: xa, y: cy + 150 }, { x: xb, y: cy + 150 }], 'chwr', 150, 2500, 'TCS 回水'));
    }
    return specs;
  }

  // 2. 液冷貨櫃模組（40 呎）
  function _genContainerLiquid(params) {
    const n = Math.max(1, params.rows || 1), cols = Math.max(1, params.columns || 8);
    const gap = Math.max(1000, params.spacingY || 3000);
    const cDef = getObjDef('container40'), cduDef = getObjDef('cdu');
    const CW = cDef.defaultW, CD = cDef.defaultD;
    const preset = getRackPreset('gb200_nvl72');
    const specs = [];
    const rc = _makeCounter('rack'), cc = _makeCounter('cdu'), kc = _pfx('CTN');
    for (let i = 0; i < n; i++) {
      const cy = (i - (n - 1) / 2) * (CD + gap);
      specs.push({ type: 'container40', localX: 0, localY: cy, localRot: 0, overrides: { label: kc.next() } });
      // 機櫃單排靠 +y 牆（背面朝牆、留 100 mm），正面朝 -y 維修走道
      const rackY = cy + CD / 2 - 100 - preset.d / 2;
      const nCdu = _nPlus1(cols * preset.kw * defaultLiquidPct('liquid') / 100, _defKw('cdu'));
      const usable = CW - 400 - nCdu * (cduDef.defaultW + 200);
      const fit = Math.max(1, Math.min(cols, Math.floor(usable / preset.w)));
      let x = -CW / 2 + 200 + preset.w / 2;
      for (let c = 0; c < fit; c++, x += preset.w) {
        specs.push({ type: 'rack', localX: x, localY: rackY, localRot: 0,
          overrides: { preset: preset.key, kw: preset.kw, cooling: 'liquid', w: preset.w, d: preset.d, label: rc.next() } });
      }
      let cx = CW / 2 - 200 - cduDef.defaultW / 2;
      const cduXs = [];
      for (let k = 0; k < nCdu; k++, cx -= cduDef.defaultW + 200) {
        cduXs.push(cx);
        specs.push({ type: 'cdu', localX: cx, localY: cy + CD / 2 - 100 - cduDef.defaultD / 2, localRot: 0, overrides: { label: cc.next() } });
      }
      const xa = -CW / 2 + 300, xb = Math.max(...cduXs);
      specs.push(_pipe([{ x: xa, y: rackY + 150 }, { x: xb, y: rackY + 150 }], 'chws', 80, 2150, 'TCS 供水'));
      specs.push(_pipe([{ x: xa, y: rackY + 350 }, { x: xb, y: rackY + 350 }], 'chwr', 80, 2150, 'TCS 回水'));
    }
    return specs;
  }

  // 3／4. 空冷白區：CAC＋沿牆 CRAH，或 HAC＋沿牆 Fanwall
  function _genAirHall(params, mode) {
    const pods = Math.max(1, params.rows || 2), cols = Math.max(1, params.columns || 10);
    const aisle = Math.max(900, params.clearance || 1200), other = Math.max(900, params.spacingY || 1200);
    const preset = getRackPreset(mode === 'fanwall' ? 'highdensity_air' : 'general_air');
    const rackOv = { preset: preset.key, kw: preset.kw, cooling: 'air', w: preset.w, d: preset.d };
    const specs = [];
    const rc = _makeCounter('rack'), hc = _pfx(mode === 'fanwall' ? 'HAC' : 'CAC');
    const pitch = preset.d * 2 + aisle + other;
    let rowW = 0;
    for (let p = 0; p < pods; p++) {
      const cy = (p - (pods - 1) / 2) * pitch;
      rowW = _rowPair(specs, { cols, rackW: preset.w, rackD: preset.d, gapX: 0, aisle, cy, hot: mode === 'fanwall', rackOv, counter: rc, hcCounter: hc });
    }
    const airKw = pods * cols * 2 * preset.kw;
    const unit = mode === 'fanwall' ? 'fanwall' : 'crac';
    const def = getObjDef(unit);
    const n = _nPlus1(airKw, _defKw(unit));
    const span = def.defaultW;            // 轉 90° 後沿 y 方向的長度
    const x = -rowW / 2 - 2400 - def.defaultD / 2;
    const uc = _pfx(unit === 'fanwall' ? 'FW' : 'CRAH');
    for (let k = 0; k < n; k++) {
      const y = (k - (n - 1) / 2) * (span + 300);
      specs.push({ type: unit, localX: x, localY: y, localRot: 90, overrides: { label: uc.next() } }); // 正面朝 +x 吹向機櫃區
    }
    specs.unshift(_room(specs, mode === 'fanwall' ? 'Fanwall 白區' : '空冷白區', 'whitespace'));
    return specs;
  }

  // 5. 一次側冰水機房
  function _genChillerPlant(params) {
    const N = Math.max(1, params.columns || 3);
    const gx = Math.max(800, params.spacingX || 1500);
    const ch = { w: 3000, d: 1500 }; // 水冷冰機預設尺寸（objects.js CHILLER_COOLTYPE_DEFAULTS）
    const specs = [];
    const cc = _pfx('CH'), pc = _pfx('P'), tc = _pfx('CT');
    const rowW = N * ch.w + (N - 1) * gx;
    const xs = Array.from({ length: N }, (_, i) => -rowW / 2 + ch.w / 2 + i * (ch.w + gx));
    xs.forEach(x => specs.push({ type: 'chiller', localX: x, localY: 0, localRot: 0, overrides: { coolType: 'watercooled', label: cc.next() } }));
    // 泵組：冰水泵、冷卻水泵各一組，台數 N+1（含一台備用）
    const pumpW = Math.max(2000, (N + 1) * 900);
    specs.push({ type: 'pump_station', localX: -pumpW / 2 - 600, localY: 3600, localRot: 0, overrides: { label: pc.next() + ' 冰水泵', pumps: Math.min(6, N + 1), w: pumpW, d: 1600 } });
    specs.push({ type: 'pump_station', localX: pumpW / 2 + 600, localY: 3600, localRot: 0, overrides: { label: pc.next() + ' 冷卻水泵', pumps: Math.min(6, N + 1), w: pumpW, d: 1600 } });
    // 板換（自然冷卻）＋緩衝槽
    specs.push({ type: 'plate_hex', localX: -rowW / 2 + 500, localY: 6600, localRot: 90, overrides: { label: 'HX-01' } });
    specs.push({ type: 'buffer_tank', localX: rowW / 2 - 1000, localY: 6800, localRot: 0, overrides: { label: 'TK-01' } });
    const room = _room(specs, '空調水機房', 'mechanical', 1500);
    // 冷卻水塔：室外一排（房間外側 -y），台數＝N
    const ctW = getObjDef('cooling_tower').defaultW;
    const ctY = room.localY - room.overrides.d / 2 - 4000 - ctW / 2;
    const ctRow = N * ctW + (N - 1) * 1000;
    for (let i = 0; i < N; i++) specs.push({ type: 'cooling_tower', localX: -ctRow / 2 + ctW / 2 + i * (ctW + 1000), localY: ctY, localRot: 0, overrides: { label: tc.next() } });
    // 總管：冰水（冰機與泵之間）、冷卻水（冰機到水塔）
    const xa = -rowW / 2 - 500, xb = rowW / 2 + 500;
    specs.push(_pipe([{ x: xa, y: 1900 }, { x: xb, y: 1900 }], 'chws', 300, 3000, 'CHWS 總管'));
    specs.push(_pipe([{ x: xa, y: 2400 }, { x: xb, y: 2400 }], 'chwr', 300, 3300, 'CHWR 總管'));
    specs.push(_pipe([{ x: xa, y: -1700 }, { x: xb, y: -1700 }, { x: xb, y: ctY + ctW / 2 + 800 }], 'cdws', 350, 3000, 'CDWS 總管'));
    specs.push(_pipe([{ x: xa, y: -2200 }, { x: xa, y: ctY + ctW / 2 + 800 }], 'cdwr', 350, 3300, 'CDWR 總管'));
    specs.unshift(room);
    return specs;
  }

  // 6. 屋頂乾冷器區
  function _genDrycoolerYard(params) {
    const rows = Math.max(1, params.rows || 2), cols = Math.max(1, params.columns || 4);
    const gx = Math.max(500, params.spacingX || 1500), gy = Math.max(1500, params.spacingY || 3000);
    const def = getObjDef('drycooler');
    const specs = [];
    const dc = _pfx('DC');
    const W = cols * def.defaultW + (cols - 1) * gx, H = rows * def.defaultD + (rows - 1) * gy;
    const xMain = -W / 2 - 1500;
    for (let r = 0; r < rows; r++) {
      const y = -H / 2 + def.defaultD / 2 + r * (def.defaultD + gy);
      for (let c = 0; c < cols; c++) specs.push({ type: 'drycooler', localX: -W / 2 + def.defaultW / 2 + c * (def.defaultW + gx), localY: y, localRot: 0, overrides: { label: dc.next() } });
      // 每排供回水支管（排間走道內，離地 0.6 m）
      const by = y + def.defaultD / 2 + Math.min(gy / 2, 900);
      specs.push(_pipe([{ x: xMain, y: by - 200 }, { x: W / 2, y: by - 200 }], 'cdws', 200, 600, '供水支管'));
      specs.push(_pipe([{ x: xMain - 400, y: by + 200 }, { x: W / 2, y: by + 200 }], 'cdwr', 200, 600, '回水支管'));
    }
    specs.push(_pipe([{ x: xMain, y: -H / 2 - 1500 }, { x: xMain, y: H / 2 + 1500 }], 'cdws', 350, 600, '供水總管'));
    specs.push(_pipe([{ x: xMain - 400, y: -H / 2 - 1500 }, { x: xMain - 400, y: H / 2 + 1500 }], 'cdwr', 350, 600, '回水總管'));
    return specs;
  }

  // ── 電力室範本（R2-4）：房間 + UPS×N（一排）+ Battery×N（一排）+
  // Transformer×1，房間尺寸自動包住所有設備＋四周 1.5m 走道/維修淨空 ──
  function _genElectricalRoom(params) {
    const cols = Math.max(1, params.columns || 4);
    const spacingX = Math.max(0, params.spacingX ?? 400);
    const rowGapY = Math.max(600, params.spacingY ?? 1800);
    const upsDef = getObjDef('ups'), battDef = getObjDef('battery'), txDef = getObjDef('transformer');

    const upsCounter = _makeCounter('ups');
    const battCounter = _makeCounter('battery');
    const txCounter = _makeCounter('transformer');

    const equipSpecs = [];
    const upsTotalW = cols * upsDef.defaultW + (cols - 1) * spacingX;
    const upsStartX = -upsTotalW / 2 + upsDef.defaultW / 2;
    const upsY = 0;
    for (let c = 0; c < cols; c++) {
      equipSpecs.push({ type: 'ups', localX: upsStartX + c * (upsDef.defaultW + spacingX), localY: upsY, localRot: 0, overrides: { label: upsCounter.next() } });
    }
    const battTotalW = cols * battDef.defaultW + (cols - 1) * spacingX;
    const battStartX = -battTotalW / 2 + battDef.defaultW / 2;
    const battY = upsY + upsDef.defaultD / 2 + rowGapY + battDef.defaultD / 2;
    for (let c = 0; c < cols; c++) {
      equipSpecs.push({ type: 'battery', localX: battStartX + c * (battDef.defaultW + spacingX), localY: battY, localRot: 0, overrides: { label: battCounter.next() } });
    }
    const txY = battY + battDef.defaultD / 2 + rowGapY + txDef.defaultD / 2;
    equipSpecs.push({ type: 'transformer', localX: 0, localY: txY, localRot: 0, overrides: { label: txCounter.next() } });

    const margin = 1500;
    const box = _localBBox(equipSpecs);
    const sameTypeCount = state.objects.filter(o => o.type === 'room').length;
    const roomSpec = {
      type: 'room', localX: (box.x1 + box.x2) / 2, localY: (box.y1 + box.y2) / 2, localRot: 0,
      overrides: {
        name: `電力室-${String(sameTypeCount + 1).padStart(2, '0')}`, roomType: 'electrical',
        w: (box.x2 - box.x1) + margin * 2, d: (box.y2 - box.y1) + margin * 2,
      },
    };
    return [roomSpec, ...equipSpecs];
  }

  // ── 白區 Hall 範本（R2-4）：房間 + NVL72 POD × N，房間尺寸自動包住
  // POD 幾何（沿用 _genNvl72Pod）＋四周 2m 走道/維修淨空 ─────────
  function _genWhitespaceHall(params) {
    const podSpecs = _genNvl72Pod(params);
    const margin = 2000;
    const box = _localBBox(podSpecs);
    const sameTypeCount = state.objects.filter(o => o.type === 'room').length;
    const roomSpec = {
      type: 'room', localX: (box.x1 + box.x2) / 2, localY: (box.y1 + box.y2) / 2, localRot: 0,
      overrides: {
        name: `白區-${String(sameTypeCount + 1).padStart(2, '0')}`, roomType: 'whitespace',
        w: (box.x2 - box.x1) + margin * 2, d: (box.y2 - box.y1) + margin * 2,
      },
    };
    return [roomSpec, ...podSpecs];
  }

  // ── 統一入口：算出 specs → 套用整體旋轉/平移 → 建立真正的物件 ──────
  function generate(genKey, params, originX, originY) {
    let specs;
    if (genKey === 'rackRow')          specs = _genGrid('rack', params, { cooling: 'air' });
    else if (genKey === 'cduZone')     specs = _genGrid('cdu', params, {});
    else if (genKey === 'upsRoom')     specs = _genGrid('ups', params, {});
    else if (genKey === 'batteryRoom') specs = _genGrid('battery', params, {});
    else if (genKey === 'pipeCorridor')specs = _genGrid('busduct', params, { c_type: 'pipe' });
    else if (genKey === 'aisle')       specs = _genAisle(params);
    else if (genKey === 'aiPod')       specs = _genAiPod(params);
    else if (genKey === 'fanwallRow')  specs = _genGrid('fanwall', params, {});
    else if (genKey === 'nvl72Pod')    specs = _genNvl72Pod(params);
    else if (genKey === 'electricalRoom') specs = _genElectricalRoom(params);
    else if (genKey === 'whitespaceHall') specs = _genWhitespaceHall(params);
    else if (genKey === 'hacLiquidPod')   specs = _genHacLiquidPod(params);
    else if (genKey === 'containerLiquid') specs = _genContainerLiquid(params);
    else if (genKey === 'cacAirHall')     specs = _genAirHall(params, 'crah');
    else if (genKey === 'fanwallHall')    specs = _genAirHall(params, 'fanwall');
    else if (genKey === 'chillerPlant')   specs = _genChillerPlant(params);
    else if (genKey === 'drycoolerYard')  specs = _genDrycoolerYard(params);
    else return [];

    const rot = ((params.rotation || 0) % 360 + 360) % 360;
    return specs.map(spec => {
      if (spec.points) { // 管線：每個節點一起旋轉、平移
        const points = spec.points.map(p => { const q = _rotatePoint(p.x, p.y, rot); return { x: originX + q.x, y: originY + q.y }; });
        return createObject('pipe', 0, 0, { ...spec.overrides, points });
      }
      const rp = _rotatePoint(spec.localX, spec.localY, rot);
      return createObject(spec.type, originX + rp.x, originY + rp.y, {
        ...spec.overrides,
        rot: ((spec.localRot || 0) + rot) % 360,
      });
    }).filter(Boolean);
  }

  // 給 UI 預覽用的物件數量估算（不需要精確到跟 generate() 完全一致）
  function estimateCount(genKey, rows, cols) {
    const def = GENERATORS[genKey]?.defaults || {};
    try { return generate(genKey, { ...def, rows, columns: cols }, 0, 0).length; } catch { return 0; }
  }


  // ══════════════════════════════════════════════════
  //  Modal UI
  // ══════════════════════════════════════════════════
  function open() {
    const existing = document.getElementById('tpl-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'tpl-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;

    const genOptions = Object.entries(GENERATORS)
      .map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');

    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:520px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">

        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
              <i class="ph-fill ph-magic-wand" style="color:#4fa3cb;font-size:18px;"></i>
            </div>
            <div>
              <div style="font-size:15px;font-weight:800;color:#e6e6e6;">快速配置 Layout Generator</div>
              <div style="font-size:11px;color:#8c8c8c;margin-top:2px;">一鍵生成整排機架 / AI POD / CDU Zone 等常見佈局區塊</div>
            </div>
          </div>
          <button onclick="document.getElementById('tpl-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;font-size:16px;">
            <i class="ph ph-x"></i>
          </button>
        </div>

        <div style="padding:20px 24px;display:flex;flex-direction:column;gap:12px;max-height:65vh;overflow-y:auto;">
          <div class="prop-row"><span class="prop-label">範本類型</span>
            <select id="tpl-type" class="prop-select" onchange="Templates._onTypeChange()">${genOptions}</select>
          </div>

          <div id="tpl-hint" style="display:none;font-size:12px;line-height:1.6;color:var(--fg-muted);padding:6px 8px;border-left:2px solid var(--accent);background:var(--bg-panel);"></div>

          <div id="tpl-ctype-row" class="prop-row" style="display:none;">
            <span class="prop-label">通道類型</span>
            <select id="tpl-ctype" class="prop-select">
              <option value="cold">冷通道 Cold Aisle</option>
              <option value="hot">熱通道 Hot Aisle</option>
            </select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div class="prop-row"><span class="prop-label">列數 Rows</span><input id="tpl-rows" class="prop-input" type="number" min="1" max="20" step="1"></div>
            <div class="prop-row"><span class="prop-label">行數 Columns</span><input id="tpl-cols" class="prop-input" type="number" min="1" max="60" step="1"></div>
            <div class="prop-row"><span class="prop-label">橫向間距 (mm)</span><input id="tpl-spx" class="prop-input" type="number" min="0" step="10"></div>
            <div class="prop-row"><span class="prop-label">縱向間距 (mm)</span><input id="tpl-spy" class="prop-input" type="number" min="0" step="10"></div>
            <div class="prop-row"><span class="prop-label">通道/淨距 Clearance (mm)</span><input id="tpl-clear" class="prop-input" type="number" min="0" step="50"></div>
            <div class="prop-row"><span class="prop-label">旋轉 Rotation</span>
              <select id="tpl-rot" class="prop-select">
                <option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option>
              </select>
            </div>
            <div class="prop-row"><span class="prop-label">X 偏移 Offset (mm)</span><input id="tpl-offx" class="prop-input" type="number" step="50" value="0"></div>
            <div class="prop-row"><span class="prop-label">Y 偏移 Offset (mm)</span><input id="tpl-offy" class="prop-input" type="number" step="50" value="0"></div>
          </div>

          <div style="font-size:11px;color:#8c8c8c;">預覽物件數量：<span id="tpl-count" style="color:#8cc4de;font-weight:700;">-</span>　（產生後為同一個群組，可整體拖曳/旋轉，也能事後解散群組）</div>
        </div>

        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:flex-end;gap:8px;">
          <button onclick="document.getElementById('tpl-modal').remove()"
            style="padding:8px 16px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:8px;font-size:12px;cursor:pointer;">取消</button>
          <button onclick="Templates._apply()"
            style="padding:8px 20px;background:#3994bc;color:white;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">
            <i class="ph ph-magic-wand"></i> 產生
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

    _onTypeChange();
    ['tpl-rows', 'tpl-cols', 'tpl-spx', 'tpl-spy'].forEach(id => {
      document.getElementById(id).addEventListener('input', _updateCount);
    });
  }

  function _onTypeChange() {
    const key = document.getElementById('tpl-type').value;
    const def = GENERATORS[key].defaults;
    document.getElementById('tpl-rows').value = def.rows;
    document.getElementById('tpl-cols').value = def.columns;
    document.getElementById('tpl-spx').value = def.spacingX;
    document.getElementById('tpl-spy').value = def.spacingY;
    document.getElementById('tpl-clear').value = def.clearance;
    document.getElementById('tpl-rot').value = '0';
    const hintEl = document.getElementById('tpl-hint');
    if (hintEl) { hintEl.textContent = GENERATORS[key].hint || ''; hintEl.style.display = GENERATORS[key].hint ? '' : 'none'; }
    document.getElementById('tpl-ctype-row').style.display = (key === 'aisle' || key === 'aiPod' || key === 'nvl72Pod') ? '' : 'none';
    _updateCount();
  }

  function _updateCount() {
    const key = document.getElementById('tpl-type').value;
    const rows = +document.getElementById('tpl-rows').value || 1;
    const cols = +document.getElementById('tpl-cols').value || 1;
    document.getElementById('tpl-count').textContent = `${estimateCount(key, rows, cols)} 個物件`;
  }

  function _apply() {
    const key = document.getElementById('tpl-type').value;
    const params = {
      rows:      +document.getElementById('tpl-rows').value || 1,
      columns:   +document.getElementById('tpl-cols').value || 1,
      spacingX:  +document.getElementById('tpl-spx').value || 0,
      spacingY:  +document.getElementById('tpl-spy').value || 0,
      clearance: +document.getElementById('tpl-clear').value || 0,
      rotation:  +document.getElementById('tpl-rot').value || 0,
      cType: document.getElementById('tpl-ctype') ? document.getElementById('tpl-ctype').value : 'cold',
    };
    const offsetX = +document.getElementById('tpl-offx').value || 0;
    const offsetY = +document.getElementById('tpl-offy').value || 0;

    let originX, originY;
    const canvas = document.getElementById('canvas-2d');
    if (canvas && typeof App !== 'undefined' && App.screenToWorld) {
      const worldCenter = App.screenToWorld(canvas.width / 2, canvas.height / 2);
      if (worldCenter) {
        originX = worldCenter.x + offsetX;
        originY = worldCenter.y + offsetY;
      }
    }

    if (originX === undefined || originY === undefined) {
      const scene = App.getScene();
      originX = scene.lengthMm / 2 + offsetX;
      originY = scene.widthMm / 2 + offsetY;
    }

    const objs = generate(key, params, originX, originY);
    document.getElementById('tpl-modal')?.remove();
    if (!objs.length) return;

    History.pushSnapshot(`generate-${key}`);
    App.insertGeneratedObjects(objs);
  }

  return { GENERATORS, generate, estimateCount, open, _onTypeChange, _updateCount, _apply };

})();
