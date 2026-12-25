// ═══════════════════════════════════════════════════════════════════
// 冰水主機房數位展廳 — 場景 / UI / 互動
// 設備模型：js/equip_*.js；配管路由：js/plant_layout.js；計算：js/plant_spec.js
// ═══════════════════════════════════════════════════════════════════
const APP = {
  scene: null,
  camera: null,
  renderer: null,
  controls: null,
  raycaster: new THREE.Raycaster(),
  mouse: new THREE.Vector2(),
  interactables: [],
  textures: {},
  plant: null,
  leftHudVisible: false,
  simPanelOpen: false,
  utilityLoss: false,
  coupledLoad: PLANT_SPEC.D.opLoadKW,
  freeCoolingActive: false,
  selectedObject: null,

  init() {
    const host = document.getElementById('canvas-container');
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a101c);           // 清除色不經輸出編碼，直接用 sRGB
    this.scene.fog = new THREE.FogExp2(0x0a101c, 0.0065); this.scene.fog.color.convertSRGBToLinear();
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 400);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;      // 只有風扇葉片會動且不投影，陰影算一次即可
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.environment = PlantParts.makeEnv(this.renderer);
    host.appendChild(this.renderer.domElement);
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.01;
    this.controls.maxDistance = 120;
    const ov = this.views.overview;
    this.camera.position.set(...ov[0]); this.controls.target.set(...ov[1]);

    this.createScreenTexture();
    this.setupLighting();
    this.plant = PlantLayout.build(this);
    this.interactables = this.plant.interactables;
    if (this.plant.clashes.length) console.warn('[Plant] 干涉 ' + this.plant.clashes.length + ' 處\n' + this.plant.clashes.join('\n'));
    this.buildFcSprite();
    this.linearize();
    this.applySpecToHud();

    window.addEventListener('resize', () => this.resize());
    host.addEventListener('mousemove', e => this.onMouseMove(e));
    host.addEventListener('click', e => this.onClick(e));
    this.animate();
    setInterval(() => this.updateLiveValues(), 1500);
    this.calculateChiller();
    this.updateHudState();
  },

  // ── 場景 ──────────────────────────────────────────────
  // 色票為 sRGB，轉線性後再打光；非金屬少吃環境光，避免地坪與烤漆泛白
  linearize() {
    const seen = new Set();
    this.scene.traverse(o => [].concat(o.material || []).forEach(m => {
      if (seen.has(m)) return; seen.add(m);
      if (m.isMeshStandardMaterial) m.envMapIntensity = 0.3 + 0.7 * m.metalness;
      if (m.color) m.color.convertSRGBToLinear();
      if (m.map) { m.map.encoding = THREE.sRGBEncoding; m.map.anisotropy = 8; m.map.needsUpdate = true; }
      if (m.isMeshBasicMaterial || m.isSpriteMaterial) m.toneMapped = false;
      m.needsUpdate = true;
    }));
  },
  createScreenTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    this.textures.chillerScreen = new THREE.CanvasTexture(c);
    this.updateChillerScreen();
  },
  setupLighting() {
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a3648, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(12, 26, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -34, right: 24, top: 26, bottom: -40, far: 90 });
    sun.target.position.set(-8, 0, -8);
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0x9ec5ff, 0.7);
    fill.position.set(-20, 14, 18);
    this.scene.add(fill);
    [[-10, 0], [-3, -3], [-3, 6], [-12, 8]].forEach(([x, z]) => {
      const l = new THREE.PointLight(0xffffff, 0.7, 14);
      l.position.set(x, 6.6, z);
      this.scene.add(l);
    });
  },
  buildFcSprite() {
    const c = document.createElement('canvas');
    c.width = 260; c.height = 58;
    this.fcSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    this.fcSprite.position.copy(this.plant.fcLabelPos);
    this.fcSprite.scale.set(3.0, 0.68, 1);
    this.scene.add(this.fcSprite);
    this.updateFcSprite();
  },

  // ── 數值 (由 PLANT_SPEC 推得) ─────────────────────────
  setLive(id, base, v) {
    const el = document.getElementById(id);
    if (!el) return;
    el.setAttribute('data-base', base);
    if (v !== undefined) el.setAttribute('data-var', v);
  },
  setText(id, txt) { const el = document.getElementById(id); if (el) el.innerText = txt; },
  applySpecToHud() {
    const S = PLANT_SPEC, D = S.D, d = S.design();
    const op = S.operating(this.coupledLoad);
    const fc = this.freeCoolingActive;
    const db = fc ? 5.0 : D.dbDesign;
    const cws = fc ? D.chws - D.fchx.approach : D.cws;
    const cwr = fc ? cws + D.cwDT : D.cwr;
    this.setLive('hud_val_chws', D.chws.toFixed(1), 0.15);
    this.setLive('hud_val_chwr', D.chwr.toFixed(1), 0.25);
    this.setLive('hud_val_cws', cws.toFixed(1), 0.3);
    this.setLive('hud_val_cwr', cwr.toFixed(1), 0.35);
    this.setLive('hud_val_cooling', op.rt.toFixed(0), 5);
    this.setLive('hud_val_flow', op.chwFlow.toFixed(0), 6);
    this.setLive('hud_val_cop', fc ? '0' : D.copDesign.toFixed(1), fc ? 0 : 0.08);
    this.setLive('hud_val_fla', fc ? '0' : op.fla.toFixed(1), fc ? 0 : 1.5);
    this.setLive('hud_val_igv', fc ? '0' : op.igv.toFixed(1), fc ? 0 : 1.2);
    const pEq = S.psat((D.chws + cws) / 2 + 2);
    this.setLive('hud_val_evap_press', (fc ? pEq : d.pEvap).toFixed(0), 3);
    this.setLive('hud_val_cond_press', (fc ? pEq : d.pCond).toFixed(0), 5);
    this.setLive('hud_val_evap_app', D.evapApproach.toFixed(1), 0.1);
    this.setLive('hud_val_cond_app', D.condApproach.toFixed(1), 0.1);
    this.setLive('hud_val_wb', db.toFixed(1), 0.2);
    this.setLive('dc_val_db', db.toFixed(1), 0.2);
    this.setLive('dc_val_fan', fc ? '62' : '88', 2);
    this.setLive('dc_val_app', (cws - db).toFixed(1), 0.1);
    this.setLive('dc_val_in', cwr.toFixed(1), 0.3);
    this.setLive('dc_val_out', cws.toFixed(1), 0.3);
    this.setText('dc_txt_unit', `${D.dcUnitKW} kW`);
    this.setText('dc_txt_fans', `${D.dcFans} × Ø${(D.dcFanDia * 1000).toFixed(0)}`);
    this.setText('dc_txt_count', `${d.dcCount} 台 / 排熱 ${(d.totalHR / 1000).toFixed(2)} MW`);
    // TES
    this.setText('tes_txt_vol', d.tesVol.toFixed(1));
    this.setText('tes_txt_kwh', d.tesKWh.toFixed(0));
    this.setText('tes_txt_note', `* 分層式蓄冷：冷水 (${D.chws}°C) 由底部擴散器進出、溫水 (${D.chwr}°C) 由頂部進出，`
      + `${D.tes.count} 槽並聯，總有效容積 ${d.tesVol.toFixed(1)} m³ × ΔT ${D.chwr - D.chws} K × 分層效率 ${D.tes.fom} = ${d.tesKWh.toFixed(0)} kWh (${d.tesRTh.toFixed(0)} RT-hr)。`
      + `目前負載 ${(this.coupledLoad / 1000).toFixed(2)} MW 可撐 ${op.tesMin.toFixed(1)} 分鐘；`
      + `兩台冰機滿載 (${(d.capKW * 2 / 1000).toFixed(2)} MW) 可撐 ${d.tesMinDesign.toFixed(1)} 分鐘。`);
    // FC-HX
    this.setText('fchx_txt_cap', D.fchx.kw.toLocaleString());
    this.setText('fchx_txt_note', `* FC-HX 冰水側串聯在 CHWR 主管 (泵吸入上游)、冷卻水側與冷凝器並聯。`
      + `外氣乾球 ≤ ${d.fcPartDB.toFixed(1)}°C 開始預冷回水 (部分自然冷卻)，≤ ${d.fcFullDB.toFixed(1)}°C 可 100% 自然冷卻、冰機停機。`
      + `(乾冷器趨近 ${D.dcApproachFC} K + 板換趨近 ${D.fchx.approach} K)`);
  },

  updateLiveValues() {
    if (this.utilityLoss) this.creepTempToAmbient();
    document.querySelectorAll('.live-val').forEach(el => {
      const base = parseFloat(el.getAttribute('data-base'));
      let v = parseFloat(el.getAttribute('data-var')) || 0;
      if (this.utilityLoss && ['hud_val_cooling', 'hud_val_flow', 'hud_val_cop'].includes(el.id)) v = 0;
      const val = base + (Math.random() * 2 - 1) * v;
      el.innerText = val.toFixed(base > 100 ? 0 : 1);
    });
    this.updateChillerScreen();
    if (this.selectedObject && this.selectedObject.type === 'Pump') this.fillPump(this.selectedObject);
    if (window.parent && window.parent !== window) {
      const g = id => { const el = document.getElementById(id); return el ? parseFloat(el.innerText) : 0; };
      window.parent.postMessage({
        type: 'telemetry', module: 'chiller-plant',
        data: { chws: g('hud_val_chws'), chwr: g('hud_val_chwr'), cws: g('hud_val_cws'), cwr: g('hud_val_cwr'), cooling: g('hud_val_cooling'), flow: g('hud_val_flow'), cop: g('hud_val_cop') },
      }, '*');
    }
  },

  calculateChiller() {
    const v = (id, def) => parseFloat(document.getElementById(id).value) || def;
    const load = v('calc_load', 3000), dtChw = v('calc_dt_chw', 6), dtCw = v('calc_dt_cw', 6);
    const cop = v('calc_cop', PLANT_SPEC.D.copDesign), n = parseInt(document.getElementById('calc_n').value) || 2;
    const unitKW = v('calc_dc_unit', PLANT_SPEC.D.dcUnitKW);
    const S = PLANT_SPEC;
    const rt = load / S.RT_KW;
    const chwFlow = load / (S.CP * dtChw) / S.rhoW(15) * 3600;
    const hr = load * (1 + 1 / cop);
    const cwFlow = hr / (S.CP * dtCw) / S.rhoW(44) * 3600;
    this.setText('res_total_rt', rt.toFixed(0));
    this.setText('res_unit_rt', (rt / n).toFixed(0));
    this.setText('res_chw_flow', chwFlow.toFixed(0));
    this.setText('res_cw_flow', cwFlow.toFixed(0));
    this.setText('res_hr', (hr / 1000).toFixed(2));
    this.setText('res_dc_n', Math.ceil(hr / unitKW));
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'sizing_result', module: 'chiller-plant', data: { total_rt: +rt.toFixed(0), unit_rt: +(rt / n).toFixed(0), chw_flow: +chwFlow.toFixed(0), cw_flow: +cwFlow.toFixed(0) } }, '*');
    }
  },

  // ── 互動 ──────────────────────────────────────────────
  pick(e) {
    this.mouse.x = e.clientX / window.innerWidth * 2 - 1;
    this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.mouse, this.camera);
    return this.raycaster.intersectObjects(this.interactables, false);
  },
  onMouseMove(e) {
    const hit = this.pick(e);
    const tip = document.getElementById('hover-tooltip');
    if (hit.length) {
      document.body.style.cursor = 'pointer';
      tip.style.opacity = 1;
      tip.innerText = hit[0].object.userData.name;
      tip.style.left = e.clientX + 'px';
      tip.style.top = e.clientY + 'px';
    } else {
      document.body.style.cursor = 'grab';
      tip.style.opacity = 0;
    }
  },
  onClick(e) {
    const hit = this.pick(e);
    if (hit.length) this.showDetail(hit[0].object.userData);
  },
  fillPump(u) {
    const S = PLANT_SPEC, d = S.design(), op = S.operating(this.coupledLoad);
    const isCHW = u.id.startsWith('CHWP');
    const dp = isCHW ? d.chwp : d.cwp, pp = isCHW ? op.chwp : op.cwp;
    const idx = parseInt(u.id.slice(-2), 10);
    const running = idx <= op.nRun && !this.utilityLoss && !(this.freeCoolingActive && false);
    const j = (x, r) => x * (1 + (Math.random() * 2 - 1) * r);
    this.setText('pump_hz', running ? j(pp.hz, 0.005).toFixed(1) : '0.0');
    this.setText('pump_head', running ? j(pp.head, 0.01).toFixed(1) : '0.0');
    this.setText('pump_kw', running ? j(pp.kw, 0.015).toFixed(1) : '0.0');
    this.setText('pump_flow', running ? j(pp.flow, 0.01).toFixed(0) : '0');
    const bar = document.getElementById('pump_hz_bar');
    if (bar) bar.style.width = (running ? pp.hz / 50 * 100 : 0) + '%';
    this.setText('pump_mode', running ? 'AUTO 運轉' : 'STANDBY 備用');
    this.setText('pump_rating', `額定 ${dp.flow.toFixed(0)} m³/h @ ${dp.head} m · 軸功率 ${dp.shaftKW.toFixed(1)} kW · 馬達 ${dp.motorKW} kW`
      + ` · ${isCHW ? '吸入 DN350→DN300 / 吐出 DN250→DN300' : '吸入 DN400→DN350 / 吐出 DN300→DN350'}`);
  },
  showDetail(u) {
    this.selectedObject = u;
    document.getElementById('hud-detail').classList.add('active');
    document.getElementById('detail-title').innerText = u.name;
    const map = { Chiller: 'chiller', Pump: 'pump', PHX: 'hx', ExpansionTank: 'tank', DryCooler: 'ct', TESTank: 'tes', FreeCoolingHX: 'fchx' };
    Object.values(map).forEach(k => document.getElementById('detail-content-' + k).classList.add('hidden'));
    if (map[u.type]) document.getElementById('detail-content-' + map[u.type]).classList.remove('hidden');
    const sub = {
      Chiller: 'WATER-COOLED CENTRIFUGAL · R-134a · VSD',
      Pump: 'VERTICAL SPLIT-CASE DOUBLE-SUCTION PUMP',
      PHX: 'GASKETED PLATE HEAT EXCHANGER',
      ExpansionTank: 'DIAPHRAGM EXPANSION TANK',
      DryCooler: 'V-TYPE CLOSED-CIRCUIT DRY COOLER',
      TESTank: 'STRATIFIED CHILLED-WATER STORAGE',
      FreeCoolingHX: 'WATERSIDE ECONOMIZER (SERIES)',
    }[u.type] || '';
    document.getElementById('detail-subtitle').innerText = sub;
    if (u.type === 'Chiller') {
      const st = document.getElementById('chiller-load-status');
      if (this.freeCoolingActive) {
        st.className = 'text-amber-400 flex items-center gap-1 font-bold bg-amber-500/10 px-2 py-0.5 rounded text-[9px] border border-amber-500/20';
        st.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span> 停機 / 自然冷卻 (蒸發器僅通水)';
      } else {
        st.className = 'text-sky-300 flex items-center gap-1 font-bold bg-sky-500/10 px-2 py-0.5 rounded text-[9px] border border-sky-500/20';
        st.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse"></span> 負載運轉中';
      }
    }
    if (u.type === 'Pump') this.fillPump(u);
    if (u.type === 'FreeCoolingHX') {
      const b = document.getElementById('fchx-status-badge'), p = document.getElementById('fchx-valve-pct'), bar = document.getElementById('fchx-valve-bar');
      if (this.freeCoolingActive) {
        b.className = 'text-emerald-300 flex items-center gap-1 font-bold bg-emerald-500/10 px-2 py-0.5 rounded text-[9px] border border-emerald-500/20';
        b.innerText = 'ACTIVE (運行中)';
        p.className = 'text-emerald-400 font-bold'; p.innerText = '板換閥 100% / 旁通閥 0%';
        bar.style.width = '100%'; bar.className = 'h-full bg-emerald-500 transition-all duration-500';
      } else {
        b.className = 'text-slate-400 flex items-center gap-1 font-bold bg-slate-800/50 px-2 py-0.5 rounded text-[9px] border border-slate-700';
        b.innerText = 'STANDBY (待命)';
        p.className = 'text-orange-400 font-bold'; p.innerText = '板換閥 0% / 旁通閥 100%';
        bar.style.width = '0%'; bar.className = 'h-full bg-orange-500 transition-all duration-500';
      }
    }
  },
  closeDetail() {
    this.selectedObject = null;
    document.getElementById('hud-detail').classList.remove('active');
  },

  // ── 模式 ──────────────────────────────────────────────
  toggleFreeCooling() {
    this.freeCoolingActive = !this.freeCoolingActive;
    const btn = document.getElementById('btn_free_cooling');
    if (btn) {
      btn.classList.toggle('active', this.freeCoolingActive);
      btn.style.boxShadow = this.freeCoolingActive ? '0 0 15px rgba(34, 197, 94, 0.6)' : '';
      btn.style.borderColor = this.freeCoolingActive ? '#22c55e' : '';
      btn.style.color = this.freeCoolingActive ? '#22c55e' : '';
    }
    this.applySpecToHud();
    this.updateFcSprite();
    this.updateChillerScreen();
    this.updateChillerLeds();
    if (this.selectedObject) this.showDetail(this.selectedObject);
  },
  updateChillerScreen() {
    const tex = this.textures.chillerScreen;
    if (!tex) return;
    const ctx = tex.image.getContext('2d');
    const t = id => document.getElementById(id)?.innerText || '--';
    ctx.fillStyle = '#010c1a'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#0c2d48'; ctx.fillRect(0, 0, 512, 42);
    ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 20px monospace';
    ctx.fillText('● CHILLER CONTROL PANEL', 14, 28);
    ctx.font = 'bold 28px monospace';
    ctx.fillText(`CHWS ${t('hud_val_chws')}  CHWR ${t('hud_val_chwr')}`, 18, 88);
    ctx.fillStyle = '#22c55e';
    ctx.fillText(`CWS  ${t('hud_val_cws')}  CWR  ${t('hud_val_cwr')}`, 18, 132);
    ctx.font = '20px monospace'; ctx.fillStyle = '#e2e8f0';
    if (this.utilityLoss) {
      ctx.fillStyle = '#ef4444'; ctx.font = 'bold 18px monospace';
      ctx.fillText('● SYSTEM FAULT — UTILITY LOSS', 18, 225);
    } else if (this.freeCoolingActive) {
      ctx.fillText('COP --   LOAD 0%   COMP OFF', 18, 178);
      ctx.fillStyle = '#f59e0b'; ctx.font = 'bold 18px monospace';
      ctx.fillText('● FREE COOLING — EVAP FLOW ONLY', 18, 225);
    } else {
      ctx.fillText(`COP ${t('hud_val_cop')}  FLA ${t('hud_val_fla')}%`, 18, 178);
      ctx.fillStyle = '#22c55e'; ctx.font = 'bold 18px monospace';
      ctx.fillText('● COMPRESSOR RUNNING — AUTO', 18, 225);
    }
    tex.needsUpdate = true;
  },
  updateChillerLeds() {
    const set = (l, hex) => l.material.color.setHex(hex).convertSRGBToLinear();
    (this.plant.chillerLeds || []).forEach(g => {
      const on = !this.freeCoolingActive;
      set(g[0], on ? 0x22c55e : 0x1e293b);
      set(g[1], on ? 0x22c55e : 0x1e293b);
      set(g[2], on ? 0xfbbf24 : 0xf97316);
      set(g[3], on ? 0x22c55e : 0x1e293b);
    });
  },
  updateFcSprite() {
    if (!this.fcSprite) return;
    const c = this.fcSprite.material.map.image, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 260, 58);
    const on = this.freeCoolingActive;
    ctx.fillStyle = on ? 'rgba(10,35,10,0.92)' : 'rgba(15,20,25,0.88)';
    ctx.beginPath(); ctx.roundRect(0, 0, 260, 58, 10); ctx.fill();
    ctx.strokeStyle = on ? '#22c55e' : '#64748b'; ctx.lineWidth = on ? 3 : 2; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = on ? '#22c55e' : '#94a3b8'; ctx.font = 'bold 14px monospace';
    ctx.fillText(on ? 'FREE COOLING — RUNNING' : 'FREE COOLING — STANDBY', 130, 19);
    ctx.fillStyle = on ? '#a7f3d0' : '#64748b'; ctx.font = '11px monospace';
    ctx.fillText(on ? 'FC-HX 開 | 旁通閥關 | 冷凝器隔離' : 'FC-HX 隔離 | CHWR 走旁通', 130, 40);
    this.fcSprite.material.map.needsUpdate = true;
  },
  toggleLeftHud() { this.leftHudVisible = !this.leftHudVisible; this.updateHudState(); },
  updateHudState() {
    document.getElementById('hud-left')?.classList.toggle('active', this.leftHudVisible);
    document.getElementById('btn_toggle_hud')?.classList.toggle('active', this.leftHudVisible);
  },
  toggleSimPanel() {
    this.simPanelOpen = !this.simPanelOpen;
    document.getElementById('sim-modal-overlay').classList.toggle('active', this.simPanelOpen);
  },

  // ── 平台耦合 ──────────────────────────────────────────
  applyCoupledData(data) {
    this.utilityLoss = data.mepScenario === 'utilityFail';
    this.coupledLoad = data.whitespaceLoad || PLANT_SPEC.D.opLoadKW;
    if (this.utilityLoss) {
      ['hud_val_cooling', 'hud_val_flow', 'hud_val_cop'].forEach(id => this.setLive(id, '0'));
      this.creepTempToAmbient();
    } else {
      this.applySpecToHud();
    }
  },
  creepTempToAmbient() {
    const creep = (id, target, step) => {
      const el = document.getElementById(id);
      if (!el) return;
      let cur = parseFloat(el.getAttribute('data-base'));
      if (isNaN(cur)) cur = target;
      cur = cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
      el.setAttribute('data-base', cur.toFixed(1));
    };
    creep('hud_val_chws', 30.0, 0.4);
    creep('hud_val_chwr', 30.0, 0.3);
    creep('hud_val_cws', 35.0, 0.2);
    creep('hud_val_cwr', 35.0, 0.2);
  },

  // ── 鏡頭 ──────────────────────────────────────────────
  views: {
    overview: [[-42, 30, -2], [-12, 0, -6]],
    chiller: [[6, 3.8, -8.5], [-1, 1.3, -1]],
    pump: [[-4.6, 2.3, -12.8], [-11, 0.9, -5]],
    hx: [[-11, 3.0, 11.8], [-15.5, 1.4, 6]],
    piping: [[1.5, 3.2, -9.5], [-6.0, 4.4, -1.0]],
    ct: [[6, 16, -6], [-16, 1, -23]],
  },
  setCamera(name) {
    document.querySelectorAll('.btn-tool').forEach(b => { if (b.id.startsWith('cam_')) b.classList.remove('active'); });
    document.getElementById('cam_' + name)?.classList.add('active');
    const v = this.views[name];
    if (v) this.tweenCamera(new THREE.Vector3(...v[0]), new THREE.Vector3(...v[1]));
  },
  tweenCamera(pos, look) {
    if (window.TWEEN) {
      TWEEN.removeAll();
      new TWEEN.Tween(this.camera.position).to(pos, 1200).easing(TWEEN.Easing.Cubic.InOut).start();
      new TWEEN.Tween(this.controls.target).to(look, 1200).easing(TWEEN.Easing.Cubic.InOut).onUpdate(() => this.controls.update()).start();
    } else {
      this.camera.position.copy(pos); this.controls.target.copy(look); this.controls.update();
    }
  },
  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  },
  animate() {
    requestAnimationFrame(() => this.animate());
    if (window.TWEEN) TWEEN.update();
    const live = !this.utilityLoss;
    if (live) {
      const w = this.freeCoolingActive ? 0.07 : 0.11;
      this.plant.rotors.forEach(r => { r.rotation.y += w; });
    }
    this.plant.kit.flowMats.forEach(m => {
      const g = m.userData.flowGroup;
      let on = live;
      if (g === 'cond' || g === 'fcbp') on = on && !this.freeCoolingActive;
      if (g === 'fc') on = on && this.freeCoolingActive;
      if (on) m.map.offset.y -= 0.007;
    });
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  },
};
window.onload = () => APP.init();

// 平台耦合訊息
window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  const msg = event.data;
  if (msg && msg.type === 'coupled_data') APP.applyCoupledData(msg.data);
});
