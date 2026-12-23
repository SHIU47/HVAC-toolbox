// ── Toast 全域提示系統 (Toast Notifications) ─────────────────────────
// 取代原本零散的 alert()：不阻塞操作、右下角堆疊、3 秒自動消失、點擊可提早關閉。
// 同時掛上 window.onerror / unhandledrejection，讓未預期的錯誤至少有可見提示，
// 不會靜默失敗（P0-3，升級修正計畫）。
//
// confirm() 不在取代範圍內——那是需要使用者二選一才能繼續的阻斷式互動
// （例如 AI Layout 清空畫布前的確認），語意上跟「提示訊息」不同。

const Toast = (() => {
  const AUTO_DISMISS_MS = 3000;
  let container = null;

  const STYLE_BY_TYPE = {
    info:    { bg: 'rgba(42,43,44,0.95)',  border: '#3c3d3e', icon: 'ph-info',         iconColor: '#a6a6a6' },
    success: { bg: 'rgba(6,78,59,0.95)',   border: '#059669', icon: 'ph-check-circle', iconColor: '#34d399' },
    warn:    { bg: 'rgba(120,53,15,0.95)', border: '#d97706', icon: 'ph-warning',      iconColor: '#e0b97f' },
    error:   { bg: 'rgba(127,29,29,0.95)', border: '#dc2626', icon: 'ph-x-circle',     iconColor: '#ef8773' },
  };

  function _ensureContainer() {
    if (container && document.body.contains(container)) return container;
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = `
      position:fixed; right:16px; bottom:16px; z-index:2000;
      display:flex; flex-direction:column-reverse; gap:8px;
      pointer-events:none;
    `;
    document.body.appendChild(container);
    return container;
  }

  function _escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function show(msg, type = 'info') {
    const cfg = STYLE_BY_TYPE[type] || STYLE_BY_TYPE.info;
    const el = document.createElement('div');
    el.style.cssText = `
      pointer-events:auto; max-width:320px; padding:10px 14px; cursor:pointer;
      background:${cfg.bg}; border:1px solid ${cfg.border}; border-radius:10px;
      color:#e6e6e6; font-size:12.5px; line-height:1.5; box-shadow:0 8px 24px rgba(0,0,0,0.4);
      display:flex; align-items:flex-start; gap:8px; white-space:pre-line;
      opacity:0; transform:translateY(8px); transition:opacity 0.2s ease, transform 0.2s ease;
    `;
    el.innerHTML = `<i class="ph-fill ${cfg.icon}" style="color:${cfg.iconColor};font-size:16px;flex-shrink:0;margin-top:1px;"></i><span>${_escapeHtml(msg)}</span>`;
    _ensureContainer().appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 200);
    };
    el.addEventListener('click', dismiss);
    setTimeout(dismiss, AUTO_DISMISS_MS);
  }

  window.addEventListener('error', e => {
    show(`發生未預期的錯誤：${e.message}`, 'error');
  });
  window.addEventListener('unhandledrejection', e => {
    show(`發生未預期的錯誤：${e.reason?.message || e.reason}`, 'error');
  });

  return { show };
})();
