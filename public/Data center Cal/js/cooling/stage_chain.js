'use strict';
/**
 * stage_chain.js - Cooling Stage Chain Pipeline
 * Evaluates series cooling stage pipelines: economizers precool water from return to supply,
 * mechanical chillers trim remaining load, and condenser heat is rejected to specified heat sinks.
 */
(function (root) {
    const CoolingStages = root.CoolingStages;
    if (!CoolingStages) {
        throw new Error('CoolingStages must be loaded before stage_chain.js');
    }

    // Register built-in fc_coil stage (air-cooled chiller economizer coil)
    if (!CoolingStages.has('fc_coil')) {
        CoolingStages.register('fc_coil', {
            availableTemp(ctx) {
                const approach = ctx.approach_c ?? ctx.params?.approach_c ?? ((typeof root.A === 'function') ? root.A('air_chiller_fc_coil_approach_c') : 4.0);
                const w = ctx.w || { db: 25, wb: 20 };
                return w.db + approach;
            },
            rejectionCost(ctx, Q_reject_kw, isFullFc) {
                const kwPerKw = ctx.params?.kw_per_kw ?? ((typeof root.A === 'function') ? root.A('air_chiller_fc_fan_kw_per_kw') : 0.05);
                return { fanKw: Q_reject_kw * kwPerKw, waterM3: 0 };
            },
            simulate(ctx) {
                const Q_kw = ctx.Q_kw || 0;
                const T_avail = this.availableTemp(ctx);
                const t_supply_c = ctx.t_supply_c ?? 12.0;
                const isFc = T_avail <= t_supply_c;
                const cost = this.rejectionCost(ctx, Q_kw, isFc);
                return {
                    Q_removed_kw: Q_kw,
                    t_out_c: t_supply_c,
                    fanKw: cost.fanKw,
                    pumpKw: 0,
                    compressorKw: 0,
                    waterM3: 0,
                    rejectToSinkKw: 0,
                    mode: isFc ? 'free' : 'mechanical',
                    deficitKw: 0,
                    diag: { T_avail }
                };
            }
        });
    }

    /**
     * V13.2：板熱 (PHE) 判斷統一規則。
     *  - 自然冷卻＋冰機串聯且該級宣告 hasPhe（Trim／WSE）：板熱是架構必要設備，一律視為有，
     *    不受前一個架構殘留的 sys.hasPhe=false 影響。
     *  - 純自然冷卻：與選型、水力、畫面共用 CoolingArchHelpers.archHasPhe。
     */
    function resolveHasPhe(economizer, mechanical, sys, arch) {
        if (mechanical && economizer.hasPhe === true) return true;
        const H = root.CoolingArchHelpers;
        if (!mechanical && arch && H && typeof H.archHasPhe === 'function') return H.archHasPhe(arch, sys);
        return (sys.hasPhe !== undefined && sys.hasPhe !== null) ? !!sys.hasPhe : (economizer.hasPhe ?? false);
    }

    /**
     * Executes a cooling stage chain.
     * @param {Array<Object>} stages Array of stage descriptors
     * @param {Object} ctx Simulation context { Q_kw, sys, w, t_supply_c, t_return_c, equip, loadRatio, fanMinSpeed, ... }
     * @param {Object} [arch] Parent architecture descriptor (optional)
     * @returns {Object} Simulation result conforming to simulateHour contract + op (OperatingPoint)
     */
    function runStageChain(stages, ctx, arch) {
        const Q_kw = ctx.Q_kw || 0;
        if (Q_kw <= 0) {
            const emptyRes = (typeof root.CoolingArchHelpers !== 'undefined')
                ? root.CoolingArchHelpers.emptyHourResult()
                : {
                    pumpKw: 0,
                    fanKw: 0,
                    compressorKw: 0,
                    waterM3: 0,
                    mode: 'free',
                    deficitKw: 0,
                    heatRemovedKw: 0,
                    mechLoadKw: 0,
                    diag: {}
                };
            emptyRes.terminalKw = ctx.terminalKw || 0;
            emptyRes.pumpKw = ctx.pumpKw || 0;
            emptyRes.op = null;
            return emptyRes;
        }

        const sys = ctx.sys || {};
        const w = ctx.w || { db: 25, wb: 20 };
        const t_supply_c = ctx.t_supply_c ?? sys.fwsSupplyC ?? sys.chwSupplyC ?? 42.0;
        const t_return_c = ctx.t_return_c ?? sys.fwsReturnC ?? sys.chwReturnC ?? 54.0;
        const loadRatio = ctx.loadRatio ?? 1.0;
        const fanMinSpeed = ctx.fanMinSpeed ?? 0.20;

        const stageList = stages || [];
        const economizer = stageList.find(s => s.role === 'economizer');
        const mechanical = stageList.find(s => s.role === 'mechanical');

        // Check if arch provides a custom operatingPoint method (e.g. liquid_dry_cooler_trim)
        let op = null;
        if (arch && typeof arch.operatingPoint === 'function') {
            op = arch.operatingPoint(sys, w, ctx.equip);
        }

        let fanKw = 0;
        let compressorKw = 0;
        let waterM3 = 0;
        let deficitKw = 0;
        let mechLoadKw = 0;
        let heatRemovedKw = 0;            // V13.2：由各設備實際帶走的熱加總，不再用「負載 − 不足量」反推
        let chillerEnvelopeExceeded = false;
        let mode = 'free';
        let diag = {};

        if (economizer && mechanical) {
            // Combined Economizer + Mechanical Chiller (e.g. Dry Cooler + Trim, Air-Cooled Chiller + FC, WSE)
            const ecoStage = CoolingStages.get(economizer.type);
            const ecoParams = economizer.params || {};
            const approach = economizer.type === 'fc_coil'
                ? (ecoParams.approach_c ?? ((typeof root.A === 'function') ? root.A('air_chiller_fc_coil_approach_c') : 4.0))
                : (ecoParams.approach_c ?? (economizer.type === 'evap_tower' || economizer.type === 'closed_tower' ? (sys.ctApproachC ?? ((typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0)) : (sys.dryCoolerApproachC || 5.0)));
            const hasPhe = resolveHasPhe(economizer, mechanical, sys, arch);
            const pheApproach = hasPhe
                ? (ecoParams.hx_approach_c ?? sys.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0))
                : 0.0;

            const stageCtx = {
                ...ctx,
                sys,
                w,
                t_supply_c,
                t_return_c,
                loadRatio,
                fanMinSpeed,
                approach_c: approach,
                hasPhe,
                hx_approach_c: pheApproach,
                params: ecoParams,
                devices: ctx.equip?.[economizer.equipKey || economizer.type]
            };

            let eco;
            let isFullFc;
            let chillerFraction;
            let T_avail;

            if (op) {
                eco = op;
                isFullFc = (op.mode === 'free' || op.mode === (root.FreeCoolingEngine?.MODE?.FULL_FC || 'FULL_FC'));
                chillerFraction = op.chiller_fraction ?? 0;
                T_avail = op.tDc ? (op.tDc + pheApproach) : (ecoStage.availableTemp(stageCtx) + pheApproach);
            } else {
                T_avail = ecoStage.availableTemp(stageCtx) + pheApproach;
                eco = (typeof root.FreeCoolingEngine?.calcSeriesEconomizer === 'function')
                    ? root.FreeCoolingEngine.calcSeriesEconomizer(T_avail, t_supply_c, t_return_c)
                    : {
                        fc_fraction: T_avail <= t_supply_c ? 1.0 : 0.0,
                        chiller_fraction: T_avail <= t_supply_c ? 0.0 : 1.0,
                        mode: T_avail <= t_supply_c ? 'FULL_FC' : 'MECH',
                        t_precooled_c: Math.min(t_return_c, Math.max(t_supply_c, T_avail))
                    };
                const mode = (typeof root.CoolingArchHelpers !== 'undefined')
                    ? root.CoolingArchHelpers.modeFromEco(eco)
                    : ((eco.mode === (root.FreeCoolingEngine?.MODE?.FULL_FC || 'FULL_FC')) ? 'free' : (eco.chiller_fraction >= 1.0 ? 'mechanical' : 'partial'));
                isFullFc = (mode === 'free');
                chillerFraction = isFullFc ? 0 : eco.chiller_fraction;
            }

            const Q_fc = isFullFc ? Q_kw : (Q_kw * (1.0 - chillerFraction));
            const Q_mech = isFullFc ? 0 : (Q_kw * chillerFraction);
            mechLoadKw = Q_mech;

            // Economizer fan (fc_coil) — 只排自然冷卻量，與冰機冷凝風扇無關
            if (economizer.type === 'fc_coil') {
                const ecoCost = ecoStage.rejectionCost(stageCtx, Q_fc, isFullFc);
                fanKw = ecoCost.fanKw;
                waterM3 = ecoCost.waterM3 || 0;
            }

            // Mechanical Chiller simulation
            let chRes = null;
            if (Q_mech > 0) {
                const mechStage = CoolingStages.get(mechanical.type);
                let t_chws_c;
                let t_cewt_c;
                let fallbackCop;

                const fwBaseCop = (typeof root.CoolingArchHelpers !== 'undefined')
                    ? root.CoolingArchHelpers.chillerFallbackCop(t_supply_c)
                    : (t_supply_c >= 20 ? 5.8 : (t_supply_c >= 12 ? 4.2 : 3.0));

                if (mechanical.chillerType === 'water_cooled') {
                    if (arch?.flags?.isTrim) {
                        t_chws_c = op?.tChws ?? Math.min(30, t_supply_c - 7);
                        t_cewt_c = op?.tCewt ?? (w.db + 5.0);
                        fallbackCop = mechanical.fallbackCop ?? ctx.trimCop ?? ctx.fallbackCop ?? 6.2;
                    } else {
                        const towerApproach = approach;   // V13.3：與自然冷卻同一座水塔、同一個 approach（原本固定讀假設值）
                        const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
                        t_chws_c = op?.temps?.chwSup ?? t_supply_c;
                        t_cewt_c = op?.temps?.condIn ?? Math.max(minCewt, w.wb + towerApproach);
                        fallbackCop = mechanical.fallbackCop ?? (sys.chwSupplyC !== undefined ? fwBaseCop : 5.5);
                    }
                } else {
                    t_chws_c = t_supply_c;
                    fallbackCop = mechanical.fallbackCop ?? fwBaseCop;
                }

                chRes = mechStage.simulate({
                    ...ctx,
                    Q_kw: Q_mech,
                    chillerType: mechanical.chillerType,
                    t_chws_c,
                    t_cewt_c,
                    fallbackCop,
                    devices: ctx.equip?.[mechanical.equipKey] || ctx.equip?.chillers
                });

                compressorKw = chRes.compressorKw;
                if (chRes.deficitKw) deficitKw += chRes.deficitKw;
            }

            // R6 P0-F1: 串聯冰機的冷凝熱與預冷熱同排至外部排熱設備 → Q_reject = 實際移除熱 + 壓縮機功
            // V13.3：冰機容量不足時，沒帶走的熱不會到排熱設備（原本仍用全部負載，耗水與風扇高估）
            const rejectKw = Q_fc + (chRes ? chRes.Q_removed_kw : 0) + compressorKw;
            if (economizer.type === 'evap_tower' && mechanical.condenserSink === 'evap_tower') {
                // 冷卻塔同時擔任 WSE 與冰機冷凝排熱：自然冷卻時依冰水出水溫基準調速，機械模式依冷凝設計濕球調速
                const towerCtx = { ...stageCtx, devices: ctx.equip?.[economizer.equipKey] || ctx.equip?.cooling_tower || [] };
                if (!isFullFc) towerCtx.isCondenserRejection = true;
                fanKw = ecoStage.rejectionCost(towerCtx, rejectKw, isFullFc).fanKw;
            } else if (economizer.type !== 'fc_coil') {
                const ecoCost = ecoStage.rejectionCost(stageCtx, rejectKw, isFullFc);
                fanKw = ecoCost.fanKw;
                waterM3 = ecoCost.waterM3 || 0;
            }

            // Evaporative water consumption for water-cooled chiller systems
            if (economizer.type === 'evap_tower' && mechanical.condenserSink === 'evap_tower') {
                const evapFactor = ctx.evapFactor ?? ((typeof root.A === 'function') ? root.A('ct_evap_m3h_per_kw') : 0.00124);
                const cycles = ctx.cycles ?? (sys.cyclesOfConcentration || ((typeof A === 'function') ? A('ct_cycles') : 5));
                const evap = rejectKw * evapFactor;
                const bd = evap / Math.max(1, cycles - 1);
                waterM3 = evap + bd;
            }

            mode = isFullFc ? 'free' : ((eco.mode === (root.FreeCoolingEngine?.MODE?.PARTIAL_FC || 'PARTIAL_FC') || eco.mode === 'partial') ? 'partial' : 'mechanical');
            heatRemovedKw = Q_fc + (chRes ? chRes.Q_removed_kw : 0);
            chillerEnvelopeExceeded = !!chRes?.exceedsEnvelope;
            diag = { eco, chRes, op, T_avail, isFullFc };

        } else if (economizer) {
            // Pure Economizer (e.g. Pure Dry Cooler, Closed Cooling Tower, Adiabatic Tower)
            const ecoStage = CoolingStages.get(economizer.type);
            const ecoParams = economizer.params || {};
            const approach = ecoParams.approach_c ?? (economizer.type === 'closed_tower' || economizer.type === 'evap_tower' ? (sys.ctApproachC ?? ((typeof root.A === 'function') ? root.A('design_rej_approach_c') : 5.0)) : (sys.dryCoolerApproachC ?? 5.0));
            const hasPhe = resolveHasPhe(economizer, mechanical, sys, arch);
            const pheApproach = hasPhe ? (ecoParams.hx_approach_c ?? sys.pheApproachC ?? 2.0) : 0.0;

            const stageCtx = {
                ...ctx,
                sys,
                w,
                t_supply_c,
                t_return_c,
                loadRatio,
                fanMinSpeed,
                approach_c: approach,
                hasPhe,
                hx_approach_c: pheApproach,
                params: ecoParams,
                isPureEconomizer: true,
                devices: ctx.equip?.[economizer.equipKey || economizer.type]
            };

            const T_avail = ecoStage.availableTemp(stageCtx) + pheApproach;
            const isFc = T_avail <= t_supply_c;
            const cost = ecoStage.rejectionCost(stageCtx, Q_kw, isFc);
            fanKw = cost.fanKw;
            waterM3 = cost.waterM3 || 0;

            if (!isFc) {
                const tempOvershoot = T_avail - t_supply_c;
                const unservedRatio = Math.min(1.0, tempOvershoot / Math.max(1.0, t_return_c - t_supply_c));
                deficitKw = Math.round(Q_kw * unservedRatio);
            }

            heatRemovedKw = Math.max(0, Q_kw - deficitKw);
            mode = isFc ? 'free' : 'partial';
            diag = { T_avail, isFc, cost };

        } else if (mechanical) {
            // Mechanical only (e.g. Liquid Water Chiller, District CHW)
            const mechStage = CoolingStages.get(mechanical.type);
            const mechDevices = ctx.equip?.[mechanical.equipKey] || ctx.equip?.chillers || ctx.devices;
            const fallbackCop = mechanical.fallbackCop ?? 5.5;

            const chRes = mechStage.simulate({
                ...ctx,
                Q_kw,
                chillerType: mechanical.chillerType,
                t_chws_c: ctx.t_supply_c ?? sys.fwsSupplyC,
                fallbackCop,
                devices: mechDevices
            });

            compressorKw = chRes.compressorKw;
            deficitKw = chRes.deficitKw || 0;
            mechLoadKw = Q_kw;
            heatRemovedKw = chRes.Q_removed_kw;
            chillerEnvelopeExceeded = !!chRes.exceedsEnvelope;
            mode = 'mechanical';

            if (mechanical.condenserSink) {
                const sinkStage = CoolingStages.get(mechanical.condenserSink);
                const sinkCost = sinkStage.rejectionCost({
                    ...ctx,
                    isCondenserRejection: true,
                    heatLoadKw: Q_kw,
                    devices: ctx.equip?.[mechanical.sinkEquipKey || 'cooling_tower']
                }, chRes.rejectToSinkKw, false);
                fanKw = sinkCost.fanKw;
                waterM3 = sinkCost.waterM3 || 0;
            }

            diag = { chRes };
        }

        return {
            terminalKw: ctx.terminalKw || 0,
            pumpKw: ctx.pumpKw || 0,
            fanKw,
            compressorKw,
            waterM3,
            mode,
            deficitKw,
            heatRemovedKw,
            mechLoadKw,
            chillerEnvelopeExceeded,
            op: op || {
                mode,
                fc_fraction: 1.0 - (mechLoadKw / Math.max(1, Q_kw)),
                chiller_fraction: mechLoadKw / Math.max(1, Q_kw),
                temps: {
                    fwsRet: t_return_c,
                    fwsPre: t_supply_c,
                    fwsSup: t_supply_c,
                    chwSup: t_supply_c,
                    chwRet: t_return_c
                }
            },
            diag
        };
    }

    root.runStageChain = runStageChain;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
