// ── i18n 骨架 (zh-TW / en) ────────────────────────────────────────────
// t(key) 查表。預設 zh-TW；未翻譯的 key 一律顯示中文原文（fallback），
// 不要求一次翻完。目前只翻 Top bar / 工具列（放置/動作按鈕）/ 匯出選單
// ——這三塊對外簡報時最常需要英文介面；設備庫裡各種設備名稱（Rack/CDU/
// Fanwall...）維持中文骨架不動，之後有需要再擴充字典即可。
//
// 用法：畫面元素標上 data-i18n="key"（textContent）或
// data-i18n-title="key"（title 屬性），呼叫 I18n.applyToDom() 套用；
// 動態產生 HTML 的地方（_buildToolbar/Export.open）在 innerHTML 寫入
// 後自行呼叫一次 applyToDom()。

const I18n = (() => {
  const LS_LANG = 'dctwin:lang';

  // key → 中文原文（找不到英文翻譯，或語言設為 zh-TW 時的顯示內容）
  const ZH_FALLBACK = {
    'topbar.newProject': '新建專案', 'topbar.open': '開啟專案', 'topbar.save': '儲存',
    'topbar.saveAs': '另存新檔', 'topbar.undo': '復原', 'topbar.redo': '重做',
    'topbar.changeScene': '更換場景', 'topbar.shortcuts': '快捷鍵總覽',
    'tab.layout': '平面', 'tab.section': '剖面', 'tab.cfd': '3D',
    'toolbar.select': '選取', 'toolbar.cut': '剖面線', 'toolbar.templates': '範本', 'toolbar.aiLayout': 'AI 配置',
    'toolbar.rotate': '旋轉', 'toolbar.delete': '刪除',
    'export.menuTitle': '匯出 Export', 'export.dxf': 'DXF 平面圖（CAD，可用 AutoCAD 開啟）', 'export.png': '平面圖 PNG',
    'export.pdf': '完整報告 PDF（平面圖＋摘要＋BOM）', 'export.bom': '設備清單 BOM (CSV)',
    'export.summary': '檢視 Layout Summary', 'export.json': '專案 JSON',
  };

  const EN = {
    'topbar.newProject': 'New Project', 'topbar.open': 'Open', 'topbar.save': 'Save',
    'topbar.saveAs': 'Save As', 'topbar.undo': 'Undo', 'topbar.redo': 'Redo',
    'topbar.changeScene': 'Change Scene', 'topbar.shortcuts': 'Shortcuts',
    'tab.layout': 'Layout', 'tab.section': 'Section', 'tab.cfd': '3D',
    'toolbar.select': 'Select', 'toolbar.cut': 'Section Line', 'toolbar.templates': 'Templates', 'toolbar.aiLayout': 'AI Layout',
    'toolbar.rotate': 'Rotate', 'toolbar.delete': 'Delete',
    'export.menuTitle': 'Export', 'export.dxf': 'DXF Layout (CAD, opens in AutoCAD)', 'export.png': 'Layout PNG',
    'export.pdf': 'Full Report PDF (Layout + Summary + BOM)', 'export.bom': 'Bill of Materials (CSV)',
    'export.summary': 'View Layout Summary', 'export.json': 'Project JSON',
  };

  let lang = localStorage.getItem(LS_LANG) || 'zh-TW';

  function t(key) {
    if (lang === 'zh-TW') return ZH_FALLBACK[key] ?? key;
    return EN[key] ?? ZH_FALLBACK[key] ?? key;
  }

  function applyToDom() {
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    const btn = document.getElementById('lang-toggle-btn');
    if (btn) btn.textContent = lang === 'zh-TW' ? 'EN' : '中';
  }

  function setLang(l) {
    lang = l;
    localStorage.setItem(LS_LANG, l);
    applyToDom();
  }
  function getLang() { return lang; }
  function toggleLang() { setLang(lang === 'zh-TW' ? 'en' : 'zh-TW'); }

  return { t, setLang, getLang, toggleLang, applyToDom };
})();

// 這幾支 script 都放在 </body> 前，執行時整份 HTML（含頂列）已經解析完成，
// 這裡直接套用一次即可覆蓋到頂列這些靜態元素
I18n.applyToDom();
