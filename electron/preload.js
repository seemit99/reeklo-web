const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // 시스템 정보 (렌더러에서 데스크톱 앱 여부 판별용)
  platform: process.platform,
  isElectron: true
})
