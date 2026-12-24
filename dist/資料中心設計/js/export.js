// ── 匯出 (Export) ─────────────────────────────────────────────────────
// PNG 平面圖、Layout Summary、BOM (CSV)、完整 PDF 報告。
// 專案 JSON 匯出已經在 project.js（Phase 1 就做了），這裡不重複實作，
// 只在 Export 選單裡放一個捷徑呼叫 ProjectManager.exportProject()。
//
// 沒有引入任何 PDF/圖表函式庫（維持零依賴、雙擊 index.html 就能跑的
// 部署方式）：PDF 是組一個獨立的可列印 HTML 頁面，呼叫瀏覽器原生的
// window.print()，使用者在列印對話框選「另存為 PDF」即可，Chrome/Edge/
// Firefox 都內建支援，不需要任何第三方套件。

const Export = (() => {

  function _safeName() {
    // 只濾掉檔名不允許的符號，保留中文等 Unicode 字元（同 project.js 的修正）
    const meta = (typeof ProjectManager !== 'undefined') ? ProjectManager.getCurrentMeta() : null;
    const cleaned = (meta?.name || 'dc-layout').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim();
    return cleaned || 'dc-layout';
  }

  // ── 把整個場景畫到一張離屏 canvas（不受目前縮放/平移影響） ─────────
  function _renderSceneToCanvas() {
    const scene = App.getScene();
    const state = App.getState();
    const maxPx = 1600;
    const margin = 50;
    const scale = Math.min(
      (maxPx - margin * 2) / scene.lengthMm,
      (maxPx - margin * 2) / scene.widthMm
    );
    const W = Math.round(scene.lengthMm * scale) + margin * 2;
    const H = Math.round(scene.widthMm * scale) + margin * 2 + 30; // 30px 給頂部標題列

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#121314';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#8cc4de';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${scene.label}　${(scene.lengthMm / 1000).toFixed(1)}m × ${(scene.widthMm / 1000).toFixed(1)}m`,
      margin, 20
    );

    ctx.save();
    ctx.translate(margin, margin + 30);

    ctx.strokeStyle = '#3994bc';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, scene.lengthMm * scale, scene.widthMm * scale);

    const sorted = state.objects.slice().sort((a, b) => {
      const aIsC = (a.type === 'container20' || a.type === 'container40');
      const bIsC = (b.type === 'container20' || b.type === 'container40');
      return aIsC && !bIsC ? -1 : (!aIsC && bIsC ? 1 : 0);
    });
    sorted.forEach(o => drawObject(ctx, o, scale, false, false));

    ctx.restore();
    return canvas;
  }

  function exportPNG() {
    document.getElementById('export-modal')?.remove();
    const canvas = _renderSceneToCanvas();
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${_safeName()}-layout-${Date.now()}.png`;
    a.click();
    Toast.show('平面圖 PNG 已匯出', 'success');
  }

  // ── Layout Summary：房間/設備數量/負載/容量等關鍵指標 ──────────────
  function _summaryData() {
    const scene = App.getScene();
    const state = App.getState();
    const m = computeMetrics(state.objects);
    const areaM2 = (scene.lengthMm / 1000) * (scene.widthMm / 1000);
    const powerDensity = areaM2 > 0 ? m.totalRackKw / areaM2 : 0;
    return { scene, m, areaM2, powerDensity };
  }

  function _summaryRowsHtml() {
    const { scene, m, areaM2, powerDensity } = _summaryData();
    const rows = [
      ['場景', `${scene.label}（${(scene.lengthMm / 1000).toFixed(1)}m × ${(scene.widthMm / 1000).toFixed(1)}m，${areaM2.toFixed(1)} m²）`],
      ['機架 Rack', `${m.racks.length} 座，總 IT 負載 ${m.totalRackKw.toFixed(1)} kW`],
      ['液冷池容量', `${m.totalCduKw.toFixed(0)} kW（${m.cdus.length} 台 CDU，負載 ${m.liquidLoadKw.toFixed(1)} kW）`],
      ['空冷池容量', `${m.totalAirCoolingKw.toFixed(0)} kW（CRAC+Fanwall+Sidecar，負載 ${m.airLoadKw.toFixed(1)} kW）`],
      ['UPS', `${m.upsList.length} 台，總容量 ${m.totalUpsKva.toFixed(0)} kVA`],
      ['二次側流量', `${m.flowM3h.toFixed(1)} m³/h，建議主幹管徑 Ø${m.pipeDia}mm`],
      ['功率密度', `${powerDensity.toFixed(2)} kW/m²`],
      ['N+1 備援評估', m.n1Status],
    ];
    return rows.map(([k, v]) => `
      <div style="display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
        <span style="color:#a6a6a6;">${k}</span>
        <span style="color:#d6d6d6;font-weight:600;text-align:right;">${v}</span>
      </div>`).join('');
  }

  // ── 房間明細表（R2）：Layout Summary Modal 與 PDF 報告共用 ────────
  function _roomTableHtml() {
    const { m } = _summaryData();
    if (!m.rooms || !m.rooms.length) return '';
    const rows = m.rooms.map(r => `
      <tr>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(r.name)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${ROOM_TYPE_LABELS[r.roomType] || ''}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${r.deviceCount}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${r.itKw.toFixed(1)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${r.areaM2.toFixed(1)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${r.powerDensity.toFixed(2)}</td>
      </tr>`).join('');
    return `
      <table style="width:100%;border-collapse:collapse;font-size:10px;">
        <thead><tr>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">房名</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">類型</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">設備數</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">IT (kW)</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">面積 (m²)</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">密度 (kW/m²)</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${(() => {
        const mepGroups = buildMepBom();
        if (!mepGroups.length) return '';
        const mRows = mepGroups.map(g => `
          <tr>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.kindLabel)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.sysLabel)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.spec)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.lines}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.lengthM.toFixed(2)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.bends}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.connectedDevices}</td>
          </tr>`).join('');
        return `<h3 style="margin:14px 0 6px;font-size:12px;">MEP 管線／橋架／母線統計</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:#eee;">
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">類別</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">系統</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">規格尺寸</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">條數</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">總長度 (m)</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">彎頭數</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">連接設備數</th>
            </tr></thead>
            <tbody>${mRows}</tbody>
          </table>`;
      })()}`;
  }

  function showSummary() {
    document.getElementById('export-modal')?.remove();
    const existing = document.getElementById('summary-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'summary-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:460px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
              <i class="ph-fill ph-clipboard-text" style="color:#4fa3cb;font-size:18px;"></i>
            </div>
            <div style="font-size:15px;font-weight:800;color:#e6e6e6;">Layout Summary</div>
          </div>
          <button onclick="document.getElementById('summary-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;">
            <i class="ph ph-x"></i>
          </button>
        </div>
        <div style="padding:16px 24px;font-size:12px;max-height:60vh;overflow-y:auto;">
          ${_summaryRowsHtml()}
          ${_summaryData().m.rooms.length ? `<div style="margin-top:14px;margin-bottom:6px;color:#a6a6a6;font-size:11px;font-weight:700;">房間明細</div><div style="color:#111;background:#fff;border-radius:6px;overflow:hidden;">${_roomTableHtml()}</div>` : ''}
        </div>
        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:flex-end;">
          <button onclick="document.getElementById('summary-modal').remove()"
            style="padding:8px 20px;background:#3994bc;color:white;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">關閉</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  // ── BOM：依「類型＋廠牌＋型號＋規格」分組計數，procurement 用途 ──────
  function _keyAttr(o) {
    // R3-3：chiller 的規格欄額外標出冷卻型式，氣冷/水冷是完全不同的採購品項
    if (o.type === 'chiller' && o.kw != null) {
      return `${o.kw} kW / ${o.coolType === 'watercooled' ? '水冷' : '氣冷'}`;
    }
    if (o.kw != null) return `${o.kw} kW`;
    if (o.kva != null) return `${o.kva} kVA`;
    if (o.kwh != null) return `${o.kwh} kWh`;
    if (o.volume != null) return `${o.volume} m³`;
    if (o.airflow != null) return `${o.airflow} CMH`;
    if (o.purpose != null) return o.purpose.toUpperCase();
    return '';
  }

  // ── MEP 管線／橋架／母線 BOM 統計（D5：依系統與尺寸加總長度、彎頭數與連接設備數） ──
  function _mepLengthAndBends(o) {
    const pts = o.points || [];
    if (pts.length < 2) return { lenMm: 0, bends: 0 };
    let lenMm = 0, bends = 0;
    const baseZ = o.elevation ?? 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const za = typeof a.z === 'number' ? a.z : baseZ;
      const zb = typeof b.z === 'number' ? b.z : baseZ;
      const dz = Math.abs(zb - za);
      const horiz = Math.hypot(dx, dy);
      lenMm += horiz + dz;
      if (horiz > 1 && dz > 1) bends += 2; // 垂直升降含上下兩個 90° 彎頭
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const v1x = pts[i].x - pts[i - 1].x, v1y = pts[i].y - pts[i - 1].y;
      const v2x = pts[i + 1].x - pts[i].x, v2y = pts[i + 1].y - pts[i].y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (l1 > 1 && l2 > 1) {
        const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (dot < 0.98) bends += 1;
      }
    }
    return { lenMm, bends };
  }

  function buildMepBom(objectsOpt) {
    const objects = Array.isArray(objectsOpt) ? objectsOpt : App.getState().objects;
    const taps = objects.filter(o => o.type === 'busway_tap');
    const groups = {};
    const order = [];
    objects.filter(o => (o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway' || o.type === 'duct') && Array.isArray(o.points) && o.points.length >= 2).forEach(o => {
      let kindLabel, sysLabel, spec;
      if (o.type === 'pipe') {
        kindLabel = '管線';
        sysLabel = String(o.pipeType || 'other').toUpperCase();
        spec = `Ø${o.diamMm || 100} mm`;
      } else if (o.type === 'cable_tray') {
        kindLabel = '電纜橋架';
        sysLabel = String(o.traySystem || 'power').toUpperCase();
        spec = `${o.widthMm || 600}×${o.h || 100} mm (${o.trayType || 'ladder'})`;
      } else if (o.type === 'duct') {
        kindLabel = '風管';
        sysLabel = String(o.ductSystem || 'supply').toUpperCase();
        spec = o.shape === 'round' ? `Ø${o.diamMm || 400} mm (圓形)` : `${o.widthMm || 800}×${o.h || 400} mm (矩形)`;
      } else {
        kindLabel = 'Busway 母線';
        sysLabel = String(o.busSystem || 'feed_a').toUpperCase();
        spec = `${o.widthMm || 200}×${o.h || 150} mm ${o.ratedAmps || 800}A`;
      }
      const { lenMm, bends } = _mepLengthAndBends(o);
      let devCount = 0;
      if (o.type === 'pipe') {
        const ids = new Set([o.startRef?.objId, o.endRef?.objId].filter(Boolean).map(String));
        devCount = ids.size;
      } else if (o.type === 'busway' && typeof distPointSeg === 'function') {
        const tol = (o.widthMm || 200) / 2 + 250;
        taps.forEach(t => {
          if ((t.floor ?? 0) !== (o.floor ?? 0)) return;
          for (let i = 0; i < o.points.length - 1; i++) {
            if (distPointSeg(t, o.points[i], o.points[i + 1]) <= tol) { devCount++; break; }
          }
        });
      }
      const key = `${o.type}|${sysLabel}|${spec}`;
      if (!groups[key]) {
        groups[key] = { type: o.type, kindLabel, sysLabel, spec, lines: 0, lengthMm: 0, bends: 0, connectedDevices: 0 };
        order.push(key);
      }
      groups[key].lines += 1;
      groups[key].lengthMm += lenMm;
      groups[key].bends += bends;
      groups[key].connectedDevices += devCount;
    });
    if (typeof findMepReducers === 'function') {
      findMepReducers(objects).forEach(r => {
        const isPipe = r.type === 'pipe';
        const isDuct = r.type === 'duct';
        const kindLabel = isPipe ? '異徑大小頭 (管線)' : isDuct ? '異徑大小頭 (風管)' : '異徑大小頭 (橋架)';
        const sysLabel = isPipe
          ? String(r.largeObj.pipeType || 'other').toUpperCase()
          : isDuct
            ? String(r.largeObj.ductSystem || 'supply').toUpperCase()
            : String(r.largeObj.traySystem || 'power').toUpperCase();
        const spec = (isPipe || (isDuct && r.largeObj.shape === 'round')) ? `Ø${r.sizeLarge}→Ø${r.sizeSmall} mm` : `${r.sizeLarge}→${r.sizeSmall} mm`;
        const key = `reducer|${r.type}|${sysLabel}|${spec}`;
        if (!groups[key]) {
          groups[key] = { type: 'reducer', kindLabel, sysLabel, spec, lines: 0, lengthMm: 0, bends: 0, connectedDevices: 0 };
          order.push(key);
        }
        groups[key].lines += 1;
      });
    }
    return order.map(k => {
      const g = groups[k];
      return { ...g, lengthM: +(g.lengthMm / 1000).toFixed(2) };
    });
  }

  // 純標註/區域劃分/房間，不是可採購設備，BOM 不列（P2-2 起新增）
  const NON_BOM_TYPES = ['dim', 'note', 'zone', 'room', 'pillar'];

  function _buildBomGroups() {
    const state = App.getState();
    const groups = {};
    const order = [];
    state.objects.filter(o => !NON_BOM_TYPES.includes(o.type)).forEach(o => {
      const def = getObjDef(o.type);
      const categoryLabel = (typeof Library !== 'undefined') ? Library.categoryLabel(def?.category || 'mechanical') : (def?.category || '');
      const typeLabel = def?.label || o.type;
      const eqType = (o.typeId && typeof EquipTypes !== 'undefined') ? EquipTypes.getTypeById(o.typeId) : null;
      const manufacturer = o.manufacturer || eqType?.brand || '';
      const model = o.model || (eqType ? [eqType.code, eqType.model].filter(Boolean).join(' ') : '') || '';
      const dimensions = `${Math.round(o.w || 600)}×${Math.round(o.d || 1000)}×${Math.round(o.h || 2000)}`;
      const spec = _keyAttr(o);
      const unitKw = (typeof o.kw === 'number') ? o.kw : null; // 只有真的是 kW 的設備才有意義做小計
      const modNote = (eqType && typeof EquipTypes !== 'undefined' && EquipTypes.isInstanceModified(o)) ? '（已修改）' : '';
      const remark = [o.remark || '', modNote].filter(Boolean).join(' ');
      const key = [o.type, manufacturer, model, dimensions, spec, remark].join('|');
      if (!groups[key]) {
        groups[key] = { categoryLabel, typeLabel, manufacturer, model, dimensions, spec, unitKw, remark, qty: 0 };
        order.push(key);
      }
      groups[key].qty++;
    });
    return order.map(k => {
      const g = groups[k];
      return { ...g, subtotalKw: g.unitKw != null ? +(g.unitKw * g.qty).toFixed(1) : null };
    });
  }

  function _csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportBOM() {
    document.getElementById('export-modal')?.remove();
    const { m } = _summaryData();

    // 容量摘要區塊（P4-3）放在明細表格上方，Excel 開啟就能一眼看到關鍵容量數字
    const summaryRows = [
      ['容量摘要 Capacity Summary'],
      ['IT 總負載 (kW)', m.totalRackKw.toFixed(1)],
      ['空冷池容量 (kW)', m.totalAirCoolingKw.toFixed(0)],
      ['液冷池容量 (kW)', m.totalCduKw.toFixed(0)],
      ['二次側流量 (m³/h)', m.flowM3h.toFixed(1)],
      ['建議主幹管徑 (mm)', `Ø${m.pipeDia}`],
      ['CDU 備援評估', m.n1Status],
      ['UPS 總容量 (kVA)', m.totalUpsKva.toFixed(0)],
      [],
    ];

    const groups = _buildBomGroups();
    const mepGroups = buildMepBom();
    const rows = [
      ...summaryRows,
      ['分類', '類型', '廠牌', '型號', '尺寸 (W×D×H mm)', '規格', '數量', '單台功率(kW)', '小計(kW)', '備註'],
      ...groups.map(g => [g.categoryLabel, g.typeLabel, g.manufacturer, g.model, g.dimensions, g.spec, g.qty, g.unitKw ?? '', g.subtotalKw ?? '', g.remark]),
    ];
    if (mepGroups.length) {
      rows.push([], ['MEP 管線／橋架／母線統計'], ['類別', '系統', '規格尺寸', '段數', '總長度 (m)', '彎頭數', '連接設備數']);
      mepGroups.forEach(g => rows.push([g.kindLabel, g.sysLabel, g.spec, g.lines, g.lengthM, g.bends, g.connectedDevices]));
    }
    const csv = rows.map(r => r.map(_csvEscape).join(',')).join('\r\n');
    // 開頭加 BOM，Excel 開啟中文才不會亂碼
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${_safeName()}-BOM-${Date.now()}.csv`;
    a.click();
    Toast.show('設備清單 BOM 已匯出', 'success');
  }

  // V1.9f：穿牆套管清單（各樓層跑 AutoRoute.checkPiping 的 penetrations）
  // 套管尺寸不計算（無出處）；防火填塞屬消防範圍
  function exportSleeveList() {
    document.getElementById('export-modal')?.remove();
    if (typeof AutoRoute === 'undefined') { Toast.show('配管模組未載入，無法產生套管清單', 'warn'); return; }
    const state = App.getState();
    const objs = state.objects || [];
    const floors = [...new Set(objs.map(o => (o.floor == null ? 0 : o.floor)).map(String))].sort((a, b) => Number(a) - Number(b));
    const crit = state.extensions?.pipingCriteria || null;
    const list = [];
    floors.forEach(f => {
      const floorObjs = objs.filter(o => o.floor == null ? f === '0' : String(o.floor) === f);
      const res = AutoRoute.checkPiping(floorObjs, { criteria: crit });
      (res.penetrations || []).forEach(p => list.push({ floor: f, ...p }));
    });
    if (!list.length) { Toast.show('沒有管線穿牆', 'info'); return; }
    const rows = [
      ['穿牆套管清單 Wall Penetration Schedule'],
      ['編號', '樓層', '牆', '管線', '系統', 'DN', '管外徑 (mm)', '保溫厚 (mm)', '需容納外徑 (mm)', 'X (mm)', 'Y (mm)', '管中心高程 (mm)', '套管尺寸'],
      ...list.map((p, i) => [`SL-${String(i + 1).padStart(3, '0')}`, p.floor, p.wallLabel, p.pipeLabel, p.pipeType, p.dnMm ?? '',
        p.odMm, p.insMm || '⚠ 未填保溫（以裸管計）', p.needOdMm, p.x, p.y, p.z, '未計算（無出處，依案場規範）']),
      [],
      ['註 1：需容納外徑＝管外徑＋2×保溫厚；套管尺寸請依案場規範或設計準則決定。'],
      ['註 2：防火區劃牆的防火填塞請相關專業另行審查。'],
    ];
    const csv = rows.map(r => r.map(_csvEscape).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${_safeName()}-穿牆套管清單-${Date.now()}.csv`;
    a.click();
    Toast.show(`穿牆套管清單已匯出（${list.length} 處）`, 'success');
    return list;
  }

  function _bomTableHtml() {
    const groups = _buildBomGroups();
    const rows = groups.map(g => `
      <tr>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.categoryLabel)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.typeLabel)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.manufacturer)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.model)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.dimensions)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.spec)}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.qty}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.unitKw ?? ''}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.subtotalKw ?? ''}</td>
        <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.remark)}</td>
      </tr>`).join('');
    return `
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr style="background:#eee;">
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">分類</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">類型</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">廠牌</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">型號</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">尺寸 (mm)</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">規格</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">數量</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">單台(kW)</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">小計(kW)</th>
          <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">備註</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${(() => {
        const mepGroups = buildMepBom();
        if (!mepGroups.length) return '';
        const mRows = mepGroups.map(g => `
          <tr>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.kindLabel)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.sysLabel)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;">${escapeHtml(g.spec)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.lines}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.lengthM.toFixed(2)}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.bends}</td>
            <td style="border:1px solid #ccc;padding:5px 7px;text-align:right;">${g.connectedDevices}</td>
          </tr>`).join('');
        return `<h3 style="margin:14px 0 6px;font-size:12px;">MEP 管線／橋架／母線統計</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:#eee;">
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">類別</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">系統</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:left;">規格尺寸</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">條數</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">總長度 (m)</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">彎頭數</th>
              <th style="border:1px solid #ccc;padding:5px 7px;text-align:right;">連接設備數</th>
            </tr></thead>
            <tbody>${mRows}</tbody>
          </table>`;
      })()}`;
  }

  function _summaryRowsHtmlPrint() {
    const { scene, m, areaM2, powerDensity } = _summaryData();
    const rows = [
      ['場景', `${scene.label}（${(scene.lengthMm / 1000).toFixed(1)}m × ${(scene.widthMm / 1000).toFixed(1)}m，${areaM2.toFixed(1)} m²）`],
      ['機架 Rack', `${m.racks.length} 座，總 IT 負載 ${m.totalRackKw.toFixed(1)} kW`],
      ['液冷池容量', `${m.totalCduKw.toFixed(0)} kW（${m.cdus.length} 台 CDU，負載 ${m.liquidLoadKw.toFixed(1)} kW）`],
      ['空冷池容量', `${m.totalAirCoolingKw.toFixed(0)} kW（CRAC+Fanwall+Sidecar，負載 ${m.airLoadKw.toFixed(1)} kW）`],
      ['UPS', `${m.upsList.length} 台，總容量 ${m.totalUpsKva.toFixed(0)} kVA`],
      ['二次側流量', `${m.flowM3h.toFixed(1)} m³/h，建議主幹管徑 Ø${m.pipeDia}mm`],
      ['功率密度', `${powerDensity.toFixed(2)} kW/m²`],
      ['N+1 備援評估', m.n1Status],
    ];
    return rows.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#555;">${k}</td><td style="padding:3px 0;font-weight:600;">${v}</td></tr>`).join('');
  }

  // 從房間尺寸挑一個「畫得下」的標準比例，優先選細節較多（分母較小）的比例
  function _pickStandardScale(lengthMm, widthMm) {
    const usableWmm = 380, usableHmm = 220; // A3 橫向扣掉邊界與標題欄後，保守估計的可用繪圖區（紙上 mm）
    const scales = [50, 100, 200, 500, 1000];
    for (const n of scales) {
      if (lengthMm / n <= usableWmm && widthMm / n <= usableHmm) return n;
    }
    return scales[scales.length - 1];
  }

  // 繪製者姓名：讀 localStorage 偏好，第一次匯出時詢問一次並記住
  async function _getDrafterName() {
    let name = localStorage.getItem('dctwin:drafterName');
    if (name === null) {
      const v = await Dialog.form({ title: '繪製者姓名', message: '會顯示在圖框上，只問這一次。', fields: [{ key: 'n', label: '姓名', value: '' }] });
      name = v ? v.n : '';
      localStorage.setItem('dctwin:drafterName', name);
    }
    return name;
  }

  // ── PDF：組一個獨立可列印頁面，交給瀏覽器原生列印/另存 PDF ────────
  async function exportPDF() {
    document.getElementById('export-modal')?.remove();
    const canvas = _renderSceneToCanvas();
    const pngDataUrl = canvas.toDataURL('image/png');
    const scene = App.getScene();
    const title = _safeName();
    const scaleN = _pickStandardScale(scene.lengthMm, scene.widthMm);
    const drafter = await _getDrafterName();
    const printWmm = (scene.lengthMm / scaleN).toFixed(1);
    const printHmm = (scene.widthMm / scaleN).toFixed(1);
    const scaleBarMm = (5000 / scaleN).toFixed(2); // 比例尺：畫一段代表 5 公尺的橫線

    const win = window.open('', '_blank');
    if (!win) {
      Toast.show('瀏覽器阻擋了彈出視窗，請允許彈出視窗後再試一次（PDF 匯出需要開新分頁列印）。', 'warn');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)} - Layout Report</title>
      <style>
        @page { size: A3 landscape; margin: 10mm; }
        body { font-family: -apple-system, "Microsoft JhengHei", "PingFang TC", sans-serif; color:#111; padding: 0; }
        .frame { border: 1.5pt solid #000; padding: 8mm; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        h3 { font-size: 13px; margin: 20px 0 8px; border-bottom: 2px solid #333; padding-bottom: 4px; }
        .meta { font-size: 10px; color: #666; margin-bottom: 12px; }
        table { margin-top: 4px; }
        .drawing-wrap { text-align: center; margin: 8mm 0; }
        .drawing-wrap img { width: ${printWmm}mm; height: ${printHmm}mm; border: 1px solid #999; }
        .scalebar { display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 9px; margin-top: 6px; }
        .scalebar .bar { width: ${scaleBarMm}mm; height: 5px; border: 1px solid #000;
          background: repeating-linear-gradient(90deg, #000 0, #000 12.5%, #fff 12.5%, #fff 25%); }
        .print-note { font-size: 8px; color: #900; margin-top: 3mm; }
        .titleblock { display: flex; justify-content: space-between; border-top: 1.5pt solid #000; margin-top: 8mm; padding-top: 4mm; font-size: 10px; }
        .titleblock > div { flex: 1; }
        @media print { body { padding: 0; } }
      </style>
      </head><body>
        <div class="frame">
          <h1>${escapeHtml(title)} — 資料中心佈局圖 Layout Drawing</h1>
          <div class="meta">產生時間：${new Date().toLocaleString()}</div>
          <h3>Layout Summary</h3>
          <table>${_summaryRowsHtmlPrint()}</table>
          <h3>平面配置圖</h3>
          <div class="drawing-wrap">
            <img src="${pngDataUrl}">
            <div class="scalebar"><span>0</span><div class="bar"></div><span>5 m　｜　比例 Scale 1:${scaleN}</span></div>
            <div class="print-note">＊列印時請將比例設為「100%／實際大小」，不要勾選「配合頁面」，圖面才會是正確比例 1:${scaleN}。</div>
          </div>
          <h3>設備清單 Bill of Materials</h3>
          ${_bomTableHtml()}
          ${_summaryData().m.rooms.length ? `<h3>房間明細 Room Detail</h3>${_roomTableHtml()}` : ''}
          <div class="titleblock">
            <div><b>專案 Project</b><br>${escapeHtml(title)}</div>
            <div><b>日期 Date</b><br>${new Date().toLocaleDateString()}</div>
            <div><b>比例 Scale</b><br>1:${scaleN}</div>
            <div><b>繪製者 Drafter</b><br>${escapeHtml(drafter || '—')}</div>
          </div>
        </div>
      </body></html>`);
    win.document.close();
    const doPrint = () => { try { win.focus(); win.print(); } catch (e) { /* 使用者可能已經關掉分頁 */ } };
    win.onload = doPrint;
    setTimeout(doPrint, 400); // 保險：部分瀏覽器 document.write 後 onload 不會觸發
  }

  // ══════════════════════════════════════════════════
  //  匯出選單 Modal
  // ══════════════════════════════════════════════════
  function open() {
    const existing = document.getElementById('export-modal');
    if (existing) existing.remove();

    const btnStyle = 'display:flex;align-items:center;gap:10px;padding:11px 14px;background:#2a2b2c;' +
      'color:#d6d6d6;border:1px solid #3c3d3e;border-radius:8px;font-size:13px;font-weight:600;' +
      'cursor:pointer;text-align:left;width:100%;';

    const modal = document.createElement('div');
    modal.id = 'export-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:400px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
              <i class="ph-fill ph-export" style="color:#4fa3cb;font-size:18px;"></i>
            </div>
            <div style="font-size:15px;font-weight:800;color:#e6e6e6;" data-i18n="export.menuTitle">匯出 Export</div>
          </div>
          <button onclick="document.getElementById('export-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;">
            <i class="ph ph-x"></i>
          </button>
        </div>
        <div style="padding:16px 24px;display:flex;flex-direction:column;gap:8px;">
          <button onclick="Dxf.download(); document.getElementById('export-modal').remove();" style="${btnStyle}"><i class="ph ph-file-code"></i> <span data-i18n="export.dxf">DXF 平面圖（CAD，可用 AutoCAD 開啟）</span></button>
          <button onclick="IfcExport.download(); document.getElementById('export-modal').remove();" style="${btnStyle}"><i class="ph ph-cube"></i> <span>IFC2X3 3D BIM 模型（.ifc，可用 Revit 開啟）</span></button>
          <button onclick="Export.exportPNG()" style="${btnStyle}"><i class="ph ph-image"></i> <span data-i18n="export.png">平面圖 PNG</span></button>
          <button onclick="Export.exportPDF()" style="${btnStyle}"><i class="ph ph-file-pdf"></i> <span data-i18n="export.pdf">完整報告 PDF（平面圖＋摘要＋BOM）</span></button>
          <button onclick="Export.exportBOM()" style="${btnStyle}"><i class="ph ph-table"></i> <span data-i18n="export.bom">設備清單 BOM (CSV)</span></button>
          <button onclick="Export.exportSleeveList()" style="${btnStyle}"><i class="ph ph-table"></i> <span>穿牆套管清單 (CSV)</span></button>
          <button onclick="Export.showSummary()" style="${btnStyle}"><i class="ph ph-clipboard-text"></i> <span data-i18n="export.summary">檢視 Layout Summary</span></button>
          <button onclick="ProjectManager.exportProject(); document.getElementById('export-modal').remove();" style="${btnStyle}"><i class="ph ph-brackets-curly"></i> <span data-i18n="export.json">專案 JSON</span></button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    I18n.applyToDom();
  }

  return { open, exportPNG, exportPDF, exportBOM, exportSleeveList, showSummary, buildMepBom };

})();
