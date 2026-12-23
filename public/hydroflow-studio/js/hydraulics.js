(function (global) {
  'use strict';

  function db() { return global.HF_EQUIP; }

  function getMaxVelocity(dn) {
    if (dn <= 50) return 1.5;
    if (dn <= 150) return 2.5;
    return 3.0;
  }

  function getVelocityStatus(v, dn) {
    const max = getMaxVelocity(dn);
    if (v <= 0.001) return { level: 'low', color: '#94A3B8', label: '無流' };
    if (v < 0.5)    return { level: 'low', color: '#94A3B8', label: '偏低' };
    if (v < max * 0.78) return { level: 'normal', color: '#2563EB', label: '正常' };
    if (v <= max)   return { level: 'caution', color: '#D97706', label: '偏高' };
    return { level: 'overload', color: '#DC2626', label: '超標' };
  }

  function getPipeStroke(dn) {
    if (dn <= 32) return 3.2;
    if (dn <= 65) return 4.4;
    if (dn <= 125) return 5.8;
    if (dn <= 250) return 7.4;
    return 9.2;
  }

  function colebrook(Re, relRough) {
    if (Re <= 0) return 0;
    if (Re < 2300) return 64 / Math.max(Re, 1);
    // 過渡區 2300–4000：層流與紊流值線性內插，避免摩擦係數在 Re 2300 跳階
    if (Re < 4000) return 64 / 2300 + (colebrook(4000, relRough) - 64 / 2300) * (Re - 2300) / 1700;
    const rr = Math.max(relRough, 1e-7);
    let f = 0.25 / Math.pow(Math.log10(rr / 3.7 + 5.74 / Math.pow(Re, 0.9)), 2);
    for (let i = 0; i < 15; i++) {
      const inv = -2 * Math.log10(rr / 3.7 + 2.51 / (Re * Math.sqrt(Math.max(f, 1e-6))));
      if (!Number.isFinite(inv) || inv <= 0) break;
      f = 1 / (inv * inv);
    }
    return f;
  }

  function evalPipeForSize(flowLpm, sizeObj, epsMm, fluid, lengthM, fittingPct, valveK, loopFactor) {
    const qM3s = (flowLpm / 60) / 1000;
    const D = sizeObj.idMm / 1000;
    const A = Math.PI * D * D / 4;
    const v = qM3s > 0 ? qM3s / A : 0;
    const Re = fluid.rho * v * D / fluid.mu;
    const f = colebrook(Re, epsMm / sizeObj.idMm);
    const pv = 0.5 * fluid.rho * v * v;
    const dpPerM = D > 0 ? f * (1 / D) * pv : 0;
    const effLen = lengthM * (1 + (fittingPct || 0) / 100);
    const oneWayFrictionPa = dpPerM * effLen;
    const localValvePa = (valveK || 0) * pv;
    const oneWayDpPa = oneWayFrictionPa + localValvePa;
    return { v, Re, f, pv, dpPerM, oneWayFrictionPa, localValvePa, oneWayDpPa, volM3: A * lengthM * (loopFactor || 2) };
  }

  function selectAutoPipeSize(flowLpm, mat, fluid) {
    const { sizes, epsMm } = mat;
    if (flowLpm <= 0) return sizes[0];
    for (const s of sizes) {
      const res = evalPipeForSize(flowLpm, s, epsMm, fluid, 1, 0, 0, 2);
      if (res.v <= getMaxVelocity(s.dn) && res.dpPerM <= 400) return s;
    }
    return sizes[sizes.length - 1];
  }

  // 密閉式隔膜膨脹水箱 (ASHRAE Handbook—HVAC Systems and Equipment, Ch.13)：
  // Vt = Vs · [(v2/v1 − 1) − 3αΔt] / (1 − P1/P2)，壓力為絕對壓，α 取鋼管 11.7e-6 /K
  function expansionTank({ volM3, fluidKey, t1, t2, fillKpa, maxKpa }) {
    const D = db();
    const cold = fluidKey === 'water' ? Math.max(4, t1) : t1, hot = Math.max(cold, t2);
    const e = Math.max(0, D.fluidAt(fluidKey, cold).rho / D.fluidAt(fluidKey, hot).rho - 1 - 3 * 11.7e-6 * (hot - cold));
    const accept = 1 - (fillKpa + 101.325) / (maxKpa + 101.325);
    const ok = accept > 0;
    return { expandL: volM3 * 1000 * e, accept, ok, ratio: ok ? e / accept : null, tankL: ok ? volM3 * 1000 * e / accept : null, t1: cold, t2: hot, fillKpa, maxKpa };
  }

  // 儀表板與計算書共用：每個閉式一次側迴路各配一只膨脹水箱
  function expansionSummary(comp) {
    const L = comp.waterLoops.filter(x => x.kind === 'pri' && x.pipeM3 > 0);
    const x = L[0]?.exp;
    return {
      label: '閉式系統定壓膨脹水箱',
      val: L.map(l => l.exp.ok ? `${Math.ceil(l.exp.tankL).toLocaleString()} L` : '壓力設定錯誤').join(' + ') || '—',
      sub: x ? `水量 ${comp.sysWaterVolM3.toFixed(2)} m³（管網+水槽，不含設備內水量） · ${x.t1.toFixed(0)}→${x.t2.toFixed(0)}°C · ${x.fillKpa}→${x.maxKpa} kPa 錶壓 · ASHRAE Ch.13` : ''
    };
  }

  function roundChillerRt(rt) {
    if (rt <= 0) return 0;
    const step = rt < 300 ? 25 : 50;
    return Math.ceil(rt / step) * step;
  }

  // Port-level engineering validation
  function validateConnection(fromNode, fromPort, toNode, toPort, existingPipes) {
    if (!fromNode || !fromPort || !toNode || !toPort) {
      return { valid: false, reason: '無效的設備或端口' };
    }
    if (fromNode.id === toNode.id) {
      return { valid: false, reason: '不可自我連線' };
    }
    const dup = (existingPipes || []).some(p =>
      (p.fromId === fromNode.id && p.toId === toNode.id && p.fromPortId === fromPort.id && p.toPortId === toPort.id) ||
      (p.fromId === toNode.id && p.toId === fromNode.id && p.fromPortId === toPort.id && p.toPortId === fromPort.id)
    );
    if (dup) return { valid: false, reason: '此兩端口之間已存在連線' };

    // Direction validation
    const d1 = fromPort.flowDir, d2 = toPort.flowDir;
    const dirOk = (d1 === 'bi' || d2 === 'bi') || (d1 === 'out' && d2 === 'in') || (d1 === 'in' && d2 === 'out');
    if (!dirOk) {
      return { valid: false, reason: `流向衝突 (${fromPort.name} [${d1}] ↔ ${toPort.name} [${d2}])，請以「出 → 進」連接` };
    }

    // Fluid loop compatibility
    const a1 = fromPort.acceptLoops || [fromPort.loop];
    const a2 = toPort.acceptLoops || [toPort.loop];
    const common = a1.filter(l => a2.includes(l));
    if (!common.length) {
      return { valid: false, reason: `流體迴路不相容 (${fromPort.loop} ✕ ${toPort.loop})，跨系統須經板換/CDU 隔離` };
    }

    // Pick canonical loop color: prefer non-BYPASS common loop if both support primary system
    let loopType = common[0];
    if (fromPort.loop === toPort.loop) loopType = fromPort.loop;
    else if (common.includes('TCW') && (fromPort.loop === 'TCW' || toPort.loop === 'TCW')) loopType = 'TCW';
    else if (common.includes('PCW') && (fromPort.loop === 'PCW' || toPort.loop === 'PCW')) loopType = 'PCW';
    else if (common.includes('CW') && (fromPort.loop === 'CW' || toPort.loop === 'CW')) loopType = 'CW';
    else if (common.includes('BYPASS') && (fromPort.loop === 'BYPASS' || toPort.loop === 'BYPASS')) loopType = 'BYPASS';

    return { valid: true, loopType, reason: `合法連線 (${loopType})` };
  }

  function isSecondaryHxPort(nodeDef, portId) {
    if (!nodeDef || nodeDef.role !== 'hx') return false;
    return portId === 'sec_out' || portId === 'sec_in' || portId === 'tcs_out' || portId === 'tcr_in';
  }

  // Topological Multi-Source + PHE/CDU Isolated Hydraulic Network Solver
  // 先算一次供回水溫求系統平均水溫 (ΔT 與熱量之比不受物性影響)，再以該溫度的物性正式求解
  function solveNetwork(inputState) {
    return solveAt(inputState, solveAt(inputState, 10, true), false);
  }
  function solveAt(inputState, meanT, probe) {
    const D = db();
    const fluidKey = D.FLUIDS[inputState.fluidKey] ? inputState.fluidKey : 'water';
    const fluid = D.fluidAt(fluidKey, meanT);
    const loopFactor = inputState.loopFactor === 1 ? 1 : 2;
    const diversity = Number(inputState.diversity) || 1;
    const nodes = inputState.nodes || [];
    const pipes = inputState.pipes || [];

    const nodeMap = {};
    nodes.forEach(n => { nodeMap[n.id] = n; });

    // Build directed forward edges according to port flowDir (upstream -> downstream)
    const outEdges = {}; // nodeId -> [{ pipe, toId, fromPortId, toPortId, isSecEdge }]
    const inEdges = {};  // nodeId -> [{ pipe, fromId, fromPortId, toPortId }]
    nodes.forEach(n => { outEdges[n.id] = []; inEdges[n.id] = []; });

    const pipeDir = {};
    pipes.forEach(p => {
      const n1 = nodeMap[p.fromId], n2 = nodeMap[p.toId];
      if (!n1 || !n2) return;
      const d1 = D.EQUIP_DEFS[n1.type], d2 = D.EQUIP_DEFS[n2.type];
      if (!d1 || !d2) return;
      const ports1 = D.getPorts(n1), ports2 = D.getPorts(n2);
      const pt1 = ports1.find(x => x.id === p.fromPortId) || ports1[0];
      const pt2 = ports2.find(x => x.id === p.toPortId) || ports2[0];

      // Determine upstream -> downstream orientation
      let upId = n1.id, dnId = n2.id, upPort = pt1, dnPort = pt2, upDef = d1;
      const accessory = d1.role === 'accessory' || d2.role === 'accessory';
      if ((pt1.flowDir === 'in' && pt2.flowDir === 'out') ||
          (!accessory && ((pt1.flowDir === 'in' && pt2.flowDir === 'bi') || (pt1.flowDir === 'bi' && pt2.flowDir === 'out')))) {
        upId = n2.id; dnId = n1.id; upPort = pt2; dnPort = pt1; upDef = d2;
      } else if (pt1.flowDir === 'bi' && d2.role === 'accessory') {
        upId = n1.id; dnId = n2.id; upPort = pt1; dnPort = pt2; upDef = d1;
      } else if (pt2.flowDir === 'bi' && d1.role === 'accessory') {
        upId = n2.id; dnId = n1.id; upPort = pt2; dnPort = pt1; upDef = d2;
      }

      const isSecEdge = isSecondaryHxPort(upDef, upPort.id);
      pipeDir[p.id] = { upId, dnId, upPort, dnPort, isSecEdge };
      outEdges[upId].push({ pipe: p, toId: dnId, fromPortId: upPort.id, toPortId: dnPort.id, isSecEdge });
      inEdges[dnId].push({ pipe: p, fromId: upId, fromPortId: upPort.id, toPortId: dnPort.id, isSecEdge });
    });

    const roleOf = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.role;
    const isAcc = id => roleOf(id) === 'accessory';
    const isStandby = id => Boolean(nodeMap[id]?.isStandby);
    const isPump = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.cat === 'cat_pump';
    const pipeLoop = p => p.loopType || (pipeDir[p.id] ? pipeDir[p.id].upPort.loop : '');
    const isHxSecIn = portId => portId === 'sec_in' || portId === 'tcr_in';

    // ── 回水管判定：末端出水、CHWR 管、回熱源/板換二次側之管；上游全為回水的集管與泵浦，其出水管亦為回水 ──
    const retPipes = new Set();
    const loopIns = id => inEdges[id].filter(e => !isAcc(e.fromId) && pipeLoop(e.pipe) !== 'CW');
    const loopOuts = id => outEdges[id].filter(e => !isAcc(e.toId) && pipeLoop(e.pipe) !== 'CW');
    nodes.forEach(n => {
      const role = roleOf(n.id);
      loopOuts(n.id).forEach(e => {
        const dnRole = roleOf(e.toId);
        const isStart = role !== 'terminal' && role !== 'hx' && !loopIns(n.id).length; // 只畫在主機進水側、未接回水的泵仍屬供水鏈
        if (role === 'terminal' || (role === 'hx' && !e.isSecEdge && dnRole === 'source') ||
            (dnRole === 'hx' && isHxSecIn(e.toPortId)) ||
            (pipeLoop(e.pipe) === 'CHWR' && !isStart)) retPipes.add(e.pipe.id);
      });
    });
    const isMid = id => !['source', 'terminal', 'hx', 'accessory'].includes(roleOf(id));
    const isRetNode = id => isMid(id) && loopIns(id).length > 0 && loopIns(id).every(e => retPipes.has(e.pipe.id));
    for (let changed = true; changed;) {
      changed = false;
      nodes.forEach(n => {
        if (!isRetNode(n.id)) return;
        loopOuts(n.id).forEach(e => { if (!retPipes.has(e.pipe.id)) { retPipes.add(e.pipe.id); changed = true; } });
      });
    }
    // 回水管及冷卻水管不參與「下游需求」加總
    function isReturnEdge(upId, edge) {
      return pipeLoop(edge.pipe) === 'CW' || !roleOf(edge.toId) || retPipes.has(edge.pipe.id);
    }
    const supIns = id => loopIns(id).filter(e => !retPipes.has(e.pipe.id));
    const supOuts = id => loopOuts(id).filter(e => !retPipes.has(e.pipe.id));
    const retIns = id => loopIns(id).filter(e => retPipes.has(e.pipe.id));
    const retOuts = id => loopOuts(id).filter(e => retPipes.has(e.pipe.id));
    function walkFrom(startIds, nextIds) {
      const seen = new Set(startIds), q = [...startIds];
      while (q.length) nextIds(q.shift()).forEach(id => { if (!seen.has(id)) { seen.add(id); q.push(id); } });
      return seen;
    }

    // 根節點：熱源；未放熱源時只取最上層集管，避免階層集管重複加總
    let roots = nodes.filter(n => roleOf(n.id) === 'source');
    if (!roots.length) {
      const dist = nodes.filter(n => roleOf(n.id) === 'distribution' && !isRetNode(n.id));
      roots = dist.filter(n => ![...walkFrom([n.id], id => supIns(id).map(e => e.fromId))].some(id => id !== n.id && roleOf(id) === 'distribution'));
    }
    const rootIds = new Set(roots.map(r => r.id));
    const reachable = walkFrom([...rootIds], id => outEdges[id].map(e => e.toId));
    // 實際運轉中的供水路徑：由非備用熱源出發，不經備用機
    const active = walkFrom(roots.filter(r => !isStandby(r.id)).map(r => r.id),
      id => supOuts(id).map(e => e.toId).filter(v => !isStandby(v)));

    // ── 並聯分流權重：依上游運轉容量 (台數 × 額定 RT) 比例；未填額定者以已填者平均代入 ──
    const caps = roots.map(r => Number(r.capRt)).filter(v => v > 0);
    const capDefault = caps.length ? caps.reduce((a, b) => a + b, 0) / caps.length : 100;
    const capOf = id => D.dutyUnits(nodeMap[id]) * (Number(nodeMap[id].capRt) > 0 ? Number(nodeMap[id].capRt) : capDefault);
    const unitsOf = id => roleOf(id) === 'terminal' ? 1 : D.dutyUnits(nodeMap[id]);
    const sumUnits = ids => ids.reduce((s, id) => s + unitsOf(id), 0);
    const activeUnits = id => sumUnits(supOuts(id).map(e => e.toId).filter(v => active.has(v)));
    const weightMemo = {}, weighing = new Set();
    // 運轉節點 = 目前權重；備用節點 = 投入替換時的權重 (只用於選管徑)
    function branchWeight(id) {
      if (weightMemo[id] !== undefined) return weightMemo[id];
      if (rootIds.has(id)) return (weightMemo[id] = capOf(id));
      if (weighing.has(id)) return 0;
      weighing.add(id);
      const w = supIns(id).filter(e => !active.has(id) || active.has(e.fromId)).reduce((s, e) => s + edgeWeight(e.fromId, id), 0);
      weighing.delete(id);
      return (weightMemo[id] = w);
    }
    function edgeWeight(fromId, toId) {
      const u = unitsOf(toId);
      return branchWeight(fromId) * u / Math.max(activeUnits(fromId), u);
    }
    // 該供水管分攤下游需求的比例：run = 運轉流量，size = 選管徑用 (備用機投入時)
    function edgeShare(fromId, toId) {
      const parents = supIns(toId);
      const on = id => active.has(id) && active.has(toId);
      const W = parents.reduce((s, e) => s + (on(e.fromId) ? edgeWeight(e.fromId, toId) : 0), 0);
      if (W > 0) {
        const w = edgeWeight(fromId, toId) / W;
        return { run: on(fromId) ? w : 0, size: Math.min(1, w) };
      }
      const all = parents.reduce((s, e) => s + edgeWeight(e.fromId, toId), 0);
      if (all > 0) return { run: 0, size: edgeWeight(fromId, toId) / all };
      // 整段尚未接上熱源 (繪製中)：均分，僅供初估管徑，不計入系統負荷
      const n = Math.max(1, parents.filter(e => !isStandby(e.fromId)).length);
      return { run: isStandby(fromId) ? 0 : 1 / n, size: 1 / n };
    }
    // 選管徑流量：備用機投入時替換一台相近的運轉機，不與運轉流量疊加
    function swapSum(items) {
      const run = items.filter(i => i.on).map(i => i.v), sum = run.reduce((a, b) => a + b, 0);
      const sb = Math.max(0, ...items.filter(i => !i.on).map(i => i.v));
      if (!run.length || sb <= 0) return Math.max(sum, sb);
      const out = run.reduce((a, b) => Math.abs(b - sb) < Math.abs(a - sb) ? b : a);
      return Math.max(sum, sum - out + sb);
    }

    // Bottom-up DAG flow & load solver with PHE/CDU primary-secondary isolation & parallel source sharing
    const ownKw = {};
    const nodeTotalOutKw = {};
    const nodeTotalOutLpm = {};
    const hxSecKw = {};
    const hxSecLpm = {};
    const pipeFlowMap = {}; // pipeId -> { lpm, kw }
    const nodeSize = {}; // 管徑選用量 (備用機平時流量 0，但管徑須依投入時流量選)
    const visiting = new Set();
    let hasCycle = false;
    const cycleNodeIds = new Set();
    const lpmOf = (kw, dt) => (kw / (fluid.cp * dt * (fluid.rho / 1000))) * 60;

    function solveNodeDemand(nodeId) {
      if (nodeTotalOutKw[nodeId] !== undefined) return { kw: nodeTotalOutKw[nodeId], lpm: nodeTotalOutLpm[nodeId], ...nodeSize[nodeId] };
      if (visiting.has(nodeId)) {
        hasCycle = true; cycleNodeIds.add(nodeId);
        return { kw: 0, lpm: 0, sKw: 0, sLpm: 0 };
      }
      visiting.add(nodeId);

      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const dt = Math.max(0.5, Number(n.dt) || def.defaultDt || 5);

      // Terminal direct load
      let directKw = 0;
      let directLpm = 0;
      if (def.role === 'terminal') {
        directKw = (Number(n.kw) || 0) * (Number(n.qty) || 1);
        directLpm = lpmOf(directKw, dt);
      }
      ownKw[nodeId] = directKw;

      let priDownKw = 0, priDownLpm = 0;
      let secDownKw = 0, secDownLpm = 0;
      const sPri = [], sSec = [];

      for (const edge of outEdges[nodeId]) {
        if (isAcc(edge.toId) || isAcc(nodeId) || isReturnEdge(nodeId, edge)) {
          pipeFlowMap[edge.pipe.id] = { lpm: 0, kw: 0, isReturn: !isAcc(edge.toId) && !isAcc(nodeId) };
          continue;
        }
        const child = solveNodeDemand(edge.toId);
        const share = edgeShare(nodeId, edge.toId);
        const shareKw = share.run * child.kw, shareLpm = share.run * child.lpm;
        const item = { on: share.run > 0, kw: child.sKw * share.size, lpm: child.sLpm * share.size };

        pipeFlowMap[edge.pipe.id] = { lpm: shareLpm, kw: shareKw, sizeLpm: item.lpm };
        (edge.isSecEdge ? sSec : sPri).push(item);
        if (edge.isSecEdge) {
          secDownKw += shareKw;
          secDownLpm += shareLpm;
        } else {
          priDownKw += shareKw;
          priDownLpm += shareLpm;
        }
      }

      let outKw = directKw + priDownKw;
      let outLpm = directLpm + priDownLpm;
      const total = (list, f) => swapSum(list.map(i => ({ on: i.on, v: i[f] })));
      let sKw = directKw + total(sPri, 'kw'), sLpm = directLpm + total(sPri, 'lpm');

      // HX isolation (CDU / PHE): convert secondary kW into primary LPM using HX primary ΔT
      if (def.role === 'hx') {
        hxSecKw[nodeId] = secDownKw;
        hxSecLpm[nodeId] = secDownLpm;
        outKw += secDownKw;
        outLpm += lpmOf(secDownKw, dt);
        const secS = total(sSec, 'kw');
        sKw += secS;
        sLpm += lpmOf(secS, dt);
      }

      visiting.delete(nodeId);
      nodeTotalOutKw[nodeId] = outKw;
      nodeTotalOutLpm[nodeId] = outLpm;
      nodeSize[nodeId] = { sKw: Math.max(outKw, sKw), sLpm: Math.max(outLpm, sLpm) };
      return { kw: outKw, lpm: outLpm, ...nodeSize[nodeId] };
    }

    nodes.forEach(n => solveNodeDemand(n.id));

    // ── 同時使用率：承載該熱源「全部末端」的熱源/主幹/主泵/水槽乘 diversity；
    //    分區支管與末端各自可能滿載，維持 100% ──
    const grossKw = { ...nodeTotalOutKw }, grossLpm = { ...nodeTotalOutLpm };
    const servedMemo = {};
    const served = id => servedMemo[id] || (servedMemo[id] = new Set([...walkFrom([id], v => supOuts(v).map(e => e.toId))].filter(v => roleOf(v) === 'terminal')));
    const rootDown = roots.map(r => ({ id: r.id, down: walkFrom([r.id], v => supOuts(v).map(e => e.toId)) }));
    const divOf = {};
    nodes.forEach(n => {
      const id = n.id;
      if (roleOf(id) === 'terminal') { divOf[id] = 1; return; }
      if (rootIds.has(id)) { divOf[id] = diversity; return; }
      const feeders = rootDown.filter(r => r.down.has(id));
      const whole = feeders.length
        ? feeders.every(r => served(r.id).size === served(id).size)
        : [...walkFrom([id], v => supOuts(v).map(e => e.toId))].some(v => rootIds.has(v)); // 主機進水側的泵
      divOf[id] = whole && served(id).size ? diversity : 1;
    });
    nodes.forEach(({ id }) => {
      const f = divOf[id];
      nodeTotalOutKw[id] *= f; nodeTotalOutLpm[id] *= f;
      nodeSize[id].sKw *= f; nodeSize[id].sLpm *= f;
      if (hxSecKw[id] !== undefined) { hxSecKw[id] *= f; hxSecLpm[id] *= f; }
      outEdges[id].forEach(e => {
        const pf = pipeFlowMap[e.pipe.id], fe = divOf[e.toId];
        if (!pf || pf.isReturn || isAcc(e.toId)) return;
        pf.lpm *= fe; pf.kw *= fe; pf.sizeLpm = (pf.sizeLpm || 0) * fe; pf.div = fe;
      });
    });

    // ── 回水管網：流量由末端/板換沿回水管匯集，遇並聯泵/主機依其供水量與台數分流 ──
    const retWeightMemo = {};
    function retWeight(id, seen) {
      if (isStandby(id)) return 0;
      if (retWeightMemo[id] !== undefined) return retWeightMemo[id];
      if (roleOf(id) === 'source') return (retWeightMemo[id] = nodeTotalOutLpm[id]);
      if (seen.has(id)) return 0;
      const ns = new Set(seen); ns.add(id);
      const outs = isMid(id) ? retOuts(id) : [];
      if (!outs.length) return (retWeightMemo[id] = unitsOf(id));
      const w = outs.reduce((s, e) => {
        const sib = sumUnits(retIns(e.toId).map(x => x.fromId).filter(v => !isStandby(v)));
        return s + retWeight(e.toId, ns) * unitsOf(id) / Math.max(1, sib);
      }, 0);
      return (retWeightMemo[id] = w);
    }
    const retMemoFlow = {};
    function retFlow(id, seen) { // 該節點送入回水管網的未折減流量與其涵蓋的末端
      if (retMemoFlow[id]) return retMemoFlow[id];
      const role = roleOf(id);
      if (role === 'terminal' || role === 'hx') return (retMemoFlow[id] = { lpm: grossLpm[id], kw: grossKw[id], set: served(id) });
      const r = { lpm: 0, kw: 0, set: new Set() };
      if (role === 'source' || seen.has(id)) return r;
      const ns = new Set(seen); ns.add(id);
      retIns(id).forEach(e => {
        const up = retFlow(e.fromId, ns), k = retShare(e.fromId, id).run;
        r.lpm += up.lpm * k; r.kw += up.kw * k;
        up.set.forEach(t => r.set.add(t));
      });
      return (retMemoFlow[id] = r);
    }
    function retShare(fromId, toId) {
      const outs = retOuts(fromId).map(e => e.toId);
      const W = outs.reduce((s, v) => s + retWeight(v, new Set()), 0);
      const duty = outs.filter(v => !isStandby(v));
      if (isStandby(toId)) return { run: 0, size: Math.min(1, unitsOf(toId) / Math.max(1, sumUnits(duty))) };
      const run = W > 0 ? retWeight(toId, new Set()) / W : 1 / Math.max(1, duty.length);
      return { run, size: run };
    }
    nodes.forEach(({ id }) => {
      const outs = retOuts(id);
      if (!outs.length && !isRetNode(id)) return;
      const r = retFlow(id, new Set());
      const f = isMid(id)
        ? (roots.some(q => served(q.id).size === r.set.size && [...r.set].every(t => served(q.id).has(t))) ? diversity : 1)
        : divOf[id];
      if (isRetNode(id)) { nodeTotalOutLpm[id] = r.lpm * f; nodeTotalOutKw[id] = r.kw * f; divOf[id] = f; }
      outs.forEach(e => {
        const k = retShare(id, e.toId);
        pipeFlowMap[e.pipe.id] = { lpm: r.lpm * f * k.run, kw: r.kw * f * k.run, sizeLpm: r.lpm * f * k.size, isReturn: true, div: f };
      });
    });

    // ── 冷卻水 CW：由主機冷凝器排熱推算流量，沿 CW 管網傳遞至水塔 / 冷卻水泵 ──
    const twr = nodes.find(n => n.type === 'COOLING_TOWER');
    const cwSupT = Number(twr?.cwSupT ?? D.EQUIP_DEFS.COOLING_TOWER.cwSupT);
    const water = D.fluidAt('water', cwSupT + 2.5);
    const cwLpmByNode = {}, cwKwByNode = {}, condKwByNode = {};
    const cwUp = {}, cwDn = {}, cwSizing = {}, cwSrc = {};
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type];
      if (!def || def.role !== 'source' || !def.waterCooled) return;
      const qEvap = nodeTotalOutKw[n.id] || 0;
      const qSize = Math.max(qEvap, nodeSize[n.id]?.sKw || 0);
      if (qSize <= 0) return;
      const cop = Math.max(1, Number(n.cop) || def.cop || 5.5);
      const qCond = qEvap * (1 + 1 / cop);
      const cwDt = Math.max(1, Number(n.cwDt) || 5);
      const lpm = qCond / (water.cp * cwDt * (water.rho / 1000)) * 60;
      condKwByNode[n.id] = qCond;
      cwLpmByNode[n.id] = lpm;
      // 沿供水側 (往水塔) 與回水側 (往水塔) 各走一次；並聯泵/水塔均分，不重複計
      const hasSupply = inEdges[n.id].some(e => pipeLoop(e.pipe) === 'CW');
      const walk = (id, up, f, sf, seen) => {
        const edges = (up ? inEdges : outEdges)[id].filter(e => pipeLoop(e.pipe) === 'CW');
        const nb = e => up ? e.fromId : e.toId;
        const act = Math.max(1, sumUnits(edges.map(nb).filter(v => !isStandby(v))));
        edges.forEach(e => {
          const v = nb(e);
          const part = Math.min(1, unitsOf(v) / act);
          const fv = isStandby(v) ? 0 : f * part, sv = sf * part;
          const prev = pipeFlowMap[e.pipe.id] || { lpm: 0, kw: 0 };
          (cwSizing[e.pipe.id] = cwSizing[e.pipe.id] || []).push({ on: qEvap > 0, v: sizeLpm * sv });
          pipeFlowMap[e.pipe.id] = { lpm: prev.lpm + lpm * fv, kw: prev.kw + qCond * fv, cwReturn: !up && hasSupply };
          const vDef = D.EQUIP_DEFS[nodeMap[v]?.type];
          if (!vDef || seen.has(v) || vDef.role === 'source') return; // 不穿越其他主機
          const acc = up ? cwUp : cwDn;
          if (!acc[v]) acc[v] = { lpm: 0, kw: 0 };
          acc[v].lpm += lpm * fv; acc[v].kw += qCond * fv;
          (cwSrc[v] = cwSrc[v] || new Set()).add(n.id);
          if (nodeMap[v].type === 'COOLING_TOWER') return;
          walk(v, up, fv, sv, new Set([...seen, v]));
        });
      };
      const sizeLpm = qSize * (1 + 1 / cop) / (water.cp * cwDt * (water.rho / 1000)) * 60;
      walk(n.id, true, 1, 1, new Set([n.id]));
      walk(n.id, false, 1, 1, new Set([n.id]));
    });
    // 共用總管：備用主機替換一台運轉主機，不把備用流量疊加上去
    Object.entries(cwSizing).forEach(([pid, items]) => { pipeFlowMap[pid].sizeLpm = swapSum(items); });
    new Set([...Object.keys(cwUp), ...Object.keys(cwDn)]).forEach(id => {
      cwLpmByNode[id] = Math.max(cwUp[id]?.lpm || 0, cwDn[id]?.lpm || 0);
      cwKwByNode[id] = Math.max(cwUp[id]?.kw || 0, cwDn[id]?.kw || 0);
    });
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type];
      if (cwLpmByNode[n.id] && def && def.role !== 'source' && !(nodeTotalOutLpm[n.id] > 0)) {
        nodeTotalOutLpm[n.id] = cwLpmByNode[n.id];
      }
    });

    // ── 供 / 回水溫度：供水溫由熱源往下游傳遞 (板換二次側 + 趨近溫差)，回水溫依流量加權混合 ──
    const supMemo = {}, retMemo = {};
    function supT(nodeId, seen) {
      if (supMemo[nodeId] !== undefined) return supMemo[nodeId];
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || {};
      if (def.role === 'source') {
        const t = Number.isFinite(Number(n.supT)) && n.supT !== '' && n.supT != null ? Number(n.supT) : (def.supT ?? 7);
        supMemo[nodeId] = t; return t;
      }
      if (seen.has(nodeId)) return null;
      const ns = new Set(seen); ns.add(nodeId);
      let wSum = 0, tSum = 0, fallback = null;
      (inEdges[nodeId] || []).forEach(e => {
        if (isAcc(e.fromId) || isFeedReturn(e, nodeId)) return;
        const P = nodeMap[e.fromId];
        const pDef = D.EQUIP_DEFS[P.type] || {};
        let t = supT(P.id, ns);
        if (t == null) return;
        if (pDef.role === 'hx' && e.isSecEdge) t += Math.max(0, Number(P.approach ?? pDef.approach ?? 1.5));
        const w = pipeFlowMap[e.pipe.id]?.lpm || 0;
        fallback = t; wSum += w; tSum += t * w;
      });
      const t = wSum > 0 ? tSum / wSum : fallback;
      supMemo[nodeId] = t; return t;
    }
    function retT(nodeId, seen) {
      if (retMemo[nodeId] !== undefined) return retMemo[nodeId];
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || {};
      const s = supT(nodeId, new Set());
      if (s == null) return null;
      if (def.role === 'terminal' || def.role === 'hx') {
        if (!(nodeTotalOutKw[nodeId] > 0)) return (retMemo[nodeId] = null); // 零負荷沒有溫升
        const dt = Math.max(0.5, Number(n.dt) || def.defaultDt || 5);
        retMemo[nodeId] = s + dt; return s + dt;
      }
      if (seen.has(nodeId)) return null;
      const ns = new Set(seen); ns.add(nodeId);
      let wSum = 0, tSum = 0;
      (outEdges[nodeId] || []).forEach(e => {
        if (e.isSecEdge || isAcc(e.toId) || isReturnEdge(nodeId, e)) return;
        const t = retT(e.toId, ns);
        const w = pipeFlowMap[e.pipe.id]?.lpm || 0;
        if (t == null || w <= 0) return;
        wSum += w; tSum += t * w;
      });
      const t = wSum > 0 ? tSum / wSum : null;
      retMemo[nodeId] = t; return t;
    }
    const temps = {};
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type] || {};
      const s = supT(n.id, new Set());
      const r = retT(n.id, new Set());
      const t = { sup: s, ret: r };
      if (def.role === 'hx') {
        const kids = (outEdges[n.id] || []).filter(e => e.isSecEdge);
        if (kids.length && s != null) {
          t.secSup = s + Math.max(0, Number(n.approach ?? def.approach ?? 1.5));
          let wS = 0, tS = 0;
          kids.forEach(e => { const rt = retT(e.toId, new Set()); const w = pipeFlowMap[e.pipe.id]?.lpm || 0; if (rt != null && w > 0) { wS += w; tS += rt * w; } });
          t.secRet = wS > 0 ? tS / wS : null;
        }
      }
      temps[n.id] = t;
    });

    if (probe) {
      let w = 0, t = 0;
      roots.forEach(({ id }) => {
        const q = nodeTotalOutLpm[id] || 0, { sup, ret } = temps[id];
        if (q > 0 && sup != null && ret != null) { w += q; t += q * (sup + ret) / 2; }
      });
      return w > 0 ? t / w : 10;
    }

    // ── 板換溫度檢核 (逆流)：二次側回水必須高於一次側出水，否則違反第二定律 ──
    const hxInfo = {};
    nodes.filter(n => roleOf(n.id) === 'hx').forEach(n => {
      const t = temps[n.id];
      if (t.ret == null || t.secRet == null || !(hxSecKw[n.id] > 0)) return;
      const warmEnd = t.secRet - t.ret, coldEnd = t.secSup - t.sup;
      const cross = warmEnd <= 0.05 || coldEnd <= 0.05;
      const lmtd = cross ? null : (Math.abs(warmEnd - coldEnd) < 0.01 ? warmEnd : (warmEnd - coldEnd) / Math.log(warmEnd / coldEnd));
      hxInfo[n.id] = { warmEnd, coldEnd, cross, lmtd };
    });

    // Evaluate Pipe Hydraulics
    const pipeResults = {};

    pipes.forEach(p => {
      const dir = pipeDir[p.id];
      if (!dir) return;
      const pf = pipeFlowMap[p.id] || { lpm: 0, kw: 0 };
      const mat = D.MATERIALS[p.material] || D.MATERIALS.steel;
      const pFluid = pipeLoop(p) === 'CW' ? water : fluid;
      const autoSize = selectAutoPipeSize(Math.max(pf.lpm, pf.sizeLpm || 0), mat, pFluid);
      const manual = p.manualDn ? mat.sizes.find(s => s.dn === Number(p.manualDn)) : null; // 該管材沒有此口徑時改用自動
      const chosen = manual || autoSize;

      const lenM = Math.max(0, Number(p.lengthM) || 0);
      const fitPct = Math.max(0, Number(p.fittingPct ?? 25));
      const metrics = evalPipeForSize(pf.lpm, chosen, mat.epsMm, pFluid, lenM, fitPct, 0, loopFactor);
      const vs = getVelocityStatus(metrics.v, chosen.dn);
      const maxV = getMaxVelocity(chosen.dn);
      // 供回 ×2 模式下，另外畫出的回水管屬示意，不重複計入管長與水量
      const isReturn = Boolean(pf.isReturn || pf.cwReturn);
      const qtyFactor = isReturn ? (loopFactor === 2 ? 0 : 1) : loopFactor;
      const oneWayDpKpa = metrics.oneWayDpPa / 1000;
      metrics.volM3 *= qtyFactor / loopFactor;

      const loopColor = D.LOOP_SYSTEMS[p.loopType || dir.upPort.loop]?.color || vs.color;

      pipeResults[p.id] = {
        ...p,
        upId: dir.upId,
        dnId: dir.dnId,
        upPort: dir.upPort,
        dnPort: dir.dnPort,
        isSecEdge: dir.isSecEdge,
        isReturn, qtyFactor,
        loopType: p.loopType || dir.upPort.loop,
        loopColor,
        flowLpm: pf.lpm,
        loadKw: pf.kw,
        dn: chosen.dn,
        idMm: chosen.idMm,
        isManualDn: Boolean(manual), autoDn: autoSize.dn,
        v: metrics.v,
        maxV,
        Re: metrics.Re,
        f: metrics.f,
        dpPerM: metrics.dpPerM,
        oneWayDpKpa,
        loopDpKpa: oneWayDpKpa * (isReturn ? 1 : loopFactor),
        pathDpKpa: oneWayDpKpa * qtyFactor, // 計入迴路揚程的壓降 (供回×2 時畫出的回水管已含在供水管內)
        divFactor: pf.div ?? 1,
        volM3: metrics.volM3,
        vs,
        warning: metrics.v > maxV,
        dpHigh: metrics.dpPerM > 400
      };
    });

    // ── 設備損失 = 本體內阻 + 內建閥件 (進水側用進管流速、出水側用出管流速) ──
    const TRIM = global.HF_TRIM;
    function isFeedReturn(inEdge, toId) { return isReturnEdge(inEdge.fromId, { pipe: inEdge.pipe, toId, toPortId: inEdge.toPortId }); }
    const isCwOnly = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.role !== 'source' &&
      [...inEdges[id], ...outEdges[id]].some(e => pipeLoop(e.pipe) === 'CW');
    function firstInPr(nodeId) {
      const e = isCwOnly(nodeId) ? inEdges[nodeId].find(x => pipeLoop(x.pipe) === 'CW')
        : (isRetNode(nodeId) ? retIns(nodeId) : supIns(nodeId))[0];
      return e ? pipeResults[e.pipe.id] : null;
    }
    function firstOutPr(nodeId) {
      const e = isCwOnly(nodeId) ? outEdges[nodeId].find(x => pipeLoop(x.pipe) === 'CW')
        : (isRetNode(nodeId) ? retOuts(nodeId) : supOuts(nodeId).filter(x => !x.isSecEdge))[0];
      return e ? pipeResults[e.pipe.id] : null;
    }
    // 並聯多台：閥件裝在每台設備的支管上，以單台流量之管徑/流速計
    function sideOf(n, pr) {
      if (!pr) return { v: 0, dn: null };
      const units = D.dutyUnits(n);
      if (units <= 1) return { v: pr.v, dn: pr.dn };
      const mat = D.MATERIALS[pr.material] || D.MATERIALS.steel;
      const fl = pr.loopType === 'CW' ? water : fluid;
      const s = selectAutoPipeSize(pr.flowLpm / units, mat, fl);
      return { v: evalPipeForSize(pr.flowLpm / units, s, mat.epsMm, fl, 0, 0, 0, 1).v, dn: s.dn };
    }
    // 主機冷凝器側、板換二次側：與主側裝同一組閥件
    function auxTrimKpa(n, inPr, outPr) {
      const a = inPr || outPr, b = outPr || inPr;
      if (!a || !(Math.max(a.flowLpm, b.flowLpm) > 0)) return 0;
      return TRIM.trimLoss(n, D.EQUIP_DEFS[n.type], sideOf(n, a), sideOf(n, b), a.loopType === 'CW' ? water.rho : fluid.rho).kpa;
    }
    const prOf = e => e ? pipeResults[e.pipe.id] : null;
    function nodeLoss(nodeId, inPr, outPr) {
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const equip = Math.max(0, Number(n.equipDpKpa ?? def.defaultEquipDp) || 0);
      const a = inPr || outPr, b = outPr || inPr;
      const rho = (inPr || outPr) && (inPr || outPr).loopType === 'CW' ? water.rho : fluid.rho;
      const trim = TRIM.trimLoss(n, def, sideOf(n, a), sideOf(n, b), rho);
      // 無流量 (備用機、未接管) 即無壓損
      if (!(nodeTotalOutLpm[nodeId] > 0 || cwLpmByNode[nodeId] > 0)) {
        const zero = s => ({ ...s, fixedKpa: 0, kpa: 0, rows: s.rows.map(r => ({ ...r, kpa: 0 })) });
        return { equip: 0, trim: { in: zero(trim.in), out: zero(trim.out), kpa: 0 }, trimKpa: 0, total: 0 };
      }
      return { equip, trim, trimKpa: trim.kpa, total: equip + trim.kpa };
    }
    const nodeLossInfo = {};
    nodes.forEach(n => { nodeLossInfo[n.id] = nodeLoss(n.id, firstInPr(n.id), firstOutPr(n.id)); });

    const pathDp = pr => pr ? pr.pathDpKpa : 0;
    function hxSecDp(hx) {
      const def = D.EQUIP_DEFS[hx.type];
      return hxSecLpm[hx.id] > 0 ? Math.max(0, Number(hx.secDpKpa ?? def.secDp ?? 25) || 0) + hxSecTrim(hx) : 0;
    }
    const hxSecTrim = hx => auxTrimKpa(hx, prOf(inEdges[hx.id].find(e => isHxSecIn(e.toPortId))), prOf(outEdges[hx.id].find(e => e.isSecEdge)));
    const isCwEdge = e => pipeLoop(e.pipe) === 'CW';
    const condTrim = id => auxTrimKpa(nodeMap[id], prOf(inEdges[id].find(isCwEdge)), prOf(outEdges[id].find(isCwEdge)));
    const auxInfo = {}; // 冷凝器 / 板換二次側的本體與閥件損失
    nodes.forEach(n => {
      if (roleOf(n.id) === 'hx' && hxSecLpm[n.id] > 0) { const trim = hxSecTrim(n), total = hxSecDp(n); auxInfo[n.id] = { equip: total - trim, trim, total }; }
      else if (roleOf(n.id) === 'source' && cwLpmByNode[n.id] > 0) {
        const equip = Math.max(0, Number(n.condDpKpa ?? 60) || 0), trim = condTrim(n.id);
        auxInfo[n.id] = { equip, trim, total: equip + trim };
      }
    });

    // 有效解耦點：上、下游都有運轉泵浦時，水槽/分離器才把一、二次側揚程分開；否則只是串在管路上的設備
    const decMemo = {};
    function isActiveDecoupler(id) {
      if (!D.DECOUPLERS.has(nodeMap[id]?.type)) return false;
      if (decMemo[id] === undefined) {
        const duty = set => [...set].some(v => v !== id && isPump(v) && !isStandby(v));
        const stop = v => v !== id && (roleOf(v) === 'terminal' || roleOf(v) === 'hx');
        decMemo[id] = duty(walkFrom([id], v => stop(v) ? [] : loopIns(v).map(e => e.fromId))) &&
          duty(walkFrom([id], v => stop(v) ? [] : supOuts(v).map(e => e.toId)));
      }
      return decMemo[id];
    }

    // 末端出水後沿「實際畫出」的回水管回到熱源/板換的損失；stopAtPump 時止於下一台泵的吸入口
    function returnTail(nodeId, stopAtPump, seen = new Set()) {
      let best = { tot: 0, pipe: 0, equip: 0, trim: 0, pipes: [], nodes: [] };
      if (seen.has(nodeId)) return best;
      const ns = new Set(seen); ns.add(nodeId);
      retOuts(nodeId).forEach(e => {
        const dp = pathDp(pipeResults[e.pipe.id]);
        let L = { total: 0, trimKpa: 0 }, t = { tot: 0, pipe: 0, equip: 0, trim: 0, pipes: [], nodes: [] };
        if (isRetNode(e.toId) && !(stopAtPump && isPump(e.toId))) {
          L = nodeLossInfo[e.toId]; t = returnTail(e.toId, stopAtPump, ns);
        }
        const tot = dp + L.total + t.tot;
        if (tot > best.tot) {
          best = {
            tot, pipe: dp + t.pipe, equip: L.total + t.equip, trim: L.trimKpa + t.trim,
            pipes: [e.pipe.id, ...t.pipes], nodes: [e.toId, ...t.nodes]
          };
        }
      });
      return best;
    }

    // Critical Path (Index Circuit)：一次側由運轉熱源出發，止於有效解耦點、板換/CDU 一次側與末端
    const criticalNodeIds = new Set();
    const criticalPipeIds = new Set();
    const emptyPath = () => ({ totalKpa: 0, pipeDpKpa: 0, equipDpKpa: 0, trimDpKpa: 0, chain: [] });
    let secBestPath = { totalKpa: 0, chain: [] };

    function findCritical(startIds, isDecoupledSide) {
      let best = emptyPath();
      function dfs(nodeId, inPr, accPipeKpa, accEquipKpa, accTrimKpa, chain, seen) {
        if (seen.has(nodeId)) return;
        const nextSeen = new Set(seen); nextSeen.add(nodeId);
        const n = nodeMap[nodeId];
        const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
        const isStart = !chain.length;
        const atDecoupler = isActiveDecoupler(nodeId) && !isStart;
        const chList = def.role === 'hx' || atDecoupler ? [] : supOuts(nodeId).filter(e => !e.isSecEdge);

        if (!chList.length) {
          const L = nodeLoss(nodeId, inPr, null);
          const tail = atDecoupler ? { tot: 0, pipe: 0, equip: 0, trim: 0, pipes: [], nodes: [] } : returnTail(nodeId, false);
          const tot = accPipeKpa + accEquipKpa + L.total + tail.tot;
          if (tot >= best.totalKpa) {
            best = {
              totalKpa: tot, pipeDpKpa: accPipeKpa + tail.pipe,
              equipDpKpa: accEquipKpa + L.total + tail.equip, trimDpKpa: accTrimKpa + L.trimKpa + tail.trim,
              chain: [...chain, { nodeId, tag: n.tag || def.abbr, equipDpKpa: L.total, trimKpa: L.trimKpa, pipeId: null }],
              returnPipeIds: tail.pipes, returnNodeIds: tail.nodes
            };
          }
          return;
        }
        for (const ch of chList) {
          const pr = pipeResults[ch.pipe.id];
          // 解耦點本體損失歸一次側泵
          const L = isStart && isDecoupledSide ? { total: 0, trimKpa: 0 } : nodeLoss(nodeId, inPr, pr);
          const step = { nodeId, tag: n.tag || def.abbr, equipDpKpa: L.total, trimKpa: L.trimKpa, pipeId: ch.pipe.id };
          dfs(ch.toId, pr, accPipeKpa + pathDp(pr), accEquipKpa + L.total, accTrimKpa + L.trimKpa, [...chain, step], nextSeen);
        }
      }
      startIds.forEach(id => dfs(id, firstInPr(id), 0, 0, 0, [], new Set()));
      best.chain.forEach(st => {
        criticalNodeIds.add(st.nodeId);
        if (st.pipeId) criticalPipeIds.add(st.pipeId);
      });
      (best.returnPipeIds || []).forEach(id => criticalPipeIds.add(id));
      (best.returnNodeIds || []).forEach(id => criticalNodeIds.add(id));
      return best;
    }
    const bestPath = findCritical(roots.filter(r => !isStandby(r.id)).map(r => r.id), false);
    // 解耦點之後由二次泵負擔的最不利迴路，與一次側分開列
    const decBestPath = findCritical(nodes.filter(n => isActiveDecoupler(n.id)).map(n => n.id), true);

    // Secondary loops critical head summary (for CDU / PHE)
    nodes.filter(n => roleOf(n.id) === 'hx').forEach(hx => {
      function dfsSec(nodeId, inPr, acc, chain, seen) {
        if (seen.has(nodeId)) return;
        const ns = new Set(seen); ns.add(nodeId);
        const nd = nodeMap[nodeId];
        const chs = supOuts(nodeId).filter(e => nodeId !== hx.id || e.isSecEdge);
        if (!chs.length) {
          const own = nodeId === hx.id ? hxSecDp(hx) : nodeLoss(nodeId, inPr, null).total + returnTail(nodeId, false).tot;
          const tot = acc + own;
          if (tot > secBestPath.totalKpa) secBestPath = { totalKpa: tot, chain: [...chain, nd.tag] };
          return;
        }
        chs.forEach(c => {
          const pr = pipeResults[c.pipe.id];
          const own = nodeId === hx.id ? hxSecDp(hx) : nodeLoss(nodeId, inPr, pr).total;
          dfsSec(c.toId, pr, acc + own + pathDp(pr), [...chain, nd.tag], ns);
        });
      }
      dfsSec(hx.id, null, 0, [], new Set());
    });

    // ── 泵浦：每段損失只由一台泵負擔。下游算到下一台泵吸入口/有效解耦點/末端 (含實繪回水)，
    //    上游追溯至熱源/有效解耦點/板換二次側；途中已有泵者由該泵負擔 ──
    const downMemo = {};
    function down(nodeId, inPr, seen) {
      const key = `${nodeId}|${inPr ? inPr.id : ''}`;
      if (downMemo[key] !== undefined) return downMemo[key];
      if (seen.has(nodeId)) return 0;
      const ns = new Set(seen); ns.add(nodeId);
      let best;
      if (isActiveDecoupler(nodeId)) best = nodeLoss(nodeId, inPr, null).total;
      else {
        const chs = roleOf(nodeId) === 'hx' ? [] : supOuts(nodeId).filter(e => !e.isSecEdge);
        if (!chs.length) best = nodeLoss(nodeId, inPr, null).total + returnTail(nodeId, true).tot;
        else {
          best = 0;
          chs.forEach(e => {
            const pr = pipeResults[e.pipe.id];
            const tail = isPump(e.toId) ? 0 : down(e.toId, pr, ns);
            best = Math.max(best, nodeLoss(nodeId, inPr, pr).total + pathDp(pr) + tail);
          });
        }
      }
      downMemo[key] = best;
      return best;
    }
    // 熱源進水側 / 板換二次回水側已有運轉泵：該段由那台泵負擔
    function fedByPump(id) {
      const ins = v => loopIns(v).filter(e => v !== id || roleOf(id) !== 'hx' || isHxSecIn(e.toPortId));
      return [...walkFrom([id], v => v === id || isMid(v) ? ins(v).map(e => e.fromId) : [])].some(v => isPump(v) && !isStandby(v));
    }
    function upVia(edge, seen) { // null = 此段已由上游泵負擔
      const pr = pipeResults[edge.pipe.id];
      const pipeKpa = pathDp(pr);
      const P = nodeMap[edge.fromId];
      if (seen.has(P.id)) return pipeKpa;
      if (isPump(P.id)) return null;
      if (roleOf(P.id) === 'hx' && edge.isSecEdge) return fedByPump(P.id) ? null : pipeKpa + hxSecDp(P);
      if (isActiveDecoupler(P.id)) return pipeKpa;
      const own = nodeLoss(P.id, firstInPr(P.id), pr).total;
      if (roleOf(P.id) === 'source') return fedByPump(P.id) ? null : pipeKpa + own;
      const ns = new Set(seen); ns.add(P.id);
      const ups = supIns(P.id).map(e => upVia(e, ns));
      if (ups.length && ups.every(u => u === null)) return null;
      return pipeKpa + own + Math.max(0, ...ups.filter(u => u !== null));
    }
    // 回水側的泵：整個迴路 (熱源 → 末端 → 吸入口) 加上本身到熱源的管段
    function returnPumpPath(id) {
      const seen = new Set();
      let loop = 0;
      const visit = v => retOuts(v).forEach(e => {
        const t = e.toId;
        if (seen.has(t) || isPump(t)) return;
        seen.add(t);
        if (roleOf(t) === 'source') { if (!isStandby(t)) loop = Math.max(loop, down(t, null, new Set())); }
        else if (roleOf(t) === 'hx') {
          supOuts(t).filter(x => x.isSecEdge).forEach(x => {
            const pr = pipeResults[x.pipe.id];
            loop = Math.max(loop, hxSecDp(nodeMap[t]) + pathDp(pr) + (isPump(x.toId) ? 0 : down(x.toId, pr, new Set())));
          });
        } else visit(t);
      });
      visit(id);
      return loop + nodeLossInfo[id].total + returnTail(id, true).tot;
    }
    // 冷卻水側摩擦損失：水塔噴頭 (只計一次) + 管路 + 閥件 + 冷凝器；穿過主機後續算到水塔。靜揚程另計、不乘餘裕
    function cwSide(nodeId, up, seen, tower) {
      let best = 0;
      (up ? inEdges : outEdges)[nodeId].filter(e => pipeLoop(e.pipe) === 'CW').forEach(e => {
        const v = up ? e.fromId : e.toId;
        if (seen.has(v)) return;
        const ns = new Set([...seen, v]);
        const nv = nodeMap[v];
        let own = 0;
        if (roleOf(v) === 'source') {
          own = (auxInfo[v]?.total || 0) + cwSide(v, up, ns, tower);
        } else if (nv.type === 'COOLING_TOWER') {
          tower.staticKpa = Math.max(tower.staticKpa || 0, Math.max(0, Number(nv.staticLiftM ?? D.EQUIP_DEFS.COOLING_TOWER.staticLiftM) || 0) * water.rho * 9.80665 / 1000);
          if (up) tower.counted = true;
          if (up || !tower.counted) own = nodeLossInfo[v].total;
        } else if (!isPump(v)) own = nodeLossInfo[v].total + cwSide(v, up, ns, tower);
        best = Math.max(best, pathDp(pipeResults[e.pipe.id]) + own);
      });
      return best;
    }
    const pumpDuty = {};
    nodes.filter(n => isPump(n.id)).forEach(n => {
      const def = D.EQUIP_DEFS[n.type];
      const ins = supIns(n.id);
      let pathKpa = 0, staticKpa = 0;
      const cwMode = isCwOnly(n.id);
      if (cwMode) {
        const seen = new Set([n.id]), tower = { counted: false };
        pathKpa = cwSide(n.id, true, seen, tower) + nodeLossInfo[n.id].total;
        pathKpa += cwSide(n.id, false, seen, tower);
        staticKpa = tower.staticKpa || 0;
      } else if (isRetNode(n.id)) pathKpa = returnPumpPath(n.id);
      else if (!ins.length) pathKpa = down(n.id, null, new Set());
      ins.forEach(e => {
        pathKpa = Math.max(pathKpa, (upVia(e, new Set([n.id])) || 0) + down(n.id, pipeResults[e.pipe.id], new Set()));
      });
      if (!(nodeTotalOutLpm[n.id] > 0) && !isStandby(n.id)) pathKpa = staticKpa = 0; // 上游未供水：不列揚程
      const autoHeadKpa = pathKpa * 1.15 + staticKpa; // 餘裕只加在摩擦損失
      const manualM = Number(n.headM) > 0 ? Number(n.headM) : null;
      const pFluid = (firstInPr(n.id) || firstOutPr(n.id))?.loopType === 'CW' ? water : fluid;
      const headKpa = manualM ? manualM * pFluid.rho * 9.80665 / 1000 : autoHeadKpa;
      const headM = headKpa / (pFluid.rho * 9.80665 / 1000);
      const duty = Math.max(1, Math.round(Number(n.qty) || 1));
      const totalLpm = nodeTotalOutLpm[n.id] || 0;
      const perLpm = totalLpm / duty;
      const eta = Math.min(0.92, Math.max(0.3, Number(n.eta) || def.eta || 0.75));
      const isSb = Boolean(n.isStandby);
      const shaftKw = isSb ? 0 : (perLpm / 60 / 1000) * (headKpa * 1000) / eta / 1000;
      const motor = isSb ? { kw: null, over: false } : D.pickMotor(shaftKw);
      const entry = {
        pathKpa, staticKpa, autoHeadKpa, headKpa, headM, isManual: Boolean(manualM),
        isStandby: isSb,
        duty, standby: Math.max(0, Math.round(Number(n.standby) || 0)),
        totalLpm, perLpm, eta, shaftKw, motorKw: motor.kw, motorOver: motor.over,
        headUnit: pFluid.key === 'water' ? 'm' : 'm 液柱'
      };
      // 開式冷卻水泵 NPSHa 氣蝕檢核（依實際上游冷卻水塔最高溫 + 完整吸入路徑損失）
      if (cwMode) {
        let tCw = cwSupT, sucPathKpa = 0;
        const traceSuc = (cur, seen) => {
          let worst = 0;
          (inEdges[cur] || []).filter(e => pipeLoop(e.pipe) === 'CW').forEach(e => {
            const v = e.fromId;
            if (seen.has(v)) return;
            const ns = new Set(seen); ns.add(v);
            const pLoss = pipeResults[e.pipe.id]?.oneWayDpKpa || 0;
            const nv = nodeMap[v];
            if (nv.type === 'COOLING_TOWER') {
              const tt = Number(nv.cwSupT ?? D.EQUIP_DEFS.COOLING_TOWER.cwSupT);
              if (Number.isFinite(tt)) tCw = Math.max(tCw, tt);
              worst = Math.max(worst, pLoss + (nodeLossInfo[v]?.trim?.out?.kpa || 0));
            } else if (!isPump(v) && roleOf(v) !== 'source') {
              worst = Math.max(worst, pLoss + (nodeLossInfo[v]?.total || 0) + traceSuc(v, ns));
            } else worst = Math.max(worst, pLoss);
          });
          return worst;
        };
        let foundTower = false;
        const cwVisited = walkFrom([n.id], v => (inEdges[v] || []).filter(e => pipeLoop(e.pipe) === 'CW').map(e => e.fromId));
        cwVisited.forEach(v => {
          if (nodeMap[v]?.type === 'COOLING_TOWER') {
            const tt = Number(nodeMap[v].cwSupT ?? D.EQUIP_DEFS.COOLING_TOWER.cwSupT);
            if (Number.isFinite(tt)) { tCw = foundTower ? Math.max(tCw, tt) : tt; foundTower = true; }
          }
        });
        tCw = Math.max(5, Math.min(60, tCw));
        const wAt = D.fluidAt('water', tCw);
        const pvKpa = Math.pow(10, 8.07131 - 1730.63 / (233.426 + tCw)) * 0.133322;
        const gamma = wAt.rho * 9.80665 / 1000; // kN/m³
        sucPathKpa = traceSuc(n.id, new Set([n.id]));
        const sucTrimKpa = nodeLossInfo[n.id]?.trim?.in?.kpa || 0;
        const sucLossKpa = sucPathKpa + sucTrimKpa;
        const suctionHeadM = Number(n.suctionHeadM ?? D.EQUIP_DEFS.CW_PUMP.suctionHeadM ?? 1.5);
        const npshrM = Number(n.npshrM ?? D.EQUIP_DEFS.CW_PUMP.npshrM ?? 3.5);
        const npshaM = (101.325 - pvKpa) / gamma + suctionHeadM - sucLossKpa / gamma;
        const npshMarginM = npshaM - npshrM;
        Object.assign(entry, { cwTemp: tCw, pvKpa, sucLossKpa, suctionHeadM, npshrM, npshaM, npshMarginM, npshWarn: !isSb && totalLpm > 0 && npshMarginM < 1.0 });
      }
      pumpDuty[n.id] = entry;
    });

    // ── 熱源細部：負載、COP 耗電、低 ΔT 檢核、冷凝排熱 ──
    const sourceInfo = {};
    let plantKwe = 0, chillerKwe = 0, chillerRt = 0; // 後兩者只計壓縮機式主機，供 kW/RT 使用
    roots.forEach(r => {
      const def = D.EQUIP_DEFS[r.type] || {};
      if (def.role !== 'source') return;
      const loadKw = nodeTotalOutKw[r.id] || 0; // 已含同時使用率
      const cop = def.cop ? Math.max(1, Number(r.cop) || def.cop) : null;
      const kwe = cop ? loadKw / cop : 0;
      plantKwe += kwe;
      const hasCompressor = Boolean(cop) && r.type !== 'DRY_COOLER';
      if (hasCompressor) { chillerKwe += kwe; chillerRt += loadKw / 3.51685; }
      const capRt = Number(r.capRt) > 0 ? Number(r.capRt) : null;
      const designDt = Math.max(0.5, Number(r.dt) || def.defaultDt || 5);
      const t = temps[r.id] || {};
      const actualDt = (t.ret != null && t.sup != null) ? t.ret - t.sup : null;
      sourceInfo[r.id] = {
        loadKw, designLpm: nodeTotalOutLpm[r.id] || 0, loadRt: loadKw / 3.51685, units: D.dutyUnits(r), standby: D.standbyUnits(r),
        unitRt: loadKw / 3.51685 / D.dutyUnits(r), sugRt: roundChillerRt(loadKw / 3.51685 / D.dutyUnits(r)), cop, kwe, kwPerRt: cop ? 3.51685 / cop : null,
        capRt, loadPct: capRt ? (loadKw / 3.51685) / D.dutyUnits(r) / capRt * 100 : null,
        designDt, actualDt, lowDt: actualDt != null && actualDt < designDt * 0.8,
        condKw: condKwByNode[r.id] || 0, cwLpm: cwLpmByNode[r.id] || 0
      };
    });

    // ── 水槽：滯留時間 ──
    const tankInfo = {};
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type] || {};
      if (n.type !== 'BUFFER_TANK') return;
      const lpm = nodeTotalOutLpm[n.id] || 0;
      const hold = Math.max(1, Number(def.holdMin) || 5);
      const autoV = lpm * hold / 1000;
      const volM3 = Number(n.volM3) > 0 ? Number(n.volM3) : autoV;
      tankInfo[n.id] = { lpm, volM3, isAuto: !(Number(n.volM3) > 0), holdMin: lpm > 0 ? volM3 * 1000 / lpm : null, autoV };
    });

    // ── 水塔：溫差由實際排熱與冷卻水量反算 ──
    const towerInfo = {};
    nodes.filter(n => n.type === 'COOLING_TOWER').forEach(n => {
      const kw = cwKwByNode[n.id] || 0, lpm = cwLpmByNode[n.id] || 0;
      const range = lpm > 0 ? kw / (lpm / 60 * (water.rho / 1000) * water.cp) : null;
      const sup = Number(n.cwSupT ?? D.EQUIP_DEFS.COOLING_TOWER.cwSupT);
      towerInfo[n.id] = { kw, lpm, range, sup, ret: range != null ? sup + range : null, sourceIds: [...(cwSrc[n.id] || [])] };
    });

    // ── 系統水量：把管網切成互不混水的迴路 (板換二次側、冷卻水側各自獨立)，膨脹水箱逐迴路計算 ──
    const root = {}, find = k => { if (root[k] === undefined) root[k] = k; return root[k] === k ? k : (root[k] = find(root[k])); };
    const vtx = (id, port, p) => pipeLoop(p) === 'CW' && roleOf(id) === 'source' ? `${id}|cw` : (isSecondaryHxPort(D.EQUIP_DEFS[nodeMap[id].type], port.id) ? `${id}|sec` : id);
    pipes.forEach(p => { const d = pipeDir[p.id]; if (d) root[find(vtx(d.upId, d.upPort, p))] = find(vtx(d.dnId, d.dnPort, p)); });
    const loopMap = {};
    const loopAt = k => loopMap[find(k)] || (loopMap[find(k)] = { kind: 'pri', pipeM3: 0, tankM3: 0, nodeIds: [] });
    pipes.forEach(p => {
      const d = pipeDir[p.id]; if (!d) return;
      const L = loopAt(vtx(d.upId, d.upPort, p));
      L.pipeM3 += pipeResults[p.id].volM3;
      if (pipeLoop(p) === 'CW') L.kind = 'cw';
    });
    Object.keys(root).forEach(k => {
      const [id, side] = k.split('|'), L = loopAt(k);
      if (side === 'sec') { L.kind = 'sec'; L.supT = Math.min(L.supT ?? 99, temps[id].secSup ?? 99); return; }
      if (side) return;
      L.nodeIds.push(id);
      L.tankM3 += tankInfo[id]?.volM3 || 0;
      if (roleOf(id) === 'source' && temps[id].sup != null) L.supT = Math.min(L.supT ?? 99, temps[id].sup);
    });
    const waterLoops = Object.values(loopMap).map(L => {
      const x = nodeMap[L.nodeIds.find(id => nodeMap[id].type === 'EXP_TANK')], d = D.EQUIP_DEFS.EXP_TANK;
      const volM3 = L.pipeM3 + L.tankM3, t1 = L.supT == null || L.supT === 99 ? 7 : L.supT;
      const val = f => Number(x?.[f] ?? d[f]);
      return { ...L, volM3, exp: L.kind === 'cw' ? null : expansionTank({ volM3, fluidKey, t1, t2: val('maxT'), fillKpa: val('fillKpa'), maxKpa: val('maxKpa') }) };
    });
    const sumVol = kind => waterLoops.filter(L => L.kind === kind).reduce((s, L) => s + L.volM3, 0);
    const sysWaterVolM3 = sumVol('pri'); // 閉式一次側：管網 + 緩衝槽 (不含開式冷卻水與板換二次側)
    const pipeWaterVolM3 = Object.values(pipeResults).reduce((s, p) => s + p.volM3, 0);

    const connectedGrossKw = roots.reduce((s, r) => s + (grossKw[r.id] || 0), 0);
    const connectedGrossLpm = roots.reduce((s, r) => s + (grossLpm[r.id] || 0), 0);
    const totalTerminalKw = Object.values(ownKw).reduce((s, v) => s + v, 0);
    const designKw = connectedGrossKw * diversity;
    const designLpm = connectedGrossLpm * diversity;
    const designRt = designKw / 3.51685;
    const grossRt = connectedGrossKw / 3.51685;

    const designHeadKpa = bestPath.totalKpa * 1.15;
    const designHeadM = designHeadKpa / (fluid.rho * 9.80665 / 1000);
    const pumpShaftKw = ((designLpm / 60 / 1000) * (designHeadKpa * 1000)) / (0.75 * 1000);
    const pumpElecKw = pumpShaftKw / 0.92;

    const redMap = { '1+1': [1, 1], '2+1': [2, 1], '3+1': [3, 1], '2+0': [2, 0] };
    const [dutyN, standbyN] = redMap[inputState.redundancy] || [2, 1];
    const unitChillerRt = roundChillerRt(designRt / dutyN);
    const flowPerPumpLpm = designLpm / dutyN;
    const recMotor = D.pickMotor(pumpShaftKw / dutyN);

    // ── 支路水力平衡 (excessHead，依獨立壓源/泵群分組) 與控制閥 Cv / Kv / 閥權度 β ──
    const branchBalance = {};
    const valveAuth = {};
    const traceLoops = [];
    const termBranchPipeKpa = {}; // 末端自己的單段支管供回壓降
    const collectBranchPaths = (startIds, loopLabel, isDecSide) => {
      const paths = [];
      function dfsB(nodeId, inPr, accKpa, branchOnlyKpa, seen, started) {
        if (seen.has(nodeId)) return;
        const ns = new Set(seen); ns.add(nodeId);
        const n = nodeMap[nodeId], def = D.EQUIP_DEFS[n.type] || {};
        const isHxStart = loopLabel.startsWith('HX:') && !started;
        const atDec = isActiveDecoupler(nodeId) && started;
        const chs = isHxStart
          ? supOuts(nodeId).filter(e => e.isSecEdge)
          : ((def.role === 'hx' || atDec) ? [] : supOuts(nodeId).filter(e => !e.isSecEdge));
        const resetBranch = def.role === 'distribution' || def.cat === 'cat_pump' || isHxStart;
        if (!chs.length) {
          if (started && !atDec && (def.role === 'terminal' || def.role === 'hx') && (nodeTotalOutLpm[nodeId] || 0) > 0) {
            const ownL = nodeLoss(nodeId, inPr, null).total;
            const tail = returnTail(nodeId, false).tot;
            const tot = accKpa + ownL + tail;
            const brPipe = branchOnlyKpa;
            if (termBranchPipeKpa[nodeId] == null || brPipe > termBranchPipeKpa[nodeId]) termBranchPipeKpa[nodeId] = brPipe;
            paths.push({ nodeId, loopLabel, pathKpa: tot, branchKpa: brPipe + ownL });
          }
          return;
        }
        chs.forEach(ch => {
          const pr = pipeResults[ch.pipe.id];
          const own = isHxStart ? hxSecDp(n) : (!started && isDecSide ? 0 : nodeLoss(nodeId, inPr, pr).total);
          const pdp = pathDp(pr);
          const nextBranch = resetBranch ? pdp : branchOnlyKpa + pdp + (started && !isHxStart ? own : 0);
          dfsB(ch.toId, pr, accKpa + own + pdp, nextBranch, ns, true);
        });
      }
      startIds.forEach(id => dfsB(id, firstInPr(id), 0, 0, new Set(), false));
      if (!paths.length) return;
      const byNode = {};
      paths.forEach(p => { if (!byNode[p.nodeId] || p.pathKpa > byNode[p.nodeId].pathKpa) byNode[p.nodeId] = p; });
      const uniq = Object.values(byNode);
      const indexKpa = Math.max(...uniq.map(p => p.pathKpa));
      uniq.forEach(p => {
        const excessKpa = Math.max(0, indexKpa - p.pathKpa);
        const status = excessKpa < 1 ? 'index' : (excessKpa <= 30 ? 'ok' : 'balance');
        if (!branchBalance[p.nodeId] || p.pathKpa > branchBalance[p.nodeId].pathKpa) {
          branchBalance[p.nodeId] = { ...p, indexKpa, excessKpa, status };
        }
      });
      traceLoops.push({ loopLabel, indexKpa, count: uniq.length });
    };

    // 1. 一次側：依連通分量拆開（避免 LT 7°C 與 MT 13°C 互不相通卻共用基準）
    const activeRoots = roots.filter(r => !isStandby(r.id)).map(r => r.id);
    const priSeen = new Set(), priGroups = [];
    activeRoots.forEach(rid => {
      if (priSeen.has(rid)) return;
      const compNodes = walkFrom([rid], v => {
        if (isActiveDecoupler(v) && v !== rid) return [];
        const outs = roleOf(v) === 'hx' ? [] : supOuts(v).filter(e => !e.isSecEdge).map(e => e.toId);
        const ins = loopIns(v).filter(e => !isActiveDecoupler(e.fromId) && roleOf(e.fromId) !== 'hx').map(e => e.fromId);
        return [...outs, ...ins].filter(x => !isAcc(x) && !isCwOnly(x));
      });
      const grp = activeRoots.filter(x => compNodes.has(x));
      grp.forEach(x => priSeen.add(x));
      if (grp.length) priGroups.push(grp);
    });
    priGroups.forEach((grp, idx) => {
      const label = priGroups.length > 1 ? `一次:${nodeMap[grp[0]]?.tag || idx + 1}` : '一次側';
      collectBranchPaths(grp, label, false);
    });

    // 2. 解耦點下游之二次泵側：每組獨立二次泵各自為獨立壓源，不與他組混算
    const activeDecIds = nodes.filter(n => isActiveDecoupler(n.id)).map(n => n.id);
    const secPumpGroups = [];
    const decPumpSeen = new Set();
    activeDecIds.forEach(did => {
      const downReach = walkFrom([did], v => (v !== did && isPump(v)) ? [] : supOuts(v).filter(e => !e.isSecEdge).map(e => e.toId));
      const decPumps = [...downReach].filter(v => v !== did && isPump(v) && !isStandby(v));
      // 同一台下游母管若有多台並聯二次泵，合併成同一壓源群
      const byTarget = {};
      decPumps.forEach(pid => {
        if (decPumpSeen.has(pid)) return;
        decPumpSeen.add(pid);
        const tgt = supOuts(pid).map(e => e.toId).sort().join('|') || pid;
        (byTarget[tgt] = byTarget[tgt] || []).push(pid);
      });
      Object.values(byTarget).forEach(pg => secPumpGroups.push(pg));
    });
    if (secPumpGroups.length) {
      secPumpGroups.forEach(pg => collectBranchPaths(pg, `二次:${nodeMap[pg[0]]?.tag || 'SCHP'}`, false));
    } else if (activeDecIds.length) {
      collectBranchPaths(activeDecIds, '二次泵側', true);
    }

    // 3. 板換/CDU 二次側：各台獨立
    nodes.filter(n => roleOf(n.id) === 'hx').forEach(hx => collectBranchPaths([hx.id], `HX:${hx.tag}`, false));

    // ── 控制閥 Cv / Kv / 閥權度 β (ASHRAE 三級：≥50% 優良 / 30–50% 可接受 / <30% 不足) ──
    nodes.filter(n => roleOf(n.id) === 'terminal' && (nodeTotalOutLpm[n.id] || 0) > 0).forEach(n => {
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const trim = TRIM.getTrim(n, def);
      const picvCnt = (Number(trim.in?.picv) || 0) + (Number(trim.out?.picv) || 0);
      const cv2Cnt = (Number(trim.in?.cv2) || 0) + (Number(trim.out?.cv2) || 0);
      if (!picvCnt && !cv2Cnt) return;
      const isPicv = picvCnt > 0;
      const key = isPicv ? 'picv' : 'cv2';
      const cnt = isPicv ? picvCnt : cv2Cnt;
      const valveDpKpa = Math.max(0, Number(TRIM.itemDp(n, key)) || 0);
      const valveDpTotal = valveDpKpa * cnt;
      const duty = D.dutyUnits(n);
      const perLpm = (nodeTotalOutLpm[n.id] || 0) / duty;
      const qGpm = perLpm / 3.78541;
      const qCmh = perLpm * 0.06;
      const inPr = firstInPr(n.id);
      const vFluid = inPr?.loopType === 'CW' ? water : fluid;
      const sg = vFluid.rho / 1000;
      const cv = valveDpKpa > 0 ? qGpm * Math.sqrt(sg / (valveDpKpa / 6.89476)) : 0;
      const kv = valveDpKpa > 0 ? qCmh * Math.sqrt(sg / (valveDpKpa / 100)) : 0;
      // 單台末端才含支管供回壓降；多台群組之連線屬共用支幹線，不計入單台控制閥分母
      const ownLoss = nodeLossInfo[n.id]?.total || 0;
      const nonValveOwn = Math.max(0, ownLoss - valveDpTotal);
      let branchPipe = 0;
      if (duty === 1) {
        branchPipe = termBranchPipeKpa[n.id] || (inPr ? pathDp(inPr) : 0);
        if (loopFactor === 1) {
          const rOut = retOuts(n.id)[0];
          if (rOut) branchPipe += pathDp(pipeResults[rOut.pipe.id]);
        }
      }
      const otherKpa = nonValveOwn + branchPipe;
      const authority = isPicv ? 1 : (valveDpTotal / Math.max(0.01, valveDpTotal + otherKpa));
      const recDpKpa = isPicv ? valveDpKpa : Math.max(10, Math.ceil(otherKpa / Math.max(1, cnt)));
      const tier = isPicv || authority >= 0.5 ? 'good' : (authority >= 0.3 ? 'ok' : 'low');
      valveAuth[n.id] = {
        key, isPicv, cnt, valveDpKpa, perLpm, duty, cv, kv, otherKpa, branchPipe,
        authority, recDpKpa, tier,
        cautionAuth: tier === 'ok',
        lowAuth: tier === 'low'
      };
    });
    const npshWarnIds = Object.keys(pumpDuty).filter(id => pumpDuty[id].npshWarn);
    const overloadSourceIds = Object.keys(sourceInfo).filter(id => sourceInfo[id].loadPct != null && sourceInfo[id].loadPct > 100);
    const balanceCount = Object.values(branchBalance).filter(b => b.status === 'balance').length;
    const lowAuthCount = Object.values(valveAuth).filter(v => v.lowAuth).length;
    const cautionAuthCount = Object.values(valveAuth).filter(v => v.cautionAuth).length;

    const orphanIds = nodes.filter(n => D.EQUIP_DEFS[n.type]?.role === 'accessory'
      ? !(inEdges[n.id].length + outEdges[n.id].length)
      : (!reachable.has(n.id) && !cwUp[n.id] && !cwDn[n.id])).map(n => n.id);
    const orphanCount = orphanIds.length;
    const orphanKw = orphanIds.reduce((s, id) => s + (ownKw[id] || 0), 0);
    const freezeIds = nodes.filter(n => roleOf(n.id) === 'source' && !isStandby(n.id) && temps[n.id].sup < fluid.minSup).map(n => n.id);
    const hxCrossIds = Object.keys(hxInfo).filter(id => hxInfo[id].cross);
    const lowDtCount = Object.values(sourceInfo).filter(s => s.lowDt).length;
    const overloadCount = Object.values(pipeResults).filter(p => p.warning).length;
    const dpHighCount = Object.values(pipeResults).filter(p => p.dpHigh).length;
    const totalWarnCount = overloadCount + dpHighCount + orphanCount + hxCrossIds.length + freezeIds.length + npshWarnIds.length + overloadSourceIds.length + lowAuthCount + lowDtCount;

    // 單程 ×1 只算畫出來的管：沒畫回水管等於漏算一半
    const missingReturnWarn = loopFactor === 1 && !retPipes.size && Object.values(pipeResults).some(p => p.flowLpm > 0 && p.loopType !== 'CW');

    return {
      hasCycle, cycleNodeIds, missingReturnWarn, divFactorByNode: divOf,
      fluid, nodeMap, pipeDir, outEdges, inEdges,
      ownKw, nodeTotalOutKw, nodeTotalOutLpm, hxSecKw, hxSecLpm,
      pipeResults, criticalNodeIds, criticalPipeIds, bestPath, decBestPath, secBestPath,
      totalTerminalKw, connectedGrossKw, connectedGrossLpm,
      designKw, designLpm, designRt, grossRt,
      designHeadKpa, designHeadM, pumpShaftKw, pumpElecKw,
      dutyN, standbyN, unitChillerRt, flowPerPumpLpm, recMotorKw: recMotor.kw, recMotorOver: recMotor.over,
      sysWaterVolM3, pipeWaterVolM3, secWaterVolM3: sumVol('sec'), waterLoops, orphanCount, orphanIds, orphanKw, lowDtCount, freezeIds, hxInfo, hxCrossIds,
      cwFluid: water, headUnit: fluidKey === 'water' ? 'mAq' : 'm 液柱', auxInfo, towerInfo,
      branchBalance, balanceCount, valveAuth, lowAuthCount, cautionAuthCount, npshWarnIds, overloadSourceIds, totalWarnCount, traceLoops,
      nodeLossInfo, pumpDuty, temps, sourceInfo, tankInfo, plantKwe, chillerKwe, chillerKwPerRt: chillerRt > 0 ? chillerKwe / chillerRt : null,
      cwLpmByNode, cwKwByNode, condKwByNode,
      overloadCount,
      dpHighCount
    };
  }

  // 主機房選型：供水溫不同的熱源不能併成一組，改逐組列出 (儀表板與計算書共用)
  function plantSizing(nodes, comp) {
    const D = db();
    const src = nodes.filter(n => comp.sourceInfo[n.id]?.cop && !n.isStandby && comp.sourceInfo[n.id].loadKw > 0);
    const temps = new Set(src.map(n => comp.temps[n.id]?.sup).filter(t => t != null).map(t => t.toFixed(1)));
    return {
      split: temps.size > 1,
      sources: src.map(n => ({ tag: n.tag, supT: comp.temps[n.id].sup, duty: D.dutyUnits(n), standby: D.standbyUnits(n), rt: comp.sourceInfo[n.id].sugRt })),
      pumps: nodes.filter(n => comp.pumpDuty[n.id] && !n.isStandby && comp.pumpDuty[n.id].perLpm > 0).map(n => ({ tag: n.tag, ...comp.pumpDuty[n.id] }))
    };
  }

  // 內建工程驗收測試 A–Q
  function runBuiltInTests() {
    const D = db();
    const cases = [];

    // Case A: Chiller -> Pri Pump -> Header -> 2 AHUs (2 x 120 kW, dT=5)
    {
      const res = solveNetwork({
        fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '1+1',
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' },
          { id: 'p', type: 'PRI_PUMP', tag: 'P-1' },
          { id: 'h', type: 'SUPPLY_HEADER', tag: 'HDR' },
          { id: 'a1', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 120, dt: 5 },
          { id: 'a2', type: 'AHU', tag: 'AHU-2', qty: 1, kw: 120, dt: 5 }
        ],
        pipes: [
          { id: 'p1', fromId: 'c', fromPortId: 'chws_out', toId: 'p', toPortId: 'suction', lengthM: 10 },
          { id: 'p2', fromId: 'p', fromPortId: 'discharge', toId: 'h', toPortId: 'main_in', lengthM: 10 },
          { id: 'p3', fromId: 'h', fromPortId: 'branch_1', toId: 'a1', toPortId: 'chw_in', lengthM: 25 },
          { id: 'p4', fromId: 'h', fromPortId: 'branch_2', toId: 'a2', toPortId: 'chw_in', lengthM: 35 }
        ]
      });
      const ok = Math.abs(res.designKw - 240) < 0.1 && Math.abs(res.pipeResults.p1.flowLpm - (res.pipeResults.p3.flowLpm + res.pipeResults.p4.flowLpm)) < 0.2;
      cases.push({
        id: 'A', name: 'Test A: 主機 → 泵浦 → 分水器 → 雙 AHU',
        expected: '240 kW, 主幹流量 = 兩支路之和 (~686 LPM)',
        actual: `${res.designKw.toFixed(0)} kW, 主幹 ${res.pipeResults.p1.flowLpm.toFixed(1)} = ${res.pipeResults.p3.flowLpm.toFixed(1)} + ${res.pipeResults.p4.flowLpm.toFixed(1)} LPM`,
        pass: ok
      });
    }

    // Case B: Chiller -> Pri Pump -> PHE -> Sec Pump -> Terminals (Primary/Secondary isolation)
    {
      const res = solveNetwork({
        fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '1+1',
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' },
          { id: 'p1', type: 'PRI_PUMP', tag: 'P1' },
          { id: 'hx', type: 'PHE', tag: 'PHE-1', dt: 5 },
          { id: 'p2', type: 'SEC_PUMP', tag: 'P2' },
          { id: 't1', type: 'PCW_TOOL', tag: 'TOOL-1', qty: 2, kw: 100, dt: 8 }
        ],
        pipes: [
          { id: 'e1', fromId: 'c', fromPortId: 'chws_out', toId: 'p1', toPortId: 'suction', lengthM: 10 },
          { id: 'e2', fromId: 'p1', fromPortId: 'discharge', toId: 'hx', toPortId: 'pri_in', lengthM: 12 },
          { id: 'e3', fromId: 'hx', fromPortId: 'sec_out', toId: 'p2', toPortId: 'suction', lengthM: 10, loopType: 'PCW' },
          { id: 'e4', fromId: 'p2', fromPortId: 'discharge', toId: 't1', toPortId: 'pcw_in', lengthM: 25, loopType: 'PCW' }
        ]
      });
      const priLpm = res.pipeResults.e2.flowLpm; // at dT=5 -> ~574.5 LPM
      const secLpm = res.pipeResults.e4.flowLpm; // at dT=8 -> ~359.1 LPM
      const ok = res.hxSecKw.hx === 200 && priLpm > secLpm * 1.5 && Math.abs(priLpm * 5 - secLpm * 8) < 1;
      cases.push({
        id: 'B', name: 'Test B: 主機 → PHE 板換隔離 → 二次泵 → 末端',
        expected: '熱平衡守恆 200 kW, 一次側(ΔT5)流量 > 二次側(ΔT8)',
        actual: `二次 ${secLpm.toFixed(1)} LPM (ΔT8) → 一次 ${priLpm.toFixed(1)} LPM (ΔT5)`,
        pass: ok
      });
    }

    // Case C: Parallel Chillers -> Header -> Load (Mass Conservation & Parallel Sharing)
    {
      const res = solveNetwork({
        fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '2+1',
        nodes: [
          { id: 'c1', type: 'HT_CHILLER', tag: 'CH-1' },
          { id: 'c2', type: 'DRY_COOLER', tag: 'FC-1' },
          { id: 'b', type: 'BUFFER_TANK', tag: 'BFT' },
          { id: 't', type: 'CRAH', tag: 'CRAH-1', qty: 4, kw: 150, dt: 6 }
        ],
        pipes: [
          { id: 'e1', fromId: 'c1', fromPortId: 'chws_out', toId: 'b', toPortId: 'in_main', lengthM: 12 },
          { id: 'e2', fromId: 'c2', fromPortId: 'chws_out', toId: 'b', toPortId: 'in_aux', lengthM: 12 },
          { id: 'e3', fromId: 'b', fromPortId: 'out_main', toId: 't', toPortId: 'chw_in', lengthM: 30 }
        ]
      });
      const f1 = res.pipeResults.e1.flowLpm, f2 = res.pipeResults.e2.flowLpm, ft = res.pipeResults.e3.flowLpm;
      const ok = f1 > 100 && f2 > 100 && Math.abs((f1 + f2) - ft) < 0.2;
      cases.push({
        id: 'C', name: 'Test C: 雙冷源並聯 (高溫冰機 + 乾冷器) 均分流量',
        expected: '兩冷源皆有流量且總和等於下游總流量',
        actual: `CH-1: ${f1.toFixed(1)} + FC-1: ${f2.toFixed(1)} = ${ft.toFixed(1)} LPM`,
        pass: ok
      });
    }

    // Case D: Data Center HT Chiller -> CDU -> Rack Manifold -> Liquid Rack (TCW Loop) + Invalid Connection Check
    {
      const res = solveNetwork({
        fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '2+1',
        nodes: [
          { id: 'c1', type: 'HT_CHILLER', tag: 'HCH-1' },
          { id: 'cdu', type: 'CDU', tag: 'CDU-1', dt: 6 },
          { id: 'rm', type: 'RACK_MANIFOLD', tag: 'RMF-1' },
          { id: 'rk', type: 'LIQUID_RACK', tag: 'DLC-1', qty: 6, kw: 100, dt: 7 }
        ],
        pipes: [
          { id: 'e1', fromId: 'c1', fromPortId: 'chws_out', toId: 'cdu', toPortId: 'fws_in', lengthM: 20 },
          { id: 'e2', fromId: 'cdu', fromPortId: 'tcs_out', toId: 'rm', toPortId: 'tcw_in', lengthM: 18, loopType: 'TCW' },
          { id: 'e3', fromId: 'rm', fromPortId: 'br_1', toId: 'rk', toPortId: 'tcw_in', lengthM: 12, loopType: 'TCW' }
        ]
      });
      const invCheck = validateConnection(
        { id: 'c1', type: 'CENTRIFUGAL_CHILLER' }, D.EQUIP_DEFS.CENTRIFUGAL_CHILLER.ports[2], // CW
        { id: 'rk', type: 'LIQUID_RACK' }, D.EQUIP_DEFS.LIQUID_RACK.ports[0], [] // TCW
      );
      const ok = res.hxSecKw.cdu === 600 && res.pipeResults.e2.loopType === 'TCW' && !invCheck.valid;
      cases.push({
        id: 'D', name: 'Test D: 資料中心 CDU 液冷迴路 & 非法端口阻擋',
        expected: 'CDU 負載 600 kW, 二次側 TCW 獨立計算, 跨流體連線被阻擋',
        actual: `CDU ${res.hxSecKw.cdu} kW (${res.pipeResults.e1.flowLpm.toFixed(0)} LPM), 非法連線已攔截: ${!invCheck.valid}`,
        pass: ok
      });
    }

    // Case E: Multi-branch Critical Path Verification
    {
      const res = solveNetwork({
        fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '1+1',
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1', equipDpKpa: 45 },
          { id: 'h', type: 'SUPPLY_HEADER', tag: 'HDR', equipDpKpa: 10 },
          { id: 'a1', type: 'AHU', tag: 'AHU-近端', qty: 1, kw: 120, dt: 5, equipDpKpa: 30 },
          { id: 'a2', type: 'MAU', tag: 'MAU-最遠', qty: 2, kw: 250, dt: 7, equipDpKpa: 50 }
        ],
        pipes: [
          { id: 'e1', fromId: 'c', fromPortId: 'chws_out', toId: 'h', toPortId: 'main_in', lengthM: 15 },
          { id: 'e2', fromId: 'h', fromPortId: 'branch_1', toId: 'a1', toPortId: 'chw_in', lengthM: 10 },
          { id: 'e3', fromId: 'h', fromPortId: 'branch_2', toId: 'a2', toPortId: 'chw_in', lengthM: 85 }
        ]
      });
      const ok = res.criticalNodeIds.has('a2') && !res.criticalNodeIds.has('a1') && res.designHeadKpa > 120;
      cases.push({
        id: 'E', name: 'Test E: 多分支最不利迴路判定與揚程加總',
        expected: '正確鎖定 MAU-最遠 為最不利迴路並納入設計揚程',
        actual: `路徑 ${res.bestPath.chain.map(x => x.tag).join('→')} (${res.designHeadKpa.toFixed(1)} kPa)`,
        pass: ok
      });
    }

    // ── 回歸測試 F–K：熱平衡、解耦、馬達、備用機分流、回水側泵 ──
    const SCN = global.HF_SCENARIOS;
    const near = (a, b, tol) => Math.abs(a - b) <= Math.abs(b) * (tol ?? 0.001) + 1e-9;
    const base = { fluidKey: 'water', loopFactor: 2, diversity: 1, redundancy: '1+1' };
    const P = (id, fromId, fromPortId, toId, toPortId, lengthM, loopType) => ({ id, fromId, fromPortId, toId, toPortId, lengthM, loopType });
    const preset = key => {
      const c = SCN.SCENARIOS[key];
      return solveNetwork({ ...base, ...c.template(), fluidKey: c.fluidKey, diversity: c.diversity, redundancy: c.redundancy });
    };
    if (SCN) {
      {
        const r = solveNetwork({
          fluidKey: 'water', loopFactor: 2, diversity: 0.85, redundancy: '2+1',
          nodes: [
            { id: 'ch-1', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-01', dt: 5, equipDpKpa: 45 },
            { id: 'pmp-1', type: 'PRI_PUMP', tag: 'CHWP-01' },
            { id: 'hdr', type: 'SUPPLY_HEADER', tag: 'HDR' },
            { id: 'a1', type: 'AHU', tag: 'AHU-1', qty: 4, kw: 110, dt: 5 },
            { id: 'a2', type: 'PAU', tag: 'PAU-1', qty: 2, kw: 90, dt: 5 }
          ],
          pipes: [
            P('p1', 'ch-1', 'chws_out', 'pmp-1', 'suction', 10),
            P('p2', 'pmp-1', 'discharge', 'hdr', 'main_in', 12),
            P('p6', 'hdr', 'branch_1', 'a1', 'chw_in', 30),
            P('p7', 'hdr', 'branch_2', 'a2', 'chw_in', 24)
          ]
        }), s = r.sourceInfo['ch-1'], pd = r.pumpDuty['pmp-1'];
        cases.push({
          id: 'F', name: 'Test F: 同時使用率 0.85 熱平衡與流量一致',
          expected: '排熱 = 蒸發 + 壓縮機；主機 = 主泵 = 總覽流量；末端支管 100%',
          actual: `${s.condKw.toFixed(1)} = ${s.loadKw.toFixed(1)} + ${s.kwe.toFixed(1)} kW；${s.designLpm.toFixed(0)} / ${pd.totalLpm.toFixed(0)} / ${r.designLpm.toFixed(0)} LPM；CW ${s.cwLpm.toFixed(0)} LPM`,
          pass: near(s.condKw, s.loadKw + s.kwe) && near(s.designLpm, r.designLpm) && near(pd.totalLpm, r.designLpm) &&
            near(r.pipeResults.p6.loadKw, 440) && near(r.pipeResults.p2.flowLpm, r.designLpm)
        });
      }
      {
        const r = solveNetwork({
          ...base,
          nodes: [
            { id: 'mch-1', type: 'MT_CHILLER', tag: 'MCH-01', dt: 5, equipDpKpa: 45 },
            { id: 'bft-1', type: 'BUFFER_TANK', tag: 'BFT-MT', equipDpKpa: 12 },
            { id: 'pmp-mt', type: 'PRI_PUMP', tag: 'CHWP-MT' },
            { id: 'z', type: 'MANIFOLD', tag: 'ZMV' },
            { id: 'd1', type: 'DCC', tag: 'DCC-A', qty: 6, kw: 45, dt: 5, equipDpKpa: 28 },
            { id: 'd2', type: 'DCC', tag: 'DCC-B', qty: 4, kw: 50, dt: 5, equipDpKpa: 28 }
          ],
          pipes: [
            P('p6', 'mch-1', 'chws_out', 'bft-1', 'in_main', 12),
            P('p7', 'bft-1', 'out_main', 'pmp-mt', 'suction', 10),
            P('p8', 'pmp-mt', 'discharge', 'z', 'main_in', 38),
            P('p9', 'z', 'br_1', 'd1', 'chw_in', 24),
            P('p10', 'z', 'br_2', 'd2', 'chw_in', 36)
          ]
        }), pd = r.pumpDuty['pmp-mt'];
        cases.push({
          id: 'G', name: 'Test G: 單泵串水槽，揚程含冰機蒸發器',
          expected: 'CHWP-MT 揚程 > 21 m (含 MCH-01 蒸發器 45 kPa)',
          actual: `${pd.headM.toFixed(1)} m (路徑 ${pd.pathKpa.toFixed(1)} kPa)`,
          pass: pd.headM > 21
        });
      }
      {
        const r = solveNetwork({ ...base, ...SCN.buildCase('dc10mw') });
        const p1 = r.pumpDuty.chp || r.pumpDuty[Object.keys(r.pumpDuty).find(id => r.nodeMap[id].type === 'PRI_PUMP')];
        const p2 = r.pumpDuty[Object.keys(r.pumpDuty).find(id => r.nodeMap[id].type === 'SEC_PUMP')];
        const whole = r.bestPath.totalKpa + r.decBestPath.totalKpa;
        cases.push({
          id: 'H', name: 'Test H: 一/二次泵以水槽解耦，不重複計算 (dc10mw)',
          expected: '一次泵 + 二次泵路徑 = 全迴路壓損；總覽揚程 = 一次泵揚程',
          actual: `一次 ${p1.headM.toFixed(1)} m、二次 ${p2.headM.toFixed(1)} m；路徑和 ${(p1.pathKpa + p2.pathKpa).toFixed(1)} / 全迴路 ${whole.toFixed(1)} kPa；總覽 ${r.designHeadM.toFixed(1)} m`,
          pass: near(p1.pathKpa + p2.pathKpa, whole) && near(r.designHeadM, p1.headM)
        });
      }
    }
    {
      const r = solveNetwork({
        ...base,
        nodes: [{ id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' }, { id: 'p', type: 'PRI_PUMP', tag: 'P-1', eta: 0.75 }, { id: 'a', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 500, dt: 5 }],
        pipes: [P('e1', 'c', 'chws_out', 'p', 'suction', 10), P('e2', 'p', 'discharge', 'a', 'chw_in', 40)]
      });
      const pd = r.pumpDuty.p, hand = r.designLpm / 60000 * r.designHeadKpa / 0.75;
      cases.push({
        id: 'I', name: 'Test I: 總覽與泵浦卡片軸功率、IEC 馬達一致',
        expected: `Q×ΔP/η = ${hand.toFixed(2)} kW (軸功率不含馬達效率)`,
        actual: `總覽 ${r.pumpShaftKw.toFixed(2)} kW → ${r.recMotorKw} kW；泵卡片 ${pd.shaftKw.toFixed(2)} kW → ${pd.motorKw} kW；輸入電功率 ${r.pumpElecKw.toFixed(2)} kW`,
        pass: near(r.pumpShaftKw, hand) && near(pd.shaftKw, hand) && r.recMotorKw === pd.motorKw && near(r.pumpElecKw * 0.92, hand)
      });
    }
    {
      // 專機專泵：CH-2 標備用但 P-2 未標；P-3 未接熱源；CH-4 為 2 台並聯
      const r = solveNetwork({
        ...base,
        nodes: [
          { id: 'c1', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' }, { id: 'p1', type: 'PRI_PUMP', tag: 'P-1' },
          { id: 'c2', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-2', isStandby: true }, { id: 'p2', type: 'PRI_PUMP', tag: 'P-2' },
          { id: 'p3', type: 'PRI_PUMP', tag: 'P-3' },
          { id: 'c4', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-4', qty: 2 }, { id: 'p4', type: 'PRI_PUMP', tag: 'P-4', qty: 2 },
          { id: 'h', type: 'SUPPLY_HEADER', tag: 'HDR', outs: 3 }, { id: 'a', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 900, dt: 5 }
        ],
        pipes: [
          P('e1', 'c1', 'chws_out', 'p1', 'suction', 8), P('e2', 'c2', 'chws_out', 'p2', 'suction', 8), P('e4', 'c4', 'chws_out', 'p4', 'suction', 8),
          P('f1', 'p1', 'discharge', 'h', 'main_in', 8), P('f2', 'p2', 'discharge', 'h', 'main_in', 8), P('f3', 'p3', 'discharge', 'h', 'main_in', 8), P('f4', 'p4', 'discharge', 'h', 'main_in', 8),
          P('g', 'h', 'branch_1', 'a', 'chw_in', 20)
        ]
      });
      const kw = id => r.sourceInfo[id].loadKw, q = id => r.pipeResults[id].flowLpm;
      cases.push({
        id: 'J', name: 'Test J: 備用機/未接熱源之泵不偷流量，並聯依台數分載',
        expected: '系統 900 kW；CH-1 300、CH-4 (×2) 600、CH-2 備用 0；備用支管 DN 同運轉支管',
        actual: `系統 ${r.connectedGrossKw.toFixed(0)} kW；${kw('c1').toFixed(0)} / ${kw('c4').toFixed(0)} / ${kw('c2').toFixed(0)} kW；P-2 ${q('f2').toFixed(0)}、P-3 ${q('f3').toFixed(0)} LPM；DN${r.pipeResults.f2.dn} = DN${r.pipeResults.f1.dn}`,
        pass: near(r.connectedGrossKw, 900) && near(kw('c1'), 300) && near(kw('c4'), 600) && kw('c2') === 0 && q('f2') === 0 && q('f3') === 0 && r.pipeResults.f2.dn === r.pipeResults.f1.dn
      });
    }
    {
      // 回水側一次泵：CH → HDR → AHU → P → CH；另接一條零負荷但設備壓降很大的支路
      const net = loopFactor => solveNetwork({
        ...base, loopFactor,
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1', equipDpKpa: 45 }, { id: 'h', type: 'SUPPLY_HEADER', tag: 'HDR', equipDpKpa: 10 },
          { id: 'a', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 500, dt: 5, equipDpKpa: 35 }, { id: 'z', type: 'AHU', tag: 'AHU-零負荷', qty: 1, kw: 0, dt: 5, equipDpKpa: 300 },
          { id: 'p', type: 'PRI_PUMP', tag: 'P-1' }
        ],
        pipes: [
          P('e1', 'c', 'chws_out', 'h', 'main_in', 20, 'CHWS'), P('e2', 'h', 'branch_1', 'a', 'chw_in', 30, 'CHWS'), P('e3', 'h', 'branch_2', 'z', 'chw_in', 30, 'CHWS'),
          P('r1', 'a', 'chw_out', 'p', 'suction', 30, 'CHWR'), P('r2', 'p', 'discharge', 'c', 'chwr_in', 20, 'CHWR')
        ]
      });
      const r2 = net(2), r1 = net(1), Q = r2.designLpm;
      cases.push({
        id: 'K', name: 'Test K: 回水側泵浦、零流量支路、單程 ×1 實繪回水',
        expected: '500 kW、無環網；最不利為 AHU-1；供回長度相同時 ×1 揚程 = ×2 揚程',
        actual: `${r2.designKw.toFixed(0)} kW、環網 ${r2.hasCycle ? '有' : '無'}；泵 ${r2.pumpDuty.p.totalLpm.toFixed(0)} / 系統 ${Q.toFixed(0)} LPM；最不利 ${r2.bestPath.chain.slice(-1)[0].tag}；×1 ${r1.pumpDuty.p.headM.toFixed(2)} m、×2 ${r2.pumpDuty.p.headM.toFixed(2)} m`,
        pass: near(r2.designKw, 500) && !r2.hasCycle && near(r2.pumpDuty.p.totalLpm, Q) && r2.criticalNodeIds.has('a') && !r2.criticalNodeIds.has('z') &&
          near(r1.pumpDuty.p.headM, r2.pumpDuty.p.headM) && near(r2.designHeadM, r2.pumpDuty.p.headM) && !r1.missingReturnWarn
      });
    }

    // ── 工程精度 L–Q：物性、水塔、膨脹水箱、板換、馬達與管材、範本拓樸 ──
    {
      const at = (k, t) => D.fluidAt(k, t);
      const w20 = at('water', 20), e0 = at('eg40', 0), em5 = at('eg40', -5);
      const dn50 = D.MATERIALS.steel.sizes.find(s => s.dn === 50);
      const dp = t => { const fl = at('eg40', t); return evalPipeForSize(1.0 * Math.PI * (0.0525 ** 2) / 4 * 60000, dn50, 0.046, fl, 1, 0, 0, 1).dpPerM; };
      const f23 = Math.abs(colebrook(2300.01, 0.001) / colebrook(2299.99, 0.001) - 1), f40 = Math.abs(colebrook(4000.01, 0.001) / colebrook(3999.99, 0.001) - 1);
      cases.push({
        id: 'L', name: 'Test L: 流體物性隨水溫變化、過渡區摩擦係數連續',
        expected: '40% EG 黏度 0°C ≈ 6.3、−5°C ≈ 7.8 mPa·s；純水 20°C ≈ 1.00；Re 2300 / 4000 無跳階',
        actual: `EG40 ${(e0.mu * 1000).toFixed(2)} / ${(em5.mu * 1000).toFixed(2)} mPa·s；純水 ${(w20.mu * 1000).toFixed(3)}；DN50 1 m/s 比摩阻 0°C ${dp(0).toFixed(0)}、20°C ${dp(20).toFixed(0)} Pa/m；跳階 ${(f23 * 100).toFixed(2)}% / ${(f40 * 100).toFixed(2)}%`,
        pass: near(e0.mu, 0.0063, 0.03) && near(em5.mu, 0.0078, 0.03) && near(w20.mu, 0.001002, 0.005) && dp(0) > dp(20) * 1.1 && f23 < 0.001 && f40 < 0.001
      });
    }
    {
      const net = lift => solveNetwork({
        ...base,
        nodes: [
          { id: 't', type: 'COOLING_TOWER', tag: 'CT-1', staticLiftM: lift, equipDpKpa: 25 }, { id: 'p', type: 'CW_PUMP', tag: 'CWP-1' },
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1', cwDt: 6 }, { id: 'a', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 1000, dt: 5 }
        ],
        pipes: [P('w1', 't', 'cw_out', 'p', 'suction', 20, 'CW'), P('w2', 'p', 'discharge', 'c', 'cw_in', 20, 'CW'), P('e1', 'c', 'chws_out', 'a', 'chw_in', 30)]
      });
      const r0 = net(0), r5 = net(5), a = r0.pumpDuty.p, b = r5.pumpDuty.p, t = r5.towerInfo.t, x = r5.auxInfo.c;
      cases.push({
        id: 'M', name: 'Test M: 水塔靜揚程不乘餘裕、冷凝器閥件、溫差反算',
        expected: '靜揚程 5 m 使揚程剛好增加 5.00 m；水塔溫差 = 主機冷卻水 ΔT 6.0°C；冷凝器側含閥件損失',
        actual: `${a.headM.toFixed(2)} → ${b.headM.toFixed(2)} m (差 ${(b.headM - a.headM).toFixed(2)})；溫差 ${t.range.toFixed(2)}°C；冷凝器 ${x.equip.toFixed(0)} + 閥件 ${x.trim.toFixed(1)} kPa`,
        pass: near(b.headM - a.headM, 5) && near(t.range, 6) && x.trim > 1
      });
    }
    {
      const e = expansionTank({ volM3: 10, fluidKey: 'water', t1: 7, t2: 30, fillKpa: 150, maxKpa: 300 });
      const r = SCN && solveNetwork({ ...base, ...SCN.buildCase('dc10mw') });
      const cwVol = r ? Object.values(r.pipeResults).filter(p => p.loopType === 'CW').reduce((s, p) => s + p.volM3, 0) : 0;
      const tank = r ? Object.values(r.tankInfo).reduce((s, x) => s + x.volM3, 0) : 0;
      const sum = r ? r.sysWaterVolM3 + r.secWaterVolM3 + cwVol : 0;
      cases.push({
        id: 'N', name: 'Test N: 膨脹水箱 (ASHRAE Ch.13) 與系統水量範圍',
        expected: '10 m³ 純水 7→30°C 約 85–120 L；一次側 + 二次側 + 冷卻水 = 全部管水 + 緩衝槽',
        actual: `${e.tankL.toFixed(0)} L (${(e.ratio * 100).toFixed(2)}%)${r ? `；dc10mw 一次側 ${r.sysWaterVolM3.toFixed(1)} (含水槽 ${tank.toFixed(1)}) + 二次側 ${r.secWaterVolM3.toFixed(1)} + 冷卻水 ${cwVol.toFixed(1)} = ${(r.pipeWaterVolM3 + tank).toFixed(1)} m³` : ''}`,
        pass: e.tankL >= 85 && e.tankL <= 120 && (!r || (near(sum, r.pipeWaterVolM3 + tank) && r.sysWaterVolM3 > tank && cwVol > 0 && r.secWaterVolM3 > 0))
      });
    }
    {
      const net = (dt, pkg) => solveNetwork({
        ...base,
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' }, { id: 'h', type: 'PHE', tag: 'PHE-1', dt, approach: 1.5, valvePkg: pkg },
          { id: 'p', type: 'SEC_PUMP', tag: 'P-2' }, { id: 't', type: 'PCW_TOOL', tag: 'TOOL-1', qty: 1, kw: 300, dt: 5 }
        ],
        pipes: [P('e1', 'c', 'chws_out', 'h', 'pri_in', 20), P('e2', 'h', 'sec_out', 'p', 'suction', 10, 'PCW'), P('e3', 'p', 'discharge', 't', 'pcw_in', 20, 'PCW')]
      });
      const ok = net(5), bad = net(8), none = net(5, 'none');
      cases.push({
        id: 'O', name: 'Test O: 板換溫度交叉檢核與二次側閥件損失',
        expected: '一次側 ΔT 5 正常、ΔT 8 (15°C > 13.5°C) 判定溫度交叉；二次泵揚程含板換二次側閥件',
        actual: `ΔT5 LMTD ${ok.hxInfo.h.lmtd.toFixed(2)} K；ΔT8 熱端溫差 ${bad.hxInfo.h.warmEnd.toFixed(1)} K → ${bad.hxInfo.h.cross ? '交叉' : '正常'}；二次側閥件 ${ok.auxInfo.h.trim.toFixed(1)} kPa，二次泵路徑 ${ok.pumpDuty.p.pathKpa.toFixed(1)} vs 無閥件 ${none.pumpDuty.p.pathKpa.toFixed(1)} kPa`,
        pass: !ok.hxInfo.h.cross && near(ok.hxInfo.h.lmtd, 1.5) && bad.hxInfo.h.cross && ok.auxInfo.h.trim > 0 && near(ok.pumpDuty.p.pathKpa - none.pumpDuty.p.pathKpa, ok.auxInfo.h.trim)
      });
    }
    {
      const id = (m, dn) => D.MATERIALS[m].sizes.find(s => s.dn === dn).idMm;
      const small = D.pickMotor(0.9), three = D.pickMotor(3.3), big = D.pickMotor(380);
      cases.push({
        id: 'P', name: 'Test P: IEC 馬達級距與各管材真實內徑',
        expected: '0.9 kW → 1.1、3.3 kW → 4、380 kW → 超過 400 kW 警示；DN50 銅管 50.42、SUS 10S 54.79；DN700 碳鋼 692.1 mm',
        actual: `${small.kw} / ${three.kw} / ${D.motorText(big.kw, big.over)}；DN50 銅 ${id('copper', 50)}、SUS ${id('sus', 50)}；DN700 ${id('steel', 700).toFixed(1)} mm`,
        pass: small.kw === 1.1 && three.kw === 4 && big.over && !small.over && id('copper', 50) === 50.42 && id('sus', 50) === 54.79 && near(id('steel', 700), 692.1)
      });
    }
    if (SCN) {
      const results = ['office', 'mall', 'cleanroom', 'datacenter'].map(k => ({ k, r: preset(k) }));
      const allClean = results.every(({ r }) => r.orphanCount === 0 && !r.hasCycle && !r.hxCrossIds.length && !r.freezeIds.length);
      const hasCwAndAcc = results.every(({ r }) => Object.keys(r.towerInfo).length > 0 && Object.values(r.nodeMap).some(n => n.type === 'EXP_TANK'));
      const d = results.find(x => x.k === 'datacenter').r;
      const dryZero = Object.entries(d.sourceInfo).filter(([id]) => d.nodeMap[id].type === 'DRY_COOLER').every(([, s]) => s.loadKw === 0);
      cases.push({
        id: 'Q', name: 'Test Q: 全範本工程完整性（水塔/定壓/無斷線/無交叉/乾冷器備用）',
        expected: '4 個範本皆無孤立/環網/交叉/凍結，皆含冷卻塔與膨脹水箱，夏季乾冷器 0 kW',
        actual: results.map(({ k, r }) => `${k}:${Object.keys(r.nodeMap).length}台/塔${Object.keys(r.towerInfo).length}/斷${r.orphanCount}`).join(' · '),
        pass: allClean && hasCwAndAcc && dryZero
      });
    }
    // ── V2 測試 R–T：高區板換接立管、支路平衡/閥權度 Cv、冷卻水泵 NPSHa ──
    {
      const O = global.HF_OPS;
      const st = { ...base, nodes: [], pipes: [] };
      const add = (id, type, tag, o = {}) => { const d = D.EQUIP_DEFS[type]; st.nodes.push({ id, type, tag, x: 0, y: 0, qty: 1, kw: d.defaultKw, dt: d.defaultDt, equipDpKpa: d.defaultEquipDp, ...o }); };
      add('ch', 'CENTRIFUGAL_CHILLER', 'CH-1'); add('phe', 'PHE', 'PHE-HZ'); add('sp', 'SEC_PUMP', 'HZP-1'); add('ris', 'RISER', 'RIS-HZ'); add('a', 'AHU', 'AHU-HZ', { kw: 150 });
      const l1 = O && O.link(st, 'ch', 'phe'), l2 = O && O.link(st, 'phe', 'sp'), l3 = O && O.link(st, 'sp', 'ris'), l4 = O && O.link(st, 'ris', 'a');
      const r = solveNetwork(st);
      const ok = Boolean(l1 && l2 && l3 && l4) && r.orphanCount === 0 && r.pumpDuty.sp && r.pumpDuty.sp.totalLpm > 100;
      cases.push({
        id: 'R', name: 'Test R: 高區板換 PHE → 二次泵 → 立管 RISER (PCW/TCW 支援)',
        expected: '四段皆合法連線、無未連線設備、二次泵正確承載高區流量',
        actual: `連線 ${[l1, l2, l3, l4].filter(Boolean).length}/4 · 孤立 ${r.orphanCount} · 二次泵 ${r.pumpDuty.sp?.totalLpm.toFixed(0) || 0} LPM`,
        pass: ok
      });
    }
    {
      const r = solveNetwork({
        ...base,
        nodes: [
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' }, { id: 'p', type: 'PRI_PUMP', tag: 'P-1' },
          { id: 'h', type: 'SUPPLY_HEADER', tag: 'HDR' },
          { id: 'near', type: 'AHU', tag: 'AHU-近', qty: 1, kw: 120, dt: 5, equipDpKpa: 20 },
          { id: 'far', type: 'AHU', tag: 'AHU-遠', qty: 1, kw: 120, dt: 5, equipDpKpa: 45 }
        ],
        pipes: [
          P('p1', 'c', 'chws_out', 'p', 'suction', 10), P('p2', 'p', 'discharge', 'h', 'main_in', 10),
          P('p3', 'h', 'branch_1', 'near', 'chw_in', 8), P('p4', 'h', 'branch_2', 'far', 'chw_in', 120)
        ]
      });
      const bn = r.branchBalance.near, bf = r.branchBalance.far, va = r.valveAuth.near;
      cases.push({
        id: 'S', name: 'Test S: 支路水力平衡 (excessHead) 與控制閥 Cv/Kv/三級閥權度',
        expected: '遠端多餘壓頭 0 (最不利)，近端多餘壓頭 > 30 kPa；Cv > 0、0 < β ≤ 1、recDpKpa > 0',
        actual: `近端需節流 ${bn?.excessKpa.toFixed(1)} kPa / 遠端 ${bf?.excessKpa.toFixed(1)} kPa；Cv ${va?.cv.toFixed(1)}、Kv ${va?.kv.toFixed(1)}、β ${((va?.authority || 0) * 100).toFixed(0)}% (${va?.tier})`,
        pass: Boolean(bn && bf && va) && bf.status === 'index' && bn.excessKpa > 30 && bn.status === 'balance' && va.cv > 0 && va.kv > 0 && va.authority > 0 && va.authority <= 1 && va.recDpKpa > 0
      });
    }
    {
      const net = h => solveNetwork({
        ...base,
        nodes: [
          { id: 't', type: 'COOLING_TOWER', tag: 'CT-1', cwSupT: 32 },
          { id: 'p', type: 'CW_PUMP', tag: 'CWP-1', suctionHeadM: h, npshrM: 3.5 },
          { id: 'c', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' },
          { id: 'a', type: 'AHU', tag: 'AHU-1', qty: 1, kw: 800, dt: 5 }
        ],
        pipes: [P('w1', 't', 'cw_out', 'p', 'suction', 15, 'CW'), P('w2', 'p', 'discharge', 'c', 'cw_in', 15, 'CW'), P('e1', 'c', 'chws_out', 'a', 'chw_in', 20)]
      });
      const ok = net(1.5).pumpDuty.p, low = net(-7.0).pumpDuty.p;
      cases.push({
        id: 'T', name: 'Test T: 開式冷卻水泵 NPSHa 氣蝕檢核',
        expected: '32°C Pv ≈ 4.76 kPa；正壓吸入裕度充足，負壓吸程 -7 m 觸發氣蝕警示',
        actual: `Pv ${ok.pvKpa.toFixed(2)} kPa；+1.5m → NPSHa ${ok.npshaM.toFixed(2)} m (${ok.npshWarn ? '警示' : '正常'})；-7m → ${low.npshaM.toFixed(2)} m (${low.npshWarn ? '警示' : '正常'})`,
        pass: near(ok.pvKpa, 4.76, 0.03) && ok.npshaM > 8 && !ok.npshWarn && low.npshWarn
      });
    }
    if (SCN) {
      const off = preset('office');
      const hosp = solveNetwork({ ...base, ...SCN.buildCase('hospital') });
      const mall = preset('mall');
      const oPhe = off.branchBalance.phe_h, hPhe = hosp.branchBalance.phe_wd;
      const icePumpOk = Boolean(mall.pumpDuty.chp_i1 && mall.pumpDuty.chp_i1.totalLpm > 100 && mall.pumpDuty.chp_i2 && mall.pumpDuty.chp_i2.totalLpm > 100);
      cases.push({
        id: 'U', name: 'Test U: 獨立二次泵壓源分組 & 儲冰一次融冰泵',
        expected: 'office PHE-高區 與 hospital PHE-病房高區 多餘壓頭皆為 0；mall 儲冰槽具一次泵',
        actual: `office PHE-高區 ${oPhe?.excessKpa.toFixed(1)} kPa；hospital PHE-病房 ${hPhe?.excessKpa.toFixed(1)} kPa；mall 融冰泵 ${icePumpOk ? '齊全' : '缺少'}`,
        pass: Boolean(oPhe && hPhe) && oPhe.excessKpa < 0.1 && hPhe.excessKpa < 0.1 && icePumpOk
      });
    }
    {
      // 多座不同水溫水塔之獨立 NPSHa + 群組 FCU 不混入共用幹線
      const r = solveNetwork({
        ...base,
        nodes: [
          { id: 't1', type: 'COOLING_TOWER', tag: 'CT-1', cwSupT: 28 },
          { id: 'p1', type: 'CW_PUMP', tag: 'CWP-1' },
          { id: 'c1', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-1' },
          { id: 'h1', type: 'SUPPLY_HEADER', tag: 'HDR' },
          { id: 'f1', type: 'FCU', tag: 'FCU-28', qty: 28, kw: 11, dt: 5, equipDpKpa: 20 },
          { id: 't2', type: 'COOLING_TOWER', tag: 'CT-2', cwSupT: 45 },
          { id: 'p2', type: 'CW_PUMP', tag: 'CWP-2' },
          { id: 'c2', type: 'CENTRIFUGAL_CHILLER', tag: 'CH-2' },
          { id: 'a2', type: 'AHU', tag: 'AHU-2', qty: 1, kw: 308, dt: 5 }
        ],
        pipes: [
          P('w1', 't1', 'cw_out', 'p1', 'suction', 15, 'CW'), P('w2', 'p1', 'discharge', 'c1', 'cw_in', 15, 'CW'),
          P('e1', 'c1', 'chws_out', 'h1', 'main_in', 10), P('e2', 'h1', 'branch_1', 'f1', 'chw_in', 40),
          P('w3', 't2', 'cw_out', 'p2', 'suction', 15, 'CW'), P('w4', 'p2', 'discharge', 'c2', 'cw_in', 15, 'CW'),
          P('e3', 'c2', 'chws_out', 'a2', 'chw_in', 20)
        ]
      });
      const n1 = r.pumpDuty.p1, n2 = r.pumpDuty.p2, vf = r.valveAuth.f1;
      cases.push({
        id: 'V', name: 'Test V: 多水塔獨立 NPSHa & 群組末端排除共用幹線',
        expected: '同負荷下 28°C vs 45°C 水塔之 CWP NPSHa 相差約 0.59 m；28 台 FCU 不含 40m DN100 幹線 (β ≥ 50%)',
        actual: `CWP-1(28°C) ${n1.npshaM.toFixed(2)}m / CWP-2(45°C) ${n2.npshaM.toFixed(2)}m (差 ${(n1.npshaM - n2.npshaM).toFixed(2)}m)；FCU β ${(vf.authority * 100).toFixed(1)}% (branchPipe ${vf.branchPipe.toFixed(1)} kPa)`,
        pass: n1.cwTemp === 28 && n2.cwTemp === 45 && n1.npshaM - n2.npshaM > 0.45 && vf.branchPipe === 0 && vf.authority >= 0.5
      });
    }

    return cases;
  }

  global.HF_HYD = {
    getMaxVelocity,
    getVelocityStatus,
    getPipeStroke,
    evalPipeForSize,
    selectAutoPipeSize, expansionTank, expansionSummary, colebrook,
    validateConnection,
    solveNetwork,
    plantSizing,
    runBuiltInTests
  };
})(typeof window !== 'undefined' ? window : globalThis);
