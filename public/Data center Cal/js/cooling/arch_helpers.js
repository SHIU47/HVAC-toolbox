'use strict';
/**
 * arch_helpers.js - Shared Architecture & Stage Chain Utility Helpers (P2-6)
 * Provides standardized result builders, mode interpreters, and fallback COP lookups.
 */
(function (root) {
    /**
     * Standardized empty hour result structure for zero or sub-zero cooling loads.
     * @param {'free'|'partial'|'mechanical'} [mode='free']
     * @returns {Object}
     */
    function emptyHourResult(mode = 'free') {
        return {
            pumpKw: 0,
            fanKw: 0,
            compressorKw: 0,
            waterM3: 0,
            mode: mode,
            deficitKw: 0,
            heatRemovedKw: 0,
            mechLoadKw: 0,
            diag: {}
        };
    }

    /**
     * Tests if an economizer calculation result represents full free cooling.
     * @param {Object} eco
     * @returns {boolean}
     */
    function isFullFc(eco) {
        if (!eco) return false;
        const fullMode = (typeof root !== 'undefined' && root.FreeCoolingEngine?.MODE?.FULL_FC) || 'full_fc';
        return eco.mode === fullMode || eco.mode === 'FULL_FC' || (eco.fc_fraction !== undefined && eco.fc_fraction >= 1.0);
    }

    /**
     * Interprets standard 3-tier operating mode ('free' | 'partial' | 'mechanical') from economizer result.
     * @param {Object} eco
     * @returns {'free'|'partial'|'mechanical'}
     */
    function modeFromEco(eco) {
        if (!eco) return 'free';
        if (isFullFc(eco)) return 'free';
        return ((eco.chiller_fraction ?? 0) >= 1.0) ? 'mechanical' : 'partial';
    }

    /**
     * Standard 3-tier fallback chiller COP based on chilled water supply temperature.
     * Values read from ASSUMPTIONS:
     *   chiller_fallback_cop_chw_ge20 (5.8)
     *   chiller_fallback_cop_chw_ge12 (4.2)
     *   chiller_fallback_cop_chw_lt12 (3.0)
     * @param {number} chwSupplyC
     * @returns {number}
     */
    function chillerFallbackCop(chwSupplyC) {
        const A_fn = (typeof root.A === 'function') ? root.A : ((typeof A === 'function') ? A : null);
        const copGe20 = A_fn ? A_fn('chiller_fallback_cop_chw_ge20') : 5.8;
        const copGe12 = A_fn ? A_fn('chiller_fallback_cop_chw_ge12') : 4.2;
        const copLt12 = A_fn ? A_fn('chiller_fallback_cop_chw_lt12') : 3.0;
        return chwSupplyC >= 20 ? copGe20 : (chwSupplyC >= 12 ? copGe12 : copLt12);
    }

    const tr = (key, fallback) => {
        const i18n = root.I18N;
        if (i18n && typeof i18n.t === 'function') {
            const v = i18n.t(key);
            if (v && v !== key) return v;
        }
        return fallback;
    };

    /**
     * R8: 系統是否配置板式熱交換器（PHE）。sys.hasPhe 未設定時取架構參數預設值；
     * Trim 架構固定有一次 / 二次兩組換熱器。修正舊邏輯「hasPhe 未設定即視為有 PHE」。
     */
    function archHasPhe(archDesc, sys) {
        if (archDesc?.flags?.requiresPhe || archDesc?.flags?.isTrim) return true;
        if (archDesc?.flags?.supportsWse && sys?.enableWse === true) return true;
        if (sys && sys.hasPhe !== undefined && sys.hasPhe !== null) return !!sys.hasPhe;
        const p = (archDesc?.params || []).find(x => x.key === 'hasPhe');
        return p ? !!p.default : false;
    }

    /**
     * V13.2：氣冷冰機是否內建水側自然冷卻盤管。依型錄欄位 has_fc_coil 判斷，不再比對型號文字
     * （XCAC 的 Economizer 是壓縮機經濟器，不是盤管；STULZ「Free Cooling」曾因空格漏判）。
     * sys.hasFcCoil 明確設定時優先；舊專案檔內嵌的型錄沒有此欄位時，只認 XCAF 系列。
     */
    function hasIntegratedFcCoil(sys, equip) {
        if (sys?.hasFcCoil === true || sys?.hasFcCoil === false) return sys.hasFcCoil;
        const item = (sys?.sizing || []).find(s => s.key === 'air_cooled_chiller');
        const model = item?.selectedModel ?? equip?.air_cooled_chiller?.[0]?.model;
        if (!model) return false;
        const find = (list) => (list || []).find(c => c.model === model);
        // V13.3：相容抽取欄位 has_free_cooling_coil（舊專案內嵌型錄與未重跑匯入的資料）
        const own = find(item?.catalog), live = find(root.CatalogManager?.catalogs?.chiller_air);
        const flag = own?.has_fc_coil ?? own?.has_free_cooling_coil ?? live?.has_fc_coil ?? live?.has_free_cooling_coil;
        return (typeof flag === 'boolean') ? flag : /XCAF/i.test(model);
    }

    /**
     * V13.3 P4：內建自然冷卻盤管的性能。冷卻水流量與風量固定時效能 ε 為定值：
     *   ε = (回水 − 供水) ÷ (回水 − 100% 自然冷卻外氣溫)
     * 外氣低於回水溫就開始預冷。型錄有 fc_full_ambient_c（100% 自然冷卻外氣溫）時逐機型反推，否則用假設值。
     */
    function fcCoilPoint(sys, db, equip) {
        const A = root.A;
        const tSup = sys?.chwSupplyC ?? 12.0, tRet = sys?.chwReturnC ?? 18.0, dT = Math.max(0.1, tRet - tSup);
        const item = (sys?.sizing || []).find(s => s.key === 'air_cooled_chiller');
        const model = item?.selectedModel ?? equip?.air_cooled_chiller?.[0]?.model;
        const find = (list) => (list || []).find(c => c.model === model && typeof c.fc_full_ambient_c === 'number');
        const m = model ? (find(item?.catalog) ?? find(root.CatalogManager?.catalogs?.chiller_air)) : null;
        const eps = m ? (m.t_chwr_c - m.t_chws_c) / (m.t_chwr_c - m.fc_full_ambient_c) : A('air_chiller_fc_coil_eps');
        const tAvail = tRet - eps * Math.max(0, tRet - db);        // 盤管能達到的出水溫（回水以下）
        const frac = Math.max(0, Math.min(1, (tRet - tAvail) / dT));
        // 盤管在冷凝器上風側，混合模式時冷凝器吸到的是被盤管加熱過的空氣
        const condAirC = db + Math.min(frac * A('air_chiller_fc_coil_air_dt_k'), Math.max(0, tRet - db));
        return { eps, tAvail, condAirC, full: Number((tRet - dT / eps).toFixed(1)), mech: Number(tRet.toFixed(1)) };
    }

    /**
     * V13.3：冰機冷凝側冷卻水塔 approach。有水側自然冷卻時同一座水塔兼做兩用，使用者設定的 ctApproachC 兩邊都要生效；
     * 液冷冰水主機未啟用 WSE 時畫面沒有這個欄位（ctApproachC 可能是切換架構前的殘留），用假設值。
     */
    function condenserApproachC(sys, loop) {
        const def = (typeof root.A === 'function') ? root.A('tower_approach_c') : 5.0;
        const v = Number(sys?.ctApproachC);
        const useSys = (loop === 'air' || sys?.enableWse === true) && sys?.ctApproachC != null && Number.isFinite(v);
        return useSys ? v : def;
    }

    /**
     * V13.3：Trim 尖峰選型的外氣條件。絕熱塔有效進風溫度由濕球主導，濕球取全年最高（原本只用 0.4% 設計濕球，尖峰小時會缺容量）。
     * 乾球極值與濕球極值不一定同時發生，合併使用偏保守。
     */
    function trimPeakWeather(dc) {
        const db = dc?.peakDb?.value ?? dc?.maxDb ?? ((dc?.designDb ?? 34.0) + 3.0);
        const wb = Math.max(dc?.designWb ?? 28.0, Number.isFinite(dc?.maxWb) ? dc.maxWb : -Infinity);
        return { db, wb: Math.min(wb, db) };
    }

    /** V13.3：型號是否屬於乾冷器型錄（以乾球額定，不適用水塔的濕球降額） */
    function isDryCoolerModel(item) {
        return !!item?.model && (root.CatalogManager?.getCatalog('dry_cooler') || []).some(c => c.model === item.model);
    }

    /** V13.3：切換冷卻架構。清掉選型，並把 hasPhe 回到新架構預設（原本殘留 false，純乾冷器／絕熱塔會少算板熱溫差） */
    function switchArch(sys, archId, loop) {
        if (!sys) return;
        const reg = root.CoolingArchRegistry;
        const next = reg?.get(archId);
        const changed = (reg?.get(sys.architecture)?.id ?? sys.architecture) !== (next?.id ?? archId);
        sys.architecture = archId;
        sys.sizing = [];
        delete sys.sizingArch;
        if (changed && loop === 'liquid') {
            const def = (next?.params || []).find(p => p.key === 'hasPhe')?.default;
            sys.hasPhe = (def !== undefined) ? !!def : !!(next?.flags?.isTrim || next?.flags?.requiresPhe);
        }
    }

    /** V13.3：機型沒有自然冷卻盤管時，拓樸圖只留全年機械製冷（氣冷冰機與 RDHx 共用） */
    function topologyWithoutFcCoil(model, terminalId, h_mech, chwSup, chwRet) {
        const tt = (k, p, fb) => { const v = root.I18N ? root.I18N.t(k, p, fb) : fb; return v || fb; };
        model.banners = [{
            id: 'mode3',
            title: tt('topo.airChillerAllYearMech', null, '全年機械製冷'),
            label: tt('topo.airChillerNoFcCoil', null, `全年機械製冷（機型無自然冷卻盤管）${h_mech ? ` — 全年 ${h_mech}` : ''}`),
            sub: tt('topo.noFcCoilAllYearMech', { hours: h_mech || '8760 h' }, `機型無水側自然冷卻盤管 ｜ 全年 ${h_mech || '8760 h'} ｜ 氣冷壓縮製冷`),
            detail: tt('topo.noFcCoilAllYearMech', { hours: h_mech || '8760 h' }, `機型無水側自然冷卻盤管 ｜ 全年 ${h_mech || '8760 h'} ｜ 氣冷壓縮製冷`),
            tone: 'indigo'
        }];
        const fcLines = [tt('topo.airChillerFcIntegrate', null, '氣冷壓縮製冷 + FC 盤管整合'), tt('topo.integratedFcCoil', null, '整合式冷媒/水側自然冷卻盤管')];
        model.nodes = model.nodes.filter(n => n.id !== 'fc_coil');
        model.nodes.forEach(n => { n.lines = (n.lines || []).filter(l => !fcLines.includes(l)); });
        model.pipes = [
            { from: terminalId, to: 'evaporator', label: `${chwRet}°C`, tone: 'hot' },
            { from: 'evaporator', to: terminalId, label: `${chwSup}°C`, tone: 'cold' }
        ];
        return model;
    }

    /** V13: 判斷氣冷系統是否使用 RDHX 背板終端（相容舊 architecture:'rdhx' 與新 airTerminalType:'rdhx'） */
    function isRdhxTerminal(archDesc, sys) {
        return !!(archDesc?.flags?.isRdhx || sys?.airTerminalType === 'rdhx');
    }

    /** V13: RDHX 終端設備描述（搭配 airTerminalType === 'rdhx' 動態啟用） */
    function rdhxTerminalEquipment() {
        return {
            key: 'rdhx_unit',
            get label() { return tr('equip.rdhx_unit', 'RDHX 背板式熱交換器 (Rear Door HX)'); },
            category: 'RDHX',
            catalog: 'rdhx',
            role: 'terminal',
            resolver: 'crah',
            defaultModel: 'Vertiv Geist RDHX 60kW (標準)',
            defaultUnitCapKw: 60,
            requiredKw: (ctx) => ctx.reqKw,
            calcQty: (reqKw, cap) => {
                const minUnits = Math.max(1, Math.ceil(reqKw / (cap || 60)));
                return { qty: minUnits + 1, n1: minUnits + 1 };
            },
            when: (sys) => sys?.airTerminalType === 'rdhx'
        };
    }

    /** R8: 冰水系統是否採一次＋二次泵（預設）；false = 變流量一次泵 (VPF) */
    function usesPrimarySecondary(sys) {
        return !(sys && sys.chwPrimarySecondary === false);
    }

    /** R8: 冰水泵配置參數（勾選 = 一次＋二次泵，取消 = VPF）；idPrefix 需依迴路區分避免 DOM id 衝突 */
    function chwPumpingParam(idPrefix) {
        return {
            key: 'chwPrimarySecondary',
            panel: 'custom',
            type: 'boolean',
            get label() { return tr('arch.param.chwPrimarySecondary', '冰水泵採「一次泵（冰機定流量）＋二次泵（變頻輸配）」配置；取消勾選為變流量一次泵 (VPF)'); },
            idPrefix,
            default: true
        };
    }

    /**
     * R8: 泵設備的標準 sizing 定義。需求功率取自 sys.hydraulics.pumps（store.computeHydraulics 產生），
     * when(sys) 決定此泵是否存在（例如有 PHE 才有排熱側泵）。
     */
    function pumpEquipment(key, fallbackLabel, when) {
        return {
            key,
            get label() { return tr(`equip.${key}`, fallbackLabel); },
            category: 'Pump',
            catalog: 'pump',
            role: 'pump',
            defaultModel: 'Grundfos TPE 5.5kW Inverter Pump (標準)',
            defaultUnitCapKw: 5.5,
            requiredKw: (ctx) => ((ctx.helpers?.sys?.hydraulics?.pumps) || []).find(p => p.key === key)?.power_kw || 0,
            calcQty: () => ({ qty: 2, n1: 2 }),
            when
        };
    }

    const CoolingArchHelpers = {
        emptyHourResult,
        isFullFc,
        modeFromEco,
        chillerFallbackCop,
        archHasPhe,
        hasIntegratedFcCoil,
        fcCoilPoint,
        condenserApproachC,
        trimPeakWeather,
        isDryCoolerModel,
        switchArch,
        topologyWithoutFcCoil,
        isRdhxTerminal,
        rdhxTerminalEquipment,
        usesPrimarySecondary,
        chwPumpingParam,
        pumpEquipment
    };

    root.CoolingArchHelpers = CoolingArchHelpers;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = CoolingArchHelpers;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
