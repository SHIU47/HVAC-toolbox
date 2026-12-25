/* 數位孿生 — 操作體驗層：鏡頭接管、點選設備、即時操作、跟著水走
 * 主頁提供 window.TwinCore（引擎）、window.TwinPlant（計算）；本檔提供 window.TwinXP 給繪圖迴圈呼叫
 */
(function () {
    'use strict';
    const { THREE, engine, AppState, shots, evaluate, syncProgress } = window.TwinCore;
    const Plant = window.TwinPlant, D = Plant.D;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const $ = id => document.getElementById(id);
    const cam = engine.camera, ctl = engine.controls, canvas = engine.renderer.domElement;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n0 = v => Math.round(v).toLocaleString('en-US'), n1 = v => v.toFixed(1), n2 = v => v.toFixed(2);
    const clamp = THREE.MathUtils.clamp;

    // ------------------------------------------------------------------ 圖示
    const P = {
        play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>', pause: '<path d="M8 5v14M16 5v14"/>',
        replay: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5"/>', home: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
        ride: '<path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0C6 9.900 12 3.500 12 3.500z"/>', tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
        up: '<path d="M6 15l6-6 6 6"/>', warn: '<path d="M12 4l9 16H3zM12 10v4M12 17v.01"/>', ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', out: '<path d="M8 16L16 8M9.500 8H16v6.500"/>'
    };
    const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>`;

    // ------------------------------------------------------------------ 運轉狀態
    const DESIGN = { it: 1, wb: 28, chws: 7 };
    const S = { ...DESIGN, trip: { chwp1: false, chwp2: false, cwp1: false, cwp2: false }, ct: { ctA: true, ctB: true } };
    // 每組泵 1 用 1 備：speed 為實際轉速比，運轉泵跳脫後延遲數秒由備用泵投入
    const pump = { chwp1: 1, chwp2: 0, cwp1: 1, cwp2: 0 };
    const lead = { chw: 'chwp1', cw: 'cwp1' }, delay = { chw: 0, cw: 0 };
    let R = null, base = null;
    const alive = g => ['1', '2'].map(i => g + 'p' + i).filter(k => !S.trip[k]);
    const cells = () => (S.ct.ctA ? 1 : 0) + (S.ct.ctB ? 1 : 0);
    function recalc() {
        R = Plant.solve({ it: S.it, wb: S.wb, chws: S.chws, chwp: alive('chw').length ? 1 : 0, cwp: alive('cw').length ? 1 : 0, cells: cells() });
        if (!base) base = R;
        engine.run.heat = clamp((R.tcsR - 32) / 13 * 0.9 + (R.stop ? 0.25 : 0), 0, 1.1);
        engine.run.tcs = 1;
        engine.run.off.ctA = !S.ct.ctA; engine.run.off.ctB = !S.ct.ctB;
        drawScreens(); paintPanel(); paintCard();
    }

    // 3D 設備上的螢幕同步顯示目前數值
    function screenOf(group, skip) {
        let hit = null;
        group.traverse(o => { const im = o.material && o.material.map && o.material.map.image; if (!hit && im && im.width === 512 && im.height === 256) hit = o.material.map; });
        return hit;
    }
    const chScreen = engine.chillerRef && screenOf(engine.chillerRef), cduScreen = engine.cduRef && screenOf(engine.cduRef);
    function drawScreen(tex, title, rows, foot, bad) {
        if (!tex) return;
        const g = tex.image.getContext('2d');
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillStyle = '#04101f'; g.fillRect(0, 0, 512, 256);
        g.fillStyle = bad ? '#b91c1c' : '#0c4a6e'; g.fillRect(0, 0, 512, 44);
        g.fillStyle = '#fff'; g.font = 'bold 24px "Noto Sans TC", sans-serif'; g.fillText(title, 16, 31);
        rows.forEach(([k, v, c], i) => {
            g.fillStyle = '#94a3b8'; g.font = '24px "Noto Sans TC", sans-serif'; g.fillText(k, 18, 86 + i * 40);
            g.fillStyle = c; g.font = 'bold 30px monospace'; g.textAlign = 'right'; g.fillText(v, 494, 87 + i * 40); g.textAlign = 'left';
        });
        g.fillStyle = bad ? '#fca5a5' : '#4ade80'; g.font = 'bold 21px "Noto Sans TC", sans-serif'; g.fillText(foot, 18, 246);
        tex.needsUpdate = true;
    }
    function drawScreens() {
        drawScreen(chScreen, 'CH-01  1200 RT', R.stop
            ? [['冰水供水', '--', '#38bdf8'], ['負載', '0 %', '#e2e8f0'], ['COP', '--', '#e2e8f0']]
            : [['冰水 供/回', `${n1(R.chws)} / ${n1(R.chwr)}°C`, '#38bdf8'], ['冷卻水 進/出', `${n1(R.cws)} / ${n1(R.cwr)}°C`, '#4ade80'], ['COP / 負載', `${n2(R.cop)} / ${n0(R.plr * 100)}%`, '#e2e8f0']],
            R.stop ? '保護停機' : '壓縮機運轉中', !!R.stop);
        drawScreen(cduScreen, 'CDU-01', [['供水', `${n1(D.tcsS)}°C`, '#38bdf8'], ['回水', `${n1(R.tcsR)}°C`, '#fb923c'], ['流量', `${n0(R.tcsLpm)} L/min`, '#e2e8f0']],
            R.stop ? '一次側冷源中斷' : '運轉正常', !!R.stop);
    }

    // ------------------------------------------------------------------ 設備資料
    // at：標籤位置；box：點選範圍 [中心, 尺寸]；view：[鏡頭, 目標]；live：標籤即時值；rows：資訊卡
    const TOOL = { crm: ['cleanroom-master/index.html', '無塵室大師'], fab: ['無塵室氣流模擬.html', '無塵室模擬器'], dc: ['Data center Cal/index.html', '資料中心計算器'], pump: ['冰機換算水泵.html', '冰機水泵換算'],
        ct: ['冷卻水塔補水量計算.html', '冷卻塔補水量'], phe: ['板熱計算器.html', '板式熱交換器'], pipe: ['hydroflow-studio/index.html', '冰水管路計算'], tank: ['water-tank/index.html', '水箱水槽計算'], psy: ['空氣性質分析.html', '空氣性質分析'], pex: ['製程排氣計算.html', '製程排氣計算'] };
    const stopWord = () => ({ chw: '冰水斷流', cw: '冷卻水斷流', ct: '水塔全停' })[R.stop];
    const pumpInfo = (id, no, sys, x) => {
        const g = sys === 'chw' ? 'chw' : 'cw', chw = g === 'chw';
        return {
            id, zone: 'pump', name: `${chw ? '冰水泵' : '冷卻水泵'} ${no}`, at: V(x, 0.6, 5.2), box: [V(x, -1.2, 5.2), V(1.9, 2.2, 3.4)], view: [V(x + (chw ? 3.6 : -3.6), 1.7, 10.4), V(x, -1.1, 4.8)],
            live: () => S.trip[id] ? '跳脫' : pump[id] > 0.05 ? (pump[id] < 0.97 ? `加速中 ${n0(pump[id] * 100)}%` : '運轉') : '備用', bad: () => S.trip[id],
            text: chw ? '把回水推進冰機蒸發器。一用一備，運轉泵跳脫時備用泵自動投入。' : '把水塔降溫後的水推進冷凝器。一用一備，吸入側接兩座水塔共用集管。',
            rows: () => { const on = pump[id] > 0.05 && !S.trip[id]; return [['流量', on ? n0((chw ? R.chwLpm : R.cwLpm) * pump[id]) : '0', 'L/min'], ['設計揚程', chw ? D.chwH : D.cwH, 'm']]; },
            act: () => S.trip[id] ? ['復歸這台泵', () => setTrip(id, false)] : pump[id] > 0.05 ? ['讓這台泵跳脫', () => setTrip(id, true), 1] : null, tool: TOOL.pump
        };
    };
    const tower = (id, no, z) => ({
        id, zone: 'tower', name: `冷卻水塔 ${no}`, at: V(97.8, 3.6, z), box: [V(97.8, 0.4, z), V(5.2, 5, 5.2)], view: [V(105.5, 6.4, z + (id === 'ctA' ? -5.5 : 6.5)), V(97.8, 0.8, z)],
        live: () => S.ct[id] ? (R.stop ? '待機' : `風機 ${n0(R.fan * 100)}%`) : '停用', bad: () => !S.ct[id],
        text: '靠蒸發把冷凝熱排到大氣。風機轉速隨濕球溫度與熱量自動調整，水溫最低只能接近濕球溫度。',
        rows: () => S.ct[id] && !R.stop ? [['進 / 出水', `${n1(R.cwr)} / ${n1(R.cws)}`, '°C'], ['與濕球溫差', n1(R.cws - S.wb), 'K'], ['風機轉速', n0(R.fan * 100), '%']] : [['風機轉速', '0', '%']],
        act: () => S.ct[id] ? ['停用這座水塔', () => setTower(id, false), 1] : ['重新啟用', () => setTower(id, true)], tool: TOOL.ct
    });
    const EQ = [
        { id: 'litho', zone: 'fab', name: '微影曝光機', at: V(-3.8, 1.7, 3.2), box: [V(-3.8, -0.5, 3.2), V(5, 3.6, 3.6)], view: [V(-1.2, 3.0, 10.4), V(-3.8, -0.5, 3.2)], text: '把電路圖案曝到晶圓上。對溫度與振動最敏感，環境溫度通常要控制在 ±0.1°C 內。', rows: () => [['環境溫度', '22.0', '°C'], ['相對濕度', rh(), '%']], tool: TOOL.fab },
        { id: 'etch', zone: 'fab', name: '電漿蝕刻機', at: V(-3.8, 1.5, -3.2), box: [V(-3.8, -0.7, -3.2), V(4.6, 3.2, 4.4)], view: [V(-1.4, 3.6, -10.0), V(-3.8, -0.6, -3.2)], text: '在真空腔體內以電漿蝕刻薄膜，製程廢氣經下方管路抽到排氣系統。', rows: () => [['環境溫度', '22.0', '°C'], ['相對濕度', rh(), '%']], tool: TOOL.pex },
        { id: 'furnace', zone: 'fab', name: '立式爐管', at: V(3.8, 2.6, -3.2), box: [V(3.8, 0, -3.2), V(4.2, 4.4, 3.8)], view: [V(-1.2, 3.6, -8.4), V(3.8, 0, -3.2)], text: '高溫沉積與氧化製程。機台散到室內的熱由回風夾道的乾盤管帶走。', rows: () => [['環境溫度', '22.0', '°C'], ['相對濕度', rh(), '%']], tool: TOOL.crm },
        { id: 'stocker', zone: 'fab', name: '晶圓倉儲', at: V(3.8, 2.2, 3.2), box: [V(3.8, 0, 3.2), V(3.6, 4.2, 3.2)], view: [V(8.0, 3.2, 8.4), V(3.8, 0, 3.2)], text: '存放 300 mm 晶圓盒，由天花板的自走天車送到各機台。', rows: () => [['環境溫度', '22.0', '°C'], ['相對濕度', rh(), '%']], tool: TOOL.fab },
        { id: 'mau', zone: 'fab', name: '外氣空調箱 MAU', at: V(12.6, 1.9, -5.5), box: [V(12.6, -0.5, -5.3), V(3.1, 3.2, 5.4)], view: [V(20.5, 4.6, 2.2), V(12.4, 0, -5.2)], live: () => R.dew ? `露點 ${n1(R.dew)}°C` : '',
            text: '外氣先降溫除濕再送進無塵室。冰水溫度決定出風露點，也就決定室內濕度。', rows: () => [['外氣量', '40,000', 'CMH'], ['出風露點', R.dew ? n1(R.dew) : '--', '°C'], ['室內相對濕度', rh(), '%']], tool: TOOL.psy },
        { id: 'rackL', zone: 'dc', name: 'NVL72 機櫃 L 排', at: V(38.8, 2.7, 1.6), box: [V(38.8, 0, 0.6), V(2.5, 4.5, 9.7)], view: [V(30.6, 3.6, 8.6), V(39.4, 0, 0.6)], live: () => `負載 ${n0(S.it * 100)}%`, ...rackInfo() },
        { id: 'rackR', zone: 'dc', name: 'NVL72 機櫃 R 排', at: V(45.2, 2.7, 1.6), box: [V(45.2, 0, 0.6), V(2.5, 4.5, 9.7)], view: [V(53.0, 4.8, 8.2), V(44.6, 0.2, 0.6)], live: () => `負載 ${n0(S.it * 100)}%`, ...rackInfo() },
        { id: 'cdu', zone: 'cdu', name: 'CDU 液冷分配單元', at: V(42, 2.5, -7.6), box: [V(42, 0, -7.8), V(2.4, 4.6, 2.8)], view: [V(44.3, 2.5, -4.5), V(41.9, 0.2, -7.8), 60], live: () => `回水 ${n1(R.tcsR)}°C`, bad: () => !!R.stop,
            text: '用板式熱交換器把機櫃側的水和冰水隔開：機櫃側供 32°C，把晶片熱量交給冰水。', rows: () => [['額定使用率', n0(R.liquid / D.cduKw * 100), '%'], ['機櫃側 供/回', `${n1(D.tcsS)} / ${n1(R.tcsR)}`, '°C'], ['機櫃側流量', n0(R.tcsLpm), 'L/min']], tool: TOOL.phe },
        { id: 'chiller', zone: 'chiller', name: '離心式冰機 CH-01', at: V(84, 2.2, -3.0), box: [V(84, -0.4, -3.2), V(7.6, 3.8, 4)], view: [V(80.2, 3.0, 5.2), V(84, -0.5, -3.2)], live: () => R.stop ? '保護停機' : `COP ${n2(R.cop)}`, bad: () => !!R.stop,
            text: '全廠冷源。冰水供水溫度越高、冷卻水越冷，壓縮機要克服的溫差越小，COP 就越高。', rows: () => R.stop ? [['狀態', stopWord(), '']] : [['製冷量', n0(R.q / Plant.RT), 'RT'], ['負載率', n0(R.plr * 100), '%'], ['COP', n2(R.cop), ''], ['冰水 供/回', `${n1(R.chws)} / ${n1(R.chwr)}`, '°C'], ['冷卻水 進/出', `${n1(R.cws)} / ${n1(R.cwr)}`, '°C']], tool: TOOL.pump },
        pumpInfo('chwp1', 'CHWP-01', 'chw', 77.5), pumpInfo('chwp2', 'CHWP-02', 'chw', 80.8), pumpInfo('cwp1', 'CWP-01', 'cw', 87.2), pumpInfo('cwp2', 'CWP-02', 'cw', 90.5),
        { id: 'tank', zone: 'pump', name: '膨脹水箱', at: V(82.4, -0.3, 2.2), box: [V(82.4, -1.4, 2.2), V(0.9, 1.7, 0.9)], view: [V(85.0, 0.6, 6.2), V(82.2, -1.1, 2.2)], text: '吸收冰水熱脹冷縮的體積，並在泵吸入側維持正壓，避免水泵汽蝕。', rows: () => [['系統水量', D.loopM3, 'm³']], tool: TOOL.tank },
        tower('ctA', 'CT-01A', -4.77), tower('ctB', 'CT-01B', 1.43)
    ];
    function rackInfo() {
        return { text: '冷板貼著晶片直接帶走八成熱量，剩下兩成由機房冷風處理。', rows: () => [['運算負載', n0(S.it * 100), '%'], ['液冷帶走', n0(D.liquid * 100), '%'], ['冷板 進/出水', `${n1(D.tcsS)} / ${n1(R.tcsR)}`, '°C']], tool: TOOL.dc };
    }
    const rh = () => R.rh ? n0(R.rh) : '--';
    const byId = Object.fromEntries(EQ.map(e => [e.id, e]));
    EQ.forEach(e => { e.b3 = new THREE.Box3().setFromCenterAndSize(e.box[0], e.box[1]); });

    const tall = () => cam.aspect < 0.9;
    const ZONES = [
        ['all', '全廠', null], ['fab', '無塵室', [V(1.5, 4.0, 14.5), V(0, -0.2, -1)]], ['dc', '資料中心', [V(53.5, 11.5, 15.5), V(42, 0, -1)]], ['cdu', 'CDU', byId.cdu.view],
        ['chiller', '冰機', byId.chiller.view], ['pump', '水泵', [V(85.2, 5.6, 14.6), V(84, -1.2, 3)]], ['tower', '水塔', [V(108, 8.6, 9.5), V(97.8, 0.6, -1.6)]]
    ];

    // ------------------------------------------------------------------ 介面
    document.body.classList.add('xp-on');
    $('xp').innerHTML = `
    <header class="xp-top">
        <a class="xp-home" href="./index.html" aria-label="回首頁">${ic('home')}</a>
        <div class="xp-title"><b>HVAC 數位孿生</b><span>晶圓廠 × AI 資料中心 × 冰水主機房</span></div>
        <nav class="xp-zones" aria-label="前往區域">${ZONES.map(z => `<button data-zone="${z[0]}">${z[1]}</button>`).join('')}</nav>
    </header>
    <div class="xp-labels" id="xpLabels"></div>
    <div class="xp-toast" id="xpToast" role="status"></div>
    <section class="xp-card" id="xpCard" aria-live="polite"></section>
    <aside class="xp-panel" id="xpPanel" aria-label="操作面板">
        <button class="xp-panel-head" id="xpPanelHead" aria-expanded="true"><b>操作系統</b><span id="xpMini"></span>${ic('up')}</button>
        <div class="xp-panel-body">
            ${[['it', 'AI 運算負載', 20, 100, 5], ['wb', '室外濕球溫度', 10, 30, 0.5], ['chws', '冰水供水溫度', 6, 12, 0.5]].map(([k, t, a, b, st]) =>
            `<label class="xp-sl"><span>${t}</span><output id="o_${k}"></output><input type="range" id="i_${k}" min="${a}" max="${b}" step="${st}"></label>`).join('')}
            <div class="xp-kpi" id="xpKpi"></div>
            <div class="xp-msg" id="xpMsg" role="status"></div>
            <div class="xp-sub">製造狀況，看系統怎麼反應</div>
            <div class="xp-ev">
                <button data-ev="chw">冰水泵跳脫</button><button data-ev="cw">冷卻水泵跳脫</button><button data-ev="ct">停一座水塔</button><button data-ev="reset" class="ghost">恢復設計值</button>
            </div>
        </div>
    </aside>
    <div class="xp-hello" id="xpHello">
        <b>歡迎進廠</b><p>拖曳轉動視角，${matchMedia('(pointer: coarse)').matches ? '兩指' : '滾輪'}縮放，點任何設備看即時數據。</p>
        <div><button class="pri" data-hello="op">自己動手操作</button><button data-hello="tour">${ic('play')}看 30 秒導覽</button></div>
    </div>
    <footer class="xp-bar">
        <button class="xp-play" id="xpPlay"></button>
        <div class="xp-tl"><input type="range" id="xpTime" min="0" max="100" step="0.05" value="0" aria-label="導覽進度"><div class="xp-ticks">${shots.slice(1).map(s => `<i style="left:${s.start * 100}%"></i>`).join('')}</div></div>
        <button class="xp-ride" id="xpRide">${ic('ride')}<span>跟著冰水走</span></button>
        <div class="xp-loops" role="group" aria-label="管路顯示">${[['all', '全部管路'], ['chw', '冰水'], ['cw', '冷卻水'], ['tcs', '液冷']].map(l => `<button data-loop="${l[0]}" class="l-${l[0]}">${l[1]}</button>`).join('')}</div>
        <div class="xp-view"><button id="xpViewBtn" aria-label="顯示設定" aria-expanded="false">${ic('tune')}</button>
            <div class="xp-pop" id="xpPop" hidden>
                <label class="xp-sl"><span>導覽速度</span><output id="o_sp">1.0×</output><input type="range" id="i_sp" min="0.5" max="3" step="0.1" value="1"></label>
                <label class="xp-sl"><span>氣流粒子速度</span><output id="o_air">1.0×</output><input type="range" id="i_air" min="0.2" max="3" step="0.1" value="1"></label>
                <label class="xp-ck"><input type="checkbox" id="i_lab" checked>顯示設備標籤</label>
                <label class="xp-ck"><input type="checkbox" id="i_wire">線框模式</label>
            </div></div>
    </footer>`;

    // ------------------------------------------------------------------ 鏡頭
    let mode = 'tour', fly = null, blend = null, ride = null;
    const curLook = V(0, 0, 0).copy(evaluate(0).lookPos);
    ctl.enabled = true; ctl.enableZoom = false; ctl.minDistance = 1.5; ctl.maxDistance = 130; ctl.maxPolarAngle = Math.PI * 0.495;
    ctl.zoomSpeed = 0.8; ctl.rotateSpeed = 0.75;
    const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const fitFov = f => {   // 直式螢幕補足水平視野
        const k = clamp(1.15 / cam.aspect, 1, 1.75);
        return Math.min(78, 2 * Math.atan(Math.tan(f * Math.PI / 360) * k) * 180 / Math.PI);
    };
    function setMode(m) {
        mode = m;
        ctl.enableZoom = m === 'free';
        document.body.dataset.xpMode = m;
        if (m !== 'tour' && AppState.isAutoPlaying) AppState.isAutoPlaying = false;
        syncPlay(); paintCard();
    }
    function flyTo(pos, look, fov = 46) {
        hideHello();
        const from = cam.position.clone(), d = from.distanceTo(pos);
        fly = { t: 0, dur: calm ? 0.01 : clamp(0.7 + d * 0.022, 0.9, 2.4), from, to: pos.clone(), l0: curLook.clone(), l1: look.clone(), f0: cam.fov, f1: fitFov(fov), lift: d > 14 ? Math.min(12, d * 0.16) : 0 };
        ride = null; blend = null; setMode('fly');
    }
    function toFree() {
        hideHello(); ride = null; fly = null; blend = null;
        if (mode !== 'free') setMode('free');
    }
    function toTour() {
        if (mode === 'tour') return;
        blend = { t: 0, pos: cam.position.clone(), look: curLook.clone() };
        ride = fly = null; select(null); setMode('tour');
    }
    function goZone(id) {
        select(null);
        const z = ZONES.find(x => x[0] === id);
        if (!z[2]) {
            const e = evaluate(0), k = engine.width > 820 && !$('xpPanel').classList.contains('shut') ? 1.3 : 1;   // 面板打開時退遠一點
            flyTo(e.lookPos.clone().add(e.camPos.sub(e.lookPos).multiplyScalar(k)), e.lookPos, 46);
        }
        else flyTo(...z[2]);
        fly.zone = id;
    }

    // 跟著冰水走：冰機 → 管廊 → MAU → 回水 → 冰水泵 → 冰機
    const RIDE = [
        [() => engine.chwSupplyCurve, 17, () => `冰水 ${n1(R.stop ? S.chws : R.chws)}°C 離開冰機，沿管廊送往廠區`],
        [() => engine.chwReturnCurve, 17, () => R.chwr ? `吸收熱量後升到 ${n1(R.chwr)}°C，沿回水管返回機房` : '回水沿管廊返回機房'],
        [() => engine.chwPumpToChillerCurve, 7, () => '冰水泵加壓，把回水推進蒸發器重新降溫']
    ];
    function startRide() {
        hideHello(); select(null); fly = null; blend = null;
        ride = { i: 0, t: 0, pos: cam.position.clone(), look: curLook.clone(), k: 0 };
        setMode('ride');
    }
    function rideStep(dt) {
        const [get, dur] = RIDE[ride.i], c = get();
        ride.k = Math.min(1, ride.k + dt / 2.5);
        ride.t += dt / dur * (ride.k < 1 ? 0.25 : 1);
        if (ride.t >= 1) {
            ride.i++; ride.t = 0;
            if (ride.i >= RIDE.length) { ride = null; const v = byId.chiller.view; flyTo(v[0], v[1]); return; }
            paintCard(); return rideStep(0);
        }
        const p = c.getPointAt(ride.t), a = c.getPointAt(Math.min(1, ride.t + 0.05)), dir = a.clone().sub(c.getPointAt(Math.max(0, ride.t - 0.03)));
        dir.y = 0; if (dir.lengthSq() < 1e-4) dir.set(ride.i === 1 ? 1 : -1, 0, 0); dir.normalize();
        const want = p.clone().addScaledVector(dir, -4.2); want.y = Math.max(p.y + 3, 1.5);
        if (ride.i < 2 && p.x < 26) { want.x = Math.max(want.x, 18.5); want.y = 7.4; }   // 廠房旁改從外側俯看，不鑽進牆裡
        want.z += ride.i === 0 ? 1.8 : ride.i === 1 ? -1.8 : 2.2;
        const s = 1 - Math.exp(-(1.2 + 1.6 * ride.k) * dt);
        ride.pos.lerp(want, s); ride.look.lerp(a, 1 - Math.exp(-3 * dt));
        cam.position.copy(ride.pos); curLook.copy(ride.look); cam.lookAt(curLook);
        setFov(fitFov(56), dt);
    }
    function setFov(f, dt) { if (Math.abs(cam.fov - f) > 0.02) { cam.fov += (f - cam.fov) * (1 - Math.exp(-6 * dt)); cam.updateProjectionMatrix(); } }

    // 面板打開時把畫面中心移到沒被遮住的區域
    let ox = 0, oy = 0, oKey = '';
    function shiftView(dt) {
        const small = engine.width <= 820, open = !$('xpPanel').classList.contains('shut');
        const wx = !small && open ? 160 : 0, wy = small ? engine.height * (open ? 0.24 : 0.06) : 0, s = 1 - Math.exp(-5 * dt);
        ox += (wx - ox) * s; oy += (wy - oy) * s;
        const key = ox.toFixed(1) + oy.toFixed(1) + engine.width + engine.height;
        if (key !== oKey) { oKey = key; cam.setViewOffset(engine.width, engine.height, ox, oy, engine.width, engine.height); }
    }

    function updateCamera(dt) {
        if (mode === 'tour') return null;
        if (mode === 'ride') { rideStep(dt); return curLook; }
        if (mode === 'fly') {
            fly.t = Math.min(1, fly.t + dt / fly.dur);
            const e = ease(fly.t);
            cam.position.lerpVectors(fly.from, fly.to, e); cam.position.y += Math.sin(Math.PI * e) * fly.lift;
            curLook.lerpVectors(fly.l0, fly.l1, e); cam.lookAt(curLook);
            cam.fov = fly.f0 + (fly.f1 - fly.f0) * e; cam.updateProjectionMatrix();
            if (fly.t >= 1) { fly = null; ctl.target.copy(curLook); setMode('free'); }
            return curLook;
        }
        ctl.update();
        ctl.target.set(clamp(ctl.target.x, -20, 110), clamp(ctl.target.y, -2, 14), clamp(ctl.target.z, -22, 22));
        if (cam.position.y < -1.5) cam.position.y = -1.5;
        curLook.copy(ctl.target);
        return curLook;
    }
    function blendTour(p, l, dt) {
        if (blend) {
            blend.t = Math.min(1, blend.t + dt / (calm ? 0.01 : 1.1));
            const e = ease(blend.t);
            p.lerpVectors(blend.pos, p.clone(), e); l.lerpVectors(blend.look, l.clone(), e);
            if (blend.t >= 1) blend = null;
        }
        curLook.copy(l);
    }

    // ------------------------------------------------------------------ 拖曳接管、點選
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitV = V(0, 0, 0);
    const pick = ev => {
        const r = canvas.getBoundingClientRect();
        ndc.set((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2);
        ray.setFromCamera(ndc, cam);
        let best = null, bd = 1e9;
        for (const e of EQ) if (!e.b3.containsPoint(cam.position) && ray.ray.intersectBox(e.b3, hitV)) { const d = hitV.distanceTo(cam.position); if (d < bd) { bd = d; best = e; } }
        return best;
    };
    let down = null, hover = null, sel = null;
    // 先於 OrbitControls 取得事件，讓旋轉中心等於目前注視點
    canvas.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY, t: performance.now(), moved: false }; if (mode !== 'free') ctl.target.copy(curLook); }, true);
    window.addEventListener('pointermove', ev => {
        if (down) { if (!down.moved && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) { down.moved = true; toFree(); } return; }
        if (ev.target !== canvas) { if (hover) { hover = null; frameBox(); } return; }
        const h = ev.pointerType === 'touch' ? null : pick(ev);
        if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; frameBox(); }
    }, { passive: true });
    window.addEventListener('pointerup', ev => {
        const d = down; down = null;
        if (d && !d.moved && ev.target === canvas && performance.now() - d.t < 500) { const e = pick(ev); if (e) focus(e.id); }
    });
    window.addEventListener('pointercancel', () => { down = null; });
    window.addEventListener('wheel', () => { if (mode === 'tour') hideHello(); }, { passive: true });
    window.addEventListener('keydown', ev => { if (ev.key === 'Escape') { if (!$('xpPop').hidden) togglePop(false); else if (ride) toFree(), ctl.target.copy(curLook); else select(null); } });

    // 選取外框：四角標記
    const boxLine = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.95 }));
    boxLine.visible = false; engine.scene.add(boxLine);
    function frameBox() {
        const e = hover || sel;
        boxLine.visible = !!e && mode !== 'ride';
        if (!e) return;
        const { min, max } = e.b3, pts = [], c = [min, max], L = Math.min(max.x - min.x, max.y - min.y, max.z - min.z) * 0.22;
        for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) {
            const x = c[i].x, y = c[j].y, z = c[k].z;
            pts.push(x, y, z, x + (i ? -L : L), y, z, x, y, z, x, y + (j ? -L : L), z, x, y, z, x, y, z + (k ? -L : L));
        }
        boxLine.geometry.dispose();
        boxLine.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    }
    function select(id) { sel = id ? byId[id] : null; frameBox(); paintCard(); }
    function focus(id) {
        const e = byId[id];
        select(id);
        const [p, l, fov] = e.view, back = tall() ? 1.25 : 1;
        flyTo(l.clone().add(p.clone().sub(l).multiplyScalar(back)), l, fov);
    }

    // ------------------------------------------------------------------ 標籤
    const labBox = $('xpLabels');
    EQ.forEach(e => {
        const b = document.createElement('button');
        b.className = 'xp-lab'; b.innerHTML = `<i></i><span>${e.name}</span><em></em>`;
        b.addEventListener('click', () => focus(e.id));
        labBox.appendChild(b); e.el = b; e.em = b.querySelector('em');
    });
    const zoneLab = [['fab', '晶圓廠無塵室', V(0, 6.4, 0)], ['dc', 'AI 資料中心', V(42, 6.2, 0)], ['chiller', '冰水主機房', V(84, 3.4, 0)], ['tower', '冷卻水塔', V(97.8, 4.6, -1.6)]].map(([z, t, at]) => {
        const b = document.createElement('button');
        b.className = 'xp-lab zone'; b.innerHTML = `<i></i><span>${t}</span>`;
        b.addEventListener('click', () => goZone(z)); labBox.appendChild(b);
        return { at, el: b, far: true };
    });
    let showLab = true, labTick = 0;
    const pv = V(0, 0, 0);
    // 牆與天花板會擋住視線，被擋的標籤不顯示
    const blockers = [[V(41 - 10.8, 1.4, 0), V(0.35, 7.2, 21.6)], [V(53.8, 1.4, 0), V(0.35, 7.2, 21.6)]].map(b => new THREE.Box3().setFromCenterAndSize(b[0], b[1]));
    [-9.2, 9.2].forEach(x => blockers.push(new THREE.Box3().setFromCenterAndSize(V(x, 1.6, 0), V(0.35, 7.6, 20))));
    blockers.push(new THREE.Box3(V(-9.5, 5.0, -8), V(9.5, 5.6, 8)));
    const seg = new THREE.Ray();
    const blocked = at => {
        const d = at.distanceTo(cam.position);
        seg.origin.copy(cam.position); seg.direction.copy(at).sub(cam.position).normalize();
        return blockers.some(b => !b.containsPoint(cam.position) && seg.intersectBox(b, hitV) && hitV.distanceTo(cam.position) < d - 0.3);
    };
    function layoutLabels() {
        const W = engine.width, H = engine.height, used = [], far = cam.position.distanceTo(curLook) > 45 || cam.position.y > 26;
        const all = [...EQ.map(e => ({ e, el: e.el, at: e.at, far: false })), ...zoneLab];
        all.forEach(o => { o.d = o.at.distanceTo(cam.position); });
        all.sort((a, b) => (b.e === sel) - (a.e === sel) || a.d - b.d);
        const top = tall() ? 116 : 74, bot = H - (tall() ? 240 : 84);
        all.forEach(o => {
            let ok = showLab && mode !== 'ride' && !document.body.classList.contains('xp-playing') && o.far === far && (o.far || o.d < 27);
            if (ok) {
                pv.copy(o.at).project(cam);
                const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H;
                ok = pv.z < 1 && x > 40 && x < W - 40 && y > top && y < bot && (o.far || !blocked(o.at));
                if (ok) {
                    const w = o.w || (o.w = (o.el.offsetWidth || 130)), r = [x - w / 2 - 4, y - 34, x + w / 2 + 4, y + 2];
                    ok = !used.some(u => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1]);
                    if (ok) { used.push(r); o.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; }
                }
            }
            if (o.el._on !== ok) { o.el._on = ok; o.el.classList.toggle('on', ok); o.el.tabIndex = ok ? 0 : -1; }
        });
    }
    function paintLabels() {
        EQ.forEach(e => {
            const t = e.live ? e.live() : '', bad = !!(e.bad && e.bad());
            if (e.em.textContent !== t) e.em.textContent = t;
            e.el.classList.toggle('bad', bad); e.el.classList.toggle('sel', e === sel);
        });
    }

    // ------------------------------------------------------------------ 導覽文字
    const SHOT = [
        ['全廠總覽', () => `晶圓廠、AI 資料中心共用一座 ${D.chRt} RT 冰水主機房，熱量最後由冷卻水塔排到大氣。`],
        ['無塵室機台', () => `FFU 由上往下送風，把微粒壓到地板回風。室內維持 22°C、相對濕度 ${rh()}%。`],
        ['架空管廊', () => `冰水供水 ${n1(S.chws)}°C 沿管廊送到各廠區，回水約 ${R.chwr ? n1(R.chwr) : '--'}°C。`],
        ['AI 資料中心', () => `${D.racks} 座 NVL72 運算櫃，負載 ${n0(S.it * 100)}%，中央是封閉熱通道。`],
        ['液冷機櫃', () => `冷板直接帶走 ${n0(D.liquid * 100)}% 的熱量，出水升到 ${n1(R.tcsR)}°C。`],
        ['CDU 液冷分配', () => '板式熱交換器隔開機櫃側與冰水側，只交換熱量，不混水。'],
        ['往主機房', () => '吸收熱量的回水沿管廊回到主機房。'],
        ['冰機與水泵', () => R.stop ? `${stopWord()}，冰機保護停機。` : `冰機負載 ${n0(R.plr * 100)}%，COP ${n2(R.cop)}。水泵一用一備。`],
        ['冷卻水塔', () => R.stop ? '冰機停機，水塔待機。' : `兩座水塔把 ${n1(R.cwr)}°C 的水降回 ${n1(R.cws)}°C。`],
        ['完整循環', () => R.pue ? `資料中心 PUE ${n2(R.pue)}，冰機 COP ${n2(R.cop)}。` : '系統中斷中，可在操作面板恢復。']
    ];
    let shotId = 0;
    function paintCard() {
        const c = $('xpCard');
        if (!R || !c) return;
        let h = '';
        if (sel) {
            const a = sel.act && sel.act();
            h = `<div class="hd"><b>${sel.name}</b><button class="x" data-x aria-label="關閉">${ic('close')}</button></div><p>${sel.text}</p>
                <dl>${sel.rows().map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}<small>${r[2]}</small></dd></div>`).join('')}</dl>
                <div class="ft">${a ? `<button data-act class="${a[2] ? 'dan' : 'pri'}">${a[0]}</button>` : ''}<a href="./${encodeURI(sel.tool[0])}" target="_blank" rel="noopener">${sel.tool[1]}${ic('out')}</a></div>`;
        } else if (mode === 'ride' && ride) {
            h = `<div class="hd"><b>跟著冰水走</b><button class="x" data-x aria-label="離開">${ic('close')}</button></div><p>${RIDE[ride.i][2]()}</p>`;
        } else if (mode === 'tour' && !hello) {
            h = `<div class="hd"><b>${SHOT[shotId][0]}</b><span>${shotId + 1} / ${SHOT.length}</span></div><p>${SHOT[shotId][1]()}</p>`;
        }
        if (c._h !== h) { c._h = h; c.innerHTML = h; }
        c.classList.toggle('on', !!h); c.classList.toggle('eq', !!sel);
    }
    $('xpCard').addEventListener('click', ev => {
        if (ev.target.closest('[data-x]')) { if (mode === 'ride') { toFree(); ctl.target.copy(curLook); } select(null); }
        else if (ev.target.closest('[data-act]') && sel) sel.act()[1]();
    });

    // ------------------------------------------------------------------ 操作面板
    function setTrip(id, on) { S.trip[id] = on; recalc(); }
    function setTower(id, on) { S.ct[id] = on; recalc(); }
    function paintPanel() {
        $('o_it').textContent = `${n0(S.it * 100)}%`; $('o_wb').textContent = `${n1(S.wb)}°C`; $('o_chws').textContent = `${n1(S.chws)}°C`;
        [['it', S.it * 100], ['wb', S.wb], ['chws', S.chws]].forEach(([k, v]) => { const i = $('i_' + k); i.value = v; i.style.setProperty('--p', (v - i.min) / (i.max - i.min) * 100 + '%'); });
        const d = (R.plantKw / base.plantKw - 1) * 100, chg = !R.stop && Math.abs(d) >= 0.5;
        const box = (t, v, u, cls = '', sub = '') => `<div class="${cls}"><span>${t}</span><b>${v}<small>${u}</small></b>${sub}</div>`;
        const rhBad = R.rh && (R.rh > D.rhHi || R.rh < D.rhLo);
        $('xpKpi').innerHTML = box('全廠冷卻耗電（設計值 = 100）', R.stop ? '--' : n0(100 + d), R.stop ? '' : '%', 'big', R.stop ? '' : `<em class="${chg ? (d < 0 ? 'good' : 'more') : ''}">${chg ? `比設計值${d < 0 ? '省' : '多'} ${n0(Math.abs(d))}%` : '設計值'}</em>`)
            + box('冰機 COP', R.cop ? n2(R.cop) : '--', '') + box('冰機負載', n0(R.plr * 100), '%', R.short ? 'bad' : '') + box('PUE', R.pue ? n2(R.pue) : '--', '')
            + box('冷卻水 °C', R.cws ? `${n1(R.cws)} / ${n1(R.cwr)}` : '--', '') + box('無塵室濕度', rh(), R.rh ? '%' : '', rhBad ? 'bad' : '') + box('CDU 回水', n1(R.tcsR), '°C');
        $('xpMini').textContent = R.stop ? stopWord() : `COP ${n2(R.cop)} · PUE ${n2(R.pue)}`;
        paintMsg();
    }
    function message() {
        const swap = ['chw', 'cw'].find(g => alive(g).length && alive(g).every(k => pump[k] < 0.97));
        if (R.stop === 'chw') return ['bad', '兩台冰水泵都停了：蒸發器沒有水流，冰機低流量保護停機，CDU 失去冷源。'];
        if (R.stop) return ['bad', `${stopWord()}，冰機高壓保護停機。冰水以每分鐘約 ${n1(R.rise)}°C 升溫。`];
        if (swap) return ['bad', `${swap === 'chw' ? '冰水泵' : '冷卻水泵'}跳脫，流量剩 ${n0(engine.run[swap] * 100)}%，備用泵正在投入。`];
        if (R.short) return ['bad', `冰機滿載仍不夠，供水溫度守不住，升到 ${n1(R.chws)}°C。`];
        if (R.rh > D.rhHi) return ['warn', `供水溫度調高，冰機 COP 到 ${n2(R.cop)}，但 MAU 除濕不足，無塵室濕度 ${rh()}% 超出 ${D.rhLo}–${D.rhHi}%。`];
        const spare = ['chw', 'cw'].filter(g => alive(g).length === 1);
        if (spare.length) return ['warn', `備用泵已投入，流量恢復。${spare.map(g => g === 'chw' ? '冰水泵' : '冷卻水泵').join('、')}目前沒有備援。`];
        if (cells() === 1) return ['warn', `只剩一座水塔，風機拉到 ${n0(R.fan * 100)}%，冷卻水 ${n1(R.cws)}°C，沒有備援。`];
        if (S.chws < 7) return ['ok', '供水溫度調低，冰機壓縮溫差變大，耗電增加。'];
        if (S.wb < 24) return ['ok', `外氣濕球低，冷卻水可降到 ${n1(R.cws)}°C，COP 提高到 ${n2(R.cop)}。`];
        if (S.it < 0.7) return ['ok', `運算負載下降，CDU 回水降到 ${n1(R.tcsR)}°C，冰機進入部分負載。`];
        return ['ok', '系統運轉正常。拉動上方滑桿，看冰機與水塔怎麼反應。'];
    }
    function paintMsg() {
        const [k, t] = message(), m = $('xpMsg');
        if (m._t !== t) { m._t = t; m.className = 'xp-msg ' + k; m.innerHTML = ic(k === 'ok' ? 'ok' : 'warn') + `<span>${t}</span>`; }
        $('xpPanel').classList.toggle('alarm', k === 'bad');
        const q = $('xpToast'), show = k !== 'ok' && $('xpPanel').classList.contains('shut');   // 面板收起時改在畫面上方提示
        if (show) { q.className = 'xp-toast on ' + k; q.innerHTML = m.innerHTML; } else q.classList.remove('on');
    }
    [['it', v => { S.it = v / 100; }], ['wb', v => { S.wb = v; }], ['chws', v => { S.chws = v; }]].forEach(([k, f]) => $('i_' + k).addEventListener('input', ev => { hideHello(); f(+ev.target.value); recalc(); }));
    document.querySelector('.xp-ev').addEventListener('click', ev => {
        const k = ev.target.dataset.ev; if (!k) return;
        if (k === 'reset') {
            Object.assign(S, DESIGN); Object.keys(S.trip).forEach(i => { S.trip[i] = false; }); S.ct.ctA = S.ct.ctB = true;
            Object.assign(lead, { chw: 'chwp1', cw: 'cwp1' }); Object.assign(pump, { chwp1: 1, chwp2: 0, cwp1: 1, cwp2: 0 }); recalc(); return;
        }
        if (matchMedia('(max-width: 820px)').matches) setPanel(false);   // 手機先讓出畫面看設備
        if (k === 'ct') { const id = S.ct.ctB ? 'ctB' : 'ctA'; goZone('tower'); setTower(id, false); return; }
        const run = alive(k).sort((a, b) => pump[b] - pump[a])[0];
        goZone('pump'); if (run) setTrip(run, true);
    });
    const setPanel = o => { $('xpPanel').classList.toggle('shut', !o); $('xpPanelHead').setAttribute('aria-expanded', o); if (R) paintMsg(); };
    $('xpPanelHead').addEventListener('click', () => { hideHello(); setPanel($('xpPanel').classList.contains('shut')); });

    // 泵的停機與投入過程
    let wasBusy = false;
    function runPumps(dt) {
        let busy = false;
        ['chw', 'cw'].forEach(g => {
            const ok = alive(g);
            if (S.trip[lead[g]] && ok.length) {
                delay[g] += dt;
                if (delay[g] > 2.5) { lead[g] = ok[0]; delay[g] = 0; }
                busy = true;
            } else delay[g] = 0;
            ['1', '2'].forEach(i => {
                const k = g + 'p' + i, want = lead[g] === k && !S.trip[k] ? 1 : 0;
                if (pump[k] !== want) { pump[k] = want ? Math.min(1, pump[k] + dt / 3.5) : Math.max(0, pump[k] - dt / 1.8); busy = true; }
                engine.run.off[k] = pump[k] < 0.04;
            });
            const f = Math.max(pump[g + 'p1'], pump[g + 'p2']);
            engine.run[g] = f * (g === 'chw' ? clamp(R.chwLpm / base.chwLpm, 0.4, 1.2) : 1);
        });
        return busy;
    }

    // ------------------------------------------------------------------ 其他按鈕
    let hello = true;
    function hideHello() { if (!hello) return; hello = false; $('xpHello').classList.add('off'); paintCard(); }
    $('xpHello').addEventListener('click', ev => {
        const k = ev.target.closest('[data-hello]'); if (!k) return;
        if (k.dataset.hello === 'tour') $('xpPlay').click(); else { setPanel(true); goZone('pump'); }
    });
    document.querySelector('.xp-zones').addEventListener('click', ev => { const z = ev.target.dataset.zone; if (z) { goZone(z); ev.target.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } });
    $('xpPlay').addEventListener('click', () => { hideHello(); window.togglePlayPause(); if (AppState.isAutoPlaying) setPanel(false); });
    $('xpTime').addEventListener('input', ev => { hideHello(); toTour(); AppState.isAutoPlaying = false; syncPlay(); syncProgress(ev.target.value / 100, true); });
    $('xpRide').addEventListener('click', () => { if (mode === 'ride') { toFree(); ctl.target.copy(curLook); } else startRide(); });
    const setLoop = k => { window.setLoopFocus(k); document.querySelectorAll('[data-loop]').forEach(b => b.setAttribute('aria-pressed', b.dataset.loop === k)); };
    document.querySelector('.xp-loops').addEventListener('click', ev => { const k = ev.target.dataset.loop; if (k) setLoop(k); });
    const togglePop = o => { $('xpPop').hidden = !o; $('xpViewBtn').setAttribute('aria-expanded', o); };
    $('xpViewBtn').addEventListener('click', () => togglePop($('xpPop').hidden));
    document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.xp-view')) togglePop(false); });
    $('i_sp').addEventListener('input', ev => { AppState.playSpeedMultiplier = +ev.target.value; $('o_sp').textContent = n1(+ev.target.value) + '×'; });
    $('i_air').addEventListener('input', ev => { AppState.airSpeedMultiplier = +ev.target.value; $('o_air').textContent = n1(+ev.target.value) + '×'; });
    $('i_lab').addEventListener('change', ev => { showLab = ev.target.checked; });
    $('i_wire').addEventListener('change', ev => window.toggleWireframe(ev.target.checked));
    function syncPlay() {
        const on = AppState.isAutoPlaying, end = AppState.targetProgress >= 0.999 && mode === 'tour';
        const h = on ? ic('pause') + '<span>暫停</span>' : mode !== 'tour' ? ic('play') + '<span>回到導覽</span>' : end ? ic('replay') + '<span>重播</span>' : ic('play') + '<span>播放導覽</span>';
        const b = $('xpPlay'); if (b._h !== h) { b._h = h; b.innerHTML = h; }
        document.body.classList.toggle('xp-playing', on);
        $('xpRide').classList.toggle('on', mode === 'ride');
        $('xpRide').lastElementChild.textContent = mode === 'ride' ? '離開' : '跟著冰水走';
    }

    // ------------------------------------------------------------------ 每影格
    let slow = 0, slowN = 0, ratio = engine.renderer.getPixelRatio();
    function frame(dt, p) {
        const busy = runPumps(dt);
        if (busy || wasBusy) { paintMsg(); if (sel) paintCard(); }
        wasBusy = busy;
        const st = R.stop ? 0 : R.fan;
        ['ctA', 'ctB'].forEach((k, i) => { const w = S.ct[k] ? st : 0; engine.run.fans[i] += (w - engine.run.fans[i]) * (1 - Math.exp(-1.6 * dt)); });

        if (mode === 'tour') {
            const id = evaluate(p).shot.id - 1;
            if (id !== shotId) { shotId = id; paintCard(); }
            const tm = $('xpTime'), v = AppState.targetProgress * 100;
            if (Math.abs(tm.value - v) > 0.04) tm.value = v;
            tm.style.setProperty('--p', v + '%');
        }
        labTick = (labTick + 1) % 12;
        if (!labTick) {
            paintLabels();
            const z = mode === 'tour' || mode === 'ride' ? null : ZONES.slice(1).reduce((m, x) => { const d = x[2][1].distanceTo(curLook); return d < m[1] ? [x[0], d] : m; }, [null, 14])[0];
            const far = cam.position.distanceTo(curLook) > 45;
            document.querySelectorAll('[data-zone]').forEach(b => b.classList.toggle('on', b.dataset.zone === (far && !fly ? 'all' : z)));
        }
        shiftView(dt);
        cam.updateMatrixWorld();
        layoutLabels();

        // 長時間低於約 32 fps 就降解析度，讓低階顯卡也能順暢轉動
        slow += dt; slowN++;
        if (slowN === 90) { if (slow / 90 > 0.031 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.75); engine.renderer.setPixelRatio(ratio); } slow = slowN = 0; }
    }
    window.addEventListener('resize', () => { [...EQ.map(e => e), ...zoneLab].forEach(o => { o.w = 0; }); engine.renderer.setPixelRatio(ratio); if (mode === 'free') { cam.fov = fitFov(46); cam.updateProjectionMatrix(); } });

    window.TwinXP = { updateCamera, blendTour, fitFov, frame, toTour, syncPlay, ignoreScroll: () => mode !== 'tour', _s: S, _r: () => R, _m: () => mode, focus, goZone };
    setPanel(false);
    cam.fov = fitFov(46); cam.updateProjectionMatrix();
    setLoop('all'); recalc(); setMode('tour');
})();
