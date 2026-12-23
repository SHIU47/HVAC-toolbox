(function (global) {
  'use strict';

  // ── v9 細部設備圖 (viewBox 0 0 120 60) ──────────────────────────
  // 以共用繪圖元件組合：殼管、壓縮機、葉輪、馬達、風扇、盤管、濾網、儀表……
  const ST = '#1E293B';
  const C = { CHWS: '#2563EB', CHWR: '#EA580C', CW: '#16A34A', PCW: '#0891B2', TCW: '#7C3AED', GRY: '#64748B' };
  const VB = '0 0 120 60';

  const f = n => +n.toFixed(2);

  // 水平接管 (含法蘭)，flangeAt: 'L' | 'R'
  function hz(x1, x2, y, col, flangeAt) {
    const fx = flangeAt === 'L' ? x1 : x2;
    return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${col}" stroke-width="3"/>` +
      `<rect x="${fx - 0.9}" y="${y - 3.4}" width="1.8" height="6.8" fill="${ST}"/>`;
  }
  // 垂直接管，flangeAt: 'T' | 'B'
  function vt(x, y1, y2, col, flangeAt) {
    const fy = flangeAt === 'T' ? y1 : y2;
    return `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${col}" stroke-width="3"/>` +
      `<rect x="${x - 3.4}" y="${fy - 0.9}" width="6.8" height="1.8" fill="${ST}"/>`;
  }
  // 水平壓力容器 (碟形封頭)
  function shell(x, y, w, h, fill, seam) {
    const r = h * 0.34;
    return `<path d="M${x + r} ${y} H${x + w - r} A${r} ${h / 2} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${h / 2} 0 0 1 ${x + r} ${y} Z" fill="${fill}" stroke="${ST}" stroke-width="1.3"/>` +
      (seam !== false ? `<line x1="${x + r}" y1="${y}" x2="${x + r}" y2="${y + h}" stroke="${ST}" stroke-width="0.7"/><line x1="${x + w - r}" y1="${y}" x2="${x + w - r}" y2="${y + h}" stroke="${ST}" stroke-width="0.7"/>` : '');
  }
  // 垂直壓力容器
  function vessel(x, y, w, h, fill) {
    const r = w * 0.3;
    return `<path d="M${x} ${y + r} A${w / 2} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${w / 2} ${r} 0 0 1 ${x} ${y + h - r} Z" fill="${fill}" stroke="${ST}" stroke-width="1.3"/>` +
      `<line x1="${x}" y1="${y + r}" x2="${x + w}" y2="${y + r}" stroke="${ST}" stroke-width="0.7"/><line x1="${x}" y1="${y + h - r}" x2="${x + w}" y2="${y + h - r}" stroke="${ST}" stroke-width="0.7"/>`;
  }
  function tubes(x1, x2, y, col) {
    return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${col}" stroke-width="0.9" stroke-dasharray="3 1.6"/>`;
  }
  function label(x, y, s, col, size, onDark) {
    return `<text x="${x}" y="${y}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="${size || 5.4}" font-weight="700" fill="${col}"${onDark ? '' : ' stroke="#fff" stroke-width="1.6" paint-order="stroke"'}>${s}</text>`;
  }
  function badge(x, y, s, col) {
    const w = s.length * 3.6 + 5;
    return `<rect x="${x}" y="${y}" width="${f(w)}" height="7.6" rx="2" fill="${col}"/>` +
      `<text x="${f(x + w / 2)}" y="${y + 5.6}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="5.4" font-weight="800" fill="#fff">${s}</text>`;
  }
  // 馬達 (散熱鰭片 + 風扇罩 + 端子盒)
  function motor(x, y, w, h) {
    let fins = '';
    for (let i = x + 4; i < x + w - 5; i += 2.6) fins += `<line x1="${f(i)}" y1="${y + 1.5}" x2="${f(i)}" y2="${y + h - 1.5}" stroke="#94A3B8" stroke-width="0.6"/>`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#E2E8F0" stroke="${ST}" stroke-width="1.2"/>${fins}` +
      `<path d="M${x + w} ${y + 1.5} q4 0 4 ${h / 2 - 1.5} q0 ${h / 2 - 1.5} -4 ${h / 2 - 1.5}" fill="#CBD5E1" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="${f(x + w * 0.38)}" y="${y - 3.5}" width="${f(w * 0.24)}" height="3.5" rx="0.8" fill="#CBD5E1" stroke="${ST}" stroke-width="0.9"/>`;
  }
  // 軸流/離心風扇 (正視)
  function fan(cx, cy, r, col) {
    let bl = '';
    for (let a = 0; a < 360; a += 72) {
      bl += `<path d="M0 0 C${f(r * 0.25)} ${f(-r * 0.55)} ${f(r * 0.75)} ${f(-r * 0.55)} ${f(r * 0.82)} ${f(-r * 0.1)} Z" fill="${col}" fill-opacity="0.35" stroke="${col}" stroke-width="0.6" transform="translate(${cx} ${cy}) rotate(${a})"/>`;
    }
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${ST}" stroke-width="1.2"/>${bl}<circle cx="${cx}" cy="${cy}" r="${f(r * 0.2)}" fill="${ST}"/>`;
  }
  // 頂視風扇 (橢圓)
  function topFan(cx, cy, rx, col) {
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${f(rx * 0.32)}" fill="#fff" stroke="${ST}" stroke-width="1.1"/>` +
      `<path d="M${cx - rx * 0.8} ${cy} L${cx + rx * 0.8} ${cy} M${cx} ${f(cy - rx * 0.26)} L${cx} ${f(cy + rx * 0.26)}" stroke="${col}" stroke-width="1.2"/>`;
  }
  // 冷卻盤管 (鰭片 + 蛇形管)
  function coil(x, y, w, h, col, fill) {
    let fins = '';
    for (let i = x + 1.6; i < x + w - 0.5; i += 1.7) fins += `<line x1="${f(i)}" y1="${y + 0.8}" x2="${f(i)}" y2="${y + h - 0.8}" stroke="${col}" stroke-opacity="0.35" stroke-width="0.5"/>`;
    const n = Math.max(2, Math.round(h / 6));
    let d = `M${x + 1.5} ${y + 2.5}`;
    for (let k = 0; k < n; k++) {
      const yy = y + 2.5 + k * ((h - 5) / Math.max(1, n - 1));
      d += k === 0 ? '' : ` L${k % 2 ? x + w - 1.5 : x + 1.5} ${f(yy)}`;
      if (k < n - 1) d += ` L${k % 2 ? x + 1.5 : x + w - 1.5} ${f(yy)}`;
    }
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${fill || '#EFF6FF'}" stroke="${ST}" stroke-width="1"/>${fins}<path d="${d}" fill="none" stroke="${col}" stroke-width="1.2"/>`;
  }
  // 濾網 (褶狀)
  function filter(x, y, w, h, col) {
    let d = `M${x + 1} ${y + 1}`;
    const steps = Math.max(3, Math.round(h / 3.2));
    for (let i = 1; i <= steps; i++) d += ` L${i % 2 ? x + w - 1 : x + 1} ${f(y + 1 + i * (h - 2) / steps)}`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="${ST}" stroke-width="1"/><path d="${d}" fill="none" stroke="${col || '#94A3B8'}" stroke-width="0.9"/>`;
  }
  function skid(x1, x2, y) {
    return `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="2.6" fill="#94A3B8" stroke="${ST}" stroke-width="0.8"/>` +
      `<rect x="${x1 + 2}" y="${y + 2.6}" width="5" height="1.8" fill="${ST}"/><rect x="${x2 - 7}" y="${y + 2.6}" width="5" height="1.8" fill="${ST}"/>`;
  }
  function panel(x, y, w, h) {
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="#F1F5F9" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="${x + 2}" y="${y + 2.5}" width="${w - 4}" height="${f(h * 0.28)}" rx="0.6" fill="#0F172A"/>` +
      `<rect x="${x + 3}" y="${y + 3.5}" width="${f((w - 6) * 0.6)}" height="1.2" fill="#22D3EE"/>` +
      `<circle cx="${x + 3.5}" cy="${f(y + h * 0.55)}" r="1.1" fill="#22C55E"/><circle cx="${x + 7}" cy="${f(y + h * 0.55)}" r="1.1" fill="#F59E0B"/>`;
  }
  function gaugeG(cx, cy) {
    return `<circle cx="${cx}" cy="${cy}" r="2.6" fill="#fff" stroke="${ST}" stroke-width="0.9"/><line x1="${cx}" y1="${cy}" x2="${cx + 1.6}" y2="${cy - 1.3}" stroke="#DC2626" stroke-width="0.7"/>`;
  }
  function arrow(x, y, dir, col) {
    const c = col || '#94A3B8';
    if (dir === 'R') return `<path d="M${x - 5} ${y} H${x} M${x - 2} ${y - 2} L${x} ${y} L${x - 2} ${y + 2}" fill="none" stroke="${c}" stroke-width="1.1"/>`;
    if (dir === 'D') return `<path d="M${x} ${y - 5} V${y} M${x - 2} ${y - 2} L${x} ${y} L${x + 2} ${y - 2}" fill="none" stroke="${c}" stroke-width="1.1"/>`;
    return `<path d="M${x} ${y + 5} V${y} M${x - 2} ${y + 2} L${x} ${y} L${x + 2} ${y + 2}" fill="none" stroke="${c}" stroke-width="1.1"/>`;
  }
  function miniValve(cx, cy, vertical) {
    return vertical
      ? `<path d="M${cx - 2.6} ${cy - 3} L${cx + 2.6} ${cy + 3} L${cx - 2.6} ${cy + 3} L${cx + 2.6} ${cy - 3} Z" fill="#fff" stroke="${ST}" stroke-width="0.8"/>`
      : `<path d="M${cx - 3} ${cy - 2.6} L${cx + 3} ${cy + 2.6} L${cx + 3} ${cy - 2.6} L${cx - 3} ${cy + 2.6} Z" fill="#fff" stroke="${ST}" stroke-width="0.8"/>`;
  }

  // 水冷冰水主機共用骨架：上冷凝器、下蒸發器、壓縮機、控制盤
  function chillerBase(o) {
    const comp = o.screw
      ? `<rect x="30" y="2" width="26" height="9" rx="4.5" fill="#fff" stroke="${ST}" stroke-width="1.2"/>` +
        `<path d="M34 3 l3 7 M38 3 l3 7 M42 3 l3 7 M46 3 l3 7 M50 3 l3 7" stroke="${o.accent}" stroke-width="0.8"/>` +
        motor(12, 3, 15, 8) + `<path d="M56 6 H64 V14" fill="none" stroke="${ST}" stroke-width="2"/>`
      : `<circle cx="42" cy="7.5" r="6.2" fill="#fff" stroke="${ST}" stroke-width="1.2"/><circle cx="42" cy="7.5" r="2.3" fill="${o.accent}"/>` +
        `<path d="M38 7.5 a4 4 0 0 1 4 -4 M46 7.5 a4 4 0 0 1 -4 4" fill="none" stroke="${o.accent}" stroke-width="0.8"/>` +
        motor(14, 3, 17, 9) + `<line x1="35" y1="7.5" x2="36" y2="7.5" stroke="${ST}" stroke-width="2"/>` +
        `<path d="M47.5 4.5 H62 V14" fill="none" stroke="${ST}" stroke-width="2.2"/>`;
    return skid(8, 112, 54) +
      `<line x1="26" y1="29" x2="26" y2="33" stroke="${ST}" stroke-width="1.6"/><line x1="80" y1="29" x2="80" y2="33" stroke="${ST}" stroke-width="1.6"/>` +
      `<line x1="26" y1="48" x2="26" y2="54" stroke="${ST}" stroke-width="2"/><line x1="80" y1="48" x2="80" y2="54" stroke="${ST}" stroke-width="2"/>` +
      shell(14, 14, 78, 15, o.condFill) + tubes(22, 84, 21.5, o.condCol) +
      shell(14, 33, 78, 15, o.evapFill) + tubes(22, 84, 40.5, C.CHWS) +
      label(53, 23.6, o.condLabel || 'COND', o.condCol) + label(53, 42.6, 'EVAP', '#1E40AF') +
      comp + panel(96, 8, 16, 26) +
      (o.cwNozzles !== false ? hz(2, 14, 18, C.CW, 'R') + hz(2, 14, 25, C.CW, 'R') : '') +
      hz(2, 14, 40, C.CHWR, 'R') + hz(92, 118, 44, C.CHWS, 'L') +
      (o.badge ? badge(117.5 - o.badge.length * 3.6 - 5, 34.8, o.badge, o.accent) : '');
  }

  function horizPump(o) {
    return skid(10, 110, 52) +
      `<line x1="28" y1="44" x2="28" y2="52" stroke="${ST}" stroke-width="2"/><line x1="40" y1="44" x2="40" y2="52" stroke="${ST}" stroke-width="2"/>` +
      vt(38, 14, 22, o.col, 'B') + `<path d="M38 14 V7 H118" fill="none" stroke="${o.col}" stroke-width="3"/>` +
      `<rect x="34" y="13" width="9" height="2" fill="${ST}"/>` +
      `<circle cx="34" cy="34" r="12" fill="${o.fill}" stroke="${ST}" stroke-width="1.4"/>` +
      `<path d="M34 22 H43 V27" fill="${o.fill}" stroke="${ST}" stroke-width="1.2"/>` +
      `<circle cx="34" cy="34" r="4" fill="#fff" stroke="${ST}" stroke-width="0.9"/>` +
      `<path d="M34 30 q4 -2 6 1 M38 34 q2 4 -1 6 M34 38 q-4 2 -6 -1 M30 34 q-2 -4 1 -6" fill="none" stroke="${o.col}" stroke-width="1"/>` +
      hz(2, 22, 34, o.col, 'R') +
      `<rect x="46" y="29" width="11" height="9" rx="1" fill="#FDE68A" stroke="${ST}" stroke-width="1"/><path d="M47 37 l3 -7 M51 37 l3 -7 M55 37 l2 -5" stroke="#B45309" stroke-width="0.7"/>` +
      motor(58, 24, 40, 20) +
      (o.vfd ? `<rect x="70" y="3" width="24" height="12" rx="1.5" fill="#0F172A" stroke="${ST}"/>` +
        `<text x="82" y="11" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6" font-weight="800" fill="#22D3EE">${o.vfd}</text>` +
        `<line x1="82" y1="15" x2="82" y2="20.5" stroke="${ST}" stroke-width="1" stroke-dasharray="1.5 1"/>` : '');
  }

  const SYMBOLS = {
    CENTRIFUGAL_CHILLER: chillerBase({ condFill: '#DCFCE7', condCol: '#15803D', evapFill: '#DBEAFE', accent: '#1D4ED8' }),
    SCREW_CHILLER: chillerBase({ condFill: '#DCFCE7', condCol: '#15803D', evapFill: '#DBEAFE', accent: '#2563EB', screw: true }),
    MT_CHILLER: chillerBase({ condFill: '#DCFCE7', condCol: '#15803D', evapFill: '#E0F2FE', accent: '#0284C7', badge: 'MT 13°' }),
    HT_CHILLER: chillerBase({ condFill: '#DCFCE7', condCol: '#15803D', evapFill: '#CCFBF1', accent: '#0F766E', badge: 'HT 12°' }),
    HEAT_PUMP: chillerBase({ condFill: '#FEE2E2', condCol: '#B91C1C', condLabel: 'HR-COND', evapFill: '#DBEAFE', accent: '#7C3AED', badge: 'HR', cwNozzles: false }) +
      hz(2, 14, 21.5, '#DC2626', 'R'),

    AIR_CHILLER:
      skid(8, 112, 54) +
      `<rect x="10" y="17" width="100" height="35" rx="1.5" fill="#F0F9FF" stroke="${ST}" stroke-width="1.3"/>` +
      `<rect x="12" y="10" width="96" height="7" fill="#E2E8F0" stroke="${ST}" stroke-width="1"/>` +
      topFan(30, 10, 10, '#0369A1') + topFan(60, 10, 10, '#0369A1') + topFan(90, 10, 10, '#0369A1') +
      coil(14, 20, 92, 12, '#0369A1', '#E0F2FE') +
      `<rect x="40" y="37" width="12" height="11" rx="3" fill="#fff" stroke="${ST}" stroke-width="1"/><rect x="56" y="37" width="12" height="11" rx="3" fill="#fff" stroke="${ST}" stroke-width="1"/>` +
      shell(16, 38, 20, 10, '#DBEAFE', false) +
      panel(92, 35, 15, 15) +
      hz(2, 16, 40.5, C.CHWR, 'R') + `<path d="M36 45.5 H38" stroke="${C.CHWS}" stroke-width="2"/>` +
      `<path d="M26 48 V51.5 H118" fill="none" stroke="${C.CHWS}" stroke-width="3"/>`,

    DRY_COOLER:
      `<line x1="16" y1="50" x2="12" y2="57" stroke="${ST}" stroke-width="1.8"/><line x1="104" y1="50" x2="108" y2="57" stroke="${ST}" stroke-width="1.8"/>` +
      `<line x1="60" y1="50" x2="60" y2="57" stroke="${ST}" stroke-width="1.8"/>` +
      `<rect x="12" y="8" width="96" height="6" fill="#E2E8F0" stroke="${ST}" stroke-width="1"/>` +
      topFan(32, 8, 11, '#0891B2') + topFan(60, 8, 11, '#0891B2') + topFan(88, 8, 11, '#0891B2') +
      `<path d="M16 14 L24 14 L56 50 L48 50 Z" fill="#CFFAFE" stroke="${ST}" stroke-width="1.1"/>` +
      `<path d="M104 14 L96 14 L64 50 L72 50 Z" fill="#CFFAFE" stroke="${ST}" stroke-width="1.1"/>` +
      `<path d="M21 19 L51 50 M25 19 L55 50 M99 19 L69 50 M95 19 L65 50" stroke="#0891B2" stroke-opacity="0.55" stroke-width="0.6"/>` +
      `<rect x="10" y="48" width="100" height="3" fill="#94A3B8" stroke="${ST}" stroke-width="0.8"/>` +
      arrow(40, 30, 'U', '#0891B2') + arrow(80, 30, 'U', '#0891B2') +
      hz(2, 18, 20, C.CHWR, 'R') + hz(102, 118, 44, C.CHWS, 'L'),

    COOLING_TOWER:
      `<rect x="24" y="14" width="72" height="34" fill="#ECFDF5" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M42 14 V6 Q60 1 78 6 V14" fill="#F1F5F9" stroke="${ST}" stroke-width="1.2"/>` +
      `<ellipse cx="60" cy="6" rx="18" ry="3.2" fill="#fff" stroke="${ST}" stroke-width="1"/>` +
      `<path d="M46 6 H74 M60 3.5 V8.5" stroke="#15803D" stroke-width="1.3"/>` +
      `<line x1="28" y1="19" x2="92" y2="19" stroke="#15803D" stroke-width="1.6"/>` +
      `<path d="M34 19 l-1.6 3 h3.2 Z M46 19 l-1.6 3 h3.2 Z M58 19 l-1.6 3 h3.2 Z M70 19 l-1.6 3 h3.2 Z M82 19 l-1.6 3 h3.2 Z" fill="#15803D"/>` +
      `<rect x="27" y="25" width="66" height="12" fill="#fff" stroke="#94A3B8" stroke-width="0.8"/>` +
      `<path d="M29 37 L37 25 M35 37 L43 25 M41 37 L49 25 M47 37 L55 25 M53 37 L61 25 M59 37 L67 25 M65 37 L73 25 M71 37 L79 25 M77 37 L85 25 M83 37 L91 25" stroke="#86EFAC" stroke-width="0.9"/>` +
      `<path d="M24 40 l5 -3 M24 44 l5 -3 M24 48 l5 -3 M96 40 l-5 -3 M96 44 l-5 -3 M96 48 l-5 -3" stroke="${ST}" stroke-width="0.9"/>` +
      `<rect x="20" y="47" width="80" height="8" rx="1" fill="#BBF7D0" stroke="${ST}" stroke-width="1.1"/>` +
      `<path d="M24 50.5 q3 -1.6 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0" fill="none" stroke="#16A34A" stroke-width="0.8"/>` +
      arrow(60, 1, 'U', '#94A3B8') +
      hz(2, 28, 19, C.CW, 'R') + hz(100, 118, 52, C.CW, 'L'),

    PRI_PUMP: horizPump({ col: C.CHWS, fill: '#E0F2FE' }),
    CW_PUMP: horizPump({ col: C.CW, fill: '#DCFCE7' }),
    SEC_PUMP: horizPump({ col: C.CHWS, fill: '#DBEAFE', vfd: 'VFD' }),
    VFD_PUMP: horizPump({ col: '#1D4ED8', fill: '#DBEAFE', vfd: 'VPF' }),
    CDU_PUMP:
      `<line x1="2" y1="47" x2="118" y2="47" stroke="${C.TCW}" stroke-width="3"/>` +
      `<rect x="22" y="43.6" width="1.8" height="6.8" fill="${ST}"/><rect x="96" y="43.6" width="1.8" height="6.8" fill="${ST}"/>` +
      `<path d="M44 40 H76 L80 47 L76 54 H44 L40 47 Z" fill="#EDE9FE" stroke="${ST}" stroke-width="1.3"/>` +
      `<circle cx="60" cy="47" r="4" fill="#fff" stroke="${C.TCW}" stroke-width="1"/>` +
      `<rect x="52" y="34" width="16" height="6" fill="#CBD5E1" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="49" y="10" width="22" height="24" rx="2" fill="#E2E8F0" stroke="${ST}" stroke-width="1.2"/>` +
      `<path d="M50.5 14 H69.5 M50.5 17 H69.5 M50.5 20 H69.5 M50.5 23 H69.5 M50.5 26 H69.5 M50.5 29 H69.5" stroke="#94A3B8" stroke-width="0.6"/>` +
      `<path d="M51 10 Q60 3 69 10" fill="#CBD5E1" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="71" y="18" width="5" height="7" rx="0.8" fill="#CBD5E1" stroke="${ST}" stroke-width="0.9"/>` +
      arrow(34, 47, 'R', '#fff'),

    BUFFER_TANK:
      `<line x1="47" y1="53" x2="44" y2="59" stroke="${ST}" stroke-width="1.8"/><line x1="73" y1="53" x2="76" y2="59" stroke="${ST}" stroke-width="1.8"/>` +
      vessel(42, 3, 36, 52, '#ECFEFF') +
      `<path d="M43.2 22 Q51 19.5 60 22 T76.8 22 V44 A18 10.8 0 0 1 43.2 44 Z" fill="#A5F3FC" fill-opacity="0.85"/>` +
      `<path d="M41 2 H79 M41 56 H79" stroke="#94A3B8" stroke-width="0.6" stroke-dasharray="2 1.5"/>` +
      `<line x1="54" y1="18" x2="54" y2="46" stroke="#0E7490" stroke-width="0.9" stroke-dasharray="1.5 1.5"/>` +
      `<line x1="66" y1="18" x2="66" y2="46" stroke="#0E7490" stroke-width="0.9" stroke-dasharray="1.5 1.5"/>` +
      vt(60, 0, 4, C.GRY, 'B') + gaugeG(84, 14) + `<line x1="78" y1="14" x2="81.4" y2="14" stroke="${ST}" stroke-width="0.9"/>` +
      hz(4, 42, 20, C.CHWS, 'R') + hz(4, 42, 38, C.CHWS, 'R') + hz(78, 116, 30, C.CHWS, 'L'),

    ICE_TANK:
      `<rect x="14" y="10" width="92" height="42" rx="2" fill="#EFF6FF" stroke="${ST}" stroke-width="1.3"/>` +
      `<rect x="12" y="8" width="96" height="46" rx="3" fill="none" stroke="#94A3B8" stroke-width="0.6" stroke-dasharray="2 1.5"/>` +
      `<rect x="16" y="20" width="88" height="30" fill="#BFDBFE" fill-opacity="0.5"/>` +
      [24, 34, 44].map(y => `<path d="M22 ${y} H98" stroke="${C.CHWS}" stroke-width="1.2"/>` +
        [28, 42, 56, 70, 84].map(x => `<rect x="${x}" y="${y - 3.5}" width="10" height="7" rx="2.5" fill="#fff" fill-opacity="0.9" stroke="#93C5FD" stroke-width="0.8"/>`).join('')).join('') +
      `<path d="M22 24 V44 M98 24 V44" stroke="${C.CHWS}" stroke-width="1.6"/>` +
      label(60, 17, 'ICE STORAGE', '#1E40AF', 5.6) +
      hz(2, 14, 30, C.CHWR, 'R') + hz(106, 118, 30, C.CHWS, 'L'),

    EXP_TANK:
      vt(60, 0, 12, C.GRY, 'B') +
      `<rect x="44" y="12" width="32" height="44" rx="14" fill="#F1F5F9" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M44.6 18 Q60 12 75.4 18 V30 Q68 34 60 30 T44.6 30 Z" fill="#BFDBFE"/>` +
      `<path d="M44.6 30 Q52 26 60 30 T75.4 30" fill="none" stroke="${C.CHWS}" stroke-width="1.4"/>` +
      label(60, 24, 'H₂O', '#1E40AF', 5) + label(60, 44, 'N₂', '#475569', 5.4) +
      `<line x1="60" y1="56" x2="60" y2="59" stroke="${ST}" stroke-width="1.6"/>` +
      gaugeG(84, 8) + `<path d="M62 6 H81.4" stroke="${ST}" stroke-width="0.9"/>`,

    AIR_DIRT_SEP:
      `<line x1="50" y1="54" x2="48" y2="59" stroke="${ST}" stroke-width="1.6"/><line x1="70" y1="54" x2="72" y2="59" stroke="${ST}" stroke-width="1.6"/>` +
      vessel(46, 5, 28, 50, '#F8FAFC') +
      `<rect x="50" y="18" width="20" height="24" fill="#fff" stroke="#94A3B8" stroke-width="0.7"/>` +
      `<path d="M50 22 L54 18 M50 28 L60 18 M50 34 L66 18 M50 40 L70 20 M54 42 L70 26 M60 42 L70 32 M66 42 L70 38" stroke="#94A3B8" stroke-width="0.6"/>` +
      `<rect x="56" y="0" width="8" height="5" rx="1" fill="#E2E8F0" stroke="${ST}" stroke-width="0.9"/>` +
      `<circle cx="60" cy="10" r="1" fill="#93C5FD"/><circle cx="57" cy="14" r="0.8" fill="#93C5FD"/><circle cx="63" cy="13" r="0.9" fill="#93C5FD"/>` +
      `<line x1="60" y1="55" x2="60" y2="58" stroke="${ST}" stroke-width="1.2"/>` + miniValve(60, 58, true) +
      hz(4, 46, 30, C.CHWS, 'R') + hz(74, 116, 30, C.CHWS, 'L'),

    MAKEUP_UNIT:
      skid(6, 114, 54) +
      `<rect x="10" y="22" width="28" height="31" rx="1.5" fill="#F0F9FF" stroke="${ST}" stroke-width="1.2"/>` +
      `<rect x="11" y="32" width="26" height="20" fill="#BAE6FD"/>` + label(24, 29, 'SOFT', '#0369A1', 5) +
      `<path d="M38 46 H48" stroke="${C.CHWS}" stroke-width="2"/>` +
      `<circle cx="55" cy="44" r="7" fill="#E0F2FE" stroke="${ST}" stroke-width="1.2"/><path d="M52 40 L59 44 L52 48 Z" fill="${C.CHWS}"/>` +
      `<path d="M55 37 V30 H96" fill="none" stroke="${C.CHWS}" stroke-width="2"/>` +
      `<rect x="76" y="34" width="14" height="19" rx="6" fill="#F1F5F9" stroke="${ST}" stroke-width="1.1"/>` +
      `<path d="M83 34 V30" stroke="${ST}" stroke-width="1.2"/>` + gaugeG(70, 24) +
      vt(60, 0, 30, C.GRY, 'T') + miniValve(60, 14, true),

    SUPPLY_HEADER:
      `<path d="M24 38 L20 56 M96 38 L100 56" stroke="${ST}" stroke-width="1.6"/>` +
      `<path d="M18 56 H30 M90 56 H102" stroke="${ST}" stroke-width="1.6"/>` +
      shell(10, 22, 100, 16, '#CCFBF1') +
      [30, 50, 70, 90].map(x => vt(x, 2, 22, C.CHWS, 'B') + miniValve(x, 12, true)).join('') +
      vt(60, 38, 58, C.CHWS, 'T') +
      hz(0, 10, 30, C.CHWS, 'R') +
      gaugeG(40, 30) + `<circle cx="80" cy="30" r="2.2" fill="#fff" stroke="${ST}" stroke-width="0.8"/><line x1="80" y1="28" x2="80" y2="32" stroke="#DC2626" stroke-width="0.8"/>` +
      label(60, 32.6, 'HEADER', '#0F766E', 5.4),

    MANIFOLD:
      `<line x1="4" y1="20" x2="112" y2="20" stroke="${ST}" stroke-width="5.5" stroke-linecap="round"/>` +
      `<line x1="4" y1="20" x2="112" y2="20" stroke="#E2E8F0" stroke-width="3" stroke-linecap="round"/>` +
      miniValve(16, 20) +
      [40, 64, 88].map(x => `<line x1="${x}" y1="20" x2="${x}" y2="58" stroke="${C.CHWS}" stroke-width="2.6"/>` +
        miniValve(x, 33, true) +
        `<path d="M${x - 2.6} 44 L${x + 2.6} 50 L${x - 2.6} 50 L${x + 2.6} 44 Z" fill="#fff" stroke="${ST}" stroke-width="0.8"/><path d="M${x} 47 H${x + 5} M${x + 5} 45 V49" stroke="${ST}" stroke-width="0.8"/>`).join('') +
      gaugeG(28, 12) + `<line x1="28" y1="14.6" x2="28" y2="17" stroke="${ST}" stroke-width="0.8"/>` +
      `<line x1="112" y1="20" x2="118" y2="20" stroke="${C.CHWS}" stroke-width="3"/>`,

    RISER:
      `<path d="M24 58 V8 L60 2 L96 8 V58" fill="#F8FAFC" stroke="${ST}" stroke-width="1.2"/>` +
      [18, 30, 42].map(y => `<line x1="24" y1="${y}" x2="96" y2="${y}" stroke="#CBD5E1" stroke-width="0.8"/>`).join('') +
      `<line x1="52" y1="6" x2="52" y2="58" stroke="${C.CHWS}" stroke-width="3"/>` +
      `<line x1="66" y1="6" x2="66" y2="58" stroke="${C.CHWR}" stroke-width="3"/>` +
      [12, 24, 36, 48].map(y => `<path d="M52 ${y} H40 M66 ${y + 3} H80" stroke-width="1.6" stroke="${ST}"/>` +
        `<rect x="32" y="${y - 2.5}" width="8" height="5" rx="1" fill="#DBEAFE" stroke="${ST}" stroke-width="0.7"/>` +
        `<rect x="80" y="${y + 0.5}" width="8" height="5" rx="1" fill="#FFEDD5" stroke="${ST}" stroke-width="0.7"/>`).join('') +
      label(14, 14, 'RF', '#64748B', 5) + label(14, 54, 'B1', '#64748B', 5) +
      `<path d="M0 56 H52" stroke="${C.CHWS}" stroke-width="3" fill="none"/>`,

    HYD_SEP:
      `<line x1="52" y1="56" x2="50" y2="60" stroke="${ST}" stroke-width="1.6"/><line x1="68" y1="56" x2="70" y2="60" stroke="${ST}" stroke-width="1.6"/>` +
      vessel(48, 2, 24, 55, '#F0FDFA') +
      `<line x1="60" y1="12" x2="60" y2="48" stroke="#14B8A6" stroke-width="1" stroke-dasharray="2 1.5"/>` +
      arrow(60, 22, 'D', '#2563EB') + arrow(60, 40, 'U', '#EA580C') +
      `<rect x="56.5" y="0" width="7" height="3" fill="#E2E8F0" stroke="${ST}" stroke-width="0.8"/>` +
      hz(4, 48, 14, C.CHWS, 'R') + hz(4, 48, 46, C.CHWR, 'R') + hz(72, 116, 14, C.CHWS, 'L') + hz(72, 116, 46, C.CHWR, 'L') +
      label(30, 10, 'PRI', '#64748B', 5) + label(92, 10, 'SEC', '#64748B', 5),

    PHE:
      `<line x1="18" y1="7" x2="108" y2="7" stroke="${ST}" stroke-width="2.4"/>` +
      `<line x1="18" y1="53" x2="108" y2="53" stroke="${ST}" stroke-width="2.4"/>` +
      `<rect x="104" y="5" width="4" height="52" fill="#94A3B8" stroke="${ST}" stroke-width="0.9"/>` +
      `<rect x="24" y="5" width="9" height="52" rx="1" fill="#CBD5E1" stroke="${ST}" stroke-width="1.2"/>` +
      `<rect x="33" y="11" width="50" height="38" fill="#EDE9FE" stroke="${ST}" stroke-width="0.9"/>` +
      Array.from({ length: 16 }, (_, i) => `<line x1="${f(35 + i * 3)}" y1="11" x2="${f(35 + i * 3)}" y2="49" stroke="${i % 2 ? '#7C3AED' : '#60A5FA'}" stroke-width="0.8"/>`).join('') +
      `<rect x="83" y="5" width="8" height="52" rx="1" fill="#CBD5E1" stroke="${ST}" stroke-width="1.2"/>` +
      `<line x1="24" y1="9.5" x2="91" y2="9.5" stroke="${ST}" stroke-width="0.9"/><line x1="24" y1="50.5" x2="91" y2="50.5" stroke="${ST}" stroke-width="0.9"/>` +
      hz(2, 24, 18, C.CHWS, 'R') + hz(2, 24, 42, C.CHWR, 'R') + hz(91, 118, 18, C.PCW, 'L') + hz(91, 118, 42, C.PCW, 'L'),

    SHELL_TUBE_HX:
      `<path d="M30 40 L26 54 H38 L34 40 M86 40 L82 54 H94 L90 40" fill="#CBD5E1" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="10" y="17" width="14" height="24" rx="2" fill="#E2E8F0" stroke="${ST}" stroke-width="1.2"/>` +
      `<line x1="10" y1="29" x2="24" y2="29" stroke="${ST}" stroke-width="0.9"/>` +
      shell(22, 17, 80, 24, '#EDE9FE') +
      [23, 29, 35].map(y => tubes(28, 96, y, '#6D28D9')).join('') +
      [40, 56, 72, 88].map((x, i) => `<line x1="${x}" y1="${i % 2 ? 22 : 17}" x2="${x}" y2="${i % 2 ? 41 : 36}" stroke="${ST}" stroke-width="0.9"/>`).join('') +
      vt(46, 3, 17, C.PCW, 'B') + vt(78, 41, 57, C.PCW, 'T') +
      hz(2, 10, 23, C.CHWS, 'R') + hz(2, 10, 35, C.CHWR, 'R') + `<path d="M102 29 H118" stroke="${C.PCW}" stroke-width="3"/>`,

    AHU:
      `<rect x="4" y="10" width="112" height="40" rx="1.5" fill="#F8FAFC" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M24 10 V50 M36 10 V50 M56 10 V50 M92 10 V50" stroke="${ST}" stroke-width="0.8"/>` +
      `<path d="M8 16 L20 20 M8 24 L20 28 M8 32 L20 36 M8 40 L20 44" stroke="${ST}" stroke-width="1"/>` +
      filter(26, 14, 8, 32) + coil(38, 14, 16, 32, C.CHWS) +
      `<path d="M37 47 H55 V49 H37 Z" fill="#93C5FD" stroke="${ST}" stroke-width="0.6"/>` +
      fan(74, 30, 13, '#2563EB') +
      `<rect x="94" y="14" width="20" height="32" fill="#fff" stroke="#CBD5E1" stroke-width="0.8"/>` + arrow(110, 30, 'R', '#2563EB') +
      `<rect x="4" y="50" width="112" height="3.5" fill="#94A3B8" stroke="${ST}" stroke-width="0.8"/>` +
      `<path d="M42 50 V58 M50 50 V58" stroke-width="2" stroke="${ST}"/>` +
      `<line x1="42" y1="54" x2="42" y2="58" stroke="${C.CHWS}" stroke-width="2.4"/><line x1="50" y1="54" x2="50" y2="58" stroke="${C.CHWR}" stroke-width="2.4"/>`,

    MAU:
      `<rect x="2" y="10" width="116" height="40" rx="1.5" fill="#F8FAFC" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M2 12 L10 8 V52 L2 48" fill="#E2E8F0" stroke="${ST}" stroke-width="1"/>` +
      `<path d="M4 18 l5 2 M4 26 l5 2 M4 34 l5 2 M4 42 l5 2" stroke="${ST}" stroke-width="0.9"/>` +
      filter(12, 14, 6, 32) +
      `<path d="M20 14 L28 22 L20 30 L28 38 L20 46" fill="none" stroke="#94A3B8" stroke-width="1"/><rect x="20" y="14" width="8" height="32" fill="none" stroke="${ST}" stroke-width="0.9"/>` +
      coil(30, 14, 11, 32, '#0891B2', '#ECFEFF') + coil(43, 14, 13, 32, C.CHWS) + coil(58, 14, 9, 32, '#DC2626', '#FEF2F2') +
      fan(84, 30, 13, '#059669') +
      filter(102, 14, 6, 32, '#059669') + arrow(116, 30, 'R', '#059669') +
      `<rect x="2" y="50" width="116" height="3.5" fill="#94A3B8" stroke="${ST}" stroke-width="0.8"/>` +
      `<line x1="47" y1="53.5" x2="47" y2="58" stroke="${C.CHWS}" stroke-width="2.4"/><line x1="53" y1="53.5" x2="53" y2="58" stroke="${C.CHWR}" stroke-width="2.4"/>`,

    PAU:
      `<rect x="12" y="12" width="96" height="36" rx="1.5" fill="#F8FAFC" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M30 12 V48 M50 12 V48 M84 12 V48" stroke="${ST}" stroke-width="0.8"/>` +
      `<path d="M15 18 l12 3 M15 26 l12 3 M15 34 l12 3 M15 42 l12 3" stroke="${ST}" stroke-width="0.9"/>` +
      filter(32, 15, 6, 30) + coil(40, 15, 9, 30, '#0D9488', '#F0FDFA') +
      fan(67, 30, 11.5, '#0D9488') + arrow(104, 30, 'R', '#0D9488') +
      `<rect x="12" y="48" width="96" height="3" fill="#94A3B8" stroke="${ST}" stroke-width="0.8"/>` +
      `<line x1="42" y1="51" x2="42" y2="58" stroke="${C.CHWS}" stroke-width="2.4"/><line x1="47" y1="51" x2="47" y2="58" stroke="${C.CHWR}" stroke-width="2.4"/>`,

    FCU:
      `<path d="M24 2 V16 M96 2 V16" stroke="${ST}" stroke-width="1"/>` +
      `<rect x="10" y="16" width="100" height="28" rx="1.5" fill="#F8FAFC" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M28 18 L40 42 L46 42 L34 18 Z" fill="#EEF2FF" stroke="${ST}" stroke-width="0.9"/>` +
      `<path d="M30.5 22 L42 42 M33 22 L44.5 42" stroke="#6366F1" stroke-opacity="0.6" stroke-width="0.6"/>` +
      `<path d="M26 44 H50 V47 H26 Z" fill="#C7D2FE" stroke="${ST}" stroke-width="0.7"/>` +
      `<path d="M62 30 a8 8 0 1 1 8 8 H62 Z" fill="#fff" stroke="${ST}" stroke-width="1.1"/><circle cx="70" cy="30" r="4" fill="none" stroke="#6366F1" stroke-width="1"/>` +
      `<path d="M86 30 a8 8 0 1 1 8 8 H86 Z" fill="#fff" stroke="${ST}" stroke-width="1.1"/><circle cx="94" cy="30" r="4" fill="none" stroke="#6366F1" stroke-width="1"/>` +
      `<rect x="78" y="27" width="6" height="7" rx="1" fill="#E2E8F0" stroke="${ST}" stroke-width="0.8"/>` +
      arrow(20, 30, 'R', '#94A3B8') + arrow(116, 40, 'R', '#6366F1') +
      `<line x1="36" y1="44" x2="36" y2="58" stroke="${C.CHWS}" stroke-width="2.2"/><line x1="42" y1="47" x2="42" y2="58" stroke="${C.CHWR}" stroke-width="2.2"/>`,

    DCC:
      arrow(30, 10, 'D', '#0284C7') + arrow(60, 10, 'D', '#0284C7') + arrow(90, 10, 'D', '#0284C7') +
      `<rect x="6" y="14" width="8" height="26" rx="3" fill="#DBEAFE" stroke="${ST}" stroke-width="1.1"/>` +
      `<rect x="106" y="14" width="8" height="26" rx="3" fill="#FFEDD5" stroke="${ST}" stroke-width="1.1"/>` +
      coil(14, 16, 92, 22, '#0284C7', '#E0F2FE') +
      label(60, 30, 'DRY COIL', '#0369A1', 6) +
      arrow(30, 52, 'D', '#38BDF8') + arrow(60, 52, 'D', '#38BDF8') + arrow(90, 52, 'D', '#38BDF8') +
      hz(0, 6, 20, C.CHWS, 'R') + hz(114, 120, 34, C.CHWR, 'L'),

    CRAH:
      `<rect x="32" y="2" width="56" height="56" rx="1.5" fill="#F8FAFC" stroke="${ST}" stroke-width="1.3"/>` +
      `<path d="M36 5 H84 M36 7.5 H84 M36 10 H84" stroke="#94A3B8" stroke-width="0.8"/>` +
      filter(36, 12, 48, 6) +
      `<path d="M36 34 L60 20 L84 34" fill="none" stroke="${C.CHWS}" stroke-width="5" stroke-opacity="0.25"/>` +
      `<path d="M36 34 L60 20 L84 34" fill="none" stroke="${ST}" stroke-width="1"/>` +
      fan(50, 46, 7.5, '#0369A1') + fan(70, 46, 7.5, '#0369A1') +
      `<rect x="34" y="55" width="52" height="3" fill="#94A3B8"/>` +
      arrow(50, 60, 'D', '#38BDF8') + arrow(70, 60, 'D', '#38BDF8') +
      hz(2, 32, 26, C.CHWS, 'R') + hz(88, 118, 32, C.CHWR, 'L'),

    INROW:
      `<rect x="10" y="2" width="30" height="56" fill="none" stroke="#94A3B8" stroke-width="0.9" stroke-dasharray="2 1.5"/>` +
      `<rect x="80" y="2" width="30" height="56" fill="none" stroke="#94A3B8" stroke-width="0.9" stroke-dasharray="2 1.5"/>` +
      [8, 14, 20, 26, 32, 38, 44, 50].map(y => `<line x1="13" y1="${y}" x2="37" y2="${y}" stroke="#CBD5E1" stroke-width="2.2"/><line x1="83" y1="${y}" x2="107" y2="${y}" stroke="#CBD5E1" stroke-width="2.2"/>`).join('') +
      `<rect x="44" y="2" width="32" height="56" rx="1.5" fill="#EFF6FF" stroke="${ST}" stroke-width="1.3"/>` +
      fan(60, 14, 6.5, '#2563EB') + fan(60, 30, 6.5, '#2563EB') + fan(60, 46, 6.5, '#2563EB') +
      arrow(116, 30, 'R', '#38BDF8') +
      hz(0, 10, 54, C.CHWS, 'R') + `<path d="M10 54 H44" stroke="${C.CHWS}" stroke-width="2"/>` +
      `<path d="M76 54 H118" stroke="${C.CHWR}" stroke-width="3"/>`,

    PCW_TOOL:
      `<rect x="14" y="10" width="72" height="42" rx="2" fill="#FFFBEB" stroke="${ST}" stroke-width="1.3"/>` +
      `<circle cx="40" cy="30" r="12" fill="#FEF3C7" stroke="${ST}" stroke-width="1.2"/>` +
      `<circle cx="40" cy="30" r="7" fill="#fff" stroke="#D97706" stroke-width="0.9"/><line x1="33" y1="30" x2="47" y2="30" stroke="#B45309" stroke-width="1.3"/>` +
      `<rect x="58" y="16" width="22" height="14" rx="1" fill="#0F172A"/><rect x="60" y="18" width="12" height="2" fill="#FBBF24"/>` +
      `<path d="M58 36 H80 M58 40 H80 M58 44 H74" stroke="#D97706" stroke-width="1"/>` +
      `<rect x="92" y="4" width="5" height="22" fill="#E2E8F0" stroke="${ST}" stroke-width="0.8"/>` +
      `<circle cx="94.5" cy="8" r="1.8" fill="#EF4444"/><circle cx="94.5" cy="13" r="1.8" fill="#F59E0B"/><circle cx="94.5" cy="18" r="1.8" fill="#22C55E"/>` +
      `<rect x="10" y="52" width="80" height="3" fill="#94A3B8"/>` +
      hz(2, 14, 22, C.PCW, 'R') + hz(86, 118, 42, C.PCW, 'L'),

    CDU:
      `<rect x="12" y="3" width="96" height="54" rx="2" fill="#ECFEFF" stroke="${ST}" stroke-width="1.3"/>` +
      `<rect x="18" y="12" width="20" height="36" fill="#EDE9FE" stroke="${ST}" stroke-width="1"/>` +
      Array.from({ length: 7 }, (_, i) => `<line x1="${21 + i * 2.5}" y1="12" x2="${21 + i * 2.5}" y2="48" stroke="${i % 2 ? '#7C3AED' : '#60A5FA'}" stroke-width="0.8"/>`).join('') +
      `<circle cx="52" cy="42" r="6" fill="#EDE9FE" stroke="${ST}" stroke-width="1.1"/><rect x="48" y="27" width="8" height="9" rx="1" fill="#E2E8F0" stroke="${ST}" stroke-width="0.9"/>` +
      `<circle cx="70" cy="42" r="6" fill="#EDE9FE" stroke="${ST}" stroke-width="1.1"/><rect x="66" y="27" width="8" height="9" rx="1" fill="#E2E8F0" stroke="${ST}" stroke-width="0.9"/>` +
      `<path d="M38 20 H86 M38 42 H46 M58 42 H64 M76 42 H86" stroke="${C.TCW}" stroke-width="1.4" fill="none"/>` +
      `<rect x="86" y="20" width="12" height="28" rx="5" fill="#F5F3FF" stroke="${ST}" stroke-width="1"/>` +
      panel(84, 5, 20, 12).replace(/<circle[^>]*>/g, '') +
      label(29, 54, 'HX', '#6D28D9', 5) + label(61, 54, 'PUMP×2', '#6D28D9', 5) +
      hz(2, 12, 18, C.CHWS, 'R') + hz(2, 12, 42, C.CHWR, 'R') + hz(108, 118, 18, C.TCW, 'L') + hz(108, 118, 42, C.TCW, 'L'),

    RACK_MANIFOLD:
      `<rect x="36" y="2" width="48" height="56" rx="2" fill="#FAF5FF" stroke="#C4B5FD" stroke-width="0.9" stroke-dasharray="2 1.5"/>` +
      `<line x1="46" y1="4" x2="46" y2="56" stroke="${C.TCW}" stroke-width="5" stroke-linecap="round"/>` +
      `<line x1="74" y1="4" x2="74" y2="56" stroke="#C084FC" stroke-width="5" stroke-linecap="round"/>` +
      [10, 19, 28, 37, 46].map(y => `<path d="M46 ${y} H54 M74 ${y + 3} H66" stroke="${ST}" stroke-width="1.3"/>` +
        `<circle cx="55.5" cy="${y}" r="1.8" fill="#fff" stroke="${C.TCW}" stroke-width="1"/><circle cx="64.5" cy="${y + 3}" r="1.8" fill="#fff" stroke="#A855F7" stroke-width="1"/>`).join('') +
      `<path d="M2 52 H46" stroke="${C.TCW}" stroke-width="3"/>` + `<rect x="21" y="48.6" width="1.8" height="6.8" fill="${ST}"/>` +
      `<path d="M74 14 H118" stroke="${C.TCW}" stroke-width="3"/>`,

    LIQUID_RACK:
      `<rect x="34" y="2" width="52" height="56" rx="1.5" fill="#1E1B4B" stroke="${ST}" stroke-width="1.3"/>` +
      [6, 14, 22, 30, 38, 46].map(y => `<rect x="38" y="${y}" width="42" height="6.4" rx="0.8" fill="#312E81" stroke="#6366F1" stroke-width="0.6"/>` +
        `<rect x="41" y="${y + 1.6}" width="10" height="3.2" rx="0.6" fill="#7C3AED"/><rect x="54" y="${y + 1.6}" width="10" height="3.2" rx="0.6" fill="#7C3AED"/>` +
        `<circle cx="76" cy="${y + 3.2}" r="0.9" fill="#22C55E"/>`).join('') +
      `<line x1="88" y1="4" x2="88" y2="56" stroke="${C.TCW}" stroke-width="2.4"/><line x1="92" y1="4" x2="92" y2="56" stroke="#C084FC" stroke-width="2.4"/>` +
      label(60, 56.5, 'GPU DLC', '#C4B5FD', 4.6, true) +
      hz(2, 34, 40, C.TCW, 'R') + `<path d="M92 44 H118" stroke="${C.TCW}" stroke-width="3"/>`,

    RDHX:
      `<rect x="26" y="2" width="46" height="56" rx="1.5" fill="#E0E7FF" stroke="${ST}" stroke-width="1.3"/>` +
      [8, 16, 24, 32, 40, 48].map(y => `<rect x="30" y="${y}" width="38" height="5" rx="0.6" fill="#C7D2FE" stroke="#818CF8" stroke-width="0.5"/>`).join('') +
      `<rect x="72" y="2" width="14" height="56" rx="1" fill="#EEF2FF" stroke="${ST}" stroke-width="1.2"/>` +
      Array.from({ length: 13 }, (_, i) => `<line x1="73.5" y1="${5 + i * 4}" x2="84.5" y2="${5 + i * 4}" stroke="#4F46E5" stroke-width="0.7"/>`).join('') +
      `<path d="M73 5 V55" stroke="#4F46E5" stroke-width="1.1"/><path d="M84 5 V55" stroke="#4F46E5" stroke-width="1.1"/>` +
      arrow(98, 20, 'R', '#38BDF8') + arrow(98, 36, 'R', '#38BDF8') + arrow(20, 28, 'R', '#F97316') +
      hz(2, 26, 54, C.CHWS, 'R') + `<path d="M26 54 H78 V58" stroke="${C.CHWS}" stroke-width="1.6" fill="none"/>` +
      `<path d="M82 58 V54 H118" stroke="${C.CHWR}" stroke-width="3" fill="none"/>`
  };

  // 舊版獨立閥件 (88×46，置中於 120×60)，僅供 v8 專案相容顯示
  const LEGACY = {
    CONTROL_2WAY: `<line x1="8" y1="28" x2="80" y2="28" stroke="#475569" stroke-width="2.2"/><polygon points="30,19 44,28 30,37" fill="#fff" stroke="#0F172A" stroke-width="1.6"/><polygon points="58,19 44,28 58,37" fill="#fff" stroke="#0F172A" stroke-width="1.6"/><line x1="44" y1="14" x2="44" y2="28" stroke="#0F172A" stroke-width="1.6"/><rect x="36" y="5" width="16" height="10" rx="2" fill="#E2E8F0" stroke="#475569" stroke-width="1.4"/>`,
    PICV: `<line x1="8" y1="28" x2="80" y2="28" stroke="#0F766E" stroke-width="2.2"/><polygon points="30,19 44,28 30,37" fill="#CCFBF1" stroke="#0F766E" stroke-width="1.6"/><polygon points="58,19 44,28 58,37" fill="#CCFBF1" stroke="#0F766E" stroke-width="1.6"/><line x1="44" y1="14" x2="44" y2="28" stroke="#0F766E" stroke-width="1.6"/><circle cx="44" cy="10" r="5" fill="#fff" stroke="#0F766E" stroke-width="1.5"/>`,
    BALANCING_VALVE: `<line x1="8" y1="26" x2="80" y2="26" stroke="#64748B" stroke-width="2.2"/><polygon points="31,17 44,26 31,35" fill="#fff" stroke="#334155" stroke-width="1.6"/><polygon points="57,17 44,26 57,35" fill="#fff" stroke="#334155" stroke-width="1.6"/><circle cx="44" cy="26" r="3.5" fill="#334155"/><line x1="36" y1="10" x2="52" y2="10" stroke="#334155" stroke-width="2"/><line x1="44" y1="10" x2="44" y2="26" stroke="#334155" stroke-width="1.6"/>`,
    DP_BYPASS_VALVE: `<line x1="8" y1="28" x2="80" y2="28" stroke="#64748B" stroke-width="2.1" stroke-dasharray="4 2"/><polygon points="31,19 44,28 31,37" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><polygon points="57,19 44,28 57,37" fill="#F1F5F9" stroke="#475569" stroke-width="1.5"/><path d="M35 12 C40 6, 48 6, 53 12 Z" fill="#fff" stroke="#475569" stroke-width="1.4"/><line x1="44" y1="12" x2="44" y2="28" stroke="#475569" stroke-width="1.5"/>`,
    Y_STRAINER: `<line x1="8" y1="20" x2="80" y2="20" stroke="#475569" stroke-width="2.4"/><line x1="34" y1="20" x2="50" y2="38" stroke="#475569" stroke-width="4" stroke-linecap="round"/><line x1="34" y1="20" x2="50" y2="38" stroke="#CBD5E1" stroke-width="1.6" stroke-dasharray="2 2"/>`
  };
  Object.entries(LEGACY).forEach(([k, v]) => { SYMBOLS[k] = `<g transform="translate(16 7)">${v}</g>`; });

  function getSymbolSvg(type) {
    // 統一內縮，線端與箭頭不超出 [2..118, 2..58]
    return `<g transform="translate(4 2) scale(0.9333)">${SYMBOLS[type] || SYMBOLS.AHU}</g>`;
  }

  global.HF_SVG = { SYMBOLS, getSymbolSvg, VIEWBOX: VB, W: 120, H: 60 };
})(typeof window !== 'undefined' ? window : globalThis);
