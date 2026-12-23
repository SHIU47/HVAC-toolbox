// ── Electron 主進程（EXE 打包用） ──────────────────────────────────────
// 這個檔案只負責開一個視窗載入 index.html——app 本身完全不知道自己是在
// Electron 裡跑還是在瀏覽器裡跑，維持零改動（開發時仍然可以直接用瀏覽器
// 或 tools/serve.js 開發，不受這個檔案影響）。
//
// 用 loadFile() 而不是本機伺服器：index.html 本來就是靠 classic <script>
// 標籤寫的，file:// 底下就能正常動作（這是整個專案的鐵律之一），不需要
// 額外啟一個 HTTP server。

const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#060a10',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    autoHideMenuBar: true, // 隱藏預設選單列（File/Edit/View...），這是給終端使用者的工具，不需要
    webPreferences: {
      // app 本身沒有用到 Node.js API，維持預設安全設定（不開 nodeIntegration）
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, 'index.html'));

  // 有未儲存變更時（renderer 的 beforeunload 會阻擋關閉），Electron 預設會
  // 靜默取消關閉、什麼都不顯示。這裡改成跳出原生對話框讓使用者決定。
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['回去儲存', '不儲存，直接關閉'],
      defaultId: 0,
      cancelId: 0,
      title: '尚未儲存',
      message: '目前專案有未儲存的變更。',
      detail: '自動儲存的快照仍可從首頁「最近專案」找回，但建議先按 Ctrl+S 存檔。',
      noLink: true,
    });
    if (choice === 1) event.preventDefault(); // preventDefault = 忽略 beforeunload，照常關閉
  });

  // 拿掉右鍵選單的「檢查」等開發選項，一般使用者用不到
  win.webContents.on('context-menu', (e) => e.preventDefault());
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
