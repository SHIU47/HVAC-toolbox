'use strict';
/**
 * annual_runner.js - Annual Simulation Runner and Unit Simulation Engine
 * Encapsulates the 8760-hour simulation loop, unit simulation (simulateUnit),
 * energy/thermal/hydraulic ledgers, and multi-dimensional hourly profile generation.
 */
(function (root) {
    const MONTH_HOURS = [744, 672, 744, 720, 744, 720, 744, 744, 720, 744, 720, 744]; // Total 8760
    const MONTH_START = [];
    {
        let acc = 0;
        for (let m = 0; m < 12; m++) {
            MONTH_START.push(acc);
            acc += MONTH_HOURS[m];
        }
    }

    const HOUR_TO_MONTH_LUT = new Uint8Array(8760);
    for (let i = 0; i < 8760; i++) {
        for (let m = 11; m >= 0; m--) {
            if (i >= MONTH_START[m]) {
                HOUR_TO_MONTH_LUT[i] = m;
                break;
            }
        }
    }

    const round2 = (x) => Math.round(x * 100) / 100;

    function hourToMonth(hourIdx) {
        if (hourIdx >= 0 && hourIdx < 8760) return HOUR_TO_MONTH_LUT[hourIdx];
        for (let m = 11; m >= 0; m--) {
            if (hourIdx >= MONTH_START[m]) return m;
        }
        return 0;
    }

    const AnnualRunner = {
        hourToMonth,

        /**
         * Simulates an individual unit (DU or CorePod) across 8760 hours.
         * Pure thermodynamic interface: depends only on plantDesign, loadSumm, and weather.
         *
         * @param {Object} plantDesign - { cduSystem, fanwallSystem }
         * @param {Object} loadSumm - { totalItKw, liquidHeatKw, airHeatKw, lossKw, dlcPct }
         * @param {Array} hourlyWeather - Array of 8760 { db, wb }
         * @param {Object} helpers - { calcHourlyEnergy, onHour }
         * @returns {Object} Simulation metrics for the unit
         */
        // V12 E5：單元機房內 CRAH／RDHx 風扇耗電（風扇熱留在機房，須由冰水帶走）
        crahFanKwFor(fwSys, airHeatTotal, resolveEquip) {
            if (!(airHeatTotal > 0)) return 0;
            const fwArchDesc = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(fwSys?.architecture || 'air_cooled_chiller') : null;
            const fwEquip = resolveEquip ? resolveEquip(fwArchDesc, fwSys || {}) : {};
            const isFwRdhx = (typeof root.CoolingArchHelpers !== 'undefined' && root.CoolingArchHelpers.isRdhxTerminal)
                ? root.CoolingArchHelpers.isRdhxTerminal(fwArchDesc, fwSys)
                : !!(fwArchDesc?.flags?.isRdhx || fwSys?.airTerminalType === 'rdhx');
            const fwUnits = (isFwRdhx ? fwEquip.rdhx_unit : fwEquip.crah_unit) || [];
            if (fwUnits.length > 0 && typeof root.CRAHEngine !== 'undefined') return root.CRAHEngine.calcPower(fwUnits, airHeatTotal).power_kw;
            return isFwRdhx ? (airHeatTotal / 60) * 1.2 : (airHeatTotal / 60) * 4.8;
        },

        simulateUnit(plantDesign, loadSumm, hourlyWeather, helpers = {}) {
            const calcHourlyEnergy = helpers.calcHourlyEnergy
                || (root.AppStore?.calcHourlyEnergy ? root.AppStore.calcHourlyEnergy.bind(root.AppStore) : null);
            if (!calcHourlyEnergy) {
                throw new Error('calcHourlyEnergy helper required for simulateUnit');
            }

            const onHour = helpers.onHour;
            const itKw = loadSumm.totalItKw || 0;
            const lossKw = loadSumm.lossKw || 0;
            const lossNoHeatKw = loadSumm.lossNoHeatKw || 0; // V9：熱不進入氣冷區的配電損耗（只計耗電）

            const kwh = { it: 0, cduPump: 0, crahFan: 0, heatRejection: 0, chiller: 0, loss: 0 };
            const cduKwh = { unit: 0, pump: 0, heatRej: 0, chiller: 0 };
            const fwKwh = { pump: 0, crahFan: 0, heatRej: 0, chiller: 0 };
            let waterM3 = 0;
            let fcHours = 0;
            let deficitHours = 0;
            let maxDeficitKw = 0;
            let heatRemovedKwh = 0;
            let chillerEnvelopeHours = 0;
            const cduModeHours = { free: 0, partial: 0, mechanical: 0 };
            const fwModeHours = { free: 0, partial: 0, mechanical: 0 };

            // P2-2: 8760 迴圈外預先解析設備與與小時無關之負載參數量 (優化效能)
            const cduSys = plantDesign.cduSystem || {};
            const fwSys  = plantDesign.fanwallSystem || {};
            const cduArch = cduSys.architecture || 'dry_cooler_hx';
            const fwArch  = fwSys.architecture || 'air_cooled_chiller';
            const cduArchDesc = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(cduArch) : null;
            const fwArchDesc  = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(fwArch) : null;

            const cduEquip = (root.AppStore?.resolveEquipment)
                ? root.AppStore.resolveEquipment(cduArchDesc, cduSys)
                : {};
            const fwEquip  = (root.AppStore?.resolveEquipment)
                ? root.AppStore.resolveEquipment(fwArchDesc, fwSys)
                : {};

            const designLiqKw = cduSys.designBasis?.liq_load_kw || loadSumm.liquidHeatKw;
            const cduLoadRatio = designLiqKw > 0 ? Math.min(1.0, loadSumm.liquidHeatKw / designLiqKw) : 1.0;

            const airHeatTotal = (loadSumm.airHeatKw || 0) + lossKw;
            const designAirKw = fwSys.designBasis?.air_load_kw || airHeatTotal;
            const fwLoadRatio = designAirKw > 0 ? Math.min(1.0, airHeatTotal / designAirKw) : 1.0;

            const chwSupplyC = fwSys.chwSupplyC || 12.0;
            const chwReturnC = fwSys.chwReturnC || 18.0;
            const fwBaseCop = chwSupplyC >= 20 ? 5.8 : (chwSupplyC >= 12 ? 4.2 : 3.0);

            const trimItem = (cduSys.sizing || []).find(s => s.key === 'trim_chiller');
            const trimCop = trimItem?.catalog?.find(c => c.model === trimItem.selectedModel)?.cop || 6.2;

            const cduUnits = cduEquip.cdu_unit || [];
            let cduUnitKw = 0;
            let cduDeficitKw = 0;
            if (cduUnits.length > 0 && typeof root.CDUEngine !== 'undefined' && loadSumm.liquidHeatKw > 0) {
                const cduRes = root.CDUEngine.calcPower(cduUnits, loadSumm.liquidHeatKw);
                cduUnitKw = cduRes.power_kw;
                cduDeficitKw = cduRes.deficit_kw || 0;
            } else if (loadSumm.liquidHeatKw > 0) {
                cduUnitKw = (loadSumm.liquidHeatKw / 400) * 2.0;
            }

            const isFwRdhx = (typeof root.CoolingArchHelpers !== 'undefined' && root.CoolingArchHelpers.isRdhxTerminal)
                ? root.CoolingArchHelpers.isRdhxTerminal(fwArchDesc, fwSys)
                : !!(fwArchDesc?.flags?.isRdhx || fwSys?.airTerminalType === 'rdhx');
            const fwUnits = (isFwRdhx ? fwEquip.rdhx_unit : fwEquip.crah_unit) || [];
            let crahFanKw = 0;
            let crahDeficitKw = 0;
            if (fwUnits.length > 0 && typeof root.CRAHEngine !== 'undefined' && airHeatTotal > 0) {
                const crahRes = root.CRAHEngine.calcPower(fwUnits, airHeatTotal);
                crahFanKw = crahRes.power_kw;
                if (crahRes.deficit_kw > 0) {
                    crahDeficitKw = crahRes.deficit_kw;
                }
            } else {
                crahFanKw = (isFwRdhx ? (airHeatTotal / 60) * 1.2 : (airHeatTotal / 60) * 4.8);
            }

            const cduPumps = cduEquip.cdu_pump || [];
            const cduCwPumps = cduEquip.cw_pump || [];
            const fwPumps = fwEquip.fw_pump || [];
            const fwCwPumps = fwEquip.cw_pump || [];

            // Precompute pump operating mode table for 3 seasonal conditions:
            // 0: SUMMER (wb >= 24), 1: SHOULDER (16 <= wb < 24), 2: WINTER (wb < 16)
            const modes = [
                root.FreeCoolingEngine?.PLANT_MODE?.SUMMER || 'summer',
                root.FreeCoolingEngine?.PLANT_MODE?.SHOULDER || 'shoulder',
                root.FreeCoolingEngine?.PLANT_MODE?.WINTER || 'winter'
            ];
            const pumpTable = modes.map(mode => {
                const cduPumpMin = (typeof root.FreeCoolingEngine !== 'undefined') ? root.FreeCoolingEngine.getPumpMinSpeed(mode) : 0.45;
                const cduPumpSpd = Math.max(cduPumpMin, cduLoadRatio);
                const cduFanMin  = (typeof root.FreeCoolingEngine !== 'undefined') ? root.FreeCoolingEngine.getCtFanMinSpeed(mode) : 0.20;
                let cduPriKw   = (cduPumps.length > 0 && typeof root.PlantPumpEngine !== 'undefined' && loadSumm.liquidHeatKw > 0)
                    ? root.PlantPumpEngine.calcPower(cduPumps, cduPumpSpd)
                    : (loadSumm.liquidHeatKw > 0 ? (loadSumm.liquidHeatKw / 500) * (cduSys.hydraulics?.pump_power_kw || 11.0) : 0);
                if (loadSumm.liquidHeatKw > 0) {
                    if (cduCwPumps.length > 0 && typeof root.PlantPumpEngine !== 'undefined') {
                        cduPriKw += root.PlantPumpEngine.calcPower(cduCwPumps, cduPumpSpd);
                    } else if (cduSys.hydraulics?.cw_pump_power_kw) {
                        const baseFrac = 0.15;
                        cduPriKw += cduSys.hydraulics.cw_pump_power_kw * (baseFrac + (1 - baseFrac) * Math.pow(cduPumpSpd, 3));
                    }
                }
                // R8: 有泵組明細時改用全部泵組（FWS、排熱側、一次冰水、冷卻水）；Trim 冰水泵逐時另計
                const cduLoopKw = root.AppStore?.loopPumpKw ? root.AppStore.loopPumpKw(cduSys, cduPumpSpd) : null;
                if (cduLoopKw !== null) cduPriKw = loadSumm.liquidHeatKw > 0 ? cduLoopKw : 0;

                const fwPumpMin = (typeof root.FreeCoolingEngine !== 'undefined') ? root.FreeCoolingEngine.getPumpMinSpeed(mode) : 0.45;
                const fwPumpSpd = Math.max(fwPumpMin, fwLoadRatio);
                const fwFanMin  = (typeof root.FreeCoolingEngine !== 'undefined') ? root.FreeCoolingEngine.getCtFanMinSpeed(mode) : 0.20;
                let fwPmpKw   = (fwPumps.length > 0 && typeof root.PlantPumpEngine !== 'undefined' && airHeatTotal > 0)
                    ? root.PlantPumpEngine.calcPower(fwPumps, fwPumpSpd)
                    : 0;
                if (airHeatTotal > 0) {
                    if (fwCwPumps.length > 0 && typeof root.PlantPumpEngine !== 'undefined') {
                        fwPmpKw += root.PlantPumpEngine.calcPower(fwCwPumps, fwPumpSpd);
                    } else if (fwSys.hydraulics?.cw_pump_power_kw) {
                        const baseFrac = 0.15;
                        fwPmpKw += fwSys.hydraulics.cw_pump_power_kw * (baseFrac + (1 - baseFrac) * Math.pow(fwPumpSpd, 3));
                    }
                }
                // R8: 有泵組明細時改用全部泵組（二次 / 一次冰水泵、冷卻水泵）
                const fwLoopKw = root.AppStore?.loopPumpKw ? root.AppStore.loopPumpKw(fwSys, fwPumpSpd) : null;
                if (fwLoopKw !== null) fwPmpKw = airHeatTotal > 0 ? fwLoopKw : 0;

                return {
                    cduPumpSpeed: cduPumpSpd,
                    cduFanMinSpeed: cduFanMin,
                    cduPrimaryPumpKw: cduPriKw,
                    cduPumpKw: cduUnitKw + cduPriKw,
                    fwPumpSpeed: fwPumpSpd,
                    fwFanMinSpeed: fwFanMin,
                    fwPumpKw: fwPmpKw
                };
            });

            const pre = {
                cduArchDesc,
                fwArchDesc,
                cduEquip,
                fwEquip,
                designLiqKw,
                cduLoadRatio,
                airHeatTotal,
                designAirKw,
                fwLoadRatio,
                chwSupplyC,
                chwReturnC,
                fwBaseCop,
                trimCop,
                cduUnits,
                cduUnitKw,
                cduDeficitKw,
                fwUnits,
                crahFanKw,
                crahDeficitKw,
                cduPumps,
                cduCwPumps,
                fwPumps,
                fwCwPumps,
                pumpTable
            };

            const weatherCache = new Map();
            for (let i = 0; i < 8760; i++) {
                const w = hourlyWeather[i] || { db: 25, wb: 20 };
                const cacheKey = (w.db !== undefined && w.wb !== undefined) ? `${w.db}_${w.wb}` : null;
                let hr = cacheKey !== null ? weatherCache.get(cacheKey) : undefined;
                if (hr === undefined) {
                    hr = calcHourlyEnergy(plantDesign, loadSumm, w, pre);
                    if (cacheKey !== null) weatherCache.set(cacheKey, hr);
                }

                kwh.it += itKw;
                kwh.cduPump += hr.cduPumpKw;
                kwh.crahFan += hr.crahFanKw;
                kwh.heatRejection += hr.heatRejKw;
                kwh.chiller += hr.chillerKw;
                kwh.loss += lossKw + lossNoHeatKw;
                waterM3 += hr.waterM3;
                heatRemovedKwh += hr.heatRemovedKw;

                if (hr.isFreeHour) fcHours++;
                if (hr.cduMode && cduModeHours[hr.cduMode] !== undefined) {
                    cduModeHours[hr.cduMode]++;
                }
                if (hr.fwMode && fwModeHours[hr.fwMode] !== undefined) {
                    fwModeHours[hr.fwMode]++;
                }
                if (hr.capacityDeficitKw > 0) {
                    deficitHours++;
                    if (hr.capacityDeficitKw > maxDeficitKw) maxDeficitKw = hr.capacityDeficitKw;
                }
                if (hr.chillerEnvelopeExceeded) {
                    chillerEnvelopeHours++;
                }

                cduKwh.unit += hr.cduKwh.unit;
                cduKwh.pump += hr.cduKwh.pump;
                cduKwh.heatRej += hr.cduKwh.heatRej;
                cduKwh.chiller += hr.cduKwh.chiller;
                fwKwh.pump += (hr.fwKwh.pump || 0);
                fwKwh.crahFan += hr.fwKwh.crahFan;
                fwKwh.heatRej += hr.fwKwh.heatRej;
                fwKwh.chiller += hr.fwKwh.chiller;

                if (onHour) {
                    onHour(i, hr, loadSumm);
                }
            }

            const totalFacKwh = kwh.it + kwh.cduPump + kwh.crahFan + kwh.heatRejection + kwh.chiller + kwh.loss;
            const pue = kwh.it > 0 ? (totalFacKwh / kwh.it).toFixed(3) : '1.000';
            const wue = kwh.it > 0 ? ((waterM3 * 1000) / kwh.it).toFixed(3) : '0.000';

            return {
                kwh,
                cduKwh,
                fwKwh,
                waterM3,
                heatRemovedKwh,
                fcHours,
                deficitHours,
                maxDeficitKw,
                chillerEnvelopeHours,
                totalFacKwh,
                pue: parseFloat(pue),
                wue: parseFloat(wue),
                cduModeHours,
                fwModeHours
            };
        },

        /**
         * Simulates a member unit (DU or CorePod) which may be linked to shared cooling plants.
         * If neither liquid nor air plant is specified, delegates directly to simulateUnit.
         */
        simulateMemberUnit(plantDesign, loadSumm, hourlyWeather, helpers = {}, liqPlant = null, airPlant = null) {
            if (!liqPlant && !airPlant) {
                return this.simulateUnit(plantDesign, loadSumm, hourlyWeather, helpers);
            }

            const calcLiquidLoopHour = helpers.calcLiquidLoopHour || (root.AppStore?.calcLiquidLoopHour ? root.AppStore.calcLiquidLoopHour.bind(root.AppStore) : null);
            const calcAirLoopHour = helpers.calcAirLoopHour || (root.AppStore?.calcAirLoopHour ? root.AppStore.calcAirLoopHour.bind(root.AppStore) : null);
            const resolveEquip = helpers.resolveEquipment || (root.AppStore?.resolveEquipment ? root.AppStore.resolveEquipment.bind(root.AppStore) : null);

            const onHour = helpers.onHour;
            const itKw = loadSumm.totalItKw || 0;
            const lossKw = loadSumm.lossKw || 0;
            const lossNoHeatKw = loadSumm.lossNoHeatKw || 0; // V9：熱不進入氣冷區的配電損耗（只計耗電）

            const kwh = { it: 0, cduPump: 0, crahFan: 0, heatRejection: 0, chiller: 0, loss: 0 };
            const cduKwh = { unit: 0, pump: 0, heatRej: 0, chiller: 0 };
            const fwKwh = { pump: 0, crahFan: 0, heatRej: 0, chiller: 0 };
            let waterM3 = 0;
            let fcHours = 0;
            let deficitHours = 0;
            let maxDeficitKw = 0;
            let heatRemovedKwh = 0;
            let chillerEnvelopeHours = 0;
            let allocatedLiqKwh = 0;
            let allocatedAirKwh = 0;
            let allocatedPlantHeatKwh = 0;   // V13.2：共用機房帶走熱量中分攤到本單元的部分
            const cduModeHours = { free: 0, partial: 0, mechanical: 0 };
            const fwModeHours = { free: 0, partial: 0, mechanical: 0 };

            const cduSys = plantDesign.cduSystem || {};
            const fwSys = plantDesign.fanwallSystem || {};
            const cduArch = cduSys.architecture || 'dry_cooler_hx';
            const fwArch = fwSys.architecture || 'air_cooled_chiller';
            const cduArchDesc = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(cduArch) : null;
            const fwArchDesc  = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(fwArch) : null;

            const cduEquip = resolveEquip ? resolveEquip(cduArchDesc, cduSys) : {};
            const fwEquip  = resolveEquip ? resolveEquip(fwArchDesc, fwSys) : {};

            const cduUnits = cduEquip.cdu_unit || [];
            let cduUnitKw = 0;
            let cduDeficitKw = 0;
            if (cduUnits.length > 0 && typeof root.CDUEngine !== 'undefined' && loadSumm.liquidHeatKw > 0) {
                const cduRes = root.CDUEngine.calcPower(cduUnits, loadSumm.liquidHeatKw);
                cduUnitKw = cduRes.power_kw;
                cduDeficitKw = cduRes.deficit_kw || 0;
            } else if (loadSumm.liquidHeatKw > 0) {
                cduUnitKw = (loadSumm.liquidHeatKw / 400) * 2.0;
            }

            const airHeatTotal = (loadSumm.airHeatKw || 0) + lossKw;
            const isFwRdhx = (typeof root.CoolingArchHelpers !== 'undefined' && root.CoolingArchHelpers.isRdhxTerminal)
                ? root.CoolingArchHelpers.isRdhxTerminal(fwArchDesc, fwSys)
                : !!(fwArchDesc?.flags?.isRdhx || fwSys?.airTerminalType === 'rdhx');
            const fwUnits = (isFwRdhx ? fwEquip.rdhx_unit : fwEquip.crah_unit) || [];
            let crahFanKw = 0;
            let crahDeficitKw = 0;
            if (fwUnits.length > 0 && typeof root.CRAHEngine !== 'undefined' && airHeatTotal > 0) {
                const crahRes = root.CRAHEngine.calcPower(fwUnits, airHeatTotal);
                crahFanKw = crahRes.power_kw;
                if (crahRes.deficit_kw > 0) crahDeficitKw = crahRes.deficit_kw;
            } else if (airHeatTotal > 0) {
                crahFanKw = isFwRdhx ? (airHeatTotal / 60) * 1.2 : (airHeatTotal / 60) * 4.8;
            }

            const liqShare = (liqPlant && liqPlant._sim && liqPlant._sim.totalHeatKw > 0)
                ? (loadSumm.liquidHeatKw / liqPlant._sim.totalHeatKw)
                : (1.0 / (liqPlant?.memberIds?.length || 1));
            const airShare = (airPlant && airPlant._sim && airPlant._sim.totalHeatKw > 0)
                ? ((airHeatTotal + crahFanKw) / airPlant._sim.totalHeatKw)   // V12 E5：機房負載含成員風扇熱
                : (1.0 / (airPlant?.memberIds?.length || 1));

            const weatherCache = new Map();
            for (let i = 0; i < 8760; i++) {
                const w = hourlyWeather[i] || { db: 25, wb: 20 };
                const cacheKey = (w.db !== undefined && w.wb !== undefined) ? `${w.db}_${w.wb}` : null;
                let hr = cacheKey !== null ? weatherCache.get(cacheKey) : undefined;
                if (hr === undefined) {
                    let priPumpKw = 0, liqHeatRejKw = 0, liqChillerKw = 0, liqWaterM3 = 0;
                    let liqDeficit = 0, liqMechLoadKw = 0, liqMode = 'free', liqEnvelope = false;
                    let secPumpKw = 0, airHeatRejKw = 0, airChillerKw = 0, airWaterM3 = 0;
                    let airDeficit = 0, airMechLoadKw = 0, airMode = 'free', airEnvelope = false;
                    let hourAllocatedLiq = 0;
                    let hourAllocatedAir = 0;
                    let liqRemovedKw = 0, airRemovedKw = 0, hourPlantHeatKw = 0;

                    if (liqPlant && liqPlant._sim) {
                        const lHr = liqPlant._sim.hourly[i];
                        priPumpKw = (lHr.primaryPumpKw || 0) * liqShare;
                        liqHeatRejKw = (lHr.fanKw || 0) * liqShare;
                        liqChillerKw = (lHr.compressorKw || 0) * liqShare;
                        liqWaterM3 = (lHr.waterM3 || 0) * liqShare;
                        liqDeficit = cduDeficitKw + ((lHr.deficitKw || 0) * liqShare);
                        liqMechLoadKw = (lHr.mechLoadKw || 0) * liqShare;
                        liqMode = lHr.mode || 'free';
                        liqEnvelope = !!lHr.chillerEnvelopeExceeded;
                        hourAllocatedLiq = priPumpKw + liqHeatRejKw + liqChillerKw;
                        const lHeat = (lHr.heatRemovedKw || 0) * liqShare;
                        hourPlantHeatKw += lHeat;
                        liqRemovedKw = lHeat - cduDeficitKw;
                    } else if (calcLiquidLoopHour) {
                        const lHr = calcLiquidLoopHour(cduSys, loadSumm, w);
                        priPumpKw = lHr.primaryPumpKw || 0;
                        liqHeatRejKw = lHr.fanKw || 0;
                        liqChillerKw = lHr.compressorKw || 0;
                        liqWaterM3 = lHr.waterM3 || 0;
                        liqDeficit = lHr.deficitKw || 0;
                        liqMechLoadKw = lHr.mechLoadKw || 0;
                        liqMode = lHr.mode || 'free';
                        liqEnvelope = !!lHr.chillerEnvelopeExceeded;
                        liqRemovedKw = lHr.heatRemovedKw || 0;
                    }

                    if (airPlant && airPlant._sim) {
                        const aHr = airPlant._sim.hourly[i];
                        secPumpKw = (aHr.pumpKw || 0) * airShare;
                        airHeatRejKw = (aHr.fanKw || 0) * airShare;
                        airChillerKw = (aHr.compressorKw || 0) * airShare;
                        airWaterM3 = (aHr.waterM3 || 0) * airShare;
                        airDeficit = crahDeficitKw + ((aHr.deficitKw || 0) * airShare);
                        airMechLoadKw = (aHr.mechLoadKw || 0) * airShare;
                        airMode = aHr.mode || 'free';
                        airEnvelope = !!aHr.chillerEnvelopeExceeded;
                        hourAllocatedAir = secPumpKw + airHeatRejKw + airChillerKw;
                        const aHeat = (aHr.heatRemovedKw || 0) * airShare;
                        hourPlantHeatKw += aHeat;
                        airRemovedKw = aHeat - crahDeficitKw;
                    } else if (calcAirLoopHour) {
                        const aHr = calcAirLoopHour(fwSys, loadSumm, w);
                        secPumpKw = aHr.pumpKw || 0;
                        airHeatRejKw = aHr.fanKw || 0;
                        airChillerKw = aHr.compressorKw || 0;
                        airWaterM3 = aHr.waterM3 || 0;
                        airDeficit = aHr.deficitKw || 0;
                        airMechLoadKw = aHr.mechLoadKw || 0;
                        airMode = aHr.mode || 'free';
                        airEnvelope = !!aHr.chillerEnvelopeExceeded;
                        airRemovedKw = aHr.heatRemovedKw || 0;
                    }

                    const hourCduPumpKw = cduUnitKw + priPumpKw + secPumpKw;
                    const hourCrahFanKw = crahFanKw;
                    const hourHeatRejKw = liqHeatRejKw + airHeatRejKw;
                    const hourChillerKw = liqChillerKw + airChillerKw;
                    const hourWaterM3   = liqWaterM3 + airWaterM3;
                    const hourDeficitKw = liqDeficit + airDeficit;
                    const hourMechLoadKw = liqMechLoadKw + airMechLoadKw;
                    const hourIsFree = (loadSumm.liquidHeatKw === 0 || liqMode === 'free') && (airHeatTotal === 0 || airMode === 'free');
                    const hourHeatRemovedKw = Math.max(0, liqRemovedKw) + Math.max(0, airRemovedKw);   // V13.2：設備側帶走熱量，不再用負載反推

                    hr = {
                        cduPumpKw: hourCduPumpKw,
                        crahFanKw: hourCrahFanKw,
                        heatRejKw: hourHeatRejKw,
                        chillerKw: hourChillerKw,
                        lossKw,
                        waterM3: hourWaterM3,
                        isFreeHour: hourIsFree,
                        capacityDeficitKw: hourDeficitKw,
                        heatRemovedKw: hourHeatRemovedKw,
                        cduMode: liqMode,
                        fwMode: airMode,
                        combinedMode: (liqMode === 'free' && airMode === 'free') ? 'free' : ((liqMode === 'mechanical' && airMode === 'mechanical') ? 'mechanical' : 'partial'),
                        mechLoadKw: hourMechLoadKw,
                        chillerEnvelopeExceeded: !!(liqEnvelope || airEnvelope),
                        hourAllocatedLiq,
                        hourAllocatedAir,
                        hourPlantHeatKw,
                        cduKwh: {
                            unit: cduUnitKw,
                            pump: priPumpKw,
                            heatRej: liqHeatRejKw,
                            chiller: liqChillerKw,
                            trimLoadKw: liqMechLoadKw
                        },
                        fwKwh: {
                            pump: secPumpKw,
                            crahFan: hourCrahFanKw,
                            heatRej: airHeatRejKw,
                            chiller: airChillerKw,
                            chillerLoadKw: airMechLoadKw
                        }
                    };
                    if (cacheKey !== null) weatherCache.set(cacheKey, hr);
                }

                kwh.it += itKw;
                kwh.cduPump += hr.cduPumpKw;
                kwh.crahFan += hr.crahFanKw;
                kwh.heatRejection += hr.heatRejKw;
                kwh.chiller += hr.chillerKw;
                kwh.loss += lossKw + lossNoHeatKw;
                waterM3 += hr.waterM3;
                heatRemovedKwh += hr.heatRemovedKw;
                allocatedLiqKwh += (hr.hourAllocatedLiq || 0);
                allocatedAirKwh += (hr.hourAllocatedAir || 0);
                allocatedPlantHeatKwh += (hr.hourPlantHeatKw || 0);

                if (hr.isFreeHour) fcHours++;
                if (hr.cduMode && cduModeHours[hr.cduMode] !== undefined) cduModeHours[hr.cduMode]++;
                if (hr.fwMode && fwModeHours[hr.fwMode] !== undefined) fwModeHours[hr.fwMode]++;
                if (hr.capacityDeficitKw > 0) {
                    deficitHours++;
                    if (hr.capacityDeficitKw > maxDeficitKw) maxDeficitKw = hr.capacityDeficitKw;
                }
                if (hr.chillerEnvelopeExceeded) chillerEnvelopeHours++;

                cduKwh.unit += hr.cduKwh.unit;
                cduKwh.pump += hr.cduKwh.pump;
                cduKwh.heatRej += hr.cduKwh.heatRej;
                cduKwh.chiller += hr.cduKwh.chiller;
                fwKwh.pump += hr.fwKwh.pump;
                fwKwh.crahFan += hr.fwKwh.crahFan;
                fwKwh.heatRej += hr.fwKwh.heatRej;
                fwKwh.chiller += hr.fwKwh.chiller;

                if (onHour) {
                    onHour(i, hr, loadSumm);
                }
            }

            const totalFacKwh = kwh.it + kwh.cduPump + kwh.crahFan + kwh.heatRejection + kwh.chiller + kwh.loss;
            const pue = kwh.it > 0 ? (totalFacKwh / kwh.it).toFixed(3) : '1.000';
            const wue = kwh.it > 0 ? ((waterM3 * 1000) / kwh.it).toFixed(3) : '0.000';

            return {
                kwh,
                cduKwh,
                fwKwh,
                waterM3,
                heatRemovedKwh,
                fcHours,
                deficitHours,
                maxDeficitKw,
                chillerEnvelopeHours,
                totalFacKwh,
                pue: parseFloat(pue),
                wue: parseFloat(wue),
                cduModeHours,
                fwModeHours,
                allocatedLiqKwh,
                allocatedAirKwh,
                allocatedPlantHeatKwh,
                allocatedPlantMwh: Math.round((allocatedLiqKwh + allocatedAirKwh) / 1000)
            };
        },

        /**
         * Formats the byDu or byCorePod result object from simulation results.
         */
        formatUnitResult(unitMeta, plantDesign, loadSumm, sim) {
            const cduSys = plantDesign.cduSystem;
            const fwSys = plantDesign.fanwallSystem;
            const cduArch = cduSys.architecture || 'dry_cooler_hx';
            const fwArch = fwSys.architecture || 'air_cooled_chiller';

            return {
                ...unitMeta,
                liquidPlantId: unitMeta.liquidPlantId ?? cduSys?.plantId ?? null,
                airPlantId: unitMeta.airPlantId ?? fwSys?.plantId ?? null,
                allocatedPlantMwh: unitMeta.allocatedPlantMwh ?? sim?.allocatedPlantMwh ?? 0,
                cduArchitecture: cduArch,
                cduSupplyTemp: cduSys.fwsSupplyC,
                cduReturnTemp: cduSys.fwsReturnC,
                fwArchitecture: fwArch,
                fwSupplyTemp: fwSys.chwSupplyC,
                cduModeHours: sim.cduModeHours || { free: 0, partial: 0, mechanical: 0 },
                fwModeHours: sim.fwModeHours || { free: 0, partial: 0, mechanical: 0 },
                totalItKw: loadSumm.totalItKw,
                liquidHeatKw: loadSumm.liquidHeatKw,
                airHeatKw: loadSumm.airHeatKw,
                lossKw: loadSumm.lossKw,
                dlcPct: loadSumm.dlcPct,
                annualPue: sim.pue,
                annualWue: sim.wue,
                annualWaterM3: Math.round(sim.waterM3),
                annualTotalMwh: Math.round(sim.totalFacKwh / 1000),
                annualItMwh: Math.round(sim.kwh.it / 1000),
                fcHours: sim.fcHours,
                deficitHours: sim.deficitHours,
                maxDeficitKw: Math.round(sim.maxDeficitKw),
                chillerEnvelopeHours: sim.chillerEnvelopeHours || 0,
                cduSystemMwh: Math.round((sim.cduKwh.unit + sim.cduKwh.pump + sim.cduKwh.heatRej + sim.cduKwh.chiller) / 1000),
                fwSystemMwh: Math.round(((sim.fwKwh.pump || 0) + sim.fwKwh.crahFan + sim.fwKwh.heatRej + sim.fwKwh.chiller) / 1000),
                cduUnitKwh: Math.round(sim.cduKwh.unit),
                cduUnitMwh: Math.round(sim.cduKwh.unit / 1000),
                cduPrimaryPumpKwh: Math.round(sim.cduKwh.pump),
                cduKwh: sim.cduKwh,
                cduPumpMwh: Math.round(sim.kwh.cduPump / 1000),
                crahFanMwh: Math.round(sim.kwh.crahFan / 1000),
                heatRejectionMwh: Math.round(sim.kwh.heatRejection / 1000),
                chillerMwh: Math.round(sim.kwh.chiller / 1000),
                lossMwh: Math.round(sim.kwh.loss / 1000)
            };
        },

        /**
         * Calculates energy, thermal, and hydraulic ledgers.
         */
        calculateLedgers(overallKwh, overallTotalKwh, totalLiquidHeatKwh, totalAirHeatKwh, totalHeatRemovedKwh, plantAllocations = []) {
            const hvacTotalKwh = overallKwh.cduPump + overallKwh.crahFan + overallKwh.heatRejection + overallKwh.chiller;
            // V9：只有「熱進入氣冷區」的損耗算入需移除熱量（輔助負載與不進入氣冷區的損耗不算）
            const lossHeatKwh = (overallKwh.lossHeat !== undefined) ? overallKwh.lossHeat : overallKwh.loss;
            const totalGenHeatKwh = overallKwh.it + lossHeatKwh + (overallKwh.crahFan || 0);   // V12 E5：CRAH／RDHx 風扇熱留在機房
            const thermalImbalanceKwh = totalGenHeatKwh - totalHeatRemovedKwh;
            const thermalTolKwh = Math.max(1e-3, Math.abs(totalGenHeatKwh) * 1e-6);
            const thermalIsBalanced = Math.abs(thermalImbalanceKwh) < thermalTolKwh;

            const totalPumpEnergyKwh = overallKwh.cduPump;
            const hasAnyCoolingLoad = (totalLiquidHeatKwh + totalAirHeatKwh) > 0;
            const hydraulicIsOk = totalPumpEnergyKwh >= 0 && (!hasAnyCoolingLoad || totalPumpEnergyKwh > 0);

            const energyLedger = {
                it_kwh: overallKwh.it,
                hvac_kwh: hvacTotalKwh,
                loss_kwh: overallKwh.loss,
                facility_total_kwh: overallTotalKwh,
                cdu_pump_kwh: overallKwh.cduPump,
                crah_fan_kwh: overallKwh.crahFan,
                heat_rejection_kwh: overallKwh.heatRejection,
                chiller_kwh: overallKwh.chiller,
                is_balanced: Math.abs(overallTotalKwh - (overallKwh.it + hvacTotalKwh + overallKwh.loss)) < 1e-3
            };
            if (plantAllocations && plantAllocations.length > 0) {
                energyLedger.plant_allocations = plantAllocations;
                energyLedger.plant_allocations_balanced = plantAllocations.every(pa => pa.is_balanced);
            }

            const thermalLedger = {
                it_heat_kwh: overallKwh.it,
                loss_heat_kwh: lossHeatKwh,
                total_heat_generated_kwh: totalGenHeatKwh,
                liquid_heat_kwh: totalLiquidHeatKwh,
                air_heat_kwh: totalAirHeatKwh,
                total_heat_removed_kwh: totalHeatRemovedKwh,
                imbalance_kwh: thermalImbalanceKwh,
                is_balanced: thermalIsBalanced
            };

            const hydraulicLedger = {
                total_pump_energy_kwh: totalPumpEnergyKwh,
                note: 'partial_sanity_check_only_no_flow_head_model_yet',
                is_hydraulic_ok: hydraulicIsOk
            };

            return { energyLedger, thermalLedger, hydraulicLedger };
        },

        /**
         * Builds the 8760 hourly profile and counts free cooling mode hours.
         */
        buildHourlyProfile(hourlyWeather, hourlyFacilityStats) {
            let cduFreeHours = 0, cduPartialHours = 0, cduMechHours = 0;
            let fwFreeHours = 0, fwPartialHours = 0, fwMechHours = 0;
            let combinedFreeHours = 0, combinedPartialHours = 0, combinedMechHours = 0;
            const hourlyProfile = [];

            for (let i = 0; i < 8760; i++) {
                const w = hourlyWeather[i] || { db: 25, wb: 20 };
                const it = hourlyFacilityStats[i].itKw;
                const tot = hourlyFacilityStats[i].totalKw;
                const chKw = hourlyFacilityStats[i].chillerKw || 0;
                const coolKw = (hourlyFacilityStats[i].coolingNoPumpKw || 0) + (hourlyFacilityStats[i].cduPumpKw || 0);
                const pue = it > 0 ? parseFloat((tot / it).toFixed(3)) : 1.0;

                const cduMode = hourlyFacilityStats[i].cduMode || 'free';
                const fwMode = hourlyFacilityStats[i].fwMode || (chKw > 0 ? 'mechanical' : 'free');
                const combinedMode = (cduMode === 'free' && fwMode === 'free')
                    ? 'free'
                    : ((cduMode === 'mechanical' && fwMode === 'mechanical') ? 'mechanical' : 'partial');

                if (cduMode === 'free') cduFreeHours++;
                else if (cduMode === 'partial') cduPartialHours++;
                else cduMechHours++;

                if (fwMode === 'free') fwFreeHours++;
                else if (fwMode === 'partial') fwPartialHours++;
                else fwMechHours++;

                if (combinedMode === 'free') combinedFreeHours++;
                else if (combinedMode === 'partial') combinedPartialHours++;
                else combinedMechHours++;

                hourlyProfile.push({
                    hourIndex: i,
                    month: hourToMonth(i) + 1,
                    dayOfYear: Math.floor(i / 24) + 1,
                    hourOfDay: i % 24,
                    db: w.db,
                    wb: w.wb,
                    // R8: 功率保留 2 位小數（原為整數），Excel 計算書以逐時資料加總驗證年度值時誤差 < 0.01%
                    itKw: round2(it),
                    pue: pue,
                    mode: cduMode,
                    cduMode: cduMode,
                    fwMode: fwMode,
                    combinedMode: combinedMode,
                    chillerKw: round2(chKw),
                    mechLoadKw: round2(hourlyFacilityStats[i].mechLoadKw || 0),
                    cduPumpKw: round2(hourlyFacilityStats[i].cduPumpKw || 0),
                    crahFanKw: round2(hourlyFacilityStats[i].crahFanKw || 0),
                    heatRejKw: round2(hourlyFacilityStats[i].heatRejKw || 0),
                    coolingKw: round2(coolKw),
                    totalKw: round2(tot),
                    waterM3: parseFloat(((hourlyFacilityStats[i].waterM3 || 0)).toFixed(4))
                });
            }

            return {
                hourlyProfile,
                cduFcStats: {
                    freeHours: cduFreeHours,
                    freeHoursPct: parseFloat(((cduFreeHours / 8760) * 100).toFixed(1)),
                    partialHours: cduPartialHours,
                    partialHoursPct: parseFloat(((cduPartialHours / 8760) * 100).toFixed(1)),
                    mechHours: cduMechHours,
                    mechHoursPct: parseFloat(((cduMechHours / 8760) * 100).toFixed(1))
                },
                fwFcStats: {
                    freeHours: fwFreeHours,
                    freeHoursPct: parseFloat(((fwFreeHours / 8760) * 100).toFixed(1)),
                    partialHours: fwPartialHours,
                    partialHoursPct: parseFloat(((fwPartialHours / 8760) * 100).toFixed(1)),
                    mechHours: fwMechHours,
                    mechHoursPct: parseFloat(((fwMechHours / 8760) * 100).toFixed(1))
                },
                combinedFcStats: {
                    freeHours: combinedFreeHours,
                    freeHoursPct: parseFloat(((combinedFreeHours / 8760) * 100).toFixed(1)),
                    partialHours: combinedPartialHours,
                    partialHoursPct: parseFloat(((combinedPartialHours / 8760) * 100).toFixed(1)),
                    mechHours: combinedMechHours,
                    mechHoursPct: parseFloat(((combinedMechHours / 8760) * 100).toFixed(1))
                },
                cduFreeHours,
                cduPartialHours,
                cduMechHours
            };
        },

        /**
         * Executes the full annual simulation for all DUs and CorePODs.
         *
         * @param {Object} state - AppStore.state
         * @param {Array} hourlyWeather - 8760 hourly weather array
         * @param {Object} helpers - Store callbacks { calcDuSummary, calcCorePodSummary, bridgeDuToPlantModel, calcHourlyEnergy }
         * @returns {Object} Complete results structure conforming to AppStore.state.results contract
         */
        run(state, hourlyWeather, helpers = {}, opts = {}) {
            // V9 Phase 2：損耗分成「熱進入氣冷區」與「只計耗電」兩部分；輔助負載為固定 kW
            const facilityLossPct = opts.lossTotalPct ?? state.facilityElectricalLossPct ?? 0.0;
            const lossHeatPct = opts.lossHeatPct ?? facilityLossPct;
            const auxKw = Math.max(0, opts.auxKw || 0);
            const itLoadFactor = (opts.itLoadFactor > 0 && opts.itLoadFactor <= 1) ? opts.itLoadFactor : 1;
            const scaleSumm = (s) => (itLoadFactor === 1) ? s : Object.assign({}, s, {
                totalItKw: (s.totalItKw || 0) * itLoadFactor,
                liquidHeatKw: (s.liquidHeatKw || 0) * itLoadFactor,
                airHeatKw: (s.airHeatKw || 0) * itLoadFactor,
                lossKw: (s.lossKw || 0) * itLoadFactor,
                lossNoHeatKw: (s.lossNoHeatKw || 0) * itLoadFactor
            });
            let lossHeatKwhTotal = 0;
            const byDuResults = [];
            let totalAllItKw = 0;
            let totalAllWaterM3 = 0;
            let totalAllHeatRemovedKwh = 0;
            const overallKwh = { it: 0, cduPump: 0, crahFan: 0, heatRejection: 0, chiller: 0, loss: 0, cduUnitKwh: 0, cduPrimaryPumpKwh: 0 };
            let totalAllCduUnitKwh = 0;
            let totalAllCduPriPumpKwh = 0;
            const monthlyStats = Array.from({ length: 12 }, () => ({
                totalKwh: 0,
                itKwh: 0,
                coolKwh: 0,
                cduPumpKwh: 0,
                crahFanKwh: 0,
                heatRejKwh: 0,
                chillerKwh: 0,
                lossKwh: 0,
                waterM3: 0,
                coolNoPumpKwh: 0
            }));
            const hourlyFacilityStats = Array.from({ length: 8760 }, () => ({
                itKw: 0,
                totalKw: 0,
                coolingNoPumpKw: 0,
                cduPumpKw: 0,
                crahFanKw: 0,
                heatRejKw: 0,
                chillerKw: 0,
                mechLoadKw: 0,
                waterM3: 0,
                cduMode: 'free',
                fwMode: 'free'
            }));

            const onHour = (i, hr, summ) => {
                const mIdx = hourToMonth(i);
                const hourCoolingNoPump = hr.crahFanKw + hr.heatRejKw + hr.chillerKw;
                const hourCooling = hr.cduPumpKw + hourCoolingNoPump;
                const hourLoss = summ.lossKw + (summ.lossNoHeatKw || 0);
                const hourTotal = summ.totalItKw + hourCooling + hourLoss;

                monthlyStats[mIdx].totalKwh += hourTotal;
                monthlyStats[mIdx].itKwh += summ.totalItKw;
                monthlyStats[mIdx].coolKwh += hourCooling;
                monthlyStats[mIdx].cduPumpKwh += hr.cduPumpKw;
                monthlyStats[mIdx].crahFanKwh += hr.crahFanKw;
                monthlyStats[mIdx].heatRejKwh += hr.heatRejKw;
                monthlyStats[mIdx].chillerKwh += hr.chillerKw;
                monthlyStats[mIdx].lossKwh += hourLoss;
                monthlyStats[mIdx].waterM3 += (hr.waterM3 || 0);
                monthlyStats[mIdx].coolNoPumpKwh += hourCoolingNoPump;

                hourlyFacilityStats[i].itKw += summ.totalItKw;
                hourlyFacilityStats[i].totalKw += hourTotal;
                hourlyFacilityStats[i].coolingNoPumpKw += hourCoolingNoPump;
                hourlyFacilityStats[i].cduPumpKw += hr.cduPumpKw;
                hourlyFacilityStats[i].crahFanKw += hr.crahFanKw;
                hourlyFacilityStats[i].heatRejKw += hr.heatRejKw;
                hourlyFacilityStats[i].chillerKw += hr.chillerKw;
                hourlyFacilityStats[i].mechLoadKw = (hourlyFacilityStats[i].mechLoadKw || 0) + (hr.mechLoadKw || 0);
                hourlyFacilityStats[i].waterM3 = (hourlyFacilityStats[i].waterM3 || 0) + (hr.waterM3 || 0);

                if (hr.cduMode === 'mechanical' || (hr.cduMode === 'partial' && hourlyFacilityStats[i].cduMode !== 'mechanical')) {
                    hourlyFacilityStats[i].cduMode = hr.cduMode;
                }
                if (hr.fwMode === 'mechanical' || (hr.fwMode === 'partial' && hourlyFacilityStats[i].fwMode !== 'mechanical')) {
                    hourlyFacilityStats[i].fwMode = hr.fwMode;
                }
            };

            const simHelpers = {
                calcHourlyEnergy: helpers.calcHourlyEnergy,
                calcLiquidLoopHour: helpers.calcLiquidLoopHour,
                calcAirLoopHour: helpers.calcAirLoopHour,
                resolveEquipment: helpers.resolveEquipment,
                onHour
            };

            // P-3: 預先檢查共用冷卻系統群組 (Cooling Plants)
            if (helpers.bridgePlantModel && Array.isArray(state.coolingPlants)) {
                state.coolingPlants.forEach(p => helpers.bridgePlantModel(p));
            }
            const activePlants = (state.coolingPlants || []).filter(p => !p.isEmpty && Array.isArray(p.memberIds) && p.memberIds.length > 0);
            const plantById = new Map();
            activePlants.forEach(p => plantById.set(p.id, p));

            // 建立全部單元查找表與預備負載合計
            const allUnitsMap = new Map();
            (state.halls || []).forEach(h => (h.dus || []).forEach(d => allUnitsMap.set(d.id, d)));
            (state.corePods || []).filter(p => p.enabled !== false).forEach(p => allUnitsMap.set(p.id, p));   // V13.2：停用的 POD 不計入共用機房負載

            // 若有啟用中的共用群組，先執行群組 8760 小時主機房設備模擬
            activePlants.forEach(p => {
                let qSum = 0;
                let fanSum = 0;   // V12 E5：氣冷共用機房要帶走成員機房內的 CRAH 風扇熱
                p.memberIds.forEach(id => {
                    const u = allUnitsMap.get(id);
                    if (u) {
                        const s = u.sus ? (helpers.calcDuSummary ? helpers.calcDuSummary(u) : u) : (helpers.calcCorePodSummary ? helpers.calcCorePodSummary(u) : u);
                        const loss = (s.totalItKw || 0) * (lossHeatPct / 100);
                        const memberQ = (p.loop === 'liquid' ? (s.liquidHeatKw || 0) : ((s.airHeatKw || 0) + loss)) * itLoadFactor;
                        qSum += memberQ;
                        if (p.loop !== 'liquid') fanSum += AnnualRunner.crahFanKwFor(u.plantDesign?.fanwallSystem, memberQ, helpers.resolveEquipment);
                    }
                });

                const plantHourly = new Array(8760);
                const plantAnnualKwh = { chiller: 0, heatRej: 0, pump: 0 };
                let plantWaterM3 = 0;
                const plantModeHours = { free: 0, partial: 0, mechanical: 0 };
                let plantDeficitHours = 0;
                let plantHeatRemovedKwh = 0;
                const pWeatherCache = new Map();

                for (let h = 0; h < 8760; h++) {
                    const w = hourlyWeather[h] || { db: 25, wb: 20 };
                    const cacheKey = (w.db !== undefined && w.wb !== undefined) ? `${w.db}_${w.wb}` : null;
                    let pHr = cacheKey !== null ? pWeatherCache.get(cacheKey) : undefined;
                    if (pHr === undefined) {
                        if (p.loop === 'liquid') {
                            pHr = helpers.calcLiquidLoopHour
                                ? helpers.calcLiquidLoopHour(p.system, { liquidHeatKw: qSum }, w)
                                : (root.AppStore?.calcLiquidLoopHour ? root.AppStore.calcLiquidLoopHour(p.system, { liquidHeatKw: qSum }, w) : null);
                        } else {
                            pHr = helpers.calcAirLoopHour
                                ? helpers.calcAirLoopHour(p.system, { airHeatKw: qSum, lossKw: 0, extraHeatKw: fanSum }, w)
                                : (root.AppStore?.calcAirLoopHour ? root.AppStore.calcAirLoopHour(p.system, { airHeatKw: qSum, lossKw: 0, extraHeatKw: fanSum }, w) : null);
                        }
                        if (cacheKey !== null && pHr) pWeatherCache.set(cacheKey, pHr);
                    }
                    if (!pHr) {
                        pHr = { compressorKw: 0, fanKw: 0, pumpKw: 0, primaryPumpKw: 0, waterM3: 0, mode: 'free', deficitKw: 0, mechLoadKw: 0, chillerEnvelopeExceeded: false };
                    }
                    plantHourly[h] = pHr;
                    plantAnnualKwh.chiller += (pHr.compressorKw || 0);
                    plantAnnualKwh.heatRej += (pHr.fanKw || 0);
                    plantAnnualKwh.pump += (p.loop === 'liquid' ? (pHr.primaryPumpKw || 0) : (pHr.pumpKw || 0));
                    plantWaterM3 += (pHr.waterM3 || 0);
                    plantHeatRemovedKwh += (pHr.heatRemovedKw || 0);
                    if (pHr.mode && plantModeHours[pHr.mode] !== undefined) {
                        plantModeHours[pHr.mode]++;
                    }
                    if (pHr.deficitKw > 0) {
                        plantDeficitHours++;
                    }
                }

                p._sim = {
                    hourly: plantHourly,
                    annualKwh: plantAnnualKwh,
                    waterM3: plantWaterM3,
                    heatRemovedKwh: plantHeatRemovedKwh,
                    modeHours: plantModeHours,
                    deficitHours: plantDeficitHours,
                    peakLoadKw: qSum + fanSum,
                    totalHeatKw: qSum + fanSum,
                    totalKwh: plantAnnualKwh.chiller + plantAnnualKwh.heatRej + plantAnnualKwh.pump
                };
                p._allocatedKwh = 0;
            });

            // 1. Simulate DUs
            (state.halls || []).forEach(hall => {
                (hall.dus || []).forEach(du => {
                    const duSummDesign = helpers.calcDuSummary ? helpers.calcDuSummary(du) : du;
                    duSummDesign.lossKw = duSummDesign.totalItKw * (lossHeatPct / 100);
                    duSummDesign.lossNoHeatKw = duSummDesign.totalItKw * ((facilityLossPct - lossHeatPct) / 100);
                    totalAllItKw += duSummDesign.totalItKw;

                    // 選型與水力以 100% 設計負載建立，之後才套用部分負載係數
                    if (helpers.bridgeDuToPlantModel) {
                        helpers.bridgeDuToPlantModel(du, duSummDesign);
                    }
                    const duSumm = scaleSumm(duSummDesign);
                    lossHeatKwhTotal += duSumm.lossKw * 8760;

                    const liqPlant = du.plantDesign?.cduSystem?.plantId ? plantById.get(du.plantDesign.cduSystem.plantId) : null;
                    const airPlant = du.plantDesign?.fanwallSystem?.plantId ? plantById.get(du.plantDesign.fanwallSystem.plantId) : null;

                    const sim = this.simulateMemberUnit(du.plantDesign, duSumm, hourlyWeather, simHelpers, liqPlant, airPlant);

                    if (liqPlant && sim.allocatedLiqKwh) {
                        liqPlant._allocatedKwh = (liqPlant._allocatedKwh || 0) + sim.allocatedLiqKwh;
                    }
                    if (airPlant && sim.allocatedAirKwh) {
                        airPlant._allocatedKwh = (airPlant._allocatedKwh || 0) + sim.allocatedAirKwh;
                    }

                    const unitRes = this.formatUnitResult(
                        {
                            duId: du.id,
                            duName: du.name,
                            hallName: hall.name,
                            liquidPlantId: liqPlant ? liqPlant.id : null,
                            airPlantId: airPlant ? airPlant.id : null,
                            allocatedPlantMwh: sim.allocatedPlantMwh || 0
                        },
                        du.plantDesign,
                        duSumm,
                        sim
                    );
                    byDuResults.push(unitRes);

                    totalAllWaterM3 += sim.waterM3;
                    totalAllCduUnitKwh += sim.cduKwh.unit;
                    totalAllCduPriPumpKwh += (sim.cduKwh.pump || 0);
                    totalAllHeatRemovedKwh += sim.heatRemovedKwh - (sim.allocatedPlantHeatKwh || 0);

                    overallKwh.it += sim.kwh.it;
                    overallKwh.cduPump += sim.kwh.cduPump;
                    overallKwh.crahFan += sim.kwh.crahFan;
                    overallKwh.heatRejection += sim.kwh.heatRejection;
                    overallKwh.chiller += sim.kwh.chiller;
                    overallKwh.loss += sim.kwh.loss;
                });
            });

            // 2. Simulate CorePODs
            const byCorePodResults = [];
            let totalCorePodItKw = 0;
            let totalCorePodTotalKwh = 0;
            let totalCorePodItKwh = 0;
            let totalCorePodWaterM3 = 0;

            (state.corePods || []).filter(p => p.enabled !== false).forEach(pod => {
                const psDesign = helpers.calcCorePodSummary ? helpers.calcCorePodSummary(pod) : pod;
                psDesign.lossKw = psDesign.totalItKw * (lossHeatPct / 100);
                psDesign.lossNoHeatKw = psDesign.totalItKw * ((facilityLossPct - lossHeatPct) / 100);

                if (helpers.bridgeDuToPlantModel) {
                    helpers.bridgeDuToPlantModel(pod, psDesign);
                }
                const ps = scaleSumm(psDesign);
                lossHeatKwhTotal += ps.lossKw * 8760;

                totalCorePodItKw += psDesign.totalItKw;
                totalAllItKw += psDesign.totalItKw;

                const liqPlant = pod.plantDesign?.cduSystem?.plantId ? plantById.get(pod.plantDesign.cduSystem.plantId) : null;
                const airPlant = pod.plantDesign?.fanwallSystem?.plantId ? plantById.get(pod.plantDesign.fanwallSystem.plantId) : null;

                const sim = this.simulateMemberUnit(pod.plantDesign, ps, hourlyWeather, simHelpers, liqPlant, airPlant);

                if (liqPlant && sim.allocatedLiqKwh) {
                    liqPlant._allocatedKwh = (liqPlant._allocatedKwh || 0) + sim.allocatedLiqKwh;
                }
                if (airPlant && sim.allocatedAirKwh) {
                    airPlant._allocatedKwh = (airPlant._allocatedKwh || 0) + sim.allocatedAirKwh;
                }

                const podRes = this.formatUnitResult(
                    {
                        podId: pod.id,
                        podName: pod.name,
                        liquidPlantId: liqPlant ? liqPlant.id : null,
                        airPlantId: airPlant ? airPlant.id : null,
                        allocatedPlantMwh: sim.allocatedPlantMwh || 0
                    },
                    pod.plantDesign,
                    ps,
                    sim
                );
                byCorePodResults.push(podRes);

                totalAllWaterM3 += sim.waterM3;
                totalAllCduUnitKwh += sim.cduKwh.unit;
                totalAllCduPriPumpKwh += (sim.cduKwh.pump || 0);
                totalAllHeatRemovedKwh += sim.heatRemovedKwh - (sim.allocatedPlantHeatKwh || 0);
                totalCorePodTotalKwh += sim.totalFacKwh;
                totalCorePodItKwh += sim.kwh.it;
                totalCorePodWaterM3 += sim.waterM3;

                overallKwh.it += sim.kwh.it;
                overallKwh.cduPump += sim.kwh.cduPump;
                overallKwh.crahFan += sim.kwh.crahFan;
                overallKwh.heatRejection += sim.kwh.heatRejection;
                overallKwh.chiller += sim.kwh.chiller;
                overallKwh.loss += sim.kwh.loss;
            });

            // V9 Phase 2：固定輔助負載（照明、辦公空調、MAU 等），全年 8,760 h 定值，計入 loss 類別
            const electricalLossKwh = overallKwh.loss;
            if (auxKw > 0) {
                overallKwh.loss += auxKw * 8760;
                for (let i = 0; i < 8760; i++) {
                    hourlyFacilityStats[i].totalKw += auxKw;
                    const mIdx = hourToMonth(i);
                    monthlyStats[mIdx].totalKwh += auxKw;
                    monthlyStats[mIdx].lossKwh += auxKw;
                }
            }
            overallKwh.lossHeat = lossHeatKwhTotal;
            const itKwhForDetail = overallKwh.it;
            overallKwh.lossDetail = {
                electricalKwh: electricalLossKwh,
                heatToAirKwh: lossHeatKwhTotal,
                auxKwh: auxKw * 8760,
                items: (opts.facilityLoads?.lossItems || []).map(x => ({ key: x.key, pct: x.pct, heatToAir: x.heatToAir, kwh: itKwhForDetail * x.pct / 100 })),
                aux: (opts.facilityLoads?.auxLoads || []).map(x => ({ key: x.key, kw: x.kw, kwh: x.kw * 8760 }))
            };
            overallKwh.itLoadFactor = itLoadFactor;

            overallKwh.cduUnitKwh = Math.round(totalAllCduUnitKwh);
            overallKwh.cduUnit = overallKwh.cduUnitKwh;
            overallKwh.cduPrimaryPumpKwh = Math.round(totalAllCduPriPumpKwh);

            const overallTotalKwh = overallKwh.it + overallKwh.cduPump + overallKwh.crahFan + overallKwh.heatRejection + overallKwh.chiller + overallKwh.loss;
            const overallPue = overallKwh.it > 0 ? (overallTotalKwh / overallKwh.it).toFixed(3) : '1.000';
            const overallP_Pue = overallKwh.it > 0 ? ((overallKwh.it + overallKwh.crahFan + overallKwh.heatRejection + overallKwh.chiller) / overallKwh.it).toFixed(3) : '1.000';
            const overallWue = overallKwh.it > 0 ? ((totalAllWaterM3 * 1000) / overallKwh.it).toFixed(3) : '0.000';

            // Peak PUE and pPUE tracking
            let maxPue = 1.0, maxP_Pue = 1.0;
            let peakMonth = 1, peakHour = 0;
            for (let i = 0; i < 8760; i++) {
                const it = hourlyFacilityStats[i].itKw;
                if (it > 0) {
                    const hPue = hourlyFacilityStats[i].totalKw / it;
                    const hP_Pue = (it + hourlyFacilityStats[i].coolingNoPumpKw) / it;
                    if (hPue > maxPue) {
                        maxPue = hPue;
                        peakMonth = hourToMonth(i) + 1;
                        peakHour = i % 24;
                    }
                    if (hP_Pue > maxP_Pue) {
                        maxP_Pue = hP_Pue;
                    }
                }
            }

            const corePodGroupPue = totalCorePodItKwh > 0 ? parseFloat((totalCorePodTotalKwh / totalCorePodItKwh).toFixed(3)) : 1.000;
            const corePodGroupWue = totalCorePodItKwh > 0 ? parseFloat(((totalCorePodWaterM3 * 1000) / totalCorePodItKwh).toFixed(3)) : 0.000;

            const allUnitDeficitHours = [...byDuResults, ...byCorePodResults].map(r => r.deficitHours || 0);
            const allUnitMaxDeficitKw = [...byDuResults, ...byCorePodResults].map(r => r.maxDeficitKw || 0);
            const allUnitEnvelopeHours = [...byDuResults, ...byCorePodResults].map(r => r.chillerEnvelopeHours || 0);
            const overallDeficitHours = allUnitDeficitHours.length ? Math.max(...allUnitDeficitHours) : 0;
            const overallMaxDeficitKw = allUnitMaxDeficitKw.length ? Math.max(...allUnitMaxDeficitKw) : 0;
            const overallChillerEnvelopeHours = allUnitEnvelopeHours.length ? Math.max(...allUnitEnvelopeHours) : 0;

            const totalLiquidHeatKwh = byDuResults.reduce((s, d) => s + (d.liquidHeatKw * 8760), 0) + byCorePodResults.reduce((s, p) => s + (p.liquidHeatKw * 8760), 0);
            const totalAirHeatKwh = byDuResults.reduce((s, d) => s + (((d.airHeatKw || 0) + (d.lossKw || 0)) * 8760), 0) + byCorePodResults.reduce((s, p) => s + (((p.airHeatKw || 0) + (p.lossKw || 0)) * 8760), 0);

            // V13.2：共用機房以「機房設備帶走的總熱量」計入（上面單元只計自有設備），
            //   機房多算或漏算成員負載時，熱平衡就不會閉合。
            activePlants.forEach(p => { totalAllHeatRemovedKwh += (p._sim?.heatRemovedKwh || 0); });

            const plantAllocations = activePlants.map(p => ({
                plantId: p.id,
                plantName: p.name,
                plantTotalKwh: p._sim?.totalKwh || 0,
                allocatedKwh: p._allocatedKwh || 0,
                diffKwh: Math.abs((p._sim?.totalKwh || 0) - (p._allocatedKwh || 0)),
                is_balanced: Math.abs((p._sim?.totalKwh || 0) - (p._allocatedKwh || 0)) < Math.max(1e-3, (p._sim?.totalKwh || 0) * 1e-6)
            }));

            const { energyLedger, thermalLedger, hydraulicLedger } = this.calculateLedgers(
                overallKwh,
                overallTotalKwh,
                totalLiquidHeatKwh,
                totalAirHeatKwh,
                totalAllHeatRemovedKwh,
                plantAllocations
            );

            const byPlantResults = activePlants.map(p => ({
                id: p.id,
                name: p.name,
                loop: p.loop,
                memberIds: p.memberIds.filter(id => allUnitsMap.has(id)),
                annualMwh: {
                    chiller: Math.round((p._sim?.annualKwh?.chiller || 0) / 1000),
                    heatRej: Math.round((p._sim?.annualKwh?.heatRej || 0) / 1000),
                    pump: Math.round((p._sim?.annualKwh?.pump || 0) / 1000)
                },
                waterM3: Math.round(p._sim?.waterM3 || 0),
                modeHours: p._sim?.modeHours || { free: 0, partial: 0, mechanical: 0 },
                deficitHours: p._sim?.deficitHours || 0,
                peakLoadKw: Math.round(p._sim?.peakLoadKw || 0)
            }));

            const profileResult = this.buildHourlyProfile(hourlyWeather, hourlyFacilityStats);
            const cduFreeHours = profileResult.cduFreeHours;
            const cduPartialHours = profileResult.cduPartialHours;
            const cduMechHours = profileResult.cduMechHours;
            // V9-C3：全廠自然冷卻統計改用「液冷＋氣冷兩側同時 free」的 combined 定義（原本只取液冷側，會誤報 100%）
            const comb = profileResult.combinedFcStats || { freeHours: cduFreeHours, partialHours: cduPartialHours, mechHours: cduMechHours };

            // V9-C4：冷卻 pPUE（含 CDU 與全部泵）= (IT + 全部冷卻耗電) / IT；原 annualP_Pue（不含泵）保留供對照
            const coolingAllKwh = overallKwh.cduPump + overallKwh.crahFan + overallKwh.heatRejection + overallKwh.chiller;
            const overallCoolingPpue = overallKwh.it > 0 ? parseFloat(((overallKwh.it + coolingAllKwh) / overallKwh.it).toFixed(3)) : 1.0;
            let maxCoolingPpue = 1.0;
            for (let i = 0; i < 8760; i++) {
                const hs = hourlyFacilityStats[i];
                if (hs.itKw > 0) {
                    const v = (hs.itKw + hs.coolingNoPumpKw + hs.cduPumpKw) / hs.itKw;
                    if (v > maxCoolingPpue) maxCoolingPpue = v;
                }
            }

            // V9-C6：冰機逐時 COP 統計（COP_h = 機械冷卻負載 ÷ 冰機耗電），供審查判斷是否偏樂觀
            let copLoadKwh = 0, copPowerKwh = 0, copHours = 0, copHighHours = 0, copMax = 0, copMin = Infinity;
            for (let i = 0; i < 8760; i++) {
                const hs = hourlyFacilityStats[i];
                if (hs.chillerKw > 0.01 && hs.mechLoadKw > 0) {
                    const cop = hs.mechLoadKw / hs.chillerKw;
                    copLoadKwh += hs.mechLoadKw; copPowerKwh += hs.chillerKw; copHours++;
                    if (cop > 10) copHighHours++;
                    if (cop > copMax) copMax = cop;
                    if (cop < copMin) copMin = cop;
                }
            }
            const chillerCopStats = {
                runHours: copHours,
                seasonalCop: copPowerKwh > 0 ? parseFloat((copLoadKwh / copPowerKwh).toFixed(2)) : null,
                minCop: copHours ? parseFloat(copMin.toFixed(2)) : null,
                maxCop: copHours ? parseFloat(copMax.toFixed(2)) : null,
                hoursAbove10: copHighHours
            };

            // V9-C1/C2：合格判定（容量不足、熱平衡、選型不合格）
            const sizingFailures = [];
            const collectFail = (ownerName, sysLabel, sys) => {
                (sys?.sizing || []).forEach(s => {
                    if (s.passed === false && (s.requiredKw || 0) > 0) {
                        sizingFailures.push({
                            owner: ownerName, system: sysLabel, key: s.key, model: s.selectedModel || '',
                            qty: s.selectedQty, requiredKw: Math.round(s.requiredKw || 0), effectiveCapKw: Math.round(s.effectiveCapKw || 0)
                        });
                    }
                });
            };
            (state.halls || []).forEach(h => (h.dus || []).forEach(d => {
                collectFail(d.name, 'liquid', d.plantDesign?.cduSystem);
                collectFail(d.name, 'air', d.plantDesign?.fanwallSystem);
            }));
            (state.corePods || []).filter(p => p.enabled !== false).forEach(p => {
                collectFail(p.name, 'liquid', p.plantDesign?.cduSystem);
                collectFail(p.name, 'air', p.plantDesign?.fanwallSystem);
            });
            activePlants.forEach(p => collectFail(p.name, p.loop, p.system));
            const plantDeficitHours = activePlants.reduce((m, p) => Math.max(m, p._sim?.deficitHours || 0), 0);
            const complianceDeficitHours = Math.max(overallDeficitHours, plantDeficitHours);
            const thermalImbalanceMwh = Math.abs(thermalLedger?.imbalance_kwh || 0) / 1000;
            const plantAllocationBalanced = energyLedger?.plant_allocations_balanced !== false;
            const compliance = {
                deficitHours: complianceDeficitHours,
                maxDeficitKw: Math.round(overallMaxDeficitKw),
                thermalBalanced: !!thermalLedger?.is_balanced,
                thermalImbalanceMwh: Math.round(thermalImbalanceMwh),
                thermalOverRemoved: (thermalLedger?.imbalance_kwh || 0) < 0,   // V13.2：設備帶走的熱比產生的多（負載重複或多算）
                plantAllocationBalanced,
                chillerEnvelopeHours: overallChillerEnvelopeHours,
                energyBalanced: !!energyLedger?.is_balanced,
                sizingFailures,
                // fail：容量不足、熱平衡未閉合或共用機房分攤不符（PUE 不可信）；warn：選型檢核未過或冰機超出運轉範圍
                status: (complianceDeficitHours > 0 || !thermalLedger?.is_balanced || !plantAllocationBalanced) ? 'fail'
                    : ((sizingFailures.length > 0 || overallChillerEnvelopeHours > 0) ? 'warn' : 'pass')
            };

            return {
                cduFcStats: profileResult.cduFcStats,
                fwFcStats: profileResult.fwFcStats,
                combinedFcStats: profileResult.combinedFcStats,
                overall: {
                    annualPue: parseFloat(overallPue),
                    annualP_Pue: parseFloat(overallP_Pue),
                    peakPue: parseFloat(maxPue.toFixed(3)),
                    peakP_Pue: parseFloat(maxP_Pue.toFixed(3)),
                    peakMonth: peakMonth,
                    peakHour: peakHour,
                    annualWue: parseFloat(overallWue),
                    annualWaterM3: Math.round(totalAllWaterM3),
                    totalItKw: totalAllItKw,
                    annualTotalMwh: Math.round(overallTotalKwh / 1000),
                    annualItMwh: Math.round(overallKwh.it / 1000),
                    annualCoolingPpue: overallCoolingPpue,
                    peakCoolingPpue: parseFloat(maxCoolingPpue.toFixed(3)),
                    fcHours: comb.freeHours,
                    fcHoursPct: parseFloat(((comb.freeHours / 8760) * 100).toFixed(1)),
                    fcBasis: 'combined',
                    freeModeHours: comb.freeHours,
                    partialModeHours: comb.partialHours,
                    mechModeHours: comb.mechHours,
                    cduFreeModeHours: cduFreeHours,
                    fwFreeModeHours: profileResult.fwFcStats ? profileResult.fwFcStats.freeHours : 0,   // V12 E6：氣冷側自然冷卻時數（頂部列分開顯示）
                    cduPartialModeHours: cduPartialHours,
                    cduMechModeHours: cduMechHours,
                    compliance,
                    chillerCopStats,
                    capacityDeficitHours: overallDeficitHours,
                    maxCapacityDeficitKw: overallMaxDeficitKw,
                    chillerEnvelopeHours: overallChillerEnvelopeHours,
                    breakdownKwh: overallKwh,
                    energyLedger,
                    thermalLedger,
                    hydraulicLedger,
                    byPlant: byPlantResults
                },
                byPlant: byPlantResults,
                byDu: byDuResults,
                byCorePod: byCorePodResults,
                corePodGroup: {
                    annualPue: corePodGroupPue,
                    annualWue: corePodGroupWue,
                    totalItKw: totalCorePodItKw,
                    annualTotalMwh: Math.round(totalCorePodTotalKwh / 1000),
                    annualItMwh: Math.round(totalCorePodItKwh / 1000),
                    annualWaterM3: Math.round(totalCorePodWaterM3)
                },
                fcPotential: {
                    freeHours: cduFreeHours,
                    freeHoursPct: parseFloat(((cduFreeHours / 8760) * 100).toFixed(1)),
                    trimHours: cduPartialHours,
                    trimHoursPct: parseFloat(((cduPartialHours / 8760) * 100).toFixed(1)),
                    mechanicalHours: cduMechHours,
                    mechanicalHoursPct: parseFloat(((cduMechHours / 8760) * 100).toFixed(1))
                },
                monthlyPue: monthlyStats.map((m, idx) => ({
                    month: idx + 1,
                    pue: parseFloat((m.totalKwh / (m.itKwh || 1)).toFixed(3)),
                    p_pue: parseFloat(((m.itKwh + m.coolNoPumpKwh) / (m.itKwh || 1)).toFixed(3)),
                    coolingPpue: parseFloat(((m.itKwh + m.coolKwh) / (m.itKwh || 1)).toFixed(3)),
                    totalMwh: Math.round(m.totalKwh / 1000),
                    itMwh: Math.round(m.itKwh / 1000),
                    coolingMwh: Math.round(m.coolKwh / 1000),
                    cduPumpMwh: parseFloat((m.cduPumpKwh / 1000).toFixed(1)),
                    crahFanMwh: parseFloat((m.crahFanKwh / 1000).toFixed(1)),
                    heatRejectionMwh: parseFloat((m.heatRejKwh / 1000).toFixed(1)),
                    chillerMwh: parseFloat((m.chillerKwh / 1000).toFixed(1)),
                    lossMwh: parseFloat((m.lossKwh / 1000).toFixed(1)),
                    waterM3: Math.round(m.waterM3),
                    wue: parseFloat(((m.waterM3 * 1000) / (m.itKwh || 1)).toFixed(3))
                })),
                hourlyProfile: profileResult.hourlyProfile
            };
        }
    };

    root.AnnualRunner = AnnualRunner;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
