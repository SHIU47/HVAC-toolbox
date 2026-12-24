'use strict';

// ============================================================
// CoolingTowerEngine — evaporative cooling tower physics
// Depends on: engines_core.js
// Reference: ASHRAE 2020 HVAC Systems & Equipment Chapter 40
// ============================================================
function _t(key, params, fallback) {
  if (typeof I18N !== 'undefined' && typeof I18N.t === 'function') {
    return I18N.t(key, params);
  }
  if (fallback && params) {
    return fallback.replace(/\{(\w+)\}/g, (_, k) => (k in params ? params[k] : `{${k}}`));
  }
  return fallback || key;
}

const CoolingTowerEngine = {

  /**
   * CT leaving water temperature (cold water basin temperature).
   * T_cws = WB + Approach  (core physics identity)
   */
  calcLeavingWaterTemp(wb_c, approach_c) {
    return wb_c + approach_c;
  },

  /**
   * CT Range = T_cwr (hot) - T_cws (cold) — temperature drop across tower.
   * Range = Q_reject / (m_dot × Cp)
   * Typical range: 5-8°C for HVAC towers
   */
  calcRange(q_reject_kw, flow_lps, cp_kj_kg_c = 4.187) {
    if (flow_lps <= 0) return 0;
    return q_reject_kw / (flow_lps * cp_kj_kg_c);
  },

  /**
   * Design condenser water entering temp for chiller sizing.
   * T_cewt = WB + Approach  (same as leaving water temp from tower)
   */
  calcCondenserEnteringTemp(wb_c, approach_c) {
    return wb_c + approach_c;
  },



  /**
   * CT fan power using affinity laws with static-head base.
   * VFD: P = P_rated × (0.10 + 0.90 × speed³)
   * Two-speed: full / 12.5%
   * Single-speed: fixed full power
   *
   * @param {Array}  devices    - CT device array [{qty_running, fan_kw_fc, fan_kw_dx, fan_control}]
   * @param {number} plr_ct     - Tower load fraction (0–1)
   * @param {boolean} is_fc     - True = use fan_kw_fc (reduced fan load in FC)
   * @param {number} [min_speed=0.20] - VFD minimum turndown speed floor (季節性下限，
   *   由呼叫端傳入 FreeCoolingEngine.getCtFanMinSpeed()；未傳入時退回舊版固定值 0.20)
   */
  calcFanPower(devices, plr_ct, is_fc, min_speed = 0.20) {
    const fan_key = is_fc ? 'fan_kw_fc' : 'fan_kw_dx';

    return (devices ?? []).reduce((sum, d) => {
      const n  = d.qty_running ?? d.qty_total ?? 1;
      const fw = d[fan_key] ?? 0;
      const ctrl = d.fan_control ?? 'vfd';

      // V11-B1：傳入的 plr_ct 是「相對設計負載」的比例；乘上設計點設備負載率（design_plr ≤ 1），
      //   換算成相對「運轉中設備容量」的比例，設備選得越大，風扇轉速越低
      const dPlr = (typeof d.design_plr === 'number' && d.design_plr > 0) ? Math.min(1, d.design_plr) : 1;
      let effPlr = plr_ct * dPlr;
      if (d.run_mode === 'share' && d.qty_total && d.qty_running && d.qty_running === d.qty_total) {
        const sizingEng = (typeof window !== 'undefined' && window.SizingEngine) || (typeof global !== 'undefined' && global.SizingEngine) || (typeof SizingEngine !== 'undefined' ? SizingEngine : null);
        const designRunning = sizingEng ? sizingEng.runningQty(d.qty_total, d.redundancy || 'N+1') : Math.max(1, d.qty_total - 1);
        if (designRunning < d.qty_running) {
          // V12.2 C4：保留 dPlr（設計點相對運轉台數負載率），避免 share 多開一台反比 standby 更耗電
          effPlr = plr_ct * dPlr * (designRunning / d.qty_running);
        }
      }
      const speed = Math.max(min_speed, Math.min(1.0, effPlr));

      if (ctrl === 'single_speed') return sum + n * fw;
      if (ctrl === 'two_speed')    return sum + n * fw * (speed >= 0.6 ? 1.0 : 0.125);
      return sum + n * fw * (0.10 + 0.90 * Math.pow(speed, 3));
    }, 0);
  },

  /**
   * [V7-P6] 設計工況降額容量 — 冷卻水塔型錄 heat_rejection_kw 是 CTI 標準額定濕球溫
   * （ct_standard_rating_wb_c，78°F≈25.6°C）下的容量。設計地點夏季 WB 高於標準額定
   * 濕球溫時（台灣多數城市皆是），同一台塔實際散熱能力會下降，選型須用降額後容量。
   * @param {object} spec        - 型錄規格（含 heat_rejection_kw）
   * @param {number} wb_design   - 設計濕球溫 (°C)
   * @returns {{ derated_kw, nominal_kw, derate_factor }}
   */
  deratedCapacityKW(spec, wb_design) {
    const nominal_kw = spec?.heat_rejection_kw ?? 0;
    if (nominal_kw <= 0) return { derated_kw: 0, nominal_kw: 0, derate_factor: 1.0 };
    // V11 Phase 3：已核對型號帶有選型報告的額定濕球溫（spec.rated_wb_c），以其為降額基準；
    //   舊型錄沒有此欄位，沿用 CTI 標準額定 WB。
    const std_wb    = (typeof spec?.rated_wb_c === 'number' && isFinite(spec.rated_wb_c)) ? spec.rated_wb_c : A('ct_standard_rating_wb_c');
    const pct_per_c = A('ct_rerate_pct_per_c_above_std');
    const factor = Math.max(0.5, 1 - (pct_per_c / 100) * Math.max(0, (wb_design ?? std_wb) - std_wb));
    return { derated_kw: nominal_kw * factor, nominal_kw, derate_factor: factor };
  },

  /**
   * Validate CT operating parameters.
   * Returns array of warning objects with ASHRAE-based limits.
   */
  validate(t_cws_c, t_cwr_c, wb_c) {
    const warnings = [];
    const approach = t_cws_c - wb_c;
    const range    = t_cwr_c - t_cws_c;

    // Approach limits (evaporative CT physical constraints)
    if (approach < 1.5) {
      warnings.push({ code: 'CT_APPROACH_PHYSICALLY_IMPOSSIBLE', severity: 'critical',
        value: approach.toFixed(1),
        message: _t('warn.CT_APPROACH_PHYSICALLY_IMPOSSIBLE', { approach: approach.toFixed(1) },
          `冷卻水塔接近溫差 ${approach.toFixed(1)}°C < 1.5°C，違反物理限制 (T_cws 不能接近 WB)`) });
    } else if (approach < 3.0) {
      warnings.push({ code: 'CT_APPROACH_LOW', severity: 'warning',
        value: approach.toFixed(1),
        message: _t('warn.CT_APPROACH_LOW', { approach: approach.toFixed(1) },
          `冷卻水塔接近溫差 ${approach.toFixed(1)}°C 偏低，需要超大散熱面積，建議 ≥ 3.5°C`) });
    } else if (approach > 9.0) {
      warnings.push({ code: 'CT_APPROACH_HIGH', severity: 'warning',
        value: approach.toFixed(1),
        message: _t('warn.CT_APPROACH_HIGH', { approach: approach.toFixed(1) },
          `冷卻水塔接近溫差 ${approach.toFixed(1)}°C 偏高，顯示冷卻塔面積過小或風機轉速不足`) });
    }

    // Range limits (ASHRAE typical: 5-8°C)
    if (range < 2.0) {
      warnings.push({ code: 'CT_RANGE_LOW', severity: 'warning',
        value: range.toFixed(1),
        message: _t('warn.CT_RANGE_LOW', { range: range.toFixed(1) },
          `冷卻水塔溫差 (Range) ${range.toFixed(1)}°C 過低，散熱水流量可能過大或冷卻負載過輕`) });
    } else if (range > 14.0) {
      warnings.push({ code: 'CT_RANGE_HIGH', severity: 'critical',
        value: range.toFixed(1),
        message: _t('warn.CT_RANGE_HIGH', { range: range.toFixed(1) },
          `冷卻水塔溫差 (Range) ${range.toFixed(1)}°C 過高，冷卻塔散熱容量嚴重不足`) });
    }

    return warnings;
  }
};

// ============================================================
// HeatRejectionFanEngine (V13.2) — 維持目標出水溫所需的排熱風扇轉速
// 逆流 ε-NTU；水塔以飽和空氣焓差（Merkel）、乾冷器以乾球溫差為驅動力。
// 做法：先由「設計基準點 100% 轉速剛好滿足」求出 UA，再反推其他外氣條件下的轉速。
// ============================================================
const HeatRejectionFanEngine = {
  _cache: new Map(),

  /** 飽和空氣焓 (kJ/kg 乾空氣)，海平面 */
  satEnthalpy(t) {
    const p = 0.61078 * Math.exp(17.27 * t / (t + 237.3));
    const W = 0.622 * p / (101.325 - p);
    return 1.006 * t + W * (2501 + 1.86 * t);
  },

  _eps(ntu, r) {
    if (Math.abs(1 - r) < 1e-6) return ntu / (1 + ntu);
    const e = Math.exp(-ntu * (1 - r));
    return (1 - e) / (1 - r * e);
  },

  /** 以設計熱量＝1 正規化。pot 為驅動位能（焓或溫度）；airCap1 為 100% 轉速的空氣側熱容量 */
  _solve(pot, ref, op, airCap1, exp) {
    const wRef = 1 / (pot(ref.tIn) - pot(ref.tOut));
    const w = 1 / (pot(op.tIn) - pot(op.tOut));
    const cMin0 = Math.min(airCap1, wRef), r0 = cMin0 / Math.max(airCap1, wRef);
    const e0 = 1 / (cMin0 * (pot(ref.tIn) - pot(ref.tAir)));
    if (!(e0 > 0 && e0 < 1)) return 1;
    const ua = cMin0 * (Math.abs(1 - r0) < 1e-6 ? e0 / (1 - e0) : Math.log((1 - e0 * r0) / (1 - e0)) / (1 - r0));
    const dPot = pot(op.tIn) - pot(op.tAir);
    const heat = (s) => {
      const a = airCap1 * s, cMin = Math.min(a, w);
      return this._eps(ua * Math.pow(s, exp) / cMin, cMin / Math.max(a, w)) * cMin * dPot;
    };
    if (!(heat(1) > 1)) return 1;
    let lo = 0.01, hi = 1;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (heat(m) < 1) lo = m; else hi = m; }
    return hi;
  },

  _memo(key, fn) {
    if (this._cache.has(key)) return this._cache.get(key);
    if (this._cache.size > 50000) this._cache.clear();
    const v = fn();
    this._cache.set(key, v);
    return v;
  },

  /** 蒸發式水塔。ref / op：{ tIn, tOut, tAir(濕球) }；closed＝密閉式（盤管）；回傳 0–1 轉速比（未套用最低轉速） */
  wetSpeed(ref, op, closed) {
    const pre = closed ? 'evap_tower_' : 'open_tower_';   // V13.3 P1：開式填料塔與閉式塔分開校正
    const ratio = A(pre + 'air_capacity_ratio'), exp = A(pre + 'ua_speed_exp');
    return this._memo(['w', ratio, exp, ref.tIn, ref.tOut, ref.tAir, op.tIn, op.tOut, op.tAir].join('|'), () => {
      const h = (t) => this.satEnthalpy(t);
      return this._solve(h, ref, op, ratio / (h(ref.tIn) - h(ref.tOut)), exp);
    });
  },

  /** 乾冷器／絕熱塔。tAir 為進風乾球（絕熱塔濕模式用噴霧後溫度） */
  drySpeed(ref, op) {
    const exp = A('dry_cooler_ua_speed_exp');
    // 空氣溫升不可超過進水與進風溫差，溫差小時縮到 80%
    const dtAir = Math.min(A('adiabatic_coil_air_dt_k'), 0.8 * (ref.tIn - ref.tAir));
    return this._memo(['d', dtAir, exp, ref.tIn, ref.tOut, ref.tAir, op.tIn, op.tOut, op.tAir].join('|'), () =>
      this._solve((t) => t, ref, op, 1 / dtAir, exp));
  }
};

if (typeof window !== 'undefined') window.HeatRejectionFanEngine = HeatRejectionFanEngine;
if (typeof global !== 'undefined') global.HeatRejectionFanEngine = HeatRejectionFanEngine;
if (typeof window !== 'undefined') window.CoolingTowerEngine = CoolingTowerEngine;
if (typeof global !== 'undefined') global.CoolingTowerEngine = CoolingTowerEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = CoolingTowerEngine;
