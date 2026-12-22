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

  function selectAutoPipeSize(flowLpm, epsMm, fluid) {
    const sizes = db().PIPE_SIZES;
    if (flowLpm <= 0) return sizes[0];
    for (const s of sizes) {
      const res = evalPipeForSize(flowLpm, s, epsMm, fluid, 1, 0, 0, 2);
      if (res.v <= getMaxVelocity(s.dn) && res.dpPerM <= 400) return s;
    }
    return sizes[sizes.length - 1];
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
  function solveNetwork(inputState) {
    const D = db();
    const fluid = D.FLUIDS[inputState.fluidKey] || D.FLUIDS.water;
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

    // Compute reachable nodes from roots for validation / orphan reporting
    let roots = nodes.filter(n => D.EQUIP_DEFS[n.type]?.role === 'source');
    if (!roots.length) roots = nodes.filter(n => D.EQUIP_DEFS[n.type]?.role === 'distribution');
    const reachable = new Set();
    const bfsQ = roots.map(r => r.id);
    bfsQ.forEach(id => reachable.add(id));
    while (bfsQ.length) {
      const u = bfsQ.shift();
      outEdges[u].forEach(e => {
        if (!reachable.has(e.toId)) { reachable.add(e.toId); bfsQ.push(e.toId); }
      });
    }

    // Bottom-up DAG flow & load solver with PHE/CDU primary-secondary isolation & parallel source sharing
    const ownKw = {};
    const nodeTotalOutKw = {};
    const nodeTotalOutLpm = {};
    const hxSecKw = {};
    const hxSecLpm = {};
    const pipeFlowMap = {}; // pipeId -> { lpm, kw }
    const nodeSize = {}; // 管徑選用量 (備用機平時流量 0，但管徑須依投入時流量選)
    const isStandby = id => Boolean(nodeMap[id]?.isStandby);
    const visiting = new Set();
    const pipeLoop = p => p.loopType || (pipeDir[p.id] ? pipeDir[p.id].upPort.loop : '');
    // 回水管 (末端/板換 → 熱源、液冷架 → CDU 二次回水) 及冷卻水管不參與「下游需求」加總
    function isReturnEdge(upId, edge) {
      if (pipeLoop(edge.pipe) === 'CW') return true;
      const upRole = D.EQUIP_DEFS[nodeMap[upId]?.type]?.role;
      const dnDef = D.EQUIP_DEFS[nodeMap[edge.toId]?.type];
      if (!dnDef) return true;
      if (dnDef.role === 'source' && (upRole === 'terminal' || upRole === 'hx')) return true;
      if (dnDef.role === 'hx' && (edge.toPortId === 'sec_in' || edge.toPortId === 'tcr_in')) return true;
      if (dnDef.role === 'hx' && upRole === 'terminal') return true;
      return false;
    }

    function solveNodeDemand(nodeId) {
      if (nodeTotalOutKw[nodeId] !== undefined) return { kw: nodeTotalOutKw[nodeId], lpm: nodeTotalOutLpm[nodeId], ...nodeSize[nodeId] };
      if (visiting.has(nodeId)) return { kw: 0, lpm: 0, sKw: 0, sLpm: 0 };
      visiting.add(nodeId);

      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;

      // Terminal direct load
      let directKw = 0;
      let directLpm = 0;
      if (def.role === 'terminal') {
        directKw = (Number(n.kw) || 0) * (Number(n.qty) || 1);
        const dt = Math.max(0.5, Number(n.dt) || def.defaultDt || 5);
        directLpm = (directKw / (fluid.cp * dt * (fluid.rho / 1000))) * 60;
      }
      ownKw[nodeId] = directKw;

      let priDownKw = 0, priDownLpm = 0;
      let secDownKw = 0, secDownLpm = 0;
      let sKw = 0, sLpm = 0;

      for (const edge of outEdges[nodeId]) {
        const dn = nodeMap[edge.toId];
        const dnDef = D.EQUIP_DEFS[dn.type];
        if (!dn || dnDef?.role === 'accessory' || isReturnEdge(nodeId, edge)) {
          pipeFlowMap[edge.pipe.id] = { lpm: 0, kw: 0, isReturn: !!dn && dnDef?.role !== 'accessory' };
          continue;
        }
        const childDemand = solveNodeDemand(edge.toId);
        // Parallel upstream sharing: if child has k incoming edges from reachable upstream parents, share evenly
        const parentEdges = inEdges[edge.toId].filter(ie =>
          D.EQUIP_DEFS[nodeMap[ie.fromId]?.type]?.role !== 'accessory' &&
          !isReturnEdge(ie.fromId, { pipe: ie.pipe, toId: edge.toId, toPortId: ie.toPortId }));
        // 備用機不分攤流量
        const splitCount = Math.max(1, parentEdges.filter(ie => !isStandby(ie.fromId)).length);
        const on = isStandby(nodeId) ? 0 : 1;
        const shareKw = on * childDemand.kw / splitCount;
        const shareLpm = on * childDemand.lpm / splitCount;
        const shareSKw = childDemand.sKw / splitCount, shareSLpm = childDemand.sLpm / splitCount;

        pipeFlowMap[edge.pipe.id] = { lpm: shareLpm, kw: shareKw, sizeLpm: shareSLpm };
        if (!edge.isSecEdge) { sKw += shareSKw; sLpm += shareSLpm; }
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

      // HX isolation (CDU / PHE): convert secondary kW into primary LPM using HX primary ΔT
      if (def.role === 'hx') {
        hxSecKw[nodeId] = secDownKw;
        hxSecLpm[nodeId] = secDownLpm;
        const priDt = Math.max(0.5, Number(n.dt) || def.defaultDt || 5);
        const priLpmFromSec = (secDownKw / (fluid.cp * priDt * (fluid.rho / 1000))) * 60;
        outKw += secDownKw;
        outLpm += priLpmFromSec;
      }

      visiting.delete(nodeId);
      nodeTotalOutKw[nodeId] = outKw;
      nodeTotalOutLpm[nodeId] = outLpm;
      nodeSize[nodeId] = { sKw: Math.max(outKw, sKw + directKw), sLpm: Math.max(outLpm, sLpm + directLpm) };
      return { kw: outKw, lpm: outLpm, ...nodeSize[nodeId] };
    }

    nodes.forEach(n => solveNodeDemand(n.id));

    // 回水管流量 = 上游設備自身流量 (末端 / 板換一次側 / 液冷架)
    pipes.forEach(p => {
      const pf = pipeFlowMap[p.id];
      const dir = pipeDir[p.id];
      if (!pf || !pf.isReturn || !dir || pipeLoop(p) === 'CW') return;
      const lpm = nodeTotalOutLpm[dir.upId] || 0;
      pipeFlowMap[p.id] = { lpm, kw: nodeTotalOutKw[dir.upId] || 0, isReturn: true };
    });

    // ── 冷卻水 CW：由主機冷凝器排熱推算流量，沿 CW 管網傳遞至水塔 / 冷卻水泵 ──
    const water = D.FLUIDS.water;
    const cwLpmByNode = {}, cwKwByNode = {}, condKwByNode = {};
    const cwUp = {}, cwDn = {};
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
        const act = Math.max(1, edges.filter(e => !isStandby(nb(e))).length);
        edges.forEach(e => {
          const v = nb(e);
          const fv = isStandby(v) ? 0 : f / act, sv = sf / act;
          const prev = pipeFlowMap[e.pipe.id] || { lpm: 0, kw: 0 };
          pipeFlowMap[e.pipe.id] = {
            lpm: prev.lpm + lpm * fv, kw: prev.kw + qCond * fv,
            sizeLpm: (prev.sizeLpm || 0) + lpm * sv * qSize / Math.max(qEvap, 1e-9),
            cwReturn: !up && hasSupply
          };
          if (qEvap <= 0) pipeFlowMap[e.pipe.id].sizeLpm = (prev.sizeLpm || 0) + sizeLpm * sv;
          const vDef = D.EQUIP_DEFS[nodeMap[v]?.type];
          if (!vDef || seen.has(v) || vDef.role === 'source') return; // 不穿越其他主機
          const acc = up ? cwUp : cwDn;
          if (!acc[v]) acc[v] = { lpm: 0, kw: 0 };
          acc[v].lpm += lpm * fv; acc[v].kw += qCond * fv;
          if (nodeMap[v].type === 'COOLING_TOWER') return;
          walk(v, up, fv, sv, new Set([...seen, v]));
        });
      };
      const sizeLpm = qSize * (1 + 1 / cop) / (water.cp * cwDt * (water.rho / 1000)) * 60;
      walk(n.id, true, 1, 1, new Set([n.id]));
      walk(n.id, false, 1, 1, new Set([n.id]));
    });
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

    // Evaluate Pipe Hydraulics
    const pipeResults = {};
    let sysWaterVolM3 = 0;

    pipes.forEach(p => {
      const dir = pipeDir[p.id];
      if (!dir) return;
      const pf = pipeFlowMap[p.id] || { lpm: 0, kw: 0 };
      const mat = D.MATERIALS[p.material] || D.MATERIALS.steel;
      const pFluid = pipeLoop(p) === 'CW' ? water : fluid;
      const chosen = p.manualDn
        ? (D.PIPE_SIZES.find(s => s.dn === Number(p.manualDn)) || selectAutoPipeSize(pf.lpm, mat.epsMm, pFluid))
        : selectAutoPipeSize(Math.max(pf.lpm, pf.sizeLpm || 0), mat.epsMm, pFluid);

      const lenM = Math.max(0, Number(p.lengthM) || 0);
      const fitPct = Math.max(0, Number(p.fittingPct ?? 25));
      const metrics = evalPipeForSize(pf.lpm, chosen, mat.epsMm, pFluid, lenM, fitPct, 0, loopFactor);
      const loopDpKpa = (metrics.oneWayDpPa * loopFactor) / 1000;
      const vs = getVelocityStatus(metrics.v, chosen.dn);
      const maxV = getMaxVelocity(chosen.dn);
      // 供回 ×2 模式下，另外畫出的回水管屬示意，不重複計入管長與水量
      const isReturn = Boolean(pf.isReturn || pf.cwReturn);
      const qtyFactor = isReturn ? (loopFactor === 2 ? 0 : 1) : loopFactor;
      metrics.volM3 *= qtyFactor / loopFactor;
      sysWaterVolM3 += metrics.volM3;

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
        isManualDn: Boolean(p.manualDn),
        v: metrics.v,
        maxV,
        Re: metrics.Re,
        f: metrics.f,
        dpPerM: metrics.dpPerM,
        oneWayDpKpa: metrics.oneWayDpPa / 1000,
        loopDpKpa,
        volM3: metrics.volM3,
        vs,
        warning: metrics.v > maxV,
        dpHigh: metrics.dpPerM > 400
      };
    });

    // ── 設備損失 = 本體內阻 + 內建閥件 (進水側用進管流速、出水側用出管流速) ──
    const TRIM = global.HF_TRIM;
    const isAcc = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.role === 'accessory';
    const isFeedReturn = (inEdge, toId) => isReturnEdge(inEdge.fromId, { pipe: inEdge.pipe, toId, toPortId: inEdge.toPortId });
    const isCwOnly = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.role !== 'source' &&
      [...inEdges[id], ...outEdges[id]].some(e => pipeLoop(e.pipe) === 'CW');
    function firstInPr(nodeId) {
      const e = isCwOnly(nodeId) ? inEdges[nodeId].find(x => pipeLoop(x.pipe) === 'CW')
        : (inEdges[nodeId] || []).find(x => !isAcc(x.fromId) && !isFeedReturn(x, nodeId));
      return e ? pipeResults[e.pipe.id] : null;
    }
    function firstOutPr(nodeId) {
      const e = isCwOnly(nodeId) ? outEdges[nodeId].find(x => pipeLoop(x.pipe) === 'CW')
        : (outEdges[nodeId] || []).find(x => !x.isSecEdge && !isAcc(x.toId) && !isReturnEdge(nodeId, x));
      return e ? pipeResults[e.pipe.id] : null;
    }
    function nodeLoss(nodeId, inPr, outPr) {
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const equip = Math.max(0, Number(n.equipDpKpa ?? def.defaultEquipDp) || 0);
      const a = inPr || outPr, b = outPr || inPr;
      const rho = (inPr || outPr) && (inPr || outPr).loopType === 'CW' ? water.rho : fluid.rho;
      // 並聯多台：閥件裝在每台設備的支管上，以單台流量之管徑/流速計
      const units = D.dutyUnits(n);
      const side = pr => {
        if (!pr) return { v: 0, dn: null };
        if (units <= 1) return { v: pr.v, dn: pr.dn };
        const mat = D.MATERIALS[pr.material] || D.MATERIALS.steel;
        const fl = pr.loopType === 'CW' ? water : fluid;
        const s = selectAutoPipeSize(pr.flowLpm / units, mat.epsMm, fl);
        return { v: evalPipeForSize(pr.flowLpm / units, s, mat.epsMm, fl, 0, 0, 0, 1).v, dn: s.dn };
      };
      const trim = TRIM.trimLoss(n, def, side(a), side(b), rho);
      return { equip, trim, trimKpa: trim.kpa, total: equip + trim.kpa };
    }
    const nodeLossInfo = {};
    nodes.forEach(n => { nodeLossInfo[n.id] = nodeLoss(n.id, firstInPr(n.id), firstOutPr(n.id)); });

    // Critical Path (Index Circuit)：一次側由熱源出發，止於板換/CDU 一次側與末端
    const criticalNodeIds = new Set();
    const criticalPipeIds = new Set();
    let bestPath = { totalKpa: 0, pipeDpKpa: 0, equipDpKpa: 0, trimDpKpa: 0, chain: [] };
    let secBestPath = { totalKpa: 0, chain: [] };

    function dfsPrimary(nodeId, inPr, accPipeKpa, accEquipKpa, accTrimKpa, chain, seen) {
      if (seen.has(nodeId)) return;
      const nextSeen = new Set(seen); nextSeen.add(nodeId);
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const chList = def.role === 'hx'
        ? []
        : outEdges[nodeId].filter(e => !e.isSecEdge && !isAcc(e.toId) && !isReturnEdge(nodeId, e));

      if (!chList.length) {
        const L = nodeLoss(nodeId, inPr, null);
        const tot = accPipeKpa + accEquipKpa + L.total;
        if (tot >= bestPath.totalKpa) {
          bestPath = {
            totalKpa: tot, pipeDpKpa: accPipeKpa,
            equipDpKpa: accEquipKpa + L.total, trimDpKpa: accTrimKpa + L.trimKpa,
            chain: [...chain, { nodeId, tag: n.tag || def.abbr, equipDpKpa: L.total, trimKpa: L.trimKpa, pipeId: null }]
          };
        }
        return;
      }
      for (const ch of chList) {
        const pr = pipeResults[ch.pipe.id];
        const L = nodeLoss(nodeId, inPr, pr);
        const step = { nodeId, tag: n.tag || def.abbr, equipDpKpa: L.total, trimKpa: L.trimKpa, pipeId: ch.pipe.id };
        dfsPrimary(ch.toId, pr, accPipeKpa + (pr ? pr.loopDpKpa : 0), accEquipKpa + L.total, accTrimKpa + L.trimKpa, [...chain, step], nextSeen);
      }
    }

    if (roots.length) {
      roots.forEach(r => dfsPrimary(r.id, firstInPr(r.id), 0, 0, 0, [], new Set()));
      bestPath.chain.forEach(st => {
        if (st.nodeId) criticalNodeIds.add(st.nodeId);
        if (st.pipeId) criticalPipeIds.add(st.pipeId);
      });
    }

    function hxSecDp(hx) {
      const def = D.EQUIP_DEFS[hx.type];
      return Math.max(0, Number(hx.secDpKpa ?? def.secDp ?? 25) || 0);
    }

    // Secondary loops critical head summary (for CDU / PHE)
    nodes.filter(n => D.EQUIP_DEFS[n.type]?.role === 'hx').forEach(hx => {
      function dfsSec(nodeId, inPr, acc, chain, seen) {
        if (seen.has(nodeId)) return;
        const ns = new Set(seen); ns.add(nodeId);
        const nd = nodeMap[nodeId];
        const chs = outEdges[nodeId].filter(e => (nodeId !== hx.id || e.isSecEdge) && !isAcc(e.toId) && !isReturnEdge(nodeId, e));
        if (!chs.length) {
          const own = nodeId === hx.id ? hxSecDp(hx) : nodeLoss(nodeId, inPr, null).total;
          const tot = acc + own;
          if (tot > secBestPath.totalKpa) secBestPath = { totalKpa: tot, chain: [...chain, nd.tag] };
          return;
        }
        chs.forEach(c => {
          const pr = pipeResults[c.pipe.id];
          const own = nodeId === hx.id ? hxSecDp(hx) : nodeLoss(nodeId, inPr, pr).total;
          dfsSec(c.toId, pr, acc + own + (pr ? pr.loopDpKpa : 0), [...chain, nd.tag], ns);
        });
      }
      dfsSec(hx.id, null, 0, [], new Set());
    });

    // ── 泵浦：經過該泵之最大路徑揚程 (上游追溯至熱源/解耦點/板換二次側，下游至末端) ──
    const isPump = id => D.EQUIP_DEFS[nodeMap[id]?.type]?.cat === 'cat_pump';
    const downMemo = {};
    function down(nodeId, inPr, seen) {
      const key = `${nodeId}|${inPr ? inPr.id : ''}`;
      if (downMemo[key] !== undefined) return downMemo[key];
      if (seen.has(nodeId)) return 0;
      const ns = new Set(seen); ns.add(nodeId);
      const n = nodeMap[nodeId];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const chs = def.role === 'hx' ? [] : outEdges[nodeId].filter(e => !e.isSecEdge && !isAcc(e.toId) && !isReturnEdge(nodeId, e));
      let best;
      if (!chs.length) best = nodeLoss(nodeId, inPr, null).total;
      else {
        best = 0;
        chs.forEach(e => {
          const pr = pipeResults[e.pipe.id];
          const tail = isPump(e.toId) ? 0 : down(e.toId, pr, ns);
          best = Math.max(best, nodeLoss(nodeId, inPr, pr).total + (pr ? pr.loopDpKpa : 0) + tail);
        });
      }
      downMemo[key] = best;
      return best;
    }
    function upVia(edge, seen) {
      const pr = pipeResults[edge.pipe.id];
      const pipeKpa = pr ? pr.loopDpKpa : 0;
      const P = nodeMap[edge.fromId];
      const pDef = D.EQUIP_DEFS[P.type] || {};
      if (seen.has(P.id)) return pipeKpa;
      if (pDef.role === 'hx' && edge.isSecEdge) return pipeKpa + hxSecDp(P);
      if (isPump(P.id)) return pipeKpa;
      const pIn = firstInPr(P.id);
      const own = nodeLoss(P.id, pIn, pr).total;
      if (pDef.role === 'source' || D.DECOUPLERS.has(P.type)) return pipeKpa + own;
      const ns = new Set(seen); ns.add(P.id);
      const parents = (inEdges[P.id] || []).filter(e => !isAcc(e.fromId) && !isFeedReturn(e, P.id));
      let up = 0;
      parents.forEach(e => { up = Math.max(up, upVia(e, ns)); });
      return pipeKpa + own + up;
    }
    // 冷卻水側：水塔 (噴頭+靜揚程) + 管路 + 閥件 + 冷凝器，遇主機/水塔即為端點
    function cwSide(nodeId, up, seen) {
      let best = 0;
      (up ? inEdges : outEdges)[nodeId].filter(e => pipeLoop(e.pipe) === 'CW').forEach(e => {
        const v = up ? e.fromId : e.toId;
        if (seen.has(v)) return;
        const pr = pipeResults[e.pipe.id];
        const nv = nodeMap[v], dv = D.EQUIP_DEFS[nv.type] || {};
        let own;
        if (dv.role === 'source') own = Math.max(0, Number(nv.condDpKpa ?? 60) || 0);
        else if (isPump(v)) own = 0;
        else {
          own = nodeLoss(v, firstInPr(v), firstOutPr(v)).total;
          if (nv.type !== 'COOLING_TOWER') own += cwSide(v, up, new Set([...seen, v]));
        }
        best = Math.max(best, (pr ? pr.loopDpKpa : 0) + own);
      });
      return best;
    }
    const pumpDuty = {};
    nodes.filter(n => isPump(n.id)).forEach(n => {
      const def = D.EQUIP_DEFS[n.type];
      const ins = (inEdges[n.id] || []).filter(e => !isAcc(e.fromId) && !isFeedReturn(e, n.id));
      let pathKpa = 0;
      if (isCwOnly(n.id)) {
        const seen = new Set([n.id]);
        pathKpa = cwSide(n.id, true, seen) + nodeLoss(n.id, firstInPr(n.id), firstOutPr(n.id)).total + cwSide(n.id, false, seen);
      } else if (!ins.length) pathKpa = down(n.id, null, new Set());
      ins.forEach(e => {
        pathKpa = Math.max(pathKpa, upVia(e, new Set([n.id])) + down(n.id, pipeResults[e.pipe.id], new Set()));
      });
      const autoHeadKpa = pathKpa * 1.15;
      const manualM = Number(n.headM) > 0 ? Number(n.headM) : null;
      const pFluid = (firstInPr(n.id) || firstOutPr(n.id))?.loopType === 'CW' ? water : fluid;
      const headKpa = manualM ? manualM * pFluid.rho * 9.80665 / 1000 : autoHeadKpa;
      const headM = headKpa / (pFluid.rho * 9.80665 / 1000);
      const duty = Math.max(1, Math.round(Number(n.qty) || 1));
      const totalLpm = nodeTotalOutLpm[n.id] || 0;
      const perLpm = totalLpm / duty;
      const eta = Math.min(0.92, Math.max(0.3, Number(n.eta) || def.eta || 0.75));
      const shaftKw = (perLpm / 60 / 1000) * (headKpa * 1000) / eta / 1000;
      const motorKw = D.IEC_MOTORS.find(m => m >= shaftKw * 1.15) || D.IEC_MOTORS[D.IEC_MOTORS.length - 1];
      pumpDuty[n.id] = {
        pathKpa, autoHeadKpa, headKpa, headM, isManual: Boolean(manualM),
        duty, standby: Math.max(0, Math.round(Number(n.standby) || 0)),
        totalLpm, perLpm, eta, shaftKw, motorKw
      };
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

    // ── 熱源細部：負載、COP 耗電、低 ΔT 檢核、冷凝排熱 ──
    const sourceInfo = {};
    let plantKwe = 0;
    roots.forEach(r => {
      const def = D.EQUIP_DEFS[r.type] || {};
      if (def.role !== 'source') return;
      const loadKw = (nodeTotalOutKw[r.id] || 0) * diversity;
      const cop = def.cop ? Math.max(1, Number(r.cop) || def.cop) : null;
      const kwe = cop ? loadKw / cop : 0;
      plantKwe += kwe;
      const capRt = Number(r.capRt) > 0 ? Number(r.capRt) : null;
      const designDt = Math.max(0.5, Number(r.dt) || def.defaultDt || 5);
      const t = temps[r.id] || {};
      const actualDt = (t.ret != null && t.sup != null) ? t.ret - t.sup : null;
      sourceInfo[r.id] = {
        loadKw, loadRt: loadKw / 3.51685, units: D.dutyUnits(r), standby: D.standbyUnits(r),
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

    const connectedGrossKw = roots.reduce((s, r) => s + (nodeTotalOutKw[r.id] || 0), 0);
    const connectedGrossLpm = roots.reduce((s, r) => s + (nodeTotalOutLpm[r.id] || 0), 0);
    const totalTerminalKw = Object.values(ownKw).reduce((s, v) => s + v, 0);
    const designKw = connectedGrossKw * diversity;
    const designLpm = connectedGrossLpm * diversity;
    const designRt = designKw / 3.51685;
    const grossRt = connectedGrossKw / 3.51685;

    const designHeadKpa = bestPath.totalKpa * 1.15;
    const designHeadM = designHeadKpa / (fluid.rho * 9.80665 / 1000);
    const pumpShaftKw = ((designLpm / 60 / 1000) * (designHeadKpa * 1000)) / (0.75 * 0.92 * 1000);

    const redMap = { '1+1': [1, 1], '2+1': [2, 1], '3+1': [3, 1], '2+0': [2, 0] };
    const [dutyN, standbyN] = redMap[inputState.redundancy] || [2, 1];
    const unitChillerRt = roundChillerRt(designRt / dutyN);
    const flowPerPumpLpm = designLpm / dutyN;
    const recMotorKw = D.IEC_MOTORS.find(m => m >= (pumpShaftKw / dutyN) * 1.15) || D.IEC_MOTORS[D.IEC_MOTORS.length - 1];

    const orphanIds = nodes.filter(n => D.EQUIP_DEFS[n.type]?.role === 'accessory'
      ? !(inEdges[n.id].length + outEdges[n.id].length)
      : (!reachable.has(n.id) && !cwUp[n.id] && !cwDn[n.id])).map(n => n.id);
    const orphanCount = orphanIds.length;
    const lowDtCount = Object.values(sourceInfo).filter(s => s.lowDt).length;

    return {
      fluid, nodeMap, pipeDir, outEdges, inEdges,
      ownKw, nodeTotalOutKw, nodeTotalOutLpm, hxSecKw, hxSecLpm,
      pipeResults, criticalNodeIds, criticalPipeIds, bestPath, secBestPath,
      totalTerminalKw, connectedGrossKw, connectedGrossLpm,
      designKw, designLpm, designRt, grossRt,
      designHeadKpa, designHeadM, pumpShaftKw,
      dutyN, standbyN, unitChillerRt, flowPerPumpLpm, recMotorKw,
      sysWaterVolM3, orphanCount, orphanIds, lowDtCount,
      nodeLossInfo, pumpDuty, temps, sourceInfo, tankInfo, plantKwe,
      cwLpmByNode, cwKwByNode, condKwByNode,
      overloadCount: Object.values(pipeResults).filter(p => p.warning).length,
      dpHighCount: Object.values(pipeResults).filter(p => p.dpHigh).length
    };
  }

  // Built-in Automated Engineering Test Suite (GPT Test Cases A - E)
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
        expected: '240 kW, 主幹流量 = 兩支路之和 (~689.4 LPM)',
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

    return cases;
  }

  global.HF_HYD = {
    getMaxVelocity,
    getVelocityStatus,
    getPipeStroke,
    evalPipeForSize,
    selectAutoPipeSize,
    validateConnection,
    solveNetwork,
    runBuiltInTests
  };
})(typeof window !== 'undefined' ? window : globalThis);
