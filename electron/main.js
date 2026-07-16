const { app, BrowserWindow, ipcMain, session, shell, screen } = require('electron')
const path = require('path')

// 패키징 여부로 dev/prod 판별 (NODE_ENV 불필요)
const isDev = !app.isPackaged
// 앱은 운영 사이트를 직접 연다 — 웹 배포만 하면 앱도 항상 최신 (별도 업데이트 불필요)
const APP_URL = process.env.REEKLO_URL || 'https://reeklo.com'

function createWindow() {
  const workArea = screen.getPrimaryDisplay().workAreaSize
  const win = new BrowserWindow({
    width: Math.min(1600, workArea.width),
    height: Math.min(1000, workArea.height),
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#1a1a2e',
    frame: false, // Discord식 — 네이티브 타이틀바/메뉴 제거, 창 제어는 웹 타이틀바에서
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'Reeklo',
    show: false
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    win.loadURL(APP_URL)
  }

  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })

  // 새 창(외부 링크)은 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  return win
}

// 웹 타이틀바의 창 제어 버튼 IPC
ipcMain.on('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
ipcMain.on('window:maximize-toggle', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win) return
  win.isMaximized() ? win.unmaximize() : win.maximize()
})
ipcMain.on('window:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())

app.whenReady().then(() => {
  // 근접 음성용 마이크 권한 자동 허용 (그 외 권한은 거부)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media')
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
