// ── 設備庫 (Equipment Library) ──────────────────────────────────────────
// 取代原本純圖示排列的左側工具列：分類瀏覽、搜尋、最愛、最近使用、拖放。
// 只負責「列表怎麼呈現」與收藏/最近使用的持久化；實際放置物件的邏輯
// （click 或 drop 都一樣）仍在 layout2d.js（App.setTool / 畫布 drop handler）。

const Library = (() => {

  const LS_FAVORITES = 'dctwin:favorites';
  const LS_RECENT = 'dctwin:recentTypes';
  const RECENT_LIMIT = 6;

  const CATEGORY_LABELS = {
    it:         'IT 設備',
    cooling:    '冷卻',
    electrical: '電力',
    piping:     '管路',
    building:   '建築',
    structure:  '結構',
    mechanical: '機械',
    annotation: '標註',
  };
  const CATEGORY_ORDER = ['it', 'cooling', 'electrical', 'piping', 'building', 'structure', 'mechanical', 'annotation'];

  let _search = '';

  // ── 收藏 ──────────────────────────────────────────
  function _getFavorites() {
    try { return JSON.parse(localStorage.getItem(LS_FAVORITES) || '[]'); } catch { return []; }
  }
  function isFavorite(type) { return _getFavorites().includes(type); }
  function toggleFavorite(type) {
    let list = _getFavorites();
    list = list.includes(type) ? list.filter(t => t !== type) : [...list, type];
    localStorage.setItem(LS_FAVORITES, JSON.stringify(list));
    render();
  }

  // ── 最近使用（放置物件時由 layout2d.js 呼叫 pushRecent） ──────────
  function _getRecent() {
    try { return JSON.parse(localStorage.getItem(LS_RECENT) || '[]'); } catch { return []; }
  }
  function pushRecent(type) {
    let list = _getRecent().filter(t => t !== type);
    list.unshift(type);
    localStorage.setItem(LS_RECENT, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  }

  // ── 搜尋 ──────────────────────────────────────────
  function setSearch(q) {
    _search = (q || '').trim().toLowerCase();
    render();
  }
  function _matches(type, def) {
    return def.label.toLowerCase().includes(_search) || type.toLowerCase().includes(_search);
  }

  // ── 拖放：把設備型別放進 dataTransfer，畫布的 drop handler 讀出來用 ──
  function onDragStart(e, type) {
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.effectAllowed = 'copy';
  }

  // ── 渲染 ──────────────────────────────────────────
  function _rowHtml(type, def, currentTool) {
    const fav = isFavorite(type);
    const active = currentTool === type;
    const hasCustom = typeof hasUserTypeDefaults === 'function' && hasUserTypeDefaults(type);
    return `
      <div class="lib-item${active ? ' active' : ''}" draggable="true" data-tool="${type}"
        ondragstart="Library.onDragStart(event,'${type}')"
        onclick="App.setTool('${type}')"
        data-tip="${def.label}${hasCustom ? '（已自訂預設規格）' : ''}">
        <i class="ph ${def.icon} lib-item-icon"></i>
        <span class="lib-item-label">${def.label}${hasCustom ? ' <span style="color:#38bdf8;font-size:10px;">●</span>' : ''}</span>
        <button class="lib-fav-btn${hasCustom ? ' active' : ''}" onclick="event.stopPropagation(); EquipTypes.openSingle('${type}')" title="設定此設備預設規格（長寬高／容量／耗電）">
          <i class="ph ph-sliders"></i>
        </button>
        <button class="lib-fav-btn${fav ? ' active' : ''}" onclick="event.stopPropagation(); Library.toggleFavorite('${type}')" title="收藏">
          <i class="ph ${fav ? 'ph-fill' : ''} ph-star"></i>
        </button>
      </div>`;
  }

  function render() {
    const container = document.getElementById('lib-list');
    if (!container) return;

    const sceneType = (typeof App !== 'undefined' && App.getScene()) ? App.getScene().type : null;
    const currentTool = (typeof App !== 'undefined' && App.getState()) ? App.getState().tool : null;
    const paletteTypes = getToolPalette(sceneType).filter(t => !getObjDef(t)?.hiddenFromLibrary);

    if (_search) {
      const matched = paletteTypes.filter(t => _matches(t, getObjDef(t)));
      container.innerHTML =
        `<div class="lib-cat-title"><i class="ph ph-magnifying-glass"></i> 搜尋結果</div>` +
        (matched.length
          ? matched.map(t => _rowHtml(t, getObjDef(t), currentTool)).join('')
          : `<p class="lib-empty-hint">找不到符合「${_search}」的設備</p>`);
      return;
    }

    let html = '';

    const favs = _getFavorites().filter(t => paletteTypes.includes(t));
    if (favs.length) {
      html += `<div class="lib-cat-title"><i class="ph ph-fill ph-star"></i> 最愛</div>`;
      html += favs.map(t => _rowHtml(t, getObjDef(t), currentTool)).join('');
    }

    const recents = _getRecent().filter(t => paletteTypes.includes(t) && !favs.includes(t));
    if (recents.length) {
      html += `<div class="lib-cat-title"><i class="ph ph-clock-counter-clockwise"></i> 最近使用</div>`;
      html += recents.map(t => _rowHtml(t, getObjDef(t), currentTool)).join('');
    }

    CATEGORY_ORDER.forEach(cat => {
      const items = paletteTypes.filter(t => (getObjDef(t).category || 'mechanical') === cat);
      if (!items.length) return;
      html += `<div class="lib-cat-title">${CATEGORY_LABELS[cat]}</div>`;
      html += items.map(t => _rowHtml(t, getObjDef(t), currentTool)).join('');
    });

    container.innerHTML = html || `<p class="lib-empty-hint">此場景沒有可用設備</p>`;
  }

  // 換工具時（App.setTool）同步更新選取中的列表項目樣式，不用整個重繪
  function syncActive(tool) {
    document.querySelectorAll('.lib-item[data-tool]').forEach(el =>
      el.classList.toggle('active', el.dataset.tool === tool));
  }

  function categoryLabel(cat) { return CATEGORY_LABELS[cat] || cat; }

  return { render, setSearch, toggleFavorite, isFavorite, pushRecent, onDragStart, syncActive, categoryLabel, CATEGORY_ORDER };

})();
