// ── 指令面板 (Command Palette, Ctrl+K) ───────────────────────────────
// 模糊搜尋所有指令與可放置設備類型。目前沒有動態外掛架構，「各模組
// 註冊」在此簡化為：開啟面板當下才用 _buildBuiltins() 重新掃過一輪
// getToolPalette()/Templates.GENERATORS 等資料來源，確保清單永遠反映
// 目前場景可用的設備（例如切換場景後設備清單不同）。register() 仍然
// 開放給未來想動態插入指令的呼叫端使用。

const Commands = (() => {
  let registry = [];

  function register(cmd) { registry.push(cmd); }

  function _buildBuiltins() {
    registry = [];

    getToolPalette().forEach(type => {
      const def = getObjDef(type);
      if (!def) return;
      register({ id: `place-${type}`, label: `放置 ${def.label}`, icon: def.icon || 'ph-cube', run: () => App.setTool(type) });
    });

    Object.entries(Templates.GENERATORS).forEach(([key, g]) => {
      register({
        id: `tpl-${key}`, label: `範本：${g.label}`, icon: 'ph-magic-wand',
        run: () => {
          Templates.open();
          setTimeout(() => {
            const sel = document.getElementById('tpl-type');
            if (sel) { sel.value = key; Templates._onTypeChange(); }
          }, 0);
        },
      });
    });

    register({ id: 'ai-layout', label: 'AI 自動配置', icon: 'ph-sparkle', run: () => AILayout.open() });

    register({ id: 'export-menu', label: '匯出報表選單', icon: 'ph-export', run: () => Export.open() });
    register({ id: 'export-png', label: '匯出：平面圖 PNG', icon: 'ph-image', run: () => Export.exportPNG() });
    register({ id: 'export-pdf', label: '匯出：完整報告 PDF', icon: 'ph-file-pdf', run: () => Export.exportPDF() });
    register({ id: 'export-bom', label: '匯出：設備清單 BOM', icon: 'ph-table', run: () => Export.exportBOM() });
    register({ id: 'export-summary', label: '檢視 Layout Summary', icon: 'ph-clipboard-text', run: () => Export.showSummary() });
    register({ id: 'export-json', label: '匯出：專案 JSON', icon: 'ph-brackets-curly', run: () => ProjectManager.exportProject() });

    register({ id: 'proj-new', label: '新建專案', icon: 'ph-file-plus', run: () => ProjectManager.goHome() });
    register({ id: 'proj-open', label: '開啟專案', icon: 'ph-folder-open', run: () => ProjectManager.openProjectPicker() });
    register({ id: 'proj-save', label: '儲存專案', icon: 'ph-floppy-disk', run: () => ProjectManager.saveProject() });
    register({ id: 'proj-saveas', label: '另存新檔', icon: 'ph-copy-simple', run: () => ProjectManager.saveAsProject() });
    register({ id: 'zoom-sel', label: '縮放到選取（Z）', icon: 'ph-magnifying-glass-plus', run: () => App.zoomToSelection() });
    register({ id: 'flip-180', label: '翻面 180°（正背面對調）', icon: 'ph-arrows-clockwise', run: () => App.flipSelected() });
    register({ id: 'unlock-all', label: '全部解鎖', icon: 'ph-lock-simple-open', run: () => App.unlockAll() });
    register({ id: 'select-locked', label: '選取所有鎖定物件', icon: 'ph-lock-simple', run: () => App.selectLocked() });
    register({ id: 'lock-same-type', label: '鎖定所有同類設備（依目前選取）', icon: 'ph-lock-simple', run: () => App.lockSameType() });
    register({ id: 'proj-rename', label: '重新命名專案', icon: 'ph-pencil-simple', run: () => ProjectManager.renameProject() });
    register({ id: 'go-home', label: '回首頁', icon: 'ph-house', run: () => ProjectManager.goHome() });

    register({ id: 'undo', label: '復原', icon: 'ph-arrow-counter-clockwise', run: () => History.undo() });
    register({ id: 'redo', label: '重做', icon: 'ph-arrow-clockwise', run: () => History.redo() });
    register({ id: 'toggle-lock', label: '鎖定 / 解除鎖定選取物件 (L)', icon: 'ph-lock-key', run: () => App.toggleLockSelected() });
    register({ id: 'toggle-grid', label: '切換格線顯示', icon: 'ph-grid-four', run: () => App.toggleGrid() });
    register({ id: 'toggle-snap', label: '切換格線吸附', icon: 'ph-magnet-straight', run: () => App.toggleSnap() });
    register({ id: 'toggle-clearance', label: '切換維修淨距檢查', icon: 'ph-ruler', run: () => App.toggleClearance() });
    register({ id: 'clear-all', label: '清除全部物件', icon: 'ph-trash', run: () => App.clearAll() });
    register({ id: 'rule-warnings', label: '檢視規則警告', icon: 'ph-warning', run: () => App.showRuleWarnings() });
    register({ id: 'shortcuts', label: '快捷鍵總覽', icon: 'ph-keyboard', run: () => App.showShortcutHelp() });
    register({ id: 'layers-panel', label: '開啟圖層面板', icon: 'ph-stack', run: () => App.switchPanelTab('layers') });
  }

  // 簡易子序列模糊比對：query 每個字元依序（不必連續）出現在 label 中才算命中，
  // 連續命中給更高分，藉此讓「fan」排在「Fanwall」比排在「Firewall-ish 亂序命中」前面
  function _fuzzyScore(query, text) {
    const q = query.toLowerCase();
    const t = text.toLowerCase();
    let qi = 0, score = 0, lastIndex = -1;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        score += (lastIndex === ti - 1) ? 3 : 1;
        lastIndex = ti;
        qi++;
      }
    }
    return qi === q.length ? score : -1;
  }

  function search(query) {
    if (!query) return registry.slice(0, 8);
    return registry
      .map(cmd => ({ cmd, score: _fuzzyScore(query, cmd.label) }))
      .filter(r => r.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(r => r.cmd);
  }

  function open() {
    _buildBuiltins();
    close();
    const modal = document.createElement('div');
    modal.id = 'cmdk-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:700;
      display:flex; align-items:flex-start; justify-content:center; padding-top:12vh;
      backdrop-filter: blur(4px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:480px;border-radius:14px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.12) !important;">
        <div style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.08);">
          <i class="ph ph-magnifying-glass" style="color:#8c8c8c;font-size:16px;"></i>
          <input id="cmdk-input" type="text" placeholder="搜尋指令或設備…"
            style="flex:1;background:transparent;border:none;outline:none;color:#e6e6e6;font-size:14px;">
          <kbd style="font-variant-numeric:tabular-nums;font-size:10px;background:#2a2b2c;border:1px solid #3c3d3e;border-radius:4px;padding:1px 5px;color:#8c8c8c;">Esc</kbd>
        </div>
        <div id="cmdk-list" style="max-height:50vh;overflow-y:auto;padding:6px;"></div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });

    const input = document.getElementById('cmdk-input');
    input.addEventListener('input', () => _renderList(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter') { document.querySelector('#cmdk-list .cmdk-item')?.click(); }
    });
    _renderList('');
    input.focus();
  }

  function _renderList(query) {
    const list = document.getElementById('cmdk-list');
    if (!list) return;
    const results = search(query);
    list.innerHTML = results.length
      ? results.map(cmd => `
        <button class="cmdk-item" data-id="${cmd.id}"
          style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;background:transparent;border:none;
          color:#d6d6d6;font-size:13px;text-align:left;cursor:pointer;border-radius:8px;"
          onmouseover="this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background='transparent'">
          <i class="ph ${cmd.icon || 'ph-terminal'}" style="color:#4fa3cb;width:16px;flex-shrink:0;"></i>${cmd.label}
        </button>`).join('')
      : `<p style="padding:16px;text-align:center;font-size:12px;color:#5a5b5c;">找不到符合的指令</p>`;

    Array.from(list.querySelectorAll('.cmdk-item')).forEach((el, i) => {
      el.onclick = () => { results[i].run(); close(); };
    });
  }

  function executeCommandLine(cmdStr) {
    if (!cmdStr || typeof cmdStr !== 'string') return;
    const parts = cmdStr.trim().split(/\s+/);
    if (!parts.length || !parts[0]) return;
    const cmd = parts[0].toUpperCase();
    const args = parts.slice(1);

    switch (cmd) {
      case 'LINE':
      case 'L':
      case 'PIPE':
      case 'P':
        App.setTool('pipe');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 繪製管線 (PIPE)', 'info');
        break;
      case 'WALL':
      case 'W':
        App.setTool('wall');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 放置隔間牆 (WALL)', 'info');
        break;
      case 'RACK':
      case 'R':
        App.setTool('rack');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 放置機架 (RACK)', 'info');
        break;
      case 'CDU':
        App.setTool('cdu');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 放置冷卻液分配單元 (CDU)', 'info');
        break;
      case 'CRAC':
        App.setTool('crac');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 放置精密空調 (CRAC)', 'info');
        break;
      case 'DIM':
      case 'D':
        App.setTool('dim');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 標註尺寸 (DIM)', 'info');
        break;
      case 'CUT':
      case 'C':
        App.setTool('cut');
        if (typeof Toast !== 'undefined') Toast.show('CAD 指令: 剖面切割線 (CUT)', 'info');
        break;
      case '3D':
        App.switchTab('t3');
        break;
      case 'DXF':
        if (typeof Dxf !== 'undefined' && Dxf.download) {
          Dxf.download();
        } else {
          if (typeof Toast !== 'undefined') Toast.show('DXF 模組尚未就緒', 'warn');
        }
        break;
      case 'BOM':
        if (typeof Export !== 'undefined' && Export.exportBOM) {
          Export.exportBOM();
        }
        break;
      case 'UNDO':
      case 'U':
        History.undo();
        break;
      case 'REDO':
        History.redo();
        break;
      case 'LOCK':
      case 'UNLOCK':
        App.toggleLockSelected();
        break;
      case 'GRID':
        App.toggleGrid();
        break;
      case 'SNAP':
        App.toggleSnap();
        break;
      case 'OSNAP':
        App.toggleOsnap();
        break;
      case 'POLAR':
        App.togglePolar();
        break;
      case 'ORTHO':
        App.toggleOrtho();
        break;
      case 'FIT':
      case 'Z':
      case 'ZOOM':
        App.fitScene();
        break;
      case 'SECTION':
      case 'SEC':
        App.switchTab('t2');
        break;
      case 'SPLIT':
        App.switchTab('t1');
        if (typeof Toast !== 'undefined') Toast.show('已依設定切換為平面佈局 (2D)', 'info');
        break;
      case 'LAYOUT':
      case '2D':
        App.switchTab('t1');
        break;
      case '3D':
        App.switchTab('t3');
        break;
      case 'CLEAR':
        App.clearAll();
        break;
      case 'SEL':
      case 'SELECT':
      case 'ESC':
        App.setTool(null);
        break;
      default:
        if (typeof getObjDef === 'function' && getObjDef(parts[0].toLowerCase())) {
          App.setTool(parts[0].toLowerCase());
          if (typeof Toast !== 'undefined') Toast.show(`CAD 指令: 放置 ${parts[0]}`, 'info');
        } else {
          if (typeof Toast !== 'undefined') Toast.show(`未知的 CAD 指令: ${cmd}。可輸入 FIT, LINE, WALL, RACK, CDU, CRAC, 3D, DXF, BOM...`, 'warn');
        }
        break;
    }
  }

  function close() {
    document.getElementById('cmdk-modal')?.remove();
  }

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      open();
    }
  });

  return { register, search, open, close, executeCommandLine };
})();
