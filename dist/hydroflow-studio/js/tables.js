(function (global) {
  'use strict';

  // ── 設備表 / 管段表 V3：分類子頁、區域篩選、搜尋、僅看告警、控制閥快改 ──
  const D = global.HF_EQUIP;
  const TRIM = global.HF_TRIM;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f0 = v => (v == null || !Number.isFinite(v)) ? '—' : Math.round(v).toLocaleString();
  const f1 = v => (v == null || !Number.isFinite(v)) ? '—' : v.toFixed(1);
  let host = null, api = null, tab = 'equip', cat = 'all', zoneF = '', query = '', warnOnly = false, open = false;

  const defOf = n => D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;

  function cell(id, f, v, o = {}) {
    if (o.off) return '<td class="r na">—</td>';
    return `<td class="ed"><input ${o.text ? 'type="text"' : `type="number" step="${o.step || 1}" min="${o.min ?? 0}"${o.max != null ? ` max="${o.max}"` : ''}`} ${o.list ? `list="${o.list}"` : ''} data-id="${id}" data-f="${f}" ${o.empty ? 'data-empty="1"' : ''} value="${esc(v ?? '')}" placeholder="${esc(o.ph || '')}" aria-label="${esc(o.label || f)}"></td>`;
  }

  function hasWarn(n, c) {
    if (c.orphanIds.includes(n.id)) return true;
    const s = c.sourceInfo[n.id], pd = c.pumpDuty[n.id], va = c.valveAuth?.[n.id];
    if (s && (s.loadPct > 100 || s.lowDt)) return true;
    if (c.freezeIds.includes(n.id) || c.hxInfo[n.id]?.cross) return true;
    if (pd && (pd.motorOver || pd.npshWarn)) return true;
    if (va && va.lowAuth) return true;
    return false;
  }

  function status(n, def, c) {
    if (c.orphanIds.includes(n.id)) return '<span class="check-pill warn">未連線</span>';
    if (n.isStandby) return '<span class="check-pill muted">備用</span>';
    const s = c.sourceInfo[n.id], pd = c.pumpDuty[n.id], va = c.valveAuth?.[n.id];
    if (s && s.loadPct > 100) return `<span class="check-pill fail">超載 ${Math.round(s.loadPct)}%</span>`;
    if (c.freezeIds.includes(n.id)) return '<span class="check-pill fail">凍結風險</span>';
    if (c.hxInfo[n.id]?.cross) return '<span class="check-pill fail">溫度交叉</span>';
    if (pd?.npshWarn) return '<span class="check-pill fail">氣蝕風險</span>';
    if (pd?.motorOver) return '<span class="check-pill fail">＞400 kW</span>';
    if (va?.lowAuth) return `<span class="check-pill warn">β ${Math.round(va.authority * 100)}%</span>`;
    if (s && s.lowDt) return '<span class="check-pill warn">低 ΔT</span>';
    if (va?.cautionAuth) return `<span class="check-pill ok-soft">β ${Math.round(va.authority * 100)}%</span>`;
    if (s && s.loadPct != null) return `<span class="check-pill pass">負載 ${Math.round(s.loadPct)}%</span>`;
    return '<span class="check-pill pass">OK</span>';
  }

  const catOf = n => {
    const d = defOf(n);
    if (d.role === 'source' || n.type === 'COOLING_TOWER') return 'src';
    if (d.cat === 'cat_pump') return 'pump';
    if (d.role === 'hx' || d.role === 'distribution' || d.role === 'passthrough' || d.role === 'accessory') return 'mid';
    return 'term';
  };

  function valveTypeOf(n) {
    const d = defOf(n), t = TRIM.getTrim(n, d);
    if ((Number(t.in?.picv) || 0) + (Number(t.out?.picv) || 0) > 0) return 'picv';
    if ((Number(t.in?.cv2) || 0) + (Number(t.out?.cv2) || 0) > 0) return 'cv2';
    return 'none';
  }

  function unitCell(n, d) {
    if (n.isStandby) return `<td><button type="button" class="sb-tog on" data-act="toggle-sb" data-id="${n.id}">備用</button></td>`;
    if (D.hasStandby(d) && D.dutyUnits(n) + D.standbyUnits(n) === 1) {
      return `<td><button type="button" class="sb-tog" data-act="toggle-sb" data-id="${n.id}" title="切為備用機">1 運</button></td>`;
    }
    return cell(n.id, 'qty', D.dutyUnits(n), { min: 1, off: !D.canGroup(d), label: '運轉台數' });
  }

  function equipRows(st) {
    const c = st.computed, order = {};
    D.CATEGORIES.forEach((k, i) => { order[k.id] = i; });
    const q = query.trim().toLowerCase();
    const list = st.nodes.filter(n => {
      if (cat !== 'all' && catOf(n) !== cat) return false;
      if (zoneF && String(n.zone || '') !== zoneF) return false;
      if (warnOnly && !hasWarn(n, c)) return false;
      if (q && !`${n.tag || ''} ${defOf(n).name} ${n.zone || ''}`.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => order[defOf(a).cat] - order[defOf(b).cat] || a.type.localeCompare(b.type) || String(a.tag).localeCompare(String(b.tag), 'zh-Hant', { numeric: true }));

    let last = null;
    const cols = HEAD_OF().length;
    return list.map(n => {
      const d = defOf(n), t = c.temps[n.id] || {}, pump = c.pumpDuty[n.id], s = c.sourceInfo[n.id], ti = c.towerInfo[n.id], va = c.valveAuth?.[n.id];
      const src = d.role === 'source', term = d.role === 'terminal', hx = d.role === 'hx', isCt = n.type === 'COOLING_TOWER';
      const head = n.type !== last ? `<tr class="grp"><td colspan="${cols}">${esc(d.name)}<span>${d.abbr} · ${list.filter(x => x.type === n.type).length} 列</span></td></tr>` : '';
      last = n.type;
      const sel = st.selectedNodeIds.has(n.id) ? 'selected' : '';
      const zCell = cell(n.id, 'zone', n.zone || '', { text: 1, list: 'zoneDatalist', ph: '區域', label: '區域 Zone' });

      if (cat === 'src') {
        return `${head}<tr data-row="${n.id}" class="${sel}">
          ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}${zCell}
          ${unitCell(n, d)}${cell(n.id, 'standby', D.standbyUnits(n), { off: !D.hasStandby(d) || n.isStandby, label: '備用台數' })}
          ${src ? cell(n.id, 'capRt', n.capRt, { step: 25, empty: 1, ph: s ? `${s.sugRt}` : '', label: '額定 RT' }) : '<td class="r na">—</td>'}
          ${src ? cell(n.id, 'supT', n.supT ?? d.supT ?? 7, { step: 0.5, min: -20, max: 30, label: '供水 °C' }) : cell(n.id, 'cwSupT', n.cwSupT ?? d.cwSupT, { step: 0.5, min: 5, max: 45, label: '出水 °C' })}
          ${src ? cell(n.id, 'dt', n.dt ?? d.defaultDt, { step: 0.5, min: 0.5, label: 'ΔT' }) : '<td class="r na">—</td>'}
          ${src && d.cop ? cell(n.id, 'cop', n.cop ?? d.cop, { step: 0.1, min: 1, max: 40, label: 'COP' }) : '<td class="r na">—</td>'}
          ${isCt ? cell(n.id, 'staticLiftM', n.staticLiftM ?? d.staticLiftM, { step: 0.5, max: 30, label: '靜揚程 m' }) : cell(n.id, 'equipDpKpa', n.equipDpKpa ?? d.defaultEquipDp, { step: 5, label: '蒸發 ΔP' })}
          ${src && d.waterCooled ? cell(n.id, 'cwDt', n.cwDt ?? 5, { step: 0.5, min: 1, label: '冷卻 ΔT' }) : '<td class="r na">—</td>'}
          <td class="r mono">${isCt ? `${f0(ti?.kw)} kW` : (s ? `${f0(s.unitRt)} RT` : '—')}</td>
          <td>${status(n, d, c)}</td></tr>`;
      }
      if (cat === 'pump') {
        const pd = pump || {};
        return `${head}<tr data-row="${n.id}" class="${sel}">
          ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}${zCell}
          ${unitCell(n, d)}${cell(n.id, 'standby', D.standbyUnits(n), { off: n.isStandby, label: '備用台數' })}
          ${cell(n.id, 'eta', Math.round((Number(n.eta) || d.eta || 0.75) * 100), { step: 1, min: 30, max: 92, label: '效率 %' })}
          ${cell(n.id, 'headM', n.headM || '', { step: 1, empty: 1, ph: '自動', label: '手動揚程 m' })}
          ${pd.npshaM != null || n.type === 'CW_PUMP' ? cell(n.id, 'suctionHeadM', n.suctionHeadM ?? d.suctionHeadM ?? 1.5, { step: 0.5, min: -10, max: 20, label: '吸入水頭 m' }) : '<td class="r na">—</td>'}
          <td class="r mono ${pd.npshWarn ? 'bad' : ''}">${pd.npshaM != null ? `${f1(pd.npshaM)} / ${f1(pd.npshrM)}` : '—'}</td>
          <td class="r mono">${pd.isStandby ? '—' : f0(pd.perLpm)}</td>
          <td class="r mono">${f1(pd.headM)}</td>
          <td class="r mono ${pd.motorOver ? 'bad' : ''}">${pd.isStandby ? '備用' : D.motorText(pd.motorKw, pd.motorOver)}</td>
          <td>${status(n, d, c)}</td></tr>`;
      }
      if (cat === 'term') {
        const vt = valveTypeOf(n);
        const vdp = vt === 'none' ? null : TRIM.itemDp(n, vt);
        const capLabel = st.capUnit === 'RT' ? (Number(n.kw || 0) / 3.51685).toFixed(1) : (n.kw ?? d.defaultKw);
        return `${head}<tr data-row="${n.id}" class="${sel}">
          ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}${zCell}
          ${cell(n.id, 'qty', D.dutyUnits(n), { min: 1, label: '台數' })}
          ${cell(n.id, st.capUnit === 'RT' ? 'capKwFromRt' : 'kw', capLabel, { step: st.capUnit === 'RT' ? 2 : 10, label: `單台 ${st.capUnit}` })}
          ${cell(n.id, 'dt', n.dt ?? d.defaultDt, { step: 0.5, min: 0.5, label: 'ΔT' })}
          ${cell(n.id, 'equipDpKpa', n.equipDpKpa ?? d.defaultEquipDp, { step: 5, label: '盤管 ΔP' })}
          <td class="ed"><select data-id="${n.id}" data-f="valveType" aria-label="控制閥"><option value="cv2" ${vt === 'cv2' ? 'selected' : ''}>2WV 二通閥</option><option value="picv" ${vt === 'picv' ? 'selected' : ''}>PICV 壓差無關</option><option value="none" ${vt === 'none' ? 'selected' : ''}>無控制閥</option></select></td>
          ${vt === 'none' ? '<td class="r na">—</td>' : cell(n.id, `trimDp:${vt}`, vdp, { step: 5, min: 0, label: '閥 ΔP' })}
          <td class="r mono">${va ? `${va.cv.toFixed(1)} / ${va.isPicv ? 'PICV' : Math.round(va.authority * 100) + '%'}` : '—'}</td>
          <td class="r mono">${f0(c.nodeTotalOutLpm[n.id])}</td>
          <td>${status(n, d, c)}</td></tr>`;
      }
      if (cat === 'mid') {
        const outs = D.OUTS[n.type];
        return `${head}<tr data-row="${n.id}" class="${sel}">
          ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}${zCell}
          ${unitCell(n, d)}
          ${hx ? cell(n.id, 'dt', n.dt ?? d.defaultDt, { step: 0.5, min: 0.5, label: '一次 ΔT' }) : '<td class="r na">—</td>'}
          ${hx ? cell(n.id, 'approach', n.approach ?? d.approach ?? 1.5, { step: 0.5, label: '趨近 °C' }) : '<td class="r na">—</td>'}
          ${cell(n.id, 'equipDpKpa', n.equipDpKpa ?? d.defaultEquipDp, { step: 5, off: d.role === 'accessory', label: '一次 ΔP' })}
          ${hx ? cell(n.id, 'secDpKpa', n.secDpKpa ?? d.secDp ?? 25, { step: 5, label: '二次 ΔP' }) : '<td class="r na">—</td>'}
          ${outs ? cell(n.id, 'outs', D.outCount(n), { min: 1, max: D.MAX_OUTS, label: '出口孔數' }) : '<td class="r na">—</td>'}
          <td class="r mono">${f0(c.nodeTotalOutLpm[n.id])}</td>
          <td>${status(n, d, c)}</td></tr>`;
      }

      // 'all' 視圖
      const cap = src ? cell(n.id, 'capRt', n.capRt, { step: 25, empty: 1, ph: s ? `${s.sugRt}` : '', label: '額定 RT' }) : cell(n.id, 'kw', n.kw, { step: 10, off: !term, label: '單台 kW' });
      const res = pump ? (pump.isStandby ? '備用' : `${f1(pump.headM)} m · ${D.motorText(pump.motorKw, pump.motorOver)}`) : (s && s.cop ? `${f0(s.unitRt)} RT · ${f0(s.kwe)} kWe` : (hx ? `二次 ${f0(c.hxSecKw[n.id])} kW` : (term ? `${f0((n.kw || 0) * D.dutyUnits(n))} kW${va ? ` · ${va.isPicv ? 'PICV' : 'β' + Math.round(va.authority * 100) + '%'}` : ''}` : '—')));
      return `${head}<tr data-row="${n.id}" class="${sel}">
        ${cell(n.id, 'tag', n.tag, { text: 1, label: '編號' })}
        ${zCell}
        ${unitCell(n, d)}
        ${cell(n.id, 'standby', D.standbyUnits(n), { off: !D.hasStandby(d) || n.isStandby, label: '備用台數' })}
        ${cap}
        ${cell(n.id, 'dt', n.dt ?? d.defaultDt, { step: 0.5, min: 0.5, off: !(src || term || hx), label: 'ΔT' })}
        ${cell(n.id, 'equipDpKpa', n.equipDpKpa ?? d.defaultEquipDp, { step: 5, off: d.cat === 'cat_pump' || d.role === 'accessory', label: '本體 ΔP' })}
        <td class="r mono">${f0(c.nodeTotalOutLpm[n.id])}</td>
        <td class="r mono">${t.sup != null && t.ret != null ? `${f1(t.sup)} / ${f1(t.ret)}` : (ti?.ret != null ? `${f1(ti.sup)} / ${f1(ti.ret)}` : '—')}</td>
        <td class="r mono">${res}</td><td>${status(n, d, c)}</td></tr>`;
    }).join('');
  }

  function pipeRows(st) {
    const c = st.computed;
    const tag = id => esc(c.nodeMap[id]?.tag || '');
    const q = query.trim().toLowerCase();
    const list = Object.values(c.pipeResults).filter(p => {
      if (warnOnly && !p.warning && !p.dpHigh) return false;
      if (q && !`${p.loopType} ${c.nodeMap[p.upId]?.tag || ''} ${c.nodeMap[p.dnId]?.tag || ''} dn${p.dn}`.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => (a.loopType + (c.nodeMap[a.upId]?.tag || '')).localeCompare(b.loopType + (c.nodeMap[b.upId]?.tag || ''), 'zh-Hant', { numeric: true }));
    return list.map(p => `<tr data-row="${p.id}" class="${st.selectedPipeId === p.id ? 'selected' : ''}">
      <td><b style="color:${(D.LOOP_SYSTEMS[p.loopType] || D.LOOP_SYSTEMS.CHWS).ink}">${p.loopType}</b></td><td class="nm">${tag(p.upId)} → ${tag(p.dnId)}</td>
      ${cell(p.id, 'lengthM', p.lengthM ?? 15, { step: 1, label: '單程長' })}
      ${cell(p.id, 'fittingPct', p.fittingPct ?? 25, { step: 5, label: '管件餘裕' })}
      <td class="ed"><select data-id="${p.id}" data-f="material" aria-label="材質">${Object.entries(D.MATERIALS).map(([k, m]) => `<option value="${k}" ${(p.material || 'steel') === k ? 'selected' : ''}>${esc(m.label.split(' (')[0])}</option>`).join('')}</select></td>
      <td class="ed"><select data-id="${p.id}" data-f="manualDn" aria-label="管徑"><option value="">自動 DN${p.autoDn}</option>${(D.MATERIALS[p.material] || D.MATERIALS.steel).sizes.map(s => `<option value="${s.dn}" ${Number(p.manualDn) === s.dn ? 'selected' : ''}>DN${s.dn}</option>`).join('')}</select></td>
      <td class="r mono">${f0(p.flowLpm)}</td><td class="r mono ${p.warning ? 'bad' : ''}">${p.v.toFixed(2)}</td><td class="r mono ${p.dpHigh ? 'bad' : ''}">${f0(p.dpPerM)}</td><td class="r mono"><b>${f1(p.loopDpKpa)}</b></td>
      <td>${p.warning ? '<span class="check-pill fail">超速</span>' : (p.dpHigh ? '<span class="check-pill warn">高摩阻</span>' : (c.criticalPipeIds.has(p.id) ? '<span class="check-pill warn">最不利</span>' : (p.isReturn ? '<span class="check-pill muted">回水示意</span>' : '<span class="check-pill pass">OK</span>')))}</td></tr>`).join('');
  }

  function HEAD_OF() {
    if (tab === 'pipe') return ['迴路', '起 → 終', '單程長 m', '管件 %', '材質', '管徑', 'LPM', 'm/s', 'Pa/m', '迴路 kPa', '檢核'];
    if (cat === 'src') return ['編號', '區域 Zone', '運轉', '備用', '額定 RT', '供/出水 °C', 'ΔT °C', 'COP', '靜揚程/蒸發ΔP', '冷卻 ΔT', '負荷/排熱', '狀態'];
    if (cat === 'pump') return ['編號', '區域 Zone', '運轉', '備用', '效率 %', '手動揚程 m', '吸入水頭 m', 'NPSHa / r', '單台 LPM', '揚程 m', '馬達 kW', '狀態'];
    if (cat === 'term') return ['編號', '區域 Zone', '台數', `單台 (${api?.state?.capUnit || 'kW'})`, 'ΔT °C', '盤管 ΔP', '控制閥', '閥 ΔP', 'Cv / β%', 'LPM', '狀態'];
    if (cat === 'mid') return ['編號', '區域 Zone', '運轉', '一次 ΔT', '趨近 °C', '一次 ΔP', '二次 ΔP', '出口孔', 'LPM', '狀態'];
    return ['編號', '區域 Zone', '運轉', '備用', '額定 RT / kW', 'ΔT °C', '本體 ΔP', 'LPM', '供 / 回 °C', '計算結果', '狀態'];
  }

  const RIGHT_RE = /^(運轉|備用|台數|額定|單台|供\/|供 |ΔT|COP|靜揚程|冷卻|負荷|效率|手動|吸入|NPSHa|揚程|馬達|LPM|盤管|一次|趨近|二次|出口|閥 ΔP|Cv|本體|計算|單程長|管件|m\/s|Pa\/m|迴路)/;

  function render() {
    if (!open || !host) return;
    const st = api.state;
    const wrap = host.querySelector('.tbl-scroll');
    const top = wrap ? wrap.scrollTop : 0;
    const act = document.activeElement;
    const key = act && host.contains(act) && act.dataset.id ? [act.dataset.id, act.dataset.f] : (act?.id === 'tblSearch' ? ['_search', ''] : null);
    const zones = [...new Set(st.nodes.map(n => String(n.zone || '').trim()).filter(Boolean))];
    if (zoneF && !zones.includes(zoneF)) zoneF = '';
    const head = HEAD_OF();
    const catBtn = (k, lbl) => `<button type="button" data-cat="${k}" class="${cat === k ? 'on' : ''}">${lbl}</button>`;

    host.innerHTML = `
      <div class="tbl-bar">
        <div class="seg-sm"><button type="button" data-tab="equip" class="${tab === 'equip' ? 'on' : ''}" aria-pressed="${tab === 'equip'}">設備表 (${st.nodes.length})</button><button type="button" data-tab="pipe" class="${tab === 'pipe' ? 'on' : ''}" aria-pressed="${tab === 'pipe'}">管段表 (${st.pipes.length})</button></div>
        ${tab === 'equip' ? `<div class="seg-sm">${catBtn('all', '全部')}${catBtn('src', '熱源/水塔')}${catBtn('pump', '泵浦')}${catBtn('mid', '板換/分配')}${catBtn('term', '末端')}</div>` : ''}
        <div class="tbl-filters">
          ${tab === 'equip' && zones.length ? `<select class="tbl-sel" id="tblZoneSel" aria-label="篩選區域"><option value="">全部區域</option>${zones.map(z => `<option value="${esc(z)}" ${z === zoneF ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select>` : ''}
          <input type="search" id="tblSearch" class="tbl-search" value="${esc(query)}" placeholder="搜尋編號/區...">
          <button type="button" class="sched-chip ${warnOnly ? 'on' : ''}" data-warn-only>僅告警</button>
          ${tab === 'equip' && cat === 'term' && st.computed.lowAuthCount > 0 ? `<button type="button" class="qfix-btn" onclick="HF.fixAllLowAuth('picv')">低 β 改 PICV</button>` : ''}
          ${tab === 'equip' && cat === 'src' && st.computed.overloadSourceIds?.length > 0 ? `<button type="button" class="qfix-btn warn" onclick="HF.applyAllSuggestedRt()">套用建議 RT</button>` : ''}
        </div>
        <button type="button" class="btn dock-btn" data-close style="margin-left:auto;">收合 ▾</button>
      </div>
      <div class="tbl-scroll"><table class="sheet"><thead><tr>${head.map(h => `<th${RIGHT_RE.test(h) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead>
      <tbody>${(tab === 'equip' ? equipRows(st) : pipeRows(st)) || `<tr><td colspan="${head.length}" class="na">沒有符合條件的${tab === 'equip' ? '設備' : '管段'}</td></tr>`}</tbody></table></div>`;
    host.querySelector('.tbl-scroll').scrollTop = top;
    if (key) {
      if (key[0] === '_search') { const s = host.querySelector('#tblSearch'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
      else focusCell(key[0], key[1]);
    }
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
    if (f === 'valveType') {
      api.pushHistory();
      const val = el.value;
      const list = spread ? items.filter(x => x.type === it.type) : [it];
      list.forEach(x => api.setValveType(x, val));
      api.whenReleased(api.recompute);
      if (spread) api.toast(`已套用控制閥至 ${list.length} 列`);
      return;
    }
    if (f.startsWith('trimDp:')) {
      const k = f.split(':')[1], v = Math.max(0, parseFloat(el.value) || 0);
      api.pushHistory();
      const list = spread ? items.filter(x => x.type === it.type) : [it];
      list.forEach(x => { x.trimDp = { ...(x.trimDp || {}), [k]: v }; });
      api.whenReleased(api.recompute);
      if (spread) api.toast(`已套用閥壓降至 ${list.length} 列`);
      return;
    }
    let v = el.value.trim();
    let field = f;
    if (f === 'manualDn') v = v ? Number(v) : null;
    else if (f === 'zone') v = v || null;
    else if (f !== 'tag' && f !== 'material') {
      if (v === '' && el.dataset.empty) v = null;
      else {
        v = parseFloat(v);
        if (!Number.isFinite(v)) { el.value = el.defaultValue; return; }
        v = Math.max(Number(el.min) || 0, v);
        if (el.max !== '' && el.max != null) v = Math.min(Number(el.max), v);
        if (f === 'qty' || f === 'standby' || f === 'outs') v = Math.round(v);
        if (f === 'eta') v = v / 100;
        if (f === 'capKwFromRt') { field = 'kw'; v = Number((v * 3.51685).toFixed(1)); }
      }
    }
    let targets = [it];
    if (spread && f !== 'tag') {
      const r = st.computed.pipeResults;
      targets = tab === 'equip' ? items.filter(x => x.type === it.type && (!zoneF || String(x.zone || '') === zoneF)) : items.filter(x => r[x.id] && r[x.id].upId === r[id].upId);
    }
    const dirty = targets.filter(x => (x[field] ?? null) !== v);
    if (!dirty.length) return;
    api.pushHistory();
    dirty.forEach(x => {
      if (field === 'zone' && v == null) delete x.zone;
      else x[field] = v;
      if (field === 'qty' || field === 'standby') global.HF_OPS.fixStandby(x);
    });
    api.whenReleased(api.recompute);
    if (spread) api.toast(`已套用到 ${targets.length} 列`);
  }

  function init(el, a) {
    host = el; api = a;
    host.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'tblZoneSel') { zoneF = t.value; render(); return; }
      if (!t.dataset.id) return;
      commit(t, false);
    });
    host.addEventListener('input', e => {
      if (e.target.id === 'tblSearch') { query = e.target.value; render(); }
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
      if (e.target.closest('[data-warn-only]')) { warnOnly = !warnOnly; render(); return; }
      const sbBtn = e.target.closest('[data-act="toggle-sb"]');
      if (sbBtn) {
        const n = api.state.nodes.find(x => x.id === sbBtn.dataset.id);
        if (n) { api.pushHistory(); if (n.isStandby) delete n.isStandby; else n.isStandby = true; api.recompute(); }
        return;
      }
      const cb = e.target.closest('[data-cat]');
      if (cb) { cat = cb.dataset.cat; render(); return; }
      const tb = e.target.closest('[data-tab]');
      if (tb) { tab = tb.dataset.tab; render(); return; }
      if (e.target.closest('input,select,button')) return;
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
