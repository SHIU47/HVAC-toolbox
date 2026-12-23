/* Cleanroom Master Pro — Room layout model (return path / sides / DCC location) and live section schematic */

/* ---------- Layout model ---------- */
const RET_TYPES = {
  floor:   { label: '高架地板', dcc: ['chase', 'subfloor', 'plenum'] },
  wall:    { label: '側牆回風', dcc: ['chase', 'plenum'] },
  ceiling: { label: '天花回風', dcc: ['plenum'] }
};
const DCC_LOCS = { chase: '回風夾道', subfloor: '高架地板下', plenum: '天花靜壓箱' };

// Normalised layout for a room; invalid combinations fall back to the first allowed option
function roomLayout(r) {
  const ret = RET_TYPES[r.ret?.type ?? r.returnType] ? (r.ret?.type ?? r.returnType) : 'floor';
  const L = r.layout || {};
  const allowed = RET_TYPES[ret].dcc;
  return {
    ret,
    sides: ret === 'ceiling' ? 'one' : (L.sides === 'both' ? 'both' : 'one'),
    dcc: allowed.includes(L.dcc) ? L.dcc : allowed[0],
    allowed
  };
}

function setLayout(key, val) {
  const r = getRoom();
  if (!r) return;
  pushHistory();
  if (key === 'ret') {
    setRoomPath(r, 'ret.type', val);
    r.returnType = val;
  } else {
    r.layout = Object.assign({}, r.layout, { [key]: val });
  }
  const L = roomLayout(r);
  r.layout = { sides: L.sides, dcc: L.dcc };
  calcAll();
}

function renderLayoutControls(r) {
  const box = $('layoutCtl');
  if (!box) return;
  const L = roomLayout(r);
  const seg = (key, opts, cur, enabled) =>
    '<div class="seg" role="group">' + Object.keys(opts).map(k =>
      '<button type="button" class="' + (k === cur ? 'active' : '') + '"' +
      (enabled(k) ? '' : ' disabled') +
      ' onclick="setLayout(\'' + key + '\', \'' + k + '\')">' + opts[k] + '</button>').join('') +
    '</div>';
  box.innerHTML =
    '<div class="lc-row"><span class="lc-lbl">回風路徑</span>' +
      seg('ret', { floor: '高架地板', wall: '側牆回風', ceiling: '天花回風' }, L.ret, () => true) + '</div>' +
    '<div class="lc-row"><span class="lc-lbl">回風側</span>' +
      seg('sides', { one: '單側', both: '雙側' }, L.sides, () => L.ret !== 'ceiling') + '</div>' +
    '<div class="lc-row"><span class="lc-lbl">DCC 位置</span>' +
      seg('dcc', DCC_LOCS, L.dcc, k => L.allowed.includes(k)) + '</div>';
}

/* ---------- Section schematic ---------- */
function renderRoomSchematic(r, c) {
  renderLayoutControls(r);
  const box = $('roomSchematic');
  if (!box) return;
  const x = roomDesignContext(r, c);
  const L = roomLayout(r);

  const COL = { sup: '#2F5FD0', ret: '#C7741A', oa: '#3F7D4E', exh: '#6B6A66', water: '#0E8A7E' };
  const both = L.sides === 'both';
  const hasChase = L.ret !== 'ceiling';
  const hasSub = L.ret === 'floor';
  const coilOk = c.dtCoilOk && c.approachOk && !c.chwsCondense;

  // Geometry (viewBox units)
  const W = 780, CW = 46;
  const yPl = 40, yCeil = 92, yFloor = 236;
  const yBot = hasSub ? 278 : yFloor;
  const H = yBot + 34;
  const xOutR = W - 132, xOutL = 78;
  const X1 = hasChase ? xOutR - CW : xOutR;
  const X0 = hasChase && both ? xOutL + CW : xOutL;
  const midX = (X0 + X1) / 2;
  const sideList = hasChase ? (both ? ['R', 'L'] : ['R']) : [];
  const chaseX = s => s === 'R' ? X1 : xOutL;           // left edge of each chase

  const P = [];   // svg parts
  const line = (d, cls, mk) => P.push('<path d="' + d + '" class="' + cls + '"' + (mk ? ' marker-end="url(#mk' + mk + ')"' : '') + '/>');
  const txt = (tx, ty, s, cls, anchor) => P.push('<text x="' + tx + '" y="' + ty + '" class="' + cls + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + s + '</text>');

  // Zones
  P.push('<rect x="' + xOutL + '" y="' + yPl + '" width="' + (xOutR - xOutL) + '" height="' + (yCeil - yPl) + '" fill="url(#gPl)"/>');
  P.push('<rect x="' + X0 + '" y="' + yCeil + '" width="' + (X1 - X0) + '" height="' + (yFloor - yCeil) + '" fill="url(#gRoom)"/>');
  if (hasSub) P.push('<rect x="' + xOutL + '" y="' + yFloor + '" width="' + (xOutR - xOutL) + '" height="' + (yBot - yFloor) + '" fill="url(#gSub)"/>');
  sideList.forEach(s => P.push('<rect x="' + chaseX(s) + '" y="' + yCeil + '" width="' + CW + '" height="' + ((hasSub ? yFloor : yBot) - yCeil) + '" fill="url(#gChase)"/>'));
  if (!(hasChase && both)) P.push('<rect x="' + xOutL + '" y="' + yCeil + '" width="' + (X0 - xOutL) + '" height="' + (yBot - yCeil) + '" fill="#F1EFEA"/>');

  // Zone captions
  txt(xOutL + 10, yPl + 14, 'SUPPLY PLENUM', 'sx-cap');
  if (hasSub) txt(xOutL + 10, yBot - 8, 'SUB-FLOOR', 'sx-cap');
  sideList.forEach(s => P.push('<text class="sx-cap" transform="translate(' + (chaseX(s) + CW / 2 + 3) + ',' + (yCeil + 62) + ') rotate(90)">RETURN CHASE</text>'));

  // Envelope & walls
  P.push('<rect x="' + xOutL + '" y="' + yPl + '" width="' + (xOutR - xOutL) + '" height="' + (yBot - yPl) + '" class="sx-shell"/>');
  const grilleH = 40;
  [['L', X0], ['R', X1]].forEach(([s, wx]) => {
    if (wx === xOutL || wx === xOutR) return;      // outer shell already drawn
    const isRetWall = L.ret === 'wall' && sideList.includes(s);
    P.push('<line x1="' + wx + '" y1="' + yCeil + '" x2="' + wx + '" y2="' + (isRetWall ? yFloor - grilleH : yFloor) + '" class="sx-wall"/>');
    if (isRetWall) P.push('<rect x="' + (wx - 3) + '" y="' + (yFloor - grilleH) + '" width="6" height="' + grilleH + '" class="sx-grille"/>');
    if (hasSub) P.push('<line x1="' + wx + '" y1="' + yFloor + '" x2="' + wx + '" y2="' + (yFloor + 4) + '" class="sx-wall"/>');
  });
  P.push('<line x1="' + X0 + '" y1="' + yCeil + '" x2="' + X1 + '" y2="' + yCeil + '" class="sx-ceil"/>');
  if (hasSub) {
    P.push('<line x1="' + X0 + '" y1="' + yFloor + '" x2="' + X1 + '" y2="' + yFloor + '" class="sx-perf"/>');
  } else if (X0 > xOutL) {
    P.push('<line x1="' + xOutL + '" y1="' + yFloor + '" x2="' + xOutR + '" y2="' + yFloor + '" class="sx-wall"/>');
  }

  // Ceiling: FFUs (and return grilles for ceiling return)
  const nSlots = x.isUdf ? 12 : 8;
  const slotW = 30;
  const slots = Array.from({ length: nSlots }, (_, i) => X0 + 16 + i * ((X1 - X0 - 32 - slotW) / (nSlots - 1)));
  const isGrille = i => L.ret === 'ceiling' && i % 3 === 1;
  slots.forEach((sx, i) => {
    if (isGrille(i)) P.push('<rect x="' + sx + '" y="' + (yCeil - 3) + '" width="' + slotW + '" height="7" class="sx-cgrille"/>');
    else P.push('<rect x="' + sx + '" y="' + (yCeil - 5) + '" width="' + slotW + '" height="10" rx="1.5" class="sx-ffu"/>');
  });

  // Supply streams
  slots.forEach((sx, i) => {
    if (isGrille(i)) return;
    const cx = sx + slotW / 2, y0 = yCeil + 10;
    if (x.isUdf) {
      line('M' + cx + ' ' + y0 + ' V' + (yFloor - 12), 'sx-flow sx-sup', 'Sup');
    } else {
      const dir = i % 2 ? 1 : -1;
      line('M' + cx + ' ' + y0 + ' v34 q0 26 ' + (dir * 24) + ' 40', 'sx-flow sx-sup', 'Sup');
    }
  });

  // Return path inside the room
  if (L.ret === 'floor') {
    [0.18, 0.38, 0.62, 0.82].forEach(f => {
      const fx = X0 + (X1 - X0) * f + 10;
      line('M' + fx + ' ' + (yFloor - 14) + ' V' + (yFloor + 12), 'sx-flow sx-ret', 'Ret');
    });
  } else if (L.ret === 'wall') {
    sideList.forEach(s => {
      const wx = s === 'R' ? X1 : X0, dir = s === 'R' ? 1 : -1;
      line('M' + (wx - dir * 70) + ' ' + (yFloor - 18) + ' H' + (wx - dir * 8), 'sx-flow sx-ret', 'Ret');
    });
  } else {
    slots.forEach((sx, i) => {
      if (!isGrille(i)) return;
      const cx = sx + slotW / 2;
      line('M' + cx + ' ' + (yCeil + 70) + ' V' + (yCeil + 10), 'sx-flow sx-ret', 'Ret');
      line('M' + cx + ' ' + (yCeil - 6) + ' V' + (yPl + 22), 'sx-flow sx-ret');
    });
  }

  // Coils (drawn as finned banks) + return/plenum flow coloured by position relative to the coil
  const coil = (cx, cy, w, h) => {
    P.push('<rect x="' + cx + '" y="' + cy + '" width="' + w + '" height="' + h + '" rx="2" fill="url(#pCoil)" class="sx-coil' + (coilOk ? '' : ' warn') + '"/>');
    return { x: cx, y: cy, w, h };
  };
  const coils = [];
  const plY = yPl + 28;    // plenum flow level

  sideList.forEach(s => {
    const cx0 = chaseX(s), ccx = cx0 + CW / 2, dir = s === 'R' ? -1 : 1;   // dir: toward room centre
    // sub-floor run to the chase
    if (hasSub) {
      const from = midX + dir * -10, to = s === 'R' ? X1 - 2 : X0 + 2;
      if (L.dcc === 'subfloor') {
        const k = coil(s === 'R' ? X1 - 22 : X0 + 8, yFloor + 6, 14, yBot - yFloor - 12);
        coils.push(k);
        line('M' + from + ' ' + (yFloor + 22) + ' H' + (s === 'R' ? k.x - 4 : k.x + k.w + 4), 'sx-flow sx-ret', 'Ret');
      } else {
        line('M' + from + ' ' + (yFloor + 22) + ' H' + to, 'sx-flow sx-ret', 'Ret');
      }
    }
    const preColor = L.dcc === 'subfloor' ? 'sup' : 'ret';
    if (L.dcc === 'chase') {
      const k = coil(cx0 + 8, yCeil + 14, CW - 16, 38);
      coils.push(k);
      line('M' + ccx + ' ' + (hasSub ? yBot - 8 : yFloor - 6) + ' V' + (k.y + k.h + 6), 'sx-flow sx-ret', 'Ret');
      line('M' + ccx + ' ' + (k.y - 4) + ' V' + plY + ' H' + (ccx + dir * 64), 'sx-flow sx-sup', 'Sup');
    } else if (L.dcc === 'plenum') {
      const k = coil(s === 'R' ? X1 - 24 : X0 + 10, yPl + 8, 14, yCeil - yPl - 14);
      coils.push(k);
      line('M' + ccx + ' ' + (hasSub ? yBot - 8 : yFloor - 6) + ' V' + plY + ' H' + (s === 'R' ? k.x + k.w + 4 : k.x - 4), 'sx-flow sx-ret', 'Ret');
      line('M' + (s === 'R' ? k.x - 4 : k.x + k.w + 4) + ' ' + plY + ' H' + (s === 'R' ? k.x - 64 : k.x + k.w + 64), 'sx-flow sx-sup', 'Sup');
    } else {
      line('M' + ccx + ' ' + (yBot - 8) + ' V' + plY + ' H' + (ccx + dir * 64), 'sx-flow sx-' + preColor, preColor === 'sup' ? 'Sup' : 'Ret');
    }
  });
  if (L.ret === 'ceiling') {
    const k = coil(midX - 70, yPl + 12, 140, 14);
    coils.push(k);
    line('M' + (midX - 140) + ' ' + plY + ' H' + (midX - 74), 'sx-flow sx-ret');
    line('M' + (midX + 74) + ' ' + plY + ' H' + (midX + 150), 'sx-flow sx-sup', 'Sup');
  }

  // Chilled-water stubs + DCC callout in the right margin
  const kc = coils[0];
  if (kc) {
    const pipeY1 = kc.y + Math.min(8, kc.h / 3), pipeY2 = kc.y + kc.h - Math.min(8, kc.h / 3);
    P.push('<path d="M' + (kc.x + kc.w) + ' ' + pipeY1 + ' H' + (xOutR + 10) + '" class="sx-water"/>');
    P.push('<path d="M' + (kc.x + kc.w) + ' ' + pipeY2 + ' H' + (xOutR + 10) + '" class="sx-water sx-water-r"/>');
    const ly = Math.max(yPl + 14, Math.min(kc.y + kc.h / 2 - 14, yBot - 30));
    txt(xOutR + 16, ly, 'DCC', 'sx-tag ' + (coilOk ? 'sx-c-water' : 'sx-c-warn'));
    txt(xOutR + 16, ly + 17, 'ΔT ' + fmtD(c.dtCoil, 'dt', 2) + ' ' + u('dt'), 'sx-tag-sub');
    txt(xOutR + 16, ly + 33, 'CHWS ' + fmtD(c.chws, 'temp', 1) + ' ' + u('temp'), 'sx-tag-sub');
  }

  // MAU (outdoor air into plenum) and exhaust
  const mauX = xOutL + (xOutR - xOutL) * 0.36;
  line('M' + mauX + ' 6 V' + (yPl + 12), 'sx-arrow sx-oa', 'Oa');
  txt(mauX + 8, 16, 'MAU ' + fmtD(c.mau, 'airflow', 0) + ' ' + u('airflow'), 'sx-tag sx-c-oa');
  const exY = (yCeil + yFloor) / 2 + 10;
  line('M' + (X0 + 2) + ' ' + exY + ' H12', 'sx-arrow sx-exh', 'Exh');
  txt(12, exY - 10, 'EXH', 'sx-tag');
  txt(12, exY + 18, fmtD(c.toolExhaust + c.baseExhaust, 'airflow', 0), 'sx-tag-sub');

  // Room annotations
  txt(X0 + 12, yCeil + 30, 'FFU × ' + x.ffuQty.toLocaleString() + ' · ' + fmtD(x.ffuV, 'vel', 2) + ' ' + u('vel'), 'sx-tag sx-c-sup');
  txt(X0 + 12, yCeil + 46, fmtD(c.totalFlow, 'airflow', 0) + ' ' + u('airflow') + ' · ' + c.ach.toFixed(0) + ' ACH', 'sx-tag-sub');
  txt(X1 - 12, yCeil + 30, 'T<tspan baseline-shift="sub" font-size="9">SA</tspan> ' + fmtD(c.t_supply_calc, 'temp', 1) + ' ' + u('temp'), 'sx-tag sx-c-sup', 'end');
  txt(X1 - 12, yFloor - 30, 'T<tspan baseline-shift="sub" font-size="9">RA</tspan> ' + fmtD(x.tReturn, 'temp', 1) + ' ' + u('temp'), 'sx-tag sx-c-ret', 'end');
  P.push('<rect x="' + (midX - 96) + '" y="' + (yCeil + 56) + '" width="192" height="54" rx="6" class="sx-card"/>');
  txt(midX, yCeil + 82, fmtD(c.totalHeat, 'heat', 1) + ' ' + u('heat'), 'sx-big', 'middle');
  txt(midX, yCeil + 100, '顯熱負荷 · ISO ' + esc(x.grade) + ' ' + (x.isUdf ? 'UDF' : 'NUDF'), 'sx-tag-sub', 'middle');

  // Caption under the section
  const retTxt = RET_TYPES[L.ret].label + (L.ret !== 'ceiling' ? (both ? '（雙側）' : '（單側）') : '') +
    ' · DCC 於' + DCC_LOCS[L.dcc] + ' · 回風開口 ' + fmtD(c.retFaceV, 'vel', 2) + ' ' + u('vel');
  txt(xOutL, H - 8, retTxt, 'sx-foot');

  const mk = (id, col) => '<marker id="mk' + id + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="' + col + '"/></marker>';
  box.innerHTML =
    '<svg viewBox="0 0 ' + W + ' ' + H + '" class="sx" role="img" aria-label="潔淨室剖面氣流示意">' +
      '<defs>' +
        mk('Sup', COL.sup) + mk('Ret', COL.ret) + mk('Oa', COL.oa) + mk('Exh', COL.exh) +
        '<linearGradient id="gPl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DCE6FA"/><stop offset="1" stop-color="#EEF3FC"/></linearGradient>' +
        '<linearGradient id="gRoom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3F6FD"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient>' +
        '<linearGradient id="gSub" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBF2E4"/><stop offset="1" stop-color="#F6E6CD"/></linearGradient>' +
        '<linearGradient id="gChase" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#F7E8D0"/><stop offset="1" stop-color="#E4EBF9"/></linearGradient>' +
        '<pattern id="pCoil" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#E2F3F0"/><line x1="0" y1="0" x2="0" y2="4" stroke="' + COL.water + '" stroke-width="1.2"/></pattern>' +
      '</defs>' +
      P.join('') +
    '</svg>';

  if ($('roomReadouts')) {
    const ro = (l, v, un, k) => '<div class="ov-readout ro-' + k + '"><span>' + l + '</span><div><b>' + v + '</b><small>' + un + '</small></div></div>';
    $('roomReadouts').innerHTML =
      ro('循環風量', fmtD(c.totalFlow, 'airflow', 0), u('airflow'), 'sup') +
      ro('實際送風溫度', fmtD(c.t_supply_calc, 'temp', 2), u('temp'), 'sup') +
      ro('盤管負荷', fmtD(c.dccTotal, 'heat', 1), u('heat') + ' · ' + (c.dccTotal / 3.51685).toFixed(1) + ' RT', 'water') +
      ro('冰水流量', fmtD(c.chw_LPM, 'flow', 0), u('flow'), 'water') +
      ro('MAU 新風', fmtD(c.mau, 'airflow', 0), u('airflow'), 'oa') +
      ro('總排氣', fmtD(c.toolExhaust + c.baseExhaust, 'airflow', 0), u('airflow'), 'exh');
  }
}
