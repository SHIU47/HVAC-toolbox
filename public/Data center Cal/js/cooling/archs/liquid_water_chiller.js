'use strict';
/**
 * liquid_water_chiller.js - Full Mechanical Water-Cooled Chiller Plant + Open Cooling Tower
 */
(function (root) {
    const CoolingArchRegistry = root.CoolingArchRegistry;
    const CoolingStages = root.CoolingStages;
    if (!CoolingArchRegistry || !CoolingStages) {
        throw new Error('CoolingArchRegistry and CoolingStages must be loaded before liquid_water_chiller.js');
    }
    const t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p) : (fb || k));

    CoolingArchRegistry.register({
        id: 'water_chiller',
        aliases: [],
        loop: 'liquid',
        get optionLabel() { return t('arch.water_chiller.option', null, '全額水冷式冰水主機 (Full Mechanical Water Chiller / 全機械壓縮製冷)'); },
        get cardLabel() { return t('arch.water_chiller.card', null, '全額水冷式冰機'); },
        get pillLabel() { return t('arch.water_chiller.pill', null, '水冷冰機'); },
        get dashboardLabel() { return t('arch.water_chiller.dashboard', null, '水冷冰機製冷 (Water-Cooled Chiller)'); },
        flags: { hasMechanical: true, consumesWater: true, isWaterChiller: true, needsCwPump: true, supportsWse: true },
        terminal: 'cdu',
        schematic: 'single_loop',
        params: [
            root.CoolingArchHelpers.chwPumpingParam('cduChwPsIn_'),
            {
                key: 'enableWse',
                archSpecific: true,
                panel: 'custom',
                type: 'boolean',
                get label() { return t('arch.param.enableWse', null, '啟用板熱自然冷卻旁通 (WSE)'); },
                idPrefix: 'cduEnableWseIn_',
                default: false
            },
            {
                key: 'hasPhe',
                panel: 'custom',
                type: 'boolean',
                get label() { return t('arch.param.pheConfig', null, '配置板式熱交換器 (PHE)'); },
                idPrefix: 'cduHasPheIn_',
                default: false
            },
            { key: 'pheApproachC', default: 2.0, min: 0, max: 10, step: 0.5, unit: '°C' }
        ],
        get paramPanelTitle() { return t('arch.param.waterChillerTitle', null, '水冷式冰水主機 (Water Chiller) 專屬參數:'); },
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
                key: 'water_cooled_chiller',
                get label() { return t('equip.water_cooled_chiller', null, 'Water-Cooled Chiller 水冷式冰水主機'); },
                category: 'Chiller',
                catalog: 'chiller_water',
                role: 'chiller',
                chillerType: 'water_cooled',
                defaultModel: 'Trane RTHD Water-Cooled Screw 500kW (標準)',
                defaultUnitCapKw: 500,
                requiredKw: (ctx) => ctx.reqKw,
                calcQty: (reqKw, cap) => {
                    const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 500)));
                    return { qty: minUnits + 1, n1: minUnits + 1 };
                },
                derate: (curItem, ctx) => {
                    if (typeof root.ChillerEngine === 'undefined') return 1.0;
                    const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
                    const towerApp = (typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0;
                    const T_cewt = Math.max(minCewt, ctx.designCond.designWb + towerApp);
                    const spec = {
                        cooling_capacity_kw: curItem.capKw,
                        chiller_type: 'water_cooled',
                        cop_curve: curItem.cop_curve || { type: 'fixed' },
                        t_chws_design: curItem.t_chws_c,
                        category: curItem.category
                    };
                    return root.ChillerEngine.deratedCapacityKW(spec, ctx.sys?.fwsSupplyC || 40.0, T_cewt, ctx.designCond.designDb)?.derate_factor ?? 1.0;
                }
            },
            {
                key: 'cooling_tower',
                get label() { return t('equip.cooling_tower', null, 'Cooling Tower 冰機散熱冷卻水塔'); },
                category: 'CoolingTower',
                catalog: 'cooling_tower',
                catalogFilter: (c) => c && (c.tower_type ? c.tower_type !== 'closed_tower' : !/closed|FXV|CXV|LCC-S/i.test(String(c.model || ''))),
                role: 'heat_rejection',
                resolver: 'tower',
                defaultModel: 'BAC Series 3000 600kW',
                defaultUnitCapKw: 600,
                requiredKw: (ctx) => ctx.reqKw * (ctx.getTowerRejectionFactor ? ctx.getTowerRejectionFactor() : 1.2),
                calcQty: (reqKw, cap, ctx) => {
                    const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 600)));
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
                key: 'cw_pump',
                get label() { return t('equip.cw_pump', null, 'Condenser Water Pump 冷卻水循環泵'); },
                category: 'Pump',
                catalog: 'pump',
                role: 'pump',
                defaultModel: 'Grundfos TPE 5.5kW Inverter Pump (標準)',
                defaultUnitCapKw: 5.5,
                requiredKw: (ctx) => ctx.cwPumpKw || 5.5,
                selectModel: (cat, ctx) => {
                    const pumpKw = ctx.cwPumpKw || 5.5;
                    const model = pumpKw <= 3.5 ? 'Grundfos TPE 3.0kW Inverter Pump' : (pumpKw <= 6.0 ? 'Grundfos TPE 5.5kW Inverter Pump (標準)' : 'Armstrong Design Envelope 11.0kW');
                    const capKw = pumpKw <= 3.5 ? 3.0 : (pumpKw <= 6.0 ? 5.5 : 11.0);
                    return { model, capKw };
                },
                calcQty: () => ({ qty: 2, n1: 2 })
            },
            root.CoolingArchHelpers.pumpEquipment('chw_primary_pump', 'Primary CHW Pump 一次冰水泵（冰機定流量）', (sys) => root.CoolingArchHelpers.usesPrimarySecondary(sys))
        ],

        operatingPoint(sys, w, equip, opts) {
            const wb_c = (typeof w === 'number') ? w : (w?.wb ?? 20.0);
            const db_c = (typeof w === 'object' && w?.db !== undefined) ? w.db : 35.0;
            const tSup = sys?.fwsSupplyC ?? 40.0;
            const tRet = sys?.fwsReturnC ?? 55.0;
            const hasPhe = (sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : false;
            const pheApp = hasPhe ? (sys?.pheApproachC ?? 2.0) : 0.0;
            const tChws = tSup - pheApp;
            const tChwr = tRet - pheApp;
            const towerApp = (typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0;
            const minCewt = (typeof root.A === 'function') ? root.A('min_cewt_c') : 16.0;
            const tCewt = Math.max(minCewt, wb_c + towerApp);
            const condIn = Number(tCewt.toFixed(1));

            let chillerKw = 0;
            let chillerCop = 5.5;
            let pComp = 0;
            let isFallbackCop = true;

            const chillers = equip?.water_cooled_chiller || equip?.water_chiller || equip?.chillers || [];
            const Q_kw = sys?.designBasis?.liq_load_kw || opts?.qKw || 1000;
            if (opts?.withChiller && Q_kw > 0) {
                chillerKw = Q_kw;
                if (chillers.length > 0 && typeof root.ChillerEngine !== 'undefined') {
                    const staging = root.ChillerEngine.calcLeadLagStaging(Q_kw, chillers);
                    const chRes = root.ChillerEngine.calcPower(Q_kw, staging.staged, tChws, tCewt, db_c);
                    pComp = chRes.power_kw;
                    chillerCop = pComp > 0 ? Number((Q_kw / pComp).toFixed(2)) : 5.5;
                    isFallbackCop = false;
                } else {
                    const chItem = (sys?.sizing || []).find(s => s.key === 'water_cooled_chiller' || s.key === 'water_chiller');
                    const chModel = chItem?.catalog?.find(c => c.model === chItem.selectedModel);
                    if (chModel?.cop) {
                        chillerCop = chModel.cop;
                        pComp = Q_kw / chillerCop;
                        isFallbackCop = false;
                    } else {
                        chillerCop = 5.5;
                        pComp = Q_kw / chillerCop;
                        isFallbackCop = true;
                    }
                }
            }

            const condOut = Number((tCewt + ((typeof root.A === 'function') ? root.A('cw_loop_delta_t_c') : 10.0)).toFixed(1));   // V12 E8：原本寫死 +5
            if (sys?.enableWse === true) {
                const wseTowerApp = sys?.ctApproachC ?? towerApp;
                const wsePheApp = sys?.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0);
                const tAvail = Number((wb_c + wseTowerApp + wsePheApp).toFixed(1));
                const eco = (typeof root.FreeCoolingEngine?.calcSeriesEconomizer === 'function')
                    ? root.FreeCoolingEngine.calcSeriesEconomizer(tAvail, tSup, tRet)
                    : { fc_fraction: (tAvail <= tSup ? 1.0 : 0.0), chiller_fraction: (tAvail <= tSup ? 0.0 : 1.0), mode: (tAvail <= tSup ? 'FULL_FC' : 'MECH'), t_precooled_c: Math.min(tRet, Math.max(tSup, tAvail)) };
                const wseMode = (typeof root.CoolingArchHelpers !== 'undefined')
                    ? root.CoolingArchHelpers.modeFromEco(eco)
                    : ((eco.fc_fraction >= 1.0) ? 'free' : ((eco.chiller_fraction >= 1.0) ? 'mechanical' : 'partial'));
                const wseFullThresh = Number((tSup - wseTowerApp - wsePheApp).toFixed(1));
                const wseMechThresh = Number((tRet - wseTowerApp - wsePheApp).toFixed(1));
                return {
                    mode: wseMode,
                    fc_fraction: eco.fc_fraction ?? 0,
                    chiller_fraction: eco.chiller_fraction ?? 0,
                    enableWse: true,
                    hasPhe: true,
                    pheApp: wsePheApp,
                    tAvail,
                    tSup,
                    tRet,
                    tChws,
                    tChwr,
                    tCewt,
                    chillerKw: Math.round(Q_kw * (eco.chiller_fraction || 0)),
                    chillerCop,
                    pComp,
                    isFallbackCop,
                    temps: { fwsRet: tRet, fwsSup: tSup, chwSup: tChws, chwRet: tChwr, condIn, condOut },
                    thresholds: { basis: 'wb', full: wseFullThresh, mech: wseMechThresh }
                };
            }
            return {
                mode: 'mechanical',
                fc_fraction: 0.0,
                chiller_fraction: 1.0,
                hasPhe,
                pheApp,
                tSup,
                tRet,
                tChws,
                tChwr,
                tCewt,
                chillerKw,
                chillerCop,
                pComp,
                isFallbackCop,
                temps: {
                    fwsRet: tRet,
                    fwsSup: tSup,
                    chwSup: tChws,
                    chwRet: tChwr,
                    condIn,
                    condOut
                },
                thresholds: { basis: 'none', full: null, mech: null }
            };
        },

        topology(sys, op, design, extra) {
            const equip = extra?.equip || design?.equip;
            if (!op) op = this.operatingPoint(sys, { db: design?.designDb ?? 35.0, wb: design?.designWb ?? 28.0 }, equip, { withChiller: true, design });
            const enableWse = !!(op?.enableWse || sys?.enableWse === true);
            const hasPhe = op?.hasPhe !== undefined ? op.hasPhe : ((sys?.hasPhe !== undefined && sys?.hasPhe !== null) ? !!sys.hasPhe : false);
            const copLabel = op?.isFallbackCop ? t('topo.copFallback', { cop: 5.5 }, '5.5 (後備值)') : t('topo.copSimulated', { cop: op?.chillerCop ?? 5.5 }, `${op?.chillerCop ?? 5.5} (設計工況模擬)`);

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

            if (enableWse) {
                const towerApp = sys?.ctApproachC ?? ((typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0);
                const wsePheApp = sys?.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0);
                const fwsSup = op?.temps?.fwsSup ?? sys?.fwsSupplyC ?? 40.0;
                const fwsRet = op?.temps?.fwsRet ?? sys?.fwsReturnC ?? 55.0;
                const condIn = op?.temps?.condIn ?? 32.0;
                const condOut = op?.temps?.condOut ?? 37.0;
                const fullThresh = op?.thresholds?.full ?? Number((fwsSup - towerApp - wsePheApp).toFixed(1));
                const mechThresh = op?.thresholds?.mech ?? Number((fwsRet - towerApp - wsePheApp).toFixed(1));
                const designWb = design?.designWb ?? 28.0;
                const modeHours = design?.cduModeHours || op?.cduModeHours || extra?.cduModeHours;
                const h_free = modeHours?.free !== undefined ? `${modeHours.free} h` : '';
                const h_partial = modeHours?.partial !== undefined ? `${modeHours.partial} h` : '';
                const h_mech = modeHours?.mechanical !== undefined ? `${modeHours.mechanical} h` : '';
                const wsePre = (op?.tAvail !== undefined) ? Number(Math.min(fwsRet, Math.max(fwsSup, op.tAvail))).toFixed(1) : `${fwsSup}`;

                nodes.push(
                    {
                        id: 'hx',
                        kind: 'wse',
                        title: t('topo.wsePheTitle', null, '水側經濟器 (WSE 板式熱交換器)'),
                        lines: [
                            t('topo.wsePrecool', null, '板式熱交換器自然預冷'),
                            t('topo.wseThresh', { thresh: fullThresh }, `門檻: WB ≤ ${fullThresh}°C 滿載自冷`),
                            t('topo.wseFwsPrecoolReturn', { cw: condIn }, `冷卻水供水 ${condIn}°C 經 WSE 預冷 FWS 回水`),
                            t('topo.wseTowerDirect', null, '冷卻塔出水直接供冷')
                        ]
                    },
                    {
                        id: 'chiller',
                        kind: 'chiller',
                        title: t('topo.waterChillerTitle', null, '水冷式冰水主機 (Chiller)'),
                        lines: [
                            t('topo.waterChillerCore', null, '全額機械壓縮製冷核心'),
                            t('topo.waterChillerSupplySup', { tSup: op?.temps?.chwSup ?? fwsSup, cop: copLabel }, `供應設計冰水 ${op?.temps?.chwSup ?? fwsSup}°C (COP ${copLabel})`),
                            t('topo.wseChillerTrimNote', null, '高濕球時由水冷冰機接力補足冷量'),
                            t('topo.waterChillerCwReq', { condIn, condOut }, `冷卻水需求: ${condIn} ⇄ ${condOut}°C`)
                        ]
                    },
                    { id: 'pump_sec', kind: 'pump', title: 'FWS / CHW Pump', lines: [t('topo.priChwPump', null, '一次側冰水循環泵')] },
                    { id: 'pump_outdoor', kind: 'pump', title: 'CW Pump', lines: [t('topo.cwPumpBracket', null, '冷卻水泵 (CW Pump)')] },
                    {
                        id: 'heat_rejection',
                        kind: 'tower',
                        title: t('topo.openTowerWetTitle', null, '濕式冷卻水塔 (Cooling Tower)'),
                        lines: [
                            t('topo.openTowerWetLine1', null, '高效開放式冷卻水塔'),
                            t('topo.openTowerWetLine2', { cwIn: condIn, wb: Number(designWb).toFixed(1), app: towerApp, cwOut: condOut }, `出水 ${condIn}°C (設計 WB ${Number(designWb).toFixed(1)}°C + ${towerApp}°C) ⇄ 進水 ${condOut}°C`),
                            t('topo.openTowerWetLine3', null, '冷卻塔出水同時供給 WSE 板換與冰機冷凝器'),
                            t('topo.openTowerWetLine4', null, '連續排污與自動補水控制')
                        ]
                    }
                );

                pipes.push(
                    { from: 'cdu', to: 'hx', label: `${fwsRet}°C`, tone: 'hot' },
                    { from: 'hx', to: 'chiller', label: `${wsePre}°C`, tone: 'warm' },
                    { from: 'chiller', to: 'cdu', label: `${fwsSup}°C`, tone: 'cold' },
                    { from: 'chiller', to: 'heat_rejection', label: `${condOut}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'chiller', label: `${condIn}°C`, tone: 'cold' }
                );

                return {
                    title: t('topo.facilityHeatRej', null, '設施排熱拓樸 (Facility Heat Rejection)'),
                    referenceLabel: null,
                    enableWse: true,
                    banners: [
                        {
                            id: 'mode1',
                            title: t('topo.waterChillerM1', null, 'Mode 1 全板換自然冷卻'),
                            label: t('topo.waterChillerM1Label', { fullThresh, hours: h_free ? ` — 全年 ${h_free}` : '' }, `Mode 1 全板換自然冷卻 (WB ≤ ${fullThresh}°C)${h_free ? ` — 全年 ${h_free}` : ''}`),
                            sub: t('topo.waterChillerM1Sub', { fullThresh, hours: h_free || '—' }, `WB ≤ ${fullThresh}°C ｜ 全年 ${h_free || '—'} ｜ 100% 水側省能器 (WSE)`),
                            detail: t('topo.waterChillerM1Sub', { fullThresh, hours: h_free || '—' }, `WB ≤ ${fullThresh}°C ｜ 全年 ${h_free || '—'} ｜ 100% 水側省能器 (WSE)`),
                            tone: 'emerald'
                        },
                        {
                            id: 'mode2',
                            title: t('topo.waterChillerM2', null, 'Mode 2 部分板換預冷'),
                            label: t('topo.waterChillerM2Label', { fullThresh, mechThresh, hours: h_partial ? ` — 全年 ${h_partial}` : '' }, `Mode 2 部分板換預冷 (${fullThresh} < WB < ${mechThresh}°C)${h_partial ? ` — 全年 ${h_partial}` : ''}`),
                            sub: t('topo.waterChillerM2Sub', { fullThresh, mechThresh, hours: h_partial || '—' }, `${fullThresh} < WB < ${mechThresh}°C ｜ 全年 ${h_partial || '—'} ｜ WSE 預冷 + 冰機修整`),
                            detail: t('topo.waterChillerM2Sub', { fullThresh, mechThresh, hours: h_partial || '—' }, `${fullThresh} < WB < ${mechThresh}°C ｜ 全年 ${h_partial || '—'} ｜ WSE 預冷 + 冰機修整`),
                            tone: 'amber'
                        },
                        {
                            id: 'mode3',
                            title: t('topo.waterChillerM3', null, 'Mode 3 全機械製冷'),
                            label: t('topo.waterChillerM3Label', { mechThresh, hours: h_mech ? ` — 全年 ${h_mech}` : '' }, `Mode 3 全機械製冷 (WB ≥ ${mechThresh}°C)${h_mech ? ` — 全年 ${h_mech}` : ''}`),
                            sub: t('topo.waterChillerM3Sub', { mechThresh, hours: h_mech || '—' }, `WB ≥ ${mechThresh}°C ｜ 全年 ${h_mech || '—'} ｜ 全額冰機壓縮製冷`),
                            detail: t('topo.waterChillerM3Sub', { mechThresh, hours: h_mech || '—' }, `WB ≥ ${mechThresh}°C ｜ 全年 ${h_mech || '—'} ｜ 全額冰機壓縮製冷`),
                            tone: 'blue'
                        }
                    ],
                    nodes,
                    pipes,
                    footer: [],
                    warnings: [],
                    op
                };
            }

            if (hasPhe) {
                nodes.push({
                    id: 'hx',
                    kind: 'hx',
                    title: t('topo.chillerPheTitle', null, 'PHE-1 冰水製冷板換 (Chilled Water PHE)'),
                    lines: [
                        t('topo.chillerPheLine1', null, '機械壓縮製冷隔離板換'),
                        t('topo.pheCoolToSup', { tSup: op?.temps?.fwsSup ?? 40 }, `冷卻至設計供水 ${op?.temps?.fwsSup ?? 40}°C`),
                        t('topo.pheProtectCdu', null, '板換水質完全隔離保護 CDU'),
                        t('topo.chillerPheLine4', { chwSup: op?.temps?.chwSup ?? 38, pheApp: op?.pheApp ?? 2 }, `冰機出水: ${op?.temps?.chwSup ?? 38}°C (Approach ${op?.pheApp ?? 2}°C)`)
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
                    title: 'Chilled Water Pump',
                    lines: [t('topo.priChwPump', null, '一次側冰水泵')]
                });
                nodes.push({
                    id: 'heat_rejection',
                    kind: 'chiller',
                    title: t('topo.waterChillerTitle', null, '水冷式冰水主機 (Chiller)'),
                    lines: [
                        t('topo.waterChillerLine1', { cop: copLabel }, `全額機械壓縮製冷 (COP ${copLabel})`),
                        t('topo.waterChillerLine2', { chwSup: op?.temps?.chwSup ?? 38 }, `供應 ${op?.temps?.chwSup ?? 38}°C 低溫冰水`),
                        t('topo.waterChillerLine3', null, '搭配開式冷卻水塔排熱'),
                        t('topo.waterChillerCondTemps', { condIn: op?.temps?.condIn ?? 32, condOut: op?.temps?.condOut ?? 37 }, `冷凝水溫: ${op?.temps?.condIn ?? 32} ⇄ ${op?.temps?.condOut ?? 37}°C`)
                    ]
                });

                pipes.push(
                    { from: 'cdu', to: 'hx', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'hx', to: 'cdu', label: `${op?.temps?.fwsSup ?? 40}°C`, tone: 'cold' },
                    { from: 'hx', to: 'heat_rejection', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'hx', label: `${op?.temps?.chwSup ?? 38}°C`, tone: 'cold' }
                );
            } else {
                nodes.push({
                    id: 'chiller',
                    kind: 'chiller',
                    title: t('topo.waterChillerTitle', null, '水冷式冰水主機 (Chiller)'),
                    lines: [
                        t('topo.waterChillerCore', null, '全額機械壓縮製冷核心'),
                        t('topo.waterChillerSupplySup', { tSup: op?.temps?.chwSup ?? 40, cop: copLabel }, `供應設計冰水 ${op?.temps?.chwSup ?? 40}°C (COP ${copLabel})`),
                        t('topo.waterChillerAllYearRun', null, '全年 100% 壓縮機連續運轉'),
                        t('topo.waterChillerCwReq', { condIn: op?.temps?.condIn ?? 32, condOut: op?.temps?.condOut ?? 37 }, `冷卻水需求: ${op?.temps?.condIn ?? 32} ⇄ ${op?.temps?.condOut ?? 37}°C`)
                    ]
                });
                nodes.push({
                    id: 'pump_sec',
                    kind: 'pump',
                    title: 'Primary CHW Pump',
                    lines: [t('topo.priChwPump', null, '一次側冰水循環泵')]
                });
                nodes.push({
                    id: 'pump_outdoor',
                    kind: 'pump',
                    title: 'CW Pump',
                    lines: [t('topo.cwPumpBracket', null, '冷卻水泵 (CW Pump)')]
                });
                nodes.push({
                    id: 'heat_rejection',
                    kind: 'tower',
                    title: t('topo.openTowerTitle', null, '開式冷卻水塔 (Cooling Tower)'),
                    lines: [
                        t('topo.openTowerLine1', null, '冷凝熱蒸發散熱 (Open Tower)'),
                        t('topo.openTowerLine2', { condIn: op?.temps?.condIn ?? 32, app: (typeof root.A === 'function') ? root.A('tower_approach_c') : 5 }, `設計進水: ${op?.temps?.condIn ?? 32}°C (WB + ${(typeof root.A === 'function') ? root.A('tower_approach_c') : 5}°C)`),
                        t('topo.openTowerLine3', null, '承擔 100% 冰機冷凝熱與壓縮功'),
                        t('topo.openTowerLine4', null, '連續補水維持蒸發散熱')
                    ]
                });

                pipes.push(
                    { from: 'cdu', to: 'chiller', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'chiller', to: 'cdu', label: `${op?.temps?.fwsSup ?? 40}°C`, tone: 'cold' },
                    { from: 'chiller', to: 'heat_rejection', label: `${op?.temps?.condOut ?? 37}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'chiller', label: `${op?.temps?.condIn ?? 32}°C`, tone: 'cold' }
                );
            }

            const towerApp = (typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0;
            const d5CanFreeCool = ((design?.designWb ?? 28) + towerApp + (hasPhe ? (sys?.pheApproachC ?? 2.0) : 0)) < (op?.temps?.fwsSup ?? 40.0);
            const warnings = [];
            if (d5CanFreeCool) {
                warnings.push(t('topo.warnTowerFreeCool', null, '設計濕球 + 塔 approach 低於 FWS 供水溫，冷卻水塔具備自然供冷潛力；建議改用閉式塔或加裝水側經濟器 (WSE)。'));
            }

            return {
                title: t('topo.facilityHeatRej', null, '設施排熱拓樸 (Facility Heat Rejection)'),
                referenceLabel: null,
                banners: [
                    { id: 'mode1', label: t('topo.waterChillerFullMech', { cop: copLabel }, `全額機械壓縮冷卻 (COP ${copLabel})`), detail: t('topo.waterChillerNoFc', null, '無自然冷卻 (全年機械製冷)'), tone: 'slate' }
                ],
                nodes,
                pipes,
                footer: [],
                warnings,
                op
            };
        },

        simulateHour(ctx) {
            const Q_kw = ctx.Q_kw || 0;
            if (Q_kw <= 0) {
                return (typeof root.CoolingArchHelpers !== 'undefined')
                    ? root.CoolingArchHelpers.emptyHourResult('mechanical')
                    : {
                        terminalKw: 0,
                        pumpKw: 0,
                        fanKw: 0,
                        compressorKw: 0,
                        waterM3: 0,
                        mode: 'mechanical',
                        deficitKw: 0,
                        heatRemovedKw: 0,
                        mechLoadKw: 0,
                        diag: {}
                    };
            }

            const sys = ctx.sys || {};
            if (sys.enableWse === true) {
                const towerApp = sys.ctApproachC ?? ((typeof root.A === 'function') ? root.A('tower_approach_c') : 4.0);
                const wsePheApp = sys.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0);
                const wseStages = [
                    { type: 'evap_tower', role: 'economizer', hasPhe: true, equipKey: 'cooling_tower', params: { approach_c: towerApp, hx_approach_c: wsePheApp } },
                    { type: 'chiller', role: 'mechanical', chillerType: 'water_cooled', condenserSink: 'evap_tower', equipKey: 'water_cooled_chiller' }
                ];
                return root.runStageChain(wseStages, { ...ctx, isClosedTower: false }, this);
            }
            const op = this.operatingPoint(sys, ctx.w, ctx.equip);
            const chStage = CoolingStages.get('chiller');
            const chRes = chStage.simulate({
                ...ctx,
                chillerType: 'water_cooled',
                t_chws_c: op.tChws,
                fallbackCop: 5.5,
                devices: ctx.equip?.water_cooled_chiller
            });

            // Condenser heat rejection: Q_cond = Q_evap + P_compressor
            const towerStage = CoolingStages.get('evap_tower');
            const towerRes = towerStage.simulate({
                ...ctx,
                Q_kw: chRes.rejectToSinkKw,
                heatLoadKw: Q_kw,
                originalQ_kw: Q_kw,
                isCondenserRejection: true,
                devices: ctx.equip?.cooling_tower
            });

            return {
                terminalKw: ctx.terminalKw || 0,
                pumpKw: ctx.pumpKw || 0,
                fanKw: towerRes.fanKw,
                compressorKw: chRes.compressorKw,
                waterM3: towerRes.waterM3,
                mode: op.mode,
                deficitKw: chRes.deficitKw,
                heatRemovedKw: Math.max(0, Q_kw - (chRes.deficitKw || 0)),
                mechLoadKw: Q_kw,
                chillerEnvelopeExceeded: chRes?.exceedsEnvelope || false,
                op,
                diag: { chRes, towerRes }
            };
        }
    });
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
