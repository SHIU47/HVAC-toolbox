// ── Undo / Redo 骨架 ──────────────────────────────────────────────────
// 採整包 state snapshot（非 command/patch pattern）：實作簡單，且 Phase 2
// 多選批次操作的 undo 可以直接沿用（整個 objects 陣列一起存/還原，不管
// 一次動作改了幾個物件）。
//
// 用法：layout2d.js 在 App.init() 時呼叫 History.init({getSnapshot, applySnapshot})
// 提供讀取/套用 snapshot 的方式；之後每個會修改 state 的操作，在「動作發生前」
// 呼叫 History.pushSnapshot()，讓 undo 永遠還原到動作前一刻。
//
// History.subscribe(fn) 讓其他模組（例如 project.js 的自動儲存）在每次
// push/undo/redo 後收到通知，而不需要 layout2d.js 知道 project.js 的存在。

const History = (() => {

  const MAX_DEPTH = 50;

  let _undoStack = [];
  let _redoStack = [];
  let _capacity = MAX_DEPTH;
  let _suppressed = false;
  let _getSnapshot = null;
  let _applySnapshot = null;
  const _subscribers = [];

  function init({ getSnapshot, applySnapshot, capacity } = {}) {
    _getSnapshot = getSnapshot;
    _applySnapshot = applySnapshot;
    if (capacity) _capacity = capacity;
  }

  function subscribe(fn) {
    _subscribers.push(fn);
  }

  function _notify() {
    _subscribers.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  }

  function pushSnapshot(label = '') {
    if (_suppressed || !_getSnapshot) return;
    _undoStack.push({ label, state: _getSnapshot(), t: Date.now() });
    if (_undoStack.length > _capacity) _undoStack.shift();
    _redoStack = [];
    _updateUi();
    _notify();
  }

  function undo() {
    if (!_undoStack.length || !_applySnapshot || !_getSnapshot) return false;
    const entry = _undoStack.pop();
    _redoStack.push({ label: entry.label, state: _getSnapshot(), t: Date.now() });
    _suppressed = true;
    _applySnapshot(entry.state);
    _suppressed = false;
    _updateUi();
    _notify();
    return true;
  }

  function redo() {
    if (!_redoStack.length || !_applySnapshot || !_getSnapshot) return false;
    const entry = _redoStack.pop();
    _undoStack.push({ label: entry.label, state: _getSnapshot(), t: Date.now() });
    _suppressed = true;
    _applySnapshot(entry.state);
    _suppressed = false;
    _updateUi();
    _notify();
    return true;
  }

  function canUndo() { return _undoStack.length > 0; }
  function canRedo() { return _redoStack.length > 0; }

  // New/Open/Import 呼叫這個，而不是 pushSnapshot——切換專案是上下文切換，不是可復原的編輯。
  function clear() {
    _undoStack = [];
    _redoStack = [];
    _updateUi();
  }

  function _updateUi() {
    const undoBtn = document.getElementById('btn-undo');
    const redoBtn = document.getElementById('btn-redo');
    if (undoBtn) undoBtn.classList.toggle('opacity-30', !canUndo());
    if (redoBtn) redoBtn.classList.toggle('opacity-30', !canRedo());
  }

  return { init, subscribe, pushSnapshot, undo, redo, canUndo, canRedo, clear };

})();
