'use strict';
/**
 * schematic_single_loop.js - Single Loop Heat Rejection System Topology SVG
 * Used by: dry_cooler_pure, adiabatic_tower, cooling_tower_hx, water_chiller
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

    root.CoolingSchematics.register('single_loop', {
        render(ctx) {
            const t = ctx.t || {};
            const cduSys = ctx.cduSys || t.obj?.plantDesign?.cduSystem || {};
            const arch = ctx.arch || cduSys.architecture || 'dry_cooler_pure';
            const archDesc = (typeof root.CoolingArchRegistry !== 'undefined') ? root.CoolingArchRegistry.get(arch) : null;

            const designCond = (typeof AppStore !== 'undefined' && AppStore.designConditions) ? AppStore.designConditions() : { designDb: 35.0, designWb: 28.0 };
            const equip = (typeof AppStore !== 'undefined' && AppStore.resolveEquipment && archDesc) ? AppStore.resolveEquipment(archDesc, cduSys) : {};
            const cduModeHours = ctx.cduModeHours || null;
            const deficitHours = ctx.deficitHours || 0;
            const model = archDesc?.topology ? archDesc.topology(cduSys, null, { ...designCond, cduModeHours, deficitHours }, { equip, cduModeHours, deficitHours }) : null;
            const op = model?.op || null;

            const nIt = model?.nodes?.find(n => n.id === 'it') || {};
            const nHx = model?.nodes?.find(n => n.id === 'hx') || null;
            const nChiller = model?.nodes?.find(n => n.id === 'chiller') || null;
            const nPumpSec = model?.nodes?.find(n => n.id === 'pump_sec') || {};
            const nPumpOut = model?.nodes?.find(n => n.id === 'pump_outdoor') || null;
            const nRej = model?.nodes?.find(n => n.id === 'heat_rejection' || n.id === 'tower') || {};

            const getPipe = (from, to, fallback = '') => {
                const p = model?.pipes?.find(item => item.from === from && item.to === to);
                return p ? p.label : fallback;
            };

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

            const cduApproachC = cduSys.cduApproachC ?? 3.0;
            const fwsSupplyC = op?.temps?.fwsSup ?? cduSys.fwsSupplyC ?? 40.0;
            const fwsReturnC = op?.temps?.fwsRet ?? cduSys.fwsReturnC ?? 55.0;
            const cduFcThresh = (op?.thresholds?.full !== undefined && op?.thresholds?.full !== null) ? Number(op.thresholds.full).toFixed(1) : (fwsSupplyC - 5.0).toFixed(1);

            const liqLoadKw = (cduSys.designBasis?.liq_load_kw || t.summ?.liquidHeatKw || 0);
            const dtSec = Math.max(0.5, (cduSys.secReturnC || ((typeof A === 'function') ? A('design_tcs_return_c') : 55)) - (cduSys.secSupplyC || ((typeof A === 'function') ? A('design_tcs_supply_c') : 45)));
            const dtPrim = Math.max(0.5, fwsReturnC - fwsSupplyC);
            const flowSecLpm = Math.round((liqLoadKw * 14.33) / dtSec);
            const flowPrimLpm = Math.round((liqLoadKw * 14.33) / dtPrim);
            const cduUnitQty = (cduSys.sizing || []).find(s => s.key === 'cdu_unit')?.selectedQty || 3;
            const secSupplyC = cduSys.secSupplyC || ((typeof A === 'function') ? A('design_tcs_supply_c') : 45);
            const secReturnC = cduSys.secReturnC || ((typeof A === 'function') ? A('design_tcs_return_c') : 55);

            const rejThemeMap = {
                dry_cooler: {
                    fill: '#042f2e', stroke: '#14b8a6',
                    headerFill: '#064e3b', pheStroke: '#34d399',
                    pumpFill: '#0369a1', pumpStroke: '#38bdf8', loopColor: '#0d9488'
                },
                adiabatic: {
                    fill: '#082f49', stroke: '#38bdf8',
                    headerFill: '#0c4a6e', pheStroke: '#7dd3fc',
                    pumpFill: '#0369a1', pumpStroke: '#38bdf8', loopColor: '#0284c7'
                },
                tower: {
                    fill: '#164e63', stroke: '#06b6d4',
                    headerFill: '#164e63', pheStroke: '#67e8f9',
                    pumpFill: '#0891b2', pumpStroke: '#06b6d4', loopColor: '#0891b2'
                },
                chiller: {
                    fill: '#1e293b', stroke: '#94a3b8',
                    headerFill: '#312e81', pheStroke: '#a5b4fc',
                    pumpFill: '#3730a3', pumpStroke: '#818cf8', loopColor: '#4f46e5'
                }
            };
            const theme = rejThemeMap[nRej.kind] || rejThemeMap.dry_cooler;

            const boxTop = 70;
            const boxH = 175;
            const rowSupplyY = 110;
            const rowReturnY = 200;

            const nMid = nHx || nChiller;
            let facilitySchematicSvg = '';

            if (model?.enableWse === true && nHx && nChiller) {
                // Three-box WSE bypass configuration: CDU ⇄ WSE PHE ⇄ Water Chiller ⇄ Cooling Tower (+ CW branch to WSE)
                const isWseBypass = op?.fc_fraction === 0;
                const isChillerStandby = op?.chiller_fraction === 0;
                const pipeCduToWse = getPipe('cdu', 'hx', `${fwsReturnC}°C`);
                const pipeWseToCh = getPipe('hx', 'chiller', `${fwsSupplyC}°C`);
                const pipeChToCdu = getPipe('chiller', 'cdu', `${fwsSupplyC}°C`);
                const wseStroke = isWseBypass ? '#475569' : '#10b981';
                const wseHeaderFill = isWseBypass ? '#1e293b' : '#064e3b';
                const wseTitleFill = isWseBypass ? '#94a3b8' : '#d1fae5';
                const wseIconStroke = isWseBypass ? '#64748b' : '#34d399';
                const wseTitle = (nHx.title || _t('topo.wsePheTitle', null, '水側經濟器 (WSE 板式熱交換器)')) + (isWseBypass ? _t('schematic.bypassSuffix', null, ' — 旁通') : '');
                const wseLine1 = isWseBypass ? _t('schematic.bypassDisabled', null, '旁通停用 (Bypass)') : (nHx.lines?.[0] || '');
                const wseLine2 = isWseBypass ? _t('schematic.directToEvap', null, '100% 冰水回水直通蒸發器') : (nHx.lines?.[1] || '');
                const wseLine3 = nHx.lines?.[2] || '';
                const wseLine4 = nHx.lines?.[3] || '';
                const chStroke = isChillerStandby ? '#475569' : '#818cf8';
                const chHeaderFill = isChillerStandby ? '#1e293b' : '#312e81';
                const chTitle = (nChiller.title || _t('topo.waterChillerTitle', null, '水冷式冰水主機 (Chiller)')) + (isChillerStandby ? _t('schematic.standbySuffix', null, ' — 待機') : '');
                const pipeWseColor = isWseBypass ? '#475569' : '#f59e0b';
                const wseBadgeText = isWseBypass ? _t('schematic.bypassBadge', null, '旁通') : (pipeWseToCh || _t('schematic.precoolBadge', null, '預冷'));

                facilitySchematicSvg = `
                    <!-- 1. 廠務熱回水總管 (CDU -> WSE PHE) -->
                    <line x1="320" y1="${rowSupplyY}" x2="420" y2="${rowSupplyY}" stroke="#ea580c" stroke-width="4.5" stroke-linecap="round" />
                    <rect x="330" y="72" width="80" height="22" rx="5" fill="#881337" stroke="#f43f5e" stroke-width="1.5" />
                    <text x="370" y="87" fill="#ffe4e6" font-size="9.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(pipeCduToWse, 72, 9.5)}>${pipeCduToWse}</text>

                    <!-- 2. WSE 板式熱交換器 -->
                    <rect x="420" y="${boxTop}" width="175" height="${boxH}" rx="10" fill="#0f172a" stroke="${wseStroke}" stroke-width="2" />
                    <rect x="420" y="${boxTop}" width="175" height="30" rx="10" fill="${wseHeaderFill}" />
                    <text x="507" y="${boxTop + 20}" fill="${wseTitleFill}" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(wseTitle, 160, 10.5)}>${wseTitle}</text>
                    <rect x="430" y="${boxTop + 48}" width="20" height="100" rx="4" fill="#1e293b" stroke="${wseIconStroke}" stroke-width="1.2" />
                    <path d="M 435 ${boxTop + 58} L 444 ${boxTop + 73} L 435 ${boxTop + 88} M 441 ${boxTop + 58} L 449 ${boxTop + 73} L 441 ${boxTop + 88} M 435 ${boxTop + 88} L 444 ${boxTop + 103} L 435 ${boxTop + 118}" stroke="${wseIconStroke}" stroke-width="1.4" fill="none" stroke-linecap="round" />
                    <text x="458" y="${boxTop + 65}" fill="${wseIconStroke}" font-size="9.5" font-weight="bold" ${fitTextAttr(wseLine1, 130, 9.5)}>${wseLine1}</text>
                    <text x="458" y="${boxTop + 92}" fill="${isWseBypass ? '#cbd5e1' : '#a7f3d0'}" font-size="9" ${fitTextAttr(wseLine2, 130, 9)}>${wseLine2}</text>
                    <text x="458" y="${boxTop + 118}" fill="#cbd5e1" font-size="8.5" ${fitTextAttr(wseLine3, 130, 8.5)}>${wseLine3}</text>
                    <text x="458" y="${boxTop + 142}" fill="#94a3b8" font-size="8.5" ${fitTextAttr(wseLine4, 130, 8.5)}>${wseLine4}</text>

                    <!-- 串聯預冷管 (WSE -> Water Chiller) -->
                    <line x1="595" y1="${rowSupplyY}" x2="655" y2="${rowSupplyY}" stroke="${pipeWseColor}" stroke-width="4" stroke-dasharray="4,3" stroke-linecap="round" />
                    <rect x="600" y="76" width="50" height="20" rx="4" fill="#1e293b" stroke="${pipeWseColor}" stroke-width="1.2" />
                    <text x="625" y="90" fill="${isWseBypass ? '#cbd5e1' : '#fef3c7'}" font-size="8.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(wseBadgeText, 44, 8.5)}>${wseBadgeText}</text>

                    <!-- 3. 水冷式冰水主機 -->
                    <rect x="655" y="${boxTop}" width="175" height="${boxH}" rx="10" fill="#0f172a" stroke="${chStroke}" stroke-width="2" />
                    <rect x="655" y="${boxTop}" width="175" height="30" rx="10" fill="${chHeaderFill}" />
                    <text x="742" y="${boxTop + 20}" fill="#f1f5f9" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(chTitle, 160, 10.5)}>${chTitle}</text>
                    <rect x="665" y="${boxTop + 48}" width="20" height="100" rx="4" fill="#1e1b4b" stroke="${chStroke}" stroke-width="1.2" />
                    <circle cx="675" cy="${boxTop + 78}" r="7.5" fill="#312e81" stroke="#a5b4fc" stroke-width="1.4" />
                    <polygon points="672,${boxTop + 81} 679,${boxTop + 78} 672,${boxTop + 75}" fill="#ffffff" />
                    <text x="693" y="${boxTop + 65}" fill="#f8fafc" font-size="9.5" font-weight="bold" ${fitTextAttr(nChiller.lines?.[0] || '', 130, 9.5)}>${nChiller.lines?.[0] || ''}</text>
                    <text x="693" y="${boxTop + 92}" fill="#a5b4fc" font-size="9" ${fitTextAttr(nChiller.lines?.[1] || '', 130, 9)}>${nChiller.lines?.[1] || ''}</text>
                    <text x="693" y="${boxTop + 118}" fill="#cbd5e1" font-size="8.5" ${fitTextAttr(nChiller.lines?.[2] || '', 130, 8.5)}>${nChiller.lines?.[2] || ''}</text>
                    <text x="693" y="${boxTop + 142}" fill="#94a3b8" font-size="8.5" ${fitTextAttr(nChiller.lines?.[3] || '', 130, 8.5)}>${nChiller.lines?.[3] || ''}</text>

                    <!-- 4. CW 循環管路與水泵 -->
                    <line x1="830" y1="${rowSupplyY}" x2="905" y2="${rowSupplyY}" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                    <line x1="905" y1="${rowReturnY}" x2="830" y2="${rowReturnY}" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                    <circle cx="867" cy="${rowReturnY}" r="14" fill="${theme.pumpFill}" stroke="${theme.pumpStroke}" stroke-width="2" />
                    <polygon points="872,${rowReturnY - 5} 861,${rowReturnY} 872,${rowReturnY + 5}" fill="#ffffff" />
                    <text x="867" y="${rowReturnY + 28}" fill="${theme.pumpStroke}" font-size="9" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpOut?.title || 'CW Pump', 70, 9)}>${nPumpOut?.title || 'CW Pump'}</text>

                    <!-- 頂部 CW 供水分歧至 WSE 旁通管 -->
                    <path d="M 867 ${rowReturnY - 14} L 867 40 L 507 40 L 507 ${boxTop}" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="4,3" fill="none" stroke-linejoin="round" />
                    <rect x="615" y="28" width="145" height="20" rx="4" fill="#082f49" stroke="#38bdf8" stroke-width="1" />
                    <text x="687" y="42" fill="#7dd3fc" font-size="8.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.cwBranchWse', null, 'CW 供水分歧 ⇄ WSE'), 135, 8.5)}>${_t('schematic.cwBranchWse', null, 'CW 供水分歧 ⇄ WSE')}</text>

                    <!-- 5. 濕式冷卻水塔 -->
                    <rect x="905" y="${boxTop}" width="275" height="${boxH}" rx="10" fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="2" />
                    <rect x="905" y="${boxTop}" width="275" height="30" rx="10" fill="#0f172a" />
                    <text x="1042" y="${boxTop + 20}" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備'), 255, 12)}>${nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備')}</text>
                    <text x="920" y="${boxTop + 62}" fill="#f1f5f9" font-size="11" font-weight="bold" ${fitTextAttr(nRej.lines?.[0] || '', 245, 11)}>${nRej.lines?.[0] || ''}</text>
                    <text x="920" y="${boxTop + 88}" fill="#a7f3d0" font-size="10" ${fitTextAttr(nRej.lines?.[1] || '', 245, 10)}>${nRej.lines?.[1] || ''}</text>
                    <text x="920" y="${boxTop + 115}" fill="#cbd5e1" font-size="9.5" ${fitTextAttr(nRej.lines?.[2] || '', 245, 9.5)}>${nRej.lines?.[2] || ''}</text>
                    <text x="920" y="${boxTop + 140}" fill="#94a3b8" font-size="9" ${fitTextAttr(nRej.lines?.[3] || '', 245, 9)}>${nRej.lines?.[3] || ''}</text>

                    <!-- 6. 廠務冷供水總管 (Water Chiller -> Secondary Pump -> CDU) -->
                    <line x1="655" y1="${rowReturnY}" x2="445" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />
                    <circle cx="430" cy="${rowReturnY}" r="14" fill="#065f46" stroke="#34d399" stroke-width="2" />
                    <polygon points="436,${rowReturnY - 5} 424,${rowReturnY} 436,${rowReturnY + 5}" fill="#ffffff" />
                    <text x="430" y="${rowReturnY + 28}" fill="#34d399" font-size="9" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpSec.title || 'FWS / CHW Pump', 98, 9)}>${nPumpSec.title || 'FWS / CHW Pump'}</text>
                    <line x1="416" y1="${rowReturnY}" x2="320" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />
                    <rect x="465" y="${rowReturnY + 42}" width="150" height="22" rx="5" fill="#064e3b" stroke="#10b981" stroke-width="1.5" />
                    <text x="540" y="${rowReturnY + 57}" fill="#d1fae5" font-size="9.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.fwsSupply', { pipe: pipeChToCdu }, `冷供水: ${pipeChToCdu} (FWS Supply)`), 140, 9.5)}>${_t('schematic.fwsSupply', { pipe: pipeChToCdu }, `冷供水: ${pipeChToCdu} (FWS Supply)`)}</text>
                `;
            } else if (nMid) {
                // Two-box configuration: CDU ⇄ Intermediate Unit (PHE or Chiller) ⇄ Outdoor Rejection Unit
                const isChiller = !nHx && !!nChiller;
                const midTheme = isChiller
                    ? { fill: '#0f172a', stroke: '#818cf8', headerFill: '#312e81', textStroke: '#a5b4fc', iconStroke: '#818cf8' }
                    : { fill: '#0f172a', stroke: theme.pheStroke, headerFill: theme.headerFill, textStroke: '#a7f3d0', iconStroke: theme.pheStroke };

                const midTargetId = isChiller ? 'chiller' : 'hx';
                const pipeCduToMid = getPipe('cdu', midTargetId, `${fwsReturnC}°C`);
                const pipeMidToCdu = getPipe(midTargetId, 'cdu', `${fwsSupplyC}°C`);
                const pipeMidToRej = getPipe(midTargetId, 'heat_rejection', isChiller ? `${op?.temps?.condOut ?? 37}°C` : `${fwsReturnC}°C`);
                const pipeRejToMid = getPipe('heat_rejection', midTargetId, isChiller ? `${op?.temps?.condIn ?? 32}°C` : `${op?.temps?.dcOut ?? op?.temps?.towerOut ?? op?.temps?.ctOut ?? 35}°C`);

                const midIconSvg = isChiller ? `
                    <rect x="525" y="${boxTop + 48}" width="26" height="100" rx="4" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.2" />
                    <circle cx="538" cy="${boxTop + 78}" r="9" fill="#312e81" stroke="#a5b4fc" stroke-width="1.5" />
                    <polygon points="534,${boxTop + 82} 542,${boxTop + 78} 534,${boxTop + 74}" fill="#ffffff" />
                    <path d="M 538 ${boxTop + 95} L 538 ${boxTop + 135}" stroke="#818cf8" stroke-width="2" stroke-linecap="round" />
                ` : `
                    <rect x="525" y="${boxTop + 48}" width="26" height="100" rx="4" fill="#1e293b" stroke="${theme.pheStroke}" stroke-width="1.2" />
                    <path d="M 531 ${boxTop + 58} L 542 ${boxTop + 73} L 531 ${boxTop + 88} M 538 ${boxTop + 58} L 549 ${boxTop + 73} L 538 ${boxTop + 88} M 531 ${boxTop + 88} L 542 ${boxTop + 103} L 531 ${boxTop + 118} M 538 ${boxTop + 88} L 549 ${boxTop + 103} L 538 ${boxTop + 118} M 531 ${boxTop + 118} L 542 ${boxTop + 133} L 531 ${boxTop + 143}" stroke="${theme.pheStroke}" stroke-width="1.5" fill="none" stroke-linecap="round" />
                `;

                facilitySchematicSvg = `
                    <!-- 1. 廠務熱回水總管 (From CDU ⇄ Mid Box) -->
                    <line x1="320" y1="${rowSupplyY}" x2="510" y2="${rowSupplyY}" stroke="#ea580c" stroke-width="4.5" stroke-linecap="round" />
                    
                    <rect x="365" y="65" width="135" height="24" rx="5" fill="#881337" stroke="#f43f5e" stroke-width="1.5" />
                    <text x="432" y="81" fill="#ffe4e6" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.fwsReturn', { pipe: pipeCduToMid }, `熱回水: ${pipeCduToMid} (FWS Return)`), 126, 10.5)}>${_t('schematic.fwsReturn', { pipe: pipeCduToMid }, `熱回水: ${pipeCduToMid} (FWS Return)`)}</text>

                    <!-- 2. 中間換熱/製冷設備模組 (PHE 或 水冷冰機) -->
                    <rect x="510" y="${boxTop}" width="200" height="${boxH}" rx="10" fill="${midTheme.fill}" stroke="${midTheme.stroke}" stroke-width="2" />
                    <rect x="510" y="${boxTop}" width="200" height="30" rx="10" fill="${midTheme.headerFill}" />
                    <text x="610" y="${boxTop + 20}" fill="#f1f5f9" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nMid.title || _t('schematic.intermEquip', null, '換熱設備'), 180, 12)}>${nMid.title || _t('schematic.intermEquip', null, '換熱設備')}</text>
                    
                    ${midIconSvg}
                    
                    <text x="630" y="${boxTop + 65}" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle" ${fitTextAttr(nMid.lines?.[0] || '', 140, 12)}>${nMid.lines?.[0] || ''}</text>
                    <text x="630" y="${boxTop + 92}" fill="${midTheme.textStroke}" font-size="11" font-weight="bold" text-anchor="middle" ${fitTextAttr(nMid.lines?.[1] || '', 140, 11)}>${nMid.lines?.[1] || ''}</text>
                    <text x="630" y="${boxTop + 118}" fill="#cbd5e1" font-size="10" text-anchor="middle" ${fitTextAttr(nMid.lines?.[2] || '', 140, 10)}>${nMid.lines?.[2] || ''}</text>
                    <text x="630" y="${boxTop + 142}" fill="#94a3b8" font-size="9.5" text-anchor="middle" ${fitTextAttr(nMid.lines?.[3] || '', 140, 9.5)}>${nMid.lines?.[3] || ''}</text>

                    <!-- 3. 室外側循環管路與水泵 -->
                    <line x1="710" y1="${rowSupplyY}" x2="745" y2="${rowSupplyY}" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />
                    
                    <!-- 循環水泵 -->
                    <circle cx="760" cy="${rowSupplyY}" r="15" fill="${theme.pumpFill}" stroke="${theme.pumpStroke}" stroke-width="2" />
                    <polygon points="755,${rowSupplyY - 6} 767,${rowSupplyY} 755,${rowSupplyY + 6}" fill="#ffffff" />
                    <text x="760" y="${rowSupplyY + 28}" fill="${theme.pumpStroke}" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpOut?.title || 'Circulation Pump', 98, 10)}>${nPumpOut?.title || 'Circulation Pump'}</text>

                    <!-- 水泵出水至室外設備 -->
                    <line x1="775" y1="${rowSupplyY}" x2="820" y2="${rowSupplyY}" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />

                    <!-- 室外設備回水管至中間設備 -->
                    <line x1="820" y1="${rowReturnY}" x2="710" y2="${rowReturnY}" stroke="${theme.loopColor}" stroke-width="4" stroke-linecap="round" />

                    <!-- 4. 室外排熱設備模組 -->
                    <rect x="820" y="${boxTop}" width="315" height="${boxH}" rx="10" fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="2" />
                    <rect x="820" y="${boxTop}" width="315" height="30" rx="10" fill="#0f172a" />
                    <text x="977" y="${boxTop + 20}" fill="#f8fafc" font-size="13" font-weight="bold" text-anchor="middle" ${fitTextAttr(nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備'), 290, 13)}>${nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備')}</text>
                    
                    <text x="840" y="${boxTop + 62}" fill="#f1f5f9" font-size="12" font-weight="bold" ${fitTextAttr(nRej.lines?.[0] || '', 275, 12)}>${nRej.lines?.[0] || ''}</text>
                    <text x="840" y="${boxTop + 88}" fill="#a7f3d0" font-size="11" ${fitTextAttr(nRej.lines?.[1] || '', 275, 11)}>${nRej.lines?.[1] || ''}</text>
                    <text x="840" y="${boxTop + 115}" fill="#cbd5e1" font-size="10.5" ${fitTextAttr(nRej.lines?.[2] || '', 275, 10.5)}>${nRej.lines?.[2] || ''}</text>
                    <text x="840" y="${boxTop + 140}" fill="#94a3b8" font-size="9.5" ${fitTextAttr(nRej.lines?.[3] || '', 275, 9.5)}>${nRej.lines?.[3] || ''}</text>

                    <!-- 5. 廠務冷供水總管 (Mid Box ⇄ Secondary Pump ⇄ CDU) -->
                    <line x1="510" y1="${rowReturnY}" x2="445" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />

                    <!-- Secondary Pump (二次側設施主供水泵 / 一次側冰水泵) -->
                    <circle cx="430" cy="${rowReturnY}" r="15" fill="#065f46" stroke="#34d399" stroke-width="2" />
                    <polygon points="436,${rowReturnY - 6} 424,${rowReturnY} 436,${rowReturnY + 6}" fill="#ffffff" />
                    <text x="430" y="${rowReturnY + 28}" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpSec.title || 'Secondary Pump', 98, 10)}>${nPumpSec.title || 'Secondary Pump'}</text>

                    <line x1="415" y1="${rowReturnY}" x2="320" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />

                    <rect x="365" y="${rowReturnY + 38}" width="135" height="24" rx="5" fill="#064e3b" stroke="#10b981" stroke-width="1.5" />
                    <text x="432" y="${rowReturnY + 54}" fill="#d1fae5" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.fwsSupply', { pipe: pipeMidToCdu }, `冷供水: ${pipeMidToCdu} (FWS Supply)`), 126, 10.5)}>${_t('schematic.fwsSupply', { pipe: pipeMidToCdu }, `冷供水: ${pipeMidToCdu} (FWS Supply)`)}</text>
                `;
            } else {
                // Direct single loop configuration (no PHE, no intermediate box): CDU ⇄ Pump ⇄ Outdoor Unit
                const pipeCduToRej = getPipe('cdu', 'heat_rejection', `${fwsReturnC}°C`);
                const pipeRejToCdu = getPipe('heat_rejection', 'cdu', `${fwsSupplyC}°C`);
                const rejBoxX = 750;
                const rejBoxW = 385;

                facilitySchematicSvg = `
                    <!-- 1. 廠務熱回水總管 (CDU 直通室外排熱設備) -->
                    <line x1="320" y1="${rowSupplyY}" x2="${rejBoxX}" y2="${rowSupplyY}" stroke="#ea580c" stroke-width="4.5" stroke-linecap="round" />
                    
                    <rect x="480" y="65" width="165" height="24" rx="5" fill="#881337" stroke="#f43f5e" stroke-width="1.5" />
                    <text x="562" y="81" fill="#ffe4e6" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.fwsReturn', { pipe: pipeCduToRej }, `熱回水: ${pipeCduToRej} (FWS Return)`), 155, 10.5)}>${_t('schematic.fwsReturn', { pipe: pipeCduToRej }, `熱回水: ${pipeCduToRej} (FWS Return)`)}</text>

                    <!-- 2. 室外排熱設備模組 (直冷式密閉水塔 / 乾冷器) -->
                    <rect x="${rejBoxX}" y="${boxTop}" width="${rejBoxW}" height="${boxH}" rx="10" fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="2" />
                    <rect x="${rejBoxX}" y="${boxTop}" width="${rejBoxW}" height="30" rx="10" fill="#0f172a" />
                    <text x="${rejBoxX + rejBoxW / 2}" y="${boxTop + 20}" fill="#f8fafc" font-size="13" font-weight="bold" text-anchor="middle" ${fitTextAttr(nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備'), 355, 13)}>${nRej.title || _t('schematic.outdoorRejEquip', null, '室外排熱設備')}</text>
                    
                    <text x="${rejBoxX + 20}" y="${boxTop + 62}" fill="#f1f5f9" font-size="12" font-weight="bold" ${fitTextAttr(nRej.lines?.[0] || '', 345, 12)}>${nRej.lines?.[0] || ''}</text>
                    <text x="${rejBoxX + 20}" y="${boxTop + 88}" fill="#a7f3d0" font-size="11" ${fitTextAttr(nRej.lines?.[1] || '', 345, 11)}>${nRej.lines?.[1] || ''}</text>
                    <text x="${rejBoxX + 20}" y="${boxTop + 115}" fill="#cbd5e1" font-size="10.5" ${fitTextAttr(nRej.lines?.[2] || '', 345, 10.5)}>${nRej.lines?.[2] || ''}</text>
                    <text x="${rejBoxX + 20}" y="${boxTop + 140}" fill="#94a3b8" font-size="9.5" ${fitTextAttr(nRej.lines?.[3] || '', 345, 9.5)}>${nRej.lines?.[3] || ''}</text>

                    <!-- 3. 廠務冷供水總管 (室外設備 ⇄ 循環水泵 ⇄ CDU) -->
                    <line x1="${rejBoxX}" y1="${rowReturnY}" x2="445" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />

                    <!-- Primary Circulation Pump (一次側主循環泵) -->
                    <circle cx="430" cy="${rowReturnY}" r="15" fill="#065f46" stroke="#34d399" stroke-width="2" />
                    <polygon points="436,${rowReturnY - 6} 424,${rowReturnY} 436,${rowReturnY + 6}" fill="#ffffff" />
                    <text x="430" y="${rowReturnY + 28}" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(nPumpSec.title || 'Circulation Pump', 98, 10)}>${nPumpSec.title || 'Circulation Pump'}</text>

                    <line x1="415" y1="${rowReturnY}" x2="320" y2="${rowReturnY}" stroke="#059669" stroke-width="4.5" stroke-linecap="round" />

                    <rect x="480" y="${rowReturnY + 38}" width="165" height="24" rx="5" fill="#064e3b" stroke="#10b981" stroke-width="1.5" />
                    <text x="562" y="${rowReturnY + 54}" fill="#d1fae5" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.fwsSupply', { pipe: pipeRejToCdu }, `冷供水: ${pipeRejToCdu} (FWS Supply)`), 155, 10.5)}>${_t('schematic.fwsSupply', { pipe: pipeRejToCdu }, `冷供水: ${pipeRejToCdu} (FWS Supply)`)}</text>
                `;
            }

            return `
                <div class="p-4 bg-slate-950 rounded-2xl text-white font-mono border border-slate-800 shadow-xl overflow-hidden">
                    <style>
                        .valve-glyph { fill: #1e293b; stroke: #94a3b8; stroke-width: 1.5; }
                    </style>

                    <!-- 頂部標題與 NVIDIA 參考規範標籤 -->
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between text-xs pb-3 border-b border-slate-800/80 gap-2">
                        <div class="flex items-center gap-2">
                            ${model?.referenceLabel ? `<span class="inline-flex items-center justify-center px-3 py-1 rounded-md bg-emerald-950 text-emerald-300 font-black text-xs border border-emerald-700">${model.referenceLabel}</span>` : ''}
                            <span class="font-bold text-slate-100 text-sm">${model?.title || _t('topo.facilityHeatRej', null, '設施排熱拓樸 (Facility Heat Rejection)')}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="px-3 py-1 rounded-md bg-purple-950/80 text-purple-300 text-xs font-bold border border-purple-800 flex items-center gap-1.5">
                                <span class="w-2 h-2 rounded-full bg-purple-400"></span>
                                ${_t('schematic.heatRejArch', null, '排熱架構')}: ${nRej.title || _t('schematic.outdoorRejEquip', null, '排熱設備')}
                            </span>
                        </div>
                    </div>

                    <!-- 運轉模式狀態橫幅 -->
                    ${(root.CoolingSchematicCommon?.renderBanners || root.CoolingSchematics?.renderBanners || (() => ''))(model?.banners)}

                    <!-- SVG 拓樸畫布 (viewBox 0 0 1260 330，標準工程正交佈局、零重疊、大字體) -->
                    <div class="w-full overflow-x-auto pt-1">
                        <svg viewBox="0 0 1260 330" class="w-full min-w-[640px] h-auto select-none font-sans">
                            <!-- 1. COMPUTE DATA HALL (AI GPU 機櫃與冷板) -->
                            <rect x="20" y="35" width="130" height="250" rx="10" fill="#0f172a" stroke="#475569" stroke-width="2" />
                            <rect x="20" y="35" width="130" height="28" rx="10" fill="#1e293b" />
                            <text x="85" y="54" fill="#f8fafc" font-size="11" font-weight="bold" text-anchor="middle" ${fitTextAttr(nIt.title || 'Compute Data Hall', 120, 11)}>${nIt.title || 'Compute Data Hall'}</text>
                            
                            <rect x="28" y="72" width="114" height="60" rx="8" fill="#1e293b" stroke="#334155" stroke-width="1.5" />
                            <text x="85" y="92" fill="#f1f5f9" font-size="9.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(nIt.lines?.[0] || _t('topo.coldPlateLiq', null, 'Cold Plate 晶片液冷'), 110, 9.5)}>${nIt.lines?.[0] || _t('topo.coldPlateLiq', null, 'Cold Plate 晶片液冷')}</text>
                            <text x="85" y="118" fill="#ec4899" font-size="14" font-weight="900" text-anchor="middle">${liqLoadKw.toFixed(0)} kW</text>

                            <text x="85" y="160" fill="#38bdf8" font-size="10.5" font-weight="bold" text-anchor="middle" ${fitTextAttr(nIt.lines?.[1] || _t('topo.chipWaterTemp', { sup: secSupplyC, ret: secReturnC }, `晶片水溫: ${secSupplyC} ⇄ ${secReturnC}°C`), 110, 10.5)}>${nIt.lines?.[1] || _t('topo.chipWaterTemp', { sup: secSupplyC, ret: secReturnC }, `晶片水溫: ${secSupplyC} ⇄ ${secReturnC}°C`)}</text>
                            <text x="85" y="185" fill="#a5b4fc" font-size="10" text-anchor="middle" ${fitTextAttr(_t('schematic.secFlowLpm', { flow: flowSecLpm.toLocaleString() }, `二次側流量: ${flowSecLpm.toLocaleString()} LPM`), 110, 10)}>${_t('schematic.secFlowLpm', { flow: flowSecLpm.toLocaleString() }, `二次側流量: ${flowSecLpm.toLocaleString()} LPM`)}</text>
                            <text x="85" y="208" fill="#94a3b8" font-size="9" text-anchor="middle" ${fitTextAttr(_t('schematic.deltaTChip', { dt: dtSec }, `ΔT = ${dtSec}°C (晶片溫升)`), 110, 9)}>${_t('schematic.deltaTChip', { dt: dtSec }, `ΔT = ${dtSec}°C (晶片溫升)`)}</text>

                            <!-- 2. SECONDARY TCS PIPING (機櫃 ⇄ CDU 二次側水路) -->
                            <!-- Secondary Return -->
                            <line x1="150" y1="95" x2="190" y2="95" stroke="#f43f5e" stroke-width="4" stroke-linecap="round" />
                            <rect x="150" y="68" width="40" height="18" rx="3" fill="#881337" />
                            <text x="170" y="81" fill="#ffe4e6" font-size="8" font-weight="bold" text-anchor="middle">≤${secReturnC}°C</text>

                            <!-- Secondary Supply -->
                            <line x1="190" y1="245" x2="150" y2="245" stroke="#0284c7" stroke-width="4" stroke-linecap="round" />
                            <rect x="150" y="218" width="40" height="18" rx="3" fill="#0c4a6e" />
                            <text x="170" y="231" fill="#e0f2fe" font-size="8" font-weight="bold" text-anchor="middle">≤${secSupplyC}°C</text>

                            <!-- 3. CDU - LC (100% 液冷分配單元) -->
                            <rect x="190" y="35" width="130" height="250" rx="10" fill="#1e1b4b" stroke="#8b5cf6" stroke-width="2" />
                            <rect x="190" y="35" width="130" height="28" rx="10" fill="#3b0764" />
                            <text x="255" y="54" fill="#faf5ff" font-size="11.5" font-weight="bold" text-anchor="middle">CDU - LC (100%)</text>

                            <rect x="200" y="72" width="110" height="95" rx="8" fill="#0f172a" stroke="#6d28d9" stroke-width="1.5" />
                            <!-- CDU 板換內部板片 -->
                            <path d="M 230 82 L 238 157 M 244 82 L 252 157 M 258 82 L 266 157 M 272 82 L 280 157" stroke="#a78bfa" stroke-width="2" stroke-linecap="round" />
                            
                            <rect x="215" y="110" width="80" height="20" rx="4" fill="#2e1065" stroke="#c084fc" stroke-width="1" />
                            <text x="255" y="124" fill="#f5d0fe" font-size="9" font-weight="bold" text-anchor="middle">Approach ${cduApproachC}°C</text>

                            <text x="255" y="195" fill="#e9d5ff" font-size="11" font-weight="bold" text-anchor="middle">${_t('schematic.unitsN1', { qty: cduUnitQty }, `${cduUnitQty} 台 (N+1)`)}</text>
                            <text x="255" y="215" fill="#a78bfa" font-size="9.5" text-anchor="middle" ${fitTextAttr(_t('schematic.priSecIsolated', null, '一二次側 100% 隔離'), 110, 9.5)}>${_t('schematic.priSecIsolated', null, '一二次側 100% 隔離')}</text>
                            <text x="255" y="235" fill="#34d399" font-size="10" font-weight="bold" text-anchor="middle" ${fitTextAttr(_t('schematic.facilityFlowLpm', { flow: flowPrimLpm.toLocaleString() }, `設施流量: ${flowPrimLpm.toLocaleString()} LPM`), 110, 10)}>${_t('schematic.facilityFlowLpm', { flow: flowPrimLpm.toLocaleString() }, `設施流量: ${flowPrimLpm.toLocaleString()} LPM`)}</text>

                            <!-- 4. FACILITY HEAT REJECTION SCHEMATIC (一次側廠務拓樸) -->
                            ${facilitySchematicSvg}
                        </svg>
                    </div>

                    <!-- 底部即時物理驗算摘要條 -->
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-800 text-[11px]">
                        <div class="flex items-center gap-1.5 text-slate-300">
                            <span class="w-2 h-2 rounded-full bg-pink-500"></span>
                            <span>${_t('schematic.secFlow', null, '二次側水流')}: <strong class="text-pink-300">${flowSecLpm.toLocaleString()} LPM</strong> (ΔT=${dtSec}°C)</span>
                        </div>
                        <div class="flex items-center gap-1.5 text-slate-300">
                            <span class="w-2 h-2 rounded-full bg-teal-400"></span>
                            <span>${_t('schematic.priFlow', null, '一次側水流')}: <strong class="text-teal-300">${flowPrimLpm.toLocaleString()} LPM</strong> (ΔT=${dtPrim}°C)</span>
                        </div>
                        <div class="flex items-center gap-1.5 text-slate-300">
                            ${(() => {
                                const th = op?.thresholds;
                                const basis = th?.basis;
                                if (basis === 'db') {
                                    return `
                                        <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                                        <span>${_t('schematic.fcThreshold', null, '自然冷卻門檻')}: <strong class="text-emerald-300">DB ≤ ${th.full}°C</strong></span>
                                    `;
                                }
                                if (basis === 'wb') {
                                    return `
                                        <span class="w-2 h-2 rounded-full bg-cyan-400"></span>
                                        <span>${_t('schematic.fcThreshold', null, '自然冷卻門檻')}: <strong class="text-cyan-300">WB ≤ ${th.full}°C</strong></span>
                                    `;
                                }
                                if (basis === 'db_eff') {
                                    return `
                                        <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                                        <span>${_t('schematic.fcThreshold', null, '自然冷卻門檻')}: <strong class="text-emerald-300">${_t('schematic.adiabaticFcThresh', { sp: th.switchpoint, full: th.full }, `乾式 DB ≤ ${th.switchpoint}°C ／ 噴霧後有效乾球 ≤ ${th.full}°C`)}</strong></span>
                                    `;
                                }
                                if (basis === 'none') {
                                    return `
                                        <span class="w-2 h-2 rounded-full bg-amber-400"></span>
                                        <span>${_t('schematic.coolingMode', null, '冷卻模式')}: <strong class="text-amber-300">${_t('schematic.noFcAllMech', null, '無自然冷卻（全年機械製冷）')}</strong></span>
                                        <span class="text-amber-400 font-bold text-[10px] ml-1">${_t('schematic.suggestClosedOrWse', null, '⚠️ 建議改用閉式塔或加裝水側經濟器')}</span>
                                    `;
                                }
                                return `
                                    <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                                    <span>${_t('schematic.fcThreshold', null, '自然冷卻門檻')}: <strong class="text-emerald-300">≤${cduFcThresh}°C</strong></span>
                                `;
                            })()}
                        </div>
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
