(function (global) {
  'use strict';

  // ── 浮動設備選單：從接口拉到空白處、或在管段上插入設備時使用 ──
  const D = global.HF_EQUIP;
  const SYM = global.HF_SVG;
  let el = null, onClose = null;

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function close() {
    if (!el) return;
    el.remove(); el = null;
    document.removeEventListener('mousedown', outside, true);
    const f = onClose; onClose = null;
    if (f) f();
  }
  function outside(e) { if (el && !el.contains(e.target)) close(); }

  function mount(x, y, html) {
    close();
    el = document.createElement('div');
    el.className = 'hf-pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = html;
    el.setAttribute('aria-label', el.querySelector('.hf-pop-h b').textContent);
    document.body.appendChild(el);
    place(x, y);
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key === 'Tab') { // 焦點留在選單內循環
        const f = [...el.querySelectorAll('button,input')], i = f.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
        return;
      }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || document.activeElement.type === 'number') return;
      const items = [...el.querySelectorAll('.hf-pop-item')], q = el.querySelector('[data-q]');
      if (!items.length) return;
      e.preventDefault(); e.stopPropagation();
      const i = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      if (i < 0) { if (q) q.focus(); } else items[Math.min(i, items.length - 1)].focus();
    });
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    return el;
  }
  function place(x, y) {
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - r.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - r.height - 8))}px`;
  }

  // opt: { x, y, title, types, recommended:Set, withCount, onPick(type, count, grouped), onClose }
  function pickEquip(opt) {
    const box = mount(opt.x, opt.y, `
      <div class="hf-pop-h"><b>${esc(opt.title)}</b><button type="button" class="hf-pop-x" aria-label="關閉">✕</button></div>
      ${opt.withCount ? `<div class="hf-pop-cnt">
        <label>台數 <input type="number" min="1" max="24" value="1" class="mono" data-cnt></label>
        <div class="seg-sm"><button type="button" class="on" aria-pressed="true" data-g="0">各畫一張</button><button type="button" aria-pressed="false" data-g="1">合成一張 ×N</button></div>
      </div>` : ''}
      <input type="search" class="search-box" placeholder="輸入名稱或縮寫篩選，Enter 選第一個" data-q>
      <div class="hf-pop-list"></div>`);
    onClose = opt.onClose || null;
    const list = box.querySelector('.hf-pop-list'), q = box.querySelector('[data-q]');
    let grouped = false;
    const pick = type => {
      const c = box.querySelector('[data-cnt]');
      const n = c ? Math.min(24, Math.max(1, parseInt(c.value, 10) || 1)) : 1;
      onClose = null; close();
      opt.onPick(type, n, grouped);
      if (opt.onClose) opt.onClose();
    };
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const l = opt.types.filter(t => { const d = D.EQUIP_DEFS[t]; return !s || `${d.name} ${d.enName} ${d.abbr}`.toLowerCase().includes(s); });
      list.innerHTML = l.map(t => {
        const d = D.EQUIP_DEFS[t];
        const solo = grouped && !D.canGroup(d) ? ' · 只能各畫一張' : '';
        return `<button type="button" class="hf-pop-item" data-t="${t}"><svg viewBox="${SYM.VIEWBOX}">${SYM.getSymbolSvg(t)}</svg><span><b>${esc(d.name)}</b><i>${d.abbr}${opt.recommended && opt.recommended.has(t) ? ' · 本案推薦' : ''}${solo}</i></span></button>`;
      }).join('') || '<div class="hf-pop-empty">沒有可相接的設備</div>';
    };
    draw();
    place(opt.x, opt.y);
    q.addEventListener('input', draw);
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { const f = list.querySelector('[data-t]'); if (f) pick(f.dataset.t); } });
    box.addEventListener('click', e => {
      if (e.target.closest('.hf-pop-x')) return close();
      const g = e.target.closest('[data-g]');
      if (g) { grouped = g.dataset.g === '1'; box.querySelectorAll('[data-g]').forEach(b => { b.classList.toggle('on', b === g); b.setAttribute('aria-pressed', b === g); }); draw(); return; }
      const it = e.target.closest('[data-t]');
      if (it) pick(it.dataset.t);
    });
    q.focus();
  }

  // opt: { x, y, title, hint, value, min, max, ok, onOk(n) }
  function askNumber(opt) {
    const box = mount(opt.x, opt.y, `
      <div class="hf-pop-h"><b>${esc(opt.title)}</b><button type="button" class="hf-pop-x" aria-label="關閉">✕</button></div>
      <div class="hf-pop-num"><input type="number" class="mono" min="${opt.min}" max="${opt.max}" value="${opt.value}"><button type="button" class="btn primary">${esc(opt.ok)}</button></div>
      ${opt.hint ? `<div class="hf-pop-hint">${esc(opt.hint)}</div>` : ''}`);
    const inp = box.querySelector('input');
    const go = () => { const n = Math.min(opt.max, Math.max(opt.min, parseInt(inp.value, 10) || opt.min)); close(); opt.onOk(n); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    box.addEventListener('click', e => { if (e.target.closest('.hf-pop-x')) close(); else if (e.target.closest('.primary')) go(); });
    inp.focus(); inp.select();
  }

  global.HF_POP = { pickEquip, askNumber, close, isOpen: () => Boolean(el) };
})(typeof window !== 'undefined' ? window : globalThis);
