# 歷史與未使用的歸檔檔案 (_archive)

此資料夾存放專案重構、模組化與升級過程中已不再直接被主程式（index.html / electron-main.js）引用的舊版原型、生成檔與歷史模組：

| 檔案名稱 | 說明 |
| :--- | :--- |
| 3D模擬模型.html | 早期單一 HTML 檔案的原型版本，現已完整模組化為獨立的 JS/CSS 結構。 |
| levels.js | 舊版多樓層管理模組，相關功能已整合至 section.js 與 render3d.js。 |
| pipes.js | 舊版管線繪製模組，相關邏輯已併入二維 Layout 引擎與各設備屬性中。 |
| standalone_server.js | 過去嘗試 Node.js 單檔封裝時由 tools/bundle.js 產生的內嵌靜態檔伺服器腳本（約 566 KB），現行已改用 Electron（electron-main.js）打包。 |
