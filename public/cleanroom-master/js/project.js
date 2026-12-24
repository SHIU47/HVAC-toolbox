/* Cleanroom Master Pro — Project data model, migration, autosave, undo/redo */

/* ==========================================================================
   SECTION 3: STATE & MIGRATION & AUTOSAVE
   ========================================================================== */
const DEFAULT_PROJECT = {
  schema: 10,
  meta: {
    projectName: '半導體 12 吋晶圓廠建廠工程 (Fab P1)',
    projectNo: 'FAB-P1-2026',
    docNo: 'CR-CALC-001',
    rev: 'B',
    client: '台積先進半導體股份有限公司',
    engineer: 'HVAC Lead Engineer',
    checker: 'HVAC Principal',
    date: '2026-10-26',
    notes: 'Cleanroom Master Pro v10 潔淨室熱流與微環境動力計算'
  },
  basis: {
    altitude_m: 0,
    oa: { db: 35.0, wb: 28.5 },
    room: { t: 23.0, rh: 45 },
    chw: {
      mt: { s: 13.0, r: 18.0, dt: 5.0 },
      lt: { s: 6.0, r: 12.0, dt: 6.0 }
    },
    pcw: { s: 18.0, r: 23.0, dt: 5.0 },
    air: { rho: 1.20, cp: 1.005, auto: false },
    mauSafety: 1.20,
    criteria: {
      dpMargin: 1.5,
      dtCoilMax: 4.0,
      approachMin: 3.0,
      retVfloor: 1.5,
      retVwall: 2.5,
      udfV: [0.36, 0.54]
    },
    isoGuideline: {
      '5': { achMin: 240, achMax: 480, covMin: 80, source: 'IEST-RP-CC012 (guideline)', regime: 'UDF' },
      '6': { achMin: 70,  achMax: 160, covMin: 40, source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' },
      '7': { achMin: 30,  achMax: 70,  covMin: 15, source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' },
      '8': { achMin: 10,  achMax: 25,  covMin: 5,  source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' }
    }
  },
  rooms: [
    {
      id: 'r1',
      name: '01. 黃光區 (Photo Bay)',
      group: 'L1 Fab',
      isoGrade: '5',
      flowRegime: 'UDF',
      area: 300,
      height: 3.5,
      mauTarget: 1.2,
      env: { tReturn: 23.5, tSupplySet: 21.5, rh: 45, chws: 13.0 },
      tempIn: 23.5, tempOut: 21.5, rh: 45, chwsTemp: 13.0,
      unitHeat: 0.15,
      ffuQty: 180,
      ffuV: 0.40,
      ffuSize: '1.44',
      ffuCustomArea: 1.44,
      ffuPower: 350,
      heatMode: 'detail',
      quickHeatDensity: 0.3,
      returnArea: 70.0,
      returnType: 'floor',
      returnPerf: 20,
      dccList: [{ id: 'd1_1', length: 1.2, width: 1.2, v: 2.5, count: 16, vendorCapacity_kW: 0 }],
      tools: [
        { id: 't1_1', name: 'ASML Litho Stepper (曝光機)', power_kW: 15.0, diversity: 1.0, toAir: 1.0, toPCW: 0.0, toExh: 0.0, exhaust_CMH: 1500, exhType: 'GEX', qty: 3, heat: 15.0, exhaust: 1500, isLegacyTool: true },
        { id: 't1_2', name: 'Track Coater & Dev (塗膠顯影機)', power_kW: 8.0, diversity: 1.0, toAir: 1.0, toPCW: 0.0, toExh: 0.0, exhaust_CMH: 3000, exhType: 'SEX', qty: 2, heat: 8.0, exhaust: 3000, isLegacyTool: true }
      ],
      note: '微影曝光黃光區，採 ISO 5 單向流 (UDF) 格柵地板下回風設計。中溫冰水 (13.0°C) 具備 2.1°C 露點安全裕度。'
    },
    {
      id: 'r2',
      name: '02. 乾蝕刻區 (Dry Etch Bay)',
      group: 'L1 Fab',
      isoGrade: '6',
      flowRegime: 'NUDF',
      area: 250,
      height: 3.2,
      mauTarget: 1.5,
      env: { tReturn: 23.0, tSupplySet: 20.5, rh: 45, chws: 13.0 },
      tempIn: 23.0, tempOut: 20.5, rh: 45, chwsTemp: 13.0,
      unitHeat: 0.15,
      ffuQty: 80,
      ffuV: 0.45,
      ffuSize: '1.44',
      ffuCustomArea: 1.44,
      ffuPower: 350,
      heatMode: 'detail',
      quickHeatDensity: 0.3,
      returnArea: 35.0,
      returnType: 'floor',
      returnPerf: 25,
      dccList: [{ id: 'd2_1', length: 1.2, width: 1.2, v: 2.5, count: 12, vendorCapacity_kW: 0 }],
      tools: [
        { id: 't2_1', name: 'Dry Etcher (乾式蝕刻機)', power_kW: 20.0, diversity: 0.9, toAir: 0.2, toPCW: 0.7, toExh: 0.1, exhaust_CMH: 4000, exhType: 'AEX', qty: 3, heat: 20.0, exhaust: 4000 }
      ],
      note: '乾蝕刻高發熱區，設有專用 AEX 酸性排氣與製程冷卻水 (PCW) 散熱。'
    },
    {
      id: 'r3',
      name: '03. 薄膜沉積區 (Thin Film PVD/CVD)',
      group: 'L1 Fab',
      isoGrade: '6',
      flowRegime: 'NUDF',
      area: 280,
      height: 3.5,
      mauTarget: 1.5,
      env: { tReturn: 23.0, tSupplySet: 20.5, rh: 45, chws: 13.0 },
      tempIn: 23.0, tempOut: 20.5, rh: 45, chwsTemp: 13.0,
      unitHeat: 0.18,
      ffuQty: 90,
      ffuV: 0.42,
      ffuSize: '1.44',
      ffuCustomArea: 1.44,
      ffuPower: 350,
      heatMode: 'detail',
      quickHeatDensity: 0.3,
      returnArea: 40.0,
      returnType: 'floor',
      returnPerf: 25,
      dccList: [{ id: 'd3_1', length: 1.2, width: 1.2, v: 2.5, count: 14, vendorCapacity_kW: 0 }],
      tools: [
        { id: 't3_1', name: 'PECVD (電漿增強薄膜沉積)', power_kW: 25.0, diversity: 0.9, toAir: 0.15, toPCW: 0.75, toExh: 0.1, exhaust_CMH: 3500, exhType: 'SEX', qty: 3, heat: 25.0, exhaust: 3500 }
      ],
      note: '薄膜製程區，熱負荷主要由製程冷卻水帶走。'
    },
    {
      id: 'r4',
      name: '04. 人員更衣室與風淋通道 (Gowning / Air Shower)',
      group: 'Support',
      isoGrade: '7',
      flowRegime: 'NUDF',
      area: 80,
      height: 2.8,
      mauTarget: 2.0,
      env: { tReturn: 24.0, tSupplySet: 22.0, rh: 50, chws: 13.0 },
      tempIn: 24.0, tempOut: 22.0, rh: 50, chwsTemp: 13.0,
      unitHeat: 0.10,
      ffuQty: 18,
      ffuV: 0.38,
      ffuSize: '1.44',
      ffuCustomArea: 1.44,
      ffuPower: 350,
      heatMode: 'detail',
      quickHeatDensity: 0.25,
      returnArea: 8.0,
      returnType: 'wall',
      returnPerf: 35,
      dccList: [{ id: 'd4_1', length: 1.2, width: 0.6, v: 2.2, count: 4, vendorCapacity_kW: 0 }],
      tools: [],
      note: '緩衝更衣區，維持相對正壓以防止未淨化空氣滲漏入生產區。'
    }
  ],
  activeId: 'r1'
};

function migrate(old) {
  if (!old || typeof old !== 'object') return JSON.parse(JSON.stringify(DEFAULT_PROJECT));
  
  const roomsRaw = Array.isArray(old.rooms) ? old.rooms : (Array.isArray(old) ? old : (DEFAULT_PROJECT.rooms));
  const basis = {
    ...DESIGN_DEFAULTS,
    ...(old.basis || {}),
    criteria: { ...CRITERIA, ...(old.basis?.criteria || {}) },
    isoGuideline: { ...CRITERIA.isoGuideline, ...(old.basis?.isoGuideline || {}) }
  };

  const meta = {
    ...DEFAULT_PROJECT.meta,
    rev: "A",
    ...(old.meta || {})
  };

  const rooms = roomsRaw.map((r, i) => {
    const tools = (r.tools || []).map((t, ti) => {
      const p = num(t.power_kW ?? t.heat, 0);
      const exh = num(t.exhaust_CMH ?? t.exhaust, 0);
      const hasPartition = t.toAir !== undefined || t.toPCW !== undefined || t.toExh !== undefined;
      const toAir = hasPartition ? num(t.toAir, 0.3) : 1.0;
      const toPCW = hasPartition ? num(t.toPCW, 0.6) : 0.0;
      const toExh = hasPartition ? num(t.toExh, 0.1) : 0.0;
      const isLegacy = !hasPartition;

      return {
        id: t.id || ('t_' + (i + 1) + '_' + (ti + 1)),
        name: t.name || '機台設備',
        power_kW: p,
        diversity: num(t.diversity, 1.0),
        toAir,
        toPCW,
        toExh,
        exhaust_CMH: exh,
        exhType: t.exhType || 'GEX',
        qty: num(t.qty, 1),
        heat: p,
        exhaust: exh,
        isLegacyTool: isLegacy
      };
    });

    const dcc = (r.dcc || r.dccList || []).map((d, di) => ({
      id: d.id || ('d_' + (i + 1) + '_' + (di + 1)),
      L: num(d.L ?? d.length, 1.2),
      W: num(d.W ?? d.width, 1.2),
      v: num(d.v, 2.5),
      qty: num(d.qty ?? d.count, 1),
      vendorCapacity_kW: num(d.vendorCapacity_kW, 0)
    }));

    const tin = num(r.env?.tReturn ?? r.tempIn, 23.5);
    const tout = num(r.env?.tSupplySet ?? r.tempOut, 21.5);
    const rh = num(r.env?.rh ?? r.rh, 45);
    const chws = num(r.env?.chws ?? r.chwsTemp, 13.0);

    const isoGrade = String(r.isoGrade || '7');
    const flowRegime = r.flowRegime || (isoGrade === '5' ? 'UDF' : 'NUDF');

    return {
      id: r.id || ('r' + (i + 1)),
      name: r.name || ('房間 ' + (i + 1)),
      group: r.group || 'L1 Fab',
      isoGrade,
      flowRegime,
      area: num(r.area, 100),
      height: num(r.height, 3.0),
      mauTarget: num(r.leak?.ach ?? r.mauTarget, 1.2),
      env: {
        tReturn: tin,
        tSupplySet: tout,
        rh,
        chws,
        mauSupplyT: num(r.env?.mauSupplyT, tin)
      },
      tempIn: tin,
      tempOut: tout,
      rh,
      chwsTemp: chws,
      leak: {
        method: r.leak?.method || 'ach',
        ach: num(r.leak?.ach ?? r.mauTarget, 1.2),
        cracks: r.leak?.cracks || []
      },
      people: {
        count: num(r.people?.count, 0),
        oaPerPerson: num(r.people?.oaPerPerson, 30),
        latentPerPerson: num(r.people?.latentPerPerson, 0.07)
      },
      heat: {
        mode: r.heat?.mode || r.heatMode || 'detail',
        bgDensity: num(r.heat?.bgDensity ?? r.unitHeat, 0.15),
        quickDensity: num(r.heat?.quickDensity ?? r.quickHeatDensity, 0.3)
      },
      heatMode: r.heat?.mode || r.heatMode || 'detail',
      unitHeat: num(r.heat?.bgDensity ?? r.unitHeat, 0.15),
      quickHeatDensity: num(r.heat?.quickDensity ?? r.quickHeatDensity, 0.3),
      ffu: {
        size: r.ffu?.size || r.ffuSize || '1.44',
        customArea: num(r.ffu?.customArea ?? r.ffuCustomArea, 1.44),
        effRatio: num(r.ffu?.effRatio, 1.0),
        qty: num(r.ffu?.qty ?? r.ffuQty, 10),
        v: num(r.ffu?.v ?? r.ffuV, 0.40),
        powerMode: r.ffu?.powerMode || 'input',
        power_W: num(r.ffu?.power_W ?? r.ffuPower, 350),
        dp_Pa: num(r.ffu?.dp_Pa, 250),
        eta: num(r.ffu?.eta, 0.55)
      },
      ffuQty: num(r.ffu?.qty ?? r.ffuQty, 10),
      ffuV: num(r.ffu?.v ?? r.ffuV, 0.40),
      ffuSize: r.ffu?.size || r.ffuSize || '1.44',
      ffuCustomArea: num(r.ffu?.customArea ?? r.ffuCustomArea, 1.44),
      ffuPower: num(r.ffu?.power_W ?? r.ffuPower, 350),
      dcc,
      dccList: dcc,
      ret: {
        type: r.ret?.type || r.returnType || 'floor',
        area: num(r.ret?.area ?? r.returnArea, 5.0),
        perf: num(r.ret?.perf ?? r.returnPerf, 25)
      },
      returnType: r.ret?.type || r.returnType || 'floor',
      returnArea: num(r.ret?.area ?? r.returnArea, 5.0),
      returnPerf: num(r.ret?.perf ?? r.returnPerf, 25),
      tools,
      note: r.note || ''
    };
  });

  return {
    schema: 10,
    meta,
    basis,
    rooms,
    activeId: old.activeId || (rooms[0] ? rooms[0].id : 'r1')
  };
}

function validateProjectSchema(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: '檔案內容非有效 JSON 格式 (Invalid JSON)' };
  }
  const rooms = Array.isArray(data.rooms) ? data.rooms : (Array.isArray(data) ? data : null);
  if (!rooms || rooms.length === 0) {
    return { valid: false, error: '缺少房間陣列或房間數量為 0 (No rooms array found)' };
  }
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.area === undefined && r.height === undefined) {
      return { valid: false, error: `房間 #${i+1} 缺少必要尺寸參數 (Missing area/height in room #${i+1})` };
    }
  }
  return { valid: true };
}

// ── AutoSave to LocalStorage ──
const AUTOSAVE_KEY = 'cleanroom_master_autosave_v10';

let _autoSaveTimer = null;

function triggerAutoSave() {
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
        timestamp: Date.now(),
        project
      }));
      const el = $('autoSaveStatus');
      if (el) {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        el.innerText = '已自動暫存 ' + timeStr;
      }
    } catch (e) {
      console.warn('AutoSave error:', e);
    }
  }, 600);
}

function checkAutoSave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved && saved.project && saved.timestamp) {
      const timeStr = new Date(saved.timestamp).toLocaleString();
      if (confirm(`偵測到上次自動暫存的專案資料 (${timeStr})，是否還原載入？\n(Restore auto-saved session?)`)) {
        project = migrate(saved.project);
        calcAll();
        showToast('已成功還原自動暫存的計算專案！');
      }
    }
  } catch (e) {
    console.warn('AutoSave restore error:', e);
  }
}

// Global project instance
let project = (function() {
  const pDataEl = document.getElementById('projectData');
  if (pDataEl && pDataEl.textContent.trim()) {
    try {
      return migrate(JSON.parse(pDataEl.textContent));
    } catch (e) {
      console.warn('Initial projectData parse error:', e);
    }
  }
  return JSON.parse(JSON.stringify(DEFAULT_PROJECT));
})();

const getRoom = () => project.rooms.find(r => r.id === project.activeId) || project.rooms[0];

/* ==========================================================================
   PHASE 3: HISTORY (UNDO/REDO), SHORTCUTS, TITLE BLOCK & SAFE MATH
   ========================================================================== */
const undoStack = [];

const redoStack = [];

const MAX_HISTORY = 50;

let _isHistoryAction = false;

function pushHistory() {
  if (_isHistoryAction) return;
  try {
    const snapshot = JSON.stringify(project);
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snapshot) return;
    undoStack.push(snapshot);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateUndoRedoButtons();
  } catch (e) {
    console.warn('History push failed:', e);
  }
}

function undo() {
  if (undoStack.length === 0) return;
  _isHistoryAction = true;
  try {
    const currentSnapshot = JSON.stringify(project);
    redoStack.push(currentSnapshot);
    const prevSnapshot = undoStack.pop();
    project = JSON.parse(prevSnapshot);
    calcAll();
    showToast('已復原 (Undo)');
  } finally {
    _isHistoryAction = false;
    updateUndoRedoButtons();
  }
}

function redo() {
  if (redoStack.length === 0) return;
  _isHistoryAction = true;
  try {
    const currentSnapshot = JSON.stringify(project);
    undoStack.push(currentSnapshot);
    const nextSnapshot = redoStack.pop();
    project = JSON.parse(nextSnapshot);
    calcAll();
    showToast('已重做 (Redo)');
  } finally {
    _isHistoryAction = false;
    updateUndoRedoButtons();
  }
}

function updateUndoRedoButtons() {
  const btnU = $('btnUndo');
  const btnR = $('btnRedo');
  if (btnU) btnU.disabled = (undoStack.length === 0);
  if (btnR) btnR.disabled = (redoStack.length === 0);
}
