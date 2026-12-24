// ── 佈局狀態（單一資料來源） ──────────────────────────────────────────
// 從 app.js 抽出。layout2d.js、section.js、history.js、project.js 都透過
// 這裡讀寫同一份 state，而不是各自持有複本。
//
// 選取狀態採用 selectedIds 陣列（而非單一 id），支援多選/群組與 CAD/BIM 參數流。

const state = {
  objects:      [],   // 所有設備物件
  selectedIds:  [],   // 選取的物件 id 陣列
  tool:         null, // 目前工具類型字串，null = 選取模式
  cut:          null, // 舊版單一剖線（V1.2 起只為相容保留；存檔時寫入目前剖面的線）
  sections:     [],   // V1.2：剖面清單 [{ id, name, desc, p1, p2, viewDepthMm, flip, hostId }]
  activeSectionId: null,
  currentFloor: 0,    // 目前編輯的樓層 id（對應 floors[].id）
  floors: [           // 樓層定義陣列
    { id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }
  ],
  // ── 工業級 CAD 輔助開關 ──
  cad: {
    grid: true,       // 顯示格線
    gridSnap: true,   // 格線吸附
    osnap: true,      // 智慧物件鎖點 (Endpoint, Midpoint, Center, Intersection, Connector)
    ortho: false,     // 正交鎖定 (F8)
    polar: true,      // 極座標追蹤 (45° 導引線)
    dynamicInput: true, // 動態尺寸 HUD
    sectionBox3d: false, // 3D 剖面箱開關
    snapModes: {
      endpoint: true,
      midpoint: true,
      center: true,
      intersection: true,
      connector: true,
    }
  }
};

// ── 重置（New / 換場景時呼叫） ────────────────────────────────────────
function resetState() {
  state.objects = [];
  state.selectedIds = [];
  state.tool = null;
  state.cut = null;
  state.sections = [];
  state.activeSectionId = null;
  state.currentFloor = 0;
  state.floors = [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
}

// ── 整批取代（Open / Import / Undo-Redo 時呼叫） ─────────────────────
function replaceAll(objects, cut = null, floors = null, currentFloor = null) {
  state.objects = Array.isArray(objects) ? structuredClone(objects) : [];
  state.cut = cut ? structuredClone(cut) : null;
  state.selectedIds = [];
  if (floors && Array.isArray(floors) && floors.length > 0) {
    state.floors = structuredClone(floors);
  }
  if (currentFloor != null) {
    state.currentFloor = currentFloor;
  }
}

// id 一律當字串比對（R0）：id 現在由 createObject() 產生時就是字串，但
// 舊存檔可能還是 Number，加上任何把 id 塞進 HTML 屬性再讀回來的路徑都會
// 途中被轉成字串——凡是比對 id 一律走這個函式，禁止裸 === 比較。
function sameId(a, b) { return String(a) === String(b); }

// ── 選取 ──────────────────────────────────────────────────────────────
function selectObject(id) {
  state.selectedIds = id ? [String(id)] : [];
}
// 多選（框選/群組展開後一次選取多個 id）
function selectObjects(ids) {
  state.selectedIds = (ids || []).map(id => String(id));
}
function clearSelection() {
  state.selectedIds = [];
}
// Shift/Ctrl-click：把單一 id 加入或移出目前選取
function toggleInSelection(id) {
  const strId = String(id);
  const idx = state.selectedIds.findIndex(sid => sameId(sid, strId));
  if (idx === -1) state.selectedIds.push(strId);
  else state.selectedIds.splice(idx, 1);
}
function getSelectedIds() { return state.selectedIds; }
function getPrimarySelected() { return state.selectedIds[0] ?? null; }
function isSelected(id) { return state.selectedIds.some(sid => sameId(sid, id)); }

function findObject(id) { return state.objects.find(o => sameId(o.id, id)) || null; }

function isObjectLocked(obj) {
  if (!obj) return false;
  if (obj.locked) return true;
  if (typeof App !== 'undefined' && App.getLayerState) {
    const layerState = App.getLayerState();
    const cat = (typeof getObjDef === 'function') ? getObjDef(obj.type)?.category : null;
    if (cat && layerState[cat]?.locked) return true;
  }
  return false;
}
