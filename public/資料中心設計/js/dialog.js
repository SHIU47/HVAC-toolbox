// ── 共用對話框（V1.2）──────────────────────────────────────────────────
// 取代原生 window.prompt/confirm：Electron 不支援 prompt()，原生對話框外觀也
// 跟程式不一致。全部回傳 Promise，按取消或 Esc 時：
//   form()    → null
//   confirm() → false
//   choice()  → null
// 不依賴其他模組，可以最早載入。

const Dialog = (() => {

  function _esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // 建立遮罩與對話框骨架，回傳 { root, box, close }
  function _open(html, onKey) {
    const root = document.createElement('div');
    root.className = 'dlg-overlay';
    root.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(root);
    const box = root.querySelector('.dlg-box');
    const keyHandler = e => { e.stopPropagation(); onKey && onKey(e); };
    root.addEventListener('keydown', keyHandler);
    const close = () => root.remove();
    return { root, box, close };
  }

  // fields: [{ key, label, type:'text'|'number', value, min, max, step, suffix, required }]
  // validate(values) 回傳錯誤字串（顯示在對話框內）或 null
  function form({ title, message = '', fields = [], okText = '確定', cancelText = '取消', validate = null }) {
    return new Promise(resolve => {
      const rows = fields.map((f, i) => `
        <label class="dlg-field">
          <span class="dlg-label">${_esc(f.label)}</span>
          <span class="dlg-input-wrap">
            <input class="dlg-input" data-key="${_esc(f.key)}" type="${f.type === 'number' ? 'number' : 'text'}"
              value="${_esc(f.value)}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}
              ${f.step != null ? `step="${f.step}"` : ''} ${i === 0 ? 'autofocus' : ''}>
            ${f.suffix ? `<span class="dlg-suffix">${_esc(f.suffix)}</span>` : ''}
          </span>
        </label>`).join('');
      let done = false;
      const finish = v => { if (done) return; done = true; dlg.close(); resolve(v); };
      const submit = () => {
        const values = {};
        for (const f of fields) {
          const el = dlg.box.querySelector(`[data-key="${CSS.escape(f.key)}"]`);
          const raw = el.value.trim();
          if (f.type === 'number') {
            const n = Number(raw);
            if (raw === '' || !isFinite(n)) return _err(`「${f.label}」需為數字`);
            if (f.min != null && n < f.min) return _err(`「${f.label}」不可小於 ${f.min}`);
            if (f.max != null && n > f.max) return _err(`「${f.label}」不可大於 ${f.max}`);
            values[f.key] = n;
          } else {
            if (f.required && !raw) return _err(`請輸入「${f.label}」`);
            values[f.key] = raw;
          }
        }
        const msg = validate ? validate(values) : null;
        if (msg) return _err(msg);
        finish(values);
      };
      const _err = msg => { const e = dlg.box.querySelector('.dlg-error'); e.textContent = msg; e.hidden = false; };
      const dlg = _open(`
        <div class="dlg-title">${_esc(title)}</div>
        ${message ? `<div class="dlg-message">${_esc(message)}</div>` : ''}
        <div class="dlg-fields">${rows}</div>
        <div class="dlg-error" hidden></div>
        <div class="dlg-actions">
          <button class="dlg-btn" data-act="cancel">${_esc(cancelText)}</button>
          <button class="dlg-btn dlg-btn--primary" data-act="ok">${_esc(okText)}</button>
        </div>`, e => {
        if (e.key === 'Escape') finish(null);
        else if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
      dlg.box.querySelector('[data-act="cancel"]').onclick = () => finish(null);
      dlg.box.querySelector('[data-act="ok"]').onclick = submit;
      dlg.root.addEventListener('mousedown', e => { if (e.target === dlg.root) finish(null); });
      const first = dlg.box.querySelector('.dlg-input');
      if (first) { first.focus(); first.select(); }
    });
  }

  // 單一欄位輸入，回傳字串（或 number）；取消回傳 null
  async function prompt({ title, label, value = '', type = 'text', min, max, step, suffix, okText }) {
    const r = await form({ title, okText, fields: [{ key: 'v', label, value, type, min, max, step, suffix, required: type !== 'number' }] });
    return r ? r.v : null;
  }

  // buttons: [{ id, label, kind:'primary'|'danger'|undefined }]，Esc／點遮罩回傳 null
  function choice({ title, message = '', buttons }) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; dlg.close(); resolve(v); };
      const btnHtml = buttons.map(b =>
        `<button class="dlg-btn${b.kind ? ' dlg-btn--' + b.kind : ''}" data-id="${_esc(b.id)}">${_esc(b.label)}</button>`).join('');
      const dlg = _open(`
        <div class="dlg-title">${_esc(title)}</div>
        ${message ? `<div class="dlg-message">${_esc(message).replace(/\n/g, '<br>')}</div>` : ''}
        <div class="dlg-actions">${btnHtml}</div>`, e => {
        if (e.key === 'Escape') finish(null);
      });
      dlg.box.querySelectorAll('[data-id]').forEach(el => { el.onclick = () => finish(el.dataset.id); });
      dlg.root.addEventListener('mousedown', e => { if (e.target === dlg.root) finish(null); });
      const primary = dlg.box.querySelector('.dlg-btn--primary, .dlg-btn--danger') || dlg.box.querySelector('[data-id]');
      if (primary) primary.focus();
    });
  }

  async function confirm({ title, message = '', okText = '確定', cancelText = '取消', danger = false }) {
    const r = await choice({ title, message, buttons: [
      { id: 'cancel', label: cancelText },
      { id: 'ok', label: okText, kind: danger ? 'danger' : 'primary' },
    ] });
    return r === 'ok';
  }

  return { form, prompt, choice, confirm };

})();
