// ── 工程計算面板 ────────────────────────────────────────────────────────
// 統計佈局物件，彙整冷卻容量、CDU 二次側流量與建議管徑、備援與配電容量
// （本面板不做壓損計算；PUE 交由「PUE計算」專案）

const Sim = (() => {

  // ── 開啟計算面板 ──────────────────────────────────
  function open() {
    const state = App.getState();
    const objects = state.objects;
    const m = computeMetrics(objects);

    // ── 渲染 Modal UI ─────────────────────────────
    _showModal({
      totalRackKw: m.totalRackKw, racks: m.racks.length, liquidRacks: m.liquidRacks.length,
      liquidLoadKw: m.liquidLoadKw, airLoadKw: m.airLoadKw, flowM3h: m.flowM3h, pipeDia: m.pipeDia,
      totalCracKw: m.totalCracKw, totalUpsKva: m.totalUpsKva,
      totalAirCoolingKw: m.totalAirCoolingKw, totalFanwallKw: m.totalFanwallKw, totalSidecarKw: m.totalSidecarKw,
      totalChillerKw: m.totalChillerKw, totalDrycoolerKw: m.totalDrycoolerKw,
      coolingTowers: m.coolingTowers?.length || 0,
      totalCoolingTowerKw: m.totalCoolingTowerKw || 0,
      totalCoolingTowerRt: m.totalCoolingTowerRt || 0,
      totalCoolingTowerFlow: m.totalCoolingTowerFlow || 0,
      pumpStations: m.pumpStations?.length || 0,
      totalPumpFlowM3h: m.totalPumpFlowM3h || 0,
      totalPumpKw: m.totalPumpKw || 0,
      plateHexes: m.plateHexes?.length || 0,
      totalHexKw: m.totalHexKw || 0,
      bufferTanks: m.bufferTanks?.length || 0,
      totalBufferVolumeM3: m.totalBufferVolumeM3 || 0,
      tesRideThroughMinutes: m.tesRideThroughMinutes || 0,
      totalGensetKva: m.totalGensetKva, totalTransformerKva: m.totalTransformerKva,
      dT: m.dT, supplyT: m.supplyT, returnT: m.returnT, coolant: m.coolant,
      cdus: m.cdus.length, totalCduKw: m.totalCduKw, cduLoad: m.cduLoad, n1Message: m.n1Message,
      warnings: m.warnings
    });
  }

  // ── 顯示結果 Modal ────────────────────────────────
  function _showModal(r) {
    const existing = document.getElementById('sim-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'sim-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;

    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:760px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border: 1px solid rgba(255,255,255,0.1) !important;">

        <!-- Header -->
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
              <i class="ph-fill ph-calculator" style="color:#4fa3cb;font-size:18px;"></i>
            </div>
            <div>
              <div style="font-size:15px;font-weight:800;color:#e6e6e6;">設備容量與配置檢核報告</div>
              <div style="font-size:11px;color:#8c8c8c;margin-top:2px;">Equipment Capacity & Layout Check</div>
            </div>
          </div>
          <button onclick="document.getElementById('sim-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;font-size:16px;transition:0.15s;"
            onmouseover="this.style.background='rgba(255,255,255,0.12)'" onmouseout="this.style.background='rgba(255,255,255,0.06)'">
            <i class="ph ph-x"></i>
          </button>
        </div>

        <!-- Body -->
        <div style="padding:20px 24px;display:grid;grid-template-columns:1fr 1fr;gap:16px;max-height:65vh;overflow-y:auto;">

          <!-- IT 設備負載 -->
          <div style="background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:12px;padding:16px;">
            <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:12px;">
              IT 設備熱負載
            </div>
            ${_row('伺服器機櫃總數', `${r.racks} 架`)}
            ${_row('總 IT 設計功耗', `<span style="color:#f97316;font-weight:bold">${r.totalRackKw} kW</span>`)}
            ${_row('液冷熱負荷 (kW)', `${r.liquidLoadKw.toFixed(1)} kW (${r.liquidRacks} 架)`)}
            ${_row('空冷熱負荷 (kW)', `${r.airLoadKw.toFixed(1)} kW`)}
          </div>

          <!-- TCS 二次側水力分析 -->
          <div style="background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:12px;padding:16px;">
            <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:12px;">
              TCS 二次側水力分析 (Hydronics)
            </div>
            ${_row('冷卻介質 / 溫差', `${({ water: '純水', pg25: 'PG25%', pg30: 'PG30%' })[r.coolant] || r.coolant} (ΔT=${r.dT}°C)`)}
            ${_row('二次側設計流量', `<span style="color:#3994bc;font-weight:bold">${r.flowM3h.toFixed(1)} m³/h (${(r.flowM3h * 1000 / 60).toFixed(0)} LPM)</span>`)}
            ${_row('建議主幹管徑', `<span style="color:#c084fc;font-weight:bold">Ø${r.pipeDia} mm</span>`)}
            ${_row('管路建議流速', '≤ 1.5 m/s')}
          </div>

          <!-- CDU 冗餘配置 -->
          <div style="background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:12px;padding:16px;">
            <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:12px;">
              CDU 液冷分配與容錯架構
            </div>
            ${_row('佈置 CDU 總數', `${r.cdus} 台`)}
            ${_row('CDU 總額定容量', `${r.totalCduKw} kW`)}
            ${r.cduLoad !== null ? _row('CDU 平均運轉負載', `<span style="color:${r.cduLoad>90?'#ef8773':r.cduLoad>70?'#e0b97f':'#34d399'};font-weight:bold">${r.cduLoad}%</span>`) : ''}
            ${_row('備援等級評估', r.n1Message)}
          </div>

          <!-- 空冷與機房能效 -->
          <div style="background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:12px;padding:16px;">
            <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:12px;">
              空冷 · 配電容量
            </div>
            ${_row('總空冷容量 (CRAC+Fanwall)', `${r.totalAirCoolingKw} kW (${(r.totalAirCoolingKw / 3.517).toFixed(0)} RT)`)}
            ${_row('UPS 電源容量', `${r.totalUpsKva} kVA`)}
            ${r.totalGensetKva > 0 ? _row('發電機容量', `${r.totalGensetKva} kVA`) : ''}
            ${r.totalTransformerKva > 0 ? _row('變壓器容量', `${r.totalTransformerKva} kVA`) : ''}
          </div>

          <!-- 一次側冷凍站與室外排熱 -->
          ${(r.coolingTowers > 0 || r.pumpStations > 0 || r.plateHexes > 0 || r.bufferTanks > 0 || r.totalChillerKw > 0 || r.totalDrycoolerKw > 0) ? `
          <div style="background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:12px;padding:16px;">
            <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:12px;">
              一次側冷凍站與室外排熱 (Primary Plant & Heat Rejection)
            </div>
            ${r.coolingTowers > 0 ? _row('冷卻水塔排熱容量', `<span style="color:#4fa3cb;font-weight:bold">${r.totalCoolingTowerKw} kW (${r.totalCoolingTowerRt.toFixed(0)} RT)</span>`) : ''}
            ${r.coolingTowers > 0 ? _row('冷卻水循環總量', `${r.totalCoolingTowerFlow} m³/h (${r.coolingTowers} 座)`) : ''}
            ${r.totalChillerKw > 0 ? _row('冰水主機額定容量', `${r.totalChillerKw} kW`) : ''}
            ${r.totalDrycoolerKw > 0 ? _row('Dry Cooler 排熱容量', `${r.totalDrycoolerKw} kW`) : ''}
            ${r.pumpStations > 0 ? _row('循環水泵站總流量', `<span style="color:#3994bc;font-weight:bold">${r.totalPumpFlowM3h} m³/h</span> (${r.totalPumpKw.toFixed(1)} kW)`) : ''}
            ${r.plateHexes > 0 ? _row('板式換熱/自然冷卻', `<span style="color:#34d399;font-weight:bold">${r.totalHexKw} kW</span> (${r.plateHexes} 台)`) : ''}
            ${r.bufferTanks > 0 ? _row('蓄冷槽容積 / 維持時間', `<span style="color:#4fa3cb;font-weight:bold">${r.totalBufferVolumeM3} m³</span> (${r.tesRideThroughMinutes} min)`) : ''}
          </div>` : ''}

          <!-- 警告訊息區域 -->
          <div id="sim-warnings-panel" style="grid-column: span 2; display: ${r.warnings.length > 0 ? 'block' : 'none'};
            background:rgba(239,68,68,0.05); border:1px solid rgba(239,68,68,0.2); border-radius:12px; padding:14px 18px;">
            <div style="font-size:11px;color:#ef8773;font-weight:700;margin-bottom:8px;display:flex;align-items:center;gap:6px;">
              <i class="ph ph-warning-circle text-lg"></i> 設計警告與診斷資訊 (Engineering Warnings)
            </div>
            <div style="font-size:12px;color:#fca5a5;line-height:1.6;font-family:system-ui;">
              ${r.warnings.map(w => `<div style="margin-bottom:6px;">${w}</div>`).join('')}
            </div>
          </div>

        </div>

        <!-- Footer -->
        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);font-size:11px;color:#5a5b5c;text-align:center;">
          註：二次側流量 Q = kW ÷ (ρ·cp·ΔT)；建議管徑以主幹流速 ≤ 1.5 m/s 反推，未計算管路壓損。PUE 請以「PUE計算」工具評估。
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  function _row(label, value) {
    return `<div style="display:flex;justify-content:space-between;align-items:center;
      margin-bottom:8px;font-size:13px;">
      <span style="color:#a6a6a6;">${label}</span>
      <span style="color:#d6d6d6;font-variant-numeric:tabular-nums;">${value}</span>
    </div>`;
  }

  return { open };

})();
