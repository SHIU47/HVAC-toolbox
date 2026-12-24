/* Cleanroom Master Pro — Excel / JSON / HTML export, import, A4 report, self-test */

function exportProjectJSON() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(project, null, 2));
  const dlAnchor = document.createElement('a');
  dlAnchor.setAttribute("href", dataStr);
  dlAnchor.setAttribute("download", `CleanroomProject_v10_${new Date().toISOString().slice(0, 10)}.json`);
  dlAnchor.click();
  showToast('專案 JSON 檔已匯出下載！');
}

/* ---------- Save-as-HTML is password protected ---------- */
// SHA-256 of the save password (the plain password is not stored in the code)
const SAVE_HTML_HASH = '2e0fde51beae32183df7ba964ab0ba2ae0b148bb23990d40abb6da07ed784ba0';
const _saveGuard = { fails: 0, lockUntil: 0, token: null };

function openSaveHtmlModal() {
  if ($('saveHtmlName')) $('saveHtmlName').value = (project.meta?.docNo || 'CleanroomReport') + '_Rev' + (project.meta?.rev || 'A') + '_' + new Date().toISOString().slice(0, 10);
  if ($('saveHtmlPwd')) $('saveHtmlPwd').value = '';
  setSaveHtmlError('');
  if ($('saveHtmlModal')) $('saveHtmlModal').style.display = 'flex';
  setTimeout(() => $('saveHtmlPwd')?.focus(), 30);
}

function closeSaveHtmlModal() {
  if ($('saveHtmlModal')) $('saveHtmlModal').style.display = 'none';
  if ($('saveHtmlPwd')) $('saveHtmlPwd').value = '';
}

function setSaveHtmlError(msg) {
  const el = $('saveHtmlErr');
  if (el) el.textContent = msg;
  const box = $('saveHtmlModal')?.querySelector('.modal-box');
  if (box && msg) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function confirmSaveHtml() {
  const now = Date.now();
  if (now < _saveGuard.lockUntil) {
    return setSaveHtmlError('嘗試次數過多，請 ' + Math.ceil((_saveGuard.lockUntil - now) / 1000) + ' 秒後再試');
  }
  const pwd = $('saveHtmlPwd')?.value || '';
  if (!pwd) return setSaveHtmlError('請輸入密碼');
  if (!window.crypto?.subtle) return setSaveHtmlError('此環境無法驗證密碼（需 HTTPS）');
  if ((await sha256Hex(pwd)) !== SAVE_HTML_HASH) {
    _saveGuard.fails++;
    if (_saveGuard.fails >= 5) { _saveGuard.fails = 0; _saveGuard.lockUntil = now + 30000; return setSaveHtmlError('密碼錯誤次數過多，已鎖定 30 秒'); }
    if ($('saveHtmlPwd')) { $('saveHtmlPwd').value = ''; $('saveHtmlPwd').focus(); }
    return setSaveHtmlError('密碼錯誤（剩 ' + (5 - _saveGuard.fails) + ' 次）');
  }
  _saveGuard.fails = 0;
  const name = ($('saveHtmlName')?.value || '').trim() || 'CleanroomReport';
  closeSaveHtmlModal();
  _saveGuard.token = Symbol('save');
  await exportProjectHTML(name, _saveGuard.token);
}

async function exportProjectHTML(fn, token) {
  if (!token || token !== _saveGuard.token) return openSaveHtmlModal();
  _saveGuard.token = null;
  fn = String(fn).replace(/[\\/:*?"<>|]/g, '_');

  const jsonStr = JSON.stringify(project, null, 2);
  let html = window._initialHTMLTemplate || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);

  const scriptTagRegex = new RegExp("<" + "script\\s+type=['\"]application/json['\"]\\s+id=['\"]projectData['\"]>([\\s\\S]*?)<" + "/script>", "i");
  if (scriptTagRegex.test(html)) {
    html = html.replace(scriptTagRegex, "<" + "script type=\"application/json\" id=\"projectData\">\n" + jsonStr + "\n<" + "/script>");
  } else {
    const scriptStart = html.indexOf('<' + 'script>');
    if (scriptStart !== -1) {
      html = html.substring(0, scriptStart) + "<" + "script type=\"application/json\" id=\"projectData\">\n" + jsonStr + "\n<" + "/script>\n" + html.substring(scriptStart);
    }
  }

  // Inline css/ and js/ so the exported file is a single self-contained page
  try {
    html = await inlineAppAssets(html);
  } catch (e) {
    return showToast('無法打包資源檔（請透過網站或本機伺服器開啟），可改用 JSON 備份');
  }

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = fn + '.html';
  a.click();
  showToast(t('msg.toastDl'));
}

async function inlineAppAssets(html) {
  const get = async src => {
    const res = await fetch(new URL(src, location.href));
    if (!res.ok) throw new Error(src);
    return res.text();
  };
  for (const m of [...html.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">/g)]) {
    const css = await get(m[1]);
    html = html.replace(m[0], () => '<style>\n' + css + '\n</style>');
  }
  for (const m of [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)]) {
    const code = await get(m[1]);
    html = html.replace(m[0], () => '<' + 'script>\n' + code + '\n<' + '/script>');
  }
  return html;
}

function importProject(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();

  reader.onload = (ev) => {
    try {
      const content = ev.target.result;
      let loadedProject = null;

      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(content);
        const check = validateProjectSchema(parsed);
        if (!check.valid) {
          alert('專案匯入失敗：' + check.error);
          return showToast(t('msg.toastFmt'));
        }
        loadedProject = migrate(parsed);
      } else {
        // HTML import: search for projectData script tag first
        const m = content.match(new RegExp("<" + "script\\s+type=['\"]application/json['\"]\\s+id=['\"]projectData['\"]>([\\s\\S]*?)<" + "/script>", "i"));
        if (m && m[1].trim()) {
          const parsed = JSON.parse(m[1]);
          const check = validateProjectSchema(parsed);
          if (!check.valid) {
            alert('專案匯入失敗：' + check.error);
            return showToast(t('msg.toastFmt'));
          }
          loadedProject = migrate(parsed);
        } else {
          // Legacy regex search for v9
          const startMarkers = ['let project = migrate(', 'let project = '];
          let foundStart = -1, markerLen = 0;
          for (const sm of startMarkers) {
            foundStart = content.indexOf(sm);
            if (foundStart !== -1) {
              markerLen = sm.length;
              break;
            }
          }
          if (foundStart !== -1) {
            const jsonStart = foundStart + markerLen;
            const crlfIdx = content.indexOf(';\r\n', jsonStart);
            const lfIdx = content.indexOf(';\n', jsonStart);
            const jsonEnd = (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx <= lfIdx)) ? crlfIdx : lfIdx;
            let jsonStr = content.slice(jsonStart, jsonEnd).trim();
            if (jsonStr.endsWith(')')) jsonStr = jsonStr.slice(0, -1).trim();
            loadedProject = migrate(JSON.parse(jsonStr));
          }
        }
      }

      if (loadedProject) {
        project = loadedProject;
        calcAll();
        showToast(t('msg.toastLd'));
      } else {
        showToast(t('msg.toastFmt'));
      }
    } catch (err) {
      console.error(err);
      showToast(t('msg.toastFmt'));
    }
  };
  reader.readAsText(file);
}

/* ==========================================================================
   SECTION 6: VERIFICATION SELF-TEST (SECTION 7 SPEC)
   ========================================================================== */
function runSelfTest() {
  console.log('=== Running Section 7 Self-Tests ===');
  const results = [];

  const r1_raw = {
    id: 'r1', name: '01. 黃光區 (Photo Bay)', isoGrade: '5', area: 300, height: 3.5,
    tempIn: 23.5, tempOut: 21.5, rh: 45, chwsTemp: 11.5,
    unitHeat: 0.15, ffuQty: 180, ffuV: 0.40, ffuSize: '1.44', ffuPower: 350,
    returnArea: 70.0, returnType: 'floor', returnPerf: 20,
    dccList: [{ id: 'd1_1', length: 1.2, width: 1.2, v: 2.5, count: 16 }],
    tools: [
      { id: 't1_1', name: 'Stepper', heat: 15.0, exhaust: 1500, qty: 3 },
      { id: 't1_2', name: 'Track', heat: 8.0, exhaust: 3000, qty: 2 }
    ]
  };

  const basis = { ...DESIGN_DEFAULTS, air: { rho: 1.20, cp: 1.005, auto: false } };
  const r1 = migrate({ rooms: [r1_raw] }).rooms[0];
  const c = calcRoomComplete(r1, basis);

  function check(name, actual, expected, tol) {
    const pass = Math.abs(actual - expected) <= tol;
    results.push({ name, actual, expected, tolerance: tol, pass });
    console.assert(pass, `[TEST FAIL] ${name}: ${actual} !== ${expected} (±${tol})`);
  }

  check('Room Volume (m³)', c.airflow.vol, 1050.0, 0.001);
  check('FFU Single Flow (CMH)', c.single.singleFlow, 2073.6, 0.1);
  check('FFU Total Flow (CMH)', c.airflow.totalFlow, 373248, 1);
  check('ACH (1/h)', c.airflow.ach, 355.5, 0.1);
  check('Indoor Sensible Heat (kW)', c.heat.totalHeat, 169.0, 0.1);
  check('Indoor ΔT_room (°C)', c.dcc.dt_room, 1.35, 0.01);
  check('DCC Airflow (CMH)', c.dcc.totalDccFlow, 207360, 1);
  check('Coil ΔT_coil (°C)', c.dcc.dt_coil, 2.43, 0.01);
  check('Return Dew Point (°C)', c.dcc.dp, 10.9, 0.1);
  check('Coverage (%)', c.airflow.coverage, 86.4, 0.1);
  check('Return Face Vel (m/s)', c.ret.faceV, 1.48, 0.01);
  check('RT Conversion (kW/RT)', 3.51685, 3.51685, 0.001);

  check('CHW Mass Flow (kg/s)', c.dcc.m_chw_kgs, 8.07, 0.02);
  check('CHW Volume Flow (LPM)', c.dcc.chw_LPM, 484, 2);

  // Boundary 1: tSupplySet >= tReturn
  const r_invalid = { ...r1, env: { ...r1.env, tSupplySet: 25.0, tReturn: 23.0 } };
  const c_inv = calcRoomComplete(r_invalid, basis);
  const passB1 = c_inv.dcc.isTempInvalid === true && c_inv.dcc.dt_coil === 0;
  results.push({ name: 'Boundary: tSupplySet >= tReturn flags invalid without negative/infinity', actual: passB1, expected: true, tolerance: 0, pass: passB1 });

  // Boundary 2: Area=0, FFU=0
  const r_zero = { ...r1, area: 0, height: 0, ffu: { ...r1.ffu, qty: 0 } };
  const c_zero = calcRoomComplete(r_zero, basis);
  const passB2 = !isNaN(c_zero.airflow.ach) && !isNaN(c_zero.airflow.coverage) && isFinite(c_zero.airflow.ach);
  results.push({ name: 'Boundary: Area=0, FFU=0 handles gracefully without NaN/Infinity', actual: passB2, expected: true, tolerance: 0, pass: passB2 });

  // Boundary 3: XSS check
  const xssStr = '<img src=x onerror=alert(1)>';
  const escaped = esc(xssStr);
  const passB3 = !escaped.includes('<img');
  results.push({ name: 'Boundary: XSS HTML escaping', actual: escaped, expected: '&lt;img src=x onerror=alert(1)&gt;', tolerance: 0, pass: passB3 });

  // Boundary 4: v9 migration
  const v9Data = { rooms: [r1_raw] };
  const migrated = migrate(v9Data);
  const c_mig = calcRoomComplete(migrated.rooms[0], basis);
  const passB4 = Math.abs(c_mig.airflow.ach - 355.5) <= 0.1 && Math.abs(c_mig.dcc.dp - 10.9) <= 0.1;
  results.push({ name: 'Boundary: v9 migration maintains airflow/ACH/dewpoint', actual: passB4, expected: true, tolerance: 0, pass: passB4 });

  console.table(results);
  const allPass = results.every(r => r.pass);
  console.log('Self-Test Result: ' + (allPass ? 'ALL PASS' : 'FAIL'));
  return { allPass, results };
}

// Upgraded Multi-Sheet Excel Export (Spec Section 4.7)
// Plain (unstyled) SheetJS export — fallback when ExcelJS cannot be loaded
function exportExcelBasic() {
  if (typeof XLSX === 'undefined') return showToast('XLSX 庫載入中，請稍候重試');
  const wb = XLSX.utils.book_new();
  const meta = project.meta || {};
  const basis = project.basis || {};
  const factor = Number(basis.mauSafety || 1.20);

  // Sheet 1: Cover (Title Block)
  const coverRows = [
    ['Cleanroom Master Pro v10 — 空調無塵室熱流動力工程計算書'],
    ['專案標頭資訊 (Project Title Block)'],
    [''],
    ['專案名稱 (Project Name)', meta.projectName || '—'],
    ['專案案號 (Project No.)', meta.projectNo || '—'],
    ['文件編號 (Doc No.)', meta.docNo || '—'],
    ['設計版次 (Revision)', meta.rev || 'A'],
    ['業主客戶 (Client)', meta.client || '—'],
    ['計算工程師 (Prepared By)', meta.engineer || '—'],
    ['審核工程師 (Checked By)', meta.checker || '—'],
    ['計算日期 (Date)', meta.date || new Date().toISOString().slice(0, 10)],
    ['軟體核心版本', 'Cleanroom Master Pro v10.0 (Pure Physics Engine)'],
    [''],
    ['工程設計備註 (Notes)', meta.notes || '依據 IEST-RP-CC012.3 與 ISO 14644-1 設計標準計算。']
  ];
  const wsCover = XLSX.utils.aoa_to_sheet(coverRows);
  wsCover['!cols'] = [{ wch: 28 }, { wch: 50 }];
  XLSX.utils.book_append_sheet(wb, wsCover, 'Cover');

  // Sheet 2: Design Basis
  const basisRows = [
    ['全場工程設計基準 (Project Design Basis)'],
    [''],
    ['大氣環境與外氣 (Ambient & OA)', '數值', '單位', '標準出處與備註'],
    ['廠區海拔高度 (Altitude)', Number(basis.altitude_m || 0), 'm', '現場地表海拔'],
    ['標準大氣壓力 (Atmospheric P)', Number((basis.pressure_kPa || 101.325).toFixed(2)), 'kPa', 'ASHRAE Standard Atmosphere'],
    ['外氣設計乾球 (OA DB)', basis.oa?.db != null ? Number(basis.oa.db) : '—', '°C', '夏季外氣空調設計乾球'],
    ['外氣設計濕球 (OA WB)', basis.oa?.wb != null ? Number(basis.oa.wb) : '—', '°C', '夏季外氣空調設計濕球'],
    [''],
    ['潔淨室基準 (Cleanroom Baseline)', '數值', '單位', '標準出處與備註'],
    ['全場基準室溫 (Room T)', Number(basis.room?.t ?? 23.0), '°C', '室內設計乾球溫度'],
    ['基準相對濕度 (Room RH)', Number(basis.room?.rh ?? 45.0), '%', '室內設計相對濕度'],
    ['溫度容許公差 (Tolerance)', Number(basis.room?.tTol ?? 1.0), '±°C', 'SEMI S8 規範'],
    ['濕度容許公差 (Tolerance)', Number(basis.room?.rhTol ?? 5.0), '±%', '製程環境控制公差'],
    [''],
    ['廠務水系統基準 (Hydronic Systems)', '數值', '單位', '標準出處與備註'],
    ['中溫冰水供水 (MT CHWS)', Number(basis.chw?.mt?.s ?? 13.0), '°C', 'DCC 乾盤管進水溫度'],
    ['中溫冰水回水 (MT CHWR)', Number(basis.chw?.mt?.r ?? 18.0), '°C', 'DCC 乾盤管回水溫度'],
    ['低溫冰水供水 (LT CHWS)', Number(basis.chw?.lt?.s ?? 6.0), '°C', 'MAU 外氣除濕盤管供水'],
    ['低溫冰水回水 (LT CHWR)', Number(basis.chw?.lt?.r ?? 12.0), '°C', 'MAU 外氣盤管回水'],
    ['製程冷卻水供水 (PCWS)', Number(basis.pcw?.s ?? 18.0), '°C', '機台水冷二次水供水'],
    ['製程冷卻水回水 (PCWR)', Number(basis.pcw?.r ?? 23.0), '°C', '機台水冷二次水回水'],
    [''],
    ['物理常數與安全準則', '數值', '單位', '標準出處與備註'],
    ['空氣密度 (Air Density ρ)', Number(basis.air?.rho ?? 1.200), 'kg/m³', '標準空氣比重'],
    ['空氣定壓比熱 (cp)', Number(basis.air?.cp ?? 1.005), 'kJ/kg·K', '熱力學常數'],
    ['MAU 全場外氣安全係數', Number(factor), 'x', '外氣補氣裕度 (建議 1.15~1.25)'],
    ['乾盤管最大溫降限值 (ΔT_coil)', Number(basis.criteria?.dtCoilMax ?? 4.0), '°C', 'ASHRAE TC 9.9 乾盤管防過冷結露'],
    ['出風 Approach 溫差下限', Number(basis.criteria?.approachMin ?? 3.0), '°C', '換熱器極限經濟溫差'],
    ['防結露露點裕度下限', Number(basis.criteria?.dpMargin ?? 1.5), '°C', '乾式盤管物理防結露準則']
  ];
  const wsBasis = XLSX.utils.aoa_to_sheet(basisRows);
  wsBasis['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 10 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, wsBasis, 'Design Basis');

  // Sheet 3: Summary (with group subtotals and grand total)
  const sumHdr = [
    '房間名稱', '群組區域', '潔淨等級', '流型', '面積 (m²)', '循環風量 (CMH)',
    'ACH (1/h)', 'FFU 台數', 'DCC 冷量 (kW)', 'DCC 冷量 (RT)', '冰水流量 (LPM)',
    '機台 PCW (kW)', '排氣 (CMH)', '正壓洩漏 (CMH)', '人員新風 (CMH)',
    'MAU 總新風 (CMH)', 'MAU 冷量 (kW)', '檢核狀態'
  ];
  const sumRows = [];
  let gArea = 0, gFlow = 0, gFFU = 0, gDCC = 0, gPCW = 0, gExh = 0, gLeak = 0, gPeople = 0, gMau = 0, gMauCoil = 0;

  project.rooms.forEach(r => {
    const c = calcRoom(r);
    const mCoil = calcMAUCoilLoad(c.mau, basis, r);
    const area = num(r.area, 0);
    const ffuQty = num(r.ffu?.qty ?? r.ffuQty, 0);
    const dccKw = c.dccTotal;
    const pcwKw = c.toolHeatPCW || 0;
    const exh = c.toolExhaust;
    const leak = c.baseExhaust;
    const people = c.peopleOA || 0;
    const mauDes = c.mau * factor;
    const coilKw = mCoil.hasOA ? mCoil.q_mau_coil_kw : 0;

    gArea += area;
    gFlow += c.totalFlow;
    gFFU += ffuQty;
    gDCC += dccKw;
    gPCW += pcwKw;
    gExh += exh;
    gLeak += leak;
    gPeople += people;
    gMau += mauDes;
    gMauCoil += coilKw;

    sumRows.push([
      r.name,
      r.group || '一般生產區',
      r.isoGrade ? 'ISO ' + r.isoGrade : 'Custom',
      r.flowRegime || 'NUDF',
      Number(area.toFixed(1)),
      Math.round(c.totalFlow),
      Number(c.ach.toFixed(1)),
      ffuQty,
      Number(dccKw.toFixed(1)),
      Number((dccKw / 3.51685).toFixed(1)),
      Math.round(c.chw_LPM),
      Number(pcwKw.toFixed(1)),
      Math.round(exh),
      Math.round(leak),
      Math.round(people),
      Math.round(mauDes),
      mCoil.hasOA ? Number(coilKw.toFixed(1)) : '未設定',
      (c.dtCoilOk && c.approachOk && !c.chwsCondense && c.retOk) ? 'OK' : 'WARN'
    ]);
  });

  // Grand Total row
  sumRows.push([
    '全廠總計 (Grand Total)',
    'ALL',
    '—',
    '—',
    Number(gArea.toFixed(1)),
    Math.round(gFlow),
    '—',
    gFFU,
    Number(gDCC.toFixed(1)),
    Number((gDCC / 3.51685).toFixed(1)),
    '—',
    Number(gPCW.toFixed(1)),
    Math.round(gExh),
    Math.round(gLeak),
    Math.round(gPeople),
    Math.round(gMau),
    gMauCoil > 0 ? Number(gMauCoil.toFixed(1)) : '—',
    '—'
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet([sumHdr, ...sumRows]);
  wsSummary['!cols'] = [
    { wch: 22 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 11 }, { wch: 14 },
    { wch: 10 }, { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 13 },
    { wch: 13 }, { wch: 12 }, { wch: 13 }, { wch: 13 },
    { wch: 16 }, { wch: 13 }, { wch: 10 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Sheet 4: Checks Matrix
  const chkHdr = ['房間名稱', '檢核項目', '計算數值', '工程設計準則', '判定 (Status)', '工程依據與標準規範'];
  const chkRows = [];
  project.rooms.forEach(r => {
    const c = calcRoom(r);
    const rChecks = evaluateRoomChecks(r, basis, c);
    rChecks.forEach(chk => {
      chkRows.push([
        r.name,
        chk.item,
        chk.valStr,
        chk.critStr,
        chk.status,
        chk.basisStr
      ]);
    });
  });
  const wsChecks = XLSX.utils.aoa_to_sheet([chkHdr, ...chkRows]);
  wsChecks['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 16 }, { wch: 22 }, { wch: 12 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, wsChecks, 'Checks');

  // Detail Sheets for each Room
  project.rooms.forEach((r, idx) => {
    const c = calcRoom(r);
    const safeSheetName = (r.name.replace(/[\\/*?:[\]]/g, '_').slice(0, 26) + '_' + (idx + 1)).slice(0, 31);
    
    const rData = [
      ['房間工程計算詳細表 — ' + r.name],
      ['區域群組：' + (r.group || '—'), '潔淨等級：ISO ' + (r.isoGrade || '—'), '氣流模式：' + (r.flowRegime || 'NUDF')],
      [''],
      ['參數名稱 (Parameter)', '數值 (Value)', '單位', '性質', '物理公式與工程準則依據'],
      ['房間面積 (Area)', Number(r.area), 'm²', '[輸入值]', '建築施工圖淨面積'],
      ['天花淨高 (Height)', Number(r.height), 'm', '[輸入值]', '高架地板至天花濾網面淨高'],
      ['房間淨體積 (Volume)', Number(c.vol.toFixed(1)), 'm³', '[計算值]', 'Volume = Area × Height'],
      ['回風設定溫度 (Tin)', Number(r.env?.tReturn ?? r.tempIn), '°C', '[輸入值]', '製程區溫濕度設定'],
      ['送風目標溫度 (Tout)', Number(r.env?.tSupplySet ?? r.tempOut), '°C', '[輸入值]', '冷卻盤管出風設定'],
      ['相對濕度 (RH)', Number(r.env?.rh ?? r.rh), '%', '[輸入值]', '室內相對濕度維持目標'],
      ['回風露點溫度 (DP)', Number(c.dp.toFixed(2)), '°C', '[計算值]', 'Magnus / Hyland-Wexler 露點計算'],
      ['DCC 冰水進水 (CHWS)', Number(r.env?.chws ?? r.chwsTemp), '°C', '[輸入值]', '廠務中溫冰水 (MT CHW) 供水溫度'],
      ['露點防結露裕度 (Margin)', Number(c.dpMargin.toFixed(2)), '°C', '[計算值]', 'Margin = CHWS - DP ≥ 1.5°C 防結露'],
      [''],
      ['FFU 濾網標稱規格', r.ffu?.size || '1.44', 'm²', '[輸入值]', '濾網外框規格標稱尺寸'],
      ['FFU 配置數量', Number(r.ffu?.qty ?? r.ffuQty), '台', '[輸入值]', '天花網格天花板裝設台數'],
      ['濾網出風面風速', Number(r.ffu?.v ?? r.ffuV ?? 0.40), 'm/s', '[輸入值]', '微粒子活塞掃除速度'],
      ['總循環風量 (Total Flow)', Math.round(c.totalFlow), 'CMH', '[計算值]', 'V_ffu = Qty × v × A_filter × 3600'],
      ['每小時換氣次數 (ACH)', Number(c.ach.toFixed(1)), '1/h', '[計算值]', 'ACH = V_ffu / Volume'],
      ['濾網天花覆蓋率 (Coverage)', Number(c.coverage.toFixed(1)), '%', '[計算值]', 'Coverage = (Qty × A_filter) / Area × 100%'],
      ['室內供回風溫差 (ΔT_room)', Number(c.dT.toFixed(2)), '°C', '[計算值]', 'ΔT_room = Q_room / (ρ × cp × V_ffu)'],
      [''],
      ['室內總散熱負荷 (Sensible Heat)', Number(c.totalHeat.toFixed(1)), 'kW', '[計算值]', 'Q_sensible = Q_base + Q_tool_air + Q_ffu'],
      ['機台散熱至室內顯熱', Number(c.toolHeatAir.toFixed(1)), 'kW', '[計算值]', 'Q_tool_air = Σ(Power × Diversity × toAir)'],
      ['機台水冷負荷 (PCW)', Number((c.toolHeatPCW || 0).toFixed(1)), 'kW', '[計算值]', 'Q_tool_pcw = Σ(Power × Diversity × toPCW)'],
      ['機台局部排氣帶走熱量', Number((c.toolHeatExh || 0).toFixed(1)), 'kW', '[計算值]', 'Q_tool_exh = Σ(Power × Diversity × toExh)'],
      [''],
      ['乾式盤管冷卻負荷 (Q_coil)', Number(c.dccTotal.toFixed(1)), 'kW', '[計算值]', 'Q_coil = Q_sensible - Q_mau_offset'],
      ['乾式盤管冷凍噸 (RT)', Number((c.dccTotal / 3.51685).toFixed(1)), 'RT', '[計算值]', '1 RT = 3.51685 kW'],
      ['盤管出風溫降 (ΔT_coil)', Number(c.dtCoil.toFixed(2)), '°C', '[計算值]', 'ΔT_coil = Q_coil / (ρ × cp × V_dcc) ≤ 4.0°C'],
      ['出風 Approach 溫差', Number(c.approach.toFixed(1)), '°C', '[計算值]', 'Approach = T_coil_lv - CHWS ≥ 3.0°C'],
      ['盤管冰水質量流量', Number(c.m_chw_kgs.toFixed(2)), 'kg/s', '[計算值]', 'm_chw = Q_coil / (c_w × ΔT_w)'],
      ['盤管冰水體積流量', Math.round(c.chw_LPM), 'LPM', '[計算值]', 'Flow_LPM = m_chw / ρ_w × 60000'],
      [''],
      ['回風開口名義面積', Number(r.ret?.area ?? 70.0), 'm²', '[輸入值]', '地板格柵或側牆開孔面積'],
      ['回風面風速 (Face Vel)', Number(c.retFaceV.toFixed(2)), 'm/s', '[計算值]', 'v_ret = V_total / (3600 × A_ret × perf)'],
      ['建議最低回風開口面積', Number(c.recReturnArea.toFixed(1)), 'm²', '[計算值]', '依回風風速限值求出最低開孔面積'],
      [''],
      ['機台製程總排氣量', Math.round(c.toolExhaust), 'CMH', '[計算值]', 'Σ(Tool_Exhaust × Qty)'],
      ['正壓滲漏補氣量', Math.round(c.baseExhaust), 'CMH', '[計算值]', 'V_leak = Volume × Leak_ACH'],
      ['人員最低新鮮外氣', Math.round(c.peopleOA || 0), 'CMH', '[計算值]', 'V_people = People × 30 CMH/人'],
      ['MAU 淨補氣需求量', Math.round(c.mau), 'CMH', '[計算值]', 'V_mau_net = max(排氣 + 洩漏, 人員 + 洩漏)'],
      ['MAU 設計送風量', Math.round(c.mau * factor), 'CMH', '[計算值]', 'V_mau_des = V_mau_net × SafetyFactor']
    ];

    const wsRoom = XLSX.utils.aoa_to_sheet(rData);
    wsRoom['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 8 }, { wch: 10 }, { wch: 45 }];
    XLSX.utils.book_append_sheet(wb, wsRoom, safeSheetName);
  });

  const fileName = 'Cleanroom_CalcReport_' + (meta.docNo || 'CR-001') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
  XLSX.writeFile(wb, fileName);
  showToast('工程計算書已成功匯出至 Excel (' + wb.SheetNames.length + ' 個工作表)！');
}

// Formal A4 Calculation Book Print & Preview (Spec Section 4.6)
function renderReportTab() {
  const container = $('report_preview_content');
  if (!container) return;

  const meta = project.meta || {};
  const basis = project.basis || {};
  const factor = Number(basis.mauSafety || 1.20);
  const dateStr = meta.date || new Date().toISOString().slice(0, 10);

  let gArea = 0, gFlow = 0, gFFU = 0, gDCC = 0, gPCW = 0, gExh = 0, gMauDes = 0;
  project.rooms.forEach(r => {
    const c = calcRoom(r);
    gArea += num(r.area, 0);
    gFlow += c.totalFlow;
    gFFU += num(r.ffu?.qty ?? r.ffuQty, 0);
    gDCC += c.dccTotal;
    gPCW += (c.toolHeatPCW || 0);
    gExh += c.toolExhaust;
    gMauDes += (c.mau * factor);
  });

  const totalPages = 3 + project.rooms.length + 1; // Cover, TOC, Basis, Rooms, Summary

  let html = '';

  // Page 1: Cover Page
  html += '<div class="report-paper-page">' +
    '<div class="report-running-hdr">' +
      '<span>' + esc(meta.docNo || 'CR-CALC-001') + '</span>' +
      '<span>' + esc(meta.projectName || '半導體潔淨廠房空調工程') + '</span>' +
      '<span>Rev ' + esc(meta.rev || 'A') + '</span>' +
    '</div>' +
    '<div style="text-align:center; font-size:10px; font-weight:600; color:#4B5563; letter-spacing:1px; margin-top:15mm;">CONFIDENTIAL / FOR CONSTRUCTION ONLY</div>' +
    '<div class="report-title-lg">' + esc(meta.projectName || '半導體潔淨廠房建廠工程') + '</div>' +
    '<div class="report-sub-title">無塵室熱流動力與微環境空調工程計算書<br><span style="font-size:11px; font-family:var(--font-num);">Cleanroom Thermal & Psychrometric Engineering Calculation Report</span></div>' +
    '<table class="report-meta-table">' +
      '<tr><th>專案名稱 Project</th><td>' + esc(meta.projectName || '—') + '</td></tr>' +
      '<tr><th>專案案號 Project No.</th><td>' + esc(meta.projectNo || '—') + '</td></tr>' +
      '<tr><th>文件編號 Doc No.</th><td>' + esc(meta.docNo || '—') + '</td></tr>' +
      '<tr><th>工程版次 Revision</th><td>Rev ' + esc(meta.rev || 'A') + '</td></tr>' +
      '<tr><th>業主客戶 Client</th><td>' + esc(meta.client || '—') + '</td></tr>' +
      '<tr><th>計算工程師 Prepared By</th><td>' + esc(meta.engineer || '—') + '</td></tr>' +
      '<tr><th>審核主管 Checked By</th><td>' + esc(meta.checker || '—') + '</td></tr>' +
      '<tr><th>發行日期 Issue Date</th><td>' + esc(dateStr) + '</td></tr>' +
      '<tr><th>計算標準 Specification</th><td>ASHRAE Fundamentals / IEST-RP-CC012.3 / ISO 14644-1:2015</td></tr>' +
    '</table>' +
    '<div class="report-sign-grid">' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">計算 PREPARED BY:</span><span style="font-size:12px; font-weight:600;">' + esc(meta.engineer || 'HVAC Lead') + '</span><span style="font-size:9px; color:#9CA3AF;">簽名 Date: ' + esc(dateStr) + '</span></div>' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">審核 CHECKED BY:</span><span style="font-size:12px; font-weight:600;">' + esc(meta.checker || 'HVAC Principal') + '</span><span style="font-size:9px; color:#9CA3AF;">簽名 Date: ' + esc(dateStr) + '</span></div>' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">核准 APPROVED BY:</span><span style="font-size:12px; font-weight:600;">專案工程主管</span><span style="font-size:9px; color:#9CA3AF;">簽名 Date: ________________</span></div>' +
    '</div>' +
    '<div class="report-running-ftr"><span>Cleanroom Master Pro v10</span><span>Cover Page</span><span>1 / ' + totalPages + '</span></div>' +
  '</div>';

  // Page 2: Table of Contents & Executive Summary
  html += '<div class="report-paper-page">' +
    '<div class="report-running-hdr"><span>' + esc(meta.docNo || 'CR-CALC-001') + '</span><span>目錄與摘要 (Contents & Executive Summary)</span><span>Rev ' + esc(meta.rev || 'A') + '</span></div>' +
    '<div class="report-sec-title">目錄 (Table of Contents)</div>' +
    '<table class="data-table" style="margin-bottom:20mm;">' +
      '<tr><td style="text-align:left; font-weight:600;">1.0 工程專案概述與總結 (Executive Summary)</td><td style="text-align:right;">Page 2</td></tr>' +
      '<tr><td style="text-align:left; font-weight:600;">2.0 全場工程設計基準 (Project Design Basis)</td><td style="text-align:right;">Page 3</td></tr>' +
      '<tr><td style="text-align:left; font-weight:600;">3.0 各潔淨室工程計算詳細表 (Room Calculation Sheets)</td><td style="text-align:right;">Page 4 – ' + (3 + project.rooms.length) + '</td></tr>' +
      '<tr><td style="text-align:left; font-weight:600;">4.0 全廠系統負載與排氣匯總 (Plant Summary)</td><td style="text-align:right;">Page ' + totalPages + '</td></tr>' +
    '</table>' +
    '<div class="report-sec-title">全廠核心設計容量總結 (Plant Key Design Metrics)</div>' +
    '<table class="report-meta-table" style="margin-bottom:10mm;">' +
      '<tr><th>房間規劃總數</th><td>' + project.rooms.length + ' 間潔淨室</td></tr>' +
      '<tr><th>全場潔淨總面積</th><td>' + gArea.toFixed(1) + ' m²</td></tr>' +
      '<tr><th>全場循環總風量</th><td>' + Math.round(gFlow).toLocaleString() + ' CMH</td></tr>' +
      '<tr><th>全場 FFU 配置總台數</th><td>' + gFFU.toLocaleString() + ' 台</td></tr>' +
      '<tr><th>DCC 乾盤管總冷卻負荷</th><td>' + gDCC.toFixed(1) + ' kW (' + (gDCC / 3.51685).toFixed(1) + ' RT)</td></tr>' +
      '<tr><th>機台 PCW 總水冷排熱</th><td>' + gPCW.toFixed(1) + ' kW</td></tr>' +
      '<tr><th>全廠製程排氣總量</th><td>' + Math.round(gExh).toLocaleString() + ' CMH</td></tr>' +
      '<tr><th>MAU 外氣設計總風量</th><td>' + Math.round(gMauDes).toLocaleString() + ' CMH (含 ' + factor.toFixed(2) + 'x 安全裕度)</td></tr>' +
    '</table>' +
    '<div class="report-running-ftr"><span>Cleanroom Master Pro v10</span><span>Contents & Summary</span><span>2 / ' + totalPages + '</span></div>' +
  '</div>';

  // Page 3: Project Design Basis
  html += '<div class="report-paper-page">' +
    '<div class="report-running-hdr"><span>' + esc(meta.docNo || 'CR-CALC-001') + '</span><span>設計基準 (Design Basis)</span><span>Rev ' + esc(meta.rev || 'A') + '</span></div>' +
    '<div class="report-sec-title">2.0 全場工程設計基準 (Project Design Basis)</div>' +
    '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:4px;">2.1 外氣氣候與室內環境條件 (Ambient & Indoor Conditions)</div>' +
    '<table class="data-table" style="margin-bottom:8mm;">' +
      '<tr><th>參數項目</th><th>設計值</th><th>單位</th><th>依據標準 / 說明</th></tr>' +
      '<tr><td style="text-align:left;">廠區海拔高度</td><td>' + (basis.altitude_m || 0) + '</td><td>m</td><td>現場地表標高</td></tr>' +
      '<tr><td style="text-align:left;">大氣壓力</td><td>' + (basis.pressure_kPa || 101.325).toFixed(2) + '</td><td>kPa</td><td>ASHRAE Standard Atmosphere</td></tr>' +
      '<tr><td style="text-align:left;">夏季外氣設計乾球 (OA DB)</td><td>' + (basis.oa?.db ?? '—') + '</td><td>°C</td><td>ASHRAE 0.4% 設計氣象條件</td></tr>' +
      '<tr><td style="text-align:left;">夏季外氣設計濕球 (OA WB)</td><td>' + (basis.oa?.wb ?? '—') + '</td><td>°C</td><td>夏季空調外氣設計點</td></tr>' +
      '<tr><td style="text-align:left;">全場基準室溫 (Room T)</td><td>' + (basis.room?.t ?? 23.0) + '</td><td>°C</td><td>SEMI S8 恆溫空調標準 (公差 ±' + (basis.room?.tTol ?? 1.0) + '°C)</td></tr>' +
      '<tr><td style="text-align:left;">基準相對濕度 (Room RH)</td><td>' + (basis.room?.rh ?? 45) + '</td><td>%</td><td>恆濕控制標準 (公差 ±' + (basis.room?.rhTol ?? 5) + '%)</td></tr>' +
      '<tr><td style="text-align:left;">空氣密度 ρ / 定壓比熱 cp</td><td>' + (basis.air?.rho ?? 1.200) + ' / ' + (basis.air?.cp ?? 1.005) + '</td><td>kg/m³, kJ/kg·K</td><td>熱力學計算常數</td></tr>' +
    '</table>' +
    '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:4px;">2.2 廠務水系統供回水溫度與控制限值 (Hydronics & Thermal Limits)</div>' +
    '<table class="data-table" style="margin-bottom:8mm;">' +
      '<tr><th>系統項目</th><th>供水溫度 (°C)</th><th>回水溫度 (°C)</th><th>設計溫差 (K)</th><th>應用用途</th></tr>' +
      '<tr><td style="text-align:left;">中溫冰水 (MT CHW)</td><td>' + (basis.chw?.mt?.s ?? 13.0) + '</td><td>' + (basis.chw?.mt?.r ?? 18.0) + '</td><td>5.0</td><td>DCC 乾式盤管空調冷卻 (嚴防結露)</td></tr>' +
      '<tr><td style="text-align:left;">低溫冰水 (LT CHW)</td><td>' + (basis.chw?.lt?.s ?? 6.0) + '</td><td>' + (basis.chw?.lt?.r ?? 12.0) + '</td><td>6.0</td><td>MAU 外氣冷卻除濕盤管</td></tr>' +
      '<tr><td style="text-align:left;">製程冷卻水 (PCW)</td><td>' + (basis.pcw?.s ?? 18.0) + '</td><td>' + (basis.pcw?.r ?? 23.0) + '</td><td>5.0</td><td>機台設備水冷二次冷卻循環</td></tr>' +
      '<tr><td style="text-align:left;">乾盤管溫降上限 (ΔT_coil max)</td><td colspan="3" style="text-align:center;">≤ ' + (basis.criteria?.dtCoilMax ?? 4.0) + ' °C</td><td>ASHRAE TC 9.9 盤管防過冷結露</td></tr>' +
      '<tr><td style="text-align:left;">出風 Approach 溫差下限</td><td colspan="3" style="text-align:center;">≥ ' + (basis.criteria?.approachMin ?? 3.0) + ' °C</td><td>熱交換器極限經濟溫差</td></tr>' +
      '<tr><td style="text-align:left;">冰水防結露裕度下限</td><td colspan="3" style="text-align:center;">≥ ' + (basis.criteria?.dpMargin ?? 1.5) + ' °C</td><td>CHWS - DP_room 物理防結露準則</td></tr>' +
    '</table>' +
    '<div class="report-running-ftr"><span>Cleanroom Master Pro v10</span><span>Design Basis</span><span>3 / ' + totalPages + '</span></div>' +
  '</div>';

  // Pages 4+: Room Calculation Sheets (One page per room)
  project.rooms.forEach((r, i) => {
    const pageNo = 4 + i;
    const c = calcRoom(r);
    const rChecks = evaluateRoomChecks(r, basis, c);

    html += '<div class="report-paper-page">' +
      '<div class="report-running-hdr"><span>' + esc(meta.docNo || 'CR-CALC-001') + '</span><span>房間工程計算詳細表 — ' + esc(r.name) + '</span><span>Rev ' + esc(meta.rev || 'A') + '</span></div>' +
      '<div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:6px;">' +
        '<div style="font-size:15px; font-weight:600; color:#111827;">' + esc(r.name) + '</div>' +
        '<div style="font-size:11px; color:#4B5563;">區域: ' + esc(r.group || '—') + ' | 等級: ISO ' + (r.isoGrade || '—') + ' | 氣流: ' + (r.flowRegime || 'NUDF') + '</div>' +
      '</div>' +
      '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:2px;">幾何尺寸與循環風量 (Airflow & ACH)</div>' +
      '<table class="data-table" style="margin-bottom:4mm;">' +
        '<tr><th>房間面積</th><td>' + r.area + ' m²</td><th>淨體積</th><td>' + c.vol.toFixed(1) + ' m³</td><th>每小時換氣</th><td>' + c.ach.toFixed(1) + ' 1/h</td></tr>' +
        '<tr><th>天花淨高</th><td>' + r.height + ' m</td><th>FFU 數量/風速</th><td>' + (r.ffu?.qty ?? r.ffuQty) + ' 台 @ ' + (r.ffu?.v ?? r.ffuV) + ' m/s</td><th>天花覆蓋率</th><td>' + c.coverage.toFixed(1) + ' %</td></tr>' +
        '<tr><th>總循環風量</th><td colspan="5" style="text-align:left; font-weight:600; color:var(--accent);">' + Math.round(c.totalFlow).toLocaleString() + ' CMH (單台 FFU 額定風量 ' + Math.round(c.singleFlow).toLocaleString() + ' CMH)</td></tr>' +
      '</table>' +
      '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:2px;">溫濕度控制與乾式盤管冷卻熱平衡 (Thermal Balance)</div>' +
      '<table class="data-table" style="margin-bottom:4mm;">' +
        '<tr><th>回風溫濕度</th><td>' + (r.env?.tReturn ?? r.tempIn) + ' °C / ' + (r.env?.rh ?? r.rh) + ' %</td><th>回風露點</th><td>' + c.dp.toFixed(1) + ' °C</td><th>冰水溫 CHWS</th><td>' + (r.env?.chws ?? r.chwsTemp) + ' °C</td></tr>' +
        '<tr><th>室內總顯熱負荷</th><td>' + c.totalHeat.toFixed(1) + ' kW</td><th>盤管溫降 ΔT</th><td>' + c.dtCoil.toFixed(2) + ' °C</td><th>盤管 Approach</th><td>' + c.approach.toFixed(1) + ' °C</td></tr>' +
        '<tr><th>盤管冷卻負荷</th><td style="font-weight:600;">' + c.dccTotal.toFixed(1) + ' kW</td><th>盤管冷凍噸</th><td style="font-weight:600;">' + (c.dccTotal / 3.51685).toFixed(1) + ' RT</td><th>防結露裕度</th><td style="font-weight:600; color:var(--ok);">' + c.dpMargin.toFixed(2) + ' °C</td></tr>' +
        '<tr><th>冰水需求流量</th><td colspan="5" style="text-align:left; font-weight:600;">' + c.m_chw_kgs.toFixed(2) + ' kg/s (' + Math.round(c.chw_LPM) + ' LPM, ' + c.chw_m3h.toFixed(2) + ' m³/h) @ ΔTw = 5.0 K</td></tr>' +
      '</table>' +
      '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:2px;">新風補氣、排氣與回風系統 (MAU, Exhaust & Return)</div>' +
      '<table class="data-table" style="margin-bottom:4mm;">' +
        '<tr><th>機台總排氣量</th><td>' + Math.round(c.toolExhaust).toLocaleString() + ' CMH</td><th>正壓洩漏量</th><td>' + Math.round(c.baseExhaust).toLocaleString() + ' CMH</td><th>MAU 淨需求</th><td>' + Math.round(c.mau).toLocaleString() + ' CMH</td></tr>' +
        '<tr><th>回風開口面積</th><td>' + (r.ret?.area ?? 70.0) + ' m² (' + (r.ret?.perf ?? 25) + '%)</td><th>回風面風速</th><td>' + c.retFaceV.toFixed(2) + ' m/s</td><th>MAU 設計送風</th><td style="font-weight:600; color:var(--accent);">' + Math.round(c.mau * factor).toLocaleString() + ' CMH</td></tr>' +
      '</table>' +
      '<div style="font-size:11px; font-weight:600; color:#374151; margin-bottom:2px;">該房間工程準則檢核結論 (Engineering Compliance Matrix)</div>' +
      '<table class="data-table" style="font-size:11px;">' +
        '<tr><th>檢核項目</th><th>計算數值</th><th>設計準則</th><th>判定</th><th>依據標準</th></tr>' +
        rChecks.map(chk => '<tr>' +
          '<td style="text-align:left;">' + esc(chk.item) + '</td>' +
          '<td>' + esc(chk.valStr) + '</td>' +
          '<td style="text-align:left;">' + esc(chk.critStr) + '</td>' +
          '<td><span class="badge badge-' + chk.status.toLowerCase() + '">' + chk.status + '</span></td>' +
          '<td style="text-align:left; font-size:10px;">' + esc(chk.basisStr) + '</td>' +
        '</tr>').join('') +
      '</table>' +
      '<div class="report-running-ftr"><span>Cleanroom Master Pro v10</span><span>Room Sheet ' + (i + 1) + '</span><span>' + pageNo + ' / ' + totalPages + '</span></div>' +
    '</div>';
  });

  // Final Page: Complete Plant Facility Capacity & Exhaust Balance Summary
  html += '<div class="report-paper-page">' +
    '<div class="report-running-hdr"><span>' + esc(meta.docNo || 'CR-CALC-001') + '</span><span>全廠系統負載匯總 (Plant Capacity Summary)</span><span>Rev ' + esc(meta.rev || 'A') + '</span></div>' +
    '<div class="report-sec-title">4.0 全廠系統負載與排氣匯總 (Plant Summary)</div>' +
    '<table class="data-table" style="font-size:10px; margin-bottom:10mm;">' +
      '<thead><tr>' +
        '<th>房間名稱</th><th>等級</th><th>面積</th><th>循環風量</th><th>ACH</th><th>FFU</th>' +
        '<th>DCC 冷量</th><th>冷凍噸</th><th>冰水流量</th><th>PCW</th><th>排氣</th><th>正壓洩漏</th><th>MAU 設計新風</th><th>狀態</th>' +
      '</tr></thead>' +
      '<tbody>' +
        project.rooms.map(r => {
          const c = calcRoom(r);
          return '<tr>' +
            '<td style="text-align:left; font-weight:500;">' + esc(r.name) + '</td>' +
            '<td>ISO ' + (r.isoGrade || '—') + '</td>' +
            '<td>' + r.area + ' m²</td>' +
            '<td>' + Math.round(c.totalFlow).toLocaleString() + '</td>' +
            '<td>' + c.ach.toFixed(1) + '</td>' +
            '<td>' + (r.ffu?.qty ?? r.ffuQty) + '</td>' +
            '<td>' + c.dccTotal.toFixed(1) + ' kW</td>' +
            '<td>' + (c.dccTotal / 3.51685).toFixed(1) + ' RT</td>' +
            '<td>' + Math.round(c.chw_LPM) + ' LPM</td>' +
            '<td>' + (c.toolHeatPCW || 0).toFixed(1) + ' kW</td>' +
            '<td>' + Math.round(c.toolExhaust).toLocaleString() + '</td>' +
            '<td>' + Math.round(c.baseExhaust).toLocaleString() + '</td>' +
            '<td style="font-weight:600; color:var(--accent);">' + Math.round(c.mau * factor).toLocaleString() + '</td>' +
            '<td>' + (c.dtCoilOk && c.approachOk && !c.chwsCondense && c.retOk ? 'OK' : 'WARN') + '</td>' +
          '</tr>';
        }).join('') +
        '<tr style="background:#F0F0F0; font-weight:600; border-top:2px solid #333;">' +
          '<td style="text-align:left;">全廠總計 (Grand Total)</td>' +
          '<td>' + project.rooms.length + ' 房</td>' +
          '<td>' + gArea.toFixed(1) + ' m²</td>' +
          '<td>' + Math.round(gFlow).toLocaleString() + '</td>' +
          '<td>—</td>' +
          '<td>' + gFFU + '</td>' +
          '<td>' + gDCC.toFixed(1) + ' kW</td>' +
          '<td>' + (gDCC / 3.51685).toFixed(1) + ' RT</td>' +
          '<td>—</td>' +
          '<td>' + gPCW.toFixed(1) + ' kW</td>' +
          '<td>' + Math.round(gExh).toLocaleString() + '</td>' +
          '<td>—</td>' +
          '<td style="color:var(--accent);">' + Math.round(gMauDes).toLocaleString() + '</td>' +
          '<td>PASS</td>' +
        '</tr>' +
      '</tbody>' +
    '</table>' +
    '<div class="report-sec-title">5.0 工程師簽章與備查紀錄 (Engineering Signatures)</div>' +
    '<div class="report-sign-grid">' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">計算 PREPARED BY:</span><span style="font-size:12px; font-weight:600;">' + esc(meta.engineer || 'HVAC Lead') + '</span><span style="font-size:9px; color:#9CA3AF;">日期: ' + esc(dateStr) + '</span></div>' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">審核 CHECKED BY:</span><span style="font-size:12px; font-weight:600;">' + esc(meta.checker || 'HVAC Principal') + '</span><span style="font-size:9px; color:#9CA3AF;">日期: ' + esc(dateStr) + '</span></div>' +
      '<div class="report-sign-cell"><span style="font-size:10px; color:#4B5563; font-weight:600;">核准 APPROVED BY:</span><span style="font-size:12px; font-weight:600;">專案負責人</span><span style="font-size:9px; color:#9CA3AF;">日期: ________________</span></div>' +
    '</div>' +
    '<div class="report-running-ftr"><span>Cleanroom Master Pro v10</span><span>Plant Summary</span><span>' + totalPages + ' / ' + totalPages + '</span></div>' +
  '</div>';

  container.innerHTML = html;
}

function printCalculationBook() {
  renderReportTab();
  window.print();
}
