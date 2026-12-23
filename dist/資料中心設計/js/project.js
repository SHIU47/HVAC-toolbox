// ── 專案管理 (Project Manager) ────────────────────────────────────────
// 新建 / 開啟 / 儲存 / 另存新檔 / 匯出複本、自動儲存、最近專案、首頁切換。
// 所有讀檔都經過 schema.js 的 validateProject()，舊版檔案會自動遷移。
//
// 語意（V1.2 整理）：
//   開啟（Ctrl+O）：從硬碟讀一個專案檔，之後「儲存」會寫回這個檔（瀏覽器支援時）。
//   儲存（Ctrl+S）：寫回上次的檔案；沒有的話等同另存新檔。
//   另存新檔：重新選擇位置與檔名。
//   匯出 JSON 複本：下載一份帶日期的複本，不改變「儲存」的目標。
//
// 自動儲存：存在 IndexedDB（容量大，不會像 localStorage 5 MB 一下就滿），
// 失敗時退回 localStorage；兩者都失敗會在 topbar 顯示「自動儲存失敗」並提示一次。
// 最近專案清單（含小縮圖）仍放 localStorage，上限 RECENT_LIMIT 筆，被擠出
// 清單的專案快照會一併刪除，不會無限累積。
//
// 首頁：回首頁只是把工作區藏起來，目前專案還在記憶體裡，首頁可以「繼續目前
// 專案」。只有要換成別的專案（新建／開啟／最近專案）時，若有未儲存變更才會詢問。

const ProjectManager = (() => {

const APP_NAME = 'dc-twin-layout';
const APP_VERSION = '1.2.0';
const LS_RECENT = 'dctwin:recent';
const LS_AUTOSAVE_PREFIX = 'dctwin:autosave:'; // 舊版（V1.1 以前）與 IndexedDB 不可用時的退路
const LS_LAST_ACTIVE = 'dctwin:lastActiveId';
const RECENT_LIMIT = 12;
const AUTOSAVE_DEBOUNCE_MS = 1500;
const IDB_NAME = 'dctwin';
const IDB_STORE = 'autosave';

let _currentMeta = null; // { id, name, createdAt, modifiedAt }
let _fileHandle  = null; // FileSystemFileHandle（僅 Chromium，從不寫入 storage）
let _dirty       = false;
let _autosaveTimer = null;
let _autosaveFailed = false; // 這次工作階段是否已提示過自動儲存失敗

function _uuid() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function _nowIso() { return new Date().toISOString(); }

// ── IndexedDB 小工具（不可用時全部回傳 reject，由呼叫端退回 localStorage）──
let _dbPromise = null;
function _db() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  _dbPromise.catch(() => { _dbPromise = null; });
  return _dbPromise;
}
function _idb(mode, fn) {
  return _db().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, mode);
    const req = fn(tx.objectStore(IDB_STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}
const _idbPut = (id, data) => _idb('readwrite', s => s.put(data, id));
const _idbGet = id => _idb('readonly', s => s.get(id));
const _idbDel = id => _idb('readwrite', s => s.delete(id));

// ── 專案檔內容 ────────────────────────────────────
function _buildProjectFile() {
  const st = App.getState();
  const scene = App.getScene();
  return {
    formatVersion: CURRENT_FORMAT_VERSION,
    app: { name: APP_NAME, version: APP_VERSION },
    meta: { ..._currentMeta, modifiedAt: _nowIso() },
    scene: {
      type: scene.type,
      lengthMm: scene.lengthMm,
      widthMm: scene.widthMm,
      floorLoadLimitKnM2: scene.floorLoadLimitKnM2,
      whitespacePowerDensityLimitKwM2: scene.whitespacePowerDensityLimitKwM2,
    },
    objects: st.objects,
    // 舊版程式只認得單一 cut：寫入目前剖面的線，讓舊版也能看到同一條剖線
    cut: (() => { const a = (st.sections || []).find(s => s.id === st.activeSectionId) || (st.sections || [])[0]; return a ? { p1: a.p1, p2: a.p2 } : null; })(),
    extensions: {
      sections: st.sections || [],
      activeSectionId: st.activeSectionId ?? null,
      layers: App.getLayerState(),
      floors: st.floors,
      currentFloor: st.currentFloor,
      equipmentTypes: st.extensions?.equipmentTypes || [],
      customEquipTypes: typeof getCustomEquipTypes === 'function' ? getCustomEquipTypes() : [],
      equipmentDefaults: typeof getAllUserTypeDefaults === 'function' ? getAllUserTypeDefaults() : {},
      pipingCriteria: st.extensions?.pipingCriteria || null,
      pipingLoops: st.extensions?.pipingLoops || [],
      pipingDecisions: st.extensions?.pipingDecisions || [],
      layoutCriteria: st.extensions?.layoutCriteria || null,
    },
  };
}

function _setCurrentMeta(meta) {
  _currentMeta = meta;
  _updateTopbarLabel();
}

function _updateTopbarLabel() {
  const label = document.getElementById('project-name-label');
  if (label) {
    label.textContent = _currentMeta ? _currentMeta.name : '';
    label.title = _currentMeta ? `${_currentMeta.name}（按一下改名）` : '';
  }
  const dot = document.getElementById('project-dirty-dot');
  if (dot) dot.classList.toggle('hidden', !_dirty);
  const warn = document.getElementById('autosave-warn');
  if (warn) warn.classList.toggle('hidden', !_autosaveFailed);
  _renderHomeResume();
}

function markDirty() {
  if (!_currentMeta) return;
  _dirty = true;
  _updateTopbarLabel();
  scheduleAutosave();
}

// History 每次 push/undo/redo 都會呼叫這裡；layout2d.js 不需要知道 project.js。
History.subscribe(markDirty);

// ── 首頁／工作區切換 ──────────────────────────────
function _showWorkspace() {
  document.getElementById('scene-selector').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
}

function goHome() {
  if (typeof Render3D !== 'undefined' && Render3D.pauseAnimation) Render3D.pauseAnimation();
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('scene-selector').classList.remove('hidden');
  _renderRecentPanel();
  _renderHomeResume();
}

function resumeCurrent() {
  if (!_currentMeta) return;
  _showWorkspace();
  if (typeof App !== 'undefined') {
    App.redraw();
    if (App.getActiveTab && App.getActiveTab() === 't3' && Render3D.resumeAnimation) Render3D.resumeAnimation();
  }
}

function _renderHomeResume() {
  const box = document.getElementById('home-resume');
  if (!box) return;
  const show = !!_currentMeta && document.getElementById('app-shell')?.classList.contains('hidden');
  box.classList.toggle('hidden', !show);
  const nameEl = document.getElementById('home-resume-name');
  if (nameEl && _currentMeta) nameEl.textContent = _currentMeta.name + (_dirty ? '（有未儲存變更）' : '');
}

// 換成別的專案前，若目前專案有未儲存變更，先問使用者。回傳 true 表示可以繼續。
async function _confirmDiscard() {
  if (!_currentMeta || !_dirty) return true;
  const ans = await Dialog.choice({
    title: '目前專案尚未儲存',
    message: `「${_currentMeta.name}」有未儲存的變更。\n（自動儲存的快照仍可從最近專案找回）`,
    buttons: [
      { id: 'cancel', label: '取消' },
      { id: 'discard', label: '不儲存' },
      { id: 'save', label: '儲存', kind: 'primary' },
    ],
  });
  if (ans === 'save') { return await saveProject(); }
  return ans === 'discard';
}

// ── 新建 ─────────────────────────────────────────
async function newProject(sceneConfig) {
  if (!sceneConfig) { goHome(); return; } // 指令面板等沒有場地尺寸的呼叫：回首頁填尺寸
  if (!(await _confirmDiscard())) return;
  _fileHandle = null;
  _dirty = false;
  _setCurrentMeta({ id: _uuid(), name: '未命名專案', createdAt: _nowIso(), modifiedAt: _nowIso() });
  _showWorkspace();
  App.init(sceneConfig);
  _renderHomeResume();
}

// ── 套用已載入的專案資料（開啟／最近專案 共用）─────────────
function _applyProjectData(data, migrated) {
  _dirty = false;
  _setCurrentMeta({ id: data.meta.id, name: data.meta.name, createdAt: data.meta.createdAt, modifiedAt: data.meta.modifiedAt });
  const cfg = {
    scene: data.scene.type,
    lengthM: data.scene.lengthMm / 1000,
    widthM: data.scene.widthMm / 1000,
  };
  _showWorkspace();
  App.init(cfg);
  // 場地設計上限（v5 起存檔）
  const scene = App.getScene();
  if (typeof data.scene.floorLoadLimitKnM2 === 'number') scene.floorLoadLimitKnM2 = data.scene.floorLoadLimitKnM2;
  if (typeof data.scene.whitespacePowerDensityLimitKwM2 === 'number') scene.whitespacePowerDensityLimitKwM2 = data.scene.whitespacePowerDensityLimitKwM2;
  // 圖層狀態要在第一次重繪前套用，否則隱藏的圖層會先畫出來
  App.setLayerState(data.extensions?.layers || {});
  if (data.extensions?.equipmentDefaults && typeof setUserTypeDefaults === 'function') {
    Object.entries(data.extensions.equipmentDefaults).forEach(([t, v]) => {
      if (v && typeof v === 'object') setUserTypeDefaults(t, v);
    });
  }
  App.loadProjectData({ objects: data.objects, cut: data.cut, sections: data.extensions?.sections, activeSectionId: data.extensions?.activeSectionId, equipmentTypes: data.extensions?.equipmentTypes, customEquipTypes: data.extensions?.customEquipTypes, layoutCriteria: data.extensions?.layoutCriteria, pipingCriteria: data.extensions?.pipingCriteria, pipingLoops: data.extensions?.pipingLoops, pipingDecisions: data.extensions?.pipingDecisions });
  if (data.extensions?.floors) {
    const st = App.getState();
    // 專案一開啟一律回到 id 最小的樓層（使用者要求每次開檔都從 1F 開始）
    const baseFloorId = Math.min(...data.extensions.floors.map(f => parseInt(f.id, 10)));
    replaceAll(st.objects, st.cut, data.extensions.floors, baseFloorId);
    App.setCurrentFloor(baseFloorId);
  }
  _saveRecentEntry(data);
  if (typeof IfcImport !== 'undefined' && IfcImport.restoreCacheForProject) {
    IfcImport.restoreCacheForProject(data.meta.id);
  }
  if (migrated) {
    setTimeout(() => Toast.show('此檔案來自舊版格式，已自動轉換（存檔後會使用新格式）。', 'info'), 50);
  }
}

async function _loadFromFile(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    Toast.show('檔案不是有效的 JSON，無法開啟', 'error');
    return null;
  }
  const result = validateProject(raw);
  if (!result.ok) {
    Toast.show(`無法開啟，資料格式錯誤：\n${result.errors.slice(0, 5).join('\n')}`, 'error');
    return null;
  }
  // 從硬碟開啟舊格式檔時，若檔內沒有名稱，用檔名當專案名稱
  if (result.data.meta.name === 'Imported Project' && file.name) {
    result.data.meta.name = file.name.replace(/\.json$/i, '');
  }
  _applyProjectData(result.data, result.migrated);
  return result.data;
}

// ── 開啟 ─────────────────────────────────────────
async function openProjectPicker() {
  if (!(await _confirmDiscard())) return;
  if ('showOpenFilePicker' in window) {
    let handles;
    try {
      handles = await window.showOpenFilePicker({
        types: [{ description: '資料中心佈局專案', accept: { 'application/json': ['.json'] } }],
      });
    } catch {
      return; // 使用者取消
    }
    const handle = handles[0];
    const data = await _loadFromFile(await handle.getFile());
    if (data) _fileHandle = handle;
    return;
  }
  // 不支援 File System Access：用 <input type=file>，之後儲存改為下載
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    _fileHandle = null;
    await _loadFromFile(file);
  };
  input.click();
}

// 舊 API 名稱保留（舊按鈕、外部呼叫），行為同「開啟」
const importProject = openProjectPicker;

// ── 儲存 / 另存新檔 / 匯出複本 ─────────────────────
function _safeName() {
  // 只濾掉 Windows/macOS 檔名不允許的符號，保留中文
  const cleaned = (_currentMeta?.name || '資料中心佈局').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim();
  return cleaned || '資料中心佈局';
}

function _dateTag() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function _download(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function _markSaved(data) {
  _dirty = false;
  _updateTopbarLabel();
  _autosaveNow(data);
  Toast.show('專案已儲存', 'success');
}

async function _writeToHandle(handle, data) {
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
  _markSaved(data);
}

// 回傳 true 表示真的存檔了（取消或失敗回傳 false）
async function saveProject() {
  if (!_currentMeta) return false;
  if (_fileHandle) {
    try {
      await _writeToHandle(_fileHandle, _buildProjectFile());
      return true;
    } catch (e) {
      console.warn('寫回原檔失敗，改為另存新檔', e);
      Toast.show('無法寫回原檔案，請重新選擇儲存位置', 'warn');
    }
  }
  return await saveAsProject();
}

async function saveAsProject() {
  if (!_currentMeta) return false;
  if ('showSaveFilePicker' in window) {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: `${_safeName()}.json`,
        types: [{ description: '資料中心佈局專案', accept: { 'application/json': ['.json'] } }],
      });
    } catch {
      return false; // 使用者取消
    }
    // 檔名就是專案名稱：使用者在對話框改了檔名，就同步改專案名稱
    const picked = (handle.name || '').replace(/\.json$/i, '').trim();
    if (picked && picked !== _currentMeta.name) {
      _currentMeta = { ..._currentMeta, name: picked };
    }
    _fileHandle = handle;
    try {
      await _writeToHandle(handle, _buildProjectFile());
      return true;
    } catch (e) {
      console.error(e);
      Toast.show('儲存失敗：' + (e.message || e), 'error');
      return false;
    }
  }
  // 不支援 File System Access：下載到「下載」資料夾，仍視為已儲存
  const data = _buildProjectFile();
  _download(data, `${_safeName()}.json`);
  _markSaved(data);
  return true;
}

function exportProject() {
  if (!_currentMeta) return;
  _download(_buildProjectFile(), `${_safeName()}_${_dateTag()}.json`);
  Toast.show('已匯出 JSON 複本（不影響「儲存」的檔案）', 'success');
}

// ── 改名 ─────────────────────────────────────────
async function renameProject() {
  if (!_currentMeta) return;
  const name = await Dialog.prompt({ title: '專案名稱', label: '名稱', value: _currentMeta.name });
  if (name == null) return;
  const v = name.trim();
  if (!v || v === _currentMeta.name) return;
  _currentMeta = { ..._currentMeta, name: v };
  // 已綁定的磁碟檔名不會自動改（瀏覽器不允許改名），下次「另存新檔」會用新名稱
  markDirty();
}

// ── 自動儲存 ──────────────────────────────────────
function scheduleAutosave() {
  if (_autosaveTimer) clearTimeout(_autosaveTimer);
  _autosaveTimer = setTimeout(() => _autosaveNow(), AUTOSAVE_DEBOUNCE_MS);
}

function _reportAutosaveFailure(e) {
  console.warn('自動儲存失敗', e);
  if (!_autosaveFailed) {
    _autosaveFailed = true;
    _updateTopbarLabel();
    Toast.show('自動儲存失敗（瀏覽器儲存空間不足或被封鎖），請記得手動儲存（Ctrl+S）', 'error');
  }
}

function _autosaveNow(dataOverride) {
  if (!_currentMeta) return Promise.resolve();
  const data = dataOverride || _buildProjectFile();
  const id = data.meta.id;
  const json = JSON.stringify(data);
  try { localStorage.setItem(LS_LAST_ACTIVE, id); } catch { /* 不影響 */ }
  _saveRecentEntry(data);
  return _idbPut(id, json)
    .then(() => {
      // 寫進 IndexedDB 成功：清掉舊版殘留在 localStorage 的同一份快照，釋放空間
      try { localStorage.removeItem(LS_AUTOSAVE_PREFIX + id); } catch { /* 忽略 */ }
      if (_autosaveFailed) { _autosaveFailed = false; _updateTopbarLabel(); }
    })
    .catch(() => {
      try {
        localStorage.setItem(LS_AUTOSAVE_PREFIX + id, json);
        if (_autosaveFailed) { _autosaveFailed = false; _updateTopbarLabel(); }
      } catch (e) {
        _reportAutosaveFailure(e);
      }
    });
}

// 有未儲存變更時離開頁面：先補一次自動儲存，並要求瀏覽器／Electron 詢問使用者
window.addEventListener('beforeunload', e => {
  if (_dirty && _currentMeta) {
    _autosaveNow();
    e.preventDefault();
    e.returnValue = '';
  }
});

// ── 最近專案 ──────────────────────────────────────
function listRecentProjects() {
  try {
    return JSON.parse(localStorage.getItem(LS_RECENT) || '[]');
  } catch {
    return [];
  }
}

function _thumb() {
  try { return App.getThumbnail(); } catch { return null; }
}

function _saveRecentEntry(data) {
  const old = listRecentProjects();
  const prev = old.find(p => p.id === data.meta.id);
  let list = old.filter(p => p.id !== data.meta.id);
  list.unshift({
    id: data.meta.id,
    name: data.meta.name,
    modifiedAt: data.meta.modifiedAt,
    objectCount: data.objects.length,
    thumbnail: _thumb() || prev?.thumbnail || null,
  });
  const dropped = list.slice(RECENT_LIMIT);
  list = list.slice(0, RECENT_LIMIT);
  dropped.forEach(p => _deleteSnapshot(p.id));
  try {
    localStorage.setItem(LS_RECENT, JSON.stringify(list));
  } catch (e) {
    console.warn('最近專案清單（含縮圖）寫入失敗，改存無縮圖版本', e);
    try { localStorage.setItem(LS_RECENT, JSON.stringify(list.map(p => ({ ...p, thumbnail: null })))); }
    catch (e2) { _reportAutosaveFailure(e2); }
  }
  _renderRecentPanel();
}

function _deleteSnapshot(id) {
  _idbDel(id).catch(() => {});
  try { localStorage.removeItem(LS_AUTOSAVE_PREFIX + id); } catch { /* 忽略 */ }
}

async function _readSnapshot(id) {
  try {
    const v = await _idbGet(id);
    if (v) return v;
  } catch { /* 退回 localStorage */ }
  try { return localStorage.getItem(LS_AUTOSAVE_PREFIX + id); } catch { return null; }
}

async function loadRecentProject(id) {
  if (_currentMeta && _currentMeta.id === id) { resumeCurrent(); return; }
  if (!(await _confirmDiscard())) return;
  const raw = await _readSnapshot(id);
  if (!raw) {
    Toast.show('找不到這個專案的自動儲存快照（可能已被清除瀏覽器資料）', 'error');
    return;
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    Toast.show('自動儲存資料已損毀', 'error');
    return;
  }
  const result = validateProject(data);
  if (!result.ok) {
    Toast.show(`無法載入：\n${result.errors.slice(0, 5).join('\n')}`, 'error');
    return;
  }
  _fileHandle = null; // 從快照還原，不等於重新開啟原始磁碟檔案
  _applyProjectData(result.data, result.migrated);
}

async function deleteRecentProject(id) {
  const item = listRecentProjects().find(p => p.id === id);
  const ok = await Dialog.confirm({
    title: '從最近專案移除',
    message: `「${item?.name || ''}」的自動儲存快照會被刪除，已存到硬碟的檔案不受影響。`,
    okText: '移除', danger: true,
  });
  if (!ok) return;
  _deleteSnapshot(id);
  const list = listRecentProjects().filter(p => p.id !== id);
  try { localStorage.setItem(LS_RECENT, JSON.stringify(list)); } catch { /* 忽略 */ }
  _renderRecentPanel();
}

function _escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

function _formatRelativeTime(iso) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!isFinite(mins)) return '';
  if (mins < 1) return '剛剛';
  if (mins < 60) return `${mins} 分鐘前`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} 小時前`;
  return `${Math.round(hrs / 24)} 天前`;
}

function _renderRecentPanel() {
  const panel = document.getElementById('recent-projects-panel');
  const list = document.getElementById('recent-projects-list');
  if (!panel || !list) return;
  const items = listRecentProjects();
  panel.classList.toggle('hidden', items.length === 0);
  list.innerHTML = items.map(p => {
    const isCur = _currentMeta && _currentMeta.id === p.id;
    return `
    <div class="recent-card" onclick="ProjectManager.loadRecentProject('${_escapeHtml(p.id)}')" title="${_escapeHtml(p.name)}">
      ${p.thumbnail
        ? `<img class="recent-card-thumb" src="${p.thumbnail}" alt="">`
        : `<div class="recent-card-thumb recent-card-thumb--empty"><i class="ph ph-image"></i></div>`}
      <div class="recent-card-info">
        <span class="recent-card-name">${_escapeHtml(p.name)}</span>
        <span class="recent-card-meta">${isCur ? '<span class="recent-card-current">目前開啟 · </span>' : ''}${p.objectCount} 個物件 · ${_formatRelativeTime(p.modifiedAt)}</span>
      </div>
      <button class="recent-card-delete" onclick="event.stopPropagation(); ProjectManager.deleteRecentProject('${_escapeHtml(p.id)}')" title="從清單移除">
        <i class="ph ph-x"></i>
      </button>
    </div>`;
  }).join('');
}

// ── 鍵盤快捷鍵（Ctrl+S / Ctrl+Shift+S / Ctrl+O）────────────────────
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  if (document.querySelector('.dlg-overlay')) return; // 對話框開著時不觸發
  if (!(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if (key === 's') {
    e.preventDefault();
    if (e.shiftKey) saveAsProject(); else saveProject();
  } else if (key === 'o') {
    e.preventDefault();
    openProjectPicker();
  }
});

// 頁面載入時就把「最近專案」清單畫出來（首頁一開始就看得到）
_renderRecentPanel();

return {
  newProject, openProjectPicker, saveProject, saveAsProject, importProject, exportProject,
  renameProject, goHome, resumeCurrent, markDirty,
  listRecentProjects, loadRecentProject, deleteRecentProject,
  getCurrentMeta: () => _currentMeta,
  isDirty: () => _dirty,
};

})();
