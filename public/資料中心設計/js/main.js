// ── 應用程式入口：場景選擇器控制 ──────────────────────────────────────
// App / Section / Render3D / Sim / History / ProjectManager 都是classic
// <script> 產生的共用全域變數（載入順序見 index.html），這裡不需要、也
// 不使用 import/export —— 全站刻意不用 ES module，這樣不論是用本機伺服器
// 開啟還是直接雙擊 index.html（file://），都能正常運作。
//
// start() 呼叫 ProjectManager.newProject()，讓「選場景後開始設計」與
// 「New Project」是同一個進入點（配發新的專案 meta、重置 dirty 狀態）。
const SceneSelector = {
  selected: null,

  select(card) {
    document.querySelectorAll('.scene-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    this.selected = card.dataset.scene;
    document.getElementById('start-btn').disabled = false;
  },

  start() {
    if (!this.selected) return;
    const cfg = this._buildConfig();
    ProjectManager.newProject(cfg);
  },

  reopen() { ProjectManager.goHome(); },

  // 首頁「常用尺寸」：填入長寬，不直接建立（讓使用者確認後再按建立）
  preset(l, w) {
    document.getElementById('dc-length').value = l;
    document.getElementById('dc-width').value = w;
    document.getElementById('start-btn').focus();
  },

  _buildConfig() {
    // R1：場景收斂成單一「大型資料中心」，不再需要依 scene key 分支
    return { scene: this.selected,
      lengthM: +document.getElementById('dc-length').value,
      widthM:  +document.getElementById('dc-width').value };
  }
};

// R1：只剩一張場景卡，開場就直接選起來，使用者不用多點一次卡片才能按「開始設計」
(function _autoSelectSingleScene() {
  const card = document.querySelector('.scene-card[data-scene="datacenter"]');
  if (card) SceneSelector.select(card);
})();

// ── Topbar「檔案」下拉選單 ────────────────────────────────────────────
const FileMenu = {
  toggle(e) {
    e.stopPropagation();
    document.getElementById('file-menu').classList.toggle('hidden');
  },
  close() { document.getElementById('file-menu')?.classList.add('hidden'); },
  run(fn) { this.close(); fn(); },
};
document.addEventListener('mousedown', e => {
  if (!e.target.closest('.file-menu-wrap')) FileMenu.close();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') FileMenu.close(); });
