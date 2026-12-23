// ── 迴路表與配管準則範本 UX（V1.9c Phase 2）──────────────────────────────────
// 規則：準則採「範本 + 使用者覆蓋 + 自動判斷」，每項附出處標籤（範本出處 / 自動 / 使用者 / ⚠ 缺）。
(function (root) {
  'use strict';

  const GENERIC_PRESET = {
    schema: 'aidc-piping-criteria-preset',
    version: 1,
    name: '通用（無數值）',
    confidential: false,
    note: '內建空白範本：所有設計準則留空，請載入案場範本 JSON 或手動覆蓋。',
    loops: {
      TCS: { fluid: 'pg25', supplyC: null, returnC: null, unitFlowLpmPerKw: null, maxFrictionPaM: null, velocityTiers: [], _src: {} },
      HTFW: { fluid: 'water', supplyC: null, returnC: null, maxFrictionPaM: null, velocityTiers: [], _src: {} },
      MTFW: { fluid: 'water', supplyC: null, returnC: null, maxFrictionPaM: null, velocityTiers: [], _src: {} },
    },
    notSpecified: ['保溫厚度', '管與管／管與設備淨距', '各系統安裝高程', 'PG25 物性（密度／黏度／比熱）'],
  };

  function defaultCriteria() {
    return {
      presetName: GENERIC_PRESET.name,
      preset: structuredClone(GENERIC_PRESET),
      overrides: {},
      routingLayer: 'ceiling',
      elevations: { tcs_s: null, tcs_r: null, htfw_s: null, htfw_r: null, mtfw_s: null, mtfw_r: null, cdws: null, cdwr: null },
      clearances: { pipeToPipeMm: null, pipeToEquipMm: null, pipeToHacMm: null },
      insulationMm: { tcs: null, htfw: null, mtfw: null, cw: null },
      tcsUnitFlowLpmPerKw: null,
      maxFrictionPaM: null,
      velocityTiers: [],
      fluidProps: { pg25: { rhoKgM3: null, nuM2s: null, cpKjKgK: null } },
      decisions: [],
    };
  }

  function applyPresetToCriteria(presetJson, existingCrit) {
    const p = typeof presetJson === 'string' ? JSON.parse(presetJson) : presetJson;
    if (!p || p.schema !== 'aidc-piping-criteria-preset' || !p.loops) {
      throw new Error('無效的準則範本 JSON（缺少 schema: aidc-piping-criteria-preset 或 loops）');
    }
    const c = normalizeCriteria(existingCrit);
    c.presetName = p.name || '自訂範本';
    c.preset = structuredClone(p);
    const tcs = p.loops.TCS || {};
    if (c.overrides.tcsUnitFlowLpmPerKw == null && tcs.unitFlowLpmPerKw != null) c.tcsUnitFlowLpmPerKw = tcs.unitFlowLpmPerKw;
    if (c.overrides.maxFrictionPaM == null && tcs.maxFrictionPaM != null) c.maxFrictionPaM = tcs.maxFrictionPaM;
    if (!c.overrides.velocityTiers && Array.isArray(tcs.velocityTiers)) c.velocityTiers = tcs.velocityTiers.map(t => ({ ...t }));
    return c;
  }

  function normalizeCriteria(raw) {
    const base = defaultCriteria();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.presetName) base.presetName = raw.presetName;
    if (raw.preset) base.preset = structuredClone(raw.preset);
    if (raw.overrides) base.overrides = { ...raw.overrides };
    if (raw.routingLayer === 'subfloor' || raw.routingLayer === 'ceiling') base.routingLayer = raw.routingLayer;
    if (raw.elevations) Object.assign(base.elevations, raw.elevations);
    if (raw.clearances) Object.assign(base.clearances, raw.clearances);
    if (raw.insulationMm) Object.assign(base.insulationMm, raw.insulationMm);
    if (raw.tcsUnitFlowLpmPerKw != null) base.tcsUnitFlowLpmPerKw = raw.tcsUnitFlowLpmPerKw;
    if (raw.maxFrictionPaM != null) base.maxFrictionPaM = raw.maxFrictionPaM;
    if (Array.isArray(raw.velocityTiers)) base.velocityTiers = raw.velocityTiers.map(t => ({ ...t }));
    if (raw.fluidProps?.pg25) Object.assign(base.fluidProps.pg25, raw.fluidProps.pg25);
    const FluidApi = root.FluidProps || (typeof require === 'function' ? require('./fluid_props.js') : null);
    if (FluidApi && !(Number(base.fluidProps.pg25.rhoKgM3) > 0)) {
      const tcs = base.preset?.loops?.TCS || {};
      const avgT = (Number(tcs.supplyC) > 0 && Number(tcs.returnC) > 0) ? (Number(tcs.supplyC) + Number(tcs.returnC)) / 2 : 30;
      const fp = FluidApi.getPg25(avgT);
      if (fp.ok) {
        base.fluidProps.pg25 = { rhoKgM3: fp.rhoKgM3, nuM2s: fp.nuM2s, cpKjKgK: fp.cpKjKgK, source: fp.source };
      }
    }
    if (Array.isArray(raw.decisions)) base.decisions = raw.decisions.map(d => ({ ...d }));
    return base;
  }

  function rawLayerTag(crit) {
    return crit && crit.routingLayer === 'subfloor' ? '使用者' : '預設';
  }

  function summarizeCriteria(crit) {
    const c = normalizeCriteria(crit);
    const tcs = c.preset?.loops?.TCS || {};
    const src = tcs._src || {};
    const rows = [
      { key: 'tcsUnitFlowLpmPerKw', label: 'TCS 單位流量 (LPM/kW)', val: c.tcsUnitFlowLpmPerKw, tag: c.overrides.tcsUnitFlowLpmPerKw ? '使用者' : (src.unitFlowLpmPerKw || '⚠ 缺') },
      { key: 'maxFrictionPaM', label: '最大比摩阻 (Pa/m)', val: c.maxFrictionPaM, tag: c.overrides.maxFrictionPaM ? '使用者' : (src.maxFrictionPaM || '⚠ 缺') },
      { key: 'velocityTiers', label: '流速分級', val: c.velocityTiers.length ? `${c.velocityTiers.length} 級` : null, tag: c.overrides.velocityTiers ? '使用者' : (src.velocityTiers || '⚠ 缺') },
      { key: 'routingLayer', label: '配管空間層別', val: c.routingLayer === 'subfloor' ? '高架地板下' : '天花板上', tag: rawLayerTag(crit) },
      { key: 'elevations.tcs_s', label: 'TCS 供水高程 (mm)', val: c.elevations.tcs_s, tag: c.elevations.tcs_s ? '使用者' : '自動' },
      { key: 'elevations.tcs_r', label: 'TCS 回水高程 (mm)', val: c.elevations.tcs_r, tag: c.elevations.tcs_r ? '使用者' : '自動' },
      { key: 'pg25.rho', label: 'PG25 密度 (kg/m³)', val: c.fluidProps.pg25.rhoKgM3, tag: c.fluidProps.pg25.source ? 'DOWFROST TDS' : (c.fluidProps.pg25.rhoKgM3 ? '使用者' : '⚠ 缺') },
      { key: 'pg25.nu', label: 'PG25 運動黏度 (m²/s)', val: c.fluidProps.pg25.nuM2s, tag: c.fluidProps.pg25.source ? 'DOWFROST TDS' : (c.fluidProps.pg25.nuM2s ? '使用者' : '⚠ 缺') },
      { key: 'pg25.cp', label: 'PG25 比熱 (kJ/kg·K)', val: c.fluidProps.pg25.cpKjKgK, tag: c.fluidProps.pg25.source ? 'DOWFROST TDS' : (c.fluidProps.pg25.cpKjKgK ? '使用者' : '⚠ 缺') },
    ];
    const pgCount = [c.fluidProps.pg25.rhoKgM3, c.fluidProps.pg25.nuM2s, c.fluidProps.pg25.cpKjKgK].filter(x => Number(x) > 0).length;
    const ruleCount = [c.tcsUnitFlowLpmPerKw, c.maxFrictionPaM, c.velocityTiers.length > 0 ? 1 : null].filter(Boolean).length;
    return { presetName: c.presetName, rows, pgCount, ruleCount, notSpecified: c.preset?.notSpecified || [] };
  }

  function checkCriteriaReadiness(criteria, loopType) {
    const c = normalizeCriteria(criteria);
    const missing = [];
    const lt = String(loopType || 'TCS').toUpperCase();
    if (lt === 'TCS') {
      if (!(Number(c.tcsUnitFlowLpmPerKw) > 0)) missing.push('TCS 單位流量 (LPM/kW)');
      if (!(Number(c.maxFrictionPaM) > 0)) missing.push('最大比摩阻 (Pa/m)');
      if (!(Number(c.fluidProps.pg25.rhoKgM3) > 0)) missing.push('PG25 密度 (kg/m³)');
      if (!(Number(c.fluidProps.pg25.nuM2s) > 0)) missing.push('PG25 運動黏度 (m²/s)');
      if (!(Number(c.fluidProps.pg25.cpKjKgK) > 0)) missing.push('PG25 比熱 (kJ/kg·K)');
    } else if (lt === 'HTFW' || lt === 'MTFW') {
      if (!(Number(c.maxFrictionPaM) > 0)) missing.push('最大比摩阻 (Pa/m)');
    }
    return { ok: missing.length === 0, missing };
  }

  function createLoop(opts) {
    const o = opts || {};
    const loopType = String(o.loopType || 'TCS').toUpperCase();
    return {
      id: o.id || `loop_${Math.random().toString(36).slice(2, 8)}`,
      name: o.name || `${loopType}-Loop`,
      loopType,
      fluid: o.fluid || (loopType === 'TCS' ? 'pg25' : 'water'),
      floor: o.floor ?? 0,
      sourceIds: Array.isArray(o.sourceIds) ? [...o.sourceIds] : [],
      targetIds: Array.isArray(o.targetIds) ? [...o.targetIds] : [],
      hacIds: Array.isArray(o.hacIds) ? [...o.hacIds] : [],
      riserPos: o.riserPos || null,
    };
  }

  function validateLoop(loop, objects) {
    const errors = [];
    if (!loop) return { ok: false, errors: ['迴路為空'] };
    const byId = new Map((objects || []).map(o => [String(o.id), o]));
    if (!loop.sourceIds?.length) errors.push(`迴路「${loop.name}」缺少熱源設備`);
    if (!loop.targetIds?.length) errors.push(`迴路「${loop.name}」缺少用戶設備`);
    (loop.targetIds || []).forEach(id => {
      const eq = byId.get(String(id));
      if (!eq) { errors.push(`找不到用戶設備 ${id}`); return; }
      if (eq.type === 'rack' && eq.cooling === 'air') errors.push(`機櫃 ${eq.label || eq.id} 為氣冷，不應加入 ${loop.loopType} 液冷迴路`);
      if (eq.type === 'rack' && !(Number(eq.kw) > 0)) errors.push(`機櫃 ${eq.label || eq.id} 缺少 MaxP kW`);
    });
    return { ok: errors.length === 0, errors };
  }

  function openSummaryCard(onStart) {
    if (typeof document === 'undefined' || typeof App === 'undefined') return;
    const st = App.getState();
    const sum = summarizeCriteria(st.extensions?.pipingCriteria);
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,0.72);display:flex;align-items:center;justify-content:center;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;width:min(480px,92vw);padding:16px;display:flex;flex-direction:column;gap:12px;font-size:12px;';
    box.innerHTML = `
      <div style="font-weight:600;font-size:14px;">自動配管準備摘要</div>
      <div style="padding:10px;background:#020617;border:1px solid #1e293b;border-radius:6px;line-height:1.7;">
        <div><strong>範本</strong>：${sum.presetName}</div>
        <div>① <strong>文件準則</strong>：${sum.ruleCount}/3 項已載入</div>
        <div>② <strong>配置決定</strong>：高程／間距／分組由引擎依幾何自動判斷並寫入理由</div>
        <div>③ <strong>查表物性（PG25）</strong>：${sum.pgCount}/3 項 ${sum.pgCount < 3 ? '<span style="color:#fbbf24;">⚠ 缺項時僅產生拓樸，不計算管徑</span>' : '✓'}</div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button id="sc-adj" style="padding:6px 12px;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;cursor:pointer;">調整準則</button>
        <button id="sc-go" style="padding:6px 14px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">開始配管</button>
      </div>`;
    ov.appendChild(box);
    document.body.appendChild(ov);
    box.querySelector('#sc-adj').onclick = () => { ov.remove(); openDialog(); };
    box.querySelector('#sc-go').onclick = () => { ov.remove(); if (onStart) onStart(); };
  }

  function openDialog() {
    if (typeof document === 'undefined' || typeof App === 'undefined') return;
    const st = App.getState();
    if (!st.extensions) st.extensions = {};
    let crit = normalizeCriteria(st.extensions.pipingCriteria);

    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,0.78);display:flex;align-items:center;justify-content:center;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;width:min(760px,94vw);max-height:88vh;display:flex;flex-direction:column;';

    function renderBox() {
      const sum = summarizeCriteria(crit);
      const rowsHtml = sum.rows.map(r => {
        const badgeCol = r.tag === '⚠ 缺' ? '#7f1d1d' : (r.tag === '自動' ? '#1e3a8a' : (r.tag === '使用者' ? '#065f46' : '#334155'));
        return `<tr style="border-bottom:1px solid #1e293b;">
          <td style="padding:5px;">${r.label}</td>
          <td style="padding:5px;text-align:right;color:#38bdf8;">${r.val ?? '—'}</td>
          <td style="padding:5px;"><span style="padding:1px 6px;border-radius:3px;font-size:10px;background:${badgeCol};color:#f8fafc;">${r.tag}</span></td>
        </tr>`;
      }).join('');

      box.innerHTML = `
        <div style="padding:12px 16px;border-bottom:1px solid #1e293b;font-weight:600;font-size:14px;display:flex;justify-content:space-between;align-items:center;">
          <span>配管準則（範本：${sum.presetName}）</span>
          <div style="display:flex;gap:6px;">
            <button id="pc-load-btn" style="padding:4px 10px;background:#0f766e;color:#fff;border:none;border-radius:5px;cursor:pointer;font-size:11px;">載入範本 JSON</button>
            <input id="pc-load-inp" type="file" accept=".json" style="display:none;">
          </div>
        </div>
        <div style="padding:14px 16px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div style="display:flex;align-items:center;gap:10px;padding:6px 8px;background:#1e293b;border-radius:6px;">
            <span style="color:#cbd5e1;font-weight:600;">配管空間層別：</span>
            <select id="pc-routing-layer" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 8px;font-size:12px;">
              <option value="ceiling" ${crit.routingLayer !== 'subfloor' ? 'selected' : ''}>天花板上</option>
              <option value="subfloor" ${crit.routingLayer === 'subfloor' ? 'selected' : ''}>高架地板下</option>
            </select>
          </div>
          <div style="color:#94a3b8;font-size:11px;">淨距：管外緣（含保溫）到旁邊設備或管線的最小距離。高程與淨距若標示「自動」，執行時將依現場幾何推算並列出理由。</div>
          <table style="width:100%;border-collapse:collapse;">
            <thead><tr style="border-bottom:1px solid #334155;color:#94a3b8;text-align:left;"><th style="padding:5px;">項目</th><th style="padding:5px;text-align:right;">數值</th><th style="padding:5px;">出處</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${sum.notSpecified.length ? `<div style="padding:8px;background:#020617;border:1px solid #334155;border-radius:6px;font-size:11px;color:#fbbf24;">範本未規定（須查表或由引擎/AI 判斷）：${sum.notSpecified.join('、')}</div>` : ''}
        </div>
        <div style="padding:10px 16px;border-top:1px solid #1e293b;display:flex;justify-content:flex-end;gap:8px;">
          <button id="pc-save" style="padding:6px 14px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600;">套用並關閉</button>
          <button id="pc-cancel" style="padding:6px 14px;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;cursor:pointer;font-size:12px;">取消</button>
        </div>`;

      box.querySelector('#pc-routing-layer').onchange = e => { crit.routingLayer = e.target.value; renderBox(); };
      box.querySelector('#pc-cancel').onclick = () => ov.remove();
      box.querySelector('#pc-save').onclick = () => {
        st.extensions.pipingCriteria = crit;
        if (typeof History !== 'undefined' && History.push) History.push(st);
        if (typeof Toast !== 'undefined') Toast.show(`已套用準則範本：${crit.presetName}`, 'info');
        ov.remove();
      };
      box.querySelector('#pc-load-btn').onclick = () => box.querySelector('#pc-load-inp').click();
      box.querySelector('#pc-load-inp').onchange = e => {
        const f = e.target.files?.[0];
        if (!f) return;
        f.text().then(txt => { crit = applyPresetToCriteria(txt, crit); renderBox(); })
          .catch(err => Toast?.show('載入範本失敗：' + err.message, 'error'));
      };
    }

    ov.appendChild(box);
    document.body.appendChild(ov);
    renderBox();
  }

  const PipingLoops = {
    GENERIC_PRESET,
    defaultCriteria,
    applyPresetToCriteria,
    normalizeCriteria,
    summarizeCriteria,
    checkCriteriaReadiness,
    createLoop,
    validateLoop,
    openSummaryCard,
    openDialog,
  };

  root.PipingLoops = PipingLoops;
  if (typeof module !== 'undefined' && module.exports) module.exports = PipingLoops;
})(typeof window !== 'undefined' ? window : globalThis);
