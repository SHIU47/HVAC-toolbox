// ── 設備清單預設規格編輯（設定全部設備的預設長寬高、容量、耗電與屬性） ──────────
const EquipTypes = (() => {
  const SKIP_TYPES = new Set(['dim', 'note', 'zone', 'room', 'pillar', 'wall', 'door', 'cut', 'hot_contain']);

  const CAPACITY_SPEC = {
    rack:          { key: 'kw',      label: 'IT 容量',   unit: 'kW' },
    netrack:       { key: 'kw',      label: 'IT 容量',   unit: 'kW' },
    cdu:           { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    l2a_cdu:       { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    crac:          { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    inrow:         { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    fanwall:       { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    sidecar:       { key: 'kw',      label: '冷卻容量',  unit: 'kW' },
    chiller:       { key: 'kw',      label: '製冷容量',  unit: 'kW' },
    drycooler:     { key: 'kw',      label: '排熱容量',  unit: 'kW' },
    cooling_tower: { key: 'kw',      label: '排熱容量',  unit: 'kW' },
    pump_station:  { key: 'flowM3h', label: '額定流量',  unit: 'm³/h' },
    plate_hex:     { key: 'kw',      label: '換熱容量',  unit: 'kW' },
    buffer_tank:   { key: 'volM3',   label: '有效容積',  unit: 'm³' },
    ups:           { key: 'kva',     label: '額定容量',  unit: 'kVA' },
    pdu:           { key: 'kva',     label: '額定容量',  unit: 'kVA' },
    genset:        { key: 'kva',     label: '額定容量',  unit: 'kVA' },
    transformer:   { key: 'kva',     label: '額定容量',  unit: 'kVA' },
    battery:       { key: 'kw',      label: '放電功率',  unit: 'kW' },
    firecab:       { key: 'kw',      label: '容量',      unit: 'kW' },
  };

  let _filterCat = 'all';
  let _overlayEl = null;

  function _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getCapacitySpec(type) {
    const def = typeof getObjDef === 'function' ? getObjDef(type) : null;
    if (def && def.isCustom) {
      return { key: def.capKey || 'kw', label: '額定容量', unit: def.capUnit || 'kW' };
    }
    return CAPACITY_SPEC[type] || { key: 'kw', label: '額定容量', unit: 'kW' };
  }

  function _getPowerKey(type, def) {
    if (!def || !Array.isArray(def.props)) return 'ratedPowerKw';
    if (def.props.some(p => p.key === 'fanKw')) return 'fanKw';
    if (def.props.some(p => p.key === 'motorKw')) return 'motorKw';
    return 'ratedPowerKw';
  }

  function _getEffectiveSpec(type) {
    const def = typeof getObjDef === 'function' ? getObjDef(type) : null;
    if (!def) return null;
    const base = {
      w: def.defaultW || 600,
      d: def.defaultD || 600,
      h: def.defaultH || 2000,
      weightKg: 0,
      ratedPowerKw: 0,
    };
    if (Array.isArray(def.props)) {
      def.props.forEach(p => {
        if (p.key && p.default !== undefined && p.type !== 'divider') base[p.key] = p.default;
      });
    }
    const user = typeof getUserTypeDefaults === 'function' ? getUserTypeDefaults(type) : {};
    return { def, vals: { ...base, ...user }, isCustom: typeof hasUserTypeDefaults === 'function' && hasUserTypeDefaults(type) };
  }

  function _listEditableTypes() {
    if (typeof OBJ_TYPES === 'undefined') return [];
    const sceneType = (typeof App !== 'undefined' && App.getScene && App.getScene()) ? App.getScene().type : null;
    const palette = typeof getToolPalette === 'function' ? getToolPalette(sceneType) : Object.keys(OBJ_TYPES);
    return palette.filter(t => {
      const def = OBJ_TYPES[t];
      return def && !def.hiddenFromLibrary && !SKIP_TYPES.has(t);
    });
  }

  function updateDefaultField(type, key, value) {
    if (typeof setUserTypeDefaults !== 'function') return;
    const patch = { [key]: value };
    if (type === 'rack' && key === 'cooling' && typeof defaultLiquidPct === 'function') {
      patch.liquidPct = defaultLiquidPct(value);
    }
    if (type === 'chiller' && key === 'coolType' && typeof CHILLER_COOLTYPE_DEFAULTS !== 'undefined') {
      const d = CHILLER_COOLTYPE_DEFAULTS[value];
      if (d) { patch.w = d.w; patch.d = d.d; patch.h = d.h; patch.cop = d.cop; }
    }
    setUserTypeDefaults(type, patch);
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    render();
  }

  function resetOne(type) {
    if (typeof resetUserTypeDefaults === 'function') resetUserTypeDefaults(type);
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    render();
  }

  function resetAll() {
    if (typeof resetAllUserTypeDefaults === 'function') resetAllUserTypeDefaults();
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    render();
    if (typeof Toast !== 'undefined') Toast.show('已恢復全部設備系統預設規格', 'info');
  }

  function placeType(type) {
    close();
    if (typeof App !== 'undefined' && App.setTool) {
      App.setTool(type);
    }
  }

  // 從左側設備清單單筆「⚙」按鈕開啟該設備的預設規格編輯視窗
  function openSingle(type) {
    const info = _getEffectiveSpec(type);
    if (!info) return;
    const { def, vals } = info;
    const spec = getCapacitySpec(type);
    const pwrKey = _getPowerKey(type, def);
    const extraProps = (def.props || []).filter(p =>
      p.type !== 'divider' && p.key !== 'label' && p.key !== 'w' && p.key !== 'd' && p.key !== 'h' &&
      p.key !== spec.key && p.key !== pwrKey && p.key !== 'weightKg'
    );

    const extraRows = extraProps.map(p => {
      const curVal = vals[p.key] ?? p.default ?? '';
      if (p.type === 'select' && Array.isArray(p.options)) {
        const opts = p.options.map(o => `<option value="${_esc(o.v)}" ${String(curVal) === String(o.v) ? 'selected' : ''}>${_esc(o.l)}</option>`).join('');
        return `<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${_esc(p.label)}</span>
          <select data-prop-key="${_esc(p.key)}" data-prop-type="select" style="width:160px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;">${opts}</select>
        </label>`;
      }
      if (p.type === 'number') {
        return `<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${_esc(p.label)}</span>
          <input type="number" step="${p.step || 1}" data-prop-key="${_esc(p.key)}" data-prop-type="number" value="${curVal}"
            style="width:160px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;text-align:right;" />
        </label>`;
      }
      return '';
    }).join('');

    const body = `
      <div id="equip-single-form" style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
        <p style="color:#94a3b8;margin:0 0 4px;">設定後，每次從左側清單擺放「<strong>${_esc(def.label)}</strong>」都會直接套用此數值。</p>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
          <label>長 W (mm)<input type="number" step="50" data-prop-key="w" data-prop-type="number" value="${Math.round(vals.w)}" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
          <label>深 D (mm)<input type="number" step="50" data-prop-key="d" data-prop-type="number" value="${Math.round(vals.d)}" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
          <label>高 H (mm)<input type="number" step="50" data-prop-key="h" data-prop-type="number" value="${Math.round(vals.h)}" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
        </div>
        <label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${_esc(spec.label)}（${_esc(spec.unit)}）</span>
          <input type="number" step="any" data-prop-key="${_esc(spec.key)}" data-prop-type="number" value="${vals[spec.key] ?? 0}"
            style="width:160px;padding:4px 6px;background:#0f172a;color:#38bdf8;border:1px solid #334155;border-radius:4px;text-align:right;" />
        </label>
        <label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>額定耗電 / 馬達 (kW)</span>
          <input type="number" step="0.1" data-prop-key="${_esc(pwrKey)}" data-prop-type="number" value="${vals[pwrKey] ?? 0}"
            style="width:160px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;text-align:right;" />
        </label>
        <label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>運轉重量 (kg)</span>
          <input type="number" step="10" data-prop-key="weightKg" data-prop-type="number" value="${Math.round(vals.weightKg || 0)}"
            style="width:160px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;text-align:right;" />
        </label>
        ${extraRows}
      </div>
    `;

    if (typeof Dialog !== 'undefined' && Dialog.show) {
      Dialog.show({
        title: `預設規格設定 — ${def.label}`,
        body,
        buttons: [
          {
            label: '儲存並開始擺放',
            primary: true,
            onClick: () => {
              _saveSingleForm(type);
              if (typeof App !== 'undefined' && App.setTool) App.setTool(type);
            }
          },
          {
            label: '僅儲存',
            onClick: () => _saveSingleForm(type)
          },
          {
            label: '恢復系統預設',
            onClick: () => resetOne(type)
          },
          { label: '取消', onClick: () => {} }
        ]
      });
    }
  }

  function _saveSingleForm(type) {
    const form = document.getElementById('equip-single-form');
    if (!form || typeof setUserTypeDefaults !== 'function') return;
    const patch = {};
    form.querySelectorAll('[data-prop-key]').forEach(el => {
      const k = el.dataset.propKey;
      patch[k] = el.dataset.propType === 'number' ? Number(el.value) : el.value;
    });
    if (type === 'rack' && patch.cooling && typeof defaultLiquidPct === 'function') {
      patch.liquidPct = defaultLiquidPct(patch.cooling);
    }
    setUserTypeDefaults(type, patch);
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    if (typeof Toast !== 'undefined') Toast.show('已儲存預設規格，擺放時將自動套用', 'success');
  }

  function addCustomEquip(spec) {
    if (typeof registerCustomEquipType !== 'function') return null;
    const entry = registerCustomEquipType(spec, true);
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    render();
    return entry;
  }

  function deleteCustom(type) {
    if (typeof removeCustomEquipType !== 'function') return false;
    const ok = removeCustomEquipType(type);
    if (ok) {
      if (typeof Library !== 'undefined' && Library.render) Library.render();
      render();
      if (typeof Toast !== 'undefined') Toast.show('已刪除自訂設備種類', 'info');
    }
    return ok;
  }

  function openAddCustomDialog() {
    if (typeof Dialog === 'undefined' || !Dialog.show) return;
    const catOpts = [
      { v: 'it', l: 'IT 設備' },
      { v: 'cooling', l: '冷卻' },
      { v: 'electrical', l: '電力' },
      { v: 'piping', l: '管路' },
      { v: 'mechanical', l: '機械' },
    ].map(c => `<option value="${c.v}">${c.l}</option>`).join('');
    const body = `
      <div id="custom-equip-form" style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
        <label style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>設備名稱</span>
          <input id="ce-label" type="text" placeholder="例：冷卻液過濾模組" style="width:190px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;" />
        </label>
        <div style="display:grid;grid-template-columns:1fr 90px;gap:8px;">
          <label>分類<select id="ce-cat" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;">${catOpts}</select></label>
          <label>顏色<input id="ce-color" type="color" value="#38bdf8" style="width:100%;height:28px;margin-top:3px;padding:1px;background:#0f172a;border:1px solid #334155;border-radius:4px;" /></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
          <label>長 W (mm)<input id="ce-w" type="number" step="50" value="800" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
          <label>深 D (mm)<input id="ce-d" type="number" step="50" value="800" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
          <label>高 H (mm)<input id="ce-h" type="number" step="50" value="2000" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 90px;gap:8px;">
          <label>額定容量<input id="ce-cap" type="number" step="any" value="0" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#38bdf8;border:1px solid #334155;border-radius:4px;"></label>
          <label>單位<select id="ce-unit" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"><option value="kW">kW</option><option value="kVA">kVA</option><option value="m³/h">m³/h</option><option value="m³">m³</option></select></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <label>額定耗電 (kW)<input id="ce-pwr" type="number" step="0.1" value="0" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
          <label>運轉重量 (kg)<input id="ce-wt" type="number" step="10" value="0" style="width:100%;margin-top:3px;padding:4px 6px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;"></label>
        </div>
      </div>
    `;
    const readForm = () => ({
      label: document.getElementById('ce-label')?.value?.trim() || '自訂設備',
      category: document.getElementById('ce-cat')?.value || 'mechanical',
      color: document.getElementById('ce-color')?.value || '#38bdf8',
      w: Number(document.getElementById('ce-w')?.value) || 800,
      d: Number(document.getElementById('ce-d')?.value) || 800,
      h: Number(document.getElementById('ce-h')?.value) || 2000,
      capacity: Number(document.getElementById('ce-cap')?.value) || 0,
      capUnit: document.getElementById('ce-unit')?.value || 'kW',
      ratedPowerKw: Number(document.getElementById('ce-pwr')?.value) || 0,
      weightKg: Number(document.getElementById('ce-wt')?.value) || 0,
    });
    Dialog.show({
      title: '新增自訂設備（加入左側設備清單）',
      body,
      buttons: [
        {
          label: '新增並開始擺放',
          primary: true,
          onClick: () => {
            const entry = addCustomEquip(readForm());
            if (entry) placeType(entry.type);
          }
        },
        {
          label: '新增到清單',
          onClick: () => {
            const entry = addCustomEquip(readForm());
            if (entry && typeof Toast !== 'undefined') Toast.show(`已新增「${entry.label}」到左側清單`, 'success');
          }
        },
        { label: '取消', onClick: () => {} }
      ]
    });
  }

  // ── JSON 匯出／匯入全部預設規格 ──
  function buildExportJSON() {
    return {
      kind: 'aidc-type-defaults',
      version: 1,
      exportedAt: new Date().toISOString(),
      typeDefaults: typeof getAllUserTypeDefaults === 'function' ? getAllUserTypeDefaults() : {},
      customEquipTypes: typeof getCustomEquipTypes === 'function' ? getCustomEquipTypes() : [],
    };
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(buildExportJSON(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `設備預設規格_${Date.now()}.json`;
    a.click();
    if (typeof Toast !== 'undefined') Toast.show('已匯出設備預設規格 JSON', 'success');
  }

  function importJSON(jsonStr) {
    const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
    const map = parsed?.typeDefaults && typeof parsed.typeDefaults === 'object' ? parsed.typeDefaults : null;
    if (!map && !Array.isArray(parsed?.customEquipTypes)) throw new Error('不支援的預設規格 JSON 格式');
    if (Array.isArray(parsed?.customEquipTypes) && typeof loadCustomEquipTypesFromList === 'function') {
      loadCustomEquipTypesFromList(parsed.customEquipTypes);
    }
    let count = 0;
    if (map) {
      Object.entries(map).forEach(([t, patch]) => {
        if (typeof OBJ_TYPES !== 'undefined' && OBJ_TYPES[t] && patch && typeof patch === 'object') {
          setUserTypeDefaults(t, patch);
          count++;
        }
      });
    }
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    render();
    return { imported: count };
  }

  function triggerImport() {
    const inp = document.getElementById('equip-defaults-file-input');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function _handleImportFile(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = importJSON(String(reader.result || ''));
        if (typeof Toast !== 'undefined') Toast.show(`已匯入 ${res.imported} 項設備預設規格`, 'success');
      } catch (err) {
        if (typeof Toast !== 'undefined') Toast.show(`匯入失敗：${err.message}`, 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function _ensureOverlay() {
    if (_overlayEl) return _overlayEl;
    const el = document.createElement('div');
    el.id = 'equip-schedule-overlay';
    el.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:950', 'display:none', 'flex-direction:column',
      'background:#0b1120', 'color:#e2e8f0', 'font-family:inherit'
    ].join(';');
    document.body.appendChild(el);
    _overlayEl = el;
    return el;
  }

  function open() {
    _ensureOverlay();
    _overlayEl.style.display = 'flex';
    render();
  }

  function close() {
    if (_overlayEl) _overlayEl.style.display = 'none';
  }

  function setFilterCat(cat) {
    _filterCat = cat || 'all';
    render();
  }

  function render() {
    if (!_overlayEl || _overlayEl.style.display === 'none') return;
    const allTypes = _listEditableTypes();
    const filtered = allTypes.filter(t => _filterCat === 'all' || (OBJ_TYPES[t]?.category || 'mechanical') === _filterCat);
    const catOrder = (typeof Library !== 'undefined' && Library.CATEGORY_ORDER)
      ? Library.CATEGORY_ORDER
      : ['it', 'cooling', 'electrical', 'piping', 'mechanical'];
    const catLabel = c => (typeof Library !== 'undefined' && Library.categoryLabel) ? Library.categoryLabel(c) : c;

    const catButtons = [
      `<button onclick="EquipTypes.setFilterCat('all')" style="text-align:left;padding:7px 10px;border-radius:6px;border:none;cursor:pointer;background:${_filterCat === 'all' ? '#0284c7' : 'transparent'};color:${_filterCat === 'all' ? '#fff' : '#cbd5e1'};display:flex;justify-content:space-between;">
        <span>全部設備</span><span>${allTypes.length}</span>
      </button>`,
      ...catOrder.map(cat => {
        const cnt = allTypes.filter(t => (OBJ_TYPES[t]?.category || 'mechanical') === cat).length;
        if (!cnt) return '';
        const active = _filterCat === cat;
        return `<button onclick="EquipTypes.setFilterCat('${cat}')" style="text-align:left;padding:6px 10px;border-radius:6px;border:none;cursor:pointer;background:${active ? '#0284c7' : 'transparent'};color:${active ? '#fff' : '#94a3b8'};display:flex;justify-content:space-between;font-size:12px;">
          <span>${_esc(catLabel(cat))}</span><span>${cnt}</span>
        </button>`;
      })
    ].join('');

    const rowsHtml = filtered.map(type => {
      const info = _getEffectiveSpec(type);
      if (!info) return '';
      const { def, vals, isCustom } = info;
      const spec = getCapacitySpec(type);
      const pwrKey = _getPowerKey(type, def);
      const hasCap = spec.key in vals;
      const nozCnt = Array.isArray(vals.nozzles) ? vals.nozzles.length : 0;
      const isConf = !!(vals.catalogRef && vals.catalogRef.confidential);
      return `
        <tr data-equip-type="${_esc(type)}" style="border-bottom:1px solid #1e293b;background:${isCustom ? 'rgba(56,189,248,0.06)' : 'transparent'};">
          <td style="padding:6px;font-weight:600;white-space:nowrap;">
            <i class="ph ${_esc(def.icon)}" style="margin-right:6px;color:#38bdf8;"></i>${_esc(def.label)}
            ${isConf ? '<span style="margin-left:6px;padding:1px 5px;background:#7f1d1d;color:#fecaca;border-radius:3px;font-size:10px;">機密</span>' : ''}
            ${isCustom ? '<span style="margin-left:6px;color:#38bdf8;font-size:10px;">● 已修改</span>' : ''}
          </td>
          <td style="padding:6px;color:#94a3b8;font-size:12px;">${_esc(catLabel(def.category || 'mechanical'))}</td>
          <td style="padding:6px;white-space:nowrap;">
            <input type="number" step="50" value="${Math.round(vals.w || 0)}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','w',Number(this.value))" style="width:62px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 5px;font-size:12px;text-align:right;">×
            <input type="number" step="50" value="${Math.round(vals.d || 0)}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','d',Number(this.value))" style="width:62px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 5px;font-size:12px;text-align:right;">×
            <input type="number" step="50" value="${Math.round(vals.h || 0)}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','h',Number(this.value))" style="width:62px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 5px;font-size:12px;text-align:right;">
          </td>
          <td style="padding:6px;"><input type="number" step="10" value="${Math.round(vals.weightKg || 0)}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','weightKg',Number(this.value))" style="width:72px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 6px;font-size:12px;text-align:right;"></td>
          <td style="padding:6px;white-space:nowrap;">
            ${hasCap ? `<input type="number" step="any" value="${vals[spec.key]}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','${_esc(spec.key)}',Number(this.value))" style="width:76px;background:#0f172a;color:#38bdf8;border:1px solid #334155;border-radius:4px;padding:3px 6px;font-size:12px;text-align:right;"> <span style="color:#94a3b8;font-size:11px;">${_esc(spec.unit)}</span>` : '<span style="color:#64748b;">—</span>'}
          </td>
          <td style="padding:6px;"><input type="number" step="0.1" value="${vals[pwrKey] ?? 0}" onchange="EquipTypes.updateDefaultField('${_esc(type)}','${_esc(pwrKey)}',Number(this.value))" style="width:72px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:3px 6px;font-size:12px;text-align:right;"></td>
          <td style="padding:6px;white-space:nowrap;">
            <button onclick="EquipTypes.editTypeNozzles('${_esc(type)}')" style="padding:3px 8px;background:#1e293b;color:${nozCnt ? '#34d399' : '#94a3b8'};border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:11px;">${nozCnt ? `${nozCnt} 口` : '管口'}</button>
          </td>
          <td style="padding:6px;white-space:nowrap;">
            <button onclick="EquipTypes.placeType('${_esc(type)}')" style="padding:4px 8px;background:#0284c7;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;margin-right:4px;">放置</button>
            <button onclick="EquipTypes.openSingle('${_esc(type)}')" style="padding:4px 8px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:12px;margin-right:4px;">詳細</button>
            ${isCustom ? `<button onclick="EquipTypes.resetOne('${_esc(type)}')" style="padding:4px 8px;background:#1e293b;color:#fbbf24;border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:12px;margin-right:4px;">還原預設</button>` : ''}
            ${def.isCustom ? `<button onclick="EquipTypes.deleteCustom('${_esc(type)}')" style="padding:4px 8px;background:#1e293b;color:#f87171;border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:12px;">刪除</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    _overlayEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 20px;border-bottom:1px solid #1e293b;background:#0f172a;">
        <div style="display:flex;align-items:center;gap:12px;">
          <strong style="font-size:16px;">設備預設規格表</strong>
          <span style="font-size:12px;color:#94a3b8;">設定後，從左側設備清單擺放出來的設備都會直接套用您的長寬高與能力能耗</span>
        </div>
        <div style="display:flex;gap:8px;">
          <button onclick="EquipTypes.openAddCustomDialog()" style="padding:6px 12px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600;">+ 新增自訂設備</button>
          <button onclick="EquipTypes.triggerCatalogImport()" style="padding:6px 10px;background:#0f766e;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600;">匯入規格庫 JSON</button>
          <button onclick="EquipTypes.triggerImport()" style="padding:6px 10px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;cursor:pointer;font-size:12px;">匯入設定</button>
          <button onclick="EquipTypes.exportJSON()" style="padding:6px 10px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;cursor:pointer;font-size:12px;">匯出設定</button>
          <button onclick="EquipTypes.resetAll()" style="padding:6px 10px;background:#1e293b;color:#fbbf24;border:1px solid #334155;border-radius:6px;cursor:pointer;font-size:12px;">全部恢復系統預設</button>
          <input id="equip-defaults-file-input" type="file" accept=".json" style="display:none;" onchange="EquipTypes._handleImportFile(this)" />
          <input id="equip-catalog-file-input" type="file" accept=".json" style="display:none;" onchange="EquipTypes._handleCatalogFile(this)" />
          <button onclick="EquipTypes.close()" style="padding:6px 12px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;">回到畫布 (Esc)</button>
        </div>
      </div>
      <div style="display:flex;flex:1;overflow:hidden;">
        <aside style="width:180px;border-right:1px solid #1e293b;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:4px;background:#0f172a;">
          ${catButtons}
        </aside>
        <main style="flex:1;overflow:auto;padding:16px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="border-bottom:2px solid #334155;color:#94a3b8;text-align:left;">
                <th style="padding:6px;">設備名稱</th>
                <th style="padding:6px;">分類</th>
                <th style="padding:6px;">W × D × H (mm)</th>
                <th style="padding:6px;">運轉重 (kg)</th>
                <th style="padding:6px;">額定容量 / 流量</th>
                <th style="padding:6px;">額定耗電 / 馬達 (kW)</th>
                <th style="padding:6px;">管口</th>
                <th style="padding:6px;">操作</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </main>
      </div>
    `;
  }

  function _nozzleSvgPreview(nozzles, dimsMm) {
    const w = Math.max(200, Number(dimsMm?.w) || 1200);
    const d = Math.max(200, Number(dimsMm?.d) || 1200);
    const pad = 40;
    const svgW = 280, svgH = 170;
    const sc = Math.min((svgW - pad * 2) / w, (svgH - pad * 2) / d);
    const bw = w * sc, bd = d * sc;
    const cx = svgW / 2, cy = svgH / 2;
    const dots = (nozzles || []).map(nz => {
      const px = cx + (Number(nz.offsetX) || 0) * sc;
      const py = cy + (Number(nz.offsetY) || 0) * sc;
      const col = nz.flowDir === 'in' ? '#38bdf8' : (nz.flowDir === 'out' ? '#f87171' : '#fbbf24');
      return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="${col}" stroke="#0f172a" stroke-width="1.5"/>` +
        `<text x="${(px + 7).toFixed(1)}" y="${(py + 3).toFixed(1)}" fill="#e2e8f0" font-size="9">${_esc(nz.role || nz.circuit)}</text>`;
    }).join('');
    return `<svg width="${svgW}" height="${svgH}" style="background:#020617;border:1px solid #334155;border-radius:6px;display:block;">
      <rect x="${(cx - bw / 2).toFixed(1)}" y="${(cy - bd / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bd.toFixed(1)}" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
      <text x="${cx}" y="${(cy - bd / 2 - 8).toFixed(1)}" text-anchor="middle" fill="#64748b" font-size="9">正面 (-Y)</text>
      <text x="${cx}" y="${(cy + bd / 2 + 14).toFixed(1)}" text-anchor="middle" fill="#64748b" font-size="9">背面 (+Y)</text>
      ${dots}
    </svg>`;
  }

  function _showHtmlModal({ title, body, buttons }) {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,0.75);display:flex;align-items:center;justify-content:center;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;width:min(760px,94vw);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 24px 48px rgba(0,0,0,0.6);';
    const hdr = document.createElement('div');
    hdr.style.cssText = 'padding:12px 16px;border-bottom:1px solid #1e293b;font-weight:600;font-size:14px;display:flex;justify-content:space-between;align-items:center;';
    hdr.innerHTML = `<span>${_esc(title)}</span>`;
    const bd = document.createElement('div');
    bd.style.cssText = 'padding:14px 16px;overflow:auto;flex:1;';
    bd.innerHTML = body;
    const ftr = document.createElement('div');
    ftr.style.cssText = 'padding:10px 16px;border-top:1px solid #1e293b;display:flex;justify-content:flex-end;gap:8px;';
    (buttons || []).forEach(b => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.label;
      btn.style.cssText = b.primary
        ? 'padding:6px 14px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600;'
        : 'padding:6px 14px;background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:6px;cursor:pointer;font-size:12px;';
      btn.onclick = () => { if (b.onClick) b.onClick(); ov.remove(); };
      ftr.appendChild(btn);
    });
    box.append(hdr, bd, ftr);
    ov.appendChild(box);
    document.body.appendChild(ov);
    return ov;
  }

  function openNozzleModal({ title, dimsMm, equipType, nozzles, onSave }) {
    if (typeof Nozzles === 'undefined') return;
    let draft = (nozzles || []).map((nz, i) => Nozzles.normalizeNozzle(nz, i, dimsMm, equipType));

    function buildBody() {
      const hasEst = draft.some(n => n.posEstimated);
      const cirOpts = cur => Nozzles.CIRCUITS.map(c => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${_esc(c.label)}</option>`).join('');
      const dirOpts = cur => Nozzles.FLOW_DIRS.map(c => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${_esc(c.label)}</option>`).join('');
      const connOpts = cur => Nozzles.CONN_TYPES.map(c => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${_esc(c.label)}</option>`).join('');
      const faceOpts = cur => `<option value="" ${!cur ? 'selected' : ''}>未明</option>` +
        Nozzles.FACES.map(c => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${_esc(c.label)}</option>`).join('');

      const rows = draft.map((nz, idx) => `
        <tr data-nz-idx="${idx}" style="border-bottom:1px solid #1e293b;">
          <td style="padding:3px;"><select data-f="circuit" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px;font-size:11px;">${cirOpts(nz.circuit)}</select></td>
          <td style="padding:3px;"><select data-f="flowDir" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px;font-size:11px;">${dirOpts(nz.flowDir)}</select></td>
          <td style="padding:3px;"><input data-f="dnMm" type="number" step="5" value="${nz.dnMm ?? ''}" placeholder="mm" style="width:54px;background:#0f172a;color:#38bdf8;border:1px solid #334155;border-radius:4px;padding:2px 4px;font-size:11px;text-align:right;"></td>
          <td style="padding:3px;"><select data-f="connType" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px;font-size:11px;">${connOpts(nz.connType)}</select></td>
          <td style="padding:3px;"><select data-f="face" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px;font-size:11px;">${faceOpts(nz.face)}</select></td>
          <td style="padding:3px;"><input data-f="offsetX" type="number" step="50" value="${Math.round(nz.offsetX)}" style="width:54px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px 4px;font-size:11px;text-align:right;"></td>
          <td style="padding:3px;"><input data-f="offsetY" type="number" step="50" value="${Math.round(nz.offsetY)}" style="width:54px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px 4px;font-size:11px;text-align:right;"></td>
          <td style="padding:3px;"><input data-f="elevMm" type="number" step="50" value="${Math.round(nz.elevMm)}" style="width:54px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px 4px;font-size:11px;text-align:right;"></td>
          <td style="padding:3px;"><button type="button" data-del="${idx}" style="padding:2px 6px;background:#7f1d1d;color:#fecaca;border:none;border-radius:4px;cursor:pointer;font-size:11px;">刪</button></td>
        </tr>`).join('');

      return `<div id="nz-editor-root" style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div style="display:flex;gap:12px;align-items:flex-start;">
          <div id="nz-svg-box">${_nozzleSvgPreview(draft, dimsMm)}</div>
          <div style="display:flex;flex-direction:column;gap:6px;flex:1;">
            <div style="color:#94a3b8;">設備外框：${Math.round(dimsMm?.w || 1200)} × ${Math.round(dimsMm?.d || 1200)} × ${Math.round(dimsMm?.h || 2000)} mm</div>
            ${hasEst ? '<div style="padding:4px 8px;background:rgba(245,158,11,0.15);border:1px solid #f59e0b;border-radius:4px;color:#fbbf24;font-size:11px;">⚠ 位置示意：未填精確座標之管口已依朝向均勻排列，請依原廠圖面調整</div>' : ''}
            <div style="display:flex;gap:6px;">
              <button type="button" id="nz-btn-add" style="padding:4px 10px;background:#0284c7;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:11px;">+ 新增管口</button>
              <button type="button" id="nz-btn-auto" style="padding:4px 10px;background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:11px;">依朝向自動排列</button>
            </div>
          </div>
        </div>
        <div style="max-height:240px;overflow:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="border-bottom:1px solid #334155;color:#94a3b8;text-align:left;">
              <th style="padding:3px;">迴路</th><th>方向</th><th>DN</th><th>接頭</th><th>朝向</th><th>X</th><th>Y</th><th>高程</th><th></th>
            </tr></thead>
            <tbody id="nz-tbody">${rows || '<tr><td colspan="9" style="padding:10px;text-align:center;color:#64748b;">尚無管口，請按「+ 新增管口」</td></tr>'}</tbody>
          </table>
        </div>
      </div>`;
    }

    function wireEvents() {
      const root = document.getElementById('nz-editor-root');
      if (!root) return;
      root.querySelectorAll('tr[data-nz-idx]').forEach(tr => {
        const idx = Number(tr.dataset.nzIdx);
        tr.querySelectorAll('select, input').forEach(el => {
          el.onchange = () => {
            const f = el.dataset.f;
            let val = el.value;
            if (f === 'dnMm' || f === 'offsetX' || f === 'offsetY' || f === 'elevMm') {
              val = val === '' ? null : Number(val);
            }
            if (f === 'face' && !val) val = null;
            draft[idx][f] = val;
            if (f === 'offsetX' || f === 'offsetY' || f === 'elevMm') draft[idx].posEstimated = false;
            if (f === 'circuit' || f === 'flowDir') draft[idx].role = Nozzles.inferRole(draft[idx].circuit, draft[idx].flowDir, equipType);
            const box = document.getElementById('nz-svg-box');
            if (box) box.innerHTML = _nozzleSvgPreview(draft, dimsMm);
          };
        });
      });
      root.querySelectorAll('button[data-del]').forEach(btn => {
        btn.onclick = () => {
          draft.splice(Number(btn.dataset.del), 1);
          refresh();
        };
      });
      const addBtn = document.getElementById('nz-btn-add');
      if (addBtn) addBtn.onclick = () => {
        draft.push(Nozzles.normalizeNozzle({ circuit: 'primary', flowDir: 'in', dnMm: 100, connType: 'flange', face: 'rear' }, draft.length, dimsMm, equipType));
        draft = Nozzles.placeNozzlesOnFace(draft, dimsMm, equipType);
        refresh();
      };
      const autoBtn = document.getElementById('nz-btn-auto');
      if (autoBtn) autoBtn.onclick = () => {
        draft.forEach(n => { n.posEstimated = true; });
        draft = Nozzles.placeNozzlesOnFace(draft, dimsMm, equipType);
        refresh();
      };
    }

    function refresh() {
      const root = document.getElementById('nz-editor-root');
      if (root && root.parentElement) {
        root.parentElement.innerHTML = buildBody();
        wireEvents();
      }
    }

    _showHtmlModal({
      title: `管口設定 — ${title}`,
      body: buildBody(),
      buttons: [
        { label: '套用管口設定', primary: true, onClick: () => onSave && onSave(draft) },
        { label: '取消' },
      ],
    });
    setTimeout(wireEvents, 20);
  }

  function editTypeNozzles(type) {
    const info = _getEffectiveSpec(type);
    if (!info) return;
    openNozzleModal({
      title: info.def.label,
      dimsMm: { w: info.vals.w, d: info.vals.d, h: info.vals.h },
      equipType: type,
      nozzles: info.vals.nozzles || [],
      onSave: list => {
        setUserTypeDefaults(type, { nozzles: list });
        render();
        if (typeof Toast !== 'undefined') Toast.show(`已更新「${info.def.label}」管口（${list.length} 口）`, 'info');
      },
    });
  }

  function triggerCatalogImport() {
    const inp = document.getElementById('equip-catalog-file-input');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function _handleCatalogFile(input) {
    const file = input?.files?.[0];
    if (!file) return;
    file.text().then(txt => {
      const items = Nozzles.importCatalogJson(txt);
      const curDefs = typeof getAllUserTypeDefaults === 'function' ? getAllUserTypeDefaults() : {};
      const diffs = Nozzles.diffCatalogAgainstDefaults(items, curDefs);
      const rows = items.slice(0, 60).map((it, idx) => `
        <tr style="border-bottom:1px solid #1e293b;">
          <td style="padding:4px;"><input type="checkbox" class="cat-imp-chk" data-idx="${idx}" checked></td>
          <td style="padding:4px;">${_esc(it.equipType)}</td>
          <td style="padding:4px;">${_esc(it.vendor)} ${_esc(it.model)}${it.confidential ? ' <span style="padding:1px 4px;background:#7f1d1d;color:#fecaca;border-radius:3px;font-size:10px;">機密</span>' : ''}</td>
          <td style="padding:4px;">${it.w || '—'}×${it.d || '—'}×${it.h || '—'}</td>
          <td style="padding:4px;">${it.nozzles.length ? `${it.nozzles.length} 口` : '無'}</td>
        </tr>`).join('');
      const diffHtml = diffs.length
        ? `<div style="margin-top:8px;padding:6px;background:rgba(245,158,11,0.12);border:1px solid #f59e0b;border-radius:4px;font-size:11px;color:#fbbf24;">
            偵測到 ${diffs.length} 類設備與現有設定不同，勾選後將更新對應預設規格。
          </div>` : '';
      _showHtmlModal({
        title: `從規格庫匯入（共 ${items.length} 筆）`,
        body: `<div style="max-height:320px;overflow:auto;font-size:12px;">
          <table style="width:100%;border-collapse:collapse;">
            <thead><tr style="border-bottom:1px solid #334155;color:#94a3b8;text-align:left;">
              <th style="padding:4px;"></th><th>類型</th><th>廠牌型號</th><th>尺寸 mm</th><th>管口</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>${diffHtml}
        </div>`,
        buttons: [
          {
            label: '套用勾選項目',
            primary: true,
            onClick: () => {
              let cnt = 0;
              document.querySelectorAll('.cat-imp-chk:checked').forEach(ch => {
                const it = items[Number(ch.dataset.idx)];
                if (!it) return;
                const patch = { catalogRef: it.catalogRef };
                if (it.w) patch.w = it.w;
                if (it.d) patch.d = it.d;
                if (it.h) patch.h = it.h;
                if (it.weightKg) patch.weightKg = it.weightKg;
                if (it.capacityKw) patch[getCapacitySpec(it.equipType).key] = it.capacityKw;
                if (it.powerKw) patch[_getPowerKey(it.equipType, OBJ_TYPES[it.equipType])] = it.powerKw;
                if (it.nozzles.length) patch.nozzles = it.nozzles;
                setUserTypeDefaults(it.equipType, patch);
                cnt++;
              });
              render();
              if (typeof Toast !== 'undefined') Toast.show(`已從規格庫套用 ${cnt} 筆預設規格`, 'info');
            },
          },
          { label: '取消' },
        ],
      });
    }).catch(e => {
      if (typeof Toast !== 'undefined') Toast.show('規格庫 JSON 匯入失敗：' + e.message, 'error');
    });
  }

  // 相容舊呼叫
  function getTypes() { return []; }
  function getTypeById() { return null; }
  function getTypesForCategory() { return []; }
  function isInstanceModified() { return false; }

  return {
    open, close, setFilterCat, render, openSingle, openAddCustomDialog,
    addCustomEquip, deleteCustom,
    updateDefaultField, resetOne, resetAll, placeType,
    openNozzleModal, editTypeNozzles, triggerCatalogImport, _handleCatalogFile,
    buildExportJSON, exportJSON, importJSON, triggerImport, _handleImportFile,
    getCapacitySpec, getTypes, getTypeById, getTypesForCategory, isInstanceModified,
  };
})();
window.EquipTypes = EquipTypes;
