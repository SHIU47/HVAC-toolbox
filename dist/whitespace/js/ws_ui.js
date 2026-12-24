// 面板 / 視角 / 圖層：數字一律取自 WSEngine
Object.assign(DTC, {
  initEngineUI() {
    const S = this.ws, set = (id, v, j, dec) => { const e = document.getElementById(id); if (e) { e.setAttribute('data-base', v); e.setAttribute('data-var', j); e.innerText = v.toFixed(dec); } };
    set('hud_val_load', S.it, 8, 0); set('hud_val_supply', S.tS, 0.15, 1); set('hud_val_return', S.tR, 0.2, 1); set('hud_val_pue', +S.pue.toFixed(3), 0.002, 2); set('hud_val_flow', +S.flow.toFixed(1), 1, 0);
    const t = (id, s) => { const e = document.getElementById(id); if (e) e.innerText = s; };
    t('hud_split_liq', `${S.qLiq.toFixed(0)} kW`); t('hud_split_air', `${S.qAir.toFixed(0)} kW`);
    const b = document.getElementById('hud_split_bar'); if (b) b.style.width = (S.qLiq / (S.qLiq + S.qAir) * 100) + '%';
    this.updateCduScreen();
    const c = this.textures.fanwallScreen; if (!c) return;                       // 風牆機側螢幕
    const g = c.image.getContext('2d'), f = S.fan; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#06121f'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#0ea5e9'; g.fillRect(0, 0, 512, 34); g.fillStyle = '#fff'; g.font = 'bold 20px monospace'; g.fillText('FAN WALL  AUTO', 12, 24);
    [['DUTY', `${f.kW.toFixed(0)} kW`], ['AIRFLOW', `${(f.cmh / 1000).toFixed(1)}k CMH`], ['SUP/RET', `${f.tS} / ${f.tR} C`], ['CHW', `${f.chwS} / ${f.chwR} C`]].forEach((r, i) => {
      g.fillStyle = '#94a3b8'; g.font = '22px monospace'; g.fillText(r[0], 16, 84 + i * 46); g.fillStyle = '#e2e8f0'; g.font = 'bold 30px monospace'; g.fillText(r[1], 190, 84 + i * 46);
    });
    c.needsUpdate = true;
  },

  showDetail(d) {
    const S = this.ws, $ = id => document.getElementById(id);
    $('hud-detail').classList.add('active'); $('detail-title').innerText = d.name;
    ['Rack', 'CDU', 'Fanwall'].forEach(k => { $('detail-content-' + k.toLowerCase()).style.display = d.type === k ? 'block' : 'none'; });
    const row = (l, v, u, dec = 0, j = 0, cls = 'text-slate-100') => `<div class="flex justify-between items-center py-1 border-b border-slate-800/70"><span class="text-xs text-slate-400">${l}</span><span class="font-mono text-sm ${cls}">${typeof v === 'number' ? (j ? `<span class="live-fix" data-base="${v}" data-var="${j}" data-dec="${dec}">${v.toFixed(dec)}</span>` : v.toFixed(dec)) : v}<span class="text-[10px] text-slate-500 ml-1">${u}</span></span></div>`;
    const bar = (l, p) => `<div class="pt-2"><div class="flex justify-between text-[10px] text-slate-400 mb-1"><span>${l}</span><span>${p.toFixed(0)}%</span></div><div class="w-full bg-slate-800 rounded-full h-1.5"><div class="h-full rounded-full ${p > 95 ? 'bg-amber-500' : 'bg-nv-500'}" style="width:${Math.min(100, p)}%"></div></div></div>`;
    const box = h => `<div class="metric-box bg-slate-900/50">${h}</div>`, B = 'text-sky-300', G = 'text-nv-400', O = 'text-orange-300';
    const o = this.supplyTempOffset || 0, tcs = `${(S.tS + o).toFixed(0)} / ${(S.tR + o).toFixed(0)}`;
    let sub = '', html = '';
    if (d.type === 'Rack') {
      const k = d.kind, e = S[k];
      if (k === 'compute') {
        sub = 'VR200 NVL72 ‧ 18 運算托盤 + 9 NVLink 交換托盤';
        html = box(row('機櫃功率', e.kW, 'kW', 1, 0.8, O) + row('800 VDC 電流', e.amp, 'A', 0, 1) + row('液冷帶走', e.liq, 'kW') + row('散入機房空氣', e.air, 'kW'))
          + box(row('冷卻液供 / 回', tcs, '°C', 0, 0, B) + row('機櫃流量', e.lpm, 'L/min', 0, 1.5) + row('DN50 軟管流速', e.vHose, 'm/s', 2) + row('機櫃壓降（假設）', e.dp, 'kPa') + row('GPU 接面溫度（估算）', e.tj + o, '°C', 1, 0.6, 'text-yellow-300'));
      } else if (k === 'network') {
        sub = 'NETWORK SWITCH ‧ 8 × 2U ‧ 氣冷';
        html = box(row('機櫃功率', e.kW, 'kW', 1, 0.2, O) + row('800 VDC 電流', e.amp, 'A', 1) + row('所需風量', e.cmh, 'CMH', 0, 20) + row('進 / 出風', `${S.fan.tS} / ${S.fan.tR}`, '°C'));
      } else {
        sub = '800 VDC SIDECAR ‧ 8 BBU + 3 超級電容';
        html = box(row('對應運算負載', e.kW, 'kW') + row('滿載放電電流', e.amp, 'A') + row('本體損耗（氣冷）', e.loss, 'kW', 1) + row('平時狀態', '浮充 / 負載平滑', '', 0, 0, G));
      }
    }
    if (d.type === 'CDU') {
      const u = S.cdu; sub = `IN-ROW L/L CDU ‧ 額定 ${WSEngine.D.cdu.ratedKW} kW ‧ 供 ${d.serves}`;
      html = box(row('熱交換量', u.kW, 'kW', 0, 4, O) + row('二次側流量 PG25', u.flow, 'm³/h', 1, 0.4) + row('二次側供 / 回', tcs, '°C', 0, 0, B) + row('供水 / 回水壓力', `${u.pSup.toFixed(2)} / ${u.pRet.toFixed(2)}`, 'bar') + row('DN125 流速', u.v, 'm/s', 2) + bar('容量使用率', u.pct))
        + box(row('一次側供 / 回', `${u.fS} / ${u.fR}`, '°C', 0, 0, 'text-teal-300') + row('一次側流量', u.fFlow, 'm³/h', 1, 0.4) + row('對數平均溫差', u.lmtd, 'K', 1) + row('板熱需求面積', u.areaPhe, 'm²', 1))
        + box(row('泵 P-1 轉速', u.rpm, 'rpm', 0, 6, G) + row('泵 P-2', '備用', '', 0, 0, 'text-amber-300') + row('總揚程', u.dpTot, 'kPa') + row('泵耗電', u.pumpKW, 'kW', 1, 0.05));
    }
    if (d.type === 'Fanwall') {
      const f = S.fan; sub = `冰水風牆 ‧ 16 × EC 風機 ‧ 額定 ${WSEngine.D.fan.ratedKW} kW`;
      html = box(row('冷卻量', f.kW, 'kW', 0, 1, O) + row('送風量', f.cmh, 'CMH', 0, 120) + row('單顆風機', f.perFan, 'CMH', 0, 12) + row('盤管面風速', f.vFace, 'm/s', 2) + row('風機耗電', f.fanKW, 'kW', 1) + row('送 / 回風', `${f.tS} / ${f.tR}`, '°C', 0, 0, B) + bar('容量使用率', f.pct))
        + box(row('冰水供 / 回', `${f.chwS} / ${f.chwR}`, '°C', 0, 0, B) + row('冰水流量', f.chw, 'm³/h', 1, 0.2));
    }
    $('detail-subtitle').innerText = sub; $('detail-content-' + d.type.toLowerCase()).innerHTML = `<div class="space-y-3">${html}</div>`;
    if (window.innerWidth <= 768 && this.leftHudVisible) { this.leftHudVisible = false; this.updateHudState(); }
  },

  setCamera(preset) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), k = Math.max(1, 1.5 / this.camera.aspect);      // 直式畫面自動退後
    let c = {
      overview: [V(-5.0, 5.4, 10.9), V(-1.2, 2.0, 0)], aisle: [V(5.2, 1.65, 4.7), V(-2.6, 1.35, 1.6)], hot_aisle: [V(-3.35, 1.85, 0.12), V(0.4, 1.4, -0.35)],
      rack_close: [V(-0.62, 1.5, 4.5), V(-0.62, 1.25, 1.5)], cdu_close: [V(-6.35, 1.75, 4.35), V(-5.0, 1.2, 1.3)], piping: [V(-7.3, 4.1, 4.4), V(-2.2, 3.0, 0.2)], fanwall_close: [V(3.7, 2.0, 5.4), V(6.6, 1.3, 3.5)],
    }[preset];
    if (!c) return;
    if (this.isExploded) {                                                      // 拆解後設備已往四周外移，機位跟著外移
      const e = { overview: [V(-7.0, 10.5, 18.5), V(0, 2.2, 0)], aisle: [V(6.2, 2.6, 7.3), V(-3.5, 1.6, 3.4)], rack_close: [V(-0.42, 2.6, 7.6), V(-0.42, 1.6, 3.4)],
        cdu_close: [V(-9.2, 2.1, 7.2), V(-7.0, 1.3, 3.0)], piping: [V(-9.7, 5.2, 7.2), V(-2.6, 3.0, 0.4)], fanwall_close: [V(3.6, 2.6, 7.4), V(8.4, 1.5, 5.6)] }[preset];
      if (e) c = e;
    }
    document.querySelectorAll('.btn-tool[id^="cam_"]').forEach(b => b.classList.toggle('active', b.id === 'cam_' + preset));
    if (preset === 'overview') c[0].sub(c[1]).multiplyScalar(k).add(c[1]);
    this.tweenCamera(c[0], c[1]);
  },

  // 機櫃本體掛在 scene 根（拆解邏輯需要），原本「機櫃」圖層按鈕只藏得到標籤
  toggleLayer(name) {
    const l = this.layers[name]; if (!l) return console.warn(`toggleLayer: layer "${name}" 不存在`);
    l.visible = !l.visible; if (name === 'racks' && this.rackBodies) this.rackBodies.forEach(b => { b.visible = l.visible; });
    const b = document.getElementById('btn_layer_' + name); if (b) b.classList.toggle('active', l.visible);
  },
});
setInterval(() => { if (DTC.ws && DTC.supplyTempOffset > 0) DTC.updateCduScreen(); }, 3000);   // 失去散熱時水溫上升，螢幕跟著更新
setInterval(() => document.querySelectorAll('.live-fix').forEach(e => { const b = +e.dataset.base, v = +e.dataset.var; e.innerText = (b + (Math.random() * 2 - 1) * v).toFixed(+e.dataset.dec); }), 1500);
