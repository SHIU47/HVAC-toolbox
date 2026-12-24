'use strict';
/**
 * liquid_adiabatic_tower.js - Adiabatic Cooling Tower (Dual Dry/Wet Modes / Zero Chiller)
 */
(function (root) {
    const CoolingArchRegistry = root.CoolingArchRegistry;
    const CoolingStages = root.CoolingStages;
    if (!CoolingArchRegistry || !CoolingStages) {
        throw new Error('CoolingArchRegistry and CoolingStages must be loaded before liquid_adiabatic_tower.js');
    }
    const t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p) : (fb || k));

    CoolingArchRegistry.register({
        id: 'adiabatic_tower',
        aliases: [],
        loop: 'liquid',
        get optionLabel() { return t('arch.adiabatic_tower.option', null, '絕熱冷卻塔 (Adiabatic Tower / 100% 絕熱預冷自然散熱・零冰機)'); },
        get cardLabel() { return t('arch.adiabatic_tower.card', null, '絕熱冷卻塔 (零冰機)'); },
        get pillLabel() { return t('arch.adiabatic_tower.pill', null, '絕熱塔'); },
        get dashboardLabel() { return t('arch.adiabatic_tower.dashboard', null, '絕熱密閉冷卻水塔 (Adiabatic Tower)'); },
        flags: { hasMechanical: false, consumesWater: true, isAdiabatic: true },
        terminal: 'cdu',
        schematic: 'single_loop',
        params: [
            { key: 'dryCoolerApproachC', default: 5.0, min: 0, max: 15, step: 0.5, unit: '°C' },
            {
                key: 'hasPhe',
                panel: 'custom',
                type: 'boolean',
                get label() { return t('arch.param.pheConfig', null, '配置板式熱交換器 (PHE)'); },
                idPrefix: 'cduHasPheIn_',
                default: true
            },
            { key: 'pheApproachC', default: 2.0, min: 0, max: 10, step: 0.5, unit: '°C' },
            {
                key: 'adiabaticSaturationEfficiencyPct',
                archSpecific: true,
                get label() { return t('arch.param.adiabaticSaturationEff', null, '噴霧飽和效率 (%)'); },
                idPrefix: 'atSatEffIn_',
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
                idPrefix: 'atSwitchpointIn_',
                step: 0.5,
                unit: '°C',
                placeholder: (sys) => {
                    const dcApp = sys?.dryCoolerApproachC ?? 5.0;
                    const hasPhe = (sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : true;
                    const pheApp = hasPhe ? (sys?.pheApproachC ?? 2.0) : 0.0;
                    const est = (sys?.fwsSupplyC ?? 40.0) - dcApp - pheApp;
                    return t('arch.param.estValue', { est: est.toFixed(1) }, `估算值 ${est.toFixed(1)}°C`);
                }
            }
        ],
        get paramPanelTitle() { return t('arch.param.adiabaticTowerTitle', null, '絕熱冷卻塔 (Adiabatic Tower) 專屬參數:'); },
        paramPanelNote(sys) {
            const dcApp = sys?.dryCoolerApproachC ?? 5.0;
            const hasPhe = (sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : true;
            const pheApp = hasPhe ? (sys?.pheApproachC ?? 2.0) : 0.0;
            const estimatedSwitchpoint = (sys?.fwsSupplyC ?? 40.0) - dcApp - pheApp;
            const hasOverride = sys.adiabaticDrySwitchpointC !== undefined && sys.adiabaticDrySwitchpointC !== null && sys.adiabaticDrySwitchpointC !== '';
            const effectiveSwitchpoint = hasOverride ? Number(sys.adiabaticDrySwitchpointC) : estimatedSwitchpoint;
            return {
                hasOverride,
                text: hasOverride
                    ? t('arch.param.manualSwitchpointDesc', { val: effectiveSwitchpoint }, `目前使用手動輸入值 <strong>${effectiveSwitchpoint}°C</strong>（來自實際廠商選型報告）。`)
                    : t('arch.param.autoSwitchpointDesc', { phe: hasPhe ? ' − PHE Approach' : '', val: effectiveSwitchpoint.toFixed(1) }, `目前依需求自動切換：<strong>供水溫 − 盤管 Approach${hasPhe ? ' − PHE Approach' : ''} = ${effectiveSwitchpoint.toFixed(1)}°C</strong>（乾式直冷剛好無法滿足供水溫時才啟動絕熱噴淋預冷）。正式設計前建議向廠商索取針對本案實際供水溫與設計氣候條件的選型報告，並把報告上的真實 Dry Switchpoint 填入上方欄位覆蓋此估算值。`)
            };
        },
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
                    if (root.CoolingArchHelpers.isDryCoolerModel(curItem)) return 1.0;   // V13.3：乾冷器型錄以乾球額定，不套水塔濕球降額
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
            root.CoolingArchHelpers.pumpEquipment('rej_pump', 'Heat Rejection Loop Pump 排熱側循環泵', (sys) => root.CoolingArchHelpers.archHasPhe(root.CoolingArchRegistry.get('adiabatic_tower'), sys))
        ],

        stages: [
            { type: 'adiabatic', role: 'economizer', equipKey: 'adiabatic_tower', hasPhe: true }
        ],

        operatingPoint(sys, w, equip) {
            const db_c = (typeof w === 'number') ? w : (w?.db ?? 25.0);
            const wb_c = (typeof w === 'number') ? w * 0.8 : (w?.wb ?? 20.0);
            const tSup = sys?.fwsSupplyC ?? 40.0;
            const tRet = sys?.fwsReturnC ?? 55.0;
            const dcApp = sys?.dryCoolerApproachC ?? 5.0;
            const hasPhe = (sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : true;
            const pheApp = hasPhe ? (sys?.pheApproachC ?? 2.0) : 0.0;
            const satEff = (sys?.adiabaticSaturationEfficiencyPct ?? 85) / 100;
            const drySwitchpoint = (sys?.adiabaticDrySwitchpointC !== undefined && sys?.adiabaticDrySwitchpointC !== null && sys?.adiabaticDrySwitchpointC !== '')
                ? Number(sys.adiabaticDrySwitchpointC)
                : (tSup - dcApp - pheApp);
            const isDry = db_c <= drySwitchpoint;
            const effectiveDb = isDry ? db_c : (db_c - (db_c - wb_c) * satEff);
            const tTowerOut = effectiveDb + dcApp;
            const tAvail = tTowerOut + pheApp;
            const isFc = tAvail <= tSup;
            // V12.2 C9：乾態夠冷為 free；噴霧預冷啟動或超溫能力不足為 partial（無冰機，不標 mechanical）
            const mode = (isFc && isDry) ? 'free' : 'partial';
            const unservedRatio = isFc ? 0.0 : Math.min(1.0, (tAvail - tSup) / Math.max(1.0, tRet - tSup));
            const fullThresh = Number((tSup - dcApp - pheApp).toFixed(1));
            return {
                mode,
                fc_fraction: isFc ? 1.0 : (1.0 - unservedRatio),
                chiller_fraction: isFc ? 0.0 : unservedRatio,
                unservedRatio,
                hasPhe,
                pheApp,
                isDry,
                drySwitchpoint,
                effectiveDb,
                tTowerOut,
                tAvail,
                tSup,
                tRet,
                temps: { fwsRet: tRet, fwsSup: tSup, towerOut: tTowerOut },
                thresholds: { basis: 'db_eff', full: fullThresh, switchpoint: Number(drySwitchpoint.toFixed(1)), mech: null }
            };
        },

        topology(sys, op, design, extra) {
            const equip = extra?.equip || design?.equip;
            if (!op) op = this.operatingPoint(sys, { db: design?.designDb ?? 35.0, wb: design?.designWb ?? 28.0 }, equip, { design });
            const fullThresh = op?.thresholds?.full ?? 35.0;
            const switchpoint = op?.thresholds?.switchpoint ?? 30.8;
            const hasPhe = op?.hasPhe !== undefined ? op.hasPhe : ((sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : true);

            const nodes = [
                {
                    id: 'it',
                    kind: 'it',
                    title: 'Compute Data Hall',
                    lines: [
                        t('topo.coldPlateLiq', null, 'Cold Plate 晶片液冷'),
                        t('topo.chipWaterTemp', { sup: sys?.secSupplyC ?? ((typeof A === 'function') ? A('design_tcs_supply_c') : 45), ret: sys?.secReturnC ?? ((typeof A === 'function') ? A('design_tcs_return_c') : 55) }, `晶片水溫: ${sys?.secSupplyC ?? ((typeof A === 'function') ? A('design_tcs_supply_c') : 45)} ⇄ ${sys?.secReturnC ?? ((typeof A === 'function') ? A('design_tcs_return_c') : 55)}°C`)
                    ]
                },
                {
                    id: 'cdu',
                    kind: 'cdu',
                    title: 'CDU Distribution'
                }
            ];

            const pipes = [];

            if (hasPhe) {
                nodes.push({
                    id: 'hx',
                    kind: 'hx',
                    title: t('topo.adiabaticPheTitle', null, 'PHE-1 絕熱預冷板換 (Adiabatic PHE)'),
                    lines: [
                        t('topo.adiabaticPrecool', null, '絕熱預冷自然散熱 (Adiabatic)'),
                        t('topo.sprayAssistCool', { tSup: op?.temps?.fwsSup ?? 40 }, `噴霧輔助冷卻至 ${op?.temps?.fwsSup ?? 40}°C`),
                        t('topo.evapPrecoolAir', null, '蒸發預冷大幅降低進風溫'),
                        t('topo.pheProtectCdu', null, '水質完全隔離保護 CDU')
                    ]
                });
                nodes.push({
                    id: 'pump_sec',
                    kind: 'pump',
                    title: 'Secondary Pump',
                    lines: [t('topo.cduFacilityPump', null, 'CDU 設施循環泵')]
                });
                nodes.push({
                    id: 'pump_outdoor',
                    kind: 'pump',
                    title: 'Coil Pump',
                    lines: [t('topo.coilPump', null, '盤管循環泵')]
                });
                nodes.push({
                    id: 'heat_rejection',
                    kind: 'adiabatic',
                    title: t('topo.adiabaticTowerTitle', null, '絕熱冷卻塔 (Adiabatic Tower)'),
                    lines: [
                        t('topo.adiabaticTowerLine1', null, '高溫噴霧預冷 + 乾式自然散熱 (零冰機)'),
                        t('topo.adiabaticTowerLine2', { eff: sys?.adiabaticSaturationEfficiencyPct ?? 85, sp: switchpoint }, `噴霧飽和效率: ${sys?.adiabaticSaturationEfficiencyPct ?? 85}% ｜ 乾式切換點: ≤${switchpoint}°C`),
                        t('topo.adiabaticTowerLine3', { sp: switchpoint }, `氣溫 ≤${switchpoint}°C 乾式 0 耗水，超過後啟動蒸發預冷`),
                        t('topo.sprayPumpSub', null, '噴淋水泵 (附屬噴霧系統，依氣候啟閉)')
                    ]
                });

                pipes.push(
                    { from: 'cdu', to: 'hx', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'hx', to: 'cdu', label: `${op?.temps?.fwsSup ?? 40}°C`, tone: 'cold' },
                    { from: 'hx', to: 'heat_rejection', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'hx', label: `${(op?.temps?.towerOut ?? 35).toFixed(1)}°C`, tone: 'cold' }
                );
            } else {
                nodes.push({
                    id: 'pump_sec',
                    kind: 'pump',
                    title: 'Coil Pump',
                    lines: [t('topo.coilPump', null, '盤管循環泵')]
                });
                nodes.push({
                    id: 'heat_rejection',
                    kind: 'adiabatic',
                    title: t('topo.adiabaticDirect', null, '絕熱冷卻塔 (Adiabatic Tower - 直冷式)'),
                    lines: [
                        t('topo.adiabaticTowerLine1', null, '高溫噴霧預冷 + 乾式自然散熱 (零冰機)'),
                        t('topo.adiabaticTowerLine2', { eff: sys?.adiabaticSaturationEfficiencyPct ?? 85, sp: switchpoint }, `噴霧飽和效率: ${sys?.adiabaticSaturationEfficiencyPct ?? 85}% ｜ 乾式切換點: ≤${switchpoint}°C`),
                        t('topo.adiabaticDirectLine', null, '一次側直接連接絕熱塔內部盤管'),
                        t('topo.sprayPumpSub', null, '噴淋水泵 (附屬噴霧系統，依氣候啟閉)')
                    ]
                });

                pipes.push(
                    { from: 'cdu', to: 'heat_rejection', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'cdu', label: `${op?.temps?.fwsSup ?? 40}°C`, tone: 'cold' }
                );
            }

            const deficitHours = design?.deficitHours ?? extra?.deficitHours ?? 0;
            return {
                title: t('topo.facilityHeatRej', null, '設施排熱拓樸 (Facility Heat Rejection)'),
                referenceLabel: null,
                banners: [
                    {
                        id: 'mode1',
                        label: t('topo.adiabaticThresh', { fullThresh }, `絕熱預冷自然冷卻 (有效乾球 ≤${fullThresh}°C)`),
                        detail: deficitHours > 0
                            ? t('topo.adiabaticDetailDeficit', { hours: deficitHours }, `全年 ${deficitHours} h 超出冷卻能力（供水溫上升）`)
                            : t('topo.adiabaticDetailOk', null, '高溫噴霧預冷 (自然冷卻・零冰機)'),
                        tone: deficitHours > 0 ? 'amber' : 'emerald'
                    }
                ],
                nodes,
                pipes,
                footer: [],
                warnings: [],
                op
            };
        },

        simulateHour(ctx) {
            const Q_kw = ctx.Q_kw || 0;
            if (Q_kw <= 0) {
                return (typeof root.CoolingArchHelpers !== 'undefined')
                    ? root.CoolingArchHelpers.emptyHourResult()
                    : {
                        terminalKw: 0,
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
            }

            const sys = ctx.sys || {};
            const op = this.operatingPoint(sys, ctx.w, ctx.equip);
            const atStage = CoolingStages.get('adiabatic');
            const atRes = atStage.simulate({
                ...ctx,
                approach_c: sys.dryCoolerApproachC ?? 5.0,
                hx_approach_c: op.pheApp,
                hasPhe: op.hasPhe,
                devices: ctx.equip?.adiabatic_tower
            });

            return {
                terminalKw: ctx.terminalKw || 0,
                pumpKw: ctx.pumpKw || 0,
                fanKw: atRes.fanKw,
                compressorKw: 0,
                waterM3: atRes.waterM3,
                mode: op.mode,
                deficitKw: atRes.deficitKw,
                heatRemovedKw: atRes.Q_removed_kw,
                mechLoadKw: 0,
                op,
                diag: { atRes }
            };
        }
    });
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
