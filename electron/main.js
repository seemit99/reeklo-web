const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')

const isDev = process.env.NODE_ENV === 'development'

// 음성 연결 중인 유저 목록
const activeVoiceConnections = new Set()

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'GamerSpace',
    show: false
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  win.once('ready-to-show', () => win.show())

  // 창 닫힐 때 음성 연결 정리
  win.on('closed', () => {
    activeVoiceConnections.clear()
  })

  return win
}

// WebRTC 음성 시작 (렌더러로 위임 - 실제 처리는 renderer의 webrtc.js에서)
ipcMain.handle('webrtc:start', async (event, targetUserId) => {
  activeVoiceConnections.add(targetUserId)
  // 렌더러에서 직접 RTCPeerConnection을 관리하므로 여기서는 상태만 추적
  return { success: true, targetUserId }
})

ipcMain.handle('webrtc:stop', async (event, targetUserId) => {
  activeVoiceConnections.delete(targetUserId)
  return { success: true, targetUserId }
})

ipcMain.handle('webrtc:getActive', () => {
  return Array.from(activeVoiceConnections)
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
