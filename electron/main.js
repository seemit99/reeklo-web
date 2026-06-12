const { app, BrowserWindow, session, shell } = require('electron')
const path = require('path')

// 패키징 여부로 dev/prod 판별 (NODE_ENV 불필요)
const isDev = !app.isPackaged
// 앱은 운영 사이트를 직접 연다 — 웹 배포만 하면 앱도 항상 최신 (별도 업데이트 불필요)
const APP_URL = process.env.REEKLO_URL || 'https://reeklo.com'

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    backgroundColor: '#1a1a2e',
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

  win.once('ready-to-show', () => win.show())

  // 새 창(외부 링크)은 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  return win
}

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
