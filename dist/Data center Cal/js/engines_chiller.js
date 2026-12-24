'use strict';

// ============================================================
// ChillerEngine — isolated chiller thermodynamics
// Depends on: engines_core.js (AHRI_PRESETS, biQuad, quadPoly, clamp)
// ASHRAE 90.1 / AHRI 550/590 reference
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

const ChillerEngine = {

  // Compressor type → minimum stable PLR (ASHRAE 90.1 Table G3.1.3.2)
  MIN_PLR: {
    centrifugal: 0.20,
    magnetic_bearing: 0.10,
    screw: 0.12,
    scroll: 0.10,
    default: 0.15
  },

  // COP physical ceiling (2nd Law + VFD/oil-pump/control losses; runtime reads ASSUMPTIONS.chiller_cop_max)
  COP_MAX: 10.5,

  // R6 P0-C2: 蒸發溫度受壓縮機吸氣壓力 (MOP) 限制，供水高於 max(額定, chiller_evap_temp_cap_c) 不再獲得增益；
  // 理想 Carnot 比值再乘阻尼（氣冷含 ~25% 冷凝風扇與固定損耗，不隨揚程等比變化）
  carnotLiftFactor(T_chws, T_cond_in, is_air_cooled, ref) {
    const t_chws_eff = Math.min(T_chws, Math.max(ref.t_chws, A('chiller_evap_temp_cap_c')));
    const Te  = (x) => x - A('chiller_evap_approach_k') + 273.15;
    const off = is_air_cooled ? A('chiller_cond_offset_air_k') : A('chiller_cond_offset_water_k');
    const Tc  = (x, te) => Math.max(x + off + 273.15, te + A('chiller_min_lift_k'));
    const cop = (tchws, tcond) => { const te = Te(tchws); const tc = Tc(tcond, te); return te / (tc - te); };
    const rawRatio = cop(t_chws_eff, T_cond_in) / cop(ref.t_chws, ref.t_cond);
    const damp = is_air_cooled ? A('chiller_carnot_damp_air') : A('chiller_carnot_damp_water');
    const f = 1.0 + (rawRatio - 1.0) * damp;
    return clamp(f, 0.45, A('chiller_lift_factor_max'));
  },

  /**
   * Compute chiller electrical power at given operating conditions.
   * Replaces legacy CoolingEngine.calcChillerPower with modular form.
   *
   * @param {number} Q_load       - Required cooling load (kW)
   * @param {Array}  chillers     - Array of chiller config objects
   * @param {number} T_chws       - Chilled water supply temperature (°C)
   * @param {number} T_cewt       - Condenser entering water temperature (°C), or OAT for air-cooled
   * @param {number} db_c         - Outdoor drybulb (°C), for air-cooled COP
   * @returns {{ power_kw, PLR, cop_actual, available_kw, warnings[] }}
   */
  calcPower(Q_load, chillers, T_chws, T_cewt, db_c) {
    if (!chillers?.length || Q_load <= 0)
      return { power_kw: 0, PLR: 0, cop_actual: Infinity, available_kw: 0, warnings: [] };

    const warnings = [];
    let total_available = 0;
    let total_rated_eir = 0;
    let weighted_c1 = 0, weighted_c2 = 0, weighted_c3 = 0;
    let total_fplr_weight = 0;
    let min_plr_effective = this.MIN_PLR.default;

    for (const ch of chillers) {
      const n   = ch.qty_running ?? ch.qty_total ?? 1;
      const cap = ch.cooling_capacity_kw ?? 0;
      const cop = ch.cop_design ?? 5.0;
      const curve = ch.cop_curve ?? { type: 'fixed' };
      const is_air_cooled = (ch.chiller_type === 'air_cooled');
      const T_cond = is_air_cooled ? db_c : T_cewt;

      // Minimum PLR by compressor type
      const cat = (ch.category ?? '').toLowerCase();
      const ch_min_plr = cat.includes('centrifugal') ? this.MIN_PLR.centrifugal
                       : cat.includes('mag')         ? this.MIN_PLR.magnetic_bearing
                       : cat.includes('screw')       ? this.MIN_PLR.screw
                       : cat.includes('scroll')      ? this.MIN_PLR.scroll
                       : this.MIN_PLR.default;
      min_plr_effective = Math.max(min_plr_effective, ch_min_plr);

      let CapFT = 1.0, EIR_FT = 1.0;
      let current_fplr = null;

      const is_air_curve = curve.preset?.startsWith('air_cooled_');
      if (is_air_cooled && curve.type === 'ahri_biquadratic' && !is_air_curve) {
        warnings.push({ code: 'AIR_COOLED_CURVE_MISMATCH', severity: 'warning',
          message: _t('warn.AIR_COOLED_CURVE_MISMATCH', { preset: curve.preset ?? '' },
            `氣冷式冰機套用水冷式 AHRI 曲線 (${curve.preset ?? ''})，建議改用 air_cooled_screw, air_cooled_vfd_centrifugal 或 fixed/custom_poly`) });
      }

      // R6 P0-C2: 曲線一律以機型自身額定點 (t_chws_design, t_cewt_design) 歸一化，
      // 保證額定工況、PLR=1 時 COP 精確等於型錄 cop_design（避免 20°C 額定機型重複吃 7→20°C 增益）
      const t_chws_ref = ch.t_chws_design ?? ch.t_chws_c ?? 7.0;
      const t_cond_ref = ch.t_cewt_design_c ?? (is_air_cooled ? 35.0 : 30.0);
      const partLoadFallback = is_air_cooled ? [0.12, 0.68, 0.20] : [0.06, 0.70, 0.24];
      const evalNormalizedCurve = (coefs, defaultTRange, defaultCRange) => {
        const [T_lo, T_hi] = coefs.t_chws_range ?? defaultTRange;
        const [C_lo, C_hi] = coefs.t_cewt_range ?? defaultCRange;
        const T_c = clamp(T_chws, T_lo, T_hi);
        const C_c = clamp(T_cond, C_lo, C_hi);
        const T_ref_c = clamp(t_chws_ref, T_lo, T_hi);
        const C_ref_c = clamp(t_cond_ref, C_lo, C_hi);
        const normCap = Math.max(0.2, biQuad(coefs.CapFT,  T_ref_c, C_ref_c));
        const normEir = Math.max(0.2, biQuad(coefs.EIR_FT, T_ref_c, C_ref_c));
        CapFT  = clamp(biQuad(coefs.CapFT,  T_c, C_c) / normCap, 0.4, 1.6);
        EIR_FT = clamp(biQuad(coefs.EIR_FT, T_c, C_c) / normEir, 0.4, 2.0);
        return { T_c, C_c, T_lo, T_hi, C_lo, C_hi, ref: { t_chws: T_ref_c, t_cond: C_ref_c } };
      };

      if (curve.type === 'ahri_biquadratic') {
        const coefs = AHRI_PRESETS[curve.preset] ?? curve.coef_override;
        if (coefs) {
          const { T_c, C_c, T_lo, T_hi, C_lo, C_hi } = evalNormalizedCurve(coefs, [4, 14], [18, 42]);
          const trueRef = { t_chws: t_chws_ref, t_cond: t_cond_ref };
          // V13.1 F1: 以未截斷之真實額定點作為 Carnot 外推基準，避免 20°C 額定高溫機重複吃 14→20°C 增益
          const T_modeled = (t_chws_ref > T_hi && T_chws > T_hi) ? t_chws_ref
                          : ((t_chws_ref < T_lo && T_chws < T_lo) ? t_chws_ref : T_c);
          const C_modeled = (t_cond_ref > C_hi && T_cond > C_hi) ? t_cond_ref
                          : ((t_cond_ref < C_lo && T_cond < C_lo) ? t_cond_ref : C_c);
          if (T_chws !== T_c || T_cond !== C_c) {
            warnings.push({ code: 'CHILLER_OUT_OF_RANGE', severity: 'info',
              message: _t('warn.CHILLER_OUT_OF_RANGE', { chws: T_chws.toFixed(1), tLo: T_lo, tHi: T_hi, cond: T_cond.toFixed(1), cLo: C_lo, cHi: C_hi },
                `冰機工況超出曲線範圍：CHWS ${T_chws.toFixed(1)}°C [${T_lo}-${T_hi}], CEWT/DB ${T_cond.toFixed(1)}°C [${C_lo}-${C_hi}]，已截斷至邊界值計算`) });
            const liftModeled = ChillerEngine.carnotLiftFactor(T_modeled, C_modeled, is_air_cooled, trueRef);
            const liftActual  = ChillerEngine.carnotLiftFactor(T_chws, T_cond, is_air_cooled, trueRef);
            EIR_FT = clamp(EIR_FT * (liftModeled / liftActual), 0.4, 3.0);
          }
          // V13.1 F1: 高溫額定機型套用 7°C 曲線斜率時，以最小揚程保護後之 Carnot 增益作為 EIR_FT 下限
          if (t_chws_ref > T_hi) {
            const minEirFromCarnot = 1.0 / ChillerEngine.carnotLiftFactor(T_chws, T_cond, is_air_cooled, trueRef);
            EIR_FT = Math.max(EIR_FT, minEirFromCarnot);
          }
          current_fplr = coefs.EIR_FPLR;
        }
      } else if (curve.type === 'custom_poly') {
        const { a, b, c = 0 } = curve.coef;
        const cop_t = Math.max(1.0, a + b * T_cond + c * T_cond * T_cond);
        EIR_FT = cop / cop_t;
        current_fplr = partLoadFallback;
      } else {
        // type === 'fixed' 或預設：對映至對應壓縮機型式、以機型額定點歸一化之 AHRI 曲線與真實部分負載曲線
        // R7-0c: 水冷螺旋機 (screw) 應對映至 screw_standard 而非 centrifugal_standard
        const presetKey = is_air_cooled
          ? ((cat.includes('centrifugal') || cat.includes('mag')) ? 'air_cooled_vfd_centrifugal' : 'air_cooled_screw')
          : (cat.includes('screw') ? 'screw_standard' : ((cat.includes('mag') || cat.includes('higheff')) ? 'centrifugal_higheff' : 'centrifugal_standard'));
        const coefs = AHRI_PRESETS[presetKey];
        if (coefs) {
          // KNOWN: 超出 t_chws_range 時截斷，偏保守
          evalNormalizedCurve(coefs, [4, 22], [15, 48]);
          current_fplr = is_air_cooled ? partLoadFallback : coefs.EIR_FPLR;
        } else {
          CapFT  = 1.0;
          EIR_FT = 1.0 / ChillerEngine.carnotLiftFactor(T_chws, T_cond, is_air_cooled, { t_chws: t_chws_ref, t_cond: t_cond_ref });
          current_fplr = partLoadFallback;
        }
      }

      total_available += n * cap * CapFT;
      total_rated_eir += (n * cap / cop) * CapFT * EIR_FT; // A-4 fix: 加入 CapFT 修正因子（ASHRAE 90.1 標準公式）

      if (current_fplr) {
        const w = n * cap;
        weighted_c1 += w * current_fplr[0];
        weighted_c2 += w * current_fplr[1];
        weighted_c3 += w * current_fplr[2];
        total_fplr_weight += w;
      }
    }

    const PLR_raw = total_available > 0 ? Q_load / total_available : 1.0;
    const PLR = Math.min(1.0, PLR_raw);

    if (PLR_raw > 1.02) {
      warnings.push({ code: 'CHILLER_CAPACITY_DEFICIT', severity: 'critical',
        required_kw: Q_load, available_kw: total_available,
        deficit_kw: Q_load - total_available,
        message: _t('warn.CHILLER_CAPACITY_DEFICIT', { req: Q_load.toFixed(0), avail: total_available.toFixed(0), deficit: (Q_load - total_available).toFixed(0) },
          `冰機容量不足：需求 ${Q_load.toFixed(0)} kW，可用 ${total_available.toFixed(0)} kW，缺口 ${(Q_load - total_available).toFixed(0)} kW`) });
    }

    let c1 = 0, c2 = 1, c3 = 0;
    if (total_fplr_weight > 0) {
      c1 = weighted_c1 / total_fplr_weight;
      c2 = weighted_c2 / total_fplr_weight;
      c3 = weighted_c3 / total_fplr_weight;
    }

    let power_kw;
    if (PLR <= 0) {
      power_kw = 0;
    } else if (PLR < min_plr_effective) {
      // Below min stable PLR: on/off cycling — power prorated from min PLR point
      const eir_at_min = clamp(quadPoly([c1, c2, c3], min_plr_effective), 0.1, 1.3);
      power_kw = total_rated_eir * eir_at_min * (PLR / min_plr_effective);
      warnings.push({ code: 'CHILLER_BELOW_MIN_PLR', severity: 'info',
        PLR: PLR.toFixed(3), min_PLR: min_plr_effective,
        message: _t('warn.CHILLER_BELOW_MIN_PLR', { plr: (PLR*100).toFixed(1), minPlr: (min_plr_effective*100).toFixed(0) },
          `冰機 PLR=${(PLR*100).toFixed(1)}% 低於最低穩定負載 ${(min_plr_effective*100).toFixed(0)}%，進入 ON/OFF 循環模式`) });
    } else {
      const EIR_FPLR = clamp(quadPoly([c1, c2, c3], PLR), 0.1, 1.3);
      power_kw = total_rated_eir * EIR_FPLR;
    }

    const Q_served   = (total_available > 0 && Q_load > total_available) ? total_available : Q_load;
    const cop_raw    = power_kw > 0 ? Q_served / power_kw : Infinity;
    const copMax     = (typeof A === 'function') ? A('chiller_cop_max') : this.COP_MAX;
    const cop_actual = Math.min(cop_raw, copMax);
    const power_final = (cop_actual < cop_raw && Q_served > 0) ? Q_served / cop_actual : power_kw;

    // Warn if COP is unrealistically high even after ceiling
    if (cop_actual > 10.0 && Q_load > 10) {
      warnings.push({ code: 'CHILLER_COP_HIGH', severity: 'info',
        cop: cop_actual.toFixed(2),
        message: _t('warn.CHILLER_COP_HIGH', { cop: cop_actual.toFixed(2) },
          `冰機 COP=${cop_actual.toFixed(2)} 高於典型最大值 10，請確認設備曲線設定`) });
    }
    if (cop_actual < 2.5 && Q_load > 10 && power_final > 0) {
      warnings.push({ code: 'CHILLER_COP_LOW', severity: 'warning',
        cop: cop_actual.toFixed(2),
        message: _t('warn.CHILLER_COP_LOW', { cop: cop_actual.toFixed(2) },
          `冰機 COP=${cop_actual.toFixed(2)} 偏低，確認冷凝水溫與設備型號是否符合`) });
    }

    return { power_kw: power_final, PLR, cop_actual, available_kw: total_available, warnings };
  },

  /**
   * [V7-P6] 設計工況降額容量 — 選型時不得用型錄「標稱容量」直接比對負載，
   * 必須用「設計工況（設計 CHWS/CEWT 或設計 DB）下實際可交付容量」。
   * R8 修正：直接重用 calcPower() 的 CapFT 計算（同一條曲線、同樣以機型自身額定點
   * t_chws_design 歸一化、同樣的範圍截斷），保證選型容量與 8760h 模擬可用容量一致。
   * 舊版以 AHRI 7°C 額定點歸一化，20°C 額定機型在 CHWS 20°C 時被高估約 37%；
   * fixed 曲線舊版回傳 1.0，但模擬時會依壓縮機型式套用 preset 曲線，兩邊亦不一致。
   *
   * @param {object} spec           - 型錄規格（含 cooling_capacity_kw, chiller_type, cop_curve,
   *                                  t_chws_design 型錄額定供水溫, category 壓縮機型式）
   * @param {number} T_chws_design  - 設計冰水供水溫 (°C)
   * @param {number} T_cewt_design  - 設計冷凝器進水溫 (°C)，水冷機專用
   * @param {number} db_design      - 設計乾球溫 (°C)，氣冷機專用
   * @returns {{ derated_kw, nominal_kw, derate_factor }}
   */
  deratedCapacityKW(spec, T_chws_design, T_cewt_design, db_design) {
    const nominal_kw = spec?.cooling_capacity_kw ?? 0;
    if (nominal_kw <= 0) return { derated_kw: 0, nominal_kw: 0, derate_factor: 1.0 };

    const t_chws_ref = spec.t_chws_design ?? spec.t_chws_c ?? 7.0;
    const unit = {
      cooling_capacity_kw: nominal_kw,
      cop_design: spec.cop_design ?? spec.cop ?? 5.0,
      t_chws_design: t_chws_ref,
      t_cewt_design_c: spec.t_cewt_design_c,
      cop_curve: spec.cop_curve ?? { type: 'fixed' },
      category: spec.category,
      chiller_type: spec.chiller_type,
      qty_running: 1,
      qty_total: 1
    };
    const res = this.calcPower(1, [unit], T_chws_design ?? t_chws_ref, T_cewt_design ?? 30, db_design ?? 35);
    const factor = res.available_kw > 0 ? res.available_kw / nominal_kw : 1.0;
    return { derated_kw: nominal_kw * factor, nominal_kw, derate_factor: factor };
  },

  /**
   * Lead-Lag chiller staging: determines optimal running count per chiller group.
   * High-efficiency units (higher cop_design) are staged on first (lead).
   * Stages on sequentially to keep PLR below PLR_STAGE_ON (0.90).
   * Returns a modified chillers array with qty_running adjusted for current load.
   *
   * @param {number} Q_load_kw - Required cooling load (kW)
   * @param {Array}  chillers  - Chiller array [{cooling_capacity_kw, qty_running, cop_design, ...}]
   * @returns {{ staged: Array, summary: { n_running, n_standby, avg_plr, lead_chiller } }}
   */
  calcLeadLagStaging(Q_load_kw, chillers, T_chws, T_cewt, db_c) {
    if (!chillers?.length || Q_load_kw <= 0) {
      return { staged: chillers ?? [], summary: { n_running: 0, n_standby: 0, avg_plr: 0, lead_chiller: null } };
    }

    const PLR_STAGE_ON = 0.90;  // stage next chiller on above this PLR
    const staged = [];
    let remaining = Q_load_kw;
    let n_running_total = 0, n_standby_total = 0;
    let lead_chiller = null;
    const useDerate = (T_chws !== undefined && T_chws !== null);
    const effCapOf = (ch) => {
      const nom = ch.cooling_capacity_kw ?? 0;
      if (!useDerate || nom <= 0) return nom;
      const d = this.deratedCapacityKW(ch, T_chws, T_cewt, db_c);
      return (d && d.derated_kw > 0) ? d.derated_kw : nom;
    };

    // Sort lead → lag: highest cop_design first for energy efficiency
    const sorted = [...chillers].sort((a, b) => (b.cop_design ?? 5.0) - (a.cop_design ?? 5.0));

    for (const ch of sorted) {
      const unit_cap  = effCapOf(ch);
      const qty_avail = ch.qty_running ?? ch.qty_total ?? 1;
      const qty_total = ch.qty_total ?? qty_avail;

      if (unit_cap <= 0) { staged.push({ ...ch }); continue; }

      let qty_staged;
      if (remaining <= 0) {
        qty_staged = 0;
      } else {
        // Stage minimum units so no single unit exceeds PLR_STAGE_ON (based on derated capacity when operating point provided)
        const n_needed = Math.ceil(remaining / (unit_cap * PLR_STAGE_ON));
        qty_staged = Math.max(1, Math.min(qty_avail, n_needed));
      }

      if (!lead_chiller && qty_staged > 0) lead_chiller = ch.model ?? 'Lead Chiller';
      n_running_total  += qty_staged;
      n_standby_total  += Math.max(0, qty_total - qty_staged);

      const handled = qty_staged > 0 ? Math.min(remaining, qty_staged * unit_cap) : 0;
      remaining -= handled;
      staged.push({ ...ch, qty_running: qty_staged });
    }

    const total_staged_cap = staged.reduce((s, ch) =>
      s + (ch.qty_running ?? 0) * effCapOf(ch), 0);
    const avg_plr = total_staged_cap > 0 ? Math.min(1.0, Q_load_kw / total_staged_cap) : 0;

    return {
      staged,
      summary: { n_running: n_running_total, n_standby: n_standby_total, avg_plr, lead_chiller }
    };
  },

  /**
   * Validate chiller operating conditions against physics constraints.
   * Called by PhysicsValidator.
   */
  validate(PLR, cop_actual, T_chws, T_cewt) {
    const warnings = [];
    if (PLR > 1.01) warnings.push({ code: 'CHILLER_PLR_OVER_1', severity: 'critical',
      message: _t('warn.CHILLER_PLR_OVER_1', { plr: (PLR*100).toFixed(1) },
        `冰機 PLR=${(PLR*100).toFixed(1)}% 超過 100%，容量嚴重不足`) });
    if (PLR < 0.10 && PLR > 0) warnings.push({ code: 'CHILLER_PLR_VERY_LOW', severity: 'warning',
      message: _t('warn.CHILLER_PLR_VERY_LOW', { plr: (PLR*100).toFixed(1) },
        `冰機 PLR=${(PLR*100).toFixed(1)}% 極低，建議停機一台或使用旁路`) });
    if (T_cewt - T_chws < 5) warnings.push({ code: 'CHILLER_DT_TOO_SMALL', severity: 'warning',
      message: _t('warn.CHILLER_DT_TOO_SMALL', { cewt: T_cewt.toFixed(1), chws: T_chws.toFixed(1), dt: (T_cewt-T_chws).toFixed(1) },
        `冰機 CEWT(${T_cewt.toFixed(1)}°C) - CHWS(${T_chws.toFixed(1)}°C) = ${(T_cewt-T_chws).toFixed(1)}°C 過小，COP 可能不準確`) });
    return warnings;
  }
};

if (typeof window !== 'undefined') window.ChillerEngine = ChillerEngine;
if (typeof global !== 'undefined') global.ChillerEngine = ChillerEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = ChillerEngine;
