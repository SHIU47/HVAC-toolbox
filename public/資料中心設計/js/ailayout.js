// ── AI Layout（規則式自動配置引擎） ──────────────────────────────────────
// 輸入：房間尺寸（沿用目前場景）、機架數量、單機架功率、冷卻方式。套用資料中心設計規則（冷通道圍封機架 POD、CDU/CRAC 排列）
// 自動產生一份可繼續手動微調的初步佈局。
//
// 純規則運算（room size / rack count / power density 的幾何與容量估算），
// 不呼叫任何外部 API 或 LLM——「AI」是產品命名，不是字面上的機器學習。

const AILayout = (() => {

  const AISLE_W = 1200;    // 冷通道寬度
  const POD_GAP_Y = 1800;  // POD 與 POD 之間（熱通道回風 + 巡檢空間）
  const MARGIN = 1500;     // 房間四周留給 CDU/CRAC/Fanwall 排列與維修的邊界
  const CRAC_KW_DEFAULT = 100;    // 估算需要幾台 CRAC 用
  const FANWALL_KW_DEFAULT = 150; // 估算需要幾台 Fanwall 用（同 objects.js fanwall 預設容量）
  const CDU_CAPACITY_KW = 800;    // 估算每 POD 需要幾台 CDU 用（同 objects.js cdu 預設容量）
  // 液冷機櫃散到空氣的熱改由每台機櫃的液冷比例計算（assumptions.js rackAirKw），
  // 與指標計算、熱場模擬一致；不再用固定 30%。
  const airKwOf = objs => objs.filter(o => o.type === 'rack').reduce((s, r) => s + rackAirKw(r), 0);

  // ── 規劃機架排列：給定機架數與可用空間，決定每排欄數與 POD 數 ──────
  function _planPods(rackCount, usableW, usableD) {
    const rackDef = getObjDef('rack');
    const rackW = rackDef.defaultW, rackD = rackDef.defaultD;
    const maxColsFit = Math.max(1, Math.floor(usableW / rackW));
    const podDepth = rackD * 2 + AISLE_W;
    const maxPodsFit = Math.max(1, Math.floor((usableD + POD_GAP_Y) / (podDepth + POD_GAP_Y)));

    const pods = Math.max(1, Math.min(maxPodsFit, Math.ceil(rackCount / (maxColsFit * 2))));
    const columns = Math.max(1, Math.min(maxColsFit, Math.ceil(rackCount / (pods * 2))));

    return { columns, pods, rackW, rackD, capacity: columns * 2 * pods, maxColsFit, maxPodsFit };
  }

  // ── 機架 POD：雙排面對面 + 中間冷通道圍封（不含 CDU，CDU 另外統一規劃）──
  function _genRackPods(plan, rackPowerKw, coolingForRack, originX, originY) {
    const { columns, pods, rackW, rackD } = plan;
    const totalRowW = columns * rackW;
    const podPitchY = rackD * 2 + AISLE_W + POD_GAP_Y;
    const rackCounter = nextLabelCounter('rack');
    const hcCounter = nextLabelCounter('hot_contain');
    const objs = [];

    for (let p = 0; p < pods; p++) {
      const podCenterY = originY + (p - (pods - 1) / 2) * podPitchY;
      const topY = podCenterY - (AISLE_W / 2 + rackD / 2);
      const botY = podCenterY + (AISLE_W / 2 + rackD / 2);
      const startX = originX - totalRowW / 2 + rackW / 2;

      for (let c = 0; c < columns; c++) {
        const x = startX + c * rackW;
        objs.push(createObject('rack', x, topY, { rot: 180, label: rackCounter.next(), cooling: coolingForRack, kw: rackPowerKw }));
        objs.push(createObject('rack', x, botY, { rot: 0, label: rackCounter.next(), cooling: coolingForRack, kw: rackPowerKw }));
      }
      objs.push(createObject('hot_contain', originX, podCenterY, { w: totalRowW, d: AISLE_W, c_type: 'cold', label: hcCounter.next() }));
    }
    return objs;
  }

  // ── CDU：沿一側排成一列。counter 可從外部傳入共用，避免同一次 generate()
  // 呼叫多次（例如每個 POD 各自的兩端）時，各自重新掃 state.objects 算出
  // 一樣的起始編號，導致 CDU 標籤重複 ────────────────
  function _genCduStrip(count, x, centerY, counter) {
    const cduDef = getObjDef('cdu');
    const c = counter || nextLabelCounter('cdu');
    const spacingY = 300;
    const totalH = count * cduDef.defaultD + (count - 1) * spacingY;
    const yStart = centerY - totalH / 2 + cduDef.defaultD / 2;
    const objs = [];
    for (let i = 0; i < count; i++) {
      objs.push(createObject('cdu', x, yStart + i * (cduDef.defaultD + spacingY), { label: c.next() }));
    }
    return objs;
  }

  // ── CRAC：沿房間下緣排成一列，面朝機房內側 ─────────
  function _genCracRow(count, y, centerX) {
    const cracDef = getObjDef('crac');
    const counter = nextLabelCounter('crac');
    const spacingX = 400;
    const totalW = count * cracDef.defaultW + (count - 1) * spacingX;
    const xStart = centerX - totalW / 2 + cracDef.defaultW / 2;
    const objs = [];
    for (let i = 0; i < count; i++) {
      objs.push(createObject('crac', xStart + i * (cracDef.defaultW + spacingX), y, { rot: 0, label: counter.next() }));
    }
    return objs;
  }

  // ── Fanwall：液冷模式的輔助空冷選項，沿房間下緣排成一列 ────
  function _genFanwallRow(count, y, centerX) {
    const fwDef = getObjDef('fanwall');
    const counter = nextLabelCounter('fanwall');
    const spacingX = 300;
    const totalW = count * fwDef.defaultW + (count - 1) * spacingX;
    const xStart = centerX - totalW / 2 + fwDef.defaultW / 2;
    const objs = [];
    for (let i = 0; i < count; i++) {
      objs.push(createObject('fanwall', xStart + i * (fwDef.defaultW + spacingX), y, { rot: 0, label: counter.next() }));
    }
    return objs;
  }

  // ── NVL72 液冷 POD：每個 POD 依自己的液冷負載算出所需 CDU 數（N+1 備援），
  // 分兩端擺放。機架直接套用 presets.js 的 gb200_nvl72 規格（P6-1）──────
  function _genNvl72Pods(rackCount, originX, originY, usableW, usableD) {
    const preset = getRackPreset('gb200_nvl72');
    const plan = _planPods(rackCount, usableW, usableD); // rack 尺寸跟一般 rack 一樣 600x1200，跟 preset 無關
    const { columns, pods, rackW, rackD } = plan;
    const totalRowW = columns * rackW;
    const podPitchY = rackD * 2 + AISLE_W + POD_GAP_Y;

    const rackCounter = nextLabelCounter('rack');
    const hcCounter = nextLabelCounter('hot_contain');
    const cduCounter = nextLabelCounter('cdu');
    const objs = [];
    let totalCduCount = 0;

    for (let p = 0; p < pods; p++) {
      const podCenterY = originY + (p - (pods - 1) / 2) * podPitchY;
      const topY = podCenterY - (AISLE_W / 2 + rackD / 2);
      const botY = podCenterY + (AISLE_W / 2 + rackD / 2);
      const startX = originX - totalRowW / 2 + rackW / 2;

      for (let c = 0; c < columns; c++) {
        const x = startX + c * rackW;
        const ov = { cooling: preset.cooling, kw: preset.kw, w: preset.w, d: preset.d, preset: preset.key };
        objs.push(createObject('rack', x, topY, { ...ov, rot: 180, label: rackCounter.next() }));
        objs.push(createObject('rack', x, botY, { ...ov, rot: 0, label: rackCounter.next() }));
      }
      objs.push(createObject('hot_contain', originX, podCenterY, { w: totalRowW, d: AISLE_W, c_type: 'cold', label: hcCounter.next() }));

      // 這個 POD 的液冷負載＝這個 POD 的機架總 kW；CDU 數 = ceil(負載/單台容量) + 1 備援
      const podLoadKw = columns * 2 * preset.kw;
      const cduCountForPod = Math.max(1, Math.ceil(podLoadKw / CDU_CAPACITY_KW)) + 1;
      totalCduCount += cduCountForPod;
      const endA = Math.ceil(cduCountForPod / 2), endB = cduCountForPod - endA;
      objs.push(..._genCduStrip(endA, originX - totalRowW / 2 - 600, podCenterY, cduCounter));
      if (endB > 0) objs.push(..._genCduStrip(endB, originX + totalRowW / 2 + 600, podCenterY, cduCounter));
    }

    return { objs, plan, totalCduCount, totalLoadKw: plan.capacity * preset.kw };
  }

  // ── 統一入口：回傳 { objs, plan, meta } ─────────────
  // deployMode：'air_generic'（氣冷通用，POD+CRAC 沿牆）/ 'nvl72_pod'（液冷
  // POD，每 POD 端部配 CDU＋Fanwall 補混合風冷、不配 CRAC）/ 'hybrid'（液冷
  // POD + 周邊氣冷排，兩者比例固定 70/30，各自配對應的 CDU/CRAC）
  function generate(params) {
    const { rackCount, rackPowerKw, deployMode } = params;
    const scene = App.getScene();
    const usableW = Math.max(1, scene.lengthMm - MARGIN * 2);
    const auxStripD = 1400; // CRAC/Fanwall 沿牆列的深度

    if (deployMode === 'nvl72_pod') {
      const usableD = Math.max(1, scene.widthMm - MARGIN * 2 - auxStripD);
      const originX = MARGIN + usableW / 2;
      const originY = MARGIN + usableD / 2;

      const { objs, plan, totalCduCount, totalLoadKw } = _genNvl72Pods(rackCount, originX, originY, usableW, usableD);
      const fanwallCount = Math.max(2, Math.ceil(airKwOf(objs) / FANWALL_KW_DEFAULT));
      objs.push(..._genFanwallRow(fanwallCount, scene.widthMm - MARGIN * 0.6, originX));

      return { objs, plan, meta: { deployMode, totalCduCount, fanwallCount, cracCount: 0, totalLoadKw } };
    }

    if (deployMode === 'hybrid') {
      const liquidRatio = 0.7; // 液冷 POD／周邊氣冷排的固定配置比例
      const liquidCount = Math.max(1, Math.round(rackCount * liquidRatio));
      const airCount = Math.max(0, rackCount - liquidCount);

      const totalUsableD = Math.max(1, scene.widthMm - MARGIN * 2 - auxStripD);
      const liquidD = totalUsableD * 0.58;
      const airD = Math.max(1, totalUsableD - liquidD - POD_GAP_Y);

      const originX = MARGIN + usableW / 2;
      const liquidOriginY = MARGIN + liquidD / 2;
      const airOriginY = MARGIN + liquidD + POD_GAP_Y + airD / 2;

      const { objs: liquidObjs, plan: liquidPlan, totalCduCount, totalLoadKw } =
        _genNvl72Pods(liquidCount, originX, liquidOriginY, usableW, liquidD);

      const airPlan = _planPods(airCount, usableW, airD);
      const airObjs = _genRackPods(airPlan, rackPowerKw, 'air', originX, airOriginY);
      const airLoadKw = airPlan.capacity * rackPowerKw;
      const cracCount = Math.max(2, Math.ceil(airLoadKw / CRAC_KW_DEFAULT));
      const cracObjs = _genCracRow(cracCount, scene.widthMm - MARGIN * 0.6, originX);

      const fanwallCount = Math.max(1, Math.ceil(airKwOf(liquidObjs) / FANWALL_KW_DEFAULT));
      const fanwallObjs = _genFanwallRow(fanwallCount, MARGIN * 0.6, originX);

      const objs = [...liquidObjs, ...airObjs, ...cracObjs, ...fanwallObjs];
      const plan = {
        columns: liquidPlan.columns, pods: liquidPlan.pods + airPlan.pods,
        capacity: liquidPlan.capacity + airPlan.capacity,
      };
      return {
        objs, plan,
        meta: { deployMode, totalCduCount, fanwallCount, cracCount, totalLoadKw: totalLoadKw + airLoadKw },
      };
    }

    // deployMode === 'air_generic'（既有邏輯：POD + CRAC 沿牆，不配 CDU/Fanwall）
    const usableD = Math.max(1, scene.widthMm - MARGIN * 2 - auxStripD);
    const plan = _planPods(rackCount, usableW, usableD);
    const originX = MARGIN + usableW / 2;
    const originY = MARGIN + usableD / 2;
    const objs = _genRackPods(plan, rackPowerKw, 'air', originX, originY);
    const totalItLoad = plan.capacity * rackPowerKw;
    const cracCount = Math.max(2, Math.ceil(totalItLoad / CRAC_KW_DEFAULT));
    objs.push(..._genCracRow(cracCount, scene.widthMm - MARGIN * 0.6, originX));

    return { objs, plan, meta: { deployMode, totalCduCount: 0, fanwallCount: 0, cracCount, totalLoadKw: totalItLoad } };
  }

  // ══════════════════════════════════════════════════
  //  Modal UI
  // ══════════════════════════════════════════════════
  function open() {
    const existing = document.getElementById('ai-modal');
    if (existing) existing.remove();
    const scene = App.getScene();

    const modal = document.createElement('div');
    modal.id = 'ai-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;

    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:480px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(168,85,247,0.15);border:1px solid rgba(168,85,247,0.3);border-radius:8px;">
              <i class="ph-fill ph-sparkle" style="color:#c084fc;font-size:18px;"></i>
            </div>
            <div>
              <div style="font-size:15px;font-weight:800;color:#e6e6e6;">AI Layout 自動配置</div>
              <div style="font-size:11px;color:#8c8c8c;margin-top:2px;">依規則自動產生初步佈局，之後仍可自由編輯</div>
            </div>
          </div>
          <button onclick="document.getElementById('ai-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;">
            <i class="ph ph-x"></i>
          </button>
        </div>
        <div style="padding:20px 24px;display:flex;flex-direction:column;gap:12px;">
          <div class="prop-row"><span class="prop-label">房間尺寸</span>
            <span class="prop-value">${(scene.lengthMm / 1000).toFixed(1)}m × ${(scene.widthMm / 1000).toFixed(1)}m</span></div>
          <div class="prop-row"><span class="prop-label">機架數量 Rack Qty</span>
            <input id="ai-rack-count" class="prop-input" type="number" min="1" max="500" value="24"></div>
          <div class="prop-row"><span class="prop-label">部署型態 Deployment</span>
            <select id="ai-deploy-mode" class="prop-select" onchange="AILayout._onDeployModeChange()">
              <option value="air_generic">氣冷通用（POD + CRAC 沿牆）</option>
              <option value="nvl72_pod" selected>NVL72 液冷 POD（每 POD 配 CDU + Fanwall）</option>
              <option value="hybrid">混合（液冷 POD + 周邊氣冷排）</option>
            </select>
          </div>
          <div id="ai-rack-power-row" class="prop-row">
            <span class="prop-label">單機架功率 (kW)</span>
            <input id="ai-rack-power" class="prop-input" type="number" min="1" max="100" step="0.5" value="10"></div>
          <div id="ai-deploy-hint" style="font-size:11px;color:#8c8c8c;margin-top:-6px;"></div>
        </div>
        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:flex-end;gap:8px;">
          <button onclick="document.getElementById('ai-modal').remove()"
            style="padding:8px 16px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:8px;font-size:12px;cursor:pointer;">取消</button>
          <button onclick="AILayout._apply()"
            style="padding:8px 20px;background:#a855f7;color:white;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">
            <i class="ph ph-sparkle"></i> 產生 AI Layout
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    _onDeployModeChange();
  }

  // 部署型態切換：NVL72/混合模式的液冷部分直接套用 preset 規格，不需要（也
  // 不該讓使用者誤以為能）手動指定單機架功率，所以只在氣冷通用模式顯示
  // 那個欄位；同時給每個模式一句簡短說明
  const _DEPLOY_HINTS = {
    air_generic: '全部機架氣冷，沿牆配置 CRAC/CRAH，不使用 CDU。',
    nvl72_pod: '機架直接套用 GB200 NVL72 preset（132kW/液冷）。CDU 依每個 POD 自己的負載算出數量（N+1 備援），Fanwall 依機櫃液冷比例算出的散熱到空氣量配置，不配 CRAC。',
    hybrid: '約 70% 機架配置為 NVL72 液冷 POD（CDU 依 N+1 自動計算），其餘 30% 為周邊氣冷排（配 CRAC）。',
  };
  function _onDeployModeChange() {
    const mode = document.getElementById('ai-deploy-mode').value;
    const row = document.getElementById('ai-rack-power-row');
    if (row) row.style.display = mode === 'air_generic' ? '' : 'none';
    const hint = document.getElementById('ai-deploy-hint');
    if (hint) hint.textContent = _DEPLOY_HINTS[mode] || '';
  }

  async function _apply() {
    const rackCount = Math.max(1, +document.getElementById('ai-rack-count').value || 24);
    const rackPowerKw = Math.max(0.5, +document.getElementById('ai-rack-power').value || 10);
    const deployMode = document.getElementById('ai-deploy-mode').value;

    if (state.objects.length > 0) {
      const ok = await Dialog.confirm({ title: '重新產生佈局', message: 'AI 配置會清空目前畫布上的所有物件並重新產生佈局（可用 Ctrl+Z 復原）。', okText: '繼續', danger: true });
      if (!ok) return;
    }

    const { objs, plan, meta } = generate({ rackCount, rackPowerKw, deployMode });

    document.getElementById('ai-modal')?.remove();
    if (!objs.length) return;

    History.pushSnapshot('ai-layout');
    state.objects = [];
    // 不強制群組：AI Layout 只是給一個起點，使用者應該能直接個別調整每一座機架，
    // 不必先解散一個包山包海的大群組才能動手（跟 Templates 的單一範本群組邏輯不同）。
    App.insertGeneratedObjects(objs, { group: false });

    const m = computeMetrics(state.objects);
    _showResultSummary(plan, rackCount, m, meta);
  }

  function _showResultSummary(plan, requestedRackCount, m, meta) {
    const existing = document.getElementById('ai-result-modal');
    if (existing) existing.remove();

    const shortfall = requestedRackCount - plan.capacity;
    const modeLabel = { air_generic: '氣冷通用', nvl72_pod: 'NVL72 液冷 POD', hybrid: '混合（液冷+氣冷）' }[meta?.deployMode] || '';

    const equipLines = [];
    if (meta?.totalCduCount) equipLines.push(`CDU：${meta.totalCduCount} 台（依各 POD 負載 N+1 自動計算）`);
    if (meta?.fanwallCount) equipLines.push(`Fanwall：${meta.fanwallCount} 台（依機櫃散到空氣的熱量配置）`);
    if (meta?.cracCount) equipLines.push(`CRAC/CRAH：${meta.cracCount} 台`);

    const modal = document.createElement('div');
    modal.id = 'ai-result-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:480px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;gap:10px;">
          <div style="padding:8px;background:rgba(34,197,94,0.15);border:1px solid rgba(34,197,94,0.3);border-radius:8px;">
            <i class="ph-fill ph-check-circle" style="color:#86cf86;font-size:18px;"></i>
          </div>
          <div style="font-size:15px;font-weight:800;color:#e6e6e6;">AI Layout 已產生（${modeLabel}）</div>
        </div>
        <div style="padding:20px 24px;font-size:12px;color:#cccccc;line-height:1.9;">
          <div>機架：${plan.capacity} 座（${plan.pods} 個 POD × 每排 ${plan.columns} 座 × 2 排）
            ${shortfall > 0 ? `<span style="color:#e0b97f;">　房間空間不足，少了 ${shortfall} 座，可放大房間或減少需求</span>` : ''}</div>
          ${equipLines.length ? `<div style="margin-top:4px;">${equipLines.join('　｜　')}</div>` : ''}
          <div style="margin-top:4px;">IT 負載 ${m.totalRackKw.toFixed(0)} kW ｜ CDU：${m.n1Status}</div>
          ${m.warnings.length ? `<div style="margin-top:4px;color:#e0b97f;">${m.warnings.map(w => `<div>${w}</div>`).join('')}</div>` : ''}
          <div style="margin-top:8px;color:#8c8c8c;">已產生的物件彼此獨立、沒有強制群組，可直接個別選取/搬移微調。</div>
        </div>
        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:flex-end;">
          <button onclick="document.getElementById('ai-result-modal').remove()"
            style="padding:8px 20px;background:#3994bc;color:white;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">知道了</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  return { generate, open, _apply, _onDeployModeChange };

})();
