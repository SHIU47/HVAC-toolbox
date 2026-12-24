'use strict';
/**
 * liquid_adiabatic_trim.js - Adiabatic Cooling Tower + Series Trim Chiller (V13)
 */
(function (root) {
    const CoolingArchRegistry = root.CoolingArchRegistry;
    const CoolingStages = root.CoolingStages;
    if (!CoolingArchRegistry || !CoolingStages) {
        throw new Error('CoolingArchRegistry and CoolingStages must be loaded before liquid_adiabatic_trim.js');
    }
    const t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p, fb) : (fb || k));

    CoolingArchRegistry.register({
        id: 'adiabatic_trim',
        aliases: [],
        loop: 'liquid',
        get optionLabel() { return t('arch.adiabatic_trim.option', null, '絕熱乾冷器 + 串聯修整冰機 (Adiabatic + Trim Chiller / 節水無缺口)'); },
        get cardLabel() { return t('arch.adiabatic_trim.card', null, '絕熱塔 + Trim 冰機'); },
        get pillLabel() { return t('arch.adiabatic_trim.pill', null, '絕熱+Trim'); },
        get dashboardLabel() { return t('arch.adiabatic_trim.dashboard', null, '絕熱乾冷器 + 修整冰機 (Adiabatic + Trim Chiller)'); },
        flags: { hasMechanical: true, consumesWater: true, isTrim: true, isAdiabatic: true, isOutdoor: true },
        terminal: 'cdu',
        schematic: 'series_trim',
        params: [
            { key: 'dryCoolerApproachC', default: 5.0, min: 0, max: 15, step: 0.5, unit: '°C' },
            { key: 'pheApproachC', default: 2.0, min: 0, max: 10, step: 0.5, unit: '°C' },
            {
                key: 'adiabaticSaturationEfficiencyPct',
                archSpecific: true,
                get label() { return t('arch.param.adiabaticSaturationEff', null, '噴霧飽和效率 (%)'); },
                idPrefix: 'atTrimSatEffIn_',
                default: 85.0,
                min: 0,
                max: 100,
                step: 1,
                unit: '%'
            },
            {
                key: 'adiabaticDrySwitchpointC',
                archSpecific: true,
                nullable: true,
                get label() { return t('arch.param.drySwitchpoint', null, '乾式切換點 (°C，留空=自動估算)'); },
                idPrefix: 'atTrimSwitchpointIn_',
                step: 0.5,
                unit: '°C',
                placeholder: (sys) => {
                    const dcApp = sys?.dryCoolerApproachC ?? 5.0;
                    const pheApp = sys?.pheApproachC ?? 2.0;
                    const est = (sys?.fwsSupplyC ?? 40.0) - dcApp - pheApp;
                    return t('arch.param.estValue', { est: est.toFixed(1) }, `估算值 ${est.toFixed(1)}°C`);
                }
            }
        ],
        get paramPanelTitle() { return t('arch.param.adiabaticTrimTitle', null, '絕熱塔 + Trim 冰機 (Adiabatic + Trim) 專屬參數:'); },
        equipment: [
            {
                key: 'cdu_unit',
                get label() { return t('equip.cdu_unit', null, 'CDU 液冷分配主機 (Cooling Distribution Unit)'); },
                category: 'CDU',
                catalog: 'cdu',
                role: 'terminal',
                defaultModel: 'CoolIT CDU 100kW (標準)',
                defaultUnitCapKw: 100,
                requiredKw: (ctx) => ctx.reqKw,
                calcQty: (reqKw, cap) => {
                    const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 100)));
                    return { qty: minUnits + 1, n1: minUnits + 1 };
                },
                derate: (curItem, ctx) => {
                    if (typeof root.CDUEngine === 'undefined') return 1.0;
                    return root.CDUEngine.deratedCapacityKW(curItem.capKw, ctx.sys?.fwsSupplyC)?.derate_factor ?? 1.0;
                }
            },
            {
                key: 'adiabatic_tower',
                get label() { return t('equip.adiabatic_tower', null, 'Adiabatic Tower 絕熱噴淋冷卻塔'); },
                category: 'AdiabaticTower',
                catalog: 'dry_cooler',
                role: 'heat_rejection',
                resolver: 'tower',
                defaultModel: 'BAC Trillium 2000kW Closed-Loop',
                defaultUnitCapKw: 2000,
                requiredKw: (ctx) => ctx.reqKw,
                calcQty: (reqKw, cap) => {
                    const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 1000)));
                    return { qty: minUnits + 1, n1: minUnits + 1 };
                },
                derate: (curItem, ctx) => {
                    if (typeof root.CoolingTowerEngine === 'undefined') return 1.0;
                    const spec = { heat_rejection_kw: curItem.capKw || curItem.heat_rejection_kw, rated_wb_c: curItem.wet_bulb_design_c };
                    return root.CoolingTowerEngine.deratedCapacityKW(spec, ctx.designCond.designWb)?.derate_factor ?? 1.0;
                }
            },
            {
                key: 'cdu_pump',
                get label() { return t('equip.cdu_pump', null, 'CDU Primary Pump 一次側設施循環水泵'); },
                category: 'Pump',
                catalog: 'pump',
                role: 'pump',
                defaultModel: 'Grundfos TPE 5.5kW Inverter Pump (標準)',
                defaultUnitCapKw: 5.5,
                requiredKw: (ctx) => ctx.hydKw || 5.5,
                calcQty: () => ({ qty: 3, n1: 3 })
            },
            {
                key: 'trim_chiller',
                get label() { return t('equip.trim_chiller', null, 'In-line Trim Chiller 輔助修整冰機 (NVIDIA Mode 2/3 機械製冷)'); },
                category: 'Chiller',
                catalog: 'chiller_water',
                role: 'chiller',
                chillerType: 'water_cooled',
                defaultModelIndex: 0,
                defaultUnitCapKw: 500,
                requiredKw: (ctx) => {
                    const designCond = (typeof ctx.helpers?.designConditions === 'function')
                        ? ctx.helpers.designConditions()
                        : (root.AppStore?.designConditions ? root.AppStore.designConditions() : { designDb: 34.0, designWb: 28.0, maxDb: 38.0 });
                    const peakDb = designCond.peakDb?.value ?? designCond.maxDb ?? ((designCond.designDb ?? 34.0) + 3.0);
                    const peakWb = designCond.designWb ?? 28.0;
                    const arch = root.CoolingArchRegistry.get('adiabatic_trim');
                    const opPeak = arch.operatingPoint(ctx.sys || {}, { db: peakDb, wb: peakWb });
                    const frac = opPeak.chiller_fraction ?? 0;
                    return ctx.reqKw > 0 ? Math.max(50, Math.round(ctx.reqKw * frac)) : 0;
                },
                extraProps: (ctx) => {
                    const designCond = (typeof ctx.helpers?.designConditions === 'function')
                        ? ctx.helpers.designConditions()
                        : (root.AppStore?.designConditions ? root.AppStore.designConditions() : { designDb: 34.0, designWb: 28.0, maxDb: 38.0 });
                    const peakDb = designCond.peakDb?.value ?? designCond.maxDb ?? ((designCond.designDb ?? 34.0) + 3.0);
                    const peakWb = designCond.designWb ?? 28.0;
                    const arch = root.CoolingArchRegistry.get('adiabatic_trim');
                    const opPeak = arch.operatingPoint(ctx.sys || {}, { db: peakDb, wb: peakWb });
                    return {
                        peakRatio: opPeak.chiller_fraction ?? 0,
                        maxMechanicalKw: Math.round(ctx.reqKw)
                    };
                },
                calcQty: (reqKw, cap) => {
                    const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 500)));
                    return { qty: minUnits + 1, n1: minUnits + 1 };
                },
                derate: (curItem, ctx) => {
                    if (typeof root.ChillerEngine === 'undefined') return 1.0;
                    const peakDb = ctx.designCond?.peakDb?.value ?? ctx.designCond?.maxDb ?? ((ctx.designCond?.designDb ?? 34.0) + 3.0);
                    const peakWb = ctx.designCond?.designWb ?? 28.0;
                    const arch = root.CoolingArchRegistry.get('adiabatic_trim');
                    const opPeak = arch.operatingPoint(ctx.sys || {}, { db: peakDb, wb: peakWb });
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'water_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        category: curItem.category
                    };
                    return root.ChillerEngine.deratedCapacityKW(spec, opPeak.tChws, opPeak.tCewt, peakDb)?.derate_factor ?? 1.0;
                }
            },
            root.CoolingArchHelpers.pumpEquipment('rej_pump', 'Heat Rejection Loop Pump 排熱側循環泵', () => true),
            root.CoolingArchHelpers.pumpEquipment('chw_pump', 'Trim CHW Pump Trim 冰機冰水泵')
        ],

        stages: [
            { type: 'adiabatic', role: 'economizer', hasPhe: true, equipKey: 'adiabatic_tower' },
            { type: 'chiller', role: 'mechanical', chillerType: 'water_cooled', equipKey: 'trim_chiller', fallbackCop: 6.2 }
        ],

        operatingPoint(sys, w, equip, opts) {
            const db_c = (typeof w === 'number') ? w : (w?.db ?? 25.0);
            const wb_c = (typeof w === 'object' && w?.wb !== undefined) ? w.wb : (typeof w === 'number' ? w * 0.8 : 20.0);
            const tSup = sys?.fwsSupplyC ?? 40.0;
            const tRet = sys?.fwsReturnC ?? 55.0;
            const dcApp = sys?.dryCoolerApproachC ?? 5.0;
            const pheApp = sys?.pheApproachC ?? 2.0;
            const satEff = (sys?.adiabaticSaturationEfficiencyPct ?? 85) / 100;
            const drySwitchpoint = (sys?.adiabaticDrySwitchpointC !== undefined && sys?.adiabaticDrySwitchpointC !== null && sys?.adiabaticDrySwitchpointC !== '')
                ? Number(sys.adiabaticDrySwitchpointC)
                : (tSup - dcApp - pheApp);
            const isDry = db_c <= drySwitchpoint;
            const effectiveDb = isDry ? db_c : (db_c - (db_c - wb_c) * satEff);
            const tDc = effectiveDb + dcApp;
            const eco = (typeof root.FreeCoolingEngine?.calcSeriesEconomizer === 'function')
                ? root.FreeCoolingEngine.calcSeriesEconomizer(tDc + pheApp, tSup, tRet)
                : { fc_fraction: (tDc + pheApp <= tSup ? 1.0 : 0.0), chiller_fraction: (tDc + pheApp <= tSup ? 0.0 : 1.0), mode: (tDc + pheApp <= tSup ? 'FULL_FC' : 'MECH'), t_precooled_c: Math.min(tRet, Math.max(tSup, tDc + pheApp)) };
            const tPre = eco.t_precooled_c;
            const tChws = sys?.trimChwSupplyC ?? Math.min(30, tSup - 7);
            const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
            const tCewt = Math.max(minCewt, tDc + (tRet - tPre));
            const trimFrac = eco.chiller_fraction || 0;
            const mode = (trimFrac <= 0 && isDry) ? 'free' : (trimFrac < 1.0 ? 'partial' : 'mechanical');
            const fullThresh = Number((tSup - dcApp - pheApp).toFixed(1));
            const mechThresh = Number((tRet - dcApp - pheApp).toFixed(1));
            const trimChwDtC = sys?.trimChwDtC ?? ((typeof root.A === 'function') ? root.A('trim_chw_dt_default_c') : 5.0);
            const chwRet = tChws + trimChwDtC;

            const Q_liq = sys?.designBasis?.liq_load_kw || opts?.qKw || 1000;
            const Q_trim = Math.round(Q_liq * trimFrac);
            let chillerKw = 0;
            let chillerCop = 6.2;
            let pComp = 0;
            if (opts?.withChiller && Q_trim > 0) {
                chillerKw = Q_trim;
                const stageChiller = root.CoolingStages?.get('chiller');
                const chillers = equip?.trim_chiller || equip?.chillers || [];
                if (stageChiller) {
                    const simRes = stageChiller.simulate({
                        Q_kw: Q_trim,
                        devices: chillers,
                        t_chws_c: tChws,
                        t_cewt_c: tCewt,
                        w: { db: db_c, wb: wb_c },
                        chillerType: 'water_cooled',
                        fallbackCop: 6.2
                    });
                    pComp = simRes.compressorKw || 0;
                    chillerCop = pComp > 0 ? Number((Q_trim / pComp).toFixed(2)) : 6.2;
                } else {
                    pComp = Q_trim / 6.2;
                }
            }
            const dtFws = Math.max(0.5, tRet - tSup);
            const m_cp = Math.max(1, Q_liq) / dtFws;
            const condOut = Number((Q_trim > 0 ? (tCewt + (Q_trim + pComp) / m_cp) : tCewt).toFixed(1));

            return {
                ...eco,
                mode,
                isDry,
                effectiveDb,
                tDc,
                tPre,
                tChws,
                tCewt,
                tRet,
                tSup,
                chillerKw,
                chillerCop,
                pComp,
                temps: { fwsRet: tRet, fwsPre: tPre, fwsSup: tSup, dcOut: tDc, condIn: tCewt, condOut, chwSup: tChws, chwRet },
                thresholds: { basis: 'db_eff', switchpoint: Number(drySwitchpoint.toFixed(1)), full: fullThresh, mech: mechThresh }
            };
        },

        peakPoint(sys, design, equip) {
            const peakDb = design?.peakDb?.value ?? design?.maxDb ?? ((design?.designDb ?? 35.0) + 3.0);
            const peakBasis = design?.peakDb?.basis ?? t('schematic.peakBasisMaxDb', null, '年最高 DB');
            const designWb = design?.designWb ?? 28.0;
            const res = this.operatingPoint(sys, { db: peakDb, wb: designWb }, equip, { withChiller: true, design });
            return { ...res, db: peakDb, basis: peakBasis };
        },

        topology(sys, op, design, extra) {
            const equip = extra?.equip || design?.equip;
            if (!op) op = this.operatingPoint(sys, { db: design?.designDb ?? 35.0, wb: design?.designWb ?? 28.0 }, equip, { withChiller: true, design });
            const peak = this.peakPoint(sys, design, equip);
            const dcApp = sys?.dryCoolerApproachC ?? 5.0;
            const tSup = op?.temps?.fwsSup ?? sys?.fwsSupplyC ?? 40.0;
            const tPre = op?.temps?.fwsPre ?? tSup;
            const tChws = op?.temps?.chwSup ?? 30.0;
            const chwRet = op?.temps?.chwRet ?? (tChws + 5.0);
            const fullThresh = op?.thresholds?.full ?? 33.0;
            const drySp = op?.thresholds?.switchpoint ?? fullThresh;
            const mechThresh = op?.thresholds?.mech ?? 48.0;
            const modeHours = design?.cduModeHours || op?.cduModeHours || extra?.cduModeHours;
            const h1 = modeHours?.free !== undefined ? `${modeHours.free} h` : '';
            const h2 = modeHours?.partial !== undefined ? `${modeHours.partial} h` : '';
            const h3 = modeHours?.mechanical !== undefined ? `${modeHours.mechanical} h` : '';

            return {
                title: t('arch.adiabatic_trim.dashboard', null, '絕熱乾冷器 + 修整冰機'),
                referenceLabel: null,
                banners: [
                    { id: 'mode1', title: t('topo.adiabaticTrimM1', null, 'Mode 1 全乾式自然冷卻'), label: `${t('topo.adiabaticTrimM1', null, 'Mode 1 全乾式自然冷卻')} (DB ≤ ${drySp}°C)${h1 ? ' — ' + h1 : ''}`, sub: `DB ≤ ${drySp}°C`, detail: h1 || '—', tone: 'emerald' },
                    { id: 'mode2', title: t('topo.adiabaticTrimM2', null, 'Mode 2 噴霧預冷 / Trim 修整'), label: `${t('topo.adiabaticTrimM2', null, 'Mode 2 噴霧預冷 / Trim 修整')} (${drySp} < DB / eff ≤ ${mechThresh}°C)${h2 ? ' — ' + h2 : ''}`, sub: `${drySp} < DB / eff ≤ ${mechThresh}°C`, detail: h2 || '—', tone: 'amber' },
                    { id: 'mode3', title: t('topo.adiabaticTrimM3', null, 'Mode 3 全機械修整 + 冷凝排熱'), label: `${t('topo.adiabaticTrimM3', null, 'Mode 3 全機械修整 + 冷凝排熱')} (eff ≥ ${mechThresh}°C)${h3 ? ' — ' + h3 : ''}`, sub: `eff ≥ ${mechThresh}°C`, detail: h3 || '—', tone: 'red' }
                ],
                nodes: [
                    { id: 'it', kind: 'it', title: 'Compute Data Hall', lines: [t('topo.coldPlateLiq', null, 'Cold Plate 晶片液冷'), t('topo.chipWaterTemp', { sup: sys?.secSupplyC ?? ((typeof root.A === 'function') ? root.A('design_tcs_supply_c') : 45), ret: sys?.secReturnC ?? ((typeof root.A === 'function') ? root.A('design_tcs_return_c') : 55) }, `晶片水溫: ${sys?.secSupplyC ?? 45} ⇄ ${sys?.secReturnC ?? 55}°C`)] },
                    { id: 'cdu', kind: 'cdu', title: 'CDU Distribution' },
                    { id: 'hx_primary', kind: 'hx', title: 'Liquid-to-Liquid HX (Primary)', lines: [t('topo.priFreePreCool', null, '自然預冷 (Free Pre-Cool)'), t('topo.retPrecooled', { tPre }, `回水預冷至 ${tPre}°C`), t('topo.adiabaticAsColdSource', null, '以絕熱塔出水為冷源')] },
                    { id: 'hx_secondary', kind: 'hx', title: 'Liquid-to-Liquid HX (Secondary)', lines: [t('topo.secTrimCooling', null, '接力修整 (Trim Cooling)'), t('topo.trimToSup', { tSup }, `精確修整至 ${tSup}°C`), t('topo.chilledByTrim', { tChws }, `由 Trim Chiller ${tChws}°C 冰水冷卻`)] },
                    { id: 'chiller', kind: 'chiller', title: 'Water Cooled Chillers', lines: ['Trim', t('topo.condenserSeriesAdiabatic', null, '冷凝熱串聯排放至絕熱冷卻塔'), t('schematic.autoStartPeakEff', null, '高效離心/螺桿式機械壓縮製冷')] },
                    {
                        id: 'dry_cooler',
                        kind: 'adiabatic',
                        title: t('topo.adiabaticTowersTitle', null, '絕熱冷卻塔 (Adiabatic Towers)'),
                        lines: [
                            t('topo.adiabaticTrimLine0', null, '乾式/噴霧絕熱預冷 (節水無缺口)'),
                            t('topo.adiabaticApproachThresh', { app: dcApp, sp: drySp, full: fullThresh }, `Approach: ${dcApp}°C ｜ 乾式≤${drySp}°C ／ 有效≤${fullThresh}°C`),
                            t('topo.adiabaticTrimLine2', null, 'Mode 1/2: 乾式風冷 → 噴霧預冷 → Trim 修整'),
                            t('topo.adiabaticTrimLine3', null, 'Mode 3: 絕熱塔串聯預冷與冷凝排熱')
                        ]
                    },
                    { id: 'pump_fws', kind: 'pump', title: 'FWS Pump', lines: [t('topo.secFwsPump', null, '二次側設施供水泵')] }
                ],
                pipes: [
                    { from: 'cdu', to: 'hx_primary', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'hx_primary', to: 'hx_secondary', label: `${tPre}°C`, tone: 'warm' },
                    { from: 'hx_secondary', to: 'cdu', label: `${tSup}°C`, tone: 'cold' },
                    { from: 'chiller', to: 'hx_secondary', label: `${tChws}°C`, tone: 'cold' },
                    { from: 'hx_secondary', to: 'chiller', label: `${chwRet}°C`, tone: 'hot' },
                    { from: 'dry_cooler', to: 'hx_primary', label: `${(op?.temps?.dcOut ?? 35).toFixed(1)}°C`, tone: 'cold' },
                    { from: 'hx_primary', to: 'chiller', label: `${(op?.temps?.condIn ?? 45).toFixed(1)}°C`, tone: 'warm' },
                    { from: 'chiller', to: 'dry_cooler', label: `${op?.temps?.condOut ?? 49.8}°C`, tone: 'hot' }
                ],
                footer: [],
                warnings: [],
                op,
                peak
            };
        },

        simulateHour(ctx) {
            const Q_kw = ctx.Q_kw || 0;
            if (Q_kw <= 0) {
                return root.CoolingArchHelpers.emptyHourResult();
            }
            return root.runStageChain(this.stages, ctx, this);
        }
    });
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
