'use strict';
/**
 * sizing_engine.js - Generic Equipment Sizing and Validation Engine
 * Handles sizing generation, derating calculations, redundancy (N+1),
 * capacity checks, and validation messages for CDU and Fanwall systems.
 */
(function (root) {
    const t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p) : (fb || k));

    function getCatalog(category) {
        if (typeof root.CatalogManager !== 'undefined' && typeof root.CatalogManager.getCatalog === 'function') {
            return root.CatalogManager.getCatalog(category) || [];
        }
        return [];
    }

    function getTowerRejectionFactor(sys) {
        if (!sys) return 1.0;
        const arch = sys.architecture;
        const archDesc = (typeof root.CoolingArchRegistry !== 'undefined' && arch) ? root.CoolingArchRegistry.get(arch) : null;

        // 零冰機純自然冷卻架構 (例如 cooling_tower_hx 密閉式冷卻水塔)：無主機壓縮機耗電轉化之廢熱，排熱係數為 1.0
        if (archDesc?.flags?.isClosedTower || archDesc?.flags?.hasMechanical === false) {
            return 1.0;
        }

        // 若系統包含水冷冰機或修整冰機，冷卻塔需帶走蒸發器吸熱 + 壓縮機耗電功: Q_cond = Q_evap * (1 + 1/COP)
        if (Array.isArray(sys.sizing)) {
            const chillerItem = sys.sizing.find(s => s.key === 'water_cooled_chiller' || s.key === 'trim_chiller');
            if (chillerItem) {
                const catChiller = (chillerItem.catalog || []).find(c => c.model === chillerItem.selectedModel);
                const cop = catChiller?.cop ?? catChiller?.cop_design;
                if (typeof cop === 'number' && cop > 0) {
                    return 1 + (1 / cop);
                }
                return (typeof root.A === 'function' && root.ASSUMPTIONS && root.ASSUMPTIONS.tower_heat_rejection_factor)
                    ? root.A('tower_heat_rejection_factor')
                    : 1.2;
            }
        }

        // 若架構本身為水冷冰水主機架構 (例如 water_chiller 或 water_cooled_chiller)
        if (archDesc?.flags?.isWaterChiller || archDesc?.flags?.needsCwPump) {
            if (typeof root.A === 'function' && root.ASSUMPTIONS && root.ASSUMPTIONS.tower_heat_rejection_factor) {
                return root.A('tower_heat_rejection_factor');
            }
            return 1.2;
        }

        return 1.0;
    }

    const SizingEngine = {
        standbyUnits(qty, redundancy) {
            const r = redundancy || 'N+1';
            if (r === 'N') return 0;
            if (r === 'N+1') return 1;
            if (r === 'N+2') return 2;
            if (r === '2N') return Math.ceil((Number(qty) || 0) / 2);
            return 1;
        },

        runningQty(qty, redundancy) {
            const q = Number(qty) || 0;
            return Math.max(1, q - this.standbyUnits(q, redundancy));
        },

        requiredQty(reqKw, unitCapKw, derate, redundancy) {
            const r = redundancy || 'N+1';
            const effUnitCap = (unitCapKw || 100) * (derate || 1.0);
            const baseN = Math.max(1, Math.ceil((reqKw || 0) / effUnitCap));
            if (r === 'N') return baseN;
            if (r === 'N+1') return baseN + 1;
            if (r === 'N+2') return baseN + 2;
            if (r === '2N') return 2 * baseN;
            return baseN + 1;
        },

        minAllowedQty(redundancy) {
            const r = redundancy || 'N+1';
            if (r === 'N') return 1;
            if (r === 'N+2') return 3;
            return 2; // 'N+1' and '2N'
        },

        standbyLabel(redundancy) {
            const r = redundancy || 'N+1';
            if (r === 'N') return 'N';
            if (r === 'N+1') return 'N-1';
            if (r === 'N+2') return 'N-2';
            if (r === '2N') return '2N';
            return 'N-1';
        },

        // ─────────────────────────────────────────────────────────
        // R8: 泵組水力設計 — 每個迴路依冷卻架構列出完整泵組，逐組以「流量 × 揚程」計算電功率
        //   V12 E2：質量流量 m = Q ÷ (cp × ΔT)；體積流量 = m ÷ ρ；電功率 = m × g × 揚程 ÷ (η泵 × η馬達)（與密度無關）
        //   operation: 'always' = 迴路有負載即運轉；'mechanical' = 僅冰機運轉時（Trim 冰水泵）
        // ─────────────────────────────────────────────────────────
        designPumps(archDesc, sys, loop, qKw, opts = {}) {
            const Af = (k, d) => ((typeof root.A === 'function') ? root.A(k) : d);
            const H = root.CoolingArchHelpers || {};
            const id = archDesc?.id || sys?.architecture;
            const flags = archDesc?.flags || {};
            const cpW = Af('water_cp_kj_kgk', 4.186);
            const cpG = Af('glycol_cp_kj_kgk', 3.90);
            const rhoW = Af('water_density_kg_m3', 998);   // ⚠ 乙二醇密度暫以水計
            const g = 9.80665;
            const etaOf = opts.etaOf || (() => [Af('pump_eta_default', 0.75), Af('motor_eta_default', 0.92)]);
            const pumps = [];
            const add = (key, labelKey, q, cp, dt, head, operation = 'always', constantSpeed = false) => {
                if (!(q > 0) || !(head > 0)) return;
                const dtE = Math.max(1, dt);
                const massKgS = q / (cp * dtE);
                const flow = massKgS / rhoW * 60000;
                const [ep, em] = etaOf(key);
                pumps.push({
                    key, labelKey, q_kw: q, cp, rho: rhoW, dt_c: dtE, flow_lpm: flow, head_m: head,
                    eta_pump: ep, eta_motor: em, power_kw: massKgS * g * head / (1000 * ep * em), operation,
                    ...(constantSpeed ? { constantSpeed: true } : {})
                });
            };
            const outdoorArchs = ['dry_cooler_hx', 'dry_cooler_pure', 'dry_cooler_trim', 'adiabatic_tower', 'cooling_tower_hx'];
            const primHead = Af('chw_primary_pump_head_m', 15);

            if (loop === 'liquid') {
                const hasChiller = !!flags.isWaterChiller;
                const ps = hasChiller && (H.usesPrimarySecondary ? H.usesPrimarySecondary(sys) : true);
                const hasPhe = H.archHasPhe ? H.archHasPhe(archDesc, sys) : !!sys?.hasPhe;
                const dt = (sys?.fwsReturnC ?? 55) - (sys?.fwsSupplyC ?? 40);
                // V12 E2：無 PHE 時 FWS 直接進入室外排熱設備（＝室外迴路），流體依「室外迴路流體」設定（預設清水）；
                //   有 PHE 時 FWS 為清水，PHE 二次側才是室外迴路。原本無 PHE 一律當乙二醇（cp 3.9）。
                const glycolOut = ((sys?.outdoorFluid ?? root.AppStore?.state?.siteCooling?.liquid?.outdoorFluid) === 'glycol');
                const cpOut = glycolOut ? cpG : cpW;
                const isOutdoor = !!flags.isOutdoor || outdoorArchs.includes(id);
                const cpFws = (!hasPhe && isOutdoor) ? cpOut : cpW;
                const mainHead = (sys?.pumpHeadM ?? Af('cdu_pump_head_default_m', 28))
                    + (hasPhe ? Af('phe_primary_side_drop_m', 6) : 0)
                    + ((hasChiller && !ps) ? primHead : 0);
                add('cdu_pump', hasChiller ? (ps ? 'pump.chwSecondaryFws' : 'pump.chwVpfFws') : 'pump.fwsPrimary', qKw, cpFws, dt, mainHead);
                if (hasPhe && isOutdoor) {
                    const qRej = qKw * (1 + (flags.isTrim ? (opts.trimPeakFrac || 0) / Math.max(1, opts.trimCop || 6.2) : 0));
                    add('rej_pump', glycolOut ? 'pump.heatRejGlycol' : 'pump.heatRejWater', qRej, cpOut, dt, sys?.rejPumpHeadM ?? Af('phe_secondary_loop_head_m', 16));
                }
                if (flags.isTrim) {
                    add('chw_pump', 'pump.trimChw', qKw * (opts.trimPeakFrac || 0), cpW,
                        sys?.trimChwDtC ?? Af('trim_chw_dt_default_c', 5), Af('trim_chw_pump_head_m', 15), 'mechanical');
                }
                if (ps) add('chw_primary_pump', 'pump.chwPrimary', qKw, cpW, dt, primHead, 'mechanical', true);
                if (flags.needsCwPump || flags.isWaterChiller) {
                    add('cw_pump', 'pump.condenserWater', qKw * (opts.rejFactor || Af('tower_heat_rejection_factor', 1.2)), cpW,
                        Af('cw_loop_delta_t_c', 5.5), Af('cw_pump_head_default_m', 22));
                }
            } else {
                const hasChiller = !!flags.hasMechanical && !flags.isDistrict;
                const ps = hasChiller && (H.usesPrimarySecondary ? H.usesPrimarySecondary(sys) : true);
                const dt = (sys?.chwReturnC ?? 18) - (sys?.chwSupplyC ?? 12);
                // V13.2：水側自然冷卻 (WSE) 的板熱壓損（原本只有液冷側計入）
                const hasWsePhe = (archDesc?.stages || []).some(s => s.role === 'economizer' && s.hasPhe === true);
                const mainHead = (sys?.pumpHeadM ?? Af('fw_pump_head_default_m', 22))
                    + (hasWsePhe ? Af('phe_primary_side_drop_m', 6) : 0)
                    + ((hasChiller && !ps) ? primHead : 0);
                add('fw_pump', hasChiller ? (ps ? 'pump.chwSecondary' : 'pump.chwVpf') : 'pump.chwDistribution', qKw, cpW, dt, mainHead);
                if (ps) add('chw_primary_pump', 'pump.chwPrimary', qKw, cpW, dt, primHead, 'mechanical', true);
                if (flags.needsCwPump) {
                    add('cw_pump', 'pump.condenserWater', qKw * (opts.rejFactor || Af('tower_heat_rejection_factor', 1.2)), cpW,
                        Af('cw_loop_delta_t_c', 5.5), Af('cw_pump_head_default_m', 22));
                }
            }
            return pumps;
        },

        isPumpItem(s) {
            return !!s && (s.role === 'pump' || /_pump$/.test(s.key || ''));
        },

        _withRedundancy(baseN, redundancy) {
            const r = redundancy || 'N+1';
            if (r === 'N') return baseN;
            if (r === 'N+2') return baseN + 2;
            if (r === '2N') return 2 * baseN;
            return baseN + 1;
        },

        // V9 Phase 3：非泵設備自動選型。只在新建立的選型項目或使用者按「自動選型」時執行（autoSelectRequested）。
        //   排序鍵（依序比較）：運轉台數 > 8 排後 → 超量比 > 2 排後 → 上次選型優先 → 常用設備優先 → 運轉台數最少 → 超量比最小
        //   （上次選型／常用設備只有在台數與超量比都合理時才會被優先採用）
        //   運轉台數 N = ceil(需求 ÷ (單機容量 × 降額))；超量比 = N × 單機有效容量 ÷ 需求
        // V11 Phase 3：已核對型號（device_catalog/verified，來自原廠選型報告）各有自己的額定工況。
        //   與專案設計工況比對，回傳不相符的項目（空陣列＝相符）。資料缺漏的條件不判定。
        //   舊型錄（未核對、無額定工況欄位）不檢查，回傳 []。
        isVerifiedModel(c) { return !!(c && c._extracted_from); },
        ratingIssues(c, key, sys, designCond, liquid) {
            // V12 E4：舊型錄（未核對）冰機若有額定冰水溫 t_chws_c，也比對冰水出水溫（只產生警告；自動選型不看舊型錄的工況）
            //   型錄沒填 t_chws_c 時，比照計算引擎（store.resolveChillerFromSizing）以 7°C 當額定冰水溫
            const legacyChiller = !this.isVerifiedModel(c) && /chiller/.test(String(key || '')) && !!c;
            if (!this.isVerifiedModel(c) && !legacyChiller) return [];
            const A = (k, fb) => (typeof root.A === 'function' ? (Number(root.A(k)) || fb) : fb);
            const tolT = A('verified_rating_temp_tol_k', 3.0), tolAmb = A('verified_rating_ambient_tol_k', 2.0);
            const sy = sys || {}, dc = designCond || {};
            const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : null;
            const out = [];
            const f1 = (v) => Number(v).toFixed(1).replace(/\.0$/, '');
            const waterCheck = (rated, design, label) => {
                if (num(rated) == null || num(design) == null) return;
                if (Math.abs(rated - design) > tolT) out.push(t('sizing.ratingWater', { what: label, r: f1(rated), d: f1(design) }, `${label} 額定 ${f1(rated)}°C／設計 ${f1(design)}°C`));
            };
            const ambCheck = (rated, design, label) => {
                if (num(rated) == null || num(design) == null) return;
                if (rated < design - tolAmb) out.push(t('sizing.ratingAmbient', { what: label, r: f1(rated), d: f1(design) }, `額定 ${label} ${f1(rated)}°C 低於設計 ${f1(design)}°C`));
            };
            // V12 E2：乙二醇比對改跟「設備所在迴路的流體」比（室外排熱設備、以及無 PHE 時的 FWS 側設備 = 室外迴路流體；其他 = 清水）
            const loopFluid = () => {
                const outdoor = ((sy.outdoorFluid ?? root.AppStore?.state?.siteCooling?.liquid?.outdoorFluid) === 'glycol') ? 'glycol' : 'water';
                if (['dry_cooler', 'cooling_tower', 'adiabatic_tower'].includes(key)) return outdoor;
                if (liquid === false) return 'water';
                const reg = root.CoolingArchRegistry, H = root.CoolingArchHelpers || {};
                const ad = reg && sy.architecture ? reg.get(sy.architecture) : null;
                const hasPhe = H.archHasPhe ? H.archHasPhe(ad, sy) : !!sy.hasPhe;
                return hasPhe ? 'water' : outdoor;
            };
            const glycolCheck = () => {
                const g = num(c.glycol_pct);
                if (g == null) return;
                const fl = loopFluid();
                if (g > 0 && fl === 'water') out.push(t('sizing.ratingGlycol', { g }, `額定含乙二醇 ${g}%（本迴路為清水）`));
                else if (g === 0 && fl === 'glycol') out.push(t('sizing.ratingWaterVsGlycol', null, '額定為清水（本迴路為乙二醇）'));
            };
            const isLiquid = (typeof liquid === 'boolean') ? liquid : (num(sy.fwsSupplyC) != null);
            switch (key) {
                case 'cdu_unit':
                    if (num(c.approach_c) != null && num(sy.cduApproachC) != null && c.approach_c > sy.cduApproachC + 0.5)
                        out.push(t('sizing.ratingApproach', { r: f1(c.approach_c), d: f1(sy.cduApproachC) }, `額定 approach ${f1(c.approach_c)} K 大於設計 ${f1(sy.cduApproachC)} K`));
                    waterCheck(c.secondary_supply_c, sy.secSupplyC, t('sizing.ratingSecSup', null, '二次側供水'));
                    waterCheck(c.primary_supply_c, sy.fwsSupplyC, t('sizing.ratingPriSup', null, '一次側供水'));
                    glycolCheck();
                    break;
                case 'cooling_tower':
                case 'adiabatic_tower':
                    if (isLiquid) waterCheck(c.fluid_temp_out_c, sy.fwsSupplyC, t('sizing.ratingOutlet', null, '出水溫'));
                    ambCheck(c.wet_bulb_design_c, dc.designWb, 'WB');
                    glycolCheck();
                    break;
                case 'dry_cooler':
                    waterCheck(c.fluid_temp_out_c, sy.fwsSupplyC, t('sizing.ratingOutlet', null, '出水溫'));
                    ambCheck(c.design_db_c, dc.designDb, 'DB');
                    glycolCheck();
                    break;
                case 'trim_chiller':
                case 'water_cooled_chiller':
                case 'air_cooled_chiller':
                    if (legacyChiller && num(c.t_chws_c) == null) {
                        waterCheck(7.0, isLiquid ? sy.fwsSupplyC : sy.chwSupplyC, t('sizing.ratingChwsAssumed', null, '冰水出水溫（型錄未載明，以 7°C 計）'));
                    } else {
                        waterCheck(c.t_chws_c, isLiquid ? sy.fwsSupplyC : sy.chwSupplyC, t('sizing.ratingChws', null, '冰水出水溫'));
                    }
                    if (legacyChiller) break;   // 舊型錄只比對冰水出水溫（其他額定欄位多半沒有）
                    if (c.chiller_type === 'air_cooled') ambCheck(c.t_cewt_design_c, dc.designDb, 'DB');
                    else if (num(c.t_cewt_design_c) == null) out.push(t('sizing.ratingNoCond', null, '額定冷卻水溫未載明'));
                    glycolCheck();
                    break;
                case 'crah_unit':
                    waterCheck(c.chwInletTempC, sy.chwSupplyC, t('sizing.ratingChwIn', null, '冰水進水溫'));
                    break;
                case 'rdhx_unit':
                    waterCheck(c.chw_supply_temp_c, sy.chwSupplyC, t('sizing.ratingChwIn', null, '冰水進水溫'));
                    break;
                default: break;
            }
            return out;
        },

        // V12 E1：主管管徑檢核文字（相容舊呼叫：傳入數字時視為流速）
        _pipeCheckText(hyd, key) {
            const h = (typeof hyd === 'number') ? { velocity_mps: hyd } : (hyd || {});
            const limit = (typeof root.A === 'function') ? (Number(root.A('pipe_friction_max_pa_m')) || 400) : 400;
            const fr = Number(h.friction_pa_m);
            const vMax = (typeof root.A === 'function') ? (Number(root.A('pipe_velocity_max_mps')) || 3.0) : 3.0;
            const ok = !(fr > limit) && !(Number(h.velocity_mps) > vMax);
            const dn = (h.pipe_dn || '—') + ((h.pipe_parallel || 1) > 1 ? ' × ' + h.pipe_parallel : '');
            return t('sizing.' + key.split('.').pop(), { mark: ok ? '✓' : '⚠', dn, pa: Number.isFinite(fr) ? fr : '—', vel: h.velocity_mps ?? '—', limit, vmax: vMax }, `${ok ? '✓' : '⚠'} 主管 ${dn}，摩擦損失 ${Number.isFinite(fr) ? fr : '—'} Pa/m（ASHRAE ≤ ${limit}），流速 ${h.velocity_mps ?? '—'} m/s（≤ ${vMax}）`);
        },

        _maybeAutoSelect(s, derateOf, rctx) {
            if (!s || !s.autoSelectRequested || this.isPumpItem(s)) return;
            const req = Number(s.requiredKw || 0);
            // V11 Phase 3：自動選型優先從「已核對且額定工況相符」的型號選；沒有相符者才用舊型錄（未核對）。
            //   工況不符的已核對型號不參與自動選型（仍可手動選）。
            const all = (s.catalog || []).filter(c => Number(c.capKw) > 0);
            const r = rctx || {};
            //   已核對型號還須「尺寸合理」（運轉台數 ≤ 8、超量比 ≤ 2，與下方排序鍵同一門檻），
            //   否則（例如只有一款 2.9 倍大的相符機型）改用舊型錄，避免為了「已核對」選到過大設備。
            const fitOk = (c) => {
                let d = 1.0;
                try { d = Number(derateOf(c)) || 1.0; } catch (_) { d = 1.0; }
                const eff = c.capKw * d;
                if (!(eff > 0) || !(req > 0)) return false;
                const n = Math.max(1, Math.ceil(req / eff));
                return n <= 8 && (n * eff / req) <= 2;
            };
            const verifiedOk = all.filter(c => this.isVerifiedModel(c) && this.ratingIssues(c, s.key, r.sys, r.designCond, r.liquid).length === 0 && fitOk(c));
            const legacy = all.filter(c => !this.isVerifiedModel(c));
            const cands = verifiedOk.length ? verifiedOk : (legacy.length ? legacy : all);
            if (!(req > 0) || !cands.length) return;
            s.autoSelectRequested = false;
            let best = null, bestKey = null;
            const lexLess = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
            const store = root.AppStore;
            const lastModel = (store && store.getLastModel) ? store.getLastModel(s.key) : null;
            const isFav = (m) => !!(store && store.isFavoriteModel && store.isFavoriteModel(s.key, m));
            cands.forEach(c => {
                let d = 1.0;
                try { d = Number(derateOf(c)) || 1.0; } catch (_) { d = 1.0; }
                const eff = c.capKw * d;
                const n = Math.max(1, Math.ceil(req / eff));
                const over = n * eff / req;
                const key = [n > 8 ? 1 : 0, over > 2 ? 1 : 0, c.model === lastModel ? 0 : 1, isFav(c.model) ? 0 : 1, n, over];
                if (!bestKey || lexLess(key, bestKey)) { best = c; bestKey = key; }
            });
            if (!best) return;
            s.fromLastModel = (best.model === lastModel);
            s.selectedModel = best.model;
            s.unitCapKw = best.capKw;
            s.selectedQty = 0;          // 由評估流程補到需求台數
            s.userEdited = false;
            s.autoSelected = true;
        },

        // V10-A2：依架構定義篩選型錄；已存的型號不在篩選後的型錄內（例如密閉式架構選到開放式水塔）時，
        //   改為自動選型並記錄被替換的型號，畫面顯示提示
        _applyArchCatalogFilter(sys, s) {
            const reg = root.CoolingArchRegistry;
            const arch = reg && sys ? reg.get(sys.architecture) : null;
            const eqDef = arch && Array.isArray(arch.equipment) ? arch.equipment.find(e => e.key === s.key) : null;
            if (!eqDef || !Array.isArray(s.catalog)) return;
            if (typeof eqDef.catalogFilter !== 'function') return;
            this.setArchCatalog(sys, s, s.catalog);
        },

        /** V13.3：依架構定義的設備類別取型錄；沒有定義的設備回傳 null */
        archCatalogKey(sys, key) {
            const arch = root.CoolingArchRegistry && sys ? root.CoolingArchRegistry.get(sys.architecture) : null;
            return (arch?.equipment || []).find(e => e.key === key)?.catalog ?? null;
        },

        /** 套用架構的型錄篩選；目前選的型號不在清單內時，記下原型號並重新自動選型 */
        setArchCatalog(sys, s, list) {
            const arch = root.CoolingArchRegistry && sys ? root.CoolingArchRegistry.get(sys.architecture) : null;
            const eqDef = (arch?.equipment || []).find(e => e.key === s.key);
            const filtered = (typeof eqDef?.catalogFilter === 'function') ? list.filter(eqDef.catalogFilter) : list;
            if (!filtered.length) return;
            s.catalog = filtered;
            if (s.selectedModel && !filtered.some(c => c.model === s.selectedModel)) {
                s.replacedModel = s.selectedModel;
                s.autoSelectRequested = true;
                s.userEdited = false;
                s.selectedQty = 0;
            }
        },

        // V10 Phase 8：型號下拉預覽。每個型錄型號在目前需求下「需要幾台、有效容量、餘裕」，
        //   與評估流程用同一個降額函式與冗餘規則；畫面只讀 s.optionPreview，不自行計算。
        _buildPreview(s, derateOf, rctx) {
            const req = Number(s.requiredKw || 0);
            const red = s.redundancy || 'N+1';
            const r = rctx || {};
            s.optionPreview = (s.catalog || []).filter(c => Number(c.capKw) > 0).map(c => {
                let d = 1.0;
                try { d = Number(derateOf(c)) || 1.0; } catch (_) { d = 1.0; }
                const verified = this.isVerifiedModel(c);
                const issues = this.ratingIssues(c, s.key, r.sys, r.designCond, r.liquid);
                if (!(req > 0)) return { model: c.model, capKw: c.capKw, derate: d, units: 0, effCapKw: 0, marginPct: null, feasible: true, verified, issues };
                const units = this.requiredQty(req, c.capKw, d, red);
                const run = Math.max(0, units - this.standbyUnits(units, red));
                const eff = run * c.capKw * d;
                return { model: c.model, capKw: c.capKw, derate: d, units, effCapKw: eff, marginPct: (eff / req - 1) * 100, feasible: eff >= req, verified, issues };
            });
            const sel = (s.catalog || []).find(c => c.model === s.selectedModel);
            s.ratingIssues = sel ? this.ratingIssues(sel, s.key, r.sys, r.designCond, r.liquid) : [];
        },

        _buildPumpPreview(s, red) {
            const fl = (c) => Number(c.designFlowM3h || c.design_flow_m3h || 0);
            const hd = (c) => Number(c.designHeadM || c.design_head_m || 0);
            s.optionPreview = (s.catalog || []).filter(c => Number(c.capKw) > 0).map(c => {
                if (!(s.requiredKw > 0)) return { model: c.model, capKw: c.capKw, units: 0, marginPct: null, feasible: true, headOk: true };
                const baseKw = Math.ceil(s.requiredKw / c.capKw);
                const baseFlow = fl(c) > 0 ? Math.ceil((s.requiredFlowM3h || 0) / fl(c)) : 0;
                const units = this._withRedundancy(Math.max(1, baseKw, baseFlow), red);
                const run = Math.max(0, units - this.standbyUnits(units, red));
                const headOk = !(hd(c) > 0) || hd(c) >= (s.requiredHeadM || 0) - 1e-9;
                return { model: c.model, capKw: c.capKw, units, flowM3h: fl(c), headM: hd(c), headOk,
                    marginPct: ((run * c.capKw) / s.requiredKw - 1) * 100, feasible: headOk };
            });
        },

        // 未經使用者指定型號時，自型錄中挑選「揚程足夠、運轉台數 ≤ 6、總馬達功率最小」的泵
        _autoSelectPump(s) {
            const fl = (c) => Number(c.designFlowM3h || c.design_flow_m3h || 0);
            const hd = (c) => Number(c.designHeadM || c.design_head_m || 0);
            const cands = (s.catalog || []).filter(c => c.capKw > 0 && fl(c) > 0 && hd(c) >= s.requiredHeadM);
            if (!cands.length) { s.autoSelected = false; return; }
            // 排序鍵（依序比較）：運轉台數超過 6 台者排後 → 總馬達功率 → 運轉台數 → 單機功率
            const lexLess = (a, b) => {
                for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
                return false;
            };
            let best = null, bestKey = null;
            cands.forEach(c => {
                const nRun = Math.max(1, Math.ceil(s.requiredFlowM3h / fl(c)), Math.ceil(s.requiredKw / c.capKw));
                const key = [nRun > 6 ? 1 : 0, nRun * c.capKw, nRun, c.capKw];
                if (!bestKey || lexLess(key, bestKey)) { best = c; bestKey = key; }
            });
            s.selectedModel = best.model;
            s.unitCapKw = best.capKw;
            s.autoSelected = true;
        },

        // 泵的需求、台數與檢核：馬達功率、型錄流量、型錄揚程三項皆需滿足
        _evaluatePump(s, sys, red) {
            let pp = (sys?.hydraulics?.pumps || []).find(p => p.key === s.key) || null;
            if (!pp && !Array.isArray(sys?.hydraulics?.pumps)) {
                // 舊存檔只有 pump_power_kw / cw_pump_power_kw，無泵組明細（無流量 / 揚程資料）
                const legacyKw = (s.key === 'cw_pump') ? sys?.hydraulics?.cw_pump_power_kw
                    : ((s.key === 'cdu_pump' || s.key === 'fw_pump') ? sys?.hydraulics?.pump_power_kw : 0);
                if (legacyKw > 0) pp = { power_kw: legacyKw, flow_lpm: 0, head_m: 0 };
            }
            s.requiredKw = pp ? pp.power_kw : 0;
            s.requiredFlowM3h = pp ? pp.flow_lpm * 0.06 : 0;
            s.requiredHeadM = pp ? pp.head_m : 0;
            s.autoSelected = false;
            if (!s.userEdited && s.requiredKw > 0) this._autoSelectPump(s);
            const cur = (s.catalog || []).find(c => c.model === s.selectedModel) || {};
            s.unitCapKw = cur.capKw ?? s.unitCapKw ?? 0;
            const catFlow = Number(cur.designFlowM3h || cur.design_flow_m3h || 0);
            const catHead = Number(cur.designHeadM || cur.design_head_m || 0);
            s.unitFlowM3h = catFlow;
            s.unitHeadM = catHead;
            const baseKw = s.unitCapKw > 0 ? Math.ceil(s.requiredKw / s.unitCapKw) : 1;
            const baseFlow = catFlow > 0 ? Math.ceil(s.requiredFlowM3h / catFlow) : 0;
            s.requiredUnits = this._withRedundancy(Math.max(1, baseKw, baseFlow), red);
            s.requiredUnitsN1 = s.requiredUnits;
            this._buildPumpPreview(s, red);
            if (s.autoSelected || (!s.userEdited && (s.selectedQty || 0) < s.requiredUnits)) s.selectedQty = s.requiredUnits;
            const standby = this.standbyUnits(s.selectedQty, red);
            const active = Math.max(0, (s.selectedQty || 0) - standby);
            s.effectiveCapKw = Math.round(active * s.unitCapKw);
            const minUnits = this.minAllowedQty(red);
            const motorOk = active * s.unitCapKw >= s.requiredKw;
            const flowOk = !(catFlow > 0) || active * catFlow >= s.requiredFlowM3h - 1e-9;
            const headOk = !(catHead > 0) || catHead >= s.requiredHeadM - 1e-9;
            s.pumpChecks = { motorOk, flowOk, headOk, active };
            s.passed = s.requiredKw <= 0 ? true : (s.selectedQty >= minUnits && motorOk && flowOk && headOk);
            const minUnitsStr = (red === 'N+1')
                ? ((root.I18N && root.I18N.lang === 'en') ? ` (N+1 Min ${s.requiredUnits} units)` : ` (N+1 最少 ${s.requiredUnits} 台)`)
                : t('sizing.minUnitsWithRedundancy', { redundancy: red, minUnits: s.requiredUnits });
            const issues = [!motorOk ? t('sizing.motorDeficit') : '', !flowOk ? t('sizing.pumpFlowShort') : '', !headOk ? t('sizing.pumpHeadShort') : ''].join('');
            s.requiredText = t('sizing.pumpDesignText', {
                kw: s.requiredKw.toFixed(1), flow: s.requiredFlowM3h.toFixed(0), head: s.requiredHeadM.toFixed(1)
            }) + minUnitsStr + issues;
        },

        _createSizingItem(eq, ctx) {
            const catAll = getCatalog(eq.catalog);
            const catF = (typeof eq.catalogFilter === 'function') ? catAll.filter(eq.catalogFilter) : catAll;
            const cat = catF.length ? catF : catAll;
            const reqKw = (typeof eq.requiredKw === 'function') ? eq.requiredKw(ctx) : ctx.reqKw;

            let selectedModel = '';
            let unitCapKw = eq.defaultUnitCapKw || 100;

            if (typeof eq.selectModel === 'function') {
                const sel = eq.selectModel(cat, ctx);
                selectedModel = sel.model;
                unitCapKw = sel.capKw;
            } else if (eq.defaultModel) {
                selectedModel = eq.defaultModel;
                unitCapKw = eq.defaultUnitCapKw || cat.find(c => c.model === selectedModel)?.capKw || 100;
            } else {
                const idx = eq.defaultModelIndex || 0;
                selectedModel = cat[idx]?.model || '';
                unitCapKw = cat[idx]?.capKw || eq.defaultUnitCapKw || 100;
            }

            let qty = 2;
            let n1 = 2;
            if (typeof eq.calcQty === 'function') {
                const q = eq.calcQty(reqKw, unitCapKw, ctx);
                qty = q.qty;
                n1 = q.n1;
            } else {
                const minUnits = Math.max(1, Math.ceil(reqKw / unitCapKw));
                qty = minUnits + 1;
                n1 = minUnits + 1;
            }

            const item = {
                key: eq.key,
                role: eq.role,
                category: eq.category,
                catalog: cat,
                selectedModel,
                unitCapKw,
                selectedQty: qty,
                requiredKw: reqKw,
                requiredUnitsN1: n1,
                userEdited: false,
                // V9 Phase 3：新建立的非泵設備在第一次評估時自動選型；有「沿用上次選型」紀錄時直接套用
                autoSelectRequested: !this.isPumpItem({ role: eq.role, key: eq.key }),
                redundancy: ctx?.defaultRedundancy || 'N+1',
                runMode: 'standby'
            };

            Object.defineProperty(item, 'label', {
                get() { return this._customLabel || (typeof eq.label === 'function' ? eq.label() : eq.label); },
                set(v) { this._customLabel = v; },
                enumerable: true,
                configurable: true
            });

            if (typeof eq.extraProps === 'function') {
                Object.assign(item, eq.extraProps(ctx, cat, reqKw));
            }


            return item;
        },

        generateCduSizing(arch, reqKw, hydKw, helpers = {}) {
            const archDesc = (arch && arch.equipment)
                ? arch
                : ((typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(arch) : null);
            if (!archDesc || !Array.isArray(archDesc.equipment)) {
                return [];
            }
            const ctx = {
                reqKw,
                hydKw,
                cwPumpKw: helpers?.cwPumpKw || 0,
                defaultRedundancy: helpers?.defaultRedundancy,
                helpers,
                getTowerRejectionFactor: (s) => getTowerRejectionFactor(s),
                isCdu: true
            };
            return archDesc.equipment.filter(eq => typeof eq.when !== 'function' || eq.when(helpers.sys || {})).map(eq => this._createSizingItem(eq, ctx));
        },

        generateFwSizing(arch, reqKw, pumpPowerKw, helpers = {}) {
            const archDesc = (arch && arch.equipment)
                ? arch
                : ((typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(arch) : null);
            if (!archDesc || !Array.isArray(archDesc.equipment)) {
                return [];
            }
            const ctx = {
                reqKw,
                pumpPowerKw,
                cwPumpKw: helpers?.cwPumpKw || 0,
                defaultRedundancy: helpers?.defaultRedundancy,
                helpers,
                getTowerRejectionFactor: (s) => getTowerRejectionFactor(s),
                isFw: true
            };
            return archDesc.equipment.filter(eq => typeof eq.when !== 'function' || eq.when(helpers.sys || {})).map(eq => this._createSizingItem(eq, ctx));
        },

        evaluateCduSizing(cduSys, reqCduKw, designCond, helpers = {}) {
            cduSys.sizing.forEach(s => {
                SizingEngine._applyArchCatalogFilter(cduSys, s);
                s.requiredKw = reqCduKw;
                if (s.key === 'cooling_tower') s.requiredKw = reqCduKw * getTowerRejectionFactor(cduSys);

                if (s.key === 'trim_chiller') {
                    const peakWeather = root.CoolingArchHelpers.trimPeakWeather(designCond);
                    const opPeak = helpers.trimOperatingPoint
                        ? helpers.trimOperatingPoint(cduSys, peakWeather)
                        : (root.AppStore?.trimOperatingPoint ? root.AppStore.trimOperatingPoint(cduSys, peakWeather) : { chiller_fraction: 0.35 });
                    s.peakRatio = opPeak.chiller_fraction ?? 0.35;
                    s.requiredKw = reqCduKw > 0 ? Math.max(50, Math.round(reqCduKw * s.peakRatio)) : 0;
                    s.maxMechanicalKw = Math.round(reqCduKw);
                }
                if (s.key === 'dry_cooler' || s.key === 'adiabatic_tower') {
                    // V12.2 C3 / V13: 僅 Trim 混合架構（含冰機）才需把冰機壓縮功併入排熱需求；純乾冷器維持取整，純絕熱塔保持既有 reqCduKw（0 差異）
                    const dcArchDesc = (typeof root.CoolingArchRegistry !== 'undefined' && cduSys?.architecture) ? root.CoolingArchRegistry.get(cduSys.architecture) : null;
                    const hasTrim = !!(dcArchDesc?.flags?.isTrim || (cduSys.sizing || []).some(x => x.key === 'trim_chiller'));
                    if (hasTrim) {
                        const designWeather = { db: designCond.designDb, wb: designCond?.designWb ?? 28.0 };
                        const opDesign = helpers.trimOperatingPoint
                            ? helpers.trimOperatingPoint(cduSys, designWeather)
                            : (root.AppStore?.trimOperatingPoint ? root.AppStore.trimOperatingPoint(cduSys, designWeather) : { chiller_fraction: 0.35 });
                        const trimLoadKw = reqCduKw * opDesign.chiller_fraction;
                        const trimItem = (cduSys.sizing || []).find(x => x.key === 'trim_chiller');
                        const trimCop = trimItem?.catalog?.find(c => c.model === trimItem.selectedModel)?.cop || 5.8;
                        const trimDesignPowerKw = trimLoadKw > 0 ? trimLoadKw / trimCop : 0;
                        s.requiredKw = Math.round(reqCduKw + trimDesignPowerKw);
                    } else if (s.key === 'dry_cooler') {
                        s.requiredKw = Math.round(reqCduKw);
                    }
                }

                // V9 Phase 3：降額計算包成函式，供自動選型逐一比較型號
                const derateOf = (curItem) => {
                let derateFactor = 1.0;
                if (s.key === 'cdu_unit' && typeof root.CDUEngine !== 'undefined') {
                    const d = root.CDUEngine.deratedCapacityKW(curItem.capKw, cduSys.fwsSupplyC);
                    derateFactor = d.derate_factor;
                } else if (s.key === 'trim_chiller' && typeof root.ChillerEngine !== 'undefined') {
                    const peakWeather = root.CoolingArchHelpers.trimPeakWeather(designCond);
                    const opPeak = helpers.trimOperatingPoint
                        ? helpers.trimOperatingPoint(cduSys, peakWeather)
                        : (root.AppStore?.trimOperatingPoint ? root.AppStore.trimOperatingPoint(cduSys, peakWeather) : {});
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'water_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        t_cewt_design_c: (typeof curItem.t_cewt_design_c === 'number') ? curItem.t_cewt_design_c : undefined,   // V13.2：與逐時模擬同一額定點
                        category: curItem.category
                    };
                    const d = root.ChillerEngine.deratedCapacityKW(spec, opPeak.tChws, opPeak.tCewt, peakWeather.db);
                    derateFactor = d.derate_factor;
                } else if (s.key === 'water_cooled_chiller' && typeof root.ChillerEngine !== 'undefined') {
                    const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
                    const towerApp = root.CoolingArchHelpers.condenserApproachC(cduSys, 'liquid');
                    const T_cewt = Math.max(minCewt, designCond.designWb + towerApp);
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'water_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        t_cewt_design_c: (typeof curItem.t_cewt_design_c === 'number') ? curItem.t_cewt_design_c : undefined,   // V13.2：與逐時模擬同一額定點
                        category: curItem.category
                    };
                    const d = root.ChillerEngine.deratedCapacityKW(spec, cduSys.fwsSupplyC || 40.0, T_cewt, designCond.designDb);
                    derateFactor = d.derate_factor;
                } else if ((s.key === 'cooling_tower' || s.key === 'closed_tower' || (s.key === 'adiabatic_tower' && !root.CoolingArchHelpers.isDryCoolerModel(curItem))) && typeof root.CoolingTowerEngine !== 'undefined') {
                    // V13.3：絕熱塔選用乾冷器型錄（乾球額定）時不套水塔的濕球降額；舊專案選的水塔型號照舊
                    const spec = { heat_rejection_kw: curItem.capKw || curItem.heat_rejection_kw, rated_wb_c: curItem.wet_bulb_design_c };
                    const d = root.CoolingTowerEngine.deratedCapacityKW(spec, designCond.designWb);
                    derateFactor = d.derate_factor;
                }
                return derateFactor;
                };
                SizingEngine._maybeAutoSelect(s, derateOf, { sys: cduSys, designCond, liquid: true });
                const curItem = (s.catalog && Array.isArray(s.catalog))
                    ? (s.catalog.find(c => c.model === s.selectedModel) || s.catalog[0] || { capKw: s.unitCapKw || 100 })
                    : { capKw: s.unitCapKw || 100 };
                s.unitCapKw = curItem.capKw;
                s.derateFactor = Math.round(derateOf(curItem) * 1000) / 1000;
                SizingEngine._buildPreview(s, derateOf, { sys: cduSys, designCond, liquid: true });
                const red = s.redundancy || 'N+1';
                s.redundancy = red;
                if (!s.runMode) s.runMode = 'standby';
                if (SizingEngine.isPumpItem(s)) { SizingEngine._evaluatePump(s, cduSys, red); return; }
                s.requiredUnits = SizingEngine.requiredQty(s.requiredKw, s.unitCapKw, s.derateFactor, red);
                s.requiredUnitsN1 = s.requiredUnits;
                if (!s.userEdited && s.selectedQty < s.requiredUnits) s.selectedQty = s.requiredUnits;
                const standby = SizingEngine.standbyUnits(s.selectedQty, red);
                const activeUnits = Math.max(0, (s.selectedQty || 0) - standby);
                s.effectiveCapKw = Math.round(activeUnits * s.unitCapKw * s.derateFactor);
                const minUnits = SizingEngine.minAllowedQty(red);
                s.passed = (s.effectiveCapKw >= s.requiredKw) && (s.selectedQty >= minUnits);
                const derateNote = (s.derateFactor < 0.999) ? t('sizing.derateNote', { factor: s.derateFactor.toFixed(2) }) : '';
                s.requiredText = (red === 'N+1')
                    ? t('sizing.requiredN1', { reqKw: s.requiredKw.toFixed(1), n1: s.requiredUnits, derateNote })
                    : t('sizing.requiredWithRedundancy', { reqKw: s.requiredKw.toFixed(1), redundancy: red, minUnits: s.requiredUnits, derateNote });
                if (s.key === 'trim_chiller') {
                    s.maxMechanicalPassed = s.effectiveCapKw >= s.maxMechanicalKw;
                    const peak = designCond?.peakDb;
                    if (peak && Number.isFinite(peak.value)) {
                        let basisNote = t('sizing.basisNote', { db: peak.value, basis: peak.basis });
                        if (designCond.dataQualityWarning) {
                            basisNote += ' ⚠ ' + designCond.dataQualityWarning;
                        }
                        s.requiredText += basisNote;
                    }
                }
            });
        },

        // V12.1 E2：plantExtraKw = 機房內 CRAH／RDHx 風扇熱。冰機、排熱設備、冰水泵要一併帶走；
        // 終端設備（CRAH）仍以機房熱負載選型（型錄容量為淨顯熱容量）
        evaluateFwSizing(fwSys, reqAirKw, designCond, plantExtraKw = 0) {
            fwSys.sizing.forEach(s => {
                SizingEngine._applyArchCatalogFilter(fwSys, s);
                s.requiredKw = reqAirKw + (s.role !== 'terminal' ? (plantExtraKw || 0) : 0);
                if (s.key === 'cooling_tower') s.requiredKw = (reqAirKw + (plantExtraKw || 0)) * getTowerRejectionFactor(fwSys);

                // V9 Phase 3：降額計算包成函式，供自動選型逐一比較型號
                const derateOf = (curItem) => {
                let derateFactor = 1.0;
                if (s.key === 'air_cooled_chiller' && typeof root.ChillerEngine !== 'undefined') {
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'air_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        t_cewt_design_c: (typeof curItem.t_cewt_design_c === 'number') ? curItem.t_cewt_design_c : undefined,   // V13.2：與逐時模擬同一額定點
                        category: curItem.category
                    };
                    const d = root.ChillerEngine.deratedCapacityKW(spec, fwSys.chwSupplyC || 12.0, undefined, designCond.designDb);
                    derateFactor = d.derate_factor;
                } else if (s.key === 'water_cooled_chiller' && typeof root.ChillerEngine !== 'undefined') {
                    const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
                    const towerApp = root.CoolingArchHelpers.condenserApproachC(fwSys, 'air');
                    const T_cewt = Math.max(minCewt, designCond.designWb + towerApp);
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'water_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        t_cewt_design_c: (typeof curItem.t_cewt_design_c === 'number') ? curItem.t_cewt_design_c : undefined,   // V13.2：與逐時模擬同一額定點
                        category: curItem.category
                    };
                    const d = root.ChillerEngine.deratedCapacityKW(spec, fwSys.chwSupplyC || 12.0, T_cewt, designCond.designDb);
                    derateFactor = d.derate_factor;
                } else if (s.key === 'cooling_tower' && typeof root.CoolingTowerEngine !== 'undefined') {
                    const spec = { heat_rejection_kw: curItem.capKw || curItem.heat_rejection_kw, rated_wb_c: curItem.wet_bulb_design_c };
                    const d = root.CoolingTowerEngine.deratedCapacityKW(spec, designCond.designWb);
                    derateFactor = d.derate_factor;
                }
                return derateFactor;
                };
                SizingEngine._maybeAutoSelect(s, derateOf, { sys: fwSys, designCond, liquid: false });
                const curItem = (s.catalog && Array.isArray(s.catalog))
                    ? (s.catalog.find(c => c.model === s.selectedModel) || s.catalog[0] || { capKw: s.unitCapKw || 100 })
                    : { capKw: s.unitCapKw || 100 };
                s.unitCapKw = curItem.capKw;
                s.derateFactor = Math.round(derateOf(curItem) * 1000) / 1000;
                SizingEngine._buildPreview(s, derateOf, { sys: fwSys, designCond, liquid: false });
                const red = s.redundancy || 'N+1';
                s.redundancy = red;
                if (!s.runMode) s.runMode = 'standby';
                if (SizingEngine.isPumpItem(s)) { SizingEngine._evaluatePump(s, fwSys, red); return; }
                s.requiredUnits = SizingEngine.requiredQty(s.requiredKw, s.unitCapKw, s.derateFactor, red);
                s.requiredUnitsN1 = s.requiredUnits;
                if (!s.userEdited && s.selectedQty < s.requiredUnits) s.selectedQty = s.requiredUnits;
                const standby = SizingEngine.standbyUnits(s.selectedQty, red);
                const activeUnits = Math.max(0, (s.selectedQty || 0) - standby);
                s.effectiveCapKw = Math.round(activeUnits * s.unitCapKw * s.derateFactor);
                const minUnits = SizingEngine.minAllowedQty(red);
                s.passed = (s.effectiveCapKw >= s.requiredKw) && (s.selectedQty >= minUnits);
                const derateNote = (s.derateFactor < 0.999) ? t('sizing.derateNote', { factor: s.derateFactor.toFixed(2) }) : '';
                s.requiredText = (red === 'N+1')
                    ? t('sizing.requiredN1', { reqKw: s.requiredKw.toFixed(1), n1: s.requiredUnits, derateNote })
                    : t('sizing.requiredWithRedundancy', { reqKw: s.requiredKw.toFixed(1), redundancy: red, minUnits: s.requiredUnits, derateNote });
            });
        },

        validateCdu(cduSys, hyd, designCond, archDesc) {
            const pipeTxt = SizingEngine._pipeCheckText(hyd, 'sizing.checkCduPipe');
            const cduArchDesc = archDesc || ((typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(cduSys?.architecture) : null);
            const dCond = designCond || ((typeof root.AppStore !== 'undefined' && root.AppStore.designConditions) ? root.AppStore.designConditions() : { designDb: 35.0, designWb: 28.0 });
            const designWb = dCond?.designWb ?? 28.0;

            const trimChillerForCheck = cduSys.sizing?.find(s => s.key === 'trim_chiller');
            const hasTerminal = (cduSys.sizing || []).some(s => s.role === 'terminal' || s.key === 'cdu_unit');
            const checks = [];
            if (hasTerminal) {
                checks.push(
                    t('sizing.checkCduCap', {
                        mark: cduSys.sizing?.[0]?.passed ? '✓' : '✗',
                        cap: cduSys.sizing?.[0]?.effectiveCapKw,
                        status: cduSys.sizing?.[0]?.passed ? t('sizing.statusOk') : t('sizing.statusFail')
                    }),
                    cduSys.sizing?.[1] ? t('sizing.checkItemCap', {
                        mark: cduSys.sizing[1].passed ? '✓' : '✗',
                        label: cduSys.sizing[1].label,
                        cap: cduSys.sizing[1].effectiveCapKw,
                        status: cduSys.sizing[1].passed ? t('sizing.statusOk') : t('sizing.statusFail')
                    }) : ''
                );
            } else {
                (cduSys.sizing || []).forEach(item => {
                    checks.push(t('sizing.checkItemCap', {
                        mark: item.passed ? '✓' : '✗',
                        label: item.label,
                        cap: item.effectiveCapKw,
                        status: item.passed ? t('sizing.statusOk') : t('sizing.statusFail')
                    }));
                });
            }
            checks.push(
                pipeTxt,
                trimChillerForCheck ? t('sizing.checkTrimMode3', {
                    mark: trimChillerForCheck.maxMechanicalPassed ? '✓' : '⚠',
                    req: trimChillerForCheck.maxMechanicalKw,
                    avail: trimChillerForCheck.effectiveCapKw,
                    note: trimChillerForCheck.maxMechanicalPassed ? t('sizing.trimAdequate') : t('sizing.trimInadequate')
                }) : ''
            );

            // Q-1: Trim chiller CEWT envelope check at extreme/peak heat conditions
            if (trimChillerForCheck) {
                const opPeak = (root.AppStore?.trimOperatingPoint) ? root.AppStore.trimOperatingPoint(cduSys, root.CoolingArchHelpers.trimPeakWeather(dCond)) : {};
                if (opPeak && typeof opPeak.tCewt === 'number') {
                    const curItem = trimChillerForCheck.catalog?.find(c => c.model === trimChillerForCheck.selectedModel) || trimChillerForCheck.catalog?.[0] || {};
                    let limit = (typeof root.A === 'function') ? root.A('chiller_max_cewt_standard_c') : 45.0;
                    const htLimit = (typeof root.A === 'function') ? root.A('chiller_max_cewt_hightemp_c') : 60.0;
                    if (typeof curItem.max_cewt_c === 'number') {
                        limit = curItem.max_cewt_c;
                    } else {
                        const cat = `${curItem.category || ''} ${curItem.model || ''} ${curItem.name || ''}`.toLowerCase();
                        if (cat.includes('high temp') || cat.includes('heat pump') || cat.includes('heat-pump')) {
                            limit = htLimit;
                        }
                    }
                    if (opPeak.tCewt > limit) {
                        checks.push(t('sizing.warnTrimCewt', { cewt: opPeak.tCewt.toFixed(1), limit: limit.toFixed(1) }));
                    }
                }
            }

            // P4-6: R-f D5 warning for water_chiller
            const isWaterChiller = cduArchDesc?.id === 'water_chiller' || cduSys?.architecture === 'water_chiller' || !!cduArchDesc?.flags?.isWaterChiller;
            if (isWaterChiller) {
                const towerApp = root.CoolingArchHelpers.condenserApproachC(cduSys, 'liquid');
                const hasPhe = cduSys?.hasPhe ?? false;
                const pheApp = cduSys?.pheApproachC ?? 2.0;
                const fwsSupplyC = cduSys?.fwsSupplyC ?? 40.0;
                if ((designWb + towerApp + (hasPhe ? pheApp : 0)) < fwsSupplyC) {
                    checks.push(t('sizing.warnTowerApproach'));
                }
            }

            // Y-3: pure dry cooler warning when peakDb + dcApproach + pheApproach > fwsSupplyC
            const isDryCoolerPure = cduArchDesc?.id === 'dry_cooler_pure' || cduSys?.architecture === 'dry_cooler_pure';
            if (isDryCoolerPure) {
                const peak = dCond?.peakDb;
                const peakVal = peak?.value ?? dCond?.maxDb;
                if (peakVal != null && Number.isFinite(peakVal)) {
                    const dcApproach = cduSys?.dryCoolerApproachC ?? 5.0;
                    const hasPhe = cduSys?.hasPhe !== undefined ? !!cduSys.hasPhe : true;
                    const pheApproach = hasPhe ? (cduSys?.pheApproachC ?? 2.0) : 0.0;
                    const fwsSupplyC = cduSys?.fwsSupplyC ?? 40.0;
                    const tSupplyPeak = peakVal + dcApproach + pheApproach;
                    if (tSupplyPeak > fwsSupplyC) {
                        checks.push(t('sizing.warnPureDcPeak', { peak: peakVal, tSupply: tSupplyPeak.toFixed(1), design: fwsSupplyC }));
                    }
                }
            }

            return {
                ok: (cduSys.sizing || []).every(s => s.passed),
                checks: checks.filter(Boolean)
            };
        },

        validateFw(fwSys, hyd, archDesc) {
            const pipeTxt = SizingEngine._pipeCheckText(hyd, 'sizing.checkFwPipe');
            const fwArchDesc = archDesc || ((typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(fwSys?.architecture) : null);
            const sizing = fwSys?.sizing || [];
            const checks = [
                sizing[0] ? t('sizing.checkItemCap', {
                    mark: sizing[0].passed ? '✓' : '✗',
                    label: sizing[0].label,
                    cap: sizing[0].effectiveCapKw,
                    status: sizing[0].passed ? t('sizing.statusOk') : t('sizing.statusFail')
                }) : '',
                sizing[1] ? t('sizing.checkItemCap', {
                    mark: sizing[1].passed ? '✓' : '✗',
                    label: sizing[1].label,
                    cap: sizing[1].effectiveCapKw,
                    status: sizing[1].passed ? t('sizing.statusOk') : t('sizing.statusFail')
                }) : '',
                sizing[2] ? t('sizing.checkItemCap', {
                    mark: sizing[2].passed ? '✓' : '✗',
                    label: sizing[2].label,
                    cap: sizing[2].effectiveCapKw,
                    status: sizing[2].passed ? t('sizing.statusOk') : t('sizing.statusFail')
                }) : '',
                pipeTxt
            ];
            if ((typeof root.CoolingArchHelpers !== 'undefined' && root.CoolingArchHelpers.isRdhxTerminal)
                ? root.CoolingArchHelpers.isRdhxTerminal(fwArchDesc, fwSys)
                : !!(fwArchDesc?.flags?.isRdhx || fwSys?.airTerminalType === 'rdhx')) {
                const roomDb = fwSys?.roomDbC;
                const roomRh = fwSys?.roomRhPct;
                const marginK = (typeof root.A === 'function') ? root.A('rdhx_dewpoint_margin_k') : 2.0;
                let dp, source;
                if (roomDb !== null && roomDb !== undefined && roomRh !== null && roomRh !== undefined && Number.isFinite(Number(roomDb)) && Number.isFinite(Number(roomRh))) {
                    const calcDp = (typeof root.calcDewPointC === 'function') ? root.calcDewPointC : (typeof calcDewPointC === 'function' ? calcDewPointC : null);
                    dp = calcDp ? calcDp(Number(roomDb), Number(roomRh)) : 15.0;
                    source = t('sizing.rdhxRoomCond', { db: Number(roomDb), rh: Number(roomRh) });
                } else {
                    dp = (typeof root.A === 'function') ? root.A('rdhx_default_room_dp_c') : 15.0;
                    source = t('sizing.rdhxAshraeDefault');
                }
                const limit = dp + marginK;
                const chwSup = fwSys?.chwSupplyC ?? 12.0;
                if (chwSup < limit) {
                    checks.push(t('sizing.warnRdhxCondensation', { sup: chwSup.toFixed(1), limit: limit.toFixed(1), dp: dp.toFixed(1), source }));
                }
            }
            return {
                ok: sizing.every(s => s.passed),
                checks: checks.filter(Boolean)
            };
        }
    };

    root.SizingEngine = SizingEngine;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
