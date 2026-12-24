'use strict';
/**
 * liquid_open_tower_phe.js - Open Cooling Tower + Mandatory Plate Heat Exchanger (Zero Chiller, V13)
 */
(function (root) {
    const CoolingArchRegistry = root.CoolingArchRegistry;
    const CoolingStages = root.CoolingStages;
    if (!CoolingArchRegistry || !CoolingStages) {
        throw new Error('CoolingArchRegistry and CoolingStages must be loaded before liquid_open_tower_phe.js');
    }
    const t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p, fb) : (fb || k));

    CoolingArchRegistry.register({
        id: 'open_tower_phe',
        aliases: [],
        loop: 'liquid',
        get optionLabel() { return t('arch.open_tower_phe.option', null, '開式冷卻水塔 + 板熱 PHE (Open Tower + PHE / 零冰機)'); },
        get cardLabel() { return t('arch.open_tower_phe.card', null, '開式水塔 + PHE (零冰機)'); },
        get pillLabel() { return t('arch.open_tower_phe.pill', null, '開式塔+PHE'); },
        get dashboardLabel() { return t('arch.open_tower_phe.dashboard', null, '開式冷卻水塔 + 板熱 (Open Tower + PHE)'); },
        flags: { hasMechanical: false, consumesWater: true, isOpenTower: true, requiresPhe: true, isOutdoor: true },
        terminal: 'cdu',
        schematic: 'single_loop',
        params: [
            { key: 'ctApproachC', default: 5.0, min: 2, max: 12, step: 0.5, unit: '°C' },
            { key: 'pheApproachC', default: 2.0, min: 0.5, max: 10, step: 0.5, unit: '°C' }
        ],
        get paramPanelTitle() { return t('arch.param.openTowerPheTitle', null, '開式冷卻水塔 + 板熱 (Open Tower + PHE) 專屬參數:'); },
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
                key: 'cooling_tower',
                get label() { return t('equip.open_tower', null, 'Open Cooling Tower 開式冷卻水塔'); },
                category: 'CoolingTower',
                catalog: 'cooling_tower',
                catalogFilter: (c) => c && (c.tower_type ? c.tower_type !== 'closed_tower' : !/closed|FXV|CXV/i.test(String(c.model || ''))),
                role: 'heat_rejection',
                resolver: 'tower',
                defaultModel: 'BAC Series 3000 600kW',
                defaultUnitCapKw: 600,
                requiredKw: (ctx) => ctx.reqKw,
                calcQty: (reqKw, cap) => {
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
            root.CoolingArchHelpers.pumpEquipment('rej_pump', 'Heat Rejection Loop Pump 排熱側循環泵', () => true)
        ],

        stages: [
            { type: 'evap_tower', role: 'economizer', equipKey: 'cooling_tower', hasPhe: true }
        ],

        operatingPoint(sys, w) {
            const wb_c = (typeof w === 'number') ? w : (w?.wb ?? 20.0);
            const ctApp = sys?.ctApproachC ?? ((typeof root.A === 'function') ? root.A('design_rej_approach_c') : 5.0);
            const pheApp = sys?.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0);
            const tSup = sys?.fwsSupplyC ?? 40.0;
            const tRet = sys?.fwsReturnC ?? 55.0;
            const tAvail = wb_c + ctApp + pheApp;
            const isFc = tAvail <= tSup;
            const mode = isFc ? 'free' : 'mechanical';
            const unservedRatio = isFc ? 0.0 : Math.min(1.0, (tAvail - tSup) / Math.max(1.0, tRet - tSup));
            const fullThresh = Number((tSup - ctApp - pheApp).toFixed(1));
            return {
                mode,
                fc_fraction: isFc ? 1.0 : (1.0 - unservedRatio),
                chiller_fraction: isFc ? 0.0 : unservedRatio,
                unservedRatio,
                hasPhe: true,
                pheApp,
                tAvail,
                tSup,
                tRet,
                temps: { fwsRet: tRet, fwsSup: tSup, ctOut: (wb_c + ctApp) },
                thresholds: { basis: 'wb', full: fullThresh, mech: null }
            };
        },

        topology(sys, op, design, extra) {
            const equip = extra?.equip || design?.equip;
            if (!op) op = this.operatingPoint(sys, { db: design?.designDb ?? 35.0, wb: design?.designWb ?? 28.0 }, equip, { design });
            const ctApp = sys?.ctApproachC ?? ((typeof root.A === 'function') ? root.A('design_rej_approach_c') : 5.0);
            const fullThresh = op?.thresholds?.full ?? ((op?.temps?.fwsSup ?? 40.0) - ctApp - (op?.pheApp ?? 2.0));
            const deficitHours = design?.deficitHours ?? extra?.deficitHours ?? 0;

            return {
                title: t('topo.facilityHeatRej', null, '設施排熱拓樸 (Facility Heat Rejection)'),
                referenceLabel: null,
                banners: [
                    {
                        id: 'mode1',
                        label: t('topo.closedTowerThresh', { fullThresh }, `全時蒸發自然冷卻 (WB ≤${fullThresh}°C)`),
                        detail: deficitHours > 0
                            ? t('topo.closedTowerDetailDeficit', { hours: deficitHours }, `全年 ${deficitHours} h 超出冷卻能力（供水溫上升）`)
                            : t('topo.closedTowerDetailOk', null, '水側直冷・全年零冰機'),
                        tone: deficitHours > 0 ? 'amber' : 'emerald'
                    }
                ],
                nodes: [
                    {
                        id: 'it',
                        kind: 'it',
                        title: 'Compute Data Hall',
                        lines: [
                            t('topo.coldPlateLiq', null, 'Cold Plate 晶片液冷'),
                            t('topo.chipWaterTemp', { sup: sys?.secSupplyC ?? ((typeof root.A === 'function') ? root.A('design_tcs_supply_c') : 45), ret: sys?.secReturnC ?? ((typeof root.A === 'function') ? root.A('design_tcs_return_c') : 55) }, `晶片水溫: ${sys?.secSupplyC ?? 45} ⇄ ${sys?.secReturnC ?? 55}°C`)
                        ]
                    },
                    { id: 'cdu', kind: 'cdu', title: 'CDU Distribution' },
                    {
                        id: 'hx',
                        kind: 'hx',
                        title: t('topo.openTowerPheTitle', null, 'PHE-1 開式塔隔離板換 (Open Tower PHE)'),
                        lines: [
                            t('topo.openTowerPheLine1', null, '開式水塔與 CDU 迴路強制水質隔離'),
                            t('topo.closedTowerPheLine2', { tSup: op?.temps?.fwsSup ?? 40 }, `濕球蒸發冷卻至 ${op?.temps?.fwsSup ?? 40}°C`),
                            t('topo.pheProtectCdu', null, '板換水質完全隔離保護 CDU')
                        ]
                    },
                    { id: 'pump_sec', kind: 'pump', title: 'Secondary Pump', lines: [t('topo.cduFacilityPump', null, 'CDU 設施循環泵')] },
                    { id: 'pump_outdoor', kind: 'pump', title: 'Tower Pump', lines: [t('equip.rej_pump', null, '排熱側循環泵')] },
                    {
                        id: 'heat_rejection',
                        kind: 'tower',
                        title: t('topo.openTowerPheRejectTitle', null, '開式冷卻水塔 (Open Cooling Tower)'),
                        lines: [
                            t('topo.openTowerPheRejectLine1', null, '填料蒸發散熱・無閉式盤管噴淋泵'),
                            t('topo.dcApproachThresh', { app: ctApp, thresh: fullThresh }, `Approach: ${ctApp}°C ｜ 門檻: ≤${fullThresh}°C WB`),
                            t('topo.openTowerPheRejectLine2', null, '開式塔循環水經 PHE 與 CDU 隔離'),
                            t('topo.openTowerPheRejectLine3', null, '連續排污與自動補水・全年零冰機')
                        ]
                    }
                ],
                pipes: [
                    { from: 'cdu', to: 'hx', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'hx', to: 'cdu', label: `${op?.temps?.fwsSup ?? 40}°C`, tone: 'cold' },
                    { from: 'hx', to: 'heat_rejection', label: `${op?.temps?.fwsRet ?? 55}°C`, tone: 'hot' },
                    { from: 'heat_rejection', to: 'hx', label: `${(op?.temps?.ctOut ?? 26).toFixed(1)}°C`, tone: 'cold' }
                ],
                footer: [],
                warnings: [],
                op
            };
        },

        simulateHour(ctx) {
            const Q_kw = ctx.Q_kw || 0;
            if (Q_kw <= 0) {
                return root.CoolingArchHelpers.emptyHourResult();
            }
            const sys = ctx.sys || {};
            const approach_c = sys.ctApproachC ?? ((typeof root.A === 'function') ? root.A('design_rej_approach_c') : 5.0);
            const hx_approach_c = sys.pheApproachC ?? ((typeof root.A === 'function') ? root.A('design_phe_approach_c') : 2.0);
            return root.runStageChain(this.stages, { ...ctx, isClosedTower: false, approach_c, hx_approach_c }, this);
        }
    });
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
