/* Cleanroom Master Pro — DOM / number helpers, toast */

function num(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return isNaN(n) ? fallback : n;
}

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmt(val, d = 1) {
  if (val === null || val === undefined || isNaN(val)) return '—';
  return Number(val).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

const $ = id => document.getElementById(id);

// ── Safe Math Evaluator for Number Fields (Section 4.8) ──
function evaluateSimpleMath(expr) {
  if (typeof expr !== 'string') return null;
  const clean = expr.trim();
  if (!/^[0-9.\s+\-*/()]+$/.test(clean)) return null;
  if (!/[+\-*/]/.test(clean)) return null;
  try {
    const res = Function('"use strict"; return (' + clean + ')')();
    if (typeof res === 'number' && !isNaN(res) && isFinite(res)) {
      return res;
    }
  } catch (e) {}
  return null;
}

function showToast(txt) {
  const el = $('toast');
  const msgEl = $('toastMsg');
  if (msgEl) msgEl.innerText = txt;
  else if (el) el.innerText = txt;
  if (el) {
    el.style.display = 'flex';
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 3200);
  }
}
