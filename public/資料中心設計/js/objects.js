// ── 設備物件定義 ───────────────────────────────────────────────────────
// 所有 draw2d 符號都在局部座標系 (0,0) 進行繪製，朝向為 0° (朝上/北)
// 呼叫前 ctx 已進行 translate(o.x * scale, o.y * scale) 與 rotate(rotRad)

// room 類型的顏色/標籤對照（R2）：objects.js/render3d.js/layout2d.js（房間統計
// Modal）/export.js（房間明細表）共用同一份，避免四處各自維護一份色碼。
const ROOM_TYPE_LABELS = {
  whitespace: '白區', electrical: '電力室', battery: '電池室',
  mechanical: '機械室', corridor: '走廊', office: '辦公', storage: '儲藏',
};
const ROOM_TYPE_COLORS = {
  whitespace: '#3b82f6', electrical: '#f97316', battery: '#eab308',
  mechanical: '#06b6d4', corridor: '#64748b', office: '#22c55e', storage: '#a855f7',
};

// chiller 冷卻型式的典型尺寸＋COP（R3-1）。createObject() 用它在建立時就
// 套用正確的值（例如範本/AI Layout 直接指定 coolType 時），layout2d.js 的
// _applyPropMutation() 用同一份在使用者切換屬性面板的下拉選單時級聯覆寫，
// 避免兩處各自維護一份容易兜不起來的複本。
const CHILLER_COOLTYPE_DEFAULTS = {
  aircooled:   { w: 6000, d: 2200, h: 2500, cop: 3.0 },
  watercooled: { w: 3000, d: 1500, h: 2200, cop: 5.5 },
};

const OBJ_TYPES = {

  // ── 機架 Server Rack ──────────────────────────────
  rack: {
    label: '機架 Rack',
    icon: 'ph-stack',
    color: '#3b82f6',
    category: 'it',
    defaultW: 600,
    defaultD: 1200,
    defaultH: 2000,
    props: [
      { key: 'preset',  label: '預設規格 Preset', type: 'select', default: 'custom',
        options: RACK_PRESETS.map(p => ({ v: p.key, l: p.label })) },
      { key: 'label',   label: '標籤',        type: 'text',   default: 'R-01' },
      { key: 'kw',      label: '功率 (kW)',    type: 'number', default: 10,  min: 1,   max: 500,  step: 1 },
      { key: 'u',       label: '機架高度 (U)', type: 'number', default: 42,  min: 12,  max: 52,   step: 1 },
      { key: 'cooling', label: '冷卻方式',     type: 'select', default: 'air',
        options: [{ v:'air', l:'氣冷' }, { v:'liquid', l:'液冷' }, { v:'hybrid', l:'混合' }] },
      // 液冷比例：進 CDU 的熱占機櫃功率的百分比，其餘散到機房空氣。
      // 換冷卻方式或 preset 時自動帶 assumptions.js 的預設值；氣冷機櫃一律視為 0。
      { key: 'liquidPct', label: '液冷比例 (%)', type: 'number', default: 0, min: 0, max: 100, step: 1 },
      { key: 'weightKg', label: '滿載重量 (kg)', type: 'number', default: 600, min: 50, max: 3000, step: 10 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : (isHov ? 0.95 : 0.85);
      
      // 依冷卻方式或自訂顏色設定背景色
      ctx.fillStyle   = o.color || (o.cooling === 'liquid' ? '#1d4ed8' : o.cooling === 'hybrid' ? '#312e81' : '#1e3a5f');
      ctx.strokeStyle = isSel ? '#93c5fd' : '#3b82f6';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      // 主體
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      // 前面板發光指示條（短邊頂端）
      const frontH = Math.min(4, d * 0.08);
      ctx.fillStyle = o.cooling === 'liquid' ? '#00aaff' : '#3b82f6';
      ctx.fillRect(- w/2 + 2, - d/2 + 2, w - 4, frontH);
      
      // 伺服器刀片層列 (細節線)
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)';
      ctx.lineWidth = 0.5;
      const rowSpacing = d * 0.12;
      for (let y = -d/2 + frontH + 4; y < d/2 - 4; y += rowSpacing) {
        ctx.beginPath();
        ctx.moveTo(-w/2 + 4, y);
        ctx.lineTo(w/2 - 4, y);
        ctx.stroke();
      }

      // 標籤
      if (w > 14 && d > 14) {
        ctx.fillStyle = '#93c5fd';
        ctx.font = `bold ${Math.max(7, Math.min(10, w * 0.16))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.label || 'RACK', 0, - d * 0.15);
        
        ctx.font = `${Math.max(6, Math.min(8, w * 0.13))}px monospace`;
        ctx.fillStyle = '#60a5fa';
        ctx.fillText(`${rackKw(o)}kW`, 0, d * 0.22);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── CRAC/CRAH 空冷冷卻單元 ────────────────────────
  crac: {
    label: 'CRAC/CRAH',
    icon: 'ph-wind',
    color: '#06b6d4',
    category: 'cooling',
    defaultW: 1800,
    defaultD: 1000,
    defaultH: 2000,
    props: [
      { key: 'label',   label: '標籤',          type: 'text',   default: 'CRAC-01' },
      { key: 'h',       label: '設備高度 (mm)', type: 'number', default: 2000, min: 1000, max: 4000, step: 100 },
      { key: 'c_type',  label: '類型',          type: 'select', default: 'crah', // key 用 c_type，避免覆蓋 obj.type（同 hot_contain 的修正）
        options: [{ v:'crac', l:'CRAC' }, { v:'crah', l:'CRAH' }, { v:'inrow', l:'In-Row' }] },
      { key: 'kw',      label: '冷卻容量 (kW)', type: 'number', default: 100,  min: 5,   max: 500,   step: 5 },
      { key: 'airflow', label: '風量 (CMH)',     type: 'number', default: 20000, min: 500, max: 50000, step: 500 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#0c3b47';
      ctx.strokeStyle = isSel ? '#22d3ee' : '#06b6d4';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      // 風扇圓圈
      const r = Math.min(w, d) * 0.26;
      ctx.strokeStyle = '#06b6d4'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, - r); ctx.lineTo(0, r); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(- r, 0); ctx.lineTo(r, 0); ctx.stroke();
      
      // 進/出風氣流指示箭頭 (指向前方出風)
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(0, d/2 - 2);
      ctx.lineTo(-4, d/2 - 9);
      ctx.lineTo(4, d/2 - 9);
      ctx.closePath();
      ctx.fill();
      
      if (w > 14) {
        ctx.fillStyle = '#67e8f9';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.13))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'CRAC', 0, d/2 - 12);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── CDU 液冷分配單元 ──────────────────────────────
  cdu: {
    label: 'CDU 液冷分配',
    icon: 'ph-drop',
    color: '#8b5cf6',
    category: 'cooling',
    defaultW: 800,
    defaultD: 1100,
    defaultH: 2000,
    props: [
      { key: 'label',   label: '標籤',          type: 'text',   default: 'CDU-01' },
      { key: 'h',       label: '設備高度 (mm)', type: 'number', default: 2000, min: 500, max: 5000, step: 100 },
      { key: 'kw',      label: '額定容量 (kW)', type: 'number', default: 800,  min: 50, max: 5000, step: 50 },
      { key: 'coolant', label: '冷卻液',        type: 'select', default: 'pg25',
        options: [{ v:'water', l:'純水' }, { v:'pg25', l:'PG25%' }, { v:'pg30', l:'PG30%' }] },
      { key: 'supplyT', label: '供水溫度 (°C)', type: 'number', default: 45, min: 15, max: 60, step: 0.5 },
      { key: 'returnT', label: '回水溫度 (°C)', type: 'number', default: 55, min: 20, max: 80, step: 0.5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#2e1065';
      ctx.strokeStyle = isSel ? '#c084fc' : '#8b5cf6';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      // 板式換熱器格線 (內部細節)
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.25)';
      ctx.lineWidth = 1;
      for (let i = -w/2 + 6; i < w/2 - 6; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, -d/2 + 6);
        ctx.lineTo(i, -d/6);
        ctx.stroke();
      }

      // 水滴圖示
      const r2 = Math.min(w, d) * 0.16;
      ctx.fillStyle = '#a78bfa';
      ctx.beginPath(); ctx.arc(0, d * 0.18, r2, 0, Math.PI * 2); ctx.fill();
      
      if (w > 14) {
        ctx.fillStyle = '#c084fc';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.13))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'CDU', 0, d/2 - 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── In-Row Cooling 列間空調 ──────────────────────────
  inrow: {
    label: 'In-Row 列間空調',
    icon: 'ph-thermometer-cold',
    color: '#0ea5e9',
    category: 'cooling',
    defaultW: 600,    // 寬度 600mm，一樣智標寬度
    defaultD: 1200,   // 深度 1200mm，匹配標準機架深度
    defaultH: 2000,
    props: [
      { key: 'label',       label: '標籤',            type: 'text',   default: 'IRC-01' },
      { key: 'h',           label: '設備高度 (mm)',    type: 'number', default: 2000, min: 500, max: 3000, step: 100 },
      { key: 'kw',          label: '冷卻容量 (kW)',    type: 'number', default: 30, min: 5, max: 200, step: 5 },
      { key: 'airflow',     label: '風量 (CMH)',       type: 'number', default: 6000, min: 500, max: 30000, step: 500 },
      { key: 'coolantType', label: '冷卻方式',        type: 'select', default: 'air',
        options: [
          { v: 'air',   l: '風冷 (Air)' },
          { v: 'water', l: '水冷 (Chilled Water)' },
          { v: 'ref',   l: '直接膨脹 (DX Ref)' },
        ] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const accentColor = '#0ea5e9';
      ctx.globalAlpha = isSel ? 1.0 : 0.88;

      // 主體背景
      ctx.fillStyle = '#082030';
      ctx.strokeStyle = isSel ? '#38bdf8' : accentColor;
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.fill();
      ctx.stroke();

      // 變流片示意（水平細紋）
      ctx.strokeStyle = 'rgba(14,165,233,0.4)';
      ctx.lineWidth = 0.6;
      const stripeStep = Math.max(3, d * 0.08);
      for (let y = -d / 2 + stripeStep; y < d / 2 - 1; y += stripeStep) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 2, y);
        ctx.lineTo(w / 2 - 2, y);
        ctx.stroke();
      }

      // 冷卻圖示：中央雪花形
      const cr = Math.min(w, d) * 0.18;
      ctx.strokeStyle = isSel ? '#7dd3fc' : '#38bdf8';
      ctx.lineWidth = 1.2;
      const cx2 = 0, cy2 = 0;
      // 雪花主軸
      for (let a = 0; a < Math.PI; a += Math.PI / 3) {
        ctx.beginPath();
        ctx.moveTo(cx2 + Math.cos(a) * cr, cy2 + Math.sin(a) * cr);
        ctx.lineTo(cx2 - Math.cos(a) * cr, cy2 - Math.sin(a) * cr);
        ctx.stroke();
      }
      // 雪花支桩
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 3) {
        const bx = cx2 + Math.cos(a) * cr * 0.5;
        const by = cy2 + Math.sin(a) * cr * 0.5;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(a + Math.PI / 4) * cr * 0.3, by + Math.sin(a + Math.PI / 4) * cr * 0.3);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + Math.cos(a - Math.PI / 4) * cr * 0.3, by + Math.sin(a - Math.PI / 4) * cr * 0.3);
        ctx.stroke();
      }

      // 出風氣流算頭（頂部）
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(0, -d / 2 + 3);
      ctx.lineTo(-4, -d / 2 + 10);
      ctx.lineTo(4, -d / 2 + 10);
      ctx.closePath();
      ctx.fill();

      // 標籤
      if (w > 10) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = `bold ${Math.max(6, Math.min(9, d * 0.1))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'IRC', 0, d / 2 - 2);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── Fanwall 氣冷牆（AIDC 主流氣冷方案） ─────────────
  fanwall: {
    label: 'Fanwall',
    icon: 'ph-fan',
    color: '#0891b2',
    category: 'cooling',
    defaultW: 2400,
    defaultD: 600,
    defaultH: 2800,
    props: [
      { key: 'label',      label: '標籤',           type: 'text',   default: 'FW-01' },
      { key: 'h',          label: '設備高度 (mm)',   type: 'number', default: 2800, min: 500, max: 5000, step: 100 },
      { key: 'kw',         label: '冷卻容量 (kW)',  type: 'number', default: 150,  min: 10,  max: 1000,  step: 10 },
      { key: 'airflow',    label: '風量 (CMH)',     type: 'number', default: 30000, min: 1000, max: 100000, step: 1000 },
      { key: 'redundancy', label: '台數配置',       type: 'text',   default: 'N+1' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#083344';
      ctx.strokeStyle = isSel ? '#22d3ee' : '#0891b2';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 風扇陣列符號（沿長邊排列的圓圈網）
      const fanR = Math.min(d * 0.32, w * 0.09);
      const nFans = Math.max(2, Math.round(w / (fanR * 2.6)));
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1;
      for (let i = 0; i < nFans; i++) {
        const fx = - w/2 + (i + 0.5) * (w / nFans);
        ctx.beginPath(); ctx.arc(fx, 0, fanR, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx - fanR * 0.7, 0); ctx.lineTo(fx + fanR * 0.7, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx, - fanR * 0.7); ctx.lineTo(fx, fanR * 0.7); ctx.stroke();
      }

      if (w > 14) {
        ctx.fillStyle = '#67e8f9';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.22))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'FW', 0, d/2 - 3);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── Sidecar / RDHx（貼附機架側面的液冷後門）───────
  sidecar: {
    label: 'Sidecar RDHx',
    icon: 'ph-sidebar',
    color: '#0d9488',
    category: 'cooling',
    defaultW: 300,
    defaultD: 1200,
    defaultH: 2000,
    props: [
      { key: 'label', label: '標籤',          type: 'text',   default: 'SC-01' },
      { key: 'h',     label: '設備高度 (mm)', type: 'number', default: 2000, min: 500, max: 5000, step: 100 },
      { key: 'kw',    label: '冷卻容量 (kW)', type: 'number', default: 30, min: 5, max: 200, step: 5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#042f2e';
      ctx.strokeStyle = isSel ? '#5eead4' : '#0d9488';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 散熱網格線（垂直細紋）
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
      ctx.lineWidth = 0.5;
      for (let x = -w/2 + 2; x < w/2 - 2; x += Math.max(2, w * 0.2)) {
        ctx.beginPath(); ctx.moveTo(x, -d/2 + 3); ctx.lineTo(x, d/2 - 3); ctx.stroke();
      }

      if (d > 20) {
        ctx.save();
        ctx.translate(0, 0);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = '#5eead4';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.5))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.label || 'SC', 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── UPS ──────────────────────────────────────────
  ups: {
    label: 'UPS',
    icon: 'ph-battery-charging',
    color: '#f59e0b',
    category: 'electrical',
    defaultW: 800,
    defaultD: 800,
    defaultH: 1800,
    props: [
      { key: 'label', label: '標籤',       type: 'text',   default: 'UPS-01' },
      { key: 'h',     label: '設備高度 (mm)', type: 'number', default: 1800, min: 500, max: 3000, step: 100 },
      { key: 'kva',   label: '容量 (kVA)', type: 'number', default: 200, min: 10, max: 5000, step: 10 },
      { key: 'mode',  label: '架構',       type: 'select', default: 'online',
        options: [{ v:'online', l:'On-Line 雙轉換' }, { v:'lineint', l:'Line-Interactive' }] },
      { key: 'redundancy', label: '備援',  type: 'select', default: 'n1',
        options: [{ v:'n', l:'N' }, { v:'n1', l:'N+1' }, { v:'2n', l:'2N' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#1c1100';
      ctx.strokeStyle = isSel ? '#fcd34d' : '#f59e0b';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      // 閃電符號
      const ls = Math.min(w, d) * 0.28;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(ls*0.2,  - ls*0.8);
      ctx.lineTo(- ls*0.2,  ls*0.08);
      ctx.lineTo(ls*0.08, ls*0.08);
      ctx.lineTo(- ls*0.2,  ls*0.8);
      ctx.lineTo(ls*0.2,  - ls*0.08);
      ctx.lineTo(- ls*0.08, - ls*0.08);
      ctx.closePath();
      ctx.fill();
      
      if (w > 14) {
        ctx.fillStyle = '#fcd34d';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.12))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'UPS', 0, d/2 - 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 電池櫃（Battery Room 用） ──────────────────────
  battery: {
    label: '電池櫃',
    icon: 'ph-battery-full',
    color: '#059669',
    category: 'electrical',
    defaultW: 700,
    defaultD: 900,
    defaultH: 2000,
    props: [
      { key: 'label',      label: '標籤',        type: 'text',   default: 'BAT-01' },
      { key: 'h',          label: '設備高度 (mm)', type: 'number', default: 2000, min: 500, max: 3000, step: 100 },
      { key: 'kwh',        label: '容量 (kWh)',  type: 'number', default: 50, min: 5, max: 500, step: 5 },
      { key: 'chemistry',  label: '電池類型',    type: 'select', default: 'liion',
        options: [{ v:'liion', l:'鋰電池 Li-ion' }, { v:'vrla', l:'鉛酸 VRLA' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#022c22';
      ctx.strokeStyle = isSel ? '#34d399' : '#059669';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 電池格柵（水平層）
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.lineWidth = 1;
      const rowSpacing = d * 0.22;
      for (let y = -d/2 + rowSpacing; y < d/2 - 4; y += rowSpacing) {
        ctx.beginPath();
        ctx.moveTo(-w/2 + 4, y);
        ctx.lineTo(w/2 - 4, y);
        ctx.stroke();
      }

      if (w > 12) {
        ctx.fillStyle = '#6ee7b7';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.15))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'BAT', 0, d/2 - 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── PDU ──────────────────────────────────────────
  pdu: {
    label: 'PDU 配電盤',
    icon: 'ph-plugs',
    color: '#f97316',
    category: 'electrical',
    defaultW: 400,
    defaultD: 600,
    defaultH: 1800,
    props: [
      { key: 'label',   label: '標籤',       type: 'text',   default: 'PDU-01' },
      { key: 'h',       label: '設備高度 (mm)', type: 'number', default: 1800, min: 500, max: 3000, step: 100 },
      { key: 'kva',     label: '容量 (kVA)', type: 'number', default: 100, min: 10, max: 1000, step: 10 },
      { key: 'phase',   label: '相數',       type: 'select', default: '3ph',
        options: [{ v:'1ph', l:'單相' }, { v:'3ph', l:'三相' }] },
      { key: 'voltage', label: '電壓 (V)',   type: 'select', default: '380',
        options: [{ v:'110', l:'110V' }, { v:'208', l:'208V' }, { v:'380', l:'380V' }, { v:'415', l:'415V' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#1a0800';
      ctx.strokeStyle = isSel ? '#fb923c' : '#f97316';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      // 插座/配電符號
      const sz = Math.min(w, d) * 0.2;
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, - sz * 0.1, sz, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, sz); ctx.lineTo(0, sz * 1.7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(- sz*0.5, sz*1.3); ctx.lineTo(sz*0.5, sz*1.3); ctx.stroke();
      
      if (w > 12) {
        ctx.fillStyle = '#fdba74';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.17))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(o.label || 'PDU', 0, - d/2 + 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 發電機 Generator Set ──────────────────────────
  genset: {
    label: '發電機',
    icon: 'ph-engine',
    color: '#ea580c',
    category: 'electrical',
    defaultW: 4500,
    defaultD: 1800,
    defaultH: 2500,
    props: [
      { key: 'label', label: '標籤',       type: 'text',   default: 'GEN-01' },
      { key: 'h',     label: '設備高度 (mm)', type: 'number', default: 2500, min: 1000, max: 5000, step: 100 },
      { key: 'kva',   label: '容量 (kVA)', type: 'number', default: 2000, min: 50, max: 10000, step: 50 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#271204';
      ctx.strokeStyle = isSel ? '#fb923c' : '#ea580c';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 散熱柵格（短邊一端）
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.5)';
      ctx.lineWidth = 1;
      for (let y = -d/2 + 3; y < d/2 - 3; y += Math.max(2, d * 0.14)) {
        ctx.beginPath(); ctx.moveTo(-w/2 + 3, y); ctx.lineTo(-w * 0.15, y); ctx.stroke();
      }
      // 排氣管符號（圓圈，位於另一端）
      const r = Math.min(w, d) * 0.1;
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(w * 0.28, 0, r, 0, Math.PI * 2); ctx.stroke();

      if (w > 20) {
        ctx.fillStyle = '#fdba74';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.18))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'GEN', 0, d/2 - 3);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 變壓器 Transformer ────────────────────────────
  transformer: {
    label: '變壓器',
    icon: 'ph-square-half',
    color: '#65a30d',
    category: 'electrical',
    defaultW: 2000,
    defaultD: 1500,
    defaultH: 2000,
    props: [
      { key: 'label', label: '標籤',       type: 'text',   default: 'TX-01' },
      { key: 'h',     label: '設備高度 (mm)', type: 'number', default: 2000, min: 1000, max: 5000, step: 100 },
      { key: 'kva',   label: '容量 (kVA)', type: 'number', default: 1500, min: 50, max: 10000, step: 50 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#1a2e05';
      ctx.strokeStyle = isSel ? '#a3e635' : '#65a30d';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 散熱鰭片（四周排列的細直條）
      ctx.strokeStyle = '#a3e635'; ctx.lineWidth = 1;
      const finGap = Math.max(3, w * 0.12);
      for (let x = -w/2 + finGap/2; x < w/2; x += finGap) {
        ctx.beginPath(); ctx.moveTo(x, -d/2); ctx.lineTo(x, -d/2 - Math.min(4, d * 0.1)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, d/2); ctx.lineTo(x, d/2 + Math.min(4, d * 0.1)); ctx.stroke();
      }

      if (w > 20) {
        ctx.fillStyle = '#bef264';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.18))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.label || 'TX', 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 網路機櫃 MDF/IDF ──────────────────────────────
  netrack: {
    label: '網路機櫃',
    icon: 'ph-share-network',
    color: '#16a34a',
    category: 'it',
    defaultW: 600,
    defaultD: 1200,
    defaultH: 2000,
    props: [
      { key: 'label',   label: '標籤', type: 'text', default: 'NET-01' },
      // 網路機櫃一律視為氣冷；功率原本沒有欄位，指標以 10 kW 計、熱場以 3 kW 計，現統一
      { key: 'kw',      label: '功率 (kW)', type: 'number', default: assume('netrackDefaultKw'), min: 0, max: 100, step: 0.5 },
      { key: 'purpose', label: '用途', type: 'select', default: 'idf',
        options: [{ v:'mdf', l:'MDF 主機房配線' }, { v:'idf', l:'IDF 樓層配線' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#052e16';
      ctx.strokeStyle = isSel ? '#4ade80' : '#16a34a';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 網路節點符號（連線圖示）
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.5)'; ctx.lineWidth = 0.6;
      const rowSpacing = d * 0.14;
      for (let y = -d/2 + rowSpacing; y < d/2 - 4; y += rowSpacing) {
        ctx.beginPath(); ctx.moveTo(-w/2 + 4, y); ctx.lineTo(w/2 - 4, y); ctx.stroke();
      }

      if (w > 12) {
        ctx.fillStyle = '#86efac';
        ctx.font = `bold ${Math.max(7, Math.min(9, w * 0.15))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'NET', 0, d/2 - 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 熱/冷通道隔間 ─────────────────────────────────
  hot_contain: {
    label: '通道隔間',
    icon: 'ph-thermometer-hot',
    color: '#ef4444',
    category: 'cooling',
    defaultW: 1200,
    defaultD: 600,
    defaultH: 3000,
    props: [
      { key: 'label',  label: '標籤',      type: 'text',   default: 'HAC-01' },
      { key: 'c_type', label: '類型',      type: 'select', default: 'hot', // ★ 修正：將 key 從 'type' 改為 'c_type' 以防覆蓋 obj.type
        options: [{ v:'hot', l:'熱通道' }, { v:'cold', l:'冷通道' }] },
      { key: 'h',      label: '高度 (mm)', type: 'number', default: 3000, min: 1000, max: 10000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const isHot = (o.c_type !== 'cold');
      ctx.globalAlpha = isSel ? 0.9 : 0.5;
      ctx.fillStyle   = isHot ? '#450a0a' : '#0c1a2e';
      ctx.strokeStyle = isSel ? (isHot ? '#f87171' : '#60a5fa') : (isHot ? '#dc2626' : '#3b82f6');
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.setLineDash([6, 3]);
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      
      if (Math.max(w, d) > 20) {
        ctx.fillStyle = isHot ? '#fca5a5' : '#93c5fd';
        ctx.font = `bold ${Math.max(7, Math.min(10, Math.max(w, d) * 0.08))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(isHot ? '熱通道 Containment' : '冷通道 Containment', 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 高架走線架 ────────────────────────────────────
  busduct: {
    label: '高架走線架',
    icon: 'ph-minus-square',
    color: '#a78bfa',
    category: 'electrical',
    hiddenFromLibrary: true,
    defaultW: 1800,
    defaultD: 200,
    defaultH: 200,
    props: [
      { key: 'label',   label: '標籤',       type: 'text',   default: 'BT-01' },
      { key: 'c_type',  label: '類型',       type: 'select', default: 'cable', // key 用 c_type，避免覆蓋 obj.type（同 crac/hot_contain 的修正）
        options: [{ v:'cable', l:'走線架' }, { v:'busway', l:'母線槽' }, { v:'pipe', l:'管路槽架' }] },
      { key: 'widthMm', label: '槽寬 (mm)', type: 'number', default: 400, min: 100, max: 1200, step: 50 },
      { key: 'elevation', label: '離地高程 (mm)', type: 'number', default: 2600, min: 0, max: 8000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 0.9 : 0.55;
      ctx.fillStyle   = '#1a0f2e';
      ctx.strokeStyle = isSel ? '#c084fc' : '#7c3aed';
      ctx.lineWidth   = isSel ? 2 : 1;
      
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      
      ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(- w/2, 0);
      ctx.lineTo(w/2, 0);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  },

  // ── Cable Tray 電纜橋架（多節點折線，points[] 存路徑） ────────
  cable_tray: {
    label: 'Cable Tray 電纜橋架',
    icon: 'ph-ladder',
    color: '#f97316',
    category: 'electrical',
    defaultW: 1,
    defaultD: 1,
    defaultH: 100,
    props: [
      { key: 'label',      label: '標籤',            type: 'text',   default: 'TRAY-01' },
      { key: 'traySystem', label: '系統別',          type: 'select', default: 'power',
        options: [
          { v: 'power', l: '強電 / 動力 (Power)' },
          { v: 'elv',   l: '弱電 / 監控 (ELV)' },
          { v: 'fiber', l: '光纖 / 網路 (Fiber)' },
        ]
      },
      { key: 'trayType',   label: '橋架型式',        type: 'select', default: 'ladder',
        options: [
          { v: 'ladder', l: '梯型橋架 (Ladder)' },
          { v: 'solid',  l: '密閉槽型 (Solid Trough)' },
          { v: 'mesh',   l: '網格式橋架 (Wire Mesh)' },
        ]
      },
      { key: 'widthMm',    label: '橋架寬度 (mm)',   type: 'number', default: 600,  min: 100, max: 1200, step: 50 },
      { key: 'h',          label: '橋架高度 (mm)',   type: 'number', default: 100,  min: 50,  max: 300,  step: 25 },
      { key: 'elevation',  label: '離地高程 (mm)',   type: 'number', default: 2600, min: 0,   max: 8000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {}
  },

  // ── 風管 Duct（多節點折線，預設矩形可選圓形，points[] 存路徑） ──
  duct: {
    label: '風管 Duct',
    icon: 'ph-wind',
    color: '#38bdf8',
    category: 'cooling',
    defaultW: 1,
    defaultD: 1,
    defaultH: 400,
    props: [
      { key: 'label',      label: '標籤',          type: 'text',   default: 'SA-01' },
      { key: 'ductSystem', label: '風管系統',      type: 'select', default: 'supply',
        options: [
          { v: 'supply',  l: '送風 (Supply Air)' },
          { v: 'return',  l: '回風 (Return Air)' },
          { v: 'exhaust', l: '排風 (Exhaust Air)' },
          { v: 'fresh',   l: '外氣 (Fresh Air)' },
        ]
      },
      { key: 'shape',      label: '斷面形狀',      type: 'select', default: 'rect',
        options: [
          { v: 'rect',  l: '矩形' },
          { v: 'round', l: '圓形' },
        ]
      },
      { key: 'widthMm',    label: '風管寬度 (mm)', type: 'number', default: 800,  min: 150, max: 3000, step: 50 },
      { key: 'h',          label: '風管高度 (mm)', type: 'number', default: 400,  min: 150, max: 2000, step: 50 },
      { key: 'diamMm',     label: '圓管直徑 (mm)', type: 'number', default: 400,  min: 100, max: 2000, step: 50 },
      { key: 'elevation',  label: '離地高程 (mm)', type: 'number', default: 2700, min: 0,   max: 8000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {}
  },

  // ── Busway 匯流排／母線槽（多節點折線，points[] 存路徑） ──────
  busway: {
    label: 'Busway 匯流排',
    icon: 'ph-lightning',
    color: '#eab308',
    category: 'electrical',
    defaultW: 1,
    defaultD: 1,
    defaultH: 150,
    props: [
      { key: 'label',      label: '標籤',            type: 'text',   default: 'BUS-01' },
      { key: 'busSystem',  label: '電源迴路',        type: 'select', default: 'feed_a',
        options: [
          { v: 'feed_a', l: 'A 路主電源 (Feed A)' },
          { v: 'feed_b', l: 'B 路備援電源 (Feed B)' },
          { v: 'power',  l: '一般動力 (Power)' },
        ]
      },
      { key: 'ratedAmps',  label: '額定電流 (A)',    type: 'select', default: 3200,
        options: [
          { v: 1600, l: '1600 A' },
          { v: 2500, l: '2500 A' },
          { v: 3200, l: '3200 A' },
          { v: 4000, l: '4000 A' },
          { v: 5000, l: '5000 A' },
        ]
      },
      { key: 'widthMm',    label: '母線寬度 (mm)',   type: 'number', default: 200,  min: 100, max: 600,  step: 50 },
      { key: 'h',          label: '母線高度 (mm)',   type: 'number', default: 150,  min: 80,  max: 400,  step: 25 },
      { key: 'elevation',  label: '離地高程 (mm)',   type: 'number', default: 2800, min: 0,   max: 8000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {}
  },

  // ── Busway 插接箱 (Tap-off Box) ─────────────────────────────────────
  busway_tap: {
    label: 'Busway 插接箱',
    icon: 'ph-plug',
    color: '#f59e0b',
    category: 'electrical',
    defaultW: 400,
    defaultD: 300,
    defaultH: 350,
    props: [
      { key: 'label',       label: '標籤',          type: 'text',   default: 'TAP-01' },
      { key: 'ratedAmps',   label: '斷路器額定 (A)', type: 'select', default: 400,
        options: [
          { v: 160, l: '160 A' },
          { v: 250, l: '250 A' },
          { v: 400, l: '400 A' },
          { v: 630, l: '630 A' },
          { v: 800, l: '800 A' },
        ]
      },
      { key: 'breakerType', label: '開關型式',      type: 'select', default: 'MCCB',
        options: [
          { v: 'MCCB', l: '塑殼斷路器 (MCCB)' },
          { v: 'ACB',  l: '空氣斷路器 (ACB)' },
          { v: 'FUSE', l: '熔絲開關 (Fuse)' },
        ]
      },
      { key: 'busSystem',   label: '電源迴路',      type: 'select', default: 'feed_a',
        options: [
          { v: 'feed_a', l: 'A 路主電源 (Feed A)' },
          { v: 'feed_b', l: 'B 路備援電源 (Feed B)' },
          { v: 'power',  l: '一般動力 (Power)' },
        ]
      },
      { key: 'kw',          label: '負載容量 (kW)', type: 'number', default: 0,    min: 0, max: 1000, step: 10 },
      { key: 'elevation',   label: '離地高程 (mm)', type: 'number', default: 2450, min: 0, max: 8000, step: 50 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const sysColor = o.busSystem === 'feed_b' ? '#3b82f6' : o.busSystem === 'power' ? '#f97316' : '#f59e0b';
      ctx.fillStyle = isSel ? '#451a03' : '#1e293b';
      ctx.strokeStyle = isSel ? '#ffffff' : isHov ? '#fde047' : sysColor;
      ctx.lineWidth = isSel ? 2.2 : 1.5;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      // 內部插接箱斷路器符號（對角線＋小方塊）
      ctx.beginPath();
      ctx.moveTo(-w * 0.3, -d * 0.3);
      ctx.lineTo(w * 0.3, d * 0.3);
      ctx.stroke();
      ctx.fillStyle = sysColor;
      ctx.fillRect(-w * 0.14, -d * 0.14, w * 0.28, d * 0.28);
    }
  },

  // ── 20ft 貨櫃（可放置物件） ───────────────────────
  container20: {
    label: '20ft 貨櫃',
    icon: 'ph-package',
    color: '#22c55e',
    category: 'structure',
    defaultW: 6100,   // ISO: 外部長 6.10m
    defaultD: 2440,   // ISO: 外部寬 2.44m
    defaultH: 2590,   // ISO: 外部高 2.59m
    props: [
      { key: 'label', label: '標籤', type: 'text', default: 'CTN-20' },
      { key: 'w', label: '外部長 (mm)', type: 'number', default: 6100, min: 1000, max: 20000, step: 10 },
      { key: 'd', label: '外部寬 (mm)', type: 'number', default: 2440, min: 500,  max: 5000,  step: 10 },
      { key: 'h', label: '外部高 (mm)', type: 'number', default: 2590, min: 500,  max: 5000,  step: 10 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      _drawContainer(ctx, o, scale, isSel, isHov, '20ft');
    }
  },

  // ── 40ft 貨櫃（可放置物件） ───────────────────────
  container40: {
    label: '40ft 貨櫃',
    icon: 'ph-package',
    color: '#f97316',
    category: 'structure',
    defaultW: 12190,  // ISO: 外部長 12.19m
    defaultD: 2440,   // ISO: 外部寬 2.44m
    defaultH: 2590,   // ISO: 外部高 2.59m
    props: [
      { key: 'label', label: '標籤', type: 'text', default: 'CTN-40' },
      { key: 'w', label: '外部長 (mm)', type: 'number', default: 12190, min: 1000, max: 30000, step: 10 },
      { key: 'd', label: '外部寬 (mm)', type: 'number', default: 2440,  min: 500,  max: 5000,  step: 10 },
      { key: 'h', label: '外部高 (mm)', type: 'number', default: 2590,  min: 500,  max: 5000,  step: 10 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      _drawContainer(ctx, o, scale, isSel, isHov, '40ft');
    }
  },


  // ── 柱子 ──────────────────────────────────────────
  pillar: {
    label: '柱子',
    icon: 'ph-columns',
    color: '#64748b',
    category: 'structure',
    defaultW: 600,
    defaultD: 600,
    defaultH: 3000,
    props: [
      { key: 'label', label: '標籤', type: 'text', default: 'COL-01' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.9;
      ctx.fillStyle   = '#1e293b';
      ctx.strokeStyle = isSel ? '#94a3b8' : '#64748b';
      ctx.lineWidth   = isSel ? 2 : 1.5;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();
      
      ctx.beginPath();
      ctx.moveTo(- w/2, - d/2);
      ctx.lineTo(w/2, d/2);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.moveTo(w/2, - d/2);
      ctx.lineTo(- w/2, d/2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  },

  // ── 牆/障礙物 ─────────────────────────────────────
  wall: {
    label: '牆/障礙物',
    icon: 'ph-rectangle',
    color: '#475569',
    category: 'building',
    defaultW: 1800,
    defaultD: 200,
    defaultH: 3000,
    props: [
      { key: 'label', label: '標籤',      type: 'text',   default: 'WALL' },
      { key: 'h',     label: '高度 (mm)', type: 'number', default: 3000, min: 100, max: 6000, step: 100 },
      // V1.9f：可穿牆＝管線貫穿列入套管清單；當障礙物用時改「否」，照碰撞處理
      { key: 'penetrable', label: '可穿牆（管線）', type: 'select', default: 'true',
        options: [{ v: 'true', l: '是（列套管清單）' }, { v: 'false', l: '否（障礙物）' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.9;
      ctx.fillStyle   = '#0f172a';
      ctx.strokeStyle = isSel ? '#94a3b8' : '#475569';
      ctx.lineWidth   = isSel ? 2 : 1.5;
      
      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      if (Math.max(w, d) > 30 && Math.min(w, d) >= 3) {
        ctx.fillStyle = isSel ? '#f8fafc' : '#64748b';
        const fontSize = Math.max(8, Math.min(11, Math.min(w, d) * 0.7));
        ctx.font = `${fontSize}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const lenM = (Math.max(o.w, o.d) / 1000).toFixed(1);
        ctx.fillText(`${lenM}m`, 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 冰水主機 Chiller（通常在灰區/戶外） ───────────
  // R3-1：氣冷/水冷分型。氣冷是新預設（模組化氣冷螺旋機典型尺寸
  // 6000×2200×2500），水冷維持原本的 3000×1500×2200。coolType 切換時
  // layout2d.js 的 _applyPropMutation() 會連動覆寫 w/d/h/cop（跟 rack
  // preset 級聯同一套模式），不用使用者自己手動調整每個欄位。
  chiller: {
    label: '冰水主機',
    icon: 'ph-snowflake',
    color: '#0284c7',
    category: 'mechanical',
    defaultW: 6000,
    defaultD: 2200,
    defaultH: 2500,
    props: [
      { key: 'label',       label: '標籤',       type: 'text',   default: 'CH-01' },
      { key: 'h',           label: '設備高度 (mm)', type: 'number', default: 2500, min: 1000, max: 6000, step: 100 },
      { key: 'coolType',    label: '冷卻型式',   type: 'select', default: 'aircooled',
        options: [{ v:'aircooled', l:'氣冷 Air-cooled' }, { v:'watercooled', l:'水冷 Water-cooled' }] },
      { key: 'kw',          label: '容量 (kW)',  type: 'number', default: 1000, min: 50, max: 10000, step: 50 },
      { key: 'cop',         label: 'COP',        type: 'number', default: 3.0,  min: 1,  max: 8,     step: 0.1 },
      { key: 'refrigerant', label: '冷媒',       type: 'select', default: 'r134a',
        options: [{ v:'r134a', l:'R134a' }, { v:'r410a', l:'R410A' }, { v:'r1233zd', l:'R1233zd' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const isAir = o.coolType !== 'watercooled';
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#082f49';
      ctx.strokeStyle = isSel ? '#38bdf8' : '#0284c7';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      if (isAir) {
        // 氣冷：頂置風扇圓陣列（跟水冷的壓縮機符號區隔，一眼可辨識機型）
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.2;
        const fanCount = Math.max(2, Math.round(w / (d * 0.9)));
        const r = Math.min(d, w / fanCount) * 0.32;
        const startX = -w / 2 + (w / fanCount) / 2;
        for (let i = 0; i < fanCount; i++) {
          const fx = startX + i * (w / fanCount);
          ctx.beginPath(); ctx.arc(fx, 0, r, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(fx - r * 0.7, -r * 0.7); ctx.lineTo(fx + r * 0.7, r * 0.7); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(fx - r * 0.7, r * 0.7); ctx.lineTo(fx + r * 0.7, -r * 0.7); ctx.stroke();
        }
      } else {
        // 水冷：壓縮機圓筒 x2（Chiller 原本的招牌符號）
        const r = Math.min(w, d) * 0.22;
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(-w * 0.18, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(w * 0.18, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-w * 0.18 + r, 0); ctx.lineTo(w * 0.18 - r, 0); ctx.stroke();
      }

      if (w > 24) {
        ctx.fillStyle = '#7dd3fc';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.16))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'CH', 0, d/2 - 3);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 乾式冷卻器 Dry Cooler（R3-2）：CDU 一次側直接排熱（W2A）或冬季
  // Free Cooling 用。跟氣冷冰機一樣沒有壓縮機圖示，用不同顏色＋2 排風扇
  // 網格（vs. 冰機的單排風扇）在平面圖上區隔兩者 ─────────
  drycooler: {
    label: 'Dry Cooler 乾式冷卻器',
    icon: 'ph-fan',
    color: '#0d9488',
    category: 'mechanical',
    defaultW: 6000,
    defaultD: 2400,
    defaultH: 2600,
    props: [
      { key: 'label',    label: '標籤',            type: 'text',   default: 'DC-01' },
      { key: 'h',        label: '設備高度 (mm)',     type: 'number', default: 2600, min: 1000, max: 6000, step: 100 },
      { key: 'kw',       label: '排熱容量 (kW)',   type: 'number', default: 800, min: 50, max: 5000, step: 50 },
      { key: 'fanCount', label: '風扇數',          type: 'number', default: 8,   min: 2,  max: 24,   step: 1 },
      { key: 'wetBulbC', label: '設計外氣濕球 (°C)', type: 'number', default: 28, min: 0, max: 40, step: 1 },
      { key: 'dryBulbC', label: '設計外氣乾球 (°C)', type: 'number', default: 28, min: 0, max: 45, step: 1 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#042f2e';
      ctx.strokeStyle = isSel ? '#2dd4bf' : '#0d9488';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.fill();
      ctx.stroke();

      // 2 排風扇網格（跟氣冷冰機的單排風扇區隔）
      const fanCount = Math.max(2, o.fanCount || 8);
      const cols = Math.ceil(fanCount / 2);
      const cellW = w / cols, cellH = d / 2;
      const r = Math.min(cellW, cellH) * 0.36;
      ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 1.1;
      for (let i = 0; i < fanCount; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        const fx = -w / 2 + cellW * (col + 0.5);
        const fy = -d / 2 + cellH * (row + 0.5);
        ctx.beginPath(); ctx.arc(fx, fy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx - r * 0.7, fy - r * 0.7); ctx.lineTo(fx + r * 0.7, fy + r * 0.7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx - r * 0.7, fy + r * 0.7); ctx.lineTo(fx + r * 0.7, fy - r * 0.7); ctx.stroke();
      }

      if (w > 24) {
        ctx.fillStyle = '#5eead4';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.1))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'DC', 0, d / 2 - 3);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 冷卻水塔 Cooling Tower（水冷冰機排熱關鍵模組） ───────────
  cooling_tower: {
    label: '冷卻水塔 Cooling Tower',
    icon: 'ph-cylinder',
    color: '#0284c7',
    category: 'cooling',
    defaultW: 3200,
    defaultD: 3200,
    defaultH: 3600,
    props: [
      { key: 'label',     label: '標籤',             type: 'text',   default: 'CT-01' },
      { key: 'h',         label: '設備高度 (mm)',     type: 'number', default: 3600, min: 1000, max: 8000, step: 100 },
      { key: 'c_type',    label: '塔型型式',         type: 'select', default: 'closed',
        options: [{ v: 'closed', l: '密閉式 (Closed-Circuit)' }, { v: 'open', l: '開放式 (Open-Circuit)' }] },
      { key: 'kw',        label: '排熱容量 (kW)',     type: 'number', default: 1200, min: 100, max: 10000, step: 50 },
      { key: 'flowM3h',   label: '水流量 (m³/h)',     type: 'number', default: 210,  min: 20,  max: 2000,  step: 10 },
      { key: 'fanKw',     label: '風機馬力 (kW)',     type: 'number', default: 15,   min: 1,   max: 100,   step: 1 },
      { key: 'approachT', label: '設計逼近度 (°C)',   type: 'number', default: 4.0,  min: 2.0, max: 8.0,   step: 0.5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.88;
      ctx.fillStyle   = '#034968';
      ctx.strokeStyle = isSel ? '#38bdf8' : '#0284c7';
      ctx.lineWidth   = isSel ? 2 : 1.2;

      // 塔體外框
      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.fill();
      ctx.stroke();

      // 四角結構吊裝基座
      const padSize = Math.max(3, Math.min(w, d) * 0.12);
      ctx.fillStyle = '#0284c7';
      [[-w/2, -d/2], [w/2 - padSize, -d/2], [-w/2, d/2 - padSize], [w/2 - padSize, d/2 - padSize]].forEach(([px, py]) => {
        ctx.fillRect(px, py, padSize, padSize);
      });

      // 頂部圓形集風筒與風機扇葉
      const r = Math.min(w, d) * 0.38;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // 4 葉軸流風機扇葉指示
      ctx.fillStyle = '#0ea5e9';
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 2) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r * 0.88, a, a + Math.PI / 4);
        ctx.closePath();
        ctx.fill();
      }

      // 進出水管接口提示
      ctx.fillStyle = '#22c55e'; // 出水冷端
      ctx.fillRect(-w / 2 - 4, -8, 4, 16);
      ctx.fillStyle = '#ef4444'; // 進水熱端
      ctx.fillRect(w / 2, -8, 4, 16);

      if (w > 20) {
        ctx.fillStyle = '#e0f2fe';
        ctx.font = `bold ${Math.max(7, Math.min(10, d * 0.11))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'CT', 0, d / 2 - 4);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 循環水泵 Pump（冰水/冷卻水/二次側水泵單元） ──────────────
  pump_station: {
    label: '循環水泵 Pump',
    icon: 'ph-arrows-clockwise',
    color: '#0284c7',
    category: 'cooling',
    defaultW: 1000,
    defaultD: 1200,
    defaultH: 1200,
    props: [
      { key: 'label',    label: '標籤',            type: 'text',   default: 'PUMP-01' },
      { key: 'h',        label: '設備高度 (mm)',    type: 'number', default: 1200, min: 500, max: 3000, step: 100 },
      { key: 'pumpType', label: '泵浦型式',        type: 'select', default: 'chwp_p',
        options: [
          { v: 'chwp_p', l: '冰水一次泵 (CHWP-P)' },
          { v: 'chwp_s', l: '冰水二次變頻泵 (CHWP-S)' },
          { v: 'cwp',    l: '冷卻水循環泵 (CWP)' },
          { v: 'tcs',    l: 'TCS 液冷二次側泵' },
        ] },
      { key: 'pumps',    label: '配置台數',        type: 'number', default: 1,   min: 1,  max: 6,   step: 1 },
      { key: 'flowM3h',  label: '額定總流量 (m³/h)',type: 'number', default: 160, min: 10, max: 3000, step: 10 },
      { key: 'headM',    label: '額定揚程 (m)',    type: 'number', default: 28,  min: 5,  max: 100, step: 1 },
      { key: 'motorKw',  label: '單機馬達功率 (kW)',type: 'number', default: 18.5,min: 1, max: 200, step: 0.5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      // 舊版預設 2400x1400 (雙聯) 自動遷移為標準單顆水泵 (1000x1200, 1顆)
      if (o.pumps === 2 && (o.w === 2400 || o.w == null)) {
        o.pumps = 1;
        o.w = 1000;
        o.d = 1200;
      }
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.88;
      ctx.fillStyle   = '#08253a';
      ctx.strokeStyle = isSel ? '#38bdf8' : '#0369a1';
      ctx.lineWidth   = isSel ? 2 : 1.2;

      // 槽鋼共用底座
      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.fill();
      ctx.stroke();

      // 繪製水泵機組 (感應馬達 + 聯軸器 + 渦卷泵體)
      const numPumps = Math.max(1, Math.min(4, o.pumps || 1));
      const colW = w / numPumps;
      const pumpR = Math.min(colW * 0.32, d * 0.24);

      for (let i = 0; i < numPumps; i++) {
        const cx = -w / 2 + (i + 0.5) * colW;

        // 感應馬達 (後方矩形)
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(cx - pumpR * 0.75, -d / 2 + 4, pumpR * 1.5, d * 0.38);

        // 聯軸器
        ctx.fillStyle = '#64748b';
        ctx.fillRect(cx - pumpR * 0.4, -d / 2 + d * 0.38 + 4, pumpR * 0.8, d * 0.1);

        // 離心渦卷泵體 (圓形)
        const pumpY = -d / 2 + d * 0.38 + d * 0.1 + pumpR + 4;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(cx, pumpY, pumpR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 旋轉動態箭頭
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, pumpY, pumpR * 0.5, 0, Math.PI * 1.5);
        ctx.stroke();
      }

      // 歧管集水管標記 (Header Pipe)
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, d / 2 - 8);
      ctx.lineTo(w / 2 - 4, d / 2 - 8);
      ctx.stroke();

      if (w > 20) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.13))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'PUMP', 0, d / 2 - 12);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 板式熱交換器 Plate Heat Exchanger（自然冷卻 / 系統隔離） ──
  plate_hex: {
    label: '板式熱交換器 Plate HEX',
    icon: 'ph-swap',
    color: '#059669',
    category: 'cooling',
    defaultW: 1000,
    defaultD: 1800,
    defaultH: 1800,
    props: [
      { key: 'label',   label: '標籤',            type: 'text',   default: 'HEX-01' },
      { key: 'h',       label: '設備高度 (mm)',    type: 'number', default: 1800, min: 500, max: 4000, step: 100 },
      { key: 'hexType', label: '應用用途',        type: 'select', default: 'free_cool',
        options: [
          { v: 'free_cool',     l: '水側自然冷卻 (Free Cooling)' },
          { v: 'isolation',     l: '一次側/二次側隔離換熱' },
          { v: 'heat_recovery', l: '廢熱回收換熱器' },
        ] },
      { key: 'kw',      label: '換熱容量 (kW)',    type: 'number', default: 1000, min: 50,  max: 10000, step: 50 },
      { key: 'dpKpa',   label: '水阻壓降 (kPa)',   type: 'number', default: 45,   min: 10,  max: 150,   step: 5 },
      { key: 'priInT',  label: '一次側供溫 (°C)',  type: 'number', default: 32,   min: 0,   max: 60,    step: 0.5 },
      { key: 'secOutT', label: '二次側出溫 (°C)',  type: 'number', default: 12,   min: 0,   max: 60,    step: 0.5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.88;
      ctx.fillStyle   = '#064e3b';
      ctx.strokeStyle = isSel ? '#34d399' : '#059669';
      ctx.lineWidth   = isSel ? 2 : 1.2;

      // 板換框架
      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.fill();
      ctx.stroke();

      // 前後壓緊板 (Fixed & Movable Cover Plates)
      ctx.fillStyle = '#047857';
      ctx.fillRect(-w / 2, -d / 2, w, 6);
      ctx.fillRect(-w / 2, d / 2 - 6, w, 6);

      // 板片波紋密集平行線 (Plate Pack)
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.4)';
      ctx.lineWidth = 1;
      const step = Math.max(3, d * 0.06);
      for (let y = -d / 2 + 10; y < d / 2 - 10; y += step) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, y);
        ctx.lineTo(w / 2 - 4, y);
        ctx.stroke();
      }

      // 4 個標準接管法蘭孔 (一次進出、二次進出)
      const nozR = Math.max(2.5, Math.min(w, d) * 0.08);
      // 一次側 (冷卻水環路 - 綠)
      ctx.fillStyle = '#10b981';
      ctx.beginPath(); ctx.arc(-w / 2 + nozR + 3, -d / 2 + 14, nozR, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-w / 2 + nozR + 3, d / 2 - 14, nozR, 0, Math.PI * 2); ctx.fill();

      // 二次側 (冰水環路 - 藍)
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath(); ctx.arc(w / 2 - nozR - 3, -d / 2 + 14, nozR, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(w / 2 - nozR - 3, d / 2 - 14, nozR, 0, Math.PI * 2); ctx.fill();

      if (w > 16) {
        ctx.fillStyle = '#a7f3d0';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.1))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.label || 'HEX', 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 冰水蓄冷槽 / 緩衝槽 TES Buffer Tank（連續冷卻保證） ────────
  buffer_tank: {
    label: '蓄冷緩衝槽 Buffer Tank',
    icon: 'ph-cylinder',
    color: '#0284c7',
    category: 'cooling',
    defaultW: 2000,
    defaultD: 2000,
    defaultH: 3400,
    props: [
      { key: 'label',          label: '標籤',            type: 'text',   default: 'TES-01' },
      { key: 'h',              label: '設備高度 (mm)',    type: 'number', default: 3400, min: 1000, max: 10000, step: 100 },
      { key: 'tankType',       label: '槽體用途',        type: 'select', default: 'chw_tes',
        options: [
          { v: 'chw_tes',    l: '冰水應急蓄冷槽 (CHW TES)' },
          { v: 'cdu_buffer', l: '二次側水力緩衝槽' },
          { v: 'expansion',  l: '定壓膨脹水箱' },
        ] },
      { key: 'volumeM3',       label: '有效容積 (m³)',   type: 'number', default: 15,   min: 1,    max: 200,   step: 1 },
      { key: 'rideThroughMin', label: '應急冷卻維持 (分)',type: 'number', default: 10,   min: 1,    max: 60,    step: 1 },
      { key: 'insulationMm',   label: '保溫層厚度 (mm)', type: 'number', default: 75,   min: 25,   max: 200,   step: 5 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const r = Math.min(w, d) / 2;
      ctx.globalAlpha = isSel ? 1.0 : 0.88;
      ctx.fillStyle   = '#082f49';
      ctx.strokeStyle = isSel ? '#38bdf8' : '#0284c7';
      ctx.lineWidth   = isSel ? 2 : 1.3;

      // 外層圓形保溫罐體
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 內層不鏽鋼槽壁
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.stroke();

      // 中央 TES 蓄冷符號
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // 冷水分層斜線
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, 0); ctx.lineTo(r * 0.28, 0);
      ctx.moveTo(0, -r * 0.28); ctx.lineTo(0, r * 0.28);
      ctx.stroke();

      // 供水回水接管嘴
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(-r - 3, -4, 4, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(r - 1, -4, 4, 8);

      if (w > 20) {
        ctx.fillStyle = '#e0f2fe';
        ctx.font = `bold ${Math.max(7, Math.min(9, d * 0.12))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'TES', 0, r - 5);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 門（開口，含門前淨空檢查） ─────────────────────
  door: {
    label: '門',
    icon: 'ph-door-open',
    color: '#c084fc',
    category: 'building',
    defaultW: 1200,
    defaultD: 200,
    defaultH: 2100,
    props: [
      { key: 'label', label: '標籤', type: 'text',   default: 'DOOR-01' },
      { key: 'swing', label: '開向', type: 'select', default: 'in',
        options: [{ v:'in', l:'內開' }, { v:'out', l:'外開' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.strokeStyle = isSel ? '#e9d5ff' : '#c084fc';
      ctx.lineWidth   = isSel ? 2 : 1.5;

      // 門洞開口兩側門樘標記
      ctx.beginPath();
      ctx.moveTo(-w/2, -d/2); ctx.lineTo(-w/2, d/2);
      ctx.moveTo(w/2, -d/2); ctx.lineTo(w/2, d/2);
      ctx.stroke();

      // 門扇（畫成開啟 90 度狀態，平面圖慣例）+ 掃描弧線
      const hingeX = -w/2;
      const dir = (o.swing === 'out') ? -1 : 1;
      const leafY = dir * w;
      ctx.beginPath();
      ctx.moveTo(hingeX, 0);
      ctx.lineTo(hingeX, leafY);
      ctx.stroke();

      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.arc(hingeX, 0, Math.abs(w), 0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, dir < 0);
      ctx.stroke();
      ctx.setLineDash([]);

      if (w > 20) {
        ctx.fillStyle = '#e9d5ff';
        ctx.font = `${Math.max(6, Math.min(8, w * 0.08))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(o.label || 'DOOR', 0, d/2 + 3);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 緩衝水槽/儲水槽 ───────────────────────────────
  tank: {
    label: '水槽',
    icon: 'ph-cylinder',
    color: '#0e7490',
    category: 'mechanical',
    defaultW: 2000,
    defaultD: 2000,
    defaultH: 2500,
    props: [
      { key: 'label',  label: '標籤',        type: 'text',   default: 'TANK-01' },
      { key: 'volume', label: '容積 (m³)',   type: 'number', default: 10, min: 1, max: 500, step: 1 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#083344';
      ctx.strokeStyle = isSel ? '#22d3ee' : '#0e7490';
      ctx.lineWidth   = isSel ? 2 : 1.5;

      // 俯視為圓形水槽
      const r = Math.min(w, d) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 內圈（液位參考線）
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.stroke();

      if (r > 10) {
        ctx.fillStyle = '#67e8f9';
        ctx.font = `bold ${Math.max(7, Math.min(9, r * 0.28))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.label || 'TANK', 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 消防氣體鋼瓶櫃（佔位用） ───────────────────────
  // ── V1.3：液冷二次側歧管（Row Manifold）──────────────
  // 沿機櫃排佈置的供／回兩支集管＋分歧接頭（QDC）。尺寸、管徑皆為佔位預設，
  // 請依液冷系統設計修改；離地高度＝集管中心離地（剖面、碰撞檢查會用）。
  row_manifold: {
    label: '液冷歧管 Row Manifold',
    icon: 'ph-git-fork',
    color: '#C586C0',
    category: 'piping',
    defaultW: 4800,
    defaultD: 300,
    defaultH: 300,
    props: [
      { key: 'label',     label: '標籤',                 type: 'text',   default: 'RM-01' },
      { key: 'diamMm',    label: '集管管徑 (mm)',         type: 'number', default: 100, min: 25, max: 400, step: 5 },
      { key: 'ports',     label: '分歧接頭組數',           type: 'number', default: 8,   min: 1,  max: 40,  step: 1 },
      { key: 'elevation', label: '離地高度 (mm，管中心)',  type: 'number', default: 2300, min: 0, max: 20000, step: 50 },
    ],
    draw2d() {},
  },

  // ── V1.3：液對氣 CDU（L2A，Liquid-to-Air Sidecar）──────
  // 二次側液冷熱經內建液對氣換熱器排到機房空氣：計入 CDU 液冷容量，
  // 同時依容量比例把液冷負載轉成機房空冷負載（metrics.js）。容量預設 0，
  // 請依型錄填寫——不自編規格。
  l2a_cdu: {
    label: '液對氣 CDU（L2A）',
    icon: 'ph-wind',
    color: '#C586C0',
    category: 'cooling',
    defaultW: 600,
    defaultD: 1200,
    defaultH: 2000,
    props: [
      { key: 'label',   label: '標籤',                      type: 'text',   default: 'L2A-01' },
      { key: 'h',       label: '設備高度 (mm)',              type: 'number', default: 2000, min: 500, max: 5000, step: 100 },
      { key: 'kw',      label: '額定排熱容量 (kW，依型錄)',   type: 'number', default: 0, min: 0, max: 2000, step: 5 },
      { key: 'coolant', label: '冷卻液',                    type: 'select', default: 'pg25',
        options: [{ v:'water', l:'純水' }, { v:'pg25', l:'PG25%' }, { v:'pg30', l:'PG30%' }] },
      { key: 'supplyT', label: '供水溫度 (°C)',              type: 'number', default: 45, min: 15, max: 60, step: 0.5 },
      { key: 'returnT', label: '回水溫度 (°C)',              type: 'number', default: 55, min: 20, max: 80, step: 0.5 },
    ],
    draw2d() {},
  },

  // ── V1.3：閥件與管件 ───────────────────────────────
  valve: {
    label: '閥件／管件',
    icon: 'ph-faders-horizontal',
    color: '#BFBFBF',
    category: 'piping',
    defaultW: 300,
    defaultD: 200,
    defaultH: 200,
    props: [
      { key: 'label',     label: '標籤',       type: 'text',   default: 'V-01' },
      { key: 'valveType', label: '種類',       type: 'select', default: 'isolation',
        options: [
          { v: 'isolation', l: '隔離閥' }, { v: 'control', l: '控制閥' }, { v: 'check', l: '逆止閥' },
          { v: 'strainer', l: '過濾器' }, { v: 'flowmeter', l: '流量計' },
        ] },
      { key: 'diamMm',    label: '口徑 (mm)',  type: 'number', default: 100, min: 15, max: 1000, step: 5 },
      { key: 'elevation', label: '離地高度 (mm，管中心)', type: 'number', default: 2500, min: 0, max: 20000, step: 50 },
    ],
    draw2d() {},
  },

  firecab: {
    label: '消防鋼瓶櫃',
    icon: 'ph-fire-extinguisher',
    color: '#dc2626',
    category: 'building',
    defaultW: 800,
    defaultD: 600,
    defaultH: 2000,
    props: [
      { key: 'label',    label: '標籤', type: 'text',   default: 'FIRE-01' },
      { key: 'gasType',  label: '滅火劑', type: 'select', default: 'fm200',
        options: [{ v:'fm200', l:'FM-200' }, { v:'co2', l:'CO2' }, { v:'novec1230', l:'Novec 1230' }] },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.globalAlpha = isSel ? 1.0 : 0.85;
      ctx.fillStyle   = '#450a0a';
      ctx.strokeStyle = isSel ? '#fca5a5' : '#dc2626';
      ctx.lineWidth   = isSel ? 2 : 1;

      ctx.beginPath();
      ctx.rect(- w/2, - d/2, w, d);
      ctx.fill();
      ctx.stroke();

      // 鋼瓶圓形排列（俯視示意）
      const r = Math.min(w, d) * 0.18;
      ctx.strokeStyle = '#fca5a5'; ctx.lineWidth = 1;
      [-1, 0, 1].forEach(i => {
        ctx.beginPath(); ctx.arc(i * r * 2.2, 0, r, 0, Math.PI * 2); ctx.stroke();
      });

      if (w > 16) {
        ctx.fillStyle = '#fca5a5';
        ctx.font = `bold ${Math.max(6, Math.min(8, w * 0.12))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.label || 'FIRE', 0, d/2 - 2);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 尺寸標註 Dimension（非實體，不參與碰撞/BOM） ──────
  // 用 x/y(中點)+w(長度)+rot(角度) 表示一條標註線，跟其他物件共用同一套
  // 選取/拖曳/旋轉機制；兩端點座標由 layout2d.js 依此反算（見 _dimEndpoints）。
  dim: {
    label: '尺寸標註',
    icon: 'ph-ruler',
    color: '#facc15',
    category: 'annotation',
    defaultW: 1000,
    defaultD: 1,
    defaultH: 1,
    props: [
      { key: 'note', label: '附加文字', type: 'text', default: '' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#fde047' : '#facc15';
      ctx.fillStyle = isSel ? '#fde047' : '#facc15';
      ctx.lineWidth = isSel ? 2 : 1.5;

      // 主線 + 兩端垂直短標記
      ctx.beginPath();
      ctx.moveTo(-w/2, 0); ctx.lineTo(w/2, 0);
      ctx.moveTo(-w/2, -6); ctx.lineTo(-w/2, 6);
      ctx.moveTo(w/2, -6); ctx.lineTo(w/2, 6);
      ctx.stroke();

      const distText = `${(o.w / 1000).toFixed(2)} m${o.note ? '　' + o.note : ''}`;
      ctx.font = `bold ${Math.max(12, Math.min(16, w * 0.08))}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(distText, 0, -4);
    }
  },

  // ── 管路 Pipe（折線管路，用 points[] 存多段節點，_redraw 特殊繪製） ──
  pipe: {
    label: '管路 Pipe',
    icon: 'ph-pipe',
    color: '#22d3ee',
    category: 'annotation',
    defaultW: 1,
    defaultD: 1,
    defaultH: 1,
    props: [
      { key: 'label',    label: '標籤',          type: 'text',   default: 'P-01' },
      { key: 'pipeType', label: '管路類型',       type: 'select', default: 'chws',
        options: [
          { v: 'chws',   l: '冷水供水 (CHWS)' },
          { v: 'chwr',   l: '冷水回水 (CHWR)' },
          { v: 'cdws',   l: '冷卻水供水 (CDWS)' },
          { v: 'cdwr',   l: '冷卻水回水 (CDWR)' },
          { v: 'tcs_s',  l: '技術冷卻供水 (TCS-S)' },
          { v: 'tcs_r',  l: '技術冷卻回水 (TCS-R)' },
          { v: 'htfw_s', l: '高溫設施供水 (HTFW-S)' },
          { v: 'htfw_r', l: '高溫設施回水 (HTFW-R)' },
          { v: 'mtfw_s', l: '中溫設施供水 (MTFW-S)' },
          { v: 'mtfw_r', l: '中溫設施回水 (MTFW-R)' },
          { v: 'cable',  l: '電纜橋架', deprecated: true },
          { v: 'power',  l: '電力幹管', deprecated: true },
          { v: 'gas',    l: '氣體管路' },
          { v: 'other',  l: '其他' },
        ]
      },
      { key: 'diamMm',   label: '管徑 (mm)',      type: 'number', default: 100, min: 20, max: 2000, step: 10 },
      { key: 'lineWidth',label: '線寬 (畫面px)',  type: 'number', default: 3,   min: 1,  max: 12,   step: 1  },
    ],
    // pipe 繪製由 layout2d.js _redraw 特殊處理（折線多點），這裡只是佔位
    draw2d(ctx, o, scale, isSel, isHov) {}
  },

  // ── 文字註記 Text Annotation（非實體） ────────────────
  note: {
    label: '文字註記',
    icon: 'ph-note',
    color: '#fbbf24',
    category: 'annotation',
    defaultW: 300,
    defaultD: 150,
    defaultH: 1,
    props: [
      { key: 'text',     label: '文字內容', type: 'textarea', default: '新增註記' },
      { key: 'fontSize', label: '字級',     type: 'number',   default: 14, min: 8, max: 72, step: 1 },
      { key: 'color',    label: '顏色',     type: 'color',    default: '#fbbf24' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      ctx.globalAlpha = 1;
      const px = Math.max(8, (o.fontSize || 14) * scale * 20);
      ctx.font = `bold ${px}px sans-serif`;
      ctx.fillStyle = o.color || '#fbbf24';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lines = String(o.text || '新增註記').split('\n');
      lines.forEach((line, i) => ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * px * 1.3));

      if (isSel) {
        const w = o.w * scale, d = o.d * scale;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(-w/2, -d/2, w, d);
        ctx.setLineDash([]);
      }
    }
  },

  // ── 房間 Room（R2：結構化的房間分區，雙線牆＋房名＋roomType 色底。跟
  // zone 的差異是 zone 純粹是畫布上的色塊標記，room 是有牆體（2D 雙線、
  // 3D 擠出半透明牆）、可讓 door 吸附、可統計房內設備的正式分區單位）───
  room: {
    label: '房間 Room',
    icon: 'ph-square',
    color: '#3b82f6',
    category: 'building',
    defaultW: 10000,
    defaultD: 8000,
    defaultH: 3000,
    props: [
      { key: 'name',       label: '房名',        type: 'text',   default: '房間' },
      { key: 'roomType',   label: '類型',        type: 'select', default: 'whitespace',
        options: Object.keys(ROOM_TYPE_LABELS).map(k => ({ v: k, l: ROOM_TYPE_LABELS[k] })) },
      { key: 'wallThick',  label: '牆厚 (mm)',   type: 'number', default: 150,  min: 50,   max: 500,  step: 10 },
      { key: 'wallHeight', label: '牆高 (mm)',   type: 'number', default: 3000, min: 2000, max: 8000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const wallT = Math.max(1, (o.wallThick ?? 150) * scale);
      const col = ROOM_TYPE_COLORS[o.roomType] || '#3b82f6';

      // 半透明底色（8%，選取時加深方便辨識）
      ctx.globalAlpha = isSel ? 0.16 : 0.08;
      ctx.fillStyle = col;
      ctx.fillRect(-w/2, -d/2, w, d);

      // 雙線牆：外框 + 內框（間距＝牆厚，按比例縮放）
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#ffffff' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.strokeRect(-w/2, -d/2, w, d);
      if (w > wallT * 2 + 10 && d > wallT * 2 + 10) {
        ctx.lineWidth = 1;
        ctx.globalAlpha = isSel ? 0.9 : 0.6;
        ctx.strokeRect(-w/2 + wallT, -d/2 + wallT, w - wallT * 2, d - wallT * 2);
      }

      if (w > 40 && d > 26) {
        const areaM2 = (o.w / 1000) * (o.d / 1000);
        ctx.globalAlpha = 1;
        ctx.fillStyle = col;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.max(10, Math.min(16, Math.min(w, d) * 0.07))}px sans-serif`;
        ctx.fillText(o.name || '房間', 0, -7);
        ctx.font = `${Math.max(8, Math.min(11, Math.min(w, d) * 0.04))}px sans-serif`;
        ctx.fillText(`${ROOM_TYPE_LABELS[o.roomType] || ''}・${areaM2.toFixed(1)} m²`, 0, 9);
      }
      ctx.globalAlpha = 1;
    }
  },

  // ── 高架地板 Raised Floor（V1.9d：資料廳/區域高架地板，不預填高度與模數） ───
  raised_floor: {
    label: '高架地板 Raised Floor',
    icon: 'ph-grid-four',
    color: '#06b6d4',
    category: 'building',
    defaultW: 10000,
    defaultD: 8000,
    defaultH: 1,
    props: [
      { key: 'label',       label: '名稱',         type: 'text',   default: '高架地板' },
      { key: 'heightMm',    label: '完成面高 (mm)', type: 'number', default: null, min: 100, max: 3000, step: 50, placeholder: '請輸入' },
      { key: 'gridMm',      label: '模數 (mm)',    type: 'number', default: null, min: 300, max: 1200, step: 50, placeholder: '請輸入' },
      { key: 'thicknessMm', label: '面板厚 (mm)',  type: 'number', default: null, min: 10,  max: 150,  step: 5,  placeholder: '選填（淨空用）' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const col = '#06b6d4';
      ctx.save();
      ctx.globalAlpha = isSel ? 0.14 : 0.06;
      ctx.fillStyle = col;
      ctx.fillRect(-w / 2, -d / 2, w, d);

      // 2D 淡格線（依模數繪製，縮放過小時略過以維持效能）
      const gridMm = (o.gridMm != null && o.gridMm > 0) ? o.gridMm : null;
      if (gridMm && gridMm * scale >= 6) {
        const gPx = gridMm * scale;
        ctx.globalAlpha = isSel ? 0.35 : 0.22;
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let gx = -w / 2 + gPx; gx < w / 2; gx += gPx) {
          ctx.moveTo(gx, -d / 2); ctx.lineTo(gx, d / 2);
        }
        for (let gy = -d / 2 + gPx; gy < d / 2; gy += gPx) {
          ctx.moveTo(-w / 2, gy); ctx.lineTo(w / 2, gy);
        }
        ctx.stroke();
      }

      ctx.globalAlpha = isSel ? 1 : 0.85;
      ctx.strokeStyle = isSel ? '#ffffff' : col;
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.setLineDash([]);

      if (w > 48 && d > 24) {
        const hTxt = (o.heightMm != null && o.heightMm > 0) ? `FL +${o.heightMm}mm` : '⚠ 請輸入高度';
        const gTxt = gridMm ? ` · ${gridMm}mm` : '';
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = (o.heightMm > 0) ? '#22d3ee' : '#fbbf24';
        ctx.font = `600 ${Math.max(9, Math.min(12, Math.min(w, d) * 0.045))}px sans-serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(`${o.label || '高架地板'} (${hTxt}${gTxt})`, -w / 2 + 6, -d / 2 + 6);
      }
      ctx.restore();
    }
  },

  // ── 出風地板 Perforated Tile（V1.9d：只記位置與數量，不計算風量；開孔率不預填） ─
  perf_tile: {
    label: '出風地板 Perf Tile',
    icon: 'ph-square-half',
    color: '#38bdf8',
    category: 'building',
    defaultW: 600,
    defaultD: 600,
    defaultH: 1,
    props: [
      { key: 'label',       label: '名稱',       type: 'text',   default: '出風地板' },
      { key: 'openAreaPct', label: '開孔率 (%)', type: 'number', default: null, min: 1, max: 95, step: 1, placeholder: '請輸入' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.save();
      ctx.globalAlpha = isSel ? 0.35 : 0.2;
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-w / 2, -d / 2, w, d);

      // 斜線網格（區別一般高架地板）
      ctx.beginPath();
      ctx.rect(-w / 2, -d / 2, w, d);
      ctx.clip();
      ctx.globalAlpha = isSel ? 0.85 : 0.6;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      const step = Math.max(4, Math.min(w, d) / 4);
      ctx.beginPath();
      for (let t = -w - d; t < w + d; t += step) {
        ctx.moveTo(-w / 2 + t, -d / 2);
        ctx.lineTo(-w / 2 + t - d, d / 2);
      }
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#ffffff' : '#38bdf8';
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      if (w > 28 && d > 18 && o.openAreaPct != null) {
        ctx.fillStyle = '#e0f2fe';
        ctx.font = `600 ${Math.max(8, Math.min(11, Math.min(w, d) * 0.25))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`${o.openAreaPct}%`, 0, 0);
      }
      ctx.restore();
    }
  },

  // ── 坡道 Ramp（V1.9d：高架地板上下坡道） ────────────────────────────────
  ramp: {
    label: '坡道 Ramp',
    icon: 'ph-arrow-line-up',
    color: '#94a3b8',
    category: 'building',
    defaultW: 1200,
    defaultD: 1800,
    defaultH: 600,
    props: [
      { key: 'label',      label: '名稱',       type: 'text',   default: '坡道' },
      { key: 'heightMm',   label: '高差 (mm)',  type: 'number', default: null, min: 50, max: 3000, step: 50, placeholder: '請輸入' },
      { key: 'slopeRatio', label: '坡度標註',   type: 'text',   default: '' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.save();
      ctx.globalAlpha = isSel ? 0.3 : 0.16;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#ffffff' : '#94a3b8';
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      // 箭頭指向 -y（上坡方向）
      ctx.beginPath();
      ctx.moveTo(0, d * 0.32); ctx.lineTo(0, -d * 0.32);
      ctx.moveTo(-w * 0.18, -d * 0.12); ctx.lineTo(0, -d * 0.32); ctx.lineTo(w * 0.18, -d * 0.12);
      ctx.stroke();
      if (w > 34 && d > 24) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = `600 ${Math.max(8, Math.min(11, w * 0.14))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(o.heightMm > 0 ? `坡道 ${o.heightMm}mm` : '坡道', 0, d / 2 - 3);
      }
      ctx.restore();
    }
  },

  // ── 台階 Step（V1.9d：高架地板台階） ────────────────────────────────────
  step: {
    label: '台階 Step',
    icon: 'ph-stack',
    color: '#cbd5e1',
    category: 'building',
    defaultW: 1200,
    defaultD: 900,
    defaultH: 600,
    props: [
      { key: 'label',      label: '名稱',      type: 'text',   default: '台階' },
      { key: 'heightMm',   label: '高差 (mm)', type: 'number', default: null, min: 50, max: 3000, step: 50, placeholder: '請輸入' },
      { key: 'stepsCount', label: '階數',      type: 'number', default: null, min: 1,  max: 30,   step: 1,  placeholder: '請輸入' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      ctx.save();
      ctx.globalAlpha = isSel ? 0.3 : 0.16;
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isSel ? '#ffffff' : '#cbd5e1';
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      const n = Math.max(2, Math.min(12, o.stepsCount || 3));
      ctx.beginPath();
      for (let i = 1; i < n; i++) {
        const y = -d / 2 + (d * i) / n;
        ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  },

  // ── 區域 Zone（非實體，白區/灰區/電力室/預留區劃分） ───
  zone: {
    label: 'Zone 區域',
    icon: 'ph-selection',
    color: '#3b82f6',
    category: 'annotation',
    defaultW: 3000,
    defaultD: 3000,
    defaultH: 1,
    props: [
      { key: 'label',   label: '名稱', type: 'text',   default: 'Zone' },
      { key: 'purpose', label: '用途', type: 'select', default: 'white',
        options: [{ v:'white', l:'白區' }, { v:'gray', l:'灰區' }, { v:'power', l:'電力室' }, { v:'reserved', l:'預留區' }] },
      { key: 'color',   label: '顏色', type: 'color',  default: '#3b82f6' },
    ],
    draw2d(ctx, o, scale, isSel, isHov) {
      const w = o.w * scale, d = o.d * scale;
      const col = o.color || '#3b82f6';
      ctx.globalAlpha = isSel ? 0.32 : 0.18;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.rect(-w/2, -d/2, w, d);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.setLineDash([8, 4]);
      ctx.strokeRect(-w/2, -d/2, w, d);
      ctx.setLineDash([]);

      if (w > 30 && d > 20) {
        const areaM2 = (o.w / 1000) * (o.d / 1000);
        ctx.fillStyle = col;
        ctx.font = `bold ${Math.max(9, Math.min(13, Math.min(w, d) * 0.1))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`${o.label || 'Zone'}（${areaM2.toFixed(1)} m²）`, 0, 0);
      }
      ctx.globalAlpha = 1;
    }
  },
};

// ── 貨櫃共用繪製 ──────────────────────────────────────────────────────
function _drawContainer(ctx, o, scale, isSel, isHov, sizeTag) {
  const w = o.w * scale, d = o.d * scale;
  const isOrange = (sizeTag === '40ft');
  const edgeCol  = isSel ? (isOrange ? '#fdba74' : '#86efac') : (isOrange ? '#f97316' : '#22c55e');

  ctx.globalAlpha = isSel ? 0.92 : 0.80;

  // 主體（外牆）
  ctx.fillStyle   = isOrange ? '#1c0a00' : '#052e16';
  ctx.strokeStyle = edgeCol;
  ctx.lineWidth   = isSel ? 3 : 2;
  ctx.beginPath();
  ctx.rect(- w/2, - d/2, w, d);
  ctx.fill();
  ctx.stroke();

  // 內部格線（600mm 磚）
  const cTile = 600;
  const tileS = cTile * scale;
  if (tileS > 3) {
    ctx.strokeStyle = isOrange ? '#3a1500' : '#065f46';
    ctx.lineWidth   = 0.5;
    ctx.beginPath();
    const tilesX = Math.round(o.w / cTile);
    const tilesY = Math.round(o.d / cTile);
    for (let i = 1; i < tilesX; i++) {
      const gx = - w/2 + i * tileS;
      ctx.moveTo(gx, - d/2); ctx.lineTo(gx, d/2);
    }
    for (let j = 1; j < tilesY; j++) {
      const gy = - d/2 + j * tileS;
      ctx.moveTo(- w/2, gy); ctx.lineTo(w/2, gy);
    }
    ctx.stroke();
  }

  // 門的指示（長邊右端）
  ctx.strokeStyle = edgeCol;
  ctx.lineWidth   = 3;
  const doorSpan  = Math.min(d * 0.7, 40);
  ctx.beginPath();
  ctx.moveTo(w/2, - doorSpan/2);
  ctx.lineTo(w/2, doorSpan/2);
  ctx.stroke();

  // 標籤
  if (w > 30 || d > 30) {
    ctx.fillStyle = edgeCol;
    ctx.font      = `bold ${Math.max(8, Math.min(13, Math.min(w, d) * 0.18))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.label || sizeTag, 0, 0);
  }
  ctx.globalAlpha = 1;
}

// ── 工具列清單 ────────────────────────────────────────────────────────
function getToolPalette(sceneType) {
  const base = [
    'rack', 'netrack', 'crac', 'cdu', 'inrow', 'fanwall', 'sidecar',
    'l2a_cdu', 'row_manifold', 'valve',
    'chiller', 'cooling_tower', 'drycooler', 'pump_station', 'plate_hex', 'buffer_tank', 'duct',
    'ups', 'battery', 'pdu', 'genset', 'transformer', 'cable_tray', 'busway', 'busway_tap',
    'hot_contain', 'container20', 'container40', 'pillar', 'wall', 'door', 'room',
    'raised_floor', 'perf_tile', 'ramp', 'step', 'tank', 'firecab',
    'dim', 'note', 'zone',
  ];
  const customKeys = Object.keys(_loadCustomEquipTypes());
  return [...base, ...customKeys];
}

// ── 標籤流水號：延續場景中同型物件目前最大編號 ──────────────────────────
// 給 templates.js / ailayout.js 共用，避免各自重複實作同一段邏輯。
// 依賴全域 state（來自 state.js），呼叫時 state.objects 必須已經是最新的。
function nextLabelCounter(type) {
  const prefix = `${type.toUpperCase().substring(0, 4)}-`;
  let n = 0;
  state.objects.forEach(o => {
    if (o.type !== type) return;
    const m = (o.label || '').match(/(\d+)$/);
    if (m) n = Math.max(n, +m[1]);
  });
  return { next: () => `${prefix}${String(++n).padStart(2, '0')}` };
}

// ── 使用者自訂設備預設規格（持久化於 localStorage，建立新物件時自動套用） ──
const USER_TYPE_DEFAULTS_KEY = 'dctwin:userTypeDefaults';
let _userTypeDefaultsCache = null;

function _loadUserTypeDefaults() {
  if (_userTypeDefaultsCache) return _userTypeDefaultsCache;
  if (typeof localStorage === 'undefined') {
    _userTypeDefaultsCache = {};
    return _userTypeDefaultsCache;
  }
  try {
    const raw = localStorage.getItem(USER_TYPE_DEFAULTS_KEY);
    _userTypeDefaultsCache = raw ? JSON.parse(raw) : {};
    if (!_userTypeDefaultsCache || typeof _userTypeDefaultsCache !== 'object') _userTypeDefaultsCache = {};
  } catch {
    _userTypeDefaultsCache = {};
  }
  return _userTypeDefaultsCache;
}

function _saveUserTypeDefaults() {
  if (typeof localStorage === 'undefined' || !_userTypeDefaultsCache) return;
  try {
    localStorage.setItem(USER_TYPE_DEFAULTS_KEY, JSON.stringify(_userTypeDefaultsCache));
  } catch {}
}

function getUserTypeDefaults(type) {
  const all = _loadUserTypeDefaults();
  return all[type] ? { ...all[type] } : {};
}

function hasUserTypeDefaults(type) {
  const all = _loadUserTypeDefaults();
  return !!(all[type] && Object.keys(all[type]).length > 0);
}

function setUserTypeDefaults(type, patch) {
  const all = _loadUserTypeDefaults();
  all[type] = { ...(all[type] || {}), ...(patch || {}) };
  _saveUserTypeDefaults();
}

function resetUserTypeDefaults(type) {
  const all = _loadUserTypeDefaults();
  delete all[type];
  _saveUserTypeDefaults();
}

function resetAllUserTypeDefaults() {
  _userTypeDefaultsCache = {};
  _saveUserTypeDefaults();
}

function getAllUserTypeDefaults() {
  return structuredClone(_loadUserTypeDefaults());
}

// ── 使用者自訂設備種類（動態註冊到 OBJ_TYPES，支援 2D/3D/BOM/存檔） ──
const CUSTOM_EQUIP_TYPES_KEY = 'dctwin:customEquipTypes';
let _customEquipCache = null;

function _loadCustomEquipTypes() {
  if (_customEquipCache) return _customEquipCache;
  if (typeof localStorage === 'undefined') {
    _customEquipCache = {};
    return _customEquipCache;
  }
  try {
    const raw = localStorage.getItem(CUSTOM_EQUIP_TYPES_KEY);
    _customEquipCache = raw ? JSON.parse(raw) : {};
    if (!_customEquipCache || typeof _customEquipCache !== 'object') _customEquipCache = {};
  } catch {
    _customEquipCache = {};
  }
  return _customEquipCache;
}

function _saveCustomEquipTypes() {
  if (typeof localStorage === 'undefined' || !_customEquipCache) return;
  try {
    localStorage.setItem(CUSTOM_EQUIP_TYPES_KEY, JSON.stringify(_customEquipCache));
  } catch {}
}

function _registerCustomDef(spec) {
  if (!spec || !spec.type || !spec.label) return null;
  const capUnit = spec.capUnit || 'kW';
  const capKey = spec.capKey || (capUnit === 'kVA' ? 'kva' : capUnit === 'm³/h' ? 'flowM3h' : capUnit === 'm³' ? 'volM3' : 'kw');
  const col = spec.color || '#38bdf8';
  OBJ_TYPES[spec.type] = {
    label: spec.label,
    icon: 'ph-cube',
    color: col,
    category: spec.category || 'mechanical',
    defaultW: Math.max(100, Number(spec.w) || 800),
    defaultD: Math.max(100, Number(spec.d) || 800),
    defaultH: Math.max(100, Number(spec.h) || 2000),
    isCustom: true,
    capUnit,
    capKey,
    props: [
      { key: 'label', label: '標籤', type: 'text', default: spec.label },
      { key: capKey, label: `額定容量 (${capUnit})`, type: 'number', default: Number(spec.capacity) || 0, min: 0, step: 1 },
      { key: 'ratedPowerKw', label: '額定耗電 (kW)', type: 'number', default: Number(spec.ratedPowerKw) || 0, min: 0, step: 0.1 },
      { key: 'weightKg', label: '運轉重量 (kg)', type: 'number', default: Number(spec.weightKg) || 0, min: 0, step: 10 },
      { key: 'elevation', label: '離地高度 (mm)', type: 'number', default: 0, min: 0, max: 20000, step: 100 },
    ],
    draw2d(ctx, o, scale, isSel) {
      const w = (o.w || 800) * scale, d = (o.d || 800) * scale;
      ctx.save();
      ctx.globalAlpha = isSel ? 0.95 : 0.85;
      ctx.fillStyle = col + '28';
      ctx.strokeStyle = isSel ? '#ffffff' : col;
      ctx.lineWidth = isSel ? 2 : 1.2;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      // 正面方向標記
      ctx.beginPath();
      ctx.moveTo(-w * 0.2, -d / 2);
      ctx.lineTo(0, -d / 2 + Math.min(8, d * 0.18));
      ctx.lineTo(w * 0.2, -d / 2);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `${Math.max(9, Math.min(12, w * 0.18))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.label || spec.label, 0, 0);
      ctx.restore();
    },
  };
  return OBJ_TYPES[spec.type];
}

function registerCustomEquipType(spec, persist = true) {
  const cleanType = spec.type || ('custom_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5));
  const entry = {
    type: cleanType,
    label: String(spec.label || '自訂設備').trim(),
    category: spec.category || 'mechanical',
    color: spec.color || '#38bdf8',
    w: Math.max(100, Number(spec.w) || 800),
    d: Math.max(100, Number(spec.d) || 800),
    h: Math.max(100, Number(spec.h) || 2000),
    weightKg: Number(spec.weightKg) || 0,
    capacity: Number(spec.capacity) || 0,
    capUnit: spec.capUnit || 'kW',
    capKey: spec.capKey || (spec.capUnit === 'kVA' ? 'kva' : spec.capUnit === 'm³/h' ? 'flowM3h' : spec.capUnit === 'm³' ? 'volM3' : 'kw'),
    ratedPowerKw: Number(spec.ratedPowerKw) || 0,
  };
  const all = _loadCustomEquipTypes();
  all[cleanType] = entry;
  if (persist) _saveCustomEquipTypes();
  _registerCustomDef(entry);
  return entry;
}

function removeCustomEquipType(type) {
  const all = _loadCustomEquipTypes();
  if (!all[type]) return false;
  delete all[type];
  _saveCustomEquipTypes();
  delete OBJ_TYPES[type];
  resetUserTypeDefaults(type);
  return true;
}

function getCustomEquipTypes() {
  return Object.values(_loadCustomEquipTypes()).map(x => ({ ...x }));
}

function loadCustomEquipTypesFromList(list) {
  if (!Array.isArray(list)) return;
  const all = _loadCustomEquipTypes();
  list.forEach(item => {
    if (item && item.type && item.label && !all[item.type]) {
      all[item.type] = item;
      _registerCustomDef(item);
    }
  });
  _saveCustomEquipTypes();
}

// 啟動時載入已儲存的自訂設備
Object.values(_loadCustomEquipTypes()).forEach(_registerCustomDef);

// ── 建立新物件實例 ────────────────────────────────────────────────────
function createObject(type, xMm, yMm, overrides = {}) {
  const def = OBJ_TYPES[type];
  if (!def) return null;
  const userDef = getUserTypeDefaults(type);
  const obj = {
    // 字串 id（R0）：舊版用 Date.now()+Math.random() 產生 Number id，屬性面板
    // 的 inline onchange 透過模板字串把 id 塞進 HTML 屬性時會被轉成字串，
    // 傳回 App.updateProp() 時 findObject() 用 === 嚴格比對就永遠找不到物件，
    // 導致單選面板所有欄位靜默失效。id 從一開始就用字串就沒有這個型別落差。
    id: (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    type,
    x: xMm, y: yMm,
    w: def.defaultW,
    d: def.defaultD,
    h: def.defaultH,
    rot: 0,
    // room（房間）跟 pillar（柱子）是結構性的底圖參考——每一層樓的房間範圍
    // /柱位通常都一樣，讓它們一律 floor:null（跟現有「floor 為 null 的物件
    // 在任何樓層都會顯示」的既有規則共用同一套邏輯），使用者切樓層時房間
    // 外框跟柱子都能繼續當底圖對齊設備。其他類型物件才照目前編輯樓層歸屬。
    floor: (type === 'room' || type === 'pillar')
      ? null
      : ((typeof state !== 'undefined') ? (state.currentFloor ?? 0) : 0),
  };
  def.props.forEach(p => { obj[p.key] = p.default; });
  Object.assign(obj, userDef, overrides);

  // rack 的 preset 欄位永遠反映目前的 kw/尺寸/冷卻方式組合，除非呼叫端
  // 明確指定了 preset（例如未來範本要指名套用某個規格）
  if (type === 'rack' && !('preset' in overrides)) {
    obj.preset = matchRackPreset(obj.kw, obj.w, obj.d, obj.cooling);
    // 一併帶入該 preset 的滿載重量（樓板荷重快篩用，P6-3），除非呼叫端自己指定了重量
    if (!('weightKg' in overrides) && !('weightKg' in userDef)) {
      const matched = getRackPreset(obj.preset);
      if (matched && matched.weightKg != null) obj.weightKg = matched.weightKg;
    }
  }
  // rack 液冷比例：呼叫端沒指定時依冷卻方式帶預設值（範本、AI Layout 產生的液冷機櫃才不會是 0%）
  if (type === 'rack' && !('liquidPct' in overrides) && !('liquidPct' in userDef)) {
    obj.liquidPct = defaultLiquidPct(obj.cooling);
  }

  // chiller：呼叫端明確指定 coolType（例如未來範本直接要求水冷機）時，
  // 尺寸/COP 也要跟著換，除非呼叫端自己已經指定了那個欄位（R3-1）
  if (type === 'chiller' && 'coolType' in overrides) {
    const d = CHILLER_COOLTYPE_DEFAULTS[obj.coolType];
    if (d) {
      if (!('w' in overrides)) obj.w = d.w;
      if (!('d' in overrides)) obj.d = d.d;
      if (!('h' in overrides)) obj.h = d.h;
      if (!('cop' in overrides)) obj.cop = d.cop;
    }
  }

  // hot_contain：通道隔間高度貼齊天花板淨高（若在貨櫃內則貼貨櫃內天花板淨高）
  if (type === 'hot_contain' && !('h' in overrides)) {
    let targetH = 3000;
    if (typeof state !== 'undefined' && Array.isArray(state.floors)) {
      const curFl = state.floors.find(f => String(f.id) === String(state.currentFloor)) || state.floors[0];
      if (curFl && curFl.roomHeightMm) targetH = curFl.roomHeightMm;
    }
    if (typeof state !== 'undefined' && Array.isArray(state.objects)) {
      const ctn = state.objects.find(c => 
        c && (c.type === 'container20' || c.type === 'container40') &&
        Math.abs(c.x - xMm) <= (c.w || 6100) / 2 && Math.abs(c.y - yMm) <= (c.d || 2440) / 2
      );
      if (ctn) {
        targetH = Math.max(1000, (ctn.h || 2590) - 120);
      }
    }
    obj.h = targetH;
  }

  // perf_tile：若落在具模數的高架地板內且未指定尺寸，自動對齊該模數
  if (type === 'perf_tile' && !('w' in overrides) && !('d' in overrides)) {
    if (typeof state !== 'undefined' && Array.isArray(state.objects)) {
      const rf = getRaisedFloorAt(obj, state.objects);
      if (rf && rf.gridMm > 0) {
        obj.w = rf.gridMm;
        obj.d = rf.gridMm;
      }
    }
  }

  return obj;
}

function getObjDef(type) { return OBJ_TYPES[type]; }

// ── 繪製物件（統一入口，在此處旋轉畫布） ─────────────────────────────
// V1.2：有新圖塊的類型走 js/symbols.js——本體在旋轉座標系畫，標籤與鎖頭在
// 不旋轉的座標系畫（文字永遠正向）。其餘類型（dim/note/zone/room/pipe）沿用 draw2d。
function drawObject(ctx, o, scale, isSelected, isHover) {
  const def = OBJ_TYPES[o.type];
  if (!def) return;
  const useSym = (typeof Symbols !== 'undefined') && Symbols.has(o.type);

  ctx.save();
  ctx.translate(o.x * scale, o.y * scale);
  ctx.save();
  if (o.rot) ctx.rotate(o.rot * Math.PI / 180);

  if (useSym) Symbols.body(ctx, o, scale, isSelected, isHover);
  else def.draw2d(ctx, o, scale, isSelected, isHover);

  const w = o.w * scale, d = o.d * scale;
  const locked = (typeof isObjectLocked === 'function') ? isObjectLocked(o) : !!o.locked;

  // 舊圖塊的鎖頭（新圖塊由 Symbols.label 畫在不旋轉的座標系）
  if (!useSym && locked) {
    const r = Math.max(6, Math.min(8, Math.min(w, d) * 0.22));
    const cx = w / 2 - r - 2, cy = -d / 2 + r + 2;
    ctx.fillStyle = '#121314'; ctx.strokeStyle = '#E0B97F'; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - 1.5, r * 0.32, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#E0B97F'; ctx.fillRect(cx - r * 0.42, cy - 1.2, r * 0.84, r * 0.6);
  }

  // 選取外框（隨物件旋轉）：一般＝強調色，鎖定＝黃
  if (isSelected) {
    ctx.strokeStyle = locked ? '#E0B97F' : '#3994BC';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-w / 2 - 4, -d / 2 - 4, w + 8, d + 8);
    ctx.setLineDash([]);
  }
  ctx.restore();

  if (useSym) Symbols.label(ctx, o, scale, isSelected, isHover);
  ctx.restore();
}

// 自動將「離地高度 (elevation)」屬性添加至所有實體設備/結構物中，以支援貨櫃堆疊等 3D 疊放設計
const _NO_AUTO_ELEV_TYPES = new Set(['dim', 'note', 'zone', 'room', 'raised_floor', 'perf_tile', 'ramp', 'step']);
Object.entries(OBJ_TYPES).forEach(([type, def]) => {
  if (!_NO_AUTO_ELEV_TYPES.has(type)) {
    if (!def.props.some(p => p.key === 'elevation')) {
      def.props.push({
        key: 'elevation',
        label: '離地高度 (mm)',
        type: 'number',
        default: 0,
        min: 0,
        max: 20000,
        step: 100
      });
    }
  }
});

// ── 高架地板幾何查詢（V1.9d）────────────────────────────────────────
const NO_RAISED_FLOOR_ELEV_TYPES = new Set([
  'room', 'zone', 'dim', 'note', 'pillar', 'wall', 'door', 'cut',
  'raised_floor', 'perf_tile', 'ramp', 'step',
  'pipe', 'cable_tray', 'busway', 'duct', 'busduct', 'valve', 'row_manifold', 'busway_tap',
  'container20', 'container40',
]);

function pointInRaisedFloor(x, y, rf) {
  if (!rf || rf.type !== 'raised_floor') return false;
  if (Array.isArray(rf.points) && rf.points.length >= 3) {
    let inside = false;
    const pts = rf.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }
  const rad = -(rf.rot || 0) * Math.PI / 180;
  const dx = x - rf.x, dy = y - rf.y;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(lx) <= (rf.w || 0) / 2 && Math.abs(ly) <= (rf.d || 0) / 2;
}

function getRaisedFloorAt(obj, objects) {
  if (!obj || !Array.isArray(objects)) return null;
  return objects.find(rf =>
    rf && rf.type === 'raised_floor' &&
    (rf.floor == null || obj.floor == null || String(rf.floor) === String(obj.floor)) &&
    pointInRaisedFloor(obj.x, obj.y, rf)
  ) || null;
}

function getEffectiveRaisedFloorHeightMm(obj, objects) {
  if (!obj || NO_RAISED_FLOOR_ELEV_TYPES.has(obj.type)) return 0;
  if (obj.onRaisedFloor === false) return 0;
  const rf = getRaisedFloorAt(obj, objects);
  if (!rf || !(rf.heightMm > 0)) return 0;
  return rf.heightMm;
}
