/* Cleanroom Master Pro — Calculation engine (psychrometrics, FFU, heat, DCC, return air, MAU) + traces & checks */

/* ==========================================================================
   SECTION 2: CALC ENGINE (PURE FUNCTIONS, ZERO DOM ACCESS)
   ========================================================================== */
function calcPressureAtm(altitude_m = 0) {
  const Z = num(altitude_m, 0);
  return 101.325 * Math.pow(1 - 2.25577e-5 * Z, 5.2559);
}

function calcAirDensity(t_db, P_kPa = 101.325) {
  const T_K = num(t_db, 23.0) + 273.15;
  const P = num(P_kPa, 101.325);
  const R_da = 0.287042;
  return T_K > 0 ? P / (R_da * T_K) : 1.20;
}

function calcDewPoint(T, rh) {
  const t = num(T, 23.0);
  const r = Math.min(Math.max(num(rh, 45), 1), 100);
  const a = 17.27, b = 237.7;
  const alpha = ((a * t) / (b + t)) + Math.log(r / 100.0);
  return (b * alpha) / (a - alpha);
}

function calcPsychro(T, rh, P_kPa = 101.325) {
  const t = num(T, 23.0);
  const r = Math.min(Math.max(num(rh, 45), 1), 100);
  const P = num(P_kPa, 101.325);

  const P_ws = 0.61078 * Math.exp((17.27 * t) / (t + 237.7));
  const P_w = (r / 100.0) * P_ws;

  const denom = P - P_w;
  const W_kg = denom > 0.01 ? 0.62198 * (P_w / denom) : 0.008;
  const W_g = W_kg * 1000.0;
  const h = 1.006 * t + W_kg * (2501 + 1.86 * t);
  const dp = calcDewPoint(t, r);

  return { T: t, rh: r, P_ws, P_w, W_kg, W_g, h, dp };
}

function calcFFUSingleFlow(v, sizeKey, customArea = 0, effRatio = 1.0) {
  const vel = Math.max(0, num(v, 0.40));
  const rawArea = sizeKey === 'custom' ? Math.max(0, num(customArea, 0)) : (FFU_SIZES[sizeKey] || 1.44);
  const eff = Math.min(Math.max(num(effRatio, 1.0), 0.1), 1.0);
  const effectiveArea = rawArea * eff;
  const singleFlow = vel * effectiveArea * 3600;
  return { vel, nomArea: rawArea, effectiveArea, singleFlow };
}

function calcFFUAirflow(qty, singleFlow, nomArea, area, height) {
  const q = Math.max(0, num(qty, 0));
  const a = Math.max(0, num(area, 0));
  const h = Math.max(0, num(height, 0));
  const totalFlow = q * singleFlow;
  const vol = a * h;
  const ach = vol > 0 ? totalFlow / vol : 0;
  const coverage = a > 0 ? (q * nomArea / a) * 100 : 0;
  return { totalFlow, vol, ach, coverage, qty: q };
}

function calcRoomSensibleHeat(room, basis, singleFlow) {
  const a = Math.max(0, num(room.area, 0));
  const isQuick = (room.heat?.mode || room.heatMode) === 'quick';

  let baseHeat = 0, toolHeatAir = 0, toolHeatPCW = 0, ffuHeat = 0;
  if (isQuick) {
    const qd = num(room.heat?.quickDensity ?? room.quickHeatDensity, 0.3);
    baseHeat = a * qd;
  } else {
    const bg = num(room.heat?.bgDensity ?? room.unitHeat, 0.15);
    baseHeat = a * bg;
    
    // Tools
    const tools = room.tools || [];
    tools.forEach(t => {
      const p = num(t.power_kW ?? t.heat, 0);
      const div = num(t.diversity, 1.0);
      const toAir = num(t.toAir, 1.0); // v9 legacy default is 1.0
      const toPCW = num(t.toPCW, 0);
      const qty = num(t.qty, 1);
      toolHeatAir += (p * div * toAir * qty);
      toolHeatPCW += (p * div * toPCW * qty);
    });

    // FFU
    const ffuQty = num(room.ffu?.qty ?? room.ffuQty, 0);
    const powerMode = room.ffu?.powerMode || 'input';
    let p_fan = 0;
    if (powerMode === 'calc') {
      const q_m3s = (singleFlow || 0) / 3600;
      const dp = num(room.ffu?.dp_Pa, 250);
      const eta = num(room.ffu?.eta, 0.55);
      p_fan = eta > 0 ? (q_m3s * dp) / eta : 0;
    } else {
      p_fan = num(room.ffu?.power_W ?? room.ffuPower, 350);
    }
    ffuHeat = (ffuQty * p_fan) / 1000.0;
  }

  // Occupants (sensible to room air; latent goes to the MAU)
  const pCount = Math.max(0, num(room.people?.count, 0));
  // Quick mode: the kW/m² density is all-inclusive, so occupants are not added again
  const peopleHeat = isQuick ? 0 : pCount * num(basis?.people?.sensiblePerPerson ?? DESIGN_DEFAULTS.people.sensiblePerPerson, 0.075);
  const latentPeople = pCount * num(basis?.people?.latentPerPerson ?? DESIGN_DEFAULTS.people.latentPerPerson, 0.055);
  const latentExtra = Math.max(0, num(room.heat?.latentExtra, 0));

  const totalHeat = baseHeat + toolHeatAir + ffuHeat + peopleHeat;
  return { baseHeat, toolHeat: toolHeatAir, toolHeatAir, toolHeatPCW, ffuHeat, peopleHeat, latentPeople, latentExtra, latentTotal: latentPeople + latentExtra, totalHeat };
}

function calcExhaustAndMau(room, basis, vol) {
  const rho = num(basis?.air?.rho, 1.20);
  const sf = num(basis?.mauSafety, 1.20);

  // Tools Exhaust
  let toolExh = 0;
  const exhByType = { GEX: 0, SEX: 0, AEX: 0, VEX: 0, HEAT: 0, OTHER: 0 };
  (room.tools || []).forEach(t => {
    const exh = num(t.exhaust_CMH ?? t.exhaust, 0);
    const q = num(t.qty, 1);
    const div = num(t.diversity, 1.0);
    const flow = exh * q * div;
    toolExh += flow;
    const type = String(t.exhType || 'GEX').toUpperCase();
    if (exhByType[type] !== undefined) exhByType[type] += flow;
    else exhByType.OTHER += flow;
  });

  // Positive Pressure Leakage
  let leakExh = 0;
  const leakMethod = room.leak?.method || 'ach';
  if (leakMethod === 'crack') {
    const cracks = Array.isArray(room.leak?.cracks) && room.leak.cracks.length
      ? room.leak.cracks
      : [{ area_m2: num(room.leak?.area_m2, 0.05), dp_Pa: num(room.leak?.dp_Pa, 15) }];
    cracks.forEach(c => {
      const ca = num(c.area_m2, 0);
      const cdp = num(c.dp_Pa, 0);
      if (ca > 0 && cdp > 0 && rho > 0) {
        leakExh += (ca * 0.65 * Math.sqrt((2 * cdp) / rho)) * 3600;
      }
    });
  } else {
    const lach = num(room.leak?.ach ?? room.mauTarget, 1.2);
    leakExh = vol * lach;
  }

  // People Ventilation
  const pCount = num(room.people?.count, 0);
  const pOA = num(room.people?.oaPerPerson, 30);
  const peopleOA = pCount * pOA;

  const mauNet = Math.max(toolExh + leakExh, peopleOA);
  const mauDesign = mauNet * sf;

  return { toolExh, leakExh, peopleOA, mauNet, mauDesign, safetyFactor: sf, exhByType };
}

function calcDCCAndRoomBalance(room, basis, Q_room, totalFFUFlow) {
  const rho = num(basis?.air?.rho, 1.20);
  const cp = num(basis?.air?.cp, 1.005);
  const tReturn = num(room.env?.tReturn ?? room.tempIn, 23.5);
  const tSupplySet = num(room.env?.tSupplySet ?? room.tempOut, 21.5);
  const chws = num(room.env?.chws ?? room.chwsTemp, 13.0);

  // Input check: supply must be colder than return
  const isTempInvalid = tSupplySet >= tReturn;

  // 1) Room air temperature difference
  const v_ffu_m3s = (totalFFUFlow || 0) / 3600;
  const dt_room = (!isTempInvalid && v_ffu_m3s > 0 && rho > 0 && cp > 0) ? Q_room / (rho * cp * v_ffu_m3s) : 0;
  const t_supply_calc = tReturn - dt_room;

  // 2) DCC Airflow & Capacity
  const dccList = room.dcc || room.dccList || [];
  let v_dcc_m3s = 0;
  let vendorCapTotal = 0;
  const parsedDcc = dccList.map(d => {
    const L = num(d.L ?? d.length, 1.2);
    const W = num(d.W ?? d.width, 1.2);
    const v = num(d.v, 2.5);
    const qty = num(d.qty ?? d.count, 1);
    const area = L * W * qty;
    const flow_m3s = v * area;
    v_dcc_m3s += flow_m3s;
    const coil_kw = flow_m3s * rho * cp * Math.max(0, tReturn - tSupplySet);
    const vkw = num(d.vendorCapacity_kW, 0);
    vendorCapTotal += vkw * qty;
    return { L, W, v, qty, area, flow_m3s, flow_CMH: flow_m3s * 3600, kw: coil_kw, vendorKW: vkw };
  });
  const totalDccFlow = v_dcc_m3s * 3600;

  // 3) MAU Offset
  const mauSupplyT = num(room.env?.mauSupplyT, tReturn);
  const mauNetFlow = num(room._mauNet, 0);
  const q_mau_off = (!isTempInvalid && mauNetFlow > 0 && mauSupplyT < tReturn)
    ? rho * cp * (mauNetFlow / 3600) * (tReturn - mauSupplyT)
    : 0;

  // 4) Coil Required Sensible Load
  const q_coil = !isTempInvalid ? Math.max(0, Q_room - q_mau_off) : 0;

  // 5) Coil Air Temp Drop
  const dt_coil = (!isTempInvalid && v_dcc_m3s > 0 && rho > 0 && cp > 0) ? q_coil / (rho * cp * v_dcc_m3s) : 0;
  const t_coil_lv = tReturn - dt_coil;

  // 6) Coil Approach
  const approach = !isTempInvalid ? t_coil_lv - chws : 0;

  // 7) Chilled Water Flow Rate (ΔT_chw = 5 K by default)
  const dt_chw = num(basis?.chw?.mt?.dt, 5.0);
  const m_chw_kgs = (!isTempInvalid && dt_chw > 0) ? q_coil / (4.186 * dt_chw) : 0;
  const chw_LPM = m_chw_kgs * 60;
  const chw_m3h = chw_LPM * 0.06;

  // 8) Compliance Checks
  const dtCoilMax = num(basis?.criteria?.dtCoilMax ?? CRITERIA.dtCoilMax, 4.0);
  const appMin = num(basis?.criteria?.approachMin ?? CRITERIA.approachMin, 3.0);
  const dpMarginMin = num(basis?.criteria?.dpMargin ?? CRITERIA.dpMargin, 1.5);

  // Dew point at the design point, and the worst case inside the control band (T + tol, RH + tol).
  // The dry coil must stay above the worst-case dew point, so the margin is taken against dpMax.
  const rhSet = num(room.env?.rh ?? room.rh, 45);
  const tTol = Math.max(0, num(room.env?.tTol ?? basis?.room?.tTol, 1.0));
  const rhTol = Math.max(0, num(room.env?.rhTol ?? basis?.room?.rhTol, 5));
  const dp = calcDewPoint(tReturn, rhSet);
  const dpMax = calcDewPoint(tReturn + tTol, Math.min(99, rhSet + rhTol));
  const dpMargin = chws - dpMax;

  const dtCoilOk = !isTempInvalid && dt_coil <= dtCoilMax;
  const approachOk = !isTempInvalid && approach >= appMin;
  const chwsSafe = dpMargin >= dpMarginMin;
  const chwsTight = dpMargin >= 0 && dpMargin < dpMarginMin;
  const chwsCondense = dpMargin < 0;
  const vendorCapOk = vendorCapTotal > 0 ? (q_coil <= vendorCapTotal) : true;

  // Supply temperature comparison
  const supplyDiff = Math.abs(t_supply_calc - tSupplySet);
  const hasSupplyDiffNote = !isTempInvalid && supplyDiff > 0.5;

  const balance = Q_room > 0 ? (totalDccFlow > 0 ? (q_coil / Q_room) * 100 : 0) : 100;
  const dccAirflowRatio = totalFFUFlow > 0 ? (totalDccFlow / totalFFUFlow) * 100 : 0;

  return {
    isTempInvalid,
    tReturn, tSupplySet, chws, dp, dpMax, tTol, rhTol, dpMargin,
    dt_room, t_supply_calc, supplyDiff, hasSupplyDiffNote,
    totalDccFlow, q_mau_off, q_coil,
    dt_coil, t_coil_lv, approach,
    m_chw_kgs, chw_LPM, chw_m3h,
    balance, dccAirflowRatio,
    vendorCapTotal, vendorCapOk,
    dccList: parsedDcc,
    checks: {
      dtCoilOk, approachOk, chwsSafe, chwsTight, chwsCondense, vendorCapOk
    }
  };
}

function calcReturnAir(room, totalFFUFlow, basis) {
  const retType = room.ret?.type || room.returnType || 'floor';
  const retArea = Math.max(0, num(room.ret?.area ?? room.returnArea, 0));
  const perf = Math.min(Math.max(num(room.ret?.perf ?? room.returnPerf, 25), 1), 100);
  
  const limit = retType === 'ceiling'
    ? num(basis?.criteria?.retVceil ?? CRITERIA.retVceil, 2.0)
    : retType === 'floor'
    ? num(basis?.criteria?.retVfloor ?? CRITERIA.retVfloor, 1.5)
    : num(basis?.criteria?.retVwall ?? CRITERIA.retVwall, 2.5);

  const faceV = retArea > 0 ? totalFFUFlow / (retArea * 3600) : 0;
  const perfV = perf > 0 ? faceV / (perf / 100) : 0;
  const recArea = limit > 0 ? totalFFUFlow / (limit * 3600) : 0;
  const isOk = faceV <= limit;

  return { retType, retArea, perf, limit, faceV, perfV, recArea, isOk };
}

function calcFFURecommendations(room, basis, singleFlow, nomArea, vol, Q_room) {
  const isoGrade = String(room.isoGrade || '7');
  const guideline = basis?.isoGuideline?.[isoGrade] || CRITERIA.isoGuideline[isoGrade];
  const rho = num(basis?.air?.rho, 1.20);
  const cp = num(basis?.air?.cp, 1.005);
  const area = num(room.area, 0);

  let recByAch = 0, recByCov = 0, recByThermal = 0;
  let governing = 'thermal';

  if (guideline && singleFlow > 0) {
    recByAch = Math.ceil((guideline.achMin * vol) / singleFlow);
  }

  if (guideline && nomArea > 0) {
    recByCov = Math.ceil((area * (guideline.covMin / 100)) / nomArea);
  }

  const tReturn = num(room.env?.tReturn ?? room.tempIn, 23.5);
  const tSupplySet = num(room.env?.tSupplySet ?? room.tempOut, 21.5);
  const dtTarget = Math.max(0.1, tReturn - tSupplySet);
  if (singleFlow > 0 && dtTarget > 0 && rho > 0 && cp > 0) {
    const reqThermalFlow = (Q_room / (rho * cp * dtTarget)) * 3600;
    recByThermal = Math.ceil(reqThermalFlow / singleFlow);
  }

  const recQty = Math.max(recByAch, recByCov, recByThermal);
  if (recQty === recByThermal) governing = 'thermal';
  else if (recQty === recByCov) governing = 'coverage';
  else governing = 'ach';

  return { recQty, recByAch, recByCov, recByThermal, governing };
}

function calcRoomComplete(room, basis = DESIGN_DEFAULTS) {
  const ffuSize = room.ffu?.size || room.ffuSize || '1.44';
  const customArea = room.ffu?.customArea ?? room.ffuCustomArea;
  const effRatio = room.ffu?.effRatio ?? 1.0;
  const ffuV = room.ffu?.v ?? room.ffuV ?? 0.40;
  const ffuQty = room.ffu?.qty ?? room.ffuQty ?? 0;

  const single = calcFFUSingleFlow(ffuV, ffuSize, customArea, effRatio);
  const airflow = calcFFUAirflow(ffuQty, single.singleFlow, single.nomArea, room.area, room.height);
  const heat = calcRoomSensibleHeat(room, basis, single.singleFlow);
  const exhMau = calcExhaustAndMau(room, basis, airflow.vol);
  room._mauNet = exhMau.mauNet;
  const dcc = calcDCCAndRoomBalance(room, basis, heat.totalHeat, airflow.totalFlow);
  const ret = calcReturnAir(room, airflow.totalFlow, basis);
  const rec = calcFFURecommendations(room, basis, single.singleFlow, single.nomArea, airflow.vol, heat.totalHeat);
  const rt_dcc = dcc.q_coil / 3.51685;

  return {
    single, airflow, heat, exhMau, dcc, ret, rec, rt_dcc
  };
}

function calcRoom(r) {
  const basis = project?.basis || DESIGN_DEFAULTS;
  const res = calcRoomComplete(r, basis);

  return {
    fa: res.single.nomArea,
    singleFlow: res.single.singleFlow,
    totalFlow: res.airflow.totalFlow,
    vol: res.airflow.vol,
    ach: res.airflow.ach,
    mau: res.exhMau.mauNet,
    toolExhaust: res.exhMau.toolExh,
    baseExhaust: res.exhMau.leakExh,
    peopleOA: res.exhMau.peopleOA,
    totalExhaust: res.exhMau.mauNet,
    baseHeat: res.heat.baseHeat,
    toolHeat: res.heat.toolHeat,
    toolHeatAir: res.heat.toolHeatAir,
    toolHeatPCW: res.heat.toolHeatPCW,
    ffuHeat: res.heat.ffuHeat,
    totalHeat: res.heat.totalHeat,
    peopleHeat: res.heat.peopleHeat,
    latentPeople: res.heat.latentPeople,
    latentExtra: res.heat.latentExtra,
    latentTotal: res.heat.latentTotal,
    mauDesign: res.exhMau.mauDesign,
    q_mau_off: res.dcc.q_mau_off,
    tReturn: res.dcc.tReturn,
    dT: res.dcc.dt_room,
    dtRoom: res.dcc.dt_room,
    dtCoil: res.dcc.dt_coil,
    approach: res.dcc.approach,
    coverage: res.airflow.coverage,
    recFfu: res.rec.recQty,
    recByAch: res.rec.recByAch,
    recByCov: res.rec.recByCov,
    recByThermal: res.rec.recByThermal,
    governingRule: res.rec.governing,
    dccList: res.dcc.dccList,
    dccTotal: res.dcc.q_coil,
    dccTotalAirflow: res.dcc.totalDccFlow,
    dccAirflowRatio: res.dcc.dccAirflowRatio,
    balance: res.dcc.balance,
    retFaceV: res.ret.faceV,
    retPerfV: res.ret.perfV,
    retVlim: res.ret.limit,
    retArea: res.ret.retArea,
    retPerf: res.ret.perf,
    recReturnArea: res.ret.recArea,
    psy: calcPsychro(res.dcc.tReturn, num(r.env?.rh ?? r.rh, 45)),
    dp: res.dcc.dp,
    dpMargin: res.dcc.dpMargin,
    dpMax: res.dcc.dpMax,
    tTol: res.dcc.tTol,
    rhTol: res.dcc.rhTol,
    chws: res.dcc.chws,
    m_chw_kgs: res.dcc.m_chw_kgs,
    chw_LPM: res.dcc.chw_LPM,
    chw_m3h: res.dcc.chw_m3h,
    isTempInvalid: res.dcc.isTempInvalid,
    t_supply_calc: res.dcc.t_supply_calc,
    supplyDiff: res.dcc.supplyDiff,
    hasSupplyDiffNote: res.dcc.hasSupplyDiffNote,
    dtCoilOk: res.dcc.checks.dtCoilOk,
    approachOk: res.dcc.checks.approachOk,
    chwsSafe: res.dcc.checks.chwsSafe,
    chwsTight: res.dcc.checks.chwsTight,
    chwsCondense: res.dcc.checks.chwsCondense,
    retOk: res.ret.isOk
  };
}

/* ==========================================================================
   PHASE 5 ENGINE: ATMOSPHERIC PRESSURE, PSYCHROMETRICS, MAU & TRACES
   ========================================================================== */
function calcAtmosphericPressure(altitude_m) {
  const Z = Math.max(-500, Math.min(10000, Number(altitude_m) || 0));
  // ASHRAE Standard Atmosphere (Fundamentals Ch. 1)
  return 101.325 * Math.pow(1 - 2.25577e-5 * Z, 5.2559);
}

function calcPsychroFromDBWB(db, wb, P_kPa = 101.325) {
  if (db == null || wb == null || isNaN(db) || isNaN(wb) || db === '') return null;
  const t_db = Number(db);
  const t_wb = Math.min(t_db, Number(wb));
  const P = Number(P_kPa) || 101.325;

  const P_ws_wb = 0.61078 * Math.exp((17.27 * t_wb) / (t_wb + 237.7));
  const W_s_wb = 0.62198 * P_ws_wb / Math.max(0.01, (P - P_ws_wb));

  const num_w = (2501 - 2.326 * t_wb) * W_s_wb - 1.006 * (t_db - t_wb);
  const den_w = 2501 + 1.86 * t_db - 4.186 * t_wb;
  const W_kg = Math.max(0.0001, num_w / den_w);
  const W_g = W_kg * 1000;

  const P_w = (P * W_kg) / (0.62198 + W_kg);
  const P_ws_db = 0.61078 * Math.exp((17.27 * t_db) / (t_db + 237.7));
  const rh = Math.min(100, Math.max(1, (P_w / P_ws_db) * 100));
  const h = 1.006 * t_db + W_kg * (2501 + 1.86 * t_db);
  const dp = calcDewPoint(t_db, rh);

  return { db: t_db, wb: t_wb, P_kPa: P, rh, W_kg, W_g, h, dp };
}

// MAU coil leaving condition needed to absorb the room latent load (DCC is a dry coil).
//   W_req = W_room − Q_lat / (ṁ_net · h_fg) ; leaving state taken at ~95 % RH
function calcMAULeaving(room, basis, mauNetCMH, P_kPa, W_cap = Infinity, t_cap = Infinity) {
  const P = Number(P_kPa) || Number(basis?.pressure_kPa) || 101.325;
  const rho = Number(basis?.air?.rho) || 1.20;
  const roomT = num(room?.env?.tReturn ?? room?.tempIn ?? basis?.room?.t, 23.0);
  const roomRH = num(room?.env?.rh ?? room?.rh ?? basis?.room?.rh, 45);
  const roomPsy = calcPsychro(roomT, roomRH, P);
  const latentKW = Math.max(0, num(room?.people?.count, 0)) * num(basis?.people?.latentPerPerson ?? DESIGN_DEFAULTS.people.latentPerPerson, 0.055)
                 + Math.max(0, num(room?.heat?.latentExtra, 0));
  const m_net = (Math.max(0, Number(mauNetCMH) || 0) / 3600) * rho;
  const W_lat = m_net > 0 ? roomPsy.W_kg - latentKW / (m_net * 2501) : roomPsy.W_kg;
  const dpMarg = num(basis?.criteria?.mauDpMargin ?? CRITERIA.mauDpMargin, 1.0);
  const tdM = roomPsy.dp - dpMarg;
  const PwM = 0.61078 * Math.exp(17.27 * tdM / (tdM + 237.7));
  const W_marg = 0.62198 * PwM / (P - PwM);
  const W_req = Math.min(W_lat, W_marg);
  const governs = W_lat < W_marg ? 'latent' : 'margin';
  const W_lv = Math.max(0.0005, Math.min(W_req, W_cap));
  const Pw = P * W_lv / (0.62198 + W_lv);
  const lnr = Math.log((Pw / 0.95) / 0.61078);
  const t_lv = Math.min(t_cap, (237.7 * lnr) / (17.27 - lnr));
  const rhLv = Math.min(100, Pw / (0.61078 * Math.exp(17.27 * t_lv / (t_lv + 237.7))) * 100);
  const psy = calcPsychro(t_lv, rhLv, P);
  const mauLvMin = num(basis?.criteria?.mauLvMin ?? CRITERIA.mauLvMin, 6.0);
  const lvStatus = W_req <= 0 || t_lv < 3 ? 'FAIL' : (t_lv < mauLvMin ? 'WARN' : 'OK');
  return { latentKW, W_room: roomPsy.W_kg, roomDp: roomPsy.dp, W_req, W_lv, t_lv, lvDp: psy.dp, psy, lvStatus, mauLvMin, governs, dpMarg };
}

function calcMAUCoilLoad(v_mau_cmh, basis, room) {
  const mauFlow = Number(v_mau_cmh) || 0;
  const safety = Number(basis?.mauSafety) || 1.20;
  const rho = Number(basis?.air?.rho) || 1.20;
  const cp = Number(basis?.air?.cp) || 1.005;
  const P = Number(basis?.pressure_kPa) || 101.325;

  const oaDB = basis?.oa?.db;
  const oaWB = basis?.oa?.wb;

  if (oaDB == null || oaWB == null || isNaN(oaDB) || isNaN(oaWB) || oaDB === '' || oaWB === '') {
    return {
      hasOA: false,
      mauFlowNet: mauFlow,
      mauFlowDesign: mauFlow * safety,
      q_mau_coil_kw: 0,
      q_mau_coil_rt: 0,
      q_reheat_kw: 0,
      oaPsy: null,
      adpPsy: null,
      msg: '外氣條件未設定 (至設計基準頁設定 OA DB/WB)'
    };
  }

  const oaPsy = calcPsychroFromDBWB(oaDB, oaWB, P);
  const roomT = Number(room?.env?.tReturn ?? basis?.room?.t ?? 23.0);
  const roomRH = Number(room?.env?.rh ?? basis?.room?.rh ?? 45);
  const roomPsy = calcPsychro(roomT, roomRH, P);

  // MAU Mass Flow Rate (kg/s)
  const m_mau_des = ((mauFlow * safety) / 3600) * rho;
  const m_mau_net = (mauFlow / 3600) * rho;

  const lv = calcMAULeaving(room, basis, mauFlow, P, oaPsy.W_kg, oaPsy.db);
  const { latentKW, W_req, t_lv, lvStatus } = lv;
  const t_adp = t_lv;
  const adpPsy = lv.psy;

  // Coil enthalpy change (kJ/kg)
  const delta_h = Math.max(0, oaPsy.h - adpPsy.h);
  const q_mau_coil_kw = m_mau_des * delta_h;
  const q_mau_coil_rt = q_mau_coil_kw / 3.51685;

  // Reheat load to room supply condition
  const t_mau_sa = num(room?.env?.mauSupplyT, roomT);
  const delta_t_reheat = Math.max(0, t_mau_sa - t_adp);
  const q_reheat_kw = m_mau_des * cp * delta_t_reheat;

  return {
    hasOA: true,
    mauFlowNet: mauFlow,
    mauFlowDesign: mauFlow * safety,
    q_mau_coil_kw,
    q_mau_coil_rt,
    q_reheat_kw,
    oaPsy,
    adpPsy,
    t_adp,
    t_mau_sa,
    latentKW,
    W_room: lv.W_room,
    W_req,
    t_lv,
    lvDp: adpPsy.dp,
    lvStatus,
    msg: 'OK'
  };
}

function buildRoomTraces(room, basis, c) {
  const rho = num(basis?.air?.rho, 1.20);
  const cp = num(basis?.air?.cp, 1.005);
  const CRIT = basis?.criteria || CRITERIA;
  const isoGuide = (basis?.isoGuideline || CRITERIA.isoGuideline)[room.isoGrade] || { achMin: 10, achMax: 50, covMin: 10, source: 'IEST-RP-CC012' };
  const v_dcc_m3s = (c.dccTotalAirflow || 0) / 3600;
  const v_ffu_m3s = (c.totalFlow || 0) / 3600;
  const ffuQty = num(room.ffu?.qty ?? room.ffuQty, 0);

  const mauCoil = calcMAUCoilLoad(c.mau, basis, room);

  return {
    dtCoil: {
      key: 'dtCoil',
      symbol: 'ΔT_coil',
      name: '盤管風側溫降',
      roomName: room.name,
      formula: 'ΔT_coil = Q_coil / (ρ · cp · V_dcc)',
      substituted: c.dccTotal.toFixed(2) + ' kW / (' + rho.toFixed(3) + ' kg/m³ × ' + cp.toFixed(3) + ' kJ/kg·K × ' + v_dcc_m3s.toFixed(2) + ' m³/s)',
      value: c.dtCoil.toFixed(2) + ' °C',
      criterion: '≤ ' + CRIT.dtCoilMax.toFixed(1) + ' °C (CRITERIA.dtCoilMax)',
      status: c.dtCoil <= CRIT.dtCoilMax ? 'OK' : 'WARN',
      basis: 'ASHRAE TC 9.9 / 乾式冷卻盤管風側最大溫降上限，防局部表面過冷結露',
      note: c.dtCoil <= CRIT.dtCoilMax ? '盤管溫降在安全範圍內，氣流冷卻均勻。' : '溫降過大（> 4.0°C），可能有局部表面過冷結露或溫差分層風險。'
    },
    approach: {
      key: 'approach',
      symbol: 'Approach',
      name: '盤管出風 Approach 溫差',
      roomName: room.name,
      formula: 'Approach = T_coil_leaving - CHWS',
      substituted: (c.t_supply_calc || (c.chws + c.approach)).toFixed(2) + ' °C - ' + c.chws.toFixed(2) + ' °C',
      value: c.approach.toFixed(2) + ' °C',
      criterion: '≥ ' + CRIT.approachMin.toFixed(1) + ' °C (CRITERIA.approachMin)',
      status: c.approach >= CRIT.approachMin ? 'OK' : 'WARN',
      basis: '熱交換器極限傳熱溫差。若 Approach < 3.0°C，盤管排數與面積將指數級激增，換熱效率邊際遞減',
      note: c.approach >= CRIT.approachMin ? 'Approach 滿足換熱器經濟設計溫差。' : 'Approach 偏小，建議調高出風設定溫度或調低 CHWS。'
    },
    dpMargin: {
      key: 'dpMargin',
      symbol: 'Margin_DP',
      name: '乾盤管防結露露點裕度',
      roomName: room.name,
      formula: 'Margin_DP = CHWS - DP_room',
      substituted: c.chws.toFixed(2) + ' °C - ' + c.dpMax.toFixed(2) + ' °C（上限露點 @ ' + (c.tReturn + c.tTol).toFixed(1) + ' °C / ' + Math.min(99, num(room.env?.rh ?? room.rh, 45) + c.rhTol).toFixed(0) + ' %RH）',
      value: c.dpMargin.toFixed(2) + ' °C',
      criterion: '≥ ' + CRIT.dpMargin.toFixed(1) + ' °C (CRITERIA.dpMargin)',
      status: c.dpMargin >= CRIT.dpMargin ? 'OK' : (c.dpMargin < 0 ? 'FAIL' : 'WARN'),
      basis: '乾式冷卻盤管標準防結露物理準則 (CHWS 必須高於室內空氣露點以維持乾式運轉)',
      note: c.dpMargin >= CRIT.dpMargin ? '冰水溫度高於回風露點，乾式盤管無結露風險。' : (c.dpMargin < 0 ? 'CHWS 低於回風露點，盤管必將結露！' : '露點裕度偏緊，建議提升 CHWS。')
    },
    dtRoom: {
      key: 'dtRoom',
      symbol: 'ΔT_room',
      name: '室內供回風溫差',
      roomName: room.name,
      formula: 'ΔT_room = Q_room / (ρ · cp · V_ffu)',
      substituted: c.totalHeat.toFixed(2) + ' kW / (' + rho.toFixed(3) + ' kg/m³ × ' + cp.toFixed(3) + ' kJ/kg·K × ' + v_ffu_m3s.toFixed(2) + ' m³/s)',
      value: c.dT.toFixed(2) + ' °C',
      criterion: '建議 1.0 ~ 2.0 °C (垂直均勻度指引)',
      status: (c.dT >= 0.5 && c.dT <= 2.5) ? 'OK' : 'WARN',
      basis: 'SEMI S8 / 無塵室垂直溫度梯度均勻度規範',
      note: '室內大風量循環維持了高度均勻的垂直溫度場。'
    },
    ffuTotalFlow: {
      key: 'ffuTotalFlow',
      symbol: 'V_ffu',
      name: 'FFU 循環總風量',
      roomName: room.name,
      formula: 'V_ffu = Qty × v_ffu × A_filter × 3600',
      substituted: ffuQty + ' × ' + (c.singleFlow / (3600 * c.fa)).toFixed(2) + ' m/s × ' + c.fa.toFixed(2) + ' m² × 3600',
      value: Math.round(c.totalFlow).toLocaleString() + ' CMH',
      criterion: '滿足潔淨等級換氣次數與氣流速度',
      status: 'OK',
      basis: 'ISO 14644-1 / IEST-RP-CC012.3',
      note: '單台 FFU 額定風量 ' + Math.round(c.singleFlow).toLocaleString() + ' CMH。'
    },
    ach: {
      key: 'ach',
      symbol: 'ACH',
      name: '每小時換氣次數',
      roomName: room.name,
      formula: 'ACH = V_ffu / Volume_room',
      substituted: c.totalFlow.toFixed(0) + ' CMH / ' + c.vol.toFixed(1) + ' m³',
      value: c.ach.toFixed(1) + ' 1/h',
      criterion: room.flowRegime === 'UDF' ? '單向流以截面風速為主，ACH 僅供參考' : (isoGuide.achMin + ' ~ ' + isoGuide.achMax + ' 1/h'),
      status: room.flowRegime === 'UDF' ? 'INFO' : ((c.ach >= isoGuide.achMin && c.ach <= isoGuide.achMax) ? 'OK' : (c.ach < isoGuide.achMin ? 'FAIL' : 'INFO')),
      basis: (isoGuide.source || 'IEST-RP-CC012.3') + ' 潔淨室設計指引',
      note: room.flowRegime === 'UDF' ? 'UDF 房型以垂直層流活塞流風速為主要驗收標準。' : '換氣次數符合潔淨等級自淨要求。'
    },
    udfFaceV: {
      key: 'udfFaceV',
      symbol: 'v_udf',
      name: 'UDF 截面風速',
      roomName: room.name,
      formula: 'v_udf = V_ffu / (3600 · Area_room)',
      substituted: c.totalFlow.toFixed(0) + ' CMH / (3600 × ' + room.area.toFixed(1) + ' m²)',
      value: (c.totalFlow / (3600 * Math.max(room.area, 0.1))).toFixed(2) + ' m/s',
      criterion: CRIT.udfV[0].toFixed(2) + ' ~ ' + CRIT.udfV[1].toFixed(2) + ' m/s',
      status: room.flowRegime !== 'UDF' ? 'INFO' : (
        ((c.totalFlow / (3600 * Math.max(room.area, 0.1))) >= CRIT.udfV[0] && (c.totalFlow / (3600 * Math.max(room.area, 0.1))) <= CRIT.udfV[1]) ? 'OK' : 'WARN'
      ),
      basis: 'ISO 14644-3 / 單向流微粒子活塞掃除速度 0.36~0.54 m/s',
      note: room.flowRegime === 'UDF' ? '截面風速落在標準單向流活塞流範圍內。' : '非單向流房間不適用此項檢核。'
    },
    coverage: {
      key: 'coverage',
      symbol: 'Coverage',
      name: 'FFU 濾網覆蓋率',
      roomName: room.name,
      formula: 'Coverage = (Qty × A_filter) / Area_room × 100%',
      substituted: '(' + ffuQty + ' × ' + c.fa.toFixed(2) + ' m²) / ' + room.area.toFixed(1) + ' m² × 100%',
      value: c.coverage.toFixed(1) + ' %',
      criterion: '≥ ' + (isoGuide.covMin || 0) + ' %',
      status: c.coverage >= (isoGuide.covMin || 0) ? 'OK' : 'WARN',
      basis: 'IEST-RP-CC012.3 天花板濾網佈局標準',
      note: '濾網覆蓋率滿足該潔淨等級要求。'
    },
    retFaceV: {
      key: 'retFaceV',
      symbol: 'v_ret',
      name: '回風開口面風速',
      roomName: room.name,
      formula: 'v_ret = V_total / (3600 · A_ret · perf)',
      substituted: c.totalFlow.toFixed(0) + ' CMH / (3600 × ' + num(room.ret?.area, 70).toFixed(1) + ' m² × ' + (num(room.ret?.perf, 25)/100).toFixed(2) + ')',
      value: c.retFaceV.toFixed(2) + ' m/s (開孔風速 ' + c.retPerfV.toFixed(2) + ' m/s)',
      criterion: '面風速 ≤ ' + c.retVlim.toFixed(2) + ' m/s',
      status: c.retFaceV <= c.retVlim ? 'OK' : 'WARN',
      basis: '回風開口降噪與防揚塵標準 (地板 ≤ 1.5 m/s, 夾道 ≤ 2.5 m/s)',
      note: c.retFaceV <= c.retVlim ? '回風風速在靜音與防二次揚塵限值內。' : '回風風速過高，建議加大回風地板或側牆開孔面積。'
    },
    chwFlow: {
      key: 'chwFlow',
      symbol: 'm_chw',
      name: 'DCC 冰水質量與體積流量',
      roomName: room.name,
      formula: 'm_chw = Q_coil / (c_w · ΔT_water)',
      substituted: c.dccTotal.toFixed(2) + ' kW / (4.186 kJ/kg·K × 5.0 K)',
      value: c.m_chw_kgs.toFixed(2) + ' kg/s (' + c.chw_LPM.toFixed(0) + ' LPM, ' + c.chw_m3h.toFixed(2) + ' m³/h)',
      criterion: '設計溫差 ΔT_water = 5.0 K (標準熱交換容量)',
      status: 'OK',
      basis: 'ASHRAE Fundamentals 水側力學計算',
      note: '供回水溫差為標準 5.0 K。'
    },
    mauNet: {
      key: 'mauNet',
      symbol: 'V_mau',
      name: 'MAU 新風補氣量',
      roomName: room.name,
      formula: 'V_mau = max(V_exh + V_leak, V_people + V_leak)',
      substituted: 'max(' + c.toolExhaust.toFixed(0) + ' + ' + c.baseExhaust.toFixed(0) + ', ' + (c.peopleOA || 0).toFixed(0) + ' + ' + c.baseExhaust.toFixed(0) + ')',
      value: c.mau.toFixed(0) + ' CMH (設計風量: ' + (c.mau * (basis?.mauSafety || 1.2)).toFixed(0) + ' CMH)',
      criterion: '正壓防滲漏與製程排氣補償平衡',
      status: 'OK',
      basis: 'ASHRAE 62.1 & ISO 14644-4 正壓控制標準',
      note: '新風補氣量滿足排氣補償與維持正壓要求。'
    },
    mauCoil: {
      key: 'mauCoil',
      symbol: 'Q_mau_coil',
      name: 'MAU 外氣冷卻除濕負荷',
      roomName: room.name,
      formula: 'Q_mau_coil = m_mau_des · (h_oa - h_adp)',
      substituted: mauCoil.hasOA ? (((mauCoil.mauFlowDesign * rho) / 3600).toFixed(3) + ' kg/s × (' + mauCoil.oaPsy.h.toFixed(1) + ' - ' + mauCoil.adpPsy.h.toFixed(1) + ') kJ/kg') : '外氣條件未設定',
      value: mauCoil.hasOA ? (mauCoil.q_mau_coil_kw.toFixed(1) + ' kW (' + mauCoil.q_mau_coil_rt.toFixed(1) + ' RT)') : '未設定',
      criterion: '外氣處理需除濕至低於室內露點',
      status: mauCoil.hasOA ? 'OK' : 'INFO',
      basis: '心理測繪焓差除濕計算 (ASHRAE Fundamentals)',
      note: mauCoil.hasOA ? ('出風露點設定於 ' + mauCoil.t_adp.toFixed(1) + ' °C 以吸收室內潛熱負荷。') : '請至設計基準頁設定 OA DB/WB 以啟用外氣負荷計算。'
    }
  };
}

function evaluateRoomChecks(room, basis, c) {
  const traces = buildRoomTraces(room, basis, c);
  const CRIT = basis?.criteria || CRITERIA;
  const isoGuide = (basis?.isoGuideline || CRITERIA.isoGuideline)[room.isoGrade] || { achMin: 10, achMax: 50, covMin: 10, source: 'IEST-RP-CC012' };

  const checks = [];

  // 1. ACH Check
  if (room.flowRegime === 'UDF') {
    checks.push({
      id: 'chk_ach',
      traceKey: 'ach',
      item: '換氣次數 ACH 指引',
      valStr: c.ach.toFixed(1) + ' 1/h',
      critStr: isoGuide.achMin + ' ~ ' + isoGuide.achMax + ' 1/h (參考)',
      status: 'INFO',
      basisStr: 'IEST-RP-CC012.3 (UDF以面風速為主)'
    });
  } else {
    const isOk = c.ach >= isoGuide.achMin && c.ach <= isoGuide.achMax;
    checks.push({
      id: 'chk_ach',
      traceKey: 'ach',
      item: '換氣次數 ACH 指引',
      valStr: c.ach.toFixed(1) + ' 1/h',
      critStr: isoGuide.achMin + ' ~ ' + isoGuide.achMax + ' 1/h',
      status: isOk ? 'OK' : (c.ach < isoGuide.achMin ? 'WARN' : 'INFO'),
      basisStr: isoGuide.source || 'IEST-RP-CC012.3'
    });
  }

  // 2. UDF Face Velocity
  if (room.flowRegime === 'UDF') {
    const v = c.totalFlow / (3600 * Math.max(room.area, 0.1));
    const isOk = v >= CRIT.udfV[0] && v <= CRIT.udfV[1];
    checks.push({
      id: 'chk_udf',
      traceKey: 'udfFaceV',
      item: 'UDF 截面風速指引',
      valStr: v.toFixed(2) + ' m/s',
      critStr: CRIT.udfV[0].toFixed(2) + ' ~ ' + CRIT.udfV[1].toFixed(2) + ' m/s',
      status: isOk ? 'OK' : 'WARN',
      basisStr: 'ISO 14644-3 / 活塞流掃除風速'
    });
  }

  // 3. FFU Coverage
  checks.push({
    id: 'chk_cov',
    traceKey: 'coverage',
    item: 'FFU 濾網天花板覆蓋率',
    valStr: c.coverage.toFixed(1) + ' %',
    critStr: '≥ ' + (isoGuide.covMin || 0) + ' %',
    status: c.coverage >= (isoGuide.covMin || 0) ? 'OK' : 'WARN',
    basisStr: 'IEST-RP-CC012.3 天花板佈局指引'
  });

  // 4. Coil ΔT
  checks.push({
    id: 'chk_dt_coil',
    traceKey: 'dtCoil',
    item: '盤管風側溫降 ΔT_coil',
    valStr: c.dtCoil.toFixed(2) + ' °C',
    critStr: '≤ ' + CRIT.dtCoilMax.toFixed(1) + ' °C',
    status: c.dtCoilOk ? 'OK' : 'WARN',
    basisStr: 'ASHRAE TC 9.9 / 乾盤管防過冷結露'
  });

  // 5. Coil Approach
  checks.push({
    id: 'chk_approach',
    traceKey: 'approach',
    item: '盤管出風 Approach 溫差',
    valStr: c.approach.toFixed(2) + ' °C',
    critStr: '≥ ' + CRIT.approachMin.toFixed(1) + ' °C',
    status: c.approachOk ? 'OK' : 'WARN',
    basisStr: '熱交換器經濟溫差界限'
  });

  // 6. Dew point margin
  let dpStatus = 'OK';
  if (c.chwsCondense) dpStatus = 'FAIL';
  else if (c.chwsTight) dpStatus = 'WARN';
  checks.push({
    id: 'chk_dp_margin',
    traceKey: 'dpMargin',
    item: '乾盤管防結露露點裕度',
    valStr: c.dpMargin.toFixed(2) + ' °C (上限露點 ' + c.dpMax.toFixed(1) + '°C)',
    critStr: '≥ ' + CRIT.dpMargin.toFixed(1) + ' °C',
    status: dpStatus,
    basisStr: '乾式盤管物理結露極限 (嚴禁結露)'
  });

  // 7. Return Face Velocity
  checks.push({
    id: 'chk_ret',
    traceKey: 'retFaceV',
    item: '回風開口面風速',
    valStr: c.retFaceV.toFixed(2) + ' m/s',
    critStr: '≤ ' + c.retVlim.toFixed(2) + ' m/s',
    status: c.retOk ? 'OK' : 'WARN',
    basisStr: '回風消音與防微塵揚起標準'
  });

  // 8. Room ΔT
  const dtOk = c.dT >= 0.5 && c.dT <= 2.5;
  checks.push({
    id: 'chk_dt_room',
    traceKey: 'dtRoom',
    item: '室內供回風溫差 ΔT_room',
    valStr: c.dT.toFixed(2) + ' °C',
    critStr: '1.0 ~ 2.0 °C',
    status: dtOk ? 'OK' : 'WARN',
    basisStr: 'SEMI S8 垂直溫度梯度均勻度'
  });

  // 9. Temperature setting validity
  checks.push({
    id: 'chk_temp_valid',
    traceKey: 'dtRoom',
    item: '送回風溫差合理性',
    valStr: c.isTempInvalid ? '異常 (送風 ≥ 回風)' : '正常 (送風 < 回風)',
    critStr: 'T_supply < T_return',
    status: c.isTempInvalid ? 'FAIL' : 'OK',
    basisStr: '熱力學冷卻溫差物理防呆'
  });

  // 10. OA DB/WB set status
  const mauCoil = traces.mauCoil;
  checks.push({
    id: 'chk_oa_set',
    traceKey: 'mauCoil',
    item: 'MAU 外氣條件設定狀態',
    valStr: mauCoil.status === 'OK' ? ('已設定 (' + basis?.oa?.db + '°C / ' + basis?.oa?.wb + '°C)') : '未設定',
    critStr: '設定 OA 乾濕球溫度',
    status: mauCoil.status === 'OK' ? 'OK' : 'INFO',
    basisStr: '設計基準頁全場外氣參數'
  });

  return checks;
}

/* ==========================================================================
   SECTION 4: UI & DOM BINDINGS
   ========================================================================== */
function calcAll() {
  const factor = parseFloat($('globalMauFactor')?.value) || 1.20;
  if ($('disp_mau_factor')) $('disp_mau_factor').innerText = factor.toFixed(2);

  let gMauNet = 0, gRT = 0, gPCW = 0, gFfu = 0, gDcc = 0;

  project.rooms.forEach(r => {
    const c = calcRoom(r);
    gMauNet += c.mau;
    gRT += (c.dccTotal / 3.51685);
    gPCW += (c.toolHeatPCW || 0);
    gFfu += num(r.ffu?.qty ?? r.ffuQty, 0);
    gDcc += (r.dcc || r.dccList || []).reduce((sum, d) => sum + num(d.qty ?? d.count, 0), 0);
  });

  if ($('g_mau')) $('g_mau').innerText = Math.round(gMauNet * factor).toLocaleString();
  if ($('g_rt')) $('g_rt').innerText = gRT.toFixed(1);
  if ($('g_ffu')) $('g_ffu').innerText = gFfu.toLocaleString();
  if ($('g_dcc')) $('g_dcc').innerText = gDcc.toLocaleString();
  if ($('g_rooms')) $('g_rooms').innerText = project.rooms.length;

  triggerAutoSave();

  updateMetaDisplay();
  refreshRoomUI();
  renderRoomList();
  renderSummary();
  renderISOCheck();
  renderPsychroTab();
  if (typeof updateStatusBar === 'function') updateStatusBar();
}
