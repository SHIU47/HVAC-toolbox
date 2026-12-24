'use strict';
/**
 * schematic_air_plant.js - Air & Fanwall Heat Rejection System Topology SVG
 */
(function (root) {
    root.CoolingSchematics = root.CoolingSchematics || {
        _map: {},
        register(id, renderer) {
            this._map[id] = renderer;
        },
        get(id) {
            return this._map[id] || null;
        },
        render(id, ctx) {
            const s = this._map[id];
            if (!s) return '';
            return typeof s.render === 'function' ? s.render(ctx) : s(ctx);
        }
    };

    const _t = (k, p, fb) => (root.I18N ? root.I18N.t(k, p) : (fb || k));

    root.CoolingSchematics.register('air_plant', {
        render(ctx) {
            const t = ctx.t || {};
            const fwSys = ctx.fwSys || t.obj?.plantDesign?.fanwallSystem || {};
            const fwArch = ctx.fwArch || fwSys.architecture || 'air_cooled_chiller';
            const fwArchDesc = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(fwArch) : null;

            const designCond = (typeof AppStore !== 'undefined' && AppStore.designConditions) ? AppStore.designConditions() : { designDb: 35.0, designWb: 28.0 };
            const fwModeHours = ctx.fwModeHours || null;
            const deficitHours = ctx.deficitHours || 0;
            const designCondWithHours = { ...designCond, fwModeHours, deficitHours };

            const equip = (typeof AppStore !== 'undefined' && AppStore.resolveEquipment && fwArchDesc) ? AppStore.resolveEquipment(fwArchDesc, fwSys) : {};
            const model = fwArchDesc?.topology ? fwArchDesc.topology(fwSys, null, designCondWithHours, { equip, fwModeHours, deficitHours }) : null;
            const op = model?.op || null;

            const nCrah = model?.nodes?.find(n => n.id === 'crah' || n.id === 'rdhx') || {};
            const nEco = model?.nodes?.find(n => n.id === 'fc_coil' || n.id === 'wse') || null;
            const nEvap = model?.nodes?.find(n => n.id === 'evaporator') || {};
            const nRej = model?.nodes?.find(n => n.id === 'heat_rejection') || {};
            const nPump = model?.nodes?.find(n => n.id === 'pump') || {};
            const nPumpCw = model?.nodes?.find(n => n.id === 'pump_cw') || null;

            const getPipe = (from, to, fallback = '') => model?.pipes?.find(p => p.from === from && p.to === to)?.label || fallback;

            const airLoadKw = (fwSys.designBasis?.air_load_kw || ((t.summ?.airHeatKw || 0) + (t.summ?.lossKw || 0)) || 0);
            const chwSupplyC = op?.temps?.chwSup ?? fwSys.chwSupplyC ?? 12.0;
            const chwReturnC = op?.temps?.chwRet ?? fwSys.chwReturnC ?? 18.0;
            const dtChw = Math.max(1.0, chwReturnC - chwSupplyC);
            const flowChwLpm = Math.round((airLoadKw * 60) / (4.184 * dtChw));

            const roomAir = t.obj?.roomAir || {};
            const coldAisleC = roomAir.coldAisleC ?? 24;
            const hotAisleC = roomAir.hotAisleC ?? 36;
            const deltaAirC = Math.max(1, hotAisleC - coldAisleC);

            const isRdhx = nCrah.kind === 'rdhx'
                || !!fwArchDesc?.flags?.isRdhx
                || (typeof root.CoolingArchHelpers !== 'undefined' && root.CoolingArchHelpers.isRdhxTerminal(fwArchDesc, fwSys));
            const fwUnitItem = (fwSys.sizing || []).find(s => s.key === (isRdhx ? 'rdhx_unit' : 'crah_unit'));
            const fwUnitQty = fwUnitItem ? fwUnitItem.selectedQty : 4;

            const plantThemeMap = {
                chiller: {
                    evapHeaderFill: '#312e81',
                    evapStroke: '#6366f1',
                    evapIconStroke: '#a5b4fc',
                    rejFill: '#1e1b4b',
                    rejStroke: '#6366f1',
                    rejHeaderFill: '#0f172a',
                    loopColor: '#6366f1'
                },
                tower: {
                    evapHeaderFill: '#1e3a8a',
                    evapStroke: '#3b82f6',
                    evapIconStroke: '#93c5fd',
                    rejFill: '#082f49',
                    rejStroke: '#0284c7',
                    rejHeaderFill: '#0f172a',
                    loopColor: '#0284c7'
                },
                district: {
                    evapHeaderFill: '#134e4a',
                    evapStroke: '#0d9488',
                    evapIconStroke: '#5eead4',
                    rejFill: '#042f2e',
                    rejStroke: '#0d9488',
                    rejHeaderFill: '#0f172a',
                    loopColor: '#0d9488'
                },
                dry_cooler: {
                    evapHeaderFill: '#3b0764',
                    evapStroke: '#8b5cf6',
                    evapIconStroke: '#d8b4fe',
                    rejFill: '#2e1065',
                    rejStroke: '#8b5cf6',
                    rejHeaderFill: '#0f172a',
                    loopColor: '#8b5cf6'
                }
            };
            const theme = plantThemeMap[nRej.kind] || plantThemeMap.chiller;

            const crahId = nCrah.id || 'crah';
            const pipeCrahToEvap = getPipe(crahId, 'evaporator', `${chwReturnC}°C`);
            const pipeEvapToCrah = getPipe('evaporator', crahId, `${chwSupplyC}°C`);
            const pipeCrahToEco = nEco ? getPipe(crahId, nEco.id, `${chwReturnC}°C`) : '';
            const pipeEcoToEvap = nEco ? getPipe(nEco.id, 'evaporator', (op?.temps?.chwPre !== undefined ? `${op.temps.chwPre}°C` : (op?.temps?.coilAvail !== undefined ? `${op.temps.coilAvail}°C` : '預冷'))) : '';

            const fitTextAttr = (str, maxPx, fontSize = 11) => {
                if (!str || typeof str !== 'string') return '';
                let est = 0;
                for (let i = 0; i < str.length; i++) {
                    est += str.charCodeAt(i) > 255 ? fontSize : fontSize * 0.58;
                }
                if (est > maxPx) {
                    return `textLength="${maxPx}" lengthAdjust="spacingAndGlyphs"`;
                }
                return '';
            };

            const hasEco = !!nEco;
            const isEcoBypass = hasEco && (op?.fc_fraction === 0 || (op?.tAvail !== undefined && op.tAvail >= chwReturnC));
            const ecoStroke = isEcoBypass ? '#475569' : '#10b981';
            const ecoHeaderFill = isEcoBypass ? '#1e293b' : '#064e3b';
            const ecoTitleFill = isEcoBypass ? '#94a3b8' : '#d1fae5';
            const ecoTitle = (nEco?.title || _t('topo.fcCoilTitle', null, 'Free-Cooling 盤管')) + (isEcoBypass ? _t('schematic.bypassSuffix', null, ' — 旁通') : '');
            const ecoIconStroke = isEcoBypass ? '#64748b' : '#34d399';
            const ecoBasis = op?.thresholds?.basis === 'wb' ? _t('schematic.wbBasis', null, '濕球') : _t('schematic.dbBasis', null, '外氣乾球');
            const ecoTAvail = (op?.tAvail !== undefined && op?.tAvail !== null) ? Number(op.tAvail).toFixed(1) : '—';
            const ecoLine1 = isEcoBypass ? _t('schematic.bypassDisabled', null, '旁通停用 (Bypass)') : (nEco?.lines?.[0] || '');
            const ecoLine2 = isEcoBypass ? _t('schematic.bypassHighTemp', { basis: ecoBasis, avail: ecoTAvail, ret: chwReturnC }, `旁通（${ecoBasis}過高，可用溫度 ${ecoTAvail}°C ≥ 回水 ${chwReturnC}°C）`) : (nEco?.lines?.[1] || '');
            const ecoLine3 = isEcoBypass ? _t('schematic.directToEvap', null, '100% 冰水回水直通蒸發器') : (nEco?.lines?.[2] || '');
            const ecoLine4 = isEcoBypass ? _t('schematic.zeroFcAllMech', null, '零自然預冷 ｜ 全機械壓縮製冷') : (nEco?.lines?.[3] || '');
            const ecoPipeColor = isEcoBypass ? '#475569' : '#f59e0b';
            const ecoPipeBadgeText = pipeEcoToEvap || (isEcoBypass ? _t('schematic.bypassBadge', null, '旁通') : _t('schematic.precoolBadge', null, '預冷'));

            // 冰水管路與冷源拓樸 (分含 Economizer 與單階兩類佈局)
            const chwPipingAndPlantSvg = hasEco ? `
                <!-- 3. 冰水管路 (CHW Piping & Secondary Pump - 雙階串聯預冷) -->
                <!-- CHW Return: CRAH -> Economizer -->
                <line x1="355" y1="105" x2="435" y2="105" stroke="#ea580c" stroke-width="4.5" stroke-linecap="round" />
                <rect x="360" y="68" width="70" height="22" rx="4" fill="#881337" stroke="#f43f5e" stroke-width="1.2" />
                <text x="395" y="83" fill="#ffe4e6" font-size="9" font-weight="bold" text-anchor="middle" ${fitTextAttr(pipeCrahToEco || `${chwReturnC}°C`, 64, 9)}>${pipeCrahToEco || `${chwReturnC}°C`}</text>

                <!-- CHW Supply: Evaporator -> Secondary Pump -> CRAH -->
                <line x1="665" y1="215" x2="355" y2="215" stroke="#0284c7" stroke-width="4.5" stroke-linecap="round" />
                <circle cx="395" cy="215" r="14" fill="#0369a1" stroke="#38bdf8" stroke-width="2" />
                <polygon points="401,209 389,215 401,221" fill="#ffffff" />
                <text x="395" y="240" fill="#38bdf8" font-size="8.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPump.title || 'CHW Pump', 85, 8.5)}>${nPump.title || 'CHW Pump'}</text>
                <rect x="465" y="226" width="140" height="22" rx="4" fill="#0c4a6e" stroke="#0284c7" stroke-width="1.2" />
                <text x="535" y="241" fill="#e0f2fe" font-size="9.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.chwSupply', { pipe: pipeEvapToCrah }, `供水: ${pipeEvapToCrah} (CHW Supply)`), 132, 9.5)}>${_t('schematic.chwSupply', { pipe: pipeEvapToCrah }, `供水: ${pipeEvapToCrah} (CHW Supply)`)}</text>

                <!-- 4. 排熱與冰機拓樸 (Plant Schematic - 2-Stage Series) -->
                <!-- Economizer (FC 盤管 / WSE 板換) -->
                <rect x="435" y="55" width="175" height="135" rx="10" fill="#0f172a" stroke="${ecoStroke}" stroke-width="2" />
                <rect x="435" y="55" width="175" height="26" rx="10" fill="${ecoHeaderFill}" />
                <text x="522" y="73" fill="${ecoTitleFill}" font-size="11" font-weight="bold" text-anchor="middle" ${fitTextAttr(ecoTitle, 165, 11)}>${ecoTitle}</text>
                
                <rect x="443" y="88" width="18" height="90" rx="3" fill="#1e293b" stroke="${ecoIconStroke}" stroke-width="1" />
                <path d="M 447 96 L 457 106 L 447 116 M 453 96 L 463 106 L 453 116 M 447 116 L 457 126 L 447 136 M 453 116 L 463 126 L 453 136 M 447 136 L 457 146 L 447 156" stroke="${ecoIconStroke}" stroke-width="1.3" fill="none" stroke-linecap="round" />
                <text x="470" y="102" fill="${ecoIconStroke}" font-size="9.5" font-weight="bold" ${fitTextAttr(ecoLine1, 135, 9.5)}>${ecoLine1}</text>
                <text x="470" y="122" fill="${isEcoBypass ? '#cbd5e1' : '#a7f3d0'}" font-size="9" ${fitTextAttr(ecoLine2, 135, 9)}>${ecoLine2}</text>
                <text x="470" y="142" fill="#cbd5e1" font-size="8.5" ${fitTextAttr(ecoLine3, 135, 8.5)}>${ecoLine3}</text>
                <text x="470" y="162" fill="#94a3b8" font-size="8.5" ${fitTextAttr(ecoLine4, 135, 8.5)}>${ecoLine4}</text>

                <!-- 串聯管路: Economizer -> Evaporator -->
                <line x1="610" y1="105" x2="665" y2="105" stroke="${ecoPipeColor}" stroke-width="4" stroke-dasharray="4,3" stroke-linecap="round" />
                <rect x="614" y="74" width="48" height="20" rx="4" fill="#1e293b" stroke="${ecoPipeColor}" stroke-width="1.2" />
                <text x="638" y="88" fill="${isEcoBypass ? '#cbd5e1' : '#fef3c7'}" font-size="8" font-weight="bold" text-anchor="middle" ${fitTextAttr(ecoPipeBadgeText, 44, 8)}>${ecoPipeBadgeText}</text>

                <!-- Evaporator / Chiller (冰水蒸發器) -->
                <rect x="665" y="55" width="175" height="195" rx="10" fill="#0f172a" stroke="${theme.evapStroke}" stroke-width="2" />
                <rect x="665" y="55" width="175" height="26" rx="10" fill="${theme.evapHeaderFill}" />
                <text x="752" y="73" fill="#e0e7ff" font-size="11.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(nEvap.title || _t('schematic.chwEvaporator', null, '冰水蒸發器 (CHW Evaporator)'), 165, 11.5)}>${nEvap.title || _t('schematic.chwEvaporator', null, '冰水蒸發器 (CHW Evaporator)')}</text>

                <rect x="673" y="88" width="18" height="100" rx="3" fill="#1e293b" stroke="${theme.evapStroke}" stroke-width="1" />
                <path d="M 677 96 L 687 108 L 677 120 M 683 96 L 693 108 L 683 120 M 677 120 L 687 132 L 677 144 M 683 120 L 693 132 L 683 144 M 677 144 L 687 156 L 677 168" stroke="${theme.evapIconStroke}" stroke-width="1.3" fill="none" stroke-linecap="round" />
                <text x="700" y="103" fill="#f8fafc" font-size="10.5" font-weight="bold" ${fitTextAttr(nEvap.lines?.[0] || _t('schematic.mechCooling', null, '機械壓縮製冷'), 135, 10.5)}>${nEvap.lines?.[0] || _t('schematic.mechCooling', null, '機械壓縮製冷')}</text>
                <text x="700" y="127" fill="${theme.evapIconStroke}" font-size="9.5" font-weight="bold" ${fitTextAttr(nEvap.lines?.[1] || _t('topo.evapSupplyReturn', { sup: chwSupplyC, ret: chwReturnC }, `供水 ${chwSupplyC}°C ⇄ 回水 ${chwReturnC}°C`), 135, 9.5)}>${nEvap.lines?.[1] || _t('topo.evapSupplyReturn', { sup: chwSupplyC, ret: chwReturnC }, `供水 ${chwSupplyC}°C ⇄ 回水 ${chwReturnC}°C`)}</text>
                <text x="700" y="152" fill="#cbd5e1" font-size="9" ${fitTextAttr(nEvap.lines?.[2] || '', 135, 9)}>${nEvap.lines?.[2] || ''}</text>
                <text x="700" y="175" fill="#94a3b8" font-size="8.5" ${fitTextAttr(nEvap.lines?.[3] || '', 135, 8.5)}>${nEvap.lines?.[3] || ''}</text>

                <!-- 室外排熱設備模組 -->
                <rect x="880" y="55" width="265" height="195" rx="10" fill="${theme.rejFill}" stroke="${theme.rejStroke}" stroke-width="2" />
                <rect x="880" y="55" width="265" height="26" rx="10" fill="${theme.rejHeaderFill}" />
                <text x="1012" y="73" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nRej.title || _t('schematic.outdoorHeatRej', null, '室外排熱機組'), 245, 12)}>${nRej.title || _t('schematic.outdoorHeatRej', null, '室外排熱機組')}</text>
                
                <text x="895" y="105" fill="#f1f5f9" font-size="10.5" font-weight="bold" ${fitTextAttr(nRej.lines?.[0] || '', 240, 10.5)}>${nRej.lines?.[0] || ''}</text>
                <text x="895" y="128" fill="${theme.evapIconStroke}" font-size="9.5" ${fitTextAttr(nRej.lines?.[1] || '', 240, 9.5)}>${nRej.lines?.[1] || ''}</text>
                <text x="895" y="152" fill="#cbd5e1" font-size="9" ${fitTextAttr(nRej.lines?.[2] || '', 240, 9)}>${nRej.lines?.[2] || ''}</text>
                <text x="895" y="175" fill="#94a3b8" font-size="8.5" ${fitTextAttr(nRej.lines?.[3] || '', 240, 8.5)}>${nRej.lines?.[3] || ''}</text>

                <!-- 室外排熱連結管路 -->
                ${nPumpCw ? `
                <line x1="840" y1="100" x2="880" y2="100" stroke="${theme.loopColor}" stroke-width="3.5" stroke-linecap="round" />
                <line x1="880" y1="160" x2="840" y2="160" stroke="${theme.loopColor}" stroke-width="3.5" stroke-linecap="round" />
                <circle cx="860" cy="160" r="12" fill="#0369a1" stroke="#38bdf8" stroke-width="1.8" />
                <polygon points="856,155 866,160 856,165" fill="#ffffff" />
                <text x="860" y="184" fill="#38bdf8" font-size="8" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpCw.title || 'CW Pump', 60, 8)}>${nPumpCw.title || 'CW Pump'}</text>

                <!-- 冷卻塔出水分支至 WSE -->
                <path d="M 855 160 L 855 38 L 522 38 L 522 55" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="4,3" fill="none" stroke-linejoin="round" />
                <rect x="640" y="27" width="115" height="18" rx="3" fill="#082f49" stroke="#38bdf8" stroke-width="1" />
                <text x="697" y="39" fill="#7dd3fc" font-size="8" font-weight="bold" text-anchor="middle">${_t('schematic.cwBranchWse', null, 'CW 供水分歧 ⇄ WSE')}</text>
                ` : `
                <line x1="840" y1="105" x2="880" y2="105" stroke="#ea580c" stroke-width="3.5" stroke-linecap="round" />
                <line x1="880" y1="185" x2="840" y2="185" stroke="#0284c7" stroke-width="3.5" stroke-linecap="round" />
                `}
            ` : `
                <!-- 3. 冰水管路 (CHW Piping & Secondary Pump) -->
                <!-- CHW Return -->
                <line x1="355" y1="110" x2="510" y2="110" stroke="#ea580c" stroke-width="4.5" stroke-linecap="round" />
                <rect x="365" y="65" width="135" height="24" rx="5" fill="#881337" stroke="#f43f5e" stroke-width="1.5" />
                <text x="432" y="81" fill="#ffe4e6" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.chwReturn', { pipe: pipeCrahToEvap }, `回水: ${pipeCrahToEvap} (CHW Return)`), 126, 10)}>${_t('schematic.chwReturn', { pipe: pipeCrahToEvap }, `回水: ${pipeCrahToEvap} (CHW Return)`)}</text>

                <!-- CHW Supply -->
                <line x1="510" y1="200" x2="445" y2="200" stroke="#0284c7" stroke-width="4.5" stroke-linecap="round" />
                
                <!-- CHW Secondary Pump -->
                <circle cx="430" cy="200" r="15" fill="#0369a1" stroke="#38bdf8" stroke-width="2" />
                <polygon points="436,194 424,200 436,206" fill="#ffffff" />
                <text x="430" y="228" fill="#38bdf8" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPump.title || 'CHW Pump', 98, 10)}>${nPump.title || 'CHW Pump'}</text>

                <line x1="415" y1="200" x2="355" y2="200" stroke="#0284c7" stroke-width="4.5" stroke-linecap="round" />
                <rect x="365" y="238" width="135" height="24" rx="5" fill="#0c4a6e" stroke="#0284c7" stroke-width="1.5" />
                <text x="432" y="254" fill="#e0f2fe" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.chwSupply', { pipe: pipeEvapToCrah }, `供水: ${pipeEvapToCrah} (CHW Supply)`), 126, 10)}>${_t('schematic.chwSupply', { pipe: pipeEvapToCrah }, `供水: ${pipeEvapToCrah} (CHW Supply)`)}</text>

                <!-- 4. 排熱與冰機拓樸 (Plant Schematic) -->
                <!-- 蒸發器換熱核心 (Evaporator / PHE) -->
                <rect x="510" y="70" width="200" height="175" rx="10" fill="#0f172a" stroke="${theme.evapStroke}" stroke-width="2" />
                <rect x="510" y="70" width="200" height="30" rx="10" fill="${theme.evapHeaderFill}" />
                <text x="610" y="90" fill="#e0e7ff" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nEvap.title || _t('schematic.chwEvaporator', null, '冰水蒸發器 (CHW Evaporator)'), 180, 12)}>${nEvap.title || _t('schematic.chwEvaporator', null, '冰水蒸發器 (CHW Evaporator)')}</text>
                
                <rect x="525" y="118" width="26" height="100" rx="4" fill="#1e293b" stroke="${theme.evapStroke}" stroke-width="1.2" />
                <path d="M 531 128 L 542 143 L 531 158 M 538 128 L 549 143 L 538 158 M 531 158 L 542 173 L 531 188 M 538 158 L 549 173 L 538 188" stroke="${theme.evapIconStroke}" stroke-width="1.5" fill="none" stroke-linecap="round" />
                <text x="630" y="135" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nEvap.lines?.[0] || _t('schematic.mechCooling', null, '機械壓縮製冷'), 140, 12)}>${nEvap.lines?.[0] || _t('schematic.mechCooling', null, '機械壓縮製冷')}</text>
                <text x="630" y="162" fill="${theme.evapIconStroke}" font-size="11" font-weight="bold" text-anchor="middle" ${fitTextAttr(nEvap.lines?.[1] || _t('topo.evapSupplyReturn', { sup: chwSupplyC, ret: chwReturnC }, `供水 ${chwSupplyC}°C ⇄ 回水 ${chwReturnC}°C`), 140, 11)}>${nEvap.lines?.[1] || _t('topo.evapSupplyReturn', { sup: chwSupplyC, ret: chwReturnC }, `供水 ${chwSupplyC}°C ⇄ 回水 ${chwReturnC}°C`)}</text>
                <text x="630" y="188" fill="#cbd5e1" font-size="10" text-anchor="middle" ${fitTextAttr(nEvap.lines?.[2] || _t('schematic.continuousCooling', null, '全時連續供冷・穩定控溫'), 140, 10)}>${nEvap.lines?.[2] || _t('schematic.continuousCooling', null, '全時連續供冷・穩定控溫')}</text>
                <text x="630" y="212" fill="#94a3b8" font-size="9.5" text-anchor="middle" ${fitTextAttr(nEvap.lines?.[3] || '', 140, 9.5)}>${nEvap.lines?.[3] || ''}</text>

                <!-- 室外排熱設備連結管路 -->
                ${nPumpCw ? `
                <line x1="710" y1="110" x2="745" y2="110" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                <circle cx="760" cy="110" r="15" fill="#0369a1" stroke="#38bdf8" stroke-width="2" />
                <polygon points="755,104 767,110 755,116" fill="#ffffff" />
                <text x="760" y="138" fill="#38bdf8" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpCw.title || 'CW Pump', 98, 10)}>${nPumpCw.title || 'CW Pump'}</text>
                <line x1="775" y1="110" x2="820" y2="110" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                ` : `
                <line x1="710" y1="110" x2="820" y2="110" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                `}
                <line x1="820" y1="200" x2="710" y2="200" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />

                <!-- 室外排熱設備模組 -->
                <rect x="820" y="70" width="315" height="175" rx="10" fill="${theme.rejFill}" stroke="${theme.rejStroke}" stroke-width="2" />
                <rect x="820" y="70" width="315" height="30" rx="10" fill="${theme.rejHeaderFill}" />
                <text x="977" y="90" fill="#f8fafc" font-size="13" font-weight="bold" text-anchor="middle" ${fitTextAttr(nRej.title || _t('schematic.outdoorHeatRej', null, '室外排熱機組'), 290, 13)}>${nRej.title || _t('schematic.outdoorHeatRej', null, '室外排熱機組')}</text>
                
                <text x="840" y="132" fill="#f1f5f9" font-size="12" font-weight="bold" ${fitTextAttr(nRej.lines?.[0] || '', 275, 12)}>${nRej.lines?.[0] || ''}</text>
                <text x="840" y="158" fill="${theme.evapIconStroke}" font-size="11" ${fitTextAttr(nRej.lines?.[1] || '', 275, 11)}>${nRej.lines?.[1] || ''}</text>
                <text x="840" y="185" fill="#cbd5e1" font-size="10.5" ${fitTextAttr(nRej.lines?.[2] || '', 275, 10.5)}>${nRej.lines?.[2] || ''}</text>
                <text x="840" y="210" fill="#94a3b8" font-size="9.5" ${fitTextAttr(nRej.lines?.[3] || '', 275, 9.5)}>${nRej.lines?.[3] || ''}</text>
            `;

            const rdhxOrFanwallTitle = isRdhx ? _t('schematic.rdhxRearDoorTitle', null, 'RDHX 背板換熱器') : _t('schematic.fanwallCrah', null, 'Fanwall / CRAH');
            const fanTypeDesc = isRdhx ? _t('schematic.passiveOrMicroFan', null, '背板無風扇/微風扇') : _t('schematic.ecFanMatrix', null, 'EC 變頻風機牆矩陣');

            return `
                <div class="p-4 bg-slate-950 rounded-2xl text-white font-mono border border-slate-800 shadow-xl overflow-hidden">
                    <!-- 頂部標題 -->
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between text-xs pb-3 border-b border-slate-800/80 gap-2">
                        <div class="flex items-center gap-2">
                            <span class="inline-flex items-center justify-center px-3 py-1 rounded-md bg-indigo-950 text-indigo-300 font-black text-xs border border-indigo-700">Air Cooling Schematic</span>
                            <span class="font-bold text-slate-100 text-sm">${model?.title || _t('schematic.airCoolingSchematic', null, '白區氣冷與輔助排熱拓樸 (Air & Fanwall Heat Rejection System)')}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="px-3 py-1 rounded-md bg-indigo-950/80 text-indigo-300 text-xs font-bold border border-indigo-800 flex items-center gap-1.5">
                                <span class="w-2 h-2 rounded-full bg-indigo-400"></span>
                                ${_t('schematic.heatRejArch', null, '排熱架構')}: ${nRej.title || _t('schematic.airSystem', null, '氣冷系統')}
                            </span>
                        </div>
                    </div>

                    <!-- 運轉狀態橫幅 -->
                    ${(root.CoolingSchematicCommon?.renderBanners || root.CoolingSchematics?.renderBanners || (() => ''))(model?.banners)}

                    <!-- SVG 畫布 (viewBox 0 0 1160 300) -->
                    <div class="w-full overflow-x-auto pt-1">
                        <svg viewBox="0 0 1160 300" class="w-full min-w-[640px] h-auto select-none font-sans">
                            <!-- 1. 白區 IT 機櫃廢熱源 (Air Heat Load) -->
                            <rect x="20" y="25" width="150" height="250" rx="10" fill="#0f172a" stroke="#475569" stroke-width="2" />
                            <rect x="20" y="25" width="150" height="30" rx="10" fill="#1e293b" />
                            <text x="95" y="46" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle">${_t('schematic.itAirHeat', null, 'IT 白區氣流廢熱')}</text>

                            <rect x="30" y="70" width="130" height="65" rx="8" fill="#1e293b" stroke="#334155" stroke-width="1.5" />
                            <rect x="37" y="78" width="116" height="18" rx="4" fill="#334155" />
                            <circle cx="49" cy="87" r="3" fill="#6366f1" />
                            <circle cx="59" cy="87" r="3" fill="#38bdf8" />
                            <text x="100" y="91" fill="#f1f5f9" font-size="9.5" font-weight="bold" text-anchor="middle">${_t('schematic.netStorageHeat', null, '網通 / 儲存 / 輔助廢熱')}</text>
                            <text x="95" y="123" fill="#818cf8" font-size="14" font-weight="900" text-anchor="middle">${airLoadKw.toFixed(0)} kW</text>

                            <text x="95" y="165" fill="#38bdf8" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.coldAisle', { temp: coldAisleC }, `進風冷通道: ${coldAisleC}°C (典型值)`), 140, 10.5)}>${_t('schematic.coldAisle', { temp: coldAisleC }, `進風冷通道: ${coldAisleC}°C (典型值)`)}</text>
                            <text x="95" y="190" fill="#f43f5e" font-size="10" text-anchor="middle" ${fitTextAttr(_t('schematic.hotAisle', { temp: hotAisleC }, `排風熱通道: ${hotAisleC}°C (典型值)`), 140, 10)}>${_t('schematic.hotAisle', { temp: hotAisleC }, `排風熱通道: ${hotAisleC}°C (典型值)`)}</text>
                            <text x="95" y="215" fill="#94a3b8" font-size="9" text-anchor="middle" ${fitTextAttr(_t('schematic.airDeltaT', { temp: deltaAirC }, `氣流溫升: ΔT ≈ ${deltaAirC}°C (典型值)`), 140, 9)}>${_t('schematic.airDeltaT', { temp: deltaAirC }, `氣流溫升: ΔT ≈ ${deltaAirC}°C (典型值)`)}</text>

                            <!-- 2. 白區空調機組 (Fanwall / CRAH / RDHX) -->
                            <!-- 熱回風管路 -->
                            <line x1="170" y1="90" x2="210" y2="90" stroke="#f43f5e" stroke-width="4.5" stroke-linecap="round" />
                            <!-- 冷送風管路 -->
                            <line x1="210" y1="210" x2="170" y2="210" stroke="#0284c7" stroke-width="4.5" stroke-linecap="round" />

                            <rect x="210" y="25" width="145" height="250" rx="10" fill="#1e1b4b" stroke="#6366f1" stroke-width="2" />
                            <rect x="210" y="25" width="145" height="30" rx="10" fill="#312e81" />
                            <text x="282" y="46" fill="#faf5ff" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(rdhxOrFanwallTitle, 135, 12)}>${rdhxOrFanwallTitle}</text>

                            <rect x="222" y="70" width="121" height="100" rx="8" fill="#0f172a" stroke="#4f46e5" stroke-width="1.5" />
                            <!-- 空調盤管與風扇圖標 -->
                            <path d="M 245 80 L 245 160 M 255 80 L 255 160 M 265 80 L 265 160" stroke="#818cf8" stroke-width="2" stroke-linecap="round" />
                            <circle cx="295" cy="100" r="14" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.2" />
                            <text x="295" y="104" fill="#a5b4fc" font-size="9" font-weight="bold" text-anchor="middle">FAN</text>
                            <circle cx="295" cy="135" r="14" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.2" />
                            <text x="295" y="139" fill="#a5b4fc" font-size="9" font-weight="bold" text-anchor="middle">FAN</text>

                            <text x="282" y="195" fill="#e0e7ff" font-size="11" font-weight="bold" text-anchor="middle">${_t('schematic.unitsN1', { qty: fwUnitQty }, `${fwUnitQty} 台 (N+1)`)}</text>
                            <text x="282" y="215" fill="#a5b4fc" font-size="9.5" text-anchor="middle" ${fitTextAttr(fanTypeDesc, 130, 9.5)}>${fanTypeDesc}</text>
                            <text x="282" y="235" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.chwFlowLpm', { flow: flowChwLpm.toLocaleString() }, `冰水流量: ${flowChwLpm.toLocaleString()} LPM`), 130, 10)}>${_t('schematic.chwFlowLpm', { flow: flowChwLpm.toLocaleString() }, `冰水流量: ${flowChwLpm.toLocaleString()} LPM`)}</text>

                            <!-- 3 & 4. 冰水管路與冷源拓樸模組 -->
                            ${chwPipingAndPlantSvg}
                        </svg>
                    </div>

                    ${(model?.warnings && model.warnings.length > 0) ? `
                        <div class="mt-2.5 p-2 rounded-lg bg-amber-950/40 border border-amber-800/60 flex items-center gap-2 text-xs text-amber-300">
                            <svg class="w-4 h-4 text-amber-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                            <span>${model.warnings.join(' ｜ ')}</span>
                        </div>
                    ` : ''}
                </div>
            `;
        }
    });
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
