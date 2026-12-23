// ── 管徑估算引擎（V1.9c V6：移除寫死門檻，缺流速／摩阻／流體物性時不計算）──
// 依據：Q [kW] = 1.163 × V [m³/h] × ΔT [K]（純水 20°C 近似）；
// 壓降採 Darcy-Weisbach（Swamee-Jain 摩擦係數）。
(function (root) {
  'use strict';

  // 標準鋼管內徑近似表（Sch 40 / 常用公稱管徑 mm）
  const STD_PIPES = [
    { dnMm: 25,  idMm: 26.6 },
    { dnMm: 32,  idMm: 35.1 },
    { dnMm: 40,  idMm: 40.9 },
    { dnMm: 50,  idMm: 52.5 },
    { dnMm: 65,  idMm: 62.7 },
    { dnMm: 80,  idMm: 77.9 },
    { dnMm: 100, idMm: 102.3 },
    { dnMm: 125, idMm: 128.2 },
    { dnMm: 150, idMm: 154.1 },
    { dnMm: 200, idMm: 202.7 },
    { dnMm: 250, idMm: 254.5 },
    { dnMm: 300, idMm: 304.8 },
    { dnMm: 350, idMm: 333.4 },
    { dnMm: 400, idMm: 381.0 },
    { dnMm: 450, idMm: 428.7 },
    { dnMm: 500, idMm: 477.8 },
    { dnMm: 600, idMm: 574.6 },
  ];

  const ROUGHNESS_M = 0.000045; // 碳鋼管絕對粗糙度 0.045 mm
  const RHO = 998;              // kg/m³
  const NU = 1.004e-6;          // m²/s (20°C 水運動黏度)

  function flowFromKw(kw, deltaT = 10) {
    const q = Number(kw) || 0;
    const dt = Number(deltaT) > 0 ? Number(deltaT) : 10;
    return q > 0 ? q / (1.163 * dt) : 0;
  }

  // C5：支援水與二元醇（如 PG25），以及依管徑分級的流速上限；流體物性缺值時回傳 ok: false
  function calcHydraulics(flowM3h, idMm, fluidProps) {
    const rho = Number(fluidProps?.rhoKgM3) || RHO;
    const nu = Number(fluidProps?.nuM2s) || NU;
    const qM3s = Math.max(0, Number(flowM3h) || 0) / 3600;
    const dM = (Number(idMm) || 50) / 1000;
    const area = Math.PI * (dM * dM) / 4;
    const v = area > 0 ? qM3s / area : 0;
    const re = (v * dM) / nu;
    let f = 0.02;
    if (re > 4000) {
      const term = Math.log10(ROUGHNESS_M / (3.7 * dM) + 5.74 / Math.pow(re, 0.9));
      f = 0.25 / (term * term);
    } else if (re > 0) {
      f = 64 / re;
    }
    const paPerM = dM > 0 ? f * (rho * v * v) / (2 * dM) : 0;
    return { velocityMs: v, frictionPaM: paPerM, reynolds: re };
  }

  function maxVelocityForDn(dnMm, velocityTiers, fallbackMaxV) {
    if (Array.isArray(velocityTiers) && velocityTiers.length) {
      for (const tier of velocityTiers) {
        if (tier.maxDnMm == null || dnMm < tier.maxDnMm) {
          if (Number(tier.maxVelocityMs) > 0) return Number(tier.maxVelocityMs);
        }
      }
    }
    return Number(fallbackMaxV) > 0 ? Number(fallbackMaxV) : null;
  }

  function sizeByFlow(flowM3h, opts) {
    const o = opts || {};
    const fluid = String(o.fluid || 'water').toLowerCase();
    const fp = o.fluidProps || null;
    if (fluid !== 'water' && (!(Number(fp?.nuM2s) > 0) || !(Number(fp?.rhoKgM3) > 0))) {
      return { ok: false, dnMm: null, idMm: null, flowM3h: +((Number(flowM3h) || 0).toFixed(2)), velocityMs: null, frictionPaM: null, warning: `⚠ 缺 ${fluid.toUpperCase()} 物性（黏度／密度），無法計算管徑與壓降` };
    }
    const maxPaM = Number(o.maxFrictionPaM) > 0 ? Number(o.maxFrictionPaM) : null;
    const hasVelLimit = (Array.isArray(o.velocityTiers) && o.velocityTiers.length > 0) || (Number(o.maxVelocityMs) > 0);
    if (!maxPaM || !hasVelLimit) {
      return { ok: false, dnMm: null, idMm: null, flowM3h: +((Number(flowM3h) || 0).toFixed(2)), velocityMs: null, frictionPaM: null, warning: '⚠ 缺最大比摩阻或流速上限（請由準則範本提供）' };
    }
    const flow = Math.max(0, Number(flowM3h) || 0);
    if (flow <= 0) {
      const p = STD_PIPES[0];
      return { ok: true, dnMm: p.dnMm, idMm: p.idMm, flowM3h: 0, velocityMs: 0, frictionPaM: 0, overLimit: false };
    }
    for (const p of STD_PIPES) {
      const h = calcHydraulics(flow, p.idMm, fp);
      const maxV = maxVelocityForDn(p.dnMm, o.velocityTiers, o.maxVelocityMs);
      if (maxV && h.velocityMs <= maxV && h.frictionPaM <= maxPaM) {
        return {
          ok: true,
          dnMm: p.dnMm,
          idMm: p.idMm,
          flowM3h: +flow.toFixed(2),
          velocityMs: +h.velocityMs.toFixed(2),
          frictionPaM: +h.frictionPaM.toFixed(1),
          overLimit: false,
        };
      }
    }
    const last = STD_PIPES[STD_PIPES.length - 1];
    const h = calcHydraulics(flow, last.idMm, fp);
    return {
      ok: true,
      dnMm: last.dnMm,
      idMm: last.idMm,
      flowM3h: +flow.toFixed(2),
      velocityMs: +h.velocityMs.toFixed(2),
      frictionPaM: +h.frictionPaM.toFixed(1),
      overLimit: true,
    };
  }

  function sizeByLoad(kw, deltaT = 10, opts) {
    const o = opts || {};
    const fluid = String(o.fluid || 'water').toLowerCase();
    const fp = o.fluidProps || null;
    if (fluid !== 'water' && (!(Number(fp?.cpKjKgK) > 0) || !(Number(fp?.rhoKgM3) > 0) || !(Number(fp?.nuM2s) > 0))) {
      return { ok: false, dnMm: null, idMm: null, flowM3h: null, velocityMs: null, frictionPaM: null, warning: `⚠ 缺 ${fluid.toUpperCase()} 物性（黏度／密度／比熱），無法計算管徑與壓降` };
    }
    const q = Number(kw) || 0;
    const dt = Number(deltaT) > 0 ? Number(deltaT) : 10;
    const flow = fluid === 'water'
      ? flowFromKw(q, dt)
      : (q > 0 ? (q * 3600) / (Number(fp.rhoKgM3) * Number(fp.cpKjKgK) * dt) : 0);
    return sizeByFlow(flow, o);
  }

  const PipeSizing = {
    STD_PIPES,
    flowFromKw,
    calcHydraulics,
    sizeByFlow,
    sizeByLoad,
  };

  root.PipeSizing = PipeSizing;
  if (typeof module !== 'undefined' && module.exports) module.exports = PipeSizing;
})(typeof window !== 'undefined' ? window : globalThis);
