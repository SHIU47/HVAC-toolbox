# 資料中心設計平台
### AI Data Center Layout Planner

AI／HPC 與傳統資料中心的設備佈局工具：2D 平面配置、3D 檢視、間距／淨空／容量檢核（IT kW、空冷／液冷容量、CDU 流量、N+1、UPS），以及 BOM、DXF、IFC 與圖面匯出。PUE／能耗計算不在本程式範圍，請用 PUE計算工具。

---

## 🚀 快速啟動

專案設計遵循**零依賴直接運行**原則，無需複雜編譯流程即可立即使用：

| 方式 | 說明 | 指令 / 操作 |
| :--- | :--- | :--- |
| **直接瀏覽器開啟 (最推薦)** | 零配置，直接雙擊即可在預設瀏覽器中開啟使用 | 雙擊 `啟動平台.bat` 或直接開啟 `index.html` |
| **本地開發伺服器** | 啟動簡易 HTTP 伺服器進行即時除錯與驗收 | `node tools/serve.js` (預設網址 `http://localhost:8791`) |
| **桌面應用程式 (Electron)** | 以獨立視窗的桌面軟體模式執行 | `npm install` 後執行 `npm start` |
| **打包 Windows 獨立 EXE** | 打包成可攜式 Windows 免安裝單一執行檔 | `npm run dist` (輸出於 `release/` 目錄) |

---

## 📁 資料夾結構說明

```text
資料中心設計/
├── 📄 index.html              # 系統主畫面入口與 UI 面板
├── 📄 style.css               # 樣式定義與主題色彩
├── 📄 electron-main.js        # Electron 桌面應用程式主進程
├── 📄 啟動平台.bat            # Windows 一鍵啟動腳本
├── 📄 package.json            # 專案相依套件與打包組態
├── 📄 package-lock.json       # 套件版本鎖定檔
├── 📄 .gitignore              # Git 版本控制排除規則
├── 📄 README.md               # 專案結構與使用說明文件
│
├── 📂 assets/                 # 視覺與圖示資源
│   ├── icon.ico               # Windows 應用程式圖示 (ICO)
│   └── icon.png               # 高解析度圖示 (PNG)
│
├── 📂 js/                     # 核心模組化 JavaScript 程式碼
│   ├── main.js                # 系統初始化與事件掛載
│   ├── state.js               # 全域狀態管理
│   ├── schema.js              # 資料結構與規格定義
│   ├── objects.js             # 機櫃、空調、電力設備定義與屬性
│   ├── layout2d.js            # 2D 畫布幾何繪圖與操作引擎
│   ├── render3d.js            # Three.js 3D 視覺化與互動渲染引擎
│   ├── section_box3d.js       # 3D 剖面框（局部材質切割與六面把手拖曳）
│   ├── models3d.js            # 3D 設備幾何模型建構器
│   ├── symbols.js             # 2D 設備圖塊（施工圖式符號）
│   ├── library.js             # 左側設備庫（分類、搜尋、最愛、拖放）
│   ├── sim.js                 # 工程估算視窗（V1.2 起已移除 CFD）
│   ├── metrics.js             # 負載容量、CDU 流量、備援與供電散熱容量指標計算
│   ├── assumptions.js         # 工程假設集中管理（每項附出處）
│   ├── ailayout.js            # AI 自動排櫃演算法
│   ├── section.js             # 剖面、管線斷面、長度量測與剖面圖匯出
│   ├── geom.js                # 幾何碰撞與座標轉換運算函式庫
│   ├── commands.js            # 使用者動作指令封裝
│   ├── history.js             # 動作歷史與復原／重做 (Undo/Redo)
│   ├── validation.js          # 間距、淨空與管線碰撞檢查
│   ├── project.js             # 專案儲存、自動儲存、首頁與最近專案
│   ├── dialog.js              # 共用對話框（取代 window.prompt/confirm）
│   ├── export.js              # 報表匯出、圖面截圖與 JSON 資料輸出
│   ├── dxf.js                 # AutoCAD DXF 匯出
│   ├── dxf_import.js          # DXF 2D 參考底圖匯入
│   ├── ifc_export.js          # IFC2X3 (BIM) 匯出
│   ├── ifc_import.js          # IFC (BIM) 匯入：解析、確認畫面、匯入摘要
│   ├── ifc_classify.js        # IFC 設備分類規則與記住的對應
│   ├── icons.js               # SVG 圖示（由 tools/build_icons.js 產生，勿手改）
│   ├── templates.js           # 快速配置產生器（範本＋列數／間距參數）
│   ├── presets.js             # 機櫃快速選型
│   ├── equip_types.js         # 專案設備表（各類設備預設規格）
│   ├── mep_draw.js            # 管線／Cable Tray／Busway 繪製（V1.7）
│   ├── elev_edit.js           # 高程編輯與視圖範圍（V1.8）
│   ├── nozzles.js             # 設備管口資料與規格庫匯入（V1.9）
│   ├── piping_loops.js        # 迴路表與配管準則範本（V1.9c）
│   ├── auto_route.js          # 自動配管引擎與 checkPiping 單一檢查（V1.9c/d）
│   ├── pipe_sizing.js         # 管徑估算（Darcy-Weisbach）
│   ├── fluid_props.js         # PG25 物性表（附出處）
│   ├── schedule_export.js     # 排程交換檔匯出（給專案管理工具）
│   ├── scenes.js              # 示範場景配置
│   ├── toast.js               # 提示訊息通知元件
│   └── i18n.js                # 繁中／英文多國語系字典
│
├── 📂 vendor/                 # 本機端離線第三方函式庫
│   ├── three.min.js           # Three.js 核心 3D 繪圖引擎
│   ├── OrbitControls.js       # Three.js 視角軌道控制
│   ├── tailwind.js            # Tailwind CSS 本機編譯運行腳本
│   ├── tween.umd.js           # 動畫補間平滑過渡函式庫
│   ├── web-ifc-*.js           # IFC 細部 3D 幾何（由 tools/build_web_ifc.js 產生）
│   └── phosphor/              # Phosphor Icons 原始 SVG（regular / bold / fill）
│
├── 📂 tools/                  # 開發輔助與打包工具
│   ├── serve.js               # 輕量本機 HTTP 開發伺服器
│   ├── build_icons.js         # 產生 js/icons.js
│   ├── bundle.js              # 單檔打包輔助腳本
│   ├── compile_exe.js         # SEA 原生編譯打包腳本
│   └── fixtures/              # 測試資料樣品 (例如 legacy-v4-sample.json)
│
├── 📂 tests/                  # 自動測試（npm test）
│   ├── smoke-test.js          # 冒煙測試
│   ├── metrics-test.js        # 工程數值驗算（手算對照）
│   ├── project-roundtrip-test.js # 存檔格式遷移
│   ├── ifc-import-test.js     # IFC 解析
│   ├── ifc-classify-test.js   # IFC 設備分類
│   ├── schedule-export-test.js # 排程交換檔
│   ├── mep-phase4-test.js     # 管線繪製
│   ├── nozzles-test.js        # 管口、配管檢查、管徑、PG25
│   ├── multi-hall-regression-test.js # 多廳自動配管回歸（0 碰撞、0 死路）
│   ├── ifc-real-sample-test.js # 真實 Revit 樣本驗收（npm run test:ifc-sample）
│   └── ui_probe/              # Edge headless 畫面測試與截圖（情境在 scenarios/）
│
├── 📂 docs/                   # 規格說明與測試文件
│   ├── SMOKE_TEST.md          # 平台冒煙測試與功能驗證清單
│   ├── AI配管說明.md          # 給外部 AI 的配管交換檔 v2 說明
│   └── plans/                 # 改版計畫（V1.2～V1.9e；history_ 開頭為舊計畫，僅供參考）
│
├── 📂 _archive/               # 歷史原型與已整合封存模組 (僅供備查)
│   ├── README.md              # 封存模組清單與對照說明
│   ├── 3D模擬模型.html        # 早期單體原型 HTML
│   ├── levels.js              # 舊版樓層管理（已整合至 section.js）
│   ├── pipes.js               # 舊版管線邏輯（已整合至 2D Layout）
│   └── standalone_server.js   # 舊版單體伺服器腳本
│
└── 📂 release/                # 打包產出目錄 (由 npm run dist 自動產出，已加入 gitignore)
```

---

## 🛠️ 開發與維護指南

1. **模組載入順序**：
   本系統採用原生 JavaScript 模組鏈方式，所有腳本引用統一在 [index.html](file:///c:/Users/30468/Desktop/資料中心設計/index.html) 的尾端依相依性依序引入（`js/toast.js` -> `js/i18n.js` -> ... -> `js/main.js`）。新增或調整模組時請同步確認載入順序。

2. **多語系支援**：
   [js/i18n.js](file:///c:/Users/30468/Desktop/資料中心設計/js/i18n.js) 只翻上方列、工具列、匯出選單（簡報常用）；其他介面（配管、高程、設備表、剖面框等）直接寫繁體中文，切英文時維持中文。

3. **離線相容性**：
   所有相依資源（Three.js、Tailwind、Tween、Phosphor Icons 字型）皆收錄於 `vendor/` 目錄中，在無外網環境仍可穩定運作。Phosphor 只收 regular / bold / fill 三種字重。
