// ── 高程規劃模組 ────────────────────────────────────────────────────────
// Step 2：定義高程分層 (levels)。每個 level = { id, label, system, elevMm, color }，
// 之後的路由 (routes) 掛在 level 上，由 level 決定 3D 高程。
// 衝突檢查：超出機房淨高標紅、低於最高設備標紅、兩層淨距 < 150mm 黃色警告。

const Levels = (() => {

  let _state = null;
  let _scene = null;

  const CLEARANCE_MIN = 150; // 分層間最小淨距 (mm)

  // 參與「最高設備」檢查的設備類型（排除結構物：柱、牆、貨櫃）
  const EQUIP_TYPES = ['rack', 'crac', 'cdu', 'ups', 'pdu', 'hot_contain'];

  function init(state, scene) {
    _state = state;
    _scene = scene;
  }

  // ── 啟動高程規劃步驟 ──────────────────────────────
  function activate() {
    _buildToolbar();
    renderPanel();
    App.redraw();
  }

  // ── 底部工具列 ────────────────────────────────────
  function _buildToolbar() {
    const bar = document.getElementById('bottombar');
    const tmplOpts = Object.entries(LEVEL_TEMPLATES).map(([k, t]) =>
      `<option value="${k}">${t.label}</option>`).join('');

    bar.innerHTML = `
      <button class="bottom-btn" onclick="App.setStep('layout')">
        <i class="ph ph-arrow-left"></i> 返回佈局
      </button>
      <div class="bottom-divider"></div>
      <span class="text-[11px] text-slate-500 font-mono">範本：</span>
      <select id="lvl-tmpl-sel" class="prop-select" style="max-width:210px">${tmplOpts}</select>
      <button class="bottom-btn" onclick="Levels.applyTemplate()">
        <i class="ph ph-magic-wand"></i> 套用範本
      </button>
      <button class="bottom-btn" onclick="Levels.addLevel()">
        <i class="ph ph-plus"></i> 新增分層
      </button>
      <div class="flex-1"></div>
      <span id="level-count" class="text-[11px] text-slate-500 font-mono pr-2">分層：${_state.levels.length}</span>
    `;
  }

  // ── 套用範本 ──────────────────────────────────────
  function applyTemplate() {
    const sel = document.getElementById('lvl-tmpl-sel');
    if (!sel) return;
    const t = LEVEL_TEMPLATES[sel.value];
    if (!t) return;
    if (_state.levels.length &&
        !confirm(`套用「${t.label}」將覆蓋現有 ${_state.levels.length} 個分層，確定？`)) return;
    _state.levels = JSON.parse(JSON.stringify(t.levels));

    // 範本若建議機房淨高，且高於目前設定，詢問是否同步更新（避免套完範本就滿屏衝突紅字）
    if (t.suggestRoomMm) {
      const roomInput = document.getElementById('h_room');
      const curRoomMm = parseInt(roomInput?.value) || 3000;
      if (roomInput && curRoomMm < t.suggestRoomMm &&
          confirm(`此範本建議機房淨高 ${t.suggestRoomMm}mm（目前為 ${curRoomMm}mm），是否同步更新？`)) {
        roomInput.value = t.suggestRoomMm;
        if (typeof Section !== 'undefined') Section.render();
      }
    }

    activate();
  }

  // ── 新增 / 更新 / 刪除 ────────────────────────────
  function addLevel() {
    const n = _state.levels.length + 1;
    _state.levels.push({
      id: 'lvl-' + Date.now().toString(36) + '-' + n,
      label: `分層 ${n}`,
      system: 'power',
      elevMm: 3000,
      color: SYSTEMS.power.color,
    });
    activate();
  }

  function updateLevel(id, key, value) {
    const l = _state.levels.find(x => x.id === id);
    if (!l) return;
    if (key === 'elevMm') value = +value || 0;
    l[key] = value;
    // 換系統時自動帶入該系統預設色
    if (key === 'system' && SYSTEMS[value]) l.color = SYSTEMS[value].color;
    renderPanel();
    App.redraw();
  }

  function removeLevel(id) {
    const orphan = _state.routes.filter(r => r.levelId === id).length;
    if (orphan && !confirm(`有 ${orphan} 條路由掛在此分層，將一併刪除，確定？`)) return;
    _state.routes = _state.routes.filter(r => r.levelId !== id);
    _state.levels = _state.levels.filter(l => l.id !== id);
    activate();
  }

  // ── 衝突檢查 ──────────────────────────────────────
  // 回傳 { errorsById: Map(id → [msg]), warnings: [msg] }
  function checkConflicts() {
    const roomMm = parseInt(document.getElementById('h_room')?.value) || 3000;
    const maxObjH = _state.objects.reduce((m, o) =>
      EQUIP_TYPES.includes(o.type) ? Math.max(m, o.h || 0) : m, 0);

    const errorsById = {};
    const warnings = [];
    const addErr = (id, msg) => {
      if (!errorsById[id]) errorsById[id] = [];
      errorsById[id].push(msg);
    };

    _state.levels.forEach(l => {
      if (l.elevMm >= roomMm) {
        addErr(l.id, `高於機房淨高 ${roomMm}mm`);
      }
      if (maxObjH > 0 && l.elevMm < maxObjH) {
        addErr(l.id, `低於最高設備 ${maxObjH}mm，會撞設備`);
      }
    });

    // 兩層淨距 < 150mm 警告（同高視為並排同一平面，不警告）
    for (let i = 0; i < _state.levels.length; i++) {
      for (let j = i + 1; j < _state.levels.length; j++) {
        const a = _state.levels[i], b = _state.levels[j];
        const gap = Math.abs(a.elevMm - b.elevMm);
        if (gap > 0 && gap < CLEARANCE_MIN) {
          warnings.push(`「${a.label}」與「${b.label}」淨距僅 ${gap}mm（< ${CLEARANCE_MIN}mm）`);
        }
      }
    }

    return { errorsById, warnings };
  }

  // ── 右側面板：高程表編輯器 ────────────────────────
  function renderPanel() {
    const panel = document.getElementById('panel-content');
    const titleEl = document.getElementById('panel-title');
    if (!panel || !titleEl) return;
    titleEl.textContent = '高程規劃';

    if (!_state.levels.length) {
      panel.innerHTML = `<p class="empty-hint">尚無高程分層。<br>用底部「套用範本」快速帶入，<br>或「新增分層」手動建立。</p>`;
      return;
    }

    const { errorsById, warnings } = checkConflicts();
    const sysOpts = (cur) => Object.entries(SYSTEMS).map(([k, s]) =>
      `<option value="${k}" ${k === cur ? 'selected' : ''}>${s.label}</option>`).join('');

    // 依高程排序顯示（高的在上，像剖面圖）
    const sorted = [..._state.levels].sort((a, b) => b.elevMm - a.elevMm);

    let html = '';
    sorted.forEach(l => {
      const errs = errorsById[l.id] || [];
      const hasErr = errs.length > 0;
      html += `
      <div class="prop-group" style="${hasErr ? 'border:1px solid #7f1d1d;border-radius:8px;background:rgba(69,10,10,0.25);' : ''}">
        <div class="prop-group-title" style="display:flex;align-items:center;gap:6px;">
          <input type="color" value="${l.color || '#3b82f6'}" style="width:18px;height:18px;border:none;background:none;padding:0;cursor:pointer;"
            onchange="Levels.updateLevel('${l.id}','color',this.value)">
          <input class="prop-input" type="text" value="${l.label}" style="flex:1;width:auto;text-align:left;font-weight:700;"
            onchange="Levels.updateLevel('${l.id}','label',this.value)">
          <button onclick="Levels.removeLevel('${l.id}')" title="刪除分層"
            style="padding:3px 6px;background:#450a0a;color:#f87171;border:1px solid #7f1d1d;border-radius:6px;font-size:11px;cursor:pointer;">
            <i class="ph ph-trash"></i>
          </button>
        </div>
        <div class="prop-row">
          <span class="prop-label">系統</span>
          <select class="prop-select" onchange="Levels.updateLevel('${l.id}','system',this.value)">
            ${sysOpts(l.system)}
          </select>
        </div>
        <div class="prop-row">
          <span class="prop-label">高程 (mm)</span>
          <input class="prop-input" type="number" value="${l.elevMm}" step="50" min="0"
            style="${hasErr ? 'color:#f87171;border-color:#7f1d1d;' : ''}"
            onchange="Levels.updateLevel('${l.id}','elevMm',this.value)">
        </div>
        ${errs.map(e => `<div style="font-size:11px;color:#f87171;padding:2px 0;"><i class="ph ph-warning-circle"></i> ${e}</div>`).join('')}
      </div>`;
    });

    if (warnings.length) {
      html += `
      <div class="prop-group" style="border:1px solid #78350f;border-radius:8px;background:rgba(69,39,10,0.25);">
        <div class="prop-group-title" style="color:#fbbf24;">淨距警告</div>
        ${warnings.map(w => `<div style="font-size:11px;color:#fcd34d;padding:2px 0;">⚠ ${w}</div>`).join('')}
      </div>`;
    }

    html += `<p class="empty-hint" style="font-size:10px;">高程以機房地板面 y=0 起算；機房淨高取自「剖面」分頁的主機房層設定。</p>`;
    panel.innerHTML = html;

    const cnt = document.getElementById('level-count');
    if (cnt) cnt.textContent = `分層：${_state.levels.length}`;
  }

  return { init, activate, applyTemplate, addLevel, updateLevel, removeLevel, renderPanel, checkConflicts };

})();
