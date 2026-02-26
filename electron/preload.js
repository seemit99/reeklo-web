const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // WebRTC 음성 처리 IPC
  startVoice: (targetUserId) => ipcRenderer.invoke('webrtc:start', targetUserId),
  stopVoice:  (targetUserId) => ipcRenderer.invoke('webrtc:stop', targetUserId),
  getActiveVoice: () => ipcRenderer.invoke('webrtc:getActive'),

  // 시스템 정보
  platform: process.platform
})
