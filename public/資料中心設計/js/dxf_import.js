// ── DXF 2D 參考底圖匯入與解析器（純離線，支援 R12 ~ R2018 ASCII DXF） ──
const DxfImport = (() => {
  let _data = null; // { filename, entities: [...], bounds: { minX, minY, maxX, maxY }, unitScale: 1, offsetX: 1000, offsetY: 1000, opacity: 0.35, visible: true }

  // ── 解析 DXF ASCII 文字內容 ─────────────────────────────
  function parseDxf(text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const entities = [];
    let section = ''; // 'HEADER' | 'ENTITIES' | ''
    let curHeaderVar = '';
    const extMin = { x: null, y: null };
    const extMax = { x: null, y: null };
    let insUnits = 0;

    let cur = null;
    let inPolyline = false;
    let polyVerts = [];
    let polyClosed = false;

    const flushCur = () => {
      if (!cur) return;
      if (cur.type === 'LINE' && cur.x1 != null && cur.y1 != null && cur.x2 != null && cur.y2 != null) {
        entities.push({ type: 'line', x1: cur.x1, y1: cur.y1, x2: cur.x2, y2: cur.y2 });
      } else if (cur.type === 'LWPOLYLINE' && cur.pts && cur.pts.length >= 2) {
        entities.push({ type: 'polyline', pts: cur.pts, closed: !!(cur.flags & 1) });
      } else if (cur.type === 'CIRCLE' && cur.cx != null && cur.cy != null && cur.r > 0) {
        entities.push({ type: 'circle', cx: cur.cx, cy: cur.cy, r: cur.r });
      } else if (cur.type === 'ARC' && cur.cx != null && cur.cy != null && cur.r > 0) {
        entities.push({ type: 'arc', cx: cur.cx, cy: cur.cy, r: cur.r, a1: cur.a1 || 0, a2: cur.a2 || 360 });
      } else if ((cur.type === 'TEXT' || cur.type === 'MTEXT') && cur.x1 != null && cur.y1 != null && cur.text) {
        // 清理 MTEXT 控制碼（例如 \P 換行、{\f...;} 等）
        const clean = cur.text.replace(/\\P/g, ' ').replace(/\{\\[^;]+;|[{}]/g, '').trim();
        if (clean) entities.push({ type: 'text', x: cur.x1, y: cur.y1, text: clean, h: cur.h || 150 });
      }
      cur = null;
    };

    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = parseInt(lines[i].trim(), 10);
      const val = lines[i + 1].trim();
      if (isNaN(code)) continue;

      if (code === 0 && val === 'SECTION') { curHeaderVar = ''; continue; }
      if (code === 2 && !section && (val === 'HEADER' || val === 'ENTITIES')) {
        section = val;
        continue;
      }
      if (code === 0 && val === 'ENDSEC') {
        if (section === 'ENTITIES') {
          flushCur();
          section = '';
          break;
        }
        section = '';
        curHeaderVar = '';
        continue;
      }

      if (section === 'HEADER') {
        if (code === 9) { curHeaderVar = val; continue; }
        if (curHeaderVar === '$EXTMIN') {
          if (code === 10) extMin.x = parseFloat(val);
          else if (code === 20) extMin.y = parseFloat(val);
        } else if (curHeaderVar === '$EXTMAX') {
          if (code === 10) extMax.x = parseFloat(val);
          else if (code === 20) extMax.y = parseFloat(val);
        } else if (curHeaderVar === '$INSUNITS' && code === 70) {
          insUnits = parseInt(val, 10) || 0;
        }
        continue;
      }

      if (section !== 'ENTITIES') continue;

      if (code === 0) {
        if (inPolyline) {
          if (val === 'VERTEX') {
            cur = { type: 'VERTEX' };
            continue;
          } else if (val === 'SEQEND') {
            if (polyVerts.length >= 2) {
              entities.push({ type: 'polyline', pts: polyVerts, closed: polyClosed });
            }
            inPolyline = false;
            polyVerts = [];
            cur = null;
            continue;
          }
        }
        flushCur();
        if (val === 'POLYLINE') {
          inPolyline = true;
          polyVerts = [];
          polyClosed = false;
        } else if (['LINE', 'LWPOLYLINE', 'CIRCLE', 'ARC', 'TEXT', 'MTEXT'].includes(val)) {
          cur = { type: val, pts: [] };
        }
        continue;
      }

      if (inPolyline && !cur && code === 70) {
        polyClosed = !!(parseInt(val, 10) & 1);
        continue;
      }

      if (!cur) continue;
      const num = parseFloat(val);

      if (cur.type === 'VERTEX') {
        if (code === 10) cur.vx = num;
        else if (code === 20) {
          cur.vy = num;
          if (cur.vx != null && cur.vy != null) {
            polyVerts.push({ x: cur.vx, y: cur.vy });
          }
        }
        continue;
      }

      if (cur.type === 'LINE') {
        if (code === 10) cur.x1 = num;
        else if (code === 20) cur.y1 = num;
        else if (code === 11) cur.x2 = num;
        else if (code === 21) cur.y2 = num;
      } else if (cur.type === 'LWPOLYLINE') {
        if (code === 70) cur.flags = parseInt(val, 10);
        else if (code === 10) cur._px = num;
        else if (code === 20) {
          if (cur._px != null) cur.pts.push({ x: cur._px, y: num });
        }
      } else if (cur.type === 'CIRCLE' || cur.type === 'ARC') {
        if (code === 10) cur.cx = num;
        else if (code === 20) cur.cy = num;
        else if (code === 40) cur.r = num;
        else if (code === 50) cur.a1 = num;
        else if (code === 51) cur.a2 = num;
      } else if (cur.type === 'TEXT' || cur.type === 'MTEXT') {
        if (code === 10) cur.x1 = num;
        else if (code === 20) cur.y1 = num;
        else if (code === 40) cur.h = num;
        else if (code === 1) cur.text = (cur.text || '') + val;
        else if (code === 3) cur.text = (cur.text || '') + val;
      }
    }

    // 計算幾何包圍盒（優先使用檔頭 $EXTMIN/$EXTMAX；否則以百分位排除離群圖元）
    const validExt = isFinite(extMin.x) && isFinite(extMin.y) && isFinite(extMax.x) && isFinite(extMax.y)
      && extMin.x != null && extMin.y != null && extMax.x != null && extMax.y != null
      && extMin.x < extMax.x && extMin.y < extMax.y
      && Math.abs(extMin.x) < 1e15 && Math.abs(extMin.y) < 1e15
      && Math.abs(extMax.x) < 1e15 && Math.abs(extMax.y) < 1e15;

    let bounds;
    if (validExt) {
      bounds = { minX: extMin.x, minY: extMin.y, maxX: extMax.x, maxY: extMax.y };
    } else {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const xs = [], ys = [];
      const expand = (x, y) => {
        if (!isFinite(x) || !isFinite(y)) return;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        xs.push(x); ys.push(y);
      };
      entities.forEach(e => {
        if (e.type === 'line') { expand(e.x1, e.y1); expand(e.x2, e.y2); }
        else if (e.type === 'polyline') { e.pts.forEach(p => expand(p.x, p.y)); }
        else if (e.type === 'circle' || e.type === 'arc') {
          expand(e.cx - e.r, e.cy - e.r); expand(e.cx + e.r, e.cy + e.r);
        } else if (e.type === 'text') { expand(e.x, e.y); }
      });

      if (!isFinite(minX)) {
        bounds = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
      } else if (xs.length >= 40) {
        xs.sort((a, b) => a - b);
        ys.sort((a, b) => a - b);
        const lo = Math.floor(xs.length * 0.01);
        const hi = Math.min(xs.length - 1, Math.ceil(xs.length * 0.99));
        const pMinX = xs[lo], pMaxX = xs[hi];
        const pMinY = ys[lo], pMaxY = ys[hi];
        const padX = (pMaxX - pMinX) * 0.02;
        const padY = (pMaxY - pMinY) * 0.02;
        bounds = {
          minX: Math.max(minX, pMinX - padX),
          minY: Math.max(minY, pMinY - padY),
          maxX: Math.min(maxX, pMaxX + padX),
          maxY: Math.min(maxY, pMaxY + padY),
        };
      } else {
        bounds = { minX, minY, maxX, maxY };
      }
    }

    return { entities, bounds, insUnits };
  }

  // ── 載入 DXF 文字 ──────────────────────────────────────
  function loadDxfText(text, filename = 'underlay.dxf') {
    const parsed = parseDxf(text);
    if (!parsed.entities.length) {
      if (typeof Toast !== 'undefined') Toast.show('DXF 檔內找不到可識別的線條或幾何圖元（請確認存成 ASCII DXF）', 'warn');
      return false;
    }

    // 推算單位：優先看 $INSUNITS（4=mm, 5=cm, 6=m），否則依圖面最大跨度推算
    let unitScale = 1; // 預設 mm
    if (parsed.insUnits === 4) unitScale = 1;
    else if (parsed.insUnits === 5) unitScale = 10;
    else if (parsed.insUnits === 6) unitScale = 1000;
    else {
      const spanX = parsed.bounds.maxX - parsed.bounds.minX;
      const spanY = parsed.bounds.maxY - parsed.bounds.minY;
      const maxSpan = Math.max(spanX, spanY);
      if (maxSpan > 0 && maxSpan < 250) unitScale = 1000;      // 公尺 → mm
      else if (maxSpan >= 250 && maxSpan < 3000) unitScale = 10; // 公分 → mm
    }

    const offsetX = 1000;
    const offsetY = 1000;

    _data = {
      filename,
      entities: parsed.entities,
      bounds: parsed.bounds,
      unitScale,
      offsetX,
      offsetY,
      opacity: 0.35,
      visible: true,
    };

    // 自動擴大場地並縮放到底圖範圍
    const totalW = (parsed.bounds.maxX - parsed.bounds.minX) * unitScale + offsetX * 2;
    const totalD = (parsed.bounds.maxY - parsed.bounds.minY) * unitScale + offsetY * 2;
    if (typeof App !== 'undefined' && App.getScene) {
      const sc = App.getScene();
      if (sc) {
        if (totalW > sc.lengthMm) sc.lengthMm = Math.ceil(totalW / 1000) * 1000;
        if (totalD > sc.widthMm) sc.widthMm = Math.ceil(totalD / 1000) * 1000;
      }
    }

    if (typeof App !== 'undefined') {
      if (App.fitScene) App.fitScene();
      else if (App.redraw) App.redraw();
    }
    if (typeof Toast !== 'undefined') {
      const unitTxt = unitScale === 1000 ? 'm（已自動換算 ×1000）' : unitScale === 10 ? 'cm（已自動換算 ×10）' : 'mm';
      Toast.show(`已匯入 DXF 底圖「${filename}」共 ${parsed.entities.length} 個圖元（偵測單位：${unitTxt}）`, 'success');
    }
    return true;
  }

  // ── 檔案選擇器 ──────────────────────────────────────────
  function openPicker() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.dxf';
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (loadDxfText(String(reader.result || ''), file.name)) {
          openSettings(); // 匯入後開啟設定視窗讓使用者微調單位與對齊
        }
      };
      reader.readAsText(file, 'utf-8');
    };
    inp.click();
  }

  // ── 座標轉換（DXF 座標 → 畫布世界 mm 座標，含 Y 軸翻轉） ──
  function _toWorld(dx, dy) {
    if (!_data) return { x: dx, y: dy };
    const { bounds, unitScale, offsetX, offsetY } = _data;
    return {
      x: (dx - bounds.minX) * unitScale + offsetX,
      y: (bounds.maxY - dy) * unitScale + offsetY,
    };
  }

  // ── 繪製在 2D 畫布最底層 ──────────────────────────────
  function draw(ctx, scale) {
    if (!_data || !_data.visible || !_data.entities.length) return;
    ctx.save();
    ctx.globalAlpha = _data.opacity ?? 0.35;
    ctx.strokeStyle = '#94a3b8';
    ctx.fillStyle = '#94a3b8';
    ctx.lineWidth = 1;

    _data.entities.forEach(e => {
      if (e.type === 'line') {
        const p1 = _toWorld(e.x1, e.y1);
        const p2 = _toWorld(e.x2, e.y2);
        ctx.beginPath();
        ctx.moveTo(p1.x * scale, p1.y * scale);
        ctx.lineTo(p2.x * scale, p2.y * scale);
        ctx.stroke();
      } else if (e.type === 'polyline') {
        if (e.pts.length < 2) return;
        ctx.beginPath();
        const p0 = _toWorld(e.pts[0].x, e.pts[0].y);
        ctx.moveTo(p0.x * scale, p0.y * scale);
        for (let i = 1; i < e.pts.length; i++) {
          const pi = _toWorld(e.pts[i].x, e.pts[i].y);
          ctx.lineTo(pi.x * scale, pi.y * scale);
        }
        if (e.closed) ctx.closePath();
        ctx.stroke();
      } else if (e.type === 'circle') {
        const pc = _toWorld(e.cx, e.cy);
        ctx.beginPath();
        ctx.arc(pc.x * scale, pc.y * scale, e.r * _data.unitScale * scale, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.type === 'arc') {
        const pc = _toWorld(e.cx, e.cy);
        // DXF 角度為逆時針 (Y 向上)；轉為 Canvas 順時針 (Y 向下) 需取負值交換起終角
        const a1 = -e.a2 * Math.PI / 180;
        const a2 = -e.a1 * Math.PI / 180;
        ctx.beginPath();
        ctx.arc(pc.x * scale, pc.y * scale, e.r * _data.unitScale * scale, a1, a2);
        ctx.stroke();
      } else if (e.type === 'text' && scale > 0.15) {
        const pt = _toWorld(e.x, e.y);
        const fontPx = Math.max(9, Math.min(18, (e.h || 150) * _data.unitScale * scale));
        ctx.font = `${fontPx}px sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(e.text, pt.x * scale, pt.y * scale);
      }
    });
    ctx.restore();
  }

  // ── 設定對話框（單位 / 偏移 / 透明度 / 顯示開關 / 清除） ──
  function openSettings() {
    document.getElementById('dxf-import-modal')?.remove();
    if (!_data) {
      openPicker();
      return;
    }

    const modal = document.createElement('div');
    modal.id = 'dxf-import-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:600;display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#1f2021;border:1px solid #3c3d3e;border-radius:12px;width:380px;max-width:95vw;padding:20px;color:#e6e6e6;box-shadow:0 24px 48px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="font-weight:800;font-size:15px;">DXF 參考底圖設定</div>
          <button onclick="document.getElementById('dxf-import-modal').remove()" style="background:none;border:none;color:#a6a6a6;cursor:pointer;font-size:18px;">✕</button>
        </div>
        <div style="font-size:12px;color:#a6a6a6;margin-bottom:12px;">檔案：${_data.filename}（${_data.entities.length} 個圖元）</div>
        <div style="display:grid;gap:10px;font-size:12px;">
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>顯示底圖</span>
            <input type="checkbox" id="dxf-vis" ${_data.visible ? 'checked' : ''}>
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>原圖單位</span>
            <select id="dxf-unit" style="background:#2a2b2c;border:1px solid #3c3d3e;color:#e6e6e6;padding:4px 8px;border-radius:6px;">
              <option value="1" ${_data.unitScale === 1 ? 'selected' : ''}>毫米 (mm)</option>
              <option value="10" ${_data.unitScale === 10 ? 'selected' : ''}>公分 (cm)</option>
              <option value="1000" ${_data.unitScale === 1000 ? 'selected' : ''}>公尺 (m)</option>
            </select>
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>X 偏移 (mm)</span>
            <input type="number" id="dxf-ox" value="${_data.offsetX}" step="500" style="width:110px;background:#2a2b2c;border:1px solid #3c3d3e;color:#e6e6e6;padding:4px 8px;border-radius:6px;">
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>Y 偏移 (mm)</span>
            <input type="number" id="dxf-oy" value="${_data.offsetY}" step="500" style="width:110px;background:#2a2b2c;border:1px solid #3c3d3e;color:#e6e6e6;padding:4px 8px;border-radius:6px;">
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>透明度</span>
            <input type="range" id="dxf-op" min="0.1" max="0.9" step="0.05" value="${_data.opacity}" style="width:120px;">
          </label>
        </div>
        <div style="display:flex;gap:8px;margin-top:18px;">
          <button onclick="DxfImport.clear();document.getElementById('dxf-import-modal').remove();" style="padding:8px 12px;background:#450a0a;color:#ef8773;border:1px solid #7f1d1d;border-radius:7px;cursor:pointer;font-size:12px;">移除底圖</button>
          <button onclick="DxfImport.openPicker()" style="padding:8px 12px;background:#2a2b2c;color:#e6e6e6;border:1px solid #3c3d3e;border-radius:7px;cursor:pointer;font-size:12px;">更換檔案…</button>
          <button onclick="DxfImport.applySettings()" style="flex:1;padding:8px 12px;background:#3994bc;color:white;border:none;border-radius:7px;cursor:pointer;font-weight:700;font-size:12px;">套用</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  function applySettings() {
    if (!_data) return;
    _data.visible = document.getElementById('dxf-vis')?.checked ?? true;
    _data.unitScale = Number(document.getElementById('dxf-unit')?.value || 1);
    _data.offsetX = Number(document.getElementById('dxf-ox')?.value || 0);
    _data.offsetY = Number(document.getElementById('dxf-oy')?.value || 0);
    _data.opacity = Number(document.getElementById('dxf-op')?.value || 0.35);
    document.getElementById('dxf-import-modal')?.remove();
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
  }

  function clear() {
    _data = null;
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
    if (typeof Toast !== 'undefined') Toast.show('已移除 DXF 參考底圖', 'info');
  }

  function getData() { return _data; }

  return { parseDxf, loadDxfText, openPicker, openSettings, applySettings, clear, draw, getData };
})();
