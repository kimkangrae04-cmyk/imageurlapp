// 화면(index.html)이 쓸 수 있는 데스크톱 기능만 골라서 열어 줌
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ovenDesktop', {
  copy: text => ipcRenderer.invoke('oven:copy', text),
  resize: (w, h) => ipcRenderer.send('oven:resize', w, h),
  hide: () => ipcRenderer.send('oven:hide'),
  quit: () => ipcRenderer.send('oven:quit'),
  getState: () => ipcRenderer.invoke('oven:state'),
  setPinned: p => ipcRenderer.send('oven:pin', p),
  onPinned: fn => ipcRenderer.on('oven:pinned', (e, p) => fn(p))
});
