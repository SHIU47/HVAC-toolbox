(function (global) {
  'use strict';

  // ── 設備卡 SVG (208×150)：標頭 / 細部設備圖 / 銘牌數據 / 內建閥件列 / 接口 ──
  const D = global.HF_EQUIP;
  const SYM = global.HF_SVG;
  const TRIM = global.HF_TRIM;
  const HYD = global.HF_HYD;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const r0 = v => Math.round(v || 0).toLocaleString();
  // 依字寬截斷 (CJK=1、ASCII≈0.56)
  function clip(s, maxU) {
    let u = 0, out = '';
    for (const ch of String(s || '')) {
      u += /[\u2E80-\uFFFF]/.test(ch) ? 1 : 0.56;
      if (u > maxU) return out + '…';
      out += ch;
    }
    return out;
  }
  const r1 = v => (v == null || !Number.isFinite(v)) ? '—' : v.toFixed(1);

  // 銘牌兩行 + 警示
  function nameplate(n, def, comp) {
    const lpm = comp.nodeTotalOutLpm[n.id] || 0;
    const t = comp.temps[n.id] || {};
    const tt = (t.sup != null && t.ret != null) ? `${r1(t.sup)}/${r1(t.ret)}°C` : '';
    const loss = comp.nodeLossInfo[n.id] || { equip: 0 };

    if (def.role === 'source') {
      const si = comp.sourceInfo[n.id];
      if (!si) return { l1: `${r0(lpm)} LPM`, l2: tt };
      if (n.isStandby && n.type === 'DRY_COOLER') return { l1: '冬季 / 過渡季投入', l2: '夏季設計不分攤負荷', c1: '冬季備援', c2: '夏季 0 kW' };
      if (n.isStandby) return { l1: '備用機', l2: si.capRt ? `額定 ${r0(si.capRt)} RT` : '平時不分攤負荷', c1: '備用機', c2: si.capRt ? `${r0(si.capRt)} RT` : '不分攤' };
      const cap = si.capRt ? ` / ${r0(si.capRt)} RT` : '';
      const l1 = `${r0(si.unitRt)} RT${cap}${si.loadPct != null ? ` · ${Math.round(si.loadPct)}%` : ''}`;
      const l2 = si.cop ? `${tt ? tt + ' · ' : ''}${r0(si.kwe)} kWe` : `${tt ? tt + ' · ' : ''}${r0(lpm)} LPM`;
      const c1 = `${r0(si.unitRt)}${si.capRt ? '/' + r0(si.capRt) : ''}RT${si.loadPct != null ? ` ${Math.round(si.loadPct)}%` : ''}`;
      const c2 = si.cop ? `${tt ? tt.replace('.0', '').replace('.0', '') + ' ' : ''}${r0(si.kwe)}kWe` : `${r0(lpm)} LPM`;
      let warn = comp.freezeIds.includes(n.id) ? '凍結' : null;
      if (warn) return { l1, l2, c1, c2, warn };
      if (si.loadPct != null && si.loadPct > 100) warn = '超載';
      else if (si.lowDt) warn = '低ΔT';
      return { l1, l2, c1, c2, warn };
    }
    if (n.type === 'COOLING_TOWER') {
      if (n.isStandby) return { l1: '備用冷卻塔', l2: '平時不分攤排熱', c1: '備用塔', c2: '不分攤' };
      const kw = comp.cwKwByNode[n.id] || 0;
      const ti = comp.towerInfo[n.id] || {};
      return {
        l1: `排熱 ${r0(kw)} kW`, l2: `${r0(ti.lpm)} LPM · ${r1(ti.sup)}/${r1(ti.ret)}°C`,
        c1: `${r0(kw)}kW·${r0(ti.lpm)}LPM`, c2: ti.ret != null ? `${r1(ti.sup)}/${r1(ti.ret)}°C` : '未接主機'
      };
    }
    if (def.cat === 'cat_pump') {
      const pd = comp.pumpDuty[n.id];
      if (n.isStandby) return { l1: '備用機', l2: '平時不分攤流量', c1: '備用泵', c2: '不分攤' };
      if (!pd) return { l1: `${r0(lpm)} LPM`, l2: '' };
      const warn = pd.npshWarn ? '氣蝕' : (pd.perLpm <= 0 ? '無流量' : (pd.motorOver ? '超載' : null));
      return {
        l1: `${r0(pd.perLpm)} LPM × ${pd.duty}${pd.standby ? `+${pd.standby}` : ''} · ${r1(pd.headM)} m`,
        l2: `軸 ${r1(pd.shaftKw)} kW → 馬達 ${D.motorText(pd.motorKw, pd.motorOver)}`,
        c1: `${r0(pd.perLpm)} LPM · ${r1(pd.headM)}m`,
        c2: `${r1(pd.shaftKw)}kW · 馬達${D.motorText(pd.motorKw, pd.motorOver)}`,
        warn
      };
    }
    if (n.type === 'BUFFER_TANK') {
      const ti = comp.tankInfo[n.id];
      return { l1: `${r1(ti?.volM3)} m³ · 滯留 ${r1(ti?.holdMin)} min`, l2: `${r0(lpm)} LPM${ti?.isAuto ? ' · 自動容積' : ''}`, c1: `${r1(ti?.volM3)}m³·${r1(ti?.holdMin)}min`, c2: `${r0(lpm)} LPM` };
    }
    if (n.type === 'EXP_TANK') {
      const lp = comp.waterLoops.find(L => L.exp && L.nodeIds.includes(n.id) && L.volM3 > 0);
      if (!lp) return { l1: '尚未接到系統', l2: '接管後依水量計算', c1: '未接管', c2: '接管計算' };
      return { l1: lp.exp.ok ? `建議 ${r0(Math.ceil(lp.exp.tankL))} L` : '壓力設定錯誤', l2: `系統水量 ${lp.volM3.toFixed(2)} m³`, c1: lp.exp.ok ? `水箱 ${r0(Math.ceil(lp.exp.tankL))}L` : '壓力錯', c2: `水量 ${lp.volM3.toFixed(1)}m³` };
    }
    if (def.role === 'hx') {
      const sk = comp.hxSecKw[n.id] || 0, sl = comp.hxSecLpm[n.id] || 0;
      return {
        l1: `一次 ${r0(lpm)} LPM · ${tt}`,
        l2: `二次 ${r0(sl)} LPM · ${r0(sk)} kW${t.secSup != null ? ` · ${r1(t.secSup)}°C` : ''}`,
        c1: `${r0(sk)}kW · 一${r0(lpm)}`, c2: `二${r0(sl)}LPM ${t.secSup != null ? r1(t.secSup) + '°C' : ''}`,
        warn: comp.hxInfo[n.id]?.cross ? '溫度交叉' : null
      };
    }
    if (def.role === 'terminal') {
      const qty = Number(n.qty) || 1;
      const kw = (Number(n.kw) || 0) * qty;
      const va = comp.valveAuth?.[n.id];
      const warn = va?.lowAuth ? '閥權度' : null;
      const vaTxt = va ? (va.isPicv ? 'PICV' : `β${Math.round(va.authority * 100)}%`) : '';
      return {
        l1: `${r0(kw)} kW${qty > 1 ? ` (${r0(n.kw)}×${qty})` : ''}`,
        l2: `${r0(lpm)} LPM${tt ? ` · ${tt}` : ''}`,
        c1: `${r0(kw)}kW · ${r0(lpm)}LPM`,
        c2: `${t.sup != null ? r1(t.sup) + '/' + r1(t.ret) + '°' : ''}${vaTxt ? ' ' + vaTxt : ''}`,
        warn
      };
    }
    const dn = HYD.selectAutoPipeSize(lpm, D.MATERIALS.steel, comp.fluid).dn;
    return { l1: `${r0(lpm)} LPM · DN${dn}`, l2: `本體 ${r1(loss.equip)} kPa`, c1: `${r0(lpm)}LPM · DN${dn}`, c2: `內阻 ${r1(loss.equip)}kPa` };
  }

  function trimStrip(n, def, comp, W, y) {
    const trim = TRIM.getTrim(n, def);
    const loss = comp.nodeLossInfo[n.id];
    const cnt = TRIM.countItems(trim);
    let x = 10;
    let g = '';
    // 圖示間距依數量自動縮，避免壓到右側 kPa 文字（可用寬約 W-84）
    const nGly = ['in', 'out'].reduce((a, s) => a + TRIM.ORDER.filter(k => Number(trim[s][k]) > 0).length, 0);
    const pitch = nGly ? Math.min(14, (W - 84 - 34) / nGly) : 14;
    const sc = Math.min(1, (pitch - 1.5) / 12);
    const side = (s, lab) => {
      const keys = TRIM.ORDER.filter(k => Number(trim[s][k]) > 0);
      if (!keys.length) return;
      g += `<text x="${x}" y="${y + 8.5}" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="800" fill="#5B687C">${lab}</text>`;
      x += lab.length * 5 + 3;
      keys.forEach(k => {
        g += `<g transform="translate(${x} ${y + 1.5 + (1 - sc) * 5}) scale(${sc})"><title>${esc(TRIM.ITEMS[k].name)}${trim[s][k] > 1 ? ' ×' + trim[s][k] : ''}</title>${TRIM.GLYPH[k]}</g>`;
        x += pitch;
      });
      x += 4;
    };
    side('in', 'IN');
    side('out', 'OUT');
    if (!cnt) g += `<text x="10" y="${y + 8.5}" font-family="Noto Sans TC, sans-serif" font-size="8.5" font-weight="600" fill="#5B687C">無內建閥件</text>`;
    const kpa = loss ? loss.trimKpa : 0;
    g += `<text x="${W - 10}" y="${y + 8.5}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="8.5" font-weight="700" fill="${kpa > 0 ? '#92400E' : '#5B687C'}">${cnt ? `閥件 ${kpa.toFixed(1)} kPa` : ''}</text>`;
    return `<g class="trim-strip">${g}</g>`;
  }

  // 接管口上的隔離閥符號 (畫在卡片外側的管段上)
  function portValves(n, def, comp, trim) {
    let g = '';
    D.getPorts(n).forEach(pt => {
      const connected = (comp.inEdges[n.id] || []).some(e => e.toPortId === pt.id) ||
        (comp.outEdges[n.id] || []).some(e => e.fromPortId === pt.id);
      if (!connected) return;
      const s = pt.flowDir === 'out' ? 'out' : 'in';
      if (!(Number(trim[s].iso) > 0)) return;
      const off = 11;
      let cx = pt.x, cy = pt.y, rot = 0;
      if (pt.dir === 'W') cx -= off; else if (pt.dir === 'E') cx += off;
      else if (pt.dir === 'N') { cy -= off; rot = 90; } else { cy += off; rot = 90; }
      g += `<path transform="translate(${cx} ${cy}) rotate(${rot})" d="M-5 -4 L5 4 L5 -4 L-5 4 Z" fill="#fff" stroke="#0F172A" stroke-width="1.2" pointer-events="none"/>`;
    });
    return g;
  }

  function render(n, comp, opts) {
    const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
    const { w: W, h: H } = D.getSize(n);
    const { isSel, isCrit, lod } = opts;
    const trim = TRIM.getTrim(n, def);
    const np = nameplate(n, def, comp);
    const isSoftWarn = np.warn === '閥權度';
    const borderCol = isSel ? '#2563EB' : (isCrit ? '#F59E0B' : (np.warn ? (isSoftWarn ? '#D97706' : '#DC2626') : '#CBD5E1'));
    const borderW = isSel ? 2.4 : (isCrit ? 2 : (np.warn ? 1.8 : 1.3));
    const duty = D.dutyUnits(n), sb = D.standbyUnits(n);
    const qtyTxt = duty + sb > 1 ? `×${duty}${sb ? '+' + sb : ''}` : '';
    const qw = 12 + qtyTxt.length * 6;
    const qtyChip = qtyTxt
      ? `<rect x="${W - 46 - qw}" y="6" width="${qw}" height="14" rx="7" fill="${def.color}"/><text x="${W - 46 - qw / 2}" y="16" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="800" fill="#fff">${qtyTxt}</text>`
      : '';

    const critPill = isCrit
      ? `<g transform="translate(${W - 46}, -12)"><rect width="44" height="16" rx="8" fill="#B45309" stroke="#FFFFFF" stroke-width="1.2"/><text x="22" y="11" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="8.5" font-weight="700" fill="#FFFFFF">最不利</text></g>`
      : '';
    const warnFill = isSoftWarn ? '#B45309' : '#DC2626';
    const warnPill = np.warn
      ? `<g transform="translate(6, -12)"><rect width="${np.warn.length * 9 + 12}" height="16" rx="8" fill="${warnFill}" stroke="#FFFFFF" stroke-width="1.2"/><text x="${(np.warn.length * 9 + 12) / 2}" y="11" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="8.5" font-weight="700" fill="#FFFFFF">${esc(np.warn)}</text></g>`
      : '';

    const portsHtml = D.getPorts(n).map(pt => {
      const lCol = (D.LOOP_SYSTEMS[pt.loop] || D.LOOP_SYSTEMS.CHWS).color;
      const fillCol = pt.flowDir === 'out' ? lCol : '#FFFFFF';
      return `<g class="port-hit" data-node-id="${n.id}" data-port-id="${pt.id}" transform="translate(${pt.x}, ${pt.y})"><circle r="11" fill="transparent"/><circle class="port-circle" r="4.8" fill="${fillCol}" stroke="${lCol}" stroke-width="2"/></g>`;
    }).join('');

    const shell = (inner, fill = '#FFFFFF') => `
      <g class="svg-node${np.warn ? ' has-warn' : ''}${n.isStandby ? ' standby' : ''}" data-node-id="${n.id}" transform="translate(${n.x}, ${n.y})">
        <rect width="${W}" height="${H}" rx="9" fill="${fill}" stroke="${borderCol}" stroke-width="${lod ? borderW * 1.8 : borderW}"/>
        ${inner}${portsHtml}
      </g>`;

    // 縮到看不清楚時：只留放大的編號與關鍵數值
    if (lod) {
      const tag = String(n.tag || def.abbr);
      const u = [...tag].reduce((s, ch) => s + (/[\u2E80-\uFFFF]/.test(ch) ? 1 : 0.68), 0);
      const key = n.isStandby ? '備用' : (qtyTxt ? qtyTxt + ' ' : '') + (np.warn || (np.c1 || np.l1).split(' · ')[0].replace(/ (\/|×) .*/, '').replace(/ \(.*/, '').replace(/^(排熱|一次) /, ''));
      const ku = [...key].reduce((s, ch) => s + (/[\u2E80-\uFFFF]/.test(ch) ? 1 : 0.68), 0);
      const fs = Math.min(D.VIEW.compact ? 24 : 38, (W - 38) / u), ks = Math.min(D.VIEW.compact ? 16 : 24, (W - 38) / ku);
      const cy = H / 2;
      return shell(`<rect x="3" y="9" width="7" height="${H - 18}" rx="3.5" fill="${np.warn ? warnFill : def.color}"/>
        <text x="${W / 2 + 4}" y="${cy - 4}" text-anchor="middle" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif" font-size="${fs.toFixed(1)}" font-weight="800" fill="#0F172A">${esc(tag)}</text>
        <text x="${W / 2 + 4}" y="${cy + ks * 0.85}" text-anchor="middle" font-family="JetBrains Mono, Noto Sans TC, sans-serif" font-size="${ks.toFixed(1)}" font-weight="700" fill="${np.warn ? (isSoftWarn ? '#92400E' : '#B91C1C') : '#475569'}">${esc(key)}</text>
        ${np.warn ? `<circle cx="${W - 14}" cy="14" r="6" fill="${warnFill}"/>` : ''}`, np.warn ? (isSoftWarn ? '#FFFBEB' : '#FEF2F2') : def.bg);
    }
    // 精簡卡 (192×64)：清晰雙行規格 + 狀態徽章
    if (D.VIEW.compact) {
      const cy = H / 2, hasQ = qtyTxt.length > 0;
      const rightPad = D.OUTS[n.type] ? 16 : 8;
      const tx = 48, avail = W - tx - rightPad;
      const cQty = hasQ ? `<rect x="${W - qw - 8}" y="-8" width="${qw}" height="14" rx="7" fill="${def.color}" stroke="#fff"/><text x="${W - qw / 2 - 8}" y="2.2" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="800" fill="#fff">${qtyTxt}</text>` : '';
      const sbPill = n.isStandby ? `<rect x="${W - 40 - (hasQ ? qw + 4 : 0)}" y="-8" width="32" height="14" rx="7" fill="#475569" stroke="#fff"/><text x="${W - 24 - (hasQ ? qw + 4 : 0)}" y="2.2" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="8.5" font-weight="700" fill="#fff">備用</text>` : '';
      const cCrit = isCrit ? `<g transform="translate(${W - 46 - (hasQ ? qw + 4 : 0)}, -12)"><rect width="42" height="15" rx="7.5" fill="#B45309" stroke="#FFFFFF" stroke-width="1.2"/><text x="21" y="10.5" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="8" font-weight="700" fill="#FFFFFF">最不利</text></g>` : '';
      return shell(`<rect width="5" height="${H - 14}" y="7" rx="2.5" fill="${np.warn ? warnFill : def.color}"/>
        <title>${esc(`${n.tag || def.abbr} · ${def.name}\n${np.l1}\n${np.l2}`)}</title>
        <svg x="8" y="${cy - 12}" width="36" height="24" viewBox="${SYM.VIEWBOX}">${SYM.getSymbolSvg(n.type)}</svg>
        <text x="${tx}" y="${cy - 10}" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif" font-size="11.5" font-weight="800" fill="#0F172A">${esc(clip(n.tag || def.abbr, avail / 11.2))}</text>
        ${cQty}${sbPill}${cCrit}${warnPill}
        <text x="${tx}" y="${cy + 5.5}" font-family="JetBrains Mono, Noto Sans TC, sans-serif" font-size="10" font-weight="700" fill="${np.warn ? (isSoftWarn ? '#92400E' : '#B91C1C') : '#1E293B'}">${esc(clip(np.c1 || np.l1, avail / 9.8))}</text>
        <text x="${tx}" y="${cy + 19.5}" font-family="JetBrains Mono, Noto Sans TC, sans-serif" font-size="9.5" font-weight="600" fill="#475569">${esc(clip(np.c2 || np.l2, avail / 9.2))}</text>`);
    }

    // 銘牌與閥件列貼齊卡片底部，圖示置中；集管右側有整排出口，銘牌內縮避開
    const inset = D.OUTS[n.type] ? 16 : 8, room = W - inset * 2 - 8;
    const plateY = H - 50, symY = 27 + (plateY - 96) / 2;
    return `
      <g class="svg-node${np.warn ? ' has-warn' : ''}${n.isStandby ? ' standby' : ''}" data-node-id="${n.id}" transform="translate(${n.x}, ${n.y})">
        <rect width="${W}" height="${H}" rx="10" fill="#FFFFFF" stroke="${borderCol}" stroke-width="${borderW}" filter="url(#nodeShadow)"/>
        <path d="M 0 10 Q 0 0 10 0 L ${W - 10} 0 Q ${W} 0 ${W} 10 L ${W} 26 L 0 26 Z" fill="${def.bg}"/>
        <rect x="0" y="10" width="4" height="${H - 20}" rx="2" fill="${def.color}"/>
        <line x1="0" y1="26" x2="${W}" y2="26" stroke="#E2E8F0" stroke-width="1"/>
        <text x="12" y="17.5" font-family="Plus Jakarta Sans, Noto Sans TC, sans-serif" font-size="11.5" font-weight="800" fill="#0F172A"><title>${esc(n.tag || def.abbr)}</title>${esc(clip(n.tag || def.abbr, qtyChip ? (W - 62 - qw) / 11.5 : 11))}</text>
        ${qtyChip}
        <rect x="${W - 42}" y="6" width="34" height="14" rx="4" fill="#fff" stroke="${def.color}" stroke-opacity="0.45"/>
        <text x="${W - 25}" y="16" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" font-weight="800" fill="${def.color}">${def.abbr}</text>
        <svg x="34" y="${symY}" width="140" height="70" viewBox="${SYM.VIEWBOX}" overflow="visible">${SYM.getSymbolSvg(n.type)}</svg>
        <rect x="${inset}" y="${plateY}" width="${W - inset * 2}" height="27" rx="6" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.9"/>
        <text x="${W / 2}" y="${plateY + 11}" text-anchor="middle" font-family="JetBrains Mono, Noto Sans TC, sans-serif" font-size="9.5" font-weight="800" fill="#0F172A"><title>${esc(np.l1)}</title>${esc(clip(np.l1, room / 9.6))}</text>
        <text x="${W / 2}" y="${plateY + 22.5}" text-anchor="middle" font-family="JetBrains Mono, Noto Sans TC, sans-serif" font-size="8.8" font-weight="600" fill="#475569"><title>${esc(np.l2)}</title>${esc(clip(np.l2, room / 8.9))}</text>
        ${trimStrip(n, def, comp, W, H - 19)}
        ${critPill}${warnPill}
        ${portValves(n, def, comp, trim)}
        ${portsHtml}
      </g>`;
  }

  global.HF_CARD = { render, nameplate };
})(typeof window !== 'undefined' ? window : globalThis);
