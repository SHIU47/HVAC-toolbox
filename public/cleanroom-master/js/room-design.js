/* Cleanroom Master Pro — Room design workspace: schematic, gauges, recommendations, form UX */

/* ==========================================================================
   ROOM DESIGN: section schematic, compliance gauges, design advisor
   ========================================================================== */

// Number in display units, locale-grouped, fixed decimals
function fmtD(v, dim, d) {
  const n = Number(toDisp(v, dim, d));
  return isNaN(n) ? '—' : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

// Shared design context for one room (SI units)
function roomDesignContext(r, c) {
  const b = project.basis || DESIGN_DEFAULTS;
  const crit = k => num(b?.criteria?.[k] ?? CRITERIA[k], CRITERIA[k]);
  const grade = String(r.isoGrade || '7');
  const guide = b?.isoGuideline?.[grade] || CRITERIA.isoGuideline[grade] || null;
  const rho = num(b?.air?.rho, 1.20);
  const cp = num(b?.air?.cp, 1.005);
  const tReturn = num(r.env?.tReturn ?? r.tempIn, 23.5);
  const tSupplySet = num(r.env?.tSupplySet ?? r.tempOut, 21.5);
  const isUdf = r.flowRegime === 'UDF';
  const ffuV = num(r.ffu?.v ?? r.ffuV, 0.40);
  const ffuQty = num(r.ffu?.qty ?? r.ffuQty, 0);
  const dtCoilMax = crit('dtCoilMax');
  const approachMin = crit('approachMin');
  const dpMarginMin = crit('dpMargin');
  const udfV = CRITERIA.udfV;
  const vRoom = c.totalFlow / (3600 * Math.max(num(r.area, 0), 0.1));   // UDF mean cross-section velocity (ISO 14644-3 check)
  return { b, grade, guide, rho, cp, tReturn, tSupplySet, isUdf, ffuV, ffuQty, dtCoilMax, approachMin, dpMarginMin, udfV, vRoom,
           tCoilLv: tReturn - c.dtCoil };
}

/* ---------- Recommendations ---------- */
// status: 'ok' | 'adjust' | 'conflict' | 'info'
function buildRoomRecs(r, c) {
  const x = roomDesignContext(r, c);
  const recs = [];
  const half = v => Math.ceil(v * 2) / 2;

  // 1. Flow regime vs ISO class
  if (x.guide) {
    const want = x.grade === '5' ? 'UDF' : ((x.grade === '7' || x.grade === '8') ? 'NUDF' : null);
    const cur = r.flowRegime || 'NUDF';
    recs.push({
      key: 'regime', input: 'aFlowRegime', label: '氣流型態',
      cur: cur, rec: want || cur, unit: '',
      basis: want ? ('ISO ' + x.grade + ' 典型採用 ' + want + '（IEST-RP-CC012）') : 'ISO 6 可採 UDF 或 NUDF，依製程需求',
      status: want && cur !== want ? 'adjust' : 'ok',
      apply: want && cur !== want ? () => { r.flowRegime = want; } : null
    });
  }

  // Physical ceiling limit: FFU filters cannot exceed the ceiling area (coverage ≤ 100 %)
  const maxQty = c.fa > 0 ? Math.floor(num(r.area, 0) / c.fa) : Infinity;
  const udfClass = x.grade === '5' || x.grade === '6' || !x.guide;   // classes where UDF is a normal choice

  // 2. UDF mean cross-section velocity = Q / A_room
  if (x.isUdf && !udfClass) {
    // ISO 7/8 with UDF: do not size FFUs to UDF velocity (that means a fully covered ceiling) — flag the regime instead
    recs.push({
      key: 'udfV', input: 'aFlowRegime', label: 'UDF 斷面平均風速',
      cur: fmtD(x.vRoom, 'vel', 2) + ' ' + u('vel'), rec: '改用 NUDF', unit: '',
      basis: 'ISO ' + x.grade + ' 一般採 NUDF（換氣次數 ' + x.guide.achMin + '–' + x.guide.achMax + ' 次/h）；UDF 需 Q/A ≥ ' + fmtD(x.udfV[0], 'vel', 2) + ' ' + u('vel') + '，等於天花近乎滿佈 FFU，不建議以此配置台數',
      status: 'conflict', apply: () => { r.flowRegime = 'NUDF'; }
    });
  } else if (x.isUdf) {
    const [lo, hi] = x.udfV;
    const inRange = x.vRoom >= lo && x.vRoom <= hi;
    const target = 0.45, ffuVmax = 0.55;
    const covFrac = c.coverage / 100;
    let rec = fmtD(x.vRoom, 'vel', 2), unit = u('vel'), apply = null, how = '', status = inRange ? 'ok' : 'adjust';
    if (!inRange && covFrac > 0) {
      const needV = Math.round(target / Math.min(1, covFrac) * 100) / 100;
      if (x.vRoom > hi || needV <= ffuVmax) {
        const v = needV;
        rec = 'FFU ' + fmtD(v, 'vel', 2); how = '調整 FFU 出風風速至 ' + fmtD(v, 'vel', 2) + ' ' + u('vel');
        apply = () => { setRoomPath(r, 'ffu.v', v); };
      } else {
        const q = Math.min(maxQty, Math.ceil(target * num(r.area, 0) / (x.ffuV * c.fa)));
        const vAtMax = x.ffuV * maxQty * c.fa / num(r.area, 1);
        if (q >= maxQty && vAtMax < lo) {
          status = 'conflict'; rec = '—'; unit = '';
          how = '天花滿佈 FFU 仍只有 ' + fmtD(vAtMax, 'vel', 2) + ' ' + u('vel') + '，需提高 FFU 出風風速或檢討氣流型態';
        } else {
          rec = q + ' 台'; unit = ''; how = 'FFU 風速需 > ' + fmtD(ffuVmax, 'vel', 2) + '，改以增加台數（上限 ' + maxQty + ' 台 = 覆蓋 100 %）';
          apply = () => { setRoomPath(r, 'ffu.qty', q); };
        }
      }
    }
    recs.push({
      key: 'udfV', input: inRange ? null : 'aFfuV', label: 'UDF 斷面平均風速',
      cur: fmtD(x.vRoom, 'vel', 2) + (unit ? '' : ' ' + u('vel')), rec, unit,
      basis: 'Q / A = ' + fmtD(lo, 'vel', 2) + ' – ' + fmtD(hi, 'vel', 2) + ' ' + u('vel') + '（ISO 14644-4）' + (how ? '；' + how : ''),
      status, apply
    });
  }

  // 3. FFU quantity (never above what the ceiling can hold) + over-design reminder
  const overPct = num(x.b?.criteria?.overPct ?? CRITERIA.overPct, 20);
  if (c.recFfu > 0) {
    const govTxt = { thermal: '熱負荷', coverage: '天花覆蓋率', ach: '換氣次數' }[c.governingRule] || c.governingRule;
    // UDF rooms must also keep the mean section velocity, so a reduction never drops below that
    const udfNeed = x.isUdf && udfClass && x.ffuV > 0 && c.fa > 0 ? Math.ceil(x.udfV[0] * num(r.area, 0) / (x.ffuV * c.fa)) : 0;
    const need = Math.max(c.recFfu, udfNeed);        // floor for any reduction
    const fits = c.recFfu <= maxQty;
    const under = x.ffuQty < c.recFfu;                // UDF velocity shortfall is handled by the udfV item
    const over = !under && x.ffuQty > Math.ceil(need * (1 + overPct / 100));
    const extra = x.ffuQty - need;
    const extraKW = extra * num(r.ffu?.power_W ?? r.ffuPower, 350) / 1000;
    const pct = need > 0 ? Math.round((x.ffuQty / need - 1) * 100) : 0;
    recs.push({
      key: 'ffuQty', input: 'aFfuQty', label: 'FFU 配置台數',
      cur: x.ffuQty.toLocaleString(), rec: over ? need.toLocaleString() : '≥ ' + c.recFfu.toLocaleString(), unit: '台',
      basis: over
        ? '超出需求 ' + pct + ' %（門檻 ' + overPct + ' %）：多 ' + extra.toLocaleString() + ' 台，FFU 耗電多約 ' + extraKW.toFixed(1) + ' kW · '
          + Math.round(extraKW * 8760 / 1000).toLocaleString() + ' MWh/年，且散熱全數回到 DCC'
          + '。需求由「' + (udfNeed > c.recFfu ? 'UDF 斷面風速' : govTxt) + '」決定'
        : '由「' + (udfNeed > c.recFfu ? 'UDF 斷面風速' : govTxt) + '」控制 — ACH ' + c.recByAch + ' / 覆蓋率 ' + c.recByCov + ' / 熱負荷 ' + c.recByThermal
          + (udfNeed ? ' / UDF 風速 ' + udfNeed : '') + ' 台取大值'
          + (fits ? '' : '；超過天花可容納 ' + maxQty + ' 台，需提高送風溫差、出風風速或降低熱負荷'),
      status: !fits && under ? 'conflict' : (under ? 'adjust' : (over ? 'over' : 'ok')),
      overPct: over ? pct : 0,
      apply: under && fits ? () => { setRoomPath(r, 'ffu.qty', c.recFfu); } : (over ? () => { setRoomPath(r, 'ffu.qty', Math.min(maxQty, need)); } : null)
    });
  }

  // 3b. Coverage above 100 % is physically impossible
  if (x.ffuQty > maxQty) {
    recs.push({
      key: 'ffuCov', input: 'aFfuQty', label: 'FFU 天花覆蓋率',
      cur: c.coverage.toFixed(1) + ' %', rec: '≤ ' + maxQty + ' 台', unit: '',
      basis: 'FFU 濾網總面積已超過房間面積（' + fmtD(num(r.area, 0), 'area', 0) + ' ' + u('area') + '），天花放不下',
      status: 'conflict', apply: () => { setRoomPath(r, 'ffu.qty', maxQty); }
    });
  }

  // 4. Return opening area
  if (c.recReturnArea > 0) {
    const recA = Math.ceil(c.recReturnArea);
    const under = !c.retOk;
    recs.push({
      key: 'retArea', input: 'aRetArea', label: '回風開口淨面積',
      cur: fmtD(c.retArea, 'area', 1), rec: '≥ ' + fmtD(recA, 'area', 0), unit: u('area'),
      basis: '面風速 ≤ ' + fmtD(c.retVlim, 'vel', 1) + ' ' + u('vel') + '（' + RET_TYPES[roomLayout(r).ret].label + '）',
      status: under ? 'adjust' : 'ok',
      apply: under ? () => { setRoomPath(r, 'ret.area', recA); } : null
    });
  }

  // 5. DCC coil airflow for ΔT_coil ≤ limit
  if (c.dccTotal > 0) {
    const reqCMH = c.dccTotal / (x.rho * x.cp * x.dtCoilMax) * 3600;
    const dccs = r.dcc || r.dccList || [];
    const single = dccs.length === 1 ? dccs[0] : null;
    let recTxt = '≥ ' + fmtD(reqCMH, 'airflow', 0), unit = u('airflow'), apply = null, recQty = 0;
    if (single) {
      const perCMH = num(single.v, 2.5) * num(single.L ?? single.length, 1.2) * num(single.W ?? single.width, 1.2) * 3600;
      if (perCMH > 0) {
        recQty = Math.ceil(reqCMH / perCMH);
        recTxt = (c.dccTotalAirflow > reqCMH * (1 + num(x.b?.criteria?.overPct ?? CRITERIA.overPct, 20) / 100) ? '' : '≥ ') + recQty + ' 組';
        unit = '';
      }
    }
    const under = c.dccTotalAirflow < reqCMH;
    const dccOver = !under && reqCMH > 0 && c.dccTotalAirflow > reqCMH * (1 + overPct / 100);
    if ((under || dccOver) && single && recQty > 0) apply = () => { single.qty = recQty; single.count = recQty; };
    recs.push({
      key: 'dcc', input: null, label: 'DCC 盤管風量',
      cur: single && unit === '' ? (num(single.qty ?? single.count, 1) + ' 組') : fmtD(c.dccTotalAirflow, 'airflow', 0),
      rec: recTxt, unit: unit,
      basis: (dccOver ? '盤管風量為需求的 ' + Math.round(c.dccTotalAirflow / reqCMH * 100) + ' %（門檻 ' + overPct + ' %），可減少模組節省盤管與配管成本；' : '')
             + 'ΔT_coil ≤ ' + fmtD(x.dtCoilMax, 'dt', 1) + ' ' + u('dt') + ' → 需 ' + fmtD(reqCMH, 'airflow', 0) + ' ' + u('airflow')
             + (dccs.length > 1 ? '（多種模組，請手動調整）' : ''),
      status: under ? (apply ? 'adjust' : 'conflict') : (dccOver ? 'over' : 'ok'),
      overPct: dccOver ? Math.round((c.dccTotalAirflow / reqCMH - 1) * 100) : 0,
      apply
    });
  }

  // 6. CHWS window: dew-point margin (lower) and coil approach (upper)
  {
    const lo = c.dpMax + x.dpMarginMin;
    const hi = x.tCoilLv - x.approachMin;
    const chws = c.chws;
    let status = 'ok', target = null, basis;
    if (lo > hi) {
      status = 'conflict';
      basis = '露點下限 ' + fmtD(lo, 'temp', 1) + ' 高於 Approach 上限 ' + fmtD(hi, 'temp', 1) + '，需先增加 DCC 風量或降低回風露點';
    } else {
      basis = '下限 = 上限露點 ' + fmtD(c.dpMax, 'temp', 1) + ' + ' + fmtD(x.dpMarginMin, 'dt', 1) + '；上限 = 盤管出風 ' + fmtD(x.tCoilLv, 'temp', 1) + ' − Approach ' + fmtD(x.approachMin, 'dt', 1);
      if (chws < lo) { status = 'adjust'; target = half(lo); }
      else if (chws > hi) { status = 'adjust'; target = Math.floor(hi * 2) / 2; }
    }
    recs.push({
      key: 'chws', input: 'aChwsTemp', label: '乾盤管冰水進水溫度',
      cur: fmtD(chws, 'temp', 1),
      rec: lo > hi ? '—' : (fmtD(lo, 'temp', 1) + ' – ' + fmtD(hi, 'temp', 1)), unit: u('temp'),
      basis, status,
      apply: target != null ? () => { setRoomPath(r, 'env.chws', target); } : null
    });
  }

  // 6b. DCC coil face velocity
  {
    const vMax = num(x.b?.criteria?.dccVmax ?? CRITERIA.dccVmax, 2.5);
    const dccs = r.dcc || r.dccList || [];
    const vHi = dccs.reduce((m, d) => Math.max(m, num(d.v, 2.5)), 0);
    if (dccs.length && vHi > vMax) {
      recs.push({
        key: 'dccV', input: null, label: 'DCC 盤管面風速',
        cur: fmtD(vHi, 'vel', 2), rec: '≤ ' + fmtD(vMax, 'vel', 1), unit: u('vel'),
        basis: '面風速過高 → 風側壓損與噪音上升；降低面風速並增加組數（總風量不變）',
        status: 'adjust',
        apply: () => dccs.forEach(d => {
          const v = num(d.v, 2.5);
          if (v > vMax) { const q = num(d.qty ?? d.count, 1); const nq = Math.ceil(q * v / vMax); d.v = vMax; d.qty = nq; d.count = nq; }
        })
      });
    }
  }

  // 6c. MAU leaving dew point needed for the room latent load (DCC is dry)
  if (c.mau > 0) {
    const lv = calcMAULeaving(r, x.b, c.mau, x.b?.pressure_kPa);
    const st = lv.lvStatus === 'OK' ? 'ok' : 'conflict';
    recs.push({
      key: 'mauLv', input: null, label: 'MAU 出風露點',
      cur: '', rec: '≤ ' + fmtD(lv.lvDp, 'temp', 1), unit: u('temp'),
      basis: (lv.governs === 'latent'
        ? '由室內潛熱 ' + lv.latentKW.toFixed(2) + ' kW 決定（含濕量需降至 ' + (lv.W_req * 1000).toFixed(2) + ' g/kg）'
        : '室內露點 ' + fmtD(lv.roomDp, 'temp', 1) + ' − 控制裕度 ' + lv.dpMarg.toFixed(1) + ' K')
        + (st === 'ok' ? '' : '；盤管出風 ' + fmtD(lv.t_lv, 'temp', 1) + ' ' + u('temp') + ' 低於一般冰水可達範圍，需低溫冰水 / 除濕轉輪或增加 MAU 風量'),
      status: st, apply: null
    });
  }

  // 7. Supply set-point vs. what the circulation airflow actually delivers (reference only)
  if (c.hasSupplyDiffNote && !c.isTempInvalid) {
    const tCalc = Math.round(c.t_supply_calc * 10) / 10;
    recs.push({
      key: 'tSupply', input: 'aTempOut', label: '送風設定溫度',
      cur: fmtD(x.tSupplySet, 'temp', 1), rec: fmtD(tCalc, 'temp', 1), unit: u('temp'),
      basis: '以目前循環風量計算，實際送風溫度為 ' + fmtD(c.t_supply_calc, 'temp', 2) + ' ' + u('temp') + '；或依 FFU 推薦台數增加風量',
      status: 'info', manualOnly: true,
      apply: () => { setRoomPath(r, 'env.tSupplySet', tCalc); }
    });
  }

  return recs;
}

function applyRoomRec(key) {
  const r = getRoom();
  if (!r) return;
  const rec = buildRoomRecs(r, calcRoom(r)).find(x => x.key === key);
  if (!rec || !rec.apply) return;
  document.activeElement?.blur?.();
  pushHistory();
  rec.apply();
  calcAll();
  showToast('已套用推薦：' + rec.label);
}

function applyAllRoomRecs() {
  const r = getRoom();
  if (!r) return;
  document.activeElement?.blur?.();
  pushHistory();
  let n = 0;
  // Re-evaluate after each step: return area, DCC and CHWS depend on earlier changes
  ['regime', 'udfV', 'ffuCov', 'ffuQty', 'retArea', 'dccV', 'dcc', 'chws'].forEach(key => {
    const rec = buildRoomRecs(r, calcRoom(r)).find(x => x.key === key);
    if (rec && rec.apply && (rec.status === 'adjust' || key === 'ffuCov') && !rec.manualOnly) { rec.apply(); n++; }
  });
  calcAll();
  showToast(n ? ('已套用 ' + n + ' 項推薦設計') : '目前設計已符合所有推薦');
}

function renderRoomRecs(r, c) {
  const box = $('roomRecs');
  if (!box) return;
  const recs = buildRoomRecs(r, c);
  const pending = recs.filter(x => x.status === 'adjust' && x.apply && !x.manualOnly).length;
  const flagged = recs.filter(x => x.status === 'adjust' || x.status === 'conflict').length;
  const overN = recs.filter(x => x.status === 'over').length;
  const stTxt = { ok: '符合', adjust: '建議調整', conflict: '需檢討', info: '參考', over: '超量設計' };

  if ($('recSummary')) {
    $('recSummary').innerHTML = (flagged ? '<b>' + flagged + '</b> 項建議調整' : '') +
      (overN ? (flagged ? '<i class="rs-sep"></i>' : '') + '<span class="rs-over"><b>' + overN + '</b> 項超量</span>' : '') +
      (!flagged && !overN ? '設計符合全部推薦' : '');
    $('recSummary').className = 'rec-summary' + (flagged ? ' has-issue' : '');
  }
  if ($('btnApplyAllRecs')) $('btnApplyAllRecs').disabled = pending === 0;

  box.innerHTML = recs.map(x =>
    '<div class="rec-row st-' + x.status + '">' +
      '<span class="rec-dot"></span>' +
      '<div class="rec-main">' +
        '<div class="rec-label">' + esc(x.label) + '<span class="rec-st">' + stTxt[x.status] + '</span></div>' +
        '<div class="rec-basis">' + esc(x.basis) + '</div>' +
      '</div>' +
      '<div class="rec-vals">' +
        '<span class="rec-cur">' + esc(String(x.cur)) + '</span>' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>' +
        '<span class="rec-new">' + esc(String(x.rec)) + '</span>' +
        '<span class="rec-unit">' + esc(x.unit || '') + '</span>' +
      '</div>' +
      '<div class="rec-act">' +
        (x.apply && x.status !== 'ok'
          ? '<button class="btn btn-sm" onclick="applyRoomRec(\'' + x.key + '\')">' + (x.status === 'over' ? '減至需求' : '套用') + '</button>'
          : x.status === 'conflict' ? '<span class="rec-manual">需手動檢討</span>' : x.status === 'info' ? '' : '<span class="rec-ok-mark" aria-label="符合"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>') +
      '</div>' +
    '</div>'
  ).join('');

  // Inline chips next to the related field (apply where you edit)
  document.querySelectorAll('#panel_room .fld-rec').forEach(el => el.remove());
  recs.forEach(x => {
    if (x.status === 'ok') return;
    const host = x.input && x.key !== 'regime' ? $(x.input)?.closest('.fld') : $('recSlot_' + x.key);
    if (!host) return;
    const chip = document.createElement('span');
    chip.className = 'fld-rec st-' + x.status;
    const txt = x.status === 'conflict' ? x.basis
      : x.status === 'over' ? ('超量 ' + x.overPct + ' % · 需求 ' + x.rec + (x.unit ? ' ' + x.unit : ''))
      : ('建議 ' + x.rec + (x.unit ? ' ' + x.unit : ''));
    chip.innerHTML = '<span class="fld-rec-t" title="' + esc(x.basis) + '">' + esc(txt) + '</span>' +
      (x.apply ? '<button type="button" onclick="applyRoomRec(\'' + x.key + '\')">' + (x.status === 'over' ? '減至需求' : '套用') + '</button>' : '');
    host.appendChild(chip);
  });

  // Flag the matching inputs in the property grid
  ['aFlowRegime', 'aFfuV', 'aFfuQty', 'aRetArea', 'aChwsTemp', 'aTempOut'].forEach(id => $(id)?.classList.remove('is-off', 'is-over'));
  recs.forEach(x => {
    if (x.input && (x.status === 'adjust' || x.status === 'conflict')) $(x.input)?.classList.add('is-off');
    if (x.input && x.status === 'over') $(x.input)?.classList.add('is-over');
  });
}

/* ---------- Compliance gauges ---------- */
function gaugeHTML(g) {
  // g: { label, val, valTxt, unit, lo, hi, min, max, status, note, critTxt }
  const span = g.max - g.min || 1;
  const pct = v => Math.min(100, Math.max(0, (v - g.min) / span * 100));
  const bandL = pct(g.lo ?? g.min), bandR = pct(g.hi ?? g.max);
  return '<div class="gauge st-' + g.status + '">' +
    '<div class="gauge-head"><span class="gauge-label">' + g.label + '</span>' +
      '<span class="gauge-val">' + g.valTxt + '<small>' + (g.unit || '') + '</small></span></div>' +
    '<div class="gauge-track"><span class="gauge-band" style="left:' + bandL + '%; width:' + Math.max(0, bandR - bandL) + '%"></span>' +
      '<span class="gauge-mark" style="left:' + pct(g.val) + '%"></span></div>' +
    '<div class="gauge-foot"><span>' + g.critTxt + '</span><span class="gauge-st">' + g.note + '</span></div>' +
  '</div>';
}

function renderRoomGauges(r, c) {
  const box = $('roomGauges');
  if (!box) return;
  const x = roomDesignContext(r, c);
  const gs = [];
  const T = (v, d) => v.toFixed(d);

  if (x.isUdf) {
    const [lo, hi] = x.udfV;
    const st = x.vRoom < lo ? 'warn' : (x.vRoom > hi ? 'info' : 'ok');
    gs.push({ label: 'UDF 斷面平均風速', val: x.vRoom, valTxt: fmtD(x.vRoom, 'vel', 2), unit: u('vel'), lo, hi, min: 0.2, max: 0.7,
              status: st, note: st === 'ok' ? '符合' : (st === 'warn' ? '偏低' : '偏高・耗能'), critTxt: fmtD(lo, 'vel', 2) + ' – ' + fmtD(hi, 'vel', 2) + ' · FFU 出風 ' + fmtD(x.ffuV, 'vel', 2) });
  }
  if (x.guide) {
    const { achMin, achMax } = x.guide;
    const st = c.ach < achMin ? (x.isUdf ? 'info' : 'warn') : (c.ach > achMax ? 'info' : 'ok');
    gs.push({ label: '換氣次數 ACH', val: c.ach, valTxt: T(c.ach, 0), unit: '1/h', lo: achMin, hi: achMax,
              min: 0, max: Math.max(achMax * 1.4, c.ach * 1.1),
              status: st, note: st === 'ok' ? '指引範圍內' : (c.ach > achMax ? '高於指引' : '低於指引'),
              critTxt: 'ISO ' + x.grade + ' · ' + achMin + ' – ' + achMax + (x.isUdf ? ' 參考' : '') });
    const covSt = c.coverage >= x.guide.covMin ? 'ok' : 'warn';
    gs.push({ label: 'FFU 天花覆蓋率', val: c.coverage, valTxt: T(c.coverage, 1), unit: '%', lo: x.guide.covMin, hi: 100, min: 0, max: 100,
              status: covSt, note: covSt === 'ok' ? '符合' : '不足', critTxt: '≥ ' + x.guide.covMin + ' %' });
  }
  {
    const st = c.dtCoil <= x.dtCoilMax ? 'ok' : 'warn';
    gs.push({ label: '盤管溫降 ΔT<sub>coil</sub>', val: c.dtCoil, valTxt: fmtD(c.dtCoil, 'dt', 2), unit: u('dt'), lo: 0, hi: x.dtCoilMax,
              min: 0, max: Math.max(x.dtCoilMax * 1.6, c.dtCoil * 1.1), status: st, note: st === 'ok' ? '符合' : '過大', critTxt: '≤ ' + fmtD(x.dtCoilMax, 'dt', 1) });
  }
  {
    const st = c.approach >= x.approachMin ? 'ok' : 'warn';
    gs.push({ label: '盤管 Approach', val: c.approach, valTxt: fmtD(c.approach, 'dt', 1), unit: u('dt'), lo: x.approachMin, hi: null,
              min: 0, max: Math.max(x.approachMin * 3.5, c.approach * 1.15), status: st, note: st === 'ok' ? '符合' : '過低', critTxt: '≥ ' + fmtD(x.approachMin, 'dt', 1) });
  }
  {
    const st = c.chwsCondense ? 'fail' : (c.chwsTight ? 'warn' : 'ok');
    gs.push({ label: '露點安全裕度', val: c.dpMargin, valTxt: fmtD(c.dpMargin, 'dt', 1), unit: u('dt'), lo: x.dpMarginMin, hi: null,
              min: Math.min(-2, c.dpMargin * 1.1), max: Math.max(x.dpMarginMin * 4, c.dpMargin * 1.15),
              status: st, note: st === 'ok' ? '乾盤管安全' : (st === 'fail' ? '結露' : '裕度不足'), critTxt: 'CHWS − 上限露點 ≥ ' + fmtD(x.dpMarginMin, 'dt', 1) });
  }
  {
    const st = c.retOk ? 'ok' : 'warn';
    gs.push({ label: '回風開口面風速', val: c.retFaceV, valTxt: fmtD(c.retFaceV, 'vel', 2), unit: u('vel'), lo: 0, hi: c.retVlim,
              min: 0, max: Math.max(c.retVlim * 1.6, c.retFaceV * 1.1), status: st, note: st === 'ok' ? '符合' : '超標', critTxt: '≤ ' + fmtD(c.retVlim, 'vel', 1) });
  }
  box.innerHTML = gs.map(gaugeHTML).join('');
}

/* ---------- Fields & outputs added with the v11 form (latent / MAU / pressurisation / zone) ---------- */
function renderRoomExtras(r, c) {
  const setIn = (id, v, dim) => {
    const el = $(id);
    if (!el || el === document.activeElement) return;
    el.value = (v == null || v === '') ? '' : (dim ? Number(toDisp(Number(v), dim, 3)) : v);
  };
  const out = (id, v) => { if ($(id)) $(id).innerText = v; };
  const b = project.basis || DESIGN_DEFAULTS;

  // Zone + datalist of existing zones
  setIn('aGroup', r.group || '');
  if ($('groupList')) {
    const groups = [...new Set(project.rooms.map(x => x.group).filter(Boolean))];
    $('groupList').innerHTML = groups.map(g => '<option value="' + esc(g) + '">').join('');
  }

  // New inputs
  setIn('aLatentExtra', r.heat?.latentExtra ?? 0);
  setIn('aLeakDp', r.leak?.dp_Pa ?? 15);
  setIn('aLeakArea', r.leak?.area_m2 ?? 0.05);
  const mauT = $('aMauSupplyT');
  if (mauT && mauT !== document.activeElement) {
    mauT.value = r.env?.mauSupplyT == null ? '' : Number(toDisp(r.env.mauSupplyT, 'temp', 3));
    mauT.placeholder = '= 回風 ' + fmtD(c.tReturn, 'temp', 1) + '（不抵減）';
  }
  const method = r.leak?.method === 'crack' ? 'crack' : 'ach';
  if ($('sec_mau')) $('sec_mau').dataset.leak = method;
  document.querySelectorAll('#leakSeg button').forEach(btn => btn.classList.toggle('active', btn.dataset.v === method));

  // 02 room condition — tolerances (blank = inherit design basis)
  const bT = num(b.room?.tTol, 1), bRH = num(b.room?.rhTol, 5);
  const tIn = $('aTTol'), rhIn = $('aRhTol');
  if (tIn && tIn !== document.activeElement) { tIn.value = r.env?.tTol == null || r.env.tTol === '' ? '' : Number(toDisp(r.env.tTol, 'dt', 3)); tIn.placeholder = '基準 ' + fmtD(bT, 'dt', 1); }
  if (rhIn && rhIn !== document.activeElement) { rhIn.value = r.env?.rhTol == null || r.env.rhTol === '' ? '' : r.env.rhTol; rhIn.placeholder = '基準 ' + bRH; }
  out('res_dp_max', fmtD(c.dpMax, 'temp', 1));
  if ($('res_dp_max')) $('res_dp_max').closest('.fo').title = '最嚴狀態 ' + fmtD(c.tReturn + c.tTol, 'temp', 1) + ' ' + u('temp') + ' / ' + Math.min(99, num(r.env?.rh ?? r.rh, 45) + c.rhTol) + ' %RH';
  out('res_w_room', c.psy ? c.psy.W_g.toFixed(2) : '—');
  out('res_t_supply', fmtD(c.t_supply_calc, 'temp', 2));
  out('res_dt_room', fmtD(c.dtRoom, 'dt', 2));
  if ($('res_t_supply')) $('res_t_supply').closest('.fo').classList.toggle('fo-warn', !!c.hasSupplyDiffNote);

  // 03 heat — calculation mode
  const hMode = (r.heat?.mode || r.heatMode) === 'quick' ? 'quick' : 'detail';
  if ($('panel_room')) $('panel_room').dataset.heat = hMode;
  document.querySelectorAll('#heatSeg button').forEach(btn => btn.classList.toggle('active', btn.dataset.v === hMode));
  setIn('aQuickDensity', r.heat?.quickDensity ?? r.quickHeatDensity ?? 0.3);
  if ($('quickPresets')) {
    // Remember this room's detailed result (session only) as a data-driven starting point
    const cache = (window._detailDensity = window._detailDensity || {});
    if (hMode === 'detail') cache[r.id] = c.totalHeat / Math.max(num(r.area, 0), 0.1);
    const presets = [[0.15, '支援區'], [0.3, '一般製程'], [0.5, '製程區'], [0.8, '機台密集']];
    const btn = (v, label, cls) =>
      '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' onclick="upd(\'heat.quickDensity\', ' + v + ')">' + label + '</button>';
    $('quickPresets').innerHTML = '<span class="qp-cap">常用初估（依實際製程調整）</span>' +
      presets.map(([v, l]) => btn(v, l + ' ' + v)).join('') +
      (cache[r.id] ? btn(cache[r.id].toFixed(2), '沿用詳細計算 ' + cache[r.id].toFixed(2), 'qp-own') : '');
  }
  out('res_heat_density', (c.totalHeat / Math.max(num(r.area, 0), 0.1)).toFixed(3));
  out('res_people_heat', fmtD(c.peopleHeat, 'heat', 2));
  out('res_latent', (c.latentTotal || 0).toFixed(2));

  // 05 return
  out('res_ret_lim', fmtD(c.retVlim, 'vel', 1));

  // 07 MAU / pressurisation
  const lv = calcMAULeaving(r, b, c.mau, b.pressure_kPa);
  const mc = calcMAUCoilLoad(c.mau, b, r);
  out('res_leak', fmtD(c.baseExhaust, 'airflow', 0));
  out('res_tool_exh', fmtD(c.toolExhaust, 'airflow', 0));
  out('res_people_oa', fmtD(c.peopleOA, 'airflow', 0));
  out('res_mau_lvdp', fmtD(lv.lvDp, 'temp', 1));
  out('res_mau_coil', mc.hasOA ? mc.q_mau_coil_rt.toFixed(1) : '外氣未設');
  out('res_mau_off', fmtD(c.q_mau_off || 0, 'heat', 1));
  if ($('res_mau_lvdp')) {
    const fo = $('res_mau_lvdp').closest('.fo');
    fo.classList.toggle('fo-warn', lv.lvStatus === 'WARN');
    fo.classList.toggle('fo-fail', lv.lvStatus === 'FAIL');
  }
}

/* ---------- Room form UX: section nav, scroll-spy, live commit ---------- */
function jumpSec(id) {
  const el = $(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

(function initRoomFormUX() {
  const col = document.querySelector('.app-center-col');
  const navBtns = Array.from(document.querySelectorAll('.form-nav button'));
  const secs = navBtns.map(b => $((b.getAttribute('onclick').match(/'(\w+)'/) || [])[1])).filter(Boolean);
  if (col && secs.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        const i = secs.indexOf(en.target);
        navBtns.forEach((b, j) => b.classList.toggle('active', j === i));
      });
    }, { root: col, rootMargin: '-110px 0px -65% 0px' });
    secs.forEach(s => io.observe(s));
  }

  // Numeric fields commit ~0.4 s after typing stops (no need to blur); Enter commits at once
  document.addEventListener('focusin', e => {
    if (e.target.matches?.('#panel_room .ei-num')) e.target._committed = e.target.value;
  });
  document.addEventListener('input', e => {
    const el = e.target;
    if (!el.matches?.('#panel_room .ei-num')) return;
    clearTimeout(el._liveT);
    el._liveT = setTimeout(() => { if (el.value !== '') el.dispatchEvent(new Event('change')); }, 400);
  });
  // Swallow the duplicate change the browser fires on blur after a live commit
  document.addEventListener('change', e => {
    const el = e.target;
    if (!el.matches?.('#panel_room .ei-num')) return;
    clearTimeout(el._liveT);
    if (el._committed === el.value) { e.stopImmediatePropagation(); return; }
    el._committed = el.value;
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches?.('#panel_room .ei-num')) e.target.dispatchEvent(new Event('change'));
  });

  document.body.classList.add('on-room');
})();
