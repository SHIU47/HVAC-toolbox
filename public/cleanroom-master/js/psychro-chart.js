/* Cleanroom Master Pro — Psychrometric chart (SVG): numbered state points + state table, full / zoomed view */

const PSY_VIEW = { mode: 'full' };

function setPsyView(mode) {
  PSY_VIEW.mode = mode === 'zoom' ? 'zoom' : 'full';
  document.querySelectorAll('#psyViewSeg button').forEach(b => b.classList.toggle('active', b.dataset.v === PSY_VIEW.mode));
  renderPsychroChart();
}

function renderPsychroChart() {
  const box = $('psyChart');
  if (!box) return;
  const r = getRoom();
  if (!r) return;
  const c = calcRoom(r);
  const b = project.basis || DESIGN_DEFAULTS;
  const P = num(b.pressure_kPa, 101.325);

  /* ---- Psychrometrics at site pressure (same saturation fit as the engine) ---- */
  const pws = t => 0.61078 * Math.exp(17.27 * t / (t + 237.7));          // kPa
  const Wof = (t, phi) => { const pw = phi * pws(t); return 621.945 * pw / (P - pw); };   // g/kg
  const hOf = (t, w) => 1.006 * t + w / 1000 * (2501 + 1.86 * t);         // kJ/kg
  const tOfH = (h, w) => (h - 2.501 * w) / (1.006 + 0.00186 * w);
  const tAt = (phi, w) => {                                               // DB where the φ-curve reaches W
    let lo = -20, hi = 70;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (Wof(m, phi) < w) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const state = (t, w) => {
    const pw = P * w / (621.945 + w);
    const lnr = Math.log(pw / 0.61078);
    return { t, w, rh: Math.min(100, pw / pws(t) * 100), h: hOf(t, w), dp: 237.7 * lnr / (17.27 - lnr) };
  };

  /* ---- State points ---- */
  const WR = c.psy.W_g;
  const P_ = [];
  const oa = calcPsychroFromDBWB(b.oa?.db, b.oa?.wb, P);
  if (oa) P_.push({ k: 'O', name: '外氣 OA', ...state(oa.db, oa.W_g), col: '#3F7D4E' });
  let lv = null;
  if (c.mau > 0) {
    lv = calcMAULeaving(r, b, c.mau, P, oa ? oa.W_kg : Infinity, oa ? oa.db : Infinity);
    P_.push({ k: 'M', name: 'MAU 出風', ...state(lv.t_lv, lv.W_lv * 1000), col: lv.lvStatus === 'OK' ? '#3F7D4E' : '#B86A0C' });
  }
  P_.push({ k: 'R', name: '室內 / 回風', ...state(c.tReturn, WR), col: '#131821' });
  P_.push({ k: 'C', name: 'DCC 出風', ...state(c.tReturn - c.dtCoil, WR), col: '#0E8A7E' });
  P_.push({ k: 'S', name: 'FFU 送風', ...state(c.t_supply_calc, WR), col: '#2F5FD0' });
  P_.push({ k: 'D', name: '室內露點', ...state(tAt(1, WR), WR), col: '#7C8596' });
  // Worst case inside the control band (T + tol, RH + tol): its dew point governs dry-coil condensation
  const tU = c.tReturn + c.tTol, rhU = Math.min(0.99, (num(r.env?.rh ?? r.rh, 45) + c.rhTol) / 100);
  if (c.tTol > 0 || c.rhTol > 0) P_.push({ k: 'U', name: '公差上限', ...state(tU, Wof(tU, rhU)), col: '#B86A0C' });
  P_.forEach((p, i) => { p.no = i + 1; });
  const pt = k => P_.find(p => p.k === k);

  /* ---- Range ---- */
  const zoom = PSY_VIEW.mode === 'zoom';
  let tMin, tMax, wMin, wMax;
  if (zoom) {
    const ts = [pt('D').t, c.chws, c.tReturn, pt('M')?.t, pt('U')?.t, c.dpMax].filter(v => v != null);
    tMin = Math.floor(Math.min(...ts) - 2);
    tMax = Math.ceil(Math.max(...ts) + 2);
    const ws = [WR, pt('M')?.w, pt('U')?.w].filter(v => v != null);
    wMin = Math.max(0, Math.floor(Math.min(...ws) - 1.5));
    wMax = Math.ceil(Math.max(...ws) + 1.5);
  } else {
    tMin = 0;
    tMax = Math.max(40, Math.ceil(((pt('O')?.t ?? 0) + 4) / 5) * 5);
    wMin = 0;
    wMax = Math.max(20, Math.ceil(((pt('O')?.w ?? 0) + 3) / 2) * 2);
  }
  const tStep = zoom ? 1 : 5, wStep = zoom ? 0.5 : 2;

  const Wd = 720, Hd = 450, mL = 16, mR = 56, mT = 28, mB = 46;
  const X = t => mL + (t - tMin) / (tMax - tMin) * (Wd - mL - mR);
  const Y = w => Hd - mB - (w - wMin) / (wMax - wMin) * (Hd - mT - mB);
  const x0 = X(tMin), x1 = X(tMax), y0 = Y(wMin), y1 = Y(wMax);
  const f1 = v => v.toFixed(1);
  const S = [];

  // Curve sampler: φ-curve from tMin to where it leaves the plot (top or right)
  const curve = phi => {
    const tEnd = Math.min(tMax, Wof(tMax, phi) > wMax ? tAt(phi, wMax) : tMax);
    const tBeg = Math.max(tMin, Wof(tMin, phi) < wMin ? tAt(phi, wMin) : tMin);
    if (tEnd <= tBeg) return null;
    const n = Math.max(40, Math.round((tEnd - tBeg) / (tMax - tMin) * 160));
    let d = '';
    for (let i = 0; i <= n; i++) {
      const t = tBeg + (tEnd - tBeg) * i / n;
      d += (i ? 'L' : 'M') + f1(X(t)) + ' ' + f1(Y(Math.min(wMax, Wof(t, phi))));
    }
    return { d, tEnd, tBeg };
  };

  /* ---- Defs: clip to the region under saturation inside the frame, arrow markers ---- */
  const sat = curve(1);
  const satArea = sat.d + ' L' + f1(x1) + ' ' + f1(Y(Math.min(wMax, Wof(tMax, 1)))) + ' L' + f1(x1) + ' ' + f1(y0) + ' L' + f1(X(sat.tBeg)) + ' ' + f1(y0) + 'Z';
  const mk = (id, col) => '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1L10 5L0 9z" fill="' + col + '"/></marker>';
  S.push('<defs><clipPath id="pcClip"><path d="' + satArea + '"/></clipPath><clipPath id="pcFrame"><rect x="' + x0 + '" y="' + y1 + '" width="' + (x1 - x0) + '" height="' + (y0 - y1) + '"/></clipPath>' +
    mk('pcA-mau', '#3F7D4E') + mk('pcA-lat', '#7FA98A') + mk('pcA-dcc', '#0E8A7E') + mk('pcA-room', '#C7741A') + '</defs>');
  S.push('<path d="' + satArea + '" class="pc-area"/>');

  /* ---- Grid: DB verticals up to saturation, W horizontals from saturation to the right ---- */
  for (let t = Math.ceil(tMin / tStep) * tStep; t <= tMax + 1e-9; t += tStep) {
    const top = Math.min(wMax, Wof(t, 1));
    if (top > wMin) S.push('<line x1="' + f1(X(t)) + '" y1="' + f1(y0) + '" x2="' + f1(X(t)) + '" y2="' + f1(Y(top)) + '" class="pc-grid"/>');
    S.push('<text x="' + f1(X(t)) + '" y="' + (y0 + 16) + '" class="pc-tick" text-anchor="middle">' + (+t.toFixed(1)) + '</text>');
  }
  for (let w = Math.ceil(wMin / wStep) * wStep; w <= wMax + 1e-9; w += wStep) {
    const tl = Math.max(tMin, tAt(1, w));
    if (tl < tMax) S.push('<line x1="' + f1(X(tl)) + '" y1="' + f1(Y(w)) + '" x2="' + f1(x1) + '" y2="' + f1(Y(w)) + '" class="pc-grid"/>');
    S.push('<text x="' + (x1 + 8) + '" y="' + f1(Y(w) + 4) + '" class="pc-tick">' + (+w.toFixed(1)) + '</text>');
  }

  /* ---- Enthalpy lines (light), labels just outside the saturation curve ---- */
  const hStep = zoom ? 2 : 10;
  const hLo = Math.ceil(hOf(tMin, wMin) / hStep) * hStep, hHi = hOf(tMax, Math.min(wMax, Wof(tMax, 1)));
  S.push('<g clip-path="url(#pcClip)">');
  const hLabels = [];
  for (let h = hLo; h <= hHi; h += hStep) {
    // saturation point on this h line
    let lo = -20, hi = 70;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (hOf(m, Wof(m, 1)) < h) lo = m; else hi = m; }
    const ts = lo, ws = Wof(ts, 1);
    const ta = tOfH(h, wMin);
    S.push('<line x1="' + f1(X(ts)) + '" y1="' + f1(Y(ws)) + '" x2="' + f1(X(ta)) + '" y2="' + f1(y0) + '" class="pc-hline"/>');
    if (ws <= wMax && ws >= wMin && ts >= tMin) hLabels.push([X(ts), Y(ws), h]);
  }
  S.push('</g>');
  hLabels.forEach(([hx, hy, h]) => S.push('<text x="' + f1(hx - 5) + '" y="' + f1(hy - 4) + '" class="pc-hlab" text-anchor="end">' + h + '</text>'));
  if (hLabels.length) {
    const [hx, hy] = hLabels[Math.floor(hLabels.length / 2)];
    S.push('<text x="' + f1(hx - 34) + '" y="' + f1(hy - 16) + '" class="pc-hlab pc-hcap" text-anchor="end">h kJ/kg</text>');
  }

  /* ---- RH curves, labelled along the curve where it leaves the frame ---- */
  const rhSet = zoom ? [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] : [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  rhSet.forEach(phi => {
    const cv = curve(phi);
    if (!cv) return;
    S.push('<path d="' + cv.d + '" class="pc-rh' + (Math.round(phi * 100) % 20 === 0 ? ' pc-rh-major' : '') + '"/>');
    if (zoom || Math.round(phi * 100) % 20 === 0) {
      const tl = cv.tEnd - (tMax - tMin) * 0.035;
      const ax = X(tl), ay = Y(Wof(tl, phi));
      const bx = X(tl + 0.3), by = Y(Wof(tl + 0.3, phi));
      const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
      if (ay > y1 + 6 && ay < y0 - 6) {
        S.push('<text transform="translate(' + f1(ax) + ',' + f1(ay - 4) + ') rotate(' + f1(ang) + ')" class="pc-rhlab" text-anchor="end">' + Math.round(phi * 100) + '%</text>');
      }
    }
  });
  S.push('<path d="' + sat.d + '" class="pc-sat"/>');

  /* ---- Room design band (T ± tol, RH ± tol) ---- */
  const tolT = c.tTol, tolRH = c.rhTol / 100;
  const rhR = num(r.env?.rh ?? r.rh, 45) / 100;
  const bandPts = [];
  for (let i = 0; i <= 12; i++) { const t = c.tReturn - tolT + 2 * tolT * i / 12; bandPts.push([t, rhR - tolRH]); }
  for (let i = 12; i >= 0; i--) { const t = c.tReturn - tolT + 2 * tolT * i / 12; bandPts.push([t, rhR + tolRH]); }
  S.push('<path d="M' + bandPts.map(([t, p]) => f1(X(t)) + ' ' + f1(Y(Wof(t, p)))).join(' L') + 'Z" class="pc-band" clip-path="url(#pcFrame)"><title>室內設計範圍 ±' + tolT + ' °C / ±' + Math.round(tolRH * 100) + ' %RH</title></path>');

  /* ---- Dew-point margin band between Tdp and CHWS ---- */
  const dpT = pt('U') ? tAt(1, pt('U').w) : pt('D').t, chws = c.chws;
  const mCls = c.chwsCondense ? 'fail' : (c.chwsTight ? 'warn' : 'ok');
  const bx0 = X(Math.min(dpT, chws)), bx1 = X(Math.max(dpT, chws));
  S.push('<rect x="' + f1(bx0) + '" y="' + f1(y1) + '" width="' + f1(Math.max(1, bx1 - bx0)) + '" height="' + f1(y0 - y1) + '" class="pc-mband pc-' + mCls + '" clip-path="url(#pcClip)"/>');
  S.push('<line x1="' + f1(X(chws)) + '" y1="' + f1(y0) + '" x2="' + f1(X(chws)) + '" y2="' + f1(Y(Math.min(wMax, Wof(chws, 1)))) + '" class="pc-chws"/>');
  S.push('<text x="' + f1(X(chws) + 5) + '" y="' + f1(y0 - 8) + '" class="pc-chwslab">CHWS ' + chws.toFixed(1) + ' °C</text>');
  S.push('<text x="' + f1(X(chws) + 5) + '" y="' + f1(y0 - 22) + '" class="pc-marglab pc-' + mCls + '">裕度 ' + c.dpMargin.toFixed(1) + ' K</text>');

  /* ---- Processes ---- */
  const seg = (a, z, cls, title) => {
    if (!a || !z) return;
    const ax = X(a.t), ay = Y(a.w), zx = X(z.t), zy = Y(z.w);
    const L = Math.hypot(zx - ax, zy - ay);
    if (L < 4) return;
    const ux = (zx - ax) / L, uy = (zy - ay) / L, pad = 10;    // stop short of the markers
    S.push('<line x1="' + f1(ax + ux * pad) + '" y1="' + f1(ay + uy * pad) + '" x2="' + f1(zx - ux * pad) + '" y2="' + f1(zy - uy * pad) + '" class="pc-proc pc-p-' + cls + '" marker-end="url(#pcA-' + cls + ')"><title>' + title + '</title></line>');
  };
  S.push('<g clip-path="url(#pcFrame)">');
  seg(pt('O'), pt('M'), 'mau', 'MAU 冷卻除濕：外氣 → MAU 出風');
  seg(pt('M'), pt('R'), 'lat', 'MAU 空氣吸收室內潛熱');
  seg(pt('R'), pt('C'), 'dcc', 'DCC 乾冷卻（含濕量不變）');
  seg(pt('S'), pt('R'), 'room', '送風吸收室內顯熱');
  S.push('</g>');

  /* ---- Numbered markers ---- */
  P_.forEach(p => {
    if (p.t < tMin || p.t > tMax || p.w < wMin || p.w > wMax) return;
    const px = X(p.t), py = Y(p.w);
    S.push('<g class="pc-mk"><circle cx="' + f1(px) + '" cy="' + f1(py) + '" r="8.5" fill="' + p.col + '"/>' +
      '<text x="' + f1(px) + '" y="' + f1(py + 3.6) + '" text-anchor="middle">' + p.no + '</text>' +
      '<title>' + p.no + '. ' + p.name + ' — ' + p.t.toFixed(1) + ' °C · ' + p.rh.toFixed(0) + ' % · ' + p.w.toFixed(2) + ' g/kg</title></g>');
  });

  /* ---- Frame & axis titles ---- */
  S.push('<rect x="' + x0 + '" y="' + y1 + '" width="' + (x1 - x0) + '" height="' + (y0 - y1) + '" class="pc-frame"/>');
  S.push('<text x="' + f1((x0 + x1) / 2) + '" y="' + (Hd - 8) + '" class="pc-axis" text-anchor="middle">乾球溫度 °C</text>');
  S.push('<text x="' + (x1 + 8) + '" y="' + (y1 - 14) + '" class="pc-axis pc-axis-sm">W g/kg</text>');
  S.push('<text x="' + (x0 + 8) + '" y="' + (y1 + 16) + '" class="pc-tick">P = ' + P.toFixed(2) + ' kPa</text>');

  box.innerHTML = '<svg viewBox="0 0 ' + Wd + ' ' + Hd + '" class="pc" role="img" aria-label="空氣線圖">' + S.join('') + '</svg>';

  /* ---- State table ---- */
  if ($('psyTable')) {
    $('psyTable').innerHTML =
      '<table class="pc-tbl"><thead><tr><th></th><th>狀態點</th><th>DB °C</th><th>RH %</th><th>W g/kg</th><th>h kJ/kg</th><th>Tdp °C</th></tr></thead><tbody>' +
      P_.map(p => '<tr><td><span class="pc-no" style="background:' + p.col + '">' + p.no + '</span></td><td>' + p.name + '</td>' +
        '<td>' + p.t.toFixed(1) + '</td><td>' + p.rh.toFixed(0) + '</td><td>' + p.w.toFixed(2) + '</td><td>' + p.h.toFixed(1) + '</td><td>' + p.dp.toFixed(1) + '</td></tr>').join('') +
      '</tbody></table>' +
      '<dl class="pc-proc-list">' +
        (oa ? '<dt class="pc-l-mau"></dt><dd>' + (pt('O').no) + '→' + (pt('M')?.no ?? '') + ' MAU 冷卻除濕 Δh ' + (pt('O').h - (pt('M')?.h ?? pt('O').h)).toFixed(1) + ' kJ/kg</dd>' : '') +
        (lv ? '<dt class="pc-l-lat"></dt><dd>' + pt('M').no + '→' + pt('R').no + ' 吸收潛熱 ΔW ' + (WR - pt('M').w).toFixed(2) + ' g/kg</dd>' : '') +
        '<dt class="pc-l-dcc"></dt><dd>' + pt('R').no + '→' + pt('C').no + ' DCC 乾冷卻 ΔT ' + c.dtCoil.toFixed(2) + ' K</dd>' +
        '<dt class="pc-l-room"></dt><dd>' + pt('S').no + '→' + pt('R').no + ' 吸收室內顯熱 ΔT ' + c.dtRoom.toFixed(2) + ' K</dd>' +
      '</dl>';
  }

  if ($('psyNote')) {
    $('psyNote').innerHTML = oa ? '' :
      '外氣條件未設定，圖上不含外氣與 MAU 冷卻除濕線段。<button class="btn btn-sm" onclick="switchTab(\'basis\')">前往設計基準設定</button>';
  }
  if ($('psyRoomName')) $('psyRoomName').innerText = r.name;
}
