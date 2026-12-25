// ═══════════════════════════════════════════════════════════════════
// 機電灰區：161 kV 變電站 → 22.8 kV → SST → 800 VDC 架構 (畫面、互動、情境)
// 計算在 js/power_spec.js，模型在 js/mep_equip.js，配置在 js/mep_layout.js
// ═══════════════════════════════════════════════════════════════════
const $ = id => document.getElementById(id);
const APP = {
  materials: {}, textures: {}, interactables: [],
  raycaster: new THREE.Raycaster(), mouse: new THREE.Vector2(), clock: new THREE.Clock(),
  leftHudVisible: false, currentScenario: 'normal', selected: null,
  itKW: 1200, chillerKW: 137, soc: 100, gen: { rpm: 0, oil: 0, temp: 42.5, batt: 27.2 },
  scenarios: {
    normal: { name: '正常供電', icon: 'ph-check-circle', accent: '#22c55e', badge: '2N 雙路供電正常', note: '161 kV 兩回線經主變降為 22.8 kV，再各自經 SST 直接轉成 800 VDC，A/B 兩側各分擔 50%。電池與超級電容掛在直流母線上待命。' },
    feederLoss: { name: '單路市電失電', icon: 'ph-git-merge', accent: '#f59e0b', badge: '母聯投入 · 單路市電', note: '161 kV 線路 A 失電，A 側電池先撐住 800 VDC；A 路進線斷路器跳脫後母聯投入，由主變 MTR-B 帶全載。白區負載不受影響。' },
    utilityFail: { name: '市電全停', icon: 'ph-warning', accent: '#ef4444', badge: '電池放電中', note: '161 kV 兩回線都失電，電池直接支撐 800 VDC，不需逆變器。發電機啟動中；冰機停機，冷卻由蓄冷槽撐過空窗。' },
    generator: { name: '發電機供電', icon: 'ph-engine', accent: '#f97316', badge: '發電機供電', note: '發電機經升壓變壓器送電到高壓母線，SST 恢復運轉並對電池回充，輔機與冰機復電。' },
    bypass: { name: 'SST-A 維修', icon: 'ph-wrench', accent: '#fbbf24', badge: '單側運轉 · 無冗餘', note: 'SST-A 與 A 側直流母線隔離檢修，B 側單獨帶 100% IT 負載。此時沒有 2N 冗餘，須管制施工。' },
  },

  init() {
    const con = $('canvas-container');
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0b1220).convertSRGBToLinear(); this.scene.fog = new THREE.Fog(this.scene.background.getHex(), 70, 170);
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300); this.camera.position.set(...this.views.overview[0]);
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setSize(innerWidth, innerHeight); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;   // 場景幾乎靜態，只在開門/掀罩/開關動作時重算
    r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; con.appendChild(r.domElement);
    this.controls = new THREE.OrbitControls(this.camera, r.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.06, maxPolarAngle: Math.PI / 2 - 0.02, minDistance: 1.2, maxDistance: 110 });
    this.controls.target.set(...this.views.overview[1]);

    this.scene.environment = this.makeEnv(r);
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a3648, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(10, 22, 14); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -42, right: 36, top: 34, bottom: -34, far: 110 }); sun.position.x -= 24; sun.target.position.set(-24, 0, 0); this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0x9ec5ff, 0.7); fill.position.set(-12, 10, -10); this.scene.add(fill);

    this.materials.aluminum = new THREE.MeshStandardMaterial({ color: 0xa8b2be, metalness: 0.6, roughness: 0.4 });
    this.materials.copper = new THREE.MeshStandardMaterial({ color: 0xc77b4a, metalness: 0.7, roughness: 0.35 });
    const gc = document.createElement('canvas'); gc.width = 512; gc.height = 256; this.textures.generatorScreen = new THREE.CanvasTexture(gc);
    this.plant = MepLayout.build(this.scene); this.interactables = this.plant.interactables;
    // 色票為 sRGB，轉線性後再打光，避免顏色泛白
    const seen = new Set();
    this.scene.traverse(o => [].concat(o.material || []).forEach(m => {
      if (seen.has(m)) return; seen.add(m);
      if (m.isMeshStandardMaterial) m.envMapIntensity = 0.3 + 0.7 * m.metalness;        // 非金屬少吃環境光，避免地坪與烤漆泛白
      if (m.color) m.color.convertSRGBToLinear(); if (m.emissive) m.emissive.convertSRGBToLinear();
      [m.map, m.emissiveMap].forEach(x => { if (x) { x.encoding = THREE.sRGBEncoding; x.anisotropy = 8; x.needsUpdate = true; } });
      if (m.isMeshBasicMaterial || m.isSpriteMaterial) m.toneMapped = false; m.needsUpdate = true;
    }));
    this.scene.updateMatrixWorld(true);
    this.labels = []; this.scene.traverse(o => { if (o.isSprite) this.labels.push({ o, p: o.getWorldPosition(new THREE.Vector3()) }); });

    addEventListener('resize', () => this.resize());
    con.addEventListener('mousemove', e => this.onMouseMove(e));
    con.addEventListener('mouseleave', () => { $('hover-tooltip').style.opacity = 0; });
    // 拖曳旋轉後不視為點擊 (capture：OrbitControls 會攔截 pointer 事件)
    con.addEventListener('pointerdown', e => { this.downAt = [e.clientX, e.clientY]; }, true);
    con.addEventListener('click', e => { if (this.downAt && Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 5) this.onClick(e); });
    this.setScenario('normal'); this.updateHudState(); this.calc();
    setInterval(() => this.tick(1), 1000);
    this.animate();
  },

  // 環境反射：簡單的棚燈室烘成 PMREM，金屬件才有高光與層次
  makeEnv(r) {
    const s = new THREE.Scene(), b = (w, h, d, c, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); o.position.set(x, y, z); s.add(o); };
    const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.23, 0.28), side: THREE.BackSide })); room.position.y = 3; s.add(room);
    b(20, 0.1, 20, [0.09, 0.11, 0.15], 0, -2.9, 0); [-6, 0, 6].forEach(x => b(2, 0.1, 14, [5, 5.2, 5.6], x, 8.8, 0));
    b(0.1, 4, 8, [2.2, 2.4, 2.8], -9.8, 3, 0); b(0.1, 4, 8, [1.8, 1.8, 1.8], 9.8, 3, 0); b(8, 3, 0.1, [1.6, 1.6, 1.7], 0, 3, 9.8); b(8, 3, 0.1, [1.3, 1.4, 1.6], 0, 3, -9.8);
    const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
  },

  // ── 每秒更新：SOC、潮流、畫面數值 ─────────────────────────
  tick(dt) {
    const D = POWER.D, s = POWER.solve(this.itKW, this.currentScenario, this.soc, this.chillerKW);
    const cap = 2 * POWER.sideKWh * D.batDoD * D.batEOL;       // SOC 以可用能量計 (電芯側)
    if (dt) this.soc = Math.max(0, Math.min(100, this.soc + (s.chargeKW * D.batDcdc - s.batKW) * dt / 3600 / cap * 100));
    if (dt && this.soc === 0 && s.batKW) return this.setScenario('generator');    // 電池放完前發電機必須接手
    this.st = s;
    if (dt || !this.flowSig) this.applyFlow();
    // 發電機：市電全停時起動升速，供電時額定 1800 rpm (4 極 60 Hz)
    const g = this.gen, tgt = ['utilityFail', 'generator'].includes(this.currentScenario) ? 1800 : 0;
    if (dt) { g.rpm += (tgt - g.rpm) * 0.28; if (g.rpm < 5 && !tgt) g.rpm = 0; g.temp += ((g.rpm > 900 ? 84 : 42.5) - g.temp) * 0.04; }
    g.oil = 4.6 * Math.min(1, g.rpm / 900); g.batt = g.rpm > 900 ? 28.2 : tgt ? 24.6 : 27.2;
    this.refresh();
  },
  applyFlow() {
    const f = this.st.flow, sig = JSON.stringify(f); if (sig === this.flowSig) return; this.flowSig = sig;
    const m = { ...f }; ['A', 'B'].forEach(k => { m['hv' + k] = f['mv' + k]; m[`sst${k}_mv`] = m[`sst${k}_dc`] = f['sst' + k]; });
    MepKit.setFlow(m);
    this.interactables.forEach(h => { const u = h.userData; if (u.group.setBreaker) u.group.setBreaker(this.liveRows(u).on); }); this.reshadow();
  },
  refresh() {
    const s = this.st, n = (v, r) => v * (1 + (Math.random() * 2 - 1) * r), set = (id, t) => { $(id).innerText = t; };
    set('hud_val_grid', n(s.gridKW, 0.003).toFixed(0)); set('hud_val_ups', n(s.itKW, 0.003).toFixed(0)); set('hud_val_soc', this.soc.toFixed(this.soc > 99.95 ? 0 : 1));
    set('hud_grid_split', s.scen === 'utilityFail' ? '兩路失電' : s.scen === 'generator' ? `發電機 ${s.genKW.toFixed(0)} kW` : `A ${s.gridA.toFixed(0)} / B ${s.gridB.toFixed(0)} kW · ${POWER.mvAmp(s.gridKW).toFixed(1)} A`);
    set('hud_dc_split', `A ${s.A.amp.toFixed(0)} A / B ${s.B.amp.toFixed(0)} A`);
    const full = POWER.backupMin(s.itKW, s.scen === 'bypass' ? 1 : 2), left = full * this.soc / 100;
    set('hud_soc_note', s.batKW ? `放電 ${s.batKW.toFixed(0)} kW · 剩 ${left.toFixed(1)} 分鐘` : (s.chargeKW ? `回充 ${s.chargeKW} kW · ` : '') + (full ? `可撐 ${left.toFixed(1)} 分鐘` : '電池功率不足'));
    const live = s.A.vdc ? s.A : s.B;
    set('hud_vdc', n(live.vdc, 0.0006).toFixed(1)); set('hud_eff', (s.eff * 100).toFixed(2)); set('hud_heat', s.heatKW.toFixed(1)); set('hud_drop', Math.max(s.A.drop, s.B.drop).toFixed(2));
    if (this.selected) this.fillDetail();
    if ($('sld-overlay').classList.contains('active')) this.drawSLD();
    this.drawGenHMI();
    if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'telemetry', module: 'mep-room', data: { grid: Math.round(s.gridKW), ups: Math.round(s.itKW), soc: this.soc, scenario: this.currentScenario } }, '*');
  },

  setScenario(key) {
    if (!this.scenarios[key]) key = 'normal';
    const c = this.scenarios[key]; this.currentScenario = key;
    document.querySelectorAll('.scenario-btn').forEach(b => b.classList.toggle('active', b.id === 'scenario_' + key));
    if (key === 'generator') this.gen.rpm = 1800;
    this.tick(0); this.applyFlow();
    $('scenario-title').innerHTML = `<i class="ph-fill ${c.icon}" style="color:${c.accent}"></i> ${c.name}`; $('scenario-note').innerText = c.note; $('scenario-banner').style.borderLeftColor = c.accent;
    $('status-badge').innerText = c.badge; $('status-dot').style.background = c.accent;
  },

  // ── 設備詳情 ───────────────────────────────────────────
  SUB: { MV: '24 kV METAL-CLAD SWITCHGEAR', SST: 'SOLID-STATE TRANSFORMER', DCB: '800 VDC SWITCHBOARD · SSCB', Battery: 'LFP ENERGY STORAGE', Cap: 'SUPERCAPACITOR BUFFER', Aux: 'TRANSFORMER / AUXILIARY', Generator: 'STANDBY DIESEL GENERATOR', HV: '161 kV SUBSTATION' },
  liveRows(u) {
    const s = this.st, D = POWER.D, d = s[u.side], F = s.flow, f0 = v => Math.round(v).toLocaleString(), dark = s.scen === 'utilityFail';
    switch (u.type) {
      case 'HV': {
        const p = s['grid' + u.side], live = p > 0, t = u.tag.split('-')[0], A = POWER.hvAmp(p).toFixed(1);
        if (t === 'MTR') return { on: live, st: live ? '運轉中' : '無電壓', rows: [['本機房用電', f0(p), 'kW'], ['占額定容量', (p / D.pf / D.mtrMVA / 10).toFixed(1), '%'], ['一次側電流', A, 'A'], ['二次側電流', POWER.mvAmp(p).toFixed(1), 'A']] };
        return { on: t === 'DS' || live, st: t === 'DS' ? '閉合' : t === '52H' ? (live ? '閉合' : '跳脫開路') : live ? '受電中' : '失電', rows: [['線路電壓', live ? D.hvKV : 0, 'kV'], ['本機房電流', A, 'A'], ['本機房用電', f0(p), 'kW'], ['頻率', live ? '60.00' : '0', 'Hz']] };
      }
      case 'MV': {
        const r = this.mvState(u, s);
        if (r.meter) return { on: !dark, st: dark ? '失電' : '計量中', rows: [['母線電壓', dark ? '0' : '22.8', 'kV'], ['頻率', dark ? '0' : '60.00', 'Hz'], ['母線功率', f0(d.mv * (dark ? 0 : 1)), 'kW'], ['功率因數', dark ? '--' : D.pf.toFixed(2), '']] };
        return { on: r.closed, st: r.closed ? '閉合' : '開路', rows: [['功率', f0(r.closed ? r.kw : 0), 'kW'], ['線電流', POWER.mvAmp(r.closed ? r.kw : 0).toFixed(1), 'A'], ['額定電流', '630', 'A'], ['啟斷容量', '25', 'kA']] };
      }
      case 'SST': return { on: d.sstOut > 0, st: d.sstOut > 0 ? '運轉中' : dark ? '失電待命' : '隔離檢修', bar: ['負載率', d.sstPct], rows: [['輸出功率', f0(d.sstOut), 'kW'], ['效率', d.sstOut ? (d.sstEff * 100).toFixed(2) : '--', '%'], ['損耗（液冷帶走）', d.sstLoss.toFixed(1), 'kW'], ['輸入線電流', POWER.mvAmp(d.sstIn).toFixed(1), 'A'], ['每相功率級', POWER.cells.perPhase, '級'], ['單級功率', POWER.cells.kW.toFixed(0), 'kW']] };
      case 'DCB': {
        const on = d.vdc > 0, t = u.tag.split('-').pop(), open = t === 'F2' || (t === 'M' && !d.sstOut);
        const I = { M: d.sstOut * 1000 / D.vdc, E: (d.batKW * D.batDcdc || d.charge) * 1000 / D.vdc, F1: d.amp }[t] || 0;
        return { on: on && !open, st: !on ? '隔離' : open ? (t === 'M' ? '開路（防逆送）' : '開路（備用）') : '閉合', bar: t === 'M' || t === 'F1' ? ['載流率', I / D.busA * 100] : null, rows: [['母線電壓', on ? d.vdc.toFixed(1) : '0', 'VDC'], ['電流', f0(I), 'A'], ['對地電壓', on ? '±400' : '0', 'V'], t === 'I' ? ['絕緣電阻', on ? '> 100' : '--', 'kΩ'] : ['幹線壓降', d.drop.toFixed(2), 'V']] };
      }
      case 'Battery': {
        const p = (d.batKW || d.charge) / D.batCab, on = d.vdc > 0;
        return { on, st: d.batKW ? '放電中' : d.charge ? '回充中' : on ? '浮充待命' : '隔離', bar: ['SOC', this.soc], rows: [['本櫃功率', p.toFixed(0), 'kW'], ['充放電倍率', (p / D.batCabKWh).toFixed(1), 'C'], ['本側可用能量', (POWER.usableKWh * this.soc / 100).toFixed(0), 'kWh'], ['單體最高溫', d.batKW ? '32.5' : '26.5', '°C']] };
      }
      case 'Cap': return { on: d.vdc > 0, st: d.vdc ? '動態平抑待命' : '隔離', rows: [['峰值功率', f0(D.capKW), 'kW'], ['可用能量', f0(D.capKW * D.capSec), 'kJ'], ['持續時間', D.capSec, 's'], ['反應時間', '< 1', 'ms']] };
      case 'Aux': {
        if (/TR-G/.test(u.tag)) { const p = s.genKW / 2; return { on: p > 0, st: p ? '供電中' : '待命', bar: ['負載率', p / D.genKW * 100], rows: [['通過功率', f0(p), 'kW'], ['高壓側電流', POWER.mvAmp(p).toFixed(1), 'A']] }; }
        const p = s.auxKW / 2; return { on: p > 0, st: p ? '供電中' : '失電', bar: ['負載率', p / (D.auxKVA * 0.9) * 100], rows: [['輸出功率', f0(p), 'kW'], ['低壓側電流', f0(p * 1000 / (Math.sqrt(3) * 380 * 0.9)), 'A']] };
      }
      case 'Generator': { const g = this.gen, p = s.genKW / 2; return { on: g.rpm > 100, st: p ? '運轉供電' : g.rpm > 1700 ? '空載運轉' : g.rpm > 100 ? '升降速中' : '暖機待命', bar: ['負載率', p / D.genKW * 100], rows: [['輸出', f0(p), 'kW'], ['轉速', g.rpm.toFixed(0), 'rpm'], ['頻率', (g.rpm / 30).toFixed(1), 'Hz'], ['機油壓力', g.oil.toFixed(1), 'bar'], ['冷卻水溫', g.temp.toFixed(1), '°C'], ['啟動電瓶', g.batt.toFixed(1), 'VDC']] }; }
    }
    return { on: true, st: '--', rows: [] };
  },
  // 高壓盤各面的開閉與通過功率
  mvState(u, s) {
    const t = u.tag.slice(3), F = s.flow, k = u.side, d = s[k];
    if (/^T/.test(t)) return { closed: !!F.tie, kw: s.tieKW };
    if (/^M/.test(t)) return { meter: true };
    if (/^U/.test(t)) return { closed: !!F['mv' + k], kw: s['grid' + k] };
    if (/^G/.test(t)) return { closed: !!F['gen' + k], kw: s.genKW / 2 };
    if (/^S/.test(t)) return { closed: !!F['sst' + k], kw: d.sstIn };
    return { closed: !!F['aux' + k], kw: d.aux };
  },
  fillDetail() {
    const L = this.liveRows(this.selected);
    $('detail-status').innerText = L.st; $('detail-status').style.color = L.on ? '#86efac' : '#fca5a5';
    $('detail-live').innerHTML = (L.bar ? `<div class="mb-3"><div class="flex justify-between text-[11px] text-slate-400 mb-1"><span>${L.bar[0]}</span><span class="font-mono text-white">${L.bar[1].toFixed(0)} %</span></div><div class="h-1.5 bg-slate-950 rounded-full overflow-hidden"><div class="h-full bg-sky-500" style="width:${Math.min(100, L.bar[1])}%"></div></div></div>` : '')
      + '<div class="grid grid-cols-2 gap-2">' + L.rows.map(r => `<div class="bg-slate-950/60 p-2 rounded-lg border border-slate-800/60"><div class="text-[11px] text-slate-400 mb-0.5">${r[0]}</div><div class="font-mono text-white font-bold">${r[1]} <span class="text-[11px] text-slate-400 font-sans font-normal">${r[2]}</span></div></div>`).join('') + '</div>';
  },
  showDetail(u) {
    this.selected = u; $('hud-detail').classList.add('active');
    const set = (id, t) => { $(id).innerText = t || '--'; };
    set('detail-title', u.name); set('detail-subtitle', this.SUB[u.type]); set('detail-tag', u.tag); set('detail-rating', u.rating); set('detail-role', u.role); set('detail-upstream', u.up); set('detail-downstream', u.down); set('detail-maintenance', u.maint);
    this.fillDetail();
  },
  closeDetail() { this.selected = null; $('hud-detail').classList.remove('active'); this.openDoor(null); this.explode(null); },
  reshadow() { APP.renderer.shadowMap.needsUpdate = true; },
  // 只讓選到的設備開門 / 掀罩，其餘關回
  openDoor(g) { this.plant.doors.forEach(x => { const on = x === g; if (on === !!x.isOpen) return; x.isOpen = on; new TWEEN.Tween(x.door.rotation).to({ y: on ? -1.95 : 0 }, 800).easing(TWEEN.Easing.Quadratic.Out).onUpdate(this.reshadow).start(); }); },
  explode(g) { this.plant.gensets.forEach(x => { const on = x === g; if (on === !!x.isExploded) return; x.isExploded = on; new TWEEN.Tween(x.canopyAssembly.position).to({ y: on ? 3.2 : 0 }, 1100).easing(TWEEN.Easing.Cubic.Out).onUpdate(this.reshadow).start(); }); },

  pick(e) { this.mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); this.raycaster.setFromCamera(this.mouse, this.camera); return this.raycaster.intersectObjects(this.interactables)[0]; },
  onMouseMove(e) {
    const h = this.pick(e), t = $('hover-tooltip'); $('canvas-container').style.cursor = h ? 'pointer' : ''; t.style.opacity = h ? 1 : 0;
    if (h) { t.innerText = h.object.userData.tag + '  ' + h.object.userData.name; t.style.left = e.clientX + 'px'; t.style.top = e.clientY + 'px'; }
  },
  onClick(e) { const h = this.pick(e); if (h) this.focus(h.object); },
  focus(hit) {
    const u = hit.userData, p = hit.getWorldPosition(new THREE.Vector3()), [fx, fz] = u.front, gen = u.type === 'Generator', hv = u.type === 'HV';
    this.showDetail(u); this.openDoor(u.group.door ? u.group : null); this.explode(gen ? u.group : null);
    document.querySelectorAll('[id^="cam_"]').forEach(b => b.classList.remove('active'));
    if (hv) { const mt = /^MTR/.test(u.tag); return this.tween(new THREE.Vector3(p.x + (mt ? 9 : 4), mt ? 6.5 : 5.5, p.z + fz * (mt ? 10 : 9)), new THREE.Vector3(p.x, 2.6, p.z)); }
    // 從設備正面略偏一側看過去，距離維持在走道內
    const r = { Generator: 8, DCB: 4.2, MV: 3.4, Battery: 2.7, Cap: 2.7 }[u.type] || (/TR-X|MCC/.test(u.tag) ? 2 : 3.4), side = gen ? 4 : 1;
    // SST 正對面是輔助變壓器，改由直流盤那一側斜看
    if (u.type === 'SST') return this.tween(new THREE.Vector3(p.x + 2.6, 2.6, p.z + fz * 3.8), new THREE.Vector3(p.x, 1.3, p.z));
    this.tween(new THREE.Vector3(p.x + fx * r + fz * side, gen ? 5 : 1.95, p.z + fz * r - fx * side), new THREE.Vector3(p.x, gen ? 2 : 1.2, p.z));
  },

  views: {
    overview: [[9, 31, 52], [-29, 3, 0]], room: [[10.5, 16.5, 20.5], [-3.2, 0, -2.2]], utility: [[-21, 15, 27], [-41, 3.5, -1]], mv: [[-6.9, 2.5, 5.9], [-10.3, 1.1, -0.2]], sst: [[-1.6, 2.7, -0.4], [-3.9, 1.3, -4.3]],
    dc: [[3.4, 2.4, -0.5], [2.9, 1.3, -4.3]], battery: [[-1.6, 2.3, -5.2], [2.4, 1.2, -7.6]], busway: [[12.5, 6.0, 8.5], [5.5, 2.2, -0.8]], generator: [[9, 7.5, -21.5], [-3, 1, -14.6]],
  },
  setCamera(k) { document.querySelectorAll('[id^="cam_"]').forEach(b => b.classList.toggle('active', b.id === 'cam_' + k)); const v = this.views[k]; if (v) this.tween(new THREE.Vector3(...v[0]), new THREE.Vector3(...v[1])); },
  tween(pos, target) {
    if (this.tw) this.tw.forEach(t => t.stop());
    const E = TWEEN.Easing.Cubic.InOut;
    this.tw = [new TWEEN.Tween(this.camera.position).to({ x: pos.x, y: pos.y, z: pos.z }, 1300).easing(E).start(), new TWEEN.Tween(this.controls.target).to({ x: target.x, y: target.y, z: target.z }, 1300).easing(E).start()];
  },

  toggleLeftHud() { this.leftHudVisible = !this.leftHudVisible; this.updateHudState(); },
  updateHudState() { $('hud-left').classList.toggle('active', this.leftHudVisible); $('btn_toggle_hud').classList.toggle('active', this.leftHudVisible); },
  drawSLD() { $('sld-body').innerHTML = SLD.render(this.st); },
  toggleSLD() { const on = $('sld-overlay').classList.toggle('active'); $('btn_sld').classList.toggle('active', on); if (on) this.drawSLD(); },
  toggleSimPanel() { $('sim-modal-overlay').classList.toggle('active'); this.calc(); },

  // ── 備援時間 / 效率比較 ─────────────────────────────────
  calc() {
    const v = (id, d) => { const x = parseFloat($(id).value); return x > 0 ? x : d; }, D = POWER.D;
    const it = v('calc_load', 1200), n = v('calc_cab', 12), e = v('calc_kwh', 46), p = v('calc_kw', 250), dod = Math.min(1, v('calc_dod', 80) / 100), price = v('calc_price', 3.5);
    const use = n * e * dod * D.batEOL * D.batDcdc, ok = it <= n * p;
    const set = (id, t) => { $(id).innerText = t; };
    set('res_time', ok ? (use / it * 60).toFixed(1) : '功率不足'); set('res_unit', ok ? '分鐘' : ''); set('res_current', (it * 1000 / D.vdc).toFixed(0)); set('res_kwh', (n * e).toFixed(0)); set('res_crate', (it / D.batDcdc / (n * e)).toFixed(1));
    set('res_note', ok ? `可用能量 ${use.toFixed(0)} kWh（放電深度 ${(dod * 100).toFixed(0)}% × 末期容量 ${D.batEOL * 100}% × DC/DC ${D.batDcdc * 100}%）` : `電池總功率只有 ${(n * p).toFixed(0)} kW，低於負載 ${it.toFixed(0)} kW，需加櫃數`);
    const c = POWER.compare(it, 8760, price), pc = x => (x * 100).toFixed(1) + '%', row = a => a.map(([t, x]) => `<div class="flex justify-between py-1 border-b border-slate-800/70"><span>${t}</span><span class="font-mono text-slate-200">${pc(x)}</span></div>`).join('');
    $('cmp_ac').innerHTML = row(c.ac); $('cmp_dc').innerHTML = row(c.dc); set('cmp_ea', pc(c.ea)); set('cmp_ed', pc(c.ed));
    set('cmp_save', c.saveKW.toFixed(0)); set('cmp_mwh', c.saveMWh.toFixed(0)); set('cmp_nt', (c.saveNT / 1e4).toFixed(0)); set('cmp_cu', (c.cu * 100).toFixed(0));
    set('cmp_amp', `415 VAC 三相 ${c.iac.toFixed(0)} A × 3 線；800 VDC ${c.idc.toFixed(0)} A × 2 線`);
  },

  applyCoupledData(d) { if (!d) return; if (d.whitespaceLoad > 0) this.itKW = d.whitespaceLoad; if (d.chillerPower > 0) this.chillerKW = d.chillerPower; this.tick(0); },

  drawGenHMI() {
    const t = this.textures.generatorScreen, c = t.image.getContext('2d'), g = this.gen, run = g.rpm > 1700, on = g.rpm > 50, col = run ? '#22c55e' : on ? '#f59e0b' : '#38bdf8';
    c.fillStyle = '#020617'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#1f2937'; c.fillRect(0, 0, 512, 42); c.fillStyle = col; c.font = 'bold 20px monospace'; c.fillText(run ? '● RUNNING' : on ? '● CRANKING' : '● STANDBY READY', 14, 28);
    c.fillStyle = '#f8fafc'; c.font = 'bold 22px monospace';
    [`SPEED  ${g.rpm.toFixed(0)} RPM`, `VOLT   ${(Math.min(1, g.rpm / 1800) * POWER.D.genV).toFixed(0)} V`, `FREQ   ${(g.rpm / 30).toFixed(1)} Hz`, `POWER  ${(this.st.genKW / 2).toFixed(0)} kW`, `OIL ${g.oil.toFixed(1)} bar  H2O ${g.temp.toFixed(0)} C`].forEach((s, i) => c.fillText(s, 20, 80 + i * 36));
    t.needsUpdate = true;
  },
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight); },
  animate() {
    requestAnimationFrame(() => this.animate()); TWEEN.update();
    const dt = Math.min(0.05, this.clock.getDelta()); MepKit.animateFlow(dt);
    const sp = this.gen.rpm / 1800;
    this.plant.gensets.forEach(m => {
      m.smokeGroup.visible = sp > 0.1; if (sp < 0.02) return;
      m.fanGroup.rotation.x += sp * 0.35; m.altFanGroup.rotation.x += sp * 0.35; m.engineGroup.position.y = Math.sin(Date.now() * 0.08) * 0.004;
      m.smokeGroup.children.forEach(p => { const u = p.userData; p.position.x += u.speedX; p.position.y += u.speedY; p.position.z += u.speedZ; p.scale.addScalar(u.growSpeed); p.material.opacity = Math.max(0, 0.45 - p.position.y * 0.3); if (p.position.y > 1.5) { p.position.set(0, 0, 0); p.scale.set(1, 1, 1); } });
    });
    this.labels.forEach(l => { l.o.visible = l.p.distanceTo(this.camera.position) > 7.5 * Math.max(1, l.o.scale.x / 2.6); });   // 靠近時收起浮動標籤，避免擋住設備
    this.controls.update(); this.renderer.render(this.scene, this.camera);
  },
};
window.onload = () => APP.init();
window.addEventListener('message', e => { if (window.parent !== window && e.source === window.parent && e.data && e.data.type === 'coupled_data') APP.applyCoupledData(e.data.data); });
