# 資料中心孿生與氣流物理模擬平台
### AI Data Center Layout Planner & Digital Twin Platform

這是一個專為現代高密度 AI / HPC 與傳統資料中心設計的二維佈局規劃、三維數位孿生與氣流物理 (CFD) 模擬系統。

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
│   ├── models3d.js            # 3D 設備幾何模型建構器
│   ├── sim.js                 # 氣流熱力物理 CFD 數值模擬
│   ├── metrics.js             # 負載容量、CDU 流量、備援與供電散熱容量指標計算
│   ├── ailayout.js            # AI 自動排櫃演算法
│   ├── section.js             # 剖面圖與多層結構管理
│   ├── geom.js                # 幾何碰撞與座標轉換運算函式庫
│   ├── commands.js            # 使用者動作指令封裝
│   ├── history.js             # 動作歷史與復原／重做 (Undo/Redo)
│   ├── validation.js          # 間距與規範合規性即時檢查
│   ├── project.js             # 專案儲存、讀取與檔案序列化
│   ├── export.js              # 報表匯出、圖面截圖與 JSON 資料輸出
│   ├── dxf.js                 # AutoCAD DXF 格式匯入與匯出
│   ├── templates.js           # 內建預設機房格局樣板
│   ├── presets.js             # 設備規格預設值
│   ├── scenes.js              # 示範場景配置
│   ├── toast.js               # 提示訊息通知元件
│   └── i18n.js                # 繁中／英文多國語系字典
│
├── 📂 vendor/                 # 本機端離線第三方函式庫
│   ├── three.min.js           # Three.js 核心 3D 繪圖引擎
│   ├── OrbitControls.js       # Three.js 視角軌道控制
│   ├── tailwind.js            # Tailwind CSS 本機編譯運行腳本
│   └── tween.umd.js           # 動畫補間平滑過渡函式庫
│
├── 📂 tools/                  # 開發輔助與打包工具
│   ├── serve.js               # 輕量本機 HTTP 開發伺服器
│   ├── bundle.js              # 單檔打包輔助腳本
│   ├── compile_exe.js         # SEA 原生編譯打包腳本
│   └── fixtures/              # 測試資料樣品 (例如 legacy-v4-sample.json)
│
├── 📂 docs/                   # 規格說明與測試文件
│   └── SMOKE_TEST.md          # 平台冒煙測試與功能驗證清單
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
   所有介面字串皆透過 [js/i18n.js](file:///c:/Users/30468/Desktop/資料中心設計/js/i18n.js) 管理，支援即時切換繁體中文與英文。

3. **離線相容性**：
   所有相依資源（Three.js、Tailwind、Tween、Phosphor Icons 字型）皆收錄於 `vendor/` 目錄中，在無外網環境仍可穩定運作。Phosphor 只收 regular / bold / fill 三種字重。
