// ── 設計資料 Schema（Stage 0）───────────────────────────────────────────
// 定義 levels（高程分層）/ routes（分層路由）用到的系統枚舉、內建範本，
// 以及匯入時的資料驗證。純資料定義，不含任何 DOM / Three.js 邏輯。



// ── 資料驗證 ──────────────────────────────────────────────────────────
// 回傳 { ok: boolean, errors: string[] }。只檢查結構與型別，不檢查工程數值合理性
// （合理性檢查屬於 Stage 1 的即時衝突偵測範圍）。
function validateDesign(data) {
  const errors = [];

  if (!data || typeof data !== 'object') {
    return { ok: false, errors: ['資料不是有效的物件'] };
  }

  if (!data.scene || typeof data.scene !== 'object') {
    errors.push('缺少 scene 欄位');
  } else {
    if (typeof data.scene.type !== 'string') errors.push('scene.type 必須是字串');
    if (typeof data.scene.lengthMm !== 'number') errors.push('scene.lengthMm 必須是數字');
    if (typeof data.scene.widthMm !== 'number') errors.push('scene.widthMm 必須是數字');
  }

  if (!Array.isArray(data.objects)) {
    errors.push('objects 必須是陣列');
  } else {
    data.objects.forEach((o, i) => {
      if (!o || typeof o !== 'object') { errors.push(`objects[${i}] 不是物件`); return; }
      if (typeof o.id === 'undefined') errors.push(`objects[${i}] 缺少 id`);
      if (typeof o.type !== 'string') errors.push(`objects[${i}] type 必須是字串`);
      if (typeof o.x !== 'number' || typeof o.y !== 'number') errors.push(`objects[${i}] x/y 必須是數字`);
    });
  }



  return { ok: errors.length === 0, errors };
}

// ── 專案檔格式驗證與舊版遷移（Phase 1）─────────────────────────────────
// 新格式：{ formatVersion, app, meta, scene, objects, cut, extensions }
// 舊格式（今日的 exportJSON 輸出）：{ version:4, scene, objects, cut }，沒有 meta。
// 回傳 { ok, errors, migrated, data }：
//   - migrated === true 代表輸入是舊格式，data 已被就地轉成新格式（呼叫端可提示使用者「已從舊版格式轉換」）
//   - ok === false 時 data 不存在，只看 errors
// v4：新增 floors 多樓層支援
// v5（V1.2）：scene 新增 floorLoadLimitKnM2 / whitespacePowerDensityLimitKwM2（場地設計上限）
// v6（V1.7）：pipe/cable_tray/busway 的 points[i] 支援選填 z (mm) 表升降高程；缺省等於整條 elevation
// v7（V1.8）：附件新增 hostId/hostT；extensions.equipmentTypes 與物件 typeId（選填）
// v8（V1.9）：設備管口 nozzles（選填）、catalogRef 與 extensions.equipmentDefaults
// v9（V1.9d）：高架地板 raised_floor / perf_tile / ramp / step 與設備 onRaisedFloor
const CURRENT_FORMAT_VERSION = 9;
const DEFAULT_FLOOR_LOAD_LIMIT_KN_M2 = 12;   // 與 scenes.js buildScene() 預設一致
const DEFAULT_POWER_DENSITY_LIMIT_KW_M2 = 30; // 與 scenes.js buildScene() 預設一致

// v1 → v2：舊檔的 rack 沒有 preset 欄位，依現有 kw/w/d/cooling 反推最接近
// 的 preset，讓舊專案一開啟就正確顯示規格，不用逐一重新選擇（見 presets.js）
function _backfillRackPresets(objects) {
  (objects || []).forEach(o => {
    if (o.type === 'rack' && typeof o.preset === 'undefined') {
      o.preset = matchRackPreset(o.kw, o.w, o.d, o.cooling);
    }
  });
}

// v2 → v3（R0）：舊檔的 id 可能是 Number（createObject() 曾經用
// Date.now()+Math.random() 產生），屬性面板等處把 id 塞進 HTML 屬性再讀回
// 來時會變字串，跟 Number id 用 === 比對永遠對不上。統一轉字串後這個型別
// 落差就不存在（比對邏輯本身也已經全部改用 sameId()，這裡是雙重保險）。
function _stringifyIds(objects) {
  (objects || []).forEach(o => {
    if (o && o.id != null) o.id = String(o.id);
    if (o && o.groupId != null) o.groupId = String(o.groupId);
  });
}

// v3 → v4：舊檔的 objects 可能沒有 floor 屬性，一律補 floor: 0（1F 地面層）
function _backfillFloors(data) {
  (data.objects || []).forEach(o => {
    if (o && typeof o.floor === 'undefined') o.floor = 0;
  });
}

// 補齊/正規化每個樓層的 roomHeightMm（主機房淨高）/ plenumHeightMm（天花板夾層）：
// - Phase 2 以前的樓層只有單一 heightMm，改成 room+plenum 兩段式高度（剖面圖
//   需要分別畫出這兩層）後，把舊 heightMm 盡量保留成 room 段（扣掉預設夾層
//   2400mm），讓新舊存檔對應的樓層總高度不會憑空跳動太多；完全沒有高度資訊
//   的樓層才套用預設 3000/2400。
// - 每次載入都會跑（不只是版本遷移時）：Phase 2 新增這兩個欄位以前存的 v4
//   檔案 formatVersion 已經是 4，不會進到 migrated 分支，所以不能只放在
//   _backfillFloors 裡（那裡只有讀到舊版檔案時才會執行）。
function _normalizeFloors(data) {
  if (!data.extensions) data.extensions = {};
  if (!data.extensions.floors || !Array.isArray(data.extensions.floors) || data.extensions.floors.length === 0) {
    data.extensions.floors = [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
  }
  data.extensions.floors.forEach(f => {
    if (typeof f.roomHeightMm !== 'number' || typeof f.plenumHeightMm !== 'number') {
      const legacyTotal = typeof f.heightMm === 'number' ? f.heightMm : 5400;
      f.plenumHeightMm = 2400;
      f.roomHeightMm = Math.max(legacyTotal - f.plenumHeightMm, 2000);
      delete f.heightMm;
    }
  });
  if (typeof data.extensions.currentFloor === 'undefined') {
    data.extensions.currentFloor = 0;
  }
}

// room（房間）/ pillar（柱子）一律當跨樓層底圖，floor 固定為 null，讓既有
// 規則（floor 為 null 的物件在任何樓層都顯示）自動套用。這個功能是後來才加
// 的，舊存檔裡已經畫好的 room/pillar 還是綁在建立當下的樓層，每次載入都要
// 正規化一次才能套用到既有物件，不用使用者重畫。
function _normalizeRoomPillarFloors(data) {
  (data.objects || []).forEach(o => {
    if (o && (o.type === 'room' || o.type === 'pillar') && o.floor != null) {
      o.floor = null;
    }
  });
}

// R1：場景收斂成單一 datacenter，scenes.js 已經把 whitespace/cdc/
// container20/container40 這幾個場景定義刪掉了。舊專案檔的 scene.type 可能
// 還是其中之一，buildScene() 找不到對應定義會直接 throw「未知場景」。
// 一律映射到 datacenter，尺寸沿用原檔（不管 formatVersion 是否有變，每次
// 載入都跑一次——這是正規化不是一次性遷移，跑第二次也不會有副作用）。
const _LEGACY_SCENE_TYPES = ['whitespace', 'cdc', 'container20', 'container40'];
function _remapLegacySceneType(scene) {
  if (scene && _LEGACY_SCENE_TYPES.includes(scene.type)) {
    scene.type = 'datacenter';
    scene.label = '大型資料中心 Data Center';
  }
}

// v4 以前沒有存場地設計上限，補上與 buildScene() 相同的預設值，載入結果不變
function _normalizeSceneLimits(scene) {
  if (!scene) return;
  if (typeof scene.floorLoadLimitKnM2 !== 'number' || !(scene.floorLoadLimitKnM2 > 0)) {
    scene.floorLoadLimitKnM2 = DEFAULT_FLOOR_LOAD_LIMIT_KN_M2;
  }
  if (typeof scene.whitespacePowerDensityLimitKwM2 !== 'number' || !(scene.whitespacePowerDensityLimitKwM2 > 0)) {
    scene.whitespacePowerDensityLimitKwM2 = DEFAULT_POWER_DENSITY_LIMIT_KW_M2;
  }
}

// 剖面清單（V1.2 Phase 5，仍屬 v5）：舊檔只有單一 cut → 轉成一筆「A-A」。
// 舊程式自動產生的剖線（cut.auto）不轉，避免每個舊檔都多一條沒人畫過的剖面。
function _normalizeSections(data) {
  if (!data.extensions) data.extensions = {};
  const ext = data.extensions;
  if (ext.equipmentTypes && !Array.isArray(ext.equipmentTypes)) ext.equipmentTypes = [];
  if (!Array.isArray(ext.sections)) ext.sections = [];
  const c = data.cut;
  if (!ext.sections.length && c && c.p1 && c.p2 && !c.auto &&
      Math.hypot(c.p2.x - c.p1.x, c.p2.y - c.p1.y) > 1) {
    ext.sections.push({ id: 's-legacy', name: 'A-A', desc: '舊版剖線', p1: { ...c.p1 }, p2: { ...c.p2 }, viewDepthMm: 3000, flip: false });
  }
  ext.sections = ext.sections.filter(s => s && s.p1 && s.p2 && typeof s.p1.x === 'number' && typeof s.p2.x === 'number');
  ext.sections.forEach(s => {
    if (typeof s.id !== 'string') s.id = 's-' + Math.random().toString(36).slice(2, 8);
    if (typeof s.name !== 'string' || !s.name) s.name = 'A-A';
    if (typeof s.viewDepthMm !== 'number' || s.viewDepthMm < 0) s.viewDepthMm = 3000;
    s.flip = !!s.flip;
  });
  if (!ext.sections.some(s => s.id === ext.activeSectionId)) ext.activeSectionId = ext.sections[0]?.id ?? null;
}

// meta 欄位補齊：舊檔可能沒有 name / createdAt
function _normalizeMeta(meta) {
  if (typeof meta.name !== 'string' || !meta.name.trim()) meta.name = '未命名專案';
  if (typeof meta.createdAt !== 'string') meta.createdAt = new Date().toISOString();
  if (typeof meta.modifiedAt !== 'string') meta.modifiedAt = meta.createdAt;
  delete meta.thumbnail; // V1.1 以前會把縮圖存進檔案，V1.2 起只放在最近專案清單
}

function _normalizeNozzles(data) {
  (data.objects || []).forEach(o => {
    if (!o || o.nozzles === undefined) return;
    if (!Array.isArray(o.nozzles)) { delete o.nozzles; return; }
    if (typeof Nozzles !== 'undefined' && Nozzles.normalizeNozzle) {
      o.nozzles = o.nozzles.map((nz, idx) => Nozzles.normalizeNozzle(nz, idx, { w: o.w, d: o.d, h: o.h }, o.type));
    }
  });
}

function _normalizePipingCriteria(data) {
  if (!data.extensions || typeof data.extensions !== 'object') return;
  if (data.extensions.pipingCriteria && typeof PipingLoops !== 'undefined' && PipingLoops.normalizeCriteria) {
    data.extensions.pipingCriteria = PipingLoops.normalizeCriteria(data.extensions.pipingCriteria);
  }
  // V1.9g：檢核準則（選填）；不合格的鍵／值丟掉，不升版
  if (data.extensions.layoutCriteria !== undefined && typeof normalizeLayoutCriteria === 'function') {
    data.extensions.layoutCriteria = normalizeLayoutCriteria(data.extensions.layoutCriteria);
  }
  if (data.extensions.pipingDecisions !== undefined && !Array.isArray(data.extensions.pipingDecisions)) {
    delete data.extensions.pipingDecisions;
  }
}

function validateProject(data) {
  if (!data || typeof data !== 'object') {
    return { ok: false, errors: ['資料不是有效的物件'] };
  }

  // 新格式：有 formatVersion 欄位
  if (typeof data.formatVersion === 'number') {
    if (data.formatVersion > CURRENT_FORMAT_VERSION) {
      return { ok: false, errors: [`此檔案由較新版本 (formatVersion ${data.formatVersion}) 儲存，請更新應用程式`] };
    }
    const { ok, errors } = validateDesign(data);
    if (!ok) return { ok: false, errors };
    if (!data.meta || typeof data.meta !== 'object' || typeof data.meta.id !== 'string') {
      return { ok: false, errors: ['缺少或格式錯誤的 meta 欄位'] };
    }
    const migrated = data.formatVersion < CURRENT_FORMAT_VERSION;
    if (migrated) {
      _backfillRackPresets(data.objects);
      _stringifyIds(data.objects);
      _backfillFloors(data);
      data.formatVersion = CURRENT_FORMAT_VERSION;
    }
    _remapLegacySceneType(data.scene);
    _normalizeSceneLimits(data.scene);
    _normalizeMeta(data.meta);
    _normalizeFloors(data);
    _normalizeSections(data);
    _normalizeRoomPillarFloors(data);
    _normalizeNozzles(data);
    _normalizePipingCriteria(data);
    _normalizeRaisedFloors(data);
    return { ok: true, errors: [], migrated, data };
  }

  // 舊格式：只有數字 version，沒有 meta —— 自動遷移
  if (typeof data.version === 'number') {
    const { ok, errors } = validateDesign(data);
    if (!ok) return { ok: false, errors };
    _backfillRackPresets(data.objects);
    _stringifyIds(data.objects);
    _remapLegacySceneType(data.scene);
    const now = new Date().toISOString();
    const migrated = {
      formatVersion: CURRENT_FORMAT_VERSION,
      app: { name: 'dc-twin-layout', version: 'unknown' },
      meta: {
        id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `legacy-${Date.now()}`,
        name: 'Imported Project',
        createdAt: now,
        modifiedAt: now,
      },
      scene: data.scene,
      objects: data.objects,
      cut: data.cut ?? null,
      extensions: {},
    };
    _backfillFloors(migrated);
    _normalizeSceneLimits(migrated.scene);
    _normalizeFloors(migrated);
    _normalizeSections(migrated);
    _normalizeRoomPillarFloors(migrated);
    _normalizeRaisedFloors(migrated);
    return { ok: true, errors: [], migrated: true, data: migrated };
  }

  return { ok: false, errors: ['無法辨識的檔案格式'] };
}

function _normalizeRaisedFloors(data) {
  (data.objects || []).forEach(o => {
    if (!o) return;
    if (o.type === 'raised_floor') {
      if (typeof o.label !== 'string') o.label = '高架地板';
      o.heightMm = (o.heightMm != null && isFinite(+o.heightMm) && +o.heightMm > 0) ? +o.heightMm : null;
      o.gridMm = (o.gridMm != null && isFinite(+o.gridMm) && +o.gridMm > 0) ? +o.gridMm : null;
      o.thicknessMm = (o.thicknessMm != null && isFinite(+o.thicknessMm) && +o.thicknessMm > 0) ? +o.thicknessMm : null;
      if (Array.isArray(o.points)) {
        o.points = o.points.filter(p => p && isFinite(+p.x) && isFinite(+p.y)).map(p => ({ x: +p.x, y: +p.y }));
      }
    } else if (o.type === 'perf_tile') {
      o.openAreaPct = (o.openAreaPct != null && isFinite(+o.openAreaPct) && +o.openAreaPct >= 0) ? +o.openAreaPct : null;
    } else if (o.type === 'ramp' || o.type === 'step') {
      o.heightMm = (o.heightMm != null && isFinite(+o.heightMm) && +o.heightMm > 0) ? +o.heightMm : null;
    }
    if (o.onRaisedFloor !== undefined) {
      o.onRaisedFloor = !!o.onRaisedFloor;
    }
  });
}
