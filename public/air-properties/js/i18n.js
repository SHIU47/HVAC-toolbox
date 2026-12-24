/* 介面文字 */
const I18N = {
    zh: {
        appTitle: '空氣性質分析', appSub: '濕空氣狀態點 · A → B 處理負荷 · 空氣線圖',
        secSys: '系統條件', altitude: '海拔高度', pressure: '大氣壓力', airflow: '處理風量',
        flowHint: '風量以狀態 A 的實際比容換算乾空氣質量流量',
        pA: '狀態 A', pB: '狀態 B', pAs: '進風', pBs: '出風', db: '乾球',
        kinds: { wb: '濕球', rh: 'RH', dp: '露點', w: '含濕量' },
        resTitle: '處理結果', copy: '複製報告', copied: '報告已複製',
        tDehum: '除濕量', tTotal: '總冷量', tSens: '顯熱', tLat: '潛熱', tShr: '顯熱比 SHR', tDh: '焓差 Δh',
        perDay: 'L/day', tpNote: '正值為冷卻 / 除濕，負值為加熱 / 加濕',
        chartTitle: '空氣線圖', chartSub: '游標移到圖上可讀取任一點性質',
        legend: { sat: '飽和線', rh: '等 RH', h: '等焓 kJ/kg', v: '等比容 m³/kg', proc: '處理線 A → B', proj: '乾球 / 濕球 / 露點 / 含濕量投影' },
        chart: { aria: '空氣線圖，標示狀態 A 與 B', db: '乾球', rh: 'RH', w: 'W', h: 'h', wb: 'WB', dp: 'DP', axT: '乾球溫度 DB (°C)', axW: '含濕量 W (g/kg 乾空氣)' },
        ptTitle: '狀態點性質', ptSub: 'ASHRAE Fundamentals 2017',
        thPt: '狀態點', thDb: '乾球', thWb: '濕球', thDp: '露點', thRh: 'RH', thW: '含濕量', thH: '焓', thV: '比容', thRho: '密度', thPw: '水蒸氣分壓', thMu: '飽和度',
        thDelta: '差值 A − B',
        err: { nan: '請輸入數值', rh: 'RH 需介於 0–100%', wb: '濕球不可高於乾球', dp: '露點不可高於乾球', low: '含濕量為負', sat: '超過飽和' },
        invalid: '輸入值有誤：{f}',
        notesTitle: '計算依據',
        notes: [
            '飽和水蒸氣壓採 Hyland–Wexler 式 (ASHRAE 2017 Ch.1 eq.5/6)；濕球由 eq.33/35 迭代反解，露點由飽和壓反解；大氣壓依海拔 <code>P = 101.325·(1 − 2.25577e-5·Z)^5.2559</code>。',
            '<code>W = 0.621945·pw/(P − pw)</code>、<code>h = 1.006·t + W·(2501 + 1.86·t)</code>、<code>v = 0.287042·(t+273.15)·(1+1.607858·W)/P</code>。',
            '乾空氣質量流量 <code>ṁ = Q / v_A</code>；總冷量 <code>ṁ·(h_A − h_B) − ṁ·(W_A − W_B)·4.186·t_B</code>（扣除冷凝水焓）；顯熱 <code>ṁ·(1.006 + 1.86·W_B)·(t_A − t_B)</code>；潛熱 = 總冷量 − 顯熱。',
            '空氣線圖依目前大氣壓即時繪製，非海平面時飽和線與 RH 線會隨之移動。'
        ]
    },
    en: {
        appTitle: 'Air Properties', appSub: 'Moist air states · A → B process load · psychrometric chart',
        secSys: 'System', altitude: 'Altitude', pressure: 'Pressure', airflow: 'Airflow',
        flowHint: 'Dry-air mass flow from the specific volume at state A',
        pA: 'State A', pB: 'State B', pAs: 'entering', pBs: 'leaving', db: 'DB',
        kinds: { wb: 'WB', rh: 'RH', dp: 'DP', w: 'W' },
        resTitle: 'Results', copy: 'Copy report', copied: 'Report copied',
        tDehum: 'Moisture removal', tTotal: 'Total capacity', tSens: 'Sensible', tLat: 'Latent', tShr: 'SHR', tDh: 'Enthalpy Δh',
        perDay: 'L/day', tpNote: 'Positive = cooling / dehumidification; negative = heating / humidification',
        chartTitle: 'Psychrometric chart', chartSub: 'Hover the chart to read any point',
        legend: { sat: 'Saturation', rh: 'Constant RH', h: 'Enthalpy kJ/kg', v: 'Specific volume m³/kg', proc: 'Process A → B', proj: 'DB / WB / DP / W projections' },
        chart: { aria: 'Psychrometric chart with states A and B', db: 'DB', rh: 'RH', w: 'W', h: 'h', wb: 'WB', dp: 'DP', axT: 'Dry-bulb temperature (°C)', axW: 'Humidity ratio W (g/kg dry air)' },
        ptTitle: 'State point properties', ptSub: 'ASHRAE Fundamentals 2017',
        thPt: 'Point', thDb: 'DB', thWb: 'WB', thDp: 'DP', thRh: 'RH', thW: 'W', thH: 'h', thV: 'v', thRho: 'ρ', thPw: 'pw', thMu: 'μ',
        thDelta: 'Δ A − B',
        err: { nan: 'Enter a number', rh: 'RH must be 0–100%', wb: 'WB cannot exceed DB', dp: 'DP cannot exceed DB', low: 'Negative humidity ratio', sat: 'Supersaturated' },
        invalid: 'Invalid input: {f}',
        notesTitle: 'Basis',
        notes: [
            'Saturation pressure from Hyland–Wexler (ASHRAE 2017 Ch.1 eq.5/6); WB solved from eq.33/35, DP by inverting saturation pressure; pressure from altitude <code>P = 101.325·(1 − 2.25577e-5·Z)^5.2559</code>.',
            '<code>W = 0.621945·pw/(P − pw)</code>, <code>h = 1.006·t + W·(2501 + 1.86·t)</code>, <code>v = 0.287042·(t+273.15)·(1+1.607858·W)/P</code>.',
            'Dry-air mass flow <code>ṁ = Q / v_A</code>; total <code>ṁ·(h_A − h_B) − ṁ·(W_A − W_B)·4.186·t_B</code> (condensate enthalpy removed); sensible <code>ṁ·(1.006 + 1.86·W_B)·(t_A − t_B)</code>; latent = total − sensible.',
            'The chart is drawn at the current pressure: saturation and RH curves shift with altitude.'
        ]
    }
};
