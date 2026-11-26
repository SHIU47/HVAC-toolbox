// ── 2D 設備圖塊（V1.2 Phase 4）────────────────────────────────────────
// 施工圖式符號：線條為主、填色極淡；線寬以螢幕像素計（不隨縮放變粗細）；
// 文字永遠正向，放得下才放、放不下改直排，再放不下就只在選取／滑過時顯示。
//
// 座標慣例（沿用 objects.js / geom.js）：物件本地座標，寬 w 沿 x、深 d 沿 y，
// 「正面」在 -y（上緣），背面 +y。接管口位置一律由 geom.js objConnectors() 決定，
// 這裡反算回本地座標來畫，不另外寫一份。
//
// 對外：
//   Symbols.has(type)                    這個類型有新圖塊
//   Symbols.body(ctx, o, scale, sel, hov)  在「已平移＋旋轉」的座標系畫本體
//   Symbols.label(ctx, o, scale, sel, hov) 在「只平移、不旋轉」的座標系畫標籤與鎖頭
//   Symbols.colorOf(type)                分類色（小地圖、縮圖共用）
const Symbols = (() => {

  // 分類色：取 VS Code Dark 的語法色，彼此好分辨、在深灰底上不刺眼
  const PAL = {
    it:        '#569CD6',  // IT 機櫃
    air:       '#4EC9B0',  // 空冷末端（CRAH、In-Row、Fanwall）
    liquid:    '#C586C0',  // 液冷（CDU、Sidecar）
    plant:     '#9CDCFE',  // 一次側（冰機、水塔、泵、板換、儲槽）
    elec:      '#DCDCAA',  // 配電（UPS、電池、PDU、匯流排）
    gen:       '#CE9178',  // 發電機、變壓器
    container: '#D7BA7D',  // 貨櫃
    struct:    '#9D9D9D',  // 柱、牆、門
    fire:      '#F48771',  // 消防
  };
  const CONN = { s: '#4FC1FF', r: '#F48771', p: '#DCDCAA' }; // 供水、回水、電力
  const BG = '#121314';    // 文字描邊用（= 畫布底色）

  const CAT = {
    rack: 'it', netrack: 'it',
    crac: 'air', inrow: 'air', fanwall: 'air',
    cdu: 'liquid', sidecar: 'liquid',
    chiller: 'plant', drycooler: 'plant', cooling_tower: 'plant', pump_station: 'plant',
    plate_hex: 'plant', buffer_tank: 'plant', tank: 'plant',
    ups: 'elec', battery: 'elec', pdu: 'elec', busduct: 'elec', cable_tray: 'elec',
    genset: 'gen', transformer: 'gen',
    container20: 'container', container40: 'container',
    pillar: 'struct', wall: 'struct', door: 'struct',
    firecab: 'fire', hot_contain: 'air',
    l2a_cdu: 'liquid', row_manifold: 'liquid', valve: 'struct',
  };

  const colorOf = type => PAL[CAT[type]] || '#8C8C8C';

  // ── 繪圖小工具（單位：px，原點在物件中心）──────────────
  function _alpha(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function _rect(c, x, y, w, h) { c.beginPath(); c.rect(x, y, w, h); }
  function _line(c, pts) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
  function _circle(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); }

  // 外框：淡填色＋實線
  function _frame(P, opts = {}) {
    const { c, w, d, col } = P;
    _rect(c, -w / 2, -d / 2, w, d);
    c.fillStyle = _alpha(col, P.sel ? 0.2 : P.hov ? 0.15 : (opts.fill ?? 0.1));
    c.fill();
    c.strokeStyle = col;
    c.lineWidth = P.sel ? 1.75 : 1.25;
    if (opts.dash) c.setLineDash(opts.dash);
    c.stroke();
    c.setLineDash([]);
  }
  // 細節線條樣式
  function _detail(P, a = 0.75) {
    P.c.strokeStyle = _alpha(P.col, a);
    P.c.fillStyle = _alpha(P.col, a);
    P.c.lineWidth = 1;
  }
  // 正面標記：正面邊緣加粗實線
  function _front(P) {
    const { c, w, d, col } = P;
    c.strokeStyle = col;
    c.lineWidth = 2.5;
    _line(c, [[-w / 2 + 1, -d / 2 + 1.25], [w / 2 - 1, -d / 2 + 1.25]]);
  }
  // 氣流箭頭（往 -y 吹出正面）：在正面外側畫小三角
  function _airOut(P, n) {
    const { c, w, d } = P;
    const s = Math.min(6, Math.max(3, d * 0.12));
    c.fillStyle = _alpha(P.col, 0.9);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + w * (i + 0.5) / n;
      c.beginPath();
      c.moveTo(x - s, -d / 2 - 2); c.lineTo(x + s, -d / 2 - 2); c.lineTo(x, -d / 2 - 2 - s * 1.2);
      c.closePath(); c.fill();
    }
  }
  // 盤管（之字線）
  function _coil(P, x1, x2, y, amp, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([x1 + (x2 - x1) * i / n, y + (i % 2 ? amp : -amp)]);
    _line(P.c, pts);
  }
  // 風扇：圓＋四葉
  function _fan(P, x, y, r) {
    const c = P.c;
    _circle(c, x, y, r); c.stroke();
    if (r < 4) return;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * r * 0.18, y + Math.sin(a) * r * 0.18);
      c.quadraticCurveTo(x + Math.cos(a + 0.5) * r * 0.6, y + Math.sin(a + 0.5) * r * 0.6,
                         x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
      c.stroke();
    }
  }
  // 泵（P&ID 慣例：圓＋三角）
  function _pump(P, x, y, r) {
    const c = P.c;
    _circle(c, x, y, r); c.stroke();
    c.beginPath();
    c.moveTo(x - r * 0.55, y + r * 0.45); c.lineTo(x + r * 0.55, y + r * 0.45); c.lineTo(x, y - r * 0.6);
    c.closePath(); c.stroke();
  }
  // 接管口：geom.js 的世界座標反算回本地 px
  function _connectors(P) {
    if (typeof objConnectors !== 'function') return;
    const { c, o, s } = P;
    const rad = -(o.rot || 0) * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const r = Math.max(1.5, Math.min(3, P.min * 0.06));
    objConnectors(o).forEach(k => {
      if (k.type.startsWith('mep-bus')) return;
      const dx = k.x - o.x, dy = k.y - o.y;
      const lx = (dx * cos - dy * sin) * s, ly = (dx * sin + dy * cos) * s;
      const col = /-s$/.test(k.type) || k.type === 'mep-cw' ? CONN.s : /-r$/.test(k.type) ? CONN.r : CONN.p;
      _circle(c, lx, ly, r);
      c.fillStyle = BG; c.fill();
      c.strokeStyle = col; c.lineWidth = 1.25; c.stroke();
    });
  }

  // ── 各類型本體 ──────────────────────────────────────
  const DRAW = {
    rack(P) {
      const { c, w, d, o } = P;
      _frame(P);
      if (P.min < 8) return;
      _front(P);
      _detail(P, 0.35);
      // 內框（機架立柱）
      const i = Math.min(3, w * 0.08);
      c.strokeRect(-w / 2 + i, -d / 2 + i + 2, w - i * 2, d - i * 2 - 2);
      // 液冷：背側兩條液冷歧管
      if (o.cooling === 'liquid' || o.cooling === 'hybrid') {
        _detail(P, 0.6);
        _line(c, [[-w * 0.15, d * 0.1], [-w * 0.15, d / 2 - i]]);
        _line(c, [[w * 0.15, d * 0.1], [w * 0.15, d / 2 - i]]);
      }
      if (P.min >= 16) _connectors(P);
    },
    netrack(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _front(P);
      _detail(P, 0.4);
      for (let k = 1; k <= 3; k++) { const y = -d / 2 + d * k / 4; _line(c, [[-w / 2 + 3, y], [w / 2 - 3, y]]); }
      if (P.min >= 16) _connectors(P);
    },
    crac(P) {
      const { c, w, d, o } = P;
      if (o.c_type === 'inrow') return DRAW.inrow(P);
      _frame(P);
      if (P.min < 10) return;
      _front(P);
      _detail(P, 0.65);
      _coil(P, -w / 2 + 4, w / 2 - 4, d * 0.22, Math.min(3, d * 0.06), Math.max(6, Math.round(w / 6)));
      const n = Math.max(1, Math.round(w / d));
      const r = Math.min(d * 0.22, w / n * 0.32);
      for (let k = 0; k < n; k++) _fan(P, -w / 2 + w * (k + 0.5) / n, -d * 0.12, r);
      _airOut(P, Math.min(4, n + 1));
      if (P.min >= 16) _connectors(P);
    },
    inrow(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _front(P);
      _detail(P, 0.65);
      _coil(P, -w / 2 + 3, w / 2 - 3, d * 0.25, Math.min(2.5, w * 0.05), Math.max(4, Math.round(w / 5)));
      const r = Math.min(w * 0.3, d * 0.16);
      _fan(P, 0, -d * 0.18, r);
      _airOut(P, 1);
      if (P.min >= 16) _connectors(P);
    },
    fanwall(P) {
      const { w, d } = P;
      _frame(P);
      if (P.min < 6) return;
      _front(P);
      _detail(P, 0.7);
      const n = Math.max(1, Math.round(w / Math.max(d, 1)));
      const r = Math.min(d * 0.36, w / n * 0.4);
      for (let k = 0; k < n; k++) _fan(P, -w / 2 + w * (k + 0.5) / n, d * 0.04, r);
      _airOut(P, n);
      if (P.min >= 16) _connectors(P);
    },
    sidecar(P) {
      const { w, d } = P;
      _frame(P);
      if (P.min < 5) return;
      _detail(P, 0.65);
      const pts = [], n = Math.max(4, Math.round(d / 6));
      for (let k = 0; k <= n; k++) pts.push([(k % 2 ? 1 : -1) * w * 0.28, -d / 2 + 3 + (d - 6) * k / n]);
      _line(P.c, pts);
    },
    cdu(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 10) return;
      _front(P);
      _detail(P, 0.7);
      // 板換（兩個相對三角＝熱交換器符號）
      const hx = Math.min(w, d) * 0.22, cy = -d * 0.12;
      c.beginPath();
      c.moveTo(-hx, cy - hx); c.lineTo(hx, cy - hx); c.lineTo(-hx, cy + hx); c.lineTo(hx, cy + hx);
      c.stroke();
      _rect(c, -hx, cy - hx, hx * 2, hx * 2); c.stroke();
      // 泵
      _pump(P, 0, d * 0.28, Math.min(w, d) * 0.14);
      if (P.min >= 16) _connectors(P);
    },
    chiller(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.6);
      // 蒸發器／冷凝器兩支筒身
      const bh = d * 0.22, bx = w * 0.4;
      [-d * 0.2, d * 0.2].forEach(y => {
        c.beginPath();
        c.roundRect ? c.roundRect(-bx, y - bh / 2, bx * 2, bh, bh / 2) : c.rect(-bx, y - bh / 2, bx * 2, bh);
        c.stroke();
      });
      // 壓縮機
      _circle(c, w * 0.32, 0, Math.min(d * 0.12, w * 0.06)); c.stroke();
      _circle(c, -w * 0.32, 0, Math.min(d * 0.12, w * 0.06)); c.stroke();
      if (P.min >= 14) _connectors(P);
    },
    drycooler(P) {
      const { w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.6);
      const rows = d > w * 0.35 ? 2 : 1;
      const n = Math.max(1, Math.round(w / (d / rows)));
      const r = Math.min(d / rows * 0.38, w / n * 0.4);
      for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++)
        _fan(P, -w / 2 + w * (k + 0.5) / n, -d / 2 + d * (j + 0.5) / rows, r);
      if (P.min >= 14) _connectors(P);
    },
    cooling_tower(P) {
      const { c, w, d, o } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.7);
      const n = Math.max(1, Math.round(Math.max(w, d) / Math.min(w, d)));
      const along = w >= d;
      for (let k = 0; k < n; k++) {
        const x = along ? -w / 2 + w * (k + 0.5) / n : 0;
        const y = along ? 0 : -d / 2 + d * (k + 0.5) / n;
        const r = (along ? Math.min(d, w / n) : Math.min(w, d / n)) * 0.38;
        _fan(P, x, y, r);
        _circle(c, x, y, r * 1.15); c.stroke(); // 風筒
        if (k > 0) _line(c, along ? [[-w / 2 + w * k / n, -d / 2], [-w / 2 + w * k / n, d / 2]] : [[-w / 2, -d / 2 + d * k / n], [w / 2, -d / 2 + d * k / n]]);
      }
      if (o.c_type === 'closed') {  // 閉式：外框內加一道盤管線
        _detail(P, 0.4);
        c.strokeRect(-w / 2 + 3, -d / 2 + 3, w - 6, d - 6);
      }
    },
    pump_station(P) {
      const { w, d, o } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.75);
      const n = Math.max(1, Math.min(6, o.pumps || 1));
      const along = w >= d;
      for (let k = 0; k < n; k++) {
        const x = along ? -w / 2 + w * (k + 0.5) / n : 0;
        const y = along ? 0 : -d / 2 + d * (k + 0.5) / n;
        _pump(P, x, y, Math.min(along ? w / n : w, along ? d : d / n) * 0.3);
      }
    },
    plate_hex(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.55);
      const n = Math.max(3, Math.min(14, Math.round(d / 5)));
      for (let k = 1; k < n; k++) { const y = -d / 2 + d * k / n; _line(c, [[-w * 0.3, y], [w * 0.3, y]]); }
      // 四個管口
      const r = Math.max(1.5, Math.min(3, w * 0.05));
      [[-w * 0.3, -d / 2, CONN.s], [w * 0.3, -d / 2, CONN.r], [-w * 0.3, d / 2, CONN.s], [w * 0.3, d / 2, CONN.r]].forEach(([x, y, col]) => {
        _circle(c, x, y, r); c.fillStyle = BG; c.fill(); c.strokeStyle = col; c.stroke();
      });
    },
    buffer_tank(P) { DRAW.tank(P); },
    tank(P) {
      const { c, w, d } = P;
      const round = Math.abs(w - d) < Math.max(w, d) * 0.15;
      if (round) {
        _circle(c, 0, 0, Math.min(w, d) / 2);
        c.fillStyle = _alpha(P.col, P.sel ? 0.2 : 0.1); c.fill();
        c.strokeStyle = P.col; c.lineWidth = P.sel ? 1.75 : 1.25; c.stroke();
        if (P.min < 10) return;
        _detail(P, 0.45);
        _circle(c, 0, 0, Math.min(w, d) * 0.38); c.stroke();
        _line(c, [[-3, 0], [3, 0]]); _line(c, [[0, -3], [0, 3]]);
      } else {
        _frame(P);
        if (P.min < 10) return;
        _detail(P, 0.45);
        const r = Math.min(w, d) / 2;
        c.beginPath();
        c.roundRect ? c.roundRect(-w / 2 + 3, -d / 2 + 3, w - 6, d - 6, r) : c.rect(-w / 2 + 3, -d / 2 + 3, w - 6, d - 6);
        c.stroke();
      }
    },
    ups(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 10) return;
      _detail(P, 0.7);
      _line(c, [[-w / 2, d / 2], [w / 2, -d / 2]]); // 對角線：交直流轉換
      const s = Math.min(w, d) * 0.16;
      // 左上 ~（交流）、右下 =（直流）
      c.beginPath();
      c.moveTo(-w / 4 - s, -d / 4);
      c.bezierCurveTo(-w / 4 - s / 2, -d / 4 - s * 0.8, -w / 4 + s / 2, -d / 4 + s * 0.8, -w / 4 + s, -d / 4);
      c.stroke();
      _line(c, [[w / 4 - s, d / 4 - s * 0.25], [w / 4 + s, d / 4 - s * 0.25]]);
      _line(c, [[w / 4 - s, d / 4 + s * 0.25], [w / 4 + s, d / 4 + s * 0.25]]);
    },
    battery(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.6);
      const n = Math.max(2, Math.min(8, Math.round(d / 8)));
      for (let k = 0; k < n; k++) {
        const y = -d / 2 + d * (k + 0.5) / n;
        _line(c, [[-w * 0.3, y - 1.5], [w * 0.3, y - 1.5]]);
        _line(c, [[-w * 0.15, y + 1.5], [w * 0.15, y + 1.5]]);
      }
    },
    pdu(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 6) return;
      // 配電盤慣例：半邊塗實
      c.beginPath();
      c.moveTo(-w / 2, -d / 2); c.lineTo(w / 2, -d / 2); c.lineTo(-w / 2, d / 2); c.closePath();
      c.fillStyle = _alpha(P.col, 0.45); c.fill();
    },
    busduct(P) {
      const { c, w, d } = P;
      _frame(P, { fill: 0.06 });
      if (P.min < 3) return;
      _detail(P, 0.7);
      c.setLineDash([6, 3]);
      _line(c, [[-w / 2 + 2, 0], [w / 2 - 2, 0]]);
      c.setLineDash([]);
    },
    cable_tray(P) {
      const { c, w, d } = P;
      const bw = Math.max(w, 28), bd = Math.max(d, 10);
      _detail(P, 0.9);
      _line(c, [[-bw / 2, -bd / 2], [bw / 2, -bd / 2]]);
      _line(c, [[-bw / 2,  bd / 2], [bw / 2,  bd / 2]]);
      const n = 4;
      for (let i = 1; i < n; i++) {
        const x = -bw / 2 + (bw / n) * i;
        _line(c, [[x, -bd / 2], [x, bd / 2]]);
      }
    },
    genset(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 10) return;
      _detail(P, 0.7);
      const r = Math.min(d * 0.3, w * 0.15);
      _circle(c, -w * 0.25, 0, r); c.stroke();
      c.font = `${Math.max(8, r * 1.1)}px "Segoe UI", sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('G', -w * 0.25, 0.5);
      // 引擎本體
      c.strokeRect(w * 0.02, -d * 0.3, w * 0.4, d * 0.6);
    },
    transformer(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 10) return;
      _detail(P, 0.75);
      const r = Math.min(w, d) * 0.22;
      _circle(c, -r * 0.6, 0, r); c.stroke();
      _circle(c, r * 0.6, 0, r); c.stroke();
    },
    firecab(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _detail(P, 0.6);
      const n = Math.max(1, Math.min(4, Math.round(w / d * 2)));
      const r = Math.min(d * 0.3, w / n * 0.35);
      for (let k = 0; k < n; k++) { _circle(c, -w / 2 + w * (k + 0.5) / n, 0, r); c.stroke(); }
    },
    container20(P) { DRAW.container40(P); },
    container40(P) {
      const { c, w, d, s } = P;
      // 外殼：雙線（壁厚示意，至少 2px），只淡淡鋪底，內部設備要看得到
      _rect(c, -w / 2, -d / 2, w, d);
      c.fillStyle = _alpha(P.col, P.sel ? 0.1 : 0.04); c.fill();
      c.strokeStyle = P.col; c.lineWidth = P.sel ? 1.75 : 1.25; c.stroke();
      const t = Math.max(2, 60 * s);
      if (P.min > 12) {
        _detail(P, 0.5);
        c.strokeRect(-w / 2 + t, -d / 2 + t, w - t * 2, d - t * 2);
        // 門端（+x 端）：加粗端線＋兩扇門的分隔短線（不畫外開弧線，避免超出外框）
        c.strokeStyle = P.col; c.lineWidth = 2.5;
        _line(c, [[w / 2 - 1, -d / 2 + t], [w / 2 - 1, d / 2 - t]]);
        c.lineWidth = 1;
        _line(c, [[w / 2 - t * 2.5, 0], [w / 2, 0]]);
      }
    },
    pillar(P) {
      const { c, w, d } = P;
      _rect(c, -w / 2, -d / 2, w, d);
      c.fillStyle = _alpha(P.col, 0.35); c.fill();
      c.strokeStyle = P.col; c.lineWidth = 1.25; c.stroke();
      _detail(P, 0.6);
      _line(c, [[-w / 2, -d / 2], [w / 2, d / 2]]);
      _line(c, [[w / 2, -d / 2], [-w / 2, d / 2]]);
    },
    wall(P) {
      const { c, w, d } = P;
      _rect(c, -w / 2, -d / 2, w, d);
      c.fillStyle = _alpha(P.col, 0.25); c.fill();
      c.save(); c.clip();
      _detail(P, 0.45);
      for (let x = -w / 2 - d; x < w / 2 + d; x += 6) _line(c, [[x, d / 2], [x + d, -d / 2]]);
      c.restore();
      c.strokeStyle = P.col; c.lineWidth = 1.25; _rect(c, -w / 2, -d / 2, w, d); c.stroke();
    },
    door(P) {
      const { c, w, d, o } = P;
      c.strokeStyle = P.col; c.lineWidth = P.sel ? 1.75 : 1.25;
      _line(c, [[-w / 2, -d / 2], [-w / 2, d / 2]]);
      _line(c, [[w / 2, -d / 2], [w / 2, d / 2]]);
      const dir = (o.swing === 'out') ? -1 : 1;
      _line(c, [[-w / 2, 0], [-w / 2, dir * w]]);
      _detail(P, 0.55);
      c.setLineDash([3, 2]);
      c.beginPath();
      c.arc(-w / 2, 0, Math.abs(w), 0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, dir < 0);
      c.stroke();
      c.setLineDash([]);
    },
    row_manifold(P) {
      const { c, w, d, o } = P;
      _frame(P, { fill: 0.03, dash: [4, 3] });
      const t = Math.max(1.5, Math.min(4, (o.diamMm || 100) * P.s));
      const yS = -d / 4, yR = d / 4;
      c.lineCap = 'round';
      c.strokeStyle = CONN.s; c.lineWidth = t; _line(c, [[-w / 2 + 2, yS], [w / 2 - 2, yS]]);
      c.strokeStyle = CONN.r; c.lineWidth = t; _line(c, [[-w / 2 + 2, yR], [w / 2 - 2, yR]]);
      if (P.min < 4) return;
      const n = Math.max(1, Math.min(40, Math.round(o.ports || 8)));
      c.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + w * (i + 0.5) / n;
        c.strokeStyle = CONN.s; _line(c, [[x, yS], [x, -d / 2]]);
        c.strokeStyle = CONN.r; _line(c, [[x, yR], [x, d / 2]]);
      }
    },
    l2a_cdu(P) {
      const { c, w, d } = P;
      _frame(P);
      if (P.min < 8) return;
      _front(P);
      _detail(P, 0.65);
      // 液對氣：上半盤管、下半風扇，正面出風
      _coil(P, -w / 2 + 3, w / 2 - 3, -d * 0.15, Math.min(2.5, w * 0.05), Math.max(4, Math.round(w / 5)));
      _fan(P, 0, d * 0.2, Math.min(w * 0.3, d * 0.16));
      _airOut(P, 1);
      if (P.min >= 14) _connectors(P);
    },
    valve(P) {
      const { c, w, d, o } = P;
      const t = o.valveType || 'isolation';
      const hw = w / 2, hd = Math.min(d / 2, w * 0.3);
      c.strokeStyle = P.col; c.fillStyle = _alpha(P.col, 0.15); c.lineWidth = P.sel ? 1.75 : 1.25;
      // 管線進出
      _line(c, [[-hw, 0], [-hw * 0.6, 0]]); _line(c, [[hw * 0.6, 0], [hw, 0]]);
      const bow = (filledRight) => { // 閥體：兩個相對三角（P&ID 慣例）
        c.beginPath(); c.moveTo(-hw * 0.6, -hd); c.lineTo(0, 0); c.lineTo(-hw * 0.6, hd); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(hw * 0.6, -hd); c.lineTo(0, 0); c.lineTo(hw * 0.6, hd); c.closePath();
        if (filledRight) { c.fillStyle = _alpha(P.col, 0.7); c.fill(); c.fillStyle = _alpha(P.col, 0.15); } else c.fill();
        c.stroke();
      };
      if (t === 'isolation') bow(false);
      else if (t === 'check') bow(true);
      else if (t === 'control') {
        bow(false);
        _line(c, [[0, 0], [0, -hd * 1.6]]);
        c.beginPath(); c.arc(0, -hd * 1.6 - hd * 0.5, hd * 0.5, Math.PI, 0); c.closePath(); c.stroke(); // 致動器
      } else if (t === 'strainer') {
        _rect(c, -hw * 0.6, -hd, hw * 1.2, hd * 2); c.fill(); c.stroke();
        _line(c, [[-hw * 0.6, hd], [hw * 0.6, -hd]]);
      } else if (t === 'flowmeter') {
        _circle(c, 0, 0, Math.min(hw * 0.6, hd * 1.1)); c.fill(); c.stroke();
        if (P.min >= 10) {
          c.font = `${Math.max(7, hd)}px "Segoe UI", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillStyle = P.col; c.fillText('F', 0, 0.5);
        }
      }
    },
    hot_contain(P) {
      const { c, w, d, o } = P;
      const hot = o.c_type !== 'cold';
      const col = hot ? '#F48771' : '#4FC1FF';
      _rect(c, -w / 2, -d / 2, w, d);
      c.fillStyle = _alpha(col, P.sel ? 0.14 : 0.06); c.fill();
      c.strokeStyle = _alpha(col, 0.8); c.lineWidth = P.sel ? 1.75 : 1.25;
      c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
    },
  };

  function has(type) { return !!DRAW[type]; }

  function body(ctx, o, scale, sel, hov) {
    const w = (o.w || 0) * scale, d = (o.d || 0) * scale;
    const P = { c: ctx, o, s: scale, w, d, min: Math.min(w, d), sel, hov, col: colorOf(o.type) };
    ctx.save();
    ctx.lineJoin = 'round';
    DRAW[o.type](P);
    ctx.restore();
  }

  // ── 標籤（不旋轉）──────────────────────────────────
  const _SUB = {
    rack: o => (typeof rackKw === 'function' ? rackKw(o) : o.kw) + ' kW',
    cdu: o => o.kw ? `${o.kw} kW` : '',
    crac: o => o.kw ? `${o.kw} kW` : '',
    inrow: o => o.kw ? `${o.kw} kW` : '',
    fanwall: o => o.kw ? `${o.kw} kW` : '',
    chiller: o => o.kw ? `${o.kw} kW` : '',
    ups: o => o.kva ? `${o.kva} kVA` : '',
    l2a_cdu: o => o.kw ? `${o.kw} kW` : '未填容量',
    row_manifold: o => `Ø${o.diamMm || 100} · ${o.ports || 8} 組`,
    valve: o => `Ø${o.diamMm || 100}`,
  };

  function _aabbPx(o, scale) {
    const r = (o.rot || 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    const w = (o.w || 0) * scale, d = (o.d || 0) * scale;
    return { w: w * c + d * s, h: w * s + d * c };
  }

  function _text(ctx, txt, x, y, size, color, weight = 400) {
    ctx.font = `${weight} ${size}px "Segoe UI", "Microsoft JhengHei UI", sans-serif`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = BG;
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = color;
    ctx.fillText(txt, x, y);
  }

  function label(ctx, o, scale, sel, hov) {
    if (!DRAW[o.type]) return;
    const txt = o.label || '';
    const box = _aabbPx(o, scale);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if ((o.type === 'valve' || o.type === 'row_manifold') && txt) {
      // 細小的管件：標籤放外側（閥件在下方、歧管在上方），不壓住符號
      if (box.w >= 10 || sel || hov) {
        const below = o.type === 'valve';
        ctx.textBaseline = below ? 'top' : 'bottom';
        _text(ctx, txt, 0, below ? box.h / 2 + 3 : -box.h / 2 - 3, 10, '#BFBFBF');
      }
    } else if (o.type === 'container20' || o.type === 'container40') {
      // 貨櫃名稱放在外框上緣外側，不壓到內部設備
      if (txt && box.w > 30) {
        ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        _text(ctx, txt, -box.w / 2, -box.h / 2 - 3, 11, colorOf(o.type), 600);
      }
    } else if (txt) {
      const sub = _SUB[o.type] ? _SUB[o.type](o) : '';
      ctx.font = '400 11px "Segoe UI", sans-serif';
      const tw = ctx.measureText(txt).width;
      const fitsH = tw + 6 <= box.w && box.h >= 14;
      const fitsV = !fitsH && tw + 6 <= box.h && box.w >= 13;
      const showSub = sub && box.h >= 34 && fitsH;
      if (fitsH) {
        _text(ctx, txt, 0, showSub ? -6 : 0, 11, '#D4D4D4');
        if (showSub) _text(ctx, sub, 0, 8, 10, '#9D9D9D');
      } else if (fitsV) {
        ctx.rotate(-Math.PI / 2); // CAD 慣例：直排文字由下往上讀
        _text(ctx, txt, 0, 0, 11, '#D4D4D4');
        ctx.rotate(Math.PI / 2);
      } else if (sel || hov) {
        // 放不下：只在選取／滑過時，在上方顯示
        ctx.textBaseline = 'bottom';
        _text(ctx, sub ? `${txt} · ${sub}` : txt, 0, -box.h / 2 - 4, 11, '#E6E6E6');
      }
    }

    // 鎖頭（右上角，不隨物件旋轉）
    if (typeof isObjectLocked === 'function' ? isObjectLocked(o) : o.locked) {
      const x = box.w / 2 - 1, y = -box.h / 2 + 1;
      ctx.translate(x, y);
      ctx.fillStyle = BG; ctx.strokeStyle = '#E0B97F'; ctx.lineWidth = 1.25;
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -1.5, 2.2, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#E0B97F'; ctx.fillRect(-3, -1.2, 6, 4.4);
    }
    ctx.restore();
  }

  return { has, body, label, colorOf, PAL };
})();
