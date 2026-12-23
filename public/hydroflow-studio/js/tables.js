(function (global) {
  'use strict';

  // ── 設備表 / 管段表：像試算表一樣逐格輸入，Enter 往下、Ctrl+Enter 套用同型/同起點 ──
  const D = global.HF_EQUIP;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f0 = v => (v == null || !Number.isFinite(v)) ? '—' : Math.round(v).toLocaleString();
  const f1 = v => (v == null || !Number.isFinite(v)) ? '—' : v.toFixed(1);
  let host = null, api = null, tab = 'equip', open = false;

  const defOf = n => D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;

  function cell(id, f, v, o = {}) {
    if (o.off) return '<td class="r na">—</td>';
    return `<td class="ed"><input ${o.text ? 'type="text"' : `type="number" step="${o.step || 1}" min="${o.min ?? 0}"`} data-id="${id}" data-f="${f}" ${o.empty ? 'data-empty="1"' : ''} value="${esc(v ?? '')}" placeholder="${esc(o.ph || '')}" aria-label="${esc(o.label || f)}"></td>`;
  }

  function status(n, def, c) {
    if (c.orphanIds.includes(n.id)) return '<span class="check-pill warn">未連線</span>';
    if (n.isStandby) return '<span class="check-pill" style="background:#EEF2F7;color:#475569">備用</span>';
    const s = c.sourceInfo[n.id];
    if (s && s.loadPct > 100) return `<span class="check-pill fail">超載 ${Math.round(s.loadPct)}%</span>`;
    if (c.freezeIds.includes(n.id)) return '<span class="check-pill fail">凍結風險</span>';
    if (c.hxInfo[n.id]?.cross) return '<span class="check-pill fail">溫度交叉</span>';
    if (c.pumpDuty[n.id]?.motorOver) return '<span class="check-pill fail">馬達超過 400 kW</span>';
    if (s && s.lowDt) return '<span class="check-pill warn">低 ΔT</span>';
    if (s && s.loadPct != null) return `<span class="check-pill pass">負載 ${Math.round(s.loadPct)}%</span>`;
    return '<span class="check-pill pass">OK</span>';
  }

  function equipRows(st) {
    const c = st.computed, order = {};
    D.CATEGORIES.forEach((k, i) => { order[k.id] = i; });
    const list = st.nodes.slice().sort((a, b) => order[defOf(a).cat] - order[defOf(b).cat] || a.type.localeCompare(b.type) || String(a.tag).localeCompare(String(b.tag), 'zh-Hant', { numeric: true }));
    let last = null;
    return list.map(n => {
      const d = defOf(n), t = c.temps[n.id] || {}, L = c.nodeLossInfo[n.id] || {}, pump = c.pumpDuty[n.id], s = c.sourceInfo[n.id];
      const src = d.role === 'source', term = d.role === 'terminal', hx = d.role === 'hx';
      const cap = src ? cell(n.id, 'capRt', n.capRt, { step: 25, empty: 1, ph: s ? `建議 ${s.sugRt}` : '', label: '額定 RT' }) : cell(n.id, 'kw', n.kw, { step: 10, off: !term, label: '單台 kW' });
      const res = pump ? `${f1(pump.headM)} m · ${D.motorText(pump.motorKw, pump.motorOver)}` : (s && s.cop ? `${f0(s.unitRt)} RT/台 · ${f0(s.kwe)} kWe` : (hx ? `二次 ${f0(c.hxSecKw[n.id])} kW` : (term ? `${f0((n.kw || 0) * D.dutyUnits(n))} kW` : '—')));
      const head = n.type !== last ? `<tr class="grp"><td colspan="11">${esc(d.name)}<span>${d.abbr} · ${list.filter(x => x.type === n.type).length} 列</span></td></tr>` : '';
      last = n.type;
      return `${head}<tr data-row="${n.id}" class="${st.selectedNodeIds.has(n.id) ? 'selected' : ''}">
        ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}
        ${cell(n.id, 'qty', D.dutyUnits(n), { min: 1, off: !D.canGroup(d), label: '運轉台數' })}
        ${cell(n.id, 'standby', D.standbyUnits(n), { off: !D.hasStandby(d), label: '備用台數' })}
        ${cap}<td class="u">${src ? 'RT' : (term ? 'kW' : '')}</td>
        ${cell(n.id, 'dt', n.dt ?? d.defaultDt, { step: 0.5, min: 0.5, off: !(src || term || hx), label: 'ΔT' })}
        ${cell(n.id, 'equipDpKpa', n.equipDpKpa ?? d.defaultEquipDp, { step: 5, off: d.cat === 'cat_pump' || d.role === 'accessory', label: '本體 ΔP' })}
        <td class="r mono">${f0(c.nodeTotalOutLpm[n.id])}</td>
        <td class="r mono">${t.sup != null && t.ret != null ? `${f1(t.sup)} / ${f1(t.ret)}` : '—'}</td>
        <td class="r mono">${res}</td><td>${status(n, d, c)}</td></tr>`;
    }).join('');
  }

  function pipeRows(st) {
    const c = st.computed;
    const tag = id => esc(c.nodeMap[id]?.tag || '');
    const list = Object.values(c.pipeResults).sort((a, b) => (a.loopType + (c.nodeMap[a.upId]?.tag || '')).localeCompare(b.loopType + (c.nodeMap[b.upId]?.tag || ''), 'zh-Hant', { numeric: true }));
    return list.map(p => `<tr data-row="${p.id}" class="${st.selectedPipeId === p.id ? 'selected' : ''}">
      <td><b style="color:${(D.LOOP_SYSTEMS[p.loopType] || D.LOOP_SYSTEMS.CHWS).ink}">${p.loopType}</b></td><td class="nm">${tag(p.upId)} → ${tag(p.dnId)}</td>
      ${cell(p.id, 'lengthM', p.lengthM ?? 15, { step: 1, label: '單程長' })}
      ${cell(p.id, 'fittingPct', p.fittingPct ?? 25, { step: 5, label: '管件餘裕' })}
      <td class="ed"><select data-id="${p.id}" data-f="material" aria-label="材質">${Object.entries(D.MATERIALS).map(([k, m]) => `<option value="${k}" ${(p.material || 'steel') === k ? 'selected' : ''}>${esc(m.label.split(' (')[0])}</option>`).join('')}</select></td>
      <td class="ed"><select data-id="${p.id}" data-f="manualDn" aria-label="管徑"><option value="">自動 DN${p.autoDn}</option>${(D.MATERIALS[p.material] || D.MATERIALS.steel).sizes.map(s => `<option value="${s.dn}" ${Number(p.manualDn) === s.dn ? 'selected' : ''}>DN${s.dn}</option>`).join('')}</select></td>
      <td class="r mono">${f0(p.flowLpm)}</td><td class="r mono ${p.warning ? 'bad' : ''}">${p.v.toFixed(2)}</td><td class="r mono ${p.dpHigh ? 'bad' : ''}">${f0(p.dpPerM)}</td><td class="r mono"><b>${f1(p.loopDpKpa)}</b></td>
      <td>${p.warning ? '<span class="check-pill fail">超速</span>' : (p.dpHigh ? '<span class="check-pill warn">高摩阻</span>' : (c.criticalPipeIds.has(p.id) ? '<span class="check-pill warn">最不利</span>' : (p.isReturn ? '<span class="check-pill" style="background:#EEF2F7;color:#475569">回水示意</span>' : '<span class="check-pill pass">OK</span>')))}</td></tr>`).join('');
  }

  const HEAD = {
    equip: ['編號', '運轉', '備用', '單台能力', '', 'ΔT °C', '本體 ΔP kPa', 'LPM', '供 / 回 °C', '計算結果', '狀態'],
    pipe: ['迴路', '起 → 終', '單程長 m', '管件 %', '材質', '管徑', 'LPM', 'm/s', 'Pa/m', '迴路 kPa', '檢核']
  };

  const NUM = new Set(['運轉', '備用', '單台能力', 'ΔT °C', '本體 ΔP kPa', 'LPM', '供 / 回 °C', '計算結果', '單程長 m', '管件 %', 'm/s', 'Pa/m', '迴路 kPa']);

  function render() {
    if (!open || !host) return;
    const st = api.state;
    const wrap = host.querySelector('.tbl-scroll');
    const top = wrap ? wrap.scrollTop : 0;
    const act = document.activeElement;
    const key = act && host.contains(act) && act.dataset.id ? [act.dataset.id, act.dataset.f] : null;
    host.innerHTML = `
      <div class="tbl-bar">
        <div class="seg-sm"><button type="button" data-tab="equip" class="${tab === 'equip' ? 'on' : ''}" aria-pressed="${tab === 'equip'}">設備表 (${st.nodes.length})</button><button type="button" data-tab="pipe" class="${tab === 'pipe' ? 'on' : ''}" aria-pressed="${tab === 'pipe'}">管段表 (${st.pipes.length})</button></div>
        <span class="hint"><kbd>Enter</kbd> 往下一列　<kbd>Ctrl+Enter</kbd> ${tab === 'equip' ? '套用到所有同型設備' : '套用到同起點的所有管段'}　點列可在圖面定位</span>
        <button type="button" class="btn dock-btn" data-close>收合 ▾</button>
      </div>
      <div class="tbl-scroll"><table class="sheet"><thead><tr>${HEAD[tab].map(h => `<th${NUM.has(h) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead>
      <tbody>${(tab === 'equip' ? equipRows(st) : pipeRows(st)) || `<tr><td colspan="11" class="na">圖面上還沒有${tab === 'equip' ? '設備' : '管段'}</td></tr>`}</tbody></table></div>`;
    host.querySelector('.tbl-scroll').scrollTop = top;
    if (key) focusCell(key[0], key[1]);
  }
  function focusCell(id, f) {
    const e = [...host.querySelectorAll('[data-id]')].find(x => x.dataset.id === id && x.dataset.f === f);
    if (e) { e.focus({ preventScroll: false }); if (e.select) e.select(); }
  }

  function commit(el, spread) {
    const st = api.state, id = el.dataset.id, f = el.dataset.f;
    const items = tab === 'equip' ? st.nodes : st.pipes;
    const it = items.find(x => x.id === id);
    if (!it) return;
    let v = el.value.trim();
    if (f === 'manualDn') v = v ? Number(v) : null;
    else if (f !== 'tag' && f !== 'material') {
      if (v === '' && el.dataset.empty) v = null;
      else {
        v = parseFloat(v);
        if (!Number.isFinite(v)) { el.value = el.defaultValue; return; }
        v = Math.max(Number(el.min) || 0, v);
        if (f === 'qty' || f === 'standby') v = Math.round(v);
      }
    }
    let targets = [it];
    if (spread && f !== 'tag') {
      const r = st.computed.pipeResults;
      targets = tab === 'equip' ? items.filter(x => x.type === it.type) : items.filter(x => r[x.id] && r[x.id].upId === r[id].upId);
    }
    const dirty = targets.filter(x => (x[f] ?? null) !== v);
    if (!dirty.length) return;
    api.pushHistory();
    dirty.forEach(x => { x[f] = v; if (f === 'qty' || f === 'standby') global.HF_OPS.fixStandby(x); });
    // 資料立即寫入；重畫等焦點移到下一格、滑鼠放開後，Tab 與點擊才不會落空
    api.whenReleased(api.recompute);
    if (spread) api.toast(`已套用到 ${targets.length} 列`);
  }

  function init(el, a) {
    host = el; api = a;
    host.addEventListener('change', e => {
      const t = e.target;
      if (!t.dataset.id) return;
      commit(t, false);
    });
    host.addEventListener('keydown', e => {
      const t = e.target;
      e.stopPropagation();
      if (e.key === 'Escape') { t.blur(); return; }
      if (e.key !== 'Enter' || !t.dataset || !t.dataset.id) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { commit(t, true); return; }
      const col = [...host.querySelectorAll('[data-id]')].filter(x => x.dataset.f === t.dataset.f);
      const nx = col[col.indexOf(t) + (e.shiftKey ? -1 : 1)];
      if (nx) { nx.focus(); if (nx.select) nx.select(); } else t.blur();
    });
    host.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) return toggle(false);
      const tb = e.target.closest('[data-tab]');
      if (tb) { tab = tb.dataset.tab; render(); return; }
      if (e.target.closest('input,select')) return;
      const row = e.target.closest('[data-row]');
      if (row) api.locate(tab === 'equip' ? 'node' : 'pipe', row.dataset.row);
    });
  }
  function toggle(on, which) {
    if (which) tab = which;
    open = on == null ? !open : on;
    host.hidden = !open;
    render();
    return open;
  }

  global.HF_TABLES = { init, render, toggle, isOpen: () => open };
})(typeof window !== 'undefined' ? window : globalThis);
