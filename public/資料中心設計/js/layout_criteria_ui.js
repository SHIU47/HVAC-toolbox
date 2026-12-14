// ── 檢核準則視窗（V1.9g Phase 2）──────────────────────────────────────────
// 9 個佈局／容量判斷門檻：每列顯示採用值、出處標籤（範本／使用者／內建 ⚠），
// 可載入範本 JSON、逐項覆蓋、還原。資料存在 state.extensions.layoutCriteria，
// 取值邏輯在 assumptions.js（resolveAssumption），這裡只負責畫面。
const LayoutCriteriaUI = (() => {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TAG = {
    preset: { text: '範本', bg: '#264f78' },
    user: { text: '使用者', bg: '#2d6a4f' },
    builtin: { text: '內建 ⚠', bg: '#6b3a1f' },
  };

  function _clone(c) { return c ? JSON.parse(JSON.stringify(c)) : { presetName: GENERIC_LAYOUT_PRESET.name, preset: null, overrides: {} }; }

  // 目前專案的準則摘要（給規則檢核面板顯示一行）
  function summaryText() {
    const st = App.getState();
    const c = st.extensions?.layoutCriteria || null;
    const rows = LAYOUT_CRITERIA_KEYS.map(k => resolveAssumption(k, c));
    const nB = rows.filter(r => r.tag === 'builtin').length;
    return `檢核準則：${esc(c?.presetName || GENERIC_LAYOUT_PRESET.name)}｜${rows.length - nB} 項有依據、${nB} 項內建 ⚠`;
  }

  function open() {
    const st = App.getState();
    if (!st.extensions) st.extensions = {};
    let crit = _clone(st.extensions.layoutCriteria);
    document.getElementById('layout-criteria-modal')?.remove();
    const ov = document.createElement('div');
    ov.id = 'layout-criteria-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#1f1f1f;color:#e6e6e6;border:1px solid #3c3c3c;border-radius:10px;width:min(860px,95vw);max-height:88vh;display:flex;flex-direction:column;font-size:12px;';
    ov.appendChild(box);

    function render() {
      const p = crit.preset;
      const rows = LAYOUT_CRITERIA_KEYS.map(k => {
        const r = resolveAssumption(k, crit);
        const t = TAG[r.tag];
        const hasOv = crit.overrides && crit.overrides[k] != null;
        const fallback = resolveAssumption(k, { ...crit, overrides: {} });
        return `<tr style="border-bottom:1px solid #2b2b2b;">
          <td style="padding:6px 8px;">${esc(r.label)}</td>
          <td style="padding:6px 8px;white-space:nowrap;">
            <input data-key="${k}" type="number" step="any" min="0" value="${hasOv ? crit.overrides[k] : ''}" placeholder="${fallback.value}"
              style="width:84px;background:#181818;color:#e6e6e6;border:1px solid #3c3c3c;border-radius:4px;padding:3px 6px;text-align:right;">
            <span style="color:#8c8c8c;margin-left:4px;">${esc(r.unit)}</span>
          </td>
          <td style="padding:6px 8px;white-space:nowrap;color:#8cc4de;text-align:right;">${r.value}</td>
          <td style="padding:6px 8px;"><span style="padding:1px 6px;border-radius:3px;font-size:10px;background:${t.bg};color:#fff;">${t.text}</span>
            <span style="color:#a6a6a6;margin-left:6px;">${esc(r.tag === 'user' ? `覆蓋（範本／內建為 ${fallback.value}）` : r.source)}</span></td>
          <td style="padding:6px 8px;">${hasOv ? `<button data-reset="${k}" style="white-space:nowrap;padding:2px 8px;background:#2a2b2c;color:#cccccc;border:1px solid #3c3d3e;border-radius:4px;cursor:pointer;font-size:11px;">還原</button>` : ''}</td>
        </tr>`;
      }).join('');
      box.innerHTML = `<style>#layout-criteria-modal input::placeholder{color:#5f5f5f;font-style:italic;}</style>
        <div style="padding:12px 16px;border-bottom:1px solid #2b2b2b;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <div style="font-weight:700;font-size:14px;">檢核準則（範本：${esc(crit.presetName || GENERIC_LAYOUT_PRESET.name)}）${p?.confidential ? '<span style="margin-left:8px;padding:1px 6px;border-radius:3px;font-size:10px;background:#7a2e2e;color:#fff;">機密</span>' : ''}</div>
            <div style="color:#8c8c8c;margin-top:3px;">取值順序：使用者輸入 → 範本 → 內建值。內建值沒有出處，標「內建 ⚠」。</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button id="lc-load" style="padding:5px 10px;background:#0e639c;color:#fff;border:none;border-radius:5px;cursor:pointer;font-size:11px;">載入範本 JSON</button>
            ${p ? '<button id="lc-clear" style="padding:5px 10px;background:#2a2b2c;color:#cccccc;border:1px solid #3c3d3e;border-radius:5px;cursor:pointer;font-size:11px;">移除範本</button>' : ''}
            <input id="lc-file" type="file" accept=".json" style="display:none;">
          </div>
        </div>
        <div style="padding:12px 16px;overflow:auto;flex:1;">
          ${p?.note ? `<div style="color:#a6a6a6;margin-bottom:8px;">${esc(p.note)}</div>` : ''}
          <table style="width:100%;border-collapse:collapse;">
            <thead><tr style="color:#8c8c8c;text-align:left;border-bottom:1px solid #3c3c3c;">
              <th style="padding:6px 8px;">項目</th><th style="padding:6px 8px;">自行輸入（空白＝不覆蓋）</th><th style="padding:6px 8px;text-align:right;">採用值</th><th style="padding:6px 8px;">出處</th><th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
          ${p?.notSpecified?.length ? `<div style="margin-top:10px;padding:8px;border:1px solid #3c3c3c;border-radius:6px;color:#e0b97f;">範本未規定：${p.notSpecified.map(esc).join('、')}</div>` : ''}
        </div>
        <div style="padding:10px 16px;border-top:1px solid #2b2b2b;display:flex;justify-content:flex-end;gap:8px;">
          <button id="lc-cancel" style="padding:6px 14px;background:#2a2b2c;color:#cccccc;border:1px solid #3c3d3e;border-radius:6px;cursor:pointer;">取消</button>
          <button id="lc-apply" style="padding:6px 14px;background:#0e639c;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">套用並關閉</button>
        </div>`;

      box.querySelectorAll('input[data-key]').forEach(inp => {
        inp.onchange = () => {
          const k = inp.dataset.key, v = inp.value.trim();
          crit.overrides = crit.overrides || {};
          if (v === '') delete crit.overrides[k];
          else if (Number(v) > 0) crit.overrides[k] = Number(v);
          else { Toast?.show('請輸入大於 0 的數值', 'warn'); }
          render();
        };
      });
      box.querySelectorAll('button[data-reset]').forEach(b => {
        b.onclick = () => { delete crit.overrides[b.dataset.reset]; render(); };
      });
      box.querySelector('#lc-cancel').onclick = () => ov.remove();
      box.querySelector('#lc-apply').onclick = () => apply(crit, ov);
      box.querySelector('#lc-load').onclick = () => box.querySelector('#lc-file').click();
      box.querySelector('#lc-clear')?.addEventListener('click', () => { crit.preset = null; crit.presetName = GENERIC_LAYOUT_PRESET.name; render(); });
      box.querySelector('#lc-file').onchange = e => {
        const f = e.target.files?.[0];
        if (!f) return;
        f.text().then(txt => loadPresetText(txt, crit)).then(() => render())
          .catch(err => Toast?.show('載入範本失敗：' + err.message, 'error'));
      };
    }

    render();
    document.body.appendChild(ov);
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  }

  // 範本文字套到 crit（保留使用者覆蓋）；測試與檔案選擇器共用
  function loadPresetText(txt, crit) {
    const preset = parseLayoutPreset(txt);
    crit.preset = preset;
    crit.presetName = preset.name;
    return crit;
  }

  function apply(crit, ov) {
    const st = App.getState();
    if (!st.extensions) st.extensions = {};
    const norm = normalizeLayoutCriteria(crit);
    // 沒有範本也沒有覆蓋 → 存 null（與舊專案相同）
    st.extensions.layoutCriteria = (norm && (norm.preset || Object.keys(norm.overrides).length)) ? norm : null;
    if (typeof ProjectManager !== 'undefined' && ProjectManager.markDirty) ProjectManager.markDirty();
    App.redraw();
    ov?.remove();
    Toast?.show(`已套用檢核準則：${st.extensions.layoutCriteria?.presetName || GENERIC_LAYOUT_PRESET.name}`, 'info');
  }

  return { open, apply, loadPresetText, summaryText };
})();
